# T-20261216-17 验收结论

验收者: verifier-24
验收时间: 2026-12-16 14:52 +08:00
结论: RETURN

## 1 复核项结果

### (a) 文件形态与哈希

- 声称值: `public/sp-util.js` 28736 字节, LF 529 行, CRLF 0, 无 BOM, SHA-256 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`; 含 37 个函数定义 + `const NAME_JUNK`; 不含标识符 SP/document/window/fetch/localStorage/sessionStorage/location/history. `public/index.html` 1323913 字节, SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86`, CRLF 21835 / 裸 LF 0 / 双 CR 0 / 无 BOM, 行数 21835; 不再定义 30 个函数. `public/parts.json` 18914 字节, SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`, 675 个函数 (home 74 / set 328 / both 273), 8 轮. `PROJECT-MAP.md` 25291 字节, SHA-256 `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`. `test/sputilcheck.mjs` 17209 字节, SHA-256 `99D5F3E41746354DDACD90E01AF91F9C757D4871A4AE5C7F5CDBE79889EEF0D1`. 基线: `public/index.html` 1342619 字节 SHA `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C` CRLF 22183; `public/sp-util.js` 10148 字节 SHA `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4` LF 173; `public/parts.json` 19677 字节 SHA `F9515FC4F71D411908D609B4AE8C4139F7084D094C94D8B301EED1A4D988BFA0` (705, 74/349/282).
- 实测值: `public/sp-util.js` 28736 字节, SHA-256 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`, CR 0 / LF 529 / CRLF 0, 无 BOM; 函数定义 36 个 (第 1 片 6 个 + 第 2 片 30 个), 另有 `const NAME_JUNK = new Set([`) 1 个; `tokenize` 后 8 个禁用标识符的 id token 均为 0. `public/index.html` 1323913 字节, SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86`, CRLF 21835 / 裸 LF 0 / 双 CR 0 / 无 BOM, 21835 个换行行; 30 个函数名在 index.html 中无任何 `function <name>(` 定义, 也无 `NAME_JUNK`; `<script src="/sp-util.js"></script>` 出现 1 次 (偏移 48964), 位于主脚本 `<script>` (偏移 49001) 之前. `public/parts.json` 18914 字节, SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`, 675 条, counts 74/328/273, 与 `buildManifest(analyze(current))` 序列化结果逐字节相等. `PROJECT-MAP.md` 25291 字节, SHA `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`. `test/sputilcheck.mjs` 17209 字节, SHA `99D5F3E41746354DDACD90E01AF91F9C757D4871A4AE5C7F5CDBE79889EEF0D1`. 基线三项: index 1342619 字节 SHA `E665CA71...563E2C` CRLF 22183, util 10148 字节 SHA `4EB33CB1...ACC4` LF 173, parts 19677 字节 SHA `F9515FC4...988BFA0` 705 条 counts 74/349/282, 全部一致.
- 判定: 字节数, 行尾, BOM, SHA-256, index 删除, parts 计数均为 吻合; **声称的 "37 个函数定义" 与实测 36 个不符**: 37 是迁出单元总数 (6 函数 + `NAME_JUNK` + 30 函数), 不是函数定义数. 按判定尺度记 S-1.
- 证据强度: [实测]

### (b) 基线可信性与改动面重建

- 声称值: T-17 快照在改动落盘后重建; 由 T-16 快照按 T-16 规则重建 index 并校验已知 SHA, 由当前 util 反向剔除第 2 片追加重建 T-16 util 并校验已知 SHA; 当前 index 可由 T-17 快照按 T-17 规则逐字节重建; 当前 util 与快照 util 差异仅为文件头说明替换与末尾追加; 无第二种改动.
- 实测值 (步骤 1): 核对 `backup/rollback-T-20261216-16/public__index.html` 为 1352419 字节, SHA `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`, CRLF 22348. 从该文件删除原闭区间 4437-4483 (47 行) / 6017-6034 (18 行) / 6046-6071 (26 行) / 16181-16204 (24 行) / 16828-16878 (51 行), 共 166 行, 并在原第 857 行 `<script>` 前插入 `<script src="/sp-util.js"></script>` (CRLF 行尾), 重建结果 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, 与 `backup/rollback-T-20261216-17/public__index.html` `Buffer.compare` 相等 (0). T-17 快照 index 基线可信.
- 实测值 (步骤 2): 以 T-17 快照 index (`E665CA71...563E2C`) 为输入, 用带偏移的 JS 词法扫描器逐个定位 30 个函数的 `function <name>(` 行与配对 `}` 行, 再按规则向上纳入紧邻的 `/** ... */` 文档注释; `fmtSize`/`fmtTime`/`fmtDur` 一组从第 1008 行 `/* ---- formatting */` 到第 1027 行, `spUnitShow`/`spUnitMinutes` 一组从共用前置注释第 18220 行到第 18236 行 (含两函数间的单行文档注释); 块前一行与块后一行均为空时多删块后空行 (27 段中有 22 段触发, 涉及 parentOf / fileExt / spBgChipPick / spSearchCfgPick / spSridxPick / spEverythingPick / spAdmPick / spThumbPick / spUsersText / spSize / spSkeletonHtml / spUsersShort / spTagKind / spWhoExc / spAutoOn / spCacheSource / spFfmpegSource / spJobLine / spFollowBtn / spPermsOf / spUaLabel / spUnitShow+spUnitMinutes). 共 27 个删除区间, 删除 348 行; 重建结果 1323913 字节, SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86`, 与当前 `public/index.html` 逐字节相等 (`Buffer.compare` = 0), 无任何差异. 27 个区间数与报告一致.
- 实测值 (步骤 3): T-17 快照 `public__sp-util.js` 为 10148 字节, SHA `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4`, 与 T-16 定稿 util 基线相同. 快照 util 与当前 util 逐行比对: 第 1-3 行相同; 快照第 4 行 (commonNamePrefix ... spMoreIcon.) 在当前展开为第 4-5 行 (第 1 片标注 + 第 2 片说明); 快照第 6 行至文件尾 (含末尾空元素, 共 169 个切分元素) 与当前第 7 行起完全相同; 第 2 片追加区从当前第 175 行空行开始, 第 176 行为 `/* ---- 第 2 片 (T-20261216-17): 以下函数自 public/index.html 原样迁出, 行为不变 ---- */`, 其后 27 个块以单个空行分隔; 用快照 index 切出的块按此结构拼出的追加区与当前 util 追加区逐字符相等. 30/30 个函数块 (函数声明行到配对 `}` 行) 在快照 index 与当前 util 中逐字一致 (仅 CRLF -> LF, 对比前对快照做 CRLF -> LF 归一); 包含注释的 27/27 个整块也逐字存在, 每个块在当前 util 中出现 1 次. 30 个函数名在当前 index.html 中 0 个定义. 结论: 30/30 命中, 追加区无额外改动.
- 实测值 (步骤 4): `server.js` 749145 字节 SHA `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`, 与 T-17 MANIFEST 的 `server.js` 快照逐字节相等, 本任务未改. `test/selftest.js` (149237 字节, SHA `73653D6D5E13E45339F8C4C3E4933123B450375795EBA141AE963E9110A0AAA1`), `test/tierlint.mjs` (20904 字节, SHA `2BCB50757566D733E39D6263E069CADFB3F2EBF13CAF13DCBEA59FCD28A1CDC4`), `test/commentlint.mjs` (15173 字节, SHA `75AE84ADD829EF1F34ACB6F5A2A163191BFD0A16DD7D83B4D95F48BEAC64A99C`) 三者的字节数与 T-16 report 记录的定稿大小相同, mtime 为 2026-12-16 14:18:16-14:18:59, 早于 T-17 首次改动 (index.html mtime 14:37:46), 判定 T-17 未改; 注: 这三个文件不在 T-17 MANIFEST 的 9 个快照条目中, 无法按 MANIFEST 哈希对账, 见 S-4. 另核对 `test/runall.mjs` 与快照 diff 仅 1 行 (第 368 行 note 改为 T-17 文案); `docs/current/ARCHITECTURE.md` 与快照 diff 仅第 7 节新增 T-17 1 行; D-02 与快照 diff 仅头部新增 T-17 实施记录 1 行加 1 空行. 没有发现第二种改动.
- 判定: 重建 byte-equal, 无第二种改动, 30/30 逐字命中; 声称完全吻合 (37 -> 36 的计数问题见 (a) 与 S-1).
- 证据强度: [实测]

### (c) 行为等价性

- 声称值: 迁移前后 30 个函数输出等价; 144 组输入 0 差异; 新 util 含 30 个函数输出序列 SHA-256 基线.
- 实测值: 在 `node:vm` 中分别装载旧实现 (从 T-17 快照 index 切出 30 个函数声明行到配对 `}` 行) 与新实现 (当前 `public/sp-util.js`), 沙箱内注入 Math / Date / Set / String / Number / Array / JSON / RegExp / console / Object / Map / isFinite, 并将 Date.now 与无参 new Date() 固定为 2026-12-16 14:00 (本地时区) 以便时间类函数可复现. 对 30 个函数共 238 次调用 (每函数 4-14 组) 逐一比较 `JSON.stringify` 输出 (抛错时比较 ERR:消息), 覆盖 0 / 负数 / undefined / null / 空串 / 中文名 / UA 字符串 / 权限名单三态 / pick 空对象与 null / 数组参数展开 (spUsersText, spJobLine, spFollowBtn, spWhoExc 均用 `fn(...args)` 调用). 结果: 238 组全部相等, 差异 0; 30 个函数的旧/新输出序列 SHA-256 全部相同.
- 另独立复核测试内嵌基线: 从 `test/sputilcheck.mjs` 提取 P2_CASES 与 P2_SHA, 用 T-17 快照旧实现计算 30 个函数的 144 组输出 (每函数 2-9 组) 的 SHA-256, 30/30 与内嵌 P2_SHA 命中; 即 144 组基线确由迁移前实现算出且可复现.
- 判定: 吻合, 未发现行为差异或行为改变.
- 证据强度: [实测]

### (d) 语法与结构

- 声称值: `node --check server.js` 通过; `analyze()` 675 / 8 轮 / home 74 / set 328 / both 273; 主脚本 `vm.Script` 编译通过; `parts.json` 675 条且不含 30 个新迁函数名; util id token 不含 8 个禁用标识符.
- 实测值: `node --check server.js` 退出 0. 以当前 index.html 调用 `tools/dev/parts.mjs` 的 `analyze()`: fns 675, rounds 8, counts `{"home":74,"set":328,"both":273}`; 对快照 index 调用: fns 705, rounds 8, counts `{"home":74,"set":349,"both":282}`. 675 个名字中 30 个新迁函数 0 个, `NAME_JUNK` 也不在; `parts.json` 也都不含. 主脚本经 `new vm.Script(...)` 编译通过, util 经 vm.Script 编译通过. `tokenize(current sp-util.js)` 的 id token 对 SP / document / window / fetch / localStorage / sessionStorage / location / history 计数均为 0 (注释内无这些词的代码标识符; 文件头含 "SP" 字样仅在注释). 结构: `sp-util.js` 共 36 个顶层函数定义 (逐个数出: prettyName, commonNamePrefix, extSubLabels, spCacheAgo, spFsBar, spMoreIcon, fmtSize, fmtTime, fmtDur, parentOf, truncMid, fileExt, unsupWhat, audioBitrateText, spBgChipPick, spSearchCfgPick, spSridxPick, spEverythingPick, spAdmPick, spThumbPick, spUsersText, spSize, spSkeletonHtml, spUsersShort, spTagKind, spWhoExc, spAutoOn, spCacheSource, spFfmpegSource, spJobLine, spFollowBtn, spPermsOf, spUaLabel, spWhen, spUnitShow, spUnitMinutes) + `const NAME_JUNK` 1 个; 无 async function, 无顶层箭头函数.
- 判定: 语法, 结构, 纯度吻合; 声称的 37 个函数定义与实测 36 个不符, 见 S-1.
- 证据强度: [实测]

### (e) 复跑测试

- 声称值: sputilcheck 180/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有违规 (exit 1 为既定行为), doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0.
- 实测值 (逐条运行, 记录退出码):
  - `node test/sputilcheck.mjs`: 通过 180 条 / 失败 0 条, exit 0.
  - `node test/partlint.mjs`: 3 项通过 / 0 处违规 (675 函数, home 74 / set 328 / both 273), exit 0.
  - `node test/tierlint.mjs`: 108 通过 / 0 失败, exit 0.
  - `node test/fwlint.mjs`: 406 文件, 零全角, exit 0 (报告记 404 文件; 文件数随文档新增而变, 见 S-2).
  - `node test/commentlint.mjs`: exit 1 (既定行为), 扫描 113 个文件, 违规 5 处, 全部为既有基线: public/index.html:12124 (`·`), public/index.html:12613 (`·`), test/measure-q1.mjs:1 两处, test/setcheck.mjs:4361 (`·`); public/sp-util.js 0 处; 相对 T-16 verdict 的两处 index.html 行号 12297 / 12836 因删除 30 个函数而前移到 12124 / 12613, 内容仍是同一批 5 处.
  - `node test/runall.mjs --only=doc`: exit 0, SUMMARY 6/6 通过.
  - `node test/themelint.mjs`: 10 项一致, exit 0.
  - `node test/versionlint.mjs`: 1.10.1 两处定义一致, exit 0.
  - `node test/docacheck.mjs`: 通过 36 条 / 失败 0 条, exit 0.
  - `node test/synclive.mjs`: 通过 120 / 失败 0, exit 0 (自起 8796 与 Chrome, 未碰 8787).
  - `node test/selftest.js`: 284 PASS / 0 FAIL, exit 0 (桩服务与 Chrome).
- 运行前后真实 `logs/` 对比: `admin-audit.log` 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 前后字节数与 mtime 不变; `server.diag.log` 175266, `server.err.log` 0, `tray.log` 131897, 三者前后字节数与 mtime 也不变; `server.out.log` 由 162922 字节增至 163428 字节 (+506), mtime 由 2026-12-16T06:43:22.965Z 变为 06:48:53.037Z, 新增尾部内容仅为每 30 秒一条的 `GET 200 /api/stats 0ms` 行 (来自既有 PID 16420 的轮询), 不是测试写入, 见 S-3.
- 判定: 11 支套件结果与声称口径一致; 除 fwlint 文件数动态差异 (S-2) 与 server.out.log 既有轮询增长 (S-3) 外, 无失败.
- 证据强度: [实测]

### (f) 隔离与不越界

- 声称值: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit; git status 中 index / sp-util / parts / PROJECT-MAP / sputilcheck / runall / 两份 docs 为改动; 真实 logs 未变; config 8 文件与 T-17 MANIFEST 基线一致; PID 10724 与 16420 存活; test-manual 无 T-17 临时脚本残留; backup/rollback-T-20261216-17 9 文件哈希与 MANIFEST 一致.
- 实测值:
  - `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git log -1` 为同一提交 (2026-12-15 10:05:00 +0800), 无新 commit. `git status --porcelain` 中与本任务相关: M PROJECT-MAP.md, M public/index.html, M public/parts.json, M test/runall.mjs; ?? public/sp-util.js, ?? test/sputilcheck.mjs, ?? docs/ (整个 docs 目录本就未跟踪, 含 docs/work/T-20261216-17/); server.js / test/selftest.js / test/tierlint.mjs / test/commentlint.mjs 显示 M 属前序任务遗留, 本任务期间 mtime 与内容未变. 其余大量 M 为既有脏树.
  - `config/` 8 个文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 的字节数, SHA-256, mtime 与 T-17 MANIFEST 基线逐项相等, 8/8 一致; 目录内无其他文件.
  - PID 10724 (node.exe, 创建时间 2026-12-15 10:08:33) 与 PID 16420 (node.exe, 创建时间 2026-12-15 02:07:06) 全程存活, 创建时间未变, 未杀未重启; 8787 仅由 PID 10724 监听; synclive 的 8796 已释放.
  - `test-manual/` 下无 2026-12-16 14:40 之后新增或修改的文件, 无 T-17 临时脚本残留; 本次验收临时脚本与产物均在系统临时目录 `%TEMP%\v24\`, 未写入仓库.
  - `backup/rollback-T-20261216-17/` 中 MANIFEST.json 列出的 9 个快照文件 (public__index.html, public__sp-util.js, public__parts.json, PROJECT-MAP.md, test__sputilcheck.mjs, test__runall.mjs, server.js, docs__current__ARCHITECTURE.md, docs__decisions__D-20261216-02-frontend-state-ownership.md) 字节数与 SHA-256 逐项与 MANIFEST 一致 (9/9), MANIFEST 本身及快照目录存在. T-17 MANIFEST 有 9 个 files 条目与 8 个 config 条目, 与声称相符.
  - 真实 logs 四个静态文件不变, `admin-audit.log` SHA 命中给定值; `server.out.log` 增长来源见 S-3.
- 判定: 隔离与不越界全部吻合 (附带日志增长说明 S-3, MANIFEST 未含三份测试文件说明 S-4).
- 证据强度: [实测] (三份测试文件未改的另一半依据 mtime 与 T-16 report 字节数, 属 [实测] 字节 + [推断] 未改)

## 2 发现的问题

S-1 (阻断项, 声称值不符) 函数定义个数声称 37, 实测 36. 现象: 声称数据与报告写明 `public/sp-util.js` "含 37 个函数定义 + const NAME_JUNK" / "现共 37 个函数定义 + const NAME_JUNK"; 实际 `^function ` 行计数 36, 词法扫描顶层 function 声明 36, `function` 关键字全文出现 36 次 (6 个第 1 片函数 + 30 个第 2 片函数), 没有任何第 37 个函数定义; 第 37 个迁出单元是 `const NAME_JUNK = new Set([...])`, 不是函数. 同一口径错误也写入当前契约与测试注释: `docs/current/ARCHITECTURE.md:89` ("sp-util.js 现含 37 个函数与 NAME_JUNK"), `test/sputilcheck.mjs:3` 头注释 ("迁出的 37 个函数 (第 1 片 6 函数 + NAME_JUNK; 第 2 片 30 个纯变换)"), `test/runall.mjs:368` note ("37 函数迁出 (第 1 片 7 单元 + 第 2 片 30 个)"), 以及任务包 `docs/work/T-20261216-17/brief.md:63` 验收标准本身 ("37 个函数定义 (第 1 片 6 + 第 2 片 30) 与 NAME_JUNK", 括号内 6+30=36). 影响: 产品代码, 哈希, 行为, 测试断言均不受影响, 但验收声称值, 当前架构契约与测试说明带有错误计数. 建议: 将上述文字改为 "36 个函数定义 (第 1 片 6 个 + 第 2 片 30 个) + const NAME_JUNK (共 37 个迁出单元)"; 任务包由管理者同步修正; 修改测试注释后重算 `test/sputilcheck.mjs` 的字节数/SHA 并同步 report, 重跑 fwlint 与 doc 组后复验. (按判定尺度 "任何一项声称值与实测值不符 ... 结论必须是 RETURN", 本项阻断.) [实测]

S-2 (非阻断) fwlint 扫描文件数动态变化. 现象: 报告记 404 文件, 本次实测 406 文件, 两次均 exit 0 且零全角; 差异来自 docs/ 下新增文件 (含本 verdict 写入后会再变). 影响: 无, 仅扫描计数随文档树变化. 建议: 以当次输出为准, 不在文档固化文件数. [实测]

S-3 (非阻断, 既有运行行为) `logs/server.out.log` 在验收期间增长. 现象: 运行 11 支套件前后由 162922 字节增至 163428 字节 (+506), mtime 由 06:43:22Z 变为 06:48:53Z; 新增尾部行全部是 `GET 200 /api/stats 0ms` (约每 30 秒一条, 对应既有 PID 16420 的轮询), 未见测试相关请求行. 其余 4 个日志 (admin-audit / server.diag / server.err / tray) 字节数与 mtime 前后不变, `admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 命中. 影响: 日志长度与 mtime 的 "5 个文件全不变" 无法字面成立, 但增长不是套件写入也不是本任务改动. 建议: 后续验收以 4 个静态日志 + admin-audit SHA 为不变判据, 对 server.out.log 观察其增量内容来源. [实测]

