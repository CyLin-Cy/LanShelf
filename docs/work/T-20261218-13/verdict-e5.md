# Q-10 E5 独立整体验收结论 (T-20261218-13)

- 验收时间: 2026-12-20 12:13-12:26 +08:00
- 验收人: q10-e5-verifier (独立整体验收, 未参与 Q-10 E1-E4 实施)
- 基线: HEAD `9980544` + 工作区未提交的 P6 增量 (新增 `src/theme-resolve.js`, `server.js` 改为 require 解构 `THEME_MODES`/`themeResolve`, `test/themelint.mjs` 改为 require, `test/q09modules.mjs`/`tools/dev/package.mjs`/`README.md`/`docs/current/ARCHITECTURE.md` 同步 Q-09 A2/A3 迁移与 P6 文档). `git rev-parse --short HEAD` 输出 `9980544`; Node v26.15.0. 该增量与 Q-10 功能面无关, 不改变本结论. [实测]
- 范围: Q-10 E1-E5 整体验收 (E1-E2 日志异步队列与轮转, E3-E4 搜索索引异步化与容量基准, E5 报告/状态/台账/证据一致性). 另核对 P5 (70aa7e7) 搜索服务提取后 P4 的 D1-D3 修复是否仍然成立.
- 读取并要求核对的材料: `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` (Q-10 与 search-service/log-queue/search-index 条目), `docs/current/CONFLICTS.md` (C-32), `docs/work/T-20261218-13/{brief.md,report.md,status.md,verdict-p3.md,verdict-p4.md}`, `docs/ops/CAPACITY.md`, `docs/work/T-20261218-03/remaining-plan.md` 中 Q-10/P4/P5/P6 行, `src/log-queue.js`, `src/search-index.js`, `src/search-service.js`, `src/stats-snapshot.js`, `server.js` 相关接线, `src/routes/search.js`, `src/routes/list.js`, `tools/dev/bench-capacity.mjs`, 两份基准 JSON, `docs/work/T-20261218-08/gate-full-2026-12-20{k,m,n}.log`.

## 结论

**accepted with notes (接受, 带附注)**, 对应治理状态 `[PASS]`.

- Q-10 E1-E4 可执行项完整落地, 独立实跑全部通过, 未发现阻塞性产品缺陷; P3/P4 既有独立复验结论 (accepted with notes) 与代码/日志/JSON 一致.
- P5 迁移后 P4 的 D1/D2/D3 保护仍然存在且有效: D1 在 `server.js` 启动旧索引异步块, D2/D3 在 `src/search-service.js` + `src/search-index.js`. `test/searchidxasync.mjs` 84/0 包含 D1/D2/D3 回归并实际通过; `test/searchservice.mjs` 71/0 覆盖迁移后服务层.
- 附注均为文档/证据标签/残留范围类, 不阻塞 Q-10 E1-E4 主体验收; 环境受限项仍未做, 不得表述为 Q-10 全部容量目标已完成. C-32 建议保持 open (见第 6 节).

## 1. 独立实跑证据

以下全部为单跑 (开始前确认无其它 node 测试进程在运行, 仅有一个与本仓库无关的 service-host 进程), 串行执行, 未与重型门禁或其它子代理并发. 均使用各套件自带的临时目录与随机/隔离端口, 除 `statscheck` 显式用 `STPORT=18803` 覆盖固定端口 8803 外未指定端口; 结束后无残留测试服务或临时目录需要保留. 证据强度 `[实测]`.

