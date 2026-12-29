'use strict';

/**
 * 任务注册与调度 (task-registry).
 *
 * 从 server.js 提取的第四项模块边界 (T-20261216-07): 两类后台任务的排队调度与
 * 转封装任务的登记表. 只负责状态与规则, 不读取 server.js 的私有全局:
 * 日志, 任务键计算 (playTarget), 相对路径 (toRel) 与并发数由 createTaskRegistry 注入.
 *
 * 承载:
 *   - 缩略图生成队列: genQueue / genActive / GEN_QUEUE_MAX / GEN_CONCURRENCY / withGenSlot / pump
 *   - 转封装队列:     playQueue / playActive / PLAY_QUEUE_MAX / PLAY_CONCURRENCY / withPlaySlot / pumpPlay
 *   - 在途任务共享表: inFlight (缩略图与转封装按各自 key 共享同一个 Promise)
 *   - 转封装任务表:   playJobs / playProg / playLoss / playDone / playAbort
 *   - 规则:           playJobsSnapshot / notePlayDone / playQueueInfo / runningBlocking /
 *                     findPlayJob / cancelPlayJob / countActiveConversions
 *
 * 行为与提取前逐语句等价: 队列上限与拒绝文案, 并发, FIFO, 完成回减后继续泵送,
 * 任务记录字段, 取消/负缓存 TTL, 完成事件上限, 日志文案均未改变.
 */

const path = require('path');

const GEN_QUEUE_MAX = 200;         // 排太多说明后面那堆也不会等出结果,早点失败算了
const PLAY_QUEUE_MAX = 20;
const PLAY_JOB_TTL_MS = 5 * 60 * 1000;
/** 失败记录当"负缓存"用多久(见 playStatus 的 error 分支). 轮询间隔 1.5 秒, 20 秒足够挡住轮询把 ffmpeg 反复拉起来. */
const PLAY_ERR_TTL_MS = 20 * 1000;
const PLAY_DONE_MAX = 20;          // 每个归属只留最近 20 条完成事件, 免得常驻服务里越攒越多
const PLAY_DONE_TTL_MS = 24 * 60 * 60 * 1000;  // 待补播完成事件只保留 24 小时 (内存态)

/**
 * @param {object} deps
 * @param {function} deps.log            (...args) => void 业务日志
 * @param {function} deps.playTarget     (abs, st, audioIdx, force) => { key, out, ... } 任务键计算
 * @param {function} deps.toRel          (abs) => 相对路径
 * @param {number}   deps.genConcurrency 缩略图并发生成数
 * @param {number}   deps.playConcurrency 转封装并发数
 */
