/* 两条流的实时性 + 增量不丢 (2026-12-12)

   钉的是什么:
     1) 端到端延迟落在调度 interval 的合理范围内
     2) **每一条增量都真实到达页面, 不丢**
     第 2 条才是这次的主角.

   背景 (用户报"关于[管理审计]和[运行日志]的实时性"):
     实测发现管理审计**会静默丢记录**. 根因在 server.js 的 /api/admin/audit:
         if (off > 0) { 丢掉第一个换行之前的所有内容 }
     这段的假设是"off 落在行中间, 开头是半行". 但增量场景里 off 几乎总是
     **正好落在行首** (上一轮的 next 就是上一行的行尾), 于是:
         - 读到的第一条完整记录被当成"半行"丢掉
         - next 仍然推进到这条记录的末尾
         - 结果: text 为空, off 已越过 => 那条审计记录**永久读不回来**
     实测复现: 文件 109929 字节, off=109799 (最后一条记录的起始),
     读到 130 字节 {"ts":...}\n, 第一个换行在 129 (= 记录结尾),
     text="" 而 next=109929. 整条记录消失.
     用户看到的观感就是"审计页有时多一条有时少一条".

   修法: 多读 off 前面 1 个字节, 判断 off 是否落在行首.
     off 前一个字节是 \n (或 off===0) => 在行首 => 这一行是完整的, 必须保留.
     否则才是半行, 才丢.

   本套件的两条断言分别钉:
     RT-1  运行日志: 连续 N 轮, 每轮造的标记都必须在页面上出现 (不丢)
     RT-2  管理审计: 连续 N 轮, 每轮都必须观察到内容增长 (不丢)
     RT-3  两条流的延迟都在 interval x 1.6 + 500 以内

   ⚠ 一条重要的测量纪律 (2026-12-12 踩了两小时):
     造事件之前必须先把 off 推到文件末尾, 否则首次拉取会把已有内容
     (含刚造的标记) 一次性读进来, 测出来的延迟是假的. 两道流都要这么做.
   ⚠ 审计的标记不能放在 user 字段里: server.js 的 auditFmt 对 via==='local'
     把 who 固定渲染成"本机", 不输出 user. 标记会进 JSONL 但不进人读行.
     所以审计那侧用"内容长度增长"判定, 不去搜标记文本.

   用法: node test/sbrealtime.mjs
   前置: 服务在 127.0.0.1:8787 跑着, 且 stdout 重定向到了 logs/server.out.log
         (托盘启动或 Start-Process -RedirectStandardOutput; 否则运行日志不增长)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbrealtime.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9508);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const ROUNDS = Number(process.env.SB_ROUNDS || 5);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-realtime-'));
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
    return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
};

let pass = 0;
const fails = [];
const ok = (cond, name, got) => {
  if (cond) { pass++; console.log('  [OK] ' + name + (got === undefined ? '' : '  [' + got + ']')); }
  else { fails.push(name + ' | got=' + JSON.stringify(got)); console.log('  [FAIL] ' + name + '  got=' + JSON.stringify(got)); }
};

const PREP = (sec) => `(async function(){
  if (typeof spApplySec === 'function') { spApplySec(${JSON.stringify(sec)}); spShowSec(${JSON.stringify(sec)}); }
  await new Promise(function(r){ setTimeout(r, 3000); });
  var sec = ${JSON.stringify(sec)};
  if (sec === 'admin') {
    var acc = document.querySelector('#spAdminBody .acc[data-acc="audit"]');
    if (acc && !acc.classList.contains('open')) {
      var hd = acc.querySelector('.hd'); if (hd) hd.click();
      await new Promise(function(r){ setTimeout(r, 700); });
    }
  }
  var key = sec === 'log' ? 'log' : 'audit';
  var el = sec === 'log' ? 'spLogText' : 'spAuditText';
  var pre = document.getElementById(el);
  if (!pre) return 'no-pre';
  var spec = SP.sync.specs[key] || {};
  return JSON.stringify({ ok: true, interval: spec.interval, textLen: (pre.textContent || '').length });
})()`;

/* 把 off 推到文件末尾. 造事件前必做, 否则首次拉取会把标记一起读走, 延迟测成假的. */
const SEEK_END = (key) => `(async function(){
  var st = SP.${key};
  st.off = 0;
  var url = ${JSON.stringify(key === 'log' ? '/api/log?src=out&maxKB=256&off=' : '/api/admin/audit?maxKB=256&off=')};
  for (var i = 0; i < 40; i++) {
    var d = await spFetch(url + st.off);
    st.off = d.next;
    if (!d.more) break;
  }
  return st.off;
})()`;

