# T-20261218-09 员工报告 (Q-08)

角色: 实施者 lead (基于 analyst-q08 只读分析)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 已完成范围

本报告记录 Q-08 第 1-2 步. 第 3-5 步 (GET 副作用/方法白名单/tls/限速与挑战表) 尚未实施.

## 2. 修改文件

- `server.js`:
  - `EXC_LIMIT` 默认值 10 -> 1: 默认单次 `uncaughtException` / `unhandledRejection` 即受控退出, 保留环境变量可调与显式阈值>1 的累计/衰减机制.
  - `noteServerError`: 达到阈值时写 `diag('fatal kind=<kind> reason=<kind> exitCode=<code> error=<message>')`; `EXC_LIMIT<=1` 时 out.log 写 `致命未捕获异常 (<kind>): 受控退出, 退出码 <code>` 并以异常类型作为 `beginShutdown` 原因; 阈值>1 保留原 `异常过多 ... 主动退出` 与 `too-many-errors` 文案.
  - 审计写入: 新增 `auditHealth` (`writesOk`, `writeFails`, `lastError`, `lastFailAt`, `pending`, `recoveredAt`), 有界 `auditRetryQueue` (最多 100 条), 5 秒重试定时器, `appendAuditRaw` / `flushAuditRetry` / `auditHealthInfo`; `adminAudit` 失败时累计计数/保留待重试记录/写告警与 `diag('audit write failed errno=... pending=...')`, 不阻断管理操作; 恢复时写恢复日志并刷新 `recoveredAt`; 健康 `ok` 表示当前无待重试且已恢复.
  - `DELETE /api/admin/audit`: 只把 `ENOENT` 视为幂等成功; 其他 truncate 错误写 `diag('audit truncate failed errno=...')` 并返回 500, 不写假成功留痕; 清空成功但删除留痕写入失败时返回 500.
  - `/api/admin/audit` 与 `/api/stats` 响应增加 `audit: auditHealthInfo()`.
- `test/q08reliability.mjs` (新增): 28 条专项断言.
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` 待本报告后同步.

## 3. 对应计划要求与行为变化

- 单次未捕获异常/未处理拒绝默认记录原因与退出码后受控退出, 退出码 3; 显式 `EXC_LIMIT>1` 时旧累计/衰减行为保留. `[实测]`
- 审计删除非幂等失败返回 500, 不产生假成功审计; 审计写入失败计数/待重试/告警可见, 故障解除后周期重试落盘并恢复健康. `[实测]`
- 有意变化: 默认异常策略由"记录后继续, 10 次才退"改为"默认致命"; 依赖继续运行的非测试部署需显式设置 `EXC_LIMIT`. `[实测]`
- 回滚方式: 反向应用 `server.js` 与测试/契约 diff; 不执行 git 回滚他人改动.

## 4. 实际执行的检查 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q08reliability.mjs` | 28 通过 / 0 失败 |
| `node test/runall.mjs --iso --only=exccheck,shutdowncheck,statscheck,admcheck,admsec,logpoll,logboundcheck,sbrealtime` | 8/8 通过, 2m08s, exit 0 |

## 5. 未解决事项

- 独立验收未出具.
- 第 3 步: GET 副作用 (`/api/thumbcache` 空登记自动清, `/api/play/status` 启动), 统一 405 + `Allow`, 官方前端调用迁移.
- 第 4 步: `tls` 字段未删除, 当前仅 HTTP 契约未更新.
- 第 5 步: 限速 Map 溢出清空与挑战表硬上限未改.
- 托盘监督器未新增进程退出监听; 当前只验证了服务端受控退出与健康日志, 托盘重启恢复依赖现有健康探活, 未修改 tray*.ps1.
- 审计失败告警目前通过 `/api/stats` 与 `/api/admin/audit` 的 `audit` 字段可见; 设置页 UI 告警条尚未添加.

## 6. 结论

