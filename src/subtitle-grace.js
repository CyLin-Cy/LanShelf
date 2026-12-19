'use strict';

/* T-20261218-11 (Q-05) B2: subtitle extraction grace sweeper.
   Pure decision function with injectable clock and thresholds, so the 3-minute
   rule can be unit-tested without waiting three real minutes.

   Rule (unchanged from the inline setInterval in server.js):
     - skip records whose last-seen age is below graceMs;
     - skip records that still have waiters (at least one client is waiting);
     - otherwise abort the record and log one line.

   Production defaults (3 * 60 * 1000 ms grace, 30 * 1000 ms sweep) live in
   server.js; tests may inject smaller values through createGraceSweeper. */

function sweepSubtitleJobs(jobs, opts) {
  const o = opts || {};
  const now = Number(o.now);
  const graceMs = Number(o.graceMs);
  const abort = o.abort;
  const log = typeof o.log === 'function' ? o.log : () => {};
  const reason = o.reason || '已经很久没有人查看提取进度,已自动停止';
  let aborted = 0;
  if (!jobs || typeof jobs.entries !== 'function' || !Number.isFinite(now) || !Number.isFinite(graceMs)) return 0;
  for (const [key, rec] of jobs.entries()) {
    if (!rec) continue;
    const at = Number(rec.at) || 0;
    if (now - at < graceMs) continue;
    if (Number(rec.waiters) > 0) continue;
    try { if (typeof abort === 'function') abort(rec, key, reason); } catch (_) { /* ignore */ }
    aborted++;
    try {
      const msg = o.logLine ? o.logLine(key, graceMs) : (key + '|' + graceMs);
      log(msg);
    } catch (_) { /* ignore */ }
  }
  return aborted;
}

function createGraceSweeper(opts) {
  const o = opts || {};
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const sweep = () => sweepSubtitleJobs(o.jobs, {
    now: now(), graceMs: o.graceMs, abort: o.abort, log: o.log, logLine: o.logLine, reason: o.reason,
  });
  return { sweep };
}

module.exports = { sweepSubtitleJobs, createGraceSweeper };
