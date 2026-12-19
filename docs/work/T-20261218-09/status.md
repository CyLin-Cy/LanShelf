# T-20261218-09 状态
任务编号: T-20261218-09
当前状态: accepted (独立验收有条件通过, lead 已书面接受条件, 见 `verdict.md` 与 `lead-acceptance.md`)
当前负责人: lead
已完成的交付:
- 只读分析 `analysis.md`.
- 第 1 步: 默认 `EXC_LIMIT=1`, 单次 `uncaughtException` / `unhandledRejection` 写 `fatal kind=... reason=... exitCode=3` 后受控退出; 保留显式阈值累计模式.
- 第 2 步: 审计写入失败计数/告警/有界重试/恢复, `auditHealthInfo` 暴露在 `/api/stats` 与审计读取响应; `DELETE /api/admin/audit` 仅 ENOENT 幂等, 其他截断或留痕失败返回 500.
- 第 3 步: `GET/HEAD /api/thumbcache` 纯读, 空旧位置返回 `prevEmpty` 不写盘; `GET/HEAD /api/play/status` 纯读且忽略 retry 清理; 新增 `POST /api/play/start`; 前端 `waitRemux` 首次/重试/强制重编码改 POST 启动, 轮询 GET; 新增 `sendMethodNotAllowed`, 关键路由 405 带 `Allow`, admin/audit 读分支限 GET/HEAD 且权限检查前移.
- 第 4 步: 删除 `/api/admin/config` 的 `tls` 字段, 服务仅明文 HTTP.
- 第 5 步: 新增 `src/rate-limit.js` 有界退避表替换三张失败 Map (满表不清空, 已有 key 可更新, 空闲过期后接纳新 key); `src/session-store.js` `addChallenge` 满表清扫后仍满返回 false; `POST /api/admin/challenge` 满表返回 429 + `Retry-After: 60`. 打包白名单增加 `src/rate-limit.js`.
- 测试: 新增 `test/q08methods.mjs` 80 通过 / 0 失败 (含 `/api/admin/sessions` 方法矩阵, `/api/stats` 可观测性与列表缓存预算字段, 管理员配置并发保存/校验失败后继续保存, 大目录跳过缓存与总预算淘汰); `test/sessionstore.mjs` 112/0; `test/cachecheck.mjs` 100/0; `test/q08reliability.mjs` 28/0 (既有); 迁移后 `transcodecheck` 131/0, `selftest` 284/0, `playcancel` 19/0, `p0fix` 75/0, `p0gate` 54/0, `admit` 21/0, `refusecard` 88/0, `mobilecheck` 48/0; `admui` 188/0, `synclive` 120/0, `syncaliascheck` 58/0; `packagesmoke` 46/0; `doc` 6/6; 新增审计健康告警 UI 专项 `test/q08auditui.mjs` 29/0 (lead 独立复跑), 相关 `runall --iso --only=admui,logpoll,sbrealtime,setcheck` 4/4 通过.
- `/api/admin/config` POST 改为锁内基于最新配置合并并保留其他字段; 锁内校验失败返回 400 且不阻塞后续保存; `q08methods` 并发字段保存断言通过; `runall --iso --only=admsec,admcheck,statscheck` 3/3 通过 (233/0, 67/0, 30/0).
- 全量隔离 `node test/runall.mjs --iso` (09:24:25 启动): `COUNTS selected=57 passed=55 failed=1 skipped=1`, 17m04s; `p1check` 无 `LS_PASS` 按设计 skipped; 唯一 failed `sputilcheck` 300/1 为 Q-10 新增 1 处 `spEsc(` 后基线 169->170 漂移, 更新断言后单独复跑 301/0. 其余 55 套件全部 passed. 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T01-24-25.log`.
- 严格审计: `adminAudit(rec,{noQueue})` 成功记录失败不入重试; `adminAuditStrict` 失败改记 `status=500,ok=false,reason=audit-failed` 失败审计并入队; `sendJson` 对已认证普通 API POST/DELETE 响应前写审计, 失败返回 500 `audit-failed`; DELETE audit clear 与 POST admin config 改用严格审计. `q08reliability` 29/0, `q08methods` 81/0, `q08auditui` 29/0, `runall --iso --only=admcheck,admsec,admui,logpoll,sbrealtime,statscheck` 6/6 (2m39s).
- 全量隔离: `node test/runall.mjs --iso` 55/56 (17m02s), 唯一失败 `syncgatecheck` 29/2 是 Q-07 后 `SP.admin` 写点基线; 更新断言后 `syncgatecheck` 31/0. 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T00-41-25.log`.
- 文档: `ARCHITECTURE.md` 第 6, 9 节与 `CONFLICTS.md` C-27 已同步.
- 托盘退出监督 (T-20261218-09 子任务 impl-tray): `tray-supervisor.ps1` 新增 `Start-ExitWatch`/`Check-ServerExit`/`Exit-Decide` 等, 服务进程非主动退出且退出码非 0 (含退出码 3) 时按 1s/2s/4s 退避自动重启, 快速退出达 3 次停止并弹 Warning, 退出码 0 不重启, 主动 Stop/Restart 屏蔽退出监听并取消待执行重启, 健康探活与退出监督共用互斥与进程代际避免双重启; `tray.ps1` 主流程启动并在 finally 停止退出监督; `test/trayhealthcheck.mjs` 156 通过 / 0 失败 (单元 + 真托盘退出码 3 自动重启, 退出码 0 不重启); `ARCHITECTURE.md` 第 8, 9 节与 `CONFLICTS.md` C-27 已同步托盘段落, C-27 仍为 open.
- lead 独立复跑 `node test/trayhealthcheck.mjs`: 156 通过 / 0 失败, exit 0; 真托盘日志确认健康探活重启一次, 退出码 3 非主动退出 (`reason=uncaughtException`) 后自动重启一次且无双重启, 退出码 0 外部关闭不重启, 托盘退出收走全部子 node. 日志 `%TEMP%\lanshelf-check\tray-q08-lead.log`.
- 前端审计健康告警条 (T-20261218-09 子任务 impl-audit-ui): `public/index.html` 新增 `SP.audit.health`, `spAuditHealthSync`, `#spAuditHealth` 告警条与 `au-clear` 失败重拉; `spStreamPull` 在 missing 早退前写入真实响应中的 `audit` 健康并只更新告警条, 不重建 `#spAuditText`, 不重置 offset; `spRenderAudit` 常规档/全屏重画按状态回填; `public/app.css` 新增 `.sp-audit-health`; 新增 `test/q08auditui.mjs` 29 通过 / 0 失败 (真实 append 失败注入: missing/恢复/增量/全屏/选区/滚动/offset/判据边界); `syncaliascheck` 58/0 (CRLF 21833), `syncgatecheck` 31/0, `fwlint` 594 文件零全角, `commentlint` 0 违规, `bomlint` 无 BOM, `partlint` 3/0; `runall --iso --only=admui,logpoll,sbrealtime,setcheck` 4/4 (setcheck 658/0, admui 188/0, sbrealtime 17/0, logpoll 24/0), 5m02s; `ARCHITECTURE.md` 第 7, 9 节与 `CONFLICTS.md` C-27 已同步, C-27 仍为 open.
独立验收: `verdict.md` (verifier-q08) 有条件通过; lead 书面接受两项范围条件 (显式审计 best-effort 例外与 GET 副作用两个端点口径) 见 `lead-acceptance.md`; 截断失败现在也累计审计健康计数并驱动告警, 过时注释已清理, `q08reliability` 复跑 29/0.
全量隔离回归 (10:16:53 启动): `COUNTS selected=58 passed=57 failed=0 skipped=1`, 17m21s, exit 0; `p1check` 无 `LS_PASS` 按设计 skipped; 新增 `q07behavior` 125/0 纳入全量; `sputilcheck` 301/0; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T02-16-53.log`.
未解决/后续可选: 全站 GET 零写 (流 token/显式 POST 媒体) 不在 Q-08 范围; 将 auditToolPath 与会话生命周期审计严格化列为后续可选; 全量隔离回归需在下一轮覆盖当前严格审计与并行任务改动.
最后更新时间: 2026-12-18 10:36 +08:00
