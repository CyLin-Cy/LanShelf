/* T-20261224-06: navigating back to the parent folder must not wait behind thumbnail requests.
   Uses a temporary server instance with a small media tree (B/C, 30 tiny PNGs) plus a local
   delaying proxy that holds every /api/thumb response for 500ms. The proxy makes the browser's
   per-origin HTTP/1.1 connection pressure deterministic without needing huge fixtures or sharp.
   Headless Chrome via CDP:
     1) B -> C loads the folder and starts loading C's thumbnails;
     2) while at least 6 /api/thumb requests are in flight, history.back() goes to B;
     3) back navigation and the /api/list fetch must complete quickly (load() cancels the old
        grid's in-flight media requests so /api/list does not queue behind them).
   Without cancelListMedia() in load(), the list fetch waits for the delayed thumbnail responses.
   Usage: node test/thumbcancel.mjs */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: manual suite (node test/thumbcancel.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const REAL_PORT = Number(process.env.THUMBCANCEL_REAL_PORT || 8969);
const PORT = Number(process.env.THUMBCANCEL_PORT || 8968);
const CDP_PORT = Number(process.env.THUMBCANCEL_CDP_PORT || 9388);
const BASE = `http://127.0.0.1:${PORT}/`;
const THUMB_DELAY_MS = Number(process.env.THUMBCANCEL_DELAY_MS || 500);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
if (!CHROME) { console.log('Chrome not found, set CHROME_PATH'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra !== undefined ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-thumbcancel-'));
const MEDIA = path.join(tmp, 'media');
const B_DIR = path.join(MEDIA, 'B');
const C_DIR = path.join(B_DIR, 'C');
fs.mkdirSync(C_DIR, { recursive: true });
const B_REL = 'media/B';
const C_REL = 'media/B/C';

/* Tiny valid PNGs (same pure-Node generator style as listdims.mjs). */
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0, 0);
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * stride + 1 + x * 3;
      raw[o] = (x * 7 + y * 3) & 255;
      raw[o + 1] = (x * 5 + y * 11) & 255;
      raw[o + 2] = (x * 13 + y) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
const png = makePng(64, 48);
for (let i = 1; i <= 30; i++) fs.writeFileSync(path.join(C_DIR, String(i).padStart(2, '0') + '.png'), png);

let child = null;
let proxy = null;
let chrome = null;
let ws = null;
let profile = null;
let id = 0;
const pend = new Map();
const cmd = (method, params) => new Promise((res) => {
  const i = ++id; pend.set(i, res);
  try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
  setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 30000);
});
const EV = async (expr, awaitPromise = true) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
  if (r.timeout) return { __timeout: true };
  if (r.result && r.result.exceptionDetails) return { __err: String((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text || '').slice(0, 300) };
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const net = []; const byId = new Map();
const H = {
  'Network.requestWillBeSent'(p) {
    const e = { id: p.requestId, url: p.request.url, reqTs: p.timestamp, status: 0, doneTs: 0 };
    byId.set(p.requestId, e); net.push(e);
  },
  'Network.responseReceived'(p) { const e = byId.get(p.requestId); if (e) e.status = p.response.status; },
  'Network.loadingFinished'(p) { const e = byId.get(p.requestId); if (e) e.doneTs = p.timestamp; },
  'Network.loadingFailed'(p) { const e = byId.get(p.requestId); if (e) e.doneTs = p.timestamp; },
};
async function waitFor(expr, timeout = 20000, interval = 40) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if ((await EV(expr)) === true) return true; await sleep(interval); }
  return false;
}

/* Delay only /api/thumb; forward everything else to the real temp server. */
function startProxy() {
  return new Promise((resolve, reject) => {
    proxy = http.createServer((req, res) => {
      const delay = /^\/api\/thumb\?/.test(req.url || '') ? THUMB_DELAY_MS : 0;
      let closed = false;
      let timer = null;
      const forward = () => {
        if (closed) return;
        const up = http.request({
          host: '127.0.0.1', port: REAL_PORT, path: req.url, method: req.method, headers: req.headers,
        }, (ur) => {
          if (closed) { ur.resume(); return; }
          res.writeHead(ur.statusCode || 502, ur.headers);
          ur.pipe(res);
        });
        up.on('error', () => { if (!res.headersSent) res.writeHead(502); if (!res.writableEnded) res.end(); });
        req.on('aborted', () => { try { up.destroy(); } catch (_) {} });
        req.pipe(up);
      };
      if (delay) {
        timer = setTimeout(forward, delay);
        res.on('close', () => {
          if (res.writableEnded) return;
          closed = true;
          if (timer) clearTimeout(timer);
        });
      } else {
        forward();
      }
    });
    proxy.on('error', reject);
    proxy.listen(PORT, '127.0.0.1', resolve);
  });
}

