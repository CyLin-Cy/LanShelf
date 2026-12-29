# T-20261229-10 报告

任务编号: T-20261229-10

状态: review

负责人: lead (原子代理 t10-tray 因上游 QUOTA/502 中断, 留下回归用例后由 lead 接管完成)

## 实现摘要

- F-14 快速退出计数:
  - 新增 `Reset-RapidExitIfStable`: 仅当服务仍由本托盘拥有且 `LastStartAt` 存在, 连续运行时间达到 `Get-ExitStableMs()` 时才把 `RapidExitCount` 清零并清除 `ExitGiveUpWarned`.
  - `Health-OnProbeResult` 成功分支只清健康失败计数 (`HealthFailCount` / `HealthWasFailing`), 不再无条件清快速退出计数; 改为调用 `Reset-RapidExitIfStable`.
  - 探活触发的自动重启成功后不再把 `RapidExitCount` 清零, 保留历史快速退出计数.
  - `Check-ServerExit` 的存活分支改用 `Reset-RapidExitIfStable`.
  - `Restart-Server` 不再清快速退出计数; 新增 `Restart-ServerExplicit` 供 `Start-RestartNow` (用户显式重启) 调用, 清 `RapidExitCount` 与 `ExitGiveUpWarned` 后再重启.
- F-15 退出码解析:
  - `Get-ServerExitCode([System.Nullable[int]]$processCode)` 在进程退出码可用时直接返回该值 (含 0).
  - 否则只解析 `server.diag.log` 中带 `[YYYY-MM-DD HH:mm:ss]` 时间戳前缀的 `fatal kind=... reason=... exitCode=N` 或 `shutdown begin reason=... exitCode=N` 结构化行.
  - 不再解析 `server.out.log` 的任意 `退出码 (\d+)` 文本; 未知返回 `$null`.
  - `Check-ServerExit` 调用 `Get-ServerExitCode $rawCode`, 把 Process.ExitCode 作为优先来源传入.

## 修改文件

- `tray-supervisor.ps1`
- `test/trayhealthcheck.mjs` (回归用例由中断代理留下)
- `docs/work/T-20261229-10/report.md`, `status.md`

## 测试结果

- 修复前: 新增用例在 `test/trayhealthcheck.mjs` 单元段失败 (健康成功清快速退出计数; 访问日志 "退出码 0" 被解析) [实测, 见中断代理记录].
- 修复后 `node test/trayhealthcheck.mjs`: 通过 166 条, 失败 0 条 (含 Windows PowerShell 单元段与真托盘链路) [实测].
- Windows PowerShell 5.1 `Parser::ParseFile` 解析 `tray-supervisor.ps1`: 0 错误 [实测].
- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].

## 残余风险

- 真实 Windows PowerShell 5.1 Start-Process 重定向场景下 Process.ExitCode 可能为空, 此时仍依赖 diag 结构化行; 真托盘链路已验证异常退出 (exitCode=3) 与外部正常关闭 (exitCode=0) 均可识别.
- `Get-ServerExitReason` 仍按原逻辑读取 diag / out 日志; 本次仅收紧退出码来源, 未改变原因文案优先级.
- 探活触发的重启若持续失败, 快速退出计数保留, 但 `Invoke-ExitRestart` 启动失败时另有一条计数路径, 本次未改动.

## 后续

- 独立验收并填写 verdict.md.
- 隔离全量回归由 lead 在集成阶段统一执行.
