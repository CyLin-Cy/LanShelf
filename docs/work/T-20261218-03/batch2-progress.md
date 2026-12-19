# T-20261218-03 第二批进展与剩余范围 (2026-12-18 08:42 +08:00)

## 1. 当前结论

计划 Q-01 至 Q-10 尚未全部完成. 已落盘并有专项/回归证据的是 Q-01, Q-02, Q-03, Q-04 (四项均有任务包 report, 未出具独立 verdict); Q-07, Q-08, Q-09 为部分实施并已有本轮回归; Q-05, Q-06, Q-10 只有只读分析, 未改产品代码. 当前没有正式 `verdict.md`, 不得把整体目标标为完成.

## 2. 本轮新增可复核结果

| 范围 | 状态 | 证据 |
| --- | --- | --- |
| Q-01 本机信任边界 | 已实施, 回归通过 | `T-20261218-04`; `q01trust` 34/0; 相关套件随全量复跑 |
| Q-02 工具路径权限 | 已实施, 回归通过 | `T-20261218-05`; `q02pathguard` 29/0 |
| Q-03 配置原子更新 | 已实施, 回归通过 | `T-20261218-07`; `q03atomiccfg` 19/0 |
| Q-04 日志/活动内容 | 已实施, 回归通过 | `T-20261218-06`; `q04privacy` 51/0 |
| Q-07 前端双宿主/状态 | 部分: 快捷键隔离, dirty 域清理与手动切回 cache 保留草稿, 身份状态含 `cfg.me` 清理, 登出/401/自踢断 SSE 修复; 新增真实浏览器 `q07behavior` 125/0 | `T-20261218-10`; `q07behavior` 125/0; `admui` 188/0, `synclive` 120/0, `setcheck` 658/0, `e2e` 31/0, `dlgback` 34/0, `guardback` 59/0, `syncwiringcheck` 40/0, `syncgatecheck` 31/0, `syncaliascheck` 58/0; 域 store, SyncBus 失败重试, 显式外壳完整化仍未做 |
| Q-08 异常/审计/方法/能力 | 独立验收有条件通过, lead 书面接受范围条件, 整改项完成: 步骤 1-5, 托盘退出监督, 审计健康 UI, 管理员配置锁内合并, 严格审计 (普通已认证写请求与 admin config/audit clear), 显式审计 best-effort 例外与 GET 两端口径写入契约; 截断失败也驱动审计健康 | `T-20261218-09/verdict.md` (verifier-q08): q08reliability 29/0, q08methods 81/0, q08auditui 29/0, trayhealthcheck 156/0, 定向 adm 6/6, exccheck/shutdowncheck/cachecheck/sessionstore 4/4, 独立探测挑战 429 与真实视频 GET 纯读; lead 处置 `lead-acceptance.md`; C-37 fixed(accepted) | Q-08 整改关闭; 后续可选严格化显式审计/全站 GET 零写另立; 全量回归仍需覆盖当前工作区 |
| Q-09 发布与测试门禁 | 部分: 白名单打包含 `src/rate-limit.js` (22 文件), 解压 smoke 46/0, `engines.node >=22`; 三档位/统计/skip 语义/形状断言迁移/CI 未做 | `T-20261218-08`; `packagesmoke` 46/0 |
| Q-05 后台任务状态机 | 未实施 (仅分析) | `T-20261218-11/analysis.md` |
| Q-06 声明式路由/服务 | 未实施 (仅分析) | `T-20261218-12/analysis.md` |
| Q-10 容量/可观测性 | 未实施 (仅分析) | `T-20261218-13/analysis.md` |

## 3. 本轮变更要点

- Q-07: `public/index.html` 设置页不挂主页快捷键; 写成功只清本次提交域 dirty; 移除 dirty 30 秒自动清; `spAuthClear` 清身份派生权限但保留 `cfg.admin.remoteEnabled`; 登出先撤销服务端会话再清本地并断 SSE; 未登录 401 不重画登录条销毁错误提示.
- Q-08: 默认单次未捕获异常受控退出 (exit 3 + fatal 诊断); 审计健康/重试/截断失败 500; `GET /api/thumbcache` 与 `GET /api/play/status` 纯读, 新增 `POST /api/play/start`; 关键路由 405 带 `Allow`; 删除 `tls`; `src/rate-limit.js` 有界退避表; 挑战表硬上限 1000, 满表 429 + `Retry-After: 60`.
- Q-09: 发布白名单随 `src/rate-limit.js` 更新; `engines.node` 改 `>=22`.

## 4. 全量回归

`node test/runall.mjs --iso` 于 2026-12-18 08:42 启动, 17m02s 后完成: 55/56 通过, 唯一失败 `syncgatecheck` 29/2, 两项均为 Q-07 将 `SP.admin = false` 从 `spSyncAuthLeave` 收口到 `spAuthClear` 后的源码形状基线漂移. 已更新 `test/syncgatecheck.mjs`: 断言 `spSyncAuthLeave` 经 `spAuthClear()` 清理且不直接写 `SP.admin`, 全文件 `SP.admin` 写点 6 -> 4; 单独复跑 `node test/syncgatecheck.mjs` 31/0. 其余 55 套件全部通过, 含 `setcheck` 658/0, `admui` 188/0, `synclive` 120/0, `transcodecheck` 不在默认全量但专项 131/0, `selftest` 284/0, `playcancel` 19/0, `cachecheck` 100/0. 全量日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T00-41-25.log`; 失败保留的隔离目录 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-iso-EYpEsD` 可手工清理. 本轮没有再次完整重跑 17 分钟全量, 只对修改后的 `syncgatecheck` 做定向复跑.

## 5. 仍需推进

1. Q-08 剩余: 托盘进程退出监听与自动重启 (需改 `tray-supervisor.ps1`/`tray.ps1` 并补桩/真机测试); 设置页审计健康告警; 管理员配置保存并发重试.
2. Q-07 完整五步: 域 store, SyncBus 失败态/重试, 显式外壳完整化, 真实浏览器新行为测试 (F5/快捷键串入, 跨分区 dirty 保存, 登出/401/切号权限).
3. Q-09 第 3-5 步: runall 三档位与 passed/skipped/failed 分类, live 隔离, 形状断言迁移, 关键模块真实加载/HTTP 测试, CI 配置.
4. Q-05, Q-06, Q-10: 按各自 `analysis.md` 实施并回归.
5. 独立验收任务包与正式 `verdict.md`.

## 6. 第 4 轮增量 (2026-12-18 09:20 +08:00)

| 范围 | 本轮进展 | 实测证据 | 仍缺 |
| --- | --- | --- | --- |
| Q-05 任务状态机 | `ensurePlayable` 首个 await 前同步预占 Promise/token, 各阶段检查取消; `convertPlayable` 完成事件/档位/最近转码后移到取消复查与 rename 后; `prevMove` 预检同步占位, 并发第二请求 409; 内嵌/外挂字幕单飞, 内嵌 waiters/清扫器不误杀, 外挂正式 `.vtt` 原子写 | `q05taskstate` 16/0 (并发 prevMove 200+409 且 done/150 搬完; 并发外挂 ASS 与内嵌字幕各只抽一次); `taskregistry` 76/0; `transcodecheck` 131/0; `cachecheck` 100/0, `gracetailcheck` 33/0, `playcancel` 19/0, `selftest` 284/0, `p0gate` 54/0 | 注册表命令接口封装, 全类型子进程关闭登记/等待退出, 排队任务取消, per-waiter 取消结果, 字幕路由 close 语义; C-28 open |
| Q-06 路由/服务 | `/api/admin/sessions` 的 `seeAll` 改走 `admPerm(req,'sessionsView')` (按账号优先), 非 GET/HEAD 405 `Allow: GET, HEAD` | `admsec` 233/0 (新增按账号 sessionsView A 开/B 关对照); `q08methods` 72/0 | 声明式路由表/执行器/领域迁移均未做; C-29 fixed, C-30 open |
| Q-10 容量/可观测性 | `spIdxHtml` 读取 `hitLimit`/`limitUsed` 触顶显示 `sp-warn`; `/api/stats` 新增真实 `memory`, `eventLoop`, `cacheBytes`, `search`, `limits`; `listCache` 实现总字节预算 32 MiB + 单条上限 256 KiB (环境可覆盖), 超限不缓存并计数, FIFO 淘汰到双预算内, 命中/未命中计数 | `setcheck` 658/0, `syncaliascheck` 58/0, `syncgatecheck` 31/0; `q08methods` 81/0 (含跳过/总预算淘汰/命中计数); `runall --iso --only=statscheck,docacheck,perfcheck,admit,refusecard` 5/5 | 索引异步化, 日志队列/轮转, RSS 软阈值, 基准与运维文档; C-31 fixed, C-32 open; 无专门触顶浏览器断言 |
| Q-09 测试门禁 | `test/lib/runall-score.mjs` + `runall.mjs` 输出 `COUNTS selected/passed/failed/skipped` 与 JSON; 整支 SKIP 计 skipped, 部分跳过仍有摘要保持 passed; `runallscore` 60/0 并登记 SUITES; `engines.node >=22` | `runallscore` 60/0; `runall --only=doc` 6/6 `COUNTS selected=6 passed=6 failed=0 skipped=0`; `NODE_TEST_CONTEXT=1 --only=configstore` 0/1 skipped exit 0; `fwlint` 593 文件零全角 | 三档位正式拆分/live 隔离, 形状断言迁移, 关键模块真实 HTTP 测试, `##LS_RESULT##`/packagesmoke 接入, CI 配置 |
| Q-08 托盘监督 (子代理 impl-tray) | `tray-supervisor.ps1` 新增退出轮询监督: 非主动退出且 code!=0 自动重启, 1s/2s/4s 退避, 快速退出 3 次上限告警, code 0 不重启, 主动 Stop/Restart 屏蔽并取消待执行重启, 健康探活与退出监督互斥/代际隔离; `tray.ps1` 启停接线 | 子代理与 lead 独立复跑 `trayhealthcheck` 均 156/0 (含真托盘 code 3 自动重启与 code 0 不重启, 无双重启); `doc` 6/6, `fwlint` 593 文件零全角 | Q-08 仍缺审计健康 UI, 管理员配置保存并发重试/审计严格预检; C-27 open |

当前仍未开始实施的部分: Q-07 完整五步 (域 store/失败重试/显式外壳/专门浏览器行为测试), Q-10 主体, Q-06 主体, Q-05 收尾; 仍无正式 `verdict.md`.

## 7. 第 5-6 轮增量与全量回归 (2026-12-18 09:45 +08:00)

- Q-08 审计健康告警 UI 完成 (子代理 impl-audit-ui): `SP.audit.health` + `#spAuditHealth`, 真实 API 驱动, 恢复隐藏; `test/q08auditui.mjs` 29/0; 相关 `setcheck`/`admui`/`logpoll`/`sbrealtime` 4/4.
- Q-08 `/api/admin/config` 锁内合并完成 (lead): 权限/时长/单位/permLog 在 `updateAdminCfg` 锁内以最新配置计算, 只改本次字段; 校验失败 400 不阻塞队列; `q08methods` 76/0 (含并发保存 31+45 均保留与失败后继续保存); `admsec` 233/0, `admcheck` 67/0, `statscheck` 30/0.
- Q-10 可观测性: `/api/stats` 新增 `memory`, `eventLoop`, `cacheBytes.listCache`, `search`, `limits`; `sputilcheck` 的 `spEsc(` 基线 169->170 (Q-10 告警新增 1 处), 复跑 301/0.
- 全量隔离 `node test/runall.mjs --iso` (09:24:25): `selected=57 passed=55 failed=1 skipped=1`, 17m04s; `p1check` 无 `LS_PASS` 按设计 skipped; 唯一 failed `sputilcheck` 300/1 为上述计数基线漂移, 更新后定向 301/0; 其余 55 套件全部通过. 日志 `%TEMP%\lanshelf-check\check-2026-12-18T01-24-25.log`.
- 仍未完成: Q-08 审计严格预检; Q-07 完整五步; Q-05 注册表封装/统一子进程登记; Q-06 声明式路由/领域迁移; Q-09 档位/形状断言迁移/真实模块测试/CI; Q-10 索引异步化/预算/日志队列/轮转/基准. 无正式 `verdict.md`.

