'use strict';

/* T-20261218-12 (Q-06): /api/searchcfg POST (search config actions).
   Migrated from the inline branch in server.js handle() (originally before the global method
   guard; now dispatched by mainRouteTable before that guard). The GET/HEAD half of the same
   path lives in src/routes/searchcfg.js.
   Only POST reaches this handler; other methods resolve to null here and keep their original
   flow (GET/HEAD reach the GET route, the rest hit the global method guard).
   Behavior kept identical:
     - requireAdmin fail -> 403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员);
     - !admPerm('search') -> 403 未开放[搜索与索引]操作权限 (before reading the body);
     - readJsonBody fail -> 400 e.message; action defaults to 'set';
     - reindex: r = reindexSearch(); log 搜索索引已重建:<丢掉旧的 fmtBytes(freed)|之前还没有索引>;
       broadcastInvalidate(['sridx']); 200 { removed: r.had, freed: r.freed, ...indexStat() };
     - deleteidx: r = deleteSearchIdx(); !r.ok -> 409 正在扫描/重建索引,等它结束再删(不然扫完又会把文件写回来);
       log 搜索索引已删除:<腾出 fmtBytes(freed)|之前还没有索引>; broadcastInvalidate(['sridx']);
       200 { removed: r.had, freed: r.freed, ...indexStat() };
     - defaults: lim = { ...SEARCH_CFG_DEFAULT } with engine deleted; updateSearchCfg(d => Object.assign(d, lim)),
       save error -> sendCfgSaveError; info = applySearchCfgChange(before, next);
       log 搜索设置已恢复默认:<JSON next>; 200 { cfg: next, defaults: SEARCH_CFG_DEFAULT,
       effective: searchCfgEffective(), envLocked: Object.keys(SEARCH_ENV), ...info };
     - set: incoming = body.cfg object or {}; updateSearchCfg(d => for each key of
       Object.keys(SEARCH_CFG_DEFAULT) if incoming[k] !== undefined d[k] = incoming[k]), save error
       -> sendCfgSaveError; info = applySearchCfgChange(before, next); log 搜索设置已更新:<JSON next>;
       200 same shape as defaults;
     - other action -> 400 action 只能是 set / defaults / reindex / deleteidx. */

const route = {
  path: '/api/searchcfg',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'search config actions set/defaults/reindex/deleteidx; admin + search perm before body read',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    if (!c.requireAdmin(req).ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (!c.admPerm(req, 'search')) return c.sendError(res, 403, '未开放[搜索与索引]操作权限');
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    const action = String((body && body.action) || 'set');

    // 重建索引:删文件 + 丢内存 + 立刻后台重扫.以前在托盘菜单里, 现在在设置页"搜索与索引".
    if (action === 'reindex') {
      const r = c.reindexSearch();
      c.log(`搜索索引已重建:${r.had ? `丢掉旧的 ${c.fmtBytes(r.freed)}` : '之前还没有索引'}`);
      c.broadcastInvalidate(['sridx']);
      return c.sendJson(res, 200, { removed: r.had, freed: r.freed, ...c.indexStat() });
    }

    // 删除索引:只删那份缓存文件,不重建(设置页"搜索与索引"的'重建索引'框里那颗'删除索引',2026-10 用户要求).
    if (action === 'deleteidx') {
      const r = c.deleteSearchIdx();
      if (!r.ok) return c.sendError(res, 409, '正在扫描/重建索引,等它结束再删(不然扫完又会把文件写回来)');
      c.log(`搜索索引已删除:${r.had ? `腾出 ${c.fmtBytes(r.freed)}` : '之前还没有索引'}`);
      c.broadcastInvalidate(['sridx']);
      return c.sendJson(res, 200, { removed: r.had, freed: r.freed, ...c.indexStat() });
    }

    if (action === 'defaults') {
      // 上限与节奏面板的[恢复默认]只恢复本面板的六项数值(2026-10-30 用户定案):
      // 引擎档不在这个面板, 不跟着动 -- 原来整张 SEARCH_CFG_DEFAULT 写回,
      // 默认表里的 engine:'auto' 把用户选的档连带抹掉, 越级了.
      const lim = { ...c.SEARCH_CFG_DEFAULT };
      delete lim.engine;
      let upd;
      try { upd = await c.updateSearchCfg((d) => { Object.assign(d, lim); }); } catch (e) { return c.sendCfgSaveError(res, e); }
      const before = upd.before;
      const next = upd.next;
      const info = c.applySearchCfgChange(before, next);
      c.log('搜索设置已恢复默认:' + JSON.stringify(next));
      return c.sendJson(res, 200, {
        cfg: next, defaults: c.SEARCH_CFG_DEFAULT, effective: c.searchCfgEffective(),
        envLocked: Object.keys(c.SEARCH_ENV), ...info,
      });
    }

    if (action === 'set') {
      const incoming = (body && body.cfg && typeof body.cfg === 'object') ? body.cfg : {};
      let upd;
      try {
        upd = await c.updateSearchCfg((d) => {
          for (const k of Object.keys(c.SEARCH_CFG_DEFAULT)) if (incoming[k] !== undefined) d[k] = incoming[k];
        });
      } catch (e) { return c.sendCfgSaveError(res, e); }
      const before = upd.before;
      const next = upd.next;
      const info = c.applySearchCfgChange(before, next);
      c.log('搜索设置已更新:' + JSON.stringify(next));
      return c.sendJson(res, 200, {
        cfg: next, defaults: c.SEARCH_CFG_DEFAULT, effective: c.searchCfgEffective(),
        envLocked: Object.keys(c.SEARCH_ENV), ...info,
      });
    }

    return c.sendError(res, 400, 'action 只能是 set / defaults / reindex / deleteidx');
  },
};

module.exports = { route };
