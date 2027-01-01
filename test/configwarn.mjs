/* 配置告警迁入设置页分区端到端回归 (T-20261231-02).

   覆盖:
   - 主页与 /api/config 不再有旧黄条 #cfgWarn / showConfigWarning / warnings 与两条 sharp 长文案.
   - 本机管理员在 folders.json / users.json 损坏时的设置页告警条 (role=note, 无 aria-live),
     标题与导航告警色, 空态文案, 暂不提示 / 不再提示 / 复发清理语义, 保存修复后消失.
   - 远程内容访问者 /api/config 字段收敛与前端远程管理员视角不显示告警色.
   - 运行状态程序信息两行 (数据目录 / 程序目录) 与不可写结构静态断言.
   - 主页损坏空态区分本机管理员 / 非本机, 以及健康空态对照.
   - 全程无 Runtime.exceptionThrown / Log error.

   自起临时 server.js 实例 + 临时数据目录 + headless Chrome; 端口默认取空闲端口,
   可用 CW_PORT / CW_CDP_PORT / CHROME_PATH 覆盖; 不碰真实 8787 / config / logs / 账号.
   用法: node test/configwarn.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/configwarn.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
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
const USERS_WARN = 'users.json 损坏, 局域网访问已拒绝. 请在设置页的"用户与账号"中新增或修改一个账号以重建该文件';
const LS_KEY = 'fb-sp-warn-dismiss-v1';

let pass = 0;
let fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else {
    fail++;
    console.log('  XX  ' + label + (extra !== undefined
      ? '  -> ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 480) : ''));
  }
};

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

const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

/* ---------------- 1. 静态源码断言 ---------------- */
console.log('== 1. static source ==');
const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8');
ok(!/cfgWarn/i.test(htmlSrc) && !/showConfigWarning/.test(htmlSrc),
  'public/index.html has no cfgWarn / showConfigWarning');
ok(!/cfgWarn/i.test(cssSrc), 'public/app.css has no cfgWarn');
ok(!htmlSrc.includes('未安装 sharp, 图片缩略图正由')
  && !htmlSrc.includes('SHARP_DISABLE 已设置, 图片缩略图强制使用'),
  'public/index.html has neither old sharp long warning');
ok(htmlSrc.includes(FOLDER_WARN) && htmlSrc.includes(USERS_WARN),
  'index.html contains exact folders / users warnbar copy');
ok(htmlSrc.includes('文件夹配置损坏, 列表已停用')
  && htmlSrc.includes('folders.json 无法读取. 到设置页"共享文件夹"重新添加文件夹即可修复')
  && htmlSrc.includes('去设置页修复')
  && htmlSrc.includes('暂无可用文件夹')
  && htmlSrc.includes('共享文件夹要在服务器那台电脑上管理, 这台设备上无法操作'),
  'index.html contains local-admin and non-local damaged home empty-state copy');
ok(htmlSrc.includes('清单读取失败. 点下方按钮添加文件夹即可修复.')
  && htmlSrc.includes('账号名单读取失败. 添加一个账号后会重建 users.json.'),
  'index.html contains damaged settings empty-state copy for folders / users');
ok(/class="no">不可写<\/span>/.test(htmlSrc)
  && /class="src">[^<]*配置已放在数据目录/.test(htmlSrc)
  && htmlSrc.includes('appDirWritable === false'),
  'status non-writable structure: span.no + span.src + 配置已放在数据目录');
