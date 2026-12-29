# T-20261230-10 (A-05) 报告: 内容登录/登出与 play start/cancel 审计覆盖

状态: 提交 review
负责人: w2-fix10
日期: 2026-12-30

## 1. 结论

A-05 已按批准策略落地:

- 内容登录成功与凭据失败写 `login` 审计, target 为登录账号, 不写密码.
- 内容登出在删除会话前读取当前内容会话 user, 成功后写 `logout` 审计.
- `POST /api/play/start` 的三个 200 出口 (native / 准入拒绝 / 正常返回) 各写一条显式 `play/start` 审计并设置 `req.__auditDetail`, 防止通用钩子重复.
- `POST /api/play/cancel` 的 200 出口 (有任务取消 / 无任务) 写一条显式 `play/cancel` 审计并设置 `req.__auditDetail`; 403/400/404 不新增.
- `POST /api/play/ack` 不写审计; `AUDIT_ACT` 删除 `play/ack` 并注明 "ack 不审计"; 未修改 `src/routes/play-ack.js`.
- 通用 `sendJson` 审计钩子改用 `auditReq.__auditAction || auditPath.slice(5)` 与 `auditReq.__auditTarget || ''`; `users` 路由在 action/name 解析后设置 `users.set` / `users.role` / `users.delete` 与目标账号, 通用钩子据此记录目标账号与动作.
- `AUDIT_ACT` 清理不生产的 `play/ack`; 新增 `play/start` 与 `users.set` / `users.role` / `users.delete` 中文标签; 保留 `login` / `logout` / `play/cancel` 等.

## 2. 改动摘要

修改文件 (仅限任务包允许范围):

- `server.js`
  - `AUDIT_ACT`: 删除 `'play/ack': '播放确认'` 并加注释 `ack 不审计: 不登记 play/ack.`; 新增 `'play/start': '开始播放任务'`, `'users.set': '设置账号'`, `'users.role': '改账号角色'`, `'users.delete': '删除账号'`; 更新表头注释中的生产者说明.
  - `sendJson` 通用钩子: `action: auditReq.__auditAction || auditPath.slice(5)`, `target: auditReq.__auditTarget || ''`; 审计写入严格语义与失败 500 逻辑未改.
  - `handleContentLogin`: 凭据失败 401 写 `adminAudit({ action: 'login', user: name, target: name, via: 'content', reason: 'bad-credentials', ok: false, status: 401, ip })`; 成功 200 写 `adminAudit({ action: 'login', user: rec.name, target: rec.name, via: 'content', ok: true, status: 200, ip })`; 未将 password 传入审计.
  - `preAuthRouteTable` 分派上下文新增 `adminAudit, clientIp, contentSessionFrom`.
  - `mainRouteTable` 分派上下文新增 `adminAudit, clientIp`.
- `src/routes/logout.js`
  - 来源校验通过后, 在 `dropContentSession` 前调用 `contentSessionFrom(req)` 读取当前内容会话 user; 无会话或异常时为空串.
  - 保持原 403 / 清 Cookie / 200 行为; 成功后 best-effort 写 `adminAudit({ action: 'logout', user, target: user, via: 'content', ok: true, status: 200, ip })`.
- `src/routes/play-status.js`
  - 仅 `startHandler` (startTask=true) 在三个 200 出口调用本地 `auditStart`:
    - native 早退: `action='play/start'`, `ok=true`, `reason='native'`.
    - 准入拒绝: `ok=false`, `reason='refused:' + adm.reason`.
    - 正常返回: `ok=true`, `reason=kind` (`remux` / `transcode`).
  - 每条记录含 `ip`, `user=c.user`, `via='content'`, `target=rel`, `status=200`; 并置 `req.__auditDetail = true`.
  - `GET/HEAD /api/play/status` 不写审计; 未改变返回体与播放状态机逻辑.
- `src/routes/play-cancel.js`
  - 取消逻辑与返回体保持不变; 200 出口写 `adminAudit({ action: 'play/cancel', target: rel, user: c.user, via: 'content', ok: true, status: 200, ip, reason: (stopped ? 'stopped' : 'no-task') + ':' + kind })`, 并置 `req.__auditDetail = true`.
  - 403/400/404 不新增审计.
