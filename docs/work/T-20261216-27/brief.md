# T-20261216-27 任务包

状态: current

## 任务编号

T-20261216-27

## 目标

按 `D-20261216-04` 第 7 节 T-27 建议, 整链删除 2026-10-17 起已无实际作用的 `background` 历史字段与 `POST /api/play/background` 路由:

1. `server.js`: 删 `AUDIT_ACT` 的 `'play/background': '换播放背景'`; 删 `/api/play/status` 两处回包 (`oj` 分支与 `job` 分支) 的 `background: !!...background,` 行; 删整个 `if (p === '/api/play/background' && req.method === 'POST') { ... }` 路由块 (含 4 行注释与尾空行); 11138 行 `(见 sweepPlayJobs 那段注释)` 改为 `(见上面关于宽限期清扫已删除的说明)`.
2. `src/task-registry.js`: `playJobsSnapshot` 条目 `rel: rec.rel || '', background: !!rec.background, forced: !!rec.force,` -> `rel: rec.rel || '', forced: !!rec.force,` (键序 10 键).
3. `public/index.html`: bgchip spec gate 去掉 `[...jobsByRel.values()].some((j) => j.background) ||` 半句 -> `gate: () => jobsByRel.size > 0 || Date.now() < jobsExpectUntil,`; 修正 6 处过时注释 (节头 3318 / jobsByRel 3327 / bgNow 3375 / renderBgChip 3394 / goBackground 4895 / "把标志立回来" 5245), 去掉对已删字段/路由/sweepPlayJobs 的提及; 保留全部 CSS `background` 属性与 spAsk 等无关项.
4. 测试同步: `test/taskregistry.mjs` 夹具去 `background: true`, 断言改为 `!('background' in snap.jobs[0])` 与 10 键字段顺序; `test/syncgatecheck.mjs` gate 正则改新表达式与头注释; `test/dpcheck.mjs` 结构-18 改为钉住 `play/background` 与 `.background` 在 server.js 零残留 + jobs/done 路由仍在; `test/syncaliascheck.mjs` CRLF 断言 21616 -> 21612.
5. 重生成 `PROJECT-MAP.md` (`parts.json` 无函数增删, 应不变); `docs/current/ARCHITECTURE.md` 第 7 节新增 T-27 行; `D-20261216-04` 头部补 T-27 记录.
6. 隔离临时实例 (8799, 临时目录) 验证: `GET /api/play/jobs` 200 无 `background` 键; `POST /api/play/background` 不再命中专用路由 (落 405 "只支持 GET"); `GET /api/play/done` / `/api/play/status?rel=不存在` / `/api/stats` 行为正常; 结束后停止临时实例.

## 背景摘要

T-20261216-24 评估 (D-04 D-9) 记录: `POST /api/play/background` 自 2026-10-17 降级为无实际作用, 前端无调用, 但 `background` 字段仍被 `src/task-registry.js:131`,`server.js` 7785/7801 (status 回包),index 9681 bgchip gate,`test/taskregistry.mjs` 219/226/232,`test/syncgatecheck.mjs` 55,`test/dpcheck.mjs` 771-794 结构-18,`test/selftest.js` 若干桩数据使用. 本轮逐项核对: 前端唯一读点是 bgchip gate 的 `some((j) => j.background)` (仅当任务带 background 标志时 gate 为真; 而 `rec.background` 唯一写入点就是被删的路由, 前端已无调用, 所以该半句在现行代码下恒为 false, 删除前后 gate 实际语义等价); 真实审计日志 149 行无 `play/background`; 测试桩数据中的 `background: true/false` 仅作字段夹具, 删除后无消费者. 故可整链删除.

当前基线 (T-26 后): `server.js` 748735 `AE80B6A6...CB82`; `src/task-registry.js` 11728 `A6921B0A...`; `public/index.html` 1310335 `FB6491C5...25422` CRLF 21616, 658 函数 / 8 轮; `public/parts.json` 18434 `1F64590C...4FA10`; `PROJECT-MAP.md` 25029 `F04E3911...11C2`; `test/dpcheck.mjs` 58500; `test/taskregistry.mjs` 20247; `test/syncgatecheck.mjs` 8276; `test/syncaliascheck.mjs` 9137; `docs/current/ARCHITECTURE.md` 29890; `D-20261216-04` 18789.

## 允许修改的文件

