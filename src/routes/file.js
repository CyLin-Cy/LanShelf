'use strict';

/* T-20261218-12 (Q-06): /file (raw video/file serving with optional download).
   Migrated from the inline branch in server.js handle() (after content auth). The pre-auth
   /file direct-link token block (fileTokenOk -> viaToken) stays in handle() before checkAuth
   because it establishes the principal; this route only serves the file bytes after auth.
   Dispatched by mainRouteTable; GET/HEAD only, not opting in to onMethodMismatch so other
   methods keep the original global method guard (405 Allow: GET, HEAD).
   Behavior kept identical:
     - rel = rel||''; abs = resolvePath(rel, user);
       !abs -> sendError(404, '这个文件不在列表里,或路径越界');
     - return serveRaw(req, res, abs, download === '1'). */

const route = {
  path: '/file',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'raw file/video serving via resolvePath + serveRaw(download); pre-auth file token handling stays before checkAuth',
  handler(ctx) {
    const c = ctx || {};
    const rel = c.u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件不在列表里,或路径越界');
    return c.serveRaw(c.req, c.res, abs, c.u.searchParams.get('download') === '1');
  },
};

module.exports = { route };
