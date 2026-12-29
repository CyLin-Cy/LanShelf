# T-20261229-11 任务包: 文档与最终收口

任务编号: T-20261229-11

任务名称: 修正 sessionsView 文档漂移并汇总整改验收

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-16: `docs/current/ARCHITECTURE.md` 的 `sessionsView` 说明与当前 `admPerm` 实现一致.
2. 同步 README 和测试说明中的旧口径.
3. 汇总 T-20261229-04 至 T-20261229-10 的 report / verdict, 形成最终收口.

## 背景摘要

当前 `src/routes/admin-sessions.js` 使用 `admPerm(req, 'sessionsView')`, 支持按账号覆盖; `docs/current/ARCHITECTURE.md` 仍把 `sessionsView` 写成直接读全局 `remotePerms` 的例外. 审查报告 F-16 已记录该漂移.

## 覆盖问题

- F-16 [P3]: ARCHITECTURE 的 `sessionsView` 说明漂移.

## 允许修改的文件

- `docs/current/ARCHITECTURE.md`
- `README.md`
- `test/README.md` (仅文档口径)
- `docs/work/T-20261229-03/**`
- `docs/work/T-20261229-04` 至 `T-20261229-10` 的 status/report/verdict (收口汇总)
- `docs/work/T-20261229-11/**`

## 只读范围

- `server.js`, `src/`, `public/`, `tray*.ps1`, `test/*.mjs`.
- 各执行任务的实际代码和测试结果.

## 明确排除

- 不在本任务修改产品代码.
- 不改权限矩阵默认值, 只修正文档描述.
- 不重写历史任务包和归档文档.

## 已知候选事实

- `src/routes/admin-sessions.js` 使用 `admPerm(req, 'sessionsView')` [读码].
- `docs/current/CONFLICTS.md` C-29 记录该问题已修复 [读码].
- `docs/current/ARCHITECTURE.md` 仍保留旧的 `sessionsView` 例外说明 [读码].

## 验收标准

1. ARCHITECTURE 权限表与当前代码一致, 不再写"直接读全局 remotePerms".
2. README 和测试说明无同类旧口径.
3. 所有执行任务都有 report 和 verdict; 未关闭项在总控 status 中明确列出.
4. 最终全量回归结果记录完整, 工作区只包含预期整改文件.

## 检查命令

- `node test/runall.mjs --only=doc`
- `node test/runall.mjs --iso --tier=full`
- `git status --short`
- `git diff --stat`

## 证据要求

- 文档修改逐条对应代码符号, 不写易漂移行号.
- 最终报告列出各任务状态, 回归结果和残余风险.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-04 至 T-20261229-10 完成.
- 必须在其他任务收口后执行.
