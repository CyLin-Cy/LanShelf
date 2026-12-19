/* Q-10 (T-20261218-13 续): capacity metrics shown in the settings page.
   Real headless Chrome + temporary isolated server on random loopback ports.
   No real config/logs, no account credentials written to disk.

   Scenario:
     1. Load /settings as local document.
     2. Open the "search" section (spShowSec / nav click) which calls spLoadSearch.
     3. spLoadSearch fetches /api/stats and stores it on SP.search.stats.
     4. The index panel (spIdxHtml) renders "运行指标: 内存占用 X MB; 主线程延迟 P95 Y ms; 列表缓存 Z".
     5. Assert the rendered numbers equal the real /api/stats snapshot kept in SP.search.stats,
        the node-side /api/stats still exposes the same field shape, and no page errors occur.

   Usage: node test/q10ui.mjs
   Optional env: Q10UI_PORT / Q10UI_CDP / CHROME_PATH */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q10ui.mjs)');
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

async function waitFor(fn, timeout = 8000, step = 100) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) { /* navigation */ }
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(step);
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q10ui-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [], overrides: {} }, null, 2), 'utf8');

let server = null;
let chrome = null;
let ws = null;
let BASE = '';

try {
  console.log('\n== 0. environment ==');
  const PORT = Number(process.env.Q10UI_PORT || 0) || await freePort('0.0.0.0');
  const CDP_PORT = Number(process.env.Q10UI_CDP || 0) || await freePort('127.0.0.1');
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

  const nodeStats = await (await fetch(BASE + 'api/stats', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json();
  ok(nodeStats && nodeStats.memory && typeof nodeStats.memory.rssMB === 'number'
    && nodeStats.eventLoop && typeof nodeStats.eventLoop.p95Ms === 'number'
    && nodeStats.cacheBytes && typeof nodeStats.cacheBytes.listCache === 'number'
    && nodeStats.limits && typeof nodeStats.limits.listCacheBytes === 'number',
    'node-side /api/stats exposes memory/eventLoop/cacheBytes/limits numbers');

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
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); } }, 20000);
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
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];addEventListener("error",function(e){window.__errs.push(String((e&&e.message)||e));});'
      + 'addEventListener("unhandledrejection",function(e){window.__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  console.log('\n== 1. load /settings and open search section ==');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  let ms = await waitFor(async () => EV(
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && !!SP.cfg && SP.admin === true'
  ), 10000);
  ok(ms >= 0, '/settings loaded as local admin', ms);
  await EV('(function(){ var b = document.querySelector("#spNav [data-sec=\\"search\\"]"); if (b) b.click(); return !!b; })()');
  ms = await waitFor(async () => EV(
    '!!(SP.search && SP.search.stats && SP.search.stats.memory && document.getElementById("spSearchBody") && document.getElementById("spSearchBody").textContent.indexOf("运行指标") >= 0)'
  ), 10000);
  ok(ms >= 0, 'search section fetched real /api/stats and rendered 运行指标', ms);

  console.log('\n== 2. verify rendered values match the fetched stats ==');
  const info = JSON.parse(await EV(`(function(){
    var st = SP.search && SP.search.stats;
    var box = document.getElementById('spSearchBody');
    return JSON.stringify({
      rssMB: st && st.memory ? st.memory.rssMB : null,
      p95Ms: st && st.eventLoop ? st.eventLoop.p95Ms : null,
      listCache: st && st.cacheBytes ? st.cacheBytes.listCache : null,
      limits: st && st.limits ? st.limits.listCacheBytes : null,
      text: box ? box.textContent : '',
      errs: window.__errs || []
    });
  })()`));
  ok(typeof info.rssMB === 'number' && info.rssMB > 0, 'SP.search.stats.memory.rssMB is a positive real number', info.rssMB);
  ok(typeof info.p95Ms === 'number' && info.p95Ms >= 0, 'SP.search.stats.eventLoop.p95Ms is a number', info.p95Ms);
  ok(typeof info.limits === 'number' && info.limits > 0, 'SP.search.stats.limits.listCacheBytes present (real stats shape)', info.limits);
  ok(info.text.indexOf('运行指标:') >= 0, 'panel contains 运行指标 label');
  ok(info.text.indexOf('内存占用 ' + info.rssMB.toFixed(1) + ' MB') >= 0, 'panel shows memory.rssMB with one decimal', 'want 内存占用 ' + info.rssMB.toFixed(1) + ' MB');
  ok(info.text.indexOf('主线程延迟 P95 ' + info.p95Ms.toFixed(1) + ' ms') >= 0, 'panel shows eventLoop.p95Ms with one decimal', 'want 主线程延迟 P95 ' + info.p95Ms.toFixed(1) + ' ms');
  ok(info.text.indexOf('列表缓存 ') >= 0, 'panel shows list cache bytes label');
  ok(info.text.indexOf('基准') < 0 && info.text.indexOf('undefined') < 0 && info.text.indexOf('NaN') < 0, 'panel has no placeholder/NaN/undefined text', info.text.slice(0, 200));
  ok(info.errs.length === 0, 'no uncaught page errors', JSON.stringify(info.errs));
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
