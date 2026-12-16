# T-20261216-17 验收结论 (第 2 轮, S-1 修正复验)

验收者: verifier-24
验收时间: 2026-12-16 14:56 +08:00
结论: PASS-WITH-NOTES
前次结论: RETURN (见 verdict.md, 唯一阻断项 S-1; 原件保留未改)

说明: 本轮只复验 S-1 文字口径修正及其影响面. 产品代码, 基线重建, 行为等价性的结论沿用第 1 轮实测; 本轮已复核全部产物与相关测试文件哈希未变.

## 1 复核项结果

### (a) S-1 六处口径修正逐条核对

- 声称: 6 处均改为 "36 个函数定义 + const NAME_JUNK (共 37 个迁出单元)", 无残留 "37 个函数" 表述.
- 实测:
  - [1] `docs/current/ARCHITECTURE.md:89` 含 "`sp-util.js` 现含 36 个函数定义与 `const NAME_JUNK` (共 37 个迁出单元: 第 1 片 7 个, 第 2 片 30 个), 不触达 DOM / SP / 状态."; 不再含旧句 "现含 37 个函数与". [实测]
  - [2] `test/sputilcheck.mjs:3` 为 "1. 迁出的 37 个单元 (第 1 片 6 函数 + NAME_JUNK; 第 2 片 30 个纯变换; 共 36 个函数定义 + const NAME_JUNK) 在 public/sp-util.js 中, 输出与迁移前基线的 SHA-256 对拍一致;". [实测]
  - [3] `test/runall.mjs:368` note 为 "sp-util: 37 单元迁出 (36 函数 + NAME_JUNK; 第 1 片 7 单元 + 第 2 片 30 函数)/输出基线对拍/纯度/接线/parts.json 675". [实测]
  - [4] `docs/work/T-20261216-17/brief.md:63` 为 "含 36 个函数定义 (第 1 片 6 + 第 2 片 30) 与 `const NAME_JUNK` (共 37 个迁出单元); ...". [实测]
  - [5] `docs/work/T-20261216-17/report.md:16` 改为 "现共 36 个函数定义 (第 1 片 6 + 第 2 片 30) + `const NAME_JUNK` (共 37 个迁出单元)"; 第 20-22 行更新 sputilcheck / runall / ARCHITECTURE 修正后哈希; 第 21 行描述为 "37 单元, 675". [实测]
  - [6] `docs/work/T-20261216-17/status.md:9` 为 "现含 36 个函数定义 + `const NAME_JUNK` (共 37 个迁出单元)". [实测]
  - 全仓检索 (排除 backup/, logs/, test-manual/): 正则 `37\s*个?函数(定义|迁出)?|37\s*函数` 在 docs/, test/, public/ 的命中仅剩旧 `verdict.md` (第 1 轮 RETURN 原文, 保留) 与 `fix-S1.md:7` (S-1 原文引用), 均为预期保留的历史记录; 其余 0 处. [实测]
- 判定: 6/6 处口径已统一为正确表述, 无残留错误计数.

### (b) 改后文件形态与哈希

- `docs/current/ARCHITECTURE.md`: 声称 18839 字节 SHA `700934830B9E86E68903329B57D2DD3E029A3790DC4ABC53552F65BC1D0EF72A`; 实测 18839 字节, SHA-256 相同, LF 118 行 (CR 0 / CRLF 0), 无 BOM. 一致. [实测]
- `test/sputilcheck.mjs`: 声称 17251 字节 SHA `26F2115B557953C74602320C72E2F7CD98AB61DE755DBD4A36653055A59AB289`; 实测 17251 字节, SHA-256 相同, LF 255 行, 无 BOM. 一致. [实测]
- `test/runall.mjs`: 声称 47911 字节 SHA `2BC4D0EA3EC53E920E18FC93BA6D311D9727DE6418EAC3263ADEE97C5259CF38`; 实测 47911 字节, SHA-256 相同, LF 555 行, 无 BOM. 一致. [实测]
- `docs/work/T-20261216-17/brief.md`: 实测 6767 字节, SHA `F6B70A2DB6B9014F07CE5ACDBA5DB6B280529C470D4B5CFF05C9A0DFF4054860` (lead 仅给口径, 口径命中). [实测]
- `docs/work/T-20261216-17/report.md`: 实测 6804 字节, SHA `735ADE9C78C7E010B28E4BAB35AFD5D75DB46B0D903E8A3549A6FB7B17A2EA31`; 其第 20-22 行引用的三个新哈希与磁盘实测一致. [实测]
- `docs/work/T-20261216-17/status.md`: 实测 1086 字节, SHA `AC658232869C60D7F8484A26ED5F9FE94BE0D77C58494F2D7FDC0F99659D3640`. [实测]
- `docs/work/T-20261216-17/fix-S1.md`: 新增, 2723 字节, SHA `783EE8B88A62A3C4EB87CA97CCEA62CD1FEE96084D3C83D5175C0991D7DEC16B`; 内容含 S-1 原文, 修正表, 复跑结果与部分改后哈希. [实测]
- 判定: lead 给出的 3 个改后哈希全部吻合.

