# T-20261216-26 员工报告

任务编号: T-20261216-26

对应要求: 按 `D-20261216-04` 第 7 节 T-26 建议, 删除零调用的 `spConfirm` 函数并同步改写 `test/setcheck.mjs` 的静态断言 (行为零变化).

## 1 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `public/index.html` | 1310698 `4AC6546D...0DAC6` | 1310335 `FB6491C5307C3337731B26D03ED711F11C1581BD8EB0C803180C7EE50BB25422` | 删除 `spConfirm` 文档注释 + 函数 + 尾空行共 11 行 (原 10090-10100; 现 10090 起直接是 `spAlertAsk` 已删注释与 `spAsk`); CRLF 21627 -> 21616 / 裸 LF 0 / 双 CR 0 / 无 BOM; 行数 21616; 全文 `function spConfirm` 0 处; `spConfirm` 字样仅剩 1 处历史沿革注释 (现 19102 行 "原来走普通 spConfirm"); `okText: okText \|\| '确定'` 2 -> 1 (剩 spAsk 10106 处) |
| `public/parts.json` | 18458 `926047CF...20674` | 18434 `1F64590CC1C74C769154D4A8C32818C0644177104CCECD9560343FF77C64FA10` | `node tools/dev/parts.mjs` 重生成: 658 函数 / 8 轮 / home 72 / set 325 / both 261 (仅移除 spConfirm, set -1) |
| `PROJECT-MAP.md` | 25041 `1E7266B5...A5EFA` | 25029 `F04E391146EBA6E0C9CC502E228017A897B38DCBD67683FFE33BEB78FD1511C2` | `node tools/dev/gen-map.mjs` 重生成; 2 行变化 (index.html 21628->21617 行 / 677->676 函数; "浮层的键盘焦点" 20->19 去 spConfirm) |
| `test/setcheck.mjs` | 487232 `E43E7EDD...062B` | 487222 `984EE0BE74A25B8977D20B95B5B26E15D3984AF56B3D92F67437227F2ABC6BCB` | 仅 2 行改动: 6659 `...(HTML_SRC.match(/okText: okText \|\| '确定'/g) \|\| []).length === 2` 改 `=== 1`; 6661 说明 `spPermAsk 确认 / spConfirm+spAsk 确定` 改 `spPermAsk 确认 / spAsk 确定`; CRLF 7346 / 裸 LF 0 不变; 其余断言与 1865 历史注释未动 |
| `test/sputilcheck.mjs` | 34427 `06136190...979CB` | 34470 `E0152A30FE8F4E57355D5BC28C9171D730C19C9BC163235345CBC5AECBFA19AD` | 659 -> 658 (注释链 + 3 处断言), counts 72/326/261 -> 72/325/261; 另 `spEsc(` 调用点断言 170 -> 169 (spConfirm 体内 1 处 `spEsc(msg)` 随删), 说明文字注明来源; 292/0 |
| `test/syncgatecheck.mjs` | 8276 `90B245D7...3055` | 8276 `DEB8C223E77B4F496E78D02BD83D53DDDBF27B533F8327D8341594BB25ACD0E9` | 函数计数 659 -> 658 (同长); 31/0 |
| `test/syncwiringcheck.mjs` | 7100 `CDA15B9F...B8B9` | 7100 `69591E56030DACF4988E960083307D7D1C926BD52A05B86F8A373DA7246941E2` | 函数计数 659 -> 658 (同长); 40/0 |
| `test/syncaliascheck.mjs` | 9137 `10FA51FF...5369` | 9137 `7A0CEFC2CEACC5875F04E9118B0BE2F495FA2C43862FF10833D1791674AA31D4` | 函数计数 659 -> 658 (注释 + 断言); CRLF 断言 21627 -> 21616; 58/0 |
| `test/runall.mjs` | 48167 `03E60FAD...3EFF` | 48167 `1964F36043447765DFE4ABAD48E8B62DABCDD5382C17AE726A416D667112740E` | 4 条 note 659 -> 658 (同长) |
| `docs/current/ARCHITECTURE.md` | 29123 `32A63ABC...C1F9` | 29890 `1844198289857A764FC88ED01246BEFC99D1FA0313652F3B43C1540CFF9D8813` | 第 7 节新增 T-26 记录 1 行 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 18048 `8B470A2D...7A45` | 18789 `F9532F494AB4CF446D0D24FB9F5F02D0CE7376AE333AE4099B19968FF7253204` | 头部新增 T-26 实施记录 1 段 |
| `server.js` | 748735 `AE80B6A6...CB82` | 未变 | - |
| `public/sp-util.js` | 42455 `F261ADAD...8C59` | 未变 | - |

