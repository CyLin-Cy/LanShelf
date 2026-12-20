'use strict';

/* Q-10 E3 (T-20261218-13): async, cooperatively yielding helpers for the built-in
   search index. The index lifecycle and state (idx map / scan progress / epoch /
   single-flight load) live in src/search-service.js since Q-06 P5; server.js keeps
   thin wrappers only. This module just performs the long IO/CPU loops in small slices so a scan,
   load, save or full-table search never holds the event loop for more than
   yieldMs at a time.

   Text format (unchanged, header '#fbsi2'):
     first line: prefix
     each following line: '<lowercased rel key>\t<size>\t<mtimeMs>'
     size < 0 marks a directory. '#' lines are comments/headers. */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const defaultYieldMs = 12;
const defaultChunkBytes = 256 * 1024;

const yieldNow = () => new Promise((resolve) => setImmediate(resolve));

function toPositiveInt(v, def) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.floor(n);
}

async function writeAll(fh, buf) {
  let off = 0;
  while (off < buf.length) {
    const r = await fh.write(buf, off, buf.length - off);
    const n = r && typeof r.bytesWritten === 'number' ? r.bytesWritten : 0;
    if (!(n > 0)) throw new Error('short write');
    off += n;
  }
  return off;
}

/** Parse index text (already read into memory) into a Map.
    opts: { prefix, yieldMs, shouldAbort }
    returns { ok, map, files, dirs, lines, aborted } (ok = map.size > 0). */
async function parseIndexText(raw, opts) {
  const o = opts || {};
  const prefix = String(o.prefix || '');
  const yieldMs = toPositiveInt(o.yieldMs, defaultYieldMs);
  const shouldAbort = typeof o.shouldAbort === 'function' ? o.shouldAbort : () => false;
  const text = String(raw == null ? '' : raw);
  if (!text.startsWith(prefix)) return { ok: false, map: new Map(), files: 0, dirs: 0, lines: 0, aborted: false };
  const map = new Map();
  let nFiles = 0, nDirs = 0, lines = 0;
  let pos = text.indexOf('\n');
  pos = pos < 0 ? text.length : pos + 1;
  let sliceStart = Date.now();
  let checked = 0;
  while (pos < text.length) {
    if (((++checked) & 255) === 0 && (Date.now() - sliceStart) >= yieldMs) {
      if (shouldAbort()) return { ok: false, map: new Map(), files: 0, dirs: 0, lines, aborted: true };
      await yieldNow();
      sliceStart = Date.now();
    }
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = text.length;
    const line = text.slice(pos, nl);
    pos = nl + 1;
    if (!line || line.charCodeAt(0) === 35) continue;
    const p = line.split('\t');
    if (p.length < 3) continue;
    const size = Number(p[1]);
    const mt = Number(p[2]);
    if (isFinite(size) && size < 0) nDirs++; else nFiles++;
    map.set(p[0], [isFinite(size) ? size : 0, isFinite(mt) ? mt : 0]);
    lines++;
  }
  return { ok: map.size > 0, map, files: nFiles, dirs: nDirs, lines, aborted: false };
}

/** Read and parse an index file asynchronously.
    opts: { prefix, yieldMs, shouldAbort, fsp }
    returns { ok, map, files, dirs, bytes, ms, aborted, error? } */
async function loadIndexFile(file, opts) {
  const o = opts || {};
  const f = o.fsp || fsp;
  const t0 = Date.now();
  let raw;
  try { raw = await f.readFile(file, 'utf8'); }
  catch (e) { return { ok: false, map: new Map(), files: 0, dirs: 0, bytes: 0, ms: Date.now() - t0, lines: 0, aborted: false, error: e }; }
  const parsed = await parseIndexText(raw, o);
  return Object.assign(parsed, { bytes: Buffer.byteLength(raw, 'utf8'), ms: Date.now() - t0 });
}

/* Q-10 E5 N1: saves that share one temp path are serialized in call order.
   Without this, two concurrent saves both open/unlink/rename the same '.tmp':
   one rename fails with ENOENT and the final index can be a mix of both maps.
   The queue entry is removed once its tail settles, so no per-file state leaks. */
const saveQueues = new Map();
function serializeSave(key, task) {
  const prev = saveQueues.get(key) || Promise.resolve();
  const run = prev.then(task, task);
  const tail = run.then(() => undefined, () => undefined);
  saveQueues.set(key, tail);
  tail.then(() => { if (saveQueues.get(key) === tail) saveQueues.delete(key); });
  return run;
}

/** Stream a Map to the index file through a temp file + atomic rename.
    opts: { prefix, tmpFile, yieldMs, chunkBytes, shouldAbort, fsp, renameSync }
    returns { ok, bytes, entries, aborted?, error? }. On abort/failure the temp
    file is removed and the existing index file is left untouched.
    The final commit uses a synchronous rename (injectable via renameSync) after a
    shouldAbort check with no await in between: an abort/generation flip cannot
    land between the check and the overwrite (Q-10 P4 D3).
    Concurrent calls that resolve to the same temp path run one at a time in call
    order (Q-10 E5 N1); each still commits or aborts independently. */
