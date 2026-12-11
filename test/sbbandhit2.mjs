/* 取证: 真手指按在滚动条区域, DOM 收不收得到 pointerdown (2026-12-11)

   为什么要有这一条:
   test/sbbandhit.mjs 用 CDP Input.dispatchMouseEvent 测出"距右边缘 2px 处也能收到
   pointerdown". 但合成鼠标事件走的是渲染进程的输入管线, 而原生滚动条的拖动由
   compositor / 平台控件接管, 合成事件**可能绕过那一层**. 所以那个结果本身不可信.

   这里改用 adb shell input tap / motionevent, 走真实的 Android 输入栈.
   代价是坐标要从 CSS 空间换算到屏幕空间, 所以先做一次标定:
   点一个已知 CSS 点, 读回页面收到的 clientX/clientY, 解出偏移.

   用法: node test/sbbandhit2.mjs
   前置: emulator-5554 已 boot; Chrome 在前台且开着 http://127.0.0.1:8787/
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbandhit2.mjs)');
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

/* 注入: 一个贴右侧的 11px 滚动条容器 + 事件记录器.
   记录 pointerdown / touchstart 的 clientX, 以及 scrollTop 的变化(判断有没有真的被拖). */
const INJECT = `(function(){
  var old = document.getElementById('__hit2');
  if (old) old.remove();
  var e = document.createElement('pre');
  e.id = '__hit2';
  e.style.cssText = 'position:fixed;left:24px;top:120px;width:300px;height:360px;'
    + 'border:0;border-radius:0;padding:8px;margin:0;overflow:auto;'
    + 'white-space:pre-wrap;word-break:break-all;background:#101418;color:#c9d4e2;'
    + 'z-index:99999;font:11.5px/1.5 monospace;'
    /* 全局 ::-webkit-scrollbar 是 11px, 这里不覆盖, 保持真实条件 */
    + 'scrollbar-width:auto';
  e.textContent = new Array(160).join('0123456789 abcdefghij\\n');
  document.body.appendChild(e);

  window.__ev = [];
  window.__st0 = 0;
  e.addEventListener('pointerdown', function(ev){
    window.__st0 = e.scrollTop;
    var r = e.getBoundingClientRect();
    window.__ev.push({ t:'pd', cx:Math.round(ev.clientX*10)/10,
      cy:Math.round(ev.clientY*10)/10, right:Math.round(r.right*10)/10,
      pt:ev.pointerType });
  }, true);
  e.addEventListener('touchstart', function(ev){
    var t = ev.touches[0];
    window.__ev.push({ t:'ts', cx:Math.round(t.clientX*10)/10, cy:Math.round(t.clientY*10)/10 });
  }, { capture:true, passive:true });
  e.addEventListener('scroll', function(){
    window.__ev.push({ t:'sc', top:e.scrollTop });
  });

  var r = e.getBoundingClientRect();
  return JSON.stringify({
    left:r.left, right:r.right, top:r.top, bottom:r.bottom,
    sbW: Math.round((r.width - e.clientWidth)*10)/10,
    dpr: window.devicePixelRatio,
    vw: innerWidth, vh: innerHeight
  });
})()`;

