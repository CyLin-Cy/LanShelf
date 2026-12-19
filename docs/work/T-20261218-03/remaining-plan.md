# LanShelf 剩余工作执行计划与提交切分方案

日期: 2026-12-20 (Asia/Shanghai)

适用计划: `LanShelf-关键问题整改方向与目标计划-2026-12-18.md` 的 Q-01 至 Q-10

基线: C0 检查点 `1afe4a684eb9a7b2e2d8546eb115e63acc5c789d` (2026-12-20 03:23) 已提交并推送 `origin/main`; CI 修复 `cc8be697` 已推送; GitHub Actions run 50530518065 success (见 T-20261218-08 report 第 24 节).

权威状态源: 本计划配合仓库内 `docs/work/T-20261218-03/current-summary.md` 与各任务包 `docs/work/T-20261218-xx/{report,status,verdict}.md` 使用. 若本计划与磁盘最新证据冲突, 以磁盘当前代码和实测结果为准, 并同步更新本计划.

## 1. 目的与当前判断

1. Q-01 至 Q-10 的原计划整改中, Q-01,Q-02,Q-03,Q-04,Q-08 已整改关闭; Q-05 与 Q-09 已独立验收为 `accepted with notes`; Q-06 路由迁移主体完成但领域模块与独立服务未提取; Q-07,Q-10 部分完成. 整体目标尚未全部验收.
2. 现阶段先把已经验证的成果做一次检查点提交, 再按剩余清单逐项推进, 每个阶段或子项验证通过后提交一次, 避免等到全部完成后再一次性提交.
3. 剩余项分散在 Q-05,Q-06,Q-07,Q-09,Q-10 五个任务包, 其中若干属于大改或受外部环境限制. 本计划统一列出缺口,顺序,验证命令,提交切分和外部受限项, 作为后续实施的单一工作清单.

## 2. 状态术语

| 术语 | 含义 | 后续处理 |
| --- | --- | --- |
| 已关闭 | 该任务包计划范围内整改已完成, 代码写入磁盘, 定向与回归测试通过, 验收结论写入 verdict 或 lead 接受记录, status 为 accepted | 无计划内动作, 仅在后续改动影响时回归 |
| accepted with notes | 主体验收通过, 有保留意见或附注跟踪项; 不是失败, 也不等于全部细节做完 | 跟踪项在后续小项或阶段中处理, 不阻塞主线开始 |
| 部分完成 | 只完成原计划的一部分; 已完成的保留, 未完成项在本计划逐条列出 | 继续推进到可验收 |
| 外部受限 | 需要 GitHub 远端,Node 22 环境,大容量磁盘或长耗时设备等本工作区不具备的条件 | 先记录阻塞, 条件具备后执行, 不宣称已通过 |

已关闭只表示**责任范围内的整改验收完成**, 不是 git 状态, 不表示代码已提交, 也不表示整个 Q-01..Q-10 目标完成.

## 3. 已验证基线与门禁策略

### 3.1 最近一次完整门禁

- 命令: `node tools/dev/gate.mjs --full`
- 证据: `docs/work/T-20261218-08/gate-full-2026-12-19g.log` 与 `%TEMP%\lanshelf-check\check-2026-12-19T13-22-42.log` (如临时日志已被清理, 以仓库内 gate-full-2026-12-19g.log 为准).
- 结果: exit 0, 约 20m40s; `[gate] node 26.15.0`; quick-static 9/9; doc 6/6; package-smoke 46/0 (白名单 71 文件); iso-full ok 1240.1s, `COUNTS selected=83 passed=82 failed=0 skipped=1`, 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `[gate] done failed=0`.
- 档位: full 83 支 (全部登记, 含 shape 档 5 支与 groupOnly); 默认隔离档 64 支 (不含 groupOnly/device/shape); shape 档 5 支 (`setcheck`, `sputilcheck`, `syncwiringcheck`, `syncgatecheck`, `syncaliascheck`); quick 档 9 支; device 档 `p1check`; live 档依赖现成实例的 base 套件.
- `node test/fwlint.mjs`: 667 文件零全角 (以当前仓库文件数为准).

### 3.2 后续门禁节奏

