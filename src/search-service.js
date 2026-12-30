'use strict';

/* Q-06 C3 (T-20261218-12): search index domain service extracted from server.js.
   Owns the built-in search index state (idx Map, loaded flag, tried flag, generation epoch, single-flight
   load promise, scan progress object, timer, dirty flag, scan generation) and the lifecycle
   functions around it: metadata sidecar, meta reader, load/ensure/save, drop files, incremental
   note, background scan/abort, freshness/root-coverage checks, rebuild scheduling, indexed search,
   reindex and delete. All IO/ffmpeg-free helpers and shared commands are injected through
   createSearchService(deps); server.js keeps assembly/lifecycle (timers, startup wiring, routes)
   and thin wrappers with the original function names. State is read by the assembly layer via
   getSearchSvc().state (a stable object: fields idx/loaded/epoch/loadPromise/loadEpoch/scan/
   scanTimer/scanDirty/scanGen). The pure text/search/atomic-save helpers stay in src/search-index.js. */

function createSearchService(deps) {
  const d = deps || {};
  const {
    fs, fsp, path, log, loadIndexFile, saveIndexFile, searchIndexMap, writeFileAtomic,
    SEARCH_IDX_FILE, SEARCH_IDX_META, SEARCH_IDX_PREFIX, SEARCH_IDX_YIELD_MS,
    getRoots, toRel, rootFor, searchCfgEffective, getSearchCfg, searchEngineMode, memoryGuard, rootCmpKey, canAccess, kindOf,
    setIntervalImpl, clearIntervalImpl,
  } = d;
  const setInt = setIntervalImpl || setInterval;
  const clearInt = clearIntervalImpl || clearInterval;

  /* 状态对象命名为 S: 模块内多个函数有局部变量 st (文件 stat 等), 避免遮蔽. */
  const S = {
    idx: new Map(), loaded: false, tried: false, triedEpoch: -1, epoch: 0, loadPromise: null, loadEpoch: -1,
    scan: {
      running: false, done: false, files: 0, dirs: 0,
      startedAt: 0, finishedAt: 0, savedAt: 0, error: '',
      hitLimit: false, limitUsed: 0,
      dirsDone: 0, pendingDirs: 0,
      scanRoots: [], scanMs: 0,
      scanRootPaths: [],
    },
    scanTimer: null, scanDirty: false, scanGen: 0,
  };
  let rebuildTimer = null;
function idxKey(rel) {
  return String(rel == null ? '' : rel).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
}

function readIdxSidecar(st) {
  try {
    const j = JSON.parse(fs.readFileSync(SEARCH_IDX_META, 'utf8'));
    if (Number(j.bytes) !== st.size || Math.round(Number(j.mtime)) !== Math.round(st.mtimeMs)) return null;
    return {
      files: Number(j.files) || 0,
      dirs: Number(j.dirs) || 0,
      limit: Number(j.limit) || 0,
      hit: !!j.hit,
      // 根清单和扫描用时是后加的字段:老的小文件里没有 → 空数组/0,窗口那边就当"不知道"
      roots: Array.isArray(j.roots) ? j.roots.map((x) => String(x)) : [],
      // 根路径同样是后加字段:老 sidecar 缺它时回退空数组,由 rootsCoveredByIndex 退回按显示名比较
      rootPaths: Array.isArray(j.rootPaths) ? j.rootPaths.map((x) => String(x)) : [],
      scanMs: Number(j.scanMs) || 0,
    };
  } catch { return null; }
}

function writeIdxSidecar(files, dirs, limit, hit, roots, rootPaths) {
  try {
    const st = fs.statSync(SEARCH_IDX_FILE);
    writeFileAtomic(SEARCH_IDX_META, JSON.stringify({
      bytes: st.size, mtime: Math.round(st.mtimeMs),
      // 不传参数就用 S.scan 当前的值(扫描完成时这么用)
      files: files === undefined ? S.scan.files : files,
      dirs: dirs === undefined ? S.scan.dirs : dirs,
      limit: limit === undefined ? (S.scan.limitUsed || 0) : limit,
      hit: hit === undefined ? !!S.scan.hitLimit : hit,
      // 根清单:只有"刚扫完"才知道;从盘上读回来的那份**不能**拿当前配置冒充
      // (索引可能是按别的根建的,冒充了就等于给了个假身份),所以那时候传 null.
      roots: roots === undefined ? (S.scan.scanRoots || []) : (roots || []),
      // 根**路径**(和 roots 的显示名一一对应):用来判断"这份索引覆盖的范围还是不是现在的配置".
      // 名字会重名(两个文件夹都叫 Picture),路径不会 -- 所以比对一律用这份.
      rootPaths: rootPaths === undefined ? (S.scan.scanRootPaths || []) : (rootPaths || []),
      scanMs: S.scan.scanMs || 0,
    }) + '\n');
  } catch (_) { /* 只是给启动时省一次读盘,失败不影响任何功能 */ }
}

function readIdxMeta() {
  let fd = null;
  try {
    const st = fs.statSync(SEARCH_IDX_FILE);
    fd = fs.openSync(SEARCH_IDX_FILE, 'r');
    const buf = Buffer.alloc(64);
    const n = fs.readSync(fd, buf, 0, 64, 0);
    if (!buf.slice(0, n).toString('utf8').startsWith(SEARCH_IDX_PREFIX)) return null;
    const side = readIdxSidecar(st);
    return {
      files: side ? side.files : null,
      dirs: side ? side.dirs : 0,
      limit: side ? side.limit : 0,
      hit: side ? side.hit : false,
      roots: side ? side.roots : [],
      rootPaths: side ? (side.rootPaths || []) : [],
      scanMs: side ? side.scanMs : 0,
      savedAt: Math.round(st.mtimeMs),
    };
  } catch { return null;
  } finally { if (fd !== null) { try { fs.closeSync(fd); } catch (_) {} } }
}

function applyIdxMeta(meta) {
  S.scan.files = meta.files;
  S.scan.dirs = meta.dirs;
  S.scan.savedAt = meta.savedAt;
  S.scan.done = true;
  S.scan.hitLimit = meta.hit;
  S.scan.limitUsed = meta.limit;
  S.scan.scanRoots = meta.roots || [];
  S.scan.scanRootPaths = meta.rootPaths || [];
  S.scan.scanMs = meta.scanMs || 0;
  S.scan.dirsDone = 0;
  S.scan.pendingDirs = 0;
}

async function loadSearchIdx() {
  const epoch = S.epoch;
  /* Q-10 P4 D2: 只复用同世代的在途载入. 引擎切走再切回 / 删除重建后 epoch 已变,
     新调用者必须发起自己的载入, 不能拿旧世代必败的 Promise 当"没有索引". */
  if (S.loadPromise && S.loadEpoch === epoch) return S.loadPromise;
  const run = (async () => {
    const res = await loadIndexFile(SEARCH_IDX_FILE, {
      prefix: SEARCH_IDX_PREFIX,
      yieldMs: SEARCH_IDX_YIELD_MS,
      shouldAbort: () => S.epoch !== epoch,
    });
    if (epoch !== S.epoch) return false;
    if (!res.ok || !res.map || !res.map.size) return false;
    S.idx = res.map;
    S.loaded = true;
    S.tried = false;
    S.triedEpoch = -1;
    try { S.scan.savedAt = fs.statSync(SEARCH_IDX_FILE).mtimeMs; } catch { S.scan.savedAt = 0; }
    S.scan.done = true;
    S.scan.files = res.files;
    S.scan.dirs = res.dirs;
    // 补写旁边那个小文件:旧版本建的索引旁边没有它,不补的话下次启动又得整个读一遍
    // (偏旧判断靠文件 mtime,不受影响).上限/撞顶标记读盘看不出来,记成"不限/未知",
    // 不能拿当前设置里那个数字冒充"这份索引当时是按它扫的".
    // **已经有一个有效的小文件时不要动它**:里面还记着"按哪些根扫的",覆盖掉反而丢信息.
    try {
      if (!readIdxSidecar(fs.statSync(SEARCH_IDX_FILE))) writeIdxSidecar(res.files, res.dirs, 0, false, null, null);
    } catch (_) { writeIdxSidecar(res.files, res.dirs, 0, false, null, null); }
    log(`搜索索引:已载入 ${res.files} 个文件 + ${res.dirs} 个文件夹(${(res.bytes / 1048576).toFixed(1)} MB)`);
    return true;
  })();
  S.loadPromise = run;
  S.loadEpoch = epoch;
  try { return await run; } finally {
    if (S.loadPromise === run) { S.loadPromise = null; S.loadEpoch = -1; }
  }
}

function dropSearchIdxFiles() {
  let freed = 0, had = 0;
  try { freed = fs.statSync(SEARCH_IDX_FILE).size; had = 1; } catch { /* 还没有 */ }
  if (had) { try { fs.rmSync(SEARCH_IDX_FILE, { force: true }); } catch (e) { log('删 search.idx 失败:', e.message); } }
  // 旁边那个小文件一起删:它记的是刚删掉那份索引的条目数
  try { fs.rmSync(SEARCH_IDX_META, { force: true }); } catch (_) {}
  return { had, freed };
}

async function saveSearchIdx(shouldAbort) {
  // 0 条 = 这份索引是空的(根没配,或根下什么都没有):**别写一个只有头行的空壳文件**.
  // 写下去的后果:状态显示成"已索引 0 个文件,占用 X KB",文件还在,还占着一份磁盘,
  // 下次启动又会把它读进来 -- 不如把文件和旁边那个小文件一起清掉,状态就是"没有索引".
  if (!S.idx.size) {
    const r = dropSearchIdxFiles();
    S.scan.savedAt = 0;
    if (r.had) log(`搜索索引:这次扫出来是 0 条,盘上那份旧的已删掉(腾出 ${(r.freed / 1048576).toFixed(1)} MB),不留空壳`);
    return { ok: true, removedEmpty: true };
  }
  /* T-20261230-21 (D-19): 写盘异步让出事件循环期间 idxNoteDir 等可能修改活的 S.idx 与计数;
     先取 Map 快照并记下此刻的 files/dirs, 写盘与 sidecar 均以快照为准, 避免遍历活 Map 与落盘不一致. */
  const map = new Map(S.idx);
  const filesAtSave = S.scan.files;
  const dirsAtSave = S.scan.dirs;
  const res = await saveIndexFile(SEARCH_IDX_FILE, map, {
    prefix: SEARCH_IDX_PREFIX,
    tmpFile: SEARCH_IDX_FILE + '.tmp',
    yieldMs: SEARCH_IDX_YIELD_MS,
    shouldAbort: typeof shouldAbort === 'function' ? shouldAbort : () => false,
  });
  if (!res.ok) return res;
  try { S.scan.savedAt = fs.statSync(SEARCH_IDX_FILE).mtimeMs; } catch { S.scan.savedAt = 0; }
  writeIdxSidecar(filesAtSave, dirsAtSave);
  return res;
}

async function ensureSearchIdxLoaded() {
  if (S.loaded) return S.idx;
  /* tried 只在同一世代内挡住重复读盘. server.js 切引擎时会直接 epoch++ 并清 loaded,
     世代变了就允许再试一次, 不能让一次旧世代的载入失败卡住后续搜索/重建. */
  if (S.tried && S.triedEpoch === S.epoch) return S.idx;
  const t0 = Date.now();
  const epoch = S.epoch;
  let ok = false;
  try { ok = await loadSearchIdx(); } catch { ok = false; }
  if (epoch !== S.epoch) return S.idx;   // 在途状态被重置/接管: 不冒充成功
  S.tried = true;
  S.triedEpoch = epoch;
  if (ok) {
    S.loaded = true;
    S.tried = false;
    S.triedEpoch = -1;
  }
  log(ok
    ? `搜索索引:按需载入 ${S.scan.files} 个文件 + ${S.scan.dirs} 个文件夹(用时 ${Date.now() - t0} ms)`
    : `搜索索引:没有可用的 search.idx,按需载入跳过(用时 ${Date.now() - t0} ms)`);
  return S.idx;
}

async function idxNoteDir(dirAbs, entries) {
  // "只用 Everything"模式下索引不参与搜索,不必花 IO 去养它.
  if (searchEngineMode() === 'everything') return;
  // 索引还没载入内存时**故意什么都不做**:这时候 S.idx 是空的,往里塞几条会攒出一份
  // "只有用户浏览过的目录"的残索引,而兜底搜索会把它当全量用 -- 静默地只搜到一部分,
  // 比搜得慢糟得多.宁可这次不更新(盘上那份仍然是完整快照).
  if (!S.loaded) return;
  try {
    const owner = rootFor(dirAbs);
    if (!owner) return;
    const base = idxKey(toRel(dirAbs));
    const map = S.idx;
    const scan = S.scan;
    const basePrefix = base ? base + '/' : '';
    const list = Array.isArray(entries) ? entries : [];
    const bump = (field, delta) => {
      const cur = Number(scan[field]);
      if (Number.isFinite(cur)) scan[field] = Math.max(0, cur + delta);
    };
    const dropKey = (k) => {
      const v = map.get(k);
      if (!v) return;
      map.delete(k);
      if (v[0] < 0) bump('dirs', -1); else bump('files', -1);
    };
    const pruneSubtree = (dirKey) => {
      const prefix = dirKey + '/';
      const keys = [];
      for (const k of map.keys()) if (k.startsWith(prefix)) keys.push(k);
      for (const k of keys) dropKey(k);
    };
    const seen = new Set();
    const want = [];
    for (const e of list) {
      if (!e || !e.name) continue;
      const key = idxKey(basePrefix + e.name);
      if (!key) continue;
      seen.add(key);
      want.push({ key, dir: !!e.dir, size: Number(e.size) || 0, mtime: Number(e.mtime) || 0 });
    }
    let sliceStart = Date.now();
    for (let i = 0; i < want.length; i++) {
      const it = want[i];
      const cur = map.get(it.key);
      // 文件夹也要进索引(大小记 -1 当标记):搜索框上的文件夹图标就是靠这些条目工作的
      if (cur) {
        const wasDir = cur[0] < 0;
        if (wasDir && !it.dir) {
          pruneSubtree(it.key);
          bump('dirs', -1);
          map.set(it.key, [it.size, it.mtime]);
          bump('files', 1);
        } else if (!wasDir && it.dir) {
          bump('files', -1);
          map.set(it.key, [-1, it.mtime]);
          bump('dirs', 1);
        } else {
          map.set(it.key, it.dir ? [-1, it.mtime] : [it.size, it.mtime]);
        }
      } else {
        map.set(it.key, it.dir ? [-1, it.mtime] : [it.size, it.mtime]);
        if (it.dir) bump('dirs', 1); else bump('files', 1);
      }
      if ((i & 255) === 255 && (Date.now() - sliceStart) >= SEARCH_IDX_YIELD_MS) {
        await new Promise((r) => setImmediate(r));
        /* D-19: 让出期间索引或扫描状态可能已被替换; 旧表不再是在线索引时就停止修改, 防计数漂移. */
        if (S.idx !== map || S.scan !== scan) return;
        sliceStart = Date.now();
      }
    }
    /* 本目录直接子项中, 旧索引有但本次列表没有的: 磁盘上确实不存在才删除.
       列表可能因权限或隐藏被过滤, 不能因为"这次没列出来"就误删仍在盘上的条目. */
    const direct = [];
    for (const k of map.keys()) {
      if (!k.startsWith(basePrefix)) continue;
      const rest = k.slice(basePrefix.length);
      if (!rest || rest.indexOf('/') >= 0) continue;
      if (!seen.has(k)) direct.push(k);
    }
    if (direct.length) {
      let names = null;
      try {
        const raw = await fsp.readdir(dirAbs);
        if (S.idx !== map || S.scan !== scan) return;
        names = new Set(raw.map((n) => String(n).toLowerCase()));
      } catch (_) { names = null; }
      for (const k of direct) {
        const name = k.slice(basePrefix.length);
        let exists;
        if (names) exists = names.has(name);
        else {
          try { await fsp.stat(path.join(dirAbs, name)); exists = true; } catch (_) { exists = false; }
          if (S.idx !== map || S.scan !== scan) return;
        }
        if (exists) continue;
        const cur = map.get(k);
        if (!cur) continue;
        if (cur[0] < 0) pruneSubtree(k);
        dropKey(k);
      }
    }
  } catch (_) { /* 索引更新失败不影响列目录 */ }
}

function startSearchScan() {
  if (S.scan.running) return;
  const myGen = ++S.scanGen;   // 本链的号:别人再起一条链/中止时,这个号就作废了
  // 一次扫描用一个**固定**上限:扫到一半改设置,不该让"已达上限"那句话和实际用的值对不上.
  // 0 = 不限,换成 Infinity 让下面那个比较照常工作.
  const cfgLimit = searchCfgEffective().scanLimit;
  const scanLimit = cfgLimit > 0 ? cfgLimit : Infinity;
  /* D-06: 保留扫描前的状态与根覆盖元数据. 全部配置根失败时要原样恢复, 不能把旧索引/旧状态冲掉. */
  const prevScan = { ...S.scan };
  const prevRootNames = Array.isArray(prevScan.scanRoots) ? prevScan.scanRoots.slice() : [];
  const prevRootPaths = Array.isArray(prevScan.scanRootPaths) ? prevScan.scanRootPaths.slice() : [];
  const roots = (getRoots() || []).filter((r) => r && r.path);
  S.scan = {
    running: true, done: false, files: 0, dirs: 0,
    startedAt: Date.now(), finishedAt: 0, savedAt: prevScan.savedAt, error: '',
    hitLimit: false, limitUsed: cfgLimit,
    // 从哪个根开始扫的也记下来:扫完写进旁边的小文件,窗口据此说明"这份索引是按哪些根建的"
    dirsDone: 0, pendingDirs: 0,
    scanRoots: roots.map((r) => r.name), scanMs: 0,
    // 根**路径**(比对用;显示名可能重名,路径不会)
    scanRootPaths: roots.map((r) => r.path),
  };
  const next = new Map();
  /* D-06: 每个配置根独立记成败; keys 记该根遍历产出的索引 key, 用于根失败时撤回半截结果. */
  const rootState = roots.map(() => ({ failed: false, error: '', keys: new Set() }));
  const ownerCount = new Map();
  const stack = roots.map((r, i) => ({ dir: r.path, rootIdx: i }));
  /* D-20 (T-20261230-23): 跳过规则与列表 (server.js listSingle/listRecursive) 保持一致:
     点开头条目与 Windows 垃圾文件永远跳过, 系统目录按名字跳过 (名单镜像 server.js SYS_DIR_NAMES);
     `$` 开头的普通文件/目录不再无条件跳过. */
  const SKIP_FILE_NAMES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
  const SYS_DIR_NAMES = new Set([
    '$recycle.bin', 'system volume information', 'recovery', 'boot', 'documents and settings',
    '$winreagent', '$windows.~bt', '$windows.~ws', '$sysreset', 'config.msi',
  ]);
  /* D-20: 跟随 junction/符号链接目录时的环检测 (realpath 集合) 与根边界校验.
     普通目录仍走 it.isDirectory() 快路径, 不调用 realpath; 只有链接才 stat + realpath. */
  const canonReal = (p) => (process.platform === 'win32' ? String(p).toLowerCase() : String(p));
  const normBound = (p) => {
    const s = String(p).replace(/[\\/]+/g, '/').replace(/\/+$/g, '');
    return process.platform === 'win32' ? s.toLowerCase() : s;
  };
  const underAny = (p, rootIdx) => {
    const q = normBound(p);
    const cands = [roots[rootIdx] && roots[rootIdx].path, realRootPaths && realRootPaths[rootIdx]].filter(Boolean);
    return cands.some((c) => {
      const n = normBound(c);
      return q === n || q.startsWith(n + '/');
    });
  };
  const realRootPaths = [];
  const visitedReal = new Set();
  let realRootsReady = false;
  const ensureRealRoots = async () => {
    if (realRootsReady) return;
    realRootsReady = true;
    for (const r of roots) {
      let rp = r.path;
      try { rp = await fsp.realpath(r.path); } catch (_) { /* 根不可达时按字面路径 */ }
      realRootPaths.push(rp);
      visitedReal.add(canonReal(rp));
    }
  };
  let dirsDone = 0;
  let nFiles = 0, nDirs = 0;
  let lastLog = Date.now();
  /* D-05: 按最终索引 key 去重计数. 同 key 后见条目覆盖旧值; 文件/目录类型改变时在计数间迁移. */
  const putEntry = (key, val, rootIdx) => {
    const isDir = val[0] < 0;
    const old = next.get(key);
    if (old === undefined) {
      if (isDir) nDirs++; else nFiles++;
    } else {
      const wasDir = old[0] < 0;
      if (wasDir !== isDir) {
        if (wasDir) { nDirs--; nFiles++; } else { nFiles--; nDirs++; }
      }
    }
    next.set(key, val);
    if (rootIdx !== undefined) {
      const ks = rootState[rootIdx] && rootState[rootIdx].keys;
      if (ks && !ks.has(key)) {
        ks.add(key);
        ownerCount.set(key, (ownerCount.get(key) || 0) + 1);
      }
    }
  };
  /* D-06: 根内任一 readdir 失败都按整根失败处理, 避免把半截结果当成完整索引. */
  const failRoot = (rootIdx, dir, e) => {
    const rs = rootState[rootIdx];
    if (!rs) return;
    if (!rs.failed) rs.error = path.basename(dir) + ': ' + String(e && e.message || e);
    rs.failed = true;
  };
  /* Q-10 E3: 异步扫描状态. partial = 当前正在处理的目录 (dir/items/pos/pending).
     readdir 用 fsp.readdir (libuv 线程池), 文件大小/时间用 fsp.stat 小批并发 (STAT_CHUNK),
     其余 CPU 工作按 60ms 切片; 每次 await 回来都核对世代号, 中止/接管后旧链不再碰任何状态. */
  const STAT_CHUNK = 32;
  let partial = null;
  const step = async () => {
    // 号对不上 = 这条链已经不是"当前这条"了(被中止,或被 reindex 新起的一条接管):
    // 立刻退出,别再用旧的范围往下扫,更别在收尾时把旧数据写盘.
    if (myGen !== S.scanGen) return;
    await ensureRealRoots();
    if (myGen !== S.scanGen) return;
    /* Q-10: RSS 到 action 软阈值时中止本次索引扫描 (不继续占内存; 已收条目与盘上已有索引按原清理/回读路径处理). */
    const rssGuard = memoryGuard.evaluate(process.memoryUsage().rss);
    if (rssGuard.level === 'action') {
      S.scan.rssActionAborts = (S.scan.rssActionAborts || 0) + 1;
      abortSearchScan(`内存超过 action 阈值 (RSS ${rssGuard.rssMB} MB), 已中止本次索引扫描`);
      return;
    }
    const sliceStart = Date.now();
    // A:分片之间引擎可能已经被切到"只用 Everything"(一片最多 60ms,所以切走之后最多再跑一片).
    // 这时再扫下去是纯无用功:索引不参与搜索,而收尾还会写一份几十 MB 的文件,把几十万条常驻内存.
    if (S.scan.running && searchEngineMode() === 'everything') {
      abortSearchScan('引擎已切到"只用 Everything"');
      return;
    }
    try {
      // 上限只管**文件**条数:文件夹是顺带收的(数量少得多,实测 12k/536),
      // 要是也一起算进去,用户那种"刚好 79.8 万文件"的树会被目录顶过上限,扫描提前收尾.
      // 原来的同步循环只在"开始一个目录"前看上限, 目录内全部收完 -- 这里保持同样语义:
      // partial 存在时即使 nFiles 已到上限, 也把当前目录的剩余条目收完再收尾.
      while ((partial || (stack.length && nFiles < scanLimit)) && (Date.now() - sliceStart) < 60) {
        if (!partial) {
          let item = null;
          while (stack.length) {
            const cand = stack.pop();
            if (!rootState[cand.rootIdx].failed) { item = cand; break; }
          }
          if (!item) break;
          const dir = item.dir;
          let items;
          try { items = await fsp.readdir(dir, { withFileTypes: true }); }
          catch (e) {
            if (myGen !== S.scanGen) return;
            failRoot(item.rootIdx, dir, e);
            continue;
          }
          if (myGen !== S.scanGen) return;
          partial = { dir, rootIdx: item.rootIdx, items, pos: 0, pending: [] };
        }
        const cur = partial;
        while (cur.pos < cur.items.length && cur.pending.length < STAT_CHUNK && (Date.now() - sliceStart) < 60) {
          const it = cur.items[cur.pos++];
          const name = it.name;
          if (!name || name.startsWith('.') || SKIP_FILE_NAMES.has(name.toLowerCase())) continue;
          const full = path.join(cur.dir, name);
          let isDir = it.isDirectory();
          let isFile = it.isFile();
          let linkReal = '';
          if (!isDir && !isFile && it.isSymbolicLink()) {
            /* D-20: junction/符号链接 (Dirent.isDirectory 为 false) 用 stat 判类型, realpath 判环与边界. */
            try {
              const lst = await fsp.stat(full);
              linkReal = await fsp.realpath(full);
              if (myGen !== S.scanGen) return;
              isDir = lst.isDirectory();
              isFile = lst.isFile();
            } catch (_) { continue; }
            // 与列表的 entryKindOf 同口径: 目标必须仍在当前根的配置路径或真实路径之下.
            if (!underAny(linkReal, cur.rootIdx)) continue;
          }
          if (isDir) {
            if (SYS_DIR_NAMES.has(name.toLowerCase())) continue;
            // 文件夹也收进索引(-1 当标记),搜索框上的文件夹图标就是靠这些条目工作的
            const dkey = idxKey(toRel(full));
            if (linkReal) {
              const ck = canonReal(linkReal);
              if (visitedReal.has(ck)) continue;   // 绕回已走过的目录: 防 AppData\Local\Application Data 这类自指
              visitedReal.add(ck);
            }
            if (dkey) putEntry(dkey, [-1, 0], cur.rootIdx);
            stack.push({ dir: full, rootIdx: cur.rootIdx });
          } else if (isFile) {
            const key = idxKey(toRel(full));
            if (!key) continue;
            // Dirent 只有类型, 大小/时间要另取. 注意: 大小/时间只是为了排序和显示,
            // 拿不到就用 0(不能因为单个 stat 失败丢掉整条索引).
            cur.pending.push({ key, full, rootIdx: cur.rootIdx });
          }
        }
        if (cur.pending.length) {
          const batch = cur.pending;
          cur.pending = [];
          const stats = await Promise.all(batch.map((f) => fsp.stat(f.full).catch(() => null)));
          if (myGen !== S.scanGen) return;
          for (let i = 0; i < batch.length; i++) {
            const st = stats[i];
            const s = st ? st.size : 0;
            const t = st ? st.mtimeMs : 0;
            // 有个别坏文件的 size 会是负数(-1 是"目录"标记),夹到 0 免得混进目录里
            putEntry(batch[i].key, [s > 0 ? s : 0, t], batch[i].rootIdx);
          }
        }
        if (cur.pos >= cur.items.length && cur.pending.length === 0) { dirsDone++; partial = null; }
      }
    } catch (e) {
      /* T-20261230-21 (D-18): 旧扫描链 (世代已被中止/接管) 的异常不得写入新扫描的 S.scan.error. */
      if (myGen !== S.scanGen) return;
      S.scan.error = String(e && e.message || e);
      log('搜索索引:扫描出错 ' + S.scan.error);
    }
    if (myGen !== S.scanGen) return;
    S.scan.files = nFiles;
    S.scan.dirs = nDirs;
    // 进度也给接口一份(设置页据此显示"已走/待走",不用只写在日志里)
    S.scan.dirsDone = dirsDone;
    S.scan.pendingDirs = stack.length + (partial ? 1 : 0);
    // 每 5 秒报一次进度,方便判断它是在正常推进还是卡住了
    if (Date.now() - lastLog > 5000) {
      lastLog = Date.now();
      log(`搜索索引:扫描中... 已收录 ${nFiles} 个文件 + ${nDirs} 个文件夹 / 已走 ${dirsDone} 个目录 / 待走 ${S.scan.pendingDirs} 个`);
    }
    if (partial || (stack.length && nFiles < scanLimit)) { S.scanTimer = setTimeout(step, 0); return; }
    // 收尾
    // B:兜底.上面 A 那道检查正常会挡住它(同一片里引擎不可能被改:JS 单线程,改设置只能在片与
    // 片之间跑),这里防的是"以后有人把扫描改成能跨 tick 的写法".真到这一步也一律不写盘,不留内存.
    if (searchEngineMode() === 'everything') { abortSearchScan('扫描收尾时引擎已是"只用 Everything"'); return; }
    /* D-06: 汇总每个配置根的成败. failed 只含 readdir 失败的根, 未因上限走到的根不算失败. */
    const failedIdx = [];
    for (let i = 0; i < rootState.length; i++) if (rootState[i].failed) failedIdx.push(i);
    if (roots.length > 0 && failedIdx.length === roots.length) {
      /* 全部配置根失败: 不替换 S.idx, 不调用 saveSearchIdx (0 条分支会删盘上索引).
         盘上文件与内存里的旧索引/旧状态原样保留, 只记录错误供诊断. */
      const detail = failedIdx.map((i) => roots[i].name + ' (' + rootState[i].error + ')').join('; ');
      S.scan = {
        ...prevScan,
        running: false, finishedAt: Date.now(),
        dirsDone: 0, pendingDirs: 0,
        error: '全部 ' + roots.length + ' 个文件夹读取失败, 未更新索引: ' + detail,
      };
      S.scanDirty = false;
      log('搜索索引:' + S.scan.error);
      return;
    }
    let partialErr = '';
    if (failedIdx.length) {
      /* D-06: 混合成败. 先撤回只由失败根贡献的半截条目, 再把失败根的旧条目补回 next. */
      for (const i of failedIdx) {
        for (const k of rootState[i].keys) {
          const n = (ownerCount.get(k) || 0) - 1;
          if (n > 0) { ownerCount.set(k, n); continue; }
          ownerCount.delete(k);
          const v = next.get(k);
          if (v) {
            next.delete(k);
            if (v[0] < 0) nDirs--; else nFiles--;
          }
        }
      }
      let oldMap = S.idx;
      if (!(oldMap && oldMap.size) && !S.loaded) {
        /* 旧索引尚未载入内存时, 从盘上读一份只用于取回失败根的旧条目; 不改 S.idx/S.loaded. */
        try {
          const r = await loadIndexFile(SEARCH_IDX_FILE, {
            prefix: SEARCH_IDX_PREFIX,
            yieldMs: SEARCH_IDX_YIELD_MS,
            shouldAbort: () => myGen !== S.scanGen,
          });
          if (myGen !== S.scanGen) return;
          if (r && r.ok && r.map && r.map.size) oldMap = r.map;
        } catch (_) { /* 旧索引读不到时只能保留成功根的新结果 */ }
      }
      if (oldMap && oldMap.size) {
        for (const i of failedIdx) {
          const root = roots[i];
          const segs = new Set();
          const own = idxKey(root.name);
          if (own) segs.add(own);
          /* 根在扫描前改过名时, 旧条目可能还在旧显示名前缀下, 按路径对上旧名字也一并保留. */
          for (let j = 0; j < prevRootPaths.length; j++) {
            if (rootCmpKey(prevRootPaths[j]) !== rootCmpKey(root.path)) continue;
            const nm = idxKey(prevRootNames[j]);
            if (nm) segs.add(nm);
          }
          for (const [k, v] of oldMap) {
            let hit = false;
            for (const seg of segs) {
              if (k === seg || k.startsWith(seg + '/')) { hit = true; break; }
            }
            if (!hit || next.has(k)) continue;
            putEntry(k, [v[0], v[1]], undefined);
          }
        }
      }
      partialErr = '部分文件夹读取失败, 已保留旧条目: ' + failedIdx.map((i) => roots[i].name + ' (' + rootState[i].error + ')').join('; ');
    }
    /* 覆盖元数据只记成功根: 失败根不在新覆盖集里, rootsCoveredByIndex 判 false. */
    const okRoots = roots.filter((r, i) => !rootState[i].failed);
    S.scan.scanRoots = okRoots.map((r) => r.name);
    S.scan.scanRootPaths = okRoots.map((r) => r.path);
    if (partialErr) S.scan.error = S.scan.error ? (S.scan.error + '; ' + partialErr) : partialErr;
    /* 最终计数一律按 next 里去重后的条目类型重算 (含失败根补回的旧条目). */
    nFiles = 0; nDirs = 0;
    for (const v of next.values()) { if (v[0] < 0) nDirs++; else nFiles++; }
    S.scan.files = nFiles;
    S.scan.dirs = nDirs;
    S.idx = next;
    S.epoch++;            // 新扫描结果落地: 在途的旧载入作废
    S.loaded = true;      // 刚扫出来的这份就是内存里的那份,不用再去读盘
    S.tried = false;
    S.triedEpoch = -1;
    S.scan.finishedAt = Date.now();
    S.scan.scanMs = S.scan.finishedAt - S.scan.startedAt;
    // 撞到上限 = 这份索引**不完整**.这个标记一路报到"设置搜索索引"窗口去染黄提醒 --
    // searchIdxFresh() 只看时间,是看不出"被截断"的.
    // (必须在 saveSearchIdx 之前算出来:它要写进旁边那个小文件,重启后还能报这个数)
    S.scan.hitLimit = Number.isFinite(scanLimit) && nFiles >= scanLimit;
    try {
      const saved = await saveSearchIdx(() => myGen !== S.scanGen);
      if (myGen !== S.scanGen) return;
      if (saved && saved.aborted) return;
      if (saved && saved.error) S.scan.error = '写入 search.idx 失败: ' + (saved.error && saved.error.message || saved.error);
    } catch (e) { S.scan.error = '写入 search.idx 失败: ' + (e && e.message || e); }
    if (myGen !== S.scanGen) return;
    S.scan.running = false;
    S.scan.done = true;
    const ms = S.scan.scanMs;
    log(`搜索索引:扫描完成 ${nFiles} 个文件 + ${nDirs} 个文件夹(走了 ${dirsDone} 个目录),用时 ${ms} ms${
      S.scan.hitLimit ? `(已达文件上限 ${cfgLimit},结果可能不全 -- 在设置页的"搜索与索引"里可以调高)` : ''}${
      S.scan.error ? ';' + S.scan.error : ''}`);
    // 扫的过程中文件夹清单又变了(新根没被这次覆盖到):立刻再扫一遍,直到稳定为止
    if (S.scanDirty) {
      S.scanDirty = false;
      log('搜索索引:扫描期间文件夹清单变过,再扫一遍');
      startSearchScan();
    }
  };
  log(`搜索索引:开始后台扫描...(文件上限 ${cfgLimit > 0 ? cfgLimit : '不限'})`);
  S.scanTimer = setTimeout(step, 0);
}

function abortSearchScan(reason) {
  if (S.scanTimer) { clearTimeout(S.scanTimer); S.scanTimer = null; }
  S.scanGen++;              // 顺带作废**所有**还在跑的旧链,不只 S.scanTimer 认得的那条
  S.scan = {
    ...S.scan,
    running: false, done: false, files: 0, dirs: 0,
    dirsDone: 0, pendingDirs: 0, hitLimit: false, savedAt: 0, error: '',
  };
  S.scanDirty = false;      // "扫完再来一遍"那件事也一起作废:这个模式下不该再扫
  S.idx = new Map();
  S.loaded = false;
  S.tried = false;
  S.triedEpoch = -1;
  S.epoch++;
  const meta = readIdxMeta();
  if (meta && meta.files !== null) applyIdxMeta(meta);
  log(`搜索索引:${reason} -- 本次扫描结果丢弃(不写盘,不留内存)${
    S.scan.done ? `;盘上原有的那份索引保持原样(${S.scan.files} 个文件)` : ';盘上没有可用的索引'}`);
}

function rootsCoveredByIndex() {
  /* D-04: 索引 rel/key 含根显示名. 新 sidecar 同时有 rootPaths 与 roots, 按 (路径, 显示名) 成对比较;
     路径或显示名任一变化都算不覆盖. 索引 key 统一小写, 显示名也按 idxKey 归一. */
  const roots = (getRoots() || []).filter((r) => r && r.path);
  const nameKey = (n) => idxKey(n);
  const nowPairs = roots.map((r) => rootCmpKey(r.path) + '\u0001' + nameKey(r.name)).sort();
  const hadPathsRaw = Array.isArray(S.scan.scanRootPaths) ? S.scan.scanRootPaths : [];
  const hadRootsRaw = Array.isArray(S.scan.scanRoots) ? S.scan.scanRoots : [];
  if (hadPathsRaw.length) {
    if (hadRootsRaw.length) {
      const hadPairs = [];
      for (let i = 0; i < hadPathsRaw.length; i++) {
        const pk = rootCmpKey(hadPathsRaw[i]);
        if (!pk) continue;
        hadPairs.push(pk + '\u0001' + nameKey(hadRootsRaw[i]));
      }
      hadPairs.sort();
      return hadPairs.join('\u0000') === nowPairs.join('\u0000');
    }
    /* 旧 sidecar 只有 rootPaths 没有名字: 退回按路径比, 保持兼容. */
    const nowPaths = roots.map((r) => rootCmpKey(r.path)).sort();
    const hadPaths = hadPathsRaw.map((p) => rootCmpKey(p)).sort();
    return hadPaths.join('\u0000') === nowPaths.join('\u0000');
  }
  const hadNames = hadRootsRaw.slice().sort();
  if (!hadNames.length) return true;         // 不知道这份索引是照哪个范围建的,就别硬说它不新鲜
  const nowNames = roots.map((r) => r.name).slice().sort();
  return hadNames.join('\u0000') === nowNames.join('\u0000');
}

function scheduleSearchRebuild(reason) {
  if (searchEngineMode() === 'everything') return false;
  if (S.scan.running) {
    S.scanDirty = true;
    log('搜索索引:' + reason + ' -- 正在扫描,扫完会自动再来一遍');
    return false;
  }
  log('搜索索引:' + reason + ',开始后台重建');
  startSearchScan();
  return true;
}

function searchIdxFresh() {
  // 注意"有没有内容"要看 S.scan.files(启动时来自索引头,或来自载入/扫描),
  // **不能**看 S.idx.size -- 惰性载入下没搜过之前内存里就是空的,那样会被误判成"没有索引",
  // 于是每次启动都白重建一遍.
  if (S.scan.running) return S.scan.savedAt > 0;    // 正在重建:盘上那份还在用,先算够用
  if (!S.scan.files) return false;
  if (!S.scan.savedAt) return false;                // 没落盘/年龄未知不等于新鲜
  // **根变了也算不新鲜**:以前这里只看时间,于是"加完文件夹重启服务"不会重建
  // (索引才建了 1 小时,时间上完全够新),新加的文件夹就一直搜不到.
  if (!rootsCoveredByIndex()) return false;
  const h = searchCfgEffective().staleHours;
  if (h <= 0) return true;                                  // 0 = 不按时间判断,永远算"够用"
  return (Date.now() - S.scan.savedAt) < h * 3600 * 1000;
}

async function searchIndexed(q, relDir, kind, limit, what, user) {
  const needle = String(q || '').toLowerCase().trim();
  if (!needle) return [];
  await ensureSearchIdxLoaded();                            // 惰性载入:真正要用索引了才读盘 (Q-10 E3 异步)
  const wantDir = what === 'dir';
  // 索引 key 已经是小写,所以这里不用再转换(不然 80 万条一次搜索要多花 100 ms)
  const prefix = idxKey(relDir) ? idxKey(relDir) + '/' : '';
  /* Q-10 E3: 全表遍历移到 src/search-index.js 的 searchIndexMap: 同样的匹配/排序/上限
     (limit*8) 语义, 每 128 条且超过时间片就 setImmediate 让出事件循环. 传 S.idx 的
     当前引用作为快照: 遍历期间即使索引被换掉也只会把这一份扫完. */
  const res = await searchIndexMap(S.idx, {
    needle, prefix, wantDir, kind, limit, user,
    kindOf, canAccess, yieldMs: SEARCH_IDX_YIELD_MS,
  });
  return res.hits;
}

function reindexSearch() {
  // 删盘上那两份(和'删除索引'共用 dropSearchIdxFiles,免得同一段代码抄三份)
  const { had, freed } = dropSearchIdxFiles();
  S.idx = new Map();
  S.loaded = false;        // 盘上那份已经删了:下次搜索/重建时再按需读(见 ensureSearchIdxLoaded)
  S.tried = false;
  S.triedEpoch = -1;
  S.epoch++;
  // running 必须先归零:startSearchScan 看到"正在扫"会直接返回,那样就再也不重建了
  S.scan = { ...S.scan, running: false, done: false, files: 0, dirs: 0, savedAt: 0, error: '' };
  /* T-20261230-21 (D-10): 手动重建已取代"扫完再来一遍"的旧账, 清掉 scanDirty 防止新扫描完成后连扫第二遍. */
  S.scanDirty = false;
  startSearchScan();
  return { had, freed };
}

function deleteSearchIdx() {
  if (S.scan.running) return { ok: false, running: true, had: 0, freed: 0 };
  const { had, freed } = dropSearchIdxFiles();
  S.idx = new Map();
  S.loaded = false;
  S.tried = false;
  S.triedEpoch = -1;
  S.epoch++;
  S.scan = { ...S.scan, running: false, done: false, files: 0, dirs: 0, savedAt: 0, error: '' };
  return { ok: true, running: false, had, freed };
}

/** 文件夹清单变了要重扫时统一走这里之外, 运行中的"自动重建"定时器也由本服务持有:
 *  rebuildHours=0 关闭定时重建; Everything 模式不做内置索引维护. */
function armSearchRebuildTimer() {
  if (rebuildTimer) { clearInt(rebuildTimer); rebuildTimer = null; }
  if (searchEngineMode() === 'everything') {
    log('搜索索引:引擎是"只用 Everything",不做内置索引维护(不扫描也不重建)');
    return;
  }
  const h = getSearchCfg().rebuildHours;
  if (!(h > 0)) { log('搜索索引:定时重建已关闭(rebuildHours=0)'); return; }
  log(`搜索索引:定时重建已改为每 ${h} 小时一次`);
  rebuildTimer = setInt(() => {
    if (S.scan.running) return;
    log(`搜索索引:定时重建(每 ${h} 小时一次)`);
    startSearchScan();
  }, h * 3600 * 1000);
}

  return { state: S, idxKey, readIdxSidecar, writeIdxSidecar, readIdxMeta, applyIdxMeta, loadSearchIdx, dropSearchIdxFiles, saveSearchIdx, ensureSearchIdxLoaded, idxNoteDir, startSearchScan, abortSearchScan, rootsCoveredByIndex, scheduleSearchRebuild, searchIdxFresh, searchIndexed, reindexSearch, deleteSearchIdx, armSearchRebuildTimer };
}

module.exports = { createSearchService };
