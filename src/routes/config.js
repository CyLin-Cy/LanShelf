'use strict';

/* T-20261218-12 (Q-06): /api/config (settings page bootstrap / capability + status snapshot).
   Migrated from the inline branch in server.js handle() (after content auth, read-only).
   Only GET/HEAD reach this handler; other methods keep the original flow (global method
   guard 405) by not opting in to onMethodMismatch.
   Behavior kept identical:
     - wantFull = ?full=1; adm = requireAdmin(req); wantFull && !adm.ok -> 403
       需要管理员: 本机页面,托盘令牌,或已登录的远程管理员;
     - cs = getCovers(); folderList = getRoots(); visibleRoots = wantFull ? folderList : rootsFor(user);
     - T-20261231-02: the old top-banner payload is gone (the two sharp long strings were removed
       with it). configBroken, dataDir and appDirWritable are returned only to the local
       administrator (adm.ok && adm.viaLocal);
       remote admins and ordinary content viewers do not receive those fields. foldersBroken is
       a public boolean for every content viewer (no path/filename) so the home empty state can
       distinguish broken config from a healthy empty folder list.
     - 200 object field order/values kept for remaining fields. Mutable module flags are read
       through getConfigRuntime(): authRequired preserves the || short-circuit before getUsers,
       then one fresh snapshot supplies foldersBroken/configBroken (after getUsers updates).
       Search runtime state comes from getSearchRuntime() (searchScan/searchIdxLoaded/
       searchEngineApplied/searchLast) captured just before building the response.
     - per-request principal/user come from the dispatch context.
      - returns: version/folders/overrides/rootLabel/authRequired/foldersBroken/lanUrls/port/users/
        userCount/me/admin/covers/videoThumbSecond/videoThumbs/remux/transcoder/encoders/
        imageThumbs/thumbs/thumbBg/theme/listLimit/search/queues; local-admin-only additions:
        configBroken/dataDir/appDirWritable. */

