# T-20261216-28 独立复核结论 (verdict-r2)

任务编号: T-20261216-28

验收者: verifier-35 (只读独立复核)

复核时间: 2026-12-16 18:45 至 18:50 +08:00

结论: **PASS-WITH-NOTES**

说明: 首轮 RETURN 的 3 个阻断项 B1 (映射漏 T-20261216-10 / T-20261216-13), B2 (任务/回滚计数与背景句失实), B3 (把真实服务响应当隔离实例观测) 均已按磁盘事实关闭; 文档哈希与报告一致, 产品/测试/config/真实服务未受影响. 复核发现 4 处文字层面的非阻断事实偏差 (见第 6 节), 不改变任务结案与收口结论. 首轮原件 `verdict.md` 保留未覆盖.

## 1 修订后形态与哈希 [实测]

| 文件 | 当前字节 | 当前 SHA-256 | 对照 lead 声称 | 结果 |
| --- | --- | --- | --- | --- |
| `docs/decisions/D-20261216-05-plan-closure.md` | 11208 | `916D86F44F4F4C2ACD6CB48400CC2826617E8BBD1BC8D204B67893126D8CB57C` | 一致 | 吻合 |
| `docs/current/CONFLICTS.md` | 26818 | `3B0480FAB8ADA02561A9C0C8EC02FC8F5D46B2AA4533D9E7391F1B7C5BCE2A56` | 一致 | 吻合 |
| `docs/work/T-20261216-28/report.md` | 8845 | `D5A836A90FE73FC84421D4AC1BB31B215A81D1E4D32A6FE4DA07BF79EA32245A` | 一致 | 吻合 |
| `docs/decisions/README.md` | 1230 | `38703780CD66657819253C1802C073485E2507042E29C49FDF7C59E887515B5C` | 未变 | 吻合 |
| `docs/current/ARCHITECTURE.md` | 31272 | `3645D4BA8AAC830DBD42D468CCDCA602F12D552FFC6BB8459E5910E5AA83B5A5` | 未变 | 吻合 |
| `docs/work/T-20261216-28/verdict.md` | 19252 | `A8AD2FEA6426B2B5700FB558E148F11A21CDA48A2AAFAFC72159B396F147F6A4` | 首轮原件 | 未被覆盖 |
| `docs/work/T-20261216-28/fix-return.md` | 5025 | 已读全文 | 修订说明 | 存在 |

- 18:36 后仓库内 (除 .git 与 logs) 变化的文件: verdict.md (首轮), CONFLICTS.md, D-05, report.md, fix-return.md, status.md; 未发现产品, 测试, 工具, 其他文档被改动 [实测].
- `docs/decisions/README.md` 与 `docs/current/ARCHITECTURE.md` 相对 T-28 快照的改动仍与首轮一致 (各仅新增 1 行), 本轮未再变 [实测, 与首轮快照 diff 结论及哈希不变].
- `docs/current/CONFLICTS.md` 仍仅 C-18 一行变化 [实测]: 以 T-25 快照旧 C-18 行替换当前 C-18 行重建改前文本, 得 26414 字节 SHA `0D431138297A795394BB947BD37C1A61B6C026FD13DDE16A4A96AD3E510E4811`, 与首轮报告改前哈希吻合; 当前 22 条 C- 行, fixed 20 / verified 2 (C-13, C-18) / open 0; C-18 措辞已改为抽核对 README:19 与 test/README:48, 注明 README:257/282 与 test/README:174 行号已漂移, 决定与 D-05 4.1 一致.
- MANIFEST 快照自洽 [实测]: 2/2 快照字节与 SHA 与 MANIFEST 一致; head `31a868ac8de8fe072814944dac3ad7edd1f47d76`; config 8/8 字节/SHA/mtime 与 MANIFEST 一致 [实测, 用 node 只读脚本核对, 含毫秒 mtime].

## 2 B1 是否关闭 [实测 + 读码]

关闭. D-05 第 1 节新增两行:
- 第 18 行: T-20261216-10, 批次/阶段写作 "第 4 阶段前置设计 (前端 boot 与同步总线脱离 SP 的状态归属)", 验收 PASS (r4), 交付 `docs/decisions/D-20261216-02-frontend-state-ownership.md` (12 节).
- 第 19 行: T-20261216-13, "批次 B 第 1 步评估", PASS (verifier-19), 交付 `docs/decisions/D-20261216-03-sync-bus-extraction.md`.

复核: `docs/work/` 下 30 个合格任务目录的编号在 D-05 全文中均出现, 缺失 0 个; 映射表解析短写后覆盖全部 30 个任务, 阶段/条目归属与各任务包一致; 状态统计仍是 16 个 PASS (含修订后 PASS) + 13 个 PASS-WITH-NOTES. T-10 与 T-13 目录 status 均 passed, verdict.md 均 PASS, 与新增两行相符 (仅验收者编号有误, 见第 6 节第 1 条).

## 3 B2 是否关闭 [实测 + 读码]

