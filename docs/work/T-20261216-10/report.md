# T-20261216-10 员工报告

任务编号: T-20261216-10

对应任务要求: 为 `LanShelf 分阶段整改计划` 第 4 阶段第 2 项 (前端 boot 拆分) 与第 3 项 (同步总线脱离 DOM 与全局 `SP`) 产出前置结构与状态归属设计. 不改产品代码.

## 修改文件

- 新增 `docs/decisions/D-20261216-02-frontend-state-ownership.md` (设计文档本体, 含背景/事实基线/状态归属表/依赖方向/可拆边界/分批迁移/不建议动/parts.json 口径/复算方法/决定/影响/验证).
- `docs/current/ARCHITECTURE.md` 第 7 节新增一行指向该设计文档 (摘要 `SP` 23 声明字段 + 13 动态属性, `SP.sync` 14 子字段, 33 个 `spSync*` 中 4 个直接触达 DOM).
- `docs/work/T-20261216-10/brief.md` (管理者写的任务包, 按实测修正了候选事实: `SP` 字面量字段 23 而非 21, 动态 13 而非 15; 总线 DOM 触达函数列表把 `spSyncRenderFlush` 改为 `spSyncRenderFocusTimeout`).
- `docs/work/T-20261216-10/status.md` (本任务状态).
- 未修改 `public/index.html`, `public/app.css`, `public/parts.json`, `tools/dev/parts.mjs`, 任何测试文件, 任何后端文件 (产品文件 mtime 均早于本任务窗口, 见"实际执行的检查").

## 对应任务要求 (逐条对照)

### 1. 设计文档落盘且含 8 节内容

满足. `docs/decisions/D-20261216-02-frontend-state-ownership.md` 12 节:

| 节 | 内容 |
| --- | --- |
| 1 背景 | 第 4 阶段 5 项现状, 为什么先设计 |
| 2 事实基线 | 文档形态, DOM 触达规模, 函数纯度 (词法两档), `SP` 状态对象, 启动序列 |
| 3 状态归属表 | 23 个字面量字段 + 13 个动态属性 + `SP.sync` 14 子字段 |
| 4 依赖方向 | 两条主链 ASCII 图; `SEC_CONTAINERS`/`SEC_RENDER` 桥; 总线 DOM 触达 10 行逐行列出; 总线外引用 |
| 5 可安全拆分边界 | 候选 15 个带调用面; 剔出的 6 个; 总线解耦 5 步; `SET_DOC` 17 分支点分布 |
| 6 分批迁移计划 | A (纯工具->新文件), B (总线解耦), C (init 显式化), D (删旧兼容, 延后) 各带前置/改动/验证/风险/回滚 |
| 7 不建议动 | 6 项 |
| 8 parts.json 口径 | 711 键含同行 `toast`, 搬迁后必须重生成 |
| 9 复算方法 | 5 段命令与期望输出 |
| 10 决定 | 先 C 后 B, A 并入 B 或单独, D 延后 |
| 11 影响 | 不改行为; 后续任务 brief 以第 5/6/9 节为输入 |
| 12 验证 | 证据强度列表 |

### 2. 数字可复算

