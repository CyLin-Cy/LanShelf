/* 左侧设置分区导航告警符号回归 (T-20270101-03).

   覆盖:
   - 状态: 两侧损坏时两枚符号可见且桌面同 x; 仅一侧损坏只显示对应符号; 健康时隐藏;
     当前分区为损坏项时仍可见; 修复后随告警消失; 远程 / 普通视角由
     test/configwarn.mjs 与 test/configwarnplus.mjs 覆盖.
   - 样式: 浅 / 深主题下 U+26A0 符号色等于 --warn-fg, 无背景 / 边框 / 圆角 / 阴影;
     当前告警项瓦片为 --warn-bg + --warn, 行选中为蓝色胶囊 + 加粗 --fg 标题;
     非告警当前项仍为蓝色实心瓦片; 非当前告警标题为 --warn-fg.
   - 几何: 1278 / 930 桌面侧栏, 700 桌面窗口 (窄导航面板), 900 触控 / 移动模拟 (粗指针窄面板),
     560 / 361 / 320 窄屏; 符号盒 15x15 / 13px 与 14x14 / 12px, 位于 .nvi 瓦片右上角;
     导航无横向溢出; folders / users 标题完整可读.
   - 无障碍: .nvw aria-hidden=true 且文本为单个 U+26A0 (无 VS16); .nvw-sr 文本 配置异常,
     仅告警态进入无障碍树; 通过 CDP Accessibility 读取按钮可访问名称与全局 AX 树.
   - 不改变其它导航项; 全程无 JS 异常与 console error.

   自起临时 server.js 实例 (损坏的 folders.json / users.json) + 临时数据目录 + headless Chrome.
   端口默认取空闲端口, 可用 WN_PORT / WN_CDP_PORT / CHROME_PATH 覆盖; 不碰真实 8787 / config / logs.
   用法: node test/warnnav.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/warnnav.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TRANSPARENT = 'rgba(0,0,0,0)';
const WHITE = 'rgb(255,255,255)';
const WARN_FG = { light: 'rgb(138,82,0)', dark: 'rgb(255,212,137)' };

const T = {
  light: {
    fg: 'rgb(27,36,48)', warnFg: 'rgb(138,82,0)', warnFgRaw: '#8a5200',
    warn: 'rgb(178,106,0)', warnRaw: '#b26a00',
    warnBg: 'rgba(255,176,32,0.14)', warnBgRaw: 'rgba(255,176,32,.14)',
    warnBd: 'rgba(178,106,0,0.38)', warnBdRaw: 'rgba(178,106,0,.38)',
    acc: 'rgb(47,122,229)', accSoft: 'rgba(47,122,229,0.106)', accLine: 'rgba(47,122,229,0.5)',
    bg3: 'rgb(234,238,245)', fg2: 'rgb(90,102,117)', nvl: 'rgb(27,36,48)',
  },
  dark: {
    fg: 'rgb(230,235,242)', warnFg: 'rgb(255,212,137)', warnFgRaw: '#ffd489',
    warn: 'rgb(255,176,32)', warnRaw: '#ffb020',
    warnBg: 'rgba(255,176,32,0.1)', warnBgRaw: 'rgba(255,176,32,.1)',
    warnBd: 'rgba(255,176,32,0.35)', warnBdRaw: 'rgba(255,176,32,.35)',
    acc: 'rgb(76,154,255)', accSoft: 'rgba(76,154,255,0.14)', accLine: 'rgba(76,154,255,0.42)',
    bg3: 'rgb(28,35,44)', fg2: 'rgb(154,167,184)', nvl: 'rgb(154,167,184)',
  },
};

const WIDTHS = [
  { w: 1278, h: 900, mobile: false, touch: false, desktop: true },
  { w: 930, h: 900, mobile: false, touch: false, desktop: true },
  { w: 700, h: 800, mobile: false, touch: false, desktop: false },
  { w: 900, h: 800, mobile: true, touch: true, desktop: false },
  { w: 560, h: 780, mobile: true, touch: true, desktop: false },
  { w: 361, h: 780, mobile: true, touch: true, desktop: false },
  { w: 320, h: 700, mobile: true, touch: true, desktop: false },
];

const TITLES = {
  cue: '字幕样式', homegrid: '主页卡片', folders: '共享文件夹', users: '用户与账号',
  thumb: '封面图', cache: '缓存与清理', play: '视频播放', search: '搜索与索引',
  status: '运行状态', log: '运行日志', admin: '管理员与远程访问',
};
const SECS = Object.keys(TITLES);

let pass = 0;
let fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else {
    fail++;
    console.log('  XX  ' + label + (extra !== undefined
      ? '  -> ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 560) : ''));
  }
};
const near = (a, b, t) => Math.abs(Number(a) - Number(b)) <= (t === undefined ? 0.75 : t);
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const canon = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, '')
  .replace(/(^|[,(])\.(\d+)/g, (m, a, b) => a + '0.' + b);
/* position:absolute 的 inline-flex 会被块化成 flex: 计算样式读到 flex / inline-flex 都算显示. */
const shownNvw = (d) => d === 'flex' || d === 'inline-flex';

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

function freePort(host) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, host, () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGKILL');
  } catch (_) { /* ignore */ }
}

/* ---------------- 1. 静态源码断言 (仅作补充, 主判据在浏览器) ---------------- */
console.log('== 1. static source ==');
const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const PAIR = '<span class="nvw" aria-hidden="true">\u26A0</span><span class="nvw-sr">配置异常</span>';
ok((htmlSrc.split(PAIR).length - 1) === 2,
  'index.html has exactly two nvw + nvw-sr pairs with U+26A0 and no VS16',
  (htmlSrc.split(PAIR).length - 1));
const iFolders = htmlSrc.indexOf('<button type="button" data-sec="folders">');
const iUsers = htmlSrc.indexOf('<button type="button" data-sec="users">');
const iThumb = htmlSrc.indexOf('<button type="button" data-sec="thumb">');
const iNavEnd = htmlSrc.indexOf('</nav>', iThumb);
const foldersHtml = htmlSrc.slice(iFolders, iUsers);
const usersHtml = htmlSrc.slice(iUsers, iThumb);
const restNavHtml = htmlSrc.slice(iThumb, iNavEnd);
ok(foldersHtml.includes(PAIR) && usersHtml.includes(PAIR) && !restNavHtml.includes('nvw'),
  'nvw + nvw-sr pairs exist only on the folders and users nav buttons');

