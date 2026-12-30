# T-20261230-20 (A-07 + A-09 + A-10 + A-13): 审计返回值判定, 满表降级 429, 405 Allow, IPv6 Host 归一化

任务编号: T-20261230-20
目标: 修复审查结论 A-07, A-09, A-10, A-13.
- A-07: adminAuditStrict 与通用审计钩子用全局 auditHealth.writeFails 差值判定本次写失败, 重试队列 flush 失败会误判 500 并补写 audit-failed.
- A-09: 退避表满时 createBackoffMap.note() 返回 false 但调用方全部忽略, 新 IP/用户名不再被限速.
- A-10: users/roots/covers 405 缺 Allow; browseopts methods ['*'] 让 DELETE/PUT 等 200 读配置; play-done GET ack=1 会改状态; 与 Q-08 sendMethodNotAllowed 口径不一致.
- A-13: 裸 IPv6 Host (::1) 被 /:\d+$/ 截成冒号, 白名单中的 ::1 永不匹配; 另发现 request URL 解析用 http://${Host} 对裸 IPv6 抛 Invalid URL 返回 500.
允许修改的文件: server.js, src/routes/admin-login.js, src/routes/users.js, src/routes/roots.js, src/routes/covers.js, src/routes/browseopts.js, src/routes/play-done.js, test/q01trust.mjs, test/q06routes.mjs, docs/work/T-20261230-20/.
只读范围: src/rate-limit.js, src/session-store.js, src/routes/admin-config.js.
明确排除的事项: 不改 rate-limit.js 语义; 不改 covers/users/roots 的 methods 元数据 (保留 ['*'] 或既有 opt-in, 仅补 Allow); 不改 T19 的 A-08/A-12/A-14; 不提交 (由 lead 验收提交).
验收标准:
1. adminAudit 成功返回 true, catch 返回 false; adminAuditStrict 与 sendJson 通用钩子按返回值判定, 不再用 writeFails 差值.
2. noteAuthFail/noteAdminFail 返回是否成功登记; 内容登录 (POST /api/login) 失败且未登记时回 429, Basic 校验失败且未登记时返回 reason wait (429), 管理登录失败且未登记时回 429 wait 且失败审计仍写; 超长管理用户名仍 401 不写退避表.
3. users/roots/covers 非允许方法 405 经 sendMethodNotAllowed 带 Allow: GET, POST (原文案保持 只支持 GET / POST); browseopts methods 收窄为 GET,HEAD,POST, 其它方法 405 + Allow; play-done methods 收窄为 GET,HEAD,POST, 仅 POST 可 ack=1, GET/HEAD ack=1 回 405 + Allow 且不改状态.
4. Host 归一化: [::1]:port -> [::1], host:port -> host, 裸 ::1 保留; request URL base 对裸 IPv6 补方括号; 裸 ::1 + 托盘令牌 200 viaLocal.
检查命令: node --check 各文件; node test/q06routes.mjs; node test/q01trust.mjs; node test/q08methods.mjs; node test/admsec.mjs; node test/admcheck.mjs; node test/q08reliability.mjs; node test/q08auditui.mjs; TC_PORT=8827 node test/transcodecheck.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 8bd1738 (T25 完成)
