任务编号: T-20261230-28
当前状态: passed
当前负责人: lead
已完成的交付:
- CHANGELOG.md: 版本注释描述更新为 APP_VERSION 上方五节 (去行号).
- tray.ps1: finally 中 Stop-Server try/catch 记日志; SelftestTimer/ExitTimer 退出 Stop+Dispose+置 null; Get-LanUrl 过滤 127.*/169.254.* 且私网优先.
- .gitignore: 删 %{http_code}n 残留行.
- 启动托盘.vbs: 24 行裸 LF 转 CRLF.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- Get-LanUrl 取首个私网候选, 多网卡顺序未优化.
- 未手工双击 vbs; 未跑完整 --iso 门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
