任务编号: T-20261230-23
当前状态: passed
当前负责人: lead
已完成的交付:
- src/search-service.js: D-20 扫描跟随 junction/符号链接目录 (stat+realpath+根边界), realpath 环检测, 跳过规则与列表统一 ($ 开头普通条目保留).
- server.js: D-21 listRecursive seenDirs 预置 baseReal (小写比较) 且 owner 按层重算 (嵌套根 hidden 生效); D-22 listSingle/listRecursive hideSystem 每批一次.
- src/routes/browse.js: D-22 hideSystem 循环前取一次.
- src/routes/probe.js: D-22 mediaTracks 单次嗅探缓存; D-23 非管理员隐去 ffmpeg 绝对路径.
- src/routes/config.js: D-23 非管理员置空 search.indexFile/scanError, lastQuery 置 null.
- test/q06routes.mjs 1072/0, test/searchservice.mjs 150/0, test/listrecursive.mjs 10/0 (新增并登记 runall).
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 系统目录名单两处镜像需同步维护; 未跑完整 --iso 门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
