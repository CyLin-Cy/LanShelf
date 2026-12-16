# T-20261216-02 任务包

状态: current

## 任务编号

T-20261216-02

## 目标

修复既有 `test/cachecheck.mjs` 的两处遗留问题: (1) 夹具与 T-20261215-02 P0-4 启动清理行为不一致导致的 1 条失败 (期望 `freed` 含 999 字节 `.tmp` 种子, 实际启动阶段已被 `sweepCacheTmps({ all: true })` 删除); (2) 该套件未隔离日志目录, 运行时向真实 `logs/admin-audit.log` 追加审计行. 不改产品清理语义, 不扩大范围.

## 背景摘要

T-20261216-01 独立验收 verifier-03 在 `docs/work/T-20261216-01/verdict.md` 第 4.1 节与 O2 记录: `node test/cachecheck.mjs` 通过 93 / 失败 1, 失败项 `prevClear 报出腾出的字节(含 .meta 与 .tmp)` 期望 `7016529`, 实得 `7015530`, 差 999 字节; 根因是种子 `play\a1\<40hex>.mp4.999.888.tmp` (999B) 在服务启动阶段已被 P0-4 的 `sweepCacheTmps({ all: true })` 删除, 所以 `prevClear` 只统计到 7 个缓存文件与 3 个 `.meta`. 该套件只设置临时 `LANSHELF_DATA`, `LANSHELF_CACHE`, `BROWSE_ROOT`, 未设置 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`, 其子实例向真实 `logs/admin-audit.log` 追加审计行 (mtime 变为 2026-12-16 02:06:59). 管理者结案 `docs/work/T-20261216-01/manager-close.md` 决定另立本任务处理这两项.

## 允许修改的文件

- `test/cachecheck.mjs` (仅夹具与隔离; 不削弱断言覆盖)
- `docs/current/CONFLICTS.md` (仅追加或更新本任务记录; 不顺带改 C-01 至 C-19)
- `docs/work/T-20261216-02/` (本任务文档)

## 只读范围

- `server.js` 及 `docs/current/ARCHITECTURE.md`, `AGENTS.md`, `docs/current/README.md`, 既有任务包与历史资料.

## 明确排除的事项

- 不改 `server.js` 的 P0-4 启动清理行为或任何产品代码; 不修改 `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/p1lock.mjs`, `test/trimplan.mjs`, `test/runall.mjs`.
- 不处理 `CONFLICTS.md` 的 17 个既有 `open` 项; 不做四项模块提取或第 4 阶段重构.
- 不执行 `git add`, `git commit`, `git push`; 不改真实 `config/`, 真实缓存, 真实日志或运行中服务 (PID 10724, 16420).
- 不写入任何调试账号凭据.

## 已知候选事实(修改前须按当前磁盘复核)

- `[实测]` `node test/cachecheck.mjs` 当前 通过 93 / 失败 1; 失败项与上述根因已由 verifier-03 在临时目录复现确认.
- `[读码]` `test/cachecheck.mjs` 第 25 行创建 `tmp`, 第 33-49 行写 `CACHE_SEED` (含 999 字节 `.tmp`), 第 105-115 行启动子实例只设置 `PORT`, `LANSHELF_DATA`, `LANSHELF_CACHE`, `BROWSE_ROOT`; 第 460-463 行 `finally` 停子进程并删除 `tmp`.
- `[读码]` 该套件的种子 `.tmp` 在服务启动前写入 `LANSHELF_CACHE`, 而 P0-4 规定启动阶段全量清理所有遗留 `.tmp`; 因此测试中依赖该 `.tmp` 在 HTTP 流程里仍存在的期望与现行产品行为矛盾.
## 验收标准

1. `node test/cachecheck.mjs` 退出码 0, 失败 0; 不通过删除或放宽 `prevClear` 字节断言来掩盖, 断言仍校验真实清理口径.
2. 夹具修正必须保留对 `.meta` 与 `.tmp` 计数口径的覆盖: 在启动清理之后, `prevClear` 之前通过临时目录直接写入的 `.tmp` 应被 `prevClear` 计入 `freed` (或等效方式), 并保留对 "启动阶段已清掉的半成品不计入 prevClear" 的验证.
3. `test/cachecheck.mjs` 的子实例日志目录与 `LOCALAPPDATA` 指向临时目录; 运行后真实 `logs/` 下任何文件 mtime 与大小不变, 不新增文件.
4. `node test/fwlint.mjs`, `node test/runall.mjs --only=doc`, `git diff --check` 通过; 既有 P0/P1-1 套件 `p0fix`, `p0-gate`, `p1lock` 复跑通过 (证明未破坏).
5. 任务文档 `report.md` 记录实际改动与命令结果; 独立验收者复核.

## 检查命令

```text
node test/cachecheck.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

运行 `cachecheck` 前后记录 `logs/` 各文件长度与 mtime 以验证日志隔离.

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; `[读码]` 注明文件与符号; 不伪造通过.
- 不把真实日志或配置用于故障注入; 临时产物结束清理.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 基线工作区含 T-20261215-01, T-20261215-02 与 T-20261216-01 的未提交改动 (`server.js` SHA-256 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`).
