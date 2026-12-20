# LanShelf Q-01..Q-10 整改当前状态总览 (2026-12-20 11:35 +08:00)

说明: 本文件为 T-20261218-03 的收口快照, 按时间顺序的完整流水见同目录 `status.md` 与 `batch2-progress.md`; 各任务包细节见 `docs/work/T-20261218-xx/{report,status,verdict}.md`.

基线: HEAD `70aa7e7a20ab09fcca61169f1a52ef8e2e681737` (C5, refactor(Q-06): 播放/字幕/缩略图/搜索领域服务提取 P5 C1-C3; 2026-12-20 12:06 +08:00 已推送 origin/main; GitHub Actions lanshelf-gate run 50579081502 对该提交 completed/success 2026-12-20 12:08 +08:00). 更早基线: C4 `28ce201a522bfc18356afadb8c9649a07a3d94d3` (P4, run 50568765767 success), docs-only `652877b` (run 50568923833 success), C3 `745c6686a77b5ece07ee9b4bd400b9ecbc237d34` (run 50557836956 success), C2 `fe067b35` + 修复 `1fa3e63`, C1 `7f3cd4c9`, C0 `1afe4a68`. 本行及 P5 提交/CI 记录由随后的 docs-only 提交补记.

## 阶段进展 (2026-12-20 P1-P3)

