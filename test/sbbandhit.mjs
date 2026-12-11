/* 取证: 原生滚动条区域会不会吞掉 pointerdown (2026-12-11)

   为什么要有这一条:
   S0/S1 两个方案都靠在 .sp-log 上挂 pointerdown, 再按 clientX 判断"手指是不是
   落在右侧 N px 内", 命中就 setPointerCapture 接管拖动. 整套做法成立的前提是
   **那 N px 里的 pointerdown 会派发给 DOM**.

   已知反证方向: Chrome 对滚动条的命中测试走的是元素 border box, 而不是画出来的
   5px 拇指 (Linear 那条 12px 轨道 + 3px 透明 border 的写法就是利用这一点).
   若滚动条在事件层就把指针吃掉, 那么压在上面的逻辑一行都收不到.

   做法: 注入一个 11px 滚动条的容器, 用 CDP Input.dispatchMouseEvent 在
   距右边缘不同距离处各按一次, 看监听器收到几次, 坐标是多少.

   为什么用 dispatchMouseEvent 而不是 dispatchTouchEvent:
   前者用的是**视口 CSS 坐标**, 与 getBoundingClientRect 同一个空间, 不需要
   DPR 换算也不需要 offY 标定; 后者在本会话里已被证明会静默丢事件.

   用法: node test/sbbandhit.mjs
   前置: emulator-5554 已 boot; 项目页在 Chrome / Via 里开着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbandhit.mjs)');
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

/* 注入一个贴着屏幕右侧的 11px 滚动条容器. 高度 360 + 120 行内容 = 一定溢出. */
const INJECT = `(function(){
  var old = document.getElementById('__hit');
  if (old) old.remove();
  var e = document.createElement('pre');
  e.id = '__hit';
  e.className = 'sp-log';
  e.style.cssText = 'position:fixed;left:24px;top:120px;width:300px;height:360px;'
    + 'border:0;border-radius:0;padding:8px;margin:0;overflow:auto;'
    + 'white-space:pre-wrap;word-break:break-all;background:#101418;color:#c9d4e2;z-index:99999';
  e.textContent = new Array(120).join('0123456789 abcdefghij\\n');
  document.body.appendChild(e);

  window.__hits = [];
  var R = function(){ return e.getBoundingClientRect(); };
  ['pointerdown','mousedown','touchstart'].forEach(function(t){
    e.addEventListener(t, function(ev){
      var r = R();
      window.__hits.push({
        t: t,
        clientX: ev.clientX,
        fromRight: Math.round((r.right - ev.clientX) * 10) / 10,
        pt: ev.pointerType || '',
        canceled: ev.defaultPrevented
      });
    }, true);
  });
  var r = R();
  return JSON.stringify({
    left: r.left, right: r.right, top: r.top, bottom: r.bottom,
    /* clientWidth 与 rect 宽之差 = 滚动条实际占位 */
    sbW: Math.round((r.width - e.clientWidth) * 10) / 10,
    scrollH: e.scrollHeight, clientH: e.clientHeight,
    ua: navigator.userAgent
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

  /* 从右边缘往里, 逐点按一次. 2 和 5 落在画出来的 5px 拇指里, 9 在轨道内但拇指外,
     15 已经在正文里. */
  const offsets = [2, 5, 9, 15];
  const results = [];
  for (const d of offsets) {
    const x = geo.right - d;
    const y = geo.top + 150;
    await EV('window.__hits = []');
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(120);
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(120);
    const hits = await EV('JSON.stringify(window.__hits)');
    let arr = []; try { arr = JSON.parse(hits); } catch (_) {}
    results.push({ d, got: arr.length, kinds: arr.map((h) => h.t + '@' + h.fromRight).join(',') });
  }
  await EV('(function(){var e=document.getElementById("__hit");if(e)e.remove();})()');

  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { geo, results };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const via = viaSocket ? await probe(viaSocket, 9341) : null;
const chr = await probe('chrome_devtools_remote', 9342);

const report = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据 (页面没开或 devtools 连不上)'); return; }
  console.log(`  几何: right=${r.geo.right} 滚动条占位 sbW=${r.geo.sbW} 能滚=${r.geo.scrollH > r.geo.clientH}`);
  console.log('  距右边缘 | 收到事件 | 内容');
  for (const x of r.results) {
    console.log(`    ${String(x.d).padStart(2)}px   | ${String(x.got).padStart(2)} 次    | ${x.kinds || '(无)'}`);
  }
};

report(chr, 'Chrome 156');
report(via, 'Via (WebView 124)');
console.log('\n判读: 距右边缘 2/5 处 0 次 = 滚动条吞掉了事件, 覆盖层方案不成立;');
console.log('      只有 15px 处有反应 = 监听器本身是通的, 结论可信.');