1. 每个微改动: `node --check` 改动文件 + 对应套件 (例如 `node test/q06routes.mjs`) + `node test/fwlint.mjs`.
2. 每个小项完成: `node test/runall.mjs --tier=quick`, `node test/packagesmoke.mjs`, 受影响套件定向回归 (`runall --iso --only=...`).
3. 每个阶段结束: 必跑 `node tools/dev/gate.mjs --full` (约 20 分钟), 通过后才能宣称该阶段完整门禁通过并提交阶段检查点.
4. 最终收口: 完整门禁 + Q-05/Q-06/Q-07/Q-10 独立验收 + 更新 `current-summary.md` 与 `CONFLICTS.md` 各编号状态. 在此之前不得把整体目标标为完成.
5. 完整门禁的 skipped 只有 `p1check` 按设计, 但仍需在报告中说明; CI/Node 22 未实跑前不得写 CI 已通过.

## 4. 剩余工作清单

### 4.1 Q-09 附注跟踪项 (T-20261218-08, accepted with notes)

| 编号 | 缺口 | 具体要求 | 验证/证据 |
| --- | --- | --- | --- |
| A1 | GitHub Actions 未在 GitHub 实际运行; Node 22 未实测; gate.yml 只跑 quick/doc/package-smoke, 不等同 gate --full | 在具备远端仓库访问后触发 workflow, 记录 run URL/结论; 在单独 Node 22 环境跑 quick/doc/packagesmoke, 可行时跑 gate --full; 改造 workflow 或明确覆盖边界 | 远端 run 链接与日志; Node 22 版本与命令结果; 否则保持外部阻塞记录 |
| A2 | shape 档 5 支仍含 658 函数数/CRLF/源码字面量/切片断言 | 逐支改行为测试: `sputilcheck`/`syncaliascheck`/`syncgatecheck`/`syncwiringcheck` 尽量改为直接加载 `public/sp-util.js` 或模块化后的真实对象; `setcheck` 的几何/结构字面量逐步改为 Chrome 真行为断言; 完成一支移除一支 shape 标记 | 默认档或对应行为套件通过; 增删无关顶层函数后默认档仍通过; 注入行为故障后行为测试失败 |
| A3 | 默认档 6 支用 new Function 抽取源码: `admcrypto`, `mkvfuzz`, `mkvread`, `mkvseek`, `mkvtime`, `themelint`; `dpcheck` 也用源码切片 | 纯解析函数提取到 `src/` 真实模块 (如 MKV/MP4 解析), 测试改为 `require` 真实模块; 保留同一输入输出对拍; 与 Q-06 领域提取协同, 不重复搬家 | 相关套件全绿且不再 new Function 抽取; 故障注入失败证据 |
| A4 | trimplan/admit/p0fix 迁移真实模块后未做故障注入对照 | 注入典型行为故障 (上限/清理/准入误判, 自动清理漏删) 验证对应测试失败; 记录注入点,结果,恢复情况 | 写入 report 第 23 节以后; 不把未做的变异验证写成已做 |

### 4.2 Q-05 保留项 (T-20261218-11, accepted with notes)

| 编号 | 缺口 | 具体要求 | 验证/证据 |
| --- | --- | --- | --- |
| B1 | timeout 已加 forceKill 与 leftover PID, 但未输出任务/子进程计数清零结构; `evProc` 与 `readDriveVolumes` 未登记进统一子进程表 | 关闭诊断输出 `taskRegistry.queueCounts()` 与 pending/child 数量在收口后的值; 将 `evProc` 与 `readDriveVolumes` 改为经 `runChild` 或登记 childHandles, 退出时统一 abort/等待真实退出 | `serverlifecycle`, `shutdowncheck`, `q05taskstate`, 相关 Everything/卷读取测试; 日志/diag 断言 |
| B2 | 3 分钟长字幕仅源码核对, 无计时测试 | 为字幕等待超时提供可注入时钟/缩短阈值 (仅测试配置, 不改变生产默认 3 分钟); 真实或可控集成验证: 有 waiters 时超过 3 分钟不中止, 最后一个等待者离开才 abort | 新增长字幕等待计时测试并登记; `q05taskstate`, `q06routes` 字幕部分, `shutdowncheck` |
| B3 | `prevMove` 仍由 `thumbcache-post.js` 模块级 prevMoveReserved/prevJob 管理, 未进 task-registry, 无稳定错误码 | 评估把 prevMove 单飞/预占/状态查询纳入注册表命令, 或至少明确所有权模块与稳定错误码; 保持并发 200+409,失败释放 reserved,job 不被覆盖,临时文件清理 | `q06routes` thumbcache-post 测试, `playcancel` 相关, 并发 prevMove 实测 |
| B4 | task-registry 为冻结门面加显式命令, 非完整状态机 (owner-generation/beginCommit 未实现) | 若继续收紧: 定义任务状态转换/owner 代际/提交令牌接口, 内部 Map 仍不导出; 若判定超出原计划范围, 在 verdict 与 CONFLICTS 中写明取舍, 不默默略过 | `taskregistry` 现有 98 条基础上增测试; `q05taskstate`, `playcancel`, `transcodecheck` |

