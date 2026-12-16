# T-20261216-18 任务包

状态: current

## 任务编号

T-20261216-18

## 目标

按 `D-20261216-02` 第 5.2 节第 3 步: 把同步总线的两张模块级接线表 `SEC_RENDER` (8 键) 与 `SEC_CONTAINERS` (7 键) 合并到一个单一注入点对象 `SyncWiring` (`render` / `containers` 两个子表), 总线内所有对两张表的引用改经 `SyncWiring` 读取; 行为零变化, 不新增 / 删除顶层函数.

## 背景摘要

T-20261216-14 已把 14 子字段迁到 `const SyncBus`; T-20261216-15 已把代码层 93 处 `SP.sync` 改名 `SyncBus`; T-20261216-12 已把 4 个触达 DOM 的总线函数改经 `SyncDom`. 当前 `SEC_RENDER` (8912-8921 行) 与 `SEC_CONTAINERS` (8929-8934 行) 仍是模块级 const, 被以下 7 处引用:
- `SEC_CONTAINERS`: `spSyncRenderHeld` (1), `spSyncRenderFocusTimeout` (1), `spSyncClearAllDirty` (1), `spSyncWatchDirty` (1)
- `SEC_RENDER`: `spSyncRenderFlush` (2: 判空 + 调用), `spSyncReg` (1: 派生默认 render)
本任务把两张表收进 `const SyncWiring = { render: {...}, containers: {...} };`, 上述 7 处改为 `SyncWiring.render` / `SyncWiring.containers`; 注释里 `SEC_RENDER` 字样一并更新.

## 允许修改的文件

- `public/index.html` (定义块合并为 SyncWiring; 7 处引用与 1 处注释)
- `test/syncwiringcheck.mjs` (新建: 静态接线断言 + SyncWiring 结构 / 键值 / 调用顺序的 vm 验证)
- `test/runall.mjs` (SUITES 加 syncwiringcheck)
- `docs/current/ARCHITECTURE.md` 第 7 节 (加 T-18 行)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 头部实施记录
- `docs/work/T-20261216-18/` 下 `brief.md`, `report.md`, `status.md`
- `backup/rollback-T-20261216-18/` (回滚快照, 已建)

## 只读范围

`server.js`, `src/`, `tray*.ps1`, `public/sp-util.js`, `public/parts.json` (预期不变, 仍 675), `test/synclive.mjs`, `test/selftest.js`, 其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除

- 不做 5.2 第 4 步 (SP.admin gate 注入), 不做第 5 步 (删 SP.sync 别名 / 清注释).
- 不改 SyncDom, 不改 SyncBus 字段, 不改 19 个 spec 的 gate / fetch / apply.
- 不新增 / 删除顶层函数; `parts.json` 预期不变 (675).
- 不 commit / push; 不杀或重启真实服务.

## 做法

1. 用 Node 脚本按行号合并定义块 (保持 CRLF 全文), 逐处替换 7 个引用与 1 处注释, 每处替换带计数断言 (=1).
2. 新建 `test/syncwiringcheck.mjs`: 断言 index.html 不再出现 `SEC_CONTAINERS` / `SEC_RENDER` 标识符; `SyncWiring` 对象在 vm 中求值 (注入 spRenderCache 等桩), 断言 render 8 键与基线逐键同名同序, containers 7 键与基线逐键相等; 调用 `render.cache()` 按序调 spRenderCache 再 spRenderThumb; 7 个总线函数体内 `SEC_CONTAINERS`/`SEC_RENDER` 计数为 0 且 `SyncWiring` 出现次数符合预期.
3. 重跑测试与文档检查; 写 report/status; 更新 ARCHITECTURE 与 D-02 实施记录.

## 验收标准

1. `public/index.html` 中 `SEC_RENDER` / `SEC_CONTAINERS` 文本出现 0 次 (含注释); `const SyncWiring = {` 出现 1 次, 含 `render: {` 与 `containers: {` 两个子表; render 8 键, containers 7 键, 键值与基线逐字一致.
2. 7 处引用均为 `SyncWiring.render[sec]` / `SyncWiring.containers` / `SyncWiring.containers[sec]`; `spSyncReg` 的默认 render 派生仍为 `if (!spec.render && SyncWiring.render[sec]) spec.render = () => spSyncRenderQueue(spec);`.
3. 行尾 CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM; `vm.Script` 编译主脚本通过; `analyze()` 仍 675 函数 / 8 轮 / 74-328-273; `parts.json` 未变 (SHA `C63368A3...3265F`).
4. `node test/syncwiringcheck.mjs` 全绿; `sputilcheck` 180/0; `partlint` 3/0; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 5 处既有基线; `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0; `selftest` 284/0.
5. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 静态四文件不变, `admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 不变 (server.out.log 可能由既有 PID 16420 轮询增长, 仅观察不视为失败); `config/` 8 文件哈希与 T-18 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-18 临时脚本残留.

## 检查命令

```text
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

结论标 `[实测]` / `[读码]`; 给出改前后字节 / SHA-256 / 行尾指标, 7 处替换逐项, 各套件通过 / 失败数, 隔离核对结果.

## 基线

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 改前 1323913 字节 SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86` CRLF 21835
- `public/parts.json` 改前 18914 字节 SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F` (675, 74/328/273)
- `PROJECT-MAP.md` 改前 25291 `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`
- `docs/current/ARCHITECTURE.md` 改前 18839 `700934830B9E86E68903329B57D2DD3E029A3790DC4ABC53552F65BC1D0EF72A`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 改前 55602 `FDB8E9D981DECFFF10084FCAE9BB5B1BD9B8C391B7255221FD31B4B7F66AF9DF`
- `server.js` 749145 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`
- 回滚快照 `backup/rollback-T-20261216-18/` (12 文件 + MANIFEST 含 config 8 文件哈希)
