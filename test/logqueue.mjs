/* T-20261218-13 (Q-10 E1-E2): bounded async log queue + runtime log rotation.

   Unit (src/log-queue.js, no server):
     1. push is async and O(1); order kept; batches respect maxBatchLines; one write in flight.
     2. full queue (maxLines / maxBytes) drops the incoming line and counts it.
     3. sink write errors are counted; later lines still go out.
     4. flushSync drains synchronously and cancels the scheduled flush.
     5. drainThen waits for the in-flight write, then flushes what is left.
     6. out sink on a non-append fd (tray-like): rotates to server.out.1.log, no holes, no loss.
     7. out sink on an append-mode fd with external appends: never rotates, never overwrites.
     8. diag sink: rotates to .1, later reopen appends without duplicating.

   Integration (real server.js in temp dirs, small env limits):
     - out/diag lines really land in the files (async flush);
     - /api/stats exposes logs.out / logs.diag (maxLines, dropped, writeErrors, rotations, ...);
     - runtime rotation creates server.out.1.log and server.diag.log.1 under the budget;
     - graceful shutdown flushes the closing lines before exit;
     - restart on the same logs dir neither loses nor duplicates the closing line;
     - stdout pipe capture still receives log lines.

   Usage: node test/logqueue.mjs (also runs inside runall --iso) */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createLogQueue, createOutSink, createDiagSink } = require(path.join(ROOT, 'src', 'log-queue.js'));
const SERVER = path.join(ROOT, 'server.js');

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------ fake sink */

function fakeSink(opts) {
  const o = opts || {};
  const state = {
    batches: [], syncBatches: [], active: 0, maxActive: 0,
    delayMs: o.delayMs || 0, failuresLeft: o.failFirst || 0, neverCall: !!o.neverCall,
  };
  state.write = function write(lines, cb) {
    state.active++;
    if (state.active > state.maxActive) state.maxActive = state.active;
    if (state.neverCall) return;      // slow disk simulation: never completes
    const finish = () => {
      state.active--;
      if (state.failuresLeft > 0) { state.failuresLeft--; cb(new Error('disk full')); return; }
      state.batches.push(lines.slice());
      cb(null);
    };
    if (state.delayMs > 0) setTimeout(finish, state.delayMs);
    else setImmediate(finish);
  };
  state.writeSync = function writeSync(lines) { state.syncBatches.push(lines.slice()); };
  return state;
}

/* ------------------------------------------------------------ 1. async order + batching */

console.log('== 1. queue: async push, order, batches, single in-flight ==');
{
  const sink = fakeSink({ delayMs: 5 });
  const q = createLogQueue({ sink, maxLines: 10, maxBytes: 100000, maxBatchLines: 3 });
  for (let i = 0; i < 5; i++) ok(q.push('L' + i), 'push L' + i);
  ok(sink.batches.length === 0 && q.stats().depth === 5 && q.stats().inFlight === 0, 'push only enqueues (no sync write)', JSON.stringify(q.stats()));
  await sleep(80);
  const flat = sink.batches.flat();
  ok(flat.join(',') === 'L0,L1,L2,L3,L4', 'order preserved across batches', flat.join(','));
  ok(sink.batches.length >= 2 && sink.batches[0].length === 3, 'first batch capped at maxBatchLines', JSON.stringify(sink.batches.map((b) => b.length)));
  ok(sink.maxActive === 1, 'at most one sink write in flight', sink.maxActive);
  const st = q.stats();
  ok(st.flushed === 5 && st.depth === 0 && st.dropped === 0 && st.writeErrors === 0, 'stats flushed=5 depth=0 dropped=0', JSON.stringify(st));
  ok(st.maxLines === 10 && st.maxBytes === 100000 && st.maxBatchLines === 3 && st.enqueued === 5 && st.batches >= 2, 'stats expose limits and counters', JSON.stringify(st));
}

/* ------------------------------------------------------------ 2. bounded queue drops incoming */

