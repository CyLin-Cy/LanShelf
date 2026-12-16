# T-20261216-22 管理者结案

任务编号: T-20261216-22

结案时间: 2026-12-16 16:27 +08:00

结论: **passed** (独立验收 verifier-29 判定 PASS-WITH-NOTES, 无阻断项; 文档类观察 1 与 3 已在结案前修正)

## 1 交付内容

按 `D-20261216-02` 第 6 节批次 A 第 4 片, 从 `public/index.html` 原样迁出连续的 14 个语言/音频标签单元到 `public/sp-util.js`:

- 11 个函数: `subLabel` / `unsupToastText` / `unsupTitleText` / `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `audioTrackParts` / `audioBadges` / `pickInitialAudio`
- 3 个 const: `LANG_NAME` (27 键语言表), `ZH_HANS_RE`, `ZH_HANT_RE`

`public/index.html` 删除 5941-6070 共 130 行 (129 行正文 + 1 空行), 不再定义这 14 个名字, 调用点保持原样. `public/sp-util.js` 顶层名字 43 -> 57 (50 个 `function` 声明 + `spEsc` 箭头 + 4 个 const 表 + 2 个 const 正则), 依赖 T-21 已迁入的 `subCodecName` / `audioCodecText` / `audioBitrateText`, 迁出后闭包在 `sp-util.js` 内自足. `parts.json` 重生成: 661 个顶层函数 (home 73 / set 327 / both 261), 8 轮. `PROJECT-MAP.md` 重生成 (2 行变化).

测试与文档: `test/sputilcheck.mjs` 新增 MOVED4 与第 4 片基线 (11 函数 175 组 + 3 常量), 292/0; `syncgatecheck` / `syncwiringcheck` / `syncaliascheck` 函数计数 672 -> 661 与 CRLF 断言更新; `runall` 4 条 note; `ARCHITECTURE.md` 第 7 节 T-22 行; `D-02` 头部实施记录; `backup/rollback-T-20261216-22/` 12 快照 + MANIFEST.

## 2 独立验收结论 (verifier-29, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| (a) 形态哈希 | index.html 1311435 字节 `F677045C...20346`, CRLF 21644 / 裸 LF 0 / 裸 CR 0 / 双 CR 0 / 无 BOM / 21644 行; sp-util.js 42455 字节 `F261ADAD...B8C59`, LF 740 / 无 BOM; parts.json 18514 `7C9A6A27...F7FB4`; PROJECT-MAP 25072 `A31EF90C...C9EB`; MANIFEST 12/12 自洽; server.js 与快照逐字节一致 | 吻合 |
| (b) 改动面 | 删除 5941-6070 重建 === 当前 index.html; 6123 字符区块在 sp-util.js 恰 1 次; 旧正文 (旧第 10 行起 24589 字符) 逐字保留; 顶层名字 43 -> 57 新增恰为 11 函数 + 3 常量; 全部调用点计数一致; parts.json 仅移除 11 函数键, `buildManifest(analyze(html))` 与磁盘逐字符相等; PROJECT-MAP / runall / 三测试 diff 吻合 | 吻合 |
| (c) 行为 | 快照 (util 旧全文 + index 区块) 与当前 sp-util.js vm 求值: 11 函数 x 175 组用例 0 差异, 各函数 SHA 与内嵌 P4_SHA 11/11 一致, 3 常量 SHA 两侧一致; `LANG_NAME` 27 键, 两正则 flags `i`; 主脚本编译通过; util 8 个禁用标识符 0 次 | 吻合 |
| (d) 测试复跑 | sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, gracetailcheck 33/0, logpoll 24/0, selftest 284/0, node --check 0 | 吻合 |
| (e) 隔离 | HEAD `31a868ac` 无新 commit; 真实 admin-audit.log 18212 字节 SHA `C6E29767...AA41C` 未动; config 8/8; PID 10724 / 16420 存活; test-manual 无 T-22 残留; 无残留临时端口与 Chrome | 吻合 |

## 3 非阻断观察与处置

1. 计数措辞: 原 report 第 36 行与 ARCHITECTURE 第 89 行写 "11 函数 185 组", 实际 12+6+7+36+20+30+24+9+7+12+12 = 175 组. 处置: 结案前已把两处 185 改为 175; `ARCHITECTURE.md` 22964 字节 `AA8FA00C6EF234B577C13258FB7ACF670209AF34D1E20E4F47E86033E571D277`, `report.md` 10986 字节 `30FAA01BB823EB4ACA8A9D409B0D0FE940D14D1DADAABAEA25E3FE048E549E5F`; 复跑 fwlint 零全角, doc 6/6.
2. 报告 "sputilcheck 合计 281 组用例" 与断言条数 292 口径不同: 281 为用例组数 (106 + 175), 292 为 ok() 断言条数, 两者并存无误; 以测试实际输出 292/0 为准.
3. 头部说明行数: 原 report 写 "头部说明 7 行 -> 11 行" 不精确; 实际注释头 7 行 -> 10 行, `'use strict';` 由第 8 行移到第 11 行. 处置: 结案前已更正 report 两处措辞.
4. `commentlint` 退出 1 为既有基线内 5 处 (index 2 处间隔号, measure-q1 2 处, setcheck 1 处), T-22 无新增.

## 4 计划位置

- 批次 A (纯工具函数 -> 新文件): 第 1 片 T-16 (7 单元), 第 2 片 T-17 (30 函数), 第 3 片 T-21 (6 单元), 第 4 片 T-22 (14 单元). 累计迁出 57 个顶层名字, `sp-util.js` 闭包干净.
- 同步总线 5.2 五步 (T-14 / T-12 / T-15 / T-18 / T-19 / T-20) 已完成.
- 服务端模块边界 T-03/04/05/07/08, 托盘监督器 T-09 已完成.

## 5 未做与后续

- 批次 A 其余候选: `spWhoTag` / `spExcShort` / `spMobExc` 等依赖 SP 或其它函数; `esc` / `renderSubMenu` / `subNameSpans` 等触达 DOM / viewer 状态不能迁; 闭包干净的纯函数已基本迁完.
- 批次 D 其余项与 `CONFLICTS.md` open 项未做; 默认全量与其它浏览器组未整组复跑.
- 建议下一阶段: 转入批次 D 评估 (`parts.json` 旧生成口径 / 旧兼容注释与死代码) 或处理 `CONFLICTS.md` 中低风险文档漂移项.
- 未执行 git 提交或推送; 未改真实配置或日志; 未动运行中服务.
