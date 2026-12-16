# T-20261216-08 员工报告

任务编号: T-20261216-08

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 4 阶段第一步, 提取服务端生命周期边界 `server-lifecycle` (优雅关闭状态与流程), 保持产品行为不变; 前端 boot 拆分与同步总线解耦不在本任务范围.

## 第 4 阶段评估结论 (本任务前置)

- `[实测]` `public/index.html` 1350647 字节, 总行数 22324, 非空行 21279; 主脚本为单一 IIFE (`(() => {` 起于第 42 行, 止于第 22320 行); `SP` 全局对象定义于 8787 行; `SP.sync` 引用 80 处; `document.getElementById`/`querySelector` 共 75 处; `SET_DOC` 判定位于 865 行, 全文 21 次出现, 去掉 1 处定义与 3 处块尾注释后为 17 处分支点 (其中 `if (SET_DOC` 11 处, `!SET_DOC` 5 处). 上述分支点计数经 verifier-10 复核修正.
- `[读码]` `bootShared / bootHome / bootSettings` 三个入口函数在 `public/index.html` 中**并不存在**; 启动序列是文件末尾的 `(async function init()` (22206 行) 加若干具名 IIFE (`bindGuardContinuity`, `bindMultiIntercept`, `spWire`, `init` 等), 状态与 DOM 强耦合.
- 结论: 前端 boot 拆分无法在本任务内保持行为等价, 强行拆分风险高于收益; 本轮只做服务端侧可安全等价提取的生命周期边界, 前端拆分与同步总线解耦另立任务评估 (见 `manager-close.md`).
- `[实测]` `server.js` 提取前 749643 字节, 总行数 13442, 非空行 12757, 420 个函数; 生命周期块 (`DRAIN_MAX_MS`/`draining`/`shutdownStarted`/`beginShutdown`) 位于 13066-13120 行, 依赖明确 (`syncClients`, `syncCloseClient`, `playAbort`, `server`, `sweepOwnCacheTmps`, `log`, `diag`, `fmtBytes`, `process.exit`), 是当前最可安全提取的边界.

## 修改文件

- 新增 `src/server-lifecycle.js`: `createServerLifecycle(deps)` 返回 `{ DRAIN_MAX_MS, isDraining, beginShutdown }`, 零 `require`.
- `server.js`: 顶部 require 并创建 `lifecycle` (注入 `log`, `diag`, `getServer`, `getSyncClients`, `closeSyncClient`, `getPlayAborts`, `onBeforeExit`, `exit`, `drainMaxMs`); 删除 `DRAIN_MAX_MS`/`draining`/`shutdownStarted` 与 `beginShutdown` 实现, 改为解构 `DRAIN_MAX_MS`/`isDraining`/`beginShutdown`; `handle()` 的排空判断 `if (draining)` 改为 `if (isDraining())`. 其余产品代码未改.
- 新增 `test/serverlifecycle.mjs`: 12 组, 61 通过 / 0 失败.
- `test/runall.mjs`: 只新增 `serverlifecycle` 登记 (`groupOnly: true`).
- `docs/current/ARCHITECTURE.md` 第 3 节与 `docs/current/CONFLICTS.md` 追加 M-5.
- `backup/rollback-T-20261216-08/`: 4 份快照, `MANIFEST.json`, `real-logs-before.txt`.
- 本任务 `brief.md`, `report.md`.

未改: `sweepOwnCacheTmps`, `syncCloseClient`, `syncClients`, `playAbort`, `EXC_EXIT_CODE`, 异常计数, `public/`, `tray.ps1`, `tools/`, `package.json`, 既有任何测试, 真实 `config/`, 真实日志, 真实缓存. 未执行 `git add`, `git commit`, `git push`.

## 实现要点

- 迁出状态: `DRAIN_MAX_MS` (下限 100, 默认 3000, 仍由 `process.env.DRAIN_MAX_MS` 决定), `draining`, `shutdownStarted` 移入模块闭包, 通过 `isDraining()` 暴露.
- `beginShutdown(reason, exitCode)` 逐语句等价: 幂等 (`shutdownStarted`), 退出码 `Number.isFinite(Number(exitCode)) ? Number(exitCode) : 0`, `finish(how)` 只执行一次并清硬上限定时器, 退出前经 `onBeforeExit` 执行 `sweepOwnCacheTmps` 并记 `关闭时清掉本次进程写的半成品 N 个 (X)` 与 diag `shutdown tmp sweep removed=N freed=M`, 清理或日志抛错被吞并记 `关闭时清理半成品出错: <msg>`, 记 `优雅关闭结束 (${reason}/${how}), 退出码 ${code}`, 然后 `exit(code)`.
- 顺序: SSE 客户端逐个 `closeSyncClient(client,'shutdown',true)` -> `playAbort.values()` 置 `tok.cancelled='服务正在关闭'` 并 `tok.abort(...)` -> `server.close(() => finish('drained'))` -> `server.closeIdleConnections()` -> `setTimeout(closeAllConnections + finish('timeout'), DRAIN_MAX_MS)`; 任一步同步抛错走 `finish('error')` 并记 `优雅关闭过程出错, 直接退出: <msg>`.
- `server.js` 侧 `getServer: () => server` 是延迟取值, 因为 `lifecycle` 创建在 `const server = http.createServer(...)` 之前; 调用 `beginShutdown` 时 `server` 已初始化.
- `handle()` 的 503 响应 (`Connection: close` 与 `{error:'服务正在关闭', code:'draining'}`) 未变, 只是判断改为调用 `isDraining()`.

