'use strict';

/* T-20261218-12 (Q-06): /api/browseopts (GET read, POST update hideSystem).
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - requires admin for any method (403 需要管理员);
     - POST requires admPerm(req, 'browseopts') (403 specific message);
     - POST body parse errors -> 400 message; updateBrowseOpts field-level update
       of hideSystem when boolean; save error -> sendCfgSaveError; 200 upd.next;
     - non-POST (any method, original returned 200) -> 200 getBrowseOpts(). */

const route = {
  path: '/api/browseopts',
  methods: ['*'],
  auth: 'admin',
  perm: 'browseopts (POST only)',
  note: 'browse options: GET returns getBrowseOpts(); POST updates hideSystem under browseopts permission',
  async handler(ctx) {
    const c = ctx || {};
    const adm = c.requireAdmin(c.req);
    if (!adm.ok) return c.sendError(c.res, 403, '需要管理员');
    if (c.req.method === 'POST') {
      if (!c.admPerm(c.req, 'browseopts')) {
        return c.sendError(c.res, 403, '当前账号没有[隐藏系统文件夹]操作权限, 请联系管理员开放');
      }
      let body;
      try { body = await c.readJsonBody(c.req); } catch (e) { return c.sendError(c.res, 400, e.message); }
      try {
        const upd = await c.updateBrowseOpts((d) => {
          if (body && typeof body.hideSystem === 'boolean') d.hideSystem = body.hideSystem;
        });
        return c.sendJson(c.res, 200, upd.next);
      } catch (e) { return c.sendCfgSaveError(c.res, e); }
    }
    return c.sendJson(c.res, 200, c.getBrowseOpts());
  },
};

module.exports = { route };
