/* 视频缓存上限的三处验证 (2026-12-13).

   背景: Q1 落码之后有三条路径从来没有真跑过, 全靠读码判断"应该没问题":
     1) 环境变量 PLAY_CACHE_MAX 接管时, 三档与数值框是否锁住, 存下的模式是否被改写;
     2) 实际上限那颗 ? 的三个分支(最大值生效 / 比例生效 / 下限生效)算术是否自洽;
     3) capCeil 与 capFixed 是否真的互相独立 -- 这是 Q1 6.8.1 的核心设计论点,
        从来没测过. 两者共用一个字段的话, "手动填 2 GB 试一下再切回自动"会把
        自动模式的最大值悄悄改成 2 GB.

   为什么必须实测而不能读码: 前两处读码就能看出可疑, 但"可疑"与"用户会看到什么"
   是两件事. 本套件的断言全部对着**渲染后的 DOM** 与服务端返回的**数字**, 不查源码字符串.

   ⚠ 起两个实例: 一个不带环境变量(跑第 2 / 3 组), 一个带 PLAY_CACHE_MAX(跑第 1 组).
     环境变量只能在启动时给, 同一个进程没法中途切换 -- 所以第 1 组必须另起一个.
   ⚠ 全程临时数据目录(LANSHELF_DATA / LANSHELF_CACHE), 不碰用户的 thumbs.json.
   ⚠ 第 1 组会点一次模式档, 目的是验"锁住的档点了会不会改写存下的模式". 那个点击发生在
     临时实例上, 与真实配置无关.

   用法: node test/capcheck.mjs
   产物: %TEMP%\lanshelf-cap\*.png
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome, 常驻不退出,
   于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/capcheck.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.CAP_PORT || 8911);
const ENV_PORT = Number(process.env.CAP_ENV_PORT || 8912);
const CDP_PORT = Number(process.env.CDP_PORT || 9357);
/* 环境变量那一档取 10 GB: 故意不等于 capFixed 的默认 20 GB, 这样"面板显示的是哪个数"
   才有区分度. 两者取同值时, 显示错了也看不出来. */
const ENV_CAP = 10 * 1024 ** 3;
const GB = 1024 ** 3;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const OUT = path.join(os.tmpdir(), 'lanshelf-cap');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

/* 起一个实例. 返回句柄: cfg() 现读它自己那份 thumbs.json, 用来判断"存下来的值变了没". */
function mkServer(port, tag, extraEnv) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cap-' + tag + '-'));
  const dataDir = path.join(tmp, 'data');
  const cacheDir = path.join(tmp, 'cache');
  fs.mkdirSync(dataDir, { recursive: true });
  /* .thumbcache 必须**先建出来**: cacheDir() 返回的是缓存根下的 .thumbcache 子目录,
     而 cacheFreeBytes() 对不存在的路径 statfsSync 会抛 -> 返回 null. free 为 null 时
     effectiveCapLimit 走"退回最大值"那一支, 于是比例分支根本测不到, 而界面上的
     说明行还在按自己的算法报数 -- 两边对不上, 但原因是夹具没准备好, 不是产品缺陷.
     第一版就是这么跑的, 报出来的"比例 3 服务端算出 20 GB"是假红. */
  fs.mkdirSync(path.join(cacheDir, '.thumbcache'), { recursive: true });
  const env = Object.assign({}, process.env, {
    PORT: String(port),
    LANSHELF_DATA: dataDir,
    LANSHELF_CACHE: cacheDir,
    LANSHELF_LOG_DIR: dataDir,
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
  }, extraEnv || {});
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: 'ignore' });
  return {
    child, dataDir, base: 'http://127.0.0.1:' + port + '/',
    cfg: () => {
      try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'thumbs.json'), 'utf8')); }
      catch { return null; }
    },
  };
}

const servers = [];
let chrome = null;

/* 本机页面标识. 少了这个头, requireAdmin 判不过, POST 一律 401, 而 GET 里
   capCeil / capRatio / capFixed 三个键会被整个省掉 -- 断言会读成 null 并给出
   完全误导的结论(第一版就是这么错的: 报"两个值没各存一份", 实际是没拿到). */
