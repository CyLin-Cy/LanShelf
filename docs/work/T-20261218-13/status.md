# T-20261218-13 状态
任务编号: T-20261218-13
当前状态: running
当前负责人: lead
已完成的交付: `analysis.md` 只读分析; 前端索引触顶告知 (`spIdxHtml`, `sp-warn` 文案); `/api/stats` 可观测性字段 (`memory`/`eventLoop`/`cacheBytes`/`search`/`limits`); `listCache` 双预算 (32 MiB 总预算 + 256 KiB 单条上限) 与命中/跳过计数; `tools/dev/bench-capacity.mjs` 容量基准工具; `docs/ops/CAPACITY.md` 运维说明; 实测 6000 与 30000 文件基准并记录于 `report.md`; `docs/current/ARCHITECTURE.md` 第 6 节与 `CONFLICTS.md` C-32 已同步.
最新续做 (2026-12-19 13:52): 补齐 10 万文件容量基准实测 (bench-capacity.mjs --files=100000 --dirs=64 --rounds=5, 结果存 docs/work/T-20261218-13/bench-capacity-100k.json): 生成 21.54s; 大目录 list p50 137.3ms/p95 340.9ms 全部 200 未截断; 子目录 p50 126.9ms/p95 3385.5ms (一次尖峰); 搜索 p50 36.8ms/p95 38.9ms 全部 200; RSS 66.6->139.28MB, heapUsed 53.02MB; search entries 100065 未触顶; listCache 1.18MB. 局限: 本机 SSD/占位文件, 无慢盘/并发播放/百万文件.
最新续做 (2026-12-19 13:58): RSS 软阈值: 新增 src/memory-guard.js (默认 warn 384 MB/action 512 MB, 级别变化回调, actionMB 夹到 warnMB, 回调异常吞); server 创建 memoryGuard (env LANSHELF_RSS_WARN_MB/LANSHELF_RSS_ACTION_MB 可覆盖), 级别变化 log, 进入 action 清空非关键 listCache/listCacheBytes, memoryStats 追加 rssLevel/rssWarnMB/rssActionMB/rssTransitions; 新模块进 package 白名单/README; q06routes 946/0 (3r1 节 9 断言 + 接线), q10ui 13/0, 定向组 4/4 (41.0s), packagesmoke 46/0, quick 9/9, fwlint 662 零全角; 本轮未跑全量. 局限: action 仅清 listCache, 未暂停索引扫描/跳写其他缓存.
最新续做 (2026-12-19 14:00): listCachePut 写入前采样 memoryGuard.evaluate(process.memoryUsage().rss), action 级别 listCacheSkipped++ 并跳过写 listCache (列表响应仍正常返回); q06routes 947/0 (新增接线断言), q08methods 81/0, q10ui 13/0, runall --tier=quick 9/9, fwlint 662 零全角; 本轮未跑全量. 仍余 action 暂停索引扫描,索引异步化,日志异步队列/worker,运行期 out/err 轮转,百万/慢盘/并发播放基准.
最新续做 (2026-12-19 14:03): startSearchScan step 每片开头采样 memoryGuard, action 级别 searchScan.rssActionAborts++ 并 abortSearchScan 中止本次索引扫描 (走既有中止清理/回读 meta 路径); q06routes 948/0 (新增接线断言), fwlint 662 零全角; 本轮未跑全量. 未做真实 512MB 注入实测; 仍余索引异步化/日志异步队列与轮转/百万慢盘基准.
最新续做 (2026-12-19 19:12): 新增 test/q10rss.mjs 真实临时 server 集成测试 (env warn=1/action=2 MB 触发 action 路径), 7/0: stats 阈值/rssLevel action/rssTransitions>=1, list 两次 200 entries>=1, listCacheSkipped 增加, listCache 条目与字节保持 0, search/stats 可用且真实 RSS>2MB; fwlint 663 零全角. 本轮未改产品代码; 仍余索引异步化,日志异步队列/worker,运行期 out/err 轮转,百万/慢盘/并发播放基准与独立验收; 未做真实 512MB 注入.
未解决事项: 搜索索引异步化 (扫描/载入/保存/遍历), 日志异步有界队列/worker, 运行期 out/err 轮转, RSS 软阈值, 百万文件/慢盘/并发播放基准未实施; `/api/stats` 的容量指标(内存占用/主线程延迟 P95/列表缓存)已在设置页搜索分区展示并由 `test/q10ui.mjs` 13/0 真实 Chrome 回归覆盖; 仍余索引异步化, 日志异步队列/worker, 运行期 out/err 轮转, RSS 软阈值, 10 万至百万文件/慢盘/并发播放基准; 触顶告知无专门浏览器断言; C-32 仍 open.
下一步: 按 `analysis.md` 剩余步实现索引异步化与日志异步队列; 独立验收未出具.
最后更新时间: 2026-12-19 13:52 +08:00
