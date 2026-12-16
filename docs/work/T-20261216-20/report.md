# T-20261216-20 员工报告

任务编号: T-20261216-20

对应要求: 按 `D-20261216-02` 第 5.2 节第 5 步, 删除 `SP` 字面量内 `sync: SyncBus,` 兼容别名, 清理 `public/index.html` 5 处旧名注释, 源码与测试统一经 `SyncBus` 读写, 同步契约与索引文档; 不新增或删除顶层函数, 行为零变化.

## 1 改动的文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `public/index.html` | 1324733 `55567238...E13FE` | 1324770 `2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868` | 删除 `  sync: SyncBus,\r\n` 1 行; 注释 5 处旧名改写; CRLF 21845 -> 21844, 裸 LF 0, 双 CR 0, 无 BOM |
| `server.js` | 749145 `B8147101...4DD9` | 749145 `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C` | 注释 1 处: 服务端退行说明中的旧名改为 `SyncBus`; 字节数不变 |
| `test/synclive.mjs` | 46345 `A281936D...AE66` | 46345 `AEB34EBE9BAD690A4806ADA041B3EE83440425C1DEEDB4542459C8F51773933C` | 旧名 -> `SyncBus` 14 处 (含 1 行文件头注释 + 12 行 EV 读数, 其中 1 行含 3 处) |
| `test/gracetailcheck.mjs` | 17898 `7FB92A35...EF0F` | 17898 `535FACB2FA61BAB9A823A3751170964CFC625AB973C419FC2A4C28E77A64E593` | 旧名 -> `SyncBus` 13 处 (EV 读数 + 说明注释) |
| `test/logpoll.mjs` | 16204 `2B13D1D3...E173` | 16204 `35A2D7F6DC09720E5A26A1D42F0FDE26DED8E71DD71110216928ADC591EBBE6C` | 旧名 -> `SyncBus` 6 处 |
| `test/setcheck.mjs` | 487237 `B6E273AE...B829` | 487232 `E43E7EDD9AA74B76475378077C8C32EC7AC1A87A2A2CA53E99AC2B4A3446062B` | 旧名 -> `SyncBus` 27 处 (6 处冻结/解冻语句各 4 次 + 2 处读数 + 1 处断言说明串) + 转义正则 5 处 (`SP\.sync` -> `SyncBus\.`); CRLF 7346 不变, 裸 LF 0 |
| `test/sbauditsrc.mjs` | 7744 `4240AF5B...452E` | 7744 `07B2335CFF5CD49B2F46FA0FBCDF340B322FEBFF9066666C5DBBD336D8C97BE0` | 旧名 -> `SyncBus` 3 处 |
| `test/sbrealtime.mjs` | 31915 `90590DE5...F331` | 31915 `9A9F0D2D7823922CC951081D1A0B28255BF0AA6FE7870A7B194DE8008B8616EE` | 旧名 -> `SyncBus` 3 处 |
| `test/runall.mjs` | 48510 `60E7D79A...7AB0` | 48840 `483D5FADD17EF6967E1045A8A5A908A654AA6A7C2144E8F06DA5EB4581784628` | 注释 1 处旧名改名; 新增 `syncaliascheck` 套件条目与 1 行说明注释 (+2 行) |
| `test/README.md` | 39164 `B9B75137...897E` | 39164 `31B96A9192238D583B9066E99621AC9C349E6C6C629DDCEC94AB379D96633E28` | `gracetailcheck` 行 `SP.sync.stopped` -> `SyncBus.stopped` 1 处 |
| `PROJECT-MAP.md` | 25291 `D34DF08E...0114` | 25291 `94BAB548590170E2FC42B7FF8B2E380EE9FDE821793F6EFDC980D0B71720D590` | 由 `node tools/dev/gen-map.mjs` 重生成 (2 行变化, 见第 3 节) |
| `docs/current/ARCHITECTURE.md` | 20241 `7F4DE4A6...1F0E` | 20993 `FCF9158589217C794195B2D9F6E87DF94170188F16D2F36427696D07364C1A25` | 第 7 节当前描述 1 行改为 `SyncBus`; 新增 T-20 记录 1 行; 行数 120 -> 121 |
| `docs/decisions/D-20261216-02-frontend-state-ownership.md` | 56572 `8752FBB2...09D3` | 57112 `3C223F6781C1D26D7208ECE8157B03F7C756CF4F30486B1C6FE10C7537C3F6B1` | 头部实施记录新增 T-20 1 行 + 空行; 行数 558 -> 560 |
| `docs/decisions/D-20261216-03-sync-bus-extraction.md` | 10180 `C7B37891...2750` | 10405 `1F3E1D7D9DBAA6F6EFD692FB492DEFC4ECBB89D161AA44F024CE5F9D6932D47C` | 头部实施记录新增 T-20 1 行 + 空行; 行数 110 -> 112 |
| `test/syncaliascheck.mjs` | 新建 | 9137 `AA7E991BCA42400F30F3451E6E85E7F5E7F78AF57824BEC463B74F28EAB471F4` | 新套件, 58/0 |

