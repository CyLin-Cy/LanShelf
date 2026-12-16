# T-20261216-07 验收结论

任务编号: T-20261216-07

结论: [PASS] 接受

复核人: verifier-09 (独立验收者, 只读角色)

复核时间: 2026-12-16 04:56 +08:00 (UTC 2026-12-15T20:56Z)

基线: HEAD 31a868ac8de8fe072814944dac3ad7edd1f47d76, 工作区未提交; 本任务改动未暂存 (git diff --cached 为空).

## 1. 结论摘要

- `src/task-registry.js` 只依赖内置 `path`, 日志/任务键/相对路径/并发数全部注入, 不读取 `server.js` 私有全局. `[读码][实测]`
- 与提取前快照 `backup/rollback-T-20261216-07/server.js` 做全量 diff: `server.js` 仅新增 require, `taskRegistry` 创建与解构, 两个同名薄转发, 删除 10 份内联状态与函数实现 (替换为说明注释), 修改 4 处调用点; 业务与媒体逻辑未动. `[读码]`
- 10 个迁出函数与快照做去注释, 归一化空白后的机械逐字符比较: 全部一致, 5 个常量值一致. `[实测]`
- 六份状态容器 (`inFlight`/`playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort`) 由模块返回同一引用, `server.js` 解构后各调用点读写同一容器; 由真实临时实例 HTTP 探针实测确认. `[实测]`
- 报告声称的全部回归数字复现: taskregistry 76/0, runall 7/7, transcodecheck 131/0, playcancel 19/0, dpcheck 109/0, capcheck 26/0, cachecheck 98/0, admcheck 66/0, admsec 212/0, synclive 120/0, shutdowncheck 46/0, docacheck 36/0, trayhealthcheck 36/0, refusecard 88/0, statscheck 30/0, runall --only=doc 6/6, git diff --check 退出 0. `[实测]`
- 报告提到的首次提取后 `genActive`/`playActive` 未定义导致实例启动失败与 dpcheck 1 条失败: 当前代码无残留直接引用, 实例正常启动, dpcheck 109/0, 探针期间临时实例日志无 ReferenceError. `[读码][实测]`
- 真实数据: 运行前后 `logs/admin-audit.log` 仍 18212 字节, mtimeUtc 2026-12-15T18:06:59.1923279Z, SHA-256 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C; 真实 `config/` 8 个文件长度与 mtime 未变; PID 10724 与 16420 全程存活且未被触碰. `[实测]`
- 无阻断缺陷, 无需修订. 非阻断观察见第 6 节.

## 2. 复核依据: 读码与差异

### 2.1 改动范围

- `git rev-parse HEAD` = 31a868ac8de8fe072814944dac3ad7edd1f47d76; `git diff --cached --stat` 无输出. `[实测]`
- `backup/rollback-T-20261216-07/` 快照哈希与 MANIFEST.json 及 brief 一致: `[实测]`
  - server.js: FB21BDF5CC1B82CE86DFBF4D1D43005BF591F4771571A9454C949586874DE8A1, 759434 字节.
  - test__runall.mjs: A795E028182844E21CCEB5D2E97A84E41FD8674D37F43F2150083F0A208B2BCD, 46915 字节.
  - docs__current__ARCHITECTURE.md: 0B0962272A3FA5CC99AB42F4FDBE74995776D414F077FFF93745D517064CB899, 10236 字节.
  - docs__current__CONFLICTS.md: 68B091A9010499BAD9FF2983416569649419047674C5EC75DB74C1B3EAE40E98, 17401 字节.
  - MANIFEST.json: 8BD1601C55371CDE1FE388BB67689339E8F8C6153AB5C333BC53AE9E5F89138C, 1412 字节.
