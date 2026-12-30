# T-20261230-11 (D-02 + D-03): 索引 sidecar rootPaths 与载入失败态/新鲜度

任务编号: T-20261230-11
目标: 修复审查结论 D-02 与 D-03.
- D-02: writeIdxSidecar 写 rootPaths, 但 readIdxSidecar 不返回该字段, readIdxMeta 的 side.rootPaths||[] 恒空, 重启后 scanRootPaths 恒空, 路径级根覆盖校验永远退回显示名比较.
- D-03: ensureSearchIdxLoaded 载入失败时 `if(!ok) S.loaded=true`, 把失败伪装成 loaded; 后续 idxNoteDir 会把浏览过的目录增量写进空 S.idx, searchIndexed 也只查空表; 载入失败后缺少重试/状态区分; searchIdxFresh 在 files>0 且 savedAt==0 时返回 true, 把没有落盘/年龄未知的索引当新鲜.
背景摘要: 审查结论 D-02/D-03 [P2][数据/搜索]. src/search-service.js readIdxSidecar (43-57), writeIdxSidecar (59-78), readIdxMeta (80-101), applyIdxMeta (103-115), ensureSearchIdxLoaded (185-197), idxNoteDir (199+), searchIdxFresh (484-497), startSearchScan 收尾/abort/reindex/delete (411-460,516-535). 测试 test/searchservice.mjs 与 test/searchidxasync.mjs.
允许修改的文件: src/search-service.js, server.js (仅旧索引无 sidecar 启动失败分支的 tried/loaded 修复与必要注释), test/searchservice.mjs, test/searchidxasync.mjs, docs/work/T-20261230-11/.
只读范围: src/search-index.js, src/routes/search.js, src/routes/searchcfg.js, server.js, docs/current/.
明确排除的事项: 不改扫描语义/junction/计数 (T12/T21/T23); 不改 server.js 或其它文件; 不提交.
已知候选事实:
- [读码] readIdxSidecar 返回 files/dirs/limit/hit/roots/scanMs, 无 rootPaths; readIdxMeta 读 side.rootPaths||[] -> 恒空.
- [读码] ensureSearchIdxLoaded: `if (S.loaded) return S.idx; ... if (epoch !== S.epoch) return S.idx; if (!ok) S.loaded = true;`.
- [读码] state 初值: idx/loaded/epoch/loadPromise/loadEpoch/scan 等, 无 tried.
- [读码] searchIdxFresh: running -> savedAt>0; !files -> false; !savedAt -> true; !rootsCoveredByIndex -> false; staleHours...
- [读码] test/searchservice.mjs 目前断言: readIdxMeta rootPaths.length===0 (受 bug 影响); 无索引时 ensure 置 loaded=true; files>0 savedAt=0 -> fresh true. 这些断言需随修复更新.
- [读码] searchidxasync.mjs 为真实 server 集成, 启动有 sidecar 时 indexLoaded=false, 可加 rootPaths 往返/根路径覆盖验证.
验收标准:
1. D-02: readIdxSidecar 解析并返回 rootPaths (Array.isArray(j.rootPaths) ? map String : []), 旧 sidecar 缺字段回退 []; readIdxMeta 返回 rootPaths; applyIdxMeta 写入 S.scan.scanRootPaths; writeIdxSidecar 写出的 rootPaths 经 readIdxMeta/new service 重启后能还原; rootsCoveredByIndex 用真实根路径比较 (同名不同路径能判不覆盖, 同路径能判覆盖).
2. D-03 载入失败态: state 增加 tried (初值 false). ensureSearchIdxLoaded 在 loaded 或 tried 时直接返回 S.idx; 载入失败时不得置 loaded=true, 只置 tried=true 并记录日志; 失败后 idxNoteDir 因 loaded=false 不写入任何条目; 搜索继续返回空结果但不产生残索引. 载入成功后 loaded=true; reindexSearch/deleteSearchIdx/abortSearchScan 重置 loaded=false 且 tried=false; startSearchScan 收尾成功 loaded=true 且 tried=false; loadSearchIdx 成功载入时 loaded=true. 确保重试/重建路径不被 tried 卡死. 追加 (lead 复核发现): server.js 旧索引无 sidecar 的启动异步分支 (main 中 `if (!ok) { if (!sSt().scan.running) { sSt().loaded = true; ... startSearchScan(); } }`) 同样在载入失败时置 loaded=true, 必须改为不置 loaded, 置 tried=true 与 triedEpoch=当前 epoch (或等价, 与 search-service 语义一致), 再记录日志并 startSearchScan; 扫描完成/epoch 变化后 tried 不阻塞恢复. 同步更新该处注释与测试/报告.
3. D-03 新鲜度: searchIdxFresh 在 savedAt==0 且有 files 时返回 false (没有可用落盘索引/年龄未知不等于新鲜); 保留 running 分支, files==0 false, roots 不覆盖 false, staleHours<=0 true, 未超时 true 等语义.
4. 测试:
   - test/searchservice.mjs: 更新旧断言 (rootPaths 期望 ['X:\\Media']; 无索引 ensure 后 loaded=false 且 tried=true, idxNoteDir 不写, 搜索空; files>0 savedAt=0 -> false); 新增: readIdxSidecar 旧格式缺 rootPaths 回退 []; sidecar rootPaths 往返后 readIdxMeta/applyIdxMeta 恢复 scanRootPaths; 同名根不同路径 rootsCoveredByIndex false; 载入失败后再次 ensure 不重复读盘 (tried 生效); 重新 reindex/abort/delete/扫描完成后 tried 重置且可恢复.
   - test/searchidxasync.mjs: 如适合, 增加真实 server 重启带 sidecar rootPaths 的状态/覆盖断言; 若只需单元覆盖, 保证既有 104 断言仍过.
5. 运行 node --check src/search-service.js; node test/searchservice.mjs; node test/searchidxasync.mjs; node test/q06routes.mjs; npm run check:doc; npm test. 记录真实输出. 报告使用 ASCII 标点.
检查命令: 同上.
证据要求: report.md 记改动摘要, sidecar 字段/状态迁移表, 复现与断言, 测试输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: da2dd89