S-4 (非阻断观察) T-17 MANIFEST 的 9 个 files 条目不含 `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs`; 四份 "本任务未改" 文件中只有 `server.js` 在 MANIFEST 里有快照可逐字节对账. 现象: 复核时这三份文件只能靠当前字节数 (149237 / 20904 / 15173) 与 T-16 report 记录一致, 加上 mtime 14:18:16-14:18:59 早于 T-17 改动 (14:37:46+) 判定未改, 不能引用 T-17 MANIFEST 基线哈希. 影响: 证据强度略低于 "与 MANIFEST 快照哈希相同", 不改变未改结论. 建议: 下一任务快照清单如含 "未改文件", 将对应快照一并纳入 MANIFEST, 或在任务包中说明清单仅含 T-16 定稿可逆重建文件. [实测] + [推断] (三份文件未改)

## 3 未能验证的部分

- 未复跑完整浏览器 UI 组 (setcheck / gracetailcheck / admui 等): 任务包检查清单仅列 11 支, 本次按清单执行; 函数级等价由 238 组 vm 对拍与内嵌 144 组 SHA 基线钉住, 端到端已由 synclive 120/0 与 selftest 284/0 两支真实 Chrome 套件覆盖. [实测范围说明]
- 报告选型段的纯度复算数字 (口径 A 320, 口径 B 219, function-only 闭包干净 143) 未独立复算, 因为 (a)-(f) 复核项不要求重做闭包纯度审计, 且 30 个迁出函数的等价性与纯度已由对拍与 token 检查覆盖. 该数字仅作 [文档] 转述, 未作事实确认.
- `PROJECT-MAP.md` 未重跑 `tools/dev/gen-map.mjs`: 重生成会写仓库文件, 只读约束下只核对其当前字节数与 SHA-256 命中声称值, 以及文件 diff 属生成索引变化; 生成器输出的逐字节可复现性未独立重算.
- 真实运行实例 8787 仅确认 PID 10724 存活并监听, 未触碰其进程内状态或重启; 只读边界遵守. [实测]
- T-17 快照中除 index.html 与 sp-util.js 外 7 个文件无法像 index/util 那样从 T-16 更早快照独立重建: parts.json / PROJECT-MAP.md / server.js / 两份 docs 的 T-16 定稿值可与 T-16 report 与 T-16 MANIFEST 交叉核对 (parts SHA `F9515FC4...`, PROJECT-MAP 25742, server.js `B81471...`, D-02 `31591C25...`), sputilcheck 与 runall 的 T-16 定稿值未在 T-16 report 中找到独立哈希, 只据其内容仅混有 T-16 注释与字节数变化接受. [实测] + [推断]

