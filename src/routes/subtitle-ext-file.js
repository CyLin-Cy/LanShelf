'use strict';

/* T-20261218-12 (Q-06): /api/subtitle/ext/file (serve an already converted external subtitle).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel/name from query; c = await checkExtSub(rel, name, user); c.err -> sendError(c.err[0], c.err[1]);
     - hit = readSubCache(extSubCachePaths(c.abs, c.st, c.subAbs, c.subSt).meta);
       !hit -> 404 这条外挂字幕还没转好;
     - serveRaw(req, res, hit.file, download === '1'). */

const route = {
  path: '/api/subtitle/ext/file',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'serve converted external subtitle via checkExtSub + readSubCache(extSubCachePaths) + serveRaw(download?); 404 when not converted yet',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const name = u.searchParams.get('name') || '';
    const chk = await c.checkExtSub(rel, name, c.user);
    if (chk.err) return c.sendError(res, chk.err[0], chk.err[1]);
    // 只发**已经转好**的:没转好就 404, 让前端照旧走 /api/subtitle/ext 去等.
    // 统一从 subs/ 发(不直发原文件):这样只要过 readSubCache 的路径校验, 不做双套校验.
    const hit = c.readSubCache(c.extSubCachePaths(chk.abs, chk.st, chk.subAbs, chk.subSt).meta);
    if (!hit) return c.sendError(res, 404, '这条外挂字幕还没转好');
    return c.serveRaw(req, res, hit.file, u.searchParams.get('download') === '1');
  },
};

module.exports = { route };
