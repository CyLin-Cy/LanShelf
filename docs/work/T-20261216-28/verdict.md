# T-20261216-28 独立验收结论

任务编号: T-20261216-28

验收者: verifier-35 (只读独立验收)

验收时间: 2026-12-16 18:26 至 18:42 +08:00

结论: **RETURN**

说明: 4 份文档的字节数/SHA-256, 改动面, 产品与测试零改动, 9 项复跑, 隔离大面均与报告一致; 但收口文档 D-20261216-05 的任务映射漏 2 个任务目录, 任务数与回滚目录数与磁盘不符, 且报告对隔离探测和真实日志增长的归因与磁盘证据矛盾. 以上均为文档交付物事实错误, 需修订后复核.

## 1 形态与哈希 [实测]

方法: 只读计算字节数与 SHA-256, 对照报告和 `backup/rollback-T-20261216-28/MANIFEST.json`.

| 文件 | 当前字节 | 当前 SHA-256 | 对照报告 | 结果 |
| --- | --- | --- | --- | --- |
| `docs/decisions/D-20261216-05-plan-closure.md` | 9466 | `945BA557C67325302EBA845C7284EE731C6482D064CAFA267BD4BA37AF3F70C5` | 一致 | 吻合 |
| `docs/decisions/README.md` | 1230 | `38703780CD66657819253C1802C073485E2507042E29C49FDF7C59E887515B5C` | 一致 | 吻合 |
| `docs/current/CONFLICTS.md` | 26742 | `726B7432AEB876F0F0D605F9B15ACE26F78B931B52A1972D1A3587A642B8B403` | 一致 | 吻合 |
| `docs/current/ARCHITECTURE.md` | 31272 | `3645D4BA8AAC830DBD42D468CCDCA602F12D552FFC6BB8459E5910E5AA83B5A5` | 一致 | 吻合 |

