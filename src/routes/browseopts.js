'use strict';

/* T-20261218-12 (Q-06): /api/browseopts (GET read, POST update hideSystem).
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - requires admin for any method (403 需要管理员);
     - POST requires admPerm(req, 'browseopts') (403 specific message);
     - POST body parse errors -> 400 message; updateBrowseOpts field-level update
       of hideSystem when boolean; save error -> sendCfgSaveError; 200 upd.next;
       - GET/HEAD -> 200 getBrowseOpts(); other methods -> 405 with Allow: GET, HEAD, POST.
       T-20261230-20 (A-10): methods narrowed from ['*'] to GET/HEAD/POST. */

const route = {
  path: '/api/browseopts',
  methods: ['GET', 'HEAD', 'POST'],
  auth: 'admin',
  perm: 'browseopts (POST only)',
  note: 'browse options: GET returns getBrowseOpts(); POST updates hideSystem under browseopts permission',
  async handler(ctx) {
    const c = ctx || {};
    const adm = c.requireAdmin(c.req);
    if (!adm.ok) return c.sendError(c.res, 403, '需要管理员');
    const method = (c.req && c.req.method) || 'GET';
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
      return (typeof c.sendMethodNotAllowed === 'function')
        ? c.sendMethodNotAllowed(c.res, ['GET', 'HEAD', 'POST'])
        : c.sendError(c.res, 405, '只支持 GET / HEAD / POST');
    }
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
