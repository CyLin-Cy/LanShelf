# T-20261216-28 修订说明 (回应 verifier-35 RETURN)

日期: 2026-12-16 18:44 +08:00

依据: `verdict.md` (verifier-35, 结论 RETURN, 3 个阻断项 B1-B3 均为文档/报告事实错误, 无产品缺陷). 本文件记录逐项修订; 原件 `verdict.md` 未覆盖, 复核请写 `verdict-r2.md`.

## B1 映射漏任务

`docs/decisions/D-20261216-05-plan-closure.md` 第 1 节补两行:

- `| 第 4 阶段前置设计 (前端 boot 与同步总线脱离 SP 的状态归属) | T-20261216-10 | PASS (r4, verifier-14) | docs/decisions/D-20261216-02-frontend-state-ownership.md (12 节, 最终 547 行): 前端结构与状态归属设计, 5.2 五步与批次 A/C 的实施方案依据 |`
- `| 批次 B 第 1 步评估 (迁 SP.sync 14 子字段到独立对象) | T-20261216-13 | PASS (verifier-19) | docs/decisions/D-20261216-03-sync-bus-extraction.md: 方案 A (顶层 const SyncBus + SP.sync 引用别名) 被推荐并随后由 T-20261216-14 实施 |`

另把表内与统计里的短写展开为全名 (`T-20261216-12 (SyncDom), T-20261216-14 (SyncBus 建立), T-20261216-15 (SyncBus 代码改名), ...`; 批次 A 行改为 `T-20261216-16, T-20261216-17, T-20261216-21, T-20261216-22`; PASS-WITH-NOTES 列表改为全名). 实测: `docs/work/` 30 个任务目录的编号在 D-05 全文中均出现 (`not in D05: (none)`).

## B2 计数与背景失实

- 背景句: "29 个任务" -> "30 个任务目录 (T-20261215-01, T-20261215-02, T-20261216-01 至 T-20261216-28; 其中 T-20261216-28 为本收口任务). 29 个实施任务全部 status passed, 各有 brief/status/report 与 verdict.md; 管理层记录中 T-20261215-01 用 manager-signoff, T-20261215-02 无 manager-close.md, 自 T-20261216-01 起各任务有 manager-close.md. 回滚快照不是每个任务都有 (见第 2 节)."
- 第 2 节任务包行: "30 个任务目录 ... 29 个实施任务 status passed 且各有 verdict.md; 另有 T-20261216-28 收口任务 (当前 review, 验收结论见其 verdict.md)".
- 第 2 节回滚快照行: "`backup/rollback-T-*` 共 25 个目录 (含本任务 T-20261216-28); 无快照的任务: T-20261215-01, T-20261215-02, T-20261216-02, T-20261216-10, T-20261216-13".
- 第 3 节末条: 改为 "29 个实施任务最终 status 均为 passed. 返工形态不一: T-20261216-17 / 18 / 23 的 RETURN 原件留在 verdict.md, 复验结论写 verdict-r2.md; T-20261216-10 / 11 / 14 另有 verdict-r*.md 文件且最终结论在 verdict.md; 原件均未被覆盖, 具体以各任务目录实际文件为准."

## B3 report 第 4 节误把真实服务响应当隔离实例观测

重写 `report.md` 第 4 节:

- 临时实例: `%TEMP%\t28\fullrun\*`, PORT=8787, PID 18168; 临时 `server.out.log` (981 字节) 末行 `[2026-12-16 18:26:03] FATAL server error: listen EADDRINUSE: address already in use 0.0.0.0:8787`, 进程已退出; 8787 监听仍是真实 PID 10724 (0.0.0.0).
- 失误披露: 探活 `%TEMP%\t28\probe-run.cjs` 请求 `http://127.0.0.1:8787/`, 是真实服务响应; 真实 `logs/server.out.log` 在 18:26:07 多两行只读 GET: `GET 200 / 34ms` 与 `GET 401 /api/stats 0ms`; 未触发写接口或审计动作; `admin-audit.log` 仍 18212 `C6E29767...AA41C`; `config/` 8/8; PID 10724/16420 未杀未重启.
- 结论: 未在隔离实例上执行默认全量, 未运行无参数 `node test/runall.mjs`; 原因 (默认 BASE 8787 指向真实服务; 隔离实例不能绑同端口; 其他端口与套件固定端口/默认连真实实例冲突).
- 第 5 节同步注明真实 `logs/server.out.log` 多两行 GET 记录, 其余日志未变.

## 非阻断观察处置

- C-18 证据列行号漂移: D-05 第 4.1 节与 CONFLICTS C-18 行改为 "抽核对 README:19 与 test/README:48 仍一致; README:257/282 与 test/README:174 行号已漂移, 属易漂移断言"; 决定不变.
- 返工形态: 见 B2 第 4 条.
- "全部套件均已复跑": 改为 "已在本会话中单独或分组复跑的套件记录见 T-20261216-27 与本任务报告 (未在一次性整组中重跑全部 67 条)"; 第 3 节前加 "历史上 (T-20261216-27 结案后及更早任务) 已复跑并记录".
- setcheck 651/7: 标注为 T-20261216-20 历史隔离复跑记录, 本任务未复跑; 另注明 T-12/T-20 verdict 的 430/4 与 652/6 属环境/夹具差异.
- dirty 148: 标为 `git status --short` 默认口径; `-uall` 见当次运行.
- fwlint 文件数: 报告写 468 (当次运行); 验收后为 471 (文档递增), 动态值.

## 修订后文件哈希 ([实测], 写入本文件前)

- `docs/decisions/D-20261216-05-plan-closure.md`: 11208 字节 `916D86F44F4F4C2ACD6CB48400CC2826617E8BBD1BC8D204B67893126D8CB57C` (复核 r2 后按非阻断观察再改为 11299 字节 `02F3721A44399079C52F634C8B2B7D360D947FF2FB9D5DBF59792AC56310D1AF`: T-10 验收者 verifier-15, D-02 标注验收时 547 行, manager-close 措辞, 标题 最终度量)
- `docs/current/CONFLICTS.md`: 26818 字节 `3B0480FAB8ADA02561A9C0C8EC02FC8F5D46B2AA4533D9E7391F1B7C5BCE2A56`
- `docs/work/T-20261216-28/report.md`: 8845 字节 `D5A836A90FE73FC84421D4AC1BB31B215A81D1E4D32A6FE4DA07BF79EA32245A`
- `docs/decisions/README.md` 1230 `38703780...15B5C` 与 `docs/current/ARCHITECTURE.md` 31272 `3645D4BA...3B5A5` 未再变.
- `fwlint` 471 文件零全角; `runall --only=doc` 6/6.
