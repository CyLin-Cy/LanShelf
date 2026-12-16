# T-20261216-15 任务包

状态: current

## 任务编号

T-20261216-15

## 目标

按 `docs/decisions/D-20261216-03-sync-bus-extraction.md` 的方案 B, 把 `public/index.html` 代码层 93 处 `SP.sync` 改名 `SyncBus`; `SP` 字面量里保留 `sync: SyncBus,` 作为兼容别名 (测试与旧调用仍可经 `SP.sync.*` 读同一对象). 行为零变化.

## 背景摘要

T-20261216-14 已把 14 子字段迁到 `const SyncBus`, SP 内 `sync: SyncBus` (同一对象). 本任务把总线代码改为直接访问 `SyncBus`, 使总线不再经全局 `SP` 转发; `SP.sync` 别名留待 5.2 第 5 步 (删旧兼容) 再移除.

## 允许修改的文件

- `public/index.html` (仅代码层 93 处标识符改名; 注释里的 5 处 `SP.sync` 保留)
- `docs/current/ARCHITECTURE.md` 第 7 节
- `docs/decisions/D-20261216-03-sync-bus-extraction.md` (实施记录)
- `docs/work/T-20261216-15/` 下 `report.md`, `status.md`

## 只读范围

`public/parts.json`, `tools/dev/parts.mjs`, 全部 `test/`, `server.js`, `src/`, `tray*.ps1`, 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除

- 不删 `SP.sync` 别名 (留 5.2 第 5 步).
- 不改注释里的 5 处 `SP.sync` 文字 (随文档批次统一清理).
- 不改任何测试 (测试经 `SP.sync.*` 运行时读取, 别名保留即兼容).
- 不改 5.2 第 3/4 步 (`SEC_CONTAINERS`/`SEC_RENDER` 注入, gate 注入).
- 不 commit.

## 做法

用与 `tools/dev/parts.mjs` 同规则的扫描器区分代码/注释/字符串位置, 只在代码位置把 `SP.sync` 换成 `SyncBus` (两者同为 7 字符, 文件长度不变), 从后往前替换以保持偏移.

## 验收标准

1. 代码层 `SP.sync` token 数 93 -> 0, `SyncBus` 引用数相应 +93; 注释 5 处不变.
2. `SP.sync === SyncBus` 仍为 true (别名保留); 14 子字段默认值不变.
3. `analyze()` 仍 711 顶层函数 / 8 轮; `vm.Script` 通过.
4. 文件字节数不变 1352419; CRLF 22348 / 裸 LF 0 / 双 CR 0; 无 BOM.
5. `partlint` 0 违规; `fwlint` 零全角; `commentlint` 5 处; `runall --only=doc` 6/6; `themelint` 10 项; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0.
6. 真实 `logs/` 与 `config/` 未变; PID 10724/16420 存活; 未 commit.

## 检查命令

```text
node test/partlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
```

## 证据要求

结论标 `[实测]` / `[读码]`, 给出改名计数, 别名同一性, 复跑计数.

## 基线

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 改前 1352419 字节, SHA-256 `5AC0D41BFE2957E604BF7A8B683A0261F95A96D969806DFBD71ACE5A1576F615`
- 快照 `backup/rollback-T-20261216-15/` (5 份 + MANIFEST.json)