### 4.3 Q-06 领域模块与独立服务 (T-20261218-12, 部分完成, C-30 open)

已完成: `mainRouteTable` 33 条, `adminRouteTable` 6 条, `preAuthRouteTable` 4 条, `publicRouteTable` 2 条; `server.js` 的 `/api/` 业务内联分支已全部迁入 `src/routes/*.js`; `route-table.js` 与 `q06routes` 948/0.

| 编号 | 缺口 | 具体要求 | 验证/证据 |
| --- | --- | --- | --- |
| C1 | 播放业务仍在 `server.js`: `ensurePlayable`, `convertPlayable`, `playTarget`, `playReason`, `playPlan`, `playStatus` 等 | 提取到 `src/play-service.js` (或领域目录), 依赖注入任务注册表/inFlight/cancel token/ffmpeg/probe/日志/缓存策略/配额; 路由与 `play-status` 改为调用服务; 保持 Q-05 单飞,取消,提交 token.committing/committed,拒绝卡字段与状态码 | `q06routes`, `transcodecheck` 131, `playcancel`, `q05taskstate`, `shutdowncheck`; 独立服务模块可被直接 require 测试 |
| C2 | 字幕业务仍在 `server.js`: `extractSubtitle`, `extractExtSubtitle`, `assToVtt`, `subToVtt`, `readSubCache`, `extSubCachePaths` 等 | 提取到 `src/subtitle-service.js`, 复用 `src/subtitle-job-waiters.js` 与现有关闭登记; 路由只做参数/权限/响应; 保留单飞,per-waiter 取消,原子写 | 字幕相关 `q06routes` 节, `q05taskstate` 真实并发测试, `shutdowncheck`; 新增服务模块单测 |
| C3 | 搜索索引与缩略图生成等服务未提取 (`startSearchScan`, `loadSearchIdx`, `saveSearchIdx`, `ensureThumb`, `cacheStatCached` 等仍在 `server.js`) | 在 Q-10 索引异步化之后或同步设计, 抽取 `src/search-service.js` 与 `src/thumb-service.js`, 只保留装配与生命周期在 `server.js`; 边界测试直接 require 模块 | 搜索/索引/缩略图相关套件 (`q06routes`, `q08methods`, `docacheck`, `q10rss`, `packagesmoke`); `q09modules` 增加真实模块加载 |
| C4 | C-30 仍 open (领域模块未提取) | 完成 C1-C3 后更新 `ARCHITECTURE.md` 与 `CONFLICTS.md` C-30, 汇总接口边界; 之后可出具 Q-06 独立验收 | 独立验收 verdict |

### 4.4 Q-07 双宿主与显式状态所有权 (T-20261218-10, 部分完成, C-35 open)

已完成: 快捷设置页 F5/快捷键隔离, dirty 域清理与保留草稿, 身份清理/SSE 重登, SyncBus 域失败态/退避/告警条重试, `#srAnnounce` 搬入 SP:SETDOM, `q07behavior` 125/0 与 `q07syncfail` 14/0; 服务端新增 `HOST_SHELL_NODES` 与 `validateHostShell/validateHostShellOnce`, `serveSettings` 缺必需节点回 500 设置页模板损坏, 组装独立文档时显式搬 `#srAnnounce` (`docacheck` 36/0, 2026-12-19 gate g 全量通过).

