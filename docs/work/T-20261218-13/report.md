# T-20261218-13 Q-10 报告 (部分实施 + 容量基准与运维文档)

日期: 2026-12-18 18:50 +08:00
状态: running, Q-10 未整体完成, 未出具独立验收.

## 1. 已实施

- `public/index.html` `spIdxHtml`: 读取 `status.hitLimit` / `status.limitUsed`, 触顶显示 `sp-warn` 提醒结果可能不完整, 并给出调高 [文件上限] 或重建索引的操作说明 (`setcheck` 658/0, `syncaliascheck` 58/0, `syncgatecheck` 31/0).
- `/api/stats` 新增真实字段: `memory` (rss/heapUsed/heapTotal/external/arrayBuffers MB), `eventLoop` (perf_hooks `monitorEventLoopDelay` p50/p95/p99/max/mean ms), `cacheBytes.listCache` (字节/总预算/单条上限/skipped/hits/misses/entryBytes), `search` (loaded/entries/hitLimit/scanLimit), `limits`.
- `listCache` 双预算: `LIST_CACHE_MAX_BYTES` 默认 32 MiB, `LIST_CACHE_ENTRY_MAX_BYTES` 默认 256 KiB (环境变量可覆盖, 0=不限). 超预算响应正常返回但不进缓存 (`listCacheSkipped++`), 写入时按 FIFO 淘汰到条数与字节均不超限; 覆盖同键先扣旧字节; `listCacheGet` 累计命中/未命中.
- 新增 `tools/dev/bench-capacity.mjs`: 临时目录生成合成目录树, 随机空闲回环端口起临时隔离实例, 本机同源来源判定, 无账号口令; 测大目录/子目录/搜索延迟与 `/api/stats` 指标, 结束删除临时目录 (可 `--keep` / `--json=`).
- 新增 `docs/ops/CAPACITY.md`: 阈值表, 可观测性入口, 实测基准, 慢盘/日志写失败/关闭行为, 复现命令与未实施项.

## 2. 实测基准 `[实测]`

环境: Windows 10/11 本机, Node v26.15.0, 合成空文件 (仅测元数据列举与缓存, 不解码媒体).

| 命令 | 结果 |
| --- | --- |
| `node --check tools/dev/bench-capacity.mjs` | exit 0 |
| `node tools/dev/bench-capacity.mjs --files=6000 --dirs=12 --rounds=10` | 6000 文件: 大目录首轮 p50 1.7ms / max 204.8ms; 子目录 p50 37.5ms; 搜索 p50 37.2ms / p95 39.1ms; RSS 65.6 -> 75.5 MB; listCache 753845 字节; 索引 6013 条; eventLoop p50 10.81ms / p95 70.12ms / p99 267.39ms / max 267.39ms |
| `node tools/dev/bench-capacity.mjs --files=30000 --dirs=30 --rounds=8` | 30000 文件: 大目录首轮 p50 159.5ms / max 347.5ms; 子目录 p50 68.4ms; 搜索 p50 36.8ms / p95 38.9ms; RSS 约 75 -> 97.3 MB; listCache 1205553 字节; 索引 30031 条; eventLoop p50 11.25ms / p95 88.47ms / p99 149.82ms / max 262.67ms |

局限: 本机 SSD, 占位空文件, 未覆盖慢盘/网络盘, 10 万至百万文件, 并发转封装, 慢客户端.

## 3. 关联回归

- `node test/q08methods.mjs` 81/0 (大目录跳过/总预算淘汰/命中未命中计数).
- `node test/runall.mjs --iso --only=statscheck,docacheck,perfcheck,admit,refusecard` 5/5.
- `node test/fwlint.mjs` 607+ 文件零全角.

## 4. 未完成 (C-32 仍 open)

- 搜索索引全量扫描/载入/保存/遍历异步化 (分片/worker) 未做.
- 日志异步有界队列/worker, 请求 ID 贯穿与运行期 out/err 硬上限轮转未做.
- RSS 软阈值未做.
- 10 万至百万文件, 慢盘, 并发播放完整基准未做.
- `/api/stats` 指标未在设置页全面展示 (仅搜索触顶提醒在前端呈现); 触顶提示尚无专门浏览器断言.

## 5. 续做 (2026-12-19 00:38 +08:00): 设置页容量指标展示 + 真实 Chrome 回归

- `public/index.html`: `spLoadSearch` 在三个搜索域加载完成后 GET `/api/stats` 并写入 `SP.search.stats` (失败忽略, 不影响搜索面板); `spIdxHtml` 读 `slot.stats` 在索引面板追加一行 `<p class="sp-note">运行指标: 内存占用 X MB; 主线程延迟 P95 Y ms; 列表缓存 Z</p>` (X=`Number(memory.rssMB).toFixed(1)`, Y=`Number(eventLoop.p95Ms).toFixed(1)`, Z=`spSize(Number(cacheBytes.listCache))`; 未取到 stats 不显示). 未新增顶层函数 (仍 658), `spEsc(` 调用数不变; CRLF 21899 -> 21913 (新增 14 行, 裸 LF 0), `test/syncaliascheck.mjs` 基线同步 21913.
- 新增 `test/q10ui.mjs` 13 条: 真实 headless Chrome + 临时隔离实例 (随机回环端口, 无账号口令). 场景: 加载 `/settings` -> 点击导航 [搜索与索引] -> 等待 `SP.search.stats` 与 `#spSearchBody` 含 `运行指标` -> 断言节点侧 `/api/stats` 字段形状 (memory.rssMB/eventLoop.p95Ms/cacheBytes.listCache/limits.listCacheBytes), 页面 `SP.search.stats` 数值为正/有限, 面板文本包含 `内存占用 X MB` 与 `主线程延迟 P95 Y ms` 且与 stats 一致, 含 `列表缓存 ` 标签, 无 `undefined`/`NaN`/占位, 页面零未捕获异常. 已登记 runall SUITES (`base:false`).
- 实测 `[实测]`: `node test/q10ui.mjs` 13/0; `runall --iso --only=setcheck,syncaliascheck,syncgatecheck,syncwiringcheck,sputilcheck,q07behavior,q07syncfail,q09modules` 8/8 (2m56s; setcheck 658/0, sputilcheck 301/0, syncaliascheck 58/0, q07behavior 125/0, q07syncfail 14/0, q09modules 38/0); `runall --tier=quick` 9/9 (4.9s).

## 6. 续做 (2026-12-19 13:52 +08:00): 10 万文件容量基准实测 (C-32 仍 open)

- 运行 `node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5 --json=docs/work/T-20261218-13/bench-capacity-100k.json` (临时目录/随机端口, 结束自动清理; 本机 SSD + 占位文件, 未覆盖慢盘/网络盘/百万文件/并发转封装).
- 实测 `[实测]` 结果 (见 `bench-capacity-100k.json`):
  - 生成: 100000 文件 / 64 子目录, 21.54s.
  - 内存: statsBefore RSS 66.6 MB / heapUsed 12.55 MB -> statsAfter RSS 139.28 MB / heapUsed 53.02 MB / heapTotal 81.57 MB / external 7.03 MB.
  - 大目录 `/api/list` 5 轮: 全部 200, 未截断 (truncatedRuns=0), 延迟 min 122.7 / p50 137.3 / p95 340.9 / max 340.9 ms.
  - 子目录 `/api/list` 5 轮: 全部 200, min 108.4 / p50 126.9 / p95 3385.5 / max 3385.5 ms (首轮大目录/扫描负载下出现一次秒级尖峰; 未据此判定缺陷, 需后续异步索引/慢盘基准复核).
  - 搜索 `/api/search`: 5 轮全部 200, min 36.5 / p50 36.8 / p95 38.9 / max 38.9 ms; statsAfter search loaded=true, entries=100065, hitLimit=false, scanLimit=0.
  - 事件循环延迟: statsBefore mean 197.9 / p50 120.72 / p95 275.25 / p99 275.25 / max 275.25 ms; statsAfter mean 46.28 / p50 62.72 / p95 72.81 / p99 120.72 / max 275.25 ms (包含基准自身 100k 文件生成/读取与索引扫描阶段).
  - listCache bytes: 0 -> 1181183 B.
- 结论: 10 万文件级列表/搜索/内存可观测证据已补齐; 仍为 SSD/占位文件/无并发播放场景. Q-10 剩余项不变: 搜索索引异步化 (扫描/载入/保存/遍历), 日志异步有界队列/worker 与运行期 out/err 轮转, RSS 软阈值, 百万文件/慢盘/并发播放基准; 独立验收未出具. C-32 open.
## 7. 续做 (2026-12-19 13:58 +08:00): RSS 软阈值 (warn 384 MB / action 512 MB)

- 新增 `src/memory-guard.js`: `createMemoryGuard({warnMB, actionMB, onTransition})` 纯状态机, `evaluate(rssBytes)` 返回 `{level, rssMB, warnMB, actionMB, transitions}`, 默认 warn 384 MB / action 512 MB, actionMB 小于 warnMB 时夹到 warnMB, 仅级别变化时同步调用 onTransition(next, prev, rssMB) (回调异常被吞). 级别: ok (< warn), warn (>= warn), action (>= action).
- `server.js`: 顶部 require memory-guard; 在 `eventLoopStats`/`memoryStats` 旁创建 `memoryGuard` (阈值可用环境变量 `LANSHELF_RSS_WARN_MB` / `LANSHELF_RSS_ACTION_MB` 覆盖); `onTransition` 用 log 记 `内存软阈值:<prev> -> <next> (RSS <n> MB, warn <w> MB, action <a> MB)`, 进入 action 时清空非关键 `listCache` 与 `listCacheBytes=0` (不终止播放/认证请求); `memoryStats()` 在原有 rssMB/heapUsedMB/heapTotalMB/externalMB/arrayBuffersMB 之外追加 `rssLevel/rssWarnMB/rssActionMB/rssTransitions`, 保持既有字段与 q10ui 展示兼容.
- `tools/dev/package.mjs` 白名单与 `README.md` 发布清单加入 `src/memory-guard.js`.
- `test/q06routes.mjs` 扩到 946 条: 3r1 节直接单测 memory-guard (默认阈值; 低于/进入 warn/区间不重复/进入 action/区间不重复/回落 ok 的 transitions 与回调参数; actionMB<warnMB 夹取及回调抛错被吞; 非数字 rss 为 0) 与 server 接线/action 清 listCache 源码断言.

### 7.1 实测 `[实测]`

- `node --check src/memory-guard.js` / `server.js`: exit 0; `node test/q06routes.mjs`: 946/0; `node test/q10ui.mjs`: 13/0 (真实 Chrome 仍能读 stats.memory); `fwlint`: 662 文件零全角.
- 定向回归 `runall --iso --only=q06routes,q08methods,q08reliability,p0fix`: 4/4 (41.0s); `packagesmoke`: 46/0; `runall --tier=quick`: 9/9.
- 全量说明: 本轮未跑全量; 最近一次全量通过为 13:25:12 轮次 (早于本轮及前几轮修补).
- 局限: action 级别只清理 listCache, 未暂停/中止搜索索引扫描或跳过其他缓存写入; 索引异步化,日志异步队列/worker 与运行期 out/err 轮转仍未做; C-32 open.
## 8. 续做 (2026-12-19 14:00 +08:00): RSS action 级别跳过非关键列表缓存写入

- `server.js` `listCachePut`: 写入前采样 `memoryGuard.evaluate(process.memoryUsage().rss)`; 级别为 `action` 时 `listCacheSkipped++` 并返回 false (不写 listCache, 仍正常返回列表响应); 其他级别照旧并驱动 warn/action/ok 迁移与 onTransition (进入 action 清空已有 listCache/listCacheBytes, 记软阈值日志).
- `test/q06routes.mjs` 扩到 947 条, memory-guard 节新增 listCachePut 在 action 级别跳过写入并累计 skipped 的源码接线断言.

