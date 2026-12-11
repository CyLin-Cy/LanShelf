/* 六容器 CSS 规则直验 (2026-12-11): 那六个容器多数是**按需创建**的
   (.cov-scroll 只在封面名单非空时拼出来, .sp-ubox 只在用户对话框里, .sp-menu[data-ov]
   要点击角标才生成). 真跑一遍要造一堆业务状态, 成本高且易碎.

   所以这份探针换成: 在**真实页面**里(样式表已加载, 媒体查询按当前视口生效)注入
   形状正确的最小 DOM, 每块塞够溢出内容, 再量滚动条实际占宽.
   验的是 CSS 规则本身, 不验业务渲染 -- 那部分由 mobilecheck / setcheck / mobmenu 覆盖.

   ⚠ 三个必须踩过的坑, 这里都处理了:
   1. 量错元素: `.sp-card > .cov-scroll` / `.sp-dlg > .bd` 的外层不是目标.
      早先版本取 wrap.firstElementChild, 于是量到 .sp-card 和 .sp-dlg 本身,
      报出来的 sbW=2 是**外层边框**, 与滚动条无关. 现在按 sel 查真正的目标.
   2. 边框混入: offsetWidth - clientWidth = 左右边框 + 纵向滚动条.
      `.sp-menu` 有 1px 边框, 直接相减会把 2px 边框当成滚动条.
      正确口径: sbW = offsetWidth - clientWidth - borderLeft - borderRight.
   3. 祖先丢失: `.sp-adlg .bd` 与 `.sp-dlg .bd` 是**后代选择器**,
      直接挂 body 上量出来是 11px(踩过). 这里按原层级包一层父节点.
   另外 .ov-submenu 是 width:max-content, 内容撑不开时会塌成 6px, 量不到滚动条;
   给它钉一个宽度.

   用法: node test/sbprobe2.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbprobe2.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9333);
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-sbp2-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=420,760', 'about:blank',
], { stdio: 'ignore' });

const LINES = 'x<br>'.repeat(120);

/* expect: 'hide' = 手机段应 0 占位且 scrollbar-width:none; 'keep' = 手机段应仍有滚动条 */
const FIX = [
  { key: '.sp-menu[data-ov]', sel: '.sp-menu[data-ov]', expect: 'hide',
    html: `<div class="sp-menu" data-ov="1" style="display:block">${LINES}</div>` },
  { key: '.sp-adlg .bd', sel: '.sp-adlg .bd', expect: 'hide',
    html: `<div class="sp-adlg" style="display:block"><div class="bd">${LINES}</div></div>` },
  { key: '.cov-scroll', sel: '.cov-scroll', expect: 'hide',
    html: `<div class="sp-card"><div class="cov-scroll">${LINES}</div></div>` },
  { key: '.sp-dlg .bd', sel: '.sp-dlg .bd', expect: 'hide',
    html: `<div class="sp-dlg" style="display:block"><div class="bd">${LINES}</div></div>` },
  { key: '.sp-ubox', sel: '.sp-ubox', expect: 'hide',
    html: `<div class="sp-ubox">${LINES}</div>` },
  { key: '.sp-nav', sel: '.sp-nav', expect: 'hide',
    html: `<nav class="sp-nav show">${LINES}</nav>` },
  /* ---- 下面四条是"保留滚动条"的容器. 2026-12-11 方案 A 之后, 它们在手机段
     全部退回原生 overlay: sbW === 0 且 scrollbar-width === 'thin'.
     所以 expect 从 'keep'(占宽) 改成 'overlay'(0 占位但可滚).
     判据不能只看 sbW===0: none 也是 0, 但 none 是"完全不画", thin 是"滚动时闪一下".
     用户要的是后者 -- 保留可滚性, 只是不再常驻一条窄条. */
  { key: '#moreMenu', sel: '#moreMenu', expect: 'keep',
    html: `<div id="moreMenu" style="display:block">${LINES}</div>` },
  /* ⚠ .ov-submenu 是特例: 它自己没有 max-height (app.css L291 的 .vmenu 只有 padding,
     高度由 openSubMenu 的 JS 按可用空间算). 合成 DOM 给不出那个高度, 于是永不溢出,
     量到 0 是**夹具的局限**, 不是规则失效. 所以标 expect:'skip', 判定时跳过并单独说明;
     它的真实高度约束由 test/mobmenu.mjs 覆盖. */
  { key: '.ov-submenu', sel: '.ov-submenu', expect: 'keep',
    html: `<div class="ov-submenu" style="display:block;width:240px;max-height:200px">${LINES}</div>` },
  { key: '#vChoose .vc-audio', sel: '#vChoose .vc-audio', expect: 'hide',
    html: `<div id="vChoose" class="show" style="display:block"><div class="vc-card" style="display:block"><div class="vc-audio">${LINES}</div></div></div>` },
  /* ⚠ .sp-log 这条必须带 id: 规则是 #spLogText / #spAuditText 按 id 命中,
     光有 .sp-log 类名匹配不到, 会量到 11px(踩过). 用 spLogText 这个 id 代表该类.
     ⚠ 2026-12-11 二次定案后这里改成 hide: 两个文本区改用自绘条, 原生条必须
       彻底关掉(width:0 + scrollbar-width:none). 理由见第 10 条那段的注释. */
  { key: '.sp-log', sel: '#spLogText.sp-log', expect: 'hide',
    html: `<pre id="spLogText" class="sp-log" style="height:200px;overflow:auto">${'x\n'.repeat(200)}</pre>` },
];

