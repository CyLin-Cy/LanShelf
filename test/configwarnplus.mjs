/* 配置告警补测 (T-20270101-01): T-20261231-02 验收附注 N1 / N2 / N4 的真实环境用例.

   覆盖:
   - N1: 真实远程管理员会话. 服务监听 0.0.0.0, 经本机局域网 IP (非回环来源)
     完成内容登录 (fb-sid) 与 SCRAM 管理登录 (x-admin-sid). 验证 /api/config?full=1
     与会话页面不含 warnings / configBroken / dataDir / appDirWritable, foldersBroken 为公开布尔;
     设置页 SP.admin=true 且 folders/users 无告警条, 无标题与导航告警色; 主页显示通用损坏空态.
   - N2: 真实只读程序目录实例. 复制程序到临时目录并用 NTFS 拒绝写 ACL 使其不可写;
     数据目录保持可写. 验证 appDirWritable=false, 文件夹配置保存到数据目录;
     设置页程序信息两行显示数据目录与 程序目录 不可写 (标黄并附 配置已放在数据目录).
   - N4: 真实 bfcache 后退. 损坏 folders.json -> 主页损坏空态 -> 设置页修复 ->
     history.back() 命中 bfcache (同文档 token 与 pageshow.persisted=true) ->
     主页自动重拉配置并显示新文件夹, 损坏空态消失.

   自起临时 server.js / 程序副本实例 + 临时数据目录 + headless Chrome; 端口动态分配.
   账号与口令在运行时随机生成, 不写入仓库; 不触碰真实 config/logs/账号/8787.
   用法: node test/configwarnplus.mjs
   可选环境变量: CHROME_PATH, CWPLUS_HEADLESS=0 (有界面 Chrome, 仅排查用)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/configwarnplus.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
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

if (!CHROME) { console.log('Chrome not found; set CHROME_PATH'); process.exit(1); }

const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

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

function pickLanIp() {
  let fallback = '';
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) {
      if (!a || a.family !== 'IPv4' || a.internal) continue;
      if (/^192\.168\./.test(a.address)) return a.address;
      if (!fallback) fallback = a.address;
    }
  }
  return fallback;
}

/* ---------------- HTTP / SCRAM ---------------- */
function httpReq(base, opt) {
  const u = new URL(base);
  const o = opt || {};
  const payload = o.json === undefined ? null : Buffer.from(JSON.stringify(o.json), 'utf8');
  const headers = Object.assign({}, o.headers || {});
  if (payload) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = payload.length;
  }
  return new Promise((resolve, reject) => {
    const r = http.request({
      hostname: u.hostname, port: u.port, path: o.path || '/', method: o.method || 'GET', headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

const sha256b = (b) => crypto.createHash('sha256').update(b).digest();
const hmac256 = (k, m) => crypto.createHmac('sha256', k).update(m).digest();
const xorBuf = (a, b) => { const o = Buffer.allocUnsafe(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i]; return o; };

/** 完整 SCRAM: challenge -> PBKDF2 -> proof -> login -> serverSig 校验. */
async function adminLogin(base, user, pass, extraHeaders) {
  const H = Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, extraHeaders || {});
  const ch = await httpReq(base, { method: 'POST', path: '/api/admin/challenge', json: { user }, headers: H });
  if (ch.status !== 200 || !ch.json || !ch.json.salt) return { status: ch.status, stage: 'challenge', json: ch.json };
  const snonce = ch.json.nonce;
  const saltB64 = ch.json.salt;
  const iterations = Number(ch.json.iterations);
  const cnonce = crypto.randomBytes(18).toString('base64url');
  const K = crypto.pbkdf2Sync(String(pass), Buffer.from(saltB64, 'base64'), iterations, 32, 'sha256');
  const clientKey = hmac256(K, 'Client Key');
  const storedKey = sha256b(clientKey);
  const serverKey = hmac256(K, 'Server Key');
  const A = [user, cnonce, snonce, saltB64, String(iterations), cnonce + snonce].join('|');
  const proof = xorBuf(clientKey, hmac256(storedKey, A));
  const lg = await httpReq(base, {
    method: 'POST', path: '/api/admin/login', headers: H,
    json: { user, cnonce, nonce: snonce, proof: proof.toString('base64') },
  });
  if (lg.status !== 200 || !lg.json || !lg.json.sid) return { status: lg.status, stage: 'login', json: lg.json };
  const expectSig = hmac256(serverKey, A).toString('base64');
  return { status: 200, sid: lg.json.sid, json: lg.json, serverSigOk: lg.json.serverSig === expectSig };
}

/* ---------------- server / Chrome helpers ---------------- */
function startLanShelf(opt) {
  const env = Object.assign({}, process.env, {
    PORT: String(opt.port), HOST: opt.host || '127.0.0.1',
    LANSHELF_DATA: opt.dataDir, LANSHELF_CACHE: opt.cacheDir, LANSHELF_LOG_DIR: opt.logDir,
    LOCALAPPDATA: opt.localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
  }, opt.extraEnv || {});
  const outFd = fs.openSync(path.join(opt.logDir, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(opt.logDir, 'server.err.log'), 'a');
  const proc = spawn(process.execPath, [path.join(opt.root, 'server.js')], {
    cwd: opt.cwd || opt.root, env, stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  return { proc, port: opt.port };
}

async function waitServerUp(base, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await httpReq(base, { path: '/api/config', headers: { 'Sec-Fetch-Site': 'same-origin' } });
      if (r.status > 0) return Date.now() - t0;
    } catch (_) { /* not up yet */ }
    if (Date.now() - t0 > (timeoutMs || 15000)) return -1;
    await sleep(200);
  }
}

async function launchChrome(tmpDir, extraArgs) {
  const profile = path.join(tmpDir, 'chrome-profile');
  fs.mkdirSync(profile, { recursive: true });
  const cdpPort = await freePort('127.0.0.1');
  const args = [];
  if (process.env.CWPLUS_HEADLESS !== '0') args.push('--headless=new');
  if (Array.isArray(extraArgs)) args.push(...extraArgs);
  args.push('--remote-debugging-port=' + cdpPort, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--hide-scrollbars', '--window-size=1280,900',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank');
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch('http://127.0.0.1:' + cdpPort + '/json/list')).json();
      target = list.find((t) => t.type === 'page') || null;
    } catch (_) { target = null; }
  }
  if (!target) { killTree(proc); throw new Error('Chrome debug page did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  let id = 0;
  const pend = new Map();
  const exceptions = [];
  const logErrors = [];
  const bfcacheNotUsed = [];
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
      if (e.level === 'error') logErrors.push((String(e.text || '')).slice(0, 200) + ' @ ' + String(e.url || '').slice(0, 140));
    }
    if (m.method === 'Page.backForwardCacheNotUsed') bfcacheNotUsed.push(m.params || {});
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
      '})();',
    ].join('\n'),
  });
  const close = async () => {
    try { ws.close(); } catch (_) {}
    killTree(proc);
    await sleep(350);
  };
  return { proc, cmd, EV, waitFor, click, close, exceptions, logErrors, bfcacheNotUsed };
}

