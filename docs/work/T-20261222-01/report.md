# T-20261222-01 报告

任务编号: T-20261222-01

负责人: lead (admin-gate)

日期: 2026-12-22 (Asia/Shanghai)

证据口径: `[实测]` 实际执行过命令或测试; `[读码]` 只读当前源码或文档; `[推断]` 由实测或读码推导; `[文档]` 转述既有记录.

## 1. 目标与授权

甲方 2026-12-22 同意 "轻量收口现在做, 重工程项书面接受或推迟", 并把剩余计划管理权交给 admin-gate. 本任务完成三阶段改进路线计划的最终判定, 台账同步, 1.12.0 版本记录, 以及 README 中本地全量发布门禁与 CI 快速检查的职责说明.

## 2. 最终判定

完整判定与书面接受范围见 `docs/decisions/D-20261222-01-three-phase-closure.md`.

- 第一阶段 R1-01 至 R1-06: 完成.
- 第二阶段 R2-01 至 R2-06: 主体完成并收口, 带既有书面附注与残余.
- 第三阶段: R3-03 完成; R3-01, R3-02, R3-05, R3-06 部分完成并按书面残余接受; R3-04 未实施并按书面残余接受.
- 结论: 三阶段路线计划本轮按 "轻量收口" 关闭, 但不表述为 18 项全部 fixed 或全部完成.

## 3. 改动清单

### 3.1 归档与决策

- `docs/archive/LanShelf-三阶段改进路线计划-2026-12-18.md`: 新增归档副本, 首个标题前加 historical 标记与归档说明, 正文标点按仓库规范转为 ASCII, LF 换行, UTF-8 无 BOM. 已用脚本核对归档正文与规范化后的桌面原文逐字一致; 桌面 `C:\Users\CyLin\Desktop\12.18\LanShelf-三阶段改进路线计划-2026-12-18.md` 随后删除.
- `docs/archive/README.md`: 增加三阶段路线计划归档索引行.
- `docs/decisions/D-20261222-01-three-phase-closure.md`: 新增收口决定, 含分阶段判定, 书面残余表, 发版与台账同步说明, 回退与验证.
- `docs/decisions/README.md`: 索引增加 D-20261222-01, 最后核对日期改为 2026-12-22.

### 3.2 当前台账

- `docs/current/CONFLICTS.md`: C-27 状态由 `open` 更正为 `fixed (accepted; 2026-12-22 台账同步)`, 依据 `docs/work/T-20261218-09/lead-acceptance.md` 与 C-33/C-36/C-37; 文末追加三阶段路线计划收口记录. 当前表格无 `open` 行.
- `docs/current/BACKLOG.md`: 刷新到 2026-12-22 基线, 版本 1.12.0, origin 已配置, 计划状态与恢复入口更新, 旧 "无 remote" 与 "1.11.0" 表述清理.
- `docs/ops/CAPACITY.md`: 目录扫描上限行注明默认 0 (不限) 与 RSS 阈值兜底; 新增 3.4 节记录 P1/P2 复测数据; 第 6 节更新为 search 约 7.2s, 1k listSub p50/p95 约 5.5s/10.1s, C-32 accepted with residual.
- `docs/current/ARCHITECTURE.md`: 末尾追加三阶段路线计划收口条目.
- `docs/work/T-20261218-03/current-summary.md`: 追加收口与 1.12.0 版本记录小节.
- `docs/work/T-20261218-03/status.md`: 状态头 running -> passed (2026-12-22 收口).
- `docs/work/T-20261218-10/status.md`: 状态头 running -> passed (C-35 fixed).
- `docs/work/T-20261218-12/status.md`: 状态头 running -> passed (C-30 accepted with residual).
- `docs/work/T-20261218-13/status.md`: 状态头 running -> passed (C-32 accepted with residual).

### 3.3 版本与发布记录

- `package.json`: version 1.11.0 -> 1.12.0.
- `server.js`: APP_VERSION 1.11.0 -> 1.12.0; 版本注释新增 1.12.0 行, 指向 D-20261222-01. 无其他产品代码改动.
- `CHANGELOG.md`: 新增 `## 1.12.0 (2026-12-22)` 小节, 覆盖 Q-01 至 Q-10, T-20261221-01 与书面接受残余.
- `README.md`: 发版注意注明当前版本 1.12.0; 发布打包清单新增 "发布门禁" 条目, 写明发版前本地执行 `node tools/dev/gate.mjs --full`, `.github/workflows/gate.yml` 只负责 quick, doc 与 package-smoke 快速检查.

## 4. 验证记录

### 4.1 已在最终版本上执行的检查

- `node --check server.js` -> exit 0 `[实测]`.
- `node test/runall.mjs --only=doc` -> 6/6 通过, fwlint 732 文件零全角, versionlint, changeloglint, partlint 通过 `[实测]`, 时间 2026-12-22 05:01.
- `node test/runall.mjs --tier=quick` 在改动前基线 606118d 上 9/9 通过 `[实测]`; 改动后随完整门禁 b 的 quick-static 再次 9/9 通过.
- 完整门禁第一次 `gate-full-2026-12-22a.log`: quick-static 9/9, doc 6/6, package-smoke 48/0 (version=1.12.0) 均通过, 但 iso-full 启动时端口 9333-9337 被另一批测试占用, 预检拒绝启动, exit 1. 该日志保留为失败记录; 当时检查端口已释放, 仅真实服务 PID 1048 在运行.
- 完整门禁第二次 `gate-full-2026-12-22b.log`: exit 0, node 26.15.0, 2026-12-22 05:02:48 开始; quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full ok 1268.5s, `COUNTS selected=95 passed=94 failed=0 skipped=1`, 唯一 skip 为 p1check 按设计缺少 LS_PASS; `[gate] done failed=0`; fwlint 733 文件零全角, versionlint 1.12.0 两处一致 `[实测]`.
- 最终文档集 (含 report/verdict/status) 的 doc 与 quick 复跑: doc 6/6, fwlint 734 文件零全角, commentlint 违规 0, versionlint 1.12.0; quick 9/9; `git diff --check` exit 0 `[实测]`.

### 4.2 归档核对

- 归档正文与规范化原文逐字比较结果 True; 提交前仅去除 4 个 Markdown 硬换行行尾空格, 文本内容不变; 归档无 CRLF, 无全角标点, 无 BOM `[实测]`.
- 桌面副本已删除; 桌面 `12.18` 目录无遗留文件 `[实测]`.

## 5. 未纳入本轮的事项

- 不实施 R3-04 配置自动迁移工具, dry-run, 自动备份, 回退与 fsync 评估; 不实施 request id 与日志等级; 不新增 CI 夜间或手动 full job. 这些均已在 D-20261222-01 中书面接受为残余并写明后续触发条件.
- 本轮已按甲方 2026-12-22 确认提交并推送: 提交 `13ffd84402687ff40a8c900980cce40765f846a9` (23 files changed, 566 insertions, 31 deletions), 推送 `606118d..13ffd84 main -> main`; 推送后 main 与 origin/main 同步.

## 6. 风险与回退

- 本轮只改版本常量, 版本注释与文档, 无产品行为变化.
- 回退方式: 还原上述文件到 `606118d` 并恢复桌面原计划副本 (归档正文可逆转换为原标点) 即可.