- 当前交付哈希: `[实测]`
  - server.js 1B2954C9E240070BF8E781942FFD3BD760FB85BCEB1108BA945A35B87A00102E, 749643 字节.
  - test/runall.mjs 5E6EEC302CAA23B4F7435F69EE78C098DFBB1C8F7EEB2E87E6AC0A688C2E91E7, 47231 字节.
  - docs/current/ARCHITECTURE.md E0D2C52C81FA508EADA529E433E4320F6EC9EC7C3312D9B23063849DBB427F13, 11678 字节.
  - docs/current/CONFLICTS.md ED11E162D3E02683B44D80C0BD8D569A12B14E323BBCB5D616B31027A31BD85F, 18854 字节.
  - src/task-registry.js A6921B0A51E2A600521734DB4445C5F7AD1ACDC68F89D4246F30BB4E1EE5CA32, 11728 字节.
  - test/taskregistry.mjs 1DCADBF143753E07283837DE20423DD4FBC7F846ADAD996E7F7C0684435C1479, 20247 字节.
- 与快照的差异 (git diff --no-index, 共 327 行 diff): `[读码]`
  - server.js: 顶部新增 `require('./src/task-registry')`; 在 `createCachePolicy` 之后新增 `taskRegistry = createTaskRegistry({...})` 与解构; 新增 `notePlayDone`/`playJobsSnapshot` 两个同名薄转发; 删除内联 `genQueue`/`genActive`/`inFlight`/`GEN_QUEUE_MAX`/`withGenSlot`/`pump`/`playQueue`/`playActive`/`PLAY_QUEUE_MAX`/`withPlaySlot`/`pumpPlay` 与 `playJobs`/`playProg`/`playLoss`/`playDone`/`PLAY_DONE_MAX`/`notePlayDone`/`playJobsSnapshot`/`PLAY_JOB_TTL_MS`/`PLAY_ERR_TTL_MS`/`playQueueInfo`/`runningBlocking`/`findPlayJob`/`cancelPlayJob`/`playAbort`, 原位置保留说明注释; 调用点只改 4 处: `playStatus` 起任务日志的排队数, `playStatus` 的 `waiting` 兜底判据, `/api/stats` 的 `playQueue`, `/api/config` 的 `queues`. 其余行未动.
  - test/runall.mjs: 只新增 `taskregistry` 登记一条 (`groupOnly: true`), 其余未动.
  - docs/current/ARCHITECTURE.md: 只在第 3 节追加 `src/task-registry.js` 一条说明, 其余未动.
  - docs/current/CONFLICTS.md: 只在文件末尾追加 "模块边界提取记录 (T-20261216-07)" M-4 表, C-01 至 C-21 与 M-1 至 M-3 未动.
  - 新增: src/task-registry.js, test/taskregistry.mjs, backup/rollback-T-20261216-07/.
- 任务窗口 (快照生成后 2026-12-15T20:29:00Z 起) 内被修改的文件: docs/work/T-20261216-06 的 manager-close.md/status.md (结案文档), backup MANIFEST.json, 本任务 brief.md, src/task-registry.js, server.js, test/taskregistry.mjs, test/runall.mjs, docs/current 两份, 本任务 report.md. `[实测]`
- brief 允许但本任务未改的既有测试: `test/playcancel.mjs`, `test/transcodecheck.mjs`, `test/p0fix.mjs`, `test/cachecheck.mjs` 的 mtime 分别为 20:09 至 20:12 之前的 T-06/T-05/T-02 窗口, 任务窗口内未改; 其余既有测试同样未改. 工作区内其他大量已修改/未跟踪文件属于 T-20261215-01/02 与 T-20261216-01 至 06 的既有未提交改动. `[实测]`

### 2.2 模块依赖与初始化顺序

