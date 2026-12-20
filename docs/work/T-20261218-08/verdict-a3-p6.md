# T-20261218-08 (Q-09) A3 P6 round 12 独立复验记录

任务编号: T-20261218-08

复验对象: commit C8 `5e50c43b91f9003d7c9139dc2b39a20482dd8bac` 及其 docs-only 记录提交

复验者: q09-a3-verifier (独立复验子代理)

复验时间: 2026-12-20 14:05 +08:00 (Asia/Shanghai)

当前 HEAD: `b35c04bbd1d3734e9f817d1198c8da78c05b1787` (docs-only)

结论: `accepted with notes` (接受, 附注)

证据口径: `[实测]` 为本次实际执行命令或读取运行输出; `[读码]` 为本次只读源码或文档; `[文档]` 为转述现有文档或日志记载; `[推断]` 为尚未单独实测的推导.

## 1. 结论摘要

C8 的 Matroska/WebM 解析器提取在代码等价性, 工厂接线, 测试迁移, 发布白名单和记录门禁结果方面均成立. 本次独立运行 `node --check` 2 项, 指定测试 6 支全部退出 0: mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 109/0, q09modules 44/0. 抽取的 `ebmlId..mkvTracks` 421 行与 `probeMkv` 25 行均与原 C8^ `server.js` 对应函数区间逐行一致. `server.js` 不再含 16 个被迁函数的定义, 只创建一个工厂实例并正确接入原有调用点与运行时统计 accessor. 四支 MKV 测试不再含实际 `new Function` 或对 `server.js` 的切片; `dpcheck` 的 MKV 纯函数改用真实模块, 其剩余 6 处 `new Function` 均属非 MKV 区间. 发布白名单共 82 项含 65 个 `src/` 文件, README 的 65 文件/顶层 21 计数与磁盘一致; q09modules 登记 44 项且实际 44/0.

门禁 q 日志按 UTF-16LE 解码后计数与文档一致: quick-static 9/9, doc 6/6, package-smoke 46/0 (files=82), iso-full `selected=92 passed=91 failed=0 skipped=1`, 唯一 skip 为 p1check 无 LS_PASS, `[gate] done failed=0`. report 第 27 节, status, ARCHITECTURE, current-summary 均如实列出未迁余量: admcrypto `new Function`, dpcheck 其余非 MKV 切片, shape 5 支, Node 22 下 gate --full 未跑. 发现的附注均为文档统计或措辞瑕疵与注释残留, 不改变代码和执行结果, 不阻塞接受.

## 2. Git 状态与 C8 变更范围

- `[实测]` 复验开始时 `git status --porcelain=v1` 与 `git diff --stat` 均为空; `git rev-parse HEAD` 为 `b35c04bbd1d3734e9f817d1198c8da78c05b1787`. 测试运行后与写入本文件前再次检查工作区仍干净, 未发现其他会话或进程改动工作区.
- `[实测]` 写入本文件后执行最终 `git status --porcelain=v1`: 出现本文件 `?? docs/work/T-20261218-08/verdict-a3-p6.md` 以及另一支并发任务新生成的未跟踪文件 `?? docs/work/T-20261218-13/verdict-n1.md`. 后者不是本次创建, 读取或修改的对象, 保持原样; `git diff --stat` 仍为空, `git rev-parse HEAD` 仍为 `b35c04bbd1d3734e9f817d1198c8da78c05b1787`. 即复验期间无已跟踪文件被他人改动; 最终工作区仅因两个未跟踪 verdict 文件而不干净, 另一个属于并发会话.
- `[实测]` `git log -3 --oneline`: HEAD `b35c04b` docs(Q-09) 记录 C8 与 CI run; 其父 `5e50c43` refactor(Q-09) Matroska/WebM 解析器提取; 再前 `70e3db2` docs(Q-10) C7 记录. `git show --format=fuller --no-patch` 确认 C8 提交时间 2026-12-20 13:58:09 +08:00, docs-only 提交时间 14:00:13 +08:00.
- `[实测]` `git show --stat C8` 共 18 个文件: 新增 `src/mkv-parse.js` 479 行; `server.js` 6 增 450 删; 四支 MKV 测试与 `test/dpcheck.mjs`, `test/q09modules.mjs`, 两个 `tools/dev/mkv*.mjs`, `tools/dev/package.mjs`, README, ARCHITECTURE, 任务文档与门禁日志. `docs/work/T-20261218-08/gate-full-2026-12-20q.log` 为新增 UTF-16LE 二进制日志.
- `[实测]` HEAD 的 docs-only 提交只改 5 个文档: `docs/current/ARCHITECTURE.md`, `docs/work/T-20261218-03/{current-summary.md,status.md}`, `docs/work/T-20261218-08/{report.md,status.md}`, 8 增 8 删, 内容为补记 C8 提交 `5e50c43` 与 CI run 50588586750 completed/success 记录, 未改产品代码或测试.

