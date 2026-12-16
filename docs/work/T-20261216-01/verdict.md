# T-20261216-01 验收结论

结论: [PASS] 接受 (修订后复核通过; 首轮 [RETURN] 的 D1, D2, D3 均已修订并复核, 产品实现, 测试与契约行为无需改动)

复核人: verifier-03
复核时间: 2026-12-16 02:36 +08:00 (首轮); 2026-12-16 02:39 +08:00 (修订后复核)
复核对象: E:\LanShelf, HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 未提交工作区
角色: 独立只读验收. 除本文件外未主动修改产品, 测试, 契约或配置; 未执行 git add/commit/push; 未触碰 PID 10724 与 16420. 运行既有 `test/cachecheck.mjs` 时该测试自身向真实 `logs/admin-audit.log` 追加了审计行, 见观察项 O2.

## 1. 结论摘要

- Phase R0 的 7 份快照与 MANIFEST 哈希全部一致; 以 R0 快照为起点, 五个 P0 反向补丁可独立应用, 依次全撤后与 `HEAD:server.js` 逐字节一致; `rollback-P1-1.patch` 以 `-R` 作用于当前 `server.js` 得到 R0 快照哈希. [实测]
- Phase P1-1 的锁实现, 取锁时机, 路径归一, 拒绝路径, 正常退出释放, 强杀释放, 并发互斥和异常拒绝启动均与 brief 验收标准 5 至 12 相符; 指定测试命令全部通过. [实测]
- 首轮退回原因仅为文档缺陷 D1, D2 及措辞不精确 D3. 员工已修订文档, 产品代码, 既有测试和备份均未改; 修订后复核确认 D1, D2, D3 全部关闭, 最终结论为 [PASS] 接受. 详见第 11 节.

## 2. Phase R0 复核 [实测]

### 2.1 快照与 MANIFEST

`MANIFEST.json`: `head=31a868ac8de8fe072814944dac3ad7edd1f47d76`, `generatedAt=2026-12-16 01:53:45 +08:00`. 逐文件 `Get-FileHash -Algorithm SHA256` 与 `Get-Item.Length` 结果:

| 原路径 | 快照文件 | 字节 | 快照哈希与 MANIFEST 一致 | 当前工作区与快照一致 |
| --- | --- | --- | --- | --- |
| `server.js` | `server.js` | 774249 | yes | no (当前 `C5778D6E...`, 含 P1-1) |
| `test/runall.mjs` | `test__runall.mjs` | 45702 | yes | no (仅新增 `p1lock` 登记) |
| `test/trimplan.mjs` | `test__trimplan.mjs` | 11121 | yes | yes |
| `test/p0fix.mjs` | `test__p0fix.mjs` | 31332 | yes | yes |
| `test/p0-gate.mjs` | `test__p0-gate.mjs` | 23006 | yes | yes |
| `docs/current/ARCHITECTURE.md` | `docs__current__ARCHITECTURE.md` | 6667 | yes | no (仅第 8 节新增一条) |
| `docs/current/CONFLICTS.md` | `docs__current__CONFLICTS.md` | 10288 | yes | no (仅追加 P1-1 记录) |

