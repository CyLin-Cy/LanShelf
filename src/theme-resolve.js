'use strict';

/* Q-09 A3 (T-20261218-08, 2026-12-20 P6): server-side theme resolution rule extracted from server.js.
   THEME_MODES + themeResolve(pref, sysLight) is the single source required by server.js (error pages,
   first-paint injection, /api/config theme fields). The browser copy of the same rule stays inline in
   public/index.html <head> (window.__fbTheme, needed before the main script runs); test/themelint.mjs
   requires this module directly and still executes the index.html copy in vm to cross-check both.
   Pure functions only: no fs/env/process access. */

const THEME_MODES = ['auto', 'light', 'dark'];

/** 偏好 + 系统亮暗 -> { pref, light }. 认不出来的偏好一律当 auto. */
function themeResolve(pref, sysLight) {
  const p = THEME_MODES.indexOf(pref) >= 0 ? pref : 'auto';
  if (p === 'light') return { pref: p, light: true };
  if (p === 'dark') return { pref: p, light: false };
  return { pref: p, light: !!sysLight };
}

module.exports = { THEME_MODES, themeResolve };
