/* 高级设置数值框校验与 toast 统一浏览器回归 (T-20261218-01).

   覆盖 17 个可编辑数值框:
     封面 2, 视频缓存上限 3, 自动清理保留期 4, 搜索 6, 管理员与远程 2.
   每框核对原生属性, 空串/字母/负数/越界与整数档小数均不提交, 不写盘,
   回填当前保存值并弹统一模板; 合法边界与代表性小数经真实 UI 保存.
   另核对 browse 镜像同步, 搜索两项提交路径, 管理员非法不进确认窗,
   管理员小时档 0.02~12 / 0.02~168 与 spUnitMinutes 取整口径.

   全程临时数据目录 + 临时端口 + 独立 Chrome profile, 不碰真实 config 与 8787.
   用法: node test/numcheck.mjs
   产物: %TEMP%\lanshelf-num\*.png
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/numcheck.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.NUM_PORT || 8921);
const CDP_PORT = Number(process.env.NUM_CDP_PORT || 9364);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const OUT = path.join(os.tmpdir(), 'lanshelf-num');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};
if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-num-'));
const dataDir = path.join(tempRoot, 'data');
const cacheDir = path.join(tempRoot, 'cache');
const chromeProfile = path.join(tempRoot, 'chrome');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(path.join(cacheDir, '.thumbcache'), { recursive: true });
fs.mkdirSync(chromeProfile, { recursive: true });
const base = 'http://127.0.0.1:' + PORT + '/';
const HDR = { 'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin' };

let server = null, chrome = null;
const fileOf = (name) => path.join(dataDir, name);
const readJson = (name) => {
  try { return JSON.parse(fs.readFileSync(fileOf(name), 'utf8')); } catch (_) { return null; }
};
const readText = (name) => {
  try { return fs.readFileSync(fileOf(name), 'utf8'); } catch (_) { return ''; }
};
const mtimeOf = (name) => {
  try { return fs.statSync(fileOf(name)).mtimeMs; } catch (_) { return 0; }
};
const api = async (method, route, body) => {
  const r = await fetch(base + route, {
    method, headers: HDR, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const getThumb = async () => (await api('GET', 'api/thumbcache')).data;
const getSearch = async () => (await api('GET', 'api/searchcfg')).data;
const getAdmin = async () => (await api('GET', 'api/admin/config')).data;
const waitFor = async (fn, ms) => {
  const end = Date.now() + (ms || 6000);
  while (Date.now() < end) {
    try { if (await fn()) return true; } catch (_) { /* 下一轮 */ }
    await sleep(80);
  }
  return false;
};

