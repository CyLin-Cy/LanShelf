# T-20261216-11 验收结论

任务编号: T-20261216-11
验收对象: `public/index.html` 主启动 `init()` 显式化为 `bootShared` / `bootSettings` / `bootHome` (批次 C) 与 `docs/current/ARCHITECTURE.md` 第 7 节新增行
验收者: verifier-16 (独立只读验收)
验收时间: 2026-12-16 08:24 - 08:38 +08:00

## 结论

**RETURN**

- 代码与测试面全部通过: `init()` 原体 113 行与三个嵌套具名函数体并集逐行一致 (0 差异, 且每行恰为原行缩进 +2), 去注释后 token 序列 635/635 完全一致, 注释 50/50 完全一致; 语法编译, 顶层函数拓扑 (711 键, 74/352/285), partlint, fwlint, commentlint (仅既有 5 处), doc 分组 6/6, themelint, versionlint, docacheck 36/0, synclive 120/0 均为实测通过. **代码本身无需任何改动**.
- 阻断 1 项 (文档-源码冲突, 属允许修改的 `docs/current/ARCHITECTURE.md`): 同文件第 90 行仍陈述三个函数 "在文件中并不存在", 与新增第 89 行及当前源码直接矛盾. 修订该句后可复核放行.
- 建议 3 项 (非阻断): 见下节.

## 核对点

### 1. 逐语句等价 [实测]

脚本 (置于 `%TEMP%\t11-verify`, 已删除): `equiv.mjs`, `deep.mjs`, `analyze.mjs`.

- 范围: 快照 `backup/rollback-T-20261216-11/public__index.html` 原 init 体 22207-22319 = 113 行; 新文件 `bootShared` 体 22211-22244 = 34 行, `bootSettings` 体 22247-22268 = 22 行, `bootHome` 体 22271-22327 = 57 行; 34+22+57 = 113.
- 逐行 trim 顺序比较: **0 差异 / 113 行**. 非空行 113 对 113, 空行 0 对 0.
- 缩进核对: 113 行中每一行新文本 === 原行前置 2 个空格; **不匹配 0 行**.
- trim 行多重集比较: **0 差异**.
- 去注释 token 序列 (复用 `tools/dev/parts.mjs` 的 `tokenize`, 剥掉 `//` 与 `/* */`): 原体 635 token, 新三体 635 token, **序列完全相同**.
- 注释序列: 原体 50 条, 新三体 50 条 (按空白归一), **序列完全相同**. 原 22241-22244 的 4 行 "独立设置页文档的 boot" 注释完整存在于新 22247-22250 (位于 `bootSettings` 开头). 新增仅有 3 行块注释 22207-22209.
- 行号映射: `bootShared` 体 = 原 22207-22240 平移 +4; `bootSettings` 体 = 原 22241-22262 平移 +6; `bootHome` 体 = 原 22263-22319 平移 +8.
- 块结构未跨函数切开: 三个函数体括号 (圆/花/方) 净计数均 0/0/0 且无负深度; init 区域 22206-22332 平衡. `try/catch` 成对留在一处: `bootShared` 22217/22237; `bootSettings` 22253/22259; `bootHome` 22273/22279, 22285/22304, 22322 (内联). 每个函数体末尾都是完整语句结尾.

### 2. 控制流等价 [实测 + 读码]

