# T-20261216-02 验收结论

结论: [PASS] 接受 (修订后复核通过. 首轮 [RETURN] 的 D1 已修订并关闭: test/cachecheck.mjs 在写入 lateTmp 后先经可观测判别与 setDir 往返失效 prevStatCached 记忆, 再断言 c5b 为现算的 7/7015500; 产品代码未改. 详见第 10 节.)

复核人: verifier-04

复核时间: 2026-12-16 02:49 +08:00 (首轮); 2026-12-16 02:54 +08:00 (修订后复核)

复核对象: E:\LanShelf, HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 未提交工作区 (工作区含 T-20261215-01, T-20261215-02, T-20261216-01 与 T-20261216-02 的未提交改动; `docs/` 与 `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/p1lock.mjs` 为未跟踪文件).

角色与边界: 独立只读验收. 除本文件外未修改产品, 测试, 契约, 配置, 真实缓存或真实日志; 未执行 `git add`, `git commit`, `git push`; 未触碰 PID 10724 与 16420; 未向任何文件写入调试账号凭据. 所有探针只使用系统临时目录与随机临时端口, 结束后清理.

说明: 第 1 至 9 节为 2026-12-16 02:49 首轮验收 (结论 [RETURN], 阻断项 D1) 的原始记录, 保留作追溯; 其中描述的 `test/cachecheck.mjs` 97 条断言与 `c5b` 直接 GET 的形态是首轮提交的状态. 员工修订后的当前状态, D1 复核关闭过程与最终结论见第 10 节.

## 1. 结论摘要

- 验收标准 1 (退出码 0, 失败 0, 未放宽原有断言): 满足. `node test/cachecheck.mjs` 退出码 0, 通过 97 / 失败 0; `prevClear` 的 `removed === seedFiles`, `freed === seedBytes + 30 + 999`, `prevDir === ''` 与磁盘删除断言全部保留且未改期望值; 新增 3 条 `ok` 调用, 删除 0 条原有断言. [实测 + 读码]
- 验收标准 2 (保留 `.meta`/`.tmp` 口径覆盖, 且对 "启动阶段已清掉的半成品不计入 prevClear" 有真实验证): 部分满足, 有阻断缺陷. 启动后种子 `.tmp` 已删的断言为真; `prevClear` 前写入的 `.tmp` 确实被 `prevClear` 计入 `freed` 并删除; 但 "不计入 prevFiles/prevBytes" 的新增断言 `c5b` 实际读到的是 `c5` 留下的 `prevStatCached` 30 秒记忆, 不是对 `lateTmp` 的现算. 独立探针显示, 即使删掉种子里的 7,000,000 字节真实缓存文件, 记忆窗口内的 GET 仍返回旧的 `prevFiles/prevBytes`. 见 D1. [实测 + 读码]
- 验收标准 3 (日志与 LOCALAPPDATA 隔离): 满足. 子进程环境新增 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 指向 `tmp` 下子目录; 运行前后真实 `logs/` 5 个文件长度与 mtime 完全一致, 未新增文件; `config/`, `public/app.css` 与真实 `local.token` 未被触碰; 临时目录已由 `finally` 清理. [实测 + 读码]
- 验收标准 4 (回归命令): 满足. `p0fix` 75/0, `p0-gate` 54/0, `p1lock` 52/0, `fwlint` 310 文件零全角, `runall --only=doc` 6/6, `git diff --check` 无输出, 全部退出码 0. [实测]
- 验收标准 5 (文档与实际一致): 基本满足. `CONFLICTS.md` 的 C-20 行与 `report.md` 的改动描述, 命令结果与真实一致; 但 `report.md` 与 C-20 对新增断言 "不计入 prevFiles/prevBytes" 的覆盖强度表述过强, 需随 D1 一并修正措辞. [读码 + 实测]
- 范围: `test/cachecheck.mjs` 相对 HEAD 只改夹具与子进程环境变量; `server.js` 哈希仍为基线 `C5778D6E...`; 既有 P0/P1 测试文件与 R0 快照哈希一致; `CONFLICTS.md` 只在文末追加 12 行, C-01 至 C-19 逐行未改, 17 个 `open` 项仍在; 暂存区为空, 未提交. [实测 + 读码]

## 2. 复核依据与读取顺序

已读: `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261216-02/brief.md`, `docs/work/T-20261216-02/report.md`, `docs/work/T-20261216-01/verdict.md` (含 4.1 节与 O2), `docs/work/T-20261216-01/manager-close.md`. `docs/work/T-20261216-02/status.md` 当前不存在 (任务约定由 lead 维护). 旧注释与历史资料只作线索, 结论以当前源码, 实际运行结果与磁盘为准.

## 3. 验收标准 1 与 2: `test/cachecheck.mjs` 改动复核

### 3.1 diff 范围 [实测 + 读码]

`git diff --numstat -- test/cachecheck.mjs`: `18 3`. `git diff -U0` 的改动只有三处:

1. 子进程 `env` 新增 `LANSHELF_LOG_DIR: path.join(tmp, 'logs')` 与 `LOCALAPPDATA: path.join(tmp, 'localappdata')` (加 1 行注释).
2. 在 `c5` 断言之后, `prevClear` 之前: 新增启动后种子 `.tmp` 不存在断言; 新增 `lateTmp = play/a1/<40hex('8')>.mp4.777.666.tmp`, 写入 999 字节; 新增 `c5b` GET 与 "prevClear 前的半成品 .tmp 不计入 prevFiles/prevBytes" 断言; 原 `freed` 说明注释更新并移到新位置.
3. `prevClear` 之后新增 `!fs.existsSync(lateTmp)` 断言.

无其他改动: 种子 `CACHE_SEED`, `WANT`, `seedFiles`, `seedBytes`, `freedAll = seedBytes + 30 + 999`, 原有 `removed`/`freed`/`prevDir` 断言, `scope` 拆分, `prevMove`, 空登记自动清等段落均未动. `ok(` 调用次数 HEAD 75 (含 `ok` 定义行) -> 当前 78, 净增 3, 无删除. [实测]