| 编号 | 缺口 | 具体要求 | 验证/证据 |
| --- | --- | --- | --- |
| D1 | 前端独立域 store 模块/对象未提取; 业务字段散在 SP/state 与动态属性 | 为主要域 (config/folders/search/audit/sync 等) 定义显式 store: 字段/初值/apply/reset/signature; SyncBus 只负责失效调度/去重/生命周期/错误状态; 先做纯数据层抽取后迁调用点 | `q07behavior`, `q07syncfail`, `setcheck`, `admui`, `syncaliascheck`, `syncgatecheck`, `e2e`; 保持 `public/index.html` CRLF 基线并同步受影响测试 |
| D2 | 各分区内部专属错误空态未逐个实现; 首次失败与刷新失败要区分 | 对配置/搜索/文件夹/审计等分区: 首次失败显示错误与重试; 有旧数据的刷新失败保留旧数据并显示过期/重试提示; 不显示零值伪装成功 | 真实 Chrome 行为测试 (新增或扩展现有), 覆盖失败/重试/恢复 |
| D3 | 完整显式宿主外壳未做: 顶层 IIFE 与事件注册未按宿主拆分 (`HOST` 调度/事件拆分) | 引入 `HOST`/显式宿主分流, `bootShared`/`bootSettings`/`bootHome` 清晰归属, 主页与设置页各自事件绑定; 保留共享主题/总线/浮层; 服务端校验已有 | `q07behavior` (刷新/快捷键), `e2e` 九分区, `setcheck`, `mobmenu`, `guardback`, `dlgback`, `docacheck`, `packagesmoke` |

### 4.5 Q-10 大库容量与可观测性 (T-20261218-13, 部分完成, C-32 open)

已完成: listCache 双预算 (32 MiB 总量/256 KiB 单条), `/api/stats` memory/eventLoop/cacheBytes/limits, RSS 软阈值 warn 384 MB/action 512 MB 与 action 清空/跳写 listCache 并中止索引扫描, `test/q10rss.mjs` 真实低阈值实例 7/0, `tools/dev/bench-capacity.mjs` 10 万文件基准 (大目录 p50 137.3ms, 搜索 p50 36.8ms, RSS 66.6->139.28 MB), `q10ui` 13/0, `docs/ops/CAPACITY.md`.

| 编号 | 缺口 | 具体要求 | 验证/证据 |
| --- | --- | --- | --- |
| E1 | 日志写入仍同步 (`log()` 写 stdout, `diag()` 同步写 fd 并轮转), 无异步有界队列/丢弃计数/worker | 设计并实现日志异步有界队列 (先 out/diag, 再评估 admin audit 的严格语义保留), 队列条数/字节上限,批量刷盘,满队列策略,dropped/writeErrors/rotations 计数,退出时 flush; `/api/stats` 暴露指标 | `logpoll`, `logboundcheck`, `exccheck`, `q04privacy`, `q08reliability`, `q08auditui`, `shutdowncheck`, `logstreamcheck` 等; 新队列单测 |
| E2 | 运行期 server.out.log/server.err.log 无硬上限轮转 (仅托盘启动前轮转) | 在 tray-supervisor 或等效位置增加运行期轮转 (5 MB 等预算), 保证不切断当前写入与重启后不重复; 与 diag 20 MB 语义一致 | `trayhealthcheck`, `packagesmoke` 托盘 smoke, 实测运行期日志轮转 |
| E3 | 搜索索引扫描/载入/保存/遍历异步化未做 | 将 `startSearchScan` 的 readdirSync/statSync 分片改为异步 IO (保持 generation 取消与计时/上限语义), `loadSearchIdx`/`saveSearchIdx`/`idxNoteDir` 的同步路径改为异步或 worker; 主线程延迟/内存指标对比 | 搜索/索引相关套件, `q10ui`, `docacheck`, `q10rss`, 大索引基准; 性能对比记录 |
| E4 | 百万文件/慢盘/并发播放/真实 512 MB 注入基准未做 | 扩充 `bench-capacity` 与 `CAPACITY.md`; 条件允许时跑 100 万文件,慢盘/网络盘模拟,并发播放与高内存注入; 否则如实标注未测 | JSON 结果与文档; 不把 10 万文件基准当作百万级通过 |
| E5 | C-32 open, 独立验收未出具 | 完成 E1-E4 可执行部分后更新 C-32 与任务包 report, 出具独立验收 | verdict.md |

## 5. 推荐执行顺序与依赖

原则: 先小改低风险收尾, 再做独立可验证的前端与容量项, 最后做跨 `server.js` 最大的 Q-06 领域服务提取; Q-09 的 CI/Node 22 与 100 万文件基准属外部受限, 与主线并行准备但不阻塞本地可做项.

