# T-20261216-14 独立验收结论 (verdict)

任务编号: T-20261216-14
验收日期: 2026-12-16
验收者: verifier-20 (独立只读复核)
复核对象: 员工报告 docs/work/T-20261216-14/report.md, 当前工作区 public/index.html, 回滚快照 backup/rollback-T-20261216-14/

## 结论

**PASS** (有条件通过: 交付本身全部核对点通过; 另有 1 条非阻断建议, 1 条证据口径说明. 无阻断项.)

一句话: 改动是纯结构搬迁. SyncBus 与 SP.sync 是同一对象, 14 个子字段的名字, 键序, 默认值, 尾注释与原 SP.sync 逐项一致; SP 其余 token 与全文件其余 token 零变化; 语法/静态/文档/真浏览器回归全绿; 真实 logs/config/进程未受测试影响.

---

## 核对点 1: 行级 diff 与字段逐项比对

方法与来源: [实测] 自写 LCS 行级 diff (按 CRLF 切行), 对照当前 public/index.html 与快照 backup/rollback-T-20261216-14/public__index.html.

- 共同前缀 8786 行 (旧 1..8786 = 新 1..8786); 共同后缀 13481 行; 变化窗口旧 8787..8863 (77 行) -> 新 8787..8868 (82 行).
- 窗口内 LCS 长度 59; **minus = 18, plus = 23, ops = 41**. 与期望完全一致.
- minus (18):
  - 旧 8846-8847 两行注释 (`/* 统一数据-画面同步总线 (2026-11-19 统一架构)...` 与续行).
  - 旧 8848 `  sync: {`.
  - 旧 8849-8862 共 14 个子字段行.
  - 旧 8863 `  },`.
- plus (23):
  - 新 8787-8789 三行 T-14 新注释.
  - 新 8790-8791 两行原注释随迁 (文字保留, 尾部追加 "(名字仍冻结, 位置从 SP 字面量挪到本对象)").
  - 新 8792 `const SyncBus = {`.
  - 新 8793-8806 共 14 个子字段行 (缩进由 4 空格变 2 空格).
  - 新 8807 `};`.
  - 新 8808 空行.
  - 新 8868 `  sync: SyncBus,`.
- 窗口内 59 行相等行 = 旧 8787..8845 -> 新 8809..8867 (SP 的其余字段, 除 sync 值外) 逐行原样, 只是因 +22 行整体下移 (旧 8787 -> 新 8809, 旧 8846 -> 新 8868); 旧 8864 `};` 起及其后属于共同后缀, 逐字节相同.
- 字节级复核: 首个不同字节 offset 544312; 公共前缀字节 = 544312; 公共后缀字节 = 801748; 旧变化区 5922 字节, 新变化区 6373 字节, 差 +451 字节 = 文件尺寸差 (1352433 - 1351982 = 451). 公共后缀覆盖从 `const SP = {` 到文件末尾 (变化区内含整个 SP 头部), 说明 SP 及其后全部字节除 `sync` 值外逐一相同.

字段逐项 (新 8793-8806 vs 旧 8849-8862; 仅缩进 2 空格 vs 4 空格):