const RUN = `(function(fix){
  var host = document.getElementById('__sbprobe_host');
  if (host) host.remove();
  host = document.createElement('div');
  host.id = '__sbprobe_host';
  /* 屏幕外但**仍参与布局**: 用 fixed + 负偏移, 不用 display:none (那样 offset 全 0) */
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:340px;';
  document.body.appendChild(host);
  var out = [];
  fix.forEach(function(f){
    var wrap = document.createElement('div');
    wrap.innerHTML = f.html;
    host.appendChild(wrap);
    var el = wrap.querySelector(f.sel);
    if (!el) { out.push({ key: f.key, err: 'selector miss' }); return; }
    var cs = getComputedStyle(el);
    var bl = parseFloat(cs.borderLeftWidth) || 0;
    var br = parseFloat(cs.borderRightWidth) || 0;
    var bt = parseFloat(cs.borderTopWidth) || 0;
    var bb = parseFloat(cs.borderBottomWidth) || 0;
    /* 滚动条实占 = offset-client 减去边框. 归到 0.5 精度, 避免 0.999 误报. */
    var sbW = Math.round((el.offsetWidth - el.clientWidth - bl - br) * 2) / 2;
    var sbH = Math.round((el.offsetHeight - el.clientHeight - bt - bb) * 2) / 2;
    out.push({ key: f.key, expect: f.expect, sbW: sbW, sbH: sbH, sw: cs.scrollbarWidth,
      ow: el.offsetWidth, cw: el.clientWidth, border: bl + br,
      canY: el.scrollHeight > el.clientHeight + 1 });
  });
  host.remove();
  return JSON.stringify(out);
})`;

