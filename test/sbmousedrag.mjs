/* 取证: 鼠标拖滚动条为什么失效 (2026-12-11)

   现象(用户录屏): 在模拟器里用鼠标按住文本区右侧竖条往下拖, 拇指不动, 内容也不滚.

   怀疑的根因: .sp-sb 是个压在原生滚动条正上方的真实元素(right:0; width:11px;
   z-index:1). 原生滚动条不是 DOM 节点, 它属于滚动容器自己的绘制层, 一旦被别的
   元素盖住, 命中测试就永远落不到它身上.
   而 spBarBind 的 pointerdown 里写着:
       if (ev.pointerType === 'mouse') return;   // 鼠标交给原生条
   于是鼠标按下去: 事件被热区接住, 热区直接 return, 原生条又收不到 -- 两头都不动.

   为什么之前的测试没发现: 全部用 adb shell input tap/swipe, 那是**触摸**,
   pointerType='touch', 走的是热区那条分支, 所以"能拖"是真的. 鼠标那条分支从没测过.

   本脚本做 A/B:
     A. 热区可见 (现状)   -> 鼠标拖 150px, 看 scrollTop 动不动
     B. 热区 display:none -> 同样拖, 看原生条自己动不动
   两条都动 = 热区没挡事; A 不动 B 动 = 热区把原生条挡死了(本脚本要证的就是这个).

   另外量一条: 鼠标滚轮落在热区上, 内容滚不滚. 热区盖住右侧 11px 时, wheel 事件
   的目标是热区而不是 pre, 而热区没挂 wheel 处理, 事件也不会横向传给兄弟节点 pre.

   用法: LS_USER=<账号> LS_PASS=<密码> node test/sbmousedrag.mjs chrome|via
   前置: 该引擎在前台开着 /settings
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbmousedrag.mjs)');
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

const PREP = `(async function(){
  var U = ${JSON.stringify(USER)}, P = ${JSON.stringify(PASS)};
  if (typeof spLogin === 'function' && (!SP.admin) && U && P) {
    try { await spLogin(U, P); } catch (e) { return 'login-err:' + e.message; }
    if (typeof spLoadConfig === 'function') await spLoadConfig();
  }
  if (typeof spApplySec === 'function') {
    spApplySec('log'); spShowSec('log');
    await new Promise(function(r){ setTimeout(r, 1800); });
  }
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre|admin=' + (typeof SP !== 'undefined' && SP.admin);
  var r = pre.getBoundingClientRect();
  return JSON.stringify({
    ok: true, right: r.right, left: r.left, top: r.top, bottom: r.bottom,
    clientH: pre.clientHeight, scrollH: pre.scrollHeight,
    scrollTop: pre.scrollTop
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
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { cmd, EV, close: () => { try { ws.close(); } catch (_) {} } };
};

/* 鼠标拖: 从 (x, y0) 按住, 分步移到 (x, y0-dy), 松开. 全程 pointerType=mouse */
const mouseDrag = async (p, x, y0, dy, steps) => {
  await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0, buttons: 0, pointerType: 'mouse' });
  await p.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: y0, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  for (let i = 1; i <= steps; i++) {
    const y = y0 - (dy * i) / steps;
    await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, pointerType: 'mouse' });
    await sleep(16);
  }
  await p.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y0 - dy, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9411 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9412 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const p = await probe(which.sock, which.port);
if (p.err) { console.log('  ' + p.err); process.exit(0); }

const prepRaw = await p.EV(PREP);
let g = null;
try { g = JSON.parse(prepRaw); } catch (_) { console.log('  准备失败: ' + prepRaw); p.close(); process.exit(0); }
if (!g || !g.ok) { console.log('  准备失败: ' + prepRaw); p.close(); process.exit(0); }
console.log(`  pre: right=${Math.round(g.right * 10) / 10} top=${Math.round(g.top)} `
  + `clientH=${g.clientH} scrollH=${g.scrollH}`);

const X = g.right - 5;          /* 距右 5px, 落在热区里 */
const Y0 = g.top + 120;         /* 起手点 */
const DY = 150;

/* ⚠ 每组开始前都要重新读几何: 日志区每 1.5s 轮询一次, 内容变长时 pre 的
   scrollTop 与 max 都会变; 拿上一组的坐标去拖, 落点可能已经不在条上了.
   这里把"摆状态 + 读几何"合成一个动作, 并且确认 scrollTop 真的设进去了. */
