# T-20261216-07 任务包

状态: current

## 任务编号

T-20261216-07

## 目标

按 `LanShelf 分阶段整改计划` 第 3 阶段要求, 提取第四项模块边界 `task-registry` (任务注册与调度边界): 缩略图生成队列 (`genQueue`/`genActive`/`withGenSlot`/`pump`) 与播放转封装队列 (`playQueue`/`playActive`/`withPlaySlot`/`pumpPlay`), 以及播放任务登记表 (`inFlight` 按 key 共享的在途任务, `playJobs` 任务记录, `playProg` 进度, `playLoss` 产物损失标记, `playDone` 完成事件, `playAbort` 当前子进程句柄, 以及 `findPlayJob`/`cancelPlayJob`/`notePlayDone`/`playJobsSnapshot`/`playQueueInfo`/`runningBlocking`/`playStatus` 中的任务登记与查询部分). 产品行为保持不变. 完成后第 3 阶段四项模块边界全部提取.

## 背景摘要

T-20261216-03 `config-store`, T-20261216-04 `session-store`, T-20261216-05 `cache-policy` 已 [PASS] 结案; T-20261216-06 修复 transcodecheck 夹具与测试隔离. `docs/work/T-20261216-06/manager-close.md` 决定本任务. 原计划第 3 阶段最后一项为 `task-registry`.

## 允许修改的文件

