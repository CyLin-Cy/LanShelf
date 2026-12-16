/* T-20261216-08 server-lifecycle 回归: 优雅关闭流程从 server.js 提取后行为等价.
 * 纯单元用注入桩 (日志, SSE 集合, ffmpeg 句柄, 假 server, 退出函数); 不启动真实服务.
 * 用法: node test/serverlifecycle.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/serverlifecycle.mjs)');
  process.exit(0);
}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createServerLifecycle } = require(path.join(ROOT, 'src', 'server-lifecycle.js'));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 构造一套可控桩: 记录调用顺序. server.close 默认异步回调 finish('drained'); 可配置为永不回调/抛错. */
function make(opt) {
  const o = opt || {};
  const calls = [];
  const logs = [], diags = [];
  const syncClients = new Set(o.clients || []);
  const playAborts = new Map(o.aborts || []);
  let closeCb = null;
  let closeCalls = 0, idleCalls = 0, allCalls = 0;
  const server = {
    close(cb) { closeCalls++; calls.push('server.close'); closeCb = cb; if (!o.neverDrain) setImmediate(() => cb()); if (o.closeThrows) throw new Error('close boom'); },
    closeIdleConnections() { idleCalls++; calls.push('server.closeIdleConnections'); },
    closeAllConnections() { allCalls++; calls.push('server.closeAllConnections'); },
  };
  const exits = [];
  let beforeExitCalls = 0;
  const lc = createServerLifecycle({
    log: (...a) => { logs.push(a.join(' ')); calls.push('log'); },
    diag: (...a) => { diags.push(a.join(' ')); calls.push('diag'); },
    getServer: () => { calls.push('getServer'); return server; },
    getSyncClients: () => { calls.push('getSyncClients'); return syncClients; },
    closeSyncClient: (client, reason, endRes) => { calls.push('closeSyncClient:' + client.id); if (o.closeClientThrows) throw new Error('close client boom'); },
    getPlayAborts: () => playAborts,
    onBeforeExit: (reason, how, code) => { beforeExitCalls++; calls.push('onBeforeExit'); if (o.beforeExitThrows) throw new Error('sweep boom'); },
    exit: (code) => { exits.push(code); calls.push('exit'); if (o.throwOnExit) throw new Error('exit boom'); },
    drainMaxMs: o.drainMaxMs === undefined ? 3000 : o.drainMaxMs,
  });
  return { lc, calls, logs, diags, exits, server, syncClients, playAborts, get closeCb() { return closeCb; }, get beforeExitCalls() { return beforeExitCalls; }, get closeCalls() { return closeCalls; }, get idleCalls() { return idleCalls; }, get allCalls() { return allCalls; } };
}

/* ---------- 1. 常量与初始状态 ---------- */
console.log('\n== 初始状态与 DRAIN_MAX_MS ==');
{
  const t = make({ drainMaxMs: 3000 });
  ok(t.lc.DRAIN_MAX_MS === 3000 && t.lc.isDraining() === false, 'DRAIN_MAX_MS=3000, 初始未排空');
  ok(make({ drainMaxMs: 50 }).lc.DRAIN_MAX_MS === 100 && make({ drainMaxMs: '400' }).lc.DRAIN_MAX_MS === 400, 'DRAIN_MAX_MS 下限 100, 可解析数字字符串');
  ok(Number.isNaN(make({ drainMaxMs: 'abc' }).lc.DRAIN_MAX_MS) && make({ drainMaxMs: 0 }).lc.DRAIN_MAX_MS === 100 && make({ drainMaxMs: -5 }).lc.DRAIN_MAX_MS === 100, 'DRAIN_MAX_MS 沿用 Math.max(100, Number(x)): 非数字为 NaN, 0/负数钳到 100');
  let err = null;
  try { createServerLifecycle({}); } catch (e) { err = e; }
  ok(err instanceof TypeError && /缺少依赖/.test(err.message), '缺依赖抛 TypeError', err && err.message);
}

