'use strict';

/* T-20261218-12 (Q-06): /api/admin/config (remote admin config read/update).
   Migrated from the inline branch in server.js handleAdminApi() (after requireAdmin and
   same position as adminRouteTable dispatch).
   Declares methods ['GET','POST'] plus onMethodMismatch: '405' so every method reaches the
   handler exactly like the original inline branch: GET returns getAdminCfg(); non-POST
   (HEAD/DELETE/PUT/...) returns sendMethodNotAllowed(['GET','HEAD','POST']).
   Behavior kept identical:
     - GET -> 200 getAdminCfg() (Q-08: no tls capability claimed).
     - non-POST -> sendMethodNotAllowed(res, ['GET','HEAD','POST']).
     - readJsonBody fail -> 400 e.message.
      - permTarget = body.permTarget string trim (full value, used for account matching); permTargetDisplay = slice(0,20) for permLog.target / adminCfgDiff / audit text (T-20261230-19 A-14);
       permReset = body.permReset===true && Boolean(permTarget); hasPerms = perms!==undefined || permReset;
       hasRemote = remoteEnabled!==undefined; hasTtl = sessTtl/idleMinutes/maxMinutes any !==undefined;
       hasUnits = uiUnits!==undefined.
     - permission gates (only when !who.viaLocal):
       hasPerms && !admPerm('perms') -> 403 当前账号没有[远程管理员权限]操作权限, 请联系管理员开放;
       hasRemote && !admPerm('chanCtl') -> 403 开启或关闭远程管理需要[远程管理]操作权限, 请联系管理员开放;
       hasTtl && !admPerm('sessTtlCtl') -> 403 当前账号没有[会话时限]操作权限, 请联系管理员开放.
     - updateAdminCfg(mutator): inside updater lock computes based on current d:
       fail(status,msg) = Error(msg) with httpStatus/httpMessage;
       nextPerms = cur.remotePerms; nextUserPerms = cur.userPerms || {};
       if hasPerms && permTarget: readUsersFile() -> ulist=(uf&&uf.list)||[]; find hit by lowercase name;
         !hit -> throw fail(400,'没有这个账号'); hit.role !== ROLE_ADMIN -> throw fail(400,'这个账号不是管理员,没有独立权限可设');
         key=hit.name; base = lookupUserPerms(nextUserPerms,key) || cur.remotePerms; clone nextUserPerms;
         permReset ? delete nextUserPerms[key] and also every key lowercased === key lowercased :
           nextUserPerms[key] = normAdminPerms(Object.assign({}, base, body.perms), false);
           permDelta = permListDelta(base, nextUserPerms[key]);
         if !permReset && nextUserPerms[key]: asked = object body.perms||{};
           if asked.log===false nextUserPerms[key].logRaw=false;
           else if nextUserPerms[key].logRaw && !nextUserPerms[key].log nextUserPerms[key].log=true;
           permDelta = permListDelta(base, nextUserPerms[key]);
       else if hasPerms: nextPerms = normAdminPerms(Object.assign({}, cur.remotePerms, body.perms), false);
         asked = object body.perms||{}; if asked.log===false nextPerms.logRaw=false;
         else if nextPerms.logRaw && !nextPerms.log nextPerms.log=true;
         permDelta = permListDelta(cur.remotePerms, nextPerms);
       next = { remoteEnabled: boolean body.remoteEnabled ? value : cur.remoteEnabled,
         sessTtl: boolean body.sessTtl ? value : cur.sessTtl,
         idleMinutes: body.idleMinutes===undefined ? cur.idleMinutes : clampAdminNum(body.idleMinutes,'idleMinutes'),
         maxMinutes: body.maxMinutes===undefined ? cur.maxMinutes : clampAdminNum(body.maxMinutes,'maxMinutes'),
         uiUnits: hasUnits ? normUiUnits(Object.assign({}, cur.uiUnits||normUiUnits(null), body.uiUnits||{})) : (cur.uiUnits||normUiUnits(null)),
         remotePerms: nextPerms, userPerms: nextUserPerms,
         ...(hasPerms ? { permLog: { at: Date.now(), note: typeof body.permNote==='string' ? body.permNote.slice(0,60) : '',
           by: who.viaLocal ? '' : (String(who.user||'') + '@' + clientIp(req)).slice(0,60), target: permTarget } } : {}) };
       Object.assign(d, next).
        updateAdminCfg throw -> sendCfgSaveError.
      - T-20261230-19 (A-08): when sessTtl/idleMinutes/maxMinutes changed vs beforeSaved, call
        applyAdminTtl() so online admin sessions get the new limits (idleMs/maxMs recomputed, timers
        reset to change time, already-idle sessions dropped with session.drop target=ttl-changed).
     - beforeSaved = upd.before; saved = getAdminCfg();
       if saved.remoteEnabled !== beforeSaved.remoteEnabled:
         if !saved.remoteEnabled: for each s of clearAdminSessions() adminAudit({ip:s.ip,user:s.user,via:'remote',action:'session.drop',target:'remote-disabled',ok:true});
         log(saved.remoteEnabled ? '已开启远程管理(局域网管理员可登录)' : '已关闭远程管理');
     - adminAuditStrict({ip:clientIp(req), user:who.user||null, via:who.viaLocal?'local':'remote', action:'admin.config',
       target:adminCfgDiff(beforeSaved,saved,permTarget,permDelta,permReset), ok:true}) false ->
       sendError(500,'管理员配置已保存但审计写入失败: ' + (auditHealth.lastError || '未知错误'));
     - 200 saved. */