function createTaskRegistry(deps) {
  const d = deps || {};
  const log = d.log;
  const playTarget = d.playTarget;
  const toRel = d.toRel;
  const GEN_CONCURRENCY = d.genConcurrency;
  const PLAY_CONCURRENCY = d.playConcurrency;
  for (const [name, fn] of Object.entries({ log, playTarget, toRel })) {
    if (typeof fn !== 'function') throw new TypeError(`createTaskRegistry: 缺少依赖 ${name}`);
  }
  if (!Number.isFinite(GEN_CONCURRENCY) || !Number.isFinite(PLAY_CONCURRENCY)) throw new TypeError('createTaskRegistry: 缺少并发数');

  /* ---------------- 缩略图生成队列 ---------------- */
  const genQueue = [];
  let genActive = 0;
  /* 在途任务共享表: 缩略图 (ensureThumb) 与转封装 (ensurePlayable) 共用这一张表,
     键分别是各自的 inKey / t.key, 形态不同互不冲突. 同键再次请求共享同一个 Promise. */
  const inFlight = new Map();

  function withGenSlot(fn, key, token) {
    return new Promise((resolve, reject) => {
      if (token && token.cancelled) {
        const ce = new Error(token.reason || '缩略图任务已取消');
        ce.cancelled = true;
        ce.cancelReason = ce.message;
        reject(ce);
        return;
      }
      if (genQueue.length >= GEN_QUEUE_MAX) { reject(new Error('缩略图任务排队过多,请稍后再试')); return; }
      genQueue.push({ fn, resolve, reject, key: key || '', token: token || null });
      pump();
    });
  }

  function pump() {
    while (genActive < GEN_CONCURRENCY && genQueue.length) {
      const job = genQueue.shift();
      genActive++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => { genActive--; pump(); });
    }
  }

  /* ---------------- 转封装队列 ----------------
     转封装用的是**另一套**队列(默认只跑 1 个): 把一个几百 MB 的 MKV 重编码可能几十分钟,
     跟缩略图抢那 3 个槽位会让整个页面(包括图片封面)全部卡住排队. */
  const playQueue = [];
  let playActive = 0;

  function withPlaySlot(fn, key) {
    return new Promise((resolve, reject) => {
      if (playQueue.length >= PLAY_QUEUE_MAX) { reject(new Error('转封装任务排队过多,请稍后再试')); return; }
      playQueue.push({ fn, resolve, reject, key });   // key: 让 playQueueInfo(key) 能回答"**这条**排第几"
      pumpPlay();
    });
  }

  function pumpPlay() {
    while (playActive < PLAY_CONCURRENCY && playQueue.length) {
      const job = playQueue.shift();
      playActive++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => { playActive--; pumpPlay(); });
    }
  }

  /* ---------------- 转封装任务登记表 ---------------- */
  const playJobs = new Map();     // key -> { startedAt, lastSeen, error, cancelled, rel, abs, audioIdx, force, ... }
  // 转封装的实时进度: key -> { tier, stage, pct, speed } (由 ensurePlayable 传进去的回调写, 转完就删).
  const playProg = new Map();
  // 转出来的产物路径 -> { tier, stage, lossy, lossKind }: 第 1 档 -c copy 无损, 第 2 档只有音频有损, 第 3 档视频也重编码.
  const playLoss = new Map();
  // 按归属保存的待补播完成事件: ownerKey -> [{ rel, name, ext, tier, stage, size, at }]
  // 只有发起该任务的客户端 (clientId + 当前登录用户) 能通过 /api/play/done 取到自己的事件.
  const playDoneByOwner = new Map();
  // key -> runChild 给的句柄 (见 ensurePlayable); 显式取消与关闭时靠它 abort 正在跑的那一次 ffmpeg.
  const playAbort = new Map();
  /* Q-05 B3: prevMove (上一个缓存位置搬运) 的单飞所有权.
     预检有多个 await, 同步占位 prevMoveReserved 挡住并发第二个请求; 预检成功后由 startPrevMove
     把 job 登记进来 (beginPrevMove), 运行中的 job 同样挡住后续请求 (prevMoveBusy).
     失败/完成不覆盖别人的 job: setPrevMoveJobError 只改仍属于当前运行中的那一条. */
  let prevMoveReserved = false;
  let prevMoveJob = null;
  function prevMoveBusy() {
    return prevMoveReserved || !!(prevMoveJob && prevMoveJob.state === 'running');
  }
  /** 原子地占用 prevMove (同步, 无 await): true=已占用, false=已有搬运或预检在进行. */
  function tryReservePrevMove() {
    if (prevMoveBusy()) return false;
    prevMoveReserved = true;
    return true;
  }
  function releasePrevMoveReserve() { prevMoveReserved = false; }
  function isPrevMoveReserved() { return prevMoveReserved; }
  function setPrevMoveReserved(v) { prevMoveReserved = !!v; }
  /** 预检成功后登记新 job. 仍有 running 的旧 job 时拒绝并返回 false (不覆盖). */
  function beginPrevMove(job) {
    if (prevMoveJob && prevMoveJob.state === 'running') return false;
    prevMoveJob = job;
    return true;
  }
  /** 只把当前这条 running job 置为 error; 已被替换/未登记时为 no-op. */
  function setPrevMoveJobError(msg) {
    if (prevMoveJob && prevMoveJob.state === 'running') {
      prevMoveJob.state = 'error';
      prevMoveJob.error = msg;
    }
  }
  function getPrevMoveJob() { return prevMoveJob; }
  function prevMoveSnapshot() {
    return { reserved: prevMoveReserved, busy: prevMoveBusy(), job: prevMoveJob };
  }

  function prunePlayDone(now) {
    const t = Number.isFinite(now) ? now : Date.now();
    for (const [owner, arr] of playDoneByOwner) {
      const keep = arr.filter((e) => e && (t - e.at) <= PLAY_DONE_TTL_MS);
      if (keep.length) playDoneByOwner.set(owner, keep);
      else playDoneByOwner.delete(owner);
    }
  }

