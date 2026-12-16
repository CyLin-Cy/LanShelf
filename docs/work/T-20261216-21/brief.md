# T-20261216-21 任务包

状态: current

## 任务编号

T-20261216-21

## 目标

按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件) 第 3 片: 把 `public/index.html` 中 6 个单元原样迁入 `public/sp-util.js`, 行为零变化, 并同步回归断言与文档:

- `SUB_CODEC_NAME` (const 查找表) + `subCodecName(codec, image)` (函数)
- `AUDIO_CODEC_NAME` (const 查找表) + `audioCodecText(t, fallback)` (函数)
- `spEsc` (顶层 const 箭头函数) + `spUsersBrief(users)` (函数, 依赖 `spEsc`)

共 3 个顶层 `function` 声明 + 1 个 const 箭头函数 + 2 个 const 常量. `public/index.html` 不再定义这 6 个名字; `sp-util.js` 成为它们的唯一定义处, `index.html` 的调用点保持原样 (经典 script 全局词法环境可见).

## 背景摘要

T-20261216-16 (第 1 片) 与 T-20261216-17 (第 2 片) 已把 37 个单元 (36 函数 + `NAME_JUNK`) 迁入 `public/sp-util.js`; 当前 T-20 结案态: `public/index.html` 1324770 字节, 675 个顶层函数, `parts.json` counts 74 / 328 / 273, `sp-util.js` 28736 字节 529 行. T-17 报告记录: `audioCodecText` 依赖 `AUDIO_CODEC_NAME`, `subCodecName` 依赖 `SUB_CODEC_NAME`, `spUsersBrief` 依赖 `spEsc` 故当时未迁. 本片把依赖的常量与 `spEsc` 一并迁出, 使闭包干净.

当前 (T-21 改动前) 位置 (T-20 后): `SUB_CODEC_NAME` 约 5945 行, `subCodecName` 5957 行, `AUDIO_CODEC_NAME` 6014 行, `audioCodecText` 6062 行, `spEsc` 8731 行, `spUsersBrief` 12571 行 (以磁盘 grep 为准). `spEsc` 在 `index.html` 被约 181 处调用, 均为调用点, 不随定义位置变化. `test/setcheck.mjs:7317/7318/7320` 的静态钉子是调用点源码文本 (`spEsc(label) + ...` 等), 调用点未动故不受影响; `test/sputilcheck.mjs` 的 675 计数断言与 `syncgatecheck` / `syncwiringcheck` / `syncaliascheck` 的函数计数需随 675 -> 672 更新.

## 允许修改的文件

