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