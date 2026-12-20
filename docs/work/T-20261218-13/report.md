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