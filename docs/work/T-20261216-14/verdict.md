# T-20261216-14 独立验收结论 (verdict, 第二轮只读复查)

任务编号: T-20261216-14
验收日期: 2026-12-16
验收者: verifier-21 (独立只读复查)
复查对象: lead 对 verifier-20 建议 S-1 的修复 (public/index.html 第 8793-8806 行行尾 `\r\r\n` -> `\r\n`) 及其是否引入回归.
对照: 回滚快照 backup/rollback-T-20261216-14/public__index.html (改前 T-14 第一轮提交前基线), 以及第一轮验收记录 verdict-r1-pass.md 所载第一轮修后状态.
工具: Node v26.15.0 (Buffer 逐字节统计), tools/dev/parts.mjs 的 tokenize/analyze/buildManifest, Chrome headless (经 test/synclive.mjs).

## 结论

**PASS** (修复正确, 未发现回归. 阻断 0 条; 建议 3 条, 均为文档口径/整洁度, 不阻断. 第一轮建议 S-1 已关闭.)

一句话: 当前 public/index.html 与第一轮修后状态的差异恰好是 R1 所指 14 个多余 CR 字节的删除 (1352433 -> 1352419, 差 -14), 复原第一轮缓冲区得到的 SHA-256 与 R1 记录完全相同; 全文件 22348 个行终止符均为 `\r` `\n` 两字节, 无任何多余 CR/LF, 无 BOM; token 级与 analyze 级证明除这 14 个 CR 外无任何字节/语义/结构变化; 静态套件, 文档组, 可选 docacheck 与真浏览器 synclive 全部复跑通过; 真实 logs/config/进程未受测试影响.

---

## 核对点 1: 行尾 (Node 读 Buffer 逐字节统计)

[实测] 自写脚本用 fs.readFileSync 读入原始 Buffer, 不经过 Get-Content, 逐字节扫描 `\r`/`\n`, 并同时按 `\n` 切行回看每行行尾 CR 个数.

### 1.1 当前文件

| 项 | 自算值 | 期望 | 结论 |
| --- | --- | --- | --- |
| CR 字节总数 | 22348 | 22348 | [OK] |
| LF 字节总数 | 22348 | 22348 | [OK] |
| CRLF 对数 (`\r` 后紧跟 `\n`) | 22348 | 22348 | [OK] |
| 裸 LF (前一字节非 `\r`) | 0 | 0 | [OK] |
| 孤立 CR (后一字节非 `\n`) | 0 | 0 | [OK] |
| `\r\r` 连续对 | 0 | 0 | [OK] |
| BOM | 无 (首三字节 `3c 21 64`, 即 `<!d`) | 无 | [OK] |
| UTF-8 往返无损 | true | - | [OK] |
| 文件末尾 2 字节 | `0d 0a` | - | [OK] |

- CR 总数 = LF 总数 = CRLF 对数 = 22348, 数学上即: 每个 LF 前都恰有一个 CR, 每个 CR 后都紧跟 LF. 因此全文件不存在第三种换行形态, 也不存在 `\r\r\n` 或 `\r\r` 的残留.
- 按 `\n` 切分: 22349 段; 按 `\r\n` 切分: 22349 段 (最后一段为空串, 因文件以 CRLF 结尾), 即 22348 个逻辑行, 每行行终止符均为单 CRLF.
- 按行回看每行末尾 CR 个数: 22348 行全部为 crTrail=1; 行内容中残留 `\r` 的行 0 个; 含裸 LF 的段 0 个; 无 U+2028/U+2029.
- 对照快照 (改前基线): 1351982 字节, SHA-256 7B438A76AC3219780370A4486F8A9A3B85DED289F651658EC8CBC6A7E7880DBE, LF 22343 / CR 22343 / CRLF 22343, 无 BOM. 与 MANIFEST.json 与任务说明一致.

### 1.2 SyncBus 14 个子字段行的行尾字节

