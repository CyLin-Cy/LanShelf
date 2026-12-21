# T-20261222-01 任务包

任务编号: T-20261222-01

目标: 对 `docs/archive/LanShelf-三阶段改进路线计划-2026-12-18.md` 做最终收口; 同步当前台账; 发布 1.12.0 版本记录; 在 README 写明本地全量发布门禁与 CI 快速检查的职责边界.

背景摘要: 2026-12-22 核对三阶段路线计划, 第一阶段 R1-01 至 R1-06 完成; 第二阶段 R2-01 至 R2-06 主体完成并有书面接受的附注; 第三阶段仅 R3-03 完成, R3-01/R3-02/R3-05/R3-06 部分完成, R3-04 未实施. 甲方同意按 "轻量收口现在做, 重工程项书面接受或推迟" 处理, 并把剩余计划管理权交给 admin-gate (lead).

允许修改的文件:

- `docs/work/T-20261222-01/brief.md`, `status.md`, `report.md`, `verdict.md`
- `docs/decisions/D-20261222-01-three-phase-closure.md`, `docs/decisions/README.md`
- `docs/archive/LanShelf-三阶段改进路线计划-2026-12-18.md`, `docs/archive/README.md`
- `docs/current/BACKLOG.md`, `docs/current/CONFLICTS.md`
- `docs/ops/CAPACITY.md`
- `docs/work/T-20261218-03/status.md`, `current-summary.md`
- `docs/work/T-20261218-10/status.md`, `docs/work/T-20261218-12/status.md`, `docs/work/T-20261218-13/status.md`
- `package.json`, `server.js` (仅 APP_VERSION 与版本注释), `CHANGELOG.md`, `README.md`

只读范围: 其余源码, 测试, 配置和 git 历史. 不修改桌面 12.18 目录以外的个人文件.

明确排除的事项:

- 不实施 R3-04 配置自动迁移工具, dry-run, 自动备份与回退; 不实施 request id 与日志等级.
- 不新增 CI 的夜间或手动 full job; 只把发布门禁与 CI 职责写入 README.
- 不改产品行为, 不改测试断言; 除版本常量与版本注释外不改 `server.js`.
- 不执行 git commit 或 git push, 等待甲方明确指示.
- 不删除桌面原计划文件以外的主机文件.

已知候选事实:

- 当前 HEAD `606118d0c73ce58913d8e34c72402f29f1a9ce81`, main 与 origin/main 同步, 工作区干净.
- 最近完整门禁 `docs/work/T-20261221-01/gate-full-2026-12-21c.log` exit 0, selected=95 passed=94 failed=0 skipped=1; 唯一 skip 为 p1check 按设计无 LS_PASS.
- 本地 `node test/runall.mjs --tier=quick` 在 2026-12-22 实跑 9/9, fwlint 728 文件零全角.

验收标准:

- 路线计划原文归档带 historical 标记, ASCII 标点, UTF-8 无 BOM, LF; 桌面副本删除.
- 决策记录写明每个阶段的判定, 残余范围, 不进本轮的事项与后续触发条件.
- CONFLICTS 不再有 open 行; C-27 与 lead 书面接受一致.
- BACKLOG, CAPACITY 与 T-20261218-03/10/12/13 状态头与当前事实一致.
- 版本号 1.12.0 在 `package.json`, `server.js`, `CHANGELOG.md` 版本注释与 README 中一致.
- README 写明发布门禁为本地 `node tools/dev/gate.mjs --full`, CI 只做 quick/doc/package-smoke 快速检查.
- `node test/runall.mjs --only=doc` 6/6, `node test/runall.mjs --tier=quick` 9/9, `node test/packagesmoke.mjs` 通过; `node tools/dev/gate.mjs --full` exit 0.

检查命令:

```text
node --check server.js
node test/runall.mjs --only=doc
node test/runall.mjs --tier=quick
node test/packagesmoke.mjs
node tools/dev/gate.mjs --full
git diff --check
```

证据要求: 结果标 `[实测]` / `[读码]` / `[文档]`; 完整门禁日志落盘本任务包.

基线提交或基线哈希: `606118d0c73ce58913d8e34c72402f29f1a9ce81`.
