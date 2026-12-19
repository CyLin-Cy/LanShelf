'use strict';

/* T-20261218-11 (Q-05): per-waiter attachment for a shared subtitle extraction job.
   job: { promise, waiters, abort(reason) }.
   Each waiter increments job.waiters and gets its own Promise:
     - job.promise settles -> waiter resolves/rejects with that shared result (and releases);
     - its cancel(why) is called first -> this waiter resolves immediately with
       { ready:false, cancelled:<why||'已取消字幕提取'> } and releases;
       only when job.waiters drops to 0 is job.abort('已取消字幕提取') invoked, so other
       still-waiting requests are never killed by one client leaving.
   onJob(cancel) is invoked once per waiter (existing callers store the function and call
   it on request close). cancel is idempotent; late calls after settlement are no-ops. */

function attachSubtitleWaiter(job, onJob) {
  job.waiters++;
  return new Promise((resolve, reject) => {
    let settled = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      job.waiters = Math.max(0, job.waiters - 1);
    };
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      release();
      if (ok) resolve(value); else reject(value);
    };
    const cancel = (why) => {
      if (settled) return;
      const msg = (typeof why === 'string' && why) ? why : '已取消字幕提取';
      finish(true, { ready: false, cancelled: msg });
      if (job.waiters <= 0) {
        try { job.abort('已取消字幕提取'); } catch (_) { /* 已经收尾 */ }
      }
    };
    job.promise.then((r) => finish(true, r), (e) => finish(false, e));
    if (onJob) onJob(cancel);
  });
}

module.exports = { attachSubtitleWaiter };
