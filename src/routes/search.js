'use strict';

/* T-20261218-12 (Q-06): /api/search (file/folder search via Everything or built-in index).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - q, scope=all|dir, relDir=dir; scope==='dir' && relDir && !canAccess(relDir,user) ->
       logDenied(user, relDir) + 404 这个文件夹不在列表里,或路径越界;
     - what = what==='dir' ? 'dir' : 'file'; kind only for images/videos when what!=='dir', else null;
       limit = min(2000, max(1, Number(limit) || searchCfgEffective().resultMax));
     - empty q.trim() -> 200 {q:'', what, entries:[], total:0, truncated:false, engine:'none',
       indexed: searchScan.files, indexReady: searchScan.done && !searchScan.running, elapsedMs:0};
     - mode = searchEngineMode(); evWanted = mode!=='index' && scope!=='dir';
       evConfigured = injected evConfigured() (fs.existsSync(EV_DLL) && fs.existsSync(EV_HELPER));
       if evWanted && !evReady -> evErr = evInfo&&evInfo.error ? String(evInfo.error) :
        'Everything 助手还没就绪';
       else if evWanted && Date.now() < evDownUntil -> cooling message with remaining seconds;
       else if evWanted -> await searchViaEverything(q,kind,limit,what,user); got -> entries/engine
        'everything'/evMs=got.ms/evTruncated = got.scanned >= limit; else evErr='Everything 查询失败或超时';
       else if mode==='everything' -> evErr='Everything 不支持只搜某一个目录(它按配置的根整体搜)';
       if mode!=='everything' && !evConfigured -> evErr='';
     - if engine!=='everything': mode==='everything' -> engine='none'; else engine='index',
       fellBack = evWanted && evConfigured, hits = searchIndexed(q, scope==='dir'?relDir:'', kind, limit, what, user),
       hitCount = hits.length; for each hit (bounded concurrency, order kept):
       e = await searchEntryFromIndex(h.rel, what, user);
       if e push else { dropped++; current searchIdx.delete(h.rel); };
     - evFailStreak = (!evWanted || engine==='everything') ? 0 : live evFailStreak + 1;
       searchLast = {engine, ms: evMs, at: Date.now(), q: q.slice(0,60), err: evErr, fellBack, fails: next};
     - 200 object fields identical (q, what, entries, total, truncated, engine, mode, engineMs, evErr,
       fellBack, noFallback, indexed, dirs, ready, indexReady, scanning, indexAgeMs, stale, hitLimit,
       dropped, elapsedMs).
     - Mutable module state (searchScan, searchIdx, evReady, evInfo, evDownUntil, evFailStreak) is
       read through injected getSearchLive() at the same points; evFailStreak/searchLast commit
       through setEvFailStreak()/setSearchLast(). */

/* 索引命中的 realpath + stat 可能是慢盘/网络盘上的远程往返. 并发有界且按原命中顺序
   收集结果: 条目顺序, dropped 计数与失效条目删除顺序与逐条 await 时一致. */
