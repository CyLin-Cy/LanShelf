'use strict';

const playOwner = require('../play-owner');

/* T-20261218-12 (Q-06): /api/play/jobs (read-only play job snapshot).
   Migrated from the inline branch in server.js handle() (after checkAuth).
   The original branch accepted any method; methods ['*'] preserves that. */

const route = {
  path: '/api/play/jobs',
  methods: ['*'],
  auth: 'content',
  perm: null,
  note: 'read-only play jobs snapshot + now (any method, same as original branch)',
  handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rawCid = (u && u.searchParams) ? u.searchParams.get('cid') : null;
    const hasCid = !!(rawCid !== null && rawCid !== '');
    const snapFn = (c.taskRegistry && typeof c.taskRegistry.playJobsSnapshot === 'function')
      ? (filter) => c.taskRegistry.playJobsSnapshot(filter)
      : () => c.playJobsSnapshot();
    if (!hasCid) {
      if (c.req && typeof c.requireAdmin === 'function') {
        let admOk = false;
        try { const adm = c.requireAdmin(c.req); admOk = !!(adm && adm.ok); } catch (_) { admOk = false; }
        if (!admOk) {
          return c.sendJson(c.res, 200, { jobs: [], queue: 0, active: 0, max: 0, now: Date.now() });
        }
      }
      return c.sendJson(c.res, 200, Object.assign({}, snapFn(), { now: Date.now() }));
    }
    const owner = playOwner.ownerKey(c.user, rawCid);
    const all = snapFn();
    let jobs = Array.isArray(all.jobs) ? all.jobs : [];
    if (typeof c.canAccess === 'function') jobs = jobs.filter((j) => c.canAccess(j.rel, c.user));
    const mine = owner ? snapFn((rec) => rec.owner === owner) : { jobs: [], queue: 0, active: 0, max: all.max };
    let myJobs = Array.isArray(mine.jobs) ? mine.jobs : [];
    if (typeof c.canAccess === 'function') myJobs = myJobs.filter((j) => c.canAccess(j.rel, c.user));
    const myRels = new Set(myJobs.map((j) => j.rel));
    const marked = jobs.map((j) => Object.assign({}, j, { mine: myRels.has(j.rel) }));
    return c.sendJson(c.res, 200, {
      jobs: marked, queue: mine.queue, active: mine.active, max: mine.max, now: Date.now(),
    });
  },
};

module.exports = { route };
