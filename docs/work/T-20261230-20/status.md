任务编号: T-20261230-20
当前状态: passed
当前负责人: lead
已完成的交付:
- server.js: A-07 adminAudit 返回 true/false 并供 adminAuditStrict 与 sendJson 钩子按本次结果判定; A-09 noteAuthFail/noteAdminFail 返回结果且内容登录与 Basic 路径满表降级 429; A-13 Host 归一化保留裸 IPv6, handle URL base 补方括号.
- src/routes/admin-login.js: 管理登录失败且退避表满未登记 -> 429 wait (审计照写); mock undefined 保持 401.
- src/routes/users.js, roots.js, covers.js: 405 经 sendMethodNotAllowed 带 Allow: GET, POST, 原文案不变.
- src/routes/browseopts.js: methods 收窄 GET,HEAD,POST, 其它方法 405 + Allow, GET/HEAD 只读.
- src/routes/play-done.js: methods 收窄 GET,HEAD,POST, 仅 POST 可 ack=1, GET/HEAD ack 回 405 + Allow 不改状态.
- test/q06routes.mjs 1053/0, test/q01trust.mjs 37/0: 方法/Allow/ack 限制/满表 429/裸 IPv6 Host 与源码断言.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 满表降级时本次校验成本仍发生; Basic 路径满表 429 持续到条目过期.
- 未改 covers methods ['*'] 与 users/roots opt-in 405 策略.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
