# T-20261216-23 独立验收结论 (verifier-30)

任务编号: T-20261216-23

结论: **RETURN**

验收范围: 只读独立复核 `E:\LanShelf` 工作区当前磁盘内容, 实际运行结果与当前源码.旧报告与聊天摘要只作线索.验收者唯一写入的文件是这份 verdict.md.临时脚本全部在 `%TEMP%\v30\`.

判定依据: 形态, 哈希, 快照, 改面与回归全部通过, 文档残留数和权限事实主表也通过; 但落盘文档中有 5 处最终事实错误 (2 处新增 4.1 表内说明, 1 处 README 安全边界句, 1 处 ARCHITECTURE 第 7 节 T-23 记录与当前 CONFLICTS 台账状态不符, 1 处 test/README 隔离性名单错误), 另 1 处 README 引用链接写法不成立 (F5), 且 report.md 若干自报数字与当前磁盘不符.按任务要求, 最终事实错误必须列入, 故退回修正后复核.

---

## 1 形态与哈希 ([实测])

当前 7 个目标文件字节数与 SHA-256 与 lead 消息和 report.md 第 1 节逐字一致:

| 文件 | 字节 | SHA-256 |
| --- | --- | --- |
| `README.md` | 25057 | `D750ABBE504C87EA1CA866C6DD588298D12867373CFBEDCAC4212C76B27424BF` |
| `test/README.md` | 40103 | `0BF365F48D1D1AA55FC9AA03C433AE260FBC2AB35D48DAFD2930D1B596D2C786` |
| `public/index.html` | 1311461 | `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` |
| `server.js` | 748715 | `B84D9E0C742A29E83AE5EB3AC1B3B8E5ACC9868536AAD2FF0CD7C92315F5BA30` |
| `test/runall.mjs` | 48167 | `7C19665E195D0B2D3AF2593AF6B17BBE1A1B9F52AC5B839350D728305880AF93` |
| `docs/current/ARCHITECTURE.md` | 27480 | `D30FBCC333B35FAB2A8C32DC4192C52AF135C563923F3048E1516ED08F2E68F6` |
| `docs/current/CONFLICTS.md` | 25395 | `E70731BDDCBBC67F6FFE689D98F26FAFA453290C2D54AF24F70FBD0532EAC06D` |

受保护文件未动 ([实测]): `public/parts.json` 18514 `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4`; `public/sp-util.js` 42455 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59`.两者与 brief 基线一致.

`public/index.html` ([实测], 逐字节扫描): 首 3 字节 `3C 21 64` 无 BOM; CRLF 21644, 裸 LF 0; 末两字节 `0D 0A`; 共 21644 行.`tools/dev/parts.mjs` 的 `analyze()` 对当前文件现算: 顶层函数 661, 闭包 8 轮, 与快照一致.主脚本 (最后一个 `<script>` 块) `vm.Script` 编译通过.

语法 ([实测]): `node --check server.js` 退出 0; `node --check test/runall.mjs` 退出 0 (Node v26.15.0).

回滚快照与 MANIFEST ([实测]): `backup/rollback-T-20261216-23/` 7 个快照文件各自的字节数和 SHA-256 与 `MANIFEST.json` 第 5-48 行逐条一致, 也与改前基线一致 (含 `server.js` 749145 `5E904B9F...5037C`, `public/index.html` 1311435 `F677045C...0346`, `test/runall.mjs` 48894 `4CD9801E...B73E`, `ARCHITECTURE.md` 22964 `AA8FA00C...D277`, `CONFLICTS.md` 22342 `8FC7DC8F...3F9E`, `README.md` 23728 `CFA5F456...59E1`, `test/README.md` 39164 `31B96A91...3E28`).MANIFEST `files` 7 项, `config` 8 项.

config 8/8 ([实测]): `admin-secret.key` 64, `admin.json` 1236, `covers.json` 34, `folders.json` 229, `search.json` 152, `theme.json` 23, `thumbs.json` 721, `users.json` 1269; 8 个文件的字节数, SHA-256 与 mtime 全部与 MANIFEST 一致.

`test/runall.mjs` 静态结构 ([实测], 在 vm 中求值 `SUITES`/`GROUPS`): `SUITES` 67 条, id 唯一 67, file 唯一 67; `groupOnly` 12 条 (`trayhealthcheck, dpcheck, sethash, setwrite, p0fix, p0gate, p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle`).与回滚快照逐条比较 `{id, file, groupOnly, note}`: 差异 0 (`admsec` 条目 `{id:'admsec', file:'admsec.mjs', base:false, note:'远程管理员安全面 / CSRF / 枚举 / 限速'}`, 无 `groupOnly`).`GROUPS` 8 个键 `doc, ui, phone, folders, overlay, settings, sec, legacy` 及成员与快照完全一致.