| 序 | 子字段 | 新行 | 旧行 | 默认值 | 行尾注释与原一致 |
| --- | --- | --- | --- | --- | --- |
| 1 | specs | 8793 | 8849 | {} | 是 (`// key -> spec 注册表`) |
| 2 | gen | 8794 | 8850 | 0 | 是 (`// 全局作废号, 切分区(无参 leave)/关页(stop) +1`) |
| 3 | timer | 8795 | 8851 | 0 | 是 (`// 唯一心跳句柄 (幂等单实例, 每文档一份)`) |
| 4 | tickMs | 8796 | 8852 | 250 | 是 (`// 心跳周期`) |
| 5 | dedup | 8797 | 8853 | {} | 是 (`// 本轮请求级去重缓存 (URL -> Promise), tick 入口替换引用`) |
| 6 | testFreeze | 8798 | 8854 | false | 是 (`// 测试冻结: true 时 run 入口早退, 供注入式断言隔离总线`) |
| 7 | conn | 8799 | 8855 | null | 是 (`// SSE AbortController, 文档级单连接`) |
| 8 | connState | 8800 | 8856 | 'closed' | 是 (`// connecting / open / closed / auth / shutdown, 只供测试读取, 不进 sig`) |
| 9 | stopped | 8801 | 8857 | false | 是 (`// 2026-12-15: 收到服务端关闭帧 {reason:'shutdown'} 后置真, 不再重连 (刷新页面才清)`) |
| 10 | connSeq | 8802 | 8858 | 0 | 是 (`// 连接代次, 断连与重连都 +1, 旧响应回来直接作废`) |
| 11 | retryMs | 8803 | 8859 | 1000 | 是 (`// 重连退避当前值, 成功收到事件后回到 1000`) |
| 12 | retryTimer | 8804 | 8860 | 0 | 是 (`// 重连定时器, 由 spSyncDisconnect 统一清掉`) |
| 13 | renderQ | 8805 | 8861 | {} | 是 (`// 分区级 render 合并 (16 轮 R6): sec -> {timer, seq, held}`) |
| 14 | dirtyAt | 8806 | 8862 | {} | 是 (`// dirty 节点首打标时间 (30s 超时兜底)`) |

- 名字, 顺序, 默认值, 注释四者逐项一致; 无漏抄, 无错抄, 无多抄. **无阻断.**

## 核对点 2: 文件形态

[实测] Node 读字节与正则统计:

- 字节数 1352433 (旧 1351982, +451). 吻合.
- SHA-256 01C65FEF6B60436E66F09E70D311DFDC2224DEBE65C0C13B9C1A3351CF37B9BA. 吻合.
- 无 BOM (首三字节 3c 21 64 = `<!d`); UTF-8 往返无损; 末尾为 CRLF.
- `\n` 计数 22348 (旧 22343, +5); `text.split('\n').length` = 22349 (旧 22344). 吻合.
- **LF-only = 0** (前面没有 \r 的 \n 为 0).
- CRLF = 22348; 另有 **14 个孤立 CR (实际是 CR CR LF, 即 `\r\r\n`)** 在 8793-8806 这 14 行行尾, 旧文件孤立 CR 为 0.
  - 证据: 8793 行尾十六进制 `...e8a1a80d0d0a`, 其后 `202067656e` = `  gen`; 8794-8806 同理; 8791, 8792, 8807, 8808, 8868 行尾均为单个 `0d0a`.
  - 结论: 14 个子字段行是 `\r\r\n`, 不是干净的 CRLF. 这不影响 JS 语法 (空白) 与 HTML 解析 (实测 vm.Script 与 synclive 120/0 均通过), 也不改变报告声明的 `split('\n') = 22349`, `LF-only = 0`, `CRLF = 22348`; 但 "全 CRLF 无裸 LF" 的报告措辞没有提到 14 处 `\r\r\n`. 列为**建议 S-1** (非阻断, 见下), 不改变 PASS 结论.
- 关键行 (以 CRLF 切行, 从 1 起): **8792 = `const SyncBus = {`**, **8868 = `  sync: SyncBus,`**. 吻合, 以文件为准.
- 新 8787-8808 注释与 SyncBus 块, 新 8809 `const SP = {`, 新 8866-8868 为 SP 的 `adm/sess/sync` 三行且 8868 后紧接 8869 `};`. 吻合.

## 核对点 3: 语义与零改动范围

[实测] vm 求值与 tokens 比对 (Node v26.15.0, 独立临时脚本; 不改仓库):

