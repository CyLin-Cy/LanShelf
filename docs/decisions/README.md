# 决策记录

状态: current

最后核对: 2026-12-28

本目录保存当前有效的决策记录. 新决策用单独 Markdown 文件记录, 不把旧决策自动当成当前约束.

## 记录内容

- 背景和触发条件.
- 决定及理由.
- 影响的代码, 测试或契约.
- 验证方式和结果.

## 索引

- `docs/current/ARCHITECTURE.md`: 当前架构边界.
- `docs/current/CONFLICTS.md`: 已确认冲突和修复状态.
- `docs/work/T-20261215-02/report.md`: P0 修复及验证.
- `docs/decisions/D-20261216-01-plan-name.md`: 全盘计划名称与保存位置.
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 前端结构与状态归属设计 (5.2 五步与批次 A/C 实施记录).
- `docs/decisions/D-20261216-03-sync-bus-extraction.md`: 同步总线子字段迁出评估 (SyncBus 实施依据).
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`: 批次 D 死代码与旧兼容路径清理评估 (T-20261216-24).
- `docs/decisions/D-20261216-05-plan-closure.md`: 分阶段整改计划收口记录 (29 任务映射, 最终度量, 残余事项, C-18 决定; T-20261216-28).
- `docs/decisions/D-20261222-01-three-phase-closure.md`: 三阶段改进路线计划最终判定, 书面接受残余范围与 1.12.0 发版决定 (T-20261222-01).
- `docs/decisions/D-20261228-01-via-fullscreen-compatibility.md`: Via 全屏原生覆盖层与手势冲突按浏览器兼容问题处理, 项目保持自身设计不改 (T-20261228-04).

## 模板

```text
# 决策标题

日期:
状态: current | superseded
背景:
决定:
影响:
验证:
```
