# T-20261216-25 员工报告

任务编号: T-20261216-25

对应要求: 按 `D-20261216-04` 第 7 节实施批次 D 第一批低风险清理 (零行为变化), 并修 C-22 (README 配置迁移说明).

## 1 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `public/index.html` | 1311461 `A59D1C4A...5DD9` | 1310698 `4AC6546D8BA9533535DD8F09B14F2B26D4D7D13B76F1221C2EEE75DC5630DAC6` | 净删 17 行 (21644 -> 21627), 改 5 行: 删 `let bgPollTimer = 0;` (1 行); 删 `scheduleBgPoll` 头注释 + 函数 + 尾空行 (6 行); 删 `pollBgJobs` / `refreshJobsNow` 内 `if (bgPollTimer) ...` 2 行; 删 `spBarDetach` 注释 + 函数 + 尾空行 (6 行, 含 `if (!pre) return;` 与 `try disconnect` 两行); "三个入口" 注释块删 spBarDetach 行并改为 "两个入口" (-1 行); 17942/17943 两行旧注释合并为一行新说明 (-1 行); `if (b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow')` 改为 `if (b.dataset['a'] === 'au-follow')`; 两处 `(见 scheduleBgPoll)` 注释改指 bgchip spec. CRLF 21644 -> 21627 / 裸 LF 0 / 双 CR 0 / 无 BOM |
| `public/parts.json` | 18514 `7C9A6A27...F7FB4` | 18458 `926047CF45B4843966733BAAF83FAD5AACAF0D57594218566D302E311E320674` | `node tools/dev/parts.mjs` 重生成: 659 函数 / 8 轮 / home 72 / set 326 / both 261 (删 scheduleBgPoll (基线归属 home) 与 spBarDetach (基线归属 set), home -1 / set -1 / both 不变) |
| `PROJECT-MAP.md` | 25072 `A31EF90C...C9EB` | 25041 `1E7266B5FEA74980F116D7C0B01E7B459B273AA2BB6451EB77996CA859DA5EFA` | `node tools/dev/gen-map.mjs` 重生成; 4 行变化 (server.js 13415->13412 行; index.html 21645->21628 行 / 679->677 函数; 转封装后台任务 14->13 去 scheduleBgPoll; 自绘滚动条 9->8 去 spBarDetach) |
| `test/sputilcheck.mjs` | 34420 `143FFC32...7A063` | 34427 `06136190223335D943B91D64681C887F19A89DCC3E74EDFBEB968300288979CB` | 661 -> 659 (3 处断言 + 注释链); counts 73/327/261 -> 72/326/261; 292/0 |
| `test/syncgatecheck.mjs` | 8276 `8D08512F...0867` | 8276 `90B245D750956D3013675C24C276F6E35261F37CEF25CE2D92E1DE57B46C3055` | 函数计数 661 -> 659 (同长); 31/0 |
| `test/syncwiringcheck.mjs` | 7100 `1589122F...3EEA` | 7100 `CDA15B9FC60835257EF5A84FE9C328889DBF657E18A9195EAE532D82CD12B8B9` | 函数计数 661 -> 659 (同长); 40/0 |
| `test/syncaliascheck.mjs` | 9137 `ECE9AC31...5E15E` | 9137 `10FA51FFE79AE2B06E4CEF44C084002B51C04BC0B42A99EE3C34201C63975369` | 函数计数 661 -> 659 (注释 + 断言); CRLF 断言 21644 -> 21627; 58/0 |
| `test/runall.mjs` | 48167 `7C19665E...AF93` | 48167 `03E60FAD96C2CB93B54E56D88A7E1C29DAF18DEF1E38E4AE0080098E1C503EFF` | 4 条 note 661 -> 659 (同长) |
| `test/selftest.js` | 149237 `73653D6D...AAA1` | 149234 `D59DCD43CA165A2A4EC33CD87D820A2EC5AA42EFF2B26D413132CCBE44E2F890` | 仅注释 1 处: 1095 `(scheduleBgPoll:...)` -> `(bgchip spec:...)`, -3 字节 |
| `test/sbbarleak.mjs` | 7920 `BACD37F7...8E0B` | 8067 `76ED945C87673E82BADE7FA33915346A8C61599AF06097A3DE0DEE68189B4383` | 仅头注释: spBarDetach 说明改为 "解绑函数在 2026-12-16 前从来没有调用点, 已在 T-20261216-25 删除"; 第二处判据注释同步; 无代码改动 (node --check 0) |
| `README.md` | 25425 `27B35FF4...79CA` | 25597 `2651AAF49E97C23A754766F3D7C01F28EE6DDC2B3E5B91606725EDC444FE394C` | 原 64-66 行三行 "从老布局升级: 首次启动自动迁移" 删除, 改为 1 行 "目录布局变化 (2026-12-11 起): 配置统一在 config/, 当前没有自动迁移, 2026-12-14 起不再读取或搬运程序目录根平铺配置, 旧布局需手工移入 config/ 后重启" |
| `docs/current/ARCHITECTURE.md` | 28152 `C423068B...D73F` | 29123 `32A63ABCB47A652BDA0D339033A23CF75596EB681640ED93C983FBF72DBAC1F9` | 第 7 节新增 T-25 记录 1 行 (置于 T-23 行前) |
| `docs/current/CONFLICTS.md` | 26259 `914A93AA...6C1BBD` | 26414 `0D431138297A795394BB947BD37C1A61B6C026FD13DDE16A4A96AD3E510E4811` | C-22 状态 open -> fixed, 验证列改写为 T-25 修正说明; 其余行未动 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 17248 `50DD77A5...2E42` | 18048 `8B470A2DA7867E01C4A6E4B62064C23AAC4CD3CAD17C1AF6A960BAF9A5157A45` | 头部新增 T-25 实施记录 1 段 (D-3/D-5/D-6/D-7 已做, 未做 T-26/T-27) |
| `server.js` | 748735 `AE80B6A6...CB82` | 未变 | - |
| `public/sp-util.js` | 42455 `F261ADAD...8C59` | 未变 | - |

