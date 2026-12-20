/* Q-07 (T-20261218-10 续): SyncBus domain failure state, backoff and visible retry.
   Real headless Chrome + temporary isolated server instance on a random loopback
   port. No real config/logs, no account credentials written to disk.

   Scenario:
     1. Load /settings as local page (loopback document navigation).
     2. Patch window.fetch to reject /api/searchcfg?probe=1.
     3. spSyncRestart('searchcfg') -> SyncBus.specs.searchcfg.fail recorded with
        message and count, retryAt in the future, #spSyncFail banner visible with
        domain name and message plus retry button.
     4. Clear failure injection and click the banner retry button -> the spec is
        kicked again, fail cleared, banner hidden.
   Usage: node test/q07syncfail.mjs
   Optional env: Q07F_PORT / Q07F_CDP / CHROME_PATH */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q07syncfail.mjs)');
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

let pass = 0;
let fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 420) : '')); }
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

async function waitFor(fn, timeout = 6000, step = 100) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) { /* page navigating */ }
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(step);
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q07sf-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [], overrides: {} }, null, 2), 'utf8');

let server = null;
let chrome = null;
let ws = null;
let BASE = '';
let CDP_PORT = 0;
let cmd = null;
let EV = null;
let events = [];

try {
  console.log('\n== 0. environment ==');
  const PORT = Number(process.env.Q07F_PORT || 0) || await freePort('0.0.0.0');
  CDP_PORT = Number(process.env.Q07F_CDP || 0) || await freePort('127.0.0.1');
  BASE = 'http://127.0.0.1:' + PORT + '/';
  const outFd = fs.openSync(path.join(tmpRoot, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(tmpRoot, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '0.0.0.0',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: dataDir,
      LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { up = false; }
  }
  if (!up) throw new Error('test server did not start on ' + BASE);
  ok(true, 'isolated server online: ' + BASE);

  const profile = path.join(tmpRoot, 'chrome-profile');
  fs.mkdirSync(profile, { recursive: true });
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
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
    if (m.method) { events.push(m); if (events.length > 4000) events.shift(); }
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
      throw new Error('page exception: ' + String(t || d.exceptionDetails.text).slice(0, 400));
    }
    return d.result ? d.result.value : undefined;
  };
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];addEventListener("error",function(e){window.__errs.push(String((e&&e.message)||e));});'
      + 'addEventListener("unhandledrejection",function(e){window.__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  console.log('\n== 1. load /settings ==');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  let ms = await waitFor(async () => EV(
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spSyncRestart === "function" && typeof SyncBus !== "undefined" && SyncBus.specs && !!SyncBus.specs.searchcfg && !!SP.cfg'
  ), 10000);
  ok(ms >= 0, '/settings loaded, searchcfg spec registered', ms);
  const initial = await EV('JSON.stringify({ fail: !!SyncBus.specs.searchcfg.fail, admin: SP.admin, page: document.body.dataset.page })');
  ok(/\"fail\":false/.test(initial), 'initial searchcfg has no failure state', initial);

  console.log('\n== 2. inject searchcfg failure and trigger restart ==');
  await EV('(function(){ window.__origFetch = window.fetch; window.__failSearchCfg = true;'
    + 'window.fetch = function(u, o){ var s = String(u && u.url ? u.url : u);'
    + ' if (window.__failSearchCfg && s.indexOf("/api/searchcfg?probe=1") === 0) return Promise.reject(new Error("simulated searchcfg failure"));'
    + ' return window.__origFetch.apply(this, arguments); }; return true; })()');
  await EV('(async function(){ try { await spSyncRestart("searchcfg"); } catch (_) {} return true; })()');
  ms = await waitFor(async () => EV('!!(SyncBus.specs.searchcfg.fail && SyncBus.specs.searchcfg.fail.msg)'), 5000);
  ok(ms >= 0, 'searchcfg failure state recorded after rejected fetch', ms);
  const f1 = await EV('JSON.stringify({ fail: SyncBus.specs.searchcfg.fail, retryAt: SyncBus.specs.searchcfg.retryAt || 0, now: Date.now(), banner: (function(){ var e = document.getElementById("spSyncFail"); return e ? { hidden: e.hidden, text: e.textContent, buttons: e.querySelectorAll("button").length } : null; })() })');
  const o1 = JSON.parse(f1);
  ok(o1.fail && o1.fail.count === 1 && o1.fail.msg === 'simulated searchcfg failure', 'failure state has count 1 and the real error message', f1);
  ok(o1.retryAt > o1.now, 'snapshot-only failure schedules retryAt in the future (backoff)', 'retryAt=' + o1.retryAt + ' now=' + o1.now);
  ok(o1.banner && o1.banner.hidden === false, 'failure banner is visible', o1.banner && JSON.stringify(o1.banner));
  ok(o1.banner && o1.banner.text.indexOf('searchcfg') >= 0 && o1.banner.text.indexOf('simulated searchcfg failure') >= 0, 'banner names the failed domain and message', o1.banner && o1.banner.text);
  ok(o1.banner && o1.banner.buttons === 1, 'banner exposes one retry button', o1.banner && o1.banner.buttons);

  console.log('\n== 3. retry from banner clears failure ==');
  const beforeClick = await EV('JSON.stringify({ search: SP.search, spSeq: SyncBus.specs.searchcfg.seq })');
  await EV('window.__failSearchCfg = false');
  await EV('document.querySelector("#spSyncFail button").click()');
  ms = await waitFor(async () => EV('Boolean(SyncBus.specs.searchcfg.fail) === false && document.getElementById("spSyncFail") && document.getElementById("spSyncFail").hidden === true'), 6000);
  ok(ms >= 0, 'clicking retry succeeds, fail cleared and banner hidden', ms);
  const afterClick = await EV('JSON.stringify({ search: SP.search, fail: SyncBus.specs.searchcfg.fail || null, hidden: document.getElementById("spSyncFail") ? document.getElementById("spSyncFail").hidden : null, retryAt: SyncBus.specs.searchcfg.retryAt || 0, active: SyncBus.specs.searchcfg.active })');
  const o2 = JSON.parse(afterClick);
  ok(o2.fail === null && o2.hidden === true, 'post-retry state clean (fail null, banner hidden)', afterClick);
  ok(o2.retryAt === 0, 'retryAt cleared after success', afterClick);
  const parsedBefore = JSON.parse(beforeClick);
  ok(o2.search && typeof o2.search === 'object' && (parsedBefore.search === null || typeof parsedBefore.search === 'object'), 'SP.search populated from real server after retry', afterClick);

  console.log('\n== 4. roots baseline and per-section refresh failure notice ==');
  await EV('(function(){ if (!window.__origFetch) window.__origFetch = window.fetch; window.__failRoots = false;'
    + ' window.fetch = function(u, o){ var s = String(u && u.url ? u.url : u);'
    + ' if (window.__failRoots && s.indexOf("/api/roots") === 0) return Promise.reject(new Error("simulated roots failure"));'
    + ' return window.__origFetch.apply(this, arguments); }; return true; })()');
  await EV('(async function(){ try { spShowSec("folders"); } catch (_) {}'
    + ' try { await spSyncRestart("roots", { noRender: true }); } catch (_) {} return true; })()');
  ms = await waitFor(async () => EV('Boolean(SyncBus.specs.roots && SyncBus.specs.roots.hadData) && !!SP.foldersSig'), 8000);
  ok(ms >= 0, 'roots baseline loaded (hadData true, foldersSig present)', ms);
  const oldSig = await EV('JSON.stringify(SP.foldersSig || null)');

  await EV('window.__failRoots = true');
  await EV('(async function(){ try { await spSyncRestart("roots", { noRender: true }); } catch (_) {} return true; })()');
  ms = await waitFor(async () => EV('!!(SyncBus.specs.roots.fail && SyncBus.specs.roots.fail.msg === "simulated roots failure")'), 5000);
  ok(ms >= 0, 'roots refresh failure recorded after rejected fetch', ms);
  const rootsFailRaw = await EV('JSON.stringify((function(){ var el = document.getElementById("secNotice-folders"); var sec = document.getElementById("spFolders");'
    + ' return { hadData: !!SyncBus.specs.roots.hadData, fail: SyncBus.specs.roots.fail || null, retryAt: SyncBus.specs.roots.retryAt || 0, now: Date.now(),'
    + ' hidden: el ? el.hidden : null, kind: el ? el.dataset.kind : null, role: el ? el.getAttribute("role") : null,'
    + ' text: el ? el.textContent : "", buttons: el ? el.querySelectorAll("button").length : 0,'
    + ' inSec: !!(el && sec && sec.contains(el)), sig: SP.foldersSig || null, shell: SHELL.secState("folders") }; })())');
  const rf = JSON.parse(rootsFailRaw);
  ok(rf.hadData === true && rf.fail && rf.fail.count >= 1, 'roots spec keeps hadData and records refresh failure', rootsFailRaw);
  ok(rf.retryAt > rf.now, 'roots refresh failure schedules retryAt in the future', 'retryAt=' + rf.retryAt + ' now=' + rf.now);
  ok(rf.hidden === false && rf.kind === 'stale' && rf.role === 'status' && rf.inSec && rf.buttons === 1, 'folders section notice is visible stale status with one retry button', rootsFailRaw);
  ok(rf.text.indexOf('刷新失败, 显示的是上次数据') >= 0 && rf.text.indexOf('simulated roots failure') >= 0 && rf.text.indexOf('undefined') < 0, 'refresh failure notice names stale data and real error', rf.text);
  ok(rf.shell && rf.shell.kind === 'stale' && rf.shell.sec === 'folders', 'SHELL.secState(folders) mirrors stale notice', rootsFailRaw);
  ok(JSON.stringify(rf.sig) === oldSig, 'old foldersSig retained during refresh failure', JSON.stringify(rf.sig));

  await EV('window.__failRoots = false');
  await EV('document.querySelector("#secNotice-folders button").click()');
  ms = await waitFor(async () => EV('!SyncBus.specs.roots.fail && SyncBus.specs.roots.hadData === true'
    + ' && (!document.getElementById("secNotice-folders") || document.getElementById("secNotice-folders").hidden === true)'
    + ' && SHELL.secState("folders") === null'), 8000);
  ok(ms >= 0, 'clicking per-section retry succeeds, fail cleared and notice hidden', ms);
  const retryStateRaw = await EV('JSON.stringify((function(){ var el = document.getElementById("secNotice-folders");'
    + ' return { fail: SyncBus.specs.roots.fail || null, retryAt: SyncBus.specs.roots.retryAt || 0, hadData: !!SyncBus.specs.roots.hadData,'
    + ' hidden: el ? el.hidden : null, text: el ? el.textContent : "", hasSig: !!SP.foldersSig, shell: SHELL.secState("folders") }; })())');
  const rs = JSON.parse(retryStateRaw);
  ok(rs.fail === null && rs.retryAt === 0 && rs.hadData === true && rs.hasSig, 'roots state clean after per-section retry', retryStateRaw);
  ok(rs.hidden === true && rs.text === '' && rs.shell === null, 'per-section notice hidden and cleared after retry', retryStateRaw);

  /* Keep a visible stale notice before identity cleanup so the hide assertion below is not vacuous. */
  await EV('window.__failRoots = true');
  await EV('(async function(){ try { await spSyncRestart("roots", { noRender: true }); } catch (_) {} return true; })()');
  ms = await waitFor(async () => EV('!!(SyncBus.specs.roots.fail && SyncBus.specs.roots.fail.msg === "simulated roots failure")'
    + ' && document.getElementById("secNotice-folders") && document.getElementById("secNotice-folders").hidden === false'), 5000);
  ok(ms >= 0, 'visible stale notice established before identity cleanup', ms);
  const preClearRaw = await EV('JSON.stringify((function(){ var el = document.getElementById("secNotice-folders");'
    + ' return { hadData: !!SyncBus.specs.roots.hadData, hidden: el ? el.hidden : null, kind: el ? el.dataset.kind : null, shell: SHELL.secState("folders") }; })())');
  const pc = JSON.parse(preClearRaw);
  ok(pc.hadData === true && pc.hidden === false && pc.kind === 'stale' && pc.shell && pc.shell.kind === 'stale', 'stale notice is visible before identity cleanup', preClearRaw);

  console.log('\n== 5. identity cleanup resets hadData and hides notices; first failure uses error label ==');
  const resetRaw = await EV('(async function(){ spAuthClear(); var before = { noHad: Object.keys(SyncBus.specs).every(function(k){ var s = SyncBus.specs[k]; return !s || !Object.prototype.hasOwnProperty.call(s, "hadData"); }),'
    + ' hidden: (function(){ var el = document.getElementById("secNotice-folders"); return el ? el.hidden : true; })(), shell: SHELL.secState("folders") };'
    + ' await spLoadConfig(); before.admin = !!SP.admin; before.rootsHadAfterConfig = Object.prototype.hasOwnProperty.call(SyncBus.specs.roots, "hadData"); return JSON.stringify(before); })()');
  const ri = JSON.parse(resetRaw);
  ok(ri.noHad === true && ri.rootsHadAfterConfig === false, 'spAuthClear removes hadData from all specs', resetRaw);
  ok(ri.hidden === true && ri.shell === null, 'spAuthClear hides existing section notices', resetRaw);
  ok(ri.admin === true, 'local page reloads admin config after identity cleanup', resetRaw);

  await EV('window.__failRoots = true');
  await EV('(async function(){ try { await spSyncRestart("roots", { noRender: true }); } catch (_) {} return true; })()');
  ms = await waitFor(async () => EV('!!(SyncBus.specs.roots.fail && SyncBus.specs.roots.fail.msg === "simulated roots failure")'), 5000);
  ok(ms >= 0, 'roots first failure after identity cleanup recorded', ms);
  const firstFailRaw = await EV('JSON.stringify((function(){ var el = document.getElementById("secNotice-folders");'
    + ' return { hasHad: Object.prototype.hasOwnProperty.call(SyncBus.specs.roots, "hadData"), hadData: !!SyncBus.specs.roots.hadData,'
    + ' hidden: el ? el.hidden : null, kind: el ? el.dataset.kind : null, text: el ? el.textContent : "", buttons: el ? el.querySelectorAll("button").length : 0,'
    + ' shell: SHELL.secState("folders") }; })())');
  const ff = JSON.parse(firstFailRaw);
  ok(ff.hasHad === false && ff.hadData === false, 'first failure after identity cleanup has no hadData', firstFailRaw);
  ok(ff.hidden === false && ff.kind === 'error' && ff.buttons === 1, 'first failure uses error notice with one retry button', firstFailRaw);
  ok(ff.text.indexOf('加载失败') >= 0 && ff.text.indexOf('刷新失败') < 0 && ff.text.indexOf('simulated roots failure') >= 0 && ff.text.indexOf('undefined') < 0, 'first failure notice uses error label and real error', ff.text);
  ok(ff.shell && ff.shell.kind === 'error' && ff.shell.sec === 'folders', 'SHELL.secState(folders) mirrors error notice', firstFailRaw);

  await EV('window.__failRoots = false');
  await EV('document.querySelector("#secNotice-folders button").click()');
  ms = await waitFor(async () => EV('!SyncBus.specs.roots.fail && SyncBus.specs.roots.hadData === true'
    + ' && (!document.getElementById("secNotice-folders") || document.getElementById("secNotice-folders").hidden === true)'), 8000);
  ok(ms >= 0, 'first-failure notice retry clears and loads real folders', ms);

  console.log('\n== 6. no page errors ==');
  const errs = await EV('JSON.stringify(window.__errs || [])');
  ok(errs === '[]', 'no uncaught page errors during scenario', errs);
} catch (e) {
  fail++;
  console.log('  XX  exception: ' + (e && e.stack ? e.stack : e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  killTree(chrome);
  killTree(server);
  await sleep(400);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