- MANIFEST 自洽 [实测]: `task=T-20261216-28`, `head=31a868ac8de8fe072814944dac3ad7edd1f47d76`; `files` 2 项, 2/2 的字节数与 SHA-256 均与快照文件一致: `docs__decisions__README.md` 1071 `FC0B3F8892F2536B3933C1EA79D79FD03414EA54A33BF47CF4F30889A99BAE24`; `docs__current__ARCHITECTURE.md` 31136 `FEBE10B6E7121738BC093E30A162C7571FB22C2A245214C534D0FF250746DE06`.
- config [实测]: 目录 8 个文件, 8/8 的字节数, SHA-256 与 mtime (ISO 毫秒) 均与 MANIFEST `config` 段一致.
- git [实测]: `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 0 行; `git status --porcelain=v1` 148 项, 加 `-uall` 为 320 项 (含既有未跟踪文件). 未见 T-28 新增 commit.

## 2 改动面 [实测]

- `docs/decisions/README.md`: 与 T-28 快照 diff 仅第 25 行新增 1 行 D-05 索引; 其余字节相同.
- `docs/current/ARCHITECTURE.md`: 与 T-28 快照 diff 仅第 10 节 (当前第 154 行) 新增 1 行 D-05 指针; 其余字节相同.
- `docs/current/CONFLICTS.md`: T-28 快照目录未含 CONFLICTS 前像. 以 T-25 快照的旧 C-18 行替换当前 C-18 行重建改前文本, 得 26414 字节, SHA `0D431138297A795394BB947BD37C1A61B6C026FD13DDE16A4A96AD3E510E4811`, 与报告改前哈希前缀 `0D431138...E4811` 吻合; 与 T-25 快照逐行 diff 仅 C-18 (T-28 改动) 与 C-22 (T-25 自身改动) 两行. 结论: T-28 仅改 C-18 一行 (345 -> 553 字符, +208 字节, 26414 -> 26742). 当前 22 条 C- 行: fixed 20 / verified 2 (C-13, C-18) / open 0; C-18 行为 verified, 下一步含不新增第二份文档一致性 lint 的决定并引用 D-05 第 4.1 节.
- 产品代码与测试 [实测]: 与 T-27 结案报告哈希一致, 且 T-27 结案后无改动 (最新产品/测试 mtime 18:05:03 早于 T-28 快照 18:24:43; 18:15 后仅 T-27/T-28 文档, T-28 快照与 logs 变化).

| 文件 | 字节 | SHA-256 | 对照 |
| --- | --- | --- | --- |
| `server.js` | 746733 | `92B5F8D581A164AB2A29E21E719EC503E2066D5C5E5A2FA8AF906F77528107AE` | 与 T-27 报告/T-27 结案态一致 |
| `public/index.html` | 1309856 | `065A57D61FE4984EE5F2893DA3D2E7BF9AB9F4B275733EEBA8822FBB52C86B93` | 一致 |
| `src/task-registry.js` | 11698 | `95B9B6C6E02428D6A2555D242F8559EDF28BAE413208DE883366E9E8B3BFE4A1` | 一致 |
| `public/parts.json` | 18434 | `1F64590CC1C74C769154D4A8C32818C0644177104CCECD9560343FF77C64FA10` | 一致, 且与 T-27 快照逐字节相同 |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | 与 T-27 verdict 一致 |
| `test/runall.mjs` | 48167 | `1964F36043447765DFE4ABAD48E8B62DABCDD5382C17AE726A416D667112740E` | 一致, 且与 T-27 快照相同 |
| `test/sputilcheck.mjs` | 34470 | `E0152A30FE8F4E57355D5BC28C9171D730C19C9BC163235345CBC5AECBFA19AD` | 一致, 且与 T-27 快照相同 |
| `test/syncwiringcheck.mjs` | 7100 | `69591E56030DACF4988E960083307D7D1C926BD52A05B86F8A373DA7246941E2` | 一致, 且与 T-27 快照相同 |
| `tray.ps1` | 40496 | `D0DE9A0BADF3562B5930752CA03E73410BF1AF71252BA2E4B7E0922F2A929AF5` | T-27 未改 |
| `PROJECT-MAP.md` | 25009 | `854D83C04C17BCF2FFF4CA814A70FD0DFB3F7EC87AA1D8B0A9B6710200E28237` | 与 T-27 verdict 一致 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 20251 | `6D5B2576036A1FB93B0C2817AD19306D47A06F15A60FE00D80539D2B2C499DDA` | 与 T-27 结案态一致 |

- 与 T-27 回滚快照比对 [实测]: `public__parts.json`, `test__runall.mjs`, `test__sputilcheck.mjs`, `test__syncwiringcheck.mjs` 四类 SAME; 其余快照文件 DIFF 均为 T-27 自身声明修改过的文件 (server.js, index.html, task-registry.js, dpcheck/taskregistry/syncgatecheck/syncaliascheck, PROJECT-MAP, ARCHITECTURE, D-04). 未发现 T-28 触碰产品, 测试, 工具或配置.

## 3 文档事实核对 [实测 + 读码 + 文档]

### 3.1 D-05 映射表覆盖 (阻断 B1)

`docs/work` 实际有 30 个任务目录: T-20261215-01..02 (2) 加 T-20261216-01..28 (28). D-05 第 1 节映射表用短写 `T-20261216-14 / 15`, `T-20261216-16 / 17 / 21 / 22` 可解析为 14,15,16,17,21,22; 解析后表内覆盖 28 个不同任务. 缺失 2 个:

- T-20261216-10: D-02 前端结构与状态归属设计, 目录有 brief/status/report/verdict-r1..r3-return/verdict/manager-close, status passed, 第四轮 verdict PASS.
- T-20261216-13: D-03 同步总线子字段迁出评估, 目录有 brief/status/report/verdict/manager-close, status passed, verdict PASS.

[实测] `D-20261216-05` 全文无 `T-20261216-10` / `T-20261216-13` 字样; 二者是计划第 4 阶段前端与同步总线工作的设计/评估任务, 应补入映射表. 其余映射 (第 1 阶段 T-20261215-01; 第 2 阶段 P0 T-20261215-02; R0+P1-1 T-20261216-01; 第 3 阶段 T-03/04/05/07; 第 4 阶段 T-08/09/11/12/14/15/18/19/20/16/17/21/22/23/24/25/26/27; 夹具修复 T-02/06; 本收口 T-28) 与任务包/报告对应正确.

### 3.2 D-05 度量表与任务/回滚计数 (阻断 B2)

[实测] 与当前磁盘一致的数字: `server.js` 746733 字节, 419 个顶层函数, R0 基线 (T-20261216-01 快照 `backup/rollback-T-20261216-01/server.js` 774249 字节, SHA `CD996EA9...B4BA`) 减 27516 字节; `public/index.html` 1309856 字节, CRLF 21612, 裸 LF 0, 双 CR 0, 658 个顶层函数 / 8 轮 / home 72 / set 325 / both 261, 相对 T-16 前 (T-16 快照 1352419) 减 42563; `public/sp-util.js` 42455 字节, 顶层名字 57 = 50 个 function 声明 + 7 个 const (NAME_JUNK, SUB_CODEC_NAME, AUDIO_CODEC_NAME, spEsc, LANG_NAME, ZH_HANS_RE, ZH_HANT_RE), 与 D-05 括号内口径一致; `public/parts.json` 18434 字节, 658 条, 72-325-261; `src/` 五模块 3068/15303/13190/11698/5133; `tray-supervisor.ps1` 19176 字节, 13 个函数; `test/runall.mjs` 67 条 SUITES, 12 条 groupOnly, 8 个 GROUPS 键; 版本 1.10.1; CONFLICTS 22 行 fixed 20 / verified 2 / open 0.

[实测] 与当前磁盘不一致的数字与表述:

1. 任务目录: D-05 背景写 `29 个任务 (T-20261215-01 至 T-20261216-28)`; 实际 `docs/work` 下匹配 `T-YYYYMMDD-NN` 的合格任务目录为 30 个 (2 + 28). 已结案的 29 个 status 均为 passed (其中 T-20261216-15..19 写作 `**passed**`, 语义 passed), T-20261216-28 为 review. D-05 第 2 节表写 `29 个任务目录 ... 全部 status passed, 各有 verdict.md`: 当前实际 30 个中 29 个 passed, T-28 尚无 verdict (本次验收才落盘).
2. 回滚快照: D-05 表写 `backup/rollback-T-20261216-* 24 个目录 (其余 5 个任务 ... 无快照)`; 实际匹配 `rollback-T-20261216-*` 为 25 个目录 (含 T-20261216-28 自身在 18:24:43 建的回滚快照), `backup/rollback-T-*` 总数同为 25. 无快照的 5 个任务为 T-20261215-01, T-20261215-02, T-20261216-02, T-20261216-10, T-20261216-13.
3. D-05 第 11 行背景写 `每个任务都有 docs/work/<TASK_ID>/ 的 brief / status / report / verdict / manager-close 与 backup/rollback-T-* 回滚快照`: 实际 T-20261215-01 为 manager-signoff.md 而非 manager-close.md; T-20261215-02 目录仅有 brief/report/status/verdict, 无 manager-close.md; 上述 5 个任务无 rollback 快照; T-20261216-28 当前无 manager-close.md. 该句与同文档第 2 节 `其余 5 个任务 ... 无快照` 也自相矛盾. 建议按实际列明, 或明确统计口径是否排除 T-28.

### 3.3 T-22 数字改写 [文档 + 实测]

一致: T-15 verdict 与 T-16 快照确认 T-16 前基线 1352419 字节; T-21 报告记改前 1324770 -> 改后 1320615; T-22 报告记改前 1320615 -> 改后 1311435. 故 D-05 的 `1352419 -> 1311435 (T-22 后, 1320615 为 T-22 前)` 中括号内容正确, 但应说明 1352419 是 T-16 前/T-15 结案态, 该降幅跨 T-16..T-22 而非仅 T-22. 函数数: T-15 verdict 711, T-22 报告/T-21 报告 661, T-25 659, T-26 658, 与 D-05 `711 -> 661 ... 至 658` 一致.

### 3.4 验收统计 [实测 + 读码]

逐目录读 verdict 文件首段: PASS (含修订后或最终 PASS) 共 16 个: T-20261215-01, 02, T-20261216-01..14 (其中 01/02 修订后 PASS, 05 首轮 RETURN 后二次 PASS, 10 r4 PASS, 11 r1 RETURN 修订后 PASS, 03/04/06/07/08/09/12/13/14 PASS). PASS-WITH-NOTES 共 13 个: T-20261216-15..27 (17 为 r2, 18 为 r2, 23 为 r2). 与 D-05 列表逐项一致; 29 个已结案 status 均为 passed, T-28 为 review (进行中). 观察: D-05 第 57 行 `返工只写 verdict-r*.md, 原件未覆盖` 不精确: T-10/11/14 的最终轮结论写在 `verdict.md`, 早轮以 `verdict-r*.md` 保留; T-17/18/23 的原件 RETURN 保留在 `verdict.md`, 复核写在 `verdict-r2.md`. 原件均未被删改覆盖, 事实成立但措辞需放宽.

### 3.5 残余事项保留项清单 [读码]

D-05 第 4.2 节第 4 条列 `isProgramFilesDir`, `fb-sp-logbig` / `fb-sp-auditbig` 旧键清理, `permVer` / `STRICT_NEW_KEYS`, `syncJobs` / `coverFallback` 按 D-04 保留. 对照 `D-20261216-04` 第 6 节与 D-8/D-10/D-13: `coverFallback` 因内联 onerror 为活代码保留; `syncJobs` 为 selftest 夹具依赖保留; `fb-sp-logbig`/`fb-sp-auditbig` 一次性清理保留; `permVer`/`STRICT_NEW_KEYS`/`normAdminPerms(src, migrate)` 保留; `isProgramFilesDir` 未启用更严策略实现保留. 清单一致, 未发现与 D-04 冲突; D-04 第 6 节另列的 `background` 全链已被 T-27 按后续决定删除, D-05 未列入保留项正确.

### 3.6 D-05 第 4.1 节与 C-18 决定 [实测 + 读码]

第 4.1 节存在 (D-05 第 61 至 63 行), 内含 C-18 核对结论 (README:19 指 runall 正确; README:74 为空行; test/README:48 说明 runall 默认不含 groupOnly 正确) 与决定: 不新增第二份文档与实现一致性 lint, 漂移继续走台账, C-18 proposed -> verified. C-18 行已指向 D-05 第 4.1 节. 核对当前: README.md 第 19 行确为 `npm test 跑完整回归 (node test/runall.mjs)`, 第 74 行为空行, test/README.md 第 48 行确述默认跑未标 groupOnly 的套件; package.json `test`/`check` 为 `node test/runall.mjs`. 观察 (非阻断): C-18 证据列另有 README:257, README:282, test/README:174, 这几处行号已漂移 (257 为空行, 282 为 SCRAM 登录耗时说明, test/README:174 为隔离性标题), 旧冲突内容已由 T-23 的 C-04/05/06/16 修复; D-05 第 4.1 声称 `已核对所列位置` 只实际覆盖 19/74/48 三处, 建议改述或更新证据列.

### 3.7 残余事项逐项 [实测 + 文档]

- 默认全量整组未执行: 原因与实测吻合, 见第 5 节; 不阻断 (brief 第 13 行及验收标准 5).
- setcheck 7 条: D-05 列的 1 条审计 cwd 0/0 + 4 条手机 joined no-row + 2 条存量静态断言, 与 T-20261216-20 报告 4.1 节一致; T-28 本轮未复跑 setcheck, 属 [文档] 转述. 注意 T-20 verdict 记录其验收者复跑为 430/4 (夹具数据量不同), T-15-02 后 T-12 verdict 为 652/6, 所以 651/7 是 T-20 特定夹具下的历史值, 建议标明来源与夹具条件.
- commentlint 5 处既有: [实测] 本轮复跑 exit 1, 扫描 116 文件, 违规 5 处, 与 T-27 基线一致.
- git 未提交: [实测] 默认 porcelain 148 项, 无暂存, HEAD 未变; D-05 第 71 行 148 项与默认口径一致, 若用 `-uall` 展开为 320 项.
- 桌面计划副本: [实测] `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md` 存在, 8609 字节, mtime 2026-12-16 01:43:35, 早于 T-28, 未改. D-05 第 72 行表述属实.
- D-05 第 67 行 `全部套件在本会话均已单独或分组复跑过 (见 T-20261216-28 报告)`: T-28 本轮实际复跑 9 项见第 4 节; 其余套件是报告第 3 节转引 T-27 结案后上一轮记录; 措辞夸大了本轮覆盖, 建议区分.

## 4 测试复跑 [实测]

Node v26.15.0, 工作目录 E:\LanShelf.

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/p0fix.mjs` | 0 | 75 通过 / 0 失败 |
| `node test/p0-gate.mjs` | 0 | 54 通过 / 0 失败 |
| `node test/p1lock.mjs` | 0 | 52 通过 / 0 失败 |
| `node test/configstore.mjs` | 0 | 48 通过 / 0 失败 |
| `node test/sessionstore.mjs` | 0 | 106 通过 / 0 失败 |
| `node test/cachepolicy.mjs` | 0 | 103 通过 / 0 失败 |
| `node test/serverlifecycle.mjs` | 0 | 61 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 470 文件零全角 (验收结论落盘前; 报告写 468, 为落盘时点差异) |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 |

