/* 取证: 管理审计文本区每隔几秒自己跳到顶 / 跳到底 (2026-12-12)

   用户报 (真机, A机 127.0.0.1:8787):
     - 没有管理员登录 -> 审计文本区正常, 不跳
     - 有管理员登录   -> 每 5 秒左右, 跟随开着瞬间跳到底, 跟随关着瞬间跳到顶
   仅管理审计有, 运行日志没有.

   怀疑 (待本脚本证实, 不作结论):
     审计文本区住在 sec='admin'. 该分区除了 audit 这条 stream 域, 还注册了
     adm / sess 两条 snapshot 域 (各 10s). 它们的 sig 变了就走 SEC_RENDER.admin
     = spRenderAdmin(), 整块换掉 #spAdminBody 的 innerHTML, 再调 spRenderAudit().
     而 spRenderAudit 里"先记旧 pre 的滚动位置"那两句:
         const oldPre = $('spAuditText');
         const oldTop = oldPre ? oldPre.scrollTop : 0;
         const atEnd  = oldPre ? (...) : true;
     在 spRenderAdmin 这条路径上执行时, 旧的 #spAuditText 已经被 innerHTML 干掉了,
     于是 oldPre=null -> oldTop=0 / atEnd=true. 结果:
         跟随开 -> scrollTop = scrollHeight  (跳到底)
         跟随关 -> scrollTop = 0            (跳到顶)
     正好是用户描述的那个反对称.
     运行日志住在 sec='log', 只注册了一条 stream 域, 没有任何 snapshot 域会触发
     整块重画, 所以同样的缺陷碰不到它 -- 这是"文本区同款但只有一个出问题"的解释.

   本脚本做三件事:
     1) 包装 spRenderAudit / spRenderAdmin 计数, 并在 spRenderAudit 入口记录
        "旧 pre 还在不在";
     2) 每 200ms 采样 #spAuditText 的 scrollTop / scrollHeight / clientHeight;
     3) 跟随关(翻到中间) 与 跟随开(停在底部) 各跑 30 秒, 报每次跳变的时刻与幅度.

   用法: node test/sbauditjump.mjs
   前置: 服务在 127.0.0.1:8787 跑着 (本机访问不过两道墙, SP.admin 直接为 true)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbauditjump.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9497);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const RUN_MS = Number(process.env.SB_RUN_MS || 30000);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-auditjump-'));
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

/* 进管理分区, 打开审计面板, 装计数器与采样器. */
const PREP = `(async function(){
  window.__p = {
    auditRenders: 0, adminRenders: 0, entry: [], samples: [], follow: null, err: ''
  };
  var _ra = window.spRenderAudit, _rm = window.spRenderAdmin;
  window.spRenderAudit = function(){
    window.__p.auditRenders++;
    window.__p.entry.push(document.getElementById('spAuditText') ? 'old' : 'none');
    if (window.__p.entry.length > 60) window.__p.entry.shift();
    return _ra.apply(this, arguments);
  };
  window.spRenderAdmin = function(){
    window.__p.adminRenders++;
    return _rm.apply(this, arguments);
  };
  if (typeof spApplySec === 'function') { spApplySec('admin'); spShowSec('admin'); }
  await new Promise(function(r){ setTimeout(r, 3000); });
  /* 审计面板必须展开, 否则 #spAuditText 不在 DOM 里 */
  var acc = document.querySelector('#spAdminBody .acc[data-acc="audit"]');
  if (acc && !acc.classList.contains('open')) {
    var hd = acc.querySelector('.hd'); if (hd) hd.click();
    await new Promise(function(r){ setTimeout(r, 600); });
  }
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre|admin=' + (typeof SP !== 'undefined' && SP.admin);
  window.__p.samples.push({ t: 0, top: Math.round(pre.scrollTop), sh: pre.scrollHeight,
    ch: pre.clientHeight, follow: SP.audit.follow, n: 0 });
  if (!window.__p.timer) {
    window.__p.timer = setInterval(function(){
      var p = document.getElementById('spAuditText');
      if (!p) { window.__p.err = 'pre-gone'; return; }
      window.__p.samples.push({ t: Date.now(), top: Math.round(p.scrollTop),
        sh: p.scrollHeight, ch: p.clientHeight, follow: SP.audit.follow,
        n: window.__p.auditRenders });
      if (window.__p.samples.length > 400) window.__p.samples.shift();
    }, 200);
  }
  return 'ok|admin=' + SP.admin + '|sh=' + pre.scrollHeight + '|ch=' + pre.clientHeight
    + '|follow=' + SP.audit.follow + '|adminRenders=' + window.__p.adminRenders
    + '|auditRenders=' + window.__p.auditRenders;
})()`;