Q-08 第 1-2 步实现与相关回归已完成; 整体 Q-08 仍为 running, 待第 3-5 步与独立验收.

## 7. 第 3-5 步实施补记 (2026-12-18 08:42 +08:00)

以下内容取代上文"第 3-5 步尚未实施"的阶段性表述; 第 1-2 步记录保留为历史.

### 7.1 修改文件与行为

- `server.js`:
  - 新增 `sendMethodNotAllowed(res, allow)`, 写 `Allow` 头并返回 405 JSON `{error}`.
  - 通用 GET 守卫之前仅放行 `POST /api/play/start`; `/api/play/start` 的非 POST 返回 405 `Allow: POST`; `/api/thumbcache` 的非 GET/HEAD/POST 返回 405 `Allow: GET, HEAD, POST`; 其余被通用守卫拒绝的方法返回 405 `Allow: GET, HEAD`.
  - `/api/thumbcache` GET 删除空旧位置自动清写盘与广播, 返回 `prevEmpty: true`; 管理员显式 `POST {action:'prevClear'}` 清理.
  - `/api/play/status` 与 `/api/play/start` 共用实现: `startTask = p === '/api/play/start'`, `wantRetry = startTask && retry=1`; GET 的 retry 不清理取消/失败记录; 只读快照用 `start:false`, 最终调用 `start: startTask`. 只有 POST start 可登记任务/写缓存.
  - `/api/admin/audit`: DELETE 以外的非 GET 返回 405 `Allow: GET, HEAD, DELETE`; 查看权限检查前移到文件状态读取之前.
  - `/api/admin/config`: GET 直接返回 `getAdminCfg()`, 删除由 `LANSHELF_TLS_PFX`/`LANSHELF_TLS_CERT` 拼出的 `tls`; 其他方法 405 `Allow: GET, HEAD, POST`.
  - `authFails`, `adminIpFails`, `adminUserFails` 改用 `src/rate-limit.js` 的 `createBackoffMap`; 删除三处 `size > 1000 -> clear()`.
  - `adminChallenge`: `addChallenge` 返回 false 时回 429 `{error:'登录挑战过多, 请稍后再试', retryAfterSec:60}`, 路由加 `Retry-After: 60` 并记失败审计.
- `src/rate-limit.js` (新增): `createBackoffMap({maxEntries, free, idleMs, now, backoff})` 返回 `{note, waitMs, clear, prune, size, maxEntries}`. 已有 key 满表仍更新; 新 key 满表先清 `until <= now && now-last >= idleMs` 的条目; 仍满返回 false 不插入; 不清空整表.
- `src/session-store.js`: `addChallenge(snonce, rec)` 对新 snonce 满 1000 条先 `adminSweep`, 仍满返回 false; 覆盖已有 snonce 不算新增; 成功返回 true.
- `public/index.html`:
  - `waitRemux`: 显式首次/重试/强制重编码用 `POST /api/play/start` 且带 `retry=1`, 普通轮询用 `GET /api/play/status`; 原生回退分支置 `forceRemux=true` 后下一轮用 `isRetry=true` 显式 POST 启动强制重编码.
  - Q-07 相关: `spAuthClear` 只保留 `cfg.admin.remoteEnabled` 丢弃身份权限快照; 未登录状态下的 401 不重画登录表单, `spOnLogin` 写回当前 `#apErr`.
- `tools/dev/package.mjs`: 白名单增加 `src/rate-limit.js` (22 文件).
- `package.json`, `README.md`: `engines.node` 改为 `>=22`, README 首段说明运行时与测试要求.
- 测试迁移: `test/q08methods.mjs` (新增, 后续扩展至 72 条); `test/sessionstore.mjs` 挑战表硬上限; `test/cachecheck.mjs` 空登记改 GET 纯读 + POST prevClear; `test/transcodecheck.mjs` 新增 `startPlay` 并迁移首次/重试/强制启动; `test/playcancel.mjs`, `test/p0fix.mjs`, `test/admit.mjs`, `test/refusecard.mjs`, `test/mobilecheck.mjs`, `test/selftest.js` 的启动请求与桩/命中串改 POST start; `test/synclive.mjs` dirty 正则窗口; `test/syncaliascheck.mjs` CRLF 基线随 Q-07/Q-08/Q-10 更新.