附加检查 [实测]: `node test/versionlint.mjs` exit 0 (1.10.1 两处一致); `node test/commentlint.mjs` exit 1, 扫描 116 文件, 违规 5 处 (既有基线). 复跑期间真实 admin-audit.log, server.diag.log, server.err.log, tray.log 的字节数/SHA 与 mtime 未变, config 8/8 未变; server.out.log 在复跑窗口内保持 184184 字节 (仅既有 16420 每 30 秒轮询, 之后继续增长到 184966).

## 5 隔离与探测实证 [实测]

- HEAD 与暂存: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit, 无暂存; 工作区 148 项 (默认 porcelain) 为既有改动.
- 真实日志: `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `logs/server.diag.log` 175501; `logs/server.err.log` 0; `logs/tray.log` 131897. 以上与 T-27 结案时一致, 本轮复跑未变.
- 进程与端口: PID 10724 (node, 命令行 `E:\LanShelf\server.js`, 启动 2026/12/15 10:08:33) 与 PID 16420 (node service-host, 启动 2026/12/15 02:07:06) 存活且启动时间未变. `Get-NetTCPConnection -State Listen`: 8787 监听 0.0.0.0, Owner 10724; 8799 无监听; PID 18168 不存在.
- 真实 `logs/server.out.log` 观察: 结尾为 PID 16420 的 30 秒 `/api/stats` 轮询, 但在 2026-12-16 18:26:07 有两条非轮询行: `GET 200 / 34ms` 与 `GET 401 /api/stats 0ms`. 前一条是未知探测, 后一条为无凭据 401, 均非既有 200 轮询.
- 隔离尝试证据: `%TEMP%\t28\fullrun\logs\server.out.log` 981 字节, 末行为 18:26:03 的 `FATAL server error: listen EADDRINUSE: address already in use 0.0.0.0:8787`; 临时 `server.err.log` 0 字节; 临时 `data/` 下已创建 covers.json/folders.json/search.json/theme.json/thumbs.json, `lapp/LanShelf/local.token` 48 字节; `pid.txt` 记 18168. `%TEMP%\t28\probe-run.cjs` 显示对 `http://127.0.0.1:8787/` 与 `/api/stats` 各发一次 GET.
- 结论 [实测]: 临时实例未能绑定 8787, 已因 EADDRINUSE 退出; 报告第 4 节所述 `GET / 返回 200, /api/stats 返回 401` 实际由真实 PID 10724 应答 (真实 server.out.log 18:26:07 两行可证), 不是隔离实例的响应. 报告第 41 行 `真实 logs 未因本轮变化 ... server.out.log 仅既有 PID 16420 每 30 秒 /api/stats 轮询增长` 不成立: 真实 server.out.log 因本轮探测多出 2 行非轮询记录 (只读 GET, 未写 config/cache/admin-audit, 无业务写入). `未执行默认全量整组` 的结论成立; 但报告与 D-05 第 67 行对探测对象与日志变化的表述需按事实改写.
- `test-manual/`: 无 T-28 新增, 最新条目 mtime 均为 2026-12-15 23:31:42.
- 本验收者自身: 仓库内唯一写入为本文件 `docs/work/T-20261216-28/verdict.md`; 临时脚本与日志仅在 `%TEMP%\v35\`; 未启动或停止任何服务, 未运行无参数 `node test/runall.mjs`, 未写真实 config/logs/cache, 未触碰 PID 10724/16420.

## 6 阻断项与非阻断观察

### 阻断项

1. B1: D-05 第 1 节映射表缺 T-20261216-10 与 T-20261216-13 两个任务目录, 实际只覆盖 30 个任务目录中的 28 个; 不满足 `覆盖全部任务` 的收口要求.
2. B2: D-05 任务计数与回滚目录计数错误且背景句失实: 任务目录 29 -> 30; `backup/rollback-T-20261216-*` 24 -> 25 (含 T-28 自身); `全部 status passed` 与 `每个任务都有 manager-close 与回滚快照` 不符 (T-20261215-01 用 manager-signoff.md, T-20261215-02 无 manager-close.md, 5 个任务无快照, T-28 为 review). 需修正 D-05 第 11 行与第 2 节表, 并说明口径.
3. B3: `report.md` 第 4 节将真实 10724 的 `GET / 200` 与 `GET /api/stats 401` 写成隔离临时实例的启动观测, 且称真实 logs 未因本轮变化/ server.out.log 仅轮询增长, 与 `%TEMP%\t28\fullrun\logs\server.out.log` 的 EADDRINUSE FATAL 及真实 server.out.log 18:26:07 两行非轮询记录矛盾; D-05 第 4.2 节第 1 条及报告需如实记录本轮探测打到了真实 8787 且只读未写业务数据.

### 非阻断观察

1. `backup/rollback-T-20261216-28/` 只有 2 个快照 (README, ARCHITECTURE), 未含 `CONFLICTS.md` 前像; 改前 26414 字节文本可借 T-25 快照 C-18 行重建且哈希吻合报告, 但若要一键回滚建议补 CONFLICTS 快照.
2. C-18 证据列中 README:257, README:282, test/README:174 已漂移; D-05 第 4.1 只核对 19/74/48 三处, `已核对所列位置` 措辞过强.
3. D-05 第 57 行 `返工只写 verdict-r*.md, 原件未覆盖`: T-10/11/14 最终轮写 verdict.md, 早轮另有 verdict-r*.md; 表述可改准确, 不影响结案事实.
4. D-05 第 67 行 `全部套件在本会话均已单独或分组复跑过`: 本轮 T-28 只复跑 9 项, 其余引 T-27 上一轮记录; setcheck 651/7 系 T-20 特定夹具历史值 (T-20 verdict 为 430/4, T-12 verdict 为 652/6), 应标明证据来源, 避免把 651/7 当固定值.
5. fwlint 文件数为动态值: 报告 468, 本次复跑 470, 均零全角 exit 0.
6. D-05 第 71 行 `148 项 dirty` 是默认 porcelain 口径; `-uall` 为 320 项, 建议注明口径.
7. 默认全量整组未执行属 brief 允许的残余事项, 不阻断; 9 项本轮复跑全部复现, 其余套件有 T-27 报告记录; setcheck 7 条与 commentlint 5 处均为既有项, 不阻断.

### 对 goal complete 的意见

计划各阶段与已结案的 29 个任务在磁盘上均为 passed, 残余事项 (未跑默认全量, setcheck 7 条, commentlint 5 处, git 未提交, 桌面副本未改) 按 brief 均不阻断. 但作为收口交付物的 D-05 与 report 存在 B1 至 B3 的事实错误, 当前验收结论为 RETURN, 因此此刻不应把 goal 标记为 complete. 先修订 D-05 映射/计数/表述与 report 第 4 节, 复核通过后可标记 complete.
