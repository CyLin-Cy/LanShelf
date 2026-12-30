'use strict';

const playOwner = require('../play-owner');

/* T-20261218-12 (Q-06): /api/play/done (recent play-done events since timestamp).
   Migrated from the inline branch in server.js handle() (after checkAuth).
   T-20261230-20 (A-10): methods narrowed to GET/HEAD/POST; GET/HEAD are read-only
   (events list), only POST with ?ack=1 may acknowledge/remove events. */

const route = {
  path: '/api/play/done',
  methods: ['GET', 'HEAD', 'POST'],
  auth: 'content',
  perm: null,
  note: 'recent play-done events filtered by ?since= (GET/HEAD/POST; only POST may ack)',
  handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rawCid = (u && u.searchParams) ? u.searchParams.get('cid') : '';
    const owner = playOwner.ownerKey(c.user, rawCid);
    if (u && u.searchParams && u.searchParams.get('ack') === '1') {
      const method = (c.req && c.req.method) || 'GET';
      if (method !== 'POST') {
        return (typeof c.sendMethodNotAllowed === 'function')
          ? c.sendMethodNotAllowed(c.res, ['GET', 'HEAD', 'POST'])
          : c.sendError(c.res, 405, '只支持 GET / HEAD / POST');
      }
      const rel = u.searchParams.get('rel') || '';
      const taskKey = u.searchParams.get('taskKey') || '';
      if (!taskKey && !rel) {
        if (typeof c.sendError === 'function') return c.sendError(c.res, 400, '缺少要确认的文件');
        return c.sendJson(c.res, 400, { error: '缺少要确认的文件' });
      }
      const removed = (owner && c.playDone && typeof c.playDone.ack === 'function')
        ? c.playDone.ack(owner, rel, taskKey) : 0;
      return c.sendJson(c.res, 200, { ok: true, removed, now: Date.now() });
    }
    const since = Number(u && u.searchParams ? u.searchParams.get('since') : 0) || 0;
    const events = (owner && c.playDone && typeof c.playDone.forOwner === 'function')
      ? c.playDone.forOwner(owner, since)
      : [];
    return c.sendJson(c.res, 200, { events, now: Date.now() });
  },
};

module.exports = { route };
