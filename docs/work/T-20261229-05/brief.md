# T-20261229-05 任务包: 任务身份与通知

任务编号: T-20261229-05

任务名称: 任务, 取消和完成通知使用完整任务身份

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-04: 后端任务快照, 归属标记, 前端面板/角标, 取消和完成通知都使用完整任务键, 不再只用 `rel`.
2. 修复 F-08: 排队或准备中的转码任务取消时显示"转码".
3. 修复 F-09: 后台任务取消检查服务端结果, 失败不报成功, 请求带任务键或 `force`.
4. 修复 F-17: `doneAcked` 有界, 随身份清理, ack 失败可重试或保留.

## 背景摘要

同一文件可以同时存在普通任务, 不同音轨任务和强制转码任务. 审查复现:

- `/api/play/jobs` 对同一 owner 返回两条同 `rel` 任务时, 两条都被标成 `mine:true`.
- `spBgChipPick` 以 `rel` 为 Map 键, 两条任务只剩一条.
- `playDone.ack(owner, rel)` 会删除该 `rel` 的全部完成事件.
- 排队中的转码任务取消时, 服务端 `why` 和前端取消屏都显示"转封装".

详细证据见桌面审查报告 F-04, F-08, F-09, F-17.

## 覆盖问题

- F-04 [P1]: 任务与完成通知只用 `rel` 作为身份.
- F-08 [P2]: 排队/准备中的转码取消仍显示转封装.
- F-09 [P2]: 后台任务取消乐观成功且缺少 `force`.
- F-17 [P3]: `doneAcked` 无上限且 ack 失败后刷新重现.

## 允许修改的文件

- `src/play-service.js`, `src/task-registry.js`, `src/play-owner.js`
- `src/routes/play-jobs.js`, `src/routes/play-done.js`, `src/routes/play-cancel.js`, `src/routes/play-status.js`, `src/routes/play.js`, `src/routes/play-plan.js`
- `public/sp-util.js`, `public/index.html`, `public/parts.json`
- `server.js` 仅在接线需要时修改, 且与 T-20261229-04 串行
- `test/taskregistry.mjs`, `test/q06routes.mjs`, `test/bgpanel.mjs`, `test/transcodecheck.mjs`, `test/selftest.js`, `test/mobilecheck.mjs`, `test/runall.mjs`
- `docs/work/T-20261229-05/**`

## 只读范围

- `tray*.ps1`, `src/search-*`, `src/cache-policy.js`, `src/config-update.js`.
- `docs/current/` 作为契约参考.

## 明确排除

- 不改搜索, 托盘, 共享文件夹并发保存, 图片灯箱, 设置页 dirty.
- 不改变队列并发数或调度顺序.
- 不新增后台任务概念; 任务归属仍按 `clientId + 登录用户`.

## 已知候选事实

- 后端任务键包含 `audioIdx` 和 `force` [读码].
- `playJobsSnapshot` 不输出任务键; `mine` 按 `rel` 集合计算 [读码].
- `spBgChipPick` 和 `jobsByRel` / `myJobsByRel` 按 `rel` 索引 [读码].
- 同 `rel` 双任务探针: 两条均 `mine:true`; 前端 Map 大小 1 [实测].
- 排队转码取消探针: `recKind=transcode`, `why` 为转封装 [实测].
- `test/selftest.js` 目前断言同一 `rel` 只占一行, 需要随新任务身份模型更新 [读码].

## 验收标准

1. 同文件多任务在面板中逐条显示, 归属准确, 取消互不影响.
2. 每个任务有稳定键, 服务端和前端都能按任务键关联.
3. 排队中的转码任务取消显示"转码任务已取消".
4. 服务端返回 403, 409, 500 或 `stopped:false` 时, 前端不显示取消成功.
5. 完成通知按任务键独立显示, 独立已读; ack 失败不静默丢失.
6. `doneAcked` 有容量/TTL/身份清理.

## 检查命令

- `node test/taskregistry.mjs`
- `node test/q06routes.mjs`
- `node test/bgpanel.mjs`
- `node test/transcodecheck.mjs`
- `node test/selftest.js`
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录后端 API 字段变化和前端消费变化.
- 提供同文件普通/多音轨/强制任务并存的测试结果.
- 提供取消失败和取消成功的对照.

## 依赖关系

- 依赖 T-20261229-03.
- 与 T-20261229-07, T-20261229-09 共享 `public/index.html`, 必须串行.
- 若修改 `server.js`, 与 T-20261229-04 串行.