- 主脚本定位: 最后一个 `<script>` 块, 新长 939612, 旧长 939379. 两个文件的 script 块均为 2 个: 首屏内联 1689 字符逐字节相同; 主脚本变化. 主脚本 `new vm.Script(...)` 通过 (旧也通过).
- 从主脚本原文按花括号配对抽取 `const SyncBus = { ... };` 的初值文本 (814 字符), 单独在全新空上下文 `vm.runInNewContext('(' + 文本 + ')')` 求值成功; 同期从快照抽取旧 `sync: { ... }` 初值文本 (830 字符) 在空上下文求值成功.
- 新 SyncBus 求值结果 (键序): specs {}, gen 0, timer 0, tickMs 250, dedup {}, testFreeze false, conn null, connState 'closed', stopped false, connSeq 0, retryMs 1000, retryTimer 0, renderQ {}, dirtyAt {}. 旧 SP.sync 结果逐字段相同; 键序数组完全相同; JSON.stringify 结果字符串相等; 各字段 Object.is 严格相等 (对象字段为各自新建的空对象, 类型和空内容相同; 这不是差异, 见下).
- 联合求值 (新): `(function(){ <新 SyncBus 字面量>; const SP = <新 SP 字面量>; return {SyncBus, SP}; })()` -> typeof SyncBus = 'object', typeof SP = 'object', **SP.sync === SyncBus 为 true**. 旧: SP 可求值, SP.sync 键数 14.
- 双向写入可见: 经 `SP.sync.gen = 7` 后 `SyncBus.gen === 7`; 经 `SyncBus.specs.jobs = {active:true}` 后 `SP.sync.specs.jobs.active === true`; 经 `SP.sync.connState = 'open'` 后 `SyncBus.connState === 'open'`; 经 `SyncBus.connSeq = 5` 后 `SP.sync.connSeq === 5`. 同一对象, 非副本.
- SP 自身属性: 新旧 Object.keys 均 23 个, 顺序与名字完全相同, `sync` 在下标 22 (末位); JSON 规范化后新旧 SP 深度相等; 旧/新 SP.sync 深度相等; `SP.sync` 属性描述 old/new 均为 writable/enumerable/configurable = true/true/true.
- SyncBus 描述符: 14 个自有属性 writable/enumerable/configurable 均为 true; 对象 extensible, 未 freeze/seal; 4 个空对象字段 specs/dedup/renderQ/dirtyAt 互不为同一引用 (与原嵌套写法一致).
- SyncBus 定义位置: 主脚本文本偏移 350136, `const SP =` 偏移 350971, 定义在前; token 序列中 `const SyncBus` 下标 51669, 新 `const SP` 下标 51735 (旧 `const SP` 下标 51669), 在两声明之间只有 SyncBus 声明和空行 (`};\r\n\r\nconst SP`).
- SyncBus 字面量只含字面量: 声明共 66 个 token = `const` `SyncBus` `=` `{` + 14 组 `key : value ,` + `}` `;`; token 类型只有 id/punct/num/str; 值全集 = `{}` (4 次), `0` (3 次), `250`, `1000`, `false` (2 次), `null`, `'closed'`; 没有任何非字面量标识符值 (false/null 为关键字), 没有 `SP` 标识符, 没有函数调用/运算/属性访问. 空上下文可求值本身也证明不依赖 SP 或运行时变量.
- token 级 "其余零变化" 证明:
  - 新 token 总数 137994, 旧 137989, 差 +5 (即 SyncBus 声明尾部 5 个净增 token; 旧 `sync: { ... }` 62 token -> 新 `sync: SyncBus` 3 token, 原 SP 297 token -> 236 token).
  - 新 `const SyncBus` 之前共 51669 个 token 与旧 `const SP` 之前 51669 个 token 序列完全相同 -> 声明之前的内容零变化.
  - 新 SP 的 token 序列与 "旧 SP 把 `sync : { ... }` 换成 `SyncBus`" 的期望序列完全相同 (236 = 236).
  - 新 SP 结束之后 86020 个 token 与旧 SP 结束之后 86020 个 token 序列完全相同 -> SP 之后内容零变化.
  - 用 `tools/dev/parts.mjs` 的 `analyze()` 对比旧/新: 顶层函数均 711, 名字序列相同, 每函数静态引用集合逐函数相同 (0 个变化), 每个顶层函数的 token 切片逐函数相同 (0 个函数体变化), `buildManifest` 结果深度相等 (counts 74/352/285). `SP.sync.*` 与全部函数体零改.
