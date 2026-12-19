'use strict';

/* T-20261218-12 (Q-06): DELETE /api/admin/audit (clear audit log with trail).
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical:
     - requires the auditDel permission (admPerm(req, 'auditDel'));
       local denial text differs from remote denial text as before;
     - truncates the audit file; ENOENT is idempotent success; other errors
       update auditHealth.writeFails/lastError/lastFailAt, diag, and return 500;
     - writes a strict audit record admin.audit.clear; failure returns 500;
     - success logs the clear message and returns 200 { ok: true }.
   Only DELETE is declared here; GET /api/admin/audit stays in the inline branch. */

const route = {
  path: '/api/admin/audit',
  methods: ['DELETE'],
  auth: 'admin',
  perm: 'auditDel',
  note: 'clear admin audit log, idempotent on ENOENT, strict audit trail admin.audit.clear',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req, res = c.res, who = c.who;
    if (!c.admPerm(req, 'auditDel')) {
      return c.sendError(res, 403, who.viaLocal
        ? '删除审计失败' : '删除审计未开放(需要[管理审计]删除权限)');
    }
    try {
      await c.fsp.truncate(c.ADMIN_AUDIT_FILE, 0);
    } catch (e) {
      if (!e || e.code !== 'ENOENT') {
        c.auditHealth.writeFails++;
        c.auditHealth.lastError = c.cleanLogText((e && e.message) || String(e), 240);
        c.auditHealth.lastFailAt = Date.now();
        try { c.diag('audit truncate failed errno=' + ((e && e.code) || '')); } catch { /* ignore */ }
        return c.sendError(res, 500, '删除审计失败: ' + ((e && e.message) || e));
      }
      // ENOENT: audit file does not exist yet, idempotent success.
    }
    if (!c.adminAuditStrict({ ip: c.clientIp(req), user: who.user, via: who.viaLocal ? 'local' : 'remote', action: 'admin.audit.clear', ok: true })) {
      return c.sendError(res, 500, '删除审计后写入删除记录失败: ' + (c.auditHealth.lastError || '未知错误'));
    }
    c.log('管理审计已清空(留一条删除记录)');
    return c.sendJson(res, 200, { ok: true });
  },
};

module.exports = { route };
