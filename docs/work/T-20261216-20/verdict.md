# T-20261216-20 独立验收结论 (verifier-27)

任务编号: T-20261216-20

验收者: verifier-27 (独立)

验收时间: 2026-12-16 15:42 - 15:57 +08:00

依据: `AGENTS.md`, `docs/current/README.md`, `docs/work/T-20261216-20/brief.md`, `status.md`, `report.md`,
`docs/decisions/D-20261216-02-frontend-state-ownership.md` 5.2, `backup/rollback-T-20261216-20/MANIFEST.json` 与 17 个快照文件.
旧报告与任务说明只作线索; 本结论全部数字来自本轮对当前磁盘文件的重新实测.

## 0 结论

结论: **PASS-WITH-NOTES**

- 阻断项: 0 项. 任务包要求的产品改动,测试改名,文档更新,回滚快照与隔离约束全部核实成立.
- 非阻断观察: 4 项 (见第 7 节), 均不影响验收; 其中第 1 项是 `setcheck` 在本轮隔离复跑中的夹具差异,
  已用改前快照实例对照证明与本次改动无关.

## 1 (a) 文件形态与哈希 [实测]

`public/index.html`:

| 指标 | 要求 | 本轮实测 | 结果 |
| --- | --- | --- | --- |
| 字节 | 1324770 | 1324770 | [OK] |
| SHA-256 | 2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868 | 2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868 | [OK] |
| CRLF | 21844 | 21844 | [OK] |
| 裸 LF | 0 | 0 (LF 21844 - CRLF 21844) | [OK] |
| 双 CR | 0 | 0 | [OK] |
| BOM | 无 | 无 | [OK] |

快照与 MANIFEST 自洽 [实测]:

- `MANIFEST.json` `files` 17 项, 逐项用 `Get-FileHash -Algorithm SHA256` 与 `Get-Item.Length` 核对
  `backup/rollback-T-20261216-20/<snapshot>`: 17/17 字节与 SHA-256 均一致 (17 个快照文件 + MANIFEST = 目录内 18 个文件).
- `MANIFEST.json` `config` 8 项, 逐项核对真实 `config/`: 8/8 字节与 SHA-256 与 MANIFEST 一致, `config/` 目录内恰 8 个文件.
- MANIFEST `head` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 与 `git rev-parse HEAD` 一致.

改动前后对比 (从快照派生预期) [实测]:

| 文件 | MANIFEST 字节 -> 当前字节 | MANIFEST SHA-256 -> 当前 SHA-256 | 结论 |
| --- | --- | --- | --- |
| public/index.html | 1324733 -> 1324770 | 55567238...E13FE -> 2C769930...FF868 | 变 |
| server.js | 749145 -> 749145 | B8147101...4DD9 -> 5E904B9F...5037C | 变 (同长) |
| test/synclive.mjs | 46345 -> 46345 | A281936D...AE66 -> AEB34EBE...933C | 变 (同长) |
| test/gracetailcheck.mjs | 17898 -> 17898 | 7FB92A35...EF0F -> 535FACB2...E593 | 变 (同长) |
| test/logpoll.mjs | 16204 -> 16204 | 2B13D1D3...E173 -> 35A2D7F6...BE6C | 变 (同长) |
| test/setcheck.mjs | 487237 -> 487232 | B6E273AE...B829 -> E43E7EDD...062B | 变 (-5 字节) |
| test/sbauditsrc.mjs | 7744 -> 7744 | 4240AF5B...452E -> 07B2335C...7BE0 | 变 (同长) |
| test/sbrealtime.mjs | 31915 -> 31915 | 90590DE5...F331 -> 9A9F0D2D...16EE | 变 (同长) |
| test/runall.mjs | 48510 -> 48840 | 60E7D79A...7AB0 -> 483D5FAD...84628 | 变 |
| test/README.md | 39164 -> 39164 | B9B75137...897E -> 31B96A91...3E28 | 变 (同长) |
| PROJECT-MAP.md | 25291 -> 25291 | D34DF08E...0114 -> 94BAB548...D590 | 变 (同长) |
| docs/current/ARCHITECTURE.md | 20241 -> 20993 | 7F4DE4A6...1F0E -> FCF91585...C1A25 | 变 |
| docs/decisions/D-20261216-02-...md | 56572 -> 57112 | 8752FBB2...09D3 -> 3C223F67...F6B1 | 变 |
| docs/decisions/D-20261216-03-...md | 10180 -> 10405 | C7B37891...2750 -> 1F3E1D7D...D47C | 变 |
| public/parts.json | 18914 -> 18914 | 与快照逐字节一致 | 未变 |
| public/sp-util.js | 28736 -> 28736 | 与快照逐字节一致 | 未变 |
| README.md | 23728 -> 23728 | 与快照逐字节一致 | 未变 |

