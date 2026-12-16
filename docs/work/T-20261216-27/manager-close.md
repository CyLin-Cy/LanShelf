# T-20261216-27 管理者结案

任务编号: T-20261216-27

结案时间: 2026-12-16 18:22 +08:00

结论: **passed** (独立验收 verifier-34 判定 PASS-WITH-NOTES, 无阻断项; 其 D-04 CRLF 笔误,路由 405/404 措辞,ARCH 25 vs 26 行口径已在结案前修正)

## 1 交付内容

按 `D-20261216-04` 第 7 节 T-27 整链删除 2026-10-17 起已无实际作用的 `background` 历史字段与 `POST /api/play/background` 路由:

1. `server.js` 748735 -> 746733 字节 `92B5F8D581A164AB2A29E21E719EC503E2066D5C5E5A2FA8AF906F77528107AE`: 删 `AUDIT_ACT` 的 `'play/background': '换播放背景'`; 删 `/api/play/status` 两处回包 (`oj` 分支 / `job` 分支) 的 `background: !!...background,` 行; 删整个 `if (p === '/api/play/background' && req.method === 'POST') { ... }` 路由块 (本体 4 行注释 + 21 行代码 = 25 行, 含尾空行共 26 行); 取消接口注释里 `(见 sweepPlayJobs 那段注释)` 改为指向宽限期清扫已删除的说明. 全文 `\.background` 0 处, `play/background` 0 处.
2. `src/task-registry.js` 11728 -> 11698 字节 `95B9B6C6E02428D6A2555D242F8559EDF28BAE413208DE883366E9E8B3BFE4A1`: `playJobsSnapshot` 条目去掉 `background`, 字段顺序变为 `rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching` (10 键).
3. `public/index.html` 1310335 -> 1309856 字节 `065A57D61FE4984EE5F2893DA3D2E7BF9AB9F4B275733EEBA8822FBB52C86B93`, CRLF 21616 -> 21612, 裸 LF 0, 无 BOM, 函数数 658 / 8 轮不变: bgchip spec gate 去掉 `[...jobsByRel.values()].some((j) => j.background) ||` 半句, 现为 `gate: () => jobsByRel.size > 0 || Date.now() < jobsExpectUntil,`; 修正 6 处过时注释 (转封装节头 3318 / jobsByRel 3327 / bgNow 3375 / renderBgChip 3394 / goBackground 4895 / 状态处理 5245 "把标志立回来"). 旧 gate 的 background 半句自路由无调用后恒为 false (rec.background 唯一写入点即该路由), 删除后语义等价; verifier 以 16 组组合验证新旧 gate 结果一致.
4. `PROJECT-MAP.md` 重生成 25029 -> 25009 字节 `854D83C04C17BCF2FFF4CA814A70FD0DFB3F7EC87AA1D8B0A9B6710200E28237`: server.js 13412 -> 13383 行, index 21617 -> 21613 行 / 676 函数, 分区名 "转封装后台任务" -> "转封装任务状态条", 路由 44 -> 43 (删 `/api/play/background`). `public/parts.json` 18434 未变.
5. 测试同步: `test/taskregistry.mjs` (夹具去 background, 断言 `!('background' in snap.jobs[0])`, 10 键顺序, 76/0); `test/syncgatecheck.mjs` (gate 正则与头注释, 8371 字节, 31/0); `test/dpcheck.mjs` (结构-18 改为钉住 `play/background` 与 `.background` 在 server.js 零残留 + jobs/done 路由与 playJobsSnapshot/notePlayDone 存在, 109/0); `test/syncaliascheck.mjs` (CRLF 断言 21612, 58/0). `test/selftest.js` / `test/setcheck.mjs` / `test/runall.mjs` 未改.
6. `docs/current/ARCHITECTURE.md` 31136 字节 `FEBE10B6...DE06` 新增 T-27 记录; `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` 20251 字节 `6D5B2576...99DDA` 头部补 T-27 记录.
7. 回滚快照 `backup/rollback-T-20261216-27/` 14 快照 + MANIFEST (config 8 项, 并记录 diag 当时值 175501).

