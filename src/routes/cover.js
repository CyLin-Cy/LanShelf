'use strict';

/* T-20261218-12 (Q-06): /api/cover (folder cover lookup).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical, including the original folder-worded error texts:
     - resolvePath -> 404 这个文件夹不在列表里,或路径越界;
     - stat fail -> 404 文件夹不存在; not a directory -> 400 这不是文件夹;
     - coverCached(abs, fresh === '1') -> 200 { rel, cover: cover || null }. */

const route = {
  path: '/api/cover',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'folder cover lookup via coverCached(abs, fresh); returns { rel, cover|null }',
  async handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件夹不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(c.res, 404, '文件夹不存在'); }
    if (!st.isDirectory()) return c.sendError(c.res, 400, '这不是文件夹');
    const cover = await c.coverCached(abs, u.searchParams.get('fresh') === '1');
    return c.sendJson(c.res, 200, { rel, cover: cover || null });
  },
};

module.exports = { route };
