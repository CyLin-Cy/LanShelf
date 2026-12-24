# LanShelf 容量与可观测性运维说明 (Q-10 / T-20261218-13)

适用范围: 本机或小型局域网部署的 LanShelf 服务. 本文只记录当前代码事实与已实测基准, 未实施的优化单独列在文末.

## 1. 关键阈值与来源

| 项 | 默认 | 来源 / 覆盖方式 | 触顶表现 |
| --- | --- | --- | --- |
| 列表缓存总字节预算 | 32 MiB | `LIST_CACHE_MAX_BYTES`, 0 = 不限 | 新条目超预算不缓存, 按 FIFO 淘汰旧条目到预算内; `/api/stats.cacheBytes.listCache` 可见跳过计数 |
| 列表缓存单条目上限 | 256 KiB | `LIST_CACHE_ENTRY_MAX_BYTES`, 0 = 不限 | 大目录响应仍正常返回, 但不进缓存; `listCacheSkipped` 递增 |
| 列表缓存条数 | 代码内置上限 | 见 `listCache` 相关常量 | 超出按 FIFO 淘汰最旧条目 |
| 目录扫描条目上限 | 默认 0 (不限); 见 `/api/list` 响应 `hitLimit` / `limitUsed` | 设置页 [文件上限] 或重建索引 | 前端显示提醒条 "结果可能不完整", 并提示调高上限或重建索引; 内存由 RSS 384/512 MB 软阈值兜底 |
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
- 设置页运行状态分区展示真实 `/api/stats` 快照 (版本/运行时长/端口/内存/主线程延迟 P95/列表缓存与预算/缓存盘可用/播放队列/同步连接), 在 `搜索与索引` 与 `运行日志` 之间, 标题行 `上次更新` + `[刷新]`, 四折叠面板与列表缓存 `?` 说明; 搜索与索引分区只保留搜索配置, 索引状态与触顶提醒; 运行日志分区通过 `/api/log` 增量拉取 out/err, diag 仅供本机排障 grep.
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

### 3.2 E4 实测 (2026-12-21, `[实测]`): 机械盘 / SMB+netem / 默认 RSS 阈值 / 长时多路

环境: Windows 10.0.26100, Node v26.15.0, 6 CPU, 16293 MB RAM. A1 使用 E: ST1000DM010-2EP102 SATA 7200rpm HDD 的 75GB 分区 (约 45GB 可用, TEMP/TMP 重定向到该盘临时目录); A2 使用 VMware Workstation 17.6.3 + Debian 12.12 VM (2 vCPU/2GB/20GB) 的 Samba 4.17.12 共享, Windows 映射 Z:, VM ens33 netem 为 `delay 50ms 10ms rate 20Mbit` (只作用于 VM 出口, 主要限制 VM->Windows 响应/读方向; ping 约 44-54ms); A3/A4 使用 D: KINGSTON SA400S37960G SATA SSD.

工具扩展: `tools/dev/bench-capacity.mjs` 新增 `--reqtimeout=<ms>` (默认 30000, 慢盘/网络盘可提高), `--reindex=0` (跳过 reindex/并发请求阶段, 输出 `reindex:null` 与 `reindexScan.skipped`/`concurrentDuringScan.skipped`), 并在观察到扫描中止后提前结束等待 (`indexScan.aborted`); 新增 `tools/dev/bench-longplay.mjs` (临时隔离实例, 长时多路播放/转码采样, 取消/重启, 隔离 local token 优雅关闭与 `.tmp`/ffmpeg 进程清理检查).

