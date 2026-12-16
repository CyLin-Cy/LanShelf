# T-20261216-10 第四轮独立验收结论

结论: PASS

验收对象: `docs/decisions/D-20261216-02-frontend-state-ownership.md` (第四轮修订版, 547 行)

验收日期: 2026-12-16

验收方式: 只读复核. 自写独立脚本 `%TEMP%\verify-15-17ee27d7\verify.mjs` 从当前 `public/index.html` 重新用 `tools/dev/parts.mjs` 的 `tokenize()` 切分并重算全部关键数字; 另用 `dbg.mjs` 核对翻转函数. 未修改设计文档, brief, report, status, 产品文件, 测试或配置. 临时目录交付前删除.

复核基线: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `public/index.html` 1350647 字节, 22324 行, 非空 21279 行; 2 个 `<script>` 起点 41 与 857 行, 主脚本闭于 22320, 22321 行为 `</script>`; 主脚本词法 token 137900 个; 顶层 `function` 声明 711 个, 与 `public/parts.json` 的 711 键一一对应 (文件独有 0, json 独有 0), counts `{home:74, set:352, both:285}`; `SP` 字面量 8787-8864 行, 求值 23 键, `sync` 14 键. [实测]

## 一. R3-1 逐项核对

### 1.1 口径说明句已改为 function-only

- 设计文档 2.3 行 94: 闭包边只跟顶层 `function` 声明 (711 个内), 对函数体内函数名的任何非属性引用为边; `const name = () => ...` / `const name = function ...` 的顶层助手 (25 个) 不作为闭包节点展开. 行 96 明确 130 为 function-only 口径结果, 并说 5.1 表的 "闭包" 列即此定义. 行 98 说把 25 个助手纳入时 15 行中 10 行会变, 本设计**不采用也不发布 withHelpers 数值**. [读码]
- 设计文档 5.1 行 341 (表下口径说明): (a) "直接调用 (token 口径)" 列只列顶层 `function` 声明的助手, 点名 `spEsc` 8885, `spPickHtml` 12019, `entryOpen` 21096, `sortOpen` 21598, `setOpen` 7625, `viewOpen` 21499 即使被裸调也不列入该列; (b) "闭包" 列边只跟顶层 `function` 声明, 对它们的任何非属性引用 (调用或值传递) 为边, **不展开** `const` 箭头助手. 已无 "计入闭包列成员数与脏数" 类表述. 全文搜索 "计入" 仅 2.2 行 82 一处 ("引号内字符串...不再计入", 讲 token 计数, 与闭包无关), "计入闭包" / "但它们计入" 0 处. [读码 / 实测]
- 6 个点名行号的声明形态逐一核对: 8885 `const spEsc = (s) =>`, 12019 `const spPickHtml = () =>`, 21096 `const entryOpen = () =>`, 21598 `const sortOpen = () =>`, 7625 `const setOpen = () =>`, 21499 `const viewOpen = () =>`, 均为 `const ... = () =>` 箭头. [实测]
- 设计文档 9 节行 496-503 同口径: 仅顶层 function 为边, 25 个 const 助手逐个列名 (`$`, `fileUrl`, ..., `sortOpen`) 不展开, 208 中闭包干净 130 个; 不发布 withHelpers 数值. [读码]

### 1.2 15 个候选 function-only 闭包自算 (成员数/脏数)

口径: 自写 token 脚本; 边 = 函数体内非属性位置出现任一顶层 function 声明名 (调用与值传递都算, 排除自身); 迭代展开, 成员数含自身; 脏 = 成员 (除自身外) 按口径 A 的 14 类标识符 (非属性位置) 或 51 项 DOM 属性表 (紧跟 `.`) 命中. [实测]

| 候选 | 文档 闭包 成员/脏 | 自算 function-only 成员/脏 | 一致 |
| --- | --- | --- | --- |
| `spCapPanel` | 12 / 4 | 12 / 4 | 一致 |
| `spIdxHtml` | 8 / 4 | 8 / 4 | 一致 |
| `spEvPanelBody` | 2 / 1 | 2 / 1 | 一致 |
| `showViewerRefused` | 63 / 34 | 63 / 34 | 一致 |
| `prettyName` | 1 / 0 | 1 / 0 | 一致 |
| `spFsBar` | 2 / 0 | 2 / 0 | 一致 |
| `spSeg` | 7 / 3 | 7 / 3 | 一致 |
| `spAddGridHtml` | 4 / 2 | 4 / 2 | 一致 |
| `showViewerCancelled` | 63 / 34 | 63 / 34 | 一致 |
| `spAddListHtml` | 4 / 2 | 4 / 2 | 一致 |
| `spPushTrail` | 7 / 3 | 7 / 3 | 一致 |
| `spPermAsk` | 7 / 4 | 7 / 4 | 一致 |
| `spCacheAgo` | 1 / 0 | 1 / 0 | 一致 |
| `closeAllMenus` | 8 / 7 | 8 / 7 | 一致 |
| `extSubLabels` | 2 / 0 | 2 / 0 | 一致 |

