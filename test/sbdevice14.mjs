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

/* 三档, 不再是"保留 4 项 / 隐藏 10 项"两档 (2026-12-11 二次定案):
     NATIVE 2 项: 原生条, 应 > 0      -- .ov-submenu / #moreMenu, 用户明确排除在整改外
     DRAWN  2 项: 自绘条, 原生应 ~0   -- 两个文本区, 由 .sp-sb 接管
     HIDE  10 项: 无条, 应 ~0
   ⚠ DRAWN 那两项以前在 KEEP 里断言"应 > 0", 现在反过来了: 自绘的前提就是
     把原生条彻底关掉(width:0 + scrollbar-width:none). 断言不跟着改会假红. */
const NATIVE = [
  { id: 'moreMenu', cls: '', label: '手机 ☰ 菜单' },
  { id: 'ovsub', cls: 'ov-submenu', label: '灯箱字幕菜单' },
];
const DRAWN = [
  { id: 'spLogText', cls: 'sp-log', label: '运行日志文本区' },
  { id: 'spAuditText', cls: 'sp-log', label: '管理审计文本区' },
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

  /* ---- 原生条 2 项 ---- */
  host.appendChild(mk('div', '', 'moreMenu'));
  host.appendChild(mk('div', 'ov-submenu', '', 'width:240px'));

  /* ---- 自绘条 2 项 ----
     ⚠ 必须包一层外壳再调 spBarAttach: spBarAttach 是把 .sp-sb 挂到
        pre.parentNode 上的, 直接挂在 host 上的话两个 pre 会共用一个父节点,
        第二个的条会盖掉第一个. 真实页面里 #spLogText 与 #spAuditText 各有
        自己的父容器(#spLogBody / #spAuditBox), 这里照那个层级复刻.
     ⚠ 条是 spBarAttach 建的, 不是 CSS 建的 -- 不调它就验不到"自绘条在不在".
        早先只量原生 sbW 时漏了这一步, 结果报"自绘条=无"的假红.
     ⚠⚠ 真实页面上 #spLogText / #spAuditText **已经存在**(打开过设置页就有).
        直接再注入一个同 id 的元素会造成重复 id, 而 getElementById 只会返回
        文档里**先出现的**那个 -- 也就是真实元素, 不是我们注入的. 实测踩过:
        注入后量到"能滚=false", 因为量的是被隐藏的真实元素.
        所以注入前先把真实元素临时摘下, 量完再放回去. */
  const parked = [];
  ['spLogText', 'spAuditText'].forEach(function(id){
    var real = document.getElementById(id);
    if (real && real.parentNode) {
      parked.push({ el: real, parent: real.parentNode, next: real.nextSibling });
      real.parentNode.removeChild(real);
    }
  });
  window.__parked = parked;

  ['spLogText', 'spAuditText'].forEach(function(id){
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;display:block';
    wrap.appendChild(mk('pre', 'sp-log', id));
    host.appendChild(wrap);
  });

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
  var out = { native: [], drawn: [], hide: [], ua: navigator.userAgent };
  /* 原生条那一档: .ov-submenu / #moreMenu, 应 > 0 */
  ['moreMenu'].forEach(function(id){
    var e = document.getElementById(id);
    if (e) out.native.push({ id: id, sbW: sbW(e), canScroll: e.scrollHeight > e.clientHeight + 1 });
  });
  var ovs = document.querySelector('.ov-submenu');
  if (ovs) out.native.push({ id: 'ovsub', sbW: sbW(ovs), canScroll: ovs.scrollHeight > ovs.clientHeight + 1 });

  /* 自绘条那一档: 两个文本区, 原生应 ~0.
     先调 spBarAttach 把条建出来, 否则 hasBar 恒为 false (假红).
     ⚠ 把异常吞掉会让失败变成"自绘条=无"这种哑症状, 所以这里记下 err. */
  ['spLogText', 'spAuditText'].forEach(function(id){
    var e = document.getElementById(id);
    if (!e) return;
    var attachErr = null;
    if (typeof spBarAttach === 'function') {
      try { spBarAttach(e); } catch (ex) { attachErr = String(ex && ex.message || ex); }
    } else {
      attachErr = 'spBarAttach 不是函数';
    }
    var wrap = e.parentNode;
    var bar = wrap ? wrap.querySelector(':scope > .sp-sb') : null;
    var preR = e.getBoundingClientRect();
    var barR = bar ? bar.getBoundingClientRect() : null;
    out.drawn.push({
      id: id,
      sbW: sbW(e),
      canScroll: e.scrollHeight > e.clientHeight + 1,
      hasBar: !!bar,
      barW: barR ? Math.round(barR.width * 10) / 10 : null,
      /* ⚠ 这两条是 2026-12-12 补的: 只验"条在不在"会漏掉"条的位置尺寸不对".
         用户截图指认过 -- 条上下越出文本区伸进按钮行, 因为定位参考错选成了
         #spLogBody(高 542) 而不是 pre(高 363). 那时 barH 非零, 条也在,
         "条在不在"的断言全绿, 问题却实实在在.
         所以必须把 barH 与 preCH 放在一起比: 差超过 2px 就是定位参考选错了. */
      preH: Math.round(preR.height * 10) / 10,
      barH: barR ? Math.round(barR.height * 10) / 10 : null,
      barTopDelta: barR ? Math.round((barR.top - preR.top) * 10) / 10 : null,
      wrapTag: wrap ? wrap.tagName + '.' + (wrap.className || '') : null,
      err: attachErr
    });
  });

  var sels = ['.sp-menu[data-ov]', '.sp-adlg .bd', '.cov-scroll', '.sp-dlg .bd',
              '.sp-ubox', '.sp-nav', '.vmenu.dp-panel', '.ov-link',
              '#vChoose .vc-card', '#vChoose .vc-audio'];
  sels.forEach(function(s){
    var e = document.querySelector(s);
    if (!e) { out.hide.push({ sel: s, err: 'miss' }); return; }
    out.hide.push({ sel: s, sbW: sbW(e), canScroll: e.scrollHeight > e.clientHeight + 1 });
  });

  host.remove();
  /* 把真实元素放回原位. 不放回去的话, 本脚本跑完后设置页上的日志/审计文本区
     就永久消失了, 后续套件(以及用户)会看到一个缺了文本区的页面. */
  (window.__parked || []).forEach(function(p){
    try { p.parent.insertBefore(p.el, p.next); } catch (_) {}
  });
  window.__parked = null;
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
  console.log('  原生条 2 项 (应 > 0):');
  for (const k of NATIVE) {
    const x = r.native.find((y) => y.id === k.id);
    if (!x) { console.log('    [XX] ' + k.label + ' 缺失'); bad++; continue; }
    const ok = x.sbW > TOL && x.canScroll;
    if (!ok) bad++;
    console.log(`    ${ok ? '[OK]' : '[XX]'} ${k.label.padEnd(16)} sbW=${x.sbW} 能滚=${x.canScroll}`);
  }
  console.log('  自绘条 2 项 (原生应 ~0, 条在, 且条高与 pre 高对齐):');
  for (const k of DRAWN) {
    const x = r.drawn.find((y) => y.id === k.id);
    if (!x) { console.log('    [XX] ' + k.label + ' 缺失'); bad++; continue; }
    /* 三件事都要成立:
         1. 原生条关干净      sbW ~= 0
         2. 自绘条建出来了     hasBar
         3. 条高与 pre 高对齐  这是 2026-12-12 补的: 只验 1+2 会漏掉
            "定位参考选错"那一类 -- 条在, 非零, 但上下越出文本区.
            容差 2px: pre 有 border-top:1px, 加上 DPR 3.5 的取整残差,
            实测稳定差 1.1~1.6. */
    const hOk = typeof x.barH === 'number' && typeof x.preH === 'number'
      && Math.abs(x.barH - x.preH) <= 2;
    const topOk = typeof x.barTopDelta === 'number' && Math.abs(x.barTopDelta) <= 2;
    const ok = x.sbW <= TOL && x.canScroll && x.hasBar && hOk && topOk;
    if (!ok) bad++;
    console.log(`    ${ok ? '[OK]' : '[XX]'} ${k.label.padEnd(16)} 原生sbW=${x.sbW} `
      + `条宽=${x.barW} 条高=${x.barH} pre高=${x.preH} 顶差=${x.barTopDelta}`
      + (hOk ? '' : '  [条高与pre高不符]')
      + (topOk ? '' : '  [条顶与pre顶不齐]')
      + (x.err ? '  err=' + x.err : ''));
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

/* ⚠ 两个引擎同一时刻只有一个能前台. 后台那个的 spShowSec / 轮询会超时,
   量出来是"自绘条=无"这种哑失败 -- 那不是产品问题, 是设备限制.
   所以支持只测一个: node test/sbdevice14.mjs chrome|via */
const only = (process.argv[2] || '').toLowerCase();
let total = 0;
if (only !== 'chrome') total += report(via, 'Via (WebView 124)');
if (only !== 'via') total += report(chr, 'Chrome 156');
console.log('\n合计失败项: ' + total);
if (!only) {
  console.log('提示: 不指定引擎时两个都测, 但只有前台那个的数据可信.');
  console.log('      后台引擎若报"自绘条=无 / TIMEOUT", 先 am start 把它拉到前台再跑.');
}
process.exitCode = total ? 1 : 0;
