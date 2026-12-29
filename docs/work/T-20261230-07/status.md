任务编号: T-20261230-07
当前状态: passed
当前负责人: w2-fix07
已完成的交付:
- src/routes/searchcfg.js: requireAdmin 判定 isAdmin; 仅 admin+search 权限允许 ?probe=1; rootsFor(c.user) 过滤根; 非管理员隐藏 file/indexFile/scanError/lastQuery 并过滤 indexRoots.
- test/q06routes.mjs: mkSc 新增身份 mock, 更新旧断言并新增 A-01 四组用例 (1005/0).
- test/admsec.mjs: 第 14 节真实 HTTP 对照 13 条 (262/0).
- report.md, verdict.md: 已落盘.
未解决事项:
- status.everything.error 未额外脱敏 (不在验收字段).
- GET 仍为 content 登录, 非敏感运行指标保留.
下一步: lead 验收 [PASS], 随 P2 安全批次提交.
最后更新时间: 2026-12-30
