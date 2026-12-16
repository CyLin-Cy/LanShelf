'use strict';

/**
 * 服务生命周期 (server-lifecycle).
 *
 * T-20261216-08 提取: 优雅关闭与排空的状态与流程 (draining / shutdownStarted / DRAIN_MAX_MS / beginShutdown),
 * 从 server.js 的 beginShutdown 逐语句迁出. 只负责状态与流程, 不读取 server.js 的私有全局:
 * SSE 连接集合与关闭函数, ffmpeg 句柄集合, HTTP server, 退出前清理回调, 日志与退出函数全部注入.
 *
 * 与提取前等价: 幂等 (shutdownStarted), 退出码归一 (非有限 -> 0), finish 只执行一次并清硬上限定时器,
 * 退出前清理与日志失败被吞, 顺序为 SSE 收尾 -> abort 运行中的 ffmpeg -> server.close -> closeIdleConnections
 * -> 硬上限定时器 closeAllConnections + finish('timeout'); 任何同步异常走 finish('error').
 * 退出码与日志文案 (开始优雅关闭 / 优雅关闭结束 / 优雅关闭过程出错) 未改变.
 */

/**
 * @param {object} deps
 * @param {function} deps.log            (...args) => void 业务日志
 * @param {function} deps.diag           (...args) => void 诊断日志
 * @param {function} deps.getServer      () => http.Server (延迟取, 创建时 server 可能尚未赋值)
 * @param {function} deps.getSyncClients () => Set 当前 SSE 客户端
 * @param {function} deps.closeSyncClient (client, reason, endRes) => void
 * @param {function} deps.getPlayAborts  () => Map key -> { cancelled, abort }
 * @param {function} deps.onBeforeExit   (reason, how, code) => void 退出前清理 (sweepOwnCacheTmps 等), 抛错由本模块吞掉并记日志
 * @param {function} deps.exit           (code) => never 进程退出函数, 默认 process.exit
 * @param {number}   [deps.drainMaxMs]   排空硬上限毫秒数 (下限 100), 默认 3000
 */
function createServerLifecycle(deps) {
  const d = deps || {};
  const log = d.log;
  const diag = d.diag;
  const getServer = d.getServer;
  const getSyncClients = d.getSyncClients;
  const closeSyncClient = d.closeSyncClient;
  const getPlayAborts = d.getPlayAborts;
  const onBeforeExit = typeof d.onBeforeExit === 'function' ? d.onBeforeExit : () => {};
  const exit = typeof d.exit === 'function' ? d.exit : (code) => process.exit(code);
  for (const [name, fn] of Object.entries({ log, diag, getServer, getSyncClients, closeSyncClient, getPlayAborts })) {
    if (typeof fn !== 'function') throw new TypeError(`createServerLifecycle: 缺少依赖 ${name}`);
  }
  const DRAIN_MAX_MS = Math.max(100, Number(d.drainMaxMs === undefined ? 3000 : d.drainMaxMs));
  let draining = false;
  let shutdownStarted = false;

  /** 是否处于排空期: handle() 最前面据此对新请求回 503 + Connection: close + code=draining. */
  function isDraining() { return draining; }

  function beginShutdown(reason, exitCode) {
    if (shutdownStarted) return;
    shutdownStarted = true;
    draining = true;
    const code = Number.isFinite(Number(exitCode)) ? Number(exitCode) : 0;
    let timer = null;
    let exited = false;
    const finish = (how) => {
      if (exited) return;
      exited = true;
      if (timer) { clearTimeout(timer); timer = null; }
      /* 退出前精确清掉本次进程写的缓存半成品 (带本进程 pid 的缩略图/转封装 .tmp + 字幕半成品).
         被占用删不掉的留给下次启动. 清理或日志失败不拦退出. */
      try {
        onBeforeExit(reason, how, code);
      } catch (e) { try { log('关闭时清理半成品出错:', e && e.message ? e.message : e); } catch { /* ignore */ } }
      try { log(`优雅关闭结束 (${reason}/${how}), 退出码 ${code}`); } catch { /* ignore */ }
      exit(code);
    };
    try { log(`开始优雅关闭 (${reason}), 退出码 ${code}, 最长等待 ${DRAIN_MAX_MS}ms`); } catch { /* ignore */ }
    try { diag(`shutdown begin reason=${reason} exitCode=${code} drainMaxMs=${DRAIN_MAX_MS}`); } catch { /* ignore */ }
    try {
      // 2. SSE 客户端: 先收掉 (清心跳定时器 + 关闭连接)
      for (const client of [...getSyncClients()]) {
        try { closeSyncClient(client, 'shutdown', true); } catch { /* ignore */ }
      }
      // 6. 正在跑的 ffmpeg
      for (const tok of [...getPlayAborts().values()]) {
        try {
          tok.cancelled = '服务正在关闭';
          if (tok.abort) tok.abort('服务正在关闭');
        } catch { /* ignore */ }
      }
      // 3. 停止接受新连接
      const server = getServer();
      server.close(() => finish('drained'));
      // 4. 放掉空闲的 keep-alive 连接
      if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
      // 5. 硬上限
      timer = setTimeout(() => {
        try {
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        } catch { /* ignore */ }
        finish('timeout');
      }, DRAIN_MAX_MS);
    } catch (e) {
      try { log('优雅关闭过程出错, 直接退出:', e && e.message ? e.message : e); } catch { /* ignore */ }
      finish('error');
    }
  }

  return { DRAIN_MAX_MS, isDraining, beginShutdown };
}

module.exports = { createServerLifecycle };