[实测] 逐行取原始 Buffer 的末尾十六进制 (行尾 3 字节为内容末字节 + `0d 0a`) 及下一行起始字节:

| 行号 | 子字段 | 行尾 3 字节 hex | 行尾形态 | 下一行起始 hex |
| --- | --- | --- | --- | --- |
| 8792 | `const SyncBus = {` 声明行 | `7b 0d 0a` | 单 CRLF | `20 20 73 70 65` (`  spe`) |
| 8793 | specs | `a8 0d 0a` | 单 CRLF | `20 20 67 65 6e` (`  gen`) |
| 8794 | gen | `31 0d 0a` | 单 CRLF | `20 20 74 69 6d` (`  tim`) |
| 8795 | timer | `29 0d 0a` | 单 CRLF | `20 20 74 69 63` (`  tic`) |
| 8796 | tickMs | `9f 0d 0a` | 单 CRLF | `20 20 64 65 64` (`  ded`) |
| 8797 | dedup | `80 0d 0a` | 单 CRLF | `20 20 74 65 73` (`  tes`) |
| 8798 | testFreeze | `bf 0d 0a` | 单 CRLF | `20 20 63 6f 6e` (`  con`) |
| 8799 | conn | `a5 0d 0a` | 单 CRLF | `20 20 63 6f 6e` (`  con`) |
| 8800 | connState | `67 0d 0a` | 单 CRLF | `20 20 73 74 6f` (`  sto`) |
| 8801 | stopped | `29 0d 0a` | 单 CRLF | `20 20 63 6f 6e` (`  con`) |
| 8802 | connSeq | `9f 0d 0a` | 单 CRLF | `20 20 72 65 74` (`  ret`) |
| 8803 | retryMs | `30 0d 0a` | 单 CRLF | `20 20 72 65 74` (`  ret`) |
| 8804 | retryTimer | `89 0d 0a` | 单 CRLF | `20 20 72 65 6e` (`  ren`) |
| 8805 | renderQ | `7d 0d 0a` | 单 CRLF | `20 20 64 69 72` (`  dir`) |
| 8806 | dirtyAt | `29 0d 0a` | 单 CRLF | `7d 3b 0d 0a 0d` (`};\r\n\r`) |
| 8807 | `};` | `3b 0d 0a` | 单 CRLF | `0d 0a 63 6f 6e` (空行后 `const`) |
| 8808 | 空行 | `0d 0a` | 单 CRLF | `63 6f 6e 73 74` (`const`) |

- 14 个字段行行尾全部是单 CRLF (每行 crTrail=1), 相邻行之间不存在任何额外字节; 8787-8791 注释行, 8807, 8808, 8868 也均为单 CRLF.
- **建议 S-1 关闭**: 第一轮指出的 14 处 `\r\r\n` 已全部消除, 全文件孤立 CR 为 0.

## 核对点 2: 文件形态与关键行

[实测]:

| 项 | 自算值 | 期望 | 结论 |
| --- | --- | --- | --- |
| 字节数 | 1352419 | 1352419 | [OK] |
| SHA-256 | 5AC0D41BFE2957E604BF7A8B683A0261F95A96D969806DFBD71ACE5A1576F615 | 同左 | [OK] |
| `\n` split 段数 | 22349 | 22349 | [OK] |
| `\r\n` split 段数 | 22349 (末段空) | - | [OK] |
| BOM | 无 | 无 | [OK] |
| 关键行 8792 | `const SyncBus = {` | 同左 | [OK] |
| 关键行 8868 | `  sync: SyncBus,` | 同左 | [OK] |

- 旁证: 8869 = `};` (SP 对象结束); 8809 = `const SP = {`; 8810 = `  cfg: null, ...`; 8792 与 8809 之间只有 SyncBus 声明体与 8808 空行.
- `Get-FileHash -Algorithm SHA256` 独立复核与 Node 自算一致. 快照 `Get-FileHash` = 7B438A76...80DBE, 1351982 字节, 未被改动.
- 与快照尺寸差: 1352419 - 1351982 = +437; 第一轮修后为 +451, 本次修复再减 14.

