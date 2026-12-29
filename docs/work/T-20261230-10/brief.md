# T-20261230-10 (A-05): 内容登录/登出与 play start/cancel 审计缺口

任务编号: T-20261230-10
目标: 修复审查结论 A-05. AUDIT_ACT 含 login/logout/play/ack/play/cancel 但无生产者; 内容用户调 play ack/cancel/start 无 __adm, 通用钩子不记录; 通用钩子也缺 target (users 改密/删号/授权只记 action=users). 按已批准策略: 记内容登录/登出, play start, play cancel; 不记 play ack; 通用钩子补 target (users 动作记目标账号与动作); 清理/注明 AUDIT_ACT 中不生产的标签.
背景摘要: 审查结论 A-05 [P2][审计缺口]. server.js AUDIT_ACT 约 2950-2971, handleContentLogin 约 8621-8647, sendJson 通用钩子约 8274-8298; src/routes/logout.js, play-status.js (含 startRoute), play-cancel.js, play-ack.js; preAuthRouteTable/mainRouteTable 分派注入上下文 (约 8732-8740, 8809-8860).
允许修改的文件: server.js, src/routes/logout.js, src/routes/play-status.js, src/routes/play-cancel.js, src/routes/users.js, test/admsec.mjs, test/q06routes.mjs, test/auditcover.mjs (可新建), test/runall.mjs, docs/work/T-20261230-10/.
只读范围: src/routes/play-ack.js, src/routes/login.js, test/q08auditui.mjs, test/q04privacy.mjs, docs/current/.
明确排除的事项: 不记 play ack (POST /api/play/ack 无审计行); 不记只读 GET/HEAD; 不改审计日志格式/字段白名单 max/脱敏规则; 不改播放状态机语义; 不提交.
已知候选事实:
- [读码] adminAudit 清洗并写 {ts,ip,user,via,action,target,reason,ok,status}; auditFmt 对 target 截 200 展示.
- [读码] sendJson 通用钩子条件: res.__req, POST/DELETE, /api/ 且非 /api/admin/, auditReq.__adm.ok 真, !__auditDetail; rec action=auditPath.slice(5), 无 target.
- [读码] handleContentLogin 成功/失败直接 sendJson, 无 adminAudit; preAuth login 路由无 __adm.
- [读码] logout.js 只 dropContentSession / 清 Cookie / 200; preAuth 上下文未注入 adminAudit/contentSessionFrom/clientIp.
- [读码] play-status.js startRoute (POST /api/play/start) 成功/native/refused 各 return c.sendJson; 无审计.
- [读码] play-cancel.js 成功 cancel 后 return c.sendJson; 当管理员越权取消时内部 requireAdmin 会置 req.__adm, 通用钩子可能写一条无 target 的 play/cancel.
- [读码] play-ack.js 无显式审计; 内容用户无 __adm, 通用钩子不触发; 必须保持不审计.
- [读码] AUDIT_ACT 含 login/logout/play/ack/play/cancel; 无 play/start; 通用 users 仅 action=users.
- [读码] users.js action 取 set(默认)/role/delete; name = String(body.name||'').trim().
验收标准:
1. 内容登录: handleContentLogin 成功写 adminAudit action='login', ok:true, status:200, user=rec.name, target=rec.name, ip; 凭据错误(401) 写 action='login', ok:false, status:401, target=登录名(trim 后) 与 reason (如 bad-credentials); 其它 400/429 可不写. 不泄露密码.
2. 内容登出: logout.js 在 dropContentSession 前用 contentSessionFrom 取当前内容会话 user; 成功后写 adminAudit action='logout', ok:true, status:200, target=该 user (无会话时 target='' 仍可记录), ip; 通过 preAuthRouteTable 上下文注入 adminAudit/clientIp/contentSessionFrom.
3. play start: POST /api/play/start (startTask=true) 的每个 200 出口 (native / refused / 正常返回) 写一条显式审计 action='play/start', target=请求 rel, ok=(非 refused), status=200, reason 可选 (native/refused:reason/kind), user=内容用户, via='content', ip; 设置 req.__auditDetail=true 防重复. 仅 startRoute 记录, GET /api/play/status 不记录.
4. play cancel: POST /api/play/cancel 在成功取消/状态查询 200 出口写 action='play/cancel', target=rel, ok:true, status:200, reason 可含 stopped/kind, user/ip; 设置 req.__auditDetail=true 防止管理员越权路径被通用钩子重复记录. 无任务 (stopped:false) 也可记录一次; 403/404 不新增审计.
5. play ack: 不添加任何审计; 不改变其行为. 测试断言 POST /api/play/ack 后审计文件无 action='play/ack' 新行 (且 AUDIT_ACT 删除该键或注明不生产; 建议删除 'play/ack' 并加注释 "ack 不审计").
6. 通用钩子补 target/action 扩展: sendJson 的 rec 使用 auditReq.__auditAction || auditPath.slice(5), target=auditReq.__auditTarget || ''. users.js 在 action/name 解析后设置 req.__auditAction='users.'+action, req.__auditTarget=name (set/role/delete); AUDIT_ACT 增加 users.set/users.role/users.delete 中文标签. 其它管理写请求仍走原 path action, target 可空. 不改审计写入严格语义/失败 500 逻辑.
7. 注入接线: mainRouteTable 分派上下文注入 adminAudit/clientIp (以及 contentSessionFrom 如需) 供 play routes/users/logout 使用; preAuthRouteTable 注入 logout 所需 adminAudit/clientIp/contentSessionFrom. 更新 q06routes 的注入文本断言 (仅必要).
8. 测试:
   - 新建 test/auditcover.mjs (自起隔离临时实例, 临时 data/cache/logs/端口, 不碰真实 8787/config/logs; 可用环境变量按现有模式) 或扩展现有集成套件, 真实 HTTP 流程: 内容账号登录成功/失败 -> 登出 -> 播放 start/cancel -> ack; 读取该实例 admin-audit.log (JSON 行) 断言: 登录成功与失败各有 login 行且 target 为账号; logout 行含 target; play/start 行含 target=rel, user; play/cancel 行含 target=rel, user; 同一流程中 POST /api/play/ack 不产生 play/ack 行且总行数不增 (ack 前后对比); 无敏感口令落入审计. 需要视频夹具时用最小文件即可, 不必真的完成转封装; 不依赖真实 config/账号, 在临时目录自建账号或按现有测试方式.
   - test/q06routes.mjs 补路由单测: logout 调 adminAudit(action logout,target user); play/start 与 play/cancel 调 adminAudit(action,target rel) 且设置 __auditDetail; play/ack 不调 adminAudit; users 设置 __auditAction/__auditTarget, 通用钩子 target/action 断言可加在合适单元测试 (若只通过集成覆盖也可, 但至少 routes 审计回调断言).
   - test/admsec.mjs 可选补审计行存在性, 已有 audit 相关断言不回归.
   - 新套件登记 test/runall.mjs (base:false, 非 quick 档; 若与已有套件重叠可复用). 不得把临时账号口令写死进仓库; 测试内运行时随机生成或环境变量 (全局规则).
9. 运行 node --check server.js 及各改路由; node test/q06routes.mjs; node test/auditcover.mjs; node test/admsec.mjs; node test/q08methods.mjs (如涉及方法/响应); node test/q04privacy.mjs (审计脱敏); node test/playcancel.mjs 或 transcodecheck (如时间允许, 注意固定端口冲突, 可用 env 换端口); npm run check:doc; npm test. 报告写真实输出.
检查命令: 同上.
证据要求: report.md 记改动摘要, 审计动作/生产者/ target 表, 真实 HTTP 审计行证据 (脱敏, 不含口令), 测试输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 待 T08/T09 完成后更新 (当前 3016f67 起累计)
