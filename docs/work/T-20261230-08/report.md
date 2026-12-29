# T-20261230-08 员工报告 (A-02 + A-04: 管理登录用户名归一化, 长度上限与挑战表每 IP 限流)

任务编号: T-20261230-08
状态: review
负责人: w2-fix08
基线提交: 1bc09e8 (W0+W1 完成)
日期: 2026-12-30

## 1. 改动摘要

只修改了任务包允许的文件, 未执行 git add / git commit / git push.

- `server.js`
  - 新增统一常量与助手: `ADMIN_NAME_MAX = 64`, `normAdminName(raw) = String(raw == null ? '' : raw).trim()`, `rateLimitName(raw) = normAdminName(raw).toLowerCase().slice(0, ADMIN_NAME_MAX)`.
  - `adminDecoy(name)` 的派生输入改用 `rateLimitName(name)`, 未知/超长输入不再把大字符串带入诱饵派生键.
  - `adminWaitMs` / `noteAdminFail` / `clearAdminFail` 内部统一用 `rateLimitName(user)` 生成用户名退避键; 空名不写用户名键 (`noteAdminFail` 直接返回, `clearAdminFail` 跳过用户名清除).
  - `adminChallenge(user, req)`: 用 `normAdminName(user)`; 空名仍返回 400 `用户名不能为空`; trim 后长度 `> 64` 返回 400 `用户名过长`, 且不调用 `addChallenge`. 挑战记录 `name` 为 trim 后且 `<= 64` 字符.
  - `adminLoginVerify(body, req)`: 用 `normAdminName(body.user)`; 空名或 trim 后长度 `> 64` 在读取/删除挑战记录之前返回 `{ ok: false, code: 'bad-request' }`, 不写退避表与挑战表.
  - `handleAdminApi` 的 `publicRouteTable` 分派上下文新增注入 `normAdminName, ADMIN_NAME_MAX`, 供两个公开认证路由复用同一口径.
- `src/routes/admin-challenge.js`
  - `user = ctx.normAdminName(body.user)`; 传入 `adminWaitMs` 与 `adminChallenge` 的用户名均为 trim 后值.
  - 审计 `admin.challenge` 的 `user` 为 trim 后值, 超过 `ADMIN_NAME_MAX` 时截断到 64 字符, 避免 5000/256KB 级原串进入审计记录.
  - 既有 429 响应与 `Retry-After: 60` 逻辑保持不变.
- `src/routes/admin-login.js`
  - `user = ctx.normAdminName(body.user)`; 传入 `adminWaitMs` / `noteAdminFail` / `clearAdminFail` 的用户名均为 trim 后值; 传给 `adminLoginVerify` 的 body 以 trim 后 `user` 覆盖原始值.
  - 失败分支: `user.length <= 64` 时调用 `noteAdminFail`; 超长输入 (`> 64`) 不调用 `noteAdminFail`, 不写退避表. 空名仍调用 `noteAdminFail('')`, 其内部只写 IP 键, 不写用户名键.
  - 超长输入仍返回既有通用 401 文案与 `code: 'login-failed'`; 审计 `admin.login` 的 user 截断到 64 字符, `ok: false`, `reason: 'bad-request'` 保留.
  - 成功分支的 `clearAdminFail` / `createAdminSession` / 成功审计 / 登录日志 / 200 响应字段与 SCRAM 密码学未改.
- `src/session-store.js`
  - 新增可导出常量 `ADMIN_CHALLENGE_PER_IP = 20`.
  - `addChallenge(snonce, rec)`: 保留全局 1000 上限与已存在 `snonce` 覆盖不算新增的语义; 对非空 `rec.ip`, 先 `adminSweep()` 清理过期记录, 再统计同 IP 活跃挑战条数, 达到 20 返回 false 且不写入. `rec.ip` 为空时跳过每 IP 检查. 另一 IP 不受影响.
  - `adminChallenge` 对 `addChallenge` 返回 false 的 429 响应 `{ error: '登录挑战过多, 请稍后再试', retryAfterSec: 60 }` 与既有 `Retry-After: 60` 保留未改.
- 测试文件
  - `test/sessionstore.mjs`: 保留既有 1000 条无 ip 全局上限断言; 新增第 11b 节每 IP 上限用例 (11 条断言).
  - `test/q06routes.mjs`: `mkCh` / `mkLg` 注入 `normAdminName` 与 `ADMIN_NAME_MAX`, 记录 `adminWaitMs` / `adminLoginVerify` 收到的用户名; 新增 trim 后传参, 超长审计截断, 超长登录跳过 `noteAdminFail`, 空名仍调用 `noteAdminFail`, 以及 server 分派注入断言 (共 7 条新断言).
  - `test/admsec.mjs`: 末尾新增第 15 节真实 HTTP 用例 (16 条断言), 使用独立源 IP `127.0.0.60` 到 `127.0.0.91` 中未使用的地址, 不影响既有断言.
  - `test/admcheck.mjs`: 未改; 实测既有 67 条断言全部通过, 归一化未破坏合法登录流程.

