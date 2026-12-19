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

   本套件的断言:
     RT-1  运行日志: 连续 N 轮, 每轮造的标记都必须在页面上出现 (不丢)
     RT-2  管理审计: 连续 N 轮, 每轮都必须观察到内容增长 (不丢)
     RT-3  两条流的延迟都在 interval x 1.6 + 500 以内
     RT-4  广播触发的是**增量**拉取, 不是 off=null 的全量重拉
     RT-5  off 参数单调递增 (没被 resetNext 重置)
     RT-6  两条流的中位延迟都 <= 300ms (证明走的是推送而非轮询)
     RT-7  **非日志分区不得发出任何 /api/log 请求** (2026-12-13 补)

   ⚠ 一条重要的测量纪律 (2026-12-12 踩了两小时):
     造事件之前必须先把 off 推到文件末尾, 否则首次拉取会把已有内容
     (含刚造的标记) 一次性读进来, 测出来的延迟是假的. 两道流都要这么做.
   ⚠ 审计的标记不能放在 user 字段里: server.js 的 auditFmt 对 via==='local'
     把 who 固定渲染成"本机", 不输出 user. 标记会进 JSONL 但不进人读行.
     所以审计那侧用"内容长度增长"判定, 不去搜标记文本.

   ⚠⚠ RT-7 的来历 (2026-12-13, 用户真机报):
      方案 D 之后 log() 每写一行日志就广播 keys=log, 而前端 spSyncInvalidate
      只挡 manual 域 -- stream 域的 manual 恒为 false, 于是**不在日志分区也照拉**.
      log() 又是每条请求都写的, 所以"别的分区在轮询"本身就制造持续的日志拉取:
          停在 [视频播放] 30s, log.active=false -> GET /api/log 20 次, 9690 字节
      而本套件前几节全部在**日志域已激活**的前提下测量, 一次都没问过
      "不在该分区时该不该发". 这一节补的就是那条结构性盲区.

   ⚠ RT-7 必须有阳性对照. "0 次 /api/log" 在"守卫生效"和"页面根本没在工作"
      两种情况下都成立. 所以同时断言 jobs > 0, 以及两个域 active 确实为 false.
      没有阳性对照的"0"什么也证明不了 -- 这是本项目反复踩的假绿形状.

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
/* RT-12 的观测量: 浏览器真实发出的请求. 只在 Network.enable 之后累积. */
const netSeen = [];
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
  var spec = SyncBus.specs[key] || {};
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
      headers: { 'content-type': 'application/json', 'Sec-Fetch-Site': 'same-origin' },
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
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); return; }
    /* RT-12 需要数"前端到底发了多少次 /api/log". CDP 的 Network 域是唯一可靠来源:
       页面内的 fetch 探针会被 spStreamPull 里 pre===null 的分支绕过,
       服务端的访问日志又对 /api/log 自己跳过(server.js L12580 只跳过 2xx),
       两侧都看不见, 只有浏览器网络栈说得准. */
    if (m.method === 'Network.requestWillBeSent') {
      netSeen.push({ url: m.params.request.url, t: Date.now() });
    }
  });

  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await cmd('Network.enable');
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

  /* ================= 边界: off 正好落在行首, 且只差一条记录 =================
     这是 2026-12-12 那个缺陷的**最小复现**, 也是唯一能同时抓两处的断言.

     为什么必须有这一节, 而不是靠上面两节的"轮次不丢":
       上面两节造事件时都会先 SEEK_END, 然后打多条(日志 3 条 / 审计 1 条).
       日志那边一次推进几十行, 丢掉第一行只占总量的很小一部分 --
       轮次断言仍然是绿的, 缺陷被"概率"掩盖.
       实测: 修 /api/log 之前, 上面那一节 4/4 全过, 但这个缺陷真实存在.

       唯一可靠的抓法是把它逼到极端: 让 off **正好落在行首**, 且从 off 到文件尾
       **只有一条记录**. 这时"丢第一行"就等于"丢掉全部", 任何残留都会暴露.
     两处代码形状相同, 所以这一节能同时钉住 /api/log 与 /api/admin/audit. */
  console.log('\n=== 3. 边界: off 落在行首且只剩一条记录 ===');
  for (const key of ['log', 'audit']) {
    const el = key === 'log' ? 'spLogText' : 'spAuditText';
    const label = key === 'log' ? '运行日志' : '管理审计';
    /* 1) 先把 off 推到末尾; 2) 造**恰好一条**新记录; 3) 从旧的 off 拉一次.
       服务端若把这条完整记录当半行丢掉, 返回的 text 会是空而 next 已到末尾. */
    /* ⚠ 关键: 光"推到末尾再拉一次"不够.
       实测踩过: 运行日志那条边界断言在**缺陷存在时仍然是绿的** --
       因为从 offAtLineStart 拉回来的是 2 条记录(造的那条 + 别的请求写的),
       丢掉第一条还剩一条, textLen > 0, 断言看不出来.
       要让"丢第一行 == 丢全部"成立, 必须保证从 offAtLineStart 到文件尾
       **只有一条**记录. 做法是两步:
         a) 推到末尾, 记 offAtLineStart
         b) 造**恰好一条**, 然后**立刻**用一个不写日志的端点确认文件尾
            只比 offAtLineStart 多一条记录的量
       日志侧还有一个坑: 探针用的 spFetch 自己会产生访问日志(除了 /api/log 本身),
       所以造完事件后不能再调任何会写日志的接口. 这里改成直接用页面里的
       fetch 调 /api/log(服务端对 /api/log 自身请求不写日志, 见 server.js L12493). */
    const r = await EV(`(async function(){
      var el = ${JSON.stringify(el)};
      var key = ${JSON.stringify(key)};
      var url = key === 'log' ? '/api/log?src=out&maxKB=256&off=' : '/api/admin/audit?maxKB=256&off=';
      var st = SP[key];
      st.off = 0;
      for (var i = 0; i < 40; i++) {
        var d = await spFetch(url + st.off);
        st.off = d.next;
        if (!d.more) break;
      }
      var offAtLineStart = st.off;
      /* 造**恰好一条**新记录 */
      if (key === 'log') {
        /* 用一个绝不会被服务端记日志的路径? 没有. 404 会记一行, 正好, 就要一行.
           关键是紧接着的确认读不要再产生新行 -- 用 fetch 而不是 spFetch,
           且目标就是 /api/log 自身(服务端明确不记它的访问日志). */
        await fetch('/__edge_' + Date.now(), { cache: 'no-store' }).catch(function(){});
      } else {
        await fetch('/api/admin/challenge', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ user: 'edge_' + Date.now() }), cache: 'no-store'
        }).catch(function(){});
      }
      /* 等落盘. 这期间不能再调会写日志的接口, 所以只 sleep, 不 fetch. */
      await new Promise(function(x){ setTimeout(x, 900); });
      /* 用裸 fetch 精确拉一次(不经过 spFetch, 避免它带出别的请求) */
      var d2 = await fetch(url + offAtLineStart, {
        headers: SP.auth && SP.auth.sid ? { 'X-Admin-Sid': SP.auth.sid } : {}
      }).then(function(x){ return x.json(); });
      return JSON.stringify({
        offAtLineStart: offAtLineStart,
        next: d2.next, size: d2.size,
        textLen: (d2.text || '').length,
        lineCount: (d2.text || '').split('\\n').filter(function(s){return s.trim()}).length,
        advanced: d2.next > offAtLineStart,
        text: (d2.text || '').slice(0, 60)
      });
    })()`);
    let d = null;
    try { d = JSON.parse(r); } catch (_) {}
    if (!d) {
      fails.push(`${label} 边界: 读数失败 ${String(r).slice(0, 100)}`);
      console.log(`  [FAIL] ${label} 边界: 读数失败`);
      continue;
    }
    /* 判据: next 前进了, 就必须带回内容. 两个条件不能同时"推进了但没内容".
       ⚠ 只有 lineCount===1 时"丢第一行 == 丢全部"才成立, 这条断言才有判别力.
         多于一条时丢掉第一条还剩别的, textLen 仍然 > 0, 断言会假绿 --
         实测踩过, 所以这里把 lineCount 也报出来, 并在 >1 时提示本轮判别力不足. */
    const lostHere = d.advanced && d.textLen === 0;
    if (lostHere) {
      fails.push(`${label} 边界: off 前进 ${d.next - d.offAtLineStart} 字节但 text 为空(整条被丢)`);
      console.log(`  [FAIL] ${label} 边界: 前进 ${d.next - d.offAtLineStart} 字节, text 为空 -- 整条被丢`);
    } else if (!d.advanced) {
      fails.push(`${label} 边界: 没造出增量, 本轮无效 (服务端没写新记录?)`);
      console.log(`  [FAIL] ${label} 边界: 没有增量, 本轮无效`);
    } else {
      pass++;
      console.log(`  [OK] ${label} 边界: 前进 ${d.next - d.offAtLineStart} 字节, 带回 ${d.textLen} 字符`
        + ` (${d.lineCount} 行)`);
      if (d.lineCount > 1) {
        console.log(`  [WARN] ${label} 边界: 本轮读到 ${d.lineCount} 行, 不是单条场景 --`
          + ' 判别力不足, 缺陷在时也可能绿. 这不算失败(增量确实到达了), 但别把它当证据.');
      }
      console.log(`         ${JSON.stringify(d.text)}`);
    }
  }

  /* ================= 4. 广播必须触发"增量", 不能是"全量重拉" =================
     这是 2026-12-13 方案 D 执行过程中实测发现的坑, 必须钉住.

     背景: 前端 spSyncInvalidate 原来对**所有** key 都调 spSyncRestart, 而它对
     stream 域会置 spec.resetNext = true => spLogPull(reset=true) => SP.log.off = 0
     => 从文件尾部全量重拉.
     实测(探针抓 /api/log 的 off 参数): 走 restart 时每次广播都触发
         off参数=null   返回 22000+ 字节全文
     而广播的初衷是"有新内容, 去拿那几条增量". 全量重拉把代价从"几字节"
     变成"整个文件", 而且日志越积越大, 代价随时间线性增长 -- 比原来的轮询更糟.

     修法: stream 域改走 spSyncRun(spec, { force: true }) -- 强制越过 busy,
     但不碰 resetNext.
     实测修后: off 参数 4318 -> 4436 -> 4554 -> 4672 递增, textLen 118/118/118.

     判据: 除首帧那一次之外, 后续每一轮的 off 参数都必须是数字(不是 null).
     首帧允许 null, 因为那是"从文件尾部取一段"的初始行为, 不是广播引起的.

     ⚠⚠ 2026-12-13 方案 D 补丁: 本节必须**先回到 [运行日志] 分区**.
     上一节停在 admin 分区, 而广播现在带 "stream 域未激活就直接忽略" 的守卫 --
     log.active=false 时广播根本不会调 spSyncRun, 探针记录会是空数组,
     于是下面两条断言在空数组上**自动通过**(every([]) === true).
     实测踩过这个形状: 改完守卫后本节从"验增量"退化成"验了个寂寞".
     所以在造事件之前先 PREP('log') 把域激活, 并断言确实采到了样本. */
  console.log('\n=== 4. 广播触发增量而非全量重拉 ===');
  const incPrep = await EV(PREP('log'));
  let incState = null;
  try { incState = JSON.parse(incPrep); } catch (_) {}
  ok(!!(incState && incState.ok), '增量验证: 已回到日志分区 (log 域已激活)',
    incState ? ('textLen=' + incState.textLen) : String(incPrep).slice(0, 80));

  const probeRaw = await EV(`(async function(){
    /* 装探针, 然后造 3 次日志, 观察 off 参数 */
    window.__inc = [];
    var _f = window.spFetch;
    if (!window.__incHooked) {
      window.__incHooked = true;
      window.spFetch = function(p){
        var isLog = String(p).indexOf('/api/log') === 0;
        if (!isLog) return _f.apply(this, arguments);
        var m = /[?&]off=(\\d+)/.exec(String(p));
        var rec = { off: m ? Number(m[1]) : null, textLen: null };
        window.__inc.push(rec);
        if (window.__inc.length > 30) window.__inc.shift();
        return _f.apply(this, arguments).then(function(d){
          rec.textLen = (d.text || '').length;
          return d;
        });
      };
    }
    /* 先等一轮, 让首帧的全量走完 */
    await new Promise(function(x){ setTimeout(x, 1200); });
    window.__inc = [];
    /* 造 3 次增量, 每次隔 1.5 秒 */
    for (var i = 0; i < 3; i++) {
      await fetch('/__inc_' + Date.now() + '_' + i, { cache: 'no-store' }).catch(function(){});
      await new Promise(function(x){ setTimeout(x, 1500); });
    }
    return JSON.stringify(window.__inc);
  })()`);
  let inc = null;
  try { inc = JSON.parse(probeRaw); } catch (_) {}
  if (!inc || !Array.isArray(inc)) {
    fails.push('增量验证: 读数失败 ' + String(probeRaw).slice(0, 100));
    console.log('  [FAIL] 读数失败');
  } else if (!inc.length) {
    /* 空样本是最危险的假绿: 下面两条断言在 [] 上恒真.
       所以这里必须显式判"采到样本", 而不是让 every() 空转. */
    fails.push('增量验证: 一条样本都没采到 (log 域可能未激活, 或广播被守卫挡掉)');
    console.log('  [FAIL] 一条 /api/log 样本都没采到 -- 本轮无法判断增量行为');
  } else {
    const full = inc.filter((x) => x.off === null && x.textLen > 1000);
    const incs = inc.filter((x) => x.off !== null);
    console.log(`  共 ${inc.length} 次 /api/log 请求: 增量 ${incs.length} 次, 全量 ${full.length} 次`);
    inc.slice(-6).forEach((x) => {
      console.log(`    off=${x.off === null ? 'null(全量)' : x.off}  textLen=${x.textLen}`);
    });
    ok(full.length === 0,
      '广播触发的都是增量拉取 (没有 off=null 的全量重拉)', full.length ? `${full.length} 次全量` : '0 次');
    /* 增量请求的 off 必须是递增的. 若反复回到小值, 说明 resetNext 还在生效. */
    const offs = incs.map((x) => x.off);
    const monotonic = offs.every((v, i) => i === 0 || v >= offs[i - 1]);
    ok(monotonic, 'off 参数单调递增 (没被重置回 0)', offs.length ? offs.join(' -> ') : 'n/a');
  }

  /* ================= 5. RT-12: 非日志分区不得产生 /api/log 请求 =================
     钉的是 2026-12-13 用户真机报的那个现象:

         B机在 [视频播放] / [搜索与索引] 时, 服务端日志持续成对出现
             GET 200 /api/play/jobs 0ms
             sync broadcast keys=log clients=2
         而在 [字幕样式] / [共享文件夹] 等分区不出现.

     根因: log() 每写一行日志就广播 keys=log; 前端 spSyncInvalidate 只挡 manual 域,
     stream 域(log/audit) 的 manual 恒为 false, 于是**不在日志分区也照样拉**.
     而 log() 是每条请求都写的, 所以"别的分区在轮询"本身就制造持续的日志拉取.
     (2026-12-14 起这两行诊断落在 server.diag.log, 不再写 server.out.log;
      根因与判据都不变 -- 见 test/定案-日志通道分文件-2026-12-14.md.)

     为什么前面的小节全都看不见这个问题:
     1/2/3/4 节全部在**日志域已激活**的前提下测量 -- 它们问的是"在该分区时快不快",
     没有人问"不在该分区时该不该发". 这正是"回归全绿 != 没问题"的又一例.

     ⚠⚠ 本节的判据必须有**阳性对照**, 否则会假绿:
        "0 次 /api/log" 在两种情况下都成立 -- 守卫生效了, 或者页面根本死了/没轮询.
        所以同时断言 jobs 请求 > 0 (证明页面活着, 广播确实在产生),
        以及 log/audit 域的 active 确实是 false (证明进的是正确的前提).
        没有阳性对照的"0"什么也证明不了. */
  console.log('\n=== 5. RT-12: 非日志分区不得拉日志 ===');
  const idlePrep = await EV(PREP('play'));
  let ip = null;
  try { ip = JSON.parse(idlePrep); } catch (_) {}
  const idleStateRaw = await EV(`JSON.stringify({
    sec: SP.sec,
    logActive: !!SyncBus.specs.log.active,
    auditActive: !!SyncBus.specs.audit.active,
    admin: !!SP.admin
  })`);
  let idleState = null;
  try { idleState = JSON.parse(idleStateRaw); } catch (_) {}
  console.log(`  停在分区 ${idleState && idleState.sec}, log.active=${idleState && idleState.logActive},`
    + ` audit.active=${idleState && idleState.auditActive}`);

  ok(!!(idleState && idleState.sec === 'play' && idleState.logActive === false && idleState.auditActive === false),
    'RT-12 前提: 停在 [视频播放], 且 log/audit 两域确实未激活',
    idleStateRaw);

  const IDLE_MS = 20000;
  const netMark = netSeen.length;
  await sleep(IDLE_MS);
  const idleSlice = netSeen.slice(netMark);
  const countIn = (frag) => idleSlice.filter((r) => r.url.indexOf(frag) >= 0).length;
  const nLog = countIn('/api/log');
  const nAudit = countIn('/api/admin/audit');
  const nJobs = countIn('/api/play/jobs');

  console.log(`  ${IDLE_MS / 1000}s 内浏览器实际发出: /api/log=${nLog}  /api/admin/audit=${nAudit}`
    + `  /api/play/jobs=${nJobs}  (共 ${idleSlice.length} 个请求)`);

  /* 阳性对照: 没有这一条, 下面的 0 可能只是"页面没在工作" */
  ok(nJobs > 0, 'RT-12 阳性对照: [视频播放] 期间确实在轮询 (jobs > 0, 说明广播在产生)', nJobs);

  ok(nLog === 0, 'RT-12: 停在非日志分区时, 不得发出任何 /api/log 请求', nLog);
  ok(nAudit === 0, 'RT-12: 停在非日志分区时, 不得发出任何 /api/admin/audit 请求', nAudit);

  /* 顺带钉住隐藏缓冲: 没打开日志分区, SP.log.text 不该增长.
     成因同 RT-12 -- spStreamPull 里 st.text += d.text 是无条件执行的,
     只有 DOM 写入被 if (pre) 挡掉. */
  const bufNow = await EV(`(SP.log && SP.log.text || '').length`);
  await sleep(3000);
  const bufLater = await EV(`(SP.log && SP.log.text || '').length`);
  ok(typeof bufNow === 'number' && typeof bufLater === 'number' && bufLater === bufNow,
    'RT-12: 非日志分区下 SP.log.text 缓冲不增长 (隐藏节点不该被喂数据)',
    bufNow + ' -> ' + bufLater);

  /* ================= 6. 汇总 ================= */
  console.log('\n=== 6. 汇总 ===');
  if (results.log) console.log(`  运行日志: 中位 ${results.log.p50} ms / 最坏 ${results.log.max} ms`);
  if (results.audit) console.log(`  管理审计: 中位 ${results.audit.p50} ms / 最坏 ${results.audit.max} ms`);
  if (results.log && results.audit) {
    const ratio = (results.audit.p50 / results.log.p50).toFixed(1);
    console.log(`  延迟比 ${ratio}x`);

    /* ⚠⚠ 2026-12-13 方案 D 之后这条断言的语义变了, 必须重写.
       旧判据: "延迟比落在 1.5x - 8x". 前提是"延迟由 interval 决定", 所以
       interval 是 5000 / 1500 = 3.3 倍时, 延迟比也该在 3.3 附近.
       现在两条流都走 SSE 推送, interval 拉长到 15000 只当断线兜底,
       实际延迟由 SYNC_MERGE_MS(50ms) + 往返 决定, 与 interval 无关.
       实测两流都是 97-100ms, 比值 1.0x -- 这恰恰是方案 D 成功的证据.

       新判据只钉一件事: **两条流都接近推送的理论下限**, 不能有一个还挂在旧路径上.
       下限的估计: 50ms 合并窗口 + 本地回环往返, 给到 300ms 都是宽松的.
       若某一流仍在轮询, 它的延迟会是 interval 级(15000ms), 这条必然红. */
    const PUSH_CEIL = 300;
    ok(results.log.p50 <= PUSH_CEIL,
      `运行日志走推送 (中位 <= ${PUSH_CEIL} ms, 远低于 interval)`, results.log.p50 + ' ms');
    ok(results.audit.p50 <= PUSH_CEIL,
      `管理审计走推送 (中位 <= ${PUSH_CEIL} ms, 远低于 interval)`, results.audit.p50 + ' ms');
    /* 两条流都接近下限时, 比值应该接近 1. 给宽区间只为拦住"一个快一个慢"的局面. */
    ok(Number(ratio) >= 0.3 && Number(ratio) <= 3,
      '两流延迟同量级 (比值 0.3x - 3x): 没有哪一条还挂在轮询上', ratio + 'x');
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
