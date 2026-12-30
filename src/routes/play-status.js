'use strict';

const playOwner = require('../play-owner');

/* T-20261218-12 (Q-06): /api/play/status (GET/HEAD read-only snapshot) and
   /api/play/start (POST task start) - shared handler migrated from the inline branch in
   server.js handle() (after the global method guard; now dispatched by mainRouteTable
   before it).
   Methods:
     - statusRoute: GET/HEAD only, not opting in to onMethodMismatch. Other methods fall
       through to the original global method guard (405 Allow: GET, HEAD).
     - startRoute: POST only, not opting in. Non-POST /api/play/start still hits the
       existing dedicated guard left in server.js (sendMethodNotAllowed(res, ['POST'])).
   Behavior kept identical:
     - startTask selects start=true only for /api/play/start; wantRetry = startTask && retry=1;
       rel via resolvePath -> 404 这个文件不在列表里,或路径越界; stat fail -> 404 文件不存在;
       !isFile -> 400 这不是文件; kindOf !== 'video' -> 400 这不是视频;
     - audios = await probeAudioInfo(abs, st); audioIdx = clampAudioIdx(audio, audios);
     - force = force=1; if !force && rawPlayable(abs,st,audioIdx) -> 200 {ready:true,
       converting:false, native:true};
     - reason = force ? {...playReason(abs,st,audios,audioIdx), plan:'video', lossy:true,
       lossKind:'video', forced:true} : playReason(abs, st, audios, audioIdx);
     - kind = (reason.videoBad || force) ? 'transcode' : 'remux' (传给 playStatus, 任务登记时固定);
     - ro = playStatus(abs, st, audioIdx, {start:false, retry:wantRetry, force, kind});
       settled = ro.ready || ro.converting || ro.cancelled || ro.error;
     - if !settled: adm = await admitPlay(path.join(cacheDir(), PLAY_CACHE_SUB), st.size);
       if !adm.ok && adm.reason !== 'trim':
         capTxt = adm.capLimit === null ? '不限' : fmtBytes(adm.capLimit);
         why = adm.reason === 'disk' ? `磁盘可用 ${fmtBytes(adm.freeBytes || 0)}` : `上限 ${capTxt}`;
         log(`拒绝转封装:${path.basename(abs)} 需要 ${fmtBytes(adm.needBytes)}, ` +
             `${why}, 另需边距 ${fmtBytes(adm.margin)} (${adm.reason})`);
        200 { rel, audioIdx, audios, kind, ...reason, ready:false, converting:false,
           refused:true, refuseReason:adm.reason, needBytes:adm.needBytes, capLimit:adm.capLimit,
           freeBytes:adm.freeBytes, margin:adm.margin, playBytes:adm.total };
     - otherwise 200 { rel, audioIdx, audios, ...reason,
       ...playStatus(abs, st, audioIdx, {start:startTask, retry:wantRetry, force, kind}) }.
   T-20261230-10 (A-05): only startRoute (startTask=true) writes one explicit
   adminAudit action='play/start' on each 200 exit (native / refused / normal),
   target=rel, user=content user, via='content', and sets req.__auditDetail.
   GET/HEAD /api/play/status is read-only and never writes audit. */

