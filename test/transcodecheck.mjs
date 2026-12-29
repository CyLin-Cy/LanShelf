/* 转封装/转码子系统的集成测试(只读断言, 不改服务行为).

   为什么要有它: 转封装这条链是"服务端三档降级 + 前端一整条回退状态机", 两边任何一步错都是
   用户可见的硬故障(有画无声,白占几个 GB,卡在转圈,点了取消还转完,坏文件把后续带坏).
   test/playcancel.mjs 只钉"取消不许起任务"那一条; 这里把整条链的每条不变量都写成黑盒断言:
   临时端口 + 临时数据/缓存/令牌目录拉起一份真 server.js, 用 ffmpeg 现造九个真文件, 只走 HTTP
   接口(外加 ffprobe 复核产物编码). 不碰正在跑的 8787 服务,不写 logs/,不碰用户真实缓存与令牌
   (LOCALAPPDATA 也指到临时目录, 所以连 local.token 都不会动到用户那一份).

   文件(全部 ffmpeg 现造, 都是 2 秒 128x128 的短片, 只有 slow.mkv 故意做大):
     native.mp4      h264 + aac          容器浏览器认 -> 必须直出, 一个字节缓存都不许写
     remux.mkv       h264 + aac          只差容器     -> 第 1 档(-c copy)
     audio-bad.mkv   h264 + ac3          音轨浏览器解不了 -> 直接上第 2 档(别白 copy 一整片)
     video-bad.mkv   mpeg4 + aac         视频编码浏览器解不了 -> 第 3 档(libx264 重编码)
     clip.ts         h264 + aac          mpegts 容器   -> 第 1 档
     two-audio.mkv   h264 + aac(2ch) + ac3(6ch)   按音轨维度分键, -map 0:a:N 要取对那一条
     dup.mkv         h264 + 两条音轨      并发去重: 同时被问多次只许转一遍
     slow.mkv        mpeg4 720p 30s       故意慢: 给"中途取消"用(第 3 档要跑几秒)
     junk.mkv        4KB 随机字节         坏输入: 报错,不落缓存,不许把后面的请求带坏

   跑法: node test/transcodecheck.mjs        (退出码 0 = 全过; 1 = 有失败, 失败行就是待查的 bug)
   ========================================================================================= */
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'transcodecheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.TC_PORT || 8796);
const FFMPEG = process.env.TC_FFMPEG || 'ffmpeg';
const FFPROBE = process.env.TC_FFPROBE || 'ffprobe';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-transcode-'));
const MEDIA = path.join(tmp, 'media');
const CACHE = path.join(tmp, 'cache');
const DATA = path.join(tmp, 'data');
const LOGS = path.join(tmp, 'logs');
const LAPPDATA = path.join(tmp, 'localappdata');
const PLAY_DIR = path.join(CACHE, '.thumbcache', 'play');
const TOKEN_FILE = path.join(LAPPDATA, 'LanShelf', 'local.token');
fs.mkdirSync(MEDIA, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });
// BROWSE_ROOT 的**目录名**会成为列表里的那一级根(见 server.js 的 DEFAULT_ROOT): rel 必须带上它
const ROOTNAME = path.basename(MEDIA);
const REL = (n) => ROOTNAME + '/' + n;

let pass = 0, fail = 0;
const fails = [];
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + label); return true; }
  fail++; fails.push(label);
  console.log('  ✗ ' + label + (extra ? '  → ' + extra : ''));
  return false;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const head = (s, n = 220) => String(s === undefined ? '' : s).replace(/\s+/g, ' ').slice(0, n);

/* ------------------------------------------ 造文件 ------------------------------------------ */
const V = (c) => ['-c:v', c];
const A = (c) => ['-c:a', c];
const SRC = (dur = 2, size = '128x128', rate = 10) => ['-f', 'lavfi', '-i', `testsrc=duration=${dur}:size=${size}:rate=${rate}`];
const TONE = (dur = 2, f = 440) => ['-f', 'lavfi', '-i', `sine=frequency=${f}:duration=${dur}`];
function gen(name, args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args,
    path.join(MEDIA, name)], { stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.error) return 'ffmpeg 不可用: ' + r.error.message;
  if (r.status !== 0) return 'ffmpeg 生成 ' + name + ' 失败: ' + String(r.stderr || '').slice(0, 300);
  return '';
}
function makeFixtures() {
  const small = [...SRC(), ...TONE(), ...V('libx264'), '-pix_fmt', 'yuv420p', ...A('aac'), '-shortest'];
  const jobs = [
    ['native.mp4', small],
    ['remux.mkv', small],
    ['clip.ts', small],
    // .avi 给"读文件头拿时长"那条路用(avih 里的 dwMicroSecPerFrame * dwTotalFrames).
    // 音轨用 PCM:AVI 一定装得下, 不依赖这台机器有没有 mp3 编码器.
    ['clip.avi', [...SRC(), ...TONE(), ...V('mpeg4'), ...A('pcm_s16le'), '-shortest']],
    ['audio-bad.mkv', [...SRC(), ...TONE(), ...V('libx264'), '-pix_fmt', 'yuv420p', ...A('ac3'), '-shortest']],
    ['video-bad.mkv', [...SRC(), ...TONE(), ...V('mpeg4'), ...A('aac'), '-shortest']],
    // 双音轨: 第 0 条 aac 2 声道 / 第 1 条 ac3 6 声道 -- 声导数不同, 一量产物就知道 -map 取的是哪条
    ['two-audio.mkv', [...SRC(), ...TONE(2, 440), ...TONE(2, 880),
      '-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0', ...V('libx264'), '-pix_fmt', 'yuv420p',
      '-c:a:0', 'aac', '-ac:a:0', '2', '-c:a:1', 'ac3', '-ac:a:1', '6', '-shortest']],
    // dup: 两条音轨 -> 起跑前必然要 spawn 一次 ffprobe, 那个 await 就是"并发去重"漏洞的窗口
    ['dup.mkv', [...SRC(), ...TONE(2, 440), ...TONE(2, 880),
      '-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0', ...V('libx264'), '-pix_fmt', 'yuv420p',
      '-c:a:0', 'aac', '-c:a:1', 'ac3', '-shortest']],
    // N5 用:两个内容不同的片(补零 + 同 mtime 在 makeFixtures 末尾做)
    ['collide-a.mkv', [...SRC(), ...TONE(2, 440), ...V('libx264'), '-pix_fmt', 'yuv420p', ...A('aac'), '-shortest']],
    ['collide-b.mkv', [...SRC(3, '192x192', 12), ...TONE(3, 880), ...V('libx264'), '-pix_fmt', 'yuv420p', ...A('aac'), '-shortest']],
    // slow: 第 3 档(视频重编码)要跑好几秒, 才来得及在"跑到一半"时按取消
    ['slow.mkv', [...SRC(30, '1280x720', 25), ...TONE(30), ...V('mpeg4'), ...A('aac'), '-shortest']],
    // slow2: 给"阻塞式 /api/play 那条路"用(它不登记任务, 必须用一部**从没转过**的片去试)
    ['slow2.mkv', [...SRC(60, '1280x720', 25), ...TONE(60), ...V('mpeg4'), ...A('aac'), '-shortest']],
    // high10: 10-bit H.264. sample entry 仍是 avc1(四字符码看不出位深).
    //   ⚠ 2026-10-17 实测:本机 Chrome **能**放 10-bit H.264(canPlayType=probably /
    //   WebCodecs SUPPORTED / 真解出画面), 所以它必须仍算"能直出" -- 只有**老/弱**浏览器
    //   可能解不了, 那种情况由前端 video.error 兜底(见 server.js 的 videoTrackOk 那段).
    ['high10aac.mp4', [...SRC(), ...TONE(), ...V('libx264'), '-profile:v', 'high10',
      '-pix_fmt', 'yuv420p10le', ...A('aac'), '-shortest']],
    //   这个带 AC-3 音轨:音轨注定要转, 顺手用来钉"**不许**因为位深把视频也重编码(tier 只许是 1)"
    ['high10ac3.mp4', [...SRC(), ...TONE(), ...V('libx264'), '-profile:v', 'high10',
      '-pix_fmt', 'yuv420p10le', ...A('ac3'), '-shortest']],
  ];
  for (const [name, args] of jobs) { const e = gen(name, args); if (e) return e; }
  fs.writeFileSync(path.join(MEDIA, 'junk.mkv'), crypto.randomBytes(4096));
  // N5 的碰撞素材:两个**内容不同**的 mkv,补零到完全相同的字节数,再把 mtime 设成完全一样.
  // 旧键(size + 取整 mtime)会把它们算成同一个键 -> "点 B 播出 A";新键里的内容指纹要挡住.
  const pa = path.join(MEDIA, 'collide-a.mkv'), pb = path.join(MEDIA, 'collide-b.mkv');
  const sa = fs.statSync(pa).size, sb = fs.statSync(pb).size;
  if (sa > sb) {
    const fd = fs.openSync(pb, 'r+');
    try { fs.writeSync(fd, Buffer.alloc(sa - sb), 0, sa - sb, sb); } finally { fs.closeSync(fd); }
  } else if (sb > sa) {
    const fd = fs.openSync(pa, 'r+');
    try { fs.writeSync(fd, Buffer.alloc(sb - sa), 0, sb - sa, sa); } finally { fs.closeSync(fd); }
  }
  const sameTime = new Date(Math.round(Date.now() / 1000) * 1000 - 3600 * 1000);
  fs.utimesSync(pa, sameTime, sameTime);
  fs.utimesSync(pb, sameTime, sameTime);
  // 转码器钉死在软件: 不让"这台机器恰好有 NVENC"把 slow.mkv 的第 3 档变成 1 秒跑完(取消就测不到了)
  fs.writeFileSync(path.join(DATA, 'thumbs.json'), JSON.stringify({ transcoder: 'software' }));
  return '';
}

