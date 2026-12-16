# T-20261216-17 任务包

状态: current

## 任务编号

T-20261216-17

## 目标

按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件) 第 2 片: 在 T-20261216-16 已建 `public/sp-util.js` 与 `<script src="/sp-util.js">` 接线上, 再从 `public/index.html` 迁出 30 个闭包干净, 只做值变换的纯函数到 `public/sp-util.js`, 行为零变化.

## 背景摘要

T-20261216-16 已把 4 个闭包干净候选 (prettyName / spFsBar / spCacheAgo / extSubLabels) 及 3 个私有助手 (NAME_JUNK / commonNamePrefix / spMoreIcon) 共 7 单元迁到 `public/sp-util.js`, 顶层函数 711 -> 705. 本片按 D-02 2.3 同一口径 (tokenize, 口径 A 14 类标识符, 口径 B 51 项 DOM 属性, function-only 闭包) 复算当前代码后, 从闭包干净集合中人工筛出 30 个无 DOM / 无 SP / 无状态 / 无 const 依赖的纯变换函数.

## 迁出清单 (30 个函数, 按原文件顺序)

格式与通用: `fmtSize`, `fmtTime`, `fmtDur`, `parentOf`, `truncMid`, `fileExt`
字幕/音轨文本: `unsupWhat`, `audioBitrateText`
sync 数据选择器 (纯对象映射): `spBgChipPick`, `spSearchCfgPick`, `spSridxPick`, `spEverythingPick`, `spAdmPick`, `spThumbPick`
用户名单/权限文本: `spUsersText`, `spUsersShort`, `spTagKind`, `spWhoExc`
其他文本与工具: `spSize`, `spSkeletonHtml`, `spAutoOn`, `spCacheSource`, `spFfmpegSource`, `spJobLine`, `spFollowBtn`, `spPermsOf`, `spUaLabel`, `spWhen`, `spUnitShow`, `spUnitMinutes`

每一函数含其紧邻的文档注释, 连同原文件周围空行处理一并搬移 (函数体与注释逐字不改, 仅行尾 CRLF -> LF). `fmtSize/fmtTime/fmtDur` 归一组 (含 section 注释行); `spUnitShow/spUnitMinutes` 共用前置文档注释, 归一组.

不迁: `spUsersBrief` (依赖 `spEsc`), `audioCodecText` (依赖 `AUDIO_CODEC_NAME`), `subCodecName` (依赖 `SUB_CODEC_NAME`), 以及任何依赖全局 const / SP / DOM 的候选.

## 允许修改的文件

- `public/sp-util.js` (更新文件头; 追加 30 个函数块与分节注释)
- `public/index.html` (删除 30 个函数及其文档注释; 与第 1 片相同的接线不变)
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重生成)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重生成)
- `test/sputilcheck.mjs` (第 2 片输出序列 SHA-256 基线断言; MOVED2; 计数 705 -> 675)
- `test/runall.mjs` (sputilcheck 的 note 更新)
- `docs/current/ARCHITECTURE.md` 第 7 节 (加 T-17 行)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 头部实施记录
- `docs/work/T-20261216-17/` 下 `brief.md`, `report.md`, `status.md`
- `backup/rollback-T-20261216-17/` (回滚快照, 含 T-16 定稿基线 9 文件与 config 8 文件哈希)

## 只读范围

`server.js` 与 `src/`, `tray*.ps1`, `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs`, 其它测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420; `tools/dev/parts.mjs` 与 `gen-map.mjs` 本体.

## 明确排除

- 不改 `server.js` (路由与 serveSettings 已在 T-16 就绪).
- 不删 `SP.sync` 别名, 不清楚注释 5 处 `SP.sync`, 不做 5.2 第 3/4/5 步.
- 不改 30 个函数与既有 7 单元的函数体逻辑.
- 不 commit / push; 不杀或重启真实服务; 探针必须隔离.

## 做法

1. 复算口径: 用 `tools/dev/parts.mjs` 的 `tokenize` 与 `analyze` 复算口径 A / B 与 function-only 闭包; 对候选函数体做自由标识符审计 (仅剩内建对象与局部变量才入选).
2. 回滚快照: 由 `backup/rollback-T-20261216-16/public__index.html` 按 T-16 删除规则重建 T-16 定稿 index.html (SHA 校验 E665CA71...), 反向剔除第 2 片追加以重建 T-16 定稿 sp-util.js (SHA 校验 4EB33CB1...), 写入 `backup/rollback-T-20261216-17/` 与 MANIFEST (含 config 8 文件哈希).
3. 迁移: Node 脚本按实测行号与边界逐字切出 30 个函数块, 追加到 `sp-util.js` 末尾; 从 `index.html` 删除对应行 (先删文档注释与对齐空行), 保持 CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM.
4. 重生成 `parts.json` 与 `PROJECT-MAP.md`; 更新 `test/sputilcheck.mjs` 与 `test/runall.mjs`.
5. 验证: 迁移前后新旧实现 vm 对拍; 重建改动面; 跑全套件; 更新文档.

## 验收标准

1. `public/sp-util.js`: 含 36 个函数定义 (第 1 片 6 + 第 2 片 30) 与 `const NAME_JUNK` (共 37 个迁出单元); 30 个新迁函数体与迁移前逐字一致 (仅 CRLF -> LF); LF, 无 BOM, 无全角标点; 不含标识符 SP / document / window / fetch / localStorage / sessionStorage / location / history.
2. `public/index.html`: 不再定义这 30 个函数; 改动面可由 T-16 定稿基线按相同删除规则重建并逐字节相等; 标注字节数 / SHA-256 / CRLF / 裸 LF / 双 CR / 无 BOM.
3. 行为等价: 新旧实现 vm 对拍 144 组 0 差异; `test/sputilcheck.mjs` 内嵌第 2 片 30 个函数的输出序列 SHA-256 基线全过 (整体通过条数报告实测数).
4. `analyze()` 顶层函数 705 -> 675 (home 74 / set 328 / both 273); `parts.json` 重生成后与内存重算一致; `partlint` 3/0; 主脚本 `vm.Script` 编译通过.
5. 套件结果: `sputilcheck` 全绿; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 5 处既有基线 (无新增); `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0; `selftest.js` 284/0.
6. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 5 文件长度 / mtime 不变 (`admin-audit.log` 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`); `config/` 8 文件哈希与 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-17 临时脚本残留.

## 检查命令

```text
node test/sputilcheck.mjs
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
```

## 证据要求

结论标 `[实测]` / `[读码]`; 给出迁移前后哈希 / 字节 / 行尾指标, 顶层函数计数, 对拍组数, 各套件通过/失败数, 隔离核对结果.

## 基线

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 改前 (T-16 定稿) 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, CRLF 22183
- `public/sp-util.js` 改前 (T-16 定稿) 10148 字节, SHA-256 `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4`, LF 173
- `public/parts.json` 改前 19677 字节 SHA-256 `F9515FC4F71D411908D609B4AE8C4139F7084D094C94D8B301EED1A4D988BFA0` (705, 74/349/282)
- 回滚快照 `backup/rollback-T-20261216-17/` (MANIFEST.json 含 9 文件 + config 8 文件哈希)