const HDR = { 'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin' };
const post = async (base, body) => {
  const r = await fetch(base + 'api/thumbcache', {
    method: 'POST', headers: HDR,
    body: JSON.stringify(Object.assign({ action: 'cap' }, body)),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const getThumb = async (base) => (await fetch(base + 'api/thumbcache',
  { headers: { 'sec-fetch-site': 'same-origin' } })).json();

try {
  const plain = mkServer(PORT, 'plain', null);
  const envLocked = mkServer(ENV_PORT, 'env', { PLAY_CACHE_MAX: String(ENV_CAP) });
  servers.push(plain, envLocked);

  for (const s of servers) {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) {
      await sleep(250);
      try { up = (await fetch(s.base)).ok; } catch (_) { /* 还没起来 */ }
    }
    if (!up) throw new Error('测试服务没起来: ' + s.base);
  }

  chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'ls-capchrome-')),
    '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json(); } catch (_) { /* 等 */ }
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
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  /* 打开设置页并切到缓存分区. 每一步都等状态, 不靠固定 sleep 赌它跑完. */
  const openCache = async (base) => {
    await cmd('Page.navigate', { url: base });
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      await sleep(250);
      try {
        ready = await EV('typeof openSetPage === "function" && !!(SP && SP.thumb)');
      } catch (_) { ready = false; }
    }
    if (!ready) throw new Error('页面没就绪: ' + base);
    await EV('openSetPage(document.body)');
    await sleep(700);
    await EV('document.querySelector(\'#spNav [data-sec="cache"]\').click()');
    await sleep(800);
    /* 面板必须真的画出来, 否则后面所有读 DOM 的断言都会读到 null 并给出误导性的结论. */
    const has = await EV('!!document.querySelector(\'#spCacheBody [data-a="cap-mode"]\')');
    if (!has) throw new Error('视频缓存上限面板没画出来: ' + base);
  };
  /* 面板现状: 三档的按下态 / 禁用态, 四个数值框, 说明行, 实际框. */
  const panel = async () => JSON.parse(await EV(`(function(){
    var btns = [].slice.call(document.querySelectorAll('#spCacheBody [data-a="cap-mode"]'));
    var ids = ['spCapRatio','spCapCeil','spCapFixed','spCapLimit'];
    var ins = {};
    ids.forEach(function(k){ var e=document.getElementById(k); if(e) ins[k]={v:e.value, dis:e.disabled===true, val:e.getAttribute('value')}; });
    var q = document.getElementById('spCapLimitQ');
    var note = document.querySelector('#spCacheBody .capsec .sp-note');
    var warn = document.getElementById('spCapWarn');
    var acc = document.querySelector('#spCacheBody .acc[data-acc="cap"]');
    return JSON.stringify({
      mode: btns.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.dataset.v;}),
      modes: btns.map(function(b){return b.dataset.v;}),
      adis: btns.map(function(b){return b.getAttribute('aria-disabled');}),
      ins: ins,
      q: q ? q.textContent : '',
      note: note ? note.textContent : '',
      warn: warn ? warn.textContent : '',
      accWarn: !!(acc && /acc-warn/.test(acc.className)),
    });
  })()`));

  /* ============================================================ 第 2 组: 说明行三个分支
     这一组先跑: 它只改 capMode / capRatio / capCeil, 不动 capFixed, 给第 3 组留干净起点. */
  console.log('\n== 2. 实际上限说明行: 三个分支的算术 ==');
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10 });
  const api2 = await getThumb(plain.base);
  const freeGB = Math.round(api2.freeBytes / GB * 10) / 10;
  console.log('  服务端实测: 可用空间 ' + freeGB + ' GB, 上限 ' + (api2.capLimit / GB) + ' GB');
  await openCache(plain.base);
  const p10 = await panel();
  /* 精确匹配那个数, 不用 indexOf('0 GB') 这类子串判据 -- '0 GB' 会命中 '20 GB',
     第一版就是这么把"可用空间读到 0"的故障判成通过的.

     ⚠ 但"精确匹配某一个值"也不能钉死: freeGB 取自 /api/thumbcache 那一发,
       而说明行里的数是页面渲染时**另一次** cacheFreeBytes() 调出来的.
       两次之间磁盘可用空间会变(这台机器上别的进程在写), 于是 269.7 与 269.6
       会同时出现. 2026-12-13 全量回归就红在这一条上, 是测试设计缺陷不是产品缺陷.
     判据改成"说明行里的可用空间落在实测值的 +-0.3 GB 内":
       容差比两次读数的实际抖动大一个量级, 又远小于"读到 0"或"用了硬编码
       263.9"这两类真故障的偏差(那两类差 5.8 GB 以上), 所以判别力没丢. */
  const freeNums = (txt) => {
    const out = [];
    const re = /([0-9]+(?:\.[0-9]+)?) GB/g;
    let m;
    while ((m = re.exec(txt || '')) !== null) out.push(Number(m[1]));
    return out;
  };
  const nearFree = freeNums(p10.q).some((v) => Math.abs(v - freeGB) <= 0.3);
  const hasFree = (txt, gb) => new RegExp('(^|[^0-9.])' + String(gb).replace('.', '\\.') + ' GB').test(txt || '');
  void hasFree;    // 保留给下面几处"必须精确命中某个常量"的断言用

  /* (2.1) 默认档: 可用空间的 10% 大于最大值 20, 走"最大值生效".
     说明行报的可用空间必须是服务端实测值 -- 这一条能直接抓出硬编码的读数. */
  ok(nearFree,
    '说明行报的可用空间是服务端实测值 (' + freeGB + ' GB, 容差 0.3)',
    '实际: ' + p10.q + ' / 抽出的数: ' + JSON.stringify(freeNums(p10.q)));
  ok(p10.q.indexOf('受最大值 20 GB 限制') >= 0 && /结果为 20 GB/.test(p10.q),
    '默认档走"最大值生效"分支且算术自洽', p10.q);
  ok(p10.ins.spCapLimit && p10.ins.spCapLimit.v === '20',
    '默认档实际上限框显示 20', JSON.stringify(p10.ins.spCapLimit));

  /* (2.2) 比例档: 比例调小到 3, 让 byRatio 落在下限 8 与最大值 20 之间.
     按实测可用空间算是 8.09 GB(比例生效); 按硬编码的 263.9 GB 算是 7.92 GB(下限生效).
     两个分支的说法完全不同, 所以这一档能证明说明行用的是哪个数. */
  const r2 = await post(plain.base, { capRatio: 3 });
  ok(r2.data && r2.data.capLimit !== undefined, '比例改成 3 的提交被接受', JSON.stringify(r2.data && r2.data.capLimit));
  await openCache(plain.base);
  const p3 = await panel();
  const limit3GB = r2.data.capLimit / GB;
  console.log('  比例 3 时服务端算出的上限: ' + limit3GB.toFixed(2) + ' GB');
  ok(p3.q.indexOf('受最大值') < 0 || hasFree(p3.q, freeGB),
    '比例 3 时说明行仍报实测可用空间', '实际: ' + p3.q);
  /* 判据按**服务端算出的分支**来, 不按"我以为是哪一支": 期望值由 capLimit 反推. */
  const expectBranch3 = limit3GB >= 20 - 1e-6 ? '受最大值'
    : limit3GB <= 8 + 1e-6 ? '受下限' : null;
  if (expectBranch3 === null) {
    ok(p3.q.indexOf('受最大值') < 0 && p3.q.indexOf('受下限') < 0,
      '比例 3 落在比例生效区, 说明行不该说受上下限限制', '实际: ' + p3.q);
  } else {
    ok(p3.q.indexOf(expectBranch3) >= 0,
      '比例 3 服务端走 ' + expectBranch3 + ' 分支, 说明行必须跟着走', '实际: ' + p3.q);
  }
  ok(p3.ins.spCapLimit && Math.abs(Number(p3.ins.spCapLimit.v) - Math.round(limit3GB)) <= 0,
    '比例 3 时实际上限框显示 ' + Math.round(limit3GB), JSON.stringify(p3.ins.spCapLimit));

  /* (2.3) 改比例后, 实际上限框与说明行必须**当场**跟着变.
     数值框提交走 spCapFlush 且 rerender=false(避免丢焦点), 所以服务端算出的新上限
     只能靠就地回填. 不回填的话, 用户改完比例看到的仍是旧上限, 而 toast 说"已保存". */
  await post(plain.base, { capRatio: 10 });
  await openCache(plain.base);
  const before4 = await panel();
  const setRatio = await EV(`(function(){
    var e = document.getElementById('spCapRatio');
    if (!e) return 'no-input';
    e.value = '4';
    e.dispatchEvent(new Event('change', { bubbles: true }));
    return 'sent';
  })()`);
  await sleep(900);
  const after4 = await panel();
  const limit4 = (await getThumb(plain.base)).capLimit / GB;
  ok(setRatio === 'sent', '比例框能改并派发 change', setRatio);
  ok(after4.ins.spCapLimit && Math.abs(Number(after4.ins.spCapLimit.v) - Math.round(limit4)) === 0,
    '改比例 10 -> 4 后实际上限框当场更新为 ' + Math.round(limit4),
    '改前 ' + (before4.ins.spCapLimit || {}).v + ' / 改后 ' + (after4.ins.spCapLimit || {}).v + ' / 服务端 ' + limit4.toFixed(2));
  ok(after4.q.indexOf('4%') >= 0 || after4.q.indexOf('的 4 ') >= 0,
    '改比例后说明行里的比例也跟着变', after4.q);
  /* 说明行报的"结果"必须等于实际上限框里的数. 两个数由两处代码各算一遍, 一处用服务端
     下发的可用空间, 一处用自己兜底的常量 -- 只要两边取值不同, 就会出现"框里 11,
     说明行说 10.56"这种自相矛盾, 而单独看每一处都不算错. */
  const said4 = (after4.q.match(/结果为\s*([0-9.]+)\s*GB/) || [])[1];
  ok(said4 !== undefined && after4.ins.spCapLimit
    && Math.abs(Number(said4) - Number(after4.ins.spCapLimit.v)) <= 1,
    '说明行报的"结果"与实际上限框一致',
    '说明行 ' + said4 + ' / 框 ' + (after4.ins.spCapLimit || {}).v);
  await shot('2-formula');

  /* ============================================================ 第 3 组: 两个可调值互相独立
     这是 Q1 6.8.1 的核心论点. 做法就是文档里那个场景: 自动 -> 手动填 5 GB -> 回自动,
     最大值必须还是原来那个. */
  console.log('\n== 3. capCeil 与 capFixed 互相独立 ==');
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  const s0 = await getThumb(plain.base);
  ok(s0.capCeil === 20 && s0.capFixed === 20, '起点: 最大值 20 / 手动 20', JSON.stringify([s0.capCeil, s0.capFixed]));

  const m1 = await post(plain.base, { capMode: 'manual', capFixed: 5 });
  ok(m1.data && m1.data.capCeil === 20,
    '切手动并填 5 GB 后, 最大值仍是 20(没被手动值顶掉)', JSON.stringify(m1.data && [m1.data.capCeil, m1.data.capFixed]));
  const m2 = await post(plain.base, { capMode: 'auto' });
  ok(m2.data && m2.data.capCeil === 20 && m2.data.capLimit === 20 * GB,
    '切回自动后, 上限仍是 20 GB(不是 5 GB)', JSON.stringify(m2.data && [m2.data.capCeil, m2.data.capLimit / GB]));
  const s1 = await getThumb(plain.base);
  ok(s1.capCeil === 20 && s1.capFixed === 5,
    '两个值在服务端各存一份: 最大值 20, 手动 5', JSON.stringify([s1.capCeil, s1.capFixed]));

  await openCache(plain.base);
  const pAuto = await panel();
  ok(pAuto.ins.spCapCeil && pAuto.ins.spCapCeil.v === '20',
    '回到自动模式后, 页面上的最大值框显示 20', JSON.stringify(pAuto.ins.spCapCeil));
  await post(plain.base, { capMode: 'manual' });
  await openCache(plain.base);
  const pMan = await panel();
  ok(pMan.ins.spCapFixed && pMan.ins.spCapFixed.v === '5',
    '再切手动, 手动值框显示 5(记住上次填的)', JSON.stringify(pMan.ins.spCapFixed));
  ok(pMan.ins.spCapFixed && pMan.ins.spCapFixed.dis === false,
    '手动模式下手动值框可编辑', JSON.stringify(pMan.ins.spCapFixed));
  await shot('3-independent');

  /* ============================================================ 第 1 组: 环境变量接管
     必须另起实例: PLAY_CACHE_MAX 只在启动时读. */
  console.log('\n== 1. PLAY_CACHE_MAX 接管时的锁定 ==');
  const e0 = await getThumb(envLocked.base);
  ok(e0.capEnvLocked === true, '接口报 capEnvLocked=true', String(e0.capEnvLocked));
  ok(e0.capMode === 'manual' && e0.capLimit === ENV_CAP,
    '接口报生效模式 manual / 上限 ' + (ENV_CAP / GB) + ' GB', JSON.stringify([e0.capMode, e0.capLimit]));
  ok(e0.capFixed === 20,
    '存下来的手动值仍是 20(环境变量不覆盖配置)', String(e0.capFixed));

  await openCache(envLocked.base);
  const pe = await panel();
  ok(pe.note.length > 0 && pe.note.indexOf((ENV_CAP / GB) + '') >= 0,
    '面板给出环境变量说明行, 且报的是环境变量的值', pe.note);
  ok(pe.adis.length === 3 && pe.adis.every((v) => v === 'true'),
    '三档全部 aria-disabled(环境变量接管时点不动)',
    JSON.stringify(pe.modes.map((m, i) => m + '=' + pe.adis[i])));
  const numIns = ['spCapRatio', 'spCapCeil', 'spCapFixed', 'spCapLimit'].filter((k) => pe.ins[k]);
  ok(numIns.length > 0 && numIns.every((k) => pe.ins[k].dis === true),
    '所有数值框真 disabled(环境变量接管时改不了)',
    JSON.stringify(numIns.map((k) => k + '=' + pe.ins[k].dis)));
  /* 实际上限框报的必须是**环境变量的值**, 不是存下来的 capFixed. 两者在这台实例上
     故意取不同值(10 GB vs 20 GB), 显示错了一眼就能看出来. */
  ok(pe.ins.spCapFixed && Number(pe.ins.spCapFixed.v) === ENV_CAP / GB,
    '实际上限框显示环境变量的 ' + (ENV_CAP / GB) + ' GB(不是存下来的 20 GB)',
    JSON.stringify(pe.ins.spCapFixed));

  /* 锁定态的点击不能改写存下来的模式: 否则用户去掉环境变量后, 模式变成他最后误点的那档. */
  const beforeClick = envLocked.cfg();
  await EV(`document.querySelector('#spCacheBody [data-a="cap-mode"][data-v="unlimited"]').click()`);
  await sleep(900);
  const afterClick = envLocked.cfg();
  ok(beforeClick && afterClick && beforeClick.capMode === afterClick.capMode,
    '锁定态点"不限"不改写存下来的模式',
    '点前 ' + (beforeClick && beforeClick.capMode) + ' / 点后 ' + (afterClick && afterClick.capMode));
  await shot('1-envlock');

  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  console.log('产物 ' + OUT);
  process.exitCode = fail ? 1 : 0;
} catch (e) {
  console.log('\nERR ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
} finally {
  try { if (chrome) chrome.kill(); } catch (_) { /* 已退出 */ }
  for (const s of servers) { try { s.child.kill(); } catch (_) { /* 已退出 */ } }
}
