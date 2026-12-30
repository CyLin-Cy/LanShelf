/* T-20261218-13 (Q-10 E3): async search index helpers + real-server integration.

   Unit (src/search-index.js directly):
     1. parseIndexText: header/format/counting/malformed-line tolerance, yields & aborts.
     2. saveIndexFile/loadIndexFile: round-trip (files+dirs+unicode), atomic rename, no tmp left;
        abort leaves the old index untouched; IO failure is returned as {ok:false,error} without
        touching the old index; load of a missing file returns ok:false.
       2b. concurrent saves sharing one explicit tmp path are serialized in call order (Q-10 E5 N1).
     3. searchIndexMap: same hits/order/limit as the original inline loop; yields & aborts.
     4. responsiveness: interval heartbeat keeps firing while parse/save/load/search run on big data.

   Integration (real server.js in a temp dir, SEARCH_ENGINE=index):
     5. startup background scan builds the index asynchronously; /api/searchcfg reports ready;
        /api/search returns built-index hits (engine=index), dir scope and kind filter;
        listing a directory feeds idxNoteDir (async) so a newly added file is searchable;
        reindex rebuilds via reindexSearch; deleteidx clears the index; graceful shutdown exits 0.

   Usage: node test/searchidxasync.mjs (also runs inside runall --iso) */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { parseIndexText, loadIndexFile, saveIndexFile, searchIndexMap } = require(path.join(ROOT, 'src', 'search-index.js'));
const SERVER = path.join(ROOT, 'server.js');

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PREFIX = '#fbsi2';

function bigRaw(n) {
  const lines = [PREFIX];
  for (let i = 0; i < n; i++) {
    const ext = ['jpg', 'mp4', 'mp3', 'txt'][i % 4];
    lines.push('movies/dir' + (i % 10) + '/file_abc_' + i + '.' + ext + '\t' + (1000 + i) + '\t' + (1700000000000 + i * 1000));
    if (i % 50 === 0) lines.push('movies/dir' + (i % 10) + '/sub_abc_' + i + '\t-1\t0');
  }
  return lines.join('\n') + '\n';
}

/* ------------------------------------------------------------ 1. parseIndexText */

console.log('== 1. parseIndexText: format, counts, tolerance ==');
{
  const raw = [PREFIX, '# comment line', 'movies/a.jpg\t100\t1700000000100', 'movies/sub\t-1\t0', 'broken', 'weird/x\tNaN\tNaN', '', 'tv/b.mp4\t-5\t1700000000200'].join('\n') + '\n';
  const r = await parseIndexText(raw, { prefix: PREFIX, yieldMs: 50 });
  ok(r.ok === true && r.map instanceof Map && r.map.size === 4, 'parses valid lines, skips comments/short lines', JSON.stringify({ ok: r.ok, size: r.map.size }));
  ok(r.files === 2 && r.dirs === 2, 'counts files (non-finite size counts as file) and dirs (negative size)', JSON.stringify({ files: r.files, dirs: r.dirs }));
  ok(JSON.stringify(r.map.get('movies/a.jpg')) === '[100,1700000000100]' && JSON.stringify(r.map.get('movies/sub')) === '[-1,0]', 'size/mtime stored as numbers', JSON.stringify(r.map.get('movies/a.jpg')));
  ok(JSON.stringify(r.map.get('weird/x')) === '[0,0]', 'non-finite values become 0', JSON.stringify(r.map.get('weird/x')));
  ok(r.map.has('tv/b.mp4') && r.map.get('tv/b.mp4')[0] === -5, 'negative size kept for dir marking', JSON.stringify(r.map.get('tv/b.mp4')));
  const bad = await parseIndexText('not-the-index\nmovies/a.jpg\t1\t2\n', { prefix: PREFIX });
  ok(bad.ok === false && bad.map.size === 0, 'wrong prefix rejects the whole file', JSON.stringify({ ok: bad.ok, size: bad.map.size }));
  const empty = await parseIndexText(PREFIX + '\n', { prefix: PREFIX });
  ok(empty.ok === false && empty.map.size === 0, 'header-only index is ok:false (empty map)', JSON.stringify({ ok: empty.ok, size: empty.map.size }));
  const tAb = Date.now();
  const bigRawText = bigRaw(30000);
  const abortedParse = await parseIndexText(bigRawText, { prefix: PREFIX, yieldMs: 1, shouldAbort: () => Date.now() - tAb > 3 });
  ok(abortedParse.aborted === true && abortedParse.ok === false, 'parseIndexText stops early when shouldAbort flips', JSON.stringify({ aborted: abortedParse.aborted, ok: abortedParse.ok, lines: abortedParse.lines }));
}

/* ------------------------------------------------------------ 2. save/load round-trip, abort, failure */