注: 任务说明里 `test/README.md` 的 SHA 前缀 "31B96A91..." 正确, 报告写 "...E28" 为末 3 字节, 一致.
`test/setcheck.mjs` 报告 SHA-256 `E43E7EDD9AA74B76475378077C8C32EC7AC1A87A2A2CA53E99AC2B4A3446062B` 与实测一致.
所有 14 个变化文件的当前字节 / SHA 与 `report.md` 表格逐项一致 [实测].

从快照派生的"预期文件"对比 [实测]:

- `public/index.html`: 对快照做 1 次 `  sync: SyncBus,\r\n` 删除 + 5 处注释整行改写后,
  结果与当前文件逐字节相等; 派生结果 SHA-256 = `2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868`.
  即改动前 `SP.sync` 出现 5 处全在注释行 (旧 8629 / 8630 / 8782 / 9093 / 9333 行), 无第 6 处; 别名行恰 1 处 (旧 8710 行).
- `server.js`, `test/synclive.mjs`, `test/gracetailcheck.mjs`, `test/logpoll.mjs`,
  `test/sbauditsrc.mjs`, `test/sbrealtime.mjs`: 对快照做 `SP.sync` -> `SyncBus` 普通替换后与当前文件逐字符相等.
- `test/setcheck.mjs`: 对快照做 27 处 `SP.sync` -> `SyncBus`, 再对 5 处 `SP\.sync\.` 模式 `SP\.sync\.` -> `SyncBus\.` 后,
  与当前文件逐字符相等 (派生中 `SyncBus\.` 恰 5 处, 无双反斜杠).
- `test/runall.mjs` / `test/README.md` / 4 份文档: 逐 hunk diff 核对, 全部为预期文字 (见第 2 节).

## 2 (b) 改动面 [实测]

### 2.1 逐文件 diff (快照 vs 当前, `git diff --no-index --unified=0`)

| 文件 | 增/删行 | hunk 数 | 核实内容 |
| --- | --- | --- | --- |
| public/index.html | +5 / -6 | 5 | 删 1 行别名; 改 5 行注释 (2 处 T-14 头注 + 3 处正文注) |
| server.js | +1 / -1 | 1 | 旧 2519 行注释 `SP.sync 五段契约` -> `SyncBus 五段契约` |
| test/synclive.mjs | +12 / -12 | 11 | 1 行文件头注释 + 11 行 EV 读数 (其中 1 行含 3 处) |
| test/gracetailcheck.mjs | +9 / -9 | 9 | 说明注释 + EV 读数 + ok 标签 |
| test/logpoll.mjs | +6 / -6 | 6 | 6 处 EV 读数 |
| test/setcheck.mjs | +13 / -13 | 10 | 注入串 / 读数 + 5 处转义源码正则 |
| test/sbauditsrc.mjs | +3 / -3 | 3 | PREP 注入串 3 处 |
| test/sbrealtime.mjs | +3 / -3 | 2 | PREP 1 行 + 读数 2 行 |
| test/runall.mjs | +3 / -1 | 2 | 注释 1 行改名 + 新增 1 行注释 + 1 行 `syncaliascheck` SUITE 条目 |
| test/README.md | +1 / -1 | 1 | `gracetailcheck` 行 `SP.sync.stopped` -> `SyncBus.stopped` |
| PROJECT-MAP.md | +2 / -2 | 2 | 行数统计 21836 -> 21845; 总线分区标题 `SP.sync` -> `SyncBus` |
| docs/current/ARCHITECTURE.md | +2 / -1 | 2 | 第 7 节 `SP.sync` 行改为顶层 `SyncBus`; 新增 T-20 记录 1 行 |
| D-20261216-02-...md | +2 / -0 | 1 | 头部实施记录新增 T-20 1 行 + 空行 |
| D-20261216-03-...md | +2 / -0 | 1 | 头部实施记录新增 T-20 1 行 + 空行 |

