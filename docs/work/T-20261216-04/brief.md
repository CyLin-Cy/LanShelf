# T-20261216-04 任务包

状态: current

## 任务编号

T-20261216-04

## 目标

按 `LanShelf 分阶段整改计划` 第 3 阶段要求, 提取第二项模块边界 `session-store` (会话存储: 管理会话, 内容会话与 SCRAM 挑战记录的创建, 读取, 失效, 清理与计数), 把状态与规则从 `server.js` 迁到 `src/session-store.js`. 产品行为保持不变: 同一套 TTL/上限/淘汰/审计/日志, 同一套 Cookie 与响应. 不提取 `cache-policy`, `task-registry`, 不做第 4 阶段重构.

## 背景摘要

T-20261216-03 已提取 `config-store` 并 [PASS] 结案 (`docs/work/T-20261216-03/manager-close.md` 第 18 行决定本任务). 当前 `server.js` 中会话相关状态与函数集中在约 2374 至 2606 行: `adminSessions`, `adminChallenges`, `contentSessions` 三个 Map 与常量, `contentCookie`, `contentSweep`, `createContentSession`, `contentSessionFrom`, `dropContentSession`, `adminSweep`, `dropUserSessions`, `dropContentSessionsFor`, `sessPub`, `findSessionByPub`, `createAdminSession`, `adminSessionFrom`; 另有多处路由直接操作这些 Map.

## 允许修改的文件