| 命令 | 结果 | 耗时 | 退出码 |
| --- | --- | --- | --- |
| `node test/logqueue.mjs` | 101 通过 / 0 失败 | 6.9s | 0 |
| `node test/searchidxasync.mjs` | 84 通过 / 0 失败 (末段含 D2 回归通过) | 6.2s | 0 |
| `node test/q10rss.mjs` | 7 通过 / 0 失败 | 0.6s | 0 |
| `node test/q10ui.mjs` (真实 headless Chrome) | 13 通过 / 0 失败 | 2s | 0 |
| `node test/searchservice.mjs` | 71 通过 / 0 失败 | 0.2s | 0 |
| `node test/statscheck.mjs` (STPORT=18803) | 30 通过 / 0 失败 | 0.9s | 0 |
| `node test/fwlint.mjs` (写本文件前) | 694 文件, 零全角 | - | 0 |
| `node --check server.js` / `src/log-queue.js` / `src/search-index.js` / `src/search-service.js` | 均无语法错误 | - | 0 |

- `q10ui` 独立确认: 临时隔离实例上线, 真实 Chrome 加载 `/settings` 并打开搜索分区, 页面取自 `/api/stats` 的 `SP.search.stats` 数值为正/有限, 面板显示 `运行指标` 与 `内存占用`/`主线程延迟 P95`/`列表缓存` 且与 stats 一致, 无占位/NaN/undefined, 页面零未捕获异常. 与任务预期 13/0 一致.
- `q10rss` 独立确认: 真实临时实例设置 `LANSHELF_RSS_WARN_MB=1`/`LANSHELF_RSS_ACTION_MB=2`, stats 报 `rssLevel=action`/`rssTransitions>=1`; action 级别两次 `/api/list` 仍 200 且有条目, `listCacheSkipped` 增加且 `listCache` 保持为空, search/stats 可用. 这是低阈值 env 覆盖同一 action 路径, 不是真实 512MB 注入.
- `searchservice` 末段独立确认: `startSearchScan` 在 RSS action 级别中止本次扫描并记 `rssActionAborts`/日志 (注入 `memoryGuard`), 迁移后该守卫仍在服务层生效.

## 2. 读码核验

### 2.1 E1-E2 日志队列与轮转 [读码]

- `src/log-queue.js` (474 行): `createLogQueue` 有界 (`maxLines` 4000 / `maxBytes` 4MiB / `maxBatchLines` 200), `push` 满队列丢弃新行并累计 `dropped`/`droppedBytes`, 单在途异步写, 失败计 `writeErrors`/`writeFailedLines` 不重排; `syncMode` 经 `writeSync` 在调用栈同步写; `onFlush` 在每批成功写出后回调; `eolBytes` 让字节记账与 EOL 长度一致; `flushSync`/`drainThen` 用于退出排空; `safeErrText` 去掉盘符路径与反斜杠. `stats()` 无任何绝对路径字段.
- `createOutSink`/`createDiagSink`: out/err 先复制/覆盖 `.1` 再原地截断, diag 关闭后改名 `.1` 再惰性重开; 外部追加过的文件 (大小不吻合) 不轮转并计 `rotateErrors`. 与 `src/log-queue.js` 头部注释, `ARCHITECTURE.md`, `CAPACITY.md` 第 1 节一致.
- `server.js` 接线: 默认预算 out 5MB (`LANSHELF_OUT_LOG_MAX`), err 5MB (`LANSHELF_ERR_LOG_MAX`), diag 20MB (`LANSHELF_DIAG_MAX`), 队列/批大小 env 覆盖 (行 675-689, 709-743). `log()` 脱敏后入 out 队列 (行 860-867), `diag()` 脱敏后入 diag 队列不广播 (871-873); `onFlush` 在批写出后 `broadcastInvalidate(['log'])` (720). 非 TTY 接管 `process.stderr.write` 入 err 队列 (747-760). 退出 `exitAfterLogFlush` 三队列各 `drainThen(...,300)` 后 `process.exit` (765-776), `process.on('exit')` 三队列 `flushSync` 兜底 (779-783), `server-lifecycle` 注入 `exit: exitAfterLogFlush` (10004), `server.on('error')` 亦走该路径 (10332-10335).
- `admin-audit.log` 保持同步严格追加: `appendAuditRaw` 仍用 `fs.appendFileSync(ADMIN_AUDIT_FILE, ...)` (server.js 2718-2731), 未入队列, Q-08 严格审计语义未变.
- `src/stats-snapshot.js` 已含 `logs: d.logStats()`; `server.js` 的 `statsSnapshot` 注入 `logStats: () => ({ out, diag, err })` (9225-9230), `/api/stats` 字段齐全且无路径字段.

