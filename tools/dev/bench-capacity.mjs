/* T-20261218-13 (Q-10): repeatable capacity benchmark.
   Creates a synthetic media tree in a temporary directory, starts a temporary
   LanShelf instance on a random free loopback port (temp config/cache/logs),
   then measures list latency, listCache hits/misses/bytes, /api/stats memory
   and event-loop delay, and search/index counters.

   Usage:
     node tools/dev/bench-capacity.mjs [--files=8000] [--dirs=16] [--rounds=12]
     node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5
     node tools/dev/bench-capacity.mjs --json=out.json
     Slow/network-disk runs can raise --reqtimeout=<ms> (default 30000) and
     skip the reindex/concurrent stage with --reindex=0.

   No account credentials are used or stored: requests are loopback same-origin
   with an Origin header equal to the instance origin (trusted local page
   principal), which exercises exactly the same local path as a local browser.
   All data lives in a temp directory removed at the end unless --keep. */

import { spawn, spawnSync } from 'node:child_process';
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
const CONCURRENT = Math.max(1, Number(arg('concurrent', '4')));
const PLAY = arg('play', '1') !== '0';
const SCAN_TIMEOUT_MS = Math.max(30000, Number(arg('scantimeout', '600000')));
const REQ_TIMEOUT_MS = Math.max(1000, Number(arg('reqtimeout', '30000')));
const REINDEX = arg('reindex', '1') !== '0';
const RSS_WARN = arg('rsswarn', '');
const RSS_ACTION = arg('rssaction', '');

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
    ...(RSS_WARN ? { LANSHELF_RSS_WARN_MB: RSS_WARN } : {}),
    ...(RSS_ACTION ? { LANSHELF_RSS_ACTION_MB: RSS_ACTION } : {}),
  },
  stdio: ['ignore', outFd, errFd],
});
const origin = 'http://127.0.0.1:' + port;
const base = origin + '/';
const headers = { Origin: origin, Referer: origin + '/', 'Sec-Fetch-Site': 'same-origin' };

