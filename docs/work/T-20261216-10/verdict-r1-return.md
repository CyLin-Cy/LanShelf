# T-20261216-10 独立验收结论

结论: RETURN (退回修改后再验收)

验收对象: `docs/decisions/D-20261216-02-frontend-state-ownership.md` (12 节设计文档)

验收日期: 2026-12-16

验收方式: 只读核对文档, 从当前 `public/index.html` 用独立脚本重算; 未改动产品代码, 测试, 配置或任务包既有文件.

## 逐项核对表

| 项 | 核对结论 | 证据强度 | 关键位置与说明 |
| --- | --- | --- | --- |
| A 文件形态与顶层声明 | 通过(附注: SET_DOC 分类写法有误) | [实测] | `public/index.html` 字节, 行数, 非空行, 主脚本范围, 1029 顶层声明分项, 711 函数与 `public/parts.json` 711 键一一对应, counts 均与源码一致. `SET_DOC` 总出现 21, 分支点 17 一致, 但 17 的组成写法见建议 S2. |
| B SP 状态归属表 | 不通过(阻断) | [实测] | 23 字面量字段, 13 动态属性, 去重 36, `SP.sync` 14 子字段名称与引用总数全部一致; 但 `SP.sync` 的 `gen` / `dedup` / `retryMs` 主写方写错, `sec` 写点漏 1 次, 文档未逐字段列出 r/w 数值. |
| C 函数纯度 | 不通过(阻断) | [实测] | 口径 A 303 纯 / 408 触达, 触发原因计数, 213 集合的行数分布 164/43/6 可复算; 但"303 里 96 个写 DOM 属性, 剔掉 96 个得 213"算术不成立 (303-96=207), 213 实际来自另一套属性表剔除 90 个, 且 213 内仍有 5 个函数直接调用 `.querySelector` / `.querySelectorAll`. |
| D 总线 DOM 触达 | 部分通过(数值附注) | [实测] | 8940-9820 行内 10 行 / 15 次匹配, 各模式计数与 10 行清单, `spSyncSecTitles` 15 行 7 处 DOM, `spSync*` 33 个均一致. "其余 29 个 `spSync*` 函数 0 处"错误: 实际无 DOM 触达的其余函数为 28 个, 且 4+29+1=34 与总数 33 矛盾. |
| E 依赖方向与行号 | 通过 | [实测] | 15 个指定函数/常量的当前行号全部相符; 抽查启动/分区链, 总线 SSE/渲染链, 连接关闭帧链均与源码一致. `spSyncRun` 到 `spSyncRenderQueue` 经 `spSyncReg` 设置的 `spec.render` 默认闭包, 不是 `spSyncRun` 内直接调用, 图上是合理简化. |
| F 迁移候选表 | 不通过(阻断) | [实测] | 15 个候选的行数与行范围全部命中; 文档明确写了词法口径 B 只是直接口径, 不等于可原样搬走, 该声明成立. 但多个候选的调用面描述与源码不符, 详见阻断问题 3. |
| G 不改产品代码 | 通过 | [实测] | 产品与工具文件 mtime 均早于任务窗口 2026-12-15T22:12:00Z, 窗口内仅允许的 docs 文件变化; HEAD 仍为基线 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `server.js` / `tray.ps1` 的未提交 diff 属前序任务. |
| H 口径修正历史 | 不通过(自相矛盾仍在) | [实测] | 未发现旧 `21` 字段口径或 `115` 残留; `280/302` 只作为已作废旧数字出现; 2.4 / 3.1 / 3.2 的 23 / 13 / 36 标题一致. 但 C 的 303-96 与 213 矛盾, D 的 33 与 4+29+1 矛盾, B 的写点表仍有错误, 说明纠错尚未收敛. |

## 自算数字与文档数字对照表

### A. 文件形态