- 脏成员名单逐项与文档一致, 例: `spCapPanel` 脏 = spCapLimitFormula, spIsRemotePage, spPerm, spOwnPerms; `spPushTrail` 脏 = spFrame, spFrameUrl, spCurIdx; `spPermAsk` 脏 = spDialog, spFrame, spFrameUrl, spCurIdx; `closeAllMenus` 7 脏全部是被调函数. [实测]
- 208 池: 自算 function-only 闭包干净 130 (脏 78); 仅认 `name(` 调用边时干净 131 (脏 77). 与文档 2.3 的 130 和 "verifier-13 算 131" 一致. [实测]
- 4 个干净候选 `prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels` 在两套口径下均为 1/0, 2/0, 1/0, 2/0, 不变; 其余 11 个闭包含脏, "不宜先动" 成立. [实测]

### 1.3 withHelpers 不发布核对

- 文档不发布 withHelpers 总数: 全文搜索 `withHelpers` 仅 2.3 行 98 与 9 节行 503, 只提 verifier-14 的示例 `closeAllMenus 8/7 -> 13/12`, `showViewerRefused 63/34 -> 65/35` 作为 "会变" 的说明, 未给 15 行汇总数或 208/303 池 withHelpers 净数. 文档中无 735, 517, 529, 361, 119 等旧数. [读码 / 实测]
- 自算 "把各闭包成员直接引用的 const 箭头助手加入成员集合, 但不再进一步展开助手自身" 的变体: 15 行中恰好 10 行变化 (`spCapPanel` 13/4, `spIdxHtml` 9/4, `spEvPanelBody` 3/1, `showViewerRefused` 65/35, `spSeg` 8/3, `spAddGridHtml` 6/2, `showViewerCancelled` 65/35, `spAddListHtml` 6/2, `spPermAsk` 9/5, `closeAllMenus` 13/12), 5 行不变 (`prettyName`, `spFsBar`, `spPushTrail`, `spCacheAgo`, `extSubLabels`). 文档 "10 行会变" 与示例 `closeAllMenus 8/7 -> 13/12`, `showViewerRefused 63/34 -> 65/35` 与自算一致; 该变体下池干净为 127, 文档未发布该值, 不构成承诺. [实测]
- 结论: R3-1 已消除. 文档口径与表格 15 行, 208 池 130, 合计 78 脏不再有矛盾; 不再发布不可靠的 withHelpers 数值. [实测 / 读码]

## 二. R3-S1 到 R3-S3 逐项

| 项 | 核对结果 | 证据强度 |
| --- | --- | --- |
| R3-S1 2.3 归因 | 已消除. 行 96 不再把 spFrameUrl 当 131/130 差异源, 改为 verifier-13 的 131 源于把 `spViewMenuRestoreFocus` 以值传给 `requestAnimationFrame` 的 `spFocusBackTry` 当边. 读码: 8203-8205 行 `spFrameUrl` 用 `location.pathname + location.search`; 8234 行 `spFrame` 内 `history.pushState(state, '', spFrameUrl())` 是直接调用; 11786-11794 行 `spViewMenuRestoreFocus` 在 11790 行 `requestAnimationFrame(() => requestAnimationFrame(spFocusBackTry))` 把 `spFocusBackTry` 作值传递. 自算两套闭包唯一翻转函数为 `spViewMenuRestoreFocus` (调用边口径不脏, 任意引用边口径脏; 其新增可达成员 `spFocusBackTry` 与经其调用的 `spViewHost` 均脏), 与文档一致. | 实测 / 读码 |
| R3-S2 report 旧数 | 主体已处理. report 44 行旧数只作 "已作废" 列举; report 52 行已改为 "最终定义与数见 2c 的 R3-1 后修订, 见 2.3/9", 不再把 132/208 与 193/303 当有效结果; 2d 节存在 (101-112 行) 记录 R3-1/R3-S1..S3. 残项见建议 S-2. | 读码 |
| R3-S3 130/190 与 303 池 | 部分处理. report 44 行已删有效断言, 改为 303 池总数不作断言, 只保留 208 池 130; report 128 行脚本清单仍写 "208 约 130 干净 / 303 约 190" 未标作废, 列为建议 S-2. 设计文档本身无 190, 无 303 池总数断言. | 读码 / 实测 |

