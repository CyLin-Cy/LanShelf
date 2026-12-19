# T-20261218-11 Q-05 P1 收尾独立复验 (7f3cd4c9)

验收者: q05-p1-verifier (独立只读验收, 未改动产品源码, 测试, 配置; 未执行 git commit/push)

验收时间: 2026-12-20 04:26 +08:00 (Asia/Shanghai)

基线提交: 7f3cd4c9dfedf3c61b57a794172149da77d47409 (HEAD 为 f3eaf8d 文档续记; 7f3cd4c9..HEAD 仅改 docs/work/T-20261218-08/report.md 与 status.md, 无 src/server.js/test 差异; 验收时 git status 干净)

验收范围: 提交 7f3cd4c9 的 C1 (Q-05 P1 收尾 B1-B4 与 Q-09 A4); 不含完整 owner-generation 状态机, Q-06/Q-07/Q-10 剩余项.

验收结论: accepted with notes (接受, 有保留). B1-B4 四项代码与回归在本机独立实测通过, 保留意见集中在文档同步 (ARCHITECTURE.md 未随 P1 更新, CONFLICTS C-28 残留一条已过时的字幕早断描述) 与少量接口卫生项, 均不阻塞本提交接受.

写入范围: 仅本文件 `docs/work/T-20261218-11/verdict-p1.md`. 未覆盖 2026-12-19 的原始 `verdict.md`.

## 1. 逐项判定