## 2 改动面逐文件对照 ([实测], `git diff --no-index` 对快照)

`--numstat`: README 27+/16-, test/README 24+/22-, index.html 3+/3-, server.js 22+/25-, runall.mjs 16+/25-, ARCHITECTURE 29+/0-, CONFLICTS 18+/18-.

1. `public/index.html`: diff 仅 2 个 hunk.L31-32 主题注释两行 (旧: 对拍脚本已删除, 只能人工保证 -> 新: 由 `test/themelint.mjs` 对拍, 在 runall 的 doc 分组里运行, 改一边必须同步另一边); L445 注释内 `八个分区` -> `九个设置分区`.token 流 (注释剥离后) 当前与快照均为 132742 个, 序列逐项相等.改面符合.
2. `server.js`: diff 覆盖 15 处 hunk, 全部位于注释行内 (行首 `//`, `/*`, `*` 或注释尾续行): `ADMIN_PERM_DEFAULTS` 头注释, `admPerm` 头注释 2 行, `sessionsView`/`auditDel`/`audit` 注释, `writeFileAtomic` 符号引用, `grantRole` 分支 2 处, `look`/`search`/`roots` (4 行改 3 行)/`browse`/`log` 注释.剥离注释后 token 序列与快照逐项相等 (非字符串 token 77696 对 77696 完全一致), 全量 token 均 81353.有一处 `str` token 值不同是词法器把注释后的换行/缩进并入相邻字符串边界所致, 非代码变化; 改前改后均无代码 token 变化, 仅注释.改面符合.
3. `test/runall.mjs`: diff 仅顶部注释块, `GROUPS` 上方 ui/doc 组合注释, `SUITES` 内 admsec 上方 11 行注释 (改前) -> 3 行 (改后).`SUITES` 67 条 `{id,file,groupOnly,note}` 与快照零差异, `GROUPS` 完全相等.改面符合 (最终磁盘状态).报告第 59 行所述"中途误删 admsec 条目后恢复"只是过程自述, 最终磁盘已恢复, 不构成缺陷.
4. `README.md`: L19 `npm test` 改为 `runall` 并说明单跑 `selftest.js`; L25-26 开头段远程可改范围改为按 19 项逐项决定并链接 ARCHITECTURE 第 4 节; L75 删除 `node --test test/` 与 `八个分区渲染`, 改为 `npm test` (= `runall`) 与以清单为准; L258-279 远程管理员段重写为默认开 6 / 关 13 逐项列表 + 默认关闭时的限制; L294 审计说明改为可查看下载, 删除需 `auditDel` 且补留痕.整体与报告描述一致, 但见第 3 节事实错误 F3, F5.
5. `test/README.md`: L37-40 `node --test`/SKIP 说明; L48, L51 去固定数字并补全组名; L61-63 删除 "约 5 分钟 / 85 秒 / 92 秒" 改为随环境波动; L68, L78 耗时列去掉固定秒数; L81, L90 去掉 42 处 / 8 分钟; L133 `statscheck` 行由 59 个 ASCII `?` 乱码重写为可读中文; L135 保留一条 `trayhealthcheck` (与旧第一条逐字相同), 原 L137 重复行已删; L174-184 隔离性一节重写并改 `setcheck` 隔离示例; L233-234 环境变量表补 `SB_BASE`/`SB_PORT` 与 `P1_BASE`/`P1_CDP` 两行; L245-246 约定段改掉 `node --test` 承诺.整体与报告描述一致, 但见 F4, F5 与观察 O1, O2.
6. `docs/current/ARCHITECTURE.md`: 仅在 L64-90 插入 `### 4.1 远程管理员权限单项表` 19 行, L117 追加 T-23 记录 1 行, 无其它删除或改动 (29+/0-).行数 123 -> 152.但见 F1, F2, F4.
7. `docs/current/CONFLICTS.md`: `最后核对` 改 2026-12-16; C-01..C-08, C-10..C-12, C-14..C-17 共 16 项 `open` -> `fixed` 且下一步列写验证; C-09 `fixed` (文档口径, 代码层 env 未统一属另案); C-18 `proposed`; C-13, C-19 未改.`open` 单元 0 个.状态值与任务要求一致, 但同文件 C-07 的验证文字与 runall 注释自述的历史数字有漂移, 见 O4; ARCHITECTURE L117 对 C-10/C-16/C-18 的状态描述与该文件当前值不一致, 见 F4.