## 3. 本次实际执行的命令与结果

全部在 `E:\LanShelf` 以本机 `node v26.15.0` 运行.

| 命令 | 实际结果 |
| --- | --- |
| `node -v` | `v26.15.0` |
| `node --check server.js` | exit 0, 无输出 |
| `node --check src/mkv-parse.js` | exit 0, 无输出 |
| `node test/mkvseek.mjs` | exit 0, `mkvseek: 通过 35 条, 失败 0 条` |
| `node test/mkvread.mjs` | exit 0, `mkvread: 通过 26 条, 失败 0 条` |
| `node test/mkvtime.mjs` | exit 0, `mkvtime: 通过 31 条, 失败 0 条` |
| `node test/mkvfuzz.mjs` | exit 0, `mkvfuzz: 通过 12 条, 失败 0 条` |
| `node test/dpcheck.mjs` | exit 0, `dpcheck:通过 109 条,失败 0 条` |
| `node test/q09modules.mjs` | exit 0, `44 通过 / 0 失败`, `##LS_RESULT## {"status":"passed","assertions":44,"bad":0}`; 输出含真实 server.js 启动并响应与真实 HTTP `/api/stats`, 首页路由可达 |
| `%TEMP%` 独立探针 | exit 0, 两实例缓存隔离与命中计数全部断言通过, 详见第 6 节 |
| `node test/fwlint.mjs` (写入本文件后) | exit 0, `[ok] fwlint   698 文件, 零全角`; 含本文件与另一支并发会话新增的未跟踪 `verdict-n1.md` |

说明: 6 支指定测试只写入 `%TEMP%` 或 `os.tmpdir()` 下的夹具/隔离实例目录并自行清理; 运行后 `git status --porcelain=v1` 仍为空.

## 4. 代码等价性与真实接线核对

### 4.1 逐行等价比对

`[实测]` 以 Node 读取 `git show 5e50c43^:server.js` 与当前 `src/mkv-parse.js`, 按大括号配对定位完整函数区间并逐行比较:

- 新区 `src/mkv-parse.js` 第 22-442 行 `function ebmlId` 至 `function mkvTracks` 结束, 共 421 行; 旧 `server.js` 第 7876-8296 行同名区间 421 行. 逐行全等, 两侧以 LF 连接的 SHA-256 均为 `0b04a1953dcb39faffed3e1128b237448e6bdced8783e644166c0c499c3b0078`.
- 新区 `src/mkv-parse.js` 第 444-468 行 `function probeMkv` 共 25 行; 旧 `server.js` 第 8633-8657 行同名函数 25 行. 逐行全等, 两侧以 LF 连接的 SHA-256 均为 `8b21d112f57858d30ee1084e54a90d72fd22cc5ded5033ac6c2542cd9cc7049e`.
- 两段之间原有的 12 个函数 `tsToMp4`, `mediaTracks`, `subInfoKey`, `forgetSubInfo`, `rawPlayable`, `forgetAudioInfo`, `clampAudioIdx`, `outPlayable`, `riffDuration`, `asfDuration`, `flvDuration`, `probeHeaderOnly` 未被迁走; 它们在当前 `server.js` 与旧版的函数区间逐行一致. `[实测]`
- 模块额外包装: 第 14 行 `function createMkvParser(deps)`, 第 16-19 行读取四个注入依赖 `readChunkSync`, `evictOldest`, `path`, `rawPlayable`; 第 202 行在工厂调用内创建 `const mkvCache = new Map()`; 第 470-476 行 return 对象暴露 EBML/Seek/轨道/时长函数, `mkvTracks`, `mkvCache`, `probeMkv` 与 `MKV_*` 常量; 第 479 行 `module.exports = { createMkvParser }`. `[读码]`
- 第 21 行新增缩进的区段注释 `/* ==== Matroska / WebM ==== */`; 旧 `server.js` 中 `ebmlId` 前的说明注释与 `probeMkv` 前的大段说明注释未随函数迁入新模块, 见第 8 节附注. 函数体本身无改动. `[实测]`

