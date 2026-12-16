# T-20261216-13 独立验收结论

任务编号: T-20261216-13

验收对象: docs/decisions/D-20261216-03-sync-bus-extraction.md (评估型任务, 不改产品代码)

验收日期: 2026-12-16

验收者: verifier-19 (独立只读复核)

## 结论

**PASS**

D-03 的事实基线 (93 / 26 / w=30 / r=62 与 26 个归属名单) 经独立 token 复算逐项一致; 行号, 字面量与注释引用属实; 推荐方案 A 经临时副本模拟改写与编译验证可行, 未发现遗漏的硬约束; 产品文件与真实运行数据未变; 要求复跑的三项检查结果符合任务包验收标准. 无阻断项; 3 条建议均为文档精度问题, 不影响结案.

## 核对点 1: 事实 (token 口径)

[实测] 自写只读脚本, 直接 import `tools/dev/parts.mjs` 的 `tokenize()` 与 `analyze()`, 对 `public/index.html` 最后一个 `<script>` 块切分, 统计 `SP` `.` `sync` 三 token 序列 (排除前置 `.`/`?.` 的属性位置).

- `SP.sync` token 出现 **93 次**. 与 D-03 一致.
- 归属顶层函数 **26 个**: 25 个 `spSync*` + 1 个 `spLoadJobs` (3 次). 其中 `spLoadJobs` 的 3 次 token 上下文为 `if (SP.sync && SP.sync.specs.jobs) SP.sync.specs.jobs.lastSig = undefined;` (16391 行), 与 D-02 3.3 及 D-03 描述一致. 顶层代码归属 0 次. 与 D-03 一致.
- 26 个归属次数逐个对照 D-03 名单: **零差异**. 合计 93.
- 子字段读写拆分 (口径: 字段后紧跟 `=`, `+=`, `-=`, `*=`, `||=`, `++`, `--`, 或前缀 `++`/`--`, 跳过下标; 其余为读): **w=30, r=62**, 另 1 次裸读 (`SP.sync &&` 的左侧, 在 `spLoadJobs`). 30+62+1=93. 与 D-03 一致.
- 逐字段 (w/r): specs 1/24, gen 2/8, timer 2/3, tickMs 0/1, dedup 6/1, testFreeze 0/1, conn 2/2, connState 4/0, stopped 1/2, connSeq 2/6, retryMs 4/2, retryTimer 3/5, renderQ 1/6, dirtyAt 2/1. 写入方名单与 D-03 第 25 行所列逐项一致 (specs: spSyncReg; gen: spSyncLeave, spSyncStop; timer: spSyncStart, spSyncStop; dedup: Tick/Kick/Restart/Stop/CatchUp/Invalidate; conn: Disconnect/Connect; connState: Disconnect 1 + Connect 3; stopped: Connect 1; connSeq: Disconnect 1 + Connect 1; retryMs: AuthLeave 1 + Connect 3; retryTimer: Disconnect 1 + ScheduleRetry 2; renderQ: RenderQueue 1; dirtyAt: MarkDirty 1 + ClearAllDirty 1); 只读字段 tickMs (spSyncStart), testFreeze (spSyncFrozen) 一致.
- 顶层函数 711 个; 顶层 `spSync*` 33 个; `spSyncKick(` 调用 7 处 + 声明 1 处 (D-03 方案 C 写 "spSyncKick 8 处调用等", 见建议).

[实测] 原始文件文本计数: `SP.sync` 在 index.html 原文共 96 处 = 93 处词法 token + 3 处注释 (8935 标题行, 9236, 9476 行说明).

## 核对点 2: 行号, 字面量与测试依赖

[实测] 读 `public/index.html` 原文与独立脚本定位:

- 8787 行 `const SP = {`, 8786 行 (即 8787-1) 之前无 `SP` 声明; 8864 行 `};`. SP 字面量 8787-8864 属实.
- 8848 行 `  sync: {`, 8863 行 `  },` 闭合. sync 块 8848-8863 (16 行) 属实.
- 8846-8847 行块注释: 8847 行原文含 "字段与第 5 节冻结清单同名, 不得改名或挪进闭包." 属实.
- 字面量求值 (`new Function`) 得 SP 23 个键; `SP.sync` 14 个子字段, 默认值与 D-03 方案 A 所列逐一相同.
- 8935 行标题注释含 `SP.sync` 字样, 与 D-03 第 26 行一致.

[实测] 测试依赖抽查 (均为当前文件真实行号):

