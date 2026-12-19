'use strict';

/* T-20261218-12 (Q-06): /api/shutdown (graceful shutdown, tray local token only).
   Migrated from the inline branch in server.js handle() before content auth.
   Dispatched by preAuthRouteTable before checkAuth, like /api/login and /api/logout.
   Declares methods ['POST'] plus onMethodMismatch: '405' so EVERY method on this path
   reaches the handler exactly like the original inline branch did (which answered
   non-POST with its own 405 body instead of the generic global method guard).
   Behavior kept identical:
     - req.method !== 'POST' -> res.setHeader('Allow', 'POST'); sendError(res, 405, '只支持 POST');
     - src = evaluateSource(req); okToken = loopback && hostLoopback && hostAllowed &&
       tokenValid && !explicitCrossSite; !okToken -> sendJson(res, 403,
       { error: '需要本机托盘令牌', code: 'local-token-required' }) (no Connection header, no finish hook);
     - ok -> res.setHeader('Connection', 'close');
       res.on('finish', () => setImmediate(() => beginShutdown('api/shutdown', 0)));
       sendJson(res, 200, { ok: true }). */

const route = {
  path: '/api/shutdown',
  methods: ['POST'],
  auth: 'public',
  perm: null,
  onMethodMismatch: '405',
  note: 'graceful shutdown; POST only with loopback+host-loopback+host-allowed+token-valid+not-cross-site; finish then setImmediate beginShutdown',
  handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return c.sendError(res, 405, '只支持 POST');
    }
    const src = c.evaluateSource(req);
    const okToken = Boolean(src.loopback && src.hostLoopback && src.hostAllowed && src.tokenValid && !src.explicitCrossSite);
    if (!okToken) return c.sendJson(res, 403, { error: '需要本机托盘令牌', code: 'local-token-required' });
    res.setHeader('Connection', 'close');
    res.on('finish', () => setImmediate(() => c.beginShutdown('api/shutdown', 0)));
    return c.sendJson(res, 200, { ok: true });
  },
};

module.exports = { route };
