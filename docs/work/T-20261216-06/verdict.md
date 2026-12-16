# T-20261216-06 独立验收结论

结论: [PASS] 接受

复核人: verifier-08

复核时间: 2026-12-16 04:15 至 04:30 +08:00 (UTC 2026-12-15T20:15Z 起)

复核对象: T-20261216-06 测试夹具与隔离修复 (工作目录 E:\LanShelf, HEAD 31a868ac8de8fe072814944dac3ad7edd1f47d76, 未暂存, 未提交).

## 1. 结论摘要

- 接受. 任务包验收标准 1 至 5 全部满足: 三份测试只改夹具 env 与第 9 节第二实例的数据目录, 既有断言与用例未改; 全部要求的命令实测通过; 真实 `logs/admin-audit.log` 内容, 长度, mtime 与哈希全程未变, 真实 `config/` 8 文件未变; 产品代码与 P1-1 锁行为未被本任务改动; 改动范围在允许清单内; 未提交.
- 独立探针 [实测]: 同 DATA 异端口第二实例仍被 P1-1 锁拒绝, 不同 DATA 异端口可共存; 临时 `LANSHELF_LOG_DIR` 下产生了本次探针 POST 的审计行, 临时 `LOCALAPPDATA` 下产生了本机令牌, 真实目录未受影响. 最终版本 32 通过 / 0 失败.
- 真实 `logs/server.out.log` 在复核期间持续增长: 长度 104593 (mtime 2026-12-15T20:10:16.0099471Z) -> 105881 (mtime 2026-12-15T20:24:16.2192649Z). 逐行核对新增内容全部是原有 PID 16420 每 30 秒一次的 `GET 200 /api/stats` 轮询行, 不是测试或探针写入. 其余 4 个真实日志长度与 mtime 全程不变, `admin-audit.log` SHA-256 始终为 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`.
- 发现 2 项非阻断文档观察: D1 为 `CONFLICTS.md` C-21 验证栏对 `server.out.log` 与 fwlint 文件数的表述不够精确; D2 为本任务目录缺 `status.md`. 二者均不涉及产品代码或测试缺陷, 不阻断接受, 建议管理者结案时处理.

## 2. 复核依据

- [读码] `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261216-06/brief.md`, `report.md`, `docs/work/T-20261216-05/verdict.md` (D1 至 D4), `docs/work/T-20261216-05/manager-close.md` (后续事项), `backup/rollback-T-20261216-06/MANIFEST.json`, `real-logs-before.txt`.
- [读码] `test/transcodecheck.mjs` 全文, `test/admit.mjs` 全文, `test/refusecard.mjs` 全文; `server.js` 的 `DATA_DIR`, `acquireInstanceLock`, `canonicalDataDirKey`, `instanceLockPipeName`, `probeInstanceLockHolder`, `LOG_DIR`, `diag`, `log`, `adminAudit`, `ensureLocalToken`, `main`, `/api/thumbcache` 与 `/api/shutdown` 路由段; `test/fwlint.mjs`, `test/runall.mjs` 相关段.
- [实测] 差异基准为 `backup/rollback-T-20261216-06/` 的 6 份快照 (由 `MANIFEST.json` 记录字节数与 SHA-256, 6 份全部匹配); 对 `test/transcodecheck.mjs`, `test/admit.mjs`, `test/refusecard.mjs`, `docs/current/CONFLICTS.md` 逐一执行 `git diff --no-index`; 对 `test/admit.mjs` 另执行 `git diff HEAD`.
- [实测] 所有测试与探针的外层环境均设置 `LANSHELF_LOG_DIR=%TEMP%\v08-accept-20261216\env\logs` 与 `LOCALAPPDATA=%TEMP%\v08-accept-20261216\env\localappdata`; 探针子进程另行设置各自的临时 `LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, `BROWSE_ROOT`, 并在 spawn 前校验这些路径全部位于 `%TEMP%\v08-accept-20261216` 之下.
- [实测] 工具版本: node v26.15.0, ffmpeg 9.0.2-full_build, ffprobe 9.0.2-full_build. 未登录任何账号, 未写任何调试账号凭据; 探针只读取自己临时 `LOCALAPPDATA` 下的本机令牌, 真实用户令牌只查了属性.

## 3. 验收标准逐项核对