/** 记一条"转好了"事件. 只有带 owner 的任务才产生补播事件; 无 owner 不广播.
 *  taskKey 是任务的稳定身份 (与 playJobs 表的键一致), 完成通知按它去重与确认;
 *  缺失时退回 rel (旧客户端兼容). */
function notePlayDone(abs, tier, stage, size, owner, taskKey) {
  const key = typeof owner === 'string' ? owner : '';
  if (!key) return false;
  prunePlayDone();
  const arr = playDoneByOwner.get(key) || [];
  arr.push({
    rel: toRel(abs), name: path.basename(abs), ext: path.extname(abs).toLowerCase(),
    tier, stage: stage || '', size: Number(size) || 0, at: Date.now(),
    taskKey: typeof taskKey === 'string' ? taskKey : '',
  });
  while (arr.length > PLAY_DONE_MAX) arr.shift();
  playDoneByOwner.set(key, arr);
  return true;
}

  /** 当前还在转的任务清单(列表角标 / 页面状态条 / 后端轮询都吃这一份).
   *  ⚠ 只报"还活着的": 转完/取消/失败的记录会在 playJobs 里留到 TTL, 但界面不该再看它们. */
  function playJobsSnapshot(filter) {
    const match = typeof filter === 'function' ? filter : null;
    const q = playQueueInfo();
    const out = [];
    const matched = [];
    /* T-20261228-08: 每条任务带 queued 标记 (是否仍在 playQueue 等槽位).
       状态面板据此区分 排队中 (查看 禁用) 与 准备中 (已登记但还没有进度). */
    const waiting = new Set(playQueue.map((x) => x && x.key));
    for (const [key, rec] of playJobs) {
      if (rec.cancelled || rec.error) continue;
      if (match && !match(rec)) continue;
      const pr = playProg.get(key) || {};
      /* 任务类型: 已有实际档位时按实际档位 (运行中可能从转封装升级到重编码);
         排队/准备中尚无 tier 时取登记时固定的计划 kind; 都没有则回空串, 不默认成转封装. */
      const tierKnown = typeof pr.tier === 'number';
      const kind = tierKnown
        ? (pr.tier >= 2 ? 'transcode' : 'remux')
        : ((rec.kind === 'transcode' || rec.kind === 'remux') ? rec.kind : '');
      matched.push(key);
      out.push({
        rel: rec.rel || '', taskKey: key, forced: !!rec.force,
        // audioIdx 一起给出去: 状态条那颗"取消"要按 (rel, audio) 找到同一个任务(键里含音轨, 见 playTarget)
        audioIdx: Number(rec.audioIdx) || 0,
        kind,
        tier: (typeof pr.tier === 'number' ? pr.tier : null),
        stage: pr.stage || '',
        pct: (typeof pr.pct === 'number' ? pr.pct : null),
        speed: pr.speed || '',
        queued: waiting.has(key),
        seconds: Math.round((Date.now() - (rec.startedAt || Date.now())) / 1000),
        // "有没有人正在等它" -- 状态条那颗[取消任务]要按这个挑. 只有 /api/play/status 的轮询与
        // 阻塞式 /api/play 的心跳会刷 lastSeen; /api/play/jobs 自己不碰它, 所以这个信号是干净的.
        idleSec: Math.round((Date.now() - (rec.lastSeen || rec.startedAt || Date.now())) / 1000),
        watching: (Date.now() - (rec.lastSeen || 0)) < 5000,
      });
    }
    if (!match) return { jobs: out, queue: q.queue, active: q.active, max: q.max };
    const queued = new Set(playQueue.map((x) => x && x.key));
    const queue = matched.filter((k) => queued.has(k)).length;
    const active = Math.max(0, matched.length - queue);
    return { jobs: out, queue, active, max: q.max };
  }

  /** 队列/并发快照. 传 key 时额外回答"**这条**任务是不是还在排队". */
  function playQueueInfo(key) {
    const pos = key ? playQueue.findIndex((x) => x && x.key === key) : -1;
    const info = {
      queue: playQueue.length,        // 还在排队等槽位的
      active: playActive,             // 正在跑的(PLAY_CONCURRENCY)
      max: PLAY_QUEUE_MAX,            // 满了是**直接拒绝**(不是继续排), 前端要把这句话说准
      ...(key ? { waiting: pos >= 0, ahead: pos >= 0 ? pos : 0 } : {}),
    };
    // 排队时"前面挡着谁": 并发=1 时正在跑的那一条就是唯一的阻塞者 -- 它不在 playQueue 里, 但有进度(playProg).
    if (pos >= 0) info.blocking = runningBlocking();
    return info;
  }

  /** 现在"正在跑"的那一条(并发 1 = 唯一). 排队那一屏要写"前面: 片名 45%"靠的就是它. */
  function runningBlocking() {
    const queued = new Set(playQueue.map((x) => x && x.key));
    for (const [k, p] of playProg) {
      if (queued.has(k)) continue;                      // 还在排队的没有进度
      const rec = playJobs.get(k);
      return {
        rel: rec ? rec.rel : "",
        tier: (typeof p.tier === "number" ? p.tier : null),
        stage: p.stage || "",
        pct: (typeof p.pct === "number" ? p.pct : null),
        speed: p.speed || "",
        seconds: rec ? Math.round((Date.now() - (rec.startedAt || Date.now())) / 1000) : 0,
      };
    }
    return null;
  }

  /** 找这个文件在 playJobs 里的记录: **强制键与普通键都试**.
   *  force 的那一份产物有独立键(见 playTarget), 而取消/转后台这两条请求不一定带着 force 参数. */
  function findPlayJob(abs, st, audioIdx, force) {
    const a = playTarget(abs, st, audioIdx, force);
    if (playJobs.has(a.key)) return { t: a, rec: playJobs.get(a.key) };
    const b = playTarget(abs, st, audioIdx, !force);
    if (playJobs.has(b.key)) return { t: b, rec: playJobs.get(b.key) };
    return { t: a, rec: null };
  }

  /** 停掉一个正在转的任务. 返回 true 表示确实停了一个; false 表示它本来就不在转(已转完/已失败/没这个任务).
   *  at 是给用户看的原因; from = 谁取消的(page / nav / chip / tray / gone / grace / auto).
   *  key (T-20261229-05): 显式任务键. 提供时直接按该键定位任务, 同文件的不同音轨/强制任务互不误伤. */
  function cancelPlayJob(abs, st, audioIdx, at, force = false, from = 'auto', key = '') {
    let t, rec;
    if (typeof key === 'string' && key && playJobs.has(key)) {
      t = { key };
      rec = playJobs.get(key);
    } else {
      ({ t, rec } = findPlayJob(abs, st, audioIdx, force));
    }
    if (!rec) return false;
    // 已经失败过的记录不许被"取消"改写: 否则真实原因被掩盖, cancelledAt 还会把记录多锁一段.
    if (rec.error) return false;
    const tok = playAbort.get(t.key);
    // Q-05: rename 提交已开始/完成时取消失败, 调用方不会收到"已取消"但产物落盘.
    if (isPlayCommitLocked(tok)) return false;
    rec.cancelled = at || '已取消转封装';
    rec.cancelFrom = from;              // 谁取消的: 回包会给出去(见 playStatus 的 cancelled 分支)
    rec.cancelledAt = Date.now();
    rec.lastSeen = Date.now();
    // 正在跑的那一档: 句柄挂在 playAbort, 这里把它杀掉. 光 abort 不够: convertPlayable 读的是 token.cancelled.
    if (tok) {
      tok.cancelled = rec.cancelled;
      if (tok.abort) { try { tok.abort(rec.cancelled); } catch (_) { /* 已经收尾 */ } }
    }
    /* Q-05: 还没轮到槽位的任务直接移出队列并拒绝, 不占后面的槽位也不起 ffmpeg.
       key 由调用方 (ensurePlayable / playStatus) 登记, 只移除匹配的排队项. */
    const qi = playQueue.findIndex((x) => x && x.key === t.key);
    if (qi >= 0) {
      const [job] = playQueue.splice(qi, 1);
      try {
        const ce = new Error(rec.cancelled);
        ce.cancelled = true;
        ce.cancelReason = rec.cancelled;
        job.reject(ce);
      } catch (_) { /* 已经收尾 */ }
    }
    log(`取消转封装:${path.basename(abs)}(${rec.cancelled})`);
    return true;
  }
  /* Q-05 B4: 提交窗口 (rename 前后) 的命令接口. 任务在 rename 前调用 beginPlayCommit(token)
     同步置 committing; rename 失败 endPlayCommit(token, false) 复位; 成功后 endPlayCommit(token, true)
     置 committed. cancelPlayJob 见到 committing/committed 一律拒绝取消. 状态仍保存在 token 上,
     与 convertPlayable 既有调用点兼容; 注册表只是把状态转换收成显式命令, 不导出内部容器. */
  function beginPlayCommit(token) {
    if (!token) return false;
    token.committing = true;
    return true;
  }
  function endPlayCommit(token, ok) {
    if (!token) return false;
    token.committing = false;
    if (ok) token.committed = true;
    return true;
  }
  function isPlayCommitLocked(token) {
    return !!(token && (token.committing || token.committed));
  }

  /* ---------------- 计数/查询 (供路由, 状态与统计使用) ---------------- */
  /** 仍在转(未取消/未失败)的转封装任务数, 供 cacheStat 判断本进程写的半成品是否仍在写. */
  function countActiveConversions() {
    let n = 0;
    for (const [, rec] of playJobs) { if (!rec.cancelled && !rec.error) n++; }
    return n;
  }
  function getGenActive() { return genActive; }
  function getGenWaiting() { return genQueue.length; }
  function getPlayActive() { return playActive; }
  function getPlayWaiting() { return playQueue.length; }
  /** 两个队列的现状(诊断用). */
  function queueCounts() {
    return { thumbActive: genActive, thumbWaiting: genQueue.length, playActive, playWaiting: playQueue.length };
  }

  /* Q-05: command API + frozen facades (no mutable Map/array is exported).
     Facades keep the historical get/set/delete/has/size call shapes used by existing
     consumers, but own no storage: every operation goes through the registry, and
     playLoss trimming stays inside setPlayLoss. */
  function getInFlight(key) { return inFlight.get(key); }
  function setInFlight(key, task) { inFlight.set(key, task); }
  function deleteInFlight(key) { inFlight.delete(key); }
  function hasInFlight(key) { return inFlight.has(key); }
  function getPlayJob(key) { return playJobs.get(key); }
  function setPlayJob(key, rec) { playJobs.set(key, rec); }
  function deletePlayJob(key) { playJobs.delete(key); }
  function hasPlayJob(key) { return playJobs.has(key); }
  function getPlayProg(key) { return playProg.get(key); }
  function setPlayProg(key, p) { playProg.set(key, p); }
  function deletePlayProg(key) { playProg.delete(key); }
  function hasPlayProg(key) { return playProg.has(key); }
  function getPlayLoss(out) { return playLoss.get(out); }
  function setPlayLoss(out, rec) {
    playLoss.set(out, rec);
    if (playLoss.size > 200) {
      const oldest = playLoss.keys().next().value;
      if (oldest !== undefined) playLoss.delete(oldest);
    }
  }
  function deletePlayLoss(out) { playLoss.delete(out); }
  function playDoneSnapshot(owner) {
    prunePlayDone();
    if (owner !== undefined) {
      const arr = playDoneByOwner.get(owner) || [];
      return arr.map((e) => Object.assign({}, e));
    }
    const out = [];
    for (const arr of playDoneByOwner.values()) for (const e of arr) out.push(Object.assign({}, e));
    return out;
  }
  function getPlayAbort(key) { return playAbort.get(key); }
  function setPlayAbort(key, tok) { playAbort.set(key, tok); }
  function deletePlayAbort(key) { playAbort.delete(key); }
  /* Q-05: 取消仍在 genQueue 里排队,尚未占槽位的缩略图任务.
     支持按 token 身份 (HTTP 请求 close) 或按任务键取消; 已开始执行的任务不在队列中返回 false. */
  function cancelGenEntry(job, at) {
    const msg = at || '缩略图任务已取消';
    try {
      const ce = new Error(msg);
      ce.cancelled = true;
      ce.cancelReason = msg;
      job.reject(ce);
    } catch (_) { /* 已经收尾 */ }
    log(`取消缩略图任务:${job.key || ''}(${msg})`);
  }
  function cancelGenToken(token, at) {
    if (!token) return false;
    const i = genQueue.findIndex((x) => x && x.token === token);
    if (i < 0) return false;
    const [job] = genQueue.splice(i, 1);
    cancelGenEntry(job, at || token.reason);
    return true;
  }
  function cancelGenJob(key, at) {
    if (!key) return false;
    const i = genQueue.findIndex((x) => x && x.key === key);
    if (i < 0) return false;
    const [job] = genQueue.splice(i, 1);
    cancelGenEntry(job, at);
    return true;
  }

  const inFlightApi = Object.freeze({
    get: getInFlight, set: setInFlight, delete: deleteInFlight, has: hasInFlight,
    get size() { return inFlight.size; },
  });
  const playJobsApi = Object.freeze({
    get: getPlayJob, set: setPlayJob, delete: deletePlayJob, has: hasPlayJob,
    get size() { return playJobs.size; },
  });
  const playProgApi = Object.freeze({
    get: getPlayProg, set: setPlayProg, delete: deletePlayProg, has: hasPlayProg,
    get size() { return playProg.size; },
  });
  const playLossApi = Object.freeze({
    get: getPlayLoss, set: setPlayLoss, delete: deletePlayLoss,
    get size() { return playLoss.size; },
  });
  const playDoneApi = Object.freeze({
    filter(fn) {
      prunePlayDone();
      const out = [];
      for (const arr of playDoneByOwner.values()) {
        for (const e of arr) if (typeof fn !== 'function' || fn(e)) out.push(Object.assign({}, e));
      }
      return out;
    },
    forOwner(owner, since) {
      prunePlayDone();
      if (typeof owner !== 'string' || !owner) return [];
      const min = Number(since) || 0;
      const arr = playDoneByOwner.get(owner) || [];
      return arr.filter((e) => e.at > min).map((e) => Object.assign({}, e));
    },
    ack(owner, rel, taskKey) {
      prunePlayDone();
      if (typeof owner !== 'string' || !owner) return 0;
      const arr = playDoneByOwner.get(owner);
      if (!arr || !arr.length) return 0;
      /* 优先按任务键精确确认: 同 rel 的不同音轨/强制任务互不影响.
         没有 taskKey (旧客户端) 时退回按 rel 清除, 保持向后兼容. */
      const next = (typeof taskKey === 'string' && taskKey)
        ? arr.filter((e) => e.taskKey !== taskKey)
        : ((typeof rel === 'string' && rel) ? arr.filter((e) => e.rel !== rel) : arr);
      if (next.length) playDoneByOwner.set(owner, next);
      else playDoneByOwner.delete(owner);
      return arr.length - next.length;
    },
  });
  const playAbortApi = Object.freeze({
    get: getPlayAbort, set: setPlayAbort, delete: deletePlayAbort,
    get size() { return playAbort.size; },
    values() { return playAbort.values(); },
  });

  return {
    GEN_QUEUE_MAX, PLAY_QUEUE_MAX, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, PLAY_DONE_MAX, PLAY_DONE_TTL_MS, GEN_CONCURRENCY, PLAY_CONCURRENCY,
    withGenSlot, withPlaySlot, playQueueInfo, runningBlocking, findPlayJob, cancelPlayJob, notePlayDone,
    playJobsSnapshot, countActiveConversions, getGenActive, getGenWaiting, getPlayActive, getPlayWaiting, queueCounts,
    cancelGenToken, cancelGenJob,
    getInFlight, setInFlight, deleteInFlight, hasInFlight,
    getPlayJob, setPlayJob, deletePlayJob, hasPlayJob,
    getPlayProg, setPlayProg, deletePlayProg, hasPlayProg,
    getPlayLoss, setPlayLoss, deletePlayLoss, playDoneSnapshot,
    getPlayAbort, setPlayAbort, deletePlayAbort,
    beginPlayCommit, endPlayCommit, isPlayCommitLocked,
    prevMoveBusy, tryReservePrevMove, releasePrevMoveReserve, isPrevMoveReserved, setPrevMoveReserved,
    beginPrevMove, setPrevMoveJobError, getPrevMoveJob, prevMoveSnapshot,
    inFlight: inFlightApi, playJobs: playJobsApi, playProg: playProgApi,
    playLoss: playLossApi, playDone: playDoneApi, playAbort: playAbortApi,
  };
}

module.exports = { createTaskRegistry, GEN_QUEUE_MAX, PLAY_QUEUE_MAX, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, PLAY_DONE_MAX, PLAY_DONE_TTL_MS };