`HEAD:server.js` SHA-256: `9EF36A5A5474F5674F7F76B0A019E2D9C68E27F42ED62505F27AD118E41D0A78`, 769157 字节. R0 快照 `server.js` SHA-256: `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA`. 当前工作区 `server.js` SHA-256: `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, 779495 字节. 与 `rollback.md` 表格和 `brief.md` 基线哈希一致.

### 2.2 补丁演练 (只在系统临时目录副本)

起点: `backup/rollback-T-20261216-01/server.js` (R0 快照). 所有 `git apply` 退出码 0, `node --check` 退出码 0, 输出为空.

| 操作 | 结果哈希 | 字节 |
| --- | --- | --- |
| 仅 P0-1 | `BE2BD90DF2CD45F325A3C4EE868C0D4AD20BA267C5C51CD00D11936B238523E5` | 771778 |
| 仅 P0-2 | `8DF0F258AAADAFADC786D671A5EB9B7B61ADD1483D4D201008B037838451167A` | 773253 |
| 仅 P0-3 | `DB7209C4DD3016C91F85F73826A24E90EB64E3AEDE684939DAB4834F1658ADE5` | 772932 |
| 仅 P0-4 | `5A958A37EEDF3A548A3BBD3893760DCA7B92D58067039FA1A0C7AA5F605C39F6` | 774355 |
| 仅 P0-5 | `128D957945DCF2B251B568DEF6383764B7F153CD88B3CD2FD8D94FE5E226281F` | 773835 |
| P0-1 至 P0-5 依次 | `9EF36A5A5474F5674F7F76B0A019E2D9C68E27F42ED62505F27AD118E41D0A78` | 769157 |
| P0-5 至 P0-1 逆序 | `9EF36A5A5474F5674F7F76B0A019E2D9C68E27F42ED62505F27AD118E41D0A78` | 769157 |

- 五项全撤结果与 `git show HEAD:server.js` 做逐字节比较: 长度均为 769157, 字节差异数 0, `git diff` 为空. 单项产物哈希与 `rollback.md` 2.2 和 3 节记录的哈希前缀一致. [实测]
- 当前 `server.js` 副本执行 `git apply -R rollback-P1-1.patch`: 退出 0, 结果 `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA`, 774249 字节, 等于 R0 快照; `node --check` 退出 0. [实测]
- 以 R0 快照正向应用 `rollback-P1-1.patch`: 退出 0, 结果 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, 779495 字节, 等于当前工作区 `server.js`. 说明当前相对 R0 的差异恰为 P1-1. [实测]
- 按 `rollback.md` 2.1 节代码块字面执行, 即复制当前 `E:\LanShelf\server.js` 后依次应用 P0-1 至 P0-5: 五个补丁均退出 0, 最终哈希 `E3D11EE9ED3A2EEF7C4F2ED482A7FE5A840DBEBAE69389C44F0A76C3B1BB19EB`, 774403 字节; 它既不是 HEAD 也不是 R0 快照. 再对该产物执行 P1-1 `-R` 才得到 HEAD 哈希. 详见 D1. [实测]
- 演练全部在 `%TEMP%\vf03-*` 副本进行, 结束后已删除; 真实工作区 `server.js` 演练前后哈希不变. [实测]

## 3. Phase P1-1 读码核对 [读码]

- `server.js:27` 新增 `const net = require('net');`. `server.js:116-117` 定义 `INSTANCE_LOCK_PREFIX = 'lanshelf-data-lock-'` 与模块级 `instanceLock`.
- `canonicalDataDirKey` (`server.js:120-126`): `fs.realpathSync.native(dir)`, 去尾部分隔符, 空值回退根路径, Windows 下 `toLowerCase()`. 实测展开 junction, symlink 目录和 8.3 短名, 大小写与尾部分隔符归一. [实测]
- `instanceLockPipeName` (`server.js:128-133`): 规范化键的 SHA-256 取前 40 位十六进制; Windows 为 `\\.\pipe\lanshelf-data-lock-<40hex>`, Linux 为 `\0` 前缀抽象套接字, 其他平台为临时目录 socket 文件. [读码]
- `probeInstanceLockHolder` (`server.js:136-152`): 只读取一行 `pid=<数字>`, 500ms 超时, 失败返回空串, 只用于拒绝日志. 实测正常持有者只回 `pid=<pid>`, 探测后持有者仍服务. [实测]
- `acquireInstanceLock` (`server.js:155-209`): 先 `mkdirSync(dir,{recursive:true})`, 再解析真实路径; `net.createServer` 在锁管道上 `listen`; `EADDRINUSE`/`EEXIST` 归为 `ELOCKED`, 其他错误归为 `ELOCKFAIL`; 成功后 `unref()` 并返回 `{canonical,pipe,server}`. [读码]
- `main()` (`server.js:13769-13785`): 第一条可执行语句即 `instanceLock = await acquireInstanceLock(DATA_DIR)` (`server.js:13772`). 失败时 `ELOCKED` 写 `拒绝启动: 数据目录 ... 已有另一个 LanShelf 实例在运行 (pid=...); 同一数据目录只允许一个服务实例`, 其他错误写 `拒绝启动: 实例锁创建失败, 无法确认数据目录独占: ...`, 追加 `diag('instance-lock refused code=...')` 后 `process.exit(1)`. 成功后才注册 `exit` 钩子关闭锁监听 (`server.js:13785`). [读码]
- 取锁之后的顺序: `fs.mkdirSync(DATA_DIR)` (`13788`), `ensureCacheRoot()` (`13797`), 默认配置写入 (`13800-13842`), `ensureLocalToken()` (`13843`), 启动清理 `sweepCacheTmps({ all: true })` 与 `sweepSubOrphans()` (`13856-13857`), `server.listen(PORT, HOST, ...)` (`13862`). 锁在写配置/缓存, 启动清理与监听之前取得. [读码]
- 正常退出: `/api/shutdown` (`server.js:10908-10920`) 经 `beginShutdown` (`13650-13700`) 执行 `process.exit(0)`; `exit` 钩子关闭锁监听, 内核回收管道. 强杀同样由内核回收. [读码 + 实测]
- 文档一致性: `ARCHITECTURE.md:89` 与 `CONFLICTS.md:61-65` 的 P1-1 描述与实现和实测总体一致, 仅 D3 措辞不精确. [读码]

## 4. 实际执行的命令与结果

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node test/p1lock.mjs` | T1 至 T8 全部 OK, `52 通过 / 0 失败`; 复跑仍 `52 通过 / 0 失败` | 0 |
| `node test/runall.mjs --only=p1lock` | `[ok] p1lock 52 通过 / 0 失败`, `SUMMARY 1/1 通过, 总耗时 28.5s` | 0 |
| `node test/p0fix.mjs` | `75 通过 / 0 失败` | 0 |
| `node test/p0-gate.mjs` | `54 通过 / 0 失败` | 0 |
| `node test/trimplan.mjs` | `51 通过 / 0 失败` | 0 |
| `node test/fwlint.mjs` | `[ok] fwlint 306 文件, 零全角` | 0 |
| `node test/runall.mjs --only=doc` | commentlint 违规 5 处 (基线 32), fwlint 306 文件零全角, versionlint/themelint/partlint/changeloglint 通过, `SUMMARY 6/6 通过, 总耗时 4.2s` | 0 |
| `git diff --check` | 无输出 | 0 |
| `node test/cachecheck.mjs` (观察项) | `cachecheck: 通过 93 条, 失败 1 条`; 失败项 `prevClear 报出腾出的字节(含 .meta 与 .tmp)` 实得 `7015530` | 1 |
| `node test/admit.mjs` (附加) | `21 通过 / 0 失败` | 0 |
| `node test/capcheck.mjs` (附加) | `通过 26 / 失败 0` | 0 |
| `node test/shutdowncheck.mjs` (附加) | `通过 46 条, 失败 0 条` | 0 |

