# T-20261216-21 独立验收结论 (verifier-28)

结论: **PASS-WITH-NOTES** (阻断项 0; 非阻断观察见第 6 节)

验收对象: `E:\LanShelf` 工作区, T-20261216-21 (D-20261216-02 第 6 节批次 A 第 3 片: 6 单元从 `public/index.html` 原样迁入 `public/sp-util.js`).
验收方式: 只读独立复核当前磁盘文件与实际运行结果; 唯一写入本文件.
验收时间: 2026-12-16 16:02 至 16:07 +08:00, Node v26.15.0.
证据标记: [实测] 实际执行; [读码] 只读源码; [推断] 未验证; [文档] 转述旧文档或旧报告.

## 1 (a) 文件形态与哈希 [实测]

| 文件 | 字节 | SHA-256 | 行尾 / BOM / 行数 |
| --- | --- | --- | --- |
| `public/index.html` | 1320615 | `B5E841E132F923C75CC4F48E2CFCB68B1C7B065786D8C69853A17F316836EB08` | CRLF 21774, 裸 LF 0, 裸 CR 0, 双 CR 0, 无 BOM, 21774 行 |
| `public/sp-util.js` | 33038 | `B02E802A19192EA3CE846CA212FC69E42BBE6C3E7FEC16BA7FA8AF748B53E1E5` | LF 换行字节 605, 按行拆 606 行(含末尾空行), CRLF 0, 无 BOM |
| `public/parts.json` | 18829 | `596A93E3CD5DF80E6959168DFF50C9B757DABEE4F7738A192E8C54642E3DB6B4` | LF, 无 BOM |
| `PROJECT-MAP.md` | 25244 | `1030052FB9CEC9AC553C4ABBF2534947EC7ED94C5D188F354A6E1614E00E27CA` | LF, 无 BOM |
| `server.js` | 749145 | `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C` | 与快照逐字节一致 (`Buffer.equals` true) |

其余改动文件字节 / SHA-256 与 report.md 第 2 节表格逐项一致 [实测]:

- `test/sputilcheck.mjs` 24427 / `356831657A2BFF92456EC0F3D5091CB2E6EA22168B31C569F9FAD3B0CB2B52C0`
- `test/syncgatecheck.mjs` 8276 / `F3D44C4B01E1C5644DCDB1BDF91DE577C93E3D1F91820E693DDA0D8A14C2A7E1`
- `test/syncwiringcheck.mjs` 7100 / `ADDB8321972F736346E44A78DFC92EBD387126CB1C2BD6FF2E7593B98B07E782`
- `test/syncaliascheck.mjs` 9137 / `FAD445F6B229F11D93563E8BC898387D8A24D6A9CDEF4652F836048F4C523DEE`
- `test/runall.mjs` 48863 / `67F79E5736EB1DEA07395AE448780A1E2304AAB86F9AC043C9C670A104ECB00C`
- `docs/current/ARCHITECTURE.md` 21759 / `91F6AC45BDE9B8C19B858B794C4A7EFE275F04407D4E51F5395BA7B117351454`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 57779 / `EA70217C5EDAB07B8D23D493A5DC3FD0526A31ED71416120989249C906CEFFF7`

MANIFEST 自洽性 [实测]: `backup/rollback-T-20261216-21/MANIFEST.json` 列 12 个快照, 12/12 字节数与 SHA-256 均与快照文件一致; head 字段 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 目录共 13 项 (12 快照 + MANIFEST); 快照文件旧哈希与 brief.md 基线一致. 快照命名规则为路径中 `/` 换 `__` (备份目录本身被 `.gitignore` 第 35 行 `backup/` 忽略, 属预期).

## 2 (b) 改动面 [实测]

