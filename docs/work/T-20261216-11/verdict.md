# T-20261216-11 验收结论 (第二轮)

任务编号: T-20261216-11
验收对象: `public/index.html` 主启动 `init()` 显式化为 `bootShared` / `bootSettings` / `bootHome` (批次 C) 与 `docs/current/ARCHITECTURE.md` 第 7 节修订
验收者: verifier-17 (独立只读验收, 第二轮)
验收时间: 2026-12-16 08:37 - 08:52 +08:00
上一轮: `verdict-r1-return.md` (verifier-16, RETURN; 原文明确 "代码本身零缺陷, 无需改代码", 唯一阻断为 ARCHITECTURE 第 7 节既有行失真)

## 结论

**PASS**

- 阻断已消除: `ARCHITECTURE.md:90` 已把 "三函数在文件中并不存在" 限定为 "该设计撰写时 (T-20261216-10 基线)", 并在同句写明 T-20261216-11 的当前事实与调度语句; 与同节第 89 行及当前源码 (三个嵌套具名 async 函数 22210/22246/22270, 调度 22329-22331) 一致, 不再自相矛盾. [实测/读码]
- 文档改动为最小幅度: 相对快照仅 2 行变化 (插入第 89 行; 原第 89 行改写为现第 90 行); 其余 111 行逐字节相同. 仍为 LF 换行, 无 BOM. [实测]
- 代码未动: `public/index.html` 1351419 字节, SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`, mtime 2026-12-16 08:09:51 (早于 r1 验收起点 08:24, 也没有被本轮任何操作触碰). [实测]
- 等价性独立复算: 三个嵌套函数体 34+22+57=113 行与原 `init()` 体 113 行去缩进后 0 差异, 每行恰为原行前置 2 空格; token 序列 (复用 `tools/dev/parts.mjs` 的 `tokenize`) 635/635 完全一致; 语法编译通过; 顶层函数 711/711 名称序列一致; `buildManifest(analyze(new))` 与 `public/parts.json` 深度相等. [实测]
- 测试复跑: partlint / fwlint / themelint / versionlint / docacheck / `runall --only=doc` / synclive 全部通过; commentlint 仅既有 5 处违规, 新区域零违规. [实测]
- 隔离: 真实 `logs/` 中 4 个静态文件与 `config/` 8 文件全程未变 (`admin-audit.log` 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`); `server.out.log` 仅由存活 PID 16420 的 `/api/stats` 轮询自然增长; PID 10724/16420 存活; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 仓库根无新增条目. [实测]

## 阻断项复核 (r1 的 1 项阻断: ARCHITECTURE 第 7 节 T-10 指向行与现状矛盾)

### 当前两行文本 [实测/读码]

- 第 89 行 (新增, T-20261216-11): "启动显式化 (T-20261216-11): `init()` 现为三个嵌套具名 async 函数的调度壳: `await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`. 三段语句与注释是从原 `init()` 逐行搬入 (仅整体缩进 +2), 顶层函数表不变 (711 键, `parts.json` 未改); 三段是嵌套函数而非顶层函数, 所以 `parts.json` 与 `partlint` 规则不受影响. 行为与原 init 等价." 该行不含 "22206" (r1 建议 3 已采纳).
- 第 90 行 (改写, T-10 指向行): 以 "前端结构与状态归属设计见 `docs/decisions/D-20261216-02-frontend-state-ownership.md` (T-20261216-10)." 起; 随后为 "该设计撰写时 (T-20261216-10 基线) `bootShared / bootHome / bootSettings` 三函数在文件中并不存在, 真实启动是 `init()` 内的三段职责; 随后的 T-20261216-11 已把 `init()` 改写为三个嵌套具名 async 函数 `bootShared` / `bootSettings` / `bootHome` 并显式调度 (`await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`), 见本节上一条. 设计文档中其余数字 (字段数, 纯度, 闭包) 为 T-10 基线读数;"; 自 "`SP` 字面量声明 23 个顶层字段 ..." 起到行末与快照原行逐字节相同.

### 自算 diff [实测]

