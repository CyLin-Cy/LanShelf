# T-20261216-27 员工报告

任务编号: T-20261216-27

对应要求: 按 `D-20261216-04` 第 7 节 T-27 建议, 整链删除 2026-10-17 起已无实际作用的 `background` 历史字段与 `POST /api/play/background` 路由 (评估标注为高风险, 本轮充分核实调用面后实施).

## 1 改动文件与数值 ([实测])

| 文件 | 改前字节 / SHA-256 | 改后字节 / SHA-256 | 改动 |
| --- | --- | --- | --- |
| `server.js` | 748735 `AE80B6A6...CB82` | 746733 `92B5F8D581A164AB2A29E21E719EC503E2066D5C5E5A2FA8AF906F77528107AE` | 1) 删 `AUDIT_ACT` 的 `'play/background': '换播放背景',` 行; 2) 删 `/api/play/status` 两处回包的 `background: !!oj.background,` 与 `background: !!job.background, ...` 行; 3) 删整个 `if (p === '/api/play/background' && req.method === 'POST') { ... }` 路由块 (注释 4 行 + 代码 21 行 + 尾空行, 共 26 行); 4) 11138 注释 `(见 sweepPlayJobs 那段注释)` 改为 `(见上面关于宽限期清扫已删除的说明)`. 净 -2002 字节. 残留: `\.background` 0 处, `play/background` 0 处, `AUDIT_ACT` 仅定义与使用各 1 处 (无该键) |
| `src/task-registry.js` | 11728 `A6921B0A...A600` | 11698 `95B9B6C6E02428D6A2555D242F8559EDF28BAE413208DE883366E9E8B3BFE4A1` | `playJobsSnapshot` 条目行: `rel: rec.rel || '', background: !!rec.background, forced: !!rec.force,` -> `rel: rec.rel || '', forced: !!rec.force,` (键序变为 rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching) |
| `public/index.html` | 1310335 `FB6491C5...25422` | 1309856 `065A57D61FE4984EE5F2893DA3D2E7BF9AB9F4B275733EEBA8822FBB52C86B93` | 1) bgchip spec gate 去掉 `[...jobsByRel.values()].some((j) => j.background) ||`, 现为 `gate: () => jobsByRel.size > 0 || Date.now() < jobsExpectUntil,`; 2) 修正 6 处过时注释: 节头 3318 ("转封装后台任务" -> "转封装任务状态条"; "2 秒问一次" -> "按 bgchip spec 的间隔"; 去掉 sweepPlayJobs/宽限期) / jobsByRel 3327 注释形状 / bgNow 3375 / renderBgChip 3394 / goBackground 4895 (删对已删路由的提及) / 5245 "把标志立回来" (改为现状); 3) CRLF 21616 -> 21612 / 裸 LF 0 / 双 CR 0 / 无 BOM / 21612 行; 函数数 658 不变; 全文 `\.background` 0 处, `play/background` 0 处; 剥注释后仅 CSS 的 `background` 属性 |
| `public/parts.json` | 18434 `1F64590C...4FA10` | 18434 `1F64590C...4FA10` | 未变: 函数数/归属与 index 无关的 background 改动 (sputilcheck 292/0, partlint 3/0) |
| `PROJECT-MAP.md` | 25029 `F04E3911...11C2` | 25009 `854D83C04C17BCF2FFF4CA814A70FD0DFB3F7EC87AA1D8B0A9B6710200E28237` | 重生成: server.js 13412 -> 13383 行; index.html 21617 -> 21613 行 / 676 函数不变; 分区名 "转封装后台任务" -> "转封装任务状态条"; 路由 44 -> 43 条 (删 `/api/play/background`) |
| `test/taskregistry.mjs` | 20247 `1DCADBF1...3D7B` | 20247 `2E89A067A0F6BC2C5B4035CA6EE93AFEF6404E160AAE412D63387B8E9B263D7B` | 夹具去掉 `background: true`; 断言改为 `!('background' in snap.jobs[0])`; 字段顺序断言改为 `rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching` (10 键); 76 通过 / 0 失败 |
| `test/syncgatecheck.mjs` | 8276 `DEB8C223...D0E9` | 8371 `A88A9EE2419BCD7C316081F22AF458BB9634688ED6E6D7A435CAC451AD836810` | 头注释第 5 行改述; 第 55 行 gate 断言改为 `/gate: \(\) => jobsByRel\.size > 0 \|\| Date\.now\(\) < jobsExpectUntil,/`; 31/0 |
| `test/dpcheck.mjs` | 58500 `1B0E30F7...63E0` | 58378 `842C61BCC5F791B8F3A3531DFEEEE71E5017A45B64434C71DC3BD600EFBB40E1` | 结构-18 改为: `csSrc.indexOf('play/background') < 0 && csSrc.indexOf('.background') < 0 && jobs/done 路由与 playJobsSnapshot/notePlayDone 存在`; 109/0 |
| `test/syncaliascheck.mjs` | 9137 `7A0CEFC2...4D4` | 9137 `5939AC97EB0C8F8F11F0860EA43FE9E7F7AF91430AD07AEE0FFD56C65DF9C17D` | CRLF 断言 21616 -> 21612; 58/0 |
| `docs/current/ARCHITECTURE.md` | 29890 `18441982...8813` | 31136 `FEBE10B6E7121738BC093E30A162C7571FB22C2A245214C534D0FF250746DE06` | 第 7 节新增 T-27 记录 1 行 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 18789 `F9532F49...3204` | 20251 `6D5B2576036A1FB93B0C2817AD19306D47A06F15A60FE00D80539D2B2C499DDA` | 头部新增 T-27 实施记录 1 段 |
| 未改动 | `src/config-store.js`, `public/sp-util.js`, `test/selftest.js`, `test/setcheck.mjs`, `test/runall.mjs`, `tools/` | - | `test/selftest.js` 中构造 `background: true` 的桩数据仅作 SDK 夹具字段, 删后无消费者, 不属断言, 保留原样 (核对 284/0 仍通过) |

