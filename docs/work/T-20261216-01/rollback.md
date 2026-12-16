# T-20261216-01 Phase R0 回滚基线

阶段: R0
生成时间: 2026-12-16 01:53:45 +08:00 (快照与清单生成时刻)
基线 HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76`
基线性质: T-20261215-01 治理文档 + T-20261215-02 五项 P0 未提交修复与新增回归, 已获 verifier-02 最终 [PASS].

## 1. 字节级快照与哈希清单

快照目录: `backup/rollback-T-20261216-01/` (只新增, 不改既有 backup). 清单: `MANIFEST.json` 记录生成时间, HEAD, 原路径, 快照文件名, 字节数, SHA-256.

| 原路径 | 快照文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| `server.js` | `server.js` | 774249 | `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA` |
| `test/runall.mjs` | `test__runall.mjs` | 45702 | `715B53E42D31B183B7BE1A945A275AC8B6FED968DFB2A28507DF1A42569EAF06` |
| `test/trimplan.mjs` | `test__trimplan.mjs` | 11121 | `DD28D9FBB9D9AB782B14E3E54E4A43E85524DB7312C25847E0EB461093EC7921` |
| `test/p0fix.mjs` | `test__p0fix.mjs` | 31332 | `DF8051BAAE60E64AF223EF6E463C0BB7E8471B620695D3079149D4AEC9DEA873` |
| `test/p0-gate.mjs` | `test__p0-gate.mjs` | 23006 | `8C0E9419CEB95548FD8E1D5C9B7C72AEBC87C391BC89AE881D3BE5F9A2B2BC62` |
| `docs/current/ARCHITECTURE.md` | `docs__current__ARCHITECTURE.md` | 6667 | `C4DA5A9C51F9C3D5D366CBC1495297023254BC8BAEFF1C3A7B08E230FD44EE9E` |
| `docs/current/CONFLICTS.md` | `docs__current__CONFLICTS.md` | 10288 | `0D4A33D9779BEDBBE2A5D3CBB4D65FA6650AAB21F561FCD3653BB7725D97FF8F` |

`[实测]` 复制后逐文件对比源与快照的 SHA-256 全部一致; 前五项与 `brief.md` 记录的基线哈希一致.

## 2. 逐项反向补丁

反向补丁位于 `backup/rollback-T-20261216-01/patches/`, 方向均为 "当前 R0 基线 -> 撤销该项后的文件", 在临时副本上以 `git apply` 应用. `hunks-map.json` 记录每项包含的旧文件 hunk 起始行. `server.js` 当前相对 HEAD 共 38 个 hunk, 按旧行号唯一归属五项, 无遗漏或重复.

| 项 | 符号/差异范围 | hunk 数 | 反向补丁 | 相关回归 |
| --- | --- | --- | --- | --- |
| P0-1 | `planTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError`, `convertPlayable`, `ensurePlayable`, `/api/play` 路由捕获与结构化拒绝 | 11 | `patches/rollback-P0-1.patch` | `test/p0fix.mjs` P0-1 段, `test/p0-gate.mjs` D2 段, `test/trimplan.mjs`, `test/admit.mjs`, `test/capcheck.mjs`, `test/transcodecheck.mjs` |
| P0-2 | `writeFileAtomic`, `persistCfgOrThrow`, `setThemeCfg`, `setSearchCfg`, `setThumbCfg`, `sendCfgSaveError`, 各管理写路由的 catch 与 500 映射 | 14 | `patches/rollback-P0-2.patch` | `test/p0fix.mjs` P0-2 段 |
| P0-3 | `userKeyEpoch`, `createContentSession`, `contentSessionFrom`, `dropUserSessions`, `dropContentSessionsFor`, `/api/admin/session` 各踢出分支, `clientIp` 的 IPv4 映射归一 | 9 | `patches/rollback-P0-3.patch` | `test/p0fix.mjs` P0-3 段, `test/p0-gate.mjs` D1 段, `test/admcheck.mjs`, `test/admsec.mjs` |
| P0-4 | `main()` 监听前的 `sweepCacheTmps({ all: true })` 与 `sweepSubOrphans()`; 移除监听后 15 秒与 20 秒定时器 | 2 | `patches/rollback-P0-4.patch` | `test/p0fix.mjs` P0-4 段 |
| P0-5 | `cleanOldThumbs` 的 Promise 单例与 `runAutoClean`; 清理结束重读配置只合并 `lastClean*` | 2 | `patches/rollback-P0-5.patch` | `test/p0fix.mjs` P0-5 单测段 |

### 2.1 反向操作序列 (临时副本演练, 不作用于真实工作区)

P0-1 至 P0-5 的反向补丁的适用起点是 **R0 快照** `backup/rollback-T-20261216-01/server.js` (哈希 `CD996EA9...`), 不是当前工作区 `server.js`. 当前 `server.js` 已在 R0 之上叠加 P1-1; 若直接对当前文件依次应用 P0 补丁, 得到的是 "HEAD + P1-1" 的混合产物, 既不是 HEAD 也不是 R0. 需要从当前状态全撤 P0 时, 先按第 3 节把 P1-1 反向回 R0, 或直接使用下面的快照副本演练.

```powershell
$tmp = Join-Path $env:TEMP ('lanshelf-r0-drill-' + $PID)
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
# 起点必须是 R0 快照, 不是当前工作区的 server.js
Copy-Item -LiteralPath E:\LanShelf\backup\rollback-T-20261216-01\server.js -Destination (Join-Path $tmp 'server.js')
git -C $tmp apply --whitespace=nowarn E:\LanShelf\backup\rollback-T-20261216-01\patches\rollback-P0-1.patch
# 其他项同理, 路径替换为对应 rollback-P0-N.patch; 五项依次应用后得到 HEAD:server.js
node --check (Join-Path $tmp 'server.js')
```

单项撤销后必须复跑该项的相关回归确认行为已退回; 五项全撤后 `server.js` 与 `HEAD:server.js` 逐字节一致 (SHA-256 `9EF36A5A5474F5674F7F76B0A019E2D9C68E27F42ED62505F27AD118E41D0A78`, 769157 字节).

### 2.2 演练结果 [实测]

- 五项补丁依次应用到 **R0 快照 `server.js` 的临时副本**: 结果 SHA-256 与 `HEAD:server.js` 相同 (`9EF36A5A...`), 文件长度 769157 字节, 与 HEAD 逐字节一致.
- 每项补丁单独应用到 R0 快照副本: 退出 0, `node --check` 退出 0, 产物哈希均不同于 R0 快照与 HEAD, 说明每项可独立反向.
- 真实工作区 `server.js` 在演练前后哈希不变 (演练时为 R0 快照 `CD996EA9...`; 完成 P1-1 后为 `C5778D6E...`). 未对真实工作区执行任何反向补丁.

### 2.3 共享 hunk 与依赖

- 38 个 hunk 按旧行号划分, 无跨项共享 hunk. P0-2 的 `/api/thumbcache` 路由 `try {` 包裹了 `clear` 等其他动作, 但未改变它们的行为; 反向 P0-2 会同时撤掉该包裹.
- `clientIp` 归一 (P0-3) 与 `isLocalRequest` 改用它同处一个 hunk, 同属 P0-3.
- `test/runall.mjs` 对 `p0fix`, `p0gate` 的登记和 `test/p0-gate.mjs` 是 T-02 新增的复核回归, 与具体某项无排他归属, 不回滚产品补丁时保持不动. `test/trimplan.mjs` 的 `effectiveCapLimit` 桩属于 P0-1 的夹具适配: 反向 P0-1 时它仍然兼容 (桩只是额外提供函数, 旧 `planTrim` 不读取), 无需回退.
- 仅反向 P0-1 时, `ensurePlayable` 恢复旧行为 (不调用 `admitPlay`), 但 `convertPlayable` 的清理后重验属于 P0-1 一并撤销; P0-2/P0-3/P0-4/P0-5 不依赖 P0-1 的改动.
- 仅反向 P0-2 时, setter 恢复为写盘失败只记日志; P0-5 的 `runAutoClean` 末尾 `try { setThumbCfg(...) } catch` 仍成立 (旧 setter 不抛错, 行为等价).
- 仅反向 P0-3 时, 显式踢出只清管理会话; 其余项不受影响.
- 仅反向 P0-4 时, 启动清理回到监听后 15 秒; P0-1 的转封装路径不变.
- 仅反向 P0-5 时, 自动清理恢复旧快照整份回写与无单例; P0-2 的 setter 语义不变.

## 3. P1-1 的回滚方法

P1-1 是本任务在 R0 快照之后新增的改动. 回滚目标为 R0 快照, 而不是 HEAD.

1. 停止本次改动启动的临时实例 (测试自带 `finally` 已停; 若手工验证遗留, 仅结束自己启动的临时端口进程, 不碰 PID 10724 与 16420).
2. 将 `backup/rollback-T-20261216-01/patches/rollback-P1-1.patch` 以 `-R` 反向应用到 `server.js` (该补丁是 "R0 快照 -> P1-1" 的正向差异), 或在确认工作区没有其他新改动后用 `backup/rollback-T-20261216-01/server.js` 覆盖 `server.js`.
3. 删除本任务新增的 `test/p1lock.mjs`, 并移除 `test/runall.mjs` 中 `p1lock` 的登记行.
4. 按 `MANIFEST.json` 恢复或核对 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 的快照 (如只撤 P1-1, 用快照覆盖这两份文件即可).
5. 校验: `server.js` SHA-256 应为 `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA`; 其余文件与清单一致. 复跑 `node test/p0fix.mjs` 与 `node test/p0-gate.mjs` 确认回到 T-02 验收行为.

`[实测]` `rollback-P1-1.patch` 以 `git apply -R` 作用于当前 `server.js` 的临时副本: 结果 SHA-256 `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA`, 与 R0 快照一致; `node --check` 退出 0. 真实工作区未执行反向应用.
`[实测]` 以 R0 快照 `server.js` 为起点的逐项演练: 五个补丁分别 `git apply` 退出 0, `node --check` 退出 0, 产物 SHA-256 依次为 P0-1 `BE2BD90D...`, P0-2 `8DF0F258...`, P0-3 `DB7209C4...`, P0-4 `5A958A37...`, P0-5 `128D9579...`, 均与 R0 快照及 HEAD 不同; 演练目录已删除. 另: `rollback-P1-1.patch` 为 UTF-8 编码的 "R0 -> P1-1" 正向补丁, 以 `-R` 反向应用即可回到 R0.

## 4. 证据边界

- R0 只读取真实工作区并写入 `backup/rollback-T-20261216-01/` 与本文件; 所有补丁应用都在系统临时目录的副本上完成, 演练目录已删除.
- 快照生成后, `server.js`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` 因 P1-1 已改动; `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs` 未改. 以快照文件与 `MANIFEST.json` 为准.