- 行数 112 -> 113; 字节 14388 -> 15193 (+805). 换行: 当前 LF 112 个, CRLF 0; 无 BOM (首 3 字节 `23 20 E5`).
- 删除现第 89 行后与快照比较: 仅 1 行不同 (原第 89 行位置, 即被改写的 T-10 指向行); 现第 1-88 行与第 91-113 行对应快照第 1-88 行与第 90-112 行, 逐字符 (含行尾) 相同.
- 改写行前缀 89 字符 (到 "(T-20261216-10)") 原样保留, 中间插入基线限定与 T-11 现状, 尾部自 "`SP` 字面量声明" 起原样保留.
- 一致性: 第 89 行所述现状逐项对得上源码: 三个 `async function bootShared() {` / `async function bootSettings() {` / `async function bootHome() {` 嵌套在 `init()` 内 (22210/22246/22270); 调度三行 22329-22331 逐字一致; 顶层函数 711; `public/parts.json` 19835 字节, SHA-256 `81A769FB1E6638D583C1DF2597D1BCECC0EDE14EE752295CC5499F4761B66AE2`, mtime 2026-12-15 07:53:44, 未改.
- 残留旧说法检查: `docs/current/` 全目录检索 "并不存在" 仅 `ARCHITECTURE.md:90` 一处, 且带 "该设计撰写时 (T-20261216-10 基线)" 限定并紧跟现状; `docs/current/` 其余文件不含 `bootShared`/`bootSettings`/`bootHome`. 第 90 行保留的基线数字抽样可对上当前源码: 顶层函数 711, `spSync*` 33 个, `spSyncSecTitles` 位于 17444 行 (`function spSyncSecTitles() {`), 设计文档 2.3/5.1 为 303/208/130. 未逐项重算全表. [实测/读码]
- 判定: 阻断消除. "并不存在" 现在是明确的 T-10 基线历史陈述, 不是现状断言; 第 89 行与第 90 行不再矛盾.

### 关于 T-10 设计文档本体 (TOCTOU 判断)

- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 仍是 T-10 交付原样 (53777 字节, mtime 2026-12-16 08:04:06, 未改): 第 27 行 "已经确认 ... 三个函数并不存在", 第 404 行 "`bootShared / bootHome / bootSettings` 并不存在", 第 143/247 行 22206-22320 等数字均为 T-10 基线; 头部自述 "状态: current (设计文档, 未改动任何产品代码)".
- 判断: 不构成阻断, 无需在本任务内改写. 理由: (1) 按 `docs/current/README.md` 第 2 节, `docs/decisions/` 属优先级 5 的历史资料, 当前架构契约以 `docs/current/ARCHITECTURE.md` (优先级 2) 为准; (2) ARCHITECTURE 第 90 行在指向设计文档的同一句内注明 "该设计撰写时 (T-20261216-10 基线)" 与 "设计文档中其余数字 ... 为 T-10 基线读数", 且紧接 T-11 现状, 从当前契约入口进入设计文档的读者不会把第 27/404 行当作现状; (3) 设计文档保持基线快照不改写, 与历史资料不事后改写的做法一致; 任务包允许修改范围也不含 `docs/decisions/`.
- 建议 (非阻断, 留给维护者决定): 设计文档头部 "状态: current (设计文档, 未改动任何产品代码)" 与第 27/404 行对直接打开该文件的读者仍有歧义. 可在文件顶部 (属性区, 不改正文) 加一行历史标注, 例如 "实施状态: T-20261216-11 已按第 6 节批次 C 把 init() 显式化为三个嵌套具名 async 函数; 本文数字为 T-20261216-10 基线". 本轮不改.

## 建议处理情况 (r1 的 3 条建议)

| 编号 | r1 建议 | 现状核对 | 判定 |
| --- | --- | --- | --- |
| S-1 | `report.md` 括注 "原 22207-22244 行" 应为 "原 22207-22240 行" | `report.md:24` 已为 "原 22207-22240 行 (公共段, 含 try/catch 与两次 applyTheme, writeThemeCookie)"; `report.md:27` 为 "原 22241-22262 行 (含四行注释与 if (SET_DOC) { ... return; } 整个块)"; 原 22241-22244 四行注释现位于新 22247-22250; 修订说明见 `report.md:93` | 已处理 [实测] |
| S-2 | `report.md:48` 的 fwlint 文件数注明时点 | 第 48 行保留原实测 "369 文件"; 修订节 `report.md:94` 注明 "369 是交付时点值 ... 以当次输出为准" | 已处理 [实测]; 见新发现建议 2 |
| S-3 | `ARCHITECTURE.md` 第 7 节 T-11 新行去掉 "(22206 行起)" 行号锚点 | 现第 89 行不含 "22206", 改为 `init()` / 三个嵌套具名 async 函数 / 调度语句 / 711 键等符号与结构描述 | 已处理 [实测] |