## 核对点 3: 内容未变与修复归因

### 3.1 与改前快照的 LCS 行级 diff (按 CRLF 切行)

[实测] 自写 DP LCS 对当前与快照逐行比对:

- 共同前缀 8786 行, 共同后缀 13481 行; 变化窗口 旧 8787..8863 (77 行) -> 新 8787..8868 (82 行).
- LCS 对齐 59 行; **minus = 18, plus = 23** (增减合计 41 条变更), 另有 59 条对齐行, 共 100 条 trace 记录. 两种平局取舍策略均得 18/23.
- minus 18 行: 旧 8846-8847 两行注释; 旧 8848 `  sync: {`; 旧 8849-8862 十四子字段行; 旧 8863 `  },`.
- plus 23 行: 新 8787-8791 五行注释; 新 8792 `const SyncBus = {`; 新 8793-8806 十四子字段行; 新 8807 `};`; 新 8808 空行; 新 8868 `  sync: SyncBus,`.
- 14 个子字段行内容: 旧 8849-8862 各去掉 4 个前导空格, 新 8793-8806 各去掉 2 个前导空格后, 两者逐行字符串完全相等 (含默认值与行尾注释); 键序 specs, gen, timer, tickMs, dedup, testFreeze, conn, connState, stopped, connSeq, retryMs, retryTimer, renderQ, dirtyAt 与快照一致. 行尾均为单 CRLF, 与改前快照的 14 行相同.
- 字节级: 与快照公共前缀 544312 字节; 公共后缀 801748 字节 (从 `sync: SyncBus,` 之后的 `,\r\n};\r\n\r\n/* 运行日志` 起到文件末尾, 含 SP 其余字段与全部函数体). 变化窗口 旧 5922 字节 -> 新 6359 字节, 差 +437. 首个不同字节: 旧 `636f6e7374205350203d207b0d0a2020` (`const SP = {\r\n  `), 新 `2f2a20542d...` (`/* T-2026...`).

### 3.2 修复归因 (与第一轮修后状态对比)

[实测] R1 原始缓冲区未单独留存; 按 R1 记录 "14 个子字段行行尾为 `\r\r\n`, 其余行单 CRLF" 从当前文件逐字节复原修前缓冲区 (在 8793-8806 每行行尾 `\r\n` 前再插入一个 `\r`), 结果:

- 复原缓冲区 1352433 字节, SHA-256 = **01C65FEF6B60436E66F09E70D311DFDC2224DEBE65C0C13B9C1A3351CF37B9BA**, 与 verdict-r1-pass.md 第 63 行记录的第一轮修后 SHA-256 和字节数完全吻合.
- 复原缓冲区中 `\r\r\n` 恰好 14 处, 所在行恰为 8793, 8794, 8795, 8796, 8797, 8798, 8799, 8800, 8801, 8802, 8803, 8804, 8805, 8806; 其 8792, 8807 行尾在复原态即为单 CRLF.
- 将复原缓冲区中 14 处 `\r\r\n` 规范为 `\r\n`, 所得字节序列与当前文件逐字节相等 (normalized equals current bytes = true), SHA-256 = 5AC0D41B...F615.
- 位置: 与当前文件公共前缀 545055 字节, 之后差异窗口 1095 -> 1081 字节 (差 -14). 被删除的 14 个多余 CR 在复原缓冲区中的字节偏移为 545055, 545137, 545216, 545254, 545349, 545446, 545511, 545616, 545743, 545833, 545914, 545990, 546078, 546150; 对应当前文件偏移 545055, 545136, 545214, 545251, 545345, 545441, 545505, 545609, 545735, 545824, 545904, 545979, 546066, 546137. 首处上下文: 复原 `...e8a1a8 0d 0d 0a 20 20 67 65 6e 3a` -> 当前 `...e8a1a8 0d 0a 20 20 67 65 6e 3a` (即 `specs` 行尾), 末处 `)}` 之后为 `0d 0d 0a 7d` -> `0d 0d 0a` 变 `0d 0a` 后接 `}` (dirtyAt 行 -> 8807 `};`).
- 结论: 当前与第一轮修后状态的差异恰好是删除 14 个 `0d` 字节, 无任何其他字节增删改. 因此第一轮已验证的语义 (同对象, 14 键, token, analyze, synclive) 在此之上保持, 同时行尾洁净度已修正.

