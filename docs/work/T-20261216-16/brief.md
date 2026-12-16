# T-20261216-16 任务包

状态: current

## 任务编号

T-20261216-16

## 目标

按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件), 第 1 片把 `public/index.html` 中 4 个闭包干净候选及其私有助手 (共 7 个单元) 迁出到新文件 `public/sp-util.js`, 经经典 `<script src="/sp-util.js">` 载入, 行为零变化.

迁出单元:
- `NAME_JUNK` (const Set) + `prettyName` (含文档注释)
- `commonNamePrefix`
- `extSubLabels` (含文档注释)
- `spCacheAgo` (含文档注释)
- `spFsBar` (含文档注释)
- `spMoreIcon` (含文档注释)

不迁: `shortName` 上方 4435-4436 的旧 doc 注释 (属 shortName), 以及其余任何函数.

## 背景摘要

`D-20261216-02` 5.1 实测: 口径 B 的 208 个里按闭包 (仅顶层 function 为边) 干净的有 130 个; 前 15 里 4 个候选 `prettyName` / `spFsBar` / `spCacheAgo` / `extSubLabels` 闭包零脏成员. 本任务为批次 A 第一片, 只动这 4 个及其私有助手, 不扩大候选池.

## 允许修改的文件

- `public/sp-util.js` (新建)
- `public/index.html` (删除 7 单元; 主脚本 `<script>` 前插入 `<script src="/sp-util.js"></script>`)
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重生成)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重生成, 可选)
- `server.js` (静态路由 `/sp-util.js`; `serveSettings` 派生文档包含该 script 标签)
- `test/sputilcheck.mjs` (新建: 纯函数快照 + 静态接线断言)
- `test/selftest.js` (桩服务加 `/sp-util.js` 路由)
- `test/tierlint.mjs` (spFsBar 元检查改从 sp-util.js 读取)
- `test/commentlint.mjs` (CODE_FILES 加 `public/sp-util.js`)
- `test/runall.mjs` (SUITES 加 sputilcheck)
- `docs/current/ARCHITECTURE.md` 第 7 节 (加 T-16 行)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 头部实施记录
- `docs/work/T-20261216-16/` 下 `brief.md`, `report.md`, `status.md`
- `backup/rollback-T-20261216-16/` (回滚快照)

## 只读范围

`src/`, `tray*.ps1`, 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420; `tools/dev/parts.mjs` 与 `gen-map.mjs` 本体; 其它测试与文档.

## 明确排除

- 不删 `SP.sync` 别名, 不清注释 5 处 `SP.sync`, 不改 5.2 第 3/4/5 步.
- 不改 4 个函数与 3 个私有助手的函数体逻辑 (字节级原样搬移).
- 不 commit / push.
- 不杀或重启真实服务; 探针必须隔离.

## 做法

1. 回滚快照: `backup/rollback-T-20261216-16/` 收录改动前文件与 `config/` 基线哈希 (MANIFEST.json).
2. 用 Node 脚本按当前行号切出 7 个单元写入 `public/sp-util.js` (LF, 无 BOM, ASCII 标点), 并从 `public/index.html` 删除对应行 (保持 CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM).
3. `index.html` 主脚本前插入 `<script src="/sp-util.js"></script>` (CRLF).
4. `server.js`: `/app.css` 路由旁加 `/sp-util.js` 静态路由 (text/javascript; charset=utf-8, no-cache, 走 serveStatic 的 ETag/gzip); `serveSettings` 组装文档在 `mainJs` 前加 `<script src="/sp-util.js"></script>\n`.
5. 测试/工具同步: selftest 桩, tierlint 元检查, commentlint CODE_FILES, runall SUITES 加 sputilcheck; 新套件断言函数输出与迁移前基线逐项一致, 且 index.html 不再定义这 6 个函数.
6. `node tools/dev/parts.mjs` 重生成 `parts.json`; 视需要 `node tools/dev/gen-map.mjs` 重生成 `PROJECT-MAP.md`.
7. 更新 ARCHITECTURE 第 7 节与 D-02 实施记录.

## 验收标准

