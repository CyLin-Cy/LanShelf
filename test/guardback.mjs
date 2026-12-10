/* ================= 双击返回守卫 (2026-11-07) =================
   用户定案: 高级设置页 / 添加浮层 / 目录选择器三处, 浏览器或系统返回键要连按
   两次才退出; 浮层里"回到上一个目录"必须逐级走完, 退到 🏠 此电脑 之后才轮到守卫.

   机制(见 index.html 历史栈区的注释): 每个界面在打开的用户手势里压一条
   {spguard:1} 影子条目. 第一击落在它下面的退出落点上, 只立 armed + 提示,
   画面不动; 第二击由原有路由退出. 从目录层逐级返回会先落在守卫条目上,
   那一击只把画面恢复到根层, 不算第一击. 全程 popstate 里不 pushState.

   这里跑真 Chrome(CDP), 用 Page.navigateToHistoryEntry 做**浏览器级**历史
   traverse(等同工具栏返回 / 系统返回键), 不是只调 history.back().
   只读: 只开界面 + 按返回 + 点页面内出口, 不发任何写请求, 不改服务器配置.

   用法:
     node test/guardback.mjs
     BASE=http://127.0.0.1:8787/ node test/guardback.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'guardback.mjs' + '), 见 test/README.md 的"并行污染"一节');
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
const PORT = Number(process.env.CDP_PORT || 9339);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-guardback-'));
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
  const navTo = async (delta) => {
    const h = await cmd('Page.getNavigationHistory');
    const es = (h.result && h.result.entries) || [];
    const i = (h.result && h.result.currentIndex) || 0;
    const t = es[i + delta];
    if (t) await cmd('Page.navigateToHistoryEntry', { entryId: t.id });
    else await EV((delta < 0 ? 'history.back();' : 'history.forward();') + ' 1');
    await sleep(650);
  };
  const back = () => navTo(-1);
  const fwd = () => navTo(1);
  const state = () => EV(`JSON.stringify({
    path: location.pathname, hash: location.hash,
    set: !!(document.getElementById('setPage') && document.getElementById('setPage').classList.contains('show')),
    add: !!(document.getElementById('spAddOvl') && !document.getElementById('spAddOvl').hidden),
    pick: !!(document.getElementById('spPick') && !document.getElementById('spPick').hidden),
    ask: !!(document.getElementById('spAsk') && !document.getElementById('spAsk').hidden),
    armed: (typeof spGuardArmed === 'boolean' ? spGuardArmed : null),
    gtop: (typeof spGuardTop === 'string' ? spGuardTop : null),
    st: history.state,
    len: history.length,
    toastTxt: ((document.getElementById('toast')||{}).textContent || ''),
    toastOn: !!(document.getElementById('toast') && !document.getElementById('toast').hidden),
    pickPath: (typeof DIR !== 'undefined' && DIR && DIR.path) || '',
    errs: (window.__errs || []).slice(0, 3)
  })`);
  const read = async () => JSON.parse(await state() || '{}');
  const fresh = async (settings) => {
    await cmd('Page.navigate', { url: BASE });
    await sleep(1500);
    if (settings) { await EV('location.assign("/settings"); 1'); await sleep(1800); }
  };
  const clean = (s) => !(s.errs || []).length;

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  /* ---------------- A. /settings 独立文档 ---------------- */
  console.log('\n[A] 高级设置页(独立文档): 两次返回才回主页');
  await fresh(true);
  let s = await read();
  ok(s.path === '/settings' && s.set && s.st && s.st.spguard === 1,
    'A0 打开设置页时压了守卫影子条目', JSON.stringify(s.st));
  await back(); s = await read();
  ok(s.path === '/settings' && s.set, 'A1 第一击留在高级设置页, 不跨文档回主页', JSON.stringify(s));
  ok(s.armed === true && s.gtop === 'set', 'A2 第一击立起 armed', 'armed=' + s.armed + '/' + s.gtop);
  ok(s.toastOn && /再按一次返回/.test(s.toastTxt), 'A3 第一击给出一次提示', s.toastTxt);
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'A4 第二击才回主页', JSON.stringify(s));
  ok(clean(s), 'A5 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- B. 主页内嵌设置页 ---------------- */
  console.log('\n[B] 高级设置页(主页内嵌): 两次返回才回书架');
  await fresh(false);
  await EV('openSetPage(document.body); 1');
  await sleep(900);
  s = await read();
  ok(s.path === '/' && s.set && s.st && s.st.spguard === 1,
    'B0 内嵌设置页同样压了守卫条目', JSON.stringify(s.st));
  await back(); s = await read();
  ok(s.set && s.armed === true, 'B1 第一击留在内嵌设置页', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'B2 第二击关掉设置页回书架', JSON.stringify(s));
  ok(clean(s), 'B3 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- C. 添加浮层 ---------------- */
  console.log('\n[C] 添加浮层: 两次返回才回高级设置页');
  await fresh(true);
  await EV('void spAddOpen(); 1');
  await sleep(1200);
  s = await read();
  ok(s.set && s.add && s.st && s.st.spguard === 1 && s.st.spWho === 'add',
    'C0 浮层打开时压了属于 add 的守卫条目', JSON.stringify(s.st));
  await back(); s = await read();
  ok(s.set && s.add && s.armed === true && s.gtop === 'add',
    'C1 第一击浮层不关, armed 属于 add', JSON.stringify({ set: s.set, add: s.add, armed: s.armed, gtop: s.gtop }));
  await back(); s = await read();
  ok(s.set && !s.add && s.path === '/settings', 'C2 第二击只关浮层, 留在高级设置页', JSON.stringify(s));
  ok(s.armed === false, 'C3 退出后 armed 清干净', 'armed=' + s.armed);
  await back(); s = await read();
  ok(s.path === '/settings' && s.set && s.armed === true, 'C4 设置页自己仍要第一击', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'C5 设置页第二击回主页', JSON.stringify(s));
  ok(clean(s), 'C6 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- D. 目录选择器: 目录逐级回退不与守卫混淆 ---------------- */
  console.log('\n[D] 目录选择器: 先逐级退到 🏠 此电脑, 再两次返回退出');
  await fresh(true);
  const SEED = 'C:\\Users\\CyLin\\AppData\\Local\\LanShelf\\cache';
  await EV(`void spPickDir({title:'守卫测试', path:${JSON.stringify(SEED)}}); 1`);
  await sleep(1500);
  s = await read();
  ok(s.set && s.pick && s.st && s.st.spWho === 'pick', 'D0 选择器带深层种子打开', JSON.stringify({ pick: s.pick, st: s.st }));
  let guardAt = -1;
  for (let i = 1; i <= 8; i++) {
    await back();
    s = await read();
    if (s.st && s.st.spguard === 1 && s.st.spWho === 'pick' && guardAt < 0) guardAt = i;
    /* 盘符层是 'C:' 这种不带分隔符的路径, 只认 spdir 是字符串 + spWho 是 pick,
       不能拿"有没有反斜杠"当判据(那样会把最后一级盘符误判成守卫条目). */
    if (guardAt < 0) ok(s.pick && s.st && s.st.spWho === 'pick' && typeof s.st.spdir === 'string',
      'D1.' + i + ' 逐级退回上一层目录, 浮层不关', JSON.stringify({ path: s.st && s.st.spdir, pick: s.pick }));
  }
  ok(guardAt > 0, 'D2 逐级回退之后才遇到守卫条目', 'guardAt=' + guardAt);
  ok(s.pick && s.st && s.st.pickovl === 1 && s.armed === true,
    'D3 第一击浮层不关, armed 属于 pick', JSON.stringify({ pick: s.pick, st: s.st, armed: s.armed }));
  await back(); s = await read();
  ok(s.set && !s.pick && s.path === '/settings',
    'D4 第二击才关选择器, 回到高级设置页', JSON.stringify(s));
  ok(clean(s), 'D5 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- E. 页面内出口不受守卫影响 ---------------- */
  console.log('\n[E] 页面内 [<- 返回] / [取消] 仍是一击生效');
  await fresh(true);
  await EV('document.getElementById("spBack").click(); 1');
  await sleep(1400);
  s = await read();
  ok(s.path === '/' && !s.set, 'E1 设置页 [<- 返回] 按钮一击回主页(守卫只管浏览器返回)', JSON.stringify(s));
  await fresh(true);
  await EV('void spAddOpen(); 1');
  await sleep(1000);
  await EV('spAddClose(); 1');
  await sleep(1000);
  s = await read();
  ok(s.set && !s.add, 'E2 浮层 [取消] 一击关窗, 留在设置页', JSON.stringify(s));
  ok(clean(s), 'E3 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- F. 提示弹窗叠加 ---------------- */
  console.log('\n[F] 提示弹窗仍先消费返回键, 之后才轮到守卫');
  await fresh(true);
  await EV('void spPermAsk("守卫测试", "内容", "", "确定", 1); 1');
  await sleep(250);
  await back(); s = await read();
  ok(!s.ask && s.path === '/settings' && s.set, 'F1 弹窗那一击只关弹窗, 留在设置页', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/settings' && s.set && s.armed === true, 'F2 之后的第一击才立 armed', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'F3 之后第二击回主页', JSON.stringify(s));
  ok(clean(s), 'F4 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- G. 工具栏前进回放 ---------------- */
  console.log('\n[G] 工具栏前进回放不误退界面, 守卫计数自愈');
  await fresh(true);
  await back(); s = await read();
  ok(s.path === '/settings' && s.set && s.armed === true, 'G1 第一击留在设置页', JSON.stringify(s));
  await fwd(); s = await read();
  ok(s.path === '/settings' && s.set && !s.armed, 'G2 前进落回守卫条目时清掉 armed, 不退出界面', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/settings' && s.set && s.armed === true, 'G3 重新按返回仍是第一击(计数没有残留)', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'G4 第二击回主页', JSON.stringify(s));
  ok(clean(s), 'G5 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- H. 刷新边界: 守卫条目复用, 不额外长历史 ----------------
     修复前: 页面重载时 spGuardPush 又压一条守卫条目, 刷新后要三次甚至更多次返回才
     退得出去. 修复后刷新保留的 {spguard:1} 条目直接复用, 仍是标准两次返回. */
  console.log('\n[H] 刷新后复用已有守卫条目, 仍是两次返回退出');
  await fresh(true);
  const lenBefore = await EV('history.length');
  await cmd('Page.reload', { ignoreCache: true });
  await sleep(1800);
  s = await read();
  ok(s.path === '/settings' && s.set, 'H1 刷新后设置页还在', JSON.stringify(s));
  ok(s.len === lenBefore, 'H2 刷新没有再压一条守卫条目(历史长度不变)',
    'before=' + lenBefore + ' after=' + s.len);
  ok(s.st && s.st.spguard === 1 && s.st.spWho === 'set',
    'H3 栈顶仍是刷新前保留的守卫条目', JSON.stringify(s.st));
  await back(); s = await read();
  ok(s.path === '/settings' && s.set && s.armed === true,
    'H4 第一击只立 armed, 画面不动', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'H5 第二击回主页(刷新不再多击)', JSON.stringify(s));
  ok(clean(s), 'H6 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- I. 其它刷新落点 ---------------- */
  console.log('\n[I] 第一击后刷新 / 弹窗开着刷新');
  await fresh(true);
  await back();                      // 先消费掉第一击
  await cmd('Page.reload', { ignoreCache: true }); await sleep(1800);
  s = await read();
  ok(s.path === '/settings' && s.set && s.armed === false,
    'I1 第一击后刷新, armed 重置为未消费', JSON.stringify(s));
  await back(); s = await read();
  ok(s.set && s.armed === true, 'I2 刷新后第一击仍在设置页', JSON.stringify(s));
  await back(); s = await read();
  ok(s.path === '/' && !s.set, 'I3 第二击回主页', JSON.stringify(s));

  await fresh(true);
  await EV('void spPermAsk("t","b","","ok",1); 1'); await sleep(250);
  await cmd('Page.reload', { ignoreCache: true }); await sleep(1800);
  s = await read();
  ok(s.path === '/settings' && s.set && !s.ask,
    'I4 弹窗开着刷新: 弹窗消失, 设置页还在', JSON.stringify(s));
  ok(s.st && s.st.spguard === 1 && !s.st.spdlg,
    'I5 弹窗孤儿条目被原地改写成守卫条目(不新增条目)', JSON.stringify(s.st));
  let r3 = 0;
  for (let i = 0; i < 5; i++) { await back(); r3++; s = await read(); if (s.path === '/' && !s.set) break; }
  ok(s.path === '/' && !s.set && r3 === 3,
    'I6 弹窗刷新场景 3 击退出(比修复前少一击, 旧弹窗条目仍要被吃掉)',
    'steps=' + r3 + ' ' + JSON.stringify(s));
  ok(clean(s), 'I7 没有 JS 异常', JSON.stringify(s.errs));

  /* ---------------- J. 全屏占一层历史 (2026-11-12) ---------------- */
  /* 修前实测: 全屏不压条目 -> 第一击被设置页守卫吃掉(看着没反应), 第二击连人带设置页
     一起退出去(文档直接卸载). 现在全屏压一条 spshadow='logfs', 返回一击只退全屏.
     这四击的**顺序**是这条用例的重点: 退全屏 -> 守卫第一击 -> (仍留在设置页). */
  console.log('\n[J] 全屏态按返回: 先退全屏, 再轮到设置页守卫');
  await fresh(false);
  /* 清驻留再刷新: 同一 profile 跨段复用, 前一段(或手工探针)可能把 fb-sp-logbig 留成 '1',
     那样一进设置页就是全屏, 点 [全屏] 反而变成"退出", 影子条目根本不会压 -- 会假红. */
  await EV(`(function(){ try{sessionStorage.removeItem('fb-sp-logbig');sessionStorage.removeItem('fb-sp-auditbig');
    localStorage.removeItem('fb-sp-logbig');localStorage.removeItem('fb-sp-auditbig');}catch(_){} })()`);
  await cmd('Page.reload', {});
  await sleep(2000);
  await EV('openSetPage(document.body); 1');
  await sleep(900);
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1600);
  const fsBig = () => EV('!!SP.log.big');
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);
  await sleep(450);
  s = await read();
  ok((await fsBig()) === true && s.st && s.st.spshadow === 'logfs',
    'J0 点全屏压了 logfs 影子条目', JSON.stringify(s.st));
  await back(); s = await read();
  ok((await fsBig()) === false && s.set === true,
    'J1 第一击退全屏, 设置页与分区都不动', JSON.stringify(s));
  ok(!(s.st && s.st.spshadow), 'J2 影子条目被这一击消费掉, 不残留', JSON.stringify(s.st));
  await back(); s = await read();
  ok(s.set === true && s.armed === true, 'J3 第二击才落到设置页守卫(仍留在设置页)', JSON.stringify(s));
  /* Esc 是另一条出口: 退出时必须把条目 drop 掉, 否则下一次返回会空弹一格 */
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);
  await sleep(450);
  await EV(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(750);
  s = await read();
  ok((await fsBig()) === false && !(s.st && s.st.spshadow),
    'J4 Esc 退全屏并把条目 drop 掉(历史不留痕)', JSON.stringify(s.st));
  ok(clean(s), 'J5 没有 JS 异常', JSON.stringify(s.errs));

  console.log(`\nSUMMARY ${pass} passed / ${fail} failed`);
} catch (e) {
  fail++;
  console.log('  XX  脚本异常: ' + (e && e.stack ? e.stack : e));
  console.log(`\nSUMMARY ${pass} passed / ${fail} failed`);
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
process.exit(fail ? 1 : 0);