| 指标 | 文档值 | 自算值 | 结果 |
| --- | --- | --- | --- |
| `public/index.html` 字节 | 1350647 | 1350647 | 一致 [实测] |
| 总行数 / 非空行 | 22324 / 21279 | 22324 / 21279 | 一致 [实测] |
| `<script>` 段 | 2 个: 41 行, 857 行 | 2 个: 41 行, 857 行 | 一致 [实测] |
| 主脚本范围 | 857-22320 (22321 为 `</script>`) | 857-22320, 脚本闭于 22321 | 一致 [实测] |
| 顶层声明 | 1029: const 198, let 121, fn 646, asyncfn 64 | 1029: const 198, let 121, fn 646, asyncfn 64 | 一致 [实测] |
| 顶层函数 / parts.json 键 | 711 / 711, 含 7434 行同行 `toast` | 711 / 711, 文件独有 0, json 独有 0 | 一致 [实测] |
| parts.json counts | home 74, set 352, both 285 | home 74, set 352, both 285 | 一致 [实测] |
| `SET_DOC` 出现 / 分支点 | 21 / 17 | 21 / 17 (代码出现 18 = 定义 1 + 分支 17, 另注释提及 3) | 总数一致; 文档括注分类有误 [实测] |

注 A1: 文档 2.1 把 17 写成 `11 处 if (SET_DOC, 5 处 !SET_DOC, 1 处定义`. 实际 17 个分支为 11 个以 `if (SET_DOC` 开头的条件, 5 个 `!SET_DOC` 条件, 另有 7169 行 `if (!ours && SET_DOC && ...)` 1 个混合条件; 定义 1 处不在分支内; 全文另有 3 处注释提及. 5.3 节逐点清单只列了 16 个, 漏 20872 行.

### B. SP 状态对象

| 指标 | 文档值 | 自算值 | 结果 |
| --- | --- | --- | --- |
| SP 字面量范围 | 8787-8864 | 8787-8864 | 一致 [实测] |
| 字面量顶层字段 | 23 (含 `selAnchor`, `inputMode`) | 23, 名称逐项一致 | 一致 [实测] |
| 动态属性 | 13 | 13, 名称逐项一致 | 一致 [实测] |
| 去重 `SP.<name>` | 36 | 36 | 一致 [实测] |
| `SP.sync` 子字段 | 14 | 14 | 一致 [实测] |
| 36 个字段引用总数 | 见 2.4 / 3.1 / 3.2 | 36/36 与 `SP.<name>` 正则总数一致 | 一致 [实测] |

说明 B1: 3.1 的 `sec` 主写方文档写 `spApplySec (1), 顶层初始 (1)`, 合计 2. 源码中 `SP.sec` 实际赋值 3 次: `spApplySec` 1 次, `init()` 的 `if (SET_DOC)` 分支内 22252 与 22254 行各 1 次. 文档漏 1 次. [实测]

说明 B2: 36 个字段总数与文档相符, 但文档正文没有逐字段打印 r/w 两个数值, 只有"引用次数"和主写方/主读方. 报告称读写拆分也列出, 与当前文档呈现不符. [读码]

### B. SP.sync 子字段写点核对

| 子字段 | 文档写点 | 自算写点 | 结果 |
| --- | --- | --- | --- |
| `gen` | `spSyncStop` / `spSyncLeave` / `spSyncRun` 递增 | `spSyncLeave` (9414), `spSyncStop` (9435); `spSyncRun` 只读 | 不一致 [实测] |
| `dedup` | `spSyncTick` / `spSyncCatchUp` / `spSyncDisconnect` | `spSyncTick`, `spSyncKick`, `spSyncRestart`, `spSyncStop`, `spSyncCatchUp`, `spSyncInvalidate`; `spSyncDisconnect` 未写 | 不一致 [实测] |
| `retryMs` | `spSyncBackoff` / `spSyncScheduleRetry` | `spSyncAuthLeave` (9486), `spSyncConnect` (9533, 9553, 9559); 前者只改 `spec.retryMs` 或未写全局, 后者仅排定时器 | 不一致 [实测] |
| `connSeq` | `spSyncConnect` 递增 | `spSyncConnect` (9496) 与 `spSyncDisconnect` (9459) 均自增 | 不完整 [实测] |
| `dirtyAt` | `spSyncMarkDirty` | `spSyncMarkDirty` (9177) 与 `spSyncClearAllDirty` (9195) | 不完整 [实测] |
| 其余 9 个 | 见 3.3 | 名称, 引用次数, 写点一致 | 一致 [实测] |