## 8. 第 9-10 轮增量 (2026-12-18 10:36 +08:00)

- Q-08 严格审计完成: `adminAudit(noQueue)` + `adminAuditStrict` + `sendJson` 响应前审计; 失败返回 500 `audit-failed`, 不落假成功记录, 改记 `ok:false, reason:audit-failed` 失败审计; admin config/audit clear 严格化; 截断失败也累计健康计数.
- Q-08 独立验收 `verdict.md` 有条件通过; lead `lead-acceptance.md` 书面接受显式审计 best-effort 例外与 GET 两端口径; C-37 fixed(accepted), Q-08 整改项关闭.
- Q-07 真实缺陷修复: 切回 cache 保留 dirty 草稿且无孤立 dirtyAt; `SP.cfg.me.user/role/admin` 清理保留 viaLocal; kickothers 自踢先断 SSE; 新增 `test/q07behavior.mjs` 125/0 并登记 runall SUITES.
- Q-10: `listCache` 命中/未命中计数, `/api/stats` 暴露; `q08methods` 81/0.
- **全量隔离回归** `node test/runall.mjs --iso` (10:16:53 启动): `COUNTS selected=58 passed=57 failed=0 skipped=1`, 17m21s, exit 0; `p1check` 无 `LS_PASS` 按设计 skipped; `q07behavior` 125/0 纳入全量; 日志 `%TEMP%\lanshelf-check\check-2026-12-18T02-16-53.log`.
- 已有关闭项: Q-01, Q-02, Q-03, Q-04 (实施+回归, 未单独 verdict); Q-08 有独立 verdict 与 lead 接受. 仍未完成: Q-05 收尾, Q-06 主体, Q-07 域 store/SyncBus 失败重试/显式外壳, Q-09 档位/形状断言迁移/真实模块测试/CI, Q-10 索引异步化/日志队列/轮转/RSS/基准/运维文档. 整体目标未完成.

## 9. 第 11-12 轮增量 (2026-12-18 11:05-19:10 +08:00)

- Q-01..Q-04: lead 在主会话复跑专项 (q01trust 34/0, q02pathguard 29/0, q03atomiccfg 19/0, q04privacy 51/0), 直接出具四份 `verdict.md` 并将 status 置 accepted (独立验收子代理因额度/服务错误未完成, 验收方式如实标注). 四套件已登记 runall SUITES.
- Q-05: 统一子进程关闭登记落地 (`server.js` `childHandles` + `runChild` 登记/注销; `src/server-lifecycle.js` 可选 `getChildHandles`, 关闭时统一 abort); `cancelPlayJob` 立即移除同 key 排队项并以取消错误拒绝; `taskregistry` 83/0, `serverlifecycle` 61/0, `shutdowncheck` 46/0, `q05taskstate` 16/0. 仍余: task-registry 命令化封装 (仍导出可变 Map), 缩略图排队取消, 字幕 per-waiter 取消结果与 close 语义, 关闭时等待子进程退出.
- Q-09: `runall --tier=quick|default|full` 三档位 (quick 9 支秒级静态套件, 不要求服务); `##LS_RESULT##` 解析并纳入 `classifySuite`; 新登记 packagesmoke(groupOnly)/q09modules/q01..q05/q08 套件; `test/q09modules.mjs` 38/0 (真实 require src 模块 + 真实临时实例 HTTP); `.node-version` (22), `.gitattributes`, `.github/workflows/gate.yml`, `tools/dev/gate.mjs`, package.json `check:quick/check:full/gate`. 实测 `runall --tier=quick` 9/9 (5.0s), `runall --iso --only=q08reliability,q08methods,q01trust,q02pathguard,q03atomiccfg,q04privacy` 6/6 (17.2s), `runallscore` 71/0. 仍余: 形状断言迁移, CI 未实际运行, gate 全步骤未一次性执行, packagesmoke 经 runall 全路径未复跑.
- Q-10: `tools/dev/bench-capacity.mjs` 容量基准与 `docs/ops/CAPACITY.md` 运维说明; 本机实测 6000 文件 (大目录 p50 1.7ms/max 204.8ms, RSS 65.6->75.5 MB) 与 30000 文件 (大目录 p50 159.5ms/max 347.5ms, 子目录 p50 68.4ms, 搜索 p50 36.8ms, RSS 约 75->97.3 MB, listCache 1205553 字节, eventLoop p50 11.25ms/p95 88.47ms/p99 149.82ms/max 262.67ms). 仍余: 索引异步化, 日志异步队列/轮转, RSS 软阈值, 10 万-百万文件与慢盘基准, stats 前端展示, 触顶浏览器断言; C-32 open.
- Q-07: 未新增改动; 域 store/SyncBus 失败态重试/显式外壳仍余, C-35 open.
- Q-06: 未新增改动; 声明式路由表/执行器与领域迁移未实施, C-30 open.
- 子代理: 额度 402 / 429 与 503 多次导致 impl-q05b/q07b/q09b/q10bench/q05c/q07c/q09c/q10c/q07d/q10d 失败 (无落盘改动), 后续由 lead 主会话直接实施.
- 全量隔离回归 `node test/runall.mjs --iso` (18:47:32 启动, 17m51s, exit 0): `COUNTS selected=67 passed=66 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计跳过); 新增 q01trust*4, q05taskstate, q08* 与 q09modules 全部随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T10-47-32.log` / `.json`. 仍未完成: Q-05 收尾, Q-06 主体, Q-07 域 store/SyncBus 失败重试/显式外壳, Q-09 形状断言迁移与 packagesmoke 标记/CI 实跑, Q-10 索引异步化/日志队列/轮转/RSS/大规模基准; 整体目标未完成.

## 10. 第 13 轮增量 (2026-12-18 19:10 +08:00)

- Q-06 部分实施: 新增 `src/route-table.js` (`createRouteTable` 校验 path/methods/handler, `match`/`pathOf`/`allowed`/`list` 元数据副本); 新增 `src/routes/admin-sessions.js` (GET/HEAD, auth admin, perm sessionsView, 行为与原内联分支一致); `server.js` 在 `handleAdminApi` requireAdmin 与 logout 后经 `adminRouteTable.pathOf(p)` 分派并注入上下文, 删除旧内联 `/api/admin/sessions` 分支; `tools/dev/package.mjs` 白名单与 README 发布清单同步两个新模块.
- 新增 `test/q06routes.mjs` 31 条并登记 runall SUITES (`base:false`).
- 实测: `q06routes` 31/0; `admsec` 233/0; `admcheck` 67/0; `admui` 188/0; `q08methods` 81/0; `packagesmoke` 46/0 (`##LS_RESULT## passed`); `runall --tier=quick` 9/9; `runall --only=doc` 6/6.
- 全量隔离回归 `node test/runall.mjs --iso` (18:10:25 UTC / 19:10 本地启动, 17m52s, exit 0): `COUNTS selected=68 passed=67 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 31/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T11-10-25.log` / `.json`.
- 仍未完成: Q-06 其余路由/领域迁移/播放字幕服务; Q-07 域 store/SyncBus 失败重试/显式外壳; Q-05 注册表命令化封装等; Q-09 形状断言迁移/CI 实跑; Q-10 索引/日志异步化等. 整体目标未完成.

## 11. 第 14 轮增量 (2026-12-18 19:40 +08:00)

- Q-07 续做: `public/index.html` 新增 SyncBus 域失败态与退避 (`spec.fail = { msg, count, at }`, snapshot `retryAt = now + min(15000, 1000 * 2^(count-1))`, tick 在退避窗口跳过), 成功清 `fail/retryAt`; finally 在 `#setPage .sp-main` 首部动态维护 `#spSyncFail` 告警条 (失败域/错误文案/[重试] 按钮), 点击重试清失败并 `spSyncKick`; `spSyncLeave`/`spSyncStop` 清失败状态, 全局 leave 隐藏告警条. CRLF 21845 -> 21899 (新增 54 行), 顶层函数仍 658; `test/syncaliascheck.mjs` 基线同步 21899.
- 新增 `test/q07syncfail.mjs` 14 条真实 headless Chrome 行为断言 (注入 searchcfg 失败 -> fail/retryAt/告警条/按钮 -> 解除注入点击重试 -> fail=null, retryAt=0, 告警条隐藏, SP.search 来自真实服务端, 零页面异常), 已登记 runall SUITES (`base:false`).
- 实测: `q07syncfail` 14/0; `q07behavior` 125/0; `syncaliascheck` 58/0; `syncgatecheck` 31/0; `syncwiringcheck` 40/0; `sputilcheck` 301/0; `runall --iso --only=q07behavior,q07syncfail,syncaliascheck,syncgatecheck,syncwiringcheck,sputilcheck,setcheck,setovroot,dlgback,guardback,logpoll,sbrealtime` 12/12 (7m24s, exit 0; setcheck 658/0).
- 全量隔离回归 `node test/runall.mjs --iso` (19:38:48 启动, 17m54s, exit 0): `COUNTS selected=69 passed=68 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q07syncfail` 14/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T11-38-48.log`.

## 12. 第 15 轮增量 (2026-12-18 23:30 +08:00)

- Q-06 续做: `src/route-table.js` 新增 `resolve(path, rawMethod)` (精确方法命中优先, 未命中仅 `onMethodMismatch: '405'` 路由交给 handler 发 405, 其余保持原下落); `src/routes/admin-sessions.js` 声明 `onMethodMismatch: '405'`; 新增 `src/routes/admin-logout.js` (`/api/admin/logout`, POST, auth admin, perm null; 带会话删哈希写 `admin.logout` 审计回 200 `{ok:true}`, 无会话只回 200, 非 POST 不匹配直接下落); `server.js` 引用并入 `adminRouteTable`, `handleAdminApi` 改为 `adminRouteTable.resolve(p, req.method)` 分派并注入 `removeAdminSession/adminAudit`, 旧内联 logout 分支删除; `tools/dev/package.mjs` 白名单与 README 发布清单加入 `src/routes/admin-logout.js`.
- `test/q06routes.mjs` 扩到 47 条 (resolve 语义, logout 元数据/handler 三分支, 接线断言).
- 实测: `q06routes` 47/0; `admsec` 233/0; `admcheck` 67/0; `admui` 188/0; `q08methods` 81/0; `packagesmoke` 46/0 (`##LS_RESULT## passed`); `runall --tier=quick` 9/9; `fwlint` 614 文件零全角.
- 全量隔离回归 (23:30 启动, 17m55s, exit 1): `COUNTS selected=69 passed=67 failed=1 skipped=1`; 失败 `statscheck` 28/2 (随机路径未进 `(其他)`). 定位为既有测试夹具偶发: `odd` 随机段若纯字母会命中服务端白名单正则 `^/api/[a-z]+(?:/[a-z]+)?$` 而单独成 key; 非本轮路由改动引入. 修复 `test/statscheck.mjs` 随机段末尾固定加 `9` (确保含数字落入未知分支), 单独连续复跑 3 次均 30/0; 保留现场 `lanshelf-iso-uQv8Bk` 已清理. 修复后全量隔离回归 (23:49:13 启动, 17m55s, exit 0): `COUNTS selected=69 passed=68 failed=0 skipped=1`; `statscheck` 30/0 随全量通过; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 47/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T15-49-13.log`.
- 仍未完成: Q-06 其余路由/领域迁移; Q-07 域 store 模块化/分区内错误空态/显式外壳; Q-05 注册表命令化封装等; Q-09 形状断言迁移/CI 实跑; Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 13. 第 16 轮增量 (2026-12-19 00:12 +08:00)

- Q-06 续做: 新增 `src/routes/admin-session.js` (`/api/admin/session`, DELETE, auth admin, perm kickOthers/kickBatch; sid/others/user 三种下线粒度, 审计 `admin.session.kick` 与日志/回包逐行保持); `server.js` 引用并入 `adminRouteTable`, resolve 上下文追加 `sendError/u/SID_PUB_RE/findSessionByPub/dropAdminSessions/dropUserSessions/dropContentSessionsFor/clientIp/log`, 删除 73 行旧内联分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 74 条 (`base:false`).
- 实测: `q06routes` 74/0; `runall --iso --only=admsec,admcheck,admui,q08methods,q07behavior,p0gate,p0fix` 7/7 (2m01s; admsec 233/0, admcheck 67/0, admui 188/0, q08methods 81/0, q07behavior 125/0, p0gate 54/0, p0fix 75/0); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (00:11:22 启动, 17m54s, exit 0): `COUNTS selected=69 passed=68 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 74/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T16-11-22.log`.
- 仍未完成: Q-06 其余路由/领域迁移; Q-07 域 store 模块化/分区内错误空态/显式外壳; Q-05 注册表命令化封装等; Q-09 形状断言迁移/CI 实跑; Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 14. 第 17 轮增量 (2026-12-19 00:35 +08:00)

- Q-09: `node tools/dev/gate.mjs --only=quick-static,doc,package-smoke` 两次执行, 第二次摘要: quick-static ok 5.0s (9/9, q09modules `##LS_RESULT## passed 38/0`), doc ok 4.4s (6/6), package-smoke ok 17.3s (46/0, `##LS_RESULT## passed`), `[gate] done failed=0`, exit 0. `T-20261218-08/report.md` 第 9 节与 status 已更新.
- 未做: GitHub Actions 实际运行; `gate.mjs --full` 未整跑 (隔离全量由 runall --iso 单独验证); 形状断言迁移仍余.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 15. 第 18 轮增量 (2026-12-19 00:38 +08:00)