- 设计文档 9 节: 只跟顶层 function 为边, 25 个 const 助手不展开, 130; 与 2.3 / 5.1 口径一致. 行 502-503 有一处句子截断, 列为建议 S-1, 不影响数字口径. [读码]

## 三. 整体自洽抽查

| 检查项 | 自算值 | 与文档对照 | 证据强度 |
| --- | --- | --- | --- |
| 文件形态 | 1350647 字节, 22324 行, 非空 21279, 2 个 `<script>` 起点 41 与 857, 主脚本闭于 22320, 22321 行为 `</script>`, token 137900; 顶层函数 711 与 parts.json 711 键一一对应, counts 74/352/285 | 与 2.1 / 8 节一致 | 实测 |
| 2.2 触达 token | 主脚本 document 234, $ 274, querySelector 148, querySelectorAll 62, getElementById 40, createElement 49, addEventListener 150, fetch 51, localStorage 53, sessionStorage 37, window 56; 函数体内 document 197, $ 177 (合计 374), querySelector 144, querySelectorAll 59, getElementById 38; 出现 5 类之一的函数 209 | 一致 | 实测 |
| 2.3 口径 A/B | 纯 303 / 触达 408; 原因 SP 218, DOM 168, state 51, storage 47, history/location 22, fetch 21, window 20, DIR 18; 303 中命中 51 项 DOM 属性表 95 个, 303 - 95 = 208; 208 内直接使用 querySelector/querySelectorAll 的 0 个; 属性表 51 项 | 一致 | 实测 |
| 2.4 SP 36 字段 | 23 声明 + 13 动态 = 36; 字段出现总数 840; 逐字段 token 总数表与文档降序表一致 (cfg 138, browse 95, sync 93, add 60 ... selAnchor 1); 动态 13 个名单一致 | 一致 | 实测 |
| 3.1 / 3.2 r/w 与 3.3 | 36 字段 r 合计 752, w 合计 88, r + w = 840, 抽样逐字段与 2.4 及表内一致 (cfg 131/7, admin 45/6, sec 20/3, sync 93/0, acc 5/9, admUnit 5/1, viewHost 5/1); 3.3 十四行逐格一致, w 和 30, r 和 62, 92 次访问 + 1 次裸 `SP.sync` 读 = 93 | 一致 | 实测 |
| 2.1 / 5.3 SET_DOC | 全文 21 行: 定义 1 (865), 分支 17, 注释 3 (7075, 7347, 21723); `if (SET_DOC)` 9, `if (!SET_DOC)` 4, 混合 4 (7169, 7977, 20872, 20890); 5.3 清单 17 行逐行命中 | 一致 | 实测 |
| 2.5 IIFE | 全文 `})();` 12 处: 82, 1046, 1132, 7982, 8017, 8429, 8768, 9359, 14769, 19422, 21878, 22320; `}())` 0 处; 起止行与文档 12 行表一致 | 一致 | 实测 |
| 4.2 映射 | `SEC_RENDER` 9065-9074 行 8 键 (含 global), `SEC_CONTAINERS` 9082-9088 行 7 键, `SP_SECS` 17417 行 9 个; 文档 4.2 描述一致 | 一致 | 实测 / 读码 |
| 4.3 与 5.2 | 8940-9820 行内 10 行 15 次匹配, 行号 9105, 9107, 9109, 9140, 9148, 9152, 9154, 9191, 9193, 9203 一致; `spSync*` 顶层 33 个, 其中 4 个段内触达 (15 次 token 命中), `spSyncSecTitles` (17444, 7 次 DOM token) 在段外, 3 个零触达不另计; 4 + 28 + 1 = 33; `spSyncRegisterSpecs` 9806-10068 共 263 行 | 一致 | 实测 |
| 5.1 表行号与直接调用 | 15 个候选的体量 104, 54, 54, 47, 31, 31, 26, 25, 23, 23, 22, 22, 20, 20, 19; 顺序与 2.3 超 30 行名单一致; 直接调用列 15 行逐项与自算顶层 function 调用一致 | 一致 | 实测 |
| 9 节复算 | 303/408, 95, 208, 51, 25 辅助名单, 130, 30/62/93 与正文一致; 旧值 280/302/213/96 只作废说明出现 | 一致 | 实测 |