### 3.3 vm 求值, token, analyze

[实测]:

- 主脚本定位: 全文件 2 个 `<script>` 块; 首屏内联块 1689 字符新旧逐字节相同; 主脚本 `new vm.Script(主脚本)` 当前通过 (快照对照也通过).
- 单独抽取 `const SyncBus = { ... }` 初值文本 800 字符, 在全新空上下文 `vm.runInNewContext` 求值成功, 14 键.
- 联合抽取新 `SyncBus` 与 `SP` 初值求值: `SP.sync === SyncBus` 为 **true**; `SyncBus` 为普通对象 (`Object.getPrototypeOf === Object.prototype`); 14 个自有属性 writable/enumerable/configurable 均为 true; 对象 extensible, 未 frozen.
- 键序与默认值 (新 SyncBus JSON): `{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}`; 与快照 `SP.sync` 的 JSON 完全相等, 键序数组相同, 原始类型逐项 Object.is 相同; 4 个空对象字段为深相等且各自独立. SP 自身 23 键顺序相同, 整个 SP 规范化 JSON 新旧深相等.
- 双向可见: 经 `SP.sync.gen = 7` 后 `SyncBus.gen === 7`; 经 `SyncBus.specs.jobs = {active:true}` 后 `SP.sync.specs.jobs.active === true`; 经 `SP.sync.connState = 'open'` 后 `SyncBus.connState === 'open'`; 经 `SyncBus.connSeq = 5` 后 `SP.sync.connSeq === 5`. 同一对象引用, 非副本.
- 声明 token: `const SyncBus = ...;` 共 66 个 token, 类型仅 id/punct/num/str, 值全部是字面量或键名, 无运行时依赖; `SyncBus` 与 `const SP` 之间只剩 `};\r\n\r\n`.
- 原文计数: `sync: SyncBus` 主脚本出现 1 次; `const SyncBus` 1 次; `SP.sync` 字样新 98 / 旧 96 (多出的 2 处在新注释中, tokenize 不计注释).
- token 级 (tools/dev/parts.mjs tokenize): 总 token 新 137994 / 旧 137989, 差 +5. 新 `const SyncBus` 之前 51669 个 token 与旧 `const SP` 之前 51669 个逐 token 相同; 新 SP token 序列 236 个, 与 "旧 SP 297 个中把 `sync : { ... }` 换成 `SyncBus`" 的期望序列完全相等; 新 SP 结束之后 86020 个 token 与旧 SP 之后 86020 个完全相同.
- `SP.sync` token 计数: 新 93 / 旧 93, 成员分布相同: specs 25, gen 10, connSeq 8, retryTimer 8, dedup 7, renderQ 7, retryMs 6, timer 5, conn 4, connState 4, dirtyAt 3, stopped 3, testFreeze 1, tickMs 1 (另 1 次裸读).
- analyze(): 新旧均 711 个顶层函数, names 顺序相同; `names.has('SyncBus')` 与 `part.has('SyncBus')` 均 false; 闭包轮数均 **8**; 711 个函数按集合比较的静态引用集合差异 **0**; 711 个函数的 part 归属差异 0; 静态引用总数均 1586; buildManifest counts 均 `{home:74, set:352, both:285}`; 新旧 manifest 完整 JSON 逐字节相等. 注: r1 文中 "perFn 逐函数相同" 实为引用集合相同 (perFn 的值为 Set, 直接 JSON.stringify 对 Set 恒为 `{}`, 不能用于比较); 本次按 `[...set].sort()` 实质比对, 结论仍为 0 差异. 属 r1 方法学小瑕, 不影响其结论, 也不是本次修复引入.

