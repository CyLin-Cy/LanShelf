/* MKV/WebM 时长读取: probeMkv 两段式路径与 mkvHeaderDuration 窗口语义 (2026-12-15, 第 4 步).
   被测对象: server.js 里的 probeMkv / mkvInfoDuration / mkvHeaderDuration.
   做法: 从 server.js 抠 ebmlId..probeFile 求值, 注入计数版 readChunkSync 与 rawPlayable 桩.
   覆盖:
     - probeMkv 快路径只读 min(大小, 64KB), 时长与 Info 里的 Duration 一致
     - Info 元素超过 64KB 时补读完整元素, 时长仍正确
     - Info 元素超过 1MB 退回旧路径, 读 64KB + min(大小, 8MB)
     - 没有 SeekHead 退回旧路径, 时长仍正确
     - mkvHeaderDuration: 已知 Segment 长度大于读窗口时不再返回 0 (Info 在窗口内)
     - mkvHeaderDuration: 未知长度 Segment 仍按窗口边界解析
     - mkvHeaderDuration: Info 在窗口外返回 0; 截断的 Info 返回 0 且不抛异常
   跑法: node test/mkvtime.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const a = src.indexOf('function ebmlId');
const b = src.indexOf('function probeFile');
if (a < 0 || b < 0) throw new Error('server.js 里找不到 ebmlId..probeFile 区间');
const code = src.slice(a, b);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mkvtime-'));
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
/* Info: TimestampScale = 1ms (0x0F4240), Duration = durMs. pad>0 时在 Duration 之后塞 Void 撑大 Info */
function infoEl({ durMs = 2000, pad = 0 } = {}) {
  const parts = [el(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), el(0x4489, f32(durMs))];
  if (pad > 0) parts.push(el(0xec, Buffer.alloc(pad, 0x41)));
  return el(0x1549a966, Buffer.concat(parts));
}
function cluster(payloadLen) { return el(0x1f43b675, Buffer.alloc(payloadLen, 0x55)); }

/* 组装完整文件. layout:
   front: SeekHead(Info + Tracks) | Info | Tracks | Cluster(padAfter)
   none : Info | Tracks | Cluster(padAfter)
   end  : Info | Tracks | Cluster(padAfter) | SeekHead(Info + Tracks) */
function makeMkv({ durMs = 2000, infoPad = 0, seekHead = 'front', unknownSeg = false, padAfter = 0 } = {}) {
  const ebml = ebmlHeader();
  const segId = idBytes(0x18538067);
  const segPayloadStart = ebml.length + segId.length + 8;
  const info = infoEl({ durMs, pad: infoPad });
  const track = el(0x1654ae6b, el(0xae, Buffer.concat([el(0x83, Buffer.from([1])), el(0x86, Buffer.from('V_MPEG4/ISO/AVC'))])));
  const pad = padAfter > 0 ? cluster(padAfter) : Buffer.alloc(0);
  const shBody = (infoRel, tracksRel) => el(0x114d9b74, Buffer.concat([seekEntry(0x1549a966, infoRel), seekEntry(0x1654ae6b, tracksRel)]));
  let sh = Buffer.alloc(0), infoRel = 0, tracksRel = 0;
  if (seekHead === 'front') {
    sh = shBody(0, 0);
    infoRel = sh.length; tracksRel = infoRel + info.length;
    sh = shBody(infoRel, tracksRel);
  } else if (seekHead === 'end') {
    infoRel = 0; tracksRel = info.length;
    sh = shBody(infoRel, tracksRel);
  }
  const children = seekHead === 'front' ? Buffer.concat([sh, info, track, pad])
    : seekHead === 'end' ? Buffer.concat([info, track, pad, sh])
      : Buffer.concat([info, track, pad]);
  const segSize = unknownSeg ? sizeBytes(-1, 8) : sizeBytes(children.length, 8);
  const file = Buffer.concat([ebml, segId, segSize, children]);
  return { file, segPayloadStart, infoPos: segPayloadStart + infoRel, infoLen: info.length, tracksPos: segPayloadStart + tracksRel };
}

let seq = 0;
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
  const mod = new Function('readChunkSync', 'evictOldest', 'path', 'rawPlayable', 'isNativeVideoExt', code
    + '; return { probeMkv, mkvHeaderDuration, mkvInfoDuration, mkvElement, mkvSeekIndex, mkvSeekTarget };')(
    readChunkSync, (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
    path, () => false, () => false);
  return { mod, st, reset() { st.bytes = 0; st.calls = 0; st.log.length = 0; } };
}
function writeFile(file) { const p = path.join(tmp, 't' + (seq++) + '.mkv'); fs.writeFileSync(p, file); return p; }