const SEARCH_ENTRY_CONCURRENCY = 16;
async function mapHitsOrdered(hits, fn) {
  const out = new Array(hits.length);
  let next = 0;
  const workers = new Array(Math.min(SEARCH_ENTRY_CONCURRENCY, hits.length || 1)).fill(0).map(async () => {
    while (true) {
      const idx = next++;
      if (idx >= hits.length) return;
      out[idx] = await fn(hits[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

const route = {
  path: '/api/search',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'search via Everything/auto/index; scope permission check, empty query shortcut, live search state getters/setters, response fields kept',
  async handler(ctx) {
    const c = ctx || {};
    const res = c.res;
    const u = c.u;
    const user = c.user;
    const q = u.searchParams.get('q') || '';
    const scope = u.searchParams.get('scope') || 'all';      // all | dir | list(前端自己做)
    const relDir = u.searchParams.get('dir') || '';
    // 搜索范围是**请求路径**(用户能自己填),所以它本身也要过一遍权限:
    // 看得见的目录才允许当范围,否则一律 404 -- 不能只靠结果层的 canAccess 兜,
    // 那样用户能拿一个私有 rel 当范围,再从"有没有结果"反推里面有没有东西
    if (scope === 'dir' && relDir && !c.canAccess(relDir, user)) {
      c.logDenied(user, relDir);
      return c.sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    }
    // what=dir 只搜文件夹,否则只搜文件(搜索框里 📁 / 📄 两个键就是这两个)
    const what = u.searchParams.get('what') === 'dir' ? 'dir' : 'file';
    const kind = (what !== 'dir' && (u.searchParams.get('kind') === 'image' || u.searchParams.get('kind') === 'video'))
      ? u.searchParams.get('kind') : null;
    const limit = Math.min(2000, Math.max(1, Number(u.searchParams.get('limit')) || c.searchCfgEffective().resultMax));
    const t0 = Date.now();
    if (!q.trim()) {
      const live0 = c.getSearchLive();
      const scan0 = live0.searchScan || {};
      return c.sendJson(res, 200, {
        q: '', what, entries: [], total: 0, truncated: false, engine: 'none',
        indexed: scan0.files, indexReady: scan0.done && !scan0.running,
        elapsedMs: 0,
      });
    }
    // 引擎选择(三种模式,窗口里就是那三个单选):
    //   auto(组合索引)      -- 先问 Everything,失败/超时/没就绪就静默退回内置索引(最稳)
    //   everything(只用 E.)  -- 只信 Everything;没问到就**明确报搜不了**,不偷偷退回内置索引
    //   index(只用内置索引)  -- 从不碰 Everything,连助手进程都不起
    // 另外 Everything 只认"所有文件夹"范围(它按配置的根整体搜,不认单层目录),所以 scope=dir 时
    // 组合索引走内置索引;"只用 Everything"则直接说清搜不了.
    const mode = c.searchEngineMode();
    let entries = [];
    let engine = 'none';
    let evMs = 0;
    let evTruncated = false;
    let evErr = '';
    let fellBack = false;
    const evWanted = mode !== 'index' && scope !== 'dir';
    // "本来打算用 Everything 却没问成"才值得说.压根没放 dll = 用户就没打算用它(组合索引下
    // 这时跟"只用内置索引"完全一样),每次搜索都弹一句黄字提醒纯属噪音.
    const evConfigured = c.evConfigured();
    const live = c.getSearchLive();
    if (evWanted && !live.evReady) {
      evErr = (live.evInfo && live.evInfo.error) ? String(live.evInfo.error) : 'Everything 助手还没就绪';
    } else if (evWanted && Date.now() < live.evDownUntil) {
      evErr = `Everything 暂时不可用(冷却中,还剩 ${Math.max(1, Math.ceil((live.evDownUntil - Date.now()) / 1000))} 秒)`;
    } else if (evWanted) {
      const got = await c.searchViaEverything(q, kind, limit, what, user);
      if (got) {
        entries = got.entries;
        engine = 'everything';
        evMs = got.ms;
        evTruncated = got.scanned >= limit;
      } else {
        evErr = 'Everything 查询失败或超时';
      }
    } else if (mode === 'everything') {
      evErr = 'Everything 不支持只搜某一个目录(它按配置的根整体搜)';
    }
    // "只用 Everything"必须解释(用户明确要求只信它);组合索引只在真的配了 Everything 时才解释
    if (mode !== 'everything' && !evConfigured) evErr = '';
    let dropped = 0;
    let hitCount = entries.length;
    if (engine !== 'everything') {
      if (mode === 'everything') {
        // 没有兜底:就这么空着回去,并在响应里带上原因,让页面说清"为什么搜不到"
        engine = 'none';
      } else {
        engine = 'index';
        fellBack = evWanted && evConfigured;    // 组合索引:本来是问 Everything 的,这回落到了索引
        /* T-20261230-21 (D-09): 快照必须在命中查询前捕获 -- 命中的来源就是发起查询时的这张表;
           若在 searchIndexed 返回后才取, 期间索引被替换 (重建/载入) 时失败命中会从新索引里误删. */
        const idxSnapshot = c.getSearchLive().searchIdx;
        const hits = await c.searchIndexed(q, scope === 'dir' ? relDir : '', kind, limit, what, user);
        hitCount = hits.length;
        const resolved = await mapHitsOrdered(hits, (h) => c.searchEntryFromIndex(h.rel, what, user));
        for (let i = 0; i < hits.length; i++) {
          const e = resolved[i];
          if (e) entries.push(e);
          else {
            dropped++;
            // 转换期间索引可能已被重建/替换: 只清本次命中来源的那张表, 不误删新索引里的有效条目.
            if (c.getSearchLive().searchIdx === idxSnapshot) idxSnapshot.delete(hits[i].rel);
          }
        }
      }
    }
    // 记一下这次走的哪条路.静默回退到自建索引 / 只用 Everything 却搜不到,这两件事用户否则
    // 永远看不见 -- 设置页"搜索与索引"底部会显示"上次搜索:..."
    const prevFail = c.getSearchLive().evFailStreak;
    const nextFail = (!evWanted || engine === 'everything') ? 0 : prevFail + 1;
    c.setEvFailStreak(nextFail);
    c.setSearchLast({ engine, ms: evMs, at: Date.now(), q: q.slice(0, 60), err: evErr, fellBack, fails: nextFail });
    const liveOut = c.getSearchLive();
    const scan = liveOut.searchScan || {};
    return c.sendJson(res, 200, {
      q,
      what,
      entries,
      total: entries.length,
      truncated: engine === 'everything' ? evTruncated : (engine === 'index' && hitCount >= limit),
      engine,
      mode,
      engineMs: evMs,
      // 这次为什么没问到 Everything / 组合索引是不是退回了内置索引:页面据此给出人话解释
      evErr,
      fellBack,
      noFallback: mode === 'everything',
      indexed: scan.files,
      dirs: scan.dirs,
      ready: c.searchReady(),
      indexReady: scan.done && !scan.running,
      scanning: scan.running,
      indexAgeMs: scan.savedAt ? (Date.now() - scan.savedAt) : 0,
      stale: !c.searchIdxFresh(),
      hitLimit: scan.hitLimit,
      dropped,
      elapsedMs: Date.now() - t0,
    });
  },
};

module.exports = { route };