### 2.2 E3-E4 索引异步与 P4 D1-D3 在 P5 迁移后的状态 [读码 + 实测]

- `src/search-index.js` (204 行): `parseIndexText` 每 256 行且超过 `yieldMs` 时让出并检查 `shouldAbort`; `loadIndexFile` 用 `fsp.readFile` 后解析; `saveIndexFile` 流式写 tmp, 提交前检查 `shouldAbort` 后同步 `renameSync` (可注入), 检查与覆盖之间无 await, 失败/中止删 tmp 且不动旧文件; `searchIndexMap` 每 128 条且超过时间片让出, 支持 `shouldAbort`, `limit` 取 floor 且 `limit===0` 返回空. 与 `ARCHITECTURE.md` 第 45-46 行一致.
- P5 后索引状态与生命周期由 `src/search-service.js` 的 `createSearchService` 持有 (`state` 对象含 `idx/loaded/epoch/loadPromise/loadEpoch/scan/scanTimer/scanDirty/scanGen`), `server.js` 经 `getSearchSvc()`/`sSt()` 与同名薄包装接线 (server.js 4174-4203, 9225-9266, 9411, 9429). 与 `ARCHITECTURE.md` search-service 条目一致.
- D1 (启动旧索引载入期间 deleteidx 不被重建撤销): `server.js` 启动分支 (10282-10306) 中 `meta.files === null` 走 async 自执行块, 进入时捕 `const epoch = sSt().epoch`, `await loadSearchIdx()` 后先判 `if (epoch !== sSt().epoch) return;` 再决定是否置 `loaded` 或 `startSearchScan()`. `deleteSearchIdx`/`reindexSearch`/`abortSearchScan`/切 Everything 均递增 `S.epoch`. 保护仍在. `searchidxasync` 第 6 节 (500k 行无 sidecar 旧索引, 启动载入期间 deleteidx) 实测通过. [读码 + 实测]
- D2 (跨世代不复用旧单飞 Promise): `search-service.js` `loadSearchIdx` (113-147) 仅在 `S.loadPromise && S.loadEpoch === epoch` 时复用, 否则新建 run 并覆盖 `S.loadPromise`/`S.loadEpoch`; `finally` 只在 `S.loadPromise === run` 时清空; `ensureSearchIdxLoaded` (181-193) 捕获调用时 `epoch`, `await` 后若 `epoch !== S.epoch` 直接返回当前 `S.idx` 不冒充成功. `server.js` `applySearchCfgChange` 切到 everything 时 `sSt().epoch++` (4013-4016). `searchidxasync` 第 7 节 (懒载入中切 everything 再切回 index) 实测通过. [读码 + 实测]
- D3 (保存提交点不受 abort 窗口影响): `saveIndexFile` 最终 `if (shouldAbort()) ...` 后立即同步 `renameSync(tmpFile, file)`, 其间无 await; `search-service.js` `saveSearchIdx` 在 `await saveIndexFile` 返回 ok 后只做 `fs.statSync` 与 `writeIdxSidecar()` (同步 `writeFileAtomic`), 无外部事件插入窗口. `searchidxasync` 第 2 节修复回归 (shouldAbort 恒真时注入 `renameSync` 调用 0 次, 旧索引 `OLD-INDEX` 保留, tmp 清理; 成功路径同步 rename 1 次) 实测通过; 第 5 节真实 server 的 reindex/deleteidx 流程通过. [读码 + 实测]
- E3 保留项核对: `startSearchScan` (search-service.js 223-366) 仍为 async, `fsp.readdir` + `fsp.stat` 每批 32 并发 (STAT_CHUNK=32), 60ms 切片, 每次 await 后核对 `myGen !== S.scanGen`, 保留 scanLimit/hitLimit/引擎切走中止/进度字段; RSS action 守卫在每片开头 (256-261), `rssActionAborts++` 后 `abortSearchScan` 并保留计数; `idxNoteDir` 异步分片 (195-221) 且 `src/routes/list.js` 两处 `await`; `searchIndexed` async 且 `src/routes/search.js:118` await. 未发现迁移导致的行为回退. [读码]
- `/api/stats` 泄漏核对: `logs` 统计无路径字段, `safeErrText` 清理盘符路径; `test/logqueue.mjs` 第 8 节断言 `/api/stats` JSON 不含 `\\`, 临时目录名与日志文件名 (实测 101/0); `test/statscheck.mjs` 单独复跑 30/0. [读码 + 实测]
- `memoryGuard` 接线: `server.js` 5375-5405 创建 `memoryGuard`/`eventLoopStats`/`memoryStats`; `listCachePut` 在 action 级别 `listCacheSkipped++` 跳过非关键缓存写入 (5420-5430); `q10rss` 7/0 与 `searchservice` 71/0 实测覆盖. [读码 + 实测]

