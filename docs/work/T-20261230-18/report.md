# T-20261230-18 (H-03 + H-04 + H-05) 实施报告

任务编号: T-20261230-18
实施者: lead
完成时间: 2026-12-30
基线提交: b437203 (T26 完成)

## 1. 改动摘要

- H-03 README.md: `共 69 个文件` -> `共 70 个文件`, `顶层 25 个` -> `顶层 26 个`; 顶层模块列表补 `play-owner.js`; 发布白名单段 `src/cache-policy.js` 之后补 `src/play-owner.js`. 实测 src 顶层 26 + routes 44 = 70, play-owner.js 存在.
- H-04 tray-supervisor.ps1 (保持 UTF-8 BOM 与 CRLF):
  - Exit-Decide: `rapidCount -ge max` 改为 `-gt max` (rapidCount 是即将进行的尝试序号; 1..max 允许, max+1 才 giveup).
  - Check-ServerExit: giveup 分支把 RapidExitCount 夹到 max, 日志改为 "连续 $max 次自动重启尝试均快速退出...".
  - Invoke-ExitRestart 启动失败分支: 调度下一个尝试时 RapidExitCount++ 后以 `> max` 判定 giveup (并把计数夹回 max); 否则按新序号 Get-ExitBackoffMs(序号) 排程并写日志 "第 N 次尝试".
  - 注释同步: RapidExitCount = 已安排/已消耗的自动重启尝试序号; 快速退出或启动失败都推进一次, 1s/2s/4s..., 第 max+1 次需要重启时停止并弹一次 Warning.
- H-05 tray-supervisor.ps1 Health-OnProbeResult: 新增 `elseif ($fresh -and -not $script:Owned)` 分支 - 写日志 "探活触发的自动重启停止: 端口已被非本托盘的服务占用, 不接管也不继续重启", 清零 HealthFailCount/HealthWasFailing, 不弹失败 Warning 或成功气泡; 与退出重启路径 `$fresh -and -not $script:Owned` 语义一致.
- test/trayhealthcheck.mjs:
  - Exit-Decide 断言: count 3 -> restart, count 4 -> giveup.
  - 快速退出序列: 退出 1/2/3 分别排 1000/2000/4000ms 并各尝试重启 (StartServerCalls 1..3); 退出 4 -> giveup (计数夹到 3, 无新 timer, 一个 Warning 气泡).
  - 启动失败序列: 第一次失败后计数 2 排 2000ms; 第二次失败后计数 3 排 4000ms; 第三次失败后计数 3 giveup 弹一次 Warning; StartServerCalls 3.
  - 新增 H-05 断言: HealthRestartHook 模拟 Restart-Server 返回 true 且 Owned=false -> Health-OnProbeResult 返回 restart, HealthFailCount=0, HealthWasFailing=false, 无 balloon/restartBalloon.

## 2. 计数语义

RapidExitCount = 已安排/已消耗的自动重启尝试序号.
- 快速退出 (Check-ServerExit): 稳定运行 >= stableMs 后 next=1, 否则 next=count+1; 若 next > max -> giveup (count=max, Warning 一次); 否则 count=next 并按 backoff(next)=base*2^(next-1) 封顶 30s 排程.
- 启动失败 (Invoke-ExitRestart tick): 当前尝试已由排程计过; 失败后 count++ 作为下一次尝试序号, 若 > max -> giveup (count=max, Warning 一次), 否则按 backoff(count) 排程.
- 上限 max=3 时: 3 次重启尝试依次按 1s/2s/4s 退避; 第 4 次需要重启时停止.

## 3. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check test/trayhealthcheck.mjs` | exit 0 |
| `node test/trayhealthcheck.mjs` | `trayhealthcheck: 通过 175 条, 失败 0 条` (PS 5.1 单元段 + 真托盘健康/退出重启段) |
| `node test/fwlint.mjs` | 1059 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick, 含 bomlint) | `COUNTS selected=10 passed=10 failed=0` (tray-supervisor.ps1 BOM 保持 EF BB BF) |

过程注记:
- 首次跑 trayhealthcheck 有 1 条单元失败: 新增 H-05 用例曾用 `function Restart-Server {...}` 覆盖全局函数, 影响后续 Start-RestartNow 用例; 改为在 HealthRestartHook 内模拟 Owned=false 后修复.
- 中途一次真托盘段 26 条失败系上一次失败运行遗留的临时 node 进程 (C:\...\Temp\fb-trayhealth-*\app\server.js) 干扰; 清理遗留进程后复跑 175/0.

## 4. 残余风险

- 健康重启端口被接管时只写日志并清零健康计数, 不弹气泡; 若外部服务随后不应答, 探活会再次累计失败并尝试重启, 再次遇到 Owned=false 分支 (每轮清零, 日志可能重复).
- 退避上限仍 30s; max=1 时只允许 1 次尝试, 第二次需要重启即 giveup.
- 未改 tray.ps1 的菜单/气泡实现; 未跑真实手动托盘 UI 操作.
- 未跑完整 --iso 全量门禁.

## 5. 证据强度

- [实测]: trayhealthcheck 175/0 (含真托盘), fwlint/doc/quick, BOM 字节检查 EF BB BF.
- [读码]: tray-supervisor.ps1 Exit-Decide/Check-ServerExit/Invoke-ExitRestart/Health-OnProbeResult 改动与注释; README 两处.
- [推断]: 残余风险中的重复日志与 max=1 边界行为.