`node --version`: `v26.15.0`. 说明: `fwlint` 306 文件是写入本结论前的数字; 写入本文件后已复跑, 见第 10 节.

### 4.1 `cachecheck` 既有失败定位 [实测]

- `test/cachecheck.mjs:234` 的 `seedBytes = 6000 + 9000 + 500 + 7000000 = 7015500`; `test/cachecheck.mjs:271` 的期望是 `seedBytes + 30 + 999 = 7016529`. 实际响应 `{"removed":7,"freed":7015530,"prevDir":""}`. 实际等于 `seedBytes + 30`, 与期望相差 999 字节, 不是 1 字节. [实测]
- 独立临时目录复现: 种子中 `play\a1\7777...mp4.999.888.tmp` (999 字节) 在服务启动阶段被 P0-4 的 `sweepCacheTmps({ all: true })` 删除, 因而 HTTP 流程执行 `prevClear` 前该文件已不在磁盘; `prevClear` 删除了 7 个缓存文件与 3 个 `.meta`, 共 `7015530` 字节. `search.idx` 与 `search.idx.meta` 保留. [实测 + 读码]
- 结论: 该失败是既有 `cachecheck` 夹具与 T-20261215-02 P0-4 启动清理行为不匹配, 与 P1-1 实例锁无关, 不阻断本任务. `report.md` 对该项的数字和归因有误, 见 D2.

## 5. 独立探针 [实测]