console.log('== 2. queue: bounded by maxLines / maxBytes, drop counted ==');
{
  const sink = fakeSink({ neverCall: true });   // after the first batch goes in flight the queue stays full
  const q = createLogQueue({ sink, maxLines: 3, maxBytes: 100000, maxBatchLines: 3 });
  ok(q.push('A') === true, 'push A');
  await sleep(20);
  ok(q.stats().inFlight === 1, 'A is in flight (stuck sink)', JSON.stringify(q.stats()));
  ok(q.push('B') && q.push('C') && q.push('D'), 'queue accepts up to maxLines');
  ok(q.push('E') === false, 'line over maxLines is rejected');
  let st = q.stats();
  ok(st.depth === 3 && st.dropped === 1 && st.droppedBytes > 0, 'depth=3 dropped=1 droppedBytes>0', JSON.stringify(st));
  ok(st.peakLines === 3 && st.peakBytes > 0, 'peak watermarks recorded', JSON.stringify({ p: st.peakLines, b: st.peakBytes }));
  let done = 0;
  await new Promise((res) => q.drainThen(() => { done++; res(); }, 40));
  ok(done === 1, 'drainThen callback once after timeout');
  ok(sink.syncBatches.flat().join(',') === 'B,C,D', 'pending lines flushed synchronously on exit', JSON.stringify(sink.syncBatches));
  ok(q.push('F') === true && q.stats().depth === 1, 'push after closing only queues (exit flush handles it)');

  const sink2 = fakeSink({ neverCall: true });
  const q2 = createLogQueue({ sink: sink2, maxLines: 100, maxBytes: 20, maxBatchLines: 100 });
  q2.push('0123456789');          // 11 bytes with newline
  q2.push('abcdefghij');          // 11 bytes -> 22 > 20 -> dropped
  const st2 = q2.stats();
  ok(st2.depth === 1 && st2.dropped === 1 && st2.bytes === 11, 'maxBytes rejects the line that would overflow', JSON.stringify(st2));
}

/* ------------------------------------------------------------ 3. write errors */

console.log('== 3. queue: write error counted, later lines still written ==');
{
  const sink = fakeSink({ failFirst: 1 });
  let errs = 0;
  const q = createLogQueue({ sink, maxLines: 10, maxBytes: 10000, maxBatchLines: 2, onWriteError: () => { errs++; } });
  q.push('a'); q.push('b'); q.push('c');
  await sleep(80);
  const st = q.stats();
  ok(st.writeErrors === 1 && st.writeFailedLines === 2, 'failed batch counted', JSON.stringify(st));
  ok(st.lastError.includes('disk full'), 'lastError recorded', st.lastError);
  ok(errs === 1, 'onWriteError called once per failed batch', errs);
  ok(sink.batches.flat().join(',') === 'c', 'later lines still written', JSON.stringify(sink.batches));
  ok(st.dropped === 0 && st.flushed === 1, 'write failure is not counted as queue drop', JSON.stringify({ d: st.dropped, f: st.flushed }));

  /* error text with a Windows path must not leak into stats */
  const badSink = {
    write(lines, cb) { cb(new Error("ENOSPC: no space left, open 'C:\\logs\\server.out.log'")); },
    writeSync() {},
  };
  const qb = createLogQueue({ sink: badSink, maxLines: 10, maxBytes: 10000, maxBatchLines: 2 });
  qb.push('e1');
  await sleep(30);
  const stb = qb.stats();
  ok(stb.writeErrors === 1 && !stb.lastError.includes('\\') && stb.lastError.includes('<path>'), 'lastError replaces the drive path and contains no backslash', stb.lastError);

  /* eolBytes makes byte accounting match CRLF */
  const sinkQ = fakeSink({ neverCall: true });
  const qe = createLogQueue({ sink: sinkQ, maxLines: 10, maxBytes: 10000, maxBatchLines: 10, eolBytes: 2 });
  qe.push('abcd');
  ok(qe.stats().bytes === 6 && qe.stats().eolBytes === 2, 'byte accounting honours eolBytes (CRLF)', JSON.stringify(qe.stats()));
}

/* ------------------------------------------------------------ 4. flushSync */

