# T-20261218-11 任务包 (Q-05)

状态: current

任务编号: T-20261218-11
对应计划: Q-05 收口所有后台任务状态机
目标: 按计划五步建立任务注册表命令式接口与原子预占, 修播放单飞/取消/写回, 重做字幕调度与唯一临时文件, 建立 prevMove 互斥与子进程关闭注册表, 完成并发/取消/长字幕/关闭/故障回归.
背景摘要: 计划指出 `ensurePlayable` 在 await 后才登记 `inFlight`, 字幕 3 分钟清扫可能误杀合法任务且无单飞, `prevMove` 失败回调无条件改全局 `prevJob`, 关闭只取消 playAbort. 以上为计划候选事实, 实施前核对源码.
允许修改的文件:
- `src/task-registry.js` 及新建任务相关 `src/` 模块
- `server.js`
- `test/` 下 Q-05 相关现有测试和新增并发/故障测试
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261218-11/*`
只读范围: `public/` (仅确需适配任务状态接口并经 lead 批准), 配置, 日志.
明确排除的事项: 不与 Q-06 同时写 `src/task-registry.js`/`server.js`; 不通过删除取消, 字幕或播放功能实现稳定; 不重复实现 Q-06 共享接口.
已知候选事实: 计划五步: 命令式注册表与首 await 前同步预占; 播放预占/单飞/取消/状态写回; 字幕去 3 分钟误杀, 唯一临时文件原子落盘; prevMove 互斥所有权 409 与统一子进程关闭; 并发取消长字幕超时关闭故障注入. 任务注册表接口只实现一次, 与 Q-06 联合引用. [文档]
验收标准:
- 同键 N 个并发 `/api/play` 或 `/api/play/status` 只产生一个 FFmpeg 与一个缓存产物.
- 取消只作用于所属任务, 不出现取消后产物落盘或其他任务被覆盖.
- 超过 3 分钟的合法字幕抽取在客户端仍等待时继续; 断开及时停止; 同字幕单任务.
- 两个并发 `prevMove` 仅一个成功, 另一个 409, 运行中 job 不被覆盖.
- 关闭时所有登记子进程在预算内关闭或强制终止, 无残留临时文件占用, 任务计数清零.
检查命令: `node --check server.js`; `node test/taskregistry.mjs`; Q-05 专项并发/故障测试; 播放/字幕/缓存/关闭既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出并发计数, 取消归属, 长字幕计时, 关闭耗时, 故障注入输出, 命令退出码和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-11/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
