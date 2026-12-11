/* 真机全量核对: 4 项保留 + 10 项隐藏 (2026-12-11 定案)

   用户最终要求: 移动端只有 4 项显示滚动条, 其余全部隐藏 / 不占位.
     保留(4): .ov-submenu / #moreMenu / #spLogText / #spAuditText
     隐藏(10): 其余所有滚动容器

   为什么要在真机跑: Chrome 156 与 Via/WebView 124 对 scrollbar-width 的支持不同,
   headless 只能模拟前者. 真机上要确认两个引擎都是"4 项可见 / 其余 0 占位".

   做法: 在项目页里注入全部 14 个容器(带真实类名/id), 量 offsetWidth-clientWidth.
   注入而不是走业务渲染: 那 10 个隐藏容器多数要造业务状态才出现(踩过),
   而这里验的是 CSS 规则命中, 不是业务渲染.

   用法: node test/sbdevice14.mjs
   前置: emulator-5554 已 boot; adb reverse tcp:8787; 项目页已打开
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdevice14.mjs)');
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

const KEEP = [
  { id: 'spLogText', cls: 'sp-log', label: '运行日志文本区' },
  { id: 'spAuditText', cls: 'sp-log', label: '管理审计文本区' },
  { id: 'moreMenu', cls: '', label: '手机 ☰ 菜单' },
  { id: 'ovsub', cls: 'ov-submenu', label: '灯箱字幕菜单' },
];
const HIDE = [
  { sel: '.sp-menu', attr: 'data-ov', label: '隐藏名单弹窗' },
  { sel: '.sp-adlg .bd', label: '添加浮层内容区' },
  { sel: '.cov-scroll', label: '封面名单滚动区' },
  { sel: '.sp-dlg .bd', label: '目录选择浮层' },
  { sel: '.sp-ubox', label: '用户 chips 区' },
  { sel: '.sp-nav', label: '侧栏 3 列浮层' },
  { sel: '.vmenu.dp-panel', label: '详情面板浮层' },
  { sel: '.ov-link', label: '复制链接面板' },
  { sel: '#vChoose .vc-card', label: '音轨选择外层' },
  { sel: '#vChoose .vc-audio', label: '音轨列表' },
];

/* 注入 14 个容器, 全部钉高度 + 塞溢出内容, 保证真的出滚动条 */
const INJECT = `(function(){
  var old = document.getElementById('__d14');
  if (old) old.remove();
  var host = document.createElement('div');
  host.id = '__d14';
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

  /* ---- 保留 4 项 ---- */
  host.appendChild(mk('pre', 'sp-log', 'spLogText'));
  host.appendChild(mk('pre', 'sp-log', 'spAuditText'));
  host.appendChild(mk('div', '', 'moreMenu'));
  host.appendChild(mk('div', 'ov-submenu', '', 'width:240px'));

  /* ---- 隐藏 10 项: 按真实层级包父节点(后代选择器必须保留祖先) ---- */
  var m = mk('div', 'sp-menu', '');
  m.setAttribute('data-ov', '1');
  host.appendChild(m);

  var adlg = document.createElement('div');
  adlg.className = 'sp-adlg'; adlg.style.display = 'block';
  adlg.appendChild(mk('div', 'bd', ''));
  host.appendChild(adlg);

  var card = document.createElement('div');
  card.className = 'sp-card'; card.style.display = 'block';
  card.appendChild(mk('div', 'cov-scroll', ''));
  host.appendChild(card);

  var dlg = document.createElement('div');
  dlg.className = 'sp-dlg'; dlg.style.display = 'block';
  dlg.appendChild(mk('div', 'bd', ''));
  host.appendChild(dlg);

  host.appendChild(mk('div', 'sp-ubox', ''));
  host.appendChild(mk('nav', 'sp-nav show', ''));
  host.appendChild(mk('div', 'vmenu dp-panel', ''));

  var rel = document.createElement('div');
  rel.style.cssText = 'position:relative;height:400px';
  rel.appendChild(mk('div', 'ov-link', ''));
  host.appendChild(rel);

  var vc = document.createElement('div');
  vc.id = 'vChoose'; vc.className = 'show'; vc.style.cssText = 'display:block';
  var vcard = document.createElement('div');
  vcard.className = 'vc-card'; vcard.style.display = 'block';
  vcard.appendChild(mk('div', 'vc-audio', ''));
  vc.appendChild(vcard);
  host.appendChild(vc);

  /* ---- 量 ----
     ⚠ 不能用 offsetWidth - clientWidth: 两者都是**取整后的整数**, 在 DPR 3.5 下
        会差 1px 以内甚至出现负数(实测 Chrome 上 -1.7). 改用 getBoundingClientRect
        的小数宽度减去 padding box 宽, 并夹到 0.
     真正稳的判据是 getComputedStyle 的 scrollbarWidth 与 ::-webkit-scrollbar 是否命中,
     但后者读不到; 所以这里用小数口径 + 夹 0, 并且允许 0.5px 容差. */
  function sbW(e){
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    var outer = e.getBoundingClientRect().width - bl - br;
    var inner = e.clientWidth;
    var d = Math.round((outer - inner) * 10) / 10;
    /* 夹到 0: 负值是取整误差, 不是真的负滚动条 */
    return d < 0 ? 0 : d;
  }
  var out = { keep: [], hide: [], ua: navigator.userAgent };
  ['spLogText','spAuditText','moreMenu'].forEach(function(id){
    var e = document.getElementById(id);
    out.keep.push({ id: id, sbW: sbW(e), canScroll: e.scrollHeight > e.clientHeight + 1 });
  });
  var ovs = document.querySelector('.ov-submenu');
  out.keep.push({ id: 'ovsub', sbW: sbW(ovs), canScroll: ovs.scrollHeight > ovs.clientHeight + 1 });

  var sels = ['.sp-menu[data-ov]', '.sp-adlg .bd', '.cov-scroll', '.sp-dlg .bd',
              '.sp-ubox', '.sp-nav', '.vmenu.dp-panel', '.ov-link',
              '#vChoose .vc-card', '#vChoose .vc-audio'];
  sels.forEach(function(s){
    var e = document.querySelector(s);
    if (!e) { out.hide.push({ sel: s, err: 'miss' }); return; }
    out.hide.push({ sel: s, sbW: sbW(e), canScroll: e.scrollHeight > e.clientHeight + 1 });
  });

  host.remove();
  return JSON.stringify(out);
})()`;

