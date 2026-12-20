/* T-20261218-13 (Q-10 E4): long-running multi-stream playback benchmark.
   Creates a temporary isolated LanShelf instance (data/cache/logs/localappdata), starts N
   concurrent /api/play/start jobs on long synthetic MKV fixtures that force software
   libx264 transcoding, samples /api/play/status, /api/play/jobs and /api/stats, optionally
   cancels/restarts one stream, then requests graceful /api/shutdown with the temp token.

   Usage:
     node tools/dev/bench-longplay.mjs --streams=4 --source-minutes=60 --hold-minutes=30
     node tools/dev/bench-longplay.mjs --json=out.json --keep --media=D:\path\media
     node tools/dev/bench-longplay.mjs --streams=2 --source-minutes=1 --hold-minutes=0.1

   No real accounts or credentials are used: requests are loopback same-origin with the
   local page principal. The temp instance token stays in the temp LOCALAPPDATA directory. */

import { spawn, execFileSync } from 'node:child_process';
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
const STREAMS = Math.max(1, Math.min(8, Number(arg('streams', '4'))));
const SOURCE_MIN = Math.max(1, Number(arg('source-minutes', '60')));
const HOLD_MIN = Math.max(0.05, Number(arg('hold-minutes', '30')));
const FPS = Math.max(1, Math.min(60, Number(arg('fps', '30'))));
const HEIGHT = Math.max(120, Number(arg('height', '720')));
const WIDTH = Math.round((HEIGHT * 16 / 9) / 2) * 2;
const SAMPLE_SEC = Math.max(1, Number(arg('sample-sec', '15')));
const AFFINITY = arg('affinity', '');
const CANCEL_AT_SEC = Math.max(0, Number(arg('cancel-at', '0')));
const CANCEL_COUNT = Math.max(0, Math.min(STREAMS, Number(arg('cancel-count', '1'))));
const RESTART_AT_SEC = Math.max(0, Number(arg('restart-at', '0')));
const KEEP = argv.includes('--keep');
const JSON_OUT = arg('json', '');
const MEDIA_ARG = arg('media', '');

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', () => resolve(0));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round1 = (n) => Math.round(n * 10) / 10;

function runFfmpeg(args, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (c) => { if (err.length < 8192) err += c.toString(); });
    let done = false;
    const timer = setTimeout(() => { if (!done) { try { p.kill(); } catch {} } }, timeoutMs);
    p.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); resolve({ ok: false, ms: Date.now() - t0, error: e.message }); } });
    p.on('exit', (code, signal) => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ ok: code === 0, code, signal, ms: Date.now() - t0, error: code === 0 ? '' : err.slice(-1000) });
    });
  });
}

function countFfmpeg() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq ffmpeg.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 4000 });
      return out.split(/\r?\n/).filter((l) => /^"ffmpeg\.exe"/i.test(l)).length;
    }
    const out = execFileSync('pgrep', ['-x', 'ffmpeg'], { encoding: 'utf8', timeout: 4000 });
    return out.split(/\n/).filter(Boolean).length;
  } catch { return 0; }
}

function findTmpFiles(dir) {
  const out = [];
  const walk = (d) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tmp$/i.test(e.name)) out.push(path.relative(dir, p));
    }
  };
  walk(dir);
  return out;
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-longplay-'));
const mediaDir = MEDIA_ARG ? path.resolve(MEDIA_ARG) : path.join(temp, 'browse');
fs.mkdirSync(mediaDir, { recursive: true });
const workData = path.join(temp, 'data');
const workCache = path.join(temp, 'cache');
const workLogs = path.join(temp, 'logs');
const localAppData = path.join(temp, 'localappdata');
for (const d of [workData, workCache, workLogs, localAppData]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(workData, 'thumbs.json'), JSON.stringify({ transcoder: 'software' }, null, 2) + '\n');
const logFile = path.join(workLogs, 'server.out.log');
const errFile = path.join(workLogs, 'server.err.log');

const report = {
  env: { node: process.version, platform: os.platform() + ' ' + os.release(), cpus: os.cpus().length, memMB: Math.round(os.totalmem() / 1048576) },
  options: { streams: STREAMS, sourceMinutes: SOURCE_MIN, holdMinutes: HOLD_MIN, height: HEIGHT, width: WIDTH, fps: FPS, sampleSec: SAMPLE_SEC, cancelAtSec: CANCEL_AT_SEC, cancelCount: CANCEL_COUNT, restartAtSec: RESTART_AT_SEC, affinity: AFFINITY || null },
  fixtures: [],
};

