# T-20261218-11 Q-05 报告 (部分实施)

日期: 2026-12-18 09:05 +08:00
状态: running, 仅完成核心竞态子集, 整体 Q-05 未验收.

## 1. 实施范围与行为

### 1.1 转封装状态机 (`server.js` `ensurePlayable` / `convertPlayable`)

- `ensurePlayable`: 缓存命中后, 在第一个 await 之前同步创建取消 token 并 `playAbort.set`, 立即用 async IIFE 构造任务 Promise 并 `inFlight.set`. 准入 (`admitPlay`), 音轨探测 (`probeAudioInfo`) 在任务内部执行; 准入失败仍抛 `playAdmissionError`; 准入后, 探测后, 进入 `withPlaySlot` 前检查 `token.cancelled`, 取消可在 ffmpeg 尚未启动时生效. finally 只删除仍指向本次任务的 `inFlight`/`playAbort` 条目.
- `convertPlayable`: 入口与建立分片目录后检查 `cancelled()`. 成功档位的 `notePlayDone`, `playLoss`, `lastTranscode`, 成功/慢速/降档日志延后到取消复查与 `fsp.rename(tmp,out)` 成功之后; 取消落在子进程退出到 rename 的窗口时只清理临时文件并抛取消错误, 不再先广播完成事件或写入档位记录.
- 影响: 并发同键阻塞式 `/api/play` 与后台启动共享一个任务; 取消在预占后任意阶段生效; 失败/取消的产物不进入完成事件与最近转码.

### 1.2 缓存搬运 (`POST /api/thumbcache {action:'prevMove'}`)

- 新增 `prevMoveReserved`: 路由通过旧任务检查后, 在 `collectPrevFiles` / `prevCopyBytes` 首个 await 前置位.
- 并发第二请求命中 `prevMoveReserved` 或 `prevJob.state === 'running'` 返回 409.
- 预检发现空间不足或其他异常时复位; `startPrevMove(list)` 同步挂上 `prevJob` 后立即复位占位, 因此不会把正常搬运挡在 409.
- 失败回调仍只标记 `prevJob`, 因不再有第二个并发启动者, 不会覆盖另一运行中任务.

### 1.3 字幕抽取

- 内嵌字幕 `extractSubtitle`: 同一 `abs|track` 共享一个任务 Promise, 只启动一个 ffmpeg 与一个 `.part` 临时文件. 每个调用者增加 `waiters`, 正常完成/断开时释放; 某调用者取消时仅在 `waiters <= 0` 时 abort 共享子进程, 有其他等待者时任务继续. 清扫器跳过 `waiters > 0` 的任务, 超时只 abort, 不在 Promise 收尾前删除记录. finally 仅当 map 中仍是本次 rec 时删除. 每个调用者在记录创建/复用后刷新 `rec.at`.
- 外挂字幕 `extractExtSubtitle`: 新增 `extSubJobs`, 按目标 `cp.vtt` 单飞; 并发请求共享一次转换/一次日志. 正式 `.vtt` 由 `fs.writeFileSync` 改为 `writeFileAtomic(cp.vtt, vttText)` (临时文件 + rename), 失败路径返回与原接口一致的 `{ready:false,message}`.
- 未改: `assToVtt` 的固定 `.in.ass`/`.part` 名字仍在, 但同一 `cp.vtt` 已单飞, 不再有并发写同名临时文件; 跨目标哈希碰撞未做额外处理. 字幕路由 `req.on('close')` 语义未细化.

## 2. 修改文件

- `server.js`: `prevMoveReserved` 与 prevMove 路由; `ensurePlayable`; `convertPlayable` 入口/建目录取消检查与完成副作用后移; `extractSubtitle` 单飞/waiter/清扫器; `extSubJobs` / `extractExtSubtitle` 单飞与原子写.
- `test/q05taskstate.mjs` (新增): 16 条, 临时实例 + ffmpeg 生成小视频/带内嵌字幕 MKV/外挂 ASS; 断言并发 prevMove 200+409 且最终 done/150 个搬完/登记清空; 并发外挂 ASS 与内嵌字幕均 ready 且日志只出现一次, 产物内容可读.
- `docs/current/ARCHITECTURE.md` 第 9 节, `docs/current/CONFLICTS.md` C-28 (open).

