/* T-20261218-11 (Q-05 B2): subtitle extraction grace sweeper unit test.
   Pure src/subtitle-grace.js with an injected clock: proves the 3-minute rule
   (default 3*60*1000 ms) without waiting three real minutes:
     - under grace: not aborted;
     - at/over grace with waiters: not aborted (long legitimate extraction survives);
     - at/over grace with no waiters: aborted once + one log line;
     - production defaults in server.js are still 3*60*1000 grace and 30s sweep and wired to the module.
   Usage: node test/subtitlegrace.mjs  (also runs inside runall --iso) */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { sweepSubtitleJobs, createGraceSweeper } = require(path.join(ROOT, 'src', 'subtitle-grace.js'));
const { attachSubtitleWaiter } = require(path.join(ROOT, 'src', 'subtitle-job-waiters.js'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};

const GRACE = 3 * 60 * 1000;   // production default: 3 minutes
let clock = 1000000;
const now = () => clock;

console.log('== 1. pure sweeper with injected clock ==');
{
  const jobs = new Map();
  let abortsA = 0, abortsB = 0, logs = [];
  const mk = (at, waiters, onAbort) => ({ at, waiters, abort: onAbort });
  jobs.set('A|0', mk(clock, 1, () => { abortsA++; }));
  jobs.set('B|1', mk(clock, 0, () => { abortsB++; }));
  const mkSw = () => createGraceSweeper({
    jobs, now, graceMs: GRACE,
    abort: (rec, key, reason) => { rec.abort(reason); jobs.delete(key); /* production: job finally deletes itself */ },
    logLine: (key) => 'abort:' + key,
    log: (m) => logs.push(m),
  });
  const sw = mkSw();
  // t = 0: nothing old enough
  ok(sw.sweep() === 0 && abortsA === 0 && abortsB === 0, 'at start: nothing swept', JSON.stringify({ abortsA, abortsB }));
  // t = 2:59.999 min: still under grace for B
  clock += GRACE - 1;
  ok(sw.sweep() === 0 && abortsB === 0, '2:59.999 later: under grace, not aborted', JSON.stringify({ abortsB }));
  // t = 3:00.000 min exactly: B (no waiters) swept, A (1 waiter) survives
  clock += 1;
  ok(sw.sweep() === 1 && abortsB === 1 && abortsA === 0, 'at exactly 3:00: B aborted, A with waiter survives', JSON.stringify({ abortsA, abortsB }));
  ok(logs.length === 1 && logs[0] === 'abort:B|1', 'one log line for the aborted job', JSON.stringify(logs));
  // t = 10 min: A still has a waiter -> not swept
  clock += 7 * 60 * 1000;
  ok(sw.sweep() === 0 && abortsA === 0, '10 minutes later A still has a waiter -> not aborted', JSON.stringify({ abortsA }));
  // waiter leaves and rec is old: next sweep aborts A
  jobs.get('A|0').waiters = 0;
  ok(sw.sweep() === 1 && abortsA === 1, 'after last waiter leaves and past grace: A aborted on next sweep', JSON.stringify({ abortsA }));
  ok(logs.length === 2 && logs[1] === 'abort:A|0', 'second log line for A', JSON.stringify(logs));
  // empty map and invalid input are harmless
  ok(sweepSubtitleJobs(new Map(), { now: clock, graceMs: GRACE }) === 0, 'empty map -> 0');
  ok(sweepSubtitleJobs(null, { now: clock, graceMs: GRACE }) === 0, 'null map -> 0');
}

console.log('== 2. per-record freshness (rec.at updated by waiters) protects long jobs ==');
{
  const jobs = new Map();
  let aborted = 0;
  jobs.set('K|2', { at: clock, waiters: 0, abort: () => { aborted++; } });
  clock += GRACE - 10 * 1000;
  const sw = createGraceSweeper({ jobs, now, graceMs: GRACE, abort: (rec) => rec.abort('x') });
  ok(sw.sweep() === 0 && aborted === 0, 'recently touched record is not aborted');
  // simulate new poll refreshing rec.at
  jobs.get('K|2').at = clock;
  clock += GRACE - 1;
  ok(sw.sweep() === 0 && aborted === 0, 'fresh rec.at extends protection (a waiter polling resets the grace)');
  clock += 1;
  ok(sw.sweep() === 1 && aborted === 1, 'past grace with no waiters -> aborted once');
}

console.log('== 3. production defaults are unchanged and wired in server.js ==');
{
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.includes("const SUB_GRACE_MS = 3 * 60 * 1000;"), 'server.js: SUB_GRACE_MS still 3 * 60 * 1000');
  ok(srv.includes("const SUB_SWEEP_MS = 30 * 1000;"), 'server.js: sweep interval still 30s');
  ok(srv.includes("require('./src/subtitle-grace')") && srv.includes('createGraceSweeper({'), 'server.js: sweeper wired to src/subtitle-grace');
  ok(/setInterval\(\(\) => subGraceSweeper\.sweep\(\), SUB_SWEEP_MS\)\.unref\(\)/.test(srv), 'server.js: 30s unref interval calls sweeper');
  ok(!srv.includes('if (now - rec.at < SUB_GRACE_MS || rec.waiters > 0) continue;'), 'server.js: old inline sweeper condition removed');
  ok(srv.includes('jobs: subJobs') && srv.includes('graceMs: SUB_GRACE_MS'), 'server.js: sweeper gets subJobs map and production grace');
  const pkg = fs.readFileSync(path.join(ROOT, 'tools', 'dev', 'package.mjs'), 'utf8');
  ok(pkg.includes("'src/subtitle-grace.js'"), 'package whitelist includes src/subtitle-grace.js');
}

