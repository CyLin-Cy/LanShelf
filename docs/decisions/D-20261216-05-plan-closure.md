# D-20261216-05 分阶段整改计划收口记录

日期: 2026-12-16

状态: current

决策编号: D-20261216-05

任务编号: T-20261216-28 (收口汇总 + 隔离全量复跑)

背景: 2026-12-16 的 `LanShelf 分阶段整改计划` (桌面文件 `LanShelf-分阶段整改计划-2026-12-16.md`, 名称见 `D-20261216-01-plan-name.md`) 各阶段已由 30 个任务目录 (T-20261215-01, T-20261215-02, T-20261216-01 至 T-20261216-28; 其中 T-20261216-28 为本收口任务) 逐项执行. 29 个实施任务全部 status `passed`, 各有 `docs/work/<TASK_ID>/` 的 brief / status / report 与 `verdict.md`; 管理层记录中 T-20261215-01 用 manager-signoff, T-20261215-02 无 manager-close.md, 已结案的实施任务 T-20261216-01 至 T-20261216-27 各有 manager-close.md (T-20261216-28 结案时写入). 回滚快照不是每个任务都有 (见第 2 节). 本文是收口时的汇总与残余事项清单, 不替代各任务包.

## 1. 计划阶段 -> 任务映射

| 计划阶段 / 条目 | 任务 | 最终验收 | 关键交付或证据 |
| --- | --- | --- | --- |
| 第 1 阶段 上下文止血 | T-20261215-01 | PASS (verifier-01) | `docs/current/` `docs/decisions/` `docs/archive/` 分层, `AGENTS.md` 压缩, `CONFLICTS.md` 建立, 历史文档标 historical |
| 第 4 阶段前置设计 (前端 boot 与同步总线脱离 SP 的状态归属) | T-20261216-10 | PASS (r4, verifier-15) | `docs/decisions/D-20261216-02-frontend-state-ownership.md` (12 节, 验收时 547 行; 之后随实施记录增长): 前端结构与状态归属设计, 5.2 五步与批次 A/C 的实施方案依据 |
| 批次 B 第 1 步评估 (迁 SP.sync 14 子字段到独立对象) | T-20261216-13 | PASS (verifier-19) | `docs/decisions/D-20261216-03-sync-bus-extraction.md`: 方案 A (顶层 const SyncBus + SP.sync 引用别名) 被推荐并随后由 T-20261216-14 实施 |
| 第 2 阶段 P0-1..P0-5 (缓存上限 / 写盘失败语义 / 会话撤销 / 启动清理竞争 / 自动清理并发) | T-20261215-02 | PASS (verifier-02) | `server.js` 行为修复; 回归 `p0fix` 75/0, `p0-gate` 54/0, `capcheck` 26/0, `trimplan` 51/0, `admit` 21/0; 当前契约同步 |
| Phase R0 回滚基线 + Phase P1-1 数据目录独占锁 | T-20261216-01 | PASS (verifier-03, 首轮 RETURN 修订后) | `backup/rollback-T-20261216-01/` 7 份字节级快照 + MANIFEST + hunks-map + 逐项补丁; 同解析 DATA_DIR 单实例独占锁 (命名管道/抽象套接字, 锁名 SHA-256 派生); `p1lock` 52/0; `server.js` 当时 774249 字节 `CD996EA9...` |
| 第 3 阶段 config-store | T-20261216-03 | PASS | `src/config-store.js`; `configstore` 48/0 (本轮复跑) |
| 第 3 阶段 session-store | T-20261216-04 | PASS | `src/session-store.js`; `sessionstore` 106/0 (本轮复跑) |
| 第 3 阶段 cache-policy | T-20261216-05 | PASS | `src/cache-policy.js`; `cachepolicy` 103/0 (本轮复跑) |
| 第 3 阶段 task-registry | T-20261216-07 | PASS | `src/task-registry.js`; `taskregistry` 76/0 (本轮复跑) |
| 第 4 阶段 服务端生命周期 | T-20261216-08 | PASS | `src/server-lifecycle.js`; `serverlifecycle` 61/0 (本轮复跑) |
| 第 4 阶段 托盘监督器抽离 | T-20261216-09 | PASS | `tray-supervisor.ps1` (13 个函数: 端口探测 / 错误日志尾部 / 进程启停 / 健康探活等), `tray.ps1` 保持行为逐语句等价 |
| 第 4 阶段 前端 boot 显式化 | T-20261216-11 | PASS (r1 后修订) | `init()` 成调度壳: `bootShared()` / `bootSettings()` / `bootHome()`; 行为不变 |
| 第 4 阶段 同步总线脱 DOM + 脱 SP | T-20261216-12 (SyncDom), T-20261216-14 (SyncBus 建立), T-20261216-15 (SyncBus 代码改名), T-20261216-18 (SyncWiring 合并接线), T-20261216-19 (SyncGate 注入), T-20261216-20 (删 `SP.sync` 别名) | PASS / PASS-WITH-NOTES | 14 子字段顶层 `const SyncBus`; `SyncDom` / `SyncWiring` / `SyncGate` 三个注入适配器; `SP` 自有键 23 -> 22; 旧名零残留; `synclive` 120/0, `syncwiringcheck` 40/0, `syncgatecheck` 31/0, `syncaliascheck` 58/0 |
| 第 4 阶段 前端纯工具函数文件 (批次 A) | T-20261216-16, T-20261216-17, T-20261216-21, T-20261216-22 | PASS-WITH-NOTES | `public/sp-util.js` 57 个顶层名字 (50 function + `spEsc` 箭头 + `NAME_JUNK` + 3 表 + 2 正则); `sputilcheck` 292/0; `public/index.html` 1352419 -> 1311435 字节 (T-22 后, 1320615 为 T-22 前), 顶层函数 711 -> 661 (批次 A 后, 再经 T-25/T-26 至 658) |
| 文档/注释漂移清理 (批次 D 前置) | T-20261216-23 | PASS-WITH-NOTES (首轮 RETURN 后修订) | `README.md` / `test/README.md` / `ARCHITECTURE.md` / `CONFLICTS.md` / `test/runall.mjs` note 清理; 剥离注释 token 流不变 |
| 批次 D 评估 (死代码/旧兼容盘点) | T-20261216-24 | PASS-WITH-NOTES | `D-20261216-04-dead-code-cleanup-assessment.md`: 14 项候选 (D-1..D-14) 的引用面/风险/建议; 新登记 C-22 |
| 批次 D 第一批 (删 scheduleBgPoll / bgPollTimer / spBarDetach / spAuditFollow 旧 id) | T-20261216-25 | PASS-WITH-NOTES | `index.html` 661 -> 659 函数, CRLF 21644 -> 21627; `parts.json` 重生成; C-22 修 (`README.md` 去自动迁移说明) |
| 批次 D 第二批 (删 spConfirm + setcheck 静态断言) | T-20261216-26 | PASS-WITH-NOTES | `index.html` 659 -> 658 函数, CRLF 21627 -> 21616; `setcheck` 6659/6661 断言改 1 与 `spAsk 确定`; `spEsc(` 调用点 170 -> 169 |
| 批次 D 第三批 (删 /api/play/background 与 background 全链) | T-20261216-27 | PASS-WITH-NOTES | `server.js` 删路由 + AUDIT_ACT 标签 + status 回包字段; `src/task-registry.js` 快照 10 键; index bgchip gate 去 background 半句; CRLF 21612; PROJECT-MAP 路由 44 -> 43 |
| 既有测试夹具修复 (cachecheck / transcodecheck 隔离) | T-20261216-02, T-20261216-06 | PASS | `cachecheck` 夹具与 P0-4 启动清理对齐, 日志隔离; `transcodecheck` 第 9 节单实例锁适配 |
| 收口汇总 + 隔离全量复跑 | T-20261216-28 | 见 status / verdict | 本文 + 任务包 |