### 4.2 server.js 删除定义与实例接线

- `[实测]` 当前 `server.js` 对 16 个被迁函数名 `ebmlId`, `ebmlSize`, `eachEbml`, `mkvElement`, `mkvSeekIndex`, `mkvSeekTarget`, `mkvCodecId`, `mkvFindTracks`, `mkvTrackSpots`, `readEbmlUint`, `mkvInfoDuration`, `mkvHeaderDuration`, `mkvReadTracks`, `mkvFastElement`, `mkvTracks`, `probeMkv` 均无 `^function <name>(` 定义; 旧版对应定义均存在.
- `[读码]` `server.js` 第 52 行在顶部 `const { createMkvParser } = require('./src/mkv-parse');`, 全文仅 1 处 require 与 1 处 `createMkvParser(` 调用.
- `[读码]` `server.js` 第 7879 行 `const mkvParser = createMkvParser({ readChunkSync, evictOldest, path, rawPlayable });`, 第 7880 行 `const { mkvTracks, mkvCache, probeMkv } = mkvParser;`, 单一实例.
- `[读码]` 注入依赖可用性: `path` 为第 30 行 `const path = require('path')`, 在 require 与实例化之前; `evictOldest` 为第 6946 行顶层函数声明; `readChunkSync` 为第 7314 行顶层函数声明; `rawPlayable` 为第 8008 行顶层函数声明, 函数声明提升使其在第 7879 行作为值传入可用, 且 `probeMkv` 到运行期才调用该闭包. 没有 TDZ 或未定义标识符.
- `[读码]` 调用点接线: `mediaTracks` 第 7900 行对 `.mkv`/`.webm`/`.mka` 调 `mkvTracks(abs, st)`; `probeFile` 第 8223-8229 行判定 `isMkv` 后调 `probeMkv(abs, st)`; 运行时 accessor 第 8803 行 `mkvCache: () => mkvCache`; `src/stats-snapshot.js` 第 23/38 行 `caches` 读取 `d.mkvCache` 并取 `.size`. `[实测]` `q09modules` 真实启动 server.js 并请求 `/api/stats` 成功, 说明实例解构与统计 accessor 在真实服务加载和首轮响应中工作.
- `[实测]` `server.js` 实际行数按 Git 统计为旧 10342 行到新 9898 行 (含末尾空行差异; 非空计数 10341 到 9897), 差值 -444. `git show --numstat C8 -- server.js` 为 `6 450 server.js`, 即新增 6 行, 删除 450 行. 文档中的净减行数附注见第 8 节.

## 5. 测试迁移与未迁余量核对

- `[读码+实测]` `test/mkvseek.mjs`, `test/mkvread.mjs`, `test/mkvtime.mjs`, `test/mkvfuzz.mjs` 均用 `createRequire(import.meta.url)` 加载 `../src/mkv-parse.js` 并调用 `createMkvParser`; `mkvseek` 仅注 `path` 供纯解析函数使用, 其余三支注入原计数/记录版 `readChunkSync`, 内联 `evictOldest`, `path` 与 `rawPlayable` 桩. 四支文件检索不到实际 `new Function(` 调用, 无 `readFileSync(server.js)` 或字符串切片取被测代码; 仅注释声称不再切片. 独立运行计数均与报告一致, 第 3 节.
- `[读码]` `test/dpcheck.mjs` 第 18 行 require 真实模块, 第 51-53 行以空 IO 桩创建工厂并复用 `mod.readEbmlUint`, `mod.mkvReadTracks`, `mod.mkvTrackSpots`, `mod.mkvCodecId`, `mod.mkvHeaderDuration` 等纯函数; 已删旧 `ebmlSrc`/`mkvParseSrc` 与 `once('function mkvTracks')`, 不再对 MKV 函数做切片求值. `durSrc` 右边界已由 `probeMkv` 改为 `probeHeaderOnly`, 仅求值 `riffDuration`, `asfDuration`, `flvDuration`.
- `[读码+实测]` `test/dpcheck.mjs` 仍保留 6 处实际 `new Function(` 调用, 均属非 MKV 区间: 第 56 行 `parseTkhdDims` (MP4); 第 280 行 index.html 详情面板前端沙箱; 第 332 行 `ffmpegEncoderAvailable`; 第 454 行 AVI/ASF/FLV 读头时长函数; 第 631 行 `normalizePathKey` 与字幕服务辅助函数; 第 634 行 `expiredCache`. 全 `test/*.mjs` 实际 `new Function(` 仅 `test/admcrypto.mjs` 1 处与 `test/dpcheck.mjs` 6 处, MKV 系列与 themelint 已不在此列. 这是如实余量, 不能表述为 `new Function` 全部清零.
- `[读码]` `test/runall.mjs` 中 `shape: true` 仍为 5 支: `setcheck`, `sputilcheck`, `syncwiringcheck`, `syncgatecheck`, `syncaliascheck`. `dpcheck` 在 runall 第 372 行标 `groupOnly: true`, 不是默认档.
- `[读码]` `tools/dev/mkvprobe.mjs` 当前直接 require `src/mkv-parse.js` 并经 `createMkvParser` 注入计数 `readChunkSync`; `tools/dev/mkvmergecheck.mjs` 当前侧 `load(null, ...)` 走真实工厂, 旧基线侧仍 `git show a5fa86c:server.js` 后用 `slice()` 与 `new Function` 求值. 本次未运行这两个采样工具, 见第 9 节.