- P0 检查点: C0 `1afe4a68` (Q-01..Q-10 阶段性成果) 已提交并推送, CI run 50530518065 success; 修复 packagesmoke PowerShell 5.1 Expand-Archive 重载问题 (`cc8be697`) 与 CI 失败注解 (`b336a9e3`).
- P1 (Q-05 B1-B4 + Q-09 A4): C1 `7f3cd4c9` (+ 文档 `f3eaf8d`, `e8e6383`). B1 getTaskCounts/evProc/readDriveVolumes runChild; B2 src/subtitle-grace.js (25/0); B3 prevMove 迁入 src/task-registry.js + 稳定错误码; B4 beginPlayCommit/endPlayCommit/isPlayCommitLocked (完整 owner-generation 状态机明确不做, C-28); A4 5 次故障注入 + 新增 test/autocleanunit.mjs (12/0). 独立复验 `docs/work/T-20261218-11/verdict-p1.md` accepted with notes (附注已处理). CI run 50534687102 success.
- P2 (Q-07 D1-D3 第 1 步): C2 `fe067b35` + 修复 `1fa3e63`. 新增 public/sp-stores.js (8 域 store) 与 public/sp-shell.js (分区状态条 #secNotice-<sec> + [重试]); HOST 显式宿主分流; 新增 test/q07stores.mjs 38/0. 独立复验 `docs/work/T-20261218-10/verdict-p2.md` accepted with notes (D2-1 label 缺陷已修). 残留: jobs/conv 两 spec 仍直接写 SP; store.signature 运行期未接线; 无提交内真实浏览器状态条用例; hadData 不随身份清理重置; D3 事件注册未按宿主拆分; C-35 open. CI run 50543243805 success.
- P4 (Q-10 E3-E4): 已完成, 独立复验 `verdict-p4.md` 第二轮 accepted with notes (首轮 rejected 的 D1/D2/D3 已修复并独立重现确认关闭; 附注 N1 固定 tmp 并发保存未互斥记入残留, N2 文档已收尾, N3 范围残留). 新增 src/search-index.js 与 test/searchidxasync.mjs (84/0, 含 D1/D2/D3 回归与 parse abort/心跳 maxGap 断言); server.js 索引扫描/载入/保存/遍历/idxNoteDir 异步化 (fsp.readdir/fsp.stat 小批并发/60ms 分片/12ms 让出; searchIdxEpoch 保护在途载入与保存, searchIdxLoadEpoch 使单飞按世代隔离; 保存提交为同步 renameSync); 基准 bench-capacity 扩展并重跑实测 100k (scanMs 2288, 事件循环 p95 14.76ms vs 旧 72.81ms, 并发 65 轮 260 请求 0 失败 p95 6.2ms, readyMs 266/353) 与 1M (scanMs 26564, indexed 1000000, 索引 47.2MB, 采样 RSS 325.6/330.87/317.55MB, 搜索 p50 37.7ms, 并发 728 轮 2912 请求 0 失败 p95 3.1ms max 233ms, readyMs 414/310); docs/ops/CAPACITY.md 更新; 最终 gate --full (gate-full-2026-12-20k.log, 09:41:59-10:03:19, exit 0): quick-static 9/9, doc 6/6, package-smoke ok, iso-full ok 1253.2s selected=88 passed=87 failed=0 skipped=1; fwlint 684 零全角; 慢盘/网络盘模拟与真实 512MB 注入与长时多路播放未做. 详见 `docs/work/T-20261218-13/report.md` 第 12 与 12.1 节. C4 提交 `28ce201` 已推送 origin/main, GitHub Actions lanshelf-gate run 50568765767 对该提交 completed/success (2026-12-20 10:10 +08:00).
- P3 (Q-10 E1-E2): C3 `745c668` 已推送 origin/main; GitHub Actions run 50557836956 success. 新增 src/log-queue.js 与 test/logqueue.mjs 101/0 (初版 93/0, 独立复验时 97/0); 日志异步有界队列 (out/diag/err), 运行期 out/err 5MB + diag 20MB 轮转, 退出排空, /api/stats.logs; 详见 `docs/work/T-20261218-13/report.md` 第 11 节.
- P5 (Q-06 C1-C3): 领域服务提取完成, C5 `70aa7e7` 已推送 origin/main (CI run 50579081502 success), 独立验收 docs/work/T-20261218-12/verdict-p5.md accepted with notes (附注已处理, C-30 部分关闭). 新增 src/play-service.js (播放 10 函数 + lastTranscode/fpCache), src/subtitle-service.js (字幕 14 函数 + extSubJobs; subJobs/assTmpPaths 由 server 注入), src/thumb-service.js (cacheStat/invalidateCacheStat/cacheStatCached/ensureThumb + lastGeneratedEngine/cacheStatMemo), src/search-service.js (索引状态对象 + 18 函数; server 经 sSt() 读取, 同名薄包装); server.js 只保留装配/生命周期与薄包装. 新单测 playservice 41/0, subtitleservice 58/0, thumbservice 42/0, searchservice 71/0 (runall 登记, 套件 92); taskregistry/dpcheck/q06routes/setcheck/admcheck 断言改读模块源; transcodecheck 131/0; 定向 20/20; setcheck 658/0; packagesmoke 46/0. 门禁 m (gate-full-2026-12-20m.log, 11:09:20-11:30:42, 21m22s, exit 0) 与复验附注处理后最终门禁 n (gate-full-2026-12-20n.log, 11:44:38-12:06:16, 21m37s, exit 0): quick-static 9/9, doc 6/6, package-smoke ok, iso-full ok (m 1253.7s / n 1269.3s) selected=92 passed=91 failed=0 skipped=1 (唯一 skip p1check), done failed=0. 详见 docs/work/T-20261218-12/report.md P5 节.
## 总体结论

目标尚未全部验收: Q-01..Q-04 与 Q-08 已整改关闭; Q-05 独立验收 accepted with notes; Q-09 独立复验 accepted with notes (21:18, 前次 rejected 已由修补覆盖, 附注跟踪项不阻塞接受); Q-06 路由表迁移主体完成; P5 C1-C3 领域服务提取完成并经独立验收 verdict-p5.md accepted with notes (C-30 部分关闭, 残留辅助实现二次下沉与 Q-06 验收附注跟踪); Q-07 部分完成 (C-35 open); Q-10 E1-E4 已完成并经独立复验 accepted with notes (P3 verdict-p3.md, P4 verdict-p4.md 第二轮), E5 整体验收未出具, C-32 open. 所有剩余项均已如实记录在对应任务包.

## 逐项状态

| 计划项 | 任务包 | 当前状态 | 主要证据 | 剩余阻塞 |
| --- | --- | --- | --- | --- |
| Q-01 统一本机信任边界 | T-20261218-04 | 已关闭 | q01trust 34/0; verdict | 无 (计划范围内) |
| Q-02 收口可执行路径与可加载模块配置 | T-20261218-05 | 已关闭 | q02pathguard 29/0; verdict | 无 (计划范围内) |
| Q-03 统一配置原子更新接口 | T-20261218-07 | 已关闭 | q03atomiccfg 19/0; verdict | 无 (计划范围内) |
| Q-04 清洗直链令牌并隔离活动文件内容 | T-20261218-06 | 已关闭 | q04privacy 51/0; verdict | 无 (计划范围内) |
| Q-05 收口所有后台任务状态机 | T-20261218-11 | accepted with notes + P1 B1-B4 收尾完成, 独立复验 accepted with notes (verdict-p1.md) | verdict.md, verdict-p1.md; taskregistry 119/0, serverlifecycle 70/0, q06routes 948/0, shutdowncheck 46/0, q05taskstate 16/0, subtitlegrace 25/0, autocleanunit 12/0 | 完整 owner-generation 状态机明确不做 (C-28); 无阻塞项 |
| Q-06 拆分声明式路由与服务边界 | T-20261218-12 | 部分完成: 路由迁移主体完成 + P5 C1-C3 领域服务提取完成 (C5 70aa7e7, CI run 50579081502 success) | mainRouteTable 33 + adminRouteTable 6 + preAuthRouteTable 4 + publicRouteTable 2; q06routes 948/0; src/play-service.js, src/subtitle-service.js, src/thumb-service.js, src/search-service.js (createXxx 依赖注入, 不 require server.js/不读 env); 新单测 playservice 41/0, subtitleservice 58/0, thumbservice 42/0, searchservice 71/0; 门禁 m exit 0 (iso-full 1253.7s) 与附注处理后最终门禁 n (gate-full-2026-12-20n.log, iso-full 1269.3s, exit 0) 均 selected=92 passed=91 failed=0 skipped=1; 独立复验 verdict-p5.md accepted with notes (附注文档旧句已清理, 多余注入已移除, playservice 41/0 复跑); C-30 部分关闭 | C-30: probeExtSubs/checkExtSub/清扫器定时器, rootCmpKey/armSearchRebuildTimer/searchEntryFromIndex, Everything 客户端, 缩略图底层生成器与缓存路径函数等辅助实现仍在 server.js (以注入/上下文方式调用); Q-06 独立验收 verdict-p5.md; C-30 状态见 CONFLICTS |
| Q-07 拆分双宿主并建立显式状态所有权 | T-20261218-10 | 部分完成: P2 D1-D3 第 1 步已提交 (C2 fe067b35 + 修复 1fa3e63), 独立复验 accepted with notes (verdict-p2.md) | sp-stores.js 8 域 store + sp-shell.js 分区状态条 + HOST 显式分流; q07behavior 125/0, q07syncfail 14/0, q07stores 38/0, setcheck 658/0; gate --full 2026-12-20d exit 0 (selected=86 passed=85 failed=0 skipped=1, 唯一 skip 为 p1check 无 LS_PASS) | jobs/conv 两 spec 直接写 SP; store.signature 运行期未接线; 无提交内真实浏览器状态条用例; hadData 不随身份清理重置; D3 事件注册未按宿主拆分; C-35 open |
| Q-08 统一异常, 审计, 方法与能力声明 | T-20261218-09 | 已关闭 (有条件接受已书面确认) | q08reliability 29/0, q08methods 81/0, q08auditui 29/0, admsec 233/0; verdict + lead-acceptance | 无 (计划范围内) |
| Q-09 让发布与测试门禁真实可信 | T-20261218-08 | 独立复验 accepted with notes (2026-12-19 21:18) | 新 gate --full 83 支: selected=83 passed=82 failed=0 skipped=1 (p1check 按设计 skip), gate done failed=0 (gate-full-2026-12-19g.log); packagesmoke 46/0; runallscore 71/0; q09modules 38/0; shape 档 6 支, 默认档 64 支 | shape 档 5 支仍源码形状字面量; 默认档 6 支与 dpcheck 仍 new Function 抽取源码; Node 22 quick/doc/packagesmoke 已实测 (gate --full 未在 Node 22 下跑); 未做迁移故障注入对照 (附注不阻塞接受) |
| Q-10 建立大库容量边界与可观测性 | T-20261218-13 | 部分完成: P3 E1-E2 (C3 745c668) 与 P4 E3-E4 (C4 28ce201, run 50568765767 success) 完成, 独立复验 verdict-p3.md / verdict-p4.md 均 accepted with notes | listCache 双预算; /api/stats 指标; RSS 软阈值 warn 384/action 512 与 action 跳写 listCache/中止索引扫描; q10rss 7/0; 10 万文件旧基准 bench-capacity-100k.json; src/log-queue.js 异步有界日志队列 (out/diag/err, drop/writeErrors/rotations 计数, 退出 flush) + 运行期 out/err 5MB 与 diag 20MB 轮转 + /api/stats.logs, test/logqueue 101/0; src/search-index.js (parseIndexText/loadIndexFile/saveIndexFile 流式 tmp+同步 renameSync/searchIndexMap 分片) 与 server 索引异步化 (searchIdxEpoch, searchIdxLoadEpoch 单飞按世代隔离, 启动旧索引异步块 epoch 复核), test/searchidxasync 84/0 (D1/D2/D3 回归); 基准重跑 100k (scanMs 2288, 事件循环 p95 14.76ms, 并发 260 请求 0 失败 p95 6.2ms, readyMs 266/353) 与 1M (scanMs 26564, indexed 1000000, 索引 47.2MB, 采样 RSS 325.6/330.87/317.55MB, 搜索 p50 37.7ms, 并发 728 轮 2912 请求 0 失败 p95 3.1ms max 233ms, readyMs 414/310), --rsswarn=2048/--rssaction=4096 如实记录; docs/ops/CAPACITY.md 更新; 最终 gate --full gate-full-2026-12-20k.log exit 0 (selected=88 passed=87 failed=0 skipped=1, iso-full 1253.2s); 定向 10/10 + 9/9, quick 9/9, fwlint 684 零全角; verdict-p4.md 第二轮 accepted with notes | 慢盘/网络盘模拟, 真实 512MB 注入, 长时多路解码/转码未做 (仅 2 路 0.3s remux); listSingle 大目录同步 readdir 热点 (~734ms/7813 文件); 搜索仍 O(n) 全表 (~38ms/1M); load 峰值内存未采样; saveIndexFile 固定 tmp 同目标并发保存未互斥 (verdict-p4 附注 N1); E5 独立整体验收未出具; C-32 open |

## 最新验证基线

- `node tools/dev/gate.mjs --full` (2026-12-20 09:41:59 启动, 10:03:19 结束, 整轮约 21m20s, exit 0): quick-static 9/9 (5.0s), doc 6/6 (4.4s), package-smoke 46/0 (17.7s), iso-full ok 1253.2s `COUNTS selected=88 passed=87 failed=0 skipped=1`, 唯一 skipped 为 p1check (无 LS_PASS 按设计), `[gate] done failed=0`; 日志 `docs/work/T-20261218-08/gate-full-2026-12-20k.log`. P4 期间前两轮: i 红 capcheck 8913 启动超时瞬态 (单跑 123/0, 复验人独立单跑亦 123/0); j 全绿但为 D1-D3 修复前版本.
- 默认档 (未指定 tier 的隔离全量) 64 支, 不含 groupOnly/device/shape; shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck), p0fix 为 groupOnly 且已无切片; quick 9 支; device 档 p1check; live 档 base 套件.
- `node test/fwlint.mjs`: 684 文件零全角.
- Q-05 保留项修补已并入上述门禁: 字幕 close 监听前移到首个 await 前; timeout forceKill + leftover PID 诊断; convertPlayable 提交窗口 token.committing/committed 保护; task-registry 冻结门面与显式命令.

