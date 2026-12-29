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
    /* T-20261230-08 (A-02/A-04): 用户名按统一口径 trim 后用于限速/审计/挑战;
       超长由 adminChallenge 拒绝 (400, 不写挑战表), 审计 user 截断到上限. */
    const user = c.normAdminName(body && body.user);
    const nameMax = Number(c.ADMIN_NAME_MAX) > 0 ? Number(c.ADMIN_NAME_MAX) : 64;
    const auditUser = user.length > nameMax ? user.slice(0, nameMax) : user;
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
    c.adminAudit({ ip: c.clientIp(c.req), user: auditUser, via: isLocal ? 'local' : 'remote', action: 'admin.challenge', ok: r.status === 200 });
    if (r.status === 429) c.res.setHeader('Retry-After', '60');
    return c.sendJson(c.res, r.status, r.body);
  },
};

module.exports = { route };
