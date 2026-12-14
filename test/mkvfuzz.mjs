/* MKV/WebM 两段式读取的异常面验收 (2026-12-15, 第 5 步).
   被测对象: server.js 里的 mkvTracks 与 probeMkv (抠 ebmlId..probeFile 求值).
   做法: 对一份小夹具做逐字节截断 (长度 0 .. 文件末尾) 与头部逐字节破坏 (前 160 字节逐字节取反),
   每一轮都调 mkvTracks 与 probeMkv, 断言不抛异常且返回结构形状合法.
   另外验证超大 Tracks (>1MB) 与超大 Info (>1MB) 走旧路径时输出仍正确, 不抛异常.
   跑法: node test/mkvfuzz.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const a = src.indexOf('function ebmlId');
const b = src.indexOf('function probeFile');
if (a < 0 || b < 0) throw new Error('server.js 里找不到 ebmlId..probeFile 区间');
const code = src.slice(a, b);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mkvfuzz-'));
let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra !== undefined ? ' -- ' + extra : ''));
}

function idBytes(id) {
  const out = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v & 0xff);
  return Buffer.from(out);
}
function sizeBytes(n, forceLen) {
  let len = forceLen || (n < 0x7f ? 1 : (n < 0x3fff ? 2 : (n < 0x1fffff ? 3 : 4)));
  if (n < 0) {
    const bb = Buffer.alloc(len, 0xff);
    bb[0] = (0xff >> len) | (0x80 >> (len - 1));
    return bb;
  }
  if (len === 1) return Buffer.from([0x80 | n]);
  const bb = Buffer.alloc(len);
  bb[0] = (0x80 >> (len - 1)) | Math.floor(n / Math.pow(256, len - 1));
  let rest = n;
  for (let i = len - 1; i >= 1; i--) { bb[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return bb;
}
function el(id, payload, forceLen) {
  return Buffer.concat([idBytes(id), sizeBytes(payload.length, forceLen), payload]);
}
function uint(v, len) {
  const bb = Buffer.alloc(len || 4);
  let rest = v;
  for (let i = bb.length - 1; i >= 0; i--) { bb[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return bb;
}
function f32(v) { const bb = Buffer.alloc(4); bb.writeFloatBE(v); return bb; }
function seekEntry(targetId, pos) {
  return el(0x4dbb, Buffer.concat([el(0x53ab, idBytes(targetId)), el(0x53ac, uint(pos, 8))]));
}
function ebmlHeader() { return el(0x1a45dfa3, Buffer.alloc(20, 0x42)); }
function infoEl({ durMs = 2000, pad = 0 } = {}) {
  const parts = [el(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), el(0x4489, f32(durMs))];
  if (pad > 0) parts.push(el(0xec, Buffer.alloc(pad, 0x41)));
  return el(0x1549a966, Buffer.concat(parts));
}
function tracksEl({ pad = 0 } = {}) {
  const v = el(0xae, Buffer.concat([el(0x83, Buffer.from([1])), el(0x86, Buffer.from('V_MPEG4/ISO/AVC')),
    el(0xe0, Buffer.concat([el(0xb0, uint(1920, 2)), el(0xba, uint(1080, 2))]))]));
  const au = el(0xae, Buffer.concat([el(0x83, Buffer.from([2])), el(0x86, Buffer.from('A_AC3'))]));
  const parts = [v, au];
  if (pad > 0) parts.push(el(0xec, Buffer.alloc(pad, 0x5a)));
  return el(0x1654ae6b, Buffer.concat(parts));
}
function makeMkv({ infoPad = 0, tracksPad = 0, after = 0 } = {}) {
  const ebml = ebmlHeader();
  const segId = idBytes(0x18538067);
  const segPayloadStart = ebml.length + segId.length + 8;
  const info = infoEl({ pad: infoPad });
  const tracks = tracksEl({ pad: tracksPad });
  const shBody = (infoRel, tracksRel) => el(0x114d9b74, Buffer.concat([seekEntry(0x1549a966, infoRel), seekEntry(0x1654ae6b, tracksRel)]));
  let sh = shBody(0, 0);
  const infoRel = sh.length, tracksRel = infoRel + info.length;
  sh = shBody(infoRel, tracksRel);
  const pad = after > 0 ? el(0x1f43b675, Buffer.alloc(after, 0x55)) : Buffer.alloc(0);
  const children = Buffer.concat([sh, info, tracks, pad]);
  const file = Buffer.concat([ebml, segId, sizeBytes(children.length, 8), children]);
  return { file, infoPos: segPayloadStart + infoRel, tracksPos: segPayloadStart + tracksRel };
}

let seq = 0;
function load() {
  const st = { bytes: 0, calls: 0 };
  function readChunkSync(file, start, len) {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const buf = Buffer.allocUnsafe(len);
      const n = fs.readSync(fd, buf, 0, len, start);
      st.bytes += n; st.calls++;
      return buf.subarray(0, n);
    } catch { return null; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) {} } }
  }
  const mod = new Function('readChunkSync', 'evictOldest', 'path', 'rawPlayable', 'isNativeVideoExt', code
    + '; return { mkvTracks, mkvCache, probeMkv };')(
    readChunkSync, (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
    path, () => false, () => false);
  return { mod, st, reset() { st.bytes = 0; st.calls = 0; } };
}
const TRACK_KEYS = ['video', 'audio', 'width', 'height', 'subs', 'subCount', 'audioCount'];
function trackShapeOk(t) {
  if (!t || typeof t !== 'object') return false;
  for (const k of TRACK_KEYS) if (!(k in t)) return false;
  return Array.isArray(t.subs) && typeof t.video === 'string' ? true : (t.video === null && typeof t.audio === 'string') || (t.video === null && t.audio === null);
}
function probeShapeOk(p) {
  return p && typeof p === 'object' && typeof p.container === 'string' && Array.isArray(p.streams)
    && (p.durationSec === null || (typeof p.durationSec === 'number' && p.durationSec > 0))
    && typeof p.native === 'boolean';
}
function safeCall(fn) { try { return { ok: true, v: fn() }; } catch (e) { return { ok: false, e }; } }

/* ---- 1. 逐字节截断 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({});
  const p = path.join(tmp, 'trunc.mkv');
  let threw = 0, badShape = 0, firstBad = '';
  for (let len = 0; len <= fx.file.length; len++) {
    fs.writeFileSync(p, fx.file.subarray(0, len));
    const fst = fs.statSync(p);
    mod.mkvCache.clear(); reset();
    const r1 = safeCall(() => mod.mkvTracks(p, fst));
    const r2 = safeCall(() => mod.probeMkv(p, fst));
    if (!r1.ok || !r2.ok) { threw++; if (!firstBad) firstBad = 'len=' + len + ' ' + (r1.e || r2.e).message; continue; }
    if (!trackShapeOk(r1.v) || !probeShapeOk(r2.v)) { badShape++; if (!firstBad) firstBad = 'len=' + len + ' ' + JSON.stringify({ t: r1.v, p: r2.v }); }
  }
  ok('trunc-1 截断长度 0..' + fx.file.length + ' 共 ' + (fx.file.length + 1) + ' 种: 不抛异常', threw === 0, threw + ' 个异常 ' + firstBad);
  ok('trunc-2 截断后返回结构形状合法', badShape === 0, badShape + ' 个非法 ' + firstBad);
  ok('trunc-3 完整长度时两个函数都给出正确结果', (() => {
    fs.writeFileSync(p, fx.file); const fst = fs.statSync(p); mod.mkvCache.clear();
    const t = mod.mkvTracks(p, fst); const pr = mod.probeMkv(p, fst);
    return t.video === 'avc1' && t.audio === 'ac-3' && t.width === 1920 && t.height === 1080 && pr.durationSec === 2;
  })());
}

/* ---- 2. 头部逐字节破坏 ---- */
{
  const { mod, reset } = load();
  const fx = makeMkv({ after: 100 });
  const p = path.join(tmp, 'corrupt.mkv');
  let threw = 0, badShape = 0, firstBad = '';
  const limit = Math.min(160, fx.file.length);
  for (let off = 0; off < limit; off++) {
    const b = Buffer.from(fx.file);
    b[off] ^= 0xff;
    fs.writeFileSync(p, b);
    const fst = fs.statSync(p);
    mod.mkvCache.clear(); reset();
    const r1 = safeCall(() => mod.mkvTracks(p, fst));
    const r2 = safeCall(() => mod.probeMkv(p, fst));
    if (!r1.ok || !r2.ok) { threw++; if (!firstBad) firstBad = 'off=' + off + ' ' + (r1.e || r2.e).message; continue; }
    if (!trackShapeOk(r1.v) || !probeShapeOk(r2.v)) { badShape++; if (!firstBad) firstBad = 'off=' + off; }
  }
  ok('corrupt-1 前 ' + limit + ' 字节各取反一次: 不抛异常', threw === 0, threw + ' 个异常 ' + firstBad);
  ok('corrupt-2 破坏后返回结构形状合法', badShape === 0, badShape + ' 个非法 ' + firstBad);
}

