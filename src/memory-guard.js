'use strict';

/* T-20261218-13 (Q-10): RSS soft-threshold state machine.
   Pure evaluator: callers feed bytes; this module tracks the current level and calls
   onTransition(next, prev, rssMB) only when the level changes.
   Levels: ok (< warnMB), warn (>= warnMB), action (>= actionMB).
   At action level the server clears non-critical listCache and logs the transition;
   it never terminates playback or authentication work. */

const DEFAULT_WARN_MB = 384;
const DEFAULT_ACTION_MB = 512;

function createMemoryGuard(deps) {
  const d = deps || {};
  const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);
  const warnMB = finiteOr(d.warnMB, DEFAULT_WARN_MB);
  const actionMB = Math.max(warnMB, finiteOr(d.actionMB, DEFAULT_ACTION_MB));
  const onTransition = typeof d.onTransition === 'function' ? d.onTransition : null;
  let level = 'ok';
  let transitions = 0;
  let lastRssMB = 0;
  function evaluate(rssBytes) {
    const bytes = Number(rssBytes);
    const rssMB = Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / (1024 * 1024) * 100) / 100 : 0;
    lastRssMB = rssMB;
    const next = rssMB >= actionMB ? 'action' : (rssMB >= warnMB ? 'warn' : 'ok');
    if (next !== level) {
      const prev = level;
      level = next;
      transitions++;
      if (onTransition) {
        try { onTransition(next, prev, rssMB); } catch (_) { /* 回调异常不影响统计 */ }
      }
    }
    return { level, rssMB, warnMB, actionMB, transitions };
  }
  return { evaluate, get level() { return level; }, get transitions() { return transitions; }, get lastRssMB() { return lastRssMB; }, warnMB, actionMB };
}

module.exports = { createMemoryGuard, DEFAULT_WARN_MB, DEFAULT_ACTION_MB };
