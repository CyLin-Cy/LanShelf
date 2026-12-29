任务编号: T-20261230-01
当前状态: passed
当前负责人: w0-fix01
已完成的交付:
- public/index.html: fillOpenLink 对 why 与 extra 动态文案统一 esc(), 保持 CRLF (26074 -> 26075, 裸 LF 0), 正常文案与链接行为不变.
- src/play-service.js: playReason 新增 codecLabel 白名单/安全化/24 字符上限, 已知标签不变, 未知危险 CodecID 回退 未知.
- test/f01xss.mjs: 新增 32 断言回归 (直接 play-service + 隔离 server 真实 /api/fileinfo + headless Chrome fillOpenLink 无注入节点/无脚本执行 + 正常标签显示).
- test/runall.mjs: 注册 f01xss 默认全量套件 (不在 quick 档).
- docs/work/T-20261230-01/report.md, verdict.md: 已落盘.
未解决事项:
- src/routes/probe.js 纯音频 audioLabel 回落未归一化 (超出允许写范围).
- docs/current/ARCHITECTURE.md 与 test/README.md 未同步 (留给 T29).
下一步: lead 验收 [PASS], 随 W0 批次提交.
最后更新时间: 2026-12-30