1. 重建证明: 从 `backup/rollback-T-20261216-21/public__index.html` (1324770 字节, SHA `2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868`, 21845 拆分行) 按 1-based 闭区间倒序删除 5 段 (5941-5968 共 28 行, 6012-6017 共 6 行, 6060-6079 共 20 行, 8731-8733 共 3 行, 12566-12578 共 13 行, 合计 70 行), 重建结果 1320615 字节, SHA `B5E841E1...36EB08`, 与当前 `public/index.html` 逐字节相等 (`rebuilt === current` true, Buffer equals true). 重建中经 CRLF 拆分后无任何行残留裸 LF.
2. 5 个原块逐字 (CRLF 转 LF) 出现在 `public/sp-util.js`: 每块恰好出现 1 次, `includes` 全 true. 字符数 (含尾部换行): subBlock 1242, audConst 316, audFn 925, escBlock 177 (去尾空行 176), briefBlock 654 (去尾空行 653). report 第 3 节的 5 个数 (1242/316/925/176/653) 与去尾空行口径一致. 各段边界核对: 5941-5968 含 SUB_CODEC_NAME 与 subCodecName 及注释, 6012-6017 含 AUDIO_CODEC_NAME 及注释, 6060-6079 含 audioCodecText 及注释, 8731-8733 含 spEsc 箭头定义两行与尾空行, 12566-12578 含 spUsersBrief 及注释与尾空行.
3. `sp-util.js` 内部变化: 文件头第 1-6 行改写为第 1-7 行 (三片口径, 新增第 3 片 6 个名字列表); 从第 8 行 `'use strict';` 起的原有 522 行 (按换行拆分) 与快照逐行完全一致, 是当前文件的前缀; 其后追加 75 行: 1 行分节注释 `/* ===== 第 3 片 ... ===== */`, 空行, 5 块原文, 块间空行分隔与文件尾换行. 未向块内添加任何注释.
4. 定义变化 [实测]: 顶层 `function` 声明 36 -> 39 (+subCodecName, +audioCodecText, +spUsersBrief); 顶层 `const` 箭头 0 -> 1 (+spEsc); 其它 `const` 1 -> 3 (+SUB_CODEC_NAME, +AUDIO_CODEC_NAME, 加上原 NAME_JUNK). `public/index.html` 中 6 个名字的定义数均为 0, `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME` 文本残留 0.
5. 调用点计数 (正则 `\bNAME\(`) [实测]: `spEsc(` 快照 173 -> 当前 170 (差 3, 即被迁走的 `spUsersBrief` 体内 3 处); `subCodecName(` 3 -> 2 (差 1, 被迁走的定义体内); `audioCodecText(` 3 -> 2 (差 1, 同上); `spUsersBrief(` 3 -> 2 (差 1, 同上). 其余源码因第 1 项逐字节重建而保持原样, 调用行未动.
6. `public/parts.json` [实测]: 仅移除函数键 `audioCodecText` (both) / `subCodecName` (both) / `spUsersBrief` (set), 无新增; 其余键顺序与归属与快照完全一致; counts 由 74/328/273 变为 74/327/271, `funcs` 672 条; 用当前 `tools/dev/parts.mjs` 的 `buildManifest(analyze(html))` 复算结果与 `public/parts.json` 逐字段相等.
7. `PROJECT-MAP.md` [实测]: 仅 3 行变化: 第 96 行 `index.html` 21845 行 / 693 函数 -> 21775 行 / 690 函数; "按片记忆" 分区函数数 37 -> 35 (删 `subCodecName` / `audioCodecText`); "角标弹窗" 分区 7 -> 6 (删 `spUsersBrief`). 其余行逐字相同.
8. 测试文件 diff [实测] (按行集合比对与 LCS diff):
   - `test/syncgatecheck.mjs`: 仅 1 行, 第 132 行函数计数 675 -> 672.
   - `test/syncwiringcheck.mjs`: 仅 1 行, 第 125 行函数计数 675 -> 672.
   - `test/syncaliascheck.mjs`: 3 行, 第 10 行注释 675 -> 672, 第 139 行断言 675 -> 672, 第 144 行 CRLF 断言 21844 -> 21774 (裸 LF 判定式未改).
   - `test/runall.mjs`: 4 条 note 更新 (第 368 行 sputilcheck 改为第 3 片口径与 672; 第 370 行 syncwiringcheck 672; 第 372 行 syncgatecheck 672; 第 374 行 syncaliascheck 672), 其它行未改.
   - `test/sputilcheck.mjs`: 8 行删除 / 94 行新增 (LCS 口径). 新增 `MOVED3_FN` / `MOVED3_CONST` / `MOVED3` 并并入 `ALL_MOVED`; 新增 2c 节 `P3_CASES` 37+30+25+14 = 106 组, `P3_SHA` 4 条, `CONST_SHA`, 表键序值对拍, 4 条抽样; 定义与删除检查扩至 6 单元; 纯度检查保留 8 个标识符; 调用点断言 170 与 2/2/2; 675 -> 672 三处 (analyze / parts 键数 / counts 合计) 并新增 counts 74/327/271 断言.
