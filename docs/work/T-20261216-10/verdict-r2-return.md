# T-20261216-10 第二轮独立验收结论

结论: RETURN (退回修正后再验收)

验收对象: `docs/decisions/D-20261216-02-frontend-state-ownership.md` (修订后 12 节设计文档)

验收日期: 2026-12-16

验收方式: 只读复核. 从当前 `public/index.html` 用 `%TEMP%` 下的独立脚本重新词法切分, 重算全部指定数字; 未修改设计文档, brief, report, status, 产品文件, 测试或配置.

复核基线: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `public/index.html` 1350647 字节, 22324 行, 非空行 21279; 主脚本 2 个 `<script>` 起点 41 与 857 行. 独立词法 token 流 137900 个, 与 `tools/dev/parts.mjs` 的 `tokenize()` 类型和值逐个相同. 顶层函数 711 个, 与 `public/parts.json` 的 711 个键一一对应 (文件独有 0, json 独有 0), counts `{home:74, set:352, both:285}`. `SP` 字面量 8787-8864 行, `new Function` 求值 `Object.keys` 得 23 个键, `sync` 子键 14 个. [实测]

## 一. 第一轮 4 项阻断逐项核对

| 第一轮阻断 | 原缺陷是否消除 | 自算值与文档的差 | 证据强度 |
| --- | --- | --- | --- |
| B1 函数纯度口径矛盾 | 原缺陷已消除; 但修订新增的传递闭包数字不可复算, 列为新阻断 N1 | 303/408, 95, 208, 161/41/6, 208 内 querySelector(All) 0 个, `spFsBar` 仅在 208 一侧: 全部一致; 闭包 208 干净 132 vs 自算 131, 303 干净 193 vs 自算 182 | [实测] |
| B2 状态归属表写点与 r/w | 原有写点错误与缺列已消除; 但 3.3 合计 r 与逐行表不符, 列为新阻断 N2 | 36 个字段 r/w 逐格一致; `SP.sync` 14 子字段 r/w 逐格一致; `sync` r=93 w=0; `sec` w=3; 3.3 r 逐行和 62, 文内合计写 66 | [实测] |
| B3 候选调用面与第 7 节 | 调用面与 `renderSubMenu` 理由已修正; 两个候选的闭包脏数仍错, 并入 N1 | 15 个直接调用 (仅顶层函数声明) 全部一致; 闭包成员数 15 个全部一致; 脏数是 13 个一致, 2 个多出 `spFrameUrl`; 4 个干净候选成立 | [实测] |
| B4 IIFE 清单 | 已消除 | 12 处行号, 名称, 范围, 分类全部一致; 无遗漏 | [实测] |

### B1 纯度与闭包自算明细

属性表从当前文档 2.3 节整行逐项复制解析, 得到 51 个去重标识符:

`innerHTML, outerHTML, textContent, innerText, classList, style, dataset, value, checked, hidden, disabled, focus, blur, click, appendChild, removeChild, append, prepend, insertBefore, addEventListener, removeEventListener, scrollTop, scrollTo, scrollIntoView, getBoundingClientRect, offsetWidth, offsetHeight, clientWidth, clientHeight, closest, setAttribute, removeAttribute, getAttribute, querySelector, querySelectorAll, MediaSource, createObjectURL, revokeObjectURL, srcObject, preload, play, pause, currentTime, poster, load, getContext, toDataURL, files, setSelectionRange, select, setPointerCapture`

实际是 51 个, 不是 50 个. 按这 51 个标识符 (仅当前一 token 为 `.`) 与口径 A 的 14 个标识符独立实现:

| 项 | 文档值 | 自算值 | 结果 |
| --- | --- | --- | --- |
| 口径 A 纯 / 触达 | 303 / 408 | 303 / 408 | 一致 [实测] |
| 口径 A 触发原因 | SP 218, DOM 类 168, state 51, 存储 47, history/location 22, fetch 21, window 20, DIR 18 | 218, 168, 51, 47, 22, 21, 20, 18 (window 或 history/location 并集 42) | 一致 [实测] |
| 口径 A 中命中 DOM 属性表的函数 | 95 | 95 | 一致 [实测] |
| 口径 B = 303 - 95 | 208 | 208 | 一致 [实测] |
| B 行数 <=10 / 11-30 / >30 | 161 / 41 / 6 | 161 / 41 / 6 | 一致 [实测] |
| B 中 >30 行名单 | spCapPanel 104, spIdxHtml 54, spEvPanelBody 54, showViewerRefused 47, prettyName 31, spFsBar 31 | 相同 | 一致 [实测] |
| B 中直接使用 querySelector / querySelectorAll 的函数 | 0 | 0 (B 内出现 querySelector/querySelectorAll/getElementById token 的函数共 0) | 一致 [实测] |
| `spFsBar` | 只在 208 一侧 | 31 行, 16824-16854, A 纯, 未命中属性表, B 纯, 不在 95 内 | 一致 [实测] |
| 旧 96 / 213 是否仍作当前事实 | 只应作作废说明 | 仅 2.3 行 90 的 "前版曾..." 与 9.3 行 494-495 的 "前版...作废" 出现, 均历史说明 | 一致 [读码] |
| 闭包干净: 208 中 | 132 | **131** (差 1) | 不一致 [实测] |
| 闭包干净: 303 中 | 193 | **182** (差 11) | 不一致 [实测] |

