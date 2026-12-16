# T-20261216-18 验收结论

验收者: verifier-25
验收时间: 2026-12-16 15:11 +08:00
结论: RETURN

## 1 复核项结果

### (a) 文件形态与哈希 [实测]

| 项 | 声称值 | 实测值 | 判定 |
| --- | --- | --- | --- |
| public/index.html 字节 | 1324263 | 1324263 | 吻合 |
| public/index.html SHA-256 | B12FB716...C3DF0 | B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0 | 吻合 |
| CRLF / 裸 LF / 双 CR / BOM / 行数 | 21840 / 0 / 0 / 无 / 21840 | 21840 / 0 / 0 / 无 / 21840 | 吻合 |
| 快照 index 字节 / SHA | 1323913 / 2FE99E8F...FBD86 | 1323913 / 2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86, CRLF 21835 | 吻合 |
| parts.json | 18914 / C63368A3...3265F | 18914 / C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F | 吻合 |
| server.js | B8147101...4DD9 | 749145 / B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9 | 吻合 |
| PROJECT-MAP.md | 未变 | 25291 / D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114 | 吻合 |
| 快照 vs 当前 parts.json / server.js | 相同 | 逐字节相同, SHA 相同 | 吻合 |

- `SyncWiring` 全文 11 次: 实测按位置分类为代码 8 次 + 注释 3 次 (2 处注释行 8912/8913 + 1 处注释 9576); 声称 "2 注释 + 1 定义 + 8 处访问" 与之等价 (8 代码 = 1 定义 + 7 处访问; 11 = 3 注释 + 1 定义 + 7 访问). [实测]
- `const SyncWiring = {` 1 次; `SyncWiring.render` 4 次 (3 代码 + 1 注释), `SyncWiring.containers` 4 次 (全代码); `SEC_RENDER` / `SEC_CONTAINERS` 全文各 0 次 (快照中各 5 次). [实测]
- 新增文件 test/syncwiringcheck.mjs 7100 字节 SHA `0320F1A988FE03C1A5BDD0D06D698FFFFDEF9484808C5F94E0D753FE5D74056B`. [实测]

### (b) 改动面 [实测]

- `backup/rollback-T-20261216-18/public__index.html` -> `public/index.html`: 统一 diff 29 增 24 删, 5 个 hunk:
  1. 8910-8932 区: 原 2 行注释 + 原 12 行 `SEC_RENDER` 块 (含 2 行注释 + 1 行 `const` + 8 键 + 1 行 `};`) 被 5 行新注释 + `const SyncWiring = {` + `render: {` 8 键 + `},` + `containers: {` 7 键 + `},` + `};` 替换 (旧注: 原文件该块共 12 行, 对应新 18 行对象块加 5 行注释 = 23 行). [实测]
  2. `SEC_CONTAINERS` 原 6 行块删除 (其内容原样进入 `SyncWiring.containers`). [实测]
  3. 7 处引用替换逐项命中 (快照中各锚点恰 1 次): `spSyncRenderHeld` (`SyncWiring.containers[sec]`), `spSyncRenderFlush` 判空 (`SyncWiring.render[sec]`), `spSyncRenderFlush` 调用 (`SyncWiring.render[sec]()`), `spSyncRenderFocusTimeout` (`SyncWiring.containers[sec] || []`), `spSyncClearAllDirty` (`Object.values(SyncWiring.containers)`), `spSyncWatchDirty` (`Object.values(SyncWiring.containers)`), `spSyncReg` (`SyncWiring.render[sec]`). [实测]
  4. 1 处注释 9576 行 `远端失效一律走 SEC_RENDER` -> `走 SyncWiring.render`. [实测]
