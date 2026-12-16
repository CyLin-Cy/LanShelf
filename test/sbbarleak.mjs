/* 探针: 管理审计区每 10 秒重画一次, 旧的 <pre> 会不会被 ResizeObserver 钉住 (2026-12-12)

   背景: spRenderAdmin 每 10 秒整块换 #spAdminBody 的 innerHTML, 里面的
   #spAuditText 一起被删, 再建一个新的. spBarAttach 每次给新 pre 挂一个
   ResizeObserver 存进 pre.__sbRO; 解绑函数在 2026-12-16 前**从来没有调用点**
   (grep 全项目只有定义那一处), 该函数已在 T-20261216-25 删除 (本探针为历史取证资料).

   若 ResizeObserver 对被观察元素持强引用, 旧 pre 就永远回收不掉:
   每次重画留下一个带 15KB 文本的 <pre> + 一个 observer.
   6 次/分钟 -> 每小时 5MB 量级, 页面开着不动也在涨.

   本探针不猜: 用 WeakRef 拿住第一个 pre, 跑过几轮重画后强制 GC, 看它还在不在.
   判据:
     旧 pre 已被回收 -> 没有泄漏, 本条可以不管
     旧 pre 仍存活   -> 确认泄漏, 该在换 DOM 之前解绑 observer (解绑函数已于 T-25 删除, 探针保留作历史取证)

   用法: node test/sbbarleak.mjs
   前置: 服务在 127.0.0.1:8787 跑着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbarleak.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9499);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-barleak-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--js-flags=--expose-gc', '--window-size=1313,900', 'about:blank',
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

const PREP = `(async function(){
  if (typeof spApplySec === 'function') { spApplySec('admin'); spShowSec('admin'); }
  await new Promise(function(r){ setTimeout(r, 3000); });
  var acc = document.querySelector('#spAdminBody .acc[data-acc="audit"]');
  if (acc && !acc.classList.contains('open')) {
    var hd = acc.querySelector('.hd'); if (hd) hd.click();
    await new Promise(function(r){ setTimeout(r, 600); });
  }
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre';
  window.__w = {
    refs: [],
    preH: pre.scrollHeight,
    textLen: (pre.textContent || '').length,
    obsCount: 0
  };
  /* 每建一个新 pre 就留一个 WeakRef, 并数一次 __sbRO 的存在 */
  var _sync = window.spBarSync;
  window.spBarSync = function(p){
    if (p && p.__sbRO) window.__w.obsCount++;
    return _sync.apply(this, arguments);
  };
  window.__w.refs.push(new WeakRef(pre));
  var _ra = window.spRenderAudit;
  window.spRenderAudit = function(){
    var r = _ra.apply(this, arguments);
    var np = document.getElementById('spAuditText');
    if (np && (!window.__w.refs.length || window.__w.refs[window.__w.refs.length - 1].deref() !== np)) {
      window.__w.refs.push(new WeakRef(np));
    }
    return r;
  };
  return 'ok|preH=' + window.__w.preH + '|textLen=' + window.__w.textLen;
})()`;

/* 强制重画 N 次, 然后 gc, 看最早那个 pre 还在不在 */
const CHURN = (n) => `(async function(){
  for (var i = 0; i < ${n}; i++) {
    if (typeof spRenderAdmin === 'function') spRenderAdmin();
    await new Promise(function(r){ setTimeout(r, 120); });
  }
  if (window.gc) { window.gc(); window.gc(); }
  await new Promise(function(r){ setTimeout(r, 300); });
  if (window.gc) { window.gc(); window.gc(); }
  var alive = 0, detached = 0;
  for (var j = 0; j < window.__w.refs.length; j++) {
    var d = window.__w.refs[j].deref();
    if (d) { alive++; if (!d.isConnected) detached++; }
  }
  var cur = document.getElementById('spAuditText');
  return JSON.stringify({
    total: window.__w.refs.length,
    alive: alive,
    aliveDetached: detached,
    curConnected: !!cur,
    curIsOldest: window.__w.refs.length ? (window.__w.refs[0].deref() === cur) : null,
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null,
    textLen: cur ? (cur.textContent || '').length : null
  });
})()`;

try {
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
  await sleep(3500);

  const prep = await EV(PREP);
  console.log('  准备: ' + prep);
  if (String(prep).indexOf('ok|') !== 0) throw new Error('准备失败: ' + prep);

  const before = await EV('JSON.stringify({heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576*10)/10 : null})');
  console.log('  重画前: ' + before);

  const raw = await EV(CHURN(8));
  console.log('\n  重画 8 次并强制 GC 之后:');
  let d = null;
  try { d = JSON.parse(raw); } catch (_) { console.log('    ' + raw); }
  if (d) {
    console.log(`    记下的 pre 引用: ${d.total} 个`);
    console.log(`    仍存活: ${d.alive} 个 (其中已脱离文档 ${d.aliveDetached} 个)`);
    console.log(`    堆占用: ${d.heapMB} MB`);
    console.log(`    当前 pre 仍是第一个: ${d.curIsOldest}`);
    if (d.alive > 1) {
      console.log(`\n    [LEAK] ${d.alive - 1} 个旧 pre 在 GC 之后仍被持有.`);
      console.log('           旧 pre 已脱离文档却回收不掉 = ResizeObserver 钉住了它.');
      console.log('           每次重画漏一份文本, 页面开着不动也在涨.');
      process.exitCode = 1;
    } else {
      console.log('\n    [OK] 旧 pre 已回收, 没有泄漏.');
    }
  }
} catch (e) {
  console.log('  出错: ' + (e && e.message || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { chrome.kill(); } catch (_) {}
  for (let i = 0; i < 30; i++) {
    if (chrome.exitCode !== null || chrome.signalCode !== null) break;
    await sleep(100);
  }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
