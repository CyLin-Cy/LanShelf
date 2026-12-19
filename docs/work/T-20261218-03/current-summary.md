# LanShelf Q-01..Q-10 整改当前状态总览 (2026-12-19 20:35 +08:00)

说明: 本文件为 T-20261218-03 的收口快照, 按时间顺序的完整流水见同目录 `status.md` 与 `batch2-progress.md`; 各任务包细节见 `docs/work/T-20261218-xx/{report,status,verdict}.md`.

基线: HEAD `7f3cd4c9dfedf3c61b57a794172149da77d47409` (C1, 2026-12-20 04:14) (2026-12-20 03:36), C0 检查点 `1afe4a684eb9a7b2e2d8546eb115e63acc5c789d` 及 CI 修复已推送 `origin/main` (https://github.com/CyLin-Cy/LanShelf). 工作区干净. Q-09 A1 的 GitHub Actions 实跑 (run 50530518065 success) 与 Node 22 quick/doc/packagesmoke 实测已完成.

## 总体结论

目标尚未全部验收: Q-01..Q-04 与 Q-08 已整改关闭; Q-05 独立验收 accepted with notes; Q-09 独立复验 accepted with notes (21:18, 前次 rejected 已由修补覆盖, 附注跟踪项不阻塞接受); Q-06 路由表迁移主体完成但领域模块/独立服务未提取; Q-07,Q-10 部分完成. 所有剩余项均已如实记录在对应任务包.

## 逐项状态

| 计划项 | 任务包 | 当前状态 | 主要证据 | 剩余阻塞 |
| --- | --- | --- | --- | --- |
| Q-01 统一本机信任边界 | T-20261218-04 | 已关闭 | q01trust 34/0; verdict | 无 (计划范围内) |
| Q-02 收口可执行路径与可加载模块配置 | T-20261218-05 | 已关闭 | q02pathguard 29/0; verdict | 无 (计划范围内) |
| Q-03 统一配置原子更新接口 | T-20261218-07 | 已关闭 | q03atomiccfg 19/0; verdict | 无 (计划范围内) |
| Q-04 清洗直链令牌并隔离活动文件内容 | T-20261218-06 | 已关闭 | q04privacy 51/0; verdict | 无 (计划范围内) |
| Q-05 收口所有后台任务状态机 | T-20261218-11 | accepted with notes + P1 收尾 (待独立复验) | verdict.md; taskregistry 95->98/0, serverlifecycle 70/0, q06routes 948/0, shutdowncheck 46/0, q05taskstate 16/0, transcodecheck 131/0 | 任务计数清零输出; 3 分钟长字幕计量; prevMove 未入注册表/稳定错误码; task-registry 为冻结门面非完整状态机 |
| Q-06 拆分声明式路由与服务边界 | T-20261218-12 | 部分完成 (路由迁移主体完成) | mainRouteTable 33 条 + adminRouteTable 6 条 + preAuthRouteTable 4 条 + publicRouteTable 2 条; 全部 /api/ 业务内联分支迁入 src/routes/*.js; q06routes 948/0; ARCHITECTURE.md 与 C-30 | 领域模块与独立服务提取 (ensurePlayable/convertPlayable/字幕/搜索/缓存服务化); C-30 open |
| Q-07 拆分双宿主并建立显式状态所有权 | T-20261218-10 | 部分完成 | 先行修复 + SyncBus 域失败态/退避/告警条重试; q07behavior 125/0, q07syncfail 14/0; 服务端显式宿主外壳: HOST_SHELL_NODES + validateHostShell/validateHostShellOnce, serveSettings 缺必需节点 500 并显式搬 #srAnnounce; docacheck 36/0 | 前端独立域 store 模块; 分区内错误空态; 完整显式宿主外壳 (HOST 调度/事件拆分); 独立验收; C-35 open |
| Q-08 统一异常, 审计, 方法与能力声明 | T-20261218-09 | 已关闭 (有条件接受已书面确认) | q08reliability 29/0, q08methods 81/0, q08auditui 29/0, admsec 233/0; verdict + lead-acceptance | 无 (计划范围内) |
| Q-09 让发布与测试门禁真实可信 | T-20261218-08 | 独立复验 accepted with notes (2026-12-19 21:18) | 新 gate --full 83 支: selected=83 passed=82 failed=0 skipped=1 (p1check 按设计 skip), gate done failed=0 (gate-full-2026-12-19g.log); packagesmoke 46/0; runallscore 71/0; q09modules 38/0; shape 档 6 支, 默认档 64 支 | shape 档 5 支仍源码形状字面量; 默认档 6 支与 dpcheck 仍 new Function 抽取源码; Node 22 quick/doc/packagesmoke 已实测 (gate --full 未在 Node 22 下跑); 未做迁移故障注入对照 (附注不阻塞接受) |
| Q-10 建立大库容量边界与可观测性 | T-20261218-13 | 部分完成 | listCache 双预算; /api/stats 指标; RSS 软阈值 warn 384/action 512 与 action 跳写 listCache/中止索引扫描; q10rss 7/0 (真实低阈值实例); 10 万文件基准 bench-capacity-100k.json (大目录 p50 137.3ms, 搜索 p50 36.8ms, RSS 66.6->139.28MB); q10ui 13/0 | 索引扫描/载入/保存/遍历异步化; 日志异步有界队列/worker; 运行期 out/err 轮转; 真实 512MB 注入; 百万文件/慢盘/并发播放基准; 独立验收; C-32 open |

## 最新验证基线

- `node tools/dev/gate.mjs --full` (2026-12-19 21:22 启动, 约 20m40s, exit 0): quick-static 9/9 (4.8s), doc 6/6 (4.3s), package-smoke 46/0 (17.9s), iso-full ok 1239.7s `COUNTS selected=83 passed=82 failed=0 skipped=1`, 唯一 skipped 为 p1check (无 LS_PASS 按设计), `[gate] done failed=0`; 日志 `docs/work/T-20261218-08/gate-full-2026-12-19g.log` 与 `check-2026-12-19T13-22-42.log`.
- 默认档 (未指定 tier 的隔离全量) 64 支, 不含 groupOnly/device/shape; shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck), p0fix 为 groupOnly 且已无切片; quick 9 支; device 档 p1check; live 档 base 套件.
- `node test/fwlint.mjs`: 664 文件零全角.
- Q-05 保留项修补已并入上述门禁: 字幕 close 监听前移到首个 await 前; timeout forceKill + leftover PID 诊断; convertPlayable 提交窗口 token.committing/committed 保护; task-registry 冻结门面与显式命令.

## 验收尝试记录 (2026-12-19 21:10)

- 前两次独立复验因模型配额 QUOTA 429/402 未完成; 后经子代理 q09-reverify4 (workbuddy-global/deepseek-v4.1-flash-sg) 复验通过: verdict.md 结论 accepted with notes (2026-12-19 21:18, 前次 19:10 rejected 已注明覆盖).

## 剩余工作计划

- 已按用户 2026-12-20 同意新增执行计划与提交切分方案: 仓库内 docs/work/T-20261218-03/remaining-plan.md, 桌面副本 C:\Users\CyLin\Desktop\12.18\LanShelf-剩余工作执行计划-2026-12-20.md (两份内容一致). 计划含: 剩余清单 (Q-09 附注 A1-A4, Q-05 B1-B4, Q-06 C1-C4, Q-07 D1-D3, Q-10 E1-E5), 推荐阶段顺序 P0-P6, 提交切分 C0 检查点 + C1..C6 每阶段提交, 验收/文档/风险/立即下一步.

## 真实阻塞与外部限制

- GitHub Actions 未在 GitHub 实际运行 (仅本地 `.github/workflows/gate.yml` 配置, 已注明仅 quick/doc/package-smoke 不等同 gate --full), 不得宣称 CI 已通过; Node 22 未实测 (本地 v26.15.0, `.node-version` 已固定 26.15.0).
- Q-10 索引异步化/日志异步队列与轮转/百万级与慢盘基准属于大改, 尚未实施.
- Q-07 前端域 store 与显式外壳属于大改, 尚未实施.
- Q-06 领域服务提取属于大改, 尚未实施.
- Q-09 附注跟踪项: shape 档 5 支仍含源码字面量钉子; 默认档 6 支与 dpcheck 仍用 new Function 抽取源码; Node 22 quick/doc/packagesmoke 已实测 (gate --full 未在 Node 22 下跑); 未做迁移故障注入对照.

## 复现命令

- `npm test` (quick 安全档) / `npm run check:iso` (默认隔离全量) / `npm run check:full` (隔离 full 全部 83 支) / `node tools/dev/gate.mjs --full`
- `node test/q06routes.mjs` (948/0), `node test/taskregistry.mjs` (98/0), `node test/serverlifecycle.mjs` (70/0), `node test/packagesmoke.mjs` (46/0), `node test/q10rss.mjs` (7/0)

## 收口记录 (2026-12-19 21:46 +08:00)


## 收口记录 (2026-12-19 21:46 +08:00, round 116)

- 本 session 在 120 轮预算内的自主推进到此收口. 已关闭: Q-01..Q-04, Q-08; Q-05 accepted with notes (verdict.md); Q-09 accepted with notes (2026-12-19 21:18 q09-reverify4, 前次 19:10 rejected 已注明覆盖); Q-06 全部 /api/ 业务内联分支已迁入 src/routes/*.js (mainRouteTable 33 + adminRouteTable 6 + preAuthRouteTable 4 + publicRouteTable 2), 领域模块/独立服务未提取 (C-30 open); Q-07 先行修复 + SyncBus 失败态 + 服务端显式宿主外壳校验 (#srAnnounce 显式搬运) 已完成, 前端域 store/分区错误空态/完整 HOST 调度未完成 (C-35 open); Q-10 RSS 软阈值/action 跳写 listCache 与中止索引扫描/10 万文件基准/q10rss 7/0 已完成, 索引异步化/日志异步队列与轮转/百万慢盘基准未完成 (C-32 open).
- 最新完整门禁: gate-full-2026-12-19g.log (2026-12-19 21:22 启动, 约 20m40s, exit 0): quick-static 9/9, doc 6/6, package-smoke 46/0 (白名单 71 文件), iso-full ok 1240.1s selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0.
- 真实阻塞/外部限制: GitHub Actions 未在 GitHub 实际运行; Node 22 未实测 (.node-version 已固定 26.15.0); Q-09 shape 档 5 支仍源码形状断言, 默认档 6 支与 dpcheck 仍用 new Function 抽取源码, 未做迁移故障注入对照; Q-05/Q-06/Q-07/Q-10 剩余结构性项如上.
- 未执行任何 git commit / git push; 全部改动保留在工作区.

## 最终轮记录 (2026-12-19, round 120/120)

- 本轮为 goal 预算最后一轮, 未再改产品/测试; 复核结果: fwlint 666 文件零全角; HEAD a15d1c7 (未 commit/push, 100 个改动/未跟踪文件保留工作区); gate-full-2026-12-19g.log exit 0: COUNTS selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0; Q-05 verdict accepted with notes; Q-09 复验 verdict accepted with notes (前次 rejected 已注明覆盖).
- 目标未全部验收, goal 保持 active (不标 complete/blocked): Q-06 领域模块/独立服务未提取 (C-30 open); Q-07 前端域 store/分区错误空态/完整显式外壳未做 (C-35 open); Q-10 索引异步化/日志异步队列与轮转/百万慢盘基准未做 (C-32 open); Q-05 保留项 (任务计数清零输出/3 分钟长字幕计量/prevMove 注册表与错误码/完整状态机); Q-09 附注跟踪项 (shape 档 5 支源码字面量, 默认档 6 支与 dpcheck 仍 new Function 抽取源码, GitHub Actions 未实跑, Node 22 未实测, 未做迁移故障注入对照).
- 详细逐项状态/证据/复现命令见同目录 current-summary.md 与各任务包 report/status/verdict.
