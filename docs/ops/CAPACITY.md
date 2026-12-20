# LanShelf 容量与可观测性运维说明 (Q-10 / T-20261218-13)

适用范围: 本机或小型局域网部署的 LanShelf 服务. 本文只记录当前代码事实与已实测基准, 未实施的优化单独列在文末.

## 1. 关键阈值与来源

| 项 | 默认 | 来源 / 覆盖方式 | 触顶表现 |
| --- | --- | --- | --- |
| 列表缓存总字节预算 | 32 MiB | `LIST_CACHE_MAX_BYTES`, 0 = 不限 | 新条目超预算不缓存, 按 FIFO 淘汰旧条目到预算内; `/api/stats.cacheBytes.listCache` 可见跳过计数 |
| 列表缓存单条目上限 | 256 KiB | `LIST_CACHE_ENTRY_MAX_BYTES`, 0 = 不限 | 大目录响应仍正常返回, 但不进缓存; `listCacheSkipped` 递增 |
| 列表缓存条数 | 代码内置上限 | 见 `listCache` 相关常量 | 超出按 FIFO 淘汰最旧条目 |
| 目录扫描条目上限 | 见 `/api/list` 响应 `hitLimit` / `limitUsed` | 设置页 [文件上限] 或重建索引 | 前端显示提醒条 "结果可能不完整", 并提示调高上限或重建索引 |
| 搜索索引文件 | `search.idx` (v2 文本) + `search.idx.meta` | `LANSHELF_CACHE` 下缓存目录 | `indexStat` 返回 `indexBytes/indexSavedAt/indexAgeMs`; 重建/删除可见 |
| 搜索索引异步让出阈值 | 12 ms | `LANSHELF_IDX_YIELD_MS` (基准微调用) | 扫描/载入/保存/遍历到点 setImmediate 让出, 不让长任务占住主线程 |
| 搜索索引 RSS 软阈值 | warn 384 MB / action 512 MB | `LANSHELF_RSS_WARN_MB` / `LANSHELF_RSS_ACTION_MB` | 进 action 清空 listCache 并跳过其后非关键写入; 下次索引扫描 step 中止 (rssActionAborts++) |
| 日志有界队列 | 4000 行 / 4 MiB / 批 200 行 | `LANSHELF_LOG_QUEUE_LINES` / `LANSHELF_LOG_QUEUE_BYTES` / `LANSHELF_LOG_BATCH_LINES` | 满队列丢弃新行计 `dropped/droppedBytes`; 写失败计 `writeErrors/writeFailedLines`; 见 `/api/stats.logs.{out,diag,err}` |
| 日志运行期轮转 | out 5 MB / err 5 MB / diag 20 MB | `LANSHELF_OUT_LOG_MAX` / `LANSHELF_ERR_LOG_MAX` / `LANSHELF_DIAG_MAX` | out/err 先写 `.1` 副本再原地截断; diag 关闭改名 `.1`; 见 `logs.*.sink.rotations/rotateErrors` |
| 异常退出阈值 | 默认单次未捕获异常受控退出 (exit 3) | `EXC_LIMIT` 环境变量 | diag/out 留 `fatal kind=... reason=... exitCode=3` |

以上阈值均在设置页或 `/api/stats` 字段中可观察; 没有隐藏写盘.

## 2. 可观测性入口

- `GET /api/stats` (需授权或本机同源/托盘令牌): 返回真实 `memory` (rss/heapUsed/heapTotal/external/arrayBuffers MB, rssLevel/rssWarnMB/rssActionMB/rssTransitions), `eventLoop` (perf_hooks `monitorEventLoopDelay` 的 p50/p95/p99/max/mean ms), `cacheBytes` (listCache 字节/总预算/单条上限/跳过/命中/未命中), `search` (loaded/entries/hitLimit/scanLimit), `limits`, 以及 `logs.{out,diag,err}` (队列 depth/bytes/limits/enqueued/flushed/dropped/droppedBytes/writeErrors/writeFailedLines/batches/peak, sink 的 rotations/rotateErrors/bytesWritten/maxBytes). `logs` 不暴露任何服务器路径.
- `GET /api/searchcfg`: `status` 给出 `indexed/dirs/ready/scanning/hitLimit/limitUsed/scanError/indexLoaded/dirsDone/pendingDirs/indexScanMs/indexBytes/indexSavedAt/indexAgeMs/engine/indexMaintained/indexCoversRoots/lastQuery/everything`. 扫描进行中 `indexed` 会随异步分片推进.
- 设置页搜索分区展示真实 `/api/stats` 指标 (内存/主线程延迟 P95/列表缓存/搜索索引) 与触顶提醒; 运行日志分区通过 `/api/log` 增量拉取 out/err, diag 仅供本机排障 grep.
- 运行日志与诊断日志位置由 `LANSHELF_LOG_DIR` 决定, 默认在项目 `logs/` 下; 隔离测试实例使用临时目录.

