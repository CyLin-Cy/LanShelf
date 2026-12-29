# T-20261229-06 任务包: 共享文件夹并发保存

任务编号: T-20261229-06

任务名称: 修复 /api/roots 并发保存丢更新

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-05: 并发 `POST /api/roots` 时, 后写请求不得用旧快照覆盖先写修改.
2. 在锁内基于最新配置做字段级修改, 或在版本冲突时返回 409.
3. 增加并发保存回归测试.

## 背景摘要

`src/routes/roots.js` 在 `await updateRootsCfg` 之前读取并计算 `next` / `nextOv`; updater 串行化写盘, 但第二个请求仍用旧快照覆盖第一个请求. 审查用真实路由和真实 `createConfigUpdater` 复现: 请求 A 改名, 请求 B 改用户名单, 两者都返回 200, 最终根名回到旧值, 用户名单为新值.

详细证据见桌面审查报告 F-05.

## 覆盖问题

- F-05 [P1]: 并发保存 `/api/roots` 丢更新.

## 允许修改的文件

- `src/routes/roots.js`
- `src/config-update.js` (仅在需要版本/锁语义支持时)
- `test/q03atomiccfg.mjs`, `test/q06routes.mjs`
- 新增并发回归测试文件, 例如 `test/rootsconcurrency.mjs`
- `test/runall.mjs`, `test/README.md`
- `docs/work/T-20261229-06/**`

## 只读范围

- `server.js`, `public/`, `tray*.ps1`, 其他 `src/routes/*`.
- `docs/current/` 作为契约参考.

## 明确排除

- 不改共享文件夹权限模型 (F-01/F-02 属 T-20261229-04).
- 不改前端 dirty 逻辑 (F-06 属 T-20261229-07).
- 不改其他配置文件的 updater.

## 已知候选事实

- `src/routes/roots.js` 在 await 前计算完整 `next` / `nextOv` [读码].
- `createConfigUpdater` 只串行 persist; mutator 使用调用方传入的草稿 [读码].
- 并发探针最终状态为旧根名 + 新用户名单, 两个响应均 200 [实测].

## 验收标准

1. 并发改名和改用户名单时, 两个修改都保留, 或明确返回 409.
2. 并发改隐藏名单, 覆盖规则和删除根时, 不出现静默回退.
3. 保存失败不提交内存, 后续请求仍可继续.
4. 原有 `q03atomiccfg` 和 `q06routes` 通过.

## 检查命令

- `node test/q03atomiccfg.mjs`
- `node test/q06routes.mjs`
- `node test/rootsconcurrency.mjs` (若新增)
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录锁内/锁外的具体改动.
- 提供两个并发请求的最终状态和响应码.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-03.
- 可与 T-20261229-04, T-20261229-08, T-20261229-10 并行, 前提是写范围不重叠.
