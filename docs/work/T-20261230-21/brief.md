# T-20261230-21 (D-09 + D-10 + D-18 + D-19): 搜索命中快照, 重建去重, 世代错误隔离, 写盘快照

任务编号: T-20261230-21
目标: 修复审查结论 D-09, D-10, D-18, D-19.
- D-09: /api/search 的 idxSnapshot 在 searchIndexed 返回后才采集, 不是命中来源表; 期间索引被替换时失败命中会从新索引误删.
- D-10: reindexSearch 未清 scanDirty, 扫描期间点重建会连扫两遍.
- D-18: startSearchScan 的 catch 在世代校验之前写 S.scan.error, 旧扫描链异常可污染新扫描状态.
- D-19: saveSearchIdx 异步写盘期间遍历活 Map, 并发 idxNoteDir 可修改同一 Map, 盘上索引与内存/计数可能不一致.
允许修改的文件: src/routes/search.js, src/search-service.js, test/q06routes.mjs, test/searchservice.mjs, docs/work/T-20261230-21/.
只读范围: src/search-index.js, server.js.
明确排除的事项: 不改索引格式; 不改扫描/搜索匹配排序规则; 不提交 (由 lead 验收提交).
验收标准:
1. D-09: search 路由在 searchIndexed 调用前捕获 idxSnapshot, 失败命中仅当当前 searchIdx 仍为快照时删除.
2. D-10: reindexSearch 清 scanDirty 后启动新链, 新链完成后不自动补扫第二遍.
3. D-18: 扫描 catch 先检查 myGen === S.scanGen, 旧链异常不写新状态/日志.
4. D-19: saveSearchIdx 写盘使用 new Map(S.idx) 与 files/dirs 快照; idxNoteDir 在 await 后检查 S.idx/S.scan 引用未变化才继续.
检查命令: node --check 改动文件; node test/searchservice.mjs; node test/q06routes.mjs; node test/searchidxasync.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 833bc46 (T19 完成)
