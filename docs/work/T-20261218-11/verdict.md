# T-20261218-11 Q-05 独立验收结论

任务编号: T-20261218-11

验收者: q05-verifier (独立只读验收)

日期时间: 2026-12-19 13:47 +08:00

基线提交: a15d1c7a8066651821a838ce5bad87adabedf82b (HEAD; 工作区含既有未提交改动)

验收结论: accepted with notes (接受, 有保留)

写入范围: 仅本文件 `docs/work/T-20261218-11/verdict.md`. 未修改产品源码, 测试, 配置和既有文档; 未执行 `git commit` 或 `git push`.

## 1. 结论摘要

Q-05 的核心竞态修复和接口封装在当前工作区可见并通过定向验证: 转封装同键同步预占, 排队任务取消, 任务容器冻结门面, 缩略图排队取消, 字幕单飞与 per-waiter 取消, 并发 prevMove 互斥, runChild 子进程登记与关闭等待真实退出. 本次独立执行的定向测试全部通过, 并核对了 lead 引用的全量隔离回归日志 (69/70 通过, 唯一 skipped 为 `p1check`).

保留意见集中在计划中更严格的目标尚未完全落地: `convertPlayable` 的取消复查与 rename 仍非原子提交; `/api/subtitle` 的 close 监听在探测 await 之后才注册, 探测期间断开不会被捕获; 关闭硬上限超时只退出进程, 未强制终止未退出子进程, 也未输出任务/子进程计数清零证据; 任务注册表是冻结门面而非完整命令状态机; prevMove 未进入注册表且未增加稳定错误码; 3 分钟长字幕与带真实子进程的关闭集成未实际执行; `CONFLICTS.md` 的 C-28 与 `ARCHITECTURE.md` 部分段落仍是旧状态.

## 2. 验收项逐项判定