### 3.2 夹具是否真正修正了与 P0-4 启动清理的不匹配 [读码 + 实测]

- 根因复核: 种子 `play\a1\<40hex('7')>.mp4.999.888.tmp` 在服务启动前写入; `server.js` `main()` 在 `server.listen` 前执行 `sweepCacheTmps({ all: true })`, 其中 `wipe(path.join(root, PLAY_CACHE_SUB), (n) => CACHE_PLAY_TMP_RE.test(n))` 无年龄限制地删除所有匹配 `^[0-9a-f]{40}\.mp4\.\d+\.\d+\.tmp$` 的半成品. 独立探针 (临时目录镜像 `cachecheck` 种子与启动顺序) 在首个 HTTP 成功后立即检查: 种子 `.tmp` 已不存在 (`exists after startup: false`), 而 7 个真实缓存文件与 3 个 `.meta` 保留. 原失败期望 `seedBytes + 30 + 999` 与实际 `seedBytes + 30` 差 999 字节, 与 verifier-03 结论一致. [实测]
- 修正是否对症: 新夹具没有删改 P0-4 行为, 也没有降低 `freed` 期望, 而是在服务已启动, 启动清理已完成之后, 通过临时目录直接写入一个合法的 play 半成品 `lateTmp` (999 字节), 使 `prevClear` 的 `clearCache(pdir, 'all')` 仍有真实 `.tmp` 可统计. 原 `freed === seedBytes + 30 + 999` 与 `removed === seedFiles` 继续成立, 口径未被放宽. [读码 + 实测]
- 新增断言 `!fs.existsSync(seed .tmp)` 在 `c5` 之后检查; 此时服务早已完成启动清理并处理了多轮 HTTP 请求, 因此它证明的是 "启动清理后种子 `.tmp` 不在盘上", 不是 "首次 HTTP 前已被删". 首次 HTTP 前的时序仍由 `test/p0fix.mjs` P0-4 覆盖, 本套件不承担该职责. 该断言与 C-20 的描述 "启动后种子 .tmp 已删" 一致. [读码 + 实测]

### 3.3 新增断言的实际校验强度: `c5b` 被 30 秒记忆掩盖 [实测 + 读码]

读码:

- `prevStatCached(dir)` (`server.js` 约 5380-5391 行): 若 `prevStatMemo` 存在且 `root === dir` 且 `now - at < 30000`, 直接返回记忆值, 不重新扫描目录. `invalidatePrevStat()` 只在 `prevMove` 收尾 (约 1785 行), `setDir` (约 11174 行), `prevClear` (约 11199 行), GET 空登记自动清 (约 12087 行) 调用.
- `GET /api/thumbcache` (约 12059-12077 行): `prevFiles/prevBytes` 来自 `prevStatCached(pv)`, 不是 `cacheStat(pv)` 现算.
- `test/cachecheck.mjs` 流程: `setDir target` -> `c3` GET (此时记忆以默认目录为 root 建立); `prevForget` -> `c4` GET (命中记忆); `setDir ''` 与 `setDir target` 两次调用各自使记忆失效; `c5` GET 现算并重新写入记忆 (`prevFiles = seedFiles`, `prevBytes = seedBytes`). 紧接着测试直接写 `lateTmp`, 然后 `c5b` GET. 两次 `setDir` 之后到 `c5b` 之间没有 `invalidatePrevStat()` 调用, 且间隔远小于 30 秒. 因此 `c5b` 必然命中 `c5` 留下的记忆. [读码]

