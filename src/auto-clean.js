'use strict';

/* T-20261218-13/Q-09 D2: auto cache clean (cleanOldThumbs + runAutoClean) extracted from server.js
   so tests can require the real implementation instead of slicing source text.
   All environment access is injected; behavior is statement-for-statement identical to the
   previous inline functions (four cache classes, per-class cutoff, .meta pair removal,
   sub orphans sweep, statistics merge, single-flight guard). */

/** "这个缓存文件过期了吗" (纯函数; server.js 与 test/dpcheck.mjs 直接从本模块引用). */
function expiredCache(mtimeMs, cutoffMs) { return mtimeMs < cutoffMs; }

function createAutoClean(deps) {
  const d = deps || {};
  const {
    getThumbCfg, anyAutoOn, cacheDir, autoCutoffMs, expiredCache, eachCacheFile, metaCache,
    dropEmptyShards, sweepSubOrphans, invalidateCacheStat, updateThumbCfg,
    AUTO_KEYS, AUTO_LABELS, fmtBytes, log, THUMB_MEDIA, PLAY_CACHE_SUB,
    CACHE_NAME_RE, CACHE_PLAY_RE, CACHE_PLAY_TMP_RE, fsp, path,
  } = d;
  const DateImpl = d.Date || Date;
  let cleanSweepInFlight = null;

  async function cleanOldThumbs(reason) {
    if (cleanSweepInFlight) return cleanSweepInFlight;
    const task = runAutoClean(reason).finally(() => {
      if (cleanSweepInFlight === task) cleanSweepInFlight = null;
    });
    cleanSweepInFlight = task;
    return task;
  }

  async function runAutoClean(reason) {
    const cfg = getThumbCfg();
    if (!anyAutoOn(cfg.auto)) return null;
    const root = cacheDir();
    const now = DateImpl.now();
    let removed = 0, freed = 0, kept = 0;
    const per = {};
    const sweep = async (key, base, match, metaOf, skip) => {
      const item = cfg.auto[key];
      if (!item || !item.on) return;
      const cutoffMs = autoCutoffMs(item, now);
      let r = 0, f = 0, k = 0;
      await eachCacheFile(base, match, async (p) => {
        let st;
        try { st = await fsp.stat(p); } catch { return; }
        if (expiredCache(st.mtimeMs, cutoffMs)) {
          try { await fsp.rm(p, { force: true }); r++; f += st.size; } catch { /* ignore */ }
          if (metaOf) {
            try { await fsp.rm(metaOf(p), { force: true }); } catch { /* ignore */ }
            metaCache.delete(p);
          }
        } else k++;
      }, skip);
      per[key] = { removed: r, freed: f, kept: k, value: item.value, unit: item.unit };
      removed += r; freed += f; kept += k;
    };
    await sweep('thumb', root, (n) => CACHE_NAME_RE.test(n), (p) => `${p}.meta`,
      new Set([THUMB_MEDIA.video, PLAY_CACHE_SUB, 'subs']));
    await sweep('cover', path.join(root, THUMB_MEDIA.video),
      (n) => CACHE_NAME_RE.test(n), (p) => `${p}.meta`);
    const playRoot = path.join(root, PLAY_CACHE_SUB);
    await sweep('play', playRoot, (n) => CACHE_PLAY_RE.test(n) || CACHE_PLAY_TMP_RE.test(n), null);
    if (cfg.auto.play && cfg.auto.play.on) await dropEmptyShards(playRoot);
    await sweep('sub', path.join(root, 'subs'), (n) => /\.vtt$/i.test(n),
      (p) => p.replace(/\.vtt$/i, '.json'));
    await sweepSubOrphans();
    invalidateCacheStat();
    try {
      await updateThumbCfg((dd) => {
        dd.lastClean = DateImpl.now();
        dd.lastCleanRemoved = removed;
        dd.lastCleanFreed = freed;
        dd.lastCleanKept = kept;
      });
    } catch (e) { log('自动清理统计写入失败:', e && e.message ? e.message : e); }
    const parts = AUTO_KEYS.filter((k) => per[k]).map((k) => {
      const p = per[k];
      return `${AUTO_LABELS[k]} 删 ${p.removed} 个 / ${fmtBytes(p.freed)}`;
    });
    log(`自动清理缓存(${reason}): ${parts.join(', ')}, 保留 ${kept} 个`);
    return { removed, freed, kept };
  }

  return { cleanOldThumbs, runAutoClean };
}

module.exports = { createAutoClean, expiredCache };
