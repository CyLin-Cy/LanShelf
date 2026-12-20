# Q-06 P5 独立复验结论 (T-20261218-12)

复验时间: 2026-12-20 11:33-11:42 +08:00

复验角色: 独立复验人 (q06-p5-verifier)

范围与基线: HEAD `652877b` (C4 docs-only) + 工作区未提交的 P5 改动. 核对对象: `src/play-service.js`, `src/subtitle-service.js`, `src/thumb-service.js`, `src/search-service.js`; `server.js` 装配/薄包装; `test/playservice.mjs`, `test/subtitleservice.mjs`, `test/thumbservice.mjs`, `test/searchservice.mjs`; `test/taskregistry.mjs`, `test/dpcheck.mjs`, `test/q06routes.mjs`, `test/setcheck.mjs`, `test/admcheck.mjs`, `test/q09modules.mjs`, `test/runall.mjs`, `tools/dev/package.mjs`, `README.md`; `docs/work/T-20261218-12/{report,status}.md`, `docs/current/{ARCHITECTURE,CONFLICTS}.md`, `docs/work/T-20261218-03/current-summary.md`; 门禁日志 `gate-full-2026-12-20l.log` 与 `gate-full-2026-12-20m.log`.

复验纪律: 只读产品代码, 测试与其它文档; 仅新建本文件 `verdict-p5.md`; 未执行 git add/commit/push. 临时对比脚本与独立探针放在系统临时目录, 运行后已删除.

## 结论

**accepted with notes (接受, 带附注)**. 对应治理状态 `[PASS]`, 附注不阻塞 C5 提交.

四个领域服务为逐字搬移: 以 `git show HEAD:server.js` 为基准抽取函数体对比, play 10/10, subtitle 14/14, thumb 4/4 字节级一致; search 18/18 仅把 `searchIdx*`/`searchScan*` 状态引用机械替换为 `S.idx/S.loaded/S.epoch/S.loadPromise/S.loadEpoch/S.scan/S.scanTimer/S.scanDirty/S.scanGen` 并同步注释, 无其它逻辑改动. 四个模块均不 require/import 任何模块, 不读 `process.env`, 不依赖 `server.js`; 依赖注入逐项对账无缺项 (play 51/51, subtitle 17/17, thumb 31/31, search 21/21). `server.js` 仅保留懒建实例, 同名薄包装与状态读取 (sSt()), 未发现被删状态的裸引用. Q-10 P4 的世代保护与单飞, Q-05 的提交窗口, per-waiter 取消, inFlight 单飞, withGenSlot/cancelToken, extSubJobs 单飞均仍成立; `subJobs`/`assTmpPaths` 仍是 server 持有的同一引用. 四个新测试含实质行为断言, 独立实跑全部通过; 最终门禁 m 日志与 report P5 节主要数字一致. 未发现阻断性代码, 测试或行为缺陷.

附注均为非阻断项: 主要文档存在若干未同步的陈旧/矛盾表述, report 个别措辞夸大, 以及少量测试与依赖清洁问题. 详见第 7 节.

## 1. 模块边界与依赖注入

`[实测]` 对四个模块源文件的静态扫描 (require/import 行, 动态 import, process.env):

| 模块 | 行数 | require/import | dynamic import | process.env | 导出 (module.exports) | 实例/服务对象 |
| --- | --- | --- | --- | --- | --- | --- |
| `src/play-service.js` | 754 | 0 | 0 | 0 | 仅 `createPlayService` | playFingerprint, playTarget, touchPlayCache, playCacheHit, makePlayProgress, convertPlayable, ensurePlayable, playStatus, playReason, playPlan, getLastTranscode, getFpCache |
| `src/subtitle-service.js` | 300 | 0 | 0 | 0 | 仅 `createSubtitleService` | 14 个函数 + extSubJobsSize |
| `src/thumb-service.js` | 265 | 0 | 0 | 0 | 仅 `createThumbService` | cacheStat, cacheStatCached, invalidateCacheStat, ensureThumb, getLastGeneratedEngine |
| `src/search-service.js` | 465 | 0 | 0 | 0 | 仅 `createSearchService` | state + 18 个函数 |

