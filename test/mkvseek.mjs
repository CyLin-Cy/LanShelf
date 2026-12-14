/* MKV/WebM 两段式读取的纯解析函数自检 (2026-12-15).
   被测对象: server.js 里的 mkvElement / mkvSeekIndex / mkvSeekTarget.
   做法与 dpcheck 相同: 从 server.js 抠出 ebmlId..mkvTracks 的源码在沙箱里求值, 不启动服务.
   覆盖: 正常 SeekHead / 没有 SeekHead / SeekHead 在窗口外 / 错误 SeekID / 偏移越界 /
   SeekPosition 相对 Segment 负载起点 / 元素跨出窗口 / 元素长度超过文件或 Segment /
   未知长度 Segment / 截断的 EBML 头 / 重复条目只认第一个.
   跑法: node test/mkvseek.mjs */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const a = src.indexOf('function ebmlId');
const b = src.indexOf('function mkvReadTracks');
if (a < 0 || b < 0) throw new Error('server.js 里找不到 ebmlId..mkvReadTracks 区间');
const code = src.slice(a, b);
const mod = new Function(code
  + '; return { mkvElement, mkvSeekIndex, mkvSeekTarget, MKV_HEAD_WINDOW, MKV_FAST_ELEMENT_MAX,'
  + ' MKV_TRACKS, MKV_INFO, MKV_SEEKHEAD, MKV_SEGMENT };')();

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra !== undefined ? ' -- ' + extra : ''));
}