### 3.1 标准 1: transcodecheck 夹具修复 [读码] + [实测]

- `git diff --no-index backup/rollback-T-20261216-06/test__transcodecheck.mjs test/transcodecheck.mjs` 只有三处改动:
  1. 新增 `const LOGS = path.join(tmp, 'logs')` (当前第 48 行).
  2. `startServer` 的 env 增加 `LANSHELF_LOG_DIR: LOGS` (当前第 262 行).
  3. 第 9 节 `bare` 改用独立临时目录: `const DATA2 = path.join(tmp, 'data-bare')`, `fs.mkdirSync(DATA2, { recursive: true })`, `fs.copyFileSync(path.join(DATA, 'thumbs.json'), path.join(DATA2, 'thumbs.json'))`; `bare` env 的 `LANSHELF_DATA` 由 `DATA` 改为 `DATA2`, 并增加 `LANSHELF_LOG_DIR: LOGS` (当前第 579 至 594 行).
- `DATA/thumbs.json` 由 `makeFixtures` 写入 `{"transcoder":"software"}` (当前第 134 行), 在首实例启动前已存在; 第 9 节复制该文件到 `DATA2/thumbs.json`, 保留 `transcoder:software` 等夹具设置. `folders.json` 由 `bare` 的 `BROWSE_ROOT: MEDIA` 自动生成, 不依赖首实例的数据目录.
- 除上述夹具初始化外, 差异中没有断言, 用例, 测试素材, 预期文案或计数口径的增删改; 失败判定与退出码逻辑未变.
- 首实例与 `bare` 仍同时在两个不同端口运行, 但使用不同 `LANSHELF_DATA` (DATA 与 DATA2); `bare` 仍以受限 PATH 启动, 继续真实验证无 ffmpeg 行为.
- [实测] `node test/transcodecheck.mjs` 退出码 0, 耗时约 54 秒, 输出 `transcodecheck: 通过 131 条, 失败 0 条`; 第 9 节 6 条全部通过: `/api/config` 报 `remux:false`, 状态接口说明需要 ffmpeg, 未落任何缓存, 阻塞式 `/api/play` 返回 501, `.mkv` 头读时长通过, `.avi` 头读时长通过. 首实例未受影响, 第 10 至 16 节继续通过.
- 观察 (非缺陷): 首实例与 `bare` 仍共享 `LANSHELF_CACHE: CACHE`, `LOCALAPPDATA: LAPPDATA`, `LANSHELF_LOG_DIR: LOGS`; 这是原夹具的共享方式, 本次只按 P1-1 的承诺范围分离 `LANSHELF_DATA`. 第 9 节只做只读状态与拒绝路径, 实测通过; 两实例共享缓存目录的并发不在 P1-1 承诺范围内, 见 `ARCHITECTURE.md` 第 8 节.

### 3.2 标准 2: admit 与 refusecard 的隔离 [读码] + [实测]

- `test/admit.mjs` 相对快照 `backup/rollback-T-20261216-06/test__admit.mjs`: 只在子进程 env 增加注释与两行 `LANSHELF_LOG_DIR: path.join(OUT, 'logs')`, `LOCALAPPDATA: path.join(OUT, 'localappdata')` (当前第 184 至 186 行). `OUT` 为 `path.join(os.tmpdir(), 'lanshelf-admit')`; env 在 `...process.env` 之后展开, 因此外层环境不能覆盖这两个隔离值; `finally` 在 kill 与 300ms 等待后删除 `OUT`.
- `test/admit.mjs` 相对 HEAD 另含 T-20261216-05 的 `POLICY_SRC` 与 `sliceFn` 来源适配 (从 `src/cache-policy.js` 切 `admitPlay`); 该适配已在 T-20261216-05 验收, 且包含在本次快照中 (快照 SHA-256 `0845B04B...69E7` 与 MANIFEST 一致). 以快照为基准, T-06 只改 env 与注释.
- `test/refusecard.mjs` 相对快照 `backup/rollback-T-20261216-06/test__refusecard.mjs`: 只在子进程 env 增加注释与两行 `LANSHELF_LOG_DIR: path.join(OUT, 'logs')`, `LOCALAPPDATA: path.join(OUT, 'localappdata')` (当前第 87 至 89 行). `OUT` 为 `path.join(os.tmpdir(), 'lanshelf-refusecard')`; env 在 `...process.env` 之后展开; `finally` 在关闭 WebSocket, kill Chrome 与 srv, 等待 500ms 后删除 `OUT`.
- 两文件的断言, 用例, 夹具尺寸, 预期值, 退出码逻辑均未改.
- [实测] `node test/admit.mjs` 退出码 0, 耗时约 1.2 秒, 输出 `21 通过 / 0 失败`; `node test/refusecard.mjs` 退出码 0, 耗时约 3.8 秒, 输出 `88 通过 / 0 失败`, 含 Chrome 渲染层与 88 条 `OK` 行, 无 `SKIP` 或 `XX` 行.