## 3. 实测结果

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q05taskstate.mjs` | 16 通过 / 0 失败 |
| `node test/taskregistry.mjs` | 76/0 |
| `node test/transcodecheck.mjs` | 131/0 (并发 POST start, 阻塞式并发, 取消/重试/force 全过) |
| `node test/runall.mjs --iso --only=cachecheck,gracetailcheck,selftest,playcancel,p0gate` | 5/5 通过, 1m49s, exit 0; selftest 284/0, cachecheck 100/0, playcancel 19/0, gracetailcheck 33/0, p0gate 54/0 |

## 4. 未完成与残余风险

- `src/task-registry.js` 仍直接暴露可变 Map, 未完成命令接口/所有权封装; `test/taskregistry.mjs` 仍依赖这些 Map.
- 关闭流程只 abort `playAbort`, 未统一登记字幕/缩略图/ffprobe/PowerShell/Everything 子进程并等待退出; `runChild` abort 后立即 settle 的语义未改.
- 字幕 waiter 取消模型只保证不因单个离开者误杀其他等待者; 已离开请求仍等待共享 Promise 完成后被丢弃, 没有独立 per-waiter 取消结果. `req.on('close')` 在正常请求完成时的触发语义未做专门集成测试.
- 缩略图队列与转封装队列的排队任务未支持取消; 取消已排队任务仍可能占一个槽位到其执行.
- 整体 Q-05 未完成, 独立验收未出具.

## 5. 续做 (2026-12-18 18:55 +08:00): 统一子进程关闭登记与排队取消

### 5.1 修改

- `server.js`: 新增模块级 `childHandles` Map 与 `childHandleSeq`; `runChild` 每次启动把 `doneObj` 以 `label#seq` 登记, 收尾/取消/超时只删除仍指向该对象的条目 (不随运行累积); `createServerLifecycle` 注入 `getChildHandles: () => childHandles.values()`.
- `src/server-lifecycle.js`: 新增可选依赖 `getChildHandles` (缺省空); 优雅关闭在 abort 正在跑的 ffmpeg 后, 遍历已登记句柄先置 `cancelled='服务正在关闭'` 再调用 `abort`, 缺 abort 或抛错被吞, 不拦退出; 退出前清理与日志不变.
- `src/task-registry.js`: `cancelPlayJob` 在标记取消并 abort 运行中句柄之后, 若同 key 仍在 `playQueue` 中, 立即 `splice` 移除并以 `cancelled=true, cancelReason=<文案>` 的 Error 拒绝该排队 Promise; 排队任务不再占用槽位直到轮到自己.
- `test/taskregistry.mjs`: 新增第 14 节 7 条断言 (取消排队任务返回 true/写记录, 排队 Promise 以取消错误拒绝, 排队项立即移除, 后续任务不受影响, 被取消项未启动, 计数归零).

### 5.2 实测 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `node --check src/task-registry.js` | exit 0 |
| `node test/serverlifecycle.mjs` | 61 通过 / 0 失败 |
| `node test/shutdowncheck.mjs` | 46 条通过 / 0 失败 |
| `node test/taskregistry.mjs` | 83 通过 / 0 失败 (原 76 + 7) |
| `node test/q05taskstate.mjs` | 16 通过 / 0 失败 |

### 5.3 仍未完成

- `src/task-registry.js` 仍向外导出可变 Map (inFlight/playJobs/playProg/playLoss/playDone/playAbort), 函数式封装接口未完成.
- 缩略图队列 (withGenSlot) 无 key 与取消入口, 排队项仍不可取消.
- 字幕 waiter 仅保证单个离开不误杀其他等待者, 已离开请求仍随共享 Promise 完成后丢弃, 无独立 per-waiter 取消结果; 字幕路由 `req.close` 语义未细化.
- 子进程句柄登记不等待进程真正退出后再继续关闭; 仍由 `runChild` 的 abort/close 事件与既有关闭预算兜底.
- 独立验收未出具.

## 6. 续做 (2026-12-19 12:48 +08:00): task-registry 命令门面封装 (不再导出内部容器)

### 6.1 修改

