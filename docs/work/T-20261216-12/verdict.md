# T-20261216-12 验收结论

任务编号: T-20261216-12

验收者: verifier-18

验收时间: 2026-12-16 09:01 - 09:13 +08:00

## 结论

[PASS] 接受

`public/index.html` 的改动仅限 8 行新增 (3 行注释 + 5 行 `const SyncDom`) 与 7 处替换 (`document.activeElement` / `document.querySelector` / `document.getElementById` 改为 `SyncDom` 同名方法, 参数不变). 新文件字节数, SHA-256, 行尾 CRLF, 无 BOM, 语法, `parts.json` 711 顶层函数与归属 counts 全部与报告一致. 4 个目标函数体内代码 token 与原文均无 `document`; `SyncDom` 未挂到 `window` / `globalThis`, 没有写入点, 也不在顶层函数清单. 文档两处新增行与实现及 T-10/T-11 叙述一致. 隔离成立, 真实 logs/config 未变, PID 10724/16420 存活. 阻断项 0, 非阻断建议 3.

证据强度标签: `[实测]` 实际执行并有输出; `[读码]` 只读源码; `[推断]` 未运行验证; `[文档]` 转述已有文档.

## 核对点 1: 行级 diff

[实测] 回滚快照 `E:\LanShelf\backup\rollback-T-20261216-12\`:

- `public__index.html`: 1351419 字节, SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`, 与 MANIFEST.json 及任务给定值一致.
- `docs__current__ARCHITECTURE.md`: 15193 字节, SHA-256 `A3DEA49D2D86C777D4EC3B5B516CADCADA50A96EE29FBED4CE92C2D1D163A8B4`, 与 MANIFEST 一致.
- `docs__current__CONFLICTS.md`: 22342 字节, SHA-256 `8FC7DC8FD3D1D1F3748ACCC92B8EDC536D129B93BCFA955A9B59AF8D93733F9E`, 与 MANIFEST 一致.
- `docs__decisions__D-20261216-02-frontend-state-ownership.md`: 54095 字节, SHA-256 `385191ABB8E7AB97A72322CB1052E8F1A3D7E7FB9ECC7B2227CAED19660F175C`, 与 MANIFEST 一致.

[实测] 对快照 `public__index.html` 与当前 `public/index.html` 做 LCS 行级 diff (按 `\n` 切行, 保留 `\r`), 同时用 `git diff --no-index --numstat` 与 `--unified=0` 交叉核对:

- LCS 长度 22329. 变化 ops 共 22 个: 15 个 `+` 行, 7 个 `-` 行. 即 8 行纯新增 + 7 对一换一, 无其它删除, 无其它修改.
- 新增 8 行在新文件 9088-9095: 9088-9090 为 3 行注释, 9091-9095 为 `const SyncDom = { ... };` 5 行.
- 7 处替换 (旧行 -> 新行, 偏移 +8):
  - 旧 9105 -> 新 9113: `document.activeElement` 改为 `SyncDom.activeElement()` (`spSyncRenderHeld`)
  - 旧 9107 -> 新 9115: `document.querySelector(sel)` 改为 `SyncDom.querySelector(sel)` (`spSyncRenderHeld`)
  - 旧 9140 -> 新 9148: `document.activeElement` 改为 `SyncDom.activeElement()` (`spSyncRenderFocusTimeout`)
  - 旧 9148 -> 新 9156: `document.getElementById(rec.id)` 改为 `SyncDom.getElementById(rec.id)` (`spSyncRenderFocusTimeout`)
  - 旧 9152 -> 新 9160: `document.querySelector(sel)` 改为 `SyncDom.querySelector(sel)` (`spSyncRenderFocusTimeout`)
  - 旧 9191 -> 新 9199: `document.querySelector(box)` 改为 `SyncDom.querySelector(box)` (`spSyncClearAllDirty`)
  - 旧 9203 -> 新 9211: `document.querySelector(s)` 改为 `SyncDom.querySelector(s)` (`spSyncWatchDirty`)