- `test/synclive.mjs`: 206 (`page.EV("SP.sync.connState === 'open'")`), 561, 563, 565, 578, 590, 670, 719 全部存在且为 EV 内读 `SP.sync.*`; 另 674/679/680 也有. 该文件 `SP.sync` 代码行共 12 行 (含 3 行文件头注释共 14 处原文字符串).
- `test/gracetailcheck.mjs`: 207, 211, 214, 227, 231 为真实 EV/断言读取 `SP.sync.stopped` / `connState` / `retryTimer` / `conn`.
- 其他实际依赖 (D-03 未列): `test/logpoll.mjs` 6 行, `test/sbauditsrc.mjs` 3 行, `test/sbrealtime.mjs` 3 行, `test/setcheck.mjs` 9 行, `test/runall.mjs` 仅注释.
- 未发现任何测试断言 `SP.sync ===` 某对象, 或 `Object.keys(SP)` / `SP` 整体冻结 / 结构相等.

## 核对点 3: 方案 A 可行性与约束

[实测] 在 %TEMP% 副本上模拟 D-03 方案 A 的机械改写 (不改仓库文件): 将 8848-8863 的 sync 块替换为 `sync: SyncBus,`, 并在 `const SP = {` 前插入含原 14 字段行与注释的 `const SyncBus = { ... };`, 用 `vm.Script` 编译整段主脚本.

- 原主脚本编译通过; 改写后主脚本编译通过.
- 取改写后的两段字面量在 `new Function` 中求值: `SP.sync === SyncBus` 为 true, `Object.keys(SyncBus).length` = 14, 键序与默认值与原字面量一致 (specs `{}`, gen 0, timer 0, tickMs 250, dedup `{}`, testFreeze false, conn null, connState `closed`, stopped false, connSeq 0, retryMs 1000, retryTimer 0, renderQ `{}`, dirtyAt `{}`).
- 改写后 `SP.sync` token 仍为 93 (92 处 `SP.sync.<x>` + 1 处裸读), 顶层函数仍 711 个, 函数名列表逐个相同, `spSync*` 33 个不变.
- `SyncBus` 在现源码中 0 次出现; 无重名或遮蔽冲突.

[实测]/[读码] 约束排查:

- `const SP` 只有一处声明 (8787 行), 处于主脚本顶层深度 0, `'use strict'` 下合法. 把 `const SyncBus` 放在其前, SP 字面量求值时 SyncBus 已初始化; 主脚本开头到 8786 行之前无任何对 `SyncBus` 的引用.
- "SP 字面量内其它字段引用 SyncBus": 无 (SyncBus 改写前不存在; 其余 22 字段均为字面量/null/数组/对象, 不引用外部标识符). "SyncBus 引用 SP 中东西": 无, 14 个初始值全为字面量.
- 对 `SP` 不做 `Object.freeze` / `seal` / `preventExtensions` / `defineProperty`; 无 `Object.keys(SP)` / `values` / `entries` / `JSON.stringify(SP)` / `...SP` / `Object.assign(SP, ...)` / `for in SP`; 无 `window.SP =` 覆盖; 无 `SP['sync']` 括号访问; 无对 `SP` 的解构; 无对 `SP.sync` 整体赋值或 `delete SP.sync`.
- 无 `SP.sync` 身份比较或 "唯一对象" 断言 (产品代码与 test/ 均查过). 测试只按 `SP.sync.<field>` 读或写子字段; `setcheck.mjs` 对 `typeof SP !== "undefined" && SP.sync` 的真值判断在别名下仍为真.
- 源码文本正则断言: `test/setcheck.mjs` 7269 (`SP.sync.timer = setInterval(spSyncTick, SP.sync.tickMs)` 匹配 1 次), 7271, 7279, 7283 直接对 `HTML_SRC` 做正则; 方案 A 不改这 93 处文本, 这些断言继续成立. 方案 B 会同时打断这些源码正则 (见建议).
- `tools/dev/parts.mjs` 只识别顶层 `function` 声明; 顶层 `const SyncBus` 不计入 711, `parts.json` 与 `partlint` 不受影响 (模拟后 711 个函数名一致).
- 结论: 方案 A 的可行性, "同一对象引用非副本", "求值安全, 风险极低" 成立; 未发现 D-03 遗漏的硬约束.

[读码] D-02 4.3 / 5.2 对照: 4.3 列 4 个 DOM 触达函数, T-12 已改经 `SyncDom` (当前源码 9091 `const SyncDom = {`, 4 个函数体内 `document` token 数为 0); 5.2 第 1 步即 "把 SP.sync 的 14 个子字段搬运到独立对象 SyncBus ... SP.sync 只留引用或删", D-03 推荐方案 A 与之对应, 未越界做第 3/4/5 步.

## 核对点 4: 未改产品代码

[实测]

