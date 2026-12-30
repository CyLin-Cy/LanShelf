# T-20261230-24 (M-12 + M-13 + M-14 + M-16 + M-17): 不限模式占用统计, 字幕半成品纳入清理, 缩略图负缓存键加源戳, 并发数夹取, MKV 截断遍历

任务编号: T-20261230-24
目标: 修复审查结论 M-12, M-13, M-14, M-16, M-17.
- M-12: 不限模式下 disk 拒绝的 playBytes/total 恒为 0 (planTrim 缺省 limit 走 unlimited 早退); effectiveCapLimit(undefined) 显式传参把 free 当 undefined 算出 NaN.
- M-13: subs 目录 writeFileAtomic 固定 .tmp 形态残留不在 sweepCacheTmps/clearCache/cacheStat 处理路径, 强杀进程留孤儿.
- M-14: 缩略图失败负缓存键仅 abs|size|kind|videoSecond, 源文件替换/修复后仍被拦 10 分钟.
- M-16: PLAY_CONCURRENCY 无范围校验, 设为 0/负数使转封装队列永久停滞.
- M-17: mkvFindTracks 对已知长度超出 8MB 窗口的 Segment 直接返回 null, 大 MKV 回退字节扫描.
允许修改的文件: src/cache-policy.js, server.js, src/routes/thumb.js, src/mkv-parse.js, src/thumb-service.js, test/cachepolicy.mjs, test/trimplan.mjs, test/q06routes.mjs, test/thumbservice.mjs, docs/work/T-20261230-24/.
只读范围: src/config-store.js, src/task-registry.js.
明确排除的事项: 不改 thumbcache/playcfg 的管理员路径动作; 不改 listRecursive 权限语义; 不改 M-15/M-18/M-19 (已在 T25 完成); 不提交 (由 lead 验收提交).
验收标准:
1. M-12: planTrim 在 unlimited/非有限/<=0 上限时仍扫描桶并返回真实 total (need/freeable/victims 为空, limit null); effectiveCapLimit(undefined) 按未传参处理不产生 NaN.
2. M-13: sweepCacheTmps 的 subs 匹配与 clearCache 的 subs 分支纳入 <name>.vtt.tmp/<name>.json.tmp; thumb-service cacheStat 增加 subTmpFiles/subTmpBytes 统计; 正常 vtt/json 清理语义不变.
3. M-14: thumb 路由负缓存键包含源文件 size 与 mtime (fsp.stat 失败用 nostat), 源文件替换后旧负缓存不再命中.
4. M-16: PLAY_CONCURRENCY 夹到 [1,16] 整数; 空串/非数字/0/负数/Infinity 回退 1; 小数向下取整.
5. M-17: mkvFindTracks 对声明长度越界的 Segment 按窗口结尾截断遍历, 子元素头越界即停, 不再一律返回 null; 非 Segment 顶层元素越界仍返回 null; mkvread/mkvfuzz 全绿.
检查命令: node --check 改动文件; node test/cachepolicy.mjs; node test/trimplan.mjs; node test/q06routes.mjs; node test/thumbservice.mjs; node test/cachecheck.mjs; node test/capcheck.mjs; node test/mkvread.mjs; node test/mkvfuzz.mjs; node test/channels.mjs; node test/playservice.mjs; node test/admsec.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 53322cc (T23 完成)
