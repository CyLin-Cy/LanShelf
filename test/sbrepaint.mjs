/* 管理页刷新保留审计文本区 + 流式文本区滚动保持 (T-20261221-01, 方案 B 契约)

   新契约 (方案 B):
     - adm/sess 周期刷新触发的 spRenderAdmin 只更新面板正文, 不再整块替换 #spAdminBody.
     - #spAuditText 的 pre 节点在 spRenderAdmin 前后保持同一个, 滚动位置与选区不变.
     - 审计面板仍须真正执行更新 (注入一条会话后 spRenderAdmin 必须让会话面板出现它), 防假绿.
     - spRenderLog 显式重建仍按原逻辑回填缓冲并恢复滚动位置.

   为什么用"主动调 spRenderAdmin":
     等 10 秒轮询依赖活跃远程管理员会话, 干净环境可能一次都不触发. 主动触发可复现.
     注入 SP.sess 合成会话再还原, 只动页面内存, 不发写请求.

   用法: node test/sbrepaint.mjs
   前置: 服务在 127.0.0.1:8787 跑着 (本机免密), 或由 runall --iso 传入 BASE/SB_BASE.
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbrepaint.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9501);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-repaint-'));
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

/* 进管理分区, 展开审计面板. 审计内容不足时在页面内存里补长文本并显式重画一次,
   仅用于让滚动位置与选区有足够内容; 不写服务端. */
const PREP = `(async function(){
  if (typeof spApplySec === 'function') { spApplySec('admin'); spShowSec('admin'); }
  await new Promise(function(r){ setTimeout(r, 3200); });
  var acc = document.querySelector('#spAdminBody .acc[data-acc="audit"]');
  if (!acc) return 'no-acc|admin=' + (typeof SP !== 'undefined' && SP.admin);
  if (!acc.classList.contains('open')) {
    var hd = acc.querySelector('.hd'); if (hd) hd.click();
    await new Promise(function(r){ setTimeout(r, 700); });
  }
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre|admin=' + (typeof SP !== 'undefined' && SP.admin);
  if ((SP.audit.text || '').length < 3000) {
    var lines = [];
    for (var i = 0; i < 120; i++) lines.push('[2026-12-21 12:00:00] 127.0.0.1 - probe.action - 审计行 ' + i + ' - OK');
    SP.audit.text = lines.join('\\n');
    spRenderAudit();
    pre = document.getElementById('spAuditText');
  }
  window.__rp = { node: pre, rounds: 0 };
  return 'ok|admin=' + SP.admin + '|sh=' + pre.scrollHeight + '|ch=' + pre.clientHeight
    + '|len=' + (pre.textContent || '').length;
})()`;

/* 摆跟随 + 滚动位置 + 可选选区. 记录的是摆好之后的状态. */
const SETUP = (follow, where, selLen) => `(async function(){
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre';
  if (typeof spFollowSet === 'function') spFollowSet('au', ${follow ? 'true' : 'false'});
  var s = window.getSelection(); if (s) s.removeAllRanges();
  await new Promise(function(r){ setTimeout(r, 120); });
  var max = pre.scrollHeight - pre.clientHeight;
  if (${JSON.stringify(where)} === 'top') pre.scrollTop = 0;
  else if (${JSON.stringify(where)} === 'mid') pre.scrollTop = Math.floor(max / 2);
  else pre.scrollTop = max;
  var selText = '';
  if (${selLen} > 0 && pre.firstChild && pre.firstChild.nodeType === 3 && pre.firstChild.data.length > 0) {
    var r = document.createRange();
    r.setStart(pre.firstChild, 0);
    r.setEnd(pre.firstChild, Math.min(${selLen}, pre.firstChild.data.length));
    if (s) { s.removeAllRanges(); s.addRange(r); }
    selText = s ? s.toString() : '';
  }
  await new Promise(function(r){ setTimeout(r, 180); });
  window.__rp.node = pre;
  window.__rp.rounds++;
  return JSON.stringify({
    follow: (typeof SP !== 'undefined' && SP.audit) ? SP.audit.follow : null,
    top: Math.round(pre.scrollTop), max: max,
    sh: pre.scrollHeight, ch: pre.clientHeight,
    selCount: s ? s.rangeCount : 0, selText: selText,
    tag: window.__rp.rounds
  });
})()`;

