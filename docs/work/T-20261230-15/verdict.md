# T-20261230-15 (M-05 + M-06 + M-07) 验收结论

任务编号: T-20261230-15
验收者: lead
验收日期: 2026-12-30
基线提交: 7a968ea

[PASS] 接受

## 复核依据

- [读码] src/thumb-service.js cacheStat: 识别 CACHE_TMP_RE 缩略图半成品并单列 (thumbTmpFiles/Bytes/thumbTmpStaleFiles/Bytes); 异 pid 必 stale, 本进程 pid 且 mtime 超过 10 分钟阈值 (可注入 thumbTmpStaleMs) 也 stale; 不计入 files/bytes/img/vid, 既有 tmpStale* 仍为 playTmp 口径; stat 同时取 size/mtime 仍 24 并发.
- [读码] server.js: activeRawReads 引用计数 + activeReadKey/isActiveRead/incActiveRead/decActiveRead; isActiveRead 注入 cachePolicy; serveRaw 在建立读流前 inc, stream close/error 与 res close 首次触发 release (幂等), 304/HEAD/0 字节/错误分支不计数; clearCache protectedFromClear 跳过活跃读文件及其 .meta 与本进程 pid 且 convActive>0 的 playTmp, 计入 keptActive, 其余计数口径不变.
- [读码] src/cache-policy.js: planTrim 在 mtime 保护后排除 isActiveRead 文件 (blocked++); applyTrim 删除每个 victim 前复查 isActiveRead, 活跃则 skipped++ 并继续; 未注入 isActiveRead 时默认 ()=>false 兼容既有测试.
- [实测] 独立复跑 node test/thumbservice.mjs 59/0 (含 M-05 缩略图半成品统计 3 条), node test/cachepolicy.mjs 129/0 (含 5b 节 isActiveRead 9 条: planTrim 排除/关闭后候选/applyTrim 复查跳过/不足 over/真实临时目录), node test/activecache.mjs 7/0 (隔离真实 server: 暂停 /file 读 8MB play 缓存期间 clear scope=play 跳过活跃文件只删不活跃与 HEAD 文件; 读完后可清; HEAD 不计数), node test/runall.mjs --only=activecache 1/1.
- [实测] 独立复跑 node test/q06routes.mjs 1037/0, trimplan 71/0, admit 21/0, playservice 64/0, cachecheck 100/0, transcodecheck 144/0 (TC_PORT=8823), fwlint 1048 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 活跃读保护为单进程内存引用计数, 路径按 path.resolve + Windows 小写归一; 跨进程无协调 (与单进程架构一致).
- clearCache 跳过活跃项后仍 200 并如实上报较少 removed; 前端沿用既有数量文案, 未改.
- 活跃转封装半成品保护只覆盖当前进程 pid 且 convActive>0 的 playTmp; 其它历史残留仍按原逻辑清理.
- 缩略图半成品 stale 判据含 10 分钟 mtime 阈值 (仅统计展示); 极端超过 10 分钟的本进程生成会被标 stale, 不影响清理规则.
- 未跑完整 --iso 全量门禁.
