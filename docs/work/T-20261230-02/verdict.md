# T-20261230-02 (F-02) 验收结论

任务编号: T-20261230-02
验收者: lead
验收日期: 2026-12-30
基线提交: ed643e5

[PASS] 接受

## 复核依据

- [读码] public/index.html spCapPanel 的局部 num() 输出增加 data-dirty-domain="cap"; spCapRatio/spCapCeil/spCapFixed 均经该助手生成 (spCapLimit 只读框同带); 仅 1 行改动, CRLF 26075, 裸 LF 0.
- [读码] spSyncMarkDirty 会把 dataset.dirtyDomain 复制为 data-sync-dirty-domain; spFetch 对 action='cap' 映射 domain='cap'; spSyncClearDirtyDomain 命中后清 data-sync-dirty 与 dirtyAt 并释放 held.
- [实测] 独立复跑 node test/q07behavior.mjs: 通过 152 / 失败 0. 新增 5b 段真实 headless Chrome 用例覆盖自动模式 spCapRatio/spCapCeil 与手动模式 spCapFixed 的输入/保存/SSE 失效重画/切走切回; 实施者记录修复前同测试 138/14, 失败点正是 data-dirty-domain 缺失与 held 残留.
- [实测] 独立复跑 node test/q07syncfail.mjs 36/0, node test/syncaliascheck.mjs 11/0, node test/syncgatecheck.mjs 9/0, npm test quick 10/10, npm run check:doc 6/6.
- [实测] 实施者隔离复跑 setcheck 669/0 (--iso-port=8795), 记录见 report.md.

## 附注 (不阻塞接受)

- 只读禁用的 spCapLimit 也会输出 data-dirty-domain="cap", 不会产生 input 事件, 无功能影响.
- GB/TB 行内单位切换路径未单独新增断言, 由既有 cap/setcheck 回归兜底.
- 新 Chrome 用例只覆盖本机管理员视角; 远程管理员共享同一渲染与 spFetch 路径, 未另做远程 Chrome 用例.
