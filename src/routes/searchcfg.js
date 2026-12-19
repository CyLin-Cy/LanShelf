'use strict';

/* T-20261218-12 (Q-06): /api/searchcfg GET/HEAD (search configuration + runtime status).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   The POST branch of the same path stays inline before mainRouteTable dispatch and keeps
   its own guards; this module only declares GET/HEAD and does not opt in to
   onMethodMismatch, so POST never reaches it and other methods keep the original flow
   (405 from the global method guard).
   Behavior kept identical:
     - ?probe=1 runs evProbe() first, catches errors into { ok:false, reason:'探活失败:' + msg },
       then evApplyProbe(probeResult) and reports probed:true;
     - runtime values that are mutable module state (searchScan, searchIdxLoaded,
       searchEngineApplied, searchLast) are read through getSearchRuntime() at response
       build time so the route always sees the current values;
     - 200 JSON field order and defaults identical: cfg/defaults/effective/envLocked/envValues/
       file/probed/status{indexFile, ...indexStat(), rootCount, rootNames, indexed, dirs, ready,
       scanning, stale, hitLimit, limitUsed, scanError, indexLoaded, dirsDone, pendingDirs,
       indexRoots, indexScanMs, engine, indexMaintained, indexCoversRoots, engineApplied,
       enginePendingRestart, lastQuery, everything}. */

const route = {
  path: '/api/searchcfg',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'search config + runtime/index/Everything status; ?probe=1 runs a live Everything probe',
  async handler(ctx) {
    const c = ctx || {};
    const res = c.res;
    const u = c.u;
    // 带 ?probe=1(设置页的"刷新"和每次打开都带)就先把 Everything 探活一遍,
    // 让返回的 status.everything 是**此刻**的真实状态,而不是上次查询留下的快照.
    let probeDone = false;
    let probeResult = null;
    if (u.searchParams.get('probe') === '1') {
      probeDone = true;
      try { probeResult = await c.evProbe(); } catch (e) { probeResult = { ok: false, reason: '探活失败:' + (e && e.message || e) }; }
      c.evApplyProbe(probeResult);
    }
    const rt = c.getSearchRuntime();
    const searchScan = rt.searchScan || {};
    const searchIdxLoaded = rt.searchIdxLoaded;
    const searchEngineApplied = rt.searchEngineApplied;
    const searchLast = rt.searchLast || {};
    return c.sendJson(res, 200, {
      cfg: c.getSearchCfg(),
      defaults: c.SEARCH_CFG_DEFAULT,
      effective: c.searchCfgEffective(),
      envLocked: Object.keys(c.SEARCH_ENV),
      envValues: c.SEARCH_ENV,
      file: c.SEARCH_CFG_FILE,
      // 设置页"刷新"/打开时会带 ?probe=1:那就**真的去问一次** Everything 再回状态,
      // 否则这里只是读缓存 -- 中途关掉 Everything 也照样显示"数据库已连接"(这一版的修复点).
      probed: probeDone,
      status: {
        indexFile: c.SEARCH_IDX_FILE,
        ...c.indexStat(),
        // 索引**覆盖哪些文件夹**必须给出来:不然用户改了共享目录之后,只看到
        // "已索引"的数字变小了,会以为索引坏了(实际是统计口径变了).
        rootCount: c.getRoots().length,
        rootNames: c.getRoots().map((r) => r.name),
        indexed: searchScan.files,
        dirs: searchScan.dirs,
        ready: c.searchReady(),
        scanning: searchScan.running,
        stale: !c.searchIdxFresh(),
        hitLimit: searchScan.hitLimit,
        limitUsed: searchScan.limitUsed,
        // 扫描出错(比如写入 search.idx 失败)以前只在日志里,窗口永远看不到
        scanError: searchScan.error || '',
        indexLoaded: searchIdxLoaded,
        // 扫描进度(文件数会卡在上限上不动,目录数才看得出还在推进)+ 索引身份
        dirsDone: searchScan.dirsDone || 0,
        pendingDirs: searchScan.pendingDirs || 0,
        indexRoots: searchScan.scanRoots || [],
        indexScanMs: searchScan.scanMs || 0,
        engine: c.searchEngineMode(),
        // 索引在这个模式下**参不参与搜索**:窗口据此把"已索引/偏旧"那几行改成"不维护"
        indexMaintained: c.searchEngineMode() !== 'everything',
        // 索引覆盖的范围还是不是现在配置的范围(false = 待重建,窗口那一行 ⚠ 用它判断)
        indexCoversRoots: c.rootsCoveredByIndex(),
        engineApplied: searchEngineApplied,
        enginePendingRestart: !!searchEngineApplied && c.searchEngineMode() !== searchEngineApplied,
        lastQuery: { engine: searchLast.engine, ms: searchLast.ms, at: searchLast.at, q: searchLast.q, err: searchLast.err || '', fellBack: !!searchLast.fellBack, fails: searchLast.fails || 0 },
        everything: c.evStatus(),
      },
    });
  },
};

module.exports = { route };