### 7.2 验证结果 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `src/rate-limit.js` / `src/session-store.js` | exit 0 |
| `node test/q08methods.mjs` | 72 通过 / 0 失败 (退避表溢出与恢复, 挑战表硬上限, 7 条路由方法矩阵 405+Allow 含 admin/sessions, thumbcache GET/HEAD 字节与 mtime 不变, POST prevClear 落盘, admin config 无 tls, `/api/stats` 的 memory/eventLoop/cacheBytes/search/limits 真实字段) |
| `node test/sessionstore.mjs` | 112/0 |
| `node test/cachecheck.mjs` | 100/0 |
| `node test/transcodecheck.mjs` | 131/0 (完整重跑, 含并发 POST start 只起一次, 失败重试, 取消记录, force 重编码) |
| `node test/runall.mjs --iso --only=admit,refusecard,mobilecheck,selftest,playcancel,p0fix,p0gate` | 7/7, 2m23s, exit 0; admit 21/0, refusecard 88/0, mobilecheck 48/0, selftest 284/0, playcancel 19/0, p0fix 75/0, p0gate 54/0 |
| `node test/runall.mjs --iso --only=admui,synclive,syncaliascheck` | 3/3, 1m01s, exit 0; admui 188/0, synclive 120/0, syncaliascheck 58/0 |
| `node test/runall.mjs --only=doc` | 6/6, 4.4s |
| `node test/packagesmoke.mjs` | 46/0/0 跳过, exit 0 (白名单 22 文件) |

说明: 首次 `synclive` 118/2 是与 transcodecheck 并行运行时 ffmpeg 抢占 CPU 导致 3 秒等待超时, 无并行负载单独重跑 120/0; 首次 transcodecheck 在第 15 节发现迁移的 `startPlay` 漏传 `REL()` 前缀, 修正测试参数后完整 131/0. 全量隔离回归 `node test/runall.mjs --iso` 已启动, 结果另见 `docs/work/T-20261218-03/` 与 `status.md`.