- 反向替换校验: 7 对逐对把新行的 `SyncDom.*` 还原为 `document.*` 后, 与旧行逐字节相等 (7/7 `true`). [实测]
- `git diff --no-index --numstat`: `15 7`. `--unified=0`: 1 个 `@@ -9087,0 +9088,8 @@` 纯新增块 + 7 个单行 `-`/`+` 块. [实测]

[实测] 文档 diff (对快照):

- `docs/current/ARCHITECTURE.md`: 新增且仅新增 1 行 (新 89, 位于第 7 节). 当前 15642 字节, SHA-256 `8AB58E323D40D82E51A467382AF94D456CC29DC2AC74A4872B372A18E225D5C1`.
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 新增 2 个物理行 (新 13 为 T-20261216-12 实施记录正文, 新 14 为空行分隔), 其余行未改. 当前 54361 字节, SHA-256 `391032C0C09528480CEE181042CF982BA13623FA0EEE1040D28EDDDC093224F2`.
- `docs/current/CONFLICTS.md`: 与快照逐字节相同, 未动 (无新冲突).

## 核对点 2: 新文件形态

[实测] 当前 `E:\LanShelf\public\index.html`:

- 大小 1351982 字节, 较快照 1351419 增加 563 字节.
- SHA-256 `7B438A76AC3219780370A4486F8A9A3B85DED289F651658EC8CBC6A7E7880DBE`, 与任务给定值一致.
- 行尾: CRLF 22343 个, 裸 LF 0 个, 裸 CR 0 个; 行尾全部为 CRLF, 无混合.
- BOM: 无 (首 3 字节不是 EF BB BF).
- 行数口径: `split('\n')` 长度 22344, 末元素为空串 (文件以 CRLF 结尾); 按 CRLF 计 22343 行; `[System.IO.File]::ReadAllLines` 与 `Get-Content .Count` 口径为 22343. 快照同口径: `split('\n')` 22336, 实际行数 22335. 两者均 +8 行. 报告写 22344 用的是 `\n` split 口径, 与任务说明一致.

## 核对点 3: 行为等价

[读码] 新文件 9088-9095 适配器:

```text
/* T-20261216-12 (批次 B 第一步): ... */
const SyncDom = {
  activeElement: () => document.activeElement,
  querySelector: (sel) => document.querySelector(sel),
  getElementById: (id) => document.getElementById(id),
};
```

- 5 行对象字面量: 3 个箭头方法 + 1 行 `const SyncDom = {` + 1 行 `};`.
- 每次调用重新求值: 3 个方法都是箭头函数, 函数体在调用时才读取 `document.activeElement` 或调用 `document.querySelector` / `document.getElementById`; 定义时没有缓存节点或结果. 原代码是在 4 个函数执行到对应行时直接读 `document`, 求值时点相同, 传参相同, 返回语义相同. [读码]
- 参数对照: `activeElement()` 无参 (原 `document.activeElement` 无参); `querySelector(sel)` 原样传 `sel`; `getElementById(rec.id)` 原样传 `rec.id`; `map((s) => SyncDom.querySelector(s))` 每个元素调一次, 与原 `map((s) => document.querySelector(s))` 相同. [读码]
- 7 处调用点与新行 9113 / 9115 / 9148 / 9156 / 9160 / 9199 / 9211 一一对应; 4 个函数改后范围: `spSyncRenderHeld` 9110-9121, `spSyncRenderFocusTimeout` 9142-9177, `spSyncClearAllDirty` 9197-9205, `spSyncWatchDirty` 9210-9220. [读码]
- 4 个函数体内 `document` 计数: 用 `tools/dev/parts.mjs` 的 `tokenize()` 对主脚本切 token 后按函数 bodyStart..bodyEnd 统计, 4 个函数均为 0 个 `document` id token; 同范围 `SyncDom` id token 分别为 2 / 3 / 1 / 1, 合计 7. 对 4 个函数范围做原文正则 `/document/` 也是 0 行命中. [实测]
- 主脚本 `document` id token 总数由 234 降为 230 (7 处移除, 新增 3 处, 净 -4), 与改动吻合. [实测]
- 总线区域 (新 8935-10068, 含 `spSyncRegisterSpecs` 完整范围) 内原文含 `document` 的行共 5 行: 9089 / 9090 (注释文字中提到 `document`) 与 9092 / 9093 / 9094 (`SyncDom` 3 行实现). 代码 token 层面 `document` 只出现 3 次, 全部在 `SyncDom` 的 3 行实现. [实测] 任务口径 "document 只在 SyncDom 3 行出现" 指代码引用成立; 注释 9089-9090 的两处是文字说明, 不是引用.
- 其它函数未变: 对旧/新主脚本切 token 后按函数比较 token 文本, 只有 `spSyncRenderHeld`, `spSyncRenderFocusTimeout`, `spSyncClearAllDirty`, `spSyncWatchDirty` 4 个函数体变化; 711 个顶层函数名及顺序完全相同. [实测]
- 无全局污染: `SyncDom` 为顶层 `const`, 在经典脚本中不成为 `window` 属性; 全文无 `window.SyncDom` / `globalThis.SyncDom`; 除声明行外无对 `SyncDom` 或其属性的赋值 / `++` / `--` / 复合赋值. [读码/实测正则]
- `parts.json`: `analyze()` 对旧/新文件均返回 711 个顶层函数, 8 轮闭包; counts 均为 home 74 / set 352 / both 285; `SyncDom` 不在函数名集合; 新文件 `buildManifest()` 输出与磁盘 `public/parts.json` 逐字节一致, 旧文件构建结果也与新文件相同. `parts.json` 未改动. [实测]

