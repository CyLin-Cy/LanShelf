# T-20261216-26 独立验收结论

任务编号: T-20261216-26

验收者: verifier-33

结论: **PASS-WITH-NOTES**

- 阻断项: 0.
- 非阻断观察: 3 条, 见第 8 节. 不要求返工.
- 范围: 只读独立复核. 除本文件外, 未写入任何仓库文件. 未执行 git add, commit, push. 未触碰真实服务 PID 10724/16420. 临时脚本, 日志和隔离实例目录只写入 `%TEMP%\v33\`.

## 1 形态与哈希 ([实测])

所有下列文件逐字节读取并独立计算 SHA-256, 字节数与摘要均与工单和报告一致.

| 文件 | 字节 | SHA-256 |
| --- | --- | --- |
| `public/index.html` | 1310335 | `FB6491C5307C3337731B26D03ED711F11C1581BD8EB0C803180C7EE50BB25422` |
| `public/parts.json` | 18434 | `1F64590CC1C74C769154D4A8C32818C0644177104CCECD9560343FF77C64FA10` |
| `PROJECT-MAP.md` | 25029 | `F04E391146EBA6E0C9CC502E228017A897B38DCBD67683FFE33BEB78FD1511C2` |
| `test/setcheck.mjs` | 487222 | `984EE0BE74A25B8977D20B95B5B26E15D3984AF56B3D92F67437227F2ABC6BCB` |
| `test/sputilcheck.mjs` | 34470 | `9AF379C42DA10F085F0F88494DAB1A4A101196D6358E05C1FC3636D857242651` |
| `test/syncgatecheck.mjs` | 8276 | `DEB8C223E77B4F496E78D02BD83D53DDDBF27B533F8327D8341594BB25ACD0E9` |
| `test/syncwiringcheck.mjs` | 7100 | `69591E56030DACF4988E960083307D7D1C926BD52A05B86F8A373DA7246941E2` |
| `test/syncaliascheck.mjs` | 9137 | `7A0CEFC2CEACC5875F04E9118B0BE2F495FA2C43862FF10833D1791674AA31D4` |
| `test/runall.mjs` | 48167 | `1964F36043447765DFE4ABAD48E8B62DABCDD5382C17AE726A416D667112740E` |
| `docs/current/ARCHITECTURE.md` | 29890 | `1844198289857A764FC88ED01246BEFC99D1FA0313652F3B43C1540CFF9D8813` |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 18789 | `F9532F494AB4CF446D0D24FB9F5F02D0CE7376AE333AE4099B19968FF7253204` |
| `server.js` | 748735 | `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82` |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` |

- `public/index.html` 原始字节统计: LF 记号 21616, CRLF 21616, 裸 LF 0, 双 CR 0, 无 BOM. 按 LF 切分得 21617 段, 即文件有 21616 个行终止符. 报告的 "CRLF 21616 / 21616 行" 指终止符数, 不是多算一行. 快照 `public__index.html` 为 1310698 字节, 摘要 `4AC6546D...0DAC6`, CRLF 21627, 与工单基线一致.
- `test/setcheck.mjs` LF 记号 7346, CRLF 7346, 裸 LF 0, 双 CR 0, 无 BOM. 与快照同形.
- `backup/rollback-T-20261216-26/`: 目录内 14 个文件 = 13 个快照 + MANIFEST. 13 个快照名均满足路径中 `/` 或 `\` 换成 `__`; 目录文件集合与 MANIFEST 中 snapshot 名集合完全相等; 13/13 字节数和 SHA-256 与 MANIFEST 一致; 当前仍有 11 个快照对应的文件与快照不同, `server.js` 和 `public/sp-util.js` 与快照逐字节相同.
- MANIFEST 的 task, createdDate 与 head 字段无异常: task `T-20261216-26`, head `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 时戳 `2026-12-16T09:38:24.442Z`.

## 2 改动面 ([实测])

用 UTF-8 逐行比较当前文件与回滚快照.

### 2.1 public/index.html

- 首个差异为当前第 10090 行, 共同前缀 10089 行, 共同后缀 11528 个 LF 分段; 删除 11 个 LF 分段, 无新增或改写行. 删后总 LF 分段 21617.
- 快照原 10090 至 10100 行连续 11 行被删, 内容:
  1. `/** 纯确认. 返回 Promise<boolean>. */`
  2. `function spConfirm(msg, okText, danger) {`
  3. `  return spDialog({`
  4. `    title: '确认',`
  5. `    bodyHtml: '<p style="margin:0;font-size:12.5px;line-height:1.7;color:var(--fg2)">'`
  6. `      + spEsc(msg).replace(/\n/g, '<br>') + '</p>',`
  7. `    okText: okText || '确定',`
  8. `    danger: !!danger,`
  9. `  }).then((v) => v === true);`
  10. `}`
  11. 空行 (尾空行)
