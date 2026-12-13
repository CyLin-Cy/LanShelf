/* 取证: Via 上滚动条占位为何是 0 (2026-12-11)

   背景: test/sbbanddrag.mjs 在 Via 里量到注入元素的 sbW=0, 而 Chrome 是 11.
   这与本会话早先的结论("两个引擎都是 11px classic, 只是 scrollbar-width 支持不同")矛盾.
   矛盾的两种可能:
     A. Via 侧有开关/设置把滚动条关了(用户此前调试时改过)
     B. app.css 在 Via 这个页面里根本没加载完 / 被缓存成旧版

   分辨方法: 同一次求值里同时看
     - document.styleSheets 里 app.css 是否在
     - 一个全新的, 无内联样式的 overflow:auto 元素占多少
     - getComputedStyle 的 scrollbarWidth(标准属性) 与 ::-webkit-scrollbar 规则是否存在
     - 真实页面上 #spLogText 的占位(需要设置页已渲染)

   用法: node test/sbviawhy.mjs via|chrome
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviawhy.mjs)');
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

const EXPR = `(function(){
  var out = { ua: navigator.userAgent, href: location.href };
  /* 1. app.css 在不在 */
  out.sheets = [];
  for (var i = 0; i < document.styleSheets.length; i++) {
    var s = document.styleSheets[i];
    var n = 0;
    try { n = s.cssRules ? s.cssRules.length : -1; } catch (e) { n = -2; }
    out.sheets.push({ href: s.href, rules: n });
  }
  /* 2. 全新元素, 不带任何内联 scrollbar 相关样式 */
  var d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:100px;overflow:auto';
  d.innerHTML = new Array(80).join('x<br>');
  document.body.appendChild(d);
  var r = d.getBoundingClientRect();
  out.fresh = {
    sbW: Math.round((r.width - d.clientWidth) * 10) / 10,
    cssScrollbarWidth: getComputedStyle(d).scrollbarWidth,
    cssScrollbarColor: getComputedStyle(d).scrollbarColor
  };
  d.remove();
  /* 3. 同一元素, 显式写 webkit 宽度, 看能不能强制成 classic */
  var e = document.createElement('div');
  e.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:100px;overflow:auto';
  e.innerHTML = new Array(80).join('x<br>');
  var st = document.createElement('style');
  st.textContent = '#__w::-webkit-scrollbar{width:11px;height:11px}';
  e.id = '__w';
  document.head.appendChild(st);
  document.body.appendChild(e);
  var r2 = e.getBoundingClientRect();
  out.forced = { sbW: Math.round((r2.width - e.clientWidth) * 10) / 10 };
  e.remove(); st.remove();
  /* 4. 真实页面元素(如果设置页已渲染) */
  var p = document.getElementById('spLogText');
  if (p) {
    var r3 = p.getBoundingClientRect();
    out.realLog = {
      sbW: Math.round((r3.width - p.clientWidth) * 10) / 10,
      overflow: getComputedStyle(p).overflowY,
      cssScrollbarWidth: getComputedStyle(p).scrollbarWidth
    };
  } else {
    out.realLog = null;
  }
  out.supports = {
    thin: CSS.supports('scrollbar-width', 'thin'),
    color: CSS.supports('scrollbar-color', 'auto')
  };
  return JSON.stringify(out);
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
  const page = targets.find((t) => t.type === 'page' && /8787/.test(t.url));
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
    if (r.result && r.result.exceptionDetails) {
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  let raw = null;
  try { raw = await EV(EXPR); } catch (_) {}
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return raw;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'chrome'
  ? { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9351 }
  : { name: 'Via (WebView 124)', sock: viaSocket, port: 9352 };

if (!which.sock) {
  console.log('Via 的 devtools socket 不存在, 先在模拟器里打开项目页');
  process.exit(0);
}
const raw = await probe(which.sock, which.port);
console.log(`\n=== ${which.name} ===`);
if (!raw) { console.log('  无数据'); process.exit(0); }
let o; try { o = JSON.parse(raw); } catch (_) { console.log('  ' + raw); process.exit(0); }
console.log('  href: ' + o.href);
console.log('  supports: thin=' + o.supports.thin + ' color=' + o.supports.color);
console.log('  styleSheets:');
for (const s of o.sheets) console.log('    ' + (s.href || '(inline)') + '  rules=' + s.rules);
console.log('  全新元素(无内联): sbW=' + o.fresh.sbW
  + '  scrollbarWidth=' + o.fresh.cssScrollbarWidth
  + '  scrollbarColor=' + o.fresh.cssScrollbarColor);
console.log('  显式 ::-webkit-scrollbar{width:11px}: sbW=' + o.forced.sbW);
console.log('  真实 #spLogText: ' + (o.realLog
  ? 'sbW=' + o.realLog.sbW + ' overflowY=' + o.realLog.overflow + ' scrollbarWidth=' + o.realLog.cssScrollbarWidth
  : '(未渲染)'));