## 核对点 4: 语法与静态对账

[实测] 用 `node:vm` 的 `new vm.Script()` 编译新文件最后一个 `<script>` 主脚本 (939379 字符) 通过, 无 SyntaxError. 快照主脚本同样通过 (对照).

[实测] `node test/partlint.mjs`: 规则 1 全部 711 个顶层函数有合法标记; 规则 2 `parts.json` 711 个条目在 `index.html` 均存在; counts 74 / 352 / 285; 规则 3 只报告顶层 let 122 个不计违规; 结论 `3 项通过, 0 处违规`, 退出码 0.

## 核对点 5: 测试复跑

全部由验收者在本会话重新执行, 见文末测试复跑表. 要点:

- partlint 3 项通过 0 违规; fwlint 377 文件零全角; themelint 10 项一致; versionlint 1.10.1 一致; runall --only=doc SUMMARY 6/6; docacheck 36 / 0; synclive 120 / 0. [实测]
- commentlint 扫描 111 文件, 违规 5 处 (基线 32), 退出码 1 源于既有 5 处违规; 5 处均在本次未改动的文件: `public/index.html:12382`, `public/index.html:12921`, `test/measure-q1.mjs`, `test/setcheck.mjs:4361`, 与 T-11 报告的 5 处相同; `runall --only=doc` 判为 `[ok] commentlint 违规 5 处 (基线 32)`. 新代码零违规. [实测]
- setcheck (可选): 验收者自建隔离环境复跑. 在 `%TEMP%\t12-verify-setcheck-ed45d77b` 下设置临时 `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA`, `PORT=8799`, `HOST=127.0.0.1`, 起临时 `node E:\LanShelf\server.js` (临时 PID 11524, 只监听 8799), 以 `BASE=http://127.0.0.1:8799/`, `CDP_PORT=9345` 跑 `node test/setcheck.mjs`: 通过 652 / 失败 6, 退出码 1, 耗时 154s. 6 条失败与 T-11 报告记录的基线 6 条逐条同名: 运行日志读到了内容 (len=8); 管理审计记录时间; 手机添加浮层列表封面钉 36x36; 手机列表行 "已加入" 签中线对齐; 手机多选态已加入行勾选圈; 多选态已加入格子在列表与网格摘圈. T-11 报告已用快照版基线在全新空数据目录对照得到同样的 652 / 6. 结论: 与基线一致, 非本次引入. [实测 + 文档 T-11 基线]
- 临时 8799 服务已结束; 临时根目录已删; `lanshelf-set` 无新增残留 (setcheck 自行清理其 Chrome profile); 8799 / 9345 无监听. 未指向 8787. [实测]

## 核对点 6: 隔离

[实测] 测试前后状态:

- 进程: 验收开始时 `node.exe` 只有 PID 10724 (`E:\LanShelf\server.js`, 启动于 2026-12-15 10:08:33) 与 PID 16420 (DSH service-host, 启动于 2026-12-15 02:07:06), 无 chrome; 全部测试与临时实例清理后再次检查, 仍只有 10724 / 16420, 无 chrome. 两者启动时间未变, 未被杀或重启.
- 监听端口: 仅 8787 由 PID 10724 监听; 8796 / 8799 / 8806 / 9334 / 9340 / 9341 / 9345 均无监听.
- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; 验收开始, 测试后, 清理后三次一致, 与任务给定前缀后缀 `C6E29767...A41C` 一致. 最后写入时间仍为 2026-12-16 02:06:59.
- 真实 `config/` 8 个文件 (`admin-secret.key`, `admin.json`, `covers.json`, `folders.json`, `search.json`, `theme.json`, `thumbs.json`, `users.json`) 的 SHA-256, 大小, 最后写入时间在验收前后完全一致, 未变.
- 真实 `logs/server.out.log` 因 PID 10724 自身轮询从 131273 字节 (09:00:19) 增长到 132423 字节 (09:12:19); 属真实服务运行写入, 非本次测试触碰. 其它真实日志 (`admin-audit.log`, `server.diag.log`, `server.err.log`, `tray.log`) 未变.
- git: HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 暂存区 0 个文件, 未 commit / 未 add. git status 中大量已修改/未跟踪条目为全仓既有状态 (含 T-12 之前任务), 本次验收未新增仓库文件 (仅按授权写本 `verdict.md`).
- 仓库根目录: 仅既有条目, 无多余文件.
- 验收者临时产物均放 `%TEMP%` 并已删除: `verify-t12-18.js`, `ls-sync-NsBzO6` (本次 synclive 产生), `ls-set-lDwmmo` (本次 setcheck 产生), `t12-verify-setcheck-ed45d77b` (本次临时服务数据/缓存/日志). `lanshelf-check` 日志为 runall 自身在 `%TEMP%` 下的正常产物.

## 核对点 7: 文档与报告数字

[读码 + 实测] `docs/current/ARCHITECTURE.md` 第 7 节新行 (新 89): 写明 4 个函数名, `SyncDom` 为同文件常量, 三个方法 `activeElement()` / `querySelector(sel)` / `getElementById(id)` 默认为 `document` 同名访问, 4 个函数体内不再出现 `document`, `SP.sync` 14 子字段未迁, 行为不变, 对应设计文档 5.2 第 2 步. 与代码核对全部成立.

[读码 + 实测] `docs/decisions/D-20261216-02-frontend-state-ownership.md` 头部实施记录 (新 13): 写明 T-20261216-12 已做 5.2 第 2 步 DOM 适配器, 4 个函数经同文件 `SyncDom` 常量读 DOM, 函数体内 `document` 为 0, `SP.sync` 14 子字段尚未迁移 (第 5.2 节第 1 步未做), 总线行为不变. 与代码核对成立.

[读码] 与 T-10/T-11 叙述无矛盾: T-11 记录 `init()` 改写为 `bootShared` / `bootSettings` / `bootHome` 且顶层函数仍 711, `parts.json` 未改; 本次实测仍 711, counts 不变. 设计文档 5.2 第 1 步 (14 子字段迁移) 与第 3 步 (`SEC_CONTAINERS` / `SEC_RENDER` 注入) 确未做, 文档写明未做. ARCHITECTURE 第 7 节 T-11 行与 T-10 说明行未被改坏.

[实测/读码] 报告数字逐项核对:

| 报告项 | 报告值 | 自算 | 一致 |
|---|---|---|---|
| 新文件字节 | 1351982 | 1351982 | 是 |
| 原文件字节 | 1351419 | 1351419 | 是 |
| 字节增量 | +563 | +563 | 是 |
| 新行数 | 22344 | 22344 (`\n` split) / 22343 (CRLF 行) | 是, 口径已在核对点 2 说明 |
| 新 SHA-256 | 7B438A76...80DBE | 7B438A76AC3219780370A4486F8A9A3B85DED289F651658EC8CBC6A7E7880DBE | 是 |
| diff ops | 22 (8 个 + 行, 7 对 -/+) | 22 (15 个 + 行, 7 个 - 行; 8 纯新增 + 7 替换) | 是 |
| 新增块位置 | 9088-9095 | 9088-9095 | 是 |
| 7 处改后行 | 9113/9115/9148/9156/9160/9199/9211 | 同 | 是 |
| 顶层函数 / 轮次 | 711 / 8 | 711 / 8 | 是 |
| counts | 74 / 352 / 285 | 74 / 352 / 285 | 是 |
| partlint | 3 项通过 0 违规 | 同 | 是 |
| commentlint | 111 文件, 5 处, 基线 32 | 111 文件, 5 处, 基线 32 | 是 |
| runall --only=doc | 6/6 | 6/6, 4.2s | 是 |
| themelint / versionlint | 10 项 / 1.10.1 | 同 | 是 |
| docacheck | 36 / 0 | 36 / 0 | 是 |
| synclive | 120 / 0 | 120 / 0 | 是 |
| setcheck (8799 隔离) | 652 / 6 | 652 / 6, 6 条与 T-11 基线同名 | 是 |
| ARCHITECTURE 新增 | 1 行 | 1 行 (新 89) | 是 |
| D 文档实施记录新增 | 1 行 | 正文 1 行 + 空白分隔 1 行 = 物理 2 行 (新 13-14) | 内容一致, 物理行数口径见差异 |
| admin-audit.log | 18212, C6E29767...A41C | 18212, C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C | 是 |
| 真实 server.out.log | 129985 (报告时) | 验收开始 131273, 结束 132423 (真实 PID 10724 轮询增长) | 时段不同, 非矛盾 |
| HEAD | 31a868ac | 31a868ac8de8fe072814944dac3ad7edd1f47d76 | 是 |

## 自算 vs report 差异

- fwlint 文件数: 报告 375, 自算 377 (verdict 落盘前) 与 378 (verdict 落盘后); 报告自身已注明 "随文档落盘递增, 以当次输出为准". 均零全角, 非缺陷. [实测]
- D 文档实施记录行: 报告写 "头部实施记录加 1 行", 实际 diff 物理新增 2 行 (新 13 为记录正文, 新 14 为空白分隔行). 记录内容本身 1 行, 与 brief 授权范围一致. [实测]
- 其余上表全部数值一致, 未发现需要退回的数字错误.
- 报告未提的两点补充事实 (均不改变结论): 总线区域原文含 `document` 的还有 2 行注释 (9089-9090) 提到该词, 代码引用仍仅 `SyncDom` 3 行; `SyncDom` 为 `const` 但未 `Object.freeze`, 详见建议 S1.

## 新发现: 阻断 / 建议

阻断: 0 项.

建议 (均非阻断, 不影响 PASS):

- S1 `[读码/推断]` `SyncDom` 是 `const` 对象, 绑定不可重赋值, 当前代码无任何写入点, 也未挂到 `window` / `globalThis`. 但对象自身属性可写且未冻结, 同页脚本理论上仍可执行 `SyncDom.querySelector = ...` 改写方法. 若要把 "只读方法" 从约定提升为运行时保证, 可后续改为 `Object.freeze({ ... })`. 当前不构成与任务要求的偏离 (任务要求为 "保持 const, 只读方法", 无外部改写点).
- S2 `[实测]` D 设计文档实施记录的实际 diff 为 2 个物理行 (1 行正文 + 1 行空白分隔), 报告与 brief 写 "加 1 行". 正文内容与授权一致; 建议后续报告区分内容行与物理行口径.
- S3 `[实测]` 测试套件在 `%TEMP%` 会留下自身临时目录: `synclive.mjs` 的 `ls-sync-*` (脚本 finally 只 kill 进程不删 `tmpRoot`), `setcheck.mjs` 的 `ls-set-*` (脚本自行删除其 profile, 但此前已有历史残留). 验收者已清理自己本次产生的 `ls-sync-NsBzO6` 与 `ls-set-lDwmmo`; 任务前已存在的 `ls-sync-w2MUuU` (08:54:28) 及 `ls-set-R9z4Rp` / `ls-set-TppCQ7` / `ls-set-dlnPJC` (08:54-09:00) 仍在 `%TEMP%`. 均在系统临时目录, 不在仓库内, 不影响隔离结论; 如需保持临时目录整洁, 可由 lead 清理自有运行残留或后续给测试补清理.