- `src/task-registry.js` 全文 235 行. 唯一 `require` 是内置 `path`; 无 `process`, 无 `global`/`globalThis`, 无对 `server` 的引用; 函数体内只用注入的 `log`, `playTarget`, `toRel` 与注入并发数. `[读码][实测]` (探针 A 组)
- `createTaskRegistry(deps)` 在创建时只做: 读取依赖字段, 校验 3 个函数与 2 个有限数值 (不通过抛 `TypeError`), 创建 6 份容器与 2 个队列数组, 定义闭包函数并返回对象; 创建期间不调用 `log`/`playTarget`/`toRel`, 不调用 `pump`/`pumpPlay`. `[读码]`
- `server.js` 中 `GEN_CONCURRENCY = 3` (第 451 行), `PLAY_CONCURRENCY = Number(process.env.PLAY_CONCURRENCY || 1)` (第 452 行) 在 `taskRegistry` 创建 (第 4943 行) 之前已初始化; `log` (第 638 行), `toRel` (第 1421 行), `playTarget` (第 7080 行) 都是函数声明, 整个模块作用域提升; 注入的箭头包装在创建时不求值, 首次真正调用发生在服务运行后. 无 TDZ 或初始化顺序风险. `[读码]`
- 模块内无未定义引用或命名冲突: `path`, `Date`, `Math`, `Number`, `Object`, `Map`, `Set`, `Promise`, `Error`, `TypeError` 均为语言内建; 局部名 `log`/`playTarget`/`toRel`/`GEN_CONCURRENCY`/`PLAY_CONCURRENCY` 只作为闭包常量; `server.js` 中删除内联声明后 `PLAY_QUEUE_MAX`/`PLAY_JOB_TTL_MS`/`PLAY_ERR_TTL_MS`/`PLAY_DONE_MAX` 仅由解构提供, 不再重复声明. `[读码]`
- 模块导出的实例字段: 5 个上限常量, `GEN_CONCURRENCY`, `PLAY_CONCURRENCY`, `withGenSlot`, `withPlaySlot`, `playQueueInfo`, `runningBlocking`, `findPlayJob`, `cancelPlayJob`, `notePlayDone`, `playJobsSnapshot`, `countActiveConversions`, `getGenActive`, `getGenWaiting`, `getPlayActive`, `getPlayWaiting`, `queueCounts`, `inFlight`, `playJobs`, `playProg`, `playLoss`, `playDone`, `playAbort`; 模块级另导出 `createTaskRegistry` 与 5 个上限常量. `[读码]`

### 2.3 行为等价性 (逐条对照快照)

