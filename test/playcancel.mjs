/* 一次性验证: "取消转封装"这个动作不许把转封装**开起来**.

   背景(2026-10-16 用户报的): 打开任何一部浏览器本来就能直出的 mp4, 关掉 / 切下一张, 缓存桶里就
   多出一整份该片的 MP4 副本. 三个缓存文件反查下来源文件全是 native=true, 而服务端日志里那行
   `开始后台转封装` 正好打印在 `POST /api/play/cancel` 这条请求里 -- 也就是**取消请求自己起了任务**.
   根因: /api/play/cancel 的返回里直接展开了 playStatus(), 而 playStatus 在"没有在跑的任务,也没有
   缓存命中"时会顺手开一个后台转封装(它本来是给 /api/play/status 用的, 那条才是"我要看"的意思).

   要钉住的不变量:
     ① cancel 只做减法: 不许起任务,不许落缓存 -- 对 native 视频(用户报的那条路)与从没打开过的
        非原生视频(同一类 bug 的另一半)都要成立;
     ② 别把正常转封装修死: 走 /api/play/status 时, 需要转的容器必须照旧转出来并落进 play 桶;
     ③ (2026-10-21 加) 这条接口的参数**只认 query**: 塞进 JSON body 会被当成 rel='' -> 404.
        设置页 -> 任务 -> [取消] 以前正是塞 body 发的, 那颗按钮点下去一直是 404(没人发现,
        因为它旁边只有一句 toast), 顺手把"取消原因"的文案口径也钉住(from=sp -> 你/设置页/转码).

   流程: 临时端口 + 临时数据/缓存目录拉起 server.js 的一个实例, 先用 ffmpeg 现造三个**真**文件
   (native.mp4 = H.264+AAC, 容器浏览器能直出; remux.mkv = 同编码但容器要转;
    long.mkv = 8 秒 720p, 专门用来留出"任务在跑"的窗口按取消), 再按上面三条断言.
   全程不碰正在跑的 8787 服务, 不写 logs/, 不碰用户真实缓存目录.
   用法: node test/playcancel.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/playcancel.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PLAYCANCEL_PORT || 8797);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-playcancel-'));
const MEDIA = path.join(tmp, 'media');
const CACHE = path.join(tmp, 'cache');
const PLAY_DIR = path.join(CACHE, '.thumbcache', 'play');
fs.mkdirSync(MEDIA, { recursive: true });
// BROWSE_ROOT 是"共享文件夹"的路径, 它的**目录名**会成为列表里的那一级根(见 server.js 的 DEFAULT_ROOT):
// 所以 media/native.mp4 才是真正要请求的 rel, 不能拿文件名当 rel(会 404).
const ROOTNAME = path.basename(MEDIA);
const REL = (name) => ROOTNAME + '/' + name;

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------- 造三个真视频(编码一样, 只差容器/时长) -------------------------------
   native.mp4: mp4 容器 + avc1 + mp4a -> rawPlayable 为真, 前端直接 <video src=/file>, 不走 ffmpeg.
   remux.mkv : 同样两路编码, 但 mkv 容器浏览器不认 -> 必须转封装(第 1 档 -c copy).
   long.mkv  : 8 秒 720p, 转封装本身也是一瞬间, 所以 ③ 用 force=1 走重编码, 才有"任务在跑"的窗口.
   必须是真文件: native 那一档要服务端**读 box** 判出来, 假文件会被判成"读不出来 -> 当它能播",
   断言就变成空跑. */
const CLIPS = [
  { name: 'native.mp4', dur: 1, size: '64x64', rate: 5 },
  { name: 'remux.mkv', dur: 1, size: '64x64', rate: 5 },
  { name: 'long.mkv', dur: 8, size: '1280x720', rate: 25 },
];
function makeVideos() {
  for (const c of CLIPS) {
    const r = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=' + c.dur + ':size=' + c.size + ':rate=' + c.rate,
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=' + c.dur,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
      path.join(MEDIA, c.name),
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (r.error) return '找不到 ffmpeg: ' + r.error.message;
    if (r.status !== 0) return 'ffmpeg 生成 ' + c.name + ' 失败: ' + String(r.stderr || '').slice(0, 300);
  }
  return '';
}

