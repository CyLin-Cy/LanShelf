'use strict';

/* T-20261218-12 (Q-06): /api/thumbcache GET/HEAD (thumbnail/video cache status + lightweight cfg views).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   The POST branch of the same path stays inline before mainRouteTable dispatch; this module
   only declares GET/HEAD and does not opt in to onMethodMismatch, so POST never reaches it
   and other methods keep the original global guard (405 Allow: GET, HEAD, POST via the
   thumbcache exception).
   Behavior kept identical:
     - cfg = getThumbCfg() once (never normalizeThumbCfg).
     - ?cfg=1 -> 200 {auto, videoSecond, lastClean, lastCleanRemoved||0, lastCleanFreed||0,
       lastCleanKept||0, nextCleanAt: anyAutoOn(cfg.auto) ? max(STARTED_AT+CLEAN_BOOT_DELAY_MS,
       (lastClean||0)+CLEAN_INTERVAL_MS) : 0}.
     - ?cfg=play -> ff=ffmpegPath(); 200 {ffmpeg: cfg.ffmpeg||'', ffmpegActive: ff||'',
       ffmpegSource: ff ? live ffmpegSource : '', ffmpegShadowed: ff ? live ffmpegShadowed : '',
       transcoder: cfg.transcoder||'auto', encoders: ffmpegEncoderStatus(),
       lastTranscode: {...live lastTranscode}}.
     - otherwise: dir=cacheDir(); st=await cacheStatCached(dir); pv=prevSafe();
       if pv: ps=await prevStatCached(pv); prevFiles/prevBytes sums of four buckets; prevBuckets
       array [{key:'img',files,bytes},{key:'cover',...},{key:'sub',...},{key:'play',...}];
       live runtime snapshot after awaits: prevJob/lastTranscode/ffmpegSource/ffmpegShadowed;
       prevEmpty = Boolean(pv && prevFiles===0 && !(prevJob && prevJob.state==='running'));
       capNow = readCapState(); 200 object with exact field order/values (dir/defaultDir/
       effectiveDir/prevDir/prevFiles/prevBytes/prevBuckets/prevEmpty/source/cacheRoot/prevMove
       fields/freeBytes/auto/videoSecond/lastClean/lastCleanRemoved/lastCleanFreed/lastCleanKept/
       nextCleanAt/files/bytes/playFiles/playBytes/capLimit/capMode/capFreeGB/capFreeMissing/
       capEnvLocked/...(requireAdmin(req).ok ? {capCeil,capRatio,capFixed} : {})/playTmpFiles/
       playTmpBytes/tmpStaleFiles/tmpStaleBytes/convActive/imgFiles/imgBytes/vidFiles/vidBytes/
       subFiles/subBytes/ffmpeg/ffmpegActive/ffmpegSource/transcoder/encoders/lastTranscode/
       ffmpegShadowed/imageThumbs/thumbs/coverCache/thumbFormat/cacheRoot/indexFile/...indexStat()).
     - source = cfg.dir ? 'custom' : CACHE_ROOT_SOURCE; prevDir = pv; capEnvLocked = PLAY_CACHE_MAX > 0.
     - mutable module state (prevJob, lastTranscode, ffmpegSource, ffmpegShadowed) read through
       the injected getThumbcacheRuntime() getter. */

