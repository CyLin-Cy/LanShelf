'use strict';

/* T-20261218-12 (Q-06): POST /api/admin/login (public SCRAM step 2).
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical: body parse, host/cross-site, wait limit, remoteEnabled gate,
   adminLoginVerify, generic 401 failure text + noteAdminFail + audit, clearAdminFail,
   createAdminSession + audit + login log, 200 response with sid/serverSig/user/role/
   idleMinutes/maxMinutes/expiresAt. */

const route = {
  path: '/api/admin/login',
  methods: ['POST'],
  auth: 'public',
  perm: null,
  note: 'public SCRAM login step; verify proof, create admin session, generic 401 on failure',
  async handler(ctx) {
    const c = ctx || {};
    const res = c.res;
    let body;
    try { body = await c.readJsonBody(c.req); } catch (e) { return c.sendError(res, 400, e.message); }
    /* T-20261230-08 (A-02/A-04): 用户名按统一口径 trim 后用于限速/审计/校验;
       超长输入由 adminLoginVerify 判 bad-request, 路由不写退避表, 审计 user 截断到上限. */
    const user = c.normAdminName(body && body.user);
    const nameMax = Number(c.ADMIN_NAME_MAX) > 0 ? Number(c.ADMIN_NAME_MAX) : 64;
    const auditUser = user.length > nameMax ? user.slice(0, nameMax) : user;
    const src = c.evaluateSource(c.req);
    if (!src.hostAllowed || src.explicitCrossSite) {
      return c.sendAdminDenied(res, { reason: 'denied' });
    }
    const isLocal = c.isTrustedLocalSource(src);
    const wait = c.adminWaitMs(c.req, user);
    if (wait > 0) return c.sendJson(res, 429, { error: '尝试过于频繁,请等 ' + Math.ceil(wait / 1000) + ' 秒', code: 'wait' });
    if (!c.getAdminCfg().remoteEnabled && !isLocal) {
      return c.sendAdminDenied(res, { reason: 'remote-off' });
    }
    const r = c.adminLoginVerify(Object.assign({}, body, { user }), c.req);
    if (!r.ok) {
      // 失败文案一律相同: 不告诉对方"用户不存在"还是"密码错"还是"不是管理员"
      /* A-09 (T-20261230-20): 退避表满导致本次失败未能登记时降级为 429; mock 未返回值 (undefined) 视为已登记. */
      let failNoted = true;
      if (user.length <= nameMax) failNoted = c.noteAdminFail(c.req, user) !== false;
      c.adminAudit({ ip: c.clientIp(c.req), user: auditUser, via: isLocal ? 'local' : 'remote', action: 'admin.login', ok: false, reason: r.code });
      if (!failNoted) return c.sendJson(res, 429, { error: '尝试过于频繁, 请稍后再试', code: 'wait' });
      return c.sendJson(res, 401, { error: '用户名或密码不正确,或这个账号不是管理员', code: 'login-failed' });
    }
    c.clearAdminFail(c.req, user);
    const { sid, s } = c.createAdminSession(r.rec, c.req);
    c.adminAudit({ ip: s.ip, user: s.user, via: 'remote', action: 'admin.login', ok: true, target: s.ua });
    /* 时限可能是不限(Infinity): 日志里写字面 "不限", 不能写成 Infinity 或 NaN */
    const idleTxt = Number.isFinite(s.idleMs) ? Math.round(s.idleMs / 60000) + ' 分钟' : '不限';
    const maxTxt = Number.isFinite(s.maxMs) ? Math.round(s.maxMs / 60000) + ' 分钟' : '不限';
    c.log('远程管理员已登录:' + s.user + '(来源 ' + s.ip + ', 空闲 ' + idleTxt + ' / 绝对 ' + maxTxt + ')');
    return c.sendJson(res, 200, {
      sid,
      serverSig: r.serverSig,
      user: s.user,
      role: s.role,
      idleMinutes: Number.isFinite(s.idleMs) ? Math.round(s.idleMs / 60000) : null,
      maxMinutes: Number.isFinite(s.maxMs) ? Math.round(s.maxMs / 60000) : null,
      expiresAt: Number.isFinite(s.maxMs) ? s.created + s.maxMs : null,
    });
  },
};

module.exports = { route };
