/* 取证: Via 里 app.css 为什么没加载 (2026-12-11)

   发现: test/sbviawhy.mjs 在 Via 里读到 document.styleSheets 只有 3 项:
     (inline) rules=5 / https://192.168.0.150/via_inject_blocker.css rules=-2 / (inline) rules=0
   完全没有 app.css.

   这不只是"滚动条量错了" -- 若真机上 Via 也不加载 app.css, 那么用户报的
   "Via 和 Chrome 滚动条不一样" 就有了一个完全不同的解释: Via 里压根没有本项目的
   滚动条样式, 看到的是 WebView 默认 overlay 条.

   要查的三件事:
   1. document 里 <link rel=stylesheet> 到底有几个, href 是什么
   2. 这些 link 的 sheet 是否为 null(说明请求失败 / 被拦)
   3. 直接 fetch app.css 看 HTTP 状态

   用法: node test/sbviawhy2.mjs via|chrome
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviawhy2.mjs)');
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

const EXPR = `(async function(){
  var out = { ua: navigator.userAgent, href: location.href, readyState: document.readyState };
  out.links = [];
  var ls = document.querySelectorAll('link[rel~="stylesheet"], link[rel="preload"]');
  for (var i = 0; i < ls.length; i++) {
    out.links.push({
      rel: ls[i].rel,
      href: ls[i].getAttribute('href'),
      abs: ls[i].href,
      sheetLoaded: !!ls[i].sheet,
      disabled: ls[i].disabled
    });
  }
  out.styleCount = document.styleSheets.length;
  /* 直接取 app.css, 看网络层给什么 */
  try {
    var r = await fetch('app.css', { cache: 'no-store' });
    var t = await r.text();
    out.fetchApp = { status: r.status, len: t.length,
      head: t.slice(0, 120).replace(/\\s+/g, ' ') };
    out.fetchApp.hasScrollbarRule = /::-webkit-scrollbar\\s*\\{\\s*width\\s*:\\s*11px/.test(t);
  } catch (e) {
    out.fetchApp = { error: String(e).slice(0, 200) };
  }
  /* 页面里 ::-webkit-scrollbar 规则命中情况: 用 getMatchedCSSRules 不可用,
     改用一个探针元素 + 显式注入对照 */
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
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300);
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
  ? { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9353 }
  : { name: 'Via (WebView 124)', sock: viaSocket, port: 9354 };

if (!which.sock) { console.log('socket 不存在, 先打开项目页'); process.exit(0); }
const raw = await probe(which.sock, which.port);
console.log(`\n=== ${which.name} ===`);
if (!raw) { console.log('  无数据'); process.exit(0); }
let o; try { o = JSON.parse(raw); } catch (_) { console.log('  ' + raw); process.exit(0); }
console.log('  href=' + o.href + '  readyState=' + o.readyState);
console.log('  styleSheets 总数: ' + o.styleCount);
console.log('  <link> 清单:');
for (const l of o.links) {
  console.log('    rel=' + l.rel + '  sheetLoaded=' + l.sheetLoaded + '  ' + l.abs);
}
console.log('  fetch app.css: ' + JSON.stringify(o.fetchApp));