闭包实现口径: 对每个顶层函数收集体内 "标识符紧跟 `(` 且非 `.`/`?.` 属性调用" 的被调名, 只保留 711 个顶层函数名, 排除自身; 迭代传递展开. 脏成员按任务书定义 = 非口径 B 纯 (即触达口径 A 的 14 类标识符之一, 或函数体内出现紧跟在 `.` 后的 51 个属性之一). 闭包成员数含自身. [实测]

差异定位:

- `spFrameUrl` (8203-8205 行) 体内使用 `location.pathname` 与 `location.search`, 只触达 `location`, 无 DOM 属性命中, 是口径 A 触达函数, 按定义是脏成员. 它被 `spFrame` 调用, `spFrame` 又被 `spPushTrail` 与 `spPermAsk` 调用. 文档的闭包脏成员名单在 `spPushTrail` 与 `spPermAsk` 两行都漏了它, 全局计数也呈现同一偏差. [实测]
- 规则变体对照: 脏 = 口径 A 触达 (忽略 DOM 属性) 时, 自算 B 干净 133, 303 中 192; 在口径 B 脏规则下仅忽略 location-only 脏成员时, B 干净 132 但 303 中 183; 对 14 个口径 A 标识符与是否计入属性脏做全组合枚举, 没有一组同时得到 132 与 193. 文档两个总数来自不同的判定, 不是本文声明规则的稳定结果. [实测]
- 影响面: `132` 出现在文档 2.3 (94, 96 行), 5.1 (336, 356 行), 批次 A (414 行), 9.3 (493 行); `76` 出现在 2.3 与 5.1. report.md 44, 52, 101 行与 status.md 11 行同样记录 132/193. [读码]

### B2 状态归属表自算明细

3.1 与 3.2 共 36 行的 r/w 两列独立解析后全部命中, 0 格不符. 抽样 9 行:

| 字段 | 文档 r/w | 自算 r/w | 结果 |
| --- | --- | --- | --- |
| `cfg` | 131 / 7 | 131 / 7 | 一致 [实测] |
| `admin` | 45 / 6 | 45 / 6 | 一致 [实测] |
| `sec` | 20 / 3 | 20 / 3 | 一致 [实测] |
| `thumb` | 42 / 7 | 42 / 7 | 一致 [实测] |
| `browse` | 91 / 4 | 91 / 4 | 一致 [实测] |
| `acc` | 5 / 9 | 5 / 9 | 一致 [实测] |
| `sync` | 93 / 0 | 93 / 0 | 一致 [实测] |
| `selAnchor` | 0 / 1 | 0 / 1 | 一致 [实测] |
| `inputMode` | 2 / 1 | 2 / 1 | 一致 [实测] |

- 36 行合计 r=752, w=88, 总数 840, 与 2.4 的 36 项逐项相等, 降序排列成立, 36 项无遗漏无多项. [实测]
- 36 行 "写入方 (次数)" 字符串与自算逐函数写次数全部相同; 3.1 的 "读方前 3" 也逐行相同 (`selAnchor` 文档写 `-`, 自算无读方). [实测]
- `sec` w=3 点名验证: `spApplySec` 17508 行 1 次, 顶层代码 `init` 内 22252 与 22254 行各 1 次, 与文档 "(顶层代码) (2), spApplySec (1)" 一致. [实测]
- `SP.sync` r=93 w=0 验证: 主脚本中 `SP.sync` 紧接 `.子字段` 的访问 92 次 (62 读 + 30 写), 另有 1 次裸 `SP.sync` 读在 16383 行, 合计 93; 没有任何 `SP.sync =` 或 `SP.sync++` 类写, 且按 3.1 声明的 "`SP.sync.xxx` 子访问只计 `sync` 的读" 规则, 子字段赋值不计 `sync` 写. 该规则写在 3.1 口径段 (165 行), 口径说明清楚, 自算可复现. [实测 / 读码]
- 注释不误计已验证: 10534 行注释 `SP.cfg --` 与 17840 行注释 `SP.adm =` 不进 token 流. `cfg` 实际写 7 次, `adm` 实际写 3 次, 与文档一致; 若按文本规则会误得 8 与 4. [实测]