| 阶段 | 内容 | 主要依据/依赖 | 阶段完成标准 |
| --- | --- | --- | --- |
| P0 | 检查点提交 C0 (当前已验证成果) | 见第 6 节; 先核对 100 个改动/未跟踪文件和敏感信息 | 提交完成, 工作区干净, 记录 commit hash |
| P1 | Q-05 B1-B4 收尾 + Q-09 A3/A4 (纯函数真实模块化与故障注入) | 改动小, 不影响默认档已排除的 shape 套件; A2 可随后续 C 类协同 | 定向+quick+packagesmoke, 阶段末 `gate --full` exit 0; 提交 C1 |
| P2 | Q-07 D1-D3 (前端域 store/错误空态/显式宿主外壳) | 独立于后端大改; 需同步 CRLF 与前端形状测试 | Chrome 相关套件 + `gate --full`; 提交 C2 |
| P3 | Q-10 E1-E2 (异步有界日志队列 + 运行期 out/err 轮转) | 先日志后索引; 需要谨慎处理退出 flush 与审计语义 | 日志/审计/关闭/托盘套件 + `gate --full`; 提交 C3 |
| P4 | Q-10 E3-E4 (索引异步化 + 更大规模/慢盘/并发播放基准) | 依赖日志队列稳定; 索引异步与 Q-06 C3 搜索服务提取协同 | 搜索/性能套件 + 基准记录 + `gate --full`; 提交 C4 |
| P5 | Q-06 C1-C3 (播放/字幕/搜索与缩略图服务提取) | 播放依赖 Q-05 注册表已收尾; 搜索依赖 Q-10 索引稳定 | `transcodecheck`, `q05taskstate`, `q06routes`, `q10rss`, `packagesmoke` + `gate --full`; 提交 C5 |
| P6 | 收口: A1 CI/Node22 (如条件具备), A2 shape 剩余迁移, E4 规模基准补齐, Q-05/Q-06/Q-07/Q-10 独立验收, 更新 current-summary/CONFLICTS | 全部门禁通过 | 各 verdict 与最终 `gate --full`; 提交 C6 / 收口文档 |

说明: 若某阶段中途发现依赖阻塞或超出范围, 在对应任务包 report/status 记录阻塞原因与已完成部分, 不把未完成项写成通过; 阶段内小项完成可单独提交, 不必等整阶段.

## 6. 提交切分方案

### 6.1 C0 检查点提交 (建议先做, 当前尚未执行)

**目标**: 把当前已验证的全部整改成果保存为一个可回滚检查点, 之后剩余项按阶段小步提交, 不等到全部完成再一次性提交.

**提交前检查**:
1. `git status --short` 核对文件列表: 规划时点为 100 个改动/未跟踪条目, 其中 140 个未跟踪文件 (含目录展开), 合计 2.85 MB 左右; 以实际为准.
2. `git diff --check` 无错误; `node test/fwlint.mjs` 零全角; `node test/runall.mjs --tier=quick` 9/9; 最近完整门禁 g 通过.
3. 检查不包含凭据/口令/测试账号: 测试账号口令只允许在 `C:\Users\CyLin\.dsh\AGENTS.md`, 不得进入提交; 搜索改动文件确认无 password/口令夹带.
4. 不包含临时目录,`dist/`,`%TEMP%` 日志或个人文件; 不执行 `git add -A`; 只显式 add 计划文件与仓库改动.

**建议 add 的内容** (按当前 status 分组, 以实际为准):
- 已跟踪修改: `.gitignore`, `README.md`, `package.json`, `public/app.css`, `public/index.html`, `server.js`, `src/server-lifecycle.js`, `src/session-store.js`, `src/task-registry.js`, `tray-supervisor.ps1`, `tray.ps1`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `test/README.md`, `test/*.mjs`, `test/selftest.js`.
- 未跟踪新增: `.gitattributes`, `.github/`, `.node-version`, `docs/ops/`, `docs/work/T-20261218-03/` 至 `T-20261218-13/`, `src/auto-clean.js`, `src/config-update.js`, `src/memory-guard.js`, `src/rate-limit.js`, `src/route-table.js`, `src/routes/`, `src/stats-snapshot.js`, `src/subtitle-job-waiters.js`, `test/lib/runall-score.mjs`, `test/packagesmoke.mjs`, `test/q01trust.mjs` 至 `test/q10ui.mjs` 等新增测试, `tools/dev/bench-capacity.mjs`, `tools/dev/gate.mjs`, `tools/dev/package.mjs`.
- 任务包里的 gate 日志 (`docs/work/T-20261218-08/gate-full-*.log`) 与 `docs/work/T-20261218-13/bench-capacity-100k.json` 是验收证据, 默认一并提交; 若担心体积, 可保留最新 g 日志与 JSON, 但需同步文档引用.

