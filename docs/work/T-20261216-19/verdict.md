# T-20261216-19 验收结论

验收者: verifier-26

验收时间: 2026-12-16 15:22 +08:00

结论: PASS-WITH-NOTES

## 1 复核项结果

### (a) 文件形态与哈希

| 对象 | 声称值 | 实测值 | 判定 |
| --- | --- | --- | --- |
| `public/index.html` | 1324733 字节, SHA-256 `555672386B04F6605644A2C47EB34BBF31754B72AAE1CE6AC425C1059D4E13FE`, CRLF 21845, 裸 LF 0, 双 CR 0, 无 BOM, 21845 行 | 1324733 字节, SHA-256 `555672386B04F6605644A2C47EB34BBF31754B72AAE1CE6AC425C1059D4E13FE`, CRLF 21845, 裸 LF 0, 双 CR 0, 无 BOM, 按换行切分去掉末尾空项 21845 行, 末尾有换行 | 吻合 `[实测]` |
| 快照 `backup/rollback-T-20261216-19/public__index.html` | 1324263 字节, SHA-256 `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0`, CRLF 21840 | 1324263 字节, SHA-256 `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0`, CRLF 21840, 裸 LF 0, 双 CR 0, 无 BOM, 21840 行 | 吻合 `[实测]` |
| `public/parts.json` | 18914 字节, `C63368A3...3265F`, 675 函数, 74/328/273 | 18914 字节, SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`, 与快照逐字节相同; analyze 计数 74/328/273, 合计 675 | 吻合 `[实测]` |
| `server.js` | `B8147101...4DD9`, 749145 字节 | 749145 字节, SHA-256 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`, 与快照逐字节相同 | 吻合 `[实测]` |
| `test/syncgatecheck.mjs` | 8276 字节, `EF4FF423...F21E4` | 8276 字节, SHA-256 `EF4FF42389BB47192F67B1B6C71274207597F0502F39A64770856F4BE02F21E4`, 运行 31/0 | 吻合 `[实测]` |
| `test/synclive.mjs` | 46345 字节, `A281936D...AE66`, 仅第 284 行改动 | 46345 字节, SHA-256 `A281936DB137EEFFA34D3C111C63C6199FBDCADCF5AC8D7956CB35896023AE66`; 快照 46337 字节 `255036E9...09BCA`; 差异仅第 284 行 | 吻合 `[实测]` |
| `test/runall.mjs` | 48510 字节, `60E7D79A...7AB0` | 48510 字节, SHA-256 `60E7D79A35C0138B7150580651950BDBCDC3864786450C2899AB8587889A7AB0`; 快照 48231 字节 `D56E0881...F496` | 吻合 `[实测]` |
| `docs/current/ARCHITECTURE.md` | 20241 字节, `7F4DE4A6...1F0E` | 20241 字节, SHA-256 `7F4DE4A6D49C12CFD8E15981109C2028253CF63999FB537F819E8C84DA181F0E`; 快照 19502 字节 `ECA8FB46...5BC0` | 吻合 `[实测]` |
| `docs/decisions/D-20261216-02-frontend-state-ownership.md` | 56572 字节, `8752FBB2...09D3` | 56572 字节, SHA-256 `8752FBB2E193022DF9C45F3A7A7FEB749BD3152E44A5860991164F51239409D3`; 快照 56087 字节 `B6B7D5B9...CECA` | 吻合 `[实测]` |
| `test/sputilcheck.mjs` | 未变 | 17251 字节, SHA-256 `26F2115B557953C74602320C72E2F7CD98AB61DE755DBD4A36653055A59AB289`, 与快照逐字节相同 | 吻合 `[实测]` |
| `test/syncwiringcheck.mjs` | 未变 | 7100 字节, SHA-256 `0320F1A988FE03C1A5BDD0D06D698FFFFDEF9484808C5F94E0D753FE5D74056B`, 与 T-18 manager-close 记录值相同; mtime 07:00:57Z 早于 T-19 改动 | 吻合 `[实测]` + `[推断]` |
| `test/selftest.js` | 未变 | 149237 字节, SHA-256 `73653D6D5E13E45339F8C4C3E4933123B450375795EBA141AE963E9110A0AAA1`, mtime 06:18:45Z 早于 T-19 改动; T-19 MANIFEST 未收录该文件, 无同任务快照可比 | mtime 吻合 `[实测]`, 内容未变 `[推断]` |

