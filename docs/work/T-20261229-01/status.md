# T-20261229-01 状态

任务编号: T-20261229-01

当前状态: passed

当前负责人: lead

最后更新时间: 2026-12-29

## 已完成的交付

- `src/play-service.js`: 新增 `plannedJobKind`; `playStatus` 登记任务时写入 `kind` (调用方传入优先, 否则按 force 或 playReason.videoBad 判定, 探测异常时留空).
- `src/routes/play-status.js`: 在创建任务路径把既有判据得到的 `kind` 传给 `playStatus`.
- `src/routes/play.js`: 阻塞入口登记任务记录时写入/补齐 `kind`.
- `src/task-registry.js`: `playJobsSnapshot` 输出 `kind`, 已有实际 `tier` 时按 `tier >= 2` 修正, 否则取计划 `kind`, 都没有回空串.
- `public/index.html`: `jobKindWord` 优先读 `kind`, 仅旧回包无 `kind` 时用数值 `tier` 兜底; 任务面板与卡片角标统一消费; 缺类型显示 `处理中`; 角标无 `pct/stage` 时按 `queued` 显示 `排队中` / `准备中`.
- `public/parts.json`: 由 `node tools/dev/parts.mjs` 重新生成.
- 测试: `taskregistry` 字段顺序与排队/无 kind 用例, `q06routes` status/start 与阻塞入口 kind 用例, `bgpanel` 面板/角标排队与准备转码及中性文案用例, `transcodecheck` 真实排队转码快照 kind 用例.
- 文档: `docs/current/ARCHITECTURE.md`, `test/README.md`, 本任务包.

## 未解决事项

- 无功能未解项.
- 工作区仍保留本轮之前他人未提交项与本轮未提交改动; 未 commit, 未 push.

## 下一步

- 无; 等待甲方使用原始测试视频复核.
