/* 端到端走一遍流程 (2026-12-12)

   钉的是什么:
     按真实操作路径点一遍 -- 切分区 / 展开收起面板 / 进出全屏 / 切主题 / 切视口 --
     全程 window.onerror 与 console.error 必须为 0, 每一步之后页面不能塌.

   为什么需要这一支:
     现有 mobilecheck / widecheck / landscapecheck 都是**量布局**, 不是**走流程**.
     它们不会点按钮, 所以抓不到"点了某颗按钮之后状态坏了"这类问题.
     2026-12-12 那次"管理审计文本区自己跳"就是典型: 十支套件全绿, 因为没有一支
     会去点管理页的折叠面板再看一眼.

   与 sbrepaint.mjs 的分工:
     sbrepaint  只盯"重画后滚动位置"这一条契约, 精确到 px.
     e2e        只盯"点了这么多下, 有没有报错 / 有没有塌", 不求精度求覆盖面.
     两者互补: sbrepaint 抓得到具体数值, e2e 抓得到"还有别的地方炸了".

   为什么每步都断言 body 高度 > 0:
     整页塌陷 (display:none / 高度归零 / 白屏) 是"JS 没报错但页面废了"的典型形态.
     只查 onerror 会漏掉它.

   用法: node test/e2e.mjs
   前置: 服务在 127.0.0.1:8787 跑着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/e2e.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9506);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-e2e-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--window-size=1313,900', 'about:blank',
], { stdio: 'ignore' });

let ws = null;
let id = 0;
const pend = new Map();
/* 全程收集的 JS 异常与 console.error. 这是本套件的核心产出. */
const jsErrors = [];
const consoleErrors = [];
const netFails = [];

const cmd = (method, params) => new Promise((res) => {
  const i = ++id; pend.set(i, res);
  try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
  setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 20000);
});
const EV = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.timeout) return 'TIMEOUT';
  if (r.result && r.result.exceptionDetails) {
    /* 页面里 await 抛出来的异常也算一条 -- 但要区分"我故意探的"与"真的炸了".
       这里一律记下来, 由调用方决定算不算失败. */
    return 'ERR ' + String((r.result.exceptionDetails.exception || {}).description
      || r.result.exceptionDetails.text || '').slice(0, 200);
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
};

let pass = 0;
const fails = [];
const ok = (cond, name, got) => {
  if (cond) { pass++; console.log('  [OK] ' + name + (got === undefined ? '' : '  [' + got + ']')); }
  else { fails.push(name + ' | got=' + JSON.stringify(got)); console.log('  [FAIL] ' + name + '  got=' + JSON.stringify(got)); }
};

/** 每一步之后查"页面还在不在": 高度, 关键容器, 有没有变白屏. */
const HEALTH = `(function(){
  var b = document.body;
  var r = b.getBoundingClientRect();
  var cs = getComputedStyle(b);
  return JSON.stringify({
    h: Math.round(r.height),
    docH: document.documentElement.scrollHeight,
    display: cs.display,
    visibility: cs.visibility,
    bg: cs.backgroundColor,
    hasSetPage: !!document.getElementById('setPage'),
    hasNav: !!document.getElementById('spNav')
  });
})()`;

