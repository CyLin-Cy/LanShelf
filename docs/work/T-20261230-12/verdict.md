# T-20261230-12 (D-04 + D-05 + D-06) 验收结论

任务编号: T-20261230-12
验收者: lead
验收日期: 2026-12-30
基线提交: 6949e40

[PASS] 接受

## 复核依据

- [读码] src/routes/roots.js: coverOf 按 (rootCmpKey(path), 小写显示名) 成对; 同路径改名触发 scheduleSearchRebuild 并返回 reindexing; 仅 users/覆盖/顺序变化不触发.
- [读码] src/search-service.js rootsCoveredByIndex: 新 sidecar 同时有 rootPaths 与 roots 时按 (路径, 名称) 成对比较, 改名返回 false; 仅 rootPaths 旧 sidecar 回退路径比较.
- [读码] startSearchScan: putEntry 按最终 key 去重并在类型变化时迁移 files/dirs 计数; rootState/ownerCount 跟踪每根成败与 key 归属; 部分失败撤回失败根半截结果并回填旧条目, 覆盖元数据只含成功根; 全根失败保留 S.idx 与盘上文件, 不调 saveSearchIdx, 记录 scan.error; roots 为空保持原语义.
- [实测] 独立复跑 node test/searchservice.mjs 135/0 (新增 T12 第 13 节 19 条: 基线扫描, D-04 改名覆盖 false 与旧 sidecar 回退, D-05 重复根去重计数/不触顶/类型冲突, D-06 部分失败保留旧条目与计数, 全根失败盘上字节与 mtime 不变且内存保留, 恢复后重扫成功).
- [实测] 独立复跑 node test/q06routes.mjs 1037/0 (改名触发重建断言已更新为新口径), node test/searchidxasync.mjs 156/0 (场景 12 真实 server 根改名触发重建并返回 beta/ 前缀 rel), node test/rootsconcurrency.mjs 39/0.
- [实测] node --check 两源文件 exit 0; fwlint 1045 文件零全角; doc 6/6; npm test quick 10/10.
- 说明: 子代理 w3-fix12b 因 API 429 中断, 其已落盘的 roots.js/search-service.js 实现经 lead 复核, 由 lead 补齐测试, 更新旧断言并完成验收.

## 附注 (不阻塞接受)

- 根内任一 readdir 失败按整根失败处理: 深层子目录瞬态错误会使该根本轮新结果全部丢弃并回退旧条目, 恢复后下轮重扫覆盖; 属保守安全的取舍.
- 部分失败时若内存与盘上均无可读旧索引, 失败根旧条目无法回填, 只保留成功根新结果.
- 全根失败路径由 searchservice 单测覆盖; searchidxasync 未增加真实目录不可读集成场景.
- 未跑完整 --iso 全量门禁.
