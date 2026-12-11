/* 滚动条残留探针 (2026-12-11): 手机段 361x614 @3.5 下, 枚举**所有**实际占用滚动条宽度的容器,
   找出六容器清单之外的漏网容器.

   为什么单独写: 六容器清单是**读码列出来的**, 不是枚举出来的. 读码会漏 --
   本项目已踩过 "扫描匹配到注释行给出假行号" 的坑. 这份探针改成**运行时枚举**:
   遍历 document 里所有元素, 取 computed overflow, 只要有一轴是 auto/scroll
   就量 offsetWidth - clientWidth (纵向) 与 offsetHeight - clientHeight (横向).

   为什么要走 /settings: 设置页是**独立文档**(spGoSettings 里 location.assign('/settings')),
   在首页点 #setBtn 只会开一份菜单, 不会渲染 #setPage 子树. 早先的探针就是栽在这里:
   六个场景全部量到 0, 看着像"没有漏网", 实际是一个浮层都没打开.

   用法: node test/sbprobe.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbprobe.mjs), 见 test/README.md 的"并行污染"一节');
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-sbp-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=420,760', 'about:blank',
], { stdio: 'ignore' });

/* 页面内枚举. 只认 overflow 计算值为 auto/scroll 的元素, 跳过 html/body 与 display:none.
   逐元素量 offset-client, 有小数时归到 0.5 精度, 避免 0.999 之类误报. */
const ENUM = `(function(){
  function nm(el){
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var cls = (el.className && typeof el.className === 'string') ? el.className.trim().split(/\\s+/) : [];
    if (cls.length) s += '.' + cls.slice(0, 3).join('.');
    return s;
  }
  var out = [];
  var all = document.querySelectorAll('*');
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (el === document.documentElement || el === document.body) continue;
    var cs = getComputedStyle(el);
    var oy = cs.overflowY, ox = cs.overflowX;
    if (!((oy === 'auto' || oy === 'scroll') || (ox === 'auto' || ox === 'scroll'))) continue;
    if (!el.offsetWidth && !el.offsetHeight) continue;
    var w = Math.round((el.offsetWidth - el.clientWidth) * 2) / 2;
    var h = Math.round((el.offsetHeight - el.clientHeight) * 2) / 2;
    if (w <= 0 && h <= 0) continue;
    out.push({ sel: nm(el), sbW: w, sbH: h,
      canY: el.scrollHeight > el.clientHeight + 1,
      canX: el.scrollWidth > el.clientWidth + 1,
      swProp: cs.scrollbarWidth, ow: el.offsetWidth, cw: el.clientWidth });
  }
  return JSON.stringify(out);
})()`;

/* 六容器在不在 DOM 里 -- 用来区分"藏好了"和"根本没渲染, 量不到" */
const PRESENCE = `(function(){
  var sels = ['.sp-menu[data-ov]', '.sp-adlg .bd', '.cov-scroll', '.sp-dlg .bd', '.sp-ubox', '.sp-nav',
              '#spLogText', '#spAuditText', '#moreMenu', '.ov-submenu', '#vChoose .vc-audio'];
  var o = {};
  sels.forEach(function(s){
    var e = document.querySelector(s);
    o[s] = e ? { inDom: true, vis: !!(e.offsetWidth || e.offsetHeight) } : { inDom: false, vis: false };
  });
  return JSON.stringify(o);
})()`;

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
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');

  const report = async (label) => {
    const rows = JSON.parse((await EV(ENUM)) || '[]');
    console.log('\n=== ' + label + ' ===');
    if (!rows.length) { console.log('  (没有占用宽度的滚动容器)'); return []; }
    for (const r of rows) {
      console.log(`  [SB] ${r.sel}  sbW=${r.sbW} sbH=${r.sbH}  canY=${r.canY} canX=${r.canX}  ow=${r.ow} cw=${r.cw} sw=${r.swProp}`);
    }
    return rows;
  };

  /* ---- 1. 首页 ---- */
  await cmd('Page.navigate', { url: BASE });
  await sleep(2800);
  await report('首页 (361x614 @3.5)');

  /* ---- 2. 设置页各分区 ---- */
  await cmd('Page.navigate', { url: BASE + 'settings' });
  await sleep(3000);
  const p = JSON.parse((await EV(PRESENCE)) || '{}');
  console.log('\n--- 设置页 DOM 存在性 ---');
  for (const k of Object.keys(p)) console.log(`  ${p[k].inDom ? (p[k].vis ? '[可见]' : '[在DOM]') : '[缺]  '} ${k}`);

  /* 分区列表直接读 DOM 里的 .sp-sec, 不走导航按钮.
     ⚠ 早先按 #spNav 里的 [data-sec] 按钮 + offsetParent 筛"可见分区", 手机段拿到空数组 --
     #spNav 在 720px 以下 display:none (收成了浮层), 按钮 offsetParent 全为 null.
     分区的**显隐**由 spShowSec 切 hidden 属性, 和导航是否可见无关, 所以直接点名调用它. */
  const secs = JSON.parse((await EV(`(function(){
    var out = []; document.querySelectorAll('.sp-sec').forEach(function(s){
      var id = s.id || '';
      var m = id.match(/^sp([A-Z].*)$/);
      if (m) out.push(m[1].charAt(0).toLowerCase() + m[1].slice(1));
    }); return JSON.stringify(out);
  })()`)) || '[]');
  console.log('\n分区清单: ' + secs.join(', '));

  for (const sec of secs) {
    const okSec = await EV(`(function(){
      try { if (typeof spShowSec === 'function') { spShowSec(${JSON.stringify(sec)}); return 'fn'; } } catch(e) { return 'err:' + e.message; }
      return 'no-fn';
    })()`);
    await sleep(700);
    console.log('\n--- spShowSec("' + sec + '") -> ' + okSec + ' ---');
    await report('设置页 / ' + sec);
  }

  /* ---- 3. 桌面视口对照 ---- */
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1313, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(800);
  await report('桌面 1313px 对照 (隐藏规则不该生效)');

  console.log('\n--- 判定口径 ---');
  console.log('  手机段 sbW>0 = 该容器仍占滚动条宽度 = 漏网');
  console.log('  桌面段 sbW=11 = 全局 ::-webkit-scrollbar{width:11px} 正常生效');
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
