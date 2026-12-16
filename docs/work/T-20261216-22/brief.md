# T-20261216-22 任务包

状态: current

## 任务编号

T-20261216-22

## 目标

按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件) 第 4 片: 把 `public/index.html` 中连续的 14 个语言/音频标签单元原样迁入 `public/sp-util.js`, 行为零变化, 并同步回归断言与文档:

- 3 个 const: `LANG_NAME` (27 键语言表), `ZH_HANS_RE`, `ZH_HANT_RE`
- 11 个 function: `subLabel` / `unsupToastText` / `unsupTitleText` / `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `audioTrackParts` / `audioBadges` / `pickInitialAudio`

这些单元依赖 T-21 已迁入 `sp-util.js` 的 `subCodecName` / `audioCodecText` / `audioBitrateText`, 迁出后闭包在 `sp-util.js` 内自足; 不触达 DOM / SP / 状态.

## 背景摘要

T-20261216-21 已把 `spEsc` / `subCodecName` / `audioCodecText` / `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME` / `spUsersBrief` 迁入 `public/sp-util.js` (现 33038 字节, LF, 43 个顶层名字), `public/index.html` 现 1320615 字节, 21774 行 CRLF, 672 个顶层函数, `parts.json` counts 74 / 327 / 271. 当前 `public/index.html` 中 `subLabel` 起于 5946 行, `pickInitialAudio` 止于 6069 行 (上方 5940 行为空行, 下方 6070 行为空行, 6071 行起为 `renderSubMenu` 注释), 恰好是连续的 11 个 function + 3 个 const (含各自文档注释, 共 129 行正文 5941-6069). 迁出后 `parts.json` 预期 661 函数 (11 个 function 移除), 归属需由生成器重算.

测试影响: `test/selftest.js` 经页面运行时调用 `zhHintFromTitle` (6 处) 与 `pickInitialAudio` (6 处), `test/mobilecheck.mjs` 注释提到 `pickInitialAudio` 1 处; 这些名字在 `sp-util.js` 仍是全局 function 声明, 运行时可见性不变. `test/sputilcheck.mjs` 的 672 计数断言与 `syncgatecheck` / `syncwiringcheck` / `syncaliascheck` 的函数计数需随 672 -> 661 更新; `test/synclive.mjs` 无这些名字.

## 允许修改的文件

- `public/index.html` (删除 5941-6070 行: 14 单元的文档注释与定义 + 末尾 1 空行; 保持 CRLF)
- `public/sp-util.js` (追加 14 单元, 逐字搬移, 仅 LF; 文件头说明更新)
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重生成: 预期 661 函数)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重生成)
- `test/sputilcheck.mjs` (新增 MOVED4 14 单元 + 第 4 片输出基线 SHA 对拍; 672 -> 661)
- `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs` / `test/syncaliascheck.mjs` (函数计数 672 -> 661, 以及 syncaliascheck 的 CRLF 断言)
- `test/runall.mjs` (sputilcheck 等 note 文字更新)
- `docs/current/ARCHITECTURE.md` (第 7 节新增 T-22 行)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` (头部实施记录 T-22)
- `docs/work/T-20261216-22/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-22/` (回滚快照 + MANIFEST)

## 只读范围