const route = {
  path: '/api/config',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'settings bootstrap snapshot: roots filtering by full, foldersBroken, me/admin, covers, thumb/themes/search capabilities, queues; local-admin-only configBroken/dataDir/appDirWritable',
  handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const user = c.user;
    // 设置页要全量清单(用来编辑权限):?full=1,判定走 requireAdmin -- 本机页面 / 托盘令牌 /
    // 已登录的远程管理员三条都认. ★ 这里以前写的是"只认本机 + 托盘令牌", 那是 1.10.0 之前的
    // 旧话: 当时注释和 403 文案一起改了, 唯独这两行没跟上, 于是注释比代码严了一整版.
    // 未授权**直接 403**,不许静默降级成过滤后的清单:权限窗口照着残缺清单显示,
    // 用户会以为自己配过的权限整片没了,回头一保存就真没了.
    const wantFull = u.searchParams.get('full') === '1';
    // 管理身份只算一次: 本机页面/令牌, 或已登录的远程管理员(2026-10-21 起)
    const adm = c.requireAdmin(req);
    if (wantFull && !adm.ok) {
      return c.sendError(res, 403, '需要管理员: 本机页面,托盘令牌,或已登录的远程管理员');
    }
    /* T-20261230-23 (D-23): 与 A-01 的 searchcfg 口径一致, 非管理员不给索引路径/扫描错误/上次查询. */
    const admOk = !!(adm && adm.ok);
    const cs = c.getCovers();
    const folderList = c.getRoots();          // 读一次,顺带刷新 rootsBroken(handle 开头也读过一次,这里是缓存命中)
    // 这个用户看得见的那些文件夹(本机 / full = 全量)
    const visibleRoots = wantFull ? folderList : c.rootsFor(user);
    const srt = c.getSearchRuntime();
    const searchScan = srt.searchScan || {};
    const searchIdxLoaded = srt.searchIdxLoaded;
    const searchEngineApplied = srt.searchEngineApplied;
    const searchLast = srt.searchLast || {};
    const principal = c.principal;
    const authRequired = (c.getConfigRuntime().usersBroken || c.getUsers().length > 0);
    const wrNow = c.getConfigRuntime();
    const localAdmin = !!(admOk && adm.viaLocal);
    return c.sendJson(res, 200, {
      version: c.APP_VERSION,
      // full 时把 users 一起给出(权限窗口要按名单渲染);过滤后的清单不带名单,免得把
      // "还有哪些账号"泄露给局域网用户
      folders: visibleRoots.map((r) => (wantFull
        ? { name: r.name, path: r.path, hidden: r.hidden || [], ...(r.users === undefined ? {} : { users: r.users }) }
        : { name: r.name, path: r.path })),
      // 覆盖表只在 ?full=1(即 requireAdmin 通过)时给出
      overrides: wantFull ? c.getOverrides() : undefined,
      rootLabel: '首页',
      authRequired,
      // 公开布尔: 不含路径 / 文件名, 供所有内容访问者区分"损坏"与"健康为空".
      foldersBroken: !!wrNow.rootsBroken,
      // 以下三项只给本机管理员; 远程管理员与普通内容访问者不返回键.
      ...(localAdmin ? {
        configBroken: { folders: !!wrNow.rootsBroken, users: !!wrNow.usersBroken },
        dataDir: c.DATA_DIR,
        appDirWritable: c.APP_DIR_WRITABLE,
      } : {}),
      // 局域网地址(托盘菜单"复制局域网地址"的网页等价物).页面顶栏/设置页显示它,
      // 手机用户不用回电脑前看托盘才知道该输哪个地址.
      lanUrls: c.lanUrls(),
      port: c.PORT,
      // 账号名单只在 wantFull 时给(那是管理视角). 过滤后的清单只给个数 --
      // 托盘气泡需要"有没有账号"这一个数, 而"这台机器上还有哪些账号"不该泄给局域网浏览者.
      // (2026-10-21 之前是无条件 publicUsers(), 等于把账号名表发给任何能通过 Basic 的人.)
      users: wantFull ? c.publicUsers(true) : undefined,
      userCount: c.getUsers().length,
      // 我是谁: 页面靠它决定"能不能改配置 / 要不要显示登录卡片".
      // viaLocal=true 时 user 为 null(本机免密, 没有登录人这回事).
      me: {
        // 必须永远是确定的布尔值 -- 未通过管理鉴权时 adm 是 {ok:false,reason:'denied'},
        // 没有 viaLocal 字段, 直接透传会让前端读到 undefined, "是不是本机"的三态判断就废了.
        // 而"是不是本机"和"有没有管理权"是两件独立的事: 本机打开但没登录, 照样 viaLocal=true.
        viaLocal: adm.ok ? adm.viaLocal : Boolean(principal && principal.viaLocal),
        // 非管理员时用 Basic 认证出来的那个人(好让页面能说"你是 alice, 但没有管理权限")
        user: adm.ok ? adm.user : (user || null),
        role: adm.ok ? adm.role : null,
        admin: adm.ok,
      },
      admin: {
        remoteEnabled: c.getAdminCfg().remoteEnabled,
        remotePerms: c.getAdminCfg().remotePerms,
        /* 调用人自己那份清单(2026-11-17): 首屏 spPerm 需要它, 否则账号自己那份收权后首屏仍按全局判灰.
           只给登录管理员本人, 不泄他人; 本机 / 未登录 / 普通账号一律 null = 继承全局. */
        myPerms: (adm.ok && !adm.viaLocal && adm.user)
          ? c.lookupUserPerms(c.getAdminCfg().userPerms, adm.user) : null,
      },
      covers: cs.list,
      coverAuto: cs.auto,
      videoThumbSecond: c.getThumbCfg().videoSecond,
      videoThumbs: Boolean(c.ffmpegPath()),
      remux: Boolean(c.ffmpegPath()),
      // 转码器档位 + 这台机器上各编码器的现状(设置页"视频播放"那三选靠它显示文字).
      // 注意 hardware[].can 只是"这份 ffmpeg 带这个编码器",能不能真编要按文件预检.
      transcoder: c.getThumbCfg().transcoder || 'auto',
      encoders: c.ffmpegEncoderStatus(),
      // 图片缩略图引擎:页面据此显示"当前用 sharp 还是 PowerShell 兜底"
      imageThumbs: c.imageThumbsInfo(),
      // 浏览图源:页面据此决定卡片/列表那张图用缩略图还是原图(见 BROWSE_SOURCES)
      thumbs: c.thumbBrowseInfo(),
      // 透明图转 JPEG 时铺的底色:页面卡片的背景**要跟这个一致**,否则会看到一块补丁
      thumbBg: '#' + c.THUMB_BG,
      // 主题:新设备默认用哪一档(白色主题 / 黑色主题 / 自动).
      // 每个浏览器自己选的那一档不存在服务端(各自在 localStorage + cookie 里),
      // 所以这里只是把设置带给页面;"默认"本身已经注入在 <html data-theme-pref> 上了.
      theme: {
        default: c.getThemeCfg().default,
        modes: c.THEME_MODES,
        cookie: 'fb-theme',
        file: c.THEME_FILE,
      },
      listLimit: c.LIST_LIMIT,
      // 搜索能力:前端据此决定两个搜索键能不能点
      search: {
        enabled: true,
        indexed: searchScan.files,          // 只数文件(📄 的提示里写的就是"N 个文件")
        dirs: searchScan.dirs,
        ready: c.searchReady(),               // 三种模式下"能靠什么"不一样,见 searchReady()
        scanning: searchScan.running,
        stale: !c.searchIdxFresh(),
        max: c.searchCfgEffective().resultMax,
        // 'auto'(组合索引)| 'everything'(只用 Everything,不兜底) | 'index'(只用内置索引)
        engine: c.searchEngineMode(),
        // 本进程实际按哪个引擎在跑 + "有设置待重启才生效"(设置页据此提醒)
        engineApplied: searchEngineApplied,
        enginePendingRestart: !!searchEngineApplied && c.searchEngineMode() !== searchEngineApplied,
        // 下面这几个是"设置搜索索引"窗口要的:扫描上限,撞顶标记,索引文件本身,上次搜索走的哪条路
        indexFile: admOk ? c.SEARCH_IDX_FILE : '',
        scanLimit: c.searchCfgEffective().scanLimit,
        hitLimit: searchScan.hitLimit,
        limitUsed: searchScan.limitUsed,
        scanError: admOk ? (searchScan.error || '') : '',
        // 索引是不是已经在内存里(惰性载入):没载入不代表不可用,只代表"还没被搜到过"
        indexLoaded: searchIdxLoaded,
        // 扫描进度(文件数会卡在上限上不动,目录数才看得出还在推进)
        dirsDone: searchScan.dirsDone || 0,
        pendingDirs: searchScan.pendingDirs || 0,
        staleHours: c.searchCfgEffective().staleHours,
        rebuildHours: c.searchCfgEffective().rebuildHours,
        indexMaintained: c.searchEngineMode() !== 'everything',
        // 这份索引**是按哪些根建的**:和当前配置不一样时,窗口要主动说明"数字变小是正常的"
        indexRoots: searchScan.scanRoots || [],
        // 这份索引覆盖的范围还是不是现在配置的范围(按路径比;false = 建议重建).
        // 加/删文件夹后服务端会自己重建,这个字段给页面判断"要不要提示".
        indexCoversRoots: c.rootsCoveredByIndex(),
        indexScanMs: searchScan.scanMs || 0,
        lastQuery: admOk
          ? { engine: searchLast.engine, ms: searchLast.ms, at: searchLast.at, q: searchLast.q, err: searchLast.err || '', fellBack: !!searchLast.fellBack, fails: searchLast.fails || 0 }
          : null,
        ...c.indexStat(),
        everything: c.evStatus(),
      },
      // 队列现状(诊断用):缩略图和转封装是两套队列,这里能看出谁在忙,排了多少
      queues: c.taskRegistry.queueCounts(),
    });
  },
};

module.exports = { route };
