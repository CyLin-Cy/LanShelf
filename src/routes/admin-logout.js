'use strict';

/* T-20261218-12 (Q-06): POST /api/admin/logout route module.
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical:
     - only POST is handled; other methods fall through (no route match);
     - when the caller has a bound admin session, hash is removed and a
       best-effort admin.logout audit record is written with the session ip;
     - response is 200 { ok: true }. */

const route = {
  path: '/api/admin/logout',
  methods: ['POST'],
  auth: 'admin',
  perm: null,
  note: 'admin logout; removes bound admin session and audits admin.logout',
  handler(ctx) {
    const c = ctx || {};
    if (c.method !== 'POST') return c.sendMethodNotAllowed(c.res, ['POST']);
    if (c.who && c.who.session) {
      c.removeAdminSession(c.who.session.sidHash);
      c.adminAudit({
        ip: c.who.session.ip,
        user: c.who.session.user,
        via: 'remote',
        action: 'admin.logout',
        ok: true,
      });
    }
    return c.sendJson(c.res, 200, { ok: true });
  },
};

module.exports = { route };
