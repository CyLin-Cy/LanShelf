/* 重测: Via 与 Chrome 的滚动条到底差在哪 (2026-12-11)

   背景: 本会话早先的结论说"Via/WebView 124 不支持 scrollbar-width, 所以方案 A
   在 Via 上失效". 但那个结论是在**登录页**上量的 -- 当时 Via 撞了墙 1,
   /app.css 返回 401, 页面里根本没有本项目的样式, 量到的 0 是"没有 app.css"而不是
   "不支持标准属性". 后来过了墙重测, Via 的 #spLogText 也是 sbW=11.

   所以现在必须把下面几件事逐条重测, 一条都不许沿用旧结论:

     1. CSS.supports('scrollbar-width','thin') 在两个引擎上到底是不是 true
     2. 真实设置页里, 保留的 4 项 sbW 各是多少
     3. 隐藏名单里的容器 sbW 各是多少(应 0)
     4. 在真实页面上**现场注入**三种写法, 量各自占宽:
          ::-webkit-scrollbar{width:0}    /  width:3px  /  scrollbar-width:thin
        这条要在**项目页**里做, 不能用 data: 页 -- 只有项目页带着真实的 app.css.

   ⚠ 与旧脚本的关键差别: 旧脚本用 data: URL 自建页面, 那是个没有 app.css 的
     干净环境, 结论不能直接套到项目页上. 这里全部在真实页面上做.
   ⚠ 凭据从 LS_USER / LS_PASS 读, 文件里没有字面量.

   用法: LS_USER=<账号> LS_PASS=<密码> node test/sbviawhy3.mjs chrome|via
   前置: emulator-5554 已 boot; 该引擎在前台开着 http://<局域网IP>:8787/settings
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviawhy3.mjs)');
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

/* 第一步: 过两道墙 + 打开运行日志分区, 然后把日志/审计两个 pre 都造出来.
   审计 pre 要切到 admin 分区才有, 所以两个分区各走一遍. */
const PREP = `(async function(){
  var log = [];
  var U = ${JSON.stringify(USER)}, P = ${JSON.stringify(PASS)};
  if (typeof spLogin === 'function' && (!SP.admin) && U && P) {
    try { await spLogin(U, P); log.push('login-ok'); } catch (e) { return 'login-err:' + e.message; }
    if (typeof spLoadConfig === 'function') await spLoadConfig();
    log.push('admin=' + SP.admin);
  }
  if (typeof spApplySec !== 'function') return 'no-spApplySec';
  spApplySec('log'); spShowSec('log');
  await new Promise(function(r){ setTimeout(r, 2000); });
  log.push('logPre=' + !!document.getElementById('spLogText'));
  return log.join(',');
})()`;