### 2.2 public/index.html 计数 [实测]

| 计数对象 | 快照 | 当前 |
| --- | --- | --- |
| `SP.sync` | 5 (全在注释) | 0 |
| `sync: SyncBus` (含 `sync\s*:\s*SyncBus` 形态) | 1 | 0 |
| `const SyncBus = {` | 1 | 1 |
| `const SP = {` | 1 | 1 |
| `SP\.sync` / `SP?.sync` / `SP['sync']` | 0 | 0 |
| `SyncBus` 字样 | 95 | 100 (+5 注释置换, 别名删除不减 SyncBus 字样) |

### 2.3 测试与代码替换计数 [实测]

| 文件 | 快照 `SP.sync` | 当前 `SP.sync` | 当前 `SyncBus` | 当前 `SP\.sync` | 当前 `SyncBus\.` |
| --- | --- | --- | --- | --- | --- |
| server.js | 1 | 0 | 1 | 0 | 0 |
| test/synclive.mjs | 14 | 0 | 14 | 0 | 0 |
| test/gracetailcheck.mjs | 13 | 0 | 13 | 0 | 0 |
| test/logpoll.mjs | 6 | 0 | 6 | 0 | 0 |
| test/setcheck.mjs | 27 (另有 5 处 `SP\.sync\.`) | 0 | 32 (27 普通 + 5 转义) | 0 | 5 (单反斜杠) |
| test/sbauditsrc.mjs | 3 | 0 | 3 | 0 | 0 |
| test/sbrealtime.mjs | 3 | 0 | 3 | 0 | 0 |
| test/runall.mjs | 1 | 0 | 3 | 0 | 0 |
| test/README.md | 1 | 0 | 1 | 0 | 0 |
| test/syncaliascheck.mjs (新建) | -- | 0 | 47 | 0 | 0 |

说明: `setcheck` 的 `SyncBus` 计数 32 = 27 普通替换 + 5 处正则内 `SyncBus\.` 中的 `SyncBus`; 行尾 CRLF 7346 保持, 裸 LF 0;
其余 LF 文件行尾保持 LF [实测]. 新建 `test/syncaliascheck.mjs`: 9137 字节, SHA-256
`AA7E991BCA42400F30F3451E6E85E7F5E7F78AF57824BEC463B74F28EAB471F4`, 149 个 LF, 无 BOM [实测].

`setcheck` 的 5 处转义正则, 逐处核对当前文件 [实测]:
- 7269: `HTML_SRC.match(/SyncBus\.timer = setInterval\(spSyncTick, SyncBus\.tickMs\)/g)`
- 7271: `/function spSyncStart\(\)\s*\{\s*if \(SyncBus\.timer\) return;/`
- 7279: `/if \(spSyncFrozen\(spec\) \|\| g !== SyncBus\.gen \|\| s !== spec\.seq\) return;/g`
- 7283: `/SyncBus\.dedup = \{\}/.test(HTML_SRC)`
- 7288 (相邻行, 快照已是单反斜杠): `/spSyncStart\(\);/` 不属于 `SP.sync` 族, 未动.
报告说 "6 处转义修正为 5 处", 最终文件核实为 5 处单反斜杠, 0 处双反斜杠, 与快照 `SP\.sync` 旧计数 5 一一对应 [实测].

### 2.4 全仓旧名扫描 [实测]