- `public/index.html`: SHA-256 `7B438A76AC3219780370A4486F8A9A3B85DED289F651658EC8CBC6A7E7880DBE`, 1351982 字节; mtime 2026-12-16 00:53:52 UTC (= 08:53:52 本地), 早于任务文件创建时间 (09:17-09:18 本地). 与 brief 验收标准一致.
- `HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76` (31a868ac). 工作区相对 HEAD 有大量先前任务的未提交改动 (119 文件), 属既有状态, 不是 T-13 引入.
- 09:10 本地之后被修改的仓库文件仅: docs/work/T-20261216-12/ (先前验收/结案), docs/work/T-20261216-13/ (brief, report, status), docs/decisions/D-20261216-03..., docs/current/ARCHITECTURE.md. public/, src/, tools/, test/, server.js, tray*.ps1 在任务时间窗内 0 个文件被改; 各产品文件 mtime 均早于 09:00 本地.
- `docs/current/ARCHITECTURE.md` 与 T-12 回滚快照 (rollback-T-20261216-12/docs__current__ARCHITECTURE.md) 相比新增 2 行: T-12 自述行 (90 行) 与 T-13 指向行 (89 行, 位于第 7 节 "前端边界" 内); 即 T-13 只加了 1 行, 与 brief 允许范围一致.
- `docs/decisions/D-20261216-03-sync-bus-extraction.md` 为新增文件, 在允许范围内.

## 核对点 5: 检查复跑

[实测] 2026-12-16 09:21 本地, 在 E:\LanShelf 执行:

| 命令 | 结果 | 备注 |
| --- | --- | --- |
| `node test/fwlint.mjs` | exit 0, `[ok] fwlint 383 文件, 零全角` | report 写 380 文件, 现为 383 (含 T-13 新增文档) |
| `node test/runall.mjs --only=doc` | exit 0, `SUMMARY 6/6 通过` (commentlint, fwlint, versionlint, themelint, partlint, changeloglint) | commentlint 违规 5 处 vs 基线 32; partlint 3 项通过 0 违规, counts home 74 / set 352 / both 285, 顶层 let 122 个仅报告 |
| `node test/commentlint.mjs` | exit 1; 扫描 111 文件, 违规 5 处 (基线 32) | 5 处均为既有 (index.html 12382/12921 的间隔号 ·, test/measure-q1.mjs 路径类 2 处, test/setcheck.mjs 4361); 无 T-13 新增文件; 满足 D-03 §6 "≤5" |

说明: commentlint 只要违规数 > 0 就 exit 1, 基线内的 5 处不算新增违规; 复跑期间未改任何文件.

## 核对点 6: 隔离

[实测]

- `logs/`: 最新 mtime 为 2026-12-16 01:00:19 UTC (server.out.log), 早于任务开始 (01:17 UTC); `config/`: 最新为 2026-12-14 18:16:37 UTC (admin.json). 任务前后及复跑后均未变化.
- 进程: PID 10724 (`node E:\LanShelf\server.js`) 与 PID 16420 均存活, 起始时间未变; 复跑后 node 进程仍只有这两个, 无残留测试子进程.
- 仓库根目录无多余文件: 仅既有 .gitignore, AGENTS.md, CHANGELOG.md, package.json, PROJECT-MAP.md, README.md, server.js, tray-supervisor.ps1, tray.ps1, 启动托盘.vbs 与常规目录.
- 未做任何 git 写操作; 仅写入本文件; 临时脚本放在 %TEMP%, 用后已删除 (runall 日志落在既有 %TEMP%\lanshelf-check).

## 自算 vs D-03 差异

| 项 | 自算 | D-03 | 差异 |
| --- | --- | --- | --- |
| SP.sync token 总数 | 93 | 93 | 无 |
| 归属顶层函数数 | 26 (25 spSync* + spLoadJobs) | 26 (同) | 无 |
| 26 归属次数名单 | 见核对点 1 | 见 D-03 24 行 | 逐项无差异 |
| 子字段 w / r / 裸读 | 30 / 62 / 1 | 30 / 62 / 1 | 无 |
| 14 子字段逐项 w/r | 见核对点 1 | D-02 3.3 / D-03 25 行 | 无 |
| 写点归属 | 见核对点 1 | D-03 25 行 | 无 |
| SP 字面量 / sync 块 / 注释行号 | 8787-8864 / 8848-8863 / 8847 | 同 | 无 |
| SP.sync 测试直接依赖 | 6 个测试文件有代码行依赖, 另有 setcheck 源码正则 4 处 | 只列 synclive 与 gracetailcheck; 方案 B 估 "10+ 处 EV" | 有遗漏 (非阻断, 见建议 1) |

## 新发现

### 阻断

无.

### 建议

