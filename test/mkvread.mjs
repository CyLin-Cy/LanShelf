/* MKV/WebM 两段式读取: mkvTracks 快路径与旧 8MB 路径的对拍 (2026-12-15, 第 3 步).
   被测对象: src/mkv-parse.js 的 createMkvParser 返回的 mkvTracks / mkvFastElement (Q-09 A3: 不再从 server.js 切片求值).
   readChunkSync 注入计数桩, 统计实际读取字节数与调用次数; 夹具是进程内拼出来的 EBML 缓冲写到临时文件.
   覆盖: 快路径只读 64KB / Tracks 超过 64KB 时二次读完整元素 / 超过 1MB 退回旧路径 /
   没有 SeekHead 退回旧路径 / SeekHead 在窗口外退回旧路径 / 错误 SeekID 退回旧路径 /
   未知长度 Segment / 损坏或截断的文件不抛异常 / 只有音频轨 / 文件不存在.
   跑法: node test/mkvread.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { createMkvParser } = require(path.join(ROOT, 'src', 'mkv-parse.js'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mkvread-'));
let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra !== undefined ? ' -- ' + extra : ''));
}

/* ---- EBML 夹具编码 ---- */
function idBytes(id) {
  const out = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v & 0xff);
  return Buffer.from(out);
}
function sizeBytes(n, forceLen) {
  let len = forceLen || (n < 0x7f ? 1 : (n < 0x3fff ? 2 : (n < 0x1fffff ? 3 : 4)));
  if (n < 0) {
    const b = Buffer.alloc(len, 0xff);
    b[0] = (0xff >> len) | (0x80 >> (len - 1));
    return b;
  }
  if (len === 1) return Buffer.from([0x80 | n]);
  const b = Buffer.alloc(len);
  b[0] = (0x80 >> (len - 1)) | Math.floor(n / Math.pow(256, len - 1));
  let rest = n;
  for (let i = len - 1; i >= 1; i--) { b[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return b;
}
function el(id, payload, forceLen) {
  return Buffer.concat([idBytes(id), sizeBytes(payload.length, forceLen), payload]);
}
function uint(v, len) {
  const b = Buffer.alloc(len || 4);
  let rest = v;
  for (let i = b.length - 1; i >= 0; i--) { b[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return b;
}
function seekEntry(targetId, pos) {
  return el(0x4dbb, Buffer.concat([el(0x53ab, idBytes(targetId)), el(0x53ac, uint(pos, 8))]));
}
function ebmlHeader() { return el(0x1a45dfa3, Buffer.alloc(20, 0x42)); }
function infoPayload() {
  return Buffer.concat([el(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), el(0x4489, uint(2000, 4))]);
}
/* 视频轨: V_MPEG4/ISO/AVC + PixelWidth 1920 x PixelHeight 1080; 可选音频轨 / 字幕轨 */
function trackEntry(kind, codec, w, h) {
  const parts = [el(0x83, Buffer.from([kind])), el(0x86, Buffer.from(codec))];
  if (kind === 1) parts.push(el(0xe0, Buffer.concat([el(0xb0, uint(w || 1920, 2)), el(0xba, uint(h || 1080, 2))])));
  if (kind === 2) parts.push(el(0xe1, Buffer.concat([el(0x9f, Buffer.from([6]))])));
  return el(0xae, Buffer.concat(parts));
}
function tracksBuf({ audio = true, subs = 0, pad = 0 } = {}) {
  const parts = [trackEntry(1, 'V_MPEG4/ISO/AVC', 1920, 1080)];
  if (audio) parts.push(trackEntry(2, 'A_AC3'));
  for (let i = 0; i < subs; i++) parts.push(trackEntry(17, 'S_TEXT/UTF8'));
  if (pad > 0) parts.push(el(0xec, Buffer.alloc(pad, 0x5a)));   // Void: 把 Tracks 撑大
  return Buffer.concat(parts);
}
/* 组装一个完整文件. 返回 { file, segPayloadStart, infoPos, tracksPos, tracksRel, infoRel } */
function makeMkv({ tracks = tracksBuf(), seekHead = 'front', unknownSeg = false, padBytes = 0, infoFirst = false } = {}) {
  const ebml = ebmlHeader();
  const segId = idBytes(0x18538067);
  const segPayloadStart = ebml.length + segId.length + 8;
  const info = el(0x1549a966, infoPayload());
  const tracksEl = el(0x1654ae6b, tracks);
  const pad = padBytes > 0 ? el(0x1f43b675, Buffer.alloc(padBytes, 0x55)) : Buffer.alloc(0);
  const mkSeek = (infoRel, tracksRel) => {
    const entries = [seekEntry(0x1549a966, infoRel), seekEntry(0x1654ae6b, tracksRel)];
    return el(0x114d9b74, Buffer.concat(entries));
  };
  let seekHeadBuf = Buffer.alloc(0);
  if (seekHead === 'front') seekHeadBuf = mkSeek(0, 0);
  const shLen = seekHeadBuf.length;
  let infoRel, tracksRel;
  if (seekHead === 'front') { infoRel = shLen; tracksRel = infoRel + info.length; }
  else if (seekHead === 'end') { infoRel = 0; tracksRel = info.length; }
  else { infoRel = 0; tracksRel = info.length; }   // none / bad
  if (seekHead === 'front') seekHeadBuf = mkSeek(infoRel, tracksRel);
  if (seekHead === 'bad') {
    // SeekHead 的 Tracks 条目指向 Info 的偏移 (SeekID 是 Tracks, 但偏移处元素 ID 是 Info)
    seekHeadBuf = mkSeek(0, 0);
    seekHeadBuf = el(0x114d9b74, Buffer.concat([seekEntry(0x1549a966, 0), seekEntry(0x1654ae6b, 0)]));
    infoRel = shLen; tracksRel = shLen + info.length;
  }
  const children = seekHead === 'front' || seekHead === 'bad'
    ? Buffer.concat([seekHeadBuf, info, tracksEl, pad])
    : seekHead === 'end'
      ? Buffer.concat([info, tracksEl, pad, seekHeadBuf])
      : Buffer.concat([info, tracksEl, pad]);
  const segSize = unknownSeg ? sizeBytes(-1, 8) : sizeBytes(children.length, 8);
  const file = Buffer.concat([ebml, segId, segSize, children]);
  const infoPos = segPayloadStart + infoRel;
  const tracksPos = segPayloadStart + tracksRel;
  return { file, segPayloadStart, infoPos, tracksPos, tracksRel, infoRel };
}

let seq = 0;
function writeFixture(file) {
  const p = path.join(tmp, 'f' + (seq++) + '.mkv');
  fs.writeFileSync(p, file);
  return p;
}
/* 每个用例都重新载入一份沙箱, 读字节数与调用次数从外部闭包取 */
function load() {
  const st = { bytes: 0, calls: 0, log: [] };
  function readChunkSync(file, start, len) {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const buf = Buffer.allocUnsafe(len);
      const n = fs.readSync(fd, buf, 0, len, start);
      st.bytes += n; st.calls++; st.log.push([start, len, n]);
      return buf.subarray(0, n);
    } catch { return null; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) {} } }
  }
  const mod = createMkvParser({
    readChunkSync,
    evictOldest: (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
    path,
    rawPlayable: () => false,
  });
  return { mod, st, reset() { st.bytes = 0; st.calls = 0; st.log.length = 0; } };
}
const run = (fx) => { const p = writeFixture(fx.file); const st = fs.statSync(p); return { p, st }; };
const EXPECT = { video: 'avc1', audio: 'ac-3', width: 1920, height: 1080, channels: 6, subs: [], subCount: 0, audioCount: 1 };

/* ---- 1. 快路径: 只读 64KB, 输出与期望逐字段一致 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({});
  const { p, st: fst } = run(fx);
  const got = mod.mkvTracks(p, fst);
  ok('fast-1 输出逐字段一致', JSON.stringify(got) === JSON.stringify(EXPECT), JSON.stringify(got));
  ok('fast-1b 快路径透传 Channels=6 -> channels=6', got.channels === 6, got.channels);
  ok('fast-2 只读一次, 字节数 = min(文件大小, 64KB)', st.calls === 1 && st.bytes === Math.min(fst.size, 65536) && st.log[0][0] === 0, JSON.stringify(st.log));
  ok('fast-3 第二次调用命中 mkvCache, 不再读盘', (() => { reset(); const again = mod.mkvTracks(p, fst); return again === got && st.calls === 0; })());
}

/* ---- 2. Tracks 超过 64KB: 第二次只读完整元素 ---- */
{
  const { mod, st, reset } = load();
  const tracks = tracksBuf({ pad: 100000 });
  const fx = makeMkv({ tracks });
  ok('big-1 夹具: Tracks 元素超过 64KB', fx.file.length > 65536 && tracks.length > 100000, tracks.length);
  const { p, st: fst } = run(fx);
  const got = mod.mkvTracks(p, fst);
  ok('big-2 输出仍正确 (轨道在填充之前)', JSON.stringify(got) === JSON.stringify(EXPECT), JSON.stringify(got));
  ok('big-3 读两次: 头 64KB + 完整元素', st.calls === 2 && st.log[0][1] === 65536 && st.log[1][0] === fx.tracksPos, JSON.stringify(st.log));
  ok('big-4 读取总量小于旧路径的 8MB', st.bytes < 8 * 1024 * 1024 && st.bytes === 65536 + (fst.size - fx.tracksPos), st.bytes);
}

/* ---- 3. Tracks 超过 1MB 上限: 退回旧路径, 读满 min(文件大小, 8MB) ---- */
{
  const { mod, st, reset } = load();
  const tracks = tracksBuf({ pad: 1200000 });
  const fx = makeMkv({ tracks });
  const { p, st: fst } = run(fx);
  ok('limit-1 夹具: 元素总长超过 1MB', fx.file.length > mod.MKV_FAST_ELEMENT_MAX, fx.file.length);
  const got = mod.mkvTracks(p, fst);
  ok('limit-2 退回旧路径后输出一致', JSON.stringify(got) === JSON.stringify(EXPECT), JSON.stringify(got));
  ok('limit-3 先读 64KB 再读 min(大小, 8MB)', st.calls === 2 && st.log[0][1] === 65536 && st.log[1][1] === Math.min(fst.size, 8 * 1024 * 1024) && st.log[1][0] === 0, JSON.stringify(st.log));
}

/* ---- 4. 没有 SeekHead / 在窗口外 / 错误 SeekID: 退回旧路径 ---- */
for (const mode of ['none', 'end', 'bad']) {
  const { mod, st, reset } = load();
  const opts = mode === 'end' ? { seekHead: 'end', padBytes: 70000 } : { seekHead: mode };
  const fx = makeMkv(opts);
  const { p, st: fst } = run(fx);
  const got = mod.mkvTracks(p, fst);
  ok('fallback-' + mode + '-1 输出与期望一致', JSON.stringify(got) === JSON.stringify(EXPECT), JSON.stringify(got));
  ok('fallback-' + mode + '-3 旧 8MB 路径透传 channels=6', got.channels === 6, got.channels);
  ok('fallback-' + mode + '-2 走了旧路径: 有第二次从 0 开始的 min(大小, 8MB) 读取',
    st.calls === 2 && st.log[1][0] === 0 && st.log[1][1] === Math.min(fst.size, 8 * 1024 * 1024), JSON.stringify(st.log));
}
{
  // 没有 SeekHead 的大文件 (>8MB): 旧路径只能读 8MB, Tracks 在头里仍能读到
  const { mod, st, reset } = load();
  const fx = makeMkv({ seekHead: 'none', padBytes: 9 * 1024 * 1024 });
  const { p, st: fst } = run(fx);
  const got = mod.mkvTracks(p, fst);
  ok('fallback-none-big 输出正确', JSON.stringify(got) === JSON.stringify(EXPECT), JSON.stringify(got));
  ok('fallback-none-big 读取 = 64KB + 8MB', st.calls === 2 && st.bytes === 65536 + 8 * 1024 * 1024, JSON.stringify(st.log.map((x) => x[1])));
}

/* ---- 5. 未知长度 Segment ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ unknownSeg: true });
  const { p, st: fst } = run(fx);
  const got = mod.mkvTracks(p, fst);
  ok('unknown-seg-1 未知长度 Segment 走快路径且输出一致', JSON.stringify(got) === JSON.stringify(EXPECT) && st.calls === 1, JSON.stringify({ got, log: st.log }));
}

/* ---- 6. 只有音频 / 字幕轨 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ tracks: tracksBuf({ audio: true, subs: 2 }) });
  // 去掉视频轨: 用只有音频与字幕的 tracks 重新拼
  const onlyAudioSubs = Buffer.concat([trackEntry(2, 'A_AC3'), trackEntry(17, 'S_TEXT/UTF8'), trackEntry(17, 'S_TEXT/UTF8')]);
  const fx2 = makeMkv({ tracks: onlyAudioSubs });
  const { p, st: fst } = run(fx2);
  const got = mod.mkvTracks(p, fst);
  ok('audio-only-1 只有音频与字幕时快路径仍接受', got.audio === 'ac-3' && got.video === null && got.subCount === 2 && got.audioCount === 1 && got.channels === 6 && st.calls === 1, JSON.stringify({ got, log: st.log }));
}

/* ---- 7. 损坏 / 截断 / 不存在: 不抛异常 ---- */
{
  const { mod, st, reset } = load();
  const garbage = path.join(tmp, 'garbage.mkv');
  fs.writeFileSync(garbage, Buffer.alloc(200000, 0x77));
  let threw = false, got = null;
  try { got = mod.mkvTracks(garbage, fs.statSync(garbage)); } catch (_) { threw = true; }
  ok('broken-1 随机字节文件不抛异常且返回空结构', !threw && got && got.video === null && got.audio === null && got.width === 0 && got.subCount === 0, JSON.stringify(got));
  ok('broken-2 随机字节文件走旧路径: 共读 64KB + min(大小, 8MB)', st.calls === 2 && st.log[1][1] === 200000, JSON.stringify(st.log));

  const fx = makeMkv({});
  const truncated = path.join(tmp, 'trunc.mkv');
  fs.writeFileSync(truncated, fx.file.subarray(0, fx.tracksPos + 6));   // 截在 Tracks 元素头中间
  reset(); threw = false; got = null;
  try { got = mod.mkvTracks(truncated, fs.statSync(truncated)); } catch (_) { threw = true; }
  ok('broken-3 截断文件不抛异常', !threw && got && got.video === null, JSON.stringify(got));

  reset(); threw = false; got = null;
  try { got = mod.mkvTracks(path.join(tmp, 'nope.mkv'), { size: 1000, mtimeMs: 1 }); } catch (_) { threw = true; }
  ok('broken-4 文件不存在不抛异常, 返回空结构', !threw && got && got.video === null && got.audio === null, JSON.stringify(got));
}

/* ---- 8. 声明的长度撒谎: 文件比 Tracks 声明的短 -> 退回旧路径, 不越界读 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({});
  const cut = fx.file.subarray(0, fx.file.length - 3);
  const { p, st: fst } = run({ file: cut });
  let threw = false, got = null;
  try { got = mod.mkvTracks(p, fst); } catch (_) { threw = true; }
  ok('lie-1 声明长度超出实际文件时不抛异常', !threw && got && typeof got === 'object', JSON.stringify(got));
  ok('lie-2 没有按撒谎的声明长度去读超过文件末尾', st.log.every((x) => x[0] + x[2] <= fst.size), JSON.stringify({ size: fst.size, log: st.log }));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('mkvread: 通过 ' + pass + ' 条, 失败 ' + fails.length + ' 条');
for (const f of fails) console.log('  XX  ' + f);
process.exit(fails.length ? 1 : 0);
