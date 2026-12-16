# T-20261216-24 独立验收结论

任务编号: T-20261216-24

验收者: verifier-31

验收时间: 2026-12-16 17:15-17:25 +08:00

验收结论: **PASS-WITH-NOTES**

结论类型: 通过, 附非阻断观察. 阻断项 0 个. 交付物与报告声称的哈希/字节数/改动范围/隔离事实全部复现; 盘点结论与源码/测试重算一致. 非阻断观察集中在个别口径与历史数字表述, 不影响接受与后续 T-25 决策.

## 1. 验收范围与方法

- 只读验收. 未修改任何产品代码, 测试, 文档或配置; 未 git add/commit/push; 未杀或重启 PID 10724/16420; 未写真实 logs/config; 未启动服务. 唯一写入仓库的文件是本 `verdict.md`.
- 临时只读脚本放在 `%TEMP%\v31\` (`analyze.mjs`, `locs.mjs`, `tokcounts.mjs`, `raw.mjs`, `iso.mjs`, `facts2.mjs`, `final_scan.mjs` 等).
- 以当前磁盘源码与本机实际运行结果为准; 旧报告和 `%TEMP%\t24\` 中员工脚本只作线索, 所有数字均自行重算.
- 证据标记: `[实测]` 实际执行; `[读码]` 只读当前源码; `[推断]` 未验证推导; `[文档]` 转述文档.

## 2. (a) 文件形态与哈希 `[实测]`

| 文件 | 字节 | SHA-256 | 与报告一致 |
| --- | --- | --- | --- |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 17029 | `90B3E73F47F1B3E11A62B2D377D8EB282E06CF1DCF14D98D8519D0D553FD07D7` | 一致 |
| `docs/decisions/README.md` | 1071 | `FC0B3F8892F2536B3933C1EA79D79FD03414EA54A33BF47CF4F30889A99BAE24` | 一致 |
| `docs/current/CONFLICTS.md` | 26259 | `914A93AA232E5A0815E669544F1F89EC4AF0F292B549B2FCFBAFF78FC66C1BBD` | 一致 |
| `public/index.html` | 1311461 | `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` | 一致, 未动 |
| `server.js` | 748735 | `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82` | 一致, 未动 |
| `public/parts.json` | 18514 | `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4` | 字节数一致, 未动 |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | 字节数一致, 未动 |
| `README.md` | 25425 | `27B35FF497D5B921FA9A3BE2EC7CA925D9F4FFFF077D5BB951F5978A4FD579CA` | 第 64-66 行仍为迁移说明 |

- HEAD 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为空 `[实测]`.
- `git status` 显示大量在 T-24 之前即已存在的未提交改动/未跟踪的 `docs/`, `src/` 等; T-24 时间窗 (2026-12-16 17:00 之后) 内新写或变更的文件仅: 评估文档, `docs/decisions/README.md`, `docs/current/CONFLICTS.md`, `backup/rollback-T-20261216-24/` 下 3 个文件, `docs/work/T-20261216-24/` 下 `brief.md`/`report.md`/`status.md`, 以及由存活服务 PID 10724 持续轮询增长的 `logs/server.out.log` `[实测]`.
- `test/` 下无 T-24 时间窗内变更; 最近的 test 改动是 16:39 的 `runall.mjs` 等更早任务产物. `public/index.html` 最后写入 16:38:25, `server.js` 16:57:49, `public/sp-util.js` 16:14:07, `public/parts.json` 16:14:14, 均早于 T-24 快照 17:12:50 `[实测]`.

## 3. (b) 评估文档事实重算

### 3.1 规模与 token 计数 `[实测]`

- 直接 import `tools/dev/parts.mjs` 的 `analyze()` 运行: 顶层函数 661, 闭包轮次 8; 另用词法器统计顶层函数深度 0 的声明为 661 个, 含 `coverFallback`, `scheduleBgPoll`, `syncJobs`, `spConfirm`, `spBarDetach` `[实测]`.
- `public/index.html`: CRLF 数 21644, LF 21644, 裸 CR 0, `split('\r\n').length - 1 = 21644`, 文件以 CRLF 结尾; 与"21644 行 CRLF"一致 `[实测]`.
- `server.js`: 行首 (列 0) 顶层 `function`/`async function` 声明 419 个; 用 `tools/dev/sections.mjs` 的 `SECTIONS` 正则对 419 个名字匹配, 命中 400 个, 未命中 19 个 (`canonicalDataDirKey`, `instanceLockPipeName`, `probeInstanceLockHolder`, `acquireInstanceLock`, `anyAutoOn`, `userKeyEpoch`, `persistCfgOrThrow`, `effectiveCapMode`, `effectiveCapLimit`, `autoCutoffMs`, `runAutoClean`, `planTrim`, `applyTrim`, `admitPlay`, `playAdmissionError`, `mp4AudioChannels`, `mp4AacChannels`, `parseAscChannels`, `sendCfgSaveError`); 与"`sections.mjs` 归 400/419"一致 `[实测]`.
- token 口径重算: 自建语料 126 个文件 (index 主脚本, `public/sp-util.js`, `server.js`, `src/*.js`, `tray*.ps1`, `test/**/*.{mjs,js}`, `tools/dev/*.mjs`), 按 `tokenize()` 的 `type === 'id'` 计数. 661 个顶层函数名中出现次数 <= 1 的恰好 5 个, 且均为 1 (仅定义处): `coverFallback`, `scheduleBgPoll`, `syncJobs`, `spConfirm`, `spBarDetach`; 无 0 次名字. 其余名字最少出现 2 次 `[实测]`.
- 顶层 `let`: 列 0 的 `let` 语句 122 行, 与 `partlint` 输出"顶层 let 122 个"一致. 展开多变量声明后逐个 id 计 token 次数, 无 <= 1 的名字 `[实测]`.
- 顶层 `const` 箭头: 按"初始化器是箭头函数或箭头 IIFE"口径共 27 个 = 24 个纯箭头 (`$`, `fileUrl`, `videoThumbSec`, `thumbStep`, `thumbUrl`, `srcsetAttrs`, `coverBox`, `esc`, `browseSource`, `browseMaxBytes`, `coverBgStyle`, `thumbBgStyle`, `moreOpen`, `setOpen`, `spOpen`, `spWbrPath`, `spPickHtml`, `spMobileLike`, `spDisPick`, `spHasClosing`, `entryOpen`, `dpOpen`, `viewOpen`, `sortOpen`) + 3 个箭头 IIFE (`WEBP_OK`, `THUMB_NO_IMG`, `cueStyle`). 若只计直接返回/块体的纯箭头则为 24 个; `FBC` 是 `(function () { ... })()` 函数 IIFE 不计, `ADMIN_*` 的 `.map(...)` / `.flatMap(...)` 是调用表达式不是箭头定义. 两种口径下名字出现次数 <= 1 的都是 0 个 `[实测]`. 报告写的 27 个有可复现口径, 但未写明该口径, 属可接受的口径省略, 见观察 N-4.

### 3.2 各候选逐条核对

| 候选 | 独立核对结果 | 判定 |
| --- | --- | --- |
| `coverFallback` | index 2271 模板字符串内 `onerror="coverFallback(this)"`; 定义 2305-2327. 词法深度: 主脚本从 859 `'use strict';` 起为顶层, `coverFallback` 声明前深度 0, 属 661 个顶层函数之一; 最终 `(async function init(){...})();` 只包启动段. 全文 `onerror="` 共 6 行 (1098/1180/1185/2271/2342/2383), 仅 2271 直接按名字调用顶层函数, 其余 5 行为 `this.replaceWith(...)`. `server.js:5290` 注释提到 `coverFallback` `[实测]`/`[读码]` | 活代码, 不删, 与报告一致 |
| `syncJobs` | 定义 index 3471-3476; index 内只有 2410/3479 两处注释提及, 无调用. `test/selftest.js` 原始命中 11 行: 188/1052/1055 为注释, 1077/1088/1092/1099/1120/1169/1246/1248 为 8 处直接 `syncJobs(` 调用; 1169 在 `setJobs` 内 (函数定义 1167-1170, 被 1183/1223/1244 调用). 位于 `BG_PROBE` (1023 起) 与 `ADV_PROBE` (1145 起) 的模板字符串中, 经 CDP `Runtime.evaluate` (selftest 460-470 附近 EV 封装) 在页面内执行; 删函数会导致页内 ReferenceError `[实测]`/`[读码]` | 测试夹具依赖, 保留; 与报告一致 |
| `scheduleBgPoll` | 定义 index 3455-3458; 其余出现仅注释 3330, 5260 与 `test/selftest.js:1095` (注释); 无调用 `[实测]` | 死函数, 可删; 与报告一致 |
| `bgPollTimer` | 全文只 4 行: 3328 `let bgPollTimer = 0;`, 3456/3461/3466 `if (bgPollTimer) { clearTimeout(bgPollTimer); bgPollTimer = 0; }`. 全代码语料检索赋值仅这 4 处, 均为 0 或清 0; 无 `setTimeout(..., bgPollTimer = ...)` 等非 0 写入 `[实测]` | 死状态, 与报告一致 |
| `spConfirm` | 定义 index 10100-10108; index 内仅注释 19130 提及; `test/setcheck.mjs` 1865/6661 注释或说明文字提及. `okText: okText || '确定'` 全文恰出现 2 次: 10105 (spConfirm) 与 10126 (spAsk); setcheck 6658-6661 断言 `确定` 计数 === 2 并说明 `spPermAsk 确认 / spConfirm+spAsk 确定`; `确认` 兜底在 spPermAsk 17412 `[实测]`/`[读码]` | 死函数但被静态断言钉住, 保留/另任务; 与报告一致 |
| `spBarDetach` | 定义 index 16463-16466; 其余仅注释 16343 与 `test/sbbarleak.mjs` 5/15 (注释); `sbbarleak` 未登记在 `test/runall.mjs` `[实测]` | 死函数, 可删; 与报告一致 |
| `spAuditFollow` 旧 id | index 17943 注释, 17947 条件 `b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow'`; 代码语料全文 `id="spAuditFollow"` 0 处; `sp-util.js:457-458` `spFollowBtn(k, on)` 输出 `data-a="' + k + '-follow"`, index 16524 `spFollowBtn('lg', ...)` 与 16741 `spFollowBtn('au', ...)`; setcheck 3685 断言 `data-a="au-follow"` `[实测]`/`[读码]` | 无对应 DOM 的旧 id 兼容残留; 与报告一致 |
| `isProgramFilesDir` | `server.js` 90-98 定义; server.js 内仅此 1 处出现; 注释 86-89 写"没有任何调用点""更严策略的现成实现"; `tools/dev/sections.mjs:17` utilities 正则含其名 `[实测]` | 保留; 与报告一致 |
| `POST /api/play/background` | `server.js` 11205-11229 注释与路由, 11209 判断, 11225 `rec.background = true`, 11228 回包; 路由标签 2347 `'play/background'`; 代码语料中 `/api/play/background` 仅 index 4904 注释 (goBackground 已删) 与 server 11209 两处, 前端无调用. `background` 字段仍存在: `src/task-registry.js:131` 快照, `server.js:7785`/`7801` status 回包, `index.html:9681` bgchip gate, 以及 `test/taskregistry.mjs:226/232`, `test/syncgatecheck.mjs:55`, `test/selftest.js:267/366/1088/1099/1120`; `test/dpcheck.mjs:785-794` 另有静态钉子 `[实测]`/`[读码]` | 历史接口但字段有活消费者, 不建议本轮删; 与报告一致 |
| `fb-sp-logbig` / `fb-sp-auditbig` | index 8536-8545 读 sessionStorage 后 `localStorage.removeItem` 两个旧键; setcheck 3641/3645/3648/3663/3664 断言 logbig 存 sessionStorage 且 localStorage 为 null, 3807/3810 断言 auditbig sessionStorage; guardback 298-299 清理两键 `[实测]` | 保留; 与报告一致 |
| `permVer` / `STRICT_NEW_KEYS` | `server.js` 2003-2027 注释与定义 (`PERM_SCHEMA = 2`, `STRICT_NEW_KEYS = new Set([...])`, `normAdminPerms` 2012 起), 2095/2100 读侧迁移判定, 2179 写 `permVer: PERM_SCHEMA`; `test/admsec.mjs:567/578` 构造 `old.permVer = 1`; 历史定案 `test/定案-死代码清理-2026-12-14.md:97-99` 3.1 节明确保留 `normAdminPerms` 与 `PERM_SCHEMA` 机制 `[实测]`/`[读码]`/`[文档]` | 保留; 与报告一致 |
| 薄包装 `pollBgJobs` / `refreshJobsNow` | `pollBgJobs` 定义 3460-3463, 调用 1237/3432/3886/21618; `refreshJobsNow` 定义 3465-3468, 调用 5265/6493; 两者内部 `bgPollTimer` 清理为死状态 `[实测]` | 包装保留, 只删 D-6; 与报告一致 |

### 3.3 syncJobs 口径核对

- `report.md` 第 25 行与评估文档 D-2 (总表第 48 行, 详述第 70 行, 不建议动清单第 120 行) 均写 8 处并列出 8 个行号, 相互一致. 报告与评估文档中不存在"6 处 syncJobs"的表述.
- `docs/work/T-20261216-24/brief.md` 第 24 行只列出 1077/1088/1092/1099/1120 及 setJobs 1169 这 6 处, 未列 1246/1248; 这是任务包线索的列举省略, 不是报告或评估文档的最终事实错误.
- 结论: 不构成阻断, 也不需要 RETURN; 建议后续阅读以评估文档的 8 处为准, 见观察 N-1.

### 3.4 "284 条自检"数字

- 评估文档第 70 行写"这是 284 条自检的夹具". `test/selftest.js` 当前源码只输出 `pass + ' PASS'` 计数, 不含硬编码 284; 284 仅见历史定案 `test/定案-死代码清理-2026-12-14.md:155` (`selftest 284/284`), 属 2026-12-14 的历史实测. 按仓库"历史数字不作当前事实"的规则, 该数字宜写成历史或删除; 本次未运行 selftest (任务未要求启动浏览器服务), 故不断言当前 pass 数. 该数字不影响 D-2 "保留 syncJobs" 的结论, 见观察 N-2.

## 4. (c) CONFLICTS.md diff 与 C-22 `[实测]`

- 与快照 `backup/rollback-T-20261216-24/docs__current__CONFLICTS.md` (25517 字节, `D3372708...CD837`) 逐行比较: 旧 113 行, 新 114 行, 公共前缀 39 行, 公共后缀 75 行, 中间仅新增 1 行, 即新文件第 40 行 `| C-22 | ... |`, 位于 C-19 行之后, 空行与 `## 处理原则` 之前. 按"旧前缀 + 新插入行 + 旧后缀"重构与当前文件逐字节相等. 原有 21 条 C- 行 (C-01..C-21) 逐字不变. 注: C-20/C-21 仍在文件中后部 (行 72/96), C-22 按处理原则第 5 条"C-19 之后追加"且未重编号.
- C-22 行状态列 `open`: 符合图例 "已确认不一致, 尚未决定由谁修", 且 README 未修改, 状态合理; 下一步已写后续任务修 README, 本轮只登记.
- C-22 事实核对: `git merge-base --is-ancestor f250431 HEAD` 退出 0 `[实测]`; `git show --stat f250431` 显示提交 `f250431c5ff...`, 时间 `2026-12-14 18:41:49 +0800`, 标题"死代码清理 2.1: 删掉配置目录迁移", 改动 `server.js -32`, `test/README.md -2`, `test/cfgmigrate.mjs -181` (D), `test/runall.mjs -8`; diff 中删除 `LEGACY_CONFIG_FILES`, `MIGRATED_CONFIG`, `(function migrateLegacyConfig()`, `配置已从程序目录根迁移到 ...` 等行 `[实测]`. 当前代码语料中 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / `MIGRATED_CONFIG` / `配置已从程序目录根迁移` 均 0 处, `test/cfgmigrate.mjs` 不存在; `src/config-store.js` 无迁移实现; `migrateLegacy` 仅 `server.js:1637` 注释 `migrateLegacyCache` `[实测]`. `README.md:64-66` 仍写"从老布局升级: 首次启动会自动把...10 个配置...搬进 config/...升级日志里会出现..." `[实测]`. C-22 证据位置 `README.md:64-66` 与当前文件完全吻合; `server.js:102-115` 覆盖 `CONFIG_DIR` 定义 (108) 与 `DATA_DIR` 赋值 (109-115), 其中 102-107 为数据目录注释, 准确表述应为 `server.js:108-115` 或注明含注释; 不算事实错误, 见观察 N-5.

## 5. (d) docs/decisions/README.md diff `[实测]`

- 与快照 (688 字节, `896612FB...8324B`) 比较: 旧 34 行, 新 37 行, 公共前缀 21 行, 公共后缀 14 行, 中间仅新增 3 行, 均在 D-01 索引行之后:
  - `- docs/decisions/D-20261216-02-frontend-state-ownership.md: ...`
  - `- docs/decisions/D-20261216-03-sync-bus-extraction.md: ...`
  - `- docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md: ...`
- 旧前缀 + 3 行 + 旧后缀重构与当前文件逐字节相等; 原有内容未动.
- 链接目标存在性: `docs/decisions/D-20261216-02-frontend-state-ownership.md`, `docs/decisions/D-20261216-03-sync-bus-extraction.md`, `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` 均存在; 索引中其他既有路径 (ARCHITECTURE/CONFLICTS/T-20261215-02 report/D-01) 也都存在 `[实测]`.

## 6. (e) lint 与回归复跑 `[实测]`

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/fwlint.mjs` | 0 | `449 文件, 零全角` (写本 verdict 前) |
| `node test/runall.mjs --only=doc` | 0 | `SUMMARY 6/6 通过` (commentlint/fwlint/versionlint/themelint/partlint/changeloglint); partlint counts `home 73 / set 327 / both 261`, `顶层 let 122 个` |
| `node test/commentlint.mjs` | 1 | `扫描 116 个文件... 违规 5 处 (基线 32)`; 5 处均在既有位置: `public/index.html:11946`, `public/index.html:12422`, `test/measure-q1.mjs:1` 两处, `test/setcheck.mjs:4361`; 无 T-24 新增 |
| `node test/sputilcheck.mjs` | 0 | `通过 292 条, 失败 0 条` (含 `analyze() 顶层函数 661` 与 `parts.json 函数条目 661`) |

- 报告写 `fwlint` 为 447 文件, 本次复跑为 449 文件 (17:17 时). 差额 2 与 `report.md`/`status.md` 在 lint 之后才落盘 (17:14:36 / 17:14:45) 相容; 属文件数随文档落盘递增, 不是回归, 见观察 N-3.

## 7. (f) 隔离与快照 `[实测]`

- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 与要求一致; 最后写入 2026-12-16 02:06:59, 早于 T-24. `logs/server.out.log` 177090 字节继续由存活服务 PID 10724 的 `/api/stats` 轮询增长 (T-24 时间窗内增长), 其余 `server.diag.log`/`server.err.log`/`tray.log` 未变.
- PID 10724 存活 (`node.exe "E:\LanShelf\server.js"`), PID 16420 存活 (`node.exe ... service-host.mjs --data-dir C:\Users\CyLin\.our-free-model`, 非 LanShelf 进程但符合"存活"要求).
- `config/` 8 个文件与 `MANIFEST.json` 的 config 数组逐项比对: 字节数, SHA-256, mtime 全部一致, 8/8; 目录内文件集合与 MANIFEST 完全对应: `admin-secret.key` 64, `admin.json` 1236, `covers.json` 34, `folders.json` 229, `search.json` 152, `theme.json` 23, `thumbs.json` 721, `users.json` 1269. 无 T-24 写入.
- `test-manual/` 递归扫描 152 个文本类文件: 无 T-24 相关命名残留; mtime 在 2026-12-16 17:00 之后的文件 0 个.
- `backup/rollback-T-20261216-24/` 自洽: 2 个快照 + `MANIFEST.json` (`task: T-20261216-24`, `head: 31a868ac...`, `createdAt: 2026-12-16T09:12:50.408Z`); 快照 `docs__decisions__README.md` 688 字节 `896612FB...8324B`, `docs__current__CONFLICTS.md` 25517 字节 `D3372708...CD837`, 与 MANIFEST 的 bytes/sha256 及改动前基线一致; 两份快照均与当前文件不同 (说明恢复快照确为改动前版本).
- 本次验收没有触发任何服务启动或真实日志/配置写入.

## 8. (g) 结论与观察

### 阻断项

无. 验收标准 1-5 全部满足: 评估文档含判据/方法/总表/逐候选证据/不建议动清单/下一任务建议且关键事实可复算; CONFLICTS 仅新增 C-22 一行且原有 21 行逐字不变; decisions README 仅新增 3 行且链接有效; 产品代码与测试零 T-24 改动, 基线哈希与 HEAD 一致; fwlint 零全角, doc 6/6, commentlint 5 处既有, sputilcheck 292/0; 隔离与快照事实全部复现.

### 非阻断观察

- N-1: `brief.md:24` 列举 `syncJobs` 6 处调用点, 实际 8 处 (补 1246/1248). `report.md:25` 与评估文档 D-2 均正确写 8 处并列全行号; 报告内部无口径矛盾. 建议以评估文档 8 处为准.
- N-2: 评估文档 D-2 的"284 条自检"是历史定案 2026-12-14 的旧实测数字, 当前未复跑 selftest 验证. 不影响保留 `syncJobs` 的结论; 建议改为不带具体数字或标明历史.
- N-3: 报告 `fwlint` 447 文件是当次运行值; 复跑当前为 449 文件零全角. 文件数随报告/状态文档落盘递增, 非缺陷.
- N-4: "顶层 const 箭头 27 个"需明确口径: 24 个纯箭头 + 3 个箭头 IIFE (`WEBP_OK`, `THUMB_NO_IMG`, `cueStyle`); `FBC` 为函数 IIFE 不计. 两种口径 <=1 名字均为 0, 结论不受影响.
- N-5: C-22 证据范围 `server.js:102-115` 含注释 102-107; `CONFIG_DIR` 实际定义在 108 行, `DATA_DIR` 在 109-115 行. 证据位置可用, 可选精确为 108-115.
- N-6: PID 16420 实为宿主其他 node 进程 (service-host.mjs), 不是 LanShelf 服务; 其存活事实成立, 不构成隔离问题.

### 处置建议

接受 T-20261216-24 交付. 可按评估第 7 节推进后续任务; 上述 N-1 至 N-6 均为文档口径级小项, 不要求 T-24 退回返工, 可由后续文档任务或 T-25 顺手订正 (尤其 N-2 的 284 历史数字).

## 9. 本次验收唯一写入

- `docs/work/T-20261216-24/verdict.md` (本文件). 其余仓库文件未由验收者修改.