## 3 事实正确性

### 3.1 权限默认值源 ([实测])

用正则从当前 `server.js` 抽 `const ADMIN_PERM_DEFAULTS = {...}` 在 vm 求值: 19 键.默认 `true` 6 个: `log, audit, look, cache, search, play`; 默认 `false` 13 个: `logRaw, sessionsView, roots, browse, browseopts, grantRole, adminAcct, chanCtl, sessTtlCtl, auditDel, kickOthers, kickBatch, perms`.与 `normAdminPerms` 读码一致: 缺省取 `ADMIN_PERM_DEFAULTS[k]`, 严格新键按迁移/显式 true.

### 3.2 ARCHITECTURE 4.1 表对账 ([实测] + [读码])

表 19 行, 键集合与源码 19 键完全一致, 无缺漏无多余无重复; 默认态 19/19 与源码一致 (开 6 / 关 13; 顺序为 log, logRaw, audit, sessionsView, look, cache, search, play, roots, browse, browseopts, grantRole, adminAcct, chanCtl, sessTtlCtl, auditDel, kickOthers, kickBatch, perms, 与源码键序不同但内容无缺漏).逐项闸位置读码核对:

| key | 表内闸描述 | 当前 server.js 实际 | 判定 |
| --- | --- | --- | --- |
| `log` | `/api/log` -> `admPerm(req, 'log')` | L11812 `/api/log` 内 L11817 `!adm.viaLocal && !admPerm(req, 'log')` | 一致 |
| `logRaw` | `seeRaw = adm.viaLocal || admPerm(req, 'logRaw')` | L11818 同式 | 一致 |
| `audit` | `/api/admin/audit` GET -> `admPerm(req, 'audit')` | L2933, L2949, 仅 GET (DELETE 在 L2919 先被 method 分支截走) | 一致 |
| `sessionsView` | `/api/admin/sessions` -> `remotePerms.sessionsView` | L2838-2843, 实际读 `getAdminCfg().remotePerms.sessionsView` 而非 `admPerm`, 不读 `userPerms` | 表内描述一致 (另见观察 O3) |
| `look` | `/api/covers` POST -> `admPerm(req, 'look')` | L10491-10498, 在 `if (req.method !== 'POST')` 之后 | 一致 |
| `cache` | `/api/thumbcache` POST -> `admPerm(req, 'cache')` | L10515-10517 POST 闸; L11590 仅注释提 `admPerm(req,'cache')` | 一致 |
| `search` | `/api/searchcfg` POST -> `admPerm(req, 'search')` | L10944-10946 | 一致 |
| `play` | `/api/playcfg` POST -> `admPerm(req, 'play')` | L10872-10874 | 一致 |
| `roots` | `/api/roots` POST -> `admPerm(req, 'roots')` | L11021-11037 (在 readJsonBody 之后, 见观察 O5) | 一致 |
| `browse` | `/api/browse` -> `requireLocalPage(req) \|\| admPerm(req, 'browse')` | L11713-11717 同式 | 一致 |
| `browseopts` | `/api/browseopts` POST -> `admPerm(req, 'browseopts')` | L11003-11011, 仅在 POST 分支 | 一致 |
| `grantRole` | `/api/users` action=role -> `admPerm(req, 'grantRole')` | L10415-10418 | 一致 |
| `adminAcct` | `/api/users` 非 role 动作 -> `admPerm(req, 'adminAcct')` | L10406, 且仅目标为 admin 账号时拦 | 一致 (描述略粗但不算错) |
| `chanCtl` | `/api/admin/config` POST `remoteEnabled` -> `admPerm(req, 'chanCtl')` | L3038-3039 `hasRemote` | 一致 |
| `sessTtlCtl` | POST `sessTtl`/`idleMinutes`/`maxMinutes` -> `admPerm(req, 'sessTtlCtl')` | L3033 `hasTtl` (含三者) -> L3041 | 一致 |
| `auditDel` | `DELETE /api/admin/audit` -> `admPerm(req, 'auditDel')` | L2919-2929, 截断当前文件并写 `admin.audit.clear` 留痕 | 一致 |
| `kickOthers` | `DELETE /api/admin/session` -> `admPerm(req, 'kickOthers')` | L2867 (sid) 与 L2900 (user); L2884 走 `kickBatch` | 一致 |
| `kickBatch` | `DELETE /api/admin/session?others=1` -> `admPerm(req, 'kickBatch')` | L2856 `others`, L2884 `admPerm(req, 'kickBatch')` | 一致 |
| `perms` | `/api/admin/config` POST `perms` / `permReset` -> `admPerm(req, 'perms')` | L3031 `hasPerms`, L3035 | 一致 |