- `SP.sync` 计数 (token 口径, `tools/dev/parts.mjs tokenize`): 旧 93, 新 93; 其中 `SP.sync.<member>` 92 次, 裸 `SP.sync` 1 次 (旧同). 分成员: specs 25, gen 10, connSeq 8, retryTimer 8, renderQ 7, dedup 7, retryMs 6, timer 5, conn 4, connState 4, dirtyAt 3, stopped 3, testFreeze 1, tickMs 1 (合计 92; 另 1 裸读 = 93). 与 D-03 第 2 节 93 次一致.
- 注释里新增的 "SP.sync" 文字: 主脚本原文 `SP.sync` 字样旧 96, 新 98 (+2). 去掉注释后旧/新均 93; 原文与代码的差旧 3 处 (原有注释), 新 5 处 = 原有 3 + T-14 新注释第 1 行 1 处 + 第 2 行 1 处. 因 `tokenize()` 丢弃注释, token 口径仍为 93; 新注释文字不计入. [实测]
- 其它文件/函数: 见核对点 7 的文档 diff 与核对点 6 的隔离快照; 产品侧只有 public/index.html 一个文件变化.

## 核对点 4: 语法与函数统计

[实测]:

- `new vm.Script(新主脚本)` 通过; 旧主脚本也通过 (对照). 注: 直接对整个 HTML 字符串 `new vm.Script(html)` 必然报 `Unexpected token '<'`, 报告与 D-03 均指主脚本, 口径正确.
- `analyze(新 HTML)` -> 711 个顶层函数, 8 轮闭包, counts `{home: 74, set: 352, both: 285}`; `names.has('SyncBus') = false`, `part.has('SyncBus') = false` (const 不是 function, 未被误计为 712). 旧 HTML 同值.
- `node test/partlint.mjs` -> 3 项通过, 0 处违规; 规则 1 "全部 711 个顶层函数都有标记", 规则 2 "711 个条目在 index.html 主脚本里都有顶层函数", counts 一致 74/352/285; INFO 顶层 let 122. 退出码 0.

## 核对点 5: 测试复跑

[实测] 全部在本次验收中由验收者本人重新执行 (退出码取自进程). 日志原文在 %TEMP%, 已清理.

| 套件 | 命令 | 结果 | 退出码 | 备注 |
| --- | --- | --- | --- | --- |
| partlint | node test/partlint.mjs | 3 项通过, 0 违规; 711 函数; 74/352/285 | 0 | 与报告一致 |
| fwlint | node test/fwlint.mjs | 388 文件, 零全角 | 0 | 报告 385 为较早时点; 文件数随文档落盘递增 |
| commentlint | node test/commentlint.mjs | 违规 5 处 (基线 32), 扫描 111 文件 | 1 | 5 处均为既有 (public/index.html:12387, 12926; test/measure-q1.mjs:1 x2; test/setcheck.mjs:4361), 无一处来自 T-14 改动行 |
| runall --only=doc | node test/runall.mjs --only=doc | 6/6 通过 (4.2s) | 0 | commentlint 记 [ok] 5 处 (基线), fwlint 388 零全角, versionlint 1.10.1, themelint 10 项, partlint 0, changeloglint 4 项 0 |
| themelint | node test/themelint.mjs | 10 项一致 (对拍 16 组) | 0 | 与报告一致 |
| versionlint | node test/versionlint.mjs | 1.10.1 两处定义一致 | 0 | 与报告一致 |
| docacheck | node test/docacheck.mjs | 通过 36 条, 失败 0 条 | 0 | 与报告一致 |
| synclive | node test/synclive.mjs (默认端口 8796/9340/9341 自起; 临时数据目录) | 通过 120 / 失败 0, 约 12s | 0 | 真浏览器 Chrome headless; 端口在跑前均空闲, 跑后均释放 |