3.3 的 14 个子字段逐项独立计算, w 与 r 两列全部与表格一致:

| 子字段 | 文档 w / r | 自算 w / r | 自算写入函数 (次数) | 结果 |
| --- | --- | --- | --- | --- |
| `specs` | 1 / 24 | 1 / 24 | spSyncReg (1) | 一致 [实测] |
| `gen` | 2 / 8 | 2 / 8 | spSyncLeave (1), spSyncStop (1) | 一致 [实测] |
| `timer` | 2 / 3 | 2 / 3 | spSyncStart (1), spSyncStop (1) | 一致 [实测] |
| `tickMs` | 0 / 1 | 0 / 1 | 无写 | 一致 [实测] |
| `dedup` | 6 / 1 | 6 / 1 | spSyncTick, spSyncKick, spSyncRestart, spSyncStop, spSyncCatchUp, spSyncInvalidate 各 1 | 一致 [实测] |
| `testFreeze` | 0 / 1 | 0 / 1 | 无写 | 一致 [实测] |
| `conn` | 2 / 2 | 2 / 2 | spSyncDisconnect (1), spSyncConnect (1) | 一致 [实测] |
| `connState` | 4 / 0 | 4 / 0 | spSyncDisconnect (1), spSyncConnect (3) | 一致 [实测] |
| `stopped` | 1 / 2 | 1 / 2 | spSyncConnect (1) | 一致 [实测] |
| `connSeq` | 2 / 6 | 2 / 6 | spSyncDisconnect (1), spSyncConnect (1) | 一致 [实测] |
| `retryMs` | 4 / 2 | 4 / 2 | spSyncAuthLeave (1), spSyncConnect (3) | 一致 [实测] |
| `retryTimer` | 3 / 5 | 3 / 5 | spSyncDisconnect (1), spSyncScheduleRetry (2) | 一致 [实测] |
| `renderQ` | 1 / 6 | 1 / 6 | spSyncRenderQueue (1) | 一致 [实测] |
| `dirtyAt` | 2 / 1 | 2 / 1 | spSyncMarkDirty (1), spSyncClearAllDirty (1) | 一致 [实测] |

- 14 行 w 合计 30, 一致; r 逐行相加 = 24+8+3+1+1+1+2+0+2+6+2+5+6+1 = 62, 自算同为 62. 但文档 234 行写 "合计 w=30, r=66", 9.3 节 478 行写 "w 总计 30, r 66", 两处合计数字与表内逐行值及源码都不符. [实测]
- 234 行解释 "3.3 只统计 `SP.sync.<子字段>` 的少数直接赋值点" 也不准确: 3.3 同时列出并统计了 62 次读与 30 次写, 共 92 次子字段访问; 与 3.1 的 r=93 的关系是 92 + 1 次裸 `SP.sync` 读 (16383 行) = 93, 不是 "只统计少数赋值点". [实测 / 读码]

### B3 候选调用面与第 7 节自算明细

直接调用口径按文档声明: 函数体内 `name(` 形式且非属性调用, 只算 711 个顶层函数声明名, 排除自身. 15 行直接调用列全部一致; 闭包成员数 (含自身) 15 行全部一致; 闭包脏数 13 行一致, 2 行不一致.

| 候选 | 文档直接调用 | 自算直接调用 | 文档闭包 成员/脏 | 自算闭包 成员/脏 | 结果 |
| --- | --- | --- | --- | --- | --- |
| `showViewerRefused` | closeViewer, convertWord, showViewerCard | 相同 | 63 / 34 | 63 / 34 | 一致 [实测] |
| `spPushTrail` | spFrame, spNormDir | 相同 | 7 / 2 (spFrame, spCurIdx) | 7 / **3** (+ spFrameUrl) | 脏数不一致 [实测] |
| `prettyName` | (无) | (无) | 1 / 0 | 1 / 0 | 一致 [实测] |
| `closeAllMenus` | closeEntryMenu, closeMoreMenu, closeSetMenu, closeSortMenu, closeSubMenu, closeViewMenu, subOpen | 相同 | 8 / 7 | 8 / 7 | 一致 [实测] |
| `spCapPanel` | spCapLimitFormula, spNeedNumDisabled, spPermLock, spSeg, spSize | 相同 | 12 / 4 | 12 / 4 (spCapLimitFormula, spIsRemotePage, spPerm, spOwnPerms) | 一致 [实测] |
| `spPermAsk` | spDialog | 相同 | 7 / 3 (spDialog, spFrame, spCurIdx) | 7 / **4** (+ spFrameUrl) | 脏数不一致 [实测] |
| `spIdxHtml` | spCacheAgo, spIsRemotePage, spPerm, spSearchSlot, spSize | 相同 | 8 / 4 | 8 / 4 | 一致 [实测] |
| `spEvPanelBody` | spEvState | 相同 | 2 / 1 | 2 / 1 | 一致 [实测] |
| `spFsBar` | spMoreIcon | 相同 | 2 / 0 | 2 / 0 | 一致 [实测] |
| `spSeg` | spSecDenied, spSegLockAttrs | 相同 | 7 / 3 | 7 / 3 | 一致 [实测] |
| `spAddGridHtml` | spAddCardBits | 相同 | 4 / 2 | 4 / 2 | 一致 [实测] |
| `showViewerCancelled` | closeViewer, convertBarOff, convertWord, showViewerCard | 相同 | 63 / 34 | 63 / 34 | 一致 [实测] |
| `spAddListHtml` | spAddCardBits | 相同 | 4 / 2 | 4 / 2 | 一致 [实测] |
| `spCacheAgo` | (无) | (无) | 1 / 0 | 1 / 0 | 一致 [实测] |
| `extSubLabels` | commonNamePrefix | 相同 | 2 / 0 | 2 / 0 | 一致 [实测] |