/* ⚠ 每个引擎用**独立端口**: 复用同一端口时, 第二次 forward --remove 会把
   第一次的连接也断掉, 表现为 WebSocket error 崩溃(踩过). */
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
  /* 必须挑项目页: data: URL 页面里 CSS 不加载 */
  const page = targets.find((t) => t.type === 'page' && /127\.0\.0\.1:8787/.test(t.url))
    || targets.find((t) => t.type === 'page');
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
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  let raw = null;
  try { raw = await EV(INJECT); } catch (e) { raw = null; }
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return raw ? JSON.parse(raw) : null;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];

/* ⚠ Via 里可能开着多个标签(含旧的 data: 测试页), probe 内部已优先挑 127.0.0.1:8787,
   若 Via 当前没开项目页会挑到 data: 页 -- 那种页面不加载 app.css, 量出来全是 11px(踩过). */
const via = viaSocket ? await probe(viaSocket, 9338) : null;
const chr = await probe('chrome_devtools_remote', 9339);

const report = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return 1; }
  let bad = 0;
  /* ⚠ 容差 0.5px: DPR 3.5 下 getBoundingClientRect 与 clientWidth(整数) 之间
     有取整残差, 实测稳定出现 0.3. 0.3 不是"占了 0.3px 滚动条", 是 1/3.5=0.286
     的取整误差. 真实占位要么是 0(隐藏), 要么是 8/11(保留), 差得很开, 不会误判. */
  const TOL = 0.5;
  console.log('  保留 4 项 (应 > 0):');
  for (const k of KEEP) {
    const x = r.keep.find((y) => y.id === k.id);
    if (!x) { console.log('    [XX] ' + k.label + ' 缺失'); bad++; continue; }
    const ok = x.sbW > TOL && x.canScroll;
    if (!ok) bad++;
    console.log(`    ${ok ? '[OK]' : '[XX]'} ${k.label.padEnd(16)} sbW=${x.sbW} 能滚=${x.canScroll}`);
  }
  console.log('  隐藏 10 项 (应 ~= 0):');
  for (let i = 0; i < HIDE.length; i++) {
    const x = r.hide[i];
    if (!x || x.err) { console.log('    [XX] ' + HIDE[i].label + ' 缺失'); bad++; continue; }
    const ok = x.sbW <= TOL;
    if (!ok) bad++;
    console.log(`    ${ok ? '[OK]' : '[XX]'} ${HIDE[i].label.padEnd(16)} sbW=${x.sbW}`);
  }
  return bad;
};

let total = 0;
total += report(via, 'Via (WebView 124)');
total += report(chr, 'Chrome 156');
console.log('\n合计失败项: ' + total);
process.exitCode = total ? 1 : 0;