### 3.3 标准 3 与 4: 实际执行的命令与结果 [实测]

所有命令在 `E:\LanShelf` 执行, 外层隔离环境见第 2 节. 每条命令的输出均重定向到本人临时目录 `%TEMP%\v08-accept-20261216\out\` 后读取, 未写入仓库.

| 命令 | 退出码 | 耗时 | 关键输出 |
| --- | --- | --- | --- |
| `node test/transcodecheck.mjs` | 0 | 54.0s | `transcodecheck: 通过 131 条, 失败 0 条`, 第 9 节 6/6 |
| `node test/admit.mjs` | 0 | 1.2s | `21 通过 / 0 失败` |
| `node test/refusecard.mjs` | 0 | 3.8s | `88 通过 / 0 失败` |
| `node test/p0fix.mjs` | 0 | 31.5s | `75 通过 / 0 失败` |
| `node test/p0-gate.mjs` | 0 | 10.0s | `54 通过 / 0 失败` |
| `node test/p1lock.mjs` | 0 | 28.4s | `52 通过 / 0 失败` |
| `node test/fwlint.mjs` | 0 | <1s | `[ok] fwlint 336 文件, 零全角` (写入本 verdict 前) |
| `node test/runall.mjs --only=doc` | 0 | 4.2s | `SUMMARY 6/6 通过`; commentlint 违规 5 处 (基线 32), fwlint 336 文件零全角, versionlint / themelint / partlint / changeloglint 均完成 |
| `git diff --check` | 0 | - | 无输出 |

- p0fix 末行 `75 通过 / 0 失败`; p0-gate 末行 `54 通过 / 0 失败`; p1lock 末行 `52 通过 / 0 失败`. 各输出中未见失败项.
- `runall --only=doc` 的 6 个套件为 commentlint, fwlint, versionlint, themelint, partlint, changeloglint; commentlint 的 5 处违规为既有基线内项目 (public/index.html, test/measure-q1.mjs, test/setcheck.mjs), 非本任务改动.
- 以上 9 条命令全部退出码 0.

### 3.4 真实数据运行前后对比 [实测]

复核开始基线 (UTC 2026-12-15T20:15:37Z) 与结束快照 (UTC 2026-12-15T20:24:16Z 之后):

| 真实日志文件 | 长度 (前) | mtimeUtc (前) | 长度 (后) | mtimeUtc (后) | 结论 |
| --- | --- | --- | --- | --- | --- |
| `logs/admin-audit.log` | 18212 | 2026-12-15T18:06:59.1923279Z | 18212 | 2026-12-15T18:06:59.1923279Z | 未变, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` |
| `logs/server.diag.log` | 175266 | 2026-12-15T02:11:02.0931958Z | 175266 | 2026-12-15T02:11:02.0931958Z | 未变 |
| `logs/server.err.log` | 0 | 2026-12-15T02:08:33.0859056Z | 0 | 2026-12-15T02:08:33.0859056Z | 未变 |
| `logs/server.out.log` | 104593 | 2026-12-15T20:10:16.0099471Z | 105881 | 2026-12-15T20:24:16.2192649Z | 增长 1288 字节, 全部为原有 PID 16420 的 `/api/stats` 轮询 |
| `logs/tray.log` | 131826 | 2026-12-15T02:08:34.2199869Z | 131826 | 2026-12-15T02:08:34.2199869Z | 未变, SHA-256 `B8EAED45F06A3B7E268B5881A9102B21D95B73A38D59BE188745F4BC16721717` |

