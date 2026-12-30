# T-20261230-20 (A-07 + A-09 + A-10 + A-13) 实施报告

任务编号: T-20261230-20
实施者: lead
完成时间: 2026-12-30
基线提交: 8bd1738 (T25 完成)

## 1. 改动摘要

- A-07 server.js:
  - adminAudit: 成功路径在 broadcastInvalidate 后 return true; catch 末尾 return false.
  - adminAuditStrict: `const wrote = adminAudit(rec, { noQueue: true }); if (wrote === false) { ... }`, 不再比较 auditHealth.writeFails 差值.
  - sendJson 通用审计钩子: `const auditOk = adminAudit(rec, { noQueue: true }); if (auditOk === false && status < 400) { ... 500 audit-failed }`.
  - 影响: flushAuditRetry 内部失败只累计全局健康计数, 不会再把本次成功写入的管理响应误判为 500.
- A-09 server.js + src/routes/admin-login.js:
  - noteAuthFail(ip) 返回 authFails.note(ip) (false = 表满未登记).
  - handleContentLogin 失败路径: `const noted = noteAuthFail(ip)`; 审计照写; `noted === false` 回 429 { error: '尝试过于频繁, 请稍后再试' } (原 401 仅表未满).
  - verifyBasic 三个 noteAuthFail 失败出口: 返回 reason `noteAuthFail(ip) === false ? 'wait' : 'denied'`; checkAuth 已有 `auth.reason === 'wait'` 走 sendTooManyAuth (429).
  - noteAdminFail(req, user): 返回 stored !== false; IP 键或用户名键任一 note 返回 false 即 false.
  - admin-login.js 失败分支: `failNoted = c.noteAdminFail(c.req, user) !== false`; 失败审计照写; `!failNoted` 回 429 { error: '尝试过于频繁, 请稍后再试', code: 'wait' }; mock 返回 undefined 视为已登记, 401 文案不变; 超长 user 不调 noteAdminFail 保持 401.
- A-10:
  - users.js / roots.js / covers.js: 非允许方法 405 改为 `typeof c.sendMethodNotAllowed === 'function' ? c.sendMethodNotAllowed(res, ['GET', 'POST']) : c.sendError(res, 405, '只支持 GET / POST')`; 生产文案仍为 只支持 GET / POST 且带 Allow: GET, POST; 旧 mock 兼容.
  - browseopts.js: methods 由 ['*'] 收窄为 ['GET', 'HEAD', 'POST']; handler 在 requireAdmin 后, GET/HEAD/POST 之外回 sendMethodNotAllowed(['GET','HEAD','POST']) (回退 sendError 405 '只支持 GET / HEAD / POST'); 注释同步.
  - play-done.js: methods 由 ['*'] 收窄为 ['GET', 'HEAD', 'POST']; ack=1 分支先取 method (`c.req && c.req.method || 'GET'`), 非 POST 回 sendMethodNotAllowed(['GET','HEAD','POST']) (回退 sendError 405), 不调用 playDone.ack; GET/HEAD 读事件不变; 前端 ackPlayDone 早已用 POST.
- A-13 server.js:
  - evaluateSource Host 归一化: `[` 开头只去尾部 :port (保留 [::1]); 否则仅当冒号恰有 1 个时去端口; 裸 ::1 保留原样; `hostLoopback` 与 `adminHostNames()` 匹配因此能认出裸 ::1.
  - 新发现: handle() 中 `new URL(req.url, http://${req.headers.host})` 对 Host `::1` 抛 Invalid URL 被外层捕获为 500. 现在多冒号且未加方括号的 host 先补方括号作为 base; 仍失败退回 http://localhost; 再失败回 400 请求路径不合法.
- 测试:
  - test/q06routes.mjs: playDoneRoute/browseoptsRoute 元数据方法收窄断言; resolve DELETE 不命中; runDone 支持 method 参数与 sendMethodNotAllowed mock; ack 用例改 POST; 新增 GET/PUT ack=1 -> 405 Allow 且不调 ack; browseopts PUT/DELETE 直调 -> 405 Allow 且不读不写, HEAD -> 200 只读; admin-login 新增 noteAdminFail 返回 false -> 429 wait 且仍写失败审计与返回 true -> 401; covers/users/roots 的 405 mock 改为 sendMethodNotAllowed 并断言 Allow=GET,POST; 新增 5 条 server 源码级断言覆盖 A-07/A-09/A-13.
  - test/q01trust.mjs: 新增裸 IPv6 Host `::1` + 托盘令牌 200 viaLocal, `[::1]:port` 200 viaLocal, 非回环 `::2` 被拒 3 条.

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` server.js 及 6 个路由模块, q01trust/q06routes | exit 0 |
| `node test/q06routes.mjs` | 1053 通过 / 0 失败 |
| `node test/q01trust.mjs` | 37 通过 / 0 失败 |
| `node test/q08methods.mjs` | 116 通过 / 0 失败 |
| `node test/admsec.mjs` | 278 通过 / 0 失败 |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 |
| `node test/q08reliability.mjs` | 29 通过 / 0 失败 |
| `node test/q08auditui.mjs` | 29 通过 / 0 失败 |
| `TC_PORT=8827 node test/transcodecheck.mjs` | 144 通过 / 0 失败 |

说明: q01trust 初版裸 ::1 用例暴露 handle() URL 解析 500 (见上), 补 base 归一化后 37/0. q08reliability 覆盖 fail-append 下严格审计 500 与重试恢复; q08auditui 覆盖管理 UI 故障注入 500 audit-failed.

## 3. 残余风险

- 满表降级为失败后回 429, 但本次请求仍已执行校验 (校验成本仍在); 满表不自动淘汰未过期条目是 rate-limit.js 既有设计, 本次不改.
- Basic 路径表满后每次请求返回 429 wait, 直到条目过期释放; 这是保守限速, 未做额外白名单.
- play-done GET 读事件仍允许任意大小写? 仅 GET/HEAD/POST 精确大写匹配, 小写方法名不会命中路由 (Node HTTP 方法通常大写).
- browseopts/play-done 的 handler 内方法分支用于直调 (非路由表) 场景, 生产主路径由 route-table 精确方法分发兜底.
- 未改 covers 的 methods ['*'] (保留 handler 405 文案), 也未改 users/roots 的 onMethodMismatch 405 策略.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上表全部命令输出; git diff 审阅.
- [读码]: server.js adminAudit/adminAuditStrict/sendJson/noteAuthFail/noteAdminFail/verifyBasic/handleContentLogin/evaluateSource/handle; 各路由模块与 q06routes/q01trust mock.
- [推断]: 残余风险中的满表期间校验成本与 Basic 429 持续到过期.