- 用独立脚本把快照中的内联函数与模块函数去注释, 归一化空白与标点间距后逐字符比较: `withGenSlot`, `pump`, `withPlaySlot`, `pumpPlay`, `notePlayDone`, `playJobsSnapshot`, `playQueueInfo`, `runningBlocking`, `findPlayJob`, `cancelPlayJob` 全部一致; `GEN_QUEUE_MAX=200`, `PLAY_QUEUE_MAX=20`, `PLAY_JOB_TTL_MS=5*60*1000`, `PLAY_ERR_TTL_MS=20*1000`, `PLAY_DONE_MAX=20` 一致. `[实测]` (15 通过 / 0 差异)
- 队列满判定 `queue.length >= MAX`, 拒绝文案 `缩略图任务排队过多,请稍后再试` / `转封装任务排队过多,请稍后再试`, 并发上限, FIFO `shift`, `Promise.resolve().then(job.fn).then(job.resolve, job.reject).finally(回减并继续泵送)`, 同步抛错转拒绝与同步返回值透传: 由注入桩探针逐项实测通过, 含 1 在跑 + 200 排队后第 201 个被拒且计数不变, 1 在跑 + 20 排队后第 21 个被拒且计数不变, 两队列互不占槽. `[实测]` (探针 B/C 组)
- `playJobsSnapshot`: 跳过 `cancelled`/`error`; 顶层键序 `jobs,queue,active,max`; 条目键序 `rel,background,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching`; 无进度时 `tier`/`pct` 为 `null`, `stage`/`speed` 为空串, 非数值进度同样回落; `seconds`/`idleSec` 缺 `startedAt`/`lastSeen` 时按代码回退, `watching` 以 5000ms 为界. `[实测]` (探针 D 组)
- `playQueueInfo`: 无 key 时仅 `queue,active,max`; 带 key 时追加 `waiting` 与从 0 起的 `ahead`; 仅当 key 在排队时附 `blocking = runningBlocking()`, 无进度时为 `null`. `runningBlocking` 跳过仍在 `playQueue` 的 key, 取 `playProg` 插入序第一个非排队 key, 字段 `rel,tier,stage,pct,speed,seconds`, 无记录时 `rel` 空串, `seconds` 0. `[实测]`
- `findPlayJob`: 先查本次键 `playTarget(abs, st, audioIdx, force)`, 再查 `!force` 键, 都无则返回 `{ t: 本次键, rec: null }`; 两键都有时按本次请求的 force 取对应键. `[实测]`
- `cancelPlayJob`: 无记录返回 `false` 不记日志; `rec.error` 记录原样返回 `false`, 不改 `cancelled`/`cancelFrom`/`cancelledAt`/`lastSeen`, 不调 abort, 不记日志; 正常取消写 `cancelled` (空 at 回落 `已取消转封装`), `cancelFrom` (缺省 `auto`), `cancelledAt`, `lastSeen`; 按找到的 `t.key` 取 `playAbort`, 置 `tok.cancelled` 同文案并调用 `tok.abort(rec.cancelled)`, abort 抛错被吞; 日志 `取消转封装:<basename>(<cancelled>)`; 无 abort 句柄也能取消; 重复取消会覆盖活动记录的取消字段 (与快照一致). `[实测]`
- `notePlayDone`: 字段序 `rel,name,ext,tier,stage,size,at`; `rel = toRel(abs)`, `name = path.basename(abs)`, `ext = path.extname(abs).toLowerCase()`, `stage || ''`, `size = Number(size) || 0`; 超过 20 条 `shift` 保留最近 20 条. `[实测]`
- `countActiveConversions`: 只数 `playJobs` 中未 `cancelled` 且未 `error` 的记录; 与 `cacheStat` 内联循环同口径. `[实测]`
- 队列现状引用: `taskRegistry.getPlayWaiting()` 为 `playQueue.length`, `getPlayActive()` 为 `playActive`, `queueCounts()` 返回 `{ thumbActive, thumbWaiting, playActive, playWaiting }`; `/api/stats` 的 `playQueue` 仍为 `{ queued, active }` 两键, `/api/config?full=1` 的 `queues` 仍为四键同序. 由真实临时实例实测. `[实测]` (探针 HTTP 组)

### 2.4 共享状态与调用点 (验收项 3)

