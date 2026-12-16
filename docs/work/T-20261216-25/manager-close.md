# T-20261216-25 管理者结案

任务编号: T-20261216-25

结案时间: 2026-12-16 17:40 +08:00

结论: **passed** (独立验收 verifier-32 判定 PASS-WITH-NOTES, 无阻断项; 报告两处措辞已在结案前修正)

## 1 交付内容

按 `D-20261216-04` 第 7 节实施批次 D 第一批低风险清理 (零行为变化), 并修 C-22:

1. `public/index.html` (1311461 -> 1310698 字节, SHA `4AC6546D8BA9533535DD8F09B14F2B26D4D7D13B76F1221C2EEE75DC5630DAC6`, CRLF 21644 -> 21627, 裸 LF 0, 无 BOM):
   - 删 `scheduleBgPoll` (零调用薄包装, 注释 + 函数 + 尾空行) 与其专用死状态 `let bgPollTimer = 0;` (全项目无 set 非 0 写入); `pollBgJobs` / `refreshJobsNow` 内两处 `if (bgPollTimer) ...` 无效清理行删除, 二者的 `spSyncKick('bgchip')` / `spSyncRestart('bgchip')` 核心调用保留.
   - 删 `spBarDetach` (零调用, 注释 + 函数 + 尾空行); "三个入口" 注释改为 "两个入口".
   - `spAuditFollow` 旧 id 兼容半支删除: 条件收敛为 `if (b.dataset['a'] === 'au-follow')` (全项目 `id="spAuditFollow"` 0 处), 两行旧注释合并为一行.
   - 两处 `(见 scheduleBgPoll)` 注释改指 bgchip spec 的 `jobsExpectUntil`.
2. `public/parts.json` 重生成: 659 函数 / 8 轮 / home 72 / set 326 / both 261 (18458 字节 `926047CF...20674`); 顶层 let 122 -> 121.
3. `PROJECT-MAP.md` 重生成 (25041 字节 `1E7266B5...A5EFA`, 4 行变化).
4. 测试同步: `sputilcheck` (659, 72/326/261, 292/0), `syncgatecheck` 31/0, `syncwiringcheck` 40/0, `syncaliascheck` (659, CRLF 21627, 58/0), `runall` 4 条 note 661 -> 659; `test/selftest.js` 1095 与 `test/sbbarleak.mjs` 头注释更新 (仅文本, 零行为).
5. C-22 修复: `README.md` 原 64-66 行三行 "首次启动自动迁移程序目录根 10 个配置" 删除, 改为一行现行说明 "目录布局变化 (2026-12-11 起) ... 当前没有自动迁移, 2026-12-14 起不再读取或搬运程序目录根平铺配置, 旧布局需手工移入 config/ 后重启"; `CONFLICTS.md` C-22 open -> fixed; `ARCHITECTURE.md` 第 7 节新增 T-25 行; `D-20261216-04` 头部补 T-25 实施记录.
6. 回滚快照 `backup/rollback-T-20261216-25/` (16 快照 + MANIFEST, config 8 项).
7. 未动: `server.js`, `public/sp-util.js`, `spConfirm`, `coverFallback`, `syncJobs`, `isProgramFilesDir`, `/api/play/background` 与 `background` 全链, `fb-sp-logbig`/`fb-sp-auditbig` 旧键清理, `permVer`/`STRICT_NEW_KEYS`.

## 2 独立验收结论 (verifier-32, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| 形态/哈希 | 16 个文件字节/SHA 全与报告一致; index CRLF 21627 / 裸 LF 0 / 双 CR 0 / 无 BOM / 21627 行; MANIFEST 16 快照自洽; config 8/8; server.js 与 sp-util.js 与快照逐字节相同; HEAD `31a868ac` | 吻合 |
| 改动面 | git diff -U0 + 行级 LCS: 11 hunk, 22 删 / 5 增, 净 -17; 从快照按 9 组逻辑替换独立重建得 1310698 字节与当前逐字节相等; 656/659 保留函数 token 完全一致, 仅 pollBgJobs / refreshJobsNow / spOnAdmin 预期差异 | 吻合 |
| 语义 | 四个被删名字在 index.html 与 test 全递归 0 处 (含注释); `au-follow` 条件仍活; `analyze()` 659/8 轮/home 72/set 326/both 261; 主脚本编译; `buildManifest` 序列化与 parts.json 逐字节一致; 顶层 let 122 -> 121; PROJECT-MAP 复算与仓库一致, diff 4 行 | 吻合 |
| 文档 | README 新文案与 server.js/CONFIG_DIR/DATA_DIR 及 f250431 事实一致; CONFLICTS 仅 C-22 状态单元格变化; ARCHITECTURE +1 行; D-04 头部 +2 行 | 吻合 |
| 测试 | sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0, gracetailcheck 33/0, logpoll 24/0, node --check 0 | 吻合 |
| 隔离 | 无新 commit; admin-audit.log 18212 字节 SHA `C6E29767...AA41C` 前后不变; config 8/8; PID 10724/16420 存活且启动时间未变; test-manual 无 T-25 残留; 无残留临时端口/进程 | 吻合 |

## 3 非阻断观察与处置

1. report 第 12 行 "删 scheduleBgPoll(set) 与 spBarDetach(set)" 归属措辞有偏差 (基线 parts.json 中 scheduleBgPoll 为 home, spBarDetach 为 set) -> 已改为 "scheduleBgPoll (基线归属 home) 与 spBarDetach (基线归属 set), home -1 / set -1 / both 不变"; counts 72/326/261 本身正确.
2. `test/selftest.js:1095` 改动在 BG_PROBE 模板字符串内的探针注释文本 (非宿主 JS 注释) -> 事实记录, 实质零行为变化, 不改.
3. 历史文档 `test/定案-管理审计文本区自跳-2026-12-12.md` 仍提 spBarDetach -> 属历史资料, 不算残留.
4. fwlint 文件数 -> report 已更新为 454+ (验收后 455).
5. D-04 第 7 节预估减 10-13 行, 实际 -17 (含尾空行) -> D-04 头部记录已写正确值 21627, 评估正文保留为原始预估不再改.
6. PROJECT-MAP 的 server.js 13415 -> 13412 是生成器按 `\n` 计尾随换行所致, server.js 本身未改.

## 4 位置与后续

- 批次 D 状态: D-1 (coverFallback) 活代码; D-2 (syncJobs) 测试夹具保留; D-3 / D-5 / D-6 / D-7 已删 (本任务); D-4 (spConfirm) 留 T-26; D-9 (/api/play/background 全链) 留 T-27; D-8 / D-10 / D-11 / D-13 / D-14 保留; D-12 (C-22) 已修.
- `docs/current/CONFLICTS.md`: C-22 fixed; 当前无 open 项 (C-18 proposed 遗留).
- 下一候选: T-20261216-26 = `spConfirm` 删除 + `test/setcheck.mjs` 6658-6661 断言改写 (中风险, 需明确断言语义); 或 T-27 background 全链评估; 默认全量整组复跑仍未做.
- 未执行 git commit/push; 未改真实 config/logs; 未动运行中服务.