`admPerm` 调用点正则计数: `kickOthers` 2, `cache` 2 (其中 L11590 是注释), 其余 key 各 1; 18 个 key 走 `admPerm`, 唯独 `sessionsView` 读 `remotePerms` 直值, 与 4.1 表 L73 的写法一致.全部闸在 `viaLocal` 为真时由 `admPerm` 首行或分支前 `!who.viaLocal` 放行, 与 "本机永远放行" 相符.

### 3.3 README 远程段 ([实测] + [读码])

从 README L260-266 抽键: 默认开 6 个 (`log, audit, look, cache, search, play`) 与源码 true 集合完全相同; 默认关 13 个 (`logRaw, sessionsView, roots, browse, browseopts, grantRole, adminAcct, chanCtl, sessTtlCtl, auditDel, kickOthers, kickBatch, perms`) 与源码 false 集合完全相同.审计说明两句 (L279, L294) 均含 `auditDel` 与留痕 (L294 明写 "清空时补一条留痕").`auditDel` 删除确实写 `admin.audit.clear` 审计行 (server.js L2928), 与 "留痕" 相符.但 README L274 与 L25-26 分类错, 见 F3, F5.

### 3.4 index.html 分区数 ([实测])

`<section[^>]*sp-sec` 匹配 9 个: `spCue, spFolders, spUsers, spThumb, spCache, spPlay, spSearch, spLog, spAdmin`, 与注释 "九个设置分区" 一致.`test/themelint.mjs` 存在并被 `runall` doc 组包含, 注释指向正确.

### 3.5 test/README ([实测])

`trayhealthcheck.mjs` 表格行 1 条 (L135), 与旧第一条逐字相同.`statscheck` 行 1 条 (L133), 重写后与 `test/statscheck.mjs` 头部 7 条断言核对: 字段齐 (8 字段) / 无凭据或错令牌 401 admin-required / reqTotal 与 requestsPerMin 上涨且 `?sec=` 归并同一 key / 随机路径并进 `(其他)` 不外泄 key / listCache 与 staticCache 反映真实 Map.size / SSE 连接 1 断开 0 / POST 405 / 自起实例 + 临时目录: 全部与源码相符.全文 ASCII `?` 只剩 2 个: 一处是正则路径 `(?:...\/)*`, 一处是 `(?sec=` 这里的 query 写法 (不带问号就没法表示 query key), 均非乱码; 无 `?{3,}`.`test` 根 `.mjs` 105 个, 含 `NODE_TEST_CONTEXT` 的 90 个, 与 CONFLICTS C-11 自述一致.环境变量表有 `SB_BASE`/`SB_PORT` 行 (L233) 与 `P1_BASE`/`P1_CDP` 行 (L234), 但 `P1_BASE`/`P1_CDP` 与已有 L231 重复, 见观察 O1.

隔离性分类核对源码 ([实测] + [读码]): `SUITES` 中 `base: true` 15 个.读 `BASE`: `setcheck` (默认 8799), `dlgback` (默认 8799), `guardback` (默认 8799), `mobilecheck` (默认 8787), `sethash` (默认 8799), `sbprobe2` (base:false 却在跑时读 `process.env.BASE` 默认 8787).读 `SB_BASE` (默认 8787): `sbdeskfull, sbrepaint, cssvar, themedark, e2e, sbrealtime` 6 个.读 `P1_BASE` (默认 `http://192.168.0.150:8787/`): `p1check`, 且有 `LOG = 'E:/LanShelf/logs/server.out.log'` 与 `DIAG = 'E:/LanShelf/logs/server.diag.log'` 硬编码.自起实例不读 `BASE`/`SB_BASE`/`P1_BASE`: `setovroot` (OPORT 8893), `mobmenu` (MPORT 8908), `widecheck` (WPORT 8897).`runall.mjs` L467-468 只对 `s.base` 为真的套件设 `env.BASE = BASE`, 不设 `SB_BASE`/`P1_BASE`.对照 test/README L176-178: 自起实例一条 "大多数 base:false 不碰 8787 也不写真实 logs/LOCALAPPDATA" 大体成立; 但 L177 把 `setovroot` 与 `sethash` 列为默认读 `BASE` 的 `base: true` 套件, `setovroot` 代码根本不读 `BASE`, 属于事实错误 F4; 同时 L177 没有点明 6 个读 `SB_BASE` 的套件默认打真实 8787 (只写 "另有一批套件读 SB_BASE 或自起实例"), 与 C-09 的 "不再声称只有 mobilecheck 需要现成服务" 相比表述缩水, 见非阻断观察 O2.

