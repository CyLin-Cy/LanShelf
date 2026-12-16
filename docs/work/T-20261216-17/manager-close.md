# T-20261216-17 管理者结案

任务编号: T-20261216-17

结案时间: 2026-12-16 14:58 +08:00

结论: **passed** (第 1 轮 verifier-24 判定 RETURN, 唯一阻断项 S-1 为文字口径; 修正后第 2 轮 verifier-24 判定 PASS-WITH-NOTES, 无阻断项)

## 1 交付内容

按 `D-20261216-02` 第 6 节批次 A 第 2 片: 在 T-20261216-16 的 `public/sp-util.js` 与 `<script src="/sp-util.js">` 接线上, 从 `public/index.html` 原样迁出 30 个闭包干净, 只做值变换的纯函数到 `public/sp-util.js`; `parts.json` 重生成 705 -> 675. `server.js`, `test/selftest.js`, `test/tierlint.mjs`, `test/commentlint.mjs` 本任务未改. 行为零变化.

迁出 30 函数: `fmtSize`, `fmtTime`, `fmtDur`, `parentOf`, `truncMid`, `fileExt`, `unsupWhat`, `audioBitrateText`, `spBgChipPick`, `spSearchCfgPick`, `spSridxPick`, `spEverythingPick`, `spAdmPick`, `spThumbPick`, `spUsersText`, `spSize`, `spSkeletonHtml`, `spUsersShort`, `spTagKind`, `spWhoExc`, `spAutoOn`, `spCacheSource`, `spFfmpegSource`, `spJobLine`, `spFollowBtn`, `spPermsOf`, `spUaLabel`, `spWhen`, `spUnitShow`, `spUnitMinutes`.

`public/sp-util.js` 现含 36 个函数定义与 `const NAME_JUNK` (共 37 个迁出单元: 第 1 片 7 个, 第 2 片 30 个).

## 2 独立验收结论 (verifier-24, [实测])

第 1 轮 (verdict.md, RETURN): (a)-(f) 除 S-1 外均吻合. 阻断项 S-1: 文档/注释把 sp-util.js 写成"37 个函数定义", 实际 36 个函数定义 (第 1 片 6 + 第 2 片 30) + `const NAME_JUNK`; 37 是迁出单元总数.

修正 (仅文字口径, 见 `fix-S1.md`): ARCHITECTURE.md, test/sputilcheck.mjs 头注释, test/runall.mjs note, brief.md 验收标准, report.md, status.md 统一为 "36 个函数定义 + const NAME_JUNK (共 37 个迁出单元)". 产品代码未动.

第 2 轮 (verdict-r2.md, PASS-WITH-NOTES):

| 项 | 实测 | 判定 |
| --- | --- | --- |
| S-1 口径 6 处 | 6/6 已统一, 全仓无残留错误表述 (旧 verdict 与 fix-S1 引用除外); 还原测试证明仅注释/note 文字变化 | 已关闭 |
| 产物哈希 | sp-util.js 28736 字节 `1A709A61...878D2` (36 函数 + NAME_JUNK); index.html 1323913 字节 `2FE99E8F...FBD86`; parts.json `C63368A3...3265F`; PROJECT-MAP `D34DF08E...0114`; server.js `B8147101...4DD9` 全部未变 | 吻合 |
| 修正后文件哈希 | ARCHITECTURE 18839 `70093483...F72A`; sputilcheck 17251 `26F2115B...B289`; runall 47911 `2BC4D0EA...CF38`; brief 6767 `F6B70A2D...4860`; report 6804 `735ADE9C...EA31`; status 1086 `AC658232...3640` | 吻合 |
| 第 1 轮其余结论 | 沿用: 基线重建可信, 改动面逐字节重建相等 (删 27 段 348 行), 30/30 函数块逐字命中, vm 238 组 0 差异, analyze 675/8/74-328-273, 11 支套件全按口径通过 | 成立 |
| 复跑 | sputilcheck 180/0, fwlint 408 零全角, doc 6/6, partlint 3/0, tierlint 108/0, commentlint 5 处既有 | 吻合 |
| 隔离 | HEAD `31a868ac` 无新 commit, config 8/8, backup 9/9, PID 10724/16420 存活, test-manual 无残留, admin-audit.log SHA 未变 | 吻合 |

## 3 非阻断观察 (已记录, 不阻断结案)

- S-2 fwlint 扫描文件数随文档新增变化, 不固化数字, 以当次输出为准.
- S-3 `server.out.log` 由既有 PID 16420 每 30 秒轮询 `/api/stats` 持续增长 (属运行实例行为, 非测试或本任务写入); 不变性判据以 4 个静态日志 + `admin-audit.log` SHA 为准.
- S-4 T-17 MANIFEST 9 快照不含 selftest/tierlint/commentlint, 三份经字节数与 mtime 判定未改; 后续任务在任务前额外记哈希.
- N-1 status.md 阶段字段由管理者在本结案时更新为 passed.

## 4 计划位置

- 第 4 阶段第 2 项 (前端 boot 拆分): 批次 C 完成 (T-11); 批次 A 第 1 片 (T-16, 7 单元) 与第 2 片 (T-17, 30 函数) 完成.
- 第 4 阶段第 3 项: 5.2 第 1/2 步与方案 B 第一步完成 (T-14/T-12/T-15); 第 3/4/5 步未做.
- 第 4 阶段第 5 项未开始.

## 5 未做与后续

- 未做: 批次 A 其余候选, 5.2 第 3/4/5 步, 批次 D; `CONFLICTS.md` open 项未处理; 默认全量与浏览器其它组未整组复跑.
- 未执行 git 提交或推送; 未改真实配置或日志; 未动运行中服务.