## 3. 门禁日志与基准 JSON 核对

### 3.1 门禁日志 (日志核对, 未重跑完整门禁) [实测-日志核对]

- `docs/work/T-20261218-08/gate-full-2026-12-20k.log` (P4 最终, UTF-16LE, 创建 09:41:59, 最后写入 10:03:19, 整轮 21m20s): quick-static selected=9 passed=9, doc 6/6, package-smoke ok 17.7s (packagesmoke 46/0), iso-full `COUNTS selected=88 passed=87 failed=0 skipped=1` (唯一 skip 为 p1check 无 LS_PASS), `[gate] done failed=0`. Q-10 相关套件: setcheck 658/0, capcheck 123/0, logpoll 完成, logboundcheck 19/0, statscheck 30/0, q06routes 948/0, p0gate 54/0, p0fix 77/0, q10ui 13/0 (1.8s), logqueue 101/0 (6.8s), searchidxasync 84/0 (6.1s). 与 report 第 12.1 节第三轮 k 描述一致 (iso-full 1253.2s 为子阶段耗时, 整轮 21m20s 亦一致). [实测-日志核对]
- `gate-full-2026-12-20m.log` (P5 第一轮, 创建 11:09:20, 最后写入 11:30:42, 整轮 21m22s): quick-static 9/9, doc 6/6, package-smoke ok 18.4s, iso-full ok 1253.7s `COUNTS selected=92 passed=91 failed=0 skipped=1` (唯一 skip 为 p1check), `[gate] done failed=0`. 相关套件: q09modules 42/0, setcheck 658/0, capcheck 123/0, logpoll 完成, logboundcheck 19/0, docacheck 36/0, statscheck 30/0, exccheck 24/0, shutdowncheck 46/0, p0fix 77/0, p0gate 54/0, q04privacy 51/0, q06routes 948/0, q08reliability 29/0, q10ui 13/0, logqueue 101/0, searchidxasync 84/0, searchservice 71/0. [实测-日志核对]
- `gate-full-2026-12-20n.log` (P5 附注处理后最终, 创建 11:44:38, 最后写入 12:06:16, 整轮 21m37s): quick-static 9/9, doc 6/6, package-smoke ok 18.2s, iso-full ok 1269.3s `COUNTS selected=92 passed=91 failed=0 skipped=1` (唯一 skip 为 p1check 无 LS_PASS), `[gate] done failed=0`. 各 Q-10 相关套件计数与 m 一致 (logqueue 101/0, searchidxasync 84/0, searchservice 71/0, q10ui 13/0, statscheck 30/0, q06routes 948/0, p0gate 54/0, q04privacy 51/0, shutdowncheck 46/0, packagesmoke 46/0, logboundcheck 19/0). 与 `ARCHITECTURE.md` Q-06 C1-C3 条记录的 m/n 时间与 iso-full 耗时一致. [实测-日志核对]
- `q10rss` 不在 runall 清单 (`test/runall.mjs` 无条目, 共 4 处匹配分别为 q10ui/logqueue/searchidxasync/searchservice); report 与 status 均只把它记为单独实跑 7/0, 未声称在门禁内, 核对一致.