所有探针用真实 `server.js` 子进程, 系统临时目录, 随机临时端口和独立 `LANSHELF_DATA/LANSHELF_CACHE/LANSHELF_LOG_DIR/LOCALAPPDATA`, 结束后清理临时目录与子进程. 探针文件本身放在 `%TEMP%\vf03-*`, 未写入仓库.

### 5.1 同 DATA_DIR 异端口与哨兵

- 首实例可服务, `/api/list?dir=` 与 `/api/config` 均 200. 第二实例使用不同空闲 PORT 启动: 退出码 1, 日志含 `拒绝启动: 数据目录 ... 已有另一个 LanShelf 实例在运行 (pid=<首实例pid>); 同一数据目录只允许一个服务实例`, 不含启动成功日志, 第二端口无响应.
- 第二实例启动前对 `DATA_DIR` (folders.json, thumbs.json, users.json, theme.json, covers.json, search.json), `CACHE_ROOT` (play .tmp, jpg .tmp, subs 孤儿 json), `LOCALAPPDATA` 做字节级 SHA-256 快照; 第二实例被拒后逐项完全一致. `server.out.log` 与 `server.err.log` 未变化, `server.diag.log` 只追加一行 `instance-lock refused code=ELOCKED`.
- 被拒后首实例继续存活, `/api/list` 200, `/api/config` 200. 拒绝日志不含本机令牌, 不含锁管道名. 首实例经 `/api/shutdown` 返回 200 `{"ok":true}`, 退出码 0.

### 5.2 路径变体

首实例以 `...\Data` 启动后, 以下第二实例全部退出码 1 且日志为 `拒绝启动`:

- 全小写 `...\data`; 单个与双个尾部分隔符; 正斜杠; 正反斜杠混合并全大写; 含 `.` 与 `sub\..` 的路径; 相对路径 `p2\Data` (子进程 cwd 为临时父目录); Windows 8.3 短路径 `...\VF03-P~1\p2\Data`; junction `...\junctionData`; 目录符号链接 `...\symlinkData`; `...\DATA` 与 `...\Data`.
- 提取 `canonicalDataDirKey` 与 `instanceLockPipeName` 在临时目录做单元探测: 9 种拼写变体得到 1 个唯一管道名; 另一真实目录得到不同管道名; 管道名后缀等于规范化键 SHA-256 的前 40 位十六进制. 首实例在所有变体被拒后仍存活并 200.

### 5.3 不同 DATA_DIR, 共享 CACHE_ROOT

两个实例使用不同 `DATA_DIR` 与同一临时 `LANSHELF_CACHE`, 各自随机 PORT, 均成功启动且 `/api/config` 200. 这与文档承诺一致: 只保证同一解析 `DATA_DIR`, 不承诺仅共享 `CACHE_ROOT` 的跨目录互斥.

### 5.4 正常退出, 强杀与重新取锁

- `/api/shutdown` 返回 200 `{"ok":true}`, 实例退出码 0; 新实例立即取得同一 `DATA_DIR` 锁并 200 服务.
- 对存活实例执行 `SIGKILL`: `exit` 回调为 `code=null, signal=SIGKILL`; 不删任何文件, 新实例立即启动并 200 服务. 删除并重建 `DATA_DIR` 后新实例同样可取得锁.
- 压力复测: 顺序 20 次, 4 并发 worker x 10 轮 = 40 次, 带哨兵全流程 12 次, 以及多组定向测试, 均为 shutdown 200 后约 10ms 内 `code=0, signal=null`. 仅首轮探针出现 1 次未退出而由探针 SIGKILL 兜底, 见观察项 O1.

### 5.5 并发争抢

- 4 个与 8 个真实进程同时使用同一 `DATA_DIR`, 各自不同临时 PORT: 存活实例恰好 1 个, 其余全部退出码 1 且日志含 `拒绝启动`; 存活者 `/api/config` 200, 失败者均无启动成功日志.

### 5.6 锁机制异常