console.log('== 4. queue: flushSync drains and cancels scheduled flush ==');
{
  const sink = fakeSink({ delayMs: 5 });
  const q = createLogQueue({ sink, maxLines: 10, maxBytes: 10000, maxBatchLines: 2 });
  q.push('x'); q.push('y'); q.push('z');
  q.flushSync();
  ok(sink.syncBatches.length === 2 && sink.syncBatches.flat().join(',') === 'x,y,z' && sink.syncBatches[0].join(',') === 'x,y', 'all queued lines written synchronously, batches respect maxBatchLines', JSON.stringify(sink.syncBatches));
  ok(sink.batches.length === 0, 'no async write started by flushSync');
  const st = q.stats();
  ok(st.depth === 0 && st.bytes === 0 && st.flushed === 3, 'stats updated by flushSync', JSON.stringify(st));
  await sleep(30);
  ok(sink.batches.length === 0, 'cancelled immediate never fires');
}

/* ------------------------------------------------------------ 4b. syncMode (captured pipe stdout) */

console.log('== 4b. queue: syncMode drains on the caller stack (pipe capture compatibility) ==');
{
  const sink = fakeSink({ delayMs: 5 });
  const q = createLogQueue({ sink, maxLines: 10, maxBytes: 10000, maxBatchLines: 2, syncMode: true });
  q.push('p1'); q.push('p2'); q.push('p3');
  ok(sink.batches.length === 0 && sink.syncBatches.flat().join(',') === 'p1,p2,p3', 'syncMode writes through writeSync immediately', JSON.stringify(sink.syncBatches));
  const st = q.stats();
  ok(st.syncMode === true && st.flushed === 3 && st.batches === 3 && st.depth === 0 && st.inFlight === 0, 'syncMode stats updated (one drained batch per push)', JSON.stringify(st));
  await sleep(20);
  ok(sink.batches.length === 0, 'syncMode never schedules an async write');

  /* onFlush fires only after a batch is really written */
  let flushes = 0;
  const s2 = fakeSink({ delayMs: 5 });
  const q2 = createLogQueue({ sink: s2, maxLines: 10, maxBytes: 10000, maxBatchLines: 3, onFlush: () => { flushes++; } });
  q2.push('n1'); q2.push('n2');
  ok(flushes === 0, 'onFlush not called on push');
  await sleep(40);
  ok(flushes >= 1 && q2.stats().flushed === 2, 'onFlush called after the async batch was written', flushes);
}

/* ------------------------------------------------------------ 5. drainThen */

console.log('== 5. queue: drainThen waits for in-flight write then sync-flushes ==');
{
  const sink = fakeSink({ delayMs: 30 });
  const q = createLogQueue({ sink, maxLines: 10, maxBytes: 10000, maxBatchLines: 1 });
  q.push('first');
  await sleep(10);
  ok(q.stats().inFlight === 1, 'first batch in flight', JSON.stringify(q.stats()));
  q.push('second'); q.push('third');
  let called = 0;
  await new Promise((res) => q.drainThen(() => { called++; res(); }, 300));
  await sleep(10);
  ok(called === 1, 'drainThen callback once');
  ok(sink.batches.flat().join(',') === 'first', 'in-flight batch completed asynchronously', JSON.stringify(sink.batches));
  ok(sink.syncBatches.flat().join(',') === 'second,third', 'remaining lines flushed synchronously afterwards', JSON.stringify(sink.syncBatches));
  const st = q.stats();
  ok(st.flushed === 3 && st.inFlight === 0 && st.depth === 0 && st.closing === true, 'nothing lost at drainThen', JSON.stringify(st));
}

/* ------------------------------------------------------------ 6. out sink rotation (non-append fd) */

