/* T-20261218-13 (Q-10): repeatable capacity benchmark.
   Creates a synthetic media tree in a temporary directory, starts a temporary
   LanShelf instance on a random free loopback port (temp config/cache/logs),
   then measures list latency, listCache hits/misses/bytes, /api/stats memory
   and event-loop delay, and search/index counters.

   Usage:
     node tools/dev/bench-capacity.mjs [--files=8000] [--dirs=16] [--rounds=12]
     node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5
     node tools/dev/bench-capacity.mjs --json=out.json

   No account credentials are used or stored: requests are loopback same-origin
   with an Origin header equal to the instance origin (trusted local page
   principal), which exercises exactly the same local path as a local browser.
   All data lives in a temp directory removed at the end unless --keep. */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const hit = argv.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.slice(k.length + 3) : d;
};
const FILES = Math.max(100, Number(arg('files', '8000')));
const DIRS = Math.max(1, Number(arg('dirs', '16')));
const ROUNDS = Math.max(1, Number(arg('rounds', '12')));
const KEEP = argv.includes('--keep');
const JSON_OUT = arg('json', '');

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', () => resolve(0));
  });
}
const pct = (arr, p) => {
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1))];
};
const ms = (arr) => ({
  n: arr.length,
  min: Math.round(Math.min(...arr) * 10) / 10,
  p50: Math.round(pct(arr, 50) * 10) / 10,
  p95: Math.round(pct(arr, 95) * 10) / 10,
  max: Math.round(Math.max(...arr) * 10) / 10,
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-bench-'));
const browse = path.join(tmp, 'browse');
const big = path.join(browse, 'big');
const ROOT_REL = path.basename(browse) + '/big';
const data = path.join(tmp, 'data');
const cache = path.join(tmp, 'cache');
const logs = path.join(tmp, 'logs');
for (const d of [browse, big, data, cache, logs]) fs.mkdirSync(d, { recursive: true });

console.log(`[bench] creating ${FILES} files in ${DIRS} subdirs under ${big}`);
const tGen = Date.now();
const perDir = Math.ceil(FILES / DIRS);
let created = 0;
for (let d = 0; d < DIRS && created < FILES; d++) {
  const sub = path.join(big, 'd' + String(d).padStart(2, '0'));
  fs.mkdirSync(sub, { recursive: true });
  for (let i = 0; i < perDir && created < FILES; i++) {
    const name = 'video_' + String(i).padStart(5, '0') + '.mp4';
    fs.writeFileSync(path.join(sub, name), 'x');   // placeholder bytes; listing does not decode media
    created++;
  }
}
console.log(`[bench] generated ${created} files in ${Date.now() - tGen}ms`);

const port = await freePort();
if (!port) { console.log('[bench] no free port'); process.exit(1); }
const outFd = fs.openSync(path.join(logs, 'server.out.log'), 'a');
const errFd = fs.openSync(path.join(logs, 'server.err.log'), 'a');
const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env: {
    ...process.env, PORT: String(port), LANSHELF_DATA: data, LANSHELF_CACHE: cache,
    LANSHELF_LOG_DIR: logs, BROWSE_ROOT: browse, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
  },
  stdio: ['ignore', outFd, errFd],
});
const origin = 'http://127.0.0.1:' + port;
const base = origin + '/';
const headers = { Origin: origin, Referer: origin + '/', 'Sec-Fetch-Site': 'same-origin' };

async function get(p) {
  const t0 = performance.now();
  const r = await fetch(base.replace(/\/$/, '') + p, { headers, signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  return { status: r.status, ms: performance.now() - t0, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

let up = false;
for (let i = 0; i < 80 && !up; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try { const r = await fetch(base, { headers, signal: AbortSignal.timeout(1500) }); up = r.status < 500; } catch { up = false; }
}
if (!up) {
  console.log('[bench] server failed to start; see ' + path.join(logs, 'server.err.log'));
  try { proc.kill(); } catch {}
  process.exit(1);
}

const report = {
  env: { node: process.version, platform: os.platform() + ' ' + os.release(), cpus: os.cpus().length, memMB: Math.round(os.totalmem() / 1048576) },
  files: created, dirs: DIRS, port,
};
try {
  const statsBefore = await get('/api/stats');
  report.statsBefore = {
    status: statsBefore.status,
    listCache: statsBefore.json && statsBefore.json.cacheBytes ? statsBefore.json.cacheBytes.listCache : null,
    listCacheEntries: statsBefore.json && statsBefore.json.listCache,
    memory: statsBefore.json && statsBefore.json.memory,
    eventLoop: statsBefore.json && statsBefore.json.eventLoop,
  };

  const listLat = [];
  let listOk = 0, listTruncated = 0, listStatus = 0, listErr = '';
  for (let i = 0; i < ROUNDS; i++) {
    const r = await get('/api/list?dir=' + encodeURIComponent(ROOT_REL));
    listLat.push(r.ms);
    if (r.status === 200) { listOk++; if (r.json && r.json.truncated) listTruncated++; } else if (!listStatus) { listStatus = r.status; listErr = r.json && (r.json.error || r.json.message) || ''; }
  }
  report.listBig = { ok: listOk, rounds: ROUNDS, truncatedRuns: listTruncated, status: listStatus, error: listErr, latencyMs: ms(listLat) };

  const subLat = [];
  let subOk = 0;
  for (let d = 0; d < Math.min(DIRS, ROUNDS); d++) {
    const r = await get('/api/list?dir=' + encodeURIComponent(ROOT_REL + '/d' + String(d).padStart(2, '0')));
    subLat.push(r.ms);
    if (r.status === 200) subOk++;
  }
  report.listSub = { ok: subOk, latencyMs: ms(subLat) };

  const searchLat = [];
  let searchOk = 0;
  for (let i = 0; i < Math.min(ROUNDS, 8); i++) {
    const r = await get('/api/search?q=video&scope=dir&dir=' + encodeURIComponent(ROOT_REL) + '&limit=100');
    searchLat.push(r.ms);
    if (r.status === 200) searchOk++;
  }
  report.search = { ok: searchOk, latencyMs: ms(searchLat) };

  const statsAfter = await get('/api/stats');
  report.statsAfter = {
    status: statsAfter.status,
    listCache: statsAfter.json && statsAfter.json.cacheBytes ? statsAfter.json.cacheBytes.listCache : null,
    listCacheEntries: statsAfter.json && statsAfter.json.listCache,
    memory: statsAfter.json && statsAfter.json.memory,
    eventLoop: statsAfter.json && statsAfter.json.eventLoop,
    search: statsAfter.json && statsAfter.json.search,
  };
} finally {
  try { await fetch(base + 'api/shutdown', { method: 'POST', headers: { ...headers, 'x-local-token': '' } }); } catch {}
  try { proc.kill(); } catch {}
  await new Promise((r) => { if (proc.exitCode !== null) return r(); proc.once('exit', r); setTimeout(r, 3000).unref(); });
}

console.log('\n[bench] report');
console.log(JSON.stringify(report, null, 2));
if (JSON_OUT) {
  fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[bench] wrote ' + JSON_OUT);
}
if (!KEEP) {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
  catch (e) { console.log('[bench] temp cleanup failed: ' + e.message + ' (' + tmp + ')'); }
} else {
  console.log('[bench] kept ' + tmp);
}
process.exit(0);