- `server.out.log` 说明: 复核开始时的 104593 与 `backup/rollback-T-20261216-06/real-logs-before.txt` 记录一致. 测试运行期间该文件随原有 PID 16420 的 30 秒轮询继续增长; 在 20:24:16Z 后从偏移 105329 读出的追加 552 字节为 12 行 `GET 200 /api/stats` 行, 时间从 04:18:46 到 04:24:16 (本地); 全文件扫描共 70 行非 stats 行, 全部是 2026-12-15 10:08 至 10:11 (本地) 的原有启动与浏览器访问行, 无任何行提及 `v08-accept`, `fb-transcode`, `lanshelf-admit`, `lanshelf-refusecard`, `probe` 或 `thumbcache`. 结论: 该文件的变化由运行中的原服务造成, 不是测试或探针写入; 未新增真实日志文件.
- 真实 `config/` 8 文件前后完全一致 (长度与 mtimeUtc):

| 文件 | 长度 | mtimeUtc (前后相同) |
| --- | --- | --- |
| `admin-secret.key` | 64 | 2026-12-14T10:35:47.6546190Z |
| `admin.json` | 1236 | 2026-12-14T18:16:37.0705658Z |
| `covers.json` | 34 | 2026-12-14T09:36:12.4568809Z |
| `folders.json` | 229 | 2026-12-14T09:39:15.8679173Z |
| `search.json` | 152 | 2026-12-14T09:38:50.7883588Z |
| `theme.json` | 23 | 2026-12-14T09:36:12.4688412Z |
| `thumbs.json` | 721 | 2026-12-14T09:42:03.9825095Z |
| `users.json` | 1269 | 2026-12-13T14:11:34.1001934Z |

- 真实用户缓存目录 `C:\Users\CyLin\AppData\Local\LanShelf\cache` 的 mtimeUtc 仍为 2026-11-22T13:23:09.8814452Z; 真实用户令牌文件长度 48, mtimeUtc 仍为 2026-10-21T01:01:01.3542237Z (未读取其内容); 仓库根 `.thumbcache`, `local.token`, `.write-test.*` 均不存在. 未新增真实日志文件.
- 进程: 复核开始与结束时 `node.exe` 均只有 PID 10724 (启动 2026-12-15T10:08:33.0876650+08:00, `E:\LanShelf\server.js`) 与 PID 16420 (启动 2026-12-15T02:07:06.6331700+08:00, `service-host.mjs`); 无 chrome, ffmpeg, ffprobe 进程. 未杀, 未重启真实服务.
- `%TEMP%` 目标残留检查: 复核开始前 `fb-transcode-*`, `lanshelf-admit`, `lanshelf-refusecard` 匹配为空; 每条测试后与全部结束后的最终检查仍为空. 存在一个早于本次复核的 `%TEMP%\lanshelf-p0-server.diff` (mtime 2026-12-15T17:53:10Z), 不属本人或本任务产物, 未触碰. `runall --only=doc` 按设计在 `%TEMP%\lanshelf-check\` 写入检查日志, 见第 7 节.

### 3.5 独立探针: P1-1 锁与临时目录落盘 [实测]

探针脚本位于本人临时目录 `%TEMP%\v08-accept-20261216\probe\probe.mjs`, 以 `V08_PROBE_DIR` 指定独立运行目录, 随机端口 (避开 8787, 8796, 8797, 8941, 8961, 9414, 7334 等), 所有子实例的 `LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, `BROWSE_ROOT` 均指向本人临时目录, spawn 前有路径前缀断言, 不使用真实 `config/`, 真实缓存或真实 `logs/`. 最终版本退出码 0, `PROBE pass=32 fail=0`.

