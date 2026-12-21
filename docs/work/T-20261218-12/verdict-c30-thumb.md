# Q-06 C-30 二次下沉独立复验: 缩略图缓存路径辅助迁入 thumb-service

- 复验者: c30-thumb-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js, src/thumb-service.js, test/thumbservice.mjs 的未提交改动; Q-06 C-30 续做.

## 结论: [PASS] 无阻塞问题

- 缓存路径生成与 HEAD 等价; 临时名仍为 `<key>.<fmt>.<pid>.<ts>.tmp`, 匹配清理正则.
- jpg 回退符合原注释和测试桩, t4/t6/t7 成立; 但 HEAD 的 findCachedThumb 是单格式版本, 这是行为变化: 回退产生的 jpg 会被后续请求命中, sharp 恢复后不再重试升级 webp, 缺少 .meta 时会误报 engine; 需记入 report/CONFLICTS, 并更新 ARCHITECTURE 归属.
- sleep(30) 让 p2 异步探测后进入 inFlight.get, 未掩盖去重; 固定时延可能不稳定, 记为附注.
- server.js 仅剩薄包装, 无残留; cacheMedia 仍供清理使用, 注入和调用点正常.
- 复验实测: thumbservice 45/0, q06routes 953/0, fwlint/commentlint 0.

## 边界

- C-30 仍为部分关闭: 本轮关闭 findCachedThumb/cacheFilePath/cacheTmpName 与内部 cacheMedia/shardOf/shard2Of 残留; 仍余 rootCmpKey, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/readCacheEngine 等.
