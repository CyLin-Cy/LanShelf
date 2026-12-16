# T-20261216-05 状态

任务编号: T-20261216-05

当前状态: passed

当前负责人: lead

已完成的交付: 新增 `src/cache-policy.js` (`createCachePolicy`, 只依赖内置 `fs/promises`, 依赖注入; 导出 `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与上限常量); `server.js` 同名薄转发, 常量解构引用, `PLAY_CACHE_MAX` 仍由 `server.js` 解析注入; `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs` 仅把 `sliceFn` 来源改为 `src/cache-policy.js`, 断言与参考实现不变; `test/cachepolicy.mjs` 103 通过 / 0 失败 (含 try/finally 清理); `runall` 登记 `cachepolicy` 为按需套件; `ARCHITECTURE.md` 与 `CONFLICTS.md` 追加 M-3; `report.md` 记录证据. 独立验收者 verifier-07 首轮因自身探针漏设 `LANSHELF_LOG_DIR` 向真实 `logs/admin-audit.log` 追加 2 行而退回; 管理者截回 18212 字节并恢复 mtime, 哈希与事件前 `C6E29767...A41C` 一致; verifier-07 二次只读复核 `[PASS]`.

未解决事项: `transcodecheck.mjs` 第 9 节被 P1-1 单实例锁拒绝 (68/1) 及多个既有测试未隔离日志目录, 转入 `T-20261216-06`. 原计划第 3 阶段剩余 `task-registry` 未开始; 自动清理调度与 `fmtBytes` 仍在 `server.js`. 既有 17 个 `open` 项未处理; 默认全量与浏览器组未复跑.

下一步: 管理者已结案 (`manager-close.md`). 下一任务 `T-20261216-06` 修复 transcodecheck 夹具与既有测试日志隔离; 之后 `task-registry`.

最后更新时间: 2026-12-16 04:15 +08:00