- [文档/对照] 报告写 fwlint 385 文件, 本次复跑时为 388 (verdict.md 落盘后为 389): 差额来自报告时点之后 docs/work/T-20261216-14/ 下 brief/report/status/verdict 及同期其他文档落盘使扫描文件数增加, 本次未改任何产品/测试文件 (见核对点 6 哈希快照); fwlint 零全角结论不变.
- [读码] docacheck 输出 "命中 gzip 后 1352462 字节": 这是本地服务器注入主题属性/服务端改写后的响应长度, 不是源文件长度, 不构成与 1352433 的矛盾.

## 核对点 6: 隔离 (真实 logs/config/进程/工作区)

[实测] 跑测试前对 logs, config, public, docs/current, docs/decisions, docs/work/T-20261216-14, test, src, tools 共 326 个文件记录 大小|mtime|SHA-256, 测试后复算.

- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` (报告缩写 C6E29767...A41C). 验收前/静态套件后/synclive 后/结束均相同. 未变.
- `logs/server.diag.log` (175266), `server.err.log` (0), `tray.log` (131826) 大小与 mtime 验收前后不变 (快照比对仅 1 个文件变化, 见下).
- `logs/server.out.log`: 仅此文件在验收期间变化, 由真实 PID 10724 的 `/api/stats` 约每 30 秒的既有轮询增长: 验收开始 131273 -> 134723 -> synclive 后 134769 -> 结束 134907 字节, 收尾检查时仍在续增 (134999), 末尾行为均为 `GET 200 /api/stats`. 非测试写入. [读码] synclive.mjs 自起服务使用 mkdtemp 临时 dataDir/cacheDir 并设 `LANSHELF_DATA`/`LANSHELF_CACHE`/`LANSHELF_LOG_DIR` 指向该临时目录 (第 71-73, 330-331 行); runall --only=doc 的 6 个套件不含自起实例/浏览器/写产品文件.
- `config/` 全部 8 个文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 大小, mtime, SHA-256 验收前后完全不变.
- 进程: 验收前 PID 10724 (`"E:\LanShelf\server.js"`, StartTime 2026/12/15 10:08:33) 与 PID 16420 (另一 node 进程, StartTime 2026/12/15 2:07:06) 存活; 验收后同一 PID/启动时间/命令行, Responding 均为 True; `Get-CimInstance Win32_Process` 中 node/chrome/msedge 始终只有这两个 node, 无任何 chrome/msedge 残留; 8787 仍监听且 OwningProcess = 10724; 8796/9340/9341 跑后不再监听.
- 根目录: 验收前后目录项集合均为 .git, backup, config, docs, logs, public, src, test, test-manual, tools, .gitignore, AGENTS.md, CHANGELOG.md, package.json, PROJECT-MAP.md, README.md, server.js, tray-supervisor.ps1, tray.ps1, 启动托盘.vbs. 无新增根文件.
- product/test 目录哈希: 基线 326 个文件中变化仅 logs/server.out.log; 复核结束时整目录仅新增 docs/work/T-20261216-14/verdict.md 一个文件 (验收者本人写入); public/parts.json SHA-256 81A769FB1E6638D583C1DF2597D1BCECC0EDE14EE752295CC5499F4761B66AE2 验收前后不变; public/index.html mtime 2026/12/16 9:33:56 未再变化; test/ 无新写入.
- git: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76` (31a868ac), 验收前后相同; `git status --porcelain` 验收前后均为 130 行且逐行相同; public/index.html 处于既有未提交修改中 (该文件在 HEAD 之上已有多个历史任务的未提交改动, 非本任务提交); 验收者未执行任何 git 写操作.
- 验收者副作用: 只写了 %TEMP%\t14verify\ 下临时脚本/哈希/日志; synclive 自起的临时目录 `%TEMP%\ls-sync-x5dB6Y` 已整目录删除 (仅本次新建的那一个). `%TEMP%\lanshelf-check\check-2026-12-16T01-37-40.log` 是 runall 日志, 保留 (在 %TEMP%). 先前已存在的 `ls-sync-*` 旧目录与 `%TEMP%\lanshelf-check` 旧日志未触碰 (非本次产生).