实测 `[实测]`: `node --check server.js` exit 0; `q06routes` 947/0; `q08methods` 81/0; `q10ui` 13/0 (真实 Chrome); `runall --tier=quick` 9/9 (4.6s); `fwlint` 662 文件零全角. 本轮未跑全量 (最近全量 13:25:12 早于近几轮修补). 仍余: action 级别暂停/中止搜索索引扫描未做; 索引异步化,日志异步队列/worker,运行期 out/err 轮转,百万文件/慢盘/并发播放基准未做; C-32 open.
## 9. 续做 (2026-12-19 14:03 +08:00): RSS action 级别中止索引扫描

- `server.js` `startSearchScan` 的 `step`: 每片开头 (generation 检查后) 采样 `memoryGuard.evaluate(process.memoryUsage().rss)`; 级别为 `action` 时 `searchScan.rssActionAborts++` 并调用 `abortSearchScan('内存超过 action 阈值 (RSS <n> MB), 已中止本次索引扫描')`, 停止后续分片并走既有中止清理/回读盘上 meta 路径, 不继续累积内存. 正常/warn 级别行为不变.
- `test/q06routes.mjs` 扩到 948 条, memory-guard 节新增 step 检查 RSS action 并 abortSearchScan 的源码接线断言.

实测 `[实测]`: `node --check server.js` exit 0; `q06routes` 948/0; `fwlint` 662 文件零全角. 本轮未跑全量 (最近全量 13:25:12 早于近几轮修补). 仍余: 索引扫描/载入/保存/遍历异步化,日志异步有界队列/worker,运行期 out/err 轮转,百万文件/慢盘/并发播放基准; C-32 open. action 级别的扫描中止未做真实 512MB 注入实测, 仅代码路径与接线核对.
## 10. 续做 (2026-12-19 19:12 +08:00): RSS action 路径真实服务集成测试 (低阈值 env)

- 新增 `test/q10rss.mjs`: 启动临时隔离真实 server (随机回环端口, 临时 data/cache/logs/browse, 无账号; 环境变量 `LANSHELF_RSS_WARN_MB=1` / `LANSHELF_RSS_ACTION_MB=2` 使真实 action 路径无需分配 512 MB 即可触发); 使用 loopback Origin 请求 `/api/stats`,两次 `/api/list?dir=<root>/media`,再次 `/api/stats`; 结束 shutdown + kill + 清理临时目录.
- 实测 `[实测]` `node test/q10rss.mjs`: 7/0. 断言: 临时 server 启动; `/api/stats` memory.rssWarnMB=1/rssActionMB=2; rssLevel=action 且 rssTransitions>=1; action 级别 `/api/list` 两次仍 200 且 entries>=1; `/api/stats.cacheBytes.listCacheSkipped` 相对初始增加 (action 跳写 listCache); listCache 条目与字节保持 0 (进入 action 时清空); search/stats 仍可用且真实 RSS>2 MB.
- 说明: 本轮未改产品代码, 仅新增集成测试与文档; `fwlint` 663 文件零全角 (新增测试文件). 仍余: 索引扫描/载入/保存/遍历异步化,日志异步有界队列/worker,运行期 out/err 轮转,百万文件/慢盘/并发播放基准与独立验收; C-32 open. action 级别真实 512MB 内存注入仍未做, 低阈值 env 覆盖同一代码路径.
## 11. 续做 (2026-12-20 06:40 +08:00): Q-10 E1-E2 日志异步有界队列与运行期轮转 (P3, 提交 C3)

- 范围: 完成 remaining-plan P3 = Q-10 E1 (异步有界日志队列, 丢弃/失败/轮转计数, 退出 flush, /api/stats 暴露) 与 E2 (运行期 out/err 硬上限轮转 + diag 轮转入队). admin-audit.log 保持同步严格追加语义 (Q-08), 未入队.
- 新增 `src/log-queue.js`:
  - `createLogQueue({ sink, maxLines, maxBytes, maxBatchLines, onWriteError })`: `push(line)` 只入队 (O(1), 不抛错); setImmediate 调度; 同一时刻最多一个在途 sink 写; 在途期间到达的行按 maxBatchLines 成批写出; 队列满 (行数或字节) 丢弃新行并累计 dropped/droppedBytes; 写失败累计 writeErrors/writeFailedLines 且不重排; `flushSync()` 同步排空; `drainThen(cb, ms)` 等在途写 (上限 ms) 后同步排空剩余行再回调; `stats()` 暴露 depth/bytes/limits/enqueued/flushed/dropped/droppedBytes/writeErrors/writeFailedLines/batches/peakLines/peakBytes/lastWriteMs/lastError 与 sink 统计.
  - `createOutSink({ fd, isTTY, logFile, rotatedFile, maxBytes, eol })`: 写已打开的 fd 1/2 (托盘 Start-Process 重定向 / 测试 stdio 文件 / stdout stderr 管道); 文件超过预算时把当前文件复制成 `.1` 再原地截断 (继承的句柄打开时改名会 EBUSY). Start-Process 重定向句柄: `ftruncateSync(fd,0)` 后改用显式位置写 (截断不重置文件指针). 测试用 `fs.openSync(...,'a')` 的追加句柄: `ftruncateSync` 报 EPERM 时回退 `truncateSync(logFile,0)` 并保持非位置写 (追加句柄写到 EOF). 只有 `fs.statSync(logFile).size === 跟踪位置` 才轮转; 外部追加过的文件 (如 logpoll/logboundcheck 手工构造 out.log) 不轮转并计 rotateErrors, 既不覆盖也不搬走. 轮转先复制到 `.tmp`, 截断成功后再 rename 成 `.1`, 失败清理临时文件.
  - `createDiagSink({ file, maxBytes })`: 实现原 diagRotate/diagWrite 语义 (关闭 fd -> rename 成 `.1` -> 下次写重开 'a'), 每次批写前判断超预算; 写失败或打开失败计入 openErrors/writeErrors.
- `server.js` 接线:
  - 默认预算: out 5MB (`LANSHELF_OUT_LOG_MAX`), err 5MB (`LANSHELF_ERR_LOG_MAX`), diag 20MB (`LANSHELF_DIAG_MAX`), 队列 4000 行 / 4MiB (`LANSHELF_LOG_QUEUE_LINES` / `LANSHELF_LOG_QUEUE_BYTES`), 批 200 行 (`LANSHELF_LOG_BATCH_LINES`); 全为正数才生效否则用默认.
  - `log()` 脱敏后入 out 队列; 广播由 out 队列 onFlush 在一批真正写出后触发 broadcastInvalidate(['log']) (syncMode 下同步触发), 避免 /api/log 增量拉取早于文件可见; `diag()` 脱敏后入 diag 队列 (不广播). TTY 下 out 仍走 console.log.
  - 新增 err 通道: 非 TTY 时接管 `process.stderr.write` 入 err 队列 (Node 警告与 console.error 都走它), 保持同步回调; 原生崩溃栈等绕过 JS 的直写仍走继承的 fd 2, 进程随后退出, 由托盘启动前轮转兜底 (代码注释与报告如实记录).
  - 退出: `server-lifecycle` 的 exit 注入改为 `exitAfterLogFlush(code)` (三条队列各 drainThen(...,300), 完成或超时后同步排空并 process.exit); 另注册 `process.on('exit')` 对三条队列 flushSync 兜底; `server.on('error')` 的 FATAL 也改走 exitAfterLogFlush(1); main().catch 保持 exitCode=1 自然退出.
  - `statsSnapshot` 增加 logStats -> `/api/stats` 新增顶层 `logs: { out, diag, err }`; `src/stats-snapshot.js` 增加 `logs: typeof d.logStats === 'function' ? d.logStats() : null`.
  - 托盘 `tray-supervisor.ps1` 启动前 >5MB 轮转保持不变, 与新运行期轮转文件名一致 (server.out.1.log / server.err.1.log); diag 保持 server.diag.log.1.
- 文档/白名单: `tools/dev/package.mjs` RELEASE_FILES 增加 `src/log-queue.js`; README src 57->58, 顶层 13->14, logs 目录列出轮转文件; ARCHITECTURE.md 模块清单与变更记录; CONFLICTS.md C-32 状态与证据更新 (仍 open).
- 新测试 `test/logqueue.mjs` (登记 runall SUITES, id logqueue): 初版 93 通过 / 0 失败, 修订后 101 通过 / 0 失败 (追加 onFlush/eolBytes/轮转顺序与 safeErrText 单测). 覆盖:
  - 队列: 异步入队/顺序/批大小/单在途; maxLines 与 maxBytes 满丢弃计数; 写入失败计数且后续行继续; flushSync 同步排空并取消已调度 immediate; drainThen 等在途写后同步排空, 回调一次; 慢写超时回退.
  - out sink: 类托盘非追加 fd 200 字节预算轮转一次 (前 6 行进 .1, 当前文件从第 7 行开始, 无 NUL 空洞, flushSync 轮转后仍追加); 追加 fd 外部追加不轮转不覆盖; 追加 fd 无外部追加时按路径截断回退轮转无丢失.
  - diag sink: 100 字节预算轮转, .1 含前 4 行, 当前文件从第 5 行开始, 重开追加不重复.
  - 真实 server (临时目录, LANSHELF_OUT_LOG_MAX=1500, LANSHELF_DIAG_MAX=800): 启动行异步落 out.log; /api/stats.logs.{out,diag,err} 字段与计数; out/diag 运行期轮转生成 .1 文件且当前文件有界; /api/log 请求行在 diag; /api/shutdown 后退出码 0, out.log 含开始/结束关闭行, diag 含 shutdown begin; 同目录二次启动 (预算放大) 前次内容保留为前缀, 每次运行关闭行各出现一次无重复; stdout 管道模式启动行与关闭行仍被捕获; NODE_OPTIONS --require 探针发 process.emitWarning 验证 err 捕获与运行期 err.log 轮转 (.1 存在, 无写错误, 退出 0).