const route = {
  path: '/api/admin/config',
  methods: ['GET', 'POST'],
  auth: 'admin',
  perm: null,
  onMethodMismatch: '405',
  note: 'remote admin config: GET snapshot, POST field-gated update (perms/chanCtl/sessTtlCtl) in updater lock, session drop + audit + 200 saved',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const method = c.method;
    if (method === 'GET') {
      /* Q-08: 服务只监听明文 HTTP, 不再按环境变量声称 tls 能力. */
      return c.sendJson(res, 200, c.getAdminCfg());
    }
    if (method !== 'POST') return c.sendMethodNotAllowed(res, ['GET', 'HEAD', 'POST']);
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    const before = c.getAdminCfg();
    /* 权限清单(2026-11-16): 三类字段三道闸, 不能合并 --
       perms(整份清单)      -> 非本机必须有 perms: 远程能改这张表, 就等于能给自己加权限, 全部权限项全成装饰;
       remoteEnabled        -> chanCtl: 救援闸, 关一次连带清空所有远程会话;
       sessTtl / idle / max -> sessTtlCtl: 会话能活多久是另一条边界, 2026-11-16 从 chanCtl 拆出来.
       ⚠ "取消单独设置"(permReset) 也在这道闸里: 它同样改清单, 漏掉就是一个没有 perms
         也能删别人清单的后门(2026-11-16 复核抓到).
       ⚠ 拆闸之后"只有 chanCtl"不再能改时长 -- 这是有意收窄, 不是漏配. */
    /* T-20261230-19 (A-14): 匹配账号用 trim 后的完整值 (截到 20 会让 20 字符前缀账号被误命中,
       长账号名永远设不了单独权限); 展示/留痕另存 20 字符截断值. */
    const permTarget = typeof body.permTarget === 'string' ? body.permTarget.trim() : '';
    const permTargetDisplay = permTarget.slice(0, 20);
    const permReset = body.permReset === true && Boolean(permTarget);
    const hasPerms = body.perms !== undefined || permReset;
    const hasRemote = body.remoteEnabled !== undefined;
    const hasTtl = body.sessTtl !== undefined || body.idleMinutes !== undefined || body.maxMinutes !== undefined;
    const hasUnits = body.uiUnits !== undefined;
    if (hasPerms && !c.who.viaLocal && !c.admPerm(req, 'perms')) {
      return c.sendError(res, 403, '当前账号没有[远程管理员权限]操作权限, 请联系管理员开放');
    }
    if (hasRemote && !c.who.viaLocal && !c.admPerm(req, 'chanCtl')) {
      return c.sendError(res, 403, '开启或关闭远程管理需要[远程管理]操作权限, 请联系管理员开放');
    }
    if (hasTtl && !c.who.viaLocal && !c.admPerm(req, 'sessTtlCtl')) {
      return c.sendError(res, 403, '当前账号没有[会话时限]操作权限, 请联系管理员开放');
    }
    /* 目标作用域: 空 = 全局清单; 否则是某个管理员账号自己那份.
       ⚠ 不能用 'global' 当全局标识: 账号名校验只查"不能为空"(2444), 所以 global 是合法账号名,
       用它做保留字会撞车. 空值才是不可能被占用的那个值. */
    let permDelta = '';
    let upd;
    try {
      upd = await c.updateAdminCfg((d) => {
        /* Q-08: 在 updater 串行锁内基于最新配置计算, 不再用请求入口的 before 快照整份覆盖,
           避免并发保存不同字段时后写请求把先写结果抹掉. 校验失败抛带 httpStatus 的错误,
           不落盘, updater 队列继续处理后续任务. */
        const cur = d;
        const fail = (status, msg) => Object.assign(new Error(msg), { httpStatus: status, httpMessage: msg });
        let nextPerms = cur.remotePerms;
        let nextUserPerms = cur.userPerms || {};
        if (hasPerms && permTarget) {
          const uf = c.readUsersFile();
          const ulist = (uf && uf.list) || [];
          const hit = ulist.find((u) => String(u.name).toLowerCase() === permTarget.toLowerCase());
          if (!hit) throw fail(400, '没有这个账号');
          if (hit.role !== c.ROLE_ADMIN) throw fail(400, '这个账号不是管理员,没有独立权限可设');
          /* key 用文件里那个写法, 这样大小写不会被同一个人拆成两条. */
          const key = hit.name;
          /* 基底 = 这个账号当前生效的那份(有自己的用自己, 没有就全局):
             前端只发一个 key, 只发 patch 才不会把别的项静默清成 false. */
          const base = c.lookupUserPerms(nextUserPerms, key) || cur.remotePerms;
          nextUserPerms = Object.assign({}, nextUserPerms);
          if (permReset) {
            delete nextUserPerms[key];
            // 大小写不一致的重复条目一起清, 否则会留下永远匹配不上的孤儿
            for (const k of Object.keys(nextUserPerms)) {
              if (String(k).toLowerCase() === key.toLowerCase()) delete nextUserPerms[k];
            }
          } else {
            nextUserPerms[key] = c.normAdminPerms(Object.assign({}, base, body.perms), false);
            permDelta = c.permListDelta(base, nextUserPerms[key]);
          }
          // 联动规则同样作用于这一份: 与全局清单同一套语义, 不能只在一个地方拦
          if (!permReset && nextUserPerms[key]) {
            const asked = (body.perms && typeof body.perms === 'object') ? body.perms : {};
            if (asked.log === false) nextUserPerms[key].logRaw = false;
            else if (nextUserPerms[key].logRaw && !nextUserPerms[key].log) nextUserPerms[key].log = true;
            permDelta = c.permListDelta(base, nextUserPerms[key]);
          }
        } else if (hasPerms) {
          nextPerms = c.normAdminPerms(Object.assign({}, cur.remotePerms, body.perms), false);
          /* X2: 前端联动(log / logRaw 的 implies / drops)可以被绕过 -- curl 直接发一个矛盾组合,
             前端那道约束等于没有, 服务端必须自己拦一次, 两向分开处理, 否则修好一边坏掉另一边:
               - 这次明确关的是 log -> 连带关 logRaw(与前端 drops 同向; 不这样写就永远关不掉日志)
               - 其它情形下 logRaw 开着而 log 关着 -> 把 log 补上(开原文必带脱敏版) */
          const asked = (body.perms && typeof body.perms === 'object') ? body.perms : {};
          if (asked.log === false) nextPerms.logRaw = false;
          else if (nextPerms.logRaw && !nextPerms.log) nextPerms.log = true;
          permDelta = c.permListDelta(cur.remotePerms, nextPerms);
        }
        const next = {
          remoteEnabled: typeof body.remoteEnabled === 'boolean' ? body.remoteEnabled : cur.remoteEnabled,
          sessTtl: typeof body.sessTtl === 'boolean' ? body.sessTtl : cur.sessTtl,
          idleMinutes: body.idleMinutes === undefined ? cur.idleMinutes : c.clampAdminNum(body.idleMinutes, 'idleMinutes'),
          maxMinutes: body.maxMinutes === undefined ? cur.maxMinutes : c.clampAdminNum(body.maxMinutes, 'maxMinutes'),
          uiUnits: hasUnits
            ? c.normUiUnits(Object.assign({}, cur.uiUnits || c.normUiUnits(null), body.uiUnits || {}))
            : (cur.uiUnits || c.normUiUnits(null)),
          remotePerms: nextPerms,
          userPerms: nextUserPerms,
          /* A2 "最后修改": 只在本次真的改了权限清单时记. note 由前端给(它知道是"开放了哪一项"
             还是"档位切到 X"), 服务端只做长度截断 -- 这是展示文案, 不参与任何鉴权.
             不含 permLog 的请求(只改通道字段)由 writeAdminCfg 沿用上一次的值, 不会把它抹掉.
             by / target 是 2026-11-16 加的: 谁改的, 改的是哪一份(空 = 全局). */
          ...(hasPerms
            ? { permLog: {
              at: Date.now(),
              note: typeof body.permNote === 'string' ? body.permNote.slice(0, 60) : '',
              by: c.who.viaLocal ? '' : (String(c.who.user || '') + '@' + c.clientIp(req)).slice(0, 60),
              target: permTargetDisplay,
            } }
            : {}),
        };
        Object.assign(d, next);
      });
    } catch (e) { return c.sendCfgSaveError(res, e); }
    const beforeSaved = upd.before;
    const saved = c.getAdminCfg();
    if (saved.remoteEnabled !== beforeSaved.remoteEnabled) {
      // 关掉远程管理时把已有会话一起清掉: 否则"关掉了但还在用"会让人以为开关没生效.
      // Q-03: 会话清理移到写盘成功之后, 写失败不会再出现会话已清空但配置仍开着.
      if (!saved.remoteEnabled) {
        for (const s of c.clearAdminSessions()) {
          c.adminAudit({ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: 'remote-disabled', ok: true });
        }
      }
      c.log(saved.remoteEnabled ? '已开启远程管理(局域网管理员可登录)' : '已关闭远程管理');
    }
    /* T-20261230-19 (A-08): 时限字段变更后把新 idleMs/maxMs 应用到全部在线管理会话
       (此前只在 createAdminSession 快照, 从关到开后旧会话保留 Infinity 永不过期).
       放在远程管理关闭清会话之后: 同时关远程管理时以 remote-disabled 清场为准. */
    const ttlChanged = saved.sessTtl !== beforeSaved.sessTtl
      || saved.idleMinutes !== beforeSaved.idleMinutes
      || saved.maxMinutes !== beforeSaved.maxMinutes;
    if (ttlChanged && typeof c.applyAdminTtl === 'function') c.applyAdminTtl();
    /* P0(2026-11-16): 这里是全站唯一一处把主体写死成 user:null / via:'local' 的地方 --
       远程改配置会记成本机操作, 新增的 perms 与 sessTtlCtl 就等于无痕.
       target 也从"整份配置的 JSON"(被 auditFmt 截到 200 字符, 权限项增加之后只剩半截)
       改成差异摘要: 看得清改了哪一项, 而且不随项数膨胀. */
    if (!c.adminAuditStrict({
      ip: c.clientIp(req),
      user: c.who.user || null,
      via: c.who.viaLocal ? 'local' : 'remote',
      action: 'admin.config',
      target: c.adminCfgDiff(beforeSaved, saved, permTargetDisplay, permDelta, permReset),
      ok: true,
    })) {
      return c.sendError(res, 500, '管理员配置已保存但审计写入失败: ' + (c.auditHealth.lastError || '未知错误'));
    }
    /* adm/sess 广播已由 writeAdminCfg -> writeFileAtomic -> FILE_SYNC_KEYS 收口,
       不再在这里按 hasPerms/hasRemote/hasTtl 条件发 (16 轮定案). */
    return c.sendJson(res, 200, saved);
  },
};

module.exports = { route };