- `report.md` "验收后修订" 一节 (85-96 行): 第 87 行对 r1 结论的转述与 `verdict-r1-return.md` 原文一致; 第 91/92/93/94 行四条处置逐条与磁盘现状相符 (文档改法, 未动代码). [实测]
- "验收后修订" 所称 "仅改文档, 代码未动" 属实: `public/index.html` mtime 08:09:51 早于 r1 (08:24 起) 与本轮 (08:37 起). [实测]

## 代码未动与等价性抽查 [实测]

- 文件: `public/index.html` 1351419 字节, SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F` (与 r1 一致), 按换行 22335 个 CRLF (与 r1 的 "CRLF 22335, 裸 LF 0" 同一事实; 按 `\n` 切分长度 22336, 与报告口径一致).
- 快照: `backup/rollback-T-20261216-11/public__index.html` 1350647 字节, SHA-256 `46892749E553F8C3B4AF7739035F1720D0218E3B0E0724223AD6F3C856694A69`. `MANIFEST.json` 5 条目逐项核对字节数与 SHA-256 全部匹配: `public__index.html` 1350647 / `46892749...694A69`; `public__parts.json` 19835 / `81A769FB...6AE2`; `docs__current__ARCHITECTURE.md` 14388 / `22C8C5D9...32FB`; `docs__current__CONFLICTS.md` 22342 / `8FC7DC8F...3F9E`; `test__runall.mjs` 47580 / `A51781D7...4F26`.
- 三函数体: `bootShared` 22210-22245, 体 22211-22244 (34 行); `bootSettings` 22246-22269, 体 22247-22268 (22 行); `bootHome` 22270-22328, 体 22271-22327 (57 行). 34+22+57 = 113.
- 原 `init()`: 快照 22206-22320, 体 22207-22319 = 113 行. 原 22241-22244 四行注释位于 `bootSettings` 内 22247-22250.
- 逐行: 113 行 trim 逐一比较 0 差异; 113 行非空行全部满足 新行 = 2 空格 + 原行 (0 行例外); 行号映射: 原 22207-22240 -> 新 22211-22244 (+4); 原 22241-22262 -> 新 22247-22268 (+6); 原 22263-22319 -> 新 22271-22327 (+8).
- token 序列: 三函数体拼接 635 token, 原体 635 token, 序列完全一致 (0 差异).
- 前后缀: 公共前缀 981955 字符 (首差异在新 22207 行首, 新为 `/`, 旧为 `a`); 公共后缀 40 字符 `\r\n})();\r\n</script>\r\n</body>\r\n</html>\r\n`. 其余文件内容逐字节相同.
- 语法: `new vm.Script(主脚本)` 新 938960 字符通过, 快照 938314 字符通过.
- 全主脚本 token: 新 137944 / 旧 137900 (+44). 增量: `return` 1770 -> 1771 (+1), `await` 223 -> 226 (+3), `if` 2712 -> 2713 (+1), `async` 75 -> 78 (+3); `try` 262/262, `catch` 289/289, `else` 282/282 不增; `bootShared`/`bootSettings`/`bootHome` 各 0 -> 2 (声明 + 调用); `init` 1/1; 新区域内 `this`/`arguments`/`new.target`/`super`/`yield` 0 次.
- 控制流位置 (读码): `await` 新 22218 (`state.cfg = await (await fetch('/api/config')).json();`, 在 `bootShared` 内, 函数为 async) 与调度 22329/22330/22331; `return` 仅 3 处: 22267 (`bootSettings` 内 `if (SET_DOC)` 块末, 对应原 22261), 22316 (`bootHome` 内 `if (wantSet) { location.replace('/settings'); return; }`, 对应原 22308), 22330 (init 调度壳). init 壳 22206-22332 (127 行), 末行 `})();`.
- 括号平衡 (去注释/字符串): `bootShared` `{`4/`}`4, `(`17/`)`17, `[`1/`]`1; `bootSettings` 3/3, 13/13, 0; `bootHome` 11/11, 44/44, 0; init 区域 22206-22332 原始计数 `{`23/`}`23, `(`84/`)`84, `[`1/`]`1.
- 顶层函数: `analyze(新)` 711, `analyze(快照)` 711, 名称序列逐项相同; rounds 8; 三个 boot 函数均不在顶层表内; `buildManifest(analyze(新))` 与 `public/parts.json` (`counts` home 74 / set 352 / both 285) 深度相等. `public/parts.json` SHA-256 `81A769FB...6AE2` 未变; `tools/dev/parts.mjs` 14225 字节, SHA-256 `2B021D01EB2081FD610C33CD88AD89D3978975FB9B1F0E36C2150EA4194011C9` 未变; `CONFLICTS.md` 22342 字节, SHA-256 `8FC7DC8FD3D1D1F3748ACCC92B8EDC536D129B93BCFA955A9B59AF8D93733F9E` 未变.

## 测试复跑表 [实测]

| 命令 | 结果 | 退出码 | 备注 |
| --- | --- | --- | --- |
| `node test/partlint.mjs` | 3 项通过, 0 违规; 711 顶层函数, counts 一致 74/352/285; 顶层 let 122 (仅 INFO) | 0 | 08:39 运行 |
| `node test/fwlint.mjs` | 373 文件, 零全角 | 0 | 含文档全量 |
| `node test/commentlint.mjs` | 111 文件, 注释 849,082 字符, 违规 5 处 (index.html:12374 与 12913 的间隔号, measure-q1.mjs:1 两项, setcheck.mjs:4361 间隔号), 全部为既有项; 22206-22332 区域零违规 | 1 (既有语义) | 低于基线 32 |
| `node test/themelint.mjs` | 10 项一致 (16 组对拍) | 0 | |
| `node test/versionlint.mjs` | 1.10.1 两处定义一致 | 0 | |
| `node test/runall.mjs --only=doc` | SUMMARY 6/6 通过, 4.2s (commentlint, fwlint, versionlint, themelint, partlint, changeloglint), 总耗时 4.3s | 0 | 08:39:03 启动; 日志已清理 |
| `node test/docacheck.mjs` | 通过 36 条, 失败 0 条, 8.4s | 0 | 自起临时实例, 自清 |
| `node test/synclive.mjs` | 通过 120 / 失败 0, 12s | 0 | TEMP/TMP/LOCALAPPDATA 重定向到 `%TEMP%\t11-verify17\env`; 临时实例端口 8796, CDP 9340/9341; 结束后无 Chrome 残留 |
| `new vm.Script(主脚本)` | 新 938960 / 快照 938314 字符, 均通过 | n/a | |
| `analyze` 对账 | 711/711 同名同序, rounds 8; manifest 与 `parts.json` 深度相等 | n/a | |
| `node test/setcheck.mjs` | 未复跑 | n/a | 报告的 652/6 与快照对照仅 [文档] |

## 新发现问题

### 阻断项

无.

### 建议 (均非阻断, 不影响 PASS)

1. 设计文档历史标注: 见 "关于 T-10 设计文档本体". `D-20261216-02-frontend-state-ownership.md` 头部 "状态: current" 与第 27/404 行 "并不存在" 对直接打开该文件的读者有歧义; 建议维护者在属性区加一行 T-11 实施后的历史标注, 不改正文数字 (保持 T-10 基线快照).
2. 时点数字与元数据小漂移: (a) `report.md:94` 写 "现 372", 我 08:39 实测 `fwlint` 为 373 文件 (该数随落盘文档数变化, 正文已写 "以当次输出为准", 不构成错误); (b) `status.md:15` "最后更新时间: 2026-12-16 08:40 +08:00" 与文件 mtime 08:37:27 不一致. 后续报告可只写 "零全角, 文件数以当次输出为准", 状态时间与实际写入对齐.
3. 措辞: `ARCHITECTURE.md:90` "该设计撰写时 (T-20261216-10 基线)" 中 "撰写时" 与 "基线" 同指, 略重复, 可精简; 纯文字, 不影响事实.
4. `ARCHITECTURE.md:90` 保留了 T-10 基线的行号 "17444 行" (`spSyncSecTitles`); 本轮核对仍在 17444 行且该句已标为基线读数, 不构成错误. 后续若前端再有改动, 以设计文档 5.1 与前缀说明为准.

## 未覆盖范围

- 未复跑 `setcheck` (报告称 652 通过 / 6 失败, 并用快照对照为同样 6 条) 及其它浏览器组 (`admui`, `sethash`, `setovroot`, `setwrite`, `e2e`, `p1check`, `mobilecheck` 等); 这些仅 [文档].
- 未对真实 8787 实例 (PID 10724) 做页面操作或登录验证; 测试只用隔离临时环境.
- 未逐项重算设计文档全部 T-10 基线数字 (303/208/130 等全表), 只抽样核对第 90 行引用的 711 / 33 / 17444 与文档 2.3/5.1 的对应.
- 未审 `docs/decisions/` 其余文件与其它任务产物; 未改 `docs/decisions/`.
- 三处 `await` 引入的微任务跳转的浏览器级时序影响未专项测量; 以 token 等价与 synclive 120/0 回归间接覆盖, 属 [推断].

## 隔离核对 [实测]

- 真实 `logs/`: `admin-audit.log` 18212, mtime 2026-12-16 02:06:59, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266, 2026-12-15 10:11:02; `server.err.log` 0, 2026-12-15 10:08:33; `tray.log` 131826, 2026-12-15 10:08:34 -- 与 r1 记录完全一致. `server.out.log` 由 110987 (r1 时) 增长到 129985 (08:47), 内容为 PID 16420 每 30 秒的 `GET 200 /api/stats`, 属存活实例自然输出, 非测试写入.
- 真实 `config/` 8 文件长度与 mtime 全程不变: `admin.json` 1236 (2026-12-15 02:16:37), `admin-secret.key` 64 (2026-12-14 18:35:47), `covers.json` 34 (2026-12-14 17:36:12), `folders.json` 229 (2026-12-14 17:39:15), `search.json` 152 (2026-12-14 17:38:50), `theme.json` 23 (2026-12-14 17:36:12), `thumbs.json` 721 (2026-12-14 17:42:03), `users.json` 1269 (2026-12-13 22:11:34).
- 进程: 验收前后 `node.exe` 仅 10724 (`server.js`) 与 16420 (轮询宿主); synclive 结束后无 `chrome.exe` 残留; 10724/16420 未被杀或重启.
- 仓库: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 仓库根条目与验收开始时一致; 未执行任何 git 写操作.
- 临时文件: 本验收者脚本与重定向环境在 `%TEMP%\t11-verify17` (含 `check.mjs`, `check2.mjs`, `q.mjs`, `env/`), 已整体删除; 本次 `runall` 日志 `%TEMP%\lanshelf-check\check-2026-12-16T00-39-03.log` 已删除; 本次 synclive 的 `ls-sync-i0sLYQ` 在重定向目录内, 随 `t11-verify17` 一并删除. `docacheck` 自起临时目录已自清.

## 验收者声明

- 只读验收; 唯一写入的仓库文件是 `docs/work/T-20261216-11/verdict.md` (覆盖 r1 留下的同名副本; 覆盖前 `verdict.md` 与 `verdict-r1-return.md` 同为 15847 字节, SHA-256 均为 `31DFD0EA271BA87AF6F5BDF8E2AD80AD575265EB3CD9305933E6A449E863614F`; `verdict-r1-return.md` 未触碰).
- 未修改 `public/index.html`, `public/parts.json`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/decisions/` 下任何文件, `report.md`, `status.md`, `brief.md`, 任何测试, `tools/dev/parts.mjs`, `server.js`, `src/`, 托盘文件.
- 未执行 git add / commit / push / checkout / stash / restore; 未杀或重启 PID 10724/16420; 未写真实 `config/` 与 `logs/`.
- 收尾复跑 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc`: 本 verdict.md 落盘后全仓库仍零全角 (373 文件), doc 分组 6/6; 该次 runall 临时日志已清理.