try {
  const env = Object.assign({}, process.env, {
    PORT: String(PORT),
    LANSHELF_DATA: dataDir,
    LANSHELF_CACHE: cacheDir,
    LANSHELF_LOG_DIR: dataDir,
    SEARCH_ENGINE: 'auto',
    SHARP_DISABLE: '1',
  });
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(base, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { /* 还没起来 */ }
  }
  if (!up) throw new Error('测试服务没起来: ' + base);

  chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + chromeProfile, '--no-first-run', '--disable-gpu',
    '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 80 && !targets; i++) {
    await sleep(200);
    try { targets = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json(); } catch (_) { /* 等 */ }
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  let seq = 0;
  const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const id = ++seq; pend.set(id, res); ws.send(JSON.stringify({ id, method, params: params || {} }));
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
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.navigate', { url: base });
  const ready = await waitFor(async () => EV('typeof openSetPage === "function" && typeof spNumCheck === "function" && !!(SP && SP.thumb)'), 10000);
  if (!ready) throw new Error('页面主脚本没就绪');
  await EV('openSetPage(document.body)');
  await sleep(500);

  const openSec = async (sec, selector) => {
    const clicked = await EV(`(function(){
      var b=document.querySelector('#spNav [data-sec="${sec}"]'); if(!b) return false; b.click(); return true;
    })()`);
    if (!clicked) throw new Error('导航入口缺失: ' + sec);
    const has = await waitFor(async () => EV(`!!document.querySelector(${JSON.stringify(selector)})`), 8000);
    if (!has) throw new Error('分区未渲染: ' + sec + ' ' + selector);
    await sleep(120);
  };
  const reloadThumb = async () => {
    await EV('spLoadThumb().then(function(){ spRenderThumb(); spRenderCache(); return true; })');
    await sleep(120);
  };
  const reloadSearch = async () => {
    await EV('spLoadSearch().then(function(){ spRenderSearch(); return true; })');
    await sleep(120);
  };
  const reloadAdmin = async () => {
    await EV('spLoadAdmin().then(function(){ spRenderAdmin(); return true; })');
    await sleep(120);
  };
  const setField = async (id, raw) => JSON.parse(await EV(`(function(){
    var e=document.getElementById(${JSON.stringify(id)})
      || document.querySelector('#spSearchBody [data-sk="${id}"]');
    if(!e) return JSON.stringify({missing:true});
    var t=document.getElementById('toast'); if(t){ t.textContent=''; t.hidden=true; }
    e.value=${JSON.stringify(String(raw))};
    e.dispatchEvent(new Event('change',{bubbles:true}));
    return JSON.stringify({postValue:e.value});
  })()`));
  const readUi = async (id) => JSON.parse(await EV(`(function(){
    var e=document.getElementById(${JSON.stringify(id)})
      || document.querySelector('#spSearchBody [data-sk="${id}"]');
    var t=document.getElementById('toast');
    var ask=document.getElementById('spAsk'); var echo=document.getElementById('spBrowseMBEcho');
    return JSON.stringify({value:e?e.value:null,type:e?e.type:null,min:e?e.getAttribute('min'):null,
      max:e?e.getAttribute('max'):null,step:e?e.getAttribute('step'):null,
      toast:t?t.textContent:'',askHidden:ask?ask.hidden:null,echo:echo?echo.value:null});
  })()`));
  const attrOf = (id) => readUi(id);

  /* 统一拒绝断言: 捕获初始文件全文与 mtime, 变更后必须仍逐字相同且时刻相同. */
  const rejectGroup = async (id, raws, shown, msg, file, opt) => {
    const o = opt || {};
    const before = readText(file);
    const mt = mtimeOf(file);
    const beforeAuto = o.autoOnly ? JSON.stringify((JSON.parse(before) || {}).auto || null) : '';
    const bad = [];
    for (const raw of raws) {
      await setField(id, raw);
      await sleep(140);
      const ui = await readUi(id);
      /* 自动清理开启时后台任务可能更新 lastClean*, 保留期非法输入只比较自身 auto 段. */
      const same = o.autoOnly
        ? JSON.stringify((readJson(file) || {}).auto || null) === beforeAuto
        : (readText(file) === before && mtimeOf(file) === mt);
      const echoOK = !o.echo || ui.echo === shown;
      const askOK = !o.ask || ui.askHidden === true;
      if (ui.value !== shown || ui.toast !== msg || !same || !echoOK || !askOK) {
        bad.push(JSON.stringify({ raw, value: ui.value, toast: ui.toast, same, echo: ui.echo, askHidden: ui.askHidden }));
      }
    }
    ok(bad.length === 0, id + ' 拒绝 ' + JSON.stringify(raws) + ' -> 回填 ' + JSON.stringify(shown)
      + ' + ' + JSON.stringify(msg) + (o.echo ? ' + Echo 同步' : '') + (o.ask ? ' + 不进确认窗' : '') + ' + 不写盘',
    bad.slice(0, 3).join(' | ') + (bad.length ? ' (共 ' + bad.length + ')' : ''));
  };

  /* ============================================================ 1. 封面图 2 框 */
  console.log('\n== 1. 封面图: spBrowseMB / spVideoSec ==');
  await api('POST', 'api/thumbcache', { action: 'browse', maxSourceMB: 2 });
  await api('POST', 'api/thumbcache', { action: 'video', seconds: 0 });
  await openSec('thumb', '#spBrowseMB');
  await reloadThumb();
  let ui = await attrOf('spBrowseMB');
  let uiV = await attrOf('spVideoSec');
  ok(ui.type === 'number' && ui.min === '1' && ui.max === '100' && ui.step === '1'
    && uiV.type === 'number' && uiV.min === '0' && uiV.max === '3600' && uiV.step === '1',
    '封面两框原生属性来自规格: 1~100 整数 MB / 0~3600 整数 秒',
    JSON.stringify({ browse: ui, video: uiV }));

  /* 真实键入字母的浏览器观察: type=number 自身会丢弃非法字符. */
  await EV('(function(){var e=document.getElementById("spVideoSec");e.focus();e.value="5";e.select();return true})()');
  await cmd('Input.insertText', { text: 'A' });
  const typedA = await EV('document.getElementById("spVideoSec").value');
  console.log('  [观察] type=number 已有值 5 时键入 A 后 value=' + JSON.stringify(typedA)
    + ' (脚本赋值 A 会净化为空串, 由纯函数与下面的空串用例覆盖)');
  await EV('(function(){var e=document.getElementById("spVideoSec");e.blur();e.value="0";return true})()');

  await rejectGroup('spBrowseMB', ['', 'A', '0', '-1', '1.5', '101'], '2',
    '请填 1~100 的整数(MB), 已恢复原值', 'thumbs.json', { echo: true });
  await rejectGroup('spVideoSec', ['', 'A', '-1', '3.5', '3601'], '0',
    '请填 0~3600 的整数(秒), 已恢复原值', 'thumbs.json');

  for (const [id, raw, get, show] of [
    ['spBrowseMB', '100', (t) => t.thumbs && t.thumbs.maxSourceMB, '100'],
    ['spBrowseMB', '1', (t) => t.thumbs && t.thumbs.maxSourceMB, '1'],
    ['spVideoSec', '3600', (t) => t.videoSecond, '3600'],
    ['spVideoSec', '0', (t) => t.videoSecond, '0'],
  ]) {
    const want = Number(show);
    let saved = false;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      await setField(id, raw);
      /* 轮询服务端内存态而不是反复读目标 JSON, 避免测试自身加重 Windows rename 的文件占用. */
      saved = await waitFor(async () => { const t = await getThumb(); return t && get(t) === want; }, 3000);
      if (!saved) await sleep(300);
    }
    await sleep(180);
    const s = await readUi(id);
    const file = readJson('thumbs.json') || {};
    const fileOK = (id === 'spBrowseMB' ? file.maxSourceMB : get(file)) === want;
    ok(saved && fileOK && s.value === show && s.echo === (id === 'spBrowseMB' ? show : s.echo),
      id + ' 合法边界 ' + show + ' 经真实 UI 保存并回读',
      JSON.stringify({ saved, fileOK, ui: s }));
  }
  await shot('1-cover');

  /* ============================================================ 2. 视频缓存上限 3 框 */
  console.log('\n== 2. 视频缓存上限: 比例 / 最大值 / 手动值 (复用 T-20261217-03 范围) ==');
  await api('POST', 'api/thumbcache', { action: 'cap', capMode: 'auto', capCeil: 20, capRatio: 10, capFixed: 20 });
  await openSec('cache', '#spCapRatio');
  await reloadThumb();
  for (const [id, exp] of [
    ['spCapRatio', ['1', '99', '1']], ['spCapCeil', ['0', '1048576', '1']],
  ]) {
    const a = await attrOf(id);
    ok(a.min === exp[0] && a.max === exp[1] && a.step === exp[2],
      id + ' 原生属性 ' + exp.join('/') + ' 来自统一规格', JSON.stringify(a));
  }
  await rejectGroup('spCapRatio', ['', 'A', '0', '1.5', '100'], '10',
    '请填 1~99 的整数(%), 已恢复原值', 'thumbs.json');
  await rejectGroup('spCapCeil', ['', 'A', '-1', '12.5', '1048577'], '20',
    '请填 0~1048576 的整数(GB), 已恢复原值', 'thumbs.json');
  for (const [id, raw, field, show] of [
    ['spCapRatio', '99', 'capRatio', '99'], ['spCapRatio', '1', 'capRatio', '1'],
    ['spCapCeil', '0', 'capCeil', '0'], ['spCapCeil', '1048576', 'capCeil', '1048576'],
  ]) {
    const want = Number(show);
    let saved = false;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      await setField(id, raw);
      saved = await waitFor(async () => { const t = await getThumb(); return t && t[field] === want; }, 3000);
      if (!saved) await sleep(300);
    }
    await sleep(180);
    const s = await readUi(id);
    const fileOK = (readJson('thumbs.json') || {})[field] === want;
    ok(saved && fileOK && s.value === show, id + ' 合法边界 ' + show + ' 经真实 UI 保存并回读', JSON.stringify({ saved, fileOK, ui: s }));
  }
  await api('POST', 'api/thumbcache', { action: 'cap', capMode: 'manual', capFixed: 20 });
  await reloadThumb();
  const fixedA = await attrOf('spCapFixed');
  ok(fixedA.type === 'number' && fixedA.min === '1' && fixedA.max === '1048576' && fixedA.step === '1',
    '手动上限 GB 原生属性 1~1048576 整数', JSON.stringify(fixedA));
  await rejectGroup('spCapFixed', ['', 'A', '0', '-1', '12.5', '1048577'], '20',
    '请填 1~1048576 的整数(GB), 已恢复原值', 'thumbs.json');
  for (const [raw, show] of [['1', '1'], ['1048576', '1048576']]) {
    const want = Number(show);
    let saved = false;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      await setField('spCapFixed', raw);
      saved = await waitFor(async () => { const t = await getThumb(); return t && t.capFixed === want; }, 3000);
      if (!saved) await sleep(300);
    }
    await sleep(180);
    const s = await readUi('spCapFixed');
    const fileOK = (readJson('thumbs.json') || {}).capFixed === want;
    ok(saved && fileOK && s.value === show, 'spCapFixed 合法边界 ' + show + ' 经真实 UI 保存并回读', JSON.stringify({ saved, fileOK, ui: s }));
  }
  await shot('2-cache');

  /* ============================================================ 3. 自动清理保留期 4 框 */
  console.log('\n== 3. 自动清理保留期: 月档 4 框 + 日档 1 框代表 ==');
  const keepKeys = ['thumb', 'cover', 'sub', 'play'];
  const allKeepMonth = {};
  for (const k of keepKeys) allKeepMonth[k] = { on: true, unit: 'month', value: 6 };
  await api('POST', 'api/thumbcache', { action: 'auto', auto: allKeepMonth });
  await reloadThumb();
  /* 等待开启时的首次清理收尾, 避免它更新 lastClean 干扰非法输入不写盘的 mtime 断言. */
  await waitFor(() => { const t = readJson('thumbs.json'); return t && typeof t.lastClean === 'number'; }, 3000);
  await sleep(1200);
  for (const k of keepKeys) {
    const id = 'spKeep-' + k;
    const a = await attrOf(id);
    ok(a.type === 'number' && a.min === '1' && a.max === '120' && a.step === '1',
      id + ' 月档原生属性 1~120 整数', JSON.stringify(a));
    await rejectGroup(id, ['', 'A', '0', '1.5', '121'], '6',
      '请填 1~120 的整数(月), 已恢复原值', 'thumbs.json', { autoOnly: true });
  }
  for (const k of keepKeys) {
    const id = 'spKeep-' + k;
    let saved = false;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      await setField(id, '120');
      saved = await waitFor(async () => { const t = await getThumb(); return t && t.auto[k].value === 120; }, 3000);
      if (!saved) await sleep(300);
    }
    await sleep(150);
    const s = await readUi(id);
    const fileOK = ((readJson('thumbs.json') || {}).auto || {})[k] && readJson('thumbs.json').auto[k].value === 120;
    ok(saved && fileOK && s.value === '120', id + ' 合法上界 120 月经真实 UI 单项保存', JSON.stringify({ saved, fileOK, ui: s }));
  }
  /* play 卡切到日档: 月->日 x30, 之后非法回填 3600, 合法上界保存 3600. */
  await EV('document.querySelector(\'#spCacheBody [data-a="auto-unit"][data-k="play"][data-v="day"]\').click(), true');
  await waitFor(async () => { const t = await getThumb(); return t && t.auto.play.unit === 'day' && t.auto.play.value === 3600; }, 5000);
  await sleep(150);
  const dayAttr = await attrOf('spKeep-play');
  ok(dayAttr.type === 'number' && dayAttr.min === '1' && dayAttr.max === '3600' && dayAttr.step === '1',
    'spKeep-play 切日档后原生属性 1~3600 整数', JSON.stringify(dayAttr));
  await rejectGroup('spKeep-play', ['', 'A', '0', '1.5', '3601'], '3600',
    '请填 1~3600 的整数(日), 已恢复原值', 'thumbs.json', { autoOnly: true });
  await setField('spKeep-play', '1');
  const dayOne = await waitFor(async () => { const t = await getThumb(); return t && t.auto.play.unit === 'day' && t.auto.play.value === 1; }, 5000);
  await sleep(150);
  ok(dayOne && (await readUi('spKeep-play')).value === '1', 'spKeep-play 日档合法下界 1 保存成功');
  await shot('3-keep');

  /* ============================================================ 4. 搜索与索引 6 框 */
  console.log('\n== 4. 搜索与索引: 六个数值框原生属性, 失焦与全部保存 ==');
  await api('POST', 'api/searchcfg', { action: 'set', cfg: {
    scanLimit: 100, resultMax: 500, staleHours: 12, rebuildHours: 24, evTimeoutMs: 4000, evCooldownMs: 0,
  } });
  await openSec('search', '#spSearchBody [data-sk="scanLimit"]');
  await reloadSearch();
  const SP_ATTR = {
    scanLimit: ['0', '5000000', '1'], resultMax: ['10', '2000', '1'],
    staleHours: ['0', '720', '1'], rebuildHours: ['0', '720', '1'],
    evTimeoutMs: ['1', '60', '0.5'], evCooldownMs: ['0', '600', '0.5'],
  };
  const attrBad = [];
  for (const [k, exp] of Object.entries(SP_ATTR)) {
    const a = await attrOf(k);
    if (a.type !== 'number' || a.min !== exp[0] || a.max !== exp[1] || a.step !== exp[2] || !a.value) {
      attrBad.push(k + ':' + JSON.stringify(a));
    }
  }
  ok(attrBad.length === 0, '搜索六框原生 min/max/step 全部来自 SP_NUM_SPECS, 六框均可见可编辑', attrBad.join(' | '));
  const searchSeed = (await getSearch()).cfg;
  ok(searchSeed && searchSeed.scanLimit === 100 && searchSeed.evTimeoutMs === 4000,
    '搜索初始夹具写入生效 (六框均非缺省, 便于观察回填与保存)', JSON.stringify(searchSeed));

  await rejectGroup('scanLimit', ['', 'A', '-1', '1.5', '5000001'], '100',
    '请填 0~5000000 的整数(个), 已恢复原值', 'search.json');
  await rejectGroup('resultMax', ['', 'A', '0', '10.5', '2001'], '500',
    '请填 10~2000 的整数(条), 已恢复原值', 'search.json');
  await rejectGroup('staleHours', ['', 'A', '-1', '12.5', '721'], '12',
    '请填 0~720 的整数(小时), 已恢复原值', 'search.json');
  await rejectGroup('rebuildHours', ['', 'A', '-1', '24.5', '721'], '24',
    '请填 0~720 的整数(小时), 已恢复原值', 'search.json');
  await rejectGroup('evTimeoutMs', ['', 'A', '0', '0.5', '-1', '60.1'], '4',
    '请填 1~60 的数字(秒), 已恢复原值', 'search.json');
  await rejectGroup('evCooldownMs', ['', 'A', '-0.1', '600.1'], '0',
    '请填 0~600 的数字(秒), 已恢复原值', 'search.json');

  const searchSaves = [
    ['scanLimit', '0', 'scanLimit', 0, '0'], ['scanLimit', '5000000', 'scanLimit', 5000000, '5000000'],
    ['resultMax', '10', 'resultMax', 10, '10'], ['resultMax', '2000', 'resultMax', 2000, '2000'],
    ['staleHours', '0', 'staleHours', 0, '0'], ['staleHours', '720', 'staleHours', 720, '720'],
    ['rebuildHours', '0', 'rebuildHours', 0, '0'], ['rebuildHours', '720', 'rebuildHours', 720, '720'],
    ['evTimeoutMs', '1', 'evTimeoutMs', 1000, '1'], ['evTimeoutMs', '60', 'evTimeoutMs', 60000, '60'],
    ['evCooldownMs', '600', 'evCooldownMs', 600000, '600'], ['evCooldownMs', '0', 'evCooldownMs', 0, '0'],
    ['evTimeoutMs', '1.3', 'evTimeoutMs', 1300, '1.3'], ['evCooldownMs', '0.3', 'evCooldownMs', 300, '0.3'],
  ];
  for (const [id, raw, field, stored, shown] of searchSaves) {
    await setField(id, raw);
    const saved = await waitFor(async () => ((await getSearch()).cfg || {})[field] === stored, 5000);
    await sleep(180);
    const s = await readUi(id);
    ok(saved && s.value === shown && s.toast === '已保存',
      id + ' 合法值 ' + raw + ' -> 配置 ' + stored + ', 回显 ' + shown,
      JSON.stringify({ saved, ui: s }));
  }
  await shot('4-search');

  /* [全部保存]: 两项同时非法, 整批不发, 两框均回填, 弹首个错误文案. */
  const beforeBatch = readText('search.json'), mtBatch = mtimeOf('search.json');
  const batchState = (await getSearch()).cfg;
  await EV(`(function(){
    var r=document.querySelector('#spSearchBody [data-sk="resultMax"]');
    var s=document.querySelector('#spSearchBody [data-sk="staleHours"]');
    var t=document.getElementById('toast'); if(t){t.textContent='';t.hidden=true;}
    r.value='5'; s.value='';
    window.__numPosts=0; window.__numRealFetch=window.fetch;
    window.fetch=function(u,o){
      if(String(u).indexOf('/api/searchcfg')>=0 && o && o.method==='POST') window.__numPosts++;
      return window.__numRealFetch.apply(this,arguments);
    };
    document.querySelector('#spSearchBody [data-a="sr-save"]').click();
    return true;
  })()`);
  await sleep(320);
  const batch = JSON.parse(await EV(`(function(){
    var t=document.getElementById('toast');
    var r=document.querySelector('#spSearchBody [data-sk="resultMax"]');
    var s=document.querySelector('#spSearchBody [data-sk="staleHours"]');
    var out={r:r?r.value:null, s:s?s.value:null, toast:t?t.textContent:'', posts:window.__numPosts};
    window.fetch=window.__numRealFetch; return JSON.stringify(out);
  })()`));
  ok(batch.posts === 0 && batch.r === String(batchState.resultMax / 1)
    && batch.s === String(batchState.staleHours / 1) && batch.toast === '请填 10~2000 的整数(条), 已恢复原值'
    && readText('search.json') === beforeBatch && mtimeOf('search.json') === mtBatch,
    '[全部保存] resultMax=5 且 staleHours 为空: 整批零 POST, 两框均回填, 弹首个错误模板, 文件未改',
    JSON.stringify(batch));
  const allSaved = (await getSearch()).cfg;
  ok(allSaved && allSaved.scanLimit === 5000000 && allSaved.resultMax === 2000 && allSaved.staleHours === 720
    && allSaved.rebuildHours === 720 && allSaved.evTimeoutMs === 1300 && allSaved.evCooldownMs === 300,
    '搜索六项非步进小数与边界均已持久化 (1300ms / 300ms 来自 1.3s / 0.3s)',
    JSON.stringify(allSaved));

  /* ============================================================ 5. 管理员与远程 2 框 */
  console.log('\n== 5. 管理员与远程: 分钟整数档 / 小时小数档 ==');
  await api('POST', 'api/admin/config', { sessTtl: true, idleMinutes: 10, maxMinutes: 120,
    uiUnits: { idle: 'minute', max: 'minute' } });
  await openSec('admin', '#spAdmIdle');
  await reloadAdmin();
  let aIdle = await attrOf('spAdmIdle'), aMax = await attrOf('spAdmMax');
  ok(aIdle.type === 'number' && aIdle.min === '1' && aIdle.max === '720' && aIdle.step === '1'
    && aMax.type === 'number' && aMax.min === '1' && aMax.max === '10080' && aMax.step === '1'
    && aIdle.value === '10' && aMax.value === '120',
    '管理员分钟档: 空闲 1~720 整数(10) / 最长登录 1~10080 整数(120)',
    JSON.stringify({ idle: aIdle, max: aMax }));
  await rejectGroup('spAdmIdle', ['', 'A', '0', '-1', '1.5', '721'], '10',
    '请填 1~720 的整数(分钟), 已恢复原值', 'admin.json', { ask: true });
  await rejectGroup('spAdmMax', ['', 'A', '0', '10.5', '10081'], '120',
    '请填 1~10080 的整数(分钟), 已恢复原值', 'admin.json', { ask: true });

  const saveAdmin = async (id, raw, field, expected, shown, withDialog) => {
    await setField(id, raw);
    if (withDialog) {
      const opened = await waitFor(() => EV('!document.getElementById("spAsk").hidden'), 3000);
      if (!opened) return { opened: false };
      await EV('document.getElementById("spAskOk").click(), true');
    }
    const saved = await waitFor(async () => ((await getAdmin()) || {})[field] === expected, 6000);
    await sleep(220);
    const ui = await readUi(id);
    const a = await getAdmin();
    return { opened: true, saved, field: a && a[field], value: ui.value, toast: ui.toast, askHidden: ui.askHidden };
  };
  for (const [id, raw, field, expected, shown] of [
    ['spAdmIdle', '1', 'idleMinutes', 1, '1'], ['spAdmIdle', '720', 'idleMinutes', 720, '720'],
    ['spAdmMax', '1', 'maxMinutes', 1, '1'], ['spAdmMax', '10080', 'maxMinutes', 10080, '10080'],
  ]) {
    const s = await saveAdmin(id, raw, field, expected, shown, true);
    ok(s.opened && s.saved && s.field === expected && s.value === shown && s.toast === '已保存',
      id + ' 分钟档合法边界 ' + raw + ': 确认窗后保存并回显 ' + shown, JSON.stringify(s));
  }

  await EV('document.querySelector(\'#spAdminBody [data-a="idle-unit"][data-v="hour"]\').click(), true');
  const idleH = await waitFor(async () => { const a = await getAdmin(); return a && a.uiUnits && a.uiUnits.idle === 'hour'; }, 5000);
  await sleep(180);
  aIdle = await attrOf('spAdmIdle');
  ok(idleH && aIdle.min === '0.02' && aIdle.max === '12' && aIdle.step === '0.01' && aIdle.value === '12',
    '空闲超时切小时档: 原生 0.02~12 step0.01, 720 分钟显示 12', JSON.stringify(aIdle));
  await rejectGroup('spAdmIdle', ['', 'A', '0', '0.01', '-1', '12.01'], '12',
    '请填 0.02~12 的数字(小时), 已恢复原值', 'admin.json', { ask: true });
  for (const [raw, expected, shown] of [['0.02', 1, '0.02'], ['0.5', 30, '0.5'], ['12', 720, '12']]) {
    const s = await saveAdmin('spAdmIdle', raw, 'idleMinutes', expected, shown, true);
    ok(s.opened && s.saved && s.field === expected && s.value === shown && s.toast === '已保存',
      'spAdmIdle 小时档 ' + raw + ' -> ' + expected + ' 分钟, 回显 ' + shown + ' (合法小数可保存)', JSON.stringify(s));
  }

  await EV('document.querySelector(\'#spAdminBody [data-a="max-unit"][data-v="hour"]\').click(), true');
  const maxH = await waitFor(async () => { const a = await getAdmin(); return a && a.uiUnits && a.uiUnits.max === 'hour'; }, 5000);
  await sleep(180);
  aMax = await attrOf('spAdmMax');
  ok(maxH && aMax.min === '0.02' && aMax.max === '168' && aMax.step === '0.01' && aMax.value === '168',
    '最长登录切小时档: 原生 0.02~168 step0.01, 10080 分钟显示 168', JSON.stringify(aMax));
  await rejectGroup('spAdmMax', ['', 'A', '0', '0.019', '168.1'], '168',
    '请填 0.02~168 的数字(小时), 已恢复原值', 'admin.json', { ask: true });
  for (const [raw, expected] of [['0.025', 2], ['168', 10080]]) {
    const s = await saveAdmin('spAdmMax', raw, 'maxMinutes', expected, null, true);
    const shown = raw === '0.025' ? '0.03' : '168';
    ok(s.opened && s.saved && s.field === expected && s.value === shown && s.toast === '已保存',
      'spAdmMax 小时档 ' + raw + ' -> ' + expected + ' 分钟, 回显 ' + shown,
      JSON.stringify(s));
  }
  ok((await getAdmin()).idleMinutes === 720 && (await getAdmin()).maxMinutes === 10080,
    '管理员最终持久值: idleMinutes=720, maxMinutes=10080 (小时档通过 spUnitMinutes 落盘)');
  await shot('5-admin');

  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  console.log('产物 ' + OUT);
  process.exitCode = fail ? 1 : 0;
} catch (e) {
  console.log('\nERR ' + (e && e.stack ? e.stack : e));
  process.exitCode = 1;
} finally {
  try { if (chrome) chrome.kill(); } catch (_) { /* 已退出 */ }
  try { if (server) server.kill(); } catch (_) { /* 已退出 */ }
}
