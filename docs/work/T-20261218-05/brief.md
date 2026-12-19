# T-20261218-05 任务包 (Q-02)

状态: current

任务编号: T-20261218-05
对应计划: Q-02 收口可执行路径与可加载模块配置
目标: 将 Sharp/FFmpeg 路径配置从普通 `cache`/`play` 权限拆出并默认关闭, 建立可信路径策略, 先校验后加载, 分离探测与配置并补审计.
背景摘要: 计划指出 `POST /api/thumbcache` 的 `sharp` 动作和 `/api/playcfg` 的 `ffmpeg` 动作可能接受远程管理员提供的任意路径, 存在加载模块或执行程序风险. 以上为计划候选事实, 实施前核对当前源码.
允许修改的文件:
- `server.js`
- `public/index.html`, `public/sp-util.js` (仅权限表, 置灰和提示所需)
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `test/` 下 Q-02 相关现有测试和新增专项测试
- `docs/work/T-20261218-05/*`
只读范围: `src/`, 其他任务包, 配置, 日志.
明确排除的事项: 不删除内置候选, 自动探测和恢复默认; 不把普通缓存/播放能力一并移除; 不与 Q-01/Q-04 同时写 `server.js`, 写入前由 lead 授权.
已知候选事实: 计划四步: 拆权限并默认关闭, 同步表/界面/文档; 可信路径策略拒绝 UNC/映射共享/相对/临时目录/任意 JS; 先校验身份再加载并分离探测与配置; 验证拒绝与合法路径. [文档]
验收标准:
- 远程默认权限账号调用 Sharp/FFmpeg 路径设置返回 403.
- 即使单独授权路径管理, UNC, 任意 JS, 不可信目录和不存在路径仍被拒绝.
- 合法本地路径, 自动探测路径和恢复默认仍可用.
- 无恶意模块在探测/校验前被加载或执行; 有负向用例.
- 权限表, 前端置灰, README, ARCHITECTURE 同步.
检查命令: `node --check server.js`; Q-02 专项测试; 权限与设置相关既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出权限键默认值, 路径策略矩阵, 恶意路径未加载/未执行的实测证据, 命令结果和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-05/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