/* ---------- 2. 正常关闭顺序与日志 ---------- */
console.log('\n== 正常关闭: 顺序, 日志, 退出码 ==');
{
  const c1 = { id: 'a' }, c2 = { id: 'b' };
  let aborted = [];
  const tok1 = { cancelled: '', abort: (why) => { aborted.push(why); } };
  const tok2 = { cancelled: '', abort: null };
  const t = make({ clients: [c1, c2], aborts: [['k1', tok1], ['k2', tok2]] });
  t.lc.beginShutdown('api/shutdown', 0);
  ok(t.lc.isDraining() === true, 'beginShutdown 后 isDraining() === true');
  await sleep(10);
  ok(t.exits.length === 1 && t.exits[0] === 0, 'server.close 回调后以退出码 0 退出一次', JSON.stringify(t.exits));
  const seq = t.calls.filter((c) => !['log', 'diag'].includes(c));
  ok(seq.indexOf('closeSyncClient:a') >= 0 && seq.indexOf('closeSyncClient:b') >= 0 && seq.indexOf('closeSyncClient:a') < seq.indexOf('getServer'), '先关全部 SSE 客户端, 再取 server', seq.join(' > '));
  ok(aborted.length === 1 && aborted[0] === '服务正在关闭' && tok1.cancelled === '服务正在关闭' && tok2.cancelled === '服务正在关闭', 'abort 正在跑的 ffmpeg: tok.cancelled 置文案, abort 收到同文案, 无 abort 句柄不抛错');
  ok(t.closeCalls === 1 && t.idleCalls === 1, 'server.close 与 closeIdleConnections 各一次');
  ok(t.beforeExitCalls === 1, '退出前清理回调执行一次');
  ok(t.logs.includes('开始优雅关闭 (api/shutdown), 退出码 0, 最长等待 3000ms'), '日志: 开始优雅关闭 (<reason>), 退出码 <code>, 最长等待 <ms>ms', t.logs[0]);
  ok(t.logs.includes('优雅关闭结束 (api/shutdown/drained), 退出码 0'), '日志: 优雅关闭结束 (<reason>/drained), 退出码 <code>', t.logs[t.logs.length - 1]);
  ok(t.diags.includes('shutdown begin reason=api/shutdown exitCode=0 drainMaxMs=3000'), '诊断: shutdown begin reason=... exitCode=... drainMaxMs=...', t.diags[0]);
  // 清理在"结束"日志之前, 结束日志在 exit 之前
  const iBefore = t.calls.indexOf('onBeforeExit'), iEnd = t.calls.lastIndexOf('log'), iExit = t.calls.indexOf('exit');
  ok(iBefore >= 0 && iBefore < iExit && iEnd < iExit, '顺序: 退出前清理 -> 优雅关闭结束日志 -> exit', t.calls.join(' > '));
  // 退出后 isDraining 保持 true
  ok(t.lc.isDraining() === true, '退出后 isDraining 保持 true');
}

/* ---------- 3. 幂等: 第二次 beginShutdown 无任何效果 ---------- */
console.log('\n== 幂等 ==');
{
  const t = make({});
  t.lc.beginShutdown('first', 0);
  await sleep(5);
  const callsAfterFirst = t.calls.length, exitsAfterFirst = t.exits.length;
  t.lc.beginShutdown('second', 9);
  t.lc.beginShutdown('third', 9);
  await sleep(10);
  ok(t.exits.length === exitsAfterFirst && t.exits.length === 1 && t.exits[0] === 0, '第二次/第三次调用不产生新的退出, 首次退出码保持');
  ok(t.calls.length === callsAfterFirst, '第二次调用不追加任何日志/关闭调用', `${callsAfterFirst} -> ${t.calls.length}`);
  ok(!t.logs.some((l) => /second|third/.test(l)), '第二次调用的 reason 不出现在日志');
}