async function get(p) {
  const t0 = performance.now();
  const r = await fetch(base.replace(/\/$/, '') + p, { headers, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
  const text = await r.text();
  return { status: r.status, ms: performance.now() - t0, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

async function post(p, obj) {
  const t0 = performance.now();
  try {
    const r = await fetch(base.replace(/\/$/, '') + p, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(obj || {}),
      signal: AbortSignal.timeout(REQ_TIMEOUT_MS),
    });
    const text = await r.text();
    return { status: r.status, ms: performance.now() - t0, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  } catch (e) { return { status: 0, ms: performance.now() - t0, json: null, error: String(e) }; }
}

/* Q-10 E3/E4: wait until the (async) index scan is done and the index is ready.
   Polls /api/searchcfg (status.scanning/ready/indexLoaded/indexed/indexScanMs). */
async function waitIndexReady(timeoutMs) {
  const t0 = Date.now();
  let last = null;
  let sawScanning = false;
  let idleNotReady = 0;
  while (Date.now() - t0 < timeoutMs) {
    const r = await get('/api/searchcfg');
    const st = r.json && r.json.status;
    last = st || null;
    if (st && st.scanning === true) sawScanning = true;
    if (st && st.scanning === false && st.indexLoaded === true && st.ready === true && st.indexed >= created) {
      return { ok: true, waitMs: Date.now() - t0, status: st };
    }
    /* A scan aborted by the RSS action guard (or another abort) never becomes ready. Stop waiting
       once a scan was observed and has ended without the normal ready condition. */
    if (sawScanning && st && st.scanning === false) {
      return { ok: false, stopped: true, waitMs: Date.now() - t0, status: st };
    }
    /* If the scan aborted before our first poll (very low RSS thresholds), it never becomes ready
       either. Require a few settled polls so the brief pre-scan window is not mistaken for abort. */
    if (st && st.scanning === false && st.ready !== true) {
      idleNotReady++;
      if (idleNotReady >= 3) return { ok: false, stopped: true, waitMs: Date.now() - t0, status: st };
    } else {
      idleNotReady = 0;
    }
    await new Promise((r2) => setTimeout(r2, 200));
  }
  return { ok: false, waitMs: Date.now() - t0, status: last };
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
  options: { reqTimeoutMs: REQ_TIMEOUT_MS, reindex: REINDEX },
  rssBudgetOverride: { warnMB: RSS_WARN || 'default(384)', actionMB: RSS_ACTION || 'default(512)' },
};
try {
  const scan0 = await waitIndexReady(SCAN_TIMEOUT_MS);
  report.indexScan = {
    ok: scan0.ok, aborted: !!scan0.stopped, waitMs: scan0.waitMs,
    indexed: scan0.status && scan0.status.indexed, dirs: scan0.status && scan0.status.dirs,
    scanMs: scan0.status && scan0.status.indexScanMs, indexBytes: scan0.status && scan0.status.indexBytes,
    hitLimit: scan0.status && scan0.status.hitLimit,
  };
  const statsBefore = await get('/api/stats');
  report.statsBefore = {
    status: statsBefore.status,
    listCache: statsBefore.json && statsBefore.json.cacheBytes ? statsBefore.json.cacheBytes.listCache : null,
    listCacheEntries: statsBefore.json && statsBefore.json.listCache,
    memory: statsBefore.json && statsBefore.json.memory,
    eventLoop: statsBefore.json && statsBefore.json.eventLoop,
    search: statsBefore.json && statsBefore.json.search,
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

  /* ---- Q-10 E4: reindex (background scan) while concurrent requests + playback remux run ---- */
  if (REINDEX) {
    const ffmpegOk = (() => { try { return spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 5000 }).status === 0; } catch { return false; } })();
    const playRels = [];
    if (PLAY && ffmpegOk) {
      for (const name of ['bench_play_a.mkv', 'bench_play_b.mkv']) {
        const f = path.join(browse, name);
        const g = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=0.3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f], { encoding: 'utf8', timeout: 30000 });
        if (g.status === 0 && fs.existsSync(f) && fs.statSync(f).size > 0) playRels.push(path.basename(browse) + '/' + name);
      }
    }
    report.playFixture = { ffmpeg: ffmpegOk, files: playRels.length };
    const reindexResp = await post('/api/searchcfg', { action: 'reindex' });
    report.reindex = { status: reindexResp.status, removed: reindexResp.json && reindexResp.json.removed };
    const during = [];
    let duringFail = 0, scanRunningSeen = 0, rounds = 0;
    const duringStatus = {};
    const paths = [
      '/api/list?dir=' + encodeURIComponent(ROOT_REL),
      '/api/search?q=video&scope=dir&dir=' + encodeURIComponent(ROOT_REL) + '&limit=100',
      '/api/stats',
      '/api/search?q=video&limit=500',
    ];
    /* 播放计时与轮询在发起后立刻并行进行: startMs = POST /api/play/start 耗时,
       readyMs = 从发起 POST 到第一次看到 ready 的墙钟耗时 (与并发请求循环同时进行). */
    const playT0 = Date.now();
    const playPromises = playRels.map(async (rel) => {
      const st0 = performance.now();
      const r = await post('/api/play/start?rel=' + encodeURIComponent(rel) + '&retry=1', {});
      const startMs = performance.now() - st0;
      let ready = !!(r.json && r.json.ready);
      let err = (r.json && (r.json.error || r.json.refuseReason)) || '';
      let readyMs = ready ? Math.round(performance.now() - st0) : 0;
      const deadline = Date.now() + Math.max(60000, REQ_TIMEOUT_MS);
      while (!ready && !err && Date.now() < deadline) {
        await new Promise((r2) => setTimeout(r2, 100));
        const s = await get('/api/play/status?rel=' + encodeURIComponent(rel));
        const j = s.json || {};
        if (j.ready) { ready = true; readyMs = Math.round(performance.now() - st0); break; }
        if (j.error || j.refused || j.cancelled) { err = j.error || j.refuseReason || 'cancelled'; break; }
        if (s.status !== 200) { err = 'status ' + s.status; break; }
      }
      return { rel, startStatus: r.status, startMs: Math.round(startMs * 10) / 10, ready, error: err, readyMs, finishedAtMs: Date.now() - playT0 };
    });
    const scanEnd = Date.now() + Math.min(SCAN_TIMEOUT_MS, 600000);
    while (Date.now() < scanEnd) {
      const cfgR = await get('/api/searchcfg');
      const st = cfgR.json && cfgR.json.status;
      if (!st || st.scanning === false) break;
      scanRunningSeen++;
      /* 每轮并发发起 CONCURRENT 个请求 (4 种路径按轮次轮换), 直到扫描真正结束 (不再按固定轮数提前停). */
      const batchPaths = Array.from({ length: CONCURRENT }, (_, j) => paths[(rounds * CONCURRENT + j) % paths.length]);
      const batch = await Promise.all(batchPaths.map((p) => get(p).catch((e) => ({ status: 0, ms: 0, err: String(e) }))));
      for (let i = 0; i < batch.length; i++) {
        const r = batch[i];
        during.push(r.ms || 0);
        const k = batchPaths[i].split('?')[0] + ':' + r.status;
        duringStatus[k] = (duringStatus[k] || 0) + 1;
        if (r.status !== 200) duringFail++;
      }
      rounds++;
      await new Promise((r2) => setTimeout(r2, 30));
      if (rounds > 200000) break;
    }
    const plays = await Promise.all(playPromises);
    const scanAfter = await waitIndexReady(SCAN_TIMEOUT_MS);
    report.concurrentDuringScan = {
      concurrent: CONCURRENT, rounds, requests: during.length, failed: duringFail,
      scanRunningObserved: scanRunningSeen, statusCounts: duringStatus,
      latencyMs: during.length ? ms(during) : null,
    };
    report.playbackDuringScan = plays;
    report.reindexScan = {
      ok: scanAfter.ok, waitMs: scanAfter.waitMs,
      scanMs: scanAfter.status && scanAfter.status.indexScanMs,
      indexed: scanAfter.status && scanAfter.status.indexed,
    };
    const statsFinal = await get('/api/stats');
    report.statsFinal = {
      memory: statsFinal.json && statsFinal.json.memory,
      eventLoop: statsFinal.json && statsFinal.json.eventLoop,
      search: statsFinal.json && statsFinal.json.search,
    };
  } else {
    report.reindex = null;
    report.reindexScan = { skipped: true };
    report.concurrentDuringScan = { skipped: true };
    report.playbackDuringScan = [];
    report.statsFinal = report.statsAfter;
  }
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
