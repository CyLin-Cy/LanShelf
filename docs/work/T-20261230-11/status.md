任务编号: T-20261230-11
当前状态: passed
当前负责人: w3-fix11
已完成的交付:
- src/search-service.js: sidecar rootPaths 读写往返; tried/triedEpoch 载入失败态; searchIdxFresh savedAt=0 判不新鲜; 载入补写不冒充当前配置.
- server.js: 旧索引无 sidecar 启动失败分支不再置 loaded=true, 改设 tried/triedEpoch 后 log + startSearchScan.
- test/searchservice.mjs: 116 通过 (90 新增/更新).
- test/searchidxasync.mjs: 146 通过 (含场景 9/10/11 真实 server).
- report.md, verdict.md: 已落盘.
未解决事项:
- 根改名触发重建归 T12 (D-04).
- tried 依赖 epoch 递增; 新增绕过服务重置 loaded/idx 的调用点需同步复位.
- 未运行完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交; 随后派发 T12.
最后更新时间: 2026-12-30