全量隔离回归结果: `node test/runall.mjs --iso` 55/56 通过, 17m02s; 唯一失败 `syncgatecheck` 29/2 为 Q-07 集中清理 `SP.admin` 后的形状基线, 更新断言后 `node test/syncgatecheck.mjs` 31/0. 详见 `docs/work/T-20261218-03/batch2-progress.md` 与日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T00-41-25.log`.

### 7.3 仍未完成

- 托盘 `tray-supervisor.ps1` / `tray.ps1` 未增加服务进程退出监听与自动重启; 当前只保证服务端异常受控退出并写原因/退出码.
- 设置页审计写入失败告警条 UI 未实施; 健康状态只在 API 可见.
- `/api/admin/config` 管理员配置保存的乐观重试与审计严格预检未实施.
- 独立验收 `verdict.md` 未出具; Q-08 在冲突台账 C-27 标为 open, 不宣称整体完成.

## 8. 托盘退出监督实施补记 (2026-12-18 09:15 +08:00)

以下内容取代上文"托盘退出监听与自动重启未实施"的阶段性表述; 其余未完成项仍保留.

### 8.1 修改文件与行为

- `tray-supervisor.ps1`:
  - 新增退出监督状态 (`Stopping`, `SupervisorRestarting`, `ExitWatchTimer`, `ExitRestartTimer`, `ExitRestartPending`, `RapidExitCount`, `LastStartAt`, 日志起始偏移, `ServerGeneration`, `ExitGiveUpWarned`).
  - 新增 `Start-ExitWatch` / `Stop-ExitWatch` / `Check-ServerExit` / `Exit-Decide` / `Get-ExitPollMs` / `Get-ExitStableMs` / `Get-ExitMaxRestarts` / `Get-ExitBackoffMs` / `Schedule-ExitRestart` / `Cancel-ExitRestart` / `Invoke-ExitRestart` / `Get-FileLengthOrZero` / `Read-LogSlice` / `Get-ServerExitReason` / `Get-ServerExitCode`. 轮询定时器经 `$script:SupUi.NewTimer` 注入, 默认 1000ms, 可用 `LANSHELF_EXIT_POLL_MS` 覆盖; `LANSHELF_EXIT_WATCH=0` 可关闭.
  - `Check-ServerExit`: 本托盘拉起的服务进程非主动退出且退出码非 0 时进入自动重启; 退出码 0 视为外部正常关闭不重启; 退出码优先取 `server.diag.log` 的 `fatal`/`shutdown begin` 结构化行, 其次 `server.out.log` 的 `退出码 N` 行, 再回退 `Process.ExitCode`, 仍未知按 1 处理. 原因取 `fatal`/`shutdown begin` 的 `reason`, 缺失回退 out.log 或 `unknown`. 解决 Windows PowerShell 5.1 在 `Start-Process -PassThru` 同时重定向 stdout/stderr 时 `Process.ExitCode` 为空的问题.
  - 快速退出定义: 进程存活不足 `Get-ExitStableMs` (默认 60000ms, 可用 `LANSHELF_EXIT_STABLE_MS` 覆盖) 即再次退出; 连续快速退出按 1s/2s/4s... 退避, 单次延迟上限 30s (`LANSHELF_EXIT_BACKOFF_MS` 可覆盖基数); 达到 `Get-ExitMaxRestarts` (默认 3, `LANSHELF_EXIT_MAX` 可覆盖) 后停止自动重启并弹一次 Warning 气泡. 进程稳定存活超过阈值或健康探活成功时清零快速退出计数. 自动重启 `Start-Server` 失败计入上限并继续退避重试; 端口被非本托盘服务占用时停止重启循环, 不接管外部服务.
  - 主动 `Stop-Server` 在 `Stopping=true` 窗口内取消待执行重启定时器并屏蔽退出监听, `finally` 复位; `Restart-Server` 重置快速退出计数并复用同一主动窗口; `Start-Server` 启动时记录日志偏移, 进程代际 `ServerGeneration` 递增, 成功后记录 `LastStartAt`.
  - 健康探活与退出监督共用 `SupervisorRestarting` 互斥; `Health-OnProbeResult` 在退出重启待执行或重启互斥占用时忽略探活结果, 发现本托盘进程已退出时转交 `Check-ServerExit` 不自行重启; `Health-ProbeOnce` 携带进程代际 Tag 并丢弃旧代际的迟到探活结果.
- `tray.ps1`: 主流程在 `Start-HealthWatch` 后调用 `Start-ExitWatch`; 消息循环 `finally` 中在 `Stop-Server` 前调用 `Stop-ExitWatch`.
- `test/trayhealthcheck.mjs`: 单元段扩展注入的 `NewTimer` 桩支持 `Stop`/`Dispose`/`Tick`, 新增退出监督默认值与覆盖, `Exit-Decide`, 原因/退出码解析, `Check-ServerExit` 退出码 3 重启/退出码 0 不重启/主动停止屏蔽/取消待执行定时器/稳定运行清零/快速退出 1s, 2s, 上限告警/外部端口占用停止/启动失败重试上限/健康探活与退出监督互斥/`Start-ExitWatch` 与 `Stop-ExitWatch` 等断言; 真托盘段用 `NODE_OPTIONS=--require` 注入第二个触发文件抛未捕获异常, 验证 `tray.log` 记录 `服务进程退出 pid=... exitCode=3 reason=uncaughtException`, `准备自动重启服务: 第 1 次快速退出, 延迟 200ms`, 新 PID 的 `/api/stats` 200, `server.diag.log` 含 `fatal` 与 `shutdown begin`, 健康探活与退出重启各只发生一次, 总 PID 数为 3; 再经 `/api/shutdown` 验证退出码 0 不自动重启且无新 PID.
- `docs/current/ARCHITECTURE.md` 第 8, 9 节与 `docs/current/CONFLICTS.md` C-27 同步托盘退出监督; C-27 保持 open.

### 8.2 验证结果 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check test/trayhealthcheck.mjs` | exit 0 |
| `node test/trayhealthcheck.mjs` | 156 通过 / 0 失败, exit 0 (含单元与静态边界 116 条, 真托盘 40 条) |
| Windows PowerShell 5.1 `Parser::ParseFile` 检查 `tray-supervisor.ps1` / `tray.ps1` | 零语法错误, 两文件均保留 UTF-8 BOM (EF BB BF) |
| `node test/commentlint.mjs` | 违规 0 处, exit 0 |
| `node test/bomlint.mjs` | 无 BOM 违规, exit 0 |
| `node test/runall.mjs --only=doc` | 6/6 通过, exit 0 (commentlint 违规 0, fwlint 593 文件零全角) |

