'use strict';

/* T-20261218-12 (Q-06): /api/play/done (recent play-done events since timestamp).
   Migrated from the inline branch in server.js handle() (after checkAuth).
   The original branch accepted any method; methods ['*'] preserves that. */

const route = {
  path: '/api/play/done',
  methods: ['*'],
  auth: 'content',
  perm: null,
  note: 'recent play-done events filtered by ?since= (any method, same as original branch)',
  handler(ctx) {
    const c = ctx || {};
    const since = Number(c.u.searchParams.get('since')) || 0;
    const events = c.playDone.filter((e) => e.at > since).map((e) => Object.assign({}, e));
    return c.sendJson(c.res, 200, { events, now: Date.now() });
  },
};

module.exports = { route };