- `server.js` 解构得到的 `inFlight`/`playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort` 就是模块闭包使用的同一对象, 不是副本. `[读码][实测]`
- 缩略图: `ensureThumb` 第 6957 行 `inFlight.get(inKey)`, 第 6960 行 `withGenSlot(...)`, 第 7005 行 `.finally(() => inFlight.delete(inKey))`, 第 7007 行 `inFlight.set(inKey, task)`; 与模块同一 `Map`. 真实实例 `/api/thumb` 12 次并发请求全部 200 并生成缓存, 期间 `/api/config` 观测到 `thumbActive` 为 1 (1 至 3 区间), 结束后 `/api/stats` 的 `inFlight` 回 0. `[读码][实测]`
- 转封装: `ensurePlayable` 第 7676 行 `inFlight.get(t.key)`, 第 7687 行 `playAbort.set(key, token)`, 第 7688 行 `withPlaySlot(..., t.key)` 回调内 `playProg.set(t.key, p)`, 第 7689 至 7693 行 `.finally` 删除 `inFlight`/`playProg`/`playAbort`, 第 7694 行 `inFlight.set(t.key, task)`; 均为模块容器. `[读码]`
- `convertPlayable` 第 7607 行调用 `notePlayDone` (命中 `server.js` 同名薄转发, 转发到 `taskRegistry.notePlayDone`), 第 7620 行 `playLoss.set(out, ...)`, 第 7623 行 `evictOldest(playLoss, 200)`; 均为模块容器. `[读码]`
- `beginShutdown` 第 13099 行 `for (const tok of [...playAbort.values()])` 使用模块 `playAbort`; 真实实例实测取消正在运行的 slowA 后 `playActive`/`inFlight`/`playProg` 全部归 0, 取消记录保留, 说明 abort 经模块 token 生效且 `.finally` 清理执行. `[读码][实测]`
- `/api/play/status` (playStatus) 内 `playJobs.get/delete/set`, `playProg.get`, `playQueueInfo(t.key)`, `runningBlocking()` 与模块状态一致; 实测 running slowA 期间 `/api/stats` 显示 `playJobs=2`, `playProg=1`, `inFlight=2`, `/api/play/jobs` 中 slowA 的 `tier=2`, `stage=视频重编码`, 排队中的 slowB 为 `tier/pct null`, `stage/speed` 空串, `/api/play/status` 对 slowB 返回 `waiting:true, ahead:0, blocking.rel=slowA`. `[实测]`
- `/api/play/done` 读到 `notePlayDone` 写入的事件 (`rel,name,ext,tier,stage,size,at` 齐全, `tier=0`, `size` 为数值); `/api/play/jobs` 在任务结束后不再列出该任务; 成功转好后 `/api/stats` 的 `inFlight`/`playProg`/`playQueue` 归 0; `playLoss` 使 `/api/play/status` 回 `ready:true, tier:0, lossy:false`. `[实测]`

## 3. 实际执行的命令与结果

全部命令在 `E:\LanShelf` 下执行, 外层同时设置 `LANSHELF_LOG_DIR=<我的临时目录>\logs` 与 `LOCALAPPDATA=<我的临时目录>\localappdata`, 被验收测试自带的临时目录设置保留不变. 证据强度均为 `[实测]`.

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| node test/taskregistry.mjs | 0 | 76 通过 / 0 失败 |
| node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry | 0 | SUMMARY 7/7 通过, 1m13s; p0fix 75, p0gate 54, p1lock 52, configstore 48, sessionstore 106, cachepolicy 103, taskregistry 76, 均 0 失败 |
| node test/transcodecheck.mjs | 0 | 通过 131 条, 失败 0 条 |
| node test/playcancel.mjs | 0 | 通过 19 条, 失败 0 条 |
| node test/dpcheck.mjs | 0 | 通过 109 条, 失败 0 条 |
| node test/capcheck.mjs | 0 | 通过 26 / 失败 0 |
| node test/cachecheck.mjs | 0 | 通过 98 条, 失败 0 条 |
| node test/admcheck.mjs | 0 | 66 通过 / 0 失败 |
| node test/admsec.mjs | 0 | 212 通过 / 0 失败 |
| node test/synclive.mjs | 0 | 通过 120 / 失败 0 |
| node test/shutdowncheck.mjs | 0 | 通过 46 条, 失败 0 条 |
| node test/fwlint.mjs | 0 | fwlint 343 文件, 零全角 (写本结论前) |
| node test/runall.mjs --only=doc | 0 | SUMMARY 6/6 通过, 4.2s |
| git diff --check | 0 | 无输出 |
| node test/docacheck.mjs (加跑) | 0 | 通过 36 条, 失败 0 条 |
| node test/trayhealthcheck.mjs (加跑) | 0 | 通过 36 条, 失败 0 条 |
| node test/refusecard.mjs (加跑) | 0 | 88 通过 / 0 失败 |
| node test/statscheck.mjs (加跑) | 0 | 通过 30 条, 失败 0 条 (复现报告 30/0) |
| node test/commentlint.mjs (加跑) | 1 | 扫描 108 个文件, 违规 5 处: public/index.html 两行 (3 处与 4 处), test/measure-q1.mjs 两处 (本机盘符路径与路径不存在), test/setcheck.mjs 1 处; 新文件 src/task-registry.js 与 test/taskregistry.mjs 零违规; 与基线 32 与报告 5 处一致, 非本任务引入 |