## 4 测试复跑 ([实测], 工作目录 E:\LanShelf, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/fwlint.mjs` | 0 | 442 文件, 零全角 (含改后产物与既有未提交改动) |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 (commentlint/fwlint/versionlint/themelint/partlint/changeloglint), 4.1s |
| `node test/commentlint.mjs` | 1 | 116 文件, 违规 5 处 (既有: index.html:11946 3 处, index.html:12422 4 处, measure-q1.mjs:1 两处, setcheck.mjs:4361 1 处), 基线 32 |
| `node test/sputilcheck.mjs` | 0 | 292 通过 / 0 失败 (parts.json counts 73/327/261, 主脚本 vm.Script 编译通过) |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规 (661 函数, 顶层 let 122 只报告) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 缩略图版式自检 284 PASS / 0 FAIL |
| `node test/admcheck.mjs` | 0 | 66/0 |
| `node test/admsec.mjs` | 0 | 212/0 |
| `node test/runall.mjs --only=admsec` | 0 | SUMMARY 1/1 通过 (212/0), 8.5s |
| `node --check server.js` | 0 | 语法通过 |
| `node --check test/runall.mjs` | 0 | 语法通过 |

全部与报告第 3 节的自报结果一致.注: 验收者执行 `node test/selftest.mjs` 时退出 1 (MODULE_NOT_FOUND), 原因是该套件文件名为 `selftest.js` 不是 `.mjs`, 与任务自报的 `node test/selftest.js` 相同, 非文档或代码缺陷, 只是验收过程中的一次误敲.

## 5 隔离核对 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` (最后提交 2026-12-15 10:05 +0800), 无新 commit; 验收者未执行 git add/commit/push.
- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, mtime 2026-12-16 02:06:59; 测试全部跑完后复核值不变.
- config 8 文件哈希/mtime 与 MANIFEST 一致 (8/8), 未被测试改写.
- PID 10724 (`"C:\Program Files\nodejs\node.exe" "E:\LanShelf\server.js"`, 监听 0.0.0.0:8787) 与 16420 (`service-host.mjs ... our-free-model`) 存活; 测试后复查没有额外 node 残留 (验收者未起过独立长期服务).
- `test-manual/`: 递归查找 2026-12-16 当天修改或名字含 T-23/t23 的文件为 0 条, 无 T-23 残留.
- 日志目录其它文件: `server.diag.log` 175266 (mtime 2026-12-15 10:11:02), `server.err.log` 0, `tray.log` 131897, `server.out.log` 172628 (mtime 2026-12-16 16:28:54, 由既有 PID 16420 轮询增长, 验收前后未变); 这些与报告第 4 节描述相符.验收者运行测试期间没有向真实 logs/ 写入.

## 6 阻断项 (必须修正后再验收)

F1 [读码] `docs/current/ARCHITECTURE.md:90` 说 "前端标签在 `public/index.html` 的 `permList` 附近".当前 `public/index.html` 全文无 `permList` 标识符 (grep 0 匹配; 只有 `spPerm`/`spPermsOf`/`spPermLock`/`spPermRowsHtml` 等); `permList` 只存在于 `server.js` (函数 `permListDelta`, 5 处) 与生成索引 `PROJECT-MAP.md`.前端权限项标签的实位是 `ADMIN_GROUPS` (L17052),`ADMIN_PRIV` (L17137),`ADMIN_ALL_ITEMS` (L17194).这是本轮新增的错误符号引用, 与同一文件自己 "长期引用优先用符号名" 的约定不符; 请改为真实标识符 (如 `ADMIN_GROUPS` / `ADMIN_PRIV`) 或改指 "管理员权限项定义处".

