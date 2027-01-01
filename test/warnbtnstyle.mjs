/* 告警条按钮定案样式回归 (T-20270101-02).

   覆盖:
   - 浅/深主题 x 桌面 1280 / 361px 视口: .wbtn 与 .wbtn.ghost 计算文字色等于 --fg,
     .wbtn 边框等于 --warn-line, ghost 背景与边框透明.
   - 真实指针悬停: .wbtn 边框变 --warn; ghost 变 --warn-bg 底, --warn-bd 边, --fg 字.
   - 真实键盘 Tab 聚焦: 两颗按钮依次聚焦, :focus-visible 外环 2px --acc, 偏移 2px.
   - 尺寸 70x32 (桌面) / 78x36 (361px), 圆角 8px, 字号 12px, 字重 400,
     顺序左 ghost 不再提示 / 右 暂不提示, 桌面告警条高度 50px.
   - 两颗按钮均无 title 属性; 文案, data-warn-dismiss, data-warn-id 与 ghost 类不变.
   - 不新增 --warn-btn / --warn-btn-hover; 全程无 JS 异常与 console error.

   自起临时 server.js 实例 (损坏的 folders.json / users.json) + 临时数据目录 + headless Chrome.
   端口默认取空闲端口, 可用 WB_PORT / WB_CDP_PORT / CHROME_PATH 覆盖; 不碰真实 8787 / config / logs.
   用法: node test/warnbtnstyle.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/warnbtnstyle.mjs)');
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FOLDER_WARN = 'folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中重新添加文件夹以修复';
const WHITE04 = 'rgba(255,255,255,0.04)';
const TRANSPARENT = 'rgba(0,0,0,0)';

const EXPECT = {
  light: {
    fgRaw: '#1b2430', fg: 'rgb(27,36,48)',
    warnRaw: '#b26a00', warn: 'rgb(178,106,0)',
    warnLineRaw: 'rgba(178,106,0,.55)', warnLine: 'rgba(178,106,0,0.55)',
    warnBgRaw: 'rgba(255,176,32,.14)', warnBg: 'rgba(255,176,32,0.14)',
    warnBdRaw: 'rgba(178,106,0,.38)', warnBd: 'rgba(178,106,0,0.38)',
    accRaw: '#2f7ae5', acc: 'rgb(47,122,229)',
  },
  dark: {
    fgRaw: '#e6ebf2', fg: 'rgb(230,235,242)',
    warnRaw: '#ffb020', warn: 'rgb(255,176,32)',
    warnLineRaw: 'rgba(255,176,32,.55)', warnLine: 'rgba(255,176,32,0.55)',
    warnBgRaw: 'rgba(255,176,32,.1)', warnBg: 'rgba(255,176,32,0.1)',
    warnBdRaw: 'rgba(255,176,32,.35)', warnBd: 'rgba(255,176,32,0.35)',
    accRaw: '#4c9aff', acc: 'rgb(76,154,255)',
  },
};

const CASES = [
  { name: 'light-desktop', theme: 'light', vw: 1280, vh: 900, mobile: false, bw: 70, bh: 32, padL: '10px', minH: '32px', desktop: true },
  { name: 'dark-desktop', theme: 'dark', vw: 1280, vh: 900, mobile: false, bw: 70, bh: 32, padL: '10px', minH: '32px', desktop: true },
  { name: 'light-361', theme: 'light', vw: 361, vh: 780, mobile: true, bw: 78, bh: 36, padL: '14px', minH: '36px', desktop: false },
  { name: 'dark-361', theme: 'dark', vw: 361, vh: 780, mobile: true, bw: 78, bh: 36, padL: '14px', minH: '36px', desktop: false },
];

let pass = 0;
let fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else {
    fail++;
    console.log('  XX  ' + label + (extra !== undefined
      ? '  -> ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 520) : ''));
  }
};
const near = (a, b, t) => Math.abs(Number(a) - Number(b)) <= (t === undefined ? 0.75 : t);
const canon = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, '')
  .replace(/(^|[,(])\.(\d+)/g, (m, a, b) => a + '0.' + b);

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
const cssSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8');
ok(!cssSrc.includes('--warn-btn') && !htmlSrc.includes('--warn-btn'),
  'app.css and index.html do not introduce --warn-btn / --warn-btn-hover');
ok(!htmlSrc.includes('问题修复前不再提示') && !htmlSrc.includes('只隐藏本次, 下次进入仍会出现'),
  'index.html no longer contains either removed title string');

/* ---------------- 临时夹具与服务 ---------------- */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-wbtn-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, logDir, localDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), '{bad', 'utf8');
fs.writeFileSync(path.join(dataDir, 'users.json'), '{bad', 'utf8');
const profile = path.join(tmpRoot, 'chrome-profile');
fs.mkdirSync(profile, { recursive: true });