9. 文档 diff [实测]: `docs/current/ARCHITECTURE.md` 仅新增第 89 行 T-21 记录 (1 行); `docs/decisions/D-20261216-02-frontend-state-ownership.md` 仅在头部新增第 25 行 T-21 实施记录与第 26 行空行 (2 行); 历史行未改.
10. `server.js` 与快照逐字节一致 [实测]. 改动窗口 (2026-12-16 15:45 起) 内 mtime 变化的文件仅限允许清单: 12 快照 + MANIFEST, `public/index.html`, `public/sp-util.js`, `public/parts.json`, `PROJECT-MAP.md`, 5 个测试文件, 2 个文档, `docs/work/T-20261216-21/` 下 brief/status/report; 无其它产品代码 / 测试 / 文档 / 配置被改.

## 3 (c) 行为对拍 [实测]

从 T-21 快照 `public__index.html` 按 5 段行区间提取原文 (LF 连接) 在独立 vm 上下文求值作为基线, 与当前 `public/sp-util.js` 全文在同样 vm 上下文求值对拍; 用例取自当前 `test/sputilcheck.mjs` 的 `P3_CASES` / `P3_SHA` (只读解析, 未执行修改). vm 上下文仅注入 Math/Date/Set/String/Number/Array/JSON/RegExp/console.

| 单元 | 用例数 | 基线 SHA-256 | 当前 SHA-256 | 与内嵌 P3_SHA |
| --- | --- | --- | --- | --- |
| `subCodecName` | 37 | `08C9E59522DFFC96BCBF439E2E142FB2A0B519C027706EF47167EF145410EA4C` | 同左 | 一致 |
| `audioCodecText` | 30 | `568995596492BC1B77AD6B55BE1BE2A3D8C1B4B9CE3ADB2F810BE3F03B53DAEE` | 同左 | 一致 |
| `spEsc` | 25 | `DDFCE08FCFE32ED2BAFF705D46B1C04DD86277FB6764076F2F6DD2A9BC234F13` | 同左 | 一致 |
| `spUsersBrief` | 14 | `ADDAFE915BF764ED1E5D03C62931BB0B27865A333A218A7268224ADBEC4A6E28` | 同左 | 一致 |
| `SUB_CODEC_NAME` + `AUDIO_CODEC_NAME` | 2 表 (20 键 / 11 键) | `A3D73F2D13CD1561DA5577203FA53589A4482B2A1EC6022936437C9A4A2FB6C1` | 同左 | 一致 |

基线对拍 5/5 一致, 106 组输入输出逐项相等 (NULL/undefined/数字/数组/非数组对象/含 HTML 特殊字符与中文输入均覆盖). `CONST_SHA` 内嵌值与本项实测值相同.

`spEsc` 词法绑定验证 [实测]: 执行 `sp-util.js` 后 vm 上下文对象上 `hasOwnProperty('spEsc')` 为 false, `ctx.spEsc` 为 `undefined`, `typeof vm.runInContext('spEsc', ctx)` 为 `function`; `Object.getOwnPropertyDescriptor(globalThis, 'spEsc')` 为 `null` (const 词法绑定位于全局词法环境, 不挂对象属性). 同理 `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME` / `NAME_JUNK` 不在 ctx 对象属性上; 而函数声明 `subCodecName` / `audioCodecText` / `spUsersBrief` / `prettyName` 为 ctx 自有属性.

