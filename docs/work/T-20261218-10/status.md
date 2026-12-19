# T-20261218-10 状态
任务编号: T-20261218-10
当前状态: running
当前负责人: lead
已完成的交付: `analysis.md` 只读分析; 先行缺陷修复 (设置页快捷键与 F5 隔离, dirty 域清理与切回保留草稿, 身份清理/登出/401/自踢与重登 SSE, `#srAnnounce` 收口); `test/q07behavior.mjs` 125/0; 本轮新增 SyncBus 域失败态/退避/可见告警条与重试 (`spSyncTick` retryAt 跳过, `spSyncRun` 记录 `spec.fail` 并退避, `#spSyncFail` 告警条与 [重试], `spSyncLeave/Stop` 清失败), CRLF 21899 同步; 新增 `test/q07syncfail.mjs` 14/0 并登记 runall; 受影响前端套件 `--only=...` 12/12 通过 (setcheck 658/0 等); `ARCHITECTURE.md` 第 7 节与 `CONFLICTS.md` C-35 已同步.
最新续做 (2026-12-19 21:24): Q-07 显式宿主外壳服务端部分: server.js 新增 HOST_SHELL_NODES (home: status/main/toast; settings: setPage/spAuthBar/toast/srAnnounce) 与 validateHostShell/validateHostShellOnce (按 etag/size/mtime 缓存); serveSettings 开头校验模板, 缺失必需节点回 500 设置页模板损坏并 log; 组装独立设置页时从模板原样搬一份 #srAnnounce. docacheck 36/0, q06routes 948/0, q07behavior 125/0, iso 分组 9/9 (31.0s), quick 9/9, packagesmoke 46/0, fwlint 666 零全角. 仍未完成: 前端独立域 store 模块/对象; 各分区专属错误空态; 完整显式宿主外壳 (HOST 调度/事件拆分); 独立验收; C-35 open. Q-07 宿主外壳校验后复跑完整门禁 `node tools/dev/gate.mjs --full` (21:22 启动, 约 20m40s, exit 0): 日志 `docs/work/T-20261218-08/gate-full-2026-12-19g.log`, runall `check-2026-12-19T13-22-42.log`; quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full ok 1240.1s `COUNTS selected=83 passed=82 failed=0 skipped=1` (唯一 skipped `p1check` 无 LS_PASS 按设计), gate done failed=0; docacheck 36/0 随全量通过.
未解决事项: 独立域 store 模块/对象未提取; 各分区内部专属错误空态未逐个实现; 显式宿主外壳完整化未做; 独立验收未出具; C-35 open.
下一步: 按 `analysis.md` 提取域 store 与显式外壳; 大改后复跑全量并出具独立验收.
最后更新时间: 2026-12-19 21:24 +08:00