基本关闭. D-05 第 11 行与第 50 行现写: 30 个任务目录 = 29 个实施任务 (全部 status passed, 各有 brief/status/report/verdict.md) + T-20261216-28 收口任务 (当前 review). 实测 29 个非 T-28 任务目录的 brief.md/status.md/report.md/verdict.md 均存在, status 均 passed (T-20261216-15..19 写作 `**passed**`); T-28 当前 review 且无 verdict.md (首轮 verdict 已由本复核写 verdict-r2.md, 无 verdict.md 属事实, 但不是缺陷, 首轮评审与最终结论均在任务目录内). 核对 manager-close.md 存在性: T-20261216-01..27 均有; T-20261215-01 用 manager-signoff.md, T-20261215-02 无 manager-close.md; T-20261216-28 尚无 manager-close.md, 与 D-05 第 11 行 "自 T-20261216-01 起各任务有 manager-close.md" 的表述在字面上涵盖 T-28, 属待结案前的措辞小瑕疵 (见第 6 节第 4 条), 不影响 29 个实施任务口径.

D-05 第 51 行: `backup/rollback-T-*` 共 25 个目录 (含 T-20261216-28), 无快照 5 个为 T-20261215-01, T-20261215-02, T-20261216-02, T-20261216-10, T-20261216-13. 实测 `backup/rollback-T-*` 目录为 25 个 (01, 03..09, 11, 12, 14..28), 与之一致; 说明 "rollback-T-20261216-01 及 03..28 中除 10, 13 共 25 个" 的计数成立.

D-05 第 59 行返工形态: 改为 T-17/18/23 RETURN 原件留在 verdict.md, 复验写 verdict-r2.md; T-10/11/14 另有 verdict-r*.md 且最终结论在 verdict.md; 原件均未覆盖. 实测任务目录文件: T-17 有 verdict.md 与 verdict-r2.md, T-18 有 verdict.md 与 verdict-r2.md, T-23 有 verdict.md 与 verdict-r2.md; T-10 有 verdict.md 与 verdict-r1-return/r2-return/r3-return.md, T-11 有 verdict.md 与 verdict-r1-return.md, T-14 有 verdict.md 与 verdict-r1-pass.md; 与修正表述一致.

第 3 节 PASS 列表仍用 T-03, T-04 等短写, 但 D-05 全文已含全名, 不构成覆盖缺陷 (首轮 B1 已关闭). 残余事项: setcheck 651/7 已标注为 T-20261216-20 历史隔离复跑值并注明本任务未复跑, 430/4 与 652/6 见 T-12/T-20 verdict 属环境/夹具差异 (T-20 报告 4.1 与 T-20 verdict 记录相符); dirty 148 已标为 git status --short 默认口径; "全部套件复跑" 已改为实际范围 (本任务 9 项 + 历史轮次记录, 未在一次整组中重跑 67 条).

## 4 B3 是否关闭 [实测]

实质关闭, 但临时日志字节数写错 (非阻断, 见第 6 节第 2 条). report 第 4 节现已如实写明: 临时实例 `%TEMP%\t28\fullrun\*`, PORT 8787, PID 18168; 临时 out.log 末行 `[2026-12-16 18:26:03] FATAL server error: listen EADDRINUSE: address already in use 0.0.0.0:8787`, 进程已退出; 探活 `%TEMP%\t28\probe-run.cjs` 误打真实 `http://127.0.0.1:8787/`, 200/401 是真实 PID 10724 的响应; 真实 `logs/server.out.log` 18:26:07 多两行只读 GET (`GET 200 / 34ms`, `GET 401 /api/stats 0ms`), 未触发写接口或审计动作; admin-audit 18212 `C6E29767...AA41C`, config 8/8, 进程未重启; 结论仍为未在隔离实例执行默认全量, 也未运行无参数 runall. 第 5 节已同步此事实.

复核 [实测]: 临时 out.log 当前 981 字节, UTF-8 字符数 815, 末行为 EADDRINUSE FATAL; 临时 err.log 0 字节; probe-run.cjs 两请求指向 127.0.0.1:8787; 真实 server.out.log 在 18:20 后非 `/api/stats` 轮询行仅 18:26:07 两条 (200 / 与 401 /api/stats), 与 report 一致. 因此 "815 字节" 是字符数口径, 实际字节 981 (见第 6 节第 2 条), report 第 4 节的实质披露已正确.

## 5 隔离事实复核 [实测]

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无暂存, 默认 porcelain 148 项; 无新 commit.
- 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175501; `server.err.log` 0; `tray.log` 131897; 均与 T-27 结案时及首轮一致. `server.out.log` 持续由既有 16420 轮询增长 (185334 字节, 18:40:55), 非 stats 的新行仅 18:26:07 两条只读 GET.
- PID 10724 (启动 2026/12/15 10:08:33, 命令行 `E:\LanShelf\server.js`) 与 PID 16420 (启动 2026/12/15 02:07:06) 存活且启动时间未变; 8787 监听 0.0.0.0 持有者 10724; 8799 无监听; PID 18168 不存在; 仅 2 个 node 进程 (10724, 16420).
- config 8/8 与 MANIFEST 一致; 产品/测试哈希与首轮及 T-27 一致: server.js 746733 `92B5F8D5...107AE`, index.html 1309856 `065A57D6...6B93`, task-registry.js 11698 `95B9B6C6...E4A1`, parts.json 18434 `1F64590C...FA10`, sp-util.js 42455 `F261ADAD...8C59`, 五模块字节 3068/15303/13190/11698/5133, tray-supervisor.ps1 19176, test/runall.mjs 48167; 最新产品/测试 mtime 仍 18:05:03 及更早, 早于本轮修订.

