# T-20261216-25 独立验收结论

任务编号: T-20261216-25

验收者: verifier-32

验收日期: 2026-12-16

结论: PASS-WITH-NOTES

[实测] 全部验收标准通过, 无阻断项. 下列记录中仅有一条非阻断的员工报告表述偏差与若干观察项, 见第 (g) 节.

---

## (a) 形态与哈希 [实测]

环境: 工作目录 E:\LanShelf, Node v26.15.0, Windows PowerShell. 独立计算当前文件的字节数与 SHA-256, 并解析 `backup/rollback-T-20261216-25/MANIFEST.json` 逐项对拍快照.

| 文件 | 字节 | SHA-256 | 与报告 |
| --- | --- | --- | --- |
| `public/index.html` | 1310698 | `4AC6546D8BA9533535DD8F09B14F2B26D4D7D13B76F1221C2EEE75DC5630DAC6` | 一致 |
| `public/parts.json` | 18458 | `926047CF45B4843966733BAAF83FAD5AACAF0D57594218566D302E311E320674` | 一致 |
| `PROJECT-MAP.md` | 25041 | `1E7266B5FEA74980F116D7C0B01E7B459B273AA2BB6451EB77996CA859DA5EFA` | 一致 |
| `test/sputilcheck.mjs` | 34427 | `06136190223335D943B91D64681C887F19A89DCC3E74EDFBEB968300288979CB` | 一致 |
| `test/syncgatecheck.mjs` | 8276 | `90B245D750956D3013675C24C276F6E35261F37CEF25CE2D92E1DE57B46C3055` | 一致 |
| `test/syncwiringcheck.mjs` | 7100 | `CDA15B9FC60835257EF5A84FE9C328889DBF657E18A9195EAE532D82CD12B8B9` | 一致 |
| `test/syncaliascheck.mjs` | 9137 | `10FA51FFE79AE2B06E4CEF44C084002B51C04BC0B42A99EE3C34201C63975369` | 一致 |
| `test/runall.mjs` | 48167 | `03E60FAD96C2CB93B54E56D88A7E1C29DAF18DEF1E38E4AE0080098E1C503EFF` | 一致 |
| `test/selftest.js` | 149234 | `D59DCD43CA165A2A4EC33CD87D820A2EC5AA42EFF2B26D413132CCBE44E2F890` | 一致 |
| `test/sbbarleak.mjs` | 8067 | `76ED945C87673E82BADE7FA33915346A8C61599AF06097A3DE0DEE68189B4383` | 一致 |
| `README.md` | 25597 | `2651AAF49E97C23A754766F3D7C01F28EE6DDC2B3E5B91606725EDC444FE394C` | 一致 |
| `docs/current/ARCHITECTURE.md` | 29123 | `32A63ABCB47A652BDA0D339033A23CF75596EB681640ED93C983FBF72DBAC1F9` | 一致 |
| `docs/current/CONFLICTS.md` | 26414 | `0D431138297A795394BB947BD37C1A61B6C026FD13DDE16A4A96AD3E510E4811` | 一致 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 18048 | `8B470A2DA7867E01C4A6E4B62064C23AAC4CD3CAD17C1AF6A960BAF9A5157A45` | 一致 |
| `server.js` | 748735 | `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82` | 一致, 与快照逐字节相同 |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | 一致, 与快照逐字节相同 |