## 核对点 4: 回归复跑

[实测] 全部由本次验收者亲自执行, 退出码取自进程. 输出原文存于 %TEMP%\t14verify21, 已清理.

| 套件 | 命令 | 结果 | 退出码 | 备注 |
| --- | --- | --- | --- | --- |
| partlint | `node test/partlint.mjs` | 3 项通过, 0 处违规; 711 顶层函数; counts 74/352/285 | 0 | INFO 顶层 let 122 |
| fwlint (写 verdict 前) | `node test/fwlint.mjs` | 390 文件, 零全角 | 0 | 报告/status 写 385 为较早时点数 |
| runall doc 组 | `node test/runall.mjs --only=doc` | SUMMARY 6/6 通过, 4.2s | 0 | commentlint 违规 5 处 (基线 32); fwlint 390 零全角; versionlint 1.10.1 两处一致; themelint 10 项一致; partlint 3 项 0 违规; changeloglint 4 项 0 违规. runall 规则日志: `%TEMP%\lanshelf-check\check-2026-12-16T01-44-38.log` |
| synclive | `node test/synclive.mjs` (默认端口 8796/9340/9341 自起实例, 临时数据目录) | **通过 120 / 失败 0** | 0 | 真浏览器 Chrome headless; 输出 161 行, 无 `XX` 失败行; 跑前 8796/9340/9341 空闲, 跑后不监听 |
| docacheck (可选) | `node test/docacheck.mjs` | 通过 36 条, 失败 0 条 | 0 | 本次也跑了可选套件, 通过 |

- fwlint 文件数: 本次写 verdict 前为 390; 写入本 verdict.md 后仍为 390 且零全角. 自写同规则遍历核对: 扫描集合为 390 个文件, 其中包含 docs/work/T-20261216-14/verdict.md 与 verdict-r1-pass.md (两者均在集合内); 与报告/status 的 385 差额来自文档落盘时点不同 (更多文档进入扫描集合), 非产品文件变化.
- docacheck 输出中的响应长度是服务端注入主题属性后的响应体, 不是源文件字节数, 不构成与 1352419 的矛盾.

## 核对点 5: 隔离

[实测] 跑测试前 (约 09:42) 对 logs, config, public, docs, test, src, tools, backup 及根目录关键文件共 648 行记录 大小|mtime(UTC ticks)|SHA-256, 全部复跑完成后复算比对; 进程与端口另在跑前, 跑后各取样一次.

### 5.1 真实日志

- `logs/admin-audit.log`: 实际长度 **18212** 字节, SHA-256 **C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C**, mtime 2026-12-15T18:06:59.1923279Z; 跑前跑后相同, 未变.
- `logs/server.out.log`: 唯一变化的真实日志. 由真实 PID 10724 的既有轮询继续追加, 约每 30 秒一行 `GET 200 /api/stats`. 验收开始实际 134999 字节 (mtime 2026-12-16T01:40:19Z), 结束实际 135644 字节 (mtime 2026-12-16T01:46:49Z); 末尾全部为 `GET 200 /api/stats`, 以及验收者一次只读健康检查产生的 `[2026-12-16 09:45:30] GET 200 /api/config 4ms` 一行. 无测试写入.
- 其余真实日志: `server.diag.log` 175266 字节, mtime 2026-12-15T02:11:02Z, 共享读 SHA-256 5908718411831A1138CA272DFF38E0E10C22A1FFA542D6AEEAC1F09AF1851746; `server.err.log` 0 字节, mtime 2026-12-15T02:08:33Z; `tray.log` 131826 字节, mtime 2026-12-15T02:08:34Z, SHA-256 B8EAED45F06A3B7E268B5881A9102B21D95B73A38D59BE188745F4BC16721717; 三者大小与 mtime 验收前后均未变.
- 方法说明: 这三个日志被真实进程以写模式持有, `Get-FileHash` 报文件被占用无法读取; 验收者改用 .NET FileStream 以 Read + FileShare.ReadWrite 只读打开取实际长度与哈希, 未改文件, 未动持有进程. 目录项枚举对正在增长的 server.out.log 反映的是陈旧长度; 结论以上述实际读取为准.
- 读取全文复核 server.out.log 尾部: 行内容为真实服务请求日志, 无来自 synclive 的写入 (synclive 自起服务使用独立临时目录, 见 test/synclive.mjs 第 71-75, 327-334 行, 环境变量 LANSHELF_DATA/LANSHELF_CACHE/LANSHELF_LOG_DIR 指向临时目录). [读码]

