# T-20261230-18 (H-03 + H-04 + H-05) 验收结论

任务编号: T-20261230-18
验收者: lead
验收日期: 2026-12-30
基线提交: b437203

[PASS] 接受

## 复核依据

- [实测] README: `共 70 个文件`, `顶层 26 个`, 顶层列表与发布白名单表均含 `play-owner.js`; 与磁盘实测 (顶层 26 + routes 44 = 70, play-owner.js 存在) 一致.
- [读码] tray-supervisor.ps1: Exit-Decide 改为 rapidCount > max 才 giveup; Check-ServerExit giveup 分支把计数夹到 max; Invoke-ExitRestart 启动失败分支按尝试序号推进并 4s 退避, > max 才 giveup; 注释已同步 RapidExitCount=已安排尝试序号语义; 文件仍为 UTF-8 BOM + CRLF (首 3 字节 EF BB BF).
- [读码] Health-OnProbeResult 新增 `elseif ($fresh -and -not $script:Owned)` 分支: 写日志, 清零 HealthFailCount/HealthWasFailing, 不弹 Warning/成功气泡; 与退出重启路径一致.
- [实测] 独立复跑 node test/trayhealthcheck.mjs: 175 通过 / 0 失败 (含 PS 5.1 单元段与真托盘健康重启/退出码 3 自动重启/退出码 0 不重启段); node --check test/trayhealthcheck.mjs exit 0; fwlint 1059 文件零全角; doc 6/6; npm test quick 10/10 (bomlint 通过).
- 说明: 测试更新覆盖 1s/2s/4s 三次尝试与第 4 次 giveup, 以及启动失败推进计数路径; 中途测试自身污染与遗留进程问题已修正后复跑全绿.

## 附注 (不阻塞接受)

- 健康重启端口被接管时只写日志不弹气泡; 外部服务若持续不应答, 每轮失败可能重复日志并再次触发 restart 尝试 (随后清零).
- 退避上限 30s; max=1 时仅一次尝试.
- 未改 tray.ps1; 未跑完整 --iso 全量门禁.