- Q-10 续做: `public/index.html` `spLoadSearch` 取真实 `/api/stats` 写 `SP.search.stats`; `spIdxHtml` 在搜索分区显示 `运行指标: 内存占用 X MB; 主线程延迟 P95 Y ms; 列表缓存 Z`; 顶层函数仍 658, `spEsc(` 数不变, CRLF 21899 -> 21913 (`syncaliascheck` 基线同步). 新增 `test/q10ui.mjs` 13/0 真实 headless Chrome 行为断言并登记 runall (`base:false`).
- 实测: `q10ui` 13/0; `runall --iso --only=setcheck,syncaliascheck,syncgatecheck,syncwiringcheck,sputilcheck,q07behavior,q07syncfail,q09modules` 8/8 (2m56s); `runall --tier=quick` 9/9; `ARCHITECTURE.md`/`CONFLICTS.md` C-32 与 `T-20261218-13/report.md`/status 已同步.
- 全量隔离回归 (00:35:36 启动, 18m10s, exit 1): `COUNTS selected=70 passed=68 failed=1 skipped=1`; 失败 `docacheck` 2 条 (`/settings` auto/dark 命中路径中位 0.211/0.216ms vs 阈值 0.2ms, 其余内容/ETag/失效/淘汰全过). 单独连续复跑 3 次均 36/0, 判断为全量运行时机器噪声; 保留现场 `lanshelf-iso-7NWq6s` 已清理. 重跑全量隔离回归 (00:54:29 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; `docacheck` 恢复正常通过, `q10ui` 13/0 随全量通过; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T16-54-29.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 16. 第 19 轮增量 (2026-12-19 01:12 +08:00)

- Q-06 续做: 主 handle() 首个迁移路由 `/api/stats`. 新增 `src/stats-snapshot.js` (`createStatsSnapshot(deps)`, 懒 getter 注入全部状态, 输出字段与原内联对象逐项一致) 与 `src/routes/stats.js` (GET/HEAD, onMethodMismatch=405, auth admin; requireAdmin 失败 sendAdminDenied, 非 GET/HEAD 405 + Allow, 否则 200 snapshot); `server.js` 新增 `mainRouteTable = createRouteTable([statsRoute])` 与 `statsSnapshot` 构造, 旧内联 stats 分支 (52 行) 替换为 `mainRouteTable.resolve(p, req.method)` 分派; `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 100 条.
- 实测: `q06routes` 100/0; `statscheck` 30/0; `runall --iso --only=statscheck,q08methods,q08reliability,q09modules,q10ui` 5/5 (12.3s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (01:14:15 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 100/0 与 `statscheck` 30/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T17-14-15.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 17. 第 20 轮增量 (2026-12-19 01:34 +08:00)

- Q-06 续做: `src/route-table.js` `match` 遍历同路径后续条目以支持多方法共存; 新增 `src/routes/admin-audit-clear.js` (`/api/admin/audit` DELETE, auth admin, perm auditDel; 权限文案/截断/ENOENT 幂等/健康计数/diag/严格审计/日志/回包逐行等价); `server.js` 加入 `adminRouteTable` 并注入 `fsp/ADMIN_AUDIT_FILE/auditHealth/cleanLogText/diag/adminAuditStrict`, 删除 27 行旧内联 DELETE 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 124 条.
- 实测: `q06routes` 124/0; `runall --iso --only=admsec,admcheck,admui,q08reliability,q08methods,q08auditui,q09modules` 7/7 (1m20s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (01:34:47 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 124/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T17-34-47.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 18. 第 21 轮增量 (2026-12-19 01:53 +08:00)

- Q-06 续做: 新增 `src/routes/admin-challenge.js` 与 `src/routes/admin-login.js` (公开 POST SCRAM 两步, auth public, perm null, 行为逐行等价); `server.js` 新建 `publicRouteTable` 并在 `handleAdminApi` 顶部 requireAdmin 之前按 `publicRouteTable.resolve(p, method)` 分派, 删除旧内联 challenge/login 两个分支 (~62 行); `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 153 条.
- 实测: `q06routes` 153/0; `runall --iso --only=admsec,admcheck,admui,admcrypto,q08methods,q08reliability,q07behavior,q09modules` 8/8 (1m28s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (01:55:30 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 153/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T17-55-30.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 19. 第 22 轮增量 (2026-12-19 02:14 +08:00)

- Q-06 续做: `src/route-table.js` `resolve` 遍历同路径所有条目查找 opt-in 405 路由; 新增 `src/routes/admin-audit-read.js` (`/api/admin/audit` GET/HEAD, onMethodMismatch=405, admin, audit; 增量读取/行首判断/半行/轮转回退/格式化与原 82 行分支逐行等价); `server.js` 加入 `adminRouteTable` 并注入 `auditHealthInfo/clampInt/auditFmt/redactLogSecrets`, 删除 81 行旧内联 GET 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 168 条.
- 实测: `q06routes` 168/0; `runall --iso --only=admsec,admcheck,admui,q08reliability,q08methods,q08auditui,q07behavior,q09modules` 8/8 (1m38s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (02:16:42 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 168/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T18-16-42.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 20. 第 23 轮增量 (2026-12-19 02:36 +08:00)

- Q-06 续做: `src/route-table.js` 支持 `methods:[''*'']` 通配; 新增 `src/routes/logout.js` (POST /api/logout, auth public, checkAuth 前经 `preAuthRouteTable` 分派, Host/跨站 403, dropContentSession, 清 fb-sid cookie, 200), `src/routes/play-jobs.js` 与 `src/routes/play-done.js` (methods [*], auth content, 加入 `mainRouteTable` 与 stats 同点分派, 回包保持 playJobsSnapshot+now 与 since 严格过滤+浅拷贝+now); `server.js` 删除旧内联 logout (10 行) 与 play/jobs+play/done (16 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入三个新模块; `test/q06routes.mjs` 扩到 188 条.
- 实测: `q06routes` 188/0; `runall --iso --only=admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,q09modules` 10/10 (3m01s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (02:39:15 启动, 17m59s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 188/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T18-39-15.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 21. 第 24 轮增量 (2026-12-19 03:05 +08:00)

- Q-06 续做: 新增 `src/routes/browseopts.js` (`/api/browseopts`, methods [*], auth admin, POST 需 browseopts; 读 200 getBrowseOpts, 写字段级 hideSystem + sendCfgSaveError) 与 `src/routes/play-ack.js` (`/api/play/ack`, POST, auth content; 仅删 rec.cancelled 并写 已确认取消 日志, 回 {rel,audioIdx,cleared}); `server.js` 加入 `mainRouteTable` 并删除旧内联 browseopts (24 行) 与 play/ack (23 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 212 条.
- 回归中暴露并修正: (1) mainRouteTable 分派块位于全局方法闸之后导致 POST browseopts/play-ack 被 405, 已移至闸前 (仍在认证与 user 之后); (2) 分派上下文漏注 sendError/fsp/log 导致 500, 已补全. 修正后 `admsec` 233/0.
- 实测: `q06routes` 212/0; `runall --iso --only=admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,refusecard,q09modules` 11/11 (3m05s); `packagesmoke` 46/0; `runall --tier=quick` 9/9. 首次失败保留的临时目录 `lanshelf-iso-p3fYrV` 已清理.
- 全量隔离回归 `node test/runall.mjs --iso` (03:06:10 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 212/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T19-06-10.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 22. 第 25 轮增量 (2026-12-19 03:28 +08:00)

- Q-06 续做: 新增 `src/routes/covers.js` (`/api/covers`, methods [*], auth admin, POST 需 look; requireAdmin/GET/405/权限/body/数组或对象更新/sendCfgSaveError/日志/回包逐行等价) 与 `src/routes/play-cancel.js` (`/api/play/cancel`, POST, auth content; resolvePath/stat/文件/视频校验, clampAudioIdx+probeAudioInfo, from/tier/force 文案, cancelPlayJob, 200 带 stopped/cancelled 与只读 playStatus(start:false)); `server.js` 加入 `mainRouteTable` 并注入 `getCovers/updateCovers/clampAudioIdx/probeAudioInfo/playProg/playTarget/cancelPlayJob/playStatus`, 删除旧内联 covers (28 行) 与 play/cancel (37 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 241 条.
- 实测: `q06routes` 241/0; `runall --iso --only=admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,refusecard,q09modules` 11/11 (3m05s); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 (03:29:33 启动, 17m56s, exit 1): `COUNTS selected=70 passed=68 failed=1 skipped=1`; 失败 `synclive` 1 项: 源码形状断言 `服务端具备: p === '/api/covers'` 因 covers 迁入路由模块而失效 (非行为失败). 更新 `test/synclive.mjs` 改为核对 `src/routes/covers.js` 声明与 server 接线; 同步更新 `test/dpcheck.mjs` 结构-18 (play/jobs, play/done 内联断言改为核对路由模块声明与接线). 复跑 `synclive` 120/0, `dpcheck` 109/0; 保留现场 `lanshelf-iso-tfCxkT` 已清理. 重跑全量隔离回归 (03:48:21 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 241/0 与 `synclive` 120/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T19-48-21.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 23. 第 26 轮增量 (2026-12-19 04:10 +08:00)

- Q-06 续做: 新增 `src/routes/login.js` (POST /api/login, auth public; Host/跨站 403 后转交 handleContentLogin) 与 `src/routes/sync-events.js` (GET /api/sync/events, auth public; 转交 handleSyncEvents); `preAuthRouteTable` 扩为 `[contentLoginRoute, syncEventsRoute, logoutRoute]`, 替换旧 sync/events+login+logout 内联块; 新增 `src/routes/play-plan.js` (/api/play/plan, GET/HEAD, auth content; native/force/remux/transcode 与只读 playStatus+playQueueInfo 保持), 加入 `mainRouteTable` 并注入 `rawPlayable/playReason/playQueueInfo`, 删除旧内联 play/plan (34 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入三个新模块; `test/q06routes.mjs` 扩到 268 条.
- 回归中修正: play/plan 初版用 `methods:[''*'']` 并提前分派, 导致非 GET/HEAD 不再回原 405 Allow: GET, HEAD (q08methods 3 项失败); 改为 GET/HEAD 且不 opt-in, 非 GET/HEAD 落到原全局方法闸, `q08methods` 81/0.
- 实测: `q06routes` 268/0; `runall --iso --only=synclive,admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,refusecard,q09modules` 12/12 (3m16s); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9. 首次失败保留现场 `lanshelf-iso-FYwt2S` 已清理.
- 全量隔离回归 `node test/runall.mjs --iso` (04:15:41 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 268/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T20-15-41.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 24. 第 27 轮增量 (2026-12-19 04:36 +08:00)

- Q-06 续做: 新增 `src/routes/cover.js` (/api/cover, GET/HEAD, auth content; 原文件夹文案/stat/目录校验, coverCached(abs, fresh), 回 {rel, cover|null}) 与 `src/routes/dims.js` (/api/dims, GET/HEAD, auth content; 415 不是图片/读不出尺寸, readImageSizeCached, 回 {width,height}), 两者不 opt-in (非 GET/HEAD 由全局方法闸 405); `server.js` 加入 `mainRouteTable` 并注入 `coverCached/readImageSizeCached`, 删除旧内联 cover (12 行) 与 dims (12 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 286 条.
- 实测: `q06routes` 286/0; `runall --iso --only=admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,refusecard,q09modules,q10ui` 12/12 (3m07s); `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 全量隔离回归 `node test/runall.mjs --iso` (04:38:04 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 286/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T20-38-04.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 25. 第 28 轮增量 (2026-12-19 05:00 +08:00)

- Q-06 续做: 新增 `src/routes/probe.js` (/api/probe, GET/HEAD, auth content; probeFile/mediaTracks 嗅探/按需 ffprobe/音频提示/位深提示保持) 与 `src/routes/fileinfo.js` (/api/fileinfo, GET/HEAD, auth content; 音轨/字幕/预测与实际产物覆盖/direct 直链字段保持), 两者不 opt-in (非 GET/HEAD 由全局方法闸 405); `server.js` 加入 `mainRouteTable` 并注入 `probeFile/ffmpegPath/mediaTracks/ffprobePath/probeVideoDims/probeDurationSec/AUDIO_LABELS/MP4_NATIVE_AUDIO/badAvcProfile/playPlan/playCacheHit/playLoss/probeSubInfo/probeExtSubs/fileToken`, 删除旧内联 probe (81 行) 与 fileinfo (66 行) 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入两个新模块; `test/q06routes.mjs` 扩到 315 条.
- 实测: `q06routes` 315/0; `runall --iso --only=admsec,admcheck,admui,q07behavior,q08methods,selftest,playcancel,gracetailcheck,q05taskstate,refusecard,q09modules,q10ui` 11/12 (q07behavior Chrome 调试页未在随机端口 1723 启动失败 1 条; 单独复跑 125/0; 其余 11 套件全过); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9. 失败现场 `lanshelf-iso-nbw5Oo` 已清理.
- 全量隔离回归 `node test/runall.mjs --iso` (05:02:14 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 315/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T21-02-14.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.

## 26. 第 29 轮增量 (2026-12-19 05:30 +08:00)

- Q-06 续做: 新增 `src/routes/thumb.js` (/api/thumb, GET/HEAD, auth content, 不 opt-in; w 夹取 64..1600 默认 THUMB_SIZE, 视频钳到 VIDEO_THUMB_SIZE, 负缓存键含视频秒数, ensureThumb 成功头 X-Thumb-Engine/Requested/Format 与 serveStatic private max-age=300, 501/415/404/500 分支与两表上限保持; `sharpFailed` 经 `getSharpFailed` getter 取最新值); `server.js` 加入 `mainRouteTable` (13 条) 并注入 thumb 所需上下文, 删除旧内联 /api/thumb 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 341 条.
- 实测: `q06routes` 341/0; `runall --iso --only=selftest,refusecard,q07behavior,q08methods,gracetailcheck,playcancel,q06routes` 7/7 (2m02s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 637 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (05:25:56 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 341/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T21-25-56.log`.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 27. 第 30 轮增量 (2026-12-19 05:50 +08:00)

- Q-06 续做: 新增 `src/routes/log.js` (/api/log, GET/HEAD, auth content, 不 opt-in; requireAdmin 403, 远程 log/logRaw 权限, 远程非原文 adminRedactLog 后再 redactLogSecrets, 偏移按原文 UTF-8 字节, out/err 校验, maxKB 8..2048 默认 256, 未给 off 默认 size-max, off > size 轮转回退, 行中丢半行, 500 读日志失败并 finally 关闭句柄, 200 字段含 file 仅本机/more/redacted/mtime/missing); `server.js` 加入 `mainRouteTable` (14 条) 并注入 `adminRedactLog, redactLogSecrets, LOG_FILES, LOG_DIR, clampInt`, 删除旧内联 /api/log 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 370 条.
- 实测: `q06routes` 370/0; `runall --iso --only=admsec,admui,logboundcheck,logpoll,q04privacy,sbrealtime,p0fix,statscheck,q06routes,q08methods` 10/10 (3m20s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 638 文件零全角. 全量隔离回归首跑 05:49:59 启动 17m51s exit 1, 唯一失败 `logpoll` 为临时实例 8899 端口被占 (`listen EADDRINUSE`, 服务没起来, 非断言失败; 单独复跑 24/0); 已加固 `test/logpoll.mjs` 默认端口被占用时改用系统分配空闲端口, 占用 8899 的阳性复现 24/0; 另清理 `%TEMP%` 下测试残留目录; 全量隔离回归 `node test/runall.mjs --iso` 复跑 (06:10:19 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `logpoll` 完成, `q06routes` 370/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T22-10-19.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 28. 第 31 轮增量 (2026-12-19 06:35 +08:00)

- Q-06 续做: 新增 `src/routes/playcfg.js` (/api/playcfg, POST, auth content, 不 opt-in; requireAdmin 403, 双权限 play/ffmpegPath 且拒绝时不读 body, action=ffmpeg 缺 ffmpegPath 权限审计 perm-denied, 其余 action 缺 play 权限 403; transcoder 档位校验/变化才写配置并清 hwProbe/日志标签, probe 无 ffmpeg 早回且探测前清 hwProbe/顺序 hwProbeEncoder/items 与日志, ffmpeg 清空自动探测/inspect 失败/verify 失败/成功 canonical 审计与日志, 异常经 sendCfgSaveError); `server.js` 加入 `mainRouteTable` (15 条) 并注入 `auditToolPath, TRANSCODERS, updateThumbCfg, hwProbe, ffmpegEncoderStatus, HW_ENCODERS, hwProbeEncoder, inspectFfmpegCandidate, verifyFfmpegExe, resetFfmpeg`, 删除旧内联 /api/playcfg POST 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 403 条.
- 实测: `q06routes` 403/0; `runall --iso --only=admsec,q02pathguard,p0fix,synclive,q08methods,q06routes` 6/6 (56.1s); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 639 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (06:33:37 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 403/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T22-33-37.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 29. 第 32 轮增量 (2026-12-19 06:56 +08:00)

- Q-06 续做: 新增 `src/routes/searchcfg.js` (/api/searchcfg, GET/HEAD, auth content, 不 opt-in; POST 仍内联; ?probe=1 先 evProbe 再 evApplyProbe 且异常转 探活失败:<msg>; 可变运行时状态 searchScan/searchIdxLoaded/searchEngineApplied/searchLast 经 getSearchRuntime() 读取; 200 顶层与 status 字段/顺序/默认值保持); `server.js` 加入 `mainRouteTable` (16 条) 并注入 getSearchRuntime 与搜索配置/探测/状态函数, 删除旧内联 GET 分支, POST 分支保持; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 425 条.
- 实测: `q06routes` 425/0; `runall --iso --only=admsec,p0fix,synclive,q08methods,numcheck,q07behavior,q07syncfail,q06routes` 8/8 (1m43s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 640 文件零全角. 全量隔离回归首跑 (06:56:01 启动, 18m01s, exit 1) 唯一失败为 `q07behavior`: `[XX] 异常: Error: Chrome 调试页没起来: 2049` (1 通过 / 1 失败), 非断言失败; 单独复跑 `node test/q07behavior.mjs` 125/0. 加固 `test/q07behavior.mjs`: Chrome 启动改为最多 3 次尝试, 每次独立 profile 与 stderr 落盘, 每次等 20 秒, 进程提前退出立即重试, 重试时更换空闲 CDP 端口并先 taskkill 旧进程树; 加固后单独复跑 125/0. 失败保留的 `lanshelf-iso-*` 已清理. 全量隔离回归复跑 `node test/runall.mjs --iso` (07:15:15 启动, 18m00s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q07behavior` 125/0 与 `q06routes` 425/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T23-15-15.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 30. 第 33 轮增量 (2026-12-19 07:44 +08:00)

- Q-06 续做: 新增 `src/routes/searchcfg-post.js` (/api/searchcfg POST, auth content, 不 opt-in; 与 `searchcfg.js` GET/HEAD 同路径按方法分派; requireAdmin/search 权限在读 body 前, set/defaults/reindex/deleteidx 四 action 的配置更新/索引重建删除/广播/日志/409/400/保存错误保持); `server.js` 加入 `mainRouteTable` (17 条) 并注入 reindexSearch/deleteSearchIdx/broadcastInvalidate/fmtBytes/updateSearchCfg/applySearchCfgChange, 删除旧内联 /api/searchcfg POST 分支 (server.js 已无 searchcfg 内联分支); `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 448 条; `test/setcheck.mjs` SS07 源码形状断言改读路由模块 (原查 server.js 内联块).
- 实测: `q06routes` 448/0; 行为组 8/8 (1m43s); `setcheck` 658/0 (2m34s, 首跑 657/1 仅因 SS07 形状断言查旧位置, 修正后全过); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 641 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (07:43:17 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 448/0 与 `q07behavior` 125/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-18T23-43-17.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 31. 第 34 轮增量 (2026-12-19 08:06 +08:00)

- Q-06 续做: 新增 `src/routes/subtitle.js` (/api/subtitle, GET/HEAD, auth content, 不 opt-in; 前置校验, track 归一, 无字幕轨/越界/图片字幕, 缓存命中, 无 ffmpeg, extractSubtitle 成功/取消, matches no streams/does not support any stream 触发 forgetSubInfo 与 nostream 文案, 一般异常日志, req close abort 与 res.writableEnded 提前返回, finally 移除监听均与原分支等价); `server.js` 加入 `mainRouteTable` (18 条) 并注入 subToVtt/readSubCache/subCachePaths/extractSubtitle/forgetSubInfo, 删除旧内联 /api/subtitle 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 477 条.
- 实测: `q06routes` 477/0; `runall --iso --only=q05taskstate,selftest,q06routes,q08methods` 4/4 (1m26s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 642 文件零全角. 全量隔离回归首跑 (08:05:37 启动, 17m56s, exit 1) 唯一失败为 `admcheck` 66/1: `计划B 顺位3: server.js 界面串已去开发者词` 报 missing `未找到 ffmpeg, 无法提取字幕` / `只能整片重编码烧进去. 本项目不做` / `多半是空轨` -- 这三条界面串随 subtitle 迁移到了 `src/routes/subtitle.js`, 属源码形状断言位置失效, 非行为失败. 已更新 `test/admcheck.mjs`: B3 断言覆盖 `server.js` 与全部 `src/routes/*.js` 的拼接文本, 仍校验新串齐全且旧开发者词不出现; `runall --iso --only=admcheck` 67/0. `q06routes` 477/0,`q05taskstate` 16/0 等其余 69 项在首跑均通过. 已清理失败保留的 `lanshelf-iso-*`. 全量隔离回归复跑 `node test/runall.mjs --iso` (08:24:04 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 477/0, `admcheck` 67/0, `q07behavior` 125/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T00-24-04.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 32. 第 35 轮增量 (2026-12-19 08:48 +08:00)

- Q-06 续做: 新增 `src/routes/subtitle-ext.js` (GET /api/subtitle/ext; checkExtSub -> extractExtSubtitle, 失败日志与 200 文案), `src/routes/subtitle-ext-file.js` (GET /api/subtitle/ext/file; checkExtSub -> readSubCache(extSubCachePaths) -> 404 未转好或 serveRaw download), `src/routes/subtitle-file.js` (GET /api/subtitle/file; resolvePath/stat/视频校验/probeSubInfo/track 归一/缓存命中/serveRaw download, 404 原文案), 三者 auth content 不 opt-in; `server.js` 加入 `mainRouteTable` (21 条) 并注入 checkExtSub/extractExtSubtitle/extSubCachePaths/serveRaw, 删除旧内联外挂合并分支与内嵌文件分支 (server.js 已无内联字幕分支); `tools/dev/package.mjs` 白名单与 README 发布清单加入三个新模块; `test/q06routes.mjs` 扩到 506 条.
- 实测: `q06routes` 506/0; `runall --iso --only=q05taskstate,selftest,q06routes,q08methods,admcheck` 5/5 (1m28s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 645 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (08:46:14 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 506/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T00-46-14.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 33. 第 36 轮增量 (2026-12-19 09:08 +08:00)

- Q-06 续做: 新增 `src/routes/shutdown.js` (/api/shutdown, methods [POST], auth public, perm null, onMethodMismatch 405; 加入 preAuthRouteTable 在 checkAuth 前分派; 非 POST 原 405 Allow POST 文案, POST 按 evaluateSource 五项令牌条件拒绝 403 local-token-required 同一回包或设 Connection close + finish 后 setImmediate beginShutdown("api/shutdown",0) + 200 ok); `server.js` preAuthRouteTable 追加 shutdownRoute 并注入 beginShutdown, 删除旧内联 /api/shutdown 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 527 条.
- 实测: `q06routes` 527/0; `runall --iso --only=shutdowncheck,gracetailcheck,q06routes,q08methods,q05taskstate,p0fix` 6/6 (50.9s); `packagesmoke` 46/0 (真实 /api/shutdown 与优雅关闭日志); `runall --tier=quick` 9/9; `fwlint` 646 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (09:07:22 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 527/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T01-07-22.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 34. 第 37 轮增量 (2026-12-19 09:32 +08:00)

- 验证节奏: 用户同意方案 1 为主 + 方案 3 低风险顺带项, 不做并行分片改造. 每条路由改动跑相关定向回归 + quick; 连续迁移 3 至 5 条路由后跑一次全量; 宣称最新全量通过或批次收尾前必跑全量.
- Q-06 续做: 新增 `src/routes/users.js` (/api/users, GET/POST + onMethodMismatch 405, auth content; requireAdmin 403, GET 列表, 其他方法 405 只支持 GET/POST; set/role/delete 的身份重名/远程 adminAcct/grantRole 闸/写文件失败 500/清 userPerms/下线会话/日志/首个账号 200 字段均与原内联分支等价); `server.js` 加入 `mainRouteTable` (22 条) 并注入 publicUsers/getUsers/writeUsersFile/reloadUsers/dropUserSessions/updateAdminCfg/authCache/makeUserRecord/ROLE_ADMIN/ROLE_VIEWER, 删除旧内联 /api/users 分支 (约 110 行); `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 563 条; `test/synclive.mjs` 对 /api/users 的源码形状断言改为核对路由模块 + server 接线 (照 covers 迁移先例).
- 实测: `q06routes` 563/0; `runall --iso --only=admsec,admui,admcheck,p0fix,q01trust,q07behavior,synclive,q06routes,q08methods` 首跑 8/9 仅 synclive 119/1 形状断言失败, 修正后 synclive 通过; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 647 文件零全角. 按新节奏本轮未跑全量, 待本批 3 至 5 条路由迁移后跑全量兜底 (最近全量通过: shutdown 迁移后 09:07:22 轮次, 09:07 启动 17m57s exit 0, selected=70 passed=69 failed=0 skipped=1).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 35. 第 38 轮增量 (2026-12-19 09:40 +08:00)

- Q-06 续做: 新增 `src/routes/browse.js` (/api/browse, GET/HEAD, auth content, 不 opt-in; requireAdmin 先挂 req.__adm, requireLocalPage||admPerm(browse) 403 原文案, 空 path 列盘符, path.resolve/绝对路径校验, readdir ENOENT/EACCES/EPERM/ENOTDIR/其他映射 400 打不开 文案, 符号链接 stat 判目录与断开跳过, 系统/隐藏过滤与 hidden/sys 注记, ext 带点过滤, 文件 stat 失败 size 0, 2000 上限 truncated, zh-CN 数字排序, 仅根调 listDrives, 200 字段保持); `server.js` 加入 `mainRouteTable` (23 条) 并注入 requireLocalPage/listDrives/isSysDirName/rootFor/isHiddenUnder, 删除旧内联 /api/browse 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 598 条.
- 实测: `q06routes` 598/0; `runall --iso --only=admsec,q06routes,q08methods,selftest` 4/4 (1m31s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 648 文件零全角. 本批已迁 users, browse 两条, 按新节奏待累计 3 至 5 条后跑全量 (最近全量通过: shutdown 迁移后 09:07:22 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 36. 第 39 轮增量 (2026-12-19 09:48 +08:00)

- Q-06 续做: 新增 `src/routes/config.js` (/api/config, GET/HEAD, auth content, 不 opt-in; full 且无 admin 403 原文案; 非 full rootsFor 过滤; full 保留 hidden/users 与 overrides/publicUsers; warnings 顺序 relocated/rootsBroken/usersBroken/sharp; 可变旗标 rootsBroken/usersBroken/sharpMod 经 getConfigRuntime 在 warnings/authRequired/configBroken 取最新并保留 getUsers 刷新时序; me/admin/myPerms; covers/thumb/theme/search/queues 全部 200 字段); `server.js` 加入 `mainRouteTable` (24 条) 并注入 config 依赖, 删除旧内联 /api/config 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 627 条; `test/admcheck.mjs` B1 与 B3 形状断言统一使用 server.js + src/routes/*.js 的 UI_SRC, config.js 内保留 `${DATA_DIR}` 模板字面.
- 实测: `q06routes` 627/0; 定向回归首跑 9/10 仅 admcheck B1 形状断言失效 (非行为失败), 改为共享 UI_SRC 后 `--only=admcheck` 67/0; 其余 9 项全过; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 649 文件零全角. 全量隔离回归首跑 (09:46:34 启动, 17m57s, exit 1) 唯一失败为 `setcheck` 657/1: `批C+E1 再收口: 服务端拆 isSys/hideSys...` (split:false) -- 该静态形状断言读取 server.js 查找 `const isSys = isSysDirName(d.name);` 等三行, 随 browse 迁移已改在 `src/routes/browse.js` 且带 `c.` 前缀, 属形状断言位置失效, 非行为失败; 其余 68 项通过 (q06routes 627/0, admcheck 67/0 等). 已更新 `test/setcheck.mjs` 读取 `src/routes/browse.js` 并匹配 `const isSys = c.isSysDirName(d.name);` / `const hideSys = c.getBrowseOpts().hideSystem && isSys;` / `if (isSys) cell.sys = true;`, `runall --iso --only=setcheck` 658/0 (2m35s). 已清理失败保留临时目录. 全量隔离回归复跑 `node test/runall.mjs --iso` (10:07:36 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 627/0, `setcheck` 658/0, `admcheck` 67/0, `q07behavior` 125/0 随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T02-07-36.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 37. 第 40 轮增量 (2026-12-19 10:35 +08:00)

- Q-06 续做: 新增 `src/routes/list.js` (/api/list, GET/HEAD, auth content, 不 opt-in; 虚拟根/递归媒体遍历上限与离线跳过/非虚拟校验/缓存键含 |L 或 |R:user 与 |c<rootsStamp getter> 与 |hs<hideSystem>/etag/命中与未命中响应与 body 分离 jobs/idxNoteDir/owner parent 与 absPath/200 字段保持); `server.js` 加入 `mainRouteTable` (25 条) 并注入 listRecursive/listRoots/sortEntries/listCacheKey/getRootsStamp getter/listEtag/markPhase/listCacheGet/listCachePut/listSingle/idxNoteDir/rootFor/toRel/RECURSIVE_LIMIT/LIST_LIMIT, 删除旧内联 /api/list 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 656 条.
- 实测: `q06routes` 656/0; 定向组 `runall --iso --only=p0gate,p0fix,q01trust,q06routes,q08methods,statscheck,playcancel,q07behavior,selftest` 首跑 8/9 (1m26s) 仅 selftest 无头 Chrome 偶发空白页 (非断言失败), standalone 284/0 且隔离复跑通过; `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 650 文件零全角. 本批首条 list 完成, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: config 批次 10:07:36 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 38. 第 41 轮增量 (2026-12-19 10:40 +08:00)

- Q-06 续做: 新增 `src/routes/search.js` (/api/search, GET/HEAD, auth content, 不 opt-in; scope=dir 权限 404, what/kind/limit 解析, 空 q 早退, evReady/冷却/未配置/Everything 空返回/模式 everything 无兜底等引擎选择, searchIndexed + searchEntryFromIndex 失效条目 dropped 并删 searchIdx, evFailStreak 与 searchLast 经 live getter/setter 写回, 等待期间运行时改写反映, 200 字段保持); `server.js` 加入 `mainRouteTable` (26 条) 并注入 canAccess/logDenied/searchViaEverything/searchIndexed/searchEntryFromIndex/evConfigured/getSearchLive/setEvFailStreak/setSearchLast, 删除旧内联 /api/search 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 692 条.
- 实测: `q06routes` 692/0; 定向组 `runall --iso --only=p0gate,p0fix,admcheck,q06routes,q08methods,playcancel` 6/6 (51.2s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 651 文件零全角. 本批已迁 list, search 两条, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: config 批次 10:07:36 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 39. 第 42 轮增量 (2026-12-19 10:46 +08:00)

- Q-06 续做: 新增 `src/routes/play-status.js` 导出 `/api/play/status` GET/HEAD 与 `/api/play/start` POST 两路由, 共享 makeHandler(startTask); 保留 resolvePath/stat/非文件/非视频校验, probeAudioInfo 与 clampAudioIdx, force 短路 rawPlayable, native 直出, force 强制 reason, playStatus start:false 预读与 settled 跳过准入, admitPlay cap/disk 拒绝日志与 refused 200 字段 (kind/needBytes/capLimit/freeBytes/margin/playBytes), trim 放行, 最终 playStatus start:startTask/retry/force; `server.js` 加入 `mainRouteTable` (28 条, 取 route/startRoute) 并注入 admitPlay/cacheDir/PLAY_CACHE_SUB, 删除旧内联合并分支, 保留专用 start 方法闸; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 723 条.
- 实测: `q06routes` 723/0; 定向组 `runall --iso --only=q08methods,playcancel,q05taskstate,p0fix,q06routes` 5/5 (42.0s); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 652 文件零全角. 本批 list/search/play-status 三条达到下限, 全量隔离回归 `node test/runall.mjs --iso` (10:45:18 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 723/0, `setcheck` 658/0 (`setcheck` 本轮无形状失败), `selftest` 284/0 与 `admcheck` 67/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T02-45-18.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 40. 第 43 轮增量 (2026-12-19 11:08 +08:00)

- Q-06 续做: 新增 `src/routes/admin-config.js` (/api/admin/config, GET/POST + onMethodMismatch 405, auth admin; 加入 adminRouteTable 6 条; GET getAdminCfg, 非 POST sendMethodNotAllowed([GET,HEAD,POST]), body 400, 三类字段权限闸, updateAdminCfg 内账号级/全局 perms 合并与 log/logRaw 联动, remoteEnabled/sessTtl/idle/max/uiUnits/permLog, 写后关闭远程清会话 adminAudit session.drop 与开关日志, adminAuditStrict 失败 500, 200 saved); `server.js` 管理分派 ctx 新增 getAdminCfg/readJsonBody/updateAdminCfg/sendCfgSaveError/readUsersFile/ROLE_ADMIN/lookupUserPerms/normAdminPerms/permListDelta/clampAdminNum/normUiUnits/clearAdminSessions/adminCfgDiff, 删除旧内联 /api/admin/config 分支, handleAdminApi 仅剩 404 兜底; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 766 条.
- 实测: `q06routes` 766/0; 定向组 `runall --iso --only=admsec,admui,admcheck,p0fix,q06routes,admcrypto` 6/6 (1m31s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 653 文件零全角. 本批首条 admin-config, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: list/search/play-status 批次 10:45:18 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 41. 第 44 轮增量 (2026-12-19 11:16 +08:00)

- Q-06 续做: 新增 `src/routes/roots.js` (/api/roots, GET/POST + onMethodMismatch 405, auth content, 不 opt-in; requireAdmin 403, GET folders/overrides, 非 POST 405, body 400, roots 权限 403, incoming 数组与映射继承磁盘 users/hidden 后 normalizeRoots, 无 overrides 时根改名迁移/删除丢键与日志, 显式 overrides normalizeOverrides, validOverrideKey 400, beforeCover 取 getRootsLive, updateRootsCfg 写 next/nextOv 或 skip 409 或 sendCfgSaveError, 更新日志, 路径集合变化 scheduleSearchRebuild, 200 字段保持); `server.js` 加入 `mainRouteTable` (29 条) 并注入 normalizeRoots/normRelKey/normalizeOverrides/validOverrideKey/rootCmpKey/updateRootsCfg/scheduleSearchRebuild/getRootsLive:()=>roots, 删除旧内联 /api/roots 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 797 条; `test/synclive.mjs` 的 roots 形状断言改核对路由声明 + server require.
- 实测: `q06routes` 797/0; 定向组 `runall --iso --only=admsec,synclive,admcheck,q06routes,q08methods,selftest` 首跑 5/6 (1m45s) 仅 synclive 形状断言查旧位置失败 (非行为失败), 更新后 synclive 通过; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 654 文件零全角. 本批已迁 admin-config, roots 两条, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: list/search/play-status 批次 10:45:18 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 42. 第 45 轮增量 (2026-12-19 11:24 +08:00)

- Q-06 续做: 新增 `src/routes/thumbcache.js` (/api/thumbcache GET/HEAD, auth content, 不 opt-in; ?cfg=1 7 字段自动清理视图与 nextCleanAt, ?cfg=play 播放配置视图, 主 GET cacheDir/cacheStatCached/prevSafe/prevStatCached 四桶汇总/prevMove 快照/prevEmpty/readCapState/capEnvLocked/管理员才下发 capCeil-ratio-fixed/ffmpeg 状态/缩略图与浏览/封面/格式/索引字段, 运行时经 getThumbcacheRuntime 在 await 后取最新); `server.js` 加入 `mainRouteTable` (30 条) 并注入 anyAutoOn/STARTED_AT/CLEAN_BOOT_DELAY_MS/CLEAN_INTERVAL_MS/DEFAULT_CACHE_DIR/CACHE_ROOT_SOURCE/CACHE_ROOT/PLAY_CACHE_MAX/cacheStatCached/prevSafe/prevStatCached/readCapState/coverCacheStat/effectiveThumbFormat/getThumbcacheRuntime, 删除旧内联 GET 分支, POST 内联分支与全局 405 例外保持; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 819 条.
- 实测: `q06routes` 819/0; 定向组 `runall --iso --only=admsec,admui,admcheck,p0fix,q08methods,selftest,q06routes` 7/7 (2m54s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 655 文件零全角. 本批 admin-config/roots/thumbcache-GET 三条达到下限, 全量隔离回归首跑 (11:22:52 启动, 17m56s, exit 1) 两项失败均为源码形状断言位置失效 (非行为失败): setcheck 657/1 检查 server.js 中 lastTranscode: { ...lastTranscode } 字面, 随 GET 迁到 src/routes/thumbcache.js 后变为 lastTranscode: { ...rt.lastTranscode }; synclive 119/1 检查 server.js 含 u.searchParams.get('cfg') === 'play', 同样已迁到 thumbcache 路由模块. 其余 67 项通过 (q06routes 819/0 等). 已更新 	est/setcheck.mjs 读取 src/routes/thumbcache.js 匹配 lastTranscode: { ...rt.lastTranscode } (engine 硬件档正则仍查 server.js); 	est/synclive.mjs 读取 thumbcache 路由模块核对 cfg=play 轻量分支; unall --iso --only=synclive,setcheck 2/2 (2m47s, synclive 120/0, setcheck 658/0); 失败保留临时目录已清理. 全量隔离回归复跑 `node test/runall.mjs --iso` (11:44:10 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 819/0, `setcheck` 658/0, `synclive` 120/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T03-44-10.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 43. 第 46 轮增量 (2026-12-19 12:08 +08:00)

- Q-06 续做: 新增 `src/routes/play.js` (/api/play, GET/HEAD, auth content, 不 opt-in; 前置校验/探音轨/clampAudioIdx, force 短路 rawPlayable 与 serveRaw 直出, playTarget 与同键 cancelled 410/retry=1 忽略, blocking 任务记录登记/心跳/close 继续转日志/ownJob finally 删除, ensurePlayable 成功 touchPlayCache+serveRaw, 异常流缺失 forgetSubInfo+forgetAudioInfo/refused 拒绝卡 kind remux 或 transcode/状态码/501 或 500 ffmpeg 字段, 外层 catch refused 用提升后的 rel/audioIdx 回包其余 rethrow); `server.js` 加入 `mainRouteTable` (31 条) 并注入 ensurePlayable/forgetAudioInfo/touchPlayCache, 删除旧内联 /api/play 分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 847 条.
- 实测: `q06routes` 847/0; 定向组 `runall --iso --only=q08methods,playcancel,q05taskstate,p0fix,q06routes` 5/5 (42.1s); `transcodecheck` 131/0; `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 656 文件零全角. 本批首条 play 完成, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: admin-config/roots/thumbcache-GET 批次 11:44:10 轮次).
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 44. 第 47 轮增量 (2026-12-19 12:16 +08:00)

- Q-06 续做: `src/route-table.js` 允许 `/api/` 前缀或精确 `/file` (其余非 /api/ 仍拒绝); 新增 `src/routes/file.js` (/file, GET/HEAD, auth content, 不 opt-in; resolvePath 404 原文案 + serveRaw download 透传返回值; 启动前 fileTokenOk 直链钥匙处理保留在 checkAuth 前); `server.js` 加入 `mainRouteTable` (32 条) 并删除旧内联 /file 直出分支; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 857 条 (含 route-table /file 允许与 /files 拒绝断言).
- 实测: `q06routes` 857/0; 定向组 `runall --iso --only=q08methods,playcancel,q05taskstate,p0fix,q06routes,selftest` 6/6 (2m03s); `transcodecheck` 131/0; `fwlint` 657 文件零全角. 本批已迁 play, file 两条, 按新节奏待累计 3 至 5 条后全量 (最近全量通过: admin-config/roots/thumbcache-GET 批次 11:44:10 轮次). `packagesmoke` 46/0; `runall --tier=quick` 9/9.
- 仍未完成: Q-05 收尾, Q-06 其余路由/领域迁移, Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 45. 第 48 轮增量 (2026-12-19 12:24 +08:00)

- Q-06 续做: 新增 `src/routes/thumbcache-post.js` (/api/thumbcache POST, auth content, 不 opt-in; requireAdmin/cache+sharpPath 权限, sharp 独立审计, clear/setDir/prevClear/prevOpen/prevMove/auto/cap/video/browse/engine/format/sharp 全部 action 与原内联分支等价, prevJob/prevMoveReserved/sharpMod/sharpLoadedFrom/sharpSource 经 getThumbPostRuntime 与 setPrevMoveReserved/setSharpSource/setPrevJobError 读写); `server.js` 加入 `mainRouteTable` (33 条) 并注入 fs/spawn/clearCache/CLEAR_SCOPES/normalizePathKey/dirHasCache/invalidateCacheStat/invalidatePrevStat/isLocalPageRequest/collectPrevFiles/cacheFreeBytes/prevCopyBytes/startPrevMove/AUTO_KEYS/AUTO_LABELS/cleanOldThumbs/CAP_MODES/SOURCE_MAX_MB_MIN/MAX/thumbSourceMaxMB/clearThumbFailures/resetLegacyUsable/purgeVideoThumbs/BROWSE_SOURCES/IMAGE_ENGINES/THUMB_FORMATS/samePath/sharpActivePath/inspectSharpCandidate/resetSharp/loadSharpFrom/isSharpLike 与四个状态 setter/getter, 删除旧内联 POST 分支 (约 408 行). 至此 server.js handle()/handleAdminApi() 全部 /api/ 业务内联分支已清零; `tools/dev/package.mjs` 白名单与 README 发布清单加入新模块; `test/q06routes.mjs` 扩到 913 条.
- 实测: `q06routes` 913/0; 定向组 `runall --iso --only=admsec,p0fix,q08methods,q06routes,admcheck,setcheck` 6/6 (3m19s); `packagesmoke` 46/0; `runall --tier=quick` 9/9; `fwlint` 658 文件零全角. 本批 play/file/thumbcache-POST 三条达到下限, 全量隔离回归 `node test/runall.mjs --iso` (12:23:28 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 913/0, `setcheck` 658/0, `selftest` 284/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T04-23-28.log`; 临时目录已自动删除.
- 仍未完成: Q-05 收尾, Q-06 领域模块/独立服务提取 (路由迁移主体完成), Q-07 域 store 模块化/分区内错误空态/显式外壳, Q-09 形状断言迁移/CI 实跑, Q-10 索引与日志异步化/轮转/RSS/大规模基准. 整体目标未完成.
## 46. 第 49 轮增量 (2026-12-19 12:48 +08:00)

- Q-05 续做: `src/task-registry.js` 不再返回内部 Map/数组, 六份容器改为冻结命令门面 (get/set/delete/has/size, playDone.filter 拷贝, playAbort.values) + 显式命令函数 (get/set/deletePlayJob 等, playDoneSnapshot 拷贝); playLoss 200 条 FIFO 淘汰从 `server.js` 收口到 `setPlayLoss`; `server.js` 活跃转封装数改用 `taskRegistry.countActiveConversions()`; `test/taskregistry.mjs` 断言改为非 Map/数组且冻结并验证命令函数, notePlayDone 用快照. Q-06 路由迁移后本增量不改路由.
- 实测: `taskregistry` 83/0; 定向组 `runall --iso --only=q06routes,q08methods,playcancel,q05taskstate,p0fix` 5/5 (42.0s); `transcodecheck` 131/0; `packagesmoke` 46/0; quick 9/9; `fwlint` 658 文件零全角. 全量隔离回归 `node test/runall.mjs --iso` (12:48:05 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 913/0, `taskregistry` 独立 83/0, `selftest` 284/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T04-48-05.log`; 临时目录已自动删除.
- 仍未完成: Q-05 缩略图排队取消/字幕 per-waiter/子进程等待退出/独立验收; Q-06 领域模块与服务提取; Q-07/Q-09/Q-10 剩余项. 整体目标未完成.
## 47. 第 50 轮增量 (2026-12-19 13:14 +08:00)

- Q-05 续做: 缩略图队列排队取消. `src/task-registry.js` withGenSlot(fn,key,token) 记录排队项并拒预取消 token, 新增 cancelGenToken/cancelGenJob 移除排队项并 cancelled 错误拒绝+日志; `server.js` ensureThumb 第六参透传 cancelToken 到 withGenSlot, 注入 cancelQueuedThumb; `src/routes/thumb.js` close 事件 (未 writableFinished) 取消排队 token 并调用 cancelQueuedThumb, cancelled 回 499 不记失败/负缓存, finally 移除监听; 执行中的生成不中断. 测试 `taskregistry` 95/0 (新增 12 条), `q06routes` 918/0 (新增 close/token/接线断言).
- 实测: 定向组 `runall --iso --only=admsec,setcheck,p0fix,q05taskstate,q08methods,q06routes,selftest` 7/7 (4m40s); `packagesmoke` 46/0; quick 9/9; `fwlint` 658 零全角. 本轮未跑全量 (最近全量通过为 12:48:05 轮次, 早于本次改动).
- 仍未完成: Q-05 字幕 per-waiter/子进程等待退出/独立验收; Q-06 领域模块与服务提取; Q-07/Q-09/Q-10 剩余项. 整体目标未完成.
## 48. 第 51 轮增量 (2026-12-19 13:21 +08:00)

- Q-05 续做: 字幕 per-waiter 取消结果与路由 close 语义. 新增 `src/subtitle-job-waiters.js` attachSubtitleWaiter(job,onJob): 每等待者独立 Promise/cancel, 单个 cancel 立即 cancelled 结果, 仅最后等待者离开才 abort 共享 ffmpeg, cancel 幂等; `server.js` extractSubtitle 改用该 helper 并 require; `src/routes/subtitle.js` 先判 res.writableEnded/writableFinished 直接返回, 改监听 res close (未 finished/ended) 触发 per-waiter cancel, clientGone 后不写响应, finally 移除 res 监听; 新模块加入 package 白名单/README. 测试 `q06routes` 931/0 (waiter 单测 + close 语义 + 接线), server 源码无内联 API.
- 实测: 定向组 `runall --iso --only=q05taskstate,q06routes,admsec,p0fix,selftest,admcheck` 6/6 (2m05s); `transcodecheck` 131/0; `packagesmoke` 46/0; quick 9/9; `fwlint` 659 零全角. 本轮未跑全量 (最近全量通过为 12:48:05 轮次, 早于近两轮改动).
- 仍未完成: Q-05 子进程等待退出/独立验收; Q-06 领域模块与服务提取; Q-07/Q-09/Q-10 剩余项. 整体目标未完成.
## 49. 第 52 轮增量 (2026-12-19 13:26 +08:00)

- Q-05 续做: 子进程真实退出后再完成优雅关闭. `server.js` runChild 句柄新增 exited/exitPromise, 仅 close 或启动失败确认无进程时 markExited 注销并 resolve; abort/超时/停滞仍立即 reject 调用方但句柄保留至真实 close. `src/server-lifecycle.js` abortNewHandles + pendingChildExits, server.close 回调后等全部 exitPromise 才 finish(drained), 回调时新登记句柄也收口等待; 无 exitPromise 旧句柄不阻塞; timeout 上限保持且迟到 resolve 不二次退出. `test/serverlifecycle.mjs` 70/0 (make 注入 childHandles, 新增 11b 节 9 条).
- 实测: `serverlifecycle` 70/0; `shutdowncheck` 46/0; 定向组 `runall --iso --only=q06routes,admsec,p0fix,q05taskstate,selftest,admcheck` 6/6 (2m06s); `packagesmoke` 46/0; quick 9/9; `fwlint` 659 零全角. 全量隔离回归 `node test/runall.mjs --iso` (13:25:12 启动, 17m57s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 931/0, `serverlifecycle` 独立 70/0, `shutdowncheck` 独立 46/0, `selftest` 284/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T05-25-12.log`; 临时目录已自动删除.
- Q-05 功能项均实现, 仅余独立验收 verdict; Q-06 领域服务与 Q-07/Q-09/Q-10 剩余. 整体目标未完成.
## 50. 第 53 轮 Q-10 证据增量 (2026-12-19 13:52 +08:00)

- Q-10: 运行 `node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5 --json=docs/work/T-20261218-13/bench-capacity-100k.json` (临时目录/随机端口, 已自动清理): 生成 100000 文件 21.54s; 大目录 list 5 轮全 200 未截断 p50 137.3ms/p95 340.9ms; 子目录 p50 126.9ms/p95 3385.5ms (首轮负载尖峰); 搜索 5 轮全 200 p50 36.8ms/p95 38.9ms; RSS 66.6->139.28MB, heapUsed 53.02MB, entries 100065, hitLimit false; listCache 1.18MB. 局限: SSD + 占位文件, 无慢盘/并发播放/百万文件. Q-10 仍余索引异步化/日志异步队列与轮转/RSS 软阈值/百万与慢盘基准; C-32 open.
- 另: q05-verifier 已生成 docs/work/T-20261218-11/verdict.md, 结论 accepted with notes (保留项见 verdict).
## 51. 第 54 轮增量 (2026-12-19 13:52 +08:00)

- Q-05 验收保留项修补: `/api/subtitle` close 监听前移到 stat/probe 首个 await 前, 早断 clientGone 直接返回不抽取不响应, finally 全路径移除, 新增 statDeferred/probeDeferred 单测 (q06routes 935/0); `runChild` 新增 forceKill(SIGKILL), server-lifecycle timeout 先对 pending 子进程 forceKill 并记日志/diag 再 timeout 退出 (serverlifecycle 70/0 含 forceKill 断言, shutdowncheck 46/0). 仍未修: convertPlayable 取消/rename 窄窗, leftover PID/任务计数, 长字幕计量, prevMove 注册表/错误码.
- 实测: 定向组 `runall --iso --only=q05taskstate,q06routes,admsec,p0fix,selftest,admcheck` 6/6 (2m06s); packagesmoke 46/0; quick 9/9; fwlint 661 零全角. 本轮未跑全量 (最近全量 13:25:12 轮次早于修补). Q-06 领域服务与 Q-07/Q-09/Q-10 剩余项未完成.
## 52. 第 55 轮增量 (2026-12-19 13:57 +08:00)

- Q-05 验收保留项修补: convertPlayable 在 rename 前同步置 token.committing=true, 成功后 committed=true/committing=false 再写完成事件/日志, rename 失败复位; cancelPlayJob 见同键 token.committing/committed 直接返回 false 不改记录不 abort, 消除取消返回 true 但产物随后落盘窗口. taskregistry 98/0 (新增 3 条), transcodecheck 131/0, 定向组 `runall --iso --only=q06routes,playcancel,q05taskstate,q08methods,p0fix` 5/5 (42.0s), fwlint 661 零全角. 本轮未跑全量 (最近全量 13:25:12 早于修补). 仍余 leftover PID/任务计数, 长字幕计量, prevMove 注册表/错误码, 完整状态机; Q-06 领域服务与 Q-07/Q-09/Q-10 剩余.
## 53. 第 56 轮增量 (2026-12-19 13:58 +08:00)

- Q-10 续做: RSS 软阈值. 新增 `src/memory-guard.js` (warn 384 MB/action 512 MB 纯状态机, evaluate 返回 level/rssMB/阈值/transitions, 级别变化回调, action<warn 夹取, 回调异常吞). server 顶部 require, 创建 memoryGuard (env LANSHELF_RSS_WARN_MB/LANSHELF_RSS_ACTION_MB), 级别变化写日志, 进入 action 清空 listCache/listCacheBytes, memoryStats 增加 rssLevel/rssWarnMB/rssActionMB/rssTransitions; 新模块进 package 白名单/README. q06routes 946/0 (3r1 节 pure+接线), q10ui 13/0, 定向组 4/4 (41.0s), packagesmoke 46/0, quick 9/9, fwlint 662 零全角. 本轮未跑全量 (最近全量 13:25:12 早于近几轮修补). 局限: action 仅清 listCache, 未暂停索引扫描/跳写其他缓存; 索引异步化/日志异步队列与轮转/百万与慢盘基准仍余; C-32 open.
## 54. 第 57 轮增量 (2026-12-19 14:00 +08:00)

- Q-10 续做: RSS action 级别 listCachePut 写入前采样 memoryGuard.evaluate(process.memoryUsage().rss), action 时 listCacheSkipped++ 并跳过 listCache 写入 (列表响应不受影响). q06routes 947/0, q08methods 81/0, q10ui 13/0, quick 9/9, fwlint 662 零全角. 本轮未跑全量 (最近全量 13:25:12 早于近几轮修补). 仍余 action 暂停索引扫描,索引异步化,日志异步队列/worker,运行期 out/err 轮转,百万/慢盘/并发播放基准; C-32 open. Q-06 领域服务与 Q-07/Q-09 剩余.
## 55. 第 58 轮增量 (2026-12-19 14:03 +08:00)

- Q-10 续做: startSearchScan step 每片开头检查 memoryGuard.evaluate(process.memoryUsage().rss), action 级别 searchScan.rssActionAborts++ 并 abortSearchScan(`内存超过 action 阈值 (RSS N MB), 已中止本次索引扫描`), 走既有中止清理/回读盘上 meta 路径; q06routes 948/0 (新增接线), fwlint 662 零全角. 本轮未跑全量 (最近全量 13:25:12 早于近几轮修补). 未做真实 512MB 注入实测; 仍余索引异步化,日志异步队列/worker,运行期 out/err 轮转,百万/慢盘/并发播放基准; C-32 open. Q-06 领域服务与 Q-07/Q-09 剩余.
## 56. 第 59 轮增量 (2026-12-19 14:04 +08:00)

- Q-05 保留项续修: runChild doneObj 记录 pid; server-lifecycle timeout 收集 pending 句柄 pid 为 leftoverPids, 日志强制终止数量+leftover PID, diag 带 leftoverPids; serverlifecycle 70/0 (新增 pid 4242 断言), shutdowncheck 46/0, q06routes 948/0, fwlint 662 零全角, packagesmoke 46/0, quick 通过. 全量隔离回归 `node test/runall.mjs --iso` (14:02:09 启动, 17m56s, exit 0): `COUNTS selected=70 passed=69 failed=0 skipped=1`; 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `q06routes` 948/0, `selftest` 284/0, `q07behavior` 125/0, `q10ui` 13/0 等随全量通过; 日志 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-19T06-02-09.log`; 临时目录已自动删除. 仍余任务计数清零结构, 长字幕计量, prevMove 注册表/错误码, 完整状态机; Q-06/Q-07/Q-09/Q-10 剩余.
## 57. 第 60 轮增量 (2026-12-19 19:05 +08:00)

- Q-09 证据增量: 修复 tools/dev/gate.mjs 步骤标签使用累计 failed 的缺陷 (改每步独立 stepFailed, 累计 failed 决定最终退出码); 修正 status 文档全角逗号后复跑 `node tools/dev/gate.mjs --full` exit 0 (约 18m24s): quick-static 9/9 5.0s, doc 6/6 4.2s, package-smoke 46/0 17.9s, iso-full 1076.9s selected=70 passed=69 failed=0 skipped=1 (唯一 skipped p1check), gate done failed=0; 日志 docs/work/T-20261218-08/gate-full-2026-12-19b.log. 仍未做: GitHub Actions 实际运行, 形状断言迁移, 独立验收.
- Q-05 保留项续修 (本轮早段): runChild doneObj 记录 pid; server-lifecycle timeout 收集 leftoverPids 并输出日志/diag, serverlifecycle 70/0, shutdowncheck 46/0, q06routes 948/0; 全量 14:02:09 轮次已通过 (17m56s exit 0, 69/70, skipped p1check), 日志 check-2026-12-19T06-02-09.log. 仍余任务计数清零结构/长字幕计量/prevMove 注册表/完整状态机; Q-06 领域服务与 Q-07/Q-10 剩余.
## 58. 第 61 轮增量 (2026-12-19 19:12 +08:00)

- Q-10 证据增量: 新增 `test/q10rss.mjs` 真实临时 server 集成测试, env `LANSHELF_RSS_WARN_MB=1`/`LANSHELF_RSS_ACTION_MB=2` 触发 action 路径; 实测 7/0 (stats 阈值与 rssLevel=action/rssTransitions>=1, list 两次 200 entries>=1, listCacheSkipped 增加, listCache 条目/字节保持 0, search/stats 可用且真实 RSS>2MB). 仅新增测试/文档, 未改产品代码; fwlint 663 文件零全角. 仍余索引异步化/日志异步队列与轮转/百万慢盘基准/独立验收; C-32 open. Q-06/Q-07/Q-09 剩余.
## 59. 第 62 轮增量 (2026-12-19 19:20 +08:00)

- Q-09 独立验收 q09-verifier 判 rejected (verdict.md). 本轮修补 D1/D3/D5 部分: package.json 安全默认 test/check/check:fast -> --tier=quick, test:all -> --iso, check:full -> --iso --tier=full, 新增 check:device/check:live; runall p1check device:true 默认排除, 新增 tier device/live, JSON 增 registered/excluded (quick 实测 registered=83, excluded 含 p1check device); gate.mjs --full iso-full 改 --iso --tier=full 并加 Node>=22 预检; test/README 更新默认入口/档位/工具说明. 实测 npm test 9/9, doc 6/6, packagesmoke 46/0, iso q06routes 1/1, fwlint 664 零全角. 仍未解: D2 形状断言迁移, D4 CI 实跑/Node 版本, D5 README 程序表/任务包旧节, 新 gate --full/check:full 尚未实跑, 独立复核未重新出具.
## 60. 第 63 轮增量 (2026-12-19 19:38 +08:00)

- Q-09 修补续: 新 gate --full (--iso --tier=full) 首跑 83 选中, 79 通过, 3 失败 (dpcheck/setwrite/p1lock groupOnly 旧假设), 1 skip p1check. 修复: dpcheck 结构-18b 改查 src/routes/list.js (109/0); p1lock helper 加 Origin/Referer (52/0); setwrite 启动探测加同源头 (50/0). README 程序文件表 src 完整 55 文件说明 + 入口说明改为安全 quick/隔离/device/live; test/README 上轮已更新. 复跑新 `gate --full` (`--iso --tier=full`, 日志 `docs/work/T-20261218-08/gate-full-2026-12-19d.log`, runall `check-2026-12-19T11-35-53.log`): 约 20m38s, exit 0; `[gate] quick-static ok 9/9`, `[gate] doc ok 6/6`, `[gate] package-smoke ok 46/0`, `[gate] iso-full ok 1239.2s`: `COUNTS selected=83 passed=82 failed=0 skipped=1`, 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); dpcheck/setwrite 50/0/p1lock 52/0/p0fix 75/0/p0gate 54/0/configstore 48/0/sessionstore 112/0/cachepolicy 119/0/taskregistry 98/0/serverlifecycle 70/0/trayhealthcheck 156/0/sethash 9/0/packagesmoke 标记通过 等全部 groupOnly 纳入并通过; `[gate] done failed=0`; 临时目录已自动删除. 仍余 D2 其余形状断言/切片迁移, D4 CI 未实跑/Node 版本, D5 任务包旧节/独立复核.
## 61. 第 64 轮增量 (2026-12-19 19:58 +08:00)

- Q-09 D2 部分处置: runall 给 setcheck/trimplan/admit/p0fix/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck 标 shape:true; default 档排除 groupOnly/device/shape (默认 69->62 支); 新增 tier shape 与 npm run check:shape; JSON excluded reason 增 shape; full 档仍全部 83 支 (gate --full d 日志已 83 选中 82 通过 1 skip p1check, gate done failed=0). package.json/test/README 同步 check:shape. 实测 quick 9/9, doc 6/6, fwlint 664 零全角. 仍未完成: trimplan/admit/p0fix 改真实 createCachePolicy 模块/行为接管与迁移对照, D4 CI 未实跑/Node 版本, D5 任务包旧节/独立复核.
## 62. 第 65 轮增量 (2026-12-19 20:00 +08:00)

- Q-09 D5 任务包一致性清理: report 顶部注明章节按时间顺序, 旧第 1 节仅初始快照; status 旧未解决事项更新为当前真实剩余 (D2 trimplan/admit/p0fix 真实模块化与行为接管证据, D4 CI 未实跑/Node 版本, q09-verifier 尚未重新验收); 下一步同步. 未改产品/测试; fwlint 664 零全角. 最新证据: 新 gate --full 83 选中 82 通过 1 skip p1check, gate done failed=0 (gate-full-2026-12-19d.log); 默认档 62 支不含 shape 钉子; quick 9/9, doc 6/6, packagesmoke 46/0.
## 63. 第 66 轮增量 (2026-12-19 20:06 +08:00)

- Q-09 D2 续: trimplan 迁移到真实 createCachePolicy 模块 (createRequire src/cache-policy.js, 删除 sliceFn/new Function 沙箱, 依赖注入 eachCacheFile 等; refTrim 参考实现保留对拍); trimplan 71/0; runall 移除 trimplan shape 标记回默认档 (默认 63 支, shape 7 支); fwlint 664 零全角. 仍余 admit/p0fix 切片迁移与真实 HTTP 行为接管, D4 CI/Node, 独立复核; Q-10/Q-05/Q-06/Q-07 剩余.
## 64. 第 67 轮增量 (2026-12-19 20:10 +08:00)

- Q-09 D4 部分处置: .node-version 由 22 固定到实测 v26.15.0; gate.mjs 启动输出 [gate] node <version> (并保留 Node>=22 预检); README Node 要求说明同步. 实测 gate --only=quick-static: [gate] node 26.15.0, quick-static ok 4.7s, done failed=0; fwlint 664 零全角. 仍未完成: GitHub Actions 实跑, Node22 实测, D2 admit/p0fix 真实模块化与行为接管, 独立复核; Q-10/Q-05/Q-06/Q-07 剩余.
## 65. 第 68 轮增量 (2026-12-19 20:14 +08:00)

- Q-09 D4 残余: .gitattributes 增 *.vbs text eol=crlf 与 *.dll/*.mp4/*.zip/*.png binary; quick 9/9, fwlint 664 零全角. 仍未完成: GitHub Actions 实跑, Node22 实测, D2 admit/p0fix 真实 createCachePolicy 模块化与行为接管/迁移对照, q09-verifier 重新验收; Q-10/Q-05/Q-06/Q-07 剩余.
## 66. 第 69 轮增量 (2026-12-19 20:12 +08:00)

- Q-09 D2 续: admit.mjs 删切片沙箱改真实 createCachePolicy (21/0, 移出 shape 档回默认档, 默认 64 支); p0fix.mjs P0-1 策略改用真实 createCachePolicy, cleanOldThumbs/runAutoClean 仍切片 (76/0, 保留 shape/groupOnly; 候选 mtime 改 10 分钟前适配真实 Date.now); shape 档剩 6 支 (setcheck/p0fix/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck); runall --iso --only=admit,trimplan,p0fix 3/3 (33.3s), quick 9/9, fwlint 664 零全角. 仍未完成: p0fix cleanOldThumbs/runAutoClean 未提取为模块, 其余 shape 套件行为接管验证, D4 CI/Node22, q09-verifier 重新验收; Q-10/Q-05/Q-06/Q-07 剩余.
## 67. 第 70 轮增量 (2026-12-19 20:30 +08:00)

- Q-09 复跑完整门禁: D2 迁移后 `node tools/dev/gate.mjs --full` exit 0 约 20m39s, 日志 docs/work/T-20261218-08/gate-full-2026-12-19e.log 与 check-2026-12-19T12-09-07.log: quick-static 9/9 (4.8s), doc 6/6 (4.3s), package-smoke 46/0 (17.9s), iso-full ok 1238.9s selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0; dpcheck 完成, p0fix 76/0, setwrite 50/0, p1lock 52/0, taskregistry 98/0, serverlifecycle 70/0, q06routes 948/0 等全过. 仍未完成: p0fix cleanOldThumbs/runAutoClean 未提取为模块, 其余 shape 套件行为接管验证, D4 CI 未实跑/Node22 未实测, q09-verifier 重新验收; Q-10/Q-05/Q-06/Q-07 剩余.
## 68. 第 71 轮增量 (2026-12-19 20:35 +08:00)

- 收口快照: 新增 docs/work/T-20261218-03/current-summary.md, 汇总 Q-01..Q-10 逐项状态/主要证据/剩余阻塞/最新门禁基线 (gate --full 83 支 passed=82 skipped=1 p1check, exit 0) 与真实阻塞 (GitHub Actions 未实际运行, Node22 未实测, Q-10 索引/日志异步化, Q-07 域 store/外壳, Q-06 领域服务, Q-09 p0fix 剩余切片/shape 套件行为接管). status.md 顶部链接该总览. 本轮未改产品/测试; fwlint 664 零全角.
## 69. 第 72 轮增量 (2026-12-19 20:38 +08:00)

- Q-09 D2 p0fix 完全迁移: 新增 src/auto-clean.js (createAutoClean(deps) 导出 cleanOldThumbs/runAutoClean, 行为等价, 依赖注入); server.js 删内联函数并在 PLAY_CACHE_SUB 后创建实例 (修正 TDZ); p0fix.mjs 删 sliceFn/new Function, 改真实 createCachePolicy + createAutoClean (77/0), 移除 shape 标记仅保留 groupOnly; shape 档剩 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck); dpcheck 右边界改 autoCutoffMs (109/0); package.mjs 白名单/README 发布清单与程序表加 src/auto-clean.js (src 56 文件, 顶层 12 模块); test/README 同步. 实测 quick 9/9, packagesmoke 46/0, iso p0fix+q06routes 2/2 (31.7s, q06routes 948/0), fwlint 666 零全角. 本轮未重跑完整 gate --full (上次 20:09 轮次 83 支通过, 早于本次提取). 仍余 shape 5 支行为接管验证, D4 CI 未实跑/Node22 未实测, q09-verifier 重新验收; Q-10/Q-05/Q-06/Q-07 剩余.
## 70. 第 73 轮增量 (2026-12-19 20:56 +08:00)

- Q-09 auto-clean 提取后复跑完整门禁: `node tools/dev/gate.mjs --full` exit 0 约 20m40s, 日志 docs/work/T-20261218-08/gate-full-2026-12-19f.log / check-2026-12-19T12-34-27.log: quick-static 9/9 (4.8s), doc 6/6 (4.1s), package-smoke 46/0 (18.0s, 白名单 71 文件含 src/auto-clean.js), iso-full ok 1239.7s selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0; p0fix 77/0, dpcheck 完成, q06routes 948/0 等全过. 档位: full 83 支, 默认 64 支, shape 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck), p0fix groupOnly 无切片. 仍未完成: shape 5 支行为接管验证, D4 CI 未实跑/Node22 未实测, q09-verifier 重新验收; Q-10/Q-05/Q-06/Q-07 剩余.
## 71. 第 74 轮增量 (2026-12-19 21:10 +08:00)

- Q-09 独立复验尝试: 两次请求独立验证子代理 (q09-verifier 续跑, q09-reverify) 均因模型配额 QUOTA 429/402 失败, 未产出新 verdict; verdict.md 保持 19:10 rejected 原判, 未改写为通过. 本轮未改产品/测试; fwlint 666 零全角. 最新门禁证据仍为 gate-full-2026-12-19f.log (exit 0, selected=83 passed=82 failed=0 skipped=1, 唯一 skipped p1check 按设计, gate done failed=0). 剩余项见各任务包.
## 72. 第 75 轮增量 (2026-12-19 21:15 +08:00)

- Q-09 独立复验再次受阻: 更换子代理提供方尝试 (deepseek-account/deepseek-flash -> ACCOUNT_QUOTA 402; ofm/loomy/deepseek-v4.1-flash-1214 -> RATE_LIMIT 429) 均未完成; verdict.md 仍为 19:09:46 rejected 原判未改写; fwlint 666 零全角; 未改产品/测试. 外部配额恢复后需重新派发独立验收.
## 73. 第 76 轮增量 (2026-12-19 21:20 +08:00)

- Q-09 独立复验通过: 子代理 q09-reverify4 写入 verdict.md, 结论 accepted with notes (前次 19:10 rejected 已注明覆盖). D1 PASS, D2 PASS(附注), D3 PASS, D4 WARN(CI 未实跑/Node22 未实测/gate.yml 注释), D5 PASS(附注). 复验后修补附注瑕疵: test/README 字面 \n 与 default 描述, gate.mjs 头部注释, gate.yml 注释, status.md 状态头与未解决事项, report.md 顶部当前章节指向. 实测复验 runallscore 71/0, q09modules 38/0, packagesmoke 46/0, trimplan 71/0, admit 21/0, p0fix 77/0, quick 9/9, fwlint 666 零全角; 未重跑全量, 核对 gate-full-2026-12-19f.log (83 选中 82 通过 1 skip p1check, gate done failed=0). 跟踪项: shape 5 支源码字面量, 默认 6 支与 dpcheck 仍 new Function 抽取源码, GitHub Actions 未实跑, Node22 未实测, 未做故障注入对照.
## 74. 第 77 轮增量 (2026-12-19 21:24 +08:00)

- Q-07 显式宿主外壳服务端部分: server.js 新增 HOST_SHELL_NODES (home: status/main/toast; settings: setPage/spAuthBar/toast/srAnnounce),validateHostShell/validateHostShellOnce (按 etag/size/mtime 缓存); serveSettings 开头校验模板, 缺必需节点回 500 设置页模板损坏; 组装设置页时从模板原样搬 #srAnnounce. 首版未缓存导致 docacheck /settings 命中 p50~1.7ms 超 0.2ms 失败 2 条, 加缓存后 docacheck 36/0. 实测 iso 分组 docacheck,doc,q06routes,q07behavior 9/9 (31.0s, q07behavior 125/0, q06routes 948/0), quick 9/9, packagesmoke 46/0, fwlint 666 零全角. Q-07 宿主外壳校验后复跑完整门禁 `node tools/dev/gate.mjs --full` (21:22 启动, 约 20m40s, exit 0): 日志 `docs/work/T-20261218-08/gate-full-2026-12-19g.log`, runall `check-2026-12-19T13-22-42.log`; quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full ok 1240.1s `COUNTS selected=83 passed=82 failed=0 skipped=1` (唯一 skipped `p1check` 无 LS_PASS 按设计), gate done failed=0; docacheck 36/0 随全量通过. 仍余前端域 store/分区错误空态/完整显式外壳/独立验收; C-35 open; Q-10/Q-06 剩余.