报告数字复现说明: statscheck 30/0, commentlint 5 处 / 108 文件, runall 7 项逐项数字均与 report.md 一致; fwlint 文件数为 343 (报告为 342), 属文档落盘后文件数递增, 与 CONFLICTS.md C-21 的说明一致, 不是缺陷.

写入本结论后的复跑 (同样隔离 env): `node test/fwlint.mjs` 退出 0, `[ok] fwlint 344 文件, 零全角`; `node test/runall.mjs --only=doc` 退出 0, `SUMMARY 6/6 通过, 总耗时 4.2s` (commentlint 违规 5 处, 基线 32; fwlint 344 文件零全角; versionlint 1.10.1 两处一致; themelint 10 项一致; partlint 3 项通过 0 违规; changeloglint 4 项通过 0 违规); `git diff --check` 退出 0. 文件数由 343 增至 344 是本次新增 verdict.md 所致. 复跑期间本结论自身曾出现 1 处全角顿号被 fwlint 拦下 (仅本结论文件, 产品与测试文件无违规), 已改为 ASCII 逗号后复跑通过. 复跑生成的 `%TEMP%\lanshelf-check\` 日志 (20-54-23, 20-54-36, 20-54-53, 20-55-05, 20-55-17, 20-55-27), 本结论的临时目录与两次 runall 日志 (20-45-13, 20-48-12) 均已删除. `[实测]`

### 3.1 独立探针 (放在系统临时目录, 结束后清理)

- 探针 1 `probe-unit.cjs`: 直接加载 `src/task-registry.js` 用注入桩验证. 结果 96 通过 / 0 失败, 退出码 0. 覆盖: 仅 require `path`; 缺依赖/非有限并发/字符串并发/非函数依赖均抛 `TypeError`; 两队列并发/FIFO/上限拒绝文案/拒绝不占计数/同步抛错与同步返回值/异步拒绝; 两队列独立; `queueCounts` 形状; 快照字段序/默认值/跳过取消与失败; `runningBlocking` 跳过排队 key 与空默认值; `findPlayJob` 双键优先级; `cancelPlayJob` 的 error 不改写/字段写入/token 与 abort/日志/异常吞/重复取消; `notePlayDone` 字段与 FIFO 20; `countActiveConversions`; 容器引用共享可见性. 说明: 首两次运行因探针自身未给提前 reject 的 Promise 挂 catch 而触发 Node 未处理拒绝退出, 修正探针后 96/0, 与被测代码无关. `[实测]`
- 探针 2 `probe-diff.cjs`: 快照与模块函数去注释归一化比较, 15 通过 / 0 差异, 退出码 0. `[实测]`
- 探针 3 `probe-http.cjs`: 复制当前 `server.js` 所在仓库直接启动真实临时实例, 使用我的临时目录下独立 `http-media`/`http-data`/`http-cache`/`http-logs`/`http-lapp`, 随机空闲端口, `PLAY_CONCURRENCY=1`, `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 指向临时目录; 用 ffmpeg 现造 4 个临时媒体文件; 通过 `/api/shutdown` (临时 local.token) 正常退出, 退出码 0, 未强杀. 结果 49 通过 / 0 失败, 退出码 0. 覆盖: `/api/stats` 与 `/api/config?full=1` 基线形状; 两个转封装任务 1 在跑 1 排队的实时观测 (`playQueue {queued:1,active:1}`, `queues {thumbActive:0,thumbWaiting:0,playActive:1,playWaiting:1}`, `caches.playJobs=2, playProg=1, inFlight=2`); `/api/play/jobs` 键序与实时进度; `/api/play/status` 对排队任务回 `waiting/ahead/blocking`; 取消排队任务与取消运行任务 (`stopped:true`, `cancelledFrom:page`, 取消原因文案); `/api/play/ack` 清除; abort 后 `playActive 0 / inFlight 0 / playProg 0`; 成功转封装后 `/api/play/done` 事件字段与 `since` 过滤; `/api/thumb` 12 并发全部 200 且观测到 `thumbActive`; 临时日志含 `开始后台转封装:slowA.mkv`, `取消转封装:slowB.mkv(你在网页取消了这次的转封装)`, `取消转封装:slowA.mkv(你在网页取消了这次的转码)`, `已转成可播放的 MP4:small.mkv`, 且无 `ReferenceError`/`is not defined`. 说明: 探针首版有 4 条断言基于错误预期 (未等 ffmpeg 输出首条进度即要求 `playProg>=1`; 对 `/api/play/status` 未带 `start:false` 的只读语义理解有误; 误以为取消/ack 会把排队项从 FIFO 移除), 逐项对照快照源码确认预期错误后修正探针断言, 最终 49/0; 其中最后一项另记入第 6 节 D4. `[实测]`
- 探针运行后 `Get-Process node` 仅剩原有 PID 10724 与 16420, 我的临时 server 已退出. `[实测]`