### C. 函数纯度

| 指标 | 文档值 | 自算值 | 结果 |
| --- | --- | --- | --- |
| 词法口径 A 纯 / 触达 | 303 / 408 | 303 / 408 | 一致 [实测] |
| A 触发原因 | SP 218, DOM 类 168, state 51, 存储 47, history/location 22, fetch 21, window 20, DIR 18 | 218, 168, 51, 47, 22, 21, 20, 18 | 一致 [实测] |
| 口径 A 里仍用 DOM 属性的函数 | 96 | 96 (属性表含 querySelector, querySelectorAll, src 等) | 可复现 [实测] |
| 文档所称口径 B 候选 | 213 | 只有将属性表换成不含 querySelector, querySelectorAll, src 的另一套并剔除 90 个时才得 213 | 口径不一致 [实测] |
| 303 - 96 | 文档未写结果, 却称剔除后为 213 | 207 | 算术矛盾 [实测] |
| 213 的行数分布 | <=10: 164, 11-30: 43, >30: 6 | 213 集合为 164/43/6; 若按 96 剔除后的 207 集合为 161/41/5 | 分布只对 213 集合成立 [实测] |
| 213 内仍直接使用 DOM 查询函数的个数 | 文档声称 0 | 5: `setViewerControls`, `spSelRangeTo`, `spSelTotal`, `spSelAll`, `menuItems` | 不一致 [实测] |
| `spFsBar` | 同时被描述为 96 里会读写 DOM 属性, 又列入 213 的 5.1 候选 | `.src` 出现在 `o.src`, 是普通选项对象属性; 两套脚本分别把它归入 96 与 213 | 自相矛盾 [实测] |

注 C1: 96 个里包含 6 个只被旧属性表命中而未被生成 213 的属性表命中的函数: `setViewerControls`, `spSelRangeTo`, `spSelTotal`, `spSelAll`, `menuItems` (均因 `.querySelector` / `.querySelectorAll`), `spFsBar` (因 `.src`). 前 5 个仍在 213 里, 所以 213 不满足"不直接读写 DOM 属性". [实测]

### D. 总线 DOM 触达

| 指标 | 文档值 | 自算值 | 结果 |
| --- | --- | --- | --- |
| 8940-9820 匹配行 / 匹配次数 | 10 行 / 15 次 | 10 行 / 15 次: document. 7, querySelector 7, getElementById 1, `$(` 0 | 一致 [实测] |
| 10 行位置 | 9105, 9107, 9109, 9140, 9148, 9152, 9154, 9191, 9193, 9203 | 逐行一致 | 一致 [实测] |
| 按函数行数 | Held 3, FocusTimeout 4, ClearAllDirty 2, WatchDirty 1 | 一致 | 一致 [实测] |
| `spSyncSecTitles` | 17444, 15 行, 7 处 DOM | 17444-17458 共 15 行, 6 行内 7 次匹配 | 一致 [实测] |
| `spSync*` 顶层函数总数 | 33 | 33 | 一致 [实测] |
| 其余无 DOM 触达的 `spSync*` | 其余 29 个 0 处 | 28 个 (33 减去 4 个总线内触达和 `spSyncSecTitles`) | 不一致 [实测] |
| 8940-9820 内完整函数体 | 5.2 写总线核心 29 个 | 30 个完整在窗口内, 31 个起点在 8947-9806; 窗口外为 `spSyncIdx` (8047), `spSyncSecTitles` (17444); `spSyncRegisterSpecs` 起于 9806, 终于 10068 | 29 无法复现 [实测] |

注 D1: 33 = 4 个总线 DOM 函数 + 28 个其余零触达函数 + 1 个总线外带 DOM 的 `spSyncSecTitles`; 文档"其余 29 个 0 处"加"另有 1 个在总线外"合计 4+29+1=34, 与之声明的 33 冲突. [实测]