## 验收尝试记录 (2026-12-19 21:10)

- 前两次独立复验因模型配额 QUOTA 429/402 未完成; 后经子代理 q09-reverify4 (workbuddy-global/deepseek-v4.1-flash-sg) 复验通过: verdict.md 结论 accepted with notes (2026-12-19 21:18, 前次 19:10 rejected 已注明覆盖).

## 剩余工作计划

- 已按用户 2026-12-20 同意新增执行计划与提交切分方案: 仓库内 docs/work/T-20261218-03/remaining-plan.md, 桌面副本 C:\Users\CyLin\Desktop\12.18\LanShelf-剩余工作执行计划-2026-12-20.md (两份内容一致). 计划含: 剩余清单 (Q-09 附注 A1-A4, Q-05 B1-B4, Q-06 C1-C4, Q-07 D1-D3, Q-10 E1-E5), 推荐阶段顺序 P0-P6, 提交切分 C0 检查点 + C1..C6 每阶段提交, 验收/文档/风险/立即下一步.

## 真实阻塞与外部限制

- GitHub Actions 已实际运行: C0/C1/C2/C3 各提交 run 均 success (最新 C3 run 50557836956); C4 `28ce201` run 50568765767 success. Node 22 仅 quick/doc/packagesmoke 已实测, gate --full 未在 Node 22 下跑 (本地 v26.15.0, `.node-version` 已固定 26.15.0).
- Q-10 E1-E4 已完成 (P3 日志队列/轮转; P4 索引异步化与 100k/1M 重跑基准); 未做慢盘/网络盘模拟, 真实 512MB 注入, 长时多路播放; E5 整体验收未出具; C-32 open.
- Q-07 前端域 store 与显式外壳属于大改, 尚未实施.
- Q-06 领域服务提取 (C1-C3) 已于 P5 完成并经 verdict-p5.md accepted with notes; 未提取的辅助实现 (probeExtSubs/checkExtSub/字幕清扫定时器/rootCmpKey/armSearchRebuildTimer/searchEntryFromIndex/Everything 客户端/缩略图底层生成器等) 仍留 server.js, 见 C-30.
- Q-09 附注跟踪项: shape 档 5 支仍含源码字面量钉子; 默认档 6 支与 dpcheck 仍用 new Function 抽取源码; Node 22 quick/doc/packagesmoke 已实测 (gate --full 未在 Node 22 下跑); 未做迁移故障注入对照.

