# T-20261216-22 员工报告

任务编号: T-20261216-22

对应要求: 按 `D-20261216-02` 第 6 节批次 A 第 4 片, 把 `public/index.html` 中连续的 14 个语言/音频标签单元原样迁入 `public/sp-util.js`, 行为零变化, 同步回归断言与文档; 不新增或删除其它顶层函数.

## 1 迁出清单 (14 单元)

区间: `public/index.html` 改前 5941-6069 行 (129 行, 起于 `/** 一条字幕轨在菜单里怎么显示`, 止于 `pickInitialAudio` 的闭合 `}`), 其下 6070 行为空行, 6071 行起为 `renderSubMenu` 注释. 连同末尾空行删除 5941-6070 共 130 行.

| 单元 | 类型 | 依赖 (均在 sp-util.js 内) |
| --- | --- | --- |
| `LANG_NAME` | const 表 (27 键) | 无 |
| `ZH_HANS_RE` / `ZH_HANT_RE` | const 正则 | 无 |
| `subLabel` | function | `subLangName` / `zhHintFromTitle` / `subCodecName` |
| `unsupToastText` / `unsupTitleText` | function | 无 |
| `langName` | function | `LANG_NAME` |
| `subLangName` | function | `langName` |
| `zhHintFromTitle` | function | `ZH_HANS_RE` / `ZH_HANT_RE` |
| `langHintOfLabel` | function | `LANG_NAME` |
| `audioLabelOf` | function | `langName` / `audioCodecText` / `audioBitrateText` |
| `audioTrackParts` | function | `langName` / `audioCodecText` |
| `audioBadges` | function | 无 |
| `pickInitialAudio` | function | 无 |

迁出后 `sp-util.js` 现有 50 个 `function` 声明 (前 39 + 11) + 1 个 const 箭头 (`spEsc`) + 4 个 const 集合/表 (`NAME_JUNK` / `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME` / `LANG_NAME`) + 2 个 const 正则 (`ZH_HANS_RE` / `ZH_HANT_RE`) = 57 个顶层名字 (前三片 43 个 + 本片 14 个). `parts.json` 672 -> 661 函数 (home 73 / set 327 / both 261), 8 轮.

## 2 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `public/index.html` | 1320615 `B5E841E1...36EB08` | 1311435 `F677045C4D2D2BADEB519B49061D853FF2C90C115E45A1BD31A3EB43F2320346` | 删除 5941-6070 共 130 行 (129 行正文 + 1 空行); CRLF 21644 / 裸 LF 0 / 双 CR 0 / 无 BOM / 21644 行 |
| `public/sp-util.js` | 33038 `B02E802A...3E1E5` | 42455 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | 注释头 7 行 -> 10 行 (加入第 4 片; 'use strict'; 由第 8 行移到第 11 行); 末尾追加分节注释 + 6123 字符原文区块 (CRLF -> LF); LF 740 行 / CRLF 0 / 无 BOM |
| `public/parts.json` | 18829 `596A93E3...DB6B4` | 18514 `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4` | 由 `node tools/dev/parts.mjs` 重生成: 661 函数 / 8 轮 / home 73 / set 327 / both 261 |
| `PROJECT-MAP.md` | 25244 `1030052F...E27CA` | 25072 `A31EF90C4D45235740CF077AB731096C3578BC6DC8F57D6663A9DCC410E3C9EB` | 由 `node tools/dev/gen-map.mjs` 重生成 |
| `test/sputilcheck.mjs` | 24525 `684C1522...CA43A` | 34420 `143FFC320201504F35DFF2AABAEA5701A014CD45F284F90997C16C624F37A063` | 新增 MOVED4_FN / MOVED4_CONST / MOVED4; 2d 节 P4_CASES 11 函数 175 组 + 3 常量基线 + 5 条抽样; 声明/删除/调用点断言扩至 14 单元; 672 -> 661, counts 改为 73/327/261; 实测 292/0 |
| `test/syncgatecheck.mjs` | 8276 `F3D44C4B...A7E1` | 8276 `8D08512FD7CF8484C73B303B62DE9139CE69BAB06B224FE67CB924EBF2E70867` | 函数计数 672 -> 661 (同长); 31/0 |
| `test/syncwiringcheck.mjs` | 7100 `ADDB8321...782` | 7100 `1589122FDD978929F11553A257367477EAA7F42D9A7EAF99D9B91000F8193EEA` | 函数计数 672 -> 661 (同长); 40/0 |
| `test/syncaliascheck.mjs` | 9137 `FAD445F6...3DEE` | 9137 `ECE9AC3102D67E6DA0D4D370FA995387E3E675914138E0C0DEC362D4205FE15E` | 函数计数 672 -> 661 (2 处: 注释 + 断言); CRLF 断言 21774 -> 21644; 58/0 |
| `test/runall.mjs` | 48874 `51525294...C567` | 48894 `4CD9801EB2453A7BC4F335FC55126CDAD252B7BCD7FAC81D5F48B51AFE70B73E` | 4 条 note 更新 (sputilcheck 57 顶层名字/661; syncwiringcheck / syncgatecheck / syncaliascheck 661) |
| `docs/current/ARCHITECTURE.md` | 21840 `7E715728...2CDC` | 22964 `A018140B86E97821C435DABC88CAB281D74AAAD1091905FBCEB821A83A9F6B79` | 第 7 节新增 T-22 行 1 行 |
| `docs/decisions/D-20261216-02-frontend-state-ownership.md` | 57779 `EA70217C...FFF7` | 58622 `E2C90273015FD6BCDB08CD4C84612A042C3638B7C19982469DE022902EB20888` | 头部实施记录新增 T-22 1 行 + 空行 |
| `server.js` | 749145 `5E904B9F...5037C` | 未变 | - |

