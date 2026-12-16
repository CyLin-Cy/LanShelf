# T-20261216-21 员工报告

任务编号: T-20261216-21

对应要求: 按 `D-20261216-02` 第 6 节批次 A 第 3 片, 把 `public/index.html` 中依赖全局常量的 6 个单元原样迁入 `public/sp-util.js`, 行为零变化, 同步回归断言与文档; 不新增或删除其它顶层函数.

## 1 迁出清单 (6 单元)

| 单元 | 类型 | 原位置 (T-20 改前快照行号) | 被谁依赖 |
| --- | --- | --- | --- |
| `SUB_CODEC_NAME` | const 查找表 (20 键) | 5945-5953, 含 5941-5944 文档注释 | `subCodecName` |
| `subCodecName` | function | 5957-5968 (注释 5954-5956) | `subLabel` / 渲染点 (调用点留 index) |
| `AUDIO_CODEC_NAME` | const 查找表 (11 键) | 6014-6017, 含 6012-6013 文档注释 | `audioCodecText` |
| `audioCodecText` | function | 6062-6079 (注释 6060-6061) | `audioLabelOf` / `audioTrackParts` (调用点留 index) |
| `spEsc` | const 箭头函数 | 8731-8732 | `spUsersBrief` 与 index.html 170 处调用 |
| `spUsersBrief` | function | 12571-12577 (注释 12566-12570) | 弹窗规则行 (调用点 2 处留 index) |

迁出后 `sp-util.js` 现有 39 个 `function` 声明 (前两片 36 + 本片 3) + 1 个 const 箭头 `spEsc` + 3 个 const 常量 (`NAME_JUNK` / `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME`), 即 43 个顶层名字: 前两片 37 个单元 (36 个 function 声明 + NAME_JUNK) + 本片 6 个单元 (3 个 function 声明 + spEsc 箭头 + 2 张表).