const ARM = (elId, marker, mode) => `(function(){
  var pre = document.getElementById(${JSON.stringify(elId)});
  if (!pre) return 'no-pre';
  var base = (pre.textContent || '').length;
  window.__rt = {
    marker: ${JSON.stringify(marker)},
    mode: ${JSON.stringify(mode)},
    baseLen: base, seenAt: null, samples: 0
  };
  var tick = function(){
    var t = pre.textContent || '';
    if (window.__rt.seenAt === null) {
      var hit = window.__rt.mode === 'grow'
        ? (t.length > window.__rt.baseLen)
        : (t.indexOf(window.__rt.marker) >= 0);
      if (hit) window.__rt.seenAt = Date.now();
    }
    window.__rt.samples++;
  };
  if (window.__rtTimer) clearInterval(window.__rtTimer);
  window.__rtTimer = setInterval(tick, 50);
  tick();
  return 'armed:' + base;
})()`;

const READ = `JSON.stringify({ seenAt: window.__rt ? window.__rt.seenAt : null })`;

function makeMarker(tag) {
  return 'RT_' + tag + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
}

/* 运行日志: 打 3 个请求, 保证有足够多的新内容. 服务端 log() 是同步写. */
async function pokeLog(marker) {
  for (let i = 0; i < 3; i++) {
    try { await fetch(BASE + '/__rt_probe_' + marker + '_' + i, { cache: 'no-store' }); } catch (_) {}
  }
}

/* 管理审计: /api/admin/challenge 必写一行审计, 无需已登录 sid. */
async function pokeAudit(marker) {
  try {
    await fetch(BASE + '/api/admin/challenge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: marker }),
      cache: 'no-store',
    });
  } catch (_) {}
}