/* ------------------------------ 缓存键(与 server.js 的 playTarget 同口径) ------------------------------ */
const statOf = (name) => fs.statSync(path.join(MEDIA, name));
/** 内容指纹:首尾各 64KB 的 sha1 前 16 位(与 server.js 的 playFingerprint 同口径) */
function fingerprintOf(name) {
  const p = path.join(MEDIA, name);
  const st = fs.statSync(p);
  const n = Math.min(65536, st.size);
  const fd = fs.openSync(p, 'r');
  try {
    const head = Buffer.alloc(n); fs.readSync(fd, head, 0, n, 0);
    const tail = Buffer.alloc(n); fs.readSync(fd, tail, 0, n, Math.max(0, st.size - n));
    return crypto.createHash('sha1').update(head).update(tail).digest('hex').slice(0, 16);
  } finally { fs.closeSync(fd); }
}
function playKey(name, ai = 0) {
  const st = statOf(name);
  return crypto.createHash('sha1')
    .update(`play|${st.size}|${Math.round(st.mtimeMs)}|a${ai}|v5|${fingerprintOf(name)}`).digest('hex');
}
/** 强制重编码(force=1)那一份用的是**独立键**:见 server.js 的 playTarget 那段 */
function playKeyForce(name, ai = 0) {
  const st = statOf(name);
  return crypto.createHash('sha1')
    .update(`play|${st.size}|${Math.round(st.mtimeMs)}|a${ai}|v5|${fingerprintOf(name)}|f1`).digest('hex');
}
const playPathOf = (key) => path.join(PLAY_DIR, key.slice(0, 2), `${key}.mp4`);
const playOut = (name, ai = 0) => {
  const k = playKey(name, ai);
  return path.join(PLAY_DIR, k.slice(0, 2), `${k}.mp4`);
};
/** play 桶里真正的产物(不含 .meta / .tmp) */
function playFiles() {
  const out = [];
  (function walk(d) {
    let items = [];
    try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) walk(p);
      else if (/^[0-9a-f]{40}\.mp4$/.test(it.name)) out.push(p);
    }
  })(PLAY_DIR);
  return out;
}
function playTmps() {
  const out = [];
  (function walk(d) {
    let items = [];
    try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) walk(p);
      else if (/\.tmp$/.test(it.name)) out.push(p);
    }
  })(PLAY_DIR);
  return out;
}

/* ------------------------------------------ HTTP ------------------------------------------ */
function req(method, pathname, extra) {
  const ex = extra || {};
  const headers = Object.assign({ Host: '127.0.0.1:' + PORT, 'Sec-Fetch-Site': 'same-origin' }, ex.headers || {});
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      let n = 0, s = '';
      res.on('data', (c) => { n += c.length; if (s.length < 200000) s += c.toString('utf8'); });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(s); } catch (_) { /* 非 JSON 就算了 */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes: n, json, body: s });
      });
    });
    r.on('error', reject);
    r.end();
  });
}
const get = (p, extra) => req('GET', p, extra);
const post = (p, extra) => req('POST', p, extra);
/** Q-08: 显式启动/重试转封装任务; GET /api/play/status 只轮询, 不再起任务. */
const TEST_CID = '0123456789abcdef0123456789abcdef';
const startPlay = (rel, ai = 0, extra = '') => post('/api/play/start?rel=' + q(rel) + '&audio=' + ai + '&retry=1&cid=' + TEST_CID + extra);
/** 本机管理接口(POST /api/thumbcache)要 X-Local-Token;令牌落在临时 LOCALAPPDATA 里 */
function postJson(pathname, obj) {
  const body = JSON.stringify(obj);
  let tok = '';
  try { tok = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { /* 还没有 */ }
  return new Promise((resolve, reject) => {
    const r = http.request({
      host: '127.0.0.1', port: PORT, path: pathname, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Local-Token': tok },
    }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (_) {} resolve({ status: res.statusCode, json: j, body: s }); });
    });
    r.on('error', reject); r.write(body); r.end();
  });
}
const q = (rel) => encodeURIComponent(rel);

/** 轮询到 ready(或 error): 返回最后一次的状态对象 */
async function waitReady(rel, ms = 60000, ai = 0) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    const r = await get('/api/play/status?rel=' + q(rel) + '&audio=' + ai + '&cid=' + TEST_CID);
    last = r.json || {};
    if (last.ready || last.error) return last;
    await sleep(300);
  }
  return last || {};
}
/** 量产物里的编码/声导(产物是我们自己转出来的, 只读它) */
function probeOne(file, sel, entry) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', sel,
    '-show_entries', entry, '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
  return String(r.stdout || '').trim().split('\n')[0].trim();
}

