# T-20261230-19 (A-08 + A-12 + A-14): 会话时限重算, 回环管理会话放行, permTarget 不截断匹配

任务编号: T-20261230-19
目标: 修复审查结论 A-08, A-12, A-14.
- A-08: 会话时限 (sessTtl/idleMinutes/maxMinutes) 只在 createAdminSession 快照, 从关到开旧会话 (Infinity) 仍永不过期.
- A-12: 回环 TCP 上仅凭 X-Admin-Sid 的管理会话被 requireAdmin 的 `if (p.source.loopback) return denied` 提前拒绝 (remoteEnabled 开启时登录 200 但后续 API 401 且无法 logout).
- A-14: permTarget 截断到 20 字符后再匹配账号, 20 字符前缀账号会被静默命中, 长账号名无法设单独权限.
允许修改的文件: src/session-store.js, src/routes/admin-config.js, server.js, test/sessionstore.mjs, test/q06routes.mjs, test/admsec.mjs, docs/work/T-20261230-19/.
只读范围: src/routes/users.js, src/rate-limit.js.
明确排除的事项: 不改用户账号名字长度限制; 不改 remoteEnabled 关闭时清会话语义; 不改 T20 的审计/退避/405/IPv6 改动; 不提交 (由 lead 验收提交).
验收标准:
1. A-08: session-store 新增 applyAdminTtl(): 取当前 adminCfg() 计算新 idleMs/maxMs (sessTtl 关 -> Infinity, 开 -> 分钟*60000); 对全部在线管理会话先按 now-last 判空闲超新 idleMs 的立即删除并审计 session.drop target=ttl-changed; 其余更新 idleMs/maxMs 并把 created/last 重置为变更时刻; 对所有会话生效 (含此前 Infinity 会话, 不再保留旧快照). admin-config 写成功且 sessTtl/idleMinutes/maxMinutes 相对 before 发生变化后调用 applyAdminTtl (在 remoteEnabled 关闭清会话之后).
2. A-12: requireAdminInner 对 p.kind account 且 auth admin-session 的回环来源同样放行 (remoteEnabled 开启时), hostAllowed/非跨站过滤仍由 resolvePrincipal 保证; 无会话凭据的回环来源仍 denied; remoteEnabled 关闭仍返回 remote-off.
3. A-14: permTarget 用 trim 后完整字符串匹配账号 (大小写不敏感), 不再截 20; permLog.target 与 adminCfgDiff/审计展示仍用 20 字符截断值.
检查命令: node --check server.js src/session-store.js src/routes/admin-config.js; node test/sessionstore.mjs; node test/q06routes.mjs; node test/admsec.mjs; node test/admcheck.mjs; node test/q08methods.mjs; node test/q01trust.mjs; node test/q09modules.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 891bb8f (T20 完成)