## 2 核对 ([实测])

1. 删除残留: `public/index.html` 全文 `scheduleBgPoll` / `bgPollTimer` / `spBarDetach` / `spAuditFollow` 各 0 处; `au-follow` 条件保留 (改为 `b.dataset['a'] === 'au-follow'`); `syncJobs` 与 `coverFallback` 仍定义 (未动); `test/` 下全部 .mjs/.js 中这四个名字 0 处残留.
2. 逐块 diff (快照 vs 当前, CRLF 逐行): 净删 17 行. 删除: 3328 `let bgPollTimer = 0;`; 3330 行注释改为 3329 新注释 (1 换 1); 3454-3458 `scheduleBgPoll` 注释 + 函数 (5 行) 与随后空行一并删 (6 行); 3461 与 3466 两处 `if (bgPollTimer) ...` (2 行, 原 3460/3465); `pollBgJobs` / `refreshJobsNow` 的 `return spSyncKick/Restart('bgchip')` 保留未动; 5260 注释改为 5251 新注释 (1 换 1); 16340 "三个入口" 改 16331 "两个入口" (1 换 1) 且删 16343 `spBarDetach(pre)...` 行 (-1); 16462-16466 注释 + 函数 (5 行) 与随后空行一并删 (6 行); 17942/17943 两行注释合并为 17926 一行 (-1); 17947 条件替换为 17930 新条件 (1 换 1). 合计删除行: 1+6+2+1+6+1 = 17. 从 T-25 回滚快照 (改动前基线) 按上述 9 组替换 (其中 bgPollTimer 的无效清理行 2 处) 重建后与当前逐字节相等 (实测 rebuild equals current: true, 1310698 字节). 未发现预期外改动.
3. `analyze()`: 659 函数 / 8 轮 / home 72 / set 326 / both 261; 主脚本 `vm.Script` 编译通过; `parts.json` 659 条与 counts 一致, 不含 `scheduleBgPoll` / `spBarDetach`; `partlint` 3/0; 顶层 let 122 -> 121.
4. `PROJECT-MAP.md` diff 仅 4 行 (行数/函数数与两个分区名单减名), 与生成器输出一致.

## 3 回归结果 ([实测], 工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 292/0 |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规 (659, 72/326/261; 顶层 let 121) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 454 文件零全角 (随 docs/work 文档落盘递增; 验收写 verdict 后 455) |
| `node test/commentlint.mjs` | 1 | 5 处既有 (基线 32), 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node --check server.js` | 0 | 通过 |
| `node --check test/selftest.js` / `test/sbbarleak.mjs` | 0 | 通过 |

## 4 隔离 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 git add/commit/push.
- 真实 PID 10724 / 16420 存活; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变; `config/` 8 文件未写入 (与 T-25 MANIFEST 8/8 一致); `test-manual/` 无 T-25 新增; 临时脚本只在 `%TEMP%\t25\`; `backup/rollback-T-20261216-25/` 16 快照 + MANIFEST.
- 本轮未启动额外服务 (仅既有测试自起的临时实例).

## 5 未做

- T-26 `spConfirm` + setcheck 6658-6661 断言改写 (中风险); T-27 `/api/play/background` 与 `background` 字段全链 (高风险); 默认全量整组复跑; git 提交.