- 还原重建: 以快照为底按上述 4 步 (注释+render 块 + 删 containers 块 + 7 处引用 + 1 处注释) 做脚本重建, 结果 1324263 字节, SHA `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0`, 与当前 `public/index.html` 逐字节相等 (byte-identical), CRLF 21840. 改动面恰为声称内容, 无预期外改动. [实测]
- `test/runall.mjs`: 相对快照 2 行新增 (`+2`, 0 删): 一行注释 + 一行 `syncwiringcheck` 条目 (base:false). 当前 48231 字节 SHA `D56E0881EEA1F1D2EA0C10CA739795E9BBC650481166975AB3EFD3D8CC4EF496`. [实测]
- `docs/current/ARCHITECTURE.md`: 相对快照 +1 行 (第 89 行 T-18 条目), 当前 19502 字节 SHA `ECA8FB46E31F19B3BBE82BB272CF4015E789783FA9EE170A053341E3192F5BC0`, 行 119. [实测]
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 相对快照 +2 行 (第 19 行实施记录 + 第 20 行空行), 当前 56087 字节 SHA `B6B7D5B9AACD51D0DBDB8CAE2642AD505A49D82F108C299F58A67EB0CB73CECA`, 行 556. [实测]
- `test/sputilcheck.mjs`, `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs`, `test/synclive.mjs` 与快照 SHA 全部相同; `public/sp-util.js` 28736 字节 SHA `1A709A61...878D2` 与 T-17 结案记录一致. [实测]
- 按 mtime 扫描仓库 (排除 .git): T-18 快照建立时间 (06:59:21.473Z) 之后被修改/新增的文件为: backup/rollback-T-20261216-18/MANIFEST.json 与 test__synclive.mjs (同一时刻 06:59:21.473Z), public/index.html (07:00:20Z), test/syncwiringcheck.mjs (07:00:57Z), test/runall.mjs (07:00:57Z), docs/work/T-20261216-18/brief.md (07:01:08Z), docs/current/ARCHITECTURE.md 与 D-02 (07:03:15Z), task report.md 与 status.md (07:03:35Z), test-manual/diff-t18.mjs (07:03:57Z), logs/server.out.log (07:04:53Z, 运行实例轮询). 未发现预期外文件改动. [实测]

### (c) 行为等价性 [实测]

- 从当前 index.html 抽出 `const SyncWiring = {...};` 块 (586 字节, 18 行), node:vm 沙箱注入 9 个渲染函数桩求值: `ctx.SyncWiring` 生成成功. render 键序 `cache,search,play,admin,log,global,folders,users` 与声称及旧 `SEC_RENDER` 键序逐一相同; containers 键序 `cache,search,play,admin,log,folders,users` 与声称及旧 `SEC_CONTAINERS` 相同; 7 组选择器数组与声称值及旧值逐项相等. [实测]
- 从快照抽出旧 `const SEC_RENDER = {...};` 与 `const SEC_CONTAINERS = {...};` 同样求值, 与新对象逐键比较: 键集合与顺序全部相同; 8 个 render 函数的源码文本空白归一后逐键相同; 逐个调用 `render[k]()` 的调用序列新旧完全一致: cache -> [spRenderCache, spRenderThumb], search -> [spRenderSearch], play -> [spRenderPlay], admin -> [spRenderAdmin], log -> [spRenderLog], global -> [spBgChipRender], folders -> [spFoldersSyncRefresh], users -> [spRenderUsers]; 8 个函数 arity 新旧均为 0. [实测]
- 总线函数体内 `SyncWiring` 访问计数: `spSyncRenderHeld` containers 1, `spSyncRenderFlush` render 2 (判空 + 调用), `spSyncRenderFocusTimeout` containers 1, `spSyncClearAllDirty` containers 1, `spSyncWatchDirty` containers 1, `spSyncReg` render 1; 6 个函数体内 `SEC_RENDER`/`SEC_CONTAINERS` 均 0; `spSyncRenderQueue` 内 SyncWiring 0. 快照对照: 上述 7 处旧表访问计数与新访问计数一一对应 (Held 1, Flush 2, FocusTimeout 1, ClearAllDirty 1, WatchDirty 1, Reg 1). [实测]
- `spSyncReg` 默认 render 派生存量: `if (!spec.render && SyncWiring.render[sec]) spec.render = () => spSyncRenderQueue(spec);` (第 9508 行). [实测]
- 全文件 `SyncWiring` 共 11 次 (与声称 11 一致), 其中注释 3 处 (8912, 8913, 9576), 代码 8 处 (8915 定义 + 7 处访问); 声称 "2 处注释 + 1 定义 + 8 处访问" 是把 9576 计入访问, 数值总和 11 与实测相同, 分类口径不同, 不影响事实. [实测]