- 扫描范围: `test/` 与 `tools/` 全部 `.mjs/.js/.cjs`, 根目录 `.js/.mjs`, `public/*.html`, 排除 `backup/`, `docs/`, `test-manual/`, `config/`, `logs/` 与历史归档:
  124 个文件, `SP.sync` / `SP?.sync` / `SP['sync']` / `SP\.sync` / `SP\\.sync` 命中均 0.
- `docs/current/ARCHITECTURE.md` 仍有 9 处 `SP.sync` (T-13/T-14/T-15 历史记录行), `D-02` 39 处, `D-03` 41 处, `docs/work/T-20/` 下 brief 12 / status 1 / report 14 处:
  均为历史陈述或任务说明引用, 不属于需清理的当前代码/测试/当前描述 [读码]. `ARCHITECTURE.md` 第 7 节当前描述行 (85 行) 与新增 T-20 行 (89 行) 已改用当前名.

### 2.5 文档与索引 [实测]

- `PROJECT-MAP.md`: 用生成器源码逻辑 (仅把读取源与输出路径重定向到 `%TEMP%\v27`, 逻辑未改) 对当前文件独立重生成,
  结果与仓库当前 `PROJECT-MAP.md` 逐字节相等 (25291 字节); 对快照输入独立重生成时输出 21846 行 (快照 CRLF 21845 + split 尾部空项),
  与仓库旧 map 的 21836 行相差 10 行 -- 说明旧存储 map 的行数统计本身是早先生成的存量值, 不是本次改动引入;
  本次 map 的 2 行变化 (`21836 -> 21845` 与标题 `SP.sync -> SyncBus`) 与报告一致 [实测].
- `ARCHITECTURE.md` / `D-02` / `D-03` 仅新增实施记录与当前描述 1 行, 无改写历史段落 [实测].
- `test/runall.mjs` 新条目 `syncaliascheck` 位于 `syncgatecheck` 条目之后, `base: false`, `node test/runall.mjs --only=syncaliascheck`
  实测 `SUMMARY 1/1 通过` [实测].

## 3 (c) vm 行为结构 [实测]

从当前 `public/index.html` 用括号配对提取 `const SyncBus = { ... };` 与 `const SP = { ... };`, 在 `vm.createContext({})` 中求值;
同一函数对回滚快照 `public__index.html` 求值作对照.

| 项 | 快照 (旧) | 当前 |
| --- | --- | --- |
| `Object.keys(SyncBus)` | 14 键: specs,gen,timer,tickMs,dedup,testFreeze,conn,connState,stopped,connSeq,retryMs,retryTimer,renderQ,dirtyAt | 同名同序 14 键 |
| `JSON.stringify(SyncBus)` | 与 T-19 基线同(见下) | 与 T-19 基线逐字一致 |
| `Object.keys(SP)` | 23 键 (末位 `sync`) | 22 键, 等于旧 23 键去掉 `sync` |
| `hasOwnProperty(SP,'sync')` | true | false |
| `'sync' in SP` | true | false |
| `SP.sync` | 等于 `SyncBus` (`SP.sync === SyncBus` 为 true) | undefined |
| `SP !== SyncBus` | -- (旧版因别名共享引用, SP 与 SyncBus 本来就不同对象) | true |
| `SP` 其余 22 键的值 | -- | 逐键 `JSON.stringify` 与快照完全一致 (0 差异) |
| `SyncBus` 原型/可扩展性 | 普通对象 | 普通对象 (`Object.getPrototypeOf === Object.prototype`, `isExtensible === true`) |

当前 `JSON.stringify(SyncBus)` [实测]:
`{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}`
与 T-19 基线逐字一致 [实测].

`analyze(html)` (来自 `tools/dev/parts.mjs`) [实测]:
- 当前: `fns.length = 675`, `rounds = 8`, 主脚本长度 918584; `new vm.Script(res.script)` 编译通过.
- 快照: `fns.length = 675`, `rounds = 8`; 前后函数名集合完全相同 (无新增/删除).
- `partlint` 报告 counts `home 74 / set 328 / both 273` (合计 675), 顶层 `let` 122 [实测].
- 主脚本按现行 `const SyncBus` 顶层 const 直接经 `SyncBus.*` 访问 (100 处字样, 含注释) [读码].