逐条核对任务书点名的调用与语义:

- `showViewerRefused`: 直接调用正是 closeViewer, convertWord, showViewerCard 三个, 闭包 63 成员, 34 个脏成员, 名单与文档一致. [实测]
- `spPushTrail`: 直接调用 `spFrame` 与 `spNormDir`. 函数体赋值目标只有局部变量 `t, segs, from, fromN, tN, fn, sep, n, i` (8266-8281 行), 没有修改共享数组. `spFrame` 体使用 `history.state` 与 `history.pushState` (8214, 8222, 8234 行), 是 history 触达; 文档 "风险是 spFrame 触达 history, 不是共享数组" 成立. [实测 / 读码]
- `prettyName`: 无直接调用; 体内读顶层 `const NAME_JUNK` (4446 行声明, 4471 行使用); 闭包 1 成员 0 脏; 文档 "依赖顶层常量 NAME_JUNK" 与 "须连同 NAME_JUNK 搬或改参数" 成立. [实测 / 读码]
- `closeAllMenus`: 7 个直接调用全部命中, 7 个被调函数均因属性位置命中而脏 (closeEntryMenu 有 hidden/getAttribute/setAttribute/focus 等, 其余为 hidden/setAttribute/focus/classList 等), 闭包 8 成员 7 脏. [实测]
- `spCapPanel`: 5 个直接调用全部命中; 闭包 12 成员, 4 脏正是 spCapLimitFormula, spIsRemotePage, spPerm, spOwnPerms. [实测]
- 闭包干净 4 个成立: `prettyName` (1/0), `spFsBar` (2/0, 经 spMoreIcon), `spCacheAgo` (1/0), `extSubLabels` (2/0, 经 commonNamePrefix). 其余 11 个按自算也都有脏成员, "不宜先动" 的结论不变. [实测]
- 第 7 节 `renderSubMenu`: 172 行, 6284-6455 行; 函数体 token 中 `SP` 出现 0 次; 写入 `.innerHTML`, 读全局 `subInfo`/`viewer.*`; 文档改为 "体内 SP 0 次, 耦合 DOM 与模块级全局" 与 token 扫描一致. 直接调用的 13 个助手共 13 个: audioLabelOf, extSubLabels, langHintOfLabel, subCodecName, subFontChanged, subFontText, subLabel, subLangName, subNameSpans, subNudgeText, syncSubScroll, unsupTitleText, unsupWhat, 数量也与文档一致. [实测]
- 注: 上表 "直接调用" 只含顶层 `function` 声明, 未含同为顶层函数值的 `const` 箭头助手 (见建议 S2); 按文档自己声明的 "只算顶层函数 (711 声明)" 口径, 表中 15 行直接调用列可复现. [实测 / 读码]

### B4 IIFE 清单自算明细

全文 (含 head) 字面 `})();` 恰好 12 处, 行号 82, 1046, 1132, 7982, 8017, 8429, 8768, 9359, 14769, 19422, 21878, 22320, 无遗漏. 另查 `}())` 形态 0 处, `})()` 后不带分号 0 处, 其它 `})(` 行 0 处. [实测]

