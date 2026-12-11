/* 取证: 右边缘热区 vs Android 手势返回区 (2026-12-11)

   已确认(test/sbbandhit3.mjs): 压在原生滚动条上的覆盖层能收到真实 pointerdown,
   距右 1~11px 全 3/3. 所以 S0/S1 在事件层都成立.

   现在真正决定宽度的是另一个东西: Android 10+ 手势导航的**右边缘返回区**.
   本机 density=560 -> 1dp = 1 CSS px, 系统边缘区约 20dp = 20 CSS px.
   若热区落在这个区间里, 纵向拖动可能被系统抢成"返回", 直接把页面导航走.

   要测的:
   A. 11px 热区: 距右 3px 起手纵拖 -> scrollTop 变了吗? 页面导航了吗?
   B. 24px 热区: 距右 3 / 12 / 20px 起手纵拖 -> 同上
   C. 距右 3px 起手**横**拖(向右出屏) -> 会不会触发返回

   用法: node test/sbbanddrag.mjs
   前置: emulator-5554 已 boot; Chrome 前台开着 http://127.0.0.1:8787/
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbanddrag.mjs)');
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
const tap = (x, y) => sh(['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
const swipe = (x1, y1, x2, y2, ms) =>
  sh(['shell', 'input', 'swipe', String(Math.round(x1)), Math.round(y1),
    String(Math.round(x2)), String(Math.round(y2)), String(ms)]);

/* 注入: pre + 宽 24px 的覆盖层(盖住 1..24px), 覆盖层自己实现 pointer capture 拖动.
   这样测的是**最终形态**: 拖动由覆盖层接管, 而不是原生滚动条. */
const INJECT = `(function(){
  var old = document.getElementById('__d4');
  if (old) old.remove();
  var host = document.createElement('div');
  host.id = '__d4';
  host.style.cssText = 'position:fixed;left:24px;top:120px;width:300px;height:360px;'
    + 'z-index:99999;background:#101418';
  var e = document.createElement('pre');
  e.id = '__pre4';
  e.style.cssText = 'position:absolute;inset:0;border:0;border-radius:0;padding:8px;margin:0;'
    + 'overflow:auto;white-space:pre-wrap;word-break:break-all;background:transparent;'
    + 'color:#c9d4e2;font:11.5px/1.5 monospace;scrollbar-width:auto';
  e.textContent = new Array(200).join('0123456789 abcdefghij\\n');
  host.appendChild(e);

  var band = document.createElement('div');
  band.id = '__band4';
  band.style.cssText = 'position:absolute;right:0;top:0;bottom:0;width:24px;'
    + 'background:rgba(255,0,0,.18);touch-action:none;z-index:2';
  host.appendChild(band);

  document.body.appendChild(host);

  window.__log4 = [];
  /* 标定点落在 pre 正文上(热区只盖右侧 24px), 所以 pre 也要记一笔, 否则标定读不到回执 */
  e.addEventListener('pointerdown', function(ev){
    window.__log4.push({ on:'pre', cx:Math.round(ev.clientX*10)/10, cy:Math.round(ev.clientY*10)/10 });
  }, true);
  var cap = 0, y0 = 0, t0 = 0;
  band.addEventListener('pointerdown', function(ev){
    ev.preventDefault();
    cap = ev.pointerId; y0 = ev.clientY; t0 = e.scrollTop;
    try { band.setPointerCapture(cap); } catch (_) {}
    window.__log4.push({ on:'down', cx:Math.round(ev.clientX*10)/10, cy:Math.round(ev.clientY*10)/10 });
  });
  band.addEventListener('pointermove', function(ev){
    if (ev.pointerId !== cap) return;
    e.scrollTop = Math.max(0, t0 + (y0 - ev.clientY));
    window.__log4.push({ on:'move', d:Math.round((y0 - ev.clientY)*10)/10 });
  });
  var end = function(ev){
    if (ev.pointerId !== cap) return;
    try { band.releasePointerCapture(cap); } catch (_) {}
    window.__log4.push({ on:'up', top:e.scrollTop });
    cap = 0;
  };
  band.addEventListener('pointerup', end);
  band.addEventListener('pointercancel', function(ev){
    window.__log4.push({ on:'cancel' });
    end(ev);
  });

  var r = e.getBoundingClientRect();
  window.__href4 = location.href;
  return JSON.stringify({
    right:r.right, top:r.top, sbW: Math.round((r.width - e.clientWidth)*10)/10,
    dpr: window.devicePixelRatio, href: location.href
  });
})()`;

