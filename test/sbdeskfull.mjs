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

    /* 全屏态 */
    await EV(`(async function(){
      var b = document.querySelector('[data-a="${cs.big}"]');
      if (b) b.click();
      await new Promise(function(r){ setTimeout(r, 2000); });
      return 'ok';
    })()`);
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

    /* 退出全屏, 别把状态留给下一个分区 */
    await EV(`(async function(){
      var ex = document.querySelector('.lg-bar [data-a="${cs.big}"]') || document.querySelector('.lg-bar button[data-a$="big"]');
      if (ex) ex.click();
      await new Promise(function(r){ setTimeout(r, 1200); });
      return 'ok';
    })()`);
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
