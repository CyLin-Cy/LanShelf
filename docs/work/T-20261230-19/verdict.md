# T-20261230-19 (A-08 + A-12 + A-14) 验收结论

任务编号: T-20261230-19
验收者: lead
验收日期: 2026-12-30
基线提交: 891bb8f

[PASS] 接受

## 复核依据

- [读码] src/session-store.js: applyAdminTtl 计算新 idleMs/maxMs (sessTtl 关 -> Infinity, 开 -> 分钟*60000); 对全部在线会话先按 now-last > idleMs 立即删除并写 session.drop target=ttl-changed 审计; 其余更新 idleMs/maxMs 并把 created/last 重置为 now; 对所有会话生效 (含 Infinity 旧快照); 导出并注入 server.js/admin-config 路由.
- [读码] src/routes/admin-config.js: TTL 字段变化 (saved 与 upd.before 比较 sessTtl/idleMinutes/maxMinutes) 且 remoteEnabled 清场之后调用 applyAdminTtl; permTarget 用 trim 后完整值匹配账号/permReset, permTargetDisplay 截 20 用于 permLog.target 与 adminCfgDiff.
- [读码] server.js requireAdminInner: 有效 admin-session (含回环来源但 Host 合法且非跨站) 在 remoteEnabled 开启时放行且 viaLocal=false; 无会话回环来源仍 denied; remoteEnabled 关闭时 admin-session 返回 remote-off.
- [实测] 独立复跑: sessionstore 139/0 (16 条 applyAdminTtl 断言), q06routes 1058/0 (TTL 调用时机 + A-14 匹配与展示截断), admsec 287/0 (9 条 A-12 回环会话与 A-08 集成断言), admcheck 67/0, q08methods 116/0, q01trust 37/0, q09modules 49/0, fwlint 1075 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 时限变更会重置存活会话的 created/last (相当于续期一次), 系任务书约定的"计时起点重置为变更时刻".
- 回环 TCP + 局域网 Host + 有效 sid 现在按远程管理员处理, 不再 loopback 短路.
- 长账号名仅在 permLog/审计展示中截 20, 匹配与 userPerms 键使用完整名.
- 未跑完整 --iso 全量门禁.
