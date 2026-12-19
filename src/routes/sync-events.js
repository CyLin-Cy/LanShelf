'use strict';

/* T-20261218-12 (Q-06): GET /api/sync/events (SSE invalidation stream).
   Migrated from the inline branch in server.js handle() (before checkAuth).
   Behavior kept identical: GET only (non-GET falls through); all token/host checks
   and stream handling remain in handleSyncEvents(req, res). */

const route = {
  path: '/api/sync/events',
  methods: ['GET'],
  auth: 'public',
  perm: null,
  note: 'SSE invalidation stream; token/host validation stays inside handleSyncEvents',
  handler(ctx) {
    const c = ctx || {};
    return c.handleSyncEvents(c.req, c.res);
  },
};

module.exports = { route };