console.log('== 2. saveIndexFile / loadIndexFile: round-trip, atomic tmp, abort, error ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idx-'));
  const file = path.join(dir, 'search.idx');
  const map = new Map();
  map.set('movies/a.jpg', [100, 1700000000100.4]);
  map.set('movies/sub', [-1, 0]);
  map.set('cartoon/中文 文件.mp4', [2048, 1700000000200]);
  map.set('weird/tab', [0, 0]);
  const saved = await saveIndexFile(file, map, { prefix: PREFIX, tmpFile: file + '.tmp', yieldMs: 2 });
  ok(saved.ok === true && saved.entries === 4 && saved.bytes > 0, 'save reports ok/entries/bytes', JSON.stringify(saved));
  ok(fs.existsSync(file) && !fs.existsSync(file + '.tmp'), 'file exists after atomic rename, tmp removed');
  const txt = fs.readFileSync(file, 'utf8');
  ok(txt.startsWith(PREFIX + '\n') && txt.includes('movies/a.jpg\t100\t1700000000100\n') && txt.includes('cartoon/中文 文件.mp4\t2048\t1700000000200\n'), 'text format preserved (rounded mtime, unicode kept)', JSON.stringify(txt.slice(0, 120)));
  const loaded = await loadIndexFile(file, { prefix: PREFIX, yieldMs: 2 });
  ok(loaded.ok === true && loaded.files === 3 && loaded.dirs === 1 && loaded.map.size === 4, 'load back: files/dirs/map size', JSON.stringify({ ok: loaded.ok, f: loaded.files, d: loaded.dirs, n: loaded.map.size }));
  ok(JSON.stringify(loaded.map.get('movies/a.jpg')) === '[100,1700000000100]' && loaded.map.get('movies/sub')[0] === -1 && loaded.map.has('cartoon/中文 文件.mp4'), 'load back values match (mtime rounded)', JSON.stringify([...loaded.map.entries()]));
  ok(typeof loaded.bytes === 'number' && loaded.bytes > 0 && typeof loaded.ms === 'number', 'load reports bytes and ms', JSON.stringify({ bytes: loaded.bytes, ms: loaded.ms }));

  const missing = await loadIndexFile(path.join(dir, 'nope.idx'), { prefix: PREFIX });
  ok(missing.ok === false && missing.error && missing.map.size === 0, 'load missing file -> ok:false with error', JSON.stringify({ ok: missing.ok, err: missing.error && missing.error.code }));

  /* abort while saving a big map: old file untouched, tmp removed */
  fs.writeFileSync(file, 'OLD-INDEX\n', 'utf8');
  const big = new Map();
  for (let i = 0; i < 40000; i++) big.set('movies/dir' + (i % 20) + '/file_' + i + '.txt', [i, 1700000000000 + i]);
  const t0 = Date.now();
  const aborted = await saveIndexFile(file, big, {
    prefix: PREFIX, tmpFile: file + '.tmp', yieldMs: 1, chunkBytes: 8 * 1024,
    shouldAbort: () => Date.now() - t0 > 3,
  });
  ok(aborted.ok === false && aborted.aborted === true, 'aborted save reports ok:false aborted:true', JSON.stringify({ ok: aborted.ok, aborted: aborted.aborted }));
  ok(fs.readFileSync(file, 'utf8') === 'OLD-INDEX\n' && !fs.existsSync(file + '.tmp'), 'aborted save keeps old index and removes tmp');

  /* IO failure: old file untouched, tmp removed, error returned */
  const failFsp = {
    async unlink() { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); },
    async open() { throw new Error('disk full'); },
    async rename() { throw new Error('should not rename'); },
  };
  const failed = await saveIndexFile(file, map, { prefix: PREFIX, tmpFile: file + '.tmp', fsp: failFsp });
  ok(failed.ok === false && failed.error && String(failed.error.message).includes('disk full'), 'save IO failure -> ok:false with error', JSON.stringify({ ok: failed.ok, err: failed.error && failed.error.message }));
  ok(fs.readFileSync(file, 'utf8') === 'OLD-INDEX\n', 'failed save leaves existing index untouched');

  /* D3 regression: the final shouldAbort check runs before a synchronous rename commit.
     Aborting at the commit point must not overwrite the old index (no await window for a flip). */
  let renameCalls = 0;
  const spyRename = (a, b) => { renameCalls++; fs.renameSync(a, b); };
  const alwaysAbort = await saveIndexFile(file, map, { prefix: PREFIX, tmpFile: file + '.tmp', shouldAbort: () => true, renameSync: spyRename });
  ok(alwaysAbort.ok === false && alwaysAbort.aborted === true && renameCalls === 0, 'abort at commit point: rename not called', JSON.stringify({ ok: alwaysAbort.ok, aborted: alwaysAbort.aborted, calls: renameCalls }));
  ok(fs.readFileSync(file, 'utf8') === 'OLD-INDEX\n' && !fs.existsSync(file + '.tmp'), 'abort at commit point keeps old index and removes tmp');
  const okRename = await saveIndexFile(file, map, { prefix: PREFIX, tmpFile: file + '.tmp', renameSync: spyRename });
  ok(okRename.ok === true && renameCalls === 1 && fs.readFileSync(file, 'utf8').startsWith(PREFIX + '\n'), 'successful save commits through the synchronous rename', JSON.stringify({ ok: okRename.ok, calls: renameCalls }));
  fs.rmSync(dir, { recursive: true, force: true });
}

/* Q-10 E5 N1: two saves that share one explicit '.tmp' path must not unlink/rename each other's
   temp file. Before serialization one of them failed with ENOENT and the final index was a
   partially interleaved snapshot. Call order decides the final file. */
console.log('== 2b. concurrent saveIndexFile to the same tmp path (N1) ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxq-'));
  const file = path.join(dir, 'search.idx');
  const tmpFile = file + '.tmp';
  const mk = (tag) => { const m = new Map(); for (let i = 0; i < 8000; i++) m.set(tag + '/file_' + i + '.mkv', [i + 1, 1700000000000 + i]); return m; };
  const ma = mk('aaa');
  const mb = mk('bbb');
  const [ra, rb] = await Promise.all([
    saveIndexFile(file, ma, { prefix: PREFIX, tmpFile, yieldMs: 1, chunkBytes: 8 * 1024 }),
    saveIndexFile(file, mb, { prefix: PREFIX, tmpFile, yieldMs: 1, chunkBytes: 8 * 1024 }),
  ]);
  ok(ra.ok === true && rb.ok === true, 'both concurrent saves report ok (no ENOENT rename race)', JSON.stringify({ a: { ok: ra.ok, err: ra.error && ra.error.message }, b: { ok: rb.ok, err: rb.error && rb.error.message } }));
  ok(!fs.existsSync(tmpFile), 'no tmp file left after concurrent saves');
  const fin = await loadIndexFile(file, { prefix: PREFIX });
  const keys = fin.map ? [...fin.map.keys()] : [];
  const onlyA = keys.length === ma.size && keys.every((k) => k.startsWith('aaa/'));
  const onlyB = keys.length === mb.size && keys.every((k) => k.startsWith('bbb/'));
  ok(fin.ok === true && (onlyA || onlyB), 'final index is one complete snapshot (not interleaved)', JSON.stringify({ size: fin.map && fin.map.size, first: keys[0], onlyA, onlyB }));
  ok(onlyB === true, 'call order preserved: the later save is the final file', JSON.stringify({ size: keys.length, first: keys[0], onlyB }));
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------ 3. searchIndexMap parity/limit/abort */