独立探针实测 (真实 `server.js`, 系统临时目录, 随机临时端口, 独立 `LANSHELF_DATA/LANSHELF_CACHE/LANSHELF_LOG_DIR/LOCALAPPDATA`; 探针脚本放在 `%TEMP%\vf04-20261216\`, 结束后临时目录已删除, 子进程已退出):

- 探针 A (`probe-memo.mjs`): 种一个 7,000,000 字节 play mp4 -> `setDir target` -> GET 得到 `prevFiles=1, prevBytes=7000000` (记忆建立) -> 在默认缓存目录写入 999 字节 late `.tmp` -> GET 仍 `1/7000000` -> 直接在磁盘删除该 mp4 -> GET 仍 `1/7000000` (文件已不存在, 数字未变, 证明是记忆而非现算) -> 再走 `setDir ''` + `setDir target` 使记忆失效 -> GET 变为 `prevFiles=0, prevBytes=0` 且 `prevDir` 被自动清空. [实测]
- 探针 B (`probe-mirror.mjs`): 完全镜像 `cachecheck` 的种子与 `c3/c4/c5` 流程. `c5` 得 `prevFiles=7, prevBytes=7015500`. 写 `lateTmp` 后 `c5b` 得同样 `7/7015500`, 断言表面通过. 随后在磁盘删除 7,000,000 字节的种子 play mp4, 记忆窗口内再 GET 仍报 `7/7015500` (真实缓存已只剩 6 个文件 15,500 字节). 再执行 `setDir ''` + `setDir target` 使记忆失效, GET 才现算出 `prevFiles=6, prevBytes=15500`; 此时 `lateTmp` 仍在盘上, 说明即使现算, 它也正确地不计入 `prevFiles/prevBytes`. 随后 `prevClear` 返回 `removed=6, freed=16529` (`15500 + 30 meta + 999 tmp`), `lateTmp` 被删除. [实测]

结论:

- `c5b` 断言中 `prevFiles === seedFiles && prevBytes === seedBytes` 在 `lateTmp` 写入后仍成立, 但原因是它读的是 `c5` 时已算好的旧值; 即使 `cacheStat`/`prevStatCached` 对 play 半成品的过滤逻辑被改坏 (把 `.tmp` 计入 `prevFiles/prevBytes`), 只要 `c5` 时记忆已写入, `c5b` 仍会通过. 因此该断言没有真正校验 "prevClear 前写入的 `.tmp` 不计入 prevFiles/prevBytes" 这一验收标准 2 明确要求的口径, 属于结构性盲区, 不是措辞问题. [推断, 由上述读码与实测支撑]
- `prevClear` 的两条断言 (`removed === seedFiles`, `freed === seedBytes + 30 + 999`) 与 `!fs.existsSync(lateTmp)` 是真实有效的: `prevClear` 调用 `clearCache(pdir, 'all')` 现算并删除 `lateTmp`, `removedTmp` 不计入 `removed` 而字节计入 `freed`, 探针 B 的 `removed=6, freed=16529` 与测试内的 7 个缓存文件版本同构. [实测 + 读码]
- 因此验收标准 2 只得到部分满足: `.tmp` 被 `prevClear` 删除并计入 `freed` 的覆盖是真实的; "不计入 prevFiles/prevBytes" 的覆盖名存实亡.

### 3.4 是否只改夹具与环境变量, 未改产品代码 [实测]

- `git diff -U0 -- test/cachecheck.mjs` 只有上述三处, 全部在测试文件内; 未触及 `ROOT` 下任何产品文件.
- `server.js` SHA-256 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, 与 brief 基线一致.
- `test/p0fix.mjs` `DF8051BA...`, `test/p0-gate.mjs` `8C0E9419...`, `test/trimplan.mjs` `DD28D9FB...` 均与 `backup/rollback-T-20261216-01/` 快照哈希一致; `test/p1lock.mjs` `EAC725F5...` 与 verifier-03 修订后哈希一致; `test/runall.mjs` `E6FA37F0...` 与 verifier-03 记录一致, 相对 R0 快照只多 P1-1 的 2 行, 不含本任务改动. `public/app.css` 与 `public/index.html` 未被修改. [实测]

## 4. 验收标准 3: 日志与 LOCALAPPDATA 隔离

### 4.1 读码 [读码]

- `test/cachecheck.mjs` 子进程 `env`: `PORT`, `LANSHELF_DATA: tmp/data`, `LANSHELF_CACHE: tmp/cache`, `LANSHELF_LOG_DIR: tmp/logs`, `LOCALAPPDATA: tmp/localappdata`, `BROWSE_ROOT: tmp`. `tmp` 由 `fs.mkdtempSync(path.join(os.tmpdir(), 'fb-cachecheck-'))` 创建.
- `server.js`: `LOG_DIR = process.env.LANSHELF_LOG_DIR ? path.resolve(...) : path.join(BASE_DIR, 'logs')`; `ADMIN_AUDIT_FILE = path.join(LOG_DIR, 'admin-audit.log')`; `DIAG_FILE = path.join(LOG_DIR, 'server.diag.log')`; `LOCAL_APP_DATA = process.env.LOCALAPPDATA || ...`; `TOKEN_DIR = LOCAL_APP_DATA ? path.join(LOCAL_APP_DATA, 'LanShelf') : BASE_DIR`; `TOKEN_FILE = path.join(TOKEN_DIR, 'local.token')`; `ensureLocalToken()` 在 `main()` 中启动时调用. 因此设置这两个环境变量后, 该子实例的审计日志, 诊断日志与本机令牌都落在 `tmp` 下, 不读写真实 `logs/`, 真实 `%LOCALAPPDATA%\LanShelf\local.token` 或仓库 `config/`.
- `server.js` 的 `TOKEN_DIR`/`LOG_DIR` 常量在模块加载时按进程环境求值, 测试的 `spawn` 为独立子进程并传入覆盖值, 生效无歧义. [读码]

### 4.2 实测 [实测]

运行 `node test/cachecheck.mjs` 前后对真实 `logs/` 做快照 (`Get-ChildItem -Force logs | Name|Length|LastWriteTimeUtc`):

| 文件 | 长度 | mtime (UTC) | 运行后 |
| --- | --- | --- | --- |
| `admin-audit.log` | 18212 | 2026-12-15T18:06:59.1923279Z | 不变 |
| `server.diag.log` | 173377 | 2026-12-15T02:08:26.9103100Z | 不变 |
| `server.err.log` | 0 | 2026-12-15T02:08:33.0859056Z | 不变 |
| `server.out.log` | 4719 | 2026-12-15T02:10:37.5795284Z | 不变 |
| `tray.log` | 131826 | 2026-12-15T02:08:34.2199869Z | 不变 |

- 运行前后快照字符串逐字节比较 `logsUnchanged: True`; 文件数仍为 5, 无新增文件, 无 `.1` 轮转文件.
- `config/` 8 个文件长度与 mtime 前后一致; `%LOCALAPPDATA%\LanShelf\local.token` mtime 前后均为 2026-10-21T01:01:01.3542237Z; `public/app.css` mtime 前后均为 2026-12-14T17:15:03.6480000Z (测试第 175/183 行临时改 mtime 后还原, 未留痕).
- 运行 `p0fix`, `p0-gate`, `p1lock`, `fwlint`, `runall --only=doc` 后再次比较真实 `logs/`, 仍完全不变.
- 临时目录: 运行前 `%TEMP%` 下仅有一个 `fb-cachecheck-HPB1pb` (创建时间 2026-12-10 09:35:19 UTC, mtime 2026-12-10 09:35:20 UTC), 为历史遗留; 运行后仍只有这一个, 本次运行产生的 `fb-cachecheck-<随机>` 未残留. 测试 `finally` 中 `stop(); fs.rmSync(tmp, { recursive: true, force: true })`, 与实测一致. [实测 + 读码]
- 进程: 运行后 `node.exe` 仅剩 PID 10724 (LanShelf 服务, 启动时间 2026-12-15 10:08:33, 早于本次验收) 与 16420; 无本次测试残留子进程. 运行前后端口 8799 未被长期占用 (测试子进程在 `finally` 被 `child.kill()`). [实测]

## 5. 验收标准 4: 指定命令实际结果 [实测]

环境: `node --version` `v26.15.0`, Windows, 工作目录 `E:\LanShelf`, 时间 2026-12-16 02:43 至 02:46 +08:00.

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node test/cachecheck.mjs` | `cachecheck: 通过 97 条, 失败 0 条`; 耗时约 1.16s; 复跑仍 97/0 | 0 |
| `node test/p0fix.mjs` | `75 通过 / 0 失败` (OK 75, XX 0); 耗时约 31.5s; 含 P0-4 "旧 15 秒延迟点之后启动后的新半成品仍完整保留" 通过 | 0 |
| `node test/p0-gate.mjs` | `54 通过 / 0 失败` (OK 54, XX 0); 耗时约 10.0s | 0 |
| `node test/p1lock.mjs` | `52 通过 / 0 失败` (OK 52, XX 0); 耗时约 28.4s; T1 至 T8 全部出现 | 0 |
| `node test/fwlint.mjs` | `[ok] fwlint 310 文件, 零全角`; 复跑相同 | 0 |
| `node test/runall.mjs --only=doc` | commentlint 违规 5 处 (基线 32), fwlint 310 文件零全角, versionlint 1.10.1, themelint 10 项一致, partlint 3 项通过, changeloglint 4 项通过; `SUMMARY 6/6 通过, 总耗时 4.2s` | 0 |
| `git diff --check` | 无输出 | 0 |

- `cachecheck` 输出中与本任务相关的断言均显示通过: `启动阶段遗留的半成品 .tmp 已被 P0-4 启动清理删除`, `prevClear 前的半成品 .tmp 不计入 prevFiles/prevBytes`, `prevClear 删掉 7 个`, `prevClear 报出腾出的字节(含 .meta 与 .tmp)`, `prevClear 把 prevClear 前写入的半成品 .tmp 一并删掉`, `prevClear 之后登记也清了`. 这些 "通过" 的实际校验强度见 3.3 节. [实测]
- `p0fix`, `p0-gate`, `p1lock` 自身均使用临时 `LANSHELF_DATA/LANSHELF_CACHE/LANSHELF_LOG_DIR/LOCALAPPDATA` (读码确认), 运行后 `%TEMP%` 下无 `lanshelf-p0*` 或 `lanshelf-p1lock*` 残留目录, 仓库根无 `.p1lock-rel-*` 或 `.write-test.*` 残留, 真实 `logs/` 不变. [实测 + 读码]
- `runall --only=doc` 在 `%TEMP%\lanshelf-check\` 写入运行日志, 属既有 runall 行为, 不在本任务范围. [实测]

## 6. 验收标准 5: 文档与实际一致性及范围核对

### 6.1 `CONFLICTS.md` C-20 与 `report.md` [读码 + 实测]

- `CONFLICTS.md` 相对 R0 快照 (`backup/rollback-T-20261216-01/docs__current__CONFLICTS.md`) 只追加 12 行: P1-1 记录 (verifier-03 已复核, 未改) 与 `## 测试夹具记录 (T-20261216-02)` 标题, 表头与 C-20 一行. C-01 至 C-19 共 19 行与 R0 快照逐行一致 (`first 19 C rows identical: True`); 17 个 `open` 项 (C-01 至 C-12, C-14 至 C-18) 状态未动, C-13 `verified`, C-19 `fixed`, C-20 `fixed`. [实测]
- C-20 的 "问题" 列与 "验证" 列和实际一致: 999 字节 `.tmp` 在启动前写入被 P0-4 删除; 原期望 `seedBytes + 30 + 999` 实得 `seedBytes + 30`; `node test/cachecheck.mjs` 97 通过 / 0 失败, 运行前后真实 `logs/` 文件长度与 mtime 不变. "处置" 列所列改动 (在 `prevClear` 前写入 999 字节 `.tmp`, 新增两条断言, 子进程环境新增临时 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`, 产品代码未改) 与 diff 一致; 仅对新增断言覆盖强度的表述过强, 见 D1. [读码 + 实测]
- `report.md` 的修改文件清单, 根因, 实际改动 1 至 4 条, 检查结果数字 (97/0, p0fix 75/0, p0gate 54/0, p1lock 52/0, fwlint 309 为员工运行时数字, runall doc 6/6, git diff --check 0) 与实测一致; 未发现伪造通过或数字不符. `%TEMP%\fb-cachecheck-HPB1pb` 为 2026-12-10 历史遗留的说明与实测一致. [读码 + 实测]
- 不一致点: C-20 的 "处置" 列与 `report.md` 第 23 行称新增断言验证 "`prevClear` 前写入的 `.tmp` 不计入 `prevFiles/prevBytes` 但被 `prevClear` 删除". 实际 "不计入 prevFiles/prevBytes" 未被该断言独立验证 (见 D1); "被 prevClear 删除" 与 `freed` 计入是真实的. 修订时应将措辞改为准确描述, 或随测试修订后更新为新的真实验证方式. [读码 + 实测]

### 6.2 允许范围与未提交状态 [实测]

- `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为空, 暂存区无内容; 未提交. [实测]
- 本任务新增/修改且可归属的文件: `test/cachecheck.mjs` (M, 18+/3-), `docs/current/CONFLICTS.md` (M, 相对 R0 只 +12 行, 本任务部分为 C-20 标题/表头/一行), `docs/work/T-20261216-02/brief.md` 与 `report.md` (未跟踪, 任务文档; `brief.md` mtime 02:42:33 由 lead 更新, `report.md` 02:42:43 由员工更新, 均在允许范围). `status.md` 与 `verdict.md` (本文件) 亦在允许目录内. [实测]
- 工作区其余改动 (AGENTS.md, CHANGELOG.md, 历史归档文档, `server.js`, `test/runall.mjs`, `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/p1lock.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/README.md`, 其他任务文档) 经哈希或 mtime 核对均属 T-20261215-01, T-20261215-02, T-20261216-01 或更早的既有改动, 不是本任务引入. `docs/current/ARCHITECTURE.md` 哈希 `68470004...` 与 verifier-03 记录一致, 未被本任务修改. [实测]
- 未发现本任务修改产品代码, 配置, 真实缓存或真实日志; 未执行任何 git 写操作. [实测]

## 7. 发现的问题

### D1 [需修订, 阻断] 新增断言 `c5b` 实际被 `prevStatCached` 的 30 秒记忆掩盖, 未真正校验 "prevClear 前写入的 .tmp 不计入 prevFiles/prevBytes"

- 位置: `test/cachecheck.mjs` 第 278-282 行 (新 `lateTmp` 写入与 `c5b` 断言); 对应 `report.md` 第 23 行, `docs/current/CONFLICTS.md` C-20 行 "处置" 列的表述.
- 事实: `c5` GET 已使 `prevStatCached` 以默认缓存目录为 root 写入记忆 (`prevFiles = seedFiles`, `prevBytes = seedBytes`). 测试随后直接写 `lateTmp` 并立即 `GET /api/thumbcache` 得 `c5b`. 从 `c5` 到 `c5b` 没有任何 `invalidatePrevStat()` 触发 (只有 `setDir`/`prevClear`/`prevMove` 收尾/空登记自动清会清记忆), 且间隔远小于 30 秒, 所以 `c5b` 直接返回 `c5` 的记忆值, 不重新扫描目录. 探针 B 在 `c5b` 之后删除了 7,000,000 字节的真实 play mp4, 记忆窗口内 GET 仍返回 `prevFiles=7, prevBytes=7015500`; 走 `setDir` 失效后才现算出 `prevFiles=6, prevBytes=15500`. 这说明 `c5b` 断言无法发现 `prevStat`/`cacheStat` 将 play `.tmp` 误计入 `prevFiles/prevBytes` 的回归. [实测 + 读码]
- 影响: 验收标准 2 明确要求保留 "prevClear 前写入的 `.tmp` 不计入 prevFiles/prevBytes" 的覆盖; 当前新增断言只证明 "写入 `.tmp` 后记忆值不变", 不证明 "服务端统计口径排除 `.tmp`". 作为回归测试存在结构性盲区, 且 `report.md` 与 C-20 对此覆盖强度的描述超过实际. 这是本任务唯一阻断项; 不影响产品代码与 P0-4 行为, 也不影响原有 94 条断言的通过. [读码 + 实测]
- 要求修订 (仅测试夹具与文档, 不改产品代码):
  1. 在 `lateTmp` 写入后, `c5b` GET 之前, 使 `prevStatCached` 记忆失效, 例如执行一次 `setDir` 切走再切回 (`await postJson('/api/thumbcache', { action: 'setDir', dir: '' }); await postJson('/api/thumbcache', { action: 'setDir', dir: target });`), 与 `server.js` `setDir` 分支调用 `invalidatePrevStat()` 的语义一致; 这样 `c5b` 才是现算. 注意该操作会让 `prevDir` 重新登记为默认目录 (`before`), 断言 `c5b.prevDir === before && c5b.prevFiles === seedFiles && c5b.prevBytes === seedBytes` 仍成立; 已在探针 B 中验证失效后现算得到 `prevFiles=6, prevBytes=15500` (那是先删了 mp4 的对照; 不删 mp4 时, 现算会得 `prevFiles=seedFiles, prevBytes=seedBytes`, 且 `lateTmp` 在盘上). [实测 + 推断]
  2. 为证明 `c5b` 不是记忆值, 建议在修订后的测试里保留一个可观测的判别: 例如在写入 `lateTmp` 后先删掉 `lateTmp` 或改动一个真实缓存文件再恢复, 或在测试注释中写明 `c5b` 前必须触发 `invalidatePrevStat` 的原因 (基于 `server.js` `setDir`/`prevStatCached` 行为); 不强制要求新增额外断言, 但要求 `c5b` 读取的是失效后的现算结果. 修订后 `prevClear` 的 `removed`/`freed` 期望不应改变 (`removed === seedFiles`, `freed === seedBytes + 30 + 999`), 因为 `lateTmp` 仍由 `prevClear` 删除并计入 `freed`. [读码 + 实测]
  3. 同步修正 `report.md` 第 23 行与 `CONFLICTS.md` C-20 "处置" 列: 写明 `c5b` 前通过 `setDir` 使 `prevStatCached` 失效后现算验证 `.tmp` 不计入 `prevFiles/prevBytes`, 并记录修订后的实测结果 (通过/失败条数, 退出码, 真实 `logs/` 不变). 若员工认为产品侧 `GET /api/thumbcache` 在 30 秒记忆内不感知外部直接写入 `.tmp` 属于预期行为, 可在报告中说明, 但不属于本任务修改范围; 本任务只需让测试断言真正校验口径. [读码]
  4. 修订后复跑 `node test/cachecheck.mjs`, `node test/fwlint.mjs`, `node test/runall.mjs --only=doc`, `git diff --check`, 并确认 `server.js` 哈希仍为 `C5778D6E...`, 真实 `logs/` 不变, 临时目录清理. [读码]

### 观察项 (不阻断, 不计入缺陷)

- O1 `report.md` 第 36 行记录 `fwlint 309 文件`, 本验收运行时为 310 文件. 差异来自 T-02 文档或 T-01 结论落盘后文件数变化, 不是缺陷; 本结论写入后会再 +1, 见第 9 节写后复跑. [实测]
- O2 历史遗留 `%TEMP%\fb-cachecheck-HPB1pb` (2026-12-10) 与本任务无关, 本次未删除, 以免超出只读范围. 本验收的探针目录 `%TEMP%\vf04-20261216\` 已在结束后删除. [实测]
- O3 `GET /api/thumbcache` 的 `prevStatCached` 30 秒记忆不感知绕过 API 的外部文件变化, 是既有产品行为, 不在本任务范围; 仅在 D1 中作为测试设计依据说明. [读码 + 实测]
- O4 `test/cachecheck.mjs` 仍使用固定端口 8799 (既有行为, 本次未改); 本验收运行时该端口空闲且运行后无残留监听. 不在本任务范围. [实测]

## 8. 要求与复核方式

1. 员工只修改 `test/cachecheck.mjs` 的夹具与断言 (D1 第 1, 2 条), 同步更新 `docs/work/T-20261216-02/report.md` 与 `docs/current/CONFLICTS.md` 的 C-20 行 (D1 第 3 条); 不修改 `server.js` 或任何产品代码, 不改 `prevClear` 的 `removed`/`freed` 期望值, 不删除或放宽任何原有断言.
2. 修订后复跑第 5 节全部命令并记录实际退出码与结果; 确认真实 `logs/` 长度与 mtime 不变, 无新增文件, 无残留临时目录与子进程.
3. 提交修订后的 `test/cachecheck.mjs`, `report.md`, `CONFLICTS.md` 给 verifier-04 复核. 复核重点: `lateTmp` 写入后, `c5b` GET 之前存在 `invalidatePrevStat` 的触发 (如 `setDir` 往返), `c5b` 得到现算的 `prevFiles === seedFiles && prevBytes === seedBytes`, `prevClear` 仍返回 `removed === seedFiles`, `freed === seedBytes + 30 + 999`, 且 `lateTmp` 被删. 文档描述与实际一致.

## 9. 写后复跑 [实测]

写入本结论后复跑 (2026-12-16 02:51 +08:00):

- `node test/fwlint.mjs`: `[ok] fwlint 311 文件, 零全角`, 退出码 0 (较写入前 310 多 1 个文件即本 `verdict.md`).
- `node test/runall.mjs --only=doc`: commentlint 违规 5 处 (基线 32), fwlint 311 文件零全角, versionlint 1.10.1, themelint 10 项一致, partlint 3 项通过, changeloglint 4 项通过; `SUMMARY 6/6 通过, 总耗时 4.2s`, 退出码 0.
- `git diff --check`: 无输出, 退出码 0.
- 复跑后 `server.js` SHA-256 仍为 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, `test/cachecheck.mjs` 仍为 `1018D6F6...`, `docs/current/CONFLICTS.md` 仍为 `9A68049D...`, 未被本验收修改. 本验收写入的文件仅 `docs/work/T-20261216-02/verdict.md`; 探针目录 `%TEMP%\vf04-20261216\` 已删除; 除既有 PID 10724 与 16420 外无残留 node 进程; `%TEMP%` 下仅剩 2026-12-10 的历史 `fb-cachecheck-HPB1pb`. [实测]

首轮最终结论: [RETURN] 退回. 复核人 verifier-04, 复核时间 2026-12-16 02:49 +08:00. 阻断缺陷 D1 关闭前不接受本任务; 修订范围仅限测试夹具断言与任务文档, 产品实现无需改动.

## 10. 修订后复核 (verifier-04, 2026-12-16 02:54 +08:00) [实测 + 读码]

### 10.1 结论

[PASS] 接受. 首轮阻断缺陷 D1 已按第 8 节要求修订并复核关闭, 未发现新的阻断缺陷. 修订只涉及 `test/cachecheck.mjs` 的测试夹具与断言, 以及 `report.md`, `CONFLICTS.md` C-20 行的文档表述; 产品实现, 既有 P0/P1 测试与契约行为未变.

### 10.2 当前文件状态 [实测]

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为空, 未提交.
- `server.js` SHA-256 仍 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, 779495 字节, mtime 仍 2026-12-16 01:57:39.855, 未改.
- `test/cachecheck.mjs` SHA-256 由首轮 `1018D6F6...` 变为 `8AF58EC4B40970ED7A4A6D7629F371561C5CD6FD35F46A215456D83F7CD27191`, 32147 字节, mtime 2026-12-16 02:50:53.084; `git diff --numstat` 由 `18 3` 变为 `33 3` (相对 HEAD).
- `test/p0fix.mjs` `DF8051BA...`, `test/p0-gate.mjs` `8C0E9419...`, `test/trimplan.mjs` `DD28D9FB...` 与 R0 快照一致; `test/p1lock.mjs` `EAC725F5...`, `test/runall.mjs` `E6FA37F0...` 与 verifier-03 记录一致; `public/app.css` `2D839899...`, `public/index.html` `46892749...` 未变. 既有 P0/P1 测试与产品代码未被本轮修订触碰. [实测]
- `docs/work/T-20261216-02/report.md` 4987 字节, mtime 02:51:06.937; `docs/current/CONFLICTS.md` 12214 字节, mtime 02:51:10.610. [实测]

### 10.3 `test/cachecheck.mjs` 修订内容核对 [读码 + 实测]

`git diff -U0 -- test/cachecheck.mjs` 相对 HEAD 仍是三处, 均只涉及测试夹具与子进程环境变量:

1. 子进程 `env` 新增 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 指向 `tmp` 子目录 (与首轮相同, 未改).
2. 在 `c5` 断言与 `prevClear` 之间新增 4 条 `ok` 调用 (首轮为 3 条):
   - 种子 `.tmp` 已被 P0-4 启动清理删除 (与首轮相同).
   - 新 `c5probe`: 读取并备份 `seedPlay` (`play\a1\<40hex('6')>.mp4`, 7,000,000 字节), `fs.rmSync(seedPlay)` 删除, 然后 `await postJson('/api/thumbcache', { action: 'setDir', dir: '' })` 与 `await postJson('/api/thumbcache', { action: 'setDir', dir: target })` 往返, `jget('/api/thumbcache')`, 断言 `c5probe.prevDir === before && c5probe.prevFiles === seedFiles - 1 && c5probe.prevBytes === seedBytes - 7000000` (即 6 / 15500).
   - `fs.writeFileSync(seedPlay, seedPlayBytes)` 恢复, 再次 `setDir ''` + `setDir target` 往返, `jget('/api/thumbcache')`, 断言 `c5b.prevDir === before && c5b.prevFiles === seedFiles && c5b.prevBytes === seedBytes` (即 7 / 7015500).
   - `!fs.existsSync(lateTmp)` (与首轮相同).
3. 原 `freed` 说明注释更新, 并新增第 280-283 行注释写明 `prevStatCached` 30 秒记忆与判别原因.

核对要点:

- 种子 `CACHE_SEED`, `WANT`, `seedFiles`, `seedBytes`, `freedAll = seedBytes + 30 + 999`, 原有 `removed`/`freed`/`prevDir` 断言与其余段落未动. `ok(` 出现次数 HEAD 75 (含 `ok` 定义行) -> 当前 79, 净增 4, 无删除. `prevClear` 的 `removed === seedFiles`, `freed === seedBytes + 30 + 999`, `prevDir === ''` 与磁盘删除断言全部保留且未改期望值. [实测 + 读码]
- 记忆失效是否真实发生: `server.js` `setDir` 分支在 `setThumbsCfg` 后调用 `invalidatePrevStat()` (`server.js` 约 11172-11174 行); 每次 `setDir ''` 与 `setDir target` 都会执行. 测试在 `c5probe` GET 之前与 `c5b` GET 之前各做一次往返, 且 `c5probe` 删除 `seedPlay` 后现算得到 `prevFiles = seedFiles - 1 = 6`, `prevBytes = seedBytes - 7000000 = 15500`, 与首轮独立探针 B 的结果 (`prevFiles=6, prevBytes=15500`) 一致. 这说明 `c5probe` 读到的不是 `c5` 的记忆值 (记忆值是 7/7015500), 即记忆确实已失效. [读码 + 实测]
- `c5b` 是否真正校验 `.tmp` 不计入: `c5probe` 的 GET 会以 `before` 为 root 重新写入记忆, 值为 6/15500. 恢复 `seedPlay` 后, 测试再次 `setDir` 往返使记忆失效, 然后 `c5b` GET 现算, 得到 7/7015500. 此时 `lateTmp` (999 字节, `<40hex('8')>.mp4.777.666.tmp`) 已写入且未被删除, 若 `prevStat`/`cacheStat` 把 play `.tmp` 计入 `prevFiles/prevBytes`, 现算结果会是 8 个 / 7,015,500 + 999 = 7,016,499 字节, 断言会失败; 实际得到 7/7015500, 说明 `.tmp` 既未被计入 `prevFiles/prevBytes`, 也未被计入 `prevBytes`. 断言现在依赖的是失效后的现算结果, 不再被 `c5` 的旧记忆掩盖. [读码 + 推断, 由实测输出 7/7015500 支撑]
- 文件备份与恢复是否安全: `seedPlayBytes = fs.readFileSync(seedPlay)` 读取 7,000,000 字节到内存, `fs.rmSync` 删除后由 `fs.writeFileSync(seedPlay, seedPlayBytes)` 恢复. 该文件位于 `tmp/cache/.thumbcache/play/a1/` 下, 是测试自己创建的临时种子, 不涉及真实缓存或真实 config; 恢复后字节与大小不变. 若中途异常, `finally` 删除整个 `tmp`, 不影响真实目录. 实测恢复后 `prevClear` 仍能删到 7 个文件与 3 个 `.meta` 并报 `freed = 7016529`, 证明恢复有效. [读码 + 实测]
- `c5probe` 与 `c5b` 的 `setDir` 往返返回值未逐一断言状态码; 若往返失败, `prevStatCached` 不会失效, `c5probe` 断言会因读到旧记忆 7/7015500 而失败, 因此该断言同时隐式校验了往返生效. 不构成缺陷. [读码]

### 10.4 文档同步核对 [读码 + 实测]

- `docs/current/CONFLICTS.md` C-20 行: "处置" 列已写明在 `prevClear` 前写入 999 字节 `.tmp`; 新增 "启动后种子 `.tmp` 已删", "删去大 play 文件并经 `setDir` 往返使 `prevStatCached` 30 秒记忆失效后 `prevFiles/prevBytes` 现算变小 (判别非记忆值)", "恢复后再次失效记忆现算, `prevClear` 前 `.tmp` 不计入 `prevFiles/prevBytes`" 与 "`prevClear` 前 `.tmp` 被删除" 断言; 子进程环境新增临时 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`; 产品代码未改. "验证" 列改为 `node test/cachecheck.mjs (98 通过 / 0 失败, 运行前后真实 logs/ 文件长度与 mtime 不变); p0fix, p0-gate, p1lock 复跑通过`. 与实际一致. [读码 + 实测]
- `CONFLICTS.md` 相对 R0 快照 (`backup/rollback-T-20261216-01/docs__current__CONFLICTS.md`) 仍是 R0 全文为精确前缀加 12 行追加 (`R0 is exact prefix of current: True`); C-01 至 C-19 逐行未改, 17 个 `open` 项仍在 (C-13 verified, C-19 fixed, C-20 fixed). [实测]
- `docs/work/T-20261216-02/report.md`: 实际改动 1 至 4 条已同步 (四条断言, 可观测判别, 恢复后现算, `prevClear` 删除 `.tmp`); 检查结果写 `cachecheck 98 通过 / 0 失败, 复跑仍 98/0`, 关键断言输出, `logsUnchanged=True`, `server.js` 哈希 `C5778D6E...`; 新增 "首轮验收退回修订 (verifier-04)" 小节记录 D1 与修订 (97 -> 98, 产品代码未改, `removed/freed` 期望未改). 与实际一致, 首轮指出的覆盖强度表述过强问题已随修订消除. [读码 + 实测]
- 未发现文档仍有超出实际的断言; `report.md` 第 38 行 "fwlint 309 文件" 为员工运行时数字, 本验收运行时为 311 文件 (见观察项 O1), 非缺陷. [实测]

### 10.5 修订后实际执行的命令与结果 [实测]

环境: `node --version` `v26.15.0`, Windows, 工作目录 `E:\LanShelf`, 时间 2026-12-16 02:51 至 02:53 +08:00.

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node test/cachecheck.mjs` (第 1 次) | `cachecheck: 通过 98 条, 失败 0 条`; 耗时约 1.17s | 0 |
| `node test/cachecheck.mjs` (复跑) | `cachecheck: 通过 98 条, 失败 0 条` | 0 |
| `node test/p0fix.mjs` | `75 通过 / 0 失败`; 耗时约 31.5s; 含 P0-4 "旧 15 秒延迟点之后启动后的新半成品仍完整保留" OK | 0 |
| `node test/p0-gate.mjs` | `54 通过 / 0 失败`; 耗时约 10.0s | 0 |
| `node test/p1lock.mjs` | `52 通过 / 0 失败`; 耗时约 28.3s | 0 |
| `node test/fwlint.mjs` | `[ok] fwlint 311 文件, 零全角` | 0 |
| `node test/runall.mjs --only=doc` | commentlint 违规 5 处 (基线 32), fwlint 311 文件零全角, versionlint 1.10.1, themelint 10 项一致, partlint 3 项通过, changeloglint 4 项通过; `SUMMARY 6/6 通过, 总耗时 4.2s` | 0 |
| `git diff --check` | 无输出 | 0 |

`cachecheck` 修订后关键断言输出 (两次运行一致; 原输出每行前缀为测试脚本打印的勾号, 此处以 `[OK]` 代记):

```text
[OK] 启动阶段遗留的半成品 .tmp 已被 P0-4 启动清理删除
[OK] 判别: 删去大 play 文件并失效记忆后 prevFiles/prevBytes 现算变小 (非记忆值)
[OK] prevClear 前的半成品 .tmp 不计入 prevFiles/prevBytes (记忆失效后现算)
[OK] prevClear 删掉 7 个
[OK] prevClear 报出腾出的字节(含 .meta 与 .tmp)
[OK] prevClear 把 prevClear 前写入的半成品 .tmp 一并删掉
[OK] prevClear 之后登记也清了
cachecheck: 通过 98 条, 失败 0 条
```

- 说明: 本轮我复跑了 `p0fix`, `p0-gate`, `p1lock`, 三支均通过 (员工报告称本轮未重跑, 以本复核实测为准). [实测]
- 日志隔离复测: `cachecheck` 两次运行前后真实 `logs/` 5 个文件快照逐字节一致 (`logsUnchanged: True`): `admin-audit.log` 18212 / 2026-12-15T18:06:59.1923279Z, `server.diag.log` 173377 / 2026-12-15T02:08:26.9103100Z, `server.err.log` 0 / 2026-12-15T02:08:33.0859056Z, `server.out.log` 4719 / 2026-12-15T02:10:37.5795284Z, `tray.log` 131826 / 2026-12-15T02:08:34.2199869Z; 无新增文件. `config/` 8 文件长度与 mtime 不变 (`config unchanged: True`); 真实 `local.token` mtime 仍 2026-10-21T01:01:01.3542237Z; `public/app.css` mtime 仍 2026-12-14T17:15:03.6480000Z (测试临时改 mtime 后还原). 运行 `p0fix`, `p0-gate`, `p1lock`, `fwlint`, `runall --only=doc` 后再次比较真实 `logs/`, 仍不变. [实测]
- 临时目录与进程: `%TEMP%` 下 `fb-cachecheck-*` 运行前后均只有历史 `fb-cachecheck-HPB1pb` (创建 2026-12-10T09:35:19Z, mtime 2026-12-10T09:35:20Z); 本次产生的临时目录未残留. `%TEMP%` 下无 `lanshelf-p0*` 或 `lanshelf-p1lock*` 残留; 仓库根无 `.p1lock-rel-*` 或 `.write-test.*` 残留; `node.exe` 仅剩 PID 10724 与 16420. [实测]

### 10.6 范围与最终判定 [实测 + 读码]

- 修订后 `test/cachecheck.mjs` 相对 HEAD 仍只改测试夹具与子进程环境变量, 无产品代码改动; `server.js` 与既有 P0/P1 测试哈希未变; `CONFLICTS.md` 仅追加并更新 C-20 行, C-01 至 C-19 未改; `report.md` 与 `CONFLICTS.md` 描述与实际一致; 未提交, 暂存区为空.
- D1 关闭: 首轮要求的三点 (失效记忆后现算 `c5b`, 可观测判别非记忆值, 文档同步) 均已落实并实测通过.
- 最终结论: [PASS] 接受. 复核人 verifier-04, 修订后复核时间 2026-12-16 02:54 +08:00. 无未关闭缺陷, 无要求员工进一步修订事项. 管理者可据此关闭 T-20261216-02. 既有 `prevStatCached` 30 秒记忆不感知绕过 API 的外部文件变化 (首轮 O3) 属既有产品行为, 未改, 不在本任务范围.

### 10.7 写后复跑 [实测]

更新本结论后复跑 (2026-12-16 02:53 +08:00):

- `node test/fwlint.mjs`: `[ok] fwlint 311 文件, 零全角`, 退出码 0.
- `node test/runall.mjs --only=doc`: commentlint 违规 5 处 (基线 32), fwlint 311 文件零全角, versionlint/themelint/partlint/changeloglint 通过; `SUMMARY 6/6 通过, 总耗时 4.2s`, 退出码 0.
- `git diff --check`: 无输出, 退出码 0.
- 复跑后 `server.js` SHA-256 仍 `C5778D6E...`, `test/cachecheck.mjs` 仍 `8AF58EC4...`, `docs/current/CONFLICTS.md` 仍 `905DB76B...`; 本验收写入的文件仅 `docs/work/T-20261216-02/verdict.md`. 本复核临时目录 `%TEMP%\vf04-r2\` 已删除; 仅既有 PID 10724 与 16420 存活; `%TEMP%` 下仅剩历史 `fb-cachecheck-HPB1pb`. [实测]