- 实测 `[实测]`:
  - `node test/logqueue.mjs`: 最终 101 通过 / 0 失败 (新增 4b syncMode/onFlush 断言,eolBytes 记账,safeErrText 去路径断言与 /api/stats 无路径泄漏断言).
  - `node test/runall.mjs --iso --only=logqueue,shutdowncheck,exccheck,q04privacy,q08reliability,p1lock,q06routes`: 7/7 (52.3s; shutdowncheck 46/0, exccheck 24/0, q04privacy 51/0, q08reliability 29/0, p1lock 52/0, q06routes 948/0, logqueue 84/0 at that time).
  - `node test/runall.mjs --iso --only=logpoll,logboundcheck,q08methods,q05taskstate`: 4/4 (38.3s; logboundcheck 19/0, q08methods 81/0, q05taskstate 16/0, logpoll 完成).
  - `node test/runall.mjs --iso --only=packagesmoke,trayhealthcheck,docacheck`: 3/3 (1m01s; packagesmoke 46/0, trayhealthcheck 156/0, docacheck 36/0).
  - 加 err 通道后复跑 `runall --iso --only=logqueue,exccheck,q08reliability,shutdowncheck,p1lock,q04privacy,q06routes,packagesmoke,trayhealthcheck`: 9/9 (1m47s; logqueue 93/0).
  - `node test/q10rss.mjs`: 7/0; `runall --tier=quick`: 9/9 (4.7s); `node test/fwlint.mjs`: 678 文件零全角.
  - 真实 Start-Process 重定向实测 (临时目录, env LANSHELF_OUT_LOG_MAX=1500 / LANSHELF_DIAG_MAX=800, 20 轮 /api/stats + /api/log): `/api/stats.logs.out.sink = { rotations: 2, rotateErrors: 0, size: 1079, positional: true, maxBytes: 1500 }`; `logs.diag.sink = { rotations: 1, rotateErrors: 0, size: 413, maxBytes: 800 }`; `POST /api/shutdown` 200 后进程退出; 退出后文件: server.out.log 416B 含 `优雅关闭结束` 且无 NUL 空洞, server.out.1.log 1175B, server.diag.log 797B 含 `shutdown begin` 与 `shutdown counts`, server.diag.log.1 767B, server.err.log 0B.
  - 完整门禁 `gate --full` (第三轮, 2026-12-20 07:15 启动, 20m46s, exit 0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20g.log`): quick-static 9/9 (4.8s), doc 6/6 (4.1s), package-smoke ok 17.4s (46/0), iso-full ok 1246.9s `COUNTS selected=87 passed=86 failed=0 skipped=1` (唯一 skipped 为 p1check 无 LS_PASS 按设计), `[gate] done failed=0`. 第三轮之后按独立复验附注又做了 onFlush/eolBytes/轮转顺序/p0fix remainingParts/safeErrText 单测小修, 最终代码重跑结果见第 11.1 节.
- 修订 (2026-12-20 07:00, 首轮 `gate --full` 两处红后):
  - statscheck `不含服务器路径或临时目录名` 红: 新 `logs` 统计的自定义 sink 曾暴露绝对路径字段 (file/rotatedFile), lastError/lastRotateError 也可能含路径. 已从 sink 的 stats() 移除 file/rotatedFile, 错误文本统一经 safeErrText 去掉盘符路径与反斜杠. statscheck 复跑 30/0.
  - p0gate `服务端确认是清理后复核拒绝` 红: 管道捕获 stdout 时, 异步队列的 setImmediate + 异步 fs.write 让刚写入的拒绝日志晚于 HTTP 响应到达父进程, 测试在 await 响应后立即读 `s3.out` 找不到该行. 新增队列选项 `syncMode`: stdout/stderr 为非 TTY 且非普通文件 (管道/字符设备) 时 `push` 经 `sink.writeSync` 在调用栈同步写出, 保持旧实现行为; 托盘/文件重定向与 TTY 仍为异步队列. out/err 队列在 server.js 按 `!isTTY && sink.isFile === false` 启用 syncMode. p0gate 复跑 54/0.
  - 首轮全量结果 (2026-12-20 06:29 启动, 20m46s, exit 1): iso-full selected=87 passed=84 failed=2 (statscheck, p0gate) skipped=1, 其余 84 支全过 (含 logqueue 93/0, q07*, q06routes 948/0, packagesmoke 46/0, trayhealthcheck 156/0, docacheck 36/0). 修订后 `runall --iso --only=logqueue,statscheck,p0gate`: statscheck 30/0, p0gate 54/0, logqueue 97/0 (第三次重跑因测试自身 batching 期望更新后再跑通过, 见 status). 完整门禁需重跑, 以重跑结果为准 (见 RESULT 行).
  - 第二轮全量结果 (2026-12-20 06:53 启动, 20m14s, exit 1): iso-full selected=87 passed=85 failed=1 skipped=1; 唯一失败 p0fix 异常退出 code 1: `test/p0fix.mjs` 的 P0-1 用 `readdirSync(thumb/play/ef/<entry>)` 假定 ef 下全是目录, 而真实转封装产物键随机, 本次临时夹具算出的键前两位恰为 ef, 文件 `play/ef/ef60ded4....mp4` 直接落在 ef 下导致 ENOTDIR. 这是既有测试的结构性隐患 (与日志改动无关, 概率 1/256), 已把 remainingParts 改为只统计 ef 下各子目录里的 mp4 (countOldParts, 不计 ef 根下的新产物, 避免重复计数); p0fix 复跑 77/0. 同轮 statscheck 30/0 与 p0gate 54/0 均通过.
- 未做/残留: 搜索索引扫描/载入/保存/遍历异步化 (E3), 百万文件/慢盘/并发播放/真实 512MB 注入基准 (E4), Q-10 独立验收 (E5); err 通道只捕获经 process.stderr.write 的输出, 原生崩溃直写不经队列; drainThen 300ms 超时后仍会强制退出 (极端慢盘下在途批次可能丢失, 但排队行会同步写出); C-32 仍 open; 整体目标未完成.

### 11.1 独立复验与附注处理 (2026-12-20 07:42 +08:00)

- 独立复验子代理 q10-p3-verifier 出具 `docs/work/T-20261218-13/verdict-p3.md`: 结论 **accepted with notes** (P3 E1-E2 主体验收通过, 无阻断性产品缺陷, 8 条附注跟踪). 复验实测: `node test/logqueue.mjs` 97/0 (当时版本); `runall --iso --only=...` 14/14 (156.4s, 含 logpoll 24/0, logboundcheck 19/0, statscheck 30/0, p0gate 54/0, packagesmoke 46/0, trayhealthcheck 156/0); fwlint 679 文件零全角 (含 verdict); q10rss 7/0; 另单跑 p0fix 77/0; 核对 gate-full-2026-12-20g.log 与报告一致. 未重跑完整门禁; Start-Process 手动数字未独立复现, 只核对日志与代码路径.
- 附注处理 (lead):
  - N-1 文档陈旧: 本文件数量改为 101/0, 补记第三轮门禁与最终结果; ARCHITECTURE/CONFLICTS/current-summary 同步.
  - N-2 p0fix 产物键前缀 ef 时 remainingParts 重复计入新产物: 已改为 countOldParts (只数 ef 下各子目录内 mp4, 不计 ef 根下新产物); countMp4(play) === remainingParts + 1 两种前缀都成立.
  - N-3 广播早于落盘: 队列新增 onFlush 回调, server 的 outLogQueue 在每批成功写出后调用 broadcastInvalidate(['log']) (syncMode 同步触发); log() 不再直接广播.
  - N-4 safeErrText: 新增单测 (带盘符路径的错误消息输出为 <path>, 无反斜杠); 含空格路径/UNC 只保证无反斜杠, 路径文本可能保留正斜杠片段 (低风险, 记入残留).
  - N-5 字节记账 +1 低估 CRLF: 队列新增 eolBytes 选项, out/err 队列传 os.EOL.length (Windows 2), diag 传 1; 新增单测断言.
  - N-6 轮转 rename/copy 双失败时可能丢旧段: 轮转顺序改为 copy tmp -> rename tmp 覆盖 .1 -> 再截断当前文件; rename 失败则不动当前文件 (旧 .1 保留), 截断失败时旧内容已在 .1. 未构造人为 rename 失败注入, 属读码+既有测试覆盖.
  - N-7 stderr 接管: 分块拆行/补换行/丢空行/同步回调恒 true 为已知设计取舍; 原生崩溃直写不经队列已在注释与报告注明.
  - N-8 ARCHITECTURE RSS 条目旧英文 "not implemented yet" 已改为实际行为 (action 跳过 listCache 写入并中止当前索引扫描; 真实 512MB 注入未做).
- 附注修订后定向实测: `runall --iso --only=logqueue,p0fix,p0gate,logpoll,exccheck,shutdowncheck,q06routes,statscheck,q08reliability,p1lock,packagesmoke,trayhealthcheck,sbrealtime` 13/13 (4m07s; logqueue 101/0, p0fix 77/0, p0gate 54/0, logpoll 完成, exccheck 24/0, shutdowncheck 46/0, q06routes 948/0, statscheck 30/0, q08reliability 29/0, p1lock 52/0, packagesmoke 46/0, trayhealthcheck 156/0, sbrealtime 17/0); fwlint 679 文件零全角.
- 最终完整门禁 (第四轮, 2026-12-20 07:49:08 启动, 20m43s, exit 0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20h.log`): quick-static 9/9 (4.8s), doc 6/6 (4.2s), package-smoke ok 17.4s (46/0), iso-full ok 1243.8s `COUNTS selected=87 passed=86 failed=0 skipped=1` (唯一 skipped 为 p1check 无 LS_PASS 按设计), `[gate] done failed=0`. 该轮在附注修订 (onFlush/eolBytes/轮转顺序/p0fix countOldParts/safeErrText 单测) 之后运行, 是 C3 提交对应的最终门禁. 四次全量记录: e (首轮 statscheck+p0gate 红), f (第二轮 p0fix ENOTDIR 红), g (修订后首轮全绿 86/87), h (附注修订后最终全绿 86/87). C3 提交 `745c668` 已推送 origin/main; GitHub Actions lanshelf-gate run 50557836956 对该提交 completed/success (2026-12-20 08:16 +08:00).
## 12. 续做 (2026-12-20 08:40 +08:00): Q-10 E3-E4 搜索索引异步化与百万级/并发播放基准 (P4, 提交 C4)

- 范围: E3 全部可执行项 (扫描/载入/保存/遍历/idxNoteDir 异步化) + E4 基准扩展与实测 (100k 对比,1M 文件,reindex 期间并发请求与 2 路真实 ffmpeg 转封装播放; 慢盘模拟与真实 512MB 注入未做, 如实记录). admin 审计与日志队列语义不变.
- 新增 `src/search-index.js` (纯函数+注入式 fsp, 不持有 server 状态):
  - `parseIndexText(raw, { prefix, yieldMs, shouldAbort })`: v2 文本 (`#fbsi2` 头, 行 `rel\tsize\tmtime`, size<0 为目录); 第 256 行且超过 yieldMs 就 setImmediate 让出并检查 shouldAbort; 返回 `{ ok (map.size>0), map, files, dirs, lines, aborted }`. 非有限 size/mtime -> 0; 目录计数/文件计数与原逻辑一致 (非有限 size 计入文件).
  - `loadIndexFile(file, opts)`: fsp.readFile + parseIndexText, 返回 `{ ok, map, files, dirs, bytes, ms, aborted, error? }`.
  - `saveIndexFile(file, map, opts)`: 流式写 tmpFile (默认 file+'.tmp'); 每 chunkBytes (默认 256KiB) 写一次并通过 fh.write 循环处理部分写; 超过 yieldMs 时让出并在让出前检查 shouldAbort; 结束前 close + 再检查 shouldAbort + 同步 renameSync 覆盖目标 (可注入, 检查与覆盖之间无 await 窗口); abort/失败时 close+unlink tmp, 旧文件原样保留; 返回 `{ ok, bytes, entries, aborted?, error? }`.
  - `searchIndexMap(map, opts)`: 与原 searchIndexed 内联循环完全相同的过滤/匹配/排序/上限 (out 达 limit*8 即停); 每 128 条且超过 yieldMs 时让出并检查 shouldAbort; 返回 `{ hits, scanned, aborted }`.