/* ---------------- 临时夹具与服务 ---------------- */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-wnav-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const localDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'files', 'navfix');
for (const d of [dataDir, cacheDir, logDir, localDir, mediaDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(mediaDir, 'hello.txt'), 'nav warn fixture\n', 'utf8');
fs.writeFileSync(path.join(dataDir, 'folders.json'), '{bad', 'utf8');
fs.writeFileSync(path.join(dataDir, 'users.json'), '{bad', 'utf8');
const profile = path.join(tmpRoot, 'chrome-profile');
fs.mkdirSync(profile, { recursive: true });

const procs = [];
let chrome = null;
let ws = null;

function startServer(port, data, cache, log, local) {
  const outFd = fs.openSync(path.join(log, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(log, 'server.err.log'), 'a');
  const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), HOST: '127.0.0.1',
      LANSHELF_DATA: data, LANSHELF_CACHE: cache, LANSHELF_LOG_DIR: log,
      LOCALAPPDATA: local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  procs.push(proc);
  return proc;
}

async function waitServerUp(base) {
  for (let i = 0; i < 100; i++) {
    await sleep(200);
    try {
      const r = await fetch(base + 'api/config?full=1', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
      if (r.ok) return true;
    } catch (_) { /* retry */ }
  }
  return false;
}

try {
  const PORT_A = Number(process.env.WN_PORT || 0) || await freePort('127.0.0.1');
  const CDP_PORT = Number(process.env.WN_CDP_PORT || 0) || await freePort('127.0.0.1');
  const BASE_A = 'http://127.0.0.1:' + PORT_A + '/';
  startServer(PORT_A, dataDir, cacheDir, logDir, localDir);
  if (!(await waitServerUp(BASE_A))) throw new Error('test server A did not start on ' + BASE_A);
  console.log('  临时实例 A: ' + BASE_A + ' (data=' + dataDir + ')');

  /* ---------------- Chrome CDP ---------------- */
  chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--hide-scrollbars', '--window-size=1280,900',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json();
      target = list.find((t) => t.type === 'page') || null;
    } catch (_) { target = null; }
  }
  if (!target) throw new Error('Chrome debug page did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0;
  const pend = new Map();
  const exceptions = [];
  const logErrors = [];
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      exceptions.push(String((d.exception && d.exception.description) || d.text || 'unknown exception').slice(0, 300));
    }
    if (m.method === 'Log.entryAdded') {
      const e = m.params.entry || {};
      if (e.level === 'error') logErrors.push((String(e.text || '')).slice(0, 200) + ' @ ' + String(e.url || '').slice(0, 120));
    }
  });
  const cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); } }, 25000);
    pend.set(i, (m) => { clearTimeout(timer); res(m); });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); }
    catch (e) { clearTimeout(timer); pend.delete(i); rej(e); }
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP error: ' + r.error.message);
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('page exception: ' + String(t || d.exceptionDetails.text).slice(0, 400));
    }
    return d.result ? d.result.value : undefined;
  };
  const waitFor = async (fn, timeout, step) => {
    const t0 = Date.now();
    for (;;) {
      let v = false;
      try { v = await fn(); } catch (_) { v = false; }
      if (v) return Date.now() - t0;
      if (Date.now() - t0 > (timeout || 8000)) return -1;
      await sleep(step || 120);
    }
  };
  const click = (sel) => EV('(function(){ var el = document.querySelector(' + JSON.stringify(sel)
    + '); if (!el) return false; el.click(); return true; })()');

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Log.enable');
  await cmd('Network.enable');
  await cmd('DOM.enable');
  await cmd('Accessibility.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: [
      '(function(){',
      '  window.__errs = [];',
      '  window.addEventListener("error", function(e){ window.__errs.push(String((e && e.message) || e)); });',
      '  window.addEventListener("unhandledrejection", function(e){ window.__errs.push("rejection: " + String((e.reason && e.reason.message) || e.reason)); });',
      '  function R(el){ var q = el.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height, right: q.right, bottom: q.bottom }; }',
      '  window.__wn = {',
      '    tokens: function(){',
      '      var cs = getComputedStyle(document.documentElement);',
      '      var names = ["--fg","--warn-fg","--warn","--warn-bg","--warn-bd","--acc","--acc-soft","--acc-line","--bg3","--fg2"];',
      '      var out = { theme: document.documentElement.getAttribute("data-theme") };',
      '      names.forEach(function(n){ out[n] = String(cs.getPropertyValue(n) || "").trim(); });',
      '      return out;',
      '    },',
      '    env: function(){',
      '      return { coarse: matchMedia("(pointer:coarse)").matches, hoverNone: matchMedia("(hover:none)").matches,',
      '        m560: matchMedia("(max-width:560px)").matches, m800: matchMedia("(max-width:800px)").matches,',
      '        m929: matchMedia("(max-width:929px)").matches, innerW: window.innerWidth };',
      '    },',
      '    nav: function(){',
      '      var n = document.getElementById("spNav");',
      '      if (!n) return null;',
      '      var r = R(n); var c = getComputedStyle(n);',
      '      return { display: c.display, x: r.x, y: r.y, w: r.w, h: r.h, right: r.right, bottom: r.bottom,',
      '        clientW: n.clientWidth, scrollW: n.scrollWidth, clientH: n.clientHeight, scrollH: n.scrollHeight,',
      '        innerW: window.innerWidth, docW: document.documentElement.scrollWidth, open: n.classList.contains("show") };',
      '    },',
      '    btn: function(sec){',
      '      var b = document.querySelector("#spNav button[data-sec=\\"" + sec + "\\"]");',
      '      if (!b) return null;',
      '      var c = getComputedStyle(b);',
      '      var tileEl = b.querySelector(".nvi");',
      '      var nvtEl = b.querySelector(".nvt");',
      '      var nvlEl = b.querySelector(".nvl");',
      '      var nvwEl = b.querySelector(".nvw");',
      '      var srEl = b.querySelector(".nvw-sr");',
      '      var out = { sec: sec, current: b.getAttribute("aria-current") === "true", warn: b.classList.contains("nav-warn"),',
      '        rect: R(b), bg: c.backgroundColor, borderColor: c.borderTopColor,',
      '        nvwCount: b.querySelectorAll(".nvw").length, srCount: b.querySelectorAll(".nvw-sr").length,',
      '        contentRight: R(b).right - parseFloat(c.borderRightWidth) - parseFloat(c.paddingRight),',
      '        tile: null, nvt: nvtEl ? R(nvtEl) : null, title: null, nvw: null, sr: null };',
      '      if (tileEl) { var tc = getComputedStyle(tileEl); out.tile = Object.assign(R(tileEl), { bg: tc.backgroundColor, color: tc.color }); }',
      '      if (nvlEl) { var lc = getComputedStyle(nvlEl); out.title = Object.assign(R(nvlEl), { text: nvlEl.textContent, scrollW: nvlEl.scrollWidth, clientW: nvlEl.clientWidth, fontSize: lc.fontSize, textOverflow: lc.textOverflow, color: lc.color, fontWeight: lc.fontWeight }); }',
      '      if (nvwEl) {',
      '        var nc = getComputedStyle(nvwEl);',
      '        out.nvw = Object.assign(R(nvwEl), { text: nvwEl.textContent, ariaHidden: nvwEl.getAttribute("aria-hidden"),',
      '          cps: Array.from(nvwEl.textContent).map(function(ch){ return ch.codePointAt(0); }),',
      '          display: nc.display, position: nc.position, left: nc.left, top: nc.top, zIndex: nc.zIndex,',
      '          width: nc.width, height: nc.height, fontSize: nc.fontSize, lineHeight: nc.lineHeight, fontWeight: nc.fontWeight,',
      '          color: nc.color, bg: nc.backgroundColor, borderWidth: nc.borderTopWidth, borderStyle: nc.borderTopStyle,',
      '          radius: nc.borderTopLeftRadius, boxShadow: nc.boxShadow, textShadow: nc.textShadow, pointerEvents: nc.pointerEvents });',
      '      }',
      '      if (srEl) {',
      '        var sc = getComputedStyle(srEl);',
      '        out.sr = { text: srEl.textContent, ariaHidden: srEl.getAttribute("aria-hidden"), display: sc.display,',
      '          position: sc.position, width: sc.width, height: sc.height, overflow: sc.overflow, whiteSpace: sc.whiteSpace, clip: sc.clip };',
      '      }',
      '      return out;',
      '    }',
      '  };',
      '})();',
    ].join('\n'),
  });

  const btn = async (sec) => JSON.parse(await EV('JSON.stringify(__wn.btn(' + JSON.stringify(sec) + '))'));
  const nav = async () => JSON.parse(await EV('JSON.stringify(__wn.nav())'));
  const tokens = async () => JSON.parse(await EV('JSON.stringify(__wn.tokens())'));
  const env = async () => JSON.parse(await EV('JSON.stringify(__wn.env())'));
  const setTheme = async (theme) => {
    await EV('document.documentElement.setAttribute("data-theme",' + JSON.stringify(theme) + ')');
    await sleep(140);
  };
  const setView = async (w, h, mobile, touch) => {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: mobile ? 3.5 : 1, mobile: !!mobile,
    });
    const wantTouch = !!touch;
    const curCoarse = await EV('matchMedia("(pointer:coarse)").matches');
    if (curCoarse !== wantTouch) {
      await cmd('Emulation.setTouchEmulationEnabled', { enabled: wantTouch, maxTouchPoints: wantTouch ? 5 : 1 });
    }
    await sleep(320);
  };
  const mouseMove = (x, y) => cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  const ensureNavOpen = async () => {
    await EV('(function(){ var n = document.getElementById("spNav"); if (!n) return false;'
      + ' if (getComputedStyle(n).display === "none") { var t = document.getElementById("spNavToggle"); if (t) t.click(); }'
      + ' return true; })()');
    return waitFor(async () => EV('(function(){ var n = document.getElementById("spNav");'
      + ' return !!n && getComputedStyle(n).display !== "none" && n.getBoundingClientRect().width > 0; })()'), 5000, 80);
  };
  const axNameFor = async (sec) => {
    const doc = await cmd('DOM.getDocument', { depth: 1 });
    const rootId = doc.result && doc.result.root ? doc.result.root.nodeId : 0;
    const q = await cmd('DOM.querySelector', { nodeId: rootId, selector: '#spNav button[data-sec="' + sec + '"]' });
    const nodeId = q.result && q.result.nodeId;
    if (!nodeId) return null;
    const ax = await cmd('Accessibility.getPartialAXTree', { nodeId: nodeId, fetchRelatives: true });
    const nodes = (ax.result && ax.result.nodes) || [];
    const self = nodes.find((n) => n.role && n.role.value === 'button') || nodes[0] || null;
    return self ? {
      role: self.role ? self.role.value : '',
      name: self.name ? self.name.value : '',
      ignored: !!self.ignored,
      count: nodes.length,
    } : null;
  };
  const axAll = async () => {
    const r = await cmd('Accessibility.getFullAXTree', {});
    const nodes = (r.result && r.result.nodes) || [];
    return nodes.filter((n) => !n.ignored && n.name && n.name.value)
      .map((n) => ({ role: n.role ? n.role.value : '', name: n.name.value }));
  };

  /* ---------------- 2. 初始: 两侧损坏 + folders 为当前分区 ---------------- */
  console.log('\n== 2. both configs broken, folders is the current section ==');
  await setView(1278, 900, false);
  await setTheme('light');
  await mouseMove(4, 4);
  await cmd('Page.navigate', { url: BASE_A });
  let ms = await waitFor(async () => EV('document.readyState === "complete" && typeof state !== "undefined" && !!state.cfg'
    + ' && !!document.querySelector("#main button[data-open-set=\\"folders\\"]")'), 15000, 150);
  ok(ms >= 0, 'home rendered damaged empty state with repair entry', ms);
  ok(await click('#main button[data-open-set="folders"]') === true, 'click repair entry to open settings folders section');
  ms = await waitFor(async () => EV('location.pathname === "/settings" && document.readyState === "complete"'
    + ' && document.body && document.body.dataset.page === "settings" && typeof SP !== "undefined"'
    + ' && !!SP.cfg && SP.sec === "folders" && !document.getElementById("spFolders").hidden'
    + ' && !!document.querySelector("#wbFolders .wact")'), 15000, 150);
  ok(ms >= 0, 'settings folders section rendered with warnbar', ms);
  await sleep(450);

  let f = await btn('folders');
  let u = await btn('users');
  ok(f && f.current === true && f.warn === true && f.nvwCount === 1 && f.srCount === 1
    && u && u.current === false && u.warn === true && u.nvwCount === 1 && u.srCount === 1,
    'both nav items carry .nav-warn and exactly one nvw + nvw-sr each; folders is current',
    { f: f && { current: f.current, warn: f.warn, n: f.nvwCount, s: f.srCount }, u: u && { current: u.current, warn: u.warn, n: u.nvwCount, s: u.srCount } });
  ok(f.nvw && u.nvw && shownNvw(f.nvw.display) && shownNvw(u.nvw.display)
    && f.sr && u.sr && f.sr.display === 'block' && u.sr.display === 'block',
    'both warning symbols and screen-reader spans are displayed in alert state',
    { fNvw: f.nvw && f.nvw.display, uNvw: u.nvw && u.nvw.display, fSr: f.sr && f.sr.display, uSr: u.sr && u.sr.display });
  ok(f.nvw.cps.length === 1 && f.nvw.cps[0] === 0x26A0 && u.nvw.cps.length === 1 && u.nvw.cps[0] === 0x26A0
    && f.nvw.text === '\u26A0' && u.nvw.text === '\u26A0' && f.nvw.ariaHidden === 'true' && u.nvw.ariaHidden === 'true',
    'symbol text is a single U+26A0 without VS16 and both are aria-hidden=true',
    { f: { text: f.nvw.text, cps: f.nvw.cps, ah: f.nvw.ariaHidden }, u: { text: u.nvw.text, cps: u.nvw.cps, ah: u.nvw.ariaHidden } });
  ok(f.sr.text === '配置异常' && u.sr.text === '配置异常' && f.sr.ariaHidden === null && u.sr.ariaHidden === null,
    'screen-reader span text is 配置异常 and it is not aria-hidden',
    { f: f.sr, u: u.sr });
  ok(f.nvw && u.nvw && near(f.nvw.x, u.nvw.x, 0.6),
    'desktop: folders and users warning symbols share the same x column',
    { f: f.nvw && f.nvw.x, u: u.nvw && u.nvw.x });
  let cue = await btn('cue');
  let admin = await btn('admin');
  ok(cue.nvwCount === 0 && cue.srCount === 0 && admin.nvwCount === 0 && admin.srCount === 0,
    'other nav items carry no nvw / nvw-sr markup', { cue: cue.nvwCount, admin: admin.nvwCount });
  const allTitles = [];
  for (const sec of SECS) {
    const bi = await btn(sec);
    allTitles.push({ sec: sec, text: bi && bi.title ? bi.title.text : '' });
  }
  ok(allTitles.every((t) => t.text === TITLES[t.sec]),
    'all 11 nav item titles are unchanged', allTitles.filter((t) => t.text !== TITLES[t.sec]));
  ok(canon(f.tile.bg) === T.light.warnBg && canon(f.tile.color) === T.light.warn
    && canon(f.bg) === T.light.accSoft && canon(f.borderColor) === T.light.accLine
    && canon(f.title.color) === T.light.fg && f.title.fontWeight === '600',
    'current warning item: tile keeps --warn-bg / --warn, row keeps blue capsule + bold --fg title',
    { tileBg: f.tile.bg, tileColor: f.tile.color, rowBg: f.bg, border: f.borderColor, titleColor: f.title.color, weight: f.title.fontWeight });
  ok(canon(u.tile.bg) === T.light.warnBg && canon(u.tile.color) === T.light.warn && canon(u.title.color) === T.light.warnFg,
    'non-current warning item: tile is --warn-bg / --warn and title is --warn-fg',
    { tileBg: u.tile.bg, tileColor: u.tile.color, titleColor: u.title.color });
  ok(canon(cue.tile.bg) === T.light.bg3 && canon(cue.tile.color) === T.light.fg2,
    'healthy non-current item: tile stays --bg3 / --fg2', { bg: cue.tile.bg, color: cue.tile.color });

  /* ---------------- 3. 五宽度 x 两主题几何与计算样式 ---------------- */
  console.log('\n== 3. geometry and computed styles: 1278 / 930 / 700 / 900-touch / 560 / 361 / 320 x light / dark ==');
  for (const v of WIDTHS) {
    for (const theme of ['light', 'dark']) {
      const TT = T[theme];
      const label = theme + '-' + v.w;
      await setView(v.w, v.h, v.mobile, v.touch);
      await setTheme(theme);
      await mouseMove(4, 4);
      const opened = await ensureNavOpen();
      if (opened < 0) { ok(false, label + ': nav becomes visible', opened); continue; }
      await sleep(120);
      const ff = await btn('folders');
      const uu = await btn('users');
      const cc = await btn('cue');
      const nv = await nav();
      const tk = await tokens();
      const ev = await env();
      const expBox = v.desktop ? '15px' : '14px';
      const expFont = v.desktop ? '13px' : '12px';
      const expLeft = v.desktop ? '31px' : '21px';
      const expTop = v.desktop ? '1px' : '0px';
      const expDx = v.desktop ? 22 : 15;
      const expDy = v.desktop ? -7 : -6;
      ok(tk.theme === theme && canon(tk['--warn-fg']) === canon(TT.warnFgRaw) && canon(tk['--warn']) === canon(TT.warnRaw)
        && canon(tk['--warn-bg']) === canon(TT.warnBgRaw) && canon(tk['--warn-bd']) === canon(TT.warnBdRaw),
        label + ': theme tokens read back as expected',
        { theme: tk.theme, fg: tk['--warn-fg'], warn: tk['--warn'], bg: tk['--warn-bg'], bd: tk['--warn-bd'] });
      ok(ev.innerW === v.w, label + ': CSS viewport width is ' + v.w, ev.innerW);
      if (v.w === 700) {
        ok(ev.coarse === false && ev.m800 === true && ev.m560 === false && nv.display === 'grid',
          label + ': 700px desktop window takes the narrow-nav media branch (max-width:800, fine pointer)',
          { env: ev, navDisplay: nv.display });
      }
      if (v.w === 900 && v.touch) {
        ok(ev.coarse === true && ev.m929 === true && ev.m800 === false && ev.m560 === false && nv.display === 'grid',
          label + ': 900px touch/mobile emulation takes the coarse-pointer narrow-nav branch',
          { env: ev, navDisplay: nv.display });
      }
      ok(ff.nvw && uu.nvw && shownNvw(ff.nvw.display) && shownNvw(uu.nvw.display)
        && ff.sr.display === 'block' && uu.sr.display === 'block',
        label + ': both warning symbols and sr spans display', { f: ff.nvw && ff.nvw.display, u: uu.nvw && uu.nvw.display });
      ok(ff.nvw.width === expBox && ff.nvw.height === expBox && uu.nvw.width === expBox && uu.nvw.height === expBox
        && near(ff.nvw.w, v.desktop ? 15 : 14) && near(ff.nvw.h, v.desktop ? 15 : 14),
        label + ': symbol box is ' + expBox + ' x ' + expBox,
        { f: { css: [ff.nvw.width, ff.nvw.height], rect: [ff.nvw.w, ff.nvw.h] }, u: { css: [uu.nvw.width, uu.nvw.height] } });
      ok(ff.nvw.fontSize === expFont && ff.nvw.lineHeight === expFont && ff.nvw.fontWeight === '400'
        && uu.nvw.fontSize === expFont && uu.nvw.fontWeight === '400',
        label + ': glyph size ' + expFont + ', line-height 1, weight 400',
        { f: [ff.nvw.fontSize, ff.nvw.lineHeight, ff.nvw.fontWeight], u: [uu.nvw.fontSize, uu.nvw.fontWeight] });
      ok(canon(ff.nvw.color) === WARN_FG[theme] && canon(uu.nvw.color) === WARN_FG[theme],
        label + ': symbol color equals --warn-fg (' + WARN_FG[theme] + ')',
        { f: ff.nvw.color, u: uu.nvw.color });
      ok(canon(ff.nvw.bg) === TRANSPARENT && ff.nvw.borderWidth === '0px' && ff.nvw.borderStyle === 'none'
        && ff.nvw.radius === '0px' && ff.nvw.boxShadow === 'none' && ff.nvw.textShadow === 'none'
        && canon(uu.nvw.bg) === TRANSPARENT && uu.nvw.borderWidth === '0px' && uu.nvw.borderStyle === 'none'
        && uu.nvw.radius === '0px' && uu.nvw.boxShadow === 'none',
        label + ': symbol has no background, border, radius or shadow',
        { bg: ff.nvw.bg, bw: ff.nvw.borderWidth, bs: ff.nvw.borderStyle, r: ff.nvw.radius, sh: ff.nvw.boxShadow, tsh: ff.nvw.textShadow });
      ok(ff.nvw.position === 'absolute' && ff.nvw.zIndex === '2' && ff.nvw.pointerEvents === 'auto'
        && ff.nvw.left === expLeft && ff.nvw.top === expTop,
        label + ': symbol is absolute at left ' + expLeft + ' / top ' + expTop + ', z-index 2, pointer-events auto',
        { pos: ff.nvw.position, left: ff.nvw.left, top: ff.nvw.top, z: ff.nvw.zIndex, pe: ff.nvw.pointerEvents });
      const dxF = ff.nvw.x - ff.tile.x;
      const dyF = ff.nvw.y - ff.tile.y;
      const dxU = uu.nvw.x - uu.tile.x;
      const dyU = uu.nvw.y - uu.tile.y;
      console.log('  GEO ' + label + ':'
        + ' nvw(wh)=' + JSON.stringify([r2(ff.nvw.w), r2(ff.nvw.h), 'fs=' + ff.nvw.fontSize])
        + ' nvwRect=' + JSON.stringify([r2(ff.nvw.x), r2(ff.nvw.y)])
        + ' tileRect=' + JSON.stringify([r2(ff.tile.x), r2(ff.tile.y), r2(ff.tile.w), r2(ff.tile.h)])
        + ' rel=' + JSON.stringify([r2(dxF), r2(dyF)])
        + ' usersRel=' + JSON.stringify([r2(dxU), r2(dyU)])
        + ' title=' + JSON.stringify({ f: [ff.title.clientW, ff.title.scrollW, ff.title.fontSize], u: [uu.title.clientW, uu.title.scrollW, uu.title.fontSize] })
        + ' nav=' + JSON.stringify({ cw: nv.clientW, sw: nv.scrollW, docW: nv.docW, innerW: nv.innerW }));
      /* 桌面 .nvt 两行比 32px 瓦片高, 瓦片在网格行内垂直居中, 相对 dy 约 -7.83;
         窄屏副标题隐藏, 瓦片行高 20px, 相对 dy 为 -6. 以区间 / 差值断言, 不钉字体度量. */
      const dyOk = v.desktop
        ? (dyF <= -6.5 && dyF >= -8.75 && dyU <= -6.5 && dyU >= -8.75)
        : (near(dyF, -6) && near(dyU, -6));
      const edgeOk = near(ff.nvw.right - ff.tile.right, v.desktop ? 5 : 9)
        && near(uu.nvw.right - uu.tile.right, v.desktop ? 5 : 9);
      ok(near(dxF, expDx) && near(dxU, expDx) && dyOk && edgeOk,
        label + ': symbol straddles the tile top-right edge (relative dx=' + expDx + ', dy=' + expDy + ' nominal)',
        { f: { dx: dxF, dy: dyF, rightOver: ff.nvw.right - ff.tile.right }, u: { dx: dxU, dy: dyU, rightOver: uu.nvw.right - uu.tile.right } });
      ok(near(ff.tile.w, v.desktop ? 32 : 20) && near(ff.tile.h, v.desktop ? 32 : 20)
        && near(uu.tile.w, v.desktop ? 32 : 20) && near(uu.tile.h, v.desktop ? 32 : 20),
        label + ': icon tile is ' + (v.desktop ? '32x32' : '20x20'),
        { f: { w: ff.tile.w, h: ff.tile.h }, u: { w: uu.tile.w, h: uu.tile.h } });
      if (v.desktop) {
        ok(near(ff.nvw.x, uu.nvw.x, 0.6), label + ': both warning symbols share the same x on the sidebar',
          { f: ff.nvw.x, u: uu.nvw.x });
        ok(ff.nvw.right <= ff.nvt.x + 0.75 && uu.nvw.right <= uu.nvt.x + 0.75,
          label + ': desktop symbol boxes do not overlap the title column',
          { f: { nvwRight: ff.nvw.right, nvtX: ff.nvt.x }, u: { nvwRight: uu.nvw.right, nvtX: uu.nvt.x } });
      } else {
        ok(near(dxF, dxU, 0.6) && near(dyF, dyU, 0.6),
          label + ': both warning symbols share the same tile-relative offset in the grid panel',
          { f: { dx: dxF, dy: dyF }, u: { dx: dxU, dy: dyU } });
      }
      const fitsF = ff.title.scrollW <= ff.title.clientW + 1;
      const fitsU = uu.title.scrollW <= uu.title.clientW + 1;
      if (v.w > 320) {
        ok(ff.title.text === '共享文件夹' && uu.title.text === '用户与账号' && fitsF && fitsU,
          label + ': folders / users titles fully fit without truncation',
          { f: { sw: ff.title.scrollW, cw: ff.title.clientW }, u: { sw: uu.title.scrollW, cw: uu.title.clientW } });
      } else {
        /* 定案记录的既有行为: 320px 沿用改造前省略号截断; 本任务不改标题字号/网格列宽.
           nvw 绝对定位且标题列仍铺满剩余宽度 (.nvt right == 按钮内容右缘), 符号不占用标题宽度. */
        ok(ff.title.text === '共享文件夹' && uu.title.text === '用户与账号' && !fitsF && !fitsU
          && ff.title.textOverflow === 'ellipsis' && uu.title.textOverflow === 'ellipsis'
          && ff.title.clientW >= 4 * parseFloat(ff.title.fontSize) - 1
          && uu.title.clientW >= 4 * parseFloat(uu.title.fontSize) - 1,
          label + ': 320px keeps the pre-existing ellipsis; full text stays in DOM and at least 4 chars remain visible',
          { f: { sw: ff.title.scrollW, cw: ff.title.clientW, fs: ff.title.fontSize, to: ff.title.textOverflow }, u: { sw: uu.title.scrollW, cw: uu.title.clientW, fs: uu.title.fontSize } });
      }
      ok(near(ff.nvt.right, ff.contentRight, 1) && near(uu.nvt.right, uu.contentRight, 1),
        label + ': title column still spans to the button content right edge (symbol is out of flow)',
        { f: { nvtRight: ff.nvt.right, contentRight: ff.contentRight }, u: { nvtRight: uu.nvt.right, contentRight: uu.contentRight } });
      ok(nv && nv.scrollW <= nv.clientW + 1 && nv.right <= nv.innerW + 1 && nv.x >= -1 && nv.docW <= nv.innerW + 1,
        label + ': nav and document have no horizontal overflow',
        { nav: { sw: nv.scrollW, cw: nv.clientW, x: nv.x, right: nv.right }, innerW: nv.innerW, docW: nv.docW });
      ok(canon(ff.tile.bg) === TT.warnBg && canon(ff.tile.color) === TT.warn
        && canon(ff.bg) === TT.accSoft && canon(ff.borderColor) === TT.accLine
        && canon(ff.title.color) === TT.fg && ff.title.fontWeight === '600',
        label + ': current warning item keeps warn-bg tile + blue capsule + bold fg title',
        { tileBg: ff.tile.bg, tileColor: ff.tile.color, rowBg: ff.bg, border: ff.borderColor, titleColor: ff.title.color, weight: ff.title.fontWeight });
      ok(canon(uu.tile.bg) === TT.warnBg && canon(uu.tile.color) === TT.warn && canon(uu.title.color) === TT.warnFg,
        label + ': non-current warning item keeps warn tile and warn-fg title',
        { tileBg: uu.tile.bg, tileColor: uu.tile.color, titleColor: uu.title.color });
      ok(canon(cc.tile.bg) === TT.bg3 && canon(cc.tile.color) === TT.fg2 && canon(cc.title.color) === TT.nvl,
        label + ': healthy nav item keeps bg3 tile and normal title color',
        { bg: cc.tile.bg, tileColor: cc.tile.color, titleColor: cc.title.color });
      ok(ff.nvwCount === 1 && uu.nvwCount === 1 && cc.nvwCount === 0 && cc.srCount === 0,
        label + ': only folders / users carry nvw markup', { f: ff.nvwCount, u: uu.nvwCount, cue: cc.nvwCount });
    }
  }

  /* ---------------- 4. 非告警当前项仍为蓝色实心 + 无障碍 ---------------- */
  console.log('\n== 4. healthy current item, accessibility tree and pointer on symbol ==');
  await setView(1278, 900, false);
  await setTheme('light');
  await mouseMove(4, 4);
  await ensureNavOpen();
  await sleep(150);
  ok(await click('#spNav button[data-sec="cue"]') === true, 'switch to healthy cue section');
  ms = await waitFor(async () => EV('SP.sec === "cue" && !document.getElementById("spCue").hidden'
    + ' && document.querySelector(\'#spNav button[data-sec="cue"]\').getAttribute("aria-current") === "true"'), 6000, 100);
  await sleep(300);
  cue = await btn('cue');
  f = await btn('folders');
  u = await btn('users');
  ok(ms >= 0 && cue.current === true && canon(cue.tile.bg) === T.light.acc && canon(cue.tile.color) === WHITE
    && canon(cue.bg) === T.light.accSoft && canon(cue.borderColor) === T.light.accLine
    && canon(cue.title.color) === T.light.fg && cue.title.fontWeight === '600',
    'healthy current item keeps solid blue tile, blue capsule and bold fg title',
    { tileBg: cue.tile.bg, tileColor: cue.tile.color, rowBg: cue.bg, border: cue.borderColor, titleColor: cue.title.color, weight: cue.title.fontWeight });
  ok(f.warn === true && u.warn === true && shownNvw(f.nvw.display) && shownNvw(u.nvw.display),
    'warning symbols remain visible when another section is current', { f: f.nvw.display, u: u.nvw.display });

  const axF = await axNameFor('folders');
  const axU = await axNameFor('users');
  const axCue = await axNameFor('cue');
  ok(axF && axF.role === 'button' && !axF.ignored && axF.name.includes('共享文件夹') && axF.name.includes('配置异常')
    && !axF.name.includes('\u26A0'),
    'folders nav button accessible name includes 配置异常 and excludes the aria-hidden glyph', axF);
  ok(axU && axU.role === 'button' && !axU.ignored && axU.name.includes('用户与账号') && axU.name.includes('配置异常')
    && !axU.name.includes('\u26A0'),
    'users nav button accessible name includes 配置异常 and excludes the aria-hidden glyph', axU);
  ok(axCue && axCue.name.includes('字幕样式') && !axCue.name.includes('配置异常'),
    'healthy cue nav button accessible name has no 配置异常', axCue);
  let names = await axAll();
  let srButtons = names.filter((n) => n.role === 'button' && n.name.includes('配置异常'));
  let srTexts = names.filter((n) => n.role === 'StaticText' && n.name === '配置异常');
  ok(srButtons.length === 2 && srButtons.some((n) => n.name.includes('共享文件夹')) && srButtons.some((n) => n.name.includes('用户与账号')),
    'full AX tree exposes 配置异常 on exactly the two warning nav buttons', srButtons.map((n) => n.name).slice(0, 4));
  ok(srTexts.length === 2, 'both .nvw-sr spans appear as StaticText nodes in the AX tree', srTexts.length);

  /* Clicking the symbol itself must still activate the users nav button. */
  u = await btn('users');
  await mouseMove(4, 4);
  await sleep(120);
  const ux = Math.round(u.nvw.x + u.nvw.w / 2);
  const uy = Math.round(u.nvw.y + u.nvw.h / 2);
  await mouseMove(ux, uy);
  await sleep(100);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: ux, y: uy, button: 'left', buttons: 1, clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ux, y: uy, button: 'left', buttons: 0, clickCount: 1 });
  ms = await waitFor(async () => EV('SP.sec === "users" && !document.getElementById("spUsers").hidden'), 6000, 100);
  ok(ms >= 0, 'clicking the users warning symbol activates the users nav button (pointer-events do not block)');
  await mouseMove(4, 4);

  /* ---------------- 5. 修复 folders -> 仅 users 损坏 -> 修复 users -> 健康 ---------------- */
  console.log('\n== 5. repair folders (only users broken), then repair users (healthy) ==');
  ok(await click('#spNav button[data-sec="folders"]') === true, 'switch back to folders section');
  ms = await waitFor(async () => EV('SP.sec === "folders" && !document.getElementById("spFolders").hidden && !!document.querySelector("#wbFolders .wact")'), 8000, 120);
  const fixedFolder = await EV('(async function(){ return await spSaveFolders([{ name: "navfix", path: '
    + JSON.stringify(mediaDir) + ' }], null); })()');
  ok(fixedFolder === true, 'spSaveFolders(navfix) returned true', fixedFolder);
  ms = await waitFor(async () => EV(`SP.sec === "folders" && !!(SP.cfg && SP.cfg.configBroken && SP.cfg.configBroken.folders === false)
    && !document.querySelector('#spNav button[data-sec="folders"]').classList.contains("nav-warn")
    && getComputedStyle(document.querySelector('#spNav button[data-sec="folders"] .nvw')).display === "none"
    && getComputedStyle(document.querySelector('#spNav button[data-sec="users"] .nvw')).display !== "none"`), 12000, 150);
  ok(ms >= 0, 'folder repair hides the folders symbol and keeps the users symbol visible', ms);
  await sleep(300);
  f = await btn('folders');
  u = await btn('users');
  ok(f.warn === false && f.nvw.display === 'none' && f.sr.display === 'none' && f.nvwCount === 1
    && u.warn === true && shownNvw(u.nvw.display) && u.sr.display === 'block',
    'only users.json broken: folders symbol / sr hidden (still in DOM), users symbol visible',
    { f: { warn: f.warn, nvw: f.nvw.display, sr: f.sr.display, n: f.nvwCount }, u: { warn: u.warn, nvw: u.nvw.display, sr: u.sr.display } });
  const axF1 = await axNameFor('folders');
  const axU1 = await axNameFor('users');
  ok(axF1 && !axF1.name.includes('配置异常') && axU1 && axU1.name.includes('配置异常'),
    'only users broken: folders accessible name drops 配置异常, users keeps it', { f: axF1, u: axU1 });
  names = await axAll();
  srButtons = names.filter((n) => n.role === 'button' && n.name.includes('配置异常'));
  srTexts = names.filter((n) => n.role === 'StaticText' && n.name === '配置异常');
  ok(srButtons.length === 1 && srButtons[0].name.includes('用户与账号') && srTexts.length === 1,
    'full AX tree exposes 配置异常 only on the users button + one StaticText while only users.json is broken',
    { buttons: srButtons.map((n) => n.name), texts: srTexts.length });

  ok(await click('#spNav button[data-sec="users"]') === true, 'open users section');
  ms = await waitFor(async () => EV(`SP.sec === "users" && !document.getElementById("spUsers").hidden
    && !!document.querySelector("#wbUsers .wact")`), 10000, 120);
  await sleep(300);
  u = await btn('users');
  f = await btn('folders');
  ok(ms >= 0 && u.current === true && u.warn === true && shownNvw(u.nvw.display)
    && canon(u.tile.bg) === T.light.warnBg && canon(u.tile.color) === T.light.warn
    && canon(u.bg) === T.light.accSoft && canon(u.borderColor) === T.light.accLine
    && canon(u.title.color) === T.light.fg && u.title.fontWeight === '600',
    'users current warning section: symbol visible, warn-bg / warn tile, blue capsule, bold fg title',
    { nvw: u.nvw.display, tileBg: u.tile.bg, tileColor: u.tile.color, rowBg: u.bg, border: u.borderColor, titleColor: u.title.color, weight: u.title.fontWeight });
  ok(f.warn === false && f.nvw.display === 'none', 'folders symbol stays hidden while users section is open', { warn: f.warn, nvw: f.nvw.display });

  const randPass = crypto.randomBytes(12).toString('hex');
  const fixedUser = await EV('(async function(){ return await spSaveUser("set", "NavFix", '
    + JSON.stringify(randPass) + ', null); })()');
  ok(fixedUser === true, 'spSaveUser(set, NavFix, runtime random password) returned true', fixedUser);
  ms = await waitFor(async () => EV(`SP.sec === "users" && !!(SP.cfg && SP.cfg.configBroken && SP.cfg.configBroken.users === false)
    && !document.querySelector('#spNav button[data-sec="users"]').classList.contains("nav-warn")
    && getComputedStyle(document.querySelector('#spNav button[data-sec="users"] .nvw')).display === "none"
    && getComputedStyle(document.querySelector('#spNav button[data-sec="folders"] .nvw')).display === "none"`), 12000, 150);
  ok(ms >= 0, 'user repair hides both navigation warning symbols', ms);
  await sleep(300);
  u = await btn('users');
  f = await btn('folders');
  ok(f.warn === false && u.warn === false && f.nvw.display === 'none' && u.nvw.display === 'none'
    && f.sr.display === 'none' && u.sr.display === 'none' && f.nvwCount === 1 && u.nvwCount === 1,
    'both configs healthy: both symbols and sr spans hidden, markup retained',
    { f: { warn: f.warn, nvw: f.nvw.display, sr: f.sr.display }, u: { warn: u.warn, nvw: u.nvw.display, sr: u.sr.display } });
  ok(u.current === true && canon(u.tile.bg) === T.light.acc && canon(u.tile.color) === WHITE
    && canon(u.title.color) === T.light.fg && u.title.fontWeight === '600',
    'repaired users (current, healthy) returns to solid blue tile and bold fg title',
    { tileBg: u.tile.bg, tileColor: u.tile.color, titleColor: u.title.color, weight: u.title.fontWeight });
  const axF2 = await axNameFor('folders');
  const axU2 = await axNameFor('users');
  ok(axF2 && !axF2.name.includes('配置异常') && axU2 && !axU2.name.includes('配置异常'),
    'after both repairs: neither nav button accessible name carries 配置异常', { f: axF2, u: axU2 });
  names = await axAll();
  ok(names.filter((n) => n.name.includes('配置异常')).length === 0,
    'after both repairs: full AX tree exposes no 配置异常', names.filter((n) => n.name.includes('配置异常')).slice(0, 3));

  /* ---------------- 6. 仅 folders.json 损坏的对照实例 ---------------- */
  console.log('\n== 6. only folders.json broken (second isolated instance) ==');
  const dataB = path.join(tmpRoot, 'dataB');
  const cacheB = path.join(tmpRoot, 'cacheB');
  const logB = path.join(tmpRoot, 'logB');
  const localB = path.join(tmpRoot, 'localappdataB');
  for (const d of [dataB, cacheB, logB, localB]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(dataDir, 'folders.json'), path.join(dataB, 'folders.json'));
  fs.copyFileSync(path.join(dataDir, 'users.json'), path.join(dataB, 'users.json'));
  fs.writeFileSync(path.join(dataB, 'folders.json'), '{bad', 'utf8');
  const PORT_B = await freePort('127.0.0.1');
  const BASE_B = 'http://127.0.0.1:' + PORT_B + '/';
  startServer(PORT_B, dataB, cacheB, logB, localB);
  if (!(await waitServerUp(BASE_B))) throw new Error('test server B did not start on ' + BASE_B);
  console.log('  临时实例 B: ' + BASE_B + ' (data=' + dataB + ')');
  await cmd('Network.clearBrowserCookies');
  await setView(1278, 900, false);
  await setTheme('light');
  await cmd('Page.navigate', { url: BASE_B });
  ms = await waitFor(async () => EV('document.readyState === "complete" && typeof state !== "undefined" && !!state.cfg'
    + ' && !!document.querySelector("#main button[data-open-set=\\"folders\\"]")'), 15000, 150);
  ok(ms >= 0, 'scenario B home rendered damaged empty state', ms);
  ok(await click('#main button[data-open-set="folders"]') === true, 'scenario B open settings folders section');
  ms = await waitFor(async () => EV('location.pathname === "/settings" && document.readyState === "complete"'
    + ' && document.body && document.body.dataset.page === "settings" && typeof SP !== "undefined"'
    + ' && !!SP.cfg && SP.sec === "folders" && !document.getElementById("spFolders").hidden'
    + ' && !!document.querySelector("#wbFolders .wact")'), 15000, 150);
  ok(ms >= 0, 'scenario B settings folders section rendered with warnbar', ms);
  await sleep(400);
  f = await btn('folders');
  u = await btn('users');
  ok(f.current === true && f.warn === true && shownNvw(f.nvw.display) && f.sr.display === 'block'
    && u.warn === false && u.current === false && u.nvw.display === 'none' && u.sr.display === 'none'
    && u.nvwCount === 1 && f.nvwCount === 1,
    'only folders.json broken: folders symbol visible, users symbol hidden (markup retained)',
    { f: { warn: f.warn, nvw: f.nvw.display, sr: f.sr.display }, u: { warn: u.warn, nvw: u.nvw.display, sr: u.sr.display } });
  ok(canon(f.tile.bg) === T.light.warnBg && canon(f.tile.color) === T.light.warn && canon(u.tile.bg) === T.light.bg3,
    'only folders broken: folders tile is warn-bg / warn, users tile is normal bg3',
    { fTile: [f.tile.bg, f.tile.color], uTile: u.tile.bg });
  const axFB = await axNameFor('folders');
  const axUB = await axNameFor('users');
  ok(axFB && axFB.name.includes('配置异常') && axUB && !axUB.name.includes('配置异常'),
    'only folders broken: accessible name carries 配置异常 only on folders', { f: axFB, u: axUB });
  names = await axAll();
  srButtons = names.filter((n) => n.role === 'button' && n.name.includes('配置异常'));
  srTexts = names.filter((n) => n.role === 'StaticText' && n.name === '配置异常');
  ok(srButtons.length === 1 && srButtons[0].name.includes('共享文件夹') && srTexts.length === 1,
    'full AX tree exposes 配置异常 only on the folders button + one StaticText in scenario B',
    { buttons: srButtons.map((n) => n.name), texts: srTexts.length });

  /* ---------------- 7. JS 异常与日志 ---------------- */
  console.log('\n== 7. no JS exceptions / log errors ==');
  const winErrs = await EV('JSON.stringify(window.__errs || [])');
  ok(exceptions.length === 0, 'no Runtime.exceptionThrown during scenario', exceptions.slice(0, 5).join(' | '));
  ok(logErrors.length === 0, 'no Log error entries during scenario', logErrors.slice(0, 5).join(' | '));
  ok(winErrs === '[]', 'no window error / unhandledrejection in document', winErrs);
} catch (e) {
  fail++;
  console.log('  XX  exception: ' + (e && e.stack ? e.stack : e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  killTree(chrome);
  for (const p of procs) killTree(p);
  await sleep(700);
  if (fail) {
    console.log('  临时目录保留 (失败排查): ' + tmpRoot);
  } else {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
  }
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