## 2 独立验收结论 (verifier-34, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| 形态/哈希 | 目标文件字节/SHA 全与报告一致; index CRLF 21612 / 裸 LF 0 / 双 CR 0 / 无 BOM; MANIFEST 14/14 自洽; config 8/8; sp-util.js 42455 与 T-25/T-26 快照相同; HEAD `31a868ac` 无暂存 | 吻合 |
| 改动面 | server.js 1 增 30 删 (新增仅注释改指); index 17 删 13 增, 全是 7 组 (6 注释 + gate); 全仓无被破坏的 background 消费者; 残留仅 dpcheck 负向断言,selftest/setcheck/refusecard 的 CSS 或桩数据,文档说明; dpcheck 结构-18 读 server.js 原文, 断言合理且通过; taskregistry 10 键顺序断言与 `src/task-registry.js:131-143` 一致 | 吻合 |
| 语义 | analyze 658 / 8 轮 / 72-325-261; 主脚本编译; buildManifest + `\n` 与 parts.json 逐字节相等; 从快照按 7 组替换重建 1309856 字节与当前逐字节相等; 隔离副本重生成 PROJECT-MAP 与仓库逐字节相等 (43 路由 / 676 函数 / 13383 行); gate 16 组组合旧新 0 不一致 | 吻合 |
| 测试 | sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, taskregistry 76/0, dpcheck 109/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0, gracetailcheck 33/0, logpoll 24/0; node --check 6 文件 0 | 吻合 |
| 隔离临时实例 | verifier 自起两组 8799 实例 (`%TEMP%\v34\inst*`, 均停, 8799 无监听): GET /api/play/jobs 200 无 background 键; POST /api/play/background?rel=x -> 405 `{"error":"只支持 GET"}`, GET 同路径 -> 404 `{"error":"未找到"}`; GET /api/play/status?rel=nonexistent.mp4 -> 404; GET /api/play/done?rel=x -> 200; GET /api/config 200; GET /api/stats 带临时本机令牌 200 (无凭据 401 正常鉴权) | 吻合 |
| 隔离 | 真 PID 10724 / 16420 存活且启动时间未变, 8787 仍 10724; admin-audit.log 18212 `C6E29767...AA41C` 149 行无 play/background; diag 175501 未再增长; out.log 增量仅误跑那一组只读 GET 加既有 30 秒 /api/stats 轮询; config 8/8; test-manual 无 T-27 新增 | 吻合 |

## 3 过程失误披露

本轮探查阶段误执行了无参数的 `node test/runall.mjs` (默认全量, 第一批 setcheck 打向真实 8787, 运行约 35 行日志后被终止). 后果: 真实服务 `logs/server.diag.log` 175266 -> 175501 (+4 行 sync 客户端事件, 17:58:39-17:58:44), `server.out.log` 增加约 1.2 KB 只读 GET 记录 (含 `/sp-util.js` 404) 及之后的既有轮询; `admin-audit.log` 未变 (18212 `C6E29767...AA41C`); `config/` 8/8 未变; 真实 PID 10724 / 16420 未杀未重启; 无 Chrome 或 node 残留. 已在 report 第 4 节与本节如实记录; 后续不再运行无参 runall.

## 4 非阻断观察与处置

- D-04 记录 `syncaliascheck CRLF 21616 -> 21614` 笔误 -> 已改为 21612.
- D-04 "落到 404/405 静态路由表" 措辞笼统 -> 已改为 "POST 落到通用方法检查回 405 `只支持 GET`, GET 同路径回 404 未找到".
- ARCH 写 "删路由块 (25 行)" 与 report "26 行" 口径不同 -> ARCH 已改为 "本体 25 行, 含尾空行共 26 行".
- 报告 `/api/stats` 200 未说明需本机令牌 -> report 已注明带临时 x-local-token 200, 无凭据 401.
- report fwlint 文件数 -> 已更新为 464 (验收后 465).
- 行号引用为快照行号属可接受漂移 (AGENTS.md 已声明); server.js 12309-12310 / 7822 与 index 2861 / 4757 / 6296 的 "后台续命轮询/转后台/remuxBackground" 措辞为历史说明, 无字段消费, 不属本轮; dpcheck `indexOf('.background')` 比 `\.background\b` 宽属可接受 (负向断言, 当前通过).

## 5 位置与后续

- 批次 D 状态: D-1 活代码; D-2 测试夹具保留; D-3/D-5/D-6/D-7 删 (T-25); D-4 `spConfirm` 删 (T-26); D-8 `isProgramFilesDir` 保留; D-9 `background` 全链删 (T-27); D-10/D-11/D-13/D-14 保留; D-12 C-22 修.
- 批次 D 评估清单 (D-04) 全部候选已处置完毕: 可删的均已删, 其余均有保留理由.
- 未做: 默认全量整组复跑 (单套件均已跑过); setcheck 7 条既有夹具失败; C-18 proposed; git commit/push.