- `server.js`:
  - 常量 `SEARCH_IDX_YIELD_MS = max(1, Number(LANSHELF_IDX_YIELD_MS) || 12)`; 新增 `searchIdxEpoch` (世代号), `searchIdxLoadPromise` 与 `searchIdxLoadEpoch` (载入单飞及其所属世代, 仅同世代复用).
  - `startSearchScan`: `step` 改为 async; 状态 `partial = { dir, items, pos, pending }`; 目录 `await fsp.readdir(dir,{withFileTypes:true})`; 文件先收集 `pending` (最多 STAT_CHUNK=32), 再 `await Promise.all(fsp.stat)`; 每片 60ms 切片, 每次 await 后核对 `myGen !== searchScanGen` 立即退出; 保留 RSS action 中止 (`rssActionAborts++` + abortSearchScan),引擎切走中止与收尾兜底; 保留 scanLimit 只在开始目录前检查 (当前目录剩余条目收完) 与 hitLimit 语义; `pendingDirs = stack.length + (partial ? 1 : 0)`.
  - 收尾: `searchIdx = next; searchIdxEpoch++; searchIdxLoaded = true; finishedAt/scanMs/hitLimit` 后 `await saveSearchIdx(() => myGen !== searchScanGen)`; 世代号变化/aborted 直接返回不让旧链覆盖; 保存失败写 searchScan.error 并打印; 完成日志与 dirty 再扫逻辑保持.
  - `saveSearchIdx(shouldAbort)`: 0 条时仍 dropSearchIdxFiles 不留空壳; 否则 `saveIndexFile(SEARCH_IDX_FILE, map, ...)`; 成功后 stat savedAt + writeIdxSidecar. 保存期间 searchScan.running 仍为 true.
  - `loadSearchIdx`: 单飞 (`searchIdxLoadPromise` 绑定 `searchIdxLoadEpoch`, 仅同世代复用; 世代变了新调用者发起自己的载入), 记录 epoch, `loadIndexFile` 后若 epoch 变了返回 false (丢弃); 成功才替换 searchIdx/searchIdxLoaded/savedAt/files/dirs/done 并补写 sidecar; finally 只在 promise 仍是自己时清空.
  - `ensureSearchIdxLoaded`: async; 记录 epoch, await loadSearchIdx, epoch 变了直接返回当前 searchIdx 不冒充成功; 失败置 searchIdxLoaded=true; 日志文案不变 (加用时).
  - `idxNoteDir`: async, 每 256 条且超过 yieldMs 时 setImmediate; 逻辑与写入值不变. `src/routes/list.js` 两处调用改 `await`.
  - `searchIndexed`: async; `await ensureSearchIdxLoaded()`; 传当前 `searchIdx` 引用与 kindOf/canAccess/user 给 `searchIndexMap`; 返回 hits. `src/routes/search.js` 改为 `const hits = await c.searchIndexed(...)` (q06routes 的同步 mock 经 await 兼容).
  - 启动旧索引无 sidecar 分支: 改为异步自执行块, 进入时记录 epoch, `await loadSearchIdx()` 后 `epoch !== searchIdxEpoch` 直接 return (不置 loaded, 不启动重建); 失败且未在扫描时置 loaded 并 startSearchScan; 成功但偏旧且未在扫描时 startSearchScan. `reindexSearch`/`deleteSearchIdx`/`abortSearchScan`/切到 Everything 分支在重置 searchIdx 时 `searchIdxEpoch++`.
- 兼容性: 索引文本格式/文件头/原子写位置不变; `writeIdxSidecar`/`readIdxSidecar`/`readIdxMeta` 保持同步小文件; `searchIdx`/`searchScan` 字段与接口不变; 日志文案保留 (用时/进度/上限). 新模块加入 `tools/dev/package.mjs` RELEASE_FILES; README src 58->59,顶层 14->15 与发布清单加 `src/search-index.js`.
- 新测试 `test/searchidxasync.mjs` (runall SUITES id searchidxasync): 初版 67 通过 / 0 失败; P4 独立复验修订后 84 通过 / 0 失败 (新增 parse abort, 心跳 maxGap<500 断言, D3 提交点 abort/同步 rename 断言, D1 deleteidx during startup load 回归, D2 lazy load 中切引擎回归):
  - parse: 正常/注释/短行/非有限值/负 size 目录计数; 前缀不符/只有头行 -> ok:false.
  - save/load: 4 条含中文与空格路径往返 (mtime 取整), 文本格式与原子 rename 无 tmp 残留; 缺失文件加载报错; 40000 条大 map 在 3ms 后 shouldAbort -> aborted:true 且旧索引 OLD-INDEX 原样保留,tmp 清理; fsp.open 抛 disk full -> ok:false 且旧索引未动.
  - searchIndexMap: 与原循环参考实现 9 组查询 (含前缀/目录/kind/user/limit) 的 hits JSON 完全一致; limit=3 截断; 空 needle 不扫描; kind=file 过滤; 60000 条稀有 needle 下 shouldAbort 提前终止 (aborted:true, scanned<total).
  - 心跳: setInterval(2ms) 计数在 20000+ 行 parse,30000 条 save,load,全表 search 期间均 >=1 次, 证明协作让出生效.
  - 真实 server (临时 data/cache/logs/media, SEARCH_ENGINE=index, LANSHELF_IDX_YIELD_MS=2): 启动后台异步扫描后 /api/searchcfg ready/indexLoaded/indexed>=5; search.idx 以 #fbsi2 写出; /api/search engine=index 命中, dir scope 命中, kind=image 只回图片, what=dir; 新建 freshly_added_xyz.txt 后 /api/list 触发 async idxNoteDir 再搜索可命中; POST reindex 200 removed>=1 且重建后 indexed>=6 可搜; POST deleteidx 200 removed>=1 后 indexed=0 搜索空; /api/shutdown 退出码 0.
- 基准工具 `tools/dev/bench-capacity.mjs` 扩展: 新增 `--concurrent` (默认 4),`--play` (默认 1),`--scantimeout` (默认 600000ms),`--rsswarn/--rssaction` (选择性写入 LANSHELF_RSS_*); 启动后先 `waitIndexReady` 轮询 /api/searchcfg 并记录 `indexScan { ok, waitMs, indexed, dirs, scanMs, indexBytes, hitLimit }`; statsBefore/statsAfter 增加 search; 末尾新增 `post()`,reindex 阶段: 生成 2 个 0.3s testsrc mkv, POST reindex, 扫描进行中每轮确认 scanning===true 后 4 并发请求 /api/list,/api/search(scope=dir),/api/stats,/api/search(limit=500), 同时 POST /api/play/start 起 2 路真实 ffmpeg 转封装并轮询 /api/play/status 到 ready; 记录 concurrentDuringScan (rounds/requests/failed/statusCounts/latencyMs/scanRunningObserved),playbackDuringScan (startStatus/startMs/ready/readyMs),reindexScan (scanMs/indexed),statsFinal (memory/eventLoop/search). 报告新增 rssBudgetOverride.
- 实测 `[实测]` (本机 Windows 10.0.26100, Node v26.15.0, 6 CPU, 16293MB RAM, 本机 SSD):
  - `node test/searchidxasync.mjs`: 84/0 (修订后; 初版 67/0); `runall --tier=quick`: 9/9; `fwlint`: 684 文件零全角.
  - 定向隔离 `runall --iso --only=searchidxasync,q06routes,setcheck,q09modules,q10ui,docacheck,q04privacy,q08methods,p1lock,logqueue`: 10/10 (3m25s; q06routes 948/0, setcheck 658/0, q09modules 38/0, q10ui 13/0, docacheck 36/0, q04privacy 51/0, q08methods 81/0, p1lock 52/0, logqueue 101/0).
  - 定向隔离 `runall --iso --only=p0fix,p0gate,cachecheck,statscheck,packagesmoke,trayhealthcheck,perfcheck,exccheck,shutdowncheck`: 9/9 (1m48s; p0fix 77/0, p0gate 54/0, cachecheck 100/0, statscheck 30/0, packagesmoke 46/0, trayhealthcheck 156/0, exccheck 24/0, shutdowncheck 46/0, perfcheck 完成).
  - 100k 基准 (`bench-capacity-100k-async.json`, 修正计量后重跑): 生成 100000 文件 20954ms; 异步索引扫描 scanMs 2288, indexed 100000, dirs 65, indexBytes 4701303, hitLimit false; 大目录 (64 子目录) p50 1.7 / p95 7.4ms; 子目录 (1563 文件) p50 108.1 / p95 120.9ms; 搜索 p50 37.1 / p95 39.4ms; RSS 首扫就绪后(列表测量前) 134.38MB, 列表与搜索测量后 141.95MB, 结束 162.66MB; eventLoop 10.02/14.76/37.88/268.96ms (p50/p95/p99/max); reindex 期间 65 轮 260 请求 0 失败, 并发 p50 2 / p95 6.2 / max 220.1ms; 2 路播放 startStatus 200 / startMs 56.9,143.9 / readyMs 266,353 (readyMs = 从 POST 发起到第一次 ready 的墙钟耗时, 与并发请求循环同时进行); reindex scanMs 2393 indexed 100002.
  - 旧同步 100k 基准 (`bench-capacity-100k.json`, 2026-12-19): 大目录 p50 137.3 / p95 340.9ms; 子目录 p50 126.9 / max 3385.5ms; 搜索 p50 36.8ms; RSS 139.28MB; eventLoop p95 72.81 / p99 120.72 / max 275.25ms. 新旧合成树规模相同; 旧基准未等索引扫描完成就开始测大目录, 新基准先等就绪再测并额外给出 reindex 并发数据, 仅作参考.
  - 1M 基准 (`bench-capacity-1m.json`, 修正计量后重跑, --files=1000000 --dirs=128 --rounds=3 --rsswarn=2048 --rssaction=4096): 生成 1000000 文件 210443ms; 扫描 scanMs 26564, indexed 1000000, dirs 129, indexBytes 47221311, hitLimit false; 大目录 p50 1.7 / p95 10.1ms; 子目录 (7813 文件) p50 734 / p95 734.5ms (listSingle 同步 readdir 的热点, 非索引路径); 搜索 p50 37.7 / p95 40.1ms; RSS 首扫就绪后(列表测量前) 325.6MB (heapUsed 149.84MB), 列表与搜索测量后 330.87MB (heapUsed 199.35MB), 结束 317.55MB; eventLoop p50 10.02 / p95 13.34 / p99 20.22 / max 341.31ms; reindex 期间循环直到扫描结束: 728 轮 2912 请求 0 失败, 并发 p50 1.8 / p95 3.1 / max 233ms; 2 路播放 startStatus 200 / startMs 95.8,93.3 / readyMs 414,310 (从 POST 发起到 ready 的墙钟, 与并发循环并行); reindex scanMs 26438 indexed 1000002. 说明: 该场景使用 `--rsswarn=2048 --rssaction=4096` 以避开采样 RSS 接近默认 384MB warn 阈值时触发软阈值降级; 采样最大 RSS 330.87MB 低于默认 384/512MB, 默认阈值下是否会因峰值触发 action 中止未经峰值实测证实; 默认阈值 action 路径由 q10rss (低阈值 env) 覆盖, 真实 512MB 注入未做.
  - 运维文档 `docs/ops/CAPACITY.md` 已更新阈值表 (含日志队列/轮转/索引让出与 RSS),可观测入口,两份基准表,reindex 并发与播放表,复现命令与未实施项.
  - 阶段完整门禁 (D1-D3/A1-A6 修订之后, 第三轮): `node tools/dev/gate.mjs --full` 2026-12-20 09:41:59 启动, 10:03:19 结束, 整轮约 21m20s (iso-full 20m52s), exit 0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20k.log`: quick-static 9/9 (5.0s), doc 6/6 (4.4s), package-smoke ok 17.7s (packagesmoke 46/0), iso-full ok 1253.2s `COUNTS selected=88 passed=87 failed=0 skipped=1` (唯一 skipped 为 p1check 无 LS_PASS 按设计; searchidxasync 84/0, logqueue 101/0, q10ui 13/0 均通过), `[gate] done failed=0`.
- 修订 (2026-12-20 10:05, P4 独立复验 rejected 后):
  - D1 (启动旧索引异步载入期间 deleteidx 被自动重建撤销, 实测预置 800k 行旧索引无 sidecar: deleteidx 200 后日志仍 '旧索引读不出内容,开始后台重建', 最终 indexed 1 且 search.idx 重现): 根因是启动异步自执行块在 await 后只判断 !searchScan.running 未核对 epoch. 已改为进入时记录 epoch, await loadSearchIdx 后 epoch !== searchIdxEpoch 直接 return (不置 loaded, 不 startSearchScan). 回归: test/searchidxasync.mjs 第 6 节 (500k 行无 sidecar, up 后立刻 deleteidx -> indexed 0, scanning false, indexLoaded false, search.idx 不存在, 日志无 '开始后台重建'/'旧索引读不出内容').
  - D2 (懒载入中切 everything 再切回 index 后旧单飞 Promise 导致索引永久跳过, 实测 2M 行: 只有 '没有可用的 search.idx,按需载入跳过', indexLoaded true 但搜索 total 0): 根因是 loadSearchIdx 直接复用任意在途 searchIdxLoadPromise 而不区分世代. 已新增 searchIdxLoadEpoch, 只有同世代才复用; 世代变了新调用者发起自己的载入; ensureSearchIdxLoaded 仍按调用时 epoch 判断成功/失败. 回归: 第 7 节 (500k 行 + sidecar, 首次 search 触发懒载入后 30ms 切 everything, 60ms 后切回 index; 再次搜索命中真实文件且 indexLoaded true, 日志含 '已载入' 不含 '没有可用的 search.idx').
  - D3 (saveIndexFile await f.rename 等待期间忽略 shouldAbort, 实测注入 rename 延迟并翻转 abort 仍返回 ok:true 且覆盖旧索引): 已把最终提交改为同步 rename (renameSync 可注入), 在 shouldAbort 检查与覆盖目标之间没有 await 窗口; 失败/abort 仍删 tmp 且不动旧文件. 回归: 第 2 节新增 shouldAbort 恒真时 rename 调用 0 次且旧索引 OLD-INDEX 保留,tmp 清理, 成功路径经注入的同步 rename 提交一次.
  - A1/A2 基准计量修正: tools/dev/bench-capacity.mjs 的播放计时改为发起 POST 后立即并行轮询, readyMs = 从 POST 到第一次 ready 的墙钟耗时 (不再在并发循环结束后才计时); 并发循环改为每轮 CONCURRENT 个请求按轮次轮换 4 条路径并持续到扫描真正结束 (取消 rounds>=CONCURRENT*50 提前停止). 两份 JSON (bench-capacity-100k-async.json / bench-capacity-1m.json) 已用修正后的脚本重跑并覆盖, 第 12 节与 docs/ops/CAPACITY.md 数值已更新 (1M: 728 轮 2912 请求 0 失败 p50 1.8/p95 3.1/max 233ms; readyMs 414/310; scanMs 26564; RSS 采样的 325.6/330.87/317.55MB).
  - A3 文档表述修正: 1M 使用 --rsswarn=2048 --rssaction=4096 是为避开采样 RSS 接近默认 384MB warn 阈值时触发软阈值降级; 采样 RSS 未超过 384/512MB, 默认阈值下是否会因峰值触发 action 中止未经峰值实测证实; 默认 action 路径仍由 q10rss (低阈值 env) 覆盖, 真实 512MB 注入未做.
  - A5 细节对齐: searchIndexMap 的 limit 采用 floor 语义且 limit===0 直接返回空; startSearchScan 中 readdir 失败不再 dirsDone++ (与原同步实现一致).
  - A4 测试加强: parseIndexText 的 shouldAbort 单测; 心跳断言增加 maxGap<500ms; 新增 D1/D2/D3 回归 (第 2/6/7 节). test/searchidxasync.mjs 修订后 84 通过 / 0 失败.
  - A6 文档: 阶段完整门禁结果,i/j/k 日志与独立复验结论见第 12.1 节 (verdict-p4.md 与最终 verdict 以磁盘文件为准).
- 未做/残留: 慢盘/网络盘模拟与真实 512MB 内存注入未做; 长时多路解码/转码并发未做 (仅 2 路 0.3s 短 remux); listSingle 大目录同步 readdir 仍是热点 (7813 文件约 730ms); 搜索遍历仍 O(n) 全表 (1M 条约 40ms/次, 异步分片不降总耗时); 启动扫描前已存在 search.idx 的旧索引启动路径由单元测试/真实旧索引缺失场景覆盖有限; `loadIndexFile` 整读文件后解析, 峰值内存未采样; `saveIndexFile` 使用固定 `file+'.tmp'`, 同一目标的并发保存未互斥 (第二轮复验附注 N1: 独立探针两个 8000 条 Map 并发保存, 一个 rename ENOENT, 最终盘上为另一个的内容; 真实 server 需旧保存挂起时 reindex 且新扫描抢先保存才可能触发, 未在服务端复现, 后续可用每次唯一 tmp 或保存互斥加固); E5 Q-10 独立整体验收未出具; C-32 仍 open; 整体目标未完成. 门禁结果与独立复验见下文. 续: N1 已由 12.3 节修复关闭.

### 12.1 阶段门禁与独立复验 (2026-12-20 10:10 +08:00)

- 门禁记录 (P4 期间三轮完整门禁, `node tools/dev/gate.mjs --full`):
  - 第一轮 i (`gate-full-2026-12-20i.log`, 2026-12-20 08:35:46 启动, exit 1): quick-static 9/9 (4.9s), doc 6/6 (4.3s), package-smoke ok 18.0s; iso-full 唯一失败 capcheck 异常退出 code 1 (21.1s), 日志 `ERR 测试服务没起来: http://127.0.0.1:8913/` (capcheck 并发拉起 8911-8914 四个实例, 8913 是第三个被等待的实例; 子进程 stdio ignore, 无服务端 stderr 可还原). 随后单独运行 `node test/capcheck.mjs` 123/0, 复验人独立单跑也 123/0; j/k 两轮全量中 capcheck 也均通过. 无证据表明与 P4 改动有关 (P4 新增 require 无启动副作用, 索引初始化在 listen 之后), 判断为环境瞬态启动失败 `[推断]`.
  - 第二轮 j (`gate-full-2026-12-20j.log`, 2026-12-20 08:57:34 启动, 约 20m43s, exit 0): quick-static 9/9 (4.8s), doc 6/6 (4.2s), package-smoke ok 17.4s (46/0), iso-full ok 1244.1s `COUNTS selected=88 passed=87 failed=0 skipped=1`, `[gate] done failed=0`. 该轮运行在 D1-D3 修复之前 (当时 searchidxasync 67/0), 只作为门禁环境稳定性的旁证, 不作为 C4 最终门禁.
  - 第三轮 k (`gate-full-2026-12-20k.log`, 2026-12-20 09:41:59 启动, 10:03:19 结束, 整轮约 21m20s, iso-full 20m52s, exit 0): quick-static 9/9 (5.0s), doc 6/6 (4.4s), package-smoke ok 17.7s (46/0), iso-full ok 1253.2s `COUNTS selected=88 passed=87 failed=0 skipped=1` (唯一 skipped 为 p1check 无 LS_PASS 按设计; searchidxasync 84/0, logqueue 101/0, q10ui 13/0), `[gate] done failed=0`. 该轮在 D1-D3/A1-A6 修订之后运行, 是 C4 提交对应的最终门禁.