### E. 行号与调用链

| 符号 | 文档行号 | 自算行号 | 结果 |
| --- | --- | --- | --- |
| `init` | 22206 | 22206 | 一致 [实测] |
| `spApplySec` | 17501 | 17501 | 一致 [实测] |
| `spLoadSec` | 17555 | 17555 | 一致 [实测] |
| `spShowSec` | 17547 | 17547 | 一致 [实测] |
| `spEnter` | 17637 | 17637 | 一致 [实测] |
| `spSyncConnect` | 9494 | 9494 | 一致 [实测] |
| `spSyncTick` | 9236 | 9236 | 一致 [实测] |
| `spSyncRun` | 9301 | 9301 | 一致 [实测] |
| `spSyncRenderQueue` | 9088 | 9088 | 一致 [实测] |
| `spSyncRenderHeld` | 9102 | 9102 | 一致 [实测] |
| `spSyncRenderFlush` | 9114 | 9114 | 一致 [实测] |
| `spSyncStart` | 9285 | 9285 | 一致 [实测] |
| `spSyncStop` | 9432 | 9432 | 一致 [实测] |
| `spSyncReg` | 9636 | 9636 | 一致 [实测] |
| `spSyncRegisterSpecs` | 9806 | 9806 | 一致 [实测] |

注 E1: 抽查 3 条链均成立: (1) `init` 依次调 `spSyncWatchDirty`, `spSyncRegisterSpecs`, `spSyncStart`, `spSyncConnect`; `SET_DOC` 分支读 sessionStorage 后调 `spApplySec` -> `openSetPage` -> `spResumeBoot`; (2) `spEnter` -> `spLoadConfig` -> `spShowSec` -> `spApplySec` + `spLoadSec` -> `spSyncRestart('roots' / 'browse')` -> `spRenderFolders`; (3) `spSyncTick` -> `spSyncRun` -> `spSyncRun` 内 `spec.render()` (默认由 `spSyncReg` 绑为 `spSyncRenderQueue`) -> 50ms `spSyncRenderFlush` -> `spSyncRenderHeld` -> `SEC_RENDER[sec]()`; `spSyncConnect` 收到 `shutdown` 帧置 `SP.sync.stopped` 并 `spSyncDisconnect('shutdown')`. [实测 / 读码]

### F. 15 个候选函数

| 函数 | 文档行数 / 行范围 | 自算行数 / 行范围 | 结果 |
| --- | --- | --- | --- |
| `spCapPanel` | 104 / 15641-15744 | 104 / 15641-15744 | 一致 [实测] |
| `spIdxHtml` | 54 / 9660-9713 | 54 / 9660-9713 | 一致 [实测] |
| `spEvPanelBody` | 54 / 16429-16482 | 54 / 16429-16482 | 一致 [实测] |
| `showViewerRefused` | 47 / 3865-3911 | 47 / 3865-3911 | 一致 [实测] |
| `prettyName` | 31 / 4453-4483 | 31 / 4453-4483 | 一致 [实测] |
| `spFsBar` | 31 / 16824-16854 | 31 / 16824-16854 | 一致 [实测] |
| `spSeg` | 26 / 10659-10684 | 26 / 10659-10684 | 一致 [实测] |
| `spAddGridHtml` | 25 / 14442-14466 | 25 / 14442-14466 | 一致 [实测] |
| `showViewerCancelled` | 23 / 3808-3830 | 23 / 3808-3830 | 一致 [实测] |
| `spAddListHtml` | 23 / 14470-14492 | 23 / 14470-14492 | 一致 [实测] |
| `spPushTrail` | 22 / 8265-8286 | 22 / 8265-8286 | 一致 [实测] |
| `spPermAsk` | 22 / 18038-18059 | 22 / 18038-18059 | 一致 [实测] |
| `spCacheAgo` | 20 / 16170-16189 | 20 / 16170-16189 | 一致 [实测] |
| `closeAllMenus` | 20 / 21672-21691 | 20 / 21672-21691 | 一致 [实测] |
| `extSubLabels` | 19 / 6053-6071 | 19 / 6053-6071 | 一致 [实测] |

