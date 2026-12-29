任务编号: T-20261230-08
当前状态: passed
当前负责人: w2-fix08
已完成的交付:
- server.js: ADMIN_NAME_MAX=64, normAdminName/rateLimitName, 限速/挑战/登录/诱饵归一化与长度上限, 公开认证路由注入.
- src/routes/admin-challenge.js, admin-login.js: trim 后传参, 审计 user 有界截断, 超长登录 401 不写退避表.
- src/session-store.js: ADMIN_CHALLENGE_PER_IP=20, 每 IP 活跃挑战上限与过期清扫.
- test/sessionstore.mjs, test/q06routes.mjs, test/admsec.mjs: 新增归一化/长度/每 IP 限流回归.
- report.md, verdict.md: 已落盘.
未解决事项:
- NAT 共享 IP 可能短暂 429; 429 请求仍执行 adminSweep 后返回.
- 超长用户名请求仍写一条有界审计记录.
- 合法账号名 >64 字符将无法管理登录 (预期行为).
- parts.json counts WARN (不在写范围).
下一步: lead 验收 [PASS], 随 P2 安全批次提交.
最后更新时间: 2026-12-30