- 普通 `net` 服务占住按规范键算出的同名管道 (非 LanShelf): 服务退出码 1, 日志 `拒绝启动: ... 已有另一个 LanShelf 实例在运行` (未报 pid), 未写 `thumbs.json/theme.json/local.token`, 未监听. 说明占用类异常保守拒绝启动. [实测]
- `NODE_OPTIONS=--require` 预加载脚本仅让锁管道 `listen` 触发 `EACCES`: 退出码 1, 日志 `拒绝启动: 实例锁创建失败, 无法确认数据目录独占: 实例锁创建失败: injected lock failure`, 未写配置, 未监听. [实测]
- `LANSHELF_DATA` 指向已存在的普通文件: `acquireInstanceLock` 的 `mkdirSync` 失败, 退出码 1, 日志 `拒绝启动: 实例锁创建失败, 无法确认数据目录独占: 无法创建数据目录: EEXIST ...`, 未监听. [实测]
- 管道探测只返回 `pid=<实际pid>`; 探测后持有者仍正常服务. [实测]

### 5.7 探针自身修正说明

首轮探针有 4 条断言失败来自探针写法而非产品: 两条哨兵断言在首实例已初始化后才取快照, 误把首实例自身生成的 `local.token` 与默认配置算作第二实例写入; `cmd /c for %I` 引号写法导致 8.3 短名发现失败; 首实例清理用 `stop()` 回退 SIGKILL (O1). 修正为第二实例启动前取字节级快照, 用 `cmd /d /s /c` 取短名, 并单独记录 shutdown 响应后, 对应检查全部通过. 这些失败不计入产品缺陷.

## 6. 范围与完整性核对

- `server.js` 当前内容等于 R0 快照正向应用 `rollback-P1-1.patch` 的结果 (哈希相同). R0 之后的增量只包含 `net` 依赖, 锁实现, `main()` 取锁与 `exit` 钩子. [实测]
- `test/runall.mjs` 相对 R0 快照只新增两行: P1-1 注释与 `p1lock` 条目; 该条目 `base: false, groupOnly: true`, 未加入默认全量. [实测 + 读码]
- `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs` 当前哈希与 R0 快照完全一致, 既有 P0 测试未被本任务改动. [实测]
- `docs/current/ARCHITECTURE.md` 相对快照只在第 8 节新增一条运行时互斥说明; `docs/current/CONFLICTS.md` 相对快照只追加 P1-1 标题, 表头和一行记录; C-01 至 C-19 内容未改. [实测]
- 仓库无 `src/instance-lock.js` (未创建可选文件). 既有 backup 目录 mtime 均早于本任务; 新增内容只在 `backup/rollback-T-20261216-01/`. `git diff --stat -- backup` 为空, 既有 backup 无 tracked 变更. [实测]
- `git rev-parse HEAD` 为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为空; 未提交. 工作区另有 T-01/T-02 既有的 AGENTS.md, CHANGELOG.md, 历史归档文档及 P0 修改, 不属于本任务新增范围. [实测]
- `status.md` 仍为 `planned`; 按任务约定由管理者在验收后维护. [读码]

## 7. 发现的问题

### D1 [需修订] `rollback.md` 的 P0 演练代码块仍以当前 `server.js` 为起点, 字面执行结果不是 HEAD

- 位置: `docs/work/T-20261216-01/rollback.md` 2.1 节代码块 (第 39-44 行) 与 2.2 节 (第 51-52 行). 2.1 节复制 `E:\LanShelf\server.js` 后依次应用 `rollback-P0-1..P0-5.patch`; 2.2 节称 "应用到当前 `server.js` 的临时副本: 结果 SHA-256 与 `HEAD:server.js` 相同". 3 节末尾第 77-78 行虽补充了 "以 R0 快照 `server.js` 为起点的逐项演练" 和 P1-1 补丁方向, 但没有修正 2.1 节可复制执行的命令和 2.2 节的起点表述.
- 实测后果: 当前 `server.js` 已含 P1-1. 按 2.1 节字面执行, 五个 P0 补丁均能应用, 但最终为 `E3D11EE9ED3A2EEF7C4F2ED482A7FE5A840DBEBAE69389C44F0A76C3B1BB19EB`, 774403 字节, 是 "HEAD + P1-1" 的混合产物, 不是 `HEAD:server.js` (`9EF36A5A...`, 769157 字节), 也不是 R0 快照 (`CD996EA9...`). 运维人员按文档操作会得到未验收的混合版本, 并误以为已回到 HEAD.
- 要求修订: 将 2.1 节代码块的源文件改为 `backup\rollback-T-20261216-01\server.js` (R0 快照), 并明确 P0 补丁的适用起点是 R0 快照; 说明若当前工作区已含 P1-1, 全撤 P0 前应先按 3 节将 P1-1 反向回 R0, 或直接从 R0 快照副本演练. 将 2.2 节 "当前 `server.js`" 改为 "R0 快照 `server.js` 的临时副本". 修订后重跑演练并记录哈希. 不需改产品代码或补丁.

