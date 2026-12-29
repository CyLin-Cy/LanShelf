'use strict';

/* T-20261218-12 (Q-06): POST /api/logout (content session logout).
   Migrated from the inline branch in server.js handle() (before checkAuth).
   Behavior kept identical:
     - POST only (non-POST falls through as before);
     - evaluateSource host/cross-site check -> 403 请求来源不受信任;
     - read current content session user via contentSessionFrom before drop;
     - dropContentSession(req), clear fb-sid cookie (HttpOnly, SameSite=Lax, Max-Age=0),
       best-effort adminAudit action='logout' target=user ('' when no session),
       sendJson 200 { ok: true }. */

const route = {
  path: '/api/logout',
  methods: ['POST'],
  auth: 'public',
  perm: null,
  note: 'content session logout; clears fb-sid cookie; host/cross-site checked',
  handler(ctx) {
    const c = ctx || {};
    const src = c.evaluateSource(c.req);
    if (!src.hostAllowed || src.explicitCrossSite) return c.sendError(c.res, 403, '请求来源不受信任');
    let user = '';
    if (typeof c.contentSessionFrom === 'function') {
      try {
        const cs = c.contentSessionFrom(c.req);
        if (cs && cs.user) user = String(cs.user);
      } catch (_) { user = ''; }
    }
    c.dropContentSession(c.req);
    c.res.setHeader('Set-Cookie', c.CONTENT_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    if (typeof c.adminAudit === 'function') {
      c.adminAudit({
        ip: typeof c.clientIp === 'function' ? c.clientIp(c.req) : '',
        user, via: 'content', action: 'logout', target: user, ok: true, status: 200,
      });
    }
    return c.sendJson(c.res, 200, { ok: true });
  },
};

module.exports = { route };