### 3.2 基准 JSON 与报告/CAPACITY 数值对照 [读码 + 数据核对]

- `bench-capacity-100k-async.json`: `indexScan` scanMs 2288, indexed 100000, dirs 65, indexBytes 4701303, hitLimit false, waitMs 2281; `listBig` p50 1.7/p95 7.4ms (truncatedRuns 0); `listSub` p50 108.1/p95 120.9ms; `search` p50 37.1/p95 39.4ms; `statsBefore` RSS 134.38MB, `statsAfter` RSS 141.95MB, `statsFinal` RSS 162.66MB; `statsAfter.eventLoop` p50 10.02/p95 14.76/p99 37.88/max 268.96ms; `concurrentDuringScan` 65 轮 260 请求 0 失败 p50 2/p95 6.2/max 220.1ms, `scanRunningObserved=65`, 状态计数 65/130/65 全 200; `playbackDuringScan` 2 路 200, startMs 56.9/143.9, readyMs 266/353; `reindexScan` scanMs 2393, indexed 100002; `rssBudgetOverride` 均为 default(384)/default(512). 与 report 第 12 节修订条, verdict-p4 第 5 节, CAPACITY 第 3/3.1 节表格数值一致. [数据核对]
- `bench-capacity-1m.json`: `indexScan` scanMs 26564, indexed 1000000, dirs 129, indexBytes 47221311, hitLimit false; `listBig` p50 1.7/p95 10.1ms; `listSub` p50 734/p95 734.5ms; `search` p50 37.7/p95 40.1ms; RSS statsBefore/statsAfter/statsFinal 325.6/330.87/317.55MB; `statsAfter.eventLoop` 10.02/13.34/20.22/341.31ms; `concurrentDuringScan` 728 轮 2912 请求 0 失败 p50 1.8/p95 3.1/max 233ms, `scanRunningObserved=728`; `playbackDuringScan` 2 路 200, startMs 95.8/93.3, readyMs 414/310; `reindexScan` scanMs 26438, indexed 1000002; `rssBudgetOverride` warnMB "2048", actionMB "4096". 与 report 第 12 节, CAPACITY 第 3/3.1 节一致. [数据核对]
- 1M 基准使用 `--rsswarn=2048 --rssaction=4096` 属预防性覆盖阈值, JSON 已如实记录, report 第 12 节与 CAPACITY 均写明 "避开默认 384MB warn 附近软阈值降级; 采样 RSS 低于 384/512MB; 默认阈值下峰值是否触发 action 未经实测; 低阈值 env q10rss 覆盖 action 路径; 真实 512MB 注入未做", 未发现把 1M 基准表述为默认阈值实测的夸大. [读码]
- `tools/dev/bench-capacity.mjs` 计量口径核对: `startMs` 为 `POST /api/play/start` 本身耗时; `readyMs` 从发起 POST 前取 `performance.now()` 起点, 与并发请求循环并行轮询至首次 `ready`; 并发循环以 `scanning===false` 终止, `scanRunningObserved == rounds` 证明覆盖整段扫描. 原 A1/A2 计量问题已修正. [读码 + 数据核对]

## 4. 报告/状态/C-32 现状与残留核对

已核对 report 第 11/12/12.1 节, `status.md`, `CONFLICTS.md` C-32, `CAPACITY.md` 所记 "未做/残留" 是否如实:

- 已如实列出且与代码相符: 慢盘/网络盘模拟未做; 真实 512MB 注入未做 (仅低阈值 env `q10rss` 覆盖 action 路径, 未断言扫描中途 `rssActionAborts`; `searchservice` 单测覆盖扫描层 action 中止); 长时多路解码/转码未做 (仅 2 路 0.3s testsrc remux, 文件 2 个); `listSingle` 大目录同步 `readdir` 仍是热点 (1M 场景子目录 7813 文件约 734ms); 搜索仍 O(n) 全表 (1M 约 37.7ms/次); `loadIndexFile` 峰值内存未采样; `saveIndexFile` 固定 `.tmp` 同目标并发保存未互斥 (N1, 低风险, 真实 server 未复现); Q-10 E5 在本 verdict 之前未出具; C-32 open. [读码 + 数据核对]
- `src/log-queue.js` 注释明示 `admin-audit.log` 不入队列; err 通道仅捕获 `process.stderr.write`, 原生崩溃直写不经队列由托盘启动前轮转兜底; `drainThen` 300ms 超时后极端慢盘在途批可能丢失 - 与 report/CAPACITY 一致. [读码]
- 未发现报告或状态把未做项写成已做, 也未发现把低阈值 env 测试写成 512MB 实测. P3 的真实 Start-Process 重定向手动数字 (out rotations=2, diag rotations=1 等) 本轮未重跑, 只核对代码路径与 `logqueue` 集成用例; 按 `[文档]` 记录, 与 verdict-p3 的处理一致.

## 5. 缺陷与附注

### 产品缺陷

- 未发现阻塞性或功能性产品缺陷. Q-10 E1-E4 行为与契约/测试/日志一致; P5 迁移未破坏 P4 D1-D3 与 RSS action 保护. [读码 + 实测]

### 附注 (不阻塞验收)

| 编号 | 级别 | 位置 | 说明 |
| --- | --- | --- | --- |
| E5-N1 | 附注/证据标签 | `docs/work/T-20261218-13/report.md` 第 12 节; `docs/ops/CAPACITY.md` 第 3 节表头 | RSS 列名 "启动后 / 载入后 / 结束" 与实际采样点不符: `bench-capacity.mjs` 先 `waitIndexReady` 等首轮后台扫描完成才取 `statsBefore` (JSON 键名 statsBefore), 列表与搜索轮次后才取 `statsAfter`, reindex 与播放后取 `statsFinal`. 因此 "启动后" 实为首扫完成后, "载入后" 实为列表/搜索后, 不是惰性载入阶段, 惰性载入峰值 RSS 未采样; 数值本身与 JSON 一致. 建议改列名为 "首扫完成后(statsBefore) / 列表与搜索后(statsAfter) / 结束(statsFinal)". |
| E5-N2 | 附注/注释漂移 | `src/search-index.js` 第 3-5 行头注释 | 仍写 "server.js keeps the state (searchIdx / searchScan / generation)"; P5 后状态由 `src/search-service.js` 持有, `server.js` 仅薄包装, `ARCHITECTURE.md` 已写对. 建议下次触碰该文件时同步注释. |
| E5-N3 | 附注/文档位置漂移 | report 第 12/12.1 节, `status.md` 第 12 行, `CONFLICTS.md` C-32 | P4 文档把 `searchIdxEpoch`/`searchIdxLoadEpoch`/`startSearchScan`/`loadSearchIdx` 等描述为位于 `server.js`; P5 (70aa7e7) 后它们位于 `src/search-service.js`, `server.js` 仅保留声明的薄包装与启动旧索引异步块 (D1 仍在 server.js). 行为与保护已核对成立, 属位置表述漂移; 建议在 C-32 收口时一并说明. |
| E5-N4 | 附注/状态陈旧 | `docs/work/T-20261218-13/status.md` | 最后更新 10:25 停在 P4 收尾, "下一步" 仍写 P5/之后 P6; 当前 HEAD 已有 P5 提交 70aa7e7 与工作区 P6 增量, status 未反映 E5 验收与 P5 完成. 属任务包状态更新滞后, 建议 lead 收口时同步. |
| E5-N5 | 附注/运维文档完整性 | `docs/ops/CAPACITY.md` 第 6 节 | 已列慢盘/512MB/长时多路/listSingle/O(n) 等, 但未列 "loadIndexFile 峰值内存未采样" 与 "saveIndexFile 固定 .tmp 并发保存未互斥 (N1)" 两项 (report 第 12 节与 status 已列). 建议补入以免运维文档漏读残留. |
| E5-N6 | 附注/残留范围 | Q-10 整体目标 | 环境受限项 (慢盘/网络盘模拟, 真实 512MB 注入, 长时多路解码/转码) 与低风险加固项 (listSingle 同步 readdir, 搜索 O(n), load 峰值采样, 固定 tmp 并发互斥) 仍未做; 默认 384/512MB 阈值下 1M 扫描的峰值行为未实测. 这些不阻塞 E1-E4/E5 验收, 但不得把 Q-10 表述为所有容量目标已完成. |
| E5-N7 | 附注/既有安全卫生残留 | `src/log-queue.js` `safeErrText` | 盘符路径与反斜杠清理有单测与 statscheck 佐证; 含空格路径只替换到空格前, UNC 路径仅去反斜杠, 无盘符片段可能残留但无反斜杠/不触发 statscheck. 与 verdict-p3 N-4 一致, 非本轮引入. |
| E5-N8 | 附注/措辞精度 | `docs/ops/CAPACITY.md` 第 3 节说明 | "每个含 1563 (100k) 或 7813 (1M) 个文件" 为除不尽时的单目录上限近似; 实际最后一个子目录为 1531 / 7749 个文件. 数值影响可忽略, 可改 "最多". |

