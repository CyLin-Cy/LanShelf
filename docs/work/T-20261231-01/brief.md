# T-20261231-01: 完整门禁 --full 复核与测试侧跟进

任务编号: T-20261231-01
背景: 2026-12-30 批次 29/29 任务包完成后, 用户同意在最终交付前补跑完整门禁 `node tools/dev/gate.mjs --full` (quick-static + doc + package-smoke + iso-full).
目标: 跑通完整门禁; 对失败项逐一定位, 区分产品缺陷与测试契约/竞态/端口冲突; 修复测试侧问题并复跑确认; 记录最终门禁结果.
允许修改的文件: test/synclive.mjs, test/mobilecheck.mjs, test/playerstage.mjs, test/q05taskstate.mjs, test/thumbservice.mjs, test/gracetailcheck.mjs, test/runall.mjs, test/fwlint.mjs, docs/work/T-20261231-01/, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261230-17/report.md, docs/work/T-20261230-26/report.md.
只读范围: 产品源码 (server.js, src/, public/) 本轮不改.
明确排除的事项: 不改产品行为; 不删除或提交其它进程生成的 .trae/ 与 docs/overview*; 不 push.
验收标准:
1. 全量门禁 `node tools/dev/gate.mjs --full` 退出码 0 (或如实记录残余).
2. 每个失败项的根因与处置写入 report.md, 附实测数字.
3. 工作区只保留本任务提交的改动; 截图类测试产物恢复为 HEAD.
检查命令: node tools/dev/gate.mjs --full; node test/fwlint.mjs; node test/synclive.mjs; node test/q05taskstate.mjs; node test/thumbservice.mjs; node test/gracetailcheck.mjs; node test/playerstage.mjs; node test/selftest.js.
证据要求: report.md 记各轮门禁输出摘要与根因; verdict.md 验收结论.
基线提交: 70b166e (T17/T27 完成)