/* ------------------------------------------ 起服务 ------------------------------------------ */
function startServer(port, extraEnv) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(port),
      LOCALAPPDATA: LAPPDATA,                 // 令牌/兜底缓存都关进临时目录, 不碰用户真实位置
      LANSHELF_DATA: DATA,
      LANSHELF_CACHE: CACHE,
      LANSHELF_LOG_DIR: LOGS,                 // T-20261216-06: 日志与审计写入临时目录, 不写真实 logs/
      BROWSE_ROOT: MEDIA,
      ...(extraEnv || {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const box = { child, out: '' };
  child.stdout.on('data', (d) => { box.out += d; child.emit('line'); });
  child.stderr.on('data', (d) => { box.out += d; });
  box.stop = () => { try { child.kill(); } catch {} };
  return box;
}

const genErr = makeFixtures();
if (genErr) {
  console.log('  ✗ 前置失败: ' + genErr);
  console.log('\ntranscodecheck: 通过 0 条, 失败 1 条');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
}
// 起服务**之前**先种三个半成品(第 8 组要用).
// 语义在 2026-10-17 变了:启动那一趟**不限年龄一律清**(启动那刻不可能有生成在跑,
// 文件名里还带着上一个进程的 pid),所以"刚出现的"也应当被收掉 -- 这正是要钉住的新行为.
const oldTmp = path.join(PLAY_DIR, 'ab', `${'a'.repeat(40)}.mp4.111.222.tmp`);
const freshTmp = path.join(PLAY_DIR, 'cd', `${'b'.repeat(40)}.mp4.333.444.tmp`);
// 缩略图的半成品:以前**没有任何自动清理**(定时清理只匹配最终文件),这次一并堵上
const thumbTmp = path.join(CACHE, '.thumbcache', 'jpg', 'ef', `${'c'.repeat(40)}.jpg.11.22.tmp`);
fs.mkdirSync(path.dirname(oldTmp), { recursive: true });
fs.mkdirSync(path.dirname(freshTmp), { recursive: true });
fs.mkdirSync(path.dirname(thumbTmp), { recursive: true });
fs.writeFileSync(oldTmp, Buffer.alloc(11111, 7));
fs.writeFileSync(freshTmp, Buffer.alloc(22222, 7));
fs.writeFileSync(thumbTmp, Buffer.alloc(33333, 7));
const oldSec = (Date.now() - 400 * 24 * 3600 * 1000) / 1000;
fs.utimesSync(oldTmp, oldSec, oldSec);

const srv = startServer(PORT);
let serverOut = '';
srv.child.on('line', () => { serverOut = srv.out; });
const countLog = (re) => (serverOut.match(re) || []).length;

try {
  let up = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { await get('/api/list?dir='); up = true; break; } catch {}
  }
  if (!up) throw new Error('服务没起来(20s). 输出:\n' + srv.out);
  serverOut = srv.out;

  /* ============================ 1. 判定 + native 必须直出 ============================ */
  console.log('\n1. 判定: 哪种文件算"浏览器能直出", 直出的片子不许产生缓存');
  const list = await get('/api/list?dir=' + q(ROOTNAME));
  const ent = {};
  for (const e of ((list.json && list.json.entries) || [])) ent[e.name] = e;
  // T-20261224-03: 列表不再预算 native, 判定改由打开时 /api/play/plan 按需完成.
  ok(Object.values(ent).every((e) => e.kind !== 'video' || !Object.prototype.hasOwnProperty.call(e, 'native')),
    '列目录返回的视频条目不携带 native 字段',
    JSON.stringify(ent['native.mp4'] || {}).slice(0, 140));
  ok(playFiles().length === 0, '列目录本身不许产生任何缓存产物', playFiles().join(' '));
  const nat = (n, want, why) => {
    return get('/api/play/plan?rel=' + q(REL(n)) + '&audio=0').then((r) => {
      const j = (r && r.json) || {};
      ok(r && r.status === 200 && ((j.native === true) === want),
        `${n} 判成 native=${want}${why ? '(' + why + ')' : ''}`,
        JSON.stringify({ status: r && r.status, native: j.native, kind: j.kind }).slice(0, 160));
    });
  };
  await nat('native.mp4', true, 'h264+aac, 浏览器认');
  await nat('remux.mkv', false, '只差容器');
  await nat('audio-bad.mkv', false, 'ac3 音轨浏览器解不了');
  await nat('video-bad.mkv', false, 'mpeg4 视频浏览器解不了');
  await nat('clip.ts', false, 'mpegts 容器');
  await nat('two-audio.mkv', false, 'mkv 容器 + 6 声道音轨');

  /* --- 1b. 时长: /api/probe 必须给得出(角标就是靠它补的), 且 MKV 走的是**头解析** --- */
  console.log('\n1b. 时长角标的数据源: /api/probe 对 MKV 也要有时长');
  const pMkv = await get('/api/probe?rel=' + q(REL('remux.mkv')));
  ok(pMkv.status === 200 && pMkv.json && pMkv.json.container === 'mkv',
    'MKV 的 container 认出来了(以前被分派给 TS 解析器)',
    head(JSON.stringify(pMkv.json && { container: pMkv.json.container })));
  // 素材是 testsrc=duration=2 -> Matroska 头里的 Info/Duration 应该就是 ~2 秒
  ok(pMkv.json && pMkv.json.durationSec > 1.5 && pMkv.json.durationSec < 2.6,
    'MKV 的时长从头里读出来了(~2 秒)', 'durationSec=' + (pMkv.json && pMkv.json.durationSec));
  const pMp4 = await get('/api/probe?rel=' + q(REL('native.mp4')));
  ok(pMp4.json && pMp4.json.durationSec > 1.5 && pMp4.json.durationSec < 2.6,
    'MP4 的时长照旧(读 moov)', 'durationSec=' + (pMp4.json && pMp4.json.durationSec));
  // AVI 的时长也在文件头里(RIFF > hdrl > avih), 以前同样只能靠 ffprobe
  const pAvi = await get('/api/probe?rel=' + q(REL('clip.avi')));
  ok(pAvi.json && pAvi.json.container === 'avi' && pAvi.json.durationSec > 1.5 && pAvi.json.durationSec < 2.6,
    'AVI 的时长从 avih 读出来(~2 秒)',
    head(JSON.stringify(pAvi.json && { c: pAvi.json.container, d: pAvi.json.durationSec })));

  const nSrc = statOf('native.mp4').size;
  const raw = await get('/api/play?rel=' + q(REL('native.mp4')));
  ok(raw.status === 200 && raw.bytes === nSrc, 'native 视频走 /api/play = 原文件直出(字节数=源大小)',
    `status=${raw.status} bytes=${raw.bytes} 源=${nSrc}`);
  ok(!fs.existsSync(playOut('native.mp4')), 'native 视频直出后 play 桶里不许有它的副本');
  // 人为造一份"native 片子的缓存产物", 直出优先的判据才有力
  fs.mkdirSync(path.dirname(playOut('native.mp4')), { recursive: true });
  fs.writeFileSync(playOut('native.mp4'), Buffer.alloc(4096, 3));
  const raw2 = await get('/api/play?rel=' + q(REL('native.mp4')));
  ok(raw2.bytes === nSrc, '即使缓存里有产物, native 视频仍然直出原文件(不许拿缓存糊弄)',
    `bytes=${raw2.bytes} 源=${nSrc}`);

  /* ============================ 2. 状态机: converting -> ready ============================ */
  console.log('\n2. 状态机: 起转 -> ready -> 产物可播可拖');
  const s1 = await startPlay(REL('remux.mkv'));
  ok(s1.json && s1.json.converting === true, '第一次问 .mkv 得到 converting=true', head(s1.body));
  const jobs = await get('/api/play/jobs');
  const remuxJob = (jobs.json && jobs.json.jobs || []).find((j) => j.rel === REL('remux.mkv'));
  ok(remuxJob, '转的过程里 /api/play/jobs 能看到这一部', head(JSON.stringify(jobs.json)));
  ok(remuxJob && remuxJob.kind === 'remux',
    '任务快照带计划类型 kind=remux (与进度 tier 解耦)', head(JSON.stringify(remuxJob)));
  const r1 = await waitReady(REL('remux.mkv'));
  ok(r1.ready === true, '.mkv 最终 ready=true', head(JSON.stringify(r1)));
  ok(r1.converting === false, 'ready 之后 converting=false');
  ok(fs.existsSync(playOut('remux.mkv')), '产物落在 play 桶的键位上', playOut('remux.mkv'));
  if (fs.existsSync(playOut('remux.mkv'))) {
    const ps = fs.statSync(playOut('remux.mkv')).size, ss = statOf('remux.mkv').size;
    ok(Math.abs(ps - ss) / ss < 0.25, '第 1 档产物与源同量级(-c copy 不该改大小)', `产物=${ps} 源=${ss}`);
  }
  ok(countLog(/开始后台转封装:remux\.mkv/g) === 1, '整个过程只起过 1 次任务',
    '实测 ' + countLog(/开始后台转封装:remux\.mkv/g));
  // ⚠ 只看 remux 自己的分片:本套件在起服务前还种了两个半成品(第 8 组要用),
  //   而 v5 键的分片是哈希前两位,随时可能和它们撞到同一个目录 -- 按路径排除掉.
  const remuxTmps = playTmps()
    .filter((p) => path.dirname(p) === path.dirname(playOut('remux.mkv')) && p !== oldTmp && p !== freshTmp);
  ok(remuxTmps.length === 0, '转完之后不留 .tmp 半成品', remuxTmps.join(' '));
  const jobs2 = await get('/api/play/jobs');
  ok(jobs2.json && !(jobs2.json.jobs || []).some((j) => j.rel === REL('remux.mkv')),
    '转完之后任务从 /api/play/jobs 消失');
  const done = await get('/api/play/done?since=0&cid=' + TEST_CID);
  ok(done.json && (done.json.events || []).some((e) => e.rel === REL('remux.mkv')),
    '"转好了"事件进了 /api/play/done 且按 cid 定向 (页面关着时补 toast 靠它)');
  const doneOther = await get('/api/play/done?since=0&cid=fedcba9876543210fedcba9876543210');
  ok(doneOther.json && (doneOther.json.events || []).length === 0,
    '其它 cid 读不到本任务的完成事件 (完成提示不再全局广播)');
  const ack = await post('/api/play/done?ack=1&rel=' + q(REL('remux.mkv')) + '&cid=' + TEST_CID);
  ok(ack.json && ack.json.ok === true && ack.json.removed >= 1, 'ack 清除指定文件的待补播完成事件', head(JSON.stringify(ack.json)));
  const doneAfterAck = await get('/api/play/done?since=0&cid=' + TEST_CID);
  ok(doneAfterAck.json && (doneAfterAck.json.events || []).length === 0, 'ack 后不再补播该完成事件');
  const rng = await get('/api/play?rel=' + q(REL('remux.mkv')), { headers: { Range: 'bytes=0-99' } });
  ok(rng.status === 206 && rng.bytes === 100 && /bytes 0-99\//.test(String(rng.headers['content-range'] || '')),
    '产物支持 Range(206 + 100 字节 + Content-Range)',
    `status=${rng.status} bytes=${rng.bytes} cr=${rng.headers['content-range']}`);
  ok(String(rng.headers['content-type'] || '') === 'video/mp4', '产物 Content-Type = video/mp4',
    String(rng.headers['content-type']));

  /* ============================ 3. 并发去重: 同一部片只许转一遍 ============================ */
  console.log('\n3. 并发: 同一部片同时被要多次, 只许转一遍');
  await Promise.all([0, 1, 2, 3].map(() => startPlay(REL('clip.ts'))));
  await waitReady(REL('clip.ts'));
  ok(countLog(/开始后台转封装:clip\.ts/g) === 1, '并发 4 次 POST /api/play/start 只起 1 次任务',
    '实测 ' + countLog(/开始后台转封装:clip\.ts/g));
  ok(countLog(/已转成可播放的 MP4:clip\.ts/g) === 1, '只落一份产物(转换只完成一次)',
    '实测 ' + countLog(/已转成可播放的 MP4:clip\.ts/g));
  // 阻塞式 /api/play 那条路**不登记 playJobs**; 起跑前 probeAudioInfo 要 spawn ffprobe, 那个 await 是窗口
  await Promise.all([0, 1, 2, 3, 4].map(() => get('/api/play?rel=' + q(REL('dup.mkv'))).catch(() => {})));
  await sleep(3000);
  ok(countLog(/已转成可播放的 MP4:dup\.mkv/g) === 1,
    '并发 5 次阻塞式 /api/play 也只许转一遍(两次 ffmpeg 抢同一个产物 = 白烧 CPU/磁盘)',
    '实测 ' + countLog(/已转成可播放的 MP4:dup\.mkv/g));
  ok(countLog(/开始后台转封装:dup\.mkv/g) === 0, '阻塞式那条路不该顺手登记成后台任务',
    '实测 ' + countLog(/开始后台转封装:dup\.mkv/g));

  /* ============================ 4. 档位: 该跳档就跳, 产物编码要对 ============================ */
  console.log('\n4. 档位: 音轨坏 -> 第 2 档; 视频坏 -> 第 3 档; .ts -> 第 1 档');
  await startPlay(REL('audio-bad.mkv'));
  const rb = await waitReady(REL('audio-bad.mkv'));
  ok(rb.ready === true, 'audio-bad.mkv 转得出来', head(JSON.stringify(rb)));
  ok(rb.tier === 1, 'ac3 音轨直接从第 2 档开始(不白 copy 一整片)', '实测 tier=' + rb.tier);
  if (fs.existsSync(playOut('audio-bad.mkv'))) {
    ok(probeOne(playOut('audio-bad.mkv'), 'a:0', 'stream=codec_name') === 'aac',
      '第 2 档产物的音轨是 aac', probeOne(playOut('audio-bad.mkv'), 'a:0', 'stream=codec_name'));
  } else ok(false, 'audio-bad.mkv 的产物存在');

  await startPlay(REL('video-bad.mkv'));
  const rv = await waitReady(REL('video-bad.mkv'), 180000);
  ok(rv.ready === true, 'video-bad.mkv 转得出来', head(JSON.stringify(rv)));
  ok(rv.tier === 2, 'mpeg4 视频走第 3 档(libx264 重编码)', '实测 tier=' + rv.tier);
  if (fs.existsSync(playOut('video-bad.mkv'))) {
    ok(probeOne(playOut('video-bad.mkv'), 'v:0', 'stream=codec_name') === 'h264',
      '第 3 档产物的视频是 h264', probeOne(playOut('video-bad.mkv'), 'v:0', 'stream=codec_name'));
    const l = await get('/api/play/status?rel=' + q(REL('video-bad.mkv')) + '&audio=0');
    ok(l.json && l.json.lossy === true, '重编码过的产物标成 lossy(前端据此亮"用播放器打开")',
      head(JSON.stringify(l.json)));
  } else ok(false, 'video-bad.mkv 的产物存在');
  const rt = await waitReady(REL('clip.ts'));
  ok(rt.ready === true && rt.tier === 0, '.ts 走第 1 档(只换容器)', `ready=${rt.ready} tier=${rt.tier}`);

  /* ============================ 5. 音轨维度: -map 0:a:N 要取对那一条 ============================ */
  console.log('\n5. 音轨: 选第 2 条必须真的换到第 2 条');
  await startPlay(REL('two-audio.mkv'), 0);
  const a0 = await waitReady(REL('two-audio.mkv'), 60000, 0);
  await startPlay(REL('two-audio.mkv'), 1);
  const a1 = await waitReady(REL('two-audio.mkv'), 60000, 1);
  ok(a0.ready === true && a1.ready === true, '两条音轨都转得出来', `a0=${a0.ready} a1=${a1.ready}`);
  ok(a0.audioIdx === 0 && a1.audioIdx === 1, '状态里如实回报用的是哪条音轨',
    `a0=${a0.audioIdx} a1=${a1.audioIdx}`);
  const p0 = playOut('two-audio.mkv', 0), p1 = playOut('two-audio.mkv', 1);
  ok(fs.existsSync(p0) && fs.existsSync(p1) && p0 !== p1, '两条音轨各落一个**不同**的缓存文件',
    `${path.basename(p0)} / ${path.basename(p1)}`);
  if (fs.existsSync(p0) && fs.existsSync(p1)) {
    ok(probeOne(p0, 'a:0', 'stream=channels') === '2', '音轨 1 的产物 2 声道',
      probeOne(p0, 'a:0', 'stream=channels'));
    ok(probeOne(p1, 'a:0', 'stream=channels') === '6', '音轨 2 的产物 6 声道(-map 0:a:1 真生效)',
      probeOne(p1, 'a:0', 'stream=channels'));
  }
  const over = await get('/api/play/status?rel=' + q(REL('two-audio.mkv')) + '&audio=9');
  ok(over.status === 200 && over.json && over.json.audioIdx === 1,
    '越界音轨被夹到最大一条(不是 400, 也不许生成第三个键)',
    `status=${over.status} audioIdx=${over.json && over.json.audioIdx}`);
  const one = await get('/api/play/status?rel=' + q(REL('remux.mkv')) + '&audio=3');
  ok(one.status === 200 && one.json && one.json.audioIdx === 0, '单音轨片问"第 4 条"被夹到第 1 条',
    `audioIdx=${one.json && one.json.audioIdx}`);

  /* ============================ 6. 取消: 慢片跑到一半按取消 ============================ */
  console.log('\n6. 取消: 正在转的片按取消 -> 立刻停,不留产物,不留半成品');
  const sc = await startPlay(REL('slow.mkv'));
  ok(sc.json && sc.json.converting === true, 'slow.mkv 起来转(第 3 档)',
    head(JSON.stringify(sc.json)));
  await sleep(900);
  /* T-20261229-01: 慢任务占着唯一执行槽位时提交一个强制转码 (remux.mkv 的普通键已有缓存,
     force=1 走独立键), 验证排队任务的快照仍有正确 kind. */
  const qStart = await startPlay(REL('remux.mkv'), 0, '&force=1');
  ok(qStart.json && qStart.json.converting === true, '慢任务在跑时提交强制转码(排队)', head(JSON.stringify(qStart.json)));
  await sleep(300);
  const jQueue = await get('/api/play/jobs?cid=' + TEST_CID);
  const queuedTc = (jQueue.json && jQueue.json.jobs || []).find((j) => j.rel === REL('remux.mkv') && j.forced === true);
  ok(queuedTc && queuedTc.queued === true && queuedTc.tier === null && queuedTc.kind === 'transcode',
    '排队中的转码任务: queued=true / tier=null 但 kind=transcode (不默认转封装)',
    head(JSON.stringify(queuedTc)));
  const qCancel = await post('/api/play/cancel?rel=' + q(REL('remux.mkv')) + '&audio=0&from=page');
  ok(qCancel.status === 200 && qCancel.json && qCancel.json.stopped === true, '取消排队中的转码任务', head(JSON.stringify(qCancel.json)));
  await sleep(200);
  const OTHER_CID = 'fedcba9876543210fedcba9876543210';
  const stOwn = await get('/api/play/status?rel=' + q(REL('slow.mkv')) + '&audio=0&cid=' + TEST_CID);
  const stOther = await get('/api/play/status?rel=' + q(REL('slow.mkv')) + '&audio=0&cid=' + OTHER_CID);
  ok(stOwn.json && stOwn.json.converting === true && stOwn.json.owned === true,
    '发起客户端查询进度: converting 且 owned=true', head(JSON.stringify(stOwn.json)));
  ok(stOther.json && stOther.json.converting === true && stOther.json.owned === false,
    '其它客户端查询同一文件: 可看到等待状态但 owned=false', head(JSON.stringify(stOther.json)));
  const jOwn = await get('/api/play/jobs?cid=' + TEST_CID);
  const jOther = await get('/api/play/jobs?cid=' + OTHER_CID);
  const ownSlow = (jOwn.json && jOwn.json.jobs || []).find((j) => j.rel === REL('slow.mkv'));
  const otherSlow = (jOther.json && jOther.json.jobs || []).find((j) => j.rel === REL('slow.mkv'));
  ok(ownSlow && ownSlow.mine === true && jOwn.json.active >= 1,
    '发起客户端的任务快照: slow.mkv mine=true, 顶层计数为自己范围', head(JSON.stringify(jOwn.json)));
  ok(otherSlow && otherSlow.mine === false && jOther.json.active === 0,
    '其它客户端的任务快照: 只读角标可见 mine=false, 自己的任务计数为 0', head(JSON.stringify(jOther.json)));
  const cc = await post('/api/play/cancel?rel=' + q(REL('slow.mkv')) + '&audio=0&from=page');
  ok(cc.status === 200 && cc.json && cc.json.stopped === true, '取消打在正在跑的任务上(stopped=true)',
    head(JSON.stringify(cc.json)));
  await sleep(1500);
  const slowShard = path.dirname(playOut('slow.mkv'));
  let tmpNow = playTmps().filter((p) => path.dirname(p) === slowShard && p !== oldTmp && p !== freshTmp);
  if (tmpNow.length) {
    // 留下来时先量一下:体积不再涨 = ffmpeg 确实死了, 这就是"没人收的半成品"
    const sz1 = (() => { try { return fs.statSync(tmpNow[0]).size; } catch { return -1; } })();
    console.log(`  ·  取消后 1.5s 有 .tmp(${sz1} 字节),再等 8s 看它是不是没人管了`);
    await sleep(8000);
    tmpNow = playTmps().filter((p) => path.dirname(p) === slowShard && p !== oldTmp && p !== freshTmp);
    const sz2 = tmpNow.length ? (() => { try { return fs.statSync(tmpNow[0]).size; } catch { return -1; } })() : 0;
    console.log(`  ·  8s 后: ${tmpNow.length} 个 .tmp, 第一个 ${sz2} 字节(${sz2 === sz1 ? '体积不变=ffmpeg 已死,纯粹没人删' : '还在长?'})`);
  }
  ok(!fs.existsSync(playOut('slow.mkv')), '取消之后不许留下产物(半成品转完还落盘?)', playOut('slow.mkv'));
  ok(tmpNow.length === 0, '取消之后不许留 .tmp 半成品(它既不算统计, 也清不掉)',
    tmpNow.map((p) => path.basename(p)).join(' '));
  ok(/slow\.mkv:.*已取消/.test(serverOut), '日志里有这一档"已取消"的记录');

  /* ============================ 7. 坏输入: 报错,不落缓存,不带坏别人 ============================ */
  console.log('\n7. 坏输入: junk.mkv(4KB 随机字节)');
  const bad1 = await startPlay(REL('junk.mkv'));
  ok(bad1.status === 200, '坏文件的状态请求不炸(200)', 'status=' + bad1.status);
  // 第一帧回 converting=true 是允许的(它确实起了个任务去试), 但**必须收敛**:
  // 卡在"正在转封装"上不动的表现就是前端一直转圈, 用户永远等不到一句人话.
  let bad = bad1.json || {};
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    if (bad.error || (bad.converting === false && bad.ready === false)) break;
    await sleep(500);
    const r = await get('/api/play/status?rel=' + q(REL('junk.mkv')) + '&audio=0');
    bad = r.json || {};
  }
  ok(Boolean(bad.error), '坏文件最终收敛到一条 error(不许永远停在 converting)',
    `${head(JSON.stringify(bad))} 等了 ${Math.round((Date.now() - t0) / 1000)}s`);
  ok(bad.converting === false, '报错之后 converting=false(前端能收掉转圈)', 'converting=' + bad.converting);
  ok(!fs.existsSync(playOut('junk.mkv')), '坏文件不落产物');
  // ⚠ 只看 junk 自己的分片:上一组取消留下的 .tmp 在别的分片里, 别让它把这条断言带红
  const junkShard = path.dirname(playOut('junk.mkv'));
  const junkTmps = playTmps().filter((p) => path.dirname(p) === junkShard && p !== oldTmp && p !== freshTmp);
  ok(junkTmps.length === 0, '坏文件的失败也不许留 .tmp', junkTmps.join(' '));
  const after = await waitReady(REL('two-audio.mkv'), 30000, 0);
  ok(after.ready === true, '坏文件之后正常片照旧能用(失败不许污染别的键)');

  /* ============================ 7b. 失败记录: 能不能重试 / 原因会不会被顶掉 ============================ */
  console.log('\n7b. 失败记录: 重试入口 + 失败原因不许被"取消"覆盖');
  const n1 = countLog(/开始后台转封装:junk\.mkv/g);
  // ① 前端 1.5 秒一次的轮询:不许被它反复拉起 ffmpeg(负缓存就该挡住)
  await get('/api/play/status?rel=' + q(REL('junk.mkv')) + '&audio=0');
  await get('/api/play/status?rel=' + q(REL('junk.mkv')) + '&audio=0');
  await sleep(1000);
  const n2 = countLog(/开始后台转封装:junk\.mkv/g);
  ok(n2 === n1, '轮询不该把失败的任务反复拉起来(负缓存要挡住)', `之前 ${n1} 次 / 之后 ${n2} 次`);
  // ② 用户点"重新转封装"(前端带 retry=1):必须立刻重试,不许被负缓存挡住
  await startPlay(REL('junk.mkv'));
  await sleep(1500);
  const n3 = countLog(/开始后台转封装:junk\.mkv/g);
  ok(n3 > n2, '"重新转封装"(retry=1)必须真的重试一次(以前被 5 分钟负缓存挡住, 点了没用)',
    `重试前 ${n2} 次 / 重试后 ${n3} 次`);
  // ③ 等这次重试也失败(等回同一条 error), 再验"取消会不会把失败原因顶掉"
  let reason = '';
  for (let i = 0; i < 40 && !reason; i++) {
    await sleep(500);
    const d = (await get('/api/play/status?rel=' + q(REL('junk.mkv')) + '&audio=0')).json || {};
    if (!d.converting) reason = d.error || '';
  }
  ok(Boolean(reason), '重试失败后仍然能拿到一条 error', head(reason));
  await post('/api/play/cancel?rel=' + q(REL('junk.mkv')) + '&audio=0&from=page');
  const afterCancel = ((await get('/api/play/status?rel=' + q(REL('junk.mkv')) + '&audio=0')).json || {});
  ok(!afterCancel.error || afterCancel.error === reason,
    '失败原因不许被"取消"顶掉(顶掉之后用户再也看不到"为什么转不了")',
    `原=${head(reason, 60)} 现=${head(afterCancel.error, 60)}`);

  /* ============================ 8. 半成品口径: 老的自动收, 新的不许误删, 清缓存要收得掉 ============================ */
  console.log('\n8. 半成品(.tmp): 启动一律清(不限年龄) / 缩略图的也清 / "清除缓存"要收得掉');
  // 启动清理是"起来 15 秒后"跑的:轮询等它一下,别让用例输在时间上
  const gone = () => !fs.existsSync(oldTmp) && !fs.existsSync(freshTmp) && !fs.existsSync(thumbTmp);
  for (let i = 0; i < 40 && !gone(); i++) await sleep(500);
  ok(!fs.existsSync(oldTmp), '启动清理收掉了超过一天的半成品',
    fs.existsSync(oldTmp) ? '还在: ' + oldTmp : '');
  ok(!fs.existsSync(freshTmp),
    '**刚出现的**半成品启动时也一律清(启动那刻不可能有转换在跑, 见 sweepCacheTmps)',
    fs.existsSync(freshTmp) ? '还在: ' + freshTmp : '');
  ok(!fs.existsSync(thumbTmp),
    '缩略图的半成品同样被启动清理收掉(以前它**没有任何**自动清理路径)',
    fs.existsSync(thumbTmp) ? '还在: ' + thumbTmp : '');
  // "清除视频缓存"那条要单独验:启动那趟已经把种下的都清了, 所以现在**现种**一个
  const fresh2 = path.join(PLAY_DIR, 'cd', `${'d'.repeat(40)}.mp4.555.666.tmp`);
  fs.mkdirSync(path.dirname(fresh2), { recursive: true });
  fs.writeFileSync(fresh2, Buffer.alloc(44444, 7));
  const st1 = await get('/api/thumbcache');
  ok(st1.json && st1.json.playTmpFiles >= 1, '半成品在统计里可见(playTmpFiles, 不再隐身)',
    head(JSON.stringify({ playFiles: st1.json.playFiles, playTmpFiles: st1.json.playTmpFiles })));
  ok(st1.json && st1.json.playFiles >= 2, '统计接口正常回报 playFiles',
    head(JSON.stringify({ f: st1.json.playFiles, b: st1.json.playBytes })));
  const body = JSON.stringify({ action: 'clear', scope: 'video' });
  const tok = (() => { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return ''; } })();
  const clr = await new Promise((resolve, reject) => {
    const r = http.request({
      host: '127.0.0.1', port: PORT, path: '/api/thumbcache', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Local-Token': tok },
    }, (res) => { let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (_) {} resolve({ status: res.statusCode, json: j, body: s }); }); });
    r.on('error', reject); r.write(body); r.end();
  });
  ok(clr.status === 200 && clr.json && clr.json.removed >= 1, '"清除视频缓存"能清掉产物',
    `status=${clr.status} removed=${clr.json && clr.json.removed} ${head(clr.body)}`);
  ok(playFiles().length === 0, '清完之后 play 桶里没有产物了', playFiles().join(' '));
  ok(!fs.existsSync(fresh2), '**半成品 .tmp 也必须被"清除视频缓存"收掉**(否则就是永远清不掉的垃圾)',
    fs.existsSync(fresh2) ? '还在: ' + fresh2 : '');

  /* ============================ 9. 没装 ffmpeg 的机器 ============================ */
  console.log('\n9. 没装 ffmpeg: 说清原因, 不许起任务');
  const PORT2 = PORT + 1;
  /* T-20261216-06: P1-1 起同一解析 DATA 目录只允许一个服务实例; 本节的"无 ffmpeg"第二实例
     不能与首个实例共用 DATA (否则被锁拒绝启动, 测不到无 ffmpeg 行为). 给它独立的临时数据目录:
     复制 thumbs.json (保留 transcoder:software 等夹具设置), folders 由 BROWSE_ROOT 生成. */
  const DATA2 = path.join(tmp, 'data-bare');
  fs.mkdirSync(DATA2, { recursive: true });
  try { fs.copyFileSync(path.join(DATA, 'thumbs.json'), path.join(DATA2, 'thumbs.json')); } catch { /* 没有就用默认 */ }
  const bare = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT2),
      // PATH 只留 node 目录 + System32: 本机没有自带的那份 ffmpeg(候选表里其它位置也都为空)
      PATH: path.dirname(process.execPath) + ';' + (process.env.SystemRoot || 'C:\\Windows') + '\\System32',
      LOCALAPPDATA: LAPPDATA,
      LANSHELF_DATA: DATA2,
      LANSHELF_CACHE: CACHE,
      LANSHELF_LOG_DIR: LOGS,
      BROWSE_ROOT: MEDIA,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let bareOut = '';
  bare.stdout.on('data', (d) => { bareOut += d; });
  bare.stderr.on('data', (d) => { bareOut += d; });
  const bareReq = (method, p) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT2, path: p, method, headers: { Host: '127.0.0.1:' + PORT2, 'Sec-Fetch-Site': 'same-origin' } }, (res) => {
      let s = ''; res.on('data', (c) => { s += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (_) {} resolve({ status: res.statusCode, json: j, body: s }); });
    });
    r.on('error', reject); r.end();
  });
  try {
    let up2 = false;
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      try { await bareReq('GET', '/api/config'); up2 = true; break; } catch {}
    }
    if (!up2) throw new Error('无 ffmpeg 实例没起来: ' + bareOut);
    const cfg = await bareReq('GET', '/api/config');
    ok(cfg.json && cfg.json.remux === false, '/api/config 如实报 remux:false', head(JSON.stringify(cfg.json && { remux: cfg.json.remux })));
    const s9 = await bareReq('GET', '/api/play/status?rel=' + q(REL('remux.mkv')) + '&audio=0');
    ok(s9.status === 200 && s9.json && !s9.json.ready && /ffmpeg/.test(String(s9.json.error || '')),
      '状态接口说清"需要 ffmpeg"', head(s9.body));
    ok(!fs.existsSync(playOut('remux.mkv')), '没 ffmpeg 时更不该落任何缓存');
    const p9 = await bareReq('GET', '/api/play?rel=' + q(REL('remux.mkv')));
    ok(p9.status === 501, '阻塞式 /api/play 回 501(前端据此走 MSE 兜底)', 'status=' + p9.status);
    // ★ 这条是"读 MKV 头"那个修法的硬证据:这个实例 PATH 上没有 ffmpeg/ffprobe,
    //   以前 .mkv 的时长只能靠 ffprobe 兜底 -> 这里必然 durationSec=null(角标永远是 "-");
    //   现在时长直接从文件头的 Info/Duration 读, 与 ffprobe 在不在无关.
    const pk = await bareReq('GET', '/api/probe?rel=' + q(REL('remux.mkv')));
    ok(pk.status === 200 && pk.json && pk.json.durationSec > 1.5 && pk.json.durationSec < 2.6,
      '没装 ffprobe 的机器上 .mkv 也读得出时长(头里的 Info/Duration, 不 spawn 进程)',
      head(JSON.stringify(pk.json && { c: pk.json.container, d: pk.json.durationSec })));
    const pa = await bareReq('GET', '/api/probe?rel=' + q(REL('clip.avi')));
    ok(pa.status === 200 && pa.json && pa.json.durationSec > 1.5 && pa.json.durationSec < 2.6,
      'AVI 同理(avih 里的帧数 * 每帧时长), 同样不依赖 ffprobe',
      head(JSON.stringify(pa.json && { c: pa.json.container, d: pa.json.durationSec })));
  } finally {
    try { bare.kill(); } catch {}
  }

  /* ============================ 10. 阻塞式 /api/play: 客户端走了 + 取消, 必须停得下来 ============================ */
  console.log('\n10. 阻塞式 /api/play 那条路: 客户端断开 / 取消要能停住它');
  // 这一路以前不登记 playJobs: 取消接口找不到记录 -> stopped:false 且不 abort, 宽限期清扫也
  // 遍历不到它, 客户端断开后 ffmpeg 照样转完并落缓存. 前端真会走这条路
  // (waitRemux 的 d===null 分支直接把 v.src 指过来, 用户切走时 abort 掉; 或外部播放器/直链在拉).
  // ① 客户端断开 = **不再取消任务**(2026-10-17 用户规则: 只有显式取消能停; 这条 from=gone 的路已删)
  const blocker = http.request({ host: '127.0.0.1', port: PORT, path: '/api/play?rel=' + q(REL('slow2.mkv')), method: 'GET', headers: { Host: '127.0.0.1:' + PORT, 'Sec-Fetch-Site': 'same-origin' } }, (res) => { res.resume(); });
  blocker.on('error', () => {});
  blocker.end();
  await sleep(1500);
  blocker.destroy();                                  // 客户端走了(前端 abort / 关页面 / 直链播放器关掉)
  await sleep(2500);
  ok(/客户端断开.*会继续转完/.test(serverOut), '客户端断开只记一条日志(不再取消任务)',
    head(serverOut.slice(-400), 300));
  // 继续转到完:轮询等产物出现(最多 25 秒)
  for (let i = 0; i < 50 && !fs.existsSync(playOut('slow2.mkv')); i++) await sleep(500);
  ok(fs.existsSync(playOut('slow2.mkv')), '客户端断开后任务要继续转完并落进缓存(按新规则)',
    playOut('slow2.mkv'));
  ok(countLog(/已转成可播放的 MP4:slow2\.mkv/g) >= 1, '日志里应该有"已转成"(说明真的转完了)',
    '实测 ' + countLog(/已转成可播放的 MP4:slow2\.mkv/g));
  // ② 后面那条要重新起一次任务:先把刚转好的产物删掉(测试目录, 清理是它的职责)
  try { fs.rmSync(playOut('slow2.mkv'), { force: true }); } catch (_) {}
  // ② 任务还在跑时, /api/play/cancel 必须能真的停掉它(以前回 stopped:false 且连 abort 都不做)
  const blocker2 = http.request({ host: '127.0.0.1', port: PORT, path: '/api/play?rel=' + q(REL('slow2.mkv')), method: 'GET', headers: { Host: '127.0.0.1:' + PORT, 'Sec-Fetch-Site': 'same-origin' } }, (res) => { res.resume(); });
  blocker2.on('error', () => {});
  blocker2.end();
  await sleep(1500);
  const c10 = await post('/api/play/cancel?rel=' + q(REL('slow2.mkv')) + '&audio=0&from=page');
  ok(c10.json && c10.json.stopped === true,
    '这一路正在跑时取消必须能停掉它(stopped=true; 以前不登记任务, 回 false 且 ffmpeg 继续转)',
    head(JSON.stringify(c10.json)));
  await sleep(2500);
  ok(!fs.existsSync(playOut('slow2.mkv')), '取消之后不许落产物',
    playOut('slow2.mkv'));
  blocker2.destroy();

  /* ============================ 11. 10-bit H.264: 判据是"客户端能不能解", 不是"位深" ============================ */
  console.log('\n11. 10-bit H.264: 不许按位深就判死(本机 Chrome 实测能放), 只留提示');
  const srcProf = probeOne(path.join(MEDIA, 'high10aac.mp4'), 'v:0', 'stream=profile');
  ok(srcProf === 'High 10', '前提: 素材确实是 High 10(四字符码仍是 avc1)', srcProf);
  const hList = await get('/api/list?dir=' + q(ROOTNAME));
  const hEnt = ((hList.json && hList.json.entries) || []).find((e) => e.name === 'high10aac.mp4');
  ok(hEnt && !Object.prototype.hasOwnProperty.call(hEnt, 'native'), '列表条目不带 native(判定改由 plan 按需给出)',
    JSON.stringify(hEnt || {}).slice(0, 140));
  const hPlan = await get('/api/play/plan?rel=' + q(REL('high10aac.mp4')) + '&audio=0');
  ok(hPlan.json && hPlan.json.native === true,
    '10-bit H.264 + AAC 仍判"能直出"(现代 Chrome 的软件解码器吃 10-bit;按位深判死会白转一遍)',
    JSON.stringify({ status: hPlan.status, native: hPlan.json && hPlan.json.native }).slice(0, 140));
  const hSrc = statOf('high10aac.mp4').size;
  const hRaw = await get('/api/play?rel=' + q(REL('high10aac.mp4')));
  ok(hRaw.bytes === hSrc, '它走 /api/play 是原文件直出(不为位深去做重编码)', `bytes=${hRaw.bytes} 源=${hSrc}`);
  ok(!fs.existsSync(playOut('high10aac.mp4')), '更不许给它落一份缓存产物');
  const hFi = await get('/api/fileinfo?rel=' + q(REL('high10aac.mp4')) + '&audio=0');
  ok(hFi.json && hFi.json.videoBad === false, 'videoBad=false(编码在白名单里)', 'videoBad=' + (hFi.json && hFi.json.videoBad));
  ok(hFi.json && hFi.json.plan === 'direct', 'plan=direct', 'plan=' + (hFi.json && hFi.json.plan));
  ok(hFi.json && hFi.json.videoProfileBad === true,
    '但位深提示要给出(videoProfileBad=true, 老/弱浏览器可能解不了)', 'videoProfileBad=' + (hFi.json && hFi.json.videoProfileBad));
  // 带 AC-3 的那个:只许转音轨(tier=1),**不许**因为位深把视频也重编码
  await startPlay(REL('high10ac3.mp4'));
  const hb = await waitReady(REL('high10ac3.mp4'), 120000);
  ok(hb.ready === true && hb.tier === 1, '10-bit H.264 + AC-3:只转音轨(tier=1), 视频保持原样',
    `ready=${hb.ready} tier=${hb.tier}`);
  if (fs.existsSync(playOut('high10ac3.mp4'))) {
    const prof = probeOne(playOut('high10ac3.mp4'), 'v:0', 'stream=profile');
    const aCodec = probeOne(playOut('high10ac3.mp4'), 'a:0', 'stream=codec_name');
    ok(prof === 'High 10' && aCodec === 'aac', '产物是"原样 10-bit 视频 + AAC 音轨"',
      `${prof} / ${aCodec}`);
  } else ok(false, 'high10ac3.mp4 的产物存在');

  /* ============================ 12. 键碰撞: 同尺寸同 mtime 的两个不同文件 ============================ */
  console.log('\n12. 同尺寸同 mtime 的两个不同文件, 不许共用一份产物');
  const ca = statOf('collide-a.mkv'), cb = statOf('collide-b.mkv');
  ok(ca.size === cb.size && Math.round(ca.mtimeMs) === Math.round(cb.mtimeMs),
    '前提: 两份素材的字节数与 mtime 完全相同',
    `size ${ca.size}/${cb.size} mtime ${Math.round(ca.mtimeMs)}/${Math.round(cb.mtimeMs)}`);
  ok(playKey('collide-a.mkv') !== playKey('collide-b.mkv'),
    '两份的键必须不同(内容指纹参与)', playKey('collide-a.mkv').slice(0, 12) + ' vs ' + playKey('collide-b.mkv').slice(0, 12));
  await startPlay(REL('collide-a.mkv'));
  await startPlay(REL('collide-b.mkv'));
  const cReadyA = await waitReady(REL('collide-a.mkv'), 60000);
  const cReadyB = await waitReady(REL('collide-b.mkv'), 60000);
  ok(cReadyA.ready === true && cReadyB.ready === true, '两份都转得出来');
  ok(fs.existsSync(playOut('collide-a.mkv')) && fs.existsSync(playOut('collide-b.mkv')),
    '各自落在自己的产物路径上(不许共用一份)');
  if (fs.existsSync(playOut('collide-a.mkv')) && fs.existsSync(playOut('collide-b.mkv'))) {
    const ha = crypto.createHash('sha1').update(fs.readFileSync(playOut('collide-a.mkv'))).digest('hex');
    const hb = crypto.createHash('sha1').update(fs.readFileSync(playOut('collide-b.mkv'))).digest('hex');
    ok(ha !== hb, '两份产物内容不同(点 B 不会播出 A)', ha.slice(0, 12) + ' vs ' + hb.slice(0, 12));
  }

  /* ============================ 13. 时间语义: 看详情 ≠ 看过 ============================ */
  console.log('\n13. 缓存的时间语义: 只读详情不算"看过", 真发过产物才算');
  // ⚠ 第 8 组把 play 桶清空过 -> 这里先把产物重新转出来(顺便当一次"清完还能再转"的回归)
  await startPlay(REL('remux.mkv'));
  const re = await waitReady(REL('remux.mkv'), 60000);
  ok(re.ready === true, '前提: 清过缓存之后还能把产物重新转出来', head(JSON.stringify(re)));
  const prodPath = playOut('remux.mkv');
  if (ok(fs.existsSync(prodPath), '前提: remux.mkv 的产物还在')) {
    const oldSec = (Date.now() - 400 * 24 * 3600 * 1000) / 1000;
    fs.utimesSync(prodPath, oldSec, oldSec);
    await get('/api/fileinfo?rel=' + q(REL('remux.mkv')) + '&audio=0');
    await sleep(300);
    ok(fs.statSync(prodPath).mtimeMs < Date.now() - 300 * 24 * 3600 * 1000,
      '只读详情(/api/fileinfo)不许把产物标成"最近用过"(否则自动清理永远删不掉它)',
      String(new Date(fs.statSync(prodPath).mtimeMs)));
    fs.utimesSync(prodPath, oldSec, oldSec);
    await get('/api/play?rel=' + q(REL('remux.mkv')), { headers: { Range: 'bytes=0-99' } });
    await sleep(300);
    ok(fs.statSync(prodPath).mtimeMs > Date.now() - 60 * 1000,
      '真发过产物(/api/play)必须刷 mtime(LRU 清理靠它认出"正在看的这一份")',
      String(new Date(fs.statSync(prodPath).mtimeMs)));
  }

  /* ============================ 14. 清缓存收尾: 空分片 + 数字口径 ============================ */
  console.log('\n14. 清缓存: 空分片目录要回收, 数字口径要和确认框对得上');
  const jpgShard = path.join(CACHE, '.thumbcache', 'jpg', 'ab', 'cd');
  fs.mkdirSync(jpgShard, { recursive: true });
  fs.writeFileSync(path.join(jpgShard, `${'c'.repeat(40)}.jpg`), Buffer.alloc(1234, 5));
  fs.writeFileSync(path.join(jpgShard, `${'c'.repeat(40)}.jpg.meta`), '{"v":1,"engine":"sharp"}');
  fs.writeFileSync(path.join(jpgShard, `${'d'.repeat(40)}.jpg.11.22.tmp`), Buffer.alloc(66, 5));
  const clr2 = await postJson('/api/thumbcache', { action: 'clear', scope: 'image' });
  ok(clr2.status === 200 && clr2.json && clr2.json.removed === 1,
    '"清完 N 个"只数真缓存文件(与确认框的 imgFiles 同口径), 不把 .meta 算进去',
    JSON.stringify(clr2.json && { removed: clr2.json.removed, removedMeta: clr2.json.removedMeta, removedTmp: clr2.json.removedTmp }));
  ok(clr2.json && clr2.json.removedMeta === 1 && clr2.json.removedTmp === 1,
    '配对 .meta 与半成品分开报(删掉但不算进 removed)',
    JSON.stringify(clr2.json && { removedMeta: clr2.json.removedMeta, removedTmp: clr2.json.removedTmp }));
  ok(!fs.existsSync(path.join(CACHE, '.thumbcache', 'jpg', 'ab')),
    '空分片目录也要收掉(否则清完还留在磁盘上, 资源管理器打开依旧卡)',
    path.join(CACHE, '.thumbcache', 'jpg', 'ab'));

  /* ============================ 15. force=1: 客户端报"解不了" -> 真的重编码 ============================ */
  console.log('\n15. force=1(客户端驱动的重编码): 键分离 + 不许污染普通缓存 + 能取消');
  // native.mp4 是"服务端认为能直出"的片子 -- 正是 force 要处理的场景(HEVC 无硬解 / 10-bit 老浏览器)
  const fName = 'native.mp4';
  const fSrc = statOf(fName).size;
  const before = await get('/api/play?rel=' + q(REL(fName)));
  ok(before.bytes === fSrc, '前提: 不喊 force 时它照旧直出原文件', `bytes=${before.bytes}`);
  const normalKey = playKey(fName), forcedKey = playKeyForce(fName);
  const forcedOut = playPathOf(forcedKey);
  const f1 = await startPlay(REL(fName), 0, '&force=1');
  ok(f1.json && f1.json.native !== true, 'force=1 时不许再回 native:true(那会让前端原地打转)', head(f1.body));
  ok(f1.json && (f1.json.converting === true || f1.json.ready === true), 'force=1 会起一个重编码任务', head(f1.body));
  ok(f1.json && f1.json.lossy === true && f1.json.lossKind === 'video',
    'force 那一次在前端眼里必须是"视频有损(转码)"(要亮"用播放器打开"并写"转码")',
    head(JSON.stringify({ lossy: f1.json && f1.json.lossy, lossKind: f1.json && f1.json.lossKind })));
  let fReady = null;
  for (let i = 0; i < 120; i++) {
    const s = await get('/api/play/status?rel=' + q(REL(fName)) + '&audio=0&force=1');
    if (s.json && (s.json.ready || s.json.error)) { fReady = s.json; break; }
    await sleep(500);
  }
  ok(fReady && fReady.ready === true, '强制重编码最终 ready', head(JSON.stringify(fReady)));
  ok(fReady && fReady.tier === 2, '强制走第 3 档(视频重编码), 不再做 -c copy', 'tier=' + (fReady && fReady.tier));
  ok(fs.existsSync(forcedOut), '产物落在**独立**的强制键上(不复用普通键)', forcedOut);
  ok(!fs.existsSync(playPathOf(normalKey)),
    '普通键上不许出现产物:默认路径一个字节都不许白转(否则谁打开都白等一遍)');
  if (fs.existsSync(forcedOut)) {
    const codec = probeOne(forcedOut, 'v:0', 'stream=codec_name');
    const pix = probeOne(forcedOut, 'v:0', 'stream=pix_fmt');
    ok(codec === 'h264' && pix === 'yuv420p', '重编码产物是 8-bit H.264(没硬解的客户端也能放)',
      `${codec} / ${pix}`);
  }
  const nRaw = await get('/api/play?rel=' + q(REL(fName)));
  ok(nRaw.bytes === fSrc, '喊过 force 之后, 不带 force 的请求仍然直出原文件(互不干扰)', `bytes=${nRaw.bytes}`);
  const fServe = await get('/api/play?rel=' + q(REL(fName)) + '&force=1');
  ok(fs.existsSync(forcedOut) && fServe.bytes === fs.statSync(forcedOut).size,
    '带 force=1 的 /api/play 发的是重编码产物', `bytes=${fServe.bytes}`);
  // 强制任务也必须能被取消, 而且前端取消时**不一定**带 force(靠服务端两个键都找,见 findPlayJob)
  const fc = await startPlay(REL('slow2.mkv'), 0, '&force=1');
  ok(fc.json && fc.json.converting === true, 'slow2.mkv 起了强制重编码任务', head(fc.body));
  // ★ 跨键互通:不带 force 问同一个文件, 必须**如实回报那一次强制任务**, 而不是
  //   "以为没在转" -> 再起一个普通任务(同一部片白转两遍, 第 3 档就是几十分钟).
  const cross = await get('/api/play/status?rel=' + q(REL('slow2.mkv')) + '&audio=0');
  ok(cross.json && cross.json.converting === true,
    '不带 force 的状态查询也要看到那一次强制任务(不能装作没在转)', head(cross.body));
  ok(countLog(/开始后台转封装:slow2\.mkv/g) === 1,
    '而且不许因此再起第二个任务(跨键只看不启)', '实测 ' + countLog(/开始后台转封装:slow2\.mkv/g));
  await sleep(1200);
  const fcCancel = await post('/api/play/cancel?rel=' + q(REL('slow2.mkv')) + '&audio=0&from=page');
  ok(fcCancel.json && fcCancel.json.stopped === true,
    '取消请求**不带 force** 也要能停掉强制任务(两个键都找)', head(JSON.stringify(fcCancel.json)));
  await sleep(2500);
  ok(!fs.existsSync(playPathOf(playKeyForce('slow2.mkv'))),
    '强制任务被取消后不许留下产物', playPathOf(playKeyForce('slow2.mkv')));
  /* ============ 16. 取消记录: 只认 retry=1; 普通轮询与阻塞式播放都不许把它拉起来 ============ */
  console.log('\n16. 取消记录: 只认 retry=1(显式重开); 普通轮询 / 阻塞式播放都不许把它拉起来');
  // 16a: slow.mkv 在第 6 节被取消过 -- 改后取消记录**只被显式重试清掉**, 所以它这会儿还在.
  const n16a = countLog(/开始后台转封装:slow\.mkv/g);
  const r16a = await startPlay(REL('slow.mkv'));
  ok(r16a.json && r16a.json.cancelled !== true
    && (r16a.json.converting === true || r16a.json.ready === true),
    '取消记录上的显式重试(retry=1)立刻重开(不许再等 10 秒)',
    head(JSON.stringify(r16a.json)));
  ok(countLog(/开始后台转封装:slow\.mkv/g) > n16a,
    '而且日志里真的多了一次"开始后台转封装"(不是只把状态从 cancelled 改成 converting)',
    n16a + ' -> ' + countLog(/开始后台转封装:slow\.mkv/g));
  for (let i = 0; i < 120; i++) {                       // 等它转完, 别占着并发槽
    const s = await get('/api/play/status?rel=' + q(REL('slow.mkv')) + '&audio=0');
    if (s.json && (s.json.ready || s.json.error)) break;
    await sleep(500);
  }
  const p16a = await get('/api/play?rel=' + q(REL('slow.mkv')) + '&audio=0');
  ok(p16a.status === 200 && p16a.bytes > 100000,
    '转好之后同一条路照旧出流(守卫不许误伤正常播放)', '实测 ' + p16a.status + ', ' + p16a.bytes + ' 字节');

  // 16b: 另一条片: 取消之后**一次 retry 都不发**, 用普通轮询跨过 10 秒 -> 不许复活
  const n16b = countLog(/开始后台转封装:slow2\.mkv/g);
  const s16b = await startPlay(REL('slow2.mkv'));
  ok(s16b.json && s16b.json.converting === true, 'slow2.mkv 起来转(前提)', head(JSON.stringify(s16b.json)));
  await sleep(900);
  const c16b = await post('/api/play/cancel?rel=' + q(REL('slow2.mkv')) + '&audio=0&from=tray');
  ok(c16b.json && c16b.json.stopped === true, '取消打在正在跑的任务上', head(JSON.stringify(c16b.json)));
  await sleep(200);
  // 阻塞式那条路: 取消记录还在 + 没有显式重试 -> 必须被挡住, 不许偷偷转完并落缓存
  const p16 = await get('/api/play?rel=' + q(REL('slow2.mkv')) + '&audio=0');
  ok(p16.status === 410, '取消记录还在时, 阻塞式 /api/play 必须 410(不许偷偷转完并落缓存)',
    '实测 ' + p16.status + ' ' + head(p16.body, 80));
  const nMid = countLog(/开始后台转封装:slow2\.mkv/g);
  for (let i = 0; i < 5; i++) {
    await sleep(2500);
    const s = await get('/api/play/status?rel=' + q(REL('slow2.mkv')) + '&audio=0');
    ok(s.json && s.json.cancelled === true,
      '取消后第 ' + (i + 1) + ' 次**普通**查询仍然是 cancelled(不许按时间放行)', head(JSON.stringify(s.json)));
  }
  ok(countLog(/开始后台转封装:slow2\.mkv/g) === nMid,
    '跨过 10 秒(上面 5 次 × 2.5 秒)也不许复活: 日志里"开始后台转封装"不能再涨',
    nMid + ' -> ' + countLog(/开始后台转封装:slow2\.mkv/g));
  const p16b = await get('/api/play?rel=' + q(REL('slow2.mkv')) + '&audio=0');
  ok(p16b.status === 410, '取消 12 秒之后, 阻塞式那条路仍然 410', '实测 ' + p16b.status);
  // 只有**显式重试**能把它拉起来
  const r16b = await startPlay(REL('slow2.mkv'));
  ok(r16b.json && r16b.json.converting === true, '显式重试(retry=1)才把它重新拉起来', head(JSON.stringify(r16b.json)));
  for (let i = 0; i < 120; i++) {
    const s = await get('/api/play/status?rel=' + q(REL('slow2.mkv')) + '&audio=0');
    if (s.json && (s.json.ready || s.json.error)) break;
    await sleep(500);
  }
  const p16c = await get('/api/play?rel=' + q(REL('slow2.mkv')) + '&audio=0');
  ok(p16c.status === 200 && p16c.bytes > 100000,
    '显式重开并转好之后, 阻塞式那条路照旧出流', '实测 ' + p16c.status + ', ' + p16c.bytes + ' 字节');
} catch (e) {
  fail++;
  fails.push('异常: ' + e.message);
  console.log('  ✗ 异常: ' + e.message + '\n' + head(srv.out, 600));
} finally {
  srv.stop();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\ntranscodecheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
if (fails.length) console.log('失败项:\n  - ' + fails.join('\n  - '));
process.exit(fail ? 1 : 0);