function makeDirs(tmp, names) {
  const out = {};
  for (const n of names) { out[n] = path.join(tmp, n); fs.mkdirSync(out[n], { recursive: true }); }
  return out;
}

/* ---------------- N1 ---------------- */
async function scenarioN1() {
  console.log('\n== N1. real remote admin session over LAN IP ==');
  const f0 = fail;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cwplus-n1-'));
  const d = makeDirs(tmp, ['data', 'cache', 'log', 'localappdata']);
  const dataDir = d.data;
  fs.writeFileSync(path.join(dataDir, 'folders.json'), '{bad', 'utf8');
  const port = await freePort('0.0.0.0');
  const lanIp = pickLanIp();
  const localBase = 'http://127.0.0.1:' + port;
  const remoteOrigin = 'http://' + lanIp + ':' + port;
  const remoteBase = remoteOrigin + '/';
  let srv = null;
  let chrome = null;
  try {
    ok(Boolean(lanIp), 'LAN IPv4 found: ' + lanIp);
    if (!lanIp) return;
    srv = startLanShelf({
      root: ROOT, cwd: ROOT, dataDir, cacheDir: d.cache, logDir: d.log, localDir: d.localappdata,
      port, host: '0.0.0.0',
    });
    ok(await waitServerUp(localBase) >= 0, 'isolated N1 server online on 0.0.0.0:' + port);

    const localH = { 'Sec-Fetch-Site': 'same-origin', Origin: localBase };
    /* 账号名与口令都在运行时生成, 不把任何测试账号写死在仓库里. */
    const nameTag = crypto.randomBytes(4).toString('hex');
    const adminName = 'N1Admin_' + nameTag;
    const viewerName = 'N1Viewer_' + nameTag;
    const adminPass = crypto.randomBytes(12).toString('base64url');
    const viewerPass = crypto.randomBytes(12).toString('base64url');
    let r = await httpReq(localBase, { method: 'POST', path: '/api/users', json: { name: adminName, password: adminPass }, headers: localH });
    ok(r.status === 200, 'create N1 admin account via local API', r.status + ' ' + r.text.slice(0, 120));
    r = await httpReq(localBase, { method: 'POST', path: '/api/users', json: { action: 'role', name: adminName, role: 'admin' }, headers: localH });
    ok(r.status === 200 && Array.isArray((r.json || {}).users) && r.json.users.some((u) => u.name === adminName && u.role === 'admin'),
      'promote N1 account to admin role', r.status + ' ' + r.text.slice(0, 140));
    r = await httpReq(localBase, { method: 'POST', path: '/api/users', json: { name: viewerName, password: viewerPass }, headers: localH });
    ok(r.status === 200, 'create N1 viewer account via local API', r.status + ' ' + r.text.slice(0, 120));
    r = await httpReq(localBase, { method: 'POST', path: '/api/admin/config', json: { remoteEnabled: true }, headers: localH });
    ok(r.status === 200 && r.json && r.json.remoteEnabled === true, 'enable remote admin on isolated instance', r.status + ' ' + r.text.slice(0, 140));

    fs.writeFileSync(path.join(dataDir, 'folders.json'), '{bad', 'utf8');
    const t = new Date(Date.now() + 2000);
    fs.utimesSync(path.join(dataDir, 'folders.json'), t, t);
    r = await httpReq(localBase, { path: '/api/config?full=1', headers: localH });
    ok(r.status === 200 && r.json && r.json.foldersBroken === true
      && r.json.configBroken && r.json.configBroken.folders === true && r.json.configBroken.users === false,
      'local admin confirms folders.json is broken before remote login', { status: r.status, cb: r.json && r.json.configBroken });

    const remoteH = { 'Sec-Fetch-Site': 'same-origin', Origin: remoteOrigin, Referer: remoteBase };
    r = await httpReq(remoteBase, { method: 'POST', path: '/api/login', json: { name: adminName, password: adminPass }, headers: remoteH });
    const sc = r.headers['set-cookie'];
    const cookie = Array.isArray(sc) ? String(sc[0] || '').split(';')[0] : String(sc || '').split(';')[0];
    const adminCookieVal = cookie.replace(/^fb-sid=/, '');
    ok(r.status === 200 && r.json && r.json.ok === true && /^fb-sid=.+/.test(cookie),
      'remote content login over LAN IP returns fb-sid for admin', r.status + ' ' + r.text.slice(0, 120));
    ok(remoteBase.includes(lanIp) && lanIp !== '127.0.0.1',
      'remote requests use real LAN IP, not loopback', remoteOrigin);

    const lg = await adminLogin(remoteBase, adminName, adminPass, Object.assign({ Cookie: cookie }, remoteH));
    ok(lg.status === 200 && Boolean(lg.sid) && lg.serverSigOk === true,
      'remote SCRAM challenge/login over LAN IP succeeded with serverSig', lg.status + ' ' + String(lg.stage || 'ok'));
    if (lg.status !== 200 || !lg.sid) return;

    const adminH = Object.assign({}, remoteH, { Cookie: cookie, 'X-Admin-Sid': lg.sid });
    r = await httpReq(remoteBase, { path: '/api/config?full=1', headers: adminH });
    const cj = r.json || {};
    ok(r.status === 200, 'real remote admin /api/config?full=1 returns 200', r.status + ' ' + r.text.slice(0, 160));
    ok(cj.me && cj.me.viaLocal === false && cj.me.admin === true && cj.me.user === adminName,
      'response identity is remote admin (viaLocal=false, admin=true)', cj.me);
    ok(!hasOwn(cj, 'warnings') && !hasOwn(cj, 'configBroken') && !hasOwn(cj, 'dataDir') && !hasOwn(cj, 'appDirWritable'),
      'real remote admin response omits warnings/configBroken/dataDir/appDirWritable',
      Object.keys(cj).filter((k) => /warnings|configBroken|dataDir|appDirWritable/.test(k)).join(','));
    ok(typeof cj.foldersBroken === 'boolean' && cj.foldersBroken === true,
      'real remote admin response keeps public boolean foldersBroken=true', cj.foldersBroken);
    ok(Array.isArray(cj.folders) && cj.folders.length === 0,
      'real remote admin folders list is empty while folders.json is broken', cj.folders);

    r = await httpReq(remoteBase, { path: '/api/config?full=1', headers: Object.assign({}, remoteH, { Cookie: cookie }) });
    ok(r.status === 403, 'remote content user without admin sid gets 403 on /api/config?full=1', r.status);
    r = await httpReq(remoteBase, { path: '/api/config', headers: adminH });
    const pj = r.json || {};
    ok(r.status === 200 && pj.me && pj.me.admin === true && pj.me.viaLocal === false
      && !hasOwn(pj, 'configBroken') && !hasOwn(pj, 'dataDir') && !hasOwn(pj, 'appDirWritable')
      && !hasOwn(pj, 'warnings') && pj.foldersBroken === true,
      'remote admin non-full /api/config also omits private fields and keeps foldersBroken',
      { status: r.status, me: pj.me });

    r = await httpReq(remoteBase, { method: 'POST', path: '/api/login', json: { name: viewerName, password: viewerPass }, headers: remoteH });
    const sc2 = r.headers['set-cookie'];
    const cookie2 = Array.isArray(sc2) ? String(sc2[0] || '').split(';')[0] : String(sc2 || '').split(';')[0];
    r = await httpReq(remoteBase, { path: '/api/config', headers: Object.assign({}, remoteH, { Cookie: cookie2 }) });
    const vj = r.json || {};
    ok(r.status === 200 && vj.me && vj.me.viaLocal === false && vj.me.admin === false
      && !hasOwn(vj, 'configBroken') && !hasOwn(vj, 'dataDir') && !hasOwn(vj, 'appDirWritable')
      && !hasOwn(vj, 'warnings') && vj.foldersBroken === true,
      'real remote viewer gets public foldersBroken=true and no private fields', { status: r.status, me: vj.me });

    /* 浏览器: 真实 LAN 来源的远程管理员会话. 内容 cookie 与真实 sid 注入浏览器, 页面请求由服务端判定. */
    chrome = await launchChrome(tmp);
    const adminStore = JSON.stringify({
      sid: lg.sid, user: adminName, role: 'admin', expiresAt: lg.json.expiresAt, idleMinutes: lg.json.idleMinutes,
    });
    const initSrc = '(function(){try{if(location.origin===' + JSON.stringify(remoteOrigin)
      + '){sessionStorage.setItem("fb-admin",' + JSON.stringify(adminStore) + ');}}catch(_){}})();';
    await chrome.cmd('Page.addScriptToEvaluateOnNewDocument', { source: initSrc });
    const ck = await chrome.cmd('Network.setCookie', { name: 'fb-sid', value: adminCookieVal, url: remoteBase });
    ok(ck && !ck.error, 'Chrome fb-sid cookie set for LAN origin', ck && ck.error);
    await chrome.cmd('Page.navigate', { url: remoteBase });
    let ms = await chrome.waitFor(() => chrome.EV('document.readyState === "complete" && typeof state !== "undefined"'
      + ' && !!state.cfg && !!state.cfg.me && state.cfg.me.user === ' + JSON.stringify(adminName)), 15000, 150);
    ok(ms >= 0, 'home loads as logged-in remote admin over LAN IP', ms);
    await sleep(400);
    const home = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var main = document.getElementById('main');
      var cfg = state.cfg || {}; var me = cfg.me || {};
      return { me: me,
        hasWarnBar: !!document.querySelector('.warnbar'), hasCfgWarn: !!document.getElementById('cfgWarn'),
        foldersBroken: cfg.foldersBroken, hasConfigBroken: Object.prototype.hasOwnProperty.call(cfg, 'configBroken'),
        hasDataDir: Object.prototype.hasOwnProperty.call(cfg, 'dataDir'),
        hasAppDirWritable: Object.prototype.hasOwnProperty.call(cfg, 'appDirWritable'),
        hasWarnings: Object.prototype.hasOwnProperty.call(cfg, 'warnings'),
        mainText: main ? main.innerText : '', hasRepair: !!(main && main.querySelector('[data-open-set]')),
        folders: (cfg.folders || []).length
      };
    })())`));
    /* 主页文档的 boot fetch 不带 X-Admin-Sid; 管理会话在设置页 spLoadConfig 时才解析.
       主页只需确认内容会话来自真实远程账号, 管理身份由后面的设置页断言覆盖. */
    ok(home.me.admin === false && home.me.viaLocal === false && home.me.user === adminName,
      'home /api/config is content-session view of the real remote account', home.me);
    ok(home.foldersBroken === true && home.folders === 0,
      'remote admin home state has foldersBroken=true and empty folders', { fb: home.foldersBroken, n: home.folders });
    ok(!home.hasConfigBroken && !home.hasDataDir && !home.hasAppDirWritable && !home.hasWarnings,
      'remote admin home state.cfg omits configBroken/dataDir/appDirWritable/warnings',
      { cb: home.hasConfigBroken, dd: home.hasDataDir, aw: home.hasAppDirWritable, w: home.hasWarnings });
    ok(home.mainText.includes('暂无可用文件夹')
      && home.mainText.includes('共享文件夹要在服务器那台电脑上管理, 这台设备上无法操作')
      && !home.mainText.includes('文件夹配置损坏, 列表已停用') && home.hasRepair === false,
      'remote admin damaged home shows generic copy without repair button', home.mainText.slice(0, 180));
    ok(home.hasWarnBar === false && home.hasCfgWarn === false,
      'remote admin home has no warnbar and no #cfgWarn', { bar: home.hasWarnBar, old: home.hasCfgWarn });

    await chrome.cmd('Page.navigate', { url: remoteOrigin + '/settings' });
    ms = await chrome.waitFor(() => chrome.EV('document.readyState === "complete" && typeof SP !== "undefined"'
      + ' && !!SP.cfg && SP.admin === true && !!SP.cfg.me && SP.cfg.me.user === ' + JSON.stringify(adminName)), 15000, 150);
    ok(ms >= 0, 'settings page loads with real remote admin SP.admin=true', ms);
    if (!(await chrome.EV('SP.sec === "folders"'))) await chrome.click('#spNav button[data-sec="folders"]');
    ms = await chrome.waitFor(() => chrome.EV('SP.sec === "folders" && !document.getElementById("spFolders").hidden && !!SP.cfg'), 8000, 120);
    await sleep(250);
    const sf = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      function hit(sec){
        var s = document.getElementById(sec === 'folders' ? 'spFolders' : 'spUsers');
        var b = document.getElementById(sec === 'folders' ? 'spFoldersBody' : 'spUsersBody');
        var nav = document.querySelector('#spNav button[data-sec="' + sec + '"]');
        var v = nav ? nav.querySelector('.nvw') : null;
        var sr = nav ? nav.querySelector('.nvw-sr') : null;
        return { bar: !!(b && b.querySelector('.warnbar')), secWarn: !!(s && s.classList.contains('sec-warn')),
          navWarn: !!(nav && nav.classList.contains('nav-warn')),
          nvwDisplay: v ? getComputedStyle(v).display : '', srDisplay: sr ? getComputedStyle(sr).display : '' };
      }
      var cfg = SP.cfg || {};
      return { f: hit('folders'), u: hit('users'), admin: SP.admin, sid: !!(SP.auth && SP.auth.sid), me: cfg.me,
        hasConfigBroken: Object.prototype.hasOwnProperty.call(cfg, 'configBroken'),
        hasDataDir: Object.prototype.hasOwnProperty.call(cfg, 'dataDir'),
        hasAppDirWritable: Object.prototype.hasOwnProperty.call(cfg, 'appDirWritable'),
        hasWarnings: Object.prototype.hasOwnProperty.call(cfg, 'warnings'), foldersBroken: cfg.foldersBroken };
    })())`));
    ok(ms >= 0 && sf.admin === true && sf.sid === true && sf.me && sf.me.admin === true
      && sf.me.viaLocal === false && sf.me.user === adminName,
      'settings SP.admin=true with real sid for remote admin', { admin: sf.admin, sid: sf.sid, me: sf.me });
    ok(!sf.hasConfigBroken && !sf.hasDataDir && !sf.hasAppDirWritable && !sf.hasWarnings,
      'settings SP.cfg from real remote admin omits private fields',
      { cb: sf.hasConfigBroken, dd: sf.hasDataDir, aw: sf.hasAppDirWritable, w: sf.hasWarnings });
    ok(sf.foldersBroken === true, 'settings SP.cfg keeps public foldersBroken=true', sf.foldersBroken);
    ok(sf.f.bar === false && sf.f.secWarn === false && sf.f.navWarn === false
      && sf.f.nvwDisplay === 'none' && sf.f.srDisplay === 'none',
      'remote admin folders section has no warnbar, no sec-warn, no nav-warn and no nav warning symbol', sf.f);

    await chrome.click('#spNav button[data-sec="users"]');
    ms = await chrome.waitFor(() => chrome.EV('SP.sec === "users" && !document.getElementById("spUsers").hidden'), 8000, 120);
    await sleep(250);
    const su = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var b = document.getElementById('spUsersBody'); var s = document.getElementById('spUsers');
      var nav = document.querySelector('#spNav button[data-sec="users"]');
      var v = nav ? nav.querySelector('.nvw') : null;
      var sr = nav ? nav.querySelector('.nvw-sr') : null;
      return { bar: !!(b && b.querySelector('.warnbar')), secWarn: !!(s && s.classList.contains('sec-warn')),
        navWarn: !!(nav && nav.classList.contains('nav-warn')),
        nvwDisplay: v ? getComputedStyle(v).display : '', srDisplay: sr ? getComputedStyle(sr).display : '' };
    })())`));
    ok(ms >= 0 && su.bar === false && su.secWarn === false && su.navWarn === false
      && su.nvwDisplay === 'none' && su.srDisplay === 'none',
      'remote admin users section rendered without warnbar, warn colors or nav warning symbol', su);

    ok(chrome.exceptions.length === 0, 'N1 no Runtime.exceptionThrown', chrome.exceptions.slice(0, 3).join(' | '));
    const winErrs = await chrome.EV('JSON.stringify(window.__errs || [])');
    ok(winErrs === '[]', 'N1 no window error / unhandledrejection', winErrs);
    if (chrome.logErrors.length) console.log('  INFO  N1 logErrors: ' + JSON.stringify(chrome.logErrors.slice(0, 5)));
  } catch (e) {
    fail++;
    console.log('  XX  N1 exception: ' + String(e && e.stack ? e.stack : e).slice(0, 700));
  } finally {
    if (chrome) await chrome.close();
    if (srv) killTree(srv.proc);
    await sleep(500);
    if (fail === f0) {
      let removed = false;
      try {
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        removed = !fs.existsSync(tmp);
      } catch (_) {}
      ok(removed, 'N1 temp directory removed');
    } else console.log('  N1 temp kept: ' + tmp);
  }
}

/* ---------------- N2 ---------------- */
async function scenarioN2() {
  console.log('\n== N2. real read-only program directory instance ==');
  const f0 = fail;
  if (process.platform !== 'win32') {
    console.log('  SKIP  N2 needs Windows NTFS ACL (current platform: ' + process.platform + ')');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cwplus-n2-'));
  const d = makeDirs(tmp, ['data', 'cache', 'log', 'localappdata', 'files']);
  const appCopy = path.join(tmp, 'app');
  const mediaDir = path.join(d.files, 'rofix');
  fs.mkdirSync(appCopy, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, 'hello.txt'), 'read-only app fixture\n', 'utf8');
  for (const rel of ['server.js', 'package.json', 'src', 'public', 'tools']) {
    fs.cpSync(path.join(ROOT, rel), path.join(appCopy, rel), { recursive: true });
  }
  const aclUser = (process.env.USERDOMAIN ? process.env.USERDOMAIN + '\\' : '') + process.env.USERNAME;
  let aclApplied = false;
  let srv = null;
  let chrome = null;
  try {
    ok(fs.existsSync(path.join(appCopy, 'server.js')) && fs.existsSync(path.join(appCopy, 'src', 'routes', 'config.js'))
      && fs.existsSync(path.join(appCopy, 'public', 'index.html')) && fs.existsSync(path.join(appCopy, 'tools', 'thumb.ps1')),
      'temp app copy has server.js, src, public, tools, package.json');

    /* 不能拒绝 (W): 在 Windows 上它会把读取也拦住, Node 连 package.json 都打不开.
       只拒绝写数据 (WD) 与新增文件/子目录 (AD); 读, 列目录与执行保持允许. */
    const ar = spawnSync('icacls', [appCopy, '/deny', aclUser + ':(OI)(CI)(WD,AD)'], { encoding: 'utf8', windowsHide: true });
    aclApplied = ar.status === 0;
    ok(ar.status === 0, 'icacls deny WD,AD on temp app copy for ' + aclUser,
      (ar.stderr || ar.stdout || '').slice(0, 200));
    let denied = false;
    let denyCode = '';
    try {
      fs.writeFileSync(path.join(appCopy, 'probe-write.txt'), 'x');
      try { fs.unlinkSync(path.join(appCopy, 'probe-write.txt')); } catch (_) {}
    } catch (e) { denied = true; denyCode = e.code || 'ERR'; }
    ok(denied, 'Node cannot write into the temp app copy after ACL deny', denyCode);

    const port = await freePort('127.0.0.1');
    const base = 'http://127.0.0.1:' + port + '/';
    srv = startLanShelf({
      root: appCopy, cwd: appCopy, dataDir: d.data, cacheDir: d.cache, logDir: d.log, localDir: d.localappdata,
      port, host: '127.0.0.1',
    });
    ok(await waitServerUp(base, 15000) >= 0, 'read-only app instance started from temp program copy');
    const H = { 'Sec-Fetch-Site': 'same-origin', Origin: base.replace(/\/$/, ''), Referer: base };
    let r = await httpReq(base, { path: '/api/config?full=1', headers: H });
    const j = r.json || {};
    ok(r.status === 200 && j.me && j.me.viaLocal === true,
      'local admin /api/config?full=1 works on read-only app instance', r.status + ' ' + r.text.slice(0, 140));
    ok(j.appDirWritable === false, 'server reports appDirWritable=false for read-only program directory', j.appDirWritable);
    ok(typeof j.dataDir === 'string' && normPath(j.dataDir) === normPath(d.data),
      'dataDir points to writable isolated temp data directory', j.dataDir);
    ok(j.configBroken && j.configBroken.folders === false && j.configBroken.users === false && j.foldersBroken === false,
      'healthy config flags on read-only app instance', { cb: j.configBroken, fb: j.foldersBroken });

    r = await httpReq(base, { method: 'POST', path: '/api/roots', json: { folders: [{ name: 'rofix', path: mediaDir }] }, headers: H });
    ok(r.status === 200, 'POST /api/roots saves a folder on read-only app instance', r.status + ' ' + r.text.slice(0, 160));
    ok(fs.existsSync(path.join(d.data, 'folders.json')), 'folders.json persisted in writable data directory');
    let diskFolders = null;
    try { diskFolders = JSON.parse(fs.readFileSync(path.join(d.data, 'folders.json'), 'utf8')); } catch (_) {}
    ok(diskFolders && Array.isArray(diskFolders.folders) && diskFolders.folders.some((f) => f && f.name === 'rofix'),
      'folders.json on disk contains rofix', diskFolders);
    ok(!fs.existsSync(path.join(appCopy, 'config')),
      'read-only app directory has no config directory created', path.join(appCopy, 'config'));

    chrome = await launchChrome(tmp);
    await chrome.cmd('Page.navigate', { url: base });
    let ms = await chrome.waitFor(() => chrome.EV('document.readyState === "complete" && typeof state !== "undefined"'
      + ' && !!state.cfg && Array.isArray(state.cfg.folders) && state.cfg.folders.some(function(f){return f.name === "rofix";})'),
      15000, 150);
    ok(ms >= 0, 'home loaded on read-only instance with rofix folder', ms);
    await sleep(300);
    const home = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var cfg = state.cfg || {}; var main = document.getElementById('main');
      return { appDirWritable: cfg.appDirWritable, dataDir: cfg.dataDir,
        hasCfgWarn: !!document.getElementById('cfgWarn'), hasWarnBar: !!document.querySelector('.warnbar'),
        foldersBroken: cfg.foldersBroken, mainText: main ? main.innerText.slice(0, 240) : '' };
    })())`));
    ok(home.appDirWritable === false && normPath(home.dataDir) === normPath(d.data),
      'home state.cfg carries appDirWritable=false and the writable dataDir', { aw: home.appDirWritable, dd: home.dataDir });
    ok(home.hasCfgWarn === false && home.hasWarnBar === false && home.mainText.includes('rofix') && home.foldersBroken === false,
      'home on read-only instance shows rofix with no banner / warnbar', home.mainText.slice(0, 160));

    await chrome.cmd('Page.navigate', { url: base + 'settings' });
    ms = await chrome.waitFor(() => chrome.EV('document.readyState === "complete" && typeof SP !== "undefined"'
      + ' && !!SP.cfg && SP.admin === true && !!SP.cfg.me && SP.cfg.me.viaLocal === true'), 15000, 150);
    ok(ms >= 0, 'settings loaded as local admin on read-only instance', ms);
    await chrome.click('#spNav button[data-sec="status"]');
    ms = await chrome.waitFor(() => chrome.EV('SP.sec === "status" && SP.status && !SP.status.busy && !!SP.status.data'
      + ' && document.querySelectorAll("#spStatusBody .acc").length === 4'), 15000, 150);
    ok(ms >= 0, 'status section fetched /api/stats and rendered four panels', ms);
    const st = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var rows = [].slice.call(document.querySelectorAll("#spStatusBody .sp-linerow")).map(function(r){
        var lab = r.querySelector(".lab"); var val = r.querySelector(".grow"); var no = r.querySelector(".no");
        return { lab: lab ? lab.textContent.trim() : "", val: val ? val.innerText.trim() : "",
          text: r.innerText.trim(), no: !!no, src: !!r.querySelector(".src"),
          path: r.querySelector(".sp-path") ? r.querySelector(".sp-path").textContent.trim() : "",
          noColor: no ? getComputedStyle(no).color : "" };
      });
      var probe = document.createElement('div');
      probe.className = 'sp-cur';
      probe.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
      probe.innerHTML = '<span class="no">x</span><span class="norm">x</span>';
      document.body.appendChild(probe);
      var warnColor = getComputedStyle(probe.querySelector('.no')).color;
      var plainColor = getComputedStyle(probe.querySelector('.norm')).color;
      probe.parentNode.removeChild(probe);
      return { rows: rows, text: document.getElementById("spStatus").innerText,
        secWarn: document.getElementById("spStatus").classList.contains("sec-warn"),
        navWarn: document.querySelector('#spNav button[data-sec="status"]').classList.contains("nav-warn"),
        bars: document.querySelectorAll("#spStatusBody .warnbar").length,
        warnColor: warnColor, plainColor: plainColor };
    })())`));
    const dataRow = st.rows.find((r) => r.lab === '数据目录');
    const appRow = st.rows.find((r) => r.lab === '程序目录');
    ok(!!dataRow && !!appRow, 'status rows include 数据目录 and 程序目录', st.rows.map((r) => r.lab).join(','));
    ok(dataRow && dataRow.path && normPath(dataRow.path) === normPath(d.data) && normPath(dataRow.val) === normPath(d.data),
      '数据目录 row shows the writable isolated temp data directory in .sp-path', dataRow);
    ok(appRow && appRow.no === true && appRow.src === true && appRow.val.includes('不可写') && appRow.val.includes('配置已放在数据目录'),
      '程序目录 row shows 不可写 + 配置已放在数据目录 with .no and .src', appRow);
    ok(appRow && appRow.noColor !== '' && appRow.noColor === st.warnColor && st.warnColor !== st.plainColor,
      '程序目录 不可写 .no color equals current var(--warn) resolved color and differs from plain text',
      { no: appRow && appRow.noColor, warn: st.warnColor, plain: st.plainColor });
    ok(st.secWarn === false && st.navWarn === false && st.bars === 0,
      'status section has no warnbar and no section/nav warn color', { sec: st.secWarn, nav: st.navWarn, bars: st.bars });
    ok(!/undefined|NaN/.test(st.text), 'status section text has no undefined / NaN', st.text.slice(0, 160));

    await chrome.click('#spNav button[data-sec="folders"]');
    ms = await chrome.waitFor(() => chrome.EV('SP.sec === "folders" && !!document.querySelector("#spFoldersBody .sp-crumbrow")'), 8000, 120);
    await sleep(200);
    const fo = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var s = document.getElementById('spFolders'); var b = document.getElementById('spFoldersBody');
      var nav = document.querySelector('#spNav button[data-sec="folders"]');
      return { bar: !!(b && b.querySelector('.warnbar')), secWarn: s.classList.contains('sec-warn'),
        navWarn: nav.classList.contains('nav-warn'), text: b ? b.innerText.slice(0, 180) : '',
        nvwAll: [].slice.call(document.querySelectorAll('#spNav .nvw')).map(function(v){ return getComputedStyle(v).display; }),
        srAll: [].slice.call(document.querySelectorAll('#spNav .nvw-sr')).map(function(v){ return getComputedStyle(v).display; }) };
    })())`));
    ok(ms >= 0 && fo.bar === false && fo.secWarn === false && fo.navWarn === false && fo.text.includes('rofix')
      && Array.isArray(fo.nvwAll) && fo.nvwAll.length === 2 && fo.nvwAll.every(function(d){ return d === 'none'; })
      && Array.isArray(fo.srAll) && fo.srAll.length === 2 && fo.srAll.every(function(d){ return d === 'none'; }),
      'folders section on read-only healthy instance: no warnbar / warn colors / nav symbols and lists rofix', fo);

    await chrome.click('#spBack');
    ms = await chrome.waitFor(() => chrome.EV('location.pathname === "/" && document.readyState === "complete"'
      + ' && typeof state !== "undefined" && !!state.cfg && document.getElementById("main").innerText.indexOf("rofix") >= 0'),
      15000, 150);
    ok(ms >= 0, 'back to home on read-only instance still shows rofix', ms);
    ok(chrome.exceptions.length === 0, 'N2 no Runtime.exceptionThrown', chrome.exceptions.slice(0, 3).join(' | '));
    const winErrs = await chrome.EV('JSON.stringify(window.__errs || [])');
    ok(winErrs === '[]', 'N2 no window error / unhandledrejection', winErrs);
    if (chrome.logErrors.length) console.log('  INFO  N2 logErrors: ' + JSON.stringify(chrome.logErrors.slice(0, 5)));
  } catch (e) {
    fail++;
    console.log('  XX  N2 exception: ' + String(e && e.stack ? e.stack : e).slice(0, 700));
  } finally {
    if (chrome) await chrome.close();
    if (srv) killTree(srv.proc);
    await sleep(400);
    if (aclApplied) {
      const rr = spawnSync('icacls', [appCopy, '/remove:d', aclUser], { encoding: 'utf8', windowsHide: true });
      if (rr.status !== 0) {
        const rr2 = spawnSync('icacls', [appCopy, '/reset', '/T', '/Q'], { encoding: 'utf8', windowsHide: true });
        console.log('  N2 ACL remove:d failed (' + rr.status + '), reset status=' + rr2.status);
      }
      ok(rr.status === 0, 'ACL deny removed from temp app copy', (rr.stderr || '').slice(0, 160));
    }
    if (fail === f0) {
      let removed = false;
      try {
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        removed = !fs.existsSync(tmp);
      } catch (_) {}
      ok(removed, 'N2 temp directory removed');
    } else console.log('  N2 temp kept: ' + tmp);
  }
}

