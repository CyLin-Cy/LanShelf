# T-20261216-26 任务包

状态: current

## 任务编号

T-20261216-26

## 目标

按 `D-20261216-04` 第 7 节 T-26 建议, 删除零调用的 `spConfirm` 函数并同步改写 `test/setcheck.mjs` 中钉住它的静态断言 (行为零变化):

1. 删除 `public/index.html` 中 `spConfirm` 函数及其文档注释 (现 10090-10100 行, 共 11 行, 含尾空行; 以磁盘实际定位为准). `spAsk` (紧随其后的输入框对话框函数, 其体内也有一处 `okText: okText || '确定'`) 与 `spDialog` / `spPermAsk` 均不动.
2. 同步 `test/setcheck.mjs` 的静态字面钉子 (现 6658-6661 行):
   - 旧: `ok(/okText: okText \|\| '确认'/.test(HTML_SRC) && (HTML_SRC.match(/okText: okText \|\| '确定'/g) || []).length === 2 && /id="spAskOk"[^>]*>确定</.test(HTML_SRC), '计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spConfirm+spAsk 确定)', '');`
   - 新: `okText: okText || '确定'` 计数由 `2` 改为 `1` (只剩 `spAsk`), 说明文字改为 `计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spAsk 确定)`. 其余两个子条件 (`okText: okText || '确认'` 存在, `id="spAskOk"[^>]*>确定` 存在) 保留.
   - `test/setcheck.mjs:1865` 的注释提到 spConfirm 是历史记录 (2026-11-02 从普通 spConfirm 换成提醒窗口), 属解释历史的注释, 不改 (或仅保留原样).
3. 重生成 `public/parts.json` 与 `PROJECT-MAP.md` (预期 658 函数 / 8 轮 / home 72 / set 325 / both 261, 以生成器为准; 顶层 let 121 不变).
4. 更新 4 个计数测试 (sputilcheck / syncgatecheck / syncwiringcheck / syncaliascheck) 659 -> 658 与 `test/runall.mjs` 4 条 note; syncaliascheck 的 CRLF 断言 21627 -> 21616 (以实际文件为准).
5. 文档记录: `docs/current/ARCHITECTURE.md` 第 7 节新增 T-26 行; `D-20261216-04` 头部再补 T-26 实施记录; `docs/work/T-20261216-26/` 任务包.

## 背景摘要

T-20261216-24 评估 (D-04) 确认 `spConfirm` (原 10100-10108, T-25 后 10091-10099) 零调用; 现行确认入口是 `spPermAsk` / `spAsk` / `spDialog`. 唯一阻碍删除的是 `test/setcheck.mjs` 6658-6661 的静态断言: `okText: okText || '确定'` 全文件出现 2 次 (原 spConfirm 10096/10105 + spAsk 10117/10126), 其中 `spConfirm` 删后剩 1 次 (`spAsk`). 该断言不涉及真实页面运行, 只是末尾字面钉子段; 改计数与说明不影响任何页面行为.

当前基线 (T-25 后): `public/index.html` 1310698 字节 `4AC6546D...0DAC6`, CRLF 21627, 659 函数 / 8 轮; `parts.json` 18458 `926047CF...20674` (659, 72/326/261); `PROJECT-MAP.md` 25041 `1E7266B5...A5EFA`; `test/setcheck.mjs` 487232 `E43E7EDD...062B` CRLF 7346; `docs/current/ARCHITECTURE.md` 29123 `32A63ABC...C1F9`; `D-04` 18048 `8B470A2D...7A45`; `server.js` 748735 `AE80B6A6...CB82`.

## 允许修改的文件

- `public/index.html` (仅删 spConfirm 注释+函数+尾空行; 保持 CRLF)
- `public/parts.json` / `PROJECT-MAP.md` (生成器重生成)
- `test/setcheck.mjs` (仅 6658-6661 静态断言: 计数 2 -> 1 与说明文字; 保持 CRLF)
- `test/sputilcheck.mjs` / `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs` / `test/syncaliascheck.mjs` (659 -> 658, counts, CRLF 行数)
- `test/runall.mjs` (4 条 note 659 -> 658)
- `docs/current/ARCHITECTURE.md` (第 7 节新增 T-26 行)
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` (头部补 T-26 记录)
- `docs/work/T-20261216-26/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-26/` (回滚快照 + MANIFEST)

## 只读范围

`server.js`, `src/`, `public/sp-util.js`, `public/app.css`, `tray*.ps1`, `tools/`, 其它测试与文档 (含 `test/setcheck.mjs:1865` 注释); 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不删 `spAsk` / `spDialog` / `spPermAsk` / `spDialogClose` 及其它对话框函数; 不改任何运行时行为.
- 不改 `test/setcheck.mjs` 其它断言与 1865 历史注释 (除说明文字中删去 spConfirm 名字外).
- 不删 `isProgramFilesDir`, `/api/play/background` 与 `background` 字段链, `fb-sp-logbig` 旧键清理, `permVer` / `STRICT_NEW_KEYS`.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-26/` 与 MANIFEST (含 config 8 项).
2. Node 脚本对 `public/index.html` 做唯一性断言的 CRLF 块删除 (注释 + 函数 + 尾空行, 约 11 行); 核对 `analyze()` 658 / 8 轮 / CRLF / 无 BOM.
3. Node 脚本改 `test/setcheck.mjs` 6658-6661: 计数 2 -> 1, 说明文字 `spConfirm+spAsk 确定` -> `spAsk 确定`; 核对 CRLF 7346 保持.
4. `node tools/dev/parts.mjs` 重生成 parts.json; `node tools/dev/gen-map.mjs` 重生成 PROJECT-MAP.md; 读取新 counts 更新 4 个测试与 runall note (CRLF 行数同步).
5. 更新 ARCHITECTURE 第 7 节与 D-04 头部记录.
6. 跑全套件 (静态 / 文档 / 浏览器), 记录到 `report.md`, 交独立验收.