说明 F1: 行数全部按 token 词法边界复核, 与文档逐个一致. 调用面描述有多处不实, 见阻断问题 3. 被剔出候选的 `renderSubMenu` 172 行, `spBrowseRows` 55, `spFolderRows` 48, `spFolderCards` 37, `startTsPlayer` 35, `fillOpenLink` 29 与源码一致. [实测]

### G. 产品文件 mtime

| 文件 | mtime UTC | 早于 2026-12-15T22:12:00Z |
| --- | --- | --- |
| `public/index.html` | 2026-12-14T17:14:36Z | 是 [实测] |
| `public/app.css` | 2026-12-14T17:15:03Z | 是 [实测] |
| `public/parts.json` | 2026-12-14T23:53:44Z | 是 [实测] |
| `tools/dev/parts.mjs` | 2026-12-14T23:50:30Z | 是 [实测] |
| `server.js` | 2026-12-15T21:25:22Z | 是 [实测] |
| `tray.ps1` | 2026-12-15T21:30:07Z | 是 [实测] |
| `tray-supervisor.ps1` | 2026-12-15T21:29:51Z | 是 [实测] |

注 G1: 扫描 `public/`, `test/`, `tools/`, `src/`, `server.js`, `tray*.ps1` 等, 窗口 22:12:00Z 之后无文件 mtime 变化; 窗口内变化的只有 `docs/work/T-20261216-10/{brief,report,status}.md`, `docs/current/ARCHITECTURE.md`, 以及本验收的 `docs/work/T-20261216-10/verdict.md`. HEAD 与基线一致. [实测]

### H. 旧数字与自洽性

| 检查 | 结果 |
| --- | --- |
| 旧字段数 21 / 动态数 15 / 旧纯度 280, 302, 115 | 未作为当前事实残留; `280/302` 只在 2.3 与 9.3 的"已作废"说明里; `105` 只出现在行号 9105. [实测] |
| 标题与正文单位 | 2.4 写 23 + 13 = 36, 3.1 标题 23, 3.2 标题 13, 3.3 标题 14; 一致. [读码] |
| 内部自相矛盾 | C 的 303-96 与 213 冲突; D 的 33 与 4+29+1 冲突; B 的写点错误仍存在. 不通过. [实测] |

## 测试复跑表

| 套件 / 命令 | 结果 | 耗时 |
| --- | --- | --- |
| `node test/fwlint.mjs` | `[ok] fwlint 363 文件, 零全角`, exit 0 | 0.32s |
| `node test/runall.mjs --only=doc` | 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint), SUMMARY 6/6, exit 0 | 4.2s (套件自报总耗时) |
| `node test/commentlint.mjs` | 扫描 111 文件, 违规 5 处 (基线 32), exit 1. 5 处均为既有 `public/index.html` 两处与 `test/measure-q1.mjs`, `test/setcheck.mjs`; 新设计文档 0 违规 | 3.62s |

注 T1: `commentlint` 单独运行时只要 bad>0 就 `process.exit(1)`, 即使违规数低于基线; `runall` 将其按基线阈值视为通过. 这不是本次验收引入的失败. [实测]

## 发现的问题

### 阻断 (4 项)

1. C 口径与候选集合自相矛盾, 213 不可按文档规则复现. [实测] 文档 2.3 与 9.3 写 "口径 A 的 303 个里 96 个仍会写 DOM 属性, 把这 96 个剔掉得 213"; 303-96=207. 独立脚本显示: 按作者旧属性表 (含 querySelector, querySelectorAll, src 等) 剔除为 96 个, 余 207; 213 实际来自另一套属性表 (不含 querySelector, querySelectorAll, src) 剔除 90 个. 而且 213 集合里仍有 5 个函数直接使用 `.querySelector` 或 `.querySelectorAll`: `setViewerControls`, `spSelRangeTo`, `spSelTotal`, `spSelAll`, `menuItems`; `spFsBar` 因 `o.src` 被前一套表判为 DOM 命中却被放进 213 并列入 5.1 前 15. 这直接推翻 2.3 "真正不触达 DOM 属性 = 213" 和 5.1 "口径 B 的 213 个" 的筛选前提. 同样错误也写在 9.3 复算说明与 report.md. 必须统一一套可重算属性表, 重新给出剔除数与候选集合, 并修正 5.1 排名与行数分布.