后续 (T-20261216-30, 提交后): `commentlint` 5 处存量清零 (index 两处注释的间隔号改为加号/去掉, setcheck 注释间隔号, measure-q1 注释的本机盘符改为占位 X:\ 并注明产物是运行时文件); setcheck 隔离复跑 658/0 (审计时间读 LANSHELF_LOG_DIR 指定的审计日志, 浮层已加入夹具仅在客户端补一个盘符根并在量完复原); 发版 1.11.0 (`server.js` APP_VERSION 与 `package.json` version 同步, `CHANGELOG.md` 新增 1.11.0 一节, versionlint / changeloglint 通过).

## 2. 最终度量 ([实测], 2026-12-16 18:2x +08:00)

| 对象 | 数值 |
| --- | --- |
| `server.js` | 746733 字节, SHA-256 `92B5F8D581A164AB2A29E21E719EC503E2066D5C5E5A2FA8AF906F77528107AE`, 419 个顶层函数, 相对 R0 基线 (774249) 减 27516 字节 |
| `public/index.html` | 1309856 字节, SHA-256 `065A57D61FE4984EE5F2893DA3D2E7BF9AB9F4B275733EEBA8822FBB52C86B93`, CRLF 21612, 658 个顶层函数 / 8 轮; 相对 T-16 前 (1352419) 减 42563 字节 |
| `public/sp-util.js` | 42455 字节, 57 个顶层名字 |
| `public/parts.json` | 18434 字节, 658 条目 (home 72 / set 325 / both 261) |
| `src/` 模块 | `config-store.js` 3068, `session-store.js` 15303, `cache-policy.js` 13190, `task-registry.js` 11698, `server-lifecycle.js` 5133 |
| `tray-supervisor.ps1` | 19176 字节, 13 个函数 |
| `test/runall.mjs` | 67 条 SUITES, 12 条 groupOnly, 8 个 GROUPS 键 (doc/ui/phone/folders/overlay/settings/sec/legacy) |
| 任务包 | `docs/work/` 30 个任务目录 (T-20261215-01..02, T-20261216-01..28): 29 个实施任务 status `passed` 且各有 `verdict.md`; 另有 T-20261216-28 收口任务 (当前 review, 验收结论见其 verdict.md) |
| 回滚快照 | `backup/rollback-T-*` 共 25 个目录 (rollback-T-20261216-01 及 03..28 中除 10, 13 共 25 个; 含本任务 T-20261216-28). 无快照的任务: T-20261215-01, T-20261215-02, T-20261216-02, T-20261216-10, T-20261216-13 (纯文档/设计或测试夹具任务) |
| 治理台账 | `CONFLICTS.md` C-01..C-22: 20 条 fixed, C-13 verified, C-18 本轮改 verified (见第 4 节); open 0 |
| 版本 / HEAD | 收口时 1.10.1; 随后提交 542f8e3 / 3188d06 / 7f2fcdc (T-29 setcheck 断言), T-30 发版 1.11.0 (见下) |

