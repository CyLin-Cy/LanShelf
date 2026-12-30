/* Q-07 行为回归 (T-20261218-10).
   目标: 真实 headless Chrome + 临时隔离服务实例, 覆盖已实施的 Q-07 行为:
     1. /settings 独立文档不被主页 keydown 拦截, F5 走浏览器原生刷新, t / / 不触发主页动作,
        刷新后页面仍可用; 主页 F5 软刷新仍保留.
     2. 未提交 dirty 输入在切换分区与远端域广播重画后保留, 不再由 30 秒定时器自动清标.
     3. 保存单个分区成功只清除该域 dirty, 其他分区未提交草稿与 data-sync-dirty 保留.
     4. 远程管理员登录后, spLogout / 401 / 被踢路径清理 SP.auth / SP.admin / SP.adm /
        SP.sess / SP.admTarget / SP.admUnit 与 SP.cfg.admin 身份权限并恢复登录条.
     5. #srAnnounce 位于 SP:SETDOM 内, 设置页 DOM 含该 live region 且 announce() 可写入.
     6. F-02: 视频缓存上限 spCapRatio/spCapCeil/spCapFixed 编辑后 dirty 域为 cap,
        action='cap' 保存成功后 data-sync-dirty 与 dirtyAt 清除, SSE 失效与切回 cache
        分区均可重画且草稿保护解除.
   临时数据目录与临时 Chrome profile 均在系统临时目录, 测试账号与口令运行时随机生成,
   不写入仓库, 不接触真实 8787 实例与真实配置/日志.
   用法: node test/q07behavior.mjs
   可选环境变量: Q07_PORT / Q07_CDP / Q07_LAN_IP / CHROME_PATH
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q07behavior.mjs)');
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

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 420) : '')); }
};

const LAN_SCORE = (ip) => {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  if (/^169\.254\./.test(ip)) return 9;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return 8;
  return 5;
};
const forcedLanIp = process.env.Q07_LAN_IP || '';
const lanIp = (() => {
  if (forcedLanIp) return forcedLanIp;
  const cands = [];
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) cands.push(a.address);
  }
  cands.sort((x, y) => LAN_SCORE(x) - LAN_SCORE(y));
  return cands[0] || '';
})();

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
if (!forcedLanIp && (!lanIp || LAN_SCORE(lanIp) >= 8)) {
  console.log('SKIP: 没有可用的局域网 IPv4 (取到 ' + (lanIp || 'none') + '), 造不出远程管理员视角');
  process.exit(0);
}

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

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q07beh-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }], overrides: {},
}, null, 2), 'utf8');
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({
  dir: '', prevDir: '', ffmpeg: '', sharpPath: '', auto: false,
  keepUnit: 'day', keepValue: 3650,
  scope: { thumb: true, cover: true, sub: true, play: true },
  videoSecond: 3, imageEngine: 'auto', thumbFormat: 'webp', browseSource: 'auto',
  maxSourceMB: 1, transcoder: 'auto',
  lastClean: 0, lastCleanRemoved: 0, lastCleanFreed: 0, lastCleanKept: 0,
}, null, 2), 'utf8');

const admUser = 'q07adm' + crypto.randomBytes(4).toString('hex');
const admPass = crypto.randomBytes(9).toString('base64url');
const admUser2 = 'q07tgt' + crypto.randomBytes(4).toString('hex');
const admPass2 = crypto.randomBytes(9).toString('base64url');
const basic = (u, p) => 'Basic ' + Buffer.from(u + ':' + p).toString('base64');

let PORT = 0, CDP_PORT = 0, BASE = '', LAN_BASE = '';
let server = null, chrome = null, ws = null;
let cmd = null, EV = null;
let events = [];
let passCountBeforeCleanup = 0;

async function localReq(p, body, method) {
  const m = method || (body === undefined ? 'GET' : 'POST');
  const r = await fetch(BASE + p, {
    method: m,
    headers: {
      'Content-Type': 'application/json',
      Referer: BASE,
      'Sec-Fetch-Site': 'same-origin',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await r.json(); } catch (_) { /* ignore */ }
  return { status: r.status, json };
}

async function remoteReq(p, opt) {
  const o = opt || {};
  const headers = Object.assign({
    Authorization: basic(admUser, admPass),
    Referer: LAN_BASE,
    'Sec-Fetch-Site': 'same-origin',
  }, o.headers || {});
  const r = await fetch(LAN_BASE + p, {
    method: o.method || 'GET',
    headers,
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
  let json = null;
  try { json = await r.json(); } catch (_) { /* ignore */ }
  return { status: r.status, json };
}

function hmac256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/* 第二条真实管理员会话: 与页面同协议走 challenge -> PBKDF2 -> proof -> login,
   只用于让管理员页出现 [全部下线] 批量按钮 (在线会话数 >= 2). */
async function scramLogin(user, pass) {
  const headers = {
    Authorization: basic(user, pass),
    'Content-Type': 'application/json',
    Referer: LAN_BASE,
    'Sec-Fetch-Site': 'same-origin',
  };
  const chRes = await fetch(LAN_BASE + 'api/admin/challenge', {
    method: 'POST', headers, body: JSON.stringify({ user }),
  });
  let ch = null;
  try { ch = await chRes.json(); } catch (_) { /* ignore */ }
  if (!chRes.ok || !ch || !ch.salt || !ch.nonce) throw new Error('SCRAM challenge failed: ' + chRes.status + ' ' + JSON.stringify(ch));
  const iterations = Number(ch.iterations);
  if (!(iterations >= 10000)) throw new Error('SCRAM iterations too low: ' + iterations);
  const K = crypto.pbkdf2Sync(Buffer.from(pass, 'utf8'), Buffer.from(ch.salt, 'base64'), iterations, 32, 'sha256');
  const clientKey = hmac256(K, Buffer.from('Client Key', 'utf8'));
  const storedKey = crypto.createHash('sha256').update(clientKey).digest();
  const serverKey = hmac256(K, Buffer.from('Server Key', 'utf8'));
  const cnonce = crypto.randomBytes(18).toString('base64url');
  const combined = cnonce + ch.nonce;
  const A = [user, cnonce, ch.nonce, ch.salt, String(ch.iterations), combined].join('|');
  const clientSig = hmac256(storedKey, Buffer.from(A, 'utf8'));
  const proof = Buffer.alloc(clientKey.length);
  for (let i = 0; i < proof.length; i++) proof[i] = clientKey[i] ^ clientSig[i];
  const lgRes = await fetch(LAN_BASE + 'api/admin/login', {
    method: 'POST', headers,
    body: JSON.stringify({ user, cnonce, nonce: ch.nonce, proof: proof.toString('base64') }),
  });
  let lg = null;
  try { lg = await lgRes.json(); } catch (_) { /* ignore */ }
  if (!lgRes.ok || !lg || !lg.sid) throw new Error('SCRAM login failed: ' + lgRes.status + ' ' + JSON.stringify(lg));
  const wantSig = hmac256(serverKey, Buffer.from(A, 'utf8')).toString('base64');
  if (lg.serverSig !== wantSig) throw new Error('SCRAM serverSig mismatch');
  return { sid: lg.sid, user: lg.user, role: lg.role };
}

async function waitFor(fn, timeout = 5000, step = 100) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) { /* page may be navigating */ }
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(step);
  }
}

async function pressKey(key, code, vk) {
  await cmd('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
  await cmd('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
}

async function nav(url, readyExpr, timeout = 9000) {
  await cmd('Page.navigate', { url });
  const ms = await waitFor(async () => {
    try { return await EV(readyExpr); } catch (_) { return false; }
  }, timeout);
  return ms;
}

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGKILL');
    }
  } catch (_) { /* ignore */ }
}

