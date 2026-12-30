# T-20261230-21 (D-09 + D-10 + D-18 + D-19) 验收结论

任务编号: T-20261230-21
验收者: lead
验收日期: 2026-12-30
基线提交: 833bc46

[PASS] 接受

## 复核依据

- [读码] search.js: idxSnapshot 在 searchIndexed 调用前捕获, 删除仍受当前表引用相等保护.
- [读码] search-service.js: reindexSearch 清 scanDirty; step catch 先验世代再写 error; saveSearchIdx 使用 Map 与 files/dirs 快照; idxNoteDir await 后校验 S.idx/S.scan 引用.
- [实测] searchservice 143/0, q06routes 1059/0, searchidxasync 156/0, fwlint 零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 并发活表修改不会合并进正在写的快照文件, 需后续保存落盘.
- 未跑完整 --iso 全量门禁.