## 2. 归一化, 上限与限流口径

| 项目 | 口径 |
| --- | --- |
| 展示/查找/挑战记录/审计用的用户名 | `normAdminName(raw)`: 只 trim, 保留大小写. `findUser` 大小写不敏感语义不变. |
| 退避键与 `adminDecoy` 输入 | `rateLimitName(raw)`: trim 后转小写再截断到 64 字符. `'alice'`, `' alice '`, `'ALICE'` 共享同一键. |
| 空用户名 | `adminChallenge` 返回 400 `用户名不能为空`; `adminLoginVerify` 返回 `bad-request`; 路由对空名仍走通用 401, `noteAdminFail` 只写 IP 键, 不写用户名键; `clearAdminFail` 空名不清用户名键. |
| 超长用户名 (trim 后 > 64) | `adminChallenge` 返回 400 `用户名过长`, 不写挑战表; `adminLoginVerify` 返回 `bad-request`, 路由返回通用 401 且不调用 `noteAdminFail`, 不写退避表; 审计 user 截断到 64; 挑战记录与退避键均不超过 64 字符. |
| 挑战表全局上限 | `ADMIN_CHALLENGE_MAX = 1000` 不变; 无 ip 记录路径保持兼容. |
| 挑战表每 IP 上限 | `ADMIN_CHALLENGE_PER_IP = 20`; 仅当 `rec.ip` 非空时在全局检查之外执行, 检查前 `adminSweep`; 满额 `addChallenge` 返回 false, `adminChallenge` 转 429 `{ error: '登录挑战过多, 请稍后再试', retryAfterSec: 60 }`, 路由设置 `Retry-After: 60`; 另一 IP 与已过期/已删除记录释放额度后可再写入. |
| 审计 | `admin.challenge` / `admin.login` 的 action, ok, reason 语义保留; 失败/超长请求的审计 user 为 trim 后有界值 (最长 64 字符); `adminAudit` 自身既有 240 字符清洗上限未改. |

## 3. 复现断言

- `test/sessionstore.mjs` 第 11 节: 原有 1000 条无 ip 全局上限断言保持通过.
- `test/sessionstore.mjs` 第 11b 节: 断言 `ADMIN_CHALLENGE_PER_IP === 20`; 同 IP 连续 20 条成功, 第 21 条 false 且不可见; 另一 IP 仍可写入; 删除 1 条后同 IP 可再写入; 过期 61 秒后同 IP 可重新写满 20 条; 无 ip 记录可超过 20 条.
- `test/admsec.mjs` 第 15a 节: 以无空白, 带前后空白, 大写的混合变体在不同 IP 上失败, 第 12 次尝试起返回 429; 锁定后换全新 IP 用带空白大写变体请求 challenge 仍 429, 无空白变体同样 429; 无关用户名仍可 challenge.
- `test/admsec.mjs` 第 15b 节: 合法管理员 `boss` 的 `' BOSS '` 与 `'boss'` 挑战返回同一份真账号 salt, 验证 trim 与大小写不敏感查找.
- `test/admsec.mjs` 第 15c 节: 5000 字符级 user (前后带空白) 的 challenge 返回 400 `用户名过长` 且无 nonce; 同 IP 随后连续 20 枚合法挑战仍全部 200 (证明超长请求未占用每 IP 额度), 第 21 枚 429 `登录挑战过多, 请稍后再试` 且 `retryAfterSec: 60`; 响应头 `Retry-After: 60`; 另一 IP 仍 200; 64 字符允许, 65 字符拒绝.
- `test/admsec.mjs` 第 15d 节: 5000 字符级 user 的 login 返回 401 通用失败文案 `用户名或密码不正确,或这个账号不是管理员` / `code: 'login-failed'`; 同一 IP 连续 8 次均 401 (若写过 IP 退避键, 第 6 次起应为 429); 审计文件不含 5000 字符级原串, 且包含截断到 64 字符的 `user` 字段.
- `test/q06routes.mjs` 第 3f 节: challenge / login mock 均验证收到 trim 后用户名; 超长时审计 user 截断到 64; 超长 login 不调用 `noteAdminFail`; 空名 login 仍以空串调用 `noteAdminFail`; 既有 200/401/429 与响应字段断言全部保持通过.

