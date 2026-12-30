'use strict';

/**
 * 会话存储 (session-store).
 *
 * 从 server.js 提取的第二项模块边界 (T-20261216-04): 管理会话, 内容会话与
 * SCRAM 挑战记录的创建, 读取, 失效, 清理与计数. 只负责状态与规则, 不读取
 * server.js 的私有全局: 时钟, 随机数来源, IP 提取, Cookie 解析, 用户查询,
 * 角色判断, 内容会话凭据摘要, 管理配置, 审计与日志全部由 createSessionStore 注入.
 *
 * 行为与提取前逐语句等价: TTL, 上限, 淘汰顺序, IP 绑定, 角色实时校验,
 * keyEpoch 绑定, 审计动作与 target 文案, 日志文案, 响应字段, Cookie 属性均未改变.
 */

const crypto = require('crypto');

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * 创建会话存储实例.
 * @param {object} deps
 * @param {function} deps.ipOf        (req) => 来源 IP 字符串
 * @param {function} deps.uaOf        (req) => User-Agent 摘要 (已截断)
 * @param {function} deps.cookieOf    (req, name) => Cookie 值或空串
 * @param {function} deps.findUser    (name) => 用户记录或 null
 * @param {function} deps.roleOf      (rec) => 归一化角色
 * @param {function} deps.isAdminRole (rec) => 是否管理员
 * @param {function} deps.keyEpochOf  (rec) => 内容会话凭据摘要
 * @param {function} deps.adminCfg    () => 管理配置 (sessTtl/idleMinutes/maxMinutes)
 * @param {function} deps.audit       (rec) => 写管理审计
 * @param {function} deps.log         (...args) => 业务日志
 * @param {function} deps.diag        (...args) => 诊断日志
 * @param {function} [deps.now]       () => 毫秒时间戳, 默认 Date.now
 * @param {boolean} [deps.timers]     是否启动 60 秒清扫定时器, 默认 true; 测试可传 false
 */