ok(cssSrc.includes('.warnbar') && cssSrc.includes('.sp-sec.sec-warn')
  && cssSrc.includes('.sp-nav button.nav-warn') && cssSrc.includes('.sp-cur .no{color:var(--warn)}')
  && /\.warn\{/.test(cssSrc),
  'app.css has warnbar / sec-warn / nav-warn / yellow .no and keeps global .warn');

/* ---------------- 临时夹具与服务 ---------------- */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cwarn-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const localDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'files', 'msgfix');
for (const d of [dataDir, cacheDir, logDir, localDir, mediaDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(mediaDir, 'hello.txt'), 'config warn fixture\n', 'utf8');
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
let LAN_HOST = '';
let cmd = null;
let EV = null;

try {
  PORT = Number(process.env.CW_PORT || 0) || await freePort('127.0.0.1');
  CDP_PORT = Number(process.env.CW_CDP_PORT || 0) || await freePort('127.0.0.1');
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

  const apiGet = async (p) => {
    const r = await fetch(BASE.replace(/\/$/, '') + p, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
    let json = null;
    try { json = await r.json(); } catch (_) {}
    return { status: r.status, json };
  };
  const rawReq = (opts) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: PORT, method: opts.method || 'GET', path: opts.path || '/api/config',
      headers: opts.headers || {},
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, text, json });
      });
    });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });

  /* ---------------- 2. 服务端 API 形态 ---------------- */
  console.log('\n== 2. isolated server and /api/config shape ==');
  ok(true, 'isolated server online: ' + BASE);
  const full0 = await apiGet('/api/config?full=1');
  const fj = full0.json || {};
  ok(full0.status === 200 && !hasOwn(fj, 'warnings'),
    'local admin /api/config?full=1 is 200 without warnings key', full0.status);
  ok(fj.me && fj.me.admin === true && fj.me.viaLocal === true,
    'broken configs still allow local admin via loopback', fj.me);
  ok(fj.configBroken && fj.configBroken.folders === true && fj.configBroken.users === true,
    'local admin configBroken reports both folders and users broken', fj.configBroken);
  ok(fj.authRequired === true, 'broken users.json keeps authRequired true (fail closed)', fj.authRequired);
  ok(typeof fj.foldersBroken === 'boolean' && fj.foldersBroken === true,
    'local admin response carries boolean foldersBroken=true', fj.foldersBroken);
  ok(typeof fj.dataDir === 'string' && normPath(fj.dataDir) === normPath(dataDir),
    'dataDir equals isolated temp data directory', fj.dataDir);
  ok(typeof fj.appDirWritable === 'boolean', 'appDirWritable is boolean', fj.appDirWritable);
  ok(Array.isArray(fj.folders) && fj.folders.length === 0,
    'broken folders.json yields empty folders list (no silent default root)', fj.folders);

  const base0 = await apiGet('/api/config');
  const bj = base0.json || {};
  ok(base0.status === 200 && !hasOwn(bj, 'warnings') && typeof bj.foldersBroken === 'boolean' && bj.foldersBroken === true,
    'local /api/config has no warnings and boolean foldersBroken=true', { status: base0.status, keys: Object.keys(bj).join(',') });

  LAN_HOST = (Array.isArray(fj.lanUrls) && fj.lanUrls.length)
    ? new URL(fj.lanUrls[0]).host : (os.hostname().toLowerCase() + ':' + PORT);
  const remoteBroken = await rawReq({ path: '/api/config', headers: { Host: LAN_HOST, Accept: 'application/json' } });
  ok(remoteBroken.status === 503 && !/warnings|configBroken|dataDir|appDirWritable|foldersBroken/.test(remoteBroken.text),
    'remote request while users.json is broken is 503 and leaks none of the removed/private keys',
    { status: remoteBroken.status, body: remoteBroken.text.slice(0, 120) });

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
  cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); } }, 25000);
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
  const waitEval = (expr, timeout, step) => waitFor(async () => EV(expr), timeout || 8000, step || 120);
  const click = (sel) => EV('(function(){ var el = document.querySelector(' + JSON.stringify(sel)
    + '); if (!el) return false; el.click(); return true; })()');
  const probe = async (sec) => JSON.parse(await EV('JSON.stringify(__cw.warn(' + JSON.stringify(sec) + '))'));
  const lsList = async () => JSON.parse(await EV('JSON.stringify(__cw.ls())'));
  const hasId = (arr, k) => Array.isArray(arr) && arr.indexOf(k) >= 0;
  const navSym = async (sec) => JSON.parse(await EV(`(function(){
    var b = document.querySelector('#spNav button[data-sec="${sec}"]');
    if (!b) return JSON.stringify(null);
    var v = b.querySelector('.nvw'); var sr = b.querySelector('.nvw-sr');
    return JSON.stringify({ warn: b.classList.contains('nav-warn'), display: v ? getComputedStyle(v).display : '', text: v ? v.textContent : '', ariaHidden: v ? v.getAttribute('aria-hidden') : '', srText: sr ? sr.textContent : '', srDisplay: sr ? getComputedStyle(sr).display : '' });
  })()`));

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
      '  window.__cw = {',
      '    ls: function(){ try { var v = JSON.parse(localStorage.getItem("fb-sp-warn-dismiss-v1") || "[]"); return Array.isArray(v) ? v : null; } catch (_) { return null; } },',
      '    warn: function(sec){',
      '      var s = document.getElementById(sec === "folders" ? "spFolders" : "spUsers");',
      '      var body = document.getElementById(sec === "folders" ? "spFoldersBody" : "spUsersBody");',
      '      var w = body ? body.querySelector(".warnbar") : null;',
      '      var nav = document.querySelector("#spNav button[data-sec=\\"" + sec + "\\"]");',
      '      var out = { secWarn: !!(s && s.classList.contains("sec-warn")), navWarn: !!(nav && nav.classList.contains("nav-warn")), bar: null, first: false };',
      '      if (w) {',
      '        var btns = [].slice.call(w.querySelectorAll("button")).map(function(b){ var r = b.getBoundingClientRect(); return { text: b.textContent.trim(), title: b.getAttribute("title"), hasTitle: b.hasAttribute("title"), mode: b.getAttribute("data-warn-dismiss") || "", id: b.getAttribute("data-warn-id") || "", ghost: b.classList.contains("ghost"), left: r.left, top: r.top }; });',
      '        var txt = w.querySelector(".wtxt");',
      '        out.first = !!(body && body.firstElementChild === w);',
      '        out.bar = { id: w.id || "", cls: w.className, role: w.getAttribute("role") || "", ariaLive: w.hasAttribute("aria-live"), childStatus: !!w.querySelector("[role=status]"), childLive: !!w.querySelector("[aria-live]"), txtId: txt ? txt.id : "", text: txt ? txt.textContent.trim() : "", btns: btns };',
      '      }',
      '      var nvw = nav ? nav.querySelector(".nvw") : null;',
      '      var nvwSr = nav ? nav.querySelector(".nvw-sr") : null;',
      '      out.nvw = nvw ? { present: true, text: nvw.textContent, ariaHidden: nvw.getAttribute("aria-hidden"), display: getComputedStyle(nvw).display, srText: nvwSr ? nvwSr.textContent : "", srDisplay: nvwSr ? getComputedStyle(nvwSr).display : "" } : null;',
      '      return out;',
      '    }',
      '  };',
      '})();',
    ].join('\n'),
  });

  /* ---------------- 3. 主页损坏空态与本机管理员入口 ---------------- */
  console.log('\n== 3. home damaged empty state (local admin) ==');
  await cmd('Page.navigate', { url: BASE });
  let ms = await waitFor(async () => EV('document.readyState === "complete" && typeof state !== "undefined" && !!state.cfg'
    + ' && !!document.getElementById("main") && document.getElementById("main").innerText.indexOf("文件夹配置损坏, 列表已停用") >= 0'), 15000, 150);
  ok(ms >= 0, 'home rendered damaged empty state for local admin', ms);

  const home1 = JSON.parse(await EV(`JSON.stringify((function(){
    var main = document.getElementById("main");
    var btn = main ? main.querySelector('button[data-open-set="folders"]') : null;
    return {
      path: location.pathname,
      hasCfgWarn: !!document.querySelector("#cfgWarn"),
      hasCfgWarnCls: !!document.querySelector(".cfgwarn"),
      hasFn: typeof window.showConfigWarning !== "undefined",
      bodyText: document.body.innerText,
      mainText: main ? main.innerText : "",
      btnText: btn ? btn.textContent.trim() : "",
      btnOpenSet: btn ? btn.getAttribute("data-open-set") : "",
      btnInMain: !!(btn && main && main.contains(btn)),
      foldersBroken: !!(state.cfg && state.cfg.foldersBroken === true),
      cfgBroken: !!(state.cfg && state.cfg.configBroken && state.cfg.configBroken.folders === true),
      cfgFolders: state.cfg && state.cfg.folders ? state.cfg.folders.length : -1,
      me: state.cfg && state.cfg.me ? state.cfg.me : null
    };
  })())`));
  ok(home1.hasCfgWarn === false && home1.hasCfgWarnCls === false && home1.hasFn === false,
    'home has no #cfgWarn / .cfgwarn / showConfigWarning', { id: home1.hasCfgWarn, cls: home1.hasCfgWarnCls, fn: home1.hasFn });
  ok(!home1.bodyText.includes('未安装 sharp, 图片缩略图正由')
    && !home1.bodyText.includes('SHARP_DISABLE 已设置, 图片缩略图强制使用'),
    'home body has neither old sharp long warning');
  ok(home1.mainText.includes('文件夹配置损坏, 列表已停用')
    && home1.mainText.includes('folders.json 无法读取. 到设置页"共享文件夹"重新添加文件夹即可修复'),
    'home local damaged title and sub copy exact', home1.mainText.slice(0, 160));
  ok(home1.btnInMain && home1.btnOpenSet === 'folders' && home1.btnText === '去设置页修复',
    'home damaged empty state has 去设置页修复 button with data-open-set=folders', home1.btnText);
  ok(home1.foldersBroken === true && home1.cfgBroken === true && home1.cfgFolders === 0,
    'home state.cfg carries foldersBroken / configBroken and empty folders', { fb: home1.foldersBroken, cb: home1.cfgBroken, n: home1.cfgFolders });
  ok(home1.me && home1.me.admin === true && home1.me.viaLocal === true,
    'home local admin identity is admin + viaLocal', home1.me);

  ok(await click('#main button[data-open-set="folders"]') === true, 'click 去设置页修复');
  ms = await waitFor(async () => EV('location.pathname === "/settings" && document.readyState === "complete"'
    + ' && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function"'
    + ' && typeof SP !== "undefined" && !!SP.cfg && SP.sec === "folders" && !document.getElementById("spFolders").hidden'
    + ' && !!document.querySelector("#spFoldersBody .sp-crumbrow")'), 15000, 150);
  ok(ms >= 0, 'clicking repair opens settings folders section', ms);
  await sleep(200);

  /* ---------------- 4. folders 告警条与关闭语义 ---------------- */
  console.log('\n== 4. folders section warnbar and dismiss semantics ==');
  ok(await EV('!document.querySelector("#cfgWarn") && !document.querySelector(".cfgwarn") && typeof window.showConfigWarning === "undefined"')
    === true, 'settings page has no legacy yellow bar');
  let fw = await probe('folders');
  ok(fw.secWarn && fw.navWarn, 'folders broken: section has .sec-warn and nav has .nav-warn', fw);
  const fSym0 = await navSym('folders');
  const uSym0 = await navSym('users');
  ok(fSym0 && uSym0 && fSym0.warn && uSym0.warn && fSym0.display !== 'none' && uSym0.display !== 'none'
    && fSym0.text === '\u26A0' && uSym0.text === '\u26A0' && fSym0.ariaHidden === 'true' && uSym0.ariaHidden === 'true'
    && fSym0.srText === '配置异常' && uSym0.srText === '配置异常' && fSym0.srDisplay === 'block' && uSym0.srDisplay === 'block',
    'both configs broken: folders and users nav symbols visible with 配置异常 sr text', { f: fSym0, u: uSym0 });
  ok(fw.bar && fw.first, 'folders .warnbar is the first child of #spFoldersBody', fw.bar);
  ok(fw.bar && fw.bar.role === 'note' && fw.bar.ariaLive === false && fw.bar.childStatus === false && fw.bar.childLive === false,
    'folders warnbar is role=note without role=status / aria-live', fw.bar);
  ok(fw.bar && fw.bar.id === 'wbFolders' && fw.bar.txtId === 'wbFoldersTxt' && fw.bar.text === FOLDER_WARN,
    'folders warnbar text matches brief exactly', fw.bar);
  ok(fw.bar && fw.bar.btns.length === 2
    && fw.bar.btns[0].text === '不再提示' && fw.bar.btns[0].hasTitle === false && fw.bar.btns[0].title === null
    && fw.bar.btns[0].mode === 'forever' && fw.bar.btns[0].id === 'folders-broken' && fw.bar.btns[0].ghost === true
    && fw.bar.btns[1].text === '暂不提示' && fw.bar.btns[1].hasTitle === false && fw.bar.btns[1].title === null
    && fw.bar.btns[1].mode === 'once' && fw.bar.btns[1].id === 'folders-broken' && fw.bar.btns[1].ghost === false,
    'folders warnbar buttons: left forever ghost / right once default, copy exact, no title', fw.bar && fw.bar.btns);
  ok(fw.bar && fw.bar.btns.length === 2 && fw.bar.btns[0].left < fw.bar.btns[1].left,
    'folders warnbar buttons laid out left to right (forever then once)', fw.bar && fw.bar.btns);
  ok(await EV('document.getElementById("spFoldersBody").innerText.indexOf("清单读取失败. 点下方按钮添加文件夹即可修复.") >= 0') === true,
    'folders damaged settings empty-state copy present');
  ok(await EV('JSON.stringify(__cw.ls())') === 'null' || !hasId(await lsList(), 'folders-broken'),
    'folders-broken not stored before any forever dismiss');

  /* 暂不提示: 条消失, 告警色保留, 不落 localStorage, 同分区重画保持隐藏, 重新进入复现. */
  ok(await click('#wbFolders button[data-warn-dismiss="once"]') === true, 'click folders 暂不提示');
  await sleep(250);
  fw = await probe('folders');
  ok(fw.bar === null && fw.secWarn && fw.navWarn,
    'once: warnbar hidden while sec-warn / nav-warn stay', fw);
  const fSym1 = await navSym('folders');
  ok(fSym1.display !== 'none' && fSym1.warn && fSym1.srDisplay === 'block',
    'once: folders nav warning symbol stays visible after warnbar is dismissed', fSym1);
  let ls = await lsList();
  ok(!hasId(ls, 'folders-broken'), 'once: folders-broken not written to localStorage', ls);
  await EV('spRenderFolders(); true');
  await sleep(200);
  fw = await probe('folders');
  ok(fw.bar === null && fw.secWarn && fw.navWarn,
    'once: same-section redraw keeps warnbar hidden and warn colors on', fw);
  ok(await click('#spNav button[data-sec="cue"]') === true, 'switch to cue section');
  ok(await waitEval('SP.sec === "cue" && !document.getElementById("spCue").hidden', 4000) >= 0, 'cue section active');
  ok(await click('#spNav button[data-sec="folders"]') === true, 're-enter folders section');
  ms = await waitFor(async () => EV('SP.sec === "folders" && !!document.querySelector("#spFoldersBody .sp-crumbrow")'
    + ' && !!document.getElementById("wbFolders")'), 8000, 120);
  ok(ms >= 0, 'once: re-entering folders shows warnbar again', ms);

  /* 不再提示: 写 localStorage, 切分区与刷新后仍隐藏, 告警色保留. */
  ok(await click('#wbFolders button[data-warn-dismiss="forever"]') === true, 'click folders 不再提示');
  await sleep(250);
  fw = await probe('folders');
  ls = await lsList();
  ok(fw.bar === null && fw.secWarn && fw.navWarn,
    'forever: warnbar hidden while sec-warn / nav-warn stay', fw);
  ok(hasId(ls, 'folders-broken'), 'forever: localStorage stores folders-broken', ls);
  const fSym2 = await navSym('folders');
  ok(fSym2.display !== 'none' && fSym2.warn, 'forever: folders nav warning symbol stays visible after warnbar is dismissed', fSym2);
  ok(await click('#spNav button[data-sec="cue"]') === true, 'switch to cue after forever dismiss');
  ok(await waitEval('SP.sec === "cue"', 4000) >= 0, 'cue section active after forever dismiss');
  ok(await click('#spNav button[data-sec="folders"]') === true, 're-enter folders after forever dismiss');
  ms = await waitFor(async () => EV('SP.sec === "folders" && !!document.querySelector("#spFoldersBody .sp-crumbrow")'), 8000, 120);
  await sleep(250);
  fw = await probe('folders');
  ok(ms >= 0 && fw.bar === null && fw.secWarn && fw.navWarn && hasId(await lsList(), 'folders-broken'),
    'forever: re-entering folders keeps warnbar hidden, warn colors on, record stored', fw);

  await cmd('Page.reload', { ignoreCache: true });
  ms = await waitFor(async () => EV('document.readyState === "complete" && document.body'
    + ' && document.body.dataset.page === "settings" && typeof spShowSec === "function"'
    + ' && typeof SP !== "undefined" && !!SP.cfg'), 15000, 150);
  ok(ms >= 0, 'settings page reloaded', ms);
  await sleep(250);
  ok(await click('#spNav button[data-sec="folders"]') === true, 'open folders after reload');
  ms = await waitFor(async () => EV('SP.sec === "folders" && !!document.querySelector("#spFoldersBody .sp-crumbrow")'), 8000, 120);
  await sleep(250);
  fw = await probe('folders');
  ok(ms >= 0 && fw.bar === null && fw.secWarn && fw.navWarn && hasId(await lsList(), 'folders-broken'),
    'forever: after page reload folders warnbar still hidden, warn colors on, record stored', fw);
  const fSym3 = await navSym('folders');
  ok(fSym3.display !== 'none' && fSym3.warn && fSym3.srDisplay === 'block',
    'forever: after page reload folders nav warning symbol stays visible', fSym3);

  /* 通过 spSaveFolders 修复 folders.json. */
  const fixedFolder = await EV('(async function(){ return await spSaveFolders([{ name: "msgfix", path: '
    + JSON.stringify(mediaDir) + ' }], null); })()');
  ok(fixedFolder === true, 'spSaveFolders(msgfix) returned true', fixedFolder);
  ms = await waitFor(async () => EV(`SP.sec === "folders"
    && !!(SP.cfg && SP.cfg.configBroken && SP.cfg.configBroken.folders === false)
    && !document.querySelector("#wbFolders")
    && !document.getElementById("spFolders").classList.contains("sec-warn")
    && !document.querySelector('#spNav button[data-sec="folders"]').classList.contains("nav-warn")
    && document.getElementById("spFoldersBody").innerText.indexOf("msgfix") >= 0
    && document.getElementById("spFoldersBody").innerText.indexOf("清单读取失败") < 0`), 12000, 150);
  ok(ms >= 0, 'after folder repair: warnbar / sec-warn / nav-warn gone, list shows msgfix', ms);
  const fSym4 = await navSym('folders');
  const uSym4 = await navSym('users');
  ok(fSym4.warn === false && fSym4.display === 'none' && fSym4.srDisplay === 'none'
    && uSym4.warn === true && uSym4.display !== 'none' && uSym4.srDisplay === 'block',
    'after folder repair: folders nav symbol hidden, users nav symbol still visible (users.json still broken)', { f: fSym4, u: uSym4 });
  ls = await lsList();
  ok(!hasId(ls, 'folders-broken'), 'after folder repair: folders-broken cleared from localStorage', ls);

  const full1 = await apiGet('/api/config?full=1');
  const f1 = full1.json || {};
  ok(full1.status === 200 && !hasOwn(f1, 'warnings')
    && f1.configBroken && f1.configBroken.folders === false && f1.configBroken.users === true
    && f1.authRequired === true,
    'server after folder repair: configBroken.folders=false, users still true, authRequired true, no warnings',
    { status: full1.status, cb: f1.configBroken, auth: f1.authRequired });
  ok(Array.isArray(f1.folders) && f1.folders.some((f) => f.name === 'msgfix' && normPath(f.path) === normPath(mediaDir)),
    'server folders list contains msgfix with isolated media path', f1.folders);
  let diskFolders = null;
  try { diskFolders = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8')); } catch (_) {}
  ok(diskFolders && Array.isArray(diskFolders.folders)
    && diskFolders.folders.some((f) => f.name === 'msgfix' && normPath(f.path) === normPath(mediaDir)),
    'folders.json on disk is valid JSON containing msgfix', diskFolders);

  /* ---------------- 5. 复发清理语义 ---------------- */
  console.log('\n== 5. recurrence reconcile semantics ==');
  const rec = JSON.parse(await EV(`(function(){
    var out = {};
    function setLs(a){ localStorage.setItem('${LS_KEY}', JSON.stringify(a)); }
    setLs(['folders-broken', 'users-broken']);
    spWarnReconcile({ configBroken: { folders: false, users: false } });
    out.bothFalse = __cw.ls();
    setLs(['folders-broken', 'users-broken']);
    spWarnReconcile({});
    out.emptyCfg = __cw.ls();
    setLs(['folders-broken', 'users-broken']);
    spWarnReconcile({ configBroken: { folders: false } });
    out.partialCfg = __cw.ls();
    setLs(['folders-broken', 'users-broken']);
    spWarnReconcile({ configBroken: null });
    out.nullCfg = __cw.ls();
    setLs(['folders-broken', 'users-broken']);
    spWarnReconcile({ configBroken: { folders: false, users: true } });
    out.oneFixed = __cw.ls();
    localStorage.removeItem('${LS_KEY}');
    spWarnSync(SP.cfg);
    return JSON.stringify(out);
  })()`));
  ok(Array.isArray(rec.bothFalse) && !hasId(rec.bothFalse, 'folders-broken') && !hasId(rec.bothFalse, 'users-broken'),
    'reconcile with both booleans false clears both dismiss records', rec.bothFalse);
  ok(hasId(rec.emptyCfg, 'folders-broken') && hasId(rec.emptyCfg, 'users-broken'),
    'reconcile with missing configBroken ({}) clears nothing', rec.emptyCfg);
  ok(hasId(rec.partialCfg, 'folders-broken') && hasId(rec.partialCfg, 'users-broken'),
    'reconcile with non-boolean users field clears nothing', rec.partialCfg);
  ok(hasId(rec.nullCfg, 'folders-broken') && hasId(rec.nullCfg, 'users-broken'),
    'reconcile with configBroken=null clears nothing', rec.nullCfg);
  ok(!hasId(rec.oneFixed, 'folders-broken') && hasId(rec.oneFixed, 'users-broken'),
    'reconcile with folders=false, users=true clears only folders-broken', rec.oneFixed);

  /* ---------------- 6. users 告警条, 空态与修复 ---------------- */
  console.log('\n== 6. users section warnbar, empty state and repair ==');
  ok(await click('#spNav button[data-sec="users"]') === true, 'open users section');
  ms = await waitFor(async () => EV('SP.sec === "users" && !!SP.cfg && Array.isArray(SP.cfg.users)'
    + ' && !!document.querySelector("#spUsersBody .sp-uempty")'), 10000, 150);
  ok(ms >= 0, 'users section rendered damaged empty state', ms);
  await sleep(200);
  let uw = await probe('users');
  ok(uw.secWarn && uw.navWarn, 'users broken: section has .sec-warn and nav has .nav-warn', uw);
  const uSym5 = await navSym('users');
  ok(uSym5.warn && uSym5.display !== 'none' && uSym5.text === '\u26A0' && uSym5.srText === '配置异常',
    'users broken: users nav warning symbol visible', uSym5);
  ok(uw.bar && uw.first && uw.bar.role === 'note' && uw.bar.ariaLive === false && uw.bar.childStatus === false && uw.bar.childLive === false,
    'users warnbar is first child, role=note, no role=status / aria-live', uw.bar);
  ok(uw.bar && uw.bar.id === 'wbUsers' && uw.bar.txtId === 'wbUsersTxt' && uw.bar.text === USERS_WARN,
    'users warnbar text matches brief exactly', uw.bar);
  ok(uw.bar && uw.bar.btns.length === 2
    && uw.bar.btns[0].text === '不再提示' && uw.bar.btns[0].mode === 'forever' && uw.bar.btns[0].id === 'users-broken' && uw.bar.btns[0].ghost === true
    && uw.bar.btns[1].text === '暂不提示' && uw.bar.btns[1].mode === 'once' && uw.bar.btns[1].id === 'users-broken' && uw.bar.btns[1].ghost === false
    && uw.bar.btns[0].hasTitle === false && uw.bar.btns[0].title === null
    && uw.bar.btns[1].hasTitle === false && uw.bar.btns[1].title === null,
    'users warnbar buttons: left forever ghost / right once default, copy exact, no title', uw.bar && uw.bar.btns);
  ok(await EV('document.getElementById("spUsersBody").innerText.indexOf("账号名单读取失败. 添加一个账号后会重建 users.json.") >= 0') === true,
    'users damaged empty-state copy present');
  ok(await EV('JSON.stringify({ n: (SP.cfg.users || []).length, auth: SP.cfg.authRequired, broken: !!(SP.cfg.configBroken && SP.cfg.configBroken.users) })')
    === JSON.stringify({ n: 0, auth: true, broken: true }),
    'users cfg: empty list, authRequired true, configBroken.users true');

  ok(await click('#wbUsers button[data-warn-dismiss="forever"]') === true, 'click users 不再提示');
  await sleep(250);
  uw = await probe('users');
  ls = await lsList();
  ok(uw.bar === null && uw.secWarn && uw.navWarn && hasId(ls, 'users-broken') && !hasId(ls, 'folders-broken'),
    'users forever: warnbar hidden, warn colors on, localStorage stores only users-broken', { uw, ls });
  const uSym6 = await navSym('users');
  ok(uSym6.display !== 'none' && uSym6.warn, 'users forever: users nav warning symbol stays visible after warnbar is dismissed', uSym6);
  ok(await click('#spNav button[data-sec="cue"]') === true, 'switch to cue before users re-enter');
  ok(await waitEval('SP.sec === "cue"', 4000) >= 0, 'cue section active');
  ok(await click('#spNav button[data-sec="users"]') === true, 're-enter users section');
  ms = await waitFor(async () => EV('SP.sec === "users" && !!document.querySelector("#spUsersBody .sp-uempty")'), 8000, 120);
  await sleep(250);
  uw = await probe('users');
  ok(ms >= 0 && uw.bar === null && uw.secWarn && uw.navWarn && hasId(await lsList(), 'users-broken'),
    'users forever: re-entering keeps warnbar hidden, warn colors on, record stored', uw);

  const fixedUser = await EV('(async function(){ return await spSaveUser("set", "WarnFix", "12345678", null); })()');
  ok(fixedUser === true, 'spSaveUser(set, WarnFix) returned true', fixedUser);
  ms = await waitFor(async () => EV(`SP.sec === "users" && !!SP.cfg
    && Array.isArray(SP.cfg.users) && SP.cfg.users.some(function(u){ return u.name === "WarnFix"; })
    && !!(SP.cfg.configBroken && SP.cfg.configBroken.users === false)
    && SP.cfg.authRequired === true
    && !document.querySelector("#wbUsers")
    && !document.getElementById("spUsers").classList.contains("sec-warn")
    && !document.querySelector('#spNav button[data-sec="users"]').classList.contains("nav-warn")
    && document.getElementById("spUsersBody").innerText.indexOf("WarnFix") >= 0
    && document.getElementById("spUsersBody").innerText.indexOf("账号名单读取失败") < 0`), 12000, 150);
  ok(ms >= 0, 'after user repair: warnbar / sec-warn / nav-warn gone, WarnFix listed, empty copy gone', ms);
  const fSym7 = await navSym('folders');
  const uSym7 = await navSym('users');
  ok(fSym7.warn === false && fSym7.display === 'none' && uSym7.warn === false && uSym7.display === 'none'
    && fSym7.srDisplay === 'none' && uSym7.srDisplay === 'none',
    'after user repair: both nav warning symbols and sr spans hidden', { f: fSym7, u: uSym7 });
  ls = await lsList();
  ok(!hasId(ls, 'users-broken') && !hasId(ls, 'folders-broken'),
    'after user repair: users-broken and folders-broken cleared from localStorage', ls);

  const full2 = await apiGet('/api/config?full=1');
  const f2 = full2.json || {};
  ok(full2.status === 200 && !hasOwn(f2, 'warnings')
    && f2.configBroken && f2.configBroken.folders === false && f2.configBroken.users === false
    && f2.authRequired === true,
    'server after user repair: both configBroken flags false, authRequired true, no warnings',
    { status: full2.status, cb: f2.configBroken, auth: f2.authRequired });
  ok(Array.isArray(f2.users) && f2.users.some((u) => u.name === 'WarnFix'),
    'server users list contains WarnFix', f2.users);
  let diskUsers = null;
  try { diskUsers = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf8')); } catch (_) {}
  const diskUserList = Array.isArray(diskUsers) ? diskUsers : (diskUsers && Array.isArray(diskUsers.users) ? diskUsers.users : null);
  ok(Array.isArray(diskUserList) && diskUserList.some((u) => u && u.name === 'WarnFix'),
    'users.json on disk is valid JSON containing WarnFix', diskUsers);

  /* ---------------- 7. 远程内容访问与远程管理员视角 ---------------- */
  console.log('\n== 7. remote content response shape and remote-admin UI view ==');
  const basic = 'Basic ' + Buffer.from('WarnFix:12345678').toString('base64');
  const remoteNoAuth = await rawReq({ path: '/api/config', headers: { Host: LAN_HOST, Accept: 'application/json' } });
  ok(remoteNoAuth.status === 401
    && !/warnings|configBroken|dataDir|appDirWritable|foldersBroken/.test(remoteNoAuth.text),
    'remote unauthenticated /api/config is 401 and exposes none of the removed/private keys',
    { status: remoteNoAuth.status, body: remoteNoAuth.text.slice(0, 120) });
  const remoteBasic = await rawReq({ path: '/api/config', headers: { Host: LAN_HOST, Accept: 'application/json', Authorization: basic } });
  const rb = remoteBasic.json || {};
  ok(remoteBasic.status === 200 && rb.me && rb.me.viaLocal === false && rb.me.admin === false && rb.me.user === 'WarnFix',
    'remote content user authenticates (Host is LAN name, not loopback) with me.viaLocal=false, me.admin=false',
    { status: remoteBasic.status, me: rb.me, host: LAN_HOST });
  ok(!hasOwn(rb, 'warnings') && !hasOwn(rb, 'configBroken') && !hasOwn(rb, 'dataDir') && !hasOwn(rb, 'appDirWritable'),
    'remote content /api/config has none of warnings / configBroken / dataDir / appDirWritable',
    Object.keys(rb).filter((k) => /warnings|configBroken|dataDir|appDirWritable/.test(k)).join(','));
  ok(typeof rb.foldersBroken === 'boolean' && rb.foldersBroken === false,
    'remote content /api/config keeps boolean foldersBroken', rb.foldersBroken);
  const remoteFull = await rawReq({ path: '/api/config?full=1', headers: { Host: LAN_HOST, Accept: 'application/json', Authorization: basic } });
  ok(remoteFull.status === 403, 'remote non-admin /api/config?full=1 is 403', remoteFull.status);

  const simAdmin = JSON.parse(await EV(`(function(){
    var out = {};
    SP.cfg.me = { admin: true, viaLocal: false, user: "RemoteAdmin", role: "admin" };
    SP.cfg.configBroken = { folders: true, users: true };
    SP.cfg.foldersBroken = true;
    spWarnSync(SP.cfg);
    spRenderFolders();
    spRenderUsers();
    out.remoteAdmin = { f: __cw.warn("folders"), u: __cw.warn("users") };
    SP.cfg.me = { admin: false, viaLocal: false };
    delete SP.cfg.configBroken;
    SP.cfg.foldersBroken = true;
    spWarnSync(SP.cfg);
    out.remoteUser = { f: __cw.warn("folders"), u: __cw.warn("users"), barF: spWarnBar(SP.cfg, "folders-broken") };
    return JSON.stringify(out);
  })()`));
  const ra = simAdmin.remoteAdmin;
  ok(ra.f.bar === null && ra.u.bar === null && !ra.f.secWarn && !ra.f.navWarn && !ra.u.secWarn && !ra.u.navWarn
    && ra.f.nvw && ra.f.nvw.display === 'none' && ra.u.nvw && ra.u.nvw.display === 'none'
    && ra.f.nvw.srDisplay === 'none' && ra.u.nvw.srDisplay === 'none',
    'simulated remote admin (me.admin=true, viaLocal=false) gets no warnbars, no warn colors and no nav symbols', ra);
  const ru = simAdmin.remoteUser;
  ok(ru.f.bar === null && ru.u.bar === null && !ru.f.secWarn && !ru.f.navWarn && !ru.u.secWarn && !ru.u.navWarn && ru.barF === ''
    && ru.f.nvw && ru.f.nvw.display === 'none' && ru.u.nvw && ru.u.nvw.display === 'none',
    'simulated ordinary remote user gets no warnbar / warn colors / nav symbols even with foldersBroken=true', ru);
  await EV('(async function(){ await spLoadConfig(); spRenderFolders(); spRenderUsers(); return true; })()');
  ms = await waitFor(async () => EV('SP.cfg && SP.cfg.me && SP.cfg.me.viaLocal === true'
    + ' && !!(SP.cfg.configBroken && SP.cfg.configBroken.users === false)'), 8000, 120);
  ok(ms >= 0, 'real local config restored after remote-view simulation', ms);
  const restoredView = JSON.parse(await EV('JSON.stringify({ f: __cw.warn("folders"), u: __cw.warn("users") })'));
  ok(restoredView.f.bar === null && restoredView.u.bar === null && !restoredView.f.secWarn && !restoredView.f.navWarn
    && !restoredView.u.secWarn && !restoredView.u.navWarn
    && restoredView.f.nvw && restoredView.f.nvw.display === 'none'
    && restoredView.u.nvw && restoredView.u.nvw.display === 'none',
    'after repairs both sections stay free of warnbars, warn colors and nav symbols', restoredView);

  /* ---------------- 8. 程序信息两行 ---------------- */
  console.log('\n== 8. status program info rows ==');
  ok(await click('#spNav button[data-sec="status"]') === true, 'open status section');
  ms = await waitFor(async () => EV('SP.sec === "status" && SP.status && !SP.status.busy && !!SP.status.data'
    + ' && !!SP.status.data.version && document.querySelectorAll("#spStatusBody .acc").length === 4'), 15000, 150);
  ok(ms >= 0, 'status section fetched /api/stats and rendered four panels', ms);
  const st = JSON.parse(await EV(`JSON.stringify((function(){
    var rows = [].slice.call(document.querySelectorAll("#spStatusBody .sp-linerow")).map(function(r){
      var lab = r.querySelector(".lab"); var val = r.querySelector(".grow");
      return { lab: lab ? lab.textContent.trim() : "", val: val ? val.innerText.trim() : "", text: r.innerText.trim(),
        no: !!r.querySelector(".no"), src: !!r.querySelector(".src"),
        path: r.querySelector(".sp-path") ? r.querySelector(".sp-path").textContent.trim() : "" };
    });
    return { rows: rows, text: document.getElementById("spStatus").innerText };
  })())`));
  const dataRow = st.rows.find((r) => r.lab === '数据目录');
  const appRow = st.rows.find((r) => r.lab === '程序目录');
  ok(!!dataRow && !!appRow, 'status rows include 数据目录 and 程序目录', st.rows.map((r) => r.lab).join(','));
  ok(dataRow && dataRow.path && normPath(dataRow.path) === normPath(dataDir) && normPath(dataRow.val) === normPath(dataDir),
    '数据目录 row shows the isolated temp data directory in monospace span.sp-path', dataRow);
  ok(appRow && appRow.val === '可写' && appRow.no === false && !/不可写/.test(appRow.text),
    '程序目录 row shows 可写 with no .no warning span when writable', appRow);
  ok(!/undefined|NaN/.test(st.text), 'status section text has no undefined / NaN', st.text.slice(0, 160));

  /* ---------------- 9. 关闭设置回主页与空态对照 ---------------- */
  console.log('\n== 9. home after repair and non-local empty-state simulation ==');
  ok(await click('#spBack') === true, 'close settings back to home');
  ms = await waitFor(async () => EV('location.pathname === "/" && document.readyState === "complete"'
    + ' && typeof state !== "undefined" && !!state.cfg && !!document.getElementById("main")'
    + ' && document.getElementById("main").innerText.indexOf("msgfix") >= 0'), 15000, 150);
  ok(ms >= 0, 'home after repair renders msgfix folder', ms);
  const home2 = JSON.parse(await EV(`JSON.stringify((function(){
    var main = document.getElementById("main");
    return {
      text: main ? main.innerText : "",
      names: ((state.cfg && state.cfg.folders) || []).map(function(f){ return f.name; }),
      cfgBroken: !!(state.cfg && state.cfg.configBroken && state.cfg.configBroken.folders === true),
      foldersBroken: !!(state.cfg && state.cfg.foldersBroken === true),
      hasCfgWarn: !!document.querySelector("#cfgWarn")
    };
  })())`));
  ok(home2.text.includes('msgfix') && home2.names.includes('msgfix'),
    'home shows the newly added msgfix folder after closing settings', home2.names);
  ok(!home2.text.includes('文件夹配置损坏, 列表已停用') && !home2.text.includes('去设置页修复'),
    'home damaged empty state disappeared after repair');
  ok(home2.cfgBroken === false && home2.foldersBroken === false && home2.hasCfgWarn === false,
    'home config flags are healthy and no #cfgWarn exists', { cb: home2.cfgBroken, fb: home2.foldersBroken });

  const sim = JSON.parse(await EV(`(function(){
    var out = {};
    var orig = JSON.stringify(state.cfg);
    var origItems = JSON.stringify(state.items || []);
    state.dir = ""; state.q = ""; state.filter = "all"; state.items = []; state.truncated = false;
    state.cfg = { folders: [], me: { viaLocal: false, admin: false }, foldersBroken: true };
    render();
    var m1 = document.getElementById("main");
    out.remoteText = m1 ? m1.innerText : "";
    out.remoteBtn = !!(m1 && m1.querySelector("[data-open-set]"));
    state.cfg = { folders: [], me: { viaLocal: false, admin: true }, foldersBroken: true };
    render();
    var m2 = document.getElementById("main");
    out.remoteAdminText = m2 ? m2.innerText : "";
    out.remoteAdminBtn = !!(m2 && m2.querySelector("[data-open-set]"));
    state.cfg = { folders: [], me: { viaLocal: true, admin: true }, foldersBroken: false, configBroken: { folders: false, users: false } };
    render();
    var m3 = document.getElementById("main");
    var hb = m3 ? m3.querySelector('button[data-open-set="folders"]') : null;
    out.healthyText = m3 ? m3.innerText : "";
    out.healthyBtn = hb ? hb.textContent.trim() : "";
    state.cfg = JSON.parse(orig);
    state.items = JSON.parse(origItems);
    render();
    out.restored = ((state.cfg && state.cfg.folders) || []).map(function(f){ return f.name; });
    return JSON.stringify(out);
  })()`));
  ok(sim.remoteText.includes('暂无可用文件夹')
    && sim.remoteText.includes('共享文件夹要在服务器那台电脑上管理, 这台设备上无法操作')
    && !sim.remoteText.includes('文件夹配置损坏, 列表已停用')
    && sim.remoteBtn === false,
    'non-local non-admin with foldersBroken sees 暂无可用文件夹 and no repair button', sim.remoteText.slice(0, 180));
  ok(sim.remoteAdminText.includes('暂无可用文件夹') && sim.remoteAdminBtn === false,
    'non-local admin with foldersBroken sees generic 暂无可用文件夹 without repair button', sim.remoteAdminText.slice(0, 180));
  ok(sim.healthyText.includes('尚未添加任何文件夹') && !sim.healthyText.includes('暂无可用文件夹')
    && sim.healthyBtn === '添加文件夹',
    'healthy empty folders still shows 尚未添加任何文件夹 with 添加文件夹 button', sim.healthyText.slice(0, 180));
  ok(sim.restored.includes('msgfix'), 'page state restored after empty-state simulation', sim.restored);

  /* ---------------- 10. JS 异常与日志 ---------------- */
  console.log('\n== 10. no JS exceptions / log errors ==');
  const winErrs = await EV('JSON.stringify(window.__errs || [])');
  ok(exceptions.length === 0, 'no Runtime.exceptionThrown during scenario', exceptions.slice(0, 5).join(' | '));
  ok(logErrors.length === 0, 'no Log error entries during scenario', logErrors.slice(0, 5).join(' | '));
  ok(winErrs === '[]', 'no window error / unhandledrejection in final home document', winErrs);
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
