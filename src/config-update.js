'use strict';
/* Q-03 单进程字段级配置更新器.
   每个配置文件一个 updater: 串行执行 read-modify-write, 锁内只做同步草稿修改, 归一化,
   原子持久化与内存提交; 锁外耗时工作由调用方完成.
   依赖注入: getCurrent, normalize, persist, commit, log. 不 require 任何模块. */

function createConfigUpdater(deps) {
  const d = deps || {};
  for (const k of ['getCurrent', 'normalize', 'persist', 'commit']) {
    if (typeof d[k] !== 'function') throw new TypeError('config-updater missing ' + k);
  }
  const log = typeof d.log === 'function' ? d.log : () => {};
  let tail = Promise.resolve();
  let pending = 0;
  let active = 0;

  function update(mutator) {
    if (typeof mutator !== 'function') return Promise.reject(new TypeError('mutator must be a function'));
    pending++;
    const prev = tail;
    let release;
    tail = new Promise((r) => { release = r; });
    return (async () => {
      await prev.catch(() => {});
      active++;
      try {
        const cur = d.getCurrent();
        const before = d.normalize(cur);
        const draft = d.normalize(before);
        const mr = mutator(draft);
        if (mr && typeof mr.then === 'function') {
          throw new Error('config updater mutator must be synchronous');
        }
        if (mr && mr.skip) return { before, next: before, skipped: true };
        const next = d.normalize(draft);
        await d.persist(next);
        try { d.commit(next); }
        catch (e) {
          log('配置内存提交失败 (' + (d.label || 'config') + '): ' + ((e && e.message) || e));
          throw e;
        }
        return { before, next };
      } finally {
        active--;
        release();
        pending--;
      }
    })();
  }

  return { update, pending: () => pending, active: () => active };
}

module.exports = { createConfigUpdater };