## 实际执行的检查 [实测]

```text
node test/serverlifecycle.mjs
  61 通过 / 0 失败 (初始状态与 DRAIN_MAX_MS 钳制/正常关闭顺序与三条日志与诊断/幂等/退出码归一 9 组/硬上限 timeout 与迟到回调/drained 先到清定时器/清理与日志异常不拦退出/单客户端关闭抛错被吞/server.close 同步抛错走 error/exit 调用/空集合/模块独立性)
node test/runall.mjs --only=serverlifecycle
  SUMMARY 1/1 通过, 0.8s
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle
  p0fix 75/0; p0gate 54/0; p1lock 52/0; configstore 48/0; sessionstore 106/0; cachepolicy 103/0; taskregistry 76/0; serverlifecycle 61/0; SUMMARY 8/8 通过, 1m14s
node test/shutdowncheck.mjs     通过 46 条, 失败 0 条
node test/gracetailcheck.mjs    通过 33 条, 失败 0 条
node test/exccheck.mjs          通过 24 条, 失败 0 条
node test/transcodecheck.mjs    通过 131 条, 失败 0 条
node test/playcancel.mjs        通过 19 条, 失败 0 条
node test/admcheck.mjs          66 通过 / 0 失败
node test/admsec.mjs            212 通过 / 0 失败
node test/synclive.mjs          通过 120 / 失败 0
node test/cachecheck.mjs        98 通过 / 0 失败
node test/capcheck.mjs          通过 26 / 失败 0
node test/dpcheck.mjs           通过 109 条, 失败 0 条
node test/refusecard.mjs        88 通过 / 0 失败
node test/statscheck.mjs        通过 30 条, 失败 0 条
node test/docacheck.mjs         通过 36 条, 失败 0 条
node test/trayhealthcheck.mjs   通过 36 条, 失败 0 条
node test/fwlint.mjs            [ok] fwlint 349 文件, 零全角 (文件数随文档落盘递增, 以当次输出为准)
node test/commentlint.mjs       扫描 110 个文件, 违规 5 处 (基线 32, 新模块零违规)
node test/runall.mjs --only=doc SUMMARY 6/6 通过, 4.2s
git diff --check                退出 0, 无输出
```

- 真实 `logs/`: `admin-audit.log` 18212 字节 SHA-256 `C6E29767...A41C` 未变; `server.diag.log` 175266, `server.err.log` 0, `tray.log` 131826, `server.out.log` 108549 均未变; 真实 `config/` 未变; 仅 PID 10724 与 16420 存活.
- 修复过程: 首次运行 `test/serverlifecycle.mjs` 有两处断言与实现不一致 (`DRAIN_MAX_MS` 对 `'abc'` 实为 `NaN` 而非 100; `exit` 抛错会变成 `uncaughtException` 而非可捕获), 已按"与提取前表达式 `Math.max(100, Number(x))` 完全一致"的口径修正断言, 未改产品实现.

## 回滚方法

提取前快照在 `backup/rollback-T-20261216-08/` (`MANIFEST.json`, `server.js` 快照 SHA-256 `1B2954C9E240070BF8E781942FFD3BD760FB85BCEB1108BA945A35B87A00102E`). 回滚: 用快照覆盖 `server.js`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`; 删除 `src/server-lifecycle.js`, `test/serverlifecycle.mjs`; 校验 `server.js` 哈希回到快照值. 未对真实工作区执行回滚.

## 未解决事项与边界

- 第 4 阶段其余部分未开始: 前端 `bootShared / bootHome / bootSettings` 拆分 (评估结论: 当前 `public/index.html` 无此三函数, 需先做结构与状态归属设计), 同步总线脱离 DOM 与全局 `SP`, 托盘监督器从 WinForms UI 抽离, 删除旧兼容路径.
- `server.js` 由 749643 字节减至 748407 字节 (净减 1236 字节), 仍含大量业务与媒体逻辑; 生命周期提取只是第 4 阶段第一步.
- 既有 `CONFLICTS.md` 17 个 `open` 项未处理; 默认全量, 浏览器组未复跑.
- 任务状态与验收由独立验收者复核后由管理者结案.