- `src/routes/users.js`
  - 在 action 与 name 解析后 (POST 分支), 将 action 归一为 set/role/delete 并设置 `req.__auditAction = 'users.' + auditKind`, `req.__auditTarget = name`.
  - GET 与 405 分支在该设置之前返回, 行为不受影响.
- `test/q06routes.mjs`
  - logout 单测补 `contentSessionFrom` / `adminAudit` / `clientIp` 桩与审计断言 (含顺序断言: 先取会话再 drop 再审计; 无会话仍写一条 target='' 审计; 403 无审计).
  - play/start 单测补 native / 准入拒绝 / 正常 / settled 四类 200 出口审计断言与 `__auditDetail` 断言; 404 不审计; GET status 不审计.
  - play/cancel 单测补成功取消 / 无任务 / 管理员越权取消的审计与 `__auditDetail` 断言; 404 与 403 无审计.
  - play/ack 单测补 `adminAudit` 断言为 0, 并断言 `play-ack.js` 源码不含审计/管理员钩子.
  - users 单测补 `__auditAction` / `__auditTarget` 断言 (set/role/delete), GET 与 405 不设置.
  - 第 5 节 server 接线断言补 preAuth/main 上下文注入,通用钩子字段,AUDIT_ACT 标签与 play-ack 源码约束.
- `test/auditcover.mjs` (新建)
  - 自起隔离实例: 随机回环端口, 临时 data/cache/logs/localappdata/media 目录, 不碰真实 8787/config/logs/账号; 账号名与口令运行时随机生成, 不写入仓库.
  - ffmpeg 生成 1 秒 64x64 H.264/AAC mp4; 走真实 HTTP 流程: 本机创建临时内容账号 -> 登录成功 -> 错误口令 401 -> 登出 -> 重新登录 -> GET play/status (无审计增量) -> POST play/start -> POST play/cancel -> POST play/ack (前后审计文件内容完全不变).
  - 读取临时实例 `admin-audit.log` JSONL, 断言 login 成功/失败,logout,users.set,play/start,play/cancel 的 action/target/user/ok/status/reason/ip/via; 断言无 play/ack 行, 全程不含登录口令与 fb-sid 令牌.
- `test/runall.mjs`
  - 登记 `auditcover` (base:false, 非 quick 档, 无 groupOnly), 位于 admsec 条目后.
- `docs/work/T-20261230-10/report.md`, `status.md` (本报告与状态).

明确未修改: `src/routes/play-ack.js`, `src/routes/login.js`, `test/q08auditui.mjs`, `test/q04privacy.mjs`, `docs/current/`, 以及工作区中他人已有的 `src/search-service.js` / `test/searchidxasync.mjs` / `test/searchservice.mjs` 改动. 未执行 git commit/push.

## 3. 审计动作 / 生产者 / target 表

| action | 生产者 | target | ok / status / reason | 说明 |
| --- | --- | --- | --- | --- |
| `login` | `server.js` `handleContentLogin` | 失败: trim 后输入登录名; 成功: `rec.name` | 失败: `ok:false`, `status:401`, `reason:'bad-credentials'`; 成功: `ok:true`, `status:200` | `user=target`, `via='content'`, 含 `ip`; 400/429/503 不写; 不写 password |
| `logout` | `src/routes/logout.js` | `contentSessionFrom(req).user`, 无有效会话为 `''` | `ok:true`, `status:200` | `user=target`, `via='content'`, 含 `ip`; 在 drop 前读取; 403 不写 |
| `play/start` | `src/routes/play-status.js` (`startRoute`, startTask=true) | 请求 `rel` (解码后) | native: `ok:true`, `reason:'native'`; 拒绝: `ok:false`, `reason:'refused:<reason>'`; 正常: `ok:true`, `reason:kind`; 均 `status:200` | `user=c.user`, `via='content'`, 含 `ip`; 置 `req.__auditDetail`; GET/HEAD status 不写; 404/400 不写 |
| `play/cancel` | `src/routes/play-cancel.js` | 请求 `rel` (解码后) | `ok:true`, `status:200`, `reason:'stopped:<kind>'` 或 `'no-task:<kind>'` | `user=c.user`, `via='content'`, 含 `ip`; 置 `req.__auditDetail` (管理员越权路径不重复); 403/400/404 不写 |
| `play/ack` | 无生产者 | 不适用 | 不适用 | 不写审计; `AUDIT_ACT` 无该键; 路由未改 |
| `users.set` | `src/routes/users.js` 设置字段 + `server.js` `sendJson` 通用钩子 | 目标账号 `name` | 通用钩子按响应状态写 `ok` / `status` | 动作对应改密/新建账号分支 |
| `users.role` | 同上 | 目标账号 `name` | 同上 | 对应 role 分支 |
| `users.delete` | 同上 | 目标账号 `name` | 同上 | 对应 delete 分支 |
| 其他通用管理写 | `server.js` `sendJson` 通用钩子 | `__auditTarget` 未设置时为 `''` | 原语义不变 | action 仍为路径 `auditPath.slice(5)` |