function saveIndexFile(file, map, opts) {
  const o = opts || {};
  const tmpFile = o.tmpFile || (file + '.tmp');
  const key = path.resolve(tmpFile);
  return serializeSave(key, () => saveIndexFileInner(file, map, o, tmpFile));
}

async function saveIndexFileInner(file, map, o, tmpFile) {
  const f = o.fsp || fsp;
  const prefix = String(o.prefix || '');
  const yieldMs = toPositiveInt(o.yieldMs, defaultYieldMs);
  const chunkBytes = toPositiveInt(o.chunkBytes, defaultChunkBytes);
  const shouldAbort = typeof o.shouldAbort === 'function' ? o.shouldAbort : () => false;
  const renameSync = typeof o.renameSync === 'function' ? o.renameSync : fs.renameSync;
  let fh = null;
  let bytes = 0;
  let entries = 0;
  const cleanTmp = async () => { try { await f.unlink(tmpFile); } catch { /* ignore */ } };
  try {
    try { await f.unlink(tmpFile); } catch { /* ignore */ }
    fh = await f.open(tmpFile, 'w');
    let bufStr = prefix + '\n';
    let pendingBytes = Buffer.byteLength(bufStr, 'utf8');
    let sliceStart = Date.now();
    const flushBuf = async () => {
      if (!bufStr) return;
      const b = Buffer.from(bufStr, 'utf8');
      bufStr = '';
      await writeAll(fh, b);
      bytes += b.length;
    };
    for (const [rel, v] of map) {
      const line = rel + '\t' + v[0] + '\t' + Math.round(v[1]) + '\n';
      bufStr += line;
      pendingBytes += Buffer.byteLength(line, 'utf8');
      entries++;
      if (pendingBytes >= chunkBytes) {
        await flushBuf();
        pendingBytes = 0;
        if ((Date.now() - sliceStart) >= yieldMs) {
          if (shouldAbort()) { try { await fh.close(); } catch { /* ignore */ } fh = null; await cleanTmp(); return { ok: false, aborted: true, bytes, entries }; }
          await yieldNow();
          sliceStart = Date.now();
        }
      }
    }
    await flushBuf();
    await fh.close();
    fh = null;
    if (shouldAbort()) { await cleanTmp(); return { ok: false, aborted: true, bytes, entries }; }
    /* 同步提交: 检查 shouldAbort 与覆盖目标文件之间没有 await 窗口 (D3). */
    renameSync(tmpFile, file);
    return { ok: true, bytes, entries };
  } catch (e) {
    if (fh) { try { await fh.close(); } catch { /* ignore */ } }
    await cleanTmp();
    return { ok: false, error: e, bytes, entries };
  }
}

/** Traverse the whole Map with cooperative yields (same matching/ranking as the
    original inline loop). opts: { needle, prefix, wantDir, kind, limit, user,
    kindOf, canAccess, yieldMs, shouldAbort }
    returns { hits, scanned, aborted }. */
async function searchIndexMap(map, opts) {
  const o = opts || {};
  const needle = String(o.needle || '').toLowerCase().trim();
  if (!needle) return { hits: [], scanned: 0, aborted: false };
  const prefix = String(o.prefix || '');
  const wantDir = !!o.wantDir;
  const kind = o.kind || null;
  const rawLimit = Number(o.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit >= 0 ? Math.floor(rawLimit) : 100;
  if (limit === 0) return { hits: [], scanned: 0, aborted: false };
  const kindOf = typeof o.kindOf === 'function' ? o.kindOf : () => 'file';
  const canAccess = typeof o.canAccess === 'function' ? o.canAccess : () => true;
  const user = o.user;
  const yieldMs = toPositiveInt(o.yieldMs, defaultYieldMs);
  const shouldAbort = typeof o.shouldAbort === 'function' ? o.shouldAbort : () => false;
  const KIND_RANK = { image: 0, video: 1, audio: 2, file: 3 };
  const out = [];
  const maxKeep = limit * 8;
  let scanned = 0;
  let aborted = false;
  let sliceStart = Date.now();
  for (const [rel, v] of map) {
    if (((++scanned) & 127) === 0 && (Date.now() - sliceStart) >= yieldMs) {
      if (shouldAbort()) { aborted = true; break; }
      await yieldNow();
      sliceStart = Date.now();
    }
    if (prefix && !rel.startsWith(prefix)) continue;
    const isDir = v[0] < 0;
    if (isDir !== wantDir) continue;
    const slash = rel.lastIndexOf('/');
    const at = rel.indexOf(needle, slash + 1);
    if (at < 0) continue;
    let rank = 0;
    if (!isDir) {
      const k = kindOf(rel);
      if (kind && k !== kind) continue;
      rank = KIND_RANK[k] === undefined ? 3 : KIND_RANK[k];
    }
    if (!canAccess(rel, user)) continue;
    out.push({ rel, v, at, len: rel.length - slash, rank });
    if (out.length >= maxKeep) break;
  }
  out.sort((a, b) => (a.rank - b.rank) || (a.at - b.at) || (a.len - b.len) || (a.rel < b.rel ? -1 : 1));
  return { hits: out.slice(0, limit), scanned, aborted };
}

module.exports = { parseIndexText, loadIndexFile, saveIndexFile, searchIndexMap };
