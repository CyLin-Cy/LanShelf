'use strict';

/* T-20261218-12 (Q-06): GET/HEAD /api/stats route module.
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - requires admin (requireAdmin -> sendAdminDenied when not ok);
     - only GET/HEAD allowed (raw method check), others 405 + Allow: GET, HEAD;
     - response is the runtime snapshot built by createStatsSnapshot. */

const route = {
  path: '/api/stats',
  methods: ['GET', 'HEAD'],
  onMethodMismatch: '405',
  auth: 'admin',
  perm: null,
  note: 'runtime stats snapshot: memory/eventLoop/caches/cacheBytes/search/limits/playQueue',
  handler(ctx) {
    const c = ctx || {};
    const adm = c.requireAdmin(c.req);
    if (!adm.ok) return c.sendAdminDenied(c.res, adm);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      return c.sendMethodNotAllowed(c.res, ['GET', 'HEAD']);
    }
    return c.sendJson(c.res, 200, c.snapshot());
  },
};

module.exports = { route };
