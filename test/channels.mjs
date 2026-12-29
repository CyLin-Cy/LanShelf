/* MP4 音轨声道数: box 解析与 ffprobe 逐档对拍 (2026-12-13).
 *
 * 背景: server.js 的 mp4Tracks 读 stsd.abs + 16 当 channelcount. 那是 sample entry
 * 负载 + 0, 即 6 字节 reserved, **恒为 0**. 后果不是"少一个数字", 是整条链路错下去:
 *   channels = 0
 *     -> convertPlayable 的 srcCh = 0 (server.js:7547)
 *     -> 走 else 分支 -b:a 192k -ac 2 (server.js:7565)
 *     -> 5.1 / 7.1 源被静默下混成立体声
 * 而紧邻的注释明确写着不许这样做("源是 5.1/7.1 无损 remux 被压成 2.0 则会让用户觉得
 * 转完声音变平了"). 也就是说这是注释与实现相反, 不是"没实现".
 *
 * 为什么必须实测而不能只读码: 修法有两个候选, 而**单靠规范选不出来** --
 *   a) 把偏移从 +16 改成 +32 (AudioSampleEntry.channelcount)
 *   b) 读 esds -> AudioSpecificConfig 的 channelConfiguration
 * 2026-12-13 实测: AAC 的 channelcount 常被写成 2 (7 部单声道 AAC 全是 2, ffprobe 说 1),
 * 而 esds 全对; TrueHD 没有 esds, 只有 channelcount. 所以必须分路, 单一来源都错.
 * 这条结论只有对拍才拿得到 -- 读规范只会得出 "a 就够了".
 *
 * 本套件生成 4 个夹具(AAC 1/2/6 声道 + AC-3 6 声道), 每个都比对:
 *   服务端 /api/play/plan 的 audios[0].channels  vs  ffprobe 的 stream.channels
 * 外加一条"不算数但不能退"的守门断言: channels 不许是 0 (原 bug 的表现就是恒 0).
 *
 * 用法: node test/channels.mjs
 * 依赖: ffmpeg / ffprobe 在 PATH 里. 缺任一个就 skip 并 exit 0 -- 这条链路本来就是
 *       "有 ffmpeg 才转封装", 没有它时服务端也不会走到 -ac 分支.
 */
/* node --test 的默认 glob 会扫 test 目录下全部 .mjs. 本套件自起实例, 常驻不退出,
   被 node --test 拉起会让整轮挂死. 见 capcheck.mjs 同一段的说明. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/channels.mjs)');
  process.exit(0);
}

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.CH_PORT || 8931);
const OUT = path.join(os.tmpdir(), 'lanshelf-channels');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

function which(bin) {
  try { return execFileSync('where.exe', [bin], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); }
  catch { return null; }
}
const FFMPEG = which('ffmpeg.exe');
const FFPROBE = which('ffprobe.exe');
if (!FFMPEG || !FFPROBE) {
  console.log('SKIP: 没有 ffmpeg / ffprobe, 本套件测的是转封装链路上的声道判据');
  process.exit(0);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const DATA = path.join(OUT, 'data');
const CACHE = path.join(OUT, 'cache');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

/* 夹具放"共享文件夹"根下, 服务端按 root 名 + 相对路径解析.
   5.1 那两个用 6 条不同频率的正弦 amerge 出来: 若用同一个正弦填满 6 声道,
   编码器可能把全同的声道压成单声道, 夹具就不再是 5.1 了.
   (pan 滤镜的增益写法在部分构建上解析失败, amerge 没有这个不确定性.) */
const SIX = (() => {
  const inputs = [];
  for (let i = 0; i < 6; i++) inputs.push('-f', 'lavfi', '-i', `sine=frequency=${300 + i * 70}:duration=2`);
  return {
    inputs,
    filter: `[0:a][1:a][2:a][3:a][4:a][5:a]amerge=inputs=6[a]`,
  };
})();

const FIXTURES = [
  { name: 'aac-mono.mp4', args: ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'aac', '-ac', '1', '-b:a', '96k'], expect: 1 },
  { name: 'aac-stereo.mp4', args: ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'aac', '-ac', '2', '-b:a', '128k'], expect: 2 },
  {
    name: 'aac-51.mp4',
    args: [...SIX.inputs, '-filter_complex', SIX.filter, '-map', '[a]', '-c:a', 'aac', '-ac', '6', '-b:a', '384k'],
    expect: 6,
  },
  {
    name: 'ac3-51.mp4',
    args: [...SIX.inputs, '-filter_complex', SIX.filter, '-map', '[a]', '-c:a', 'ac3', '-ac', '6', '-b:a', '384k'],
    expect: 6,
  },
  {
    // T-20261230-06 M-02: 单音轨 5.1 MKV 走 mkvTracks 的 Channels 透传 (不是 MP4 box 路径).
    name: 'aac-51.mkv',
    args: [...SIX.inputs, '-filter_complex', SIX.filter, '-map', '[a]', '-c:a', 'aac', '-ac', '6', '-b:a', '384k', '-f', 'matroska'],
    expect: 6,
  },
];

