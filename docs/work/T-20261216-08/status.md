# T-20261216-08 状态

任务编号: T-20261216-08

当前状态: passed

当前负责人: lead

已完成的交付: 第 4 阶段前置评估 (前端 `public/index.html` 1350647 字节, 总行 22324, 非空行 21279, 单一 IIFE, `SP.sync` 80 处, DOM 查询 75 处, `SET_DOC` 21 次出现 17 处分支点, 无 `bootShared`/`bootHome`/`bootSettings` 三函数, 拆分风险高故本轮只做服务端侧); 新增 `src/server-lifecycle.js` (`createServerLifecycle`, 零 require, 注入 `log`/`diag`/`getServer`/`getSyncClients`/`closeSyncClient`/`getPlayAborts`/`onBeforeExit`/`exit`/`drainMaxMs`, 返回 `DRAIN_MAX_MS`/`isDraining`/`beginShutdown`); `server.js` 删除 `beginShutdown` 实现与 `draining`/`shutdownStarted` 状态, 改解构与 `isDraining()`, 退出前清理经 `onBeforeExit` 注入; 新增 `test/serverlifecycle.mjs` 61 通过 / 0 失败; `runall` 登记 `serverlifecycle` 为按需套件; `ARCHITECTURE.md` 与 `CONFLICTS.md` 追加 M-5; `report.md` 记录证据与回滚方法. 独立验收者 verifier-10 结论 `PASS`, 逐 token 等价比对成立, 边界值 11 组对拍相等, 0 阻断. 3 条建议级事项已处置: `DRAIN_MAX_MS` 保留并补说明, 测试标题与重复条件修正, `report.md` 前置评估数字按源码修正.

未解决事项: 第 4 阶段第 2 至 5 项未开始: 前端 boot 拆分 (需先做结构与状态归属设计), 同步总线脱离 DOM 与全局 `SP`, 托盘监督器抽离 (已立 `T-20261216-09`), 删旧兼容路径. 既有 `open` 项未处理; 默认全量与浏览器组未复跑.

下一步: 管理者已结案 (`manager-close.md`). 下一任务 `T-20261216-09` 处理托盘监督器从 WinForms UI 抽离.

最后更新时间: 2026-12-16 05:30 +08:00
