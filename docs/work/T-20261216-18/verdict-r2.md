# T-20261216-18 验收结论 (第 2 轮, S-1 残留复验)

验收者: verifier-25
验收时间: 2026-12-16 15:12 +08:00
结论: PASS-WITH-NOTES
前次结论: RETURN (见 verdict.md, 唯一阻断项 S-1; 原件保留未改)

说明: 本轮只复验 S-1 (test-manual/diff-t18.mjs 残留) 的处置结果以及仓库是否还有其它 T-18 临时脚本残留; (a)-(e) 的独立实测结论沿用第 1 轮, 本轮已复核产物哈希与隔离状态未变.

## 1 复核项结果

### 1.1 S-1 残留删除确认 [实测]

- 声称: lead 已删除 `test-manual/diff-t18.mjs` (删除前 1097 字节 / mtime 15:03:57), 并确认 `test-manual/` 下无 `*t18*`, `*t17*`, `*t16*` 文件, 14:30 之后修改的文件为空, `git status --porcelain test-manual` 无输出.
- 实测:
  - `Test-Path test-manual\diff-t18.mjs` 为 False (ABSENT). 与 lead 声称一致. [实测]
  - 递归 `test-manual/` 按名称匹配 `t1[678]` (含 t16/t17/t18): 0 个命中. [实测]
  - 递归 `test-manual/` 中 `LastWriteTime >= 2026-12-16 14:30:00`: 0 个文件. [实测]
  - `git status --porcelain test-manual`: 无输出, exit 0 (test-manual/ 被 .gitignore 第 36 行忽略). [实测]
  - 附加: 递归 `test-manual/` 全部文件按内容 grep `T-20261216-18|rollback-T-20261216-18`: 0 个命中; 全仓递归按名称匹配 `20261216-18|diff-t18|t18` (排除 .git, node_modules, backup, docs): 0 个命中. [实测]
- 判定: S-1 已关闭. 残留文件确实已删除, test-manual/ 内无任何 T-18 临时脚本或引用 T-18 的脚本. [实测]

### 1.2 归属与时间线核对 [实测]

- 第 1 轮实测: 残留 `test-manual/diff-t18.mjs` 创建/修改于 2026-12-16 15:03:57 (+08:00), 而 T-18 `report.md` 落盘于 15:03:35 (+08:00). 本轮 lead 说明该脚本由 lead 本人在等待验收期间创建, 忘了在回报前删除. 时间线 (报告后 22 秒创建, 且不在员工允许修改的文件清单内) 与 lead 说明一致; 归属为 lead 的临时复核脚本, 非员工交付内容. [实测 + 推断]
- 判定: 残留不涉及产品代码与员工交付, 与本轮磁盘事实吻合.

### 1.3 产物未因处置而改变 [实测]

