# P1 profiling: listSingle 同步媒体解析 (2026-12-21)

状态: profiling 完成, 未改生产代码.
依据: C:\Users\CyLin\Desktop\12.18\LanShelf-后续优化任务清单-2026-12-21.md P1 第一步.
环境: VMware Samba + netem (`delay 50ms 10ms rate 20Mbit`, 仅 VM 出口), Z: 映射, TEMP/TMP 重定向到 Z: 临时目录; Windows Node v26.15.0.

## 1. 方法

- 使用 `tools/dev/bench-capacity.mjs` 跑 SMB+netem 基准, 不修改生产代码.
- 通过 `NODE_OPTIONS=--require <temp preload>` 注入临时 preload (只在测试进程生效), 包装 `fs.openSync/readSync/closeSync/statSync/realpathSync/readFileSync` 等同步调用并累计次数/总耗时/最大单次耗时; 每 1 秒写一次快照, 退出时再写, 避免 benchmark 结束时强杀进程丢失 exit 事件.
- 先跑 1000 文件 / 8 目录 / rounds=3 的完整基准 (生成 1000 文件约 163s), 再跑 125 文件 / 1 目录 / rounds=1 的聚焦基准; 125 文件运行捕获到完整 server profile.
- preload 第一版未保留 `fs.realpathSync.native`, 导致 server 启动失败 (`fs.realpathSync.native is not a function`), 修正 preload 后重跑; 失败日志与临时目录已清理, 不把失败运行当作数据.

## 2. 结果

### 2.1 完整 1000 文件基准 (无 server profile, 仅端到端数据)

文件: `docs/work/T-20261218-13/bench-capacity-1k-smb-netem-listprof.json/.log`

- 生成 1000 文件 163548ms (约 163.5s).
- listBig p50/p95 557.1/849.1ms.
- listSub p50/p95 15469.2/15479.4ms (min 14330.5, max 15479.4); 与旧基线 15249.4/15574.4ms 同量级.
- search p50/p95 32311/36162.5ms; 与上一轮 31783.7/32122.7ms 同量级 (波动属正常).
- statsAfter eventLoop p50/p95/p99/max 15.53/19.91/114.43/3640.66ms; RSS 59.16MB.
- 说明: 该轮 server 在 benchmark 收尾时被终止, preload 的退出快照未写出; 因此 server 内部计数以 2.2 的 125 文件聚焦运行为准.

### 2.2 125 文件聚焦基准与 server profile

文件: `bench-capacity-125-smb-netem-listprof.json/.log`, `prof-125-smb-netem-server.json`.

- 125 文件 / 1 目录 / rounds=1; 生成约 20s 级 (日志见 .log).
- listBig 840.9ms; listSub **14602.8ms**; search 28947.1ms.
- statsAfter eventLoop p50/p95/p99/max 15.54/20.02/121.44/3529.51ms.
- server 进程 profile (pid 19020, argv `server.js`):

| 同步调用 | 次数 | 总耗时 ms | 最大单次 ms |
| --- | --- | --- | --- |
| openSync | 127 | 6834.1 | 61.2 |
| readSync | 127 | 6723.0 | 60.7 |
| closeSync | 127 | 4.3 | 0.1 |
| statSync | 57 | 5310.6 | 225.0 |
| realpathSync | 72 | 946.7 | 577.2 |
| readFileSync | 80 | 566.1 | 118.7 |
| existsSync | 19 | 261.2 | 59.1 |
| fstatSync | 2 | 373.9 | 207.6 |

- 关键对应: openSync 127 次与 readSync 127 次, 与 125 个 `video_*.mp4` 文件 + 2 次其他打开吻合; open+read+close 合计约 **13.56s**, 占 listSub 14.60s 的约 **92.9%**.
- `statSync` 5310.6ms 包含启动/配置/索引等阶段的同步 stat, 不能全部归因于 listSub; 但 open/read 的次数与单次耗时与 125 个 MP4 的逐个解析高度一致.
- 每个 benchmark 文件是 1 字节占位 MP4 (`'x'`): `makeEntry` -> `rawPlayable` -> `mp4CodecsOk` -> `mp4Tracks` -> `mp4TopBox` -> `readChunkSync(abs, 0, min(size,2MB))`, 即每个文件 open+read+close 一次; 读 1 字节失败/无 moov 后返回默认 tracks 并写入 trackCache. 每次 listSub 请求的是不同子目录, 125 条全部是冷缓存, 所以每轮都重新打开 125 个文件.
- `trackCache` 上限 500, 同一目录二次访问若仍在缓存内会快; 首次访问/换目录/缓存淘汰后仍会慢. 本轮 1k 基准的 3 轮分别访问 d00/d01/d02, 每个目录都是冷缓存, 所以 p50 仍在 15s 量级.