| # | 闭合行 | 文档范围 | 自算起止 | 名称 / 形态 | 分类 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 82 | 42-82 | 42-82 | head `(() => {`, 写 `window.__fbTheme` (60 行) | head 主题 IIFE | 一致 [实测] |
| 2 | 1046 | 1040-1046 | 1040-1046 | `const WEBP_OK = (() => {` | const 赋值 | 一致 [实测] |
| 3 | 1132 | 1127-1132 | 1127-1132 | `const THUMB_NO_IMG = (() => {` | const 赋值 | 一致 [实测] |
| 4 | 7982 | 7972-7982 | 7972-7982 | `(function bindGuardContinuity() {` | 独立语句 | 一致 [实测] |
| 5 | 8017 | 7999-8017 | 7999-8017 | `(function bindMultiIntercept() {` | 独立语句 | 一致 [实测] |
| 6 | 8429 | 8419-8429 | 8419-8429 | `const cueStyle = (() => {` | const 赋值 | 一致 [实测] |
| 7 | 8768 | 8614-8768 | 8614-8768 | `const FBC = (function () {` | const 赋值 | 一致 [实测] |
| 8 | 9359 | 9318-9359 | 9318-9359 | `const task = (async () => {`, 在 `spSyncRun` 体内 | 函数内 1 个 | 一致 [实测] |
| 9 | 14769 | 14636-14769 | 14636-14769 | `(function () {` 匿名 | 独立语句 | 一致 [实测] |
| 10 | 19422 | 19000-19422 | 19000-19422 | `(function spWire() {` | 独立语句 | 一致 [实测] |
| 11 | 21878 | 21855-21878 | 21855-21878 | `(() => {` 触摸按压样式 | 独立语句 | 一致 [实测] |
| 12 | 22320 | 22206-22320 | 22206-22320 | `(async function init() {` | 独立语句 | 一致 [实测] |

分类合计: 独立语句 6 个 (第 4, 5, 9, 10, 11, 12) + `const` 赋值 4 个 (第 2, 3, 6, 7) + head 1 个 (第 1) + 函数内 1 个 (第 8, `task` 在 `spSyncRun` 内) = 12. 文档 "只有两个 IIFE" 与 "只有两个顶层" 的旧表述只作为 "前版写..., 不实" 出现, 未作为当前事实残留. [实测 / 读码]

## 二. 第一轮 6 项建议逐项核对

| 建议 | 是否采纳 | 自算与说明 | 证据强度 |
| --- | --- | --- | --- |
| 1 D 项余量数字 | 已采纳 | 33 个 `spSync*` = 4 个总线内触达 DOM + 28 个其余零触达 + 1 个 `spSyncSecTitles`; 8940-9820 内完整函数体 30 个; 区间内起点 31 个; `spSyncRegisterSpecs` 9806-10068 共 263 行; 文档 4.3, 5.2 与 report 57 行均已改对 | [实测] |
| 2 `SET_DOC` 分类与 5.3 清单 | 已采纳 | 全文原文出现 21 次; token 出现 18 次 = 定义 1 (865 行) + 分支 17; 注释 3 处恰为 7075, 7347, 21723 行. 17 分支: `if (SET_DOC)` 9 个 (6992, 7305, 7333, 8189, 9738, 20849, 20936, 21693, 22245), `if (!SET_DOC)` 4 个 (8163, 8188, 10055, 22212), 混合 4 个 (7169, 7977, 20872, 20890). 5.3 清单 17 行含 20872 行 | [实测] |
| 3 2.2 改词法口径 | 已采纳 | 主脚本 token 计数 document 234, $ 274, querySelector 148, querySelectorAll 62, getElementById 40, createElement 49, addEventListener 150, fetch 51, localStorage 53, sessionStorage 37, window 56, 全部一致; 函数体内 document 197, $ 177, 合计 374, querySelector 144, querySelectorAll 59, getElementById 38, 全部一致; 出现五类 DOM 标识符之一的函数 209 个; 当前方法已不用朴素配对, 旧值标明作废 | [实测] |
| 4 3.1/3.2 真正列 r/w 并说明注释 | 已采纳 | 两列实际存在; 36 行逐格一致; 口径写明注释不进 token 流; 注释行 10534 与 17840 的假写已不再出现, cfg w=7, adm w=3 | [实测 / 读码] |
| 5 3.3 其它小遗漏 | 部分采纳 | `connSeq` 含 spSyncDisconnect, `dirtyAt` 含 spSyncClearAllDirty, `stopped` 写点为 spSyncConnect, 14 行 w/r 与写方全部已改对; 残留合计 r=66 (应为 62) 与 234 行关系说明不准确, 见 N2 | [实测] |
| 6 report 与验收对齐 | 部分采纳 | report 40, 44, 48-57, 77, 92, 105 行已记录 verifier-12 RETURN, 第四轮统一口径, `commentlint` 单独 exit 1 及基线语义; 仍残留 admUnit 7 与 closure 未做等旧表述, 见 S4 与差异汇总 | [读码] |

## 三. 新发现的问题

### 阻断 (2 项)

N1. 传递闭包统计数字不可按文档规则复算, 影响 2.3, 5.1, 批次 A, 9.3, report 与 status. [实测]