未变的受保护文件 ([实测]):

- `public/parts.json` 18914 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`; `public/sp-util.js` 28736 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`; `README.md` 23728 `CFA5F456E89626D8E6366353FD743B80C647985A97C533700150DB57A5E759E1` (其 `SP.sync` 计数为 0, 无需改).

## 2 public/index.html 改动细节 ([实测] + [读码])

1. 别名删除: 原第 8710 行 `  sync: SyncBus,` (CRLF 结尾) 一次 `split(del).length - 1 === 1` 断言后删除; 删除前 `SP` 自有键 23 个 (`sync` 在末位), 删除后 22 个, 顺序与基线去掉 `sync` 逐项一致.
2. 注释 5 处 (按原行号):
   - 8629: `T-20261216-14 ... SP.sync 只是它的引用` -> `... 总线状态容器独立成对象 SyncBus. T-20261216-20 (5.2 第 5 步) 删除了 SP 上的 sync 键, SyncBus 是总线的状态容器.`
   - 8630: `93 处 SP.sync.* 访问与测试均不改` -> `源码与测试统一经 SyncBus 读写, 行为零变化.`
   - 8782 (改后 8781): 标题 `统一数据-画面同步总线 SP.sync` -> `... SyncBus`
   - 9093 (改后 9092): `SP.sync.testFreeze 是旧入口兼容` -> `SyncBus.testFreeze 是全局测试冻结开关`
   - 9333 (改后 9332): `SP.sync.stopped 为真` -> `SyncBus.stopped 为真`
   每处替换前 `split(old).length - 1 === 1` 断言.
3. `SP.sync` 全文计数 `55567238` 基线 5 (全在注释) -> 现 0; `sync: SyncBus` 1 -> 0; `const SyncBus = {` 1 处; `const SP = {` 1 处; `SyncGate.isAdmin()` 调用数未动.
4. 行尾与语法: CRLF 21844, 裸 LF 0, 双 CR 0, 无 BOM; 行数 21844; `analyze()` 675 函数 / 8 轮 / counts 74-328-273 未变; 主脚本 `vm.Script` 编译通过.
5. vm 求值 (`extractBlock` 取 `const SyncBus = { ... }` 与 `const SP = { ... }` 两段字面量, `vm.Script` 执行):
   - `Object.keys(SyncBus)` = `specs,gen,timer,tickMs,dedup,testFreeze,conn,connState,stopped,connSeq,retryMs,retryTimer,renderQ,dirtyAt` (14 键同名同序)
   - `JSON.stringify(SyncBus)` = `{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}` 与 T-19 基线逐字一致
   - `Object.keys(SP)` 22 键; `hasOwnProperty(SP,'sync') === false`; `SP.sync === undefined`; `SP !== SyncBus`
   - `SyncBus` 普通对象 (`Object.getPrototypeOf === Object.prototype`, `isExtensible === true`)

## 3 测试与索引改动 ([实测] + [读码])

