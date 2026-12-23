/* 拖窗口时"跳不跳"的回归测试 (2026-10-22 加).

   背景: 用户真机报"拉浏览器尺寸, 共享文件夹的格子会跳, 网页列表也有". 查下来是两件不同的事:
     - 共享文件夹是 auto-fill 网格, 列数在阈值上硬切(这个改不掉);
       但 .sp-main 少了 scrollbar-gutter:stable, 竖滚动条出现/消失会让可用宽再少 11px --
       只拖高度也能让整块卡片横跳, 这是白送的抖动, 修了.
     - 首页是窗口化渲染(卡片绝对定位 + 内联宽度), 以前 resize 只在停手 150ms 后整块重建:
       拖动过程中画面完全不跟随, 停下猛跳一下, 缩略图还重下一次.
       现在加了一条 rAF 快捷路径, 只重量列宽 + 复用节点改 inline 位置.

   这支测试钉住五件事:
     1) 拖窄后**下一两帧**卡片宽度就跟上了(不是停在旧值);
     2) 拖动过程中不出现横向溢出(main 的 scrollWidth 不许超过 clientWidth);
     3) 节点复用: 拖动前打的标记, 拖完还在(重建过就会没);
     4) 停手后布局自洽: 每张卡的 top/left 与列宽/行距对得上, 不重叠, spacer 撑得够;
     5) 只拖高度之后还能滚动重画(以前会把 vgMetrics 清成 null, 滚动守卫直接 return,
        画面冻在原来那几张卡上).

   用法: node test/vresize.mjs
   (端口可用 OPORT / CDP_PORT 覆盖; 临时实例, 不碰真实的 folders.json)
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/vresize.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.OPORT || 8896);
const CDP_PORT = Number(process.env.CDP_PORT || 9352);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-vresize');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-vrsz-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const A = path.join(tmpRoot, 'files', 'A');
const B = path.join(tmpRoot, 'files', 'B');
for (const d of [A, B]) fs.mkdirSync(d, { recursive: true });
// 400 个文件: 首页网格要滚得动, 才测得出"只拖高度之后还能不能继续重画"
for (let i = 1; i <= 400; i++) {
  fs.writeFileSync(path.join(A, 'f' + String(i).padStart(4, '0') + '.txt'), 'x');
}
// 7 个根: 共享文件夹在 4 列时占 2 行, 3 列时占 3 行 -- 内容高会跨过视口, 才碰得到滚动条
const roots = [{ name: 'A', path: A }, { name: 'B', path: B }];
for (let i = 1; i <= 5; i++) {
  const p = path.join(tmpRoot, 'files', 'r' + i);
  fs.mkdirSync(p, { recursive: true });
  roots.push({ name: 'r' + i, path: p });
}
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: roots, overrides: {} }, null, 2), 'utf8');

let server = null, chrome = null, ws = null;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-vrszc-'));

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      LANSHELF_DATA: dataDir,
      LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: path.join(tmpRoot, 'log'),
      SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await sleep(250);
    try { const r = await fetch(BASE); up = r.ok; } catch (_) {}
  }
  if (!up) throw new Error('测试服务没起来');

  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  const errors = [];
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errors.push(String((d.exception && d.exception.description) || d.text || ''));
    }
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
  const setWH = (w, h, mobile) => cmd('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await setWH(1280, 900);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);

  // 首页根上显示的是"共享文件夹清单"(本题里就 1 张卡), 要进到 A 里面才有 400 个文件可滚.
  const entered = await EV(`(function(){
    var c=document.querySelector('#vgrid .card'); if(!c) return 'no-card'; c.click(); return 'clicked';
  })()`);
  await sleep(1600);
  const listLen = await EV(`state.list.length`);
  ok(entered === 'clicked' && listLen > 100, '进到了有 400 个文件的目录', entered + ' / ' + listLen);

  // 卡片几何: 宽度取内联 style 上的(窗口化就是拿它摆的), 顺带带上 main 的溢出情况
  const geo = () => EV(`(function(){
    var m=document.getElementById('main'), c=document.querySelector('#vgrid .card');
    if(!c) return null;
    return JSON.stringify({w:parseFloat(c.style.width), iw:Math.round(c.getBoundingClientRect().width),
      sw:m.scrollWidth, cw:m.clientWidth, n:document.querySelectorAll('#vgrid .card').length});
  })()`);

  console.log('== 1. 首页网格: 拖窄之后卡片宽度跟不跟 ==');
  /* 2026-12-11(T 模型): 卡宽不是由列数摊出来的, 所以初始值不能再要求 w > 200.
     2026-12-23 起桌面小号改 1278/2560 双目标缓增曲线, 1280 视口下量到约 194.17.
     这里仍只要求量到了正数, 曲线正确性由 tmodel.mjs 专门回归. */
  const g0 = JSON.parse(await geo());
  ok(!!g0 && g0.w > 50, '初始宽度量到了', g0 && g0.w);
  // 打标记: 节点被重建过这个标记就没了
  await EV(`(function(){var c=document.querySelector('#vgrid .card[data-i="0"]'); if(c) c.dataset.probe='keep'; return !!c;})()`);
  /* 从 1280 拖到 900 会跨出桌面段(>=1000)进入中间段, 卡宽必然变(约194.17 -> 169.9),
     所以这条判据仍然成立; 只是"变化"的来源从"1fr 摊余量"变成"clamp 曲线本身". */
  await setWH(900, 900);
  await sleep(110);                       // 两三帧: rAF 那条路径应该已经跑过, 150ms 的合流还没到
  const g1 = JSON.parse(await geo());
  ok(!!g1 && Math.abs(g1.w - g0.w) > 1, '拖窄后卡片宽度已经变了(不是停在旧值)',
    g0 && g1 && (g0.w + ' -> ' + g1.w));
  ok(!!g1 && g1.sw <= g1.cw, '拖动过程中没有横向溢出', g1 && (g1.sw + ' / ' + g1.cw));
  const marked1 = await EV(`!!document.querySelector('#vgrid .card[data-i="0"][data-probe="keep"]')`);
  ok(marked1 === true, '拖动中节点被复用(标记还在)');
  await shot('01-drag-narrow');

  console.log('\n== 2. 停手之后: 不重建, 布局自洽 ==');
  await sleep(700);                       // 越过 150ms 的合流点
  const marked2 = await EV(`!!document.querySelector('#vgrid .card[data-i="0"][data-probe="keep"]')`);
  ok(marked2 === true, '停手后仍然是同一批节点(没有整块重建)');
  const layout = JSON.parse(await EV(`(function(){
    var cards=[].slice.call(document.querySelectorAll('#vgridcards [data-i]'));
    if(!cards.length) return JSON.stringify({n:0});
    var lefts={}, tops={};
    cards.forEach(function(c){ lefts[Math.round(parseFloat(c.style.left))]=1; tops[Math.round(parseFloat(c.style.top))]=1; });
    var leftArr=Object.keys(lefts).map(Number).sort(function(a,b){return a-b;});
    var topArr=Object.keys(tops).map(Number).sort(function(a,b){return a-b;});
    var w=parseFloat(cards[0].style.width);
    var gap=leftArr.length>1 ? (leftArr[1]-leftArr[0]-w) : 0;
    var pitch=topArr.length>1 ? (topArr[1]-topArr[0]) : 0;
    /* 2026-12-11(T 模型): 列宽不再吃满容器, 余量居中留白, 所以第一列的 left 不再等于 0.
       判据从"left 是 (w+gap) 的整数倍"改成"left 减去首列偏移后是 (w+gap) 的整数倍".
       首列偏移取最小的那个 left, 它同时也是 measureCardGrid 量出来的 offsetX. */
    var origin = leftArr.length ? leftArr[0] : 0;
    var badLeft=0, badTop=0, dup={}, dupN=0;
    cards.forEach(function(c){
      var i=Number(c.dataset.i), l=parseFloat(c.style.left), t=parseFloat(c.style.top);
      var col=Math.round((l-origin)/(w+gap)); if(Math.abs((l-origin)-col*(w+gap))>1) badLeft++;
      if(pitch>0){ var row=Math.floor(i/leftArr.length); if(Math.abs(t-row*pitch)>1) badTop++; }
      var k=t+'|'+l; if(dup[k]) dupN++; dup[k]=1;
    });
    var spacer=document.querySelector('#vgrid .vgrid-spacer');
    var maxBottom=0; cards.forEach(function(c){ maxBottom=Math.max(maxBottom, parseFloat(c.style.top)+c.getBoundingClientRect().height); });
    /* 居中留白: 右缘余量应与左缘相等(±2px), 这是"居中"而不是"贴左"的判据 */
    var hostW = document.getElementById('vgrid').getBoundingClientRect().width;
    var rightEdge = origin + leftArr.length*w + (leftArr.length-1)*gap;
    var slackL = origin, slackR = hostW - rightEdge;
    return JSON.stringify({n:cards.length, cols:leftArr.length, w:w, gap:gap, pitch:pitch,
      badLeft:badLeft, badTop:badTop, dupN:dupN, origin:origin,
      slackL:Math.round(slackL*10)/10, slackR:Math.round(slackR*10)/10,
      spacerH:spacer?parseFloat(spacer.style.height):0, maxBottom:Math.round(maxBottom)});
  })()`));
  ok(layout.n > 0 && layout.badLeft === 0, '每张卡的 left 与列宽/间距对得上',
    layout.badLeft + ' 张不对 (列宽 ' + layout.w + ', 间距 ' + layout.gap + ', 首列偏移 ' + layout.origin + ')');
  ok(layout.badTop === 0, '每张卡的 top 与行距对得上', layout.badTop + ' 张不对 (行距 ' + layout.pitch + ')');
  ok(layout.dupN === 0, '没有两张卡叠在同一格', layout.dupN);
  /* 居中留白: 两侧余量相等. 900 视口下卡宽 169.9 是"中间段", 留白应当存在且对称. */
  ok(Math.abs(layout.slackL - layout.slackR) <= 2, '余量居中(左右留白相等)',
    '左 ' + layout.slackL + ' / 右 ' + layout.slackR);
  ok(layout.spacerH >= layout.maxBottom - 1, 'spacer 撑得够(最后一排没被截)',
    layout.spacerH + ' / ' + layout.maxBottom);

  console.log('\n== 3. 只拖高度: 滚动还能不能继续重画 ==');
  const beforeH = await EV(`JSON.stringify([].slice.call(document.querySelectorAll('#vgridcards [data-i]')).map(function(e){return Number(e.dataset.i);}))`);
  await setWH(900, 620);
  await sleep(400);
  await EV(`document.getElementById('main').scrollTop = 4000`);
  await sleep(300);
  const afterH = await EV(`JSON.stringify([].slice.call(document.querySelectorAll('#vgridcards [data-i]')).map(function(e){return Number(e.dataset.i);}))`);
  const bArr = JSON.parse(beforeH), aArr = JSON.parse(afterH);
  ok(aArr.length > 0 && Math.max.apply(null, aArr) > Math.max.apply(null, bArr),
    '滚下去之后画出了后面的卡(没有冻在原来那几张)', 'max ' + Math.max.apply(null, bArr) + ' -> ' + Math.max.apply(null, aArr));

  console.log('\n== 4. 列表模式: 拖宽度不重建 ==');
  await EV(`document.querySelector('#viewMenu button[data-mode="list"]').click()`);
  await sleep(600);
  const inList = await EV(`!!document.querySelector('#vlistrows .li[data-i]')`);
  ok(inList === true, '切到列表视图了');
  // 标记"当前画出来的第一行"(前面滚过 4000px, data-i=0 已经不在窗口里了)
  const markIdx = await EV(`(function(){
    var r=document.querySelector('#vlistrows .li[data-i]'); if(!r) return -1;
    r.dataset.probe='keep'; return Number(r.dataset.i);
  })()`);
  ok(markIdx >= 0, '列表里有行可标记', markIdx);
  await setWH(1100, 620);
  await sleep(500);
  const listKept = await EV(`!!document.querySelector('#vlistrows .li[data-i="${markIdx}"][data-probe="keep"]')`);
  ok(listKept === true, '列表模式拖宽度没有整块重建(标记还在)');

  console.log('\n== 5. 设置页: 竖滚动条不该带着卡片横跳 ==');
  await EV(`document.querySelector('#setMenu [data-open-set]').click()`);
  await sleep(900);
  await EV(`(function(){var b=document.querySelector('#spNav [data-sec="folders"]'); if(b) b.click();})()`);
  await sleep(700);
  const gutter = await EV(`(function(){var m=document.querySelector('.sp-main');
    return m? getComputedStyle(m).scrollbarGutter : 'no-sp-main';})()`);
  ok(gutter === 'stable', 'sp-main 有 scrollbar-gutter:stable', gutter);
  await setWH(1200, 750);
  await sleep(300);
  const wA = await EV(`(function(){var c=document.querySelector('#spFoldersBody .sp-fcell'); return c? Math.round(c.getBoundingClientRect().width):0;})()`);
  await setWH(1200, 740);                 // 这一下原先会让竖滚动条出现, 可用宽少 11px
  await sleep(300);
  const wB = await EV(`(function(){var c=document.querySelector('#spFoldersBody .sp-fcell'); return c? Math.round(c.getBoundingClientRect().width):0;})()`);
  ok(wA > 0 && wA === wB, '只拖高度时格子宽度不变', wA + ' -> ' + wB);
  await shot('02-settings-height');

  console.log('\n== 6. 手机档: 拖宽度后卡片还是正方形 ==');
  await EV(`(function(){var b=document.getElementById('spBack'); if(b) b.click();})()`);
  await sleep(500);
  await setWH(361, 780, true);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  // 视图档位是记在本地的: 上一段切过列表, 这里得先切回网格
  await EV(`(function(){var b=document.querySelector('#viewMenu button[data-mode="grid"][data-size="s"]'); if(b) b.click();})()`);
  await sleep(600);
  await EV(`(function(){var c=document.querySelector('#vgrid .card'); if(c) c.click();})()`);
  await sleep(1600);
  const sq = () => EV(`(function(){
    var c=document.querySelector('#vgrid .card'); if(!c) return null;
    var r=c.getBoundingClientRect(), m=document.getElementById('main');
    return JSON.stringify({w:Math.round(r.width), h:Math.round(r.height), sw:m.scrollWidth, cw:m.clientWidth});
  })()`);
  const s0 = JSON.parse(await sq());
  await setWH(400, 780, true);
  await sleep(200);
  const s1 = JSON.parse(await sq());
  ok(!!s1 && Math.abs(s1.w - s1.h) <= 1, '宽度变了之后卡片仍是正方形', s0 && s1 && (s1.w + 'x' + s1.h));
  ok(!!s1 && s1.w !== s0.w, '列宽确实跟着变了', s0 && (s0.w + ' -> ' + s1.w));
  ok(!!s1 && s1.sw <= s1.cw, '手机档没有横向溢出', s1 && (s1.sw + ' / ' + s1.cw));
  await shot('03-mobile-square');

  ok(errors.length === 0, '全程没有 JS 异常', errors.slice(0, 2).join(' | '));
} catch (e) {
  fail++;
  console.log('  XX  测试中断: ' + (e && e.message ? e.message : e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  if (chrome) chrome.kill();
  if (server) server.kill();
  await sleep(300);
  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