- `server.js`, `src/task-registry.js`, `public/index.html` (保持 CRLF), `PROJECT-MAP.md` (生成器)
- `test/taskregistry.mjs`, `test/syncgatecheck.mjs`, `test/dpcheck.mjs`, `test/syncaliascheck.mjs`
- `docs/current/ARCHITECTURE.md`, `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md`
- `docs/work/T-20261216-27/{brief,status,report}.md`
- `backup/rollback-T-20261216-27/`

## 只读范围

其它 `src/*`, `public/sp-util.js`, `test/selftest.js`, `test/setcheck.mjs`, `test/runall.mjs`, `tools/`, 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不动 `isProgramFilesDir`, `fb-sp-logbig`/`fb-sp-auditbig` 旧键清理, `permVer`/`STRICT_NEW_KEYS`, `syncJobs`, `coverFallback`, 全部 CSS `background` 规则, 全部对话框函数.
- 不改 `test/selftest.js` 与 `test/setcheck.mjs` 的夹具数据 (无断言依赖); 不改 `test/runall.mjs`; 不删任何其它路由.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.
- 不运行无参数的 `node test/runall.mjs` (默认全量会打真实 8787 并长时间占用).

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-27/` 与 MANIFEST (含 config 8 项; 记录 diag 当前值).
2. 编辑 `server.js` / `src/task-registry.js` / `public/index.html` (带唯一性断言的精确块删除/替换), `node --check` 与行尾核对.
3. 更新 4 个测试并逐个单跑; 重生成 `PROJECT-MAP.md`; 更新 ARCHITECTURE / D-04 记录.
4. 跑单套件回归 (见下); 起隔离临时实例探测接口行为并停止.
5. 写 `report.md` / `status.md`, 交独立验收.

## 验收标准

1. `server.js`: 不含 `/api/play/background` 与 `\.background`; `node --check` 0; status 两处回包不再带 background; jobs/done 路由仍在.
2. `src/task-registry.js`: `playJobsSnapshot` 条目不含 background, 字段顺序 `rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching`.
3. `public/index.html`: `\.background` 0 处; bgchip gate 为 `() => jobsByRel.size > 0 || Date.now() < jobsExpectUntil`; CRLF 21612 / 裸 LF 0 / 无 BOM; `analyze()` 658 / 8 轮 / 72-325-261; 从快照按 7 组替换重建与当前逐字节相等.
4. `test/taskregistry.mjs` 76/0, `syncgatecheck.mjs` 31/0, `dpcheck.mjs` 109/0, `syncaliascheck.mjs` 58/0; `sputilcheck` 292/0, `syncwiringcheck` 40/0, `partlint` 3/0, `tierlint` 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, selftest 284/0, gracetailcheck 33/0, logpoll 24/0.
5. 隔离临时实例 8799: GET /api/play/jobs 200 且无 background 键; POST /api/play/background 不命中专用路由 (405 "只支持 GET"); 其他播放接口不回归; 临时实例已停, 8799 无监听.
6. 隔离: HEAD `31a868ac` 无新 commit; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E29767...AA41C` 未变; `config/` 8/8; PID 10724/16420 存活; `test-manual/` 无 T-27 新增.

## 检查命令

```text
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/taskregistry.mjs
node test/dpcheck.mjs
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

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节/SHA-256/行尾指标, 隔离实例端点探测结果, 各套件结果, 隔离核对, 以及对本轮过程失误的如实披露.

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `server.js` 748735 `AE80B6A66A067511B052269A46461C010B3DBEABA9351D9372A747F94AA4CB82`
- `src/task-registry.js` 11728 `A6921B0A51E2A600...` (快照 MANIFEST 全值)
- `public/index.html` 1310335 `FB6491C5307C3337731B26D03ED711F11C1581BD8EB0C803180C7EE50BB25422` CRLF 21616
- `public/parts.json` 18434 `1F64590CC1C74C769154D4A8C32818C0644177104CCECD9560343FF77C64FA10`
- `PROJECT-MAP.md` 25029 `F04E391146EBA6E0C9CC502E228017A897B38DCBD67683FFE33BEB78FD1511C2`
- `test/dpcheck.mjs` 58500 `1B0E30F74EE063E0...`; `test/taskregistry.mjs` 20247 `1DCADBF143753E07...`; `test/syncgatecheck.mjs` 8276 `DEB8C223...D0E9`; `test/syncaliascheck.mjs` 9137 `7A0CEFC2...4D4`
- `docs/current/ARCHITECTURE.md` 29890 `1844198289857A764FC88ED01246BEFC99D1FA0313652F3B43C1540CFF9D8813`
- `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` 18789 `F9532F494AB4CF446D0D24FB9F5F02D0CE7376AE333AE4099B19968FF7253204`
