# T-20261230-15 (M-05 + M-06 + M-07): 缓存统计, 清缓存与活跃读流保护

任务编号: T-20261230-15
目标: 修复审查结论 M-05, M-06, M-07.
- M-05: src/thumb-service.js cacheStat 不识别缩略图半成品 CACHE_TMP_RE (`<sha1>.(jpg|webp).<pid>.<ts>.tmp`), 不计入统计; tmpStale 只按全局 convActive 判断, 无法区分本进程活任务留下的 tmp 与已取消/崩溃残留.
- M-06: server.js clearCache 对 play 桶无条件删除 mp4/tmp, 不检查活跃转封装/活跃读流; 前端文案称跳过活跃任务. 需避免清掉正在写/正在播的缓存.
- M-07: src/cache-policy.js planTrim 只靠 5 分钟 mtime 保护, 长片整段读取期间可能被 trim; applyTrim rm 前不再复查. 按已批准决策: serveRaw 维护活跃读流引用计数 (activeReads Map abs->count), 流 close/error 与 res close 递减; cachePolicy 注入 isActiveRead(abs); planTrim 排除活跃项, applyTrim rm 前再查一次; 覆盖所有缓存类 (trim/clear 不得删除活跃读流文件).
背景摘要: 审查结论 M-05/M-06/M-07 [P2][媒体/缓存]. server.js: CACHE_TMP_RE/CACHE_PLAY_TMP_RE (约 5757-5771), clearCache (约 5906-5970), sweepCacheTmps (约 6039-6064), serveRaw (约 8218-8285), cachePolicy/createCachePolicy 注入 (约 5048-5055); src/thumb-service.js cacheStat (约 74-163); src/cache-policy.js planTrim/applyTrim (134-175), createCachePolicy deps (58-72); src/routes/thumbcache-post.js clear action (50-79).
允许修改的文件: src/thumb-service.js, src/cache-policy.js, server.js, test/thumbservice.mjs, test/cachepolicy.mjs, test/trimplan.mjs, test/admit.mjs, test/cachecheck.mjs, test/q06routes.mjs (仅当 injected ctx 文本断言需同步), test/activecache.mjs (新建, 可选), test/runall.mjs (如新增套件登记), docs/work/T-20261230-15/.
只读范围: src/routes/thumbcache-post.js, test/transcodecheck.mjs, test/setcheck.mjs, docs/current/.
明确排除的事项: 不改 unlimited/disk 计划上限口径 (M-12 在 T24); 不改字幕 .tmp 纳入 sweep/stat (M-13 在 T24); 不改 clearCache 对 .meta 的计数口径; 不改前端文案; 不提交.
已知候选事实:
- [读码] thumb-service cacheStat 仅识别 CACHE_NAME_RE/CACHE_META_RE/CACHE_PLAY_RE/CACHE_PLAY_TMP_RE; paths[i].kind 有 img/vid/meta/play/playTmp; tmpStale: `pid !== process.pid || !convActive` (convActive=taskRegistry.countActiveConversions()).
- [读码] 既有 thumbservice 断言: 非本进程 playTmp 计 stale; convActive=1 时本进程 pid playTmp 不计 stale; 其它 pid 仍 stale; 字段 playTmpFiles/playTmpBytes/tmpStaleFiles/tmpStaleBytes/convActive 被 setcheck/q06routes 使用 (tmpStale* 当前只统计 playTmp).
- [读码] clearCache(root, scope): wipe 对 playRoot 匹配 CACHE_PLAY_RE||CACHE_PLAY_TMP_RE, 直接 rm; 无活跃检查. thumbcache-post clear 调 clearCache(target,scope) 后返回 removed/freed/... 并广播.
- [读码] serveRaw(req,res,abs,download): statSync, ETag/304, Range, writeHead, HEAD/0字节直接 end; 否则 createReadStream(abs,{start,end}), stream.on('error',()=>res.destroy()), res.on('close',()=>stream.destroy()), stream.pipe(res).
- [读码] cachePolicy 由 createCachePolicy({getThumbCfg, cacheFreeBytes, eachCacheFile, log, invalidateCacheStat, playCacheMax}) 创建于 server.js 顶部 (约 5048); planTrim(root,needBytes,limitIn) 收集 CACHE_PLAY_RE 文件, `now - f.mtime < 5*60*1000` 计 blocked 跳过; applyTrim(plan) 遍历 victims 直接 rm; trimPlayCache/admitPlay 调用 planTrim; convertPlayable 先 trimPlayCache 后 planTrim 复查 need>0.
- [读码] test/trimplan.mjs, test/admit.mjs, test/cachepolicy.mjs 以沙箱桩创建 policy (sliceFn 或 require src/cache-policy.js), 可能未提供 isActiveRead; 新依赖必须可选 (默认 ()=>false) 以兼容既有测试.
验收标准:
1. M-05: cacheStat 识别并统计缩略图半成品 (CACHE_TMP_RE, 位于 img/vid 桶或缓存根下的 `<sha1>.(jpg|webp).<pid>.<ts>.tmp`): 新增字段 (例如 thumbTmpFiles/thumbTmpBytes/thumbTmpStaleFiles/thumbTmpStaleBytes) 且不混入 imgFiles/vidFiles/playTmpFiles/tmpStale* (保持 tmpStale* 仅 playTmp 的既有口径与既有断言). thumbTmp stale 判据至少: 文件名 pid != process.pid 必 stale; 本进程 pid 则结合年龄 (例如 mtime 超过合理阈值, 可注入 staleMs 便于测试) 或缺活跃生成任务判 stale/active; 在 report 写清判据. playTmp stale 保持既有: pid != process.pid 或 !convActive 计 stale; convActive>0 时本进程 pid 不计 stale (既有 tests 保持通过).
2. M-06: clearCache 在删除 play 桶文件时有活跃保护: 若 scope 包含 play (all/play/video), 不删除 (a) 正在被活跃转封装任务使用的 play 产物/临时文件 (taskRegistry / playAbort 等可用信息, 或用 isActiveRead 保护正在播的文件 + countActiveConversions()>0 时的保守策略); 被跳过的文件计入 skipped 类字段 (例如 removedSkipped/keptActive), 不混进 removed. 可选: 若活跃任务使清理无法完成, 返回可识别字段而不是删光; 不要求改为 409, 但必须保证活跃读流/活跃任务的文件不被删, 且响应仍 200 并如实报告跳过数量 (thumbcache-post 的日志/返回可继续读取 r 字段; 若需在返回体加字段, 可在 thumbcache-post 透传, 属允许文件范围不对 -- thumbcache-post 不在允许列表, 因此保持返回体字段兼容, 新增字段只放 clearCache 返回值, thumbcache-post 仍只读取既有字段, 跳过数量写入 r 字段与日志可选). 至少: 活跃读流文件不被 clearCache 删除; 无活跃时行为与原来一致 (removed/freed/removedTmp/removedPlay 计数与 tests 期望保持).
3. M-07: 在 server.js 顶层定义活跃读流计数结构 (如 activeRawReads = new Map(), 支持引用计数) 与 isActiveRead(abs) (路径规范化/大小写无关), 注入 createCachePolicy({ ..., isActiveRead }); serveRaw 在真正开始读取 (非 HEAD, 非 0 字节, 已写头并创建 readStream) 前 increment(abs), 在 stream close/error 与 res close 时 decrement (幂等, 次数一致, 不泄漏); 304/HEAD/0 字节/404/400 不进入计数.
4. cache-policy: planTrim 排除 isActiveRead(f.p) 为真的文件 (计入 blocked 或单独 active 计数, 不分给 victims), applyTrim 删除每个 victim 前再次检查 isActiveRead, 活跃则跳过并计 skipped (需保证 plan 对象/函数签名兼容既有调用); trimPlayCache/admitPlay/convertPlayable 行为一致; 不活跃旧产物仍按 mtime 被删. 需支持 isActiveRead 缺省 (未注入/非函数 → ()=>false).
5. 测试:
   - test/thumbservice.mjs: 新增缩略图 CACHE_TMP_RE 半成品统计与 stale 断言 (异 pid 必 stale; 本进程 pid 新旧年龄阈值区分; 不污染 imgFiles/tmpStale 等既有字段); 既有断言保持.
   - test/cachepolicy.mjs / test/trimplan.mjs / test/admit.mjs: 至少一处新增 isActiveRead 注入测试: mtime 很旧但 active 的文件不进 victims (blocked/active 计数), 关闭 active 后可被选为 victim; applyTrim 前再次检查 (构造 plan 后把文件标为 active, applyTrim 跳过它并计 skipped); 未注入 isActiveRead 时行为与原测试一致.
   - test/cachecheck.mjs 或新建 test/activecache.mjs: 真实 HTTP/文件级验证 M-07 与 M-06: 起隔离 server (或切片 serveRaw + 真实 fs) 对一个 play 缓存文件开一个慢速/暂停读取 (Range 读一部分不关), 使 mtime 改老 (>5 分钟) 后调用 trim/clearCache, 断言文件仍存在; 关闭流后再次 trim/clearCache 文件被清; 不活跃旧文件仍被清. 若完整 server 较重, 可用切片 serveRaw + 直接注入 deps 测试 activeReads Map; 至少断言引用计数 increment/decrement 与 isActiveRead 状态, 且 clearCache 不删活跃读文件. 新套件登记 test/runall.mjs (base:false, 非 quick).
   - test/q06routes.mjs: 如 server 注入文本断言 (createCachePolicy 参数/清理函数引用) 需要同步更新, 仅改相关断言; 否则不动.
6. 运行 node --check server.js; node --check src/cache-policy.js; node --check src/thumb-service.js; node test/thumbservice.mjs; node test/cachepolicy.mjs; node test/trimplan.mjs; node test/admit.mjs; node test/cachecheck.mjs; node test/q06routes.mjs; 新测试; node test/runall.mjs --iso --only=... 或相应隔离; npm run check:doc; npm test. 报告/测试 ASCII 标点; 不要用 PowerShell Set-Content 产生 BOM.
检查命令: 同上.
证据要求: report.md 记改动摘要, stale/跳过/引用计数口径, 复现与断言, 真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 90e5646 (T13 完成; 需等 T14 提交后再派发, 避免 server.js/thumb-service.js 写冲突)