- 按任务书明确定义 "脏 = 口径 A 触达 (含 14 个标识符的 history/location/DIR 等) 或命中 DOM 属性表", 对 208 个口径 B 纯函数求传递闭包: 闭包干净 131 个 (脏 77 个), 文档写 132 个 (脏 76 个). 对 303 个口径 A 纯函数求闭包: 干净 182 个, 文档与 9.3 写 193 个. 两个总数均不符, 303 的差为 11 个.
- 逐行看, 15 个候选中 13 行的闭包 "成员数 / 脏数" 正确, 2 行错误: `spPushTrail` 文档 7/2, 自算 7/3, 多出 `spFrameUrl`; `spPermAsk` 文档 7/3, 自算 7/4, 多出 `spFrameUrl`. `spFrameUrl` (8203-8205 行) 读 `location.pathname` 与 `location.search`, 是口径 A 触达函数, 被 `spFrame` 直接调用, 必须计为脏成员. 文档对 `spCapPanel`, `showViewerRefused`, `closeAllMenus` 等行的脏成员名单反而正确, 说明候选行与全局计数不是同一判据.
- 规则变体对照表明无法用单一解释同时得到 132 与 193: 只按口径 A 判脏为 133/192; 在口径 B 判脏下忽略 location-only 脏成员为 132/183. 现有文档的 132/193 没有可复算的统一口径.
- 虽然 4 个干净候选与 11 个不宜先动的结论未改变, 但这两个总数是本次修订新增的核心论据, 用于 5.1 "口径 B 的 208 个里只有 132 个闭包干净" 与批次 A 前置条件 "从 208 个中挑闭包干净 (132 个)". 数字不实会直接错定首批迁移候选池规模, 且 303 中 193 的偏差达 11 个. 需按同一判据重算, 更新文档 94, 96, 336, 340-354, 356, 414, 493 行及 report/status.

N2. `SP.sync` 子字段合计 r 与逐行表及源码矛盾, 3.3 与 9.3 同错. [实测]

- 文档 3.3 表 14 行的 r 值独立复算全部正确, 逐行之和为 62; 文档 234 行与 478 行却写 "合计 w=30, r=66". 66 无法由表或源码复现. 正确事实: `SP.sync.<子字段>` 共 92 次访问, 其中写 30 次, 读 62 次.
- 234 行 "与 3.1 的 sync 行 (r=93) 不矛盾" 的数值结论对, 但理由写错: 原文称 "3.3 只统计 SP.sync.<子字段> 的少数直接赋值点". 实际 3.3 统计了 62 次读与 30 次写; 3.1 的 sync r=93 = 3.3 的 92 次子字段访问 + 1 次裸 `SP.sync` 读 (16383 行, `spLoadJobs`). 3.3 不是只统计赋值点.
- 该表是本次修订回应第一轮阻断 2 的核心交付. 逐行虽已修正, 合计与关系说明仍在文档正文, 9.3 又重复一次错值, 状态归属汇总不能通过. 需把两处 66 改为 62, 并把 234 行解释改为 "3.3 统计 92 次直接子字段访问 (读 62, 写 30), 加上 1 次裸 SP.sync 读, 与 3.1 的 sync r=93 一致".

### 建议 (4 项)

S1. 属性表个数写 50, 实际 51. [实测 / 读码] 从 2.3 行 90 复制并去重得 51 个标识符, 包含 `innerHTML` 到 `setPointerCapture` 全部去重后计数 51; 9.3 行 486 写 "那 50 个标识符", report 44 与 52 行写 "50 个 DOM 属性" 或 "50 个标识符", 与源码列出的表不符. 数值结果 95/208 是用完整 51 项算出的, 不受影响, 只需改计数文字为 51; 任务书原话 "50 个" 也宜同步说明实为 51.

S2. 5.1 "直接调用 (token 口径)" 只列入顶层 `function` 声明, 漏列裸调用的顶层 `const` 箭头助手. [实测] 同一函数体内 `name(` 非属性调用且名字是顶层函数值, 还包括 `spEsc`, `spPickHtml`, `entryOpen`, `sortOpen`, `viewOpen`, `setOpen` 等 25 个 `const`/`let` 赋值的箭头或函数表达式. 具体漏项: `spIdxHtml` 另调 `spEsc`; `spEvPanelBody` 另调 `spEsc`; `spSeg` 另调 `spEsc`; `spAddGridHtml` 与 `spAddListHtml` 另调 `spEsc`, `spPickHtml`; `spPermAsk` 另调 `spEsc`; `closeAllMenus` 另调 `entryOpen`, `sortOpen`, `viewOpen`, `setOpen`. 其中 `closeAllMenus` 另调的 `entryOpen`, `sortOpen`, `viewOpen`, `setOpen` 4 个开关助手体内都有 `.hidden` 属性和 `classList` 类触达 (同类箭头助手 `moreOpen`, `spOpen`, `dpOpen` 也脏). 这不改变任何候选结论 (4 个干净候选的闭包不含这些箭头助手; `closeAllMenus` 已判不宜先动), 但列表标题容易被读成全部直接调用, 建议标题注明 "仅顶层 function 声明" 或一并列出并说明.