满足. 测量脚本在 `C:\Users\CyLin\AppData\Local\Temp\ls-inv-7f5e5582\` (`t10-inv.mjs`, `t10-verify.mjs`, `t10-spkeys.mjs`, `t10-fields.mjs`, `t10-fnstat.mjs`, `t10-lexpure.mjs`, `t10-lexpure2.mjs`, `t10-lexpure3.mjs`, `t10-cleanrows.mjs`, `t10-spsync.mjs`, `t10-rw.mjs`, `t10-domhits.mjs`, `t10-domhits2.mjs`, `t10-struct.mjs` 等). 设计文档第 9 节给出每条命令与期望输出.

核对过程中**发现并修正了自己三轮错误**, 之后 verifier-12 独立验收给出 **RETURN**, 列出 4 项阻断, 又按其意见做了第四轮统一口径重算. 完整历程:

- **第一轮 (正则/行首口径错)**: 起初用 "行首两空格取键" 数 `SP` 字面量字段得 21, 用正则数 `spSync*` 得 "33 个其中 32 个在主脚本" 等. 改用 `new Function` 求值字面量 `Object.keys` 得 **23** (漏了同行声明的 `selAnchor`, `inputMode`); 三个来源 (21 + 15 vs 23 + 13) 都是 36, 但分类错. 已改.
- **第二轮 (纯度口径错, 更严重)**: 起初用 "按花括号配对截函数体" 判纯, 得 280/302; 又用 "口径 A 的 303 个中不含 DOM 属性" 试图纠正. 复核时发现朴素配对受字符串, 模板文本, 正则里的花括号与 `function` 关键字干扰, 截出的 "函数体" 边界会串到别的函数 (例如 `showViewerRefused` 的截取里混进了 `gb2`/`gb1` 的闭包). 改用 `tools/dev/parts.mjs` 的 `tokenize()` (处理注释/字符串/模板/正则) 重算: 口径 A 303 纯 / 408 触达.
- **第四轮 (verifier-12 RETURN 后, 统一口径)**: verifier-12 指出第二轮交付的 "96 剔除 -> 213" 算术不成立 (303-96=207), 213 来自另一套属性表, 且 213 里仍有 5 个函数直接使用 `.querySelector` / `.querySelectorAll`, `spFsBar` 因 `o.src` 被两套表分别归两面. 复核属实. 本轮统一为**一套** DOM 属性表 (51 个标识符紧跟在 `.` 后, 不含 `querySelector`/`querySelectorAll`/`src` 等, 完整表见设计文档 2.3), 重算: 303 中 95 个命中该表 -> **口径 B = 303 - 95 = 208**; 208 中直接使用 querySelector/querySelectorAll 的 **0 个**; 按行数 `<=10` 161, `11-30` 41, `>30` 6; 再新增**引用闭包**判据. 闭包定义与合计经 verifier-13/14 两轮校正后定为: 只跟顶层 function 声明的边 (对它们的任何非属性引用, 调用或值传递), 208 中闭包干净 130 个 (verifier-14 与本脚本一致); 303 池总数不作断言. 把 25 个 const 箭头助手也纳入时 15 行中有 10 行会变, 本设计不发布该口径数值. 5.1 表 15 行逐项值与 verifier-14 一致 (spPushTrail 7/3, spPermAsk 7/4 等), 4 个干净候选 (prettyName, spFsBar, spCacheAgo, extSubLabels) 不变; 此前写过的 132/208,193/303,130/190,withHelpers 119 均已作废.
- **第三轮 (误把直接口径当传递闭包)**: 写 5.1 时把 15 个候选都标了 "可搬". 抽查后发现 `spPermAsk` 调 `spDialog` (写 `SP.dlg`), `closeAllMenus` 调 `entryOpen`/`closeEntryMenu`/`subOpen`/`subClose`/`sortOpen` 等全部碰 DOM, `spCapPanel` 调 `spPermLock`/`spSeg`/`spNeedNumDisabled`, `spIdxHtml` 调 `spSearchSlot`/`spPerm`. verifier-12 进一步指出多处调用面不实: `showViewerRefused` 还直接调 `showViewerCard` / `closeViewer`; `spPushTrail` 调 `spFrame` (history) 与 `spNormDir`, 并不修改共享数组; `prettyName` 依赖顶层 `NAME_JUNK`; `closeAllMenus` 还调 `closeMoreMenu` / `closeSetMenu` / `closeSortMenu` / `closeViewMenu` (无 `sortOpen`, `handleViewportChange` 只在注释里); `spCapPanel` 还调 `spCapLimitFormula` / `spSize`; `spSeg` 还调 `spSegLockAttrs`; `spAddGridHtml` / `spAddListHtml` 调 `spAddCardBits`; 第 7 节称 `renderSubMenu` 读 `SP`, token 扫描它体内 `SP` 0 次. 本轮全部按 token 调用列表重写 5.1 的 "直接调用 (token 口径)" 与 "闭包" 两列, 并把 15 个候选结论改为: 闭包干净的 4 个 (`prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels`), 其余 11 个标 "不宜先动". 第 7 节 `renderSubMenu` 的理由已改为 DOM 与模块级全局 (`subInfo`, `viewer.*`) 耦合.
- 另外 `admUnit` token 总数实测 6 (r=5, w=1; 表内写方 `panelChan (1)` 正确), 先前一度误写 7 已改回.

### 2b. verifier-12 的 4 项阻断与处置

| 阻断 | 内容 | 处置 | 依据 |
| --- | --- | --- | --- |
| 1 | 纯度 303-96 与 213 矛盾; 213 仍含 5 个 querySelector 使用者; `spFsBar` 双归类 | 统一一套属性表 (51 个 DOM 属性), 重算 95 命中 -> 208; 208 无 querySelector 使用者; `spFsBar` 只在 208 侧; 新增引用闭包判据 (最终定义与数见 2c 的 R3-1 后修订, 见 2.3/9); 2.3 与 9 全部改写 | `[实测]` 重算脚本 `t10-recompute.mjs`, `t10-closure2.mjs`, `t10-208d.mjs` |
| 2 | `SP.sync` 的 `gen`/`dedup`/`retryMs` 写点错, `sec` 写点漏 `init()` 2 次 | 按 token 口径重算 14 子字段 (3.3 表): gen 写 = spSyncLeave + spSyncStop; dedup 写 = spSyncTick/Kick/Restart/Stop/CatchUp/Invalidate (无 Disconnect); retryMs 写 = spSyncAuthLeave + spSyncConnect; connSeq 写 = spSyncDisconnect + spSyncConnect; dirtyAt 写 = spSyncMarkDirty + spSyncClearAllDirty; `sec` w=3 = (顶层代码)2 + spApplySec 1; 36 字段全部加 r/w 两列 (3.1/3.2 表) | `[实测]` `t10-rtable2.mjs`, `t10-syncwrites3.mjs` |
| 3 | 5.1 / 第 7 节候选调用面与源码不符 | 5.1 直接调用与闭包两列按 token 全量重写; 第 7 节 `renderSubMenu` 理由改写; 4 个闭包干净候选与 11 个不宜先动分开 | `[实测]` `t10-candcalls.mjs`, `t10-closure2.mjs` |
| 4 | 2.5 "全文件只有两个 IIFE" 不实 | 2.5 重列 12 处 `})();` 闭合: head 1 (42-82), WEBP_OK (1040-1046), THUMB_NO_IMG (1127-1132), bindGuardContinuity (7972-7982), bindMultiIntercept (7999-8017), cueStyle (8419-8429), FBC (8614-8768), task 异步体 (9318-9359, 函数内的), 14636 匿名 (14636-14769), spWire (19000-19422), 21855 箭头 (21855-21878), init (22206-22320); 说明独立语句 IIFE 6 个 + const 赋值 4 个 + head 1 个 + 函数内 1 个; 并说明批次 C 只抽 init() 时其余 IIFE 不在其内 | `[实测]` `t10-iifes.mjs` |

另按 verifier-12 建议修正: D 项 "其余 29 个" -> 28 个, 总线内完整函数体 30 个 (非 29), `spSyncRegisterSpecs` 9806-10068 263 行; A 项 SET_DOC 分类改为 `if (SET_DOC)` 9 / `if (!SET_DOC)` 4 / 混合 4, 5.3 清单补 20872 行; 2.2 改用 token 口径重算 (209 函数 / document 197 / $ 177 / 合计 374) 并注明前版 207/352 作废; 3.1 的 r/w 改为 token 规则 (不读注释), 文档实际列出 r 与 w 两列.

### 3. 状态归属表覆盖 36 个顶层字段 + 14 子字段

满足. 23 字面量 (含 `selAnchor`, `inputMode`) + 13 动态 (`acc`, `admTarget`, `admUnit`, `covercfg`, `playcfg`, `searchCfgSig`, `foldersSig`, `browseSig`, `usersSig`, `showHidden`, `viewHost`, `hintCounted`, `jobs`) = 36, 与 `SP.<name>` 去重 36 个一致. 3.1 / 3.2 表每行有 r 与 w 两列, 由 token 口径脚本直接生成 (w 判定: 紧跟 `=`, `+=`, `-=`, `*=`, `||=`, `++`, `--` 或前置 `++`/`--`; `SP.sync.xxx` 子字段访问只计 sync 的读; 注释不进 token 流不误计). 36 字段 token 总出现 840 次 (2.4 列全量). `SP.sync` 14 子字段在 3.3 单列, 写点已按 token 重算 (见 2b 表第 2 项).

### 4. 依赖方向图与代码一致

满足. 两条链对应源码: 启动/分区进入 (`init` 22206, `spApplySec` 17501, `spLoadSec` 17555, `spShowSec` 17547, `spEnter` 17637) 与 SSE/总线 (`spSyncConnect` 9494, `spSyncTick` 9236, `spSyncRun` 9301, `spSyncRenderQueue` 9088, `spSyncRenderHeld` 9102, `spSyncRenderFlush` 9114). 抽查 3 条以上调用链成立 (`spLoadSec` -> `spSyncRestart('roots')`; `spSyncTick` -> `spSyncRun` -> `spSyncRenderQueue` -> `spSyncRenderFlush` -> `SEC_RENDER[sec]`; `spSyncConnect` 收到 shutdown 帧 -> `stopped`). 总线 33 个 `spSync*` 函数 = 4 个直接触达 DOM (10 行, 正则 15 次) + 28 个其余零触达 + 1 个 `spSyncSecTitles` (17444, 15 行, 7 处 DOM 在总线段外).

### 5. 迁移批次每批有等价性验证与回滚

满足. 批次 A/B/C/D 各有: 前置条件, 改动文件, 等价性验证, 风险与回滚. 验证不是只写 "跑测试": 逐条列了相关套件 (`partlint`, `synclive` 120 条, `logpoll`/`logstreamcheck`/`logboundcheck`, `setcheck`/`sethash`/`setovroot`/`setwrite`/`admui`, `p1check`/`e2e`/`sbrealtime` 等) 与静态断言/快照对比方法.

### 6. 未修改产品代码

满足. 工作区里 `server.js` 与 `tray.ps1` 确有 diff, 但那是 T-20261216-08/09 的未提交改动 (基线 HEAD 仍是 `31a868ac...`), 不是本任务. 本任务窗口 (UTC 2026-12-15 22:12 起) 内产品文件的 mtime 均未变化: `public/index.html` 2026-12-14T17:14:36Z, `public/app.css` 2026-12-14T17:15:03Z, `public/parts.json` 2026-12-14T23:53:44Z, `tools/dev/parts.mjs` 2026-12-14T23:50:30Z, `server.js` 2026-12-15T21:25:22Z (T-08), `tray.ps1` 2026-12-15T21:30:07Z (T-09), `tray-supervisor.ps1` 2026-12-15T21:29:51Z (T-09). `git status --porcelain -- docs/` 只显示 `?? docs/` (docs 整体 untracked). `[实测]`

### 7. lint 与文档检查

满足. `node test/fwlint.mjs` -> `[ok] fwlint 364 文件, 零全角` (文件数随时点递增: 362 -> 363 -> 364, 以当次输出为准); `node test/runall.mjs --only=doc` -> `SUMMARY 6/6 通过, 4.2s`; `node test/commentlint.mjs` -> 违规 5 处 (基线 32), 未超过基线, 新文档零违规; 注意单独运行 `commentlint` 只要有违规就 exit 1, 即使低于基线, `runall` 才按基线判绿. `[实测]`

### 8. 未提交 / 未写真实数据 / 未碰进程

满足. 未执行 git 写操作. 未写 `config/`, `logs/`, 缓存. 未触碰 PID 10724 与 16420. 未启动真实托盘. `[实测]`

### 9. 新冲突

无新冲突需追加 `CONFLICTS.md`. 设计中发现的两点已在文档内部标注 (不是文档-源码冲突): (a) `public/parts.json` 的 711 键含同行声明 `toast`, 行首正则会数成 710; (b) `SEC_RENDER` 8 键 vs `SP_SECS` 9 分区不一致 (`thumb` 并入 `cache`, `cue` 无入口), 属既有设计不是缺陷.

### 2c. verifier-13 (第二轮) 的 2 项新阻断与 4 条建议

verifier-13 结论 RETURN. 它确认第一轮 4 项阻断已消除 (纯度 303/95/208/161-41-6 全部复现, 36 字段 r/w 与 840 总数逐格一致, `SP.sync` 14 子字段 w/r 逐行一致, 15 候选直接调用与闭包成员数一致, IIFE 12 处闭合全对), 但新增 2 项阻断:

| 项 | 内容 | 处置 | 依据 |
| --- | --- | --- | --- |
| N1 | 传递闭包总数文档 132 (208) / 193 (303), verifier-13 算 131 / 182. 原因: 旧脚本只认 `name(` 形式调用, 漏了把函数名当值/回调传递的引用; `spFrameUrl` (8203-8205, 用 `location.pathname/search`, 口径 A 脏) 被 `spFrame` 引用而未算进闭包. 受影响 2 行: `spPushTrail` 7/2 -> 7/3, `spPermAsk` 7/3 -> 7/4 | 改闭包定义为 "任何非属性引用为边"; 复算后总量仍有边缘差异 (verifier-13 131/182, 我的脚本 130/190, 依 `spFrameUrl` 是否算边与 `spFrameUrl` 是否口径 A 脏而定). 设计文档 2.3 改为 "约 130 个 (不作精确总数断言)", 5.1 的 15 行逐项闭包数与 verifier-13 对齐 (spPushTrail 7/3, spPermAsk 7/4); 4 个闭包干净候选不变 (`prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels`). report 102 行 132/193 作废 | `[实测]` `t10-closure3.mjs`, `t10-closure4.mjs` |
| N2 | 3.3 的 r 逐行和 = 62, 文档写 66 (234 与 478 行); 且 234 行称 3.3 "只统计少数直接赋值点" 不实 (92 次 = 62 读 + 30 写; 93 = 92 + 1 次裸 SP.sync 读) | 已改 r=62, 并补 93 = 30 + 62 + 1 分解 | `[实测]` 逐行相加 |
| S1 | 属性表实为 51 个, 文档写 50 | 已改 51 | 计数 `t10-closure4.mjs` 输出 attr table size: 51 |
| S2 | 5.1 直接调用列漏列裸调的 const 箭头助手 (如 `spEsc`, `spPickHtml`, `entryOpen` 等), 不改结论 | 在 5.1 表头下补一句: 直接调用列为顶层 `function` 声明口径, 裸调 const 箭头助手未列入, 但闭包成员数含它们 | `[读码]` |
| S3 | ARCHITECTURE 第 7 节 "33 个中仅 4 个触达 DOM" 与设计文档 4+28+1 不一致 (实为 5) | 已改: "总线段内 4 个 (10 行), 其余 28 个零, 另有 1 个 spSyncSecTitles (17444, 7 处 DOM) 在总线段外" | `[实测]` |
| S4 | report 残句: `admUnit` 应为 6 非 7; 122 行 "未做传递闭包" 与 44/52/101 自相矛盾 | 已改: `admUnit` 总数 6 (r=5 w=1); 未做事项已改为 "引用闭包已做过一轮但总量不稳定, 15 个候选采信, 其余留给实现任务" | `[实测]` |


### 2d. verifier-14 (第三轮) 的 1 项新阻断与 3 条建议

verifier-14 结论 RETURN. 确认 N2 已消除 (3.3 十四行 w/r 一致, r 和 62, w 和 30, 93 = 30 + 62 + 1), 15 候选闭包成员/脏数逐行一致 (function-only 边), 4 个干净候选成立, S1/S3/S4 主体已消除. 但 lead 在修 S2 时新增的说明句与表格矛盾:

| 项 | 内容 | 处置 | 依据 |
| --- | --- | --- | --- |
| R3-1 (阻断) | 5.1 表格下说明句称 const 箭头助手 (spEsc 8885, spPickHtml 12019, entryOpen 21096, sortOpen 21598, setOpen 7625, viewOpen 21499) "计入闭包列成员数与脏数", 但表格的闭包数 (spCapPanel 12/4, closeAllMenus 8/7 等) 只在闭包不展开这些箭头助手时成立. 含箭头重算: 10 行会变 (verifier-14 给出 closeAllMenus 8/7 -> 13/12, showViewerRefused 63/34 -> 65/35, spPermAsk 7/4 -> 9/5 等) | 文档改为明确以 "只跟顶层 function 声明的边" 为 "闭包" 列唯一口径 (function-only, 130 个干净); 另说明纳入 25 个 const 箭头助手 (verifier-14 称 withHelpers) 时 15 行中有 10 行会变, 但**不发布 withHelpers 数值**. 原因: lead 自写 withHelpers 脚本两次给出不同数值 (735/517 与 529/361), 因 locals 遮蔽处理不一致, 不可靠; verifier-14 的 10 行变化方向可信但具体数字未经两方复核. 故只保留 function-only 逐项数 (已两方一致). 4 个干净候选与 11 个不宜先动两口径下不变. 9 节复算说明同步 | `[实测]` 15 行 function-only 与 verifier-14 一致; withHelpers 不采信 |
| R3-S1 | 2.3 把 131/130 差异归因 `spFrameUrl` 不实; `spFrameUrl` 在 `spFrame` 内是直接调用; 唯一翻转是 `spViewMenuRestoreFocus` 把 `spFocusBackTry` 以值传给 `requestAnimationFrame` | 2.3 改写: 130 为 function-only 口径 (verifier-14 同), verifier-13 的 131 源于把该值传递当边; 不再提 `spFrameUrl` 为差异源 | `[读码]` 11786-11790, 8203-8205 |
| R3-S2 | report 52 行仍把 132/208 与 193/303 当有效结果 | 已改为 "最终定义与数见 2c 修订, 见 2.3/9", 第 44 条旧数字已删除 | `[实测]` |
| R3-S3 | report 44 行 "130/190" 不是同一脏规则下的一对数 (303 池在任意引用边时为 180) | 已改: 303 池总数不作断言; 只保留 208 池 130 (function-only) 这个已复核值 | `[实测]` |

本轮修订后 lint: fwlint 366 文件零全角; runall --only=doc 6/6.

## 实际执行的检查

```text
node test/fwlint.mjs                 [ok] fwlint 364 文件, 零全角 (每轮测量时点不同, 以当次为准)
node test/runall.mjs --only=doc      SUMMARY 6/6 通过, 4.2s
node test/commentlint.mjs            扫描 111 个文件, 违规 5 处 (基线 32), exit 1 (既有语义, 低于基线)
产品文件 mtime 核对: 见第 6 条 (全部早于本任务窗口)
```

一次性测量脚本 (临时目录, 只读):

```text
t10-spkeys.mjs    字面量求值 -> 23 字段 / sync 14
t10-recompute.mjs tokenize 纯度 -> 303 / 95 命中 / 208
t10-closure4.mjs  (中间版本, 已被 verifier-14/15 口径取代, 仅存过程) 引用闭包: 208 约 130 干净; 303 池总数不作断言
t10-208d.mjs      208 行数分布 161/41/6 与前 20 名称
t10-rtable2.mjs   36 字段 token r/w (3.1/3.2 表的数据源)
t10-syncwrites3.mjs SP.sync 14 子字段 token 写点 (3.3 表的数据源)
t10-iifes.mjs     12 处 })(); 闭合行号
t10-setdoc.mjs    SET_DOC 21 次逐次判注释与分支分类
t10-spsync.mjs    33 个 spSync* 函数行号
t10-domhits2.mjs  总线区域 DOM 触达 10 行 (15 次匹配)
```

## 检查结果

全部通过. 第一轮交付时设计文档曾出现输入串码 (如 `SP悖论`, `SET_DOCMinister`, `genders里`) 与全角破折号, 均已修正; 第四轮重写又出现 1 处全角顿号已修正; fwlint 通过.

## 未解决冲突

无. `brief.md` 的候选事实已按实测修正 (见上 "修改文件" 中 brief 一条).

## 未做事项

- 未修改任何产品代码, 未新增测试文件.
- 引用闭包按 function-only 口径做了 (208 池 130 干净, verifier-14/15 与 lead 一致; verifier-13 的 131 源于把 spViewMenuRestoreFocus 的值传递当边); 仅 15 个候选逐项列在 5.1 表, 其余 193 个的闭包筛选留给实现任务第一步.
- 未运行浏览器组, 未跑默认全量.
- 未执行 git 提交或推送.
- 未清理临时目录 `ls-inv-7f5e5582` (留待结案后处理).
