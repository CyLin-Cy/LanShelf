'use strict';

/**
 * 限速辅助 (rate-limit).
 *
 * 只放无外部依赖, 无模块级可变状态的纯工厂, 便于用假时钟做单元测试.
 *
 * createDenyLogGate: 越权拒绝日志的固定容量节流门 (默认 4096 条, 60 秒窗口).
 * 每条 key 只保存最近一次记录时间; 满容量插入新 key 时按 Map 插入序淘汰最旧项 (O(1)),
 * 窗口内命中的 key 只触碰 LRU 顺序, 不做全表扫描. key 的 user 段截断 64 字符, rel 段截断
 * 240 字符, 不保存任意长的原始值.
 *
 * createBackoffMap: 登录失败退避表 (原有 API 与语义保持不变).
 *
 * 有界 Map: 每个 key 记 { n, until, last }. 条目数到 maxEntries 后:
 *   1. 已存在的 key 原地更新, 不受上限影响;
 *   2. 新 key 先清理 until <= now 且 idleMs 内无活动的条目;
 *   3. 仍满则拒绝插入新 key, 返回 false. 绝不清空整表, 已有退避的 until 不缩短.
 *
 * 时钟与退避公式由调用方注入, 便于用假时钟做溢出/恢复单元测试.
 */
function createDenyLogGate(opts) {
  const o = opts || {};
  const maxEntries = Number.isFinite(Number(o.maxEntries)) && Number(o.maxEntries) >= 1
    ? Math.floor(Number(o.maxEntries)) : 4096;
  const gapMs = o.gapMs === undefined
    ? 60 * 1000
    : (Number.isFinite(Number(o.gapMs)) && Number(o.gapMs) >= 0 ? Number(o.gapMs) : 60 * 1000);
  const clock = typeof o.now === 'function' ? o.now : Date.now;
  const map = new Map();

  function keyOf(user, rel) {
    return String(user == null ? '(本机)' : user).slice(0, 64) + '\u0000' + String(rel || '').slice(0, 240);
  }

  /** 返回 true 表示本次应写拒绝日志; false 表示在节流窗口内被抑制. */
  function shouldLog(user, rel) {
    const key = keyOf(user, rel);
    const now = clock();
    if (map.has(key)) {
      const last = map.get(key);
      if (now - last < gapMs) {
        map.delete(key);
        map.set(key, last);
        return false;
      }
      map.delete(key);
      map.set(key, now);
      return true;
    }
    if (map.size >= maxEntries) map.delete(map.keys().next().value);
    map.set(key, now);
    return true;
  }

  return { shouldLog, keyOf, size: () => map.size, maxEntries };
}

function createBackoffMap(opts) {
  const o = opts || {};
  const maxEntries = Math.max(1, Number(o.maxEntries) || 1000);
  const free = Math.max(0, Number(o.free) || 0);
  const idleMs = Math.max(0, Number(o.idleMs) || 0);
  const clock = typeof o.now === 'function' ? o.now : Date.now;
  const backoff = typeof o.backoff === 'function'
    ? o.backoff
    : (n) => (n > free ? Math.min(Number(o.maxMs) || 0, Number(o.baseMs) || 0) : 0);
  const map = new Map();

  function prune() {
    const now = clock();
    let removed = 0;
    for (const [k, rec] of map) {
      if (rec.until <= now && now - rec.last >= idleMs) {
        map.delete(k);
        removed++;
      }
    }
    return removed;
  }

  function waitMs(key) {
    const rec = map.get(key);
    if (!rec) return 0;
    const wait = rec.until - clock();
    return wait > 0 ? wait : 0;
  }

  /** 记一次失败. 返回 true=已记录/已更新, false=表满且该 key 未被记录. */
  function note(key) {
    const k = String(key);
    let rec = map.get(k);
    if (!rec) {
      if (map.size >= maxEntries) {
        prune();
        if (map.size >= maxEntries) return false;
      }
      rec = { n: 0, until: 0, last: 0 };
      map.set(k, rec);
    }
    const now = clock();
    rec.n++;
    rec.last = now;
    const ms = backoff(rec.n, now);
    if (ms > 0) rec.until = now + ms;
    return true;
  }

  function clear(key) { map.delete(String(key)); }

  return { note, waitMs, clear, prune, size: () => map.size, maxEntries };
}

module.exports = { createDenyLogGate, createBackoffMap };
