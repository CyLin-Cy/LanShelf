任务编号: T-20261230-22
当前状态: passed
当前负责人: lead
已完成的交付:
- src/routes/list.js: D-11 kind 规范为空串/image/video, body 与缓存键/ETag 一致.
- server.js: D-12 LIST_CACHE_TTL_MS/LIST_CACHE_MAX 非法 env 回退默认 60000/200.
- src/route-table.js: D-14 allowed() 合并同路径方法并去重.
- src/routes/roots.js: D-16 锁内改名校验与最终全表重名校验.
- src/routes/users.js: D-17 删号后清理 userPerms 失败回 500 perm-cleanup-failed 并可感知.
- test/q06routes.mjs 1063/0, test/q08methods.mjs 116/0, test/rootsconcurrency.mjs 42/0.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- D-17 前端未适配 500 提示; 未跑完整 --iso 门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
