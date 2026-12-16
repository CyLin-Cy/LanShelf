/* Q1 §10 的测量脚本: 转码候选的音轨实况.
 *
 * 回答两件事:
 *   1) 单音轨 MP4 里, 声道数 >= 6 (5.1 / 7.1) 的有多少部.
 *      这个数决定 tier 1 (只把音轨换成 AAC) 是否值得单独一档 --
 *      若只有个位数, 作用 B 的 needBytes 完全不必考虑它.
 *   2) tier 2 (视频重编码) 的压缩比, 按容器 + 编码 + 分辨率分组.
 *
 * 口径: 用 ffprobe 当地面真值, 不读服务端自己的 mp4Tracks.
 *       被测对象不能同时充当量具 -- 那正是 server.js:9047 那个偏移 bug
 *       藏了这么久的原因.
 *
 * 用法:
 *   node test/measure-q1.mjs                  # 只跑第 1 问
 *   node test/measure-q1.mjs --ratio          # 加跑第 2 问 (要 ffmpeg, 慢)
 *   node test/measure-q1.mjs --roots "X:\"        # 占位盘符, 按本机实测库替换为真实根目录
 *
 * 产物: 工作目录 test/ 下的 measure-q1-result.json (逐文件, 运行时产物, 不入库) + 终端汇总.
 * 可重复跑: 结果文件整体覆盖, 不追加.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/* MP4 家族 -- 与 server.js:9062 的 MP4_FAMILY 同集合.
   只有这一族走 box 解析, 所以 channels 那个 bug 的影响面就是这个范围. */
const MP4_FAMILY = new Set(['.mp4', '.m4v', '.mov', '.3gp', '.m4a']);

const args = process.argv.slice(2);
const wantRatio = args.includes('--ratio');
const rootsArg = (() => {
  const i = args.indexOf('--roots');
  if (i < 0) return null;
  const v = args[i + 1];
  return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null;
})();
const ROOTS = rootsArg || ['G:\\', 'H:\\', 'I:\\'];
const OUT = path.join(process.cwd(), 'test', 'measure-q1-result.json');

function which(bin) {
  try { return execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [bin], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); }
  catch { return null; }
}
const FFPROBE = which('ffprobe.exe') || which('ffprobe');
const FFMPEG = which('ffmpeg.exe') || which('ffmpeg');
if (!FFPROBE) {
  console.error('[FAIL] 找不到 ffprobe. 第 1 问的地面真值只能由它给, 换别的量具就是拿被测对象量自己.');
  process.exit(2);
}

/* ---------- 收集候选 ---------- */
/* 系统目录不进: 回收站里的 .mp4 是删除记录, 不是候选;
   读它还会让 ffprobe 报 moov atom not found, 污染"失败"那一栏. */
const SKIP_DIRS = new Set(['$recycle.bin', 'system volume information', '$windows.~bt', 'node_modules']);

function walk(root, out) {
  let items;
  try { items = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const it of items) {
    const p = path.join(root, it.name);
    if (it.isDirectory()) {
      if (SKIP_DIRS.has(it.name.toLowerCase())) continue;
      walk(p, out);
      continue;
    }
    if (!it.isFile()) continue;
    const ext = path.extname(it.name).toLowerCase();
    if (!MP4_FAMILY.has(ext)) continue;
    let st;
    try { st = fs.statSync(p); } catch { continue; }
    out.push({ abs: p, size: st.size, mtimeMs: st.mtimeMs, ext });
  }
}

const files = [];
for (const r of ROOTS) {
  if (!fs.existsSync(r)) { console.log(`[INFO] 跳过不存在的根: ${r}`); continue; }
  walk(r, files);
}
console.log(`候选 (MP4 家族): ${files.length} 部`);
if (!files.length) { console.error('[FAIL] 一个候选都没有, 根路径写错了?'); process.exit(2); }

