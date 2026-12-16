# T-20261216-08 任务包

状态: current

## 任务编号

T-20261216-08

## 目标

按 `LanShelf 分阶段整改计划` 第 4 阶段第一步, 提取服务端生命周期边界 `server-lifecycle`: 优雅关闭状态与流程 (`draining` / `shutdownStarted` / `DRAIN_MAX_MS` / `beginShutdown`). 产品行为保持不变. 本任务不涉及前端 boot 拆分, 同步总线, 托盘监督器, 也不删旧兼容路径.

## 背景摘要

T-20261216-03/04/05/07 已提取 `config-store`, `session-store`, `cache-policy`, `task-registry` 四项模块边界并验收; T-20261216-06 修复测试夹具与隔离. `docs/work/T-20261216-07/manager-close.md` 决定本任务启动第 4 阶段评估与最小推进. 评估结论: 前端 `public/index.html` 单文件 1350647 字节 / 21279 行, 主脚本为单一 IIFE, `SP.sync` 引用 80 处, DOM 查询 75 处, 与 `bootShared/bootHome/bootSettings` 拆分耦合过深, 直接拆分风险高且无法在单任务内保持行为等价, 故本轮只做服务端侧可安全等价提取的生命周期边界; 前端拆分与同步总线解耦另立任务评估.

## 允许修改的文件

