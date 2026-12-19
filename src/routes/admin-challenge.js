'use strict';

/* T-20261218-12 (Q-06): POST /api/admin/challenge (public SCRAM step 1).
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical:
     - JSON body parse errors -> 400 with the parse message;
     - bad host / cross-site -> sendAdminDenied { reason: 'denied' };
     - rate-limit wait -> 429 { error, code: 'wait' };
     - remote disabled and not trusted local -> sendAdminDenied { reason: 'remote-off' };
     - adminChallenge(user, req) result -> admin.challenge audit, Retry-After: 60 on 429,
       sendJson(r.status, r.body). */

const route = {
  path: '/api/admin/challenge',
  methods: ['POST'],
  auth: 'public',
  perm: null,
  note: 'public SCRAM challenge step; host/cross-site checks, admin wait limit, remoteEnabled gate',
  async handler(ctx) {
    const c = ctx || {};
    let body;
    try { body = await c.readJsonBody(c.req); } catch (e) { return c.sendError(c.res, 400, e.message); }
    const user = String((body && body.user) || '');
    const src = c.evaluateSource(c.req);
    if (!src.hostAllowed || src.explicitCrossSite) {
      return c.sendAdminDenied(c.res, { reason: 'denied' });
    }
    const isLocal = c.isTrustedLocalSource(src);
    const wait = c.adminWaitMs(c.req, user);
    if (wait > 0) return c.sendJson(c.res, 429, { error: '尝试过于频繁,请等 ' + Math.ceil(wait / 1000) + ' 秒', code: 'wait' });
    if (!c.getAdminCfg().remoteEnabled && !isLocal) {
      return c.sendAdminDenied(c.res, { reason: 'remote-off' });
    }
    const r = c.adminChallenge(user, c.req);
    c.adminAudit({ ip: c.clientIp(c.req), user, via: isLocal ? 'local' : 'remote', action: 'admin.challenge', ok: r.status === 200 });
    if (r.status === 429) c.res.setHeader('Retry-After', '60');
    return c.sendJson(c.res, r.status, r.body);
  },
};

module.exports = { route };
