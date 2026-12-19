# LanShelf 容量与可观测性运维说明 (Q-10 / T-20261218-13)

适用范围: 本机或小型局域网部署的 LanShelf 服务. 本文只记录当前代码事实与已实测基准, 未实施的优化单独列在文末.

## 1. 关键阈值与来源

| 项 | 默认 | 来源 / 覆盖方式 | 触顶表现 |
| --- | --- | --- | --- |
| 列表缓存总字节预算 | 32 MiB | `LIST_CACHE_MAX_BYTES`, 0 = 不限 | 新条目超预算不缓存, 按 FIFO 淘汰旧条目到预算内; `/api/stats.cacheBytes.listCache` 可见跳过计数 |
| 列表缓存单条目上限 | 256 KiB | `LIST_CACHE_ENTRY_MAX_BYTES`, 0 = 不限 | 大目录响应仍正常返回, 但不进缓存; `listCacheSkipped` 递增 |
| 列表缓存条数 | 代码内置上限 | 见 `listCache` 相关常量 | 超出按 FIFO 淘汰最旧条目 |
| 目录扫描条目上限 | 见 `/api/list` 响应 `hitLimit` / `limitUsed` | 设置页 [文件上限] 或重建索引 | 前端显示提醒条 "结果可能不完整", 并提示调高上限或重建索引 |
| 搜索索引扫描 | `search.hitLimit` / `scanLimit` | `/api/stats.search` | 触顶时结果标注, 索引计数不再增长 |
| 请求日志轮转 | 单文件 900000 字节 / 5 MB 档 | 见 `logboundcheck` | 旧文件轮转为 rotated, 读取回退 |
| 异常退出阈值 | 默认单次未捕获异常受控退出 (exit 3) | `EXC_LIMIT` 环境变量 | diag/out 留 `fatal kind=... reason=... exitCode=3` |

以上阈值均在设置页或 `/api/stats` 字段中可观察; 没有隐藏写盘.

## 2. 可观测性入口

- `GET /api/stats` (需授权或本机同源/托盘令牌): 返回真实 `memory` (rss/heapUsed/heapTotal/external/arrayBuffers MB), `eventLoop` (perf_hooks `monitorEventLoopDelay` 的 p50/p95/p99/max/mean ms), `cacheBytes.listCache` (字节数, 总预算, 单条上限, skipped, hits, misses, entryBytes), `search` (loaded/entries/hitLimit/scanLimit), `limits`, `queues`.
- 设置页的搜索触顶提醒: 读取 `/api/search` 或索引状态中的 `hitLimit` / `limitUsed`; 触顶显示 `sp-warn` 提示, 给出调高 [文件上限] 或重建索引的指引.
- 运行日志与诊断日志位置由 `LANSHELF_LOG_DIR` 决定, 默认在项目 `logs/` 下; 隔离测试实例使用临时目录.

## 3. 已实测基准 (2026-12-18)

环境: Windows, Node v26.15.0 (项目要求 >= 22), 本机测试实例 (随机空闲回环端口, 临时数据/缓存/日志目录, `[文档]` 设置未连接真实数据).

命令:

```
node tools/dev/bench-capacity.mjs --files=6000  --dirs=12 --rounds=10
node tools/dev/bench-capacity.mjs --files=30000 --dirs=30 --rounds=8
```

实测数据 (合成空文件, 仅测元数据列举与缓存, 不解码媒体):

| 规模 | 大目录首轮 (p50 / max) | 大目录命中 (p50) | 子目录 p50 | 搜索 (p50 / p95) | RSS (前 -> 后) | listCache 字节 | 搜索索引条数 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6000 文件 / 12 目录 | 1.7ms / 204.8ms | 约 1.7ms | 37.5ms | 37.2ms / 39.1ms | 65.6 -> 75.5 MB | 753845 | 6013 |
| 30000 文件 / 30 目录 | 159.5ms / 347.5ms | 约 160ms | 68.4ms | 36.8ms / 38.9ms | 约 75 -> 97.3 MB | 1205553 | 30031 |

事件循环延迟 (stats 采样): 30000 文件场景 p50 11.25ms, p95 88.47ms, p99 149.82ms, max 262.67ms; 6000 文件场景 p50 10.81ms, p95 70.12ms, p99 267.39ms, max 267.39ms. 启动后首次扫描大目录的峰值即上表 max 一列, 未出现秒级冻结.

局限: 本机 SSD, 合成文件全部为占位空文件; 未覆盖机械盘/网络盘, 未覆盖 10 万到百万文件规模, 未覆盖并发转封装与慢客户端. 上述数据是下限而非最坏情况.

## 4. 慢盘 / 日志写失败 / 高负载时的行为

- 日志写失败: 审计写入有有界重试队列 (100 条) 与健康计数, `/api/stats` 与设置页审计健康条可见 `auditHealth.writeFails/lastError/pending`; 超过重试后记录失败审计 `ok=false, reason=audit-failed`, 普通已认证写请求返回 500 `audit-failed` 而不是假成功; 截断失败同样累计失败计数并驱动健康告警.
- 未捕获异常: 默认单次即写 `fatal` 诊断并受控退出 (exit 3), 由托盘退出监督按退避策略处理; 自动重启有快速退出 3 次上限告警.
- 优雅关闭: 排空上限 `DRAIN_MAX_MS` 默认 3000ms, SSE 收到最后一帧 `{reason:'shutdown'}`; 所有已登记子进程 (ffmpeg/ffprobe/字幕抽帧/缩略图 PowerShell) 统一 abort, 本次进程的临时半成品被精确清理.

## 5. 基准复现

```
node tools/dev/bench-capacity.mjs
node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5
node tools/dev/bench-capacity.mjs --json=bench.json
```

工具只在临时目录生成占位文件, 不读取真实媒体, 不写入真实配置/日志, 不需要账号口令 (本机同源来源判定), 结束后删除临时目录 (加 `--keep` 保留).

## 6. 未实施项 (如实记录, 不在此文档的承诺范围内)

- 搜索索引的全量扫描/载入/保存/遍历仍是主线程同步路径, 未做分片异步或 worker.
- 日志未做异步有界队列/worker, 未做请求 ID 贯穿与运行期 out/err 硬上限轮转.
- RSS 软阈值与主动降级未实现.
- 未做 10 万至百万文件, 慢盘, 并发播放的完整基准与资源曲线.
- `/api/stats` 指标尚未在设置页全面展示 (仅搜索触顶提醒已在前端呈现).