- 首轮独立复验 (2026-12-20 09:20-09:35, `verdict-p4.md`): 结论 **rejected (退回)**. 复验人实测当时 `node test/searchidxasync.mjs` 67/0, `runall --iso --only=...` 11/11 (3m43s), fwlint 683 文件零全角, q10rss 7/0, capcheck 123/0; 并复现 3 个缺陷:
  - D1 启动旧索引异步载入期间 deleteidx 被自动重建撤销 (800k 行无 sidecar 旧索引实测).
  - D2 懒载入中切 everything 再切回 index 后旧单飞 Promise 导致索引永久跳过载入 (2M 行实测).
  - D3 `saveIndexFile` 在 await rename 窗口忽略 shouldAbort, 服务端可在世代变化后落盘并写陈旧 sidecar (注入 rename 延迟 50ms 实测).
  - 附注 A1-A6 (基准 readyMs/startMs 计量被夸大, 1M 并发只覆盖前段, RSS 默认阈值中止说法未证实, 测试覆盖不足, limit/dirsDone 细节漂移, 文档未同步门禁).
- 修订 (lead, 见第 12 节修订子条): D1 启动异步块捕获 epoch 并在 await 后复核; D2 单飞 Promise 绑定 searchIdxLoadEpoch, 仅同世代复用; D3 最终提交改为同步 renameSync (可注入) 且检查与覆盖之间无 await 窗口; A1/A2 基准脚本改为并发轮询 ready 与跑到扫描真正结束并重跑两份 JSON; A3 表述改为预防性覆盖 RSS 阈值, 默认阈值下 1M 未实测; A4 测试加强; A5 limit floor/limit=0 语义与 readdir 失败不增 dirsDone; A6 文档同步门禁与复验.
- 修订后验证 `[实测]`: `node test/searchidxasync.mjs` 84 通过 / 0 失败 (含第 2/6/7 节 D3/D1/D2 回归); `runall --tier=quick` 9/9 (5.0s); `fwlint` 684 文件零全角; `runall --iso --only=searchidxasync,q06routes,logqueue,q09modules,q10ui,docacheck,packagesmoke,p1lock,q08methods,q04privacy` 10/10 (1m15s; q06routes 948/0, logqueue 101/0, q09modules 38/0, q10ui 13/0, docacheck 36/0, packagesmoke 46/0, p1lock 52/0, q08methods 81/0, q04privacy 51/0); 完整门禁第三轮 k 全绿 (见上).
- 第二轮独立复验 (q10-p4-verifier, 2026-12-20 10:04-10:15, `verdict-p4.md` 已更新): 结论 **accepted with notes (接受, 带附注)**, 附注不阻塞 C4 提交; D1-D3 关闭, A1-A5 已落实. 复验人独立实测: `node test/searchidxasync.mjs` 84/0 (6.1s, 含 D1/D2/D3 回归与 parse abort, maxGap<500 断言); 独立重现 D1 (800000 行/29488897 字节无 sidecar 旧索引, up 后 3ms 内 deleteidx 200, 最终 indexed:0/scanning:false/indexLoaded:false, 盘上无 search.idx, 无重建日志与扫描启动), D2 (1500000 行/53.3MB 有效索引, 懒载入中 31ms 切 everything, 34ms 切回 index, 第二次搜索命中真实文件 old_1499998.txt, 最终 indexed:1500000/indexLoaded:true, 日志有 `已载入 ... (53.3 MB)` 无 skip 日志), D3 (读码确认 shouldAbort 后同步 renameSync 无 await 窗口, `saveSearchIdx` 的 statSync + writeIdxSidecar 与同步 rename 在同一微任务排空内, 外部请求/定时器无法插入改变世代, 原陈旧 sidecar 窗口关闭; 测试确认提交点 abort 时 rename 调用 0 次且旧索引保留); 核对 gate k 日志与 report 12.1 一致; 核对新基准数值与 report 第 12 节/CAPACITY 一致. 复验人另留 2 条附注: N1 `saveIndexFile` 固定 tmp 同目标并发保存未互斥 (独立探针两个 8000 条 Map 并发保存, `rb` rename ENOENT, 最终盘上为 `rb` 内容; 真实 server 需旧保存挂起时 reindex 且新扫描抢先保存才可能触发, 未在服务端复现; 已记入第 12 节未做/残留); N2 文档陈旧表述 (status 旧数值与待复验, report 正文 fsp.rename/67/0/683, ARCHITECTURE fsp.rename, current-summary 683 快照, 20m52s 为 iso-full 耗时非整轮) 已在收尾时同步. N3 范围残留 (慢盘/网络盘, 真实 512MB 注入, 长时多路播放, listSingle 同步 readdir, O(n) 搜索, load 峰值内存未采样, E5 未出具, C-32 open) 如实保留.

- 提交与 CI: C4 提交 `28ce201` (feat(Q-10): 搜索索引异步化与百万级/并发播放基准 (P4 E3-E4)) 已推送 origin/main; GitHub Actions lanshelf-gate run 50568765767 对该提交 completed/success (2026-12-20 10:10 +08:00). 本行由随后的 docs-only 提交补记.

### 12.2 P5 后所有权说明与 E5 整体验收 (2026-12-20 12:25 +08:00)

