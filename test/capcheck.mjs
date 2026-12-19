/* 视频缓存上限的浏览器与接口回归 (2026-12-13 起, 2026-12-17 随 T-20261217-03 扩展).

   覆盖:
     1) 新建默认 unlimited / 最大值 0 / 比例 10 / 手动 20, 服务端归一化与旧存盘不迁移;
     2) 三个可编辑数值框的原生属性, 空串 / 字母 / 小数 / 范围拒绝, 非法恢复不提交;
     3) 最大值与手动值的独立 [GB|TB] 视图, 换算取整, localStorage 记忆与异常回退,
        切换只改视图不写配置;
     4) 自动只读实际上限的 GB 取整 / TB 两位小数 / 读不到时的文本态不限;
     5) 公式五分支措辞, TB 舍入结论, 精确字节告警与 acc-warn 互斥;
     6) GET / POST 的 capFreeMissing / capFreeGB, statfs 缺失真实实例, PLAY_CACHE_MAX 锁定;
     7) 1280 / 560 / 420 宽度下数值框与单位分段不溢出.

   为什么必须实测而不能读码: 断言对着渲染后的 DOM 与服务端返回值, 不查源码字符串.

   ⚠ 起四个临时实例: plain / envLocked (PLAY_CACHE_MAX) / missing (不预建 .thumbcache)
     / legacy (启动前写好旧 auto/100/20/20 配置). 环境变量只在启动时读, 旧配置也必须在
     首次读取前落盘, 所以各自独立进程.
   ⚠ 全程临时数据目录(LANSHELF_DATA / LANSHELF_CACHE), 不碰用户的 thumbs.json.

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
const MISSING_PORT = Number(process.env.CAP_MISSING_PORT || 8913);
const LEGACY_PORT = Number(process.env.CAP_LEGACY_PORT || 8914);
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
function mkServer(port, tag, extraEnv, opt) {
  const o = opt || {};
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cap-' + tag + '-'));
  const dataDir = path.join(tmp, 'data');
  const cacheDir = path.join(tmp, 'cache');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });
  /* .thumbcache 必须**先建出来**: cacheDir() 返回的是缓存根下的 .thumbcache 子目录,
     而 cacheFreeBytes() 对不存在的路径 statfsSync 会抛 -> 返回 null. free 为 null 时
     effectiveCapLimit 走"退回最大值"那一支, 于是比例分支根本测不到, 而界面上的
     说明行还在按自己的算法报数 -- 两边对不上, 但原因是夹具没准备好, 不是产品缺陷.
     第一版就是这么跑的, 报出来的"比例 3 服务端算出 20 GB"是假红. */
  if (o.thumb !== false) fs.mkdirSync(path.join(cacheDir, '.thumbcache'), { recursive: true });
  /* 旧存盘配置先写盘再启动, 用于验证默认值变化不迁移已有 auto / 20 等取值. */
  if (o.seed) fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify(o.seed, null, 2), 'utf8');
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
  const missing = mkServer(MISSING_PORT, 'missing', null, { thumb: false });
  const legacy = mkServer(LEGACY_PORT, 'legacy', null,
    { seed: { capMode: 'auto', capCeil: 100, capRatio: 20, capFixed: 20 } });
  servers.push(plain, envLocked, missing, legacy);

  for (const s of servers) {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) {
      await sleep(250);
      try { up = (await fetch(s.base, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { /* 还没起来 */ }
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
    ids.forEach(function(k){
      var e=document.getElementById(k);
      if(e){
        var unitEl=e.parentElement ? e.parentElement.querySelector('.capunit') : null;
        var r=e.getBoundingClientRect();
        ins[k]={v:e.value, type:e.type, dis:e.disabled===true, val:e.getAttribute('value'),
          min:e.getAttribute('min'), max:e.getAttribute('max'), step:e.getAttribute('step'),
          unit:unitEl ? unitEl.textContent : '', hasUnit:!!unitEl, w:r.width, h:r.height};
      }
    });
    var segs = {};
    ['cap-ceil-unit','cap-fixed-unit'].forEach(function(a){
      var bs=[].slice.call(document.querySelectorAll('#spCacheBody [data-a="'+a+'"]'));
      var r=bs.length ? bs[0].parentElement.getBoundingClientRect() : null;
      segs[a]={count:bs.length,
        pressed:bs.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.dataset.v;}),
        adis:bs.map(function(b){return b.getAttribute('aria-disabled');}),
        w:r ? r.width : 0, h:r ? r.height : 0};
    });
    var q = document.getElementById('spCapLimitQ');
    var note = document.querySelector('#spCacheBody .capsec .sp-note');
    var warn = document.getElementById('spCapWarn');
    var acc = document.querySelector('#spCacheBody .acc[data-acc="cap"]');
    var sec = document.querySelector('#spCacheBody .capsec');
    return JSON.stringify({
      mode: btns.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.dataset.v;}),
      modes: btns.map(function(b){return b.dataset.v;}),
      adis: btns.map(function(b){return b.getAttribute('aria-disabled');}),
      ins: ins,
      segs: segs,
      q: q ? q.textContent : '',
      note: note ? note.textContent : '',
      warn: warn ? warn.textContent : '',
      warnCount: document.querySelectorAll('#spCacheBody #spCapWarn').length,
      accWarn: !!(acc && /acc-warn/.test(acc.className)),
      secW: sec ? sec.clientWidth : 0,
      secScrollW: sec ? sec.scrollWidth : 0,
    });
  })()`));

  const waitFor = async (fn, ms) => {
    const end = Date.now() + (ms || 4000);
    while (Date.now() < end) {
      try { if (await fn()) return true; } catch (_) { /* 下一轮 */ }
      await sleep(100);
    }
    return false;
  };
  const setField = async (id, val) => JSON.parse(await EV(`(function(){
    var e=document.getElementById(${JSON.stringify(id)});
    if(!e) return JSON.stringify({missing:true});
    e.value=${JSON.stringify(val)};
    e.dispatchEvent(new Event('change',{bubbles:true}));
    var t=document.getElementById('toast');
    return JSON.stringify({value:e.value, toast:t ? t.textContent : ''});
  })()`));
  const clickCap = async (act, val) => EV(`(function(){
    var b=document.querySelector('#spCacheBody [data-a="${act}"][data-v="${val}"]');
    if(!b) return false;
    b.click();
    return true;
  })()`);
  const cfgText = (s) => {
    try { return fs.readFileSync(path.join(s.dataDir, 'thumbs.json'), 'utf8'); } catch (_) { return ''; }
  };
  const cfgMtime = (s) => {
    try { return fs.statSync(path.join(s.dataDir, 'thumbs.json')).mtimeMs; } catch (_) { return 0; }
  };
  const capFields = ['capMode', 'capCeil', 'capRatio', 'capFixed', 'capLimit',
    'capFreeGB', 'capFreeMissing', 'capEnvLocked', 'playBytes'];
  const snapCap = async () => {
    const raw = await EV(`(function(){
      var p={}; ${JSON.stringify(capFields)}.forEach(function(k){p[k]=SP.thumb[k];});
      return JSON.stringify(p);
    })()`);
    return JSON.parse(raw);
  };
  const restoreCap = async (orig) => {
    await EV(`(function(p){
      ${JSON.stringify(capFields)}.forEach(function(k){SP.thumb[k]=p[k];});
      spRenderCache();
    })(${JSON.stringify(orig)})`);
  };
  const expectBad = async (id, val, restored, msg, field) => {
    const before = await getThumb(plain.base);
    const stamp = cfgMtime(plain);
    const r = await setField(id, val);
    await sleep(180);
    const after = await getThumb(plain.base);
    const good = !r.missing && r.value === String(restored) && r.toast === msg
      && after[field] === before[field] && cfgMtime(plain) === stamp;
    ok(good, id + ' 拒绝 ' + JSON.stringify(val) + ', 恢复 ' + restored, JSON.stringify(r)
      + ' field ' + before[field] + ' -> ' + after[field] + ' stamp ' + stamp + ' -> ' + cfgMtime(plain));
  };
  const expectSave = async (id, val, field, expected, shown, base) => {
    const s = base || plain;
    const r = await setField(id, val);
    const saved = await waitFor(async () => (await getThumb(s.base))[field] === expected, 5000);
    await sleep(350);
    ok(saved && (shown === undefined || r.value === String(shown)),
      id + ' 接受 ' + JSON.stringify(val) + ', ' + field + ' = ' + expected + (shown === undefined ? '' : ', 显示 ' + shown),
      JSON.stringify(r) + ' saved=' + saved + ' actual=' + JSON.stringify((await getThumb(s.base))[field]));
    return saved;
  };

  /* ============================================================ 第 0 组: 默认值, 归一化, 接口字段 */
  console.log('\n== 0. 默认值, 归一化, 接口字段 ==');
  const d0 = await getThumb(plain.base);
  ok(d0.capMode === 'unlimited' && d0.capLimit === null && d0.capCeil === 0
    && d0.capRatio === 10 && d0.capFixed === 20
    && d0.capFreeMissing === false && typeof d0.capFreeGB === 'number',
    '新建配置默认 unlimited / 最大值 0 / 比例 10 / 手动 20, 可读空间时 capFreeMissing=false',
    JSON.stringify({ mode: d0.capMode, limit: d0.capLimit, ceil: d0.capCeil, ratio: d0.capRatio, fixed: d0.capFixed, miss: d0.capFreeMissing, freeGB: d0.capFreeGB }));

  let nr = await post(plain.base, { capMode: 'manual', capFixed: 0 });
  ok(nr.status === 200 && nr.data && nr.data.capFixed === 1 && nr.data.capMode === 'manual'
    && nr.data.capLimit === GB && nr.data.capFreeMissing === false && typeof nr.data.capFreeGB === 'number',
    '手动值 0 经服务端归一化为 1 GB, 不回落 20 GB; POST 回传 capFreeMissing / capFreeGB',
    JSON.stringify(nr.data));
  ok(plain.cfg() && plain.cfg().capFixed === 1, '归一化后的 capFixed=1 已落盘', JSON.stringify(plain.cfg() && plain.cfg().capFixed));

  nr = await post(plain.base, { capMode: 'auto', capCeil: -5, capRatio: 200, capFixed: 1048577 });
  ok(nr.status === 200 && nr.data && nr.data.capCeil === 0 && nr.data.capRatio === 99
    && nr.data.capFixed === 1048576 && nr.data.capMode === 'auto'
    && typeof nr.data.capLimit === 'number' && nr.data.capFreeMissing === false,
    '服务端夹取: 最大值 -5 -> 0, 比例 200 -> 99, 手动值 1048577 -> 1048576, 最大值 0 不截断',
    JSON.stringify(nr.data));
  nr = await post(plain.base, { capCeil: 2000000 });
  ok(nr.status === 200 && nr.data && nr.data.capCeil === 1048576 && nr.data.capRatio === 99
    && nr.data.capFixed === 1048576,
    '最大值上界夹取为 1048576 GB', JSON.stringify(nr.data));

  nr = await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  const savedAuto = plain.cfg();
  ok(nr.status === 200 && nr.data && nr.data.capLimit === 20 * GB && nr.data.capFreeMissing === false
    && typeof nr.data.capFreeGB === 'number',
    '已显式保存的 auto / 20 / 10 / 20 保持原值, 回包带上限与读数', JSON.stringify(nr.data));
  ok(savedAuto && savedAuto.capMode === 'auto' && savedAuto.capCeil === 20
    && savedAuto.capRatio === 10 && savedAuto.capFixed === 20,
    '显式保存的旧口径数值未被默认值迁移', JSON.stringify(savedAuto));

  const lg = await getThumb(legacy.base);
  const lgCfg = legacy.cfg();
  ok(lg.capMode === 'auto' && lg.capCeil === 100 && lg.capRatio === 20 && lg.capFixed === 20
    && typeof lg.capLimit === 'number' && lg.capLimit > 0,
    '启动前已存盘的 auto / 100 / 20 / 20 原样生效', JSON.stringify({ mode: lg.capMode, ceil: lg.capCeil, ratio: lg.capRatio, fixed: lg.capFixed, limit: lg.capLimit / GB }));
  ok(lgCfg && lgCfg.capMode === 'auto' && lgCfg.capCeil === 100
    && lgCfg.capRatio === 20 && lgCfg.capFixed === 20,
    '读取旧存盘配置不写回迁移', JSON.stringify(lgCfg));

  const m0 = await getThumb(missing.base);
  ok(m0.capMode === 'unlimited' && m0.capLimit === null && m0.capFreeGB === null
    && m0.capFreeMissing === false,
    '新建实例默认不限; 读不到可用空间且非自动模式时 capFreeMissing=false', JSON.stringify({ mode: m0.capMode, limit: m0.capLimit, freeGB: m0.capFreeGB, miss: m0.capFreeMissing }));
  await openCache(missing.base);
  const pDefault = await panel();
  ok(pDefault.mode.length === 1 && pDefault.mode[0] === 'unlimited'
    && !pDefault.ins.spCapRatio && !pDefault.ins.spCapCeil
    && !pDefault.ins.spCapFixed && !pDefault.ins.spCapLimit
    && pDefault.accWarn === false && pDefault.warnCount === 0,
    '新建配置首屏: 模式选中不限, 不画数值框, 不误挂告警', JSON.stringify({ mode: pDefault.mode, ins: Object.keys(pDefault.ins), accWarn: pDefault.accWarn, warnCount: pDefault.warnCount }));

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
  ok(p10.q.indexOf('受最大值 20 GB 限制') >= 0 && /实际上限为 20 GB/.test(p10.q),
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
  const said4 = (after4.q.match(/实际上限为\s*([0-9.]+)\s*GB/) || [])[1];
  ok(said4 !== undefined && after4.ins.spCapLimit
    && Math.abs(Number(said4) - Number(after4.ins.spCapLimit.v)) <= 1,
    '说明行报的"实际上限"与实际上限框一致',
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

  /* ============================================================ 第 4 组: 数值边界, 单位切换, 精度保护 */
  console.log('\n== 4. 数值框: 原生约束, 拒绝规则, GB/TB 切换与换算 ==');
  await EV(`localStorage.removeItem('fb-cap-ceil-unit'); localStorage.removeItem('fb-cap-fixed-unit');`);
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openCache(plain.base);
  let pv = await panel();
  let iR = pv.ins.spCapRatio || {};
  let iC = pv.ins.spCapCeil || {};
  let iL = pv.ins.spCapLimit || {};
  ok(pv.mode.length === 1 && pv.mode[0] === 'auto'
    && iR.type === 'number' && iR.min === '1' && iR.max === '99' && iR.step === '1' && iR.dis === false
    && iC.type === 'number' && iC.min === '0' && iC.max === '1048576' && iC.step === '1' && iC.dis === false
    && iL.type === 'number' && iL.v === '20' && iL.unit === 'GB' && iL.dis === true
    && pv.segs['cap-ceil-unit'].count === 2 && pv.segs['cap-ceil-unit'].pressed[0] === 'gb'
    && pv.segs['cap-fixed-unit'].count === 0,
    '自动模式初始: 比例 1~99, 最大值 0~1048576 GB, 只读极限 GB, 最大值有独立 GB/TB, 手动单位不出现',
    JSON.stringify({ R: iR, C: iC, L: iL, segs: pv.segs }));
  ok(iR.w === 79 && iR.h === 32 && iC.w === 79 && iC.h === 32 && iL.w === 79 && iL.h === 32
    && pv.segs['cap-ceil-unit'].w === 79,
    '自动模式三个数值框均为 79x32, 单位分段 79 宽',
    JSON.stringify({ r: [iR.w, iR.h], c: [iC.w, iC.h], l: [iL.w, iL.h], seg: [pv.segs['cap-ceil-unit'].w, pv.segs['cap-ceil-unit'].h] }));

  const msgRatio = '请填 1~99 的整数(%), 已恢复原值';
  for (const bad of ['', 'A', '12.7', '0', '100']) {
    await expectBad('spCapRatio', bad, 10, msgRatio, 'capRatio');
  }
  await expectSave('spCapRatio', '99', 'capRatio', 99, '99');
  await expectSave('spCapRatio', '1', 'capRatio', 1, '1');
  await expectSave('spCapRatio', '10', 'capRatio', 10, '10');

  const msgCeilGB = '请填 0~1048576 的整数(GB), 已恢复原值';
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openCache(plain.base);
  for (const bad of ['', 'A', '-1', '12.5', '1048577']) {
    await expectBad('spCapCeil', bad, 20, msgCeilGB, 'capCeil');
  }
  await expectSave('spCapCeil', '0', 'capCeil', 0, '0');
  const pZero = await panel();
  ok(pZero.ins.spCapCeil && pZero.ins.spCapCeil.v === '0'
    && pZero.q.indexOf('未设最大值限制') >= 0 && pZero.q.indexOf('受最大值') < 0
    && pZero.accWarn === false,
    '最大值保存 0 后显示 0, 公式进入未设最大值限制分支', JSON.stringify({ v: pZero.ins.spCapCeil, q: pZero.q, accWarn: pZero.accWarn }));
  await expectSave('spCapCeil', '1048576', 'capCeil', 1048576, '1048576');
  await expectSave('spCapCeil', '20', 'capCeil', 20, '20');
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openCache(plain.base);

  /* GB/TB 切换只改视图; 用非整 TB 的 64 GB 与显示 0.063 TB 验证切回不被舍入值覆盖. */
  await expectSave('spCapCeil', '64', 'capCeil', 64, '64');
  const cfgBeforeUnit = cfgText(plain);
  const mtBeforeUnit = cfgMtime(plain);
  let clicked = await clickCap('cap-ceil-unit', 'tb');
  await sleep(350);
  let pTb = await panel();
  ok(clicked && pTb.ins.spCapCeil && pTb.ins.spCapCeil.v === '0.063'
    && pTb.ins.spCapCeil.min === '0' && pTb.ins.spCapCeil.max === '1024' && pTb.ins.spCapCeil.step === 'any'
    && pTb.segs['cap-ceil-unit'].pressed[0] === 'tb'
    && (await EV(`localStorage.getItem('fb-cap-ceil-unit')`)) === 'tb'
    && cfgText(plain) === cfgBeforeUnit && cfgMtime(plain) === mtBeforeUnit,
    '最大值切 TB: 64 GB 显示 0.063, 属性 0~1024 step any, 只记偏好不写配置',
    JSON.stringify({ inp: pTb.ins.spCapCeil, seg: pTb.segs['cap-ceil-unit'], sameCfg: cfgText(plain) === cfgBeforeUnit, mt: [mtBeforeUnit, cfgMtime(plain)] }));
  ok(await EV(`localStorage.getItem('fb-cap-fixed-unit') === null`),
    '切最大值单位不写手动值单位键', 'fixed=' + await EV(`localStorage.getItem('fb-cap-fixed-unit')`));
  clicked = await clickCap('cap-ceil-unit', 'gb');
  await sleep(350);
  let pGb = await panel();
  ok(clicked && pGb.ins.spCapCeil && pGb.ins.spCapCeil.v === '64'
    && pGb.ins.spCapCeil.min === '0' && pGb.ins.spCapCeil.max === '1048576' && pGb.ins.spCapCeil.step === '1'
    && pGb.segs['cap-ceil-unit'].pressed[0] === 'gb'
    && (await EV(`localStorage.getItem('fb-cap-ceil-unit')`)) === 'gb'
    && cfgText(plain) === cfgBeforeUnit && cfgMtime(plain) === mtBeforeUnit,
    '最大值切回 GB: 64 GB 仍显示 64 且未写回 0.063 的舍入值', JSON.stringify({ inp: pGb.ins.spCapCeil, mt: [mtBeforeUnit, cfgMtime(plain)] }));
  ok((await getThumb(plain.base)).capCeil === 64, '往返切换后服务端 capCeil 仍为 64 GB', String((await getThumb(plain.base)).capCeil));

  await clickCap('cap-ceil-unit', 'tb');
  await sleep(200);
  await expectSave('spCapCeil', '0.123456', 'capCeil', 126, '0.123');
  const msgCeilTB = '请填 0~1024 的数字(TB), 已恢复原值';
  for (const bad of ['', 'A', '-0.001', '1024.1']) {
    await expectBad('spCapCeil', bad, '0.123', msgCeilTB, 'capCeil');
  }
  await expectSave('spCapCeil', '0', 'capCeil', 0, '0');
  await clickCap('cap-ceil-unit', 'gb');
  await sleep(250);
  pGb = await panel();
  ok(pGb.ins.spCapCeil && pGb.ins.spCapCeil.v === '0', 'TB 档保存 0 后切回 GB 显示 0', JSON.stringify(pGb.ins.spCapCeil));
  await expectSave('spCapCeil', '64', 'capCeil', 64, '64');
  await clickCap('cap-ceil-unit', 'tb');
  await sleep(250);

  /* 手动模式: 独立单位键, 0 非法, 范围 1~1048576 GB 与 TB 任意位小数换算. */
  await post(plain.base, { capMode: 'manual', capFixed: 20 });
  await openCache(plain.base);
  let pM = await panel();
  let iF = pM.ins.spCapFixed || {};
  ok(pM.mode[0] === 'manual' && pM.ins.spCapFixed && pM.ins.spCapFixed.v === '20'
    && pM.ins.spCapFixed.unit === '' && pM.segs['cap-fixed-unit'].pressed[0] === 'gb'
    && pM.segs['cap-fixed-unit'].count === 2 && pM.segs['cap-ceil-unit'].count === 0
    && (await EV(`localStorage.getItem('fb-cap-ceil-unit')`)) === 'tb'
    && iF.w === 79 && iF.h === 32 && pM.segs['cap-fixed-unit'].w === 79,
    '手动模式只画可编辑实际上限与自己的单位分段: 未设置时默认 GB, 不受最大值 TB 偏好影响',
    JSON.stringify({ mode: pM.mode, F: iF, segs: pM.segs, ceilPref: await EV(`localStorage.getItem('fb-cap-ceil-unit')`) }));
  ok(iF.type === 'number' && iF.min === '1' && iF.max === '1048576' && iF.step === '1' && iF.dis === false,
    '手动值 GB 属性为 1~1048576 step 1 且可编辑', JSON.stringify(iF));

  const msgFixedGB = '请填 1~1048576 的整数(GB), 已恢复原值';
  for (const bad of ['', 'A', '0', '-1', '12.5', '1048577']) {
    await expectBad('spCapFixed', bad, 20, msgFixedGB, 'capFixed');
  }
  await expectSave('spCapFixed', '1', 'capFixed', 1, '1');
  await expectSave('spCapFixed', '1048576', 'capFixed', 1048576, '1048576');
  await expectSave('spCapFixed', '20', 'capFixed', 20, '20');
  const cfgBeforeFixedUnit = cfgText(plain);
  const mtBeforeFixedUnit = cfgMtime(plain);
  clicked = await clickCap('cap-fixed-unit', 'tb');
  await sleep(350);
  pM = await panel();
  iF = pM.ins.spCapFixed || {};
  ok(clicked && iF.v === '0.02' && iF.min === '0.0009765625' && iF.max === '1024' && iF.step === 'any'
    && pM.segs['cap-fixed-unit'].pressed[0] === 'tb'
    && (await EV(`localStorage.getItem('fb-cap-fixed-unit')`)) === 'tb'
    && (await EV(`localStorage.getItem('fb-cap-ceil-unit')`)) === 'tb'
    && cfgText(plain) === cfgBeforeFixedUnit && cfgMtime(plain) === mtBeforeFixedUnit,
    '手动值切 TB: 20 GB 显示 0.02, 两行偏好键独立保存, 不写配置',
    JSON.stringify({ F: iF, seg: pM.segs['cap-fixed-unit'], keys: [await EV(`localStorage.getItem('fb-cap-ceil-unit')`), await EV(`localStorage.getItem('fb-cap-fixed-unit')`)], mt: [mtBeforeFixedUnit, cfgMtime(plain)] }));
  await expectSave('spCapFixed', '0.123456', 'capFixed', 126, '0.123');
  const cfgBeforeFixedRound = cfgText(plain);
  const mtBeforeFixedRound = cfgMtime(plain);
  await clickCap('cap-fixed-unit', 'gb');
  await sleep(300);
  pM = await panel();
  ok(pM.ins.spCapFixed && pM.ins.spCapFixed.v === '126' && pM.segs['cap-fixed-unit'].pressed[0] === 'gb'
    && (await EV(`localStorage.getItem('fb-cap-ceil-unit')`)) === 'tb'
    && cfgText(plain) === cfgBeforeFixedRound && cfgMtime(plain) === mtBeforeFixedRound,
    '手动值 126 GB 经 TB 显示 0.123 后切回仍为 126, 不改最大值偏好与配置',
    JSON.stringify({ F: pM.ins.spCapFixed, keys: [await EV(`localStorage.getItem('fb-cap-ceil-unit')`), await EV(`localStorage.getItem('fb-cap-fixed-unit')`)], mt: [mtBeforeFixedRound, cfgMtime(plain)] }));
  await clickCap('cap-fixed-unit', 'tb');
  await sleep(250);
  const msgFixedTB = '请填 0.001~1024 的数字(TB), 已恢复原值';
  for (const bad of ['', 'A', '0', '0.0001', '-0.001', '1024.1']) {
    await expectBad('spCapFixed', bad, '0.123', msgFixedTB, 'capFixed');
  }
  await expectSave('spCapFixed', '0.001', 'capFixed', 1, '0.001');
  await clickCap('cap-fixed-unit', 'gb');
  await sleep(250);
  pM = await panel();
  ok(pM.ins.spCapFixed && pM.ins.spCapFixed.v === '1', 'TB 档 0.001 保存为 1 GB, 切回 GB 显示 1', JSON.stringify(pM.ins.spCapFixed));
  await expectSave('spCapFixed', '20', 'capFixed', 20, '20');

  /* localStorage 异常值与不可用回退 GB; 切换不抛异常. */
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openCache(plain.base);
  await EV(`localStorage.setItem('fb-cap-ceil-unit','xx'); localStorage.setItem('fb-cap-fixed-unit','xx'); spRenderCache();`);
  await sleep(200);
  pGb = await panel();
  ok(pGb.ins.spCapCeil && pGb.ins.spCapCeil.v === '20' && pGb.ins.spCapCeil.hasUnit === false
    && pGb.segs['cap-ceil-unit'].pressed[0] === 'gb',
    '单位偏好为未知值时回退 GB', JSON.stringify({ C: pGb.ins.spCapCeil, seg: pGb.segs['cap-ceil-unit'] }));
  await EV(`localStorage.setItem('fb-cap-ceil-unit','tb'); localStorage.setItem('fb-cap-fixed-unit','tb'); spRenderCache();`);
  await sleep(150);
  const storageOut = JSON.parse(await EV(`(function(){
    var og=Storage.prototype.getItem, os=Storage.prototype.setItem;
    var out={};
    try {
      Storage.prototype.getItem=function(){ throw new Error('blocked'); };
      Storage.prototype.setItem=function(){ throw new Error('blocked'); };
      spRenderCache();
      var e=document.getElementById('spCapCeil');
      var bs=[].slice.call(document.querySelectorAll('#spCacheBody [data-a="cap-ceil-unit"]'));
      out.readValue=e ? e.value : null;
      out.readPressed=bs.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.dataset.v;})[0] || null;
      var tb=bs.filter(function(b){return b.dataset.v==='tb';})[0];
      try { if (tb) tb.click(); out.clickThrew=false; } catch (_) { out.clickThrew=true; }
      e=document.getElementById('spCapCeil');
      out.afterValue=e ? e.value : null;
      out.afterPressed=bs.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.dataset.v;})[0] || null;
    } finally {
      Storage.prototype.getItem=og; Storage.prototype.setItem=os;
      spRenderCache();
    }
    return JSON.stringify(out);
  })()`));
  ok(storageOut.readValue === '20' && storageOut.readPressed === 'gb'
    && storageOut.clickThrew === false && storageOut.afterValue === '0.02'
    && storageOut.afterPressed === 'tb',
    'localStorage 抛异常时渲染回退 GB, 点击切换仍就地生效且不抛异常',
    JSON.stringify(storageOut));
  await sleep(200);
  pTb = await panel();
  ok(pTb.ins.spCapCeil && pTb.ins.spCapCeil.v === '0.02', '存储异常解除后按原偏好显示 TB', JSON.stringify(pTb.ins.spCapCeil));
  await EV(`localStorage.removeItem('fb-cap-ceil-unit'); localStorage.removeItem('fb-cap-fixed-unit');`);
  await shot('4-units');

  /* ============================================================ 第 5 组: 公式五分支, TB 结论, 精确字节告警 */
  console.log('\n== 5. 说明行五分支, TB 舍入结论, 精确字节告警 ==');
  await openCache(plain.base);
  const origCap = await snapCap();
  const cfgBeforeSyn = cfgText(plain);
  const zeroPlay = { capEnvLocked: false, playBytes: 0 };
  const renderSyn = async (patch) => {
    await EV(`(function(p){ Object.assign(SP.thumb,p); spRenderCache(); })(${JSON.stringify(patch)})`);
    await sleep(80);
    return panel();
  };
  let ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 258.2,
    capRatio: 20, capCeil: 0, capFixed: 20, capLimit: Math.round(51.64 * GB) });
  let wantQ = '可用空间 258.2 GB 的 20% 为 51.64 GB; 未设最大值限制; 按四舍五入取整, 实际上限为 52 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '52' && ps.ins.spCapLimit.unit === 'GB'
    && ps.accWarn === false,
    '分支 1: 最大值 0, 比例生效且 GB 取整', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit, warn: ps.accWarn }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 20,
    capRatio: 20, capCeil: 0, capFixed: 20, capLimit: 8 * GB });
  wantQ = '可用空间 20 GB 的 20% 为 4 GB; 未设最大值限制; 受下限 8 GB 限制, 实际上限为 8 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '8' && ps.ins.spCapLimit.unit === 'GB',
    '分支 2: 最大值 0, 8 GB 下限生效, 不写取整说明', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 100,
    capRatio: 10, capCeil: 20, capFixed: 20, capLimit: 10 * GB });
  wantQ = '可用空间 100 GB 的 10% 为 10 GB; 实际上限为 10 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '10' && ps.ins.spCapLimit.unit === 'GB',
    '分支 3: 最大值存在但比例生效, 原始值恰为整数不写取整说明', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 264,
    capRatio: 10, capCeil: 20, capFixed: 20, capLimit: 20 * GB });
  wantQ = '可用空间 264 GB 的 10% 为 26.4 GB; 受最大值 20 GB 限制, 实际上限为 20 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '20' && ps.ins.spCapLimit.unit === 'GB',
    '分支 4: 受最大值限制, 不写取整说明', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 20,
    capRatio: 10, capCeil: 20, capFixed: 20, capLimit: 8 * GB });
  wantQ = '可用空间 20 GB 的 10% 为 2 GB; 受下限 8 GB 限制, 实际上限为 8 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '8' && ps.ins.spCapLimit.unit === 'GB',
    '分支 5: 有最大值但下限生效, 不写最大值限制', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 32768,
    capRatio: 99, capCeil: 0, capFixed: 20, capLimit: Math.round(32440.32 * GB) });
  wantQ = '可用空间 32768 GB 的 99% 为 32440.32 GB; 未设最大值限制; 按四舍五入保留两位小数, 实际上限为 31.68 TB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '31.68'
    && ps.ins.spCapLimit.unit === 'TB' && ps.ins.spCapLimit.w === 79,
    '比例生效且 >=1024 GB: 只读框显 31.68 TB, 结论句并入保留两位小数', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 301.2,
    capRatio: 10, capCeil: 0, capFixed: 20, capLimit: Math.round(30.12 * GB) });
  wantQ = '可用空间 301.2 GB 的 10% 为 30.12 GB; 未设最大值限制; 按四舍五入取整, 实际上限为 30 GB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '30' && ps.ins.spCapLimit.unit === 'GB',
    '30.12 GB 按 GB 档取整显 30, 说明行保留原始算式并注明取整', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ ...zeroPlay, capMode: 'auto', capFreeMissing: false, capFreeGB: 100000,
    capRatio: 99, capCeil: 2048, capFixed: 20, capLimit: 2048 * GB });
  wantQ = '可用空间 100000 GB 的 99% 为 99000 GB; 受最大值 2048 GB 限制, 实际上限为 2.00 TB.';
  ok(ps.q === wantQ && ps.ins.spCapLimit && ps.ins.spCapLimit.v === '2.00'
    && ps.ins.spCapLimit.unit === 'TB' && ps.q.indexOf('取整') < 0,
    '最大值生效且结果 >=1024 GB: 只读框与结论用 TB, 限制分支不写取整说明', JSON.stringify({ q: ps.q, limit: ps.ins.spCapLimit }));

  ps = await renderSyn({ capEnvLocked: false, capMode: 'auto', capFreeMissing: false, capFreeGB: 258.2,
    capRatio: 20, capCeil: 0, capFixed: 20, capLimit: Math.round(51.64 * GB), playBytes: Math.round(51.8 * GB) });
  ok(ps.ins.spCapLimit && ps.ins.spCapLimit.v === '52' && ps.accWarn === true && ps.warnCount === 1
    && /^当前视频缓存 51\.8 GB, 已超出上限 0\.2 GB\.$/.test(ps.warn),
    '显示 52 GB 但 51.8 GB 仍按精确 51.64 GB 字节判超限 (告警 0.2 GB)',
    JSON.stringify({ limit: ps.ins.spCapLimit, warn: ps.warn, accWarn: ps.accWarn }));

  ps = await renderSyn({ capEnvLocked: false, capMode: 'auto', capFreeMissing: true, capFreeGB: null,
    capRatio: 10, capCeil: 0, capFixed: 20, capLimit: null, playBytes: 999 * GB });
  ok(ps.mode[0] === 'auto' && ps.accWarn === true && ps.warnCount === 1
    && ps.warn === '读不到可用空间, 当前不设上限.'
    && ps.ins.spCapLimit && ps.ins.spCapLimit.type === 'text' && ps.ins.spCapLimit.v === '不限'
    && ps.ins.spCapLimit.dis === true && ps.ins.spCapLimit.hasUnit === false
    && ps.ins.spCapLimit.w === 79 && ps.ins.spCapLimit.h === 32
    && ps.ins.spCapRatio && ps.ins.spCapRatio.dis === false
    && ps.ins.spCapCeil && ps.ins.spCapCeil.dis === false
    && ps.q === '读不到可用空间, 当前不设上限.' && ps.warn.indexOf('超出上限') < 0,
    '自动模式读不到可用空间: 标题 acc-warn, 只读框文本态不限且无单位, 公式与正文各一条陈述, 不混超限告警',
    JSON.stringify({ mode: ps.mode, warn: ps.warn, warnCount: ps.warnCount, accWarn: ps.accWarn, limit: ps.ins.spCapLimit, q: ps.q }));

  ps = await renderSyn({ capEnvLocked: false, capMode: 'manual', capFreeMissing: true, capFreeGB: null,
    capRatio: 10, capCeil: 0, capFixed: 20, capLimit: 20 * GB, playBytes: 0 });
  ok(ps.mode[0] === 'manual' && ps.accWarn === false && ps.warnCount === 0
    && ps.ins.spCapFixed && ps.ins.spCapFixed.v === '20' && !ps.ins.spCapLimit && ps.q === '',
    '手动模式不依赖 statfs, capFreeMissing 不触发告警', JSON.stringify({ warn: ps.warn, accWarn: ps.accWarn, ins: Object.keys(ps.ins) }));

  ps = await renderSyn({ capEnvLocked: false, capMode: 'unlimited', capFreeMissing: true, capFreeGB: null,
    capRatio: 10, capCeil: 0, capFixed: 20, capLimit: null, playBytes: 999 * GB });
  ok(ps.mode[0] === 'unlimited' && ps.accWarn === false && ps.warnCount === 0
    && Object.keys(ps.ins).length === 0,
    '不限模式不因 capFreeMissing 告警', JSON.stringify({ warn: ps.warn, accWarn: ps.accWarn, ins: Object.keys(ps.ins) }));

  await restoreCap(origCap);
  await sleep(150);
  ok(cfgText(plain) === cfgBeforeSyn, '公式与告警的合成渲染不改写服务端配置', 'cfg changed=' + (cfgText(plain) !== cfgBeforeSyn));
  await shot('5-formula-branches');

  /* ============================================================ 第 6 组: statfs 读不到的真实实例 */
  console.log('\n== 6. statfs 读不到: 自动模式不限, 字段, 只读框与告警互斥 ==');
  let mr = await post(missing.base, { capMode: 'auto', capCeil: 0, capRatio: 20, capFixed: 20 });
  ok(mr.status === 200 && mr.data && mr.data.capModeEffective === 'auto'
    && mr.data.capCeil === 0 && mr.data.capRatio === 20
    && mr.data.capLimit === null && mr.data.capFreeMissing === true && mr.data.capFreeGB === null,
    'auto + statfs 失败: POST 返回 capLimit=null, capFreeMissing=true, capFreeGB=null',
    JSON.stringify(mr.data));
  let mg = await getThumb(missing.base);
  ok(mg.capMode === 'auto' && mg.capLimit === null && mg.capFreeMissing === true
    && mg.capFreeGB === null && mg.freeBytes === null,
    'GET 同样返回 auto / null / capFreeMissing=true / freeBytes=null',
    JSON.stringify({ mode: mg.capMode, limit: mg.capLimit, miss: mg.capFreeMissing, freeGB: mg.capFreeGB, freeBytes: mg.freeBytes }));
  await getThumb(missing.base); await getThumb(missing.base);
  await openCache(missing.base);
  const pMiss = await panel();
  ok(pMiss.mode[0] === 'auto' && pMiss.accWarn === true && pMiss.warnCount === 1
    && pMiss.warn === '读不到可用空间, 当前不设上限.' && pMiss.warn.indexOf('超出上限') < 0
    && pMiss.q === '读不到可用空间, 当前不设上限.'
    && pMiss.ins.spCapLimit && pMiss.ins.spCapLimit.type === 'text' && pMiss.ins.spCapLimit.v === '不限'
    && pMiss.ins.spCapLimit.dis === true && pMiss.ins.spCapLimit.hasUnit === false
    && pMiss.ins.spCapLimit.w === 79 && pMiss.ins.spCapLimit.h === 32
    && pMiss.ins.spCapRatio && pMiss.ins.spCapRatio.v === '20' && pMiss.ins.spCapRatio.dis === false
    && pMiss.ins.spCapCeil && pMiss.ins.spCapCeil.v === '0' && pMiss.ins.spCapCeil.dis === false
    && pMiss.segs['cap-ceil-unit'].pressed[0] === 'gb',
    '真实失败实例: 自动模式标题告警, 只读框文本态不限无单位, 说明与正文告警一致, 可编辑框仍在',
    JSON.stringify({ mode: pMiss.mode, warn: pMiss.warn, warnCount: pMiss.warnCount, accWarn: pMiss.accWarn, limit: pMiss.ins.spCapLimit, ratio: pMiss.ins.spCapRatio, ceil: pMiss.ins.spCapCeil, q: pMiss.q }));
  await shot('6-statfs-missing');

  mr = await post(missing.base, { capMode: 'manual', capFixed: 20 });
  ok(mr.status === 200 && mr.data && mr.data.capLimit === 20 * GB
    && mr.data.capFreeMissing === false && mr.data.capFreeGB === null,
    '缺读数实例切手动: 上限 20 GB 生效, capFreeMissing=false, capFreeGB 仍为 null',
    JSON.stringify(mr.data));
  await openCache(missing.base);
  let pMissMan = await panel();
  ok(pMissMan.mode[0] === 'manual' && pMissMan.accWarn === false && pMissMan.warnCount === 0
    && pMissMan.ins.spCapFixed && pMissMan.ins.spCapFixed.v === '20' && !pMissMan.ins.spCapLimit,
    '手动模式不依赖 statfs, 缺读数不挂告警', JSON.stringify({ warn: pMissMan.warn, accWarn: pMissMan.accWarn, ins: Object.keys(pMissMan.ins) }));
  mr = await post(missing.base, { capMode: 'unlimited' });
  mg = await getThumb(missing.base);
  ok(mr.status === 200 && mr.data.capLimit === null && mr.data.capFreeMissing === false
    && mg.capMode === 'unlimited' && mg.capLimit === null && mg.capFreeMissing === false && mg.capFreeGB === null,
    '缺读数实例切不限: capFreeMissing=false, 不留下自动模式告警', JSON.stringify({ post: mr.data, get: { mode: mg.capMode, miss: mg.capFreeMissing } }));
  await openCache(missing.base);
  pMissMan = await panel();
  ok(pMissMan.mode[0] === 'unlimited' && pMissMan.accWarn === false && pMissMan.warnCount === 0
    && Object.keys(pMissMan.ins).length === 0,
    '缺读数实例的不限模式首屏无告警无输入框', JSON.stringify({ mode: pMissMan.mode, accWarn: pMissMan.accWarn, ins: Object.keys(pMissMan.ins) }));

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
  const envCfgBefore = cfgText(envLocked);
  const envMtBefore = cfgMtime(envLocked);
  let envClick = await clickCap('cap-fixed-unit', 'tb');
  await sleep(350);
  let peTb = await panel();
  ok(envClick && peTb.ins.spCapFixed && peTb.ins.spCapFixed.v === '0.01'
    && peTb.ins.spCapFixed.min === '0.0009765625' && peTb.ins.spCapFixed.max === '1024'
    && peTb.ins.spCapFixed.dis === true
    && peTb.segs['cap-fixed-unit'].pressed[0] === 'tb'
    && peTb.segs['cap-fixed-unit'].adis.every((v) => v === null)
    && cfgText(envLocked) === envCfgBefore && cfgMtime(envLocked) === envMtBefore,
    '环境变量锁定时可切换单位查看: 10 GB 预览为 0.01 TB, 输入仍 disabled, 不写配置',
    JSON.stringify({ inp: peTb.ins.spCapFixed, seg: peTb.segs['cap-fixed-unit'], mt: [envMtBefore, cfgMtime(envLocked)] }));
  await clickCap('cap-fixed-unit', 'gb');
  await sleep(300);
  peTb = await panel();
  ok(peTb.ins.spCapFixed && peTb.ins.spCapFixed.v === '10' && peTb.segs['cap-fixed-unit'].pressed[0] === 'gb'
    && cfgText(envLocked) === envCfgBefore && cfgMtime(envLocked) === envMtBefore,
    '环境变量锁定切回 GB 仍显示生效值 10, 不触发保存', JSON.stringify({ inp: peTb.ins.spCapFixed }));

  /* 锁定态的点击不能改写存下来的模式: 否则用户去掉环境变量后, 模式变成他最后误点的那档. */
  const beforeClick = envLocked.cfg();
  await EV(`document.querySelector('#spCacheBody [data-a="cap-mode"][data-v="unlimited"]').click()`);
  await sleep(900);
  const afterClick = envLocked.cfg();
  ok(beforeClick && afterClick && beforeClick.capMode === afterClick.capMode,
    '锁定态点"不限"不改写存下来的模式',
    '点前 ' + (beforeClick && beforeClick.capMode) + ' / 点后 ' + (afterClick && afterClick.capMode));
  await shot('1-envlock');

  /* ============================================================ 第 7 组: 桌面与窄屏布局 */
  console.log('\n== 7. 数值框与单位分段在桌面和窄屏不溢出 ==');
  const capFits = async () => JSON.parse(await EV(`(function(){
    var sec=document.querySelector('#spCacheBody .capsec');
    if(!sec) return JSON.stringify({missing:true});
    var r=sec.getBoundingClientRect();
    var els=[].slice.call(sec.querySelectorAll('.capnum, .sp-seg'));
    var bad=[];
    els.forEach(function(e){
      var q=e.getBoundingClientRect();
      if(q.width>0 && (q.left<r.left-1 || q.right>r.right+1)) bad.push({id:e.id||e.className, left:q.left, right:q.right});
    });
    return JSON.stringify({secW:sec.clientWidth, scrollW:sec.scrollWidth, count:els.length, bad:bad,
      docW:document.documentElement.clientWidth, docScrollW:document.documentElement.scrollWidth});
  })()`));
  const widths = [1280, 560, 420];
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await post(plain.base, { capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openCache(plain.base);
  for (const w of widths) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const fit = await capFits();
    ok(fit.secW > 0 && fit.scrollW <= fit.secW + 1 && fit.count >= 5 && fit.bad.length === 0,
      '自动模式 ' + w + ' 宽: 四个可见控件均在面板内且无横向溢出',
      JSON.stringify(fit));
  }
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  await post(plain.base, { capMode: 'manual', capFixed: 20 });
  await openCache(plain.base);
  for (const w of widths) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const fit = await capFits();
    ok(fit.secW > 0 && fit.scrollW <= fit.secW + 1 && fit.count >= 3 && fit.bad.length === 0,
      '手动模式 ' + w + ' 宽: 实际上限与单位分段均在面板内且无横向溢出',
      JSON.stringify(fit));
  }
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  await shot('7-narrow-restored');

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
