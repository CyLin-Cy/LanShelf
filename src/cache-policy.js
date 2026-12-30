'use strict';

/**
 * 缓存策略 (cache-policy).
 *
 * 从 server.js 提取的第三项模块边界 (T-20261216-05): 播放转封装缓存的上限策略与清理计划.
 * 承载:
 *   - effectiveCapMode / effectiveCapLimit  生效上限模式与字节数 (环境变量优先, 网页不限/手动/自动)
 *   - planTrim                              只算不删的清理计划 (need/freeable/victims/over/blocked/total/limit)
 *   - applyTrim                             执行一份清理计划 (够了就停, 删不掉跳过并计数)
 *   - admitPlay                             准入判据 (disk 先判, 策略约束 trim/cap, 不限模式只看物理)
 *   - trimPlayCache                         组合清理 (算 + 删 + 日志 + 缓存统计失效)
 *   - playAdmissionError                    准入拒绝错误 (status 507/503 与结构化字段)
 *
 * 只负责策略计算; 文件系统, 时钟, 配置读取, 可用空间, 缓存文件遍历, 日志与统计失效回调
 * 全部通过 createCachePolicy 注入, 模块不读取 server.js 私有全局. 行为与提取前逐语句等价.
 */

const nodeFsp = require('fs/promises');

const CAP_MODES = new Set(['unlimited', 'auto', 'manual']);
const DEFAULT_CAP_MODE = 'unlimited';
const DEFAULT_CAP_CEIL_GB = 0;       // 最大值, 0 表示不设最大值上限
const DEFAULT_CAP_RATIO = 10;        // 可用空间比例, %
const DEFAULT_CAP_FIXED_GB = 20;     // 手动值
/* 公式下限(硬编码, 不给用户调): 可用空间极小时别让上限收缩到一部片都留不住.
   8 GB 的来由见 Q1 2.5.1 -- 12 GB 在 20 GB 磁盘上等于 60%, 是过度占用;
   8 GB 能装下真机最大的单部产物(2.85 GB). */
const CAP_FLOOR_GB = 8;
const CAP_CEIL_MIN_GB = 0;
const CAP_CEIL_MAX_GB = 1048576;
const CAP_FIXED_MIN_GB = 1;
const CAP_RATIO_MIN = 1;
const CAP_RATIO_MAX = 99;
const GB = 1024 * 1024 * 1024;

/** 转封装产物文件名 (40 位十六进制 + .mp4). 策略只认这个形状. */
const DEFAULT_PLAY_RE = /^[0-9a-f]{40}\.mp4$/;