## 2 核对与证据 ([实测])

1. `server.js`: `node --check` 0; `git diff --numstat` 相对快照 1 增 / 30 删; 全文 `\.background` 0, `play/background` 0; 剩余的 `background` 字样仅 `GET /api/play/status?rel= -> { ready, converting }: starts the remux in the background` 头注释一处英文 (与任务标志无关, 保留).
2. `public/index.html`: `node --check` 主脚本 (经 `syncgatecheck` vm.Script 编译) 通过; `analyze()` 658 函数 / 8 轮 / home 72 / set 325 / both 261; `buildManifest(analyze(html))` JSON.stringify(...,2)+'\n' 与 `parts.json` 逐字节相等; 从 T-27 快照按报告描述的 7 组注释/条件替换重建与当前逐字节相等 (`index rebuild equals current: true`, 1309856 字节); diff 13 增 / 17 删 (git numstat), CRLF 21612 / 裸 LF 0 / 双 CR 0 / 无 BOM.
3. 协议行为变化 (隔离临时实例 `%TEMP%\t27\run2\`: 8799 端口, LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA 全临时, PID 8268 已停, 8799 无监听):
   - `GET /api/play/jobs` -> 200 `{"jobs":[],"queue":0,"active":0,"max":20,"now":...}` (无 `background` 键)
   - `POST /api/play/background?rel=x` -> 405 `{"error":"只支持 GET"}` (路由块删除后落到后面的 method 检查; 不再有专门回包)
   - `GET /api/play/status?rel=nonexistent.mp4` -> 404 (该路径不存在; 改动只删两处回包的 background 行, 不影响 404 行为)
   - `GET /api/play/done?rel=x` -> 200 `{"events":[],"now":...}`; `GET /api/stats` 带临时本机令牌 (x-local-token) 时 200, 不带凭据时 401 (requireAdmin, 正常鉴权行为)
4. 真实 `logs/admin-audit.log` 149 行无 `play/background` 记录; git 历史与测试无消费者 (前端 `.background` 0 处, 测试仅 taskregistry/syncgatecheck/dpcheck 三处断言, 均已同步).

## 3 回归结果 ([实测], Node v26.15.0, 工作目录 `E:\LanShelf`)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 292/0 |
| `node test/syncaliascheck.mjs` | 0 | 58/0 (CRLF 21612) |
| `node test/syncgatecheck.mjs` | 0 | 31/0 |
| `node test/syncwiringcheck.mjs` | 0 | 40/0 |
| `node test/taskregistry.mjs` | 0 | 76/0 (快照不再含 background, 字段顺序 10 键) |
| `node test/dpcheck.mjs` | 0 | 109/0 (结构-18 改为钉住 background 零残留) |
| `node test/partlint.mjs` | 0 | 3/0 (658, 72/325/261; let 121) |
| `node test/tierlint.mjs` | 0 | 108/0 |
| `node test/fwlint.mjs` | 0 | 464 文件零全角 (验收写 verdict 后 465) |
| `node test/commentlint.mjs` | 1 | 5 处既有 (基线 32), 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 |
| `node test/docacheck.mjs` | 0 | 36/0 |
| `node test/synclive.mjs` | 0 | 120/0 (最终 index 态复跑) |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL (最终 index 态复跑) |
| `node test/gracetailcheck.mjs` | 0 | 33/0 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node --check server.js` / `src/task-registry.js` / `test/dpcheck.mjs` / `test/taskregistry.mjs` / `test/syncgatecheck.mjs` | 0 | 通过 |

## 4 隔离与过程披露 ([实测])

- HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 git add/commit/push.
- 真实 PID 10724 (8787 监听持有者) 与 16420 存活且启动时间未变; `config/` 8/8 未写入 (与 T-27 MANIFEST 一致); `test-manual/` 无 T-27 新增; 临时脚本只在 `%TEMP%\t27\`; 回滚快照 `backup/rollback-T-20261216-27/` 14 快照 + MANIFEST.
- **过程失误披露**: 本轮探查时误执行了不带参数的 `node test/runall.mjs` (约 17:58:36 起, 默认全量第一批 setcheck 打向真实 8787, 只跑了前 35 行日志即因页面鉴权/环境差异报一批 XX,进程 ~1 分钟内被我终止, 未跑完第一个套件), 真实服务因此产生 4 行 sync 客户端日志: `server.diag.log` 175266 -> 175501 (+235 字节, 17:58:39-17:58:44), `server.out.log` 随轮询照常增长, `admin-audit.log` 仍 18212 字节 SHA `C6E29767...AA41C` 未变, `tray.log` / `server.err.log` 未变; setcheck 期间只读 GET (未触发写接口), `config/` 8/8 校验未变; 真实 8787 服务无重启无杀进程. 无 Chrome 残留, 无残留 node 进程 (仅 10724/16420).
- 隔离临时实例共两次 (8799): PID 10372 (GET jobs 探活, 后因 PowerShell 版本不支持 SkipHttpErrorCheck 未完成 POST 探测被停) 与 PID 8268 (完成 5 个端点探测后被停), 均只用临时目录与 8799; 现已确认 8799 无监听, 8787 仍为 10724.

## 5 未做

- 未运行完整默认全量 (只跑了单套件); setcheck 的 7 条既有夹具失败未处理 (T-20 已记录); C-18 proposed 未处置; git 提交未做.