### (c) 修正仅限文字口径 (还原测试)

- `test/sputilcheck.mjs`: 仅把第 3 行还原为第 1 轮旧文 "1. 迁出的 37 个函数 (第 1 片 6 函数 + NAME_JUNK; 第 2 片 30 个纯变换) 在 public/sp-util.js 中, 输出与迁移前基线的 SHA-256 对拍一致;" 后, 全文 17209 字节, SHA-256 `99D5F3E41746354DDACD90E01AF91F9C757D4871A4AE5C7F5CDBE79889EEF0D1`, 与第 1 轮实测完全一致; 即相对第 1 轮仅第 3 行注释改变 (17209 -> 17251, +42 字节), 其余 255 行未动. [实测]
- `test/runall.mjs`: 仅把第 368 行还原为第 1 轮旧 note 后, 全文 47885 字节, SHA-256 `42B474ADC76A730147464DDE918B3E1B17B5C3E6065EA7C754F40D2E7CFE48C1`, 与第 1 轮一致; 即相对第 1 轮仅第 368 行 note 改变 (47885 -> 47911, +26 字节). [实测]
- `docs/current/ARCHITECTURE.md`: 相对 T-17 MANIFEST 快照差异仅第 7 节第 89 行 (T-17 条目) 一行; 把该行末尾口径还原为旧文后为 18767 字节, 与第 1 轮实测字节数一致; 本轮 18839 (+72 字节) 来自该行口径加长. [实测]
- 任务文档: `report.md` 相对第 1 轮 (6472 字节) 仅第 16, 20, 21, 22 行变化 (口径与哈希); `status.md` 相对第 1 轮 (1047 字节) 仅第 9 行变化; `brief.md` 相对第 1 轮 (6736 字节) 仅第 63 行变化; `fix-S1.md` 为新增记录. [实测]
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 未改: 55602 字节, SHA `FDB8E9D981DECFFF10084FCAE9BB5B1BD9B8C391B7255221FD31B4B7F66AF9DF`, mtime 2026-12-16 14:42:45.713 (+08:00), 与第 1 轮相同. [实测]
- 修正时间窗 (2026-12-16 14:52:45 之后) 内仓库被修改的文件只有: `docs/current/ARCHITECTURE.md`, `docs/work/T-20261216-17/{brief.md,report.md,status.md,fix-S1.md}`, `test/sputilcheck.mjs`, `test/runall.mjs`, 以及 `logs/server.out.log` (既有轮询, 见 S-3); `public/`, `server.js`, `config/`, `backup/`, `src/` 无文件在该时间窗内被修改. [实测]
- 判定: 修正均为文字口径, 无产品代码改动.

### (d) 产物哈希未变