- P5 (Q-06 C3) 后第 12 节所述 `searchIdx/searchIdxLoaded/searchIdxEpoch/searchIdxLoadPromise/searchIdxLoadEpoch/searchScan/searchScanTimer/searchScanDirty/searchScanGen` 状态与 `startSearchScan/loadSearchIdx/saveSearchIdx/ensureSearchIdxLoaded/searchIndexed/idxNoteDir/reindexSearch/deleteSearchIdx/abortSearchScan` 等实现已迁入 `src/search-service.js` (createSearchService, 状态对象 S 经 `getSearchSvc().state` 暴露, server.js 保留同名薄包装与 `sSt()` 读取); Q-10 P4 的 D1/D2/D3 保护 (启动块 epoch 复核, 单飞按 loadEpoch 隔离, 保存同步 renameSync 提交) 在迁移后仍成立, 由 test/searchservice.mjs (71/0) 与 test/searchidxasync.mjs (84/0) 覆盖. 本节其余关于 server.js 内联实现的原始描述保留为 P4 当时记录.
- 采样口径: 第 12 节两份基准的 "启动后/载入后" 实为 statsBefore (首扫就绪后, 列表/搜索测量前) 与 statsAfter (列表与搜索测量后), 已改写为 "首扫就绪后(列表测量前)" 与 "列表与搜索测量后", 数值未变; bench-capacity.mjs 的字段名仍为 statsBefore/statsAfter/statsFinal.
- E5 整体独立验收 (q10-e5-verifier, 2026-12-20 12:10-12:17, `docs/work/T-20261218-13/verdict-e5.md`): accepted with notes. 实测 logqueue 101/0, searchidxasync 84/0, q10rss 7/0, q10ui 13/0, searchservice 71/0, statscheck 30/0; 核对 gate k/m/n 日志与两份基准 JSON/CAPACITY 数值一致; P4 D1-D3 在 P5 迁移后仍成立; 附注处理: RSS 列名改为真实采样点 (CAPACITY/report), src/search-index.js 头注释所有权改为 src/search-service.js, CAPACITY 第 6 节补记 loadIndexFile 峰值内存未采样与 saveIndexFile 固定 .tmp 并发未互斥, status 更新到 P5/E5, C-32 现状与证据更新 (保持 open: 剩余为环境受限项与低风险加固项). N1 已由 12.3 节修复关闭.
- P6 最终门禁 o [实测] (2026-12-20 12:22:29-12:43:48, 21m19s, exit 0, `docs/work/T-20261218-08/gate-full-2026-12-20o.log`): quick-static 9/9, doc 6/6, package-smoke ok (packagesmoke 46/0), iso-full ok 1252.9s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; 其中 logqueue 101/0, searchidxasync 84/0, searchservice 71/0, q10ui 13/0, q06routes 948/0 等 E5 相关套件复跑通过. Q-10 E1-E4 可执行项与 E5 验收结论 (verdict-e5.md accepted with notes) 不变, C-32 保持 open.
- C6 提交 `b588faa` (b588faa1e8fc64334a8cdb441ce3df2a86699ba8, chore(Q-09,Q-10): P6 收口 - 主题规则模块化, E5 整体验收与最终门禁 o 记录) 已推送 origin/main; GitHub Actions lanshelf-gate run 50582494057 对该提交 completed/success (2026-12-20 12:47:39 +08:00). 本行由随后的 docs-only 提交补记.

### 12.3 P6 续做 (2026-12-20 round 11): Q-10 E5 附注 N1 修复 - saveIndexFile 同 tmp 并发保存串行化

