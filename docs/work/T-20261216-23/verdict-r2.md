# T-20261216-23 独立验收结论 r2 (verifier-30)

任务编号: T-20261216-23

结论: **PASS-WITH-NOTES**

复核对象: lead 按首轮 RETURN 修复 F1-F5 与 O1/O2/O4/O5 后的当前磁盘. 首轮 verdict.md 保留未覆盖. 验收者只读仓库产品文件, 唯一写入本文件, 临时脚本在 `%TEMP%\v30\`. 结论标签沿用 `[实测]` / `[读码]` / `[推断]` / `[文档]`.

---

## 1 形态与哈希 ([实测])

当前磁盘字节数与 SHA-256 与 lead 消息和更新后的 report.md 一致:

| 文件 | 字节 | SHA-256 | 与首轮对比 |
| --- | --- | --- | --- |
| `README.md` | 25425 | `27B35FF497D5B921FA9A3BE2EC7CA925D9F4FFFF077D5BB951F5978A4FD579CA` | R1 25057 -> R2 25425 |
| `test/README.md` | 40331 | `F6750443FA46622353D5D1138FD2B453BED7FC3B718567412B1C0FB989D79DE1` | R1 40103 -> R2 40331 |
| `public/index.html` | 1311461 | `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` | 未动 |
| `server.js` | 748735 | `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82` | R1 748715 -> R2 748735 |
| `test/runall.mjs` | 48167 | `7C19665E195D0B2D3AF2593AF6B17BBE1A1B9F52AC5B839350D728305880AF93` | 未动 |
| `docs/current/ARCHITECTURE.md` | 28152 | `C423068B4AFC8B7B8EA79196431A05E8CE3D7891623F2CC79728BE5CF2DFD73F` | R1 27480 -> R2 28152 |
| `docs/current/CONFLICTS.md` | 25517 | `D3372708C5EFA51FB28F6299C673AF4036BDFA0C2B108C370925C07B7E1CD837` | R1 25395 -> R2 25517 |
| `docs/work/T-20261216-23/report.md` | 11488 | `8880007355D0DCFBEEEF39F99CA6F21724F3F9448E9B9B4F7BA471681734A709` | 报告更新 |

受保护文件未动 ([实测]): `public/parts.json` 18514 `7C9A6A2775769FABB3121839CDA28144D2859337E927B208DFE478D0E39F7FB4`; `public/sp-util.js` 42455 `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59`. 回滚快照目录与 `MANIFEST.json` 仍是改前基线 (7/7 自洽, 未被改写), `server.js` 与 `public/index.html` 与快照的 diff 仍只有注释改动.

`node --check server.js` 退出 0; `node --check test/runall.mjs` 退出 0 ([实测]).

`tools/dev/parts.mjs`: `analyze()` 当前与快照均 661 函数 / 8 轮; 剥离注释后的 token 流当前与快照逐项相等 (132742 对 132742); 主脚本 `vm.Script` 编译通过; `server.js` 全量 token 81353 对 81353, 非字符串 token 77696 对 77696 完全相等, 仍是仅注释变化 ([实测]).

## 2 F1-F5 逐项复核 ([实测] + [读码])

F1 已消除. `docs/current/ARCHITECTURE.md:90` 不再出现 `permList`; 改为 "前端权限清单与中文标签在 `public/index.html` 的 `ADMIN_GROUPS` (L17052 起) / `ADMIN_PRIV` (L17137 起), 合并表为 `ADMIN_ALL_ITEMS` (L17194)". 核对当前 `public/index.html`: L17052 为 `const ADMIN_GROUPS = [`, L17137 为 `const ADMIN_PRIV = { name:'权限与通道', items:[`, L17194 为 `const ADMIN_ALL_ITEMS = ADMIN_GROUPS.flatMap((g) => g.items).concat(ADMIN_PRIV.items);`, 行号与符号全部命中. 全文 grep 确认 `permList` 不在 ARCHITECTURE.md 与 public/index.html 中.

F2 已消除. `ARCHITECTURE.md:66` 改为 "远程管理员除 `sessionsView` 外的 18 项经 `admPerm(req, key)` 判定... `sessionsView` 例外: `/api/admin/sessions` 直接读全局 `remotePerms.sessionsView` (不走 `admPerm`, 也不读按账号 `userPerms`)". 表内 L73 `sessionsView` 行同步改为 `/api/admin/sessions` -> `getAdminCfg().remotePerms.sessionsView` 并注明直接读全局. 与 `server.js:2838-2843` 的 `const seeAll = who.viaLocal || getAdminCfg().remotePerms.sessionsView === true;` 一致; 本机仍经 `who.viaLocal` 放行, 与开头 "本机请求永远放行" 不矛盾. README L258 与 L277 也写明 `sessionsView` 例外 (直接读全局 remotePerms, 不按账号覆盖).

F3 已消除. `README.md:274` 改为 "共享文件夹的写入口 (新增 / 修改 / 删除, `/api/roots` POST) 走 `roots` (默认关闭). 注意读不受 `roots` 闸限制: `/api/roots` GET 与 `/api/config?full=1` 对已登录远程管理员即可返回共享文件夹清单与覆盖表". 核对 `server.js`: `/api/roots` GET L11024-11026 仅 `requireAdmin`; `admPerm(req, 'roots')` 在 POST 分支 L11037; `/api/config` 的 `wantFull` 仅要求 `adm.ok` (L11303-11306), L11332-11336 对 full 返回完整 folders 与 overrides. `ARCHITECTURE.md:78` `roots` 行同步改为 "共享文件夹写入口 (新增 / 修改 / 删除); 读清单不查此项 | `/api/roots` POST -> `admPerm(req, 'roots')`; GET 仅 `requireAdmin`", L90 说明补同样事实. `CONFLICTS.md` C-05 验证文字同步为 "写入口 (/api/roots POST) 走 roots; 读清单不受 roots 闸限制 (/api/roots GET 与 /api/config?full=1 只要求管理员); 列目录走 browse 默认关闭", 与代码相符.

F4 已消除. `ARCHITECTURE.md:117` 改为 "`docs/current/CONFLICTS.md` 中 C-01..C-17 (C-13 为原已 verified 非冲突项) 全部标 fixed 并写明验证命令与结果; C-18 标 proposed 并写明尚未新增文档一致性 lint. 无 open 残留." 核对当前 CONFLICTS.md: C-01..C-12, C-14..C-17 均 fixed, C-13 verified, C-18 proposed, 无 open 单元格. 表述里 "C-01..C-17 全部标 fixed" 由括号注明 C-13 例外, 与事实相符. `test/README.md:177` 已按源码拆清: `setcheck / dlgback / guardback / sethash / mobilecheck` 默认读 `BASE` (其中 `mobilecheck` 默认 8787); `setovroot / mobmenu / widecheck` 只读各自的 `OPORT / MPORT / WPORT` 并自起 `server.js`, 不读 `BASE`; `SB_BASE` 六支 `sbdeskfull / sbrepaint / cssvar / themedark / e2e / sbrealtime` 默认直连 `http://127.0.0.1:8787`; `p1check` 默认读 `P1_BASE` (`http://192.168.0.150:8787/`) 且写死本机日志路径; `sbprobe2` 的 `base: false` 但读 `BASE` 默认 8787. 逐项与 `test/*.mjs` 的 `process.env` 读取对照一致: `setovroot.mjs` 只读 OPORT/CDP_PORT/CHROME_PATH 并 spawn server, 不读 BASE.

F5 已消除. `README.md` 两处 `[远程管理员权限]` 伪链接已删 (当前全文 0 处); L26 与 L258 改为真正的 Markdown 内联链接 `[ARCHITECTURE.md 第 4.1 节](docs/current/ARCHITECTURE.md)`, 目标文件存在, 全文共 2 处内联链接. L258 也改为 "由设置页的远程管理员权限清单逐项决定", 与 L25 一致. 报告首轮所述 "链接该表" 现已成立.

O1/O2 已消除. `test/README.md` 环境变量表 `P1_BASE / P1_CDP` 只剩 1 行 (L231 原有行), 新增的重复行已删; 新增 `SB_BASE / SB_PORT` 行 (L233) 写明 "`SB_BASE` 是被测服务地址, 默认 `http://127.0.0.1:8787`; 这 6 支的 `SB_PORT` (9506 / 9502 / 9504 / 9508 / 9495 / 9501) 是它们自起 Chrome 的调试端口, 不是服务端口". 核对六支源码默认端口: e2e 9506, cssvar 9502, themedark 9504, sbrealtime 9508, sbdeskfull 9495, sbrepaint 9501, 表格名单顺序与端口顺序一一对应, 结论正确. `sbprobe2` 读 `BASE` 默认 8787 已单列, `SB_BASE` 六支默认直连 8787 已逐支列出.

O4 已消除 (产品文档与台账). report.md 第 16 行 ARCHITECTURE 行数改为 123 -> 152, 与快照/当前实测一致; 第 30 行改为 numstat 22 加 / 25 减, 剥离注释 token 132742 对 132742, 非字符串 token 77696 对 77696, 与验收者实测一致; 早期 148929 -> 148935 数字已删.

O5 已消除. `server.js:11034` 注释改为 "闸在字段规范化与写盘之前 (body 已由上一行 readJsonBody 读出): 无权限时远程不改任何内存或磁盘状态." 位于 L11032-11033 `readJsonBody` 之后, L11037 `admPerm(req, 'roots')` 之前, L11040 起才解析 incoming, 与代码顺序和事实相符.

## 3 新增内容与回归 ([实测])

- `node test/fwlint.mjs`: 443 文件, 零全角, 退出 0.
- `node test/runall.mjs --only=doc`: SUMMARY 6/6 通过, commentlint 违规 5 处既有 (基线 32), fwlint 443 文件零全角, versionlint 1.10.1, themelint 10, partlint 3/0, changeloglint 4 项 0 违规.
- `node test/admsec.mjs` 212/0; `admcheck.mjs` 66/0; `sputilcheck.mjs` 292/0; `syncaliascheck.mjs` 58/0; `syncgatecheck.mjs` 31/0; `syncwiringcheck.mjs` 40/0; `tierlint.mjs` 108/0; `themelint.mjs` 10 项一致; `versionlint.mjs` 1.10.1; `docacheck.mjs` 36/0; `synclive.mjs` 120/0. 与 lead 自报一致, 均退出 0.
- `ADMIN_PERM_DEFAULTS` 在 vm 重求值: 19 键, true 6 (`log, audit, look, cache, search, play`), false 13 (`logRaw, sessionsView, roots, browse, browseopts, grantRole, adminAcct, chanCtl, sessTtlCtl, auditDel, kickOthers, kickBatch, perms`); ARCHITECTURE 4.1 表 19 行默认态 19/19 命中, 无缺漏多余重复; README 远程段仍为开 6 / 关 13 同一集合.
- `public/index.html`: `section.sp-sec` 9 个未变; `test/README.md` `trayhealthcheck` 行 1 条未变, `statscheck` 行未变; `test/runall.mjs` `SUITES` 67 条与 `GROUPS` 未变 (与快照零差异, 由 diff 确认文件未动).

## 4 隔离核对 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit; 验收者未执行 git add/commit/push.
- 真实 `logs/admin-audit.log`: 18212 字节, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 复核不变.
- config 8/8 与 MANIFEST 一致; 快照 7/7 自洽; PID 10724 / 16420 存活; `test-manual/` 无 T-23 残留 (0 条).
- 验收者仅运行自清理型测试脚本, 未启动常驻服务, 未改产品代码.

## 5 非阻断观察 (不退回, 建议后续顺手处理)

N1 [实测] `report.md` 第 26 行仍写 "所有闸都经 `admPerm` (本机 viaLocal 恒放行)", 与同段前句已写明的 "`sessionsView` 走 `remotePerms.sessionsView`" 及本轮修正的 ARCHITECTURE 4.1 例外口径不完全一致; 属报告正文措辞残留, 不影响产品文档结论, 建议改为 "18 项经 `admPerm`, `sessionsView` 直接读全局 `remotePerms`". report.md 是工作记录, 不在当前契约 path 上, 不阻断.

N2 [实测] `report.md` 第 12 行摘要仍写 "环境变量表补 `SB_BASE` / `P1_BASE` 两行" (实际只新增 `SB_BASE / SB_PORT` 一行并删除重复的 `P1_BASE / P1_CDP` 行, `P1_BASE` 行原已存在), 第 17 行 "C-01..C-08, C-10..C-12, C-14..C-17 共 16 项标 fixed" 所列区间为 15 项加 C-09 才共 16; 均为首轮遗留报告措辞, 不改变代码与契约事实.

N3 [实测] `report.md` 第 37 行回归表 fwlint 文件数仍为 439 / 440 的历史数字; 当前实测 443 (写入本文件后 444), 属报告旧记录, 建议按当前输出改为 "以当次输出为准".

N4 [读码] `CONFLICTS.md` C-09 的验证列仍写 "自起实例 / `base: true` (默认 `BASE` 指向 8787)", 而本轮 test/README 已更准确: `runall` 仅对 `base: true` 条目设 `BASE=<--base 或默认 8787>`, 且 `SB_BASE` 六支与 `sbprobe2` 仍默认 8787. C-09 验证列描述略粗, 但已注明 "代码层各套件 env 变量名尚未统一, 属另案", 且产品文档 test/README 已准确, 不阻断.

## 6 结论

首轮 RETURN 的 5 个阻断项 F1-F5 与观察 O1/O2/O4/O5 均已按当前磁盘修正并复核通过, 未发现新的最终事实错误. 仅 report.md 内部有 3 处措辞/旧数字残留 (N1-N3) 与 C-09 验证列一句概括 (N4), 均非当前契约文档或代码事实错误. 结论: **PASS-WITH-NOTES**, 可进入结案 (manager-close) 流程; 建议 lead 在结案时顺手清理 N1-N3 的报告措辞.
