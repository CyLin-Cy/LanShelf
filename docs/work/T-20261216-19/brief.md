# T-20261216-19 任务包

状态: current

## 任务编号

T-20261216-19

## 目标

按 `D-20261216-02` 第 5.2 节第 4 步: 把同步总线内对 `SP.admin` 的 gate 判读收口为注入式适配器 `const SyncGate = { isAdmin: () => !!SP.admin };`; 总线内的 gate 判读改经 `SyncGate.isAdmin()`, 行为零变化. 不新增 / 删除顶层函数.

## 背景摘要

T-20261216-18 已完成 5.2 第 3 步 (SEC_CONTAINERS/SEC_RENDER 合并为 SyncWiring). 当前 `public/index.html` 总线内对 `SP.admin` 的判读共 19 处:
- `spSyncRegisterSpecs` 内 17 个 spec 的 `gate` (14 个 `gate: () => !!SP.admin,`, 3 个 `gate: () => !!SP.admin && !spSecDenied('search'|'log'|'audit'),`); 另 1 个 `thumb` spec 是 `gate: () => true,` 与 1 个 `bgchip` 是 `gate: () => [...jobsByRel.values()].some(...)`, 不读 SP.admin, 不动.
- `spSyncScheduleRetry` 第 1 个条件 `!SP.admin`.
- `spSyncConnect` 第 1 个条件 `!SP.admin`.
非 gate 的 `SP.admin` 写点 (`spSyncAuthLeave` 的 `SP.admin = false`, `spFetch` 401 分支, `spLogout`) 与 `SP.admin` 业务读点 (`spAuthRender` 等) 不在本步范围.
`test/synclive.mjs` 第 284 行静态断言 `evBlock.includes("gate: () => !!SP.admin,")` 需同步改为 `SyncGate.isAdmin()` 形态.

## 允许修改的文件

- `public/index.html` (新增 `const SyncGate` 紧邻 `SyncDom`; 19 处 gate/判读改写; 4 处注释口径)
- `test/synclive.mjs` (第 284 行静态断言口径, 若必要)
- `test/syncgatecheck.mjs` (新建: 静态结构 + vm 行为对拍)
- `test/runall.mjs` (SUITES 加 syncgatecheck)
- `docs/current/ARCHITECTURE.md` 第 7 节 (加 T-19 行)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 头部实施记录
- `docs/work/T-20261216-19/` 下 `brief.md`, `report.md`, `status.md`
- `backup/rollback-T-20261216-19/` (回滚快照, 已建)

## 只读范围

`server.js`, `src/`, `tray*.ps1`, `public/sp-util.js`, `public/parts.json` (预期不变 675), 其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除

- 不做 5.2 第 5 步 (删 SP.sync 别名 / 清注释 5 处).
- 不改 `SP.admin` 的写点 (spSyncAuthLeave / spFetch 401 / spLogout) 与 `SP.auth` 读取 (凭据不是 gate).
- 不改 `SyncDom` / `SyncWiring` / `SyncBus` 字段, 不改 19 个 spec 的 fetch / apply / pick / state.
- 不新增 / 删除顶层函数; `parts.json` 预期不变 (675).
- 不 commit / push; 不杀或重启真实服务.

## 做法

1. 在 `const SyncDom = {...};` 之后插入 4-6 行注释 + `const SyncGate = { isAdmin: () => !!SP.admin };`.
2. 用 Node 脚本做 19 处替换 (每处带计数断言): 14 处 `gate: () => !!SP.admin,`; 3 处复合 gate; `spSyncScheduleRetry` 与 `spSyncConnect` 的 `!SP.admin` 条件.
3. 更新相关注释 (spSyncScheduleRetry 头上方无需; `spSyncConnect` 头注释, `spSyncInvalidate` 注释里 gate 例子, `cleancfg` 注释 `gate 取 SP.admin`).
4. 新建 `test/syncgatecheck.mjs`; 更新 `test/synclive.mjs` 静态断言; 注册进 `runall.mjs`.
5. 跑全套件 (同 T-18 清单 + syncgatecheck); 更新 ARCHITECTURE 第 7 节与 D-02 实施记录.

## 验收标准

1. `public/index.html`: `const SyncGate = {` 出现 1 次; `isAdmin: () => !!SP.admin` 出现 1 次; 总线内 19 处判读全部改为 `SyncGate.isAdmin()`; `spSyncRegisterSpecs` 函数体内不再出现 `SP.admin`; `spSyncScheduleRetry` 与 `spSyncConnect` 函数体内不再出现 `SP.admin` 读取 (写点在别的函数, 不计).
2. `SP.admin` 写点 (`SP.admin = false;`) 与业务读点数量不变 (与基线对比, 除 19 处置换成 `SyncGate.isAdmin()` 外无其它 `SP.admin` 变化).
3. 行尾 CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM; `vm.Script` 编译主脚本通过; `analyze()` 仍 675 函数 / 8 轮 / 74-328-273; `parts.json` 未变.
4. 新旧 gate 行为对拍: 以 vm 求值 17 个旧 gate/新 gate 在 `SP.admin` ∈ {false, true} 与 `spSecDenied` 桩返回 {false, true} 的全部组合下结果一致 (复合 gate 3 个); `spSyncScheduleRetry` / `spSyncConnect` 的 `!SP.admin` 等价于 `!SyncGate.isAdmin()`.
5. 套件: `syncgatecheck` 全绿; `syncwiringcheck` 40/0; `sputilcheck` 180/0; `partlint` 3/0; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 5 处既有基线; `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0; `selftest` 284/0.
6. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 静态文件与 admin-audit.log SHA `C6E29767...A41C` 不变 (server.out.log 可能由既有 PID 16420 轮询增长, 仅观察); `config/` 8 文件哈希与 T-19 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-19 临时脚本残留.

## 检查命令

```text
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/sputilcheck.mjs
node test/partlint.mjs
node test/tierlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
node test/selftest.js
```

## 证据要求

结论标 `[实测]` / `[读码]`; 给出改前后字节 / SHA-256 / 行尾指标, 19 处替换计数, 行为对拍结果, 各套件通过 / 失败数, 隔离核对结果.

## 基线

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 改前 1324263 字节 SHA-256 `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0` CRLF 21840
- `test/synclive.mjs` 改前 46337 `255036E9193032F2FC900CB8A125E86272E796C285950807ACF90F177ED09BCA`
- `test/runall.mjs` 改前 48231 `D56E0881EEA1F1D2EA0C10CA739795E9BBC650481166975AB3EFD3D8CC4EF496`
- `docs/current/ARCHITECTURE.md` 改前 19502 `ECA8FB46E31F19B3BBE82BB272CF4015E789783FA9EE170A053341E3192F5BC0`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 改前 56087 `B6B7D5B9AACD51D0DBDB8CAE2642AD505A49D82F108C299F58A67EB0CB73CECA`
- `server.js` 749145 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`
- `public/parts.json` 18914 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`
- 回滚快照 `backup/rollback-T-20261216-19/` (8 文件 + MANIFEST 含 config 8 文件哈希)
