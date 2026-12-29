# T-20261229-01 任务包: 任务类型与进度解耦, 修复排队转码显示成转封装

任务编号: T-20261229-01

任务名称: 任务记录新增 kind, 修复排队/准备中的转码任务被标成转封装 (卡片角标与任务面板)

基线提交: d081b0b (工作区含 T-20261228-06/07/08 及其他未提交项, 不混入)

负责人: lead

## 目标

1. 任务类型 (转码/转封装) 由服务端在任务登记时固定写入任务记录 `kind`, 不再依赖执行进度 `tier`.
2. `playJobsSnapshot` 每项输出 `kind`: 已有实际 `tier` 时按实际档位 (`tier >= 2` 为 transcode) 修正, 排队/准备中尚无 `tier` 时取计划 `kind`, 两者都没有时回空串.
3. 前端任务面板与卡片角标统一消费 `kind`; 只有旧回包缺 `kind` 时才用数值 `tier` 兼容; 两者都没有时显示中性 `处理中`, 不默认成转封装.
4. 角标状态文案在无 `pct`/`stage` 时按 `queued` 区分 `排队中` 与 `准备中`.

## 背景摘要

用户复现: 先提交 MKV 转封装任务, 再提交 MP4 转码任务. MKV 占执行槽位, MP4 排队; 此时 MP4 卡片角标与任务面板都显示 `转封装`. 反向顺序时 MP4 先跑拿到 `tier=2`, MKV 排队 `tier=null` 兜底成转封装, 恰好与 MKV 实际类型一致, 因此看起来正常. 根因: 任务登记记录没有类型字段, `playProg` 只有真正开始执行才写 `tier`; 快照把缺失 `tier` 写成 null; 前端 `jobKindWord` / `jobFor` 把非 `tier>=2` 一律解释为转封装.

## 允许修改的文件

- `src/play-service.js`, `src/routes/play.js`, `src/routes/play-status.js`, `src/task-registry.js`
- `public/index.html`, `public/parts.json`
- `test/taskregistry.mjs`, `test/q06routes.mjs`, `test/bgpanel.mjs`, `test/transcodecheck.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261229-01/**`

## 只读范围

- 任务队列顺序, 并发, 取消, 完成事件与缓存语义 (本轮不改).
- T-20261228-06/07/08 既有面板布局, 完成通知栏与测试断言 (仅更新受影响的夹具/断言).

## 明确排除的事项

- 不改 `playQueue` 的并发或调度顺序.
- 不改 `/api/play/jobs` 路由结构与任务归属/权限过滤.
- 不改 `prefers-reduced-motion`, 不新增动画.
- 不 commit, 不 push.

## 已知候选事实

- 任务记录在 `playStatus` 登记时不含 `kind`/`tier`; `playProg` 仅在进入执行槽位后的 `convertPlayable` 中写入. [读码]
- 快照把无 `playProg` 的任务 `tier` 填 null. [读码]
- 面板 `jobKindWord` 与角标 `jobFor` 都将非数值或 `< 2` 的 `tier` 判为转封装. [读码]
- 临时脚本复现: 正在转封装 (tier=0) + 排队转码 (无进度) 的快照为 A tier=0 / B tier=null; 按前端规则两者都显示转封装. [实测]

## 验收标准

- 先转封装后转码: 排队中的 MP4 在任务面板显示 `转码`, 卡片角标显示 `转码中 排队中`.
- 先转码后转封装: 原结果保持正确; 两个转码, 两个转封装, 混合任务各自类型独立正确.
- 刚登记尚未上报进度的 `准备中` 转码按 `kind` 显示转码; 角标状态为 `准备中`.
- 运行中从低档升级到 `tier=2` 时, 快照 `kind` 按实际档位修正为 transcode.
- 缺 `kind` 且无 `tier` 的夹具在面板与角标显示中性 `处理中`, 不显示转封装.
- 既有任务队列, 取消, 完成通知栏与布局回归不退化.

## 检查命令

- `node test/taskregistry.mjs`
- `node test/q06routes.mjs`
- `node test/bgpanel.mjs`
- `node test/transcodecheck.mjs`
- `node test/runall.mjs --tier=quick`
- `node test/playservice.mjs`, `node test/sputilcheck.mjs`

## 证据要求

- 证据标注 `[实测]` / `[读码]` / `[推断]` / `[文档]`; 结论与断言数落盘到 `report.md` 与 `status.md`.