### 5.2 真实配置

- `config/` 8 个文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 的大小, mtime(UTC ticks), SHA-256 在跑前/跑后两套快照中逐一相同, 未变. 本节不写死任何账号或口令.

### 5.3 进程与端口

- 全程 `Win32_Process` 中 node/chrome/msedge 仅有两个 node:
  - PID 10724, 父 PID 16416, CreationDate 2026-12-15T10:08:33.0876650+08:00, 命令行 `"C:\Program Files\nodejs\node.exe" "E:\LanShelf\server.js"`, `Responding=True`.
  - PID 16420, 父 PID 2636, CreationDate 2026-12-15T02:07:06.6331700+08:00, 命令行 `"\\?\C:\Users\CyLin\AppData\Local\Our Free Model\runtime\node.exe" service-host.mjs --data-dir C:\Users\CyLin\.our-free-model`, `Responding=True`. 该进程为既有服务宿主, 非本次测试所起 (与 r1 记录一致).
- 跑前与跑后进程清单逐字段相同; 无任何额外 node/chrome/msedge 进程残留.
- 监听: 跑前只有 `0.0.0.0:8787 pid=10724`; 跑后 (synclive 退出后立即及再次取样) 仍只有 `0.0.0.0:8787 pid=10724`; 8796/9340/9341 均已释放.
- 只读健康检查: `Invoke-WebRequest http://127.0.0.1:8787/api/config` 返回 HTTP 200, 响应 3327 字符. 未对真实实例做任何写操作或管理操作; 唯一副作用是真实服务自己把这次 GET 记入 server.out.log (上行). 未杀/未重启/未向 10724 或 16420 发送信号.

### 5.4 其余仓库状态

- 基线 648 行 (8 个目录树 + 9 个根文件) 与跑后重算逐行比对: 无差异 (含 public/index.html 5AC0D41B...F615, public/parts.json 81A769FB1E6638D583C1DF2597D1BCECC0EDE14EE752295CC5499F4761B66AE2, docs/current/ARCHITECTURE.md A1D5AEA0...FFC7, docs/decisions/D-20261216-03-sync-bus-extraction.md C490465C...2817, backup 快照与 MANIFEST). 说明: 基线快照采于本 verdict 落盘前, 当时仓库内 verdict.md 为 r1 副本; 验收者随后只覆写 verdict.md 一个仓库文件, 这是计划内唯一写入; `verdict-r1-pass.md` (24576 字节, SHA-256 96D756312ED8EF83D05049F2D5C0350B2E87714958325D8A4CED2659C1340BFA) 未动.
- `test/` 无新增或改动文件; synclive 自起的临时目录位于 %TEMP%, 不在仓库.
- git: HEAD = 31a868ac8de8fe072814944dac3ad7edd1f47d76 (31a868ac); `git status --porcelain=v1` 验收前后均 130 行且逐行相同; 工作区既有未提交改动 (含 public/index.html 在 HEAD 之上的历史任务改动) 非本次产生. 验收者未执行任何 git 写操作, 未 commit, 未 push, 未还原他人改动.

