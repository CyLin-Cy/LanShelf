# T-20261216-22 独立验收结论

任务编号: T-20261216-22

验收者: verifier-29

验收日期: 2026-12-16

验收结论: PASS-WITH-NOTES

一句话: 产品改动可逐字节证明为原样迁出, 行为基线 11 函数 + 3 常量全部一致, 全部指定回归实测通过, 隔离边界保持; 仅有报告与 ARCHITECTURE 中的用例组数等非阻断文档数字失准.

## 1 验收范围与口径

- 只读核对当前磁盘源码, T-22 快照, 任务包与测试输出. 唯一写入的仓库文件是本结论.
- 所有临时脚本与输出位于 `%TEMP%\v29\`; 测试自带临时目录位于系统 TEMP 下.
- 证据标签: `[实测]` 为本次实际执行, `[读码]` 为读当前源码或磁盘数据, `[文档]` 为转述任务包或报告.
- 本环境 Node 版本 v26.15.0, 工作目录 `E:\LanShelf`.

## 2 文件形态与哈希

以下均为本次 `fs.readFileSync` + SHA-256 + 字节扫描的独立结果 `[实测]`.

| 文件 | 字节 | SHA-256 | 形态 |
| --- | --- | --- | --- |
| `public/index.html` | 1311435 | `F677045C4D2D2BADEB519B49061D853FF2C90C115E45A1BD31A3EB43F2320346` | CRLF 21644 / 裸 LF 0 / 裸 CR 0 / 双 CR 0 / 无 BOM / 末行为空, 按行切分 21644 行 |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | LF 740 (新行字节 740, CRLF 0) / 裸 CR 0 / 双 CR 0 / 无 BOM / 末行为空 |
| `public/parts.json` | 18514 | `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4` | 与报告一致 |
| `PROJECT-MAP.md` | 25072 | `A31EF90C4D45235740CF077AB731096C3578BC6DC8F57D6663A9DCC410E3C9EB` | 与报告一致 |
| `test/sputilcheck.mjs` | 34420 | `143FFC320201504F35DFF2AABAEA5701A014CD45F284F90997C16C624F37A063` | 与报告一致 |
| `test/syncgatecheck.mjs` | 8276 | `8D08512FD7CF8484C73B303B62DE9139CE69BAB06B224FE67CB924EBF2E70867` | 与报告一致 |
| `test/syncwiringcheck.mjs` | 7100 | `1589122FDD978929F11553A257367477EAA7F42D9A7EAF99D9B91000F8193EEA` | 与报告一致 |
| `test/syncaliascheck.mjs` | 9137 | `ECE9AC3102D67E6DA0D4D370FA995387E3E675914138E0C0DEC362D4205FE15E` | 与报告一致 |
| `test/runall.mjs` | 48894 | `4CD9801EB2453A7BC4F335FC55126CDAD252B7BCD7FAC81D5F48B51AFE70B73E` | 与报告一致 |
| `docs/current/ARCHITECTURE.md` | 22964 | `A018140B86E97821C435DABC88CAB281D74AAAD1091905FBCEB821A83A9F6B79` | 与报告一致 |
| `docs/decisions/D-20261216-02-frontend-state-ownership.md` | 58622 | `E2C90273015FD6BCDB08CD4C84612A042C3638B7C19982469DE022902EB20888` | 与报告一致 |
| `server.js` | 749145 | `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C` | 与快照逐字节一致 (`Buffer.compare` 0) |

T-22 快照自查 `[实测]`:

- `backup/rollback-T-20261216-22/` 共 13 个文件 = 12 个快照 + `MANIFEST.json`, 无额外文件.
- MANIFEST 的 12 条快照字节数与 SHA-256 全部与磁盘快照一致 (12/12).
- MANIFEST 记录的基线: index 1320615 / `B5E841E132F923C75CC4F48E2CFCB68B1C7B065786D8C69853A17F316836EB08` CRLF 21774; sp-util 33038 / `B02E802A19192EA3CE846CA212FC69E42BBE6C3E7FEC16BA7FA8AF748B53E1E5` LF 605 新行; parts 18829 / `596A93E3CD5DF80E6959168DFF50C9B757DABEE4F7738A192E8C54642E3DB6B4`; PROJECT-MAP 25244 / `1030052FB9CEC9AC553C4ABBF2534947EC7ED94C5D188F354A6E1614E00E27CA`; sputilcheck 24525 / `684C152236D063653EACA84D8F54A0B69AC782A8A951F2B4163ABED81BDCA43A`; syncgate 8276 / `F3D44C4B01E1C5644DCDB1BDF91DE577C93E3D1F91820E693DDA0D8A14C2A7E1`; syncwiring 7100 / `ADDB8321972F736346E44A78DFC92EBD387126CB1C2BD6FF2E7593B98B07E782`; syncalias 9137 / `FAD445F6B229F11D93563E8BC898387D8A24D6A9CDEF4652F836048F4C523DEE`; runall 48874 / `5152529467C76CE5FAE80F8B0EB3739E33DF6F564362E701430D0847383FC567`; ARCHITECTURE 21840 / `7E715728341981DA796F163C05F422FF69AD6B43A53FCEC2A72998FEA9DB2CDC`; D-02 57779 / `EA70217C5EDAB07B8D23D493A5DC3FD0526A31ED71416120989249C906CEFFF7`; server.js 749145 / `5E904B9F...5037C`.
- MANIFEST 自身 SHA-256: `37C99EF3DDCBB8D9300E4899DBCCDB1D8ED48CB9C46F7142CD6A13D50EB5B3DE`, head 字段 `31a868ac8de8fe072814944dac3ad7edd1f47d76`.

## 3 改动面核对

### 3.1 index.html 删除区间可重建 `[实测]`

- 读取快照 `public__index.html`, 按 CRLF 切分得到 21775 个元素 (末元素为空串).
- 删除 1-based 行 5941-6070 共 130 行: 首行为 `/** 一条字幕轨在菜单里怎么显示: ...`, 末行为空串; 原 5940 行为空行, 6071 行为 `/** 重新画字幕菜单...`
- 删除后其余行以 CRLF 重新连接, 结果与当前 `public/index.html` 逐字节相等 (`rebuilt === idxS` true, 1311435 字节), 即差异恰好是这 130 行.

### 3.2 6123 字符原文区块 `[实测]`

- 快照 5941-6069 行共 129 行以 LF 连接为 6123 字符, 不含 CR.
- 该 6123 字符区块在当前 `public/sp-util.js` 中按精确子串计数出现恰 1 次.
- 该区块在快照 index 全文转 LF 后也存在, 证明来源一致.

### 3.3 sp-util.js 正文保留与追加 `[实测]`

- 旧文件: 第 1-7 行为注释头, 第 8 行 `'use strict';`, 第 9 行空行, 第 10 行起 `/** 把"发布站式的文件名"清洗成能认的片名...`.
- 当前文件: 第 1-10 行为注释头 (新增第 4 片说明 3 行), 第 11 行 `'use strict';`, 第 12 行空行, 第 13 行起同一条 `/**` 注释.
- 从旧第 10 行 (换行后注释) 至文件尾的正文共 24589 字符 (含末尾换行则 24590), 为当前第 13 行起内容的前缀, 逐字相等 true; 原有正文全部保留.
- 当前新增部分: 第 610 行分节注释 `/* ===== 第 4 片 (T-20261216-22): 字幕/音轨标签与语言/简繁识别 ===== */`, 第 611 行空行, 第 612-740 行为迁入区块 (129 行), 第 741 行仅末尾换行. 行数差: 741 - 606 = 135 个 split 元素; 其中 130 行注释头增量净 +3 行 (含 use strict 位置 8 -> 11), 正文尾追加 1 分节注释 + 1 空行 + 129 行区块 + 原末尾空行 = +132, 合计 +135.
- 顶层名字: 静态行首扫描旧 39 function + 4 const = 43, 当前 50 function + 7 const = 57. 新增 function 恰为 11 个目标函数, 新增 const 恰为 `LANG_NAME` / `ZH_HANS_RE` / `ZH_HANT_RE`; 无删除. 当前 7 个 const 为 `NAME_JUNK`, `SUB_CODEC_NAME`, `AUDIO_CODEC_NAME`, `spEsc`, `LANG_NAME`, `ZH_HANS_RE`, `ZH_HANT_RE`.
- 源码内无全角标点 (`util.split('\n').every(...)` 为 true, 也由 fwlint 覆盖).

### 3.4 调用点计数 `[实测]`

用 `\bNAME\(` 在当前 `public/index.html` 全文匹配 (只统计 index, 不含 util). 全部与任务包/报告一致:

| 名字 | 当前 index `NAME(` | 快照 index `NAME(` |
| --- | --- | --- |
| `subLabel` | 3 | 4 |
| `unsupToastText` | 2 | 3 |
| `unsupTitleText` | 3 | 4 |
| `subLangName` | 2 | 4 |
| `langHintOfLabel` | 2 | 3 |
| `audioLabelOf` | 1 | 2 |
| `audioTrackParts` | 1 | 2 |
| `audioBadges` | 1 | 2 |
| `pickInitialAudio` | 1 | 2 |
| `langName` | 0 | 4 |
| `zhHintFromTitle` | 0 | 2 |
| `audioCodecText` | 0 | 2 |
| `audioBitrateText` | 1 | 2 |
| `subCodecName` | 1 | 2 |
| `spEsc` | 170 | 170 |
| `spUsersBrief` | 2 | 2 |

补充核对 `[实测]`:

- 14 个迁出单元的声明在当前 index 中按行首 `function`/`const` 正则均为 0, 在快照中均为 1; 在 util 中均为 1. 按精确字面 `function NAME(` / `const NAME` 同样只在快照出现, 当前 index 出现 0.
- 按整词 `\bNAME\b` 计数也与报告一致: `unsupToastText` 4 -> 3, `unsupTitleText` 5 -> 3, `subLangName` 7 -> 2, `audioBadges` 5 -> 2, `pickInitialAudio` 3 -> 1, `LANG_NAME` 3 -> 0, `ZH_HANS_RE` 2 -> 0, `ZH_HANT_RE` 2 -> 0; 减少量全部来自迁出区块内部的定义/引用.

### 3.5 parts.json 与生成器复算 `[实测]`

- 快照与当前逐键对比: 672 -> 661 键; 仅移除 11 个键: `audioBadges`, `audioLabelOf`, `audioTrackParts`, `langHintOfLabel`, `langName`, `pickInitialAudio`, `subLabel`, `subLangName`, `unsupTitleText`, `unsupToastText`, `zhHintFromTitle`; 新增键 0; 保留的 661 键归属变化 0 条.
- counts: 快照 `{home:74, set:327, both:271}` -> 当前 `{home:73, set:327, both:261}` (home -1 来自 `unsupToastText`, both -10 来自其余 10 个).
- `analyze(current index)` -> 661 函数 / 8 轮; `buildManifest(...)` 序列化 (`JSON.stringify(m, null, 2) + '\n'`) 与磁盘 `public/parts.json` 逐字符串相等 true. 快照 analyze 为 672 / 8 轮.
- `generatedBy` / `source` / `note` 三项与快照相同.

### 3.6 文档与测试脚本 diff `[实测]`

- `PROJECT-MAP.md`: 仅 2 行变化. 第 1 行统计 `21775 行, 690 个函数` -> `21645 行, 679 个函数`; `vSubKey` 所在行的函数列表计数 35 -> 24 (减少 11 个迁出函数). 其余行一致. 属生成器输出.
- `test/runall.mjs`: 仅 4 条 note 更新 (+20 字节): sputilcheck note 改为 57 顶层名字/含第 4 片/parts.json 661; syncwiringcheck / syncgatecheck / syncaliascheck note 的 672 -> 661.
- `docs/current/ARCHITECTURE.md`: 仅在现有列表追加 1 行 (第 89 行, T-20261216-22 批次 A 第 4 片记录, +1124 字节, 124 行).
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 仅新增 T-22 实施记录 1 行 (第 27 行) 与空行 1 行 (+843 字节, 565 行).
- `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs`: 各仅 1 行, 断言 `res.fns.length === 672` -> `661` 及标签文字, 字节数不变.
- `test/syncaliascheck.mjs`: 3 行变化, 注释 `672 函数` -> `661 函数`, 断言 `672` -> `661`, CRLF 断言 `21774` -> `21644`; 裸 LF 断言保留; 字节数不变.
- `server.js`: 与快照逐字节一致, 字节数不变.

## 4 行为对拍

### 4.1 双上下文求值 `[实测]`

- 基线上下文: T-22 快照 `public__sp-util.js` 全文 + `\n` + 快照 index 5941-6069 行 (LF 连接), 在 `vm.createContext({Math, Date, Set, String, Number, Array, JSON, RegExp, console})` 中 `new vm.Script(...).runInContext`.
- 当前上下文: 当前 `public/sp-util.js` 全文同法求值.
- 用例: 直接解析 `test/sputilcheck.mjs` 中的 `P4_CASES` 字面量与内嵌 `P4_SHA` 作为对拍输入, 避免手抄遗漏.

各函数用例数与输出序列 SHA-256 (基线上下文 / 当前上下文 / 内嵌基线) 三者逐函数相等 11/11:

| 函数 | 用例数 | SHA-256 | 一致 |
| --- | --- | --- | --- |
| `subLabel` | 12 | `B4E84F432009F655180E21DC263341BE81D9B6D47D6AC25561AE9CBB53980CC8` | yes |
| `unsupToastText` | 6 | `7DDD866282B2C62B6E01E764EA21F864D365E357C7606F27032195A7BA332604` | yes |
| `unsupTitleText` | 7 | `3162E733B7BAF0BA8239FF8C9F07A0A113C9B3229BDAD26BD8DD480E8104D27A` | yes |
| `langName` | 36 | `93F31FB0768B93D9FBAFB11EBA28CCC35C03DB64DEDAE8900D8CAD0F3C14088B` | yes |
| `subLangName` | 20 | `4A38EB67C476A081E59B101021C06A1A64AF736C950791F2B7C68EC420A1806A` | yes |
| `zhHintFromTitle` | 30 | `68EE2FACCB5B0AECD91FB91FFFFC523AB6997AF0E7B0199F779F27ECE4FA6C8E` | yes |
| `langHintOfLabel` | 24 | `D1AA8BF2C41A799D94D67E9E7460FA5338BB10AB4579A02912D65BA7EE27F663` | yes |
| `audioLabelOf` | 9 | `1157417032BC008355FE62E86FFA3D3459380993DCBAA714DEB88505FE720403` | yes |
| `audioTrackParts` | 7 | `A79AC55989C36DFD05715CA39B1197FCC8879F1D55A2B441196501E3EC90001B` | yes |
| `audioBadges` | 12 | `74894FC525014A1F5D4DEFC85D115E4B57048C5F848720D4A067D46CF803C4C5` | yes |
| `pickInitialAudio` | 12 | `693EDAD37BD3ACDBA96DFE5973506511F9782A5CD8709BBF1CA9A607218A0FBE` | yes |

- 11 个函数用例数合计 175 组; 逐组输出 JSON 字符串直接比较, 差异 0 组 (`directMismatch` 空).
- 3 常量: 基线与当前均为 `LANG_NAME` 27 键 (zh,en,ja,ko,fr,de,es,pt,ru,it,chi,zho,eng,jpn,kor,fre,fra,ger,deu,spa,por,rus,ita,chs,cht,zhs,zht), `ZH_HANS_RE` source `简|chs|(^|[^a-z])sc([^a-z]|$)|gbk|gb2312|gb18030` flags `i`, `ZH_HANT_RE` source `繁|cht|(^|[^a-z])tc([^a-z]|$)|big5` flags `i`; 串联 JSON + 正则 source/flags 的 SHA-256 两侧均为 `84D471553AFC0177833720CE8384E47835D4B39660BA92957586AD760696E30A`, 与内嵌一致.
- 抽样输出 `[实测]`: `subLabel(...)` = `[1] 中文(简) · PGS`; `audioLabelOf(...)` = `[1] 中文 国语 AC-3 5.1 默认`; `pickInitialAudio([{codec:'a'},{codec:'',def:true}])` = 0; `pickInitialAudio([{codec:'a'},{codec:'a',def:true}])` = 1. 与报告一致.

### 4.2 编译, 纯度, 接线 `[实测]`

- `analyze(html).script` (908940 字符) 经 `new vm.Script(..., {filename:'index-main.js'})` 编译通过.
- `tokenize(util)` 标识符统计: `SP` 0, `document` 0, `window` 0, `fetch` 0, `localStorage` 0, `sessionStorage` 0, `location` 0, `history` 0. 迁出区块单独 tokenize 同样 8 个全 0; util 全文 `\besc\(` 0.
- 接线: `<script src="/sp-util.js"></script>` 出现 1 次, 位于最后一个 `<script>` 之前 (字符偏移 48964 < 49001).

## 5 回归复跑 `[实测]`

| 命令 | 退出码 | 实测结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 通过 292, 失败 0 |
| `node test/syncaliascheck.mjs` | 0 | 通过 58, 失败 0 |
| `node test/syncgatecheck.mjs` | 0 | 通过 31, 失败 0 |
| `node test/syncwiringcheck.mjs` | 0 | 通过 40, 失败 0 |
| `node test/partlint.mjs` | 0 | 3 项通过, 0 处违规; 顶层 let 122 |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 首次 437 文件, 零全角; 写入本 verdict.md 后复核 438 文件, 零全角 |
| `node test/commentlint.mjs` | 1 | 116 文件, 注释 856416 字符, 违规 5 处, 在基线 32 内; 均为既有位置, 非 T-22 新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 通过 36, 失败 0 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 |
| `node test/gracetailcheck.mjs` | 0 | 通过 33 / 失败 0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node --check server.js` | 0 | 通过 |
| `node --check public/sp-util.js` 与 5 个改动脚本 | 0 | 全部通过 |

测试运行说明: `synclive` (UPORT=18796, CDP 19340/19341), `gracetailcheck` (GTPORT=18813, GT_CDP=19361), `logpoll` (LPORT=18899, LP_CDP_PORT=19349), `selftest.js` (SELFTEST_CDP_PORT=19371, 独立 TEMP 指向 `%TEMP%\v29\selftemp`) 均改用非默认端口/隔离目录. `docacheck` 使用自带临时目录, 端口 8806 未被占用. 各测试退出后无残留监听端口与 Chrome 进程; 仅 8787 (PID 10724) 与既有 node PID 10724 / 16420 存活.

## 6 隔离与不越界 `[实测]`

- HEAD 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git status --porcelain` 有 146 条目 (工作区本已包含其它任务未提交改动), 无新 commit.
- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; 在验收开始, 各测试后与结束时均复核一致.
- 真实 `logs/server.out.log` 在验收期间由既有进程从约 166418 字节增长到 172214 字节 (报告已声明该文件可能由 PID 16420 轮询增长, 仅观察); `server.err.log` 0, `server.diag.log` 175266, `tray.log` 131897, 验收前后未变.
- `config/` 8 个文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 字节数, SHA-256 与 MANIFEST 8/8 一致, mtime 也与 MANIFEST 一致.
- PID 10724 与 16420 验收全程存活, 起始时间未变.
- `test-manual/` 无 T-22 新增或被本次修改的文件 (按名称与 mtime 检查).
- `backup/rollback-T-20261216-22/`: 12 快照 + MANIFEST 齐全并逐个校验通过.
- 未执行 git add / commit / push; 未写入真实 logs / config; 未重启或停止真实服务.

## 7 阻断项

无阻断项.

## 8 非阻断观察

1. `[实测]` 用例组数文档失准: `docs/work/T-20261216-22/report.md` 第 36 行与 `docs/current/ARCHITECTURE.md` 第 89 行写 "11 函数 185 组", 但 `P4_CASES` 实际合计为 12+6+7+36+20+30+24+9+7+12+12 = 175 组 (report.md 第 57 行也与之一致地写 175). 建议将 185 改为 175 或明确 185 的口径. 不影响产品代码, 基线, 测试结果. 另 report.md 第 57 行 "加上前几片已有的 106 组, sputilcheck 合计 281 组用例" 与 sputilcheck 实际 292 条断言口径不同, 易误读; 建议统一用词为 "断言条数" 或直接引用 292/0.
2. `[实测]` 文件头行数表述: report.md 称 "头部说明 7 行 -> 11 行". 实际为注释头 7 行 -> 10 行, `'use strict';` 由第 8 行移到第 11 行, 正文首行由第 10 行移到第 13 行. 可表述为 "注释头 7 -> 10 行, use strict 第 8 -> 11 行".
3. `[实测]` 已存在的全仓状态: `git status` 显示大量其它任务的未提交改动, 与本任务无关; 本验收不据此判断 T-22 改动越界, 只确认 T-22 允许范围内各文件的差异与报告一致.
4. `[实测]` `commentlint` 退出码 1 是既存基线内的 5 处违规 (index.html 两处注释含间隔号, measure-q1 与 setcheck 既有条目), 无新增; 不属于 T-22 缺陷. `fwlint` 首次运行扫描 437 文件 (报告为 435, 差异来自 T-22 前后新增/可见文件数量, 均零全角).
5. `[实测]` 本 verdict.md 写入后复核: `node test/fwlint.mjs` 退出码 0, 438 文件零全角; 文件内 U+3001 及常见全角标点 0 处, 文件大小 17599 字节.
6. `[推断]` 本轮未复跑非 `--only=doc` 的浏览器全量组和真机项, 但任务包要求的 16 项测试与 selftest 均已覆盖, 且未发现行为回归.

## 9 结论

PASS-WITH-NOTES. 产品代码改动面与报告逐字节吻合, 迁出区块原样保留, 行为基线 11/11 函数与 3 常量一致, 661 函数归属复算一致, 所有指定回归实测通过, 隔离状态保持. 仅有非阻断文档数字与措辞问题 (第 8 节第 1, 2 条), 不影响验收通过.
