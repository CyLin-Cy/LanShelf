/* mkvmerge 真机对拍 (2026-12-15, 方案 A 补测).
   做什么: 用 MKVToolNix 的 mkvmerge 从真实样本重新封装出若干变体, 再用
   "改动前 (a5fa86c) 的 server.js" 与 "当前 src/mkv-parse.js 真实模块" 逐文件对拍 (Q-09 A3 起当前侧不再切片)
   mkvTracks 输出与 probeMkv 时长, 并统计 readChunkSync 的实际读取字节数.

   用法: node tools/dev/mkvmergecheck.mjs [--big] [--unknown] [源样本目录]
   源样本目录: 参数 > 环境变量 MKV_SAMPLE_DIR > <temp>/lanshelf-mkv-samples.
   mkvmerge 路径: 环境变量 MKVMERGE > C:/Program Files/MKVToolNix/mkvmerge.exe.
   输出目录: 环境变量 MKV_MERGE_OUT > <temp>/lanshelf-mkv-merge (每次重建).
   基础变体: 每个源文件取前 3 个, 各生成 4 种: 默认 / --clusters-in-meta-seek / --no-cues /
   两者同时; 第一个源文件另生成一个 --no-video 的音频字幕变体.
   --big     : 用 mkvmerge 把第一个源文件反复追加 (40 份) 生成一个 >8MB 的样本.
   --unknown : 用 ffmpeg 管道输出生成一个 Segment 长度为未知的样本 (ffmpeg 系封装, 只用于
               验证未知长度窗口语义; mkvmerge 在 Windows 上不支持把输出写到标准输出).
   退出码: 0 = 无差异且每个函数每文件只读 1 次; 1 = 有差异或读取次数异常.
   旧实现为 null 而新实现有值记为"修正" (大文件的已知长度超过 8MB 窗口, 旧实现会丢时长),
   不算差异. 样本只写临时目录, 不进仓库. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const { createMkvParser } = require(path.join(ROOT, 'src', 'mkv-parse.js'));
const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const positional = argv.filter((a) => !a.startsWith('--'));
const srcDir = positional[0] || process.env.MKV_SAMPLE_DIR || path.join(os.tmpdir(), 'lanshelf-mkv-samples');
const outDir = process.env.MKV_MERGE_OUT || path.join(os.tmpdir(), 'lanshelf-mkv-merge');
const mkvmerge = process.env.MKVMERGE || 'C:/Program Files/MKVToolNix/mkvmerge.exe';
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const wantBig = flags.has('--big');
const wantUnknown = flags.has('--unknown');

if (!fs.existsSync(srcDir)) { console.error('源样本目录不存在: ' + srcDir); process.exit(2); }
if (!fs.existsSync(mkvmerge)) { console.error('mkvmerge 不存在: ' + mkvmerge + ' (可用 MKVMERGE 指定路径)'); process.exit(2); }
const sources = fs.readdirSync(srcDir).filter((n) => /\.(mkv|webm)$/i.test(n)).map((n) => path.join(srcDir, n)).sort().slice(0, 3);
if (!sources.length) { console.error('源样本目录里没有 .mkv / .webm: ' + srcDir); process.exit(2); }

let version = '';
try { version = execFileSync(mkvmerge, ['--version'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); }
catch (e) { console.error('mkvmerge --version 失败: ' + e.message); process.exit(2); }

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const variants = [
  ['default', []],
  ['meta-seek', ['--clusters-in-meta-seek']],
  ['no-cues', ['--no-cues']],
  ['meta-no-cues', ['--clusters-in-meta-seek', '--no-cues']],
];
const made = [];
for (let i = 0; i < sources.length; i++) {
  const list = variants.map(([name, args]) => [name, args]);
  if (i === 0) list.push(['no-video', ['--no-video']]);
  for (const [name, args] of list) {
    const out = path.join(outDir, 's' + (i + 1) + '-' + name + '.mkv');
    try {
      execFileSync(mkvmerge, ['--ui-language', 'en', '-o', out, ...args, sources[i]], { stdio: 'pipe', timeout: 120000 });
      made.push(out);
    } catch (e) {
      console.log('  [WARN] mkvmerge 生成失败: ' + path.basename(out) + ' -- ' + String(e.stderr || e.message).split(/\r?\n/)[0]);
    }
  }
}

/* ---- 可选: >8MB 的 mkvmerge 样本 (同一源文件追加 40 份) ---- */
if (wantBig) {
  const out = path.join(outDir, 'big-appended.mkv');
  const copies = 40;
  const args = ['--ui-language', 'en', '-o', out, sources[0], ...Array(copies - 1).fill('+' + sources[0])];
  try {
    execFileSync(mkvmerge, args, { stdio: 'pipe', timeout: 300000 });
    const sz = fs.statSync(out).size;
    if (sz > 8 * 1024 * 1024) made.push(out);
    else console.log('  [WARN] 追加 ' + copies + ' 份后仍不大于 8MB (' + sz + ' 字节), 不计入对拍');
  } catch (e) {
    console.log('  [WARN] mkvmerge 追加生成失败: ' + String(e.stderr || e.message).split(/\r?\n/)[0]);
  }
}