`server.js`, `src/`, `public/app.css`, `tray*.ps1`, `test/selftest.js`, `test/mobilecheck.mjs`, `test/synclive.mjs`, `test/gracetailcheck.mjs`, `test/logpoll.mjs`, `test/setcheck.mjs` 及其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不改任何函数体语义与调用点 (`subLabel` 2 处, `unsupToastText` 2, `unsupTitleText` 3, `langName` 2, `subLangName` 2, `zhHintFromTitle` 1, `langHintOfLabel` 2, `audioLabelOf` 1, `audioTrackParts` 1, `audioBadges` 1, `pickInitialAudio` 1 及其他引用).
- 不迁 `renderSubMenu` / `subNameSpans` / `esc` 等非纯函数; 不动 `sp-util.js` 已有的 43 个顶层名字.
- 不新增或删除其它顶层函数; 不修改 `server.js`.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-22/` 与 MANIFEST (含改动前哈希与 config 8 文件哈希).
2. Node 脚本按行提取 `public/index.html` 5941-6069 行区块 (逐行断言起止边界), 写入 `sp-util.js` 末尾 (CRLF -> LF); 从 `index.html` 删除 5941-6070 行 (含末尾空行) 并保持 CRLF.
3. 用迁移前实现 (`backup/rollback-T-20261216-22/public__index.html` 的区块 + sp-util.js 现有全文) 在 vm 中计算 11 个函数与 3 个常量的输出序列 SHA 基线, 内嵌进 `test/sputilcheck.mjs`; 迁移后再对拍 0 差异.
4. `node tools/dev/parts.mjs` 重生成 `parts.json`; `node tools/dev/gen-map.mjs` 重生成 `PROJECT-MAP.md`.
5. 更新 4 个测试的函数计数断言 (672 -> 661) 与 `runall` note; 更新 `ARCHITECTURE.md` 与 `D-02`.
6. 跑全套件 (静态 / 文档 / 浏览器), 记录到 `report.md`; 交独立验收.

## 验收标准

1. `public/index.html`: 不再定义 `LANG_NAME` / `ZH_HANS_RE` / `ZH_HANT_RE` 与 11 个函数 (定义 0); 调用点计数不变 (与快照相比); CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM; 行数 21774 -> 21644 (预期); `vm.Script` 编译主脚本通过; `analyze()` 661 函数 / 8 轮; `parts.json` 重生成后 partlint 3/0.
2. `public/sp-util.js`: 新含 14 单元, 逐字自 index.html 搬移仅换行尾; 文件 LF / 无 BOM / 无全角; 沙箱可执行; 不含 `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history` 标识符; 顶层名字 43 -> 57.
3. 行为对拍: 迁移前 (快照区块) 与迁移后 (`sp-util.js` 全文) 对 11 个函数各 20+ 组输入输出逐项相等, 输出序列 SHA-256 与内嵌基线一致; 3 个常量 (LANG_NAME 27 键, 两条正则 source/flags) 与基线一致; 原 43 单元基线全绿.
4. 回归: `sputilcheck` 全绿; `syncaliascheck` / `syncgatecheck` / `syncwiringcheck` 全绿; `partlint` 3/0; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 仅既有 5 处; `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0; `gracetailcheck` 33/0; `logpoll` 24/0; `selftest` 284/0; `node --check server.js` 0.
5. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 静态文件不变 (admin-audit SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; server.out.log 可能由既有 PID 16420 轮询增长, 仅观察); `config/` 8 文件哈希与 T-22 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-22 临时脚本残留; 临时脚本只放 `%TEMP%\t22\`.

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
node test/gracetailcheck.mjs
node test/logpoll.mjs
node test/selftest.js
node --check server.js
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节 / SHA-256 / 行尾指标, 各文件改动计数, 迁移前后 vm 对拍结果与 SHA 基线, 各套件通过 / 失败数与退出码, 隔离核对结果.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1320615 字节 SHA-256 `B5E841E132F923C75CC4F48E2CFCB68B1C7B065786D8C69853A17F316836EB08` CRLF 21774 / 裸 LF 0 / 双 CR 0 / 无 BOM / 21774 行
- `public/sp-util.js` 33038 字节 SHA-256 `B02E802A19192EA3CE846CA212FC69E42BBE6C3E7FEC16BA7FA8AF748B53E1E5` (LF 606 行, 43 个顶层名字)
- `public/parts.json` 18829 字节 `596A93E3CD5DF80E6959168DFF50C9B757DABEE4F7738A192E8C54642E3DB6B4` (672, 74/327/271)
- `server.js` 749145 字节 `5E904B9FD9D746EE6A95A2FF26B73458E6B6F8D66FCC88BFD7D222E2E9E5037C`
- `PROJECT-MAP.md` 25244 字节 `1030052FB9CEC9AC553C4ABBF2534947EC7ED94C5D188F354A6E1614E00E27CA`
- `test/sputilcheck.mjs` 24525 字节 `684C152236D063653EACA84D8F54A0B69AC782A8A951F2B4163ABED81BDCA43A`
- `test/syncgatecheck.mjs` 8276 字节 `F3D44C4B01E1C5644DCDB1BDF91DE577C93E3D1F91820E693DDA0D8A14C2A7E1`
- `test/syncwiringcheck.mjs` 7100 字节 `ADDB8321972F736346E44A78DFC92EBD387126CB1C2BD6FF2E7593B98B07E782`
- `test/syncaliascheck.mjs` 9137 字节 `FAD445F6B229F11D93563E8BC898387D8A24D6A9CDEF4652F836048F4C523DEE`
- `test/runall.mjs` 48874 字节 `5152529467C76CE5FAE80F8B0EB3739E33DF6F564362E701430D0847383FC567`
- `docs/current/ARCHITECTURE.md` 21840 字节 `7E715728341981DA796F163C05F422FF69AD6B43A53FCEC2A72998FEA9DB2CDC`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 57779 字节 `EA70217C5EDAB07B8D23D493A5DC3FD0526A31ED71416120989249C906CEFFF7`
- 回滚快照目录 `backup/rollback-T-20261216-22/` (含 MANIFEST, config 8 文件哈希)