### 8.3 残余事项

- 托盘退出监督已完成; Q-08 整体仍未完成: 前端设置页审计健康告警条 UI, `/api/admin/config` 管理员配置保存的乐观重试与审计严格预检未实施, 独立验收 `verdict.md` 未出具.
- 真托盘测试未模拟用户点击托盘菜单的"重启服务"与"退出(停止服务)" (菜单事件依赖 WinForms 消息循环); 主动 Stop/Restart 不误触发由单元桩覆盖, 退出清理路径由真托盘到点退出收走 node 覆盖.
- 快速退出上限在真托盘段未实际跑满 (需约 1s+2s 多次重启); 上限与告警气泡由单元桩覆盖.

## 10. 审计健康 UI 与管理员配置锁内合并补记 (2026-12-18 09:30 +08:00)

### 10.1 审计健康告警 UI (子代理 impl-audit-ui)

- `public/index.html`: `SP.audit.health` 初值 null 并由 `/api/admin/audit` 真实响应写入; `spAuditHealthSync` 在 `ok === false` / `pending > 0` / 未恢复的 `lastError` 时显示 `#spAuditHealth` (失败原因, 待重试条数, 累计失败次数); 恢复后隐藏并清空. `spStreamPull` 在 missing 早退前同步健康并刷新告警条, 不重建 `#spAuditText`, 不改 offset/滚动/选区/全屏. `spRenderAudit` 常规与全屏档均渲染告警容器并回填. `au-clear` DELETE 失败后立即重拉审计. `spAuthClear` 清空 `SP.audit.health`.
- `public/app.css`: `.sp-audit-health` 告警条样式.
- `test/q08auditui.mjs` (新增): 真实临时服务 + preload 注入 `fs.appendFileSync` 失败, 覆盖 missing, 恢复, 增量, 全屏, 选区, 滚动, offset 与边界.

`[实测]` `node test/q08auditui.mjs` 子代理与 lead 独立复跑均 29/0; `runall --iso --only=admui,logpoll,sbrealtime,setcheck` 4/4, 5m02s (setcheck 658/0, admui 188/0, sbrealtime 17/0, logpoll 24/0); `syncaliascheck` 58/0 (CRLF 21833), `syncgatecheck` 31/0, `doc` 6/6.

### 10.2 `/api/admin/config` 锁内合并 (lead)