/* 第二步: 全量测量. 在真实页面上做, app.css 已加载. */
const MEASURE = `(function(){
  function sbW(e){
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    var outer = e.getBoundingClientRect().width - bl - br;
    var d = Math.round((outer - e.clientWidth) * 10) / 10;
    return d < 0 ? 0 : d;
  }
  var out = {
    ua: navigator.userAgent,
    href: location.href,
    sheets: document.styleSheets.length,
    supports: {
      thin: (typeof CSS !== 'undefined' && CSS.supports) ? CSS.supports('scrollbar-width', 'thin') : 'no-CSS',
      none: (typeof CSS !== 'undefined' && CSS.supports) ? CSS.supports('scrollbar-width', 'none') : 'no-CSS',
      color: (typeof CSS !== 'undefined' && CSS.supports) ? CSS.supports('scrollbar-color', 'auto') : 'no-CSS'
    },
    keep: {},
    hide: {}
  };

  /* ---- 保留 4 项 (真实页面上的元素) ---- */
  var lg = document.getElementById('spLogText');
  if (lg) out.keep.spLogText = { sbW: sbW(lg), sw: getComputedStyle(lg).scrollbarWidth,
    canScroll: lg.scrollHeight > lg.clientHeight + 1,
    wrap: lg.parentNode && lg.parentNode.className };
  var au = document.getElementById('spAuditText');
  if (au) out.keep.spAuditText = { sbW: sbW(au), sw: getComputedStyle(au).scrollbarWidth,
    canScroll: au.scrollHeight > au.clientHeight + 1 };
  var mm = document.getElementById('moreMenu');
  if (mm) out.keep.moreMenu = { sbW: sbW(mm), sw: getComputedStyle(mm).scrollbarWidth };
  var ovs = document.querySelector('.ov-submenu');
  if (ovs) out.keep.ovsub = { sbW: sbW(ovs), sw: getComputedStyle(ovs).scrollbarWidth };

  /* ---- 隐藏名单: 在真实页面上现场造, 带真实类名/层级 ---- */
  var host = document.createElement('div');
  host.id = '__m3';
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:340px';
  document.body.appendChild(host);
  var rows = new Array(120).join('x<br>');
  function mk(tag, cls, id, extra){
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (id) e.id = id;
    e.style.cssText = 'height:180px;overflow:auto;display:block;' + (extra || '');
    e.innerHTML = rows;
    return e;
  }
  var m = mk('div', 'sp-menu', ''); m.setAttribute('data-ov', '1'); host.appendChild(m);
  var adlg = document.createElement('div'); adlg.className = 'sp-adlg'; adlg.style.display = 'block';
  adlg.appendChild(mk('div', 'bd', '')); host.appendChild(adlg);
  var card = document.createElement('div'); card.className = 'sp-card'; card.style.display = 'block';
  card.appendChild(mk('div', 'cov-scroll', '')); host.appendChild(card);
  var dlg = document.createElement('div'); dlg.className = 'sp-dlg'; dlg.style.display = 'block';
  dlg.appendChild(mk('div', 'bd', '')); host.appendChild(dlg);
  host.appendChild(mk('div', 'sp-ubox', ''));
  host.appendChild(mk('nav', 'sp-nav show', ''));
  host.appendChild(mk('div', 'vmenu dp-panel', ''));
  var rel = document.createElement('div'); rel.style.cssText = 'position:relative;height:400px';
  rel.appendChild(mk('div', 'ov-link', '')); host.appendChild(rel);
  var vc = document.createElement('div'); vc.id = 'vChoose'; vc.className = 'show';
  vc.style.cssText = 'display:block';
  var vcard = document.createElement('div'); vcard.className = 'vc-card'; vcard.style.display = 'block';
  vcard.appendChild(mk('div', 'vc-audio', '')); vc.appendChild(vcard); host.appendChild(vc);

  ['.sp-menu[data-ov]', '.sp-adlg .bd', '.cov-scroll', '.sp-dlg .bd', '.sp-ubox',
   '.sp-nav', '.vmenu.dp-panel', '.ov-link', '#vChoose .vc-card', '#vChoose .vc-audio']
    .forEach(function(s){
      var e = document.querySelector(s);
      out.hide[s] = e ? { sbW: sbW(e), sw: getComputedStyle(e).scrollbarWidth } : { err: 'miss' };
    });
  host.remove();

  /* ---- 现场注入三种写法, 量各自占宽 ----
     必须在项目页里做: 这样全局 ::-webkit-scrollbar{width:11px} 是真实生效的,
     才看得出"覆盖成 0 / 3px"到底有没有把 classic 改掉. */
  var st = document.createElement('style');
  st.textContent = [
    '#__p1::-webkit-scrollbar{width:0;height:0}',
    '#__p2::-webkit-scrollbar{width:3px;height:3px}',
    '#__p3{scrollbar-width:thin}',
    '#__p4{scrollbar-width:none}'
  ].join('\\n');
  document.head.appendChild(st);
  var probeHost = document.createElement('div');
  probeHost.style.cssText = 'position:fixed;left:-99999px;top:0;width:200px';
  document.body.appendChild(probeHost);
  var probes = {};
  [['__p1','webkit width:0'], ['__p2','webkit width:3px'],
   ['__p3','scrollbar-width:thin'], ['__p4','scrollbar-width:none']].forEach(function(x){
    var e = document.createElement('div');
    e.id = x[0];
    e.style.cssText = 'height:100px;overflow:auto';
    e.innerHTML = new Array(80).join('x<br>');
    probeHost.appendChild(e);
    probes[x[1]] = { sbW: sbW(e), sw: getComputedStyle(e).scrollbarWidth };
  });
  /* 对照: 完全不写任何滚动条规则 */
  var e5 = document.createElement('div');
  e5.style.cssText = 'height:100px;overflow:auto';
  e5.innerHTML = new Array(80).join('x<br>');
  probeHost.appendChild(e5);
  probes['(无规则)'] = { sbW: sbW(e5), sw: getComputedStyle(e5).scrollbarWidth };
  probeHost.remove();
  st.remove();
  out.probes = probes;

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
  const raw = await EV(MEASURE);
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { prep, raw };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9391 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9392 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err); process.exit(0); }
console.log('  准备: ' + o.prep);
let m; try { m = JSON.parse(o.raw); } catch (_) { console.log('  ' + String(o.raw).slice(0, 300)); process.exit(0); }

console.log('  href=' + m.href);
console.log('  styleSheets=' + m.sheets);
console.log('  CSS.supports: thin=' + m.supports.thin + ' none=' + m.supports.none + ' color=' + m.supports.color);
console.log('  保留 4 项:');
for (const k of Object.keys(m.keep)) {
  const v = m.keep[k];
  console.log(`    ${k.padEnd(14)} sbW=${String(v.sbW).padStart(5)}  scrollbarWidth=${v.sw}`
    + (v.canScroll === undefined ? '' : '  能滚=' + v.canScroll));
}
console.log('  隐藏 10 项:');
for (const k of Object.keys(m.hide)) {
  const v = m.hide[k];
  console.log(`    ${k.padEnd(22)} sbW=${v.err ? v.err : String(v.sbW).padStart(5)}  sw=${v.sw || '-'}`);
}
console.log('  现场注入 (项目页里, 全局 11px 生效):');
for (const k of Object.keys(m.probes)) {
  const v = m.probes[k];
  console.log(`    ${k.padEnd(22)} sbW=${String(v.sbW).padStart(5)}  scrollbarWidth=${v.sw}`);
}
