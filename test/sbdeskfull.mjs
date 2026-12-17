/* 取证: 桌面端全屏态的两个文本区 (2026-12-12)

   用户报: 桌面端点[全屏 文本区]之后, 上下滚动条不见了, 鼠标滚轮也滚不动.
   "管理审计"同样.

   怀疑: spPreWrap() 给 pre 包的那层 .sp-prebox 是**无条件**包裹的, 但它的
   全部规则都写在 @media (max-width:720px) 里. 桌面端那层 div 于是完全无样式,
   默认 display:block / position:static / flex:0 1 auto.
   全屏态的高度链原来是:
       #spLogBody (flex column)
         +- .lg-bar  (flex:0 0 auto)
         +- pre      (flex:1 1 auto)   <- 直接子元素
   包一层之后变成:
       #spLogBody (flex column)
         +- .lg-bar
         +- .sp-prebox (flex:0 1 auto, 没有 flex:1)  <- 高度不撑开
              +- pre (flex:1 1 auto, 但父级高度是 0)
   于是 pre 高度塌成 0 或接近 0, 既没有滚动条也滚不动.

   本脚本在桌面视口(1313x900)下量常规态与全屏态, 两个文本区都量.
   判据: 全屏态下 pre 的 clientHeight 应接近 #spLogBody 减去工具条(44px),
        明显小于就是塌了.

   2026-12-17 追加全屏选区回归: 顶栏 .lg-bar 禁止文本选择; 日志与审计进入/退出全屏时
   先清掉已有选区 (rangeCount === 0); 全屏标题上真实鼠标拖动不得产生选区;
   正文 .sp-log 仍可用真实鼠标拖选复制; 通用重画函数 spRenderLog / spRenderAudit 不清理选区.

   用法: node test/sbdeskfull.mjs
   前置: 服务在 127.0.0.1:8787 跑着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdeskfull.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9495);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-deskfull-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--window-size=1313,900', 'about:blank',
], { stdio: 'ignore' });

let ws = null;
let id = 0;
const pend = new Map();
const cmd = (method, params) => new Promise((res) => {
  const i = ++id; pend.set(i, res);
  try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
  setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 20000);
});
const EV = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.timeout) return 'TIMEOUT';
  if (r.result && r.result.exceptionDetails) {
    return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240);
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
};

const selStatus = async () => {
  const raw = await EV(`(function(){
    var s = window.getSelection();
    return JSON.stringify({ rangeCount: s ? s.rangeCount : 0, text: s ? s.toString() : '' });
  })()`);
  try { return JSON.parse(raw); } catch (_) { return { rangeCount: -1, text: 'ERR ' + raw }; }
};
const clearSel = async () => {
  await EV(`(function(){ var s = window.getSelection(); if (s) s.removeAllRanges(); return 'ok'; })()`);
};
const mouseDrag = async (x1, y1, x2, y2) => {
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 4; i++) {
    const x = Math.round(x1 + (x2 - x1) * i / 4);
    const y = Math.round(y1 + (y2 - y1) * i / 4);
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
    await sleep(30);
  }
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
};

try {
  /* ---- 连 CDP ---- */
  let targets = null;
  for (let i = 0; i < 25 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); }
  });

  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await cmd('Page.navigate', { url: BASE + '/settings' });
  await sleep(3000);

  const mq = await EV('JSON.stringify({vw:innerWidth,mq:matchMedia("(max-width:720px)").matches})');
  console.log('  视口: ' + mq);

  /* ---- 两个分区各量一遍 ---- */
  const cases = [
    { sec: 'log', id: 'spLogText', box: 'spLogBody', big: 'lg-big', label: '运行日志' },
    { sec: 'admin', id: 'spAuditText', box: 'spAuditBox', big: 'au-big', label: '管理审计' },
  ];

  /* pad=true 时先补足内容再量.
     为什么需要: 判据里的 canScroll 要求 pre 的内容**高于**它自己的 clientHeight. 而
     "管理审计"的内容量取决于 logs/admin-audit.log 有多少条记录 -- 2026-12-13 清空配置
     重建之后只剩 1450 字符, 撑不满 855px, 于是 canScroll=false, 判成"高度链断了".
     那次真因是数据量不足, 不是高度链: 同一轮里 fill 是 95%, 高度链明明是通的.
     补内容只改 DOM 文本, 不碰服务端, 也不改 clientHeight(它由 flex 链决定) --
     正好把"高度够不够"与"内容够不够"两件事分开.
     恢复原文本由调用方负责. */
  const measure = (preId, boxId, pad) => `(function(){
    var p = document.getElementById(${JSON.stringify(preId)});
    var box = document.getElementById(${JSON.stringify(boxId)});
    if (!p) return JSON.stringify({err:'no-pre'});
    var saved = null;
    if (${pad ? 'true' : 'false'} && p.scrollHeight <= p.clientHeight + 1) {
      saved = p.textContent;
      var need = Math.ceil((p.clientHeight + 200) / 20) + 10;
      var lines = [];
      for (var i = 0; i < need; i++) lines.push('[pad] ' + (i + 1) + ' 行, 用于把内容补到可滚');
      p.textContent = lines.join('\\n');
    }
    var w = p.parentNode;
    var c = getComputedStyle(w), pc = getComputedStyle(p);
    var pr = p.getBoundingClientRect();
    var wr = w.getBoundingClientRect();
    return JSON.stringify({
      wrapCls: w.className,
      wrapDisplay: c.display, wrapFlex: c.flex, wrapH: Math.round(wr.height*10)/10,
      preH: Math.round(pr.height*10)/10,
      preCH: p.clientHeight, preSH: p.scrollHeight,
      preFlex: pc.flex, preOverflowY: pc.overflowY,
      preScrollbarWidth: pc.scrollbarWidth,
      boxH: box ? Math.round(box.getBoundingClientRect().height*10)/10 : null,
      padded: saved !== null,
      canScroll: p.scrollHeight > p.clientHeight + 1
    });
  })()`;

  let bad = 0;
  for (const cs of cases) {
    console.log(`\n  === ${cs.label} ===`);

    /* 常规态 */
    await EV(`(async function(){
      if (typeof spApplySec === 'function') { spApplySec(${JSON.stringify(cs.sec)}); spShowSec(${JSON.stringify(cs.sec)}); }
      await new Promise(function(r){ setTimeout(r, 2000); });
      return 'ok';
    })()`);
    let n = null;
    try { n = JSON.parse(await EV(measure(cs.id, cs.box, false))); } catch (_) {}
    if (!n || n.err) { console.log('    常规态: ' + JSON.stringify(n)); bad++; continue; }
    console.log(`    常规态: pre ${n.preH}px(clientH=${n.preCH}) 外壳 ${n.wrapH}px `
      + `[外壳 display=${n.wrapDisplay} flex=${n.wrapFlex}]`);
    console.log(`            pre flex=${n.preFlex} overflowY=${n.preOverflowY} `
      + `scrollbarWidth=${n.preScrollbarWidth} 能滚=${n.canScroll}`);

    /* 进入全屏: 常规态正文里已有选区时, 开关函数应先清掉旧选区再重画.
       改前这里没有 spKillSelection, Chrome 会把旧选区按文本偏移重挂到新 DOM. */
    await EV(`(async function(){
      var p = document.getElementById(${JSON.stringify(cs.id)});
      if (!p) return 'no-pre';
      var s = window.getSelection();
      if (s) {
        s.removeAllRanges();
        var r = document.createRange();
        r.selectNodeContents(p);
        s.addRange(r);
      }
      return s ? String(s.toString().length) : 'no-sel';
    })()`);
    await sleep(80);
    const beforeEnter = await selStatus();
    /* 全屏态 */
    await EV(`(async function(){
      var b = document.querySelector('[data-a="${cs.big}"]');
      if (b) b.click();
      await new Promise(function(r){ setTimeout(r, 2000); });
      return 'ok';
    })()`);
    const afterEnter = await selStatus();
    const enterOk = beforeEnter.rangeCount > 0 && beforeEnter.text.length > 0
      && afterEnter.rangeCount === 0 && !afterEnter.text;
    if (!enterOk) bad++;
    console.log(`    进入全屏: 进入前选区 ${JSON.stringify({ rangeCount: beforeEnter.rangeCount, len: beforeEnter.text.length })}`
      + ` -> 进入后 ${JSON.stringify({ rangeCount: afterEnter.rangeCount, len: afterEnter.text.length })}`
      + ` 判定: ${enterOk ? '[OK]' : '[FAIL] 进入后残留选区'}`);
    let b2 = null;
    try { b2 = JSON.parse(await EV(measure(cs.id, cs.box, true))); } catch (_) {}
    if (!b2 || b2.err) { console.log('    全屏态: ' + JSON.stringify(b2)); bad++; continue; }
    const fill = b2.boxH ? (b2.preH / b2.boxH) : 0;
    console.log(`    全屏态: pre ${b2.preH}px(clientH=${b2.preCH}) 外壳 ${b2.wrapH}px `
      + `[外壳 display=${b2.wrapDisplay} flex=${b2.wrapFlex}]`);
    console.log(`            容器 ${b2.boxH}px, pre 占比 ${Math.round(fill*100)}% `
      + `scrollbarWidth=${b2.preScrollbarWidth} 能滚=${b2.canScroll}`
      + (b2.padded ? ' (内容已补足)' : ''));
    /* 判据: 全屏态 pre 应该吃掉容器减去工具条(44)的绝大部分.
       占比 < 50% 说明高度链断了 -- 那正是用户报的现象. */
    const ok = fill > 0.5 && b2.canScroll;
    if (!ok) bad++;
    console.log(`            判定: ${ok ? '[OK]' : '[FAIL] 高度链断了, 条与滚轮都会失效'}`);

    /* 顶栏禁选; 正文仍是可选中, 不能把 user-select:none 扩大到 .sp-log. */
    let us = null;
    try {
      us = JSON.parse(await EV(`(function(){
        var bar = document.querySelector('#${cs.box} .lg-bar');
        var h = bar ? bar.querySelector('h2') : null;
        var p = document.getElementById(${JSON.stringify(cs.id)});
        return JSON.stringify({
          bar: bar ? getComputedStyle(bar).userSelect : null,
          h2: h ? getComputedStyle(h).userSelect : null,
          log: p ? getComputedStyle(p).userSelect : null
        });
      })()`));
    } catch (_) {}
    const cssOk = !!us && us.bar === 'none' && us.h2 === 'none' && us.log !== 'none';
    if (!cssOk) bad++;
    console.log(`            顶栏禁选: bar=${us && us.bar} h2=${us && us.h2} 正文=${us && us.log}`
      + ` 判定: ${cssOk ? '[OK]' : '[FAIL] 顶栏未禁选或正文被禁选'}`);

    /* 真实鼠标在标题文字上按下并拖动: 改前会起原生选区, 改后应始终为空. */
    await clearSel();
    let hr = null;
    try {
      hr = JSON.parse(await EV(`(function(){
        var h = document.querySelector('#${cs.box} .lg-bar h2');
        if (!h) return JSON.stringify({ err: 'no-h2' });
        var r = h.getBoundingClientRect();
        return JSON.stringify({
          x1: Math.round(r.left + 4),
          x2: Math.round(r.left + Math.max(12, Math.min(r.width - 4, 40))),
          y: Math.round(r.top + r.height / 2),
          w: Math.round(r.width), h: Math.round(r.height)
        });
      })()`));
    } catch (_) {}
    let dragSel = { rangeCount: -1, text: 'ERR' };
    if (hr && !hr.err && hr.w > 12) {
      await mouseDrag(hr.x1, hr.y, hr.x2, hr.y);
      dragSel = await selStatus();
    }
    const dragOk = dragSel.rangeCount === 0 && !dragSel.text;
    if (!dragOk) bad++;
    console.log(`            标题内鼠标拖动: ${JSON.stringify({ rangeCount: dragSel.rangeCount, text: dragSel.text })}`
      + ` 判定: ${dragOk ? '[OK]' : '[FAIL] 标题产生了文本选区'}`);

    /* 程序化在全屏正文上建立 Range, 再点 [退出全屏].
       标题由上面的 CSS 与真实鼠标拖动覆盖; 这里验证 JS 在重画前清掉任意存活选区.
       改前退出路径不清选区且重画 DOM, 旧选区会重挂到新页面文字上. */
    await clearSel();
    await EV(`(function(){
      var p = document.getElementById(${JSON.stringify(cs.id)});
      if (!p) return 'no-pre';
      var s = window.getSelection();
      if (!s) return 'no-sel';
      s.removeAllRanges();
      var r = document.createRange();
      r.selectNodeContents(p);
      s.addRange(r);
      return String(s.toString().length);
    })()`);
    await sleep(80);
    const beforeExit = await selStatus();
    /* 退出全屏, 别把状态留给下一个分区 */
    await EV(`(async function(){
      var ex = document.querySelector('#${cs.box} .lg-bar [data-a="${cs.big}"]') || document.querySelector('.lg-bar button[data-a$="big"]');
      if (ex) ex.click();
      await new Promise(function(r){ setTimeout(r, 1200); });
      return 'ok';
    })()`);
    const afterExit = await selStatus();
    const exitOk = beforeExit.rangeCount > 0 && beforeExit.text.length > 0
      && afterExit.rangeCount === 0 && !afterExit.text;
    if (!exitOk) bad++;
    console.log(`            退出全屏: 退出前选区 ${JSON.stringify({ rangeCount: beforeExit.rangeCount, len: beforeExit.text.length })}`
      + ` -> 退出后 ${JSON.stringify({ rangeCount: afterExit.rangeCount, len: afterExit.text.length })}`
      + ` 判定: ${exitOk ? '[OK]' : '[FAIL] 退出后残留选区'}`);

    /* 正文仍可用真实鼠标拖选复制; 同时钉住通用重画函数没有清选区. */
    await clearSel();
    let br = null;
    try {
      br = JSON.parse(await EV(`(function(){
        var p = document.getElementById(${JSON.stringify(cs.id)});
        if (!p) return JSON.stringify({ err: 'no-pre' });
        p.scrollIntoView({ block: 'center' });
        var r = p.getBoundingClientRect();
        return JSON.stringify({
          x1: Math.round(r.left + 18), x2: Math.round(r.left + 140),
          y: Math.round(r.top + Math.min(r.height - 6, 18)),
          w: Math.round(r.width), h: Math.round(r.height)
        });
      })()`));
    } catch (_) {}
    let bodySel = { rangeCount: -1, text: 'ERR' };
    if (br && !br.err && br.w > 160) {
      await sleep(250);
      await mouseDrag(br.x1, br.y, br.x2, br.y);
      bodySel = await selStatus();
    }
    const bodyOk = bodySel.rangeCount > 0 && bodySel.text.length > 0;
    if (!bodyOk) bad++;
    console.log(`            正文鼠标拖动: ${JSON.stringify({ rangeCount: bodySel.rangeCount, len: bodySel.text.length, text: bodySel.text.slice(0, 24) })}`
      + ` 判定: ${bodyOk ? '[OK]' : '[FAIL] 正文不能拖选复制'}`);
    let genericClean = null;
    try {
      genericClean = JSON.parse(await EV(`(function(){
        return JSON.stringify({
          log: String(spRenderLog).indexOf('spKillSelection') >= 0,
          audit: String(spRenderAudit).indexOf('spKillSelection') >= 0
        });
      })()`));
    } catch (_) {}
    const genericOk = !!genericClean && genericClean.log === false && genericClean.audit === false;
    if (!genericOk) bad++;
    console.log(`            通用重画不清理选区: log=${genericClean && genericClean.log} audit=${genericClean && genericClean.audit}`
      + ` 判定: ${genericOk ? '[OK]' : '[FAIL] 清理误放进通用重画'}`);
    await clearSel();
  }

  console.log(`\n  合计失败: ${bad}`);
  process.exitCode = bad ? 1 : 0;
} catch (e) {
  console.log('  出错: ' + (e && e.message || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { chrome.kill(); } catch (_) {}
  /* ⚠ 必须等 Chrome 真的退出再删 profile 目录.
     不等的话有两个后果:
       1. rmSync 会因文件被占用而抛 EPERM(这里 catch 掉了, 但目录残留)
       2. 更要紧的是下一支套件(如 tmodel)可能因为残留的 Chrome 进程
          抢资源而起不来服务 -- runall 串行跑时实测踩过, tmodel 报
          "服务没起来" 但单独跑 9/0 通过.
     用轮询等进程消失, 最多等 3 秒, 超时也继续(不能为了等而挂住整轮回归). */
  for (let i = 0; i < 30; i++) {
    if (chrome.exitCode !== null || chrome.signalCode !== null) break;
    await sleep(100);
  }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
