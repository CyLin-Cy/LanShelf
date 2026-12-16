# T-20261216-28 员工报告

任务编号: T-20261216-28

对应要求: 按 `LanShelf 分阶段整改计划` (桌面文件 `LanShelf-分阶段整改计划-2026-12-16.md`) 收口: 汇总全部阶段与 30 个任务目录 (29 个实施任务 + 本收口任务) 的映射, 落盘最终度量与残余事项, 对 C-18 作出决定, 更新治理台账与索引; 不改任何产品代码, 测试或运行行为.

## 1 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `docs/decisions/D-20261216-05-plan-closure.md` | 新建 | 11299 字节 `02F3721A44399079C52F634C8B2B7D360D947FF2FB9D5DBF59792AC56310D1AF` (初版 9466 `945BA557...F70C5`, 按 verifier-35 RETURN 的 B1/B2 修订: 补 T-20261216-10 / T-20261216-13 两行, 任务数 29->30 目录口径, 回滚目录 24->25, 背景句与管理记录/返工形态措辞, 并把表内任务编号短写展开为全名使 30 个目录编号均在文中出现; 复核 r2 后再按非阻断观察改正 T-10 验收者为 verifier-15, D-02 标注 "验收时 547 行", manager-close 措辞与标题 "最终度量") | 阶段 -> 任务映射表 (第 1 阶段上下文止血 / 第 4 阶段前置设计 T-10 / 批次 B 评估 T-13 / 第 2 阶段 P0 / R0+P1-1 / 第 3 阶段四模块 / 第 4 阶段五项 / 批次 A / 文档清理 / 批次 D 评估与三批清理 / 夹具修复 / 本收口任务), 最终度量表, 验收统计, C-18 决定, 残余事项, 验证命令 |
| `docs/decisions/README.md` | 1071 `FC0B3F88...AE24` | 1230 `38703780CD66657819253C1802C073485E2507042E29C49FDF7C59E887515B5C` | 索引新增 D-05 一行 |
| `docs/current/CONFLICTS.md` | 26414 `0D431138...E4811` | 26818 `3B0480FAB8ADA02561A9C0C8EC02FC8F5D46B2AA4533D9E7391F1B7C5BCE2A56` (初版 26742 `726B7432...B403`, 复核后微调 C-18 措辞: 只抽核对 README:19 与 test/README:48, 行号 257/282/174 已漂移) | 仅 C-18 行: 状态 proposed -> verified, 下一步改为核对结论 + 决定 (不新增第二份文档一致性 lint, 漂移继续走台账), 引用 D-05 第 4.1 节. 当前 22 行: fixed 20 / verified 2 (C-13, C-18) / open 0 |
| `docs/current/ARCHITECTURE.md` | 31136 `FEBE10B6...DE06` | 31272 `3645D4BA8AAC830DBD42D468CCDCA602F12D552FFC6BB8459E5910E5AA83B5A5` | 第 10 节新增 1 行指针: 分阶段整改计划收口记录 `docs/decisions/D-20261216-05-plan-closure.md` |
| 产品代码与测试 | `server.js` 746733 `92B5F8D5...107AE`; `public/index.html` 1309856 `065A57D6...6B93`; `src/*`, `public/sp-util.js`, `public/parts.json`, `test/*`, `tools/*` | 未改动 | - |

回滚快照 `backup/rollback-T-20261216-28/`: 2 快照 (`docs__decisions__README.md`, `docs__current__ARCHITECTURE.md`) + MANIFEST (config 8 项).

## 2 C-18 决定 ([读码] + [实测])

抽核对 C-18 所列位置: `README.md:19` 已为 "`npm test` 跑完整回归 (`node test/runall.mjs`)" (仍与实现一致); `test/README.md:48` 说明 runall 默认不含 groupOnly 套件 (仍一致); 证据列中 `README.md:74` 当前为空行, `README.md:257`/`README.md:282`/`test/README.md:174` 的行号已随文档增删漂移 (长期引用改用关键词/符号), T-20261216-23 已在当时修正并复核过所列内容. "不能只靠现有 lint 发现" 这一机制事实仍成立. 决定: **不新增**文档与实现一致性 lint -- 这类 lint 必须硬编码文档行号或文案清单, 会成为与 `commentlint` / `changeloglint` / `tierlint` 并列的第二份事实源; 文档与实现的漂移继续按 `CONFLICTS.md` 台账登记并在 doc 任务里逐条核对. C-18 由 proposed 改 verified, 决定写入 D-05 第 4.1 节与 CONFLICTS C-18 下一步列.

## 3 本轮复跑 ([实测], Node v26.15.0, `E:\LanShelf`)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/p0fix.mjs` | 0 | 75 通过 / 0 失败 (临时数据目录 + 真实 server.js 子进程; 覆盖网页上限准入与清理, 写失败回滚, 内容会话撤销, 启动清理顺序, 自动清理并发合并) |
| `node test/p0-gate.mjs` | 0 | 54 通过 / 0 失败 (直接 /api/play 准入, 清理失败不启动, 全部显式踢出路径) |
| `node test/p1lock.mjs` | 0 | 52 通过 / 0 失败 (同目录异端口第二实例拒绝, 路径归一, 退出与强杀释放, 并发争抢, 锁异常) |
| `node test/configstore.mjs` | 0 | 48 通过 / 0 失败 |
| `node test/sessionstore.mjs` | 0 | 106 通过 / 0 失败 |
| `node test/cachepolicy.mjs` | 0 | 103 通过 / 0 失败 |
| `node test/serverlifecycle.mjs` | 0 | 61 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 468 文件零全角 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |

历史上 (T-20261216-27 结案后及更早任务) 已复跑并记录 (未在一次性整组中重跑全部 67 条): sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, taskregistry 76/0, dpcheck 109/0, partlint 3/0, tierlint 108/0, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0, gracetailcheck 33/0, logpoll 24/0, commentlint 5 处既有.

## 4 隔离全量的尝试与结论 ([实测])

尝试在隔离环境起一份临时 `server.js` 以跑默认全量: 设置 `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA` 全部指向 `%TEMP%\t28\fullrun\*`, `PORT=8787`, PID 18168. 临时实例日志 `%TEMP%\t28\fullrun\logs\server.out.log` (981 字节) 末行为 `[2026-12-16 18:26:03] FATAL server error: listen EADDRINUSE: address already in use 0.0.0.0:8787`, 临时进程已退出; `Get-NetTCPConnection -LocalPort 8787` 显示 8787 监听持有者仍是真实 PID 10724 (0.0.0.0).

**失误披露**: 随后用于探活的 `%TEMP%\t28\probe-run.cjs` 请求的是 `http://127.0.0.1:8787/`, 而 8787 是真实运行中服务, 所以那一对 `GET / -> 200` 与 `GET /api/stats -> 401` 实际是 **真实 PID 10724 的响应**, 不是隔离实例的观测. 真实 `logs/server.out.log` 因此在 18:26:07 多出两行只读 GET 记录: `GET 200 / 34ms` 与 `GET 401 /api/stats 0ms` (另加既有每 30 秒 `/api/stats` 轮询照常增长); 未触发任何写接口或审计动作, `logs/admin-audit.log` 仍 18212 字节 `C6E29767...AA41C`, `config/` 8/8 未变, 真实 PID 10724/16420 未杀未重启. 先前 report 初版把这两条响应误记为隔离实例的探活结果并称真实 logs 未因本轮变化, 现按实测更正.

结论: **未在隔离实例上执行默认全量**, 本任务也没有运行无参数 `node test/runall.mjs`. `runall` 默认 `BASE=http://127.0.0.1:8787/` 指向真实运行中服务; 隔离实例无法绑定同端口; 若 `--base=` 指向别的端口, 多套件固定端口 (8795/8797/8798/8799/9335/... 见 runall 头注释) 与默认连真实实例的套件仍会冲突. 本轮仅单独复跑第 3 节所列 9 项 (其余套件在 T-27 及更早任务中复跑并记录); 整组默认全量仍待后续任务以逐套件隔离的方式处理.
## 5 隔离 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 git add/commit/push.
- 真实 PID 10724 / 16420 存活且启动时间 (2026/12/15 10:08:33 / 02:07:06) 未变; `config/` 8/8 与 T-27 MANIFEST 一致; 临时脚本只在 `%TEMP%\t28\`; 临时实例 PID 18168 已不在; 8799 无监听; `test-manual/` 无 T-28 新增. 真实 `logs/server.out.log` 因第 4 节披露的只读探活多两行 GET 记录 (18:26:07), 其余日志 (admin-audit 18212 / diag 175501 / err 0 / tray 131897) 未变; 真实 `server.diag.log` 无本轮新行.

## 5.1 修订记录 (verifier-35 RETURN 后)

- B1: D-05 第 1 节补 T-20261216-10 (D-02 前端结构设计, r4 PASS) 与 T-20261216-13 (D-03 同步总线评估, PASS) 两行; 映射现覆盖全部 30 个任务目录.
- B2: D-05 背景句与第 2 节度量改为 "30 个任务目录 = 29 个实施任务 (全 passed, 各有 verdict.md) + 本收口任务 (review)"; 回滚目录 24 -> 25 (含 T-20261216-28 自身; 无快照的 5 个为 T-20261215-01, T-20261215-02, T-20261216-02, T-20261216-10, T-20261216-13); 管理记录措辞改为: T-20261215-01 用 manager-signoff, T-20261215-02 无 manager-close.md, 自 T-20261216-01 起有 manager-close.md; 返工形态改为逐任务实际形态 (T-17/18/23 RETURN 原件在 verdict.md 且复验在 verdict-r2.md; T-10/11/14 另有 verdict-r*.md 且最终结论在 verdict.md; 原件均未覆盖).
- B3: 第 4 节改为如实记录: 临时实例 EADDRINUSE 已退出, 探活脚本误打真实 127.0.0.1:8787, 200/401 是真实 PID 10724 响应, 真实 logs/server.out.log 18:26:07 多两行只读 GET (200 / 34ms 与 401 /api/stats 0ms), 未写业务数据, admin-audit/config/进程未变.
- C-18 措辞与残余事项措辞 (setcheck 651/7 标为 T-20261216-20 历史值; dirty 口径; 各套件复跑范围) 一并按 verdict 非阻断观察修正.

## 6 未做

- 未跑默认全量整组 (原因见第 4 节); `setcheck` 7 条既有夹具失败未处理; `isProgramFilesDir` / 旧键清理 / `permVer` 等按 D-04 保留项未动; git 提交未做; 桌面计划副本未改.