2. `SP.sync` 子字段写点与 `sec` 写点错误, 状态归属表不能逐项对齐源码. [实测] `gen` 文档写 `spSyncStop` / `spSyncLeave` / `spSyncRun` 递增, 实际只有 `spSyncLeave` 与 `spSyncStop` 自增, `spSyncRun` 只读; `dedup` 文档写 `spSyncTick` / `spSyncCatchUp` / `spSyncDisconnect`, 实际写点为 `spSyncTick`, `spSyncKick`, `spSyncRestart`, `spSyncStop`, `spSyncCatchUp`, `spSyncInvalidate`, `spSyncDisconnect` 不写; `retryMs` 文档写 `spSyncBackoff` / `spSyncScheduleRetry`, 实际全局 `SP.sync.retryMs` 写点为 `spSyncAuthLeave` 与 `spSyncConnect` (`spSyncBackoff` 改的是 `spec.retryMs`, `spSyncScheduleRetry` 只读全局并操作 `retryTimer`). 另外 3.1 的 `sec` 实际 3 次赋值 (`spApplySec` 1 次 + `init` 内 2 次), 文档只写 `spApplySec (1), 顶层初始 (1)`. 该表是设计核心交付, 写方错误会误导 5.2 迁移 `SP.sync` 14 子字段的边界. 必须逐项用同一 token/词法口径重算并修正.

3. 5.1 候选调用面与第 7 节不建议动理由多处与源码不符. [读码 / 实测]
   - `showViewerRefused`: 文档只写 "调 `convertWord` (纯)", 实际还直接调用 `showViewerCard` (触达 document / getElementById / innerHTML 等) 与 `closeViewer` (触达 document / `$` / history); 不能作为仅需核对 `gb2`/`gb1` 的候选.
   - `spPushTrail`: 文档写 "调 `spNormDir`" 并称 "修改共享数组有副作用". 实际函数内只操作局部数组, 没有修改共享数组; 它调用 `spFrame`, 后者使用 `history.state` / `history.pushState`. 真实风险是 history 触达, 不是共享数组.
   - `prettyName`: 文档写 "只用 `String`/`split`/`replace`"; 实际还依赖顶层常量 `NAME_JUNK` (4446 行, 在函数体外) 并使用正则 `.exec` / `.test` 等方法. 作为 "最干净候选可先行" 需注明连同 `NAME_JUNK` 数据一起搬或改为参数.
   - `closeAllMenus`: 实际调用还包括 `closeSortMenu`, `closeViewMenu`, `closeSetMenu`, `closeMoreMenu`; 文档列出的 `handleViewportChange` 只出现在注释里. 结论 "不可直接搬" 仍成立, 但调用面清单不实.
   - `spCapPanel` 漏 `spCapLimitFormula` (读 `SP.thumb`) 与 `spSize`; `spAddGridHtml` / `spAddListHtml` 漏 `spAddCardBits` (读 `SP.add`); `spSeg` 经 `spSecDenied` -> `spIsRemotePage` / `spPerm` 间接读 `SP`, 文档虽标候选但未提示闭包含 SP. 结论多数仍偏保守, 但调用面没有按源码逐项核对.
   - 第 7 节表格称 `renderSubMenu` "按 `SP` 的菜单状态拼整块 HTML"; token 扫描其函数体内没有任何 `SP` 引用 (读取的是顶层 `subInfo`, `viewer` 等与 DOM `vSubMenu`), 真实耦合是 DOM 与模块级全局变量, 不是 `SP`. 第 7 节理由需改写.