快照目录: `backup/rollback-T-20261216-19/` 共 9 个文件 (8 个快照 + MANIFEST.json), 8 个快照的字节数与 SHA-256 逐个与 MANIFEST 一致; MANIFEST 的 head 为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`. `[实测]`

### (b) 改动面

`[实测]` 用 `git diff --no-index --unified=1` 对 T-19 快照与当前文件逐行比对, 并用脚本从快照按预期改动重建后与当前字节比较:

- `public/index.html`: 22 个 hunk, 新增 27 行, 删除 22 行. 组成:
  - 新增 5 行: 2 行注释 + 3 行 `const SyncGate = {\r\n  isAdmin: () => !!SP.admin,\r\n};`, 位于 `SyncDom` 的闭合 `};` 之后, 下接 `function spSyncRenderQueue`, 中间无空行.
  - 17 个 gate 替换: 14 处 `gate: () => !!SP.admin,` -> `gate: () => SyncGate.isAdmin(),` (cleancfg, covercfg, playcfg, searchcfg, sridx, everything, prevmove, jobs, conv, adm, sess, roots, browse, users); 3 处复合 `gate: () => !!SP.admin && !spSecDenied('search'|'log'|'audit'),` -> `gate: () => SyncGate.isAdmin() && !spSecDenied(...)` (evwait, log, audit).
  - 2 处守卫替换: `spSyncScheduleRetry` 首条件 `!SP.admin` -> `!SyncGate.isAdmin()`; `spSyncConnect` 首条件 `!SP.admin` -> `!SyncGate.isAdmin()`.
  - 3 处注释口径更新: `spSyncConnect` 头注释, `spSyncInvalidate` 中 gate 例子 `!!SP.admin && !spSecDenied('log')`, `cleancfg` 注释 `gate 取 SP.admin`.
  - 另行按同样改动从快照重建: 结果 1324733 字节, 与当前文件逐字节相等 (True). 无预期外改动.
- `test/synclive.mjs`: 1 个 hunk, 新增 1 行 / 删除 1 行, 仅第 284 行静态断言由 `!!SP.admin` 改为 `SyncGate.isAdmin()` 形态.
- `test/runall.mjs`: 1 个 hunk, 新增 2 行 / 删除 0 行: 1 行注释 + 1 条 `{ id: 'syncgatecheck', file: 'syncgatecheck.mjs', base: false, ... }` (现第 372 行, 在 `syncwiringcheck` 之后, `SUITES` 末尾). 无其它条目改动 `[读码]` + diff `[实测]`.
- `docs/current/ARCHITECTURE.md`: 1 个 hunk, 新增 1 行 / 删除 0 行, 第 89 行为 T-19 条目, 位于第 7 节 T-18 条目之前.
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 1 个 hunk, 新增 2 行 / 删除 0 行: 第 21 行实施记录 (T-19) 与 1 行空分隔行, 位于 T-18 实施记录之后. 其余 556 行未动.

### (c) 行为等价性

1. `[实测]` 从当前 `public/index.html` 抽取 `const SyncGate = { ... };` 源码, 在 vm 上下文中执行并 `this.SyncGate = SyncGate` 暴露: `SP.admin=false` -> `isAdmin()===false`; `SP.admin=true` -> `isAdmin()===true`. 另测 0/1/空串/非空串/null/undefined: 结果分别为 false/true/false/true/false/false, 与 `!!SP.admin` 强制布尔语义一致.
2. `[实测]` 17 个 gate 表达式对拍: 从当前文件与快照分别解析 `spSyncRegisterSpecs` 内 19 个 `spSyncReg('name', ...)` 块的 `gate: () => ...` 表达式 (括号与字符串感知), 14 个简单 + 3 个复合 + 2 个对照 (thumb `true`, bgchip `jobsByRel` 表达式). 在 `SP.admin` in {false,true} 与 `spSecDenied` 桩返回 in {false,true} 的全部组合下, 旧表达式取自快照原文, 新表达式取自当前原文并在含真实源码 SyncGate 的 vm 上下文中求值: 68 组合 (14x4 + 3x4) 0 差异; 对照 8 组合同样 0 差异; 合计 76 组合 0 差异. thumb 为 `gate: () => true`, bgchip gate 文本新旧逐字相同, 未动.
3. `[实测]` 守卫对拍: `spSyncScheduleRetry` 旧 `if (!SP.admin || SyncBus.retryTimer || SyncBus.stopped) return;` -> 新 `if (!SyncGate.isAdmin() || SyncBus.retryTimer || SyncBus.stopped) return;`; `spSyncConnect` 旧 `if (!SP.admin || SyncBus.conn || SyncBus.retryTimer || SyncBus.stopped) return;` -> 新 `if (!SyncGate.isAdmin() || SyncBus.conn || SyncBus.retryTimer || SyncBus.stopped) return;`. 两个函数体旧新各抽守卫条件在 vm 中按 `SP.admin` x `retryTimer`/`conn` x `stopped` 共 8 组合求值, 差异 0. 两函数体内 `SP.admin` 旧各 1 次, 新 0 次 `[实测]`.
4. `[实测]` `SP.admin` 写点: 旧新均为 6 处, 行内容逐字相同 (`SP.admin = false;` 5 处, `SP.admin = true;` 1 处), 所在函数经当前读码确认: 第 8770 行 `spFetch`, 第 9353 行 `spSyncAuthLeave`, 第 10081 行 `spLogout`, 第 17196 行与第 17200 行 `spLoadConfig`, 第 18465 行 `spOnAdmin` (相对快照行号整体 +5, 系定义块插入所致, 内容与函数归属未变) `[读码]` + `[实测]`.
   - 标识符 token 口径 (去注释与字符串): `SP.admin` 旧 51 -> 新 33; 其中 19 处为 gate/guard 读取替换, 新增 1 处为 SyncGate 定义体内部读取; 非 gate 业务读点旧 51-19-6=26, 新 33-1-6=26, 数量未减 `[实测]`.
   - 原始字符串口径: `SP.admin` 旧 59 -> 新 40 (注释中 8 -> 7 处).
   - `spSyncRegisterSpecs` 体内 `SP.admin`: 旧 18 -> 新 0.
   - 全文 `SyncGate.isAdmin()` 22 次 = 19 代码 (17 gate + 2 guard) + 3 注释 (第 9358, 9475, 9631 行), 与声称一致 `[实测]`.
   - 全文 `gate: () =>` 旧新均 19 个; 旧形态 `gate: () => !!SP.admin` 当前 0 次 `[实测]`.

### (d) 语法与结构

- `[实测]` `analyze(当前 public/index.html)`: 675 个顶层函数, rounds 8, 归属 home 74 / set 328 / both 273; 快照 analyze 同样 675 / 8 / 74-328-273; 新旧顶层函数名列表逐项相同; `public/parts.json` counts 74/328/273 共 675 键, 与实测一致.
- `[实测]` 主脚本 `new vm.Script(res.script)` 编译通过 (无异常).
- `[实测]` `node --check server.js` 退出码 0.
- `[实测]` `public/parts.json` 与快照逐字节相同, SHA-256 未变.

### (e) 测试复跑

复跑环境: Node v26.15.0, 工作目录 `E:\LanShelf`, 所有命令逐个执行并记录退出码 `[实测]`.

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/syncgatecheck.mjs` | 0 | 通过 31 条, 失败 0 条 |
| `node test/syncwiringcheck.mjs` | 0 | 通过 40 条, 失败 0 条 |
| `node test/sputilcheck.mjs` | 0 | 通过 180 条, 失败 0 条 |
| `node test/partlint.mjs` | 0 | 3 项通过, 0 处违规; counts 74/328/273; 顶层 let 122 (仅报告) |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 421 文件, 零全角 |
| `node test/commentlint.mjs` | 1 | 扫描 115 文件, 违规 5 处 (基线 32), 均既有: `public/index.html:12134`, `public/index.html:12623`, `test/measure-q1.mjs` 2 项, `test/setcheck.mjs:4361`; 既定行为 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 (commentlint 5 处容忍, fwlint 421 零全角, versionlint, themelint, partlint, changeloglint) |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处定义一致 |
| `node test/docacheck.mjs` | 0 | 通过 36 条, 失败 0 条 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |

说明: `fwlint` 文件数 421 为本次运行当次输出, 随文档新增增长 (report 记为 419), 属动态计数, 非数值不符 `[实测]`.

### (f) 隔离与不越界

- `[实测]` HEAD 验收前后均为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit. 工作区有此前任务遗留的未提交改动与未跟踪文件 (如 `public/parts.json`, `server.js`, `test/selftest.js`, `docs/work/T-20261216-18/` 等), 属既有状态, 与 T-19 交付面无关.
- `[实测]` 真实 `logs/` 验收前后清单 (大小与 mtime 均未变): `admin-audit.log` 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` (直接读取字节复算); `server.diag.log` 175266 字节; `server.err.log` 0 字节; `tray.log` 131897 字节; `server.out.log` 目录项 164900 字节, mtime 2026-12-16T07:04:53Z, 但该文件尾部可见 15:19:53 至 15:21:23 每 30 秒一条 `GET 200 /api/stats` (PID 16420 既有轮询), 属实况外行为, 仅观察.
- `[实测]` 直接读取 `server.diag.log`, `server.err.log`, `server.out.log` 做哈希时被运行实例文件占用拒绝, 只核对了长度与 mtime (见第 3 节).
- `[实测]` PID 10724 与 16420 验收前后均存活, 启动时间未变 (2026/12/15 10:08:33 与 2026/12/15 2:07:06).
- `[实测]` `config/` 8 个文件的字节数, SHA-256, mtime 与 T-19 MANIFEST 的 config 段 8/8 一致.
- `[实测]` `backup/rollback-T-20261216-19/` 8 个快照文件字节数与 SHA-256 与 MANIFEST 8/8 一致; 目录内另有 MANIFEST.json.
- `[实测]` `test-manual/` 380 个文件, 名称匹配 `t16`/`t17`/`t18`/`t19` 的为 0; `git status --porcelain -- test-manual` 无输出; 最新文件 mtime 为 2026-12-15T15:31:42Z, 无 T-19 时间窗 (2026-12-16T07:14Z 起) 内修改或新增的文件.
- `[实测]` 本次验收临时脚本全部放在 `%TEMP%\v26\`, 未在仓库内创建任何临时文件; 仓库内于验收窗口内仅新增本 `verdict.md` (由本验收者写入).

## 2 发现的问题

- S-1 (非阻塞, 报告措辞): `docs/work/T-20261216-19/report.md` 第 10 行写 "在 `const SyncDom = {...};` 之后插入 5 行 (4 行注释 + `const SyncGate = ...` 3 行 + 1 空行)". 实测 diff 为新增 5 行, 组成是 2 行注释 + 3 行定义 (`const SyncGate = {`, `isAdmin: () => !!SP.admin,`, `};`), 无额外空行 (总行数 21840 -> 21845, 净增 5 行). 总数 "5 行" 正确, 括号内拆分 (4+3+1) 与实际不符. 影响: 仅文字描述, 不影响代码, 文件形态或行为判定. 建议: 更正该括号内描述为 "2 行注释 + 3 行定义".

除 S-1 外未发现其它问题.

## 3 未能验证的部分

- `logs/server.diag.log`, `logs/server.err.log`, `logs/server.out.log` 的 SHA-256 未直接复算: 三个文件被运行中实例独占打开, 字节读取被拒绝. 已用目录项长度与 mtime 核对前四文件未变, 并用尾部读取确认 `server.out.log` 仍在被 PID 16420 写入 `/api/stats` 轮询行 `[实测]`; 三个文件内容是否逐字节未变属 `[推断]`.
- `test/selftest.js` 与 `test/syncwiringcheck.mjs` 不在 T-19 MANIFEST 内, 没有同任务快照可做字节级 diff; 未变结论依据为 mtime 早于 T-19 改动 (06:18:45Z / 07:00:57Z 对比 07:14:30Z 起) 以及 syncwiringcheck 哈希与 T-18 结案记录一致 `[推断]` + `[实测]`.
- 未在真实浏览器中对 `/` 与 `/settings` 逐分区做额外的门控交互回归; 等价性结论来自源码级 vm 对拍 (76 组合), `synclive` 120/0 与 `selftest` 284/0 复跑 `[实测]`, 更广的交互路径不在本任务检查命令范围内.

## 4 结论理由

- (a) 全部声称的字节数, SHA-256, 行尾指标, 行数, 快照哈希, 配置哈希实测吻合.
- (b) 改动面仅有预期内的插入与替换: 从快照按预期改动重建后与当前文件逐字节相等; 其它文件差异仅限新增条目, 未发现预期外改动.
- (c) `SyncGate.isAdmin()` 与 `!!SP.admin` 在 vm 中对拍 0 差异 (17 个 gate 共 68 组合, 对照 8 组合, 守卫 16 组合); 写点 6 处与业务读点 26 处保持不变.
- (d) 结构与语法检查全部吻合: 675 函数 / 8 轮 / 74-328-273, 主脚本编译通过, `server.js` 语法通过, `parts.json` 未变.
- (e) 13 条命令复跑结果与预期逐项一致 (含 commentlint 5 处既有违规的既定退出码 1).
- (f) HEAD, 配置, 备份, 进程, test-manual 隔离核对全部吻合.

全部验收项吻合且行为等价, 唯一观察 S-1 属报告措辞层面, 不影响交付正确性. 结论为 PASS-WITH-NOTES.