- `src/server-lifecycle.js` (新增)
- `server.js` (仅 `beginShutdown` / `draining` / `shutdownStarted` / `DRAIN_MAX_MS` 迁出与 `handle()` 的 draining 判断改调 `isDraining()`)
- `test/serverlifecycle.mjs` (新增)
- `test/runall.mjs` (只登记新回归)
- `backup/rollback-T-20261216-08/` (只新增基线快照)
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (追加本任务记录, 不改既有条目)
- `docs/work/T-20261216-08/` (任务文档)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, 既有任务包, `public/`, `tray.ps1`, `tools/`, `package.json`, `README.md`, 既有测试.
- 真实 `config/`, 真实缓存, 真实日志, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改关闭流程的任何语义: 幂等, 退出码归一 (非有限 -> 0), 顺序 (SSE 收尾 -> abort ffmpeg -> server.close -> closeIdleConnections -> 硬上限), `finish` 只执行一次并清定时器, 退出前清理与日志失败被吞, 日志文案 (`开始优雅关闭` / `优雅关闭结束` / `优雅关闭过程出错, 直接退出`), 诊断行文案, 503 `{error:'服务正在关闭', code:'draining'}` 与 `Connection: close`.
- 不改 `sweepOwnCacheTmps`, `syncCloseClient`, `syncClients`, `playAbort`, `EXC_EXIT_CODE`, 异常计数逻辑; 不拆前端; 不动 `public/`, `tray.ps1`, `tools/`, `package.json`.
- 不执行 `git add`, `git commit`, `git push`; 不改真实配置/缓存/日志; 不杀运行中进程; 不写调试凭据.
- 既有测试断言不得放宽或减少.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` 提取前 `server.js` 约 13066-13120 行: `DRAIN_MAX_MS = Math.max(100, Number(process.env.DRAIN_MAX_MS || 3000))`, `let draining = false`, `let shutdownStarted = false`, `beginShutdown(reason, exitCode)` 内含 `finish(how)` (清 timer, `sweepOwnCacheTmps()` 并记日志与 diag, 记 `优雅关闭结束 (${reason}/${how}), 退出码 ${code}`, `process.exit(code)`), 外层顺序 SSE 收尾 -> `playAbort.values()` 置 `cancelled='服务正在关闭'` 并 abort -> `server.close(() => finish('drained'))` -> `closeIdleConnections` -> `setTimeout(closeAllConnections + finish('timeout'), DRAIN_MAX_MS)`; 同步异常 `finish('error')`.
- `[读码]` `handle()` 开头 `if (draining) { res.setHeader('Connection','close'); return sendJson(res, 503, { error:'服务正在关闭', code:'draining' }); }`.
- `[读码]` 调用点: `/api/shutdown` 的 `res.on('finish', () => setImmediate(() => beginShutdown('api/shutdown', 0)))`; `noteServerError` 的 `beginShutdown('too-many-errors', EXC_EXIT_CODE)`; 日志/注释中提及 `DRAIN_MAX_MS` 与 `beginShutdown` 的位置不改语义.
- `[读码]` 既有测试观察点: `shutdowncheck.mjs` (46 条, 覆盖无令牌/错令牌/短令牌 403, GET 405, 正确令牌 200 后退出码 0, draining 期间 503 + `code=draining`, DRAIN_MAX_MS=400 硬上限退出, 异常过多走 beginShutdown 且退出码 3, SSE 收到 `{"reason":"shutdown"}` 帧), `gracetailcheck.mjs` (33 条, 关闭时清理本进程 `.tmp` 与 diag 行 `shutdown tmp sweep removed=N freed=M`), `exccheck.mjs` (24 条, EXC_EXIT_CODE), `channels.mjs`; 均通过 `spawn` 真实实例观察, 不直接引用 `beginShutdown` 符号.

## 验收标准

1. 新增 `src/server-lifecycle.js` (CommonJS, 零第三方依赖), 导出 `createServerLifecycle(deps)`, 返回 `{ DRAIN_MAX_MS, isDraining, beginShutdown }`; 依赖 (日志, 诊断, 取 server, 取 SSE 集合, 关 SSE, 取 ffmpeg 句柄集合, 退出前清理回调, 退出函数, drainMaxMs) 全部注入, 模块不读取 `server.js` 私有全局.
2. `server.js` 删除 `beginShutdown` 实现与 `draining`/`shutdownStarted` 状态, 改为创建 `lifecycle` 并解构 `DRAIN_MAX_MS`/`isDraining`/`beginShutdown`; `handle()` 的 draining 判断改调 `isDraining()`; 退出前清理经 `onBeforeExit` 注入 (仍调用 `sweepOwnCacheTmps` 并记同名日志与 diag).
3. 行为等价证据: 新增 `test/serverlifecycle.mjs` 覆盖初始状态与 `DRAIN_MAX_MS` 钳制, 正常关闭顺序与三条日志/诊断文案, 幂等, 退出码归一 (3/'7'/0/undefined/null/'abc'/NaN/-1/2.5), 硬上限 timeout 与迟到回调不重复退出, drained 先到清定时器, 清理/日志/单客户端关闭抛错被吞, `server.close` 同步抛错走 error, 空集合, 模块独立性.
4. 既有回归全部通过: `shutdowncheck` 46, `gracetailcheck` 33, `exccheck` 24, `transcodecheck` 131, `p0fix` 75, `p0-gate` 54, `p1lock` 52, `configstore` 48, `sessionstore` 106, `cachepolicy` 103, `taskregistry` 76, `admcheck` 66, `admsec` 212, `synclive` 120, `cachecheck` 98, `playcancel` 19, `capcheck` 26, `dpcheck` 109, `refusecard` 88, `statscheck` 30, `docacheck` 36, `trayhealthcheck` 36, `fwlint`, `runall --only=doc`, `git diff --check`.
5. `test/runall.mjs` 登记 `serverlifecycle` 为按需套件 (`groupOnly: true`); `commentlint` 违规不超过基线 32.
6. 更新 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md`; `backup/rollback-T-20261216-08/` 快照哈希可核对; 未提交, 未改真实数据.
7. 独立验收者复核 `[PASS]`.

## 检查命令

```text
node test/serverlifecycle.mjs
node test/shutdowncheck.mjs
node test/gracetailcheck.mjs
node test/exccheck.mjs
node test/transcodecheck.mjs
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle
node test/admcheck.mjs
node test/admsec.mjs
node test/synclive.mjs
node test/cachecheck.mjs
node test/playcancel.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; 真实 logs/ 与 config/ 运行前后对比.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `server.js` 快照 SHA-256 `1B2954C9E240070BF8E781942FFD3BD760FB85BCEB1108BA945A35B87A00102E` (749643 字节); 快照与真实日志基线在 `backup/rollback-T-20261216-08/`.