- 新引入矛盾检查: 设计文档中 "计入闭包" 表述 0 处; "withHelpers" 仅 2 处, 均为 "不采用也不发布"; 无 withHelpers 总数; "119" 0 处; "132" 仅 1 处, 为 2.5 表行 134 的行号范围 1127-1132 的一部分 (无 132 总数断言); "193" 只作为 "其余 193 个候选" (208 - 15, 行 100) 出现, 非旧池总数. [实测 / 读码]
- 残留意措辞 (非硬矛盾) 见建议 S-1, S-3.

## 四. 新发现

### 阻断 (0 项)

无.

### 建议 (4 项, 均不阻断 PASS)

- S-1. 文档 9 节 502-503 行句子截断: "verifier-13 算 131 因其把 spViewMenuRestoreFocus 以值传给" 后缺 "requestAnimationFrame 的 spFocusBackTry 当边)" 一类收尾, 下一行直接跳到 "本设计不发布 withHelpers 数值". 2.3 行 96 的完整表述可作对照. 建议回填, 不影响数字. [读码]
- S-2. report.md 仍有旧数残项: 128 行 t10-closure4.mjs 说明写 "208 约 130 干净 / 303 约 190" 未标作废, 与同文件 44 行 "303 池总数不作断言, 130/190 已作废" 及 110 行不一致; 93 行 2c 历史处置行也仍含 "我的脚本 130/190" (作历史引述可接受, 宜标 "已作废"); 149 行仍写总量 "不稳定 (130 vs 131)", 现口径下 130 与 131 已归因为任意引用边与仅调用边的定义差. 建议清理 report 措辞. [读码 / 实测]
- S-3. 文档 2.3 行 101 仍写 "口径 B 的 208 个里约 77 个闭包含脏被引用方", 按当前 function-only 口径应为 78 个 (208 - 130); 同文件 5.1 行 341 已写 78. "约" 字弱化了矛盾, 建议改为 78 或删 "约 77". [实测]
- S-4. `docs/current/ARCHITECTURE.md` 第 7 节行 89 仍写 "按引用闭包干净的约 130 个 (边缘定义见设计文档 2.3, 逐项以 5.1 表为准)". 现设计文档 2.3 已把 130 定为 function-only 口径并解释 131 为定义差, "边缘定义" 措辞偏旧; 建议同步为 "function-only 引用闭包干净 130 个". 非设计文档本体, 不阻断. [读码]

## 五. 测试复跑表

| 命令 | 结果 | 退出码 | 耗时 | 证据强度 |
| --- | --- | --- | --- | --- |
| `node test/fwlint.mjs` (写 verdict 前) | `[ok] fwlint 367 文件, 零全角` | 0 | 0.3s | 实测 |
| `node test/runall.mjs --only=doc` | SUMMARY 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint), 总耗时 4.2s; 日志 `%TEMP%\lanshelf-check\check-2026-12-15T23-55-57.log` | 0 | 4.2s | 实测 |
| `node test/commentlint.mjs` | 扫描 111 个文件, 注释 848878 字符, 违规 5 处 (基线 32); 单独运行 exit 1 (语义为有违规即 1, 组内按基线判绿); 5 处均为既有项 (public/index.html 12374 行 3 处, 12913 行 4 处, test/measure-q1.mjs 第 1 行 2 类, test/setcheck.mjs 4361 行 1 处), 设计文档与 report 不在违规清单 | 1 | 3.6s | 实测 |
| 写 verdict 后 `node test/fwlint.mjs` | 见验收者声明 | - | - | 实测 |

### 产品文件与基线核对

| 项 | 自算值 | 结果 |
| --- | --- | --- |
| HEAD | `31a868ac8de8fe072814944dac3ad7edd1f47d76` | 与基线一致 [实测] |
| `public/index.html` | 1350647 字节, mtime 2026-12-14T17:14:36Z (本地 12-15 01:14:36), SHA256 前 16 位 46892749E553F8C3 | 仍为 12-14 [实测] |
| `public/app.css` | 402591 字节, mtime 2026-12-14T17:15:03Z, SHA256 前 16 位 2D83989965928400 | 仍为 12-14 [实测] |
| `public/parts.json` | 19835 字节, mtime 2026-12-14T23:53:44Z, SHA256 前 16 位 81A769FB1E6638D5 | 仍为 12-14 [实测] |
| `tools/dev/parts.mjs` | 14225 字节, mtime 2026-12-14T23:50:30Z, SHA256 前 16 位 2B021D01EB2081FD | 仍为 12-14 [实测] |
| `server.js` / `tray.ps1` / `tray-supervisor.ps1` | mtime 2026-12-15T21:25:22Z / 21:30:07Z / 21:29:51Z | 早于本任务窗口, 属前序任务 [实测] |
| 仓库根 | 仅 .git, backup, config, docs, logs, public, src, test, test-manual, tools 与既有根文件 | 无多余文件 [实测] |
| `git status --porcelain` | 与前几轮相同的既有 M 项, `?? docs/`, `?? src/` 与既有未跟踪测试/脚本 (cachepolicy.mjs 等及 tray-supervisor.ps1); 未执行任何 git 写操作 | 只读 [实测] |

