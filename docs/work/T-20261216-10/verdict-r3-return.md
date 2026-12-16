# T-20261216-10 第三轮独立验收结论

结论: RETURN (退回修正后再验收)

验收对象: `docs/decisions/D-20261216-02-frontend-state-ownership.md` (第三轮修订版, 539 行)

验收日期: 2026-12-16

验收方式: 只读复核. 用 `%TEMP%\verify-14-k7m2\` 下的独立脚本从当前 `public/index.html` 重新词法切分并重算全部指定数字; 未修改设计文档, brief, report, status, 产品文件, 测试或配置. 临时目录交付前删除.

复核基线: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `public/index.html` 1350647 字节, 22324 行, 非空 21279 行, 主脚本 857-22320 行; 独立 token 流 137900 个, 与 `tools/dev/parts.mjs` 的 `tokenize()` 类型和值逐个相同; 顶层 function 声明 711 个, 与 `public/parts.json` 的 711 键一一对应 (文件独有 0, json 独有 0), counts `{home:74, set:352, both:285}`; `SP` 字面量求值 23 键, `sync` 14 键. [实测]

## 一. 第二轮阻断 N1 / N2 逐项核对

### N1 引用闭包

自算口径: 对 711 个顶层 `function` 声明名求闭包; 边 = 函数体内非属性位置 (前一 token 不是 `.` 或 `?.`) 出现任一顶层名 (调用与值传递都算); 迭代展开; 成员数含自身; 脏 = 出现口径 A 的 14 类标识符 (document, querySelector, querySelectorAll, getElementById, $, SP, state, localStorage, sessionStorage, fetch, window, history, location, DIR, 均要求非属性位置) 或出现紧跟 `.`/`?.` 的 51 项 DOM 属性之一. [实测]

| 候选 | 文档闭包 成员/脏 | 自算闭包 成员/脏 | 结果 |
| --- | --- | --- | --- |
| `spCapPanel` | 12 / 4 | 12 / 4 | 一致 [实测] |
| `spIdxHtml` | 8 / 4 | 8 / 4 | 一致 [实测] |
| `spEvPanelBody` | 2 / 1 | 2 / 1 | 一致 [实测] |
| `showViewerRefused` | 63 / 34 | 63 / 34 | 一致 [实测] |
| `prettyName` | 1 / 0 | 1 / 0 | 一致 [实测] |
| `spFsBar` | 2 / 0 | 2 / 0 | 一致 [实测] |
| `spSeg` | 7 / 3 | 7 / 3 | 一致 [实测] |
| `spAddGridHtml` | 4 / 2 | 4 / 2 | 一致 [实测] |
| `showViewerCancelled` | 63 / 34 | 63 / 34 | 一致 [实测] |
| `spAddListHtml` | 4 / 2 | 4 / 2 | 一致 [实测] |
| `spPushTrail` | 7 / 3 | 7 / 3 | 一致 [实测] |
| `spPermAsk` | 7 / 4 | 7 / 4 | 一致 [实测] |
| `spCacheAgo` | 1 / 0 | 1 / 0 | 一致 [实测] |
| `closeAllMenus` | 8 / 7 | 8 / 7 | 一致 [实测] |
| `extSubLabels` | 2 / 0 | 2 / 0 | 一致 [实测] |

- 15 行逐项一致, 含上轮的两处修正: `spPushTrail` 7 成员 3 脏 (spFrame, spCurIdx, spFrameUrl), `spPermAsk` 7 成员 4 脏 (spDialog, spFrame, spFrameUrl, spCurIdx); `closeAllMenus` 8 成员 7 脏 (7 个被调函数均为 DOM 属性命中). 4 个闭包干净候选 `prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels` 成立; 其余 11 个闭包含脏成员. [实测]
- 全局: 任意非属性引用为边 (仅 function 声明) 时, 208 池闭包干净 130 (脏 78), 303 池干净 180. 边只认 `name(` 调用时, 208 池干净 131, 303 池干净 182. 所以文档 2.3 的 "约 130 个 (verifier-13 算 131, 本脚本算 130)" 两端点均可复现; 文档不再把 132/193 作为当前事实 (132/193 只在 report 52 行的历史表残句里, 见后). [实测]
- 重要限制: 上面 15 行与 130 只当闭包边只跟 711 个顶层 `function` 声明 (不含 `const` 箭头助手) 时才成立. 5.1 新增说明句称 const 箭头助手 "计入闭包列的成员数与脏数", 与此不符, 列为阻断 R3-1. [实测]

### N2 `SP.sync` 3.3 与 `sync` 行

| 子字段 | 文档 w / r | 自算 w / r | 结果 |
| --- | --- | --- | --- |
| `specs` | 1 / 24 | 1 / 24 | 一致 [实测] |
| `gen` | 2 / 8 | 2 / 8 | 一致 [实测] |
| `timer` | 2 / 3 | 2 / 3 | 一致 [实测] |
| `tickMs` | 0 / 1 | 0 / 1 | 一致 [实测] |
| `dedup` | 6 / 1 | 6 / 1 | 一致 [实测] |
| `testFreeze` | 0 / 1 | 0 / 1 | 一致 [实测] |
| `conn` | 2 / 2 | 2 / 2 | 一致 [实测] |
| `connState` | 4 / 0 | 4 / 0 | 一致 [实测] |
| `stopped` | 1 / 2 | 1 / 2 | 一致 [实测] |
| `connSeq` | 2 / 6 | 2 / 6 | 一致 [实测] |
| `retryMs` | 4 / 2 | 4 / 2 | 一致 [实测] |
| `retryTimer` | 3 / 5 | 3 / 5 | 一致 [实测] |
| `renderQ` | 1 / 6 | 1 / 6 | 一致 [实测] |
| `dirtyAt` | 2 / 1 | 2 / 1 | 一致 [实测] |

- 逐行 w 之和 = 1+2+2+0+6+0+2+4+1+2+4+3+1+2 = 30; r 之和 = 24+8+3+1+1+1+2+0+2+6+2+5+6+1 = 62; 合计 92 = 30 写 + 62 读. 文档 236 行与 480 行的 "合计 w=30, r=62" 与 "93 = 30 + 62 + 1" 已通顺, 写点表逐行与 token 结果一致 (含 `connSeq` 的 spSyncDisconnect(1) 与 spSyncConnect(1), `dirtyAt` 的 spSyncMarkDirty(1) 与 spSyncClearAllDirty(1), `retryMs` 的 spSyncAuthLeave(1) 与 spSyncConnect(3)). [实测]
- 3.1 的 `sync` 行: r=93, w=0 成立. 92 次 `SP.sync.<子字段>` 访问按口径计为 sync 读 (子字段赋值计入对应子字段的 w, 不把 sync 标为写), 另有 1 次裸 `SP.sync` 读 (16383 行, `spLoadJobs`), 共 93; 源码中没有 `SP.sync =` 或 `SP.sync++`. [实测]
- 36 个字段 (3.1 的 23 + 3.2 的 13) r/w 逐格自算全部与文档表一致 (唯一文本差异是 `sec` 写方标签: 文档写 "(顶层代码) (2)", 自算归属 "(top)" 2 次, 语义相同). 合计 r=752, w=88, 总数 840, 与 2.4 的 36 项降序表逐项相等. `sec` w=3 = 顶层代码 22252 / 22254 行各 1 + spApplySec (17508) 1. `admUnit` r=5 w=1, 写方 panelChan(1). [实测]
- 清零上轮 N2 的两个残留: 文档当前无 "r 66" (字符 "66" 只作为行号 9660 / 14466 的一部分出现, 无 r=66 断言); "3.3 只统计直接读写" 的表述与 93 = 30 + 62 + 1 一致. 结论: N2 已消除. [实测]

## 二. 第二轮建议 S1-S4 逐项

| 建议 | 核对结果 | 证据强度 |
| --- | --- | --- |
| S1 属性表 51 个 | 已消除. 2.3 行 90 属性表实际列 51 个标识符 (`innerHTML` 到 `setPointerCapture`); 同行另提 "`o.src` 不在表内" 是排除示例, 扫描该行全部 `.name` 得 52 个含这个排除示例, 表本身为 51. 9.3 行 488 写 "那 51 个标识符", report 44/52 写 51, 一致. 用这 51 项自算: 303 中命中 95 个, B = 208; 208 中直接出现 `querySelector`/`querySelectorAll` token 的函数 0 个; 208 的行数分布 <=10: 161, 11-30: 41, >30: 6 (名单一致). | [实测] |
| S2 5.1 直接调用列口径说明 | 说明句已加入 5.1 表前段; 6 个行号与声明形态核对全部正确: `spEsc` 8885 `const spEsc = (s) =>`, `spPickHtml` 12019 `const spPickHtml = () =>`, `setOpen` 7625, `entryOpen` 21096, `viewOpen` 21499, `sortOpen` 21598 均为 `const ... = () => ...` 箭头. 直接调用列确实只含顶层 `function` 声明: 自算 15 行 `name(` 非属性调用 (仅 function 声明) 与文档逐行一致; 候选体内的箭头调用另有 `spIdxHtml` 调 spEsc, `spEvPanelBody` 调 spEsc, `spSeg` 调 spEsc, `spAddGridHtml`/`spAddListHtml` 调 spEsc 与 spPickHtml, `spPermAsk` 调 spEsc, `closeAllMenus` 调 entryOpen/sortOpen/viewOpen/setOpen. 但说明句后半 "但它们计入 '闭包' 列的成员数与脏数" 与表格和 130 不符, 见阻断 R3-1. | [实测 / 读码] |
| S3 ARCHITECTURE 第 7 节 | 已消除. `docs/current/ARCHITECTURE.md` 第 89 行写 "总线段内 4 个直接触达 DOM (10 行, 15 次匹配), 其余 28 个零触达, 另有 1 个 `spSyncSecTitles` (17444 行, 7 处 DOM) 在总线段外". 自算: 8940-9820 行内 10 行 15 次 (document. 7, querySelector(All) 7, getElementById 1, `$(` 0); spSync* 顶层函数 33 个, 直接含 DOM 标识符 token 的 5 个 = 4 个段内 (9102, 9134, 9189, 9202) + spSyncSecTitles (17444-17458, 15 行, 6 行内 7 次: 17446 两次, 17447, 17449, 17450, 17452, 17453). 4+28+1=33 成立; 8940-9820 内完整函数体 30 个 (起点落在 8947-9806 的 31 个中 spSyncRegisterSpecs 9806-10068 超出, 263 行). | [实测 / 读码] |
| S4 report 残句与 2c 记录 | 主体已消除. report 46 行 `admUnit` 已改为总数 6 (r=5, w=1); report 135 行 "未做事项" 已改为 "引用闭包已做过一轮, 但总量不稳定 (130 vs 131); 只在 15 个候选上逐项采信, 其余 193 个候选的闭包筛选留给实现任务第一步" (193 = 208 - 15, 数字正确); report 87-98 行有 "## 2c. verifier-13 (第二轮) 的 2 项新阻断与 4 条建议" 一节, 记录 N1/N2/S1-S4 与修订. 残留小项见 R3-S2 与 R3-S3. | [读码 / 实测] |

## 三. 整体自洽抽查

| 检查项 | 自算值 | 与文档对照 | 证据强度 |
| --- | --- | --- | --- |
| 文件形态 | 1350647 字节, 22324 行, 非空 21279, `<script>` 起于 41 与 857 行, 主脚本闭于 22320, 22321 为 `</script>`, 顶层声明 1029 (const 198, let 121, function 646, async function 64) | 一致 | [实测] |
| `SET_DOC` | 全文 21 行: 定义 1 (865), 分支 17, 注释 3 (7075, 7347, 21723); 17 个分支 = `if (SET_DOC)` 9 (6992, 7305, 7333, 8189, 9738, 20849, 20936, 21693, 22245) + `if (!SET_DOC)` 4 (8163, 8188, 10055, 22212) + 混合 4 (7169, 7977, 20872, 20890). 5.3 清单 17 行逐个命中 | 一致 | [实测] |
| 2.2 触达 token | 主脚本 document 234, $ 274, querySelector 148, querySelectorAll 62, getElementById 40, createElement 49, addEventListener 150, fetch 51, localStorage 53, sessionStorage 37, window 56; 出现五类之一 (document/$/querySelector/querySelectorAll/getElementById) 的函数 209, 函数体内 document 197, $ 177 (合计 374), querySelector 144, querySelectorAll 59, getElementById 38 | 一致 | [实测] |
| 2.3 口径 A | 纯 303, 触达 408; 触发原因 (可重叠) SP 218, DOM 类 168, state 51, 存储 47, history/location 22, fetch 21, window 20, DIR 18; 303 中命中 DOM 属性 95, 303-95=208; 208 行数 161/41/6, 名单 spCapPanel 104, spIdxHtml 54, spEvPanelBody 54, showViewerRefused 47, prettyName 31, spFsBar 31 | 一致 | [实测] |
| 2.4 SP 36 字段 | 23 声明 + 13 动态; 36 项 token 总数 840, 降序表 (cfg 138 ... selAnchor 1) 逐项一致; 前版 21/15 未作为当前事实出现 | 一致 | [实测] |
| 2.5 IIFE | 全文 `})();` 12 处: 82, 1046, 1132, 7982, 8017, 8429, 8768, 9359, 14769, 19422, 21878, 22320; 起止行与文档表 12 行一致 (含 9359 在 spSyncRun 体内, 22320 init); `}())` 0 处 | 一致 | [实测] |
| 4.3 与 5.2 | 10 行 15 次; 4+28+1=33; 段内完整 30 个; spSyncRegisterSpecs 9806-10068 共 263 行 | 一致 | [实测] |
| 5.1 行数行范围 | 15 个候选的行数与起止行 (如 showViewerRefused 47 行 3865-3911, closeAllMenus 20 行 21672-21691) | 15/15 一致 | [实测] |
| 第 6 节批次 A 总量表述 | "闭包干净 (约 130 个, 以实现任务重算为准)" 与 2.3/5.1/9.3 的约 130 一致 | 一致 | [读码] |
| 9.3 复算说明 | 303/408, 95, 208, 161/41/6, 51, 约 130, 840, 30/62/93 与正文一致; 旧值 280/302/213/96 只作废说明出现 | 一致 | [实测] |

## 四. 新发现

### 阻断 (1 项)

R3-1. 5.1 新增的 S2 口径句称 const 箭头助手计入闭包成员数与脏数, 但同节表格 15 行与 208 池 "约 130" 都只在闭包不含 const 箭头助手时成立, 口径与数字前后矛盾. [实测]

- 文档 338 行 (5.1) 写: 以 `const name = (...) => ...` / `const name = function` 声明的助手 (列了 `spEsc` 8885, `spPickHtml` 12019, `entryOpen` 21096, `sortOpen` 21598, `setOpen` 7625, `viewOpen` 21499) "即使被裸调也不列入该列 ... 但它们计入 '闭包' 列的成员数与脏数". 文档 2.3 行 94 的闭包定义是 "以函数体内对任一顶层函数名的任何非属性引用为边".
- 按这句把 const 箭头助手 (含 `$` 860, `esc` 等 25 个顶层函数值) 也作为闭包节点重算, 15 行中 10 行与文档不符:
  - 成员数变化: `spCapPanel` 12 -> 13 (增 spEsc), `spIdxHtml` 8 -> 9 (增 spEsc), `spEvPanelBody` 2 -> 3 (增 spEsc), `spSeg` 7 -> 8 (增 spEsc), `spAddGridHtml` 4 -> 6 (增 spPickHtml, spEsc), `spAddListHtml` 4 -> 6 (增 spPickHtml, spEsc).
  - 成员数与脏数都变化: `showViewerRefused` 63/34 -> 65/35 (增 $ 脏, esc 纯), `showViewerCancelled` 63/34 -> 65/35, `spPermAsk` 7/4 -> 9/5 (增 spEsc, $ 脏), `closeAllMenus` 8/7 -> 13/12 (增 entryOpen, sortOpen, viewOpen, setOpen, moreOpen, 均因 `.hidden` 等 DOM 属性为脏).
  - 不变的 5 行: `prettyName` 1/0, `spFsBar` 2/0, `spPushTrail` 7/3, `spCacheAgo` 1/0, `extSubLabels` 2/0.
- 池级也矛盾: 208 池闭包干净按 "含箭头" 口径为 127 (不是 130); 303 池为 172 (按仅 function 声明任意引用边是 180, 按仅调用边是 182). 所以 2.3 行 96 的 "131 对 130 属边缘定义" 若把 S2 句当规则, 还缺 127 这一支.
- 具体可查的最小反例: `spIdxHtml` 9660-9713, 体内 9687, 9695, 9699, 9704 行四处 `spEsc(...)`; `spEsc` 是 8885 行 `const spEsc = (s) =>`, 文档 S2 句点名它计入闭包; 表格 343 行却写 8 成员, 其中无 spEsc; 加入即 9. 另 `closeAllMenus` 21683, 21687, 21688, 21689 行调 `entryOpen()`, `sortOpen()`, `viewOpen()`, `setOpen()` 四个 const 箭头, 表格仍写 8 成员 7 脏, 与 "计入闭包" 不符.
- 影响: 设计文档第 5.1 节的闭包列是其 "闭包是否干净" 判据的可复算证据; 按文档当前写明口径无法复现表格任何一行含箭头调用者的成员数. 修正方式二选一: (a) 删除 "但它们计入 '闭包' 列的成员数与脏数", 改为 "本表闭包列只按顶层 function 声明求边, 不含 const 箭头助手; 含箭头时 10 行成员数会变, 见修正说明", 并同步 2.3 把 "顶层函数名" 限定为 711 个 function 声明; 或 (b) 按含箭头口径重算 15 行与 208/303 池值并全文替换. 两种都能消除矛盾; 4 个干净候选与 11 个不宜先动的结论在两种口径下都不变.

### 建议 (3 项)

R3-S1. 2.3 行 96 对 131 与 130 差异的归因不实. [实测 / 读码] 自算: 仅认 `name(` 调用边时 208 池干净 131; 任意非属性引用边时 130. 唯一的翻转函数是 `spViewMenuRestoreFocus` (11786-11794, 自身无直接调用, 但 11790 行把 `spFocusBackTry` 作为值传给 `requestAnimationFrame`); 该成员 dirty (spFocusBackTry 用 `document.querySelector`, `document.activeElement`, `$`, `b.focus()` 等). `spFrameUrl` (8203-8205, 只触达 location, 脏) 在 `spFrame` 内是 8234 行直接调用 `spFrameUrl()`, 所以调用边与任意引用边两种闭包都已含它, 不是 130 与 131 的差因. 建议把 "差异来自 spFrameUrl 这类以值传递的引用是否被算作边" 改为 "差异来自 spViewMenuRestoreFocus 把 spFocusBackTry 作回调值传递这一条边 (以及脚本对箭头助手的不同处理)", 并理顺 2.3 行 94 的括号例 (原文 "把 spFrameUrl 放进 history.pushState(..., spFrameUrl()) 之外的传参位置" 语义不通, 实际是 8234 行 `history.pushState(state, '', spFrameUrl())` 的直接调用).

R3-S2. report.md 52 行 (2b 表第 1 行, verifier-12 的处置) 仍写 "新增传递闭包 (132/208 干净, 193/303 干净); 2.3 与 9.3 全部改写", 未标注该组数字已被 verifier-13 的第二轮 N1 推翻. 该行位于历史小节, 但作为处置记录无 "已作废" 标记, 与 report 44 行 "report 102 行 132/193 已作废" 及当前设计文档的约 130 不一致. 建议在该行后补 "(132/193 已于第二轮作废, 见 2c N1)". [读码]

R3-S3. report.md 44 行写 "我的脚本算 130/190" (B/A). 自算 303 池在 "任意非属性引用边" 且脏 = 口径 A 或 DOM 属性时为 180 (仅调用边 182); 只有把脏规则改为忽略 DOM 属性 (仅口径 A 触达) 时才得 190. 也就是说 report 的 190 与 130 不是同一脏规则下的一对数. 设计文档本身没有写 190, 只影响 report 记录一致性; 建议改为 130/180 或注明 190 的规则. [实测]

## 五. 测试复跑表

| 命令 | 结果 | 退出码 | 耗时 | 证据强度 |
| --- | --- | --- | --- | --- |
| `node test/fwlint.mjs` (写 verdict 前) | `[ok] fwlint 366 文件, 零全角` | 0 | 小于 1s | [实测] |
| `node test/runall.mjs --only=doc` | 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint); SUMMARY 6/6 通过, 总耗时 4.2s; 日志 `%TEMP%\lanshelf-check\check-2026-12-15T23-29-42.log` | 0 | 4.2s (套件自报) | [实测] |
| `node test/commentlint.mjs` | 扫描 111 个文件, 注释 848,878 字符, 违规 5 处 (基线 32); 单独运行 exit 1, 组内按基线判绿 | 1 | 3.6s | [实测] |
| 写 verdict 后 `node test/fwlint.mjs` | 见验收者声明 | - | - | [实测] |

commentlint 的 5 处均为既有项: `public/index.html` 12374 行 3 处, 12913 行 4 处 (全角中点), `test/measure-q1.mjs` 第 1 行两类, `test/setcheck.mjs` 4361 行 1 处; 设计文档与 report 不在违规清单内. [实测]

### 产品文件与基线核对

| 项 | 自算值 | 结果 |
| --- | --- | --- |
| HEAD | `31a868ac8de8fe072814944dac3ad7edd1f47d76` | 与基线一致 [实测] |
| `public/index.html` | 1350647 字节, mtime 2026-12-14T17:14:36Z | 仍为 12-14 [实测] |
| `public/app.css` | 402591 字节, mtime 2026-12-14T17:15:03Z | 仍为 12-14 [实测] |
| `public/parts.json` | 19835 字节, mtime 2026-12-14T23:53:44Z | 仍为 12-14 [实测] |
| `tools/dev/parts.mjs` | 14225 字节, mtime 2026-12-14T23:50:30Z | 仍为 12-14 [实测] |
| `server.js` / `tray.ps1` / `tray-supervisor.ps1` | mtime 2026-12-15T21:25:22Z / 21:30:07Z / 21:29:51Z | 早于本任务窗口, 属前序任务 [实测] |
| 仓库根 | 无多余文件; 仅原 .git, backup, config, docs, logs, public, src, test, test-manual, tools 与既有根文件 | 无新增 [实测] |
| `git status --porcelain` | 与前两轮相同的既有 M 项, `?? docs/`, `?? src/` 与既有未跟踪测试/脚本; 本验收只读查看, 未暂存未提交未还原 | 只读 [实测] |

## 六. 未覆盖范围

- 未运行浏览器组 (check:ui, e2e, synclive 等), 未运行默认全量, 未启动或调用真实托盘, 未运行 `启动托盘.vbs`.
- 未杀, 未重启, 未向 PID 10724 与 16420 发送任何信号; 未写入真实 `config/`, `logs/` 或缓存; 未执行 git 写操作.
- 未验证批次 A/B/C 迁移后的运行时等价性; 未逐个人工确认 4 个干净候选的运行时语义或返回值契约.
- 未逐条重审第 4 节依赖图每个业务节点, 第 6 节每项回滚与测试描述的可执行性, 第 7 节除 `renderSubMenu` 外每项描述; 未核对第 7 节 `renderSubMenu` 13 个助手的逐名计数 (沿用上轮结论, 本轮重点为第二轮的 N1/N2 与 S1-S4 及新增矛盾).
- 未核对 2.4 的 13 个动态属性每一个运行时挂载点, 只核对 token 计数与名称集合; 未核对 `SEC_CONTAINERS` / `SEC_RENDER` / `SP_SECS` 的每个键值, 只确认所在行 9082 / 9065 / 17417 与标题数字.
- 未重跑旧版脚本 `ls-inv-7f5e5582` 内的任何文件 (只读目录列表确认仍存在).

## 七. 与 report.md 的差异汇总

- report 46 行 `admUnit` 6 (r=5, w=1) 与自算一致; report 135 行闭包已做过一轮但总量不稳定的表述与设计文档约 130 的定位一致; report 87-98 行 2c 节完整记录第二轮 RETURN 与修订. [实测 / 读码]
- report 52 行仍把第一轮处置写成 132/208 与 193/303 干净, 未标注作废, 同 R3-S2. [读码]
- report 44 行 "我的脚本算 130/190" 的 190 只在忽略 DOM 属性的脏规则下成立, 同规则下 303 池应为 180, 同 R3-S3. [实测]
- report 44/52 的 "51 个属性", report 93/94/95/98 的 N1/N2/S1/S4 记录, report 54/57 的调用面与 IIFE 记录, report 61 的 36 字段 840, report 65 的 4+28+1 与 263 行, report 73 的产品 mtime 与本次实测一致. [实测 / 读码]
- report 未记录本轮新发现的 R3-1 (S2 句与表格口径矛盾) 与 R3-S1 (131 对 130 的归因): 这两项是第三轮修订新引入或遗留, 报告尚未涉及. [实测]
- report 77 与 90 行的 fwlint 364 文件与本轮复跑 366 文件的差 2 可由本轮脚本无仓库文件写入, verdict-r2-return.md 备份与 report 时点之间落盘的文档解释; report 已注明以当次输出为准, 不作缺陷. [实测 / 推断]

## 八. 验收者声明

- 本次验收只读. 唯一写入的仓库文件是 `docs/work/T-20261216-10/verdict.md`. 覆盖前已确认它与 `verdict-r2-return.md` 字节相同 (SHA-256 均为 `CA9B8442EAE231195404D5813E083270ED2960B75D827CE8C3ADFA3D8D480822`), 未改动 `verdict-r1-return.md` (SHA-256 `13DAC202AECE0E4105B21C766AA4049A55A8A1BC740B43539F6F3DA153F562A3`) 与 `verdict-r2-return.md`. 未修改设计文档, brief, report, status, 产品文件, 测试, 配置或后端文件.
- 未在仓库根或任何仓库目录创建临时文件. 独立脚本只放在 `%TEMP%\verify-14-k7m2\`, 交付前删除; `runall --only=doc` 自带日志位于 `%TEMP%\lanshelf-check\`, 属测试框架行为.
- 未执行 git add / commit / push / checkout / stash / restore; 未启动真实托盘或 `启动托盘.vbs`; 未触碰 PID 10724 与 16420; 未写真实 config, logs 或缓存.
- 证据强度: `[实测]` 为本次脚本或命令实际执行结果; `[读码]` 为只读当前源码或文档; `[推断]` 为推导未单独验证; `[文档]` 为转述. 行号以当前 `public/index.html` 与设计文档为准, 属易漂移事实.
- 写后复核: verdict.md 写入后复跑 `node test/fwlint.mjs` 为 `[ok] fwlint 366 文件, 零全角`, exit 0 (首写时抓到 1 处全角顿号, 已在 "与 report.md 的差异汇总" 一行改为 ASCII 逗号后复跑通过); 另用独立 node 脚本扫描全文非 ASCII 且非 CJK 字符, 命中 0 处.
