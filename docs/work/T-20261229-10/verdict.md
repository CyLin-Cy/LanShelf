# T-20261229-10 验收结论

任务编号: T-20261229-10

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (执行者同为 lead, 以回归套件结果与源码复核确认)

## 核对内容

- F-14: 新增 `Reset-RapidExitIfStable` (仅本托盘拥有且连续运行达到 `Get-ExitStableMs` 时清 `RapidExitCount` 与 `ExitGiveUpWarned`); `Health-OnProbeResult` 成功只清健康失败计数; 探活触发的自动重启不再清快速退出计数; `Check-ServerExit` 存活分支改用同一函数; `Restart-Server` 不再清计数; 新增 `Restart-ServerExplicit` 供 `Start-RestartNow` (用户显式重启) 清计数后重启.
- F-15: `Get-ServerExitCode([Nullable[int]]$processCode)` 进程退出码可用时直接返回; 否则只解析 `server.diag.log` 中带 `[YYYY-MM-DD HH:mm:ss]` 前缀的 `fatal ... exitCode=N` / `shutdown begin ... exitCode=N` 结构化行; 不再解析 `server.out.log` 的任意"退出码 N"文本; 未知返回 $null; `Check-ServerExit` 传入 `$rawCode`.

## 实际运行结果

- `node test/trayhealthcheck.mjs`: 166 通过 / 0 失败, 含 Windows PowerShell 单元段与真托盘链路 (健康重启, 退出监督, 外部关闭 exit 0) [实测].
- Windows PowerShell 5.1 `Parser::ParseFile` 解析 `tray-supervisor.ps1`: 0 错误 [实测].
- `node test/runall.mjs --only=doc`: 6/6 [实测].

## 残余风险

- 真实 Start-Process 重定向下 Process.ExitCode 可能为空, 此时依赖 diag 结构化行 (已有真机链路覆盖异常退出与正常关闭).
- 探活重启后的启动失败计数路径未改动.

## 结论

接受.