- 删除的 11 行中, 函数体 8 行, 注释 1 行, 空行 1 行, 声明头 1 行. 报告所说 "注释 + 函数 + 尾空行" 与磁盘一致.
- 用脚本重建: 从快照取前 10089 个分段与第 10100 分段之后的部分拼接, 编码 UTF-8; 与当前 `public/index.html` 逐字节相等 (`Buffer.equals` true), 1310335 字节, 摘要与报告一致. 不依赖写入仓库.
- 当前第 10090 行起是注释块 `spAlertAsk 已于 2026-11-02 删除...` 与 10097 行 `function spAsk`; `spDialog` 在 9995 行, `spDialogClose` 在 10076 行, `spPermAsk` 在 17379 行, 均存在. 删除处前后除被删 11 行外无其他变化; 其它函数体保持原样由字节相等重建直接证明.
- 当前源码 `function spConfirm` 0 处; `spConfirm` 原文 1 处, 位于第 19102 行块注释 `这两个动作原来走普通 spConfirm` 内. 注释剥除后 `spConfirm` 0 处.
- `test/setcheck.mjs` 与快照仅有第 6659 和 6661 两行不同:
  - 6659: 正则计数 `=== 2` 改为 `=== 1`.
  - 6661: 说明串 `spPermAsk 确认 / spConfirm+spAsk 确定` 改为 `spPermAsk 确认 / spAsk 确定`.
  - 6658 的 `'确认'` 正则, 6660 的 `id="spAskOk"` 条件与 1865 历史注释原样保留.

### 2.2 测试与文档差异