未变: `server.js`, `test/selftest.js`, `test/mobilecheck.mjs`, `test/setcheck.mjs`, `test/synclive.mjs` 等其余测试与文档.

## 3 改动面核对 ([实测])

1. 重建证明: 从 `backup/rollback-T-20261216-22/public__index.html` (21775 行 split) 删除 5941-6070 共 130 行后, 与当前 `public/index.html` 逐字节相等 (`rebuilt === current` true, 1311435 字节).
2. 迁出原文逐字: 6123 字符区块 (LF 形态) 完整出现在 `sp-util.js` 中 (`util.includes(region)` true); `sp-util.js` 原有正文 (第 9 行起, 24590 字符) 保持为当前文件的前缀内容, 仅注释头 7 行改为 10 行 ('use strict'; 顺移到第 11 行); 追加 1 行分节注释 + 空行. 无自写函数注释.
3. 调用点: 按词边界统计 index.html 迁移前后 `subLabel` 4 -> 3, `unsupToastText` 4 -> 3, `unsupTitleText` 5 -> 3, `langName` 4 -> 0, `subLangName` 7 -> 2, `zhHintFromTitle` 3 -> 0, `langHintOfLabel` 3 -> 2, `audioLabelOf` 2 -> 1, `audioTrackParts` 2 -> 1, `audioBadges` 5 -> 2, `pickInitialAudio` 3 -> 1, `LANG_NAME` 3 -> 0, `ZH_HANS_RE` 2 -> 0, `ZH_HANT_RE` 2 -> 0; 差值全部来自迁走的块内部引用. 按 `name(` 形态: `subLabel(` 3, `unsupToastText(` 2, `unsupTitleText(` 3, `subLangName(` 2, `langHintOfLabel(` 2, `audioLabelOf(` 1, `audioTrackParts(` 1, `audioBadges(` 1, `pickInitialAudio(` 1, `langName(` / `zhHintFromTitle(` 0 (全部在迁出块内被消耗, 外部只经其它函数间接调用); `audioCodecText(` 2 -> 0, `audioBitrateText(` 2 -> 1, `subCodecName(` 2 -> 1; `spEsc(` 170 不变, `spUsersBrief(` 2 不变.
4. 结构: `git diff --no-index` 快照 vs 当前 `parts.json` 仅移除 11 个函数键 (`audioBadges` / `audioLabelOf` / `audioTrackParts` / `langHintOfLabel` / `langName` / `pickInitialAudio` / `subLabel` / `subLangName` / `unsupTitleText` / `unsupToastText` / `zhHintFromTitle`), 无新增, 无归属变化; counts 661 = 73/327/261. `PROJECT-MAP.md` 重生成, `node tools/dev/parts.mjs` 复算与磁盘一致.
5. 纯度: 迁出区块不含 `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history` / `esc(`; 整个 `sp-util.js` 经 sputilcheck 的 tokenize 断言 (8 个禁用标识符 0 次) 通过, 无全角.

## 4 行为对拍 ([实测])