function summarize(label, arr, interval) {
  const sorted = [...arr].sort((a, b) => a - b);
  const n = sorted.length;
  const avg = Math.round(sorted.reduce((a, b) => a + b, 0) / n);
  const p50 = sorted[Math.floor(n * 0.5)];
  const max = sorted[n - 1];
  const min = sorted[0];
  console.log(`    区间 ${min} - ${max} ms, 中位 ${p50}, 均值 ${avg} (调度 ${interval} ms)`);
  const bound = Math.round(interval * 1.6 + 500);
  const over = arr.filter((x) => x > bound);
  ok(over.length === 0, `${label}: 全部 <= ${bound} ms (interval x 1.6 + 500)`,
    over.length ? over.join(', ') : `${max} ms`);
  return { min, max, avg, p50, over: over.length, bound };
}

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

  const results = {};

  /* ================= 运行日志 ================= */
  console.log('\n=== 1. 运行日志 (interval 1500ms) ===');
  const logPrep = await EV(PREP('log'));
  let lp = null;
  try { lp = JSON.parse(logPrep); } catch (_) {}
  if (!lp || !lp.ok) {
    fails.push('运行日志: 准备失败 ' + logPrep);
    console.log('  [FAIL] 准备失败: ' + logPrep);
  } else {
    console.log(`  准备就绪 (interval=${lp.interval}, 现有文本 ${lp.textLen} 字符)`);
    const seen = [];
    let lost = 0;
    for (let i = 0; i < ROUNDS; i++) {
      await EV(SEEK_END('log'));
      await sleep(300);
      const marker = makeMarker('LOG' + i);
      const armed = await EV(ARM('spLogText', marker, 'marker'));
      if (String(armed).indexOf('armed') !== 0) { console.log(`  第 ${i + 1} 轮 arm 失败: ${armed}`); lost++; continue; }
      await sleep(150);
      const t0 = Date.now();
      await pokeLog(marker);
      let seenAt = null;
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const raw = await EV(READ);
        let d = null;
        try { d = JSON.parse(raw); } catch (_) {}
        if (d && d.seenAt) { seenAt = d.seenAt; break; }
        await sleep(120);
      }
      if (seenAt === null) { console.log(`  第 ${i + 1} 轮: 12s 内没出现 (标记 ${marker})`); lost++; continue; }
      const dt = seenAt - t0;
      seen.push(dt);
      console.log(`  第 ${i + 1} 轮: ${dt} ms`);
    }
    /* RT-1: 不丢. 这是本次修复的核心断言 -- 修复前审计是全军覆没, 日志靠"多读几行"侥幸不丢. */
    ok(lost === 0, `运行日志: ${ROUNDS} 轮全部到达页面 (不丢)`, lost ? `${lost} 轮丢失` : `${ROUNDS}/${ROUNDS}`);
    if (seen.length) results.log = summarize('运行日志 延迟', seen, lp.interval || 1500);
    else { fails.push('运行日志: 一轮都没测到'); console.log('  [FAIL] 一轮都没测到'); }
  }

  /* ================= 管理审计 ================= */
  console.log('\n=== 2. 管理审计 (interval 5000ms) ===');
  const auPrep = await EV(PREP('admin'));
  let ap = null;
  try { ap = JSON.parse(auPrep); } catch (_) {}
  if (!ap || !ap.ok) {
    fails.push('管理审计: 准备失败 ' + auPrep);
    console.log('  [FAIL] 准备失败: ' + auPrep);
  } else {
    console.log(`  准备就绪 (interval=${ap.interval}, 现有文本 ${ap.textLen} 字符)`);
    const seen = [];
    let lost = 0;
    for (let i = 0; i < ROUNDS; i++) {
      await EV(SEEK_END('audit'));
      await sleep(400);
      const marker = makeMarker('AU' + i);
      const armed = await EV(ARM('spAuditText', marker, 'grow'));
      if (String(armed).indexOf('armed') !== 0) { console.log(`  第 ${i + 1} 轮 arm 失败: ${armed}`); lost++; continue; }
      await sleep(150);
      const t0 = Date.now();
      await pokeAudit(marker);
      let seenAt = null;
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const raw = await EV(READ);
        let d = null;
        try { d = JSON.parse(raw); } catch (_) {}
        if (d && d.seenAt) { seenAt = d.seenAt; break; }
        await sleep(120);
      }
      if (seenAt === null) { console.log(`  第 ${i + 1} 轮: 20s 内没增长 (标记 ${marker})`); lost++; continue; }
      const dt = seenAt - t0;
      seen.push(dt);
      console.log(`  第 ${i + 1} 轮: ${dt} ms`);
    }
    /* RT-2: 这条就是 2026-12-12 修复的回归. 修复前这里会是 5 轮全丢. */
    ok(lost === 0, `管理审计: ${ROUNDS} 轮全部到达页面 (不丢)`, lost ? `${lost} 轮丢失` : `${ROUNDS}/${ROUNDS}`);
    if (seen.length) results.audit = summarize('管理审计 延迟', seen, ap.interval || 5000);
    else { fails.push('管理审计: 一轮都没测到'); console.log('  [FAIL] 一轮都没测到'); }
  }

  /* ================= 汇总 ================= */
  console.log('\n=== 3. 汇总 ===');
  if (results.log) console.log(`  运行日志: 中位 ${results.log.p50} ms / 最坏 ${results.log.max} ms`);
  if (results.audit) console.log(`  管理审计: 中位 ${results.audit.p50} ms / 最坏 ${results.audit.max} ms`);
  if (results.log && results.audit) {
    const ratio = (results.audit.p50 / results.log.p50).toFixed(1);
    console.log(`  延迟比 ${ratio}x (调度 interval 比 3.3x)`);
    /* 延迟比明显小于 interval 比, 说明审计侧的相位运气好; 明显大于说明有额外开销.
       给一个宽区间, 只拦"离谱"的情况. */
    ok(Number(ratio) >= 1.5 && Number(ratio) <= 8,
      '两流延迟比落在合理区间 (1.5x - 8x)', ratio + 'x');
  }

  console.log(`\n  合计: ${pass} 通过 / ${fails.length} 失败`);
  if (fails.length) fails.forEach((f) => console.log('    [FAIL] ' + f));
  process.exitCode = fails.length ? 1 : 0;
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