/* ---------- 4. 退出码归一 ---------- */
console.log('\n== 退出码归一 ==');
{
  for (const [given, want] of [[3, 3], ['7', 7], [0, 0], [undefined, 0], [null, 0], ['abc', 0], [NaN, 0], [-1, -1], [2.5, 2.5]]) {
    const t = make({});
    t.lc.beginShutdown('r', given);
    await sleep(5);
    ok(t.exits.length === 1 && t.exits[0] === want, `exitCode ${String(given)} -> ${want}`, JSON.stringify(t.exits));
  }
}

/* ---------- 5. 活跃连接: 硬上限到点 closeAllConnections 并 finish('timeout') ---------- */
console.log('\n== 硬上限 timeout ==');
{
  const t = make({ neverDrain: true, drainMaxMs: 120 });
  t.lc.beginShutdown('slow', 0);
  await sleep(40);
  ok(t.exits.length === 0 && t.allCalls === 0, '硬上限前不退出, 不 closeAllConnections');
  ok(t.logs.some((l) => /最长等待 120ms/.test(l)), '日志写实际 DRAIN_MAX_MS');
  await sleep(150);
  ok(t.allCalls === 1 && t.exits.length === 1 && t.exits[0] === 0, '到点调用 closeAllConnections 并退出一次', JSON.stringify({ all: t.allCalls, exits: t.exits }));
  ok(t.logs.includes('优雅关闭结束 (slow/timeout), 退出码 0'), '日志: 优雅关闭结束 (slow/timeout), 退出码 0', t.logs[t.logs.length - 1]);
  // 超时后迟到的 server.close 回调不再触发第二次退出
  t.closeCb();
  ok(t.exits.length === 1 && t.beforeExitCalls === 1, '迟到的 drained 回调不再 finish (exited 幂等)');
  // 定时器已被清除: 再等也不会第二次退出
  await sleep(160);
  ok(t.exits.length === 1 && t.allCalls === 1, 'finish 清除定时器, 不再触发');
}

/* ---------- 6. 正常回调先到: 清定时器, 不 closeAllConnections ---------- */
console.log('\n== 正常 drained 先到 ==');
{
  const t = make({ drainMaxMs: 80 });
  t.lc.beginShutdown('fast', 0);
  await sleep(10);
  ok(t.exits.length === 1 && t.allCalls === 0, 'drained 后立即退出');
  await sleep(120);
  ok(t.exits.length === 1 && t.allCalls === 0, '清掉的硬上限定时器不再触发 closeAllConnections', JSON.stringify({ exits: t.exits, all: t.allCalls }));
  ok(t.logs.some((l) => l.includes('(fast/drained)')), '日志 drained');
}

/* ---------- 7. 退出前清理抛错/日志抛错不拦退出 ---------- */
console.log('\n== 清理与日志异常不拦退出 ==');
{
  const t = make({ beforeExitThrows: true });
  let threw = null;
  try { t.lc.beginShutdown('r', 0); } catch (e) { threw = e; }
  await sleep(10);
  ok(threw === null, 'beginShutdown 不向外抛错');
  ok(t.exits.length === 1 && t.exits[0] === 0, '清理抛错仍退出');
  ok(t.logs.some((l) => /^关闭时清理半成品出错: sweep boom$/.test(l)), '清理异常记日志 关闭时清理半成品出错: <msg>', t.logs.join(' | '));
  ok(t.logs.includes('优雅关闭结束 (r/drained), 退出码 0'), '仍写优雅关闭结束日志');
  ok(t.diags.length === 1, '清理中的 diag 抛错 (beforeExit 整体抛错) 被吞');
}

