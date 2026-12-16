# D-20261216-02 前端结构与状态归属设计

日期: 2026-12-16

状态: current (设计文档, 未改动任何产品代码)

决策编号: D-20261216-02

任务编号: T-20261216-10

实施记录: T-20261216-11 已按第 6 节批次 C 把 `public/index.html` 的 `init()` 改写为三个嵌套具名 async 函数 `bootShared` / `bootSettings` / `bootHome` (22210 / 22246 / 22270 行起) 并显式调度; 本文档其余数字为 T-20261216-10 基线读数 (顶层函数仍 711, `parts.json` 未改).

实施记录: T-20261216-12 已做第 5.2 节第 2 步 (DOM 适配器): 4 个触达 DOM 的总线函数改经同文件 `SyncDom` 常量读 DOM, 4 个函数体内 `document` 为 0; `SP.sync` 14 子字段尚未迁移 (第 5.2 节第 1 步未做), 总线行为不变.

实施记录: T-20261216-16 已做第 6 节批次 A 第 1 片 (纯工具函数 -> 新文件): `public/sp-util.js` 承接 `NAME_JUNK` 与 `prettyName` / `commonNamePrefix` / `extSubLabels` / `spCacheAgo` / `spFsBar` / `spMoreIcon` 6 个函数 (原样搬移, 见 `docs/work/T-20261216-16/report.md`), `server.js` 新增 `/sp-util.js` 静态路由并在 `serveSettings` 插入 script 标签, `parts.json` 重生成 711 -> 705 (home 74 / set 349 / both 282); `test/sputilcheck.mjs` 53/0, `selftest.js` 284/0, `synclive` 120/0. 其余 11 个 "体量大但闭包脏" 的候选与批次 A 其余候选, 批次 D 未做.

实施记录: T-20261216-17 已做第 6 节批次 A 第 2 片 (纯工具函数 -> 新文件续): 复算当前 705 函数的口径 A / B 与 function-only 闭包 (干净 143 个), 从闭包干净集合手工筛选并迁出 30 个无外部 const / SP / DOM / 状态依赖的纯变换函数到 `public/sp-util.js` (清单见 `docs/work/T-20261216-17/report.md`), `parts.json` 重生成 705 -> 675 (home 74 / set 328 / both 273); 改动面可由 T-16 定稿基线逐字节重建; 新旧实现对拍 144 组 0 差异; `test/sputilcheck.mjs` 180/0, `synclive` 120/0, `selftest.js` 284/0. 批次 A 其余候选与批次 D 仍未做.

实施记录: T-20261216-18 已做第 5.2 节第 3 步 (总线接线注入): `SEC_RENDER` (8 键) 与 `SEC_CONTAINERS` (7 键) 合并为单一对象 `const SyncWiring = { render: {...}, containers: {...} };`, 总线内 7 处访问改为 `SyncWiring.render[...]` / `SyncWiring.containers`, 旧标识符零残留; 顶层函数仍 675, `parts.json` 未变; `test/syncwiringcheck.mjs` 40/0, `synclive` 120/0, `selftest.js` 284/0. 5.2 第 4 步 (gate 注入) 与第 5 步 (删旧) 未做.

实施记录: T-20261216-19 已做第 5.2 节第 4 步 (gate 注入): 新增 `const SyncGate = { isAdmin: () => !!SP.admin };`, 总线内 17 个 spec gate (14 简单 + 3 复合) 与 `spSyncScheduleRetry` / `spSyncConnect` 两处 `!SP.admin` 守卫改为 `SyncGate.isAdmin()`; `SP.admin` 写点仍 6 处未动; 顶层函数仍 675; `test/syncgatecheck.mjs` 31/0 (vm 对拍 68 组合一致), `synclive` 120/0, `selftest.js` 284/0. 5.2 第 5 步 (删 SP.sync 别名 / 清注释) 未做.

实施记录: T-20261216-20 已做第 5.2 节第 5 步 (删旧兼容): 删除 `SP` 字面量内 `sync: SyncBus,` 别名, 顶层 `const SyncBus` 成为总线状态唯一容器; 清理 `public/index.html` 注释 5 处 `SP.sync` 字样; `server.js` 注释 1 处同步改名; 6 个测试文件的 `SP.sync.*` 读数统一改为 `SyncBus.*` (setcheck 另含 5 处转义正则); 新增 `test/syncaliascheck.mjs` 58/0; `SP` 自有键 23 -> 22; 顶层函数仍 675, `parts.json` 未变; `synclive` 120/0, `selftest` 284/0. 5.2 五步全部完成.

实施记录: T-20261216-21 已做第 6 节批次 A 第 3 片: 把 `subCodecName` (依赖 `SUB_CODEC_NAME`) / `audioCodecText` (依赖 `AUDIO_CODEC_NAME`) / `spUsersBrief` (依赖 `spEsc`) 三个函数连同 `spEsc` const 箭头与两张查找表共 6 单元原样迁入 `public/sp-util.js`; `public/index.html` 不再定义这 6 个名字; `parts.json` 重生成 675 -> 672 (home 74 / set 327 / both 271); `test/sputilcheck.mjs` 增加第 3 片基线对拍 (215/0), 三个函数计数类测试同步改 672; `synclive` 120/0, `selftest` 284/0. 批次 A 其余候选 (依赖 LANG_NAME 等的 langName / subLangName / audioLabelOf / subLabel 等) 与批次 D 未做.

