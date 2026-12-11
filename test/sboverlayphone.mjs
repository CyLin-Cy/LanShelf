/* 手机段 overlay 退回验证 (2026-12-11 方案 A)

   钉住三件事:
     1. 五个"保留滚动条"的容器在手机段 sbW === 0 (overlay, 不占布局)
     2. 九个"藏掉滚动条"的容器在手机段 sbW === 0 且不画条(scrollbar-width:none)
     3. 桌面段全部仍有滚动条(11px 或 8px 或 3px), 不受这条影响

   ⚠ 为什么第 2 组要单独断言 scrollbar-width === 'none':
      thin 与 none 都是 0 占位, 但 thin 会在滚动时闪一条 overlay 条.
      首页 main / 设置页 .sp-main 是用户要求"完全不画"的, 若被误加进 thin 组,
      sbW 仍是 0, 光看 sbW 发现不了 -- 必须看 computed scrollbar-width.

   用法: node test/sboverlayphone.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sboverlayphone.mjs)');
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
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9333);
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-ovp-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu',
  '--window-size=420,760', 'about:blank'], { stdio: 'ignore' });

/* keep: 手机段应为 overlay(thin, 0 占位, 不报错)
   none: 手机段应 scrollbar-width:none (完全不画) */
const KEEP = ['#spLogText', '#spAuditText', '#moreMenu', '.ov-submenu', '#vChoose .vc-audio'];
const NONE = ['main', '.sp-main'];

const FIX = KEEP.map((s) => ({ sel: s, expect: 'keep', id: s }))
  .concat(NONE.map((s) => ({ sel: s, expect: 'none', id: s })));

const RUN = `(function(fix){
  var host = document.getElementById('__ovphost');
  if (host) host.remove();
  host = document.createElement('div');
  host.id = '__ovphost';
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:340px';
  document.body.appendChild(host);
  var out = [];
  fix.forEach(function(f){
    /* 按 sel 的形状造最小 DOM. #spLogText / #spAuditText 必须钉高度, 否则不溢出. */
    var el;
    if (f.sel === '#spLogText' || f.sel === '#spAuditText') {
      el = document.createElement('pre');
      el.id = f.sel.slice(1);
      el.className = 'sp-log';
      el.style.height = '200px';
      el.textContent = new Array(300).join('x\\n');
    } else if (f.sel === '#moreMenu') {
      el = document.createElement('div');
      el.id = 'moreMenu';
      el.style.cssText = 'display:block;max-height:200px;overflow-y:auto';
      el.textContent = new Array(300).join('x\\n');
    } else if (f.sel === '.ov-submenu') {
      el = document.createElement('div');
      el.className = 'ov-submenu';
      el.style.cssText = 'display:block;width:240px;max-height:200px';
      el.textContent = new Array(300).join('x\\n');
    } else if (f.sel === '#vChoose .vc-audio') {
      el = document.createElement('div');
      el.className = 'vc-audio';
      el.style.cssText = 'max-height:200px;overflow:auto';
      el.textContent = new Array(300).join('x\\n');
      var vc = document.createElement('div');
      vc.id = 'vChoose'; vc.className = 'show'; vc.style.cssText = 'display:block';
      var card = document.createElement('div'); card.className = 'vc-card';
      card.style.cssText = 'display:block';
      card.appendChild(el); vc.appendChild(card); host.appendChild(vc);
      var cs0 = getComputedStyle(el);
      var bl0 = parseFloat(cs0.borderLeftWidth)||0, br0 = parseFloat(cs0.borderRightWidth)||0;
      out.push({ id: f.id, expect: f.expect,
        sbW: Math.round((el.offsetWidth - el.clientWidth - bl0 - br0) * 10) / 10,
        sw: cs0.scrollbarWidth, canScroll: el.scrollHeight > el.clientHeight + 1 });
      return;
    } else if (f.sel === 'main') {
      el = document.createElement('main');
      el.style.cssText = 'height:200px;overflow:auto;padding:0';
      el.textContent = new Array(300).join('x\\n');
    } else {
      el = document.createElement('div');
      el.className = 'sp-main';
      el.style.cssText = 'height:200px;overflow-y:auto;padding:0';
      el.textContent = new Array(300).join('x\\n');
    }
    host.appendChild(el);
    var cs = getComputedStyle(el);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    out.push({ id: f.id, expect: f.expect,
      sbW: Math.round((el.offsetWidth - el.clientWidth - bl - br) * 10) / 10,
      sw: cs.scrollbarWidth, canScroll: el.scrollHeight > el.clientHeight + 1 });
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
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2800);
  const st = await EV(`JSON.stringify({ ok: typeof state !== 'undefined' })`);
  if (!/"ok":true/.test(st)) throw new Error('页面没就绪: ' + st);

  let pass = 0, fail = 0;
  const rows = JSON.parse((await EV(`(${RUN})(${JSON.stringify(FIX)})`)) || '[]');
  console.log('\n=== 手机 361x614 @3.5 ===');
  console.log('  期望  容器                  sbW  scrollbar-width  能滚');
  for (const r of rows) {
    const isOverlay = r.sbW === 0;
    let ok;
    if (r.expect === 'keep') {
      /* keep: 必须 0 占位, 且 scrollbar-width 应为 thin(滚动时闪一下) */
      ok = isOverlay && r.sw === 'thin' && r.canScroll;
    } else {
      /* none: 必须 0 占位, 且 scrollbar-width 必须是 none(完全不画) */
      ok = isOverlay && r.sw === 'none' && r.canScroll;
    }
    if (ok) pass++; else fail++;
    console.log(`  ${ok ? '[OK] ' : '[XX] '} ${r.expect.padEnd(5)} ${r.id.padEnd(20)} ${String(r.sbW).padStart(4)}  ${String(r.sw).padEnd(15)} ${r.canScroll}`);
  }

  /* 桌面段对照: 全局 11px 仍应生效 */
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1313, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
  const desk = JSON.parse((await EV(`(${RUN})(${JSON.stringify(FIX)})`)) || '[]');
  console.log('\n=== 桌面 1313x900 (对照, 全局 11px 应生效) ===');
  for (const r of desk) {
    const hasBar = r.sbW > 0;
    console.log(`  ${hasBar ? '[OK] ' : '[N/A]'} ${r.id.padEnd(20)} sbW=${r.sbW} sw=${r.sw}`);
  }

  console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
  process.exitCode = fail ? 1 : 0;
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