### (d) 语法与结构 [实测]

- `analyze(html)`: fns 675, rounds 8. `parts.json`: funcs 675, counts `{home:74,set:328,both:273}` 与声明字段一致. [实测]
- 主脚本 (1258276 字节) `new vm.Script()` 编译通过; `node --check server.js` exit 0. [实测]

### (e) 复跑测试 [实测]

| # | 命令 | 结果 | exit |
| --- | --- | --- | --- |
| 1 | node test/syncwiringcheck.mjs | 通过 40 / 失败 0 | 0 |
| 2 | node test/sputilcheck.mjs | 通过 180 / 失败 0 | 0 |
| 3 | node test/partlint.mjs | 3 项通过 / 0 违规 (675 函数, 74/328/273; 顶层 let 122) | 0 |
| 4 | node test/tierlint.mjs | 108 通过 / 0 失败 | 0 |
| 5 | node test/fwlint.mjs | 414 文件零全角 (动态, 随文档) | 0 |
| 6 | node test/commentlint.mjs | 扫描 114 文件, 违规 5 处 (全既有: index.html 12129 / 12618, measure-q1.mjs 2 处, setcheck.mjs 4361) | 1 (既定) |
| 7 | node test/runall.mjs --only=doc | SUMMARY 6/6 通过 | 0 |
| 8 | node test/themelint.mjs | 10 项一致 | 0 |
| 9 | node test/versionlint.mjs | 1.10.1 两处一致 | 0 |
| 10 | node test/docacheck.mjs | 通过 36 / 失败 0 | 0 |
| 11 | node test/synclive.mjs | 通过 120 / 失败 0 | 0 |
| 12 | node test/selftest.js | 284 PASS / 0 FAIL | 0 |

全部与预期一致. [实测]