| 场景 | 参数与规模 | 生成 / 扫描 | 请求延迟 p50 / p95 (ms) | RSS / 事件循环 (ms) | 结果 |
| --- | --- | --- | --- | --- | --- |
| A1 E: HDD 100k | 100000 文件 / 64 目录 / rounds=5, 默认阈值, play/reindex 默认 | 生成 21368ms; scanMs 1706 (indexed 100000, dirs 65, index 4701303 B) | 大目录 1.5 / 5.3; 子目录 85.1 / 115.2; 搜索 21.4 / 23.4 | RSS 135.86 / 143.95 / 166.62 MB; eventLoop p50 10.02 / p95 15.51 / p99 29.62 / max 273.15 | exit 0, 36.7s, 请求 0 失败; reindex scanMs 1835, indexed 100002; 并发 39 轮 156 请求 0 失败 (p50 2 / p95 24.2 / max 129.2); 2 路短 remux readyMs 423/423, startMs 209.6/211.3; JSON `bench-capacity-100k-hdd.json` |
| A2-3000 失败初跑 | 3000 文件 / 16 目录 / rounds=3 / play=0, 默认 30s 请求超时 | 生成 489697ms; 日志 scanMs 4959 | 大目录首轮 898; 子目录 22091/22347/23046 (日志); 搜索 105996 | statsBefore eventLoop p95 102.56 max 3120.56; statsAfter p95 3363.83 / p99 104622.72 / max 105293.81 | `/api/search` 实际 105996ms 超过基准固定 30s `AbortSignal` 超时, 进程 exit 1, 无 JSON; 失败日志与临时实例 server 日志保留 (`bench-capacity-3k-smb-netem*.log`), SMB 临时目录已清理 |
| A2-1000 调优重跑 | 1000 文件 / 8 目录 / rounds=3 / play=0 / reindex=0 / reqtimeout=180000 | 生成 164767ms; scanMs 2865 (waitMs 4103, index 47183 B) | 大目录 577.9 / 887.6; 子目录 15517.1 / 15640.5; 搜索 105183.6 / 105234.2 | RSS 65.68 / 55.73 MB; statsBefore eventLoop p95 102.56 / max 3120.56; statsAfter p95 3363.83 / p99 104622.72 / max 105293.81 | exit 0, 729950ms, 0 失败; JSON `bench-capacity-1k-smb-netem.json`; netem 下子目录同步 stat 约 13.8s/125 文件, `/api/search` 对每条命中的 `resolvePath` -> realpathSync/statSync 约 100 条共 105s 且阻塞主线程; 临时目录 rmSync 收尾 EPERM (仅剩空 logs 目录), 已用 SSH 清理 |
| A3-2M 部分运行 | 2000000 文件 / 256 目录 / rounds=1 / play=0 / reindex=0 / scantimeout=120000, 默认阈值 | 生成 269931ms; 120s 等待超时, 结束时 indexed 1936843 且仍在扫描; 无 action | 大目录 28; 子目录 882.9; 搜索 2.4 (扫描未完成) | RSS 430.47 (warn) / 438.07 MB; rssTransitions 1; eventLoop p95 15.56 / max 315.62 | JSON `bench-capacity-2m-rss-default.json`, exit 0 但 indexScan.ok=false, aborted=false (仅等待超时); 未触发 action, 不作为 E4 通过依据; 保留部分 server 日志 `bench-capacity-2m-partial-server-out.log` |
| A3-3M 默认阈值 action | 3000000 文件 / 384 目录 / rounds=1 / play=0 / reindex=0 / scantimeout=600000, 默认阈值 (warn 384 / action 512 MB, 不传覆盖 env, 无注入钩子) | 生成 429971ms; warn->action 中止, waitMs 126668, aborted=true; indexed 0 (结果丢弃, 不写盘) | 大目录 23.2; 子目录 718.5; 搜索 2.0 (无可用索引) | RSS 512.77 / 529.18 MB; rssLevel action; rssTransitions 4; listCache 0; eventLoop p50 10.01 / p95 15.57 / p99 22.27 / max 311.43 | exit 0, 558040ms, 0 请求失败; 日志 `内存软阈值:warn -> action (RSS 512.66 MB, warn 384 MB, action 512 MB)` 后紧接 `搜索索引:内存超过 action 阈值 (RSS 512.66 MB), 已中止本次索引扫描 -- 本次扫描结果丢弃(不写盘,不留内存);盘上没有可用的索引`; 真实默认 512MB 负载触发 (非低阈值 env); JSON `bench-capacity-3m-rss-default.json` |
| A4 长时多路 | 4 路 60 分钟 720p15 mpeg4/ASP MKV (每个 476,377,803 B); 6 核并行生成 4 个文件 194899-210098ms (generationMs 210098); 转码 tier 2 libx264 veryfast crf23 software, affinity mask=1 (1 逻辑核); hold 30 min, 每 15s 采样, t=900 取消 1 路, t=960 重启 | 夹具复用 (generationMs 1); 4 路 start 均 200, startMs 9.8/3.4/3.3/3.6; 结束 t=1801: stream1 41.48%, stream2-4 88.67/88.72/88.78%, 4 路仍 converting, 速度约 1.77x each | 每 15s 轮询 `/api/play/status`, `/api/play/jobs`, `/api/stats`; 120 个样本 | RSS min/max/avg 55.21 / 63.46 / 57.68 MB; eventLoop p95 min/max/avg 16.09 / 43.71 / 16.49, max 420.74 | 取消 t=900 status 200 43.5ms stopped=true cancelled=true, t=905 ffmpegProcs 3 且 tmpFiles=0; t=960 重启 200 converting=true, t=961 ffmpegProcs 4; 优雅关闭 POST /api/shutdown 200 3.8ms, exitCode 0, waitMs 166, ffmpegProcsAfter 0, tmpFilesAfter 0; exit 0, 1803449ms; JSON `bench-longplay-4x60m-30min.json` 与服务端日志保留 |

