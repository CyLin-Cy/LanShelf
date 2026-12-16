# T-20261216-21 管理者结案

任务编号: T-20261216-21

结案时间: 2026-12-16 16:14 +08:00

结论: **passed** (独立验收 verifier-28 判定 PASS-WITH-NOTES, 无阻断项; 观察 1 的计数措辞已在结案前修正)

## 1 交付内容

按 `D-20261216-02` 第 6 节批次 A 第 3 片, 从 `public/index.html` 原样迁出 6 个单元到 `public/sp-util.js`:

- 3 个顶层函数: `subCodecName` (依赖 `SUB_CODEC_NAME`), `audioCodecText` (依赖 `AUDIO_CODEC_NAME`), `spUsersBrief` (依赖 `spEsc`)
- 1 个 const 箭头: `spEsc`
- 2 个 const 查找表: `SUB_CODEC_NAME` (20 键), `AUDIO_CODEC_NAME` (11 键)

`public/index.html` 不再定义这 6 个名字, 调用点保持原样 (`spEsc(` 170 处, 其余 3 个函数各 2 处). `public/sp-util.js` 现含 39 个 `function` 声明 + 1 个 const 箭头 + 3 个 const 常量 = 43 个顶层名字 (前两片 37 个单元 + 本片 6 个单元). `parts.json` 重生成: 672 个顶层函数 (home 74 / set 327 / both 271), 8 轮. `PROJECT-MAP.md` 重生成 (3 行变化).

测试与文档: `test/sputilcheck.mjs` 新增 MOVED3 与第 3 片基线对拍 (106 组用例 + 2 表), 215/0; `syncgatecheck` / `syncwiringcheck` / `syncaliascheck` 函数计数 675 -> 672 与 CRLF 断言更新; `runall` 4 条 note; `ARCHITECTURE.md` 第 7 节 T-21 行; `D-02` 头部实施记录; `backup/rollback-T-20261216-21/` 12 快照 + MANIFEST.

## 2 独立验收结论 (verifier-28, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| (a) 形态哈希 | index.html 1320615 字节 `B5E841E1...36EB08`, CRLF 21774 / 裸 LF 0 / 裸 CR 0 / 双 CR 0 / 无 BOM / 21774 行; sp-util.js 33038 字节 `B02E802A...3E1E5`, LF / 无 BOM; parts.json 18829 `596A93E3...DB6B4`; PROJECT-MAP 25244 `1030052F...E27CA`; MANIFEST 12/12 自洽; server.js 与快照逐字节一致 | 吻合 |
| (b) 改动面 | 按 5 区间 (共 70 行) 倒序删除快照重建 === 当前 index.html (逐字节); 5 原块在 sp-util.js 各恰出现 1 次; 调用点计数 spEsc( 173 -> 170, 其余 3 -> 2; parts.json 仅移除 `audioCodecText` / `subCodecName` / `spUsersBrief` (672 条, 74/327/271), `buildManifest(analyze(html))` 复算与磁盘相等; sp-util 头部 1-6 行 -> 1-7 行, 原正文一行未动 | 吻合 |
| (c) 行为 | 快照 5 块 vs 当前 sp-util.js 全文 vm 对拍: 4 函数 (37/30/25/14 组) 与两表 (20/11 键) SHA 全部一致; `spEsc` 为 const 词法绑定; `analyze()` 672 / 8 轮 / 74-327-271; 主脚本编译通过; 8 个禁用标识符 0 次 | 吻合 |
| (d) 测试复跑 | sputilcheck 215/0, syncalias 58/0, syncgate 31/0, syncwiring 40/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, gracetail 33/0, logpoll 24/0, selftest 284/0, node --check 均 0 | 吻合 |
| (e) 隔离 | HEAD `31a868ac` 无新 commit; 真实 admin-audit.log 18212 字节 SHA `C6E29767...AA41C` 前后一致; config 8/8; PID 10724 / 16420 存活; test-manual 无 T-21 残留; backup 12+MANIFEST | 吻合 |

## 3 非阻断观察与处置

1. 计数措辞不自洽 (仅注释/文档): 原 report 第 1 节 "39 个函数定义(含 spEsc)" 与 "共 42 个单元", sputilcheck 第 5 行注释, runall 第 368 行 note "44 单元", ARCHITECTURE 第 89 行 "39 个函数定义(36+3)" 均有少计或相加不等. 处置: 结案前已统一改为准确口径 - sp-util.js 现有 39 个 `function` 声明 + 1 个 const 箭头 (`spEsc`) + 3 个 const 常量 (`NAME_JUNK` + 2 表) = 43 个顶层名字; 改动文件: `test/sputilcheck.mjs` (24525 `684C1522...CA43A`), `test/runall.mjs` (48874 `51525294...3FC567`), `docs/current/ARCHITECTURE.md` (21840 `7E715728...2CDC`), `docs/work/T-20261216-21/report.md`. 复跑 sputilcheck 215/0, syncaliascheck 58/0, fwlint 零全角, doc 6/6. 无断言钉住计数措辞, 不影响行为.
2. `selftest.js` 首跑 exit 1 ("页面样式未就绪(navigate)"), 随后连续复跑 2 次均 284/0; 属 Chrome 启动/加载瞬时抖动 (推断), 未改 selftest 与样式, 无证据指向 T-21.
3. `fwlint` 文件数: 报告记 430, 验收时 432 (加 verdict 后 433); 均零全角.

## 4 计划位置

- 批次 A (纯工具函数 -> 新文件): 第 1 片 T-16 (7 单元), 第 2 片 T-17 (30 函数), 第 3 片 T-21 (6 单元: 3 函数 + spEsc + 2 常量表). 累计迁出 43 个单元.
- 同步总线 5.2 五步 (T-14 / T-12 / T-15 / T-18 / T-19 / T-20) 已于上一任务全部完成.
- 服务端模块边界 T-03/04/05/07/08, 托盘监督器 T-09 已完成.

## 5 未做与后续

- 批次 A 其余候选: `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `subLabel` / `audioTrackParts` / `audioBadges` / `pickInitialAudio` / `unsupToastText` / `unsupTitleText` / `spWhoTag` 等 (依赖 `LANG_NAME` / `ZH_HANS_RE` / `ZH_HANT_RE` 或其它函数).
- 批次 D 其余项与 `CONFLICTS.md` open 项; 默认全量与其它浏览器组未整组复跑.
- 建议下一片: `LANG_NAME` + `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` (依赖 3 个常量, 闭包小).
- 未执行 git 提交或推送; 未改真实配置或日志; 未动运行中服务.
