# T-20261216-17 员工报告

任务编号: T-20261216-17

对应要求: 按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件) 第 2 片, 从 `public/index.html` 再迁出 30 个闭包干净, 只做值变换的纯函数到 `public/sp-util.js`, 行为零变化.

## 选型 (依据当前代码复算)

- `[实测]` 当前 `public/index.html` (705 函数) 按 D-02 2.3 同一口径复算: 口径 A 320 个, 口径 B 219 个, function-only 闭包干净 143 个.
- `[实测]` 对闭包干净集合做自由标识符审计 (token 级, 排除局部声明/形参/内建对象), 筛出 30 个无 DOM / 无 SP / 无外部 const / 无模块状态的纯值变换函数; 另有 `spUsersBrief` (依赖 spEsc), `audioCodecText` (依赖 AUDIO_CODEC_NAME), `subCodecName` (依赖 SUB_CODEC_NAME) 等因依赖外部 const 未迁, `shortName` (依赖 viewer) 未迁.
- 迁出清单 (30): `fmtSize`, `fmtTime`, `fmtDur`, `parentOf`, `truncMid`, `fileExt`, `unsupWhat`, `audioBitrateText`, `spBgChipPick`, `spSearchCfgPick`, `spSridxPick`, `spEverythingPick`, `spAdmPick`, `spThumbPick`, `spUsersText`, `spSize`, `spSkeletonHtml`, `spUsersShort`, `spTagKind`, `spWhoExc`, `spAutoOn`, `spCacheSource`, `spFfmpegSource`, `spJobLine`, `spFollowBtn`, `spPermsOf`, `spUaLabel`, `spWhen`, `spUnitShow`, `spUnitMinutes`.
- `[读码]` `spSridxPick` / `spEverythingPick` / `spAdmPick` 在 `test/setcheck.mjs` 被正则以"调用点与 spSyncReg 同段"形式检查, 调用点仍在 index.html, 未受影响. `spTagKind` / `spWhoExc` / `spUnitShow` / `spUnitMinutes` 被 setcheck/admui 经页面 EV 运行时调用, 迁移后作为全局函数可由 script 载入的 sp-util.js 提供.

## 修改文件

- `public/sp-util.js`: 28736 字节, LF 529 行, CRLF 0, 无 BOM, SHA-256 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`. 文件头更新为第 1 片 + 第 2 片说明; 末尾追加分节注释与 30 个函数块 (含紧邻文档注释, 逐字自 index.html 搬移, 仅 CRLF -> LF). 现共 36 个函数定义 (第 1 片 6 + 第 2 片 30) + `const NAME_JUNK` (共 37 个迁出单元).
- `public/index.html`: 1323913 字节, SHA-256 `2FE99E8FDA46FF4904A74742D7B3C4E9E035CCDBD99176C2BA254CE6B87FBD86`, CRLF 21835, 裸 LF 0, 双 CR 0, 无 BOM, 行数 21835. 删除了 30 个函数定义及文档注释/对齐空行 (27 个删除区间).
- `public/parts.json`: 由 `node tools/dev/parts.mjs` 重生成. 18914 字节, SHA-256 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`. 675 个顶层函数 (home 74 / set 328 / both 273), 8 轮.
- `PROJECT-MAP.md`: 由 `node tools/dev/gen-map.mjs` 重生成. 25291 字节, SHA-256 `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`.
- `test/sputilcheck.mjs`: 17251 字节, SHA-256 `26F2115B557953C74602320C72E2F7CD98AB61DE755DBD4A36653055A59AB289` (S-1 复验修正注释后; 修正前 17209 字节 `99D5F3E4...F0D1`). 新增 MOVED2 (30 个) 与 ALL_MOVED; 内嵌 30 个函数的 144 组输出序列 SHA-256 基线 (由迁移前实现算出) + 抽样断言; 删除/不含检查扩至 ALL_MOVED; 计数 705 -> 675. 通过 180 / 失败 0.
- `test/runall.mjs`: sputilcheck 的 note 更新 (37 单元, 675). S-1 修正后 47911 字节, SHA-256 `2BC4D0EA3EC53E920E18FC93BA6D311D9727DE6418EAC3263ADEE97C5259CF38`.
- `docs/current/ARCHITECTURE.md`: 第 7 节新增 T-20261216-17 条目 (置于 T-16 行前). S-1 修正后 18839 字节, SHA-256 `700934830B9E86E68903329B57D2DD3E029A3790DC4ABC53552F65BC1D0EF72A`.
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 头部新增 T-17 实施记录.
- 快照: `backup/rollback-T-20261216-17/` 9 份 T-16 定稿基线 + MANIFEST.json (含 config 8 文件 SHA-256), 校验 9/9 一致.