/* 主动走一次 spRenderAdmin (含一次合成会话注入并还原, 证明面板正文确实更新), 再读回审计状态. */
const TRIGGER = `(function(){
  var pre = document.getElementById('spAuditText');
  if (!pre) return JSON.stringify({err:'no-pre'});
  var beforeTop = Math.round(pre.scrollTop);
  var selBefore = window.getSelection() ? window.getSelection().toString() : '';
  var oldSess = SP.sess;
  var now = Date.now();
  SP.sess = [{ sid: 'repaint-probe-sid', user: 'repaint-probe', role: 'admin', ip: '127.0.0.1',
    ua: 'Mozilla/5.0 Probe', created: now - 10000, last: now - 1000,
    idleUntil: now + 600000, expiresAt: now + 3600000, self: false }];
  spRenderAdmin();
  var midPre = document.getElementById('spAuditText');
  var panelUpdated = !!(midPre && document.getElementById('spAdminBody').textContent.indexOf('repaint-probe') >= 0);
  SP.sess = oldSess;
  spRenderAdmin();
  var after = document.getElementById('spAuditText');
  var selAfter = window.getSelection() ? window.getSelection().toString() : '';
  var selCount = window.getSelection() ? window.getSelection().rangeCount : 0;
  var selInPre = false;
  try {
    var s = window.getSelection();
    if (s && s.rangeCount) selInPre = !!(after && after.contains(s.getRangeAt(0).startContainer));
  } catch (_) {}
  if (!after) return JSON.stringify({err:'pre-gone', nodeChanged: true, panelUpdated: panelUpdated});
  return JSON.stringify({
    nodeChanged: after !== pre,
    midNodeChanged: midPre !== pre,
    panelUpdated: panelUpdated,
    beforeTop: beforeTop,
    afterTop: Math.round(after.scrollTop),
    max: after.scrollHeight - after.clientHeight,
    sh: after.scrollHeight, ch: after.clientHeight,
    selBefore: selBefore, selAfter: selAfter, selCount: selCount, selInPre: selInPre,
    follow: (typeof SP !== 'undefined' && SP.audit) ? SP.audit.follow : null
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
  await sleep(3200);

  const prep = await EV(PREP);
  console.log('  准备: ' + prep);
  if (String(prep).indexOf('ok|') !== 0) throw new Error('准备失败: ' + prep);

  const cases = [
    { id: 'A', follow: false, where: 'mid', sel: 18, label: '跟随关 + 翻到中间 + 有选区' },
    { id: 'B', follow: false, where: 'top', sel: 18, label: '跟随关 + 停在顶部 + 有选区' },
    { id: 'C', follow: true, where: 'mid', sel: 18, label: '跟随开 + 翻到中间 + 有选区' },
    { id: 'D', follow: true, where: 'bottom', sel: 18, label: '跟随开 + 停在底部 + 有选区' },
    { id: 'E', follow: false, where: 'mid', sel: 0, label: '跟随关 + 翻到中间 + 无选区' },
  ];

  let pass = 0;
  const fails = [];
  for (const c of cases) {
    const s0 = await EV(SETUP(c.follow, c.where, c.sel));
    let a = null;
    try { a = JSON.parse(s0); } catch (_) { fails.push(`${c.id} 摆状态失败 ${s0}`); continue; }
    if (a === null || a.top === undefined) { fails.push(`${c.id} 摆状态失败 ${s0}`); continue; }

    const raw = await EV(TRIGGER);
    let b = null;
    try { b = JSON.parse(raw); } catch (_) { fails.push(`${c.id} 触发失败 ${raw}`); continue; }

    console.log(`\n  ${c.id} ${c.label}`);
    console.log(`    摆好: top=${a.top} max=${a.max} sh=${a.sh} ch=${a.ch} follow=${a.follow} sel=${JSON.stringify((a.selText || '').slice(0, 20))}`);
    if (b.err) {
      fails.push(`${c.id} ${b.err}`);
      console.log(`    判定: [FAIL] 触发后拿不到 pre (${b.err})`);
      continue;
    }
    console.log(`    刷新后: top=${b.afterTop} max=${b.max} follow=${b.follow} pre已换=${b.nodeChanged} 中间pre已换=${b.midNodeChanged} 面板已更新=${b.panelUpdated} sel=${JSON.stringify((b.selAfter || '').slice(0, 20))}`);
    /* 防假绿 1: 注入的合成会话必须真的出现在会话面板里 */
    if (!b.panelUpdated) {
      fails.push(`${c.id} spRenderAdmin 没有更新会话面板, 本次没有走到局部更新路径`);
      console.log('    判定: [FAIL] 会话面板未更新, 本次没有走到被测路径');
      continue;
    }
    /* 防假绿 2: 新契约要求 pre 节点不被替换 */
    if (b.nodeChanged || b.midNodeChanged) {
      fails.push(`${c.id} spRenderAdmin 把 #spAuditText 节点换掉了`);
      console.log('    判定: [FAIL] 审计 pre 节点被替换, 局部更新未生效');
      continue;
    }
    const moved = Math.abs(b.afterTop - b.beforeTop);
    const selOk = c.sel <= 0
      ? true
      : (a.selText.length > 0 && b.selAfter === a.selText && b.selCount >= 1 && b.selInPre === true);
    const ok = moved <= 4 && selOk;
    if (ok) pass++; else fails.push(`${c.id} 位置变化 ${moved}px 或选区未保持 (${JSON.stringify({ was: a.selText, now: b.selAfter, count: b.selCount, inPre: b.selInPre })})`);
    console.log(`    判定: ${ok ? '[OK]' : '[FAIL]'} 位置变化 ${moved}px (允许 <= 4), 选区保持=${selOk}`);
  }

  /* 运行日志侧: spRenderLog 仍显式重建 DOM, 从缓冲回填并恢复滚动位置 (原契约不变). */
  const logPrep = await EV(`(async function(){
    if (typeof spApplySec === 'function') { spApplySec('log'); spShowSec('log'); }
    await new Promise(function(r){ setTimeout(r, 2600); });
    var pre = document.getElementById('spLogText');
    if (!pre) return 'no-pre';
    if ((SP.log.text || '').length < 2000) {
      var lines = [];
      for (var i = 0; i < 120; i++) lines.push('[2026-12-21 12:00:00] probe.log.line ' + i);
      SP.log.text = lines.join('\\n');
      spRenderLog();
      pre = document.getElementById('spLogText');
    }
    if (typeof spFollowSet === 'function') spFollowSet('lg', false);
    await new Promise(function(r){ setTimeout(r, 150); });
    pre.scrollTop = Math.floor((pre.scrollHeight - pre.clientHeight) / 2);
    await new Promise(function(r){ setTimeout(r, 200); });
    return JSON.stringify({top: Math.round(pre.scrollTop),
      max: pre.scrollHeight - pre.clientHeight});
  })()`);
  let lp = null;
  try { lp = JSON.parse(logPrep); } catch (_) {}
  if (lp && lp.top !== undefined) {
    const lraw = await EV(`(function(){
      var before = document.getElementById('spLogText');
      var t0 = Math.round(before.scrollTop);
      spRenderLog();
      var now = document.getElementById('spLogText');
      return JSON.stringify({nodeChanged: now !== before, beforeTop: t0,
        afterTop: now ? Math.round(now.scrollTop) : null});
    })()`);
    let lb = null;
    try { lb = JSON.parse(lraw); } catch (_) {}
    console.log('\n  F 运行日志 显式重画 (位置应保留, 节点应重建)');
    if (!lb || lb.afterTop === null) {
      fails.push('F 运行日志重画后拿不到 pre');
      console.log('    判定: [FAIL] 重画后拿不到 pre');
    } else {
      console.log(`    摆好: top=${lp.top} max=${lp.max}`);
      console.log(`    重画后: top=${lb.afterTop} 节点已换=${lb.nodeChanged}`);
      const moved = Math.abs(lb.afterTop - lb.beforeTop);
      const ok = moved <= 4 && lb.nodeChanged === true;
      if (ok) pass++; else fails.push(`F 运行日志位置跳了 ${lb.beforeTop} -> ${lb.afterTop} 或节点未重建`);
      console.log(`    判定: ${ok ? '[OK]' : '[FAIL]'} 位置变化 ${moved}px (允许 <= 4), 显式重建节点=${lb.nodeChanged}`);
    }
  } else {
    fails.push('F 无法准备运行日志文本区');
  }

  console.log(`\n  合计: ${pass} 通过 / ${fails.length} 失败`);
  if (fails.length) { fails.forEach((f) => console.log('    ' + f)); process.exitCode = 1; }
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