- `src/play-service.js`, `src/subtitle-service.js`, `src/thumb-service.js`, `src/search-service.js` 中 `server.js` 字样只出现在头部/注释说明, 不是代码依赖. `node --check` 对 `server.js` 与四个模块均 exit 0. `[实测]`
- 模块内仍直接使用少量 Node 进程/运行时全局: `process.pid` (play 临时文件名, thumb 判断本进程半成品) 与 `process.memoryUsage` (search RSS 守卫). 这符合"不读 process.env"的契约; 若将来要求模块可在非 Node 宿主运行, 需另行注入. `[读码]`
- 依赖注入完整性: `[实测]` 用脚本从模块 `const { ... } = d;` 提取名称, 与 `server.js` 中 `getPlaySvc/getSubSvc/getThumbSvc/getSearchSvc` 传给 `createXxx({...})` 的键集合对账: play 51/51, subtitle 17/17, thumb 31/31, search 21/21, missing 与 extra 均为空. 注入值均在首次调用前已初始化; 四个 getter 均为懒建单例 (`getPlaySvc/getSubSvc/getThumbSvc/getSearchSvc`), 真实 server 启动与请求测试 (`q09modules`, `searchidxasync`, `q05taskstate`, `setcheck`) 均通过. `[读码]` `[实测]`
- `search-service` 状态对象命名 `S` 而非 `st`: 模块内 `readIdxSidecar(st)` 的参数与 `startSearchScan` 内 `const st = stats[i]` 等局部变量都叫 `st`, 若状态用 `st` 会被遮蔽并写错对象. 现 `S` 在模块内无同名局部遮蔽; 初始字段与原 `server.js` 声明一致: `idx` Map, `loaded=false`, `epoch=0`, `loadPromise=null`, `loadEpoch=-1`, `scan` 对象 (running, done, files, dirs, startedAt, finishedAt, savedAt, error, hitLimit, limitUsed, dirsDone, pendingDirs, scanRoots, scanMs, scanRootPaths), `scanTimer=null`, `scanDirty=false`, `scanGen=0`. `[读码]` `[实测]` (searchservice 初始状态断言)
- play 的 `lastTranscode` 与 `fpCache` 改为模块实例内部状态, 经 `getLastTranscode()`/`getFpCache()` 读取; `lastTranscode` 仅在 `convertPlayable` 提交成功后整体替换, getter 每次返回当前对象引用; `fpCache` 为同一 Map 引用 (上限 4000 清空逻辑不变). `[读码]` `[实测]` (playservice 与独立探针)
- thumb 的 `lastGeneratedEngine` (空串初值) 与 `cacheStatMemo` (null 初值), `CACHE_STAT_TTL_MS=8000` 均在实例内; `invalidateCacheStat()` 只置空本实例 memo, 下一次 `cacheStatCached` 重算; 同一实例 TTL 内命中返回同一对象. `[读码]` `[实测]` (thumbservice 42/0 与独立探针)
- subtitle 的 `extSubJobs` 单飞 Map 留在 `subtitle-service.js` 实例内, `extSubJobsSize()` 返回其 size; server 的 `getTaskCounts` 改读该值. `getSubSvc` 同步注入 server 的 `subJobs`/`assTmpPaths` 原引用 (未复制), 见第 2 节. `[读码]` `[实测]`

## 2. server.js 装配, 薄包装与共享引用

`[实测]` `git diff -U0 -- server.js` 的 203 行新增 (含 hunk 头) 逐条核对: 仅新增 4 个 require, 4 个懒建实例工厂, 18+4+14+11 个同名薄包装与 `sSt()`, 以及把原状态读取点换成 `sSt().scan/loaded/idx/epoch` / `getLastTranscode()` / `getPlaySvc().getFpCache()` / `getThumbSvc().getLastGeneratedEngine()` / `getSubSvc().extSubJobsSize()`. 删除段与被移出的函数体, 状态声明和旧注释对应; 未改任何路由表, 分派上下文键名或业务分支条件. `[读码]` `[实测]`

- 薄包装形式为 `function xxx(...a) { return getXSvc().xxx(...a); }`, 参数按原顺序转发, 返回值原样返回; 原来的 async 函数 (`convertPlayable`, `ensurePlayable`, `readTextSmart`, `assToVtt`, `extractExtSubtitle`, `extractSubtitle`, `cacheStat`, `cacheStatCached`, `ensureThumb`, `loadSearchIdx`, `saveSearchIdx`, `ensureSearchIdxLoaded`, `idxNoteDir`, `searchIndexed`) 在模块内仍是 `async function`, 包装函数直接返回其 Promise, 调用方 `.then/.catch/await` 语义不变. `[读码]`
- 运行时 getter 与 stats 形状对照原 `server.js`:

| 位置 | 原实现 (HEAD:server.js) | 现实现 (server.js) | 字段/语义 |
| --- | --- | --- | --- |
| stats `fpCache` | `fpCache: () => fpCache` (原 10790) | `fpCache: () => getPlaySvc().getFpCache()` (9246) | 同一 Map 引用, 快照时才求值 |
| stats `searchIdxLoaded/searchIdx/searchScan` | `() => searchIdxLoaded` 等 (原 10810-10812) | `() => sSt().loaded/idx/scan` (9266-9268) | 字段名, 动态读取语义不变 |
| `getSearchRuntime` | `{ searchScan, searchIdxLoaded, searchEngineApplied, searchLast }` (原 10960) | `{ searchScan: sSt().scan, searchIdxLoaded: sSt().loaded, searchEngineApplied, searchLast }` (9416) | 键集合与形状不变 |
| `getSearchLive` | `{ searchScan, searchIdx, evReady, evInfo, evDownUntil, evFailStreak }` (原 10978) | `{ searchScan: sSt().scan, searchIdx: sSt().idx, evReady, evInfo, evDownUntil, evFailStreak }` (9434) | 键集合与形状不变 |
| `getThumbcacheRuntime` | `{ prevJob, lastTranscode, ffmpegSource, ffmpegShadowed }` (原 10987) | `{ prevJob: taskRegistry.getPrevMoveJob(), lastTranscode: getLastTranscode(), ffmpegSource, ffmpegShadowed }` (9443) | 键集合不变, lastTranscode 每次取当前对象 |
| `imageThumbsInfo().lastGenerated` | `lastGenerated: lastGeneratedEngine` (原 7229) | `lastGenerated: getThumbSvc().getLastGeneratedEngine()` (6742) | 字段名不变 |
| 生命周期诊断 `extSubJobs` | `extSubJobs.size` (原 11542) | `getSubSvc().extSubJobsSize()` (9998) | 返回同一实例 Map 条数 |

`[读码]` `[实测]` (q06routes 948/0 含新装配文本断言; q10ui 13/0 真实 /api/stats 读取)

- 被删状态裸引用检查: `[实测]` 对 `server.js` 检索 `searchScan/searchIdx/searchIdxLoaded/searchIdxEpoch/searchIdxLoadPromise/searchIdxLoadEpoch/searchScanGen/searchScanDirty/searchScanTimer/lastTranscode/fpCache/extSubJobs/CACHE_STAT_TTL_MS/cacheStatMemo/lastGeneratedEngine` 的全部词边界命中仅剩注释 (4158-4160, 4225, 4230, 4779, 5725, 5869, 6849); 其余均为 `sSt().*` 或服务 getter. 原 `lastTranscode = {...}` 赋值只在 `convertPlayable` 内, 已随函数迁入模块; 原 `extSubJobs` 的 get/set/delete 只在 `extractExtSubtitle` 内, 已迁入模块; 原 `cacheStatMemo`/`CACHE_STAT_TTL_MS` 只在 `cacheStatCached`/`invalidateCacheStat` 内, 已迁入模块. `[读码]` `[实测]`
- 装配处的搜索状态替换: `applySearchCfgChange` (4019-4020, 4033), `searchReady` (4111), `armSearchRebuildTimer` 回调 (4292), `searchEntryFromIndex` (4796), 启动索引检查块 (10273-10319) 与原逻辑逐句对照, 只把变量访问换成 `sSt()`; 启动旧索引无 sidecar 异步块仍在 await 前捕获 `const epoch = sSt().epoch`, await 后第一句 `if (epoch !== sSt().epoch) return;` 不变. `[读码]`
- 共享引用: `server.js` 只声明一份 `const assTmpPaths = new Set()` (6617) 与一份 `const subJobs = new Map()` (7262); `getSubSvc()` 把两者原引用注入 `createSubtitleService` (7149); 清扫器 `createGraceSweeper({ jobs: subJobs, ... })` (7267-7274) 与关闭清扫 `sweepOwnCacheTmps` (6626-6628 遍历 `subJobs` 与 `assTmpPaths`) 仍使用同一对象; `getTaskCounts` 仍直接遍历 `subJobs` (9991-9996). 服务内 `extractSubtitle` 写入注入的 `subJobs`, `assToVtt` 增删注入的 `assTmpPaths`, 没有任何包装或拷贝. `q05taskstate` 16/0 (真实并发字幕单飞/原子落盘) 与字幕新测试均通过. `[读码]` `[实测]`
- play 注入的 `inFlight/playProg/playAbort/playJobs/playLoss` 来自 server 4955 行由 `createTaskRegistry` 返回的同一批容器, `withPlaySlot/playQueueInfo/runningBlocking/findPlayJob/cancelPlayJob/taskRegistry` 同源; 与 `server.js` 其他调用点 (stats, 生命周期, 路由上下文) 仍共享同一对象. `[读码]`
- 附注: 懒建意味着首次调用任一 play/thumb/subtitle 包装时才创建对应实例; `/api/stats` 读 `fpCache` 也会实例化 play 服务, 生命周期诊断会实例化 subtitle 服务. 实例创建只做 deps 解构, 无副作用, 对行为无影响. `[读码]`