F2 [读码] `docs/current/ARCHITECTURE.md:66` 说 "本机请求 (viaLocal: 同源页面 / 托盘令牌) 永远放行".4.1 表内 L73 自己写 `sessionsView` 实际读 `getAdminCfg().remotePerms.sessionsView` (server.js L2841: `const seeAll = who.viaLocal || getAdminCfg().remotePerms.sessionsView === true;`), 不走 `admPerm`, 也不读按账号的 `userPerms[sessionsView]`.因此: (a) 本机确实永远放行; (b) 但"按 `admin.json` 的 `remotePerms[key]` 或按账号的 `userPerms[账号][key]` 决定"对 `sessionsView` 不成立 (按账号单独开/关该项被忽略), 这是当前代码行为, 不是本轮造成的, 但本轮新增的权限表说明把它写成了 "全部 19 项都走 admPerm" 的统一口径, 与表内 L73 自相矛盾; 另外 README L278 说 "看全部走 `sessionsView`" 的开启方式在按账号场景不生效.请将 4.1 说明改成准确表述 (至少注明 `sessionsView` 直接读全局 `remotePerms`, 不经 `admPerm` 与 `userPerms`), 或按无行为变更前提只修文档说明.这属于本轮新增文档的最终事实错误.

F3 [读码] `README.md:274` 写 "列目录走 `browse`, 共享文件夹读写走 `roots`, 均默认关闭".当前 `server.js`: `/api/roots` GET 分支在 L11024-11026, 只有 `requireAdmin(req)` 没有 `admPerm`, 不查 `roots`; `roots` 闸只在 POST 写入口 L11037.`/api/config?full=1` (L11332-11336) 也向已登录远程管理员返回完整 `folders` (name/path/hidden/users) 与 `overrides`, 不查 `roots` 或 `browse`.`/api/searchcfg` GET 的 `status.rootNames` (L11675) 也暴露根名.所以 "读写走 roots" 与 "看不到/不能改共享文件夹" 不准确: 应改为 "写 (新增/修改/删除) 走 `roots` 默认关闭; 读列表走 `/api/roots` GET 只要求管理员, 不受 `roots` 与 `browse` 闸约束".同文件 L25-26 与 `CONFLICTS.md` C-05 的 "列表走 browse 默认关闭" 也基于错误理解, 一并修正.

F4 [读码] `docs/current/ARCHITECTURE.md:117` 的 T-23 记录写 "`CONFLICTS.md` C-01..C-08, C-11, C-12, C-14, C-15, C-17 标 fixed (保留证据位置与验证命令), C-09 / C-10 / C-16 / C-18 标 proposed 或 open 并写明剩余项".当前 `docs/current/CONFLICTS.md` 的真实状态是: C-01..C-08, C-09, C-10, C-11, C-12, C-14, C-15, C-16, C-17 全部 `fixed` (C-09 注明文档口径), 唯 C-18 `proposed`, 无 `open`.该句漏列 C-09/C-10/C-16 已 fixed 且把 fixed 说成 proposed/open, 与同批落盘的台账直接矛盾.`report.md` 第 16 行说本节是 "T-23 记录 1 行" 也应一并核对.此外 `test/README.md:177` 把 `setovroot` 列入 "默认读 `BASE`" 的 `base: true` 套件: 读 `test/setovroot.mjs` L43-45 与 L85, 它只读 `OPORT` (默认 8893) 并 `spawn` 自起 `server.js`, 全程不读 `process.env.BASE`; `sethash` 确实读 `BASE` (默认 8799).`test/README.md` L177 的名单应删 `setovroot` (它属于自起实例), 且 `SB_BASE` 套件默认打 8787 应明确列出以免读者误以为只有 `BASE` 组会碰真实服务.

