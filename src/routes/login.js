'use strict';

/* T-20261218-12 (Q-06): POST /api/login (content login entry).
   Migrated from the inline branch in server.js handle() (before checkAuth).
   Behavior kept identical:
     - POST only (non-POST falls through as before);
     - evaluateSource host/cross-site check -> 403 请求来源不受信任;
     - await handleContentLogin(req, res) (all login logic stays in server.js). */

const route = {
  path: '/api/login',
  methods: ['POST'],
  auth: 'public',
  perm: null,
  note: 'content login entry; host/cross-site check then handleContentLogin',
  async handler(ctx) {
    const c = ctx || {};
    const src = c.evaluateSource(c.req);
    if (!src.hostAllowed || src.explicitCrossSite) return c.sendError(c.res, 403, '请求来源不受信任');
    await c.handleContentLogin(c.req, c.res);
    return;
  },
};

module.exports = { route };
