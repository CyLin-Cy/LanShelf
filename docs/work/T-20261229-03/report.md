# T-20261229-03 报告

任务编号: T-20261229-03

状态: passed (整改完成, 待用户决定是否提交)

负责人: lead

## 完成情况

2026-12-29 完成的 17 项审查问题整改, 按 T-20261229-04 至 T-20261229-11 任务包推进, 全部修复并通过验收. 各执行包的 report / status / verdict 已落盘到 `docs/work/T-20261229-NN/`.

## 17 项问题与修复归属

| F 编号 | 级别 | 标题 | 任务包 | 修复要点 | 验收结论 |
| --- | --- | --- | --- | --- | --- |
| F-01 | P0 | 点段绕过文件夹权限 | T-20261229-04 | normRelPath 拒绝完整 . 与 .. 段, 全链路统一规范化 | [PASS] |
| F-02 | P0 | 根内 junction 绕过权限 | T-20261229-04 | 列举/递归对每条目做真实目标判定; 嵌套根遍历所有包含根校验; 列表缓存键含请求 rel | [PASS] |
| F-03 | P1 | 429 发 Basic 挑战 | T-20261229-04 | sendTooManyAuth 去掉 WWW-Authenticate; API JSON, 文档 HTML | [PASS] |
| F-04 | P1 | 任务与通知只用 rel | T-20261229-05 | taskKey 端到端: 快照/mine/取消/完成通知/前端索引 | [PASS] |
| F-05 | P1 | 并发保存 roots 丢更新 | T-20261229-06 | 锁内字段级合并, 同字段 409, 覆盖键随改名映射 | [PASS] |
| F-06 | P1 | 保存封面清缓存 dirty | T-20261229-07 | 细粒度 dirty 域 (cover/cap/auto/dir/video) | [PASS] |
| F-07 | P2 | 增量索引大小写/残留 | T-20261229-08 | idxNoteDir 小写键, 删除/改名清理, 子树裁剪 | [PASS] |
| F-08 | P2 | 排队转码取消显示转封装 | T-20261229-05 | 取消原因与回包 kind 优先取 rec.kind | [PASS] |
| F-09 | P2 | 后台取消乐观成功缺 force | T-20261229-05 | 等服务端确认, 失败保留任务行; 灯箱 cancel 检查 stopped | [PASS] |
| F-10 | P2 | 灯箱旧回调写入新舞台 | T-20261229-09 | img.onload/onerror 与 p.onload 当前条目守卫 | [PASS] |
| F-11 | P2 | capMode 保存失败界面不一致 | T-20261229-07 | spCapFlush 失败重画恢复旧值 | [PASS] |
| F-12 | P2 | 登录气泡 Esc 被吞 | T-20261229-07 | 设置页捕获阶段先关气泡, 焦点回 whoBtn | [PASS] |
| F-13 | P2 | 过期 sid 胶囊显示已登录 | T-20261229-07 | spLoadConfig 清理本地 auth; spAuthRender 要求 SP.admin | [PASS] |
| F-14 | P2 | 探活成功清快速退出计数 | T-20261229-10 | 仅稳定期或显式重启清零 | [PASS] |
| F-15 | P3 | 退出码解析匹配访问日志 | T-20261229-10 | 进程退出码优先; diag 只认带时间戳结构化行 | [PASS] |
| F-16 | P3 | sessionsView 文档漂移 | T-20261229-11 | ARCHITECTURE/README 改为 admPerm 按账号覆盖 | [PASS] |
| F-17 | P3 | doneAcked 无界/ack 失败重现 | T-20261229-05 | 容量/TTL/身份清理, ack 等待响应并保留通知 | [PASS] |

## 关键回归结果

- 最终隔离全量回归 `node test/runall.mjs --iso --tier=full`: selected=111, passed=110, failed=0, skipped=1 (p1check 缺 LS_PASS), 退出码 0, 35m57s [实测].
- 文档门禁 `node test/runall.mjs --only=doc`: 6/6 [实测].
- 测试改写的 `docs/work/T-20261224-01` 与 `T-20261224-02` 下 15 张历史截图已用 git restore 恢复 [实测].
- 新增测试: test/pathperm.mjs, test/rootsconcurrency.mjs; test/runall.mjs 已登记 pathperm 与 rootsconcurrency.

## 未提交状态

- 未执行 git commit / git push (未经用户明确要求).
- 工作区: 25 个修改文件 + 9 个任务包目录 + 2 个新测试文件, 无其它意外改动.
- 唯一跳过: p1check 缺少 LS_PASS, 属套件既定设计.

## 恢复指引

- 压缩/恢复后按顺序读: AGENTS.md, docs/current/README.md, ARCHITECTURE.md, CONFLICTS.md, 本报告, docs/work/T-20261229-03/status.md, 各任务包 report/verdict.
- 下一步: 待用户决定是否提交; 若继续, 可先跑 p1check (设置 LS_PASS) 补齐真实账号链路.
