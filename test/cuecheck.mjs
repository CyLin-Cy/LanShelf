/* 字幕样式默认值与字色调色板回归 (T-20261222-02).
   覆盖:
     1. 新配置默认值 (背板 0% / 细描边 / #ffffff / 400) 与恢复默认置灰; 未进设置页灯箱已生效;
        预览真实 video + cue-preview.vtt + 三场景 + 固定字号 100%.
     2. 旧标识符 white/yellow/cyan/gray 迁移到历史色值; 旧默认 75/soft 不强制迁移.
     3. 10 个预设顺序/色值/点击/持久化; 浮层打开时点预设不关闭并同步浮层控件; 无黑色预设.
     4. 五档文字边缘顺序/默认/combo 精确阴影/切换/持久化/实时预览.
     5. 自定义浮层打开关闭, Esc 焦点归还, 外部点击; 色域板拖动/pointercancel/方向键步进/失焦记录一次;
        色相 input/change; HEX 合法/非法/省略 #/Enter/失焦; 纯黑可选; 无预设选中; 手柄 clamp.
     6. 最近使用: 空态隐藏 / 只记自定义非预设色 / 去重 / 最新在前 / 上限 6 / 刷新持久 /
        点击置顶且浮层保持 / 恢复默认不清空 / 损坏存储过滤 / 清空.
     7. 恢复默认确认文案与四项回默认, 最近使用保留, 广播文案.
     8. 窄视口 5+5 网格, 五档文案不裁切不换行, 浮层与最近使用不溢出, 触摸点击区外扩且相邻不重叠.
     9. 无 JS 异常/console error; 交互期间无新增网络请求/fetch.
   临时数据目录与 Chrome profile 在系统临时目录; 截图落 test-manual/cuecheck/.
   用法: node test/cuecheck.mjs
   可选环境变量: CUE_PORT / CUE_CDP / CHROME_PATH
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/cuecheck.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const OUT = path.join(ROOT, 'test-manual', 'cuecheck');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 500) : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const CSS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8');

const STORE_KEY = 'fb-cue-style';
const RECENT_KEY = 'fb-cue-recent';
const DEF = { bg: 0, edge: 'thin', color: '#ffffff', weight: 400 };
const PRESETS = [
  ['红', '#ff0000'], ['橙', '#ff8c00'], ['黄', '#fdd835'], ['绿', '#adff2f'], ['青', '#00ced1'],
  ['蓝', '#1e90ff'], ['紫', '#8a2be2'], ['粉', '#ffc0cb'], ['白', '#ffffff'], ['灰', '#808080'],
];
const EDGE_THIN = '-0.5px -0.5px 0 rgba(0,0,0,.8),0.5px -0.5px 0 rgba(0,0,0,.8),-0.5px 0.5px 0 rgba(0,0,0,.8),0.5px 0.5px 0 rgba(0,0,0,.8),-0.5px 0 0 rgba(0,0,0,.8),0.5px 0 0 rgba(0,0,0,.8),0 -0.5px 0 rgba(0,0,0,.8),0 0.5px 0 rgba(0,0,0,.8)';
const EDGE_SOFT = '0 1px 2px rgba(0,0,0,.95),0 0 6px rgba(0,0,0,.85)';
const EDGE_STRONG = '0 2px 3px rgba(0,0,0,.98),0 0 10px rgba(0,0,0,.95),0 0 2px rgba(0,0,0,.98)';
const EDGE = {
  none: 'none', thin: EDGE_THIN, soft: EDGE_SOFT,
  combo: EDGE_THIN + ',' + EDGE_SOFT, strong: EDGE_STRONG,
};
const LEGACY = { white: '#ffffff', yellow: '#ffe066', cyan: '#d9f0ff', gray: '#e8e8e8' };

function freePort(host) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, host, () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function refHexToHsl(hex) {
  const s = hex.replace('#', '');
  const r = parseInt(s.slice(0, 2), 16) / 255;
  const g = parseInt(s.slice(2, 4), 16) / 255;
  const b = parseInt(s.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2, d = max - min;
  let h = 0, sat = 0;
  if (d !== 0) {
    sat = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: sat * 100, l: l * 100 };
}
function refHslToHex(h, sat, l) {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, sat)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs((hh / 60) % 2 - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}
const rgbOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 'rgb(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ')';
};
const fieldGrad = (h) => 'linear-gradient(to top, rgb(0, 0, 0) 0%, rgba(0, 0, 0, 0) 50%, rgb(255, 255, 255) 100%), linear-gradient(to right, rgb(128, 128, 128), ' + rgbOf(refHslToHex(h, 100, 50)) + ')';
const clampRe = (pct) => new RegExp('^clamp\\(7\\.5px, ' + pct + '%, (?:calc\\(100% - 7\\.5px\\)|100% - 7\\.5px)\\)$');

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGKILL');
  } catch (_) { /* ignore */ }
}

let PORT = 0, CDP_PORT = 0, BASE = '';
let server = null, chrome = null, ws = null;
let cmd = null, EV = null;
let events = [];
let netReqs = [];
let consoleErrs = [];
let pageExcs = [];
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cue-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });

const READY_SETTINGS = 'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof syncCueUI === "function" && !!document.getElementById("spCue") && !!document.getElementById("spColorPop") && !!document.getElementById("setPage") && document.getElementById("setPage").classList.contains("show") && typeof SP !== "undefined" && !!SP && !!SP.cfg';
const READY_HOME = 'document.readyState === "complete" && typeof applyCueStyle === "function" && !!document.getElementById("viewer") && !!document.getElementById("spPrev") && typeof SP !== "undefined" && !!SP && typeof state !== "undefined" && !!state.cfg';

async function waitFor(fn, timeout = 5000, step = 100) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) { /* navigating */ }
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(step);
  }
}

async function dismissResume() {
  const had = await EV('(function(){ var d = document.getElementById("spResume"); if (d) { d.click(); return true; } return false; })()');
  if (had) await sleep(140);
}
async function nav(url, readyExpr, timeout = 10000) {
  await cmd('Page.navigate', { url });
  const ms = await waitFor(async () => await EV(readyExpr), timeout);
  if (ms < 0) throw new Error('页面未就绪: ' + url);
  await sleep(120);
  await dismissResume();
  return ms;
}
async function reloadReady(readyExpr) {
  await cmd('Page.reload', { ignoreCache: false });
  const ms = await waitFor(async () => await EV(readyExpr), 10000);
  if (ms < 0) throw new Error('刷新后页面未就绪');
  await sleep(150);
  await dismissResume();
}
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
}
async function sendKey(key, code, vk, modifiers) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  if (modifiers) base.modifiers = modifiers;
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, base));
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
}
async function pressEnter() {
  const base = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' };
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base));
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
}
async function mouseClick(x, y) {
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(40);
}
async function rectOf(sel) {
  return JSON.parse(await EV(`(function(){
    var el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return JSON.stringify(null);
    var r = el.getBoundingClientRect();
    return JSON.stringify({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
  })()`));
}

const ui = async () => JSON.parse(await EV(`(function(){
  var q = function(id){ return document.getElementById(id); };
  var sw = function(sel){ return [].slice.call(document.querySelectorAll(sel)); };
  var stored = null; try { stored = localStorage.getItem('fb-cue-style'); } catch (_) {}
  var recentRaw = null; try { recentRaw = localStorage.getItem('fb-cue-recent'); } catch (_) {}
  var prev = q('spPrev'), viewer = q('viewer');
  var vars = function(el){
    if (!el) return null;
    var c = getComputedStyle(el);
    return { bg: c.getPropertyValue('--cue-bg').trim(), color: c.getPropertyValue('--cue-color').trim(),
      weight: c.getPropertyValue('--cue-weight').trim(), shadow: c.getPropertyValue('--cue-shadow').trim(),
      font: c.getPropertyValue('--cue-font-size').trim() };
  };
  var custom = q('spColorCustomBtn');
  var reset = q('spReset');
  var pop = q('spColorPop');
  var field = q('scpField');
  return JSON.stringify({
    bg: q('spBg') ? q('spBg').value : null,
    bgV: q('spBgV') ? q('spBgV').textContent : null,
    edges: sw('#spEdge [data-edge]').map(function(b){ return { edge: b.dataset.edge, label: b.textContent.trim(), pressed: b.getAttribute('aria-pressed') }; }),
    swatches: sw('#spColor [data-color]').map(function(b){ return { color: b.dataset.color, label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), bg: getComputedStyle(b).backgroundColor }; }),
    weights: sw('#spWeight [data-weight]').map(function(b){ return { weight: b.dataset.weight, label: b.textContent.trim(), pressed: b.getAttribute('aria-pressed') }; }),
    colorHex: q('spColorHex') ? q('spColorHex').textContent : null,
    customBg: custom ? getComputedStyle(custom).backgroundColor : null,
    customActive: custom ? custom.classList.contains('active') : null,
    popHidden: pop ? pop.hidden : null,
    popExpanded: custom ? custom.getAttribute('aria-expanded') : null,
    resetDisabled: reset ? reset.disabled : null,
    resetTitle: reset ? reset.title : null,
    stored: stored,
    recentRaw: recentRaw,
    recentHidden: q('scpRecent') ? q('scpRecent').hidden : null,
    recentDisplay: q('scpRecent') ? getComputedStyle(q('scpRecent')).display : null,
    recentBtns: sw('#scpRecentList button').map(function(b){ return { color: b.dataset.recent, pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label'), title: b.title }; }),
    curBg: q('scpCur') ? getComputedStyle(q('scpCur')).backgroundColor : null,
    hexInput: q('spColorHexInput') ? q('spColorHexInput').value : null,
    hexBad: q('spColorHexInput') ? q('spColorHexInput').classList.contains('bad') : null,
    hueValue: q('scpH') ? q('scpH').value : null,
    hueText: q('scpHV') ? q('scpHV').textContent : null,
    fieldBgImage: field ? field.style.backgroundImage : null,
    fieldValueText: field ? field.getAttribute('aria-valuetext') : null,
    dotLeft: q('scpFieldDot') ? q('scpFieldDot').style.left : null,
    dotTop: q('scpFieldDot') ? q('scpFieldDot').style.top : null,
    preview: vars(prev), viewer: vars(viewer),
    activeId: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : ''
  });
})()`));

const seed = async (styleRaw, recentRaw) => {
  const parts = ['localStorage.clear();'];
  if (styleRaw !== null && styleRaw !== undefined) parts.push('localStorage.setItem(' + JSON.stringify(STORE_KEY) + ', ' + JSON.stringify(styleRaw) + ');');
  if (recentRaw !== null && recentRaw !== undefined) parts.push('localStorage.setItem(' + JSON.stringify(RECENT_KEY) + ', ' + JSON.stringify(recentRaw) + ');');
  await EV('(function(){ ' + parts.join(' ') + ' return true; })()');
};
const styleObj = async () => JSON.parse(await EV('localStorage.getItem(' + JSON.stringify(STORE_KEY) + ') || "null"'));
const recentArr = async () => JSON.parse(await EV('localStorage.getItem(' + JSON.stringify(RECENT_KEY) + ') || "null"'));
const clickSel = async (sel) => EV('(function(){ var el = document.querySelector(' + JSON.stringify(sel) + '); if (!el) return false; el.click(); return true; })()');
const setHex = async (val, evName) => EV(`(function(){
  var inp = document.getElementById('spColorHexInput');
  inp.value = ${JSON.stringify(val)};
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  ${evName === 'change' ? "inp.dispatchEvent(new Event('change', { bubbles: true }));" : ''}
  return inp.value;
})()`);

