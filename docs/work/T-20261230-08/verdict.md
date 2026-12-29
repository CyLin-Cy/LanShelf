# T-20261230-08 (A-02 + A-04) 验收结论

任务编号: T-20261230-08
验收者: lead
验收日期: 2026-12-30
基线提交: 1bc09e8

[PASS] 接受

## 复核依据

- [读码] server.js: 新增 ADMIN_NAME_MAX=64, normAdminName (trim, 保留大小写), rateLimitName (trim+lower+截断 64); adminWaitMs/noteAdminFail/clearAdminFail/adminDecoy 全部使用 rateLimitName; 空名不写用户名键.
- [读码] adminChallenge: normAdminName 后空名 400, trim 后长度 >64 返回 400 用户名过长且不调用 addChallenge; adminLoginVerify: 空名/长度 >64 在读挑战前返回 bad-request. 公开认证路由上下文注入 normAdminName/ADMIN_NAME_MAX.
- [读码] src/routes/admin-challenge.js 与 admin-login.js: 用户名 trim 后传 adminWaitMs/adminChallenge/adminLoginVerify/noteAdminFail/clearAdminFail; 审计 user 截断到 64; 超长登录返回既有通用 401 且不写退避表; 合法登录响应/SCRAM 密码学/审计 action 未改.
- [读码] src/session-store.js: 新增 ADMIN_CHALLENGE_PER_IP=20; addChallenge 保留全局 1000 上限与已存在 snonce 覆盖语义; 非空 rec.ip 先 adminSweep 再计同 IP 活跃条数, 达到 20 返回 false (由 adminChallenge 转 429 + retryAfterSec 60 + Retry-After: 60); 空 ip 跳过每 IP 检查兼容既有测试.
- [实测] 独立复跑 node test/sessionstore.mjs: 123 通过 / 0 失败; 覆盖每 IP 20 条上限, 第 21 条拒绝, 另一 IP 放行, 删除/过期后可写入, 无 ip 记录可超 20.
- [实测] 独立复跑 node test/q06routes.mjs: 1012 通过 / 0 失败; 覆盖 trim 后传参, 超长审计截断, 超长登录跳过 noteAdminFail, 空名仍记 IP 退避.
- [实测] 独立复跑 node test/admsec.mjs: 278 通过 / 0 失败; 第 15 节真实 HTTP 覆盖空白/大小写变体共享退避, 挑战 64/65 边界, 每 IP 20 上限与 429/Retry-After, 超长 user 登录 401 不写退避表且审计不落 5000 字符原串.
- [实测] 独立复跑 node test/admcheck.mjs: 67/0; npm test quick 10/10; npm run check:doc 6/6 (partlint 仅既有 counts WARN, 不判失败).

## 附注 (不阻塞接受)

- 挑战表每 IP 上限依赖 clientIp(req); 同一 NAT 后的多个合法客户端共享 20 枚/60 秒额度, 可能短暂 429.
- 达到每 IP 上限后的 429 请求仍会执行 adminSweep (全局表最多 1000 条) 后返回; 内存放大已消除, 但未新增 429 早期拒绝或额外退避.
- 超长用户名请求仍写一条截断到 64 字符的审计记录, 不入退避表; 持续发送会持续产生有界审计写入.
- 合法账号名若超过 64 字符将无法通过管理通道登录, 属长度上限的预期行为变化.
- partlint 提示 parts.json counts 与实际不一致 (仅 WARN), 不在本任务允许修改范围, 已记录待后续处理.
