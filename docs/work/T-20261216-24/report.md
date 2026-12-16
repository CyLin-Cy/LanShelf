# T-20261216-24 员工报告

任务编号: T-20261216-24

对应要求: 批次 D "删旧兼容路径" 前置评估. 对 `public/index.html` 与 `server.js` 做只读盘点, 产出评估文档 `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`; 登记新冲突 C-22 (README 配置迁移说明与已删实现不一致); 更新 `docs/decisions/README.md` 索引. 未改任何产品代码, 测试或运行行为.

## 1 交付文件与哈希 ([实测])

| 文件 | 改前 | 改后 |
| --- | --- | --- |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 新建 | 17248 字节 `50DD77A52766A756EB5513C091355AB8A19B1F9BA1A158022460A2BFF2022E42` (结案前按 verifier-31 观察改写 284 数字口径与 const 箭头口径后; 初版 17029 `90B3E73F...07D7`) |
| `docs/decisions/README.md` | 688 字节 `896612FB...8324B` | 1071 字节 `FC0B3F8892F2536B3933C1EA79D79FD03414EA54A33BF47CF4F30889A99BAE24` (索引补 D-02 / D-03 / D-04 三行) |
| `docs/current/CONFLICTS.md` | 25517 字节 `D3372708...CD837` | 26259 字节 `914A93AA232E5A0815E669544F1F89EC4AF0F292B549B2FCFBAFF78FC66C1BBD` (追加 C-22 一行, 状态 open; 原有 21 行未动) |

未变 (`[实测]` 哈希): `public/index.html` 1311461 `A59D1C4A...5DD9`; `server.js` 748735 `AE80B6A6...CB82`; `public/sp-util.js` 42455; `public/parts.json` 18514; 全部 `test/` 未改; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`.

回滚快照 `backup/rollback-T-20261216-24/`: `docs__decisions__README.md`, `docs__current__CONFLICTS.md` + MANIFEST (含 config 8 项).

## 2 盘点结论 ([实测] / [读码])

方法与范围见评估文档第 2 节. 关键事实:

- `public/index.html` 661 个顶层函数, 顶层 const 箭头 27 个, 顶层 let 122 个; `server.js` 419 个顶层函数. 按 tokenize 口径含测试后, 名字出现次数 <= 1 的顶层函数恰好 5 个: `coverFallback`, `scheduleBgPoll`, `syncJobs`, `spConfirm`, `spBarDetach`; const 箭头与 let 无 (<=1 的 0 个).
- `coverFallback`: **不是死代码**. index 2271 模板字符串 `onerror="coverFallback(this)"` 是内联事件调用; 主脚本未包 IIFE (`'use strict'` 后直接顶层), 顶层函数即全局; 实测 `onerror="` 在 index 出现 6 处, 仅这一处调用顶层函数名.
- `syncJobs`: 测试夹具依赖. `test/selftest.js` 1077 / 1088 / 1092 / 1099 / 1120 / 1169 (setJobs helper) / 1246 / 1248 共 8 处页内 EV 调用; 当前 index 代码无调用.
- `scheduleBgPoll` (index 3455-3458): 零调用; 关联注释 index 3330 / 5260, selftest 1095. 建议删 (低风险).
- `bgPollTimer` (index 3328): 声明后只在 scheduleBgPoll / pollBgJobs / refreshJobsNow 三处 `if (bgPollTimer) clearTimeout(...)`, 全项目无 `bgPollTimer = setTimeout/非0` 写入; 死状态. 建议删声明与三处 if (随 scheduleBgPoll 一起).
- `spConfirm` (index 10100-10108): 零调用; 但 `test/setcheck.mjs` 6658-6660 断言 `okText: okText || '确定'` 出现恰 2 次 (spConfirm 10105 + spAsk 10126), 6661 说明文字提到 spConfirm. 可删但必须同改 setcheck, 标中风险另任务.
- `spBarDetach` (index 16463-16466): 零调用; 注释 index 16343 与 `test/sbbarleak.mjs` 5/15 提及; 建议删 (低风险).
- `spAuditFollow`: index 17947 条件 `b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow'`; 全仓库 `id="spAuditFollow"` 0 处, spFollowBtn 只产 `data-a`; 建议删 id 半支与 17943 注释 (低风险).
- `isProgramFilesDir` (server.js 90-98): 零调用, 但注释自认是"更严策略的现成实现", 不是旧兼容; 保留 (删须同步 sections.mjs).
- `POST /api/play/background` (server.js 11205-11229, 标签 2347): 自 2026-10-17 降级为无实际作用的历史接口, 前端无调用; 但 `background` 字段仍贯穿 `src/task-registry.js` 131 (字段顺序被 `taskregistry.mjs` 226/232 钉住), server.js 7785/7801 status 回包, index 9681 bgchip gate, 与 selftest 267/366/1088/1099/1120; **不建议本轮删**, 登记为高风险另任务.
- `fb-sp-logbig` / `fb-sp-auditbig` 的 localStorage 旧键清理 (index 8537/8544): setcheck 3641-3666 与 guardback 296-299 仍依赖这两个键; 保留.
- `permVer` / `STRICT_NEW_KEYS` / `normAdminPerms(src, migrate)`: 12-14 定案明确保留; admsec 567/578 构造 old.permVer=1 测试. 保留.
- 新冲突 C-22: README 64-66 声称启动时自动把程序目录根 10 个配置搬进 `config/`; `git show f250431` (2026-12-14 18:41, HEAD 祖先) 删除 `migrateLegacyConfig` 与 `test/cfgmigrate.mjs`; 当前 server.js 无 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / `配置已从程序目录根迁移`; 已登记 open, README 留后续修.

评估文档结论: 没有发现"输入已不可能存在且无调用且无测试依赖"的大块兼容代码; 现存旧兼容为单函数/单分支/单状态. 建议下一实施任务 T-25 处理低风险四项 (scheduleBgPoll + bgPollTimer + spBarDetach + spAuditFollow 旧 id), 预计 661 -> 659 函数, 零行为变化.

## 3 lint 与隔离 ([实测])

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/fwlint.mjs` | 0 | 449+ 文件零全角 (随文档新增递增; 验收写 verdict 后 450) |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/commentlint.mjs` | 1 | 5 处既有 (基线 32), 无新增 |

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76` 未变; 未 git add/commit/push.
- 真实 PID 10724 (LanShelf server.js) 与 16420 (宿主 service-host.mjs) 存活; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `config/` 8/8 与 T-24 MANIFEST 一致; `test-manual/` 无 T-24 新增; 临时脚本只在 `%TEMP%\t24\`.

## 4 未做

- 未删任何代码 (评估阶段); `README.md` 64-66 未改 (登记 C-22); `D-20261216-02` 未新增 T-24 实施记录 (未实施); 未提交.
- 下一任务建议见评估文档第 7 节 (T-25 低风险四项 / T-26 spConfirm / T-27 background 全链 / C-22 README 修正).