| 项 | 内容 | 证据 | 结论 |
| --- | --- | --- | --- |
| B1-a | finish() 在 drained/timeout/error 三路输出 out 行 `关闭时任务计数 (<how>): {json}` 与 diag 行 `shutdown counts how=<how> {json}` | `[读码]` `src/server-lifecycle.js` `finish()` 在 `exited` 守卫与清 timer 之后, `onBeforeExit` 之前读取 `getTaskCounts()` 并分别 try/catch 写 log 与 diag. `[实测]` 直接 require 模块注入桩: 三路 (drained/timeout/error) 的 countsLog 与 countsDiag 各 1 条, 内容含注入快照 `{"queues":{"playActive":1,"thumbWaiting":2},"childHandles":0}`; timeout 走 100ms 硬上限, error 走 getServer 抛错. | PASS |
| B1-b | server.js getTaskCounts 装配内容 | `[读码]` `server.js` `createServerLifecycle` 注入 `getTaskCounts`: `queues: taskRegistry.queueCounts()` (thumbActive/thumbWaiting/playActive/playWaiting), `childHandles` 数, `childPids`, `subJobs`, `subWaiters`, `extSubJobs`, `inFlight`, `playJobs`, `playAbort`. `[实测]` 隔离实例 (临时 LANSHELF_DATA/CACHE/LOG_DIR, 端口 8931, SEARCH_ENGINE=auto) `/api/shutdown` 返回 200 后 exit 0, out 与 diag 各出现一条 drained 计数, 9 个字段全部为 0 或空数组. index 模式实例 (端口 8932) 同样输出全 0. | PASS |
| B1-c | evProc (Everything 助手) 登记 childHandles, 关闭时 abort 并等待真实退出, forceKill | `[读码]` `startEverything` 把 `evHandle` (exited/pid/exitPromise/abort/forceKill) 以 `everything#<seq>` 写入 childHandles; `markEvExited` 只在仍有该条目时删除并 resolve exitPromise; child exit 与对应 error 调用 markEvExited; `abort` 在 evProc===child 时走 `evInterrupt` 清队列并 kill, 否则直接 child.kill; `forceKill` 用 SIGKILL. `[实测]` auto 模式探针: out 行顺序为 `开始优雅关闭` -> `Everything 助手已停用:服务正在关闭` -> `关闭时任务计数 (drained)` (childHandles=0, childPids=[]) -> `优雅关闭结束 (drained)`; 助手 PID 18980 在服务退出后 Get-Process 查不到; 未出现硬上限或强制终止日志. | PASS |
| B1-d | readDriveVolumes 经 runChild 登记, 无 execFile 调用残留, 无 TDZ/ReferenceError | `[读码]` `readDriveVolumes` 改用 `runChild(POWERSHELL, [...], 'readDriveVolumes', 6000, { out: true })`, 成功解析卷标映射, 失败回空 Map; 全文件 grep `execFile(` 无调用点, 仅保留 execFileSync 调用与顶部 `execFile` 解构 (死导入, 见注释). `[读码]` 提升语义: `readDriveVolumes` 是函数声明, 调用时函数体内才解析 `POWERSHELL` (429 行, 早于定义) 与 `runChild`/`childHandles`/`childHandleSeq` (6381-6384 行, 顶层 const/let, 启动后已初始化); `readDriveVolumes` 仅在 `listDrives` -> `driveVolumes` 路径被调用 (启动与 /api/browse 之后), 不构成 TDZ. `[实测]` auto 与 index 两个隔离实例 `GET /api/browse` 均返回 200, dirs 为 7 个盘 (系统 (C:) 等 7 项, 含卷标), 随后正常关闭计数 childHandles=0. | PASS |
| B1-e | evScheduleRestart/startEverything 的 isDraining 守卫; 旧 exit 事件不误伤新助手 | `[读码]` `evScheduleRestart` 在 `searchEngineMode() === 'index'` 后增加 `if (isDraining()) return;`; `startEverything` 顶部同样增加 `isDraining()` 守卫; `child.on('exit')`/`child.on('error')` 仅当 `evProc === child` 时才 `evInterrupt`, 旧助手的退出/错误不会清掉新助手. `[实测]` 探针 auto 模式关闭日志只有一条 `Everything 助手已停用:服务正在关闭`, 之后无 `30 秒后重试启动助手` 与二次启动行; 源码 grep isDraining 命中 4609/4653 两处守卫. 旧助手替换场景为 `[读码]` 结论, 无专门用例. | PASS |
| B2-a | src/subtitle-grace.js 纯函数可注入时钟 | `[读码]` 模块零 require, 导出 `sweepSubtitleJobs(jobs, opts)` (注入 opts.now/graceMs/abort/log/logLine/reason) 与 `createGraceSweeper` (注入 now/jobs); 规则为 `now - rec.at < graceMs` 跳过, `waiters > 0` 跳过, 否则 abort 并计 1 条日志. | PASS |
| B2-b | server.js 默认值 3*60*1000 与 30s 扫及接线 | `[读码]` `SUB_GRACE_MS = 3 * 60 * 1000`, `SUB_SWEEP_MS = 30 * 1000`, `createGraceSweeper({ jobs: subJobs, graceMs: SUB_GRACE_MS, now: () => Date.now(), ...})`, `setInterval(() => subGraceSweeper.sweep(), SUB_SWEEP_MS).unref()`; 旧的 inline 条件已删除. | PASS |
| B2-c | test/subtitlegrace.mjs 真实断言 25/0 | `[读码]` 节 1 注入时钟验证 2:59.999 不中止, 3:00.000 恰好中止无等待者任务且日志 1 条, 有等待者 10 分钟不中止, 最后等待者离开后下一次清扫中止; 节 2 验证 rec.at 刷新延后; 节 3 源码断言生产默认与接线及 package 白名单; 节 4 用真实 attachSubtitleWaiter 集成, 两等待者过 3 分钟不中止, 第一个 cancel 立即 cancelled 且共享任务继续, 最后一个 cancel 才 abort 一次. `[实测]` `node test/subtitlegrace.mjs` exit 0, `subtitlegrace: 25 通过 / 0 失败`. | PASS |
| B3-a | prevMove 由 server.js 模块级变量迁入 task-registry | `[读码]` `server.js` 模块级 `let prevJob`/`let prevMoveReserved` 声明已删除 (grep 仅剩注释与 getter 对象字段名); `src/task-registry.js` 内部持有 `prevMoveReserved`/`prevMoveJob`, 导出 `prevMoveBusy/tryReservePrevMove/releasePrevMoveReserve/isPrevMoveReserved/setPrevMoveReserved/beginPrevMove/setPrevMoveJobError/getPrevMoveJob/prevMoveSnapshot`; `getThumbcacheRuntime`/`getThumbPostRuntime`/`setPrevJobError`/`setPrevMoveReserved` 均转发到 taskRegistry; `startPrevMove` 用 `beginPrevMove(job)` 登记, 拒绝时抛 code=prev_move_busy. | PASS |
| B3-b | 稳定错误码 prev_move_no_source / prev_move_busy / prev_move_no_space 经 sendError(...,code) 返回 | `[读码]` `sendError(res, status, msg, code)` 仅在 code 真值时为 body 加 `code` 字段, 其余调用点回包不变; `src/routes/thumbcache-post.js` 三处分别传 400/409/400 与对应 code; `test/q06routes.mjs` 的 mock sendError 补第 4 参并断言三者 code. `[实测]` `node test/q06routes.mjs` exit 0, 948/0; 独立隔离实例 POST `/api/thumbcache {action:'prevMove'}` (无旧位置) 返回 400 `{"error":"旧位置已经没有了","code":"prev_move_no_source"}`; 409 busy 与 400 no_space 由 q06routes 桩覆盖与 q05taskstate 真实并发 409 覆盖. | PASS |
| B3-c | beginPrevMove/setPrevMoveJobError 不覆盖他人 job 的语义有测试 | `[读码]` `test/taskregistry.mjs` 节 15 共 14 条: 同步占位/二次占位失败/release 复位; 已有 running job 时 beginPrevMove 返回 false 且原 job 不被替换; setPrevMoveJobError 只改 running; 终态 job 与 error 后不被后来的 setPrevMoveJobError 改写; error 后可登记新 job; done job 不被迟到失败改成 error; playAbort.size. `[实测]` `node test/taskregistry.mjs` exit 0, 119/0. `[读码]` 注意 setPrevMoveJobError 只按 `state === 'running'` 判定, 不按 job 身份/generation (见残余风险 4). | PASS |
| B3-d | server.js 直接引用 prevJob/prevMoveReserved 残留清理 | `[读码]` grep `prevJob|prevMoveReserved` 于 server.js 仅剩: 注释 (1978/1979/2041), 两处 runtime getter 的对象字面量字段 `prevJob:` (10861/10871), `prevMoveReserved:` (10871); 无直接读写该状态变量. | PASS |
| B4-a | 完整 owner-generation 状态机未实现, 明确记为范围取舍 | `[读码]` `report.md` 第 13 节 B4 段明确写 "不扩成带 owner-generation 的全量状态机 (会与 Q-06 域服务提取重复搬家且风险高)" 并列出替代命令; `docs/current/CONFLICTS.md` C-28 处置栏写 "完整 owner-generation 状态机明确不扩 (范围取舍)". 非默默略过. | PASS |
| B4-b | beginPlayCommit/endPlayCommit/isPlayCommitLocked 接入 convertPlayable | `[读码]` `convertPlayable` rename 前调用 `taskRegistry.beginPlayCommit(token)`, rename 失败 catch 调用 `endPlayCommit(token, false)`, 成功后调用 `endPlayCommit(token, true)`, 完成事件/档位/最近转码仍在其后; `cancelPlayJob` 以 `isPlayCommitLocked(tok)` 判定; `test/taskregistry.mjs` 节 16 共 7 条覆盖初始/begin/false/true/null/源码接线断言. `[实测]` taskregistry 119/0 (较上一提交 98 增加 21 条: 节 15 的 14 条 + 节 16 的 7 条). | PASS |
| README/包清单 | README src 计数 57/顶层 13; package.mjs 白名单含 src/subtitle-grace.js | `[实测]` 文件系统计数: src 顶层 13, src/routes 44, 合计 57; `RELEASE_FILES` 中 src/ 条目 57 (非 routes 13), 含 `src/subtitle-grace.js`, 清单总数 72; README 第 40 行写 "共 57 个文件 ... 顶层 13 个" 并列出 subtitle-grace.js. | PASS |
| 文档一致性 | ARCHITECTURE/CONFLICTS 与 P1 改动一致 | `[读码]` `[PARTIAL]` CONFLICTS C-28 处置栏已补 P1 内容; 但 `docs/current/ARCHITECTURE.md` 第 175-176 行未随 P1 更新 (仍只写到 2026-12-19 的 83/95 计数, 未提 getTaskCounts/beginPlayCommit/prevMove 入注册表/subtitle-grace/evProc 与 readDriveVolumes 登记; 第 176 行后半段仍保留 "timeout 未强制 kill 未退出子进程" 的旧保留语, 与同句前半段的 forceKill 描述自相矛盾); CONFLICTS C-28 末尾 "仍余 /api/subtitle 探测期间早断窗口见 verdict 第 4 节" 已过时: `src/routes/subtitle.js` 当前在首个 await 之前注册 res close 监听并对 stat/probe 返回后检查 clientGone, q06routes 有 statDeferred/probeDeferred 断言. 详见残余风险 1. | PARTIAL |
| Q-09 A4 | report 第 25 节故障注入记录可信度 | `[读码]` 第 25 节如实记录 M4 (auto-clean 过期删除判断短路为 false) 在 p0fix 与 q04privacy 下 exit 0 未检出, 并说明原因是 p0fix 单飞夹具无过期文件 (读 p0fix.mjs 确认其单元夹具只建新鲜文件, cfg.auto 仅 play 开且无过期文件); 记录补 test/autocleanunit.mjs 后复注入 exit 1, 12 条中 6 条失败, 恢复后 12/0. `[实测]` `node test/autocleanunit.mjs` exit 0, 12/0; 读测试源码, 若 expiredCache 短路为 false 则 removed>=5 与 5 条 !existsSync 断言失败, 共 6 条失败, 与报告数字吻合; `%TEMP%\ls-a4-backup` 存在 src_auto-clean.js 与 src_cache-policy.js 备份, SHA256 与当前仓库两文件逐字节一致 (12824C201B59051AF618..., D190B288D5D126E89E9D...), 仓库两文件 git diff 为空; 仓库两文件 mtime 03:53:17/03:53:31, 比报告窗口 03:45-03:52 晚约 1 分钟 (见残余风险 7). M1/M2/M3 的注入结果本次未复跑 (只读验收, 重放需改源码), 为 `[文档]` 证据. | PASS (with notes) |