## 6. 独立探针: 工厂实例缓存隔离

`[实测]` 在 `%TEMP%` 创建一次性 `.cjs` 探针 (不写入仓库, 运行后删除), 直接 require `E:/LanShelf/src/mkv-parse.js`. 进程内构造 49 字节合成 EBML/Matroska 头: Segment 未知长度, 含 Tracks > TrackEntry > TrackType=1(video), CodecID=`V_MPEG4/ISO/AVC`, Video PixelWidth=1280/PixelHeight=720. 用独立计数 `readChunkSync` 与 `path`/`evictOldest`/`rawPlayable` 桩分别构造实例 A 与 B, 对同一虚拟路径与 `{size,mtimeMs}` 调用. 关键结果:

- `separate_maps: true` (`A.mod.mkvCache !== B.mod.mkvCache`).
- A 首次 `mkvTracks`: 返回 `{video:"avc1", audio:null, width:1280, height:720}`, `calls=2`, 实际返回字节合计 98, `A.mkvCache.size=1`; 此时 B 的 `calls=0`, `B.mkvCache.size=0`.
- A 再调同一键: 返回同一对象引用, 额外读取调用 0; B 首次调用从自己的零缓存出发, `calls=2`, 实际字节 98, `B.mkvCache.size=1`, 结果与 A 深相等但不是同一对象.
- B 再调同一键: 返回同一对象引用, 额外读取调用 0.
- A 清空 `mkvCache`: A 缓存为 0, B 缓存仍为 1; B 再调仍命中, 额外读取调用 0.
- B `probeMkv`: `{container:"mkv", durationSec:null, native:false}`, 无异常.

探针退出码 0, 所有断言通过. 该探针证明每实例自有缓存且不串数据; 未替代完整服务 MKV HTTP 路径实测.

## 7. 白名单, README 计数与门禁 q 日志

### 7.1 白名单与计数

- `[实测]` 动态 import `tools/dev/package.mjs` 的 `RELEASE_FILES`: 总项 82, 其中 `src/` 项 65, 含 `src/mkv-parse.js`; 白名单内所有文件在磁盘存在, 无缺项. 实际磁盘 `src/` 共 65 个 `.js` 文件: 顶层 21 个 (含 `mkv-parse.js`), `src/routes/` 44 个. `[读码]` README 第 40 行写 src 共 65 个文件/顶层 21 个并列出 `mkv-parse.js`; 第 81 行发布白名单含 `src/mkv-parse.js`. 计数一致.
- `[读码+实测]` `test/q09modules.mjs` 第 35 行 `modNames` 含 `mkv-parse`, 共 11 个直接 require 的真实模块名; 实际运行输出 44 通过/0 失败, `##LS_RESULT##` assertions=44. 43 到 44 的增量与新增模块契约项一致.
- `[文档+实测读数]` 门禁日志内 package-smoke 输出 `PACKAGE_OK name=LanShelf-1.11.0 files=82` 与 `检查项: 通过 46 / 失败 0 / 跳过 0 / 共 46`. 本次未另行重跑 packagesmoke.

### 7.2 gate-full-2026-12-20q.log 解码核对