## 测试复跑表

| 套件 | 命令 | 结果 | 退出码 | 证据 |
| --- | --- | --- | --- | --- |
| 语法 | `new vm.Script(主脚本)` | 通过, 939379 字符 | -- | [实测] |
| partlint | `node test/partlint.mjs` | 3 项通过, 0 违规; counts 74/352/285 | 0 | [实测] |
| fwlint | `node test/fwlint.mjs` | 377 文件零全角 (verdict 落盘前); 落盘后复跑 378 文件零全角 | 0 | [实测] |
| commentlint | `node test/commentlint.mjs` | 111 文件, 违规 5 处 (基线 32), 全为既有项 | 1 (既有违规) | [实测] |
| runall doc 组 | `node test/runall.mjs --only=doc` | SUMMARY 6/6 通过, 4.2s | 0 | [实测] |
| themelint | `node test/themelint.mjs` | 10 项一致 | 0 | [实测] |
| versionlint | `node test/versionlint.mjs` | 1.10.1 两处一致 | 0 | [实测] |
| docacheck | `node test/docacheck.mjs` | 36 条通过, 失败 0 | 0 | [实测] |
| synclive | `node test/synclive.mjs` | 120 通过 / 0 失败, 12s, 临时实例 8796/9340 | 0 | [实测] |
| setcheck (可选) | 隔离 8799 临时实例, `BASE=http://127.0.0.1:8799/ node test/setcheck.mjs` | 652 通过 / 6 失败, 6 条与 T-11 基线同名, 154s | 1 (基线 6 条) | [实测] |

说明: `commentlint` 与 `setcheck` 的退出码 1 分别来自既有 5 处注释违规与 T-11 已对照确认的 6 条空数据环境固有失败, 均非本次改动引入. `runall --only=doc` 在内部把 commentlint 判为 `[ok]` 并给出 SUMMARY 6/6.

## 未覆盖范围

- 未复跑其它浏览器组 (`admui`, `sethash`, `setovroot`, `setwrite`, `e2e`, `p1check`, `sbrealtime`, `logpoll`, `guardback` 等), 与报告 "未逐支复跑" 的范围一致.
- 行为等价以只读代码审阅 + `synclive` 浏览器回归 (含 5c dirty 门与 14 focus-only 焦点门) 为依据; 未对 4 个函数构造独立 DOM mock 做分支级单元测试; 未做人工浏览器交互走查.
- 未对 `SyncDom` 属性运行时被改写做注入实测; S1 为读码推断.
- 未核验报告中的历史过程数字 (如临时服务 PID 3084, 报告落盘时 server.out.log 129985 字节); 只核验当前磁盘状态与可复算数字.
- 未逐一判定 git status 中全仓既有未提交改动的归属 (T-12 之前的任务); 只确认 HEAD 未变, 暂存区为空, 本次无新增提交或仓库根多余文件.

## 验收者声明

- 本次为只读复核; 唯一写入的仓库文件是 `E:\LanShelf\docs\work\T-20261216-12\verdict.md`; 未修改 `public/index.html`, 未修改文档正文, 测试, `parts.json`, server.js, 托盘脚本.
- 未执行任何 git 写操作 (无 add / commit / push); 未写真实 `config/` 与真实 `logs/` (真实 `logs/server.out.log` 增长来自 PID 10724 自身运行); 未杀或重启 PID 10724 与 16420.
- 临时文件仅位于 `%TEMP%` 且已清理 (verify-t12-18.js, ls-sync-NsBzO6, ls-set-lDwmmo, t12-verify-setcheck-ed45d77b, 临时服务 PID 11524 已结束).
- 未在任何文件中写死账号口令; setcheck 与 synclive 均使用各自临时夹具/临时数据目录.
- 本文件使用 ASCII 标点; 写入后自跑 `node test/fwlint.mjs` 复核零全角 (378 文件零全角); 仓库其它文件未改.