const route = {
  path: '/api/thumbcache',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'GET cache status: cfg=1/play lightweight views, prev dir/move snapshot, cap state + admin cap configs, stats; POST stays inline',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const cfg = c.getThumbCfg();
    /* 轻量只读配置分支 (2026-11-19 统一架构 cleancfg 域): ?cfg=1 只回自动清理配置的
       10 个字段, 复用上面已规范化的 cfg (勿再调 normalizeThumbCfg, 否则丢启动戳),
       在 cacheStatCached 之前命中返回, 不遍历目录 / 不算旧位置 / 不做空登记清写盘.
       这是画面欺骗第二层 (切页面时效新鲜) 的取数口, 15s 一轮. 只读, 不设 requireAdmin
       (与整份 GET 同源同等级, 本机免登录可读), 返回字段是整份 GET 的子集, 不新增泄露面. */
    if (u.searchParams.get('cfg') === '1') {
      return c.sendJson(res, 200, {
        auto: cfg.auto,
        videoSecond: cfg.videoSecond,
        lastClean: cfg.lastClean,
        lastCleanRemoved: cfg.lastCleanRemoved || 0,
        lastCleanFreed: cfg.lastCleanFreed || 0,
        lastCleanKept: cfg.lastCleanKept || 0,
        /* nextCleanAt 不在 cfg 对象里, 照整份 GET 同式现算 (四类全关给 0).
           ⚠ 判据必须走 anyAutoOn, 不能写 cfg.auto -- 四细分之后它是对象, 恒为真值,
             那样四类全关时仍会下发一个时间点, 前端就画"下次检查 约 6 小时后",
             与结果行"四类全部关闭, 未执行自动清理"直接打架. */
        nextCleanAt: c.anyAutoOn(cfg.auto)
          ? Math.max(c.STARTED_AT + c.CLEAN_BOOT_DELAY_MS, (cfg.lastClean || 0) + c.CLEAN_INTERVAL_MS)
          : 0,
      });
    }
    /* 轻量播放配置分支 (本轮 playcfg 域): 供视频播放页配置回显与运行时读数共用.
       故意不算缓存占用, 不读 prevDir, 不写任何文件, 避免 playcfg 轮询触发整份 GET 的目录遍历. */
    if (u.searchParams.get('cfg') === 'play') {
      const ff = c.ffmpegPath();
      const rt0 = c.getThumbcacheRuntime();
      return c.sendJson(res, 200, {
        ffmpeg: cfg.ffmpeg || '',
        ffmpegActive: ff || '',
        ffmpegSource: ff ? rt0.ffmpegSource : '',
        ffmpegShadowed: ff ? rt0.ffmpegShadowed : '',
        transcoder: cfg.transcoder || 'auto',
        encoders: c.ffmpegEncoderStatus(),
        lastTranscode: { ...rt0.lastTranscode },
      });
    }
    const dir = c.cacheDir();
    const st = await c.cacheStatCached(dir);
    /* 旧位置(2026-10-27): 改目录后原来那份缓存不会自己走 -- 以前界面上连它占了多少都
       看不到. prevSafe() 是唯一合法值(拒绝盘符根 / 当前目录 / 两者的父子关系),
       数字用 prevStatCached 现算(30 秒记忆, 那个目录可能有几千个文件). */
    let pv = c.prevSafe();
    let prevFiles = 0, prevBytes = 0, prevBuckets = null;
    if (pv) {
      const ps = await c.prevStatCached(pv);
      prevFiles = (ps.imgFiles || 0) + (ps.vidFiles || 0) + (ps.subFiles || 0) + (ps.playFiles || 0);
      prevBytes = (ps.imgBytes || 0) + (ps.vidBytes || 0) + (ps.subBytes || 0) + (ps.playBytes || 0);
      /* 四桶明细(2026-10-28, 样板 v2b): 面板的 2x2 分格统计用. 合计(prevFiles/prevBytes)
         继续单算(搬运/删除确认框都读它们). key 用前端 NAME 表的键(cover 而不是 vid). */
      prevBuckets = [
        { key: 'img', files: ps.imgFiles || 0, bytes: ps.imgBytes || 0 },
        { key: 'cover', files: ps.vidFiles || 0, bytes: ps.vidBytes || 0 },
        { key: 'sub', files: ps.subFiles || 0, bytes: ps.subBytes || 0 },
        { key: 'play', files: ps.playFiles || 0, bytes: ps.playBytes || 0 },
      ];
    }
    const rt = c.getThumbcacheRuntime();
    /* Q-08: GET/HEAD 是纯读. 旧位置为空时只报告 prevEmpty, 不清登记/不写盘/不发广播.
       管理员要清理时由前端显式 POST /api/thumbcache {action:'prevClear'} (搬运收尾仍会自行清理). */
    const prevEmpty = Boolean(pv && prevFiles === 0 && !(rt.prevJob && rt.prevJob.state === 'running'));
    const capNow = c.readCapState();
    return c.sendJson(res, 200, {
      dir: cfg.dir,
      defaultDir: c.DEFAULT_CACHE_DIR,
      effectiveDir: dir,
      /* 旧位置: 上一次用的缓存目录里还剩什么(2026-10-27). 空串 = 没有需要提示的.
         前端只在 prevDir 非空且 files > 0 时画那个面板. */
      prevDir: pv,
      prevFiles,
      prevBytes,
      prevBuckets,
      prevEmpty,
      // 缓存根为什么落在这儿(env / portable-flag / portable-flag-off / portable-data /
      // removable / localappdata / basedir-fallback).设置页据此显示"来源",排障时也和日志对得上.
      source: cfg.dir ? 'custom' : c.CACHE_ROOT_SOURCE,
      cacheRoot: c.CACHE_ROOT,
      /* 上一个缓存位置的搬运快照(2026-10-28): 内存态, 重启即失 --
         那次搬运本来也断了, 刷新页面能接着看进度靠的就是每次读这份快照).
         kept = 同名不同大保留的(不覆盖也不删), 与"删不掉"并进 partial -- 不拆新状态
         (2026-10-28 用户裁决: 两成因的按钮/说明行为同构, 数据本就分开, 只欠精确文案);
         前端告警行按 kept/undeleted 分开组句. */
      prevMove: rt.prevJob ? {
        id: rt.prevJob.id, state: rt.prevJob.state, total: rt.prevJob.total, done: rt.prevJob.done,
        moved: rt.prevJob.moved, same: rt.prevJob.same, kept: rt.prevJob.kept,
        keptBytes: rt.prevJob.keptBytes, removedTmp: rt.prevJob.removedTmp,
        totalBytes: rt.prevJob.totalBytes || 0, movedBytes: rt.prevJob.movedBytes || 0,
        undeleted: rt.prevJob.undeleted || 0, undeletedBytes: rt.prevJob.undeletedBytes || 0,
        remainFiles: rt.prevJob.remainFiles || 0, remainBytes: rt.prevJob.remainBytes || 0,
        error: rt.prevJob.error || '',
      } : null,
      /* 目标盘可用空间(2026-10-27): 搬运确认框的"目标盘当前可用 X"读这里.
         null = statfs 取不到(老 Node), 前端对 null 整行不画. */
      freeBytes: capNow.freeBytes,
      auto: cfg.auto,
      videoSecond: cfg.videoSecond,
      lastClean: cfg.lastClean,
      lastCleanRemoved: cfg.lastCleanRemoved || 0,
      lastCleanFreed: cfg.lastCleanFreed || 0,
      lastCleanKept: cfg.lastCleanKept || 0,
      /* 下一次自动清理大概什么时候(2026-10-27). 由服务端算, 不让前端算:
         浏览器不知道进程什么时候启动, 也就分不出"启动 15 秒那一趟"和"上次清理 +6 小时".
         两个时钟只在一个地方读, 才不会出现"页面说 6 小时, 实际 15 秒后就跑"这种对不上.
         四类全关时给 0 = 不会跑(前端据此隐藏"下次检查"那一行).
         ⚠ 判据走 anyAutoOn, 不写 cfg.auto -- 见 ?cfg=1 那处的说明. */
      nextCleanAt: c.anyAutoOn(cfg.auto)
        ? Math.max(c.STARTED_AT + c.CLEAN_BOOT_DELAY_MS, (cfg.lastClean || 0) + c.CLEAN_INTERVAL_MS)
        : 0,
      files: st.files,
      bytes: st.bytes,
      playFiles: st.playFiles,
      playBytes: st.playBytes,
      /* 视频缓存上限(Q1 第 15 版): 只给**算出来的结果**, 不给原始配置.
         capLimit 为 null = 不限模式. 前端拿它做两件事:
           作用 A  比较 playBytes > capLimit, 超了就挂面板告警
           作用 B  准入拒绝时说明"上限是多少"(那一档的数字另由 507 响应体给)
         [WARN] 不要在这里下发 capCeil / capRatio / capFixed --
           那三个是原始配置, 属于 ?full=1 的范围(与本对象里 overrides / users 同档).
           capLimit 不敏感: 它就是一个数字, 局域网用户本来就看得到 playBytes. */
      capLimit: capNow.limit,
      capMode: capNow.mode,
      /* 自动模式公式里的两个输入, 供设置页"实际上限"那颗 ? 的说明行做算术展示
         (Q1 6.6.3.1). 不下发的话前端只能拿硬编码兜底值算, 于是说明行报的
         "可用空间 263.9 GB / 结果为 10 GB" 与框里服务端算出的数对不上 --
         2026-12-13 实测就是这个现象.
         与 capCeil / capRatio / capFixed 分开: 那两个是**可写配置**, 这两个是**当下读数**,
         读数不敏感(局域网用户本来就看得见 freeBytes), 不必等管理员. */
      capFreeGB: capNow.freeGB,
      /* 自动模式且 statfs 读不到可用空间时为 true; 其它模式始终 false.
         前端用它区分"不限模式"与"自动模式读不到读数". 只走接口响应, 不写盘. */
      capFreeMissing: capNow.freeMissing,
      /* 环境变量是否接管了上限. 与 search 那边的 envLocked 同一语义(11505 行那段注释):
         被接管时设置页要把控件置灰并说明原因.
         [WARN] 叫 capEnvLocked 不叫 envLocked -- thumbs 对象里已经有别的 envLocked
           (thumbBrowseInfo 那个, 管的是 THUMB_SOURCE_MAX_MB), 同名会互相盖掉. */
      capEnvLocked: c.PLAY_CACHE_MAX > 0,
      /* 三个原始配置值. **只在管理员视角下给** -- 它们是可写的配置参数.
         [WARN] 这里有两个坑, 都实测过:
           1  不能用 wantFull: 那是 /api/config 分支里的局部变量, handle() 走到本分支时
              不在它的作用域里 -> ReferenceError, 整个 GET 500.
           2  不能只用 admPerm(req,'cache'): 本路由的 GET **不做 requireAdmin**
              (本机免登录可读, 见上面那段注释), 所以 req.__adm 是空的, admPerm 恒 false.
              结果就是管理员也永远拿不到这三个值.
           正确判据: requireAdmin(req).ok -- 与 POST 分支同口径. 本机请求它返回 viaLocal=true. */
      ...(c.requireAdmin(req).ok ? {
        capCeil: cfg.capCeil,
        capRatio: cfg.capRatio,
        capFixed: cfg.capFixed,
      } : {}),
      // 转封装的半成品(.tmp).**不并进 playFiles**(它不是能用缓存, 只是垃圾),但要报出来:
      // 2026-10-17 之前它连数字都没有,"清空缓存后还占着几个 GB"根本查不到.
      playTmpFiles: st.playTmpFiles,
      playTmpBytes: st.playTmpBytes,
      /* 半成品的两种状态分开报(2026-10-27): 前两个是残留(值得看见, 橙), convActive 是
         "此刻真在转的"(系统在干活, 灰) -- 颜色只编码这一件事: 灰=在忙, 橙=有额外占用.
         两个都不进任何合计(cacheStat 的 files/bytes 本来就不含 playTmp). */
      tmpStaleFiles: st.tmpStaleFiles || 0,
      tmpStaleBytes: st.tmpStaleBytes || 0,
      convActive: st.convActive || 0,
      // 图片 / 视频两半分开的数(2026-10 起):设置页那两颗清理按钮各自只报自己那一半
      // (原来只有合起来的 files/bytes,'清除缩略图缓存'就没法说清"这次到底会删多少").
      // imgFiles + vidFiles = files(视频封面在 files 里,play 的不算).
      imgFiles: st.imgFiles,
      imgBytes: st.imgBytes,
      vidFiles: st.vidFiles,
      vidBytes: st.vidBytes,
      // 字幕缓存(2026-10-27): 设置页"占用与清理"第四行用它. 个数只数 .vtt, 字节含配对 .json
      // (口径见 cacheStat 里那段注释). files/bytes 这两个**合计字段不含它** -- 合计口径这次
      // 由前端重新定义(img+vid+sub+play), 服务端的老字段保持原义, 免得托盘/别处跟着变.
      subFiles: st.subFiles,
      subBytes: st.subBytes,
      ffmpeg: cfg.ffmpeg || '',
      ffmpegActive: c.ffmpegPath() || '',
      ffmpegSource: c.ffmpegPath() ? rt.ffmpegSource : '',
      // 转码器档位 + 各编码器现状:设置页"视频播放"里那三选和"重新检测"要用
      // (GET /api/thumbcache 是设置页读配置的主入口,放这儿它就不用再打第二个接口).
      transcoder: cfg.transcoder || 'auto',
      encoders: c.ffmpegEncoderStatus(),
      // 上次转码实际走的那条路(实况, 不是配置回显). 进程内保存, 重启后 at=0 -> 页面写"还没转过".
      lastTranscode: { ...rt.lastTranscode },
      // 被当前来源顶掉的那一份(通常是 PATH 上的);非空 = "你 PATH 上那份没用上",设置页据此提醒
      ffmpegShadowed: c.ffmpegPath() ? rt.ffmpegShadowed : '',
      // 图片缩略图引擎(sharp / PowerShell 兜底)现状 + 输出格式
      imageThumbs: c.imageThumbsInfo(),
      // 浏览图源 + 封面缓存现状(设置页那个下拉要显示真值;缓存条数是排查"封面为什么不出现"用的)
      thumbs: c.thumbBrowseInfo(),
      coverCache: c.coverCacheStat(),
      // 输出格式:配置的(它就是默认值,不用再 || jpg)
      thumbFormat: c.effectiveThumbFormat(),
      // 缓存根和搜索索引的现状:让设置页能把"缓存和配置已经分开,索引占了多大"显示出来
      cacheRoot: c.CACHE_ROOT,
      indexFile: c.SEARCH_IDX_FILE,
      ...c.indexStat(),
    });
  },
};

module.exports = { route };