console.log('== 6. out sink: runtime rotation on tray-like redirected fd ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-lq-out-'));
  const file = path.join(dir, 'server.out.log');
  const rot = path.join(dir, 'server.out.1.log');
  const fd = fs.openSync(file, 'w');      // non-append, like Start-Process -RedirectStandardOutput
  const line = (i) => 'line-' + String(i).padStart(2, '0') + ' ' + 'x'.repeat(20);   // 28 chars + '\n' = 29 bytes
  const sink = createOutSink({ fd, logFile: file, rotatedFile: rot, maxBytes: 200, eol: '\n' });
  const q = createLogQueue({ sink, maxLines: 200, maxBytes: 100000, maxBatchLines: 2 });
  for (let i = 0; i < 12; i++) q.push(line(i));
  await sleep(120);
  let st = sink.stats();
  let qst = q.stats();
  ok(st.rotations === 1, 'exactly one runtime rotation under a 200-byte budget', JSON.stringify(st));
  ok(qst.writeErrors === 0 && st.rotateErrors === 0, 'no write/rotate errors', JSON.stringify({ q: qst.writeErrors, r: st.rotateErrors }));
  ok(fs.existsSync(rot), 'server.out.1.log created');
  const oldTxt = fs.readFileSync(rot, 'utf8');
  const curTxt = fs.readFileSync(file, 'utf8');
  ok(oldTxt === Array.from({ length: 6 }, (_, i) => line(i)).join('\n') + '\n', 'rotated file holds the first 6 complete lines', JSON.stringify(oldTxt.slice(0, 80)));
  ok(curTxt === Array.from({ length: 6 }, (_, i) => line(i + 6)).join('\n') + '\n', 'current file continues cleanly from line 6', JSON.stringify(curTxt.slice(0, 80)));
  ok(curTxt.charCodeAt(0) !== 0 && curTxt.indexOf('\u0000') < 0, 'no zero holes after truncate (explicit positions)');
  ok(fs.statSync(file).size <= 200, 'current file within budget', fs.statSync(file).size);
  ok(st.size === fs.statSync(file).size && qst.flushed === 12, 'sink size matches file, all 12 lines delivered', JSON.stringify({ s: st.size, f: fs.statSync(file).size }));
  /* flushSync after rotation must also append, not overwrite at 0 */
  q.push('tail-sync');
  q.flushSync();
  const cur2 = fs.readFileSync(file, 'utf8');
  ok(cur2 === curTxt + 'tail-sync\n', 'flushSync after rotation appends at the tracked position', JSON.stringify(cur2.slice(-40)));
  fs.closeSync(fd);

  /* append-mode fd + external appends: never rotate, never clobber */
  const file2 = path.join(dir, 'server.out.log');
  const rot2 = path.join(dir, 'server.out.1.log');
  fs.rmSync(rot2, { force: true });
  fs.writeFileSync(file2, 'pre\n', 'utf8');
  const fd2 = fs.openSync(file2, 'a');
  const sink2 = createOutSink({ fd: fd2, logFile: file2, rotatedFile: rot2, maxBytes: 14, eol: '\n' });
  const q2 = createLogQueue({ sink: sink2, maxLines: 50, maxBytes: 10000, maxBatchLines: 1 });
  q2.push('aaa'); await sleep(30);
  q2.push('bbb'); await sleep(30);
  fs.appendFileSync(file2, 'external\n');
  q2.push('ccc'); await sleep(40);
  const st2 = sink2.stats();
  const txt2 = fs.readFileSync(file2, 'utf8');
  ok(!fs.existsSync(rot2), 'externally appended file is not rotated', JSON.stringify(st2));
  ok(st2.rotateErrors === 1, 'size mismatch is counted as rotateErrors', JSON.stringify(st2));
  ok(txt2 === 'pre\naaa\nbbb\nexternal\nccc\n', 'external append kept, no overwrite, order intact', JSON.stringify(txt2));
  fs.closeSync(fd2);

  /* append-mode fd with no external appends: rotation falls back to path truncate and appends at EOF */
  const file3 = path.join(dir, 'server.out.log');
  fs.writeFileSync(file3, '', 'utf8');
  const rot3 = path.join(dir, 'server.out.1.log');
  fs.rmSync(rot3, { force: true });
  fs.rmSync(rot3 + '.tmp', { force: true });
  const fd3 = fs.openSync(file3, 'a');     // same mode as tests that spawn with fs.openSync(..., 'a')
  const sink3 = createOutSink({ fd: fd3, logFile: file3, rotatedFile: rot3, maxBytes: 200, eol: '\n' });
  const q3 = createLogQueue({ sink: sink3, maxLines: 200, maxBytes: 100000, maxBatchLines: 2 });
  for (let i = 0; i < 12; i++) q3.push(line(i));
  await sleep(150);
  const st3 = sink3.stats();
  ok(fs.existsSync(rot3) && fs.existsSync(file3), 'append-mode fd: rotated file and current file both exist', JSON.stringify(st3));
  ok(st3.rotations >= 1 && q3.stats().writeErrors === 0, 'append-mode fd: rotation succeeds and no write errors', JSON.stringify(st3));
  ok(st3.rotateErrors === 0, 'append-mode fd: no rotateErrors after path-truncate fallback', JSON.stringify(st3));
  ok(st3.positional === false, 'append-mode fd: keeps non-positional writes after rotation', JSON.stringify(st3));
  const cur3 = fs.readFileSync(file3, 'utf8');
  const old3 = fs.readFileSync(rot3, 'utf8');
  ok(cur3.length > 0 && old3.length > 0 && cur3.charCodeAt(0) === 'l'.charCodeAt(0), 'append-mode fd: new file starts at line boundary with no zero hole', JSON.stringify(cur3.slice(0, 30)));
  const all3 = old3 + cur3;
  let kept3 = 0;
  for (let i = 0; i < 12; i++) if (all3.includes(line(i))) kept3++;
  ok(kept3 === 12, 'append-mode fd: every line exists across rotated + current (one rotation under 200 bytes)', kept3);
  fs.closeSync(fd3);
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------ 7. diag sink */