4. 2.5 的启动 IIFE 清单不实, 影响对启动结构和批次 C 边界的事实描述. [实测 / 读码] 文档 2.5 称 "全文件只有两个在括号深度 0 的 IIFE: 14636 行匿名与 21855 行箭头, 主启动是 22206 行 init"; 背景第 1 节也称 "(async function init() 加两段具名/匿名 IIFE". 实际独立语句 IIFE 至少 6 个: `bindGuardContinuity` (7972-7982), `bindMultiIntercept` (7999-8017), 14636 匿名 (14636-14769), `spWire` (19000-19422), 21855 箭头 (21855-21878), `init` (22206-22320); 另有赋值给 `const` 的 IIFE `WEBP_OK` (1040 起), `THUMB_NO_IMG` (1127 起), `cueStyle` (8419 起), `FBC` (8614-8768). 全文件 `})();` 闭包 12 处 (含 head 第 82 行). `bindGuardContinuity` 与 `bindMultiIntercept` 内部还包含 `SET_DOC` 分支. 不能继续写 "只有两个". 必须重列启动/顶层 IIFE 清单, 并说明批次 C 只抽 `init()` 时其余 IIFE 的角色.

### 建议 (6 项)

1. D 项余量数字小错需一并修正. [实测] 33 个 `spSync*` 中直接触达 DOM 的是 5 个 (4 个在总线段 + `spSyncSecTitles` 在 17444), 其余零触达 28 个, 不是 29 个; 8940-9820 内完整函数体 30 个, 不是 29 个 (31 个起点在 8947-9806, 其中 `spSyncRegisterSpecs` 终点 10068). 改动不影响总线解耦方案, 但会让所有计数复核不通过.

2. A 项 `SET_DOC` 分类写法与 5.3 清单小错. [实测] 21 次出现 = 18 次代码出现 + 3 处注释提及; 代码 = 1 处定义 + 17 处分支; 17 分支 = 11 个 `if (SET_DOC` 开头 + 5 个 `!SET_DOC` + 7169 行 1 个 `if (!ours && SET_DOC && ...)`; 括注中的 "1 处定义" 不是分支. 5.3 逐点清单少 20872 行.

3. 2.2 的按函数 DOM 触达统计仍用 "花括号配对截取", 与紧接其后的 2.3 "朴素配对不可靠" 自相抵触. [实测] 复现 2.2 的 207 函数 / document. 200 / querySelector 204 / `$(` 152 / 合计 352 需要沿用朴素行级配对; 改用 `tokenize()` 后为 189 函数 / document. 197 / querySelector 144 / `$(` 152 / document+`$` 349. 建议 2.2 标明方法与局限, 或统一改词法口径重算.

4. 3.1 的 r/w 规则对注释不安全, 且文档未真正列出每字段 r/w 两列. [实测 / 读码] 按 `w = 紧跟 =, +=, -=, ++, --` 的文本规则会把注释 `SP.cfg -- ...` (10534 行) 当成写, 把注释 `SP.adm = /api/admin/config ...` (17840 行) 当成写, 使作者自己的扫描输出 `cfg w=8`, `adm w=4`; 真实代码写点分别为 7 与 3. 文档 3.1 只列了函数写方, 恰好避开了这两个假阳性, 但未说明, 且报告声称 r/w 拆分已列出. 建议改用 token 分类并显式增加 r/w 两列或删除 "也列出" 的表述.

5. 3.3 其它小遗漏. [实测] `connSeq` 除了 `spSyncConnect` 还由 `spSyncDisconnect` 自增; `dirtyAt` 除了 `spSyncMarkDirty` 还由 `spSyncClearAllDirty` 赋值为 `{}`; `stopped` 写点建议直接写函数名 `spSyncConnect` 而不是仅写事件描述; `sync` 的引用次数 96 属于全文正则计数, 其中包含注释提及, 建议在口径说明中标注.

6. report.md 的复跑数字需与验收对齐. [实测] report 写 `fwlint 362 文件`, 当前复跑为 363 文件 (报告落盘后 status.md 落盘可解释 1 个差, 建议注明测量时点); report 未说明 `commentlint` 单独运行 exit 1 的事实; report 把本次 `SP.sync` 写点和 213 集合当作已核对通过, 与独立复算不符. 这些差异需随设计文档修订一并更新.