F5 [读码] `README.md:258` 写 "默认权限 (全部由 [远程管理员权限] 逐项决定, 本机永远放行; 逐项表见 `docs/current/ARCHITECTURE.md` 第 4 节)".链接文字 `[远程管理员权限]` 在 README 中没有任何链接定义 (全文无 `[远程管理员权限]: ` 引用), 渲染为普通方括号文本, 并非可点的链接; 同时该段把 "默认权限" 分成 "默认开启 6 项" 与 "默认关闭 13 项" 两类, 其中 "默认关闭" 一类的 13 项是按 `ADMIN_PERM_DEFAULTS` 的 false 值, 但 README L270-278 的 "默认关闭时的限制" 小节又把 `grantRole`/`adminAcct`/`browse`/`roots`/`chanCtl`/`sessTtlCtl`/`perms`/`logRaw`/`sessionsView`/`kickOthers`/`kickBatch`/`auditDel` 的限制叙述为 "未开某项时", 与真正默认关闭的项基本吻合; 但 L25-26 开头段 "可改的范围由 [远程管理员权限] 逐项决定 (默认开启 6 项, 默认关闭 13 项); 逐项权限表见 `docs/current/ARCHITECTURE.md` 第 4 节" 与 L258 都说链接到 "第 4 节", 实际 4.1 在 `### 4.1` (仍在第 4 节内, 字号级路径 `第 4 节` 可接受, 不算错); 真正的问题是 `[远程管理员权限]` 是伪链接 (Markdown 引用式链接缺少定义), 如果报告第 1 节声称 "链接该表" 则名不副实.请改为可用链接 `docs/current/ARCHITECTURE.md#41-远程管理员权限单项表-t-20261216-23-核对-以-serverjs-的-admin_perm_defaults-为准` 或去掉方括号改为正文 "见 `docs/current/ARCHITECTURE.md` 第 4.1 节".此条与 F3 同属 README 远程段, 可一并修.

## 7 非阻断观察 (不单独阻断, 建议随修)

O1 [实测] `test/README.md` 环境变量表: `P1_BASE` / `P1_CDP` 行出现两次 (原有 L231 与新增 L234), 内容不一致 (L231 只说默认值 9223 与 `adb forward` 用法, L234 补全默认地址 `http://192.168.0.150:8787/` 与硬编码日志说明); `SB_BASE` / `SB_PORT` 行 (L233) 写 "用在 `e2e.mjs` / `cssvar.mjs` / `themedark.mjs` / `sbrealtime.mjs` / `sbrealtime` 等", 同一脚本名 `sbrealtime` 重复且不完整 (漏了 `sbdeskfull` / `sbrepaint` 也读 `SB_BASE`, 以及 `SB_PORT` 只被这 6 个用来设 Chrome 调试端口, 不是服务端口, 这句 "现成服务地址与自起实例端口" 把 Chrome CDP 端口当成实例端口, 属次要描述不准确); "默认 `SB_BASE` 指向 8787" 成立.建议合并重复的 P1 行并把 SB 行写准 (读 SB_BASE 打 8787 的 6 个套件 + SB_PORT 是各套件 Chrome 调试端口).

O2 [实测] `test/README.md:177` 对 `SB_BASE` 组的描述只说 "另有一批套件读 `SB_BASE` 或自起实例", 未点出 `sbdeskfull, sbrepaint, cssvar, themedark, e2e, sbrealtime` 默认直连 `127.0.0.1:8787`; 而 `sbprobe2` 在 `SUITES` 中为 `base: false` 却运行期读 `BASE` 默认 8787 (测试/README 分类按 `base` 属性分, 未提这一支), `p1check` 的 `LOG`/`DIAG` 常量硬编码 `E:/LanShelf/logs/server.out.log` 与 `server.diag.log`, 只要运行就会被读, 与 "需显式传隔离实例地址" 的提醒相比缺少环境变量名 (`BASE`/`SB_BASE`/`P1_BASE`) 之外的具体套件清单.属 C-09 "代码层 env 未统一属另案" 范围内, 不阻断.

O3 [读码] `sessionsView` 不经 `admPerm` 也不读 `userPerms` 是既有代码行为 (与 T-23 之前一致), 但 `public/index.html` L17070 权限面板把它当普通按账号项呈现; T-23 只改注释与文档, 未改行为符合任务范围, 但 F2 说明本轮把它写错为统一口径.若后续要修代码应另立任务并在 CONFLICTS 登记.