- 同 DATA 异端口: 实例 A 在隔离 DATA1 启动成功, DATA1 下生成 `folders.json`, `thumbs.json`, `covers.json`, `search.json`, `theme.json`. 实例 B 使用同一 DATA1, 不同端口, 非零退出; B 的 stdout 含 `拒绝启动: 数据目录 ... 已有另一个 LanShelf 实例在运行 ... pid=...`; B 的端口不可连接; DATA1 文件列表与 B 启动前一致, B 未新增文件; B 的 `instance-lock refused code=ELOCKED` 诊断行落在临时 `LANSHELF_LOG_DIR\server.diag.log`.
- 不同 DATA 异端口: 实例 C 使用隔离 DATA2 启动成功, A 与 C 的 `/api/config` 均返回 200, 各自 DATA 目录各有自己的 `folders.json`.
- 令牌与审计落点: 临时 `LOCALAPPDATA\LanShelf\local.token` 被创建 (长度 48); 在任何管理 POST 前临时 `LANSHELF_LOG_DIR` 下无 `admin-audit.log`; 用该临时令牌向 A 发 `POST /api/thumbcache` (`{"action":"clear","scope":"image"}`, 空缓存) 返回 200, `removed:0`; 随后临时 `LANSHELF_LOG_DIR\admin-audit.log` 出现且恰有 1 行, 含 `"action":"thumbcache"`, `"via":"local"`, `"status":200`, `"ok":true`. 普通请求行由 `log()` 写到子进程 stdout (由探针父进程管道捕获), 只有 `diag()` 事件 (实例锁拒绝, shutdown 等) 与 `/api/log`, `/api/admin/audit` 请求行进临时 `server.diag.log`; 临时 diag 含 shutdown 行, 不含 thumbcache 行, 与当前源码一致.
- 正常退出释放锁: 用隔离令牌向 A 发 `POST /api/shutdown`, 返回 200, A 退出码 0; 随后实例 D 在同一 DATA1 启动成功, 再正常关闭退出码 0. 探针清理阶段对仍在运行的 C 发送终止并等待其退出 (SIGTERM), 无遗留子进程.
- 探针目录内容: `own-logs` 下 `admin-audit.log` (122 字节) 与 `server.diag.log`; `own-localappdata\LanShelf\local.token`; `probe-data1`, `probe-data2` 各 5 个配置 JSON; `probe-cache1`, `probe-cache2` 为空. 这些都在本人临时目录内, 结束后随临时目录删除.
- 探针自身修正记录 (非产品缺陷): 前两轮探针失败分别源于本人误以为普通请求行写入 diag 日志, 以及误以为 stdout 会出现 `/api/thumbcache` 请求行. 核对 `server.js` 的 `log()`/`diag()` 分流与 `req.url.startsWith('/api/thumb')` 过滤后修正断言; 产品行为与文档一致, 最终 32/0. 三轮探针期间真实 `logs/` 与 `config/` 均未变.

### 3.6 标准 5: 改动范围, 哈希, 文档与提交状态 [读码] + [实测]

- T-06 实际改动 (当前文件属性与 SHA-256):
  - `test/transcodecheck.mjs`: 57735 字节, mtime 2026-12-15T20:12:36.2395981Z, SHA-256 `CF83C7D32686B03F6AF42F059A35F09616ECAB4C061DDC906D2C6D4FF41FB5D8`; 快照 56984 字节 `1F2D18D68817B3C365F99128F06D019109CAFEC8C743A1BAF5EFF0547F2361CC`.
  - `test/admit.mjs`: 12258 字节, mtime 2026-12-15T20:12:38.7720526Z, SHA-256 `DB35365FB398FFB88BE9551A7B130F3C2CBE0DDB9BD1B5AEAE82649135E2A511`; 快照 12047 字节 `0845B04B4D13287D6FF21A08F678D4C72A692ACB97A2FCA0594B204B83E969E7`.
  - `test/refusecard.mjs`: 19568 字节, mtime 2026-12-15T20:12:38.8024471Z, SHA-256 `F975CB7B1DB7F51851E8A7FA70BE37F5973EBA1C72401D6BF42172F830FA42B5`; 快照 19357 字节 `896045A0B8A15281A7E428C81B43D321E43715F728D6902599282E752CA8550D`.
  - `docs/current/CONFLICTS.md`: 17183 字节, mtime 2026-12-15T20:15:17.7379393Z, SHA-256 `C31865F471D21BFCB463F4939729F6FA38328C5F63CDF5D1DDD2222F30A75E42`; 相对快照只在末尾追加 T-20261216-06 小节 (C-21), C-01 至 C-20, P0 记录, M-1 至 M-3 未改.
  - `docs/work/T-20261216-06/brief.md` (4381 字节) 与 `report.md` (4828 字节) 为新增任务文档; `docs/work/T-20261216-06/verdict.md` 为本文件.
  - `backup/rollback-T-20261216-06/`: 6 份快照, `MANIFEST.json`, `real-logs-before.txt`. 该目录被 `.gitignore:35` 的 `backup/` 忽略, 不进入暂存.