function createSessionStore(deps) {
  const d = deps || {};
  const ipOf = d.ipOf;
  const uaOf = d.uaOf;
  const cookieOf = d.cookieOf;
  const findUser = d.findUser;
  const roleOf = d.roleOf;
  const isAdminRole = d.isAdminRole;
  const keyEpochOf = d.keyEpochOf;
  const adminCfg = d.adminCfg;
  const audit = d.audit;
  const logFn = d.log;
  const diagFn = d.diag;
  const nowFn = typeof d.now === 'function' ? d.now : () => Date.now();
  for (const [name, fn] of Object.entries({ ipOf, uaOf, cookieOf, findUser, roleOf, isAdminRole, keyEpochOf, adminCfg, audit, log: logFn, diag: diagFn })) {
    if (typeof fn !== 'function') throw new TypeError(`createSessionStore: 缺少依赖 ${name}`);
  }

  /* ---------------- 管理会话 ---------------- */
  const adminSessions = new Map();   // sha256(sid) -> session
  const ADMIN_SESSION_MAX = 200;     // 上限(单人自用, 200 已经是天文数字)
  /* 每人同时在线的会话数上限(2026-10-31 加). 为什么需要它: sid 存在 sessionStorage,
     而 sessionStorage 是**按标签页**隔离的 -- 每开一个标签页登录一次就多一条会话, 全堆在
     [当前会话]列表里, 同一个 IP 同一个用户排成 4 行, 谁也分不清哪条是正在用的那条.
     同设备(同用户 + 同 IP + 同 UA)的重复登录在下面 createAdminSession 里直接覆盖,
     这个上限是第二道: 换了 UA(手机 / 另一个浏览器)之后的累积不至于无限长. */
  const ADMIN_SESSION_PER_USER = 5;
  const adminChallenges = new Map(); // snonce -> { name, saltB64, iterations, expires, ip }
  const ADMIN_CHALLENGE_TTL = 60 * 1000;
  const ADMIN_CHALLENGE_MAX = 1000;
  /* T-20261230-08 (A-02): 每个来源 IP 的活跃挑战上限, 防止单客户端占满挑战表.
     rec.ip 为空时跳过该检查 (兼容既有单元测试的无 ip 记录). */
  const ADMIN_CHALLENGE_PER_IP = 20;

  /* ---------------- 内容会话 (cookie) ---------------- */
  /* 为什么内容通道用 cookie, 而管理通道坚持自定义头 X-Admin-Sid:
       <img src> / <video src> 没法带自定义头, 只能用浏览器自动附带的凭据 (cookie / Basic).
       既然"自动附带"躲不掉, 就把它限制在只读用途: 这块 cookie 只参与 checkAuth
       (页面 / 图片 / 视频 / 下载), 凡是能改东西的接口仍然走 requireAdmin / requireLocalPage. */
  const contentSessions = new Map();   // sha256(sid) -> { user, ip, ua, created, last, keyEpoch }
  const CONTENT_SESSION_MAX = 500;
  const CONTENT_IDLE_MS = 12 * 3600 * 1000;    // 12 小时不动就失效
  const CONTENT_MAX_MS = 7 * 24 * 3600 * 1000; // 最长 7 天
  const CONTENT_COOKIE = 'fb-sid';

  /* ---------------- 内容通道 ---------------- */
  function contentCookie(sid, maxAgeSec) {
    const parts = [
      CONTENT_COOKIE + '=' + encodeURIComponent(sid),
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      'Max-Age=' + String(maxAgeSec),
    ];
    return parts.join('; ');
  }

  function contentSweep() {
    const now = nowFn();
    for (const [k, s] of contentSessions) {
      if (now - s.last > CONTENT_IDLE_MS || now - s.created > CONTENT_MAX_MS) contentSessions.delete(k);
    }
  }

  function createContentSession(rec, req) {
    const now = nowFn();
    const sid = crypto.randomBytes(32).toString('base64url');
    if (contentSessions.size >= CONTENT_SESSION_MAX) {
      contentSweep();
      if (contentSessions.size >= CONTENT_SESSION_MAX) {
        let oldest = null;
        for (const [k, v] of contentSessions) if (!oldest || v.last < oldest[1].last) oldest = [k, v];
        if (oldest) contentSessions.delete(oldest[0]);
      }
    }
    contentSessions.set(sha256Hex(sid), {
      user: rec.name,
      ip: ipOf(req),
      ua: uaOf(req),
      created: now,
      last: now,
      keyEpoch: keyEpochOf(rec),
    });
    return sid;
  }

  /**
   * 从 cookie 取有效的内容会话. 角色 / 存在性**实时**校验: 删号或降级后已发出的 sid 立刻失效.
   * 刻意**不绑定来源 IP**: 手机的 IPv6 临时地址会自己轮换, 严绑 IP 只会让人莫名其妙掉线;
   * 防冒用的强度由 256 位随机 sid + HttpOnly + SameSite=Lax 承担.
   */
  function contentSessionFrom(req) {
    const raw = cookieOf(req, CONTENT_COOKIE);
    if (!raw) return null;
    const s = contentSessions.get(sha256Hex(raw));
    if (!s) return null;
    const now = nowFn();
    if (now - s.last > CONTENT_IDLE_MS || now - s.created > CONTENT_MAX_MS) {
      contentSessions.delete(sha256Hex(raw));
      return null;
    }
    const rec = findUser(s.user);
    if (!rec) {
      contentSessions.delete(sha256Hex(raw));
      return null;
    }
    if (!s.keyEpoch || s.keyEpoch !== keyEpochOf(rec)) {
      contentSessions.delete(sha256Hex(raw));
      return null;
    }
    s.last = now;
    return { user: rec.name, session: s };
  }

  function dropContentSession(req) {
    const raw = cookieOf(req, CONTENT_COOKIE);
    if (raw) contentSessions.delete(sha256Hex(raw));
  }

  /* ---------------- 管理会话 ---------------- */
  function adminSweep() {
    const now = nowFn();
    for (const [k, c] of adminChallenges) if (c.expires < now) adminChallenges.delete(k);
    for (const [k, s] of adminSessions) {
      if (now - s.last > s.idleMs || now - s.created > s.maxMs) adminSessions.delete(k);
    }
  }

  function dropUserSessions(name, why) {
    const n = String(name || '').toLowerCase();
    for (const [k, s] of adminSessions) {
      if (String(s.user).toLowerCase() === n) {
        adminSessions.delete(k);
        audit({ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: why, ok: true });
      }
    }
    dropContentSessionsFor(n, why);
  }

  function dropContentSessionsFor(name, why) {
    const n = String(name || '').toLowerCase();
    for (const [k, s] of contentSessions) {
      if (String(s.user).toLowerCase() !== n) continue;
      contentSessions.delete(k);
      diagFn(`content session drop user=${s.user} reason=${why}`);
    }
  }

  /** 会话的**对外标识**: sidHash 的前 12 位十六进制(48 bit).
   *  为什么不直接给 sid: sid 就是凭据, 页面拿到它就能冒用; 而 sidHash 是单向的,
   *  12 位只够"在一张几十行的列表里认出这一条", 反推 256 bit 随机 sid 不可行. */
  const ADMIN_SID_PUB = 12;
  const sessPub = (s) => s.sidHash.slice(0, ADMIN_SID_PUB);
  const SID_PUB_RE = /^[0-9a-f]{12}$/;

  /** 按对外标识找会话. 撞车概率: 同级最多 200 条, 48 bit 空间, 可以忽略. */
  function findSessionByPub(id) {
    for (const [k, s] of adminSessions) if (sessPub(s) === id) return [k, s];
    return null;
  }

  function createAdminSession(rec, req) {
    const cfg = adminCfg();
    const now = nowFn();
    const sid = crypto.randomBytes(32).toString('base64url');
    const s = {
      sidHash: sha256Hex(sid),
      user: rec.name,
      role: roleOf(rec),
      ip: ipOf(req),
      ua: uaOf(req),
      created: now,
      last: now,
      /* 会话时限(2026-11-16, 设置页[会话时限]): 关掉时给 Infinity, 与"本机无空闲/绝对时限"对齐.
         ⚠ 只对新登录生效: 已在线会话的值是登录时的快照, 不追溯. */
      idleMs: cfg.sessTtl === false ? Infinity : cfg.idleMinutes * 60000,
      maxMs: cfg.sessTtl === false ? Infinity : cfg.maxMinutes * 60000,
    };
    /* 同一台设备(同用户 + 同 IP + 同 UA)再登录 = 覆盖旧的那条, 不新增.
       旧的那条直接删, 不写审计: 它不是"被谁下线", 而是"这一设备重新登录了". */
    const uname = String(rec.name).toLowerCase();
    for (const [k, old] of adminSessions) {
      if (String(old.user).toLowerCase() === uname && old.ip === s.ip && old.ua === s.ua) {
        adminSessions.delete(k);
      }
    }
    /* 第二道: 每人同时在线上限, 超了就丢最久没动的那条. */
    const mine = [];
    for (const [k, old] of adminSessions) {
      if (String(old.user).toLowerCase() === uname) mine.push([k, old]);
    }
    if (mine.length >= ADMIN_SESSION_PER_USER) {
      mine.sort((a, b) => a[1].last - b[1].last);
      while (mine.length >= ADMIN_SESSION_PER_USER) {
        const [k, old] = mine.shift();
        adminSessions.delete(k);
        audit({ ip: old.ip, user: old.user, via: 'remote', action: 'session.drop', target: 'per-user-limit', ok: true });
      }
    }
    if (adminSessions.size >= ADMIN_SESSION_MAX) {
      // 先清过期的, 还满就丢最久没动的
      adminSweep();
      if (adminSessions.size >= ADMIN_SESSION_MAX) {
        let oldest = null;
        for (const [k, v] of adminSessions) if (!oldest || v.last < oldest[1].last) oldest = [k, v];
        if (oldest) adminSessions.delete(oldest[0]);
      }
    }
    adminSessions.set(s.sidHash, s);
    return { sid, s };
  }

  /** 从请求里取出有效会话. 任何一条不满足都返回 null, 且**不区分失败原因**
   *  (对方不该从响应里读出"是过期了还是 IP 不对"). 失败原因只进审计. */
  function adminSessionFrom(req) {
    const raw = String(req.headers['x-admin-sid'] || '');
    if (!raw) return null;
    const s = adminSessions.get(sha256Hex(raw));
    if (!s) return null;
    const now = nowFn();
    const ip = ipOf(req);
    if (s.ip !== ip) {
      audit({ ip, user: s.user, via: 'remote', action: 'session.ip-mismatch', target: s.ip, ok: false });
      return null;
    }
    if (now - s.last > s.idleMs || now - s.created > s.maxMs) {
      adminSessions.delete(s.sidHash);
      return null;
    }
    // 角色**实时**校验: 被降级 / 被删号之后, 已发出去的 sid 立刻失效, 不等 TTL.
    const rec = findUser(s.user);
    if (!rec || !isAdminRole(rec)) {
      adminSessions.delete(s.sidHash);
      return null;
    }
    s.last = now;            // 滑动续期(日志轮询也算活动, 由绝对时限兜底)
    s.role = roleOf(rec);
    return s;
  }

  /* ---------------- 供路由与 SSE 复核使用的存储操作 ---------------- */
  /** 只读查会话 (不续期, 不做 IP/TTL/角色校验), 供 syncAdminStillValid 自己做带审计的复核. */
  function peekAdminSession(raw) {
    return adminSessions.get(sha256Hex(String(raw || ''))) || null;
  }

  /** 按 sidHash 删除单条管理会话. 返回是否删除了记录. */
  function removeAdminSession(sidHash) {
    return adminSessions.delete(sidHash);
  }

  /** 当前会话列表 (现算): 顺手清掉已过期的, 按最后活动时间倒序. 字段形状与路由回包一致. */
  function listAdminSessions(opts) {
    const o = opts || {};
    const now = typeof o.now === 'number' ? o.now : nowFn();
    const seeAll = Boolean(o.seeAll);
    const selfHash = o.selfHash || '';
    const all = [];
    for (const [k, s] of adminSessions) {
      /* 已过期但还没被 adminSweep(60 秒一轮)清掉的不进列表: 列表是给人看的,
         不留"已经不能用了还占一行"的残影 -- 顺手在这里就删掉, 比等下一轮清扫更快. */
      if (now - s.last > s.idleMs || now - s.created > s.maxMs) { adminSessions.delete(k); continue; }
      if (!seeAll && s.sidHash !== selfHash) continue;  // 远程只看自己
      all.push({
        sid: sessPub(s),
        user: s.user, role: s.role, ip: s.ip,
        ua: s.ua,
        created: s.created, last: s.last,
        idleUntil: Number.isFinite(s.idleMs) ? s.last + s.idleMs : null,
        expiresAt: Number.isFinite(s.maxMs) ? s.created + s.maxMs : null,
        self: Boolean(selfHash && s.sidHash === selfHash),
      });
    }
    all.sort((a, b) => b.last - a.last);
    return all;
  }

  /** 按条件删除管理会话, 返回被删记录数组 (插入顺序). 用于 ?others=1 批量下线. */
  function dropAdminSessions(predicate) {
    const removed = [];
    for (const [k, s] of [...adminSessions]) {
      if (!predicate(s, k)) continue;
      adminSessions.delete(k);
      removed.push(s);
    }
    return removed;
  }

  /** 清空全部管理会话, 返回被删记录数组. 用于关闭远程管理. */
  function clearAdminSessions() {
    const removed = [...adminSessions.values()];
    for (const s of removed) adminSessions.delete(s.sidHash);
    return removed;
  }

  /** T-20261230-19 (A-08): 管理员配置的时限字段 (sessTtl/idleMinutes/maxMinutes) 变更后,
   *  对全部在线管理会话应用新时限.
   *  - 新时限取自当前 adminCfg(): sessTtl 关 -> Infinity; 开 -> 分钟 * 60000.
   *  - 先按会话既有 last 判定已空闲时长 now - last: 已超过新 idleMs 的立即删除并审计
   *    session.drop target=ttl-changed (不续命); 其余会话写入新 idleMs/maxMs, 并把 created/last
   *    计时起点重置为变更时刻 now, 新时限从此刻起算.
   *  - 对所有在线会话生效 (含此前为 Infinity 的会话), 不再保留旧快照.
   *  返回 { updated, dropped } 供调用方日志与测试. */
  function applyAdminTtl() {
    const cfg = adminCfg();
    const now = nowFn();
    const idleMs = cfg.sessTtl === false ? Infinity : cfg.idleMinutes * 60000;
    const maxMs = cfg.sessTtl === false ? Infinity : cfg.maxMinutes * 60000;
    let updated = 0;
    let dropped = 0;
    for (const [k, s] of [...adminSessions]) {
      if (now - s.last > idleMs) {
        adminSessions.delete(k);
        audit({ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: 'ttl-changed', ok: true });
        dropped++;
        continue;
      }
      s.idleMs = idleMs;
      s.maxMs = maxMs;
      s.created = now;
      s.last = now;
      updated++;
    }
    return { updated, dropped };
  }

  /* ---------------- SCRAM 挑战记录 ---------------- */
  /** 保存一次挑战记录. 全局硬上限 1000; rec.ip 非空时另有每 IP 活跃上限 20.
   *  达到上限先清扫过期记录 (每 IP 检查前也清扫), 仍满则拒绝新增.
   *  返回 true 表示已保存, false 表示表满或该 IP 满额未写入. 已存在的 snonce 覆盖不算新增. */
  function addChallenge(snonce, rec) {
    if (adminChallenges.has(snonce)) {
      adminChallenges.set(snonce, rec);
      return true;
    }
    if (adminChallenges.size >= ADMIN_CHALLENGE_MAX) {
      adminSweep();
      if (adminChallenges.size >= ADMIN_CHALLENGE_MAX) return false;
    }
    const ip = rec && rec.ip ? String(rec.ip) : '';
    if (ip) {
      adminSweep();
      let activeForIp = 0;
      for (const c of adminChallenges.values()) {
        if (c && String(c.ip || '') === ip) activeForIp++;
      }
      if (activeForIp >= ADMIN_CHALLENGE_PER_IP) return false;
    }
    adminChallenges.set(snonce, rec);
    return true;
  }

  function getChallenge(snonce) {
    return adminChallenges.get(snonce);
  }

  function deleteChallenge(snonce) {
    return adminChallenges.delete(snonce);
  }

  /* ---------------- 定时清扫 ---------------- */
  const timers = [];
  if (d.timers !== false) {
    const t1 = setInterval(contentSweep, 60000);
    if (t1.unref) t1.unref();
    const t2 = setInterval(adminSweep, 60000);
    if (t2.unref) t2.unref();
    timers.push(t1, t2);
  }
  function stopTimers() {
    for (const t of timers.splice(0)) clearInterval(t);
  }

  return {
    ADMIN_SESSION_MAX, ADMIN_SESSION_PER_USER, ADMIN_CHALLENGE_TTL, ADMIN_CHALLENGE_MAX, ADMIN_CHALLENGE_PER_IP,
    CONTENT_SESSION_MAX, CONTENT_IDLE_MS, CONTENT_MAX_MS, CONTENT_COOKIE, ADMIN_SID_PUB, SID_PUB_RE,
    contentCookie, contentSweep, createContentSession, contentSessionFrom, dropContentSession,
    dropContentSessionsFor, adminSweep, dropUserSessions, sessPub, findSessionByPub,
    createAdminSession, adminSessionFrom, peekAdminSession, removeAdminSession,
    listAdminSessions, dropAdminSessions, clearAdminSessions, applyAdminTtl,
    addChallenge, getChallenge, deleteChallenge, stopTimers,
  };
}

module.exports = { createSessionStore };