- `[实测]` 用 `Get-Content -Encoding Unicode` 与 Node `Buffer.toString('utf16le')` 两种方式读取 `docs/work/T-20261218-08/gate-full-2026-12-20q.log`: 文件 127964 字节, BOM `ff fe`, 1608 行 (按末尾换行拆分 1609 项). 首行为 `[gate] node 26.15.0`; 回归开始时间 `2026/12/20 13:35:54`; 末尾为 `[gate] done failed=0`.
- `[实测]` quick-static: `[gate] quick-static ok 4.7s`; 内层 `COUNTS selected=9 passed=9 failed=0 skipped=0`, `SUMMARY 9/9 通过, 总耗时 4.6s`; fwlint 696 文件零全角, q09modules 44 项失败 0.
- `[实测]` doc: `[gate] doc ok 3.9s`; `COUNTS selected=6 passed=6 failed=0 skipped=0`, `SUMMARY 6/6 通过, 总耗时 3.9s`.
- `[实测]` package-smoke: `[gate] package-smoke ok 17.4s`; `检查项: 通过 46 / 失败 0 / 跳过 0 / 共 46`; `PACKAGE_OK name=LanShelf-1.11.0 files=82`.
- `[实测]` iso-full: `[gate] iso-full ok 1253.0s`; `COUNTS selected=92 passed=91 failed=0 skipped=1`; `SUMMARY 91/92 通过, 跳过: 1, 总耗时 20m52s`; 唯一 `[skip]` 为 `p1check`, 原因 `没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)`; 日志含 mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 109/0, q09modules 44/0, q06routes 948/0, searchidxasync 88/0, searchservice 71/0, q10ui 13/0, logqueue 101/0.
- `[读码+实测]` `tools/dev/gate.mjs` 最后 `process.exit(failed ? 1 : 0)`; 日志最终 `failed=0`, 故该轮按 gate 设计退出 0. 文档记耗时 21m19s/1279s 与日志分段 4.7+3.9+17.4+1253.0=1279.0s 加调度开销相符; 文档记结束 13:57:13 与开始 13:35:54 加总耗时一致.
- 结论: 日志实际计数与 report 第 27 节, status, ARCHITECTURE, current-summary 所记 quick-static 9/9, doc 6/6, package-smoke 46/0 files=82, iso-full 92 选/91 过/0 失败/1 跳过, done failed=0, fwlint 696 零全角全部一致. 未重跑完整门禁, 见第 9 节.

## 8. 文档一致性与发现的问题 (均为非阻塞附注)

已核对未完成项没有被写成通过:

- `[读码]` `docs/work/T-20261218-08/report.md` 第 27 节 (第 278-285 行) 明确记录 admcrypto 仍 `new Function`, dpcheck 除 MKV 外仍有非 MKV 切片, shape 档 5 支未迁行为测试, Node 22 下 gate --full 未跑.
- `[读码]` `docs/work/T-20261218-08/status.md` 第 40 行, `docs/work/T-20261218-03/status.md` 末段同样列出 admcrypto, dpcheck 其余切片, shape 5 支, Node 22 gate --full 余量.
- `[读码]` `docs/current/ARCHITECTURE.md` 第 51 行说明工厂依赖注入与运行时单一生产实例, 第 145 行记录 C8 与门禁 q 计数并列出 admcrypto/dpcheck/shape 余量; 第 144 行是上一轮 P6 增量的历史条目, 其当时列的 MKV 系列 `new Function` 余量已被第 145 行本轮记录覆盖.
- `[读码]` `docs/work/T-20261218-03/current-summary.md` 第 18 行总体结论明确目标尚未全部验收, 第 32/52/56 行列出 Q-09 仍余 shape 5 支, admcrypto 与 dpcheck 其余非 MKV 切片, Node 22 gate --full 未跑. current-summary 第 70/76 行是带 2026-12-19 日期的历史收口记录, 不应当作当前状态.

附注 (轻微, 不阻塞接受):