实施记录: T-20261216-22 已做第 6 节批次 A 第 4 片: 把 `public/index.html` 5941-6069 行连续区块的 14 个语言/音频标签单元原样迁入 `public/sp-util.js` (11 个函数 `subLabel` / `unsupToastText` / `unsupTitleText` / `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `audioTrackParts` / `audioBadges` / `pickInitialAudio` + 3 个 const `LANG_NAME` / `ZH_HANS_RE` / `ZH_HANT_RE`); `sp-util.js` 顶层名字 43 -> 57; `public/index.html` 不再定义这 14 个名字, 调用点不变; `parts.json` 重生成 672 -> 661 (home 73 / set 327 / both 261); `test/sputilcheck.mjs` 新增 MOVED4 与第 4 片基线对拍 (292/0), 三个函数计数类测试同步改 661; `synclive` 120/0, `gracetailcheck` 33/0, `logpoll` 24/0, `selftest` 284/0. 批次 A 其余候选与批次 D 未做.

依据任务包: `docs/work/T-20261216-10/brief.md`

## 1. 背景

`LanShelf 分阶段整改计划` 第 4 阶段列了五项:

```text
1) 服务端先拆配置, 会话, 缓存策略, 任务注册和生命周期
2) 前端再拆 bootShared / bootHome / bootSettings
3) 同步总线脱离 DOM 和全局 SP
4) 托盘监督器从 WinForms UI 中抽离
5) 最后删除旧兼容路径
```

第 1 项已由 T-20261216-03/04/05/07/08 完成并验收, 第 4 项已由 T-20261216-09 完成并验收. 剩余第 2, 3, 5 项都落在 `public/index.html` 这一个文件上 (1350647 字节), 而且在动手前必须回答: 状态到底归谁, 函数到底依赖什么, 哪些能拆哪些不能拆.

T-20261216-08 的前置评估已经确认 `bootShared / bootHome / bootSettings` 三个函数**并不存在**: 真实启动序列是文件末尾的 `(async function init()` 加上散落在主脚本里的若干 IIFE (清单见 2.5). 计划原文同时警告 "不要先按 `parts.json` 把函数机械搬到多个文件". 因此本任务交付的是**设计文档**, 不是代码改动.

本设计全部数字来自当前 `public/index.html` 的一次性测量脚本 (脚本在系统临时目录, 未进仓库). 复算方法写在第 9 节.

## 2. 事实基线

### 2.1 文档形态

| 项 | 实测值 | 口径 |
| --- | --- | --- |
| 文件字节数 | 1350647 | `fs.statSync` |
| 总行数 | 22324 | 按换行切分 (末行为空) |
| 非空行 | 21279 | 去掉首尾空白后非空 |
| `<script>` 段 | 2 个: head 内 (第 41 行起) 与 主脚本 (第 857 行起) | 正则 `<script` |
| 主脚本范围 | 857 行至 22320 行 (闭于 `})();`) | 行号 |
| 主脚本顶层声明 | 1029 个 | 括号深度 0 处, 行首 `const`/`let`/`var`/`function`/`async function` |
| 其中 `function` | 646 | 同上 |
| 其中 `async function` | 64 | 同上 |
| 其中 `const` | 198 | 同上 |
| 其中 `let` | 121 | 同上 |
| 顶层函数声明 (含同行) | 711 | 行首或 `;{}` 之后声明的 `function`/`async function`, 含 7434 行同行的 `toast` |
| `SET_DOC` 出现 | 21 次 = 代码 18 次 + 注释 3 次 (7075 / 7347 / 21723 行). 代码 18 次 = 1 处定义 (865 行) + **17 处分支点** | 全文正则 + 注释识别 |

17 处分支点的精确组成 (逐处核对):

| 类型 | 处数 | 行号 |
| --- | --- | --- |
| `if (SET_DOC)` | 9 | 6992, 7305, 7333, 8189, 9738, 20849, 20936, 21693, 22245 |
| `if (!SET_DOC)` | 4 | 8163, 8188, 10055, 22212 |
| 混合条件 (含 `SET_DOC` 或 `!SET_DOC` 且还有别的操作数) | 4 | 7169 (`!ours && SET_DOC && kind !== 'out' && spOpen()`), 7977 (`SET_DOC && spCurrentTop()`), 20872 (`spNight || (!SET_DOC && !!viewer.open)`), 20890 (`SET_DOC && !fromHistory`) |

说明: 前版把 17 写成 "11 处 `if (SET_DOC` + 5 处 `!SET_DOC` + 1 处定义" 是按 `if (SET_DOC` / `!SET_DOC` 的字符串前缀粗分, 把 7977 与 20890 (`if (SET_DOC && ...)`) 也划进了 `if (SET_DOC`, 又把定义当成分支; 本节逐处看 `if` 的括号内条件后重列, 以本表为准.

`toast` 的声明在 7434 行, 形态是 `let toastTimer = 0;function toast(msg, ms) {`: 行首正则数不到它, 但括号深度为 0, 是顶层函数. 含它之后 711 个顶层函数与 `public/parts.json` 的 711 个键一一对应 (文件有而 `parts.json` 无: 0; 反向: 0); `parts.json` 的 counts 为 `{home: 74, set: 352, both: 285}`.

### 2.2 与 DOM 的触达规模

口径: 一律用 `tools/dev/parts.mjs` 的 `tokenize()` 对主脚本词法切分后的 token 计数 (注释, 字符串, 模板文本, 正则都不算). 前版 2.2 用的是全文正则与 "按花括号配对截函数体", 与 2.3 声明的 "朴素配对不可靠" 自相抵触, 已统一改为词法口径. 两套数字并列如下, 以**词法列**为准:

| 标识符 token (主脚本内) | 词法计数 | 前版正则计数 (作废) |
| --- | --- | --- |
| `document` | 234 | (document. 240 全文) |
| `$` | 274 | ($( 273 全文) |
| `querySelector` | 148 | (regex 29) |
| `querySelectorAll` | 62 | (regex 6) |
| `getElementById` | 40 | 40 |
| `createElement` | 49 | 49 |
| `addEventListener` | 150 | 150 |
| `fetch` | 51 | 43 |
| `localStorage` | 53 | 58 |
| `sessionStorage` | 37 | 39 |
| `window` | 56 | -- |

按函数统计 (顶层 711 个): **209 个**函数体内出现 `document` / `$` / `querySelector` / `querySelectorAll` / `getElementById` 之一. 这 711 个函数体内 `document` 出现 197 次, `$` 出现 177 次, 合计 374 次 (主脚本其余出现位于顶层代码, 即函数之外). 同期 `querySelector` 144 次, `querySelectorAll` 59 次, `getElementById` 38 次.

注: 前版 2.2 写 "207 个函数 / `$(引号)` 152 / `document.` 200 / 合计 352" 来自朴素行级配对; 词法口径下为 209 / 177 / 197 / 374. 差异来自: 引号内字符串, 注释, 模板文本不再计入, 而 `$(id)` (变量参数) 被 `$` token 计入.

### 2.3 函数纯度 (词法口径)

**先说口径为什么重要**: 先前用 "按花括号数配对" 的朴素截取得出的数字不可靠 - 字符串与模板文本里的花括号与关键字会干扰配对. 本节改用 `tools/dev/parts.mjs` 的 `tokenize()` (它已经处理注释, 字符串, 模板文本与正则字面量) 重新统计. 两套结果不一致, **以本节词法口径为准**, 旧数字 (280/302 等) 作废.

**词法口径 A (只看引用对象)**: 函数体 token 流里不出现 `document`, `querySelector`, `querySelectorAll`, `getElementById`, `$`, `SP`, `state`, `localStorage`, `sessionStorage`, `fetch`, `window`, `history`, `location`, `DIR` 这些标识符 (排除属性访问位置) 的函数: **303 个**, 触达 408 个. 触发原因 (可重叠): `SP` 218, 碰 DOM 类标识符 168, `state` 51, 存储 47, `history/location` 22, `fetch` 21, `window` 20, `DIR` 18.

**词法口径 B (再排除 DOM 属性)**: 上述 303 个里, 有 **95 个**仍会读写 DOM 属性. 判定规则 (唯一一套, 全程同一张属性表): 函数体 token 流里出现 `.innerHTML`, `.outerHTML`, `.textContent`, `.innerText`, `.classList`, `.style`, `.dataset`, `.value`, `.checked`, `.hidden`, `.disabled`, `.focus`, `.blur`, `.click`, `.appendChild`, `.removeChild`, `.append`, `.prepend`, `.insertBefore`, `.addEventListener`, `.removeEventListener`, `.scrollTop`, `.scrollTo`, `.scrollIntoView`, `.getBoundingClientRect`, `.offsetWidth`, `.offsetHeight`, `.clientWidth`, `.clientHeight`, `.closest`, `.setAttribute`, `.removeAttribute`, `.getAttribute`, `.querySelector`, `.querySelectorAll`, `.MediaSource`, `.createObjectURL`, `.revokeObjectURL`, `.srcObject`, `.preload`, `.play`, `.pause`, `.currentTime`, `.poster`, `.load`, `.getContext`, `.toDataURL`, `.files`, `.setSelectionRange`, `.select`, `.setPointerCapture` 之一, 且该标识符紧跟在 `.` 之后. 例如 `renderSubMenu` (写 `vSubMenu.innerHTML`), `fillOpenLink` (写 `vLinkHint.innerHTML`), `startTsPlayer` (用 `MediaSource` 与 `addEventListener`), `spFolderRows`, `spBrowseRows`. 注意 `o.src` 这类普通对象属性不在表内 (前版曾把 `.src` 放进另一张表, 导致 `spFsBar` 同时被两套口径分别归入 "96" 与 "213"; 现已统一).

**把 95 个也剔掉之后, 口径 B = 303 - 95 = 208 个** (函数体不含上述 DOM 属性访问, 也不出现口径 A 的 14 类标识符). 按行数 (行范围用去注释/字符串后的花括号配对重算): 不超过 10 行 161 个, 11-30 行 41 个, 超过 30 行 6 个 (`spCapPanel` 104, `spIdxHtml` 54, `spEvPanelBody` 54, `showViewerRefused` 47, `prettyName` 31, `spFsBar` 31). 208 个里**没有任何一个**直接使用 `querySelector` / `querySelectorAll` (它们若用就会被口径 A 剔除).

**再进一步 (引用闭包)**: 口径 B 只是 "直接" 口径. 对 208 个逐个求 "引用闭包": 边只跟**顶层 `function` 声明**的函数 (711 个内), 对函数体内这些函数名的**任何非属性引用** (调用 `name(`, 或把函数名当值/回调传递) 都算一条边; `const name = () => ...` / `const name = function ...` 形式的顶层助手 (25 个, 如 `spEsc`, `spPickHtml`, `entryOpen`, `sortOpen`, `setOpen`, `viewOpen`, `$`) **不作为闭包节点展开**. 闭包脏 = 闭包内 (除自身外) 有成员按口径 A 或 51 项 DOM 属性表判脏.

结果 (function-only 边): 208 个中闭包干净 **130 个** (verifier-14 独立算 130, 本脚本 130; verifier-13 算 131, 差 1 源于它把 `spViewMenuRestoreFocus` 以值传给 `requestAnimationFrame` 的 `spFocusBackTry` 当边; `spFrameUrl` 在 `spFrame` 体内是直接调用, 两种口径都在闭包内, 不是差异来源). 5.1 表的 "闭包" 列即此定义, 15 行逐项值与 verifier-14 一致.

若把 25 个 const 箭头/函数表达式助手也当闭包节点纳入 (verifier-14 称 withHelpers), 15 行里有 10 行的成员数/脏数会变化 (verifier-14 给出如 closeAllMenus 8/7 -> 13/12, showViewerRefused 63/34 -> 65/35; 含助手自身的展开会更大, 取决于它们是否再展开, 没有唯一值). 本设计**不采用也不发布 withHelpers 数值**; 两套定义下 4 个干净候选 (`prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels`) 与 11 个 "不宜先动" 的结论都不变.

结论: 本设计不把 130/131 当精确指标, 只把 function-only 闭包是否干净用作逐项判据: 5.1 表给 15 个候选逐项成员数/脏数 (已两方复核). 其余 193 个候选的闭包干净集合留给实现任务第一步重算. 例: `spCapPanel` 12 成员 4 脏 (`spCapLimitFormula` / `spIsRemotePage` / `spPerm` / `spOwnPerms`); `spSeg` 7/3 (`spIsRemotePage` / `spPerm` / `spOwnPerms`); `showViewerRefused` 63/34; `closeAllMenus` 8/7; `spPushTrail` 7/3 (`spFrame` / `spFrameUrl` / `spCurIdx`); `spPermAsk` 7/4 (`spDialog` / `spFrame` / `spFrameUrl` / `spCurIdx`).
结论: **"纯"不能靠单一自动口径定论**. 口径 A 的 303 里有 95 个会写 DOM 属性; 口径 B 的 208 个里 78 个闭包含脏被引用方; 闭包干净的候选里仍有一些要人工确认 (例如 `spFsBar` 返回 HTML 字符串, 消费方是 `innerHTML`, 它自己与闭包都不碰 DOM, 但返回值语义与 CSS 类名强绑定). 5.1 节以口径 B 的 208 个为候选来源, 并逐项给出 15 个候选的闭包是否干净.

顶层函数按触发原因 (可重叠, 词法口径 A): 碰 `SP` 218 个, 碰 DOM 类标识符 (document / querySelector / getElementById / $) 168 个, 碰存储 47 个, 碰 `state` 51 个, 碰 `window/history/location` 共 42 个 (window 20 + history/location 22), `fetch` 21 个, `DIR` 18 个.

### 2.4 `SP` 全局状态对象

`SP` 的字面量在 8787 行, 闭于 8864 行. 用 `new Function` 求值该字面量 (`Object.keys`) 得到**字面量里声明的顶层字段 23 个**. 其中 `selAnchor` 与 `inputMode` 与 `sel` 同行声明 (`sel: [], selAnchor: null, inputMode: 'pointer',`), 按 "行首缩进两格取键" 的正则会漏掉它们, 以求值结果为准:

```text
cfg, admin, sec, thumb, search, log, audit, dlg, dir, view, size, hideSystem,
browse, multi, lp, sel, selAnchor, inputMode, add, auth, adm, sess, sync
```

源码里另外出现 13 个 `SP.<name>` (**运行时挂上的属性, 不在字面量里**):

```text
acc, admTarget, admUnit, browseSig, covercfg, foldersSig, hintCounted,
jobs, playcfg, searchCfgSig, showHidden, usersSig, viewHost
```

去重后源码引用的 `SP.<name>` 共 **36 个** (23 声明 + 13 动态). 其中 `SP.sync` 有 **14 个子字段**:
`specs`, `gen`, `timer`, `tickMs`, `dedup`, `testFreeze`, `conn`, `connState`, `stopped`, `connSeq`, `retryMs`, `retryTimer`, `renderQ`, `dirtyAt`.

引用次数 (token 口径: `SP.<name>` 标识符序列出现次数, 含读写两侧; 注释与字符串内不算) 全量 36 个, 按总数降序: cfg 138, browse 95, sync 93, add 60, admin 51, thumb 49, sel 32, lp 28, multi 27, auth 27, log 26, dir 25, sec 23, adm 23, audit 20, search 18, acc 14, dlg 11, hideSystem 9, jobs 9, size 7, view 6, sess 6, viewHost 6, admUnit 6, admTarget 6, showHidden 5, hintCounted 4, inputMode 3, covercfg 2, playcfg 2, searchCfgSig 2, foldersSig 2, browseSig 2, usersSig 2, selAnchor 1. 36 个字段 token 总出现 840 次. 每个字段的 r/w 拆分见 3.1 / 3.2 的表格 (同一 token 脚本直接生成, r + w 等于此处总数). 前版 2.4 的 "cfg 146, browse 106 ..." 是文本正则计数 (含注释里的提及), 已作废.

### 2.5 启动序列

主脚本与 head 脚本里, 立即执行函数 (IIFE) **不止两个**. 逐行清点 `})();` 形态的闭合共 12 处 (含 head 脚本 1 处):

| # | 范围 (行) | 名称 / 形态 | 作用 | 在哪个脚本 |
| --- | --- | --- | --- | --- |
| 1 | 42-82 | `(() => {` | head 主题引导 (算 `window.__fbTheme`) | head |
| 2 | 1040-1046 | `const WEBP_OK = (() => {` | WebP 编码能力探测 (结果存常量) | 主脚本 |
| 3 | 1127-1132 | `const THUMB_NO_IMG = (() => {` | 缩略图占位判定 (结果存常量) | 主脚本 |
| 4 | 7972-7982 | `(function bindGuardContinuity() {` | 守卫影子条目续命 (内含 `SET_DOC` 分支 7977) | 主脚本 |
| 5 | 7999-8017 | `(function bindMultiIntercept() {` | 多选态吞掉 -1 返回 (无 `SET_DOC`) | 主脚本 |
| 6 | 8419-8429 | `const cueStyle = (() => {` | 字幕样式偏好读 localStorage | 主脚本 |
| 7 | 8614-8768 | `const FBC = (function () {` | 纯 JS 密码学 (SHA-256 / HMAC / PBKDF2) | 主脚本 |
| 8 | 9318-9359 | `const task = (async () => {` (在 `spSyncRun` 体内) | 一次同步轮次 (体内 IIFE, 不是顶层) | 主脚本 |
| 9 | 14636-14769 | `(function () {` | 添加文件夹浮层的点击委托 (绑定 `#spAddOvl`/`#spAddBody`) | 主脚本 |
| 10 | 19000-19422 | `(function spWire() {` | 一次性事件绑定 (登录态胶囊, 菜单, 分区委托, 手势等) | 主脚本 |
| 11 | 21855-21878 | `(() => {` | 触摸设备按压样式 (`pointerdown`/`pointerup`) | 主脚本 |
| 12 | 22206-22320 | `(async function init() {` | 主启动 (见下) | 主脚本 |

其中 "独立语句 IIFE" (不在表达式右侧/函数体内的) 是: `bindGuardContinuity`, `bindMultiIntercept`, 14636 匿名, `spWire`, 21855 箭头, `init` 共 6 个; 赋给 `const` 的 4 个 (`WEBP_OK`, `THUMB_NO_IMG`, `cueStyle`, `FBC`) 与 head 的 1 个主题 IIFE; `task` 那个在 `spSyncRun` 体内属异步任务包装, 不是顶层 IIFE. 前版写 "全文件只有两个 IIFE", 不实, 已按上表重列. `bindGuardContinuity` 与 `bindMultiIntercept` 位于 `spGuard` 段 (7972 / 7999), `SET_DOC` 只在 `bindGuardContinuity` 内出现一次 (7977, 混合条件), 不在 `bindMultiIntercept` 内.

`init()` 的顺序 (按源码):

```text
adoptThemePref()              主题偏好从 head 的 window.__fbTheme 接过来
spSyncWatchDirty()            分区容器 input 事件委托打标
spSyncRegisterSpecs()         注册 19 个数据域 spec
spSyncStart()                 启动 250ms 心跳 (幂等)
spSyncConnect()               SSE 连接 (非 admin 早退)
if (!SET_DOC) spSyncKick('bgchip')   主文档激活角标域
try { state.cfg = await fetch('/api/config') ... }   读配置
applyTheme() / updateFindBtns()
if (SET_DOC) { 还原分区 -> spApplySec -> openSetPage(null, true) -> spResumeBoot; return }
(以下为主页) 08 恢复视图/灯箱设置; applyViewMode; applyLbSettings; applySubFont;
syncSetMenu; pollBgJobs; checkPlayDone; syncMenuChecks; syncSortMenu; syncSearchBtn;
isSetHash -> /settings 跳转; ~n 洗地址; load(start, {fromHistory:true})
```

`SET_DOC` 在 17 个分支点分流两种文档 (逐处清单见 2.1 的表): 独立设置页文档 (`/settings`, 只带 `#setPage` 子树) 与主页文档. 分区进入链: `spEnter` -> `spLoadConfig` -> `spShowSec(sec)` -> `spApplySec(sec)` (只落 DOM, 关掉定时器, `spSyncLeave()`) + `spLoadSec(sec)` (懒加载: `spSyncRestart('roots' ...)` 等).

## 3. 状态归属表

### 3.1 23 个字面量字段

口径: 主脚本 token 流 (用 `tools/dev/parts.mjs` 的 `tokenize()`), 同一函数内 (`(顶层代码)` 表示不在任何顶层函数体内) 出现的 `SP.<name>` 序列. **r** = 只读出现次数; **w** = 写入出现次数. 判写规则 (纯 token, 不读注释文本): 在 `SP.<name>` 之后 (跳过 `[...]` 下标) 紧跟 `=`, `+=`, `-=`, `*=`, `||=`, `++`, `--` 之一, 或在 `SP` 之前是前缀 `++`/`--`; 其余算读. 特例: `SP.sync.xxx` 这种以 `sync` 为前缀的子字段访问, 在 `sync` 这一行只计读 (不把 `SP.sync.` 后缀误判为写). 注释里的 `SP.cfg` / `SP.adm = ...` 等文本不进 token 流, 因此不会被误判 (前版用文本规则会误计, 已废弃).

| 字段 | r | w | 写入方 (次数) | 读方前 3 | 生命周期 | 持久化 | 归属域 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `cfg` | 131 | 7 | spSyncRegisterSpecs (3), spLoadConfig (3), spLogout (1) | spOnCover (11), spOnFolders (9), spSyncRegisterSpecs (8) | 文档级 (启动读一次 + 域回写) | 否 (服务端 /api/config 快照) | 配置域 |
| `admin` | 45 | 6 | spLoadConfig (2), spFetch (1), spSyncAuthLeave (1), spLogout (1), spOnAdmin (1) | spSyncRegisterSpecs (17), spLoadSec (2), spSyncScheduleRetry (1) | 文档级 | 否 (由 /api/config 的 me 推导) | 认证/配置域 |
| `sec` | 20 | 3 | (顶层代码) (2), spApplySec (1) | (顶层代码) (6), spFetch (2), spSyncAuthLeave (2) | 文档级 (当前分区) | 是 (fb-sp-sec) | 导航域 |
| `thumb` | 42 | 7 | spSyncRegisterSpecs (5), spAutoFlush (1), spCapFlush (1) | spSyncRegisterSpecs (9), spOnCache (8), spAutoFlush (6) | 文档级 | 否 | 缓存统计域 |
| `search` | 17 | 1 | spSearchSlot (1) | spSearchSlot (4), srLimIsDefault (4), spRenderSearch (3) | 文档级 | 否 | 搜索域 |
| `log` | 26 | 0 | 无直接赋值 (子字段可变) | spRenderLog (8), spOnLog (7), spLogFullscreen (5) | 文档级 | 部分 (fb-sp-logbig -> big) | 日志域 |
| `audit` | 20 | 0 | 无直接赋值 (子字段可变) | spRenderAudit (5), spAuditFullscreen (5), spOnAdmin (5) | 文档级 | 部分 (fb-sp-auditbig -> big) | 审计域 |
| `dlg` | 11 | 0 | 无直接赋值 (子字段可变) | (顶层代码) (3), spDialogClose (3), spDialog (2) | 请求级 (对话框一次开启) | 否 | 对话框域 |
| `dir` | 22 | 3 | spPickDir (1), spDirClose (1), spPickRestore (1) | (顶层代码) (7), spDirLoad (2), spCurrentTop (1) | 浮层级 (目录选择器) | 部分 (fb-sp-path, fb-sp-pick) | 目录选择器域 |
| `view` | 4 | 2 | spFolderView (1), spFolderViewSet (1) | spFolderView (3), spFolderViewSet (1) | 文档级 | 是 (fb-view / fb-sp-folders-view) | 共享文件夹视图域 |
| `size` | 5 | 2 | spFolderSize (1), spFolderSizeSet (1) | spFolderSize (4), spFolderSizeSet (1) | 文档级 | 是 (fb-grid-size / fb-list-size) | 共享文件夹视图域 |
| `hideSystem` | 3 | 6 | spLoadBrowseOpts (3), spSetHideSystem (2), spSyncRegisterSpecs (1) | spHideSystem (1), spLoadBrowseOpts (1), spRenderFolders (1) | 文档级 | 否 (来自 /api/browseopts) | 共享文件夹域 |
| `browse` | 91 | 4 | spBrowseOpen (1), spBrowseExit (1), spBrowseRestore (1), openSetPage (1) | (顶层代码) (14), spSelPerm (5), spAtFloor (4) | 分区级 (站在某棵已配置的树里时为对象) | 否 | 共享文件夹域 |
| `multi` | 22 | 5 | spSelReset (1), spLpFire (1), spLpEnter (1), spLpExit (1), spApplySec (1) | (顶层代码) (5), spFloorPress (1), spFoldersSyncRefresh (1) | 分区级 (只属于 folders 分区) | 否 | 多选域 |
| `lp` | 28 | 0 | 无直接赋值 (子字段可变) | spLpAuto (11), spLpStopAuto (3), spLpPaintTo (2) | 分区级 (长按/连选手势运行时) | 否 | 多选域 |
| `sel` | 29 | 3 | spHidePath (1), spSelHide (1), spApplySec (1) | spSelPerm (5), spSelHide (3), (顶层代码) (3) | 分区级 | 否 | 多选域 |
| `selAnchor` | 0 | 1 | spApplySec (1) | - | 文档级 (Shift 连选锚点, 存路径) | 否 | 多选域 |
| `inputMode` | 2 | 1 | spApplyGestures (1) | spInputTouch (1), spApplyGestures (1) | 文档级 (pointer / touch) | 否 | 手势域 |
| `add` | 57 | 3 | spAddOpen (1), spAddClose (1), spAddRestore (1) | (顶层代码) (11), spViewApply (5), spViewLabel (3) | 浮层级 | 部分 (fb-sp-add, fb-sp-add-view, fb-sp-add-size) | 添加文件夹浮层域 |
| `auth` | 24 | 3 | spAuthClear (1), spLogin (1), spEnter (1) | spFetch (4), spAuthRender (4), spSyncConnect (3) | 文档级 (内存 + sessionStorage) | 是 (fb-admin) | 远程管理员认证域 |
| `adm` | 20 | 3 | spSyncRegisterSpecs (1), spLoadAdmin (1), spSaveAdmin (1) | spOnAdmin (4), panelChan (3), spSyncRegisterSpecs (2) | 文档级 | 否 | 管理员设置域 |
| `sess` | 4 | 2 | spSyncRegisterSpecs (1), spLoadAdmin (1) | spSyncRegisterSpecs (1), spAdminSessRows (1), panelSess (1) | 文档级 | 否 | 管理员设置域 |
| `sync` | 93 | 0 | 无直接赋值 (子字段可变) | spSyncConnect (18), spSyncRegisterSpecs (12), spSyncStop (7) | 文档级 (每文档一份) | 否 | 同步总线域 |

### 3.2 13 个运行时挂上的属性 (字面量里没有这些键, 由代码在运行时 `SP.<name> = ...` 挂上)

| 属性 | r | w | 写入方 (次数) | 生命周期 | 归属域 | 性质 |
| --- | --- | --- | --- | --- | --- | --- |
| `acc` | 5 | 9 | spLoadSec (5), spAccToggleAll (2), spToggleAcc (2) | 分区级 (当前分区折叠面板开合) | 设置页 UI 状态 | 动态属性 (字面量无此键) |
| `admTarget` | 4 | 2 | panelPerms (1), spOnAdmin (1) | 请求级 (权限面板对象) | 管理员设置域 | 动态属性 |
| `admUnit` | 5 | 1 | panelChan (1) | 请求级 | 管理员设置域 | 动态属性 |
| `covercfg` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 (域签名槽) |
| `playcfg` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 |
| `searchCfgSig` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 |
| `foldersSig` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 |
| `browseSig` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 |
| `usersSig` | 1 | 1 | spSyncRegisterSpecs (1) | 文档级 (域签名槽) | 总线固化域 | 动态属性 |
| `showHidden` | 2 | 3 | spShowHidden (2), spShowHiddenSet (1) | 文档级 | 共享文件夹域 | 动态属性 |
| `viewHost` | 5 | 1 | spViewMenuOpen (1) | 浮层级 (视图菜单宿主元素) | 共享文件夹域 | 动态属性, 存 DOM 元素 |
| `hintCounted` | 1 | 3 | spLpFire (1), spLpEnter (1), spCoachUse (1) | 分区级 (引导只计一次) | 多选域 | 动态属性 |
| `jobs` | 8 | 1 | spSyncRegisterSpecs (1) | 文档级 (转封装任务列表) | 播放域 | 动态属性 |

注: `acc` 的 r=5 / w=9 与 `spLoadSec` (5 次写) 等见上表; `viewHost` 存的是 DOM 元素 (视图菜单宿主), 但字段本身只是引用. 前版 3.1/3.2 的 "引用" 列来自文本正则, 含注释提及, 且写方有误 (如 `sec` 漏了 `init()` 内 2 次赋值, 写成 "顶层初始 (1)"), 现全部以本表 token 口径为准: `sec` w=3 由 `(顶层代码)` 2 次 (init 的 `if (SET_DOC)` 分支内 22252 / 22254 行) 与 `spApplySec` 1 次组成.

### 3.3 `SP.sync` 的 14 个子字段

口径: 同上 token 扫描, 匹配 `SP . sync . <field>` (排除 `SP.sync.xxx = ...` 归到子字段; 这里列的是 `SP.sync` 自身的直接子字段写入与读取). 前版此表有多处写点错误, 本表为 token 实测 (w = 写入次数, r = 读取次数, W 列 = 写入函数与次数).

| 子字段 | w | r | 写入点 (token 口径) | 生命周期 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `specs` | 1 | 24 | `spSyncReg` (1) | 文档级 | key -> spec 注册表, 19 个域; 其余都是读 (遍历 / 取 spec) |
| `gen` | 2 | 8 | `spSyncLeave` (1), `spSyncStop` (1) | 文档级 | 全局作废号; `spSyncRun` 只读比较 (`g !== SP.sync.gen`), **不写** |
| `timer` | 2 | 3 | `spSyncStart` (1, setInterval), `spSyncStop` (1, 清 0) | 文档级 | 唯一 250ms 心跳句柄 |
| `tickMs` | 0 | 1 | 无写 (字面量 250) | 常量 | 心跳周期 |
| `dedup` | 6 | 1 | `spSyncTick` (1), `spSyncKick` (1), `spSyncRestart` (1), `spSyncStop` (1), `spSyncCatchUp` (1), `spSyncInvalidate` (1) | 轮次级 (每次换新对象) | 请求去重缓存; `spSyncDisconnect` **不**写 dedup; `spSyncDedupFetch` 只读 |
| `testFreeze` | 0 | 1 | 无写 (字面量 false) | 测试旗标 | `spSyncFrozen` 读 |
| `conn` | 2 | 2 | `spSyncDisconnect` (1), `spSyncConnect` (1) | 文档级 | SSE 单连接 (AbortController) |
| `connState` | 4 | 0 | `spSyncDisconnect` (1), `spSyncConnect` (3) | 文档级 | closed / connecting / open / shutdown (auth 时 `spSyncDisconnect('auth')`) |
| `stopped` | 1 | 2 | `spSyncConnect` (1, 收到服务端 `{reason:'shutdown'}` 帧时置真) | 文档级 (直到刷新) | 不再重连; `spSyncScheduleRetry` 读它 |
| `connSeq` | 2 | 6 | `spSyncDisconnect` (1, `SP.sync.connSeq++`), `spSyncConnect` (1, `++SP.sync.connSeq`) | 文档级 | 连接代次, 旧响应作废 |
| `retryMs` | 4 | 2 | `spSyncAuthLeave` (1, 清回 1000), `spSyncConnect` (3: 收到事件回 1000, 两处退避加倍 100..15000) | 文档级 | 重连退避当前值; `spSyncBackoff` 只改 `spec.retryMs` 不碰全局; `spSyncScheduleRetry` 读它 |
| `retryTimer` | 3 | 5 | `spSyncDisconnect` (1, 清), `spSyncScheduleRetry` (2, 设与复查) | 文档级 | 重连定时器句柄 |
| `renderQ` | 1 | 6 | `spSyncRenderQueue` (1, 首次建槽; 之后的子字段写入是 `renderQ[sec].timer` 等, 不算 `SP.sync.renderQ` 直接写) | 分区级 | sec -> { timer, seq, held } |
| `dirtyAt` | 2 | 1 | `spSyncMarkDirty` (1, 打标), `spSyncClearAllDirty` (1, 整体置 `{}`) | 节点级 | dirty 节点首打标时间; `spSyncClearDirty` 只 `delete dirtyAt[key]` |

合计 w=30, r=62 (逐行 r 相加: 24+8+3+1+1+1+2+0+2+6+2+5+6+1=62). 与 3.1 的 `sync` 行 (r=93) 不矛盾: 3.1 统计的是 `SP.sync` 这个标识符本身出现 93 次, 其中 30 次是子字段写,62 次是子字段读, 另 1 次是裸 `SP.sync` 读 (共 93 = 30 + 62 + 1). 3.3 只统计 `SP.sync.<子字段>` 的直接读写. 前版的 `gen` (多写 `spSyncRun`), `dedup` (多写 `spSyncDisconnect`), `retryMs` (误写为 `spSyncBackoff` / `spSyncScheduleRetry`) 已按上面的 token 结果改正; `connSeq` 补上 `spSyncDisconnect`; `dirtyAt` 补上 `spSyncClearAllDirty`; `stopped` 写点写为 `spSyncConnect` (事件描述只作说明).
## 4. 依赖方向

### 4.1 两条主链

```text
[A] 启动 / 分区进入 (拉数据)

  init()                               (22206, async IIFE)
    |-- adoptThemePref()               head 注入的 window.__fbTheme -> state.theme
    |-- spSyncWatchDirty()             容器 input 委托 -> SP.sync.dirtyAt
    |-- spSyncRegisterSpecs()          注册 19 个 spec (读 SP.admin / SP.auth 作 gate)
    |-- spSyncStart()                  SP.sync.timer = setInterval(spSyncTick, 250)
    |-- spSyncConnect()                fetch('/api/sync/events') -> SSE -> spSyncTick
    |-- fetch('/api/config') -> state.cfg (本地 state, 不是 SP.cfg)
    `-- SET_DOC ? 设置页分支 : 主页分支
          |
          +-- 设置页: sessionStorage('fb-sp-goto-sec'/'fb-sp-sec') -> SP.sec
          |          spApplySec(SP.sec) -> openSetPage -> spResumeBoot
          |            spApplySec: SP.sec = sec; 切 button aria-current; 翻 hidden;
          |                       spNavLabel / spNavRoTag / spNavSet;
          |                       spSyncLeave() (作废旧分区在飞轮);
          |                       sec !== 'folders' 时清 SP.multi / SP.sel / SP.selAnchor
          `-- 主页: localStorage 读 fb-view / fb-grid-size / ... -> state
                    |-> pollBgJobs -> checkPlayDone -> syncMenuChecks -> ...
                    `-> load(start, {fromHistory:true})
                          |
                          +-> spEnter() -> spLoadConfig() -> spShowSec(sec)
                                |
                                +-> spApplySec(sec)   (只落 DOM)
                                `-> spLoadSec(sec)    (懒加载)
                                      folders -> spSyncRestart('roots') + ('browse') -> spRenderFolders
                                      users   -> spSyncRestart('users') -> spRenderUsers
                                      其余    -> spSyncRestart(本域 key)
                                                  -> spSyncRun(spec) -> spFetch(url, {gate, state, apply, pick})
                                                     -> apply(patch) 写回 SP.<field>
                                                     -> sig 变化 -> spSyncRenderQueue(spec)
                                                        -> 50ms 合并 -> spSyncRenderFlush(sec)
```

```text
[B] SSE 事件 -> 总线 -> 域 spec -> 渲染

  服务端广播 { keys: [...] }            (SSE, 事件名不重要, 看 data 行)
    |
    v
  spSyncConnect 的 reader 循环           (spSyncConnect, 69 行; SP.sync.stopped / connSeq 判旧)
    |-- keys 逐个 spSyncInvalidate(key)  -> spSyncRestart(key) -> spSyncRun(spec)
    |-- 收到 {reason:'shutdown'} 帧     -> SP.sync.stopped = true, 停轮询
    v
  spSyncTick  (每 250ms)
    |-- SP.sync.dedup = {}               (轮次级换新)
    |-- spSyncRenderFocusTimeout()       (FOCUS_TIMEOUT_MS = 60s 兜底放行)
    |-- for key of SP.sync.specs:
    |     gate() 假 -> 清 once pending; 真 -> 看 mode:
    |       once      -> pending 且 now >= nextAt -> spSyncRun
    |       snapshot  -> spec.manual 跳过; spec.busy 跳过; now - lastRun >= interval -> spSyncRun
    |       stream    -> 每 tick 由域自己的 st.busy 控制 (日志/审计增量拉)
    v
  spSyncRun(spec)                       (62 行)
    |-- spSyncDedupFetch(url, opts)     (SP.sync.dedup 去重)
    |-- pick(data) -> patch
    |-- apply(patch) 写回 SP.<field> 或 SP.cfg 子属性
    `-- 比较 sig -> 变了 -> spSyncRenderQueue(spec)
    v
  spSyncRenderQueue -> setTimeout 50ms -> spSyncRenderFlush(sec)
    |-- spSyncRenderHeld(sec)            [DOM: activeElement / querySelector data-sync-dirty]
    |-- SEC_CONTAINERS[sec]              [#spCacheBody 等 7 组容器]
    `-- SEC_RENDER[sec]()                调用该分区渲染函数 (spRenderCache / spRenderFolders / ...)
```

### 4.2 `SEC_CONTAINERS` 与 `SEC_RENDER` 是总线与 DOM 的桥

`SEC_CONTAINERS` (9082 行) 7 个键, `SEC_RENDER` (9065 行) 8 个键 (`global` 是额外的角标域), 两者共同构成 "总线知道该画哪一块" 的唯一映射表. 分区清单 `SP_SECS` (17417 行) 9 个: `cue`, `folders`, `users`, `thumb`, `cache`, `play`, `search`, `log`, `admin`. 注意 `thumb` 与 `cache` 在 `SEC_RENDER` 里合并到 `cache` 键, `cue` 没有渲染入口 (它是静态预览区).

### 4.3 同步总线的 DOM 触达点 (全部 10 行, 4 个函数)

口径: 8940-9820 行内, 含 `document.` / `querySelector` / `getElementById` / `$(` 之一的行 (按**行**计 10 行; 按**正则匹配次数**计 15 次: `document.` 7, `querySelector` 7, `getElementById` 1, `$(` 0). 下面按行列出:

| 行 | 函数 | 内容 |
| --- | --- | --- |
| 9105 | `spSyncRenderHeld` | `document.activeElement` |
| 9107 | `spSyncRenderHeld` | `document.querySelector(sel)` |
| 9109 | `spSyncRenderHeld` | `box.querySelector('[data-sync-dirty="1"]')` |
| 9140 | `spSyncRenderFocusTimeout` | `document.activeElement` |
| 9148 | `spSyncRenderFocusTimeout` | `document.getElementById(rec.id)` |
| 9152 | `spSyncRenderFocusTimeout` | `document.querySelector(sel)` |
| 9154 | `spSyncRenderFocusTimeout` | `box.querySelectorAll('input,textarea')` |
| 9191 | `spSyncClearAllDirty` | `document.querySelector(box)` |
| 9193 | `spSyncClearAllDirty` | `root.querySelectorAll('[data-sync-dirty="1"]')` |
| 9203 | `spSyncWatchDirty` | `Object.values(SEC_CONTAINERS).flat().map((s) => document.querySelector(s))` |

按函数: `spSyncRenderHeld` 3 行, `spSyncRenderFocusTimeout` 4 行, `spSyncClearAllDirty` 2 行, `spSyncWatchDirty` 1 行. 33 个 `spSync*` 顶层函数的构成是 **4 (上面 4 个) + 28 (其余零 DOM 触达) + 1 (`spSyncSecTitles`, 在总线段之外, 17444 行, 15 行, 6 行内 7 次 DOM 匹配)** = 33. 前版写 "其余 29 个 0 处" 与 4+29+1=34 矛盾, 实为 28 个. 8940-9820 窗口内**完整函数体** 30 个 (不是 29 个): 31 个 `spSync*` 起点在 8947-9806 之内, 其中 `spSyncRegisterSpecs` (9806 起) 终点在 10068, 超出窗口; 窗口外 `spSyncIdx` (8047) 与 `spSyncSecTitles` (17444). `spSyncRegisterSpecs` 实际 263 行 (9806-10068).

### 4.4 总线区域外的 `SP.sync` 引用

总线段 (约 8940-9820 行) 之外 `SP.sync` 仍有引用: 启动序列 (`spSyncWatchDirty` / `spSyncKick` / `spSyncConnect` 等), `spApplySec` (`spSyncLeave`), `spSyncRegisterSpecs` 内读 `SP.admin` 作 gate, 以及若干渲染函数内 `SP.sync.specs[key]` 取 spec. 这说明总线**已经是**一个可抽的子系统, 只是它把状态挂在 `SP.sync` 上了.

## 5. 可安全拆分的边界

### 5.1 可先搬的候选 (词法口径 B 的 208 个, 按体量取前 15)

口径 B 全部 208 个 (303 - 95, 见 2.3): 函数体**自己不直接**出现 `SP`/`state`/存储/`fetch`/`window`/`history`/`location`/`DIR` 标识符, 也不直接读写 DOM 属性. **注意这是 "直接" 口径**: 208 个里 130 个的整个引用闭包干净 (仅顶层 function 为边, 被引用方也都不脏), 另外 78 个调到会触达 DOM 或 `SP` 的助手 (定义见 2.3; 下表 15 行的逐项结果可逐项复核). 本表两列口径: (a) "直接调用 (token 口径)" 只列以顶层 `function` 声明的助手 (按 `name(` 形式调用出现); 顶层 `const` 箭头/函数表达式助手 (如 `spEsc` 8885, `spPickHtml` 12019, `entryOpen` 21096, `sortOpen` 21598, `setOpen` 7625, `viewOpen` 21499) 即使被裸调也不列入该列. (b) "闭包" 列 = 成员数/脏数, 边只跟顶层 `function` 声明的函数 (对它们的任何非属性引用, 调用或值传递), **不展开** `const` 箭头助手 (纳入它们会改变 10 行, 数值不再发布, 见 2.3); 脏 = 按口径 A 或 51 项 DOM 属性表判触达; Clean 指闭包内除自身外没有脏成员.

| 函数 | 行数 | 行范围 | 直接调用 (token 口径) | 闭包 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `spCapPanel` | 104 | 15641-15744 | spCapLimitFormula, spNeedNumDisabled, spPermLock, spSeg, spSize | 12 成员, 4 脏 (spCapLimitFormula, spIsRemotePage, spPerm, spOwnPerms) | 不宜先动 |
| `spIdxHtml` | 54 | 9660-9713 | spCacheAgo, spIsRemotePage, spPerm, spSearchSlot, spSize | 8 成员, 4 脏 (spSearchSlot, spIsRemotePage, spPerm, spOwnPerms) | 不宜先动 |
| `spEvPanelBody` | 54 | 16429-16482 | spEvState | 2 成员, 1 脏 (spEvState) | 不宜先动 |
| `showViewerRefused` | 47 | 3865-3911 | closeViewer, convertWord, showViewerCard | 63 成员, 34 脏 | **不宜先动**: 调卡片渲染与关闭逻辑 |
| `prettyName` | 31 | 4453-4483 | (无) | 1 成员, 0 脏; 依赖顶层常量 `NAME_JUNK` | **干净候选**, 须连同 `NAME_JUNK` 搬或改参数 |
| `spFsBar` | 31 | 16824-16854 | spMoreIcon | 2 成员, 0 脏 | **干净候选**; 类名与 `data-a` 是隐式契约 |
| `spSeg` | 26 | 10659-10684 | spSecDenied, spSegLockAttrs | 7 成员, 3 脏 (spIsRemotePage, spPerm, spOwnPerms) | 不宜先动 |
| `spAddGridHtml` | 25 | 14442-14466 | spAddCardBits | 4 成员, 2 脏 (spAddCardBits, spRootAt) | 不宜先动 |
| `showViewerCancelled` | 23 | 3808-3830 | closeViewer, convertBarOff, convertWord, showViewerCard | 63 成员, 34 脏 | 不宜先动 |
| `spAddListHtml` | 23 | 14470-14492 | spAddCardBits | 4 成员, 2 脏 (spAddCardBits, spRootAt) | 不宜先动 |
| `spPushTrail` | 22 | 8265-8286 | spFrame, spNormDir | 7 成员, 3 脏 (spFrame, spFrameUrl, spCurIdx) | 不宜先动; 风险是 `spFrame` 触达 history, 不是 "共享数组" |
| `spPermAsk` | 22 | 18038-18059 | spDialog | 7 成员, 4 脏 (spDialog, spFrame, spFrameUrl, spCurIdx) | 不宜先动; `spDialog` 写 `SP.dlg` |
| `spCacheAgo` | 20 | 16170-16189 | (无) | 1 成员, 0 脏 | **干净候选** |
| `closeAllMenus` | 20 | 21672-21691 | closeEntryMenu, closeMoreMenu, closeSetMenu, closeSortMenu, closeSubMenu, closeViewMenu, subOpen | 8 成员, 7 脏 | 不宜先动; 7 个被调函数全脏 |
| `extSubLabels` | 19 | 6053-6071 | commonNamePrefix | 2 成员, 0 脏 | **干净候选** |

按闭包干净判据, 这 15 个里可先动的有 4 个: `prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels` (闭包内零脏成员). 其余 11 个作为 "体量大但闭包脏" 记录在案, 不作为批次 A 的首批. 208 个里 (仅顶层 function 为边) 闭包干净的 130 个 (见 2.3), 名单较长; 实现任务的第一步应先筛 "闭包干净且净行数 > 10" 的子集; 本节只给出前 15 的逐项核对与闭包结论, 不铺开完整名单.

**被剔出候选的 (口径 A 曾判纯但会写 DOM)**: `renderSubMenu` (172 行, 写 `vSubMenu.innerHTML`), `spBrowseRows` (55), `spFolderRows` (48), `spFolderCards` (37), `startTsPlayer` (35, 用 `MediaSource`/`addEventListener`), `fillOpenLink` (29, 写 `vLinkHint.innerHTML`). 这些不能当纯函数搬. 注意: `renderSubMenu` 体内**没有** `SP` 引用 (token 扫描 0 次); 它的真实耦合是 DOM (`vSubMenu`) 与模块级全局变量 (`subInfo`, `viewer.list`, `viewer.i` 等), 前版第 7 节称它 "按 SP 的菜单状态拼 HTML" 不实, 已改.

**重要限制**: 这些函数自己虽不碰 DOM 属性, 但多数产出 HTML 字符串, 消费方是 DOM 渲染函数; 返回值语义与 CSS 类名, `data-a` 动作名强绑定. 搬走后 `parts.json` 的归属标记会失效 (键必须与顶层函数名一一对应), 需要同步重新生成.

### 5.2 强耦合 `SP.sync` 的函数 (总数 33 个 `spSync*` + 19 个 `spSyncReg` 注册)

- 总线段完整函数体 30 个 (见 4.3; 33 个 `spSync*` 中起点在 8947-9806 且完整落在 8940-9820 内的), 其中仅 4 个直接触达 DOM.
- `spSyncRegisterSpecs` 263 行, 注册 19 个域 spec, 每个 spec 的 `apply` 写 `SP.*` 字段, `gate` 读 `SP.admin`, `fetch` 调 `spFetch`. 这个函数是总线与各业务域之间的**唯一注册点**, 也是最大耦合点.
- 若要 "总线脱离 DOM 与全局 SP", 必需步骤:
  1. 把 `SP.sync` 的 14 个子字段搬运到一个独立对象 `SyncBus` (或 `createSyncBus()` 的返回), `SP.sync` 只留引用或删;
  2. 把 4 个 DOM 触达函数 (`spSyncRenderHeld` / `spSyncRenderFocusTimeout` / `spSyncClearAllDirty` / `spSyncWatchDirty`) 改为经注入的 `domFor(sec)` / `activeElement()` / `dirtyNodes(root)` 适配器;
  3. 把 `SEC_CONTAINERS` 与 `SEC_RENDER` 从模块级常量改为总线构造时注入的配置;
  4. `SP.admin` gate 改为注入的 `isAdmin()` 回调;
  5. 19 个 spec 的 `apply` 回调仍会写 `SP.*` 字段 - 这是业务状态归属问题, 本轮不解决, 总线只负责 "调 apply".

### 5.3 与 `SET_DOC` 双宿主有关的函数

17 处分支点逐处如下 (与 2.1 的表一致, 一个不漏):

```text
6992  if (SET_DOC) { ... } else {          (设置页独立文档没有灯箱, 跳过事件绑定)
7169  if (!ours && SET_DOC && kind !== 'out' && spOpen()) ...   (混合)
7305  if (SET_DOC) {                       (独立设置页 boot 相关)
7333  if (SET_DOC) { ... } else {          (没有面包屑 / 标签页, 跳过绑定)
7977  if (SET_DOC && spCurrentTop()) ...   (混合; 在 bindGuardContinuity 内)
8163  if (!SET_DOC) return;
8188  if (!SET_DOC) spSyncKick('bgchip');
8189  if (SET_DOC) spResumeMaybeShow('pageshow:bfcache');
9738  if (SET_DOC) return;
10055 if (!SET_DOC) { ... }
20849 if (SET_DOC) { ... }
20872 setPageEl.classList.toggle('night', (spNight || (!SET_DOC && !!viewer.open)));   (混合)
20890 if (SET_DOC && !fromHistory) {       (混合)
20936 if (SET_DOC) { ... }
21693 if (SET_DOC) { ... } else {          (没有排序 / 查看 / 搜索控件, 跳过绑定)
22212 if (!SET_DOC) spSyncKick('bgchip');  (在 init 内)
22245 if (SET_DOC) { ... }                 (在 init 内)
```

前版 5.3 的逐点清单只列了 16 个并漏了 20872 行, 已补; `bindGuardContinuity` 的 SET_DOC 只有 7977 一处, `bindMultiIntercept` 没有.

两类文档的初始化只在 `init()` 里用 `SET_DOC` 分流一次, 其余是零散守卫. `bootShared / bootHome / bootSettings` 并不存在, 但**这三个名字对应的三段职责在 init() 里是可以指认的**:

```text
bootShared    <- init() 开头: adoptThemePref, spSyncWatchDirty, spSyncRegisterSpecs,
                 spSyncStart, spSyncConnect, fetch('/api/config'), applyTheme
bootSettings  <- if (SET_DOC) { ... return } 整段 (还原分区, spApplySec, openSetPage, spResumeBoot)
bootHome      <- init() 从 "以下为主页 boot" 注释到结尾的全部
```

这就是 "前端拆 boot" 在本仓库的真实落点: **不是拆文件, 而是把 init() 里三段职责显式化成三个具名函数**, 然后视需要再决定是否跨文件.

## 6. 分批迁移计划

### 批次 A: 纯工具函数 -> 新文件 (风险最低)

- 前置条件: 无. 从词法口径 B 的 208 个候选 (见 5.1) 中挑闭包干净 (逐项判据见 5.1; 仅顶层 function 为边时总量 130 个) 且 "无副作用, 只做字符串/数值变换" 的子集 (约 30-50 个, 必须逐个人工确认返回值语义; 自动口径只是粗筛).
- 改动文件: 新增 `public/sp-util.js` (零构建: `<script src="/sp-util.js">` 需 `server.js` 的 `serveStatic` 白名单加一行); `public/index.html` 删对应函数定义; `public/parts.json` 重生成; `tools/dev/parts.mjs` 扫描范围需确认.
- 等价性验证: `node test/partlint.mjs` (711 键一一对应); 纯函数级快照对比 (抽走前后同一输入同一输出); 浏览器组 `package.json` 的 `check:ui` 套件.
- 风险: `<script>` 载入顺序 (若工具函数被顶层 IIFE 立即调用, 必须放在主脚本之前); `server.js` 的静态白名单与 ETag 指纹 (`serveStatic` 按 size+mtime, 加文件要过 CSP 类检查). 回滚: 删新文件, 恢复 `index.html` 与 `parts.json` 快照.

### 批次 B: 同步总线 -> 独立模块 + DOM 适配器 (中等风险)

- 前置条件: 批次 A 完成后 (或独立进行); 需要先把 4 个 DOM 触达函数改为注入适配器, 再把 `SP.sync` 的 14 个子字段迁到 `SyncBus` 对象.
- 改动文件: 新增 `public/sp-sync-bus.js`; `index.html` 中 `SEC_CONTAINERS` / `SEC_RENDER` 变成构造参数; 19 个 spec 的注册改用 `bus.register(key, sec, spec)`; `SP.sync` 保留为指向 `bus.state` 的别名 (兼容期).
- 等价性验证: 现有 `synclive.mjs` (120 条) 与 `logpoll` / `logstreamcheck` / `logboundcheck` 是总线的行为回归; 再加一条 "总线不直接引用 `document`" 的静态断言; `sbbandleak` / `sbprobe*` 系列 (约 15 个浏览器套件) 覆盖总线 UI.
- 风险: SSE 断开/重连/停止帧的时序 (stopped, connSeq, retryTimer 三件套); `spSyncRun` 的 `sig` 比较与 `apply` 写回顺序; 19 个 spec 的 `gate` 依赖 `SP.admin` / `SP.auth` 的变化时点. 回滚: 保留原 `SP.sync` 字段名, 别名反向指向旧对象即可一步退回.

### 批次 C: init() 显式化为 bootShared / bootHome / bootSettings (中等风险, 不动文件)

- 前置条件: 无强依赖, 可与 A/B 并行设计.
- 改动文件: 仅 `public/index.html` 的 `init()` (22206 行起) 及其内联代码.
- 做法: 把 init() 里 `adoptThemePref ... applyTheme` 抽成 `bootShared()`, `if (SET_DOC) { ... return }` 抽成 `bootSettings()`, "以下为主页 boot" 到结尾抽成 `bootHome()`. 调用顺序不变: `async function init() { await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome(); }`.
- 等价性验证: `SET_DOC` 17 处分支点的行为不变 (两文档各跑一遍浏览器组); `setcheck` (9 分区渲染), `sethash`, `setovroot`, `setwrite`, `admui` 是设置页相关; `p1check` / `e2e` / `sbrealtime` 是主页相关.
- 风险: `init()` 里大量 `return` 与 `try/catch` 结构; `SET_DOC` 分支里 `return` 过早退出, 抽函数后要保留 `return true/false` 语义. 回滚: 函数体内联回 init() 即可.

### 批次 D (可延后): 删旧兼容路径

- 前置条件: A/B/C 完成且稳定跑过一轮默认全量.
- 内容: 删 `SP.sync` 别名, 删旧的 `parts.json` 生成口径, 清理 `public/index.html` 里 "旧兼容" 注释与死代码.
- 风险最高, 不在本轮.

## 7. 不建议动的部分

| 对象 | 理由 |
| --- | --- |
| `renderSubMenu` (172 行) | 函数体内 token 扫描无 `SP` 引用 (次数 0). 它是口径 A 判纯,口径 B 剔除的函数: 写 `vSubMenu.innerHTML`, 读模块级全局 `subInfo` / `viewer.list` / `viewer.i` 等, 并调 `audioLabelOf` / `extSubLabels` / `subLabel` / `syncSubScroll` 等 13 个助手; 与菜单 DOM 和这些全局强绑定, 搬走后只是换个地方读同一份隐式契约, 收益低 |
| `spSyncRegisterSpecs` (263 行) | 19 个域 spec 全在这里, 它是总线与业务域的唯一注册点. 拆它等于重写注册模型, 必须等批次 B 的 `bus.register` 设计定稿 |
| `init()` 的 `SET_DOC` 分流本身 | 两文档共享同一脚本是当前架构的刻意选择 (`ARCHITECTURE.md` 第 7 节), 不改双宿主模型 |
| `SEC_RENDER` 映射 | 8 个键对应 8 个渲染函数, 是总线的 "该画哪块" 表; 它的键与 `SP_SECS` 9 分区不一致 (`thumb` 并入 `cache`, `cue` 无入口) 是历史设计, 动它要连带改所有 `spSyncRenderQueue` 调用方 |
| `public/parts.json` 的归属模型 | 它只是定位索引 (计划原文: 不是架构事实源), 在拆分前不应按它搬函数 |

## 8. `parts.json` 的口径与角色

- 生成器: `tools/dev/parts.mjs` 的 `analyze()`. 口径: 对函数体的静态引用图闭包, 顶层 `const`/`let`/IIFE 不参与 (见 `parts.json` 的 `note` 字段).
- 当前: 711 个键 (与 711 个顶层函数一一对应, 含同行声明的 `toast`), counts `{home: 74, set: 352, both: 285}`.
- 拆分后的角色: 若批次 A/B 把函数搬出 `index.html`, `parts.json` 的 `funcs` 会出现 "文件里有但 json 里没有" 或反向. `test/partlint.mjs` 会报幽灵条目. 因此**每次搬迁后必须重新生成 `parts.json`**, 或把 `partlint` 的比对范围限定为 "仍在 index.html 内的顶层函数".
- 建议: 不要在批次 A/B 之前动 `parts.json` 的生成口径; 等搬迁完成后再决定是否扩展生成器扫描多文件.

## 9. 复算方法

以下是一次性只读脚本的做法 (在 `E:\LanShelf` 下用 node 跑, 不写仓库). 统一口径: 只要涉及 JS 语义计数, 一律先用 `tools/dev/parts.mjs` 的 `tokenize()` 对最后一个 `<script>` 块词法切分, 再在 token 流上统计; 不用文本正则, 不按花括号朴素配对.

```text
1. 顶层声明与函数数 (行首正则, 只用于 1029 与分项; 顶层函数数用下面的 token 口径):
   -> 1029 {"const":198,"let":121,"fn":646,"asyncfn":64}

2. 顶层函数切分 (token 口径, 与 tools/dev/parts.mjs 的 topLevelFunctions 同一规则):
   import { tokenize } from 'file:///E:/LanShelf/tools/dev/parts.mjs';
   对 script 做 tokenize; 括号深度 0 处遇 id 'function' 且后跟 (可选 '*' 后) 标识符与 '(' -> 记录;
   按 ( ) { } 配对跳过函数体. 结果 711 个; 与 public/parts.json 711 键一一对应.
   注意: 同行声明 (let toastTimer = 0;function toast(...)) 也在深度 0 被切出.

3. SP 字面量字段与 36 个字段的 r/w (token 口径, 见 3.1 / 3.2):
   字面量: html.slice(open+8, close) 不行, 要取 index.html 原文里 "const SP = {" 到匹配 "};" 的表达式,
   用 new Function('return (' + expr + ')')() 取 Object.keys -> 23;
   对 script 的 token 流: 遇 id 'SP'.'.'<name> (name 在 36 个内) -> 按 3.1 节的判写规则计 r 或 w, 并以
   当前所属顶层函数 (token 序号落在哪个函数的 bodyStart..bodyEnd) 记写方/读方.
   特例: SP.sync 后跟 '.' 的访问一律计 sync 的读.
   -> 36 个字段 840 次 token 出现; r + w 逐项见 3.1 / 3.2.
   SP.sync 子字段 (3.3): 对 SP . sync . <子字段> 同法统计 14 个 -> w 总计 30, r 总计 62 (93 = 30 + 62 + 1 次裸 SP.sync 读).

4. 函数纯度 (token 口径, 见 2.3):
   对 711 个顶层函数扫 bodyStart..bodyEnd:
   - 口径 A: 非属性位置出现 document / querySelector / querySelectorAll / getElementById / $ /
     SP / state / localStorage / sessionStorage / fetch / window / history / location / DIR 之一 -> 触达;
     否则纯 -> 303 纯 / 408 触达; 原因: SP 218, DOM 168, state 51, storage 47, history 22, fetch 21,
     window 20, DIR 18.
   - 口径 B: 在 303 里再剔除 "属性位置出现 DOM 属性" 的 95 个 (属性表是 2.3 节列的那 51 个标识符,
     紧跟在 '.' 之后才算; 普通对象属性如 o.src 不算) -> 208.
     208 按行数: <=10: 161, 11-30: 41, >30: 6 (spCapPanel 104, spIdxHtml 54, spEvPanelBody 54,
     showViewerRefused 47, prettyName 31, spFsBar 31).
     208 中直接使用 querySelector/querySelectorAll 的: 0.
   - 闭包 (仅顶层 function 为边): 对每个函数收集函数体内对任一顶层 function 声明的函数名的任何非属性引用
     (调用 name( 与值传递都算; 排除属性调用 foo.name 与自身), 迭代 stack 传递展开到顶层 function;
     const 箭头/函数表达式助手 (25 个: $, fileUrl, videoThumbSec, thumbStep, thumbUrl, srcsetAttrs, coverBox, esc,
     browseSource, browseMaxBytes, coverBgStyle, thumbBgStyle, moreOpen, setOpen, spOpen, spEsc, spWbrPath,
     spPickHtml, spMobileLike, spDisPick, spHasClosing, entryOpen, dpOpen, viewOpen, sortOpen) 不作为节点展开.
     若闭包 (不含自身) 内有任一脏成员 (按口径 A 或 DOM 属性判脏), 计为闭包脏.
     208 中闭包干净 130 个 (本脚本与 verifier-14 一致; verifier-13 算 131, 因其把 spViewMenuRestoreFocus 以值传给 requestAnimationFrame 的 spFocusBackTry 当边; spFrameUrl 在 spFrame 体内是直接调用, 两口径都在闭包内). 本设计不发布 withHelpers 数值 (含箭头助手时 15 行中 10 行会变, 且取决于助手自身是否再展开; 见 2.3); 4 个干净候选两套定义下不变.
   前版 (280/302/213) 作废: 早期用花括号朴素配对, 受字符串/模板/正则里的花括号干扰; 中期两套属性表
     (含/不含 querySelector, src) 混用导致 96 与 213 算术不符. 以本节为准.

5. 总线 DOM 触达 (见 4.3): 直接对行号 8940..9820 的文本行做正则 (document.|querySelector|getElementById|$()
   -> 10 行 15 次匹配; 按含 querySelector(All)/getElementById/document 任一 token 的顶层函数统计: 4 个 (在本段).
   spSync* 33 个: 由顶层函数切分后按名字 /^spSync/ 过滤; 其中 4 + 28 + 1 (spSyncSecTitles) = 33.

6. 全文触达 token 计数 (主脚本, 见 2.2):
   token 流中 id 为 document 234, $ 274, querySelector 148, querySelectorAll 62, getElementById 40,
   createElement 49, addEventListener 150, fetch 51, localStorage 53, sessionStorage 37, window 56.
   函数体内: document 197, $ 177 (合计 374), querySelector 144, querySelectorAll 59, getElementById 38.

7. SET_DOC (见 2.1 与 5.3): 对 21 个含 SET_DOC 的行逐行判是否注释 (前有 // 或位于 /* */ 内):
   代码 18 (定义 1 + 分支 17), 注释 3 (7075, 7347, 21723); 对 17 个分支读 if 括号里的条件分类:
   if (SET_DOC) 9, if (!SET_DOC) 4, 混合 4 (7169, 7977, 20872, 20890).

8. 存储键清单 (全文正则收集, 仅供参考): 30 个键, 含 fb-admin, fb-bgchip-collapsed, fb-cue-style,
   fb-grid-size, fb-lb-nav*, fb-list-size, fb-scroll, fb-sp-*, fb-sub-font, fb-theme, fb-view.
```

测量脚本在 `C:\Users\CyLin\AppData\Local\Temp\ls-inv-7f5e5582\` (系统临时目录, 不在仓库内; 关键几个: `t10-rtable2.mjs`, `t10-syncwrites3.mjs`, `t10-closure2.mjs`, `t10-208d.mjs`, `t10-setdoc.mjs`, `t10-iifes.mjs`), 结案后清理.

## 10. 决定

1. **不直接改产品代码**: 本任务只产出设计. 第 4 阶段剩余项 (前端 boot 显式化, 同步总线解耦) 各立实现任务.
2. **优先做批次 C (boot 显式化)**: 改动仅限 `init()` 一个函数体, 不新建文件, 不动 `parts.json`, 不引入 `<script>` 顺序问题, 风险最低, 且直接落实计划第 2 项 "前端再拆 bootShared / bootHome / bootSettings" 的真实含义.
3. **其后做批次 B (总线解耦)**: 这是计划第 3 项. 先做 DOM 适配器注入 (4 个函数) 再迁 `SP.sync` 字段. 批次 A (纯工具) 可并入 B 或单独.
4. **批次 D (删旧兼容) 延后**: 等 A/B/C 稳定并跑过一轮全量.
5. `parts.json` 与 `partlint` 在搬迁后必须重生成; 在此之前不修改.

## 11. 影响

- 本决定不改任何产品行为, 不改测试, 不改配置.
- `ARCHITECTURE.md` 第 7 节新增一行指向本文档.
- 后续实现任务 (T-20261216-11 起) 的 brief 应以本文档第 5/6 节为输入, 以第 9 节复算方法校验数字.
- 若后续核对发现本文档数字与当时源码不符, 以当时源码为准并修订本文档.

## 12. 验证

- `[实测]` 本文档第 2, 4, 9 节全部数字由一次性只读脚本从当前 `public/index.html` 算出, 命令见第 9 节.
- `[读码]` 状态归属表的 "主写方 / 主读方" 来自按函数名归属的 `SP.<field>` 读写扫描 (赋值上下文判写, 其余判读).
- `[读码]` 依赖方向图对应 `init()` (22206), `spEnter` (17637), `spShowSec` (17547), `spApplySec` (17501), `spLoadSec` (17555), `spSyncTick` (9236), `spSyncRun` (9301), `spSyncConnect` (9494), `spSyncRenderQueue` (9088), `spSyncRenderFlush` (9114).
- `[实测]` `node test/fwlint.mjs` 零全角; `node test/runall.mjs --only=doc` 6/6.
- 未运行浏览器组 (本任务未改产品代码, 无需).
