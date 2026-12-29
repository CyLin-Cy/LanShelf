任务编号: T-20261230-02
当前状态: passed
当前负责人: w0-fix02
已完成的交付:
- public/index.html: spCapPanel 局部 num() 增加 data-dirty-domain="cap", 三 cap 输入框可正确清标; CRLF 26075, 裸 LF 0.
- test/q07behavior.mjs: 新增 24 条真实 Chrome 断言, 覆盖自动/手动模式 cap 输入 dirty 域, action=cap 保存清标, SSE 失效与切回 cache 重画.
- report.md, verdict.md: 已落盘.
未解决事项:
- spCapLimit 只读框同带域属性 (无害, 未单独断言).
- GB/TB 行内单位切换与远程管理员视角未另加 Chrome 用例.
下一步: lead 验收 [PASS], 随 W0+W1 收尾批次提交.
最后更新时间: 2026-12-30