/* 摆位置: follow + 滚动到 where. 清零采样与计数, 从干净的一刻开始观察. */
const setup = (follow, where) => `(async function(){
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre';
  if (typeof spFollowSet === 'function') spFollowSet('au', ${follow ? 'true' : 'false'});
  await new Promise(function(r){ setTimeout(r, 150); });
  var max = pre.scrollHeight - pre.clientHeight;
  if (${JSON.stringify(where)} === 'top') pre.scrollTop = 0;
  else if (${JSON.stringify(where)} === 'mid') pre.scrollTop = Math.floor(max / 2);
  else pre.scrollTop = max;
  await new Promise(function(r){ setTimeout(r, 200); });
  window.__p.samples = [];
  window.__p.entry = [];
  window.__p.auditRenders = 0;
  window.__p.adminRenders = 0;
  window.__p.err = '';
  window.__p.samples.push({ t: Date.now(), top: Math.round(pre.scrollTop),
    sh: pre.scrollHeight, ch: pre.clientHeight, follow: SP.audit.follow, n: 0 });
  return JSON.stringify({ follow: SP.audit.follow, top: Math.round(pre.scrollTop),
    max: max, sh: pre.scrollHeight, ch: pre.clientHeight });
})()`;

const DUMP = `JSON.stringify({
  samples: window.__p.samples,
  entry: window.__p.entry,
  auditRenders: window.__p.auditRenders,
  adminRenders: window.__p.adminRenders,
  err: window.__p.err,
  follow: SP.audit.follow
})`;

const report = (label, d, start) => {
  const s = d.samples || [];
  console.log(`\n  --- ${label} ---`);
  if (!s.length) { console.log('    没有采样'); return 1; }
  console.log(`    spRenderAudit ${d.auditRenders} 次 / spRenderAdmin ${d.adminRenders} 次`
    + ` / 跟随=${d.follow}${d.err ? ' / err=' + d.err : ''}`);
  console.log(`    spRenderAudit 入口时旧 pre: ${JSON.stringify(d.entry)}`);
  let jumps = 0;
  let prev = s[0];
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    const dt = c.t - prev.t;
    const moved = Math.abs(c.top - prev.top);
    /* 200ms 内位置变化超过 20px 就算一次跳变 (正常增量追加只有几像素) */
    if (moved > 20) {
      jumps++;
      const atBottom = c.top >= c.sh - c.ch - 4;
      const atTop = c.top <= 4;
      const tag = atBottom ? '到底' : (atTop ? '到顶' : '中途');
      console.log(`    t+${((c.t - start) / 1000).toFixed(1)}s  ${prev.top} -> ${c.top}`
        + `  [${tag}]  sh=${c.sh} ch=${c.ch}  渲染计数 ${prev.n}->${c.n}`);
    }
    prev = c;
  }
  const last = s[s.length - 1];
  console.log(`    末态: top=${last.top} max=${last.sh - last.ch} sh=${last.sh} ch=${last.ch}`);
  console.log(`    跳变次数: ${jumps}`);
  return jumps;
};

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

  const cases = [
    { id: 'A', follow: false, where: 'mid', label: '跟随关 + 翻到中间' },
    { id: 'B', follow: true, where: 'bottom', label: '跟随开 + 停在底部' },
    { id: 'C', follow: true, where: 'mid', label: '跟随开 + 翻到中间' },
    { id: 'D', follow: false, where: 'mid', label: '跟随关 + 翻到中间 (复测)' },
  ];

  let total = 0;
  for (const c of cases) {
    const st = await EV(setup(c.follow, c.where));
    console.log(`\n  === ${c.id} ${c.label} ===`);
    console.log('    摆好: ' + st);
    const start = Date.now();
    await sleep(RUN_MS);
    const raw = await EV(DUMP);
    let d = null;
    try { d = JSON.parse(raw); } catch (_) { console.log('    读数失败: ' + raw); total++; continue; }
    total += report(c.label, d, start);
  }

  console.log(`\n  合计跳变: ${total}`);
  process.exitCode = total ? 1 : 0;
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
