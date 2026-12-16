# T-20261216-19 员工报告

任务编号: T-20261216-19

对应要求: 按 `D-20261216-02` 第 5.2 节第 4 步, 把同步总线内对 `SP.admin` 的 gate 判读收口为注入式适配器 `const SyncGate = { isAdmin: () => !!SP.admin };`, 行为零变化.

## 修改文件

- `public/index.html`: 1324263 -> 1324733 字节, SHA-256 `B12FB716...C3DF0` -> `555672386B04F6605644A2C47EB34BBF31754B72AAE1CE6AC425C1059D4E13FE`, 行 21840 -> 21845, CRLF 21845, 裸 LF 0, 双 CR 0, 无 BOM.
  - 在 `const SyncDom = {...};` 之后插入 5 行 (2 行注释 + 3 行定义: `const SyncGate = {`, `  isAdmin: () => !!SP.admin,`, `};`).
  - 17 个 spec gate 改写: 14 个 `gate: () => !!SP.admin,` -> `gate: () => SyncGate.isAdmin(),`; 3 个复合 `gate: () => !!SP.admin && !spSecDenied('search'|'log'|'audit'),` -> `gate: () => SyncGate.isAdmin() && !spSecDenied(...)`.
  - `spSyncScheduleRetry` / `spSyncConnect` 的 `!SP.admin` 守卫 -> `!SyncGate.isAdmin()`.
  - 3 处注释口径更新: `spSyncInvalidate` 的 gate 例子, `cleancfg` 的 `gate 取 SP.admin`, `spSyncConnect` 的 `SP.admin 为假时不发请求`.
  - 旧 `gate: () => !!SP.admin` 0 残留; `SyncGate.isAdmin()` 全文 22 次 (19 代码 + 3 注释); `SP.admin` 写点仍 6 处; 全文件 `gate: () =>` 仍 19 个.
- `test/synclive.mjs`: 第 284 行静态断言 `evBlock.includes("gate: () => !!SP.admin,")` -> `evBlock.includes("gate: () => SyncGate.isAdmin(),")`. 改后 46345 字节, SHA-256 `A281936DB137EEFFA34D3C111C63C6199FBDCADCF5AC8D7956CB35896023AE66`.
- `test/syncgatecheck.mjs` (新建): 31 条断言全绿, 不启动服务. 覆盖: SyncGate 定义 1 次且形态逐字, `spSyncRegisterSpecs` 内 17 个 gate 改写形态 (14 简单 + 3 复合) 与 18 次含注释计数, 体内 SP.admin 0 次, thumb 的 `gate: () => true` 与 bgchip 的 `jobsByRel` gate 未动, 两个 guard 函数体内 SyncGate 各 1 次且 SP.admin 0 次, 全文计数 (22 / 写点 6 / gate 19 / 无残留), 行为对拍 (14 简单 x 4 组合 56 + 3 复合 x 4 组合 12 = 68 组合一致), 源码 SyncGate 在 vm 中 admin=false -> false / admin=true -> true, analyze 675/8, 主脚本 vm.Script 通过.
- `test/runall.mjs`: SUITES 增 `syncgatecheck` (base:false, 默认全量).
- `docs/current/ARCHITECTURE.md`: 第 7 节新增 T-19 条目 (置于 T-18 行前).
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 头部新增 T-19 实施记录.
- 快照: `backup/rollback-T-20261216-19/` 8 文件 + MANIFEST (含 config 8 文件哈希), 改动前建立.

## 关键核对

- `[实测]` 19 处替换: 14 简单 gate + 3 复合 gate + 2 guard, 每处替换带"恰 1 次"断言通过.
- `[实测]` `SP.admin` 写点 6 处未动 (spFetch 401 分支, spSyncAuthLeave, spLogout, spLoadConfig 两处, spOnAdmin); 业务读点 (渲染/加载/事件处理器) 未动.
- `[实测]` `SP.admin` 在 `spSyncRegisterSpecs` 体内 0 次, 在 `spSyncScheduleRetry` / `spSyncConnect` 体内 0 次.
- `[实测]` `analyze()` 仍 675 函数 / 8 轮; `parts.json` 未变 (`C63368A3...3265F`); 主脚本 `vm.Script` 编译通过.
- `[实测]` 无新增或删除顶层函数; `SyncGate` 是顶层 const 对象, 不计入 parts 函数表.

## 实测结果

```text
node test/syncgatecheck.mjs   通过 31 / 失败 0
node test/syncwiringcheck.mjs 通过 40 / 失败 0
node test/sputilcheck.mjs     通过 180 / 失败 0
node test/partlint.mjs        3 项通过 / 0 违规 (675 函数, 74/328/273)
node test/tierlint.mjs        108 通过 / 0 失败
node test/fwlint.mjs          419 文件, 零全角
node test/commentlint.mjs     扫描 115 文件, 违规 5 处 (基线 32, 全既有)
node test/runall.mjs --only=doc SUMMARY 6/6 通过
node test/themelint.mjs       10 项一致
node test/versionlint.mjs     1.10.1 两处一致
node test/docacheck.mjs       通过 36 / 失败 0
node test/synclive.mjs        通过 120 / 失败 0
node test/selftest.js         284 PASS / 0 FAIL
```

## 隔离

- 真实 `logs/` 5 文件长度与 mtime 各套件运行前后均未变; `admin-audit.log` 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`.
- 真实 `config/` 8 文件哈希与 T-19 MANIFEST 基线 0 不符.
- PID 10724 与 16420 存活; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 commit.

## 未做与说明

- 未做 5.2 第 5 步 (删 SP.sync 别名 / 清注释 5 处).
- 未改 SP.admin 写点, SP.auth 读取, SyncDom / SyncWiring / SyncBus / spec 的 fetch/apply/pick/state.
- `test/synclive.mjs` 只改 1 行静态断言 (非 SP.admin 迁移点), 其它浏览器组未整组复跑.