## 2. 实测命令与结果

环境: Windows, Node v26.15.0, 工作目录 E:\LanShelf, 时间 2026-12-20 04:17-04:26 +08:00.

| 命令 | 结果 |
| --- | --- |
| `git status --short` (验收开始与结束) | 空 (干净); 验收期间无未提交改动. |
| `git log --oneline -3` | f3eaf8d docs(Q-05,Q-09) ..., 7f3cd4c9 fix(Q-05,Q-09) ..., cc56532 docs(Q-09) ... |
| `git show 7f3cd4c9 --stat` | 18 files changed, 563 insertions(+), 48 deletions(-). |
| `git diff --stat 7f3cd4c9..HEAD` | 仅 docs/work/T-20261218-08/report.md 与 status.md; 另验收前工作区有 docs/work/T-20261218-03/current-summary.md 等 3 处未提交文档改动, 验收期间被并行会话提交为 f3eaf8d, 与本提交代码无关. |
| `node --check server.js` 及 `src/server-lifecycle.js`, `src/subtitle-grace.js`, `src/task-registry.js`, `src/routes/thumbcache-post.js` | 全部 exit 0. |
| `node test/serverlifecycle.mjs` | exit 0, `70 通过 / 0 失败`. |
| `node test/taskregistry.mjs` | exit 0, `119 通过 / 0 失败`. |
| `node test/q06routes.mjs` | exit 0, `948 通过 / 0 失败`. |
| `node test/shutdowncheck.mjs` | exit 0, `通过 46 条, 失败 0 条`. |
| `node test/q05taskstate.mjs` | exit 0, `16 通过 / 0 失败`. |
| `node test/subtitlegrace.mjs` | exit 0, `25 通过 / 0 失败`. |
| `node test/autocleanunit.mjs` | exit 0, `12 通过 / 0 失败`. |
| `node test/runall.mjs --tier=quick` | exit 0, `COUNTS selected=9 passed=9 failed=0 skipped=0`, `SUMMARY 9/9 通过, 总耗时 4.7s`; 含 fwlint 671 文件零全角, commentlint 0 违规, q09modules 38 项 0 失败, runallscore 71/0. |
| 自写临时探针 (仅写 %TEMP%, 未入仓库) | (1) `createServerLifecycle` 直接注入: drained/timeout/error 三路各产出 1 条 out 行 `关闭时任务计数 (<how>): {...}` 与 1 条 diag 行 `shutdown counts how=<how> {...}`, 快照为注入的 `queues.playActive=1, queues.thumbWaiting=2, childHandles=0`. (2) 隔离实例 auto 模式端口 8931: up=true, `/api/browse` 200 且 7 个盘含卷标, `/api/shutdown` 200, 进程 exit 0; out 见 `Everything:已启动助手进程(PID 18980)` -> `Everything 助手已停用:服务正在关闭` -> `关闭时任务计数 (drained): {"queues":{"thumbActive":0,"thumbWaiting":0,"playActive":0,"playWaiting":0},"childHandles":0,"childPids":[],"subJobs":0,"subWaiters":0,"extSubJobs":0,"inFlight":0,"playJobs":0,"playAbort":0}` -> `优雅关闭结束 (api/shutdown/drained), 退出码 0`; diag 见 `shutdown counts how=drained {...}` 全 0; 退出后 PID 18980 不存在; 无 `shutdown timeout` 行. (3) 隔离实例 index 模式端口 8932: 同样 7 个盘与全 0 drained 计数, 无 Everything 日志. (4) 隔离实例端口 8933: `POST /api/thumbcache {action:'prevMove'}` 返回 400 `{"error":"旧位置已经没有了","code":"prev_move_no_source"}`. |
| 文件系统计数与包清单 | src 顶层 13, src/routes 44, 合计 57; `RELEASE_FILES` src 条目 57, 含 src/subtitle-grace.js, 总数 72. |
| `%TEMP%\ls-a4-backup` 核对 | 含 src_auto-clean.js 与 src_cache-policy.js; 两文件 SHA256 与仓库 src/auto-clean.js, src/cache-policy.js 一致; `git diff --name-only -- src/auto-clean.js src/cache-policy.js` 为空. |
| `node test/fwlint.mjs` (写入本文件后) | 见第 4 节. |

