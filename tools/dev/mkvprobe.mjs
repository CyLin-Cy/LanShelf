/* MKV/WebM 两段式读取: 可复现测量脚本 (2026-12-15).
   用法: node tools/dev/mkvprobe.mjs [样本目录]
   不给参数时用环境变量 MKV_SAMPLE_DIR, 再不给就是 <temp>/lanshelf-mkv-samples.
   样本要求: 目录下放真实的 .mkv / .webm (脚本不内置任何片源路径).
   输出: 每个文件一行 JSON: 轨道字段, 时长, 实际读取字节数, 耗时 (毫秒).
   为什么放在 tools/dev: 这里是一次性测量工具, 不属于回归套件; 产品代码改完用它取成本数字.
   注意: 它直接 require src/mkv-parse.js 的 createMkvParser 并注入计数版 readChunkSync (Q-09 A3 起不再切片求值).
   mkvCache 每条文件先清空, 模拟冷读. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const { createMkvParser } = require(path.join(ROOT, 'src', 'mkv-parse.js'));
const dir = process.argv[2] || process.env.MKV_SAMPLE_DIR || path.join(os.tmpdir(), 'lanshelf-mkv-samples');
if (!fs.existsSync(dir)) {
  console.error('样本目录不存在: ' + dir);
  process.exit(2);
}
const files = fs.readdirSync(dir).filter((n) => /\.(mkv|webm)$/i.test(n)).map((n) => path.join(dir, n)).sort();
if (!files.length) { console.error('样本目录里没有 .mkv / .webm: ' + dir); process.exit(2); }

let bytes = 0, calls = 0;
function readChunkSync(file, start, len) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.allocUnsafe(len);
    const n = fs.readSync(fd, buf, 0, len, start);
    bytes += n; calls++;
    return buf.subarray(0, n);
  } catch { return null; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) {} } }
}
const mod = createMkvParser({
  readChunkSync,
  evictOldest: (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
  path,
  rawPlayable: () => false,
});
const rows = [];
for (const f of files) {
  let st; try { st = fs.statSync(f); } catch { continue; }
  mod.mkvCache.clear();
  bytes = 0; calls = 0;
  const t0 = performance.now();
  const tracks = mod.mkvTracks(f, st);
  const t1 = performance.now();
  const bT = bytes, cT = calls;
  bytes = 0; calls = 0;
  const pm = mod.probeMkv(f, st);
  const t2 = performance.now();
  rows.push({ file: path.basename(f), size: st.size, tracks, durationSec: pm.durationSec,
    bytesTracks: bT, callsTracks: cT, msTracks: +(t1 - t0).toFixed(3),
    bytesDuration: bytes, msDuration: +(t2 - t1).toFixed(3) });
}
for (const r of rows) console.log(JSON.stringify(r));
