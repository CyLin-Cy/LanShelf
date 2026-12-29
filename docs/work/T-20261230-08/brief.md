# T-20261230-08 (A-02 + A-04): 管理登录用户名归一化, 长度上限与挑战表限流

任务编号: T-20261230-08
目标: 修复审查结论 A-02 与 A-04.
- A-02: 未认证的 /api/admin/challenge 与 /api/admin/login 把 256KB 级 user 原样存入最多 1000 项的挑战表与两张退避表 (键不截断), 单客户端可造成数百 MB 内存放大; 挑战接口不记失败, 可无限刷, 且挑战表仅按全局 1000 上限拒绝.
- A-04: 限速键未 trim, admin-login.js/admin-challenge.js 把原始 user 传给 adminWaitMs/noteAdminFail/clearAdminFail, 空白变体可拆锁; adminChallenge/adminLoginVerify 内部 trim 与限速键口径不一致.
背景摘要: 审查结论 A-02 [P2][安全/内存放大], A-04 [P2][安全/认证]. server.js adminWaitMs/noteAdminFail/clearAdminFail (约 2813-2830), adminChallenge/adminLoginVerify (约 3434-3493); src/routes/admin-login.js, admin-challenge.js; src/session-store.js addChallenge (约 331-340); src/rate-limit.js createBackoffMap.
允许修改的文件: server.js, src/routes/admin-login.js, src/routes/admin-challenge.js, src/session-store.js, test/admsec.mjs, test/admcheck.mjs, test/sessionstore.mjs, test/q06routes.mjs, docs/work/T-20261230-08/.
只读范围: src/rate-limit.js, src/routes/admin-sessions.js, docs/current/.
明确排除的事项: 不改 SCRAM 密码学/响应字段 (除用户名校验与错误外); 不改 A-05 审计范围 (在 T10); 不改 A-03 denyLogAt (在 T09); 不改其它路由; 不提交.
已知候选事实:
- [读码] server.js adminChallenge: String(user||'').trim(), 空 -> 400; 未限制长度; 存 addChallenge({name: uname, ...}).
- [读码] adminLoginVerify: trim user; 未限制长度; findUser/adminDecoy 用该值.
- [读码] adminWaitMs/noteAdminFail/clearAdminFail 只 String(user||'').toLowerCase(), 不 trim 不截断; adminIpFails/adminUserFails 各 maxEntries=1000.
- [读码] src/routes/admin-login.js 与 admin-challenge.js 把原始 body.user 传给 adminWaitMs/noteAdminFail/clearAdminFail 与 adminAudit.
- [读码] session-store.js addChallenge 仅检查全局 ADMIN_CHALLENGE_MAX=1000, 满表先 adminSweep 过期记录, 仍满返回 false; adminChallenge 将 false 转 429 + retryAfterSec 60, 路由设 Retry-After: 60.
- [读码] test/sessionstore.mjs 现用 1000 条无 ip 的记录测试全局上限; test/admsec.mjs 现有 212+ 断言, 仅覆盖 POST searchcfg 权限等, 缺用户名归一化/长度/挑战限流用例.
验收标准:
1. 用户名归一化与长度上限: 在 server.js 新增统一常量/助手 (例如 ADMIN_NAME_MAX=64, normAdminName(raw)=String(raw==null?'':raw).trim(), rateLimitName(raw)=normAdminName(raw).toLowerCase().slice(0,64)). adminChallenge/adminLoginVerify 使用 trim 后的用户名; 空名 400/bad-request; trim 后长度 > 64 拒绝 (adminChallenge 返回 400 且不写挑战表; adminLoginVerify 返回 bad-request, 路由通用 401, 不写退避表/挑战表). 未知/超长输入不得使挑战记录/退避键超过 64 字符.
2. 限速键归一化: adminWaitMs/noteAdminFail/clearAdminFail 内部对 user 做 trim + 小写 + 截断到 64, 使 'alice', ' alice ', 'ALICE' 共享同一退避键; 空名不写用户名键. admin-login.js/admin-challenge.js 传入 trim 后的 username, adminAudit 的 user 也用归一化值; 不改变合法用户名的匹配语义 (users 查找仍大小写不敏感).
3. 挑战表 IP 限流: addChallenge 在全局 1000 上限之外增加每 IP 活跃挑战上限 (建议 ADMIN_CHALLENGE_PER_IP=20; rec.ip 为空时跳过该检查以兼容既有单测无 ip 记录), 先 adminSweep 过期记录; 同 IP 满额返回 false, 由 adminChallenge 转 429 + retryAfterSec 60, 路由设 Retry-After: 60; 其它 IP 不受影响. 记录 name 已由第 1 条保证 <=64, 内存有界.
4. 测试:
   - test/sessionstore.mjs: 保留现有 1000 条无 ip 全局上限断言; 新增同 IP 连续 addChallenge 到每 IP 上限后下一枚 false, 另一 IP 仍 true; 过期/消费后可再写入 (按实现口径).
   - test/admsec.mjs: 新增真实 HTTP 用例: 同一账号带前后空白的多次失败与无空白共享退避 (429 出现后, 用空白变体仍 429); 超长 user (如 5000 字符) 的 challenge -> 400 且不增挑战; login 超长 user -> 401 不写入 256KB 级记录; 同 IP 连续挑战到上限后 429 + Retry-After; 另一 IP 仍可挑战. 注意按现有 admsec 的请求 helper 结构实现, 不破坏既有断言.
   - test/q06routes.mjs: 如路由改为传 trim 后用户名导致 mock 断言变化, 更新相应断言 (routes 传 trim 后 username); 保持其它行为.
   - 可选 test/admcheck.mjs 如有断言受用户名归一化影响则同步.
5. 运行 node --check server.js; node --check src/session-store.js; node --check src/routes/admin-login.js; node --check src/routes/admin-challenge.js; node test/sessionstore.mjs; node test/q06routes.mjs; node test/admsec.mjs; node test/admcheck.mjs; npm run check:doc; npm test. 若 admsec/admcheck 依现有方式起服务, 注意端口隔离, 不碰真实 8787/config/logs.
检查命令: 同上.
证据要求: report.md 记改动摘要, 归一化/上限/限流口径, 复现与断言, 测试命令真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 1bc09e8 (W0+W1 完成)