## 未覆盖范围

- 未运行浏览器组 (`check:ui`, e2e, synclive 等) 与默认全量测试, 未启动或调用真实托盘, 未触碰真实服务与 PID 10724 / 16420.
- 未验证未来批次 A/B/C 迁移后的行为等价性, 未做被调用方传递闭包计算; 只核对文档现有数字, 调用链与表项.
- 未逐条验证第 6 节每批回滚和每项测试描述的实际可执行性, 未验证所有业务语义描述 (例如 `spEvPanelBody` 的 HTML 产物, `spCapPanel` 每个字段语义).
- 未执行 git add / commit / push / checkout / stash / restore; git status / mtime 仅只读查看.

## 与 report.md 的差异汇总

- report.md 第 2 条称对 36 个字段 "读/写拆分也列出" 且核对相符; 实际文档没有逐字段 r/w 数值列, 且 `SP.sync` 3 个子字段写点和 `sec` 写次数独立复算不符 (见阻断 2).
- report.md 称词法口径 B 为 213 并视为已纠正, 未发现 303-96=207 的算术矛盾, 也未发现 213 中仍有 5 个 DOM query 使用者与 `spFsBar` 双重归类 (见阻断 1).
- report.md 第 4 条重复 "33 个中 4 个触达, 其余 29 个 0 处, 另有 1 个 `spSyncSecTitles`" 的矛盾; 实际 28 个零触达, 33 = 4 + 28 + 1 (见建议 1).
- report.md 记录 `fwlint 362 文件`; 当前独立复跑为 363 文件, 报告时点与 status.md 落盘时间差可解释, 但未在报告中注明时点 (见建议 6).
- report.md 记录 `commentlint` 违规 5 处 (基线 32) 与复跑数值一致; 其单独运行 exit code 为 1, report 未写出 exit code.
- report.md 提及的临时目录 `C:\Users\CyLin\AppData\Local\Temp\ls-inv-7f5e5582` 在验收时仍存在, 与 report 末尾 "未清理" 一致; 本验收未触碰该目录内文件.
- report.md 关于产品文件 mtime 的数值与本验收实测一致: `public/index.html` 2026-12-14T17:14:36Z, `public/app.css` 2026-12-14T17:15:03Z, `public/parts.json` 2026-12-14T23:53:44Z, `tools/dev/parts.mjs` 2026-12-14T23:50:30Z, `server.js` 2026-12-15T21:25:22Z, `tray.ps1` 2026-12-15T21:30:07Z, `tray-supervisor.ps1` 2026-12-15T21:29:51Z.
- report.md 第 1 条 "工程文件未新增" 与 G 项窗口扫描一致; 但 2.5 的 IIFE 数量问题 report 未记录 (见阻断 4).

## 验收者声明

- 本次验收只读复核. 唯一新增的仓库文件是 `docs/work/T-20261216-10/verdict.md`; 未修改设计文档, brief, report, status, 任何产品文件, 测试, 配置或后端文件.
- 偏差披露: 制作临时脚本时曾误在仓库根创建名为 `{}` 的空文件 (`E:\LanShelf\{}`), 已立即删除并确认不存在; 未写入任何内容, 未改动任何既有文件. 交付前仓库新增文件仅 `verdict.md`.
- 未执行 git add / commit / push / checkout / stash / restore; 未启动真实托盘, 未运行 `启动托盘.vbs`; 未杀, 未重启, 未向 PID 10724 与 16420 发送任何信号, 仅用只读 `Get-Process` 查看其存在.
- 未写真实 `config/`, `logs/`, 缓存目录; 独立重算脚本放在 `%TEMP%\verifier12-ad494518`, 写 verdict 后已删除. `runall` 自带的临时日志位于 `%TEMP%\lanshelf-check` (测试框架行为, 不在仓库).
- 证据强度标注: 实测为执行命令或脚本得到; 读码为阅读当前源码; 文档为转述任务包或报告. 所有行号以当前 `public/index.html` 与设计文档为准, 属易漂移事实.