try {
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(REAL_PORT),
      LANSHELF_DATA: path.join(tmp, 'data'),
      LANSHELF_CACHE: path.join(tmp, 'cache'),
      LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
      BROWSE_ROOT: MEDIA,
      SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOut = '';
  child.stdout.on('data', (d) => { serverOut += d; });
  child.stderr.on('data', (d) => { serverOut += d; });
  let up = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { const r = await fetch(`http://127.0.0.1:${REAL_PORT}/api/list?dir=`, { headers: { 'Sec-Fetch-Site': 'same-origin' } }); if (r.ok) { up = true; break; } } catch (_) {}
  }
  if (!up) throw new Error('server did not start: ' + serverOut.slice(-400));
  await startProxy();

  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-thumbcancel-cdp-'));
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1313,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 50 && !targets; i++) {
    await sleep(300);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  const page = targets && targets.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome did not start');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); return; }
    if (m.method && H[m.method]) { try { H[m.method](m.params || {}); } catch (_) {} }
  });
  await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Network.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__fetches=[]; const __f=window.fetch; window.fetch=function(...a){const u=typeof a[0]==="string"?a[0]:(a[0]&&a[0].url)||"";const t0=performance.now();const rec={u,t0,t1:0,status:0};window.__fetches.push(rec);const p=__f.apply(this,a);p.then(r=>{rec.t1=performance.now();rec.status=r.status;},()=>{rec.t1=performance.now();});return p;};' });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1313, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.navigate', { url: BASE });
  if (!await waitFor('document.readyState === "complete" && typeof load === "function" && !!(state && state.cfg)')) throw new Error('page not ready');
  await sleep(400);
  const rendered = `(document.querySelectorAll('#main .card').length > 0)`;

  await EV(`load(${JSON.stringify(B_REL)}); 1`);
  ok(await waitFor(`state.dir === ${JSON.stringify(B_REL)} && ${rendered}`), 'parent folder B loads');
  await sleep(300);
  await EV(`load(${JSON.stringify(C_REL)}); 1`);
  ok(await waitFor(`state.dir === ${JSON.stringify(C_REL)} && ${rendered}`), 'child folder C loads');
  ok(await EV(`document.querySelectorAll('#main img').length`) > 0, 'C renders image cards');

  const thumbInflight = () => net.filter((e) => /\/api\/thumb\?/.test(e.url) && !e.doneTs).length;
  let inflight = 0;
  for (let i = 0; i < 300; i++) {
    inflight = thumbInflight();
    if (inflight >= 6) break;
    await sleep(10);
  }
  ok(inflight >= 6, 'thumbnail requests are in flight before navigating back', 'inflight=' + inflight);

  await EV(`window.__backAt = performance.now(); 1`);
  const t0 = Date.now();
  await EV('history.back(); 1');
  const backOk = await waitFor(`state.dir === ${JSON.stringify(B_REL)} && ${rendered}`, 15000);
  const backMs = Date.now() - t0;
  ok(backOk, 'browser back returns to B');
  ok(backMs < 350, 'back to B completes quickly while thumbnails were loading', backMs + 'ms');
  const listFetch = await EV(`(function(){var m=window.__backAt;var out=[];for(const f of window.__fetches){if(f.t0>=m-20&&/\\/api\\/list\\?/.test(f.u))out.push({start:+(f.t0-m).toFixed(1),dur:+(f.t1-f.t0).toFixed(1),status:f.status});}return out;})()`);
  const listDur = Array.isArray(listFetch) && listFetch.length ? listFetch[0].dur : -1;
  ok(listDur >= 0 && listDur < 250, '/api/list for B is not queued behind thumbnails', JSON.stringify(listFetch));
} catch (e) {
  fail++;
  console.log('  XX  unexpected: ' + (e && e.stack || e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (proxy) proxy.close(); } catch (_) {}
  try { if (child) child.kill(); } catch (_) {}
  await sleep(400);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nthumbcancel: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