/** play 桶里这个源文件**应该**落在哪个路径(键 = 与 server.js 的 playTarget 同一套口径).
 *  v5 起键里还有"内容指纹"(首尾各 64KB 的 sha1 前 16 位,见 server.js 的 playFingerprint),
 *  所以这里也要一起算,不然断言会盯错路径. */
function playOut(name) {
  const p = path.join(MEDIA, name);
  const st = fs.statSync(p);
  const n = Math.min(65536, st.size);
  const fd = fs.openSync(p, 'r');
  let fp;
  try {
    const head = Buffer.alloc(n); fs.readSync(fd, head, 0, n, 0);
    const tail = Buffer.alloc(n); fs.readSync(fd, tail, 0, n, Math.max(0, st.size - n));
    fp = crypto.createHash('sha1').update(head).update(tail).digest('hex').slice(0, 16);
  } finally { fs.closeSync(fd); }
  const key = crypto.createHash('sha1')
    .update(`play|${st.size}|${Math.round(st.mtimeMs)}|a0|v5|${fp}`).digest('hex');
  return path.join(PLAY_DIR, key.slice(0, 2), `${key}.mp4`);
}

function req(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const headers = Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, body === undefined ? {} : { 'Content-Type': 'application/json' });
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(s); } catch (_) { /* 非 JSON 就当没有 */ }
        resolve({ status: res.statusCode, json, body: s });
      });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(JSON.stringify(body));
    r.end();
  });
}
const get = (p) => req('GET', p);
const post = (p) => req('POST', p);
const postJson = (p, obj) => req('POST', p, obj);
const q = (rel) => encodeURIComponent(rel);

const genErr = makeVideos();
if (genErr) {
  console.log('  ✗ 前置失败: ' + genErr);
  console.log('\nplaycancel: 通过 0 条, 失败 1 条');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env,
    PORT: String(PORT),
    // 数据/缓存/根目录全指到临时目录:不碰用户真实 folders.json,缩略图缓存,转封装缓存
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: CACHE,
    BROWSE_ROOT: MEDIA,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });
const stop = () => { try { child.kill(); } catch {} };
const startedLine = (name) => serverOut.includes('开始后台转封装:' + name);

