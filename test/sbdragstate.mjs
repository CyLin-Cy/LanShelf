/* 取证: 保留的 4 项里, 哪些真的能拖 (2026-12-11)

   用户问"所有现在上下滚动条是无法拖动的吗". 需要逐项给出事实, 不能凭读码回答.

   四类状态要分清:
     A. 有热区 + 有原生条   -> 能拖, 且容差大(整条 11px 都是热区, 且 pointer capture)
     B. 只有原生条          -> 能拖, 但容差 ~3px(拇指只画 5px, 横移就脱手)
     C. 条被隐藏(width:0)   -> 没有条可拖, 手指滑动仍能滚
     D. 桌面段(热区 display:none) -> 走原生条, 鼠标能拖

   本脚本对保留的 4 项逐个量:
     - 有没有 .sp-barhit 热区(直接查 DOM)
     - 热区实际渲染宽度(getBoundingClientRect)
     - 原生条占位 sbW
     - 能不能滚

   用法: node test/sbdragstate.mjs chrome|via
   前置: 该引擎在前台开着 /settings, 已过两道墙(LS_USER / LS_PASS)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdragstate.mjs)');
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

/* 过墙 2, 然后**分区逐个测**.
   ⚠ 不能一次性把所有容器都量: spApplySec 会把非当前分区隐藏, 隐藏元素的
     scrollHeight 是 0, sbW 也是 0, 量出来全是"条被隐藏", 那是测量假象不是真实状态
     (踩过: 切到 admin 分区后量 #spLogText 得到 sbW=0 / 能滚=否).
   所以每一步: 切分区 -> 等渲染 -> 量 -> 记下来. */
const PREP = `(async function(){
  var log = [];
  var U = ${JSON.stringify(USER)}, P = ${JSON.stringify(PASS)};
  if (typeof spLogin === 'function' && (!SP.admin) && U && P) {
    try { await spLogin(U, P); } catch (e) { return 'login-err:' + e.message; }
    if (typeof spLoadConfig === 'function') await spLoadConfig();
  }
  log.push('admin=' + SP.admin);
  return log.join(',');
})()`;

/* 量单个容器. 传入选择器与"期望它可见"的断言. */
const measureOne = (sel) => `(function(){
  function sbW(e){
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    var outer = e.getBoundingClientRect().width - bl - br;
    var d = Math.round((outer - e.clientWidth) * 10) / 10;
    return d < 0 ? 0 : d;
  }
  var el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return JSON.stringify({ exists: false });
  var cs = getComputedStyle(el);
  var r = el.getBoundingClientRect();
  var wrap = el.parentNode;
  var hasWrap = !!(wrap && wrap.classList && wrap.classList.contains('sp-prewrap'));
  var band = hasWrap ? wrap.querySelector('.sp-barhit') : null;
  var bandW = null, bandDisp = null;
  if (band) {
    var br2 = band.getBoundingClientRect();
    bandW = Math.round(br2.width * 10) / 10;
    bandDisp = getComputedStyle(band).display;
  }
  return JSON.stringify({
    exists: true,
    visible: r.width > 0 && r.height > 0 && cs.display !== 'none'
      && cs.visibility !== 'hidden',
    sbW: sbW(el),
    canScroll: el.scrollHeight > el.clientHeight + 1,
    hasWrap: hasWrap,
    hasBand: !!band,
    bandW: bandW,
    bandDisp: bandDisp,
    bandLive: !!(band && bandDisp !== 'none' && bandW > 0),
    display: cs.display
  });
})()`;

/* 切分区并等渲染 */
const gotoSec = (sec) => `(async function(){
  if (typeof spApplySec !== 'function') return 'no-fn';
  spApplySec(${JSON.stringify(sec)}); spShowSec(${JSON.stringify(sec)});
  await new Promise(function(r){ setTimeout(r, 1800); });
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
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const prep = await EV(PREP);
  const items = {};
  const seq = [
    ['log', '#spLogText'],
    ['admin', '#spAuditText'],
  ];
  for (const [sec, sel] of seq) {
    const g = await EV(gotoSec(sec));
    if (g !== 'ok') { items[sel] = { err: 'goto ' + sec + ': ' + g }; continue; }
    const raw = await EV(measureOne(sel));
    try { items[sel] = JSON.parse(raw); } catch (_) { items[sel] = { err: String(raw).slice(0, 200) }; }
  }
  /* ☰ 菜单与灯箱字幕菜单不在这两个分区里, 单独查存在性 */
  for (const sel of ['#moreMenu', '.ov-submenu']) {
    const raw = await EV(measureOne(sel));
    try { items[sel] = JSON.parse(raw); } catch (_) { items[sel] = { err: String(raw).slice(0, 200) }; }
  }
  /* 隐藏档抽查: 当前在 admin 分区, .sp-nav 是常驻的 */
  const hideRaw = await EV(`(function(){
    function sbW(e){
      var cs = getComputedStyle(e);
      var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
      var outer = e.getBoundingClientRect().width - bl - br;
      var d = Math.round((outer - e.clientWidth) * 10) / 10;
      return d < 0 ? 0 : d;
    }
    var o = {};
    ['.sp-nav'].forEach(function(s){
      var e = document.querySelector(s);
      o[s] = e ? { sbW: sbW(e), visible: e.getBoundingClientRect().width > 0 } : { exists: false };
    });
    o.mq = window.matchMedia('(max-width:720px)').matches;
    var b = document.querySelector('.sp-barhit');
    o.bandRule = b ? getComputedStyle(b).display : '(无节点)';
    return JSON.stringify(o);
  })()`);
  let hide = {};
  try { hide = JSON.parse(hideRaw); } catch (_) {}
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { prep, items, hide };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9401 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9402 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err); process.exit(0); }
console.log('  准备: ' + o.prep);
console.log(`  窄屏 matchMedia(max-width:720px) = ${o.hide.mq}`);
console.log('');
console.log('  容器            存在  可见  原生条sbW  能滚  外壳  热区  热区宽  判定');
for (const k of Object.keys(o.items)) {
  const v = o.items[k];
  if (v.err) { console.log(`  ${k.padEnd(14)}  错误: ${v.err}`); continue; }
  if (!v.exists) { console.log(`  ${k.padEnd(14)}  否`); continue; }
  let verdict;
  if (!v.visible) verdict = '(元素不可见, 本分区量不到)';
  else if (v.bandLive) verdict = 'A 有热区, 容差大';
  else if (v.sbW > 0.5) verdict = 'B 只有原生条, 容差约 3px';
  else verdict = 'C 条被隐藏, 无条可拖';
  console.log(`  ${k.padEnd(14)}  是    ${v.visible ? '是' : '否'}    ${String(v.sbW).padStart(6)}   `
    + `${v.canScroll ? '是' : '否'}    ${v.hasWrap ? '有' : '无'}    ${v.hasBand ? '有' : '无'}   `
    + `${v.bandW === null ? '  -' : String(v.bandW).padStart(5)}   ${verdict}`);
}
console.log('');
console.log('  隐藏档抽查(应为 0):');
for (const k of Object.keys(o.hide)) {
  if (k === 'mq' || k === 'bandRule') continue;
  const v = o.hide[k];
  console.log(`    ${k.padEnd(12)} ${v.exists === false ? '不存在' : 'sbW=' + v.sbW + ' 可见=' + v.visible}`);
}
console.log(`  .sp-barhit 的 computed display = ${o.hide.bandRule}`);