- 原体的 `await` 只在原 22214 (`state.cfg = await (await fetch('/api/config')).json();`), 现位于新 22218, 在 `bootShared` 内; `bootShared` 声明为 `async`. `bootSettings` / `bootHome` 亦为 `async`. 新文件全部 `await` 行: 22218 (body), 22329 / 22330 / 22331 (init 调度).
- `return` 分布: `bootShared` 0 处; `bootSettings` 1 处 = 22267, 位于 `if (SET_DOC) {` (22251) 块末, 对应原 22261; `bootHome` 1 处 = 22316 `if (wantSet) { location.replace('/settings'); return; }`, 对应原 22308; init 新增 1 处 = 22330.
- `SET_DOC = true`: 原顺序 = 公共段 22207-22240 -> 注释 22241-22244 -> `if (SET_DOC)` 块 22245-22262 -> `return` 结束 init. 现顺序 = `bootShared` 体 (22211-22244) -> init 22330 调 `await bootSettings()` (22247-22268 内含原 22241-22262) -> `bootSettings` 返回 -> init `return` 结束 init. 语义一致.
- `SET_DOC = false`: 原 = 公共段 -> 跳过 if -> 22263-22319. 现 = `bootShared` -> init 22330 条件为假不进 -> `await bootHome()` (22271-22327 内含原 22263-22319). 语义一致.
- `wantSet` 为真路径: 原 `location.replace('/settings'); return;` 结束 init; 现 return 结束 `bootHome`, init 在 `await bootHome()` 之后无语句自然结束. 等价.
- 末段无遗漏: 原 22315-22319 (`const wantSet` 之后 `if (wantSet)`, hash `~` 洗回, `const start = dirFromHash()`, `load(start, { fromHistory: true })`) 全部在新 22315-22327. `const wantSet` / `const start` 为原体仅有的两个顶层块内声明, 仅在其所在函数体内使用; `gotoSec` 也仍在 `bootSettings` 内. 原体 token 中 `this` / `arguments` / `new.target` / `super` / `yield` 均 0 次, 无闭包绑定差异.
- [推断] 原体在同一 continuation 内从公共段直接进入设置/主页段; 现经 `await bootShared()` 与 `await bootSettings()` / `await bootHome()` 多出 2-3 个微任务跳转. 期间无其他可插入的异步源, DOM 与同步调用顺序不变, 无可见行为差异. 该形态即设计文档批次 C 指定形态.

### 3. 顶层函数数不变 [实测]

- `analyze(new)` -> 711 顶层函数, counts `{home:74, set:352, both:285}`, 闭包 8 轮; 与 `analyze(快照)` 的名称序列逐项相同, `buildManifest` 结果与快照 manifest, 与磁盘 `public/parts.json` 均逐字节相同.
- `bootShared` / `bootSettings` / `bootHome` 不出现在顶层函数名表, 不出现在 `parts.json`; 主脚本 id token 各 2 次 (声明 + 调用). 顶层不出现 `init` (IIFE).
- `public/parts.json`: 19835 字节, SHA-256 `81A769FB1E6638D583C1DF2597D1BCECC0EDE14EE752295CC5499F4761B66AE2`, 与快照及 MANIFEST 一致; 不在 `git status` 修改列表. `tools/dev/parts.mjs`: 14225 字节, SHA-256 `2B021D01EB2081FD610C33CD88AD89D3978975FB9B1F0E36C2150EA4194011C9`, 未被改.
- `node test/partlint.mjs`: 规则 1 / 2 / 3 全部通过 (711 个顶层函数全部有合法标记, 无幽灵条目, counts 一致), exit 0.

### 4. 前后缀未动 [实测]

- 字节: 新 1351419 (原 1350647, +772); 按 `\n` 切分 22336 行 (原 22324, +12).
- 换行: 新 CRLF 22335, 裸 LF 0, 裸 CR 0; 原 CRLF 22323, 裸 LF 0, 裸 CR 0.
- BOM: 新首 3 字节非 EF BB BF, 原首 3 字节 `<!d`, 两者均无 BOM. `TextDecoder('utf-8',{fatal:true})` 解码两者成功, U+FFFD 0.
- 字符级: 公共前缀 981955 字符, 覆盖 1-22206 整行及新 22207 的行首 2 空格; 首个不同行是 22207; 公共后缀 40 字符 (`\r\n})();\r\n</script>\r\n</body>\r\n</html>\r\n`). 行级: 旧差异区 22207-22319 (113 行), 新差异区 22207-22331 (125 行), 行差 +12; 共同尾部 5 行 (新 22333-22336 对应旧 22321-22324 及末尾换行后的空串). 页面其余部分逐字节相同.