**建议提交信息**: `checkpoint: Q-01..Q-10 整改阶段性成果 (Q-01..04/08 closed, Q-05/09 accepted with notes, Q-06/07/10 partial)`

### 6.2 后续提交规则

1. 一个阶段一个检查点提交 (C1..C5), 阶段内如某子项独立完成且风险低, 可再拆子提交; 每个提交必须能说明其测试证据.
2. 每次提交包含该子项/阶段的代码,测试,任务包 report/status 与 `current-summary.md` 更新; 不把文档更新留到后面单独补.
3. 每次显式 `git add -- <paths>`, 提交前重跑 `git status --short`, 提交后 `git log -1 --stat` 复核; 不使用 `git add -A`.
4. 不执行 `git push`, 除非用户另行明确要求; 不重写已提交历史; 不提交 `dist/`, 临时文件, 凭据.
5. 推荐提交信息:
   - C1: `fix(Q-05,Q-09): 收尾任务注册表保留项与测试真实模块化`
   - C2: `refactor(Q-07): 前端域 store, 错误空态与显式宿主外壳`
   - C3: `feat(Q-10): 日志异步有界队列与运行期轮转`
   - C4: `perf(Q-10): 索引异步化与扩容基准证据`
   - C5: `refactor(Q-06): 播放/字幕/搜索/缩略图领域服务提取`
   - C6: `chore: 收口 Q-05/Q-06/Q-07/Q-10 验收与文档`
6. 若某次改动失败或未通过验证, 不提交该失败状态; 修复或回退到上一检查点后再继续.

## 7. 验收与文档更新要求

1. 每完成一个子项, 更新对应任务包 `report.md` 追加实现与实测 (含命令,结果,失败与修复), `status.md` 更新当前状态与下一步; 新发现/关闭的冲突在 `docs/current/CONFLICTS.md` 更新 C-30/C-32/C-35 等状态.
2. Q-05/Q-06/Q-07/Q-10 的最终关闭必须由独立验证子代理写 verdict 或 lead 书面接受未决附注, 不仅凭 lead 自述; Q-09 已是 accepted with notes, 附注项处理后再更新其 verdict/status.
3. `docs/work/T-20261218-03/current-summary.md` 在每阶段末刷新逐项状态/最新 gate 证据; `batch2-progress.md` 按轮次追加.
4. 全量门禁日志保留最新 g 或后续阶段日志路径; 文档中的临时日志路径若被清理, 以仓库内日志为准.

## 8. 风险与注意事项

- `server.js` 体量大且多个任务共用: Q-06 服务提取必须小步进行, 保留薄 wrapper 兼容既有测试的形状断言, 不同时改路由行为与业务内部逻辑.
- 前端 `public/index.html` 保持 CRLF; 改代码后同步 `syncaliascheck`/`syncgatecheck`/`setcheck` 等基线; 不要顺手改行尾.
- 日志异步化/索引异步化可能引入退出时丢日志,顺序错乱,代际取消竞态,审计严格语义破坏; 必须先设计 flush/ack 与失败处理, 用真实关闭与故障测试覆盖.
- Q-09 的 shape 档 5 支与默认档 6 支+dpcheck 仍是源码形状/切片测试; 它们默认已排除或由真实模块替代的计划见 A2/A3, 不要把 shape 档通过当作默认档行为验收.
- 外部受限项 (GitHub Actions 实跑, Node 22 实测, 百万文件/慢盘/并发播放) 当前不能由本工作区单独宣称通过; 记录为外部阻塞并保留到条件具备.
- 任何阶段都不得执行 `git commit` / `git push` 以外的发布动作; 本计划本身不授权 push; 用户已同意推荐做法, 是否立即执行 C0 提交以用户当前明确指令为准 (截至本文件写入时尚未执行提交).

## 9. 立即下一步

1. 审阅并确认本计划 (保存在 `C:\Users\CyLin\Desktop\12.18\LanShelf-剩余工作执行计划-2026-12-20.md`, 仓库同步副本 `docs/work/T-20261218-03/remaining-plan.md`).
2. 用户确认后执行 C0 检查点提交: 先复核 `git status --short` 与敏感信息, 显式 add, commit, 确认 commit hash 与干净工作区.
3. 从 P1 开始: Q-05 B1-B4 收尾与 Q-09 A3/A4 纯函数真实模块化; 完成后运行阶段门禁并提交 C1.