- N1 文档行数措辞: report 第 27 节第 280 行, `status.md` 第 40 行, `T-20261218-03/status.md` 第 126 行, current-summary 第 15 行写 `server.js` 净减 450 行; 实际 C8 `git show --numstat` 为 `6 450 server.js`, 即删除 450 行, 新增 6 行, 净减 444 行 (10342 到 9898 含末尾空行; 或非空 10341 到 9897). ARCHITECTURE 第 145 行写 `删 450 行` 若理解为删除行数则正确. 建议后续改为 `删 450 行, 增 6 行, 净减 444 行`.
- N2 current-summary 状态措辞: 第 5 行写 `基线: HEAD 5e50c43...`, 但实际 HEAD 是后续 docs-only 提交 `b35c04b`, 同句又写由随后的 docs-only 提交补记; 应区分 `代码基线 C8` 与 `当前 HEAD`. 该行还重复出现同一 CI 时间戳两次. 第 32/56 行把 dpcheck 其余非 MKV 切片归入 `默认档仍 new Function` 的表述不精确; `test/runall.mjs` 第 372 行 dpcheck 标 `groupOnly: true`, 只有 admcrypto 属默认档实际 `new Function`, dpcheck 属 groupOnly/full 档. 其本身已如实列为未迁余量, 不构成完成性虚报.
- N3 注释与提示残留: `test/dpcheck.mjs` 第 453 行失败提示仍写 `riffDuration..probeMkv 那段没抠到`, 实际右边界已是 `probeHeaderOnly`; 同文件仍有 MKV 以外的 6 处实际 `new Function` 切片, 已在第 5 节列出. `server.js` 第 7875-7876 行仍留着旧 `ebmlId` 的说明注释与区段注释, 新 `src/mkv-parse.js` 第 21 行仅保留缩进区段注释; `probeMkv` 旧头部说明注释被删除未迁入. 不影响语法, 行为或测试, 留待清理.
- N4 历史段落的时点标注: report 第 26 节第 275 行与 ARCHITECTURE 第 144 行仍保留上一轮 `mkvfuzz/mkvread/mkvseek/mkvtime` 尚未迁移的表述; 它们属于上一轮记录, 下一节/下一行已更新为已迁移. 若读者只看旧行可能误读, 建议必要时加 `该轮时点` 标注, 但并非本轮把未完成写成通过.

未发现功能缺陷, 等价性偏差, 接线缺失, 测试假绿证据或门禁计数不一致.

## 9. 未验证范围

- `[读码/读取产物]` 本次未重跑约 21 分钟的 `node tools/dev/gate.mjs --full`, 也未重跑 quick, doc, package-smoke 或 transcodecheck; 全量结论来自对已提交日志的 UTF-16LE 实际解码核对与 gate 源码退出语义, 加本次 6 支定向测试. 没有独立确认 C8 提交内日志的生成过程.
- `[读码]` 本次未在 Node 22 下运行 gate --full, 未重测 Node 22 的 quick/doc/packagesmoke; 本机实际版本 Node v26.15.0.
- `[读码]` 本次未运行 `tools/dev/mkvprobe.mjs` 与 `tools/dev/mkvmergecheck.mjs` (需要真实 MKV 样本或 mkvmerge), 仅静态核对当前侧走真实工厂, mkvmergecheck 旧侧仍从 git a5fa86c 切片. 未启动真实 8787 服务, 未对实际磁盘 MKV 夹具调用 `/api/fileinfo` 或 `/api/probe`; 运行时证据为 q09modules 真实启动 server.js 并请求 `/api/stats` 与首页, 加独立工厂探针.
- `[文档]` 未联网核实 GitHub Actions run 50588586750 的远端记录; 只核对 HEAD 文档中 C8 记录与提交历史一致.
- 本次未做故障注入或迁移前后变异对照; 独立探针仅验证缓存实例隔离与工厂返回.

## 10. 写范围与格式确认

- 本次只写入 `docs/work/T-20261218-08/verdict-a3-p6.md` 这一个仓库文件; 未修改任何产品源码, 测试, 配置, 现有文档, 其他任务包; 未执行 git add/commit/push; 未访问或记录任何账号口令, Cookie, Token 或凭据. 最终状态中另一未跟踪文件 `docs/work/T-20261218-13/verdict-n1.md` 为并发会话产物, 不是本次写入.
- 临时探针脚本只写入 `%TEMP%`, 运行后已删除; 未向仓库写临时文件.
- 本文件使用中文正文与 ASCII 标点. 写入后复跑 `node test/fwlint.mjs` 为 exit 0, 698 文件零全角 (本文件与并发未跟踪 `verdict-n1.md` 均纳入扫描); 本次仅创建本文件.

## 11. 最终判定

`accepted with notes` (接受, 附注). C8 的代码等价性, 工厂接线, 测试真实模块迁移, 白名单/计数与门禁日志记录均经独立核对成立; 附注 N1-N4 为文档行数算术, HEAD/档位措辞与残留注释类问题, 不阻塞接受, 建议后续文档清理时同步修正.