## 3. 未在仓库测试中覆盖的点与独立补强

1. `getTaskCounts` 的 log/diag 输出在仓库内没有对应测试: `test/serverlifecycle.mjs` 的 make() 不注入 getTaskCounts, `test/shutdowncheck.mjs` 只断言 `优雅关闭结束 (api/shutdown/drained)`, 不检查计数行. 本验收用自写临时探针补测了三条 finish 路径与真实实例, 结论成立; 建议后续补入 serverlifecycle 用例.
2. evProc 登记与关闭等待, readDriveVolumes 经 runChild, isDraining 守卫, 旧 exit 事件不误伤新助手, setPrevMoveJobError 的 job 身份边界, 仓库测试均无直接行为用例; 本验收对 evProc/readDriveVolumes/isDraining 做了真实实例探针 (见上表), 其余为 `[读码]`.
3. `q05taskstate` 真实并发 prevMove 只断言 200+409 状态码, 不校验 409 响应体 code; code 由 q06routes 桩与本次 prevMove_no_source 实测覆盖.

## 4. 残余风险与未解决事项

1. `[读码]` 文档同步不完整: `docs/current/ARCHITECTURE.md` 第 175-176 行未纳入 P1 的 B1-B4 变化, 第 176 行仍保留 "timeout 未强制 kill" 旧保留语, 与同句 forceKill 描述及当前实现矛盾; `docs/current/CONFLICTS.md` C-28 末尾 "仍余 /api/subtitle 探测期间早断窗口" 已过时 (代码已在首个 await 前注册 close 监听并有 q06routes 断言). 建议 lead 一并修订, 不阻塞本提交.
2. `[读码]` `server.js` 顶部仍解构 `execFile`, 但已无运行期调用点 (仅 execFileSync); 属未使用导入, 无功能影响.
3. `[读码]` `/api/thumbcache` prevMove 路由仍用 `getThumbPostRuntime()` 读取状态后再调用 `setPrevMoveReserved(true)`/`false` 实现占位, 未使用注册表新增的 `tryReservePrevMove()`/`releasePrevMoveReserve()`; 因两步之间无 await, 单线程下等价; `tryReservePrevMove`, `releasePrevMoveReserve`, `prevMoveBusy`, `prevMoveSnapshot` 当前只有单测调用, 生产无调用点.
4. `[读码]` `setPrevMoveJobError(msg)` 仅按 `prevMoveJob.state === 'running'` 判定, 不校验 job 身份/generation; 单飞下一次只有一个搬运在跑, 目前路径下迟到失败属于旧 job 且状态已终态时是 no-op; 若未来出现同一时刻新旧 job 交替且旧 job 仍处 running 的场景, 才可能误写. 这正是未实现的完整 owner-generation 状态机范围, 已在 report 与 CONFLICTS 明示.
5. `[读码]` B4 的提交锁仍把 `committing`/`committed` 存在 token 对象上, 由注册表命令改写, `cancelPlayJob` 与 `convertPlayable` 读取同一 token; 这是明确的范围取舍, 不是原子 rename 之外的额外改进. 取消复查到 `beginPlayCommit` 之间仍有一个同步块, 无 await, 当前不构成可被取消插入的窗口.
6. `[推断]` `[读码]` B1 的任务计数是在 finish 时刻的快照, timeout 路径下计数非零属预期 (仅诊断用途), 不能解释为 "关闭后必然清零"; 验收证据只显示空载实例与助手退出后为 0.
7. `[读码]` `[实测]` Q-09 A4: 报告称注入窗口 03:45-03:52, 但仓库两文件 mtime 为 03:53:17/03:53:31, 提示最终恢复发生在 03:53 左右, 与记录窗口有约 1 分钟出入; 当前文件 hash 与备份一致且 git diff 为空, 不影响结论. M1/M2/M3 的失败计数 (trimplan 失败, admit 10/11, p0fix 75/2) 本次未复跑, 仅 `[文档]`. M4 的未检出记录与补测后 6 条失败记录在测试结构上自洽, 判定为可信的诚实记录. 注意 report 第 25 节末行处 auto-clean 统计合并/配对 .meta 失败路径本身未逐一注入, 报告已如实列为未覆盖.
8. `[读码]` `/api/subtitle` 早断窗口修复早于本提交 (在 7f3cd4c9 之前的提交中已落地), 本提交未改动 `src/routes/subtitle.js`; 旧 `verdict.md` 中该条保留意见不再对应当前代码, 仅作历史记录保留.

## 5. 写入确认

- 本次验收仅新建 `docs/work/T-20261218-11/verdict-p1.md`; 未修改产品源码, 测试, 配置, 既有文档; 未执行 git commit/push.
- 临时探针脚本与临时目录仅位于 %TEMP% (`ls-p1-probe.mjs`, `ls-p1-probe2.mjs`, `ls-p1-verify-*`, `ls-p1-prev-*`), 验收结束前已删除.
- 写入后 `node test/fwlint.mjs`: `[ok] fwlint   672 文件, 零全角`, exit 0 (首次写入时发现第 64 行 4 个 U+3001 并已改正). 写入后 `git status --short` 仅 `?? docs/work/T-20261218-11/verdict-p1.md`.
