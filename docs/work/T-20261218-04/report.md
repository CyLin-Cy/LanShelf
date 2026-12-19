# T-20261218-04 员工报告 (Q-01)

角色: 实施者 analyst-q01 (只读分析 + 初版代码) + lead (接续实施, 夹具迁移与实测)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`
隔离全量基线: `docs/work/T-20261218-03/baseline.md` (56/56, 17m15s, exit 0)

## 1. 修改文件

- `server.js`:
  - 新增 `isLoopbackIp`, `verifyLocalToken` (常量时间比较), `evaluateSource`, `isTrustedLocalSource`, `resolvePrincipal`, `isDocumentRoutePath`.
  - `hostAllowAddresses` 扩展覆盖非回环 IPv4/IPv6; `adminHostNames` 同时收录 IPv6 与方括号形式.
  - `checkAuth` 改为使用 `resolvePrincipal`: 本机身份仅由 `kind === 'local'` 返回; 管理会话, 内容 Cookie, Basic 分别输出统一 principal; 被拒绝来源返回 `kind:'rejected'`.
  - `requireAdminInner`, `requireLocalPage`, `isLocalPageRequest`, `syncAdminStillValid`, `handleSyncEvents`, `/api/login`, `/api/logout`, `/api/shutdown`, 管理挑战/登录, `handle()` 内容认证入口统一走 `evaluateSource` / `resolvePrincipal`.
  - 回环免密要求: 回环 TCP 来源 + 回环 Host + (有效托盘令牌或同源证据); 仅 GET/HEAD 文档路由且 `Sec-Fetch-Mode: navigate` + `Sec-Fetch-Dest: document` 给予地址栏文档豁免; `/api/*` 与 `/file` 不豁免.
  - 错误 Host 或显式跨站 Origin/Referer/Sec-Fetch-Site 返回 403/401; 局域网 IP 仍走正常认证; `/file` 有效直链 `k` 作为单文件能力凭据, 要求合法 Host 且非显式跨站.
  - `/api/config` 的 `me.viaLocal` 仅在统一 principal 判定本机时为真; 管理挑战/登录审计 `via` 使用统一判定.
- `test/q01trust.mjs` (新增): 34 条专项断言, 覆盖本机同源, 地址栏文档导航, 导航头访问 API 被拒, 错误 Host, 跨站 Origin/Referer/Sec-Fetch-Site, 无来源头, 局域网 IP 正常认证与伪报回环 Host, 托盘令牌正反与局域网来源, 直链能力正反, 管理挑战来源校验.
- 既有测试夹具迁移 (补同源请求头/令牌或调整旧的无来源免密假设; 负向断言保留):
  `test/admcheck.mjs`, `test/admsec.mjs`, `test/admui.mjs`, `test/exccheck.mjs`, `test/gracetailcheck.mjs`, `test/p0-gate.mjs`, `test/p0fix.mjs`, `test/shutdowncheck.mjs`, `test/statscheck.mjs`, `test/synclive.mjs`, `test/capcheck.mjs`, `test/numcheck.mjs`, `test/setovroot.mjs`, `test/mobmenu.mjs`, `test/widecheck.mjs`, `test/landscapecheck.mjs`, `test/logpoll.mjs`, `test/logboundcheck.mjs`, `test/cachecheck.mjs`, `test/playcancel.mjs`, `test/perfcheck.mjs`, `test/gzipcheck.mjs`, `test/docacheck.mjs`, `test/tmodel.mjs`, `test/sbrealtime.mjs`.
- `docs/current/ARCHITECTURE.md`: 第 4 节改写为统一来源判定与 principal 契约; 最后核对日期更新为 2026-12-18.
- `docs/current/CONFLICTS.md`: 追加 Q-01 整改记录 C-23; 最后核对日期更新为 2026-12-18.
- `docs/work/T-20261218-04/*`: 分析, 报告, 状态.

## 2. 对应任务要求与有意行为变化

- 计划要求 1: 唯一 principal 解析与来源可信状态. 已实现 `evaluateSource` + `resolvePrincipal`. `[实测]`
- 计划要求 2: 本机免密同时要求回环 TCP, 回环 Host, 同源证据或托盘令牌. 已实现; 无来源头的回环 API 不再免密. `[实测]`
- 计划要求 3: 局域网 IP 正常认证. 已实现并实测 Basic 认证 200, 无凭据 401, 跨站 Origin 即使带 Basic 仍 403. `[实测]`
- 计划要求 4: 管理接口与内容接口共用来源判断. 已实现, 包括 SSE 复核与登录入口. `[实测]`
- 计划要求 5: 独立来源校验测试. 新增 `test/q01trust.mjs`, 不依赖真实浏览器安全策略. `[实测]`
- 有意收紧: 回环来源但错误 Host, 跨站 Origin/Referer/Sec-Fetch-Site, 无任何来源头的 API 请求不再获得本机身份; 依赖这些旧方式的脚本需改带同源头或使用托盘令牌. 正常本机同源页面, 地址栏访问 `/` 与 `/settings`, 局域网登录, 托盘令牌, 有效直链保持可用. `[实测]`
- 回滚方式: 反向应用本任务对 `server.js`, 测试与契约的 diff; 不执行 git 回滚他人改动.

## 3. 实际执行的检查

### 3.1 专项与相关既有套件 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q01trust.mjs` | 34 通过 / 0 失败 |
| `node test/admcheck.mjs` | 66 通过 / 0 失败 |
| `node test/admsec.mjs` | 212 通过 / 0 失败 |
| `node test/admcrypto.mjs` (经 runall --iso) | 38 通过 / 0 失败 |
| `node test/admui.mjs` (经 runall --iso) | 188 通过 / 0 失败 |
| `node test/synclive.mjs` (经 runall --iso) | 120 通过 / 0 失败 |
| `node test/statscheck.mjs` | 30 通过 / 0 失败 |
| `node test/exccheck.mjs` | 24 通过 / 0 失败 |
| `node test/shutdowncheck.mjs` | 46 通过 / 0 失败 |
| `node test/gracetailcheck.mjs` | 33 通过 / 0 失败 |
| `node test/p0fix.mjs` | 75 通过 / 0 失败 |
| `node test/p0-gate.mjs` | 54 通过 / 0 失败 |
| `node test/cachecheck.mjs` | 98 通过 / 0 失败 |

### 3.2 夹具迁移后的回归 `[实测]`

`node test/runall.mjs --iso --only=capcheck,numcheck,setovroot,mobmenu,widecheck,landscapecheck,logpoll,logboundcheck,cachecheck,playcancel,perfcheck,gzipcheck,docacheck,tmodel,sbrealtime` 中:

- 通过: capcheck 123/0, numcheck 75/0, setovroot 123/0, mobmenu 134/0, widecheck 52/0, landscapecheck 33/0, logpoll 完成, logboundcheck 19/0, playcancel 19/0, perfcheck 完成, gzipcheck 34/0, docacheck 36/0, tmodel 10/0, sbrealtime 17/0.
- cachecheck 首轮 15/1 (其 `jget` 未带同源头), 修正后单跑 98/0.

### 3.3 文档与全量

- `node test/fwlint.mjs`: 修正新写契约行中的全角顿号后, 574 文件零全角, exit 0.
- 基线全量: 56/56 通过, 17m15s, exit 0.
- 修改后首轮全量 `node test/runall.mjs --iso`: 40/56, 16 项失败全部为测试夹具仍按旧的无来源回环免密发送请求, 或契约文档新行全角顿号; 已逐项修正并复跑上述专项通过.
- 批次 1 收口复跑 `node test/runall.mjs --iso`: 56/56 通过, 17m02s, exit 0; 记录见 `docs/work/T-20261218-03/batch1-regression.md`.
- 首轮全量原始日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-17T22-54-17.log`; 收口全量日志 `check-2026-12-17T23-58-20.log`.

## 4. 未解决事项

- 独立验收尚未出具 `verdict.md`.
- 批次 1 收口全量已通过; 12 个 groupOnly 与设备链路不在该默认全量口径内, 由 Q-09 档位治理继续覆盖.
- 地址栏文档豁免仅覆盖 `/`, `/settings`, `/index.html`, `/settings.html`; 若后续新增页面路由需同步 `isDocumentRoutePath`.
- 远程内容与远程管理仍允许无 Origin/Referer 的合法 Host 脚本客户端 (按 lead 决策保留), 显式跨站一律拒绝.
- 反向代理或异常 Host 不再享受本机免密, 属计划有意收紧; 未实现代理 Host 白名单.

## 5. 结论

Q-01 核心实现与专项/相关回归已完成, 状态提交为 review, 等待独立验收.
