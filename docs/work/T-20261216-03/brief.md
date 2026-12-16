# T-20261216-03 任务包

状态: current

## 任务编号

T-20261216-03

## 目标

按 `LanShelf 分阶段整改计划` 第 3 阶段剩余要求, 从 `server.js` 提取第一项模块边界 `config-store` (配置持久化基础设施: 原子写, 同步广播回调, 持久化错误语义), 并建立 `src/` 目录. 产品行为保持不变, 不改归一化规则, 不改 HTTP 语义, 不拆会话/缓存策略/任务注册. 新增单元与行为回归, 同步当前契约.

## 背景摘要

T-20261215-02 完成五项 P0; T-20261216-01 完成回滚基线与 P1-1 数据目录独占锁; T-20261216-02 修正 cachecheck 夹具与日志隔离. 三者均已独立验收 [PASS] 并由管理者结案 (`docs/work/T-20261216-02/manager-close.md` 第 18 行决定下一任务为本任务). 原计划第 3 阶段要求 "修清理和并发问题时开始提取 config-store, session-store, cache-policy, task-registry"; 本任务只做第一项.

## 允许修改的文件

- `src/config-store.js` (新增, 唯一新模块)
- `server.js` (仅把配置持久化基础设施改为 require 新模块并保留原函数名/签名)
- `test/configstore.mjs` (新增回归)
- `test/runall.mjs` (只登记新回归)
- `test/docacheck.mjs`, `test/trayhealthcheck.mjs` (仅当模块拆分导致临时副本运行缺少 `src/` 时同步复制逻辑)
- `test/commentlint.mjs` (仅当新模块需要纳入注释检查时加入清单; 若加入, 不得增加违规)
- `backup/rollback-T-20261216-03/` (只新增基线快照)
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (追加本任务记录, 不改 C-01 至 C-20)
- `docs/work/T-20261216-03/` (任务文档)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, 既有任务包, `public/`, `tray.ps1`, `tools/`, `package.json`, `README.md`, `test/README.md`.
- 真实 `config/`, 真实缓存, 真实日志, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改任何配置归一化规则, HTTP 状态码, 日志文案语义, 写盘时机或错误类型; 行为保持等价.
- 不提取 `session-store`, `cache-policy`, `task-registry`; 不动 `server.js` 中路由或业务函数体 (仅允许对调用点做最小适配, 若必须改动须在报告中逐条说明).
- 不执行 `git add`, `git commit`, `git push`; 不改真实配置/缓存/日志; 不杀运行中进程; 不写入调试账号凭据.
- 不改既有 P0/P1-1/cachecheck 测试的断言; `test/p0fix.mjs` 的 `sliceFn` 抽取若因模块化失效, 需先报告并以最小适配解决.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` `server.js` 的配置持久化函数: `writeFileAtomic(file, body)` (约 922 行, 写 `.tmp` + rename, 失败清理并抛出, 成功后 `syncBroadcastForFile(file)` 在 try/catch 内广播), `persistCfgOrThrow(label, writer, cfg)` (约 3873 行, 包装错误为带 `httpStatus=500` 与 `httpMessage` 的 Error 并 log), `sendCfgSaveError(res, e)` (约 10409 行, 有 `httpStatus` 时 `sendError`, 否则 rethrow).
- `[读码]` `syncBroadcastForFile(file)` 依赖 `FILE_SYNC_KEYS` 与 `broadcastInvalidate`; `persistCfgOrThrow` 依赖 `log`. 这两个依赖在模块化时需由调用方注入或保留在 `server.js`.
- `[读码]` `writeFileAtomic` 被 `server.js` 约 15 处调用 (folders/users/admin/theme/search/thumbs/covers/search.idx/meta 缩略图等), 其中 search.idx 等不是配置; 本任务只迁移实现, 不改调用点语义.
- `[读码]` `test/p0fix.mjs` 用 `sliceFn` 从 `server.js` 文本抽取 `planTrim/applyTrim/trimPlayCache/cleanOldThumbs/runAutoClean`, 不涉及上述函数; `test/docacheck.mjs` 复制 `server.js` 到临时 `appDir` 启动并注入埋点, 需要 `src/` 可达; `test/trayhealthcheck.mjs` 只复制 `tray.ps1` 与 `server.js` 到临时 `app`, 需要 `src/` 可达.
- `[读码]` `test/synclive.mjs` 读 `server.js` 文本解析 `FILE_SYNC_KEYS`, `test/admcheck.mjs` 读 `server.js` 文本检查若干函数与文案, 均不涉及被迁移的函数体; 迁移后需复跑确认.
- `[读码]` 当前 `server.js` SHA-256 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未提交.

## 验收标准

1. 新增 `src/config-store.js` (CommonJS, 零第三方依赖), 导出配置持久化基础设施, 至少包含原子写, 持久化错误包装, 保存错误响应转换, 以及广播依赖的注入点; 模块内不读全局 `log`/`broadcastInvalidate`/`FILE_SYNC_KEYS` 等 `server.js` 私有状态.
2. `server.js` 的 `writeFileAtomic`, `persistCfgOrThrow`, `sendCfgSaveError` 改为委托新模块, 保持函数名, 参数, 返回/抛出语义, 日志文案与广播时机一致; 若保留同名包装函数须仅为薄转发.
3. 行为等价证据: `test/configstore.mjs` 新增回归, 覆盖原子写成功与失败清理, 广播回调异常不影响写盘成功, `persistCfgOrThrow` 错误字段与日志, `sendCfgSaveError` 有/无 `httpStatus` 分支; 既有 `p0fix` (含 P0-2 写盘失败注入), `p0-gate`, `p1lock`, `trimplan`, `admit`, `capcheck`, `admcheck`, `admsec`, `cachecheck`, `shutdowncheck` 等复跑通过.
4. 依赖新模块的真实子进程测试通过: `docacheck`, `trayhealthcheck` (如需复制 `src/` 则只改复制逻辑并在报告说明); `versionlint`, `changeloglint`, `fwlint`, `runall --only=doc` 通过.
5. `test/runall.mjs` 登记 `configstore` 为显式按需套件 (`groupOnly: true`), 不进默认全量; `commentlint` 若纳入 `src/config-store.js`, 违规数不超过基线 32.
6. 更新 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 记录本任务; 未提交, 未改真实数据.
7. 独立验收者复核 `[PASS]`; 回滚基线 `backup/rollback-T-20261216-03/` 快照与哈希可核对.

## 检查命令

```text
node test/configstore.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/trimplan.mjs
node test/admit.mjs
node test/capcheck.mjs
node test/admcheck.mjs
node test/admsec.mjs
node test/cachecheck.mjs
node test/shutdowncheck.mjs
node test/versionlint.mjs
node test/changeloglint.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

`docacheck` 与 `trayhealthcheck` 按实际需要运行 (耗时较长, 由验收者决定是否复跑).

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; `[读码]` 注明文件与符号; 不伪造通过.
- 报告记录迁移的函数与依赖注入方式, 既有测试是否改动及原因, 回滚方法.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 工作区含 T-20261215-01, T-20261215-02, T-20261216-01, T-20261216-02 未提交改动; `server.js` SHA-256 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`; 快照在 `backup/rollback-T-20261216-03/`.