- `public/sp-util.js`: 28736 字节, SHA-256 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`, CR 0 / CRLF 0 / LF 529, 无 BOM, `^function ` 定义 36 个, `const NAME_JUNK = new Set(` 1 个, mtime 06:38:06Z 未变. [实测]
- `public/index.html`: 1323913 字节, SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86`, CRLF 21835, 无 BOM, mtime 06:37:46Z 未变. [实测]
- `public/parts.json`: 18914 字节, SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`, 未变. [实测]
- `PROJECT-MAP.md`: 25291 字节, SHA-256 `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`, 未变. [实测]
- `server.js`: 749145 字节, SHA-256 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`, 未变. [实测]
- `test/selftest.js` 149237 字节 SHA `73653D6D...AAA1`; `test/tierlint.mjs` 20904 字节 SHA `2BCB5075...1CDC4`; `test/commentlint.mjs` 15173 字节 SHA `75AE84AD...A99C`; 三者未变. [实测]
- 判定: 上述产物与测试文件哈希均与第 1 轮一致, 无产品代码改动.

### (e) 重跑套件

- `node test/sputilcheck.mjs`: 通过 180 条 / 失败 0 条, exit 0. [实测]
- `node test/fwlint.mjs`: 408 文件, 零全角, exit 0. [实测]
- `node test/runall.mjs --only=doc`: SUMMARY 6/6 通过, exit 0. [实测]
- 另加: `node test/partlint.mjs` 3 项通过 / 0 违规 (675 函数, home 74 / set 328 / both 273), exit 0; `node test/tierlint.mjs` 108 通过 / 0 失败, exit 0; `node test/commentlint.mjs` 扫描 113 文件, 违规 5 处既有, exit 1 (既定行为). [实测]
- 未复跑 `docacheck` / `synclive` / `selftest`: 修正只涉及注释, note 与文档, 三份测试文件与产品文件哈希未变, `sputilcheck` / `partlint` / `tierlint` 已覆盖结构不变量; 第 1 轮已实测 36/0, 120/0, 284/0. [实测范围说明]
- 运行前后真实 `logs/`: 4 个静态日志不变 (`admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266; `server.err.log` 0; `tray.log` 131897, 字节数与 mtime 均同); `server.out.log` 在本轮运行期间由 163842 增至 163934 字节 (+92), 新增内容仅两条 `GET 200 /api/stats` (14:53:53 与 14:54:23), 来自既有 PID 16420 的轮询, 非套件写入, 见 S-3. [实测]
- 判定: lead 三项实测与本轮一致; 无新增失败.

### (f) 隔离与原件保留

- `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit; git status 中任务相关仍为 M `PROJECT-MAP.md` / `public/index.html` / `public/parts.json` / `test/runall.mjs`, ?? `public/sp-util.js` / `test/sputilcheck.mjs` / `docs/`; `server.js`, `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs` 仍为前序遗留 M. [实测]
- `config/` 8 个文件字节数, SHA-256, mtime 与 T-17 MANIFEST 8/8 一致; `backup/rollback-T-20261216-17/` 9 个快照文件 9/9 与 MANIFEST 一致. [实测]
- PID 10724 (node.exe, 创建 2026-12-15 10:08:33) 与 PID 16420 (node.exe, 创建 2026-12-15 02:07:06) 存活, 创建时间未变; 8787 仅由 PID 10724 监听, 8796 已释放. [实测]
- `test-manual/` 在 14:52:45 之后无新增或修改文件 (0 个); 本轮验收临时脚本只在系统临时目录 `%TEMP%\v24\`, 未写入仓库. [实测]
- 原 `docs/work/T-20261216-17/verdict.md` 未改: 21427 字节, SHA-256 `92CCD84C1E9CC28A02B5C473B347207AEC2E6662AD53340F97DABB732C49F2B6`, mtime 2026-12-16T06:52:41.505Z, 与第 1 轮写入时相同. [实测]
- 判定: 隔离吻合, 原件保留.

## 2 发现的问题

S-1 (已关闭, 本轮复验通过) 函数定义计数口径错误. 第 1 轮实测为 36 个函数定义 + `const NAME_JUNK`, 声称 37 个函数定义. 本轮复核: `ARCHITECTURE.md:89`, `sputilcheck.mjs:3`, `runall.mjs:368`, `brief.md:63`, `report.md:16`, `status.md:9` 六处均已改为正确口径; 全仓无残留错误表述 (仅保留的历史 `verdict.md` 与 `fix-S1.md:7` 引用旧句). 处置: 无需进一步修改, 关闭. [实测]

非阻断项处置意见:

S-2 fwlint 扫描文件数动态变化. 处置: 维持非阻断, 不修正. 本轮实测 408 文件 (与 lead 一致), 随 docs/ 与 test-manual 等新增而变 (本 r2 verdict 落盘后会再增); 以每次运行输出为准, 不在文档固化文件数. `report.md:40` 的 404 属第 1 轮运行时的历史读数, 结案引用时注明动态即可. [实测]

S-3 `logs/server.out.log` 持续增长. 处置: 维持非阻断, 不修正; 不得为对齐数字去停 PID 16420 或改日志. 事实: 该文件由既有 PID 16420 约每 30 秒写一条 `GET 200 /api/stats` 行, 第 1 轮验收期间 162922 -> 163428, 两轮之间 -> 163842, 本轮 -> 163934; 全部为轮询行, 非套件写入. 不变性判据应改为 4 个静态日志 (admin-audit / server.diag / server.err / tray) 的字节数与 mtime 不变, 加 `admin-audit.log` SHA-256 `C6E29767...A41C`. `report.md:52` 的 "server.out.log 135644" 是 T-17 员工当时读到的历史值, 现已不代表磁盘; 建议 (可选, 不阻断) 在 report 隔离段注明该文件由 PID 16420 轮询持续追加, 不写固定字节数. [实测]

S-4 T-17 MANIFEST 9 个快照不含 `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs`. 处置: 维持非阻断, 不修正. 这三份文件本次仍未改: 字节数 149237 / 20904 / 15173 与第 1 轮及 T-16 report 记录一致, mtime 2026-12-16 14:18:16-14:18:59 (+08:00) 早于 T-17 首次改动 14:37:46, 且不在本轮修正时间窗内被修改. 后续任务若需用 MANIFEST 逐字节证明 "未改文件", 应在 brief 写明快照清单范围, 或在任务前额外记录哈希; 本轮不要求回改 T-17 MANIFEST. [实测]

N-1 (非阻断观察, 管理者收尾事项) `status.md` 阶段字段未随两轮验收刷新. 现象: 第 11 行仍为 "未解决事项: 独立验收未进行", 第 15 行 "最后更新时间: 2026-12-16 14:45 +08:00", 当前状态 review. 判定: lead 所说 "status.md 同步口径" 指第 9 行口径, 与实测吻合, 不构成误述; 阶段字段属管理者收下 r2 结论后更新的收尾职责. 建议: 结案时把 `status.md` 更新为 passed 或等价终态, 未解决事项改为 "S-1 已修正并复验通过; S-2/S-3/S-4 为非阻断观察", 刷新最后更新时间. [实测]

## 3 未能验证的部分

- 本轮未复跑 `docacheck` / `synclive` / `selftest` 及其余未列套件: 仅注释, note 与文档改变, 产物与三份测试文件哈希与第 1 轮一致, 第 1 轮已实测 36/0, 120/0, 284/0; 如需可另行全量复跑. [实测范围说明]
- 浏览器整组 UI 套件 (setcheck 等) 仍未复跑, 与第 1 轮范围一致. [实测范围说明]
- 真实 8787 实例只读确认存活与监听, 未触碰其进程内状态. [实测]

## 4 结论理由

第 1 轮唯一阻断项 S-1 已完全修正: 6 处表述统一为 "36 个函数定义 + const NAME_JUNK (共 37 个迁出单元)", 全仓无残留错误计数 (保留的历史 verdict.md 与 fix-S1.md 引用除外); lead 给出的 3 个改后哈希 (`ARCHITECTURE.md` 18839 / `70093483...`, `sputilcheck.mjs` 17251 / `26F2115B...`, `runall.mjs` 47911 / `2BC4D0EA...`) 全部实测吻合; 还原测试证明 sputilcheck 与 runall 相对第 1 轮仅注释 / note 一行变化 (还原后哈希回到 `99D5F3E4...` 与 `42B474AD...`), ARCHITECTURE 相对 T-17 快照仅第 7 节一行, 均为文字口径修改; `sp-util.js`, `index.html`, `parts.json`, `PROJECT-MAP.md`, `server.js`, `selftest.js`, `tierlint.mjs`, `commentlint.mjs`, D-02 哈希全部未变; 重跑 sputilcheck 180/0 exit 0, fwlint 408 文件零全角 exit 0, runall --only=doc 6/6 exit 0, 另 partlint 3/0 exit 0, tierlint 108/0 exit 0, commentlint 5 处既有 exit 1; HEAD, config 8/8, backup 9/9, PID 存活, test-manual 干净, 原 verdict.md 未覆盖均实测确认. 剩余 S-2/S-3/S-4 与 N-1 为非阻断观察, 各自处置意见见第 2 节; 故结论为 PASS-WITH-NOTES.
