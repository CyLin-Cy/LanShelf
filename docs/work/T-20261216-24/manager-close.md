# T-20261216-24 管理者结案

任务编号: T-20261216-24

结案时间: 2026-12-16 17:25 +08:00

结论: **passed** (独立验收 verifier-31 判定 PASS-WITH-NOTES, 无阻断项; 其 N-1 / N-2 / N-4 / N-5 观察已在结案前清理)

## 1 交付内容

批次 D "删旧兼容路径" 前置只读评估, 未改动任何产品代码, 测试或运行行为:

1. 新建评估文档 `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` (17248 字节 `50DD77A52766A756EB5513C091355AB8A19B1F9BA1A158022460A2BFF2022E42`; 初版 17029 `90B3E73F...07D7`, 结案前按 verifier-31 观察核正了 selftest 断言数与 const 箭头口径): 判据 (沿用 2026-12-14 历史定案 + 检查内联处理器 / 测试 EV 调用 / 外部行为 / 文档一致性), 方法 (tokenize 口径 + 子串口径), 事实基线, 14 项候选总表 (D-1..D-14), 逐项详述, 不建议动清单, 下一任务建议 (T-25 低风险四项 / T-26 spConfirm / T-27 background 全链 / C-22 README 修正).
2. `docs/decisions/README.md` 索引补 D-02 / D-03 / D-04 三行 (688 -> 1071 字节 `FC0B3F88...AE24`).
3. `docs/current/CONFLICTS.md` 在 C-19 后追加 C-22 (README 64-66 自动迁移说明与已删实现 `f250431` 不一致; 状态 open; 25517 -> 26259 字节 `914A93AA...6C1BBD`, 原有 21 行不变).
4. 回滚快照 `backup/rollback-T-20261216-24/` (2 快照 + MANIFEST, config 8 项).

## 2 经理结论 (verifier-31 复核, [实测])

| 项 | 结果 |
| --- | --- |
| 文件形态/哈希 | 3 个文档字节与 SHA 一致; `public/index.html` 1311461 `A59D1C4A...5DD9`,`server.js` 748735 `AE80B6A6...CB82`,`public/parts.json` 18514,`public/sp-util.js` 42455,`test/` 全部未动; HEAD `31a868ac` |
| 事实准确性 | `analyze()` 661 函数 / 8 轮; 顶层 let 122; server.js 419 顶层函数 (sections 400/419); token 口径 126 文件重算: 出现 <=1 的顶层函数恰为 `coverFallback` / `scheduleBgPoll` / `syncJobs` / `spConfirm` / `spBarDetach` 5 个 |
| 候选核对 | `coverFallback` 经 2271 模板内联 onerror 调用, 是活代码; `syncJobs` 被 selftest.js 8 处页内 EV 调用 (1077/1088/1092/1099/1120/1169/1246/1248); `scheduleBgPoll` / `spBarDetach` 零调用 (仅注释); `bgPollTimer` 无 set 非 0 写入; `spConfirm` 零调用但 setcheck 6658-6661 钉住 `okText: okText || '确定'` 出现 2 次 (10105/10126); `spAuditFollow` 旧 id 全项目 0 处 DOM; `isProgramFilesDir` 零调用但定位为未启用策略; `/api/play/background` 前端无调用但 `background` 字段有活消费者 (task-registry.js 131, server.js 7785/7801, index 9681, taskregistry 226/232, syncgatecheck 55, selftest); `permVer`/`STRICT_NEW_KEYS` 由历史定案保留 |
| C-22 | `f250431` 是 HEAD 祖先, 删除 server.js 迁移 -32 行与 `test/cfgmigrate.mjs` -181 行等; 当前代码无 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / 迁移日志串; README 64-66 仍写自动迁移; C-22 在 CONFLICTS 第 40 行, 原有 21 行逐字不变 |
| lint | fwlint 零全角 (450 文件), doc 6/6, commentlint 5 处既有, sputilcheck 292/0 |
| 隔离 | admin-audit.log 18212 `C6E29767...AA41C` 未变; config 8/8; PID 10724 (server.js) 与 16420 (宿主 service-host.mjs) 存活; test-manual 无 T-24 残留; 快照 2+MANIFEST 自洽 |

## 3 非阻断观察与处置

- N-1 brief.md 第 24 行只列 syncJobs 6 处 -> 已补 1246/1248 并写"共 8 处".
- N-2 评估文档 D-2 "284 条自检" 为历史数字 -> 已改写为"条数随版本变化, 以实际运行输出为准; 2026-12-14 历史定案记为 284 条".
- N-3 fwlint 447 vs 449/450 -> report 已更新为 "449+ 文件, 随文档新增递增".
- N-4 "const 箭头 27" 口径未说明 -> 已在基线表注明含 3 个箭头 IIFE (`WEBP_OK` / `THUMB_NO_IMG` / `cueStyle`), 纯箭头 24 个.
- N-5 server.js 行号 102-115 -> 评估已写 `server.js` 102-115 (`CONFIG_DIR` 108 / `DATA_DIR` 109-115), 可接受.
- N-6 PID 16420 是宿主 service-host.mjs -> report 已注明.

## 4 下一步

评估文档第 7 节建议: T-25 低风险四项实际清理 (`scheduleBgPoll` + `bgPollTimer` + `spBarDetach` + `spAuditFollow` 旧 id 半支, 预计 661 -> 659 函数, 零行为变化); T-26 `spConfirm` + setcheck 断言; T-27 `/api/play/background` 全链 (高风险, 不推荐直接做); C-22 README 修正. 未执行 git commit/push; 未改真实 config/logs; 未动运行中服务.