## 3. 行为保真与并发不变量

`[实测]` 逐函数体对比 (旧取自 `git show HEAD:server.js`, 新取自当前 `src/*-service.js`; 统一行尾并去缩进后 diff):

| 模块 | 对比函数数 | 结论 |
| --- | --- | --- |
| play-service | 10 | 10/10 字节级一致 (`playFingerprint`, `playTarget`, `touchPlayCache`, `playCacheHit`, `makePlayProgress`, `convertPlayable`, `ensurePlayable`, `playStatus`, `playReason`, `playPlan`) |
| subtitle-service | 14 | 14/14 字节级一致 (`normStem`, `tokenPrefixMatch`, `safeStem`, `langTag`, `isStrictUtf8`, `readTextSmart`, `srtToVtt`, `vttNormalize`, `extSubCachePaths`, `assToVtt`, `extractExtSubtitle`, `readSubCache`, `extractSubtitle`, `subToVtt`) |
| thumb-service | 4 | 4/4 字节级一致 (`cacheStat`, `invalidateCacheStat`, `cacheStatCached`, `ensureThumb`); `CACHE_STAT_TTL_MS`/memo 初值与旧相同 |
| search-service | 18 | 18/18 函数体 diff 仅有状态前缀替换 (`searchIdx*`/`searchScan*` -> `S.*`) 及同步注释改动, 无控制流, 条件, 参数, 日志文案或返回值改动 |

`[读码]` Q-10 P4 世代保护在 search-service 中仍成立:

- D1: `server.js` 10294-10311 启动旧索引无 sidecar 异步块在 await 前捕获 epoch, 返回后复核; 旧世代直接 return, 不置 loaded, 不启动重建.
- D2: `search-service.js` `loadSearchIdx` 113-147 行以 `S.loadPromise && S.loadEpoch === epoch` 才复用; `shouldAbort: () => S.epoch !== epoch`; await 后 `if (epoch !== S.epoch) return false;`; finally 只在 `S.loadPromise === run` 时清空; `ensureSearchIdxLoaded` 187 行在 await 后复核 epoch 再决定是否置 loaded/打日志. 独立探针模拟在途时 `epoch++` 再调用: 第二次调用没有复用旧 Promise (`calls=2`, `loadEpoch` 为新世代), 旧 Promise 返回 false 且未覆盖新世代结果 (`x2.mkv` 保留, `x1.mkv` 未写入). `[实测]`
- D3: `search-service.js` `saveSearchIdx` 158-179 行仍委托注入的 `saveIndexFile`, 传 `tmpFile: SEARCH_IDX_FILE + '.tmp'` 与 `shouldAbort`; `src/search-index.js` 144 行最终提交仍是同步 `renameSync(tmpFile, file)` 且检查 shouldAbort 与提交之间无 await. `searchidxasync` 84/0 覆盖 abort/IO 失败不动旧索引, D1/D2/D3 回归与真实 server 扫描/搜索/reindex/deleteidx. `[读码]` `[实测]`
- `saveSearchIdx` 0 条删文件不留空壳, `S.scan.savedAt=0`; 独立探针 `saveSearchIdx` 写入 3 条后 `readIdxMeta` 读回 `files=2, dirs=1, limit=0, hit=false, roots=['Root'], savedAt>0, scanMs=7`, 新实例 `loadSearchIdx` 读回 `idx.size=3` 与内容; 与 searchservice 71/0 中的断言一致. `[实测]`

`[读码]` Q-05 并发不变量仍成立:

- `convertPlayable` 439-448 行在 rename 前 `taskRegistry.beginPlayCommit(token)`, rename 失败 `endPlayCommit(token, false)`, 成功 `endPlayCommit(token, true)`; 完成事件/档位记录/lastTranscode 只在提交成功后写入 (421-423, 448-478 行). `taskregistry` 119/0; `transcodecheck` 131/0 (真实 server + 真实 ffmpeg 全流程, 含取消后轮询不复活, 显式 retry, 阻塞式 410/重开).
- `ensurePlayable` 498-527 行保持同步预占: 缓存命中直接返回; 在第一个 await 前 `playAbort.set(key, token)`; `inFlight.get(t.key)` 已有则共享; `finally` 只在仍是同一 task 时删除, 并以 `withPlaySlot(...)` 进入队列; 失败/取消清理 `playProg`/`playAbort`. `playStatus` 542-660 行保留 force 双键查询, cancelled 只认 retry, 负缓存 TTL, 只读档不起任务, 排队提示补写. `[读码]`
- `extractSubtitle` 229-282 行保留 `subJobs` 单飞, per-waiter `attachSubtitleWaiter(job, onJob)`, 空轨抛错不缓存, 成功 renameSync + writeFileAtomic 写 meta; `extractExtSubtitle` 156-197 行保留 `extSubJobs` 按缓存目标单飞与 finally 清理; `assToVtt` 129-152 行临时文件登记/摘除注入的 `assTmpPaths`. 独立探针: 并发两次 `extractSubtitle` 只调用 1 次 `runChild`, 每个等待者各得 cancel 函数; 第一个等待者取消只让自己得到 `{ready:false,cancelled:'first-away'}` 且不触发共享任务 abort; 子进程完成后第二个等待者仍得到 `ready:true` 与正式文件. `[实测]`
- `ensureThumb` 204-256 行保留 `inFlight` 同步占位, `withGenSlot(async () => {...}, inKey, cancelToken)` 透传 cancelToken, `.finally(() => inFlight.delete(inKey))`; 失败 rm tmp. 独立探针与 thumbservice 42/0 均验证. `[读码]` `[实测]`
- 共享 `subJobs/assTmpPaths` 身份见第 2 节; sweeper 与关闭清扫不需要修改. `[读码]`

`[实测]` 既有行为观察确认: `readIdxSidecar` 不返回 `rootPaths`, 导致 `readIdxMeta().rootPaths` 恒为 `[]`, 而 `writeIdxSidecar` 写入的 JSON 中 `rootPaths` 实际存在. 独立探针复现: 原始 `search.idx.meta` 的 `rootPaths.length=1`, `readIdxMeta().rootPaths.length=0`. 该函数与 HEAD 字节级一致, 属迁移前既有行为, report P5 节已如实记录, 不计入本次缺陷.

## 4. 测试真实性与实跑结果

`[实测]` 四个新测试均直接 require 真实模块, 注入桩端口, 包含状态/返回值/落盘/缓存/日志/并发断言, 非空断言; 用例覆盖与 report P5 描述一致. 实跑 (逐个顺序执行, 未并发重型测试):

