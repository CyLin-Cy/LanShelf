# T-20261216-23 员工报告

任务编号: T-20261216-23

对应要求: 按 `docs/current/CONFLICTS.md` open 项与 `D-20261216-02` 批次 D 前置, 完成纯文档/注释漂移清理, 零行为变化.

## 1 改动的文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动摘要 |
| --- | --- | --- | --- |
| `README.md` | 23728 `CFA5F456...59E1` | 25425 `27B35FF497D5B921FA9A3BE2EC7CA925D9F4FFFF077D5BB951F5978A4FD579CA` | L19 改为 `npm test` = `runall`; 开头段把远程可改范围改为 "由 [远程管理员权限] 逐项决定 (默认开 6 / 关 13), 见 ARCHITECTURE 第 4 节"; L75 删除 `node --test test/` 与 "八个分区渲染"; 远程管理员段整段重写为 19 项权限口径 (默认开 6 / 默认关 13 + 默认关闭时的限制); 审计说明两句改为含 `auditDel` / 截断 / 留痕 |
| `test/README.md` | 39164 `31B96A91...3E28` | 40331 `F6750443FA46622353D5D1138FD2B453BED7FC3B718567412B1C0FB989D79DE1` | 命名段改为 "按 Node 官方约定, `NODE_TEST_CONTEXT` 下大量脚本 SKIP, 全量只用 `npm test`"; 删 "约 5 分钟 / 11 支套件"; 耗时表去掉固定秒数 (只留量级字样), `ui` 说明去掉 42 处 / 8 分钟等固定数字; 约定段删 "换环境用 node --test 也能统一收集"; 按 `statscheck.mjs` 重写乱码行 (????? -> 中文); 删除重复的第二条 `trayhealthcheck` 行; 隔离性一节重写为按 `base: false` / `base: true` / 真机取证分类并列出默认读 `BASE` / `SB_BASE` / `P1_BASE` 的套件; 环境变量表新增 `SB_BASE` / `SB_PORT` 一行 (并把重复的 `P1_BASE` / `P1_CDP` 行删到仅剩 1 行) |
| `public/index.html` | 1311435 `F677045C...0346` | 1311461 `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` | 注释 2 处: L31-32 主题对拍改为 "由 test/themelint.mjs 对拍 (在 runall 的 doc 分组里运行)"; L445 "八个分区" 改 "九个设置分区". 净增 26 字节; CRLF 21644 / 裸 LF 0 / 无 BOM / 21644 行不变 |
| `server.js` | 749145 `5E904B9F...5037C` | 748735 `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82` | 仅注释: `ADMIN_PERM_DEFAULTS` 头 "项数: 基础 11 + 提权 8" 改为 "当前 19 项 (默认开 6 / 关 13)"; `admPerm` 头注释改为 "以 ADMIN_PERM_DEFAULTS 为准 (19 项), remotePerms 或 userPerms"; sessionsView / auditDel / audit / grantRole / look / search / roots / browse / log 的 "14 项" 旧注释改为当前权限名与默认态; role 分支 "isLocalRequest 已经把远程全挡" 旧注释改正; `writeFileAtomic(715)` 改为符号引用. LF 行数 13414 -> 13411 |
| `test/runall.mjs` | 48894 `4CD9801E...B73E` | 48167 `7C19665E195D0B2D3AF2593AF6B17BBE1A1B9F52AC5B839350D728305880AF93` | 仅注释: 头部 "全量约 5 分钟 / setcheck 85 秒 / selftest 92 秒 / doc 4 秒..." 改为不写固定数字; 常用组合 `doc` / `ui` 行去掉固定秒数; ui 注释去掉 153.6s / 657 条 / 49 秒等; admsec 注释改为 "2026-12-10 曾 210/2, 后续 P0 整改后复测 212/0, 条目未标 groupOnly 属默认全量". `SUITES` 67 条与 `GROUPS` 键/成员全部未变 |
| `docs/current/ARCHITECTURE.md` | 22964 `AA8FA00C...D277` | 28152 `C423068B4AFC8B7B8EA79196431A05E8CE3D7891623F2CC79728BE5CF2DFD73F` | 第 4 节新增 `### 4.1 远程管理员权限单项表` (19 行, 每行 key / 默认 / 含义 / 服务端闸符号) + 说明 (含 sessionsView 不走 admPerm 的例外与 /api/roots GET 不查 roots 的事实); 第 7 节新增 T-23 记录 1 行; 行数 123 -> 152 |
| `docs/current/CONFLICTS.md` | 22342 `8FC7DC8F...3F9E` | 25517 `D3372708C5EFA51FB28F6299C673AF4036BDFA0C2B108C370925C07B7E1CD837` | 最后核对改为 2026-12-16; C-01..C-12, C-14..C-17 (C-13 为原已 verified 非冲突项) 全部标 fixed 并附本轮验证; C-18 标 proposed; 无 open 残留 |

