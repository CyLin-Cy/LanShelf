# T-20261216-24 任务包

状态: current

## 任务编号

T-20261216-24

## 目标

按 `D-20261216-02` 第 6 节批次 D "删旧兼容路径" 的前置要求, 对 `public/index.html` 与 `server.js` 做一次只读的旧兼容/死代码盘点, 产出评估文档 `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`, 并同步:

1. 记录新发现的冲突 C-22 (README 第 64-66 行仍写"首次启动自动把程序目录根 10 个配置搬进 config/", 但该迁移代码已在提交 `f250431` (2026-12-14) 删除, 当前 server.js 无此实现).
2. 更新 `docs/decisions/README.md` 索引 (补 D-02 / D-03 / D-04).
3. 评估文档给出逐候选证据 (符号/行号/引用计数/是否测试或内联处理器引用), 风险分级, 推荐处置, 并给出下一实施任务的建议清单.

本任务**不修改任何产品代码, 测试或运行行为**; 只新增/更新文档.

## 背景摘要

T-20261216-23 已清完 `docs/current/CONFLICTS.md` 中 C-01..C-17 的文档漂移. 本轮开始批次 D 评估: 用 `tools/dev/parts.mjs` 的 `tokenize` 与全文子串扫描对以下对象做了只读核对:

- `public/index.html` 661 个顶层函数中, 经 token 级 + 测试源码合计, 只有 5 个名字出现次数 <= 1 (仅定义处): `coverFallback`, `scheduleBgPoll`, `syncJobs`, `spConfirm`, `spBarDetach`.
- 逐个追调用面后发现: `coverFallback` 在 `coverMedia` 的模板字符串里以 `onerror="coverFallback(this)"` 内联处理器形式被调用 (main script 未包 IIFE, 顶层函数即全局属性), 是活代码, 不能删; `syncJobs` 被 `test/selftest.js` 的 CDP EV 字符串调用 (1077/1088/1092/1099/1120 及 setJobs 1169, 另 1246/1248 兼容调用, 共 8 处), 属测试夹具依赖; `scheduleBgPoll` 无任何调用 (只有注释提及 3330 / 5260 与 selftest 1095); `spConfirm` 无调用, 但 `test/setcheck.mjs` 6658-6661 的静态断言钉住 `okText: okText || '确定'` 出现 2 次 (spConfirm 10105 + spAsk 10126); `spBarDetach` 无调用 (sbbarleak.mjs 注释提到它).
- `spAuditFollow`: index 17947 `b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow'` 的 id 分支已无对应 DOM (全仓库 `id="spAuditFollow"` 0 处, spFollowBtn 只产生 data-a), 属旧 id 兼容残留.
- `bgPollTimer` (index 3328 `let bgPollTimer = 0;`): 只在 scheduleBgPoll / pollBgJobs / refreshJobsNow 三个包装里 `if (bgPollTimer) clearTimeout(...)`, 全项目没有任何地方给它非 0 值, 是死状态.
- `server.js` `isProgramFilesDir` (90-98) 零调用, 但注释 86-89 自认"没有任何调用点"且定位为更严策略的现成实现; `tools/dev/sections.mjs` 17 行仍登记其名.
- `server.js` `/api/play/background` (11205-11229, 路由标签 2347) 是 2026-10-17 起降级为"无实际作用"的历史接口; 前端已无调用 (仅 index 4904 注释); 但 `background` 字段仍贯穿 task-registry 快照 (131), status 回包 (7785/7801), 前端 bgchip gate (9681) 与测试 (taskregistry.mjs 226/232, syncgatecheck 55, selftest 267/366).
- `fb-sp-logbig` / `fb-sp-auditbig` 的 `localStorage.removeItem(...)` (index 8537/8544) 是 2026-11-12 从 localStorage 迁到 sessionStorage 时的一次性旧键清理; 现有测试 setcheck 3641-3666 / guardback 296-299 仍在断言/清理这两个键.
- `permVer` / `STRICT_NEW_KEYS` / `normAdminPerms(src, migrate)`: 历史定案 `test/定案-死代码清理-2026-12-14.md` 第 3.1 节明确"保留"; admsec.mjs 567/578 构造 old.permVer=1 验证迁移.
- README 64-66 的根目录配置迁移描述: `git show f250431` 显示该提交 (HEAD 祖先) 删除了 `LEGACY_CONFIG_FILES` / `MIGRATED_CONFIG` / `migrateLegacyConfig` 与 `test/cfgmigrate.mjs`; 当前 `server.js` / `src/config-store.js` 均无此实现, 仅 README 残留该说明.

