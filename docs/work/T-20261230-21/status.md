任务编号: T-20261230-21
当前状态: passed
当前负责人: lead
已完成的交付:
- src/routes/search.js: D-09 命中查询前捕获 idxSnapshot.
- src/search-service.js: D-10 reindex 清 scanDirty; D-18 catch 先验世代; D-19 写盘 Map/计数快照且 idxNoteDir await 后校验在线引用.
- test/q06routes.mjs 1059/0, test/searchservice.mjs 143/0, test/searchidxasync.mjs 156/0.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 并发活表修改需后续保存落盘.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