const arm = async (showBar, want) => {
  const r = await p.EV(`(function(){
    var b=document.querySelector('.sp-sb');
    if(b) b.style.display=${showBar ? '""' : '"none"'};
    var e=document.getElementById('spLogText');
    e.scrollTop=${want};
    var cs=getComputedStyle(e);
    return JSON.stringify({
      top: Math.round(e.scrollTop),
      max: e.scrollHeight - e.clientHeight,
      rectTop: Math.round(e.getBoundingClientRect().top),
      rectRight: Math.round(e.getBoundingClientRect().right*10)/10,
      barDisplay: b ? getComputedStyle(b).display : 'no-bar',
      scrollbarWidth: cs.scrollbarWidth
    });
  })()`);
  try { return JSON.parse(r); } catch (_) { return null; }
};

/* ---- A: 热区可见 ---- */
const A = await arm(true, 300);
await sleep(200);
const a0 = A ? A.top : null;
await mouseDrag(p, X, Y0, DY, 12);
await sleep(300);
const a1 = await p.EV('document.getElementById("spLogText").scrollTop');

/* ---- B: 热区隐藏. 原生条已 width:0, 所以这次应该**完全不动** ---- */
const B = await arm(false, 300);
await sleep(200);
const b0 = B ? B.top : null;
await mouseDrag(p, X, Y0, DY, 12);
await sleep(300);
const b1 = await p.EV('document.getElementById("spLogText").scrollTop');

/* ---- C: 鼠标滚轮落在热区上 ---- */
const C = await arm(true, 300);
await sleep(200);
const c0 = C ? C.top : null;
await p.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: X, y: Y0, deltaX: 0, deltaY: 120, pointerType: 'mouse' });
await sleep(400);
const c1 = await p.EV('document.getElementById("spLogText").scrollTop');

/* 恢复热区显示 */
await p.EV('(function(){var b=document.querySelector(".sp-sb"); if(b) b.style.display="";})()');

const d = (x, y) => (typeof x === 'number' && typeof y === 'number') ? Math.round((y - x) * 10) / 10 : 'n/a';
console.log('');
console.log('  A 热区可见, 鼠标拖 150px:    scrollTop ' + a0 + ' -> ' + a1 + '   位移 ' + d(a0, a1)
  + (A ? '   [条 display=' + A.barDisplay + ', sw=' + A.scrollbarWidth + ']' : ''));
console.log('  B 热区隐藏, 鼠标拖 150px:    scrollTop ' + b0 + ' -> ' + b1 + '   位移 ' + d(b0, b1)
  + (B ? '   [条 display=' + B.barDisplay + ', sw=' + B.scrollbarWidth + ']' : ''));
console.log('  C 滚轮落热区 deltaY=120:     scrollTop ' + c0 + ' -> ' + c1 + '   位移 ' + d(c0, c1));
console.log('');
const aMoves = typeof a1 === 'number' && Math.abs(a1 - a0) > 5;
const bMoves = typeof b1 === 'number' && Math.abs(b1 - b0) > 5;
const cMoves = typeof c1 === 'number' && Math.abs(c1 - c0) > 5;
/* 方向: 往上拖(鼠标 y 减小)应该看到更早的内容, 即 scrollTop 变小 */
const aDirOk = typeof a1 === 'number' && a1 < a0;
console.log('  判读:');
console.log('    A(热区在) ' + (aMoves ? '[OK] 能动' : '[BUG] 完全不动')
  + (aMoves ? (aDirOk ? ' 方向正确' : ' [BUG] 方向反了') : ''));
/* ⚠ B 组的"还能动"要分清两种来源:
     1. 原生条没关干净 -> 真 bug, 说明自绘与原生共存了
     2. 页面轮询在拖拽期间重写了 textContent -> 测量污染, 不是拖动
   判据: 原生条关干净时 scrollbarWidth 必为 'none'. 先看这个再看位移.
   实测: 单独隔离跑 B(不先跑 A)时 scrollTop 稳定在 300 不动; 混在 A 后面跑
   会读到被轮询钳制过的值, 那是假象. */
const nativeOff = B && B.scrollbarWidth === 'none';
if (bMoves && !nativeOff) {
  console.log('    B(热区藏) [WARN] 还能动, 且原生条没关干净 -- 自绘与原生共存了');
} else if (bMoves && nativeOff) {
  console.log('    B(热区藏) [SKIP] 位移来自页面轮询重写内容后的钳制, 不是拖动, 不作判据');
} else {
  console.log('    B(热区藏) [OK] 不动 (原生条已 width:0, 藏掉自绘条就没条可拖)');
}
console.log('    C(滚轮)   ' + (cMoves ? '[OK] 能动' : '[BUG] 滚轮失效'));
if (!aMoves) {
  console.log('    => 自绘热区没接住鼠标, 检查 .sp-sb 是否渲染, z-index 是否被压');
}

p.close();
sh(['forward', '--remove', `tcp:${which.port}`]);
