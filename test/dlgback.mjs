/* ================= 提示弹窗的返回键消费 (2026-11-07) =================
   用户报: 高级设置页点 [恢复默认] / [清除] / [清除全部缓存] 出提示弹窗,
   在弹窗界面按"返回"键却直接回了主页; 应该退回高级设置页(其实是关掉弹窗,留在原地).

   病根: #spAsk 是纯 DOM 层, spDialog 只摘 hidden + 挂 Promise, 不写历史;
   popstate 判"最上层界面"只看 add/pick/browse/setPage, 弹窗对返回键不可见,
   这一击被当成设置页本体 -> spExitTop -> SET_DOC 下 spExitOn 步进退栈 -> 跨文档回主页.
   修法: spDialog 在用户手势里压一条 {spdlg:1} 影子条目, popstate 最前面让弹窗
   先消费这一击(见 index.html 里 spDlgFrameId 的注释). 不复用旧方案.
   2026-11-07 双击返回守卫落地后, 弹窗之后的"退出界面"从一击改成两击, 本套件的
   A6/B4/D4 等断言同步更新; 守卫自身的完整行为验证见 test/guardback.mjs.

   这里跑真 Chrome(CDP), 用 Page.navigateToHistoryEntry 做**浏览器级**历史 traverse
   (等同工具栏返回), 而不是只调 history.back(). 两种设置页形态都钉:
     A. /settings 独立文档  B. 主页内嵌设置页
   每条都验: 弹窗关 / 画面留在原层 / 没有跨文档回主页 / 没有 JS 异常.
   只读: 全程只开弹窗 + 点[取消] + 按返回, 不发任何写请求, 服务器配置一个字节不改.

   用法:
     node test/dlgback.mjs                        # 默认 http://127.0.0.1:8799/
     BASE=http://127.0.0.1:8787/ node test/dlgback.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'dlgback.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8799/';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9337);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-dlgback-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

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
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };
  /* 浏览器级返回: 走 CDP 的真实历史 traverse, 与工具栏 [←] / 系统返回键同一条路径.
     同文档条目也列在 getNavigationHistory 里; 没有可退条目时退回 history.back(). */
  const navBack = async () => {
    const h = await cmd('Page.getNavigationHistory');
    const es = (h.result && h.result.entries) || [];
    const i = (h.result && h.result.currentIndex) || 0;
    if (i > 0 && es[i - 1]) await cmd('Page.navigateToHistoryEntry', { entryId: es[i - 1].id });
    else await EV('history.back(); 1');
    await sleep(600);
  };
  const state = () => EV(`JSON.stringify({
    path: location.pathname, hash: location.hash,
    set: !!(document.getElementById('setPage') && document.getElementById('setPage').classList.contains('show')),
    ask: !!(document.getElementById('spAsk') && !document.getElementById('spAsk').hidden),
    dlg: !!(typeof SP !== 'undefined' && SP.dlg && SP.dlg.resolve),
    frame: (typeof spDlgFrameId === 'number' ? spDlgFrameId : -1),
    errs: (window.__errs || []).slice(0, 3)
  })`);
  const read = async () => JSON.parse(await state() || '{}');
  /* 所有确认类弹窗共用的入口(spPermAsk -> spDialog). 不点确定, Promise 悬着,
     正好用来验"返回键 = 取消"有没有把它 resolve 掉. */
  const openDlg = () => EV('void spPermAsk("返回键测试", "这一层不该被返回键跳过", "", "确定", 1); 1');

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  /* ---------------- A. /settings 独立文档 ---------------- */
  console.log('\n[A] /settings 独立文档');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1600);
  await EV('location.assign("/settings"); 1');   // 真实来路: 主页 -> 设置页文档
  await sleep(1800);
  let s = await read();
  ok(s.path === '/settings' && s.set, 'A0 已进入独立设置页文档', JSON.stringify(s));

  await openDlg();
  await sleep(200);
  s = await read();
  ok(s.ask && s.dlg && s.frame > 0, 'A1 提示弹窗打开, 影子条目已压', JSON.stringify(s));

  await navBack();
  s = await read();
  ok(!s.ask && !s.dlg, 'A2 返回键只关掉提示弹窗(Promise 已 resolve)', JSON.stringify(s));
  ok(s.path === '/settings' && s.set, 'A3 画面留在高级设置页, 没有跨文档回主页', JSON.stringify(s));
  ok(s.frame === 0, 'A4 影子条目已消费, 不残留 stale', JSON.stringify(s));
  ok(!(s.errs || []).length, 'A5 没有 JS 异常', JSON.stringify(s.errs));

  await navBack();
  s = await read();
  ok(s.path === '/settings' && s.set, 'A6 再按一次返回 = 双击守卫第一击, 仍在设置页', JSON.stringify(s));
  await navBack();
  s = await read();
  ok(s.path === '/' && !s.set, 'A7 守卫第二击才回主页', JSON.stringify(s));

  /* ---------------- B. /settings: 点[取消]后按返回 ---------------- */
  console.log('\n[B] /settings 点[取消]后按返回(不能变成"按了没反应")');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1400);
  await EV('location.assign("/settings"); 1');
  await sleep(1800);
  await openDlg();
  await sleep(200);
  await EV('document.getElementById("spAskCancel").click(); 1');
  await sleep(200);
  s = await read();
  ok(!s.ask && !s.dlg, 'B1 点[取消]关掉弹窗', JSON.stringify(s));
  ok(s.frame > 0, 'B2 影子条目留着等下一次返回消费(stale)', JSON.stringify(s));
  ok(s.path === '/settings', 'B3 点[取消]本身不动历史,不导航', JSON.stringify(s));

  await navBack();
  s = await read();
  ok(s.path === '/settings' && s.set && s.frame === 0,
    'B4 点[取消]后第一次返回吃掉 stale 影子条目, 落在守卫第一击', JSON.stringify(s));
  await navBack();
  s = await read();
  ok(s.path === '/' && !s.set, 'B5 第二次返回才退出设置页(双击守卫落地后的新口径)', JSON.stringify(s));
  ok(!(s.errs || []).length, 'B6 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- C. /settings: 弹窗开着刷新 ---------------- */
  console.log('\n[C] /settings 弹窗开着刷新(不卡死,不残留)');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1400);
  await EV('location.assign("/settings"); 1');
  await sleep(1800);
  await openDlg();
  await sleep(200);
  await cmd('Page.reload', { ignoreCache: true });
  await sleep(1800);
  s = await read();
  ok(s.path === '/settings' && s.set && !s.ask, 'C1 刷新后设置页还在, 弹窗不复活', JSON.stringify(s));
  /* 刷新会重开设置页并再压一条守卫条目, 加上刷新前那条孤儿弹窗条目, 栈上会多出
     两格. 守卫不重建它们(见 index.html 注释), 由返回键逐格吃掉; 这里只钉"不卡死,
     最终能退出", 具体击数在 guardback.mjs 的 H 组记录. */
  let cSteps = 0;
  for (let i = 0; i < 6; i++) {
    await navBack(); cSteps++;
    s = await read();
    if (s.path === '/' && !s.set) break;
  }
  ok(s.path === '/' && !s.set, 'C2 刷新后连续返回最终能退出, 没有孤儿条目卡死',
    'steps=' + cSteps + ' ' + JSON.stringify(s));
  ok(!(s.errs || []).length, 'C3 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- D. 主页内嵌设置页 ---------------- */
  console.log('\n[D] 主页内嵌设置页');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1800);
  await EV('openSetPage(document.body); 1');
  await sleep(900);
  s = await read();
  ok(s.path === '/' && s.set, 'D0 主页里已打开内嵌设置页', JSON.stringify(s));

  await openDlg();
  await sleep(200);
  s = await read();
  ok(s.ask && s.dlg && s.frame > 0, 'D1 弹窗打开, 影子条目已压', JSON.stringify(s));

  await navBack();
  s = await read();
  ok(!s.ask && !s.dlg, 'D2 返回键只关弹窗', JSON.stringify(s));
  ok(s.path === '/' && s.set, 'D3 留在内嵌设置页, 没有掉回书架', JSON.stringify(s));
  await navBack();
  s = await read();
  ok(s.path === '/' && s.set, 'D4 再按一次返回 = 守卫第一击, 内嵌设置页还在', JSON.stringify(s));
  await navBack();
  s = await read();
  ok(s.path === '/' && !s.set, 'D5 守卫第二击才关掉设置页回书架', JSON.stringify(s));
  ok(!(s.errs || []).length, 'D6 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- E. 目录层内的弹窗 ----------------
     用户上一轮特别强调"目录逐级回退"与"退出界面"不能混淆: 弹窗盖在某一层目录上时,
     返回键只能收掉弹窗, 不能顺势把目录退掉一级. 这里客户端注入一个假的浏览态 +
     一条真实层级条目(不发任何请求), 验第一次返回有没有碰 SP.browse.path. */
  console.log('\n[E] 设置页目录层内的提示弹窗(不混淆"返回上一层目录")');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1400);
  await EV('location.assign("/settings"); 1');
  await sleep(1800);
  await EV(`(function(){
    SP.browse = { rootIdx:0, rootName:'t', rootPath:'C:\\\\', path:'C:\\\\a',
                  parent:'C:\\\\', last:[], limit:50 };
    spFrame({ spdir:'C:\\\\a', spWho:'browse' });
    return 1;
  })()`);
  await openDlg();
  await sleep(200);
  await navBack();
  s = await read();
  const browsePath = await EV('SP.browse && SP.browse.path');
  ok(!s.ask && !s.dlg, 'E1 返回键只关弹窗', JSON.stringify(s));
  ok(s.path === '/settings' && s.set && browsePath === 'C:\\a',
    'E2 目录层原地不动, 没有被当成"返回上一层目录"', JSON.stringify({ s, browsePath }));
  ok(s.frame === 0 && !(s.errs || []).length, 'E3 影子条目消费干净, 没有 JS 异常', JSON.stringify(s));

  /* ---------------- F. 真实按钮入口 ----------------
     上面几例都直接调 spPermAsk(所有确认弹窗的共用入口). 这里真点一次
     搜索与索引分区的 [恢复默认], 验"按钮 -> 弹窗 -> 返回"整条路也走同一套. */
  console.log('\n[F] 真实按钮 [恢复默认]');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1400);
  await EV('location.assign("/settings"); 1');
  await sleep(1800);
  await EV('document.querySelector(\'#spNav [data-sec="search"]\').click(); 1');
  await sleep(700);
  /* 2026-11-15 议题五(§11): 六项全等于默认时 [恢复默认] 现在会置灰 -- 不让它做一次
     "什么都没改"的 POST. F 组要测的是"点真实按钮 -> 弹窗 -> 返回"这条影子条目链,
     不是置灰判据本身(那条在 setcheck 里). 所以先把一项拨离默认值, 让按钮真的可点.
     只改客户端状态并重画, 不发写请求, 服务器配置一个字节不动. */
  await EV(`(function(){
    if (SP.search && SP.search.cfg) { SP.search.cfg.scanLimit = 7; spRenderSearch(); }
    var b = document.querySelector('[data-a="sr-default"]');
    return b ? (b.disabled ? 'still-disabled' : 'clickable') : 'no-btn';
  })()`);
  await sleep(250);
  await EV('document.querySelector(\'[data-a="sr-default"]\').click(); 1');
  await sleep(300);
  s = await read();
  const askTitle = await EV('(document.getElementById("spAskTitleTxt")||{}).textContent || ""');
  ok(s.ask && s.dlg && s.frame > 0 && /恢复默认/.test(askTitle),
    'F1 点真实按钮弹出提示窗口并压了影子条目', JSON.stringify({ s, askTitle }));
  await navBack();
  s = await read();
  ok(!s.ask && !s.dlg && s.path === '/settings' && s.set,
    'F2 返回键只关弹窗, 留在高级设置页', JSON.stringify(s));
  ok(!(s.errs || []).length, 'F3 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- G. 工具栏前进回放 ----------------
     样本阶段用户反复钓过"前进导致守卫失效". 守卫落地后仍要钉住: 弹窗影子条目被
     前进键回放时, 只能静默吞掉, 不能把设置页退掉或让弹窗复活. 守卫自己的前进
     回放(落回 spguard 条目会清掉 armed 并自愈)在 guardback.mjs 的 G 组. */
  console.log('\n[G] 工具栏前进回放不误退界面');
  await cmd('Page.navigate', { url: BASE });
  await sleep(1400);
  await EV('location.assign("/settings"); 1');
  await sleep(1800);
  await openDlg();
  await sleep(200);
  await navBack();
  s = await read();
  ok(!s.ask && s.path === '/settings' && s.set, 'G1 返回键消费弹窗后仍在设置页', JSON.stringify(s));
  const hist = await cmd('Page.getNavigationHistory');
  const es = (hist.result && hist.result.entries) || [];
  const hi = (hist.result && hist.result.currentIndex) || 0;
  ok(hi + 1 < es.length, 'G2 存在可前进的历史条目', 'i=' + hi + ' n=' + es.length);
  if (hi + 1 < es.length) {
    await cmd('Page.navigateToHistoryEntry', { entryId: es[hi + 1].id });
    await sleep(600);
  }
  s = await read();
  ok(s.path === '/settings' && s.set && !s.ask && !s.dlg,
    'G3 前进落回孤儿影子条目时只吞掉, 不退出界面,不复活弹窗', JSON.stringify(s));
  ok(!(s.errs || []).length, 'G4 没有 JS 异常', JSON.stringify(s.errs));

  console.log(`\nSUMMARY ${pass} passed / ${fail} failed`);
} catch (e) {
  fail++;
  console.log('  XX  脚本异常: ' + (e && e.stack ? e.stack : e));
  console.log(`\nSUMMARY ${pass} passed / ${fail} failed`);
} finally {
  try { chrome.kill(); } catch (_) {}
}
process.exit(fail ? 1 : 0);