## 允许修改的文件

- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` (新建, 评估文档)
- `docs/decisions/README.md` (索引补 D-02 / D-03 / D-04)
- `docs/current/CONFLICTS.md` (追加 C-22 行; 其它行不动)
- `docs/work/T-20261216-24/` 下 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-24/` (回滚快照: `docs/decisions/README.md`, `docs/current/CONFLICTS.md` + MANIFEST)

## 只读范围

`public/`, `server.js`, `src/`, `test/`, `tools/`, `README.md`, `docs/current/ARCHITECTURE.md`, `docs/decisions/D-20261216-01/02/03`, 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不删除/改动任何产品代码, 测试, 工具脚本; 本任务只评估与登记.
- 不改 `README.md` 第 64-66 行 (只登记 C-22, 由后续实施任务修).
- 不改 `docs/current/ARCHITECTURE.md` 第 7 节历史行.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 收集事实 (已完成, 临时脚本在 `%TEMP%\t24\`): token 级 1 次出现函数扫描 (661 个顶层函数 + 全代码/测试 token), 原始子串扫描 (tmp 字符串/内联处理器), server.js 419 顶层函数 1 次出现扫描, 顶层 const 箭头 27 个与顶层 let 122 个 1 次出现扫描, 关键符号的引用清单.
2. 写评估文档 `D-20261216-04-dead-code-cleanup-assessment.md`: 判据 (来自历史定案: 服务的输入是否还可能存在 / 是否仍有调用点), 总表 (候选 / 证据 / 是否活代码 / 风险 / 建议), 逐项详述, 不建议动的清单, 下一实施任务建议 (T-25 范围与验收).
3. 更新 `docs/decisions/README.md` 索引与 `docs/current/CONFLICTS.md` (C-22).
4. 跑 `node test/fwlint.mjs`, `node test/runall.mjs --only=doc`, `node test/commentlint.mjs` 核对; 记录隔离事实.

## 验收标准

1. 新增 `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`, 含判据, 总表, 逐候选证据 (行号/引用计数/测试依赖), 且与当前磁盘事实一致.
2. README / CONFLICTS / decisions README 三处文档改动只含本轮允许项; `docs/current/CONFLICTS.md` 追加 C-22 且状态为 open (尚未修 README), 其余原有 21 行不变.
3. 产品代码与测试零改动: `public/index.html` 1311461 `A59D1C4A...`, `server.js` 748735 `AE80B6A6...`, `test/` 全部未变; HEAD 仍 `31a868ac`.
4. `fwlint` 零全角, `runall --only=doc` 6/6, `commentlint` 仍 5 处既有.
5. 隔离: 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E29767...AA41C` 未变; `config/` 8/8; PID 10724/16420 存活; `test-manual/` 无 T-24 残留.

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
node test/commentlint.mjs
node test/sputilcheck.mjs
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]` / `[文档]`. 报告给出新增/改动文件哈希, 候选证据与源码行号核对, 文档 lint 结果, 隔离核对结果.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1311461 字节 `A59D1C4A8C73871568C7C9FFEE27D98B93BC7B0366FE5E74EADFF048A31E5DD9` (661 函数 / 8 轮 / 21644 行 CRLF)
- `server.js` 748735 字节 `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82`
- `docs/decisions/README.md` 688 字节 `896612FB64CC830681F706B1AD12B4643A82BDC0DF86ECFEDD8E859430F8324B`
- `docs/current/CONFLICTS.md` 25517 字节 `D3372708C5EFA51FB28F6299C673AF4036BDFA0C2B108C370925C07B7E1CD837`
- 回滚快照 `backup/rollback-T-20261216-24/` (2 快照 + MANIFEST, config 8 文件哈希)
