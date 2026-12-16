# T-20261216-15 验收结论

验收者: verifier-22
验收时间: 2026-12-16 13:22 +08:00
结论: PASS-WITH-NOTES

## 1 复核项结果

### (a) 改名计数与分类

- 声称值: `SP.sync` 文本共 98 处 = 代码 93 + 注释 5 + 字符串 0; 注释行 8787 / 8788 / 8940 / 9241 / 9481; 与备份逐行 diff 仅 `SP.sync` -> `SyncBus` 一种替换, 且只在代码位置.
- 实测值: 备份 `public__index.html` 文本 `SP.sync` 共 98 处, 分类为代码 93 / 注释 5 / 字符串 0 / 模板 0 / 正则 0; 注释行号实测 8787, 8788, 8940, 9241, 9481, 与声称完全一致. 当前 `public/index.html` 文本 `SP.sync` 仅剩 5 处, 全在注释, 代码 0 / 字符串 0. 备份按 93 处代码位置做 `SP.sync` -> `SyncBus` 替换后与当前文件逐字节一致 (`rebuilt equals current = true`), 差异共 93 个 run, 每个均为 7 字符同名替换, 无第二种改动. [实测]
- 判定: 吻合.
- 证据强度: [实测]

### (b) 别名同一性

- 声称值: `SP.sync === SyncBus` 为 true; `SyncBus` 14 子字段默认值等于给定对象.
- 实测值: 在 `node:vm` 沙箱求值 `const SyncBus = {...}` 与 `const SP = {...}; sync: SyncBus,` 片段, `SP.sync === SyncBus` 为 true, `SP.sync === SP.sync` 为 true; 双向写可见 (改 `SyncBus.probe` 后 `SP.sync.probe` 读出, 改 `SP.sync.gen` 后 `SyncBus.gen` 读出). 14 子字段序列化为 `{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}`, 与声称对象逐项相等; `Object.keys` 数 14. 未启动 `server.js`, 仅静态解析 + vm 求值. [实测]
- 判定: 吻合.
- 证据强度: [实测]

### (c) 语法与结构

- 声称值: `new vm.Script(...)` 编译主脚本通过; `analyze()` 711 顶层函数 / 8 轮 / 计数 74 / 352 / 285.
- 实测值: 主脚本 (`index.html` 最后一个 `<script>` 块) 经 `new vm.Script(script)` 编译成功, 无异常. 调用 `tools/dev/parts.mjs` 的 `analyze()`: 顶层函数 711, 闭包轮数 8, 计数 home 74 / set 352 / both 285. `SyncBus` 非顶层函数, 不计入函数表 (与 partlint 口径一致). `const SyncBus = {` 在 8792 行, `sync: SyncBus,` 在 8868 行, 最早非声明引用 8868 行, 晚于声明, 无 TDZ. [实测]
- 判定: 吻合.
- 证据强度: [实测]

### (d) 字节与行尾

- 声称值: 1352419 字节; SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`; CRLF 22348 / 裸 LF 0 / 双 CR 0 / 无 BOM.
- 实测值: 字节 1352419; SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`; 逐字节扫描 CRLF 22348, 裸 LF 0, 独立 CR 0 (即双 CR 0), 无 BOM (前 3 字节非 EF BB BF). 备份同文件同为 1352419 字节. [实测]
- 判定: 吻合, 行尾指标全为 CRLF, 裸 LF 0, 双 CR 0.
- 证据强度: [实测]

### (e) 复跑测试

- 声称值: partlint 3/0 (711, 74/352/285); fwlint 零全角; commentlint 违规 5 处且全为既有基线 (基线 32); doc 6/6; themelint 10 项; versionlint 1.10.1 两处; docacheck 36/0; synclive 120/0.
- 实测值 (逐条跑, 记录退出码):
  - `node test/partlint.mjs`: 退出 0, 3 项通过 0 处违规 (711 函数, 74/352/285). [实测]
  - `node test/fwlint.mjs`: 退出 0, 394 文件零全角. [实测]
  - `node test/commentlint.mjs`: 退出 1 (该套件有违规即退 1 的既定行为), 扫描 111 文件, 违规 5 处, 位置 `public/index.html:12387`,`public/index.html:12926`,`test/measure-q1.mjs:1`,`test/measure-q1.mjs:1`,`test/setcheck.mjs:4361`, 均为全角 `·` 与盘符/路径类既有基线, 基线 32, 无新增. [实测]
  - `node test/runall.mjs --only=doc`: 退出 0, SUMMARY 6/6 通过 (4.2s). [实测]
  - `node test/themelint.mjs`: 退出 0, 10 项一致. [实测]
  - `node test/versionlint.mjs`: 退出 0, 1.10.1 两处一致. [实测]
  - `node test/docacheck.mjs`: 退出 0, 通过 36 条, 失败 0 条. [实测]
  - `node test/synclive.mjs`: 退出 0, 通过 120 / 失败 0. 该套件自起服务在临时数据目录 + 端口 8796, 不碰真实 8787 与真实 logs. [实测]
- 判定: 全部吻合.
- 证据强度: [实测]

### (f) 隔离与不越界

