# T-20261216-25 任务包

状态: current

## 任务编号

T-20261216-25

## 目标

按 `D-20261216-04` 第 7 节建议, 实施批次 D 第一批低风险清理 (零行为变化):

1. 删除 `public/index.html` 中零调用的 `scheduleBgPoll` 函数 (含其头注释) 与其专用的死状态变量 `let bgPollTimer = 0;`; 去掉 `pollBgJobs` / `refreshJobsNow` 体内对 `bgPollTimer` 的无效清理 (该变量全项目无 set 非 0 写入).
2. 删除零调用的 `spBarDetach` 函数 (含文档注释), 并把 `spBarAttach / spBarSync / spBarDetach` "三个入口" 注释改为两个入口.
3. 删除 `spAuditFollow` 旧 id 兼容分支: `if (b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow')` 改为 `if (b.dataset['a'] === 'au-follow')`, 删 "旧的 id=spAuditFollow 一并兼容" 注释行 (全项目 `id="spAuditFollow"` 0 处).
4. 同步修正注释里对已删名字的引用 (index 3330 / 5260 的 `(见 scheduleBgPoll)`, `test/selftest.js` 1095 与 `test/sbbarleak.mjs` 头注释提及).
5. 重生成 `public/parts.json` 与 `PROJECT-MAP.md`; 更新 4 个测试 (sputilcheck / syncaliascheck / syncgatecheck / syncwiringcheck) 的 661 计数与 CRLF 行数断言, 更新 `test/runall.mjs` 4 条 note.
6. 同时修 C-22: `README.md` 64-66 删掉"首次启动自动把程序目录根 10 个配置搬进 config/"的错误说明, 改为现行布局 (默认 config/, 无自动迁移, 旧数据需手工搬); `docs/current/CONFLICTS.md` C-22 状态 open -> fixed 并附验证; `D-20261216-04` 头部补 T-25 实施记录; `ARCHITECTURE.md` 第 7 节新增 T-25 记录.

## 背景摘要

`D-20261216-04` (T-20261216-24) 评估结论: `public/index.html` 661 个顶层函数中, token 口径出现 <=1 的 5 个里 `coverFallback` 是内联 onerror 活代码, `syncJobs` 被 selftest 8 处调用; 剩余 `scheduleBgPoll` / `spBarDetach` / `spConfirm` 为零调用, 另有死状态 `bgPollTimer` 与旧 id `spAuditFollow`. `spConfirm` 因 setcheck 6658-6661 静态断言钉住 `okText: okText || '确定'` 出现 2 次, 留待 T-26. 本任务做 D-3 / D-5 / D-6 / D-7 四项, 预计 661 -> 659 函数, 行数 21644 -> 21627 (130 -> 113? 以实际删行为准, 约 -17 行).

## 允许修改的文件

- `public/index.html` (仅 D-3 / D-5 / D-6 / D-7 对应代码与注释; 保持 CRLF)
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重生成)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重生成)
- `test/sputilcheck.mjs` / `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs` / `test/syncaliascheck.mjs` (661 -> 659, counts, CRLF 行数)
- `test/runall.mjs` (4 条 note 661 -> 659)
- `test/selftest.js` (仅注释 1 处: 1095 行 scheduleBgPoll 措辞)
- `test/sbbarleak.mjs` (仅注释: 头注释说明 spBarDetach 已于 T-25 删除)
- `README.md` (仅 64-66 行配置迁移说明)
- `docs/current/ARCHITECTURE.md` (第 7 节新增 T-25 记录)
- `docs/current/CONFLICTS.md` (C-22 状态与验证)
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` (头部补 T-25 实施记录)
- `docs/work/T-20261216-25/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-25/` (回滚快照 + MANIFEST)

## 只读范围

`server.js`, `src/`, `public/sp-util.js`, `public/app.css`, `tray*.ps1`, `tools/`, `test/setcheck.mjs` 及其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不删 `spConfirm` (T-26 另任务), 不删 `/api/play/background` 与 `background` 字段链 (T-27 高风险), 不删 `isProgramFilesDir`, 不删 `fb-sp-logbig` / `fb-sp-auditbig` 旧键清理, 不动 `permVer` / `STRICT_NEW_KEYS`.
- 不改 `syncJobs` / `coverFallback`; 不改任何运行行为与断言语义 (仅计数/行数/注释随删除同步).
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-25/` 与 MANIFEST (含 config 8 项).
2. Node 脚本对 `public/index.html` 做带唯一性断言的 CRLF 精确块删除/替换 (删 `let bgPollTimer = 0;`; 删 scheduleBgPoll 注释+函数块; 删 pollBgJobs / refreshJobsNow 两处 bgPollTimer 清理行; 删 spBarDetach 注释+函数块; 删 "三个入口" 里 spBarDetach 行; 删 17943 注释行; 改 17947 条件). 核对行数/CRLF/无 BOM/analyze 659.
3. `node tools/dev/parts.mjs` 重生成 `parts.json`; `node tools/dev/gen-map.mjs` 重生成 `PROJECT-MAP.md`; 读取新 counts 更新 4 个测试与 runall note, 行数断言 (syncaliascheck CRLF) 同步.
4. 更新注释引用 (index 3330 / 5260 的 `(见 scheduleBgPoll)` -> 指向 `bgchip` spec; selftest 1095; sbbarleak 头注释).
5. 修 C-22: 改 README 64-66; CONFLICTS C-22 状态改 fixed 并写验证; D-04 头部补 T-25 记录; ARCHITECTURE 第 7 节新增 T-25 行.
6. 跑全套件 (静态 / 文档 / 浏览器), 记录到 `report.md`, 交独立验收.

