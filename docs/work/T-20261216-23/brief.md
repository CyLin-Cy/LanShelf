# T-20261216-23 任务包

状态: current

## 任务编号

T-20261216-23

## 目标

按 `D-20261216-02` 第 10 节第 4 条 "批次 D (删旧兼容) 延后" 的前置工作与 `docs/current/CONFLICTS.md` open 项, 完成一批纯文档与注释的漂移清理 (零行为变化):

1. `README.md`: 修正 `npm test` 入口说明 (`runall` 而非 `selftest`); 删除 `node --test test/` 推荐与 "八个分区" 固定数字; 把远程管理员段改写为按 `ADMIN_PERM_DEFAULTS` 的 19 项实际口径 (默认开 6 / 关 13, 逐项名称含 `grantRole` / `adminAcct` / `roots` / `auditDel` / `chanCtl` / `sessTtlCtl` / `logRaw` / `kickOthers` / `kickBatch` / `permits` 等), 审计说明改为 "可查看下载, 删除需 `auditDel` 且补留痕", 并链接 `ARCHITECTURE.md` 4.1 权限单项表.
2. `docs/current/ARCHITECTURE.md`: 第 4 节新增 4.1 远程管理员权限单项表 (19 行, 与 `server.js` `ADMIN_PERM_DEFAULTS` 逐项核对) 与 T-23 实施记录.
3. `test/README.md`: 修正 `node --test` 与 `NODE_TEST_CONTEXT` 下 SKIP 的说明; 删除 "约 5 分钟 / 11 支套件 / 153.6s / 657 条 / 42 处" 等固定历史数字; 删除重复的 `trayhealthcheck.mjs` 行; 按 `test/statscheck.mjs` 重写被乱码 (`?????`) 的 `statscheck` 行; 重写隔离性一节为按 `base: false` / `base: true` / 真机取证分类的真实口径; 环境变量表补 `SB_BASE` / `P1_BASE` 行.
4. `public/index.html`: 头部主题注释改指 `test/themelint.mjs` 入口; `cue 是八个分区` 改为 "九个设置分区" (实测 9 个 `section.sp-sec`). 仅注释改动, CRLF 保持.
5. `server.js`: 清理 14 项权限旧注释为当前 19 项 / 符号口径 (`admPerm` 头注释,`sessionsView` / `auditDel` / `audit` / `grantRole` / `look` / `search` / `roots` / `browse` / `log` 注释), 并把 `writeFileAtomic(715)` 旧行号注释改为符号引用. 仅注释改动.
6. `test/runall.mjs`: 头部与 `GROUPS` 注释去掉固定耗时 / 套件数 / 断言数; `admsec` 注释更新为 "2026-12-10 曾 2 失败, 后续整改后复测 212/0, 条目属默认全量"; `SUITES` 条目本身不动.
7. `docs/current/CONFLICTS.md`: C-01..C-08, C-10, C-11, C-12, C-14, C-15, C-16, C-17 标 fixed (写明验证命令与结果), C-09 改写为已修正文档口径并注明代码层 env 变量名未统一属另案, C-18 标 proposed 并写明未新增 lint.

## 背景摘要

T-20221216-22 结案态: `public/index.html` 1311435 字节 SHA `F677045C...20346` 661 函数, `public/sp-util.js` 42455 字节 57 顶层名字, `parts.json` 661 (73/327/261). 此时 `README.md` 仍有 "npm test 等价 selftest" / "node --test test/" / "八个分区" / "远程管理员不能授予管理员" / "网页只能看不能删审计" 等与当前实现不符的描述; `test/README.md` 有 `statscheck` 行乱码,`trayhealthcheck` 重复行,固定历史数字与不实的隔离性声明; `public/index.html` 头部主题注释称对拍脚本已删除 (实际存在 `themelint` 并在 doc 组运行), "八个分区" 与实际 9 个分区不符; `server.js` 多处注释仍写 "14 项权限" (现 `ADMIN_PERM_DEFAULTS` 19 项) 与 `writeFileAtomic(715)` 旧行号; `runall.mjs` 头部与分组注释有固定历史数字与过时 admsec "已知未绿" 注释. 本轮逐项按当前源码核对后修正.

## 允许修改的文件