- `public/index.html` 行尾: CRLF 21627, 裸 LF 0, 双 CR 0, 无 BOM, 行数 21627 (按 CRLF 计数). 基线快照为 CRLF 21644 / 裸 LF 0 / 无 BOM / 21644 行. [实测]
- MANIFEST 自洽: task=T-20261216-25, head=`31a868ac8de8fe072814944dac3ad7edd1f47d76`, files 16 项; 16 个快照文件全部存在, 字节数与 SHA-256 与 MANIFEST 逐项一致, 目录内无多余文件 (仅 16 快照 + MANIFEST.json), 文件名均为路径中 `/` 与 `\` 换 `__`. [实测]
- MANIFEST config 8 项: 8/8 字节, SHA-256 与 mtime 全部一致; 磁盘 `config/` 恰为 8 个文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json), 无多项无缺项. [实测]
- `server.js` 与 `public/sp-util.js` 当前内容与快照逐字节相等 (Buffer.equals true). [实测]
- HEAD 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit. [实测]

## (b) 改动面 [实测]

对 `public/index.html` 以 `git diff --no-index -U0` (快照 vs 当前) 与自写行级 LCS 脚本双向核对, 共 11 个 hunk, numstat 为 5 行新增 / 22 行删除, 净 -17 行; 行账目完全闭合:

| 改动 | 快照行 | 删行 | 增行 |
| --- | --- | --- | --- |
| 删 `let bgPollTimer = 0;` | 3328 | 1 | 0 |
| 改 `"刚起过任务"` 保护窗口注释, 指向 bgchip spec 的 gate 读 `jobsExpectUntil` | 3330 | 1 | 1 |
| 删 `scheduleBgPoll` 头注释 + 函数体 4 行 + 尾空行 | 3454-3459 (实际 3454-3458 + 3459 空行) | 6 | 0 |
| 删 `pollBgJobs` 内 `if (bgPollTimer) { ... }` | 3461 | 1 | 0 |
| 删 `refreshJobsNow` 内 `if (bgPollTimer) { ... }` | 3466 | 1 | 0 |
| 改 5260 附近 `(见 scheduleBgPoll)` 注释为 `(现由 bgchip spec 轮询)` | 5260 | 1 | 1 |
| 改 `三个入口:` 为 `两个入口:` | 16340 | 1 | 1 |
| 删注释块中 `spBarDetach(pre)` 一行 | 16343 | 1 | 0 |
| 删 `spBarDetach` 注释 + 函数体 4 行 + 尾空行 | 16462-16467 | 6 | 0 |
| 17942/17943 两行旧注释合并为一行 | 17942-17943 | 2 | 1 |
| 条件 `if (b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow')` 收敛为 `if (b.dataset['a'] === 'au-follow')` | 17947 | 1 | 1 |
| 合计 | - | 22 | 5 |

- 净删行数: 22 - 5 = 17 行, 21644 -> 21627. [实测]
- 从基线快照按上述 9 组逻辑替换 (decl, 3330 注释, scheduleBgPoll 块, 两处 clear 行, 5260 注释, 三个入口注释块两处编辑, spBarDetach 块, 17942/17943 合并, 条件) 独立重建, 结果 1310698 字节, SHA `4AC6546D8BA9533535DD8F09B14F2B26D4D7D13B76F1221C2EEE75DC5630DAC6`, 与当前文件 Buffer.equals true; 每组替换均带唯一性计数断言 (decl x1, 注释 x1, 块 x1, clear 行 x2 等). [实测]
- 残留函数 token 级对拍: 基线 `analyze()` 661 函数, 当前 659; 被删函数仅 `scheduleBgPoll` 与 `spBarDetach`, 无新增函数; 其余 659 个函数中 656 个 token 完全一致; 仅 `pollBgJobs`, `refreshJobsNow` (各只少了 1 条无效 clear 语句), `spOnAdmin` (只少了 `b.id === spAuditFollow ||` 这一半支与注释) 三者的 token 体有预期内差异. 全部保留函数归属无变化. [实测]
- 预期保留项核对 [读码]: `syncJobs` / `coverFallback` / `spConfirm` 定义均在; `pollBgJobs` 仍 `async ... { return spSyncKick('bgchip'); }`, `refreshJobsNow` 仍 `{ return spSyncRestart('bgchip'); }`; `fb-sp-logbig` / `fb-sp-auditbig` 的 `localStorage.removeItem` 各 1 处; `/api/play/background` 索引 1 处; 5 个 `src/*.js` 均无删改; `server.js` 的 `isProgramFilesDir` 仍定义, `permVer` 相关文件未动 (server.js 与快照逐字节相同).
- 改动文件面: 与快照相比只有 14 个文件变化 (即本任务允许清单里除 server.js / sp-util.js 的 14 项), 其余文件无变化.

## (c) 语义等价 [实测/读码]

- 四个被删名字 `scheduleBgPoll` / `bgPollTimer` / `spBarDetach` / `spAuditFollow` 在 `public/index.html` 全文各 0 处; 在 `test/**/*.{mjs,js}` 全量递归 (含 test/archive 子目录) 各 0 处, 含注释. 另扫 `server.js`, `src/*.js`, `public/sp-util.js`, `tools/dev/*.mjs`, `package.json`, `tray*.ps1` 均 0 处. 仅 `test/定案-管理审计文本区自跳-2026-12-12.md` 第 115 行 (历史取证文档, 非 .mjs/.js 且属历史资料) 仍有 1 处 `spBarDetach` 叙述, 不属残留. [实测]
- `spFollowBtn` (`public/sp-util.js`) 只生成 `data-a="<k>-follow"` 的按钮 (`au` 时为 `data-a="au-follow"`), `public/index.html` 第 17930 行 `if (b.dataset['a'] === 'au-follow') { spFollowSet('au', ...); return; }` 仍活; `au-follow` 字样出现 2 次 (17929 注释 + 17930 条件). 旧 id 分支在全库无对应 DOM. [读码]
- `bgchip` 轮询链未受影响: 当前索引 `spSyncKick('bgchip')` 4 处, `spSyncRestart('bgchip')` 1 处; bgchip spec 注册在 9669-9678 行, gate 读 `jobsByRel` 与 `jobsExpectUntil` (9672-9673), 与 3329 新注释及 5251 新注释表述一致. 基线快照中 `bgPollTimer` 只出现在 1 处声明与 3 处 `if (bgPollTimer) { clearTimeout(...); bgPollTimer = 0; }`, 无任何 `setTimeout` 赋值, 删声明与两处清理不改变可达行为. [读码/实测]
- `analyze(html)`: 659 函数 / 8 轮闭包 / home 72 / set 326 / both 261. 主脚本 `vm.Script` 编译通过 (908303 字符). [实测]
- 复算 `buildManifest(analyze(html))` 按生成器格式序列化 (JSON.stringify 2 空格 + 换行) 与磁盘 `public/parts.json` 逐字节一致: 18458 字节, SHA `926047CF...0674`; `funcs` 键 659 个, 不含 `scheduleBgPoll` / `spBarDetach`, 含 `syncJobs` / `spConfirm` / `coverFallback`. 基线 parts.json 中两函数归属为 `scheduleBgPoll: home` 与 `spBarDetach: set`, 基线计数 home 73 / set 327 / both 261; 当前二者各减 1 后为 72 / 326 / 261. [实测]
- 顶层 `let`: 按 partlint 口径正则 `^let\s+name` 由 122 降为 121, 唯一减少项为 `bgPollTimer`. [实测]
- `PROJECT-MAP.md`: 与快照 diff 恰 4 行替换 (4+/4-), 内容为 server.js 13415->13412 行 (字节未变, 因该行按 `split('\n')` 计数, 尾部行数定义不同), index.html 21645->21628 行且 679->677 函数, `转封装后台任务` 14->13 去掉 `scheduleBgPoll`, `自绘滚动条` 9->8 去掉 `spBarDetach`. 在 %TEMP%\v32\mapregen 隔离副本中用 `tools/dev/gen-map.mjs` (复制 server.js 与当前 index.html) 重生成, 结果 25041 字节 SHA `1E7266B5...5EFA`, 与仓库 `PROJECT-MAP.md` 逐字节一致. [实测]
- 测试改动逐文件 word-diff 核对: `test/sputilcheck.mjs` 仅 661->659 (含注释链) 与 counts 73/327/261->72/326/261; `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs` 仅 1 行 661->659; `test/syncaliascheck.mjs` 仅 661->659 与 CRLF 21644->21627; `test/runall.mjs` 仅 4 条 note 内 661->659; `test/selftest.js` 仅第 1095 行文字改写 (位于 BG_PROBE 模板字符串内的探针注释文本); `test/sbbarleak.mjs` 剥离注释后与快照完全相等 (6621 字符), 即改动均在块注释内, 零代码改动. [实测]

## (d) 文档 [实测]

- `README.md`: 与快照 diff 为 3 删 1 增, 原 64-66 行 `从老布局升级` / `首次启动会自动把平铺在程序目录根的 10 个配置 ... 搬进 config/` / `升级日志里会出现 配置已从程序目录根迁移到 config/: ...` 已全部删除; 新 64 行写 `目录布局变化 (2026-12-11 起)`, 配置统一在 `config/`, 可用 `LANSHELF_DATA` 改写数据目录, 程序目录不可写退到 `%LOCALAPPDATA%\LanShelf\data`, 当前没有自动迁移, 2026-12-14 起不再读取或搬运程序目录根平铺旧配置 (`LEGACY_CONFIG_FILES` / `migrateLegacyConfig` 已删除), 旧布局需手工移入 `config/` 后重启. [实测]
- 事实核对: 当前 `server.js` 全文无 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / `MIGRATED_CONFIG` / `配置已从程序目录根迁移`; `CONFIG_DIR = path.join(BASE_DIR, 'config')`, `DATA_DIR` 先读 `LANSHELF_DATA`, 否则程序目录可写用 `CONFIG_DIR`, 否则 `LOCAL_APP_DATA/LanShelf/data` (LOCAL_APP_DATA 取自 `localAppDataDir()`, 读环境变量 `LOCALAPPDATA` 或 `os.homedir()/AppData/Local`). `git merge-base --is-ancestor f250431 HEAD` 返回 0; `git show --stat f250431` 显示 server.js -32 行, 删 test/cfgmigrate.mjs, 提交时间 2026-12-14 18:41 +0800, 提交信息与 diff 确认为删除配置目录迁移. 新文案与实现一致. [实测]
- `docs/current/CONFLICTS.md`: 与快照 diff 仅第 40 行 1 行替换 (1+/1-); C-22 行 8 个单元格中编号/冲突陈述/证据位置/影响 4 列不变, 状态 `open` -> `fixed`, 下一步列改写为 T-20261216-25 修正说明并给出验证; 其余 114 行逐行相等. [实测]
- `docs/current/ARCHITECTURE.md`: 与快照 diff 仅第 7 节新增 1 行 (117 行, 1+/0-), T-25 记录的函数/行数/归属数字 (`661 -> 659`, `home 72 / set 326 / both 261`, `CRLF 21644 -> 21627`), 文件清单, 注释改写与 C-22 描述与实测一致. [实测]
- `docs/decisions/D-20261216-04-...md`: 与快照 diff 仅头部新增实施记录 1 段 (2+/0-), 记录 D-3/D-5/D-6/D-7 已做, 数字 (661->659, CRLF 21644->21627) 与事实一致, 明确未做 T-26 / T-27; 原评估正文的历史基线 (21644 / 661) 保留未改, 属评估时点记录. [实测]

## (e) 测试复跑 [实测]

全部在本机 E:\LanShelf 只读复跑; 自起实例类套件只使用其 `os.tmpdir()` 下临时数据/缓存/日志目录与非 8787 端口, 均自动退出.

| 命令 | 退出码 | 实测结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 通过 292 条, 失败 0 条 (659, 72/326/261, vm.Script 编译通过) |
| `node test/syncaliascheck.mjs` | 0 | 通过 58 条, 失败 0 条 |
| `node test/syncgatecheck.mjs` | 0 | 通过 31 条, 失败 0 条 |
| `node test/syncwiringcheck.mjs` | 0 | 通过 40 条, 失败 0 条 |
| `node test/partlint.mjs` | 0 | 3 项通过, 0 处违规; 顶层 let 121 个 |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 454 文件, 零全角 (报告写 452, 文件数随时间变化, 非缺陷) |
| `node test/commentlint.mjs` | 1 | 扫描 116 文件, 违规 5 处; 均为既有项 (index 11937, 12413, test/measure-q1.mjs 2 处, test/setcheck.mjs 4361), 不在本轮改动行 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 (commentlint 5 处既有 / fwlint 零全角 / versionlint / themelint / partlint / changeloglint) |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 通过 36 条, 失败 0 条 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 (含浏览器) |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL (无头 Chrome) |
| `node test/gracetailcheck.mjs` | 0 | 通过 33 条, 失败 0 条 (含浏览器段) |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 (含浏览器段) |
| `node --check server.js` | 0 | 通过 |
| `node --check test/sputilcheck.mjs` 等 7 个改动测试 | 0 | 全部通过 |

浏览器组均未跳过. 另 `node test/fwlint.mjs` 在本 verdict.md 落盘后复跑计数见文末补记.

## (f) 隔离 [实测]

- HEAD 无变动: `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未执行 git add / commit / push. 工作区原有其他任务的未提交改动与本验收无关, 未触碰. [实测]
- 真实 `logs/admin-audit.log`: 18212 字节, SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 复跑前后长度与 mtime 均一致. 其余真实日志 (server.out.log 177320, server.diag.log 175266, server.err.log 0, tray.log 131897) 在复跑前后长度与 mtime 全部未变. [实测]
- 真实 `config/`: 8/8 与 MANIFEST 的字节, SHA-256, mtime 一致; 未被写入. [实测]
- 真实服务: PID 10724 (监听 0.0.0.0:8787) 与 PID 16420 (监听 127.0.0.1:18900) 在复跑前后均存活, 启动时间与验收前一致; 未杀或重启. 复跑后 8700-9400 网段监听仅剩真实 8787, 无测试残留进程或端口. [实测]
- `test-manual/`: 无文件名含 T-25 / T20261216-25 的条目, 无 2026-12-16 当日修改的条目. [实测]
- 仓库内验收期间 (17:28:30 之后, 除 .git) 修改的文件仅有 `report.md` 与 `status.md` (进入验收前由员工/lead 落盘), 验收者唯一写入是 `docs/work/T-20261216-25/verdict.md`. 全部临时脚本在 %TEMP%\v32\ 下. 复跑套件在 %TEMP% 留下其自建临时目录 (ls-sync-CRZHQg, ls-logpoll-TQGUH9, lslp-wMpVMF), 不在仓库内. [实测]

## (g) 结论与观察项

结论: PASS-WITH-NOTES. 阻断项: 无.

非阻断观察项:

1. [实测] `docs/work/T-20261216-25/report.md` 第 12 行写 `删 scheduleBgPoll(set) 与 spBarDetach(set), 各 -1`. 独立复算基线与基线 parts.json 的归属是 `scheduleBgPoll: home` 与 `spBarDetach: set`. 因此实际减少为 home 73->72, set 327->326, both 261 不变; 报告的计数结果 (72/326/261) 正确, 只是把 scheduleBgPoll 的归属写成了 set. 仅报告措辞偏差, 产品代码, parts.json, 文档段落与测试断言均无误. 建议 lead 在结案时顺手修订 report.md 该句.
2. [实测] `test/selftest.js` 第 1095 行的改动位于 BG_PROBE 模板字符串内, 语义是探针脚本里的注释文字, 不是宿主 JS 注释; 对外行为零变化, 报告称 `仅注释 1 处` 在实质影响上成立.
3. [实测] `test/定案-管理审计文本区自跳-2026-12-12.md` 第 115 行 (历史取证文档) 仍叙述 `spBarDetach`, 不在 `test/**/*.{mjs,js}` 扫描范围, 属历史资料, 不算残留.
4. [实测] fwlint 复跑时扫描文件数为 454, 报告写 452; 文件数随文档落盘时间变化, 以当次输出为准.
5. [实测] D-04 第 7 节原预估 "行数减约 10-13 行 (21644 -> 约 21631-21634)", 实际净删 17 行 (21644 -> 21627, 两函数各带 1 行尾空行与 5 行函数体合计都计入). 评估预估偏差不影响验收; D-04 头部实施记录已写正确数字 21627.
6. [读码] `server.js` 在 HEAD 中比 `public/index.html` 多不影响本任务; PROJECT-MAP 中 server.js 13415->13412 行系生成器按 `split('\n')` 计尾随换行所致, 不是 server.js 被改.

---

## 补记 (verdict.md 落盘后)

[实测] `verdict.md` 落盘后复跑 `node test/fwlint.mjs`: 退出码 0, `455 文件, 零全角` (新增的 verdict.md 亦通过). 另脚本扫描 verdict.md 中 U+3000..303F / U+FF00..FFEF / U+2014 / U+2013 / 弯引号 / U+2026 / U+00B7 均 0 处.