| 验收项 | 证据 (文件/符号或命令结果) | 状态 |
| --- | --- | --- |
| 转封装同键单飞与 race 修复 | `[读码]` `server.js` `ensurePlayable` 在首个 await 前同步创建 token 并 `playAbort.set`, 同步 `inFlight.set(t.key, task)`; 并发调用返回同一 Promise; `playStatus` 在启动分支同步 `playJobs.set` 后调用 `ensurePlayable`. `[实测]` 全量日志中 `transcodecheck` 通过; `q05taskstate` 16/0. | [OK] |
| 取消只作用于所属任务/无取消后落盘 | `[读码]` `cancelPlayJob` 按 key 取消并把同 key 排队项移出 `playQueue`; `convertPlayable` 将 `notePlayDone`/`playLoss`/`lastTranscode` 移到取消复查与 `fsp.rename(tmp,out)` 成功之后. `[实测]` `taskregistry` 95/0 含排队取消 7 条; `q06routes` 931/0. `[读码]` 仍有残留窗口: 取消若落在 `if (cancelled())` 检查与 `await fsp.rename` 完成之间, 以及 `probeDurationSec`/`fsp.rm` 等 await 后的 spawn 前间隙, 可能已返回取消却继续提交或启动 ffmpeg; 无 `beginCommit()` 原子检查; 在循环入口因取消 break 后会走 `!ok` 的普通失败错误而不是取消错误. | [OK/note] |
| 任务注册表命令接口/冻结门面不导出可变 Map/数组 | `[读码]` `src/task-registry.js` 返回的 `inFlight/playJobs/playProg/playLoss/playDone/playAbort` 均为 `Object.freeze` 的普通门面, 不含内部 Map/数组引用; 另有 `get*/set*/delete*/has*`, `playDoneSnapshot`, `playLoss` 200 条淘汰收口到 `setPlayLoss`. `[实测]` `node test/taskregistry.mjs` 95/0, 含门面冻结与非 Map/数组断言. `[读码]` 门面仍提供 set/delete, getter 返回活记录对象, `server.js` 仍直接修改 `rec.error/lastSeen/cancelled` 等字段; 计划的完整状态机, owner/generation 校验和提交锁未实现. | [OK/note] |
| 缩略图排队取消与 `/api/thumb` close 联动 | `[读码]` `withGenSlot(fn,key,token)`, `cancelGenToken`, `cancelGenJob` 只移除排队项并拒绝; `ensureThumb` 第六参透传 token; `src/routes/thumb.js` 在 await 前注册 `res.on('close')`, 未完成时置 token 取消并调用 `cancelQueuedThumb`, cancelled 错误回 499 且不写负缓存/失败日志, finally 移除监听; 运行中生成不中断. `[实测]` `taskregistry` 2b 排队取消 12 条通过, `q06routes` thumb 成功/close/预完成/writableFinished 桩断言通过. | [OK] |
| 字幕单飞与 per-waiter 取消 | `[读码]` `extractSubtitle` 以 `abs|track` 在 `subJobs` 单飞, `extractExtSubtitle` 以 `cp.vtt` 在 `extSubJobs` 单飞; `src/subtitle-job-waiters.js` 为每个等待者建立独立 Promise, 单个取消立即得到 `{ready:false,cancelled}` 且仅在 `waiters<=0` 时 abort; 外挂正式 `.vtt` 改为 `writeFileAtomic`. `[实测]` `q05taskstate` 16/0 (真实实例并发外挂 ASS 与内嵌字幕各只记录一次且内容可读); `q06routes` 931/0 (waiters 单测与路由事件桩). | [OK] |
| 超过 3 分钟合法字幕抽取继续, 断开及时停止 | `[读码]` 30 秒清扫器条件为 `if (now - rec.at < SUB_GRACE_MS || rec.waiters > 0) continue`, 等待者存在时不因 3 分钟墙钟取消; 路由在 res `close` 且 `!writableFinished && !writableEnded` 时标记 `clientGone` 并调用 per-waiter cancel, 断开后不再写响应; finally 移除监听. `[实测]` Node v26.15.0 最小探针显示响应返回前客户端断开时 `res.destroyed=true` 而 `writableEnded=false`/`writableFinished=false`. `[读码]` `/api/subtitle` 在 `await fsp.stat` 与 `await probeSubInfo` 之后才注册 close 监听, 且未检查 `res.destroyed`/`req.aborted`, 探测期间断开会被漏掉并继续起 ffmpeg; 3 分钟长等待无实际计时集成测试. | [PARTIAL] |
| 并发 prevMove 互斥与运行中 job 不被覆盖 | `[读码]` `src/routes/thumbcache-post.js` 在 `collectPrevFiles`/`prevCopyBytes` 前检查 `prevJob.state` 与 `prevMoveReserved`, 并同步 `setPrevMoveReserved(true)`; 失败复位; 成功调用 `startPrevMove` 后立即复位, `prevJob.state=running` 继续挡住后续请求; 第二个并发请求因 reserved 返回 409, 不进入 `startPrevMove` 的 catch 写回. `[实测]` `q05taskstate` 16/0: 两个并发 prevMove 返回 200 与 409, 最终 job 为 done, moved/done=150, 旧位置登记清空, 产物落入新缓存. `[读码]` 未新增 `prev_move_*` `code` 字段; copy/rename 失败未清理 `.tmp`; prevMove 仍用模块级变量而非注册表任务. | [OK/note] |
| 子进程登记与关闭等待真实退出 | `[读码]` `server.js` `runChild` 将 doneObj 登记进 `childHandles`, 构造 `exited/exitPromise`, 仅在 child close 或启动失败确认无进程时 `markExited` 并注销; abort/超时仍立即 reject 调用方但句柄保留. `src/server-lifecycle.js` 关闭时 abort `getPlayAborts` 与未 seen 的 `getChildHandles`, 把 `exitPromise` 加入 `pendingChildExits`, 仅等待全部退出后 `finish('drained')`, 硬上限到点 `finish('timeout')`. `[实测]` `serverlifecycle` 70/0 (含新增 9 条 exitPromise 等待用例); `shutdowncheck` 46/0 (正常关闭 62ms, draining/timeout/异常退出/SSE); `q05taskstate` 正常关闭无残留. | [OK/note] |
| 关闭时所有登记子进程预算内关闭或强制终止, 任务计数清零 | `[读码]` `server-lifecycle.js` 硬上限回调只调用 `closeAllConnections()` 和 `finish('timeout')`, 不强制终止仍未退出的子进程, 不输出 leftover PID/强制计数; `server.js` `onBeforeExit` 只调用 `sweepOwnCacheTmps`, 未输出任务计数清零或子进程统计; Everything 助手 `evProc` 与 `readDriveVolumes` 的 `execFile` 未登记进 `childHandles`. `[实测]` `serverlifecycle` 中 "stubborn" 用例确认未决 exitPromise 到硬上限直接退出一次, 未验证强制终止; 无带真实 ffmpeg/字幕/缩略图子进程的关闭集成测试. | [PARTIAL] |
| 临时文件清理与名称唯一性 | `[读码]` `assTmpPaths` 与 `subJobs.rec.tmp` 供 `sweepOwnCacheTmps` 精确清理; 缩略图/转封装 `.tmp` 仍带 pid 并命中 `CLOSE_TMP_*` 与全量/周期正则; `extractSubtitle` 与外挂字幕走原子 rename/`writeFileAtomic`. `[读码]` `convertPlayable` 仍用 `out.pid.Date.now.tmp`, 内嵌字幕仍为固定 `p.vtt + '.part'`, ASS 仍为固定 `.in.ass`/`.part`; 单飞降低同键冲突面, 但计划 3.5 的每任务唯一路径与独立元数据原子辅助未完全落地; `[实测]` `gracetailcheck` 在全量日志中通过. | [OK/note] |
| 回归证据 | `[实测]` 本次定向: `taskregistry` 95/0, `serverlifecycle` 70/0, `q06routes` 931/0, `shutdowncheck` 46/0, `q05taskstate` 16/0, 全部 exit 0; `node --check` 对 `server.js`, `src/task-registry.js`, `src/subtitle-job-waiters.js`, `src/server-lifecycle.js`, `src/routes/thumb.js`, `src/routes/subtitle.js` 全部 exit 0; `fwlint` 验收前 660 文件零全角 exit 0. `[实测]` 核对报告第 9 节全量日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T05-25-12.log` 存在, 尾部为 `COUNTS selected=70 passed=69 failed=0 skipped=1` 与 `SUMMARY 69/70` (17m57s), 含 `q05taskstate16 通过 / 0 失败`, `q06routes 931 通过 / 0 失败`; 本次验收未重跑全量. | [OK] |
| 文档与当前实现一致 | `[读码]` `docs/work/T-20261218-11/report.md` 与 `status.md` 已更新到 2026-12-19 13:26; `docs/current/CONFLICTS.md` C-28 仍为 open 且处置栏仍写 "仍导出可变 Map" 等旧状态; `docs/current/ARCHITECTURE.md` 第 175-176 行仍写 "仍未完成", 与同文件第 42 行 2026-12-19 Q-05 增补不一致; `docs/work/T-20261218-11` 本 `verdict.md` 为本次新写. | [PARTIAL] |

## 3. 实际执行命令与结果

| 命令 | 结果 |
| --- | --- |
| `git status --short` | 工作区含大量既有修改与未跟踪文件; `verdict.md` 写前不存在. |
| `git rev-parse HEAD` | `a15d1c7a8066651821a838ce5bad87adabedf82b`. |
| `node test/taskregistry.mjs` | 95 通过 / 0 失败, exit 0. |
| `node test/serverlifecycle.mjs` | 70 通过 / 0 失败, exit 0. |
| `node test/q06routes.mjs` | 931 通过 / 0 失败, exit 0. |
| `node test/shutdowncheck.mjs` | 46 通过, 失败 0, exit 0; 正常关闭耗时 62ms, 硬上限 timeout 与 draining/SSE/异常退出分支通过. |
| `node test/q05taskstate.mjs` | 16 通过 / 0 失败, exit 0; 并发 prevMove 200+409 且最终 done/150 个搬完; 并发外挂 ASS 与内嵌字幕各只记录一次且内容可读. |
| `node --check` (`server.js`, `src/task-registry.js`, `src/subtitle-job-waiters.js`, `src/server-lifecycle.js`, `src/routes/thumb.js`, `src/routes/subtitle.js`) | 全部 exit 0. |
| `node test/fwlint.mjs` | 660 文件零全角, exit 0 (写入本文件后复跑结果见第 5 节). |
| Node v26.15.0 HTTP 探针 (响应前 abort 客户端) | `{"destroyed":true,"writableEnded":false,"writableFinished":false,"socketDestroyed":true}`. |
| 核对报告第 9 节全量日志尾部 | 日志存在, `COUNTS selected=70 passed=69 failed=0 skipped=1`, `SUMMARY 69/70 通过, 跳过: 1, 总耗时 17m57s`; 本次未重跑全量. |

## 4. 残余风险与剩余事项

1. `[读码]` `convertPlayable` 提交非原子: 取消检查 (`if (cancelled())`) 与 `await fsp.rename(tmp,out)` 之间存在事件循环让步, `cancelPlayJob` 可在此窗口返回 true 但产物随后落盘并写入 `notePlayDone`/`playLoss`/`lastTranscode`. 计划中的 `beginCommit()` 与完整取消线性化尚未实现; `probeDurationSec`/`fsp.rm` 等 await 后的 spawn 前检查也不完整, 取消可能落入普通失败分支或未及时终止已启动/即将启动的 ffmpeg.
2. `[读码]` + `[实测]` `/api/subtitle` 的 `res.on('close')` 注册晚于 `fsp.stat` 和 `probeSubInfo`; 客户端在这两个 await 期间断开时, Node 响应已处于 `destroyed=true, writableEnded=false, writableFinished=false`, 监听不会再触发, 抽取仍会启动并运行到完成. 建议在首个 await 前注册监听或显式检查 `res.destroyed`/`req.aborted`; 外挂字幕路由没有按请求取消逻辑.
3. `[读码]` 关闭硬上限超时只 `finish('timeout')` 退出, 不强制终止未退出子进程 (无 `taskkill /F` 等兜底), 不记录 leftover PID 或强制计数; 任务/队列没有 registry 级 `shutdown` 清空与计数日志; `evProc` 与 `readDriveVolumes` 未登记进 `childHandles`. 这使 "关闭时所有登记子进程在预算内关闭或强制终止, 任务计数清零" 只部分满足.
4. `[读码]` 无真实超过 3 分钟字幕等待集成测试; 3 分钟不误杀结论来自清扫器条件的源码核对. 无带真实运行中 ffmpeg/字幕/缩略图子进程与 `POST /api/shutdown` 的集成测试, 当前关闭验证主要是 `serverlifecycle` 桩与 `shutdowncheck` 空载实例.
5. `[读码]` `src/task-registry.js` 虽不导出 Map/数组, 仍是 "冻结门面 + 可变记录透传" 形态: `getPlayJob`/`playJobs.get()` 返回活记录, `server.js` 直接修改记录字段并调用 facade 的 set/delete; 尚无任务 owner/generation 校验, 队列任务取消按 key/token 而非任务句柄. 计划中完整命令式状态机仅部分实现.
6. `[读码]` `prevMove` 互斥仍在 `server.js` 路由/模块级 `prevMoveReserved`/`prevJob` 实现, 未进入任务注册表; 错误响应无 `prev_move_*` 稳定 `code`; `runPrevMove` copy/rename 失败只写 `job.error` 不清理临时文件, 且所有源都成功跳过但 `job.error` 非空时仍可能落 `done`; 尚未覆盖故障注入回归.
7. `[读码]` 临时路径唯一性仅部分满足计划 3.5: `convertPlayable` 仍带 pid+Date.now, 字幕 `.vtt.part` 与 ASS `.in.ass`/`.part` 仍是按目标固定的名字 (依靠单飞隔离同键); 多任务跨目标命名冲突面低, 但不是每任务唯一序号命名.
8. `[读码]` 文档漂移: `docs/current/CONFLICTS.md` C-28 仍写旧状态且为 open, `docs/current/ARCHITECTURE.md` 第 175-176 行与同文件第 42 行新增段落互相矛盾; 结案前需同步 C-28 状态/证据并清理旧结论.
9. Q-06 领域模块与独立服务提取, Q-07/Q-09/Q-10 剩余项不在本次验收范围; 本文件仅覆盖 Q-05. `status.md` 当前仍为 running, 待 lead 决定接受结论并更新状态.

## 5. 写入确认

本次验收仅创建 `docs/work/T-20261218-11/verdict.md`; 未修改任何产品源码, 测试, 配置或既有文档; 未执行 `git commit`/`git push`. 写入后复跑结果: `node test/fwlint.mjs` 为 `[ok] fwlint 661 文件, 零全角` exit 0; `npm run check:doc` (`runall --only=doc`) 为 commentlint 0 违规, fwlint 661 文件零全角, versionlint/themelint/partlint/changeloglint 通过, `COUNTS selected=6 passed=6 failed=0 skipped=0`, exit 0; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T05-47-51.log`.
