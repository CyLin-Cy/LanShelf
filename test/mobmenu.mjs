/* 共享文件夹的**手机**手势与菜单 (2026-10-23 建; 2026-10-31 随方案 C 第三次重写).
   为什么需要它: 手机那条路与桌面走同一份选中核心(spSelCtx 一族), 但进入方式完全不同.
   真机排队之前先用设备模拟把不变量钉住.

   ---- 现在的手机端模型(2026-10-31 定案: 方案 C, 长按起手 + 滑动连选) ----
     1) 手势判定看指针类型(spInputMode = 'touch'), 不看宽度
     2) 长按任一格 420ms 进多选态并选中该格; 多选态里阈值降到 150ms(抬手后可直接拖新一段)
     3) 同一次触摸内滑动 = 按显示顺序**取区间**连选(不是几何矩形); 起点决定涂 on 还是 off
     4) 轻点: 非多选态 = 进入; 多选态 = 切换这一格. 上下滑永远是滚动
     5) 底栏属于**多选态**(选中 0 项也在): 计数 + 全选⇄清空 + 完成, 下排按层给批量动作
     6) 出口: [完成] / 返回键 / 换层 / 关页面. 点空白不清选中(两格之间只有 10px 缝)
     7) 添加浮层同一套手势, 状态走 SP.add, 出口是浮层底栏的 [完成](data-aa=adddone)
     8) 桌面端不受影响: 文末那段桌面回归 + test/setcheck.mjs 一起钉住

   ⚠ 这是**模拟**, 不是真机. 420ms 的手感,系统长按菜单,坐标换算还得上真机三轮;
     清单见 test/定案-多选返回键退多选-2026-11-10.md (原 docs/ 设计文档已于 2026-11 归档丢失).

   用法: node test/mobmenu.mjs
   产物: %TEMP%\lanshelf-mob\planC-*.png
*/

/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'mobmenu.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.MPORT || 8908);
const CDP = Number(process.env.CDP_PORT || 9352);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) '
  + 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
/* 桌面回归那条腿用的 UA: 必须与上面那份分开 -- 同一份夹具, 只换指针类型与宽度,
   别的都保持不变, 才能把"桌面端不受影响"这句话钉成可复跑的断言. */
const UA_DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-mob');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};
if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

/* 一个根 + 三个子目录. sub2 预置一条独立名单: 这样批量里的 [恢复默认设置(N 项)]
   才会出现, 否则那一条恒被计数藏起来, 等于没验. */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-mobm-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const RA = path.join(tmpRoot, 'drive', 'A');
const RB = path.join(tmpRoot, 'drive', 'B');
for (const d of ['sub1', 'sub2', 'sub3']) fs.mkdirSync(path.join(RA, d), { recursive: true });
/* B 铺 40 个目录: 吸附那条断言需要"内容超过一屏". 只有 3 格的时候内容根本不滚动,
   sticky 和"放在最后一行"看起来完全一样, 断言就变成了一句废话. */
for (let k = 1; k <= 40; k++) fs.mkdirSync(path.join(RB, 'dir' + String(k).padStart(2, '0')), { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'A', path: RA }, { name: 'B', path: RB }],
  overrides: { 'A/sub2': { users: [] } },
}, null, 2), 'utf8');

