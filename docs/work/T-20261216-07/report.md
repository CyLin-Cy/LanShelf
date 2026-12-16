# T-20261216-07 员工报告

任务编号: T-20261216-07

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 3 阶段要求提取第四项模块边界 `task-registry`, 保持产品行为不变, 补齐回归并同步契约. 完成后第 3 阶段四项模块边界全部提取.

## 修改文件

- 新增 `src/task-registry.js`: `createTaskRegistry(deps)` 返回任务注册与调度实例, 只 require 内置 `path`.
- `server.js`: 顶部 require 并创建 `taskRegistry` (注入 `log`, `playTarget`, `toRel`, `genConcurrency: GEN_CONCURRENCY`, `playConcurrency: PLAY_CONCURRENCY`); 删除内联的 `genQueue`/`genActive`/`inFlight`/`playQueue`/`playActive`/`playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort` 声明与 `GEN_QUEUE_MAX`/`withGenSlot`/`pump`/`PLAY_QUEUE_MAX`/`withPlaySlot`/`pumpPlay`/`notePlayDone`/`playJobsSnapshot`/`playQueueInfo`/`runningBlocking`/`findPlayJob`/`cancelPlayJob`/`PLAY_JOB_TTL_MS`/`PLAY_ERR_TTL_MS`/`PLAY_DONE_MAX` 定义; 改为从 `taskRegistry` 解构 (六份状态容器是模块内同一份 Map/数组引用) 与 `notePlayDone`/`playJobsSnapshot` 两个同名薄转发; 4 处直接读队列状态的地方改为 `taskRegistry.getPlayWaiting()`/`getPlayActive()`/`queueCounts()`. 业务与媒体逻辑 (`ensurePlayable`, `convertPlayable`, `playStatus`, `playTarget`, `ensureThumb` 等) 未改.
- 新增 `test/taskregistry.mjs`: 13 组, 76 通过 / 0 失败.
- `test/runall.mjs`: 只新增 `taskregistry` 登记 (`groupOnly: true`).
- `docs/current/ARCHITECTURE.md` 第 3 节与 `docs/current/CONFLICTS.md` 追加 M-4 记录.
- `backup/rollback-T-20261216-07/`: 提取前 4 份快照与 `MANIFEST.json`.
- 本任务 `brief.md`, `report.md`.

未改: `public/`, `tray.ps1`, `tools/`, `package.json`, 既有任何测试文件, `src/config-store.js`, `src/session-store.js`, `src/cache-policy.js`, 真实 `config/`, 真实日志, 真实缓存. 未执行 `git add`, `git commit`, `git push`.

## 实现要点

- 迁出状态: 缩略图队列 `genQueue`/`genActive` 与 `GEN_QUEUE_MAX=200`, `withGenSlot`/`pump`; 转封装队列 `playQueue`/`playActive` 与 `PLAY_QUEUE_MAX=20`, `withPlaySlot`/`pumpPlay`; 在途任务共享表 `inFlight`; 转封装登记表 `playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort` 与 `PLAY_JOB_TTL_MS=5min`/`PLAY_ERR_TTL_MS=20s`/`PLAY_DONE_MAX=20`; 规则 `notePlayDone`/`playJobsSnapshot`/`playQueueInfo`/`runningBlocking`/`findPlayJob`/`cancelPlayJob`/`countActiveConversions`; 计数访问器 `getGenActive`/`getGenWaiting`/`getPlayActive`/`getPlayWaiting`/`queueCounts`.
- 注入依赖: `log`, `playTarget`, `toRel`, `genConcurrency`, `playConcurrency`; 缺依赖或非有限并发数抛 `TypeError` (新增防御). `GEN_CONCURRENCY=3` 与 `PLAY_CONCURRENCY=Number(process.env.PLAY_CONCURRENCY||1)` 仍在 `server.js` 读取后传入.
- `[读码]` 行为对照: 两个队列的拒绝文案 (`缩略图任务排队过多,请稍后再试`, `转封装任务排队过多,请稍后再试`), 满判定 (`queue.length >= MAX`), FIFO `shift`, `genActive++`/`playActive++`, `Promise.resolve().then(job.fn).then(resolve,reject).finally(回减; 再泵送)` 逐语句一致; `playJobsSnapshot` 跳过 cancelled/error 与字段顺序 `rel,background,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching`; `playQueueInfo` 的 `queue/active/max` 与可选 `waiting/ahead(从 0 起)/blocking`; `runningBlocking` 跳过仍在排队的 key, 字段 `rel,tier,stage,pct,speed,seconds`; `findPlayJob` 先本次键后另一键; `cancelPlayJob` error 记录不改写, 写 `cancelled/cancelFrom/cancelledAt/lastSeen`, `tok.cancelled` 同文案并 `tok.abort` (异常吞掉), 日志 `取消转封装:<name>(<cancelled>)`; `notePlayDone` 字段 `rel,name,ext,tier,stage,size,at` 与 FIFO 20 条.
- 兼容处理: `dpcheck.mjs` 结构钉子按 `server.js` 文本匹配 `function playJobsSnapshot()` 与 `function notePlayDone(`, 故 `server.js` 保留这两个同名薄转发函数, 其余函数直接解构. 首次提取后曾因 `genActive`/`genQueue`/`playActive`/`playQueue` 仍有 4 处直接引用导致实例启动 `ReferenceError` 与 `dpcheck` 1 条失败, 已全部改为访问器, 修复后复跑通过.

