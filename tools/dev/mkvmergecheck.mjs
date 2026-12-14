/* mkvmerge 真机对拍 (2026-12-15, 方案 A 补测).
   做什么: 用 MKVToolNix 的 mkvmerge 从真实样本重新封装出若干变体, 再用
   "改动前 (a5fa86c) 的 server.js" 与 "当前 server.js" 的 Matroska 段逐文件对拍
   mkvTracks 输出与 probeMkv 时长, 并统计 readChunkSync 的实际读取字节数.

   用法: node tools/dev/mkvmergecheck.mjs [源样本目录]
   源样本目录: 参数 > 环境变量 MKV_SAMPLE_DIR > <temp>/lanshelf-mkv-samples.
   mkvmerge 路径: 环境变量 MKVMERGE > C:/Program Files/MKVToolNix/mkvmerge.exe > PATH 里的 mkvmerge.
   输出目录: 环境变量 MKV_MERGE_OUT > <temp>/lanshelf-mkv-merge (每次重建).
   每个源文件取前 3 个, 各生成 4 种变体: 默认 / --clusters-in-meta-seek / --no-cues /
   两者同时; 第一个源文件另生成一个 --no-video 的音频字幕变体.
   退出码: 0 = 全部一致且每个函数每文件只读 1 次; 1 = 有差异或读取次数异常.
   样本只写临时目录, 不进仓库. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const srcDir = process.argv[2] || process.env.MKV_SAMPLE_DIR || path.join(os.tmpdir(), 'lanshelf-mkv-samples');
const outDir = process.env.MKV_MERGE_OUT || path.join(os.tmpdir(), 'lanshelf-mkv-merge');
const mkvmerge = process.env.MKVMERGE || 'C:/Program Files/MKVToolNix/mkvmerge.exe';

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
if (!made.length) { console.error('mkvmerge 没有生成任何样本'); process.exit(1); }

/* ---- 取出改动前 (a5fa86c) 与当前的 Matroska 源码, 在沙箱里求值 ---- */
const oldSrc = execFileSync('git', ['-C', ROOT, 'show', 'a5fa86c:server.js'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const curSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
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
  const exports = wantProbe ? '{ mkvTracks, mkvHeaderDuration, probeMkv }' : '{ mkvTracks, mkvHeaderDuration, mkvCache }';
  const mod = new Function('readChunkSync', 'evictOldest', 'path', 'rawPlayable', 'isNativeVideoExt', code
    + '; return ' + exports + ';')(
    readChunkSync, (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
    path, () => false, () => false);
  return { mod, st, reset() { st.bytes = 0; st.calls = 0; } };
}
const oldTracks = load(slice(oldSrc, 'function tsToMp4'));
const newTracks = load(slice(curSrc, 'function tsToMp4'));
const oldTime = load(slice(oldSrc, 'function probeFile'), true);
const newTime = load(slice(curSrc, 'function probeFile'), true);

let trackSame = 0, trackDiff = 0, timeSame = 0, timeDiff = 0, badCalls = 0;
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
  const okT = JSON.stringify(ta) === JSON.stringify(tb);
  if (okT) trackSame++; else { trackDiff++; console.log('  [DIFF tracks] ' + name + ' old=' + JSON.stringify(ta) + ' new=' + JSON.stringify(tb)); }
  oldTBytes += oldTracks.st.bytes; newTBytes += newTracks.st.bytes;
  oldTMs += Number(t1 - t0) / 1e6; newTMs += Number(t2 - t1) / 1e6;
  if (newTracks.st.calls !== 1) badCalls++;
  oldTime.reset(); newTime.reset();
  t0 = process.hrtime.bigint();
  const da = oldTime.mod.probeMkv(f, st);
  t1 = process.hrtime.bigint();
  const db = newTime.mod.probeMkv(f, st);
  t2 = process.hrtime.bigint();
  const okD = da.durationSec === db.durationSec;
  if (okD) timeSame++; else { timeDiff++; console.log('  [DIFF duration] ' + name + ' old=' + da.durationSec + ' new=' + db.durationSec); }
  oldDBytes += oldTime.st.bytes; newDBytes += newTime.st.bytes;
  oldDMs += Number(t1 - t0) / 1e6; newDMs += Number(t2 - t1) / 1e6;
  if (newTime.st.calls !== 1) badCalls++;
  rows.push({ name, size: st.size, tracksSame: okT, durationSame: okD, durationSec: db.durationSec,
    oldTracksBytes: oldTracks.st.bytes, newTracksBytes: newTracks.st.bytes,
    oldDurBytes: oldTime.st.bytes, newDurBytes: newTime.st.bytes, tracks: tb });
}

console.log('mkvmerge: ' + version);
console.log('样本数 ' + made.length + ' (来自 ' + sources.length + ' 个源文件)');
for (const r of rows) {
  console.log('  ' + r.name.padEnd(24) + ' size=' + String(r.size).padStart(8)
    + ' dur=' + String(r.durationSec).padStart(8)
    + ' tracks ' + (r.tracksSame ? 'SAME' : 'DIFF') + ' ' + r.oldTracksBytes + ' -> ' + r.newTracksBytes
    + ' | dur ' + (r.durationSame ? 'SAME' : 'DIFF') + ' ' + r.oldDurBytes + ' -> ' + r.newDurBytes);
}
console.log('mkvTracks: 一致 ' + trackSame + ', 差异 ' + trackDiff
  + ', 读取 ' + oldTBytes + ' -> ' + newTBytes + ' 字节, 累计耗时 ' + oldTMs.toFixed(1) + ' -> ' + newTMs.toFixed(1) + ' ms');
console.log('probeMkv : 一致 ' + timeSame + ', 差异 ' + timeDiff
  + ', 读取 ' + oldDBytes + ' -> ' + newDBytes + ' 字节, 累计耗时 ' + oldDMs.toFixed(1) + ' -> ' + newDMs.toFixed(1) + ' ms');
console.log('新实现读取调用次数 != 1 的计数: ' + badCalls);
console.log('样本目录: ' + outDir);
process.exit(trackDiff || timeDiff || badCalls ? 1 : 0);