- 基线 (迁移前): 取 T-22 快照 `public__sp-util.js` 全文 + T-22 快照 `public__index.html` 的 5941-6069 行区块, 在 vm (Math/Date/Set/String/Number/Array/JSON/RegExp/console) 中先执行 util 再执行区块. 第 4 片 11 函数用例 12+6+7+36+20+30+24+9+7+12+12 = 175 组; 加上前几片已有的 106 组, sputilcheck 合计 281 组用例. 逐函数输出序列 SHA-256:
  - `subLabel` `B4E84F432009F655180E21DC263341BE81D9B6D47D6AC25561AE9CBB53980CC8` (12 组)
  - `unsupToastText` `7DDD866282B2C62B6E01E764EA21F864D365E357C7606F27032195A7BA332604` (6 组)
  - `unsupTitleText` `3162E733B7BAF0BA8239FF8C9F07A0A113C9B3229BDAD26BD8DD480E8104D27A` (7 组)
  - `langName` `93F31FB0768B93D9FBAFB11EBA28CCC35C03DB64DEDAE8900D8CAD0F3C14088B` (36 组)
  - `subLangName` `4A38EB67C476A081E59B101021C06A1A64AF736C950791F2B7C68EC420A1806A` (20 组)
  - `zhHintFromTitle` `68EE2FACCB5B0AECD91FB91FFFFC523AB6997AF0E7B0199F779F27ECE4FA6C8E` (30 组)
  - `langHintOfLabel` `D1AA8BF2C41A799D94D67E9E7460FA5338BB10AB4579A02912D65BA7EE27F663` (24 组)
  - `audioLabelOf` `1157417032BC008355FE62E86FFA3D3459380993DCBAA714DEB88505FE720403` (9 组)
  - `audioTrackParts` `A79AC55989C36DFD05715CA39B1197FCC8879F1D55A2B441196501E3EC90001B` (7 组)
  - `audioBadges` `74894FC525014A1F5D4DEFC85D115E4B57048C5F848720D4A067D46CF803C4C5` (12 组)
  - `pickInitialAudio` `693EDAD37BD3ACDBA96DFE5973506511F9782A5CD8709BBF1CA9A607218A0FBE` (12 组)
  - 3 常量: `LANG_NAME` (27 键 JSON) + `ZH_HANS_RE` + `ZH_HANT_RE` (各 source/flags) 串联 `84D471553AFC0177833720CE8384E47835D4B39660BA92957586AD760696E30A`
- 迁移后: 仅对当前 `public/sp-util.js` 全文在 vm 中求值 (区块已并入), 11 项函数 SHA 与 3 常量 SHA 全部与基线相等 (11/11 + 常量 true). 内嵌进 sputilcheck 的 P4_SHA 即此基线.
- 沙箱抽样: `subLabel({index:0,lang:'chi',codec:'hdmv_pgs_subtitle',image:true,title:'简体中文'})` = `[1] 中文(简) · PGS`; `audioLabelOf({index:0,lang:'zh',title:'国语',codec:'ac-3',channels:6,def:true},0)` = `[1] 中文 国语 AC-3 5.1 默认`; `pickInitialAudio([{codec:'a'},{codec:'',def:true}])` = 0; `pickInitialAudio([{codec:'a'},{codec:'a',def:true}])` = 1.

## 5 回归结果 ([实测], 工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 292/0 |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规; counts 73/327/261; 顶层 let 122 (报告) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 435 文件零全角 |
| `node test/commentlint.mjs` | 1 | 116 文件, 违规 5 处均既有 (基线 32), 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL (页面内 `zhHintFromTitle` 6 处, `pickInitialAudio` 6 处经 sp-util.js 全局函数正常调用) |
| `node --check server.js` | 0 | 通过 |
| `node --check` 5 个改动脚本 | 0 | 通过 |

## 6 隔离与不越界 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 `git add/commit/push`.
- 真实 PID 10724 / 16420 存活; 本轮未启动任何额外服务 (仅既有测试自起的隔离实例).
- 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `config/` 8 文件未写入 (与 T-22 MANIFEST 一致).
- `test-manual/` 无 T-22 新增; 临时脚本全部在 `%TEMP%\t22\`.
- 回滚快照 `backup/rollback-T-20261216-22/`: 12 快照文件 + MANIFEST (含 config 8 项与 head).

## 7 未做与后续

- 批次 A 其余候选: `spWhoTag` / `spExcShort` / `spMobExc` 等依赖 SP 或其它函数; `esc` / `renderSubMenu` / `subNameSpans` 等触达 DOM 或 viewer 状态的不能迁; 闭包干净的纯函数已基本迁完.
- 批次 D 其余项与 `CONFLICTS.md` open 项未做; 默认全量与其它浏览器组未整组复跑.
- 建议下一阶段转入批次 D 评估或处理 `CONFLICTS.md` 中低风险文档漂移项.
