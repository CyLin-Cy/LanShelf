# T-20261218-11 Q-05 只读分析

状态: analysis (只读阶段, 未修改产品, 测试或当前契约)

任务: Q-05 收口所有后台任务状态机

证据基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`, `git status --short` 仅见未跟踪任务包目录 `[实测]`. 本轮未启动服务, 未运行测试, 未写产品文件. 除仓库状态与文件读取外, 下列结论均为 `[读码]` 或 `[推断]`; 计划背景只作 `[文档]` 线索.

## 1. 结论摘要

1. `src/task-registry.js` 仍是"队列加多张公开 Map"的形态. `inFlight`, `playJobs`, `playProg`, `playLoss`, `playAbort` 与 `playDone` 数组被直接返回给 `server.js`; 取消, 完成, 失败, 进度和队列状态分散在 `server.js`, `task-registry.js` 与各 `.finally` 中, 没有单一所有权. `[读码]`
2. `ensurePlayable` 的 `inFlight` 登记在 `await admitPlay` 与 `await probeAudioInfo` 之后. 同键并发在首个 await 前没有预占, 阻塞式 `/api/play` 可产生多个转换任务, 多个 `playAbort` token 与多个写同一 `out` 的 ffmpeg. `/api/play/status` 目前主要靠 `playStatus` 同步写入的 `playJobs` 记录挡住后续请求, 不是靠 `inFlight`; 两种入口混合或两个阻塞式请求仍存在竞态. `[读码]` + `[推断]`
3. 播放取消依赖 `playJobs` 记录与 `playAbort` token 两条路径. 在 token 尚未登记前取消只会写记录, 任务随后用空 `cancelled` token 照常启动; `convertPlayable` 在子进程退出后先写完成事件, `playLoss` 与 `lastTranscode`, 最后才检查取消并 rename, 取消成功与否缺少线性化点. `[读码]`
4. 字幕抽取没有单飞: `subJobs` 只登记不查重, 同键并发共用固定临时名 `.vtt.part`, 可同时起多个 ffmpeg 写同一临时文件. `subJobs` 的 `at` 只在开始时写入, 30 秒轮询的 3 分钟清扫器会在客户端仍在等待时终止合法长任务. 取消只在 `runChild` 尚未收尾时写入 `handle.cancelled`; 子进程退出后到 rename 前的取消可能丢失. 外挂字幕 ASS 路径另用固定 `.in.ass` / `.part`, 也没有单飞; 外挂 `.vtt` 直接 `writeFileSync` 非原子. `[读码]`
5. `prevMove` 当前路由在 `await collectPrevFiles` 前只检查 `prevJob.state`, 预占发生在 `startPrevMove` 内且已晚于路由的 await. 两个并发请求都能通过前置检查; 第二个 `startPrevMove` 抛错后被 `.catch` 捕获并无条件把全局 `prevJob.state` 改为 `error`, 覆盖第一个仍在运行的任务; 第二个 HTTP 请求仍回 200. 当前错误响应只有 `{error}`, 没有稳定错误码; `startPrevMove` 的 `已经在搬了` 没有映射为 409. `[读码]`
6. 关闭流程只遍历 `playAbort`, 不覆盖字幕, 缩略图, ffprobe, PowerShell 与 Everything 助手. `runChild` 没有全局子进程登记, `abort()` 调用 `child.kill()` 后立即 settle Promise, 不等待 `close`; `beginShutdown` 也不等子进程退出就 `sweepOwnCacheTmps` 并 `process.exit`. `[读码]`
7. `test/taskregistry.mjs` 当前直接断言并操作公开 Map, `test/serverlifecycle.mjs` 依赖 `getPlayAborts`, `test/gracetailcheck.mjs` 钉住旧临时文件形状, `test/dpcheck.mjs` 钉住 `server.js` 的 `function playJobsSnapshot()` / `function notePlayDone(` 薄转发. Q-05 改接口时必须同步改测试与保留兼容钉子. `[读码]`

## 2. 现状核对

### 2.1 task-registry 导出与内部容器

文件: `src/task-registry.js`

- `createTaskRegistry(deps)` 校验 `log`, `playTarget`, `toRel` 为函数与两个并发数为有限数 (`src/task-registry.js:39-49`). `[读码]`
- 常量: `GEN_QUEUE_MAX=200`, `PLAY_QUEUE_MAX=20`, `PLAY_JOB_TTL_MS=5*60*1000`, `PLAY_ERR_TTL_MS=20*1000`, `PLAY_DONE_MAX=20`. `[读码]`
- 内部容器: `genQueue` 数组, `genActive` 计数, `inFlight` Map, `playQueue` 数组, `playActive` 计数, `playJobs` Map, `playProg` Map, `playLoss` Map, `playDone` 数组, `playAbort` Map (`src/task-registry.js:52-111`). `[读码]`
- 调度: `withGenSlot(fn)` / `withPlaySlot(fn,key)` 同步入队并调用 `pump()` / `pumpPlay()`; 出队后通过 `Promise.resolve().then(job.fn)` 异步启动. 队列没有取消, 移除或关闭命令. `[读码]`
- 转封装查询与取消: `playJobsSnapshot`, `playQueueInfo`, `runningBlocking`, `findPlayJob`, `cancelPlayJob`, `countActiveConversions` (`src/task-registry.js:113-217`). `cancelPlayJob` 找到记录后先写 `rec.cancelled/cancelFrom/cancelledAt/lastSeen`, 再取 `playAbort.get(t.key)` 置 `tok.cancelled` 并调用 `tok.abort` (`src/task-registry.js:192-208`). 没有 token 时仍返回 `true`. `[读码]`
- 返回对象直接暴露 `inFlight`, `playJobs`, `playProg`, `playLoss`, `playDone`, `playAbort` (`src/task-registry.js:227-232`); `module.exports` 导出工厂与常量 (`src/task-registry.js:235`). `server.js` 解构后继续直接 `.get/.set/.delete/.has/.size` (`server.js:4948-4959`). `[读码]`
- 现有 `test/taskregistry.mjs` 明确断言六个容器类型并直接 `reg.inFlight.set(...)`, `reg.playJobs.set(...)`, `reg.playAbort.set(...)` (`test/taskregistry.mjs:50, 167-188, 215-232, 283-315`). Q-05 改为命令接口后该测试需要按新契约重写, 不能继续把可变 Map 当公开接口. `[读码]`

### 2.2 ensurePlayable, convertPlayable, inFlight, playJobs, playAbort

文件: `server.js`

#### ensurePlayable 的登记顺序

`ensurePlayable(abs, st, tkey)` (`server.js:7685-7716`):

1. 同步取 ffmpeg, 计算 `audioIdx`, `force`, `playTarget`, 同步查缓存命中 `playCacheHit(t)`; 命中直接返回. `[读码]`
2. 同步查 `inFlight.get(t.key)`; 有则直接返回已有 Promise. `[读码]`
3. `await admitPlay(...)` (`server.js:7700`). `[读码]`
4. `await probeAudioInfo(abs, st)` (`server.js:7704`). `[读码]`
5. 新建 token `{ cancelled: '', abort: null }`, `playAbort.set(key, token)` (`server.js:7706-7707`). `[读码]`
6. 调用 `withPlaySlot(..., t.key)` 创建 task, 在 `.finally` 中按 `t.key` / `key` 清理, 然后才 `inFlight.set(t.key, task)` (`server.js:7708-7714`). `[读码]`

问题:

- 第 2 步到第 6 步之间有两个 await, 第 6 步之前没有 `inFlight` 记录. 两个同键调用都可以在第 2 步看到空, 然后都通过准入和探测, 各自创建 token 与 `withPlaySlot` 任务. `[读码]` + `[推断]`
- 每个并发任务都使用相同 `t.out`; `convertPlayable` 的临时名只含 `pid` 与 `Date.now()` (`server.js:7389`), 同一毫秒内启动的并发任务还可能共用临时名; 即使毫秒不同, 也会各自 rename 到同一个 `out`. `[读码]` + `[推断]`
- `playAbort.set(key, token)` 会覆盖前一个 token; `cancelPlayJob` 只能拿到最后登记的 token, 前一个 ffmpeg 可能无法取消. `inFlight` 的 `.finally` 以 `t.key` 删除, `playAbort` 的 `.finally` 以 `key` 比较 token. 当前调用点传 `key === t.key`, 但 API 允许二者不同, 是潜在错配. `[读码]`
- `playStatus` 的后台路径在 `playJobs.set(t.key, rec)` 后同步调用 `ensurePlayable` (`server.js:7827-7831`). 第二个 `/api/play/status` 看到 `playJobs` 记录后直接返回 `converting:true` (`server.js:7751, 7808-7820`), 所以现有并发 status 用例不一定触发 `inFlight` 竞态; 但两个阻塞式 `/api/play` 都只在各自路由中建立/复用 `playJobs` 记录 (`server.js:12613-12617`) 后调用 `ensurePlayable`, 在 `inFlight` 为空时都会进入 await, 仍可重复起任务. `[读码]` + `[推断]`
- `/api/play/status` 路由自身在调用 `playStatus(... start:true)` 前也先 `await admitPlay` (`server.js:12384-12430`); 两个请求可同时通过路由准入, 之后第一个同步写 `playJobs`, 第二个在 `playStatus` 中看到记录而返回, 这是当前 status 路径偶然得到的去重, 不是注册表保证. `[读码]`

#### convertPlayable 的取消与写回

`convertPlayable(...)` (`server.js:7375-7678`):

- 启动阶段有 `await trimPlayCache` (`7379`), `await planTrim` (`7381`), `await fsp.mkdir` (`7388`), `await probeDurationSec` (`7392`), 以及循环内的 `await hwEncoderPreflight` (`7526`). `cancelled()` 在档位循环开头 (`7566`), 子进程失败处理 (`7591`), 成功之后 rename 之前 (`7667`) 才检查; 前面的清理, 探测与预检没有统一 checkpoint. `[读码]`
- 成功路径先 `notePlayDone(...)` (`7627`), 再写 `playLoss.set(out, ...)` (`7640`), 再写 `lastTranscode` (`7647`), 再 break 循环, 最后才检查 `cancelled()` (`7667`) 并 `await fsp.rename(tmp, out)` (`7671`). 取消若落在这段窗口内, 完成事件和档位记录可能已经对外可见, 但最终产物被丢弃. `[读码]`
- `runChild` 的 `abort()` 在 `done` 已置位时返回 `false`, 不写 `doneObj.cancelled` (`server.js:6176-6186`). `convertPlayable` 的 token 由 `cancelPlayJob` 另行置 `tok.cancelled`, 所以它比字幕多一层保护; 但取消必须先能拿到 token, 且 `playJobs` 记录存在. `[读码]`
- `playStatus` 的后台 `.then` 成功直接删除 `playJobs` (`7833-7834`), 失败时写 `rec.error/failedAt` 或记录取消, 并设置 5 分钟 TTL 定时器 (`7835-7846`). 阻塞式 `/api/play` 在 `finally` 中只删除自己创建的记录 (`12652-12657`). 两套路径各自改记录, 没有 owner/generation 校验; 旧任务回调可能删除或改写新任务记录. `[读码]` + `[推断]`

#### 现有并发测试的覆盖边界

`test/transcodecheck.mjs`:

- 第 3 节发送 4 个并发 `/api/play/status` 与 5 个并发阻塞式 `/api/play` (`test/transcodecheck.mjs:395-410`). status 去重主要来自 `playJobs` 记录; 阻塞式测试依赖 `probeAudioInfo` 的 ffprobe await 窗口, 但请求到达与事件循环时序不固定, 不是可稳定复现首 await 竞态的单元测试. `[读码]` + `[推断]`
- 第 6, 10, 15, 16 节覆盖运行中取消, 阻塞式取消, force 键取消与取消记录不自动重开 (`test/transcodecheck.mjs:459-483, 639-673, 764-861`); 未覆盖 token 登记前取消, 子进程退出后到 rename 前取消, 或两个不同键/新旧 generation 的归属隔离. `[读码]`

### 2.3 字幕抽取, 3 分钟清扫器与临时文件

文件: `server.js`

- 内嵌字幕 `subCachePaths(abs, st, track, codec)` 用 `abs|size|mtime|track|codec` 的 sha1 前 16 位生成 `vtt` 与 `meta` 路径 (`server.js:7891-7898`). `[读码]`
- `subJobs` 是 `Map`; `SUB_GRACE_MS=3*60*1000`; 30 秒一次的 `setInterval(...).unref()` 遍历 `subJobs`, 当 `now - rec.at >= SUB_GRACE_MS` 调用 `rec.abort(...)`, 删除记录并记日志 (`server.js:8203-8216`). `[读码]`
- `extractSubtitle(ff, abs, st, track, codec, onJob)` (`server.js:8221-8259`):
  - 命中 `readSubCache(p.meta)` 直接返回; 否则同步建目录, 固定 `tmp = p.vtt + '.part'` (`8226`), 任务键 `${abs}|${track}` (`8228`).
  - 直接 `subJobs.set(key, { at: Date.now(), tmp, abort })`, 没有 `subJobs.get/has` 单飞判断 (`8229`).
  - `onJob` 只把 `handle.abort` 包装成回调 (`8230`), 不提供独立的取消标志; `handle` 是 `{ cancelled: null, abort: null }` (`8227`).
  - `runChild` 成功后检查临时文件大小与 `handle.cancelled` (`8242-8244`), `fs.renameSync(tmp, p.vtt)` (`8245`), 再用 `writeFileAtomic(p.meta, ...)` 写元数据 (`8246-8249`).
  - catch 删除 `tmp`, 若 `handle.cancelled` 则返回 `{ready:false,cancelled}`; finally 无条件 `subJobs.delete(key)` (`8252-8258`). `[读码]`
- 路由 `/api/subtitle` (`server.js:12476-12529`):
  - 先 `probeSubInfo` 与缓存命中检查; 建立 `onAbort` 闭包; `req.on('close', abortMe)` (`12507`); `res.writableEnded` 时直接 return (`12508`); `await extractSubtitle(..., (ab)=>{ onAbort=ab; })` (`12510`); finally 移除 close 监听 (`12526-12528`). `[读码]`
  - 路由没有定期刷新 `subJobs` 的 `at`, 也没有 waiter/lease 计数. 客户端仍连接并等待时, 3 分钟清扫器仍会按启动时间终止任务. `[读码]` + `[推断]`
  - `req.on('close')` 的触发时机依赖 Node 版本语义: 现代 Node 的 `IncomingMessage` close 在请求完成时即可触发, 不必然等价于响应连接断开. 该处应以实际断开测试验证; 从设计上应同时监听 `res` close 与 `req` aborted, 并用 `res.writableFinished` 判定. `[推断]` (待 Q-05 实施后用断开集成测试钉住)
- 外挂字幕:
  - `assToVtt(subAbs, outBase)` 固定 `tmpIn = outBase + '.in.ass'`, `tmpOut = outBase + '.part'`, 写入 `assTmpPaths` Set, 调 `runChild` 时没有传 `done` 句柄, 所以无法被路由取消或关闭注册表按任务取消; finally 用同步 `unlinkSync` 清理 (`server.js:8122-8145`). `[读码]`
  - `extractExtSubtitle(...)` 没有单飞或任务记录; ASS 路径调 `assToVtt`; `.srt/.vtt` 在 JS 中同步读并转换; 最终 `fs.writeFileSync(cp.vtt, vttText, 'utf8')` 直接写正式缓存 (`server.js:8149-8173`). 写 `.vtt` 不是临时文件加 rename, 进程中断可能留下截断正式文件; 并发同键会互相覆盖或共同写固定临时名. `[读码]`
  - `writeFileAtomic` 来自 `src/config-store.js`, 用固定 `file + '.tmp'`, 同步 `writeFileSync` 后 `renameSync`, 失败清理临时文件 (`src/config-store.js:38-50`). 单进程同步调用内部不会交错, 但任务输出共享固定 `.tmp` 不适合作为并发/崩溃安全的唯一临时文件方案. `[读码]`
- 清扫与关闭清理:
  - `sweepCacheTmps(opts)` 启动全清 (`all:true`) 或周期只清超过 24 小时的临时文件; 匹配 `CACHE_TMP_RE`, `CACHE_PLAY_TMP_RE` 与字幕 `/\.(vtt\.part|in\.ass|part)$/i` (`server.js:6044-6069`). 启动前在 `main()` 调用 `await sweepCacheTmps({all:true}); await sweepSubOrphans();` (`server.js:13238-13244`). `[读码]`
  - `sweepSubOrphans()` 只删没有配对 `.vtt` 的 `.json`; 没有配对 `.json` 的 `.vtt` 不在这里处理 (`server.js:6071-6089`). `[读码]`
  - `sweepOwnCacheTmps()` 关闭时同步扫描缓存根, 缩略图/转封装按文件名里的当前 pid 判断, 字幕靠 `subJobs` 的 `rec.tmp` 与 `assTmpPaths` 判断 (`server.js:6703-6738`). `[读码]`
- 当前没有针对 `/api/subtitle` 的并发/长时/断开专项测试; `test/selftest.js` 只覆盖前端请求路径, `test/gracetailcheck.mjs` 只验证关闭时对假临时文件的清理, `test/p0fix.mjs` 覆盖启动/周期半成品清理. `[读码]`

### 2.4 prevMove, prevJob 与错误码

文件: `server.js`

- `prevJob` 是模块级单变量 (`server.js:1672`), 快照直接读它并下发 (`server.js:11526-11534`). `[读码]`
- `runPrevMove(list, job)` (`server.js:1736-1801`):
  - 每个文件 `lstat`, 临时文件直接删, 目标已存在则按大小同/不同计 `same`/`kept`, 否则建目录, 生成 `tmp = f.dst + '.' + process.pid + '.' + Date.now() + '.tmp'` (`1761`), `copyFile` 后 `rename` 到 `f.dst`, 再尽量回写 mtime (`1762-1766`). `[读码]`
  - 复制/rename 异常只在 catch 中写 `job.error = job.error || e.message` (`1770-1772`), 不清理 `tmp`, 不中断后续文件; 最终 `job.state = job.remainFiles > 0 ? 'partial' : 'done'` (`1793`), 即使 `job.error` 非空也可能标 `done`. `[读码]`
  - 结束后删除源文件, 统计 `undeleted/remainFiles/remainBytes`, 全部清空则 `setThumbCfg({...prevDir:''})`; 调用 `invalidateCacheStat()` / `invalidatePrevStat()` (`1775-1800`). `[读码]`
- `startPrevMove(list)` (`server.js:1803-1816`):
  - 同步检查 `prevJob && prevJob.state === 'running'` 并 `throw new Error('已经在搬了')` (`1804`); 新建 job, `prevJob = job` (`1811`); 首个 await 为 `job.totalBytes = await prevCopyBytes(list)` (`1813`), 然后 `await runPrevMove` (`1814`). `[读码]`
- 路由 `/api/thumbcache` `action === 'prevMove'` (`server.js:10657-10682`):
  - `prevSafe()` 空 -> `400 旧位置已经没有了` (`10658-10659`). `[读码]`
  - `prevJob.state === 'running'` -> `409 已经在搬了, 等这一趟结束` (`10660-10662`). `[读码]`
  - 之后 `await collectPrevFiles(pdir)` (`10667`) 与 `await prevCopyBytes(list)` (`10670`) 在前置检查之后; 期间 `prevJob` 仍未预占. 两个并发请求都可穿过 10660. `[读码]` + `[推断]`
  - `startPrevMove(list).catch((e) => { if (prevJob) { prevJob.state = 'error'; prevJob.error = e.message; } ... })` (`10677-10680`) 不校验 `prevJob` 是否仍是本次 job; 第二个请求的 `startPrevMove` 抛 `已经在搬了`, catch 把第一个运行中的 job 改成 `error`. 随后 `return sendJson(res, 200, { job: prevJob })` (`10681`), 所以第二个请求既得到 200, 又污染全局快照. `[读码]` + `[推断]`
  - 空间不足 -> `400` (`10669-10674`). `prevClear` 在搬运中 -> `409 正在搬运, 等这一趟结束再操作` (`10624-10628`). `[读码]`
- 错误响应 `sendError(res, status, msg)` 只写 `{ error: msg }` (`server.js:9949-9951`), 当前没有 `code` 字段; `startPrevMove` 的 `已经在搬了` 没有 HTTP 状态映射. `prevJob.state` 的现有取值: `running`, `done`, `partial`, 以及 catch 写入的 `error`. `[读码]`
- 现有 `test/cachecheck.mjs` 只覆盖单请求成功搬运与计数 (`test/cachecheck.mjs:404-464`), 未覆盖并发 `prevMove`, `prevClear` 竞态, 失败回调所有权或临时文件清理. `[读码]`

### 2.5 关闭流程与子进程注册

文件: `server.js`, `src/server-lifecycle.js`

- `createServerLifecycle` 依赖 `getPlayAborts`, `getServer`, `getSyncClients`, `closeSyncClient`, `onBeforeExit`, `exit` (`src/server-lifecycle.js:28-40`). `beginShutdown(reason, exitCode)` (`48-97`):
  - `shutdownStarted` 幂等, `draining=true`; 关闭全部 SSE 客户端; 遍历 `getPlayAborts().values()`, 设置 `tok.cancelled='服务正在关闭'` 并调用 `tok.abort` (`69-80`). `[读码]`
  - `server.close(() => finish('drained'))`, `closeIdleConnections`, `setTimeout` 到 `DRAIN_MAX_MS` 后 `closeAllConnections` + `finish('timeout')` (`81-93`). `[读码]`
  - `finish(how)` 先 `onBeforeExit`, 再记结束日志, 最后 `exit(code)` (`55-66`). 没有等待子进程 close 的机制. `[读码]`
- `server.js` 装配时 `getPlayAborts: () => playAbort`, `onBeforeExit` 调用 `sweepOwnCacheTmps()` 并记日志/诊断 (`server.js:13066-13080`). `DRAIN_MAX_MS` 默认 3000, 下限 100 (`src/server-lifecycle.js:41`). `[读码]`
- `runChild(cmd, args, label, timeoutMs, hooks)` (`server.js:6135-6206`):
  - 每次直接 `spawn(cmd, args, {windowsHide:true})` (`6138`), 没有全局注册表.
  - `finish` 清定时器, 正常收尾清 `doneObj.cancelled` (`6144-6156`); timeout/stall 直接 `child.kill()` 后 `finish(reject, ...)` (`6157-6172`).
  - `doneObj.abort` 设置 `cancelled/cancelReason`, `child.kill()`, 立即 `finish(reject, ...)` (`6176-6186`); `hooks.onChild(doneObj)` 才把 `doneObj.abort` 交给调用方 (`6187`). `[读码]`
  - 子进程 close 只在 `child.on('close')` 触发 resolve/reject (`6202-6204`), 但 abort 分支在 close 前已经 reject; 槽位可能在子进程仍持文件时释放. `[读码]` + `[推断]`
- 当前异步子进程调用点:
  - `runChild` 被 `runImageThumb` 的 PowerShell 路径 (`server.js:6208-6214` 经 `runPsThumb`), `runFfmpegOnce` (`6861-6867`), `probeDurationSec` (`7217-7250` 附近 `7239`), `probeVideoDims` (`7285`), `convertPlayable` (`7580`), `assToVtt` (`8132`), `extractSubtitle` (`8234`), `probeSubInfo` (`9462`), `probeAudioInfo` (`9553`) 使用. `[读码]`
  - 直接 `spawn`: Everything 助手 `evProc = spawn(ps, ...)` (`server.js:4466`), 独立 explorer `spawn('explorer', ..., {detached:true, stdio:'ignore'}).unref()` (`10652`). `[读码]`
  - 异步 `execFile`: `readDriveVolumes()` 启动 PowerShell 读盘符卷标 (`server.js:1196-1214`). `[读码]`
  - 同步 `execFileSync`: 可移动盘判断 (`287`), ffmpeg 候选 `-version` (`754, 762`), 编码器探测 (`785, 804`), token 权限 `icacls` (`1637`), PowerShell 可用性 (`6633`), 设置页探测 (`10948`), 控制台代码页 (`13143, 13146`). 这些在事件循环中同步阻塞, 无法被 `beginShutdown` 中断, 但各有 4 到 15 秒超时. `[读码]`
- 关闭时当前只 abort `playAbort` 中的句柄; 字幕 `subJobs`, `assToVtt` 的 `assTmpPaths`, 缩略图与 ffprobe 的 `runChild`, `evProc` 与 `readDriveVolumes` 都不在关闭取消范围. `[读码]`
- `test/serverlifecycle.mjs` 以 `getPlayAborts` 构造桩并断言关闭顺序 (`test/serverlifecycle.mjs:24-50, 65-90`); `test/shutdowncheck.mjs` 只验证 HTTP 关闭与 SSE/超时, 没有运行中的子进程 (`test/shutdowncheck.mjs:114-310`); `test/gracetailcheck.mjs` 验证假临时文件清理但未启动真实子进程 (`test/gracetailcheck.mjs:249-286`). `[读码]`

## 3. 目标设计

### 3.1 命令式任务接口与同步预占

目标: 内部容器私有, 所有状态迁移经命令; `start/reserve` 必须是非 async 同步函数, 在返回前完成查重, 建任务与入队/入 map, 首个 await 只能发生在 worker 内部.

建议接口形态 (名称可在实施时按现有风格微调, 语义固定):

```js
const registry = createTaskRegistry({
  log,
  playTarget,
  toRel,
  genConcurrency,
  playConcurrency,
  now,
  timers,
});

// 同步预占并调度. 不是 async 函数.
const r = registry.start({
  kind: 'play' | 'subtitle' | 'move' | 'thumb',
  key,                    // 必须由调用方同步算出; 任务内部不得改变
  meta,                   // 只读业务字段, 由 registry 复制/冻结
  queue: 'play' | 'gen' | null,
  policy: 'share' | 'exclusive',
  onTerminal: 'keep' | 'replace' | 'remove',
  run: (task) => Promise<T>,
});
// r: { ok: true, task, promise }
// 或 { ok: false, reason: 'busy' | 'queue_full' | 'shutting_down', task?, error? }
```

`task` 是只有 owner 可用的控制句柄, 不暴露内部 Map:

```js
task.id, task.key, task.kind, task.generation // 只读标识
task.isCancelled()
task.checkpoint()        // 已取消则抛取消错误; 每个 await 后, spawn 前, rename 前调用
task.touch()             // 更新 lastSeen, 供 /api/play/status 与阻塞心跳
task.setProgress(patch)  // 供快照读取, 不直接改内部表
task.onCancel(fn)        // 登记取消回调; 已取消时立即调用
task.setChild(childHandle) // 或 task.onCancel(() => childHandle.kill(reason))
task.beginCommit()       // 原子检查未取消并把状态置为 committing; 返回 false 表示已不能提交
task.trackTemp(p)        // 登记本任务拥有的临时文件, 供关闭清理
```

registry 公开命令 (均为同步或显式异步的窄接口):

```js
registry.cancel(kind, key, { reason, from }) // 只影响当前 owner; 返回 boolean 或 { stopped, state }
registry.get(kind, key)                     // 只读快照, 不是可变记录
registry.snapshot()                         // 等价现有 playJobsSnapshot / queueInfo 的组合视图
registry.queueInfo(key)                     // 排队位置/阻塞者
registry.counts()                           // 各 kind 的 active/queued/cancelled/failed
registry.noteDone(...)                      // 有界完成事件
registry.noteLoss(out, info) / getLoss(out) // 有界档位记录
registry.shutdown({ reason, budgetMs })     // 取消全部任务, 清队列, 终止登记子进程, 等关闭
registry.stats()                            // 诊断: active/terminal/children/leftover
```

关键语义:

1. `start` 在调用栈内同步完成: 计算/接收 key, 查现有任务, 若 `busy` 直接返回; 若队列有空位则同步入队并建立 Promise; 若 `queue_full` 同步返回错误. 此时还没有执行任何 `await`; `run(task)` 只能由队列泵或微任务调用. `[设计]`
2. 同键 `policy:'share'` 返回同一任务句柄与 Promise; `policy:'exclusive'` 返回 `busy` (供 `prevMove` 和 `prevClear`). 不同 kind 用独立命名空间, 避免缩略图键与播放键字符串偶然冲突. `[设计]`
3. 内部单表按 `kind:key` 保存任务记录; `playJobs`, `playProg`, `playLoss`, `playAbort`, `inFlight` 不再作为可变对象导出. 外部只拿快照与句柄; `playProg` 等可由任务记录派生或内部私有表维护. `[设计]`
4. 任务状态机: `reserved` -> `queued` -> `running` -> `committing` -> `succeeded`; 或 `failed` / `cancelled`. `cancelling` 是 `running/queued` 取消后的过渡态, 直到子进程关闭与清理完成才进入 `cancelled`; 取消后不允许再进入 `committing`. `[设计]`
5. 所有回调 (`.finally`, 子进程 close, 定时器, 取消回调) 必须携带 `task.id/generation`; registry 修改或删除记录前校验 `current === task`. 旧 generation 的收尾不能删除或覆盖新任务. `[设计]`
6. 取消线性化: `cancel` 仅在 `reserved/queued/running` 且未 `committing` 时成功; 成功时同步置 `cancelReason`, 标记所有已登记或将来登记的 abort 回调, 若在队列中直接移除并 reject, 若运行中调用 abort. worker 在 `beginCommit()` 成功之后才允许发起最终 rename; `cancel` 遇到 `committing/succeeded/failed/cancelled` 返回 `false`. 因此 `cancel` 返回成功不可能伴随随后产物落盘. `[设计]`
7. `checkpoint` 必须放在每个外部 await 之后, 子进程 spawn 前与最终提交前; 在 `probeAudioInfo`, `admitPlay`, `trimPlayCache`, `planTrim`, `hwEncoderPreflight`, `runChild`, `fsp.stat` 等边界均检查. `[设计]`
8. `beginCommit` 之前的成功副作用 (`notePlayDone`, `playLoss`, `lastTranscode`, `playDone` 事件) 必须移到提交成功之后; 避免取消后仍发出完成通知. `[设计]`

### 3.2 播放不变量

目标: 同键 N 个并发 `/api/play` 或 `/api/play/status` 只产生一个 ffmpeg 与一个缓存产物; 取消只作用于所属任务; 无取消后落盘或跨任务覆盖.

- 统一入口: `/api/play/status`, `/api/play`, `/api/play/cancel`, `/api/play/ack` 都只通过 registry 查询/取消/启动, 不再各自维护 `playJobs`/`playAbort`/`inFlight` 的写操作. `[设计]`
- `/api/play/status` 保持 `start:false` 只读语义; 需要启动时先做路由级只读准入, 再调用 `registry.start({kind:'play', key:t.key, policy:'share', ...})`. `start` 同步预占; 若同键已有任务返回现有任务, 若已取消/失败按现有 retry/TTL 规则决定是否替换 terminal 记录; 替换仅在旧任务已 settle 后进行, 不能与旧任务并行. `[设计]`
- `/api/play` 阻塞式不再自己创建 `playJobs` 记录; 它调用同一个 `start`, 传入 `meta.blocking=true` 并更新 `touch`. 客户端断开按现有用户规则只记日志不取消; 显式 `/api/play/cancel` 取消当前 owner. 若两个阻塞式请求同键, 第二个共享同一个 Promise, 只产生一个 ffmpeg; 两者都等待同一产物. `[设计]`
- worker 的第一步在已预占状态下再查一次 `playCacheHit`: 若另一个任务/前一轮已产出缓存, 直接提交成功并释放, 不启动 ffmpeg; 随后做 `admitPlay` 与 `probeAudioInfo`, 每个 await 后 `checkpoint`. 准入拒绝 (`e.refused`) 属于拒绝而不是负缓存失败: 任务以 refused 结果结束, 不写 `playJobs` 的 error 负缓存; 保持现有 `/api/play/status` 拒绝卡语义. `[设计]`
- `playTarget` 计算一次 `t` 后固定使用 `t.key` 作为所有内部键; `playAbort` 不再单独暴露 Map, 取消通过任务记录调用 `task` 登记的 abort 回调. token 的 `abort` 由 `runChild` 的 child handle 提供; 若取消发生在 child spawn 前, `onCancel` 已标记, worker 在 spawn 前 checkpoint 阻止启动; 若取消发生在 spawn 后, child handle 终止子进程并等待 close. `[设计]`
- `convertPlayable` 使用任务提供的唯一临时路径 (见 3.5); 在 `beginCommit()` 前检查取消; 提交成功后依次更新 `playLoss`, `notePlayDone`, `lastTranscode`, 再返回产物路径. `[设计]`
- 记录保留与快照: `succeeded` 立即从活动视图消失, `cancelled` 保留 5 分钟 TTL, `failed` 保留 20 秒负缓存并支持 `retry=1`; `findPlayJob` 的普通/强制双键查询语义保留, 但通过 registry 查询函数实现; `playJobsSnapshot` 返回字段与顺序保持兼容, 只报未取消/未失败的活动任务. `[设计]`
- 取消归属: `cancel(kind, key)` 只取消当前 key 的当前 generation; `force/plain` 双键查找只用于定位目标任务, 不取消另一键正在运行的任务; 旧任务 `.finally` 不能删除新任务. `[设计]`

### 3.3 字幕不变量

目标: 同字幕单任务; 超过 3 分钟的合法抽取在客户端仍等待时继续; 客户端断开及时停止; 唯一临时文件与原子落盘.

- 字幕任务键必须使用完整缓存身份, 不能只用 `${abs}|${track}`. 内嵌使用 `p.vtt` 或 `${abs}|${size}|${round(mtime)}|${track}|${codec}` 的规范化键; 外挂使用 `cp.vtt` / `extSubCachePaths` 的完整身份. 文件替换, 换轨或 codec 变化产生新键. `[设计]`
- 统一经 `registry.start({kind:'subtitle', key, policy:'share', ...})`; 同键并发共享一个任务与一个 Promise, 不重复 spawn. 内嵌与外挂 ASS 的 ffmpeg 都通过 `runChild` 并登记 child handle; 外挂 `.srt/.vtt` 的 JS 转换也走同一任务壳以复用单飞与原子写. `[设计]`
- 去除基于 `rec.at` 的 3 分钟清扫器. 生命周期由 waiter/lease 管理:
  - 每个等待中的 HTTP 请求调用 `task.addWaiter()`; 响应结束或断开时 `task.releaseWaiter()`.
  - 监听 `res.on('close', ...)` 且用 `!res.writableFinished` 判定异常断开, 同时监听 `req.on('aborted', ...)`; 不能只依赖 `req.on('close')` 的版本相关语义. `[设计]`
  - 仍有 waiter 时, 不因墙钟时间取消; 只有 `runChild` 自身的 2 小时超时/10 分钟 stall 与关闭流程可以终止.
  - 最后一个 waiter 离开时调用 `cancel(kind,key,{reason:'客户端已断开',from:'gone'})`; 第二个客户端仍连接时第一个断开不取消.
  - 若需要兜底清理异常泄漏的 waiter, 只能按 waiter 计数/心跳或显式超时, 不能把"超过 3 分钟"当作无人等待. `[设计]`
- 任务执行:
  - 同步预占后创建唯一临时路径; 内嵌 ffmpeg 输出到唯一 `.part`, 成功后 `checkpoint`, 检查非空, `beginCommit`, 将临时 `.vtt` rename 为正式 `p.vtt`, 再原子写 `.json` 元数据; 元数据是提交标记, `readSubCache` 仍校验 `.vtt` 存在且大小匹配. `[设计]`
  - 外挂 ASS 的输入/输出临时文件也按任务唯一命名 (`outBase` 加 task id/seq 的 `.in.ass` 与 `.part`), 不共享固定路径; 转换文本后同样走原子发布. `[设计]`
  - 外挂 `.srt/.vtt` 不再 `fs.writeFileSync(cp.vtt)`, 写唯一临时文件后 rename; 保留原有返回值 `{ready,bytes,cached,kind}` 与错误文案. `[设计]`
  - 失败/取消清理只删除本任务登记的临时文件; 提交后若元数据写失败, 任务标记失败并尽力移除本次发布的 `.vtt`, 不让无元数据文件被当作命中. `[设计]`
  - 不再使用无条件 `subJobs.delete(key)`; registry 以 task 身份释放; 若保留兼容的 `subJobs` 视图, 仅由 registry 内部维护. `[设计]`

### 3.4 prevMove 互斥, 所有权与错误码

目标: 两个并发 `prevMove` 仅一个成功, 另一个 409; 运行中 job 不被覆盖; 失败只改所属 job; 临时文件不残留.

- `prevMove` 作为 registry 中的 `kind:'move'`, `key:'prevMove'`, `policy:'exclusive'` 任务. 不再依赖模块级 `prevJob` 做互斥; 若保留 `prevJob` 变量, 它只是当前 owner 任务的只读快照来源, 写入必须经 registry. `[设计]`
- 路由顺序:
  1. 同步 `prevSafe()`; 无旧位置 -> 400 (`code:'prev_move_no_source'` 可作为新增字段, 保留 `error` 文案). `[设计]`
  2. 同步 `registry.start({kind:'move', key:'prevMove', policy:'exclusive', ...})`; 已有活动/准备中任务 -> 409 (`error:'已经在搬了, 等这一趟结束'`, 新增 `code:'prev_move_busy'`). 此步必须在 `collectPrevFiles` 等任何 await 之前完成, 让两个并发请求严格只有一个成功. `[设计]`
  3. 首个 await 只发生在已预占任务的准备/搬运内部. 空间前检 (`collectPrevFiles`, `cacheFreeBytes`, `prevCopyBytes`) 可在预占后执行; 不足 -> 释放任务并返回 400 (`code:'prev_move_no_space'`, 保持现有 error 文案); 成功则异步运行 `runPrevMove`, 立即返回 200 `{job: snapshot}`. `[设计]`
  4. `prevClear` 用同一 registry 锁查询; 有活动 `prevMove` -> 409 (`code:'prev_move_busy'`, 保留文案). 建议同时评估 `setDir` 在搬运中是否返回 409, 避免目标 `cacheDir()` 变化导致搬运目标漂移. `[设计]`
- 所有权与失败写回:
  - `startPrevMove` 不再用 `.catch` 直接改全局 `prevJob`; catch 只在 `registry.isCurrent(job)` 为真时把该 job 标记 failed/error, 不触碰其他任务. 若第二个请求收到 busy, 它直接回 409, 不进入 catch 的全局写. `[设计]`
  - `runPrevMove` 每个文件维护唯一临时路径 (含任务 id/序号), 复制或 rename 失败时立即清理该临时文件; `job.error` 记录首个错误但不覆盖其他任务; 最终状态按现有语义输出 `done/partial` 并在存在错误时保留 `error`; 顶层致命异常进入 `error` 状态并释放锁. `[设计]`
  - 快照字段保持 `prevMove` 现有键集 (`id,state,total,done,moved,same,kept,keptBytes,removedTmp,totalBytes,movedBytes,undeleted,undeletedBytes,remainFiles,remainBytes,error`), 由 registry 生成副本. `[设计]`
- 错误码策略: 保留 HTTP 状态 400/409/200 与现有中文 `error` 文本; 新增稳定 `code` 供 Q-05 测试和前端后续使用, 至少 `prev_move_no_source`, `prev_move_busy`, `prev_move_no_space`, `prev_move_failed`. 当前 `sendError` 只发 `{error}`; 若需要保留全部旧客户端兼容, `sendError` 可加可选 `code` 字段, 不改变旧字段. `[设计]`

### 3.5 唯一临时文件与原子落盘

- 所有任务产物的临时路径由任务上下文生成并登记, 格式为同目录, 唯一且可被清理路径识别:
  - 缩略图: `<40hex>.<jpg|webp>.<pid>.<uniqueNumeric>.tmp` (保留 `CACHE_TMP_RE` 匹配). `[设计]`
  - 转封装: `<40hex>.mp4.<pid>.<uniqueNumeric>.tmp` (保留 `CACHE_PLAY_TMP_RE` 匹配). `[设计]`
  - 内嵌字幕: `<base>.vtt.<pid>.<seq>.part` 或等价唯一后缀; 外挂 ASS: `<base>.<pid>.<seq>.in.ass` 与 `<base>.<pid>.<seq>.part`; 匹配现有 `sweepCacheTmps` 的后缀模式, 同时由任务登记精确路径. `[设计]`
  - 搬运: `<dst>.<pid>.<taskId>.<seq>.tmp`, 写入目标同目录, 失败清理. `[设计]`
  - 元数据: 不使用固定 `file + '.tmp'` 作为任务并发临时名; 在目标目录用唯一临时文件写 JSON 后 rename. 配置存储的 `writeFileAtomic` 可保持现状, 任务输出走新的唯一原子写辅助函数. `[设计]`
- 原子发布顺序:
  1. 写临时文件 (内容完整, 必要时 flush/close), 校验大小/非空. `[设计]`
  2. `checkpoint` 后 `beginCommit()`; 只有成功才能继续. `[设计]`
  3. 同卷 `rename(temp, final)` 作为原子替换; 对字幕先发布 `.vtt`, 再原子发布 `.json` 提交标记; 对播放先 rename `.mp4`, 再更新完成事件与档位记录. `[设计]`
  4. 任何失败/取消在未提交阶段清理本任务临时文件; 已提交后失败只做有归属的补偿, 不删除其他任务/其他进程的正式文件. `[设计]`
- 关闭时清理:
  - 子进程全部关闭后再删除本进程任务登记的临时文件; 对 Windows 句柄释放窗口使用重试 (现有 `rmRetry` 思路可保留或移入任务模块). `[设计]`
  - `sweepCacheTmps({all:true})` 启动前清理旧进程残留, 需识别新旧临时形状; 周期清理仍保留 24 小时年龄保护, 不碰活跃任务的临时文件. `[设计]`
  - `sweepSubOrphans` 只删无配对 `.vtt` 的 `.json`; 新提交顺序 `.vtt` 先于 `.json`, 提交中断最多留下无 `.json` 的 `.vtt`, 不会被 `readSubCache` 当作命中; 建议增加启动时对无配对 `.vtt` 的安全清理或保持现有按 mtime 清理. `[设计]`

### 3.6 统一关闭注册表

目标: 关闭时所有登记子进程在预算内关闭或强制终止, 无残留临时文件占用, 任务计数清零.

- 子进程登记:
  - `createTaskRegistry` 内部或注入的 `childRegistry` 维护 `children: Map<id, {child,pid,label,taskKey,closedPromise,forceKill}>`. 每次 `runChild` 在 `spawn` 后立即登记, 绑定调用任务句柄; `child.once('close')` 与 `error` 时注销并 resolve `closedPromise`. `[设计]`
  - `runChild` 的 `abort` 改为: 设置取消原因, 调用 `child.kill()`, 等待 `closedPromise` 到超时; 超时用强制终止 (Windows `taskkill /PID <pid> /T /F` 或 `child.kill('SIGKILL')` 兜底) 再等待; Promise 在 close 后 reject/resolve, 这样 `withPlaySlot` 槽位与临时文件清理不会早于句柄释放. 现有超时/stall 也走同一终止路径. `[设计]`
  - 需要登记: `runChild` 的全部调用 (ffmpeg, ffprobe, PowerShell 缩略图), Everything 助手 `evProc`, 以及异步 `execFile` 的 `readDriveVolumes`; `explorer` 是刻意 `detached:true` 的 GUI 启动, 不应由服务关闭流程杀死, 在文档/代码中明确排除. 同步 `execFileSync` 探测有界超时, 不在异步关闭表内, 属残余风险. `[设计]`
- 关闭流程:
  - `beginShutdown` 先 `draining=true`, 关闭 SSE, 调用 registry 的关闭命令: 标记所有活动/排队任务取消, 清空队列并 reject 等待者, 对所有登记子进程发送终止; 同时 `server.close` / `closeIdleConnections`. `[设计]`
  - 等待 HTTP drain 与 registry 子进程关闭两个条件, 共享一个预算 (沿用 `DRAIN_MAX_MS`, 默认 3000ms, 下限 100ms; 可在内部加 kill grace). 到预算时对未退出子进程强制终止并 `closeAllConnections`; 记录 `timeout`/`drained` 原因. `[设计]`
  - 只有子进程关闭或强制终止后, 才调用 `onBeforeExit`/`sweepOwnCacheTmps` 清理登记临时文件; 随后记录任务与子进程计数并 `exit(code)`. 退出码归一与幂等语义保持. `[设计]`
  - `server-lifecycle` 依赖从 `getPlayAborts` 改为任务关闭回调 (例如 `shutdownTasks(reason, budgetMs)` / `getTaskStats`), 可保留旧 `getPlayAborts` 兼容入口直到测试迁移完成; 关闭日志/诊断新增 `tasks cancelled=... children total=... closed=... forced=... leftover=...` 便于报告取证. `[设计]`
- 计数清零定义: 所有任务进入终态, 队列为空, 活动子进程表为空; 临时文件清理报告 `removed` 与剩余 `leftover` 可查. 若平台强制终止失败, 报告必须显式列出 leftover PID, 不能静默宣称清零. `[设计]`

## 4. 测试设计

说明: 下列均为计划在 lead 授权写入后执行的测试, 本轮只读阶段未运行. 优先做可注入依赖的单元测试和自起隔离实例的集成测试, 不依赖真实 8787, 不修改用户配置/日志.

### 4.1 任务注册表单元测试

更新 `test/taskregistry.mjs` 或新增 Q-05 专项文件:

1. 导出边界: `Object.values(registry)` 不含 `Map/Set/数组` 可变容器; 只返回方法/只读快照; 原六个 Map 不可从外部访问. `[设计]`
2. 同步预占: 用延迟 worker 的 `start` 连续两次调用 (不 await), 断言第一次 `ok:true`, 第二次 `ok:false,busy` 或 share 返回同一句柄; worker 调用计数为 1, active=1, 队列计数正确. `[设计]`
3. 队列: 并发上限/FIFO/队列满拒绝文案/同步异常与同步返回值; 取消排队任务立即从队列移除并 reject; 关闭时清空队列. `[设计]`
4. 状态机: `reserved -> queued -> running -> committing -> succeeded`; `failed`; 取消在 `reserved/queued/running` 成功, 在 `committing/succeeded/failed/cancelled` 返回 false. `[设计]`
5. 身份隔离: 旧任务 settle 后 `release/cleanup` 不删除同键新 generation; 旧失败回调不改写新任务状态; 双键 `findPlayJob` 只定位不取消另一键. `[设计]`
6. 子进程关闭注册: 注入假 child, 验证登记/注销, abort 等待 close, 永不退出 child 到预算强制终止, 报告 total/closed/forced/leftover. `[设计]`
7. 快照兼容: `playJobsSnapshot` 字段顺序, `playQueueInfo`, `runningBlocking`, `notePlayDone` 上限, `playLoss` 有界行为与现有测试断言一致 (改为通过命令接口准备状态). `[设计]`

### 4.2 播放并发与取消集成测试

新增 Q-05 专项测试 (自起临时数据/缓存/日志实例, 使用 `FFMPEG`/`FFMPEG_PATH` 指向测试包装器或等效故障注入; 包装器转发真实 ffmpeg 并记录 spawn 次数):

1. 同一 key 并发 N=8 `/api/play/status`, 以及 N=8 阻塞式 `/api/play`, 再测混合并发: 断言 ffmpeg 转换启动计数为 1, 完成日志 1, 正式缓存产物 1, 所有请求最终 ready/成功. 在包装器或 worker 中人为增加延迟以扩大首 await 竞态窗口, 避免依赖偶然时序. `[设计]`
2. 两个不同 key (不同片或不同音轨/force) 并发运行, 取消 key A: A 返回 stopped, 无正式产物且无临时文件; B 正常完成, 产物存在且完整; A 的旧回调不删除 B 记录. `[设计]`
3. 在准入/探测尚未完成时取消 (延迟 worker 或注入慢 `admitPlay`/`probeAudioInfo`): 取消返回成功, 后续不 spawn, 无产物; 覆盖当前 token 尚未登记窗口. `[设计]`
4. 子进程已退出到 rename 前取消: 通过测试钩子/延迟 stat 或注入 worker 分步执行, 断言取消成功时无产物, 完成事件/档位记录不提前发出. `[设计]`
5. 取消后显式 `retry=1`: 旧任务完全 settle 前 retry 不并行启动第二个 ffmpeg; settle 后 retry 可成功生成新产物; 旧 generation 的清理不删新记录. `[设计]`

### 4.3 字幕并发, 长时与断开测试

1. 同字幕同轨 N=4 并发 `/api/subtitle`: ffmpeg 抽取计数 1, 所有请求得到相同结果/缓存, 临时文件唯一且结束后无残留. `[设计]`
2. 两条不同字幕轨并发: 两个任务/两个唯一临时路径, 均成功, 无互相覆盖或误删. 外挂 ASS 并发同键也只启动一次转换, 无固定 `.in.ass`/`.part` 冲突. `[设计]`
3. 长字幕: 使用虚拟时钟或可注入 `now` 推进超过 3 分钟 (并在集成测试用测试配置缩短等待时间/延迟包装器), 保持客户端连接, 断言任务不被清扫器杀死并最终 ready; 第二个客户端同时等待时第一个断开不取消, 最后一个断开后及时 abort 并清理临时文件. `[设计]`
4. 断开时机: 在子进程运行中关闭客户端连接, 断言 ffmpeg 在短时间退出, 无 `.part`/`.in.ass`/正式 `.vtt` 产物; 在子进程已退出到 rename 前断开, 同样不发布产物. 验证 `req`/`res` 断开事件在目标 Node 版本下的实际行为. `[设计]`
5. 故障注入: 临时文件 rename 失败, 元数据写失败, 空字幕输出, ffmpeg 异常退出; 断言无假命中, 临时文件清理, 错误响应与现有文案兼容, 下一次请求可重试成功. `[设计]`

### 4.4 prevMove 并发与错误注入测试

在 `test/cachecheck.mjs` 基础上新增独立 Q-05 专项或扩展 (不改变现有单请求断言):

1. 准备足够大的旧缓存文件并延迟 copy (大文件或注入 fs 延迟), 同时发两个 POST `prevMove`: 断言一个 200 `{job}` 且 job id 为第一个, 另一个 409 且带稳定 error/`code`; 运行中 job 的 state 始终 `running`, 不被第二个 catch 改为 `error`; 第一个最终 done, 计数正确. `[设计]`
2. 搬运中发 `prevClear` -> 409; 搬运结束后可正常操作; 若 `setDir` 在搬运中仍允许, 记录其行为并评估是否纳入同一锁. `[设计]`
3. 故障注入 copy/rename 失败: 临时文件被清理, job.error 记录原因且只影响所属 job, 下一次 prevMove 可启动; 空间不足返回 400, 无旧位置返回 400. `[设计]`

### 4.5 关闭与故障注入测试

1. 在临时实例中同时启动长时间播放 ffmpeg, 字幕 ffmpeg, 视频缩略图/ffprobe, 可选 Everything 助手或测试子进程; 发带 token 的 `POST /api/shutdown`; 断言进程在预算内退出 (记录 elapsed ms), 所有测试子进程 PID 不再存活, 无本进程临时文件残留, diag/out 日志报告任务与子进程计数清零. `[设计]`
2. 强制终止场景: 注入忽略正常 kill 的测试子进程; 断言到预算后强制终止, 不无限等待, leftover 报告明确, 退出码仍按 `exitCode` 归一. `[设计]`
3. 排队任务场景: 播放并发队列中已有等待任务时关闭; 断言排队任务被拒绝/清理, 不启动新 ffmpeg, 任务计数清零. `[设计]`
4. 幂等与已有回归: 连续 `beginShutdown` 只执行一次; SSE 收尾, HTTP drain/timeout, 异常退出码仍符合 `shutdowncheck`/`serverlifecycle`; `gracetailcheck` 的旧临时文件清理断言需同步适配新命名或保留旧形状兼容. `[设计]`
5. 故障注入原则: 使用注入的 fs/spawn/child/时钟实现故障, 不采用 `test/faultinject.mjs` 的 `git checkout` 源文件变异方式, 避免并行工作区污染; 若做源码变异验证, 只允许在干净隔离副本上执行. `[设计]`

### 4.6 回归与证据

授权实施后按任务包检查命令执行并记录退出码/输出:

- `node --check server.js`
- `node test/taskregistry.mjs`
- Q-05 专项并发/取消/字幕/搬运/关闭/故障测试
- `node test/serverlifecycle.mjs`, `node test/shutdowncheck.mjs`, `node test/gracetailcheck.mjs`
- `node test/transcodecheck.mjs`, `node test/playcancel.mjs`, `node test/cachecheck.mjs`
- `node test/p0fix.mjs`, `node test/p0-gate.mjs`, `node test/capcheck.mjs`, `node test/refusecard.mjs`, `node test/cachepolicy.mjs`, `node test/admit.mjs`, `node test/trimplan.mjs`, `node test/dpcheck.mjs`
- `npm run check:doc`; 最终 `node test/runall.mjs --iso` (由 lead 安排, 避免与基线并行冲突)

`report.md` 必须列出: 并发计数 (ffmpeg spawn 计数/任务 active 计数), 取消归属对照, 长字幕计时与断开耗时, 关闭耗时与子进程退出/强制计数, 故障注入输出, 每条命令退出码, 未解决事项. `[设计]`

## 5. 与 Q-06 的共享边界和风险

任务包 T-20261218-12 (Q-06) 要求建立声明式路由表与统一执行器, 将播放/字幕业务迁入独立服务并复用 Q-05 注册表, 且 `task-registry` 不导出可变 Map (`docs/work/T-20261218-12/brief.md:7-21`). `[文档]`

共享边界建议:

1. Q-05 交付 `src/task-registry.js` 的稳定命令接口, 快照结构和关闭接口; 不再导出可变 Map/数组. Q-06 只通过 `start/cancel/get/snapshot/queueInfo/counts/noteDone/noteLoss/shutdown/stats` 使用注册表, 不读写内部容器. `[设计]`
2. Q-05 负责注册表, 队列, 取消, 临时文件, 原子提交与关闭注册表, 以及 `server.js` 中现有调用点的适配; Q-06 负责声明式路由与把 `ensurePlayable`/`convertPlayable`/字幕业务迁入领域服务. 两者不得同时写 `src/task-registry.js` 或 `server.js`; 必须按 lead 排定顺序串行实施. `[设计]`
3. 为 Q-06 保留兼容入口: `server.js` 的 `notePlayDone`/`playJobsSnapshot` 薄转发暂留 (dpcheck 有文本钉子), Q-06 可在迁移测试后更新钉子; 路由响应字段, 状态码, 错误文案保持兼容, 新 `code` 字段只增不改旧字段. `[设计]`
4. 建议 Q-05 在实施完成后把公开接口签名, 快照字段, 关闭钩子写入任务包 `report.md` 或当前架构契约, 供 Q-06 直接引用; Q-06 若需要新增查询 (例如子进程统计), 先与 lead 协调一次实现, 不在 Q-06 重复造第二套注册表. `[设计]`
5. 风险: Q-06 迁移播放/字幕服务时若仍调用旧 `inFlight`/`playJobs` Map, 会绕过命令接口并破坏单飞; 因此 Q-05 需在交付时把所有旧调用点清零, 并在测试中直接 require 真实模块验证无 Map 导出. `[设计]`

## 6. 实施顺序建议与未解决风险

建议顺序 (待 lead 授权且基线完成后):

1. 先写注册表命令接口与内部状态机, 同步预占, 队列取消, owner/generation, 临时路径登记与子进程登记; 重写 `test/taskregistry.mjs`. `[设计]`
2. 改 `server.js` 播放路径: 统一 `start/cancel/touch/snapshot`, `ensurePlayable` 内部 worker 化, `convertPlayable` checkpoint/commit, 清除 `playAbort/playJobs/inFlight` 直接写. `[设计]`
3. 改字幕路径: 单飞, waiter/lease, 去 3 分钟误杀, 唯一临时文件与原子发布, 外挂 ASS/文本同规则. `[设计]`
4. 改 `prevMove`/`prevClear` 互斥与错误码, 清理失败临时文件与所有权写回. `[设计]`
5. 改 `runChild`/`server-lifecycle`/关闭清理, 接入统一子进程关闭表. `[设计]`
6. 增加 Q-05 专项测试并跑相关既有套件, 记录报告数据, 交独立验收. `[设计]`

未解决/待验证项:

- `req.on('close')` 与 `res.on('close')` 在当前 Node 版本下的实际断开语义需由集成测试验证; 设计上以响应关闭且未 finished 为准. `[推断]`
- Windows 上 `child.kill()` 对 PowerShell/ffmpeg 进程树的实际终止范围与 `taskkill /T /F` 兜底需实测; 强制终止后文件句柄释放时间可能影响清理重试次数. `[推断]`
- `execFileSync` 探测在事件循环内同步执行, 最长 15 秒, 不受关闭预算中断; 若验收要求严格总预算, 需评估把高频探测缓存/改异步. `[推断]`
- `setDir` 与运行中 `prevMove` 的交互当前没有锁; 是否禁止搬运中切换目录需结合前端行为决定, 至少 `prevClear`/`prevMove` 已纳入同一互斥. `[推断]`
- 新临时文件命名必须同步更新 `CACHE_TMP_RE`, `CACHE_PLAY_TMP_RE`, `sweepCacheTmps`, `sweepOwnCacheTmps` 与 `gracetailcheck` 夹具; 任何漏改会导致启动清理或关闭清理残留. `[推断]`
- 外挂字幕 `.srt/.vtt` 的大文件同步读仍会阻塞事件循环; 本轮只要求任务单飞与原子写, 性能优化可另案. `[推断]`
- 现有 `test/transcodecheck.mjs` 并发断言依赖实际时序, 新测试需用可控延迟/包装器保证能稳定抓到首 await 竞态; 报告不能只引用旧套件绿. `[推断]`
