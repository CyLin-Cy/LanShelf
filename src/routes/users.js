'use strict';

/* T-20261218-12 (Q-06): /api/users (account list / create / password / role / delete).
   Migrated from the inline branch in server.js handle() (after content auth, originally
   before mainRouteTable dispatch). Dispatched by mainRouteTable before the global method guard.
   Declares methods ['GET','POST'] plus onMethodMismatch: '405' so every method on this path
   reaches the handler exactly like the original inline branch (its own 405 body
   { error: '只支持 GET / POST' }, no Allow header).
   Behavior kept identical:
     - requireAdmin fail -> 403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员);
     - req.method === 'GET' -> 200 { users: publicUsers(true) };
     - other non-POST -> sendError(405, '只支持 GET / POST');
     - readJsonBody fail -> 400 e.message; action defaults 'set'; name trim; empty -> 400 用户名不能为空;
     - list = getUsers().slice(); ci lowercases; idxExact exact name, idxCi case-insensitive;
       non-role/delete action with idxExact < 0 && idxCi >= 0 -> 400 `已经有同名账号(${...}), 名字不区分大小写`;
     - remote (!adm.viaLocal) non-role action without admPerm('adminAcct'): target (delete -> idxCi else
       idxExact) is ROLE_ADMIN -> 403 当前账号没有[删除账号]操作权限, 请联系管理员开放;
     - role: require admPerm('grantRole') else 403 当前账号没有[设置管理员资格]操作权限, 请联系管理员开放;
       role must be ROLE_ADMIN or ROLE_VIEWER else 400 role 只能是 admin 或 viewer;
       idxCi < 0 -> 404 没有这个用户; same role -> 200 { users }; else replace record role,
       writeUsersFile error -> 500 写入 users.json 失败: <msg>; reloadUsers();
       non-admin role -> dropUserSessions(name, 'role-changed'); log 已把 <name> 的角色改为 <role>;
       200 { users: publicUsers(true) };
     - delete: next = list.filter ci(u.name) !== ci(name); unchanged -> 404 没有这个用户;
       writeUsersFile error -> 500 写入 users.json 失败: <msg>;
       updateAdminCfg remove userPerms keys lowercased === ci(name) (skip when none);
       if !skipped log 已清理账号的单独权限:<keys joined ', '>; failure only logged 清理账号权限失败:<msg>;
       reloadUsers(); authCache.clear(); dropUserSessions(name, 'user-deleted'); log 已删除用户:<name>;
       200 { users };
     - otherwise password path: password String(body.password||''); empty -> 400 密码不能为空;
       length < 8 -> 400 密码至少 8 位; makeUserRecord(name, password, idxExact>=0 ? existing role : ROLE_VIEWER);
       wasEmpty = list.length === 0; replace exact index or push; write error -> 500 写入 users.json 失败: <msg>;
       reloadUsers(); authCache.clear(); dropUserSessions(name, 'password-changed');
       log `${exact?已更新:已添加}用户:<name>(当前共 N 个)`; firstAccount = wasEmpty && list.length > 0;
       if firstAccount log 已添加第一个账号:<name>; 200 { users, ...(firstAccount ? { firstAccount:true,
       foldersAllVisible: getRoots().filter(r => r.users === undefined).length } : {}) }.
   T-20261230-10 (A-05): after action/name parse sets req.__auditAction =
   'users.' + action (set/role/delete) and req.__auditTarget = name, so the
   generic sendJson audit hook records the target account and the concrete action.
   GET and non-POST 405 branches return before these fields are set. */