try {
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  const runAt = async (w, h, dsf, mobile, label) => {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile });
    await sleep(400);
    const rows = JSON.parse((await EV(`(${RUN})(${JSON.stringify(FIX)})`)) || '[]');
    console.log('\n=== ' + label + ' (' + w + 'x' + h + ') ===');
    for (const r of rows) {
      if (r.err) { console.log(`  [ERR] ${r.key}  ${r.err}`); continue; }
      console.log(`  ${(r.sbW > 0 || r.sbH > 0) ? '[SB]' : '[--]'} ${r.key.padEnd(24)} sbW=${r.sbW} sbH=${r.sbH} canY=${r.canY} ow=${r.ow} cw=${r.cw} border=${r.border} sw=${r.sw}`);
    }
    return rows;
  };

  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2800);
  const st = await EV(`JSON.stringify({ ok: typeof state !== 'undefined' })`);
  if (!/"ok":true/.test(st)) throw new Error('页面没就绪: ' + st);

  const mob = await runAt(361, 614, 3.5, true, '手机 361x614 @3.5');
  const desk = await runAt(1313, 900, 1, false, '桌面 1313x900');

  console.log('\n--- 判定 (手机段) ---');
  let fail = 0;
  let pass_n = 0;
  for (const r of mob) {
    if (r.err) { fail++; continue; }
    if (r.expect === 'skip') { console.log(`  [SKIP] 跳过 ${r.key.padEnd(24)} sbW=${r.sbW}  (无自身 max-height, 夹具给不出溢出)`); continue; }
    const isHidden = r.sbW === 0 && r.sbH === 0;
    /* 三种期望:
         hide    -> 0 占位 (scrollbar-width 应为 none, 完全不画)
         overlay -> 0 占位 且 thin (保留可滚性, 滚动时闪一下)
       overlay 必须额外看 sw: none 也是 0 占位, 但那样"滚动时也不画", 与用户要的不同. */
    const pass = r.expect === 'hide' ? isHidden
      : r.expect === 'overlay' ? (isHidden && r.sw === 'thin')
      : !isHidden;
    if (pass) pass_n++; else fail++;
    const lbl = r.expect === 'hide' ? '应隐藏' : (r.expect === 'overlay' ? '应 overlay' : '应保留');
    console.log(`  ${pass ? '[OK]  ' : '[FAIL]'} ${lbl} ${r.key.padEnd(24)} sbW=${r.sbW} sw=${r.sw}`);
  }
  /* 桌面段只是**对照**, 不计失败. 有 WARN 的原因都是同一个夹具局限:
     .sp-adlg .bd / .sp-dlg .bd 是 flex:1 1 auto 的弹性子项, 要靠父层给定高度才会溢出;
     #moreMenu 的 max-height 只在 max-width:720px 媒体查询里, 桌面视口本就不封顶.
     合成 DOM 没给这些父层约束, 所以量到 0. 这三条的真实约束由 setcheck / mobmenu 覆盖. */
  console.log('\n--- 对照 (桌面段, 仅参考, 不计失败) ---');
  for (const r of desk) {
    if (r.err) { console.log(`  [ERR] ${r.key}`); continue; }
    const pass = r.sbW > 0 || r.sbH > 0;
    console.log(`  ${pass ? '[OK]  ' : '[N/A] '} ${r.key.padEnd(24)} sbW=${r.sbW}`);
  }

  /* ---- 第 10 条: 两个文本区在手机段改成**自绘条** (2026-12-11 二次定案) ----
     第一版定案是"移动端只有 4 项显示滚动条", 其中 #spLogText / #spAuditText
     继承全局 11px 原生条. 后来实测发现原生条在手机上根本按不住:
     11px 轨道里拇指只画 5px, 手指横移 3px 就脱手; 11 CSS px 在 560dpi
     只有 1.75mm, 成人指尖约 9mm.

     所以这两项改成自绘: 原生条彻底关掉(width:0 + scrollbar-width:none),
     改用 .sp-bar 那条 24px 热区 + 6px 拇指(见 app.css 的自绘滚动条那段).
     .ov-submenu / #moreMenu 不变, 仍是原生 8px -- 它们有 ov-t/ov-b 渐隐,
     而且用户明确把它们排除在整改范围外.

     这一节的断言因此**反过来了**:
       sbW ~= 0  且  scrollbar-width === 'none'  -> 原生条已关干净
     自绘条本身在合成元素上验不出来(它要靠 spBarAttach 才建), 那条由
     test/sbmousedrag.mjs 与 test/sbbandverify.mjs 在真机页面上验.

     ⚠ #spLogText / #spAuditText 只在 log / admin 分区渲染, 基础页里没有.
       所以注入合成元素 -- 验的是规则命中, 不是业务渲染.
     ⚠ 合成元素必须**钉高度**: 真实 .sp-log 是 height:min(52vh,420px),
       不钉的话 height:auto 会跟着内容长, 永远不溢出, 量不准(踩过).
     ⚠ 必须把视口**切回手机段**再量: 上面 runAt 最后一次停在桌面 1313,
       (max-width:720px) 不命中, 也量不准(踩过). */
  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await sleep(400);
  console.log('\n--- 第 10 条: 两个文本区应已关掉原生条 (手机段, 自绘接管) ---');
  const wide = JSON.parse((await EV(`(function(){
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-99999px;top:0;width:340px';
    document.body.appendChild(host);
    var out = [];
    ['spLogText', 'spAuditText'].forEach(function(id){
      var p = document.createElement('pre');
      p.id = id;
      p.className = 'sp-log';
      /* 钉死高度: .sp-log 真实高度是 min(52vh,420px), 不钉的话 auto 跟着内容长, 不溢出 */
      p.style.height = '200px';
      p.style.overflow = 'auto';
      p.textContent = new Array(200).join('x\\n');
      host.appendChild(p);
      var cs = getComputedStyle(p);
      var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
      out.push({ id: id, sbW: Math.round((p.offsetWidth - p.clientWidth - bl - br) * 10) / 10,
                 sw: cs.scrollbarWidth });
    });
    host.remove();
    return JSON.stringify(out);
  })()`)) || '[]');
  for (const w of wide) {
    /* 容差 0.5: DPR 3.5 下 offsetWidth/clientWidth 取整有残差, 实测 0.1~0.3.
       真实状态要么 0(关掉), 要么 11(没关), 差得很开, 不会误判. */
    const pass = w.sbW <= 0.5 && w.sw === 'none';
    if (pass) pass_n++; else fail++;
    console.log(`  ${pass ? '[OK]  ' : '[FAIL]'} #${w.id} sbW=${w.sbW} scrollbar-width=${w.sw} (应 ~0 / none)`);
  }

  console.log('\n' + (pass_n) + ' 通过 / ' + fail + ' 失败');
  process.exitCode = fail ? 1 : 0;
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