try {
  // 等服务起来(最多 15s)
  let up = false;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try { await get('/api/list?dir='); up = true; break; } catch {}
  }
  if (!up) throw new Error('服务没起来(15s). 输出:\n' + serverOut);

  // 前提:服务端自己得把这个 mp4 判成"能直出",否则这条用例量的不是用户报的那条路
  const list = await get('/api/list?dir=' + q(ROOTNAME));
  const ent = (list.json && list.json.entries || []).find((e) => e.name === 'native.mp4');
  ok(Boolean(ent) && !Object.prototype.hasOwnProperty.call(ent, 'native'),
    '前提: 列表条目不带 native 字段(T-20261224-03)', JSON.stringify(ent || list.body.slice(0, 200)));
  const natPlan = await get('/api/play/plan?rel=' + q(REL('native.mp4')) + '&audio=0');
  ok(natPlan.status === 200 && natPlan.json && natPlan.json.native === true,
    '前提: native.mp4 打开时 plan 判成"浏览器能直出"(native=true)',
    JSON.stringify({ status: natPlan.status, native: natPlan.json && natPlan.json.native }));
  ok(!startedLine('native.mp4') && !startedLine('remux.mkv'), '前提: 列目录本身不起任何转封装');

  console.log('\n① native(浏览器能播)的视频发一次 cancel -- 这是用户报的那条路');
  const r1 = await post('/api/play/cancel?rel=' + q(REL('native.mp4')) + '&from=nav');
  ok(r1.status === 200, 'cancel 返回 200', '实测 ' + r1.status);
  ok(r1.status === 200 && r1.json && r1.json.converting !== true,
    'cancel 的返回不许说"正在转"(converting)', JSON.stringify(r1.json));
  await sleep(1500);
  ok(!fs.existsSync(playOut('native.mp4')), 'play 桶里不许出现这部 native 视频的副本',
    playOut('native.mp4'));
  ok(!startedLine('native.mp4'), '服务端日志里不许出现"开始后台转封装:native.mp4"');

  console.log('\n② 从没打开过的非原生视频发一次 cancel -- 同一类 bug 的另一半');
  const r2 = await post('/api/play/cancel?rel=' + q(REL('remux.mkv')) + '&from=nav');
  ok(r2.status === 200 && r2.json && r2.json.converting !== true,
    'cancel 的返回同样不许说"正在转"', JSON.stringify(r2.json));
  await sleep(1500);
  ok(!fs.existsSync(playOut('remux.mkv')), 'play 桶里不许出现这份副本');
  ok(!startedLine('remux.mkv'), '服务端日志里不许出现"开始后台转封装:remux.mkv"');

  console.log('\n③ 正常路径不许被修死: POST /api/play/start 时 .mkv 必须照旧转出来');
  await post('/api/play/start?rel=' + q(REL('remux.mkv')) + '&audio=0&retry=1');
  let ready = false;
  for (let i = 0; i < 40; i++) {
    const s = await get('/api/play/status?rel=' + q(REL('remux.mkv')) + '&audio=0');
    if (s.json && s.json.ready) { ready = true; break; }
    if (s.json && s.json.error) { console.log('    (服务端报错: ' + s.json.error + ')'); break; }
    await sleep(500);
  }
  ok(ready, '/api/play/status 必须照旧把它转出来(ready)');
  ok(fs.existsSync(playOut('remux.mkv')), '产物必须落在 play 桶里');
  ok(startedLine('remux.mkv'), '日志里必须有"开始后台转封装:remux.mkv"(证明②不是把功能修没了)');

  /* ④ 设置页那颗 [取消] 的参数形态 + 取消原因文案(2026-10-21)
     起因: 15 个设置窗口搬进网页时, 前端把 rel/audio 塞进了 JSON body, 而这条接口一直只读
     query -- rel 读成 '' -> resolvePath('') 回 null -> 404 "这个文件不在列表里,或路径越界".
     断言就三条: 塞 body 必须 404(契约是真的) / 放 query 必须 200 且真停住 / 取消原因写清来源. */
  console.log('\n④ 设置页 [取消] 的参数形态(query 认 / body 不认) + 取消原因文案');
  const bad = await postJson('/api/play/cancel', { rel: REL('long.mkv'), audio: 0 });
  ok(bad.status === 404, '参数塞 JSON body 必须 404(证明"只认 query", 以前设置页就是这么发的)',
    '实测 ' + bad.status + ' ' + bad.body.slice(0, 90));

  // force=1 走重编码, 8 秒 720p 才留得出"任务在跑"的窗口; 转封装是一瞬间, 按不到取消
  await post('/api/play/start?rel=' + q(REL('long.mkv')) + '&audio=0&force=1&retry=1');
  let running = false;
  for (let i = 0; i < 40; i++) {
    const s = await get('/api/play/status?rel=' + q(REL('long.mkv')) + '&audio=0&force=1');
    if (s.json && s.json.converting) { running = true; break; }
    if (s.json && s.json.error) break;
    await sleep(100);
  }
  ok(running, '前提: long.mkv 的强制任务真的在跑(否则下面按不到取消)');
  const good = await post('/api/play/cancel?rel=' + q(REL('long.mkv')) + '&audio=0&force=1&from=sp');
  ok(good.status === 200, '参数放 query 才认(设置页改后的形态)', '实测 ' + good.status + ' ' + good.body.slice(0, 90));
  ok(good.status === 200 && good.json && good.json.stopped === true,
    '要从"在跑"变成"真停住"(stopped)', JSON.stringify(good.json));
  const st2 = await get('/api/play/status?rel=' + q(REL('long.mkv')) + '&audio=0&force=1');
  ok(st2.json && st2.json.cancelled === true, '取消记录要留得住(别被下一次查询放行)',
    JSON.stringify(st2.json));
  ok(st2.json && st2.json.cancelledFrom === 'sp',
    'cancelledFrom 记成 sp(排查"任务怎么突然没了"全靠它)', JSON.stringify({ from: st2.json && st2.json.cancelledFrom }));
  ok(st2.json && /你在设置页取消了这次的转码/.test(String(st2.json.error || '')),
    '取消原因: 说清是谁取消的 + 说准转码(不是"转封装")', JSON.stringify({ err: st2.json && st2.json.error }));
} catch (e) {
  fail++;
  console.log('  ✗ 异常: ' + e.message);
} finally {
  stop();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\nplaycancel: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