- 声称值: `public/index.html` 为 M (已改未提交), HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 版本 1.10.1; 无新 commit; 真实 `config/` 8 文件未改; `logs/admin-audit.log` 18212 字节 / `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; PID 10724 与 16420 存活.
- 实测值:
  - `git status --porcelain` 中 `public/index.html` 为 ` M`, `git log -1 --format=%H` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit. 版本 `package.json` = 1.10.1. [实测]
  - `backup/rollback-T-20261216-15/` 有 5 份快照 + `MANIFEST.json`; `public__index.html` 备份 SHA-256 `5AC0D41BFE2957E604BF7A8B683A0261F95A96D969806DFBD71ACE5A1576F615`, 与 brief 基线一致. [实测]
  - 真实 `config/` 8 文件: admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json; 当前哈希与修改时间均已列出, 全部 mtime <= 2026-12-15 02:16, 早于 T-15 作业窗口 (12-16 13 时), 未被本任务改动. 但 MANIFEST 未记录 config/ 基线哈希, 无法用记录做逐字节对账, 此点为推断. [实测] (mtime) + [推断] (未改)
  - `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 与声称基线逐项一致. [实测]
  - `logs/` 其余文件 (server.diag.log, server.err.log, server.out.log) 正被运行中进程占用无法哈希, server.out.log 为运行实例的轮询增长日志, 非本任务写入; tray.log 131826 字节. [实测]
  - PID 10724 (node, 起于 2026-12-15 10:08:33) 与 PID 16420 (node, 起于 2026-12-15 02:07:06) 均存活. [实测]
  - 任务允许改的文档 `docs/current/ARCHITECTURE.md` 与 `docs/decisions/D-20261216-03-sync-bus-extraction.md` 相对快照确有改动 (ARCHITECTURE +1 行, D-03 +2 行实施记录), 属允许范围; `docs/current/CONFLICTS.md` 与 `docs/decisions/D-20261216-02-frontend-state-ownership.md` 与快照逐字节一致. [实测]
- 判定: 吻合.
- 证据强度: [实测] 为主, config/ 未改为 [推断].

## 2 发现的问题

无阻断问题. 以下为非阻断观察.

S-1 注释 8787 / 8788 与当前代码状态已不一致 (文档漂移, 非阻断). 该两行 T-14 注释写 "93 处 `SP.sync.*` 访问与测试均不改, 行为零变化", 而 T-15 已把这 93 处改为 `SyncBus`, 注释描述与现状相反. 按 brief 明确 "注释 5 处 SP.sync 保留, 随文档批次统一清理", 属计划内遗留, 不构成本次验收阻断. 建议在文档清理批次同步改写 8787 / 8788 措辞, 避免下一位读者误判. [读码]

S-2 工作区存在大量与本任务无关的既有改动 (非阻断). `git status --porcelain` 显示 AGENTS.md, CHANGELOG.md, README.md, server.js, 多个 test/*.mjs 及 test/archive 为 M, docs/ 与 src/ 为未跟踪, tray.ps1 / tray-supervisor.ps1 为 M 或未跟踪. 这些是本会话前序任务 (T-01 至 T-14) 及更早的遗留, 非 T-15 引入; T-15 实际改动仅 `public/index.html` 与两份允许的文档, 已由快照 diff 确认. 因工作区本就脏, 无法仅凭 `git status` 单独证明 T-15 的改动面, 已改用快照逐字节对账. [实测]

S-3 `config/` 缺记录基线 (非阻断, 信息项). MANIFEST 只收录 index.html 与 4 份文档, 未含 `config/` 哈希, 故 "config/ 未改" 只能由 mtime 推断, 不能对账到字节级. 建议后续任务在快照 MANIFEST 中纳入 `config/` 基线哈希. [推断]

## 3 未能验证的部分

- `config/` 8 文件的逐字节对账: 无记录基线, 仅有 mtime 推断. [推断]
- `logs/` 中被运行进程占用的 server.diag.log / server.err.log / server.out.log 的哈希: 无法读取, 未对账; 但这些属运行实例自有日志, 不属本任务范围. [实测] (无法读取)
- 浏览器端除 synclive 之外的其它组 (setcheck / gracetailcheck 等): 未复跑. brief 的检查命令清单未包含, 且 T-12 / T-14 已做过隔离对照; 本次按 brief 命令集执行. [文档]

## 4 结论理由

六项复核 (a) 至 (f) 的声称值与实测值全部吻合: 改名计数 (代码 93 / 注释 5 / 字符串 0) 与注释行号一致, 备份按 93 处代码替换后与当前文件逐字节一致且无第二种改动; `SP.sync === SyncBus` 为 true, 14 子字段默认值逐项相等; `vm.Script` 编译通过, `analyze()` 711 / 8 轮 / 74-352-285, 无 TDZ; 字节 1352419,SHA-256 与行尾 (CRLF 22348 / 裸 LF 0 / 双 CR 0 / 无 BOM) 全部符合, 未复现历史裸 LF 或 `\r\r\n` 失误; 八支测试全部符合期望计数 (partlint 3/0, fwlint 零全角, commentlint 5 处全为既有基线, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0); 隔离面 (HEAD 未变,无新 commit,版本 1.10.1,admin-audit.log 哈希与基线一致,PID 10724/16420 存活,允许文档改动面,未触碰真实 config 与 logs) 均确认. 无任何一项声称与实测不符, 行尾与别名同一性均达标, 故不构成 RETURN 条件. 三项 S-1 至 S-3 均为非阻断观察 (注释措辞漂移,既有脏工作区,config/ 缺记录基线), 不改变功能与行为验收结论. 综合判定为 PASS-WITH-NOTES.