### D2 [需修订] `report.md` 对 `cachecheck` 失败的算术和归因错误

- 位置: `docs/work/T-20261216-01/report.md` 第 81 行. 该行写 "期望 `freed = seedBytes + 30 + 999 = 7015529`, 实际收到 `7015530`, 差 1 字节" 及 "差异来源未在本次定位".
- 实际: `seedBytes = 7015500`; `seedBytes + 30 + 999 = 7016529`, 不是 7015529. 实际 `7015530 = seedBytes + 30`, 与期望相差 999 字节. 独立临时目录复现确认, 种子中的 `play\a1\<40hex>.mp4.999.888.tmp` (999 字节) 在启动阶段已被 P0-4 的 `sweepCacheTmps({ all: true })` 删除, `prevClear` 只统计到 7 个缓存文件与 3 个 `.meta` 的字节. 该失败属于 T-20261215-02 P0-4 启动清理与既有 `cachecheck` 夹具的预期不匹配, 不是 P1-1 引入, 也不是 1 字节舍入问题.
- 要求修订: 更正 `report.md` 的期望值, 差值 (999) 与根因说明. 不要修改既有 `test/cachecheck.mjs` 或产品清理行为来掩盖; 如需处理夹具, 由管理者另立任务.

### D3 [建议随 D1/D2 一并修订] `CONFLICTS.md` 对取锁时机的措辞不精确

- 位置: `docs/current/CONFLICTS.md` 第 65 行 P1-1 行称 `main()` "在创建数据目录, 写默认配置, `sweepCacheTmps({ all: true })`, `sweepSubOrphans()` 与 `server.listen(...)` 之前取锁".
- 实际: `acquireInstanceLock` (`server.js:156`) 在 `listen` 锁管道之前先执行 `fs.mkdirSync(dir, { recursive: true })` 创建数据目录, 再解析真实路径并取锁. 因此严格说锁不是在 "创建数据目录" 之前, 而是在写配置/缓存, 启动清理和监听之前; 创建空目录仅用于真实路径解析. 这不违反 brief 验收标准 5 至 8, 但文档措辞应与实现一致.
- 要求修订: 将该行改为 "在写入任何配置/缓存, 执行启动清理和监听端口之前取锁; 锁实现内部先确保数据目录存在以解析真实路径", 或等效准确表述. 同时 `ARCHITECTURE.md:89` 的 "在写任何配置/缓存, 执行启动清理和监听端口之前调用" 已是准确表述, 无需改动.

## 8. 观察项 (不阻断, 不计入缺陷)

- O1 shutdown 首轮探针异常: 独立探针首轮 P1 的清理函数在等待 9 秒后仍未观察到持有者退出, 由探针 SIGKILL 兜底 (`exited=true, code=null, signal=SIGKILL`). 该首轮探针未记录该次 shutdown HTTP 状态与服务器日志, 临时目录随后删除, 无法归因. 之后专门测试 shutdown 的 20 次顺序, 40 次并行, 12 次带哨兵全流程以及多组单次测试共 80 次以上, 全部返回 200 `{"ok":true}` 并在约 10ms 内 `code=0`; `test/p1lock.mjs` T4 与复跑也通过. 现有证据不足以认定与 P1-1 的 `exit` 钩子有关, 记录为不可复现观察项. 若后续再出现, 建议保留 `server.diag.log` 与 stdout 并单独排查.
- O2 既有 `test/cachecheck.mjs` 只设置临时 `LANSHELF_DATA` 与 `LANSHELF_CACHE`, 未设置 `LANSHELF_LOG_DIR`/`LOCALAPPDATA`; 验收运行该套件时其子实例向真实 `logs/admin-audit.log` 追加了审计行 (mtime 变为 2026-12-16 02:06:59). 这是既有测试隔离缺口 (类似 C-09), 不属于 P1-1; 本结论只如实记录副作用. 未使用真实 `config/` 或缓存做故障注入, 真实 `local.token` mtime 未变.
- O3 `test/p1lock.mjs` T7a 注释写 "锁资源被非本程序占位", 实际代码是用另一个真实 LanShelf 实例占位; 非本程序占位场景由本验收的独立探针覆盖并通过. 属于新测试注释与代码不完全对应, 不影响测试结果, 建议后续顺手澄清.