## 核对点 7: 文档与报告口径

[实测] `git diff --no-index` 当前 vs 快照逐行:

- `docs/current/ARCHITECTURE.md`: 15873 -> 16232 字节, 仅 +1 行, 位于第 89 行 (原第 88 行后): "- 同步总线容器独立 (T-20261216-14, 方案 A): `SP` 字面量前新增 `const SyncBus` (14 子字段, 名字与默认值同原 `SP.sync`), `SP` 字面量内 `sync: { ... }` 换成 `sync: SyncBus` (同一对象引用, `SP.sync === SyncBus`); 93 处 `SP.sync.*` 访问与测试零改, 行为不变; 后续按函数分批替换为 `SyncBus.` 属方案 B." 内容与实现一致; LF 行尾, 无 BOM.
  - 旁注: 第 90 行 (T-13 条目, 快照里已有) 仍写 "未实施, 未改产品代码", 这是 T-13 评估时点的历史陈述, 现在与新第 89 行并存略有时间差; 不是本任务新增内容, 也不影响第 89 行的当前说明. 不阻断, 可后续措辞 (非必需).
- `docs/decisions/D-20261216-03-sync-bus-extraction.md`: 9634 -> 9884 字节, +2 行 (第 11 行实施记录 + 空行), 原第 1 节起各节未改. 实施记录写 "const SyncBus 位于 8792 行起, SP 内 sync: SyncBus 在 8868 行; SP.sync === SyncBus 经 vm 求值确认; synclive 120/0; 第 5 节第 5 条 sync: SyncBus 出现 1 次已满足" -- 行号, 求值结论, synclive 结果均与实测一致; `sync: SyncBus` 字面文本主脚本出现 1 次 (raw 与 token 均 1), `SyncBus` 标识符 token 2 次 (声明 + SP 内引用).
- D-03 第 5 节第 2 条给的注释模板是 2 行, 实现用了 5 行 (原两行注释随迁 + 3 行新注释); 第 4 条要求原注释跟着搬并注明名字/位置, 已满足. 属允许的措辞细化, 不是偏差.
- `report.md`:
  - "在 const SP 之前 (新 8787-8808 行) 插入注释 + const SyncBus": 实测 8787-8791 注释, 8792-8807 SyncBus 块, 8808 空行, 范围吻合.
  - "8868 行 sync: SyncBus,": 实测吻合.
  - 1352433 字节 / 22349 split / 22348 CRLF / LF-only 0 / SHA-256 / 无 BOM: 全部实测吻合.
  - "全 CRLF 无裸 LF": 裸 LF 为 0 属实, 但未提及 14 处 `\r\r\n` (见 S-1); 其列出的数字本身全部正确.
  - "SP.sync === SyncBus 为 true; 14 键默认值 {...} 与原 SP.sync 一致": 实测吻合.
  - "analyze() 708? -> 711": 带问号的草稿痕迹, 最终数字 711 正确; 原基线应为 711 (未单独验证 "708?", 属报告笔误遗留, 非事实错误).
  - "partlint 3 项 0 违规 (711 键 74/352/285)", "commentlint 违规 5 处 (基线 32)", "runall --only=doc 6/6", "themelint 10", "versionlint 1.10.1", "docacheck 36/0", "synclive 120/0": 全部复跑吻合.
  - "fwlint 385 文件": 本次 388; 属时点数变化, 见核对点 5.
  - "LCS 行级 diff 41 ops: 18 minus ... + 23 plus ...": 自算完全一致.
  - "首版误把替换行写成 LF (LF-only at 8868), 已修回 CRLF; 修后 CRLF 22348 / LF-only 0": 只能确认最终态 LF-only 0 与 8868 行尾为 CRLF; 首版历史不可复验 [文档]. 当前态的 `\r\r\n` 见 S-1, 报告未声称每行都是单 CRLF 之外的形态 -- 其 "CRLF 22348" 的计数把 `\r\r\n` 里的 `\r\n` 也计入后为 22348, 与实际字节吻合.
  - "真实 logs 未变 (admin-audit.log 18212, SHA C6E29767...; server.out.log 由真实 PID 16420 轮询增长到 131273)": admin-audit 实测吻合; server.out.log 131273 是报告时点值, 本次验收开始时即为 131273, 之后增长到 134907 归因于 PID 10724 的 /api/stats 轮询 (进程归属见核对点 6; 报告写 16420 轮询, 而实际监听 8787 的是 10724 -- PID 归属属报告措辞小误, 不影响 "真实日志未受测试影响" 结论).
  - "PID 10724/16420 存活; 无额外进程; HEAD 31a868ac; 未 commit": 实测吻合.