/* ---- 3. 超大 Tracks / Info (>1MB) 退回旧路径, 输出仍正确 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ tracksPad: 1200000, infoPad: 0 });
  const p = path.join(tmp, 'bigtracks.mkv');
  fs.writeFileSync(p, fx.file); const fst = fs.statSync(p);
  mod.mkvCache.clear(); reset();
  const r = safeCall(() => mod.mkvTracks(p, fst));
  ok('oversize-1 超大 Tracks 不抛异常且轨道字段正确', r.ok && r.v.video === 'avc1' && r.v.audio === 'ac-3' && r.v.width === 1920 && r.v.height === 1080, r.ok ? JSON.stringify(r.v) : r.e.message);
  ok('oversize-2 超大 Tracks 走旧路径: 64KB + min(大小, 8MB)', st.calls === 2 && st.bytes === 65536 + Math.min(fst.size, 8 * 1024 * 1024), JSON.stringify(st));

  const fx2 = makeMkv({ infoPad: 1200000 });
  const p2 = path.join(tmp, 'bigInfo.mkv');
  fs.writeFileSync(p2, fx2.file); const fst2 = fs.statSync(p2);
  mod.mkvCache.clear(); reset();
  const r2 = safeCall(() => mod.probeMkv(p2, fst2));
  ok('oversize-3 超大 Info 不抛异常且时长正确', r2.ok && r2.v.durationSec === 2, r2.ok ? JSON.stringify(r2.v) : r2.e.message);
  ok('oversize-4 超大 Info 走旧路径: 64KB + min(大小, 8MB)', st.calls === 2 && st.bytes === 65536 + Math.min(fst2.size, 8 * 1024 * 1024), JSON.stringify(st));
}

/* ---- 4. 目录里混入零字节文件与只有 EBML 头的文件 ---- */
{
  const { mod } = load();
  const zero = path.join(tmp, 'zero.mkv'); fs.writeFileSync(zero, Buffer.alloc(0));
  const r1 = safeCall(() => mod.mkvTracks(zero, fs.statSync(zero)));
  const r2 = safeCall(() => mod.probeMkv(zero, fs.statSync(zero)));
  ok('empty-1 零字节文件: 两个函数都不抛异常', r1.ok && r2.ok, (r1.e || r2.e || {}).message);
  ok('empty-2 零字节文件返回空轨道与 null 时长', r1.ok && r1.v.video === null && r1.v.audio === null && r2.ok && r2.v.durationSec === null);
  const hdr = path.join(tmp, 'hdr.mkv'); fs.writeFileSync(hdr, ebmlHeader());
  const r3 = safeCall(() => mod.mkvTracks(hdr, fs.statSync(hdr)));
  const r4 = safeCall(() => mod.probeMkv(hdr, fs.statSync(hdr)));
  ok('empty-3 只有 EBML 头: 不抛异常且返回空结果', r3.ok && r3.v.video === null && r4.ok && r4.v.durationSec === null, (r3.e || r4.e || {}).message);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('mkvfuzz: 通过 ' + pass + ' 条, 失败 ' + fails.length + ' 条');
for (const f of fails) console.log('  XX  ' + f);
process.exit(fails.length ? 1 : 0);