- `src/session-store.js` (新增, 本任务唯一新模块)
- `server.js` (会话状态与规则迁出, 路由与调用点做最小适配)
- `test/sessionstore.mjs` (新增回归)
- `test/runall.mjs` (只登记新回归)
- `test/p0fix.mjs`, `test/p0-gate.mjs` (仅当会话内部符号变化导致测试无法运行时的最小适配; 不得删除或放宽断言)
- `test/docacheck.mjs`, `test/trayhealthcheck.mjs` (已复制 `src/`, 预计无需改)
- `test/commentlint.mjs` (已扫描 `src/`, 预计无需改)
- `backup/rollback-T-20261216-04/` (只新增基线快照)
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (追加本任务记录, 不改 C-01 至 C-20 与 M-1)
- `docs/work/T-20261216-04/` (任务文档)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, 既有任务包, `public/`, `tray.ps1`, `tools/`, `package.json`, `README.md`, `test/README.md`, 既有其他测试.
- 真实 `config/`, 真实缓存, 真实日志, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改任何会话语义: TTL 值, 上限值, 淘汰顺序, IP 绑定, 角色实时校验, keyEpoch 绑定, 审计动作与 target 文案, 日志文案, 响应字段, Cookie 属性.
- 不把 SCRAM 密码学 (`adminChallenge`/`adminLoginVerify` 的 proof 验证) 迁出; 只迁挑战记录的存储与清理. 不迁 `userKeyEpoch` 的算法语义 (可由模块实现同算法并导出, 或保留在 server.js 注入, 二选一, 报告说明).
- 不提取 `cache-policy`, `task-registry`; 不动 `public/`, `tray.ps1`, `tools/`, `package.json`.
- 不执行 `git add`, `git commit`, `git push`; 不改真实配置/缓存/日志; 不杀运行中进程; 不写入调试账号凭据.
- 既有 P0/P1-1/cachecheck 测试断言不得放宽; 若需适配内部符号, 只改引用方式并保持同一断言.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` `server.js:2374-2606` 为会话块: `adminSessions = new Map()` (`sha256(sid) -> session`), `ADMIN_SESSION_MAX = 200`, `ADMIN_SESSION_PER_USER = 5`, `adminChallenges = new Map()` (`snonce -> { name, saltB64, iterations, expires, ip }`), `ADMIN_CHALLENGE_TTL = 60000`, `ADMIN_CHALLENGE_MAX = 1000`, `contentSessions = new Map()`, `CONTENT_SESSION_MAX = 500`, `CONTENT_IDLE_MS = 12h`, `CONTENT_MAX_MS = 7d`, `CONTENT_COOKIE = 'fb-sid'`.
- `[读码]` `contentCookie(sid, maxAgeSec)` 构造 `fb-sid=<enc>; Path=/; HttpOnly; SameSite=Lax; Max-Age=<sec>`; `server.js` 在 `/api/login` 用 `contentCookie(sid, Math.floor(CONTENT_IDLE_MS / 1000))` 设置 Cookie; `/api/logout` 用 `CONTENT_COOKIE` 清 Cookie 并调用 `dropContentSession(req)`.
- `[读码]` `contentSweep` 每 60 秒清过期内容会话; `adminSweep` 每 60 秒清过期挑战记录与管理会话; 两个定时器均 `unref()`. `createAdminSession` 读取 `getAdminCfg()` 的 `sessTtl/idleMinutes/maxMinutes`, 同设备 (同账号+同 IP+同 UA) 覆盖旧会话, 每人上限 5 条丢最旧 (写 `session.drop` 审计 target `per-user-limit`), 全局上限 200 先 sweep 再丢最旧. `adminSessionFrom` 校验 IP (不匹配写 `session.ip-mismatch` 审计返回 null), TTL 过期删除, 角色实时校验 (非 admin 删除), 通过则 `s.last = now`, `s.role = normRole(rec.role)`.
- `[读码]` `contentSessionFrom` 按 Cookie 找会话, TTL 过期/用户不存在/keyEpoch 不符均删除返回 null, 通过则 `s.last = now` 返回 `{ user: rec.name, session: s }`. `dropUserSessions(name, why)` 清同账号管理会话 (逐条写 `session.drop` 审计 target `why`) 并调 `dropContentSessionsFor`. `dropContentSessionsFor` 清同账号内容会话并写 `diag('content session drop user=<user> reason=<why>')`.
- `[读码]` 直接操作这些 Map 的路由: `handleAdminApi` 的 `/api/admin/logout` (删 `who.session.sidHash` 写 `admin.logout`), `/api/admin/sessions` GET (遍历 `adminSessions`, 过期顺手删除, 输出 `sid: sessPub(s)`, `self`, `idleUntil`, `expiresAt` 等), `/api/admin/session` DELETE (四分支: `?sid=` 用 `findSessionByPub` 与 `adminSessions.delete(key)`; `?others=1` 遍历删除; 远程踢他人 `dropUserSessions`; 远程自踢删 `who.session.sidHash`; 本机 `dropUserSessions`), `/api/admin/config` POST 关闭远程管理时遍历 `adminSessions` 逐条删并写 `session.drop` 审计 target `remote-disabled`; `syncAdminStillValid` 读 `adminSessions.get(sha256Hex(raw))`, IP 不匹配写 `session.ip-mismatch`, 过期删除写 `session.expired`, 角色不符删除写 `session.role-revoked`; `adminChallenge` 用 `adminChallenges.size >= ADMIN_CHALLENGE_MAX` 触发 `adminSweep`, 写入挑战; `adminLoginVerify` 读取并删除挑战 (一次性), 过期/不存在返回 `stale-challenge`.
- `[读码]` 测试中无任何脚本直接引用上述会话内部符号 (`adminSessions`, `contentSessions`, `sessPub` 等); `test/p0fix.mjs` 与 `test/p0-gate.mjs` 只通过真实 HTTP 观察行为与审计/日志文本. `test/admsec.mjs` 检查审计含 `session.ip-mismatch` 等字符串.
- `[读码]` `syncAdminStillValid` 在 `syncReady = true` 附近 (2737 行起), 依赖 `getAdminCfg()`, `clientIp`, `findUser`, `normRole`, `ROLE_ADMIN`, `adminAudit`. `userKeyEpoch` 定义在 1460 行, 依赖 `sha256Hex`, `normRole`.

## 验收标准

1. 新增 `src/session-store.js` (CommonJS, 零第三方依赖, 不读取 `server.js` 私有全局), 导出会话存储能力: 至少包括管理会话与内容会话的创建/读取/删除/按账号清理/按公开标识查找/清扫/挑战记录存取与清理, 以及 Cookie 构造; 依赖 (时钟, 随机数, 哈希, 用户查询, 管理配置, 审计/诊断日志, IP 提取) 通过工厂注入.
2. `server.js` 中会话状态 (三个 Map) 与上述规则函数改为委托模块或薄转发; 所有直接操作 Map 的路由与 `syncAdminStillValid` 改为调用模块方法; 路由对外行为, 审计动作/target, 日志文案, 响应字段, Cookie 属性, TTL/上限/淘汰顺序与提取前一致.
3. 新增 `test/sessionstore.mjs` 覆盖: 管理会话创建/读取/IP 不匹配/过期/角色撤销/同设备覆盖/每人上限/全局上限与审计, 内容会话创建/读取/过期/用户消失/keyEpoch 变化/按账号撤销/diag 文案, 挑战记录一次性与过期, `sessPub`/`findSessionByPub`/`SID_PUB_RE`, `contentCookie` 属性; 纯单元用注入桩, 另加真实临时实例 HTTP 行为对照 (真实 SCRAM 登录, 内容登录, 改密后旧 Cookie 401 等) 或复用既有真实 HTTP 套件并说明.
4. 既有行为回归全部通过: `p0fix` (75), `p0-gate` (54), `p1lock` (52), `configstore` (48), `admcheck` (66), `admsec` (212), `synclive` (120), `trimplan` (51), `admit` (21), `capcheck` (26), `cachecheck` (98), `shutdowncheck` (46), `docacheck` (36), `trayhealthcheck` (36), `fwlint`, `runall --only=doc`. 若某既有套件因内部符号适配而改动, 报告说明改动与理由, 断言不得减少或放宽.
5. `test/runall.mjs` 登记 `sessionstore` 为按需套件 (`groupOnly: true`), 不进默认全量; `commentlint` 仍不超过基线 32.
6. 更新 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 记录本任务; `backup/rollback-T-20261216-04/` 快照哈希可核对; 未提交, 未改真实数据.
7. 独立验收者复核 `[PASS]`.

## 检查命令

```text
node test/sessionstore.mjs
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore
node test/admcheck.mjs
node test/admsec.mjs
node test/synclive.mjs
node test/docacheck.mjs
node test/trayhealthcheck.mjs
node test/trimplan.mjs
node test/admit.mjs
node test/capcheck.mjs
node test/cachecheck.mjs
node test/shutdowncheck.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; `[读码]` 注明文件与符号; 不伪造通过.
- 报告记录迁出的符号, 注入依赖, 路由改动点, 既有测试是否改动及原因, 回滚方法.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 工作区含 T-20261215-01/02, T-20261216-01/02/03 未提交改动; `server.js` 快照 SHA-256 `CD76EBE8DDB46F151399437005D13550670CA2651FC2083D8D65C676954D6256`; 快照在 `backup/rollback-T-20261216-04/`.