## 2 核对 ([实测])

1. 残留: `public/index.html` `function spConfirm` 0 处; `spConfirm` 字样仅 1 处注释 (19102 "原来走普通 spConfirm", 历史沿革, 不属调用). `spAsk` / `spDialog` / `spPermAsk` 仍定义; `spEsc(` 调用点 169 (原 170, -1 为 spConfirm 体内 1 处).
2. 重建证明: 从 T-26 回滚快照 `public__index.html` (21627 行) 删除 spConfirm 注释 + 函数 + 尾空行 (11 行) 后, 与当前 `public/index.html` 逐字节相等 (`rebuild equals current: true`, 1310335 字节, SHA `FB6491C5...25422`).
3. `test/setcheck.mjs` 与快照逐行比较仅第 6659 与 6661 行变化 (2 行); 6658 的 `确认` 正则与 6660 的 `id="spAskOk"` 子条件原样保留.
4. `analyze()` 658 函数 / 8 轮 / home 72 / set 325 / both 261; 主脚本 `vm.Script` 编译通过; `parts.json` 659->658, 仅移除 `spConfirm`, 无新增; `partlint` 3/0; 顶层 let 121 不变.
5. `PROJECT-MAP.md` diff 仅 2 行 (行数/函数数与 "浮层的键盘焦点" 名单去 spConfirm).

## 3 回归结果 ([实测], 工作目录 `E:\LanShelf`, Node v26.15.0)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 292/0 (第一次 291/1 因 spEsc( 170 断言, 同步改 169 后 292/0) |
| `node test/syncaliascheck.mjs` | 0 | 58/0 |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/partlint.mjs` | 0 | 3 项通过 0 违规 (658, 72/325/261; 顶层 let 121) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 457 文件零全角 |
| `node test/commentlint.mjs` | 1 | 5 处既有 (基线 32), 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node --check server.js` / `test/setcheck.mjs` / `test/sputilcheck.mjs` | 0 | 通过 |

### 3.1 setcheck 隔离复跑 (验证改动后的静态断言)

在 `%TEMP%\t26\run\` 起隔离临时实例: PORT=8799, LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA 全部指向 `%TEMP%\t26\run\*`, stdout/stderr 重定向到临时 logs; PID 19284, 探活 200. 运行 `BASE=http://127.0.0.1:8799/ node test/setcheck.mjs`: **通过 651 / 失败 7**, exit 1. 改动的静态断言 "计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spAsk 确定)" 实测 **OK** (日志第 578 行). 7 条失败与 T-20261216-20 隔离复跑记录的 7 条完全同组 (临时 cwd 的管理审计时间命中 0/0; 手机 joined 夹具 no-row 4 条; 计划B 双空格与术语表 2 条存量), 与本次改动无关. 临时实例 PID 19284 已停止; 真实 PID 10724/16420 未动.

## 4 隔离 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 git add/commit/push.
- 真实 PID 10724 / 16420 存活; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变; `config/` 8 文件未写入 (与 T-26 MANIFEST 8/8 一致); `test-manual/` 无 T-26 新增; 临时脚本只在 `%TEMP%\t26\`; `backup/rollback-T-20261216-26/` 13 快照 + MANIFEST.
- 临时实例只用了 8799, 已停; 无残留监听端口.

## 5 未做

- T-27 `/api/play/background` 与 `background` 字段全链 (高风险, 未做); 默认全量整组复跑; git 提交.