- 问题 [实测]: src/search-index.js 的 saveIndexFile 默认与显式 tmpFile 均为固定路径 (生产调用为 search.idx.tmp). 两个并发保存同时 unlink/open/写/rename 同一 tmp 时, 后完成者 rename 报 ENOENT, 且最终 search.idx 可能是两份 Map 的混合快照. 修复前独立探针 (两个 8000 条 Map, 显式 tmpFile=search.idx.tmp, yieldMs=1, chunkBytes=8192): A ok=true, B ok=false (ENOENT rename), 最终 loadIndexFile 读到 7982 条且 firstKey 属于 B, 即损坏的混合索引.
- 修复: src/search-index.js 新增模块内 saveQueues (按 path.resolve(tmpFile) 键控) 与 serializeSave(key, task): 同一临时路径的 saveIndexFile 调用按调用顺序串行执行 (前一次完成提交或中止并清理后, 下一次才开始), 每个调用仍独立返回 ok/aborted/error, 提交仍为同步 renameSync (D3 保护不变); 队列尾在 settle 后自清理, 不泄漏每文件状态. 不同 tmp 路径的保存互不阻塞.
- 测试 [实测]: test/searchidxasync.mjs 新增 2b 节 4 条断言 (两次并发保存均 ok, 无 tmp 残留, 最终索引为单个完整快照而非交错, 串行按调用顺序以后一次保存为最终文件), 套件由 84/0 升为 88/0; `node test/runall.mjs --tier=quick` 9/9; `runall --iso --only=searchservice,searchidxasync,q06routes,q10ui,doc` 10/10 (searchidxasync 88/0, searchservice 71/0); `node test/q10rss.mjs` 7/0. 仍未做慢盘/网络盘模拟, 真实 512MB 注入, 长时多路解码/转码, listSingle 同步 readdir, 搜索 O(n), loadIndexFile 峰值内存采样; C-32 保持 open.
- 最终门禁 p [实测] (2026-12-20 12:58:58-13:20:17 +08:00, 耗时 21m19s/1279s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20p.log`): quick-static 9/9 (4.7s), doc 6/6 (4.0s), package-smoke ok 17.5s (packagesmoke 46/0), iso-full ok 1253.1s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 695 文件零全角, searchidxasync 88/0, searchservice 71/0, q06routes 948/0, q10ui 13/0, logqueue 101/0. 此门禁在 N1 修复与文档更新后运行, 全部通过; C7 提交 `ebe7acd` (ebe7acdd0d84fb5ebdd4b80846322039e40c157a, fix(Q-10): saveIndexFile 同临时路径并发保存串行化 (P6 续做, E5 N1)) 已推送 origin/main; GitHub Actions lanshelf-gate run 50585464839 对该提交 completed/success (2026-12-20 13:22:08 +08:00). 本行由随后的 docs-only 提交补记.
- 独立复验 (q10-n1-verifier, 2026-12-20 14:02-14:06): `docs/work/T-20261218-13/verdict-n1.md` 结论 accepted with notes. 独立实测 searchidxasync 88/0, searchservice 71/0, q10rss 7/0; 独立并发探针 50/0: 同显式 tmp 路径 7000/9000 条 Map 并发 3 轮两者均 ok 且最终与后一次 Map 完全一致, 事件顺序显示前一次 rename 后后一次才 unlink/open; 反向调用顺序/默认 tmp 路径/inner/../search.idx.tmp 规范化同键均成立; abort/提交点 abort/open 抛错/rename 抛错/task reject 后排队保存仍 ok 且队列不卡死; 不同 tmp 路径并发不互相阻塞; 旧版 (C7^) 4 轮均稳定复现一个 ENOENT rename. 附注 V-N1..V-N7 不阻塞接受: 文档陈旧 (ARCHITECTURE search-index 条目/CAPACITY 措辞/status 历史标注) 已在收尾同步; V-N4 Windows 大小写别名不共享队列 (生产固定字面路径不受影响); V-N5 入队前参数 getter 抛错会同步抛出; V-N6 同目标不同 tmpFile 名不串行 (最终仍是单个完整快照, 顺序取决于完成先后); V-N7 同键排队无超时且排队等待时不检查 shouldAbort. 未重跑完整门禁或查询 CI (由 lead 复核).
- C9 提交 `6aa92e1` (6aa92e1db13e4b3bbc279061ce6a3720f1b640bd) 已推送 origin/main; GitHub Actions lanshelf-gate run 50589647898 对该提交 completed/success (2026-12-20 14:11:16 +08:00). 本行由随后的 docs-only 提交补记.

## 13. 2026-12-21 01:31 +08:00: E4 环境准备记录 (正式实测尚未执行)

- 目的: 原 E4 三项归为环境/资源受限, 2026-12-21 完成主机与 VM 环境准备并重新评估, 为 A1-A4 做入口. 本节只记录环境就绪与边界, 不构成 E4 [实测] 通过; 截至记录时 Q-10 E4 正式基准/默认阈值 512MB 注入/长时多路均尚未执行, CAPACITY 第 6 节未实施项保持原样, C-32 保持 open.
- 主机磁盘 [实测]: C: WDC WDS500G2B0C NVMe SSD 500GB 约 276GB 可用 (默认 TEMP/TMP 在此), D: KINGSTON SA400S37960G SATA SSD 960GB 约 873GB 可用 (放 VM 与大型临时数据), E: ST1000DM010-2EP102 SATA HDD 7200rpm 1TB 物理盘上的 75GB 分区约 45GB 可用. bench-capacity 需把 TEMP/TMP 重定向到 E: 临时目录才会测到 HDD; 1M 文件在 E: 需注意生成时间与 45GB 余量; 测试时避免与门禁/其他重 IO 并发.
- Samba + netem 网络盘环境 [实测]: VMware Workstation 17.6.3 build 24583834; VM `D:\VMs\LanShelf-Samba\LanShelf-Samba.vmx` (Debian 12.12 最小安装, hostname lanshelf-samba, 2 vCPU/2GB RAM/20GB growable VMDK, 桥接 e1000, 当前 192.168.0.108/24, ens33 UP); 服务 sshd/smbd active. Samba 共享 `\\192.168.0.108\share` -> `/srv/lanshelf-share` 映射为 Windows Z: (认证用户映射, 当前 Status OK, 共享盘约 17.4GB 可用, 测试文件已清理; 系统禁止 anonymous guest SMB 故使用认证映射). netem 已作用于 VM ens33: `tc qdisc show dev ens33` -> `qdisc netem 8001: root refcnt 2 limit 1000 delay 50ms 10ms rate 20Mbit`; Windows ping 192.168.0.108 从 <1ms 变为约 44-54ms; 4MB 文件写入 Z: 约 1.2s 且 SHA256 一致, 读取约 14ms; smoke 文件已清理. 该 netem 仅作用于 VM 出口方向 (主要限制 VM->Windows 响应/读方向), 写方向非对称; VM 重启后 netem 不保留需重设; Z: 在 Windows 重启后需重映射. VM 控制用 vmrun start/stop, 当前 headless 运行.
- 真实 512MB 内存注入评估 [实测/推断]: 主机 16GB RAM, D: SSD 约 873GB 空闲, 可生成更大合成树/索引; 默认阈值仍为 warn 384MB/action 512MB, 不覆盖 env. 既有 1M 基准采样 RSS 仅约 325.6/330.87/317.55MB, 未自然触达 512MB; 后续建议 2,000,000-3,000,000 文件/更大索引, 若自然数据不足可在独立测试分支加仅测试用进程内分配钩子 (不改变生产默认行为, 单独提交/门禁, 报告注明注入性质). 属于待执行测试/夹具工作, 不再是硬件环境限制.
- 长时多路解码/转码评估 [实测/推断]: 6 CPU/16GB RAM + ffmpeg/ffprobe 可用; D: 约 873GB 可生成 30-120 分钟测试样本. 小规模长时 (2-4 路 720p/1080p 低码率, 30-60 分钟) 具备条件; 8+ 路 1080p 软件转码或 4K 多路仍受 CPU/RAM 限制, 如实标注高规格未覆盖. 测试前可先停 Samba VM 释放 2 vCPU/2GB (除非测网络盘+转码组合).
- 说明: 凭据/密钥仅保存在本机测试环境, 未写入仓库或文档. 正式实测 (A1 E: HDD, A2 Z: SMB+netem, A3 默认阈值 512MB, A4 长时多路) 尚未执行; 后续证据 (JSON/日志/报告) 落盘后再更新 CAPACITY 第 3/6 节与 C-32 现状. 计划见 `docs/work/T-20261218-03/remaining-plan-2026-12-21.md`.

## E4 环境准备记录 (2026-12-21 01:31 +08:00)

- 已准备 E: ST1000DM010-2EP102 SATA HDD 75GB 分区 (约 45GB 可用), VMware Workstation 17.6.3 + Debian 12.12 VM `LanShelf-Samba` + Samba share 映射 Z: + netem ens33 `delay 50ms 10ms rate 20Mbit` (仅 VM 出口; ping 约 44-54ms; 4MB smoke SHA256 一致); 主机 16GB RAM / D: 约 873GB 可用于更大索引与长时转码样本.
- 边界: E4 正式实测尚未执行 (A1 HDD, A2 SMB+netem, A3 默认阈值 512MB, A4 长时多路); 1M 采样 RSS 仅约 325.6/330.87/317.55MB 未触达默认 512MB action; 长时多路仅小规模 2-4 路可行, 8+ 路 1080p/4K 高规格未覆盖. CAPACITY 第 6 节未实施项保持原样, C-32 保持 open, 不得写成通过. 详见 report 第 13 节与 `remaining-plan-2026-12-21.md`.
- docs-only 写回提交 `24d4457` (24d4457a8782d6f78dfb5e07c2b12cc7c0c776a3, 写回 2026-12-21 剩余工作计划与 E4 环境准备记录) 已推送 origin/main; GitHub Actions lanshelf-gate run 50657239052 对该提交 completed/success (2026-12-21 01:33 +08:00). 本行由随后的 docs-only 提交补记.
## 14. E4 实测 (2026-12-21 03:55 +08:00): 机械盘 / SMB+netem / 默认阈值 512MB / 长时多路

- 范围: Q-10 E4 四子项 A1-A4. 环境: Windows 10.0.26100, Node v26.15.0, 6 CPU, 16293 MB RAM; E: ST1000DM010-2EP102 SATA 7200rpm HDD 75GB 分区 (~45GB 可用); D: KINGSTON SA400S37960G SATA SSD (~860GB 可用); VM LanShelf-Samba (Debian 12.12, 2 vCPU/2GB/20GB, Samba 4.17.12, 192.168.0.108, Z: 映射, netem ens33 delay 50ms 10ms rate 20Mbit 仅 VM 出口方向).
- 工具改动: `tools/dev/bench-capacity.mjs` 增加 `--reqtimeout=<ms>` (默认 30000), `--reindex=0` (跳过 reindex/并发阶段, 输出 reindex:null/reindexScan.skipped/concurrentDuringScan.skipped), 观察扫描中止后 waitIndexReady 提前返回并标 `indexScan.aborted`; 新增 `tools/dev/bench-longplay.mjs` (隔离临时实例, 4 路长时 mpeg4 MKV 转 libx264, 采样/取消/重启/优雅关闭/ffmpeg 与 tmp 清理, 可选 Windows `--affinity` mask).
- A1 E: HDD 100k [实测] exit 0, 36.7s (`bench-capacity-100k-hdd.json/.log`): 默认阈值 384/512; 生成 21368ms; indexScan scanMs 1706, indexed 100000, dirs 65, indexBytes 4701303; listBig p50/p95 1.5/5.3ms, listSub 85.1/115.2ms, search 21.4/23.4ms; RSS statsBefore/After/Final 135.86/143.95/166.62MB; eventLoop p50/p95/p99/max 10.02/15.51/29.62/273.15ms; reindex scanMs 1835 indexed 100002; 并发 39 轮 156 请求 0 失败 p50/p95/max 2/24.2/129.2ms; 2 路播放 startMs 209.6/211.3, readyMs 423/423; 全部请求 OK.
- A2 SMB+netem 失败初跑 [实测]: `--files=3000 --dirs=16 --rounds=3 --play=0` 生成 489697ms; 日志 scanMs 4959ms; 大目录首轮 898ms, 子目录 22091/22347/23046ms, `/api/search` 实际 105996ms, 超过基准固定 30s fetch 超时, 进程 exit 1, 无 JSON. 保留 `bench-capacity-3k-smb-netem.log` 与临时实例 `bench-capacity-3k-smb-netem-server-out.log`; SMB 临时目录手工清理.
- A2 SMB+netem 调优重跑 [实测] exit 0, 729950ms (`bench-capacity-1k-smb-netem.json/.log`): `--files=1000 --dirs=8 --rounds=3 --play=0 --reindex=0 --reqtimeout=180000`; 生成 164767ms; scanMs 2865 indexed 1000 dirs 9 indexBytes 47183; listBig p50/p95 577.9/887.6ms; listSub 15517.1/15640.5ms; search 105183.6/105234.2ms; RSS statsBefore/After 65.68/55.73MB; eventLoop statsBefore p50/p95/p99/max 15.53/102.56/336.86/3120.56ms, statsAfter 15.55/3363.83/104622.72/105293.81ms; 0 失败. 根因: searchEntryFromIndex 对每条命中 resolvePath (realpathSync) + statSync, 在 50ms netem SMB 下 100 条约 105s 并阻塞事件循环; listSingle 子目录 stat 同步约 13.8s/125 文件. rmSync 临时目录收尾 EPERM (仅剩空 logs 目录), 已 SSH 清理. 该现象记入 CAPACITY §6, 不在本轮修改代码.
- A3 默认阈值 512MB [实测]: 2M 部分运行 (`bench-capacity-2m-rss-default.json/.log`, `bench-capacity-2m-partial-server-out.log`): `--files=2000000 --dirs=256 --rounds=1 --play=0 --reindex=0 --scantimeout=120000`, 默认阈值; 生成 269931ms; 120s 等待超时, indexed 1936843 且仍在扫描; RSS 430.47 (warn) / 438.07MB, rssTransitions 1, 无 action; 未计通过. 3M 正式 (`bench-capacity-3m-rss-default.json/.log`, server-out.log): `--files=3000000 --dirs=384 --rounds=1 --play=0 --reindex=0 --scantimeout=600000`, 默认阈值不传 env; 生成 429971ms; 02:23:57 warn 385.29, warn->ok 349.54, 02:24:17 warn 405.25, 02:25:05 action 512.66 -> 日志 "搜索索引:内存超过 action 阈值 (RSS 512.66 MB), 已中止本次索引扫描 -- 本次扫描结果丢弃(不写盘,不留内存);盘上没有可用的索引"; 整体 exit 0, 558040ms; indexScan aborted true waitMs 126668 indexed 0; RSS statsBefore/After 512.77/529.18MB, rssLevel action, rssTransitions 4, listCache 0; listBig 23.2ms, listSub 718.5ms, search 2.0ms (loaded true entries 0); eventLoop p50/p95/p99/max 10.01/15.57/22.27/311.43ms; 0 请求失败. 该 action 为真实 3M 文件负载触发 (非低阈值 env, 非注入钩子).
- A4 长时多路 [实测] exit 0, 1803449ms (`bench-longplay-4x60m-30min.json/.log`, server-out.log; 夹具 gen `bench-longplay-gen-4x60m.json/.log`): 4 路 60 分钟 720p15 mpeg4/ASP MKV, 每个 476377803 B; 6 核并行生成 4 文件 194899-210098ms (generationMs 210098); 转码 tier 2 libx264 veryfast crf23 software; Windows affinity mask=1 限制 1 逻辑核 (4 路 1080p30 空载试验约 10-11x each 会过早完成, 故限制 CPU 以覆盖 30 分钟窗口); hold 1800s, 采样 15s, 120 样本. 启动 4 路均 200 startMs 9.8/3.4/3.3/3.6; 稳定 progress 约 1.77x each; t=900 取消 stream1: 200, 43.5ms, stopped=true cancelled=true; t=905 ffmpegProcs 3 且 tmpFiles=0; t=960 重启 stream1: 200 converting=true, t=961 ffmpegProcs 4; 结束 t=1801: stream1 41.48%, stream2-4 88.67/88.72/88.78%, 4 路仍 converting, 仅 5 个 cancelled 状态样本带取消文案, 无其他 error; RSS min/max/avg 55.21/63.46/57.68MB, rssLevel ok; eventLoop p95 min/max/avg 16.09/43.71/16.49ms, maxMs 420.74; active jobs 3-4 (取消窗口 3), ffmpegProcs min/max/avg 3/4/3.96, queue 0; 外部 Get-Process 抽样 ffmpeg CPU 约 5 分钟时 61-63s/进程, 15 分钟时 239-242s/进程 (合计约 1 逻辑核); 优雅关闭 POST /api/shutdown 200 3.8ms, exitCode 0, waitMs 166, ffmpegProcsAfter 0, tmpFilesAfter 0, finalTmpFiles 0.
- 结论与范围: E4 四项均已产生实测证据 (A2 含失败初跑与调优重跑, A3 2M 部分 run 不计通过, 3M 触发 action; A4 为 1 逻辑核受限的 4x720p15 长时窗口). 未覆盖: 6 核全速吞吐上限, 8+ 路 1080p/4K, 真实浏览器播放端到端/网络客户端取流, 对称 netem 或 USB2.0 盘, A4 独立 CPU CSV 时间序列未落盘. 剩余低风险加固项 (高延迟 SMB 同步 searchEntryFromIndex/listSingle 热点, 搜索 O(n), load 峰值内存采样) 仍留 C-32 open; 不把 C-32 标 fixed.
- 门禁: `docs/work/T-20261218-08/gate-full-2026-12-21b.log` 2026-12-21 03:33:24-03:54:47, 1282916ms/21m23s, exit 0, node 26.15.0: quick-static 9/9 (4.7s), doc 6/6 (4.1s), package-smoke 48/0 (17.7s), iso-full 1256.4s selected=92 passed=91 failed=0 skipped=1 (唯一 skip p1check 按设计无 LS_PASS), gate done failed=0; fwlint 711 文件零全角 (含 Q-09 A3 改动/未提交 E4 产物). 提交与 CI 见后续补记.
- 提交与 CI: E4 提交 c346913 (c34691333813cfe3b1f1ba87ef8c70ee73fe89ef, feat(Q-10): E4 慢盘/网络盘/默认 512MB/长时多路实测与基准工具) 已推送 origin/main; GitHub Actions lanshelf-gate run 50672666844 对该提交 completed/success (2026-12-21 04:02 +08:00). 该提交同时包含 C-35 收口后门禁 a 日志 gate-full-2026-12-21a.log. 本行由随后的 docs-only 提交补记.

## 15. C-32 低风险加固 (2026-12-21 07:35 +08:00): /api/search 索引命中转换异步化与 SMB+netem 复测

- 背景 [实测]: E4 A2 1000 文件 SMB+netem 基准中, `/api/search` p50 105183.6ms 且 eventLoop statsAfter p99 104622.72ms / max 105293.81ms. 根因是 `searchEntryFromIndex` 对每条命中同步执行 `resolvePath` (fs.realpathSync) 与 fs.statSync, 100 条命中约 105s 并阻塞主线程.
- 代码改动 (server.js): 抽出 `resolveCandidate` 供同步/异步路径解析共用; 新增 `resolvePathUnfilteredAsync` 与 `resolvePathAsync` (权限判定与 logDenied 同步完成, realpath 异步); `searchEntryFromIndex` 改为 async, await `resolvePathAsync` 与 `fsp.stat`, 返回的 name/rel/dir/kind/ext/size/mtime/absPath 字段与同步版一致. 异步 realpath 使用 `promisify(fs.realpath)` 的回调非 native 版: 在 Windows 映射网络盘上它与 fs.realpathSync 一样返回盘符形式路径, 而 fsp.realpath / realpathSync.native 返回 UNC 形式, 会与 r.path 比对失败导致合法命中被误删.
- 代码改动 (src/routes/search.js): 新增 `SEARCH_ENTRY_CONCURRENCY = 16` 与 `mapHitsOrdered`, 对索引命中做有界并发转换并按原 hits 下标保序收集; entries 顺序, dropped 计数与失效条目删除语义不变. 转换前捕获 `idxSnapshot = c.getSearchLive().searchIdx`; 转换 await 后仅当当前 searchIdx 仍为同一张表时才 delete 失效条目, 避免索引被重建/替换时误删新索引中的有效条目.
- 测试 [实测]: test/q06routes.mjs 的 searchEntryFromIndex 注入桩改为 async, 新增 5 条断言 (并发峰值 2..16, entries 顺序, dropped=1 且失效条目仍删除, 同步返回条目的旧桩经 await 兼容, 转换期间索引被替换时不误删新索引), 套件 948/0 -> 953/0; `node test/searchidxasync.mjs` 88/0; `node test/q02pathguard.mjs` 29/0; `node test/commentlint.mjs` 违规 0; `node test/fwlint.mjs` 712 文件零全角.
- 独立复验 (c32-verifier): 第一轮 [FAIL] 发现初版 fsp.realpath 在映射盘返回 UNC, 合法命中全部 dropped 且初版基准 statsAfter entries 709 (statsBefore 1009); 修复 realpath 形式与 idxSnapshot 竞态后第二轮 [PASS]. 复验者在本机 Z: 实测 promisify(fs.realpath) 返回盘符形式与 fs.realpathSync 一致, 重跑 q06routes 953/0; 详见 `docs/work/T-20261218-13/verdict-c32-search.md`.
- A2 SMB+netem 1k 复测 [实测] exit 0 (`bench-capacity-1k-smb-netem-async.json/.log`): 参数与旧 1k 调优重跑相同 (`--files=1000 --dirs=8 --rounds=3 --play=0 --reindex=0 --reqtimeout=180000`, TEMP/TMP 重定向到 Z: 临时目录). 生成 163426ms; indexScan ok, scanMs 2693, waitMs 4147, indexed 1000, dirs 9, indexBytes 47183; statsBefore/After/Final.search.entries 均为 1009 (无条目被误删); search p50/p95/min/max 31783.7/32122.7/31438.7/32122.7ms (旧同步 p50/p95 105183.6/105234.2ms, p50 约 3.3x 改善); listBig p50/p95 516.5/861.8ms; listSub p50/p95 15249.4/15574.4ms (旧 15517.1/15640.5ms, 本轮未改 listSingle); RSS statsBefore/After 65.73/57.81MB; eventLoop statsBefore p50/p95/p99/max 15.54/103.02/316.93/3063.94ms, statsAfter 15.54/19.92/115.08/3672.11ms; 0 请求失败. 收尾 rmSync 报 ENOTEMPTY (临时目录残留由 PowerShell 手工删除); 初版误删数据的 JSON 已被本次修正后结果覆盖.
- 范围与结论: 本轮只关闭 searchEntryFromIndex 的同步 realpath/stat 热点; search 仍需约 31.8s (非 native realpath 对每个路径分量逐个 lstat 走 SMB), listSingle 子目录列举仍约 15.2-15.6s, 搜索 O(n) 全表, loadIndexFile 峰值未单独采样, 高规格 6 核全速/8+ 路/对称 netem/USB2.0 未覆盖. C-32 保持 open.
- 完整门禁 f [实测] (`docs/work/T-20261218-08/gate-full-2026-12-21f.log`, 2026-12-21 07:12:12 开始, 耗时 1281542ms/21m21s, exit 0, node 26.15.0): quick-static 9/9 (4.6s), doc 6/6 (3.9s), package-smoke ok 17.4s (packagesmoke 48/0), iso-full ok 1255.5s selected=92 passed=91 failed=0 skipped=1 (唯一 skip p1check 按设计无 LS_PASS), gate done failed=0; commentlint 违规 0, fwlint 712 文件零全角; q06routes 953/0, q02pathguard 29/0, searchidxasync 88/0. 首次 f 运行仅 commentlint 失败 1 处 (server.js 注释含盘符路径示例), 改写为盘符形式路径后重跑全绿; 失败日志已被最终成功日志覆盖.
- 提交与 CI: C-32 搜索异步化提交 f492990 (f4929904bcfed30233485e59fad554534692eaf9, fix(Q-10): C-32 搜索索引命中转换异步化与 SMB 复测) 已推送 origin/main; GitHub Actions lanshelf-gate run 50695493133 对该提交 completed/success (2026-12-21 07:36 +08:00). 本行由随后的 docs-only 提交补记.

## 16. P1 profiling: listSingle 同步媒体解析 (2026-12-21 10:40 +08:00)

- 依据用户交付的 `C:\Users\CyLin\Desktop\12.18\LanShelf-后续优化任务清单-2026-12-21.md` P1 第一步: 先 profiling, 不改生产代码.
- 方法: `bench-capacity.mjs` + 临时 preload (包装 fs 同步调用计数/耗时, 每秒快照), SMB+netem (`delay 50ms 10ms rate 20Mbit`, Z: 映射, TEMP/TMP 重定向到 Z:). 1k 基准 listSub p50/p95 15469.2/15479.4ms, search p50/p95 32311/36162.5ms, eventLoop statsAfter p99 114.43ms; 125 文件聚焦基准 listSub 14602.8ms, search 28947.1ms.
- server profile (125 文件运行, pid 19020): openSync 127 次 6834.1ms, readSync 127 次 6723.0ms, closeSync 127 次 4.3ms; open+read+close 合计约 13.56s, 占 listSub 14.60s 约 92.9%. statSync 57 次 5310.6ms 含启动/配置/索引阶段, 不全部归因于 listSub.
- 结论: makeEntry -> rawPlayable -> mp4CodecsOk -> mp4Tracks -> mp4TopBox -> readChunkSync 对每个视频条目同步 open/read/close; benchmark 的 1 字节占位 MP4 每轮冷缓存 (trackCache 上限 500, 不同子目录), 125 个文件累计约 13.6s 且占用主线程. 该同步路径对真实 MP4 同样存在; 只加 `size < 8` fast path 只会让占位文件基准变快, 不能宣称 SMB 慢盘问题已解决.
- 候选评审: A tiny/invalid fast path 可作为附带微优化; B async MP4 读取路径 (仅 listSingle 的 native 判定, 保留 sync 版本给 playReason/playStatus/mkv-parse) 推荐作为 P1 主方案; C 延迟 native 判定会改变前端 `e.native === false` 语义, 不推荐直接做; D worker 线程作为备选; E 预热不解决首次访问.
- 证据: `docs/work/T-20261218-13/p1-listsingle-profiling-2026-12-21.md`, `bench-capacity-1k-smb-netem-listprof.json/.log`, `bench-capacity-125-smb-netem-listprof.json/.log`, `prof-125-smb-netem-server.json`. 本轮未改生产代码, 无完整门禁; 仅文档检查与提交/CI.
- 下一步: 按 B 方案先实现 listSingle 的 async native 判定 (最小范围) + A 的 low-risk fast path, 补 parity/并发测试与 SMB 复测; 若 profiling 后发现 B 改动面过大, 再评估 D.

## 17. P1 实现: listSingle/listRecursive 异步 MP4 native 判定 (2026-12-21 11:20 +08:00)

- 改动 (server.js): 新增 `readChunkFromHandle`, `mp4TopBoxAsync`, `boxAtAsync`, `seekBoxAsync`, `readTkhdDimensionsAsync`, `mp4AvcProfileAsync`, `mp4AacChannelsAsync`, `mp4AudioChannelsAsync`, `mp4TracksAsync`, `mp4CodecsOkAsync`, `rawPlayableAsync`; 逻辑与同步版逐句对应, 共享 `trackCache` (key `abs|size|round(mtime)`, 上限 500) 与 `MP4_NATIVE_CODECS`/`MP4_NATIVE_AUDIO` 白名单; `mp4TracksAsync` 每个文件只打开一次句柄, 在 finally 关闭, open/read 异常按同步语义返回默认对象并缓存. `makeEntry` 的 `entry.native` 改为 `await rawPlayableAsync(abs, st, 0)`; listSingle/listRecursive 经 mapLimit 调用, entry.native 仍为 boolean. 同步 `rawPlayable`/`mp4Tracks` 保留给 playReason/playStatus/mkv-parse 等调用点. 未加 `size < 8` fast path, 以保留占位文件基准对异步路径的覆盖.
- 测试: 新增 `test/mp4async.mjs` (ffmpeg 生成 native.mp4, fast.mp4, native.mov, ac3.mp4, mpeg4.mp4 与 1 字节 tiny.mp4; 断言 /api/list entry.native 期望值, /api/play/plan native parity, /api/probe 的 64x64/编码元数据), 19/0; runall 登记 `mp4async` (默认档 69 支, full 93 支); test/README 同步计数与表格/端口. 定向回归: q06routes 953/0, playcancel 19/0, transcodecheck 131/0, channels 10/0, thumbservice 47/0, q09modules 48/0; fwlint 725 文件零全角, commentlint 0.
- SMB+netem 复测 [实测]: 125 文件聚焦基准 listSub 14602.8ms -> 4328.3ms (约 3.37x 改善), search 28947.1ms -> 22873.1ms; eventLoop statsAfter p99 121.44ms -> 120.46ms, max 3529.51 -> 3101.69ms, RSS 56.9MB. 1000 文件完整基准 (bench-capacity-1k-smb-netem-asyncmp4.json/.log) listSub p50/p95 5515.2/10115.2ms (基线 15469.2/15479.4ms; p50 约 2.8x 改善, p95 约 1.53x 改善), listBig 560.3/862.2ms, search p50/p95 32272.1/33333.6ms (未变, 属 P2), eventLoop statsAfter p50/p95/p99/max 15.54/19.45/24.44/3124.76ms (基线 114.43ms p99), RSS 58.52MB, 0 请求失败. 结论: 异步路径显著降低 listSub 延迟并降低事件循环 p99, 但 1k 基准 p95 仍有 10.1s, 仍有进一步优化空间; 高并发冷列目录的 64MB 瞬时内存与共享线程池影响见复验附注.
- 独立复验 (p1-mp4-verifier): [PASS] 无阻塞问题; 10 个 async 函数与同步版逐句等价, fh 必 close, 异常落默认并缓存, makeEntry 仅两处 await 调用; 复验实测 mp4async 19/0 (端口 8952). 附注: parity 用例经共享 trackCache 回读, 非独立 sync/async 对拍; 未直接覆盖多音轨/字幕轨/avcC profile/esds channels/64 位 box/缓存淘汰/open 失败/并发上限; 32 并发各至多 2MB 头缓冲瞬时约 64MB, 共享默认 4 线程池可能拖慢其他 fsp 请求但不阻塞事件循环. 详见 `docs/work/T-20261218-13/verdict-p1-mp4.md`.
- 完整门禁 k [实测] (`docs/work/T-20261218-08/gate-full-2026-12-21k.log`, 2026-12-21 10:50:17 开始, 1284096ms/21m24s, exit 0, node 26.15.0): quick-static 9/9 (4.7s), doc 6/6 (4.0s), package-smoke 48/0 (17.6s), iso-full ok 1257.7s selected=93 passed=92 failed=0 skipped=1 (唯一 skip p1check 按设计), gate done failed=0; commentlint 0, fwlint 725 文件零全角; mp4async 19/0, q06routes 953/0, playcancel 19/0.
- 状态: P1 主方案已落地并复测; 方案 A (size<8 fast path) 未做, 作为可选微优化保留; 复验附注列为非阻塞残余. 提交与 CI 见后续补记.
- 提交与 CI: P1 异步 MP4 实现提交 127b99b (127b99b5aa074a8c60172e73e0bd172411a35d91, perf(Q-10): P1 listSingle/listRecursive 异步 MP4 native 判定) 已推送 origin/main; GitHub Actions lanshelf-gate run 50719535312 对该提交 completed/success (2026-12-21 11:25 +08:00). 更早 profiling docs 提交 a6bfa69 的 CI run 50715356612 success. 本行由随后的 docs-only 提交补记.