S3. `ARCHITECTURE.md` 第 7 节摘要 "33 个 `spSync*` 函数中仅 4 个直接触达 DOM (10 行)" 漏了第 5 个. [实测 / 读码] 33 个中直接触达 DOM 的是 5 个: 总线段 4 个 (10 行 15 次正则匹配) 加总线外 `spSyncSecTitles` (17444 行, 15 行, 6 行内 7 次匹配). 设计文档 4.3 已正确写 4+28+1, 但 `ARCHITECTURE.md` 的指针摘要写成 "33 个中仅 4 个", 与设计文档自身表述不一致. 建议改为 "总线内 4 个直接触达 DOM (10 行), 另有 1 个 `spSyncSecTitles` 在总线外", 或去掉 "33 个中".

S4. report.md 仍有与当前文档或源码不符的残句. [实测 / 读码]
   - 46 行 "另外 `admUnit` 引用次数实测 7 (先前误写 6), 已改": 当前设计文档 2.4 行 119 列 `admUnit 6`, 3.2 行为 r=5 / w=1, token 自算为 6 (写 1 次在 18429 行, 读 5 次在 18440, 18649 两次, 18728 两次); 原文 7 来自把 18427 行注释里的一次提及也算入. 按本文 token 口径应为 6, 文档正确, report 此句应改回 6 或注明 7 是含注释的原文计数.
   - 122 行 "未做 被调用方全集都不含 DOM/SP 的传递闭包筛选 (文档 5.1 已注明留给实现任务第一步)": 与 44, 52, 101 行声称已完成传递闭包并给出 132/193 相矛盾. 应删除或改为 "已做静态直接传递闭包, 未做人工逐个语义确认".
   - 77 与 90 行记录 fwlint 364 文件; 本验收写 verdict 前复跑为 365 文件, 多出的 1 个是 report 落盘后才存在的 verdict-r1-return.md 备份, 属时点差, report 已注明 "随时点递增", 可保留但宜写测量时点.
   - 44 与 52 行 "50 个" 同 S1.

## 四. 测试复跑表

| 命令 | 结果 | 退出码 | 耗时 | 证据强度 |
| --- | --- | --- | --- | --- |
| `node test/fwlint.mjs` (写 verdict 前) | `[ok] fwlint 365 文件, 零全角` | 0 | 小于 1s | [实测] |
| `node test/runall.mjs --only=doc` | 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint); SUMMARY 6/6 通过, 总耗时 4.2s; 日志落 `%TEMP%\lanshelf-check\check-2026-12-15T23-08-48.log` | 0 | 4.2s (套件自报) | [实测] |
| `node test/commentlint.mjs` | 扫描 111 个文件, 注释 848878 字符, 违规 5 处 (基线 32); fwlint 组内按基线判绿, 单独运行 exit 1 | 1 | 3.6s | [实测] |
| 写 verdict 后 `node test/fwlint.mjs` | 见文末写后复核记录 | 0 | - | [实测] |

commentlint 5 处均为既有项: `public/index.html` 12374 行 3 处, 12913 行 4 处 (全角中点), `test/measure-q1.mjs` 第 1 行两类, `test/setcheck.mjs` 4361 行 1 处; 设计文档与 report 不在违规清单内. [实测]

### 产品文件与基线核对

| 项 | 自算值 | 结果 |
| --- | --- | --- |
| HEAD | `31a868ac8de8fe072814944dac3ad7edd1f47d76` | 与基线一致 [实测] |
| `public/index.html` | 1350647 字节, mtime 2026-12-14T17:14:36Z | 仍为 12-14, 未改 [实测] |
| `public/app.css` | 402591 字节, mtime 2026-12-14T17:15:03Z | 仍为 12-14, 未改 [实测] |
| `public/parts.json` | 19835 字节, mtime 2026-12-14T23:53:44Z | 仍为 12-14, 未改 [实测] |
| `tools/dev/parts.mjs` | 14225 字节, mtime 2026-12-14T23:50:30Z | 仍为 12-14, 未改 [实测] |
| `server.js` / `tray.ps1` / `tray-supervisor.ps1` | mtime 分别为 2026-12-15T21:25:22Z / 21:30:07Z / 21:29:51Z | 早于本任务窗口, 属前序任务未提交 diff [实测] |
| `git status --porcelain` | 与验收开始时相同的大量前序任务 M 项, `?? docs/`, `?? src/` 等; 本验收未暂存, 未提交, 未还原 | 只读查看 [实测] |