- 允许清单外无本任务改动: 在 2026-12-15T20:00:00Z 之后有 mtime 变化的仓库文件只有 T-05 结案产物 (`test/cachepolicy.mjs` 的 D3 修复与 T-05 的 verdict/manager-close/status, 均早于本任务快照生成 20:12:03Z), T-06 的 `backup/rollback-T-20261216-06/` 两文件与三份测试, T-06 的 `brief.md`/`report.md`, 以及 `docs/current/CONFLICTS.md`. 未发现 `server.js`, `src/`, 其他测试, `public/`, `tray.ps1`, `tools/`, `package.json`, 真实 `config/`, 真实缓存被本任务修改.
- 产品代码核对:
  - `server.js`: 759434 字节, mtime 2026-12-15T19:39:16.9603943Z, SHA-256 `FB21BDF5CC1B82CE86DFBF4D1D43005BF591F4771571A9454C949586874DE8A1`; 与 T-20261216-05 结案记录的 verifier-07 哈希 `FB21BDF5...DE8A1` 逐字符一致, mtime 早于 T-06. 相对 T-05 提取前快照的差异属于 T-05 的 cache-policy 抽取, 非 T-06.
  - `src/cache-policy.js`: 13190 字节, mtime 2026-12-15T19:41:52.3405399Z, SHA-256 `5A05178E67A305C351CFBA37D057C06FFF00747436F3B113E6A581EBCFA4EBAD`, 与 T-05 记录一致.
  - `src/config-store.js`: 3068 字节, mtime 2026-12-15T18:57:38.3174795Z, SHA-256 `7308A2C81BBAEA0F4A0434D0CA8277129C89DF42ED783810976414082FBD32B5`; `src/session-store.js`: 15303 字节, mtime 2026-12-15T19:14:11.7106962Z, SHA-256 `556665DD23B8711A7B2BD357C686BAEEA823D14235B578502BBFE8B79BB77B60`; 均早于 T-06.
  - `package.json`: 828 字节, mtime 2026-11-09T01:14:45.0956796Z, SHA-256 `8501072FBEDA028CC9A4095D35E44B3D42AAB4EC0CD697E88494E4CDC3BB3752`; 未改.
- P1-1 锁行为未削弱: `server.js` 的 `main()` 仍在任何配置写入, 缓存创建, 启动清理与监听之前调用 `acquireInstanceLock(DATA_DIR)`, 失败 `process.exit(1)`; `p1lock` 52/0; 独立探针复验同 DATA 异端口被拒, 不同 DATA 共存, 正常退出后同 DATA 可重启.
- 备份 MANIFEST 核对: `task=T-20261216-06`, `phase=pre-fix`, `head=31a868ac8de8fe072814944dac3ad7edd1f47d76` 与当前 HEAD 一致; 6 份快照的字节数与 SHA-256 全部匹配:

| 快照 | 字节 | SHA-256 | 与 MANIFEST |
| --- | --- | --- | --- |
| `test__transcodecheck.mjs` | 56984 | `1F2D18D68817B3C365F99128F06D019109CAFEC8C743A1BAF5EFF0547F2361CC` | 一致 |
| `test__admit.mjs` | 12047 | `0845B04B4D13287D6FF21A08F678D4C72A692ACB97A2FCA0594B204B83E969E7` | 一致 |
| `test__refusecard.mjs` | 19357 | `896045A0B8A15281A7E428C81B43D321E43715F728D6902599282E752CA8550D` | 一致 |
| `test__cachecheck.mjs` | 32147 | `8AF58EC4B40970ED7A4A6D7629F371561C5CD6FD35F46A215456D83F7CD27191` | 一致 |
| `test__trayhealthcheck.mjs` | 14768 | `B369C268EE751BC95EAA117BBC7746591CFD0A29149A4A1F14C8F80102B8629F` | 一致 |
| `docs__current__CONFLICTS.md` | 16070 | `D2DA0EC3C11214924F6D78B6C782F4872F0194079E42054CDCE638F0DFCAA998` | 一致 |