## 2 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `public/index.html` | 1324770 `2C769930...FF868` | 1320615 `B5E841E132F923C75CC4F48E2CFCB68B1C7B065786D8C69853A17F316836EB08` | 删除 5 段区间共 70 行 (5941-5968 / 6012-6017 / 6060-6079 / 8731-8733 / 12566-12578, 每段含函数与文档注释, 段间空行保留在相邻处); CRLF 21774 / 裸 LF 0 / 双 CR 0 / 无 BOM / 21774 行 |
| `public/sp-util.js` | 28736 `1A709A61...878D2` | 33038 `B02E802A19192EA3CE846CA212FC69E42BBE6C3E7FEC16BA7FA8AF748B53E1E5` | 头部说明更新为三片口径 (+1 行); 末尾追加分节注释 + 5 块原文 (CRLF -> LF); LF 606 行 / CRLF 0 / 无 BOM |
| `public/parts.json` | 18914 `C63368A3...3265F` | 18829 `596A93E3CD5DF80E6959168DFF50C9B757DABEE4F7738A192E8C54642E3DB6B4` | 由 `node tools/dev/parts.mjs` 重生成: 672 函数 / 8 轮 / home 74 / set 327 / both 271 |
| `PROJECT-MAP.md` | 25291 `94BAB548...D590` | 25244 `1030052FB9CEC9AC553C4ABBF2534947EC7ED94C5D188F354A6E1614E00E27CA` | 由 `node tools/dev/gen-map.mjs` 重生成; 3 行变化 (见第 4 节) |
| `test/sputilcheck.mjs` | 17251 `26F2115B...B289` | 24525 `684C152236D063653EACA84D8F54A0B69AC782A8A951F2B4163ABED81BDCA43A` | 新增 MOVED3_FN / MOVED3_CONST / MOVED3; 2c 节 P3_CASES 106 组 (37+30+25+14) + 2 表 SHA 基线 + 4 条抽样; 声明/删除检查扩至 6 单元; spEsc( 调用点 170; 675 -> 672; 实测 215/0 |
| `test/syncgatecheck.mjs` | 8276 `EF4FF423...F1E4` | 8276 `F3D44C4B01E1C5644DCDB1BDF91DE577C93E3D1F91820E693DDA0D8A14C2A7E1` | 函数计数 675 -> 672 (同长); 31/0 |
| `test/syncwiringcheck.mjs` | 7100 `0320F1A9...056B` | 7100 `ADDB8321972F736346E44A78DFC92EBD387126CB1C2BD6FF2E7593B98B07E782` | 函数计数 675 -> 672 (同长); 40/0 |
| `test/syncaliascheck.mjs` | 9137 `AA7E991B...71F4` | 9137 `FAD445F6B229F11D93563E8BC898387D8A24D6A9CDEF4652F836048F4C523DEE` | 函数计数 675 -> 672 (2 处: 注释 + 断言); CRLF 断言 21844 -> 21774; 58/0 |
| `test/runall.mjs` | 48840 `483D5FAD...4628` | 48874 `5152529467C76CE5FAE80F8B0EB3739E33DF6F564362E701430D0847383FC567` | 4 条 note 文字更新 (sputilcheck 43 顶层名字/672; syncwiringcheck / syncgatecheck / syncaliascheck 672) |
| `docs/current/ARCHITECTURE.md` | 20993 `FCF91585...1A25` | 21840 `7E715728341981DA796F163C05F422FF69AD6B43A53FCEC2A72998FEA9DB2CDC` | 第 7 节新增 T-21 行 1 行 |
| `docs/decisions/D-20261216-02-frontend-state-ownership.md` | 57112 `3C223F67...F6B1` | 57779 `EA70217C5EDAB07B8D23D493A5DC3FD0526A31ED71416120989249C906CEFFF7` | 头部实施记录新增 T-21 1 行 + 空行 |
| `server.js` | 749145 `5E904B9F...5037C` | 未变 | - |

未变的受保护文件: `server.js` 与快照逐字节一致; 其余 6 个测试 / `setcheck` / `synclive` / `gracetailcheck` / `logpoll` 未改.

## 3 改动面核对 ([实测])

1. 重建证明: 从 `backup/rollback-T-20261216-21/public__index.html` (21845 行 CRLF) 按上述 5 段区间 (下界到上界倒序) 删除后, 与当前 `public/index.html` 逐字节相等 (`rebuilt === current` 为 true, 1320615 字节).
2. 迁出原文逐字: 5 个块 (subBlock 1242 字符, audConst 316, audFn 925, escBlock 176, briefBlock 653) 均以 LF 形态原样出现在 `public/sp-util.js` 中 (`includes` 为 true); 文件头 6 行说明改写为 7 行三片口径; 追加了 1 行分节注释与块间空行. 曾一度在 spEsc 前追加自写文档注释, 当轮删除以保持原文无添加.
3. 调用点未动: `spEsc(` 快照 173 -> 现 170 (差 3 = 迁走的 `spUsersBrief` 体内 3 处); `subCodecName(` 3 -> 2; `audioCodecText(` 3 -> 2; `spUsersBrief(` 3 -> 2.
4. 纯净度: `sp-util.js` 不含标识符 `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history` (sputilcheck 既有断言仍过); 全文件无全角 (fwlint 零全角); LF 606 行含末空行 / CRLF 0 / 无 BOM.
5. `git diff --no-index` 快照 vs 当前 `parts.json`: 仅移除 3 个函数键 `audioCodecText` / `subCodecName` / `spUsersBrief`, 无新增, 归属无变化, counts 74/327/271.
6. `git diff --no-index` 快照 vs 当前 `PROJECT-MAP.md`: 3 行变化 - index.html 行数 21845 -> 21775 与函数数 693 -> 690; "按片记忆" 分区 37 -> 35 (删 `subCodecName` / `audioCodecText`); "角标弹窗" 分区 7 -> 6 (删 `spUsersBrief`).

## 4 行为对拍 ([实测])

- 迁移前基线: 从 T-21 快照 `public__index.html` 提取的 5 个原文块在 vm 中执行 (只注入 Math/Date/Set/String/Number/Array/JSON/RegExp/console), 算得:
  - `subCodecName` 37 组 -> `08C9E59522DFFC96BCBF439E2E142FB2A0B519C027706EF47167EF145410EA4C`
  - `audioCodecText` 30 组 -> `568995596492BC1B77AD6B55BE1BE2A3D8C1B4B9CE3ADB2F810BE3F03B53DAEE`
  - `spEsc` 25 组 -> `DDFCE08FCFE32ED2BAFF705D46B1C04DD86277FB6764076F2F6DD2A9BC234F13`
  - `spUsersBrief` 14 组 -> `ADDAFE915BF764ED1E5D03C62931BB0B27865A333A218A7268224ADBEC4A6E28`
  - 两表键序/值 SHA -> `A3D73F2D13CD1561DA5577203FA53589A4482B2A1EC6022936437C9A4A2FB6C1`
- 迁移后: 直接对当前 `public/sp-util.js` 全文在同样 vm 中求值, 5 项 SHA 与基线逐项相等 (5/5), 无差异. 注意点: `spEsc` 是 `const` 箭头, 不在 vm 上下文对象属性上, 须用 `vm.runInContext('spEsc', ctx)` 取名; `sputilcheck` 的 2c 节即按此法取值.
- 中间插曲: 首版基线计算把 `spEsc` 不安全的序列化输入 (对象带 toString) 与数组混入, 后迁移对拍曾出现 1 项差异, 复核为用例 JSON 往返后对象字面量退化 (非实现差异); 改为纯 JSON 可序列化用例后重建基线并复算, 前/后 5/5 一致, 内嵌的 P3_SHA 即第二版值.

## 5 回归结果 ([实测], 工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 215/0 |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规; counts 74/327/271; 顶层 let 122 (报告) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 430 文件零全角 |
| `node test/commentlint.mjs` | 1 | 116 文件, 违规 5 处均既有 (基线 32), 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node --check server.js` | 0 | 通过 |
| `node --check` 4 个改动测试 | 0 | 通过 |

说明: 首轮 `sputilcheck` 曾因 `ctx.spEsc` 取不到 const 词法绑定报 `TypeError` 并中断; 改用 `vm.runInContext` 后通过. 另 `spEsc(` 调用点断言曾按 brief 估值写 >=180 失败 (实测 170), 已按迁移前后精确计数 (173 - 3 = 170) 改为 `=== 170` 并注明差值来源.

## 6 隔离与不越界 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 `git add/commit/push`.
- 真实 PID 10724 / 16420 存活; 本轮未启动任何临时服务或浏览器实例 (仅用既有测试自起的 8796 / 8813 / 8899 等隔离实例).
- 真实 `logs/`: `admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266; `server.err.log` 0; `tray.log` 131897; `server.out.log` 166418 mtime 2026-12-16T07:21:23Z (均与改动前基线一致; 既有 PID 16420 轮询窗口外).
- `config/` 8 文件哈希与 `backup/rollback-T-20261216-21/MANIFEST.json` 8/8 一致 (未写入).
- `test-manual/` 无 T-21 新增; 临时脚本全部在 `%TEMP%\t21\`.
- 回滚快照 `backup/rollback-T-20261216-21/`: 12 快照文件 + MANIFEST (含 config 8 项与 head).

## 7 未做与后续

- 批次 A 其余候选: `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `subLabel` / `audioTrackParts` / `audioBadges` / `pickInitialAudio` / `unsupToastText` / `unsupTitleText` / `spWhoTag` 等, 依赖 `LANG_NAME` / `ZH_HANS_RE` / `ZH_HANT_RE` / 其它函数, 留待后续片.
- 批次 D 其余项与 `CONFLICTS.md` open 项未做; 默认全量与其它浏览器组未整组复跑.
- 建议下一片处理 `LANG_NAME` + `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` (依赖 3 个常量, 闭包小).