## 3. 结论

- listSingle 的慢点已由 profile 直接证实: **不是 readdir/stat 并发问题, 而是 makeEntry 对每个视频条目同步调用 rawPlayable -> mp4CodecsOk -> mp4Tracks -> readChunkSync, 在 SMB 上每文件 open+read 约 100ms 级, 125 个文件累计约 13.6s, 并占用主线程**.
- 该同步解析对真实 MP4 文件同样存在 (只是真实文件 moov 解析可能读更多块); benchmark 的 1 字节占位文件放大了单次 open/read 的占比, 但根因路径与真实文件相同.
- 不能只加 "文件大小 < 8 字节就跳过" 的 fast path 并宣称 SMB 慢盘问题已解决: 那只会让占位文件基准变快, 真实 MP4 仍走同步 open/read. 该 fast path 可作为低风险附带的微优化, 但不是 P1 的完整交付.

## 4. 候选方案评审

| 方案 | 做法 | 优点 | 风险/成本 | 评价 |
| --- | --- | --- | --- | --- |
| A. tiny/invalid fast path | mp4Tracks 在 st.size < 8 时直接返回默认结构, 不 open | 改动极小, 行为等价 (过短文件本来也读不出 box) | 只覆盖非法/占位小文件, 不解决真实 MP4 的同步 IO | 可作为附带微优化, 不能单独作为 P1 完成 |
| B. async MP4 读取路径 | 为 listSingle 提供异步版本的 mp4Tracks/rawPlayable (fsp.open/read 或读取必要区间后交给纯解析), 有界并发 | 直接解决主线程阻塞, 可能降低墙钟延迟; 可复用现有解析逻辑 | 需要拆出可注入 reader 的解析层, 覆盖 moov 在尾部/多 trak/avcC/esds 等路径; 改动面中等偏大 | 推荐作为 P1 主方案, 先做最小范围 (listSingle 的 native 判定) 并保留 sync 版本给现有调用点 |
| C. 列表阶段延迟 native 判定 | listSingle 不计算 native, 由 /api/fileinfo 或 /api/play/status 按需算 | 列表立即变快 | 前端使用 `e.native === false` 显示"用播放器打开"按钮/卡片提示; 字段缺失会改变 UX; 需产品决策 | 不推荐直接做; 除非接受 UI 行为变化 |
| D. worker 线程解析 | 把同步解析放到 worker pool | 不阻塞主线程; 可并行多个文件 | 需搬运/复制解析逻辑与缓存, 生命周期/关闭/错误处理复杂; 收益主要是响应性, 墙钟未必下降 | 作为 B 不足时的备选 |
| E. 预热/目录缓存 | 后台预扫或更长 trackCache | 重复访问快 | 首次访问仍慢, 预热本身消耗 IO/CPU, 缓存淘汰问题仍在 | 不解决根因, 不推荐作为主方案 |

## 5. 推荐下一步

1. 采用方案 B 作为 P1 主实现: 只改 listSingle 的 native 判定路径, 保留现有同步 rawPlayable 给 playReason/playStatus/mkv-parse 等调用点; 新 async 路径与同步路径共享同一解析规则和 trackCache 语义.
2. 同步实施方案 A 的 `st.size < 8` 快速返回 (如果代码结构允许), 作为低风险微优化, 但报告和验收以真实 MP4 路径为准, 不把占位文件基准改善当作根因解决.
3. 验收: 125 文件聚焦基准 + 1000 文件完整基准 (同一 SMB+netem 参数) 复测 listSub p50/p95 与 eventLoop; 新增/扩展测试覆盖 entry.native parity (MP4/MOV 编码白名单, 坏文件, 分片 MP4, 多音轨, 字幕轨) 与有界并发; 跑 transcodecheck, playservice, q06routes, searchidxasync, thumbservice, quick-static, doc, 完整门禁 + 独立复验.
4. 不建议走方案 C (改变前端字段语义) 或 D (成本高) 作为首选.

## 6. 证据文件

- `docs/work/T-20261218-13/bench-capacity-1k-smb-netem-listprof.json/.log`
- `docs/work/T-20261218-13/bench-capacity-125-smb-netem-listprof.json/.log`
- `docs/work/T-20261218-13/prof-125-smb-netem-server.json`
- 临时 preload 位于系统 TEMP, 未入仓库; 方法与参数已在本文件记录.