## 4 (d) 测试复跑 [实测]

工作目录 `E:\LanShelf`, Node v26.15.0. 除浏览器三件套用备用端口外, 全部按任务包命令原样执行.

| 命令 | 退出码 | 实测结果 | 与报告一致 |
| --- | --- | --- | --- |
| node test/syncaliascheck.mjs | 0 | 通过 58 / 失败 0 | 是 |
| node test/syncgatecheck.mjs | 0 | 通过 31 / 失败 0 | 是 |
| node test/syncwiringcheck.mjs | 0 | 通过 40 / 失败 0 | 是 |
| node test/sputilcheck.mjs | 0 | 通过 180 / 失败 0 | 是 |
| node test/partlint.mjs | 0 | 3 项通过, 0 违规; counts 74/328/273; 顶层 let 122 | 是 |
| node test/tierlint.mjs | 0 | 108 通过 / 0 失败 | 是 |
| node test/fwlint.mjs | 0 | 427 文件, 零全角 | 数字有差 (报告 426, 见第 7 节) |
| node test/commentlint.mjs | 1 | 116 文件, 违规 5 处 (index.html 2 处,test/measure-q1.mjs 2 处,test/setcheck.mjs 1 处), 均既有 | 是 |
| node test/runall.mjs --only=doc | 0 | SUMMARY 6/6 通过 | 是 |
| node test/themelint.mjs | 0 | 10 项一致 | 是 |
| node test/versionlint.mjs | 0 | 1.10.1 两处一致 | 是 |
| node test/docacheck.mjs | 0 | 通过 36 / 失败 0 | 是 |
| node test/synclive.mjs (UPORT=8816, CDP 9390/9391) | 0 | 通过 120 / 失败 0 | 是 |
| node test/gracetailcheck.mjs (GTPORT=8813, GT_CDP=9396) | 0 | 通过 33 / 失败 0 | 是 |
| node test/logpoll.mjs (LPORT=8899, LP_CDP_PORT=9402) | 0 | pass=24 fail=0 | 是 |
| node test/selftest.js | 0 | 284 PASS / 0 FAIL | 是 |
| node --check server.js | 0 | 语法通过 | 是 |
| node test/runall.mjs --only=syncaliascheck | 0 | SUMMARY 1/1 通过 | 新增核对 |
| node --check 11 个改动测试文件 + parts.mjs + gen-map.mjs | 0 | 13/13 通过 | 新增核对 |

说明:
- `commentlint` 5 处既有违规已用快照核对: `public/index.html` 当前 12133 / 12622 行分别与快照 (删别名后行号 -1, 即旧 12138 / 12627 的相邻注释块)
  文本相同; `test/setcheck.mjs:4361` 与快照该行逐字相同; `test/measure-q1.mjs` 未在本次改动范围. 故 5 处均为存量 [实测].
- 浏览器三件套运行时只覆盖了端口变量; 三者自身都用 `mkdtemp` 建独立 data/cache/log 目录并把 `LANSHELF_*` 传给子服务, 不触碰真实 8787 / config / logs [读码 + 实测: 运行后真实日志与 config 未变, 见第 5 节].
- `test/sbauditsrc.mjs` 与 `test/sbrealtime.mjs` 是需现成服务的取证/实时套件, 本轮仅做 `node --check` (均 0) [实测], 未执行浏览器运行; 其改动仅为 EV 字符串名替换 (见 2.1 diff).

### 4.1 setcheck 隔离复跑 (自行复核, 非必须)

