/* 验证: 拖动滚动条时不改 [跟随] 开关 (2026-12-12)

   设计意图: 用户拖条只是想看看别的位置, 不该顺手把他的 [跟随] 设置改掉 --
   那要手动重开, 比"被拽回底部"更烦.

   "不关跟随"能成立的前提是 spStreamPull 里那条 atEnd 判定:
       if (st.follow && atEndBefore) pre.scrollTop = pre.scrollHeight;
   只判 follow 的话, 拖到某处后 1.5s 就被拽回底部; 加上 atEnd 之后,
   只要用户不在底部就不跟, 于是"开着跟随拖条"也能停在原处.

   本脚本验三件事:
     A 拖条前后 SP.log.follow 不变 (开关没被篡改)
     B 拖条后停在拖到的位置, 等两轮轮询仍然不动 (没被拽回底部)
     C 手动把跟随关掉再拖, 开关仍不变

   用法: LS_USER=<账号> LS_PASS=<密码> node test/sbdragfollow.mjs chrome|via
   前置: 该引擎在前台开着 /settings, 已过两道墙
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdragfollow.mjs)');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';

const ADB = 'adb';
const DEV = 'emulator-5554';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (args) => {
  try { return execFileSync(ADB, ['-s', DEV, ...args], { encoding: 'utf8', timeout: 30000 }).trim(); }
  catch (e) { return ''; }
};

const USER = process.env.LS_USER || '';
const PASS = process.env.LS_PASS || '';
const BASE = process.env.P1_BASE || 'http://192.168.0.150:8787';

const PREP = `(async function(){
  var U = ${JSON.stringify(USER)}, P = ${JSON.stringify(PASS)};
  if (typeof spLogin === 'function' && (!SP.admin) && U && P) {
    try { await spLogin(U, P); } catch (e) { return 'login-err:' + e.message; }
    if (typeof spLoadConfig === 'function') await spLoadConfig();
  }
  if (typeof spApplySec === 'function') {
    spApplySec('log'); spShowSec('log');
    await new Promise(function(r){ setTimeout(r, 2400); });
  }
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre|admin=' + (typeof SP !== 'undefined' && SP.admin);
  var bar = pre.parentNode.querySelector(':scope > .sp-sb');
  if (!bar) return 'no-bar';
  var pr = pre.getBoundingClientRect(), br = bar.getBoundingClientRect();
  return JSON.stringify({
    ok: true, right: pr.right, top: pr.top,
    barRight: br.right, barTop: br.top,
    max: pre.scrollHeight - pre.clientHeight,
    follow: SP.log.follow
  });
})()`;

/* 摆状态: 设定跟随开关 + 滚到中间. 返回摆好之后的状态. */
const arm = (follow) => `(async function(){
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre';
  if (typeof spFollowSet === 'function') spFollowSet('lg', ${follow ? 'true' : 'false'});
  await new Promise(function(r){ setTimeout(r, 150); });
  var max = pre.scrollHeight - pre.clientHeight;
  pre.scrollTop = Math.floor(max / 2);
  await new Promise(function(r){ setTimeout(r, 150); });
  return JSON.stringify({
    follow: SP.log.follow,
    top: Math.round(pre.scrollTop),
    max: max,
    atEnd: pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4
  });
})()`;

const snap = `(function(){
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre';
  return JSON.stringify({
    follow: SP.log.follow,
    top: Math.round(pre.scrollTop),
    max: pre.scrollHeight - pre.clientHeight,
    atEnd: pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4,
    /* 按钮的 aria-checked 也读一下: 它和 SP.log.follow 是同一个状态的两种表现,
       两边不一致说明同步漏了 */
    btn: (function(){ var b=document.querySelector('[data-a="lg-follow"]'); return b?b.getAttribute('aria-checked'):null; })()
  });
})()`;

const probe = async (socketName, port) => {
  sh(['forward', '--remove', `tcp:${port}`]);
  sh(['forward', `tcp:${port}`, `localabstract:${socketName}`]);
  await sleep(1200);
  let targets = null;
  for (let i = 0; i < 10 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) return { err: 'devtools 连不上' };
  const page = targets.find((t) => t.type === 'page' && /8787/.test(t.url));
  if (!page) return { err: '没有 8787 页面', urls: targets.map((t) => t.url) };
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  const opened = await new Promise((res) => {
    ws.addEventListener('open', () => res(true));
    ws.addEventListener('error', () => res(false));
    setTimeout(() => res(false), 6000);
  });
  if (!opened) { try { ws.close(); } catch (_) {} return { err: 'WebSocket 打不开' }; }
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 20000);
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.timeout) return 'TIMEOUT';
    if (r.result && r.result.exceptionDetails) {
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { cmd, EV, close: () => { try { ws.close(); } catch (_) {} } };
};

