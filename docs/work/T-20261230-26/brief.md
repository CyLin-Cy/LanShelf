# T-20261230-26 (F-06 + F-07 + F-08): 补 CSS (sp-local 胶囊居中 / 视频翻页热区 / 分区状态条样式)

任务编号: T-20261230-26
目标: 修复审查结论 F-06, F-07, F-08 (已批准策略: 全部补 CSS, 不删 JS 写入).
- F-06: JS 写 body.sp-local 但 app.css 无对应选择器, 窄档胶囊居中/放宽效果未实现.
- F-07: #viewer.media 只有 JS toggle, app.css 无 .media 规则, 视频/音频下两侧翻页热区未收掉.
- F-08: .sp-sec-notice 与 data-kind="stale" 在 app.css 无样式, 刷新失败与首次失败视觉无区别.
允许修改的文件: public/app.css, docs/work/T-20261230-26/.
只读范围: public/index.html, public/sp-shell.js, docs/current/.
明确排除的事项: 不删 JS 写入; 不改 JS 逻辑; 不提交 (由 lead 验收提交).
验收标准:
1. 窄档媒体块内新增 body.sp-local .sp-navbar 规则, 本机免密态下胶囊可用更宽/居中的 max-width (不小于 320px viewport 下不溢出).
2. 新增 #viewer.media .nav{display:none}, 视频/音频灯箱下两侧翻页条不可见不可点 (特异性高于 body.lbnb / body.lbnv-hidden 等既有规则).
3. 新增 .sp-sec-notice 基础样式 (flex, 圆角, 边框, 背景, 内边距, 字体) 与 [data-kind="error"] / [data-kind="stale"] 区分色, 条内按钮靠右; 显式 .sp-sec-notice[hidden]{display:none} 防空态仍显示.
4. CSS 语法正确, 主题变量仅用既有 var(--...); fwlint / themelint / q07syncfail / q07behavior / doc 门禁通过.
检查命令: node test/fwlint.mjs; node test/runall.mjs --only=themelint; node test/q07syncfail.mjs; node test/q07behavior.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动/验证输出/残余风险; verdict.md 由验收者写.
基线提交: 1bd6b0a (T16 完成)