## 核对点 6: 报告与状态文档口径

[实测] 以 UTF-8 读取 docs/work/T-20261216-14/report.md 与 status.md 当前磁盘原文:

- `status.md`: 已更新. 第 9 行记 "新文件 1352419 字节 22349 行 SHA-256 5AC0D41B...F615 (修 double-CR 后)", 并记 partlint 0, fwlint 385, doc 6/6, docacheck 36/0, synclive 120/0, ARCHITECTURE 与 D-03 各 +1 行, 真实 logs/config 未变. 字节数与修后 SHA 缩写均为修后值, 修 CR 事实已记录. 其中 fwlint 385 与 "未解决事项: 独立验收未进行 / 下一步: 独立验收" 为较早时点或流程状态, 由 lead 维护与更新. [文档]/[实测] 口径见 S-2.
- `report.md`: **部分更新**. 第 21 行已验证记录修复事实: "修后又发现 verifier-20 指出的 14 处 `\r\r\n` (SyncBus 14 子字段行多一个 CR), 已统一 `\r\r\n` -> `\r\n`; 修后 CRLF 22348 / LF-only 0 / double-CR 0; SHA 5AC0D41B...F615", 与本次实测一致. 但同文件第 10-11 行的 "新文件: 1352433 字节 (原 1351982, +451) ... SHA-256 01C65FEF6B60436E66F09E70D311DFDC2224DEBE65C0C13B9C1A3351CF37B9BA, 全 CRLF 无裸 LF, 无 BOM" 仍是第一轮修后数值 (经本次复原哈希证实), 未改为 1352419 / 5AC0D41BFE2957E604BF7A8B683A0261F95A96D969806DFBD71ACE5A1576F615; 同文件未出现修后字节数 1352419. 另: 第 19 行 fwlint 385, 第 18 行 "708? -> 711", 第 25 行把 server.out.log 轮询归到 PID 16420, 均为第一轮已载的旧时点/笔误, 本次未变.
- `docs/current/ARCHITECTURE.md`: 第 7 节 T-14 行 (第 89 行) 内容与实现一致, 无需因修 CR 改动 (其陈述为结构/语义, 不含字节数或 SHA); 第 90 行 T-13 历史条目 "未实施, 未改产品代码" 原样保留 (r1 已作 S-2 提示). 文件哈希与基线一致, 未变.
- `docs/decisions/D-20261216-03-sync-bus-extraction.md`: 实施记录 (第 11 行) 仍然准确 (8792 / 8868 / vm 同对象 / synclive 120/0), 未变.

## 未覆盖

- 未复跑 synclive 以外的浏览器/界面组 (setcheck, mobmenu, gracetailcheck, ui 等) 与默认全量 `npm run check`; 本次为单点行尾修复的只读复核, 回归面按任务指定的 partlint/fwlint/doc 组/synclive/docacheck 执行.
- 对真实 8787 实例只做了一次只读 GET /api/config 与进程/端口/日志观测, 未做任何功能操作或管理写入.
- 第一轮修复前的原始字节未单独留档; 3.2 的归因基于按 R1 文字描述重建的缓冲区, 其 SHA-256 与 R1 记录的 01C65FEF...B9BA 精确吻合, 支持归因结论, 但不等同于读取 R1 当时的原始文件. R1 之前 (更早的 LF-only 首版) 的历史不可复验.
- 未验证非 V8/非 Chrome 工具对本文件的处理; 但行尾字节统计已证明不存在任何异常序列, 不再依赖解析器容错.
- 未验证 report.md/status.md 的后续更新 (验收者只读, 不改文档); 由 lead 决定是否按 S-1/S-2 校正.

## 新发现

### 阻断 (blocker)

无.

### 建议 (非阻断, 不要求为本次行尾修复返工)