- `test/cachecheck.mjs` 与 `test/trayhealthcheck.mjs` 当前文件分别与上述快照字节, SHA-256 及 mtime 完全一致; 它们带 T-20261216-02/03 的既有改动, 不属 T-06. `backup/rollback-T-20261216-06/real-logs-before.txt` 的 4 个静态日志基线 (admin-audit, server.diag, server.err, tray) 及 `server.out.log` 的 104593 / 20:10:16Z 与复核开始实测一致.
- 文档与实现/实测一致性: `ARCHITECTURE.md` 未被 T-06 修改 (mtime 2026-12-15T19:47:06.5843330Z, SHA-256 `0B0962272A3FA5CC99AB42F4FDBE74995776D414F077FFF93745D517064CB899`; 相对 T-05 快照只含 T-05 追加的 cache-policy 段), 其中对 P1-1 锁, 正常退出释放锁与 cache-policy 薄转发的描述与当前源码及本次实测一致. `CONFLICTS.md` 追加的 C-21 对根因, 处置与验证数字的描述与本次差异和实测一致, 例外见 D1.
- 提交状态: `git rev-parse HEAD` 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为空 (0 个暂存文件); 未执行 `git add`, `git commit`, `git push`. `git status` 中的其他已修改/未跟踪文件属此前任务, 本任务未提交任何内容.

## 4. 发现的问题

### D1 (非阻断, 文档表述精度)

- 事实: `docs/current/CONFLICTS.md` 第 95 行 C-21 验证栏写有 `运行前后真实 logs/ 5 文件长度与 mtime 不变` 与 `fwlint 335 文件零全角`.
- 实测差异 1: 真实 `logs/` 中只有 `admin-audit.log`, `server.diag.log`, `server.err.log`, `tray.log` 4 个文件在复核前后长度与 mtime 完全不变; `server.out.log` 是运行中服务的活跃日志, 在复核期间由 104593 增至 105881 字节 (mtime 2026-12-15T20:10:16.0099471Z -> 2026-12-15T20:24:16.2192649Z), 增长全部来自原有 PID 16420 的 `/api/stats` 30 秒轮询. `report.md` 第 44 至 52 行已如实记录该文件及其增长原因, 表述准确; 仅 `CONFLICTS.md` 的汇总句把 5 个文件一并写成不变.
- 实测差异 2: `node test/fwlint.mjs` 在写入本 verdict 前实测为 `336 文件, 零全角`; 335 是员工运行时的时点计数 (当时最终报告文档尚未全部落盘). 写入本 verdict 后为 337 文件, 仍零全角. 这是正常文档增长, 不影响零全角结论.
- 定性与建议: 不影响产品行为, 测试隔离或任何实测结论; 不构成退回理由. 建议管理者结案时把 C-21 验证栏改为明确区分 4 个静态日志不变与 `server.out.log` 由原服务轮询增长, 并对 fwlint 文件数注明测量时点或不写固定数.

### D2 (非阻断, 治理文档完整性)

- 事实: `docs/work/T-20261216-06/` 当前只有 `brief.md`, `report.md` 与本 `verdict.md`, 缺 `status.md`.
- 依据: `AGENTS.md` 第 12 至 20 行要求任务包落盘 `brief.md`, `status.md`, `report.md`, `verdict.md`; `docs/current/README.md` 第 4 节列出同一目录结构, 第 7 节规定管理者维护状态. 此前各任务目录均有 `status.md`.
- 定性: 属任务治理记录缺项, 由管理者维护; 不是员工产品, 测试或契约交付缺陷, 不影响验收标准 1 至 4 的实测结果, 不阻断接受. 建议管理者结案时补写 `status.md` (review/passed 状态, 负责人, 交付与后续事项).

## 5. 修订要求

- 产品代码, `src/`, 三份测试的夹具改动, 既有断言与用例, `CONFLICTS.md` C-21 的核心事实记录: 无需修订, 未发现产品缺陷, 断言放宽或范围外改动.
- D1 与 D2 为非阻断文档事项, 建议管理者在结案阶段处理, 不要求员工退回修订, 不改变 [PASS] 接受结论.

## 6. 文档检查复跑 (写入本文件后)