- `status.md`: 状态 review, 交付描述与实测一致 (其中 fwlint 385 为时点数); "未解决事项: 独立验收未进行" -- 随本 verdict 落盘而更新为已完成 (验收者只写 verdict.md, 不改 status.md, 由 lead 维护).

## 自算 vs report 差异汇总

| 项 | report | 验收自算 | 差异性质 |
| --- | --- | --- | --- |
| 字节数 | 1352433 | 1352433 | 无 |
| SHA-256 | 01C65FEF...7B9BA | 01C65FEF6B60436E66F09E70D311DFDC2224DEBE65C0C13B9C1A3351CF37B9BA | 无 |
| \n 计数 / split 长度 | 22348 / 22349 | 22348 / 22349 | 无 |
| CRLF / LF-only | 22348 / 0 | 22348 / 0 (另有 14 处 CR CR LF) | 数字无差异; 未披露 `\r\r\n` (S-1) |
| 关键行 | 8792 / 8868 | 8792 / 8868 | 无 (早期 8853/8861 已被报告修正) |
| LCS | 18 minus / 23 plus / 41 | 18 / 23 / 41 | 无 |
| SP.sync token 数 | 93 (未改) | 93 (旧 93, 新 93; 原文另 +2 在注释) | 无 |
| SP.sync === SyncBus | true | true | 无 |
| 顶层函数 / 轮数 / counts | 711 / 8 / 74/352/285 | 711 / 8 / 74/352/285 | 无 |
| fwlint | 385 文件 | 388 文件 | 时点数 (文档落盘增加), 零全角不变 |
| commentlint | 5 处 (基线 32) | 5 处 (基线 32), 111 文件 | 无实质差异 |
| doc group | 6/6 | 6/6 | 无 |
| docacheck | 36/0 | 36/0 | 无 |
| synclive | 120/0 | 120/0 | 无 |
| 报告笔误 | "708?"; server.out.log 轮询 PID 写 16420 | analyze 新旧均 711; 8787 监听 PID 为 10724 | 文字瑕疵, 不影响结论 |

## 新发现

### 阻断 (blocker)

无.

### 建议 (非阻断, 不要求本任务返工)