## 六. 未覆盖范围

- 未运行浏览器组 (check:ui, e2e, synclive 等), 未运行默认全量, 未启动或调用真实托盘, 未运行 `启动托盘.vbs`.
- 未杀, 未重启, 未向 PID 10724 与 16420 发送任何信号; 未写真实 config, logs 或缓存; 未执行 git 写操作.
- 未验证批次 A/B/C 迁移后的运行时等价性; 未逐个人工确认 4 个干净候选的返回值语义.
- 未逐条重审第 4 节依赖图每个业务节点, 第 6 节每项回滚与测试描述的可执行性, 第 7 节除 renderSubMenu 外每项描述.
- 未逐项核对 2.4 的 13 个动态属性每一个运行时挂载点, 只核对 token 计数与名称集合; 未核对 SEC_CONTAINERS / SEC_RENDER / SP_SECS 的每个键值, 只确认所在行与键数.
- 未重跑旧版脚本 `ls-inv-7f5e5582` 内任何文件; 只用自写独立脚本.

## 七. 与 report.md 的差异汇总

- report 44 行口径与自算一致: 303 - 95 = 208, 208 + 130 干净 78 脏, function-only, 25 助手纳入时 10 行变, 4 候选不变, 303 池不作断言. [实测]
- report 107 行 2d 节对 R3-1 的记录与文档现状一致: 明确 function-only 为闭包列唯一口径, 不发布 withHelpers 数值; verifier-14 的示例 13/12 与 65/35 与自算变体一致. [实测]
- report 108-110 行对 R3-S1..S3 的处置记录与本次实测一致, 但 report 自身仍有 S-2 所列遗留 (128 行旧 "303 约 190" 等). [读码]
- report 117 行 fwlint 364 文件为历史时点; 本次复跑 367 文件, 差值为前几轮 verdict 备份与文档增量, report 已注明以当次输出为准, 不作缺陷. [实测]
- report 73 行产品 mtime 与本次实测一致. [实测]

## 八. 验收者声明

- 本次验收只读. 唯一写入的仓库文件是 `docs/work/T-20261216-10/verdict.md`. 覆盖前已确认 verdict.md 与 `verdict-r3-return.md` 字节相同 (SHA-256 均为 `1E37AE16A14ED6ECD8EA8D68C5541D06041C76C7313FB7D58FCD8A2B4A4C330F`), 未改动 `verdict-r1-return.md` (SHA-256 `13DAC202AECE0E4105B21C766AA4049A55A8A1BC740B43539F6F3DA153F562A3`), `verdict-r2-return.md` (SHA-256 `CA9B8442EAE231195404D5813E083270ED2960B75D827CE8C3ADFA3D8D480822`) 与 `verdict-r3-return.md`. 未修改设计文档, brief, report, status, 产品文件, 测试, 配置或后端文件.
- 未在仓库根或任何仓库目录创建临时文件. 独立脚本只放在 `%TEMP%\verify-15-17ee27d7\`, 交付前删除; `runall --only=doc` 自带日志位于 `%TEMP%\lanshelf-check\`, 属测试框架行为.
- 未执行 git add / commit / push / checkout / stash / restore; 未启动真实托盘或 `启动托盘.vbs`; 未触碰 PID 10724 与 16420; 未写真实 config, logs 或缓存.
- 证据强度: `[实测]` 为本次脚本或命令实际执行结果; `[读码]` 为只读当前源码或文档; `[推断]` 为推导未单独验证; `[文档]` 为转述. 行号以当前 `public/index.html` 与设计文档为准, 属易漂移事实.
- 写后复核: verdict.md 写入后复跑 `node test/fwlint.mjs` 为 `[ok] fwlint 367 文件, 零全角`, exit 0; 另用独立字符扫描确认 verdict.md 无非 ASCII 标点.
