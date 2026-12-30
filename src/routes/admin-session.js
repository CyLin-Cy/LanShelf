'use strict';

/* T-20261218-12 (Q-06): DELETE /api/admin/session route module.
   Migrated from the inline branch in server.js handleAdminApi.
   Kick granularities are checked in precedence order sid > others > user:
     ?sid=<12 hex>   exact admin session (public id); remote needs kickOthers unless it is own session/name
     ?others=1       sessions matching (local ? all : own name or kickBatch); remote adds own name to content drops
     ?user=<name>    all sessions of one account; remote without name kicks self, local requires the name
   Behavior and audit records are unchanged from the inline branch. */

const route = {
  path: '/api/admin/session',
  methods: ['DELETE'],
  auth: 'admin',
  perm: 'kickOthers / kickBatch',
  note: 'admin session kick by sid / others / user; audit admin.session.kick',
  handler(ctx) {
    const c = ctx || {};
    const { req, res, who, u, admPerm, sendJson, sendError } = c;
    const wantSid = String(u.searchParams.get('sid') || '').toLowerCase();
    const target = String(u.searchParams.get('user') || '');
    const others = u.searchParams.get('others') === '1';
    const selfHash = who.session ? who.session.sidHash : null;
    const isSelfName = (n) => String(n || '').toLowerCase() === String(who.user || '').toLowerCase();
    const via = who.viaLocal ? 'local' : 'remote';

    if (wantSid) {
      if (!c.SID_PUB_RE.test(wantSid)) return sendError(res, 400, '会话标识不对');
      const hit = c.findSessionByPub(wantSid);
      if (!hit) return sendJson(res, 200, { ok: true, missing: true });
      const [key, s] = hit;
      if (!who.viaLocal && key !== selfHash && !isSelfName(s.user) && !admPerm(req, 'kickOthers')) {
        return sendError(res, 403, '当前账号没有[当前会话]操作权限, 请联系管理员开放');
      }
      c.removeAdminSession(key);
      c.dropContentSessionsFor(s.user, 'kicked-by-session');
      c.adminAudit({ ip: c.clientIp(req), user: who.user, via, action: 'admin.session.kick', target: 'sid:' + wantSid, ok: true });
      c.log('已下线一个远程会话: ' + s.user + '(来源 ' + s.ip + ')');
      return sendJson(res, 200, { ok: true });
    }

    if (others) {
      const removed = c.dropAdminSessions((s) => who.viaLocal || isSelfName(s.user) || admPerm(req, 'kickBatch'));
      const n = removed.length;
      const kickedUsers = new Set();
      for (const s of removed) kickedUsers.add(String(s.user).toLowerCase());
      if (!who.viaLocal && who.user) kickedUsers.add(String(who.user).toLowerCase());
      for (const uname of kickedUsers) c.dropContentSessionsFor(uname, 'kicked-batch');
      c.adminAudit({ ip: c.clientIp(req), user: who.user, via, action: 'admin.session.kick', target: 'others+' + n, ok: true });
      c.log('已下线 ' + n + ' 个远程会话');
      return sendJson(res, 200, { ok: true, count: n });
    }

    if (!who.viaLocal) {
      if (target && target.toLowerCase() !== String(who.user || '').toLowerCase()
        && !admPerm(req, 'kickOthers')) {
        return sendError(res, 403, '当前账号没有[当前会话]操作权限, 请联系管理员开放');
      }
      if (target && target.toLowerCase() !== String(who.user || '').toLowerCase()) {
        c.dropUserSessions(target, 'kicked-by-remote-admin');
        c.log('远程管理员已踢掉 ' + target + ' 的会话');
      } else {
        if (who.session) c.removeAdminSession(who.session.sidHash);
        c.dropContentSessionsFor(who.user, 'kicked-self');
      }
      c.adminAudit({ ip: c.clientIp(req), user: who.user, via: 'remote', action: 'admin.session.kick', target: target || 'self', ok: true });
      return sendJson(res, 200, { ok: true });
    }
    if (!target) return sendError(res, 400, '需要 ?user=<名字>');
    c.dropUserSessions(target, 'kicked-by-local');
    c.log('已踢掉 ' + target + ' 的远程管理员会话');
    return sendJson(res, 200, { ok: true });
  },
};

module.exports = { route };