/* ---- 1. probeMkv 快路径 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ durMs: 2000 });
  const p = writeFile(fx.file); const fst = fs.statSync(p);
  const info = mod.probeMkv(p, fst);
  ok('fast-1 时长 2 秒', info.durationSec === 2, JSON.stringify(info));
  ok('fast-2 形状: container/streams/durationSec/native', info.container === 'mkv' && Array.isArray(info.streams) && info.streams.length === 0 && info.native === false, JSON.stringify(info));
  ok('fast-3 只读一次 64KB (文件本身小于 64KB 时读文件大小)', st.calls === 1 && st.bytes === Math.min(fst.size, 65536), JSON.stringify(st.log));
  ok('fast-4 文件小于 64KB 时读 min(大小, 64KB)', fst.size < 65536 && st.bytes === fst.size, fst.size + ' / ' + st.bytes);
}

/* ---- 2. 文件大于 64KB 且 Info 在头 64KB 内: 只读 64KB ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ durMs: 1500, padAfter: 200000 });
  const p = writeFile(fx.file); const fst = fs.statSync(p);
  ok('fast-5 夹具大于 64KB', fst.size > 65536, fst.size);
  const info = mod.probeMkv(p, fst);
  ok('fast-6 大文件仍只读 64KB, 时长正确', info.durationSec === 1.5 && st.calls === 1 && st.bytes === 65536, JSON.stringify({ dur: info.durationSec, log: st.log }));
}

/* ---- 3. Info 元素超过 64KB: 补读完整元素 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ durMs: 2500, infoPad: 100000, padAfter: 50000 });
  ok('big-1 夹具: Info 元素超过 64KB', fx.infoLen > 65536 && fx.file.length > 65536, fx.infoLen);
  const p = writeFile(fx.file); const fst = fs.statSync(p);
  const info = mod.probeMkv(p, fst);
  ok('big-2 时长正确', info.durationSec === 2.5, JSON.stringify(info));
  ok('big-3 读两次: 头 64KB + 完整 Info 元素', st.calls === 2 && st.log[0][1] === 65536 && st.log[1][0] === fx.infoPos && st.log[1][1] === fx.infoLen, JSON.stringify({ log: st.log, infoPos: fx.infoPos, infoLen: fx.infoLen }));
  ok('big-4 读取总量 = 64KB + Info 元素长度, 远小于旧路径的 8MB', st.bytes === 65536 + fx.infoLen && st.bytes < 8 * 1024 * 1024, st.bytes);
}

/* ---- 4. Info 元素超过 1MB: 退回旧路径 ---- */
{
  const { mod, st, reset } = load();
  const fx = makeMkv({ durMs: 3000, infoPad: 1200000 });
  const p = writeFile(fx.file); const fst = fs.statSync(p);
  ok('limit-1 夹具: Info 元素总长超过 1MB', fx.infoLen > 1024 * 1024, fx.infoLen);
  const info = mod.probeMkv(p, fst);
  ok('limit-2 退回旧路径后时长仍正确 (Duration 在 Info 开头, 落在 8MB 内)', info.durationSec === 3, JSON.stringify(info));
  ok('limit-3 读 64KB + min(大小, 8MB)', st.calls === 2 && st.log[0][1] === 65536 && st.log[1][0] === 0 && st.log[1][1] === Math.min(fst.size, 8 * 1024 * 1024), JSON.stringify(st.log));
}

/* ---- 5. 没有 SeekHead / 在窗口外: 退回旧路径 ---- */
for (const mode of ['none', 'end']) {
  const { mod, st, reset } = load();
  const fx = makeMkv({ durMs: 1200, seekHead: mode, padAfter: mode === 'end' ? 70000 : 0 });
  const p = writeFile(fx.file); const fst = fs.statSync(p);
  const info = mod.probeMkv(p, fst);
  ok('fallback-' + mode + '-1 时长正确', info.durationSec === 1.2, JSON.stringify(info));
  ok('fallback-' + mode + '-2 走了旧路径: 64KB + 从 0 开始的 min(大小, 8MB)', st.calls === 2 && st.log[1][0] === 0 && st.log[1][1] === Math.min(fst.size, 8 * 1024 * 1024), JSON.stringify(st.log));
}

