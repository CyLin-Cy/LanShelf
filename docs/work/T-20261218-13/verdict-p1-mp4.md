# P1 独立复验: listSingle 异步 MP4 native 判定

- 复验者: p1-mp4-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js (readChunkFromHandle/mp4TopBoxAsync/boxAtAsync/seekBoxAsync/readTkhdDimensionsAsync/mp4AvcProfileAsync/mp4AacChannelsAsync/mp4AudioChannelsAsync/mp4TracksAsync/mp4CodecsOkAsync/rawPlayableAsync, makeEntry await), test/mp4async.mjs, test/runall.mjs, test/README.md.

## 结论: [PASS] 无阻塞问题

- 语义[读码]: 10 个 async 函数与同步版逐句等价: moov 首扫 2MB + 64 次顶层跳转, 多 trak 不提前退出, 字幕计数, avcC profile, esds 声道回退 channelcount, 默认对象, 缓存键 abs|size|round(mtime), >500 淘汰均一致. makeEntry 仅 listSingle/listRecursive 两处经 mapLimit await 调用, entry.native 仍为 boolean. fh 在 finally 必 close, open/read 异常落默认值并缓存, 与同步一致.
- 复验实测: node --check 通过; MP4ASYNC_PORT=8952 跑 mp4async: 19 通过 / 0 失败 (避开完整门禁端口 8951).

## 附注 (非阻塞)

- parity 偏弱: /api/play/plan 与 /api/probe 走同步 rawPlayable/mp4Tracks, 只回读 async 已写入的共享 trackCache, 非独立对拍; async 未写缓存时这两组仍会通过. 现有断言仍直接验证了 async 写入的 native 与 probe 元数据 (64x64 avc1/mp4a/ac-3/mp4v), 但不构成同步/异步两套解析器的独立对拍.
- 漏测: 多音轨, 字幕轨, avcC profile, esds channels (未断言 channels), 64 位 box, 缓存 500 淘汰, 打开失败路径, 句柄与并发上限; 未覆盖 profiling 文档验收所列的多音轨与字幕轨.
- 并发内存: ENTRY_CONCURRENCY=32 各预分配至多 2MB 头缓冲, moov 在尾时跨 await 持有, 单次冷列目录瞬时峰值约 64MB, 多请求叠加; fs.promises 共享默认 4 线程池, 大队列会拖慢其他 fsp 请求, 但不阻塞事件循环.

## 接受与后续

- 本轮接受该实现作为 P1 主路径; 上述附注作为非阻塞残余记录. 后续可补独立 sync/async 对拍 (例如直接 require 解析器或注入 reader 的单测) 与多音轨/字幕轨/channels 用例; 若 SMB 并发冷列目录出现内存压力, 再评估降低 native 解析并发或分块读取.