说明:
- A4 未加 CPU 亲和限制时, 4 路 1080p30 1 分钟夹具实测每路约 10-11x 实时 (4 路 6 核平台), 60 分钟源会在数分钟内转完, 不足以覆盖 30 分钟长时窗口; 因此 A4 用 Windows ProcessorAffinity=1 限制到 1 个逻辑核, 使 4 路并行持续运行覆盖 30 分钟; 该结果证明长时队列/取消/重启/清理路径在受限 CPU 下稳定, 不代表 6 核全速吞吐上限, 也未覆盖 8+ 路 1080p/4K. 外部 `Get-Process` 抽样显示 4 个 ffmpeg 在约 5 分钟时各 CPU 约 61-63s, 约 15 分钟时各约 239-242s (合计接近 1 逻辑核); JSON 未单独落盘 CPU 时间序列.
- A2 netem 只作用于 VM 出口方向; A2 首跑失败与 1k 重跑均如实保留; A3 2M 为部分运行不计通过; A3 3M 是真实默认阈值 512MB 触发 action 中止并丢弃扫描结果的实测证据 (非低阈值 env, 非测试钩子). 两份 E4 JSON/日志位于 `docs/work/T-20261218-13/`.

### 3.3 C-32 搜索命中转换异步化复测 (2026-12-21, `[实测]`)

环境与参数同 A2-1000 调优重跑: VMware Samba + netem `delay 50ms 10ms rate 20Mbit` (仅 VM 出口), TEMP/TMP 重定向到 Z: 临时目录, `--files=1000 --dirs=8 --rounds=3 --play=0 --reindex=0 --reqtimeout=180000`. 改动: server.js 的 `searchEntryFromIndex` 改为 async (await `resolvePathAsync` + `fsp.stat`), 异步 realpath 使用 `promisify(fs.realpath)` 非 native 回调版; src/routes/search.js 以 `SEARCH_ENTRY_CONCURRENCY=16` 有界并发转换并保持 hits 原顺序.

| 场景 | 生成 / 扫描 | 请求延迟 p50 / p95 (ms) | RSS / 事件循环 (ms) | 结果 |
| --- | --- | --- | --- | --- |
| A2-1000 异步搜索复测 | 生成 163426ms; indexScan scanMs 2693, waitMs 4147, indexed 1000, dirs 9, indexBytes 47183 | 大目录 516.5 / 861.8; 子目录 15249.4 / 15574.4; 搜索 31783.7 / 32122.7 (min 31438.7, max 32122.7) | RSS statsBefore/After 65.73 / 57.81 MB; statsBefore eventLoop p50/p95/p99/max 15.54/103.02/316.93/3063.94; statsAfter 15.54/19.92/115.08/3672.11 | exit 0, 0 请求失败; statsBefore/After/Final.search.entries 均 1009, 无条目被误删; search p50 较旧同步 105183.6ms 约 3.3x 改善, statsAfter p99 由 104622.72ms 降至 115.08ms; 证据 `docs/work/T-20261218-13/bench-capacity-1k-smb-netem-async.json/.log` |

- 复测前独立复验发现初版 fsp.realpath 在映射盘返回 UNC 形式, 与盘符形式 r.path 比对失败导致合法命中全部被 dropped (初版 statsAfter.search.entries 709); 改用 promisify(fs.realpath) 后 entries 保持 1009, 复验结论 [PASS]. 详见 `docs/work/T-20261218-13/verdict-c32-search.md`.
- search 仍需约 31.8s: 非 native realpath 对每个路径分量逐个 lstat 走 SMB; listSub 仍约 15.2-15.6s, 本轮未改 listSingle. 收尾 rmSync 报 ENOTEMPTY, 临时目录残留由 PowerShell 手工删除.