### 5. 语法 [实测]

- `new vm.Script(主脚本, {filename})` 新文件通过 (938960 字符, 无 SyntaxError); 原快照同法通过 (938314 字符).
- `tokenize` 主脚本: 新 137944 token, 原 137900 token, +44. `return` 1771 对 1770 (+1, init 新增), `await` 226 对 223 (+3, 三处新调用句), `if` 2713 对 2712 (+1, init 新 if), `try` 262/262, `catch` 289/289, `else` 282/282 均不增. 增量仅为调度壳与包裹, 正文零删改.
- init 区域括号净计数 0/0/0; 各函数体 0/0/0.

### 6. 测试复跑 [实测]

见下方测试复跑表. 另: `node test/setcheck.mjs` 未由本验收者复跑 (需 8799 临时服务并写浏览器断言, 任务说明可免); 报告中 652 通过 / 6 失败及快照对照结论为 `[文档]`, 未经本轮独立复现.

### 7. 隔离 [实测]

- 真实 `logs/` 5 文件测试前后长度与 mtime 相同: `admin-audit.log` 18212 / 2026-12-16 02:06:59 (SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`), `server.diag.log` 175266, `server.err.log` 0, `server.out.log` 110987, `tray.log` 131826.
- 真实 `config/` 8 文件测试前后长度与 mtime 相同 (2026-12-12 至 2026-12-15 区间): `admin-secret.key` 64, `admin.json` 1236, `covers.json` 34, `folders.json` 229, `search.json` 152, `theme.json` 23, `thumbs.json` 721, `users.json` 1269.
- 进程: 测试前后 node 仅 PID 10724 (真实服务, 8787 唯一监听者) 与 PID 16420 (客户端轮询程序); 无 chrome 残留; 8796/8799/9340/9341/8806 无监听.
- 仓库根无新增多余文件; 本次验收唯一写入文件是 `docs/work/T-20261216-11/verdict.md`.
- 本验收者的临时目录 `%TEMP%\t11-verify` (含 synclive 覆写后的 TEMP/LOCALAPPDATA 与 `ls-sync-*`) 与 runall 生成的 `%TEMP%\lanshelf-check\check-2026-12-16T00-27-13.log` 已删除; docacheck 自起临时目录已自清.

### 8. 报告与文档一致性 [实测]

- `report.md` 数字核对: 1351419 字节, 22336 行, SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`; `bootShared` 22210 / `bootSettings` 22246 / `bootHome` 22270 行起; 调度 22329-22331; init 开 22206 / 闭 22332; analyze 8 轮. 全部与当前文件一致.
- 快照 `MANIFEST.json` 5 条目逐项核对: 字节数与 SHA-256 均匹配 (注: MANIFEST.json 本体带 UTF-8 BOM, 读取需剥离; 不影响快照文件). 当前 `parts.json` / `CONFLICTS.md` / `test/runall.mjs` 与快照逐字节相同. 当前 `ARCHITECTURE.md` 与快照差异恰为插入第 89 行 1 行 (112 -> 113 行, 14388 -> 14837 字节, LF 换行, 删除第 89 行后与快照逐字节相同).
- `CONFLICTS.md` 未改 (22342 字节, SHA `8FC7DC8FD3D1D1F3748ACCC92B8EDC536D129B93BCFA955A9B59AF8D93733F9E`), 无新增 M 记录.
- `ARCHITECTURE.md:89` 新行内容与实现一致: `init()` 22206 行起; 三个嵌套具名 async 函数; 调度语句逐字一致; 顶层函数表 711 键不变; `parts.json` 未改; 行为等价 (token 级已证). 该节为当前契约文档.
- **阻断**: `ARCHITECTURE.md:90` (同节既有行) 原文 "`bootShared / bootHome / bootSettings` 三函数在文件中并不存在, 真实启动是 `init()` 内的三段职责". 改动后三个函数已作为嵌套具名函数存在于文件, 且启动确为 `init()` 调用它们; 该句现为假, 与紧邻新增行 89 自相矛盾. T-11 使该当前契约陈述失真而未同步, 属文档-源码冲突. 需改写为历史基线表述 (例如 "T-20261216-10 设计基线时三函数不存在; T-20261216-11 起为 `init()` 内三个嵌套具名函数").
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 中 22324 行, 主脚本止于 22320 行等旧数字属历史资料 (README 第 2 节列入历史类), 不要求同步; 仅提示.
- `PROJECT-MAP.md` 仍记 `public/index.html` 22324 行, 属生成索引且声明不作事实来源, 不要求同步.

### 9. 遗留 [实测]

- 新代码注释零违规: `commentlint` 总违规 5 处, 全部为既有项 (`public/index.html` 12374, 12913 的间隔号; `test/measure-q1.mjs` 2 处; `test/setcheck.mjs` 4361 的间隔号), 22206-22332 区域零违规, 扫描文件数仍 111 (只扫代码文件).
- 新增注释 (22207-22209) 无行号锚点, 无旧行号引用, 无全角标点; `fwlint` 对 `index.html` 零全角.
- `ARCHITECTURE.md:89` 使用 "22206 行起" 行号锚点; 按 AGENTS.md 长期引用宜用符号名 (非测试违规, 建议项).

## 自算 vs report 差异

| 项 | report | 本次自算 | 结果 |
| --- | --- | --- | --- |
| 文件字节 / 行数 / SHA-256 | 1351419 / 22336 / 4AB4DA75...52465F | 1351419 / 22336 / 4AB4DA75...52465F | 一致 |
| 三函数起始行 | 22210 / 22246 / 22270 | 22210 / 22246 / 22270 | 一致 |
| 逐行等价 | 113/113, 0 差异 | 113/113, 0 差异; 且均 +2 空格 | 一致 |
| 前缀/后缀 | prefix/suffix identical, changed 0 | prefix 981955 字符 (1-22206 整行), suffix 40 字符; 共同尾部 5 行 | 一致 |
| vm.Script 字符数 | 938960 | 938960 | 一致 |
| analyze | 711, 74/352/285, 8 轮 | 711, 74/352/285, 8 轮; manifest 与 parts.json 逐字节同 | 一致 |
| partlint | 3 项通过, 0 违规 | 3 项通过, 0 违规, exit 0 | 一致 |
| fwlint 文件数 | 369 文件 | 371 文件 (写 verdict 前), 零全角 | 计数差 (随落盘文档数递增, 见建议) |
| commentlint | 111 文件, 违规 5 | 111 文件, 违规 5 | 一致 |
| doc 分组 | 6/6, 4.2s | 6/6, 4.2s | 一致 |
| themelint / versionlint | 10 项 / 1.10.1 | 10 项 / 1.10.1 | 一致 |
| docacheck | 36/0 | 36/0, exit 0 | 一致 |
| synclive | 120/0 | 120/0, exit 0 | 一致 |
| setcheck | 652/6, 快照对照同样 6 失败 | 未复跑 | [文档], 未独立核实 |
| report 第 24 行区间 | bootShared 对应 "原 22207-22244" | 实际原 22207-22240 (22241-22244 注释在 bootSettings) | 报告笔误 (建议) |

## 新发现问题

### 阻断 (1 项)

1. **文档-源码冲突: `docs/current/ARCHITECTURE.md:90` 陈述失效**. 该行仍称 `bootShared / bootHome / bootSettings` 三函数在文件中不存在, 与本次改动后的实际代码及同文件第 89 行矛盾. [实测] 顶层符号表不含它们, 但它们是 `init()` 内三个嵌套具名函数 (22210 / 22246 / 22270), 且 init 通过 22329-22331 显式调用. 处置: 在 `ARCHITECTURE.md` 更新该句为当前事实或明确标注为 T-10 历史基线; 无需改代码与测试.

### 建议 (3 项, 非阻断)

1. `report.md:24` 括注 "原 22207-22244 行" 应为 "原 22207-22240 行"; 原 22241-22244 的 4 行注释在 `bootSettings` 内 (与 `report.md:38` 自身说明一致).
2. `report.md:48` 的 fwlint 文件数 369 为落盘当时的数量; 自算 371 (写 verdict 前). 属随时间增长的计数, 后续报告可改写为 "零全角, 文件数以当次输出为准".
3. `ARCHITECTURE.md:89` 采用 "(22206 行起)" 行号锚点; 按 AGENTS.md 长期引用优先符号名, 可改为 "`(async function init() {` IIFE" 等符号描述, 降低漂移.

## 测试复跑表

| 命令 | 结果 | 退出码 | 证据 |
| --- | --- | --- | --- |
| `node test/partlint.mjs` | 3 项通过, 0 违规; 711 函数, counts 74/352/285 | 0 | [实测] |
| `node test/fwlint.mjs` | 371 文件, 零全角 (写 verdict 前) | 0 | [实测] |
| `node test/commentlint.mjs` | 111 文件, 违规 5 处 (既有项), 新区域零违规 | 1 (既有语义) | [实测] |
| `node test/runall.mjs --only=doc` | SUMMARY 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint), 4.2s | 0 | [实测] |
| `node test/themelint.mjs` | 10 项一致 | 0 | [实测] |
| `node test/versionlint.mjs` | 1.10.1 两处定义一致 | 0 | [实测] |
| `node test/docacheck.mjs` | 通过 36 条, 失败 0 条 | 0 | [实测] |
| `node test/synclive.mjs` | 通过 120 / 失败 0, 11.9s; TEMP/LOCALAPPDATA 重定向到 %TEMP%\t11-verify, 端口 8796/9340/9341 | 0 | [实测] |
| `new vm.Script(主脚本)` | 编译通过, 938960 字符 | n/a | [实测] |
| `analyze(新文件)` vs 快照 | 711 函数, 名称序列一致, manifest 一致 | n/a | [实测] |
| `node test/setcheck.mjs` | 未复跑 | n/a | [文档] |