/** 缓存键路径归一化 (纯函数; server.js 与 test/dpcheck.mjs 直接 require 本模块). */
function normalizePathKey(abs) {
  return String(abs).replace(/\//g, '\\').toLowerCase();
}

/**
 * 创建缓存策略实例.
 * @param {object} deps
 * @param {function} deps.getThumbCfg     () => thumbs 配置 (capMode/capFixed/capCeil/capRatio)
 * @param {function} deps.cacheFreeBytes  () => 可用空间字节数或 null
 * @param {function} deps.eachCacheFile   (root, match, fn, skip) => Promise, 遍历缓存文件
 * @param {function} deps.log             (...args) => void
 * @param {function} deps.invalidateCacheStat () => void
 * @param {object}   [deps.fsp]           fs.promises 兼容实现, 默认 Node 内置
 * @param {number}   [deps.playCacheMax]  环境变量 PLAY_CACHE_MAX 解析后的数值 (<=0 或非数表示未设置)
 * @param {function} [deps.fmtBytes]      (n) => 可读字节串, 默认内置实现
 * @param {RegExp}   [deps.playRe]        播放缓存文件名正则, 默认 DEFAULT_PLAY_RE
 */
function createCachePolicy(deps) {
  const d = deps || {};
  const getThumbCfg = d.getThumbCfg;
  const cacheFreeBytes = d.cacheFreeBytes;
  const eachCacheFile = d.eachCacheFile;
  const log = d.log;
  const invalidateCacheStat = d.invalidateCacheStat;
  const fsp = d.fsp || nodeFsp;
  const PLAY_CACHE_MAX = Number.isFinite(Number(d.playCacheMax)) ? Number(d.playCacheMax) : 0;
  const fmtBytes = typeof d.fmtBytes === 'function' ? d.fmtBytes : defaultFmtBytes;
  const CACHE_PLAY_RE = d.playRe || DEFAULT_PLAY_RE;
  /* T-20261230-15 (M-07): 活跃读流判定 (server.js 注入 serveRaw 的引用计数); 未注入时视为不活跃. */
  const isActiveRead = typeof d.isActiveRead === 'function' ? d.isActiveRead : () => false;
  let freeMissingLogged = false;
  for (const [name, fn] of Object.entries({ getThumbCfg, cacheFreeBytes, eachCacheFile, log, invalidateCacheStat })) {
    if (typeof fn !== 'function') throw new TypeError(`createCachePolicy: 缺少依赖 ${name}`);
  }

  function defaultFmtBytes(n) {
    if (!n) return '0 B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1, v = n;
    do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
    return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${u[i]}`;
  }

  /** 此刻生效的缓存上限模式(Q1 第 15 版).
   *  环境变量 PLAY_CACHE_MAX 存在时**锁定为 manual** -- 它给的是固定字节数, 不再跟随磁盘.
   *  注意这里只覆盖"读到的模式", **不改写 thumbs.json 里存的 capMode**:
   *  用户去掉环境变量后, 他原来选的模式还在. */
  function effectiveCapMode() {
    if (PLAY_CACHE_MAX > 0) return 'manual';
    return getThumbCfg().capMode || DEFAULT_CAP_MODE;
  }

  /** 此刻生效的缓存上限(字节). null = 不限模式(没有上限, 不挂告警也不做准入).
   *  三个分支与设置页 #3 那颗 ? 的说明一一对应(Q1 6.6.3.1):
   *    最大值生效  可用空间 x 比例 > 最大值     -> 受最大值限制
   *    比例生效    下限 < 比例算出的值 < 最大值  -> 就是比例算出的值
   *    下限生效    比例算出的值 < 下限          -> 受下限限制 */
  function effectiveCapLimit(freeOverride) {
    /* T-20261230-24 (M-12): 显式传 undefined 时按"没传"处理, 否则 auto 模式会把 undefined 当可用空间
       算出 NaN 并让上限恒为 NaN (当前无调用方这样传, 但这层保护要守住). */
    if (arguments.length > 0 && freeOverride === undefined) freeOverride = null;
    const mode = effectiveCapMode();
    if (mode === 'unlimited') return null;
    if (PLAY_CACHE_MAX > 0) return PLAY_CACHE_MAX;
    const cfg = getThumbCfg();
    if (mode === 'manual') return (cfg.capFixed || DEFAULT_CAP_FIXED_GB) * GB;
    // auto
    const free = arguments.length > 0 ? freeOverride : cacheFreeBytes();
    /* statfs 取不到(老 Node / 权限): 按不限处理. 不能当 0 算 -- 那会让上限变 0,
       于是每次都判"放不下", 转封装全部被拒. 读数失败只在可用变为不可用时记一次日志,
       避免轮询与准入重复写入. */
    if (free === null) {
      if (!freeMissingLogged) {
        freeMissingLogged = true;
        log('视频缓存上限: 自动模式读不到缓存所在磁盘的可用空间, 当前不设上限');
      }
      return null;
    }
    freeMissingLogged = false;
    const byRatio = free * ((cfg.capRatio || DEFAULT_CAP_RATIO) / 100);
    const floor = CAP_FLOOR_GB * GB;
    const ceilGB = (typeof cfg.capCeil === 'number' && Number.isFinite(cfg.capCeil))
      ? cfg.capCeil : DEFAULT_CAP_CEIL_GB;
    const byFloor = Math.max(floor, byRatio);
    return ceilGB > 0 ? Math.min(ceilGB * GB, byFloor) : byFloor;
  }

  /** 转封装缓存的清理**计划**: 只算, 不删一个文件 (2026-12-13).
   *
   *  返回:
   *    need      还差多少字节(0 = 已经放得下)
   *    freeable  候选里**能删出来**的字节数(去掉 5 分钟保护内的)
   *    victims   按 mtime 从旧到新排好的删除顺序, 每项 { p, size, mtime }
   *    over      need > freeable 时为 true: 删光候选也腾不出这么多
   *    blocked   因为"刚被碰过 5 分钟以内"被排除的文件数
   *
   *  上限由调用方传入 effectiveCapLimit() 的同一结果; 缺省时现读 effectiveCapLimit().
   *  环境变量优先, 网页手动/自动与不限模式都经过同一入口. 不限时返回空计划. */
  async function planTrim(root, needBytes, limitIn) {
    const empty = { need: 0, freeable: 0, victims: [], over: false, blocked: 0, total: 0, limit: null };
    /* T-20261230-24 (M-12): 不限模式 (limit 为 null/非有限) 也要给出 total, 拒绝卡才能说清当前占用;
       只有 need/freeable/victims 等"清理"字段保持空计划. */
    const limit = arguments.length >= 3 ? limitIn : effectiveCapLimit();
    const unlimited = !Number.isFinite(limit) || limit <= 0;
    const files = [];
    await eachCacheFile(root, (n) => CACHE_PLAY_RE.test(n), async (p) => {
      try { const st = await fsp.stat(p); files.push({ p, size: st.size, mtime: st.mtimeMs }); } catch { /* ignore */ }
    });
    const total = files.reduce((s, f) => s + f.size, 0);
    if (unlimited) return { ...empty, total, limit: null };
    const need = Math.max(0, total + (needBytes || 0) - limit);
    if (!need) return { ...empty, total, limit };
    files.sort((a, b) => a.mtime - b.mtime);                       // 最旧的先删
    const now = Date.now();
    const victims = [];
    let freeable = 0, blocked = 0;
    for (const f of files) {
      /* 刚被碰过 5 分钟以内的不当候选: 大概率是"正在播/刚播过"的那一份
         (播放路径每次取地址都会刷 mtime, 见 touchPlayCache 那段). */
      if (now - f.mtime < 5 * 60 * 1000) { blocked++; continue; }
      /* 活跃读流 (serveRaw 正在读这一份) 一律不删, 计入 blocked; 关闭后可进入候选. */
      if (isActiveRead(f.p)) { blocked++; continue; }
      victims.push(f);
      freeable += f.size;
    }
    return { need, freeable, victims, over: need > freeable, blocked, total, limit };
  }

  /** 执行一份清理计划. 返回真正删掉的个数与字节数.
   *  ⚠ 删不掉的文件(被占着/权限)跳过并计数, 不当作失败 -- 一个删不掉不该让整趟停住. */
  async function applyTrim(plan) {
    if (!plan || !plan.victims || !plan.victims.length) {
      return { removed: 0, freed: 0, skipped: plan ? plan.blocked : 0 };
    }
    let removed = 0, freed = 0, skipped = 0;
    let left = plan.need;
    for (const f of plan.victims) {
      if (left <= 0) break;                                        // 够了就停, 不多删
      /* 计划生成后文件可能才被打开读取: rm 前再查一次, 活跃则跳过并计 skipped. */
      if (isActiveRead(f.p)) { skipped++; continue; }
      try {
        await fsp.rm(f.p, { force: true });
        left -= f.size; removed++; freed += f.size;
      } catch (_) { skipped++; }                                   // 删不掉(被占着/权限):说清楚, 别静默
    }
    return { removed, freed, skipped: skipped + plan.blocked };
  }

  /** 准入判据: 这个任务现在能起吗(作用 B, 2026-12-13).
   *
   *  两个约束, 性质不同, 不能合成一个 min:
   *    策略约束   playBytes + needBytes <= capLimit      (capLimit 由 effectiveCapLimit 给)
   *    物理约束   needBytes <= freeBytes - margin        (freeBytes 是 statfs 现读的)
   *  取严. 本函数**只算不删**: 调 planTrim, 一个文件都不碰.
   *
   *  返回 { ok, needBytes, capLimit, freeBytes, margin, reason, total }:
   *    reason  'cap' 策略不够且清不出来 / 'disk' 物理不够 / 'trim' 清了就够 / '' 放行.
   *  ⚠ capLimit 为 null(不限模式)时策略约束整条跳过, 只剩物理约束.
   *  ⚠ freeBytes 取不到(statfs 不可用)时物理约束整条跳过. */
  async function admitPlay(root, needBytes, plan) {
    const need = Math.max(0, Number(needBytes) || 0);
    const capLimit = effectiveCapLimit();
    const freeBytes = cacheFreeBytes();
    /* 边距: 转封装要写临时文件, 同盘还有别的进程. 不能留 0 --
       留 0 时"刚好装下"会在写到最后一个字节时 ENOSPC. */
    const margin = Math.max(512 * 1024 * 1024, Math.round(need * 0.1));
    const out = { ok: true, needBytes: need, capLimit, freeBytes, margin, reason: '', total: 0 };

    // 物理约束先判: 它不需要读缓存桶, 拒得最快
    if (freeBytes !== null && need + margin > freeBytes) {
      /* disk 这一条也要给 total: 拒绝卡第三行是"当前占用". 读失败就当 0,
         不让它把拒绝变成错误: 用户要知道的是"装不下". */
      let total = 0;
      try { total = (await planTrim(root, 0)).total; } catch { /* 读不到就当 0 */ }
      return { ...out, ok: false, reason: 'disk', total };
    }
    if (capLimit === null) return out;              // 不限模式: 策略约束不存在

    const p = plan || await planTrim(root, need, capLimit);
    // 策略约束: 当前占用 + 这次要写的, 是否超过上限
    if (p.total + need <= capLimit) return { ...out, total: p.total };     // 直接放行, 不用清
    /* 超了. 分两种情况:
         清得出来 -> 'trim', 调用方可以清了再起(这是 convertPlayable 现在做的事)
         清不出来 -> 'cap',  拒绝, 而且要说清"删光缓存也不够" */
    if (p.need <= p.freeable) return { ...out, ok: false, reason: 'trim', total: p.total };
    return { ...out, ok: false, reason: 'cap', total: p.total };
  }

  /** 转封装缓存超过上限就把最久没用过的删掉(都是可再生文件,删了下次播放再转).
   *  上限来自 effectiveCapLimit; 不限模式直接返回, 什么都不删.
   *  这个组合形态留给"转封装起跑前腾地方"那一处调用点(convertPlayable);
   *  需要"只算不删"的地方(准入拒绝)用 planTrim. */
  async function trimPlayCache(root, needBytes) {
    const limit = effectiveCapLimit();
    const plan = await planTrim(root, needBytes, limit);
    if (!plan.need) return 0;
    const r = await applyTrim(plan);
    if (r.removed || r.skipped) {
      log(`转封装缓存超上限(${fmtBytes(plan.limit)}):删了 ${r.removed} 个`
        + `${r.skipped ? `, ${r.skipped} 个删不掉(正被占用或刚播过)` : ''}`);
      invalidateCacheStat();
    }
    // 说不出来就会变成"我明明设了上限, 磁盘却一直涨":单片比上限还大时这是必然的
    if (plan.over) {
      log(`转封装缓存仍有 ${fmtBytes(plan.total + (Number(needBytes) || 0) - r.freed)}(上限 ${fmtBytes(plan.limit)}):`
        + '多半是单片体积就超过上限(这种片删光别的也腾不出来), 可调整网页缓存上限或环境变量 PLAY_CACHE_MAX');
    }
    return r.removed;
  }

  /** 将准入拒绝转换成可供阻塞式入口和后台任务共同使用的错误对象. */
  function playAdmissionError(gate, message) {
    const text = message || (gate.reason === 'cap' ? '超过缓存上限' : '磁盘不符合转封装准入条件');
    const e = new Error(text);
    e.status = gate.reason === 'cap' ? 507 : 503;
    e.refused = gate.reason;
    e.needBytes = gate.needBytes;
    e.capLimit = gate.capLimit;
    e.playBytes = gate.total;
    return e;
  }

  return {
    CAP_MODES, DEFAULT_CAP_MODE, DEFAULT_CAP_CEIL_GB, DEFAULT_CAP_RATIO, DEFAULT_CAP_FIXED_GB,
    CAP_FLOOR_GB, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, CAP_FIXED_MIN_GB, CAP_RATIO_MIN, CAP_RATIO_MAX, GB, PLAY_CACHE_MAX,
    effectiveCapMode, effectiveCapLimit, planTrim, applyTrim, admitPlay, trimPlayCache, playAdmissionError,
  };
}

module.exports = {
  createCachePolicy,
  normalizePathKey,
  CAP_MODES, DEFAULT_CAP_MODE, DEFAULT_CAP_CEIL_GB, DEFAULT_CAP_RATIO, DEFAULT_CAP_FIXED_GB,
  CAP_FLOOR_GB, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, CAP_FIXED_MIN_GB, CAP_RATIO_MIN, CAP_RATIO_MAX, GB, DEFAULT_PLAY_RE,
};