### 3.4 P1/P2 慢速 SMB 优化复测 (2026-12-21, `[实测]`)

环境同 A2-1000 (VMware Samba + netem `delay 50ms 10ms rate 20Mbit`, 仅 VM 出口; TEMP/TMP 重定向 Z:). 证据在 `docs/work/T-20261218-13/` 的 `bench-capacity-125-smb-netem-*.json` 与 `bench-capacity-1k-smb-netem-*.json`; 完整记录见 `docs/work/T-20261218-03/current-summary.md` 的 P1/P2 段.

| 阶段 | 改动 | 125 文件结果 | 1k 文件结果 |
| --- | --- | --- | --- |
| P1 | `listSingle` 的 `makeEntry` 改用异步 MP4 解析链 (`rawPlayableAsync` -> `mp4TracksAsync`), 同步 `rawPlayable` 保留给播放判定; 新增 `test/mp4async.mjs` (T-20261224-03 起已删除该异步链并改为打开时 plan 按需判定, 本行为历史记录) | listSub 14602.8ms -> 4328.3ms (约 3.37x) | listSub p50/p95 5515.2/10115.2ms (基线 15469.2/15479.4ms); statsAfter eventLoop p99 24.44ms (基线 114.43ms); RSS 58.52MB; 0 请求失败; search 仍约 32.3s |
| P2 | `resolvePathUnfilteredAsync` 改用 native `fsp.realpath`, 新增 `realRootNative` 缓存与 `mapNativeRealToConfigured`, 映射盘 UNC 回写盘符根; 抽出 `src/root-realpath.js` 与 `test/rootrealpath.mjs` 30/0 | search 17577.7ms -> 6922.4ms (约 2.54x) | search p50/p95 7235.4/7523.5ms (P1 基线 32272.1/33333.6ms, 约 4.46x/4.43x); entries 1009 未丢; statsAfter eventLoop p99 123.47ms; RSS 57.91MB; 0 请求失败 |

残余: search 约 7.2s, 搜索 O(n), load 峰值未采样, 高规格未覆盖; listSub 的逐视频解析已于 T-20261224-03 (2026-12-24) 从列表路径移除 (打开时 plan 现算). C-32 状态为 accepted with residual, 不再称全部 fixed. 详见 `docs/decisions/D-20261222-01-three-phase-closure.md`.

## 4. 慢盘 / 日志写失败 / 高负载时的行为

- 搜索索引: 扫描/载入/保存/遍历均为异步分片 (fsp.readdir / fsp.stat 小批并发 / fsp.readFile+分片解析 / 流式写 .tmp+同步 rename 提交 / 分片遍历), 每片 12ms (可调) 或扫描 60ms 后 setImmediate 让出; 在途索引载入/保存在 reindex/deleteidx/切引擎 时由 `searchIdxEpoch` 失效 (载入单飞按世代隔离, 启动旧索引载入结束后核对世代, 保存提交为同步 rename 且提交前检查 abort), 不会覆盖新状态或撤销删除. 扫描仍受 RSS action 软阈值约束 (rssActionAborts++ 后丢弃本次结果, 不写盘). 索引命中转换为异步 `searchEntryFromIndex` (await resolvePathAsync 的异步 realpath + fsp.stat), 路由以 16 并发有界转换并保持顺序; 失效条目仅在当前索引仍是命中来源同一张表时删除.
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

## 6. 已实测范围与已知限制 (如实记录, 不在此文档的承诺范围内)