## 9. 要求与复核方式

1. 员工修订 D1, D2 及 D3 涉及的三处文档; 不修改产品代码, 测试, 契约行为或配置.
2. 修订后复跑 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc`, 确认退出 0; 在 `report.md` 更新 `cachecheck` 观察项的正确数字与根因.
3. 提交修订后的 `rollback.md`, `report.md`, `CONFLICTS.md` 给独立验收者复核; 复核重点是 2.1 节命令从 R0 快照起点执行得到 `HEAD:server.js` 哈希 `9EF36A5A...`, 以及文档措辞与 `acquireInstanceLock` 实际顺序一致.
4. 上述修订要求已在第 11 节复核关闭. 当前结论: [PASS] 接受.

## 10. 写后复跑 [实测]

写入本结论后复跑:

- `node test/fwlint.mjs`: `[ok] fwlint 307 文件, 零全角`, 退出码 0 (较写入前多 1 个文件即本 `verdict.md`).
- `node test/runall.mjs --only=doc`: commentlint 违规 5 处 (基线 32), fwlint 307 文件零全角, versionlint/themelint/partlint/changeloglint 通过, `SUMMARY 6/6 通过, 总耗时 4.2s`, 退出码 0.
- `git diff --check`: 无输出, 退出码 0.

复跑后 `git status` 中本任务新增/修改文件仍只有 `server.js`, `test/runall.mjs`, `test/p1lock.mjs`, `backup/rollback-T-20261216-01/` 与 `docs/work/T-20261216-01/` (含本结论); 未暂存, 未提交. 未残留 `vf03-*` 临时目录或探针子进程; 仅既有 PID 10724 与 16420 存活.

## 11. 修订后复核 (verifier-03, 2026-12-16 02:39 +08:00) [实测 + 读码]

### 11.1 结论

[PASS] 接受. 首轮 D1, D2, D3 均已按第 9 节要求修订到位, 未发现新的阻断缺陷. 修订只涉及任务文档与 `test/p1lock.mjs` 一处注释, 产品实现, 既有测试逻辑与契约行为未变.

### 11.2 D1 复核: `rollback.md`

- 2.1 节第 38 行已明确 P0-1 至 P0-5 反向补丁的适用起点是 R0 快照 `backup/rollback-T-20261216-01/server.js` (`CD996EA9...`), 不是当前工作区 `server.js`; 并说明直接对当前文件依次应用会得到 "HEAD + P1-1" 混合产物, 需先按第 3 节反向 P1-1 或直接使用快照副本.
- 2.1 节代码块第 44 行已改为 `Copy-Item -LiteralPath E:\LanShelf\backup\rollback-T-20261216-01\server.js -Destination (Join-Path $tmp 'server.js')`, 第 46 行注明五项依次应用后得到 `HEAD:server.js`.
- 2.2 节第 54 行已改为 "五项补丁依次应用到 R0 快照 `server.js` 的临时副本", 结果哈希 `9EF36A5A...`, 769157 字节, 与 HEAD 逐字节一致; 第 55-56 行单项结果与真实工作区哈希描述同步.
- 按修订后 2.1 节字面重新演练 (临时目录副本, 起点为 R0 快照, 依次 `git apply rollback-P0-1..P0-5.patch`): 最终 SHA-256 `9EF36A5A5474F5674F7F76B0A019E2D9C68E27F42ED62505F27AD118E41D0A78`, 769157 字节, `node --check` 退出 0, 等于 `HEAD:server.js`. 演练目录已删除. D1 关闭.

### 11.3 D2 复核: `report.md`

- 第 81 行已更正为 `seedBytes = 6000 + 9000 + 500 + 7000000 = 7015500`, 期望 `seedBytes + 30 + 999 = 7016529`, 实际 `freed = 7015530 = seedBytes + 30`, 相差 999 字节, 不是 1 字节.
- 同段已写明根因: 种子 `play\a1\<40hex>.mp4.999.888.tmp` (999 字节) 在服务启动阶段被 T-20261215-02 P0-4 的 `sweepCacheTmps({ all: true })` 删除, 所以 `prevClear` 只统计到 7 个缓存文件与 3 个 `.meta`; 属于既有 `cachecheck` 夹具预期与 P0-4 启动清理行为不匹配, 与 P1-1 实例锁无关, 未改该测试或产品清理行为.
- 第 82 行已记录 `cachecheck` 未设置 `LANSHELF_LOG_DIR`/`LOCALAPPDATA` 导致向真实 `logs/admin-audit.log` 追加审计行的既有隔离缺口; 第83 行已记录 T7a 注释澄清. D2 关闭.

### 11.4 D3 复核: `CONFLICTS.md` 与 `ARCHITECTURE.md`

- `docs/current/CONFLICTS.md` 第 65 行 P1-1 记录已改为 `main()` "在写入任何配置/缓存, 执行启动清理和监听端口之前取锁 (锁实现内部先确保数据目录存在以解析真实路径), 失败 `process.exit(1)`; `exit` 钩子关闭锁监听", 与 `server.js:155-209` 和 `main()` 实际顺序一致.
- 与 R0 快照比较, `CONFLICTS.md` 相对快照仍只追加 P1-1 标题, 表头和一行记录, C-01 至 C-19 未改; `ARCHITECTURE.md` 哈希仍为 `684700047BDD17BEBB6790D604D508CFC78A478A7F14995E587FDAD460AF50FB`, 与首轮一致, 未改. D3 关闭.

### 11.5 范围与回归确认

- `server.js` SHA-256 仍为 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`; `test/runall.mjs` 仍为 `E6FA37F00EE8798983B413F9E231AF1352417997DA067966A3115F97BD511FDF`; `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs` 仍与 R0 快照哈希一致; 备份目录各文件长度与 mtime 均未变. 产品代码与既有测试未改.
- `test/p1lock.mjs` 哈希由 `36E0EF07A27E0FCE68AA666B54834B3EDF75C11ACF5BF84396CE2498671BEF80` 变为 `EAC725F546F4DB1FFEC6BA85708F4D98F531988344D5A3778683BDC7DFC80D30`; 差异仅为 T7a 注释 (第 333-334 行), 测试逻辑未变. 复跑 `node test/p1lock.mjs` 仍为 `52 通过 / 0 失败`, 退出码 0.
- `node test/fwlint.mjs`: `[ok] fwlint 307 文件, 零全角`, 退出码 0 (更新本结论后复跑结果见 11.6).
- `node test/runall.mjs --only=doc`: `SUMMARY 6/6 通过`, commentlint 违规 5 处 (基线 32), 退出码 0 (更新本结论前总耗时 4.2s, 写后复跑 4.3s).
- `git diff --check`: 无输出, 退出码 0. HEAD 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 暂存区为空, 未提交. 仅既有 PID 10724 与 16420 存活, 无残留临时目录或探针进程.
- 说明: `report.md` 第 20-29 行 R0 阶段记录中的 "当前 `server.js`" 指 R0 时点的工作区 (当时尚未叠加 P1-1), 作为历史记录与时间顺序一致; 第 86-90 行已记录退回与修订, 不作为新缺陷.

### 11.6 写后复跑

更新本结论后复跑:

- `node test/fwlint.mjs`: `[ok] fwlint 307 文件, 零全角`, 退出码 0.
- `node test/runall.mjs --only=doc`: commentlint 违规 5 处 (基线 32), fwlint 307 文件零全角, versionlint/themelint/partlint/changeloglint 通过, `SUMMARY 6/6 通过, 总耗时 4.3s`, 退出码 0.
- `git diff --check`: 无输出, 退出码 0.

最终结论: [PASS] 接受. 复核人 verifier-03, 修订后复核时间 2026-12-16 02:39 +08:00 (写后复跑约 02:40). 无未关闭缺陷, 无要求员工进一步修订事项. 管理者可据此关闭 T-20261216-01; 既有 `cachecheck` 夹具与 P0-4 的预期不匹配, 以及其日志隔离缺口, 由管理者另行决定是否立项.
