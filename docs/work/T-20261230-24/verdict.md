# T-20261230-24 (M-12 + M-13 + M-14 + M-16 + M-17) 验收结论

任务编号: T-20261230-24
验收者: lead
验收日期: 2026-12-30
基线提交: 53322cc

[PASS] 接受

## 复核依据

- [读码] cache-policy.js: planTrim 不限模式仍扫描桶返回真实 total (need/freeable/victims 空, limit null); effectiveCapLimit(undefined) 按未传参处理.
- [读码] server.js: sweepCacheTmps subs 匹配与 clearCache subs 分支均处理 .vtt.tmp/.json.tmp; thumb-service cacheStat 增加 subTmpFiles/subTmpBytes; PLAY_CONCURRENCY 夹到 [1,16] 整数, 非法回退 1.
- [读码] thumb.js: failKey 含源文件 size|mtimeMs; mkv-parse.js mkvFindTracks 声明越界时按窗口结尾截断遍历, 子元素头越界提前停.
- [实测] 独立复跑: cachepolicy 130/0, trimplan 71/0, q06routes 1074/0, thumbservice 59/0, cachecheck 100/0, capcheck 123/0, mkvread 30/0, mkvfuzz 12/0, channels 12/0, playservice 74/0, admsec 287/0, fwlint 1092 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 不限模式 planTrim 多一次目录扫描 (仅 disk 拒绝路径).
- clearCache 的 subs .tmp 不计入 removed/freed; 前端未展示 subTmpFiles 字段.
- 未跑完整 --iso 全量门禁.