## 4. 真实脱敏审计行证据

以下为 `node test/auditcover.mjs` 实测时隔离实例 `admin-audit.log` 的输出行 (由脚本在运行时脱敏打印, 已断言全文不含口令与 Cookie; 账号名为本次临时随机值):

```json
{"ts":"2026-12-29T20:21:34.731Z","ip":"127.0.0.1","via":"local","action":"users.set","target":"audit_a203cbe6","ok":true,"status":200}
{"ts":"2026-12-29T20:21:34.764Z","ip":"127.0.0.2","user":"audit_a203cbe6","via":"content","action":"login","target":"audit_a203cbe6","ok":true,"status":200}
{"ts":"2026-12-29T20:21:34.795Z","ip":"127.0.0.2","user":"audit_a203cbe6","via":"content","action":"login","target":"audit_a203cbe6","reason":"bad-credentials","ok":false,"status":401}
{"ts":"2026-12-29T20:21:34.796Z","ip":"127.0.0.2","user":"audit_a203cbe6","via":"content","action":"logout","target":"audit_a203cbe6","ok":true,"status":200}
{"ts":"2026-12-29T20:21:34.804Z","ip":"127.0.0.2","user":"audit_a203cbe6","via":"content","action":"play/start","target":"MEDIA/clip.mp4","reason":"native","ok":true,"status":200}
{"ts":"2026-12-29T20:21:34.807Z","ip":"127.0.0.2","user":"audit_a203cbe6","via":"content","action":"play/cancel","target":"MEDIA/clip.mp4","reason":"no-task:remux","ok":true,"status":200}
```

说明: `play/start` 对该极小 mp4 判定为 native 直出, 故 reason 为 `native`; 随后 `play/cancel` 无在跑任务, 记录 `no-task:remux` 且 `ok:true`; `play/ack` 前后审计文件内容与行数完全一致, 且无 `play/ack` 行. 同一轮测试中 auditcover 还断言: GET play/status 前后行数不变; 审计全文不含成功口令,错误口令,两次 fb-sid 值及 `fb-sid=` 字符串.

## 5. 测试输出

