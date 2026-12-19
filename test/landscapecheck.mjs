/* 横屏中间档回归 (2026-11-11 建).
   钉住"触屏横屏也走胶囊档,930 起才回桌面两栏"这一组裁决:
     导航族判据 = (max-width:560px), (pointer:coarse) and (max-width:929px),
                  (hover:none) and (max-width:720px)
     排版族判据 = 仍只有 (max-width:560px), 不跟着放大.

   为什么必须模拟 pointer:coarse: 中间档第二条就看它; 只改视口宽不模拟指针,
   断言会在"细指针"下跑, 全是假绿. 所以脚本先自检 matchMedia 真的翻过来了,
   翻不过来直接报错退出 (断言无效比断言失败更坏).

   用法: node test/landscapecheck.mjs   (LPORT 8898 / L_CDP_PORT 9348 可覆盖)
   ⚠ 起临时实例, 不对着正在用的实例跑 (同 widecheck 的规矩).
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'landscapecheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.LPORT || 8898);
const CDP_PORT = Number(process.env.L_CDP_PORT || 9348);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number'
  && Math.abs(a - b) <= (tol === undefined ? 2 : tol);

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-land-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lsl-'));

let server = null, chrome = null, ws = null;
const done = (c) => {
  try { ws && ws.close(); } catch (_) {}
  try { chrome && chrome.kill(); } catch (_) {}
  try { server && server.kill(); } catch (_) {}
  setTimeout(() => process.exit(c), 400);
};

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) {} }
  if (!up) throw new Error('服务没起来');

  /* 不加 --hide-scrollbars: 会把 scrollbar-gutter:stable 的 11px 一起消掉, 与真机对不上. */
  chrome = spawn(CHROME, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--headless=new', '--force-device-scale-factor=1',
    '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} }));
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

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  await EV('openSetPage(document.body)');
  await sleep(1000);
  /* 权限面板是切到 admin 分区时才渲染的. 不切过去, 下面的 [恢复默认] 量出来恒为
     null, 写成 "null || 通过" 就是一条假绿 -- 断言必须量到真实可见的控件. */
  const gotoSect = async (sec) => {
    const r = await EV(`(function(){
      var b=document.querySelector('#spNav [data-sec="${sec}"]');
      if(!b) return 'nobtn';
      b.click();
      var on=document.querySelector('.sp-sec:not([hidden])');
      return on ? on.id : 'none';
    })()`);
    await sleep(700);
    return r;
  };
  const landed = await gotoSect('admin');
  const diag = await EV(`JSON.stringify((function(){
    var b=document.getElementById('spAdminBody');
    return {body:!!b, secHidden:(document.getElementById('spAdmin')||{}).hidden,
      segrows:document.querySelectorAll('#spAdminBody .segrow').length,
      rowbtns:document.querySelectorAll('#spAdminBody .sp-rowbtn').length,
      resets:[].slice.call(document.querySelectorAll('#spAdminBody button'))
        .filter(function(x){return x.textContent.trim()==='恢复默认'})
        .map(function(x){return {cls:x.className,pcls:x.parentElement.className,
          w:Math.round(x.getBoundingClientRect().width)}})};
  })())`);
  console.log('[准备] 切到 admin -> ' + landed + ', DOM: ' + diag);
  if (landed.toLowerCase() !== 'spadmin') throw new Error('没切到管理分区, 后续权限行断言无意义');

  /* 模拟指针类型. 先试 setEmulatedMedia 的 features; 某些 Chrome 版本不认 pointer,
     退到 setTouchEmulationEnabled. 两条都翻不过来就退出 -- 不能让假绿混进结果. */
  const setPointer = async (coarse) => {
    await cmd('Emulation.setEmulatedMedia', {
      media: 'screen',
      features: [
        { name: 'pointer', value: coarse ? 'coarse' : 'fine' },
        { name: 'hover', value: coarse ? 'none' : 'hover' },
        { name: 'any-pointer', value: coarse ? 'coarse' : 'fine' },
      ],
    });
    let got = await EV("matchMedia('(pointer:coarse)').matches");
    if (got !== coarse) {
      await cmd('Emulation.setTouchEmulationEnabled', { enabled: coarse, maxTouchPoints: coarse ? 5 : 1 });
      got = await EV("matchMedia('(pointer:coarse)').matches");
    }
    return got;
  };
  const view = async (w, h) => {
    await cmd('Emulation.setDeviceMetricsOverride',
      { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await sleep(420);   // handleViewportChange 有 150ms 合流 + rAF, 别量在半路
  };

  const PROBE = `JSON.stringify((function(){
    var nb=document.getElementById('spNavbar'),nv=document.getElementById('spNav');
    var body=document.querySelector('.sp-body'),main=document.querySelector('.sp-main');
    var sec=document.querySelector('.sp-sec:not([hidden])');
    var de=document.documentElement;
    /* 只认**真实可见**的 [恢复默认]: 量到 0 宽的隐藏节点同样是假绿 */
    var rb=[].slice.call(document.querySelectorAll('#spAdminBody button'))
      .filter(function(x){return x.textContent.trim()==='恢复默认' && x.getBoundingClientRect().width>0})[0]||null;
    var row=rb?(rb.closest('.segrow')||rb.parentElement):null;
    return {iw:innerWidth,coarse:matchMedia('(pointer:coarse)').matches,
      m560:matchMedia('(max-width:560px)').matches,
      navbar:nb?getComputedStyle(nb).display:null,
      nav:nv?getComputedStyle(nv).display:null,
      navCls:nv?nv.className:null,
      navW:nv?Math.round(nv.getBoundingClientRect().width):null,
      bodyCols:getComputedStyle(body).gridTemplateColumns,
      mainPad:getComputedStyle(main).paddingLeft,
      secW:sec?Math.round(sec.getBoundingClientRect().width*10)/10:null,
      secMax:sec?getComputedStyle(sec).maxWidth:null,
      overflowX:de.scrollWidth-de.clientWidth,
      rowOverflow:row?row.scrollWidth-row.clientWidth:null,
      resetW:rb?Math.round(rb.getBoundingClientRect().width*10)/10:null,
      resetClipped:rb?rb.scrollWidth-rb.clientWidth:null,
      /* 只量当前显示分区内的标题行: 直接 querySelector('.sp-sechd') 会拿到隐藏分区
         里那一个, rect 高 0, 于是"不减重"的断言会靠 0 假绿. */
      sechdH:(function(){var s=document.querySelector('.sp-sec:not([hidden])');
        var h=s?s.querySelector('.sp-sechd'):null;
        return h?Math.round(h.getBoundingClientRect().height):null})()};
  })())`;
  const probe = () => EV(PROBE).then(JSON.parse);

  /* ---------- 环境自检: 指针模拟真的生效 ---------- */
  console.log('\n[环境自检] 指针媒体特性');
  ok(await setPointer(true) === true, 'coarse 模拟生效 (matchMedia pointer:coarse = true)');
  ok(await setPointer(false) === false, 'fine 模拟生效 (matchMedia pointer:coarse = false)');

  /* ---------- 361 竖屏 (coarse): 原手机档, 排版族必须在 ---------- */
  await setPointer(true);
  await view(361, 780);
  let p = await probe();
  console.log('\n[361 竖屏 / coarse] ' + JSON.stringify(p));
  ok(p.m560 === true, '仍命中 560 档');
  ok(p.navbar === 'flex', '胶囊显示', p.navbar);
  ok(p.nav === 'none', '侧栏收起', p.nav);
  ok(p.bodyCols.split(' ').length === 1, '.sp-body 单列', p.bodyCols);
  ok(p.mainPad === '14px', '排版族生效: .sp-main padding 14', p.mainPad);
  ok(p.sechdH !== null && p.sechdH === 40, '排版族生效: .sp-sechd 减重到 40', String(p.sechdH));
  ok(p.overflowX <= 1, '无横向溢出', p.overflowX);

  /* ---------- 747 横屏 (coarse): 本次新增的中间档 ---------- */
  await view(747, 290);
  p = await probe();
  console.log('\n[747 横屏 / coarse] ' + JSON.stringify(p));
  ok(p.m560 === false, '不在 560 档(中间档由 coarse 命中)');
  ok(p.navbar === 'flex', '横屏也有胶囊', p.navbar);
  ok(p.nav === 'none', '侧栏收进胶囊(不再占 252)', p.nav);
  ok(p.bodyCols.split(' ').length === 1, '.sp-body 单列', p.bodyCols);
  ok(p.mainPad === '22px', '排版族没跟着放大: padding 仍是桌面 22', p.mainPad);
  ok(p.sechdH !== null && p.sechdH !== 40, '排版族没跟着放大: 标题不减重', String(p.sechdH));
  ok(near(p.secW, 620, 2), '分区到 620 上限(不再被压在 440)', p.secW);
  ok(p.overflowX <= 1, '无横向溢出', p.overflowX);
  ok(p.rowOverflow !== null && p.rowOverflow <= 1, '权限行没有内部横向溢出(必须量到真实行)', String(p.rowOverflow));
  ok(p.resetW !== null && p.resetW >= 60, '[恢复默认] 没被压成两个字宽(必须量到真实按钮)', String(p.resetW));
  ok(p.resetClipped !== null && p.resetClipped <= 1, '[恢复默认] 文字没被裁切', String(p.resetClipped));

  /* ---------- 929 / 930 边界 ---------- */
  await view(929, 400);
  const p929 = await probe();
  console.log('\n[929 / coarse] ' + JSON.stringify(p929));
  ok(p929.navbar === 'flex' && p929.nav === 'none', '929 仍在中间档');
  await view(930, 400);
  const p930 = await probe();
  console.log('[930 / coarse] ' + JSON.stringify(p930));
  ok(p930.navbar === 'none', '930 回桌面档: 胶囊隐藏', p930.navbar);
  ok(p930.nav === 'block' || p930.nav === 'grid', '930 回桌面档: 侧栏常驻', p930.nav);
  ok(near(p930.navW, 252, 2), '侧栏宽 252', p930.navW);
  ok(p930.bodyCols.split(' ').length === 2, '.sp-body 恢复两栏', p930.bodyCols);
  ok(near(p930.secW, 620, 2), '930 分区仍是 620', p930.secW);

  /* ---------- 细指针: 导航族切换点 560 -> 800 (2026-11-18 用户同意推翻旧裁决) ----------
     旧裁决"桌面拉窄不进手机档"记录在 定案-横屏中间档-2026-11-11.md §5; 因权限读数行
     [恢复默认]在 755 被挤(实测超出 13.9px), 切换点上调到 800: 细指针 561~800 也切单列.
     800 自身按新口径属于窄档(胶囊出现 / 侧栏隐藏), 801 起才是桌面档. */
  await setPointer(false);
  await view(800, 600);
  const p800 = await probe();
  console.log('\n[800 / fine] ' + JSON.stringify(p800));
  ok(p800.navbar === 'flex', '细指针 800 走窄档(切换点 560->800, 胶囊出现)', p800.navbar);
  ok(p800.nav === 'none', '细指针 800 侧栏隐藏(窄档)', p800.nav);
  await view(801, 600);
  const p801 = await probe();
  console.log('\n[801 / fine] ' + JSON.stringify(p801));
  ok(p801.navbar === 'none', '细指针 801 仍是桌面档(胶囊不出现)', p801.navbar);
  ok(p801.nav === 'block' || p801.nav === 'grid', '细指针 801 侧栏常驻', p801.nav);
  await view(361, 780);
  const p361f = await probe();
  ok(p361f.navbar === 'flex', '细指针极窄 361 仍走 <=560 保底', p361f.navbar);

  /* ---------- 跨档状态残留: handleViewportChange 补的 spNavSet(false) ---------- */
  await setPointer(true);
  await view(747, 290);
  await EV('spNavSet(true); 1');
  const opened = await EV("({open:spNavOpen,show:document.getElementById('spNav').classList.contains('show')})");
  ok(opened.open === true && opened.show === true, '前置: 胶囊面板确实展开过', JSON.stringify(opened));
  await view(930, 400);
  await sleep(400);
  const closed = await EV("({open:spNavOpen,show:document.getElementById('spNav').classList.contains('show'),aria:document.getElementById('spNavToggle').getAttribute('aria-expanded')})");
  console.log('[跨档] ' + JSON.stringify(closed));
  ok(closed.open === false && closed.show === false && closed.aria === 'false',
    '旋转跨档后导航状态被收掉(不留 .show / aria-expanded)', JSON.stringify(closed));

  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
  done(fail ? 1 : 0);
} catch (e) {
  console.log('ERR', e && e.stack ? e.stack : e);
  done(1);
}