- 写入本 verdict 后复跑 `node test/fwlint.mjs` (UTC 2026-12-15T20:26:26Z 起): 退出码 0, 耗时 0.27 秒, `[ok] fwlint 337 文件, 零全角` (336 个原有可扫描文件加本 verdict).
- 写入本 verdict 后复跑 `node test/runall.mjs --only=doc` (UTC 2026-12-15T20:26:27Z 起): 退出码 0, 耗时 4.23 秒, `SUMMARY 6/6 通过, 总耗时 4.2s`; commentlint 违规 5 处 (基线 32), fwlint 337 文件零全角, versionlint 1.10.1 两处定义一致, themelint 10 项一致, partlint 3 项通过 0 处违规, changeloglint 4 项通过 0 处违规.
- 说明: 首次复跑尝试因本人此前已删除临时输出目录, PowerShell 重定向打开输出文件失败, node 未启动; 重建临时目录后重跑得到上述结果. 写入本 verdict 后共进行多轮 `fwlint` 与 `runall --only=doc` 复跑 (UTC 20:26:26Z, 20:26:27Z, 20:26:49Z, 20:27:07Z, 20:27:23Z 及本文件最后一次文字修改之后的一轮), 每轮两项均退出码 0, 结果均为 `337 文件, 零全角` 与 `SUMMARY 6/6 通过, 总耗时 4.2s`; 各轮 `runall --only=doc` 检查日志均为 `%TEMP%\lanshelf-check\check-2026-12-15T20-*.log`, 属本人产物, 按文件名逐份删除, 见第 7 节.
- 这两项检查不启动 `server.js`, 不写真实 `logs/`, `config/` 或缓存; 各轮复跑后真实 `admin-audit.log` 始终为 18212 字节, mtime 2026-12-15T18:06:59.1923279Z, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; 真实 `config/` 8 文件未变; 真实 `server.out.log` 截至写入本节前最近一次读取为 105881 字节, mtime 2026-12-15T20:24:16.2192649Z (该文件只随原有服务轮询增长, 不属测试或探针写入).
- `git diff --check` 再次退出 0, 无输出; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 暂存 0 个文件, 未提交.

## 7. 清理与残留

- 本人创建的临时目录 `%TEMP%\v08-accept-20261216` 含探针脚本, 输出, 独立 DATA/CACHE/LOGS/LOCALAPPDATA 与临时令牌; 首次删除前为 51 个文件, 67115 字节, 已核对解析路径后删除; 为写入后的文档检查复跑短暂重建, 最后一次文字修改后的最终复跑结束即再次核对并删除, 结束时不存在. 最终复跑使用的环境变量目录 `%TEMP%\v08-final-env` 未被创建. 本人未删除任何他人或历史临时文件.
- 本人运行 `runall --only=doc` 产生的检查日志位于 `%TEMP%\lanshelf-check\`: 写入前 1 份 `check-2026-12-15T20-21-04.log`, 写入后多轮复跑各 1 份 (文件名时间戳从 `2026-12-15T20-26-27` 起, 含最终复跑的一份). 本人这组日志均按精确文件名逐份删除, 结束时 `check-2026-12-15T20-21-04.log` 与所有 mtime 晚于 2026-12-15T20:20:00Z 的检查日志均不存在. 其余历史检查日志 (含 20:11:47 与 20:15:18 两份, 早于本人复核) 未触碰.
- 结束检查: `%TEMP%` 下 `v08-accept-20261216`, `fb-transcode-*`, `lanshelf-admit`, `lanshelf-refusecard` 均不存在; 无本人遗留的 node, chrome, ffmpeg, ffprobe 子进程; `node.exe` 仅 PID 10724 与 16420, 启动时间与复核开始一致.
- 未写任何调试账号凭据; 未登录任何账号; 真实 `local.token` 未读内容; 未修改真实 `logs/` (仅读取属性, 内容与追加字节核对), 真实 `config/` 或真实缓存. 除写入本 `verdict.md` 外未修改仓库任何文件.

## 8. 最终结论

- 综上, 验收标准 1 至 5 均满足: 夹具改动最小且断言未改, 要求的 9 条命令全部退出码 0, 三支目标套件分别 131/0, 21/0, 88/0, 其余回归与静态检查通过, 真实静态日志与配置未被改写, P1-1 锁经独立探针复验仍生效, 改动范围与备份快照, 产品哈希一致, 未提交.
- D1, D2 为非阻断文档事项, 交管理者结案时处理.
- 结论: [PASS] 接受. 复核人 verifier-08, 复核时间 2026-12-16 04:15 至 04:30 +08:00.
