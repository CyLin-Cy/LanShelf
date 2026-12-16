# T-20261216-23 管理者结案

任务编号: T-20261216-23

结案时间: 2026-12-16 17:04 +08:00

结论: **passed** (首轮独立验收 verifier-30 判 RETURN, 列出 5 处文档事实错误 F1-F5 与 4 条观察; 全部修正后 verifier-30 第二轮复核 PASS-WITH-NOTES, 无阻断项; 其 N1-N3 报告措辞已在结案前清理)

## 1 交付内容

按 `docs/current/CONFLICTS.md` open 项与 `D-20261216-02` 批次 D 前置, 完成纯文档/注释漂移清理, 零行为变化:

- `README.md`: `npm test` 改为 `runall`; 删 `node --test test/` 推荐与 "八个分区" 固定数字; 远程管理员段改写为按 `server.js` `ADMIN_PERM_DEFAULTS` 的 19 项实际口径 (默认开 6 / 关 13; 逐项名列出; `sessionsView` 直接读全局的例外); 共享文件夹改为 "写入口 `/api/roots` POST 走 `roots`, 读 `/api/roots` GET 与 `/api/config?full=1` 只要求管理员"; 审计说明改为 "可查看下载, 删除需 `auditDel` 且清空留痕"; 开头与远程段用真正 Markdown 链接指向 `docs/current/ARCHITECTURE.md`.
- `docs/current/ARCHITECTURE.md`: 第 4 节新增 4.1 远程管理员权限单项表 (19 行: key / 默认 / 含义 / 服务端闸符号), 开头说明 `sessionsView` 不走 `admPerm` 的例外, 说明段给出前端权限清单位置 (`ADMIN_GROUPS` / `ADMIN_PRIV` / `ADMIN_ALL_ITEMS`) 与读类接口事实; 第 7 节新增 T-23 记录.
- `test/README.md`: 修正 `node --test` / `NODE_TEST_CONTEXT` SKIP 说明; 删固定历史数字 ("约 5 分钟 / 11 支套件 / 153.6s / 657 条 / 42 处 / 8 分钟"); 删除重复的 `trayhealthcheck` 行; 按 `test/statscheck.mjs` 重写乱码 `statscheck` 行; 重写隔离性一节 (按源码逐支列出读 `BASE` / `OPORT` `MPORT` `WPORT` / `SB_BASE` 六支 / `P1_BASE` / `sbprobe2` 的事实); 环境变量表删重复 `P1_BASE`/`P1_CDP` 行并新增 `SB_BASE`/`SB_PORT` 说明 (SB_PORT 是 Chrome 调试端口).
- `public/index.html`: 仅注释 2 处 - L31-32 主题注释改指 `test/themelint.mjs` 对拍; L445 "八个分区" 改 "九个设置分区". CRLF 21644 / 裸 LF 0 / 无 BOM / 21644 行; `analyze()` 661 函数 / 8 轮; 剥离注释 token 流 132742 对 132742.
- `server.js`: 仅注释 - 14 项权限旧注释改为 19 项 / 权限名口径 (`admPerm` 头, sessionsView / auditDel / audit / grantRole / look / search / roots / browse / log), role 分支 "isLocalRequest 已经把远程全挡" 旧注释改正, `writeFileAtomic(715)` 改符号引用, roots 注释更正为 "闸在字段规范化与写盘之前 (body 已由上一行 readJsonBody 读出)". `node --check` 0, 非字符串 token 77696 对 77696.
- `test/runall.mjs`: 仅注释 - 头部与 `GROUPS` 注释去掉固定耗时/套件数/断言数; `admsec` 注释更新为 "2026-12-10 曾 210/2, 后续整改后复测 212/0, 条目未标 groupOnly 属默认全量". `SUITES` 67 条 / `GROUPS` 8 键与快照零差异.
- `docs/current/CONFLICTS.md`: C-01..C-17 (C-13 为原已 verified) 全部标 fixed 并写验证命令与结果; C-18 标 proposed; 无 open 残留; C-05 措辞与读写闸事实一致.
- 回滚快照 `backup/rollback-T-20261216-23/` (7 快照 + MANIFEST, config 8 项).

## 2 独立验收结论 (verifier-30 两轮, [实测])