## 关键核对

- `[实测]` T-16 定稿基线重建: 由 `backup/rollback-T-20261216-16/public__index.html` (SHA 6C92BD31...) 按 T-16 删除规则重建 index.html, SHA `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C` 一致; 由当前 sp-util.js 反向剔除第 2 片追加重建 T-16 定稿 sp-util.js, SHA `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4` 一致.
- `[实测]` 改动面重建: 从 T-16 定稿 index.html 按同样删除规则 (27 段, 逐函数边界由实际代码重新定位) 重建, 结果 1323913 字节 SHA `2FE99E8F...FBD86` 与当前 `public/index.html` 逐字节相等. 无第二种改动.
- `[实测]` 30 个函数块在 `sp-util.js` 中逐字存在 (仅 CRLF -> LF), 30/30; index.html 不再定义任一名 0 个; util 中各定义恰一次.
- `[实测]` 新旧实现 vm 对拍 (迁移前来自 T-17 快照, 迁移后来自当前 sp-util.js): 144 组 (每函数 2-9 组输入) 全部相等, 差异 0. 其中 fmtSize 9, fmtTime 3, fmtDur 9, parentOf 6, truncMid 5, fileExt 6, unsupWhat 7, audioBitrateText 5, spBgChipPick 3, spSearchCfgPick 2, spSridxPick 2, spEverythingPick 2, spAdmPick 2, spThumbPick 2, spUsersText 5, spSize 6, spSkeletonHtml 3, spUsersShort 5, spTagKind 5, spWhoExc 5, spAutoOn 5, spCacheSource 6, spFfmpegSource 8, spJobLine 4, spFollowBtn 3, spPermsOf 4, spUaLabel 8, spWhen 4, spUnitShow 5, spUnitMinutes 5.
- `[实测]` `analyze()` 顶层函数 705 -> 675 (home 74 / set 328 / both 273), 8 轮; parts.json 由生成器重生成, partlint 3/0.

## 实测结果

```text
node test/sputilcheck.mjs       通过 180 / 失败 0
node test/partlint.mjs          3 项通过 / 0 违规 (675 函数, 74/328/273)
node test/tierlint.mjs          108 通过 / 0 失败
node test/fwlint.mjs            404 文件, 零全角
node test/commentlint.mjs       扫描 113 文件, 违规 5 处 (基线 32, 全既有)
node test/runall.mjs --only=doc  SUMMARY 6/6 通过
node test/themelint.mjs         10 项一致
node test/versionlint.mjs       1.10.1 两处一致
node test/docacheck.mjs         通过 36 / 失败 0
node test/synclive.mjs          通过 120 / 失败 0
node test/selftest.js           284 PASS / 0 FAIL
```

## 隔离

- 真实 `logs/` 全过程未变: `admin-audit.log` 18212 字节 mtime 02:06:59, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266; `server.err.log` 0; `server.out.log` 135644; `tray.log` 131897.
- 真实 `config/` 8 文件哈希与 T-17 MANIFEST 基线 0 不符.
- PID 10724 与 16420 存活; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 commit.
- `test-manual/` 中本轮 19 个临时脚本已全部删除.

## 未做与说明

- `fmtSize` 上方 section 注释行 (`/* ---- formatting */`) 一并移入 sp-util.js; `spUnitShow` / `spUnitMinutes` 共用前置文档注释, 整块搬移.
- 未删 `SP.sync` 别名, 未清注释 5 处, 未做 5.2 第 3/4/5 步.
- 批次 A 其余候选, 批次 B/D 未做; `CONFLICTS.md` open 项未处理.
- 默认全量与浏览器其它组未整组复跑; 按任务书跑上述 11 支.