- **S-1 (低, 字节洁净度)**: `public/index.html` 新 8793-8806 共 14 个子字段行行尾是 `\r\r\n` (一个额外 CR), 全文件 14 处孤立 CR. 成因是移动行时旧 CRLF 的 `\r` 与新增换行 `\r\n` 叠加. 属 JavaScript/HTML 空白, 解析与运行行为无影响 (vm.Script 通过, synclive 120/0, 本次复核未发现由此产生的任何行为差异); 但使 "全 CRLF" 措辞不够精确, 且未来若用严格行尾工具可能被报. 建议后续批次顺手把 14 处 `\r\r\n` 规范为 `\r\n` (会改变文件 SHA-256 为新的规范值, 需重算并更新相关记录); 是否处理由维护者定. 本验收不因它退回.
- **S-2 (提示, 文档)**: `ARCHITECTURE.md` 第 90 行 T-13 旧条目仍写 "未实施, 未改产品代码", 与第 89 行新条目的时间差可读作冲突; 属既往条目, 可择机加 "(T-14 已实施)" 或保持作历史. 非本任务新增, 不阻断.
- **S-3 (提示, 报告整洁度)**: `report.md` 第 18 行 "708? -> 711" 的草稿疑点与第 25 行轮询 PID 归属 (16420 vs 实际 10724) 建议在结案归档时校正; 不影响事实结论.

## 未覆盖范围

- 未跑除 synclive 外的浏览器/界面组 (setcheck, mobmenu, ui 等) 与默认全量 `check`; 按任务边界, 本次是结构搬迁核对 + 任务包指定的检查命令, synclive 为可选建议项已跑.
- 未跑 gracetailcheck 及其它非指定套件; 未对真实 8787 实例做功能操作 (只读观测其日志增长与端口归属).
- 未验证 `\r\r\n` 在非 V8/HTML 解析器或非 Node 工具下的行为 (推断为普通空白; 实测覆盖了 vm.Script 与 Chrome 的 synclive).
- 未验证 "首版 LF-only at 8868" 的历史状态 (不可复验, 仅确认最终态).
- 未验证注释模板由 D-03 的 2 行改为 5 行是否经批准 (仅核对内容满足 D-03 第 5 节第 4 条要求).
- "行为零变化" 的验证边界: 已由 token 级全等 (SP 外全部 token, SP 内除 sync 值的全部 token, 全部 711 个函数体 token 与静态引用集合) + vm 同对象/默认值 + synclive 120/0 支撑; 未做更大范围运行时回归 (如长时间 SSE 会话, 其它页面组).
- 未核验 `backup/rollback-T-20261216-14/MANIFEST.json` 的 BOM (该文件带 UTF-8 BOM, 首字节 EF BB BF; 验收者只读, 未改; 快照三文件的大小与 SHA-256 均与 MANIFEST 记录吻合; MANIFEST 本身不在 fwlint 扫描范围 backup/ 内).

## 验收者声明

- 本次验收只读仓库产品/测试/文档/真实 config 与 logs; 仓库内唯一写入的文件是 `E:\LanShelf\docs\work\T-20261216-14\verdict.md` (本文件). 未改任何产品, 测试, 文档, 快照, config, logs.
- 未执行 git add/commit/push 或任何 git 写操作, 未还原他人未提交改动.
- 未杀, 重启或向 PID 10724/16420 发送任何信号; 验收期间真实 `server.out.log` 的增长来自其既有轮询; 测试自起的临时服务与 Chrome 进程在 synclive 退出后均已结束.
- 临时脚本/中间数据均在 `%TEMP%\t14verify\`, 结束时清理; 自起的 `%TEMP%\ls-sync-x5dB6Y` 已删除; `%TEMP%\lanshelf-check\check-2026-12-16T01-37-40.log` 为 runall 规则日志, 位于 %TEMP%, 保留.
- 本文件全文 ASCII 标点; 证据标签按 AGENTS.md: [实测] 本人执行, [读码] 读当前源码, [推断] 未验证推导, [文档] 转述.
- 结论: PASS (0 阻断; 1 条低优先建议 S-1 与 2 条提示 S-2/S-3).
