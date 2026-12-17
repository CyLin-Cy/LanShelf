# T-20261218-02 任务包

状态: current

任务编号: T-20261218-02

目标: 刷新 `docs/current/BACKLOG.md` 的当前基线, 完成状态和压缩恢复入口, 使后续接管以实际提交, 任务包数量和最近验收证据为准.

背景摘要: `docs/current/BACKLOG.md` 最后核对为 2026-12-17, 顶部仍记录 HEAD `9fc0ae6ed0bc99695dca3deb70902fc2795a8af6`, 33 个任务包, 全量 55/55, 以及已被 `AGENTS.md` 取代的进程与隔离约束. 用户于 2026-12-18 授权 admin-gate 自行规划并执行本基线刷新.

允许修改的文件:

- `docs/current/BACKLOG.md`.
- `docs/work/T-20261218-02/brief.md`, `status.md`, `report.md`, `verdict.md`.

只读范围:

- 其余仓库文件, `docs/work/` 既有任务包, `backup/`, `config/`, `logs/` 与产品源码.

明确排除:

- 不修改产品代码, 测试逻辑, 配置, 日志, 缓存, 数据库或真实服务进程.
- 不设置 git remote, 不 push, 不提交; 除非甲方另行明确要求.
- 不新增质量收尾任务, 不修改历史任务包, 不清理临时产物, 不发版.

已知候选事实:

- `HEAD` 为 `7925226f6a9153938436b162357bb5cb20c81da3`, 分支 `main`, 无 remote, 工作区干净 `[实测 2026-12-18]`.
- 版本为 `1.11.0`, 以 `package.json` 与 `server.js` 为准 `[读码]`.
- 本次编辑前 `docs/work/` 有 37 个任务目录, 状态文件全部为 passed `[实测]`.
- T-20261218-01 最终隔离全量为 56/56, 17m03s, exit 0; `p1check` 因未提供 `LS_PASS` 按设计 skip `[文档转实测记录, docs/work/T-20261218-01/manager-close.md]`.
- `CONFLICTS.md` 当前 open 项为 0 `[实测]`.

验收标准:

1. BACKLOG 的日期, HEAD, 版本, 任务包数量与最近验收记录和磁盘事实一致; 引用全量结果时注明来自 T-20261218-01 的历史实测, 不声称本次重跑.
2. 旧 PID 与旧隔离约束不再作为当前基线要求; 现行授权与真实配置只读边界表述准确.
3. B-1..B-4 标为已完成, B-5 保留为可选项; 当前无在办必做任务的结论明确.
4. 压缩恢复入口指向最近的 T-20261218-02, T-20261218-01, T-20261217-03, T-20261217-02, T-20261217-01.
5. 仅修改允许文件; 文档 lint, BOM 检查与 diff check 通过.

检查命令:

- `node test/runall.mjs --only=doc`
- `node test/bomlint.mjs`
- `git diff --check`
- `git status --short`

证据要求: 报告标出 `[实测]` 与 `[文档]`; 不把任务记录中的测试结果写成本次重跑结果.

基线提交或基线哈希: `7925226f6a9153938436b162357bb5cb20c81da3`.