| 命令 | 结果 | 证据强度 |
| --- | --- | --- |
| `node --check server.js` / `src/routes/logout.js` / `src/routes/play-status.js` / `src/routes/play-cancel.js` / `src/routes/users.js` / `test/q06routes.mjs` / `test/auditcover.mjs` | 全部 exit 0, 无语法错误 | [实测] |
| `node test/q06routes.mjs` | `1037 通过 / 0 失败`, exit 0 | [实测] |
| `node test/auditcover.mjs` | `25 通过 / 0 失败`, exit 0 | [实测] |
| `node test/runall.mjs --only=auditcover` | `auditcover 25 通过 / 0 失败`, `COUNTS selected=1 passed=1 failed=0 skipped=0`, 0.8s | [实测] |
| `node test/admsec.mjs` | `== 结果: 278 通过 / 0 失败 ==`, exit 0 | [实测] |
| `node test/q08methods.mjs` | `q08methods: 116 通过 / 0 失败`, exit 0 | [实测] |
| `node test/q04privacy.mjs` | `== 结果: 51 通过 / 0 失败 ==`, exit 0 | [实测] |
| `node test/q07behavior.mjs` | `通过 152 / 失败 0`, exit 0 | [实测] |
| `node test/playcancel.mjs` (`PLAYCANCEL_PORT=18897`, 父进程 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 指向临时目录) | `playcancel: 通过 20 条, 失败 0 条`, exit 0 | [实测] |
| `node test/transcodecheck.mjs` (`TC_PORT=18896`) | `transcodecheck: 通过 144 条, 失败 0 条`, exit 0 | [实测] |
| `node test/admcheck.mjs` | `== 结果: 67 通过 / 0 失败 ==`, exit 0 | [实测] |
| `node test/q08reliability.mjs` | `== 结果: 29 通过 / 0 失败 ==`, exit 0 | [实测] |
| `npm run check:doc` | `COUNTS selected=6 passed=6 failed=0 skipped=0`; fwlint 1031 文件零全角; commentlint 违规 0 | [实测] |
| `npm test` | `COUNTS selected=10 passed=10 failed=0 skipped=0`, 5.8s | [实测] |

补充说明: `test/playcancel.mjs` 自身未设置 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`, 本次通过父进程环境变量隔离日志与令牌目录, 并使用临时端口, 避免写入真实 logs/ 与固定端口冲突. `test/transcodecheck.mjs` 使用 `TC_PORT=18896` 避免端口冲突.

## 6. 残余风险与边界

- 内容 login/logout 与 play start/cancel 的显式审计沿用现有 `adminAudit` 的 best-effort 语义: 审计写失败不改变内容请求响应, 失败计入 `auditHealth` 并按既有有界重试队列处理; 按任务包要求未改严格审计失败 500 语义.
- 内容登录仅对 401 凭据失败与 200 成功写审计; 400 格式错误,429 退避,503 用户配置损坏,403 未配置账号不写, 属于已批准策略范围.
- 登录失败审计的 user/target 为 trim 后的提交登录名; 账号不存在时同样记录该提交名 (经 `adminAudit` 字段清洗与长度限制), 不记录 password.
- 无有效内容会话的 `POST /api/logout` (来源校验通过且返回 200) 仍会写一条 target/user 为空串的 `logout` 审计, 与任务包允许口径一致.
- 通用钩子仅对 users 动作补了 target; 其他通用管理写请求的 target 仍为 `''`, 属本次批准范围.
- users 的 POST 在 body 解析失败等 action/name 解析前就返回的路径, 仍沿用通用钩子 action `users` 与空 target; 非 POST 方法 (如 DELETE) 因通用钩子覆盖 DELETE 方法, 405 分支仍可能产生原有 `users` 失败审计, 本次未改变方法闸与通用钩子触发条件的既有语义.
- 集成测试 `auditcover` 的 play/start 覆盖 native 200 出口; 准入拒绝与正常 remux/transcode 200 出口的审计由 `q06routes` 单测覆盖, 真实转码链路由 `transcodecheck` 回归行为验证.
- 本次未运行全量默认/完整档 (`runall --iso` 全表), 已运行任务包指定套件及 quick 档; 独立验收由 lead 安排.

## 7. 证据强度

- [实测] 所有修改文件 `node --check` exit 0.
- [实测] `q06routes` 1037/0, `auditcover` 25/0, `admsec` 278/0, `q08methods` 116/0, `q04privacy` 51/0, `q07behavior` 152/0, `playcancel` 20/0, `transcodecheck` 144/0, `admcheck` 67/0, `q08reliability` 29/0, `check:doc` 6/6, `npm test` 10/10, `runall --only=auditcover` 1/1.
- [实测] 隔离实例真实 HTTP 流程生成的脱敏审计 JSONL 见第 4 节; 断言无口令,无 Cookie,ack 前后审计文件不变.
- [读码] 路由与 server 接线,`AUDIT_ACT` 修改,`play-ack.js` 未改且不调用审计由源码断言与本报告核对.
- [推断] 未单独实测的边界见第 6 节; 待独立验收复核.
