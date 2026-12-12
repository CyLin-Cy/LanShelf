/* 重画后滚动位置不变 (2026-12-12)

   钉的是什么契约:
     渲染函数换掉 DOM 之后, 文本区的滚动位置必须原样保留 -- 用户看到一半的日志 /
     审计不该因为后台一次轮询重画就跳回顶部或甩到底部.

   为什么需要这一支 (不是"防这次这条"):
     全项目只有两个渲染函数会去读旧节点的滚动状态 -- spRenderLog 与 spRenderAudit.
     它们都写着"先记 oldPre.scrollTop, 换完 DOM 再恢复". 但那两句只在**本函数自己**
     换 DOM 时才成立. 一旦调用方抢先 box.innerHTML 把旧 pre 删掉, 被调方查到的
     oldPre 就是 null, oldTop 退成 0 / atEnd 退成 true, 于是:
         跟随开 -> 跳到最底;  跟随关 -> 跳到最顶.
     2026-12-12 真机报的"管理审计每 10 秒自己跳"正是这条: spRenderAdmin 先整块换
     #spAdminBody, 再调 spRenderAudit, 周期等于 sess 域的 10 秒轮询.

     spRenderLog 现在没出问题, 靠的是"log 分区没有 snapshot 域会抢先换 DOM"这个
     **巧合** -- 它自己没有防线. 哪天有人给 log 分区加一条 snapshot 域(比如日志文件
     大小), 它会立刻变成一模一样的缺陷, 而现有十支套件没有一支会变红.

   为什么用"主动调 spRenderAdmin"而不是"等 10 秒轮询":
     等轮询依赖"有一条活跃的远程管理员会话"才会让 sess 的 sig 变化. 那条会话过期 /
     被踢 / 换台没人登录的机器跑回归, sig 恒等, spRenderAdmin 一次都不调用, 断言恒绿.
     一支永远绿的套件等于没有. 主动触发无条件可复现, 而且覆盖所有走 spRenderAdmin
     的路径, 不限于 sess 这一条触发源.

   ⚠ 防假绿: 每次重画后都比对 <pre> 的节点引用. 引用没变说明这次根本没换 DOM
     (面板关着 / 渲染早退), 那条用例不算数, 直接判 FAIL. 少了这一步, 一支"什么都没做"
     的套件也会全绿.

   用法: node test/sbrepaint.mjs
   前置: 服务在 127.0.0.1:8787 跑着 (本机免密, SP.admin 直接为 true, 不过两道墙)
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
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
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

/* 进管理分区, 展开审计面板, 并把旧 pre 的节点引用存在 window 上供比对. */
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
  window.__rp = { node: pre, rounds: 0 };
  return 'ok|admin=' + SP.admin + '|sh=' + pre.scrollHeight + '|ch=' + pre.clientHeight
    + '|canScroll=' + (pre.scrollHeight > pre.clientHeight + 1);
})()`;

/* 摆跟随 + 摆位置, 记下节点引用与 scrollTop. */
const SETUP = (follow, where) => `(async function(){
  var pre = document.getElementById('spAuditText');
  if (!pre) return 'no-pre';
  if (typeof spFollowSet === 'function') spFollowSet('au', ${follow ? 'true' : 'false'});
  await new Promise(function(r){ setTimeout(r, 150); });
  var max = pre.scrollHeight - pre.clientHeight;
  if (${JSON.stringify(where)} === 'top') pre.scrollTop = 0;
  else if (${JSON.stringify(where)} === 'mid') pre.scrollTop = Math.floor(max / 2);
  else pre.scrollTop = max;
  await new Promise(function(r){ setTimeout(r, 200); });
  window.__rp.node = pre;
  window.__rp.rounds++;
  return JSON.stringify({
    follow: (typeof SP !== 'undefined' && SP.audit) ? SP.audit.follow : null,
    top: Math.round(pre.scrollTop), max: max,
    sh: pre.scrollHeight, ch: pre.clientHeight,
    tag: window.__rp.rounds
  });
})()`;

/* 主动触发那条"先换 DOM 再渲染"的路径, 再读回状态.
   nodeChanged 是关键: 没换节点说明这条用例没走到被测代码. */
const TRIGGER = `(function(){
  var before = window.__rp.node;
  var beforeTop = before ? Math.round(before.scrollTop) : null;
  if (typeof spRenderAdmin !== 'function') return JSON.stringify({err:'no-fn'});
  spRenderAdmin();
  var now = document.getElementById('spAuditText');
  if (!now) return JSON.stringify({err:'pre-gone', nodeChanged: true});
  return JSON.stringify({
    nodeChanged: now !== before,
    beforeTop: beforeTop,
    afterTop: Math.round(now.scrollTop),
    max: now.scrollHeight - now.clientHeight,
    sh: now.scrollHeight, ch: now.clientHeight,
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
    { id: 'A', follow: false, where: 'mid', label: '跟随关 + 翻到中间' },
    { id: 'B', follow: false, where: 'top', label: '跟随关 + 停在顶部' },
    { id: 'C', follow: true, where: 'mid', label: '跟随开 + 翻到中间' },
    { id: 'D', follow: true, where: 'bottom', label: '跟随开 + 停在底部' },
  ];

  let pass = 0;
  const fails = [];
  for (const c of cases) {
    const s0 = await EV(SETUP(c.follow, c.where));
    let a = null;
    try { a = JSON.parse(s0); } catch (_) { fails.push(`${c.id} 摆状态失败 ${s0}`); continue; }
    if (a === null || a.top === undefined) { fails.push(`${c.id} 摆状态失败 ${s0}`); continue; }

    const raw = await EV(TRIGGER);
    let b = null;
    try { b = JSON.parse(raw); } catch (_) { fails.push(`${c.id} 触发失败 ${raw}`); continue; }

    console.log(`\n  ${c.id} ${c.label}`);
    console.log(`    摆好: top=${a.top} max=${a.max} sh=${a.sh} ch=${a.ch} follow=${a.follow}`);
    if (b.err) {
      fails.push(`${c.id} ${b.err}`);
      console.log(`    判定: [FAIL] 触发后拿不到 pre (${b.err})`);
      continue;
    }
    console.log(`    重画后: top=${b.afterTop} max=${b.max} follow=${b.follow} `
      + `节点已换=${b.nodeChanged}`);
    /* 防假绿: 节点没换 = 这次根本没走到被测代码, 该用例不算数 */
    if (!b.nodeChanged) {
      fails.push(`${c.id} 重画没有换掉 DOM, 用例没走到被测路径`);
      console.log('    判定: [FAIL] 节点没换, 这次没走到被测路径 (面板关着 / 渲染早退)');
      continue;
    }
    const moved = Math.abs(b.afterTop - b.beforeTop);
    const ok = moved <= 4;
    if (ok) pass++; else fails.push(`${c.id} 位置跳了 ${b.beforeTop} -> ${b.afterTop}`);
    console.log(`    判定: ${ok ? '[OK]' : '[FAIL]'} 位置变化 ${moved}px (允许 <= 4)`);
  }

  /* 运行日志那侧做同构对照: spRenderLog 自己不换 DOM, 直接调它是"原地重画",
     位置理应保留. 这条不是防这次的缺陷, 是钉住"两个文本区行为一致".
     ⚠ log 分区没有 snapshot 域, 所以这里只能主动调, 无法复现"被抢先换 DOM"的场景 --
       真出现那种场景时, 本套件管不到, 只能靠"新加 snapshot 域时同步改 spRenderLog". */
  const logPrep = await EV(`(async function(){
    if (typeof spApplySec === 'function') { spApplySec('log'); spShowSec('log'); }
    await new Promise(function(r){ setTimeout(r, 2600); });
    var pre = document.getElementById('spLogText');
    if (!pre) return 'no-pre';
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
    console.log('\n  E 运行日志 同构对照 (主动重画, 位置应保留)');
    if (!lb || lb.afterTop === null) {
      fails.push('E 运行日志重画后拿不到 pre');
      console.log('    判定: [FAIL] 重画后拿不到 pre');
    } else {
      console.log(`    摆好: top=${lp.top} max=${lp.max}`);
      console.log(`    重画后: top=${lb.afterTop} 节点已换=${lb.nodeChanged}`);
      const moved = Math.abs(lb.afterTop - lb.beforeTop);
      const ok = moved <= 4;
      if (ok) pass++; else fails.push(`E 运行日志位置跳了 ${lb.beforeTop} -> ${lb.afterTop}`);
      console.log(`    判定: ${ok ? '[OK]' : '[FAIL]'} 位置变化 ${moved}px (允许 <= 4)`);
    }
  }

  console.log(`\n  合计: ${pass} 通过 / ${fails.length} 失败`);
  if (fails.length) { fails.forEach((f) => console.log('    ' + f)); process.exitCode = 1; }
} catch (e) {
  console.log('  出错: ' + (e && e.message || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { chrome.kill(); } catch (_) {}
  /* 必须等 Chrome 真退出再删 profile: 不等会因文件占用抛 EPERM, 残留的 Chrome
     还会抢资源把下一支套件(如 tmodel)顶成"服务没起来". runall 串行跑时实测踩过. */
  for (let i = 0; i < 30; i++) {
    if (chrome.exitCode !== null || chrome.signalCode !== null) break;
    await sleep(100);
  }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