## 6 新发现非阻断观察

1. T-20261216-10 的验收者编号写错: D-05 第 18 行写 `PASS (r4, verifier-14)`. 实测 `docs/work/T-20261216-10/manager-close.md` 记 "第四轮独立验收者 verifier-15 的 verdict.md 结论 PASS"; 该任务 `verdict.md` 第八节声明临时目录为 `%TEMP%\verify-15-17ee27d7\`, 即第四轮验收者是 verifier-15; verifier-14 只出现在文档对旧示例的引用中. 属归属笔误, 不影响 PASS 结论与任务覆盖, 建议顺手改为 verifier-15.
2. 临时 out.log 字节数口径错: report.md 第 41 行与 fix-return.md 第 27 行写 "临时 server.out.log (815 字节)". 实测该文件字节 981, UTF-8 字符数 815, `report` 自身在首轮验收时也是 981 字节; 建议改为 "981 字节 (815 字符)" 或直接写 981 字节. 不影响 B3 的实质披露.
3. D-05 第 18 行写 D-02 "最终 547 行": 实测当前 D-02 58622 字节, 564 行 (split 565 含末尾空串), 12 节; 547 行是 T-20261216-10 第四轮验收时的版本行数, 其后 T-11..T-22 实施记录使头部增长. 建议写 "验收时 547 行" 或当前行数. 属历史快照口径, 非阻断.
4. D-05 第 11 行 "自 T-20261216-01 起各任务有 manager-close.md": 当前 T-20261216-01..27 均有, T-20261216-28 尚在 review 无 manager-close.md (待结案后补). 建议写明 "T-20261216-01..27" 或 "已结案实施任务". 不影响 29 个实施任务口径.
5. D-05 第 39 行小标题仍为 "最终态度量" (应为 "最终度量"), 属旧有笔误, 首轮未列; 不影响数字.
6. 首轮观察的 C-18 行号漂移, 返工形态, setcheck 历史值来源, 复跑范围, dirty 口径, fwlint 文件数动态均已在 D-05 / report / CONFLICTS 修订或说明; 未发现新的遗漏.
7. 回滚快照仍只有 README 与 ARCHITECTURE 2 个文件, 未含修订后的 CONFLICTS/D-05 前像; CONFLICTS 前像可用 T-25 快照重建 (哈希吻合), D-05 为新建文件. 不影响验收.

## 7 本轮检查复跑 [实测]

Node v26.15.0, 工作目录 E:\LanShelf.

- `node test/fwlint.mjs`: 退出码 0, `[ok] fwlint 472 文件, 零全角` (在 verdict-r2.md 落盘前; 落盘后再复跑一次确认).
- `node test/runall.mjs --only=doc`: 退出码 0, SUMMARY 6/6 通过 (4.1s).
- 首轮已复跑的 7 支回归 (p0fix 75/0, p0-gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0, cachepolicy 103/0, serverlifecycle 61/0) 本轮修订未改产品, 测试或工具 (哈希与 mtime 未变), 结论沿用; 本轮未重复执行.
- 本验收者仓库内唯一写入: 本文件 `docs/work/T-20261216-28/verdict-r2.md`. 临时脚本/日志仅在 `%TEMP%\v35\`; 未启动或停止任何服务; 未运行无参数 runall; 未写真实 config/logs/cache; 未触碰 PID 10724/16420; 未 git add/commit/push.

## 8 结论与对 goal complete 的意见

阻断项: 无. 首轮 B1, B2, B3 均已实质关闭. 剩余 4 处文字偏差 (verifier-14 -> verifier-15, 815 字符 vs 981 字节, D-02 547 行为历史快照口径, T-28 manager-close 措辞) 与 2 处旧有笔误均不影响计划收口事实, 列为非阻断观察, 建议在结案时顺手更正.

计划全部阶段与 29 个实施任务在磁盘上已结案 passed, 残余事项 (默认全量整组未执行, setcheck 既有夹具失败, commentlint 5 处存量, git 未提交, 桌面计划副本未改) 按 brief 均不阻断, 收口文档 D-05 现覆盖 30 个任务目录, 计数与磁盘一致, 隔离与日志披露与证据一致. 结论: 接受 (PASS-WITH-NOTES), 同意 lead 在写 manager-close.md 结案后将 goal 标记为 complete. 建议结案时顺手把第 6 节第 1, 2 条两处笔误改准 (verifier-15, 981 字节), 无需再开复核轮次.