try {
  PORT = Number(process.env.CUE_PORT || 0) || await freePort('127.0.0.1');
  CDP_PORT = Number(process.env.CUE_CDP || 0) || await freePort('127.0.0.1');
  BASE = 'http://127.0.0.1:' + PORT + '/';

  console.log('\n== 0. 环境准备 ==');
  const outFd = fs.openSync(path.join(tmpRoot, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(tmpRoot, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: dataDir,
      LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { /* not ready */ }
  }
  if (!up) throw new Error('测试服务没起来, 端口 ' + PORT);
  ok(true, '隔离服务在线: ' + BASE);

  const startChromeOnce = async (attempt) => {
    const profile = path.join(tmpRoot, 'chrome-profile-' + attempt);
    fs.mkdirSync(profile, { recursive: true });
    const errFd = fs.openSync(path.join(tmpRoot, 'chrome-' + attempt + '.err.log'), 'a');
    const p = spawn(CHROME, [
      '--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu',
      '--hide-scrollbars', '--window-size=1280,900',
      '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank',
    ], { stdio: ['ignore', 'ignore', errFd] });
    fs.closeSync(errFd);
    let t = null;
    for (let i = 0; i < 100 && !t; i++) {
      await sleep(200);
      if ((p.exitCode !== null || p.signalCode !== null) && i >= 5) break;
      try {
        const list = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json();
        t = list.find((x) => x.type === 'page' && x.webSocketDebuggerUrl) || null;
      } catch (_) { /* chrome not ready */ }
    }
    return { p, t };
  };
  let target = null;
  for (let attempt = 1; attempt <= 3 && !target; attempt++) {
    if (chrome) { killTree(chrome); chrome = null; await sleep(400); }
    if (attempt > 1) CDP_PORT = await freePort('127.0.0.1');
    const r = await startChromeOnce(attempt);
    chrome = r.p;
    target = r.t;
    if (!target) console.log('  [cuecheck] Chrome 调试页未就绪, 尝试 ' + attempt + '/3, 端口 ' + CDP_PORT);
  }
  if (!target) throw new Error('Chrome 调试页没起来: ' + CDP_PORT);
  ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0;
  const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
    if (!m.method) return;
    events.push(m);
    if (events.length > 6000) events.shift();
    if (m.method === 'Network.requestWillBeSent' && m.params && m.params.request) {
      netReqs.push({ url: String(m.params.request.url), method: String(m.params.request.method || '') });
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params && m.params.exceptionDetails;
      const t = d && ((d.exception && d.exception.description) || d.text);
      pageExcs.push(String(t || 'exception').slice(0, 300));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
      consoleErrs.push((m.params.args || []).map((a) => String(a.value !== undefined ? a.value : (a.description || ''))).join(' ').slice(0, 300));
    } else if (m.method === 'Log.entryAdded' && m.params && m.params.entry && m.params.entry.level === 'error') {
      consoleErrs.push('log: ' + String(m.params.entry.text || '').slice(0, 300));
    }
  });
  cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); } }, 20000);
    pend.set(i, (m) => { clearTimeout(timer); res(m); });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); }
    catch (e) { clearTimeout(timer); pend.delete(i); rej(e); }
  });
  EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP error: ' + r.error.message);
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 400));
    }
    return d.result ? d.result.value : undefined;
  };
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Log.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__cueErrs=[];'
      + 'addEventListener("error", function(e){ try { window.__cueErrs.push(String((e && e.message) || (e && e.error) || e)); } catch (_) {} });'
      + 'addEventListener("unhandledrejection", function(e){ try { window.__cueErrs.push("rejection: " + String((e.reason && e.reason.message) || e.reason)); } catch (_) {} });',
  });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  /* ============================================================ 1. 默认值 / 灯箱 / 预览 */
  console.log('\n== 1. 默认值与未进设置页的灯箱生效 ==');
  await nav(BASE, READY_HOME);
  await EV('localStorage.clear(); 1');
  await reloadReady(READY_HOME);
  let u = await ui();
  ok(u.preview && u.preview.bg === 'rgba(0,0,0,0)' && u.preview.color === '#ffffff'
    && u.preview.weight === '400' && u.preview.shadow === EDGE.thin,
    '未进设置页: 预览 video 变量为新默认 (透明背板 / #ffffff / 400 / 细描边)', JSON.stringify(u.preview));
  ok(u.viewer && u.viewer.bg === 'rgba(0,0,0,0)' && u.viewer.color === '#ffffff'
    && u.viewer.weight === '400' && u.viewer.shadow === EDGE.thin,
    '未进设置页: 灯箱 #viewer 变量为新默认且细描边精确', JSON.stringify(u.viewer));
  ok(u.preview && u.preview.font === '100%', '预览字号固定 100%', JSON.stringify(u.preview));

  await nav(BASE + 'settings', READY_SETTINGS);
  await EV('localStorage.clear(); 1');
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.bg === '0' && u.bgV === '0%', '新配置: 背板 0% 且滑杆在 0', JSON.stringify([u.bg, u.bgV]));
  ok(JSON.stringify(u.edges.map((x) => x.edge)) === JSON.stringify(['none', 'thin', 'soft', 'combo', 'strong'])
    && JSON.stringify(u.edges.map((x) => x.label)) === JSON.stringify(['无', '细描边', '柔阴影', '描边+阴影', '强阴影'])
    && u.edges[1].pressed === 'true' && u.edges.filter((x) => x.pressed === 'true').length === 1,
    '新配置: 五档边缘顺序/文案/默认细描边', JSON.stringify(u.edges));
  ok(JSON.stringify(u.swatches.map((x) => x.color)) === JSON.stringify(PRESETS.map((x) => x[1]))
    && JSON.stringify(u.swatches.map((x) => x.label)) === JSON.stringify(PRESETS.map((x) => x[0]))
    && u.swatches[8].pressed === 'true' && u.swatches.filter((x) => x.pressed === 'true').length === 1
    && u.swatches.every((x, i) => x.bg === rgbOf(PRESETS[i][1])),
    '新配置: 10 个预设顺序/色值/标签/白色选中且无黑色', JSON.stringify(u.swatches));
  ok(u.swatches.every((x) => x.color !== '#000000' && x.color !== '#000' && x.label !== '黑'),
    '预设中没有黑色', JSON.stringify(u.swatches.map((x) => x.color)));
  ok(u.colorHex === '#FFFFFF' && u.customBg === 'rgb(255, 255, 255)' && u.customActive === false,
    '新配置: 字色读数 #FFFFFF, 自定义色块白色且未激活', JSON.stringify([u.colorHex, u.customBg, u.customActive]));
  ok(u.weights.length === 2 && u.weights[0].pressed === 'true' && u.weights[1].pressed === 'false',
    '新配置: 粗细默认 400 常规', JSON.stringify(u.weights));
  ok(u.resetDisabled === true && u.resetTitle === '当前已是默认值', '新配置: 恢复默认置灰', JSON.stringify([u.resetDisabled, u.resetTitle]));
  ok(u.popHidden === true && u.popExpanded === 'false', '新配置: 调色浮层初始 hidden 且 aria-expanded=false', JSON.stringify([u.popHidden, u.popExpanded]));
  ok(u.recentHidden === true && u.recentDisplay === 'none' && u.recentBtns.length === 0,
    '新配置: 最近使用空态 hidden 不占位', JSON.stringify([u.recentHidden, u.recentDisplay, u.recentBtns.length]));
  ok(u.preview.bg === 'rgba(0,0,0,0)' && u.preview.color === '#ffffff' && u.preview.weight === '400'
    && u.preview.shadow === EDGE.thin && (!u.viewer || u.viewer.shadow === EDGE.thin),
    '设置页: 预览变量同为新默认', JSON.stringify(u.preview));
  const previewInfo = JSON.parse(await EV(`(function(){
    var v = document.getElementById('spPrev');
    var tr = document.getElementById('spPrevTrack');
    var sc = [].slice.call(document.querySelectorAll('#spScenes [data-scene]')).map(function(b){ return { k: b.dataset.scene, label: b.textContent.trim(), pressed: b.getAttribute('aria-pressed') }; });
    var miss = document.getElementById('spMissing');
    return JSON.stringify({ tag: v ? v.tagName : '', src: v ? v.getAttribute('src') : '', muted: v ? v.muted : null,
      trackSrc: tr ? tr.getAttribute('src') : '', trackKind: tr ? tr.getAttribute('kind') : '',
      trackDefault: tr ? tr.hasAttribute('default') : null, scenes: sc,
      missingOn: miss ? miss.classList.contains('on') : null, err: v && v.error ? v.error.code : null });
  })()`));
  ok(previewInfo.tag === 'VIDEO' && previewInfo.src === 'cue-preview.mp4' && previewInfo.muted === true
    && previewInfo.trackSrc === 'cue-preview.vtt' && previewInfo.trackKind === 'subtitles' && previewInfo.trackDefault === true,
    '预览仍是真实 video + cue-preview.vtt 字幕轨', JSON.stringify(previewInfo));
  ok(JSON.stringify(previewInfo.scenes.map((x) => x.k)) === JSON.stringify(['dark', 'light', 'mixed'])
    && previewInfo.scenes[2].pressed === 'true',
    '预览三场景按钮与默认明暗交界保持', JSON.stringify(previewInfo.scenes));
  ok(previewInfo.missingOn === false, '预览加载后没有资源缺失误报', JSON.stringify([previewInfo.missingOn, previewInfo.err]));
  ok(CSS_SRC.indexOf('--cue-color:#ffffff') >= 0 && CSS_SRC.indexOf('--cue-bg:rgba(0,0,0,0)') >= 0
    && CSS_SRC.indexOf('--cue-weight:400') >= 0 && CSS_SRC.indexOf('--cue-shadow:' + EDGE_THIN) >= 0,
    'CSS #viewer 兜底变量与 JS 新默认一致', '');
  const sceneReady = await waitFor(async () => await EV('document.getElementById("spPrev").readyState >= 1'), 5000, 100);
  let sceneOk = false;
  let sceneT = null;
  if (sceneReady >= 0) {
    const seekTo = async (key, want) => {
      await clickSel('#spScenes [data-scene="' + key + '"]');
      await waitFor(async () => Math.abs((await EV('document.getElementById("spPrev").currentTime')) - want) < 0.25, 1500, 50);
      return await EV('document.getElementById("spPrev").currentTime');
    };
    const t1 = await seekTo('dark', 1.5);
    const t2 = await seekTo('light', 4.5);
    const t3 = await seekTo('mixed', 7.5);
    sceneT = [t1, t2, t3];
    sceneOk = Math.abs(t1 - 1.5) < 0.25 && Math.abs(t2 - 4.5) < 0.25 && Math.abs(t3 - 7.5) < 0.25;
  }
  ok(sceneOk, '预览三场景切换仍 seek 到各段中点 (1.5/4.5/7.5s)', JSON.stringify({ ready: sceneReady, sceneT }));

  /* ============================================================ 2. 预设点击 / 浮层同步 / 持久化 */
  console.log('\n== 2. 10 个预设点击 / 浮层保持打开并同步 / 持久化 ==');
  for (let i = 0; i < PRESETS.length; i++) {
    const c = PRESETS[i][1];
    await clickSel('#spColor [data-color="' + c + '"]');
    u = await ui();
    const pressed = u.swatches.filter((x) => x.pressed === 'true');
    const st = u.stored ? JSON.parse(u.stored) : null;
    ok(pressed.length === 1 && pressed[0].color === c
      && u.colorHex === c.toUpperCase() && u.customBg === rgbOf(c) && u.customActive === false
      && u.preview.color === c && (!u.viewer || u.viewer.color === c)
      && st && st.bg === 0 && st.edge === 'thin' && st.color === c && st.weight === 400,
      '预设 ' + PRESETS[i][0] + ' ' + c + ': 选中/读数/自定义色块/预览/存储同步',
      JSON.stringify({ pressed, hex: u.colorHex, customBg: u.customBg, pv: u.preview.color, st }));
  }
  u = await ui();
  ok(u.resetDisabled === false, '点过非白预设后恢复默认可点', String(u.resetDisabled));
  await clickSel('#spColor [data-color="#ffffff"]');
  u = await ui();
  ok(u.resetDisabled === true, '调回白色默认后恢复默认重新置灰', String(u.resetDisabled));

  await clickSel('#spColorCustomBtn');
  await sleep(60);
  await clickSel('#spColor [data-color="#ff0000"]');
  await sleep(60);
  u = await ui();
  const hslRed = refHexToHsl('#ff0000');
  ok(u.popHidden === false && u.popExpanded === 'true' && u.swatches.find((x) => x.color === '#ff0000').pressed === 'true',
    '浮层打开时点击行内预设红: 不关闭浮层且预设选中', JSON.stringify([u.popHidden, u.popExpanded]));
  ok(u.curBg === rgbOf('#ff0000') && u.hexInput === '#FF0000' && u.hueValue === String(Math.round(hslRed.h))
    && u.hueText === Math.round(hslRed.h) + '°' && u.fieldValueText === '饱和度 100%, 明度 50%'
    && u.fieldBgImage === fieldGrad(0) && clampRe(100).test(u.dotLeft)
    && clampRe(50).test(u.dotTop),
    '浮层打开时点预设红: 当前色/HEX/色相/色域板/手柄全部同步', JSON.stringify({ cur: u.curBg, hex: u.hexInput, hue: [u.hueValue, u.hueText], field: u.fieldValueText, bg: u.fieldBgImage, dot: [u.dotLeft, u.dotTop] }));
  await clickSel('#spColor [data-color="#1e90ff"]');
  await sleep(60);
  u = await ui();
  const hslBlue = refHexToHsl('#1e90ff');
  ok(u.popHidden === false && u.swatches.find((x) => x.color === '#1e90ff').pressed === 'true'
    && u.hexInput === '#1E90FF' && u.curBg === rgbOf('#1e90ff')
    && u.hueValue === String(Math.round(hslBlue.h)) && u.hueText === Math.round(hslBlue.h) + '°'
    && u.fieldBgImage === fieldGrad(Math.round(hslBlue.h)),
    '浮层打开时点预设蓝: 保持打开且浮层控件同步到蓝', JSON.stringify({ hidden: u.popHidden, hex: u.hexInput, hue: [u.hueValue, u.hueText], bg: u.fieldBgImage }));
  await clickSel('#spColor [data-color="#8a2be2"]');
  await sleep(60);
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.swatches.find((x) => x.color === '#8a2be2').pressed === 'true' && u.colorHex === '#8A2BE2'
    && u.preview.color === '#8a2be2' && u.stored && JSON.parse(u.stored).color === '#8a2be2',
    '预设紫刷新后保持', JSON.stringify({ hex: u.colorHex, stored: u.stored, pv: u.preview.color }));
  await clickSel('#spColor [data-color="#ffffff"]');
  await sleep(40);

  /* ============================================================ 3. 五档边缘 / 背板 / 粗细 */
  console.log('\n== 3. 五档文字边缘 / 背板 / 粗细 ==');
  for (const edge of ['none', 'thin', 'soft', 'combo', 'strong']) {
    await clickSel('#spEdge [data-edge="' + edge + '"]');
    await sleep(40);
    u = await ui();
    const pressed = u.edges.filter((x) => x.pressed === 'true');
    const st = u.stored ? JSON.parse(u.stored) : null;
    ok(pressed.length === 1 && pressed[0].edge === edge
      && u.preview.shadow === EDGE[edge] && (!u.viewer || u.viewer.shadow === EDGE[edge])
      && st && st.edge === edge,
      '边缘 ' + edge + ': 选中/预览/灯箱阴影精确/存储', JSON.stringify({ pressed, pv: u.preview.shadow, viewer: u.viewer ? u.viewer.shadow : null, st }));
    ok((u.resetDisabled === true) === (edge === 'thin'),
      '边缘 ' + edge + ': 恢复默认置灰状态跟随', String(u.resetDisabled));
  }
  ok(EDGE.combo === EDGE.thin + ',' + EDGE.soft, 'combo 精确等于 thin + "," + soft', EDGE.combo);
  await clickSel('#spEdge [data-edge="thin"]');
  await clickSel('#spEdge [data-edge="combo"]');
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.edges.find((x) => x.edge === 'combo').pressed === 'true' && u.preview.shadow === EDGE.combo,
    '边缘 combo 刷新后保持且阴影精确', JSON.stringify([u.preview.shadow]));
  await clickSel('#spEdge [data-edge="thin"]');

  await EV(`(function(){ var el = document.getElementById('spBg'); el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  u = await ui();
  ok(u.bg === '50' && u.bgV === '50%' && u.preview.bg === 'rgba(0,0,0,0.5)' && (!u.viewer || u.viewer.bg === 'rgba(0,0,0,0.5)')
    && u.resetDisabled === false && (!u.stored || JSON.parse(u.stored).bg === 0),
    '背板拖到 50%: 实时预览/读数/解除置灰, input 不落盘', JSON.stringify({ bg: u.bg, pv: u.preview.bg, st: u.stored }));
  await EV(`(function(){ var el = document.getElementById('spBg'); el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  u = await ui();
  ok(u.preview.bg === 'rgba(0,0,0,0)' && u.resetDisabled === true, '背板拖回 0%: 预览透明且恢复默认重新置灰', JSON.stringify([u.preview.bg, u.resetDisabled]));
  await clickSel('#spWeight [data-weight="700"]');
  u = await ui();
  ok(u.weights.find((x) => x.weight === '700').pressed === 'true' && u.preview.weight === '700'
    && (!u.viewer || u.viewer.weight === '700') && u.resetDisabled === false,
    '粗细切到 700: 预览/灯箱/存储/解除置灰', JSON.stringify([u.preview.weight, u.stored]));
  await clickSel('#spWeight [data-weight="400"]');
  u = await ui();
  ok(u.resetDisabled === true && u.preview.weight === '400', '粗细调回 400: 恢复默认重新置灰', JSON.stringify([u.preview.weight, u.resetDisabled]));

  /* ============================================================ 4. 浮层打开/关闭/焦点/主题/样式 */
  console.log('\n== 4. 自定义浮层打开关闭 / Esc 焦点 / 外部点击 / 主题与样式 ==');
  const customRect = await rectOf('#spColorCustomBtn');
  await mouseClick(customRect.left + customRect.width / 2, customRect.top + customRect.height / 2);
  await sleep(120);
  u = await ui();
  const popStyle = JSON.parse(await EV(`(function(){
    var pop = document.getElementById('spColorPop');
    var cs = getComputedStyle(pop);
    var f = document.getElementById('scpField');
    var fs = getComputedStyle(f);
    var dot = document.getElementById('scpFieldDot');
    var hue = document.getElementById('scpH');
    var hs = getComputedStyle(hue);
    var cur = document.getElementById('scpCur');
    var r = pop.getBoundingClientRect();
    var probe = document.createElement('span');
    document.body.appendChild(probe);
    probe.style.background = 'var(--bg2)';
    var wantBg = getComputedStyle(probe).backgroundColor;
    probe.style.background = 'var(--line)';
    var wantLine = getComputedStyle(probe).borderTopColor;
    probe.style.color = 'var(--line)';
    var wantLineC = getComputedStyle(probe).color;
    probe.parentNode.removeChild(probe);
    return JSON.stringify({
      hidden: pop.hidden, role: pop.getAttribute('role'), ariaLabel: pop.getAttribute('aria-label'),
      expanded: document.getElementById('spColorCustomBtn').getAttribute('aria-expanded'),
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      pos: cs.position, width: cs.width, radius: cs.borderRadius, bg: cs.backgroundColor, border: cs.borderTopColor,
      borderW: cs.borderTopWidth, shadow: cs.boxShadow, z: cs.zIndex, wantBg: wantBg, wantLine: wantLineC,
      title: pop.querySelector('.scp-title span').textContent, close: document.getElementById('spColorClose').textContent,
      fieldH: fs.height, fieldRadius: fs.borderRadius, fieldOrigin: fs.backgroundOrigin, fieldClip: fs.backgroundClip,
      fieldRepeat: fs.backgroundRepeat, fieldInlineBg: f.getAttribute('style') || '',
      dotW: getComputedStyle(dot).width, dotH: getComputedStyle(dot).height,
      curW: getComputedStyle(cur).width, curH: getComputedStyle(cur).height,
      hueBg: hs.backgroundImage, hueH: hs.height, hueRadius: hs.borderRadius,
      innerW: window.innerWidth, innerH: window.innerHeight
    });
  })()`));
  ok(u.popHidden === false && u.popExpanded === 'true' && popStyle.role === 'dialog'
    && popStyle.ariaLabel === '自定义字色' && popStyle.title === '自定义字色' && popStyle.close === '关闭',
    '浮层打开: role=dialog / aria-expanded=true / 标题自定义字色 + 关闭', JSON.stringify({ hidden: u.popHidden, exp: u.popExpanded, role: popStyle.role, title: popStyle.title }));
  ok(popStyle.rect.left >= 0 && popStyle.rect.right <= popStyle.innerW && popStyle.rect.top >= 0
    && popStyle.rect.bottom <= popStyle.innerH,
    '桌面 1280x900 浮层完整在视口内 (下方不足时自动上翻)', JSON.stringify(popStyle.rect));
  ok(popStyle.pos === 'absolute' && popStyle.width === '272px' && popStyle.radius === '12px'
    && popStyle.bg === popStyle.wantBg && popStyle.border === popStyle.wantLine && popStyle.borderW === '1px'
    && popStyle.shadow !== 'none',
    '浮层 272px / 12px 圆角 / --bg2 底 / --line 边框 / --shadow', JSON.stringify({ w: popStyle.width, r: popStyle.radius, bg: popStyle.bg, wantBg: popStyle.wantBg, bd: popStyle.border, wantLine: popStyle.wantLine, shadow: popStyle.shadow }));
  ok(popStyle.fieldH === '118px' && popStyle.fieldRadius === '8px'
    && popStyle.fieldOrigin === 'border-box' && popStyle.fieldClip === 'border-box' && popStyle.fieldRepeat === 'no-repeat'
    && popStyle.fieldInlineBg.indexOf('background-image:') >= 0 && !/(^|;)\s*background\s*:/.test(popStyle.fieldInlineBg),
    '色域板 118px / 8px 圆角 / border-box origin+clip / no-repeat, 脚本只写 background-image', JSON.stringify({ h: popStyle.fieldH, r: popStyle.fieldRadius, o: popStyle.fieldOrigin, c: popStyle.fieldClip, rep: popStyle.fieldRepeat, style: popStyle.fieldInlineBg }));
  ok(popStyle.dotW === '15px' && popStyle.dotH === '15px' && popStyle.curW === '28px' && popStyle.curH === '28px',
    '手柄 15px / 当前色圆点 28px', JSON.stringify([popStyle.dotW, popStyle.dotH, popStyle.curW, popStyle.curH]));
  ok(popStyle.hueBg.indexOf('linear-gradient') >= 0 && popStyle.hueBg.indexOf('rgb(255, 0, 0)') >= 0
    && popStyle.hueRadius === '999px' && popStyle.hueH === '18px',
    '色相滑杆为彩虹渐变胶囊 (桌面高 18px)', JSON.stringify({ bg: popStyle.hueBg, r: popStyle.hueRadius, h: popStyle.hueH }));
  ok(/\.scp-slider input\[type=range\]::-webkit-slider-runnable-track\{[^}]*height:8px/.test(CSS_SRC)
    && /\.scp-slider input\[type=range\]::-webkit-slider-thumb\{[^}]*width:16px;height:16px/.test(CSS_SRC),
    '色相轨道高 8px / 手柄 16px (CSS 规则)', '');

  const themeInfo = JSON.parse(await EV(`(function(){
    var root = document.documentElement, prev = root.dataset.theme;
    var pop = document.getElementById('spColorPop');
    var pick = function(th){
      root.dataset.theme = th;
      var c = getComputedStyle(pop);
      var probe = document.createElement('span');
      document.body.appendChild(probe);
      probe.style.background = 'var(--bg2)';
      var bg = getComputedStyle(probe).backgroundColor;
      probe.style.color = 'var(--line)';
      var line = getComputedStyle(probe).color;
      probe.parentNode.removeChild(probe);
      return { bg: c.backgroundColor, wantBg: bg, border: c.borderTopColor, wantLine: line, shadow: c.boxShadow };
    };
    var dark = pick('dark'), light = pick('light');
    root.dataset.theme = prev || 'dark';
    return JSON.stringify({ dark: dark, light: light });
  })()`));
  ok(themeInfo.dark.bg === themeInfo.dark.wantBg && themeInfo.light.bg === themeInfo.light.wantBg
    && themeInfo.dark.border === themeInfo.dark.wantLine && themeInfo.light.border === themeInfo.light.wantLine
    && themeInfo.dark.bg !== themeInfo.light.bg && themeInfo.dark.border !== themeInfo.light.border,
    '浮层底色/边框跟随亮暗主题', JSON.stringify(themeInfo));

  await sendKey('Escape', 'Escape', 27);
  await sleep(100);
  u = await ui();
  ok(u.popHidden === true && u.popExpanded === 'false' && u.activeId === 'spColorCustomBtn'
    && await EV('document.getElementById("setPage").classList.contains("show") === true'),
    'Esc 关闭浮层并把焦点还给触发按钮, 设置页未被误关', JSON.stringify([u.popHidden, u.popExpanded, u.activeId]));

  await clickSel('#spColorCustomBtn');
  await sleep(80);
  const headRect = await rectOf('#spCueH');
  await mouseClick(headRect.left + 10, headRect.top + headRect.height / 2);
  await sleep(100);
  u = await ui();
  ok(u.popHidden === true && u.popExpanded === 'false', '点击浮层外部关闭浮层', JSON.stringify([u.popHidden, u.popExpanded]));

  await clickSel('#spColorCustomBtn');
  await sleep(80);
  const closeRect = await rectOf('#spColorClose');
  await mouseClick(closeRect.left + closeRect.width / 2, closeRect.top + closeRect.height / 2);
  await sleep(80);
  u = await ui();
  ok(u.popHidden === true && u.popExpanded === 'false' && u.activeId === 'spColorCustomBtn',
    '点关闭按钮关闭浮层且焦点回到触发按钮', JSON.stringify([u.popHidden, u.activeId]));
  await clickSel('#spColorCustomBtn');
  await sleep(60);
  await clickSel('#spColorCustomBtn');
  await sleep(60);
  u = await ui();
  ok(u.popHidden === true && u.popExpanded === 'false', '再次点击触发按钮可收起浮层', JSON.stringify([u.popHidden, u.popExpanded]));

  /* 键盘可达与 focus-visible 2px outline */
  await clickSel('#spColorCustomBtn');
  await sleep(80);
  await sendKey('Tab', 'Tab', 9);
  const focusProbe = JSON.parse(await EV(`(function(){
    var out = {};
    var check = function(id){
      var el = document.getElementById(id);
      if (!el) { out[id] = null; return; }
      el.focus();
      var c = getComputedStyle(el);
      out[id] = { ow: c.outlineWidth, os: c.outlineStyle, oc: c.outlineColor, active: document.activeElement === el };
    };
    ['spColorClose','spColorHexInput','scpField','scpH'].forEach(check);
    var b = document.querySelector('#spColor [data-color="#fdd835"]');
    if (b) { b.focus(); var c = getComputedStyle(b); out.swatch = { ow: c.outlineWidth, os: c.outlineStyle, oc: c.outlineColor }; }
    return JSON.stringify(out);
  })()`));
  ok(focusProbe.spColorClose && focusProbe.spColorClose.os === 'solid' && parseFloat(focusProbe.spColorClose.ow) >= 2
    && focusProbe.spColorHexInput && focusProbe.spColorHexInput.os === 'solid' && parseFloat(focusProbe.spColorHexInput.ow) >= 2
    && focusProbe.scpField && focusProbe.scpField.os === 'solid' && parseFloat(focusProbe.scpField.ow) >= 2
    && focusProbe.scpH && focusProbe.scpH.os === 'solid' && parseFloat(focusProbe.scpH.ow) >= 2
    && focusProbe.swatch && focusProbe.swatch.os === 'solid' && parseFloat(focusProbe.swatch.ow) >= 2,
    '浮层按钮/输入/滑杆/色域板/预设均有可见 focus-visible 2px outline', JSON.stringify(focusProbe));
  /* 键盘回车操作预设按钮: 焦点在黄色预设上, 发真实 Enter */
  await EV(`document.querySelector('#spColor [data-color="#fdd835"]').focus(); 1`);
  await pressEnter();
  await sleep(60);
  u = await ui();
  ok(u.swatches.find((x) => x.color === '#fdd835').pressed === 'true' && u.preview.color === '#fdd835',
    '键盘 Enter 可操作预设按钮', JSON.stringify({ hex: u.colorHex, pv: u.preview.color }));
  /* 恢复白色并关闭浮层, 准备下一节 */
  await clickSel('#spColor [data-color="#ffffff"]');
  await clickSel('#spColorClose');
  await sleep(60);

  /* ============================================================ 5. 自定义调色交互 */
  console.log('\n== 5. 色域板拖动 / pointercancel / 方向键 / 色相 / HEX / 纯黑 ==');
  await clickSel('#spColor [data-color="#ff0000"]');
  await sleep(40);
  await clickSel('#spColorCustomBtn');
  await sleep(100);
  const redDot = JSON.parse(await EV(`(function(){
    var f = document.getElementById('scpField').getBoundingClientRect();
    var d = document.getElementById('scpFieldDot').getBoundingClientRect();
    var st = document.getElementById('scpFieldDot').style;
    return JSON.stringify({ fl: f.left, fr: f.right, ft: f.top, fb: f.bottom, dl: d.left, dr: d.right, dt: d.top, db: d.bottom, left: st.left, top: st.top });
  })()`));
  ok(redDot.dl >= redDot.fl - 0.5 && redDot.dr <= redDot.fr + 0.5 && clampRe(100).test(redDot.left) && clampRe(50).test(redDot.top),
    '饱和度 100% 时手柄贴右边完整显示 (clamp)', JSON.stringify(redDot));
  let fieldRect = await rectOf('#scpField');
  const startPt = { x: fieldRect.left + fieldRect.width * 0.15, y: fieldRect.top + fieldRect.height * 0.85 };
  const midPt = { x: fieldRect.left + fieldRect.width * 0.40, y: fieldRect.top + fieldRect.height * 0.60 };
  const endPt = { x: fieldRect.left + fieldRect.width * 0.30, y: fieldRect.top + fieldRect.height * 0.25 };
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startPt.x, y: startPt.y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: startPt.x, y: startPt.y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(40);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: midPt.x, y: midPt.y, button: 'left', buttons: 1 });
  await sleep(40);
  const midState = await ui();
  const midExpected = refHslToHex(0, 40, 40);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: endPt.x, y: endPt.y, button: 'left', buttons: 1 });
  await sleep(40);
  const dragState = await ui();
  const dragExpected = refHslToHex(0, 30, 75);
  const storedDuringDrag = dragState.stored ? JSON.parse(dragState.stored).color : null;
  const recentDuringDrag = dragState.recentRaw;
  ok(dragState.preview.color === dragExpected && dragState.hexInput === dragExpected.toUpperCase()
    && dragState.colorHex === dragExpected.toUpperCase() && dragState.swatches.every((x) => x.pressed === 'false')
    && dragState.customActive === true,
    '色域板拖动实时更新预览/HEX/无预设选中', JSON.stringify({ expect: dragExpected, pv: dragState.preview.color, hex: dragState.hexInput, active: dragState.customActive }));
  ok(midState.preview.color === midExpected, '拖动中间位置按饱和度/明度实时算色', JSON.stringify({ expect: midExpected, got: midState.preview.color }));
  ok(storedDuringDrag === '#ff0000' && recentDuringDrag === null,
    '拖动过程中不写 localStorage 也不记录最近使用', JSON.stringify({ storedDuringDrag, recentDuringDrag }));
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: endPt.x, y: endPt.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(80);
  u = await ui();
  ok(u.stored && JSON.parse(u.stored).color === dragExpected && u.recentRaw === JSON.stringify([dragExpected])
    && u.recentHidden === false && u.recentBtns.length === 1 && u.recentBtns[0].color === dragExpected
    && u.recentBtns[0].pressed === 'true',
    'pointerup 保存最终色并记录最近使用一次', JSON.stringify({ stored: u.stored, recent: u.recentRaw, btns: u.recentBtns }));

  /* pointercancel 提交 (最近使用行刚显示会改变上翻浮层高度, 重取色域板位置) */
  fieldRect = await rectOf('#scpField');
  const c1 = { x: fieldRect.left + fieldRect.width * 0.60, y: fieldRect.top + fieldRect.height * 0.60 };
  const c2 = { x: fieldRect.left + fieldRect.width * 0.70, y: fieldRect.top + fieldRect.height * 0.50 };
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c1.x, y: c1.y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: c1.x, y: c1.y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(30);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x, y: c2.y, button: 'left', buttons: 1 });
  await sleep(30);
  await EV(`(function(){ var f = document.getElementById('scpField'); f.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1, clientX: ${c2.x}, clientY: ${c2.y} })); return true; })()`);
  await sleep(80);
  u = await ui();
  const cancelExpected = refHslToHex(0, 70, 50);
  ok(u.preview.color === cancelExpected && u.stored && JSON.parse(u.stored).color === cancelExpected
    && u.recentRaw === JSON.stringify([cancelExpected, dragExpected]),
    'pointercancel 提交当前色并记录最近使用 (最新在前)', JSON.stringify({ expect: cancelExpected, pv: u.preview.color, stored: u.stored, recent: u.recentRaw }));
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c2.x, y: c2.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(40);

  /* 纯黑: 拖到底边之外, y 夹到 1 -> 明度 0 */
  fieldRect = await rectOf('#scpField');
  const blkStart = { x: fieldRect.left + fieldRect.width * 0.5, y: fieldRect.top + fieldRect.height * 0.5 };
  const blkEnd = { x: fieldRect.left + fieldRect.width * 0.5, y: fieldRect.bottom + 30 };
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blkStart.x, y: blkStart.y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: blkStart.x, y: blkStart.y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(30);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blkEnd.x, y: blkEnd.y, button: 'left', buttons: 1 });
  await sleep(30);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: blkEnd.x, y: blkEnd.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(80);
  u = await ui();
  const dotInfo = JSON.parse(await EV(`(function(){
    var f = document.getElementById('scpField').getBoundingClientRect();
    var d = document.getElementById('scpFieldDot').getBoundingClientRect();
    return JSON.stringify({ fl: f.left, ft: f.top, fr: f.right, fb: f.bottom, dl: d.left, dt: d.top, dr: d.right, db: d.bottom,
      leftStyle: document.getElementById('scpFieldDot').style.left, topStyle: document.getElementById('scpFieldDot').style.top });
  })()`));
  ok(u.preview.color === '#000000' && u.hexInput === '#000000' && u.colorHex === '#000000'
    && u.stored && JSON.parse(u.stored).color === '#000000' && u.swatches.every((x) => x.pressed === 'false')
    && u.recentBtns[0].color === '#000000',
    '色域板底边可选纯黑 #000000 且无预设选中/最近使用记录', JSON.stringify({ pv: u.preview.color, hex: u.hexInput, stored: u.stored, recent: u.recentRaw }));
  ok(dotInfo.dl >= dotInfo.fl - 0.5 && dotInfo.dr <= dotInfo.fr + 0.5 && dotInfo.dt >= dotInfo.ft - 0.5
    && dotInfo.db <= dotInfo.fb + 0.5 && clampRe(100).test(dotInfo.topStyle),
    '明度 0% 时手柄贴底边完整显示 (clamp 不裁切)', JSON.stringify(dotInfo));

  /* 方向键: 默认步进 2, Shift 步进 10, 每次保存, 失焦记录一次 */
  await clickSel('#spColor [data-color="#ff0000"]');
  await sleep(40);
  const recentBeforeKeys = (await ui()).recentRaw;
  await EV(`document.getElementById('scpField').focus(); 1`);
  await sendKey('ArrowLeft', 'ArrowLeft', 37);
  await sleep(50);
  u = await ui();
  const k1 = refHslToHex(0, 98, 50);
  ok(u.preview.color === k1 && u.stored && JSON.parse(u.stored).color === k1 && u.recentRaw === recentBeforeKeys,
    '方向键左: 饱和度 -2 并逐次保存, 失焦前不记最近使用', JSON.stringify({ expect: k1, pv: u.preview.color, stored: u.stored, recent: u.recentRaw }));
  await sendKey('ArrowDown', 'ArrowDown', 40, 8);
  await sleep(50);
  u = await ui();
  const k2 = refHslToHex(0, 98, 40);
  ok(u.preview.color === k2 && u.stored && JSON.parse(u.stored).color === k2,
    'Shift+方向键下: 明度 -10', JSON.stringify({ expect: k2, pv: u.preview.color, stored: u.stored }));
  await sendKey('ArrowRight', 'ArrowRight', 39);
  await sendKey('ArrowUp', 'ArrowUp', 38);
  await sleep(50);
  u = await ui();
  const k4 = refHslToHex(0, 100, 42);
  ok(u.preview.color === k4 && u.stored && JSON.parse(u.stored).color === k4 && u.recentRaw === recentBeforeKeys,
    '方向键右/上: 饱和度 +2 / 明度 +2 且仍不记最近使用', JSON.stringify({ expect: k4, pv: u.preview.color, recent: u.recentRaw }));
  await EV(`document.getElementById('spColorHexInput').focus(); 1`);
  await sleep(60);
  u = await ui();
  ok(u.recentRaw === JSON.stringify([k4].concat(JSON.parse(recentBeforeKeys || '[]')).slice(0, 6))
    && u.recentBtns[0].color === k4 && u.recentBtns.filter((x) => x.color === k4).length === 1
    && !u.recentBtns.some((x) => [k1, k2].includes(x.color)),
    '色域板键盘调整失焦后只记录最终色一次 (不记中间值)', JSON.stringify({ recent: u.recentRaw, k4 }));
  await EV(`document.getElementById('scpField').focus(); 1`);
  await EV(`document.getElementById('spColorClose').focus(); 1`);
  await sleep(50);
  u = await ui();
  ok(u.recentRaw === JSON.stringify([k4].concat(JSON.parse(recentBeforeKeys || '[]')).slice(0, 6)),
    '无键盘调整的失焦不重复记录最近使用', u.recentRaw);

  /* 色相滑杆 input 不保存, change 保存并记录 */
  await clickSel('#spColor [data-color="#ff0000"]');
  await sleep(40);
  u = await ui();
  const recentBeforeHue = u.recentRaw;
  const storedBeforeHue = u.stored;
  await EV(`(function(){ var h = document.getElementById('scpH'); h.value = '120'; h.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(50);
  u = await ui();
  const hueExpected = refHslToHex(120, 100, 50);
  ok(u.preview.color === hueExpected && u.hexInput === '#00FF00' && u.hueText === '120°'
    && u.fieldBgImage === fieldGrad(120) && u.stored === storedBeforeHue && u.recentRaw === recentBeforeHue,
    '色相 input: 实时改色/色域板/读数, 不落盘不记最近使用', JSON.stringify({ expect: hueExpected, pv: u.preview.color, hex: u.hexInput, hue: u.hueText, stored: u.stored }));
  await EV(`(function(){ var h = document.getElementById('scpH'); h.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sleep(50);
  u = await ui();
  ok(u.stored && JSON.parse(u.stored).color === hueExpected && u.recentRaw === JSON.stringify([hueExpected].concat(JSON.parse(recentBeforeHue || '[]')).slice(0, 6)),
    '色相 change: 保存颜色并记录最近使用', JSON.stringify({ stored: u.stored, recent: u.recentRaw }));

  /* HEX 输入: 合法实时/change 归一保存, 省略 #, 非法 .bad 回退, Enter 失焦, 预设色不记录 */
  const storedBeforeHex = (await ui()).stored;
  const recentBeforeHex = (await ui()).recentRaw;
  await setHex('#123456', 'input');
  await sleep(50);
  u = await ui();
  const hsl123 = refHexToHsl('#123456');
  ok(u.preview.color === '#123456' && u.hexInput === '#123456' && u.curBg === rgbOf('#123456')
    && u.hueValue === String(Math.round(hsl123.h)) && u.fieldBgImage === fieldGrad(Math.round(hsl123.h))
    && u.stored === storedBeforeHex && u.recentRaw === recentBeforeHex,
    'HEX 合法 input: 实时更新预览/浮层/色域板, 不落盘不记最近使用', JSON.stringify({ pv: u.preview.color, hex: u.hexInput, hue: u.hueValue, stored: u.stored }));
  await setHex('#123456', 'change');
  await sleep(50);
  u = await ui();
  ok(u.hexInput === '#123456' && u.stored && JSON.parse(u.stored).color === '#123456'
    && u.recentRaw === JSON.stringify(['#123456'].concat(JSON.parse(recentBeforeHex || '[]')).slice(0, 6)),
    'HEX change: 归一保存并记录最近使用', JSON.stringify({ hex: u.hexInput, stored: u.stored, recent: u.recentRaw }));
  await setHex('ABCDEF', 'input');
  await sleep(40);
  u = await ui();
  ok(u.preview.color === '#abcdef' && u.hexInput === 'ABCDEF', 'HEX 允许省略 # 并实时生效', JSON.stringify([u.preview.color, u.hexInput]));
  await setHex('ABCDEF', 'change');
  await sleep(40);
  u = await ui();
  ok(u.hexInput === '#ABCDEF' && u.stored && JSON.parse(u.stored).color === '#abcdef' && u.recentBtns[0].color === '#abcdef',
    'HEX change 归一为大写显示/小写存储', JSON.stringify([u.hexInput, u.stored]));
  const storedBeforeBad = u.stored;
  const recentBeforeBad = u.recentRaw;
  await setHex('#12ZZ34', 'input');
  await sleep(40);
  u = await ui();
  ok(u.hexBad === true && u.preview.color === '#abcdef' && u.stored === storedBeforeBad && u.recentRaw === recentBeforeBad,
    'HEX 非法 input: .bad 警告且不改颜色/不保存/不记最近使用', JSON.stringify({ bad: u.hexBad, pv: u.preview.color, stored: u.stored }));
  await setHex('#12ZZ34', 'change');
  await sleep(40);
  u = await ui();
  ok(u.hexBad === false && u.hexInput === '#ABCDEF' && u.preview.color === '#abcdef' && u.stored === storedBeforeBad && u.recentRaw === recentBeforeBad,
    'HEX 非法 change/失焦: 回退当前色并移除警告', JSON.stringify({ bad: u.hexBad, hex: u.hexInput, pv: u.preview.color }));

  await EV(`(function(){ var inp = document.getElementById('spColorHexInput'); inp.focus(); inp.value = '#654321'; inp.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(40);
  await pressEnter();
  await sleep(80);
  u = await ui();
  ok(u.activeId !== 'spColorHexInput' && u.hexInput === '#654321' && u.stored && JSON.parse(u.stored).color === '#654321'
    && u.recentBtns[0].color === '#654321',
    'HEX Enter: 触发失焦提交, 归一显示并保存/记最近使用', JSON.stringify({ active: u.activeId, hex: u.hexInput, stored: u.stored }));
  const recentBeforePresetHex = u.recentRaw;
  await setHex('#ff0000', 'change');
  await sleep(40);
  u = await ui();
  ok(u.preview.color === '#ff0000' && u.stored && JSON.parse(u.stored).color === '#ff0000'
    && u.recentRaw === recentBeforePresetHex && u.recentBtns.every((x) => x.color !== '#ff0000'),
    'HEX 输入预设色: 应用并保存但不记录最近使用', JSON.stringify({ pv: u.preview.color, recent: u.recentRaw }));

  /* 最近使用点击: 置顶且浮层保持打开 */
  const beforeRecentClick = (await ui()).recentBtns.map((x) => x.color);
  ok(beforeRecentClick.length >= 2, '最近使用已有至少两个自定义色可供点击', JSON.stringify(beforeRecentClick));
  const pickRecent = beforeRecentClick[beforeRecentClick.length - 1];
  const recentRect = await rectOf('#scpRecentList button[data-recent="' + pickRecent + '"]');
  await mouseClick(recentRect.left + recentRect.width / 2, recentRect.top + recentRect.height / 2);
  await sleep(80);
  u = await ui();
  ok(u.preview.color === pickRecent && u.stored && JSON.parse(u.stored).color === pickRecent
    && u.popHidden === false && u.popExpanded === 'true' && u.hexInput === pickRecent.toUpperCase()
    && u.recentBtns[0].color === pickRecent && u.recentBtns[0].pressed === 'true'
    && u.recentBtns.filter((x) => x.color === pickRecent).length === 1,
    '点击最近色: 应用/置顶/保存且浮层保持打开', JSON.stringify({ pick: pickRecent, pv: u.preview.color, recent: u.recentRaw, hidden: u.popHidden }));
  const activeRecent = JSON.parse(await EV(`(function(){
    var a = document.activeElement;
    return JSON.stringify({ tag: a ? a.tagName : '', recent: a && a.dataset ? (a.dataset.recent || '') : '',
      pressed: a ? a.getAttribute('aria-pressed') : '', inList: !!(a && a.closest && a.closest('#scpRecentList')) });
  })()`));
  ok(activeRecent.recent === pickRecent && activeRecent.inList === true && activeRecent.pressed === 'true'
    && activeRecent.tag === 'BUTTON',
    '点击最近色后焦点落在重建后的同名最近色按钮', JSON.stringify(activeRecent));
  const secondRecent = u.recentBtns[1].color;
  await EV(`(function(){ var b = document.querySelector('#scpRecentList button[data-recent="${secondRecent}"]'); if (b) b.focus(); return !!b; })()`);
  await pressEnter();
  await sleep(80);
  const kbRecent = JSON.parse(await EV(`(function(){
    var a = document.activeElement;
    return JSON.stringify({ recent: a && a.dataset ? (a.dataset.recent || '') : '', inList: !!(a && a.closest && a.closest('#scpRecentList')),
      pressed: a ? a.getAttribute('aria-pressed') : '', hidden: document.getElementById('spColorPop').hidden,
      hex: document.getElementById('spColorHex').textContent });
  })()`));
  ok(kbRecent.recent === secondRecent && kbRecent.inList === true && kbRecent.pressed === 'true'
    && kbRecent.hidden === false && kbRecent.hex === secondRecent.toUpperCase(),
    '键盘 Enter 激活最近色后焦点随重建按钮保留且浮层保持打开', JSON.stringify(kbRecent));

  /* 去重 + 上限 6 + 最新在前 */
  const seq = ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777'];
  for (const c of seq) { await setHex(c, 'change'); await sleep(20); }
  u = await ui();
  ok(u.recentRaw === JSON.stringify(['#777777', '#666666', '#555555', '#444444', '#333333', '#222222'])
    && u.recentBtns.length === 6 && u.recentBtns[0].color === '#777777',
    '最近使用上限 6 个, 最新在前, 超出淘汰最旧', u.recentRaw);
  await setHex('#333333', 'change');
  await sleep(30);
  u = await ui();
  ok(u.recentRaw === JSON.stringify(['#333333', '#777777', '#666666', '#555555', '#444444', '#222222'])
    && u.recentBtns.length === 6,
    '最近使用去重并置顶 (再次输入已有自定义色)', u.recentRaw);
  await clickSel('#spColorClose');
  await sleep(40);
  await reloadReady(READY_SETTINGS);
  await clickSel('#spColorCustomBtn');
  await sleep(80);
  u = await ui();
  ok(u.recentRaw === JSON.stringify(['#333333', '#777777', '#666666', '#555555', '#444444', '#222222'])
    && u.recentBtns.length === 6 && u.recentHidden === false,
    '刷新后最近使用保持 (6 个, 顺序不变)', JSON.stringify([u.recentRaw, u.recentBtns.length]));
  await clickSel('#spColorClose');

  /* 损坏存储过滤 */
  const badRecent = JSON.stringify(['#AABBCC', 'bad', '#ff0000', '#aabbcc', '#112233', '#ffffff', '#445566', '#778899', '#abcdef', '#123456', 12, null, '#12345']);
  await seed(JSON.stringify(DEF), badRecent);
  await reloadReady(READY_SETTINGS);
  await clickSel('#spColorCustomBtn');
  await sleep(80);
  u = await ui();
  const wantFiltered = ['#aabbcc', '#112233', '#445566', '#778899', '#abcdef', '#123456'];
  ok(u.recentBtns.length === 6 && JSON.stringify(u.recentBtns.map((x) => x.color)) === JSON.stringify(wantFiltered)
    && u.recentHidden === false,
    '损坏/重复/预设/大写/超长最近使用存储读取过滤为 6 个合法非预设色', JSON.stringify(u.recentBtns.map((x) => x.color)));
  await clickSel('#spColorClose');
  await seed(JSON.stringify(DEF), '{}');
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.recentHidden === true && u.recentBtns.length === 0, '最近使用非数组存储回落空态隐藏', JSON.stringify([u.recentHidden, u.recentBtns.length]));
  await seed(JSON.stringify(DEF), 'not-json');
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.recentHidden === true && u.recentBtns.length === 0, '最近使用损坏 JSON 回落空态隐藏', JSON.stringify([u.recentHidden, u.recentBtns.length]));

  /* 旧标识符迁移与旧默认不强制迁移 */
  console.log('\n== 6. 旧标识符迁移 / 旧默认 75+soft 不强制迁移 ==');
  for (const token of Object.keys(LEGACY)) {
    const want = LEGACY[token];
    await seed(JSON.stringify({ bg: 0, edge: 'thin', color: token, weight: 400 }), null);
    await reloadReady(READY_SETTINGS);
    u = await ui();
    const whiteSel = token === 'white';
    ok(u.preview.color === want && (!u.viewer || u.viewer.color === want) && u.colorHex === want.toUpperCase()
      && u.customBg === rgbOf(want)
      && (whiteSel ? u.swatches[8].pressed === 'true' && u.swatches.filter((x) => x.pressed === 'true').length === 1
        : u.swatches.every((x) => x.pressed === 'false') && u.customActive === true),
      '旧 token ' + token + ' 迁移为 ' + want + ' 且预览/灯箱/选中态正确',
      JSON.stringify({ pv: u.preview.color, hex: u.colorHex, pressed: u.swatches.filter((x) => x.pressed === 'true'), active: u.customActive }));
    ok(u.recentHidden === true && u.recentBtns.length === 0, '旧 token ' + token + ' 迁移不记录最近使用', u.recentRaw);
  }
  await seed(JSON.stringify({ bg: 0, edge: 'thin', color: 'yellow', weight: 400 }), null);
  await reloadReady(READY_SETTINGS);
  await nav(BASE, READY_HOME);
  u = await ui();
  ok(u.viewer && u.viewer.color === '#ffe066' && u.viewer.shadow === EDGE.thin && u.preview.color === '#ffe066',
    '旧 token yellow 在主页灯箱同样生效 (#ffe066)', JSON.stringify(u.viewer));
  await nav(BASE + 'settings', READY_SETTINGS);
  await seed(JSON.stringify({ bg: 25, edge: 'combo', color: '#123456', weight: 700 }), null);
  await reloadReady(READY_SETTINGS);
  await nav(BASE, READY_HOME);
  u = await ui();
  ok(u.viewer && u.viewer.bg === 'rgba(0,0,0,0.25)' && u.viewer.color === '#123456'
    && u.viewer.weight === '700' && u.viewer.shadow === EDGE.combo && u.preview.shadow === EDGE.combo,
    '已保存的自定义样式在主页灯箱生效', JSON.stringify(u.viewer));
  await nav(BASE + 'settings', READY_SETTINGS);
  const oldDefault = { bg: 75, edge: 'soft', color: 'white', weight: 400 };
  await seed(JSON.stringify(oldDefault), null);
  await reloadReady(READY_SETTINGS);
  u = await ui();
  ok(u.bg === '75' && u.bgV === '75%' && u.edges.find((x) => x.edge === 'soft').pressed === 'true'
    && u.colorHex === '#FFFFFF' && u.preview.bg === 'rgba(0,0,0,0.75)' && u.preview.shadow === EDGE.soft
    && u.preview.color === '#ffffff' && (!u.viewer || u.viewer.bg === 'rgba(0,0,0,0.75)') && u.resetDisabled === false,
    '旧默认 75/soft/white: 保持原样显示与生效, 恢复默认可用',
    JSON.stringify({ bg: u.bg, edge: u.edges.filter((x) => x.pressed === 'true'), pv: u.preview, reset: u.resetDisabled }));
  ok(u.stored === JSON.stringify(oldDefault), '旧默认存档不被强制改写 (仍为 75/soft/white)', u.stored);
  await clickSel('#spColor [data-color="#ff0000"]');
  await sleep(40);
  u = await ui();
  ok(JSON.parse(u.stored).color === '#ff0000' && u.stored.indexOf('"white"') < 0,
    '旧存档发生保存后 color 以 #rrggbb 写入, 不再写旧标识符', u.stored);

  /* 原型链继承键: CUE_LEGACY_COLORS / CUE_EDGE 只接受自有键, 损坏值回落默认且不抛错. */
  console.log('\n== 6b. 损坏存档原型链键回落 (constructor / __proto__ / toString) ==');
  const excBefore = pageExcs.length;
  const conBefore = consoleErrs.length;
  const protoKeys = ['constructor', '__proto__', 'toString'];
  for (const bad of protoKeys) {
    await seed(JSON.stringify({ bg: 0, edge: 'thin', color: bad, weight: 400 }), null);
    await reloadReady(READY_SETTINGS);
    u = await ui();
    const shown = await EV('document.getElementById("setPage").classList.contains("show") === true');
    ok(shown === true && u.preview.color === '#ffffff' && u.preview.shadow === EDGE.thin
      && u.colorHex === '#FFFFFF' && u.customBg === 'rgb(255, 255, 255)' && u.customActive === false
      && u.swatches[8].pressed === 'true' && u.swatches.filter((x) => x.pressed === 'true').length === 1
      && u.edges.find((x) => x.edge === 'thin').pressed === 'true' && u.edges.filter((x) => x.pressed === 'true').length === 1
      && u.resetDisabled === true && u.stored === JSON.stringify({ bg: 0, edge: 'thin', color: bad, weight: 400 }),
      '损坏存档 color=' + bad + ': 设置页正常打开, 回落 #ffffff, 白色预设选中且恢复默认置灰',
      JSON.stringify({ shown, pv: u.preview, hex: u.colorHex, pressed: u.swatches.filter((x) => x.pressed === 'true'), reset: u.resetDisabled }));
  }
  for (const bad of protoKeys) {
    await seed(JSON.stringify({ bg: 0, edge: bad, color: '#ffffff', weight: 400 }), null);
    await reloadReady(READY_SETTINGS);
    u = await ui();
    const shown = await EV('document.getElementById("setPage").classList.contains("show") === true');
    ok(shown === true && u.preview.shadow === EDGE.thin && u.preview.color === '#ffffff'
      && u.edges.find((x) => x.edge === 'thin').pressed === 'true' && u.edges.filter((x) => x.pressed === 'true').length === 1
      && u.swatches[8].pressed === 'true' && u.resetDisabled === true
      && u.stored === JSON.stringify({ bg: 0, edge: bad, color: '#ffffff', weight: 400 }),
      '损坏存档 edge=' + bad + ': 设置页正常打开, 回落 thin, 预设选中正常且恢复默认置灰',
      JSON.stringify({ shown, pv: u.preview, edges: u.edges.filter((x) => x.pressed === 'true'), reset: u.resetDisabled }));
  }
  const errsAfterProto = JSON.parse(await EV('JSON.stringify(window.__cueErrs || [])'));
  ok(errsAfterProto.length === 0 && pageExcs.length === excBefore && consoleErrs.length === conBefore,
    '损坏存档原型链键用例无 JS 异常 / 未处理拒绝 / console error',
    JSON.stringify({ errsAfterProto, pageExcs: pageExcs.slice(excBefore), consoleErrs: consoleErrs.slice(conBefore) }));

  /* ============================================================ 7. 恢复默认 */
  console.log('\n== 7. 恢复默认确认文案 / 四项回默认 / 最近使用保留 ==');
  await seed(JSON.stringify(oldDefault), null);
  await reloadReady(READY_SETTINGS);
  await clickSel('#spReset');
  await sleep(120);
  await clickSel('#spAskOk');
  await sleep(180);
  u = await ui();
  ok(u.stored === JSON.stringify(DEF) && u.bg === '0' && u.edges.find((x) => x.edge === 'thin').pressed === 'true'
    && u.preview.shadow === EDGE.thin && u.preview.bg === 'rgba(0,0,0,0)' && u.resetDisabled === true,
    '旧默认 75/soft/white 只有经恢复默认才切到新默认', JSON.stringify({ stored: u.stored, bg: u.bg, pv: u.preview }));
  await seed(JSON.stringify({ bg: 0, edge: 'thin', color: '#2a7fff', weight: 400 }), JSON.stringify(['#2a7fff', '#123456']));
  await reloadReady(READY_SETTINGS);
  await EV(`(function(){ var el = document.getElementById('spBg'); el.value = '35'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await clickSel('#spEdge [data-edge="combo"]');
  await clickSel('#spWeight [data-weight="700"]');
  await sleep(40);
  await clickSel('#spColorCustomBtn');
  await sleep(80);
  const recentBeforeReset = (await ui()).recentRaw;
  await clickSel('#spReset');
  await sleep(120);
  const ask = JSON.parse(await EV(`(function(){
    var a = document.getElementById('spAsk');
    return JSON.stringify({ hidden: a ? a.hidden : null, title: (document.getElementById('spAskTitleTxt') || {}).textContent || '',
      body: (document.getElementById('spAskForm') || {}).textContent || '', ok: (document.getElementById('spAskOk') || {}).textContent || '' });
  })()`));
  ok(ask.hidden === false && ask.title === '恢复默认'
    && ask.body.indexOf('背板 / 字色 / 文字边缘 / 粗细 四项全部回到默认') >= 0 && ask.ok === '恢复',
    '恢复默认确认文案含 背板 / 字色 / 文字边缘 / 粗细 四项全部回到默认', JSON.stringify(ask));
  await clickSel('#spAskOk');
  await sleep(200);
  u = await ui();
  ok(u.bg === '0' && u.bgV === '0%' && u.edges.find((x) => x.edge === 'thin').pressed === 'true'
    && u.colorHex === '#FFFFFF' && u.swatches[8].pressed === 'true' && u.customBg === 'rgb(255, 255, 255)'
    && u.customActive === false && u.weights.find((x) => x.weight === '400').pressed === 'true'
    && u.preview.bg === 'rgba(0,0,0,0)' && u.preview.color === '#ffffff' && u.preview.weight === '400'
    && u.preview.shadow === EDGE.thin && u.resetDisabled === true,
    '确认后四项回到新默认且恢复默认重新置灰', JSON.stringify({ bg: u.bg, hex: u.colorHex, pv: u.preview, reset: u.resetDisabled }));
  ok(u.stored === JSON.stringify(DEF), '恢复默认写入新默认存档 (小写 #ffffff)', u.stored);
  ok(u.popHidden === true && u.popExpanded === 'false', '恢复默认后浮层关闭', JSON.stringify([u.popHidden, u.popExpanded]));
  ok(u.recentRaw === recentBeforeReset && u.recentBtns.length === 2 && u.recentBtns[0].color === '#2a7fff',
    '恢复默认不清空最近使用', JSON.stringify({ before: recentBeforeReset, after: u.recentRaw }));
  const ann = await EV('(document.getElementById("srAnnounce") || {}).textContent || ""');
  ok(ann.indexOf('字幕样式已恢复默认') >= 0, '恢复默认广播文案协调', ann);
  await clickSel('#spColorCustomBtn');
  await sleep(60);
  await EV('clearCueRecent(); 1');
  await sleep(40);
  u = await ui();
  ok(u.recentRaw === null && u.recentHidden === true && u.recentBtns.length === 0 && u.popHidden === false,
    '清空最近使用: 删除独立键并隐藏整行', JSON.stringify([u.recentRaw, u.recentHidden, u.recentBtns.length]));
  await clickSel('#spColorClose');

  /* ============================================================ 8. 布局: 桌面与窄视口 */
  console.log('\n== 8. 布局: 桌面单行 / 窄视口 5+5 / 五档不裁切 / 浮层与最近使用不溢出 ==');
  await seed(JSON.stringify({ bg: 0, edge: 'combo', color: '#00aabb', weight: 400 }),
    JSON.stringify(['#123456', '#654321', '#abcdef', '#2a7fff', '#111111', '#222222']));
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await reloadReady(READY_SETTINGS);
  const layoutProbe = async () => JSON.parse(await EV(`(function(){
    var q = function(id){ return document.getElementById(id); };
    var rect = function(el){ var r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    var sw = [].slice.call(document.querySelectorAll('#spColor [data-color]'));
    var swBox = q('spColor');
    var custom = q('spColorCustomBtn');
    var hexOut = q('spColorHex');
    var row = q('spColor').closest('.sp-row');
    var edgeRow = q('spEdge').closest('.sp-row');
    var edges = [].slice.call(document.querySelectorAll('#spEdge [data-edge]'));
    var cue = q('spCue');
    var pop = q('spColorPop');
    var field = q('scpField');
    var hue = q('scpH');
    var recent = q('scpRecent');
    var rbtns = [].slice.call(document.querySelectorAll('#scpRecentList button'));
    var r = row.getBoundingClientRect();
    var er = edgeRow.getBoundingClientRect();
    var pr = pop.hidden ? null : pop.getBoundingClientRect();
    var fr = field.getBoundingClientRect();
    var csPop = getComputedStyle(pop);
    return JSON.stringify({
      innerW: window.innerWidth, innerH: window.innerHeight,
      docScrollW: document.documentElement.scrollWidth,
      cue: { cw: cue.clientWidth, sw: cue.scrollWidth, rect: rect(cue) },
      row: { cw: row.clientWidth, sw: row.scrollWidth, rect: rect(row) },
      swBox: { display: getComputedStyle(swBox).display, cols: getComputedStyle(swBox).gridTemplateColumns, rect: rect(swBox), sw: swBox.scrollWidth, cw: swBox.clientWidth },
      sw: sw.map(function(b){ var x = rect(b); var cs = getComputedStyle(b); var af = getComputedStyle(b, '::after'); return { c: b.dataset.color, l: x.l, t: x.t, r: x.r, b: x.b, w: x.w, h: x.h, pos: cs.position, afW: af.width, afH: af.height, afContent: af.content }; }),
      custom: rect(custom), hexOut: rect(hexOut), customActive: custom.classList.contains('active'),
      edgeRow: { cw: edgeRow.clientWidth, sw: edgeRow.scrollWidth, rect: rect(edgeRow) },
      edges: edges.map(function(b){ var x = rect(b); var cs = getComputedStyle(b); return { e: b.dataset.edge, label: b.textContent.trim(), l: x.l, t: x.t, r: x.r, b: x.b, w: x.w, h: x.h, sw: b.scrollWidth, cw: b.clientWidth, ws: cs.whiteSpace }; }),
      pop: pr ? { l: pr.left, t: pr.top, r: pr.right, b: pr.bottom, w: pr.width, h: pr.height, pos: csPop.position, radius: csPop.borderRadius, bottom: csPop.bottom, bg: csPop.backgroundColor, sw: pop.scrollWidth, cw: pop.clientWidth } : null,
      field: { h: fr.height, w: fr.width },
      hueH: getComputedStyle(hue).height,
      recent: { hidden: recent.hidden, display: getComputedStyle(recent).display, rect: rect(recent), sw: recent.scrollWidth, cw: recent.clientWidth },
      rbtns: rbtns.map(function(b){ var x = rect(b); return { c: b.dataset.recent, l: x.l, t: x.t, r: x.r, b: x.b, w: x.w, h: x.h }; })
    });
  })()`));

  let lp = await layoutProbe();
  const deskSw = lp.sw;
  ok(lp.swBox.display === 'flex' && deskSw.every((x) => Math.abs(x.t - deskSw[0].t) < 1 && x.w === 26 && x.h === 26),
    '桌面 1280: 10 个预设单行排列且视觉 26px', JSON.stringify({ display: lp.swBox.display, tops: deskSw.map((x) => x.t), sizes: deskSw.map((x) => [x.w, x.h]) }));
  ok(lp.row.sw <= lp.row.cw + 1 && lp.cue.sw <= lp.cue.cw + 1 && lp.docScrollW <= lp.innerW,
    '桌面 1280: 字色行/分区/文档无横向溢出', JSON.stringify({ row: [lp.row.cw, lp.row.sw], cue: [lp.cue.cw, lp.cue.sw], doc: [lp.docScrollW, lp.innerW] }));
  ok(lp.customActive === true && lp.custom.l >= lp.swBox.rect.r - 0.5 && lp.hexOut.l >= lp.custom.r - 0.5
    && lp.hexOut.r <= lp.row.rect.r + 0.5,
    '桌面 1280: 自定义色块与 HEX 读数在预设右侧同排且不溢出', JSON.stringify({ custom: lp.custom, hex: lp.hexOut, swBox: lp.swBox.rect, row: lp.row.rect }));
  ok(lp.edges.length === 5 && lp.edges.every((x) => x.sw <= x.cw + 1 && x.ws === 'nowrap')
    && lp.edges.every((x) => Math.abs(x.t - lp.edges[0].t) < 1),
    '桌面 1280: 五档边缘等宽单行且文案不裁切', JSON.stringify(lp.edges.map((x) => [x.e, x.sw, x.cw, x.ws])));
  await clickSel('#spColorCustomBtn');
  await sleep(100);
  lp = await layoutProbe();
  ok(lp.pop && lp.pop.l >= 0 && lp.pop.r <= lp.innerW && lp.pop.t >= 0 && lp.pop.b <= lp.innerH,
    '桌面 1280: 打开浮层完整在视口内', JSON.stringify(lp.pop));
  await shot('desktop-popover');
  await clickSel('#spColorClose');
  await sleep(40);

  const narrowWidths = [560, 420, 361];
  for (const w of narrowWidths) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 794, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await clickSel('#spColorCustomBtn');
    await sleep(120);
    lp = await layoutProbe();
    const rows = {};
    lp.sw.forEach((x, i) => { const k = Math.round(x.t); rows[k] = rows[k] || []; rows[k].push(i); });
    const rowKeys = Object.keys(rows).map(Number).sort((a, b) => a - b);
    const rowIdx = rowKeys.map((k) => rows[k]);
    ok(lp.swBox.display === 'grid' && lp.swBox.cols.split(' ').length === 5
      && rowIdx.length === 2 && JSON.stringify(rowIdx[0]) === JSON.stringify([0, 1, 2, 3, 4])
      && JSON.stringify(rowIdx[1]) === JSON.stringify([5, 6, 7, 8, 9])
      && Math.abs(lp.swBox.rect.h - 61) < 1.5 && lp.sw.every((x) => x.w === 26 && x.h === 26),
      '窄视口 ' + w + ': 预设 5 列两行 (红橙黄绿青 / 蓝紫粉白灰) 且视觉 26px',
      JSON.stringify({ display: lp.swBox.display, cols: lp.swBox.cols, rows: rowIdx, box: lp.swBox.rect, sizes: lp.sw.map((x) => [x.w, x.h]) }));
    ok(lp.sw.every((x) => parseFloat(x.afW) >= 36 && parseFloat(x.afW) <= 40 && parseFloat(x.afH) >= 36 && parseFloat(x.afH) <= 40),
      '窄视口 ' + w + ': 预设透明点击区伪元素为 36..40px (26px 视觉不变)',
      JSON.stringify(lp.sw.map((x) => [x.afW, x.afH])));
    ok(lp.row.sw <= lp.row.cw + 1 && lp.cue.sw <= lp.cue.cw + 1 && lp.docScrollW <= lp.innerW
      && lp.custom.l >= lp.swBox.rect.r - 0.5 && lp.hexOut.r <= lp.row.rect.r + 0.5
      && lp.hexOut.l >= lp.custom.r - 0.5 && lp.custom.r <= lp.innerW && lp.hexOut.r <= lp.innerW,
      '窄视口 ' + w + ': 5+5 预设与自定义入口/HEX 同排不溢出', JSON.stringify({ row: [lp.row.cw, lp.row.sw], cue: [lp.cue.cw, lp.cue.sw], swBox: lp.swBox.rect, custom: lp.custom, hex: lp.hexOut, innerW: lp.innerW }));
    ok(lp.edges.every((x) => x.sw <= x.cw + 1 && x.ws === 'nowrap')
      && lp.edges.every((x) => Math.abs(x.t - lp.edges[0].t) < 1)
      && lp.edgeRow.sw <= lp.edgeRow.cw + 1 && lp.edges.every((x) => x.r <= lp.innerW && x.l >= 0),
      '窄视口 ' + w + ': 五档边缘文案不裁切不换行', JSON.stringify(lp.edges.map((x) => [x.e, x.label, x.sw, x.cw, x.ws, x.l, x.r])));
    const wantW = Math.min(336, w - 28);
    ok(lp.pop && lp.pop.pos === 'fixed' && Math.abs(lp.pop.w - wantW) <= 1
      && Math.abs((lp.innerH - lp.pop.b) - 14) <= 1 && lp.pop.radius === '16px'
      && lp.pop.l >= 0 && lp.pop.r <= lp.innerW && lp.pop.t >= 0 && lp.pop.b <= lp.innerH,
      '窄视口 ' + w + ': 浮层为底部固定面板 (宽约 336 / 距底 14 / 16px 圆角) 且在视口内',
      JSON.stringify(lp.pop));
    ok(lp.field.h === 140 && lp.hueH === '26px', '窄视口 ' + w + ': 色域板高 140px / 色相触摸高度 26px', JSON.stringify([lp.field.h, lp.hueH]));
    ok(lp.recent.hidden === false && lp.recent.sw <= lp.recent.cw + 1 && lp.pop && lp.pop.sw <= lp.pop.cw + 1
      && lp.rbtns.length === 6 && lp.rbtns.every((x) => x.w === 24 && x.h === 24
        && x.l >= lp.pop.l + 10 && x.r <= lp.pop.r - 10 && x.t >= lp.pop.t && x.b <= lp.pop.b),
      '窄视口 ' + w + ': 最近使用 6 个 24px 色点在浮层内不溢出', JSON.stringify({ recent: lp.recent, pop: lp.pop, rbtns: lp.rbtns }));
    if (w === 361) await shot('phone-361-popover');
    await clickSel('#spColorClose');
    await sleep(50);
    const hitInfo = JSON.parse(await EV(`(function(){
      var all = [].slice.call(document.querySelectorAll('#spColor [data-color]'));
      var first = all[0], col5r1 = all[4], last = all[9];
      var rf = first.getBoundingClientRect(), rm = col5r1.getBoundingClientRect(), rl = last.getBoundingClientRect();
      var pts = [
        { sel: 'first-left', x: rf.left - 4, y: rf.top + rf.height / 2, el: first },
        { sel: 'first-top', x: rf.left + rf.width / 2, y: rf.top - 4, el: first },
        { sel: 'row1-right', x: rm.right + 4, y: rm.top + rm.height / 2, el: col5r1 },
        { sel: 'last-bottom', x: rl.left + rl.width / 2, y: rl.bottom + 4, el: last },
        { sel: 'last-right', x: rl.right + 4, y: rl.top + rl.height / 2, el: last }
      ];
      var hits = pts.map(function(p){ var e = document.elementFromPoint(p.x, p.y); return { sel: p.sel, hit: !!(e && (e === p.el || p.el.contains(e))) }; });
      var rows = {};
      all.forEach(function(b){ var r = b.getBoundingClientRect(); var k = Math.round(r.top); (rows[k] = rows[k] || []).push(b); });
      var keys = Object.keys(rows).map(Number).sort(function(a, b){ return a - b; });
      var r1 = rows[keys[0]], r2 = rows[keys[1]];
      var gaps = [];
      var probeGap = function(a, c, kind, idx){
        var ra = a.getBoundingClientRect(), rc = c.getBoundingClientRect();
        var x = kind === 'h' ? (ra.right + rc.left) / 2 : ra.left + ra.width / 2;
        var y = kind === 'h' ? ra.top + ra.height / 2 : (ra.bottom + rc.top) / 2;
        var e = document.elementFromPoint(x, y);
        gaps.push({ kind: kind, idx: idx, hitPreset: !!(e && e.closest && e.closest('#spColor [data-color]')) });
      };
      for (var i = 0; i + 1 < r1.length; i++) probeGap(r1[i], r1[i + 1], 'h', i);
      for (var j = 0; j + 1 < r2.length; j++) probeGap(r2[j], r2[j + 1], 'h', j);
      for (var k = 0; k < r1.length; k++) probeGap(r1[k], r2[k], 'v', k);
      return JSON.stringify({ hits: hits, gaps: gaps });
    })()`));
    ok(hitInfo.hits.every((x) => x.hit), '窄视口 ' + w + ': 外缘 4px 透明点击区命中按钮', JSON.stringify(hitInfo.hits));
    ok(hitInfo.gaps.length === 13 && hitInfo.gaps.every((g) => !g.hitPreset),
      '窄视口 ' + w + ': 水平与垂直 9px 间隙中点不命中任何预设圆点 (相邻点击区不重叠)', JSON.stringify(hitInfo.gaps));
  }

  for (const w of [580, 700]) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await clickSel('#spColorCustomBtn');
    await sleep(120);
    lp = await layoutProbe();
    ok(lp.row.sw <= lp.row.cw + 1 && lp.cue.sw <= lp.cue.cw + 1 && lp.docScrollW <= lp.innerW
      && lp.edges.every((x) => x.sw <= x.cw + 1 && x.ws === 'nowrap')
      && lp.pop && lp.pop.l >= 0 && lp.pop.r <= lp.innerW && lp.pop.t >= 0 && lp.pop.b <= lp.innerH,
      '中间宽度 ' + w + ': 无横向溢出且浮层完整在视口内', JSON.stringify({ row: [lp.row.cw, lp.row.sw], cue: [lp.cue.cw, lp.cue.sw], pop: lp.pop }));
    await clickSel('#spColorClose');
    await sleep(50);
  }
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);

  /* ============================================================ 9. 网络 / 异常 */
  console.log('\n== 9. 无新增网络请求 / 无 JS 异常 ==');
  await EV(`(function(){ if (typeof spSyncStop === 'function') spSyncStop(); window.__cueFetchN = 0; window.__cueFetchReal = window.fetch; window.fetch = function(){ window.__cueFetchN++; return window.__cueFetchReal.apply(this, arguments); }; return true; })()`);
  await sleep(200);
  netReqs = [];
  await clickSel('#spColor [data-color="#ff8c00"]');
  await clickSel('#spEdge [data-edge="strong"]');
  await clickSel('#spColorCustomBtn');
  await sleep(80);
  await setHex('#336699', 'change');
  await sleep(120);
  await clickSel('#spColorClose');
  await sleep(250);
  const fetchN = await EV('window.__cueFetchN');
  await EV(`(function(){ window.fetch = window.__cueFetchReal; delete window.__cueFetchReal; return true; })()`);
  const noiseReqs = netReqs.filter((r) => !/^(data:|blob:)/.test(r.url));
  ok(fetchN === 0 && noiseReqs.length === 0,
    '字幕样式交互期间无 fetch 调用与新增网络请求', JSON.stringify({ fetchN, netReqs: noiseReqs }));
  const pageErrs = JSON.parse(await EV('JSON.stringify(window.__cueErrs || [])'));
  ok(pageErrs.length === 0 && pageExcs.length === 0 && consoleErrs.length === 0,
    '全程无 JS 异常 / 未处理拒绝 / console error', JSON.stringify({ pageErrs, pageExcs: pageExcs.slice(0, 5), consoleErrs: consoleErrs.slice(0, 5) }));
  await shot('final-state');

  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  console.log('产物 ' + OUT);
  process.exitCode = fail ? 1 : 0;
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + ((e && e.stack) || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) { /* ignore */ }
  killTree(chrome);
  killTree(server);
  await sleep(500);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 }); } catch (_) { /* ignore */ }
  console.log('\n结果: 通过 ' + pass + ' / 失败 ' + fail);
}