## 实际执行的检查 [实测]

```text
node test/taskregistry.mjs
  76 通过 / 0 失败 (常量/withGenSlot 并发 FIFO 与上限拒绝/同步异常与返回值/withPlaySlot 与 playQueueInfo 与上限拒绝/两队列独立/inFlight 共享/playJobs 等容器/notePlayDone 与上限/playJobsSnapshot/playQueueInfo 与 runningBlocking/findPlayJob 双键/cancelPlayJob)
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry
  p0fix 75/0; p0gate 54/0; p1lock 52/0; configstore 48/0; sessionstore 106/0; cachepolicy 103/0; taskregistry 76/0; SUMMARY 7/7 通过, 1m13s
node test/transcodecheck.mjs
  131 通过 / 0 失败 (含后台任务取消/强制键/显式重试/队列状态全部小节)
node test/playcancel.mjs (外层 LANSHELF_LOG_DIR 指向临时目录)
  19 通过 / 0 失败
node test/dpcheck.mjs        109 通过 / 0 失败
node test/capcheck.mjs       26 通过 / 0 失败
node test/cachecheck.mjs     98 通过 / 0 失败
node test/admcheck.mjs       66 通过 / 0 失败
node test/admsec.mjs         212 通过 / 0 失败
node test/synclive.mjs       120 通过 / 0 失败
node test/shutdowncheck.mjs  46 通过 / 0 失败
node test/docacheck.mjs      36 通过 / 0 失败
node test/trayhealthcheck.mjs 36 通过 / 0 失败
node test/refusecard.mjs     88 通过 / 0 失败
node test/statscheck.mjs     30 通过 / 0 失败
node test/fwlint.mjs         [ok] fwlint 342 文件, 零全角
node test/commentlint.mjs    扫描 108 个文件, 违规 5 处 (基线 32, src/task-registry.js 无新增违规)
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s
git diff --check             退出 0, 无输出
```

- 真实 `logs/` 在 transcodecheck/playcancel/docacheck/trayhealthcheck/refusecard/statscheck 等运行后: `admin-audit.log` 18212 字节 SHA-256 `C6E29767...A41C` 未变; `server.diag.log` 175266, `server.err.log` 0, `tray.log` 131826, `server.out.log` 105881 均未变; 仅 PID 10724 与 16420 存活. `%TEMP%` 无 `fb-transcode-*` 或本任务临时目录残留.

## 回滚方法

提取前快照在 `backup/rollback-T-20261216-07/` (`MANIFEST.json` 记录哈希, `server.js` 快照 SHA-256 `FB21BDF5CC1B82CE86DFBF4D1D43005BF591F4771571A9454C949586874DE8A1`). 回滚: 用快照覆盖 `server.js`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`; 删除 `src/task-registry.js`, `test/taskregistry.mjs`; 校验 `server.js` 哈希回到快照值. 未对真实工作区执行回滚.

## 未解决事项与边界

- 第 3 阶段四项模块边界 (`config-store`, `session-store`, `cache-policy`, `task-registry`) 至此全部提取完成; 但各模块之间仍通过 `server.js` 的注入与解构引用协作, `server.js` 仍含业务与媒体逻辑, 第 4 阶段架构重构 (服务端进一步拆分, 前端 boot 拆分, 同步总线脱离 DOM, 托盘监督器抽离, 删旧兼容路径) 尚未开始, 待另立任务评估.
- `GEN_CONCURRENCY`/`PLAY_CONCURRENCY` 仍在 `server.js` 定义并传入; `playQueueInfo` 等返回的并发数由注入值决定.
- 既有 `CONFLICTS.md` 17 个 `open` 项仍未处理; 默认全量, 浏览器组未复跑.
- 任务状态与验收由独立验收者复核后由管理者结案.
