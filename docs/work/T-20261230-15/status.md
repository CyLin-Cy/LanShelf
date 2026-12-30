任务编号: T-20261230-15
当前状态: passed
当前负责人: lead
已完成的交付:
- src/thumb-service.js: cacheStat 识别缩略图半成品并单列 thumbTmpFiles/Bytes/StaleFiles/StaleBytes (异 pid 或本进程 mtime 超阈值计 stale).
- server.js: activeRawReads 引用计数 + serveRaw 登记/幂等释放; isActiveRead 注入 cachePolicy; clearCache 跳过活跃读文件/.meta 与活跃转封装 playTmp 并计 keptActive.
- src/cache-policy.js: planTrim 排除活跃读流文件 (blocked), applyTrim rm 前复查 (skipped).
- test/thumbservice.mjs (59/0), test/cachepolicy.mjs (129/0), test/activecache.mjs 新建 (7/0), test/runall.mjs 登记 activecache.
- report.md, verdict.md: 已落盘.
未解决事项:
- 引用计数为单进程 + path.resolve 归一, 跨进程无协调.
- clearCache 返回 keptActive 未在前端响应体透传 (路由不在允许范围), 只影响上报数量.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
