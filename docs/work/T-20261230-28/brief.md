# T-20261230-28 (H-06..H-12): 宿主脚本与文档收尾

任务编号: T-20261230-28
目标: 修复 H-06, H-07, H-08, H-09, H-11, H-12.
- H-06: CHANGELOG 版本注释行号/节数过期 (写 342-350 三节, 实际 APP_VERSION 上方五节).
- H-07: tray.ps1 finally 中 Stop-Server 无 try, 其后 Dispose/ReleaseMutex/托盘已退出日志可能被跳过.
- H-08: tray.ps1 SelftestTimer/ExitTimer 退出未 Dispose.
- H-09: .gitattributes 声明 *.vbs eol=crlf 但 启动托盘.vbs 全裸 LF.
- H-11: .gitignore 残留 %{http_code}n 行.
- H-12: tray.ps1 Get-LanUrl 只排除 127.0.0.1 与 WellKnown, 可能选到 169.254 链路本地/VPN 地址.
允许修改的文件: CHANGELOG.md, tray.ps1, .gitignore, 启动托盘.vbs, docs/work/T-20261230-28/.
只读范围: tray-supervisor.ps1, tools/dev/package.mjs, test/.
验收标准: CHANGELOG 描述与实际 server.js 版本注释一致; tray.ps1 finally 中 Stop-Server 异常被捕获记日志且后续清理必然执行, 两定时器 Stop+Dispose+置 null; Get-LanUrl 过滤 127.*/169.254.* 并私网优先; .gitignore 去掉残留行; 启动托盘.vbs LF->CRLF (内容不变); PS 5.1 解析零错误; fwlint/doc/quick/trayhealthcheck 通过; tray.ps1 保持 BOM.
检查命令: PS 5.1 Parser::ParseFile; node test/trayhealthcheck.mjs; node test/fwlint.mjs; npm test.
证据要求: report.md 记改动/验证/残余风险; verdict.md 验收结论.
基线提交: 0059de9 (T18 完成)
