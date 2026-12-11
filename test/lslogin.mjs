/* 在页面里过两道登录墙 (2026-12-11)

   为什么需要: 模拟器里的 Via / Chrome 走局域网 IP, 会先撞墙 1 (整页 401),
   进设置页后还要过墙 2 (右上角登录胶囊) 才能看到日志/审计这些受权限控制的分区.
   没有这两步, sbbandverify 之类的脚本连 #spLogText 都拿不到.

   ⚠ 凭据只从环境变量读: LS_USER / LS_PASS. 本文件不含任何账号密码字面量.
   ⚠ 这里走的是**页面自己的登录函数**, 不是重写一套 SCRAM:
     墙 1 -> fetch('/api/login')
     墙 2 -> spLogin() (index.html 里那份, 含 serverSig 校验)
     重写一套就得跟着改算法, 迟早两边不一致.

   用法: LS_USER=<账号> LS_PASS=<密码> node test/lslogin.mjs chrome|via [url]
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/lslogin.mjs)');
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
if (!USER || !PASS) {
  console.error('缺 LS_USER / LS_PASS: 本脚本不接受写死凭据');
  process.exit(2);
}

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
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 25000);
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.timeout) return 'TIMEOUT';
    if (r.result && r.result.exceptionDetails) {
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { EV, close: () => { try { ws.close(); } catch (_) {} } };
};

const which = (process.argv[2] || '').toLowerCase();
const url = process.argv[3] || '';
const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const sock = which === 'via' ? viaSocket : 'chrome_devtools_remote';
const port = which === 'via' ? 9381 : 9382;

console.log(`\n=== 登录 ${which || 'chrome'} ===`);
if (!sock) { console.log('  socket 不存在'); process.exit(0); }
const p = await probe(sock, port);
if (p.err) { console.log('  ' + p.err + (p.urls ? ' urls=' + JSON.stringify(p.urls) : '')); process.exit(0); }

/* ---- 墙 1: 整页 401 时页面里没有 SP, 先 POST /api/login 拿 cookie ---- */
const gate = await p.EV("({hasSP:typeof SP, title:document.title, href:location.href})");
console.log('  落地: ' + JSON.stringify(gate));

const login1 = await p.EV(`(async function(){
  var r = await fetch('/api/login', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ name: ${JSON.stringify(USER)}, password: ${JSON.stringify(PASS)} }) });
  var j = null; try { j = await r.json(); } catch(e) {}
  return JSON.stringify({ status: r.status, body: j });
})()`);
console.log('  墙1 /api/login -> ' + login1);

/* 登录后必须重新导航, 否则页面还是那张 401 的登录页 */
const nav = await p.EV(`(function(){ location.href = ${JSON.stringify(url || '/settings')}; return 'navigating'; })()`);
console.log('  重新导航: ' + nav);
p.close();
sh(['forward', '--remove', `tcp:${port}`]);
await sleep(4500);

/* ---- 墙 2: 新页面里过登录胶囊 ---- */
const p2 = await probe(sock, port);
if (p2.err) { console.log('  重连失败: ' + p2.err); process.exit(0); }
const gate2 = await p2.EV("({hasSP:typeof SP, hasSpLogin:typeof spLogin, href:location.href})");
console.log('  落地: ' + JSON.stringify(gate2));
if (gate2 && gate2.hasSpLogin === 'function') {
  const login2 = await p2.EV(`(async function(){
    try {
      var x = await spLogin(${JSON.stringify(USER)}, ${JSON.stringify(PASS)});
      return 'ok:' + x.user + ':' + x.role;
    } catch (e) { return 'ERR:' + e.message; }
  })()`);
  console.log('  墙2 spLogin -> ' + login2);
} else {
  console.log('  墙2: 该页面没有 spLogin (可能不是设置页, 或墙1 还没过)');
}
p2.close();
sh(['forward', '--remove', `tcp:${port}`]);
console.log('  完成');