- `server.js` POST `/api/admin/config`: 原实现用请求入口 `before = getAdminCfg()` 计算整份 `next` 后在 updater 锁内 `Object.assign(d, next)`, 并发保存不同字段会互相覆盖. 现把权限/时长/单位/permLog 的全部计算移入 `updateAdminCfg(d => ...)` 互斥段, 以锁内最新 `d` 为基底, 只改请求涉及字段并保留其余字段.
- 校验失败 (目标账号不存在/不是管理员) 在锁内抛出带 `httpStatus/httpMessage` 的错误, `sendCfgSaveError` 返回原 400 文案; 不写盘, 不阻塞后续保存.
- 保存后 `saved = getAdminCfg()`, 差异摘要与远程管理开关比较使用 `upd.before` (锁内实际前值).
- 新增测试: `test/q08methods.mjs` 并发 `idleMinutes=31` 与 `maxMinutes=45` 两次 POST 均 200 且最终两字段均保留; 锁内 400 校验失败后继续保存 `idleMinutes=32` 仍保留 `maxMinutes=45`.

`[实测]` `node --check server.js` exit 0; `node test/q08methods.mjs` 76/0; `runall --iso --only=admsec,admcheck,statscheck` 3/3, 11.5s (admsec 233/0, admcheck 67/0, statscheck 30/0).

### 10.3 剩余

- 审计严格预检 (非幂等变更在审计不可写时直接 500 且不执行) 未实施; 当前审计写入仍为操作后 best-effort 记录 + 健康告警/重试.
- 独立验收 `verdict.md` 未出具; C-27 保持 open.

### 10.4 本轮全量隔离回归 `[实测]`

`node test/runall.mjs --iso` 于 2026-12-18 09:24:25 启动, 17m04s, 新 runall 统计 `COUNTS selected=57 passed=55 failed=1 skipped=1`:

- `p1check` 因环境无 `LS_PASS` 按设计 skipped, exit 0 (不伪造通过).
- 唯一 failed 为 `sputilcheck` 300/1: `spEsc(` 调用点基线 169, 实际 170, 原因是 Q-10 `spIdxHtml` 索引触顶告知新增 1 处 `spEsc(String(limitUsed))`. 更新 `test/sputilcheck.mjs` 基线为 170 后单独复跑 `sputilcheck` 301/0.
- 其余 55 个套件全部 passed, 包括 setcheck 658/0, admui 188/0, admsec 233/0, admcheck 67/0, synclive 120/0, logpoll 24/0, sbrealtime 17/0, selftest 284/0, transcodecheck 不在默认全量但专项 131/0, statscheck 30/0, runallscore 60/0.
- 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T01-24-25.log`, JSON 同路径 `.json`; 失败保留隔离目录 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-iso-bHIpLu` 可手工清理.

## 11. 严格审计语义补记 (2026-12-18 10:08 +08:00)

### 11.1 实现

- `server.js` `adminAudit(rec, opts)`: 新增 `opts.noQueue`; 写失败时仍累计 `writeFails/lastError/lastFailAt` 并告警, 但该成功记录不进入重试队列, 避免假成功审计在恢复后落盘.
- 新增 `adminAuditStrict(rec)`: 先以 `noQueue` 写成功记录; 若失败, 再写一条 `status=500, ok=false, reason='audit-failed'` 的失败审计 (该条写失败时进入有界重试队列), 返回 false.
- `sendJson`: 对已认证 (`req.__adm.ok`) 的普通 API `POST/DELETE` (非 `/api/admin/*`, 未被 `req.__auditDetail` 细粒度记录替代) 在发送响应前写审计, 取代原 `res.on('finish')` 钩子. 成功响应遇到审计写入失败时, 不把成功记录入队, 改记失败审计并返回 HTTP 500 `{error:'管理审计写入失败: ...; 操作可能已生效但未留痕', code:'audit-failed'}`. 操作本身可能已生效, 文档明确该窗口; 失败审计在故障解除后由重试队列落盘.
- `DELETE /api/admin/audit`: 清空后留痕改用 `adminAuditStrict`; 留痕失败返回 500, 不再把假成功留痕入队.
- `POST /api/admin/config`: 保存后审计改用 `adminAuditStrict`; 审计失败返回 500 `管理员配置已保存但审计写入失败: ...` (配置可能已保存, 明确告知).
- 响应上下文: `handle()` 在解析路径后挂 `res.__req/__path/__auditDone`; 移除 finish 钩子, 避免重复审计.