console.log('== 3. searchIndexMap: parity with original loop, limit, abort ==');
{
  const map = new Map();
  const exts = ['jpg', 'mp4', 'mp3', 'txt'];
  for (let i = 0; i < 400; i++) {
    const rel = 'movies/dir' + (i % 10) + '/file_abc_' + i + '.' + exts[i % 4];
    map.set(rel, [100 + i, 1700000000000 + i]);
    if (i % 40 === 0) map.set('movies/dir' + (i % 10) + '/sub_abc_' + i, [-1, 0]);
  }
  map.set('tv/target_abc_secret.mp4', [5, 6]);
  map.set('movies/dir1/a_abc_b.jpg', [7, 8]);
  map.set('movies/dir1/ab_abc_c.jpg', [9, 10]);
  const kindOf = (rel) => { const e = rel.slice(rel.lastIndexOf('.') + 1); return e === 'jpg' ? 'image' : e === 'mp4' ? 'video' : e === 'mp3' ? 'audio' : 'file'; };
  const canAccess = (rel, user) => !(rel.includes('secret') && user !== null);
  const REF_RANK = { image: 0, video: 1, audio: 2, file: 3 };
  function refSearch(o) {
    const out = [];
    for (const [rel, v] of map) {
      if (o.prefix && !rel.startsWith(o.prefix)) continue;
      const isDir = v[0] < 0;
      if (isDir !== o.wantDir) continue;
      const slash = rel.lastIndexOf('/');
      const at = rel.indexOf(o.needle, slash + 1);
      if (at < 0) continue;
      let rank = 0;
      if (!isDir) { const k = kindOf(rel); if (o.kind && k !== o.kind) continue; rank = REF_RANK[k] === undefined ? 3 : REF_RANK[k]; }
      if (!canAccess(rel, o.user)) continue;
      out.push({ rel, v, at, len: rel.length - slash, rank });
      if (out.length >= o.limit * 8) break;
    }
    out.sort((a, b) => (a.rank - b.rank) || (a.at - b.at) || (a.len - b.len) || (a.rel < b.rel ? -1 : 1));
    return out.slice(0, o.limit);
  }
  const cases = [
    { needle: 'abc', prefix: '', wantDir: false, kind: null, limit: 20, user: null },
    { needle: 'abc', prefix: 'movies/', wantDir: false, kind: null, limit: 20, user: 'alice' },
    { needle: 'abc', prefix: 'movies/', wantDir: false, kind: 'image', limit: 10, user: null },
    { needle: 'abc', prefix: 'movies/', wantDir: false, kind: 'audio', limit: 5, user: null },
    { needle: 'abc', prefix: '', wantDir: true, kind: null, limit: 10, user: null },
    { needle: 'abc', prefix: 'tv/', wantDir: false, kind: null, limit: 10, user: null },
    { needle: 'abc', prefix: 'tv/', wantDir: false, kind: null, limit: 10, user: 'alice' },
    { needle: 'abc', prefix: 'movies/dir1/', wantDir: false, kind: null, limit: 2, user: null },
    { needle: 'nomatch_zzz', prefix: '', wantDir: false, kind: null, limit: 10, user: null },
  ];
  for (const cs of cases) {
    const got = await searchIndexMap(map, Object.assign({ kindOf, canAccess, yieldMs: 50 }, cs));
    const ref = refSearch(cs);
    ok(JSON.stringify(got.hits) === JSON.stringify(ref), 'parity: ' + JSON.stringify({ q: cs.needle, p: cs.prefix, dir: cs.wantDir, kind: cs.kind, limit: cs.limit, user: cs.user }), JSON.stringify({ got: got.hits.slice(0, 2), ref: ref.slice(0, 2) }));
    ok(got.aborted === false, 'not aborted: ' + cs.needle + '/' + cs.prefix);
  }
  const capped = await searchIndexMap(map, { needle: 'abc', prefix: '', wantDir: false, kind: null, limit: 3, user: null, kindOf, canAccess });
  ok(capped.hits.length === 3, 'limit caps hits to 3', capped.hits.length);
  const empty = await searchIndexMap(map, { needle: '   ', limit: 5, kindOf, canAccess });
  ok(Array.isArray(empty.hits) && empty.hits.length === 0 && empty.scanned === 0, 'blank needle returns no hits without scanning');
  ok((await searchIndexMap(map, { needle: 'abc', wantDir: false, kind: 'file', limit: 1000, kindOf, canAccess })).hits.every((h) => kindOf(h.rel) === 'file'), 'kind=file keeps only file-kind hits');

  /* abort mid-scan */
  const bigMap = new Map();
  for (let i = 0; i < 60000; i++) bigMap.set('movies/dir' + (i % 20) + '/file_abc_' + i + '.txt', [i, 1]);
  const t0 = Date.now();
  const ab = await searchIndexMap(bigMap, { needle: 'file_abc_59999', prefix: '', wantDir: false, kind: null, limit: 10, user: null, kindOf, canAccess, yieldMs: 1, shouldAbort: () => Date.now() - t0 > 3 });
  ok(ab.aborted === true && ab.scanned < bigMap.size, 'shouldAbort stops a long traversal early', JSON.stringify({ aborted: ab.aborted, scanned: ab.scanned, total: bigMap.size }));
  ok(Array.isArray(ab.hits), 'aborted traversal still returns the partial hits array');
}

/* ------------------------------------------------------------ 4. responsiveness heartbeat */

console.log('== 4. cooperative yielding: heartbeat keeps firing during big operations ==');
{
  async function beatsDuring(fn) {
    let beats = 0, maxGap = 0, last = Date.now();
    const t = setInterval(() => { const now = Date.now(); if (now - last > maxGap) maxGap = now - last; last = now; beats++; }, 2);
    try { const res = await fn(); return { res, beats, maxGap }; }
    finally { clearInterval(t); }
  }
  const raw = bigRaw(20000);
  const p = await beatsDuring(() => parseIndexText(raw, { prefix: PREFIX, yieldMs: 1 }));
  ok(p.res.ok === true && p.res.map.size > 20000, 'big parse completes', p.res.map.size);
  ok(p.beats >= 1 && p.maxGap < 500, 'parseIndexText yields to the event loop (heartbeat fired, gap bounded)', JSON.stringify({ beats: p.beats, maxGap: p.maxGap }));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxh-'));
  const file = path.join(dir, 'search.idx');
  const bigMap = new Map();
  for (let i = 0; i < 30000; i++) bigMap.set('movies/dir' + (i % 20) + '/file_' + i + '.txt', [i, 1700000000000 + i]);
  const sv = await beatsDuring(() => saveIndexFile(file, bigMap, { prefix: PREFIX, yieldMs: 1, chunkBytes: 16 * 1024 }));
  ok(sv.res.ok === true && sv.res.entries === 30000, 'big save completes', JSON.stringify({ ok: sv.res.ok, entries: sv.res.entries }));
  ok(sv.beats >= 1 && sv.maxGap < 500, 'saveIndexFile yields while streaming (heartbeat fired, gap bounded)', JSON.stringify({ beats: sv.beats, maxGap: sv.maxGap }));

  const ld = await beatsDuring(() => loadIndexFile(file, { prefix: PREFIX, yieldMs: 1 }));
  ok(ld.res.ok === true && ld.res.map.size === 30000, 'big load completes', ld.res.map.size);
  ok(ld.beats >= 1 && ld.maxGap < 500, 'loadIndexFile/parseIndexText yields while parsing (heartbeat fired, gap bounded)', JSON.stringify({ beats: ld.beats, maxGap: ld.maxGap }));

  const kindOf = () => 'file'; const canAccess = () => true;
  const se = await beatsDuring(() => searchIndexMap(bigMap, { needle: 'file_2999', prefix: '', wantDir: false, kind: null, limit: 50, user: null, kindOf, canAccess, yieldMs: 1 }));
  ok(se.res.hits.length >= 1 && se.beats >= 1 && se.maxGap < 500, 'searchIndexMap yields during full-table traversal (heartbeat fired, gap bounded)', JSON.stringify({ hits: se.res.hits.length, beats: se.beats, maxGap: se.maxGap }));
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------ integration helpers */

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function req(port, method, pathname, headers, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(body, 'utf8');
    const r = http.request({ host: '127.0.0.1', port, method, path: pathname, headers: Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, headers || {}, data ? { 'Content-Type': 'application/json', 'Content-Length': String(data.length) } : {}) }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, text, json });
      });
    });
    r.on('error', (e) => resolve({ status: 0, text: String(e && e.message), json: null }));
    r.setTimeout(10000, () => { try { r.destroy(); } catch { /* */ } resolve({ status: 0, text: 'timeout', json: null }); });
    if (data) r.write(data);
    r.end();
  });
}

