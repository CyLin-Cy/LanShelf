'use strict';

/* P2 (T-20261218-13, 2026-12-21): native realpath root mapping.
   Pure-ish factory: fs, underRoot and realRoot are injected so tests can exercise
   mapped-drive/UNC/junction/escape cases without booting server.js.
   Server creates one instance and calls clear() whenever realRootCache is cleared. */

function createRootRealpath(deps) {
  const d = deps || {};
  const fs = d.fs;
  const underRoot = d.underRoot;
  const realRoot = d.realRoot;
  if (typeof underRoot !== 'function' || typeof realRoot !== 'function') {
    throw new TypeError('createRootRealpath: missing underRoot/realRoot');
  }
  const nativeCache = new Map();

  function realRootNative(p) {
    if (nativeCache.has(p)) return nativeCache.get(p);
    let real = p;
    try {
      const native = fs && fs.realpathSync && (fs.realpathSync.native || fs.realpathSync);
      if (typeof native === 'function') real = native(p);
    } catch (_) { /* 盘没插上/没映射,就按字面路径算 */ }
    nativeCache.set(p, real);
    return real;
  }

  /** 把 native realpath 的结果映射回配置根的形式 (仅当 real 落在该根的 native 真实路径内).
   *  Windows 映射盘: fsp.realpath 返回 UNC, 这里按 native 根前缀替换回配置的盘符根;
   *  非映射根/UNC 根: 与同步版一样直接返回 real. 不在任何允许根内返回 null. */
  function mapNativeRealToConfigured(real, r) {
    if (underRoot(real, r.path) || underRoot(real, realRoot(r.path))) return real;
    const nr = realRootNative(r.path);
    if (!nr || !underRoot(real, nr)) return null;
    const suffix = real.slice(nr.length);
    if (!suffix) return r.path;
    return r.path.replace(/[\\/]+$/, '') + suffix;
  }

  function clear() { nativeCache.clear(); }

  return { realRootNative, mapNativeRealToConfigured, clear, _cache: nativeCache };
}

module.exports = { createRootRealpath };
