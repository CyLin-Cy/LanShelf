任务编号: T-20261230-12
当前状态: passed
当前负责人: w3-fix12b / lead 补测试验收
已完成的交付:
- src/routes/roots.js: coverOf 按 (路径, 显示名) 成对比较, 根改名触发重建.
- src/search-service.js: rootsCoveredByIndex 成对比较 (旧 sidecar 兼容回退); startSearchScan 按 key 去重计数与类型迁移; 每根成败跟踪, 部分失败保留旧条目并排除覆盖元数据; 全根失败不替换内存不删盘并记 scan.error.
- test/q06routes.mjs: 更新 3 条旧口径断言.
- test/searchservice.mjs: 更新 1 条旧断言 + 新增 T12 19 条 (135 通过).
- test/searchidxasync.mjs: 新增场景 12 真实 server 根改名重建 (156 通过).
- report.md, verdict.md: 已落盘.
未解决事项:
- 根内任一 readdir 失败按整根失败回退 (保守取舍).
- 无旧索引可读时部分失败无法回填失败根旧条目.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交; 随后派发 T15.
最后更新时间: 2026-12-30
