# 残余范围书面接受 (admin-gate/lead, 2026-12-21 10:15 +08:00)

依据: 甲方已把计划指挥权/控制权/增删人员权交给 admin-gate (lead), 并允许按授权自主规划与写书面取舍. 本文件记录本轮收口时对 C-30 / C-32 残余范围的书面接受, 以及对 Q-09 accepted with notes 的确认. 接受不等于全部修复; 未完成项仍在此列明.

## 1. Q-06 C-30 残余接受

已在本轮及前序轮次完成: 路由表迁移, P5 四领域服务提取 (play/subtitle/thumb/search), 以及二次下沉: sputilcheck/Sync 相关属 Q-09; C-30 侧已迁入 subtitle-service 的 probeExtSubs/checkExtSub/extSubCache/EXT_SUB_*, search-service 的 armSearchRebuildTimer/searchRebuildTimer, thumb-service 的 findCachedThumb/cacheFilePath/cacheTmpName/cacheMedia/shardOf/shard2Of/readCacheEngine/writeCacheMeta.

本轮接受继续留在 server.js 的残余辅助 (不再为纯搬运追加完整门禁):

| 残余 | 位置/形态 | 接受理由 | 补偿验证 |
| --- | --- | --- | --- |
| rootCmpKey | server.js 单行纯函数, 同时注入 search-service 与 roots 路由 | 仅一处实现, 无状态, 依赖方向为路由/服务从装配层注入; 再抽新模块只增加文件与清单同步, 不改变行为或可维护性 | searchservice/q06routes/roots 相关回归与全量门禁通过 |
| Everything 客户端 | server.js 中 evCheckDll..evBroadcastIfChanged, startEverything/evAsk/evProbe/evApplyProbe/evVersionText/evStatus/evStateSignature/searchViaEverything 及 ev* 状态 | 与 server 的 runChild/childHandles/关闭排空/log/广播/配置读取/路由上下文强耦合; 常驻 PowerShell 助手生命周期由 server 统一登记与关闭; 单独拆模块会扩大关闭与错误路径风险, 且为可选引擎 | q06routes/searchservice/searchidxasync 与全量门禁通过; E4 实测与既有独立验收记录 |
| 缩略图底层生成器 | runImageThumb/runSharpThumb/runPsThumb/runFfmpegThumb 及 sharpCapableExt/legacyThumbUsable/sharpFailed 等 | 与 sharp 动态加载/超时, PowerShell 兜底探测, ffmpeg 路径, runChild, 日志与失败缓存强耦合; ensureThumb 已通过注入调用它们; 属于外部工具适配层而非领域策略 | thumbservice 47/0, capcheck 123/0, q09modules 48/0, 全量门禁通过 |
| cacheMedia | server.js 保留供 eachCacheFile/清理逻辑使用 | 仅返回桶名; 与已迁入 thumb-service 的内部 cacheMedia 语义一致, 保留避免改动清理路径 | statscheck/capcheck/thumbservice 通过 |

状态: C-30 自本文件起按 "accepted with residual" 管理; 不再称全部 fixed.

## 2. Q-10 C-32 残余接受

已完成: E1-E4 (日志队列/轮转, 索引异步化, 容量基准, E4 A1-A4 实测, E5 整体验收 accepted with notes), N1 固定 tmp 并发保存修复, searchEntryFromIndex 异步化与 SMB+netem 1k 复测 (search p50 105183.6ms -> 31783.7ms, eventLoop p99 104622.72ms -> 115.08ms, entries 1009 未丢, 独立复验 [PASS]).

本轮接受继续保留的残余与边界:

| 残余 | 现状/证据 | 接受理由 | 补偿/后续 |
| --- | --- | --- | --- |
| SMB+netem 下 search 仍约 31.8s | 非 native realpath 对每个路径分量逐个 lstat 走 SMB; 已从 105s 降至 31.8s, 事件循环 p99 115.08ms 不再阻塞主线程 | 进一步优化需改变 realpath/越界校验实现或缓存策略, 风险高于收益; 当前正确性已独立复验 | 作为后续性能优化项; 不声称 31.8s 已消除 |
| listSingle 子目录 15.2-15.6s | readdir/stat 已异步, 但 makeEntry 内 rawPlayable -> mp4CodecsOk 仍同步解析 MP4 box; SMB+netem 下放大 | 涉及播放直出判定核心路径; 本轮不改以避免引入媒体兼容性回归 | 作为后续优化项; 保留实测数据与 CAPACITY 说明 |
| 搜索 O(n) 全表 | 1M 本地索引约 38ms/次; 异步分片只保证不长时间阻塞, 不降低总耗时 | 对当前规模可接受; 倒排索引改造超出低风险加固范围 | 记录在 CAPACITY 第 6 节 |
| loadIndexFile 峰值未单独采样 | 仅采样首扫就绪后/列表与搜索后/结束; 3M action 证据来自扫描阶段 RSS 512.66MB | 加载峰值采样需要额外进程/采样工具; 现有 3M 默认阈值 action 证据已覆盖扫描中止路径 | 记录为未采样项, 不把 512.66MB 说成 load 峰值 |
| 高规格未覆盖 | 6 核全速吞吐上限, 8+ 路 1080p/4K, 对称 netem/USB2.0, 真实浏览器播放端到端/网络客户端取流未测 | 受测试机资源与时间窗口限制; 已用 1 逻辑核 affinity 的 4x60min 720p15 覆盖 30 分钟长时窗口 | 在 CAPACITY 第 6 节如实保留限制 |

状态: C-32 自本文件起按 "accepted with residual" 管理; 不再称全部 fixed, 不把未测高规格写成通过.

## 3. Q-09 确认

Q-09 整体保持 accepted with notes. A2 shape 档仅剩 setcheck 1 支 (大型真实 Chrome 行为套件内混有源码字面断言, 机械拆分风险高); A3 仅剩 dpcheck 详情面板 popstate 沙箱 1 处 new Function (无独立真实浏览器 detailPanel 后退用例). 两项均为测试结构残余, 不影响产品行为; 维持既有验收结论.

## 4. 结论

- C-35: fixed (已独立验收 accepted with notes, 附注已补测).
- C-30: accepted with residual (本文件).
- C-32: accepted with residual (本文件).
- Q-09: accepted with notes (维持).
- 本轮目标收口; 所有残余已列明, 未伪造已测结论, 未把口令/私钥写入仓库.