let server = null, chrome = null;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-mobmchrome-'));
try {
  /* ⚠ 先确认这个端口是空的. 端口上要是还挂着上一轮没退干净的实例, 后面那次 fetch 会打到它,
     测试就在"别人的数据目录"上跑 -- 症状是"点卡片进不去树"这种看起来毫不相干的红.
     2026-10-23 第一版踩过: 8908 上有个残留 server, 六条断言一起红, 排查花了半小时. */
  let busy = false;
  try { busy = (await fetch(BASE, { signal: AbortSignal.timeout(1500) })).ok; } catch (_) { busy = false; }
  if (busy) throw new Error('端口 ' + PORT + ' 已被占用: 换 MPORT= 或者先关掉那个实例');

  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { await sleep(250); try { up = (await fetch(BASE)).ok; } catch (_) {} }
  if (!up) throw new Error('测试服务没起来 (端口 ' + PORT + ')');

  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=400,820', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) { await sleep(250); try { targets = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json(); } catch (_) {} }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) throw new Error('页面异常: ' + String((d.exceptionDetails.exception || {}).description || d.exceptionDetails.text).slice(0, 300));
    return d.result ? d.result.value : undefined;
  };
  /* 轮询到期望值(最多 timeout). 固定 sleep 在高负载下不够: 2026-11-11 全量跑里
     I3/I4/J1/J2 一起红过, 而单跑永远绿 -- 症状是"点了但页面还没更新完",
     后续断言全背着未收敛的状态跑(实际选中 38 项 = 清空没生效, 后面两步各取消一项).
     判据只给**收敛型**状态用(长度 / 文案), 不用在"应该保持不变"的那种断言上. */
  const until = async (expr, want, timeout = 3000) => {
    const t0 = Date.now();
    let v = await EV(expr);
    while (v !== want && Date.now() - t0 < timeout) { await sleep(110); v = await EV(expr); }
    return v;
  };
  const shot = async (n) => { const r = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
  // 一格的几何中心: 触摸事件要的是 CSS 像素坐标, 不是 DOM 事件
  const box = (sel) => EV(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null;
    e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect();
    return JSON.stringify({x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2),
      w:Math.round(r.width), h:Math.round(r.height), vw:innerWidth, vh:innerHeight,
      oob:r.width===0||r.height===0||r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth});})()`);
  const touch = (type, x, y) => cmd('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }],
  });
  /* ⚠ box/tap 静默失败是这套件最容易"查错方向"的地方: 元素不存在 / 尺寸为 0 / 在视口外时,
     tap 只是"什么都没点"却不报错, 症状却表现为"点了没反应", 排查会跑偏到手势或产品逻辑上.
     这里一律把原因打出来, 让失败点自己说明自己. */
  const tap = async (sel) => {
    const b = await box(sel); if (!b) { console.log('  [tap] 选择器没命中元素: ' + sel); return false; }
    const m = JSON.parse(b);
    if (m.oob) {
      console.log('  [tap] 元素不在视口内, 点击会落空: ' + sel + ' c=(' + m.x + ',' + m.y + ') size='
        + m.w + 'x' + m.h + ' viewport=' + m.vw + 'x' + m.vh);
      return false;
    }
    await touch('touchStart', m.x, m.y);
    await sleep(60);
    await touch('touchEnd', m.x, m.y);
    await sleep(260);
    return true;
  };
  /* 负载下 CDP 的合成 click 偶发整次丢失: 2026-11-12 全量里 I1~I4 与 J1/J2 一起红,
     单跑 134/0. 症状与 113 行那次"更新慢"不同 -- 等满 3s 仍是旧值, 说明这一击压根没送达.
     做法: 点一次不生效就补点一次(按住时间加长), 并打警告; 真回归时补点也没用, 断言照样红. */
  const tapRetry = async (sel, expr, want) => {
    if (!(await tap(sel))) return false;
    if (await until(expr, want) === want) return true;
    console.log('  [tapRetry] 首次点击未生效, 补点一次: ' + sel + ' (want ' + want + ')');
    const b = await box(sel); if (!b) return false;
    const m = JSON.parse(b);
    await touch('touchStart', m.x, m.y);
    await sleep(110);
    await touch('touchEnd', m.x, m.y);
    await sleep(320);
    return true;
  };
  const longPress = async (sel, ms) => {
    const b = await box(sel); if (!b) return false;
    const m = JSON.parse(b);
    await touch('touchStart', m.x, m.y);
    await sleep(ms || 700);
    await touch('touchEnd', m.x, m.y);
    await sleep(700);
    return true;
  };
  /* 一次真实的"手指拖动": 按下 -> 分步 move -> 抬手. 每一步都真的派发 touchMove,
     浏览器把它当滚动(不是当 click). 2026-10-31 回退勾选圈后加进来: 新方案(长按起手 +
     滑动连选)最要紧的一条不变量就是"平时上下滑仍然是原生滚动", 而这条只能这样验. */
  const swipe = async (x1, y1, x2, y2, ms) => {
    const steps = Math.max(6, Math.round((ms || 300) / 16));
    await touch('touchStart', x1, y1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await touch('touchMove', Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t));
      await sleep(16);
    }
    await touch('touchEnd', x2, y2);
    await sleep(120);
  };
  const menuActs = () => EV(`(function(){var m=document.querySelector('.sp-menu[data-sp]'); if(!m) return 'no-menu';
    return [].slice.call(m.querySelectorAll('button')).map(function(x){return x.dataset.a}).join(',');})()`);

  await cmd('Page.enable'); await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });
  // ⚠ emulation 是 per-session 的: 每次连上都要重设, 否则默认落到桌面档
  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 780, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Page.navigate', { url: BASE });
  await sleep(2500);
  ok(await EV('spMobileLike()') === true, '页面自己认作手机档(spMobileLike)');
  /* 2026-10-31: 手势判定不看宽度, 看指针类型(spInputMode). 这条是后面所有手机端断言的
     前提 -- 它要是 false, 说明 headless 的触摸模拟没让 Chrome 报 coarse, 底下每一条
     "点勾选圈"都会红, 而红的原因是夹具不是产品. */
  ok(await EV('spInputMode()') === 'touch', '触摸模拟下手势判定是 touch(不看宽度)', await EV('spInputMode()'));
  ok(await EV('spInputTouch()') === true, 'spInputTouch() 为真(手机端闸门放行)');

  await EV('openSetPage(document.body)');
  await sleep(900);
  await EV(`document.querySelector('#spNav [data-sec="folders"]').click()`);
  await sleep(900);

  /* ================= 手机端: 方案 C(长按起手 + 滑动连选) =================
     2026-10-31 用户定案: 退回"无模式勾选圈"(方案 A), 换成这一套. 断言清单照
     test/定案-多选返回键退多选-2026-11-10.md 抄, 每一组都对着文档里的一条硬规则 (原 docs/ 设计文档已于 2026-11 归档丢失):
       1 底栏属于**多选态**, 不属于"选中集非空" -- 选中 0 项时也在(否则误触后没有出口)
       2 一根手指的一次生命周期只有一种语义: 长按成功后同一次触摸只连选, 抬手后才是滚动
       3 长按/连选之后抬手必须吞掉合成 click, 否则"选中一项"的直接后果是跳进那个目录
       4 桌面 DOM 里没有底栏, 单击仍是"只选中这一格"(见文末桌面回归)
     这是模拟, 不是真机: 420ms 的手感,系统长按菜单,坐标换算还得上真机三轮(§7.2). */

  const barState = async () => JSON.parse(await EV(`(function(){
    var b=document.getElementById('spSelBar');
    if(!b) return JSON.stringify({missing:true});
    var r=b.getBoundingClientRect();
    return JSON.stringify({
      hidden:b.hidden, pos:getComputedStyle(b).position,
      n:(document.getElementById('spSelBarN')||{}).textContent,
      all:(document.getElementById('spSelBarAll')||{}).textContent,
      acts:[].slice.call(document.querySelectorAll('#spSelBarActs button')).map(function(x){return x.dataset.a}).join(','),
      bottom:Math.round(r.bottom)});})()`));
  const cellXY = async (n) => JSON.parse(await EV(`(function(){
    var e=document.querySelectorAll('#spFoldersBody .sp-fcell')[${n}];
    if(!e) return 'null'; e.scrollIntoView({block:'center'});
    var t=e.querySelector('.sp-fmeta .name')||e; var r=t.getBoundingClientRect();
    return JSON.stringify({x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)});})()`));
  const cellCount = () => EV('document.querySelectorAll("#spFoldersBody .sp-fcell").length');
  /* 一次取出**两格**的坐标. 为什么不能连着调两次 cellXY: 那里面每调一次都会
     scrollIntoView, 第二次滚动会把第一次取到的坐标滚走, 随后按它按下手指就落到了
     别的格子上(第一版就是这么错的, 表现为"拖了 4 格只选中 2 项"). */
  const cellsXY = async (a, b) => JSON.parse(await EV(`(function(){
    var all=document.querySelectorAll('#spFoldersBody .sp-fcell');
    var e0=all[${a}], e1=all[${b}];
    if(!e0||!e1) return 'null';
    e0.scrollIntoView({block:'center'});
    var r0=(e0.querySelector('.sp-fmeta .name')||e0).getBoundingClientRect();
    var r1=(e1.querySelector('.sp-fmeta .name')||e1).getBoundingClientRect();
    return JSON.stringify({x0:Math.round(r0.left+r0.width/2),y0:Math.round(r0.top+r0.height/2),
      x1:Math.round(r1.left+r1.width/2),y1:Math.round(r1.top+r1.height/2)});})()`));

  // ---- A. 基线: 控件在, 但都不该在"还没进多选态"时露头 ----
  console.log('\n== A 基线 ==');
  ok(await EV('SP.multi') === false, 'A1 多选态初始是关着的');
  ok((await barState()).hidden === true, 'A2 底栏在 DOM 里(M1 的教训: 它在, 只是 hidden)');
  /* 2026-10-31 用户点单: 引导条整个移除(不教了). 这里反过来钉死 -- 节点必须不存在,
     否则哪天从别处又拼回来, 这条会立刻红. */
  ok(await EV('!document.getElementById("spLpHint")'), 'A3 引导条已移除(节点不存在)');
  ok(await EV(`document.querySelectorAll('#spFoldersBody .sp-pick').length === document.querySelectorAll('#spFoldersBody .sp-fcell').length`),
    'A4 每格都带勾选标记(四个渲染函数共用一份拼装器)');
  ok(await EV('getComputedStyle(document.querySelector("#spFoldersBody .sp-pick")).display') === 'none',
    'A5 非多选态: 勾选标记不显示');
  /* A6: 清单层的 [查看] 与目录层**同一落点**(2026-11-10 定案, 2026-11-11 再收).
     清单层按真实语义只挂 [查看] 一颗 -- 两颗过滤开关是目录层的, 由 CSS 在窄档藏掉,
     所以这里连"藏起来的开关"都不该有; 面包屑行只剩导航.
     旧版钉的是 .sp-crtools 真盒子 / [.. 视图] toggle, 方案换了以后按新骨架重写. */
  const a6 = JSON.parse(await EV(`(function(){
    var wrap=document.getElementById('spFoldersTools');
    var items=wrap&&wrap.querySelector('.sp-tools-items');
    var vb=items&&items.querySelector('[data-viewbtn="folders"]');
    var row=document.querySelector('#spFoldersBody .sp-crumbrow');
    var hd=document.querySelector('#spFolders .sp-sechd');
    var main=document.querySelector('.sp-main');
    if(!wrap||!items||!vb||!row||!hd||!main) return JSON.stringify({missing:true});
    var r=function(e){var b=e.getBoundingClientRect();
      return {l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),b:Math.round(b.bottom)};};
    /* 只读标压测: 临时往标题状态位塞一颗 .ro-tag(远程只读才出现, 本机跑不到),
       量"图标+标题+[查看]+[+ 添加文件夹]+只读"五件同排时会不会把标题行撑出横向滚动. */
    var meta=document.querySelector('#spFolders .sp-sechd-meta');
    var tag=document.createElement('span');tag.className='ro-tag';tag.textContent='只读';
    if(meta) meta.appendChild(tag);
    var roOv=Math.max(0,Math.round(main.scrollWidth-main.clientWidth));
    if(tag.parentNode) tag.parentNode.removeChild(tag);
    return JSON.stringify({n:items.querySelectorAll('button').length,
      hasHid:!!items.querySelector('.sp-hidb'),
      items:getComputedStyle(items).display,
      hd:r(hd), vb:r(vb), cb:r(row.querySelector('.sp-crumbs')), row:r(row),
      rowBtns:row.querySelectorAll('.sp-crtools,.sp-btn').length,
      crumbBorder:getComputedStyle(row).borderBottomWidth, roOverflow:roOv,
      overflow:Math.max(0,Math.round(main.scrollWidth-main.clientWidth))});})()`));
  ok(!a6.missing && a6.n === 1 && !a6.hasHid && a6.items !== 'none',
    'A6a 清单层: 标题行只有 [查看] 一颗(清单层没有过滤开关)', JSON.stringify(a6));
  ok(a6.rowBtns === 0 && a6.crumbBorder === '0px' && a6.cb && a6.row
    && Math.abs(a6.cb.r - a6.row.r) <= 1 && a6.overflow <= 1,
    'A6b 清单层: 面包屑整行独占, 没有第二条控件行 / 第二条线, 标题行零横向溢出',
    JSON.stringify({rowBtns:a6.rowBtns, crumbBorder:a6.crumbBorder, overflow:a6.overflow}));
  ok(a6.roOverflow !== undefined && a6.roOverflow <= 1,
    'A6d 清单层 + 只读标压测: 标题行五件同排仍零横向溢出',
    JSON.stringify({roOverflow:a6.roOverflow}));
  ok(a6.vb && a6.hd && a6.vb.t >= a6.hd.t - 1 && a6.vb.b <= a6.hd.b + 1
    && a6.vb.l > a6.hd.l + 40, 'A6c 清单层: [查看] 落在标题行内(与目录层同一落点)');
  ok(await EV('!document.body.classList.contains("sp-multi")'), 'A6 body 上没有 sp-multi 类');
  await shot('planC-0-base');

  // ---- B. 长按起手 ----
  console.log('\n== B 长按 420ms 进多选 ==');
  const c0 = await cellXY(0);
  await touch('touchStart', c0.x, c0.y);
  await sleep(160);
  ok(await EV('SP.multi') === false, 'B1 160ms 时还没进(短按不是长按)');
  await sleep(420);
  ok(await EV('SP.multi') === true, 'B2 累计 580ms: 已进多选态');
  ok(await EV('SP.sel.length') === 1, 'B3 起手那一格被选中', await EV('JSON.stringify(SP.sel)'));
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcell.sel").length') === 1, 'B4 画出了 .sel');
  ok(await EV('document.body.classList.contains("sp-multi")'), 'B5 body.sp-multi 挂上了');
  const b1 = await barState();
  ok(b1.hidden === false, 'B6 底栏随多选态出现');
  ok(b1.n === '已选 1 项', 'B7 计数文案', b1.n);
  ok(b1.bottom === await EV('innerHeight'), 'B8 底栏贴住视口底(独立一行, 不压内容也不露缝)',
    b1.bottom + ' / ' + await EV('innerHeight'));
  ok(b1.pos === 'static', 'B9 底栏不是 sticky(旧版那条 28px 缝的根源已不存在)', b1.pos);
  await shot('planC-1-press');
  await touch('touchEnd', c0.x, c0.y);
  await sleep(600);
  ok(await EV('SP.multi') === true, 'B10 抬手后仍在多选态(等下一次手势)');
  ok(await EV('!!SP.browse') === false, 'B11 抬手没有跳进目录(合成 click 被吞, §4.3)');

  // ---- B2. Android 的长按还会派发 contextmenu: 不许把 ⋮ 菜单也带出来 ----
  /* 2026-10-31 用户真机报: "对着文件夹长按会同时弹出两个面板(⋮ 面板 + 多选面板)".
     根因是 #spFoldersBody 的 contextmenu 处理器把长按当成了右键, 而闸门只挡住了
     "右键先选中"那一步, 开菜单那一步在闸门外面.
     ⚠ CDP 的合成触摸**不会**产生 contextmenu, 所以以前的 100 条断言全绿也测不到它 --
     这里只能手工派发一次, 把"触屏不开菜单"这条钉住. */
  console.log('\n== B2 触屏的 contextmenu 不许开 ⋮ 菜单 ==');
  const ctx = JSON.parse(await EV(`(function(){
    var el=document.querySelector('#spFoldersBody .sp-fcell .sp-fcard');
    var r=el.getBoundingClientRect();
    var ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
      clientX:Math.round(r.left+20),clientY:Math.round(r.top+20)});
    el.dispatchEvent(ev);
    return JSON.stringify({prevented:ev.defaultPrevented,
      menus:document.querySelectorAll('.sp-menu[data-sp]').length, sel:SP.sel.length});})()`));
  ok(ctx.prevented === true, 'B12 原生菜单仍被压掉(preventDefault 必须留在闸门前面)');
  ok(ctx.menus === 0, 'B13 我们自己的 ⋮ 菜单**不**弹(否则和多选底栏两个面板叠一起)', ctx.menus);
  ok(ctx.sel === 1, 'B14 选中集没被"右键先选中"那条改掉(触屏整条不走)', ctx.sel);

  // ---- C. [完成] 退出 ----
  console.log('\n== C [完成] 退出 ==');
  await tap('#spSelBar button[data-a="seldone"]');
  await sleep(400);
  ok(await EV('SP.multi') === false, 'C1 [完成] 退出多选态');
  ok(await EV('SP.sel.length') === 0, 'C2 退出后选中集清空');
  ok((await barState()).hidden === true, 'C3 底栏跟着收起');
  ok(await EV('!document.body.classList.contains("sp-multi")'), 'C4 body.sp-multi 摘掉了');

  // ---- D. 轻点仍然是"进入" ----
  console.log('\n== D 轻点 = 进入(老语义一个字不改) ==');
  await tap('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard .sp-fmeta .name');
  await sleep(1200);
  ok(await cellCount() === 3, 'D1 轻点 A = 进这棵树');
  ok(await EV('SP.multi') === false, 'D2 轻点不会顺手进多选态');
  ok(await EV('!!SP.browse') === true, 'D3 确实在树里');
  /* ⋮ 菜单: 手机多了一条 [多选], 排在最前面(方案 C 评审 P0 的第二入口) */
  await tap('#spFoldersBody .sp-fcell:nth-child(1) .sp-fmore');
  await sleep(350);
  const dirActs = await menuActs();
  ok(dirActs === 'selmulti,into,copy,hereperm,hide', 'D4 手机 ⋮ 顶部多一条 [多选]', dirActs);
  await shot('planC-2-menu');
  await EV('document.querySelector(".sp-menu[data-sp]").remove()');
  await sleep(200);
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(900);

  // ---- E. 滑动仍然是滚动(计时器当场撤掉) ----
  console.log('\n== E 滑动仍是滚动 ==');
  await tap('#spFoldersBody .sp-fcell:nth-child(2) .sp-fcard .sp-fmeta .name');
  await sleep(1500);
  const sp0 = await EV('Math.round(document.querySelector("#setPage .sp-main").scrollTop)');
  ok(await cellCount() === 40, 'E1 进了 B 树(40 个目录, 一屏放不下)', String(await cellCount()));
  const e0 = await cellXY(3);
  /* 先动 30px 再按住 500ms: 这一条钉的是"move 早于长按到点 = 这是滚动, 计时器当场撤" */
  await touch('touchStart', e0.x, e0.y);
  for (let k = 1; k <= 6; k++) { await touch('touchMove', e0.x, Math.round(e0.y - k * 5)); await sleep(16); }
  await sleep(520);
  ok(await EV('SP.multi') === false, 'E2 先滑动再按住也不会进多选(计时器已撤)');
  await touch('touchEnd', e0.x, e0.y - 30);
  await sleep(400);
  const sp1 = await EV('Math.round(document.querySelector("#setPage .sp-main").scrollTop)');
  ok(await EV('SP.multi') === false, 'E3 这一整次触摸都没进多选');
  ok(await EV('SP.sel.length') === 0, 'E4 也没有顺手选中任何一格');
  console.log('      滚动位置 ' + sp0 + ' -> ' + sp1 + '(合成滑动本身不产生滚动, 只验语义)');
  await EV('document.querySelector("#setPage .sp-main").scrollTop = 0');
  await sleep(300);

  // ---- F. 连选: 顺序区间, 不是几何矩形 ----
  console.log('\n== F 滑动连选 ==');
  const f = await cellsXY(0, 3);
  await touch('touchStart', f.x0, f.y0);
  await sleep(560);
  ok(await EV('SP.multi') === true, 'F1 长按起手成立');
  for (let k = 1; k <= 10; k++) {
    await touch('touchMove', Math.round(f.x0 + (f.x1 - f.x0) * k / 10), Math.round(f.y0 + (f.y1 - f.y0) * k / 10));
    await sleep(20);
  }
  await sleep(120);
  ok(await EV('SP.sel.length') === 4, 'F2 从第 1 项拖到第 4 项 = 连续 4 项(2 列布局也不漏)',
    await EV('JSON.stringify(SP.sel.length)'));
  await shot('planC-3-drag');
  await touch('touchEnd', f.x1, f.y1);
  await sleep(500);
  ok(await EV('SP.multi') === true, 'F3 抬手后仍在多选态');
  ok(await EV('SP.sel.length') === 4, 'F4 抬手不清选中');
  ok(await EV('!!SP.browse') === true, 'F5 仍在 B 树里(连选没跳走)');

  // ---- G. 反向涂色: 起点已选 = 整段取消 ----
  console.log('\n== G 从已选格起手 = 整段取消 ==');
  const g = await cellsXY(1, 3);
  await touch('touchStart', g.x0, g.y0);
  await sleep(260);                       // 多选态阈值是 150ms, 不必再等 420
  ok(await EV('SP.lp.dragging') === true, 'G1 多选态里 260ms 就能拖(阈值 150, 不必再等 420)');
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', Math.round(g.x0 + (g.x1 - g.x0) * k / 8), Math.round(g.y0 + (g.y1 - g.y0) * k / 8));
    await sleep(20);
  }
  await sleep(120);
  ok(await EV('SP.sel.length') === 1, 'G2 从已选的第 2 格起手, 拖到第 4 格 = 取消 3 项(留起点那格)',
    String(await EV('SP.sel.length')));
  await touch('touchEnd', g.x1, g.y1);
  await sleep(400);
  ok(await EV('SP.multi') === true, 'G3 取消完仍在多选态');
  /* 再点掉最后那一格 → 0 项. 这一条钉的是"选中 0 项时底栏**仍在**"(方案 C 与 A 的唯一差别:
     A 是"选中 >=1 才出现", C 是"进了多选态就出现"), 否则误触长按之后无处可退. */
  /* ⚠ 别拿 data-path 拼选择器: 那是 Windows 绝对路径, 反斜杠在 CSS 属性选择器里要转义,
     不转义时 querySelector 直接返回 null, tap() 于是"什么都没点"却也不报错 -- 症状是
     "点了没反应", 排查会跑偏到手势上去. 用序号定位. */
  await tap('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard .sp-fmeta .name');
  await sleep(400);
  ok(await EV('SP.sel.length') === 0, 'G3b 再点一下 = 0 项');
  const b2 = await barState();
  ok(b2.hidden === false, 'G4 0 项时底栏仍在(否则误触之后没有出口)');
  ok(b2.n === '已选 0 项', 'G5 计数归零', b2.n);
  ok(!b2.acts, 'G6 0 项时动作行是提示而不是按钮(按钮点了也只会弹空话)', JSON.stringify(b2.acts));

  // ---- H. 抬手之后的新触摸 = 滚动, 不是连选 ----
  console.log('\n== H 抬手后滑动 = 滚动 ==');
  const beforeSel = await EV('SP.sel.length');
  const top0 = await EV('Math.round(document.querySelector("#setPage .sp-main").scrollTop)');
  await touch('touchStart', 180, 620);
  for (let k = 1; k <= 10; k++) { await touch('touchMove', 180, Math.round(620 - k * 30)); await sleep(16); }
  await touch('touchEnd', 180, 320);
  await sleep(400);
  ok(await EV('SP.sel.length') === beforeSel, 'H1 抬手后的一次滑动不改选中集');
  ok(await EV('SP.multi') === true, 'H2 也没有退多选态');

  // ---- I. 全选 ⇄ 清空 是一颗按钮 ----
  console.log('\n== I 底栏的 [全选 ⇄ 清空] ==');
  await tapRetry('#spSelBarAll', 'SP.sel.length', 40);
  ok(await until('SP.sel.length', 40) === 40, 'I1 点[全选] = 本层全选', String(await EV('SP.sel.length')));
  ok((await barState()).all === '清空', 'I2 选满后那颗按钮变成[清空]');
  await tapRetry('#spSelBarAll', 'SP.sel.length', 0);
  ok(await until('SP.sel.length', 0) === 0, 'I3 再点 = 清空', String(await EV('SP.sel.length')));
  ok((await barState()).all === '全选', 'I4 文案跟着切回[全选]');
  ok(await EV('SP.multi') === true, 'I5 清空**不退出**多选态(和 [完成] 的区别就在这里)');
  /* 动作组: 目录层 = 设可见用户 / 隐藏文件夹(/ 恢复默认设置 N 项).
     B 树没铺任何覆盖规则, 所以 [恢复默认设置] 按计数藏起来 -- 这一条同时钉着
     "没得恢复就不出按钮"(和桌面菜单同一把尺子 spSelBatchDefs). */
  await tapRetry('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard .sp-fmeta .name', 'SP.sel.length', 1);
  await until('SP.sel.length', 1);
  const i1 = await barState();
  ok(i1.acts === 'selperm,selhide', 'I6 目录层的动作组按层给(没得恢复就不出那条)', i1.acts);

  // ---- J. 点空白不清选中 ----
  console.log('\n== J 点空白 ==');
  await tapRetry('#spFoldersBody .sp-fcell:nth-child(2) .sp-fcard .sp-fmeta .name', 'SP.sel.length', 2);
  ok(await until('SP.sel.length', 2) === 2, 'J1 多选态里点一格 = 切换它(第 1 格在 I 段已选, 现在 2 项)',
    String(await EV('SP.sel.length')));
  await EV(`(function(){var b=document.getElementById('spFoldersBody');
    b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));})()`);
  await sleep(300);
  ok(await EV('SP.sel.length') === 2, 'J2 点空白不丢选中(两格之间只有 10px 缝, 丢了就是灾难)');
  ok(await EV('SP.multi') === true, 'J3 点空白也不退多选态');

  // ---- K. 返回键 = 退出多选, 且留在原页 ----
  console.log('\n== K 返回键 ==');
  const depthBefore = await EV('String((SP.browse||{}).path||"")');
  await EV('history.back()');
  await sleep(700);
  ok(await EV('SP.multi') === false, 'K1 返回键退出多选态');
  ok(await EV('SP.sel.length') === 0, 'K2 选中集清空');
  ok(await EV('!!SP.browse') === true, 'K3 没有顺手退到上一层(页面还在树里)');
  ok(await EV('String((SP.browse||{}).path||"")') === depthBefore, 'K4 位置没变', depthBefore);

  // ---- L. ⋮ 菜单的 [多选] 入口 ----
  console.log('\n== L ⋮ 里的 [多选](第二入口) ==');
  await tap('#spFoldersBody .sp-fcell:nth-child(2) .sp-fmore');
  await sleep(350);
  ok(await EV(`!!document.querySelector('.sp-menu[data-sp] button[data-a="selmulti"]')`), 'L1 菜单里有 [多选]');
  await EV(`document.querySelector('.sp-menu[data-sp] button[data-a="selmulti"]').click()`);
  await sleep(500);
  ok(await EV('SP.multi') === true, 'L2 点它进多选态');
  ok(await EV('SP.sel.length') === 1, 'L3 并且选中了开菜单的那一格', await EV('JSON.stringify(SP.sel)'));
  ok((await barState()).hidden === false, 'L4 底栏出现');
  await EV('spLpExit()');
  await sleep(300);
  /* 面包屑的 [根] 按钮在"已经退出树"时不存在. 直接 .click() 会抛
     TypeError: Cannot read properties of null, 把上面真正失败的那条(K3/K4)
     埋在异常堆栈里, 看不出因果. 这里显式判断并说明, 让失败信息停在根因上. */
  if (await EV('!!document.querySelector("#spCrumbs button[data-home]")')) {
    await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  } else {
    console.log('  [skip] 面包屑[根]按钮不存在 -- 说明此时已不在树里(K3/K4 的连带表现)');
  }
  await sleep(900);

  // ---- M. 换层 / 换视图 / 关页面 都必须把多选态收掉 ----
  console.log('\n== M 多选态的寿终正寝 ==');
  const m0 = await cellXY(0);
  await touch('touchStart', m0.x, m0.y);
  await sleep(560);
  await touch('touchEnd', m0.x, m0.y);
  await sleep(400);
  ok(await EV('SP.multi') === true, 'M1 先回到多选态');
  await EV('spBrowseOpen(0)');           // 换层
  await sleep(1200);
  ok(await EV('SP.multi') === false, 'M2 换层自动退出多选态(路径集属于"那一个层")');
  ok((await barState()).hidden === true, 'M3 底栏跟着收');
  /* ---- M4 窄档 [查看 v] 面板(2026-11-11 定案) ----
     旧版钉的是"面包屑整行在上, 计数+控件在第二行"的两行几何, 后来是 [.. 视图] 浮层;
     现在标题行只剩一颗 [🔳 查看 v], 两颗过滤开关收进它的面板.
     这里真点一次, 钉: 标题行只剩一颗 / 面板 2 项视图 + 2 颗开关 + 两个分组标题 /
     能点开也能关 / 面包屑行无第二条线 / 零横向溢出. 只断"有这个 class"不够. */
  const m4 = JSON.parse(await EV(`(function(){
    var wrap=document.getElementById('spFoldersTools');
    var items=wrap&&wrap.querySelector('.sp-tools-items');
    var vb=items&&items.querySelector('[data-viewbtn="folders"]');
    var hidBtn=items&&items.querySelector('.sp-hidb');
    var row=document.querySelector('#spFoldersBody .sp-crumbrow');
    var main=document.querySelector('.sp-main');
    if(!wrap||!items||!vb||!row||!main) return JSON.stringify({missing:true});
    var r=function(e){if(!e)return null;var b=e.getBoundingClientRect();
      return {l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),b:Math.round(b.bottom),h:Math.round(b.height)};};
    var d=function(e){return e?getComputedStyle(e).display:'no-el';};
    /* 数"看得见的"按钮: 那两颗开关只是被 CSS 藏了, DOM 还在 (数 DOM 会得 3) */
    var out={hidDsp:hidBtn?d(hidBtn):'no-el', vbDsp:d(vb),
      n:[].slice.call(items.querySelectorAll('button')).filter(function(b){
        return b.getClientRects().length>0; }).length,
      row:r(row), cb:r(row.querySelector('.sp-crumbs')),
      crumbBorder:getComputedStyle(row).borderBottomWidth,
      rowBtns:row.querySelectorAll('.sp-crtools,.sp-btn').length};
    vb.click();
    var m=document.getElementById('spViewMenu');
    out.open=!!m&&!m.hidden;
    out.modes=m?m.querySelectorAll('[data-mode]').length:0;
    out.sw=m?m.querySelectorAll('[data-a="showhid"],[data-a="hidesys"]').length:0;
    out.grp=m?m.querySelectorAll('.vgrp').length:0;
    out.menuW=m?Math.round(m.getBoundingClientRect().width):0;
    out.menuH=m?Math.round(m.getBoundingClientRect().height):0;
    var modeBtn=m&&m.querySelector('[data-mode]');
    out.modeH=modeBtn?Math.round(modeBtn.getBoundingClientRect().height):0;
    var hb=m&&m.querySelector('[data-a="showhid"]');
    out.hidChecked=hb?hb.getAttribute('aria-checked'):'no-btn';
    /* 折角(2026-11-11): 换成胶囊那套 11x11, 展开态必须翻 180 度.
       读 getComputedStyle 的 transform, 而不是看 SVG 的 path -- 后者永远不变. */
    var caret=vb.querySelector('.vcaret');
    out.caretW=caret?Math.round(caret.getBoundingClientRect().width):0;
    out.caretH=caret?Math.round(caret.getBoundingClientRect().height):0;
    out.overflow=Math.max(0,Math.round(main.scrollWidth-main.clientWidth));
    /* 长路径压测(用户担心"面包屑把计数撑走或挤到底部"): 临时换 4 段超长文本,
       量计数还在不在同一行 / 行高有没有翻倍 / 页面有没有被撑出横向滚动. 量完恢复. */
    var cb=row.querySelector('.sp-crumbs'), cEl=row.querySelector('.sp-cnt');
    out.cnt=r(cEl);
    out.cntSameLine=!!(cEl&&Math.abs(cEl.getBoundingClientRect().top
      - row.getBoundingClientRect().top)<10);
    if(cb&&cEl){
      var keep=cb.innerHTML;
      cb.innerHTML='<button type="button">很长很长很长的目录名称甲</button>'
        +'<span class="sep">&gt;</span><button type="button">很长很长很长的目录名称乙</button>'
        +'<span class="sep">&gt;</span><button type="button">很长很长很长的目录名称丙</button>'
        +'<span class="sep">&gt;</span><button type="button" aria-current="true">很长很长很长的目录名称丁</button>';
      var c2=row.querySelector('.sp-cnt'), rr=row.getBoundingClientRect();
      out.longRowH=Math.round(rr.height);
      out.longCntTop=Math.round(c2.getBoundingClientRect().top);
      out.longRowTop=Math.round(rr.top);
      out.longOverflow=Math.max(0,Math.round(main.scrollWidth-main.clientWidth));
      out.cbScrollable=cb.scrollWidth>cb.clientWidth;
      cb.innerHTML=keep;
    }
    vb.click();
    out.closed=!!m&&m.hidden;
    return JSON.stringify(out);})()`));
  ok(!m4.missing && m4.n === 1 && m4.hidDsp === 'none' && m4.vbDsp !== 'none'
    && m4.open && m4.modes === 2 && m4.sw === 2 && m4.grp === 2
    && (m4.hidChecked === 'true' || m4.hidChecked === 'false')
    && m4.menuW > 80 && m4.menuH > 140 && m4.closed,
    'M4a 手机: 标题行只剩 [查看], 面板里 2 项视图 + 2 颗开关 + 两个分组标题',
    JSON.stringify(m4));
  ok(m4.rowBtns === 0 && m4.crumbBorder === '0px',
    'M4b 手机: 面包屑行只剩导航, 不再有第二行控件 / 第二条线',
    JSON.stringify({rowBtns:m4.rowBtns, crumbBorder:m4.crumbBorder}));
  ok(m4.cb && m4.row && Math.abs(m4.cb.l - m4.row.l) <= 1 && m4.cnt
    && m4.cb.r <= m4.cnt.l + 1,
    'M4c 面包屑从左边起, 右端给计数让位(路径不够时自己横滑)',
    JSON.stringify({cb:m4.cb, cnt:m4.cnt}));
  ok(m4.cnt && m4.row && m4.cntSameLine && Math.abs(m4.cnt.r - m4.row.r) <= 2,
    'M4d 计数在面包屑行右端, 与面包屑同一行(没掉到第二行)',
    JSON.stringify({cnt:m4.cnt, rowRight:m4.row.r}));
  ok(m4.modeH >= 38 && m4.overflow <= 1,
    'M4e 面板项够高(触屏热区) 且零横向溢出',
    JSON.stringify({modeH:m4.modeH, overflow:m4.overflow}));
  ok(m4.caretW === 11 && m4.caretH === 11,
    'M4e2 [查看] 的折角是胶囊那套 11x11',
    JSON.stringify({w:m4.caretW, h:m4.caretH}));
  ok(m4.longCntTop !== undefined && m4.longRowTop !== undefined
    && m4.longCntTop - m4.longRowTop < 10 && m4.longOverflow <= 1
    && m4.cbScrollable === true && m4.longRowH <= m4.row.h + 2,
    'M4f 长路径压测: 计数仍在同一行, 行高不翻倍, 路径改成自己横滑',
    JSON.stringify({longRowH:m4.longRowH, rowH:m4.row.h,
      longCntTop:m4.longCntTop, longRowTop:m4.longRowTop,
      longOverflow:m4.longOverflow, scrollable:m4.cbScrollable}));
  /* 面板里那颗 [显示隐藏] 真点一次: 验状态翻转 + 菜单自动关闭. 它只写 localStorage,
     不碰服务端配置; 点完点回来复原, 不影响后面 N 段的断言. */
  const hidBefore = await EV('spShowHidden()');
  const tapHid = `(function(){
    var v=document.querySelector('#spFoldersTools [data-viewbtn="folders"]'); if(v) v.click();
    var b=document.getElementById('spViewMenu').querySelector('[data-a="showhid"]');
    if(b) b.click();})()`;
  await EV(tapHid);
  await sleep(1400);
  const hidAfter = await EV('spShowHidden()');
  const hidMenuClosed = await EV('document.getElementById("spViewMenu").hidden');
  ok(hidAfter === !hidBefore && hidMenuClosed === true,
    'M4g 面板里的 [显示隐藏] 能点: 状态翻转且菜单自动关闭',
    JSON.stringify({before:hidBefore, after:hidAfter, closed:hidMenuClosed}));
  await EV(tapHid);
  await sleep(1400);
  ok(await EV('spShowHidden()') === hidBefore, 'M4h [显示隐藏] 再点一次回到原状态');
  /* 折角翻转: transform 有 0.16s 过渡, 立即读拿到的是起点(identity) -- 必须等过渡结束.
     这条量的是"展开时视觉上有方向反馈", 光看 SVG 的 path 永远不变, 看不出这件事. */
  const tapView = `(function(){var v=document.querySelector('#spFoldersTools [data-viewbtn="folders"]'); if(v) v.click();})()`;
  await EV(tapView);
  await sleep(320);
  const caretRot = await EV(`getComputedStyle(document.querySelector('#spFoldersTools [data-viewbtn="folders"] .vcaret')).transform`);
  await EV(tapView);
  await sleep(200);
  ok(/matrix\(-1/.test(String(caretRot)),
    'M4i [查看] 展开时折角翻转 180 度(等过渡结束再读)', caretRot);
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(900);

  /* ---- K2. 返回键必须消费 [查看] 菜单(2026-11-11) ----
     菜单挂在 body 上, 关闭只有三条路: Esc / 外部点击 / 选中项. popstate 从来不碰它,
     所以"开着菜单按返回"会退一层而菜单原地不动, 它显示的还是上一层的项(含两颗开关),
     点下去作用对象已经错位. 旧 [⋯ 视图] 浮层靠 spFoldersToolsRender 里那句 close 白捡了
     一次关闭, 改成菜单后那条调用随函数一起被删, 这条路就断了 -- 模拟器实测两版同条件
     history.back() 都正确退了一层(browse 都变 null), 差别只在菜单关没关.
     这里用 history.back() 程序触发(与 K 段同一手法), 钉住"层级变了菜单必须消失".
     ⚠ 先进根目录层: 清单层菜单只有两项且没有两颗开关, 测不出"项与层脱钩".
     ⚠ 测完回清单层, 因为上面 M 段收尾也停在清单层, N 段从那里起跑. */
  console.log('\n== K2 返回键与 [查看] 菜单 ==');
  await EV(`openSetPage(document.body); document.querySelector('#spNav [data-sec="folders"]').click(); 1`);
  await sleep(1200);
  await EV('if(!SP.browse) spBrowseOpen(0)');
  await sleep(1500);
  await EV(tapView);
  await sleep(320);
  const k2open = JSON.parse(await EV(`JSON.stringify({
    open:(function(){var m=document.getElementById('spViewMenu');return !!m&&!m.hidden;})(),
    n:(function(){var m=document.getElementById('spViewMenu');return m?m.querySelectorAll('button').length:-1;})(),
    inTree:!!SP.browse })`));
  ok(k2open.open === true && k2open.n >= 4 && k2open.inTree,
    'K5 目录层: [查看] 菜单能打开, 含视图与显示两组(>=4 项)', JSON.stringify(k2open));
  await EV('history.back()');
  await sleep(900);
  const k2back = JSON.parse(await EV(`JSON.stringify({
    open:(function(){var m=document.getElementById('spViewMenu');return !!m&&!m.hidden;})(),
    inTree:!!SP.browse })`));
  ok(k2back.open === false,
    'K6 返回键先关菜单(不能留幽灵浮层)', JSON.stringify(k2back));
  ok(k2back.inTree === true,
    'K7 这一击只关菜单, 不退层(菜单影子条目把它吸收了)', JSON.stringify(k2back));
  await EV('history.back()');
  await sleep(900);
  const k2next = JSON.parse(await EV(`JSON.stringify({
    open:(function(){var m=document.getElementById('spViewMenu');return !!m&&!m.hidden;})(),
    inTree:!!SP.browse })`));
  ok(k2next.inTree === false && k2next.open === false,
    'K7b 再按一次才退层(菜单已经关了, 不重复消耗一击)', JSON.stringify(k2next));
  await EV(`(function(){var h=document.querySelector('#spCrumbs button[data-home]'); if(h) h.click();})()`);
  await sleep(800);

  /* ---- K3. 还焦点(2026-11-11) ----
     老实现是在 close 里直接 focus, 但那一刻标题行正在重画, slot 里的按钮被换成新节点,
     焦点落在旧节点上随即被丢弃 -- 实测 activeElement 停在 BODY. 而且菜单项那条路径上
     spViewApply 会先 close(false) 把菜单关掉, 外层再 close(true) 时菜单已关, 早退掉了.
     现在分两路消费(双帧 + 重渲染收尾), 且只在焦点确实丢了才动.
     焦点是 activeElement 可读的, 这条 headless 就能验, 不用上真机. */
  console.log('\n== K3 还焦点 ==');
  await EV('if(!SP.browse) spBrowseOpen(0)');
  await sleep(1400);
  const viewBefore = await EV('spFolderView()');
  const otherMode = viewBefore === 'grid' ? 'list' : 'grid';
  await EV(`document.querySelector('#spFoldersTools [data-viewbtn="folders"]').click()`);
  await sleep(320);
  await EV(`document.querySelector('#spViewMenu [data-mode="${otherMode}"]').click()`);
  await sleep(900);
  const k8 = JSON.parse(await EV(`(function(){
    var b=document.querySelector('#spFoldersTools [data-viewbtn="folders"]');
    return JSON.stringify({ isBtn: document.activeElement === b,
      tag: document.activeElement.tagName, view: spFolderView() });})()`));
  ok(k8.isBtn === true && k8.view === otherMode,
    'K8 选中菜单项后焦点回到 [查看](不掉到 body), 视图确实切了', JSON.stringify(k8));
  /* 切回原视图, 免得后面的用例背着"列表/网格"的差异跑 */
  await EV(`document.querySelector('#spFoldersTools [data-viewbtn="folders"]').click()`);
  await sleep(320);
  await EV(`document.querySelector('#spViewMenu [data-mode="${viewBefore}"]').click()`);
  await sleep(800);

  /* ---- K4. 主页 [⋮] 菜单随列表重建关闭 (2026-11-11) ----
     主页那份 ⋮ 是**独立的一份**(#entryMenu / openEntryMenu), 与设置页那份 .sp-menu[data-sp]
     不是同一份, 也不参与历史栈: 它的关闭点只有 Esc / 点外部 / 菜单项 / 滚动 / 视口变化.
     所以换目录时它不会自己消失 -- 而它的锚点是列表里那颗 ⋮, 整批卡片一换, 锚点就成了死节点,
     菜单浮在另一批卡片上方(用户 2026-11-11 报: 0夹 里对 1夹 开 ⋮, 按返回退层, 菜单没走).
     修法是在 render() 开头收掉它: render() 只有两个调用点(load 换目录 / 搜索出结果),
     两处都是整批重建列表, 都该关.
     这条**不碰历史栈**(直接调 render, 那正是修复点), 免得干扰上面 K 段对 #~N 条目的假设. */
  console.log('\n== K4 主页 [⋮] 菜单 ==');
  await EV("if(!document.querySelector('#main .card')) load('')");
  await sleep(900);
  const k9 = JSON.parse(await EV(`(function(){
    var c=document.querySelector('#main .card .card-more');
    if(!c) return JSON.stringify({missing:true});
    var before=document.getElementById('entryMenu').hidden;
    c.click();
    return JSON.stringify({ before:before, open:!document.getElementById('entryMenu').hidden,
      dir:state.dir, n:document.querySelectorAll('#entryMenu [data-t]').length });})()`));
  ok(!k9.missing && k9.before === true && k9.open === true && k9.n >= 1,
    'K9 主页: 卡片右上那颗 [⋮] 能打开更多面板', JSON.stringify(k9));
  const k10 = JSON.parse(await EV(`(function(){
    render();                                   // 等价于"换目录/搜索出结果"那一趟重画
    return JSON.stringify({ open:!document.getElementById('entryMenu').hidden });})()`));
  ok(k10.open === false,
    'K10 列表重建后主页 [⋮] 菜单必须跟着关(不能浮在下一批卡片上方)', JSON.stringify(k10));

  // ---- N. 添加文件夹浮层: 同一套手势(方案 C §5.4) ----
  console.log('\n== N 添加浮层 ==');
  await EV('spAddOpen()');
  await sleep(1500);
  ok(await EV('document.querySelectorAll("#spAddBody .sp-fcell").length') > 0, 'N1 浮层卡片照常在');
  await shot('planC-5-add-normal');   // 非多选态: 卡片右上该有 ⋮(2026-10-31 补的入口)
  ok((await barState()).hidden === true, 'N2 浮层开着时不出现分区那条底栏(它有自己的底栏)');
  ok(await EV('document.getElementById("spAddDone").hidden') === true, 'N3 非多选态: [完成] 藏着');
  const addDepth0 = await EV('String(SP.add.path||"")');
  await tap('#spAddBody .sp-fcell:nth-child(1) .sp-fcard .sp-fmeta .name');
  await sleep(1300);
  ok(await EV('String(SP.add.path||"")') !== addDepth0, 'N4 非多选态: 点卡片 = 进入',
    addDepth0 + ' -> ' + await EV('String(SP.add.path||"")'));

  /* 浮层卡上的 ⋮: 触屏开这一格菜单的**唯一**入口(contextmenu 那条被堵了).
     它必须在 [data-acell] 之前被识别 -- 否则就变成"点卡片 = 进入目录", 菜单永远开不出来. */
  const addPathPre = await EV('String(SP.add.path||"")');
  await tap('#spAddBody .sp-fcell:nth-child(1) .sp-fmore');
  await sleep(400);
  const amMenus = await EV('document.querySelectorAll(".sp-menu[data-am]").length');
  ok(amMenus === 1, 'N4b 浮层卡片右上的 ⋮ 能开这一格的菜单', String(amMenus));
  ok((await EV('document.querySelector(".sp-menu[data-am]").textContent')).indexOf('复制路径') >= 0,
    'N4c 菜单里有 [复制路径](堵掉 contextmenu 之后它在触屏上的唯一走法)');
  await shot('planC-6-add-menu');
  await EV('spAddMenuClose()');
  await sleep(250);
  ok(await EV('String(SP.add.path||"")') === addPathPre,
    'N4d 点 ⋮ 没有顺手进入目录(菜单开在原来这一层)',
    addPathPre + ' -> ' + await EV('String(SP.add.path||"")'));
  /* 长按起手 + 连选: 与分区同一套手势, 状态走 SP.add(spSelCtx 分流) */
  const nCells = await EV(`(function(){
    var e=document.querySelectorAll('#spAddBody .sp-fcell');
    e[0].scrollIntoView({block:'center'});
    var r0=(e[0].querySelector('.sp-fmeta .name')||e[0]).getBoundingClientRect();
    var r3=(e[3].querySelector('.sp-fmeta .name')||e[3]).getBoundingClientRect();
    return JSON.stringify({n:e.length,x0:Math.round(r0.left+r0.width/2),y0:Math.round(r0.top+r0.height/2),
      x1:Math.round(r3.left+r3.width/2),y1:Math.round(r3.top+r3.height/2)});})()`);
  const nG = JSON.parse(nCells);
  ok(nG.n >= 4, 'N5 这一层的格子够连选', nCells);
  await touch('touchStart', nG.x0, nG.y0);
  await sleep(560);
  ok(await EV('SP.multi') === true, 'N6 浮层里长按同样进多选态');
  ok(await EV('document.getElementById("spAddDone").hidden') === false, 'N7 [完成] 出现');
  /* 2026-11-01 用户点单: 多选态那句"点卡片加选 / 按住滑过一串可连选"移除.
     底栏已经有"已选 N 个" + [完成], 这句是第三种说法. 断言空文案 + 元素收起 --
     只清文字会让 gap:8 的 flex 底栏在左边留一块 16px 空位, 看着像字没加载出来. */
  const nHint = JSON.parse(await EV(`(function(){ var h=document.getElementById('spAddHint');
    return JSON.stringify({ txt: h.textContent, hidden: h.hidden,
      vis: getComputedStyle(h).display !== 'none' }); })()`) || '{}');
  ok(nHint.txt === '' && nHint.hidden === true && nHint.vis === false,
    'N8 多选态不再给提示语(用户点单移除), 元素一并收起不留空位', JSON.stringify(nHint));
  /* 同一次 contextmenu: 浮层里也不许开菜单 -- 那条 bug 在浮层还有第二份(那边连输入模式
     都没判). 派发时机贴着长按(手指还按着), 与真机 Android 的 500ms 一致. */
  const nCtx = JSON.parse(await EV(`(function(){
    var el=document.querySelector('#spAddBody .sp-fcard');
    var r=el.getBoundingClientRect();
    var ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
      clientX:Math.round(r.left+20),clientY:Math.round(r.top+20)});
    el.dispatchEvent(ev);
    return JSON.stringify({menus:document.querySelectorAll('.sp-menu[data-am]').length});})()`));
  ok(nCtx.menus === 0, 'N8b 浮层: 长按派发的 contextmenu 也不开菜单', JSON.stringify(nCtx));
  ok(await EV('document.getElementById("spAddDone").hidden') === false, 'N8c [完成] 还在(多选态没被搅掉)');
  /* body.sp-multi 现在对两个宿主都挂: 浮层里长按之后勾选圈必须现身,⋮ 让位.
     改之前这里写的是 `SP.multi && !SP.add`, 症状是"卡片蓝框有, 勾选圈一颗没有". */
  ok(await EV('document.body.classList.contains("sp-multi")'), 'N8d 浮层: body.sp-multi 也挂');
  ok(await EV('getComputedStyle(document.querySelector("#spAddBody .sp-pick")).display') === 'flex',
    'N8e 浮层: 勾选圈现身(与分区同一套视觉)');
  ok(await EV('getComputedStyle(document.querySelector("#spAddBody .sp-fmore")).display') === 'none',
    'N8f 浮层: 多选态里 ⋮ 让位给勾选圈(不然两颗叠在同一角)');
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', Math.round(nG.x0 + (nG.x1 - nG.x0) * k / 8), Math.round(nG.y0 + (nG.y1 - nG.y0) * k / 8));
    await sleep(20);
  }
  await touch('touchEnd', nG.x1, nG.y1);
  await sleep(500);
  ok(await EV('SP.add.sel.length') === 4, 'N9 连选 4 项落在**浮层自己的**选中集里',
    await EV('JSON.stringify(SP.add.sel.length)'));
  ok(await EV('document.getElementById("spAddN").textContent') === '已选 4 个', 'N10 计数在浮层底栏',
    await EV('document.getElementById("spAddN").textContent'));
  await shot('planC-4-add');
  await tap('#spAddDone');
  await sleep(400);
  ok(await EV('SP.multi') === false, 'N11 [完成] 退出浮层多选态');
  ok(await EV('SP.add.sel.length') === 0, 'N12 选中集清空');
  const nHint2 = JSON.parse(await EV(`(function(){ var h=document.getElementById('spAddHint');
    return JSON.stringify({ txt: h.textContent, hidden: h.hidden }); })()`) || '{}');
  /* 2026-11-01 第二次点单: 手机日常态那句 "点卡片进入 / 长路径看 title" 也撤了 --
     触屏没有 hover, title 永远不会浮出来, 后半句在手机上是错的; 前半句是在教一个
     点一下就会懂的动作. 手机上从此**全程**不出现(多选态与日常态都空). */
  ok(nHint2.hidden === true && nHint2.txt === '',
    'N12b 退出多选态后提示语仍不出现(手机整句已撤, 不是只在多选态收)', JSON.stringify(nHint2));
  ok(await EV('!!SP.add') === true, 'N13 但浮层没有跟着关(退出多选 ≠ 取消添加)');
  await EV('spAddClose()');
  await sleep(700);

  /* ================= 桌面回归(同一份夹具, 只换输入模式重开一次) =================
     本批改造的硬约束是"桌面端一个字不改". 上面那些断言只证明新流程对, 证明不了桌面
     没被带歪 -- 两者共用一份代码, 手机端任何一处闸门写漏都会漏到桌面. 所以这里用同一份
     数据,同一份代码, 只把指针类型换成 fine(并关掉触摸模拟)再走一遍: 桌面必须还是
     2026-10-22 定的 Windows 资源管理器那一套, 而且不出现任何手机端专属控件. */
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA_DESK });
  await cmd('Page.navigate', { url: BASE });
  await sleep(2600);
  await EV('openSetPage(document.body)');
  await sleep(900);
  await EV(`document.querySelector('#spNav [data-sec="folders"]').click()`);
  await sleep(900);

  ok(await EV('spInputMode()') === 'pointer', '桌面: 手势判定是 pointer(不看宽度)',
    await EV('spInputMode()'));
  ok(await EV('spInputTouch()') === false, '桌面: spInputTouch() 为假(手机端闸门全部关着)');
  ok(await EV('SP.inputMode') === 'pointer', '桌面: SP.inputMode 停在 pointer');
  /* 方案 C 之后这两样在桌面 DOM 里**存在但永不显示**: 底栏 hidden 恒为真, 勾选标记靠
     body.sp-multi 才现身, 而 SP.multi 只有触屏才可能为真. 断"存在但不显示", 是因为
     把它们做成"按输入模式拼不拼进 HTML"会把渲染和输入模式的时序耦在一起(首屏闪空态). */
  ok((await barState()).hidden === true, '桌面: 底栏在 DOM 里但恒 hidden(手机专属)');
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-pick").length') > 0,
    '桌面: 勾选标记的节点在(四个渲染函数共用一份拼装器)');
  ok(await EV('[].slice.call(document.querySelectorAll("#spFoldersBody .sp-pick")).every(function(x){return getComputedStyle(x).display==="none"})'),
    '桌面: 勾选标记全部 display:none(靠 Ctrl/Shift/框选, 不需要第五种语义)');
  ok(await EV('!document.body.classList.contains("sp-multi")'), '桌面: body 上没有 sp-multi');
  ok(await EV('!document.getElementById("spLpHint")'),
    '桌面: 引导条节点不存在(2026-10-31 用户点单移除, 手机档同样没有)');
  /* 添加浮层底栏那句: 手机上 2026-11-01 两轮点单撤干净; 2026-11-02 用户点单
     桌面那句手势说明也一并撤 -- 恒空, 元素由 spAddPaintHint 连壳收掉. 直接问纯函数. */
  ok(await EV('spAddHintText()') === '',
    '桌面: 添加浮层底栏提示已撤(2026-11-02 用户点单, 手势说明整个下线)');
  ok(await EV('!document.querySelector(\'[data-a="selmodeon"]\')'), '桌面: 没有 [选择] 按钮(那东西整个删了)');
  ok(await EV('!document.querySelector(\'[data-a="selpick"]\')'), '桌面: [⇥ 选到此] 不出现');

  /* 右键菜单必须还在: 触屏那道闸门认的是 spInputTouch(), 桌面为假, 所以整条照旧.
     同一次 contextmenu, 触屏(上面 B12/B13)不开菜单,桌面开 -- 一个输入模式一个答案. */
  const dCtx = JSON.parse(await EV(`(function(){
    var c=document.querySelectorAll('#spFoldersBody .sp-fcell')[0];
    var el=c.querySelector('.sp-fcard')||c;
    var r=el.getBoundingClientRect();
    var ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
      clientX:Math.round(r.left+20),clientY:Math.round(r.top+20)});
    el.dispatchEvent(ev);
    var m=document.querySelector('.sp-menu[data-sp]');
    return JSON.stringify({prevented:ev.defaultPrevented,
      menus:document.querySelectorAll('.sp-menu[data-sp]').length,
      hasCopy:m?m.textContent.indexOf('复制路径')>=0:false});})()`));
  ok(dCtx.menus === 1, '桌面: 右键仍然开这一格的菜单(闸门只认触屏)', JSON.stringify(dCtx));
  ok(dCtx.hasCopy === true, '桌面: 菜单内容照旧(复制路径还在)');
  await EV('spFolderMenuClose()');
  await sleep(200);

  /* 委托取的是 e.target.closest('button') || closest('[data-a]'), 所以往卡片上派发一个
     冒泡的 MouseEvent 就等价一次真实单击, 而且 ctrlKey / shiftKey 能真带进去 --
     这一点 .click() 做不到(它合成的事件不带修饰键). */
  const dClick = (nth, mods) => EV(`(function(){
    var c=document.querySelectorAll('#spFoldersBody .sp-fcell')[${nth}];
    if(!c) return 'no-cell';
    (c.querySelector('.sp-fcard')||c).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true${mods}}));
    return 'ok';})()`);

  ok(await dClick(0, '') === 'ok', '桌面: 清单层第一格存在且可点');
  await sleep(300);
  ok(await EV('SP.sel.length') === 1, '桌面: 单击 = 只选中这一格', await EV('JSON.stringify(SP.sel)'));
  await dClick(1, ',ctrlKey:true');
  await sleep(300);
  ok(await EV('SP.sel.length') === 2, '桌面: Ctrl+单击 = 加选', await EV('SP.sel.length'));
  /* ⚠ 桌面的 ⋮ / 右键菜单**保留**批量组(spSelMenuBatchHtml 对 touch 才关). 桌面没有底部栏,
     菜单是批量动作唯一的出口 -- 这条要是红了, 桌面的 [设可见用户(批量)] 就没人能点得到了. */
  await EV(`document.querySelectorAll('#spFoldersBody .sp-fcell')[0].querySelector('.sp-fmore').click()`);
  await sleep(300);
  const dBatch = await menuActs();
  ok(dBatch === 'selperm,selreset,selremove', '桌面: 选中 2 项时 ⋮ 仍给批量组, 且**没有** [多选]'
    + '(桌面单击就是选中, 没有"模式")', dBatch);
  await EV('document.querySelector(".sp-menu[data-sp]").remove()');
  await dClick(1, ',ctrlKey:true');
  await sleep(300);
  ok(await EV('SP.sel.length') === 1, '桌面: 再 Ctrl+单击同一格 = 取消', await EV('SP.sel.length'));
  /* ⚠ 这里 Shift 要点**第 0 格**而不是第 1 格: 上一句 Ctrl+单击已经把锚点挪到了第 1 格
     (Windows 同款: Ctrl 单击也更新锚点), 再 Shift 点第 1 格是"从 B 连到 B"= 1 项.
     点第 0 格才是"从锚点 B 反向连回 A"= 2 项. 这一条同时也在钉"锚点跟着 Ctrl 走"
     这条容易写丢的语义. */
  await dClick(0, ',shiftKey:true');
  await sleep(300);
  ok(await EV('SP.sel.length') === 2, '桌面: Shift+单击 = 从锚点连选(锚点随 Ctrl 单击更新)',
    await EV('SP.sel.length'));
  await EV(`document.getElementById('spFoldersBody').dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true}))`);
  await sleep(300);
  const deskCells = await EV('document.querySelectorAll("#spFoldersBody .sp-fcell").length');
  ok(await EV('SP.sel.length') === deskCells, '桌面: Ctrl+A = 全选本层',
    await EV('SP.sel.length') + '/' + deskCells);
  await EV('SP.sel=[];spSelPaint();');
  const dbl = await EV(`(function(){
    var c=document.querySelectorAll('#spFoldersBody .sp-fcell')[0];
    if(!c) return 'no-cell';
    (c.querySelector('.sp-fcard')||c).dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));
    return 'ok';})()`);
  await sleep(1400);
  ok(dbl === 'ok' && await EV('!!SP.browse') === true, '桌面: 双击 = 进入这一层(资源管理器语义)',
    await EV('!!SP.browse'));
  await shot('desk-folders');

  const errs = await EV('JSON.stringify(window.__errs||[])');
  ok(errs === '[]', '没有 JS 异常 / 未处理的 Promise 拒绝', errs);
} catch (e) {
  fail++;
  console.log('  XX  ' + (e && e.message ? e.message : e));
} finally {
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (server) server.kill(); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {}
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
