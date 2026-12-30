任务编号: T-20261230-19
当前状态: passed
当前负责人: lead
已完成的交付:
- src/session-store.js: 新增并导出 applyAdminTtl (新时限应用到全部在线管理会话, 空闲超新 idle 立即撤销并审计 session.drop target=ttl-changed, 其余重置计时起点).
- src/routes/admin-config.js: 时限字段变化写盘成功后调用 applyAdminTtl; permTarget 完整匹配账号, permTargetDisplay 截 20 仅供 permLog/adminCfgDiff 展示.
- server.js: requireAdminInner 对回环来源有效 admin-session 放行 (保留 hostAllowed/非跨站与 remoteEnabled 闸); 注入 applyAdminTtl.
- test/sessionstore.mjs 139/0, test/q06routes.mjs 1058/0, test/admsec.mjs 287/0 新增用例.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 时限变更重置存活会话 created/last 属约定口径 (续期一次).
- 长账号名展示仍截 20, 匹配用完整值.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