- 6 个测试文件 + `server.js` 按普通字面量 `SP.sync` -> `SyncBus` 计数替换: synclive 14, gracetailcheck 13, logpoll 6, setcheck 27, sbauditsrc 3, sbrealtime 3, server.js 1; 除 setcheck 外均同长替换, 行尾不变 (LF 文件保持 LF, setcheck CRLF 7346 保持).
- `test/setcheck.mjs` 另有 5 处源码级正则/转义形态, 逐处改为 `SyncBus\.` 形态:
  - `HTML_SRC.match(/SyncBus\.timer = setInterval\(spSyncTick, SyncBus\.tickMs\)/g)` (原 `SP\.sync`)
  - `spSyncStart` 正则内 `if (SyncBus\.timer) return;`
  - `spSyncFrozen || g !== SyncBus\.gen` 正则
  - `SyncBus\.dedup = \{\}` 正则
  这是 `SP.sync` 文本改名带入的转义修正: 5 处转义正则集中在 4 行 (7269 行 2 处, 7271 / 7279 / 7283 各 1 处). 首轮替换因脚本转义把每处写成了双反斜杠 `SyncBus\.\.` (实测 5 处), 当轮发现后逐处修正为单反斜杠 `SyncBus\.` (5 处, 行号不变) 并复跑通过. 在最终文件核对: `setcheck` 无 `SP.sync` / `SP\.sync` 残留, `SyncBus\.timer` 等 5 处为单反斜杠形态.
- 新套件 `test/syncaliascheck.mjs`: 5 节 58 条断言 -- (1) 形态与别名删除 7 条; (2) vm 结构与基线 10 条; (3) 引用面清零与 6 个测试文件经 `SyncBus` 的读数存在性 32 条; (4) `test/` 全目录 + 根目录扫描 2 条; (5) 结构与编译 7 条. 本文件自身不写字面旧名 (拼接串构造匹配), 以通过全目录扫描. 实测 58/0.
- `test/runall.mjs` 在 `SUITES` 末尾 (syncgatecheck 之后) 增加 1 行注释 + `{ id: 'syncaliascheck', file: 'syncaliascheck.mjs', base: false, ... }`.
- `PROJECT-MAP.md` 由生成器重生成: `git diff --no-index` 与 T-20 快照比较只有 2 行变化 -- `public/index.html` 行数统计 21836 -> 21845 (生成器按 `\n` 计, 含末尾空行) 与同步总线分区标题 `统一数据-画面同步总线 SP.sync` -> `统一数据-画面同步总线 SyncBus`; 字节数恰为 25291 (减 4 字符加 4 字符).

## 4 回归结果 ([实测], 全部工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/sputilcheck.mjs` | 0 | 180/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规; counts 74/328/273; 顶层 let 122 (报告) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 426 文件零全角 |
| `node test/commentlint.mjs` | 1 | 116 文件, 违规 5 处 (基线 32, 均既有, 无新增) |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 |
| `node test/gracetailcheck.mjs` | 0 | 通过 33 / 失败 0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node --check server.js` | 0 | 语法通过 |
| `node --check test/synclive.mjs` 等 8 文件 | 0 | 语法通过 |

### 4.1 setcheck 隔离复跑 (环境差异说明)

`setcheck` 需要 `base: true` 的现成实例 (默认 8799), 本轮没有触碰真实 8787. 自起临时实例: `PORT=8799`, `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA` / `BROWSE_ROOT` 全部指向 `%TEMP%\t20\run\*`, stdout/stderr 重定向到临时 logs, 临时实例 PID 4980 (首轮 PID 17936 无 logs 链接, 已停). 运行 `BASE=http://127.0.0.1:8799/ node test/setcheck.mjs` 两次:

- 第一次 (临时数据目录仅空启动): 通过 650 / 失败 8.
- 第二次 (临时 folders.json 写入 1 个共享根 + thumbs.json 完整夹具 + logs 重定向): 通过 651 / 失败 7.