## 6. C-32 状态建议

- 事实: Q-10 E1-E4 可执行项已完成并经独立复验 (verdict-p3.md, verdict-p4.md 第二轮均 accepted with notes), 本轮 E5 整体验收 **accepted with notes**; 环境受限项与若干低风险加固项未做, 并已如实记录在 report/status/C-32/CAPACITY (CAPACITY 补 E5-N5 两项后齐全).
- 建议 **C-32 保持 open**, 但在台账中把现状改写为: "Q-10 E1-E4 可执行项与 E5 独立整体验收已完成 (verdict-p3.md / verdict-p4.md / verdict-e5.md, accepted with notes); 搜索索引状态与生命周期已随 P5 迁入 src/search-service.js; 剩余为环境受限项 (慢盘/网络盘模拟, 真实 512MB 注入, 长时多路解码/转码) 与低风险加固项 (listSingle 同步 readdir, 搜索 O(n), loadIndexFile 峰值内存采样, saveIndexFile 固定 tmp 并发互斥 N1, 默认阈值 1M 峰值未实测)."
- 关闭条件建议: 由甲方或维护者书面接受上述残余范围 (或将环境受限项另行立任务) 后, 才可将 C-32 改为 fixed; 若要求全部实测闭环, 则保持 open 并单列残余任务. 不建议在未获书面接受残留前直接标记 fixed/整体目标完成.

## 7. 文件改动声明

- 本轮验收仅新建并写入 `docs/work/T-20261218-13/verdict-e5.md` 这一个文件; 未修改任何产品代码, 测试或其它文档; 未执行 `git add`, `git commit`, `git push`; 未删除任何文件.
- 测试运行均为套件自带临时目录与隔离端口, 未在仓库留下脚本或数据; 未保留后台进程.
- 写后 `node test/fwlint.mjs` 复核: 695 文件, 零全角, exit 0 (首轮发现本文件含 8 处全角标点, 已改为 ASCII 标点后复跑通过; 写本文件前为 694 文件零全角).