/* ---------- 第 1 问: 音轨实况 ---------- */
function probeAudio(abs) {
  let raw;
  try {
    raw = execFileSync(FFPROBE, [
      '-v', 'error', '-select_streams', 'a',
      '-show_entries', 'stream=index,codec_name,channels,channel_layout',
      '-of', 'json', abs,
    ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 30000 });
  } catch (e) {
    return { err: (e.message || 'ffprobe failed').split(/\r?\n/)[0].slice(0, 120) };
  }
  let j;
  try { j = JSON.parse(raw); } catch { return { err: 'ffprobe 输出不是 JSON' }; }
  const streams = Array.isArray(j.streams) ? j.streams : [];
  return {
    audioCount: streams.length,
    tracks: streams.map((s) => ({
      codec: String(s.codec_name || ''),
      channels: Number(s.channels) || 0,
      layout: String(s.channel_layout || ''),
    })),
  };
}

const rows = [];
let done = 0;
const t0 = Date.now();
for (const f of files) {
  const a = probeAudio(f.abs);
  rows.push({ ...f, ...a });
  done++;
  if (done % 200 === 0) {
    const el = ((Date.now() - t0) / 1000).toFixed(0);
    console.log(`  已探 ${done}/${files.length}  (${el}s)`);
  }
}

/* ---------- 第 1 问汇总 ---------- */
const ok = rows.filter((r) => !r.err);
const bad = rows.filter((r) => r.err);
const single = ok.filter((r) => r.audioCount === 1);
const multi = ok.filter((r) => r.audioCount > 1);
const noAudio = ok.filter((r) => r.audioCount === 0);
const singleSurround = single.filter((r) => r.tracks[0] && r.tracks[0].channels >= 6);
const anySurround = ok.filter((r) => (r.tracks || []).some((t) => t.channels >= 6));

const byCh = {};
for (const r of single) {
  const c = (r.tracks[0] && r.tracks[0].channels) || 0;
  byCh[c] = (byCh[c] || 0) + 1;
}
const byCodec = {};
for (const r of singleSurround) {
  const c = (r.tracks[0] && r.tracks[0].codec) || '?';
  byCodec[c] = (byCodec[c] || 0) + 1;
}

console.log('\n== 第 1 问: 音轨实况 ==');
console.log(`可解析        ${ok.length}`);
console.log(`ffprobe 失败  ${bad.length}`);
console.log(`无音轨        ${noAudio.length}`);
console.log(`单音轨        ${single.length}`);
console.log(`多音轨        ${multi.length}`);
console.log(`单音轨 且 声道 >= 6   ${singleSurround.length}   <- TODO 1 要的数`);
console.log(`任一轨 且 声道 >= 6   ${anySurround.length}`);
console.log('\n单音轨的声道分布 (channels: 部数):');
for (const k of Object.keys(byCh).sort((a, b) => Number(a) - Number(b))) {
  console.log(`  ${k}: ${byCh[k]}`);
}
if (singleSurround.length) {
  console.log('\n单音轨环绕的编码分布:');
  for (const k of Object.keys(byCodec).sort((a, b) => byCodec[b] - byCodec[a])) {
    console.log(`  ${k}: ${byCodec[k]}`);
  }
  console.log('\n样本 (前 20 部):');
  for (const r of singleSurround.slice(0, 20)) {
    console.log(`  ${r.tracks[0].codec} ${r.tracks[0].channels}ch  ${(r.size / 1073741824).toFixed(2)} GB  ${r.abs}`);
  }
}
if (bad.length) {
  console.log('\nffprobe 失败的 (前 10 部):');
  for (const r of bad.slice(0, 10)) console.log(`  ${r.err}  ${r.abs}`);
}

/* ---------- 第 2 问: tier 2 压缩比 ---------- */
/* 做法: 按 server.js:7565 那段 tier 2 的参数原样跑一遍, 量源 / 产物.
   参数取法与 convertPlayable 一致: libx264 -preset veryfast -crf 23, 音轨 aac.
   只取短于 300 秒的样本: 压缩比与时长基本无关, 但整片跑一遍要几十分钟. */