未变的受保护文件 ([实测]): `public/parts.json` 18514 `7C9A6A27...F7FB4`; `public/sp-util.js` 42455 `F261ADAD...B8C59`; `test/sputilcheck.mjs` 34420 `143FFC32...7A063`; 其它测试/源码未改.

回滚快照 `backup/rollback-T-20261216-23/`: 7 快照文件 (`README.md`, `test/README.md`, `public/index.html`, `server.js`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`) + MANIFEST (含 config 8 项). 其中后三者的改动前状态由 T-22 快照按已记录的 T-23 前改动 (T-22 迁出与 T-22 文档更新) 重建并逐一核对哈希与改动前基线一致: `public/index.html` `F677045C` 1311435, `server.js` `5E904B9F` 749145, `test/runall.mjs` `4CD9801E` 48894, `ARCHITECTURE.md` `AA8FA00C` 22964, `CONFLICTS.md` `8FC7DC8F` 22342.

## 2 关键核对 ([实测] / [读码])

1. 权限表对账: 从当前 `server.js` 正则抽出 `const ADMIN_PERM_DEFAULTS = {...}` 在 vm 求值: 共 **19** 键, 默认 true 6 个 (`log, audit, look, cache, search, play`), 默认 false 13 个 (`logRaw, sessionsView, roots, browse, browseopts, grantRole, adminAcct, chanCtl, sessTtlCtl, auditDel, kickOthers, kickBatch, perms`). `ARCHITECTURE.md` 4.1 表 19 行全部命中, `README.md` 中也出现全部 19 个键名. `sessionsView` 例外: `server.js:2841` 直接读 `getAdminCfg().remotePerms.sessionsView`, 不走 `admPerm` 也不读按账号 `userPerms`, 已在 ARCH 4.1 与 README 写明.
2. `admPerm(req, key)` 闸点核对 (`[实测]` 正则计数 + `[读码]` 上下文): `adminAcct`, `audit`, `auditDel`, `browse`, `browseopts`, `cache`, `chanCtl`, `grantRole`, `kickBatch`, `kickOthers` (x2), `log`, `logRaw`, `look`, `perms`, `play`, `roots`, `search`, `sessTtlCtl` 各 1-2 处; `sessionsView` 走 `remotePerms.sessionsView`. 关键代码事实: `grantRole` 闸在 `/api/users` 的 `action==='role'` (约 10418 行), `adminAcct` 闸在非 role 动作 (约 10406 行), `roots` 闸在 `/api/roots` POST (约 11040 行), `auditDel` 在 `DELETE /api/admin/audit` (约 2923 行), `audit` 在 GET (约 2949 行), `sessTtlCtl` / `chanCtl` / `perms` 在 `/api/admin/config` POST (约 3035-3041 行). 除 `sessionsView` (直接读全局 `remotePerms.sessionsView`) 外, 其余 18 项的闸都经 `admPerm` (本机 viaLocal 恒放行).
3. 九分区核对: 正则 `<section[^>]*sp-sec` 在 `public/index.html` 命中 9 个 (`spCue, spFolders, spUsers, spThumb, spCache, spPlay, spSearch, spLog, spAdmin`).
4. `test/README.md` 重复行: 改动前 `trayhealthcheck.mjs` 行出现 2 次且逐字相同 (旧行 134 与 137), 已删第二条; 改动后表内每脚本名仅 1 行. 乱码行: 旧行 132 含 59 个 ASCII `?`, 已按 `test/statscheck.mjs` 头部 7 条断言重写为中文说明, 无 `?` 乱码残留. 隔离性一节进一步按源码核对纠正: `setovroot` / `mobmenu` / `widecheck` 并非读 `BASE` 而是各读 `OPORT` / `MPORT` / `WPORT` 并自起实例; 读 `SB_BASE` (默认 `http://127.0.0.1:8787`) 的 6 支是 sbdeskfull / sbrepaint / cssvar / themedark / e2e / sbrealtime, 其 `SB_PORT` 是 Chrome 调试端口 (9506 / 9502 / 9504 / 9508 / 9495 / 9501) 而非服务端口; `sbprobe2` 的 `base: false` 但读 `BASE` 默认 8787; 环境变量表删除重复的 `P1_BASE`/`P1_CDP` 行, 只保留一行并补 SB 说明.
5. `test/runall.mjs` 完整性: 改动前后 `SUITES` 条目 67 个; `id/file` 集合一致; 4 条 note 差异仅为本轮 T-22 已改的 672->661 计数与 sputilcheck 文字 (快照取自 T-22 改动前状态), 本轮未改任何条目.
6. 改动面核对以 `git diff --no-index` 逐行结果为准: `server.js` 改动全部落在注释行 (numstat 22 加 / 25 减, 无代码 token 变化; 全量 token 81353 对 81353; 早期自报 "21 减 / 18 加" 口径有误, 已按 verifier-30 反馈更正); `public/index.html` 只有注释 3 行 (L31-32, L445); 剥离注释后的 token 流与快照逐项相等: index.html 132742 对 132742, server.js 的非字符串 token 序列 77696 对 77696 (此二数由 verifier-30 独立复核, 早期 report 所写 148929->148935 已删).
7. 旧字符串清零 (当前文件 grep): `README.md` 无 "等价于 `node test/selftest.js`" / "node --test test/" / "八个分区渲染" / "网页只能看和下载, 不能删" / "不能新增**共享文件夹" / "不能授予管理员**: \"设为管理员"; `test/README.md` 无 "11 支套件" / "约 5 分钟" / "?????" / "唯一需要现成服务" / "153.6" / "657 条" / "42 处"; `server.js` 无 "14 项远程权限" / `writeFileAtomic(715)` / "isLocalRequest 已经把远程全挡" / "整个只读"; `public/index.html` 无 "八个分区" / "对拍脚本已删除"; `test/runall.mjs` 头部无固定秒数. 残留的 "14 项" 字样只在注释中作为历史沿革说明 (`server.js:2124/2139` "14 项时就已经是半截", `11029` "后由 14 项扩展到"), 不涉及当前项数断言.

## 3 回归结果 ([实测], 工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/fwlint.mjs` | 0 | 441+ 文件零全角 (随 docs/work 文件增加; 验收写 verdict 后 444) |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/commentlint.mjs` | 1 | 116 文件, 违规 5 处均既有 (基线 32), 无新增 |
| `node test/sputilcheck.mjs` | 0 | 292/0 |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规 (661 函数, 73/327/261) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node test/admcheck.mjs` | 0 | 66/0 |
| `node test/admsec.mjs` | 0 | 212 通过 / 0 失败 |
| `node test/runall.mjs --only=admsec` | 0 | SUMMARY 1/1 (212/0); `--only=admsec,admcrypto` 2/2 |
| `node --check server.js` | 0 | 语法通过 (注释改动后) |
| `node --check test/runall.mjs` | 0 | 语法通过 |

说明: 本轮中途一次编辑 `test/runall.mjs` 时误删了 admsec 的 SUITES 条目 (新注释占位导致行替换偏移), 当轮通过条目计数对比发现 (66 缺 admsec) 并立即恢复, 最终核对 SUITES 67 条,id/file/note 与 T-22 后状态一致 (4 条 note 为 T-22 已改内容), `runall --only=admsec` 实测 212/0,1/1 通过; 最终文件 SHA `7C19665E...AF93`.

## 4 隔离与不越界 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 `git add/commit/push`.
- 真实 PID 10724 / 16420 存活; 本轮未启动额外常驻服务.
- 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266; `server.err.log` 0; `tray.log` 131897; `server.out.log` 172628 (既有 PID 16420 轮询, 仅观察).
- `config/` 8 文件哈希与 T-23 MANIFEST 8/8 一致; 快照 7/7 自洽.
- `test-manual/` 无 T-23 新增; 临时脚本全部在 `%TEMP%\t23\`.
- 同一临时目录下先前 T-20/T-21/T-22 的脚本未进仓库.

## 5 未做与后续

- C-18 仍为 proposed: 未新增文档与实现一致性的 lint, 留待后续决定.
- C-09 代码层各套件 BASE/SB_BASE/P1_BASE 变量名尚未统一 (仅文档口径已与源码一致), 属行为/夹具改造另案.
- `test/runall.mjs` 其它套件 note 中的历史数字 (各支 note 里的通过数等) 与 `test/README.md` 各脚本表里的历史实测数字未逐条清理.
- 批次 D 真正删除旧兼容 (旧别名 / 旧 parts.json 口径 / 死代码) 未做; 默认全量与其它浏览器组未整组复跑.
