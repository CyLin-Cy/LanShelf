任务编号: T-20261230-10
当前状态: passed
当前负责人: w2-fix10
已完成的交付:
- server.js: 内容登录成功/失败审计; 通用钩子支持 __auditAction/__auditTarget; AUDIT_ACT 增删与 play/ack 不审计说明.
- src/routes/logout.js, play-status.js, play-cancel.js, users.js: 登出/play start/play cancel/users 动作审计接线.
- test/auditcover.mjs: 新增真实隔离 HTTP 审计覆盖套件 25/0; test/runall.mjs 登记.
- test/q06routes.mjs: 补 1037 断言 (含审计接线/动作/target).
- report.md, verdict.md: 已落盘.
未解决事项:
- 登录失败每次写审计 (受 auth 退避约束).
- play/start 在 native/settled 时也记录请求, 不代表新起任务.
下一步: lead 验收 [PASS], 随 P2 安全批次提交.
最后更新时间: 2026-12-30
