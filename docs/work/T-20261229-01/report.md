# T-20261229-01 员工报告

任务编号: T-20261229-01

报告人: lead

日期: 2026-12-29

## 根因

- 任务在 `playStatus` 中登记时只有 `startedAt`/`rel`/`force` 等字段, 没有类型字段. [读码]
- 类型此前从 `playProg.tier` 反推: 任务真正进入执行槽位并跑进 `convertPlayable` 后才写入 `tier`. 排队任务没有 `playProg`, 快照因此给出 `tier: null`. [读码]
- `taskRegistry.playJobsSnapshot` 原先把 `tier` 缺失填 null; 前端 `jobKindWord` 与 `jobFor` 都把 `tier` 非数值或小于 2 解释为转封装. 所以排队中的转码在面板和角标都变成转封装; 反向顺序时 MKV 排队的兜底值刚好等于其真实类型, 掩盖了缺陷. [读码]
- 临时单元复现: 运行中转封装 (tier=0) 与排队任务 (无进度) 的快照分别为 tier=0 与 tier=null; 按旧前端规则两条都显示转封装. [实测]

## 完成内容

1. `src/play-service.js`: 新增 `plannedJobKind`, 在任务登记时固定 `kind` (`transcode` | `remux`), 判定复用 `force || playReason.videoBad`; 探测异常时返回空串.
2. `src/routes/play-status.js`: 创建任务路径把已经算出的 `kind` 传入 `playStatus`.
3. `src/routes/play.js`: 阻塞入口登记或复用旧记录时写入/补齐 `kind`.
4. `src/task-registry.js`: 快照输出 `kind`, 实际 `tier` 存在时按实际档位修正 (兼容运行中升级), 无 `tier` 取计划 `kind`, 两者都无回空串.
5. `public/index.html`: 面板与角标统一经 `jobKindWord` 取类型; `kind` 优先, 数值 `tier` 仅作旧回包兜底; 都无则显示 `处理中`. 角标缺 `pct/stage` 时按 `queued` 显示 `排队中` 或 `准备中`.
6. 测试与文档同步: `taskregistry`, `q06routes`, `bgpanel`, `transcodecheck`, `test/README.md`, `ARCHITECTURE.md`, 本任务包.

## 验证结果

- `node test/taskregistry.mjs`: 139 通过 / 0 失败. [实测]
- `node test/q06routes.mjs`: 991 通过 / 0 失败. [实测]
- `node test/bgpanel.mjs`: 131 通过 / 0 失败. [实测]
- `node test/transcodecheck.mjs`: 144 通过 / 0 失败. [实测]
- `node test/runall.mjs --tier=quick`: 9/9 通过. [实测]
- `node test/playservice.mjs`: 41 通过 / 0 失败; `node test/sputilcheck.mjs`: 104 通过 / 0 失败. [实测]

关键断言:

- `bgpanel`: 运行中转封装 + 排队转码 (tier=null) 时, 面板显示 `转封装|转码|转码`, 排队转码角标显示 `转码中 排队中`.
- `bgpanel`: 准备中转码 (tier=null, queued=false) 面板显示 `转码`, 角标显示 `转码中 准备中`.
- `bgpanel`: 缺 kind 且无 tier 时, 面板与角标均显示 `处理中`, 不再默认转封装.
- `taskregistry`: 排队转码无 tier 时 kind=transcode; 已有 tier=2 时即使记录 kind=remux 也按实际修正为 transcode; 无 kind 无 tier 回空串.
- `transcodecheck`: 真实慢任务占用执行槽位时, 排队中的强制转码任务快照为 queued=true / tier=null / kind=transcode.

## 未解决事项

- 无. 产品原文件 `G:\视频测试` 未被改动; 测试均在临时数据/缓存目录进行.
