'use strict';

/* T-20261218-12 (Q-06): /api/dims (image dimensions with shared cache).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - resolvePath -> 404 这个文件不在列表里,或路径越界;
     - kindOf(abs) !== 'image' -> 415 不是图片;
     - await readImageSizeCached(abs); null -> 415 读不出尺寸;
     - 200 { width: dim.width, height: dim.height }. */

const route = {
  path: '/api/dims',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'image dimensions via readImageSizeCached; 415 for non-image or unreadable size',
  async handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件不在列表里,或路径越界');
    if (c.kindOf(abs) !== 'image') return c.sendError(c.res, 415, '不是图片');
    const dim = await c.readImageSizeCached(abs);
    if (!dim) return c.sendError(c.res, 415, '读不出尺寸');
    return c.sendJson(c.res, 200, { width: dim.width, height: dim.height });
  },
};

module.exports = { route };
