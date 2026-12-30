任务编号: T-20261230-24
当前状态: passed
当前负责人: lead
已完成的交付:
- src/cache-policy.js: M-12 不限模式 planTrim 返回真实 total; effectiveCapLimit(undefined) 不产生 NaN.
- server.js: M-13 字幕 .vtt.tmp/.json.tmp 纳入 sweepCacheTmps 与 clearCache; M-16 PLAY_CONCURRENCY 夹到 [1,16] 整数.
- src/routes/thumb.js: M-14 负缓存键加入源文件 size|mtimeMs.
- src/mkv-parse.js: M-17 mkvFindTracks 声明越界按窗口截断遍历.
- src/thumb-service.js: M-13 cacheStat 增加 subTmpFiles/subTmpBytes.
- 测试: cachepolicy 130/0, q06routes 1074/0, mkvread 30/0, mkvfuzz 12/0, trimplan 71/0, thumbservice 59/0, cachecheck 100/0, capcheck 123/0, channels 12/0, playservice 74/0.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 前端未展示 subTmpFiles 字段; 未跑完整 --iso 门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
