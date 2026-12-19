'use strict';

/* T-20261218-12 (Q-06): /api/subtitle/ext (external subtitle conversion readiness).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel/name from query; c = await checkExtSub(rel, name, user); c.err -> sendError(c.err[0], c.err[1]);
     - try return sendJson(res, 200, await extractExtSubtitle(c.abs, c.st, c.subAbs, c.subSt, name));
     - catch: log('转外挂字幕失败:', rel, name, (e && e.message) || e);
       200 { ready:false, message: '转外挂字幕失败: ' + ((e && e.message) || '未知错误') }. */

const route = {
  path: '/api/subtitle/ext',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'external subtitle validation via checkExtSub + conversion via extractExtSubtitle; errors logged and returned as 200 failure JSON',
  async handler(ctx) {
    const c = ctx || {};
    const res = c.res;
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const name = u.searchParams.get('name') || '';
    const chk = await c.checkExtSub(rel, name, c.user);
    if (chk.err) return c.sendError(res, chk.err[0], chk.err[1]);
    try {
      return c.sendJson(res, 200, await c.extractExtSubtitle(chk.abs, chk.st, chk.subAbs, chk.subSt, name));
    } catch (e) {
      c.log('转外挂字幕失败:', rel, name, (e && e.message) || e);
      return c.sendJson(res, 200, { ready: false, message: '转外挂字幕失败: ' + ((e && e.message) || '未知错误') });
    }
  },
};

module.exports = { route };
