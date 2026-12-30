'use strict';

/* T-20261218-12 (Q-06): /api/config (settings page bootstrap / capability + status snapshot).
   Migrated from the inline branch in server.js handle() (after content auth, read-only).
   Only GET/HEAD reach this handler; other methods keep the original flow (global method
   guard 405) by not opting in to onMethodMismatch.
   Behavior kept identical:
     - wantFull = ?full=1; adm = requireAdmin(req); wantFull && !adm.ok -> 403
       需要管理员: 本机页面,托盘令牌,或已登录的远程管理员;
     - cs = getCovers(); folderList = getRoots(); visibleRoots = wantFull ? folderList : rootsFor(user);
     - warnings (computed before the response object, after getRoots): DATA_DIR_RELOCATED ->
       relocated warning; rootsBroken -> folders.json warning; usersBroken -> users.json warning;
       !sharpMod && !SHARP_DISABLE -> sharp missing warning; else !sharpMod && SHARP_DISABLE ->
       SHARP_DISABLE warning;
     - 200 object field order/values identical. Mutable module flags (rootsBroken, usersBroken,
       sharpMod) are read through getConfigRuntime() at the same points as the original live
       variables: a snapshot after getRoots for warnings, then fresh reads for authRequired
       (before getUsers, preserving || short-circuit/update order) and configBroken (after).
       Search runtime state comes from getSearchRuntime() (searchScan/searchIdxLoaded/
       searchEngineApplied/searchLast) captured just before building the response.
     - per-request principal/user come from the dispatch context.
     - returns everything: version/folders/overrides/rootLabel/authRequired/configBroken/dataDir/
       appDirWritable/lanUrls/port/warnings/users/userCount/me/admin/covers/videoThumbSecond/
       videoThumbs/remux/transcoder/encoders/imageThumbs/thumbs/thumbBg/theme/listLimit/search/
       queues. */

const route = {
  path: '/api/config',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'settings bootstrap snapshot: roots filtering by full, warnings, me/admin, covers, thumb/themes/search capabilities, queues',
  handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const user = c.user;
    const DATA_DIR = c.DATA_DIR;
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
    // 需要在页面上提示的问题(顶部的黄条):可写性 / 配置损坏
    const warnings = [];
    const wr = c.getConfigRuntime();
    if (c.DATA_DIR_RELOCATED) {
      warnings.push(`程序目录不可写, 配置已改放在 ${DATA_DIR}. `
        + '如需固定位置, 请设置环境变量 LANSHELF_DATA');
    }
    if (wr.rootsBroken) warnings.push('folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中保存一次以修复');
    if (wr.usersBroken) warnings.push('users.json 损坏, 已拒绝所有访问. 请在设置页的"用户与账号"中重新保存');
    // 没装 sharp:功能不受影响,但缩略图慢得多(实测约 15 倍),体积大一倍.
    // 这种情况以前只在日志里有一行,用户永远不知道 -- 页面上必须说一句,并给出怎么修.
    if (!wr.sharpMod && !process.env.SHARP_DISABLE) {
      warnings.push('未安装 sharp, 图片缩略图正由 Windows 自带引擎生成(速度约慢 15 倍, 文件体积约大一倍). '
        + '如需提升性能, 可安装 sharp: 执行 npm i -g sharp(全局安装, 安装到 Program Files 无需管理员权限), '
        + '或放入项目的 node_modules. 也可通过 SHARP_PATH 指定 sharp 路径, 程序会自动查找');
    } else if (!wr.sharpMod && process.env.SHARP_DISABLE) {
      warnings.push('SHARP_DISABLE 已设置, 图片缩略图强制使用 Windows 自带引擎');
    }
    const srt = c.getSearchRuntime();
    const searchScan = srt.searchScan || {};
    const searchIdxLoaded = srt.searchIdxLoaded;
    const searchEngineApplied = srt.searchEngineApplied;
    const searchLast = srt.searchLast || {};
    const principal = c.principal;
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
      authRequired: (c.getConfigRuntime().usersBroken || c.getUsers().length > 0),
      // 哪些配置文件是坏的(老字段,前端仍兼容)
      configBroken: { folders: c.getConfigRuntime().rootsBroken, users: c.getConfigRuntime().usersBroken },
      // 数据目录 / 可写性:装到 Program Files 这类只读位置时,托盘和页面都要提醒
      dataDir: c.DATA_DIR,
      appDirWritable: c.APP_DIR_WRITABLE,
      // 局域网地址(托盘菜单"复制局域网地址"的网页等价物).页面顶栏/设置页显示它,
      // 手机用户不用回电脑前看托盘才知道该输哪个地址.
      lanUrls: c.lanUrls(),
      port: c.PORT,
      warnings,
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