7 条失败逐项归因 (与 `SP.sync` 改名无关, 属临时夹具差异或既有基线):

1. `运行日志读到了内容` (首轮): 首轮临时实例 stdout/stderr 未落临时 logs 目录, 日志文本 len=8; 第二轮接上 logs 后该条通过.
2. `管理审计: 记录时间是 ts 转本地`: 页面显示的是临时实例的审计记录 (1 条, 07:34Z), 而断言脚本 (setcheck.mjs 第 3705 行) 读 `process.cwd()/logs/admin-audit.log` 即真实实例日志, 两边记录集合不同, 命中 0/0. 属断言夹具 cwd 依赖, 与本次改动无关.
3. `手机: 添加浮层列表封面钉 36x36 ...` 与 4 条手机多选/已加入签断言 (共 4 条): 临时 folders.json 只有 1 个共享根且环境无其他已加入根, 添加浮层返回 `{"err":"no-row","any":true,"joined":false}` / `joinedPick:null`, 即夹具没有 joined 行; 属临时实例夹具差异.
4. `计划B 顺位1: 双空格间隔号 2 处归一为单空格` 与 `计划B 顺位3: 兜底 已按术语表改 回退 / 可用` (共 2 条): 纯 `HTML_SRC` 字面断言. 用同一组 needle 对 T-20 改前基线快照 `backup/rollback-T-20261216-20/public__index.html` 与当前文件核对, 两文件命中结果逐项相同 (旧串均不存在或均存在), 与本轮改动无关, 属存量失败.

其余 651 条全部通过, 其中包含与本次改名直接相关的: `7a 单心跳: 全文件只有一处创建 SyncBus.timer`, `7a 幂等启动: spSyncStart 已有 timer 时早退`, `7n render 受作废保护: apply 前后两个验号点都在`, `7o 请求级去重: 每入口建表且缓存 Promise 按 URL 查`, 以及运行时总线冻结/解冻与 401 双路径等全部断言; 说明改后的 `SyncBus.*` EV 读数与正则断言在真浏览器里工作正常.

未运行: `sbauditsrc` (取证工具, 不进 runall, 需现成服务) 与 `sbrealtime` (base: true, 需带 fixtures 的实例) 仅做了 `node --check`; 临时实例在结束后已停止, 临时目录只留在 `%TEMP%\t20`.

## 5 隔离与不越界 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 `git add/commit/push`.
- 真实 PID 10724 / 16420 全程存活, 启动时间未变 (2026/12/15 10:08:33 与 2:07:06); 临时实例 (17936, 4980) 已各自停止.
- 真实 `logs/`: `admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266 mtime 2026-12-15T02:11:02Z; `server.err.log` 0; `tray.log` 131897 mtime 2026-12-16T05:49:57Z; `server.out.log` 166418 mtime 2026-12-16T07:21:23Z (既有 PID 16420 轮询, 仅观察) -- 均与改动前基线一致.
- `config/` 8 文件字节数与 SHA-256 与 `backup/rollback-T-20261216-20/MANIFEST.json` 8/8 一致.
- `test-manual/` 无名称含 `t20` 的项目; 本轮所有临时脚本在 `%TEMP%\t20\`, 未写入仓库其它路径.
- `backup/rollback-T-20261216-20/` 17 个快照文件 + MANIFEST (task, createdAt, head, files 17, config 8).

## 6 未做 / 后续

- 5.2 五步已全部完成 (T-14 第 1 步, T-12 第 2 步, T-18 第 3 步, T-19 第 4 步, 本任务第 5 步).
- 批次 A 其余候选 (闭包干净但依赖全局常量的函数), 批次 D 其余项 (`parts.json` 旧生成口径 / 旧兼容注释与死代码), `CONFLICTS.md` 17 项 open, 默认全量与浏览器其它组未整组复跑 -- 均不在本任务范围.
- setcheck 的 7 条环境/存量失败已逐项记录; 如需消除, 应另立任务修正夹具 (如改为读被测实例日志 / 补 joined 夹具 / 更新存量文案断言).