## 4 结论理由

(a)-(f) 全部复核完成: 哈希/字节/行尾/BOM 逐项复算, 从 T-16 快照按 T-16 规则重建出 T-16 定稿 index (`E665CA71...`) 并确认等于 T-17 快照; 从 T-17 快照按 T-17 规则删除 27 段 348 行重建结果与当前 index 逐字节相等; 30/30 函数块逐字命中, 追加区由快照块精确重构; 238 组 vm 新旧对拍 0 差异, 内嵌 144 组 SHA 基线由旧实现 30/30 命中; analyze() 675 / 8 轮 / 74-328-273, parts.json 与重算一致, 主脚本编译通过, 8 个禁用标识符 id token 为 0; 11 支套件结果与声称一致; HEAD, config 8/8, PID 存活, test-manual, MANIFEST 9/9 均吻合. 然而声称数据中的 "37 个函数定义 + const NAME_JUNK" 与实测不符: 实际为 36 个函数定义 + const NAME_JUNK (37 是迁出单元总数), 同一错误还出现在当前契约 ARCHITECTURE.md 第 7 节与两份测试的注释/note 中. 按任务给出的判定尺度, 任何一项声称值与实测值不符必须 RETURN; 因此结论为 RETURN. 该问题仅为计数口径与文档/注释措辞, 不涉及代码逻辑, 哈希, 行为或测试断言; 按 S-1 建议改正文案并重算 `test/sputilcheck.mjs` 哈希后即可快速复验. [实测]
