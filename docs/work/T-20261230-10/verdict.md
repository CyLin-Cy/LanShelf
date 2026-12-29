# T-20261230-10 (A-05) 验收结论

任务编号: T-20261230-10
验收者: lead
验收日期: 2026-12-30
基线提交: 8749a4b (开工时 HEAD)

[PASS] 接受

## 复核依据

- [读码] server.js handleContentLogin: 凭据失败 401 写 adminAudit action='login' ok:false status:401 target=trim 登录名 reason='bad-credentials'; 成功 200 写 action='login' ok:true status:200 user/target=rec.name; 不含密码.
- [读码] src/routes/logout.js: dropContentSession 前经 contentSessionFrom 取当前会话 user, 清 Cookie 后写 action='logout' target=user; preAuth 分派注入 adminAudit/clientIp/contentSessionFrom, 保留 403/清 Cookie/200 行为.
- [读码] src/routes/play-status.js: 仅 startRoute (POST /api/play/start) 的 native/refused/正常三个 200 出口写显式 action='play/start' target=rel user via='content', 并置 req.__auditDetail; GET /api/play/status 不写.
- [读码] src/routes/play-cancel.js: 200 出口写 action='play/cancel' target=rel user via='content', 置 req.__auditDetail 防止管理员越权路径被通用钩子重复记录; 403/400/404 不写.
- [读码] play-ack 未改且不审计; AUDIT_ACT 删除 play/ack 并注明 ack 不审计, 新增 play/start 与 users.set/role/delete 标签.
- [读码] sendJson 通用钩子 action=auditReq.__auditAction||路径, target=auditReq.__auditTarget||''; users.js 设置 __auditAction='users.'+(set|role|delete) 与 __auditTarget=name; mainRouteTable 注入 adminAudit/clientIp.
- [实测] 独立复跑 node test/auditcover.mjs: 25 通过 / 0 失败; 真实隔离实例产生 login 成功/失败, logout, play/start, play/cancel 审计行且 target/user 正确; ack 前后行数不变无 play/ack; 审计全文无口令与 fb-sid.
- [实测] 独立复跑 node test/q06routes.mjs 1037/0, node test/q08methods.mjs 116/0, node test/q04privacy.mjs 51/0, node test/admsec.mjs 278/0, npm test quick 10/10, npm run check:doc 6/6. 实施者另复跑 q07behavior 152/0, playcancel 20/0, transcodecheck 144/0, admcheck 67/0, q08reliability 29/0, 记录见 report.md.

## 附注 (不阻塞接受)

- 内容登录失败每次 401 都写一条 login 审计 (受既有 auth 退避/限流约束); 审计写入走 adminAudit best-effort 语义, 失败时按原日志/健康计数处理.
- POST /api/play/start 在 native 直出或已有结论 (settled) 时也记一条 play/start (reason 可区分); 表示收到启动请求, 不代表新起转封装.
- ack 不审计为已批准策略, 后续新增写接口需在 AUDIT_ACT/路由中显式选择是否审计.
