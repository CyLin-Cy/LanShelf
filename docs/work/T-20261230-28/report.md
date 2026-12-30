# T-20261230-28 (H-06..H-12) 实施报告

任务编号: T-20261230-28
实施者: lead
完成时间: 2026-12-30
基线提交: 0059de9 (T18 完成)

## 1. 改动摘要

- H-06 CHANGELOG.md 第 7 行: 删除过期行号断言 "342 到 350 行 (2026-12-15 快照) 保留 1.9.0/1.10.0/1.10.1 三节", 改为 "版本注释在 server.js 的 APP_VERSION 上方, 当前保留 1.9.0 / 1.10.0 / 1.10.1 (2026-10-21) 与 1.11.0 (2026-12-16) / 1.12.0 (2026-12-22) 五节".
- H-07 tray.ps1 finally: `Stop-Server` 改为 `try { Stop-Server } catch { Write-TrayLog "退出清理 Stop-Server 异常: $(Get-ErrText $_)" }`, 保证后续图标隐藏/Dispose, Mutex 释放与 "托盘已退出" 日志一定执行.
- H-08 tray.ps1 finally: 在 HealthTimer 清理之后新增 SelftestTimer 与 ExitTimer 的 Stop + Dispose + 置 $null (各自 try 包裹).
- H-12 tray.ps1 Get-LanUrl: 过滤改为排除 127.* 与 169.254.* 及 WellKnown 来源; 私网 (192.168/16, 10/8, 172.16-31/12) 优先, 无候选才退回计算机名 (与 server.js lanUrls 私网优先口径一致).
- H-11 .gitignore: 删除残留行 `%{http_code}n`.
- H-09 启动托盘.vbs: 裸 LF 24 行转为 CRLF (24 CRLF, 0 裸 LF), 字节内容其余不变; .gitattributes 既有 `*.vbs text eol=crlf` 与之相符 (.gitattributes 未改).
- tray.ps1 保持 UTF-8 BOM 与 CRLF.

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| PowerShell 5.1 Parser::ParseFile (tray.ps1 / tray-supervisor.ps1) | `tray.ps1 errors=0 tokens=4591`, `tray-supervisor.ps1 errors=0 tokens=3785` |
| `node test/trayhealthcheck.mjs` | `trayhealthcheck: 通过 175 条, 失败 0 条` (PS 5.1 单元段 + 真托盘健康重启/退出监督段) |
| `node test/fwlint.mjs` | 1063 文件零全角 |
| `npm test` (quick, 含 bomlint) | `COUNTS selected=10 passed=10 failed=0` |

## 3. 残余风险

- Get-LanUrl 仍按 Get-NetIPAddress 返回顺序取第一个私网地址; 多网卡/多私网段场景可能不是用户首选网卡 (服务端 lanUrls 会给全部候选, 托盘只取一个).
- H-08 只针对 SelftestTimer/ExitTimer; 其它临时对象仍由既有逻辑处理.
- 启动托盘.vbs 行尾改为 CRLF 后 WSH 解析行为不变 (脚本正文未改), 但未在真机双击启动 vbs 手工复测 (trayhealthcheck 走 tray.ps1 直接启动).
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: PS 解析输出, trayhealthcheck 175/0, fwlint, quick 10/10, vbs 行尾计数 24 CRLF/0 裸 LF, tray.ps1 BOM 字节保留.
- [读码]: CHANGELOG 行 7, tray.ps1 Get-LanUrl 与 finally 块, .gitignore 残留行.
- [推断]: 多网卡首选顺序与 vbs 双击行为.