function makeHandler(startTask) {
  return async function handler(ctx) {
    const c = ctx || {};
    const res = c.res;
    const u = c.u;
    const user = c.user;
    /* Q-08: GET/HEAD /api/play/status 只读快照; 只有 POST /api/play/start 可以登记任务/写缓存.
       retry 仅对显式启动生效, GET 带 retry=1 不再清除取消/失败记录.
       T-20261230-25 (M-19): 该快照允许的副作用仅两项: 缓存命中时 LRU touch 与准入拒绝日志 (见 ARCHITECTURE 第 6 节);
       除此之外不登记任务/不写缓存产物/不应用 retry. */
    const wantRetry = startTask && u.searchParams.get('retry') === '1';
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, user);
    if (!abs) return c.sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return c.sendError(res, 400, '这不是文件');
    if (c.kindOf(abs) !== 'video') return c.sendError(res, 400, '这不是视频');
    const audios = await c.probeAudioInfo(abs, st);
    const audioIdx = c.clampAudioIdx(u.searchParams.get('audio'), audios);
    // ⚠ 非第一条音轨时 rawPlayable 必然为 false(见它上面那段):选了音轨 2 就必须转封装,
    //   否则原文件直出, <video> 只播它自己挑的那一条, 用户点了等于没点(这是最隐蔽的一种"没效果")
    // ★ force=1 = **前端真的放不出来之后**喊的重编码(见 playTarget 那段).它必须排在
    //   rawPlayable 前面:这类文件的特征恰恰是"白名单说能直出,而客户端解不了",
    //   再回一句 native:true 就等于让前端原地打转(以前的表现正是"转封装也失败了"的假话).
    const force = u.searchParams.get('force') === '1';
    const owner = playOwner.ownerKey(user, u.searchParams.get('cid'));
    const auditStart = (reason, ok) => {
      if (!startTask) return;
      if (c.req) c.req.__auditDetail = true;
      if (typeof c.adminAudit === 'function') {
        c.adminAudit({
          ip: typeof c.clientIp === 'function' ? c.clientIp(c.req) : '',
          user, via: 'content', action: 'play/start', target: rel,
          reason: reason || '', ok: !!ok, status: 200,
        });
      }
    };
    if (!force && c.rawPlayable(abs, st, audioIdx)) {
      auditStart('native', true);
      return c.sendJson(res, 200, { ready: true, converting: false, native: true });
    }
    // 顺手把"为什么要转"给前端:它据此把提示写准(浏览器读不到音轨编码,只有服务端能说)
    // force 时把"有损"说准:那一次是**真的要重编码视频**,不是无损换壳(前端靠 lossy 亮
    // "用播放器打开"那颗按钮,并写"转码"而不是"转封装").
    const reason = force
      ? { ...c.playReason(abs, st, audios, audioIdx), plan: 'video', lossy: true, lossKind: 'video', forced: true }
      : c.playReason(abs, st, audios, audioIdx);
    const kind = (reason.videoBad || force) ? 'transcode' : 'remux';
    /* 作用 B 准入拒绝(2026-12-13). 放在这里而不是 playStatus 里面, 有三个原因:
         1) playStatus 是**同步**函数, 而准入要读缓存桶(异步). 把它改成 async 会
            破坏另外两处 `...playStatus(...)` 的 spread 展开.
         2) playStatus 同时承担"只读快照"(start:false)与"起任务"两种用法.
            准入只对后者有意义 -- 只读快照被拒是没道理的, 用户还没决定要转.
         3) ⚠ 最关键: playStatus 在 mayStart 为真时**会真的起任务**. 所以不能
            "先调它,再判准入" -- 那时任务已经起来了. 必须先用 start:false 读一次,
            判完再决定要不要真起.
       ⚠ 只算不删: admitPlay 内部调 planTrim, 一个文件都不碰.
         先删了才发现还是不够, 用户既没看成片又丢了缓存.
       ⚠ reason === 'trim' 表示"清了缓存就够", 这条**放行**:
         腾地方由 convertPlayable 里那一处 trimPlayCache 负责(它本来就做这件事).
         只有 'cap' / 'disk' 才是真拒绝. */
    /* T-20261230-25 (M-18): 只读预读一律 retry:false -- 不能在这里把 cancelled/error 记录删掉,
       否则随后准入拒绝时旧状态已丢失. 需要 retry 的记录不短路: 先过准入, 通过了才在最后的
       start 调用里带 retry:true 删除旧记录并重开. */
    const ro = c.playStatus(abs, st, audioIdx, { start: false, retry: false, force, owner, kind });
    /* 已有结论(转好了 / 正在转 / 非重试时的已取消或上次失败)就照原样回, 不做准入:
       这几种情况下这次请求都不会起新任务, 判准入没有意义. */
    const settled = ro.ready || ro.converting || (!wantRetry && (ro.cancelled || ro.error));
    if (!settled) {
      const adm = await c.admitPlay(c.path.join(c.cacheDir(), c.PLAY_CACHE_SUB), st.size);
      if (!adm.ok && adm.reason !== 'trim') {
        const capTxt = adm.capLimit === null ? '不限' : c.fmtBytes(adm.capLimit);
        const why = adm.reason === 'disk'
          ? `磁盘可用 ${c.fmtBytes(adm.freeBytes || 0)}`
          : `上限 ${capTxt}`;
        c.log(`拒绝转封装:${c.path.basename(abs)} 需要 ${c.fmtBytes(adm.needBytes)}, `
          + `${why}, 另需边距 ${c.fmtBytes(adm.margin)} (${adm.reason})`);
        /* 回包形状与 playStatus 的"没在转"一致, 外加四个数字.
           前端据 refused 画失败卡; 那四个数字就是卡片上要写的两行:
             "需要 X"     -> needBytes
             "最多可用 Y" -> capLimit(策略) 或 freeBytes - margin(物理), 取小的那个.
           ⚠ 不下发 trim 这个中间态: 那是服务端自己的决定, 不是用户要看的信息.
           ⚠ 不写 playJobs: 拒绝不是失败, 不该进负缓存表 -- 进去了前端那条
             "重新转封装"会点不动(负缓存 20 秒).
           ★ kind(2026-12-14): 拒绝卡的副标题是"无法提交<转封装|转码>任务",
             那两个字必须跟着这次实际要做的动作走. 判据与 /api/play/plan 里那句
             **同一个**(videoBad || force -> transcode), 不另写一套:
             前端拿到 kind 后直接 convertWord(kind), 不自己推断.
             ⚠ 前端推不出来: 它手上只有 plan 那一次回包的 kind, 而用户可能在那之后
               换过音轨(选了浏览器不认的那条 -> 从 remux 变 transcode). 服务端此刻
               手里的 reason 才是对的. */
        auditStart('refused:' + adm.reason, false);
        return c.sendJson(res, 200, {
          rel, audioIdx, audios, kind,
          ...reason,
          ready: false, converting: false,
          refused: true, refuseReason: adm.reason,
          needBytes: adm.needBytes, capLimit: adm.capLimit,
          freeBytes: adm.freeBytes, margin: adm.margin,
          /* playBytes(2026-12-14): 拒绝卡第三行"当前占用"的数.
             admitPlay 内部算过(plan.total), 就是 play 桶的当前总字节.
             与 /api/thumbcache 下发的那个 playBytes 同义, 但那份要另发一次请求,
             灯箱里不该为这一个数去调设置页的接口. */
          playBytes: adm.total,
        });
      }
    }
    auditStart(kind, true);
    return c.sendJson(res, 200, {
      rel, audioIdx, audios,
      ...reason,
      ...c.playStatus(abs, st, audioIdx, { start: startTask, retry: wantRetry, force, owner, kind }),
    });
  };
}

const handler = makeHandler(false);
const startHandler = makeHandler(true);

const route = {
  path: '/api/play/status',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'read-only play status snapshot (start:false); admission then start only for play/start',
  handler,
};

const startRoute = {
  path: '/api/play/start',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'POST start task for a video; admission (cap/disk unless trim) then start:true; GET/HEAD status is read-only',
  handler: startHandler,
};

module.exports = { route, startRoute };