- `public/index.html`: 1324263 字节, SHA-256 `B12FB71644544AE46658E3B14F8DAEDFE31523C69D443F9BF2CA446496AC3DF0`, CRLF 21840, 裸 LF 0, 双 CR 0, 无 BOM, `SEC_RENDER` 0 次, `SEC_CONTAINERS` 0 次. 与第 1 轮相同. [实测]
- `public/parts.json`: 18914 字节, SHA `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`, 未变. [实测]
- `server.js`: 749145 字节, SHA `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`, 未变. [实测]
- `test/syncwiringcheck.mjs`: 7100 字节, SHA `0320F1A988FE03C1A5BDD0D06D698FFFFDEF9484808C5F94E0D753FE5D74056B`, 未变. [实测]
- `test/runall.mjs`: 48231 字节; `docs/current/ARCHITECTURE.md`: 19502 字节; `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 56087 字节; `test/sputilcheck.mjs` / `test/selftest.js` / `test/tierlint.mjs` / `test/commentlint.mjs` / `test/synclive.mjs`: 本轮未动, 与第 1 轮一致. [实测]
- 第 1 轮 `verdict.md` 原件保留: 13183 字节, SHA-256 `0C26F72E5D766103088768FD2F4B6B87C6AF9E18BAA0C11515B6A07AF43E142D`, mtime 2026-12-16 15:11:03.364 (+08:00), 与第 1 轮写入时相同. [实测]
- 判定: (a)-(e) 结论可沿用, 无新增文件改动.

### 1.4 隔离状态 [实测]

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit. [实测]
- 真实 `logs/`: admin-audit.log 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; server.diag.log 175266; server.err.log 0; tray.log 131897; server.out.log 164900 (mtime 15:04:53, 既有 PID 16420 轮询, 本窗口未增长). [实测]
- `config/` 8 文件字节数与 SHA-256 对照 T-18 MANIFEST: 8/8 一致, 0 不符. [实测]
- `backup/rollback-T-20261216-18/`: 12 个快照文件 + MANIFEST (13 文件), 快照字节数与 SHA-256 对照 MANIFEST 12/12 一致. [实测]
- PID 10724 与 16420 存活. [实测]
- T-18 快照建立时间 (06:59:21.473Z) 之后被修改/新增的文件 (排除 .git, node_modules) 共 12 个: backup 两个快照文件与 MANIFEST (06:59:21.473Z), public/index.html (07:00:20Z), test/syncwiringcheck.mjs 与 test/runall.mjs (07:00:57Z), docs/work/T-20261216-18/brief.md (07:01:08Z), ARCHITECTURE 与 D-02 (07:03:15Z), task report.md 与 status.md (07:03:35Z), logs/server.out.log (07:04:53Z), docs/work/T-20261216-18/verdict.md (07:11:03Z). 相对第 1 轮只少了被删除的 `test-manual/diff-t18.mjs`. 无其它残留文件. [实测]
- 判定: 隔离状态吻合, T-18 临时文件残留为 0.

## 2 发现的问题

- S-1 (已关闭, 本轮复验通过): `test-manual/diff-t18.mjs` 残留. 处置: lead 已删除; 本轮实测该文件不存在, `test-manual/` 内无 `*t16*`/`*t17*`/`*t18*` 名称文件, 无 14:30 之后修改的文件, 内容 grep 无 T-18 引用; 全仓按名称亦无 `20261216-18`/`t18` 临时脚本残留. 归属为 lead 的临时复核脚本, 不涉及产品代码. 无需进一步修改. [实测]
- 无其它阻断项.

非阻断观察 (不阻断结案):

- N-1 fwlint 扫描文件数动态变化 (随 docs 新增), 以每次运行输出为准; 不在文档固化数字. [实测]
- N-2 `logs/server.out.log` 由既有 PID 16420 轮询 `/api/stats` 增长, 属运行实例行为; 不变性判据为 4 个静态日志加 admin-audit.log SHA. [实测]
- N-3 第 1 轮 `report.md:56` "本轮临时脚本已删" 在报告落盘时点 (15:03:35) 为真, 残留为 22 秒后 lead 创建, 非报告误述; 任务包验收标准 5 "test-manual/ 无 T-18 临时脚本残留" 在验收时点现已成立. 不要求回改 report.md 或 status.md (阶段字段属管理者结案职责). [实测 + 推断]

## 3 未能验证的部分

- 未复跑 12 支套件: 本轮只删除 test-manual/ 下一个被 .gitignore 忽略的临时脚本, 产品文件与测试文件哈希全部与第 1 轮相同 (1.3 节); 第 1 轮已实测全部套件结果 (syncwiringcheck 40/0, sputilcheck 180/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有 exit 1, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0). [实测范围说明]
- 未验证 lead 删除命令本身 (`Remove-Item`), 只验证删除后的磁盘状态: 文件不存在且无其它残留. [实测]
- 8787 真实实例只读确认 PID 存活, 未读取其进程内状态. [实测]

## 4 结论理由

第 1 轮唯一阻断项 S-1 已由 lead 处置: `test-manual/diff-t18.mjs` 实测已不存在, `test-manual/` 内 `*t16*`/`*t17*`/`*t18*` 名称文件 0 个, 14:30 之后修改文件 0 个, 内容 grep 无 T-18 引用; 全仓 (排除 backup/docs/.git) 按名称无 `20261216-18`/`t18` 临时脚本残留; git status test-manual 无输出. 产物与测试文件哈希 (`public/index.html` 1324263 / `B12FB716...C3DF0`, `parts.json` `C63368A3...3265F`, `server.js` `B8147101...4DD9`, `syncwiringcheck.mjs` `0320F1A9...056B`) 与第 1 轮一致, (a)-(e) 实测结论沿用; HEAD 无新 commit, config 8/8, backup 12/12, PID 10724/16420 存活, 静态日志与 admin-audit.log SHA 未变; 第 1 轮 `verdict.md` 原件保留未覆盖. 无其它阻断项. 剩余 N-1/N-2/N-3 为非阻断观察, 故本轮结论为 PASS-WITH-NOTES.