- `src/task-registry.js` (新增, 本任务唯一新模块)
- `server.js` (任务注册/队列相关状态与函数迁出, 调用点做最小适配)
- `test/taskregistry.mjs` (新增回归)
- `test/runall.mjs` (只登记新回归)
- `test/playcancel.mjs`, `test/transcodecheck.mjs`, `test/p0fix.mjs`, `test/cachecheck.mjs` (仅当内部符号变化导致测试无法运行时的最小适配; 不得删除或放宽断言)
- `backup/rollback-T-20261216-07/` (只新增基线快照)
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (追加本任务记录, 不改 C-01 至 C-21, M-1 至 M-3)
- `docs/work/T-20261216-07/` (任务文档)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, 既有任务包, `public/`, `tray.ps1`, `tools/`, `package.json`, `README.md`, `test/README.md`, 其他既有测试.
- 真实 `config/`, 真实缓存, 真实日志, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改任何任务语义: 队列上限 (`GEN_QUEUE_MAX=200`, `PLAY_QUEUE_MAX=20`), 并发 (`GEN_CONCURRENCY`, `PLAY_CONCURRENCY`), 排队错误文案 (`缩略图任务排队过多,请稍后再试`, `转封装任务排队过多,请稍后再试`), 进度字段, 取消记录/负缓存 TTL (`PLAY_JOB_TTL_MS`, `PLAY_ERR_TTL_MS`), 完成事件上限 (`PLAY_DONE_MAX=20`), 日志文案, 响应字段.
- 不迁 `ensurePlayable`/`convertPlayable`/`playStatus`/`playTarget`/`playCacheHit`/`touchPlayCache`/`playReason`/`outPlayable` 等业务与媒体逻辑; 只迁任务注册与队列状态及其操作. `playStatus` 若留在 `server.js`, 其访问任务表的部分改为调用模块方法.
- 不提取新模块以外的东西; 不动 `public/`, `tray.ps1`, `tools/`, `package.json`.
- 不执行 `git add`, `git commit`, `git push`; 不改真实配置/缓存/日志; 不杀运行中进程; 不写入调试账号凭据.
- 既有测试断言不得放宽或减少.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` `server.js` 约 6053-6115 行: `genQueue=[]`, `genActive=0`, `inFlight=new Map()`, `GEN_QUEUE_MAX=200`, `withGenSlot(fn)` (队列满 reject 文案 `缩略图任务排队过多,请稍后再试`, push `{fn,resolve,reject}`, `pump()`), `pump()` (while genActive < GEN_CONCURRENCY && queue.length: shift, genActive++, Promise.resolve().then(job.fn).then(job.resolve,job.reject).finally(genActive--; pump())); `playQueue=[]`, `playActive=0`, `PLAY_QUEUE_MAX=20`, `withPlaySlot(fn,key)` (满 reject `转封装任务排队过多,请稍后再试`, push `{fn,resolve,reject,key}`, `pumpPlay()`), `pumpPlay()` 同构用 `PLAY_CONCURRENCY`.
- `[读码]` `GEN_CONCURRENCY` 约 450 行, `PLAY_CONCURRENCY` 约 451 行; 需确认定义值 (读当前文件).
- `[读码]` `inFlight` 同时被缩略图 (`ensureThumb`: `inFlight.get(inKey)` 共享, `.finally(() => inFlight.delete(inKey))`, `inFlight.set(inKey, task)`) 与转封装 (`ensurePlayable`: `inFlight.get(t.key)` 共享, `.finally` 删除, `inFlight.set(t.key, task)`) 共用一张表. 提取时需保持两种任务键互不冲突的现状 (缩略图键与播放键形态不同).
- `[读码]` 约 7721-8020 行: `playJobs=new Map()` (key -> `{startedAt,lastSeen,error,cancelled,rel,abs,audioIdx,force,failedAt,cancelFrom,cancelledAt,background?}`), `playProg=new Map()`, `playLoss=new Map()`, `playDone=[]`, `PLAY_DONE_MAX=20`, `notePlayDone(abs,tier,stage,size)` (push `{rel,name,ext,tier,stage,size,at}` 并 shift), `playJobsSnapshot()` (跳过 cancelled/error, 字段 rel/background/forced/audioIdx/tier/stage/pct/speed/seconds/idleSec/watching, 返回 `{jobs,queue,active,max}`), `PLAY_JOB_TTL_MS=5min`, `PLAY_ERR_TTL_MS=20s`, `playQueueInfo(key)` (`queue/active/max`, 可选 `waiting/ahead/blocking`), `runningBlocking()`, `playStatus(abs,st,audioIdx,opts)` 内多处直接 `playJobs.get/delete/set`, `playProg.get`, `playQueueInfo`, `findPlayJob(abs,st,audioIdx,force)` (强制键与普通键都试), `cancelPlayJob(abs,st,audioIdx,at,force,from)` (error 记录不改写, 写 cancelled/cancelFrom/cancelledAt/lastSeen, 读 `playAbort.get(t.key)` 置 `tok.cancelled` 并 `tok.abort(...)`, log `取消转封装:<name>(<cancelled>)`), `playAbort=new Map()`.
- `[读码]` 路由与函数引用: `playJobs` 在 `cacheStat` (5657 convActive 统计), `playStatus`, `findPlayJob`, `cancelPlayJob`, `playJobsSnapshot`, `/api/play/jobs`, `/api/play/done`, `/api/play/status`, `/api/play/cancel`, `/api/play` 等; `playProg` 在 `ensurePlayable` 回调 `playProg.set(t.key,p)` 与 `.finally` `playProg.delete(t.key)`, `playJobsSnapshot`, `runningBlocking`, `playStatus`; `playLoss` 在 `playStatus` 与转码完成处; `playDone` 在 `notePlayDone` 与 `/api/play/done`; `playAbort` 在 `ensurePlayable`, `cancelPlayJob`, `beginShutdown` 停 ffmpeg; `playQueue`/`playActive` 在 `playQueueInfo`, `playStatus` 的 `playQueue.length` 日志与 `playActive >= PLAY_CONCURRENCY` 判定, 状态接口.

## 验收标准

1. 新增 `src/task-registry.js` (CommonJS, 零第三方依赖或只用 Node 内置), 承载上述队列与任务登记状态及操作: 至少提供 `withGenSlot`, `withPlaySlot`, `playQueueInfo`, `runningBlocking`, `findPlayJob`, `cancelPlayJob`, `notePlayDone`, `playJobsSnapshot`, 以及对 `inFlight`/`playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort` 的读写方法; 依赖 (日志, 时间, 目标计算等) 注入; 模块不读取 `server.js` 私有全局.
2. `server.js` 中相应状态与函数改为委托模块或解构引用, 调用点与常量名保持可用; 所有队列上限/并发/错误文案/字段/日志/清理时机与提取前一致.
3. 新增 `test/taskregistry.mjs`: 纯单元 (注入桩) 覆盖队列上限拒绝文案, 并发上限, FIFO, pump 完成后回减并继续; `inFlight` 共享/删除; `playJobs` 创建/读取/删除/TTL; `playProg` 进度; `playLoss`; `playDone` 上限; `findPlayJob` 双键; `cancelPlayJob` 的 error 不改写/写字段/abort 调用/日志; `playJobsSnapshot` 字段; `playQueueInfo` waiting/ahead/blocking; `runningBlocking`; 真实临时实例 HTTP 行为对照或复用既有真实套件.
4. 既有行为回归全部通过: `transcodecheck` 131, `playcancel` (读数以实测为准), `p0fix` 75, `p0-gate` 54, `p1lock` 52, `configstore` 48, `sessionstore` 106, `cachepolicy` 103, `cachecheck` 98, `capcheck` 26, `admcheck` 66, `admsec` 212, `synclive` 120, `shutdowncheck` 46, `docacheck` 36, `trayhealthcheck` 36, `trimplan` 51, `admit` 21, `dpcheck` 109, `fwlint`, `runall --only=doc`, `git diff --check`. 若某既有测试需最小适配, 只改内部符号引用方式并保持断言.
5. `test/runall.mjs` 登记 `taskregistry` 为按需套件 (`groupOnly: true`), 不进默认全量; `commentlint` 违规不超过基线 32.
6. 更新 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 记录本任务; `backup/rollback-T-20261216-07/` 快照哈希可核对; 未提交, 未改真实数据.
7. 独立验收者复核 `[PASS]`.

## 检查命令

```text
node test/taskregistry.mjs
node test/transcodecheck.mjs
node test/playcancel.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/configstore.mjs
node test/sessionstore.mjs
node test/cachepolicy.mjs
node test/cachecheck.mjs
node test/capcheck.mjs
node test/admcheck.mjs
node test/admsec.mjs
node test/synclive.mjs
node test/shutdowncheck.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; `[读码]` 注明文件与符号; 不伪造通过.
- 报告记录迁出的符号, 注入依赖, 调用点改动, 既有测试改动点与理由, 回滚方法.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 工作区含 T-20261215-01/02, T-20261216-01/02/03/04/05/06 未提交改动; `server.js` 快照 SHA-256 `FB21BDF5CC1B82CE86DFBF4D1D43005BF591F4771571A9454C949586874DE8A1`; 快照在 `backup/rollback-T-20261216-07/`.