## 4. 测试命令与真实输出

以下均为最终代码上的 [实测] 结果.

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `src/session-store.js` / `src/routes/admin-login.js` / `src/routes/admin-challenge.js` / `test/sessionstore.mjs` / `test/q06routes.mjs` / `test/admsec.mjs` | 全部退出 0 (输出 `SYNTAX-OK`) |
| `node test/sessionstore.mjs` | `123 通过 / 0 失败` |
| `node test/q06routes.mjs` | `1012 通过 / 0 失败` |
| `node test/admsec.mjs` | `== 结果: 278 通过 / 0 失败 ==` (默认端口 8795, 无端口冲突, 未设置 SPORT; 全程临时数据目录) |
| `node test/admcheck.mjs` | `== 结果: 67 通过 / 0 失败 ==` |
| `npm run check:doc` | `COUNTS selected=6 passed=6 failed=0 skipped=0`; `SUMMARY 6/6 通过`; commentlint 违规 0; fwlint 零全角; partlint 有 counts 统计 WARN (见残余风险) |
| `npm test` | `档位 quick`; `COUNTS selected=10 passed=10 failed=0 skipped=0`; `SUMMARY 10/10 通过` (quick 档仅静态/文档套件; 功能套件见上四行) |
| `node test/fwlint.mjs` | `[ok] fwlint 1022 文件, 零全角` (最终核对; 文件数随工作区文件变化) |

补充: `npm test` 为 `node test/runall.mjs --tier=quick`, 本仓库 quick 档当前只选 bomlint, commentlint, fwlint, versionlint, themelint, partlint, changeloglint, runallscore, q09modules, packageguard 共 10 支静态套件; `admsec` / `admcheck` / `sessionstore` / `q06routes` 由上面的单支命令实测.

## 5. 残余风险

- 挑战表每 IP 上限依赖 `clientIp(req)` 的来源判定; 同一 NAT 出口后的多个合法客户端共享 20 枚/60 秒额度, 可能出现短暂 429. 单机局域网场景影响有限. [推断]
- 达到每 IP 上限后的 429 请求仍会进入 `adminChallenge` 并执行 `adminSweep` 遍历 (挑战表最多 1000 条, 管理会话最多 200 条) 后才返回, 多 IP 或高频 429 请求仍有 CPU 消耗面; 内存放大已消除, 但未新增按 IP 的 429 早期拒绝或额外退避. [推断]
- 超长用户名请求仍会写一条审计记录 (user 截断到 64 字符, 行大小有界), 且不进入退避表; 持续发送超长请求会持续产生审计写入, 受既有审计轮转与磁盘预算约束, 未在本任务内新增对超长请求的退避. [推断]
- 合法账号名若本身超过 64 字符, 修复后无法再通过管理通道登录; 这是验收标准要求的长度上限带来的预期行为变化. [读码]
- `npm run check:doc` 的 partlint 报告: `parts.json.counts={"home":90,"set":352,"both":316}` 与实际 `{"home":90,"set":353,"both":318}` 不一致, 提示需运行 `node tools/dev/parts.mjs` 重新生成. 规则判定仍为 `[ok] partlint 3 项通过, 0 处违规`, 因为 `parts.json` 与生成脚本不在本任务允许修改的文件范围, 未改动; 建议 lead 在合适任务中同步生成索引. [实测]
- 测试固定断言每 IP 上限为 20 (sessionstore 导出断言, admsec 循环 20 次); 若后续调整 `ADMIN_CHALLENGE_PER_IP`, 两处测试须同步. [读码]

## 6. 证据强度与未解决事项

- [实测]: 上述所有 node --check, sessionstore, q06routes, admsec, admcheck, fwlint, check:doc, npm test 命令及其输出.
- [读码]: `server.js` 中 `ADMIN_NAME_MAX` / `normAdminName` / `rateLimitName` / `adminDecoy` / `adminWaitMs` / `noteAdminFail` / `clearAdminFail` / `adminChallenge` / `adminLoginVerify` / `handleAdminApi` 注入点; `src/routes/admin-login.js`, `src/routes/admin-challenge.js`, `src/session-store.js` 的最终 diff; 相关测试断言.
- [推断]: NAT 共享 IP 影响, 429/超长请求的 CPU 与审计写入残余面.
- 未解决事项: 等 lead 验收与提交; partlint counts WARN 待决定是否在允许范围内通过后续任务更新 `parts.json`; 未执行 git commit / push.
