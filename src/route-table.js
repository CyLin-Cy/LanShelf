'use strict';

/* T-20261218-12 (Q-06): declarative route table and executor.
   Each route entry states its path, allowed HTTP methods, auth/perm metadata and
   a handler. Adding a route becomes adding an entry (and a handler module);
   the server no longer needs another inline if-branch.

   Entry shape:
     {
       path: '/api/...',                    // exact path, no query string
       methods: ['GET', 'HEAD'],            // upper-case HTTP methods accepted
       auth: 'admin' | 'local' | 'public',  // coarse auth class for audit/review
       perm: null | 'sessionsView' | ...,   // fine-grained permission key, if any
       note: 'human readable purpose',
       handler(ctx)                         // returns true when handled
     }
   T-20261219 (Q-06, 第 44 个迁移): 除 /api/ 前缀外也允许精确的非 API 路径 /file
   (播放器直出/下载入口), 其余非 /api/ 路径仍拒绝.
   `match()` returns the first entry whose path matches and whose methods include
   the raw request method; a path with wrong method still matches so the handler
   can emit 405 with Allow (the server decides). `list()` returns metadata only. */

const EXACT_EXTRA_PATHS = new Set(['/file']);

function createRouteTable(routes) {
  const list = Array.isArray(routes) ? routes.slice() : [];
  for (const r of list) {
    if (!r || typeof r.path !== 'string' || (!r.path.startsWith('/api/') && !EXACT_EXTRA_PATHS.has(r.path))) {
      throw new TypeError('route-table: path must start with /api/ (or be /file)');
    }
    if (!Array.isArray(r.methods) || !r.methods.length) {
      throw new TypeError('route-table: methods required for ' + r.path);
    }
    if (typeof r.handler !== 'function') {
      throw new TypeError('route-table: handler required for ' + r.path);
    }
  }

  function match(pathname, method) {
    const p = String(pathname || '');
    const m = String(method || '').toUpperCase();
    for (const r of list) {
      if (r.path !== p) continue;
      if (r.methods.includes('*') || r.methods.includes(m)) return r;
    }
    return null;
  }

  function pathOf(pathname) {
    const p = String(pathname || '');
    for (const r of list) if (r.path === p) return r;
    return null;
  }

  function allowed(pathname) {
    /* T-20261230-22 (D-14): 同一路径可由多个条目按方法拆分, Allow 必须合并去重. */
    const p = String(pathname || '');
    const out = [];
    let found = false;
    for (const r of list) {
      if (r.path !== p) continue;
      found = true;
      if (r.methods.includes('*')) return ['*'];
      for (const m of r.methods) if (!out.includes(m)) out.push(m);
    }
    return found ? out : null;
  }

  /* Raw-method resolution used by the server dispatch: an exact method match
     wins; otherwise a path route may opt in to handling wrong methods itself
     (onMethodMismatch: '405') so the handler can emit 405 + Allow. Routes that
     do not opt in stay untouched and fall through exactly as before. */
  function resolve(pathname, method) {
    const hit = match(pathname, method);
    if (hit) return hit;
    const p = String(pathname || '');
    for (const r of list) {
      if (r.path === p && r.onMethodMismatch === '405') return r;
    }
    return null;
  }

  function listMeta() {
    return list.map((r) => ({
      path: r.path,
      methods: r.methods.slice(),
      auth: r.auth || 'unknown',
      perm: r.perm || null,
      note: r.note || '',
    }));
  }

  return { match, resolve, pathOf, allowed, list: listMeta, size: () => list.length };
}

module.exports = { createRouteTable };