/* ---------- 8. SSE 客户端关闭抛错不影响后续步骤 ---------- */
console.log('\n== 单个客户端关闭抛错被吞 ==');
{
  const t = make({ clients: [{ id: 'x' }, { id: 'y' }], closeClientThrows: true });
  let threw = null;
  try { t.lc.beginShutdown('r', 0); } catch (e) { threw = e; }
  await sleep(10);
  ok(threw === null && t.exits.length === 1 && t.exits[0] === 0, 'closeSyncClient 抛错被吞, 仍正常关闭退出');
  ok(t.calls.filter((c) => c.startsWith('closeSyncClient:')).length === 2, '每个客户端都尝试关闭');
  ok(t.logs.some((l) => l.includes('(r/drained)')), '走 drained 而非 error');
}

/* ---------- 9. server.close 同步抛错: 走 finish('error') ---------- */
console.log('\n== server.close 同步抛错 ==');
{
  const t = make({ closeThrows: true });
  let threw = null;
  try { t.lc.beginShutdown('bad', 5); } catch (e) { threw = e; }
  ok(threw === null, 'beginShutdown 不向外抛错');
  ok(t.exits.length === 1 && t.exits[0] === 5, '走 finish(error) 仍以原退出码 5 退出', JSON.stringify(t.exits));
  ok(t.logs.includes('优雅关闭过程出错, 直接退出: close boom'), '日志: 优雅关闭过程出错, 直接退出: <msg>', t.logs.join(' | '));
  ok(t.logs.includes('优雅关闭结束 (bad/error), 退出码 5'), '日志: 优雅关闭结束 (bad/error), 退出码 5', t.logs[t.logs.length - 1]);
  ok(t.beforeExitCalls === 1, 'error 路径同样执行退出前清理');
  ok(t.idleCalls === 0 && t.allCalls === 0, '未再调用 closeIdleConnections / 定时器');
}

/* ---------- 10. exit 调用参数 ---------- */
console.log('\n== exit 调用 ==');
{
  const t = make({});
  t.lc.beginShutdown('r', 4);
  await sleep(5);
  ok(t.exits.length === 1 && t.exits[0] === 4 && t.calls.lastIndexOf('exit') === t.calls.length - 1, 'exit(code) 是最后一步且只调用一次', JSON.stringify(t.exits));
  const iExit = t.calls.indexOf('exit');
  ok(t.calls.slice(0, iExit).includes('onBeforeExit') && t.calls.slice(0, iExit).includes('log'), 'exit 之前已完成清理与结束日志');
}

/* ---------- 11. 空集合也能关闭 ---------- */
console.log('\n== 空集合 ==');
{
  const t = make({});
  t.lc.beginShutdown('', 0);
  await sleep(5);
  ok(t.exits.length === 1 && t.exits[0] === 0, '无 SSE 客户端与 ffmpeg 句柄也能正常关闭');
  ok(t.logs.includes('开始优雅关闭 (), 退出码 0, 最长等待 3000ms'), '空 reason 原样进入日志');
}

/* ---------- 12. 模块独立性 ---------- */
console.log('\n== 模块独立性 ==');
{
  const src = fs.readFileSync(path.join(ROOT, 'src', 'server-lifecycle.js'), 'utf8');
  const reqs = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  ok(reqs.length === 0, '模块零 require (不依赖 fs/crypto/server)', reqs.join(','));
  ok(!/require\(['"]\.\.\/server/.test(src), '模块不 require server.js');
  ok(!/^function (sweepOwnCacheTmps|syncCloseClient|log|diag)\b/m.test(src), '退出前清理/SSE 关闭/日志均非模块内定义, 由注入提供');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.includes("require('./src/server-lifecycle')") && srv.includes('createServerLifecycle({'), 'server.js 引用并创建 server-lifecycle');
  ok(!/^function beginShutdown\(/m.test(srv), 'server.js 不再定义 beginShutdown 实现');
  ok(!/^let draining = false;/m.test(srv) && !/^let shutdownStarted = false;/m.test(srv), 'draining/shutdownStarted 状态已移出 server.js');
  ok(/if \(isDraining\(\)\) \{/.test(srv) && !/if \(draining\) \{/.test(srv), 'handle() 改用 isDraining()');
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