- E4 已补齐 (2026-12-21, 见 3.2): E: HDD 100k 基准, SMB+netem 失败初跑与 1k 调优重跑, 默认阈值 512MB 真实 3M 文件负载触发 action (2M 仅部分运行且未触发), 4 路 60 分钟 720p15 长时转码 30 分钟 (含取消 1 路, 5s 后 ffmpegProcs 3 且 tmpFiles 0, 1 分钟后重启恢复 4 路, 优雅关闭 exit 0 与 0 个残留 ffmpeg/.tmp). 原 "慢盘/网络盘模拟, 真实 512MB 注入, 长时多路解码/转码未做" 已由本轮实测覆盖, 但仍有下列范围限制.
- A2 高延迟 SMB 实证 (2026-12-21 已加固, C-32 accepted with residual): 旧同步版 `searchEntryFromIndex` 对每条命中执行 `resolvePath` (fs.realpathSync) 与 fs.statSync, 在 SMB + netem 50ms 下 100 条命中实测约 105s 且阻塞事件循环 (statsAfter eventLoop p99 104622.72ms, max 105293.81ms). `searchEntryFromIndex` 异步化 (`3.3`) 后 search p50 31783.7ms; P2 native realpath (`3.4`) 后 125 文件 6922.4ms, 1k 文件 p50/p95 7235.4/7523.5ms, entries 1009 未丢, statsAfter eventLoop p99 123.47ms. 仍余: search 约 7.2s, 搜索 O(n) 全表, load 峰值未采样, 高规格未覆盖.
- `listSingle` 的 readdir 与 stat 已异步; T-20261224-03 (2026-12-24) 起 `makeEntry` 不再解析视频容器 (列表无 `native`), 判定由打开时 `/api/play/plan` 同步进行; 原异步 MP4 解析链 (`rawPlayableAsync`/`mp4TracksAsync` 等 11 个函数) 已删除. 下列 SMB + netem 数据为旧异步链时期读数 (现列表不再逐视频解析): 125 文件 14602.8ms -> 4328.3ms, 1k 文件 p50/p95 5515.2/10115.2ms (基线 15469.2/15479.4ms); 1k statsAfter eventLoop p99 24.44ms. 本机 SSD 7813 文件约 734ms 为旧版基准读数.
- 搜索遍历仍为 O(n) 全表 (1M 条约 38ms/次); 异步分片只保证不长时间阻塞事件循环, 不降低总耗时.
- `loadIndexFile` 整读文件后解析, 峰值内存仍只采样到首扫就绪后 / 列表与搜索测量后 / 结束三点, 加载瞬间峰值未单独采样; 3M 默认阈值的 action 证据来自扫描阶段 RSS 512.66MB, 不是 load 峰值.
- 日志 err 通道只捕获经 `process.stderr.write` 的输出; 原生崩溃栈直写不经队列 (进程随即退出, 由托盘启动前轮转兜底); `drainThen` 300ms 超时后极端慢盘下在途日志批次可能部分写入或丢失 (排队行已同步写出).
- `saveIndexFile` 同临时路径并发保存曾未互斥 (verdict-p4 附注 N1), 已于 P6 续做修复 (2026-12-20 round 11): 解析到同一 tmp 路径的保存按调用顺序串行 (模块内 saveQueues, 队列尾自清理), 每次仍独立提交或中止; 修复前独立探针两个 8000 条 Map 并发保存时一个 rename ENOENT 且最终索引为混合快照, 修复后 test/searchidxasync.mjs 2b 断言两次均 ok, 无 tmp 残留, 最终为完整后一次快照. 原竞态仍未在真实 server 复现. 独立复验 `docs/work/T-20261218-13/verdict-n1.md` accepted with notes; 边界附注见该 verdict (Windows 大小写别名不共享队列等).
- A4 范围限制: 4 路 60 分钟 720p15 mpeg4/ASP MKV, 软件 libx264 veryfast crf23, Windows affinity mask=1 (1 逻辑核) 以维持 30 分钟长时窗口; 未覆盖 6 核全速吞吐上限, 未覆盖 8+ 路 1080p/4K 高规格, 未验证真实浏览器播放器取流 (HTTP 播放端到端), 未落盘独立 CPU 时间序列. A2 netem 只作用 VM 出口方向, 未覆盖对称双向或更慢 USB2.0 盘; A2 临时目录 rmSync 在 SMB 上收尾 EPERM (只剩余空 logs 目录), 已 SSH 清理.
- Q-10 E5 整体独立验收已出具 (`docs/work/T-20261218-13/verdict-e5.md`, accepted with notes); 搜索索引状态与生命周期已随 P5 迁入 `src/search-service.js` (server.js 仅薄包装与 sSt() 读取); C-32 自 2026-12-21 起为 accepted with residual (admin-gate/lead 书面接受, 见 `docs/work/T-20261218-03/lead-acceptance-residuals-2026-12-21.md`), P1/P2 后续结果见 `3.4`; 残余为 search 约 7.2s, listSub 慢速 SMB 延迟, 搜索 O(n), load 峰值未采样, 高规格未覆盖.