## 五. 未覆盖范围

- 未运行浏览器组 (`check:ui`, e2e, synclive 等), 未运行默认全量, 未启动或调用真实托盘, 未运行 `启动托盘.vbs`.
- 未杀, 未重启, 未向 PID 10724 与 16420 发送任何信号; 未写入真实 `config/`, `logs/` 或缓存; 未执行 git add / commit / push / checkout / stash / restore.
- 未验证未来批次 A/B/C 迁移后的行为等价性; 闭包只按任务书定义做静态词法重算, 未逐个人工确认 4 个干净候选的运行时语义或返回值契约.
- 未逐条重审第 4 节图的每个业务节点, 第 6 节每项回滚与测试描述的可执行性, 或第 7 节除 `renderSubMenu` 外各对象的每条描述; 未复核 2.1 其余声明数与旧正则对照列的全部来源 (只核对了词法列, 顶层函数 711/711, counts 与 `SET_DOC`).
- 未逐个核对 8 个存储键清单与 `SEC_CONTAINERS`/`SEC_RENDER`/`SP_SECS` 每个键 (只确认它们所在行号 9082, 9065, 17417 存在); 本次重点为任务书列出的 4 项阻断, 6 项建议与新增数字.

## 六. 与 report.md 的差异汇总

- report 40 与 44 行已写明 verifier-12 RETURN 与第四轮修订, 并记录 `commentlint` 单独 exit 1; 这部分与事实一致. [读码 / 实测]
- report 44 与 52 行把修订后的闭包数字 132/193 当作已复算通过的结果, status.md 11 行同样; 独立重算为 131/182, 且 2 个候选闭包脏数不符, 同 N1. report 101 行的 `t10-closure2.mjs` 输出摘要因此不能作为当前事实. [实测]
- report 46 行称 `admUnit` 已改为 7; 当前设计文档仍为 6, token 自算为 6, 7 是含注释原文计数, 同 S4. [实测 / 读码]
- report 122 行称未做传递闭包, 与 44, 52, 101 行及当前设计文档 2.3/9.3 相矛盾, 同 S4. [读码]
- report 44 与 52 行称 DOM 属性表 50 个, 实际 51 个, 同 S1. [实测]
- report 61 行对 3.1/3.2 r/w 规则的描述 (token 口径, `SP.sync.xxx` 只计 sync 读, 注释不误计, 36 字段总出现 840) 经复算成立; report 57 行列出的 D 项 28/30, 263 行, SET_DOC 9/4/4, 20872, 2.2 的 209/197/177/374 均成立. [实测]
- report 77 与 90 行 fwlint 364 文件, 与本次写前复跑 365 文件的差 1 可由 `verdict-r1-return.md` 备份在 report 之后落盘解释; report 已自注时点差异, 不作缺陷. [实测 / 推断]
- report 73 行所列产品与后端文件 mtime 与本次实测一致. [实测]

## 七. 验收者声明

- 本次验收只读. 唯一写入的仓库文件是 `docs/work/T-20261216-10/verdict.md` (覆盖前已确认它与 `verdict-r1-return.md` 字节相同, SHA-256 均为 `13dac202aece0e4105b21c766aa4049a55a8a1bc740b43539f6f3da153f562a3`; 未改动 `verdict-r1-return.md`). 未修改设计文档, brief, report, status, 产品文件, 测试, 配置或后端文件.
- 未在仓库根或任何仓库目录创建临时文件; 临时脚本只放在 `%TEMP%\verify-13-e5bcc1fc\`, 交付前已删除并确认不存在; 指向该目录的 `%TEMP%\verify-13-dir.txt` 同步删除. `runall --only=doc` 自身的临时日志位于 `%TEMP%\lanshelf-check\`, 属测试框架行为, 不在仓库.
- 未执行 git add / commit / push / checkout / stash / restore; 未启动真实托盘或 `启动托盘.vbs`; 未杀, 未重启, 未触碰 PID 10724 与 16420; 未写真实 config, logs 或缓存.
- 证据强度: `[实测]` 为本次实际运行脚本或命令得到; `[读码]` 为只读当前源码或文档; `[推断]` 为由此推导未单独验证; `[文档]` 为转述既有报告. 行号以当前 `public/index.html` 与设计文档为准, 属易漂移事实.
- 写后复核: verdict.md 写入后复跑 `node test/fwlint.mjs` 为 `[ok] fwlint 365 文件, 零全角`, exit 0; 另用独立 node 脚本扫描全文 U+3002, U+3001, U+2014, U+2018, U+2019, U+201C, U+201D, U+2026, U+00B7, U+2192, U+FF08, U+FF09, U+FF0C 等非 ASCII 标点, 命中 0 处.
