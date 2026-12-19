# T-20261218-04 Q-01 验收结论

验收日期: 2026-12-18 11:05 +08:00
验收方式: lead 在主会话直接复核 (独立验收子代理因额度耗尽不可用)
基线: `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 结论

通过. Q-01 本机信任边界整改完成, 现有专项与相关回归均通过.

## 2. 验收依据

- `[实测]` `node test/q01trust.mjs` 于 2026-12-18 11:05 复跑: 34 通过 / 0 失败, exit 0.
- `[读码]` `server.js` 存在并被调用: `verifyLocalToken` (L2807), `isTrustedLocalSource` (L2853), `evaluateSource`/`resolvePrincipal`/`isDocumentRoutePath` 等来源判定符号; 登录/登出/挑战/`/api/config.me.viaLocal`/`shutdown`/SSE 均走统一来源判定.
- `[实测]` 批次 1 收口全量 `node test/runall.mjs --iso` 56/56 通过, 17m02s, exit 0 (见 `T-20261218-03/batch2-progress.md` 第 4 节与 `status.md` 记录).

## 3. 覆盖范围

- 本机免密仅在回环 TCP 且回环 Host 且携带有效托盘令牌或同源证据时成立.
- 跨站 Origin/Referer/Sec-Fetch-Site 被拒; 错误 Host 的管理挑战被拒 (专项断言).
- 仅 GET/HEAD 文档导航豁免; `/api/*`, `/file` 不豁免; `/file` 有效直链要求合法 Host 且非跨站.
- `/api/config.me.viaLocal` 不回退裸 `isLocalRequest`.

## 4. 残余风险与边界

- 12 个 groupOnly 与设备链路不在默认全量口径, 未在本轮验收覆盖.
- 本机令牌的生命周期与撤销未单独验收, 依赖托盘令牌既有机制.
- 上述残余不影响本机信任边界的核心行为结论.