let server = null;
let chrome = null;
let ws = null;
let PORT = 0;
let CDP_PORT = 0;
let BASE = '';

try {
  PORT = Number(process.env.WB_PORT || 0) || await freePort('127.0.0.1');
  CDP_PORT = Number(process.env.WB_CDP_PORT || 0) || await freePort('127.0.0.1');
  BASE = 'http://127.0.0.1:' + PORT + '/';

  const outFd = fs.openSync(path.join(logDir, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(logDir, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);

  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try {
      const r = await fetch(BASE + 'api/config?full=1', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
      up = r.ok;
    } catch (_) { up = false; }
  }
  if (!up) throw new Error('test server did not start on ' + BASE);
  console.log('  临时实例: ' + BASE + ' (data=' + dataDir + ')');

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
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: [
      '(function(){',
      '  window.__errs = [];',
      '  window.addEventListener("error", function(e){ window.__errs.push(String((e && e.message) || e)); });',
      '  window.addEventListener("unhandledrejection", function(e){ window.__errs.push("rejection: " + String((e.reason && e.reason.message) || e.reason)); });',
      '  function rectOf(el){ var r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; }',
      '  window.__wb = {',
      '    tokens: function(){',
      '      var cs = getComputedStyle(document.documentElement);',
      '      var names = ["--fg","--warn","--warn-line","--warn-bg","--warn-bd","--acc","--warn-btn","--warn-btn-hover"];',
      '      var out = { theme: document.documentElement.getAttribute("data-theme") };',
      '      names.forEach(function(n){ out[n] = String(cs.getPropertyValue(n) || "").trim(); });',
      '      return out;',
      '    },',
      '    activeIdx: function(){',
      '      var w = document.getElementById("wbFolders"); var a = document.activeElement;',
      '      if (!w || !a) return -1;',
      '      return [].slice.call(w.querySelectorAll("button")).indexOf(a);',
      '    },',
      '    probe: function(){',
      '      var w = document.getElementById("wbFolders");',
      '      if (!w) return { bar: null, btns: [] };',
      '      var bc = getComputedStyle(w);',
      '      var br = rectOf(w);',
      '      var act = w.querySelector(".wact");',
      '      var wt = w.querySelector(".wtxt");',
      '      var ar = act ? rectOf(act) : null;',
      '      var tr = wt ? rectOf(wt) : null;',
      '      var btns = [].slice.call(w.querySelectorAll("button")).map(function(b){',
      '        var r = rectOf(b);',
      '        var c = getComputedStyle(b);',
      '        var hitEl = null;',
      '        try { hitEl = document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2); } catch (_) { hitEl = null; }',
      '        return {',
      '          text: b.textContent.trim(), cls: String(b.className || ""), ghost: b.classList.contains("ghost"),',
      '          mode: b.getAttribute("data-warn-dismiss"), warnId: b.getAttribute("data-warn-id"),',
      '          hasTitle: b.hasAttribute("title"), titleAttr: b.getAttribute("title"), titleProp: b.title,',
      '          hover: b.matches(":hover"), focus: b.matches(":focus"), focusVisible: b.matches(":focus-visible"),',
      '          active: document.activeElement === b, hit: !!(hitEl && (hitEl === b || b.contains(hitEl))),',
      '          color: c.color, bg: c.backgroundColor, borderColor: c.borderTopColor,',
      '          borderWidth: c.borderTopWidth, borderStyle: c.borderTopStyle, radius: c.borderTopLeftRadius,',
      '          fontSize: c.fontSize, fontWeight: c.fontWeight, minHeight: c.minHeight,',
      '          padL: c.paddingLeft, padR: c.paddingRight,',
      '          outlineColor: c.outlineColor, outlineStyle: c.outlineStyle, outlineWidth: c.outlineWidth, outlineOffset: c.outlineOffset,',
      '          x: r.x, y: r.y, w: r.w, h: r.h, right: r.right, bottom: r.bottom, cx: r.x + r.w / 2, cy: r.y + r.h / 2',
      '        };',
      '      });',
      '      var actStyle = act ? getComputedStyle(act) : null;',
      '      return {',
      '        bar: {',
      '          id: w.id, role: w.getAttribute("role"), cls: String(w.className || ""),',
      '          x: br.x, y: br.y, w: br.w, h: br.h, right: br.right, bottom: br.bottom,',
      '          radius: bc.borderTopLeftRadius, padT: bc.paddingTop, padR: bc.paddingRight, padB: bc.paddingBottom, padL: bc.paddingLeft,',
      '          bg: bc.backgroundColor, borderColor: bc.borderTopColor, color: bc.color, fontSize: bc.fontSize,',
      '          flexWrap: bc.flexWrap, alignItems: bc.alignItems,',
      '          actRole: act ? act.getAttribute("role") : "", actLabel: act ? act.getAttribute("aria-label") : "",',
      '          actJustify: actStyle ? actStyle.justifyContent : "",',
      '          actX: ar ? ar.x : null, actY: ar ? ar.y : null, actRight: ar ? ar.right : null, actBottom: ar ? ar.bottom : null,',
      '          txt: wt ? wt.textContent.trim() : "", txtY: tr ? tr.y : null, txtBottom: tr ? tr.bottom : null,',
      '          innerW: window.innerWidth, docW: document.documentElement.scrollWidth',
      '        },',
      '        btns: btns',
      '      };',
      '    }',
      '  };',
      '})();',
    ].join('\n'),
  });

  const probe = async () => JSON.parse(await EV('JSON.stringify(__wb.probe())'));
  const tokens = async () => JSON.parse(await EV('JSON.stringify(__wb.tokens())'));
  const activeIdx = async () => EV('__wb.activeIdx()');
  const setTheme = async (theme) => {
    await EV('document.documentElement.setAttribute("data-theme",' + JSON.stringify(theme) + ')');
    await sleep(150);
  };
  const setView = async (w, h, mobile) => {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: mobile ? 3.5 : 1, mobile: !!mobile,
    });
    await sleep(300);
  };
  const mouseMove = (x, y) => cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  const tabKey = async () => {
    await cmd('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(25);
    await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(25);
  };
  const blurActive = () => EV('(function(){ var a = document.activeElement; if (a && a.blur) a.blur(); return true; })()');

  /* ---------------- 2. 进入设置页 folders 分区, 核对 DOM 契约 ---------------- */
  console.log('\n== 2. DOM contract: order, copy, attributes, no title ==');
  await cmd('Page.navigate', { url: BASE });
  let ms = await waitFor(async () => EV('document.readyState === "complete" && typeof state !== "undefined" && !!state.cfg'
    + ' && !!document.querySelector("#main button[data-open-set=\\"folders\\"]")'), 15000, 150);
  ok(ms >= 0, 'home rendered damaged empty state with repair entry', ms);
  ok(await click('#main button[data-open-set="folders"]') === true, 'click repair entry to open settings folders section');
  ms = await waitFor(async () => EV('location.pathname === "/settings" && document.readyState === "complete"'
    + ' && document.body && document.body.dataset.page === "settings" && typeof SP !== "undefined"'
    + ' && !!SP.cfg && SP.sec === "folders" && !document.getElementById("spFolders").hidden'
    + ' && !!document.querySelector("#wbFolders .wact") && document.querySelectorAll("#wbFolders button").length === 2'), 15000, 150);
  ok(ms >= 0, 'settings folders warnbar rendered with two action buttons', ms);
  await sleep(500);

  await setView(1280, 900, false);
  await setTheme('light');
  await mouseMove(4, 4);
  await sleep(200);

  let p = await probe();
  ok(!!p.bar && p.bar.id === 'wbFolders' && p.bar.role === 'note',
    'folders warnbar keeps id=wbFolders and role=note', p.bar && { id: p.bar.id, role: p.bar.role });
  ok(p.bar && p.bar.actRole === 'group' && p.bar.actLabel === '告警操作',
    'action wrapper keeps role=group / aria-label=告警操作', p.bar && { role: p.bar.actRole, label: p.bar.actLabel });
  ok(p.bar && p.bar.txt === FOLDER_WARN, 'folders warnbar text unchanged', p.bar && p.bar.txt);
  ok(p.btns.length === 2, 'warnbar has exactly two buttons', p.btns.length);
  const base0 = p.btns[0] || {};
  const base1 = p.btns[1] || {};
  ok(base0.text === '不再提示' && base0.ghost === true && base0.cls === 'wbtn ghost'
    && base0.mode === 'forever' && base0.warnId === 'folders-broken',
    'left button: ghost 不再提示, data-warn-dismiss=forever, data-warn-id=folders-broken',
    { text: base0.text, ghost: base0.ghost, cls: base0.cls, mode: base0.mode, id: base0.warnId });
  ok(base1.text === '暂不提示' && base1.ghost === false && base1.cls === 'wbtn'
    && base1.mode === 'once' && base1.warnId === 'folders-broken',
    'right button: default 暂不提示, data-warn-dismiss=once, data-warn-id=folders-broken',
    { text: base1.text, ghost: base1.ghost, cls: base1.cls, mode: base1.mode, id: base1.warnId });
  ok(base0.hasTitle === false && base0.titleAttr === null && base0.titleProp === ''
    && base1.hasTitle === false && base1.titleAttr === null && base1.titleProp === '',
    'both buttons have no title attribute (hasAttribute false, getAttribute null, property empty)',
    { b0: { hasTitle: base0.hasTitle, attr: base0.titleAttr, prop: base0.titleProp }, b1: { hasTitle: base1.hasTitle, attr: base1.titleAttr, prop: base1.titleProp } });
  ok(base0.x < base1.x && near(base0.y, base1.y),
    'button order is left ghost 不再提示 / right 暂不提示 on the same row',
    { b0: { x: base0.x, y: base0.y }, b1: { x: base1.x, y: base1.y } });

  /* ---------------- 3. 四组主题 x 宽度 ---------------- */
  for (let ci = 0; ci < CASES.length; ci++) {
    const cs = CASES[ci];
    const E = EXPECT[cs.theme];
    const label = cs.name;
    console.log('\n== 3.' + (ci + 1) + ' ' + label + ' (viewport ' + cs.vw + 'x' + cs.vh + ', mobile=' + cs.mobile + ') ==');
    await setView(cs.vw, cs.vh, cs.mobile);
    await setTheme(cs.theme);
    await mouseMove(4, 4);
    await sleep(200);

    p = await probe();
    let tk = await tokens();
    ok(tk.theme === cs.theme, label + ': data-theme is ' + cs.theme, tk.theme);
    ok(canon(tk['--fg']) === E.fgRaw && canon(tk['--warn']) === E.warnRaw,
      label + ': --fg / --warn tokens match theme', { fg: tk['--fg'], warn: tk['--warn'] });
    ok(canon(tk['--warn-line']) === E.warnLine,
      label + ': --warn-line = ' + E.warnLineRaw, tk['--warn-line']);
    ok(canon(tk['--warn-bg']) === E.warnBg && canon(tk['--warn-bd']) === E.warnBd,
      label + ': --warn-bg / --warn-bd tokens match theme', { bg: tk['--warn-bg'], bd: tk['--warn-bd'] });
    ok(canon(tk['--acc']) === E.accRaw && tk['--warn-btn'] === '' && tk['--warn-btn-hover'] === '',
      label + ': --acc matches theme; --warn-btn / --warn-btn-hover are not defined',
      { acc: tk['--acc'], btn: tk['--warn-btn'], hover: tk['--warn-btn-hover'] });

    const g = p.btns[0];
    const o = p.btns[1];
    ok(!!g && !!o && p.btns.length === 2, label + ': two buttons present', p.btns.length);
    ok(canon(g.color) === E.fg && canon(o.color) === E.fg,
      label + ': .wbtn and .wbtn.ghost text color equals --fg (' + E.fg + ')',
      { ghostColor: g.color, onceColor: o.color });
    ok(canon(o.borderColor) === E.warnLine && o.borderWidth === '1px' && o.borderStyle === 'solid'
      && canon(o.bg) === WHITE04,
      label + ': 暂不提示 border = --warn-line, background = rgba(255,255,255,.04)',
      { border: o.borderColor, width: o.borderWidth, style: o.borderStyle, bg: o.bg });
    ok(canon(g.bg) === TRANSPARENT && canon(g.borderColor) === TRANSPARENT,
      label + ': 不再提示 ghost keeps transparent background and border',
      { bg: g.bg, border: g.borderColor });
    ok(near(g.w, cs.bw) && near(g.h, cs.bh) && near(o.w, cs.bw) && near(o.h, cs.bh),
      label + ': both buttons are ' + cs.bw + 'x' + cs.bh,
      { ghost: { w: g.w, h: g.h }, once: { w: o.w, h: o.h } });
    ok(g.radius === '8px' && o.radius === '8px' && g.fontSize === '12px' && o.fontSize === '12px'
      && g.fontWeight === '400' && o.fontWeight === '400',
      label + ': radius 8px, font-size 12px, font-weight 400',
      { g: { radius: g.radius, fs: g.fontSize, fw: g.fontWeight }, o: { radius: o.radius, fs: o.fontSize, fw: o.fontWeight } });
    ok(g.padL === cs.padL && g.padR === cs.padL && o.padL === cs.padL && o.padR === cs.padL
      && g.minHeight === cs.minH && o.minHeight === cs.minH,
      label + ': padding ' + cs.padL + ' and min-height ' + cs.minH,
      { g: { padL: g.padL, padR: g.padR, minH: g.minHeight }, o: { padL: o.padL, padR: o.padR, minH: o.minHeight } });
    ok(g.hasTitle === false && o.hasTitle === false,
      label + ': no title attribute on either button', { g: g.hasTitle, o: o.hasTitle });
    ok(g.x < o.x && near(g.y, o.y),
      label + ': ghost is left of once on the same row', { g: { x: g.x, y: g.y }, o: { x: o.x, y: o.y } });
    ok(p.bar && near(p.bar.actRight, p.bar.right - 11, 1),
      label + ': action group is flush right inside the warnbar',
      { actRight: p.bar && p.bar.actRight, barRight: p.bar && p.bar.right });
    ok(p.bar && canon(p.bar.bg) === E.warnBg && canon(p.bar.borderColor) === E.warnBd,
      label + ': warnbar background / border keep --warn-bg / --warn-bd',
      { bg: p.bar && p.bar.bg, border: p.bar && p.bar.borderColor });

    if (cs.desktop) {
      ok(p.bar && near(p.bar.h, 50, 0.5),
        label + ': desktop warnbar height is 50px', p.bar && p.bar.h);
      ok(p.bar && p.bar.radius === '9px' && p.bar.padT === '8px' && p.bar.padR === '10px'
        && p.bar.padB === '8px' && p.bar.padL === '12px',
        label + ': desktop warnbar radius 9px and padding 8/10/8/12 unchanged',
        p.bar && { radius: p.bar.radius, pt: p.bar.padT, pr: p.bar.padR, pb: p.bar.padB, pl: p.bar.padL });
      ok(p.bar && p.bar.flexWrap !== 'wrap',
        label + ': desktop warnbar stays single-line (no wrap)', p.bar && p.bar.flexWrap);
    } else {
      ok(p.bar && p.bar.flexWrap === 'wrap',
        label + ': <=560px warnbar wraps', p.bar && p.bar.flexWrap);
      ok(p.bar && p.bar.actY !== null && p.bar.txtBottom !== null && p.bar.actY >= p.bar.txtBottom - 0.75,
        label + ': <=560px action row sits below the text row',
        p.bar && { txtBottom: p.bar.txtBottom, actY: p.bar.actY });
      ok(p.bar && ['flex-end', 'end', 'flow-end', 'right'].includes(p.bar.actJustify),
        label + ': <=560px action row is right aligned (computed justify-content means end)', p.bar && p.bar.actJustify);
    }

    /* ---- 真实指针悬停: ghost ---- */
    await EV('document.getElementById("wbFolders").querySelector("button.wbtn.ghost").scrollIntoView({block:"center"})');
    await sleep(300);
    await mouseMove(4, 4);
    await sleep(180);
    p = await probe();
    let gh = p.btns[0];
    ok(gh && gh.hit === true, label + ': ghost button is hit-testable at its center', gh && { x: gh.x, y: gh.y, w: gh.w, h: gh.h });
    if (gh && gh.hit) await mouseMove(Math.round(gh.cx), Math.round(gh.cy));
    await sleep(280);
    p = await probe();
    gh = p.btns[0];
    ok(gh.hover === true && gh.focus === false,
      label + ': ghost enters real :hover state on pointer move', { hover: gh.hover, focus: gh.focus });
    ok(canon(gh.color) === E.fg && canon(gh.bg) === E.warnBg && canon(gh.borderColor) === E.warnBd,
      label + ': ghost hover = --warn-bg background, --warn-bd border, --fg text',
      { color: gh.color, bg: gh.bg, border: gh.borderColor });
    ok(near(gh.w, cs.bw) && near(gh.h, cs.bh) && gh.radius === '8px' && gh.fontSize === '12px' && gh.fontWeight === '400',
      label + ': ghost hover keeps geometry, radius and font',
      { w: gh.w, h: gh.h, radius: gh.radius, fs: gh.fontSize, fw: gh.fontWeight });
    await mouseMove(4, 4);
    await sleep(180);
    p = await probe();
    ok(p.btns[0].hover === false && canon(p.btns[0].bg) === TRANSPARENT && canon(p.btns[0].borderColor) === TRANSPARENT
      && canon(p.btns[0].color) === E.fg,
      label + ': ghost returns to transparent base after pointer leaves',
      { hover: p.btns[0].hover, bg: p.btns[0].bg, border: p.btns[0].borderColor, color: p.btns[0].color });

    /* ---- 真实指针悬停: once ---- */
    await EV('document.getElementById("wbFolders").querySelector("button.wbtn:not(.ghost)").scrollIntoView({block:"center"})');
    await sleep(300);
    await mouseMove(4, 4);
    await sleep(180);
    p = await probe();
    let oh = p.btns[1];
    ok(oh && oh.hit === true, label + ': once button is hit-testable at its center', oh && { x: oh.x, y: oh.y, w: oh.w, h: oh.h });
    if (oh && oh.hit) await mouseMove(Math.round(oh.cx), Math.round(oh.cy));
    await sleep(280);
    p = await probe();
    oh = p.btns[1];
    ok(oh.hover === true && oh.focus === false,
      label + ': once enters real :hover state on pointer move', { hover: oh.hover, focus: oh.focus });
    ok(canon(oh.color) === E.fg && canon(oh.borderColor) === E.warn && canon(oh.bg) === WHITE04,
      label + ': once hover = --warn border, --fg text, base background',
      { color: oh.color, border: oh.borderColor, bg: oh.bg });
    ok(near(oh.w, cs.bw) && near(oh.h, cs.bh) && oh.radius === '8px' && oh.fontSize === '12px' && oh.fontWeight === '400',
      label + ': once hover keeps geometry, radius and font',
      { w: oh.w, h: oh.h, radius: oh.radius, fs: oh.fontSize, fw: oh.fontWeight });
    await mouseMove(4, 4);
    await sleep(180);
    p = await probe();
    ok(p.btns[1].hover === false && canon(p.btns[1].borderColor) === E.warnLine && canon(p.btns[1].color) === E.fg
      && canon(p.btns[1].bg) === WHITE04,
      label + ': once returns to --warn-line border after pointer leaves',
      { hover: p.btns[1].hover, border: p.btns[1].borderColor, color: p.btns[1].color, bg: p.btns[1].bg });

    /* ---- 真实键盘 Tab: 依次聚焦 ghost -> once, :focus-visible 外环 ---- */
    await mouseMove(4, 4);
    await blurActive();
    await sleep(120);
    let reached = -1;
    let tabs = 0;
    for (let i = 0; i < 160; i++) {
      await tabKey();
      tabs++;
      const ai = await activeIdx();
      if (ai === 0) { reached = 0; break; }
      if (ai === 1) { reached = 1; break; }
    }
    ok(reached === 0,
      label + ': real Tab reaches the left ghost button first (' + tabs + ' presses)',
      { reached: reached, tabs: tabs });
    p = await probe();
    gh = p.btns[0];
    ok(gh.active === true && gh.focus === true && gh.focusVisible === true,
      label + ': ghost has real :focus and :focus-visible after Tab',
      { active: gh.active, focus: gh.focus, fv: gh.focusVisible });
    ok(gh.outlineStyle === 'solid' && gh.outlineWidth === '2px' && canon(gh.outlineColor) === E.acc
      && gh.outlineOffset === '2px',
      label + ': ghost focus ring is 2px --acc solid with 2px offset',
      { style: gh.outlineStyle, width: gh.outlineWidth, color: gh.outlineColor, offset: gh.outlineOffset });
    ok(canon(gh.color) === E.fg && canon(gh.bg) === TRANSPARENT && canon(gh.borderColor) === TRANSPARENT,
      label + ': ghost focus keeps base text / transparent background and border',
      { color: gh.color, bg: gh.bg, border: gh.borderColor });

    await tabKey();
    tabs++;
    const ai2 = await activeIdx();
    p = await probe();
    oh = p.btns[1];
    ok(ai2 === 1 && oh.active === true && oh.focusVisible === true,
      label + ': next Tab moves focus to the right once button (still :focus-visible)',
      { activeIdx: ai2, active: oh.active, fv: oh.focusVisible, tabs: tabs });
    ok(oh.outlineStyle === 'solid' && oh.outlineWidth === '2px' && canon(oh.outlineColor) === E.acc
      && oh.outlineOffset === '2px',
      label + ': once focus ring is 2px --acc solid with 2px offset',
      { style: oh.outlineStyle, width: oh.outlineWidth, color: oh.outlineColor, offset: oh.outlineOffset });
    ok(canon(oh.color) === E.fg && canon(oh.borderColor) === E.warnLine && canon(oh.bg) === WHITE04,
      label + ': once focus keeps base text / border / background colors',
      { color: oh.color, border: oh.borderColor, bg: oh.bg });
    ok(oh.hasTitle === false && gh.hasTitle === false,
      label + ': focus does not introduce title attributes', { ghost: gh.hasTitle, once: oh.hasTitle });

    await blurActive();
    await mouseMove(4, 4);
    await sleep(120);
  }

  /* ---------------- 4. JS 异常与日志 ---------------- */
  console.log('\n== 4. no JS exceptions / log errors ==');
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
  killTree(server);
  await sleep(600);
  if (fail) {
    console.log('  临时目录保留 (失败排查): ' + tmpRoot);
  } else {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
  }
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
