/* 取证: 目标页当前显示的是什么 (2026-12-11)

   起因: test/sbviawhy2.mjs 在 Via 里读到 /app.css 返回 401 login-required,
   document.styleSheets 只有 2 个 inline + 1 个 via_inject_blocker.css.
   这与 server.js 里 loginPageHtml() 的结构吻合 -- 也就是说 Via 显示的是**登录页**,
   不是设置页.

   若成立, 则本会话早先在 Via 上量到的所有滚动条数据(sbW / 拖动 / 命中)
   全部是在登录页上测的, 不能代表真实条件. 必须先确认, 再决定哪些结论要作废.

   用法: node test/sbpageid.mjs via|chrome
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbpageid.mjs)');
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
  var b = document.body;
  var out = {
    title: document.title,
    href: location.href,
    readyState: document.readyState,
    /* 设置页的标志: #setPage / .sp-main / #spLogText */
    hasSetPage: !!document.getElementById('setPage'),
    hasSpMain: !!document.querySelector('.sp-main'),
    hasLogPre: !!document.getElementById('spLogText'),
    /* 登录页的标志: 表单 + /api/login 的 fetch */
    hasLoginForm: !!document.querySelector('form'),
    inputCount: document.querySelectorAll('input').length,
    bodyLen: b ? b.innerHTML.length : -1,
    bodyHead: b ? b.innerText.replace(/\\s+/g, ' ').slice(0, 160) : '',
    cookie: document.cookie,
    localStorageKeys: (function(){ try { return Object.keys(localStorage); } catch(e){ return ['ERR']; } })()
  };
  return JSON.stringify(out);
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
  if (!page) return { err: '没有 8787 的页面', urls: targets.map((t) => t.url) };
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
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 8000);
  });
  const r = await cmd('Runtime.evaluate', { expression: EXPR, returnByValue: true });
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  if (r.timeout) return { err: '求值超时' };
  const v = r.result && r.result.result ? r.result.result.value : null;
  try { return JSON.parse(v); } catch (_) { return { err: '解析失败', raw: String(v).slice(0, 200) }; }
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'chrome'
  ? { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9355 }
  : { name: 'Via (WebView 124)', sock: viaSocket, port: 9356 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err + (o.urls ? ' urls=' + JSON.stringify(o.urls) : '')); process.exit(0); }
console.log('  title=' + o.title);
console.log('  href=' + o.href + '  readyState=' + o.readyState);
console.log('  设置页标志: setPage=' + o.hasSetPage + ' sp-main=' + o.hasSpMain + ' spLogText=' + o.hasLogPre);
console.log('  登录页标志: form=' + o.hasLoginForm + ' input 数=' + o.inputCount);
console.log('  cookie=' + (o.cookie || '(空)'));
console.log('  正文开头: ' + o.bodyHead);