/* 用真实指针拖条: 从条的中间按住, 往上拖一段 */
const dragBar = async (p, x, y0, dy, steps) => {
  await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0, buttons: 0, pointerType: 'mouse' });
  await p.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: y0, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  for (let i = 1; i <= steps; i++) {
    const y = y0 - (dy * i) / steps;
    await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, pointerType: 'mouse' });
    await sleep(16);
  }
  await p.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y0 - dy, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
};

/* 从宿主机打几个请求, 让日志真的长出新行.
   页面里 fetch 不行: spFetch 有缓存, 命中时服务端收不到请求. */
const pokeHost = async () => {
  for (let i = 0; i < 5; i++) {
    try { await fetch(BASE + '/api/config', { cache: 'no-store' }); } catch (_) {}
    await sleep(80);
  }
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9481 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9482 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const p = await probe(which.sock, which.port);
if (p.err) { console.log('  ' + p.err); process.exit(0); }

const prepRaw = await p.EV(PREP);
let g = null;
try { g = JSON.parse(prepRaw); } catch (_) { console.log('  准备失败: ' + prepRaw); p.close(); process.exit(0); }
if (!g || !g.ok) { console.log('  准备失败: ' + prepRaw); p.close(); process.exit(0); }
console.log(`  pre: right=${Math.round(g.right)} top=${Math.round(g.top)} max=${g.max} 跟随初值=${g.follow}`);

/* 拖条时的落点: 条的中心偏下一点, 避开拇指边界 */
const X = Math.round(g.barRight) - 12;
const Y0 = Math.round(g.barTop) + 120;
const DY = 60;

let bad = 0;

/* ---- A: 跟随开着拖条 ---- */
console.log('\n  A 跟随开着, 拖条 60px');
let a0 = null;
try { a0 = JSON.parse(await p.EV(arm(true))); } catch (_) {}
if (!a0) { console.log('    摆状态失败'); bad++; }
else {
  console.log(`    拖前: follow=${a0.follow} top=${a0.top} max=${a0.max} 按钮=${'(见下)'}`);
  await dragBar(p, X, Y0, DY, 10);
  await sleep(300);
  let a1 = null;
  try { a1 = JSON.parse(await p.EV(snap)); } catch (_) {}
  if (!a1) { console.log('    读数失败'); bad++; }
  else {
    const followKept = a1.follow === a0.follow;
    const moved = Math.abs(a1.top - a0.top) > 20;
    console.log(`    拖后: follow=${a1.follow} top=${a1.top} 按钮=${a1.btn}`);
    console.log(`    开关未被改: ${followKept ? '[OK]' : '[FAIL]'}   条确实动了: ${moved ? '[OK]' : '[FAIL]'}`);
    if (!followKept) bad++;
    if (!moved) bad++;

    /* 等两轮轮询(1.5s x2), 确认没被拽回底部 */
    await pokeHost();
    await sleep(4000);
    let a2 = null;
    try { a2 = JSON.parse(await p.EV(snap)); } catch (_) {}
    if (!a2) { console.log('    二次读数失败'); bad++; }
    else {
      const stayed = Math.abs(a2.top - a1.top) < 20;
      console.log(`    两轮轮询后: top=${a2.top} atEnd=${a2.atEnd} follow=${a2.follow}`);
      console.log(`    位置未被拽走: ${stayed ? '[OK]' : '[FAIL]'}`);
      if (!stayed) bad++;
    }
  }
}

/* ---- B: 跟随关着拖条 ---- */
console.log('\n  B 跟随关着, 拖条 60px');
let b0 = null;
try { b0 = JSON.parse(await p.EV(arm(false))); } catch (_) {}
if (!b0) { console.log('    摆状态失败'); bad++; }
else {
  console.log(`    拖前: follow=${b0.follow} top=${b0.top}`);
  await dragBar(p, X, Y0, DY, 10);
  await sleep(300);
  let b1 = null;
  try { b1 = JSON.parse(await p.EV(snap)); } catch (_) {}
  if (!b1) { console.log('    读数失败'); bad++; }
  else {
    const followKept = b1.follow === false;
    console.log(`    拖后: follow=${b1.follow} top=${b1.top} 按钮=${b1.btn}`);
    console.log(`    开关仍为关: ${followKept ? '[OK]' : '[FAIL]'}`);
    if (!followKept) bad++;
  }
}

console.log(`\n  合计失败: ${bad}`);
if (!bad) console.log('  结论: 拖动全程不碰 [跟随] 开关, 且开着跟随也不会被拽回底部.');
p.close();
sh(['forward', '--remove', `tcp:${which.port}`]);