| 命令 | 结果 | exit | 耗时 |
| --- | --- | --- | --- |
| `node test/playservice.mjs` | 41 通过 / 0 失败 | 0 | 0.11s |
| `node test/subtitleservice.mjs` | 58 通过 / 0 失败 | 0 | 0.16s |
| `node test/thumbservice.mjs` | 42 通过 / 0 失败 | 0 | 0.13s |
| `node test/searchservice.mjs` | 71 通过 / 0 失败 | 0 | 0.16s |
| `node test/transcodecheck.mjs` | 通过 131 条 / 失败 0 条 | 0 | 55.5s |
| `node test/q06routes.mjs` | 948 通过 / 0 失败 | 0 | 0.24s |
| `node test/dpcheck.mjs` | 通过 109 条 / 失败 0 条 | 0 | 0.16s |
| `node test/taskregistry.mjs` | 119 通过 / 0 失败 | 0 | 0.17s |
| `node test/q05taskstate.mjs` | 16 通过 / 0 失败 | 0 | 2.9s |
| `node test/searchidxasync.mjs` | 84 通过 / 0 失败 | 0 | 6.2s |
| `node test/q09modules.mjs` | 42 通过 / 0 失败 (##LS_RESULT## passed) | 0 | 0.49s |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 | 0 | 2.2s |
| `node test/logqueue.mjs` | 101 通过 / 0 失败 | 0 | 6.8s |
| `node test/q10ui.mjs` | 13 通过 / 0 失败 | 0 | 2.0s |
| `node test/runall.mjs --iso --only=setcheck` | setcheck 658 通过 / 0 失败; selected=1 passed=1 failed=0 skipped=0 | 0 | 155.5s (2m34s) |

`node --check server.js` 与四个新模块均 exit 0. `node test/fwlint.mjs` 在写入本 verdict 前为 692 文件零全角; 写入本文件后实跑为 693 文件零全角, exit 0; `npm run check:doc` 本文件落盘后实跑 6/6, exit 0, 4.0s.

既有断言同步核对 (`git diff` 逐项):

- `test/taskregistry.mjs`: 提交窗口断言读取文本从 `server.js` 改为 `server.js + src/play-service.js` 拼接, 仍要求三处 `taskRegistry.beginPlayCommit/endPlayCommit` 字面与禁止直接写 `committing/committed` 两条否定断言, 未放松.
- `test/dpcheck.mjs`: `convertPlayable` 片段改从 `src/play-service.js` 截取, 结构-14/15/16 在拼接文本上断言; 字幕纯函数片段改从 `src/subtitle-service.js` 的 `normStem..assToVtt` 截取, 仅返回/求值原 8 个纯函数, `new Function` 实际执行语义用例未变; 结构-13 `cacheStat` 改从 `src/thumb-service.js` 截取区间, 断言项相同. 未降低判据.
- `test/q06routes.mjs`: 运行时 getter 期望文本改为新装配写法并保留同样字段断言; `ensureThumb` 的 withGenSlot/cancelToken 断言改读 `src/thumb-service.js`; `extractSubtitle` 的 attachSubtitleWaiter 断言改为 `server.js` 含 require `subtitle-service` 且模块含原调用; RSS action 守卫断言改读 `src/search-service.js`. 语义保持.
- `test/setcheck.mjs`: SS04/SS05/SS06 期望文本改为 `sSt().scan.*` 并额外禁止 `!sSt().scan.done`, 语义不变; `lastTranscode` 档位断言改读 `src/play-service.js`, 仍同时校验 thumbcache 路由模块的 `{ ...rt.lastTranscode }`.
- `test/admcheck.mjs`: 界面文案扫描 `UI_SRC` 追加四个服务模块源文本, 仍要求所有界面串形状断言在同一拼接文本中匹配, 修复 `浏览器不支持, 需要重编码` 因迁移漏扫导致的唯一红; 实跑 67/0.
- `test/q09modules.mjs`: `modNames` 追加四个模块并真实 require; `test/runall.mjs`: 四个新套件登记为 `base:false`, 默认档与 full 均包含, 套件总数 88 -> 92; `tools/dev/package.mjs`: `RELEASE_FILES` 追加四个模块; `README.md`/`test/README.md` 发布清单与计数同步未发现遗漏.

## 5. 独立探针

`[实测]` 复验人另写 Node 临时脚本, 直接 require 四个真实模块 (search 同时 require `src/search-index.js`, subtitle 同时 require 真实 `src/subtitle-job-waiters.js`), 全部在 `os.tmpdir()` 临时目录运行, 结束清理: **18 pass / 0 fail, exit 0**. 覆盖:

- search: `saveSearchIdx` 写入 3 条 -> `readIdxMeta` 读回一致 (`files=2,dirs=1,limit=0,hit=false,roots=['Root'],savedAt>0,scanMs=7`); 新实例 `loadSearchIdx` 读回内容一致; D2 跨世代不复用旧单飞 Promise 且旧世代结果不覆盖新状态; sidecar JSON 含 rootPaths 而 readIdxMeta 丢弃的既有行为复现.
- subtitle: 并发两次 `extractSubtitle` 只起一次 `runChild`; 首等待者取消不影响共享任务, 第二等待者仍得到 ready 结果.
- play: `playReason` 对 MKV+ProRes 4:4:4+TrueHD 判定 containerBad/audioBad/videoBad/videoProfileBad 与标签/字幕 image; 原生 MP4 AVC+AAC 全绿 copy=true; `playPlan` native -> direct, 双坏 -> av/both; `getLastTranscode` 引用稳定, `getFpCache` 为 Map.
- thumb: `cacheStat` 合成缓存树分桶 files=2, bytes=30, meta=1/2, play=1/30, playTmp=2/9, 本进程 pid 且 convActive=1 的半成品不计 stale, 其他 pid 计 stale 1/4, subs=1/8; `cacheStatCached` TTL 内同一对象, `invalidateCacheStat` 后重算新对象.

## 6. 门禁日志与文档一致性

`[实测]` 读取两份门禁日志原文:

- `gate-full-2026-12-20l.log`: `回归开始 2026/12/20 10:47:18`; quick-static ok 5.0s (COUNTS 9/9), doc ok 4.2s (6/6), package-smoke ok 17.9s; iso-full FAILED 1257.1s; `COUNTS selected=92 passed=90 failed=1 skipped=1`; `SUMMARY 90/92 通过, 失败: admcheck, 跳过: 1`; 唯一失败行 `XX 计划B 顺位3: server.js 与 src/routes/*.js 界面串已去开发者词 -> {"missing":["浏览器不支持, 需要重编码"],"left":[]}`, `[XX] admcheck 66 通过 / 1 失败`; `[gate] done failed=1`. 与 report "约 10:47 启动, 唯一红 admcheck 66/1 因界面串随 convertPlayable 迁入 play-service, 已修 UI_SRC" 一致. 日志尾无单独 exit code 字样, exit 1 由 done failed=1 与任务记录对应. `[读码]` `[实测]`
- `gate-full-2026-12-20m.log`: 首行 `[gate] node 26.15.0`, `回归开始 2026/12/20 11:09:20`; quick-static ok 5.2s (9/9), doc ok 4.4s (6/6), package-smoke ok 18.4s (packagesmoke passed 46/0), iso-full ok 1253.7s; `COUNTS selected=92 passed=91 failed=0 skipped=1`; `SUMMARY 91/92 通过, 跳过: 1, 总耗时 20m53s`; 唯一 skip 为 p1check (`没有 LS_PASS ... 跳过 (exit 0)`); `[gate] done failed=0`. 日志打印的四个阶段耗时合计 5.2+4.4+18.4+1253.7=1281.7s, 从 11:09:20 起算为 11:30:41.7, 与 report 的结束 11:30:42, 整轮 21m22s 一致 (日志本身未打印结束钟点, 该结束时刻为按耗时推算). `[实测]`
- 门禁 m 明细与 report 一致: playservice 41/0, subtitleservice 58/0, thumbservice 42/0, searchservice 71/0, searchidxasync 84/0, q06routes 948/0, setcheck 658/0 (2m34s), admcheck 67/0 (2.1s), logqueue 101/0, q10ui 13/0 (1.8s), q09modules 42 项/失败 0, dpcheck 109/0, taskregistry 119/0, q05taskstate 16/0. 该轮在 admcheck 断言修订后运行, 与本次独立实跑结果一致. `[实测]`
- `report.md` P5 节的主数字与门禁 m/实跑一致, 残留清单如实: server.js 仍保留 `probeExtSubs`/`checkExtSub`/字幕清扫器 `createGraceSweeper` 定时器, `rootCmpKey`/`armSearchRebuildTimer`/`searchEntryFromIndex`, Everything 客户端, 缩略图底层 `runImageThumb`/`runFfmpegThumb`/`findCachedThumb`/`readCacheEngine`/`cacheFilePath`/`cacheTmpName` 等. `[读码]`
- `CONFLICTS.md` C-30 状态仍为 `open`: 与残留辅助实现尚未二次下沉, Q-06 整体验收未关闭的事实相符; 行内已追加 P5 摘要与残留说明. `current-summary.md` 顶部基线更新为 `652877b`, 新增 P5 条与 Q-06 表格行准确. `status.md` 最后一行记录的 P5 数字与门禁 m 一致; `verdict-p5.md` 在本文件落盘前记为待出具属预期.

## 7. 缺陷与附注

### 缺陷 (均为低严重度文档问题, 不阻塞接受)

- **D1 (低) `docs/work/T-20261218-03/current-summary.md` 总体结论与历史条未随 P5 同步, 与同文件新增 P5 条自相矛盾.** 证据 `[读码]`: 第 14 行新增 P5 已完成条与第 28 行 Q-06 表格行写 "P5 C1-C3 领域服务提取完成"; 但第 17 行总体结论仍写 "Q-06 路由表迁移主体完成但领域模块/独立服务未提取 (C-30 open)", 第 54 行写 "Q-06 领域服务提取属于大改, 尚未实施", 第 67 行与第 75 行仍写 "领域模块/独立服务未提取". 复现: `Select-String -Path docs/work/T-20261218-03/current-summary.md -Pattern '未提取|尚未实施'`. 影响: 只读总体结论会误判 P5 未做. 建议: 收口时把第 17/54/67/75 行改为已提取 C1-C3 但残留辅助实现与 C-30 仍 open (第 53 行 Q-07 尚未实施不在此列).
- **D2 (低) `docs/current/ARCHITECTURE.md` 第 44 行路由迁移长段尾部仍保留 "领域模块迁移与播放/字幕独立服务未实施", 与同文件第 47-50 行及第 142 行新增的服务条目矛盾.** 证据 `[读码]`: 第 44 行结尾 "... 其余路由仍在 handle()/handleAdminApi() 的内联分支中, 领域模块迁移与播放/字幕独立服务未实施." 复现: `Select-String -Path docs/current/ARCHITECTURE.md -Pattern '领域模块迁移与播放/字幕独立服务未实施'`. 建议: 删除或改写该尾句为指向第 47-50 行服务条目及残留说明. 另: 第 162 行仍写 "索引异步化, 日志异步队列, 运行期轮转, RSS 软阈值与大规模/慢盘基准仍未实施", 与 P3/P4 已完成状态不符, 该句非 P5 引入, 建议一并清理.
- **D3 (低) `docs/current/CONFLICTS.md` C-30 同一行内旧结论与追加的 P5 段落冲突, 且保留旧的 thumbcache "POST 分支仍内联" 字样.** 证据 `[读码]`: C-30 "处置" 列先写 "其余路由仍在 if 链, 领域模块/播放字幕独立服务未提取.", 紧接着追加 "续 P5 (C1-C3): 四个 createXxx(deps) 模块的依赖全部注入..."; 行首仍保留 thumbcache GET 迁移时的 "POST 仍内联" 描述, 而后续已有 thumbcache POST 迁移记录. 状态 `open` 本身正确, C-30 仍应保持 open 到残留辅助实现收口或明确取舍. 建议: 将旧结论标注为历史阶段或改写, 避免同格自相矛盾; 状态不变.

### 附注 (非阻断)

- **N1 (报告措辞) `report.md` 第 481 行 "server.js 只保留装配/生命周期与薄包装" 属夸大表述**: 实际 server.js 仍保留字幕辅助 `probeExtSubs/checkExtSub`/3 分钟清扫定时器, 搜索辅助 `rootCmpKey/armSearchRebuildTimer/searchEntryFromIndex` 与 Everything 客户端, 缩略图底层生成器与缓存路径函数等; 同报告第 518 行已如实列出残留, 建议把第 481 行改为 "保留装配/生命周期, 同名薄包装与未提取的辅助实现". 第 479 行标题 "(提交 C5)" 在提交前读起来像已完成提交, 建议与 `current-summary.md` 一致写 "待提交 C5"; 第 517 行末尾双句点属笔误.
- **N2 (依赖清洁) `src/play-service.js` 第 21 行注入列表包含 `findPlayJob` 与 `cancelPlayJob`, 但模块体内未调用 (`findPlayJob` 仅出现于解构, `cancelPlayJob` 仅出现于注释); `server.js` 也照传.** 不影响行为, 属多余注入面; 后续可移除或明确保留原因. `[实测]` `[读码]`
- **N3 (测试清洁) 少量断言偏弱或标签不准**: `test/searchservice.mjs` 第 227 行 `snap.size >= 2` 只校验测试自己在调用前建的局部快照, 对服务行为无证明力; 第 122 行 `savedText.includes('movies\ta-1'.replace('a', '')) || savedText.includes('movies\t-1\t0')` 两个条件实质等价, 写法绕; `test/subtitleservice.mjs` 第 86 行 `safeStem` 断言用 `||` 连接精确值与通用字符集检查; 新测试边界检查只扫 `require(` 与 `process.env`, 未扫 `import` 与 `process.pid`/`process.memoryUsage` (本次独立扫描已确认无 import, process.env 为 0). 这些不构成空测试: 四个套件其余断言覆盖真实行为且全部通过, 建议后续收紧. `[读码]` `[实测]`
- **N4 (既有残留, 非 P5 引入)**: `readIdxSidecar` 丢失 `rootPaths` 的既有行为仍在 (第 3 节实测复现, report 已记录); `verdict-p4.md` 附注 N1 的固定 `.tmp` 同目标并发保存未互斥风险仍在 `src/search-index.js`/`saveSearchIdx`, P5 未改该逻辑. C-30 open 与这些残留一致, 留待 P6/后续评估.
- **N5 (收尾建议)**: 本 verdict 落盘后, lead 收口时同步 `status.md`/`report.md`/`current-summary.md`/`CONFLICTS.md`/`ARCHITECTURE.md` 中的 "待出具/未实施/未提取" 旧表述, 运行 `node test/fwlint.mjs` 与 `npm run check:doc` 确认零全角与文档门禁通过. `[推断]` 文档同步本身无需改代码或重跑重型测试.

## 8. 复核总结

无代码缺陷, 无测试失败, 无行为偏离, 无阻断性文档问题. 结论 **accepted with notes**: 建议接受 P5 C1-C3 并进入 C5 提交; 提交前后按 N5 清理 D1-D3/N1 所述陈旧表述与措辞即可.