try {
  PORT = Number(process.env.Q07_PORT || 0) || await freePort('0.0.0.0');
  CDP_PORT = Number(process.env.Q07_CDP || 0) || await freePort('127.0.0.1');
  BASE = `http://127.0.0.1:${PORT}/`;
  LAN_BASE = `http://${lanIp}:${PORT}/`;

  console.log('\n== 0. 环境准备 ==');
  const outFd = fs.openSync(path.join(tmpRoot, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(tmpRoot, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '0.0.0.0',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: dataDir,
      LOCALAPPDATA: localDir,
      PLAY_CACHE_MAX: '',
      SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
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
  ok(true, '隔离服务在线: ' + BASE + ' / LAN ' + LAN_BASE);

  /* T-20261218-12 (Q-09 测试稳定性): 2026-12-19 全量回归实测 Chrome 在随机端口 2049 上
     16 秒内没有给出调试页 (单独复跑 125/0), 属外部环境偶发. 改为最多 3 次启动尝试:
     每次用独立 profile 并把 stderr 落到临时文件; 每次等 20 秒; 进程提前退出立即进入下一次;
     重试时换一个空闲 CDP 端口并先杀掉上一份进程树. */
  const startChromeOnce = async (attempt) => {
    const profile = path.join(tmpRoot, 'chrome-profile-' + attempt);
    fs.mkdirSync(profile, { recursive: true });
    const errFd = fs.openSync(path.join(tmpRoot, 'chrome-' + attempt + '.err.log'), 'a');
    const p = spawn(CHROME, [
      '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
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
        const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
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
    if (!target) console.log('  [q07behavior] Chrome 调试页未就绪, 尝试 ' + attempt + '/3, 端口 ' + CDP_PORT);
  }
  if (!target) throw new Error('Chrome 调试页没起来: ' + CDP_PORT);
  ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0;
  const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) {
      const p = pend.get(m.id);
      pend.delete(m.id);
      p(m);
      return;
    }
    if (m.method) {
      events.push(m);
      if (events.length > 4000) events.shift();
    }
  });
  cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => {
      if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); }
    }, 20000);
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
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'function __q07Err(m){ window.__errs.push(m); try { sessionStorage.setItem("q07-last-err", m); } catch (_) {} }'
      + 'addEventListener("error", function(e){ __q07Err(String((e && e.message) || (e && e.error) || e)); });'
      + 'addEventListener("unhandledrejection", function(e){ __q07Err("rejection: " + String((e.reason && e.reason.message) || e.reason)); });',
  });

  console.log('\n== 1. /settings 独立文档: F5 原生刷新, 主页快捷键不串入 ==');
  let ms = await nav(BASE + 'settings',
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof SP !== "undefined" && !!SP.cfg && SP.admin === true', 10000);
  ok(ms >= 0, '设置页独立文档加载完成且本机管理员可用', ms);
  const busInfo = JSON.parse(await EV(`JSON.stringify({
    keys: Object.keys(SyncBus),
    distinct: SP !== SyncBus,
    spHasSync: Object.prototype.hasOwnProperty.call(SP, 'sync'),
    spSyncUndefined: SP.sync === undefined,
    plain: Object.getPrototypeOf(SyncBus) === Object.prototype && Object.isExtensible(SyncBus)
  })`) || '{}');
  const wantBusKeys = ['specs', 'gen', 'timer', 'tickMs', 'dedup', 'testFreeze', 'conn', 'connState', 'stopped', 'connSeq', 'retryMs', 'retryTimer', 'renderQ', 'dirtyAt'];
  ok(JSON.stringify(busInfo.keys) === JSON.stringify(wantBusKeys), 'SyncBus 运行期 14 个子字段同名同序', JSON.stringify(busInfo.keys));
  ok(busInfo.distinct === true && busInfo.spHasSync === false && busInfo.spSyncUndefined === true, 'SP 不再持有 SyncBus 别名且两者是不同对象', JSON.stringify(busInfo));
  ok(busInfo.plain === true, 'SyncBus 是可扩展普通对象', JSON.stringify(busInfo));

  await EV(`(function(){
    try { sessionStorage.removeItem('q07-f5-key'); sessionStorage.removeItem('q07-last-err'); } catch (_) {}
    window.__q07BootMarker = 'before-f5';
    window.addEventListener('keydown', function(e){
      if (e.key === 'F5') {
        try { sessionStorage.setItem('q07-f5-key', JSON.stringify({ dp: e.defaultPrevented, t: Date.now() })); } catch (_) {}
      }
    });
    var b = document.querySelector('#spNav [data-sec="search"]');
    if (b) b.focus();
    return true;
  })()`);
  const evStart1 = events.length;
  await pressKey('F5', 'F5', 116);
  ms = await waitFor(async () => {
    try {
      return await EV('typeof window.__q07BootMarker === "undefined" && document.readyState === "complete" && typeof spShowSec === "function" && document.body && document.body.dataset.page === "settings" && typeof SP !== "undefined" && SP.admin === true && !!SP.cfg');
    } catch (_) { return false; }
  }, 9000);
  ok(ms >= 0, '焦点在设置页按钮时 F5 触发文档重新加载并恢复可用', ms);
  const f5a = JSON.parse(await EV(`JSON.stringify({
    navType: (performance.getEntriesByType('navigation')[0] || {}).type || '',
    markerGone: typeof window.__q07BootMarker === 'undefined',
    key: (function(){ try { return JSON.parse(sessionStorage.getItem('q07-f5-key') || 'null'); } catch (_) { return null; } })(),
    lastErr: (function(){ try { return sessionStorage.getItem('q07-last-err'); } catch (_) { return null; } })()
  })`) || '{}');
  const evSlice1 = events.slice(evStart1);
  const navEvents1 = evSlice1.filter((m) => m.method === 'Page.frameNavigated').length;
  const listReqs1 = evSlice1.filter((m) => m.method === 'Network.requestWillBeSent'
    && m.params && m.params.request && String(m.params.request.url).includes('/api/list')).length;
  ok(f5a.navType === 'reload' && f5a.markerGone === true && navEvents1 >= 1,
    'F5 导航类型为 reload 且旧文档已销毁', JSON.stringify({ f5a, navEvents1 }));
  ok(!!(f5a.key && f5a.key.dp === false), '设置页 keydown 未对 F5 调用 preventDefault', JSON.stringify(f5a.key));
  ok(listReqs1 === 0, '设置页 F5 刷新不触发主页 /api/list 请求', listReqs1);
  ok(!f5a.lastErr, '设置页 F5 刷新期间无 JS 异常或未处理拒绝', f5a.lastErr);

  const usable = JSON.parse(await EV(`(async function(){
    await spShowSec('search');
    await new Promise(function(r){ setTimeout(r, 400); });
    var inp = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    return JSON.stringify({ sec: SP.sec, hasInput: !!inp, value: inp ? inp.value : '', page: document.body.dataset.page });
  })()`) || '{}');
  ok(usable.page === 'settings' && usable.sec === 'search' && usable.hasInput === true,
    'F5 刷新后设置页分区切换与控件渲染正常', JSON.stringify(usable));

  const tSetup = JSON.parse(await EV(`(function(){
    var b = document.querySelector('#spNav [data-sec="search"]');
    if (b) b.focus();
    window.__q07LastKey = null;
    if (!window.__q07KeyRec) {
      window.__q07KeyRec = true;
      window.addEventListener('keydown', function(e){
        window.__q07LastKey = { key: e.key, dp: e.defaultPrevented, t: Date.now() };
      });
    }
    window.__q07ThemeBefore = {
      theme: state.theme,
      pref: document.documentElement.getAttribute('data-theme-pref') || '',
      ls: (function(){ try { return localStorage.getItem('fb-theme'); } catch (_) { return null; } })()
    };
    return JSON.stringify(window.__q07ThemeBefore);
  })()`) || '{}');
  await pressKey('t', 'KeyT', 84);
  await sleep(220);
  const tRes = JSON.parse(await EV(`JSON.stringify({
    key: window.__q07LastKey,
    before: window.__q07ThemeBefore,
    after: {
      theme: state.theme,
      pref: document.documentElement.getAttribute('data-theme-pref') || '',
      ls: (function(){ try { return localStorage.getItem('fb-theme'); } catch (_) { return null; } })()
    }
  })`) || '{}');
  ok(!!(tRes.key && tRes.key.key === 't' && tRes.key.dp === false),
    '设置页 keydown 未对 t 调用 preventDefault', JSON.stringify(tRes.key));
  ok(JSON.stringify(tRes.before) === JSON.stringify(tRes.after),
    '设置页按 t 不触发主页切主题动作', JSON.stringify({ before: tRes.before, after: tRes.after }));

  await EV('(function(){ window.__q07LastKey = null; return true; })()');
  await pressKey('/', 'Slash', 191);
  await sleep(180);
  const slashRes = JSON.parse(await EV(`JSON.stringify({
    key: window.__q07LastKey,
    active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : ''
  })`) || '{}');
  ok(!!(slashRes.key && slashRes.key.key === '/' && slashRes.key.dp === false),
    '设置页 keydown 未对 / 调用 preventDefault', JSON.stringify(slashRes.key));
  ok(slashRes.active !== 'q', '设置页按 / 不聚焦主页搜索框', slashRes.active);

  await EV(`(function(){
    try { sessionStorage.removeItem('q07-f5-key'); } catch (_) {}
    window.__q07BootMarker2 = 'before-f5-body';
    window.addEventListener('keydown', function(e){
      if (e.key === 'F5') {
        try { sessionStorage.setItem('q07-f5-key', JSON.stringify({ dp: e.defaultPrevented, t: Date.now() })); } catch (_) {}
      }
    });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return true;
  })()`);
  await pressKey('F5', 'F5', 116);
  ms = await waitFor(async () => {
    try {
      return await EV('typeof window.__q07BootMarker2 === "undefined" && document.readyState === "complete" && typeof spShowSec === "function" && document.body && document.body.dataset.page === "settings" && typeof SP !== "undefined" && SP.admin === true && !!SP.cfg');
    } catch (_) { return false; }
  }, 9000);
  ok(ms >= 0, '焦点在 body 时设置页 F5 同样原生刷新', ms);
  const f5b = JSON.parse(await EV(`JSON.stringify({
    navType: (performance.getEntriesByType('navigation')[0] || {}).type || '',
    markerGone: typeof window.__q07BootMarker2 === 'undefined',
    key: (function(){ try { return JSON.parse(sessionStorage.getItem('q07-f5-key') || 'null'); } catch (_) { return null; } })()
  })`) || '{}');
  ok(f5b.navType === 'reload' && f5b.markerGone === true && !!(f5b.key && f5b.key.dp === false),
    'body 焦点 F5 为原生 reload 且未被 preventDefault', JSON.stringify(f5b));

  console.log('\n== 2. 主页 F5 软刷新与快捷键回归 ==');
  ms = await nav(BASE,
    'document.readyState === "complete" && typeof load === "function" && typeof spShowSec === "function" && typeof state !== "undefined" && !!state.cfg && !!document.getElementById("main")', 10000);
  ok(ms >= 0, '主页加载完成', ms);
  await sleep(500);
  await EV(`(function(){
    window.__q07HomeMarker = 'home-alive';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return true;
  })()`);
  const evStart2 = events.length;
  await pressKey('F5', 'F5', 116);
  await sleep(1100);
  const homeRes = JSON.parse(await EV(`JSON.stringify({
    marker: window.__q07HomeMarker || '',
    navType: (performance.getEntriesByType('navigation')[0] || {}).type || '',
    hasMain: !!document.getElementById('main')
  })`) || '{}');
  const listReqs2 = events.slice(evStart2).filter((m) => m.method === 'Network.requestWillBeSent'
    && m.params && m.params.request && String(m.params.request.url).includes('/api/list')).length;
  ok(homeRes.marker === 'home-alive' && homeRes.navType !== 'reload' && listReqs2 >= 1,
    '主页 F5 仍被拦截并软刷新目录列表', JSON.stringify({ homeRes, listReqs2 }));
  const thBefore = await EV('state.theme');
  await pressKey('t', 'KeyT', 84);
  await sleep(200);
  const thAfter = await EV('state.theme');
  ok(thBefore !== thAfter, '主页 t 快捷键仍切换主题', JSON.stringify({ thBefore, thAfter }));

  console.log('\n== 3. 设置页 #srAnnounce 位于 SP:SETDOM 内并可播报 ==');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const domStart = htmlSrc.indexOf('<!-- SP:SETDOM');
  const domEnd = htmlSrc.indexOf('<!-- /SP:SETDOM');
  const srIdx = htmlSrc.indexOf('<div id="srAnnounce"');
  const srCount = (htmlSrc.match(/id="srAnnounce"/g) || []).length;
  ok(domStart >= 0 && domEnd > domStart && srIdx > domStart && srIdx < domEnd && srCount === 1,
    'index.html 的 #srAnnounce 位于 SP:SETDOM 块内且唯一定义',
    JSON.stringify({ domStart, domEnd, srIdx, srCount }));

  await EV(`(function(){ try { sessionStorage.setItem('fb-sp-sec', 'cue'); } catch (_) {} return true; })()`);
  ms = await nav(BASE + 'settings',
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof SP !== "undefined" && SP.admin === true && !!SP.cfg', 10000);
  ok(ms >= 0, '重新打开设置页用于 dirty 与 srAnnounce 用例', ms);
  await sleep(500);
  const srRes = JSON.parse(await EV(`(function(){
    var el = document.getElementById('srAnnounce');
    var inSet = document.querySelector('#setPage #srAnnounce');
    return JSON.stringify({
      exists: !!el,
      inSetPage: !!inSet,
      role: el ? (el.getAttribute('role') || '') : '',
      live: el ? (el.getAttribute('aria-live') || '') : '',
      cls: el ? String(el.className || '') : ''
    });
  })()`) || '{}');
  ok(srRes.exists && srRes.inSetPage && srRes.role === 'status' && srRes.live === 'polite',
    '设置页 DOM 含位于 #setPage 内的 #srAnnounce live region', JSON.stringify(srRes));
  await EV(`announce('q07-sr-test')`);
  await sleep(160);
  const srText = await EV(`(document.getElementById('srAnnounce') || {}).textContent || ''`);
  ok(srText === 'q07-sr-test', 'announce() 在设置页写入 #srAnnounce 文本', srText);

  console.log('\n== 4. 未提交 dirty 输入: 切换分区与远端广播重画后保留, 无 30 秒自动清标 ==');
  await EV(`spShowSec('cache')`);
  ms = await waitFor(async () => await EV(`!!document.getElementById('spKeep-thumb') && SP.admin === true`), 5000);
  ok(ms >= 0, '缓存分区渲染并含保留期输入框', ms);
  const dirty1 = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    if (!el) return JSON.stringify({ err: 'no-input' });
    var orig = window.setTimeout;
    var longTimers = [];
    window.setTimeout = function(fn, ms) {
      var d = Number(ms);
      if (d >= 25000) longTimers.push(d);
      return orig.apply(this, arguments);
    };
    try {
      el.value = '777';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      window.setTimeout = orig;
    }
    var key = el.getAttribute('data-sync-dirty-key') || '';
    window.__q07DirtyEl = el;
    return JSON.stringify({
      dirty: el.getAttribute('data-sync-dirty') || '',
      key: key,
      inAt: !!key && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, key),
      longTimers: longTimers
    });
  })()`) || '{}');
  ok(dirty1.dirty === '1' && !!dirty1.key && dirty1.inAt === true,
    '输入后打上 data-sync-dirty 与 dirtyAt 键', JSON.stringify(dirty1));
  ok(Array.isArray(dirty1.longTimers) && dirty1.longTimers.length === 0,
    '打标不安排 30 秒自动清标定时器', JSON.stringify(dirty1.longTimers));

  await EV(`spShowSec('search')`);
  await sleep(400);
  const afterSwitch = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    var key = window.__q07DirtyEl ? (window.__q07DirtyEl.getAttribute('data-sync-dirty-key') || '') : '';
    return JSON.stringify({
      sameNode: !!el && el === window.__q07DirtyEl,
      connected: !!(el && el.isConnected),
      value: el ? el.value : '',
      dirty: el ? (el.getAttribute('data-sync-dirty') || '') : '',
      keyInAt: !!key && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, key),
      sec: SP.sec,
      activeTag: document.activeElement ? document.activeElement.tagName : ''
    });
  })()`) || '{}');
  ok(afterSwitch.sec === 'search' && afterSwitch.sameNode && afterSwitch.connected
    && afterSwitch.value === '777' && afterSwitch.dirty === '1' && afterSwitch.keyInAt,
    '切换分区后未提交输入与 dirty 标记保留', JSON.stringify(afterSwitch));

  const cfgBefore = Number(await EV('SyncBus.specs.cleancfg.lastRun')) || 0;
  const rr = await localReq('api/thumbcache', {
    action: 'auto',
    auto: {
      thumb: { on: true, unit: 'day', value: 3 }, cover: { on: true, unit: 'day', value: 3 },
      sub: { on: true, unit: 'day', value: 3 }, play: { on: true, unit: 'day', value: 3 },
    },
  });
  ok(rr.status === 200, '外部写入缓存域触发远端广播', rr.status);
  ms = await waitFor(async () => await EV(`(function(){
    var q = SyncBus.renderQ.cache || {};
    return (Number(SyncBus.specs.cleancfg.lastRun) || 0) > ${cfgBefore} && q.held === true;
  })()`), 5000);
  ok(ms >= 0, '广播后缓存域重画被 dirty 门挂起 (renderQ.cache.held)', ms);
  await sleep(350);
  const afterBc = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    var key = window.__q07DirtyEl ? (window.__q07DirtyEl.getAttribute('data-sync-dirty-key') || '') : '';
    return JSON.stringify({
      sameNode: !!el && el === window.__q07DirtyEl,
      connected: !!(el && el.isConnected),
      value: el ? el.value : '',
      dirty: el ? (el.getAttribute('data-sync-dirty') || '') : '',
      keyInAt: !!key && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, key),
      thumbAutoOn: !!(SP.thumb && SP.thumb.auto && SP.thumb.auto.thumb && SP.thumb.auto.thumb.on === true)
    });
  })()`) || '{}');
  ok(afterBc.sameNode && afterBc.connected && afterBc.value === '777'
    && afterBc.dirty === '1' && afterBc.keyInAt,
    '远端广播重画后未提交输入与 dirty 标记保留', JSON.stringify(afterBc));
  ok(afterBc.thumbAutoOn === true, '广播数据已到达页面 (SP.thumb.auto 更新)', JSON.stringify(afterBc));

  const markBlock = (htmlSrc.match(/function spSyncMarkDirty\(el\) \{[\s\S]*?\n\}/) || [''])[0];
  ok(markBlock.length > 0 && !/setTimeout/.test(markBlock)
    && !/setTimeout[\s\S]{0,220}DIRTY_TIMEOUT_MS/.test(htmlSrc),
    'spSyncMarkDirty 内无 30 秒自动清标定时器', markBlock.slice(0, 180));

  await EV(`spShowSec('cache')`);
  await sleep(600);
  const backProbe = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    var key = window.__q07DirtyEl ? (window.__q07DirtyEl.getAttribute('data-sync-dirty-key') || '') : '';
    var q = SyncBus.renderQ.cache || {};
    return JSON.stringify({
      sec: SP.sec,
      sameNode: !!el && el === window.__q07DirtyEl,
      connected: !!(el && el.isConnected),
      value: el ? el.value : 'gone',
      dirty: el ? (el.getAttribute('data-sync-dirty') || '') : 'gone',
      keyInAt: !!key && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, key),
      dirtyKeys: Object.keys(SyncBus.dirtyAt),
      dirtyKey: key,
      held: q.held === true,
      heldAt: !!q.heldAt
    });
  })()`) || '{}');
  ok(backProbe.sec === 'cache' && backProbe.sameNode && backProbe.connected
    && backProbe.value === '777' && backProbe.dirty === '1' && backProbe.keyInAt === true,
    '切回 cache 分区保留未提交输入与 dirty 标记', JSON.stringify(backProbe));
  ok(backProbe.held === true,
    '切回 cache 后重画保持挂起 (renderQ.cache.held)', JSON.stringify({ held: backProbe.held, heldAt: backProbe.heldAt }));
  ok(Array.isArray(backProbe.dirtyKeys) && backProbe.dirtyKeys.length === 1
    && backProbe.dirtyKeys[0] === backProbe.dirtyKey,
    '切回 cache 后 dirtyAt 无孤立残留键', JSON.stringify(backProbe.dirtyKeys));

  console.log('\n== 5. 保存单个分区只清除该域 dirty, 其他分区草稿保留 ==');
  await EV(`(function(){ try { sessionStorage.setItem('fb-sp-sec', 'cue'); } catch (_) {} return true; })()`);
  ms = await nav(BASE + 'settings',
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof SP !== "undefined" && SP.admin === true && !!SP.cfg', 10000);
  ok(ms >= 0, '重新打开设置页用于跨域保存用例', ms);
  await sleep(500);
  await EV(`spShowSec('cache')`);
  ms = await waitFor(async () => await EV(`!!document.getElementById('spKeep-thumb')`), 5000);
  ok(ms >= 0, '缓存分区输入框就绪', ms);
  const cacheDraft = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    if (!el) return '{}';
    el.value = '777';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    window.__q07CacheEl = el;
    return JSON.stringify({
      key: el.getAttribute('data-sync-dirty-key') || '',
      dirty: el.getAttribute('data-sync-dirty') || '',
      value: el.value
    });
  })()`) || '{}');
  ok(cacheDraft.dirty === '1' && !!cacheDraft.key, '缓存分区草稿已打 dirty', JSON.stringify(cacheDraft));

  await EV(`spShowSec('play')`);
  ms = await waitFor(async () => await EV(`!!document.getElementById('spFfmpegPath')`), 5000);
  ok(ms >= 0, '视频播放分区输入框就绪', ms);
  const playDraft = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spFfmpegPath');
    if (!el) return '{}';
    el.value = 'C:/q07-draft/ffmpeg.exe';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    window.__q07PlayEl = el;
    return JSON.stringify({
      key: el.getAttribute('data-sync-dirty-key') || '',
      dirty: el.getAttribute('data-sync-dirty') || '',
      value: el.value
    });
  })()`) || '{}');
  ok(playDraft.dirty === '1' && !!playDraft.key, '视频播放分区草稿已打 dirty', JSON.stringify(playDraft));

  await EV(`spShowSec('search')`);
  ms = await waitFor(async () => await EV(`!!document.querySelector('#spSearchBody input[data-sk="resultMax"]')`), 5000);
  ok(ms >= 0, '搜索分区输入框就绪', ms);
  const searchDraft = JSON.parse(await EV(`(function(){
    var el = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    if (!el) return '{}';
    el.value = '777';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    window.__q07SearchEl = el;
    return JSON.stringify({
      key: el.getAttribute('data-sync-dirty-key') || '',
      dirty: el.getAttribute('data-sync-dirty') || '',
      value: el.value,
      hasId: !!el.id,
      hasName: !!el.name
    });
  })()`) || '{}');
  ok(searchDraft.dirty === '1' && !!searchDraft.key && !searchDraft.hasId && !searchDraft.hasName,
    '搜索分区无 id/name 输入框草稿已打 dirty 并记录稳定 key', JSON.stringify(searchDraft));

  const clickSr = await EV(`(function(){
    var b = document.querySelector('#spSearchBody [data-a="sr-save"]');
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);
  ok(clickSr === 'clicked', '点击搜索分区[全部保存]', clickSr);
  ms = await waitFor(async () => {
    const r = await localReq('api/searchcfg');
    return r.status === 200 && r.json && r.json.cfg && Number(r.json.cfg.resultMax) === 777;
  }, 5000);
  ok(ms >= 0, '搜索分区保存成功并持久化 resultMax=777', ms);
  ms = await waitFor(async () => await EV(`(function(){
    var el = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    return !!(el && el.value === '777' && !el.hasAttribute('data-sync-dirty')
      && SP.search && SP.search.cfg && Number(SP.search.cfg.resultMax) === 777);
  })()`), 5000);
  ok(ms >= 0, '搜索分区保存后重画为已保存值且 dirty 清除', ms);
  const afterSearchSave = JSON.parse(await EV(`(function(){
    function st(el) {
      if (!el) return null;
      var k = el.getAttribute('data-sync-dirty-key') || '';
      return {
        val: el.value,
        dirty: el.getAttribute('data-sync-dirty') || '',
        keyInAt: !!k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k),
        sameNode: el === window.__q07CacheEl
      };
    }
    function stPlay(el) {
      if (!el) return null;
      var k = el.getAttribute('data-sync-dirty-key') || '';
      return {
        val: el.value,
        dirty: el.getAttribute('data-sync-dirty') || '',
        keyInAt: !!k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k),
        sameNode: el === window.__q07PlayEl
      };
    }
    var sr = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    return JSON.stringify({
      searchNewDirty: sr ? (sr.getAttribute('data-sync-dirty') || '') : 'missing',
      searchNewValue: sr ? sr.value : '',
      searchOldKeyInAt: Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, ${JSON.stringify(searchDraft.key)}),
      cache: st(document.getElementById('spKeep-thumb')),
      play: stPlay(document.getElementById('spFfmpegPath'))
    });
  })()`) || '{}');
  ok(afterSearchSave.searchNewDirty === '' && afterSearchSave.searchNewValue === '777'
    && afterSearchSave.searchOldKeyInAt === false,
    '保存 search 只清搜索域 dirty 与其 dirtyAt 键', JSON.stringify(afterSearchSave));
  ok(!!(afterSearchSave.cache && afterSearchSave.cache.val === '777'
    && afterSearchSave.cache.dirty === '1' && afterSearchSave.cache.keyInAt === true && afterSearchSave.cache.sameNode),
    '保存 search 后 cache 未提交输入仍保留 data-sync-dirty', JSON.stringify(afterSearchSave.cache));
  ok(!!(afterSearchSave.play && afterSearchSave.play.val === 'C:/q07-draft/ffmpeg.exe'
    && afterSearchSave.play.dirty === '1' && afterSearchSave.play.keyInAt === true && afterSearchSave.play.sameNode),
    '保存 search 后 play 未提交输入仍保留 data-sync-dirty', JSON.stringify(afterSearchSave.play));

  const clickPlay = await EV(`(function(){
    var b = document.querySelector('#spPlayBody .sp-seg button[data-v="software"]');
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);
  ok(clickPlay === 'clicked', '点击视频播放分区转码器[软件]保存', clickPlay);
  ms = await waitFor(async () => await EV(`(function(){
    var el = document.getElementById('spFfmpegPath');
    return !!(SP.thumb && SP.thumb.transcoder === 'software' && el && el.getAttribute('data-sync-dirty') === '1' && el.value === 'C:/q07-draft/ffmpeg.exe');
  })()`), 6000);
  ok(ms >= 0, 'T17 F-04: 保存转码器只清本域, 不清同分区未提交的 ffmpeg 路径草稿', ms);
  const afterPlaySave = JSON.parse(await EV(`(function(){
    function st(el, ref) {
      if (!el) return null;
      var k = el.getAttribute('data-sync-dirty-key') || '';
      return {
        val: el.value,
        dirty: el.getAttribute('data-sync-dirty') || '',
        keyInAt: !!k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k),
        sameNode: el === ref
      };
    }
    return JSON.stringify({
      play: st(document.getElementById('spFfmpegPath'), window.__q07PlayEl),
      playOldKeyInAt: Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, ${JSON.stringify(playDraft.key)}),
      cache: st(document.getElementById('spKeep-thumb'), window.__q07CacheEl),
      transcoder: (SP.thumb || {}).transcoder || ''
    });
  })()`) || '{}');
  ok(afterPlaySave.transcoder === 'software' && afterPlaySave.playOldKeyInAt === true
    && !!(afterPlaySave.play && afterPlaySave.play.dirty === '1' && afterPlaySave.play.val === 'C:/q07-draft/ffmpeg.exe' && afterPlaySave.play.keyInAt === true && afterPlaySave.play.sameNode), 'T17 F-04: 转码器保存后 ffmpeg 路径草稿与 dirtyAt 完整保留 (未被重画覆盖)', JSON.stringify(afterPlaySave));
  await EV(`spFetch('/api/playcfg', { method: 'POST', json: { action: 'ffmpeg', path: '' } })`);
  ms = await waitFor(async () => await EV(`(function(){
    var el = document.getElementById('spFfmpegPath');
    return !!(el && !el.hasAttribute('data-sync-dirty') && el.value !== 'C:/q07-draft/ffmpeg.exe');
  })()`), 6000);
  ok(ms >= 0, 'T17 F-04: 提交 ffmpeg 字段后只清该字段 dirty 并重画为服务端值', ms);
  const afterFfSave = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spFfmpegPath');
    return JSON.stringify({ dirty: el ? (el.getAttribute('data-sync-dirty') || '') : 'gone', val: el ? el.value : '', oldKeyInAt: Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, ${JSON.stringify(playDraft.key)}) });
  })()`) || '{}');
  ok(afterFfSave.dirty === '' && afterFfSave.val !== 'C:/q07-draft/ffmpeg.exe' && afterFfSave.oldKeyInAt === false, 'T17 F-04: ffmpeg 字段保存后旧 dirtyAt 键清除', JSON.stringify(afterFfSave));
  ok(!!(afterPlaySave.cache && afterPlaySave.cache.val === '777'
    && afterPlaySave.cache.dirty === '1' && afterPlaySave.cache.keyInAt === true && afterPlaySave.cache.sameNode),
    '保存 play 后 cache 未提交输入仍保留 data-sync-dirty', JSON.stringify(afterPlaySave.cache));

  const searchDraft2 = JSON.parse(await EV(`(function(){
    var el = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    if (!el) return '{}';
    el.value = '888';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    window.__q07SearchEl2 = el;
    return JSON.stringify({
      key: el.getAttribute('data-sync-dirty-key') || '',
      dirty: el.getAttribute('data-sync-dirty') || '',
      value: el.value
    });
  })()`) || '{}');
  ok(searchDraft2.dirty === '1' && !!searchDraft2.key, '搜索分区再次输入未提交草稿 888', JSON.stringify(searchDraft2));
  const thumbOnBefore = await EV(`!!(SP.thumb && SP.thumb.auto && SP.thumb.auto.thumb && SP.thumb.auto.thumb.on === true)`);
  const clickCache = await EV(`(function(){
    var b = document.querySelector('#spCacheBody [data-a="auto-on"][data-k="thumb"]');
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);
  ok(clickCache === 'clicked', '点击缓存分区保留期开关保存', clickCache);
  ms = await waitFor(async () => await EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    return !!(SP.thumb && SP.thumb.auto && SP.thumb.auto.thumb && SP.thumb.auto.thumb.on === ${!thumbOnBefore}
      && el && !el.hasAttribute('data-sync-dirty'));
  })()`), 6000);
  ok(ms >= 0, '缓存分区保存成功并重画清除该域 dirty', ms);
  const afterCacheSave = JSON.parse(await EV(`(function(){
    function st(el, ref) {
      if (!el) return null;
      var k = el.getAttribute('data-sync-dirty-key') || '';
      return {
        val: el.value,
        dirty: el.getAttribute('data-sync-dirty') || '',
        keyInAt: !!k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k),
        sameNode: el === ref
      };
    }
    return JSON.stringify({
      cache: st(document.getElementById('spKeep-thumb'), window.__q07CacheEl),
      cacheOldKeyInAt: Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, ${JSON.stringify(cacheDraft.key)}),
      search: st(document.querySelector('#spSearchBody input[data-sk="resultMax"]'), window.__q07SearchEl2),
      thumbOn: !!(SP.thumb && SP.thumb.auto && SP.thumb.auto.thumb && SP.thumb.auto.thumb.on === true)
    });
  })()`) || '{}');
  ok(afterCacheSave.thumbOn === !thumbOnBefore && afterCacheSave.cacheOldKeyInAt === false
    && !!(afterCacheSave.cache && afterCacheSave.cache.dirty === '' && afterCacheSave.cache.val !== '777'),
    '保存 cache 只清缓存域 dirty 并重画为服务端值', JSON.stringify({ afterCacheSave, thumbOnBefore }));
  ok(!!(afterCacheSave.search && afterCacheSave.search.val === '888'
    && afterCacheSave.search.dirty === '1' && afterCacheSave.search.keyInAt === true
    && afterCacheSave.search.sameNode === true),
    '保存 cache 后 search 未提交输入仍保留 data-sync-dirty', JSON.stringify(afterCacheSave.search));

  const localErrs = JSON.parse(await EV('JSON.stringify(window.__errs || [])') || '[]');
  ok(localErrs.length === 0, '本机设置页用例期间无 JS 异常或未处理拒绝', JSON.stringify(localErrs));

  console.log('\n== 5b. F-02 cap 三输入框 dirty 域: 保存清标, SSE 失效与切回 cache 重画 ==');
  await EV(`(function(){ try { sessionStorage.setItem('fb-sp-sec', 'cue'); } catch (_) {} return true; })()`);
  ms = await nav(BASE + 'settings',
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof SP !== "undefined" && SP.admin === true && !!SP.cfg', 10000);
  ok(ms >= 0, '重新打开设置页用于 cap dirty 域用例', ms);
  await sleep(500);
  await EV(`spShowSec('cache')`);
  ms = await waitFor(async () => await EV(`!!document.querySelector('#spCacheBody [data-a="cap-mode"][data-v="auto"]')`), 6000);
  ok(ms >= 0, '缓存分区上限面板模式按钮就绪', ms);
  const clickCapMode = (v) => EV(`(function(){
    var b = document.querySelector('#spCacheBody [data-a="cap-mode"][data-v="${v}"]');
    if (!b) return 'missing';
    if (b.getAttribute('aria-disabled') === 'true') return 'disabled';
    b.click();
    return 'clicked';
  })()`);
  let capModeClick = await clickCapMode('auto');
  ok(capModeClick === 'clicked', '点击上限模式[自动]保存', capModeClick);
  ms = await waitFor(async () => await EV(`(function(){
    var r = document.getElementById('spCapRatio');
    var c = document.getElementById('spCapCeil');
    return !!(SP.thumb && SP.thumb.capMode === 'auto' && r && c && !r.disabled && !c.disabled);
  })()`), 6000);
  ok(ms >= 0, '自动模式下 spCapRatio 与 spCapCeil 可编辑', ms);
  const capAutoDom = JSON.parse(await EV(`(function(){
    function st(id) {
      var el = document.getElementById(id);
      return el ? { attr: el.getAttribute('data-dirty-domain') || '', disabled: !!el.disabled } : null;
    }
    return JSON.stringify({ mode: (SP.thumb || {}).capMode || '', ratio: st('spCapRatio'), ceil: st('spCapCeil') });
  })()`) || '{}');
  ok(capAutoDom.mode === 'auto' && capAutoDom.ratio && capAutoDom.ratio.attr === 'cap' && !capAutoDom.ratio.disabled
    && capAutoDom.ceil && capAutoDom.ceil.attr === 'cap' && !capAutoDom.ceil.disabled,
    '自动模式 cap 输入框渲染即带 data-dirty-domain="cap"', JSON.stringify(capAutoDom));

  const capCase = async (id, field, nextVal, extVal) => {
    const draft = JSON.parse(await EV(`(function(){
      var el = document.getElementById(${JSON.stringify(id)});
      if (!el) return JSON.stringify({ missing: true });
      el.focus();
      el.value = ${JSON.stringify(String(nextVal))};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      var k = el.getAttribute('data-sync-dirty-key') || '';
      window.__q07CapEl = el;
      window.__q07CapKey = k;
      return JSON.stringify({
        id: el.id,
        dirty: el.getAttribute('data-sync-dirty') || '',
        dirtyDomain: el.dataset.dirtyDomain || '',
        syncDomain: el.getAttribute('data-sync-dirty-domain') || '',
        key: k,
        inAt: !!k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k),
        held: spSyncRenderHeld('cache'),
        focusIn: document.activeElement === el
      });
    })()`) || '{}');
    ok(draft.dirty === '1' && draft.dirtyDomain === 'cap' && draft.syncDomain === 'cap'
      && !!draft.key && draft.inAt === true && draft.focusIn === true && draft.held === true,
      'F-02 ' + id + ' 输入后 dirty 域为 cap 且 cache 渲染挂起', JSON.stringify(draft));

    await EV(`(function(){
      var el = document.getElementById(${JSON.stringify(id)});
      if (!el) return false;
      el.blur();
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    ms = await waitFor(async () => {
      const r = await localReq('api/thumbcache');
      if (!(r.status === 200 && r.json && Number(r.json[field]) === Number(nextVal))) return false;
      return await EV(`(function(){
        var el = document.getElementById(${JSON.stringify(id)});
        var k = window.__q07CapKey || '';
        return !!(el && !el.hasAttribute('data-sync-dirty')
          && !el.hasAttribute('data-sync-dirty-key')
          && !(k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k))
          && Object.keys(SyncBus.dirtyAt).length === 0
          && spSyncRenderHeld('cache') === false
          && !((SyncBus.renderQ.cache || {}).held === true));
      })()`);
    }, 6000);
    const saved = JSON.parse(await EV(`(function(){
      var el = document.getElementById(${JSON.stringify(id)});
      var k = window.__q07CapKey || '';
      return JSON.stringify({
        exists: !!el,
        value: el ? el.value : '',
        dirty: el ? (el.getAttribute('data-sync-dirty') || '') : 'missing',
        keyInAt: !!(k && Object.prototype.hasOwnProperty.call(SyncBus.dirtyAt, k)),
        dirtyKeys: Object.keys(SyncBus.dirtyAt),
        held: spSyncRenderHeld('cache'),
        qHeld: !!((SyncBus.renderQ.cache || {}).held === true),
        serverField: (SP.thumb || {})[${JSON.stringify(field)}] || 0
      });
    })()`) || '{}');
    ok(ms >= 0 && saved.exists && saved.dirty === '' && saved.keyInAt === false
      && saved.dirtyKeys.length === 0 && saved.held === false && saved.qHeld === false
      && Number(saved.serverField) === Number(nextVal),
      'F-02 ' + id + ' 保存 action=cap 成功: data-sync-dirty 清除, dirtyAt 清空, held 释放',
      JSON.stringify({ ms, saved }));

    await EV(`(function(){
      window.__q07CapEl = document.getElementById(${JSON.stringify(id)});
      return true;
    })()`);
    const ext = await localReq('api/thumbcache', { action: 'cap', [field]: extVal });
    ok(ext.status === 200, 'F-02 ' + id + ' 外部写入 action=cap 触发广播', ext.status);
    ms = await waitFor(async () => await EV(`(function(){
      var el = document.getElementById(${JSON.stringify(id)});
      var q = SyncBus.renderQ.cache || {};
      return !!(el && el.value === ${JSON.stringify(String(extVal))}
        && el !== window.__q07CapEl
        && !el.hasAttribute('data-sync-dirty')
        && q.held !== true
        && spSyncRenderHeld('cache') === false
        && Number((SP.thumb || {})[${JSON.stringify(field)}]) === Number(${JSON.stringify(extVal)}));
    })()`), 6000);
    ok(ms >= 0, 'F-02 ' + id + ' SSE 失效后 cache 重画为服务端值且无草稿残留', ms);
    await EV(`(function(){
      window.__q07CapEl = document.getElementById(${JSON.stringify(id)});
      return true;
    })()`);

    await EV(`spShowSec('search')`);
    await sleep(350);
    await EV(`spShowSec('cache')`);
    ms = await waitFor(async () => await EV(`(function(){
      var el = document.getElementById(${JSON.stringify(id)});
      var q = SyncBus.renderQ.cache || {};
      return !!(SP.sec === 'cache' && el && el.value === ${JSON.stringify(String(extVal))}
        && el !== window.__q07CapEl
        && !el.hasAttribute('data-sync-dirty')
        && q.held !== true
        && spSyncRenderHeld('cache') === false
        && Object.keys(SyncBus.dirtyAt).length === 0);
    })()`), 6000);
    ok(ms >= 0, 'F-02 ' + id + ' 切走再切回 cache 可重画且草稿保护解除', ms);
  };

  await capCase('spCapRatio', 'capRatio', 37, 41);
  await capCase('spCapCeil', 'capCeil', 5, 7);

  capModeClick = await clickCapMode('manual');
  ok(capModeClick === 'clicked', '点击上限模式[手动]保存', capModeClick);
  ms = await waitFor(async () => await EV(`(function(){
    var f = document.getElementById('spCapFixed');
    return !!(SP.thumb && SP.thumb.capMode === 'manual' && f && !f.disabled);
  })()`), 6000);
  ok(ms >= 0, '手动模式下 spCapFixed 可编辑', ms);
  const capFixedDom = JSON.parse(await EV(`(function(){
    var el = document.getElementById('spCapFixed');
    return JSON.stringify(el ? {
      attr: el.getAttribute('data-dirty-domain') || '',
      disabled: !!el.disabled,
      value: el.value
    } : { missing: true });
  })()`) || '{}');
  ok(capFixedDom.attr === 'cap' && capFixedDom.disabled === false,
    '手动模式 spCapFixed 渲染即带 data-dirty-domain="cap"', JSON.stringify(capFixedDom));
  await capCase('spCapFixed', 'capFixed', 23, 27);

  const capErrs = JSON.parse(await EV('JSON.stringify(window.__errs || [])') || '[]');
  ok(capErrs.length === 0, 'cap dirty 域用例期间无 JS 异常或未处理拒绝', JSON.stringify(capErrs));

  console.log('\n== 6. 远程管理员: spLogout / 401 / 被踢清理身份与权限状态 ==');
  let r = await localReq('api/users', { name: admUser, password: admPass });
  ok(r.status === 200, '创建临时管理员账号 A', r.status);
  r = await localReq('api/users', { name: admUser2, password: admPass2 });
  ok(r.status === 200, '创建临时管理员账号 B (权限目标)', r.status);
  await localReq('api/users', { action: 'role', name: admUser, role: 'admin' });
  await localReq('api/users', { action: 'role', name: admUser2, role: 'admin' });
  const allPerms = {
    log: true, logRaw: true, audit: true, sessionsView: true, look: true,
    cache: true, search: true, roots: true, browse: true, browseopts: true,
    play: true, ffmpegPath: true, grantRole: true, adminAcct: true, chanCtl: true,
    auditDel: true, kickOthers: true, sessTtlCtl: true, kickBatch: true, perms: true,
  };
  r = await localReq('api/admin/config', { remoteEnabled: true, idleMinutes: 30, maxMinutes: 120, perms: allPerms });
  ok(r.status === 200 && r.json && r.json.remoteEnabled === true, '本机打开远程管理并配置全局权限', JSON.stringify(r.json).slice(0, 160));
  r = await localReq('api/admin/config', { permTarget: admUser, perms: allPerms });
  ok(r.status === 200, '给临时管理员 A 配置独立权限清单', JSON.stringify(r.json).slice(0, 160));

  await cmd('Network.setExtraHTTPHeaders', { headers: { Authorization: basic(admUser, admPass) } });
  ms = await nav(LAN_BASE + 'settings',
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof SP !== "undefined" && !!SP.cfg && SP.cfg.me && SP.cfg.me.viaLocal === false && SP.admin === false', 10000);
  ok(ms >= 0, '远程视角打开设置页为只读态', ms);
  ok(await EV(`!document.getElementById('spAuthBar').hidden && !!document.querySelector('#apForm')`),
    '远程未登录时登录条与登录表单可见');

  const submitLogin = async (u, p) => {
    const sent = await EV(`(function(){
      var f = document.querySelector('#apForm');
      if (!f) return 'no-form';
      f.querySelector('input[name="u"]').value = ${JSON.stringify(u)};
      f.querySelector('input[name="p"]').value = ${JSON.stringify(p)};
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return 'sent';
    })()`);
    if (sent !== 'sent') return -1;
    return waitFor(async () => await EV(`!!(SP.admin === true && SP.auth && SP.auth.user === ${JSON.stringify(u)} && SP.auth.sid)`), 12000);
  };
  const populateAdmin = async () => {
    await EV(`spShowSec('admin')`);
    const w1 = await waitFor(async () => await EV(`!!(SP.adm && SP.adm.remotePerms && SP.adm.userPerms && SP.sess && SP.sess.length > 0 && SP.admUnit)`), 5000);
    if (w1 < 0) return { ok: false, where: 'load', snap: await EV(`JSON.stringify({adm:!!SP.adm,sess:(SP.sess||[]).length,unit:SP.admUnit||null})`) };
    const clicked = await EV(`(function(){
      var b = document.querySelector('#spAdminBody [data-a="ptarget"][data-v=' + JSON.stringify(${JSON.stringify(admUser)}) + ']');
      if (!b) return 'missing';
      b.click();
      return 'clicked';
    })()`);
    await sleep(350);
    return { ok: clicked === 'clicked', where: clicked, clicked };
  };
  const readState = async () => JSON.parse(await EV(`(function(){
    var ca = (SP.cfg && SP.cfg.admin) || null;
    var me = (SP.cfg && SP.cfg.me) || null;
    return JSON.stringify({
      authNull: SP.auth === null,
      adminFalse: SP.admin === false,
      admNull: SP.adm === null,
      sessLen: (SP.sess || []).length,
      admTargetFalsy: !SP.admTarget,
      admUnitFalsy: !SP.admUnit,
      cfgAdminExists: !!ca,
      remoteEnabled: !!(ca && ca.remoteEnabled === true),
      cfgKeys: ca ? Object.keys(ca).sort() : [],
      myPermsNull: !(ca && ca.myPerms),
      userPermsUndef: !(ca && ca.userPerms !== undefined),
      ownPermsNull: spOwnPerms() === null,
      fbAdminNull: (function(){ try { return sessionStorage.getItem('fb-admin') === null; } catch (_) { return false; } })(),
      connNull: SyncBus.conn === null,
      connState: SyncBus.connState,
      connSeq: SyncBus.connSeq,
      barVisible: !document.getElementById('spAuthBar').hidden,
      hasForm: !!document.querySelector('#apForm'),
      hasUserInput: !!document.querySelector('#apForm input[name="u"]'),
      whoLabel: (document.querySelector('#whoBtn .who-label') || {}).textContent || '',
      sec: SP.sec,
      me: me,
      meUserNull: !!(me && me.user === null),
      meRoleNull: !!(me && me.role === null),
      meAdminFalse: !!(me && me.admin === false),
      meViaLocalFalse: !!(me && me.viaLocal === false)
    });
  })()`) || '{}');
  const okMeCleared = (state, label) => ok(
    state.meUserNull && state.meRoleNull && state.meAdminFalse && state.meViaLocalFalse,
    label, JSON.stringify(state.me));
  const prepopulated = async () => JSON.parse(await EV(`(function(){
    var ca = (SP.cfg && SP.cfg.admin) || null;
    return JSON.stringify({
      authSid: !!(SP.auth && SP.auth.sid),
      user: (SP.auth && SP.auth.user) || '',
      admin: SP.admin === true,
      admObj: !!SP.adm,
      admPerms: !!(SP.adm && SP.adm.remotePerms),
      admUserPerms: !!(SP.adm && SP.adm.userPerms && Object.keys(SP.adm.userPerms).length > 0),
      sessLen: (SP.sess || []).length,
      admTarget: SP.admTarget || '',
      admUnit: SP.admUnit ? JSON.stringify(SP.admUnit) : '',
      myPermsObj: !!(ca && ca.myPerms && typeof ca.myPerms === 'object'),
      remotePerms: !!(ca && ca.remotePerms),
      fbAdmin: (function(){ try { return !!sessionStorage.getItem('fb-admin'); } catch (_) { return false; } })()
    });
  })()`) || '{}');

  const login1 = await submitLogin(admUser, admPass);
  ok(login1 >= 0, '远程通过登录条提交临时管理员凭据成功', login1);
  ms = await waitFor(async () => await EV(`SyncBus.connState === 'open'`), 5000);
  ok(ms >= 0, '远程管理员 SSE 失效信号连接打开', ms);
  let pop = await populateAdmin();
  ok(pop.ok, '进入管理员分区后 SP.adm / SP.sess 已加载并选中权限目标', JSON.stringify(pop));
  let prep = await prepopulated();
  ok(prep.authSid && prep.user === admUser && prep.admin && prep.admObj && prep.admPerms && prep.admUserPerms
    && prep.sessLen >= 1 && prep.admTarget === admUser && !!prep.admUnit && prep.myPermsObj && prep.remotePerms && prep.fbAdmin,
    '退出前身份与权限状态完整 (SP.auth/admin/adm/sess/admTarget/admUnit/cfg.admin)', JSON.stringify(prep));

  console.log('\n== 6a. spLogout ==');
  let oldSid = await EV('SP.auth && SP.auth.sid');
  await EV('spLogout()');
  await sleep(500);
  let st = await readState();
  ok(st.authNull && st.adminFalse && st.admNull && st.sessLen === 0 && st.admTargetFalsy && st.admUnitFalsy,
    'spLogout 清理 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit', JSON.stringify(st));
  ok(st.remoteEnabled && st.myPermsNull && st.userPermsUndef && st.ownPermsNull,
    'spLogout 后 SP.cfg.admin 不残留上一身份权限且保留 remoteEnabled', JSON.stringify({ cfgKeys: st.cfgKeys, myPermsNull: st.myPermsNull, userPermsUndef: st.userPermsUndef, ownPermsNull: st.ownPermsNull, remoteEnabled: st.remoteEnabled }));
  ok(st.fbAdminNull && st.connNull && st.connState !== 'open',
    'spLogout 清理 sessionStorage fb-admin 并断开旧 SSE', JSON.stringify({ fbAdminNull: st.fbAdminNull, connNull: st.connNull, connState: st.connState }));
  ok(st.barVisible && st.hasForm && st.hasUserInput && st.whoLabel === '未登录',
    'spLogout 后登录条恢复为未登录表单', JSON.stringify({ barVisible: st.barVisible, hasForm: st.hasForm, whoLabel: st.whoLabel }));
  /* 登出后 spLogout 会重取 /api/config; 远程内容登录仍有效时 me.user 可以是当前内容账号,
     但管理员身份字段 role/admin 必须清空, viaLocal 保留. 其余失效路径不回取配置, user 必须为 null. */
  ok(!!st.me && (st.me.user === null || st.me.user === admUser)
    && st.meRoleNull && st.meAdminFalse && st.meViaLocalFalse,
    'spLogout 后 SP.cfg.me 清空管理员身份并保留 viaLocal (user 为 null 或当前内容账号)',
    JSON.stringify(st.me));
  let sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': oldSid } });
  ok(sidChk.status === 401, 'spLogout 后旧 sid 在服务端已失效 (401)', sidChk.status);

  console.log('\n== 6b. 401 ==');
  const login2 = await submitLogin(admUser, admPass);
  ok(login2 >= 0, '退出后重新登录成功', login2);
  await waitFor(async () => await EV(`SyncBus.connState === 'open'`), 5000);
  pop = await populateAdmin();
  ok(pop.ok, '401 用例前身份与权限状态已铺满', JSON.stringify(pop));
  prep = await prepopulated();
  ok(prep.authSid && prep.admin && prep.admObj && prep.sessLen >= 1 && prep.admTarget === admUser && !!prep.admUnit && prep.myPermsObj,
    '401 前身份与权限状态完整', JSON.stringify(prep));
  oldSid = await EV('SP.auth && SP.auth.sid');
  r = await localReq('api/admin/session?user=' + encodeURIComponent(admUser), undefined, 'DELETE');
  ok(r.status === 200, '本机撤销临时管理员 A 的服务端会话', JSON.stringify(r.json).slice(0, 120));
  const fetch401 = await EV(`(async function(){
    try { await spFetch('/api/admin/sessions'); return 'ok'; }
    catch (e) { return 'err:' + (e && e.status) + ':' + (e && e.message); }
  })()`);
  ok(String(fetch401).startsWith('err:401'), '远程页面下一次管理请求收到 401', fetch401);
  await sleep(600);
  st = await readState();
  ok(st.authNull && st.adminFalse && st.admNull && st.sessLen === 0 && st.admTargetFalsy && st.admUnitFalsy,
    '401 清理 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit', JSON.stringify(st));
  ok(st.remoteEnabled && st.myPermsNull && st.userPermsUndef && st.ownPermsNull
    && st.cfgKeys.length === 1 && st.cfgKeys[0] === 'remoteEnabled',
    '401 后 SP.cfg.admin 只保留 remoteEnabled, 无身份权限快照', JSON.stringify({ cfgKeys: st.cfgKeys, ownPermsNull: st.ownPermsNull }));
  ok(st.fbAdminNull && st.connNull && st.connState !== 'open',
    '401 清理 sessionStorage fb-admin 并断开旧 SSE', JSON.stringify({ fbAdminNull: st.fbAdminNull, connNull: st.connNull, connState: st.connState }));
  ok(st.barVisible && st.hasForm && st.hasUserInput && st.whoLabel === '未登录',
    '401 后登录条恢复为未登录表单', JSON.stringify({ barVisible: st.barVisible, hasForm: st.hasForm, whoLabel: st.whoLabel }));
  okMeCleared(st, '401 后 SP.cfg.me 清空 user/role/admin 并保留 viaLocal');
  sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': oldSid } });
  ok(sidChk.status === 401, '401 路径旧 sid 在服务端不可再用 (401)', sidChk.status);

  console.log('\n== 6c. 被踢 (远程管理员点击自己会话行的[下线]) ==');
  const login3 = await submitLogin(admUser, admPass);
  ok(login3 >= 0, '401 后重新登录成功', login3);
  await waitFor(async () => await EV(`SyncBus.connState === 'open'`), 5000);
  pop = await populateAdmin();
  ok(pop.ok, '被踢用例前身份与权限状态已铺满', JSON.stringify(pop));
  prep = await prepopulated();
  ok(prep.authSid && prep.admin && prep.admObj && prep.sessLen >= 1 && prep.admTarget === admUser && !!prep.admUnit && prep.myPermsObj,
    '被踢前身份与权限状态完整', JSON.stringify(prep));
  oldSid = await EV('SP.auth && SP.auth.sid');
  const clickKickSelf = await EV(`(function(){
    var b = document.querySelector('#spAdminBody [data-a="kick"][data-self="1"]')
      || document.querySelector('#spAdminBody [data-a="kick"]');
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);
  ok(clickKickSelf === 'clicked', '点击管理员分区当前会话行[下线]', clickKickSelf);
  await sleep(300);
  const askOpen = await EV(`!document.getElementById('spAsk').hidden`);
  ok(askOpen === true, '[下线] 弹出确认框', askOpen);
  await EV(`document.getElementById('spAskOk').click()`);
  ms = await waitFor(async () => await EV(`SP.admin === false && SP.auth === null`), 6000);
  ok(ms >= 0, '被踢分支完成后 SP.admin=false 且 SP.auth=null', ms);
  await sleep(500);
  st = await readState();
  ok(st.authNull && st.adminFalse && st.admNull && st.sessLen === 0 && st.admTargetFalsy && st.admUnitFalsy,
    '被踢清理 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit', JSON.stringify(st));
  ok(st.remoteEnabled && st.myPermsNull && st.userPermsUndef && st.ownPermsNull
    && st.cfgKeys.length === 1 && st.cfgKeys[0] === 'remoteEnabled',
    '被踢后 SP.cfg.admin 只保留 remoteEnabled, 无身份权限快照', JSON.stringify({ cfgKeys: st.cfgKeys, ownPermsNull: st.ownPermsNull }));
  ok(st.fbAdminNull && st.connNull && st.connState !== 'open' && st.barVisible && st.hasForm && st.hasUserInput && st.whoLabel === '未登录',
    '被踢后断开旧 SSE 并恢复未登录登录条', JSON.stringify({ fbAdminNull: st.fbAdminNull, connNull: st.connNull, connState: st.connState, barVisible: st.barVisible, hasForm: st.hasForm, whoLabel: st.whoLabel }));
  okMeCleared(st, '被踢后 SP.cfg.me 清空 user/role/admin 并保留 viaLocal');
  sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': oldSid } });
  ok(sidChk.status === 401, '被踢后旧 sid 在服务端已失效 (401)', sidChk.status);

  console.log('\n== 6d. SSE auth 帧 / 连接失效处理 (spSyncAuthLeave) ==');
  const login4 = await submitLogin(admUser, admPass);
  ok(login4 >= 0, '被踢后重新登录成功', login4);
  await waitFor(async () => await EV(`SyncBus.connState === 'open'`), 5000);
  pop = await populateAdmin();
  ok(pop.ok, 'SSE auth 用例前身份与权限状态已铺满', JSON.stringify(pop));
  prep = await prepopulated();
  ok(prep.authSid && prep.admin && prep.admObj && prep.sessLen >= 1 && prep.admTarget === admUser && !!prep.admUnit && prep.myPermsObj,
    'SSE auth 前身份与权限状态完整', JSON.stringify(prep));
  oldSid = await EV('SP.auth && SP.auth.sid');
  r = await localReq('api/admin/session?user=' + encodeURIComponent(admUser), undefined, 'DELETE');
  ok(r.status === 200, '本机撤销临时管理员 A 的服务端会话 (SSE auth 用例)', r.status);
  await EV('spSyncAuthLeave()');
  await sleep(600);
  st = await readState();
  ok(st.authNull && st.adminFalse && st.admNull && st.sessLen === 0 && st.admTargetFalsy && st.admUnitFalsy,
    'spSyncAuthLeave 清理 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit', JSON.stringify(st));
  ok(st.remoteEnabled && st.myPermsNull && st.userPermsUndef && st.ownPermsNull
    && st.cfgKeys.length === 1 && st.cfgKeys[0] === 'remoteEnabled',
    'spSyncAuthLeave 后 SP.cfg.admin 只保留 remoteEnabled, 无身份权限快照', JSON.stringify({ cfgKeys: st.cfgKeys, ownPermsNull: st.ownPermsNull }));
  ok(st.fbAdminNull && st.connNull && st.connState !== 'open' && st.barVisible && st.hasForm && st.hasUserInput && st.whoLabel === '未登录',
    'spSyncAuthLeave 断开旧 SSE 并恢复未登录登录条', JSON.stringify({ fbAdminNull: st.fbAdminNull, connNull: st.connNull, connState: st.connState, barVisible: st.barVisible, hasForm: st.hasForm, whoLabel: st.whoLabel }));
  okMeCleared(st, 'spSyncAuthLeave 后 SP.cfg.me 清空 user/role/admin 并保留 viaLocal');
  sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': oldSid } });
  ok(sidChk.status === 401, 'SSE auth 用例旧 sid 在服务端已失效 (401)', sidChk.status);

  console.log('\n== 6e. 远程[全部下线]自踢: 断开旧 SSE 且重登可重新连上 ==');
  const login5 = await submitLogin(admUser, admPass);
  ok(login5 >= 0, 'SSE auth 后重新登录成功', login5);
  ms = await waitFor(async () => await EV(`SyncBus.connState === 'open' && SyncBus.conn !== null`), 5000);
  ok(ms >= 0, 'kickothers 用例前 SSE 连接已打开', ms);
  pop = await populateAdmin();
  ok(pop.ok, 'kickothers 用例前管理员状态已加载', JSON.stringify(pop));
  const sid2 = await scramLogin(admUser, admPass);
  ok(!!sid2.sid, '通过真实 SCRAM 创建第二条管理员会话', sid2.sid ? 'sid ok' : JSON.stringify(sid2));
  await EV(`spShowSec('admin')`);
  ms = await waitFor(async () => await EV(`(SP.sess || []).length >= 2 && !!document.querySelector('#spAdminBody [data-a="kickothers"]')`), 5000);
  ok(ms >= 0, '在线会话达到两条后 [全部下线] 按钮出现', ms);
  const beforeKick = JSON.parse(await EV(`JSON.stringify({
    sid: SP.auth && SP.auth.sid,
    connSeq: SyncBus.connSeq,
    connState: SyncBus.connState,
    sessLen: (SP.sess || []).length,
    bulkText: (document.querySelector('#spAdminBody [data-a="kickothers"]') || {}).textContent || ''
  })`) || '{}');
  ok(beforeKick.sessLen >= 2 && beforeKick.connState === 'open' && !!beforeKick.sid,
    'kickothers 前有两条会话且 SSE 在线', JSON.stringify(beforeKick));
  const clickBulk = await EV(`(function(){
    var b = document.querySelector('#spAdminBody [data-a="kickothers"]');
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);
  ok(clickBulk === 'clicked', '点击管理员分区[全部下线]', clickBulk);
  await sleep(300);
  ok(await EV(`!document.getElementById('spAsk').hidden`), '[全部下线] 弹出确认框');
  await EV(`document.getElementById('spAskOk').click()`);
  ms = await waitFor(async () => await EV(`SP.admin === false && SP.auth === null`), 6000);
  ok(ms >= 0, 'kickothers 自踢完成后 SP.admin=false 且 SP.auth=null', ms);
  await sleep(500);
  st = await readState();
  ok(st.authNull && st.adminFalse && st.admNull && st.sessLen === 0 && st.admTargetFalsy && st.admUnitFalsy,
    'kickothers 自踢清理 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit', JSON.stringify(st));
  ok(st.remoteEnabled && st.myPermsNull && st.userPermsUndef && st.ownPermsNull
    && st.cfgKeys.length === 1 && st.cfgKeys[0] === 'remoteEnabled',
    'kickothers 自踢后 SP.cfg.admin 只保留 remoteEnabled, 无身份权限快照', JSON.stringify({ cfgKeys: st.cfgKeys, ownPermsNull: st.ownPermsNull }));
  okMeCleared(st, 'kickothers 自踢后 SP.cfg.me 清空 user/role/admin 并保留 viaLocal');
  ok(st.fbAdminNull && st.connNull && st.connState !== 'open' && st.connSeq > beforeKick.connSeq
    && st.barVisible && st.hasForm && st.hasUserInput && st.whoLabel === '未登录',
    'kickothers 自踢断开旧 SSE 并恢复未登录登录条',
    JSON.stringify({ fbAdminNull: st.fbAdminNull, connNull: st.connNull, connState: st.connState, connSeqBefore: beforeKick.connSeq, connSeqAfter: st.connSeq, barVisible: st.barVisible, hasForm: st.hasForm, whoLabel: st.whoLabel }));
  const connSeqAfterKick = st.connSeq;
  for (const sid of [beforeKick.sid, sid2.sid]) {
    sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': sid } });
    ok(sidChk.status === 401, 'kickothers 后旧 sid 在服务端已失效 (401)', sidChk.status);
  }
  const login6 = await submitLogin(admUser, admPass);
  ok(login6 >= 0, 'kickothers 自踢后可重新登录', login6);
  ms = await waitFor(async () => await EV(`SyncBus.connState === 'open' && SyncBus.conn !== null && SyncBus.connSeq > ${connSeqAfterKick}`), 6000);
  ok(ms >= 0, 'kickothers 自踢后重登可建立新的 SSE 连接', ms);
  const afterRelogin = JSON.parse(await EV(`JSON.stringify({
    admin: SP.admin === true,
    user: (SP.auth && SP.auth.user) || '',
    sid: (SP.auth && SP.auth.sid) || '',
    connState: SyncBus.connState,
    connNull: SyncBus.conn === null,
    connSeq: SyncBus.connSeq,
    fbAdmin: (function(){ try { return !!sessionStorage.getItem('fb-admin'); } catch (_) { return false; } })(),
    me: (SP.cfg && SP.cfg.me) || null
  })`) || '{}');
  ok(afterRelogin.admin && afterRelogin.user === admUser && !!afterRelogin.sid
    && afterRelogin.connState === 'open' && afterRelogin.connNull === false
    && afterRelogin.connSeq > connSeqAfterKick && afterRelogin.fbAdmin,
    'kickothers 重登后恢复管理员态并建立新 SSE', JSON.stringify(afterRelogin));
  ok(!!(afterRelogin.me && afterRelogin.me.admin === true && afterRelogin.me.user === admUser
    && afterRelogin.me.role === 'admin' && afterRelogin.me.viaLocal === false),
    'kickothers 重登后 SP.cfg.me 为当前新身份', JSON.stringify(afterRelogin.me));
  sidChk = await remoteReq('api/admin/sessions', { headers: { 'X-Admin-Sid': afterRelogin.sid } });
  ok(sidChk.status === 200, 'kickothers 重登后的新 sid 在服务端有效 (200)', sidChk.status);
  await sleep(300);
  const stillOpen = await EV(`SyncBus.connState === 'open' && SyncBus.conn !== null`);
  ok(stillOpen === true, 'kickothers 重登后的 SSE 连接保持打开', stillOpen);

  const remoteErrs = JSON.parse(await EV('JSON.stringify(window.__errs || [])') || '[]');
  ok(remoteErrs.length === 0, '远程身份用例期间无 JS 异常或未处理拒绝', JSON.stringify(remoteErrs));
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + ((e && e.stack) || e));
} finally {
  passCountBeforeCleanup = pass;
  try { if (ws) ws.close(); } catch (_) { /* ignore */ }
  killTree(chrome);
  killTree(server);
  await sleep(600);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 }); } catch (_) { /* ignore */ }
  console.log('\n== 结果 ==');
  console.log(`通过 ${passCountBeforeCleanup} / 失败 ${fail}`);
  process.exitCode = fail ? 1 : 0;
}