## 复现命令

- `npm test` (quick 安全档) / `npm run check:iso` (默认隔离全量) / `npm run check:full` (隔离 full 全部 83 支) / `node tools/dev/gate.mjs --full`
- `node test/q06routes.mjs` (948/0), `node test/taskregistry.mjs` (98/0), `node test/serverlifecycle.mjs` (70/0), `node test/packagesmoke.mjs` (46/0), `node test/q10rss.mjs` (7/0)

## 收口记录 (2026-12-19 21:46 +08:00)


## 收口记录 (2026-12-19 21:46 +08:00, round 116)

- 本 session 在 120 轮预算内的自主推进到此收口. 已关闭: Q-01..Q-04, Q-08; Q-05 accepted with notes (verdict.md); Q-09 accepted with notes (2026-12-19 21:18 q09-reverify4, 前次 19:10 rejected 已注明覆盖); Q-06 全部 /api/ 业务内联分支已迁入 src/routes/*.js (mainRouteTable 33 + adminRouteTable 6 + preAuthRouteTable 4 + publicRouteTable 2), 领域模块/独立服务当时未提取 (后续 P5 C1-C3 已提取并经 verdict-p5.md accepted with notes, C-30 部分关闭); Q-07 先行修复 + SyncBus 失败态 + 服务端显式宿主外壳校验 (#srAnnounce 显式搬运) 已完成, 前端域 store/分区错误空态/完整 HOST 调度未完成 (C-35 open); Q-10 RSS 软阈值/action 跳写 listCache 与中止索引扫描/10 万文件基准/q10rss 7/0 已完成, 索引异步化/日志异步队列与轮转/百万慢盘基准未完成 (C-32 open).
- 最新完整门禁: gate-full-2026-12-19g.log (2026-12-19 21:22 启动, 约 20m40s, exit 0): quick-static 9/9, doc 6/6, package-smoke 46/0 (白名单 71 文件), iso-full ok 1240.1s selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0.
- 真实阻塞/外部限制: GitHub Actions 未在 GitHub 实际运行; Node 22 未实测 (.node-version 已固定 26.15.0); Q-09 shape 档 5 支仍源码形状断言, 默认档 6 支与 dpcheck 仍用 new Function 抽取源码, 未做迁移故障注入对照; Q-05/Q-06/Q-07/Q-10 剩余结构性项如上.
- 未执行任何 git commit / git push; 全部改动保留在工作区.

## 最终轮记录 (2026-12-19, round 120/120)

- 本轮为 goal 预算最后一轮, 未再改产品/测试; 复核结果: fwlint 666 文件零全角; HEAD a15d1c7 (未 commit/push, 100 个改动/未跟踪文件保留工作区); gate-full-2026-12-19g.log exit 0: COUNTS selected=83 passed=82 failed=0 skipped=1 (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0; Q-05 verdict accepted with notes; Q-09 复验 verdict accepted with notes (前次 rejected 已注明覆盖).
- 目标未全部验收, goal 保持 active (不标 complete/blocked): Q-06 领域模块/独立服务当时未提取 (后续 P5 C1-C3 已提取并经 verdict-p5.md accepted with notes, C-30 部分关闭); Q-07 前端域 store/分区错误空态/完整显式外壳未做 (C-35 open); Q-10 索引异步化/日志异步队列与轮转/百万慢盘基准未做 (C-32 open); Q-05 保留项 (任务计数清零输出/3 分钟长字幕计量/prevMove 注册表与错误码/完整状态机); Q-09 附注跟踪项 (shape 档 5 支源码字面量, 默认档 6 支与 dpcheck 仍 new Function 抽取源码, GitHub Actions 未实跑, Node 22 未实测, 未做迁移故障注入对照).
- 详细逐项状态/证据/复现命令见同目录 current-summary.md 与各任务包 report/status/verdict.
