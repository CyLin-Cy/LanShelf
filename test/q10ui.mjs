/* Runtime status section UI regression.
   Real headless Chrome + temporary isolated server on random loopback ports.
   No real config/logs, no account credentials written to disk.

   Scenarios:
     1. /settings shows 运行状态 between 搜索与索引 and 运行日志.
     2. The four panels render real /api/stats fields from SP.status.data.
     3. Refresh fetches fresh runtime data and updates 上次更新 without losing panel state.
     4. All collapse/expand and single panel persistence.
     5. List-cache ? note toggles by click, Enter and Space with readable state.
     6. Refresh failure keeps the last snapshot and offers retry; retry recovers.
     7. No page exceptions, undefined/NaN text or demo-only values.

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

/* 与界面口径一致的期望值格式化, 用于断言 UI 与真实快照逐项一致. */
const bytesText = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '暂无数据';
  const one = (x, unit) => (Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : x.toFixed(1)) + ' ' + unit;
  if (v >= 1073741824) return one(v / 1073741824, 'GB');
  if (v >= 1048576) return one(v / 1048576, 'MiB');
  if (v >= 1024) return Math.round(v / 1024) + ' KB';
  return v + ' B';
};
const uptimeText = (sec) => {
  let rest = Math.floor(Number(sec));
  const d = Math.floor(rest / 86400); rest -= d * 86400;
  const h = Math.floor(rest / 3600); rest -= h * 3600;
  const m = Math.floor(rest / 60); rest -= m * 60;
  const out = [];
  if (d) out.push(d + ' 天');
  if (h) out.push(h + ' 小时');
  if (m) out.push(m + ' 分');
  if (!out.length) out.push(rest + ' 秒');
  return out.join(' ');
};