const route = {
  path: '/api/users',
  methods: ['GET', 'POST'],
  auth: 'content',
  perm: null,
  onMethodMismatch: '405',
  note: 'account list/create/password/role/delete; requireAdmin first, own 405 body for other methods, remote adminAcct/grantRole gates',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const adm = c.requireAdmin(req);
    if (!adm.ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') return c.sendJson(res, 200, { users: c.publicUsers(true) });
    /* A-10 (T-20261230-20): 405 统一经 sendMethodNotAllowed 带 Allow 头 (文案保持 只支持 GET / POST); 旧 mock 无该函数时回退. */
    if (req.method !== 'POST') return (typeof c.sendMethodNotAllowed === 'function')
      ? c.sendMethodNotAllowed(res, ['GET', 'POST']) : c.sendError(res, 405, '只支持 GET / POST');
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    const action = String((body && body.action) || 'set');
    const name = String((body && body.name) || '').trim();
    const auditKind = action === 'role' ? 'role' : action === 'delete' ? 'delete' : 'set';
    if (req) {
      req.__auditAction = 'users.' + auditKind;
      req.__auditTarget = name;
    }
    if (!name) return c.sendError(res, 400, '用户名不能为空');
    const list = c.getUsers().slice();
    const ci = (s) => String(s).toLowerCase();
    // 两个下标各有各的用处:
    //   idxExact -- 建号/改密码只认**精确**名字. 大小写不同就当"已经有这个号了"打回,
    //               否则"想新建 Alice"会静默把 alice 改名 + 重置密码, 是很恶心的意外.
    //   idxCi    -- 改管理员资格/删号用不区分大小写的, 和登录,权限名单的口径保持一致.
    const idxExact = list.findIndex((u) => u.name === name);
    const idxCi = list.findIndex((u) => ci(u.name) === ci(name));
    if (action !== 'role' && action !== 'delete' && idxExact < 0 && idxCi >= 0) {
      return c.sendError(res, 400, `已经有同名账号(${list[idxCi].name}), 名字不区分大小写`);
    }

    /* 远程管理员默认只能管 viewer(矩阵 D1): 目标是 admin 账号的一律打回 -- 包括他自己.
       连"改自己的密码"也挡: 改密码会把自己的会话立刻作废(见下面的 dropUserSessions),
       远程做这件事纯属自锁, 真要改回那台电脑上改. 2026-10-31 起[修改 / 删除管理员账号]
       开着时放开这道(仍拿不到 role 动作, 那是另一项, 见下); 授/撤管理员在 action==='role'
       里还有一道更严的(grantRole). */
    if (action !== 'role' && !adm.viaLocal && !c.admPerm(req, 'adminAcct')) {
      const tgt = action === 'delete' ? list[idxCi] : list[idxExact];
      if (tgt && tgt.role === c.ROLE_ADMIN) {
        return c.sendError(res, 403, '当前账号没有[删除账号]操作权限, 请联系管理员开放');
      }
    }

    // 只改角色(授予 / 撤销管理员). 拆成独立 action 是因为它不需要重输密码,
    // 也不该把密码验证掺进权限变更里.
    if (action === 'role') {
      // 默认只有本机能授予管理员: 远程管理员一旦能自己发"管理员", 账号被攻破就等于永久驻留.
      // 远程是否允许由 [设置管理员资格] 操作权限 (grantRole) 决定, 默认关闭.
      if (!c.admPerm(req, 'grantRole')) return c.sendError(res, 403, '当前账号没有[设置管理员资格]操作权限, 请联系管理员开放');
      const role = String((body && body.role) || '');
      if (role !== c.ROLE_ADMIN && role !== c.ROLE_VIEWER) return c.sendError(res, 400, 'role 只能是 admin 或 viewer');
      if (idxCi < 0) return c.sendError(res, 404, '没有这个用户');
      if (list[idxCi].role === role) return c.sendJson(res, 200, { users: c.publicUsers(true) });
      /* "最后一个管理员不能降级"的闸 2026-10-24 晚解除(用户定案): 本机页面永远有完整管理员
         权限(requireAdmin), 身份级恢复(重建/改密/再授)本来就必须回现场, 这道闸拦不住任何
         合理操作, 只是把"先交接再降"焊死成唯一路径. 远程是否允许由上面 grantRole 闸决定. */
      list[idxCi] = Object.assign({}, list[idxCi], { role });
      try { c.writeUsersFile(list); } catch (e) { return c.sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
      c.reloadUsers();
      // 降级之后, 已经发出去的远程会话必须立刻作废(adminSessionFrom 每次也会复核, 这里是双保险)
      if (role !== c.ROLE_ADMIN) c.dropUserSessions(list[idxCi].name, 'role-changed');
      c.log(`已把 ${list[idxCi].name} 的角色改为 ${role}`);
      return c.sendJson(res, 200, { users: c.publicUsers(true) });
    }

    if (action === 'delete') {
      /* "不能删最后一个管理员"的闸 2026-10-24 晚解除(用户定案, 理由见 role 分支同款注释).
         注意"不能删自己"从来不是规则 -- >=2 管理员时删自己这个账号是允许的
         (旧注释写的"不能删自己"与实现不符, 2026-10-24 修). 删自己不禁,
         后果由确认框文案说(登录立刻失效).
         远程仍然删不了任何管理员账号 -- 上面"远程只能管理普通账号"那道 403 在前面挡着,
         这里拆闸只放开本机. */
      const next = list.filter((u) => ci(u.name) !== ci(name));
      if (next.length === list.length) return c.sendError(res, 404, '没有这个用户');
      try { c.writeUsersFile(next); } catch (e) { return c.sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
      /* 2026-11-16: 账号没了, 它那份单独权限也跟着走 -- 留着就是一条永远匹配不上的孤儿,
         以后同名账号再建出来会"继承"到一份谁都没设过的清单, 比没有更糟.
         大小写一起清(users.json 用 ci() 比对, 两套规则不一致会漏删). */
      let permCleanupError = null;
      try {
        const upd = await c.updateAdminCfg((d) => {
          const keys = Object.keys(d.userPerms || {}).filter((k) => k.toLowerCase() === ci(name));
          if (!keys.length) return { skip: true };
          for (const k of keys) delete d.userPerms[k];
        });
        if (!upd.skipped) {
          const keys = Object.keys(upd.before.userPerms || {}).filter((k) => k.toLowerCase() === ci(name));
          c.log(`已清理账号的单独权限:${keys.join(', ')}`);
        }
      } catch (e) {
        permCleanupError = e;
        c.log('清理账号权限失败:' + e.message);
      }
      c.reloadUsers();
      c.authCache.clear();
      c.dropUserSessions(name, 'user-deleted');
      c.log(`已删除用户:${name}`);
      /* T-20261230-22 (D-17): 账号删除已落盘, 但单独权限清理失败必须让调用方知道.
         同名重建会继承旧 userPerms, 不能静默回 200. 仍完成会话/缓存清理, 再回 500 供界面提示修复. */
      if (permCleanupError) {
        return c.sendJson(res, 500, {
          error: '用户已删除, 但清理单独权限失败: ' + (permCleanupError.message || permCleanupError) + '; 请修复管理员配置后重新设置该账号权限',
          code: 'perm-cleanup-failed',
        });
      }
      return c.sendJson(res, 200, { users: c.publicUsers(true) });
    }
    const password = String((body && body.password) || '');
    if (!password) return c.sendError(res, 400, '密码不能为空');
    if (password.length < 8) return c.sendError(res, 400, '密码至少 8 位');
    // 改密码时**保留原角色**: 漏这一步等于"存一次密码就把管理员降成 viewer"
    const rec = c.makeUserRecord(name, password, idxExact >= 0 ? list[idxExact].role : c.ROLE_VIEWER);
    // 第一个账号:托盘据此提醒"你现在有 N 个文件夹是所有人可见,新账号登录后都能看到"
    const wasEmpty = list.length === 0;
    if (idxExact >= 0) list[idxExact] = rec; else list.push(rec);
    try { c.writeUsersFile(list); } catch (e) { return c.sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
    c.reloadUsers();
    c.authCache.clear();
    c.dropUserSessions(name, 'password-changed');
    c.log(`${idxExact >= 0 ? '已更新' : '已添加'}用户:${name}(当前共 ${list.length} 个)`);
    const firstAccount = wasEmpty && list.length > 0;
    if (firstAccount) c.log(`已添加第一个账号:${name}`);
    return c.sendJson(res, 200, {
      users: c.publicUsers(true),
      ...(firstAccount ? {
        firstAccount: true,
        // users 省略 = 所有人可见([] = 仅本机可见, 不算在内)
        foldersAllVisible: c.getRoots().filter((r) => r.users === undefined).length,
      } : {}),
    });
  },
};

module.exports = { route };