### (f) 隔离与不越界 [实测]

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit. [实测]
- 真实 `logs/` 静态四文件: admin-audit.log 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` (mtime 02:06:59 未变), server.diag.log 175266 (mtime 2026-12-15 10:11:02), server.err.log 0, tray.log 131897 (mtime 13:49:57); 验收全程测试前后字节数与 mtime 不变. server.out.log 测试前 164900 字节 (mtime 15:04:53), 测试后仍 164900 未变, 由既有 PID 16420 轮询增长, 记录不判失败. [实测]
- `config/` 8 文件字节数, SHA-256, mtime 与 T-18 MANIFEST 8/8 一致. [实测]
- `backup/rollback-T-20261216-18/` 12 个快照文件 12/12 字节数与 SHA 与 MANIFEST 一致; MANIFEST.json 本身 4128 字节. [实测]
- PID 10724 (node.exe, server.js, 创建 2026-12-15 10:08:33) 与 PID 16420 (node.exe, service-host.mjs, 创建 2026-12-15 02:07:06) 存活, 未触碰. [实测]
- `test-manual/` 残留: 存在 `test-manual/diff-t18.mjs` (1097 字节, 创建/修改时间 2026-12-16 15:03:57, SHA `4D69F5F62886B2D494FFCDCFD9FD85C281508745E1228109FA9E8964A497217B`), 内容为 T-18 快照 vs 当前 index.html 的 diff 摘要脚本, 首行注释 "临时核对: T-18 快照 vs 当前 index.html 的统一 diff 摘要. 跑完即删."; 15:03:57 至 15:10:38 多次查看仍存在, 不在 .gitignore 外的 git 跟踪中 (test-manual/ 被 .gitignore 第 36 行忽略). 见 S-1. [实测]
- 本次验收只写了 `docs/work/T-20261216-18/verdict.md`; 临时脚本全部在 `%TEMP%\v25\`, 未写入仓库; 未执行 git add/commit/push/checkout/stash/restore; 未杀或重启 PID; 未改 config/ 或写 logs/. [实测]

## 2 发现的问题

S-1 (阻断) `test-manual/diff-t18.mjs` 为 T-18 临时脚本残留, 与报告 "本轮临时脚本已删" 不符.
- 现象: `[实测]` `test-manual/diff-t18.mjs` 存在, 1097 字节, 创建/最后修改 2026-12-16 15:03:57 (+08:00), 内容为 T-18 快照 vs 当前 `public/index.html` 的 diff 摘要脚本, 首行自述 "跑完即删". 报告 mtime 为 15:03:35, 其第 56 行写 "`test-manual/` 本轮临时脚本已删". 文件在报告落盘后约 22 秒出现, 创建者未核实 (可能为员工收尾后补跑或 lead 或其他 agent 的临时检查); 但验收时点该 T-18 临时脚本确实留在仓库 `test-manual/` 中, 任务包验收标准 5 "test-manual/ 无 T-18 临时脚本残留" 不成立, 且报告第 56 行 "本轮临时脚本已删" 在验收时点与磁盘事实不符.
- 影响: 任务包与任务报告对隔离状态的声明与验收时点磁盘事实不一致; 残留脚本位于被 .gitignore 第 36 行忽略的 `test-manual/` 下, 不会进入 git 变更, 但违反 "结案前临时脚本删除" 约定, 并使后续验收者或管理者误判 T-18 隔离状态.
- 建议: 删除 `test-manual/diff-t18.mjs` (不属于产品交付物, 内容自证为 T-18 临时脚本) 后重交; 同时由报告出具方在 report.md 第 56 行如实说明 (若文件确为报告后新增, 则说明来源与删除状态). 处置后只需复核该文件已删除, 无需重跑测试.

## 3 未能验证的部分

- 未重放员工原始编辑脚本 (T-18 过程中的 `test-manual/` 脚本已不在或未提供), 但已用独立重建从快照逐字节生成当前 index.html, 改动面结论等价于直接比对. [实测]
- 浏览器整组 UI 套件 (setcheck 等) 未复跑, 与任务范围一致. [实测范围说明]
- 8787 真实实例只读确认 PID 存活, 未读取其进程内状态. [实测]

## 4 结论理由

(a) 文件形态与哈希: `public/index.html` 1324263 字节 SHA `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0` CRLF 21840 / 裸 LF 0 / 双 CR 0 / 无 BOM / 行 21840 全部吻合; 快照 1323913 字节 SHA `2FE99E8F...FBD86` CRLF 21835; `parts.json` 与 `server.js` 与快照相同且 SHA 吻合; `SyncWiring` 11 次 (代码 8 + 注释 3), `const SyncWiring = {` 1 次, 旧标识符各 0 次. (b) 改动面: 独立重建逐字节等于当前文件, 差异仅为定义块合并 (旧 12 行 + 6 行 -> 新 23 行块), 7 处引用与 1 处注释; `test/runall.mjs` +2 行, ARCHITECTURE +1 行, D-02 +2 行; 其它测试文件与快照 SHA 全部相同, 无预期外改动. (c) vm 对拍: render 8 键与 containers 7 键新旧同名同序同值, 8 个渲染委托调用序列新旧完全一致, 6 个总线函数体内访问次数 1/2/1/1/1/1 与位置正确, `spSyncReg` 派生逻辑逐字正确. (d) `analyze()` 675 函数 / 8 轮 / 74-328-273, 主脚本编译通过, `node --check server.js` 通过. (e) 12 支套件全部按预期通过, 唯一 exit 1 为 commentlint 既定的 5 处存量. (f) HEAD/config/backup/PID/静态日志全部吻合.

唯一阻断项 S-1: 验收时点磁盘上存在 T-18 临时脚本残留 `test-manual/diff-t18.mjs` (1097 字节, 15:03:57, 首行注明 "跑完即删"), 与 `report.md:56` "本轮临时脚本已删" 及任务包验收标准 5 不符. 依据判定尺度 "(a)-(f) 任一项不符或改动面预期外改动即 RETURN", 该残留属隔离项声称值与实测值不符, 故结论 RETURN. 该残留不涉及产品代码, 删除后核对无残留即可, 其余 (a)-(e) 结论可沿用.