/* ---------------- N4 ---------------- */
async function scenarioN4() {
  console.log('\n== N4. real bfcache back after repair ==');
  const f0 = fail;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cwplus-n4-'));
  const d = makeDirs(tmp, ['data', 'cache', 'log', 'localappdata', 'files']);
  fs.writeFileSync(path.join(d.data, 'folders.json'), '{bad', 'utf8');
  const t = new Date(Date.now() + 2000);
  fs.utimesSync(path.join(d.data, 'folders.json'), t, t);
  const mediaDir = path.join(d.files, 'bfcachefix');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, 'hello.txt'), 'bfcache fixture\n', 'utf8');
  const port = await freePort('127.0.0.1');
  const base = 'http://127.0.0.1:' + port + '/';
  const token = 'n4-' + crypto.randomBytes(6).toString('hex');
  let srv = null;
  let chrome = null;
  try {
    srv = startLanShelf({
      root: ROOT, cwd: ROOT, dataDir: d.data, cacheDir: d.cache, logDir: d.log, localDir: d.localappdata,
      port, host: '127.0.0.1',
    });
    ok(await waitServerUp(base) >= 0, 'isolated N4 server online on 127.0.0.1:' + port);
    chrome = await launchChrome(tmp);
    await chrome.cmd('Page.navigate', { url: base });
    let ms = await chrome.waitFor(() => chrome.EV('document.readyState === "complete" && typeof state !== "undefined"'
      + ' && !!state.cfg && !!document.getElementById("main")'
      + ' && document.getElementById("main").innerText.indexOf("文件夹配置损坏, 列表已停用") >= 0'), 15000, 150);
    ok(ms >= 0, 'home starts from damaged folders empty state', ms);

    const inst = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      window.__n4 = { token: ${JSON.stringify(token)}, persistedEvents: [] };
      window.addEventListener('pageshow', function(e){ window.__n4.persistedEvents.push(!!e.persisted); });
      var cfg = state.cfg || {};
      return { token: window.__n4.token, folderCount: (cfg.folders || []).length,
        foldersBroken: cfg.foldersBroken, configBroken: !!(cfg.configBroken && cfg.configBroken.folders) };
    })())`));
    ok(inst.token === token && inst.folderCount === 0 && inst.foldersBroken === true && inst.configBroken === true,
      'damaged home state has zero folders and both broken flags true', inst);

    ok(await chrome.click('#main button[data-open-set="folders"]') === true, 'click 去设置页修复');
    ms = await chrome.waitFor(() => chrome.EV('location.pathname === "/settings" && document.readyState === "complete"'
      + ' && typeof SP !== "undefined" && !!SP.cfg && SP.sec === "folders"'
      + ' && !document.getElementById("spFolders").hidden && !!document.querySelector("#spFoldersBody .sp-crumbrow")'), 15000, 150);
    ok(ms >= 0, 'settings page opened on folders section', ms);

    const fixed = await chrome.EV('(async function(){ return await spSaveFolders([{ name: "bfcachefix", path: '
      + JSON.stringify(mediaDir) + ' }], null); })()');
    ok(fixed === true, 'spSaveFolders repairs folders.json from the settings document', fixed);
    ms = await chrome.waitFor(() => chrome.EV('!!SP.cfg && !!(SP.cfg.configBroken && SP.cfg.configBroken.folders === false)'
      + ' && document.getElementById("spFoldersBody").innerText.indexOf("bfcachefix") >= 0'), 12000, 150);
    ok(ms >= 0, 'settings shows the folder repair succeeded before navigating back', ms);
    const n4Nav = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var f = document.querySelector('#spNav button[data-sec="folders"]');
      var v = f ? f.querySelector('.nvw') : null;
      return { warn: !!(f && f.classList.contains('nav-warn')), display: v ? getComputedStyle(v).display : '' };
    })())`));
    ok(n4Nav.warn === false && n4Nav.display === 'none',
      'after bfcache repair in settings: folders nav warning symbol hidden', n4Nav);

    /* 设置页有既有的两次返回守卫 (见 test/guardback.mjs A): 第一击留在 /settings,
       第二击才跨文档回主页. 这里按真实用户路径连按两次. */
    await chrome.EV('history.back(); true');
    await sleep(700);
    const afterFirstBack = await chrome.EV('location.pathname');
    ok(afterFirstBack === '/settings', 'first browser back stays on settings due to existing back guard', afterFirstBack);
    await chrome.EV('history.back(); true');
    ms = await chrome.waitFor(() => chrome.EV('location.pathname === "/" && document.readyState === "complete"'), 10000, 120);
    ok(ms >= 0, 'second browser back returns to the home document', ms);
    await sleep(350);
    let back = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var n = window.__n4 || null; var main = document.getElementById('main');
      var cfg = (typeof state !== 'undefined' && state.cfg) ? state.cfg : {};
      return { sameDoc: !!(n && n.token === ${JSON.stringify(token)}), persistedEvents: n ? n.persistedEvents : null,
        path: location.pathname, folders: (cfg.folders || []).map(function(f){ return f.name; }),
        foldersBroken: cfg.foldersBroken, configBroken: !!(cfg.configBroken && cfg.configBroken.folders),
        mainText: main ? main.innerText.slice(0, 260) : '' };
    })())`));
    ok(back.path === '/' && back.sameDoc === true,
      'back navigation restored the same home document instance (bfcache)', { path: back.path, sameDoc: back.sameDoc });
    ok(Array.isArray(back.persistedEvents) && back.persistedEvents.indexOf(true) >= 0,
      'pageshow fired with persisted=true on the restored home document', back.persistedEvents);

    ms = await chrome.waitFor(() => chrome.EV('typeof state !== "undefined" && !!state.cfg'
      + ' && (state.cfg.folders || []).some(function(f){ return f.name === "bfcachefix"; })'
      + ' && document.getElementById("main").innerText.indexOf("bfcachefix") >= 0'
      + ' && document.getElementById("main").innerText.indexOf("文件夹配置损坏, 列表已停用") < 0'), 12000, 150);
    ok(ms >= 0, 'pageshow.persisted refreshed config and home shows bfcachefix without damaged state', ms);
    await sleep(250);
    back = JSON.parse(await chrome.EV(`JSON.stringify((function(){
      var n = window.__n4 || null; var main = document.getElementById('main'); var cfg = state.cfg || {};
      return { sameDoc: !!(n && n.token === ${JSON.stringify(token)}), persistedEvents: n ? n.persistedEvents : null,
        folders: (cfg.folders || []).map(function(f){ return f.name; }), foldersBroken: cfg.foldersBroken,
        configBroken: !!(cfg.configBroken && cfg.configBroken.folders),
        hasRepair: !!(main && main.querySelector('[data-open-set]')), hasCfgWarn: !!document.getElementById('cfgWarn'),
        mainText: main ? main.innerText.slice(0, 260) : '' };
    })())`));
    ok(back.sameDoc === true && back.persistedEvents.indexOf(true) >= 0,
      'after refresh still the bfcache-restored document with persisted=true', { sameDoc: back.sameDoc, ev: back.persistedEvents });
    ok(back.folders.indexOf('bfcachefix') >= 0 && back.foldersBroken === false && back.configBroken === false,
      'home state.cfg refreshed: bfcachefix present, broken flags false', back);
    ok(back.mainText.includes('bfcachefix') && !back.mainText.includes('文件夹配置损坏, 列表已停用')
      && !back.mainText.includes('去设置页修复') && back.hasRepair === false && back.hasCfgWarn === false,
      'home UI shows folder name and damaged empty state is gone', back.mainText.slice(0, 180));
    ok(chrome.bfcacheNotUsed.length === 0, 'Chrome reported no backForwardCacheNotUsed during scenario',
      chrome.bfcacheNotUsed.slice(0, 2));
    ok(chrome.exceptions.length === 0, 'N4 no Runtime.exceptionThrown', chrome.exceptions.slice(0, 3).join(' | '));
    const winErrs = await chrome.EV('JSON.stringify(typeof window.__errs !== "undefined" ? window.__errs : [])');
    ok(winErrs === '[]', 'N4 no window error / unhandledrejection', winErrs);
    if (chrome.logErrors.length) console.log('  INFO  N4 logErrors: ' + JSON.stringify(chrome.logErrors.slice(0, 5)));
  } catch (e) {
    fail++;
    console.log('  XX  N4 exception: ' + String(e && e.stack ? e.stack : e).slice(0, 700));
  } finally {
    if (chrome) await chrome.close();
    if (srv) killTree(srv.proc);
    await sleep(400);
    if (fail === f0) {
      let removed = false;
      try {
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        removed = !fs.existsSync(tmp);
      } catch (_) {}
      ok(removed, 'N4 temp directory removed');
    } else console.log('  N4 temp kept: ' + tmp);
  }
}

await scenarioN1();
await scenarioN2();
await scenarioN4();

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