- **S-1 (低, 报告口径)**: `docs/work/T-20261216-14/report.md` 第 10-11 行 "新文件" 仍写第一轮修后的 1352433 字节 / +451 / SHA-256 01C65FEF...B9BA / "全 CRLF", 与当前交付 (1352419 字节 / +437 / SHA-256 5AC0D41B...F615) 不一致; 第 21 行虽记录了修 CR 与修后 SHA 缩写, 但未给修后字节数, 通读时主数据行会误导. 建议将第 10-11 行改为修后值, 并把 1352433 / 01C65FEF... 明确标注为 "第一轮修后, 经 verifier-20 建议 S-1 再修前". 属文档口径, 不影响产品正确性.
- **S-2 (提示, 流程字段)**: `status.md` 中 fwlint 385 为较早时点数 (本次写 verdict 前后均为 390), "未解决事项: 独立验收未进行 / 下一步: 独立验收" 由 lead 收尾更新; 当前状态仍 review, 建议 lead 依本 verdict 更新流程字段. 非验收者写范围.
- **S-3 (沿袭 r1, 不新增阻断)**: 既有文字瑕疵仍在: report.md 第 18 行 "708? -> 711" 草稿痕迹, 第 25 行把轮询 PID 写为 16420 (实测 8787 监听与 /api/stats 轮询归属 PID 10724); ARCHITECTURE.md 第 90 行 T-13 历史条目 "未实施, 未改产品代码" 与第 89 行 T-14 已实施并存. 均非本次修复引入, 建议结案归档时一并措辞.
- **关闭**: r1 建议 S-1 (`\r\r\n` 14 处) 已由本次逐字节证实修复, 关闭.

## 复跑表 (汇总)

| # | 命令 | 结果 | 退出码 |
| --- | --- | --- | --- |
| 1 | `node test/partlint.mjs` | 3 项通过 / 0 违规, 711 函数, 74/352/285 | 0 |
| 2 | `node test/fwlint.mjs` (写 verdict 前) | 390 文件零全角 | 0 |
| 3 | `node test/runall.mjs --only=doc` | 6/6 通过 | 0 |
| 4 | `node test/synclive.mjs` | 通过 120 / 失败 0 | 0 |
| 5 | `node test/docacheck.mjs` | 通过 36 / 失败 0 | 0 |
| 6 | `node test/fwlint.mjs` (写 verdict 后) | 390 文件零全角 (含本 verdict.md) | 0 |

## 验收者声明

- 本次验收对仓库只读; 仓库内唯一写入的文件是 `E:\LanShelf\docs\work\T-20261216-14\verdict.md` (本文件, 覆写前的 r1 副本已由 lead 备份为 verdict-r1-pass.md, 该备份未动). 未改任何产品, 测试, 快照, config, logs 或其它文档.
- 未执行 git add/commit/push/restore 等任何 git 写操作; 未杀, 未重启, 未向 PID 10724/16420 或任何进程发信号; 未写死任何账号或口令. 临时脚本与输出只在 %TEMP%\t14verify21, 结束清理. 本次 synclive 自起的临时目录为 %TEMP%\ls-sync-jNcede (创建于 09:44:47, 与本次 synclive 运行区间吻合), 已删除. %TEMP%\ls-sync-J1mVCx (创建于 09:41:08, 早于本次验收开始 09:42 与本次 synclive 09:44:47) 非本次运行所建, 疑似另一并发验收进程的残留, 本次只读观测, 未删除. 其他既有 ls-sync-* 目录与旧日志未触碰; runall 规则日志 %TEMP%\lanshelf-check\check-2026-12-16T01-44-38.log 保留在 %TEMP%.
- 证据标签按 AGENTS.md: [实测] 本人实际执行并有输出; [读码] 只读当前源码; [文档] 转述文档; 本文未用 [推断] 作为结论依据.
- 本文件全文 ASCII 标点; 写入后已自跑 `node test/fwlint.mjs` 确认零全角 (含本文件).
- 结论: PASS (0 阻断; 3 条非阻断建议; r1 S-1 关闭).