环境: node v26.15.0, Windows; Node 进程运行前后均只有 10724 与 16420.

## 未覆盖范围

- 未复跑 `setcheck` 及任何其它浏览器组 (`admui`, `sethash`, `setovroot`, `setwrite`, `e2e`, `p1check`, `mobilecheck` 等); 报告中的 setcheck 652/6 与快照对照结果仅作 [文档] 引用.
- 未对真实 8787 实例发起页面操作或登录验证; 仅用隔离临时环境运行 synclive 与 docacheck.
- 微任务跳转 (见核对点 2 [推断]) 的真实时序影响未在浏览器中做专项测量; 由 token 等价与 synclive 回归间接覆盖.
- 未复核其它任务的备份目录与历史文档内容, 只核对本任务快照与当前契约文档.

## 验收者声明

- 只读范围: 未修改 `public/index.html`, `public/parts.json`, `tools/dev/parts.mjs`, 任何测试, `server.js`, `src/`, 托盘文件, `docs/current/` 下文件; 唯一写入是 `docs/work/T-20261216-11/verdict.md`.
- 未执行任何 git 写操作 (无 add / commit / push / checkout / stash / restore); 验收前后 HEAD 均为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`.
- 未杀或重启 PID 10724 与 16420; 未触碰真实托盘; 未写真实 `config/` 与 `logs/`.
- 自起临时文件与临时目录 (含 synclive 隔离目录与 runall 临时日志) 已清理; 清理后真实 `logs/` 5 文件与 `config/` 8 文件仍与验收开始时长度和 mtime 相同, `public/index.html` SHA-256 仍 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`.