console.log(`[longplay] preparing ${STREAMS} x ${SOURCE_MIN} min ${WIDTH}x${HEIGHT}@${FPS} mpeg4/mkv in ${mediaDir}`);
const genT0 = Date.now();
const gen = [];
for (let i = 0; i < STREAMS; i++) {
  const name = `play_long_${String(i + 1).padStart(2, '0')}_${HEIGHT}p_${FPS}fps_${SOURCE_MIN}m.mkv`;
  const file = path.join(mediaDir, name);
  gen.push({ i, name, file });
}
await Promise.all(gen.map(async (g) => {
  if (fs.existsSync(g.file) && fs.statSync(g.file).size > 1024) {
    const st = fs.statSync(g.file);
    g.genMs = 0; g.reused = true; g.sizeBytes = st.size;
    console.log(`[longplay] reuse ${g.name} (${(st.size / 1048576).toFixed(1)} MB)`);
    return;
  }
  const durSec = Math.round(SOURCE_MIN * 60);
  const t0 = Date.now();
  const r = await runFfmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc2=size=${WIDTH}x${HEIGHT}:rate=${FPS}:duration=${durSec}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=44100:duration=${durSec}`,
    '-c:v', 'mpeg4', '-b:v', '350k', '-maxrate', '500k', '-bufsize', '1000k', '-g', String(FPS * 2),
    '-c:a', 'aac', '-b:a', '32k', '-shortest', g.file,
  ], 1800000);
  g.genMs = Date.now() - t0;
  g.reused = false;
  g.ok = r.ok;
  g.error = r.error || '';
  g.sizeBytes = fs.existsSync(g.file) ? fs.statSync(g.file).size : 0;
  console.log(`[longplay] generated ${g.name} ok=${r.ok} ms=${g.genMs} size=${g.sizeBytes}`);
}));
report.generationMs = Date.now() - genT0;
report.fixtures = gen.map((g) => ({ name: g.name, reused: g.reused, ok: g.ok !== false, genMs: g.genMs, sizeBytes: g.sizeBytes, error: g.error || '' }));
if (gen.some((g) => g.ok === false)) {
  console.log('[longplay] fixture generation failed');
  if (!KEEP) { try { fs.rmSync(temp, { recursive: true, force: true }); } catch {} }
  process.exit(1);
}

/* Optional Windows CPU affinity mask for the temp server/ffmpeg children (e.g. 1 = one logical
   CPU) used to hold a long multi-stream transcode window on a fast host. Fixture generation above
   still uses all cores; only the server spawned below inherits the restricted mask. */
if (AFFINITY) {
  const mask = Number(AFFINITY);
  if (process.platform === 'win32' && Number.isInteger(mask) && mask > 0) {
    try {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
        '$p=Get-Process -Id ' + process.pid + '; $p.ProcessorAffinity=[IntPtr]' + mask + '; (Get-Process -Id ' + process.pid + ').ProcessorAffinity'],
      { encoding: 'utf8', timeout: 10000 });
      report.affinity = { requested: mask, applied: Number(String(out).trim()) || null };
    } catch (e) { report.affinity = { requested: mask, applied: null, error: String(e.message || e) }; }
  } else {
    report.affinity = { requested: AFFINITY, applied: null, error: 'only positive integer Windows affinity masks are supported' };
  }
}

const port = await freePort();
if (!port) { console.log('[longplay] no free port'); process.exit(1); }
const outFd = fs.openSync(logFile, 'a');
const errFd = fs.openSync(errFile, 'a');
const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(port),
    LANSHELF_DATA: workData,
    LANSHELF_CACHE: workCache,
    LANSHELF_LOG_DIR: workLogs,
    LOCALAPPDATA: localAppData,
    BROWSE_ROOT: mediaDir,
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
    PLAY_CONCURRENCY: String(STREAMS),
  },
  stdio: ['ignore', outFd, errFd],
});
const exited = new Promise((resolve) => proc.once('exit', (code, signal) => resolve({ code, signal })));
const origin = 'http://127.0.0.1:' + port;
const base = origin + '/';
const headers = { Origin: origin, Referer: origin + '/', 'Sec-Fetch-Site': 'same-origin' };
const rootName = path.basename(mediaDir);

async function get(p, timeoutMs = 15000) {
  const t0 = performance.now();
  try {
    const r = await fetch(origin + p, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    return { status: r.status, ms: performance.now() - t0, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  } catch (e) { return { status: 0, ms: performance.now() - t0, error: String(e), json: null }; }
}
async function post(p, obj, extraHeaders = {}, timeoutMs = 15000) {
  const t0 = performance.now();
  try {
    const r = await fetch(origin + p, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(obj || {}), signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await r.text();
    return { status: r.status, ms: performance.now() - t0, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  } catch (e) { return { status: 0, ms: performance.now() - t0, error: String(e), json: null }; }
}

let up = false;
for (let i = 0; i < 100 && !up; i++) {
  await sleep(200);
  try { const r = await fetch(base, { headers, signal: AbortSignal.timeout(1500) }); up = r.status < 500; } catch { up = false; }
}
if (!up) {
  console.log('[longplay] server failed to start');
  try { proc.kill(); } catch {}
  console.log(fs.existsSync(errFile) ? fs.readFileSync(errFile, 'utf8').slice(-2000) : '');
  process.exit(1);
}

const streams = gen.map((g) => ({ rel: rootName + '/' + g.name, name: g.name, relPath: g.rel }));
report.start = [];
const startT0 = Date.now();
for (const s of streams) {
  const r = await post('/api/play/start?rel=' + encodeURIComponent(s.rel) + '&retry=1', {});
  const j = r.json || {};
  s.initial = {
    status: r.status, ms: round1(r.ms), ready: !!j.ready, converting: !!j.converting,
    refused: !!j.refused, refuseReason: j.refuseReason || '', error: j.error || '',
    kind: j.kind || '', tier: j.tier ?? null,
  };
  report.start.push({ rel: s.rel, ...s.initial });
  await sleep(250);
}
const jobs0 = await get('/api/play/jobs');
report.initialJobs = { status: jobs0.status, active: jobs0.json && jobs0.json.active, queue: jobs0.json && jobs0.json.queue, jobCount: jobs0.json && Array.isArray(jobs0.json.jobs) ? jobs0.json.jobs.length : null };

const samples = [];
const events = [];
let cancelledRecorded = false;
let restartedRecorded = false;
const holdMs = Math.round(HOLD_MIN * 60 * 1000);
const cancelMs = CANCEL_AT_SEC * 1000;
const restartMs = RESTART_AT_SEC * 1000;
const loopT0 = Date.now();
let lastSampleAt = -1e9;

async function takeSample(extra) {
  const t = Math.round((Date.now() - loopT0) / 1000);
  const [jobsR, statsR] = await Promise.all([get('/api/play/jobs'), get('/api/stats')]);
  const sts = [];
  for (const s of streams) {
    const r = await get('/api/play/status?rel=' + encodeURIComponent(s.rel) + '&t=' + Date.now());
    const j = r.json || {};
    sts.push({
      rel: s.name, status: r.status, ready: !!j.ready, converting: !!j.converting,
      cancelled: !!j.cancelled, error: j.error || '', tier: j.tier ?? null, stage: j.stage || '',
      pct: j.pct ?? null, speed: j.speed || '', seconds: j.seconds ?? null,
      waiting: !!j.waiting, queue: j.queue ?? null, active: j.active ?? null,
    });
  }
  const mem = statsR.json && statsR.json.memory ? statsR.json.memory : {};
  const ev = statsR.json && statsR.json.eventLoop ? statsR.json.eventLoop : {};
  const jq = jobsR.json || {};
  samples.push({
    tSec: t,
    ffmpegProcs: countFfmpeg(),
    statsStatus: statsR.status,
    memory: { rssMB: mem.rssMB ?? null, heapUsedMB: mem.heapUsedMB ?? null, rssLevel: mem.rssLevel || '', rssTransitions: mem.rssTransitions ?? null },
    eventLoop: { p50Ms: ev.p50Ms ?? null, p95Ms: ev.p95Ms ?? null, p99Ms: ev.p99Ms ?? null, maxMs: ev.maxMs ?? null },
    jobs: { status: jobsR.status, active: jq.active ?? null, queue: jq.queue ?? null, max: jq.max ?? null, count: Array.isArray(jq.jobs) ? jq.jobs.length : null },
    streams: sts,
    ...(extra ? { event: extra } : {}),
  });
}

let exitInfo = null;
let shutdown = null;
try {
  await takeSample('start');
  while (true) {
    const nowMs = Date.now();
    const elapsed = nowMs - loopT0;
    if (!cancelledRecorded && CANCEL_AT_SEC > 0 && elapsed >= cancelMs) {
      cancelledRecorded = true;
      const targets = streams.slice(0, CANCEL_COUNT);
      const cancelResults = [];
      for (const s of targets) {
        const r = await post('/api/play/cancel?rel=' + encodeURIComponent(s.rel) + '&from=sp', {});
        const j = r.json || {};
        cancelResults.push({ rel: s.rel, status: r.status, ms: round1(r.ms), stopped: j.stopped ?? null, cancelled: j.cancelled ?? null, ready: !!j.ready, converting: !!j.converting, error: j.error || '' });
      }
      events.push({ type: 'cancel', tSec: Math.round((Date.now() - loopT0) / 1000), results: cancelResults });
      await sleep(5000);
      const tmp = findTmpFiles(path.join(workCache, 'play'));
      const after = [];
      for (const s of targets) {
        const r = await get('/api/play/status?rel=' + encodeURIComponent(s.rel) + '&t=' + Date.now());
        const j = r.json || {};
        after.push({ rel: s.name, status: r.status, ready: !!j.ready, converting: !!j.converting, cancelled: !!j.cancelled, error: j.error || '' });
      }
      events.push({ type: 'cancel-check', tSec: Math.round((Date.now() - loopT0) / 1000), streams: after, tmpFiles: tmp, ffmpegProcs: countFfmpeg() });
      await takeSample('cancel-check');
    }
    if (!restartedRecorded && RESTART_AT_SEC > 0 && elapsed >= restartMs) {
      restartedRecorded = true;
      const targets = streams.slice(0, CANCEL_COUNT);
      const results = [];
      for (const s of targets) {
        const r = await post('/api/play/start?rel=' + encodeURIComponent(s.rel) + '&retry=1', {});
        const j = r.json || {};
        results.push({ rel: s.name, status: r.status, converting: !!j.converting, ready: !!j.ready, error: j.error || '', refused: !!j.refused });
      }
      events.push({ type: 'restart', tSec: Math.round((Date.now() - loopT0) / 1000), results });
      await sleep(1000);
      await takeSample('restart');
    }
    if (elapsed >= holdMs) break;
    if (nowMs - lastSampleAt >= SAMPLE_SEC * 1000) {
      lastSampleAt = nowMs;
      await takeSample('');
    }
    await sleep(1000);
  }
  await takeSample('end-hold');

  /* Graceful shutdown with the isolated local token; verify all ffmpeg children stop and tmp files are gone. */
  let token = '';
  try { token = fs.readFileSync(path.join(localAppData, 'LanShelf', 'local.token'), 'utf8').trim(); } catch {}
  const shT0 = Date.now();
  const shResp = await post('/api/shutdown', {}, token ? { 'x-local-token': token } : {});
  exitInfo = await Promise.race([exited, sleep(20000).then(() => null)]);
  if (!exitInfo) { try { proc.kill(); } catch {} exitInfo = await Promise.race([exited, sleep(5000).then(() => ({ code: null, signal: 'KILLED' }))]); }
  shutdown = {
    status: shResp.status, ms: round1(shResp.ms), ok: !!(shResp.json && shResp.json.ok),
    exitCode: exitInfo && exitInfo.code, exitSignal: exitInfo && exitInfo.signal,
    waitMs: Date.now() - shT0,
    ffmpegProcsAfter: countFfmpeg(),
    tmpFilesAfter: findTmpFiles(path.join(workCache, 'play')),
  };
} finally {
  if (!exitInfo) {
    try { proc.kill(); } catch {}
    try { await Promise.race([exited, sleep(3000)]); } catch {}
  }
  try { fs.closeSync(outFd); } catch {}
  try { fs.closeSync(errFd); } catch {}
}

report.playback = { startT0, holdMs: Math.round(holdMs), sampleSec: SAMPLE_SEC };
report.events = events;
report.samples = samples;
report.shutdown = shutdown;
report.finalTmpFiles = findTmpFiles(path.join(workCache, 'play'));
report.serverLog = logFile;
report.tempRoot = temp;
const startFailures = report.start.filter((x) => x.status !== 200 || x.refused);
const hardError = !!shutdown && (shutdown.status !== 200 || shutdown.exitCode !== 0);
report.ok = !startFailures.length && !hardError;
console.log('\n[longplay] summary');
console.log(JSON.stringify({
  ok: report.ok,
  playback: report.playback,
  start: report.start,
  events: report.events.map((e) => ({ type: e.type, tSec: e.tSec, rel: e.results ? e.results.map((r) => r.rel || r.rel) : undefined, tmpFiles: e.tmpFiles ? e.tmpFiles.length : undefined })),
  shutdown: report.shutdown,
  sampleCount: samples.length,
  lastSample: samples[samples.length - 1] || null,
}, null, 2));
if (JSON_OUT) {
  fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[longplay] wrote ' + JSON_OUT);
}
if (!KEEP) {
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch (e) { console.log('[longplay] temp cleanup failed: ' + e.message); }
} else {
  console.log('[longplay] kept ' + temp);
}
process.exit(report.ok ? 0 : 1);
