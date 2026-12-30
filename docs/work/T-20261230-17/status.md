任务编号: T-20261230-17
当前状态: passed
当前负责人: lead
已完成的交付:
- public/sp-shell.js: createSyncWiring render 增加独立 thumb 键, containers 拆出 thumb ['#spThumbBody'], cache 只含 ['#spCacheBody'].
- public/index.html: spSyncHoldOnLoad/spSecRender 与 spLoadSec 四分区 held 门; spFetch 写成功按域/字段清 dirty (spSyncClearDirtyFields); spAuthClear 释放 held 后 spSyncClearAllDirty().
- public/parts.json: 重新生成 (764 top-level, home 90 / set 356 / both 318).
- 测试: syncwiringcheck 26/0, q07behavior 154/0, q07syncfail 36/0, q07stores 81/0, setcheck 669/0.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 新增输入框缺字段标识时依赖 30s 超时或身份清理; 完整 --iso 全量门禁未跑.
下一步: lead 验收 [PASS] 并提交 (与 T-20261230-27 同批前端改动).
最后更新时间: 2026-12-30