const LIST_CACHE_NOTE = '缓存 /api/list 返回的目录条目信息: 名称, 路径, 类型, 大小, 修改时间, 扩展名; 视频另含是否可直接播放, 图片可能含宽高, 文件夹可能含封面.';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q10ui-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'media');
for (const d of [dataDir, cacheDir, localDir, mediaDir]) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(path.join(cacheDir, '.thumbcache'), { recursive: true });
fs.writeFileSync(path.join(mediaDir, 'alpha.txt'), 'lanshelf status fixture\n', 'utf8');
fs.writeFileSync(path.join(mediaDir, 'beta.txt'), 'second fixture entry\n', 'utf8');
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'media', path: mediaDir }], overrides: {},
}, null, 2), 'utf8');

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

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const nodeStatsRes = await fetch(BASE + 'api/stats', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  const nodeStats = await nodeStatsRes.json();
  ok(nodeStatsRes.status === 200 && nodeStats.version === pkg.version && nodeStats.port === PORT,
    'node-side /api/stats exposes real version/port', JSON.stringify({ version: nodeStats.version, port: nodeStats.port }));
  ok(nodeStats && nodeStats.memory && typeof nodeStats.memory.rssMB === 'number' && nodeStats.memory.rssMB > 0
    && nodeStats.eventLoop && typeof nodeStats.eventLoop.p95Ms === 'number'
    && nodeStats.cacheBytes && typeof nodeStats.cacheBytes.listCache === 'number'
    && nodeStats.cacheBytes && typeof nodeStats.cacheBytes.listCacheMax === 'number'
    && nodeStats.limits && typeof nodeStats.limits.listCacheBytes === 'number',
    'node-side /api/stats exposes memory/eventLoop/cacheBytes/limits numbers');
  ok(nodeStats.playQueue && typeof nodeStats.playQueue.queued === 'number' && typeof nodeStats.playQueue.active === 'number'
    && typeof nodeStats.syncClients === 'number'
    && (nodeStats.diskFree === null || typeof nodeStats.diskFree === 'number'),
    'node-side /api/stats exposes playQueue/syncClients/diskFree', JSON.stringify({ playQueue: nodeStats.playQueue, syncClients: nodeStats.syncClients, diskFree: nodeStats.diskFree }));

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

  console.log('\n== 1. navigation and real snapshot ==');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  let ms = await waitFor(async () => EV(
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && !!SP.cfg && SP.admin === true'
  ), 10000);
  ok(ms >= 0, '/settings loaded as local admin', ms);

  const navInfo = JSON.parse(await EV(`(function(){
    var btns = [].slice.call(document.querySelectorAll('#spNav button[data-sec]'));
    var secs = btns.map(function(b){ return b.dataset.sec; });
    var sb = document.querySelector('#spNav button[data-sec="status"]');
    return JSON.stringify({
      secs: secs,
      statusTitle: sb ? (sb.querySelector('.nvl')||{}).textContent : null,
      statusSub: sb ? (sb.querySelector('.nvd')||{}).textContent : null
    });
  })()`));
  ok(navInfo.secs.indexOf('status') === navInfo.secs.indexOf('search') + 1
    && navInfo.secs.indexOf('log') === navInfo.secs.indexOf('status') + 1,
    '运行状态导航位于 搜索与索引 与 运行日志 之间', JSON.stringify(navInfo.secs));
  ok(navInfo.statusTitle === '运行状态' && navInfo.statusSub === '版本 / 资源 / 队列',
    '运行状态导航标题与副标题正确', JSON.stringify([navInfo.statusTitle, navInfo.statusSub]));

  await EV(`document.querySelector('#spNav [data-sec="status"]').click(); 1`);
  ms = await waitFor(async () => EV(
    '!!(SP.status && SP.status.data && SP.status.data.version && !SP.status.busy && document.querySelectorAll("#spStatusBody .acc").length === 4)'
  ), 10000);
  ok(ms >= 0, '运行状态 fetched /api/stats and rendered four panels', ms);

  const info = JSON.parse(await EV(`(function(){
    var data = SP.status.data;
    var status = document.getElementById('spStatus');
    var body = document.getElementById('spStatusBody');
    var panels = [].slice.call(body.querySelectorAll('.acc')).map(function(p){
      var hd = p.querySelector('.hd');
      var title = hd.querySelector('span:not(.wico):not(.tri)');
      return { key: p.dataset.acc, title: title ? title.textContent.trim() : '', open: p.classList.contains('open'), bent: title ? title.getBoundingClientRect().width : 0 };
    });
    var rows = {};
    [].slice.call(body.querySelectorAll('.sp-linerow')).forEach(function(r){
      var lab = r.querySelector('.lab');
      var key = lab && lab.childNodes[0] ? String(lab.childNodes[0].textContent || '').trim() : '';
      var val = r.querySelector('.grow');
      if (key) rows[key] = val ? val.textContent.trim() : '';
    });
    var q = body.querySelector('.sp-q[data-q="spListCacheQ"]');
    var note = document.getElementById('spListCacheQ');
    var rf = document.getElementById('spStatusRefresh');
    var up = document.getElementById('spStatusUpdated');
    return JSON.stringify({
      data: data,
      updatedAt: SP.status.updatedAt,
      updatedText: up ? up.textContent : '',
      refreshText: rf ? rf.textContent : '',
      refreshDisabled: rf ? rf.disabled : null,
      refreshInHeader: !!(rf && rf.closest('.sp-sechd')),
      refreshInBody: !!(rf && body.querySelector('#spStatusRefresh')),
      updInHeader: !!(up && up.closest('.sp-sechd')),
      roTag: !!status.querySelector('.ro-tag'),
      h3n: body.querySelectorAll('h3').length,
      panelCount: panels.length,
      panels: panels,
      rows: rows,
      qOpen: q ? q.getAttribute('aria-expanded') : null,
      qHidden: note ? note.hidden : null,
      qControls: q ? q.getAttribute('aria-controls') : null,
      qLabel: q ? q.getAttribute('aria-label') : null,
      qRole: q ? q.getAttribute('role') : null,
      qTab: q ? q.getAttribute('tabindex') : null,
      qBefore: q ? !!q.previousSibling : false,
      noteText: note ? note.textContent : '',
      noteClass: note ? note.className : '',
      bodyText: body.textContent,
      statusText: status.textContent,
      accAllText: (status.querySelector('.sp-acc-all button') || {}).textContent || '',
      saved: (function(){ try { return localStorage.getItem('fb-sp-acc'); } catch (_) { return 'ERR'; } })(),
      errs: window.__errs || []
    });
  })()`));

  ok(info.panelCount === 4 && info.panels.map((p) => p.key).join(',') === 'stinfo,stres,stcache,stconn',
    'four accordion panels in order', JSON.stringify(info.panels));
  ok(info.panels.map((p) => p.title).join('|') === '程序信息|资源与响应|缓存与存储|播放与连接',
    'panel titles match 程序信息/资源与响应/缓存与存储/播放与连接', JSON.stringify(info.panels.map((p) => p.title)));
  ok(info.h3n === 0, 'no custom h3 headings inside 运行状态');
  ok(info.refreshInHeader && info.updInHeader && !info.refreshInBody && info.refreshText === '刷新',
    '刷新 and 上次更新 are in the title bar', JSON.stringify({ rh: info.refreshInHeader, uh: info.updInHeader, rb: info.refreshInBody, t: info.refreshText }));
  ok(info.accAllText === '全部收起' && info.roTag === false, 'all-expanded toggle present and no fake readonly tag', info.accAllText);
  ok(/^上次更新 \d\d:\d\d:\d\d$/.test(info.updatedText), '上次更新 has HH:MM:SS format', info.updatedText);
  ok(info.updatedAt > 0 && info.panels.every((p) => p.open), 'all four panels open after first load', JSON.stringify(info.panels));

  const d = info.data;
  ok(d.version === nodeStats.version && d.port === PORT && d.uptime >= nodeStats.uptime,
    'SP.status.data carries real version/port/uptime from /api/stats', JSON.stringify({ version: d.version, port: d.port, uptime: d.uptime }));
  const expectedRows = {
    '程序版本': String(d.version),
    '运行时长': uptimeText(d.uptime),
    '监听端口': String(d.port),
    '内存占用': Number(d.memory.rssMB).toFixed(1) + ' MB',
    '主线程延迟': 'P95 ' + Number(d.eventLoop.p95Ms).toFixed(1) + ' ms',
    '缓存盘可用': d.diskFree === null ? '暂无数据' : bytesText(d.diskFree),
    '播放队列': Number(d.playQueue.queued) + ' 排队 / ' + Number(d.playQueue.active) + ' 运行',
    '同步连接': Number(d.syncClients) + ' 个',
  };
  const listCacheText = bytesText(d.cacheBytes.listCache) + ' / ' + (d.cacheBytes.listCacheMax > 0 ? bytesText(d.cacheBytes.listCacheMax) : '不限');
  expectedRows['列表缓存'] = listCacheText;
  for (const [label, expected] of Object.entries(expectedRows)) {
    ok(info.rows[label] === expected, '行 ' + label + ' matches real /api/stats value', JSON.stringify({ got: info.rows[label], want: expected }));
  }
  ok(info.rows['列表缓存'] && info.rows['列表缓存'].indexOf('/api/stats') < 0 && info.rows['程序信息'] === undefined,
    'rows grouped in the four panels instead of one flat block');
  ok(!/undefined|NaN/.test(info.statusText) && info.noteText === LIST_CACHE_NOTE
    && info.noteClass.indexOf('sp-qnote') >= 0 && info.qControls === 'spListCacheQ',
    'help note keeps exact ASCII copy and qnote class', JSON.stringify({ note: info.noteText, cls: info.noteClass }));
  ok(info.qRole === 'button' && info.qTab === '0' && info.qLabel === '列表缓存说明' && info.qControls === 'spListCacheQ',
    'list-cache ? has button semantics and aria wiring', JSON.stringify({ role: info.qRole, tab: info.qTab, label: info.qLabel, controls: info.qControls }));
  ok(info.qOpen === 'false' && info.qHidden === true, 'help note starts closed with aria-expanded=false and hidden=true');

  console.log('\n== 2. list-cache ? click and keyboard ==');
  await EV(`document.querySelector('#spStatusBody .sp-q[data-q="spListCacheQ"]').click(); 1`);
  let q1 = JSON.parse(await EV(`JSON.stringify({expanded: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'), hidden: document.getElementById('spListCacheQ').hidden})`));
  ok(q1.expanded === 'true' && q1.hidden === false, 'click opens ? note', JSON.stringify(q1));
  await EV(`document.querySelector('#spStatusBody .sp-q[data-q="spListCacheQ"]').click(); 1`);
  q1 = JSON.parse(await EV(`JSON.stringify({expanded: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'), hidden: document.getElementById('spListCacheQ').hidden})`));
  ok(q1.expanded === 'false' && q1.hidden === true, 'second click closes ? note', JSON.stringify(q1));

  const press = async (key, code, vk) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await cmd('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    }
    await sleep(140);
  };
  await EV(`document.querySelector('#spStatusBody .sp-q[data-q="spListCacheQ"]').focus(); 1`);
  await press('Enter', 'Enter', 13);
  q1 = JSON.parse(await EV(`JSON.stringify({expanded: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'), hidden: document.getElementById('spListCacheQ').hidden})`));
  ok(q1.expanded === 'true' && q1.hidden === false, 'Enter opens ? note', JSON.stringify(q1));
  await press(' ', 'Space', 32);
  q1 = JSON.parse(await EV(`JSON.stringify({expanded: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'), hidden: document.getElementById('spListCacheQ').hidden})`));
  ok(q1.expanded === 'false' && q1.hidden === true, 'Space closes ? note', JSON.stringify(q1));
  await press(' ', 'Space', 32);
  q1 = JSON.parse(await EV(`JSON.stringify({expanded: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'), hidden: document.getElementById('spListCacheQ').hidden})`));
  ok(q1.expanded === 'true' && q1.hidden === false, 'Space reopens ? note');
  ok((await EV(`document.activeElement === document.querySelector('#spStatusBody .sp-q')`)) === true,
    'keyboard focus stays on ? after toggling');

  console.log('\n== 3. panel toggle, fresh data and updated time ==');
  await EV(`document.querySelector('#spStatusBody .acc[data-acc="stconn"] .hd').click(); 1`);
  const single = JSON.parse(await EV(`JSON.stringify({
    open: document.querySelector('#spStatusBody .acc[data-acc="stconn"]').classList.contains('open'),
    aria: document.querySelector('#spStatusBody .acc[data-acc="stconn"] .hd').getAttribute('aria-expanded'),
    saved: localStorage.getItem('fb-sp-acc')
  })`));
  ok(single.open === false && single.aria === 'false' && /"stconn":false/.test(single.saved || ''),
    'single panel collapse updates class/aria/localStorage', JSON.stringify(single));

  const beforeCache = Number(d.cacheBytes.listCache);
  const listRes = await fetch(BASE + 'api/list?dir=media', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  const listJson = await listRes.json().catch(() => null);
  ok(listRes.status === 200 && listJson && Array.isArray(listJson.entries) && listJson.entries.length >= 2,
    'real /api/list request populates the list cache before refresh', listRes.status);
  const nodeAfterList = await (await fetch(BASE + 'api/stats', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json();
  ok(nodeAfterList.cacheBytes.listCache > beforeCache, 'node-side list cache bytes increased after /api/list',
    JSON.stringify({ before: beforeCache, after: nodeAfterList.cacheBytes.listCache }));

  await sleep(1100);
  const oldUpdated = info.updatedAt;
  const oldLabel = info.updatedText;
  await EV(`document.getElementById('spStatusRefresh').click(); 1`);
  ms = await waitFor(async () => EV(
    '!!(SP.status && !SP.status.busy && SP.status.updatedAt > ' + oldUpdated
      + ' && SP.status.data && Number(SP.status.data.cacheBytes.listCache) > ' + beforeCache + ')'
  ), 10000);
  ok(ms >= 0, '刷新 fetched a fresh /api/stats snapshot', ms);

  const info2 = JSON.parse(await EV(`(function(){
    var data = SP.status.data;
    var body = document.getElementById('spStatusBody');
    var panels = [].slice.call(body.querySelectorAll('.acc')).map(function(p){ return { key:p.dataset.acc, open:p.classList.contains('open') }; });
    var rows = {};
    [].slice.call(body.querySelectorAll('.sp-linerow')).forEach(function(r){
      var lab = r.querySelector('.lab');
      var key = lab && lab.childNodes[0] ? String(lab.childNodes[0].textContent || '').trim() : '';
      var val = r.querySelector('.grow');
      if (key) rows[key] = val ? val.textContent.trim() : '';
    });
    var q = body.querySelector('.sp-q[data-q="spListCacheQ"]');
    var note = document.getElementById('spListCacheQ');
    return JSON.stringify({ data:data, rows:rows, panels:panels, updatedAt: SP.status.updatedAt,
      updatedText: document.getElementById('spStatusUpdated').textContent,
      qOpen: q ? q.getAttribute('aria-expanded') : null, qHidden: note ? note.hidden : null,
      refreshText: document.getElementById('spStatusRefresh').textContent,
      refreshDisabled: document.getElementById('spStatusRefresh').disabled,
      errs: window.__errs || [] });
  })()`));
  ok(info2.data.cacheBytes.listCache > beforeCache, 'refreshed snapshot has increased listCache bytes',
    JSON.stringify({ before: beforeCache, after: info2.data.cacheBytes.listCache }));
  ok(info2.updatedAt > oldUpdated && info2.updatedText !== oldLabel && /^上次更新 \d\d:\d\d:\d\d$/.test(info2.updatedText),
    '上次更新 time moved forward after refresh', JSON.stringify({ before: oldLabel, after: info2.updatedText }));
  ok(info2.rows['列表缓存'] === bytesText(info2.data.cacheBytes.listCache) + ' / '
      + (info2.data.cacheBytes.listCacheMax > 0 ? bytesText(info2.data.cacheBytes.listCacheMax) : '不限'),
    '列表缓存 row reflects the refreshed runtime value', JSON.stringify({ got: info2.rows['列表缓存'], data: info2.data.cacheBytes }));
  ok(info2.rows['列表缓存'] !== info.rows['列表缓存'], '列表缓存 row visibly changed after real cache activity');
  ok(info2.panels.filter((p) => p.open).length === 3
    && info2.panels.find((p) => p.key === 'stconn').open === false,
    'refresh keeps single panel collapse state', JSON.stringify(info2.panels));
  ok(info2.qOpen === 'true' && info2.qHidden === false, 'refresh keeps the open ? note state', JSON.stringify({ qOpen: info2.qOpen, qHidden: info2.qHidden }));
  ok(info2.refreshText === '刷新' && info2.refreshDisabled === false, 'refresh button returns to enabled 刷新');

  console.log('\n== 4. all collapse/expand and section revisit ==');
  await EV(`document.querySelector('#spStatus .sp-acc-all button').click(); 1`);
  let all1 = JSON.parse(await EV(`JSON.stringify({
    open: [].slice.call(document.querySelectorAll('#spStatusBody .acc')).map(function(p){ return p.classList.contains('open'); }),
    aria: [].slice.call(document.querySelectorAll('#spStatusBody .acc .hd')).map(function(h){ return h.getAttribute('aria-expanded'); }),
    text: (document.querySelector('#spStatus .sp-acc-all button')||{}).textContent || ''
  })`));
  ok(all1.open.every(Boolean) && all1.aria.every((v) => v === 'true') && all1.text === '全部收起',
    '全部展开 expands all four when one is closed', JSON.stringify(all1));
  await EV(`document.querySelector('#spStatus .sp-acc-all button').click(); 1`);
  let all2 = JSON.parse(await EV(`JSON.stringify({
    open: [].slice.call(document.querySelectorAll('#spStatusBody .acc')).map(function(p){ return p.classList.contains('open'); }),
    aria: [].slice.call(document.querySelectorAll('#spStatusBody .acc .hd')).map(function(h){ return h.getAttribute('aria-expanded'); }),
    text: (document.querySelector('#spStatus .sp-acc-all button')||{}).textContent || '',
    saved: localStorage.getItem('fb-sp-acc')
  })`));
  ok(all2.open.every((v) => !v) && all2.aria.every((v) => v === 'false') && all2.text === '全部展开',
    '全部收起 collapses all four and flips button text', JSON.stringify(all2));
  ok(/"stinfo":false/.test(all2.saved || '') && /"stres":false/.test(all2.saved || '')
    && /"stcache":false/.test(all2.saved || '') && /"stconn":false/.test(all2.saved || ''),
    'all collapsed state is persisted under its four registered keys', all2.saved);

  await EV(`document.querySelector('#spStatusBody .acc[data-acc="stcache"] .hd').click(); 1`);
  const reopened = JSON.parse(await EV(`JSON.stringify({
    open: [].slice.call(document.querySelectorAll('#spStatusBody .acc')).filter(function(p){ return p.classList.contains('open'); }).map(function(p){ return p.dataset.acc; }),
    qOpen: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'),
    qHidden: document.getElementById('spListCacheQ').hidden
  })`));
  ok(reopened.open.join(',') === 'stcache', 'single panel opens independently after all collapse', JSON.stringify(reopened));

  await EV(`document.querySelector('#spNav [data-sec="search"]').click(); 1`);
  await sleep(500);
  await EV(`document.querySelector('#spNav [data-sec="status"]').click(); 1`);
  ms = await waitFor(async () => EV(
    '!!(SP.status && !SP.status.busy && document.querySelectorAll("#spStatusBody .acc").length === 4)'
  ), 10000);
  const revisit = JSON.parse(await EV(`JSON.stringify({
    open: [].slice.call(document.querySelectorAll('#spStatusBody .acc')).filter(function(p){ return p.classList.contains('open'); }).map(function(p){ return p.dataset.acc; }),
    qOpen: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'),
    qHidden: document.getElementById('spListCacheQ').hidden,
    rows: [].slice.call(document.querySelectorAll('#spStatusBody .sp-linerow')).length
  })`));
  ok(ms >= 0 && revisit.open.join(',') === 'stcache' && revisit.rows === 9,
    're-entering 运行状态 restores collapsed panel state and renders rows', JSON.stringify(revisit));
  ok(revisit.qOpen === 'true' && revisit.qHidden === false,
    're-entering keeps the open ? note aligned with aria', JSON.stringify(revisit));

  console.log('\n== 5. refresh failure keeps last snapshot and retry recovers ==');
  const failBefore = JSON.parse(await EV(`JSON.stringify({
    data: SP.status.data, updatedAt: SP.status.updatedAt,
    updatedText: document.getElementById('spStatusUpdated').textContent,
    qOpen: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'),
    rows: [].slice.call(document.querySelectorAll('#spStatusBody .sp-linerow')).length
  })`));
  await EV(`(function(){
    window.__lsOrigFetch = window.fetch;
    window.fetch = function(u, o){
      if (String(u).indexOf('/api/stats') === 0) return Promise.reject(new Error('模拟网络失败'));
      return window.__lsOrigFetch.apply(this, arguments);
    };
    return 1;
  })()`);
  await sleep(1100);
  await EV(`document.getElementById('spStatusRefresh').click(); 1`);
  ms = await waitFor(async () => EV(
    '!!(SP.status && !SP.status.busy && !!(function(){ var n = document.getElementById("secNotice-status"); return n && !n.hidden && /刷新失败/.test(n.textContent); })())'
  ), 10000);
  const failAfter = JSON.parse(await EV(`JSON.stringify({
    data: SP.status.data, updatedAt: SP.status.updatedAt,
    updatedText: document.getElementById('spStatusUpdated').textContent,
    qOpen: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'),
    qHidden: document.getElementById('spListCacheQ').hidden,
    rows: [].slice.call(document.querySelectorAll('#spStatusBody .sp-linerow')).length,
    notice: (document.getElementById('secNotice-status')||{}).textContent || '',
    retryBtn: !!(document.querySelector('#secNotice-status button')),
    refreshText: document.getElementById('spStatusRefresh').textContent,
    refreshDisabled: document.getElementById('spStatusRefresh').disabled,
    errs: window.__errs || []
  })`));
  ok(ms >= 0 && failAfter.notice.indexOf('刷新失败') >= 0 && failAfter.notice.indexOf('重试') >= 0 && failAfter.retryBtn,
    'refresh failure shows stale notice with 重试', JSON.stringify({ notice: failAfter.notice, retryBtn: failAfter.retryBtn }));
  ok(JSON.stringify(failAfter.data) === JSON.stringify(failBefore.data)
    && failAfter.updatedAt === failBefore.updatedAt && failAfter.updatedText === failBefore.updatedText,
    'refresh failure keeps the last successful snapshot and timestamp unchanged',
    JSON.stringify({ before: failBefore.updatedAt, after: failAfter.updatedAt }));
  ok(failAfter.rows === 9 && failAfter.qOpen === 'true' && failAfter.qHidden === false
    && failAfter.refreshText === '刷新' && failAfter.refreshDisabled === false,
    'failed refresh keeps rows, open help note and enabled 刷新 button', JSON.stringify(failAfter));

  await EV(`window.fetch = window.__lsOrigFetch; delete window.__lsOrigFetch; 1`);
  await EV(`document.querySelector('#secNotice-status button').click(); 1`);
  ms = await waitFor(async () => EV(
    '!!(SP.status && !SP.status.busy && SP.status.updatedAt > ' + failBefore.updatedAt
      + ' && (function(){ var n = document.getElementById("secNotice-status"); return !n || n.hidden; })())'
  ), 10000);
  const recovered = JSON.parse(await EV(`JSON.stringify({
    updatedAt: SP.status.updatedAt,
    updatedText: document.getElementById('spStatusUpdated').textContent,
    rows: [].slice.call(document.querySelectorAll('#spStatusBody .sp-linerow')).length,
    qOpen: document.querySelector('#spStatusBody .sp-q').getAttribute('aria-expanded'),
    qHidden: document.getElementById('spListCacheQ').hidden,
    errs: window.__errs || []
  })`));
  ok(ms >= 0 && recovered.updatedAt > failBefore.updatedAt
    && /^上次更新 \d\d:\d\d:\d\d$/.test(recovered.updatedText),
    '重试 recovers with a fresh snapshot and updated timestamp', JSON.stringify(recovered));
  ok(recovered.rows === 9 && recovered.qOpen === 'true' && recovered.qHidden === false,
    'recovery keeps all rows and open help note', JSON.stringify(recovered));

  console.log('\n== 6. diagnostics ==');
  const diag = JSON.parse(await EV(`JSON.stringify({
    errs: window.__errs || [],
    statusText: document.getElementById('spStatus').textContent,
    activeSecs: [].slice.call(document.querySelectorAll('.sp-sec:not([hidden])')).map(function(s){ return s.id; }),
    width: document.getElementById('spStatus').getBoundingClientRect().width
  })`));
  ok(diag.errs.length === 0, 'no uncaught page errors', JSON.stringify(diag.errs));
  ok(!/undefined|NaN/.test(diag.statusText), 'rendered status has no undefined/NaN', diag.statusText.slice(0, 200));
  ok(diag.activeSecs.join(',') === 'spStatus', 'only 运行状态 is visible after test', JSON.stringify(diag.activeSecs));
  ok(diag.width > 0 && diag.width <= 620, '运行状态 uses the settings content width', diag.width);

  // Capture a desktop screenshot for manual review when Q10UI_SHOT is set.
  if (process.env.Q10UI_SHOT) {
    const shot = await cmd('Page.captureScreenshot', { format: 'png' });
    if (shot.result && shot.result.data) {
      fs.writeFileSync(process.env.Q10UI_SHOT, Buffer.from(shot.result.data, 'base64'));
      console.log('  screenshot saved: ' + process.env.Q10UI_SHOT);
    }
  }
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