/* ---- 可选: 未知长度 Segment 的样本 (ffmpeg 管道输出) ---- */
if (wantUnknown) {
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    console.error('ffmpeg 不可用: ' + (probe.error ? probe.error.message : String(probe.stderr || '').split(/\r?\n/)[0]));
    process.exit(2);
  }
  const out = path.join(outDir, 'unknown-size-ffmpeg.mkv');
  const fd = fs.openSync(out, 'w');
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', sources[0], '-c', 'copy', '-f', 'matroska', '-'],
    { stdio: ['ignore', fd, 'pipe'], timeout: 120000 });
  fs.closeSync(fd);
  if (r.status === 0 && fs.existsSync(out) && segmentUnknown(out) === true) made.push(out);
  else console.log('  [WARN] ffmpeg 未生成未知长度 Segment 样本: ' + String(r.stderr || r.error || '').split(/\r?\n/)[0]);
}

if (!made.length) { console.error('没有生成任何样本'); process.exit(1); }

/* ---- 只读检查一个文件的 Segment 长度字段是不是未知长度 ---- */
function ebmlIdAt(buf, off) {
  if (off >= buf.length) return null;
  const first = buf[off];
  if (!first) return null;
  let n = 1;
  while (n <= 4 && !(first & (0x80 >> (n - 1)))) n++;
  if (n > 4 || off + n > buf.length) return null;
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + buf[off + i];
  return { v, n };
}
function ebmlSizeAt(buf, off) {
  if (off >= buf.length) return null;
  const first = buf[off];
  if (!first) return null;
  let n = 1;
  while (n <= 8 && !(first & (0x80 >> (n - 1)))) n++;
  if (n > 8 || off + n > buf.length) return null;
  const mask = 0xff >> n;
  let v = first & mask, all = v === mask;
  for (let i = 1; i < n; i++) { v = v * 256 + buf[off + i]; if (buf[off + i] !== 0xff) all = false; }
  return { v: all ? -1 : v, n };
}
function segmentUnknown(file) {
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(65536);
  const nr = fs.readSync(fd, buf, 0, 65536, 0);
  fs.closeSync(fd);
  let p = 0;
  while (p + 2 <= nr) {
    const id = ebmlIdAt(buf, p);
    if (!id) return null;
    const sz = ebmlSizeAt(buf, p + id.n);
    if (!sz) return null;
    if (id.v === 0x18538067) return sz.v < 0;
    if (sz.v < 0) return null;
    p = p + id.n + sz.n + sz.v;
  }
  return null;
}

