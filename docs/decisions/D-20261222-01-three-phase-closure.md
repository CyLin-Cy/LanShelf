# D-20261222-01 三阶段改进路线计划收口决定

日期: 2026-12-22

状态: current

依据: 甲方 2026-12-22 同意 "轻量收口现在做, 重工程项书面接受或推迟", 并把剩余计划管理权交给 admin-gate (lead).

背景: `docs/archive/LanShelf-三阶段改进路线计划-2026-12-18.md` 定义了 R1-01 至 R3-06 共 18 个工作项与三阶段出口条件. 2026-12-22 按当前代码, 测试记录与台账逐项核对, 需要给出最终判定并明确哪些残余不再阻塞本轮关闭.

判定基线: 代码与测试基线 `606118d0c73ce58913d8e34c72402f29f1a9ce81`; 最近完整门禁 `docs/work/T-20261221-01/gate-full-2026-12-21c.log` exit 0 (selected=95 passed=94 failed=0 skipped=1, 唯一 skip 为按设计跳过的 p1check). 本轮升级到 1.12.0 后的验证结果见 `docs/work/T-20261222-01/report.md`.

## 1. 分阶段判定

### 第一阶段: 完成

- R1-01 本机信任统一: C-23 fixed; `q01trust` 34/0.
- R1-02 工具路径收权: C-24 fixed; `q02pathguard` 29/0.
- R1-03 配置原子更新: C-26 fixed; `q03atomiccfg` 19/0.
- R1-04 直链与活动内容: C-25 fixed; `q04privacy` 51/0.
- R1-05 发布包修正: 白名单打包与解压 smoke 已落地, `packagesmoke` 覆盖启动, 首页, 设置页, 托盘和缺文件负向.
- R1-06 关闭误报与假成功: C-33, C-36, C-37 fixed; Q-08 有条件验收的两项范围由 `docs/work/T-20261218-09/lead-acceptance.md` 书面接受.

### 第二阶段: 主体完成并收口, 带书面附注

- R2-01 路由表与中间件: 44 个声明式路由模块; `handle()` 只保留装配, 认证与分派; C-30 accepted with residual.
- R2-02 任务注册表私有化: 返回冻结门面与显式命令, 不导出可变 Map; `taskregistry` 119/0; C-28 accepted with notes.
- R2-03 播放与字幕状态机: `q05taskstate` 16/0, `subtitlegrace` 25/0, 优雅关闭与子进程回收已有回归; 完整 owner-generation 状态机明确不做.
- R2-04 前端宿主拆分: C-34, C-35 fixed; `q07behavior` 128/0, `q07syncfail` 36/0; 统一 HOST 显式分流替代物理拆事件注册文件, 已书面接受.
- R2-05 测试门禁重构: 档位与结构化 skip 已落地; `npm test` 指向 quick 静态档; 隔离全量与 shape/device 显式运行; Q-09 维持 accepted with notes (setcheck 仍为 shape 档, dpcheck 余 1 处 new Function).
- R2-06 异常与接口语义: C-33, C-36, C-37 fixed; `q08methods` 81/0, `q08reliability` 29/0.

### 第三阶段: 部分完成, 残余书面接受

- R3-01 容量预算与异步索引: 部分完成, 按残余接受.
- R3-02 可观测性与日志: 部分完成, 按残余接受.
- R3-03 TLS 或能力字段收口: 完成; 误导性 `tls` 字段删除, 服务仅 HTTP, README 说明明文 HTTP 与反向代理风险.
- R3-04 配置迁移与持久化: 未实施, 按残余接受.
- R3-05 发布自动化与 CI: 部分完成, 按残余接受.
- R3-06 结构收尾: 部分完成, 按残余接受.

## 2. 书面接受残余

以下范围自本决定起作为 "accepted with residual" 管理, 不再阻塞三阶段路线计划本轮关闭; 不接受把三阶段整体表述为全部 fixed 或全部完成.

| 工作项 | 接受保留的残余 | 理由与后续触发条件 |
| --- | --- | --- |
| R3-01 | 默认 `scanLimit` 仍为 0 (不限), 由 RSS 384/512 MB 软阈值兜底; 高延迟 SMB 下 search 约 7.2s, 1k 文件 listSub p50/p95 约 5.5s/10.1s; 搜索 O(n) 全表; `loadIndexFile` 峰值未单独采样; 6 核全速, 8+ 路 1080p/4K, 对称 netem, USB2.0 与真实浏览器取流未覆盖. | 单机小规模局域网场景已有实测边界与可观测字段; 更高规格或大库需求出现时再单独立项. |
| R3-02 | 未实现 request id 与日志等级字段; 现有日志为脱敏文本行, 已有异步有界队列, 轮转, `/api/stats` 指标与运行状态分区. | 当前排障以本机日志与 `/api/stats` 为主; 出现跨请求关联或集中采集需求时再补. |
| R3-04 | 不实现 `schemaVersion`, 旧布局迁移工具, dry-run, 自动备份与回退, fsync 评估; 现行策略为无自动迁移, 旧平铺配置由维护者手工移入 `config/` 后重启, 已在 README 写明. | 当前没有需要支持的旧布局生产安装; 若首次对外发布前发现此类安装, 或计划正式发行升级包, 应重新评估并单独立项. |
| R3-05 | CI 只跑 quick, doc, package-smoke 快速检查, 不跑隔离全量; 发布门禁为本地 `node tools/dev/gate.mjs --full`; 不新增夜间或手动 full job; 发版仍为人工流程. | Windows runner 上隔离全量与托盘/浏览器套件成本高且易波动; 日后需要无人值守发布时再增加夜间或手动触发 full job. |
| R3-06 | `server.js` 仍保留 Everything 客户端与缩略图底层生成器等注入实现, 仍有一定规模; setcheck 仍属 shape 档; dpcheck 余 1 处 new Function. | 继续拆分涉及关闭与错误路径核心风险, 收益低于风险; 安全或并发缺陷出现时再按任务包处理. |

## 3. 本轮同步与版本记录

- 归档计划原文并加 historical 标记, 桌面副本删除.
- 版本升至 `1.12.0`; `package.json`, `server.js` 的 `APP_VERSION`, `server.js` 版本注释与 `CHANGELOG.md` 新版本小节同步.
- README 写明: 发布前在本地执行 `node tools/dev/gate.mjs --full`; `.github/workflows/gate.yml` 只负责 quick, doc 与 package-smoke 快速检查.
- 台账同步: CONFLICTS C-27 状态更正为 fixed (accepted); CAPACITY 第 6 节更新为 P1/P2 后数据与 accepted with residual; BACKLOG 刷新到 1.12.0 当前基线; T-20261218-03/10/12/13 状态头更新.

## 4. 影响与回退

- 本轮不改产品行为; `server.js` 只改版本常量与版本注释.
- 如需回退, 恢复上述文档与版本字段到 `606118d` 即可, 无数据格式变化.
- 本决定不删除任何既有测试或历史证据; 后续优化项仍可在 CONFLICTS 或新任务包中追踪.

## 5. 验证

见 `docs/work/T-20261222-01/report.md` 与 `verdict.md`: doc 6/6, quick 9/9, packagesmoke 48/0, `node tools/dev/gate.mjs --full` exit 0.