## 验收标准

1. `public/index.html`: 不再定义 `spConfirm` (grep `function spConfirm` 0 处, 全文 `spConfirm` 0 处); `spAsk` / `spDialog` / `spPermAsk` 仍在; CRLF 全量 / 裸 LF 0 / 无 BOM; 行数 21627 -> 21616; `analyze()` 658 函数 / 8 轮 / counts 以 parts.json 为准 (预期 72/325/261); 主脚本 `vm.Script` 编译通过; 从快照按预期块删除重建与当前逐字节相等.
2. `test/setcheck.mjs`: 仅 6658-6661 改动; `okText: okText || '确定'` 计数断言为 1; `okText: okText || '确认'` 与 `id="spAskOk"` 子条件保留; CRLF 7346 / 裸 LF 0; `node --check` 通过.
3. `parts.json` 重生成 658 条, partlint 3/0; `PROJECT-MAP.md` 重生成与生成器输出一致.
4. 回归: `sputilcheck` 292/0 (658), `syncaliascheck` 58/0 (658 / CRLF 21616), `syncgatecheck` 31/0, `syncwiringcheck` 40/0, `partlint` 3/0, `tierlint` 108/0, `fwlint` 零全角, `commentlint` 5 处既有, `runall --only=doc` 6/6, `themelint` 10, `versionlint` 1.10.1, `docacheck` 36/0, `synclive` 120/0, `selftest` 284/0, `gracetailcheck` 33/0, `logpoll` 24/0, `node --check server.js` 0.
5. `setcheck` 隔离复跑 (可选但建议): 在 `%TEMP%\t26\run\` 建隔离实例 (端口 8799 或其它非 8787, LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA 全部临时目录), 确认 6658-6661 断言通过且 setcheck 结果与 T-25 基线同量级 (T-25 未跑 setcheck; 若跑需在报告中如实记录通过与失败项, 失败若为既有夹具差异需与 T-22 基线一致说明).
6. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变; `config/` 8/8; PID 10724/16420 存活; `test-manual/` 无 T-26 残留; 临时脚本只放 `%TEMP%\t26\`.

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
node test/gracetailcheck.mjs
node test/logpoll.mjs
node --check server.js
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节/SHA-256/行尾指标, 删行计数, 重建证明, setcheck 断言改动说明, analyze/parts 复算, 各套件结果, 隔离核对.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1310698 字节 `4AC6546D8BA9533535DD8F09B14F2B26D4D7D13B76F1221C2EEE75DC5630DAC6` CRLF 21627
- `public/parts.json` 18458 字节 `926047CF45B4843966733BAAF83FAD5AACAF0D57594218566D302E311E320674` (659, 72/326/261)
- `PROJECT-MAP.md` 25041 字节 `1E7266B5FEA74980F116D7C0B01E7B459B273AA2BB6451EB77996CA859DA5EFA`
- `test/setcheck.mjs` 487232 字节 `E43E7EDD9AA74B76475378077C8C32EC7AC1A87A2A2CA53E99AC2B4A3446062B` CRLF 7346
- `test/sputilcheck.mjs` 34427 `06136190223335D943B91D64681C887F19A89DCC3E74EDFBEB968300288979CB`
- `test/syncgatecheck.mjs` 8276 `90B245D750956D3013675C24C276F6E35261F37CEF25CE2D92E1DE57B46C3055`
- `test/syncwiringcheck.mjs` 7100 `CDA15B9FC60835257EF5A84FE9C328889DBF657E18A9195EAE532D82CD12B8B9`
- `test/syncaliascheck.mjs` 9137 `10FA51FFE79AE2B06E4CEF44C084002B51C04BC0B42A99EE3C34201C63975369`
- `test/runall.mjs` 48167 `03E60FAD96C2CB93B54E56D88A7E1C29DAF18DEF1E38E4AE0080098E1C503EFF`
- `docs/current/ARCHITECTURE.md` 29123 `32A63ABCB47A652BDA0D339033A23CF75596EB681640ED93C983FBF72DBAC1F9`
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` 18048 `8B470A2DA7867E01C4A6E4B62064C23AAC4CD3CAD17C1AF6A960BAF9A5157A45`
- `server.js` 748735 `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82`
- `public/sp-util.js` 42455 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59`
