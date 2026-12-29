任务编号: T-20261230-05
当前状态: passed
当前负责人: w1-fix05
已完成的交付:
- server.js: toRel 失配回退 rootForReal/relFromReal; makeEntry 接收显式 rel; listSingle/listRecursive 传入 childRel.
- src/routes/list.js: logicalListRel 生成逻辑 dir/parent, 根名规范化并保留根内别名.
- test/pathperm.mjs: 新增 LinkRoot 的 dir/parent/entry.rel/递归 rel/小写根名/用返回 rel 读取 200 断言.
- test/q06routes.mjs: 更新 dir/parent mock 断言并补根名规范化用例.
- report.md, verdict.md: 已落盘.
未解决事项:
- rootForReal 排序/cache 失效时机既有语义 (见 report 第 5 节).
- /api/search 与 /api/cover 的 junction 端到端断言未补; 共享 toRel 回退已修复.
下一步: lead 验收 [PASS], 随 W0+W1 提交批次提交.
最后更新时间: 2026-12-30
