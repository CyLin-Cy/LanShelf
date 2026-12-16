/* 探针: 确认是谁在触发 spRenderAdmin 整块重画 (2026-12-12)

   sbauditjump.mjs 已证: 管理审计文本区每 ~7s 被整块重画一次, 重画时旧 pre
   已从 DOM 消失, 于是 oldTop 退成 0 / atEnd 退成 true -- 跟随关就跳顶, 跟随开就跳底.
   运行日志不出问题, 因为 log 分区没有 snapshot 域.

   本探针回答最后一个问题: adm 与 sess 两条 snapshot 域里, 究竟哪一条的 sig 在变.
   做法: 每 250ms 记一次两条域的 sig, 变化就打点; 同时记 spRenderAdmin 调用.
   不做任何断言, 只出证据.

   用法: node test/sbauditsrc.mjs
   前置: 服务在 127.0.0.1:8787 跑着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbauditsrc.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9498);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const RUN_MS = Number(process.env.SB_RUN_MS || 40000);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-auditsrc-'));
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

const PREP = `(async function(){
  window.__q = { adm: null, sess: null, log: null, renders: [], t0: Date.now() };
  var _rm = window.spRenderAdmin;
  window.spRenderAdmin = function(){
    window.__q.renders.push({ t: Date.now(), hasPre: !!document.getElementById('spAuditText') });
    if (window.__q.renders.length > 80) window.__q.renders.shift();
    return _rm.apply(this, arguments);
  };
  if (typeof spApplySec === 'function') { spApplySec('admin'); spShowSec('admin'); }
  await new Promise(function(r){ setTimeout(r, 3000); });
  var acc = document.querySelector('#spAdminBody .acc[data-acc="audit"]');
  if (acc && !acc.classList.contains('open')) {
    var hd = acc.querySelector('.hd'); if (hd) hd.click();
    await new Promise(function(r){ setTimeout(r, 600); });
  }
  if (!document.getElementById('spAuditText')) return 'no-pre';
  /* 记基线 sig */
  ['adm', 'sess', 'log'].forEach(function(k){
    var sp = SyncBus.specs[k];
    window.__q[k] = sp ? sp.lastSig : 'nospec';
  });
  window.__q.diff = [];
  window.__q.snap = {};
  window.__q.snap.sess0 = JSON.stringify(SP.sess || null);
  if (window.__q.timer) clearInterval(window.__q.timer);
  window.__q.timer = setInterval(function(){
    ['adm', 'sess', 'log'].forEach(function(k){
      var sp = SyncBus.specs[k];
      if (!sp) return;
      if (sp.lastSig !== window.__q[k]) {
        window.__q.diff.push({ t: Date.now(), k: k });
        window.__q[k] = sp.lastSig;
        if (k === 'sess' && !window.__q.snap.sess1) {
          window.__q.snap.sess1 = JSON.stringify(SP.sess || null);
        }
      }
    });
  }, 250);
  return 'ok|specs=' + Object.keys(SyncBus.specs).join(',');
})()`;

const DUMP = `JSON.stringify({
  t0: window.__q.t0,
  diff: window.__q.diff,
  renders: window.__q.renders,
  adm: String(window.__q.adm).slice(0, 120),
  sess: String(window.__q.sess).slice(0, 120),
  sess0: String(window.__q.snap.sess0 || '').slice(0, 1200),
  sess1: String(window.__q.snap.sess1 || '').slice(0, 1200),
  now: Date.now()
})`;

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

  console.log(`\n  观察 ${RUN_MS / 1000} 秒 ...`);
  await sleep(RUN_MS);

  const raw = await EV(DUMP);
  const d = JSON.parse(raw);
  const rel = (t) => ((t - d.t0) / 1000).toFixed(1);

  console.log(`\n  --- sig 变化 (哪条域在动) ---`);
  if (!d.diff.length) console.log('    (无变化)');
  const byKey = {};
  for (const x of d.diff) {
    byKey[x.k] = (byKey[x.k] || 0) + 1;
    console.log(`    t+${rel(x.t)}s  ${x.k}`);
  }
  console.log(`    汇总: ${JSON.stringify(byKey)}`);

  console.log(`\n  --- spRenderAdmin 调用 ---`);
  if (!d.renders.length) console.log('    (无调用)');
  for (const r of d.renders) {
    console.log(`    t+${rel(r.t)}s  旧 pre 存在=${r.hasPre}`);
  }
  console.log(`    合计 ${d.renders.length} 次, 其中旧 pre 已消失 ${d.renders.filter((r) => !r.hasPre).length} 次`);

  const adm = d.diff.filter((x) => x.k === 'adm').length;
  const sess = d.diff.filter((x) => x.k === 'sess').length;
  console.log(`\n  结论: adm sig 变 ${adm} 次 / sess sig 变 ${sess} 次`);
  if (sess > 0 && adm === 0) console.log('  -> 触发源是 sess (当前会话列表), 不是 adm');
  else if (adm > 0 && sess === 0) console.log('  -> 触发源是 adm (远程管理配置)');
  else if (adm > 0 && sess > 0) console.log('  -> 两条都在动');
  else console.log('  -> 两条都没动, 但 spRenderAdmin 被别处调用了');

  console.log(`\n  --- SP.sess 前后对比 (看哪个字段在变) ---`);
  console.log('    前: ' + d.sess0);
  console.log('    后: ' + d.sess1);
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