const probe = async (socketName, port) => {
  sh(['forward', '--remove', `tcp:${port}`]);
  sh(['forward', `tcp:${port}`, `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) return null;
  const page = targets.find((t) => t.type === 'page' && /8787/.test(t.url))
    || targets.find((t) => t.type === 'page');
  if (!page) return null;

  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  }).catch(() => {});
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  let geo = null;
  try { geo = JSON.parse(await EV(INJECT)); } catch (_) {}
  if (!geo) { try { ws.close(); } catch (_) {} sh(['forward', '--remove', `tcp:${port}`]); return null; }
  const dpr = geo.dpr;

  /* 标定 y: screenY = clientY*dpr + offY */
  let offY0 = 354;
  await EV('window.__log4 = []');
  tap((geo.right - 60) * dpr, (geo.top + 300) * dpr + offY0);
  await sleep(500);
  let evs = []; try { evs = JSON.parse(await EV('JSON.stringify(window.__log4)')); } catch (_) {}
  if (!evs.length) {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { geo, calFailed: true };
  }
  const offY = Math.round((geo.top + 300) * dpr + offY0 - evs[0].cy * dpr);

  /* ---- 纵向拖动: 起手距右 d, 向上拖 180 CSS px ---- */
  const drags = [];
  for (const d of [3, 8, 14, 20, 30]) {
    await EV('(function(){document.getElementById("__pre4").scrollTop = 0; window.__log4 = [];})()');
    await sleep(150);
    const cx = geo.right - d;
    const y0 = geo.top + 300;
    swipe(cx * dpr, y0 * dpr + offY, cx * dpr, (y0 - 180) * dpr + offY, 450);
    await sleep(450);
    let lg = []; try { lg = JSON.parse(await EV('JSON.stringify(window.__log4)')); } catch (_) {}
    const top = await EV('document.getElementById("__pre4") ? document.getElementById("__pre4").scrollTop : -1');
    const href = await EV('location.href');
    drags.push({
      d,
      down: lg.filter((x) => x.on === 'down').length,
      moves: lg.filter((x) => x.on === 'move').length,
      canceled: lg.filter((x) => x.on === 'cancel').length,
      top: top,
      navigated: href !== geo.href,
    });
  }

  /* ---- 横向拖动: 距右 3px 起手, 向右出屏(触发系统返回的方向) ---- */
  await EV('(function(){window.__log4 = [];})()');
  const yh = geo.top + 300;
  swipe((geo.right - 3) * dpr, yh * dpr + offY, (geo.right + 60) * dpr, yh * dpr + offY, 300);
  await sleep(700);
  let hlg = []; try { hlg = JSON.parse(await EV('JSON.stringify(window.__log4)')); } catch (_) {}
  const hHref = await EV('location.href');
  const horiz = {
    down: hlg.filter((x) => x.on === 'down').length,
    navigated: hHref !== geo.href,
  };

  await EV('(function(){var e=document.getElementById("__d4");if(e)e.remove();})()');
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { geo, offY, drags, horiz };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
/* 两个引擎同一时刻只有一个在前台, 而本套件必须发真实触摸.
   所以支持只测一个: node test/sbbanddrag.mjs chrome | via */
const only = (process.argv[2] || '').toLowerCase();
const chr = (only === 'via') ? null : await probe('chrome_devtools_remote', 9347);
const via = (only === 'chrome' || !viaSocket) ? null : await probe(viaSocket, 9348);

const report = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return; }
  if (r.calFailed) { console.log('  标定失败: 该引擎不在前台, 或正文点没收到 pointerdown'); return; }
  console.log(`  几何: right=${r.geo.right} sbW=${r.geo.sbW} dpr=${r.geo.dpr} offY=${r.offY}`);
  console.log('  纵拖起手距右 | down | move | cancel | 最终 scrollTop | 导航');
  for (const x of r.drags) {
    console.log(`     ${String(x.d).padStart(2)}px      |  ${x.down}   |  ${x.moves}   |   ${x.canceled}    |  ${x.top}  | ${x.navigated ? '是!' : '否'}`);
  }
  console.log(`  横拖(距右 3px 起手, 向右出屏): down=${r.horiz.down} 导航=${r.horiz.navigated ? '是!' : '否'}`);
};

report(chr, 'Chrome 156');
report(via, 'Via (WebView 124)');
console.log('\n判读: down>=1 且 scrollTop 有位移 = 热区拿到了拖动;');
console.log('      down=0 = 该距离被系统/浏览器吃掉;');
console.log('      导航=是 = 触发了返回, 该宽度不可用.');