O4 [实测] `docs/current/CONFLICTS.md` C-07 的验证文字说 "实测当前 `SUITES` 67 项 (其中 12 项 `groupOnly`)" 这数字与当前磁盘一致; 但同表 C-11 的原始冲突陈述里 "93 个 `.mjs` 中有 78 个" 是旧数字, 冲突陈述列保留原文是台账惯例 (陈述描述问题发生时的观测), 验证列已用当前数字 105/90, 可接受; C-14/C-15 的原始证据行号 `public/index.html:30-32`, `445` 与当前注释所在行 31-32, 445 仍对得上; C-01 的 `package.json:13` 仍是 test 脚本行, 无漂移.`report.md` 第 16 行说 ARCHITECTURE "行数 121 -> 152" 与快照实测 123 -> 152 不符 (差 2); 第 30 行说 token 流对比 `public/index.html` "148929 -> 148935" 与本次用同一 `tools/dev/parts.mjs` 的 `tokenize` 实测 (当前与快照各 132742, 相等) 不符, 因为报告口径可能含注释前 token 或不同切片, 但报告内自述的 6 个新增 token 位于新注释文本, 而 `tokenize` 会剥注释, 前后矛盾; `server.js` 报告说 "21 行减 / 18 行加" 与 `git diff --no-index` numstat 22+/25- 不符; `report.md` 第 13 行说 index.html "净增 26 字节", 实测 1311461-1311435=26 正确; 第 12 行 test/README "删第一条 trayhealthcheck 行" 与快照两条逐字相同, 保留第一条删第二条的描述正确.这些是报告本身的数字/表述不严谨, 任务包要求报告给出准确实测数字, 建议一并更正报告 (更改 report.md 属于 T-23 允许范围).C-10 的验证文字说 "本轮执行 `node test/admsec.mjs` 实测 212/0", 验收者复跑一致, 可接受; C-12 验证命令写 `node --check server.js` 退出 0 一致.

O5 [读码] `server.js:11034` 新注释 "闸在所有解析之前: 无权限时远程连读 body 的必要都没有" 位于 `let body; try { body = await readJsonBody(req); }` (L11032-11033) 之后, 正文顺序是先读 body 再 `admPerm(req, 'roots')` (L11037); 注释 "闸在所有解析之前" 与代码位置不符 (这是旧注释 "一刀在所有解析之前" 的改写, 旧文同样不准确).本轮允许改注释, 建议把这句改为 "写闸在归属校验与写盘之前" 或把闸提前到读 body 之前 (后者是行为变化, 应另案).这属低风险注释不准确, 可随 F1-F5 一并修.

O6 [实测] `report.md` 第 37 行说 fwlint "439 文件零全角 (验收写入 verdict 后 440)"; 验收者写入 verdict.md 前实测 442 文件, 是因工作区同期还有其它未提交变化, 文件数随落盘递增, 报告已用括注说明, 不阻断.

## 8 结论与放行条件

最终判定: **RETURN**.阻断项为 F1-F5 五处文档事实/引用错误 (新增 ARCHITECTURE 4.1 说明两处, README 远程段两处, ARCHITECTURE T-23 记录一处, 另 test/README 一处名单错误并入 F4).已通过并无需重做的部分: 7 个文件字节数/SHA-256, index.html 行尾/BOM/函数/编译, 两个 `node --check`, 回滚快照 7/7 与 MANIFEST, config 8/8, 改动面逐文件 diff (index 仅注释 2 处, server/runall 仅注释且 token 流无非注释变化, runall `SUITES` 67 与 `GROUPS` 与快照零差异), 权限源表 19 键/6 开/13 关与 4.1 表 19 行逐项默认态,闸位置 (除说明句 F2), README 19 键默认态, 九分区实测, trayhealthcheck 1 行与 statscheck 重写, 全部 19 组回归命令, 隔离核对 (HEAD, audit 日志 SHA, config, PID, test-manual).

复核要求: 只改 F1-F5 与 O1-O5 涉及的文字 (仍在允许修改的 7 文件内), 并同步更新 report.md 的数字 (ARCHITECTURE 行数, server/index token 流, server diff 行数), 不改任何代码/测试断言/行为.修正后请重新跑 `node test/fwlint.mjs`, `node test/runall.mjs --only=doc`, `node --check server.js`, `node --check test/runall.mjs`, `node test/suites` 相关结构核对与 `node test/admsec.mjs`, 并由 lead 重建/更新回滚快照 (快照以改前为基线不应被覆盖, 若快照记录的是 T-23 开始前状态则保持不动), 交 verifier-30 写 verdict-r2.隔离结论: 验收期间无新 commit, 真实 audit 日志与 config 未变, PID 10724/16420 存活, test-manual 无 T-23 残留, 无需 STOP.

---

备注 (证据强度): 文中 [实测] 均来自本轮在 E:\LanShelf 实际运行的命令与输出; [读码] 来自对当前磁盘 `server.js`, `public/index.html`, `test/*.mjs`, `docs/current/*.md` 的直接阅读; [推断] 未单独使用; 旧报告转述均标 [文档] 或已用当前磁盘复核.验收者没有启动任何临时服务, 没有修改除本文件外的任何文件, 没有执行 git add/commit/push.