/* 真实触摸: 走 Android 输入栈, 坐标是**屏幕设备像素** */
const tap = (x, y) => sh(['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
const swipe = (x1, y1, x2, y2, ms) =>
  sh(['shell', 'input', 'swipe', String(Math.round(x1)), String(Math.round(y1)),
    String(Math.round(x2)), String(Math.round(y2)), String(ms)]);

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
  const page = targets.find((t) => t.type === 'page' && /127\.0\.0\.1:8787/.test(t.url))
    || targets.find((t) => t.type === 'page' && /192\.168\./.test(t.url));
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

  /* ---- 标定: 在正文里点一下, 解出屏幕坐标 -> CSS 坐标的偏移 ----
     假设 dpr 精确等于 devicePixelRatio, 只需一个未知量 offY (浏览器工具栏高度).
     offX 也解出来, 以防有横向偏移. */
  const calCssX = geo.left + 100;
  const calCssY = geo.top + 200;
  /* 先猜 offX=0, offY 用上一轮实测的 354 设备像素 */
  let offY = 354;
  let offX = 0;
  await EV('window.__ev = []');
  tap(calCssX * dpr + offX, calCssY * dpr + offY);
  await sleep(500);
  let evs = []; try { evs = JSON.parse(await EV('JSON.stringify(window.__ev)')); } catch (_) {}
  const pd = evs.find((x) => x.t === 'pd');
  if (pd) {
    /* 反解: screenX = clientX*dpr + offX  =>  offX = screenX - clientX*dpr */
    offX = calCssX * dpr - pd.cx * dpr;
    offY = calCssY * dpr - pd.cy * dpr;
  } else {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { geo, calFailed: true, evs };
  }

  /* ---- 主测: 距右边缘不同距离, 真手指点一下 ---- */
  const offsets = [2, 5, 9, 15, 30];
  const results = [];
  for (const d of offsets) {
    const cx = geo.right - d;
    const cy = geo.top + 150;
    await EV('window.__ev = []');
    tap(cx * dpr + offX, cy * dpr + offY);
    await sleep(450);
    let e2 = []; try { e2 = JSON.parse(await EV('JSON.stringify(window.__ev)')); } catch (_) {}
    const gotPd = e2.filter((x) => x.t === 'pd');
    const gotTs = e2.filter((x) => x.t === 'ts');
    const scrolled = e2.filter((x) => x.t === 'sc').length > 0;
    results.push({
      d,
      pd: gotPd.length,
      ts: gotTs.length,
      fromRight: gotPd.length ? Math.round((geo.right - gotPd[0].cx) * 10) / 10 : null,
      scrolled,
    });
  }

  /* ---- 第二组: 按住后纵向拖动, 看 scrollTop 有没有变 ----
     起手点在 2px(拇指里) 与 30px(正文里) 各一次, 都往上拖 200 CSS px. */
  const drags = [];
  for (const d of [2, 30]) {
    const cx = geo.right - d;
    const cy0 = geo.top + 260;
    await EV('(function(){var e=document.getElementById("__hit2"); e.scrollTop = 0;})()');
    await sleep(120);
    swipe(cx * dpr + offX, cy0 * dpr + offY, cx * dpr + offX, (cy0 - 200) * dpr + offY, 400);
    await sleep(400);
    const top = await EV('document.getElementById("__hit2").scrollTop');
    drags.push({ d, scrollTop: top });
  }

  await EV('(function(){var e=document.getElementById("__hit2");if(e)e.remove();})()');
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { geo, offX: Math.round(offX), offY: Math.round(offY), results, drags };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const chr = await probe('chrome_devtools_remote', 9343);
const via = viaSocket ? await probe(viaSocket, 9344) : null;

const report = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return; }
  if (r.calFailed) {
    console.log('  标定失败: 点下去页面没收到 pointerdown, 无法换算坐标');
    console.log('  收到: ' + JSON.stringify(r.evs));
    return;
  }
  console.log(`  几何: right=${r.geo.right} sbW=${r.geo.sbW} dpr=${r.geo.dpr} vw=${r.geo.vw}`);
  console.log(`  标定: offX=${r.offX} offY=${r.offY} 设备像素`);
  console.log('  距右边缘 | pointerdown | touchstart | 页面收到的距右');
  for (const x of r.results) {
    console.log(`    ${String(x.d).padStart(2)}px   | ${String(x.pd).padStart(2)} 次       | ${String(x.ts).padStart(2)} 次       | ${x.fromRight === null ? '(无)' : x.fromRight}`);
  }
  console.log('  纵向拖动 200px 后 scrollTop:');
  for (const x of r.drags) console.log(`    起手距右 ${x.d}px -> scrollTop=${x.scrollTop}`);
};

report(chr, 'Chrome 156 (真实触摸)');
report(via, 'Via (WebView 124) (真实触摸)');
console.log('\n判读: 2px/5px 处 pointerdown=0 -> 滚动条区域在平台层就吃掉了指针,');
console.log('      覆盖层方案收不到事件, S0/S1 都不成立, 只能改原生轨道宽度.');
console.log('      2px/5px 处有事件 -> 覆盖层可行, 继续按 S0 走.');