## 验收标准

1. `public/index.html`: 不含 `scheduleBgPoll` / `bgPollTimer` / `spBarDetach` / `spAuditFollow` 字样 (0 处, 含注释); `au-follow` 条件仍保留; CRLF 全量 / 裸 LF 0 / 无 BOM; 行数 21644 -> 21627 (±0); `analyze()` 659 函数 / 8 轮 / counts 以 parts.json 为准; 主脚本 `vm.Script` 编译通过; 与快照 diff 仅本轮预期改动.
2. `parts.json` 重生成后条目 659, partlint 3/0; `PROJECT-MAP.md` 重新生成, diff 仅对应变化.
3. 测试: sputilcheck 全绿 (659); syncaliascheck 58/0 (659 与 CRLF 21627); syncgatecheck 31/0; syncwiringcheck 40/0; tierlint 108/0; fwlint 零全角; commentlint 5 处既有; doc 6/6; themelint 10; versionlint 1.10.1; docacheck 36/0; synclive 120/0; selftest 284/0; gracetailcheck 33/0; logpoll 24/0.
4. README 64-66 不再写自动迁移; CONFLICTS C-22 fixed; D-04 / ARCHITECTURE 记录与事实一致.
5. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变; `config/` 8/8; PID 10724/16420 存活; `test-manual/` 无 T-25 残留; 临时脚本只放 `%TEMP%\t25\`.

## 检查命令

```text
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/partlint.mjs
node test/tierlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
node test/gracetailcheck.mjs
node test/logpoll.mjs
node test/selftest.js
node --check server.js
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节 / SHA-256 / 行尾指标, 删行与替换计数, analyze 与 parts.json 复算, 各套件通过 / 失败数与退出码, 隔离核对.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1311461 字节 `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` CRLF 21644 / 裸 LF 0 / 无 BOM / 661 函数 / 8 轮
- `public/parts.json` 18514 字节 `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4` (661, 73/327/261)
- `PROJECT-MAP.md` 25072 字节 `A31EF90C4D45235740CF077AB731096C3578BC6DC8F57D6663A9DCC410E3C9EB`
- `test/sputilcheck.mjs` 34420 `143FFC320201504F35DFF2AABAEA5701A014CD45F284F90997C16C624F37A063`
- `test/syncgatecheck.mjs` 8276 `8D08512FD7CF8484C73B303B62DE9139CE69BAB06B224FE67CB924EBF2E70867`
- `test/syncwiringcheck.mjs` 7100 `1589122FDD978929F11553A257367477EAA7F42D9A7EAF99D9B91000F8193EEA`
- `test/syncaliascheck.mjs` 9137 `ECE9AC3102D67E6DA0D4D370FA995387E3E675914138E0C0DEC362D4205FE15E`
- `test/runall.mjs` 48167 `7C19665E195D0B2D3AF2593AF6B17BBE1A1B9F52AC5B839350D728305880AF93`
- `README.md` 25425 `27B35FF497D5B921FA9A3BE2EC7CA925D9F4FFFF077D5BB951F5978A4FD579CA`
- `docs/current/ARCHITECTURE.md` 28152 `C423068B4AFC8B7B8EA79196431A05E8CE3D7891623F2CC79728BE5CF2DFD73F`
- `docs/current/CONFLICTS.md` 26259 `914A93AA232E5A0815E669544F1F89EC4AF0F292B549B2FCFBAFF78FC66C1BBD`
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` 17248 `50DD77A52766A756EB5513C091355AB8A19B1F9BA1A158022460A2BFF2022E42`
- `server.js` 748735 `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82`
- `public/sp-util.js` 42455 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59`