- `README.md`
- `test/README.md`
- `public/index.html` (仅注释 2 处)
- `server.js` (仅注释)
- `test/runall.mjs` (仅注释)
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md`
- `docs/work/T-20261216-23/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-23/` (回滚快照 + MANIFEST)

## 只读范围

`public/sp-util.js`, `public/parts.json`, `src/`, `public/app.css`, `tray*.ps1`, `test/` 下其它脚本与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不改任何运行时代码逻辑, 函数签名, 断言语义; `SUITES` 与 `GROUPS` 条目本身不动.
- 不删除或修改测试断言, 不重命名套件; 不改 `CONFLICTS.md` 以外的新冲突.
- 不处理 C-09 的代码层 env 变量名统一, 不新增文档一致性 lint (C-18 留 proposed).
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-23/` (7 文件: `README.md`, `test/README.md`, `public/index.html`, `server.js`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`; 后三者的改动前状态由 T-22 快照按已记录改动重建并核对哈希) 与 MANIFEST (含 config 8 项).
2. 先在源码中核对权限表事实: 从 `server.js` 抽 `ADMIN_PERM_DEFAULTS` 实测 19 键 (默认开 6: `log audit look cache search play`; 默认关 13: `logRaw sessionsView roots browse browseopts grantRole adminAcct chanCtl sessTtlCtl auditDel kickOthers kickBatch perms`), 逐项核对服务端 `admPerm(req, key)` 闸位置.
3. 逐文件按锚点做精确替换 (每处先断言锚点唯一), 文档/注释全部 ASCII 标点.
4. 跑全套检 (fwlint / doc 6/6 / 结构测试 / 浏览器回归), 记录到 `report.md`; 交独立验收.

## 验收标准

1. `public/index.html`: 仅注释 2 处改动, CRLF 21644 / 裸 LF 0 / 无 BOM, `analyze()` 661 函数 / 8 轮, 主脚本 `vm.Script` 编译通过; `server.js`: `node --check` 0, 仅注释改动, `ADMIN_PERM_DEFAULTS` 等 token 流不变.
2. `README.md`: `npm test` 等于 `runall`; 无 `node --test test/` 推荐; 无 "八个分区渲染"; 远程管理员段列全 19 项且默认态与 `ADMIN_PERM_DEFAULTS` 一致; 审计说明含 `auditDel` 与留痕.
3. `ARCHITECTURE.md` 4.1 表 19 行与源码键一一对应; `test/README.md` 无 `?????` 乱码, `trayhealthcheck` 行仅 1 条, 无固定历史数字, 隔离性分类与源码一致 (base:true 15 项 / base:false 等).
4. `CONFLICTS.md` 中 C-01..C-08, C-10..C-12, C-14..C-17 为 fixed 且带验证命令; C-09 fixed (文档口径), C-18 proposed; 无 open 项残留 (除无).
5. 套件: `sputilcheck` 292/0, `syncaliascheck` 58/0, `syncgatecheck` 31/0, `syncwiringcheck` 40/0, `partlint` 3/0, `tierlint` 108/0, `fwlint` 零全角, `commentlint` 仅既有 5 处, `runall --only=doc` 6/6, `themelint` 10, `versionlint` 1.10.1, `docacheck` 36/0, `synclive` 120/0, `gracetailcheck` 33/0, `logpoll` 24/0, `selftest` 284/0, `admcheck` 66/0, `admsec` 212/0, `runall --only=admsec` 1/1.
6. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变 (server.out.log 由既有 PID 16420 轮询增长, 仅观察); `config/` 8 文件与 T-23 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-23 残留; 临时脚本只放 `%TEMP%\t23\`.

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
node test/commentlint.mjs
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/partlint.mjs
node test/tierlint.mjs
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
node test/gracetailcheck.mjs
node test/logpoll.mjs
node test/selftest.js
node test/admcheck.mjs
node test/admsec.mjs
node test/runall.mjs --only=admsec
node --check server.js
node --check test/runall.mjs
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节 / SHA-256 / 行尾指标, 每文件改动摘要, 权限表 19 项与源码对账结果, token 流对比, 各套件通过 / 失败数与退出码, 隔离核对结果.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `README.md` 23728 字节 `CFA5F456E89626D8E6366353FD743B80C647985A97C533700150DB57A5E759E1`
- `test/README.md` 39164 字节 `31B96A9192238D583B9066E99621AC9C349E6C6C629DDCEC94AB379D96633E28`
- `public/index.html` 1311435 字节 `F677045C4D2D2BADEB519B49061D853FF2C90C115E45A1BD31A3EB43F2320346`
- `server.js` 749145 字节 `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C`
- `test/runall.mjs` 48894 字节 `4CD9801EB2453A7BC4F335FC55126CDAD252B7BCD7FAC81D5F48B51AFE70B73E`
- `docs/current/ARCHITECTURE.md` 22964 字节 `AA8FA00C6EF234B577C13258FB7ACF670209AF34D1E20E4F47E86033E571D277`
- `docs/current/CONFLICTS.md` 22342 字节 `8FC7DC8FD3D1D1F3748ACCC92B8EDC536D129B93BCFA955A9B59AF8D93733F9E`
- `public/parts.json` 18514 字节 `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4`; `public/sp-util.js` 42455 字节 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59`
- 回滚快照目录 `backup/rollback-T-20261216-23/` (含 MANIFEST, config 8 文件哈希)