## 4. 真实数据状态 (运行前后)

| 真实 logs 文件 | 运行前长度 / mtimeUtc | 运行后长度 / mtimeUtc | 判定 |
| --- | --- | --- | --- |
| logs/admin-audit.log | 18212 / 2026-12-15T18:06:59.1923279Z | 18212 / 2026-12-15T18:06:59.1923279Z | 未变; 运行前后 SHA-256 均为 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C |
| logs/server.diag.log | 175266 / 2026-12-15T02:11:02.0931958Z | 175266 / 2026-12-15T02:11:02.0931958Z | 未变 (被原服务进程占用, 未做哈希读取) |
| logs/server.err.log | 0 / 2026-12-15T02:08:33.0859056Z | 0 / 2026-12-15T02:08:33.0859056Z | 未变 |
| logs/tray.log | 131826 / 2026-12-15T02:08:34.2199869Z | 131826 / 2026-12-15T02:08:34.2199869Z | 未变; SHA-256 B8EAED45F06A3B7E268B5881A9102B21D95B73A38D59BE188745F4BC16721717 |
| logs/server.out.log | 105881 / 2026-12-15T20:24:16.2192649Z | 108549 / 2026-12-15T20:53:16.5066202Z | 增长 2668 字节, 新增 58 行, 逐行核对全部匹配 `[YYYY-MM-DD HH:MM:SS] GET 200 /api/stats <n>ms`, 时间 04:24:46 至 04:53:16 (+08:00), 与原有 PID 16420 每 30 秒轮询节奏一致, 非验收写入 |

