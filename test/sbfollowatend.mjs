/* 验证: 跟随开着往上翻, 新内容进来不该把人拽回底部 (2026-12-11)

   修的是 spStreamPull 里这句:
     原来  if (st.follow) pre.scrollTop = pre.scrollHeight;
     现在  if (st.follow && atEndBefore) pre.scrollTop = pre.scrollHeight;

   原写法只判"跟随开着", 于是用户开着跟随往上翻十几屏, 1.5 秒后被一行代码
   拽回底部, 翻到哪都白翻. 浏览器没有"跟随开关"这个概念, 它的行为就是
   "在底部才跟", 这里补上后半句.

   本脚本用真实轮询验四种组合, 每种都要等至少两轮 (3.5s):
     A 跟随开 + 停在底部   -> 新内容进来后仍在底部 (必须跟)
     B 跟随开 + 往上翻     -> 新内容进来后位置不变 (不该被拽回)
     C 跟随关 + 停在底部   -> 位置不变 (开关关了就绝不跟)
     D 跟随关 + 往上翻     -> 位置不变

   用法: LS_USER=<账号> LS_PASS=<密码> node test/sbfollowatend.mjs chrome|via
   前置: 该引擎在前台开着 /settings, 已过两道墙
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbfollowatend.mjs)');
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
    await new Promise(function(r){ setTimeout(r, 2400); });
  }
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre|admin=' + (typeof SP !== 'undefined' && SP.admin);
  return 'ok|scrollH=' + pre.scrollHeight + '|clientH=' + pre.clientHeight
    + '|follow=' + (typeof SP !== 'undefined' && SP.log ? SP.log.follow : '?');
})()`;

/* 摆好状态: 跟随开关 + 滚动位置. 返回摆好之后的 scrollTop. */
const setup = (follow, where) => `(async function(){
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre';
  /* 用页面自己的 spFollowSet 改跟随, 它会同时同步按钮的 aria-checked */
  if (typeof spFollowSet === 'function') spFollowSet('lg', ${follow ? 'true' : 'false'});
  await new Promise(function(r){ setTimeout(r, 120); });
  if (${JSON.stringify(where)} === 'top') pre.scrollTop = 0;
  else if (${JSON.stringify(where)} === 'mid') pre.scrollTop = Math.floor((pre.scrollHeight - pre.clientHeight) / 2);
  else pre.scrollTop = pre.scrollHeight;
  await new Promise(function(r){ setTimeout(r, 120); });
  return JSON.stringify({
    follow: (typeof SP !== 'undefined' && SP.log) ? SP.log.follow : null,
    top: Math.round(pre.scrollTop),
    max: pre.scrollHeight - pre.clientHeight,
    scrollH: pre.scrollHeight,
    atEnd: pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4
  });
})()`;

const snapshot = `(function(){
  var pre = document.getElementById('spLogText');
  if (!pre) return 'no-pre';
  return JSON.stringify({
    top: Math.round(pre.scrollTop),
    max: pre.scrollHeight - pre.clientHeight,
    scrollH: pre.scrollHeight,
    follow: (typeof SP !== 'undefined' && SP.log) ? SP.log.follow : null,
    atEnd: pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4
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
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 30000);
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.timeout) return 'TIMEOUT';
    if (r.result && r.result.exceptionDetails) {
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { EV, close: () => { try { ws.close(); } catch (_) {} } };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9441 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9442 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const p = await probe(which.sock, which.port);
if (p.err) { console.log('  ' + p.err); process.exit(0); }

const prep = await p.EV(PREP);
console.log('  准备: ' + prep);
if (String(prep).indexOf('ok|') !== 0) { p.close(); sh(['forward', '--remove', `tcp:${which.port}`]); process.exit(0); }

/* 每轮开始前从**宿主机**往服务端打几个请求, 让 server.out.log 长出新行.
   ⚠ 不能在页面里 fetch('/api/config'): spFetch 有缓存, 命中缓存时服务端根本
     收不到请求, 日志不增长, 于是"追加"那条分支永远走不到 (踩过).
   ⚠ 顺序: 先摆好滚动位置, 再打请求, 最后等轮询. 反了会把 scrollTop 拉走. */
const WAIT = 4500;
const BASE = process.env.P1_BASE || 'http://192.168.0.150:8787';

const pokeHost = async () => {
  for (let i = 0; i < 5; i++) {
    try { await fetch(BASE + '/api/config', { cache: 'no-store' }); } catch (_) {}
    await sleep(80);
  }
};

const cases = [
  { id: 'A', follow: true, where: 'bottom', label: '跟随开 + 停在底部', expect: 'follow' },
  { id: 'B', follow: true, where: 'top', label: '跟随开 + 往上翻', expect: 'stay' },
  { id: 'C', follow: false, where: 'bottom', label: '跟随关 + 停在底部', expect: 'stay' },
  { id: 'D', follow: false, where: 'mid', label: '跟随关 + 翻到中间', expect: 'stay' },
];

let bad = 0;
let grewCount = 0;
for (const c of cases) {
  const s0 = await p.EV(setup(c.follow, c.where));
  let a = null;
  try { a = JSON.parse(s0); } catch (_) { console.log(`\n  ${c.id} ${c.label}: 摆状态失败 ${s0}`); bad++; continue; }
  await pokeHost();
  await sleep(WAIT);
  const s1 = await p.EV(snapshot);
  let b = null;
  try { b = JSON.parse(s1); } catch (_) { console.log(`\n  ${c.id} ${c.label}: 读数失败 ${s1}`); bad++; continue; }

  const grew = b.scrollH > a.scrollH;
  if (grew) grewCount++;
  const moved = Math.abs(b.top - a.top) > 4;
  let ok, note;
  if (c.expect === 'follow') {
    ok = b.atEnd;
    note = ok ? '仍在底部' : '没跟到底!';
  } else {
    ok = !moved;
    note = ok ? '位置未变' : '被拽走了!';
  }
  if (!ok) bad++;
  console.log(`\n  ${c.id} ${c.label}`);
  console.log(`    摆好: top=${a.top} max=${a.max} atEnd=${a.atEnd} follow=${a.follow} scrollH=${a.scrollH}`);
  console.log(`    ${WAIT}ms 后: top=${b.top} max=${b.max} atEnd=${b.atEnd} follow=${b.follow} scrollH=${b.scrollH}`
    + (grew ? '  [内容有增长]' : '  [内容未变 -- 本轮不算数]'));
  console.log(`    判定: ${ok ? '[OK]' : '[FAIL]'} ${note}`);
}

console.log(`\n  合计失败: ${bad}`);
console.log(`  真正走到追加分支的轮次: ${grewCount} / ${cases.length}`);
if (!grewCount) {
  console.log('  [WARN] 一轮都没增长 -- 服务端日志没动, 上面的 [OK] 不能作为 atEnd 修复的证据.');
  console.log('         先往服务端打几个请求再跑本套件.');
}
p.close();
sh(['forward', '--remove', `tcp:${which.port}`]);
