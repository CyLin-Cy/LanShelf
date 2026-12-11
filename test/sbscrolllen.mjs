/* 取证: 两个文本区实际要滚多远 (2026-12-11)

   用途: 判断"加回到顶部/底部按钮"(方案 C) 够不够, 还是必须自绘可拖的条.

   要量的是**比例**, 不是像素:
     屏数 = scrollHeight / clientHeight
   屏数 = 1.0  -> 根本不用滚, 任何方案都多余
   屏数 = 2~4  -> 滑两下就到, 按钮够用
   屏数 > 10   -> 想直接跳到中间某处, 拖动或跳转才合理

   同时量常规态与全屏态两档: 全屏态 clientHeight 大得多, 屏数会显著下降.

   用法: LS_USER=<账号> LS_PASS=<密码> node test/sbscrolllen.mjs chrome|via
   前置: 该引擎在前台开着 /settings, 已过两道墙
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbscrolllen.mjs)');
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
  return 'admin=' + SP.admin;
})()`;

const gotoSec = (sec) => `(async function(){
  if (typeof spApplySec !== 'function') return 'no-fn';
  spApplySec(${JSON.stringify(sec)}); spShowSec(${JSON.stringify(sec)});
  await new Promise(function(r){ setTimeout(r, 2200); });
  return 'ok';
})()`;

/* 量一个 pre 的比例. 同时读 SP.log.text / SP.audit.text 的字符数, 说明数据规模. */
const measure = (id) => `(function(){
  var pre = document.getElementById(${JSON.stringify(id)});
  if (!pre) return JSON.stringify({ err: 'no-pre' });
  var sh = pre.scrollHeight, ch = pre.clientHeight;
  var st = (${JSON.stringify(id)} === 'spLogText')
    ? (typeof SP !== 'undefined' && SP.log ? (SP.log.text || '') : '')
    : (typeof SP !== 'undefined' && SP.audit ? (SP.audit.text || '') : '');
  return JSON.stringify({
    scrollH: sh, clientH: ch,
    screens: ch > 0 ? Math.round((sh / ch) * 100) / 100 : null,
    chars: st.length,
    lines: st ? st.split('\\n').length : 0,
    big: document.getElementById('setPage').classList.contains('logbig')
      || document.getElementById('setPage').classList.contains('auditbig')
  });
})()`;

/* 切全屏 / 退出全屏. 两个分区的函数名不同, 这里都试一遍. */
const toggleBig = (id, on) => `(async function(){
  var k = (${JSON.stringify(id)} === 'spLogText') ? 'lg' : 'au';
  var btn = document.querySelector('[data-a="' + k + '-big"]');
  var exit = document.querySelector('.lg-bar [data-a="' + k + '-exit"]')
    || document.querySelector('.lg-bar [data-a="lg-exit"]')
    || document.querySelector('.lg-bar [data-a="au-exit"]');
  if (${on ? 'true' : 'false'}) { if (btn) btn.click(); }
  else { if (exit) exit.click(); }
  await new Promise(function(r){ setTimeout(r, 1600); });
  return 'ok';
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

  const prep = await EV(PREP);
  const out = { prep, items: {} };

  for (const [sec, id] of [['log', 'spLogText'], ['admin', 'spAuditText']]) {
    const g = await EV(gotoSec(sec));
    if (g !== 'ok') { out.items[id] = { err: 'goto ' + sec + ': ' + g }; continue; }
    let raw = await EV(measure(id));
    let normal = null;
    try { normal = JSON.parse(raw); } catch (_) { normal = { err: String(raw).slice(0, 160) }; }

    /* 全屏态再量一次 */
    await EV(toggleBig(id, true));
    raw = await EV(measure(id));
    let big = null;
    try { big = JSON.parse(raw); } catch (_) { big = { err: String(raw).slice(0, 160) }; }
    await EV(toggleBig(id, false));
    await sleep(600);

    out.items[id] = { normal, big };
  }

  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return out;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9421 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9422 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err); process.exit(0); }
console.log('  准备: ' + o.prep);

for (const id of Object.keys(o.items)) {
  const v = o.items[id];
  console.log(`\n  ${id}`);
  if (v.err) { console.log('    ' + v.err); continue; }
  for (const [label, m] of [['常规态', v.normal], ['全屏态', v.big]]) {
    if (!m || m.err) { console.log(`    ${label}: ${m ? m.err : '无数据'}`); continue; }
    console.log(`    ${label}: scrollH=${m.scrollH} clientH=${m.clientH} `
      + `屏数=${m.screens} 字符=${m.chars} 行=${m.lines}`);
  }
}

console.log('\n  判读: 屏数 <= 4 -> 滑两下就到, 按钮够用;');
console.log('        屏数 >= 10 -> 想直接跳到中间某处, 拖动或跳转才合理.');