const healthCheck = async (label) => {
  const raw = await EV(HEALTH);
  let h = null;
  try { h = JSON.parse(raw); } catch (_) {}
  if (!h) { fails.push(label + ': 读不到页面状态'); console.log(`  [FAIL] ${label}: 读不到页面状态 ${String(raw).slice(0, 120)}`); return false; }
  const bad = [];
  if (h.h <= 0) bad.push('body 高度 ' + h.h);
  if (h.docH <= 0) bad.push('文档高 ' + h.docH);
  if (h.display === 'none') bad.push('body display:none');
  if (h.visibility === 'hidden') bad.push('body visibility:hidden');
  if (h.bg === 'rgba(0, 0, 0, 0)' || h.bg === 'transparent') bad.push('body 背景透明');
  if (!h.hasSetPage) bad.push('缺 #setPage');
  if (!h.hasNav) bad.push('缺 #spNav');
  if (bad.length) {
    fails.push(label + ': ' + bad.join(' / '));
    console.log(`  [FAIL] ${label}: ${bad.join(' / ')}`);
    return false;
  }
  pass++;
  console.log(`  [OK] ${label}  (body ${h.h} / 文档 ${h.docH})`);
  return true;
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
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = (m.params && m.params.exceptionDetails) || {};
      const txt = String((d.exception && d.exception.description) || d.text || 'exception').slice(0, 300);
      jsErrors.push(txt);
    } else if (m.method === 'Log.entryAdded') {
      const e = m.params && m.params.entry;
      if (e && e.level === 'error') consoleErrors.push(String(e.text).slice(0, 300));
    } else if (m.method === 'Network.loadingFailed') {
      const p = m.params || {};
      /* 被取消的请求 (导航打断) 不算失败; 只记真正的加载失败 */
      if (p.canceled) return;
      netFails.push(String(p.errorText || 'loadingFailed').slice(0, 120));
    }
  });
  await cmd('Runtime.enable');
  await cmd('Log.enable');
  await cmd('Network.enable');

  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });

  /* ---- 1. 打开设置页 ---- */
  console.log('\n=== 1. 打开设置页 ===');
  await cmd('Page.navigate', { url: BASE + '/settings' });
  await sleep(3200);
  await healthCheck('设置页首屏');

  /* ---- 2. 依次点 11 个分区 ---- */
  console.log('\n=== 2. 依次点侧栏 11 个分区 ===');
  const secs = ['cue', 'homegrid', 'folders', 'users', 'thumb', 'cache', 'play', 'search', 'status', 'log', 'admin'];
  /* cue(字幕样式) 是个特例: 它的内容**静态写死在 HTML 里**, 没有 div[id$="Body"] 容器,
     也没有渲染函数. 实测踩过: 按 "spCueBody" 去找得到 null, 被误报成"分区坏了".
     它的判据只能是"section 存在且里面有内容", 不是"body 有子节点". */
  for (const s of secs) {
    const r = await EV(`(function(){
      var b = document.querySelector('[data-sec="${s}"]');
      if (!b) return 'no-btn';
      b.click();
      return 'ok';
    })()`);
    if (r !== 'ok') {
      fails.push(`分区 ${s}: 找不到按钮`);
      console.log(`  [FAIL] 分区 ${s}: ${r}`);
      continue;
    }
    await sleep(900);
    const raw = await EV(`(function(){
      var b = document.body.getBoundingClientRect();
      var cur = document.querySelector('[data-sec="${s}"]');
      var cap = '${s}'.charAt(0).toUpperCase() + '${s}'.slice(1);
      /* homegrid 的 section id 是 spHomeGrid(驼峰)且没有 spHomegridBody 容器, 专用映射. */
      var isHgc = '${s}' === 'homegrid';
      var body = isHgc ? null : document.getElementById('sp' + cap + 'Body');
      var sec = document.getElementById(isHgc ? 'spHomeGrid' : ('sp' + cap));
      return JSON.stringify({
        h: Math.round(b.height),
        active: cur ? cur.getAttribute('aria-current') : null,
        bodyH: body ? Math.round(body.getBoundingClientRect().height) : null,
        bodyKids: body ? body.children.length : null,
        secH: sec ? Math.round(sec.getBoundingClientRect().height) : null,
        secKids: sec ? sec.children.length : null
      });
    })()`);
    let d = null;
    try { d = JSON.parse(raw); } catch (_) {}
    if (!d) { fails.push(`分区 ${s}: 读不到状态`); console.log(`  [FAIL] 分区 ${s}: 读不到状态`); continue; }
    /* 判据: 点完之后这颗按钮变成当前项, 且该分区**有可见内容**.
       有 Body 容器的看 body 子节点; 没有的(静态分区)看 section 自身. */
    const isActive = d.active === 'true';
    const hasBody = d.bodyKids !== null ? d.bodyKids > 0 : (d.secKids !== null && d.secKids > 1);
    const height = d.bodyH !== null ? d.bodyH : d.secH;
    if (isActive && hasBody && d.h > 0) {
      pass++;
      console.log(`  [OK] 分区 ${s}  (active, ${height}px, ${d.bodyKids !== null ? d.bodyKids + ' 个 body 子节点' : d.secKids + ' 个 section 子节点'})`);
    } else {
      fails.push(`分区 ${s}: active=${isActive} bodyKids=${d.bodyKids} secKids=${d.secKids} h=${d.h}`);
      console.log(`  [FAIL] 分区 ${s}: active=${isActive} bodyKids=${d.bodyKids} secKids=${d.secKids} h=${d.h}`);
    }
  }

  /* ---- 3. 折叠面板: 全部收起 -> 全部展开 ---- */
  console.log('\n=== 3. 折叠面板全收全展 ===');
  for (const sec of ['thumb', 'cache', 'play', 'search', 'status', 'admin']) {
    const r = await EV(`(async function(){
      var host = document.querySelector('.sp-acc-all[data-sec="${sec}"]');
      if (!host) return 'no-host';
      var btn = host.querySelector('button');
      if (!btn) return 'no-btn';
      btn.click();                                  // 第一击: 全部收起
      await new Promise(function(x){ setTimeout(x, 500); });
      var accs = document.querySelectorAll('#sp${sec.charAt(0).toUpperCase() + sec.slice(1)}Body .acc');
      var openAfterCollapse = 0;
      accs.forEach(function(a){ if (a.classList.contains('open')) openAfterCollapse++; });
      btn.click();                                  // 第二击: 全部展开
      await new Promise(function(x){ setTimeout(x, 500); });
      var openAfterExpand = 0;
      accs.forEach(function(a){ if (a.classList.contains('open')) openAfterExpand++; });
      return JSON.stringify({ n: accs.length, collapsed: openAfterCollapse, expanded: openAfterExpand });
    })()`);
    let d = null;
    try { d = JSON.parse(r); } catch (_) {}
    if (!d) {
      fails.push(`折叠 ${sec}: 读不到状态 (${String(r).slice(0, 80)})`);
      console.log(`  [FAIL] 折叠 ${sec}: ${String(r).slice(0, 100)}`);
      continue;
    }
    if (d.n === 0) {
      /* ⚠ 这里**不能**静默 SKIP (2026-12-12 实测):
         如果选择器写错 / 容器的 id 改名 / 面板结构改了类名, accs.length 就会是 0,
         于是五条折叠断言全部消失, 套件报告"全绿". 实测: 把选择器改成
         '#spThumbBodyZZZ .acc' 之后, 输出变成 5 条 [SKIP] + "26 通过 / 0 失败".
         一支"什么都没测却报绿"的套件比没有更坏 -- 它给出的是"已验证"的错觉.
         所以这里判红, 并说清"要么这个分区真的不该有面板(那就把它从列表里删掉),
         要么选择器错了". */
      fails.push(`折叠 ${sec}: 面板数为 0, 要么选择器错了要么该分区不该在列表里`);
      console.log(`  [FAIL] 折叠 ${sec}: 面板数为 0 -- 选择器写错或结构变了, 不是"没有面板"`);
      continue;
    }
    /* 收起后应全关, 展开后应全开. 若两态一样说明按钮没接上 */
    const okCollapse = d.collapsed === 0;
    const okExpand = d.expanded === d.n;
    if (okCollapse && okExpand) {
      pass++;
      console.log(`  [OK] 折叠 ${sec}  (${d.n} 个面板: 收 -> 0 开, 展 -> ${d.expanded} 开)`);
    } else {
      fails.push(`折叠 ${sec}: 收后 ${d.collapsed} 开 / 展后 ${d.expanded}/${d.n} 开`);
      console.log(`  [FAIL] 折叠 ${sec}: 收后 ${d.collapsed} 开 / 展后 ${d.expanded}/${d.n} 开`);
    }
  }

  /* ---- 4. 运行日志: 进全屏 -> 滚一下 -> 退出 ---- */
  console.log('\n=== 4. 运行日志全屏进出 ===');
  await EV(`(function(){ var b=document.querySelector('[data-sec="log"]'); if(b) b.click(); return 1 })()`);
  await sleep(1200);
  const lg = await EV(`(async function(){
    var pre0 = document.getElementById('spLogText');
    if (!pre0) return 'no-pre';
    var h0 = pre0.clientHeight;
    var big = document.querySelector('[data-a="lg-big"]');
    if (!big) return 'no-big-btn';
    big.click();
    await new Promise(function(x){ setTimeout(x, 1200); });
    var pre1 = document.getElementById('spLogText');
    if (!pre1) return 'pre-gone-after-big';
    var h1 = pre1.clientHeight;
    var canScroll = pre1.scrollHeight > pre1.clientHeight + 1;
    pre1.scrollTop = Math.floor((pre1.scrollHeight - pre1.clientHeight) / 2);
    await new Promise(function(x){ setTimeout(x, 200); });
    var scrolled = Math.round(pre1.scrollTop);
    /* 退出: 全屏工具条上的那颗 */
    var exit = document.querySelector('#spLogBody .lg-bar [data-a="lg-big"]')
      || document.querySelector('.lg-bar button[data-a$="big"]');
    if (!exit) return 'no-exit-btn';
    exit.click();
    await new Promise(function(x){ setTimeout(x, 1200); });
    var pre2 = document.getElementById('spLogText');
    return JSON.stringify({ h0: h0, h1: h1, canScroll: canScroll, scrolled: scrolled,
      backH: pre2 ? pre2.clientHeight : null, back: !!pre2 });
  })()`);
  let L = null;
  try { L = JSON.parse(lg); } catch (_) {}
  if (!L) {
    fails.push('运行日志全屏: ' + String(lg).slice(0, 100));
    console.log(`  [FAIL] 运行日志全屏: ${String(lg).slice(0, 120)}`);
  } else {
    ok(L.h1 > L.h0, '全屏后文本区变高', `${L.h0} -> ${L.h1}`);
    ok(L.canScroll, '全屏后仍能滚', L.canScroll);
    ok(L.scrolled > 0, '全屏后滚动生效', L.scrolled);
    ok(L.back && L.backH === L.h0, '退出全屏后高度复原', `${L.backH} vs ${L.h0}`);
  }
  await healthCheck('运行日志全屏进出后');

  /* ---- 5. 切主题来回一次 ---- */
  console.log('\n=== 5. 切主题 ===');
  for (const t of ['dark', 'light']) {
    await EV(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(t)}); 1`);
    await sleep(400);
    const raw = await EV(`(function(){
      var bcs = getComputedStyle(document.body);
      return JSON.stringify({ theme: document.documentElement.getAttribute('data-theme'),
        bg: bcs.backgroundColor });
    })()`);
    let d = null;
    try { d = JSON.parse(raw); } catch (_) {}
    if (!d) { fails.push(`切主题 ${t}: 读不到`); continue; }
    const transparent = !d.bg || d.bg === 'rgba(0, 0, 0, 0)';
    ok(d.theme === t && !transparent, `切到 ${t} 生效且背景不透明`, `${d.theme} / ${d.bg}`);
  }

  /* ---- 6. 切视口 ---- */
  console.log('\n=== 6. 切视口 ===');
  const viewports = [
    { w: 1313, h: 900, label: '桌面 1313' },
    { w: 900, h: 800, label: '中间 900' },
    { w: 560, h: 800, label: '手机段 560' },
    { w: 361, h: 645, label: '真机 361' },
  ];
  for (const v of viewports) {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width: v.w, height: v.h, deviceScaleFactor: 1, mobile: v.w <= 560,
    });
    await sleep(700);
    const raw = await EV(`(function(){
      return JSON.stringify({
        iw: innerWidth,
        bodyH: Math.round(document.body.getBoundingClientRect().height),
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        hasSetPage: !!document.getElementById('setPage')
      });
    })()`);
    let d = null;
    try { d = JSON.parse(raw); } catch (_) {}
    if (!d) { fails.push(`视口 ${v.label}: 读不到`); continue; }
    const bad = [];
    if (d.iw !== v.w) bad.push(`innerWidth ${d.iw} != ${v.w}`);
    if (d.bodyH <= 0) bad.push('body 高 ' + d.bodyH);
    if (!d.hasSetPage) bad.push('缺 #setPage');
    /* 横向溢出只在桌面段断言: 手机段本来就有横向滚动的容器(面包屑), 不算故障 */
    if (v.w >= 900 && d.overflowX) bad.push('横向溢出');
    if (bad.length) {
      fails.push(`视口 ${v.label}: ${bad.join(' / ')}`);
      console.log(`  [FAIL] ${v.label}: ${bad.join(' / ')}`);
    } else {
      pass++;
      console.log(`  [OK] ${v.label}  (iw=${d.iw}, body ${d.bodyH})`);
    }
  }
  /* 还原成桌面, 后面还要用 */
  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await sleep(400);

  /* ---- 7. 回主页 ---- */
  console.log('\n=== 7. 回主页 ===');
  await cmd('Page.navigate', { url: BASE + '/' });
  await sleep(3000);
  const home = await EV(`(function(){
    var main = document.getElementById('main');
    return JSON.stringify({
      hasMain: !!main,
      cards: main ? main.querySelectorAll('.card').length : 0,
      gridInMain: main ? !!main.querySelector('.grid') : false,
      bodyH: Math.round(document.body.getBoundingClientRect().height),
      docH: document.documentElement.scrollHeight
    });
  })()`);
  let H = null;
  try { H = JSON.parse(home); } catch (_) {}
  if (!H) {
    fails.push('主页: 读不到状态');
    console.log('  [FAIL] 主页: 读不到状态');
  } else {
    /* 主页卡片挂在 <main id="main"> 里, 不是挂在某个 .grid 上 --
       实测踩过: 按 .grid 找会得到 0 张卡, 误报成"主页空了". */
    ok(H.hasMain, '主页有 <main id="main">', H.hasMain);
    ok(H.cards > 0, '主页有卡片', H.cards);
    ok(H.docH > 100, '主页文档高度正常', H.docH);
  }

  /* ---- 8. 汇总 JS 错误 ---- */
  console.log('\n=== 8. 全程 JS 异常与 console.error ===');
  console.log(`  Runtime.exceptionThrown: ${jsErrors.length} 条`);
  for (const e of jsErrors.slice(0, 8)) console.log('    ' + e.replace(/\n/g, ' ').slice(0, 180));
  console.log(`  Log.entryAdded(error):   ${consoleErrors.length} 条`);
  for (const e of consoleErrors.slice(0, 8)) console.log('    ' + e.replace(/\n/g, ' ').slice(0, 180));
  console.log(`  Network.loadingFailed:   ${netFails.length} 条`);
  for (const e of netFails.slice(0, 5)) console.log('    ' + e);

  /* 这三条是本套件的主断言. 但要说清一条: 已知的, 与本次流程无关的报错要先排除,
     否则套件一上线就红, 然后被当成噪声关掉 -- 那等于没写.
     目前没有已知白名单, 所以判据就是 0. 真出现需要豁免的, 加在这里并写明理由. */
  ok(jsErrors.length === 0, '全程无未捕获 JS 异常', jsErrors.length);
  ok(consoleErrors.length === 0, '全程无 console.error', consoleErrors.length);
  /* 网络失败不判红: 页面里有一些探测型请求(如 /api/thumbcache 未配置时)本来就可能失败.
     只在数量异常多时提示, 不阻塞. */
  if (netFails.length > 10) {
    console.log(`  [WARN] 网络加载失败 ${netFails.length} 条, 数量偏多, 建议人工看一眼`);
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