/* ---- 6. mkvHeaderDuration: 已知 Segment 长度大于窗口 ---- */
{
  const { mod } = load();
  // 完整文件声明了真实长度; 只给它前 64KB 当"头窗口" (模拟旧 8MB 头没读完整个 Segment)
  const fx = makeMkv({ durMs: 2000, padAfter: 200000 });
  ok('window-1 夹具: 已知 Segment 长度大于窗口', fx.file.length > 65536);
  const head = fx.file.subarray(0, 65536);
  ok('window-2 已知长度大于窗口时不再返回 0 (Info 在窗口内)', mod.mkvHeaderDuration(head) === 2, String(mod.mkvHeaderDuration(head)));
  // 同一份文件, Segment 长度字段改成未知长度: 仍解析出 2 秒
  const fxUnk = makeMkv({ durMs: 2000, padAfter: 200000, unknownSeg: true });
  const headUnk = fxUnk.file.subarray(0, 65536);
  ok('window-3 未知长度 Segment 按窗口边界解析', mod.mkvHeaderDuration(headUnk) === 2, String(mod.mkvHeaderDuration(headUnk)));
  // 窗口再小到只覆盖 EBML 头与部分 Segment: Info 被截断 -> 0
  const tiny = fx.file.subarray(0, fx.infoPos + 8);
  ok('window-4 Info 被截断时返回 0', mod.mkvHeaderDuration(tiny) === 0, String(mod.mkvHeaderDuration(tiny)));
  // Info 在窗口外 (Cluster 填充挡在 Info 前面): 返回 0
  const ebml = ebmlHeader();
  const info = infoEl({ durMs: 2000 });
  const far = Buffer.concat([ebml, el(0x18538067, Buffer.concat([cluster(100000), info]))]);
  ok('window-5 Info 在窗口外时返回 0', mod.mkvHeaderDuration(far.subarray(0, 65536)) === 0, String(mod.mkvHeaderDuration(far.subarray(0, 65536))));
  ok('window-6 同一文件给足整段时仍能读出 2 秒', mod.mkvHeaderDuration(far) === 2, String(mod.mkvHeaderDuration(far)));
  // 未知长度的顶层非 Segment 元素跨出窗口: 返回 0, 不越界
  const badTop = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), Buffer.alloc(20)]);
  ok('window-7 顶层非 Segment 未知长度元素不抛异常且返回 0', (() => { try { return mod.mkvHeaderDuration(badTop) === 0; } catch (_) { return false; } })());
  ok('window-8 随机字节返回 0', mod.mkvHeaderDuration(Buffer.alloc(4096, 0x77)) === 0);
  ok('window-9 null / 空缓冲返回 0', mod.mkvHeaderDuration(null) === 0 && mod.mkvHeaderDuration(Buffer.alloc(0)) === 0);
}

/* ---- 7. 时长边界: 7 天上限, 非法 Duration / Scale ---- */
{
  const { mod } = load();
  const mk = (durMs, scaleBytes) => {
    const parts = [el(0x4489, f32(durMs))];
    if (scaleBytes) parts.unshift(el(0x2ad7b1, scaleBytes));
    return el(0x18538067, el(0x1549a966, Buffer.concat(parts)));
  };
  ok('edge-1 7 天以上返回 0', mod.mkvHeaderDuration(mk(8 * 24 * 3600 * 1000)) === 0, String(mod.mkvHeaderDuration(mk(8 * 24 * 3600 * 1000))));
  ok('edge-2 默认 TimestampScale = 1ms (不写 Scale 时)', mod.mkvHeaderDuration(mk(2000)) === 2, String(mod.mkvHeaderDuration(mk(2000))));
  ok('edge-3 自定义 TimestampScale (100000 ns) 参与换算', mod.mkvHeaderDuration(mk(20000, Buffer.from([0x01, 0x86, 0xa0]))) === 2, String(mod.mkvHeaderDuration(mk(20000, Buffer.from([0x01, 0x86, 0xa0])))));
  ok('edge-4 Duration 为 0 返回 0', mod.mkvHeaderDuration(mk(0)) === 0);
  // 8 字节 double Duration
  const d8 = Buffer.alloc(8); d8.writeDoubleBE(2500);
  const info8 = el(0x18538067, el(0x1549a966, Buffer.concat([el(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), el(0x4489, d8)])));
  ok('edge-5 8 字节 double Duration', mod.mkvHeaderDuration(info8) === 2.5, String(mod.mkvHeaderDuration(info8)));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('mkvtime: 通过 ' + pass + ' 条, 失败 ' + fails.length + ' 条');
for (const f of fails) console.log('  XX  ' + f);
process.exit(fails.length ? 1 : 0);