/* ---- EBML 夹具编码: 只编本套件用到的 ID 与长度 ---- */
function idBytes(id) {
  const out = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v & 0xff);
  return Buffer.from(out);
}
function sizeBytes(n, forceLen) {
  let len = forceLen || (n < 0x7f ? 1 : (n < 0x3fff ? 2 : (n < 0x1fffff ? 3 : 4)));
  if (n < 0) {                       // 未知长度: 长度位全 1
    const b = Buffer.alloc(len, 0xff);
    b[0] = (0xff >> len) | (0x80 >> (len - 1));
    return b;
  }
  if (len === 1) return Buffer.from([0x80 | n]);
  const b = Buffer.alloc(len);
  b[0] = (0x80 >> (len - 1)) | (n / Math.pow(256, len - 1));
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
function tracksPayload() {
  const track = el(0xae, Buffer.concat([el(0x83, Buffer.from([1])), el(0x86, Buffer.from('V_MPEG4/ISO/AVC'))]));
  return track;
}
function cluster(n) { return el(0x1f43b675, Buffer.alloc(n, 0x55)); }

/* 组装一个带 SeekHead 的完整文件头窗口. 偏移先占位, 再按真实位置回填.
   layout: 顺序是 EBML 头 / Segment( SeekHead, Info, Tracks, Cluster... ).
   SeekPosition 是相对 Segment 负载起点的偏移, 所以 = 元素在文件里的偏移 - seg.payload. */
function build({ infoLen = 0, tracksLen = 0, unknownSeg = false, withSeekHead = true, seekHeadAtEnd = false,
  extraAfter = 0, omitTrackSeek = false, omitInfoSeek = false, fakeTrackPos = null } = {}) {
  const info = el(0x1549a966, infoLen > 0 ? Buffer.concat([infoPayload(), Buffer.alloc(infoLen, 0x41)]) : infoPayload());
  const tracks = el(0x1654ae6b, tracksLen > 0 ? Buffer.concat([tracksPayload(), Buffer.alloc(tracksLen, 0x42)]) : tracksPayload());
  const pad = extraAfter > 0 ? cluster(extraAfter) : Buffer.alloc(0);
  const ebml = ebmlHeader();
  const segId = idBytes(0x18538067);
  const segPayloadStart = ebml.length + segId.length + 8;   // 8 字节长度占位
  const seekLen = 256;
  const placeholderSeek = withSeekHead ? el(0x114d9b74, Buffer.alloc(seekLen, 0)) : Buffer.alloc(0);
  const seekPos = segPayloadStart;
  const infoPos = segPayloadStart + placeholderSeek.length;
  const tracksPos = infoPos + info.length;
  const infoRel = infoPos - segPayloadStart;
  const tracksRel = tracksPos - segPayloadStart;
  const entries = [];
  if (withSeekHead) {
    if (!omitInfoSeek) entries.push(seekEntry(0x1549a966, infoRel));
    if (!omitTrackSeek) entries.push(seekEntry(0x1654ae6b, fakeTrackPos !== null ? fakeTrackPos : tracksRel));
  }
  // 先编真实的 SeekHead, 再补齐占位长度 (用未知长度写法更简单, 但这里用定长 8 字节的 SeekPosition 让总长可控)
  let seekHead = Buffer.alloc(0);
  if (withSeekHead) {
    const body = Buffer.concat(entries);
    seekHead = el(0x114d9b74, body);
    // 用未知长度 SeekHead 的写法? 不: 直接按实际 body 长度编, 再在末尾补到 seekLen 的"Void"元素
    const voidNeed = seekLen - body.length;
    if (voidNeed >= 0) {
      // Void 元素 (0xec) 的负载长度 = voidNeed - 头长度; 头长度 1 字节 ID + 1~2 字节长度
      let headLen = 2;
      if (voidNeed - 2 >= 0x7f) headLen = 3;
      if (voidNeed - headLen >= 0) seekHead = el(0x114d9b74, Buffer.concat([body, el(0xec, Buffer.alloc(voidNeed - headLen, 0))]));
    }
  }
  const segChildren = seekHeadAtEnd
    ? Buffer.concat([info, tracks, pad, seekHead])
    : Buffer.concat([seekHead, info, tracks, pad]);
  const segSize = unknownSeg ? sizeBytes(-1, 8) : sizeBytes(segChildren.length, 8);
  const file = Buffer.concat([ebml, segId, segSize, segChildren]);
  return { file, segPayloadStart, infoPos, tracksPos, info, tracks, seekHead, infoRel, tracksRel };
}

/* ---- 1. mkvElement 基础 ---- */
{
  const t = el(0x1654ae6b, tracksPayload());
  const tp = tracksPayload();
  const e = mod.mkvElement(t, 0);
  ok('element-1 ID/负载起点/长度', e && e.id === 0x1654ae6b && e.payload === t.length - tp.length && e.size === tp.length && e.end === t.length && e.inBuf && !e.unknown, JSON.stringify(e));
  ok('element-2 截断的元素头返回 null', mod.mkvElement(Buffer.from([0x16, 0x54]), 0) === null);
  ok('element-3 偏移越界返回 null', mod.mkvElement(t, t.length) === null && mod.mkvElement(t, -1) === null && mod.mkvElement(null, 0) === null);
  const cut = t.subarray(0, t.length - 2);
  const ec = mod.mkvElement(cut, 0);
  ok('element-4 负载不完整时 inBuf 为 false 且 end 超过缓冲长度', ec && ec.inBuf === false && ec.end > cut.length && ec.size === tp.length, JSON.stringify(ec));
  const unk = Buffer.concat([idBytes(0x1654ae6b), sizeBytes(-1, 8), Buffer.alloc(30, 0x11)]);
  const eu = mod.mkvElement(unk, 0);
  ok('element-5 未知长度按窗口剩余计', eu && eu.unknown === true && eu.size === 30 && eu.end === unk.length && eu.inBuf);
  ok('element-6 常量: 窗口 64KB, 元素上限 1MB', mod.MKV_HEAD_WINDOW === 65536 && mod.MKV_FAST_ELEMENT_MAX === 1048576);
}

/* ---- 2. mkvSeekIndex 正常路径 ---- */
{
  const fx = build();
  ok('index-1 夹具本身在窗口内', fx.file.length <= mod.MKV_HEAD_WINDOW, fx.file.length);
  const idx = mod.mkvSeekIndex(fx.file);
  ok('index-2 找到 Segment 且负载起点正确', idx && idx.seg.payload === fx.segPayloadStart && !idx.seg.unknown, idx && idx.seg.payload);
  ok('index-3 SeekHead 解析出 Tracks 与 Info 两个条目', idx && idx.seeks && idx.seeks.get(0x1654ae6b) === fx.tracksRel && idx.seeks.get(0x1549a966) === fx.infoRel, idx && idx.seeks && [...idx.seeks]);
  ok('index-4 SeekPosition 是相对 Segment 负载起点', fx.tracksRel === fx.tracksPos - fx.segPayloadStart && fx.tracksRel !== fx.tracksPos);
  ok('index-5 没有 EBML 头的随机缓冲返回 null', mod.mkvSeekIndex(Buffer.alloc(64, 7)) === null);
  ok('index-6 空/过短缓冲返回 null', mod.mkvSeekIndex(null) === null && mod.mkvSeekIndex(Buffer.alloc(8)) === null);
}

/* ---- 3. 没有 SeekHead ---- */
{
  const fx = build({ withSeekHead: false });
  const idx = mod.mkvSeekIndex(fx.file);
  ok('index-7 没有 SeekHead: 仍给出 seg, seeks 为 null', idx && idx.seg.payload === fx.segPayloadStart && idx.seeks === null, JSON.stringify(idx && { seg: idx.seg, seeks: idx.seeks }));
}

/* ---- 4. SeekHead 在窗口外 (被一个很大的 Cluster 挡在后面) ---- */
{
  const fx = build({ seekHeadAtEnd: true, extraAfter: 70000 });
  const idx = mod.mkvSeekIndex(fx.file.subarray(0, mod.MKV_HEAD_WINDOW));
  ok('index-8 SeekHead 在 64KB 之外: seeks 为 null', idx && idx.seeks === null, JSON.stringify(idx && { seg: idx.seg && idx.seg.payload, seeks: idx.seeks }));
}

/* ---- 5. 未知长度 Segment ---- */
{
  const fx = build({ unknownSeg: true });
  const idx = mod.mkvSeekIndex(fx.file);
  ok('index-9 未知长度 Segment: seg.unknown 为 true 且仍解析 SeekHead', idx && idx.seg.unknown === true && idx.seeks && idx.seeks.get(0x1654ae6b) === fx.tracksRel);
}

/* ---- 6. mkvSeekTarget 正常与边界 ---- */
{
  const fx = build();
  const idx = mod.mkvSeekIndex(fx.file);
  const size = fx.file.length;
  const t = mod.mkvSeekTarget(fx.file, idx, 0x1654ae6b, size);
  ok('target-1 Tracks 定位: 绝对偏移与负载起点正确', t && t.abs === fx.tracksPos && t.payload === fx.tracksPos + 5 && t.size === fx.tracks.length - 5 && t.end === fx.tracksPos + fx.tracks.length, JSON.stringify(t));
  const i = mod.mkvSeekTarget(fx.file, idx, 0x1549a966, size);
  ok('target-2 Info 定位', i && i.abs === fx.infoPos && i.size === fx.info.length - 5, JSON.stringify(i));
  ok('target-3 不在 SeekHead 里的 ID 返回 null', mod.mkvSeekTarget(fx.file, idx, 0x1f43b675, size) === null);
  ok('target-4 fileSize 非法返回 null', mod.mkvSeekTarget(fx.file, idx, 0x1654ae6b, 0) === null && mod.mkvSeekTarget(fx.file, idx, 0x1654ae6b, -1) === null);

  // 错误 SeekID 指向的偏移: 把 Tracks 的 SeekPosition 指向 Info 的位置
  const wrong = build({ fakeTrackPos: null });
  const wrongIdx = mod.mkvSeekIndex(wrong.file);
  wrongIdx.seeks.set(0x1654ae6b, wrong.infoRel);
  ok('target-5 偏移处的元素 ID 不是 Tracks: 返回 null', mod.mkvSeekTarget(wrong.file, wrongIdx, 0x1654ae6b, wrong.file.length) === null);

  // 偏移越界: 大于窗口 / 大于文件
  const out = build();
  const outIdx = mod.mkvSeekIndex(out.file);
  outIdx.seeks.set(0x1654ae6b, 999999);
  ok('target-6 偏移超出窗口返回 null', mod.mkvSeekTarget(out.file, outIdx, 0x1654ae6b, out.file.length) === null);
  outIdx.seeks.set(0x1654ae6b, out.tracksRel);
  ok('target-7 元素末尾超过文件大小返回 null', mod.mkvSeekTarget(out.file, outIdx, 0x1654ae6b, out.tracksPos + 5) === null);
  ok('target-8 负偏移 / 非数字返回 null', (() => { outIdx.seeks.set(0x1654ae6b, -1); const r1 = mod.mkvSeekTarget(out.file, outIdx, 0x1654ae6b, out.file.length) === null; outIdx.seeks.set(0x1654ae6b, 'x'); return r1 && mod.mkvSeekTarget(out.file, outIdx, 0x1654ae6b, out.file.length) === null; })());

  // 零长度与未知长度
  const zero = build();
  const zIdx = mod.mkvSeekIndex(zero.file);
  const zPos = zero.tracksRel;
  const zFile = Buffer.from(zero.file);
  // 把 Tracks 的长度字节改成 0x80 (零长度)
  zFile[zero.tracksPos + 4] = 0x80;
  zIdx.seeks.set(0x1654ae6b, zPos);
  ok('target-9 零长度元素返回 null', mod.mkvSeekTarget(zFile, zIdx, 0x1654ae6b, zFile.length) === null);

  // 声明长度超过已知 Segment 末尾
  const segOver = build({ extraAfter: 16 });
  const soIdx = mod.mkvSeekIndex(segOver.file);
  // 把 Tracks 声明长度改成大于整个文件 (仍能过 fileSize 检查之外, 另测超过 Segment 声明长度)
  const tRel = segOver.tracksRel;
  ok('target-10 正常文件里 Tracks 在 Segment 范围内', mod.mkvSeekTarget(segOver.file, soIdx, 0x1654ae6b, segOver.file.length) !== null);
  soIdx.seg.size = tRel - 1;   // 人为缩小已知 Segment 长度, 让 Tracks 越过 Segment 末尾
  ok('target-11 越过已知 Segment 末尾返回 null', mod.mkvSeekTarget(segOver.file, soIdx, 0x1654ae6b, segOver.file.length) === null);

  // 未知长度 Segment 下不按 Segment 末尾截断, 但仍受 fileSize 约束
  const unkFx = build({ unknownSeg: true });
  const unkIdx = mod.mkvSeekIndex(unkFx.file);
  ok('target-12 未知长度 Segment 正常定位', mod.mkvSeekTarget(unkFx.file, unkIdx, 0x1654ae6b, unkFx.file.length) !== null);
  ok('target-13 未知长度 Segment 下仍受文件大小约束', mod.mkvSeekTarget(unkFx.file, unkIdx, 0x1654ae6b, unkFx.tracksPos + 5) === null);
}

/* ---- 7. 元素跨出 64KB 窗口: 定位成功但读取方须二次读 ---- */
{
  const fx = build({ infoLen: 70000 });
  ok('window-1 大 Info 夹具超过 64KB', fx.file.length > mod.MKV_HEAD_WINDOW, fx.file.length);
  const head = fx.file.subarray(0, mod.MKV_HEAD_WINDOW);
  const idx = mod.mkvSeekIndex(head);
  ok('window-2 窗口内仍能解析 SeekHead (Info 在 SeekHead 之后, 不受影响)', idx && idx.seeks && idx.seeks.get(0x1549a966) === fx.infoRel && idx.seeks.get(0x1654ae6b) === fx.tracksRel);
  const t = mod.mkvSeekTarget(head, idx, 0x1549a966, fx.file.length);
  ok('window-3 目标元素头在窗口内即可定位, 声明长度完整', t && t.abs === fx.infoPos && t.size === fx.info.length - (t.payload - fx.infoPos) && t.end > head.length, JSON.stringify(t && { abs: t.abs, size: t.size, end: t.end }));
  ok('window-4 窗口内元素头不完整时返回 null', mod.mkvSeekTarget(head.subarray(0, fx.infoPos + 3), idx, 0x1549a966, fx.file.length) === null);
}

/* ---- 8. 重复条目与异常 SeekHead ---- */
{
  const fx = build();
  const idx = mod.mkvSeekIndex(fx.file);
  // 手工造两个 SeekEntry 都指向 Tracks, 偏移不同: 应只认第一个
  const infoRel = fx.infoRel;
  const body = Buffer.concat([seekEntry(0x1654ae6b, infoRel), seekEntry(0x1654ae6b, fx.tracksRel)]);
  const sh = el(0x114d9b74, body);
  const seg = el(0x18538067, Buffer.concat([sh, fx.info, fx.tracks]));
  const buf = Buffer.concat([ebmlHeader(), seg]);
  const idx2 = mod.mkvSeekIndex(buf);
  ok('index-10 重复 SeekID 只认第一个条目', idx2 && idx2.seeks.get(0x1654ae6b) === infoRel, idx2 && idx2.seeks.get(0x1654ae6b));
  ok('index-11 非 SeekEntry 的子元素被忽略', (() => {
    const shBad = el(0x114d9b74, Buffer.concat([el(0xec, Buffer.alloc(3, 0x77)), body]));
    const segBad = el(0x18538067, Buffer.concat([shBad, fx.info, fx.tracks]));
    const ix = mod.mkvSeekIndex(Buffer.concat([ebmlHeader(), segBad]));
    return ix && ix.seeks && ix.seeks.get(0x1654ae6b) === infoRel;
  })());
  // SeekHead 自身长度声明越出窗口 -> 不完整, seeks 为 null
  const shTrunc = Buffer.concat([idBytes(0x114d9b74), sizeBytes(9999, 4), body]);
  const segT = el(0x18538067, Buffer.concat([shTrunc, fx.info]));
  const ixT = mod.mkvSeekIndex(Buffer.concat([ebmlHeader(), segT]));
  ok('index-12 SeekHead 声明长度超出窗口时 seeks 为 null', ixT && ixT.seeks === null, JSON.stringify(ixT && { seg: ixT.seg, seeks: ixT.seeks }));
}

console.log('mkvseek: 通过 ' + pass + ' 条, 失败 ' + fails.length + ' 条');
for (const f of fails) console.log('  XX  ' + f);
process.exit(fails.length ? 1 : 0);
