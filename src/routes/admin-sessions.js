'use strict';

/* T-20261218-12 (Q-06): GET/HEAD /api/admin/sessions route module.
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical:
     - only GET/HEAD (method normalized by caller; raw HEAD allowed here too);
     - non-GET returns 405 with Allow;
     - seeAll uses admPerm(req, 'sessionsView') so per-account permission wins;
     - response is { sessions: [...] }. */

const route = {
  path: '/api/admin/sessions',
  methods: ['GET', 'HEAD'],
  onMethodMismatch: '405',
  auth: 'admin',
  perm: 'sessionsView',
  note: 'admin session list; per-account sessionsView permission controls seeAll',
  handler(ctx) {
    const c = ctx || {};
    const method = c.method === 'HEAD' ? 'GET' : String(c.method || 'GET').toUpperCase();
    if (method !== 'GET') {
      return c.sendMethodNotAllowed(c.res, ['GET', 'HEAD']);
    }
    const seeAll = c.admPerm(c.req, 'sessionsView');
    const all = c.listAdminSessions({
      seeAll,
      selfHash: c.who && c.who.session ? c.who.session.sidHash : '',
    });
    return c.sendJson(c.res, 200, { sessions: all });
  },
};

module.exports = { route };