/** ffprobe 的声道数. 用 default=nw=1:nk=1: csv=p=0 在部分版本会带尾逗号("6,"). */
function probeChannels(p) {
  const raw = execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=channels', '-of', 'default=nw=1:nk=1', p], { encoding: 'utf8' }).trim();
  const m = raw.match(/\d+/);
  return m ? Number(m[0]) : 0;
}

console.log('== 生成夹具 ==');
for (const f of FIXTURES) {
  const p = path.join(DATA, f.name);
  try {
    execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...f.args, p], { timeout: 60000, stdio: 'pipe' });
    f.ffprobe = probeChannels(p);
    f.size = fs.statSync(p).size;
    console.log(`  ${f.name}  ffprobe=${f.ffprobe}ch  ${f.size} B`);
  } catch (e) {
    console.log(`  ${f.name}  生成失败: ${(e.message || '').split(/\r?\n/)[0]}`);
    f.ffprobe = 0;
  }
}
const usable = FIXTURES.filter((f) => f.ffprobe > 0);
if (!usable.length) { console.log('XX 一个夹具都没生成出来'); process.exit(1); }

/* 配置: 一个根指向夹具目录. 只写 folders.json, 其余配置走默认. */
const cfgDir = path.join(OUT, 'config');
fs.mkdirSync(cfgDir, { recursive: true });
fs.writeFileSync(path.join(cfgDir, 'folders.json'), JSON.stringify({
  folders: [{ name: '夹具', path: DATA }],
  overrides: {},
}, null, 1), 'utf8');

const env = { ...process.env, LANSHELF_DATA: cfgDir, LANSHELF_CACHE: CACHE, PORT: String(PORT) };
delete env.PLAY_CACHE_MAX;
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'pipe' });
let srvOut = '';
srv.stdout.on('data', (d) => { srvOut += d.toString(); });
srv.stderr.on('data', (d) => { srvOut += d.toString(); });

const base = `http://127.0.0.1:${PORT}`;
const H = { 'sec-fetch-site': 'same-origin' };

async function waitUp() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/api/config?full=1`, { headers: H });
      if (r.ok) return true;
    } catch { /* 还没起来 */ }
    await sleep(200);
  }
  return false;
}

try {
  const up = await waitUp();
  if (!up) {
    console.log('XX 服务没起来');
    console.log(srvOut.slice(-2000));
    process.exit(1);
  }

  console.log('\n== 1. 服务端解析的声道数与 ffprobe 一致 ==');
  for (const f of usable) {
    const rel = encodeURIComponent(`夹具/${f.name}`);
    let got = null, err = '';
    try {
      const r = await fetch(`${base}/api/play/plan?rel=${rel}`, { headers: H });
      if (!r.ok) err = `HTTP ${r.status}`;
      else {
        const d = await r.json();
        got = (d.audios && d.audios[0] && d.audios[0].channels !== undefined) ? d.audios[0].channels : null;
      }
    } catch (e) { err = e.message; }
    ok(got === f.ffprobe, `${f.name}: 服务端 ${got} == ffprobe ${f.ffprobe}`, err);
  }

  /* 守门断言: 原 bug 的表现是恒 0. 单独钉一条, 免得将来有人把 channels 读成
     "读不出就不报" 而让上面几条在 ffprobe 也读不出时静默通过. */
  console.log('\n== 2. channels 不许是 0 (原 bug 的表现) ==');
  for (const f of usable) {
    const rel = encodeURIComponent(`夹具/${f.name}`);
    let got = null;
    try {
      const r = await fetch(`${base}/api/play/plan?rel=${rel}`, { headers: H });
      if (r.ok) { const d = await r.json(); got = d.audios && d.audios[0] ? d.audios[0].channels : null; }
    } catch { /* 上面那组已经报过错了 */ }
    ok(got !== 0 && got !== null, `${f.name}: channels = ${got} (不是 0)`, String(got));
  }

  /* AAC 与 AC-3 走的是两条不同的解析路径(esds / channelcount). 夹具里两类都有,
     上面第 1 组已经逐档比过; 这里只把"两条路径都被覆盖到"钉住, 免得将来夹具被删剩一种. */
  console.log('\n== 3. 两条解析路径都被覆盖 ==');
  const hasAac = usable.some((f) => f.name.startsWith('aac-'));
  const hasOther = usable.some((f) => !f.name.startsWith('aac-'));
  ok(hasAac, '有 AAC 夹具 (走 esds -> AudioSpecificConfig)');
  ok(hasOther, '有非 AAC 夹具 (走 AudioSampleEntry.channelcount)');
} finally {
  try { srv.kill(); } catch { /* 已经退了 */ }
  await sleep(300);
  try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* 文件还被占着 */ }
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
