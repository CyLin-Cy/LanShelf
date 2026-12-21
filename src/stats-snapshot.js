'use strict';

/* T-20261218-12 (Q-06): /api/stats runtime snapshot builder.
   Extracted from the inline object literal in server.js handle().
   All state is injected lazily through getters so declaration order in server.js
   (some caches are declared after handle) cannot cause TDZ errors. */

function createStatsSnapshot(deps) {
  const d = deps || {};
  const val = (v) => (typeof v === 'function' ? v() : v);
  const sz = (m) => (m && typeof m.size === 'number' ? m.size : 0);
  return function snapshot() {
    const searchScan = val(d.searchScan) || {};
    return {
      version: typeof d.appVersion === 'string' ? d.appVersion : '',
      port: Number.isFinite(d.port) ? d.port : null,
      uptime: Math.round(process.uptime()),
      rss: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      memory: d.memoryStats(),
      eventLoop: d.eventLoopStats(),
      logs: typeof d.logStats === 'function' ? d.logStats() : null,
      reqTotal: val(d.reqTotal),
      requestsPerMin: d.reqStatsSnapshot(),
      audit: d.auditHealthInfo(),
      caches: {
        listCache: sz(val(d.listCache)),
        coverCache: sz(val(d.coverCache)),
        coverInFlight: sz(val(d.coverInFlight)),
        staticCache: sz(val(d.staticCache)),
        derivedDoc: sz(val(d.derivedDocs)),
        realRootCache: sz(val(d.realRootCache)),
        dimCache: sz(val(d.dimCache)),
        metaCache: sz(val(d.metaCache)),
        fpCache: sz(val(d.fpCache)),
        durCache: sz(val(d.durCache)),
        videoDimsCache: sz(val(d.videoDimsCache)),
        extSubCache: sz(val(d.extSubCache)),
        probeCache: sz(val(d.probeCache)),
        trackCache: sz(val(d.trackCache)),
        mkvCache: sz(val(d.mkvCache)),
        subInfoCache: sz(val(d.subInfoCache)),
        audioInfoCache: sz(val(d.audioInfoCache)),
        playJobs: sz(val(d.playJobs)),
        playProg: sz(val(d.playProg)),
        inFlight: sz(val(d.inFlight)),
        thumbFailed: sz(val(d.thumbFailed)),
      },
      cacheBytes: {
        listCache: val(d.listCacheBytes),
        listCacheMax: d.listCacheMaxBytes,
        listCacheEntryMax: d.listCacheEntryMaxBytes,
        listCacheSkipped: val(d.listCacheSkipped),
        listCacheHits: val(d.listCacheHits),
        listCacheMisses: val(d.listCacheMisses),
      },
      search: {
        loaded: val(d.searchIdxLoaded),
        entries: sz(val(d.searchIdx)),
        hitLimit: searchScan.hitLimit,
        scanLimit: searchScan.limitUsed,
      },
      limits: {
        listCacheEntries: d.listCacheMaxEntries,
        listCacheBytes: d.listCacheMaxBytes,
        listCacheEntryBytes: d.listCacheEntryMaxBytes,
      },
      syncClients: sz(val(d.syncClients)),
      playQueue: { queued: d.getPlayWaiting(), active: d.getPlayActive() },
      diskFree: d.cacheFreeBytes(),
    };
  };
}

module.exports = { createStatsSnapshot };