### 11.2 实测 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q08reliability.mjs` | 29/0: 注入 append 失败后 POST `/api/thumbcache` 返回 500 `audit-failed`, 审计文件字节不变无假成功记录, `stats.audit` writeFails>=2/pending>=1/ok=false; 恢复后重试落盘的是 `ok:false, reason:audit-failed` 失败记录; 正常 DELETE 清空仍 200 并留痕 |
| `node test/q08methods.mjs` | 81/0 |
| `node test/q08auditui.mjs` | 29/0 (故障注入期间管理写请求改断言 500 `audit-failed`; 真实失败健康驱动告警条, 恢复后隐藏, offset/选区/滚动/全屏正常) |
| `runall --iso --only=admcheck,admsec,admui,logpoll,sbrealtime,statscheck` | 6/6, 2m39s: admcheck 67/0, admsec 233/0, admui 188/0, logpoll 24/0, sbrealtime 17/0, statscheck 30/0 |

### 11.3 状态

- Q-08 计划五步与后续审计健康 UI/严格审计/托盘退出监督/管理员配置锁内合并均已实现并有专项与定向回归证据; 独立验收 `verdict.md` 尚未出具, 因此 C-27 暂保持 open, 待独立验收确认后关闭.
- 已知语义变化: 审计不可写时, 已认证普通 API 写请求返回 500 且不写成功审计; 操作可能已生效 (无两阶段回滚). 管理端点 `/api/admin/login` 等显式审计仍为 best-effort; 主要配置写入口 (`/api/admin/config`, `DELETE /api/admin/audit`) 已严格化.

## 12. 独立验收与全量隔离回归 (2026-12-18 10:36 +08:00)

- 独立验收员 `verifier-q08` 出具 `verdict.md`: **有条件通过**. 独立实测 `q08reliability` 29/0, `q08methods` 81/0, `q08auditui` 29/0, `trayhealthcheck` 156/0, 定向 adm 6/6, exccheck/shutdowncheck/cachecheck/sessionstore 4/4, 独立探测 1000 次挑战 200 后第 1001/1002 次 429 + Retry-After 60, 真实视频 GET status 不启动任务, 故障下严格审计 500 且不落假成功记录.
- 两项条件: (1) 显式会话/工具路径审计仍 best-effort; (2) GET 零写限于两个端点, touchPlayCache mtime 与 `/api/play` 懒转封装不在范围. lead 在 `lead-acceptance.md` 书面接受并写入 ARCHITECTURE/CONFLICTS C-37; 截断失败也累计审计健康计数并驱动告警, 过时注释已清理.
- 全量隔离 `node test/runall.mjs --iso` (10:16:53 启动): `COUNTS selected=58 passed=57 failed=0 skipped=1`, 17m21s, exit 0. `p1check` 无 `LS_PASS` 按设计 skipped; `q07behavior` 125/0 纳入全量; `setcheck` 658/0, `admsec` 233/0, `admui` 188/0, `synclive` 120/0, `selftest` 284/0, `sputilcheck` 301/0, `runallscore` 60/0. 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T02-16-53.log`, JSON 同路径 `.json`; 临时目录已自动删除.
- Q-08 整改项关闭; 全站 GET 零写与显式审计严格化列为后续可选, 不影响本次验收.

## 9. 前端审计健康告警条实施补记 (2026-12-18 09:21 +08:00)

以下内容取代上文"设置页审计写入失败告警条 UI 未实施"的阶段性表述; 其余未完成项仍保留.

### 9.1 修改文件与行为

- `public/index.html`:
  - `SP.audit` 新增 `health: null`; `spAuthClear` 同步清空 `SP.audit.health`, 重登后由真实响应重新写入.
  - 新增顶层箭头 `spAuditHealthSync`: 读取 `SP.audit.health`, 在 `ok === false` 或 `pending > 0` 或 `lastError` 且未恢复 (`recoveredAt <= 0` 或 `recoveredAt < lastFailAt`) 时显示 `#spAuditHealth` 告警条, 含 `管理审计写入失败`, `错误: <lastError>` 与 `待重试 N 条` (及累计失败次数); 恢复后 `hidden = true` 且清空内容. 仅在签名变化时改 DOM, 使用 `textContent`, 不拼 HTML.
  - `spStreamPull` 在 `await` 后的 guard 检查之后, `missing` 早退之前, 若 `st` 带 `health` 字段且响应含对象 `audit`, 写入 `st.health` 并调用 `spAuditHealthSync`; 不重建 `#spAuditText`, 不改 `off`, 滚动, 全屏类, 选区. 日志状态无 `health` 字段不受影响.
  - `spRenderAudit` 在常规档与全屏档均输出 `#spAuditHealth` 容器 (hidden 初始, 零布局), 重画后用 `SP.audit.health` 回填; 全屏切换和 `spRenderAdmin` 重画保留告警.
  - `au-clear`: DELETE 失败时立即 `await spSyncRestart('audit')`, 让响应中的健康快照驱动告警条; 成功路径保持原逻辑.