- `public/index.html` (删除 4 个代码块及其紧邻文档注释; 行尾保持 CRLF)
- `public/sp-util.js` (追加 6 个单元, 逐字搬移, 仅行尾 LF; 文件头说明更新)
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重生成: 预期 672 函数, 74/327/271)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重生成)
- `test/sputilcheck.mjs` (新增 MOVED3 6 单元 + P3 输出基线 SHA 对拍; 675 -> 672)
- `test/syncgatecheck.mjs` (函数计数 675 -> 672)
- `test/syncwiringcheck.mjs` (函数计数 675 -> 672)
- `test/syncaliascheck.mjs` (函数计数 675 -> 672)
- `test/runall.mjs` (sputilcheck 等 note 文字更新: 新单元数 / 672)
- `docs/current/ARCHITECTURE.md` (第 7 节新增 T-21 行; 历史行不改)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` (头部实施记录 T-21)
- `docs/work/T-20261216-21/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-21/` (回滚快照 + MANIFEST)

## 只读范围

`server.js`, `src/`, `public/app.css`, `tray*.ps1`, `test/synclive.mjs`, `test/gracetailcheck.mjs`, `test/logpoll.mjs`, `test/setcheck.mjs`, `test/selftest.js` 及其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不迁 `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `subLabel` / `spWhoTag` (依赖 `LANG_NAME` / 其它函数, 留给后续片).
- 不改任何函数体语义与调用点; 不改 `spEsc` / `spUsersBrief` 对 HTML 字符串的输出.
- 不新增或删除 `sp-util.js` 已迁出的 37 个单元; 不修改 `server.js`.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-21/` 与 MANIFEST (含改动前哈希与 config 8 文件哈希).
2. Node 脚本按行提取 4 个区块 (5941-5968, 6012-6017, 6060-6079, 8731-8732, 12566-12578 含前后空行边界核对), 断言每块在原文唯一; 写入 `sp-util.js` 末尾 (CRLF -> LF); 从 `index.html` 删除对应区间并保持 CRLF.
3. 用迁移前实现 (`backup/rollback-T-20261216-21/public__index.html`) 在 vm 中计算 4 个函数/常量的输出序列 SHA 基线, 内嵌进 `test/sputilcheck.mjs`; 迁移后再对拍 0 差异.
4. `node tools/dev/parts.mjs` 重生成 `parts.json`; `node tools/dev/gen-map.mjs` 重生成 `PROJECT-MAP.md`.
5. 更新 4 个测试的函数计数断言 (675 -> 672) 与 `runall` note; 更新 `ARCHITECTURE.md` 与 `D-02`.
6. 跑全套件 (静态 / 文档 / 浏览器), 记录到 `report.md`; 交独立验收.

## 验收标准

1. `public/index.html`: 不再定义 `SUB_CODEC_NAME` / `subCodecName` / `AUDIO_CODEC_NAME` / `audioCodecText` / `spEsc` / `spUsersBrief` (grep 定义 0); 调用点数量与位置不变 (例如 `spEsc(` 调用 ~181 处仍全在); CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM; `vm.Script` 编译主脚本通过; `analyze()` 672 函数 / 8 轮 / 预期 74-327-271; `parts.json` 重生成后 partlint 3/0.
2. `public/sp-util.js`: 新含 6 单元 (3 函数声明 + 1 const 箭头 + 2 const 表), 逐字自 index.html 搬移仅换行尾; 文件 LF / 无 BOM / 无全角; 沙箱可执行; 不含 `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history` 标识符; 文件内函数定义总数 36 -> 39.
3. 行为对拍: 迁移前 (快照) 与迁移后 (`sp-util.js` + index.html 主脚本上下文) 对 `subCodecName` / `audioCodecText` / `spEsc` / `spUsersBrief` 各 30+ 组输入输出逐项相等, 输出序列 SHA-256 与内嵌基线一致; 原 37 单元基线 180 条全绿.
4. 回归: `sputilcheck` 全绿; `syncaliascheck` 全绿; `syncgatecheck` 全绿; `syncwiringcheck` 全绿; `partlint` 3/0; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 仅既有 5 处; `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0; `selftest` 284/0; `node --check server.js` 0.
5. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 静态文件不变 (admin-audit SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; server.out.log 可能由既有 PID 16420 轮询增长, 仅观察); `config/` 8 文件哈希与 T-21 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-21 临时脚本残留; 临时脚本只放 `%TEMP%\t21\`.

## 检查命令

```text
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/partlint.mjs
node test/tierlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
node test/selftest.js
node --check server.js
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节 / SHA-256 / 行尾指标, 各文件替换计数, 迁移前后 vm 对拍结果与 SHA 基线, 各套件通过 / 失败数与退出码, 隔离核对结果.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1324770 字节 SHA-256 `2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868` CRLF 21844 / 裸 LF 0 / 双 CR 0 / 无 BOM
- `public/sp-util.js` 28736 字节 SHA-256 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2` (LF 529 行)
- `public/parts.json` 18914 字节 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F` (675, 74/328/273)
- `server.js` 749145 字节 `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C`
- `PROJECT-MAP.md` 25291 字节 `94BAB548590170E2FC42B7FF8B2E380EE9FDE821793F6EFDC980D0B71720D590`
- `test/sputilcheck.mjs` 17251 字节 `26F2115B557953C74602320C72E2F7CD98AB61DE755DBD4A36653055A59AB289`
- `test/syncgatecheck.mjs` 8276 字节 `EF4FF42389BB47192F67B1B6C71274207597F0502F39A64770856F4BE02F21E4`
- `test/syncwiringcheck.mjs` 7100 字节 `0320F1A988FE03C1A5BDD0D06D698FFFFDEF9484808C5F94E0D753FE5D74056B`
- `test/syncaliascheck.mjs` 9137 字节 `AA7E991BCA42400F30F3451E6E85E7F5E7F78AF57824BEC463B74F28EAB471F4`
- `test/runall.mjs` 48840 字节 `483D5FADD17EF6967E1045A8A5A908A654AA6A7C2144E8F06DA5EB4581784628`
- `docs/current/ARCHITECTURE.md` 20993 字节 `FCF9158589217C794195B2D9F6E87DF94170188F16D2F36427696D07364C1A25`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 57112 字节 `3C223F6781C1D26D7208ECE8157B03F7C756CF4F30486B1C6FE10C7537C3F6B1`
- 回滚快照目录 `backup/rollback-T-20261216-21/` (含 MANIFEST, config 8 文件哈希)