- `src/task-registry.js`: 返回对象不再含内部 `Map`/数组引用; 新增显式命令函数 `getInFlight/setInFlight/deleteInFlight/hasInFlight`, `getPlayJob/setPlayJob/deletePlayJob/hasPlayJob`, `getPlayProg/setPlayProg/deletePlayProg/hasPlayProg`, `getPlayLoss/setPlayLoss/deletePlayLoss`, `playDoneSnapshot` (返回拷贝数组), `getPlayAbort/setPlayAbort/deletePlayAbort`; `setPlayLoss` 内置 200 条 FIFO 淘汰 (原 `server.js` 的 `evictOldest(playLoss, 200)` 收口到注册表内部).
- 对外 `inFlight/playJobs/playProg/playLoss/playDone/playAbort` 改为 `Object.freeze` 命令门面: `get/set/delete/has/size` (getter) 与 `playDone.filter(fn)` (过滤并拷贝每条事件)/`playAbort.values()`; 全部委托注册表内部存储, 门面本身冻结, 不暴露 Map/数组原型或底层引用.
- `server.js`: 活跃转封装计数不再 `for (const [, rec] of playJobs)` 遍历容器, 改为 `taskRegistry.countActiveConversions()`; `playLoss` 记录点移除直接容量操作 `evictOldest(playLoss, 200)` (由 `setPlayLoss` 统一淘汰). 其余调用点因冻结门面保持既有方法形态不变 (删除前身份比较逻辑仍在 server 业务侧).
- `test/taskregistry.mjs`: 容器类型断言改为验证六个门面非 Map/数组且 `Object.isFrozen`, 无顶层导出值是 Map/数组, 显式命令函数存在; notePlayDone 用例改用 `playDoneSnapshot()` 读取拷贝.

### 6.2 实测 `[实测]`

