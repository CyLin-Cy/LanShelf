/* 审计全屏态滚动条归属 (2026-12-11): 回答"用户拖的那根滚动条是谁的".

   背景: 报告第十章把拖拽失效的结论写成"把 .sp-main 在手机上也藏掉滚动条,
   这个拖拽问题会自动消失". 但视频里出现了"退出全屏"按钮, 说明录的是
   #setPage.auditbig 全屏态, 而那个态下 .sp-main 是 overflow:hidden.
   如果滚动条其实属于 #spAuditText, 那条结论就是错的 -- 而 #spAuditText
   在用户明确要求**保留**滚动条的名单里, 于是拖拽问题不会消失.

   这份探针只量一件事: auditbig / logbig 态下, 哪些容器真的在滚 / 各占多宽.

   用法: node test/sbdragwho.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdragwho.mjs)');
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-who-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=420,760', 'about:blank',
], { stdio: 'ignore' });

const ENUM = `(function(){
  function nm(el){
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var cls = (el.className && typeof el.className === 'string') ? el.className.trim().split(/\\s+/) : [];
    if (cls.length) s += '.' + cls.slice(0, 3).join('.');
    return s;
  }
  var out = [];
  document.querySelectorAll('*').forEach(function(el){
    if (el === document.documentElement || el === document.body) return;
    var cs = getComputedStyle(el);
    var oy = cs.overflowY, ox = cs.overflowX;
    if (!((oy === 'auto' || oy === 'scroll') || (ox === 'auto' || ox === 'scroll'))) return;
    if (!el.offsetWidth && !el.offsetHeight) return;
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    var sbW = Math.round((el.offsetWidth - el.clientWidth - bl - br) * 2) / 2;
    var canY = el.scrollHeight > el.clientHeight + 1;
    if (sbW <= 0 && !canY) return;   /* 既没占宽也不能滚 = 无关 */
    out.push({ sel: nm(el), sbW: sbW, canY: canY,
      sh: el.scrollHeight, ch: el.clientHeight, sw: cs.scrollbarWidth });
  });
  return JSON.stringify(out);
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
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  await sleep(3000);

  const report = async (label) => {
    const rows = JSON.parse((await EV(ENUM)) || '[]');
    console.log('\n=== ' + label + ' ===');
    if (!rows.length) { console.log('  (无滚动容器)'); return; }
    for (const r of rows) {
      console.log(`  ${r.sbW > 0 ? '[SB]' : '[--]'} ${r.sel.padEnd(28)} sbW=${r.sbW} canY=${r.canY} sh=${r.sh} ch=${r.ch} sw=${r.sw}`);
    }
  };

  /* 先进 admin 分区, 再切全屏态 -- 与视频里那条路径一致 */
  await EV(`(function(){ try{ spShowSec('admin'); }catch(e){} return 1; })()`);
  await sleep(1200);
  await report('设置页 / admin 常规态');

  await EV(`(function(){
    var p = document.getElementById('setPage');
    if (p) p.classList.add('auditbig');
    return p ? p.className : 'no-setPage';
  })()`);
  await sleep(1200);
  const cls = await EV(`(function(){ var p=document.getElementById('setPage'); return p?p.className:'?'; })()`);
  console.log('\n#setPage class = ' + cls);
  await report('设置页 / admin 全屏态 (auditbig) -- 视频录的就是这个态');

  console.log('\n--- 判定 ---');
  console.log('  如果 auditbig 态下 [SB] 落在 #spAuditText 而不是 .sp-main,');
  console.log('  则"藏掉 .sp-main 滚动条 -> 拖拽问题自动消失"这条结论不成立.');
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
