'use strict';

/* T-20261218-12 (Q-06): /api/covers (folder cover list + auto fallback switch).
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - requires admin (403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员));
     - GET -> 200 { covers: list, auto };
     - other non-POST -> 405 只支持 GET / POST;
     - POST requires admPerm(req, 'look') (403 未开放[封面图]操作权限);
     - body parse error -> 400 message; incoming = Array.isArray(body) ? body : body.covers;
       non-array -> 400 需要 { covers: ["1","01"], auto: true };
     - updateCovers field-level (list = incoming; auto only when boolean); save error via sendCfgSaveError;
     - log 文件夹缩略图名单已更新:<list|(空)> + auto hint; 200 { covers: next, auto }. */

const route = {
  path: '/api/covers',
  methods: ['*'],
  auth: 'admin',
  perm: 'look (POST only)',
  note: 'folder cover list and auto fallback switch; GET read, POST update under look permission',
  async handler(ctx) {
    const c = ctx || {};
    if (!c.requireAdmin(c.req).ok) return c.sendError(c.res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (c.req.method === 'GET') {
      const cv = c.getCovers();
      return c.sendJson(c.res, 200, { covers: cv.list, auto: cv.auto });
    }
    /* A-10 (T-20261230-20): 405 带 Allow 头 (文案不变); 旧 mock 无该函数时回退. */
    if (c.req.method !== 'POST') return (typeof c.sendMethodNotAllowed === 'function')
      ? c.sendMethodNotAllowed(c.res, ['GET', 'POST']) : c.sendError(c.res, 405, '只支持 GET / POST');
    if (!c.admPerm(c.req, 'look')) return c.sendError(c.res, 403, '未开放[封面图]操作权限');
    let body;
    try { body = await c.readJsonBody(c.req); } catch (e) { return c.sendError(c.res, 400, e.message); }
    const incoming = Array.isArray(body) ? body : (body && body.covers);
    if (!Array.isArray(incoming)) return c.sendError(c.res, 400, '需要 { covers: ["1","01"], auto: true }');
    let upd;
    try {
      upd = await c.updateCovers((d) => {
        d.list = incoming;
        if (body && typeof body.auto === 'boolean') d.auto = body.auto;
      });
    } catch (e) { return c.sendCfgSaveError(c.res, e); }
    const next = upd.next.list;
    const auto = upd.next.auto;
    c.log('文件夹缩略图名单已更新:' + (next.length ? next.join(',') : '(空)')
      + (auto ? ' | 名单没命中时自动用文件夹里第一张图片' : ' | 不自动找图'));
    return c.sendJson(c.res, 200, { covers: next, auto });
  },
};

module.exports = { route };
