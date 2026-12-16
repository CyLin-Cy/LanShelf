# T-20261216-26 管理者结案

任务编号: T-20261216-26

结案时间: 2026-12-16 17:57 +08:00

结论: **passed** (独立验收 verifier-33 判定 PASS-WITH-NOTES, 无阻断项; 其两条文字观察已在结案前修正)

## 1 交付内容

按 `D-20261216-04` 第 7 节 T-26 实施批次 D 第二批清理 (行为零变化):

1. `public/index.html` (1310698 -> 1310335 字节, SHA `FB6491C5307C3337731B26D03ED711F11C1581BD8EB0C803180C7EE50BB25422`, CRLF 21627 -> 21616, 裸 LF 0, 无 BOM): 删除零调用函数 `spConfirm` (文档注释 + 函数 + 尾空行共 11 行, 原 10090-10100); `spAsk` / `spDialog` / `spPermAsk` 保留; 全文 `function spConfirm` 0 处, `spConfirm` 字样仅 1 处历史沿革注释 (19102 行, 不属调用).
2. `public/parts.json` 重生成: 658 函数 / 8 轮 / home 72 / set 325 / both 261 (18434 字节 `1F64590C...4FA10`); 顶层 let 121 不变; `PROJECT-MAP.md` 重生成 (25029 字节 `F04E3911...11C2`, 2 行变化).
3. `test/setcheck.mjs` (487232 -> 487222 字节 `984EE0BE...C6BCB`, CRLF 7346): 仅 6659 与 6661 两行: `okText: okText || '确定'` 计数 2 -> 1; 说明文字 `spPermAsk 确认 / spConfirm+spAsk 确定` -> `spPermAsk 确认 / spAsk 确定`; 6658 的 `确认` 正则,6660 的 `id="spAskOk"` 子条件与 1865 历史注释未动.
4. 测试计数同步: `sputilcheck` (659->658, 72/325/261; 另 `spEsc(` 调用点断言 170->169, 缘于 spConfirm 体内 1 处 `spEsc(msg)` 随删; 292/0), `syncgatecheck` 31/0, `syncwiringcheck` 40/0, `syncaliascheck` (658, CRLF 21616, 58/0), `runall` 4 条 note 659->658.
5. 文档: `ARCHITECTURE.md` 第 7 节新增 T-26 行; `D-20261216-04` 头部补 T-26 实施记录.
6. 回滚快照 `backup/rollback-T-20261216-26/` (13 快照 + MANIFEST, config 8 项).
7. 未动: `server.js`, `public/sp-util.js`, `spAsk`/`spDialog`/`spPermAsk`, `isProgramFilesDir`, `/api/play/background` 与 `background` 字段链, `fb-sp-logbig`/`fb-sp-auditbig` 旧键清理.

## 2 独立验收结论 (verifier-33, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| 形态/哈希 | 13 个文件字节/SHA 全与报告一致; index CRLF 21616 / 裸 LF 0 / 双 CR 0 / 无 BOM; MANIFEST 13 快照自洽; config 8/8; server.js 与 sp-util.js 与快照逐字节相等; HEAD `31a868ac` | 吻合 |
| 改动面 | index 仅删快照原 10090-10100 共 11 分段, 无新增/改写; 前缀+后缀重建与当前 Buffer.equals true; setcheck 仅 6659/6661 两行不同; 其它测试只改计数/注释; parts.json 仅删 spConfirm (set 326->325); PROJECT-MAP 2 行; background 字段链与 fb-sp-logbig 旧键清理未动 | 吻合 |
| 语义 | `analyze()` 658 / 8 轮 / 72-325-261; buildManifest 与 parts.json 逐字节相等; 快照复算 659 且仅差 spConfirm; vm.Script 编译; 顶层 let 121; `okText: okText \|\| '确定'` 恰 1 处 (spAsk); `spEsc(` 169 (快照 170); gen-map 隔离重生成与仓库一致 | 吻合 |
| 测试 | sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, runall doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0, gracetailcheck 33/0, logpoll 24/0, node --check 11 文件 0 | 吻合 |
| setcheck 隔离复跑 | verifier 自起隔离实例 (8799, 临时目录, PID 13932 已停) 得 651/7; 改动的 07:17 断言日志第 578 行 OK; 7 条失败与 T-20 记录既有同组 (审计 cwd 0/0, joined 夹具 4 条, 存量静态 2 条) | 吻合 |
| 隔离 | HEAD 无新 commit; 真实 admin-audit.log 18212 字节 SHA `C6E29767...AA41C` 前后不变; config 8/8; PID 10724/16420 存活且启动时间未变; test-manual 无 T-26 残留; 8799 无监听 | 吻合 |

## 3 非阻断观察与处置

1. report 第 11 行把残存 okText 确信处误写为 `spAsk 10117 处` -> 已改为 `spAsk 10106 处` (当前磁盘实际行号).
2. `test/sputilcheck.mjs:436` 新说明把删除任务号误写为 `T-25 spConfirm 体内 1 处` -> 已改为 `T-26`; 改后文件 34470 字节 SHA `E0152A30FE8F4E57355D5BC28C9171D730C19C9BC163235345CBC5AECBFA19AD`, report 表内哈希已同步, `sputilcheck` 复跑 292/0, fwlint 零全角, doc 6/6.
3. commentlint 5 处既有与 setcheck 7 条既有夹具失败属存量现象 (已在 T-20/T-22/T-23 记录), 不属本轮.

## 4 位置与后续

- 批次 D 状态: D-1 活代码, D-2 测试夹具保留, D-3/D-5/D-6/D-7 删 (T-25), D-4 `spConfirm` 删 (T-26), D-12 (C-22) 修; 余 D-8 / D-10 / D-11 / D-13 / D-14 保留, D-9 `/api/play/background` 全链留 T-27 高风险评估.
- `docs/current/CONFLICTS.md`: 21 条 fixed (含 C-22), C-13 verified, C-18 proposed; 无 open.
- 建议后续: T-27 background 全链是否值得删的决策评估 (或维持现状并更正注释), C-18 文档一致性 lint 的决定; 默认全量整组复跑仍未做.
- 未执行 git commit/push; 未改真实 config/logs; 未动运行中服务.