1. [实测] D-03 第 27 行与第 43 行的测试依赖清单不完整, 且方案 B 的代价被低估. 实测代码行依赖 `SP.sync` 的测试有 6 个文件: synclive.mjs 12 行 (其中 EV 内 11 行), gracetailcheck.mjs 7 行 (EV 内 3 行), logpoll.mjs 6 行, setcheck.mjs 9 行 (另有内联注入字符串), sbauditsrc.mjs 3 行, sbrealtime.mjs 3 行; 且 setcheck.mjs 7269/7271/7279/7283 行对 index.html 源码做字面正则匹配 (`SP.sync.timer = setInterval(spSyncTick, SP.sync.tickMs)` 等), 方案 B 还需同步改这些源码级断言, 不只是改 EV 字符串. 建议在 D-03 §2 与 §3 方案 B 中补全, 并注明 T-14 实施方案 A 时这些源码正则因 93 处文本不变而继续通过. 不影响推荐结论.
2. [推断] D-03 §5 第 5 步写 "node -e assert SP.sync === SyncBus 在纯语法层无法直接跑 (浏览器环境)", 建议改为可操作的核对法: 用 `vm.Script` 编译改写后主脚本, 或在临时脚本用 `new Function` 抽取 `const SyncBus` 与 `const SP` 两段字面量求值后断言 `SP.sync === SyncBus` 且 `Object.keys(SP.sync)` 为 14 个键. 本次已在临时副本上按此法验证通过. 同节方案 A diff 估算 "SP 字面量 16 行 (14 字段 + 注释)" 建议写清: sync 块 16 行 (起始 1 + 字段 14 + 闭合 1), 另注释 2 行 (8846-8847) 一并搬移.
3. [实测] report.md 写 "fwlint 380 文件零全角"; 现复跑为 383 文件 (新增 3 个 T-13 交付文档可解释). 建议后续报告注明检查时点或文件数随文档增长而变, 非缺陷. 另 D-03 方案 C 第 48-49 行 "33 个 spSync* 函数" 对应实际 `spSync*` 顶层函数 33 个 (含 spSyncRegisterSpecs, spSyncSecTitles), 但 "spSyncKick 8 处调用" 实为 7 处调用 + 1 处声明; 措辞可微调.

## 测试复跑表

| 套件 | 命令 | 结果 | 证据强度 |
| --- | --- | --- | --- |
| fwlint | node test/fwlint.mjs | 383 文件零全角, exit 0 | [实测] |
| doc 组 (含 commentlint/fwlint/versionlint/themelint/partlint/changeloglint) | node test/runall.mjs --only=doc | 6/6 通过, exit 0 | [实测] |
| commentlint | node test/commentlint.mjs | 违规 5 处 (基线 32), exit 1 属基线内既有 | [实测] |
| token 复算 | 临时脚本 import tools/dev/parts.mjs tokenize/analyze | 93 / 26 / 30 / 62 一致 | [实测] |
| 方案 A 模拟 | 临时副本 vm.Script 编译 + 字面量求值 | 编译通过, SP.sync === SyncBus 为真, 711 函数不变 | [实测] |
| synclive / gracetailcheck / docacheck / setcheck 等浏览器行为组 | 未执行 | 评估型任务且未改产品代码, 不在本次复跑范围 | - |

## 未覆盖范围

- 未执行任何浏览器或运行时行为套件 (synclive, gracetailcheck, docacheck, setcheck, sbrealtime 等); 本次仅为设计评估与静态复核, 方案 A 的零行为变化属 [推断] (由同一对象引用与编译/求值模拟支撑), 仍须在 T-14 实现后以浏览器组回归验证.
- 未复核 D-02 全文历史数字 (纯度, 闭包等) 与 T-10/T-11/T-12 的历史报告; 仅核对了与本任务直接相关的 D-02 4.3 / 5.2 与当前源码状态.
- 未逐一审查相对 HEAD 的 119 个既有未提交改动 (属于先前任务范围); 仅确认它们在 T-13 时间窗内无新增变更.
- 未检查 `t13/eval.mjs` 原始脚本 (不在仓库内, 系统临时目录无残留); D-03 数字以独立复算为准.
- 未验证 PIDs 10724/16420 的内部运行状态 (按约束不触碰, 不杀不重启).

## 验收者声明

- 本次验收只读; 仓库内唯一写入文件为 `docs/work/T-20261216-13/verdict.md`.
- 未执行 git 写操作; 未修改或生成产品文件, 未写真实 config/ 或 logs/; 未杀/重启 PID 10724/16420.
- 临时脚本仅放在 %TEMP% 并在核对结束后删除; 未写入任何账号或密码.
- 证据强度标记: [实测] 表示本次实际执行或读取当前文件得到; [读码] 表示只读当前源码; [推断] 表示由前者推导未经运行验证; [文档] 表示转述文档.