## 3. 逐任务独立验收统计 ([读码] 自各 verdict.md 首段)

- 首轮即 PASS 或最终 PASS 的: T-20261215-01, T-20261215-02, T-20261216-01 (修订后 PASS), T-20261216-02 (修订后 PASS), T-03, T-04, T-05, T-06, T-07, T-08, T-09, T-10 (r4 PASS), T-11 (r1 RETURN 修订后), T-12, T-13, T-14.
- PASS-WITH-NOTES: T-20261216-15, T-20261216-16, T-20261216-17 (r2), T-20261216-18 (r2), T-20261216-19, T-20261216-20, T-20261216-21, T-20261216-22, T-20261216-23 (r2), T-20261216-24, T-20261216-25, T-20261216-26, T-20261216-27.
- 29 个实施任务最终 status 均为 passed. 返工形态不一: T-20261216-17 / 18 / 23 的 RETURN 原件留在 `verdict.md`, 复验结论写 `verdict-r2.md`; T-20261216-10 / 11 / 14 另有 `verdict-r*.md` 文件且最终结论在 `verdict.md`; 原件均未被覆盖, 具体以各任务目录实际文件为准.

## 4. 决定与残余事项

### 4.1 C-18 (文档与实现一致性 lint) 的处置

C-18 记录 README / test/README 部分说明与实现不一致且不能只靠现有 lint 发现; T-20261216-23 已修正当时所列位置; 本轮抽核对 README:19 与 test/README:48 两处仍与实现一致; 证据列中 README:257/282 与 test/README:174 的行号已随文档增删漂移, 属易漂移断言, 长期引用改用关键词/符号. 本任务决定**不新增**第二份文档与实现一致性 lint: 任何这样的 lint 必须硬编码文档行号或文案清单, 会与现有 `commentlint` / `changeloglint` / `tierlint` 一样成为第二份事实源; 文档漂移继续按 `CONFLICTS.md` 台账登记并在 doc 任务中核对. C-18 状态由 proposed 改 verified, 下一步写明该决定.

### 4.2 残余事项 (不阻断收口, 留后续任务)

1. 默认全量整组复跑: 原收口时未执行 (runall 默认 BASE 8787 指向真实运行中服务). **T-20261216-31 已解决**: `test/runall.mjs --iso` 自起临时实例 (数据/缓存/日志/令牌全在 %TEMP%\lanshelf-iso-*, 默认端口 8790, e2e 另用 8791 带共享根夹具), 实测 2026-12-16 `node test/runall.mjs --iso` 默认全量 **55/55 通过** (15m50s, exit 0), 真实 8787 / config / logs 未变. 默认集 = SUITES 67 条中未标 groupOnly 的 55 条 (12 条 groupOnly 仍按需 --only= 选跑). 详见 `docs/work/T-20261216-31/report.md`.
2. `test/setcheck.mjs` 既有失败已全部关闭: 静态 2 条随 T-20261216-29 改查 sp-util.js 修好 (653/5); 环境夹具 5 条随 T-20261216-30 适配 (审计时间读 LANSHELF_LOG_DIR, joined 夹具客户端补种复原), 隔离复跑 **658/0**; T-20261216-31 起 --iso 默认全量中 setcheck 658/0.
3. `commentlint` 既有 5 处违规 (基线 32) 已在 T-20261216-30 清零 (0 违规, runall baseline 改为 0).
4. `isProgramFilesDir` (`server.js`, 零调用但为未启用更严策略实现) 与 `fb-sp-logbig` / `fb-sp-auditbig` 旧键清理,`permVer` / `STRICT_NEW_KEYS`,`syncJobs` / `coverFallback` 均按 D-04 评估保留.
5. git 工作区保留全部累计未提交改动 (`git status --short` 默认口径 148 项; `-uall` 口径见当次运行), 未 commit / push.
6. 新建的文档同步未回到桌面计划副本 (计划原件保持只读工作副本).

## 5. 验证命令

```text
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/taskregistry.mjs
node test/dpcheck.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/configstore.mjs
node test/sessionstore.mjs
node test/cachepolicy.mjs
node test/serverlifecycle.mjs
node test/selftest.js
node test/synclive.mjs
node test/runall.mjs --only=doc
```

结果见 `docs/work/T-20261216-28/report.md`.
