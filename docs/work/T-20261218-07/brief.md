# T-20261218-07 任务包 (Q-03)

状态: current

任务编号: T-20261218-07
对应计划: Q-03 统一配置原子更新接口
目标: 建立字段级原子 read-modify-write 入口与单进程互斥, 迁移旧快照写回点, 解耦耗时任务与配置保存, 保证写失败时内存与磁盘一致.
背景摘要: 计划指出 `/api/thumbcache` 的 `setDir`, `prevClear` 等路径在 await 后使用旧配置快照写回, 会覆盖期间其他字段修改. 以上为计划候选事实, 实施前核对当前源码.
允许修改的文件:
- `server.js`
- `src/config-store.js` 和新建的配置更新模块
- `test/` 下 Q-03 相关现有测试和新增专项测试
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261218-07/*`
只读范围: `public/`, 其他 `src/` 模块, 其他任务包, 配置, 日志.
明确排除的事项: 不改为多进程; 不引入外部运行时依赖; 不与 Q-01/Q-02/Q-04 同时写 `server.js`.
已知候选事实: 计划三步: 建立字段级更新入口, 互斥和失败一致性; 迁移 `setDir`, `prevClear` 等; 并发保存, 写盘失败, 故障注入验证. 还需审查 `setThumbCfg`, `setSearchCfg`, `writeRootsFile`, `writeAdminCfg`. [文档]
验收标准:
- 并发 `setDir` 与 `cap`, `prevClear` 与 `video`, 两个不同字段保存时最终同时保留两项修改.
- 写盘失败时内存与磁盘一致, 不出现响应 500 但内存已改或磁盘成功但内存丢失.
- 同一配置文件并发提交最多一个写者; 耗时工作不在锁内.
- 用真实 HTTP 或模块级并发故障测试验证.
检查命令: `node --check server.js`; Q-03 专项并发/故障测试; 配置, 缓存, 账号相关既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出全部写回点审查表, 并发交错与故障注入结果, 命令退出码和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-07/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