/* ---- 改动前 (a5fa86c) 仍从旧 server.js 切片求值; 当前侧直接 require src/mkv-parse.js ---- */
const oldSrc = execFileSync('git', ['-C', ROOT, 'show', 'a5fa86c:server.js'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
function slice(src, endMark) {
  const a = src.indexOf('function ebmlId');
  const b = src.indexOf(endMark);
  if (a < 0 || b < 0) throw new Error('server.js 里找不到 ebmlId..' + endMark + ' 区间');
  return src.slice(a, b);
}
function load(code, wantProbe) {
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
  const evictOldest = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };
  let mod;
  if (code === null) {
    mod = createMkvParser({ readChunkSync, evictOldest, path, rawPlayable: () => false });
  } else {
    const exports = wantProbe ? '{ mkvTracks, mkvHeaderDuration, probeMkv }' : '{ mkvTracks, mkvHeaderDuration, mkvCache }';
    mod = new Function('readChunkSync', 'evictOldest', 'path', 'rawPlayable', 'isNativeVideoExt', code
      + '; return ' + exports + ';')(
      readChunkSync, evictOldest, path, () => false, () => false);
  }
  return { mod, st, reset() { st.bytes = 0; st.calls = 0; } };
}
const oldTracks = load(slice(oldSrc, 'function tsToMp4'));
const newTracks = load(null, false);
const oldTime = load(slice(oldSrc, 'function probeFile'), true);
const newTime = load(null, true);

function trackEmpty(t) {
  return !t || (t.video === null && t.audio === null && !t.subCount && !t.width);
}

let trackSame = 0, trackFixed = 0, trackDiff = 0, timeSame = 0, timeFixed = 0, timeDiff = 0, badCalls = 0;
let oldTBytes = 0, newTBytes = 0, oldTMs = 0, newTMs = 0;
let oldDBytes = 0, newDBytes = 0, oldDMs = 0, newDMs = 0;
const rows = [];
for (const f of made) {
  const st = fs.statSync(f);
  const name = path.basename(f);
  oldTracks.reset(); newTracks.reset(); oldTracks.mod.mkvCache.clear(); newTracks.mod.mkvCache.clear();
  let t0 = process.hrtime.bigint();
  const ta = oldTracks.mod.mkvTracks(f, st);
  let t1 = process.hrtime.bigint();
  const tb = newTracks.mod.mkvTracks(f, st);
  let t2 = process.hrtime.bigint();
  let tKind = 'same';
  if (JSON.stringify(ta) !== JSON.stringify(tb)) {
    if (trackEmpty(ta) && !trackEmpty(tb)) tKind = 'fixed';
    else { tKind = 'diff'; console.log('  [DIFF tracks] ' + name + ' old=' + JSON.stringify(ta) + ' new=' + JSON.stringify(tb)); }
  }
  if (tKind === 'same') trackSame++; else if (tKind === 'fixed') trackFixed++; else trackDiff++;
  oldTBytes += oldTracks.st.bytes; newTBytes += newTracks.st.bytes;
  oldTMs += Number(t1 - t0) / 1e6; newTMs += Number(t2 - t1) / 1e6;
  if (newTracks.st.calls !== 1) badCalls++;
  oldTime.reset(); newTime.reset();
  t0 = process.hrtime.bigint();
  const da = oldTime.mod.probeMkv(f, st);
  t1 = process.hrtime.bigint();
  const db = newTime.mod.probeMkv(f, st);
  t2 = process.hrtime.bigint();
  let dKind = 'same';
  if (da.durationSec !== db.durationSec) {
    if (da.durationSec === null && typeof db.durationSec === 'number' && db.durationSec > 0) dKind = 'fixed';
    else { dKind = 'diff'; console.log('  [DIFF duration] ' + name + ' old=' + da.durationSec + ' new=' + db.durationSec); }
  }
  if (dKind === 'same') timeSame++; else if (dKind === 'fixed') timeFixed++; else timeDiff++;
  oldDBytes += oldTime.st.bytes; newDBytes += newTime.st.bytes;
  oldDMs += Number(t1 - t0) / 1e6; newDMs += Number(t2 - t1) / 1e6;
  if (newTime.st.calls !== 1) badCalls++;
  rows.push({ name, size: st.size, tracksKind: tKind, durationKind: dKind, durationSec: db.durationSec,
    oldDurationSec: da.durationSec,
    oldTracksBytes: oldTracks.st.bytes, newTracksBytes: newTracks.st.bytes,
    oldDurBytes: oldTime.st.bytes, newDurBytes: newTime.st.bytes, tracks: tb });
}

console.log('mkvmerge: ' + version);
console.log('样本数 ' + made.length + ' (来自 ' + sources.length + ' 个源文件'
  + (wantBig ? ', 含追加生成的大文件' : '') + (wantUnknown ? ', 含 ffmpeg 管道生成的未知长度样本' : '') + ')');
for (const r of rows) {
  console.log('  ' + r.name.padEnd(24) + ' size=' + String(r.size).padStart(8)
    + ' dur=' + String(r.durationSec).padStart(8)
    + ' tracks ' + r.tracksKind.toUpperCase() + ' ' + r.oldTracksBytes + ' -> ' + r.newTracksBytes
    + ' | dur ' + r.durationKind.toUpperCase() + ' ' + r.oldDurBytes + ' -> ' + r.newDurBytes);
}
console.log('mkvTracks: 一致 ' + trackSame + ', 修正 ' + trackFixed + ', 差异 ' + trackDiff
  + ', 读取 ' + oldTBytes + ' -> ' + newTBytes + ' 字节, 累计耗时 ' + oldTMs.toFixed(1) + ' -> ' + newTMs.toFixed(1) + ' ms');
console.log('probeMkv : 一致 ' + timeSame + ', 修正 ' + timeFixed + ', 差异 ' + timeDiff
  + ', 读取 ' + oldDBytes + ' -> ' + newDBytes + ' 字节, 累计耗时 ' + oldDMs.toFixed(1) + ' -> ' + newDMs.toFixed(1) + ' ms');
console.log('新实现读取调用次数 != 1 的计数: ' + badCalls);
console.log('样本目录: ' + outDir);
process.exit(trackDiff || timeDiff || badCalls ? 1 : 0);