const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

/* ------------------------------------------------------------ 5. real server integration */

console.log('== 5. server: async scan, search, idxNoteDir on list, reindex, deleteidx, shutdown ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxsrv-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  for (const d of [data, cache, logs, local, path.join(media, 'sub', 'deep')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(media, 'a.txt'), 'a');
  fs.writeFileSync(path.join(media, 'pic.jpg'), 'jpg');
  fs.writeFileSync(path.join(media, 'clip.mp4'), 'mp4');
  fs.writeFileSync(path.join(media, 'sub', 'inner.txt'), 'inner');
  fs.writeFileSync(path.join(media, 'sub', 'deep', 'target_abc.txt'), 'target');
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: 'media', path: media }], overrides: {} }), 'utf8');
  const port = await freePort();
  const env = Object.assign({}, process.env, {
    PORT: String(port), LANSHELF_DATA: data, LANSHELF_CACHE: cache, LANSHELF_LOG_DIR: logs,
    LOCALAPPDATA: local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', LANSHELF_IDX_YIELD_MS: '2',
  });
  const s = { child: null, out: '', exited: false, code: null };
  s.child = spawn(process.execPath, [SERVER], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  s.child.stdout.on('data', (d) => { s.out += d; });
  s.child.stderr.on('data', (d) => { s.out += d; });
  s.child.on('exit', (code) => { s.exited = true; s.code = code; });
  const getCfg = () => req(port, 'GET', '/api/searchcfg', {});
  async function waitFor(fn, ms, step) {
    const end = Date.now() + ms;
    let last = null;
    while (Date.now() < end) {
      if (s.exited) return null;
      try { last = await fn(); if (last && last.done) return last; } catch { /* */ }
      await sleep(step || 150);
    }
    return last;
  }
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, 'server started', s.out.slice(-300));
    const idxReady = await waitFor(async () => {
      const r = await getCfg();
      const st = r.json && r.json.status;
      return { done: !!(st && st.ready === true && st.scanning === false && st.indexLoaded === true && st.indexed >= 5), st, raw: r.text.slice(0, 200) };
    }, 20000);
    ok(idxReady && idxReady.done === true && idxReady.st.indexed >= 5, 'background async scan finishes and index becomes ready', JSON.stringify(idxReady && idxReady.st || idxReady));
    ok(idxReady && idxReady.st.engine === 'index' && idxReady.st.indexLoaded === true, 'index mode reports engine=index and indexLoaded=true', JSON.stringify(idxReady && { e: idxReady.st.engine, l: idxReady.st.indexLoaded }));
    ok(readText(path.join(cache, 'search.idx')).startsWith(PREFIX), 'search.idx written in the cache dir', readText(path.join(cache, 'search.idx')).length);
    ok(/扫描完成/.test(s.out), 'scan completion logged', s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));

    let r = await req(port, 'GET', '/api/search?q=target_abc', {});
    ok(r.status === 200 && r.json && r.json.engine === 'index' && r.json.entries.some((e) => e.name === 'target_abc.txt'), 'search hits the built index (engine=index)', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=target_abc&scope=dir&dir=' + encodeURIComponent('media/sub/deep'), {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'target_abc.txt'), 'search with dir scope finds the nested file', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=pic&kind=image', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'pic.jpg') && r.json.entries.every((e) => e.kind === 'image'), 'search kind=image returns only images', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=target_abc&what=dir', {});
    ok(r.status === 200 && r.json && Array.isArray(r.json.entries), 'search what=dir returns a list', r.status);

    /* async idxNoteDir: list a directory (cache miss) then the new file is searchable */
    fs.writeFileSync(path.join(media, 'sub', 'freshly_added_xyz.txt'), 'fresh');
    r = await req(port, 'GET', '/api/list?dir=' + encodeURIComponent('media/sub'), {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'freshly_added_xyz.txt'), 'list shows the new file', r.status + ' ' + r.text.slice(0, 160));
    r = await req(port, 'GET', '/api/search?q=freshly_added_xyz', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'freshly_added_xyz.txt'), 'idxNoteDir (async) made the new file searchable', r.status + ' ' + r.text.slice(0, 220));

    /* reindex */
    r = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'reindex' }));
    ok(r.status === 200 && r.json && r.json.removed >= 1, 'POST reindex -> 200 removed>=1', r.status + ' ' + r.text.slice(0, 160));
    const again = await waitFor(async () => {
      const c = await getCfg();
      const st = c.json && c.json.status;
      return { done: !!(st && st.ready === true && st.scanning === false && st.indexed >= 6), st };
    }, 20000);
    ok(again && again.done === true && again.st.indexed >= 6, 'reindex rebuilds the index asynchronously (incl. the new file)', JSON.stringify(again && again.st || again).slice(0, 260));
    await sleep(150);
    r = await req(port, 'GET', '/api/search?q=freshly_added_xyz', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'freshly_added_xyz.txt'), 'search after reindex finds the new file', r.status + ' ' + r.text.slice(0, 160));

    /* deleteidx clears memory + disk */
    r = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'deleteidx' }));
    ok(r.status === 200 && r.json && r.json.removed >= 1, 'POST deleteidx -> 200 removed>=1', r.status + ' ' + r.text.slice(0, 160));
    const deleted = await waitFor(async () => {
      const c = await getCfg();
      const st = c.json && c.json.status;
      return { done: !!(st && st.indexed === 0 && st.scanning === false), st };
    }, 5000);
    ok(deleted && deleted.done === true, 'status reports indexed=0 after deleteidx', JSON.stringify(deleted && deleted.st || deleted).slice(0, 200));
    await sleep(150);
    r = await req(port, 'GET', '/api/search?q=target_abc', {});
    ok(r.status === 200 && r.json && r.json.entries.length === 0, 'search on deleted index returns no entries', r.status + ' ' + r.text.slice(0, 160));

    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    const sd = await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    ok(sd.status === 200, 'graceful shutdown accepted', sd.status);
    const end = Date.now() + 6000;
    while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, 'server exits 0 after async index activity', 'exited=' + s.exited + ' code=' + s.code + ' out=' + s.out.slice(-200));
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

/* ------------------------------------------------------------ 6/7. race regressions (D1/D2) */

async function waitFor(fn, ms, step) {
  const end = Date.now() + ms;
  let last = null;
  while (Date.now() < end) {
    try { last = await fn(); if (last && last.done) return last; } catch { /* */ }
    await sleep(step || 100);
  }
  return last;
}