为独立核对报告 4.1 节, 在 `%TEMP%\v27\setcheck-run\` 建隔离实例: 复制当前 `server.js` 到临时 `app\`, 并复制当前 `public\*` 与 `src\*`;
环境 `PORT=8799`, `LANSHELF_DATA/CACHE/LOG_DIR`,`LOCALAPPDATA`,`BROWSE_ROOT` 全部指向 `%TEMP%\v27\setcheck-run\*`,
`SEARCH_ENGINE=index`, `SHARP_DISABLE=1`, stdout/stderr 落临时 `logs\`; 临时服务 PID 18912, 跑完已停止, 8799 已释放.
运行时 cwd 为临时目录 (使脚本第 3705 行 `process.cwd()/logs/admin-audit.log` 读到临时日志), `BASE=http://127.0.0.1:8799/`, `CDP_PORT=9411`.

- 结果: 退出码 1, 通过 430 / 失败 4 (报告为第二次 651 / 7, 见第 7 节).
- 4 条失败:
  1. `共享文件夹: 骨架换成真卡时网格 top 与卡片高度不跳(零位移)` -> 第二段 `sk=0, top=null`, 目录层未产出卡片.
  2. `目录层: 不画 who2 / chip, 也不再出现"这台电脑之外看不到"` -> `n=0`.
  3. `目录层: 有独立名单的格子自己算一条(方案 B)` -> `before.own=false`, 无 row.
  4. `XX Cannot read properties of undefined (reading 'cnt')` -> 上一条 `before.own=false` / `before.cnt=null` 后, `setcheck.mjs` 第 4348 行 `ruleNum(subRule.before.cnt)` 在 `subRule.before` 为 undefined 时抛出; 属夹具无目录层行时的既有测试健壮性问题, 与改名无关.
- 归因对照: 用快照的 `server.js` 与快照 `public__index.html` 在另一隔离目录,端口 8798 (PID 16404, 已停止) 跑同一 `setcheck.mjs`:
  退出码 1, 通过 430 / 失败 4, 4 条失败文本逐条相同. 故这 4 条为临时实例夹具形态 (共享根/目录层内容不足) 引发, 与 T-20 改动无因果关系 [实测].
- 报告中记录的 `运行日志读到了内容` 与 `管理审计: 记录时间是 ts 转本地` 在本轮隔离运行中为 OK (第 346 / 359 行输出);
  与本次改名直接相关的断言全部 OK: `7a 单心跳: 全文件只有一处创建 SyncBus.timer`,`7a 幂等启动: spSyncStart 已有 timer 时早退`,
  `7s-2 冻结挡入口`,`7n render 受作废保护`,`7o 请求级去重`,`7a 双文档生命周期`,`7k 401 双路径` 等, 说明改后 EV 与源码正则断言在真浏览器生效 [实测].

## 5 (e) 隔离与不越界 [实测]

| 项 | 要求 | 本轮实测 | 结果 |
| --- | --- | --- | --- |
| HEAD | 31a868ac8de8fe072814944dac3ad7edd1f47d76 | 31a868ac8de8fe072814944dac3ad7edd1f47d76; commit 数 105; 暂存区 0 项 | [OK] |
| logs/admin-audit.log | 18212 字节, SHA C6E29767...A41C | 18212 字节, SHA-256 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C, mtime 2026-12-15T18:06:59.192Z | [OK] |
| logs 其它文件 | server.out.log 可因真实 PID 增长, 仅观察 | server.out.log 166418 mtime 2026-12-16T07:21:23.336Z; server.diag.log 175266 (12-15T02:11:02Z); server.err.log 0; tray.log 131897 (12-16T05:49:57Z); 本轮验收前后均未变 | [OK] |
| config/ 8 文件 | 与 MANIFEST 8/8 一致 | 8/8 一致, 目录恰 8 文件 | [OK] |
| PID 10724 | 存活 | 存活, node.exe, start 2026-12-15T10:08:33+08:00, 仍监听 8787 | [OK] |
| PID 16420 | 存活 | 存活, node.exe, start 2026-12-15T02:07:06+08:00 | [OK] |
| test-manual/ | 无 T-20 临时脚本残留 | 名称匹配 `t20|T-20|T-20261216` 的项 0; 最新文件 mtime 均在 2026-12-15T15:31:42Z 之前 | [OK] |
| backup/rollback-T-20261216-20/ | 17 快照 + MANIFEST | 17 + 1, 17/17 哈希与字节和 MANIFEST 自洽 | [OK] |