let ratioRows = [];
if (wantRatio) {
  if (!FFMPEG) {
    console.log('\n[INFO] 没有 ffmpeg, 跳过第 2 问.');
  } else {
    console.log('\n== 第 2 问: tier 2 压缩比 ==');
    const dur = (abs) => {
      try {
        const s = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', abs], { encoding: 'utf8', timeout: 30000 }).trim();
        return Number(s) || 0;
      } catch { return 0; }
    };
    /* 抽样: 每个 (容器, 编码, 分辨率档) 取一部, 最多 6 部.
       分辨率与编码从 ffprobe 拿 -- 与第 1 问同一把尺子. */
    const meta = (abs) => {
      try {
        const j = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0',
          '-show_entries', 'stream=codec_name,width,height', '-of', 'json', abs], { encoding: 'utf8', timeout: 30000 }));
        const s = (j.streams || [])[0] || {};
        return { vcodec: String(s.codec_name || ''), w: Number(s.width) || 0, h: Number(s.height) || 0 };
      } catch { return { vcodec: '', w: 0, h: 0 }; }
    };
    const bucket = (m) => {
      const h = m.h;
      const res = h >= 2000 ? '4K' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h > 0 ? 'SD' : '?';
      return `${path.extname(m.abs || '').toLowerCase()}|${m.vcodec}|${res}`;
    };
    const picked = new Map();
    for (const r of ok) {
      if (picked.size >= 6) break;
      const d = dur(r.abs);
      if (!(d > 5 && d <= 300)) continue;
      const m = meta(r.abs);
      const key = `${r.ext}|${m.vcodec}|${m.h >= 2000 ? '4K' : m.h >= 1000 ? '1080p' : m.h >= 700 ? '720p' : m.h > 0 ? 'SD' : '?'}`;
      if (picked.has(key)) continue;
      picked.set(key, { ...r, dur: d, ...m });
    }
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'q1-ratio-'));
    for (const [key, r] of picked) {
      const out = path.join(tmpDir, 'out.mp4');
      const t1 = Date.now();
      try {
        execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-y', '-i', r.abs,
          '-map', '0:v:0?', '-map', '0:a:0?',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
          '-c:a', 'aac', '-b:a', '192k', '-ac', '2',
          '-movflags', '+faststart', '-f', 'mp4', out], { timeout: 1800000, stdio: 'ignore' });
        const os2 = fs.statSync(out).size;
        const sec = ((Date.now() - t1) / 1000).toFixed(1);
        const ratio = r.size / os2;
        ratioRows.push({ key, abs: r.abs, src: r.size, out: os2, ratio: Math.round(ratio * 100) / 100, dur: r.dur, sec: Number(sec) });
        console.log(`  ${key}  ${(r.size / 1048576).toFixed(0)} MB -> ${(os2 / 1048576).toFixed(0)} MB  比率 ${ratio.toFixed(2)}x  (${sec}s)`);
      } catch (e) {
        console.log(`  ${key}  失败: ${(e.message || '').split(/\r?\n/)[0].slice(0, 100)}`);
      } finally {
        try { fs.rmSync(out, { force: true }); } catch { /* ignore */ }
      }
    }
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    if (ratioRows.length) {
      const avg = ratioRows.reduce((s, r) => s + r.ratio, 0) / ratioRows.length;
      console.log(`\n  平均压缩比 ${avg.toFixed(2)}x  (${ratioRows.length} 个样本)`);
      console.log('  注意: 产物大小约等于 源/比率, 作用 B 的 needBytes 要用**产物大小**, 不是源大小.');
    }
  }
}

/* ---------- 落盘 ---------- */
const report = {
  generatedAt: new Date().toISOString(),
  ffprobe: FFPROBE,
  ffmpeg: FFMPEG,
  roots: ROOTS,
  counts: {
    candidates: files.length,
    parsed: ok.length,
    probeFailed: bad.length,
    noAudio: noAudio.length,
    single: single.length,
    multi: multi.length,
    singleSurround: singleSurround.length,
    anySurround: anySurround.length,
  },
  channelsOfSingle: byCh,
  codecsOfSingleSurround: byCodec,
  singleSurroundSamples: singleSurround.slice(0, 50).map((r) => ({
    abs: r.abs, size: r.size, codec: r.tracks[0].codec, channels: r.tracks[0].channels, layout: r.tracks[0].layout,
  })),
  ratio: ratioRows,
  rows,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 1), 'utf8');
console.log(`\n[OK] 逐文件结果: ${OUT}`);
