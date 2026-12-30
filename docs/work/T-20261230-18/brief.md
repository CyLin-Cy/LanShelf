# T-20261230-18 (H-03 + H-04 + H-05): README 计数, 退出重启计数语义, 健康重启接管分支

任务编号: T-20261230-18
目标: 修复审查结论 H-03, H-04, H-05.
- H-03: README src 计数 69/顶层 25 漏 src/play-owner.js (实际 70/26); 白名单表同样未列.
- H-04: tray-supervisor.ps1 退出重启快速退出计数双重递增 (检测退出 +1, 启动失败再 +1), 退避只到 1s/2s, 注释宣称 1s/2s/4s 达不到 (默认上限 3).
- H-05: 健康探活重启若端口被非本托盘进程接管 (Restart-Server 成功但 Owned=false), 仍按重启失败报错弹 Warning; 退出重启路径有对应分支, 健康路径缺失.
允许修改的文件: README.md, tray-supervisor.ps1, test/trayhealthcheck.mjs, docs/work/T-20261230-18/.
只读范围: tray.ps1, tools/dev/package.mjs, docs/current/.
明确排除的事项: 不改 tray.ps1; 不改退出监督/探活其它语义; 不提交 (由 lead 验收提交).
验收标准:
1. README 第 40 行 69->70, 25->26, 顶层列表补 play-owner.js; 发布白名单段补 src/play-owner.js.
2. H-04 统一计数语义: RapidExitCount = 已安排/已消耗的自动重启尝试序号; 快速退出时下一尝试序号 = count+1 (稳定运行后视为新一轮从 1 开始), 启动失败同样推进一次; 序号 1..max 允许重启并按 backoff(序号)=1s/2s/4s... 排程; 下一序号 > max 才 giveup (弹 Warning 一次, 计数夹到 max, 不再排 timer); Exit-Decide 相应由 >= 改为 >; 注释同步.
3. H-05 健康重启补 `$fresh -and -not $script:Owned` 分支: 记录日志 "探活触发的自动重启停止: 端口已被非本托盘的服务占用, 不接管也不继续重启", 清零 HealthFailCount/HealthWasFailing, 不弹 Warning 或重启成功气泡; 与退出重启路径一致.
4. 测试: trayhealthcheck.mjs 更新退出计数/退避断言 (1s/2s/4s, 3 次尝试后 giveup, 启动失败推进), 新增 H-05 断言; trayhealthcheck 全量通过 (单元 + 真托盘段); fwlint/doc/quick 门禁通过; tray-supervisor.ps1 保持 UTF-8 BOM.
检查命令: node test/trayhealthcheck.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test; node --check test/trayhealthcheck.mjs.
证据要求: report.md 记改动摘要/计数语义/测试真实输出/残余风险; verdict.md 由验收者写.
基线提交: b437203 (T26 完成)
