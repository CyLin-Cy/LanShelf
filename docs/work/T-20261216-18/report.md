# T-20261216-18 员工报告

任务编号: T-20261216-18

对应要求: 按 `D-20261216-02` 第 5.2 节第 3 步, 把同步总线的两张模块级接线表 `SEC_RENDER` (8 键) 与 `SEC_CONTAINERS` (7 键) 合并为单一注入点对象 `SyncWiring`, 总线内 7 处引用改经它读取. 行为零变化.

## 修改文件

- `public/index.html`: 1323913 -> 1324263 字节, SHA-256 `2FE99E8F...FBD86` -> `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0`, 行 21835 -> 21840, CRLF 21840, 裸 LF 0, 双 CR 0, 无 BOM.
  - 原 `SEC_RENDER` 块 (12 行, 含 2 行注释) 与 `SEC_CONTAINERS` 块 (6 行) 合并为新块 23 行: 5 行注释 + `const SyncWiring = {` + `render: {` 8 键 + `},` + `containers: {` 7 键 + `},` + `};`.
  - 7 处引用替换 (各命中恰 1 次, 脚本带计数断言): `spSyncRenderHeld` 1, `spSyncRenderFlush` 2 (判空 + 调用), `spSyncRenderFocusTimeout` 1, `spSyncClearAllDirty` 1, `spSyncWatchDirty` 1, `spSyncReg` 1.
  - 1 处注释 (原 9571 行 "远端失效一律走 SEC_RENDER") 改为 "走 SyncWiring.render".
  - 旧标识符 `SEC_RENDER` / `SEC_CONTAINERS` 全文 0 次 (含注释); `SyncWiring` 11 次 (2 注释 + 1 定义 + 8 处访问).
- `test/syncwiringcheck.mjs` (新建): 40 条断言全绿, 无服务无浏览器, 0.4 秒.
- `test/runall.mjs`: SUITES 增 `syncwiringcheck` (base:false, 默认全量).
- `docs/current/ARCHITECTURE.md`: 第 7 节新增 T-18 条目 (置于 T-17 行前).
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 头部新增 T-18 实施记录.
- 快照: `backup/rollback-T-20261216-18/` 12 文件 + MANIFEST (含 config 8 文件哈希), 改动前建立.

## 关键核对

- `[实测]` 改动面: 仅两处结构改动 (定义块合并 + 7 处引用) + 1 处注释; `git diff` 统计为 index.html 单文件; 其余文件未动 (server.js 哈希 `B8147101...4DD9` 不变).
- `[实测]` `SyncWiring.render` 8 键同名同序 (`cache`/`search`/`play`/`admin`/`log`/`global`/`folders`/`users`), `SyncWiring.containers` 7 键同名同序且 7 组选择器数组逐项相等.
- `[实测]` 渲染委托序列: `render.cache()` 调 `spRenderCache` 再 `spRenderThumb`; 其余 7 键各调对应函数, 与迁移前 `SEC_RENDER` 逐键一致.
- `[实测]` 6 个总线函数体内引用形态: `SyncWiring.containers` 1/1/1/1/1 次, `SyncWiring.render` 2 次 (`spSyncRenderFlush`) 与 1 次 (`spSyncReg`); 6 个体内旧表标识符 0 次.
- `[实测]` `analyze()` 仍 675 顶层函数 / 8 轮; `parts.json` 未变 (SHA `C63368A3...3265F`); 主脚本 `vm.Script` 编译通过; `node --check server.js` 通过.

## 实测结果

```text
node test/syncwiringcheck.mjs   通过 40 / 失败 0
node test/sputilcheck.mjs       通过 180 / 失败 0
node test/partlint.mjs          3 项通过 / 0 违规 (675 函数, 74/328/273)
node test/tierlint.mjs          108 通过 / 0 失败
node test/fwlint.mjs            412 文件, 零全角
node test/commentlint.mjs       扫描 114 文件, 违规 5 处 (基线 32, 全既有)
node test/runall.mjs --only=doc SUMMARY 6/6 通过
node test/themelint.mjs         10 项一致
node test/versionlint.mjs       1.10.1 两处一致
node test/docacheck.mjs         通过 36 / 失败 0
node test/synclive.mjs          通过 120 / 失败 0
node test/selftest.js           284 PASS / 0 FAIL
```

## 隔离

- 真实 `logs/` 5 文件长度与 mtime 各套件运行前后均未变; `admin-audit.log` 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`.
- 真实 `config/` 8 文件哈希与 T-18 MANIFEST 基线 0 不符.
- PID 10724 与 16420 存活; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 commit.

## 未做与说明

- 未做 5.2 第 4 步 (SP.admin gate 注入) 与第 5 步 (删 SP.sync 别名 / 清注释 5 处).
- 未改 SyncDom, 未改 SyncBus 字段, 未改 19 个 spec 的 gate / fetch / apply.
- 过程中两次脚本自检拦下 (锚点 EOL 口径 / 新注释内自含旧标识符), 均在写盘前中止, `public/index.html` 保持基线哈希, 未产生半成品.
- `test-manual/` 本轮临时脚本已删.