- 我的临时目录: `C:\Users\CyLin\AppData\Local\Temp\verifier09-ce781feb` (LANSHELF_LOG_DIR 与 LOCALAPPDATA 均指向其子目录), 内含探针脚本, 命令输出记录与临时 server 的独立目录; 结案前整体删除. runall 自身的检查日志写入 `%TEMP%\lanshelf-check\` (我两次运行生成的 check-2026-12-15T20-45-13.log 与 check-2026-12-15T20-48-12.log 一并删除); 其余测试自带临时目录由测试自身创建与清理. `[实测]`
- 真实 `config/` 8 个文件 (admin.json, admin-secret.key, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 长度与 mtimeUtc 全程未变 (mtime 为 2026-12-12 至 2026-12-14). 未写入任何凭据. `[实测]`
- PID 10724 与 16420 运行前后均存活, 未被停止或重启. `[实测]`
- 未执行 `git add`/`git commit`/`git push`. 仓库内唯一写入是本结论文件. `[实测]`

## 5. 验收标准逐项对照 (brief.md 1 至 7)

1. 模块边界与依赖注入: 满足. 见 2.2. `[读码][实测]`
2. `server.js` 委托与行为等价: 满足. 见 2.1, 2.3, 2.4. `[读码][实测]`
3. `test/taskregistry.mjs` 纯单元覆盖: 满足. 13 组 76 条, 注入桩, 不启动服务, 不碰真实目录; 覆盖 brief 列出的队列, 容器, 快照, 取消与完成事件项; 真实实例 HTTP 行为由既有套件与本验收探针补足. `[读码][实测]`
4. 既有行为回归: 满足. 见第 3 节, 全部退出 0, 无放宽断言 (本任务未改既有测试). `[实测]`
5. `runall.mjs` 登记与 `commentlint`: 满足. `taskregistry` 为 `groupOnly: true`, 不进默认全量; commentlint 违规 5 处, 新文件零违规. `[读码][实测]`
6. 文档, 快照, 未提交, 未改真实数据: 满足. ARCHITECTURE 第 3 节新增条目与实现和实测一致 (注入项, 只 require `path`, 容器同一引用, 保留两个薄转发, 解构的常量与函数名, 访问器名, 并发数仍由 `server.js` 读取). CONFLICTS M-4 的符号清单, 测试数字与实测一致; 快照哈希与 MANIFEST 一致; 未提交; 真实数据未改. `[读码][实测]`
7. 独立验收者复核: 本结论 `[PASS] 接受`.

## 6. 发现的问题与观察 (均非阻断, 无需修订)

- D1 (观察, 非缺陷): `GEN_QUEUE_MAX` 现在只存在于 `src/task-registry.js` (模块级导出与实例字段), `server.js` 既未声明也未解构它. 当前 `server.js` 全文没有 `GEN_QUEUE_MAX` 的代码引用, 不产生运行时问题; brief 与 ARCHITECTURE 只要求 `PLAY_*` 常量在 `server.js` 可用, 描述准确. 后续若 `server.js` 需要该常量, 应从 `taskRegistry.GEN_QUEUE_MAX` 读取. `[读码]`
- D2 (观察, 非缺陷): `countActiveConversions` 已由模块导出并经单元探针验证, 但 `server.js` 的 `cacheStat` (第 5681 至 5685 行) 仍保留逐字相同的内联计数循环, 未改为调用模块方法. 两处口径一致, 当前无行为漂移; 属迁移范围的轻微重复, 可在后续清理时统一为 `taskRegistry.countActiveConversions()`. `[读码]`
- D3 (观察, 非缺陷): `src/task-registry.js` 顶部注释把 `GEN_CONCURRENCY`/`PLAY_CONCURRENCY` 列在 "承载" 清单里, 实际并发数是 `server.js` 读取后注入并由实例暴露; ARCHITECTURE.md 已准确写明注入关系. 属注释措辞, 不影响行为. `[读码]`
- D4 (既有行为记录, 非本任务引入): 取消或 ack 一个仍在排队的转封装任务时, 该任务的排队项不会被立即从 `playQueue` 移除, 要等当前运行任务结束或被 abort 后由 `pumpPlay` 出队; 期间 `/api/stats` 的 `playQueue.queued` 与 `/api/play/jobs` 的 `queue` 仍计入该已取消项. 提取前快照的 `withPlaySlot`/`pumpPlay`/`cancelPlayJob` 与 ack 路由就是这一行为, 模块逐字保留, 实测与快照一致; 仅登记供后续任务评估, 不要求本任务修订. `[读码][实测]`
- D5 (观察, 非缺陷): `commentlint` 退出码 1, 5 处违规全部位于既有文件 (`public/index.html`, `test/measure-q1.mjs`, `test/setcheck.mjs`), 新模块与新测试零违规, 符合 brief "不超过基线 32" 的要求. `[实测]`

## 7. 要求修订

无. 结论 `[PASS] 接受`, 建议管理者结案. 结案后可另行评估 D2 与 D4, 均不阻塞本任务.