- `node --check src/task-registry.js` / `server.js` / `test/taskregistry.mjs`: exit 0; `node test/taskregistry.mjs`: 83/0 (含新门面断言); `fwlint`: 658 文件零全角.
- 定向回归 `runall --iso --only=q06routes,q08methods,playcancel,q05taskstate,p0fix`: 5/5 (42.0s), q06routes 913/0; `node test/transcodecheck.mjs`: 131/0; `packagesmoke`: 46/0; `runall --tier=quick`: 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (12:48:05 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 913/0, `taskregistry` 独立 83/0, `selftest` 284/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T04-48-05.log`; 临时目录已自动删除.

### 6.3 仍未完成

- Q-05: 缩略图队列 `withGenSlot` 无 key/排队取消入口; 字幕 per-waiter 独立取消结果与路由 close 语义未细化; 子进程关闭未等待真实退出; 独立验收未出具.
- Q-06 领域模块/独立服务提取与 Q-07/Q-09/Q-10 剩余项仍待推进.
## 7. 续做 (2026-12-19 13:14 +08:00): 缩略图队列排队取消与 /api/thumb close 联动

### 7.1 修改

- `src/task-registry.js`: `withGenSlot(fn, key, token)` 接受可选任务键与取消 token; token 已取消时直接以 `cancelled=true` 错误拒绝且不入队; genQueue 项记录 key/token; 新增 `cancelGenToken(token, at)` 按 token 身份,`cancelGenJob(key, at)` 按任务键移除仍在排队项, 以 `Error(at||默认文案)` 拒绝 Promise 并附 `cancelled:true`/`cancelReason`, 写日志 `取消缩略图任务:<key>(<msg>)`; 正在执行的不在队列返回 false. 两个命令加入返回对象 (仍是冻结命令门面, 不导出队列).
- `server.js`: `ensureThumb(rel, abs, kind, size, webpOk, cancelToken)` 增加可选第六参并透传 `withGenSlot(..., inKey, cancelToken)`; mainRouteTable 上下文新增 `cancelQueuedThumb: taskRegistry.cancelGenToken`.
- `src/routes/thumb.js`: 每次请求建 `cancelToken {cancelled:false, reason:''}`, 作为第六参传 `ensureThumb`; `res.on('close', onClose)` 在 `!writableFinished` 时将 token 标取消 (`reason='缩略图请求已取消'`) 并调用 `cancelQueuedThumb(token, reason)` (抛错吞掉); finally 移除 close 监听; 捕获 `e.cancelled` 时回 499 `缩略图请求已取消`, 不写失败日志/负缓存/原因表; 已在执行中的生成不被中断, 成功/失败原有分支不变.
- 测试: `test/taskregistry.mjs` 新增 2b 节 12 条 (运行中不可取消; token 取消排队项并 rejected.cancelled/cancelReason; 重复取消 false; key 取消; 取消后 waiting 立即减; 预取消 token 不入队不执行; 后续任务不受影响; 日志; 计数归零) 共 95/0. `test/q06routes.mjs` 扩到 918 条: thumb 路由带事件桩验证成功路径注册/移除 close 监听与 cancelToken 第六参, 完成后 close 不取消, writableFinished 真时不取消, 排队期间 close 触发 cancelQueuedThumb(token,原因) 且 cancelled 错误回 499 不写负缓存/日志并移除监听; 新增 server 接线断言 (`cancelQueuedThumb` 注入,ensureThumb 第六参/withGenSlot token 透传).

### 7.2 实测 `[实测]`

- `node --check src/task-registry.js` / `src/routes/thumb.js` / `test/taskregistry.mjs` / `test/q06routes.mjs`: exit 0; `node test/taskregistry.mjs`: 95/0; `node test/q06routes.mjs`: 918/0; `fwlint`: 658 文件零全角.
- 定向回归 `runall --iso --only=admsec,setcheck,p0fix,q05taskstate,q08methods,q06routes,selftest`: 7/7 (4m40s), setcheck 658/0, selftest 284/0, q06routes 918/0 等; `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量说明: 最近一次全量通过为 12:48:05 轮次 (17m57s, exit 0, `selected=70 passed=69 failed=0 skipped=1`, 唯一 skipped `p1check`), 该轮早于本次缩略图取消改动; 本轮未再跑全量, 下次改动累计或收尾前补跑.

### 7.3 仍未完成

- Q-05: 字幕 per-waiter 独立取消结果与路由 close 语义未细化; 子进程关闭未等待真实退出; 独立验收未出具.
- Q-06 领域模块/独立服务提取; Q-07/Q-09/Q-10 剩余项.
## 8. 续做 (2026-12-19 13:21 +08:00): 字幕 per-waiter 取消结果与 /api/subtitle close 语义

### 8.1 修改

- 新增 `src/subtitle-job-waiters.js`: `attachSubtitleWaiter(job, onJob)` 为共享字幕抽取任务的每个等待者创建独立 Promise 与 cancel 回调. 正常完成/失败透传共享 `job.promise` 结果并释放 waiters; 单个等待者 cancel 立即让它自己得到 `{ready:false, cancelled:<why||'已取消字幕提取'>}`, 仅当 `job.waiters<=0` 才调用 `job.abort('已取消字幕提取')`; cancel 幂等, 任务完成后的 cancel 为 no-op, 最后等待者离开才中止 ffmpeg.
- `server.js`: `extractSubtitle` 尾段改用 `return await attachSubtitleWaiter(job, onJob)`, 删除旧的共享等待/仅 abort 逻辑; 顶部 require 新模块. 多等待者同轨仍共享一个 ffmpeg 与临时文件; 单个客户端断开不再影响其他等待者, 且取消等待者不再等到共享任务结束才返回.
- `src/routes/subtitle.js`: 先检查 `res.writableEnded || res.writableFinished`, 已完成/已断开则直接返回不抽取也不注册监听 (原实现在 writableEnded 分支会先 `req.on('close')` 再 return, 留下监听); 改为在 `res` 上注册 `close` 并仅当 `!writableFinished && !writableEnded` 时标记 `clientGone=true` 并调用 extractSubtitle 提供的 per-waiter 取消函数 (原用 `req.on('close')`, 正常完成也可能触发); 抽取返回/catch 时若 clientGone 则不再写响应; finally 从 res 移除监听.
- `tools/dev/package.mjs` 白名单与 `README.md` 发布清单加入 `src/subtitle-job-waiters.js`.
- 测试: `test/q06routes.mjs` 扩到 931 条: 新增 3r2 节直接单测 `attachSubtitleWaiter` (导出; 两等待者独立 cancel; 单个取消立即 cancelled 且不 abort; 重复取消 no-op; 其余等待者得共享结果并释放; 完成后 cancel no-op; 最后等待者取消默认文案并 abort 一次; 共享 reject 透传并释放); 3s 节桩改为 res 事件化: writableEnded/writableFinished 预完成不抽不挂监听, 挂起时 close 触发 per-waiter 取消, 断开后不再写响应且移除监听, writableFinished 真时 close 不取消, 正常完成/共享 cancelled 仍按原 200 响应; 新增 server require attachSubtitleWaiter 接线断言. 旧断言相应更新.

### 8.2 实测 `[实测]`

- `node --check src/subtitle-job-waiters.js` / `src/routes/subtitle.js` / `server.js` / `test/q06routes.mjs`: exit 0; `node test/q06routes.mjs`: 931/0; `fwlint`: 659 文件零全角.
- 定向回归 `runall --iso --only=q05taskstate,q06routes,admsec,p0fix,selftest,admcheck`: 6/6 (2m05s), q05taskstate 16/0 (真实并发内嵌字幕单飞), q06routes 931/0, selftest 284/0, admsec 233/0, p0fix 75/0, admcheck 67/0; `node test/transcodecheck.mjs`: 131/0; `packagesmoke`: 46/0; `runall --tier=quick`: 9/9.
- 全量说明: 最近一次全量通过为 12:48:05 轮次 (17m57s, exit 0, `selected=70 passed=69 failed=0 skipped=1`), 早于本轮及上一轮缩略图取消改动; 本轮未跑全量, 待下次累计或收尾前补跑.

### 8.3 仍未完成

- Q-05: 子进程关闭等待真实退出未做; 独立验收未出具.
- Q-06 领域模块/独立服务提取; Q-07/Q-09/Q-10 剩余项.
## 9. 续做 (2026-12-19 13:26 +08:00): 子进程真实退出后再完成优雅关闭

### 9.1 修改

- `server.js` `runChild`: 句柄不再在 finish() 里立即注销; 新增 `doneObj.exited`/`doneObj.exitPromise` (每次 spawn 重置 false/新 Promise); 子进程 `close` 或启动失败确定无进程 (`error` 且 !child.pid 或 exitCode 非 null) 时 `markExited()` 置 exited=true,从 childHandles 删除并 resolve exitPromise. abort()/超时/停滞仍立即 reject 调用方 Promise, 但句柄保留至真实 close, 供关闭流程等待.
- `src/server-lifecycle.js`: 关闭时 `abortNewHandles()` 对未 seen 的句柄置 cancelled='服务正在关闭' 并 abort; 若句柄有 thenable `exitPromise`, 加入 `pendingChildExits` 并挂 then 等待; `server.close` 回调只置 `serverClosed=true` 后调用 `maybeFinishDrained()`; 仅当 pendingChildExits 为空 (且无新登记未决句柄) 才 `finish('drained')`. server.close 回调到达时新登记句柄会被重新收口并等待. 无 exitPromise 的旧句柄保持原行为不阻塞; 硬上限 timer 仍到点 closeAllConnections + `finish('timeout')`, 迟到 exitPromise 不二次退出.
- `test/serverlifecycle.mjs`: make 增加 `childHandles`/`getChildHandles` 注入并可返回数组; 新增 11b 节 9 条: 未决 exitPromise 阻止 drained/清理/结束日志; resolve 后 drained 退出一次并清理; 已 exited 句柄不 abort 不阻塞; 无 exitPromise 旧句柄保持原行为; 长期未决到硬上限 timeout 退出一次且迟到 resolve 不二次; server.close 回调时新登记句柄先 abort 并等待真实退出后 drained. 总数 70/0 (原 61 + 9).

### 9.2 实测 `[实测]`

- `node --check src/server-lifecycle.js` / `server.js` / `test/serverlifecycle.mjs`: exit 0; `node test/serverlifecycle.mjs`: 70/0; `node test/shutdowncheck.mjs`: 46/0 (真实关闭集成); `fwlint`: 659 文件零全角.
- 定向回归 `runall --iso --only=q06routes,admsec,p0fix,q05taskstate,selftest,admcheck`: 6/6 (2m06s), q06routes 931/0, q05taskstate 16/0 等; `packagesmoke`: 46/0; `runall --tier=quick`: 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (13:25:12 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 931/0, `serverlifecycle` 独立 70/0, `shutdowncheck` 独立 46/0, `selftest` 284/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T05-25-12.log`; 临时目录已自动删除.

### 9.3 Q-05 功能项状态

- 核心状态机竞态 (docs T-20261118-11 report 第 2-5 节),task-registry 命令门面 (第 6 节),缩略图排队取消 (第 7 节),字幕 per-waiter 取消与路由 close (第 8 节),子进程统一登记与真实退出等待 (本节) 均已实现.
- 独立验收记录 `verdict.md` 尚未出具; Q-06 领域模块/独立服务提取与 Q-07/Q-09/Q-10 剩余项未完成.
## 10. 续做 (2026-12-19 13:52 +08:00): 验收保留项修补 (字幕早断窗口 + 超时强制终止子进程)

- `/api/subtitle` (`src/routes/subtitle.js`): close 监听从探测之后提前到 `res.writableEnded/writableFinished` 预检后,`fsp.stat`/`probeSubInfo` 第一个 await 之前注册; 新增 clientGone 检查覆盖 stat/probe 返回后, 早断请求不探测/不抽取/不写响应, finally 在所有返回路径移除 res close 监听; 原有正常/错误/取消响应保持. 保留项中的 `stat/probe await 期间断开漏掉` 已修复, `q06routes` 新增 statDeferred/probeDeferred 早断断言 (935/0), 原缓存命中/无 ffmpeg 断言改为 close 已注册且 finally 移除一次.
- `server.js` `runChild`: doneObj 新增 `forceKill()` (`child.kill('SIGKILL')`, 已 exited 返回 false); 仍只在 close/确定无进程时 markExited.
- `src/server-lifecycle.js`: 硬上限 timeout 回调先遍历 `pendingChildExits` 调用 `forceKill`, 统计 forced; >0 时记日志 `关闭超时:强制终止未退出子进程 N 个` 与 diag `shutdown timeout forceKillChildren=N pending=M`, 再 closeAllConnections 与 finish('timeout'); 迟到 exitPromise 不二次 finish. 测试 `test/serverlifecycle.mjs` timeout 用例增加 forceKill 计数/日志/诊断断言 (70/0).
- 仍未修补的 verdict 保留项: convertPlayable 取消复查与 await rename 非原子窄窗; timeout 未输出 leftover PID 或任务计数清零的独立结构; 3 分钟长字幕无计时实测; prevMove 未入注册表/无稳定错误码; task-registry 为冻结门面而非完整状态机.

### 10.1 实测 `[实测]`

- `node --check src/routes/subtitle.js` / `src/server-lifecycle.js` / `server.js`: exit 0; `node test/q06routes.mjs`: 935/0; `node test/serverlifecycle.mjs`: 70/0; `node test/shutdowncheck.mjs`: 46/0; `fwlint`: 661 文件零全角.
- 定向回归 `runall --iso --only=q05taskstate,q06routes,admsec,p0fix,selftest,admcheck`: 6/6 (2m06s); `packagesmoke`: 46/0; `runall --tier=quick`: 9/9.
- 本轮未跑全量; 最近全量通过为 13:25:12 轮次 (17m57s, exit 0, selected=70 passed=69 failed=0 skipped=1), 早于本轮两处修补.
## 11. 续做 (2026-12-19 13:57 +08:00): convertPlayable 提交窗口取消保护

- `server.js` `convertPlayable`: 通过取消复查后,`await fsp.rename(tmp,out)` 前同步置 `token.committing=true`; rename 成功置 `committing=false, committed=true` 后才写完成事件/档位/日志; rename 抛错时复位 `committing=false` 并原样抛出 (外层 catch 仍清理 tmp).
- `src/task-registry.js` `cancelPlayJob`: 找到 rec 并排除 error 后先取同键 token; 若 `tok.committing || tok.committed` 为真直接返回 false, 不写 cancelled/cancelFrom/cancelledAt, 不调 abort. 这样 rename 已开始/已完成时取消不会被报告成功, 消除"取消返回 true 但产物随后落盘"窗口; rename 前取消仍走原 cancelled 复查并清理 tmp.
- `test/taskregistry.mjs`: 新增 3 条提交窗口断言 (committing 真 -> false 且记录/token 未变未 abort; committed 真 -> false; 标记清除后恢复可取消); 总数 98/0 (原 95 + 3).

### 11.1 实测 `[实测]`

- `node --check src/task-registry.js` / `server.js`: exit 0; `node test/taskregistry.mjs`: 98/0; `fwlint`: 661 文件零全角.
- 定向回归 `runall --iso --only=q06routes,playcancel,q05taskstate,q08methods,p0fix`: 5/5 (42.0s), q06routes 935/0, playcancel 19/0, q05taskstate 16/0 等; `node test/transcodecheck.mjs`: 131/0.
- 本轮未跑全量; 最近全量通过为 13:25:12 轮次 (17m57s, exit 0, selected=70 passed=69 failed=0 skipped=1), 早于本轮及上一轮修补.

### 11.2 仍未完成

- Q-05 保留项: timeout 未输出 leftover PID/任务计数清零结构; 3 分钟长字幕无计时实测; `prevMove` 未入注册表/无稳定错误码; task-registry 为冻结门面而非完整状态机.
- Q-06 领域模块/独立服务提取; Q-07/Q-09/Q-10 剩余项.
## 12. 续做 (2026-12-19 14:04 +08:00): 关闭超时输出 leftover PID 诊断

- `server.js` `runChild`: doneObj 在启动时记录 `pid = child.pid || 0`.
- `src/server-lifecycle.js`: 硬上限 timeout 时遍历 `pendingChildExits` 收集 `pid>0` 为 leftoverPids; 有强制终止或 leftoverPids 时日志 `关闭超时:强制终止未退出子进程 N 个, leftover PID <p1,p2>`; diag `shutdown timeout forceKillChildren=N pending=M leftoverPids=<pids>`; 再 closeAllConnections + finish('timeout').
- `test/serverlifecycle.mjs`: stubborn 句柄加 pid 4242 并断言日志/diag 包含 leftover PID 4242; 总数 70/0.

### 12.1 实测 `[实测]`

- `node --check server.js` / `src/server-lifecycle.js`: exit 0; `serverlifecycle` 70/0; `shutdowncheck` 46/0; `q06routes` 948/0; `fwlint` 662 文件零全角.
- `runall --tier=quick` 通过; `packagesmoke` 46/0; 全量隔离回归 `node test/runall.mjs --iso` (14:02:09 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 948/0, `selftest` 284/0, `q07behavior` 125/0, `q10ui` 13/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T06-02-09.log`; 临时目录已自动删除.

### 12.2 仍未完成

- Q-05 保留项: 3 分钟长字幕无计时实测; `prevMove` 未入注册表/无稳定错误码; task-registry 为冻结门面而非完整状态机; 任务计数清零结构未输出 (只有 leftover PID/强制终止数量).
- Q-06 领域模块/独立服务提取; Q-07/Q-09/Q-10 剩余项.
## 13. P1 续做 (2026-12-20 03:40-04:00 +08:00, lead 作为 admin-gate 自主推进): B1-B4 收尾

- B1 任务/子进程计数清零输出: `src/server-lifecycle.js` 新增可选依赖 `getTaskCounts`; `finish()` 内 (drained/timeout/error 三路, 先于 `onBeforeExit`) 写 out 行 `关闭时任务计数 (<how>): {json}` 与 diag 行 `shutdown counts how=<how> {json}`. `server.js` 装配 `getTaskCounts`: queues (taskRegistry.queueCounts), childHandles 数, childPids, subJobs/subWaiters, extSubJobs, inFlight, playJobs, playAbort. 实测临时实例 `/api/shutdown` 后 out 有 `关闭时任务计数 (drained): {... 全 0 ...}`, diag 有 `shutdown counts how=drained`; 带 Everything 助手 (auto 模式) 的临时实例关闭时日志 `Everything 助手已停用:服务正在关闭` 且在助手真实退出后 drained, 计数 childHandles=0.
- B1 `readDriveVolumes` 由游离 `execFile` 改为 `runChild(POWERSHELL, [...], 'readDriveVolumes', 6000, { out: true })`, 统一登记 childHandles, 失败回空表不变; 实测临时实例 auto 模式 `/api/browse` 200 返回 7 个盘 (显示名含卷标). `execFile` 在 server.js 已无调用点 (仅 execFileSync 保留).
- B1 Everything 助手 `evProc`: 登记进 `childHandles` (handle 含 exited/pid/exitPromise/abort/forceKill), child exit/error 时 markEvExited 注销并 resolve; abort 走 `evInterrupt` 清队列并杀进程; `evScheduleRestart` 与 `startEverything` 增加 `isDraining()` 守卫, 关闭期间不再安排重启或拉起新助手. `evProc.on(exit/error)` 改为 `evProc === child` 判定, 旧助手退出事件不会误杀新助手.
- B2 字幕 3 分钟清扫: 新模块 `src/subtitle-grace.js` (`sweepSubtitleJobs` 纯函数 + `createGraceSweeper`), server.js 仅保留 `SUB_GRACE_MS = 3 * 60 * 1000` 与 `SUB_SWEEP_MS = 30 * 1000` 默认值并 `setInterval(() => subGraceSweeper.sweep(), SUB_SWEEP_MS).unref()`; 规则不变: 未满 grace 跳过, waiters>0 跳过, 否则 abort 并记一条日志. 新测试 `test/subtitlegrace.mjs` 25/0: 注入时钟 (默认 3*60*1000) 验证未满/恰好/超过, 有 waiters 超过 10 分钟仍不中止, 最后等待者离开后下一次清扫中止, rec.at 刷新延后; 与 `src/subtitle-job-waiters.js` 集成: 两等待者 >3 分钟不中止, 第一个取消立即返回 cancelled 且共享任务继续, 最后一个离开才 job.abort 一次; 源码断言生产默认值与接线; 已登记 runall SUITES. `src/subtitle-grace.js` 加入 package 白名单, README src 计数 57/顶层 13.
- B3 prevMove 所有权与稳定错误码: 模块级 `prevJob`/`prevMoveReserved` 从 server.js 删除, 收口到 `src/task-registry.js` (`prevMoveBusy`, `tryReservePrevMove`, `releasePrevMoveReserve`, `isPrevMoveReserved`, `setPrevMoveReserved`, `beginPrevMove(job)`, `setPrevMoveJobError`, `getPrevMoveJob`, `prevMoveSnapshot`). `startPrevMove` 新 job 经 `beginPrevMove` 登记, 已有 running job 时抛 `Error('已经在搬了')` 带 `code='prev_move_busy'` 且不覆盖; `setPrevMoveJobError` 只改仍为 running 的当前 job, 迟到/已完成/已替换不覆盖. `sendJson` 的 `sendError(res, status, msg, code)` 支持可选第 4 参 code (不带时回包不变); `/api/thumbcache` POST prevMove 返回稳定错误码: 无旧位置 400 `prev_move_no_source`, 已在搬 409 `prev_move_busy`, 空间不足 400 `prev_move_no_space`. 保留原 HTTP 状态与 error 文案. `getThumbcacheRuntime`/`getThumbPostRuntime` 经 taskRegistry 读取. `test/q06routes.mjs` 形状断言与 mock 签名同步, 实测 948/0; `q05taskstate` 16/0 (真实并发 prevMove 200+409, 150 文件搬完); `taskregistry` 新增 14 条 prevMove 所有权断言 (112->119 含 B4).
- B4 取舍: task-registry 不扩成带 owner-generation 的全量状态机 (会与 Q-06 域服务提取重复搬家且风险高); 改为把剩余直接写字段收成显式命令: 新增 `beginPlayCommit(token)`/`endPlayCommit(token, ok)`/`isPlayCommitLocked(token)`; `convertPlayable` 的 rename 窗口改调 taskRegistry 命令, 不再直接写 `token.committing/committed`; `cancelPlayJob` 用 `isPlayCommitLocked`. `playAbort` 门面补只读 `size`. 新增 taskregistry 7 条断言 (119/0). owner-generation/完整状态机明确列为超范围取舍, 记录于 CONFLICTS/verdict 后续.
- 实测 `[实测]`: `node --check server.js` exit 0; `serverlifecycle` 70/0; `taskregistry` 119/0; `q06routes` 948/0; `shutdowncheck` 46/0; `q05taskstate` 16/0; `subtitlegrace` 25/0; `autocleanunit` 12/0; Node 22 隔离 `q05taskstate,taskregistry,serverlifecycle,shutdowncheck,subtitlegrace,q06routes` 6/6; `runall --tier=quick` 9/9; `packagesmoke` 46/0; `fwlint` 671 文件零全角.
- 阶段门禁: `node tools/dev/gate.mjs --full` (Node 26, 2026-12-20 03:54 启动, 20m40s) 日志 `docs/work/T-20261218-08/gate-full-2026-12-20a.log`: quick-static 9/9, package-smoke 46/0, iso-full ok 1240.7s `COUNTS selected=85 passed=84 failed=0 skipped=1` (唯一 skipped p1check 无 LS_PASS 按设计), doc 步骤失败 1 项仅因本轮新增 report 第 13 节段落含全角顿号/句号被 fwlint 检出 (当时的临时文档状态); 修正标点后重跑 `--only=quick-static,doc,package-smoke` 三步全通过 (doc 6/6, gate done failed=0).
## 14. P1 独立复验与附注清理 (2026-12-20 04:30 +08:00, lead)

- 独立验收者 q05-p1-verifier 对基线 `7f3cd4c9` 复验并写入 `docs/work/T-20261218-11/verdict-p1.md`: 结论 accepted with notes. B1-B4 均 PASS; 独立实测 serverlifecycle 70/0, taskregistry 119/0, q06routes 948/0, shutdowncheck 46/0, q05taskstate 16/0, subtitlegrace 25/0, autocleanunit 12/0, quick 9/9, fwlint 672 零全角; 自写临时探针确认 lifecycle drained/timeout/error 三路计数输出; 隔离实例 auto 模式 Everything 助手登记并在关闭时停用且退出后 PID 不存在; prevMove 无旧位置回 400 code=prev_move_no_source.
- 附注处理: `docs/current/ARCHITECTURE.md` 第 175-176 行更新为 P1 现状 (taskregistry 119/0, subtitle-grace, prevMove 入注册表+错误码, beginPlayCommit/endPlayCommit, getTaskCounts, evProc/readDriveVolumes 登记, 引用 verdict-p1.md); `docs/current/CONFLICTS.md` C-28 过时的 /api/subtitle 早断窗口表述改为已修补说明并记录 verdict-p1; `server.js` 移除已无调用点的 `execFile` 解构 (保留注释说明).
- 保留 (不阻塞): setPrevMoveJobError 按 state 判定而非 job 身份; 路由仍用 setPrevMoveReserved 而非 tryReservePrevMove (属未做的 owner-generation 范围); 仓库内未为计数输出/evProc/readDriveVolumes 路径写正式套件 (仅本轮临时实例实测与独立探针); A4 报告时间与文件 mtime 有约 1 分钟出入 (hash/diff 一致).
- 清理后复测: node --check server.js exit 0; quick 9/9; serverlifecycle 70/0; subtitlegrace 25/0; fwlint 672 零全角.