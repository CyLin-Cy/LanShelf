# T-20261216-01 员工报告

任务编号: T-20261216-01

对应任务要求: 先完成 Phase R0 回滚基线, 再完成 Phase P1-1 同一解析数据目录单实例独占锁, 补齐真实 HTTP 与真实临时目录回归, 同步当前契约与冲突台账.

## 修改文件

- `backup/rollback-T-20261216-01/`: 新增 7 个基线文件快照, `MANIFEST.json`, `hunks-map.json`, `patches/rollback-P0-1..P0-5.patch` 与 `patches/rollback-P1-1.patch`. 既有 backup 未改.
- `server.js`: 仅 P1-1 最小集成. 新增 `net` 依赖, 数据目录锁函数 (`canonicalDataDirKey`, `instanceLockPipeName`, `probeInstanceLockHolder`, `acquireInstanceLock`), `main()` 首部取锁并在失败时 `process.exit(1)`, `exit` 钩子关闭锁监听.
- `test/p1lock.mjs`: 新增回归, 8 组场景, 52 通过 / 0 失败.
- `test/runall.mjs`: 只新增 `p1lock` 登记 (`groupOnly: true`).
- `docs/current/ARCHITECTURE.md`: 第 8 节补运行时互斥契约.
- `docs/current/CONFLICTS.md`: 追加 P1-1 修复记录; C-01 至 C-19 未改.
- `docs/work/T-20261216-01/rollback.md`: R0 回滚基线与逐项路径.
- `docs/work/T-20261216-01/report.md`: 本文件.

未改: `public/`, `tray.ps1`, `tools/`, `package.json`, `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs`, 真实 `config/` 与缓存, 既有 backup 内容. 未执行 `git add`, `git commit`, `git push`.

## Phase R0 实际证据 [实测]

- 快照时间 2026-12-16 01:53:45 +08:00, HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`.
- 7 份快照复制后源与副本 SHA-256 逐一相等; `server.js` 为 `CD996EA9...` 等, 与任务包记录的基线哈希一致.
- 当前 `server.js` 相对 HEAD 共 38 个 hunk, 按旧行号归属: P0-1 11 个, P0-2 14 个, P0-3 9 个, P0-4 2 个, P0-5 2 个, 无未归属 hunk.
- 五项反向补丁依次应用到当前 `server.js` 的临时副本, 结果与 `HEAD:server.js` 哈希相同 (`9EF36A5A...`).
- 每项反向补丁单独应用: `git apply` 退出 0, `node --check` 退出 0, 产物哈希均不同于当前与 HEAD.
- 以 R0 快照为起点逐项演练: 五个补丁分别应用成功且语法通过; 产物哈希记录在 `rollback.md`.
- 演练均在系统临时目录副本完成, 真实工作区 `server.js` 演练前后哈希不变; 演练目录已删除.
- `rollback-P1-1.patch` 以 `git apply -R` 作用于当前 `server.js` 临时副本: 结果与 R0 快照哈希 `CD996EA9...` 一致, 语法通过.

## Phase P1-1 实现要点

- 锁对象: 由解析后 `DATA_DIR` 的真实路径 (`fs.realpathSync.native`, 去尾部分隔符, Windows 小写) 的 SHA-256 派生名称. Windows 用命名管道 `\\.\pipe\lanshelf-data-lock-<40hex>`, Linux 用抽象命名空间套接字; 两者均由内核随进程终止释放, 不依赖手工删文件.
- 取得时机: `main()` 第一段, 早于创建/写入任何配置 (`folders.json`, `covers.json`, `thumbs.json`, `theme.json`, `search.json`, `local.token`), 早于 `ensureCacheRoot()`, 早于启动前 `sweepCacheTmps({ all: true })` 与 `sweepSubOrphans()`, 早于 `server.listen(...)`.
- 拒绝路径: `listen` 得到 `EADDRINUSE`/`EEXIST` 记为 `ELOCKED`, 其他错误记为 `ELOCKFAIL`; 两者均写 `server.out.log` 的明确拒绝原因后 `process.exit(1)`, 不进入初始化. 持锁者通过锁管道仅回报 `pid=<数字>`, 被拒实例探测 500ms, 失败或格式不符则不显示 pid, 不影响拒绝. 日志不含锁管道名, 令牌或凭据.
- 正常退出: `/api/shutdown` 走既有 `beginShutdown` -> `process.exit(0)`; `exit` 钩子关闭锁监听, 内核释放; 新实例可立即取锁.
- 强杀: 进程终止即释放, 无需手工删文件.
- 锁机制异常: 非占用类错误拒绝启动; 端口被占用等后续启动失败路径在 `exit` 钩子关闭锁监听, 不遗留锁.

## 实际执行的检查 [实测]

```text
node test/p1lock.mjs
  T1 同目录异端口拒绝与哨兵保护 13 条
  T2 不同数据目录共存 5 条
  T3 路径拼写/大小写/相对路径变体 7 条
  T4 正常退出后重新取锁 5 条
  T5 强杀后锁自动释放 4 条
  T6 并发 4 个争抢恰好 1 个成功 5 条
  T7 占用分支与真实注入锁机制异常 13 条
  T8 端口占用失败后不遗留锁 2 条
  合计 52 通过 / 0 失败
