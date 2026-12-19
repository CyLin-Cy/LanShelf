'use strict';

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
    return c.sendJson(c.res, 200, Object.assign({}, c.playJobsSnapshot(), { now: Date.now() }));
  },
};

module.exports = { route };