console.log('== 7. diag sink: rotation to .1 and reopen append ==');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-lq-diag-'));
  const file = path.join(dir, 'server.diag.log');
  const rot = file + '.1';
  const mk = (maxBytes) => createDiagSink({ file, maxBytes, eol: '\n' });
  const sink = mk(100);
  const q = createLogQueue({ sink, maxLines: 100, maxBytes: 100000, maxBatchLines: 2 });
  for (let i = 0; i < 5; i++) q.push('diag-' + i + ' ' + 'y'.repeat(15));   // each ~23 bytes
  await sleep(100);
  const st = sink.stats();
  ok(st.rotations === 1, 'diag rotated once at the 100-byte budget', JSON.stringify(st));
  ok(st.rotateErrors === 0 && st.writeErrors === 0 && q.stats().writeErrors === 0, 'no diag errors', JSON.stringify({ s: st, q: q.stats().writeErrors }));
  const oldTxt = fs.readFileSync(rot, 'utf8');
  const curTxt = fs.readFileSync(file, 'utf8');
  ok(oldTxt.includes('diag-0 ') && oldTxt.includes('diag-3 '), 'rotated diag holds lines 0..3', JSON.stringify(oldTxt));
  ok(curTxt === 'diag-4 ' + 'y'.repeat(15) + '\n', 'new diag starts fresh with line 4', JSON.stringify(curTxt));
  ok(fs.statSync(file).size <= 100, 'current diag within budget', fs.statSync(file).size);
  const sink2 = mk(100000);
  const q2 = createLogQueue({ sink: sink2, maxLines: 100, maxBytes: 100000, maxBatchLines: 10 });
  q2.push('after-reopen');
  await sleep(50);
  const after = fs.readFileSync(file, 'utf8');
  ok(after === curTxt + 'after-reopen\n', 'reopen appends without duplicating old content', JSON.stringify(after));
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------ integration helpers */

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function req(port, method, pathname, headers, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(body, 'utf8');
    const r = http.request({ host: '127.0.0.1', port, method, path: pathname, headers: Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, headers || {}, data ? { 'Content-Type': 'application/json', 'Content-Length': String(data.length) } : {}) }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, text, json });
      });
    });
    r.on('error', (e) => resolve({ status: 0, text: String(e && e.message), json: null }));
    r.setTimeout(8000, () => { try { r.destroy(); } catch { /* */ } resolve({ status: 0, text: 'timeout', json: null }); });
    if (data) r.write(data);
    r.end();
  });
}