## 3. 已实测基准 (2026-12-20, 异步索引后, 修正计量后重跑)

环境: Windows 10.0.26100, Node v26.15.0, 6 CPU, 16293 MB RAM, 本机 SSD; 临时隔离实例 (随机空闲回环端口, 临时 data/cache/logs), 合成占位文件 (仅测元数据列举与索引, 不解码媒体).

命令:

```
node tools/dev/bench-capacity.mjs --files=100000 --dirs=64  --rounds=5 --json=docs/work/T-20261218-13/bench-capacity-100k-async.json
node tools/dev/bench-capacity.mjs --files=1000000 --dirs=128 --rounds=3 --rsswarn=2048 --rssaction=4096 --json=docs/work/T-20261218-13/bench-capacity-1m.json
```

| 规模 | 索引扫描 (scanMs / 文件 / 目录 / 字节) | 大目录 p50 / p95 (ms) | 子目录 p50 / p95 (ms) | 搜索 p50 / p95 (ms) | RSS (首扫就绪后 / 列表与搜索测量后 / 结束) | 事件循环 p50 / p95 / p99 / max (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| 100000 文件 / 64 目录 | 2288 / 100000 / 65 / 4701303 | 1.7 / 7.4 | 108.1 / 120.9 | 37.1 / 39.4 | 134.38 / 141.95 / 162.66 MB | 10.02 / 14.76 / 37.88 / 268.96 |
| 1000000 文件 / 128 目录 | 26564 / 1000000 / 129 / 47221311 | 1.7 / 10.1 | 734 / 734.5 | 37.7 / 40.1 | 325.6 / 330.87 / 317.55 MB | 10.02 / 13.34 / 20.22 / 341.31 |

说明:
- "大目录"指 `browse/big` (含 64 或 128 个子目录); "子目录"指每个含 1563 (100k 场景) 或 7813 (1M 场景) 个文件的 `big/dNN` 目录. 1M 场景的 734ms 子目录列表耗时来自 `listSingle` 的同步 `readdir`, 与搜索索引异步无关, 是已知热点.
- RSS 列口径: "首扫就绪后" = 启动并等待首次索引扫描完成后,列表/搜索测量前采样的 statsBefore; "列表与搜索测量后" = 大目录/子目录列表与搜索测量完成后的 statsAfter (不是惰性载入阶段的采样); "结束" = reindex 并发与播放测量结束后的 statsFinal. 两份 JSON 中 statsBefore/statsAfter/statsFinal.memory.rssMB 与表中数值一一对应.
- 100k 场景旧同步索引基准 (`bench-capacity-100k.json`, 2026-12-19): 大目录 p50 137.3 / p95 340.9ms, 子目录 p50 126.9 / max 3385.5ms, 搜索 p50 36.8ms, 索引后 RSS 139.28MB, 事件循环 p95 72.81 / p99 120.72 / max 275.25ms. 新旧合成树规模相同; 旧基准未等索引扫描完成就开始测大目录, 新基准先等就绪再测并额外给出 reindex 并发数据, 仅作参考, 但旧基准的子目录 p95 3385.5ms 与新事件循环 p95 72.81 -> 14.76ms 的差异与"同步扫描/载入阻塞主线程"一致.
- 1M 场景为避开采样 RSS 接近默认 384MB warn 阈值时触发软阈值降级, 使用 `--rsswarn=2048 --rssaction=4096`; 采样 RSS (首扫就绪后 325.6MB / 列表与搜索测量后 330.87MB / 结束 317.55MB) 低于默认 384/512MB, 默认阈值下是否会因峰值触发 action 中止未经峰值实测证实; 默认阈值 action 路径由 `test/q10rss.mjs` (LANSHELF_RSS_WARN_MB=1/ACTION=2, 真实临时实例) 覆盖, 真实 512MB 注入未做.
- 索引文件字节: 100k 场景 4701303 字节 (约 4.5 MiB); 1M 场景 47221311 字节 (约 45 MiB). 索引条目数 (files+dirs): 100k -> 100065; 1M -> 1000129 (载入后 stats.search.entries).

### 3.1 reindex 期间并发请求与播放 (100k 与 1M 场景)

`bench-capacity.mjs` 在索引就绪后会: 生成 2 个 0.3 秒 testsrc 的 mkv 夹具; `POST /api/searchcfg {action:'reindex'}`; 在扫描进行中循环 (每轮先查 `/api/searchcfg` 的 `scanning===true`, 每轮并发 4 个请求按轮次轮换 `/api/list` (big), `/api/search?q=video&scope=dir...`, `/api/stats`, `/api/search?q=video&limit=500`), 直到 `scanning` 变为 false (覆盖整段扫描); 同时 `POST /api/play/start?rel=<fixture>&retry=1` 起 2 路真实 ffmpeg 转封装, 并在发起后立即并行轮询 `/api/play/status` 到 ready.

计量口径: `startMs` 是 `POST /api/play/start` 本身耗时; `readyMs` 是从发起 POST 到第一次轮询看到 `ready` 的墙钟耗时 (与并发请求循环同时进行, 不是循环结束后的等待).

| 规模 | 扫描中轮数 / 请求数 / 失败 | 并发请求 p50 / p95 / max (ms) | 播放 (startStatus / startMs / readyMs) | reindex 扫描 scanMs / indexed |
| --- | --- | --- | --- | --- |
| 100000 | 65 轮 / 260 请求 / 0 失败 | 2 / 6.2 / 220.1 | 2 路均 200 / 56.9, 143.9 / 266, 353 | 2393 / 100002 |
| 1000000 | 728 轮 / 2912 请求 / 0 失败 | 1.8 / 3.1 / 233 | 2 路均 200 / 95.8, 93.3 / 414, 310 | 26438 / 1000002 |

以上均为 [实测] (本机 2026-12-20). 局限: 本机 SSD, 合成占位文件; 未覆盖机械盘/网络盘慢盘模拟; 并发播放仅 2 路 0.3 秒短转封装, 不是长时多路解码/转码; 真实 512MB 内存注入未做.

## 4. 慢盘 / 日志写失败 / 高负载时的行为

- 搜索索引: 扫描/载入/保存/遍历均为异步分片 (fsp.readdir / fsp.stat 小批并发 / fsp.readFile+分片解析 / 流式写 .tmp+同步 rename 提交 / 分片遍历), 每片 12ms (可调) 或扫描 60ms 后 setImmediate 让出; 在途索引载入/保存在 reindex/deleteidx/切引擎 时由 `searchIdxEpoch` 失效 (载入单飞按世代隔离, 启动旧索引载入结束后核对世代, 保存提交为同步 rename 且提交前检查 abort), 不会覆盖新状态或撤销删除. 扫描仍受 RSS action 软阈值约束 (rssActionAborts++ 后丢弃本次结果, 不写盘).
- 日志: out/diag/err 经有界异步队列写入 (drop-new 计数, 写失败不重排, 单在途异步写); 托盘/文件重定向与 TTY 走异步队列, stdout/stderr 管道沿用同步写 (调用方常在响应后立刻读捕获文本); 退出经 exitAfterLogFlush 等在途写后同步排空, process.on('exit') 兜底; 日志写失败不影响认证/浏览/取消路径.
- 日志写失败: 审计写入有有界重试队列 (100 条) 与健康计数, `/api/stats` 与设置页审计健康条可见 `auditHealth.writeFails/lastError/pending`; 超过重试后记录失败审计 `ok=false, reason=audit-failed`, 普通已认证写请求返回 500 `audit-...`; 运维据此知道排障记录不完整.
- 未捕获异常: 默认单次即写 `fatal` 诊断并受控退出 (exit 3), 由托盘退出监督按退避策略处理; 自动重启有快速退出 3 次上限告警.
- 优雅关闭: 排空上限 `DRAIN_MAX_MS` 默认 3000ms, SSE 收到最后一帧 `{reason:'shutdown'}`; 所有已登记子进程 (ffmpeg/ffprobe/字幕抽帧/缩略图 PowerShell) 统一 abort, 本次进程的临时半成品被精确清理.

## 5. 基准与回归复现

```
node test/searchidxasync.mjs
node test/logqueue.mjs
node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5
node tools/dev/bench-capacity.mjs --files=1000000 --dirs=128 --rounds=3 --rsswarn=2048 --rssaction=4096
node tools/dev/bench-capacity.mjs --files=3000 --dirs=16 --rounds=4 --play=0 --json=bench.json
node tools/dev/bench-capacity.mjs --concurrent=4 --scantimeout=600000 --play=1
```

工具只在临时目录生成占位文件, 不读取真实媒体, 不写入真实配置/日志, 不需要账号口令 (本机同源来源判定), 结束后删除临时目录 (加 `--keep` 保留). 结果 JSON 样例: `docs/work/T-20261218-13/bench-capacity-100k.json` (旧同步基准), `bench-capacity-100k-async.json`, `bench-capacity-1m.json`. `--rsswarn/--rssaction` 仅在显式传入时设置 LANSHELF_RSS_WARN_MB/LANSHELF_RSS_ACTION_MB; `--concurrent` 控制每轮并发请求数 (默认 4); `--play=0` 关闭 ffmpeg 播放夹具与播放阶段.

## 6. 未实施项与已知限制 (如实记录, 不在此文档的承诺范围内)

- 慢盘/网络盘模拟未做 (本机只有 SSD); 真实 512 MB 内存注入未做 (仅低阈值 env `test/q10rss.mjs` 覆盖 action 路径); 长时多路并发解码/转码未做 (仅 2 路 0.3 秒短 remux).
- `listSingle` 对单目录的大规模列举仍是同步 readdir (7813 个文件约 734ms, 100k 场景子目录 108ms), 本次 E3 只异步化搜索索引; 列表路径的进一步异步化/服务提取归 Q-06 后续.
- 搜索遍历仍为 O(n) 全表 (1M 条约 38ms/次); 异步分片只保证不长时间阻塞事件循环, 不降低总耗时.
- 日志 err 通道只捕获经 `process.stderr.write` 的输出; 原生崩溃栈直写不经队列 (进程随即退出, 由托盘启动前轮转兜底); `drainThen` 300ms 超时后极端慢盘下在途日志批次可能部分写入或丢失 (排队行已同步写出).
- `loadIndexFile` 整读文件后解析, 峰值内存未采样 (1M 场景仅采样到上述三个 RSS 点). `saveIndexFile` 同临时路径并发保存曾未互斥 (verdict-p4 附注 N1), 已于 P6 续做修复 (2026-12-20 round 11): 解析到同一 tmp 路径的保存按调用顺序串行 (模块内 saveQueues, 队列尾自清理), 每次仍独立提交或中止; 修复前独立探针两个 8000 条 Map 并发保存时一个 rename ENOENT 且最终索引为混合快照, 修复后 test/searchidxasync.mjs 2b 断言两次均 ok, 无 tmp 残留, 最终为完整后一次快照. 原竞态仍未在真实 server 复现. 独立复验 `docs/work/T-20261218-13/verdict-n1.md` accepted with notes; 边界附注见该 verdict (Windows 大小写别名不共享队列等).
- Q-10 E5 整体独立验收已出具 (`docs/work/T-20261218-13/verdict-e5.md`, accepted with notes); 搜索索引状态与生命周期已随 P5 迁入 `src/search-service.js` (server.js 仅薄包装与 sSt() 读取); C-32 保持 open, 剩余为环境受限项与低风险加固项.