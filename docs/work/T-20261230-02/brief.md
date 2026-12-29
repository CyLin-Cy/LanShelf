# T-20261230-02 (F-02): 视频缓存上限输入框缺 dirty 域标记

任务编号: T-20261230-02
目标: 修复审查结论 F-02. spCapRatio/spCapCeil/spCapFixed 由 num() 生成时无 data-dirty-domain="cap", 保存后 dirty 永不清, spSyncRenderHeld('cache') 恒真.
背景摘要: 审查结论 F-02 [P1][交互/状态]. public/index.html:18397-18401 num() 不输出域标记; :18414,18425,18460 三处调用; :11716 action cap -> domain cap; :12002-12011 只清带 data-sync-dirty-domain=cap 的节点; :11906 held 判定.
允许修改的文件: public/index.html, test/ 下相关或新增测试, docs/work/T-20261230-02/.
只读范围: public/app.css, server.js.
明确排除的事项: 不得与 T-20261230-01 同时修改 public/index.html (等 T01 完成后再动); 不改其它功能; 不提交.
已知候选事实: 详见上述行号 (基线 3016f67).
验收标准: 三个 cap 输入框带 data-dirty-domain="cap" (或等价按元素清标); 修改并保存成功后 data-sync-dirty 被清除; 切回 cache 分区/SSE 失效能重画; 回归测试通过.
检查命令: node test/q07behavior.mjs; node test/q07syncfail.mjs; npm run check:doc.
证据要求: report.md 记改动, 测试命令与输出.
基线提交: 3016f67
