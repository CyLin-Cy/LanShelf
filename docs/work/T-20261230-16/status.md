任务编号: T-20261230-16
当前状态: passed
当前负责人: lead
已完成的交付:
- src/play-service.js: healStaleProbes (流不匹配时清 forgetSubInfo/forgetAudioInfo), convertPlayable/ensurePlayable/playStatus 三处自愈; cancelled 分支只读查询跨键活跃任务优先.
- src/subtitle-service.js: assToVtt 写 tmpIn 移入 try, 失败也清理 assTmpPaths 与临时文件.
- server.js: probeSubInfo 无 ffprobe 不缓存; getPlaySvc 注入 forgetSubInfo/forgetAudioInfo; mainRouteTable 注入 PLAY_JOB_TTL_MS/PLAY_ERR_TTL_MS.
- src/routes/play.js: 阻塞路径失败写 error/failedAt, finally 对 error/cancelled 记录按 TTL 保留; src/routes/play-cancel.js 终态记录遇另一键活跃任务时改取消活跃任务.
- 测试: test/playservice.mjs 70/0, test/subtitleservice.mjs 78/0, test/probesub.mjs 7/0 (新建+runall 登记), test/q06routes.mjs 1039/0; transcodecheck 144/0, playcancel 20/0, refusecard 88/0, auditcover 25/0, doc 6/6, quick 10/10.
- brief.md, report.md, verdict.md: 已落盘.
未解决事项:
- 自愈正则只覆盖两段英文错误文本.
- 保留记录 TTL 期间同键非 retry 按 cancelled/负缓存处理 (预期).
- 跨键查询/取消在两键同时活跃时未定义优先级.
- 未跑完整 --iso 全量门禁.
下一步: lead 验收 [PASS] 并提交.
最后更新时间: 2026-12-30