function spawnTempServer(sc, port, extraEnv) {
  const env = Object.assign({}, process.env, {
    PORT: String(port), LANSHELF_DATA: sc.data, LANSHELF_CACHE: sc.cache, LANSHELF_LOG_DIR: sc.logs,
    LOCALAPPDATA: sc.local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', LANSHELF_IDX_YIELD_MS: '1',
  }, extraEnv || {});
  const s = { child: null, out: '', exited: false, code: null };
  s.child = spawn(process.execPath, [SERVER], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  s.child.stdout.on('data', (d) => { s.out += d; });
  s.child.stderr.on('data', (d) => { s.out += d; });
  s.child.on('exit', (code) => { s.exited = true; s.code = code; });
  return s;
}

console.log('== 6. race D1: deleteidx during startup old-index load must win ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxd1-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  for (const d of [data, cache, logs, local]) fs.mkdirSync(d, { recursive: true });
  const N = 500000;
  const parts = [PREFIX];
  for (let i = 0; i < N; i++) parts.push('movies/old_' + i + '.txt\t10\t1700000000000');
  fs.writeFileSync(path.join(cache, 'search.idx'), parts.join('\n') + '\n', 'utf8');   // no sidecar meta -> startup old-index async load
  const port = await freePort();
  const s = spawnTempServer({ data, cache, logs, local }, port, {});
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, 'server started with a 500k-line old index (no sidecar)', s.out.slice(-200));
    const del = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'deleteidx' }));
    ok(del.status === 200 && del.json && del.json.removed >= 1, 'deleteidx accepted while startup load is still running', del.status + ' ' + del.text.slice(0, 160));
    await sleep(2000);
    const cfg = await req(port, 'GET', '/api/searchcfg', {});
    const st = (cfg.json && cfg.json.status) || {};
    ok(st.indexed === 0 && st.scanning === false && st.indexLoaded === false, 'after deleteidx: index stays deleted (no hidden rebuild/load flip)', JSON.stringify({ indexed: st.indexed, scanning: st.scanning, indexLoaded: st.indexLoaded, scanError: st.scanError }));
    ok(!fs.existsSync(path.join(cache, 'search.idx')), 'search.idx on disk was not recreated by the stale startup load');
    ok(!/开始后台重建/.test(s.out) && !/旧索引读不出内容/.test(s.out), 'startup log does not claim the old index is unreadable / start a rebuild', s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-3).join(' | '));
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, 'D1 scenario exits cleanly', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log('== 7. race D2: engine everything -> index during lazy load must still load ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxd2-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  for (const d of [data, cache, logs, local, path.join(media, 'movies')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: 'media', path: media }], overrides: {} }), 'utf8');
  const needle = 'needle_zzz_499999';
  fs.writeFileSync(path.join(media, 'movies', needle + '.txt'), 'real file for search entry validation');
  const N = 500000;
  const parts = [PREFIX];
  for (let i = 0; i < N - 1; i++) parts.push('media/movies/fake_' + i + '.txt\t10\t1700000000000');
  parts.push('media/movies/' + needle + '.txt\t10\t1700000000000');
  const idxFile = path.join(cache, 'search.idx');
  fs.writeFileSync(idxFile, parts.join('\n') + '\n', 'utf8');
  const ist = fs.statSync(idxFile);
  fs.writeFileSync(path.join(cache, 'search.idx.meta'), JSON.stringify({
    bytes: ist.size, mtime: Math.round(ist.mtimeMs), files: N, dirs: 0, limit: 0, hit: false,
    roots: ['media'], rootPaths: [media], scanMs: 12,
  }), 'utf8');
  const port = await freePort();
  const s = spawnTempServer({ data, cache, logs, local }, port, {});
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, 'server started with a fresh 500k-line index + sidecar (not loaded yet)', s.out.slice(-200));
    let cfg = await req(port, 'GET', '/api/searchcfg', {});
    let st = (cfg.json && cfg.json.status) || {};
    ok(st.indexed === N && st.indexLoaded === false && st.scanning === false, 'startup used the sidecar only: indexLoaded=false, indexed=N', JSON.stringify({ indexed: st.indexed, loaded: st.indexLoaded, scanning: st.scanning }));
    const firstSearch = req(port, 'GET', '/api/search?q=' + needle, {});   // starts the lazy load, not awaited yet
    await sleep(30);
    const sw1 = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'set', cfg: { engine: 'everything' } }));
    await sleep(60);
    const sw2 = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'set', cfg: { engine: 'index' } }));
    ok(sw1.status === 200 && sw2.status === 200, 'engine switched everything -> index during lazy load', sw1.status + '/' + sw2.status);
    await firstSearch;
    await sleep(600);
    const r2 = await req(port, 'GET', '/api/search?q=' + needle, {});
    ok(r2.status === 200 && r2.json && r2.json.engine === 'index' && r2.json.entries.some((e) => e.name === needle + '.txt'), 'search after switching back still loads the index (not permanently skipped)', r2.status + ' ' + r2.text.slice(0, 200));
    cfg = await req(port, 'GET', '/api/searchcfg', {});
    st = (cfg.json && cfg.json.status) || {};
    ok(st.indexLoaded === true && st.indexed === N, 'indexLoaded=true after reload', JSON.stringify({ loaded: st.indexLoaded, indexed: st.indexed }));
    ok(/已载入/.test(s.out) && !/没有可用的 search.idx/.test(s.out), 'logs show a successful load, not a false missing-index skip', s.out.split(/\r?\n/).filter((l) => l.includes('载入')).slice(-3).join(' | '));
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, 'D2 scenario exits cleanly', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}
console.log('== 8. incremental index: mixed-case keys, rename, delete, counts (F-07) ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxcase-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  fs.mkdirSync(path.join(media, 'Movies'), { recursive: true });
  for (const d of [data, cache, logs, local]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(media, 'Movies', 'Initial.txt'), 'initial');
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: 'media', path: media }], overrides: {} }), 'utf8');
  const port = await freePort();
  const s = spawnTempServer({ data, cache, logs, local }, port, {});
  const cfgStatus = async () => { const r = await req(port, 'GET', '/api/searchcfg', {}); return (r.json && r.json.status) || {}; };
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, 'server started (F-07 fixture)', s.out.slice(-200));
    const ready0 = await waitFor(async () => { const st = await cfgStatus(); return { done: !!(st.ready === true && st.scanning === false && st.indexed === 1), st }; }, 20000);
    ok(ready0 && ready0.done === true && ready0.st.indexed === 1 && ready0.st.dirs === 1, 'initial scan indexes media/Movies/Initial.txt (files=1 dirs=1)', JSON.stringify(ready0 && ready0.st || ready0).slice(0, 260));

    /* add Movie.MP4 and list the directory so idxNoteDir runs (cache miss on first listing) */
    fs.writeFileSync(path.join(media, 'Movies', 'Movie.MP4'), 'x'.repeat(123));
    let r = await req(port, 'GET', '/api/list?dir=' + encodeURIComponent('media/Movies'), {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'Movie.MP4'), 'list shows the new mixed-case file', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=movie', {});
    ok(r.status === 200 && r.json && r.json.engine === 'index' && r.json.entries.some((e) => e.name === 'Movie.MP4'), 'search q=movie hits Movie.MP4 after idxNoteDir', r.status + ' ' + r.text.slice(0, 240));
    r = await req(port, 'GET', '/api/search?q=Movie', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'Movie.MP4'), 'search q=Movie hits Movie.MP4 after idxNoteDir', r.status + ' ' + r.text.slice(0, 240));
    r = await req(port, 'GET', '/api/search?q=MOVIE', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'Movie.MP4'), 'search q=MOVIE hits Movie.MP4 after idxNoteDir', r.status + ' ' + r.text.slice(0, 240));
    let st = await cfgStatus();
    ok(st.indexed === 2 && st.dirs === 1, 'indexed count includes the incrementally noted file (files=2 dirs=1)', JSON.stringify({ indexed: st.indexed, dirs: st.dirs }));

    /* rename Movie.MP4 -> Renamed.MP4 (wait so the directory mtime changes and the list cache misses) */
    await sleep(80);
    fs.renameSync(path.join(media, 'Movies', 'Movie.MP4'), path.join(media, 'Movies', 'Renamed.MP4'));
    r = await req(port, 'GET', '/api/list?dir=' + encodeURIComponent('media/Movies'), {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'Renamed.MP4') && !r.json.entries.some((e) => e.name === 'Movie.MP4'), 'list reflects the rename (fresh listing, not cache)', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=movie', {});
    ok(r.status === 200 && r.json && r.json.entries.length === 0, 'old name no longer hits after rename', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=renamed', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'Renamed.MP4'), 'renamed file hits under its new name', r.status + ' ' + r.text.slice(0, 200));
    st = await cfgStatus();
    ok(st.indexed === 2 && st.dirs === 1, 'indexed count unchanged after rename (files=2 dirs=1)', JSON.stringify({ indexed: st.indexed, dirs: st.dirs }));

    /* delete Renamed.MP4 */
    await sleep(80);
    fs.rmSync(path.join(media, 'Movies', 'Renamed.MP4'));
    r = await req(port, 'GET', '/api/list?dir=' + encodeURIComponent('media/Movies'), {});
    ok(r.status === 200 && r.json && r.json.entries.length === 1 && r.json.entries[0].name === 'Initial.txt', 'list reflects the delete', r.status + ' ' + r.text.slice(0, 200));
    r = await req(port, 'GET', '/api/search?q=renamed', {});
    ok(r.status === 200 && r.json && r.json.entries.length === 0, 'deleted file no longer hits', r.status + ' ' + r.text.slice(0, 200));
    st = await cfgStatus();
    ok(st.indexed === 1 && st.dirs === 1, 'indexed count drops after delete (files=1 dirs=1, no residual)', JSON.stringify({ indexed: st.indexed, dirs: st.dirs }));
    ok(readText(path.join(cache, 'search.idx')).includes('media/movies/initial.txt'), 'on-disk index uses lowercase keys', readText(path.join(cache, 'search.idx')).slice(0, 160));

    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, 'F-07 fixture exits cleanly', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log('== 9. D-02: sidecar rootPaths roundtrip + real server restart root coverage ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxroot-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const mediaA = path.join(dir, 'media-a'), mediaB = path.join(dir, 'media-b');
  for (const d of [data, cache, logs, local, mediaA, mediaB]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(mediaA, 'alpha_root_a.txt'), 'a');
  fs.writeFileSync(path.join(mediaB, 'beta_root_b.txt'), 'b');
  const foldersFile = path.join(data, 'folders.json');
  const setRoots = (p) => fs.writeFileSync(foldersFile, JSON.stringify({ folders: [{ name: 'media', path: p }], overrides: {} }), 'utf8');
  setRoots(mediaA);
  const statusOf = async (port) => { const r = await req(port, 'GET', '/api/searchcfg', {}); return (r.json && r.json.status) || {}; };
  const boot = async (port) => {
    const s = spawnTempServer({ data, cache, logs, local }, port, {});
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    return { s, up };
  };
  const stop = async (s, port) => {
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    return s.exited && s.code === 0;
  };
  try {
    /* 9a. first boot: scan writes rootPaths into the sidecar */
    const port1 = await freePort();
    const b1 = await boot(port1);
    ok(b1.up && b1.up.done === true, '9a server started (media-a root)', b1.s.out.slice(-200));
    const ready1 = await waitFor(async () => {
      const st = await statusOf(port1);
      return { done: !!(st.ready === true && st.scanning === false && st.indexed >= 1 && st.indexLoaded === true), st };
    }, 20000);
    ok(ready1 && ready1.done === true && ready1.st.indexed === 1, '9a first scan indexes media-a', JSON.stringify(ready1 && ready1.st || ready1).slice(0, 240));
    const meta1 = JSON.parse(readText(path.join(cache, 'search.idx.meta')));
    ok(Array.isArray(meta1.rootPaths) && meta1.rootPaths.length === 1 && meta1.rootPaths[0] === mediaA && Array.isArray(meta1.roots) && meta1.roots[0] === 'media', '9a sidecar carries roots and real rootPaths', JSON.stringify({ roots: meta1.roots, rootPaths: meta1.rootPaths }));
    ok(await stop(b1.s, port1) === true, '9a server exits 0');

    /* 9b. restart unchanged: sidecar only, lazy load on search restores scanRootPaths */
    const port2 = await freePort();
    const b2 = await boot(port2);
    ok(b2.up && b2.up.done === true, '9b server restarted with sidecar', b2.s.out.slice(-200));
    const ready2 = await waitFor(async () => {
      const st = await statusOf(port2);
      return { done: !!(st.ready === true && st.scanning === false && st.indexed === 1 && st.indexLoaded === false), st };
    }, 10000);
    ok(ready2 && ready2.done === true, '9b restart uses sidecar only (indexLoaded=false, indexed=1, no rebuild)', JSON.stringify(ready2 && ready2.st || ready2).slice(0, 240));
    ok(!/开始后台扫描/.test(b2.s.out), '9b same root set judged covered, no startup scan', b2.s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    let sr = await req(port2, 'GET', '/api/search?q=alpha_root_a', {});
    ok(sr.status === 200 && sr.json && sr.json.entries.some((e) => e.name === 'alpha_root_a.txt'), '9b lazy search loads the index and hits the old root file', sr.status + ' ' + sr.text.slice(0, 220));
    const st2 = await statusOf(port2);
    ok(st2.indexLoaded === true && st2.indexed === 1, '9b indexLoaded=true after lazy load', JSON.stringify({ loaded: st2.indexLoaded, indexed: st2.indexed }));
    ok(await stop(b2.s, port2) === true, '9b server exits 0');

    /* 9c. same display name, different path: restored rootPaths must trigger a rebuild */
    setRoots(mediaB);
    const port3 = await freePort();
    const b3 = await boot(port3);
    ok(b3.up && b3.up.done === true, '9c server restarted with same root name/new path', b3.s.out.slice(-200));
    const ready3 = await waitFor(async () => {
      const st = await statusOf(port3);
      return { done: !!(st.ready === true && st.scanning === false && st.indexed >= 1), st };
    }, 20000);
    ok(ready3 && ready3.done === true && ready3.st.indexed === 1, '9c rebuilt index for media-b', JSON.stringify(ready3 && ready3.st || ready3).slice(0, 240));
    sr = await req(port3, 'GET', '/api/search?q=beta_root_b', {});
    ok(sr.status === 200 && sr.json && sr.json.entries.some((e) => e.name === 'beta_root_b.txt'), '9c search hits the new root file', sr.status + ' ' + sr.text.slice(0, 220));
    sr = await req(port3, 'GET', '/api/search?q=alpha_root_a', {});
    ok(sr.status === 200 && sr.json && sr.json.entries.length === 0, '9c search for old root file is empty (index was rebuilt, not name-compared)', sr.status + ' ' + sr.text.slice(0, 220));
    const meta3 = JSON.parse(readText(path.join(cache, 'search.idx.meta')));
    ok(Array.isArray(meta3.rootPaths) && meta3.rootPaths.length === 1 && meta3.rootPaths[0] === mediaB, '9c rebuilt sidecar rootPaths points at media-b', JSON.stringify(meta3.rootPaths));
    ok(/开始后台扫描/.test(b3.s.out), '9c root coverage mismatch started a background rebuild', b3.s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    ok(await stop(b3.s, port3) === true, '9c server exits 0');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log('== 10. D-03: failed lazy load stays unloaded, no residual index, reindex recovers ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxfail-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  for (const d of [data, cache, logs, local, media]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(media, 'visible_xyz.txt'), 'visible');
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: 'media', path: media }], overrides: {} }), 'utf8');
  const idxFile = path.join(cache, 'search.idx');
  fs.writeFileSync(idxFile, PREFIX + '\n', 'utf8');
  const ist = fs.statSync(idxFile);
  fs.writeFileSync(path.join(cache, 'search.idx.meta'), JSON.stringify({
    bytes: ist.size, mtime: Math.round(ist.mtimeMs), files: 3, dirs: 1, limit: 0, hit: false,
    roots: ['media'], rootPaths: [media], scanMs: 1,
  }), 'utf8');
  const port = await freePort();
  const s = spawnTempServer({ data, cache, logs, local }, port, {});
  const statusOf = async () => { const r = await req(port, 'GET', '/api/searchcfg', {}); return (r.json && r.json.status) || {}; };
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, '10 server started with header-only index + sidecar', s.out.slice(-200));
    const st0 = await waitFor(async () => {
      const st = await statusOf();
      return { done: !!(st.ready === true && st.scanning === false && st.indexed === 3 && st.indexLoaded === false), st };
    }, 10000);
    ok(st0 && st0.done === true, '10 startup trusts sidecar only (indexed=3, indexLoaded=false)', JSON.stringify(st0 && st0.st || st0).slice(0, 240));
    ok(!/开始后台扫描/.test(s.out), '10 fresh sidecar does not start a startup scan', s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    let r = await req(port, 'GET', '/api/search?q=visible_xyz', {});
    ok(r.status === 200 && r.json && r.json.engine === 'index' && Array.isArray(r.json.entries) && r.json.entries.length === 0, '10 lazy load failure returns empty search', r.status + ' ' + r.text.slice(0, 220));
    let st = await statusOf();
    ok(st.indexLoaded === false && st.indexed === 3, '10 failed load keeps loaded=false (not disguised as loaded)', JSON.stringify({ loaded: st.indexLoaded, indexed: st.indexed }));
    ok(/没有可用的 search\.idx/.test(s.out), '10 failure logged as missing index', s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    r = await req(port, 'GET', '/api/list?dir=media', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'visible_xyz.txt'), '10 list succeeds while index is not loaded', r.status + ' ' + r.text.slice(0, 160));
    r = await req(port, 'GET', '/api/search?q=visible_xyz', {});
    ok(r.status === 200 && r.json && r.json.entries.length === 0, '10 idxNoteDir after failed load writes no residual entries (still empty)', r.status + ' ' + r.text.slice(0, 220));
    r = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'reindex' }));
    ok(r.status === 200 && r.json && r.json.removed >= 1, '10 reindex accepted after failed load', r.status + ' ' + r.text.slice(0, 160));
    const rebuilt = await waitFor(async () => {
      const c = await statusOf();
      return { done: !!(c.ready === true && c.scanning === false && c.indexed >= 1 && c.indexLoaded === true), st: c };
    }, 20000);
    ok(rebuilt && rebuilt.done === true && rebuilt.st.indexed === 1, '10 reindex rebuilds after failure (tried reset)', JSON.stringify(rebuilt && rebuilt.st || rebuilt).slice(0, 240));
    r = await req(port, 'GET', '/api/search?q=visible_xyz', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === 'visible_xyz.txt'), '10 search hits the rebuilt index', r.status + ' ' + r.text.slice(0, 220));
    const meta = JSON.parse(readText(path.join(cache, 'search.idx.meta')));
    ok(Array.isArray(meta.rootPaths) && meta.rootPaths[0] === media, '10 rebuilt sidecar keeps the real rootPaths', JSON.stringify(meta.rootPaths));
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, '10 scenario exits cleanly', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log('== 11. D-03: legacy no-sidecar old-index load failure stays unloaded until rebuild ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxlegacy-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  const probeDir = path.join(media, 'probe_dir');
  const marker = 'marker_probe_legacy.txt';
  for (const d of [data, cache, logs, local, probeDir]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(probeDir, marker), 'marker');
  /* 大量填充文件让启动重建持续一段时间, 以便在扫描进行中观察 loaded=false 与无残索引. */
  let fillers = 0;
  for (let i = 0; i < 160; i++) {
    const sub = path.join(media, 'filler', 'd' + i);
    fs.mkdirSync(sub, { recursive: true });
    for (let j = 0; j < 100; j++) { fs.writeFileSync(path.join(sub, 'f' + j + '.txt'), 'x'); fillers++; }
  }
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: 'media', path: media }], overrides: {} }), 'utf8');
  /* 旧版索引: 只有文件头和内容, 旁边没有 search.idx.meta; loadSearchIdx 会失败. */
  fs.writeFileSync(path.join(cache, 'search.idx'), PREFIX + '\n', 'utf8');
  const port = await freePort();
  const s = spawnTempServer({ data, cache, logs, local }, port, {});
  const statusOf = async () => { const r = await req(port, 'GET', '/api/searchcfg', {}); return (r.json && r.json.status) || {}; };
  try {
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    ok(up && up.done === true, '11 server started with legacy header-only index (no sidecar)', s.out.slice(-200));
    let stDuring = null;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && !s.exited) {
      const st = await statusOf();
      if (st.scanning === true) { stDuring = st; break; }
      await sleep(5);
    }
    ok(stDuring !== null, '11 legacy load failure started the background rebuild', s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    ok(stDuring && stDuring.indexLoaded === false && /旧索引读不出内容/.test(s.out), '11 while rebuild runs indexLoaded stays false (failure not disguised as loaded)', JSON.stringify({ loaded: stDuring && stDuring.indexLoaded, scanning: stDuring && stDuring.scanning, out: s.out.split(/\r?\n/).filter((l) => l.includes('旧索引读不出内容')).slice(-1) }));
    let r = await req(port, 'GET', '/api/list?dir=' + encodeURIComponent('media/probe_dir'), {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === marker), '11 listing works during rebuild', r.status + ' ' + r.text.slice(0, 160));
    r = await req(port, 'GET', '/api/search?q=marker_probe_legacy', {});
    ok(r.status === 200 && r.json && Array.isArray(r.json.entries) && r.json.entries.length === 0, '11 idxNoteDir during rebuild writes no residual entries (search empty)', r.status + ' ' + r.text.slice(0, 220));
    const stAfterProbe = await statusOf();
    ok(stAfterProbe.scanning === true && stAfterProbe.indexLoaded === false, '11 rebuild still running after residual probe', JSON.stringify({ loaded: stAfterProbe.indexLoaded, scanning: stAfterProbe.scanning }));
    const done = await waitFor(async () => {
      const st = await statusOf();
      return { done: !!(st.ready === true && st.scanning === false && st.indexLoaded === true && st.indexed >= fillers + 1), st };
    }, 40000);
    ok(done && done.done === true, '11 startup rebuild completes and loads the full index', JSON.stringify(done && done.st || done).slice(0, 260));
    r = await req(port, 'GET', '/api/search?q=marker_probe_legacy', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === marker), '11 rebuilt index finds the marker file (recovered, no stuck tried)', r.status + ' ' + r.text.slice(0, 220));
    r = await req(port, 'POST', '/api/searchcfg', {}, JSON.stringify({ action: 'reindex' }));
    ok(r.status === 200 && r.json && r.json.removed >= 1, '11 explicit reindex accepted after legacy recovery', r.status + ' ' + r.text.slice(0, 160));
    const reDone = await waitFor(async () => {
      const st = await statusOf();
      return { done: !!(st.ready === true && st.scanning === false && st.indexLoaded === true && st.indexed >= fillers + 1), st };
    }, 40000);
    ok(reDone && reDone.done === true, '11 explicit reindex rebuild completes', JSON.stringify(reDone && reDone.st || reDone).slice(0, 260));
    r = await req(port, 'GET', '/api/search?q=marker_probe_legacy', {});
    ok(r.status === 200 && r.json && r.json.entries.some((e) => e.name === marker), '11 search hits marker after explicit reindex', r.status + ' ' + r.text.slice(0, 220));
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    ok(s.exited && s.code === 0, '11 scenario exits cleanly', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(300); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log('== 12. D-04: root renamed (same path, new display name) triggers real-server rebuild ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-idxrename-'));
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs'), local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  for (const d of [data, cache, logs, local, media]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(media, 'gamma_rename_probe.txt'), 'g');
  const foldersFile = path.join(data, 'folders.json');
  const setRoot = (name) => fs.writeFileSync(foldersFile, JSON.stringify({ folders: [{ name, path: media }], overrides: {} }), 'utf8');
  setRoot('alpha');
  const statusOf = async (port) => { const r = await req(port, 'GET', '/api/searchcfg', {}); return (r.json && r.json.status) || {}; };
  const boot = async (port) => {
    const sc = spawnTempServer({ data, cache, logs, local }, port, {});
    const up = await waitFor(async () => { const r = await req(port, 'GET', '/api/config', {}); return { done: r.status === 200 }; }, 15000);
    return { s: sc, up };
  };
  const stop = async (s, port) => {
    const token = readText(path.join(local, 'LanShelf', 'local.token')).trim();
    await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
    const end = Date.now() + 6000; while (Date.now() < end && !s.exited) await sleep(50);
    return s.exited && s.code === 0;
  };
  try {
    const port1 = await freePort();
    const b1 = await boot(port1);
    ok(b1.up && b1.up.done === true, '12a server started with root name alpha', b1.s.out.slice(-200));
    const r1 = await waitFor(async () => {
      const st = await statusOf(port1);
      return { done: !!(st.ready === true && st.scanning === false && st.indexed === 1 && st.indexLoaded === true), st };
    }, 20000);
    ok(r1 && r1.done === true && r1.st.indexed === 1, '12a first scan indexes 1 file', JSON.stringify(r1 && r1.st || r1).slice(0, 240));
    const meta1 = JSON.parse(readText(path.join(cache, 'search.idx.meta')));
    ok(Array.isArray(meta1.roots) && meta1.roots[0] === 'alpha' && Array.isArray(meta1.rootPaths) && meta1.rootPaths[0] === media, '12a sidecar stores roots=[alpha] and rootPaths=[media]', JSON.stringify({ roots: meta1.roots, rootPaths: meta1.rootPaths }));
    ok(await stop(b1.s, port1) === true, '12a server exits 0');

    /* same path, renamed display name: index rel keys contain the root name, so coverage must be false and rebuild starts */
    setRoot('beta');
    const port2 = await freePort();
    const b2 = await boot(port2);
    ok(b2.up && b2.up.done === true, '12b server restarted with renamed root beta (same path)', b2.s.out.slice(-200));
    const r2 = await waitFor(async () => {
      const st = await statusOf(port2);
      return { done: !!(st.ready === true && st.scanning === false && st.indexed === 1), st };
    }, 20000);
    ok(r2 && r2.done === true && r2.st.indexed === 1, '12b rebuild completes with indexed=1', JSON.stringify(r2 && r2.st || r2).slice(0, 240));
    const meta2 = JSON.parse(readText(path.join(cache, 'search.idx.meta')));
    ok(Array.isArray(meta2.roots) && meta2.roots[0] === 'beta' && meta2.rootPaths[0] === media, '12b rebuilt sidecar now records root name beta', JSON.stringify({ roots: meta2.roots, rootPaths: meta2.rootPaths }));
    ok(/开始后台扫描/.test(b2.s.out), '12b root rename (same path) started a background rebuild', b2.s.out.split(/\r?\n/).filter((l) => l.includes('搜索索引')).slice(-2).join(' | '));
    const sr = await req(port2, 'GET', '/api/search?q=gamma_rename_probe', {});
    ok(sr.status === 200 && sr.json && sr.json.entries.some((e) => e.name === 'gamma_rename_probe.txt' && e.rel === 'beta/gamma_rename_probe.txt'), '12b search finds file under new root name prefix beta/', sr.status + ' ' + sr.text.slice(0, 240));
    ok(await stop(b2.s, port2) === true, '12b server exits 0');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
  }
}
console.log(`\nsearchidxasync: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