1. `public/sp-util.js` 存在且只含 7 单元 (NAME_JUNK + 6 函数), 函数体与搬迁前逐字一致; LF, 无 BOM, 无全角标点.
2. `public/index.html` 不再有 `function prettyName(` / `function commonNamePrefix(` / `function extSubLabels(` / `function spCacheAgo(` / `function spFsBar(` / `function spMoreIcon(` 定义与 `const NAME_JUNK =`; 主脚本前有 `<script src="/sp-util.js"></script>`; 行尾 CRLF 全量 (原 22348 减少被删行数), 裸 LF 0, 双 CR 0, 无 BOM.
3. 函数输出逐项匹配 `test/sputilcheck.mjs` 中的基线 (prettyName 16 例, extSubLabels 7 例, spFsBar 2 例, spMoreIcon 1 例, spCacheAgo 7 例) [实测].
4. vm 沙箱中先执行 sp-util.js 再执行引用这些函数的片段, 全部可解析可调用; 同一沙箱执行 `analyze()` 仍通过 `vm.Script` 编译.
5. `analyze()` 顶层函数 711 -> 705; parts.json 重生成后 `partlint` 3/0 (counts 随之更新); `vm.Script` 编译主脚本通过.
6. `node tools/dev/parts.mjs` 重生成后 `parts.json` 中不再含这 6 个函数名.
7. `server.js` 含 `/sp-util.js` 静态路由且 `serveSettings` 输出含该 script 标签; 隔离实测 `/sp-util.js` 200 且 Content-Type 为 `text/javascript; charset=utf-8`, `/` 与 `/settings` 正文含该 script 标签 [按隔离方式实测].
8. 测试: `node test/sputilcheck.mjs` 全绿; `node test/tierlint.mjs` 全绿; `partlint` 3/0; `fwlint` 零全角; `commentlint` 不新增违规 (基线 5 处); `runall --only=doc` 6/6; `themelint` 10 项; `versionlint` 1.10.1; `docacheck` 36/0; `gzipcheck` 全绿 (隔离日志目录); `synclive` 120/0; `selftest.js` 全绿 (或说明环境缺失).
9. 真实 `logs/` 未新增写入 (`admin-audit.log` 18212 字节 / `C6E29767...A41C` 不变; `server.diag.log` 175266 字节不变; `server.err.log` 0 字节), `config/` 8 文件哈希与 MANIFEST 一致; PID 10724/16420 存活; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 未 commit.

## 检查命令

```text
node test/sputilcheck.mjs
node test/tierlint.mjs
node test/partlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/gzipcheck.mjs   (前置: LANSHELF_LOG_DIR 与 LOCALAPPDATA 指向临时目录)
node test/synclive.mjs
node test/selftest.js
```

## 证据要求

结论标 `[实测]` / `[读码]`; 给出迁移前后哈希/字节/行尾指标, 顶层函数计数, 各套件通过/失败数, 隔离核对结果.

## 基线

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 改前 1352419 字节, SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`, CRLF 22348 / 裸 LF 0 / 双 CR 0 / 无 BOM
- `server.js` 748742 字节 SHA-256 `25511E7C8ACCE6C3603FA8412BB8B875122BBC4EB20D730CBD2E3CFE96F61C5B`
- `test/selftest.js` 148809 `D14DC9E341C9BD10B0D6E8D27DAB4343117328CE8CDA57018E8948A81E4ACDAF`
- `test/tierlint.mjs` 20063 `89B4CDCB8C658A3769EFAD5A8596CCF3F4710116E982DBFC2BD053F2EE34E7FE`
- `test/commentlint.mjs` 15059 `356856087F5B0F522EEC296680C5EDD227D961D0A2EFF26BE0C5BDEC020A7477`
- `test/runall.mjs` 47580 `A51781D7AA69B18389637B6BC59720867A300ACF90C8C21B5D8FDAAC36924F26`
- `public/parts.json` 19835 `81A769FB1E6638D583C1DF2597D1BCECC0EDE14EE752295CC5499F4761B66AE2` (counts home 74 / set 352 / both 285, 711 函数)
- `docs/current/ARCHITECTURE.md` 16629 `4258AA723A29CDD10B742A8C47CD46C3A822AD8355D957056BFA906F9BE102E2`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 54361 `391032C0C09528480CEE181042CF982BA13623FA0EEE1040D28EDDDC093224F2`
- `PROJECT-MAP.md` 26057 `6CD11399BFB472BF2FB1C3D103CA2FC1EB130E94F29307D1EA7ABD77CA432BD0`
- 回滚快照 `backup/rollback-T-20261216-16/` (MANIFEST.json 含配置基线哈希)