- `test/sputilcheck.mjs`: 14 个差异 hunk 均属 659 -> 658, 72/326/261 -> 72/325/261, `spEsc(` 170 -> 169 及第 8, 436 行注释, 集中在第 8, 436, 456, 461-464 行. 第 436 行新说明明确写 spConfirm 体内 1 处随删.
- `test/syncgatecheck.mjs`: 仅第 132 行函数计数 659 -> 658.
- `test/syncwiringcheck.mjs`: 仅第 125 行函数计数 659 -> 658.
- `test/syncaliascheck.mjs`: 第 10, 139 行 659 -> 658; 第 144 行 CRLF 断言 21627 -> 21616.
- `test/runall.mjs`: 仅第 359, 361, 363, 365 四条 note 中 659 -> 658.
- `public/parts.json`: 仅 `counts.set` 326 -> 325 和删除 `"spConfirm": "set"` 一行.
- `PROJECT-MAP.md`: 仅 2 行变化, 第 96 行 `21628 行, 677 个函数` -> `21617 行, 676 个函数`; 第 146 行 `浮层的键盘焦点` 20 -> 19 且名单中删掉 `spConfirm`. 生成映射按 LF 切分的计数是 21617/676, 与报告一致.
- `docs/current/ARCHITECTURE.md`: 仅在原 154 行文件的第 117 行新增 1 行 T-26 批次记录, 其余 154 行同快照.
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`: 仅在原 140 行文件的第 13 行新增 T-26 实施记录与一个空行, 其余同快照.
- `server.js` 和 `public/sp-util.js` 与快照逐字节相等. 用仓库内及快照内的 `server.js` 核对: `isProgramFilesDir` 出现 1 次且是 `function isProgramFilesDir(dir)` 定义; `/api/play/background` 字面量 1 处 (`p === '/api/play/background' && req.method === 'POST'`, 当前约 11209 行); `rec.background = true` 仍在当前约 11225 行. `public/index.html` 中 `background` 出现 19 次, 与快照同; `fb-sp-logbig` 出现 6 次, `fb-sp-auditbig` 出现 3 次, 均与快照同, 第 8528/8535 行对应 `localStorage.removeItem` 俱在. `src/task-registry.js` 第 131 行 `background: !!rec.background` 仍在, 该文件 mtime 早于本任务快照时刻. 相关链未被本任务触碰.

## 3 语义 ([实测])

- 直接 import `tools/dev/parts.mjs` 的 `analyze` 与 `buildManifest` 在 Node v26.15.0 下现算当前 `public/index.html`: 658 个顶层函数, 闭包轮次 8, 计数 `{"home":72,"set":325,"both":261}`, 名字唯一数 658.
- `buildManifest(analyze(html))` 经 `JSON.stringify(manifest, null, 2) + '\n'` 序列化, 与磁盘 `public/parts.json` 逐字节相等, 18434 字节, SHA `1F64590C...FA10`.
- 同一函数对快照重算得 659 函数, 8 轮, `{"home":72,"set":326,"both":261}`, 并与快照 `public__parts.json` 逐字节相等. 两版 diff 仅移除 `spConfirm`, 无新增函数, 无其它函数归属变化.
- 当前主脚本 `new vm.Script(...)` 编译通过, 主脚本长 907958 个字符. 快照也通过.
- 顶层 `let` 按 partlint 的口径 (`^let\s+名称` 于主脚本行首) 为 121, 与快照同. (我的分词深度计数脚本口径不适用于此正则, 以 partlint 原始命令输出 121 为准.)
- `PROJECT-MAP.md` 生成器 `tools/dev/gen-map.mjs` 在 `%TEMP%\v33\regen` 隔离副本 (复制当前 `tools/dev/gen-map.mjs`, `tools/dev/sections.mjs`, `server.js`, `public/index.html`) 执行成功, 产物 25029 字节与仓库文件逐字节相等, SHA `F04E3911...11C2`. 仓库内文件未被重生成覆盖.
- `public/index.html` 中 `okText: okText || '确定'` 原文字面出现 1 次, 第 10106 行, 位于第 10097 行 `function spAsk` 的函数体内 (最近前导顶层函数为 `spAsk`). `okText: okText || '确认'` 1 处; `id="spAskOk"[^>]*>确定<` 1 处.
- 以 `\bspEsc\(` 统计 index 调用点: 当前 169, 快照 170, 差 1 正好位于被删的 `spConfirm` 体内 `spEsc(msg)`. 与 `test/sputilcheck.mjs` 断言 169 一致, 已实跑通过.
- 对相关文件执行 `node --check`: `server.js`, `public/sp-util.js`, `test/setcheck.mjs`, `test/sputilcheck.mjs`, `test/syncgatecheck.mjs`, `test/syncwiringcheck.mjs`, `test/syncaliascheck.mjs`, `test/runall.mjs`, `test/selftest.js`, `tools/dev/parts.mjs`, `tools/dev/gen-map.mjs` 全部退出 0.

## 4 文档核对 ([实测] + [读码])

- `docs/current/ARCHITECTURE.md` 第 7 节 T-26 行: 删除 `spConfirm` 与保留 `spDialog / spPermAsk / spAsk`, 11 行, setcheck 字面钉子 2 -> 1 与说明 `spPermAsk 确认 / spAsk 确定`, `spEsc(` 170 -> 169, 顶部函数 659 -> 658 且 72/325/261, CRLF 21627 -> 21616, parts 与 PROJECT-MAP 重生成, 4 个测试计数同步, 历史注释保留 -- 逐项与磁盘和实测吻合.
- D-04 头部第 13 行 T-26 记录: 事实数字与上述一致. 记录引用 `test/setcheck.mjs:1865` 与 `index.html:19102`, 实查确实分别是 spConfirm 历史注释行, 文本未变. 记录 "`test/sputilcheck.mjs` 的 spEsc( 调用点计数 170 -> 169" 一致.
- D-04 文档状态仍写 "current (评估文档, 未改动任何产品代码)" 是评估文档自身历史标题; 本次只补头部实施记录, 未要求改写标题. 未在本任务写范围内, 不作为缺陷.
- 报告第 11 行把剩余 `okText` 确信处的行号记为 `spAsk 10117`, 而当前磁盘实际在 10106 行 (原 spAsk 体内相对偏移不变, 整体上移 11 行). 这是报告正文的一处陈旧行号笔误, 非产品/测试/契约缺陷, 不影响验收结论. 记入第 8 节.

## 5 测试复跑 ([实测])

工作目录 `E:\LanShelf`, Node v26.15.0, Windows. 输出日志在 `%TEMP%\v33\static`, `%TEMP%\v33\runtime`, `%TEMP%\v33`. 未并行运行不同批次.

### 5.1 静态, 文档与单元套件

| 套件 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 292 通过 / 0 失败 |
| `node test/syncaliascheck.mjs` | 0 | 58 通过 / 0 失败 |
| `node test/syncgatecheck.mjs` | 0 | 31 通过 / 0 失败 |
| `node test/syncwiringcheck.mjs` | 0 | 40 通过 / 0 失败 |
| `node test/partlint.mjs` | 0 | 3 项通过 / 0 违规; 顶层 let 121 |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 落盘前 459 文件零全角; 本文件落盘后 460 文件零全角, 再次退出 0 |
| `node test/commentlint.mjs` | 1 | 5 处既有违规, 无新增: index 11926 三处中点, index 12402 四处中点, measure-q1.mjs 一条注释含 2 项 (盘符路径/路径不存在), setcheck 4361 一处中点; 扫描 116 文件. 全在本次未改动区域 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 (changeloglint, commentlint, fwlint, versionlint, themelint, partlint) |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处定义一致 |

期望数值 292/0, 58/0, 31/0, 40/0, 3/0, 108/0, 5 既有, 6/6, 10, 1.10.1 全部对上.

### 5.2 自起实例与浏览器套件

| 套件 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/docacheck.mjs` | 0 | 36 通过 / 0 失败 |
| `node test/synclive.mjs` | 0 | 120 通过 / 0 失败 |
| `node test/selftest.js` | 0 | 缩略图版式自检 284 PASS / 0 FAIL (约 81s) |
| `node test/gracetailcheck.mjs` | 0 | 33 通过 / 0 失败 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |

第一次误把 `selftest` 按 `.mjs` 拼成 `test/selftest.mjs` 报 MODULE_NOT_FOUND; 改跑真实 `test/selftest.js` 退出 0 并得到 284 PASS. 属我的命令拼写错误, 非套件失败. `node --check test/selftest.js` 也通过.

### 5.3 setcheck 隔离复跑

- 复核了报告前次日志 `%TEMP%\t26\setcheck.log`: 57514 字节, 末尾 `通过 651 / 失败 7`; 第 578 行为 `OK 计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spAsk 确定)`; 7 条失败标签与 T-20 报告留存的 `%TEMP%\t20\setcheck2.log` 的 7 条失败标签集合完全相同.
- 我自己独立复跑: 用临时脚本 `%TEMP%\v33\run_setcheck.mjs` 在 `%TEMP%\v33\run\` 建隔离目录 `data`, `cache`, `logs`, `lapp`, 设 `PORT=8799`, `LOCALAPPDATA=%TEMP%\v33\run\lapp`, `LANSHELF_DATA/CACHE/LOG_DIR` 均指向隔离目录, `TEMP/TMP=%TEMP%\v33\tmp`, stdout/stderr 重定向到隔离 `logs`, 启动当前仓库 `server.js`. 临时实例 PID 13932, 探活 200. 以 `BASE=http://127.0.0.1:8799/` 运行 `test/setcheck.mjs`, 退出 1, 耗时约 154s.
- 结果: 通过 651 / 失败 7 (我日志第 665 行). 改动的静态断言在第 578 行实测 **OK**: `计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spAsk 确定)`.
- 7 条失败与 T-20/T-26 存量同组: `管理审计: 记录时间是 ts 转本地(不是原样吐 UTC)` (临时实例审计与 cwd 下真实 logs 不一致, 命中 0/0); 手机添加浮层封面钉 36x36 / 列表行 "已加入" 签对齐 / 手机多选态已加入圈 / 多选态已加入格衰减 4 条 (隔离临时 folders.json 为空, 无 joined 行, `no-row`/`joinedPick:null` 等); 静态存量 2 条 (`计划B 顺位1: 双空格间隔号 2 处归一为单空格`, `计划B 顺位3: 兜底 已按术语表改 回退 / 可用`). 这些失败均不在本任务新增或修改的断言上; 也不能证明它们与全部历史无关, 仅证明与 T-20 记录同组且与本任务改动面无交集.
- 临时实例 PID 13932 已由我的脚本停止 (wrapper 输出 `temp server exited=true`). 端口 8799 当前无监听.

## 6 隔离核对 ([实测])

- `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 与要求一致. `git log -3` 最新提交仍为 2026-12-15 的原提交; `git reflog` 顶部为同一提交, 未出现本任务新 commit. `git status --porcelain=v1` 无 staged 条目 (`git add` 未执行); 有仓库既有 131 个 M 和 16 个未跟踪条目, 与任务前大量未提交改动现状一致, 不归因本任务. 我未执行任何 git 写操作.
- 我已读取并核对: 真实 `logs/admin-audit.log` 在运行测试前后均为 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; 真实 `config/` 8 文件字节数与 SHA-256 与 MANIFEST 8/8 一致, mtime 与 MANIFEST 毫秒取整差为 0 (Node 毫秒精度) 或小于 1ms (.NET 取整). 真实 `%LOCALAPPDATA%\LanShelf\local.token` 48 字节, SHA `05C39F...FCFE`, mtime 未变.
- 我运行测试期间, `docacheck`, `gracetailcheck`, `logpoll`, `synclive`, `selftest.js` 与隔离 setcheck 均未改真实 `logs/` 中的静态文件; 真实 `logs/server.out.log` 由既有 PID 16420 的 `/api/stats` 周期轮询从 177320 字节继续增长到约 180126 字节 (约 30s 一行 `GET 200 /api/stats`), 属真实服务既有行为, 非测试写入. 其它静态日志与 config 未变. 我的临时实例只写 `%TEMP%\v33\run\logs` 与 `%TEMP%` 临时目录.
- 真实 PID 10724 与 16420 全程存活, 启动时间仍为 2026/12/15 10:08:33 与 2026/12/15 2:07:06. 唯一在 8787 监听的进程为 10724. 8799, 8796, 8806, 8813, 8899, 9334, 9361 在测试结束后均无残留监听, 无 Chrome/node 临时实例遗留.
- 报告中的前次临时 PID 19284 当前不存在. `%TEMP%\t26\run\pid.txt` 记 19284.
- `test-manual/` 无 T-26 相关新增: 380 个文件, 最新 mtime 为 2026-12-15T23:31:42+08:00, 早于本任务; 按文件名和文本搜索无 T-26 标记 (PNG 的二进制字节偶然命中字符串忽略). 仓库内本任务时点后仅 T-26 允许范围内的 11 个文件 (index, parts, PROJECT-MAP, setcheck, sputilcheck, syncgate, syncwiring, syncalias, runall, ARCHITECTURE, D-04) 有新 mtime, 不含产品/配置越界写入; 新落盘的 verdict.md 除外.

## 7 行为零变化判断 ([读码] + [实测] + [推断])

- [实测] 11 行删除在字节层面完全可重建, 除被删函数与其注释外无任何字节变化; 剩余的 spConfirm 字样为块注释; 其它函数名与调用点无增删 (`spEsc(` 差 1 来自 spConfirm 体内).
- [实测] setcheck 改的两行只放松/收紧了同一静态字面钉子的计数和文案, 未放宽 `'确认'` 正则或 `spAskOk` 存在条件; setcheck 的运行时 651/7 与隔离前同组, 改动断言 OK.
- [读码] `spConfirm` 是被删的独立函数, 其它文档中无其在运行的调用, 仓库唯一残留文本为 `test/setcheck.mjs:1865` 历史注释与 `test/sputilcheck.mjs:436` 说明注释 (正文提及已删名字). 删除不改变任何调用路径; 静态计数/映射同步; 所有相关回归通过.
- [推断] 在行为面, 因删除的是无有效调用链的独立函数且唯一活引用是可读注释, 运行时行为不变的判断成立; 未做真实人工 UI 全路径走查, 但静态字面断言和隔离浏览器套件结果与之一致.
- 结论: 验收标准 1-6 均达到, 无阻断项.

## 8 非阻断观察

1. 报告正文第 11 行把 `okText: okText || '确定'` 残存处写作 `spAsk 10117 处`, 实际当前行号是 10106 (第 10097 行 `spAsk` 函数体内). 产品, 测试, ARCHITECTURE 与 D-04 文档均未使用该错误行号; 仅是 report.md 的可漂移行号笔误. 建议 lead 在结案记录中注明当前以源码行号/符号为准, 不要求为本任务单独返工.
2. `test/sputilcheck.mjs:436` 的说明文字 `再减 T-25 spConfirm 体内 1 处` 把本任务的删除写成了 T-25; 数字 170 -> 169 的注释口径本身正确, 只是任务号写错. 属测试说明的可读性瑕疵, 不影响断言和运行; 该说明行本就在改动范围内, 不构成越界.
3. 非阻断的既有环境现象: `test/commentlint.mjs` 仍有 5 处存量 (与任务前基线一致, 未新增); 真实 `logs/server.out.log` 因 PID 16420 的 `/api/stats` 轮询在测试期间正常增长, 不是本轮写入. setcheck 的 7 条失败属已记录的夹具差异/存量, 不改本轮 PASS-WITH-NOTES 结论; 若后续想全绿, 应另立任务补 joined 夹具和统一审计日志路径.

## 9 签署

结论: **PASS-WITH-NOTES**. 同意按 T-20261216-26 结案; 本结论只读形成, 写入本文件为唯一仓库写入. 未做 git commit 或 push, 未动真实服务.