结构与纯度 [实测]: `analyze()` 返回 672 个顶层函数, 闭包 8 轮, 归属 home 74 / set 327 / both 271; 主脚本 `vm.Script` 编译通过; 6 个迁移名字均不在 `analyze()` 结果. 用 `tokenize(sp-util.js)` 取标识符 token, `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history` 8 个均为 0 次 (原文注释里出现 `SP` 字样不构成标识符). `sp-util.js` 全文件全角 / 弯引号 / 破折号 / 省略号字符数为 0.

## 4 (d) 测试复跑 [实测]

全部命令在 `E:\LanShelf` 以 `node` 执行, 输出与退出码原样采集.

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 通过 215, 失败 0 |
| `node test/syncaliascheck.mjs` | 0 | 通过 58, 失败 0 (672 函数 / 8 轮 / CRLF 21774 断言绿) |
| `node test/syncgatecheck.mjs` | 0 | 通过 31, 失败 0 |
| `node test/syncwiringcheck.mjs` | 0 | 通过 40, 失败 0 |
| `node test/partlint.mjs` | 0 | 3 项通过, 0 违规; counts 74/327/271; 顶层 let 122 |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 432 文件, 零全角 |
| `node test/commentlint.mjs` | 1 | 扫描 116 文件, 违规 5 处, 均既有 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 通过 36, 失败 0 |
| `node test/synclive.mjs` | 0 | 通过 120, 失败 0 |
| `node test/gracetailcheck.mjs` | 0 | 通过 33, 失败 0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 首跑 1, 复跑 0 | 首跑异常见第 6 节; 随后连续 2 次 `284 PASS / 0 FAIL` |
| `node --check server.js` | 0 | 通过 |

另 `node --check` 4 个改动的 `.mjs` 测试文件均退出 0.

commentlint 5 处既有违规核实 [实测]: `public/index.html:12076` (3 处间隔号 U+00B7) 与 `public/index.html:12552` (4 处间隔号), `test/measure-q1.mjs` 2 处 (本机盘符路径 / 路径不存在), `test/setcheck.mjs:4361` 1 处 (间隔号). 对应快照行 12134 / 12135 / 12624 在 T-21 改动前已含同一间隔号, 另 2 个文件本轮未改 (mtime 不在改动窗口). 间隔号非全角字符, fwlint 有意不判. 结论: 无新增违规, 退出码 1 属基线内既有存量.