node test/runall.mjs --only=p1lock
  SUMMARY 1/1 通过, 28.4s
node test/runall.mjs --only=p0gate,p0fix
  p0fix 75 通过 / 0 失败, 31.7s; p0gate 54 通过 / 0 失败, 10.0s; SUMMARY 2/2 通过
node test/trimplan.mjs
  51 通过 / 0 失败
node test/admit.mjs
  21 通过 / 0 失败
node test/capcheck.mjs
  通过 26 / 失败 0
node test/admcheck.mjs
  66 通过 / 0 失败
node test/admsec.mjs
  212 通过 / 0 失败
node test/shutdowncheck.mjs
  通过 46 条, 失败 0 条
node test/gracetailcheck.mjs
  通过 33 条, 失败 0 条
node test/fwlint.mjs
  [ok] fwlint 304 文件, 零全角
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s; commentlint 5 处在基线 32 内
git diff --check
  退出 0, 无输出
```

### 既有套件观察 (非本任务引入, 未改)

- `node test/cachecheck.mjs`: 通过 93 条, 失败 1 条, 失败项 `prevClear 报出腾出的字节(含 .meta 与 .tmp)`. 该测试 `seedBytes = 6000 + 9000 + 500 + 7000000 = 7015500`, 断言期望 `seedBytes + 30 + 999 = 7016529`, 实际响应 `freed = 7015530 = seedBytes + 30`, 与期望相差 999 字节, 不是 1 字节. 根因 (verifier-03 独立临时目录复现): 种子 `play\a1\<40hex>.mp4.999.888.tmp` (999 字节) 在服务启动阶段已被 T-20261215-02 P0-4 的 `sweepCacheTmps({ all: true })` 删除, 所以 `prevClear` 只统计到 7 个缓存文件与 3 个 `.meta`. 该失败属于既有 `cachecheck` 夹具预期与 P0-4 启动清理行为不匹配, 与 P1-1 实例锁无关; 本次未改该测试或产品清理行为, 记录为观察项, 待管理者另立任务评估夹具.
- `node test/cachecheck.mjs` 未设置 `LANSHELF_LOG_DIR`/`LOCALAPPDATA`, 运行时会向真实 `logs/admin-audit.log` 追加审计行 (verifier-03 观察, mtime 变为 2026-12-16 02:06:59). 这是既有测试隔离缺口, 非 P1-1 引入; 真实 `config/`, 真实缓存与真实 `local.token` 未被本任务用于故障注入.
- `test/p1lock.mjs` T7a 的注释在 verifier-03 复核后已澄清: 该组实际用另一个真实 LanShelf 实例占住同一数据目录; 非本程序占同名管道由 verifier-03 独立探针覆盖并通过.
- `test/transcodecheck.mjs`, 默认全量与浏览器组本次未复跑.

## 独立复核与退回修订 (verifier-03)

- verifier-03 首轮结论 `[RETURN]`: 产品实现, 测试与契约行为经其独立探针与指定命令复核通过; 退回仅因文档 D1 (rollback.md 2.1 演练代码块起点写成当前 server.js, 字面执行得到 HEAD+P1-1 混合产物), D2 (本报告 cachecheck 期望值算术与归因错误), D3 (CONFLICTS.md P1-1 行取锁时机措辞).
- 本轮修订: rollback.md 2.1 代码块起点改为 R0 快照 `backup/rollback-T-20261216-01/server.js`, 2.2 改为 R0 快照副本演练并重跑演练记录哈希; 本报告 cachecheck 观察项更正为期望 `7016529`, 实得 `7015530`, 差 999 字节, 根因为 P0-4 启动清理删除 999 字节 `.tmp` 种子; CONFLICTS.md P1-1 行改为 "在写入任何配置/缓存, 执行启动清理和监听端口之前取锁 (锁实现内部先确保数据目录存在以解析真实路径)". 产品代码与既有测试未改; p1lock.mjs T7a 注释已澄清.
- 修订后复跑 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc` 通过, 结果记录在 `verdict.md` 的最终复核中.

## 未解决事项与边界

- 任务状态仍为 `planned`, 未自行改为 `passed`; 需独立验收者只读复核并写 `verdict.md`, 管理者再结案.
- 锁只承诺同一解析 `DATA_DIR`; 仅共享同一 `CACHE_ROOT` 而 `DATA_DIR` 不同的跨目录并发不在本任务范围.
- 锁的 `EADDRINUSE` 分支无法在进程内区分 "另一 LanShelf 实例" 与 "其他程序占用了同名管道"; 两者都按拒绝启动处理并写日志, 这是保守的安全选择.
- 四项模块提取 (`config-store`, `session-store`, `cache-policy`, `task-registry`) 与第 4 阶段重构未开始, 按管理者决定延后.
- `CONFLICTS.md` 既有 17 个 `open` 项未处理.
- 测试临时目录与子进程已在 `finally` 清理; 运行时真实进程 PID 10724 与 16420 未触碰.
