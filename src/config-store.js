'use strict';

/**
 * 配置持久化基础设施 (config-store).
 *
 * 从 server.js 提取的第一项模块边界 (T-20261216-03): 只负责
 *   1) writeFileAtomic   先写 .tmp 再 rename 的原子替换, 失败清理并抛出;
 *   2) persistCfgOrThrow 把写盘失败包装成带 httpStatus/httpMessage 的错误并记录日志;
 *   3) sendCfgSaveError  把持久化错误转换成 HTTP 响应, 无 httpStatus 的错误原样抛出.
 *
 * 本模块不读取 server.js 的私有状态: 文件系统, 写盘成功后的广播回调, 日志输出都由
 * createConfigStore 的依赖注入传入. 归一化规则, 配置读取与内存缓存提交仍留在 server.js,
 * 本模块不改变任何配置语义.
 */

const nodeFs = require('fs');

/**
 * 创建配置持久化实例.
 * @param {object} [deps]
 * @param {object} [deps.fsImpl]   fs 兼容实现, 默认 Node 内置 fs. 测试可注入故障桩.
 * @param {function} [deps.onWritten]  写盘成功后调用 (file) => void, 即广播失效信号; 抛错只记日志.
 * @param {function} [deps.log]   日志输出 (msg) => void, 默认静默.
 * @returns {{writeFileAtomic: Function, persistCfgOrThrow: Function, sendCfgSaveError: Function}}
 */
function createConfigStore(deps) {
  const o = deps || {};
  const fsImpl = o.fsImpl || nodeFs;
  const onWritten = typeof o.onWritten === 'function' ? o.onWritten : null;
  const logFn = typeof o.log === 'function' ? o.log : () => {};

  /**
   * 配置文件一律"先写 .tmp 再改名": rename 在同一个卷上是原子替换,
   * 于是断电/被杀/磁盘满都不会留下写了一半的 JSON.
   * 写临时文件与改名任一步失败: 尽力清理 .tmp, 然后把错误抛给调用方.
   * 写盘成功后按文件查表广播失效信号; 广播失败不影响写盘主流程.
   */
  function writeFileAtomic(file, body) {
    const tmp = file + '.tmp';
    try {
      fsImpl.writeFileSync(tmp, body, 'utf8');
      fsImpl.renameSync(tmp, file);
    } catch (e) {
      try { fsImpl.unlinkSync(tmp); } catch (_) { /* 清理失败不覆盖原始错误 */ }
      throw e;
    }
    if (onWritten) {
      try { onWritten(file); } catch (e) { logFn(`sync commit error: ${e && e.message ? e.message : e}`); }
    }
  }

  /** 配置写盘失败统一抛出可公开的 500. 调用方必须在成功后提交内存. */
  function persistCfgOrThrow(label, writer, cfg) {
    try { writer(cfg); } catch (e) {
      const msg = `写入 ${label} 失败: ${e && e.message ? e.message : e}`;
      logFn(msg);
      const err = new Error(msg);
      err.httpStatus = 500;
      err.httpMessage = msg;
      throw err;
    }
  }

  /** 管理写路由的错误出口: 持久化错误转成 HTTP 响应, 其他错误原样抛给上层统一处理. */
  function sendCfgSaveError(res, e, sendError) {
    if (e && Number.isInteger(e.httpStatus)) return sendError(res, e.httpStatus, e.httpMessage || '配置写入失败');
    throw e;
  }

  return { writeFileAtomic, persistCfgOrThrow, sendCfgSaveError };
}

module.exports = { createConfigStore };