function scenario(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-lq-' + name + '-'));
  const data = path.join(dir, 'data');
  const cache = path.join(dir, 'cache');
  const logs = path.join(dir, 'logs');
  const local = path.join(dir, 'local');
  for (const d of [data, cache, logs, local]) fs.mkdirSync(d, { recursive: true });
  return { dir, data, cache, logs, local };
}

function startServer(sc, port, opts) {
  const o = opts || {};
  const logs = o.logs || sc.logs;
  const env = Object.assign({}, process.env, {
    PORT: String(port), LANSHELF_DATA: sc.data, LANSHELF_CACHE: sc.cache,
    LANSHELF_LOG_DIR: logs, LOCALAPPDATA: sc.local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    LANSHELF_OUT_LOG_MAX: '1500', LANSHELF_DIAG_MAX: '800',
  }, o.env || {});
  const state = { child: null, out: '', exited: false, code: null };
  if (o.pipe) {
    state.child = spawn(process.execPath, [SERVER], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
    state.child.stdout.on('data', (d) => { state.out += d; });
    state.child.stderr.on('data', (d) => { state.out += d; });
  } else {
    const outFd = fs.openSync(path.join(logs, 'server.out.log'), 'a');
    const errFd = fs.openSync(path.join(logs, 'server.err.log'), 'a');
    state.child = spawn(process.execPath, [SERVER], { cwd: ROOT, stdio: ['ignore', outFd, errFd], env });
    fs.closeSync(outFd); fs.closeSync(errFd);
  }
  state.child.on('exit', (code) => { state.exited = true; state.code = code; });
  return state;
}

async function waitUp(port, s, ms) {
  const end = Date.now() + (ms || 15000);
  while (Date.now() < end) {
    if (s && s.exited) return false;
    const r = await req(port, 'GET', '/api/config', {});
    if (r.status === 200) return true;
    await sleep(120);
  }
  return false;
}

async function stop(s, port, sc, ms) {
  if (!s || s.exited) return true;
  let token = '';
  try { token = fs.readFileSync(path.join(sc.local, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { /* */ }
  if (token) await req(port, 'POST', '/api/shutdown', { 'x-local-token': token, 'Content-Length': '0' }, '');
  const end = Date.now() + (ms || 6000);
  while (Date.now() < end && !s.exited) await sleep(50);
  if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(400); }
  return s.exited;
}

const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

/* ------------------------------------------------------------ 8. real server: async flush + stats + rotation + shutdown */

console.log('== 8. server: async flush, /api/stats logs, runtime rotation, shutdown flush ==');
{
  const sc = scenario('srv');
  const port = await freePort();
  const s = startServer(sc, port);
  let up = false;
  try {
    up = await waitUp(port, s, 15000);
    ok(up, 'server started', s.out);
    const outFile = path.join(sc.logs, 'server.out.log');
    const outRot = path.join(sc.logs, 'server.out.1.log');
    const diagFile = path.join(sc.logs, 'server.diag.log');
    const diagRot = diagFile + '.1';
    await sleep(300);
    ok(readText(outFile).length > 0, 'startup lines flushed to server.out.log asynchronously', readText(outFile).slice(0, 120));
    for (let i = 0; i < 18; i++) {
      await req(port, 'GET', '/api/stats', {});
      await req(port, 'GET', '/api/log?src=out&maxKB=8', {});
    }
    await sleep(250);
    const st = await req(port, 'GET', '/api/stats', {});
    const lg = st.json && st.json.logs;
    const statsRaw = JSON.stringify(st.json || {});
    ok(st.status === 200 && lg && typeof lg === 'object', '/api/stats exposes logs', JSON.stringify(lg));
    ok(!statsRaw.includes('\\\\') && !statsRaw.includes(sc.dir) && !statsRaw.includes('server.out.log') && !statsRaw.includes('server.diag.log'), '/api/stats JSON leaks no server path or log filename', statsRaw.slice(statsRaw.indexOf('"logs"'), statsRaw.indexOf('"logs"') + 200));
    ok(lg && lg.out && lg.diag && typeof lg.out.enqueued === 'number' && typeof lg.diag.flushed === 'number', 'logs.out / logs.diag carry queue counters', JSON.stringify(lg && { o: lg.out, d: lg.diag }).slice(0, 300));
    ok(lg && lg.err && typeof lg.err.flushed === 'number' && typeof lg.err.dropped === 'number', 'logs.err queue counters exposed too', JSON.stringify(lg && lg.err).slice(0, 220));
    ok(lg && lg.out.maxLines === 4000 && lg.out.maxBytes === 4 * 1024 * 1024 && typeof lg.out.dropped === 'number' && typeof lg.out.writeErrors === 'number', 'queue limits and drop/writeError counters exposed', JSON.stringify(lg && lg.out).slice(0, 260));
    ok(lg && lg.out.sink && lg.out.sink.maxBytes === 1500 && lg.out.sink.rotations >= 1, 'out sink rotated at the env budget', JSON.stringify(lg && lg.out.sink).slice(0, 260));
    ok(lg && lg.diag.sink && lg.diag.sink.maxBytes === 800 && lg.diag.sink.rotations >= 1, 'diag sink rotated at the env budget', JSON.stringify(lg && lg.diag.sink).slice(0, 260));
    ok(lg && lg.out.writeErrors === 0 && lg.diag.writeErrors === 0 && lg.out.sink.rotateErrors === 0 && lg.diag.sink.rotateErrors === 0, 'no write/rotate errors in normal run', JSON.stringify(lg && { ow: lg.out.writeErrors, dw: lg.diag.writeErrors }).slice(0, 200));
    const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };
    ok(sizeOf(outRot) > 0, 'server.out.1.log exists at runtime with content', sizeOf(outRot));
    ok(sizeOf(diagRot) > 0, 'server.diag.log.1 exists at runtime with content', sizeOf(diagRot));
    const outAll = readText(outRot) + readText(outFile);
    ok(outAll.includes('GET 200 /api/stats'), 'request lines present across rotated + current out log');
    ok(sizeOf(outFile) <= 1500 + 500, 'current out.log bounded near the 1500-byte budget', sizeOf(outFile));
    ok(sizeOf(diagFile) <= 800 + 500, 'current diag.log bounded near the 800-byte budget', sizeOf(diagFile));
    ok(readText(diagFile).includes('/api/log') || readText(diagRot).includes('/api/log'), 'diag request lines present across rotated + current diag log', readText(diagFile).slice(-160));

    const stopped = await stop(s, port, sc, 6000);
    ok(stopped && s.code === 0, 'graceful shutdown exits 0', 'exited=' + s.exited + ' code=' + s.code);
    const outEnd = readText(outFile);
    ok(/开始优雅关闭/.test(outEnd) && /优雅关闭结束/.test(outEnd), 'closing log lines flushed before exit', outEnd.slice(-240));
    ok(readText(diagFile).includes('shutdown begin'), 'diag shutdown begin line flushed before exit', readText(diagFile).slice(-200));

    /* restart on the same logs dir: with room left under the budget, the new run appends
       to the existing file and the old closing line stays exactly once (no duplicate, no loss) */
    const port2 = await freePort();
    const s2 = startServer(sc, port2, { env: { LANSHELF_OUT_LOG_MAX: '200000', LANSHELF_DIAG_MAX: '200000' } });
    const up2 = await waitUp(port2, s2, 15000);
    ok(up2, 'second run started on the same logs dir', s2.out);
    for (let i = 0; i < 4; i++) await req(port2, 'GET', '/api/stats', {});
    await sleep(200);
    const stopped2 = await stop(s2, port2, sc, 6000);
    ok(stopped2 && s2.code === 0, 'second graceful shutdown exits 0', 'exited=' + s2.exited + ' code=' + s2.code);
    const cut = (s) => (s.match(/优雅关闭结束/g) || []).length;
    const curAfter = readText(outFile);
    const rotAfter = readText(outRot);
    ok(cut(curAfter) === 2 && cut(rotAfter) === 0, 'restart appends: closing line appears once per run, never duplicated',
      JSON.stringify({ curLen: curAfter.length, rotLen: rotAfter.length, cur: cut(curAfter), rot: cut(rotAfter), tail: curAfter.slice(-160) }));
    ok(curAfter.startsWith(outEnd), 'previous run content is kept as a prefix after restart', JSON.stringify(curAfter.slice(0, 60)));
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(200); }
    try { fs.rmSync(sc.dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

/* ------------------------------------------------------------ 9. stdout pipe still captured */

console.log('== 9. server: stdout pipe capture still receives log lines ==');
{
  const sc = scenario('pipe');
  const port = await freePort();
  const s = startServer(sc, port, { pipe: true });
  try {
    const up = await waitUp(port, s, 15000);
    ok(up, 'server (stdout pipe) started', s.out.slice(-300));
    await sleep(250);
    ok(s.out.includes('LanShelf') || s.out.includes('就绪') || s.out.includes('本机访问') || s.out.includes('服务'), 'startup lines arrive on the stdout pipe', JSON.stringify(s.out.slice(0, 160)));
    const stopped = await stop(s, port, sc, 6000);
    await sleep(100);
    ok(stopped && s.code === 0, 'pipe-mode server exits 0', 'exited=' + s.exited + ' code=' + s.code);
    ok(s.out.includes('优雅关闭结束'), 'closing line arrives on the stdout pipe before exit', JSON.stringify(s.out.slice(-160)));
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(200); }
    try { fs.rmSync(sc.dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

/* ------------------------------------------------------------ 10. err channel: capture + runtime rotation */

console.log('== 10. server: stderr capture + runtime err.log rotation ==');
{
  const sc = scenario('err');
  const port = await freePort();
  const preload = path.join(sc.dir, 'warn-probe.js');
  fs.writeFileSync(preload, [
    'let n = 0;',
    'const t = setInterval(function () {',
    '  n += 1;',
    "  try { process.emitWarning('ls-err-probe-' + n + ' ' + 'z'.repeat(40), 'LsProbeWarning'); } catch (e) {}",
    '  if (n >= 24) clearInterval(t);',
    '}, 60);',
  ].join('\n') + '\n', 'utf8');
  const s = startServer(sc, port, {
    env: { LANSHELF_ERR_LOG_MAX: '700', NODE_OPTIONS: '--require ' + preload.replace(/\\/g, '/') },
  });
  try {
    const up = await waitUp(port, s, 15000);
    ok(up, 'server with stderr probe started', s.out);
    await sleep(2000);
    const st = await req(port, 'GET', '/api/stats', {});
    const le = st.json && st.json.logs && st.json.logs.err;
    ok(st.status === 200 && le && le.sink && le.sink.maxBytes === 700, '/api/stats exposes logs.err with the env budget', JSON.stringify(le && le.sink).slice(0, 240));
    ok(le && le.sink && le.sink.rotations >= 1, 'err sink rotated at runtime', JSON.stringify(le && le.sink).slice(0, 300));
    ok(le && le.flushed >= 20 && le.writeErrors === 0 && le.sink.rotateErrors === 0, 'stderr warnings captured and flushed without errors', JSON.stringify({ f: le && le.flushed, w: le && le.writeErrors, r: le && le.sink.rotateErrors }));
    const errFile = path.join(sc.logs, 'server.err.log');
    const errRot = path.join(sc.logs, 'server.err.1.log');
    const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };
    ok(sizeOf(errRot) > 0, 'server.err.1.log exists after runtime rotation', sizeOf(errRot));
    const errAll = readText(errRot) + readText(errFile);
    ok(errAll.includes('LsProbeWarning') && errAll.includes('ls-err-probe-'), 'stderr warning lines present in rotated + current err log', JSON.stringify(errAll.slice(0, 120)));
    ok(sizeOf(errFile) <= 700 + 500, 'current err.log bounded near the env budget', sizeOf(errFile));
    const stopped = await stop(s, port, sc, 6000);
    ok(stopped && s.code === 0, 'server with err capture exits 0', 'exited=' + s.exited + ' code=' + s.code);
  } finally {
    if (!s.exited) { try { s.child.kill(); } catch { /* */ } await sleep(200); }
    try { fs.rmSync(sc.dir, { recursive: true, force: true }); } catch { /* */ }
  }
}

console.log(`\nlogqueue: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