console.log('== 4. waiters + sweeper integration: last waiter leaving allows abort ==');
{
  const jobs = new Map();
  let jobAborts = [];
  const makeJob = () => {
    let resolveJob;
    const promise = new Promise((res) => { resolveJob = res; });
    return { promise, waiters: 0, abort: (why) => jobAborts.push(why), _resolve: resolveJob };
  };
  const jobA = makeJob();
  jobs.set('M|0', jobA);
  let cancelA1 = null, cancelA2 = null;
  const w1 = attachSubtitleWaiter(jobA, (c) => { cancelA1 = c; });
  const w2 = attachSubtitleWaiter(jobA, (c) => { cancelA2 = c; });
  ok(jobA.waiters === 2, 'two waiters attached');
  jobA.at = clock;
  clock += GRACE + 60 * 1000;   // > 3 minutes later
  const sw = createGraceSweeper({
    jobs, now, graceMs: GRACE,
    abort: (rec, key, reason) => { rec.abort(reason); jobs.delete(key); },
    logLine: () => '', log: () => {},
  });
  ok(sw.sweep() === 0 && jobAborts.length === 0 && jobA.waiters === 2, 'past 3 minutes with two waiters: sweeper does not abort');
  cancelA1('第一个页面关闭');
  const r1 = await w1;
  ok(r1.ready === false && r1.cancelled === '第一个页面关闭' && jobAborts.length === 0 && jobA.waiters === 1, 'first waiter cancelled: immediate cancelled result, shared job not aborted');
  ok(sw.sweep() === 0 && jobAborts.length === 0 && jobA.waiters === 1, 'one waiter left past grace: still not aborted');
  cancelA2('第二个页面关闭');
  const r2 = await w2;
  ok(r2.ready === false && r2.cancelled === '第二个页面关闭' && jobA.waiters === 0 && jobAborts.length === 1 && jobAborts[0] === '已取消字幕提取', 'last waiter leaves: job.abort called once');
  jobs.delete('M|0');   // production: the job's finally removes its own entry once aborted/settled
  // sweep on a job whose waiters drop to 0 without cancel: simulated by rec.at old and waiters 0
  const jobB = makeJob();
  jobB.at = clock;
  jobs.set('N|0', jobB);
  let cancelB = null;
  const wb = attachSubtitleWaiter(jobB, (c) => { cancelB = c; });
  cancelB('x'); await wb;   // waiters 0, abort recorded; delete registry entry like the job finally would
  jobs.delete('N|0');
  ok(sw.sweep() === 0, 'no stale job in map after abort/finally -> next sweep no-op');
  jobA._resolve({ ready: true }); jobB._resolve({ ready: true });
}

console.log(`\nsubtitlegrace: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