- `public/app.css`: 新增 `.sp-audit-health` 告警条样式 (警示色边框/底色/左侧色条, 错误文本 `overflow-wrap:anywhere`, 全屏态边距).
- `test/q08auditui.mjs` (新增): 真实临时服务 + preload 注入 `fs.appendFileSync` 失败, 无凭据本机页面, 覆盖 29 条断言: missing 响应下显示, 恢复隐藏 (lastError 保留), 增量更新不重建 pre / 保持选区与滚动 / offset 不重置, 全屏重画与全屏增量, 判据边界, 最终恢复.
- `test/syncaliascheck.mjs`: CRLF 计数 21774 -> 21833.
- `docs/current/ARCHITECTURE.md` 第 7, 9 节与 `CONFLICTS.md` C-27 同步; C-27 保持 open.

### 9.2 验证结果 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node test/q08auditui.mjs` | 29 通过 / 0 失败, exit 0 |
| `node test/syncaliascheck.mjs` | 58 通过 / 0 失败, exit 0 |
| `node test/syncgatecheck.mjs` | 31 通过 / 0 失败, exit 0 |
| `node test/fwlint.mjs` | 594 文件零全角, exit 0 |
| `node test/commentlint.mjs` | 129 文件违规 0, exit 0 |
| `node test/bomlint.mjs` / `node test/partlint.mjs` | 无 BOM / 3 项通过 0 违规, exit 0 |
| `node test/logpoll.mjs` (LPORT=8951) | 24 通过 / 0 失败, exit 0 |
| `node test/runall.mjs --iso --only=admui,logpoll,sbrealtime,setcheck` | 4/4, 5m02s, exit 0; setcheck 658/0, admui 188/0, sbrealtime 17/0, logpoll 24/0 |

### 9.3 残余

- `/api/admin/config` 管理员配置保存的乐观重试与审计严格预检未实施.
- 独立验收 `verdict.md` 未出具; Q-08 在冲突台账 C-27 仍为 open.
- 告警条更新依赖 `/api/admin/audit` 的流式拉取 (SSE 成功写入广播或 15s 兜底轮询); 审计写入失败时服务端不发广播, 故新失败最多延迟一个兜底周期显示; `au-clear` 失败路径已立即重拉.
