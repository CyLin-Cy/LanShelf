# T-20261230-19 (A-08 + A-12 + A-14) 实施报告

任务编号: T-20261230-19
实施者: lead
完成时间: 2026-12-30
基线提交: 891bb8f (T20 完成)

## 1. 改动摘要

- A-08 src/session-store.js:
  - 新增 applyAdminTtl(): 读取注入 adminCfg(), `idleMs = cfg.sessTtl === false ? Infinity : cfg.idleMinutes * 60000`, `maxMs` 同理.
  - 遍历全部在线管理会话: 先按 `now - s.last > idleMs` 判定, 已超新 idle 的立即删除并写审计 `{ ip, user, via:'remote', action:'session.drop', target:'ttl-changed', ok:true }`; 其余更新 s.idleMs/s.maxMs 并把 s.created/s.last 重置为 now (计时起点=变更时刻).
  - 对所有会话生效, 含此前 Infinity 的会话 (重新开启时限时改为有限值, 不再保留 Infinity). 返回 { updated, dropped }.
  - 导出 applyAdminTtl.
- A-08 src/routes/admin-config.js: 写盘成功并完成 remoteEnabled 关闭清会话之后, 若 `saved.sessTtl/idleMinutes/maxMinutes` 相对 `upd.before` 有变化且 c.applyAdminTtl 为函数则调用一次; 同时改 remoteEnabled 与时限时以 remote-disabled 清场为先.
- A-12 server.js requireAdminInner: 先判 `p.kind === 'account' && p.auth === 'admin-session'` (此时若 remoteEnabled 关返回 remote-off, 开则放行, viaLocal:false); 无会话凭据的回环来源仍 `reason:'denied'`; 非回环且 remoteEnabled 关仍 remote-off. resolvePrincipal 已按 hostAllowed / explicitCrossSite 过滤.
- A-12 配套: sessionStore 解构出 applyAdminTtl 并注入 adminRouteTable ctx 供 admin-config 路由使用.
- A-14 src/routes/admin-config.js:
  - `permTarget = body.permTarget.trim()` 完整值 (不再 slice(0,20)), 账号匹配/permReset 判定/lookupUserPerms 均用完整值.
  - `permTargetDisplay = permTarget.slice(0,20)` 用于写入 permLog.target 与传给 adminCfgDiff 的 scope (审计展示截断不变).
  - 注释同步 A-08/A-14 口径.
- 测试:
  - test/sessionstore.mjs 新增 16 条 applyAdminTtl 断言: 超新 idle 立即撤销+审计; 未超时更新时限并重置 created/last; maxMs 从变更时刻重算; Infinity->有限 (含旧空闲超限被撤与未超限续用); 有限->Infinity; 空表返回 0/0 (139/0).
  - test/q06routes.mjs: mkAC 注入 applyAdminTtl 计数; 新增 TTL 变化调用一次 / 值未变不调用 / 仅 idleMinutes 变化调用 / 仅 uiUnits 变化不调用 4 条; 重写 permTarget 测试为 A-14 语义 2 条 (30 字符账号可匹配且 permLog/diff 截 20; 仅 20 字符前缀账号时 30 字符目标 400 没有这个账号) (1058/0).
  - test/admsec.mjs 新增 9 条: A-12 回环 TCP + Host LAN + 有效会话登录 200 / 管理 API 200 / viaLocal=false user=boss / 错误 Host 拒绝 / 跨站 Origin 拒绝 / logout 200 / logout 后 sid 失效; A-08 关闭时限后此前在线会话 idleUntil/expiresAt 为 null; 重新开启后关时限期间登录的旧会话变为有限 (287/0).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` server.js / src/session-store.js / src/routes/admin-config.js / 修改的测试 | exit 0 |
| `node test/sessionstore.mjs` | 139 通过 / 0 失败 |
| `node test/q06routes.mjs` | 1058 通过 / 0 失败 |
| `node test/admsec.mjs` | 287 通过 / 0 失败 |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 |
| `node test/q08methods.mjs` | 116 通过 / 0 失败 |
| `node test/q01trust.mjs` | 37 通过 / 0 失败 |
| `node test/q09modules.mjs` | 49 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1075 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 |
| `npm test` (quick) | 10/10 通过 |

说明: 改动顺序为先落 session-store/admin-config/server, 再以 sessionstore 单测 + q06routes mock + admsec 集成三段覆盖; admsec 首跑 278/0 保持旧断言, 新增断言后 287/0 全过.

## 3. 残余风险

- applyAdminTtl 会把存活会话的 created/last 都重置为变更时刻: 修改 maxMinutes/idleMinutes 相当于给在线会话续期一次 (任务书要求口径); 若希望缩短后立即按旧 created 截止, 需另定规则.
- 空闲判定不看旧绝对时限: 旧 maxMs 已过但 last 未超新 idle 的会话在变更后重置 created 会重新有效 (与"计时起点重置为变更时刻"一致).
- 回环 TCP + 局域网 Host + 同源头/有效 sid 现在按远程管理员会话处理 (viaLocal=false), 不再被 loopback 短路拒绝; 无凭据回环请求仍被拒.
- permLog.target 仍截 20 字符且配置白名单/读回 (normPermLog) 也截 20, 长账号名在展示/留痕中只显示前缀, 但匹配与 userPerms 键使用完整账号名.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上表全部命令输出; git diff 审阅 (仅 6 个预期文件改动).
- [读码]: session-store.js applyAdminTtl; admin-config.js 匹配与调用位置; server.js requireAdminInner; 三个测试文件新增断言.
- [推断]: 残余风险中的续期/绝对时限重置语义影响面.
