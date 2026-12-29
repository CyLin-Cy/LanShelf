# T-20261229-10 任务包: 托盘监督器

任务编号: T-20261229-10

任务名称: 修复快速退出计数清零和退出码解析误匹配

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-14: 健康探活成功不得无条件清零快速退出计数.
2. 修复 F-15: 退出码解析不得匹配访问日志里的"退出码 0".
3. 增加托盘监督器状态机回归.

## 背景摘要

审查用隔离 PowerShell 探针复现:

- `Health-OnProbeResult $true ''` 把 `RapidExitCount` 从 2 清为 0.
- `server.out.log` 含访问日志 `GET 200 /api/search?q=退出码 0&kind=` 时, `Get-ServerExitCode` 返回 0, `Exit-Decide` 返回 `none`.

详细证据见桌面审查报告 F-14, F-15.

## 覆盖问题

- F-14 [P2]: 健康探活成功无条件清零快速退出计数.
- F-15 [P3]: 退出码解析匹配访问日志文本.

## 允许修改的文件

- `tray-supervisor.ps1`
- `tray.ps1` (仅当接口需要, 先登记)
- `test/trayhealthcheck.mjs`
- `test/runall.mjs`, `test/README.md`
- `docs/work/T-20261229-10/**`

## 只读范围

- `server.js`, `src/`, `public/`, 其他 `test/*`.
- `docs/current/` 作为契约参考.

## 明确排除

- 不改服务端退出码语义.
- 不改托盘 UI 文案, 除非与状态机直接相关.
- 不改启动脚本和打包流程.

## 已知候选事实

- `Health-OnProbeResult` 成功分支设置 `RapidExitCount = 0` [读码].
- `Get-ServerExitCode` 在 `server.out.log` 中匹配 `退出码 (\d+)` [读码].
- 探针 A: 计数 2 经成功探活变 0 [实测].
- 探针 B: 访问日志含"退出码 0"时返回 0, `Exit-Decide` 返回 `none` [实测].

## 验收标准

1. 健康探活成功只清健康失败计数, 不清快速退出计数.
2. 快速退出计数只在稳定运行超过稳定期或用户显式重启后清零.
3. 退出码解析只接受结构化 diag 行; 访问日志含"退出码"不影响重启判断.
4. 原有托盘健康检查回归通过.

## 检查命令

- `node test/trayhealthcheck.mjs`
- `node test/runall.mjs --iso --tier=full`
- PowerShell 5.1 语法解析 `tray-supervisor.ps1`

## 证据要求

- 记录状态机改动和退出码解析规则.
- 提供快速退出 + 成功探活 + 再退出, 以及访问日志污染对照.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-03.
- 可与 T-20261229-04, T-20261229-06, T-20261229-08 并行.