首轮 RETURN: 形态/哈希/快照/改动面/回归全部通过, 但文档有 5 处事实错误:
- F1 ARCH 4.1 误写前端标签在 `permList` 附近 (实际 `ADMIN_GROUPS` / `ADMIN_PRIV` / `ADMIN_ALL_ITEMS`).
- F2 ARCH 4.1 误称 19 项全经 `admPerm` (`sessionsView` 实为直接读全局 `remotePerms.sessionsView`, 不走 `admPerm`, 不读按账号 `userPerms`).
- F3 README / C-05 误称 "共享文件夹读写走 roots" (`/api/roots` GET 与 `/api/config?full=1` 只要求管理员, `roots` 闸只在 POST).
- F4 ARCH T-23 记录对 CONFLICTS 状态与 `setovroot` 读 `BASE` 的描述与磁盘不符.
- F5 README 两处 `[远程管理员权限]` 是伪链接.

处置: 逐项修正上述 5 处 (以及观察 O1/O2: `test/README.md` 重复 `P1_BASE` 行 / `SB_PORT` 实为 Chrome 调试端口 / `sbprobe2` 读 `BASE`; O4/O5: report 自报数字与 roots 注释措辞), 重新核对权限表 19 项与源码一致. 第二轮 verifier-30 复核结论 **PASS-WITH-NOTES**:

| 项 | 实测 | 判定 |
| --- | --- | --- |
| 哈希/字节 | README 25425 `27B35FF4...`; test/README 40331 `F6750443...`; server.js 748735 `AE80B6A6...`; ARCH 28152 `C423068B...`; CONFLICTS 25517 `D3372708...`; index 1311461 `A59D1C4A...`; runall 48167 `7C19665E...`; report 11488 -> 结案前清理措辞后 11579 `1C35683A...`; parts.json 18514 / sp-util.js 42455 未动 | 吻合 |
| F1-F5 | 全部消除, 逐处与源码一致 (ARCH 行号逐一命中; sessionsView 例外写明; roots 读写事实一致; CONFLICTS 状态一致; README 2 处真正 Markdown 链接) | 吻合 |
| 权限表 | `ADMIN_PERM_DEFAULTS` 19 键 (开 6 / 关 13), 4.1 表 19/19 命中, README 同集合 | 吻合 |
| 回归 | fwlint 零全角 (444 文件), doc 6/6, admsec 212/0, admcheck 66/0, sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, tierlint 108/0, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0; `node --check server.js` 与 `test/runall.mjs` 0 | 吻合 |
| 隔离 | HEAD `31a868ac` 无新 commit; 真实 admin-audit.log 18212 字节 SHA `C6E29767...AA41C`; config 8/8; PID 10724/16420 存活; test-manual 无 T-23 残留 | 吻合 |

## 3 非阻断观察与处置

- N1 report 第 26 行 "所有闸都经 admPerm" 与 sessionsView 例外不一致 -> 已改为 "除 sessionsView 外其余 18 项经 admPerm".
- N2 report 摘要 "补 SB_BASE / P1_BASE 两行" 与实际不符 -> 已改为 "新增 SB_BASE/SB_PORT 一行, 重复 P1_BASE/P1_CDP 行删到仅剩 1 行".
- N3 report fwlint 文件数旧记录 -> 已改为 "随 docs/work 文件增加, 验收后 444".
- N4 CONFLICTS C-09 验证列为概括语, 产品文档 test/README 已准确, 不改.

## 4 计划位置与后续

- `CONFLICTS.md` 21 条 (C-01..C-21): 20 fixed, 1 verified (C-13), 1 proposed (C-18 文档一致性 lint), 0 open.
- 批次 A 累计迁出 57 个顶层名字 (T-16/17/21/22); 5.2 五步完成 (T-14/12/15/18/19/20); 服务端模块边界 T-03/04/05/07/08/09 完成.
- 未做: 批次 D 剩余项 (旧 parts.json 生成口径 / 死代码 / 旧兼容行为), C-18 lint, C-09 代码层 env 变量统一, 默认全量整组复跑; 未执行 git commit/push; 未改真实 config/logs; 未动运行中服务.
- 下一轮建议: 批次 D 评估 - 盘点 `public/index.html` 与 `server.js` 中旧兼容注释与死代码 (如注释提到的旧路径 / 已删菜单 / 未用函数), 逐项列出可安全删除的候选与风险, 形成评估文档后再决定是否实施.