验收者自身的写边界: 仅写入 `E:\LanShelf\docs\work\T-20261216-20\verdict.md` (本文件);
所有临时脚本,日志,隔离实例目录都在 `%TEMP%\v27\`. 未执行 git add / commit / push; 未触碰真实 config / logs; 未杀或重启 PID 10724 / 16420.
本轮验收启停过的临时服务 PID: 18912 (8799, setcheck 当前版), 16404 (8798, setcheck 快照对照版); 均确认退出且端口已释放;
临时服务运行后仓库根不存在 `.write-test.*` 残留, `git status` 无新增产品/配置/日志变更.
浏览器套件运行后检查: 8796/8798/8799/8806/8813/8814/8816/8899/9402/9411 等测试端口均无监听, 无残留 headless Chrome (remote-debugging 9xxx) 进程 [实测].

## 6 决定前四项任务要求覆盖情况

1. 删除 `SP` 字面量内 `sync: SyncBus,`: 1 -> 0, 派生对比逐字节证明 [实测]. 通过.
2. 5 处 `SP.sync` 注释改写: diff 5 行, 全文旧名 0 [实测]. 通过.
3. 6 个测试文件 `SP.sync.*` -> `SyncBus.*` 与 setcheck 5 处转义正则: 计数与派生一致 [实测]. 通过.
4. `server.js` 注释 1 处, `runall` 登记, `syncaliascheck` 新建, README / ARCHITECTURE / D-02 / D-03 更新, PROJECT-MAP 重生成: 全部核实 [实测]. 通过.
5. 不改顶层函数数 (675) / 不改 `parts.json` / 行为零变化: analyze 675/8,函数名集合无变化,parts.json 逐字节未变,`SP` 其余键值不变,浏览器回归全绿 [实测]. 通过.

## 7 非阻断观察 (Notes)

1. **setcheck 夹具敏感, 不构成缺陷.** 本轮隔离复跑得 430/4, 与报告 651/7 的差异来自夹具数据量 (本轮未预置 folders/thumbs 夹具);
   用改前快照的 `server.js` + 快照 `index.html` 在同一隔离方式下复跑得到完全相同的 430/4, 4 条失败逐字一致,
   证明与 `SP.sync` -> `SyncBus` 改动无关. 该套件对共享根 / 目录层数据形状的硬依赖 (如 4348 行在 `subRule.before` 为 undefined 时直接读 `.cnt`)
   是既有测试局限, 后续若需"任意夹具全绿"应另立任务加固, 不在 T-20 范围.
2. **fwlint 文件数.** 报告记 426 文件, 本轮实测 427 文件零全角 (因为 report.md 已在磁盘, 报告本身也被计数); 均为零违规, 无影响.
3. **PROJECT-MAP 行数基数.** 旧存储 map 写 `21836` 行, 但用当前生成器对快照输入重生成得到 `21846` 行 (生成器按 `\n` 切分并含末尾空项),
   说明旧值早先已漂移; 本次重生成后的 `21845` 与生成器对当前输入的输出一致, map 内容与生成器逐字节相等. 仅记录存量口径漂移, 不影响本次重生成正确性.
4. **文档/任务包保留旧名字面.** `ARCHITECTURE.md` / `D-02` / `D-03` 的历史记录行及 `docs/work/T-20/` 的任务说明仍含 `SP.sync` 字样,
   属历史追溯与任务描述所必需; 代码,测试,当前描述行已清零. 若未来做全仓 grep 门禁, 应把 `docs/` 历史段落与 `backup/` 列入豁免.

## 8 验收签署

结论: **PASS-WITH-NOTES**

- 阻断项: 无.
- 退回项: 无.
- 复核要求: 无 (非阻断观察 1-4 仅供后续任务参考).
- 建议: 由管理者写入 `manager-close.md` 并按流程结案; `status.md` 可从 review 进入 passed.

验收者: verifier-27