## 5 (e) 隔离 [实测]

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git reflog -n 1` 末条为 2026-12-15 10:05 的提交, 本轮无新 commit, 未执行 git add / commit / push.
- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 我的测试前后两次核对相同. 其余真实日志大小与 mtime 在验收前后无变化 (`server.diag.log` 175266, `server.err.log` 0, `tray.log` 131897, `server.out.log` 166418 mtime 2026-12-16T07:21:23Z).
- `config/` 8 个文件字节数与 SHA-256 与 MANIFEST 8/8 一致 (admin-secret.key / admin.json / covers.json / folders.json / search.json / theme.json / thumbs.json / users.json); MANIFEST 的 mtime 保留到毫秒, 当前 NTFS 时间戳截断到 100ns 再四舍五入, 显示差 0.001ms, 无可写迹象.
- PID 10724 与 16420 验收前后均存活 (node 进程, 启动时间分别为 2026-12-15 10:08:33 与 2026-12-15 02:07:06); 未杀或重启.
- `test-manual/` 192 项, 无 T-21 / T21 / v28 相关残留; 仓库根无临时脚本.
- `backup/rollback-T-20261216-21/`: 12 快照 + MANIFEST, 13 项, 全部命中 MANIFEST 8/8 + 12/12.
- 我的全部临时脚本与输出只在 `%TEMP%\v28\`, 未在仓库建临时文件.
- 本轮未启动真实服务; 复跑的自起实例类套件 (docacheck / synclive / gracetailcheck / logpoll / selftest) 按其自身设计使用随机端口桩或临时数据目录. `selftest.js` 的 Chrome 用户目录与 stderr 在系统 TEMP (`fb-chrome-selftest-*`, `fb-selftest-chrome.err`), 不在仓库.

## 6 (f) 结论与观察

结论: **PASS-WITH-NOTES**. 阻断项 (RETURN 理由): 无. 全部功能性验收标准 (a)-(e) 通过: 产品改动可由快照按 5 区间逐字节重建, 6 单元逐字迁出, 调用点保持原样, 行为基线 5/5 一致, 文档与测试同步到位, 隔离未被破坏.

非阻断观察:

1. [实测] 计数措辞口径不一致 (仅文档与注释文字, 不影响代码, 行为或测试):
   - 实测 `sp-util.js` 当前为 39 个顶层 `function` 声明 + 1 个 `const` 箭头 (`spEsc`) + 3 个 `const` 常量 (`NAME_JUNK`, `SUB_CODEC_NAME`, `AUDIO_CODEC_NAME`), 即函数型定义 40 个, 全部顶层名字 43 个.
   - `report.md` 第 1 节写 "函数定义 36 -> 39 个 (含 const 箭头 spEsc)" 与 "共 42 个单元": 若含箭头应为 36 -> 40; 第 1 片 7 + 第 2 片 30 + 第 3 片 6 = 43 个名字, 不是 42.
   - `test/sputilcheck.mjs` 第 5 行注释 "共 39 个函数定义 (含 const 箭头) + 3 个 const 常量" 同样少计箭头 1 个.
   - `test/runall.mjs` 第 368 行 note "44 单元迁出 (39 函数 + NAME_JUNK + 2 常量表; 第 1 片 7 + 第 2 片 30 + 第 3 片 6 含 spEsc...)" 内部不自洽: 7+30+6 = 43; "39 函数 + 1 + 2" = 42 且漏了 spEsc.
   - `ARCHITECTURE.md` 第 89 行 "39 个函数定义 (36 + 3) 与 3 个 const 常量" 只数了 `function` 声明, 未把 `spEsc` 箭头计入函数定义. 建议后续统一为 "39 个 function 声明 + 1 个 const 箭头 + 3 个 const 常量, 共 43 个顶层名字". 上述数字均未被任何断言钉住, 测试全绿, 不构成阻断.
2. [实测] `node test/selftest.js` 首跑退出 1: `自检跑不起来: Error: 页面样式未就绪(navigate): {"rs":"complete","main":false,"ext":0,"rules":0}` (Chrome stderr 只有 DevTools listening). 随后立即连续复跑 2 次均为 `284 PASS / 0 FAIL`, 退出 0. 判断为首跑 Chrome 启动 / 资源加载瞬时抖动 (推断: 页面此时 main 未渲染, ext 样式表计数 0), 无证据指向 T-21 改动 (T-21 未改 selftest.js 与样式); 非阻断, 但复验时若再遇需重跑.
3. [实测] `fwlint` 本轮报告 432 文件零全角 (写入本 verdict.md 后复跑为 433 文件零全角, 退出码 0), report 记为 430; 差异应为扫描时仓库文档数变化导致, 零全角结论不变.
4. [实测] `sp-util.js` 的 LF 字节数 605, 按换行拆分为 606 行 (含末尾空行); report 写 "LF 606 行" 为拆分口径, 两口径自洽无缺陷. `index.html` 为 21774 个 CRLF 行终止符, 无末尾裸行.
5. [实测] `parts.json` / `PROJECT-MAP.md` 由当前生成器复算与磁盘文件完全一致; MANIFEST 12 快照哈希全部匹配, 回滚材料可用.
6. [文档] report 第 7 节声明未跑默认全量与其他浏览器组; 本验收仅复跑任务要求的 17 条命令加 `node --check` 与 4 处文件级 diff, 未做真实浏览器端到端 UI 回归 (selftest 桩渲染已过). 属范围说明, 非缺陷.
