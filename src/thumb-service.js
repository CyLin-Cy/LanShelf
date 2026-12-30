'use strict';

/* Q-06 C3 (T-20261218-12): thumbnail/cache domain service extracted from server.js.
   Holds no HTTP knowledge: fs/ffmpeg/sharp-layout helpers, cache constants and the Q-05
   in-flight/gen-slot commands are injected through createThumbService(deps).
   Moved verbatim: cacheStat, CACHE_STAT_TTL_MS + cacheStatMemo + invalidateCacheStat +
   cacheStatCached, ensureThumb. lastGeneratedEngine lives here and is read via
   getLastGeneratedEngine(). Memo (cacheStatMemo) is per-service state, reset by invalidateCacheStat(). */

function createThumbService(deps) {
  const d = deps || {};
  const {
    crypto, fsp, path,
    getThumbCfg, thumbFormatName, imageEngineFor, cacheDir,
    THUMB_QUALITY, THUMB_BG, THUMB_MEDIA, PLAY_CACHE_SUB,
    CACHE_MEDIA_RE, CACHE_META_RE, CACHE_NAME_RE, CACHE_PLAY_RE, CACHE_PLAY_TMP_RE, CACHE_SHARD_RE,
    CACHE_TMP_RE,
    isCacheMediaDir, mapLimit, metaCache, META_CACHE_MAX,
    runImageThumb, runFfmpegThumb, ffmpegPath, log,
    inFlight, withGenSlot, taskRegistry,
  } = d;

  let lastGeneratedEngine = '';

  /* T-20261230-15 (M-05): 缩略图半成品 <sha1>.(jpg|webp).<pid>.<ts>.tmp 的识别与 stale 判据.
     本进程 pid 且 mtime 在阈值内视为"可能正在写", 其余 (异 pid 或本进程但过旧) 视为残留. */
  const THUMB_TMP_RE = CACHE_TMP_RE || /^[0-9a-f]{40}\.(jpg|webp)\.\d+\.\d+\.tmp$/;
  const THUMB_TMP_STALE_MS = Number(d.thumbTmpStaleMs) > 0 ? Number(d.thumbTmpStaleMs) : 10 * 60 * 1000;

  /* M-04 (T-20261230-14): every metaCache write goes through metaCacheSet so .meta file
     read-back and writeCacheMeta share one FIFO bound. Missing/invalid metaCache falls
     back to a service-owned Map; invalid META_CACHE_MAX falls back to 4000. */
  const META_CACHE_DEFAULT_MAX = 4000;
  const metaStore = (metaCache && typeof metaCache.get === 'function' && typeof metaCache.set === 'function'
    && typeof metaCache.delete === 'function' && typeof metaCache.keys === 'function'
    && typeof metaCache.size === 'number') ? metaCache : new Map();
  const metaCapRaw = Number(META_CACHE_MAX);
  const metaStoreMax = (Number.isFinite(metaCapRaw) && metaCapRaw >= 1)
    ? Math.floor(metaCapRaw) : META_CACHE_DEFAULT_MAX;
  function metaCacheSet(out, rec) {
    metaStore.set(out, rec);
    while (metaStore.size > metaStoreMax) {
      const oldest = metaStore.keys().next();
      if (oldest.done) break;
      metaStore.delete(oldest.value);
    }
  }

/** 内容类型 -> 缓存桶名: 图片按输出格式分(jpg/webp), 视频单独一个桶. */
function cacheMedia(media) {
  return media === 'video' ? THUMB_MEDIA.video : THUMB_MEDIA.image;
}
function shardOf(key) { return key.slice(0, 2); }
function shard2Of(key) { return key.slice(2, 4); }
/** 一条缓存的正式路径: <缓存根>/<桶>/<一级分片>/<二级分片>/<key>.<fmt> */
function cacheFilePath(root, media, key, fmt) {
  return path.join(root, cacheMedia(media), shardOf(key), shard2Of(key), `${key}.${fmt}`);
}
/** 生成中的临时文件名: 必须带真实扩展名, 且含 pid/时间戳供关闭清理识别. */
function cacheTmpName(key, fmt) {
  return `${key}.${fmt}.${process.pid}.${Date.now()}.tmp`;
}
/** 查找一份已存在的缓存: 非空普通文件才算命中.
 *  图片槽位还要在同一 key 下退一步看 jpg: sharp 失败回退 legacy 时写出的实际格式是 jpg,
 *  但 key 仍按预测的 webp+sharp 计算, 只查 slot.fmt 会漏掉这份可用缓存. */
async function findCachedThumb(root, kind, slot) {
  const fmts = kind === 'video' ? [slot.fmt] : [slot.fmt, 'jpg'];
  for (const fmt of fmts) {
    const p = cacheFilePath(root, kind, slot.key, fmt);
    try {
      const st = await fsp.stat(p);
      if (st.isFile() && st.size > 0) return { out: p, st };
    } catch (_) { /* 这一份就没有 */ }
  }
  return null;
}
/** 写一条缓存的旁路元数据(谁生成的). 异步写失败不影响请求, 只影响命中时报告的引擎精度. */
function writeCacheMeta(out, info) {
  const rec = { ...info, at: Date.now() };
  metaCacheSet(out, rec);
  fsp.writeFile(`${out}.meta`, JSON.stringify(rec)).catch(() => {});
}
/** 这条缓存实际是谁生成的: 内存 -> .meta 文件 -> 兜底.
 *  校验落在缓存文件本身非空; 命中后回填 metaCache. */
async function readCacheEngine(out, fallback) {
  const hit = metaStore.get(out);
  if (hit) return hit.engine || hit.attempted || fallback;
  try {
    const rec = JSON.parse(await fsp.readFile(`${out}.meta`, 'utf8'));
    const cs = await fsp.stat(out);
    if (!rec || !cs.size) return fallback;
    metaCacheSet(out, rec);
    return rec.engine || rec.attempted || fallback;
  } catch (_) { /* 还没有这个文件 */ }
  return fallback;
}

async function cacheStat(root) {
  const paths = [];                     // { p, kind }: img / vid / meta / play
  const videoBucket = path.join(root, THUMB_MEDIA.video) + path.sep;
  const playBucket = path.join(root, PLAY_CACHE_SUB) + path.sep;
  const collect = async (dir, depth) => {
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    const d = depth || 0;
    const jobs = [];
    for (const it of items) {
      const full = path.join(dir, it.name);
      if (it.isFile()) {
        if (CACHE_NAME_RE.test(it.name)) paths.push({ p: full, kind: full.startsWith(videoBucket) ? 'vid' : 'img' });
        else if (CACHE_META_RE.test(it.name)) paths.push({ p: full, kind: 'meta' });
        else if (CACHE_PLAY_RE.test(it.name) && full.startsWith(playBucket)) paths.push({ p: full, kind: 'play' });
        // 半成品带上文件名(2026-10-27): 靠它里面的 pid 分"正在写"与"上次留下的"两种状态.
        else if (CACHE_PLAY_TMP_RE.test(it.name) && full.startsWith(playBucket)) paths.push({ p: full, kind: 'playTmp', n: it.name });
        else if (THUMB_TMP_RE.test(it.name)) paths.push({ p: full, kind: 'thumbTmp', n: it.name });
        continue;
      }
      if (!it.isDirectory()) continue;
      // 和老 walkCacheFiles 同一套下钻规则:两位十六进制分片 + 根下自己建的桶(深度兜底)
      const isShard = d >= 3 || CACHE_SHARD_RE.test(it.name);
      if (isShard || (d === 0 && isCacheMediaDir(it.name))) jobs.push(collect(full, d + 1));
    }
    if (jobs.length) await Promise.all(jobs);
  };
  await collect(root, 0);
  let statFailed = 0;
  // 有界并发(24):旧实现是每个目录一整批并发, 全树瞬时几千个 stat -> 线程池被打满,
  // 相当一部分 stat 直接失败(被 catch 吞掉, 这就是上面②那个数字乱变的来源).
  const sizes = await mapLimit(paths, 24, async (f) => {
    try { const st = await fsp.stat(f.p); return { size: st.size, mtimeMs: st.mtimeMs }; } catch (_) { statFailed++; return { size: 0, mtimeMs: 0 }; }
  });
  let files = 0, bytes = 0, metaFiles = 0, metaBytes = 0, playFiles = 0, playBytes = 0;
  let imgFiles = 0, imgBytes = 0, vidFiles = 0, vidBytes = 0;
  // 转封装的半成品(.tmp)单独一列:它**不是**缓存产物(别混进 playFiles),但必须能被看见 --
  // 2026-10-17 之前它连个数字都没有, 用户"清空了缓存却还是占了几个 GB"永远查不出来.
  let playTmpFiles = 0, playTmpBytes = 0;
  /* T-20261230-15 (M-05): 缩略图半成品单独一列, 不混入 imgFiles/vidFiles 与 tmpStale* (后者仍是 playTmp 口径). */
  let thumbTmpFiles = 0, thumbTmpBytes = 0, thumbTmpStaleFiles = 0, thumbTmpStaleBytes = 0;
  /* 半成品的两种状态(2026-10-27, 设置页"占用与清理"卡外那两行要用来分色):
       tmpStaleFiles/Bytes -- 上一个进程留下的(文件名里的 pid 不是当前进程), 或本进程里有
                              pid 但没有在途任务的(取消之后留下的). 这一种是**垃圾**.
       剩下的             -- 本进程 pid 且 playJobs 里还有活任务 = 正在写. 这一种不该被清.
     判据只看文件名里的 pid + playJobs 有没有活任务, 不用 mtime 猜年龄 --
     断点续传不存在(ffmpeg 没有), 所以"不是当前进程写的"必然是残留, 这条判据是精确的. */
  /* Q-05: 不再遍历注册表容器, 经命令查询活跃转封装数. */
  const convActive = taskRegistry.countActiveConversions();
  let tmpStaleFiles = 0, tmpStaleBytes = 0;
  for (let i = 0; i < paths.length; i++) {
    const sz = (sizes[i] && sizes[i].size) || 0;
    const mt = (sizes[i] && sizes[i].mtimeMs) || 0;
    switch (paths[i].kind) {
      case 'img': imgFiles++; imgBytes += sz; files++; bytes += sz; break;
      case 'vid': vidFiles++; vidBytes += sz; files++; bytes += sz; break;
      case 'meta': metaFiles++; metaBytes += sz; break;
      case 'playTmp': {
        playTmpFiles++; playTmpBytes += sz;
        // 文件名: <sha1>.mp4.<pid>.<时间戳>.tmp
        const pid = Number(String(paths[i].n || '').split('.')[2]);
        if (pid !== process.pid || !convActive) { tmpStaleFiles++; tmpStaleBytes += sz; }
        break;
      }
      case 'thumbTmp': {
        thumbTmpFiles++; thumbTmpBytes += sz;
        // 文件名: <sha1>.(jpg|webp).<pid>.<时间戳>.tmp -- 异 pid 必残留; 本进程 pid 看年龄.
        const tpid = Number(String(paths[i].n || '').split('.')[2]);
        const old = !mt || (Date.now() - mt > THUMB_TMP_STALE_MS);
        if (tpid !== process.pid || old) { thumbTmpStaleFiles++; thumbTmpStaleBytes += sz; }
        break;
      }
      default: playFiles++; playBytes += sz; break;      // 'play'
    }
  }
  /* 字幕桶(2026-10-27): 文件在 <缓存根>\subs, 是 .vtt + 配对 .json.
     它既不在 CACHE_MEDIA_RE 认的桶里(所以上面的 collect 不会下钻), .vtt 也不匹配任何
     CACHE_*_RE, 于是这部分占用以前**完全统计不到** -- 设置页看不到, 也清不了,
     只有自动清理在按保留期默默删它.
     口径: 个数只数 .vtt(与 cleanOldThumbs 的 removed 一致, 否则界面上"清掉 N 个"
     和日志对不上); 字节含配对的 .json(那两个文件是一套的, 少算会让"占用"偏小). */
  let subFiles = 0, subBytes = 0;
  /* T-20261230-24 (M-13): 字幕目录里 <x>.vtt.tmp / <x>.json.tmp 的半成品个数与字节. */
  let subTmpFiles = 0, subTmpBytes = 0;
  {
    const subRoot = path.join(root, 'subs');
    let names = [];
    try { names = await fsp.readdir(subRoot); } catch { names = []; }
    const tmpNames = names.filter((n) => /\.(vtt|json)\.tmp$/i.test(n));
    if (tmpNames.length) {
      const tmpSizes = await mapLimit(tmpNames.map((n) => path.join(subRoot, n)), 24, async (p) => {
        try { return (await fsp.stat(p)).size; } catch { return 0; }
      });
      for (let i = 0; i < tmpNames.length; i++) { subTmpFiles++; subTmpBytes += tmpSizes[i] || 0; }
    }
    const vtts = names.filter((n) => /\.vtt$/i.test(n));
    const pairs = new Set(vtts.map((n) => n.replace(/\.vtt$/i, '.json')));
    const counted = names.filter((n) => /\.vtt$/i.test(n) || pairs.has(n));
    const subSizes = await mapLimit(counted.map((n) => path.join(subRoot, n)), 24, async (p) => {
      try { return (await fsp.stat(p)).size; } catch { return 0; }
    });
    for (let i = 0; i < counted.length; i++) {
      subBytes += subSizes[i] || 0;
      if (/\.vtt$/i.test(counted[i])) subFiles++;
    }
  }
  if (statFailed) log(`缓存统计:${statFailed}/${paths.length} 个文件读不到大小(按 0 计, 数字会偏小)`);
  return { files, bytes, metaFiles, metaBytes, playFiles, playBytes, playTmpFiles, playTmpBytes,
    imgFiles, imgBytes, vidFiles, vidBytes, subFiles, subBytes, subTmpFiles, subTmpBytes,
    tmpStaleFiles, tmpStaleBytes, convActive,
    thumbTmpFiles, thumbTmpBytes, thumbTmpStaleFiles, thumbTmpStaleBytes };
}

const CACHE_STAT_TTL_MS = 8000;
let cacheStatMemo = null;
function invalidateCacheStat() { cacheStatMemo = null; }
async function cacheStatCached(root) {
  const now = Date.now();
  if (cacheStatMemo && cacheStatMemo.root === root && now - cacheStatMemo.at < CACHE_STAT_TTL_MS) {
    return cacheStatMemo.value;
  }
  const value = await cacheStat(root);
  cacheStatMemo = { at: Date.now(), root, value };
  return value;
}

async function ensureThumb(rel, abs, kind, size, webpOk, cancelToken) {
  let st;
  try { st = await fsp.stat(abs); } catch { throw Object.assign(new Error('not found'), { status: 404 }); }
  if (!st.isFile()) throw Object.assign(new Error('not a file'), { status: 404 });

  const vsec = getThumbCfg().videoSecond;
  const srcExt = path.extname(abs).slice(1).toLowerCase();
  // **预测**的格式:用来定缓存键和文件名(视频/legacy/不认 webp 的浏览器都是 jpg).
  // 真身份以生成后的实际扩展名为准(见下面的 fmtActual 和 .meta 里的 engine).
  const fmtWant = thumbFormatName(srcExt, kind, webpOk);
  // 这张图**现在**会先试哪个引擎(sharp 没装 / 扩展名它解不了 -> legacy).
  // 它进缓存键:同一个文件在 sharp 和 legacy 下各存一份,换引擎不会拿旧图凑合.
  // 注意它只是"预测":sharp 单张失败会退 PowerShell,那时实际引擎是 legacy(记在 .meta 里).
  const engineWant = kind === 'image' ? imageEngineFor(srcExt) : (kind === 'video' ? 'ffmpeg' : '');
  const root = cacheDir();
  const mtimeMs = Math.round(st.mtimeMs);
  // 键 = 这个文件的**内容身份**:文件大小 + 修改时间(+ 这次要的缩略图参数),不含路径.
  // v6 -> v7:键里不再放绝对路径.老键放的是"规范化后的绝对路径",看着稳,实际上把
  //   "同一张图换个文件夹名 / 搬个盘"当成了另一个文件 -- 用户整理一次目录,整个文件夹的缩略图
  //   全部重做一遍(实测:把"图片"和"影视"两个共享文件夹改名之后,两边的缩略图都白做了一次).
  //   跨盘搬家(复制 + 删)会换 ino,所以身份**不能**用 ino;大小 + mtime(复制/移动都原样保留)才扛得住.
  //   代价:大小和 mtime 完全相同,内容却不同的两个文件会共用一条缓存 -- 对个人媒体库可以忽略.
  const keyOf = (f, eng) => crypto.createHash('sha1')
    .update(`c|${st.size}|${mtimeMs}|${size}|${THUMB_QUALITY}|b${THUMB_BG}|e${eng}|f${f}|v7${kind === 'video' ? `|s${vsec}` : ''}`)
    .digest('hex');
  // 一个"槽位" = 键 + 想要的格式 + 引擎
  const mkSlot = (f, eng) => ({ key: keyOf(f, eng), fmt: f, eng });

  // 按优先级找已经存在的缓存.顺序的用意:
  //   1) 本轮引擎 + 想要的格式:完全命中,什么都不用做;
  //   2) 另一个引擎 + 想要的格式:换过引擎也照样复用(--> 缓存键里的引擎不同);
  //   3) jpg,只是**最后的兜底**(而且只在别的桶都空的时候才轮到它).
  // 第 3 条为什么必须排最后:同一张图在 jpg 和 webp 两种配置下**缓存键是一样的**
  //  (键里有格式,而"这张图能出 webp 吗"是全局配置决定的).所以 jpg 那份随时可能已经存在,
  //  要是让它排在"另一个引擎的 webp"前面,用户把输出格式切回 webp 之后拿到的还是旧的 jpg --
  //  配置像没生效一样.宁可重新生成一次 webp.
  // jpg 兜底真正要解决的场景只有一个:显式要 JPEG(?f=jpg,不认 webp 的老浏览器),而手上只有 webp 那份.
  // 另注:sharp 单张失败退了 PowerShell 时,写出来的缓存键仍是**预测引擎**(sharp)那个,
  // 所以第 1 步就能命中,报出来的引擎由 .meta 决定(见 readCacheEngine).
  let slot = mkSlot(fmtWant, engineWant);
  const slots = [slot];
  if (kind === 'video') {
    slots.push(slot);                                   // 视频只有一种(也许刚被清了)
  } else {
    const other = engineWant === 'sharp' ? 'legacy' : 'sharp';
    slots.push(mkSlot(fmtWant, other));
    if (fmtWant === 'jpg') slots.push(mkSlot('jpg', other));
    else slots.push(mkSlot('jpg', engineWant));
  }
  let found = null;
  for (const s of slots) {
    found = await findCachedThumb(root, kind, s);
    if (found) { slot = s; break; }
  }

  if (found) {
    // 记下"最近被访问"供自动清理判断:一小时内重复命中不重复写盘
    if (Date.now() - found.st.mtimeMs > 3600 * 1000) {
      const now = new Date();
      fsp.utimes(found.out, now, now).catch(() => {});
    }
    // 这条缓存到底是谁生成的:优先问 .meta(生成时写下的真身),没有(老缓存)才按扩展名推.
    // requested 是"这张图本来会走哪条路".命中另一个引擎/另一种格式的缓存时,
    // engine/format 是那份缓存的事实,requested 是本次的意图 -- 两者都给出去,
    // 排查"这张图到底走的哪条路"才不会又被带偏(见 findCachedThumb 的说明).
    const engine = await readCacheEngine(found.out, slot.eng || engineWant);
    lastGeneratedEngine = engine;
    return {
      out: found.out, engine, requested: engineWant,
      format: path.extname(found.out).slice(1), fresh: false,
    };
  }

  // 生成/读取用的键都用**预测**的那一对(引擎 + 格式),它由全局配置和这个文件的扩展名决定,
  // 同一个文件在同一套配置下永远算出同一个键 -- 不会因为某个浏览器不认 webp 就多发一份活.
  const genKey = keyOf(fmtWant, engineWant);
  const inKey = kind === 'video' ? `${genKey}|s${vsec}` : genKey;
  const existing = inFlight.get(inKey);
  if (existing) return existing;

  const task = withGenSlot(async () => {
    const out = cacheFilePath(root, kind, genKey, fmtWant);
    const shard = path.dirname(out);
    await fsp.mkdir(shard, { recursive: true });
    const tmp = path.join(shard, cacheTmpName(genKey, fmtWant));
    let engine = engineWant;
    try {
      if (kind === 'image') {
        const t0 = Date.now();
        // 引擎在 runImageThumb 内部挑(sharp 不行就退 PowerShell),这里只负责记下来
        engine = await runImageThumb(abs, tmp, size, fmtWant, rel);
        const ts0 = await fsp.stat(tmp);
        lastGeneratedEngine = engine;
        // 一行一条:换引擎之后"这张图为什么变慢了"要能直接查出来.
        // 方括号里写的是**实际**引擎和**实际**格式(sharp 退回兜底时这里会是 legacy/jpg).
        log(`thumb[${engine}/${fmtWant}] ${size}px ${Date.now() - t0}ms ${ts0.size}B ${rel}`);
      } else if (kind === 'video') {
        if (!ffmpegPath()) throw Object.assign(new Error('video thumbnails need ffmpeg'), { status: 501 });
        await runFfmpegThumb(abs, tmp, size, vsec);
        engine = 'ffmpeg';
        lastGeneratedEngine = engine;
      } else {
        throw Object.assign(new Error('unsupported kind'), { status: 415 });
      }
      const ts = await fsp.stat(tmp);
      if (!ts.size) throw new Error('empty thumbnail');
      // **实际**格式:Pipeline 回退到 PowerShell 时,哪怕预测的是 webp,写出来的也是 JPEG
      const fmtActual = (kind === 'image' && engine !== 'sharp') ? 'jpg' : fmtWant;
      let final = path.join(shard, `${genKey}.${fmtActual}`);
      if (fmtActual !== fmtWant) {
        // 格式变了 = 落进另一个桶(webp -> jpg),那个分片目录还不一定存在
        final = cacheFilePath(root, kind, genKey, fmtActual);
        await fsp.mkdir(path.dirname(final), { recursive: true });
      }
      await fsp.rename(tmp, final);
      // 把**实际**引擎写进旁路元数据:这是"缓存命中时 X-Thumb-Engine 报得准"的唯一依据
      writeCacheMeta(final, {
        v: 1, engine, attempted: engineWant, format: fmtActual,
        size, mtimeMs, at: Date.now(),
      });
      return { out: final, engine, requested: engineWant, format: fmtActual, fresh: true };
    } catch (e) {
      await fsp.rm(tmp, { force: true }).catch(() => {});
      throw e;
    }
  }, inKey, cancelToken).finally(() => inFlight.delete(inKey));

  inFlight.set(inKey, task);
  return task;
}

  return {
    cacheStat, cacheStatCached, invalidateCacheStat, ensureThumb,
    getLastGeneratedEngine: () => lastGeneratedEngine,
  };
}

module.exports = { createThumbService };
