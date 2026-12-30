任务编号: T-20261230-27
当前状态: passed
当前负责人: lead
已完成的交付:
- public/index.html: spSyncRun committed 门控 hadData; spLoadSec catch 按 prior 选 stale/error 并保留旧画面; hashchange 加 HOST !== 'home' 守卫; cssUrlEsc 用于 coverBgStyle/thumbBgStyle/pumpVideoThumbs.
- 测试: q07stores 第 9 节新增 T27 源码契约断言 5 条; q07behavior 154/0, q07syncfail 36/0, syncwiringcheck 26/0, setcheck 669/0.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- F-10 prior 按同分区任一域 hadData 判定; 新增断言为源码级契约检查; 完整 --iso 全量门禁未跑.
下一步: lead 验收 [PASS] 并提交 (与 T-20261230-17 同批前端改动).
最后更新时间: 2026-12-30
