# T-20261216-27 独立验收结论

任务编号: T-20261216-27

验收者: verifier-34 (只读独立验收)

验收时间: 2026-12-16 18:09 至 18:17 +08:00

结论: **PASS-WITH-NOTES**

说明: 全部产品改动, 测试同步, 文档记录与隔离边界均经独立实测核对, 与报告声称一致; 无阻断项. 文档中有少量数字笔误与行号漂移, 仅作非阻断观察列出, 不影响结案.

## 1 形态与哈希 ([实测])

方法: 用 `%TEMP%\v34\` 下的只读脚本逐文件计算字节数与 SHA-256, 并与 `backup/rollback-T-20261216-27/` 快照及其 MANIFEST 对照.

| 文件 | 当前字节 | 当前 SHA-256 | 对照声称 | 结果 |
| --- | --- | --- | --- | --- |
| `server.js` | 746733 | `92B5F8D581A164AB2A29E21E719EC503E2066D5C5E5A2FA8AF906F77528107AE` | 一致 | 吻合 |
| `src/task-registry.js` | 11698 | `95B9B6C6E02428D6A2555D242F8559EDF28BAE413208DE883366E9E8B3BFE4A1` | 一致 | 吻合 |
| `public/index.html` | 1309856 | `065A57D61FE4984EE5F2893DA3D2E7BF9AB9F4B275733EEBA8822FBB52C86B93` | 一致 | 吻合 |
| `public/parts.json` | 18434 | `1F64590CC1C74C769154D4A8C32818C0644177104CCECD9560343FF77C64FA10` | 未变, 与快照相同 | 吻合 |
| `PROJECT-MAP.md` | 25009 | `854D83C04C17BCF2FFF4CA814A70FD0DFB3F7EC87AA1D8B0A9B6710200E28237` | 一致 | 吻合 |
| `test/taskregistry.mjs` | 20247 | `2E89A067A0F6BC2C5B4035CA6EE93AFEF6404E160AAE412D63387B8E9B263D7B` | 一致 | 吻合 |
| `test/syncgatecheck.mjs` | 8371 | `A88A9EE2419BCD7C316081F22AF458BB9634688ED6E6D7A435CAC451AD836810` | 一致 | 吻合 |
| `test/dpcheck.mjs` | 58378 | `842C61BCC5F791B8F3A3531DFEEEE71E5017A45B64434C71DC3BD600EFBB40E1` | 一致 | 吻合 |
| `test/syncaliascheck.mjs` | 9137 | `5939AC97EB0C8F8F11F0860EA43FE9E7F7AF91430AD07AEE0FFD56C65DF9C17D` | 一致 | 吻合 |
| `docs/current/ARCHITECTURE.md` | 31105 | `A1FCD59E47CB6C743267BCFCBDECAC1DA5478515E8D3097A125CD13A493D259F` | 一致 | 吻合 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 20189 | `8E91D62D998F8BB1DA03AA7D28EB1B6EAD03F2B59CADAAA9226C31B5F512CB1F` | 一致 | 吻合 |
| `public/sp-util.js` | 42455 | `F261ADADCBCC95ABD0EA5A6E8DEF8E3746E286A38D4FA8FE4B57CECB7E2B8C59` | 未变 | 与 T-25 / T-26 快照逐字节相同, mtime 2026-12-16 16:14:07 早于 T-27 快照 (18:00:03); git 中为未跟踪 (`??`), 属既有状态 |
| `test/runall.mjs` | 48167 | `1964F36043447765DFE4ABAD48E8B62DABCDD5382C17AE726A416D667112740E` | 未改 | 与 T-27 快照相同 |
| `test/sputilcheck.mjs` | 34470 | `E0152A30FE8F4E57355D5BC28C9171D730C19C9BC163235345CBC5AECBFA19AD` | 未改 | 与 T-27 快照相同 |
| `test/syncwiringcheck.mjs` | 7100 | `69591E56030DACF4988E960083307D7D1C926BD52A05B86F8A373DA7246941E2` | 未改 | 与 T-27 快照相同 |

- `public/index.html` 行尾指标 [实测]: CRLF 21612, 裸 LF 0, 双 CR 0, 单 CR 21612, 无 BOM, 末尾 CRLF, 按 CRLF 切分 21612 行 (split 结果 21613 含末尾空串); 快照为 1310335 字节 / CRLF 21616. 与报告一致.
- MANIFEST 自洽 [实测]: `files` 14 项, 14/14 的字节数与 SHA-256 与快照文件一致; `head` 为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `note` 记录 pre-T27 的 diag 为 175501, 与当前真实 diag 字节数一致.
- `config/` [实测]: 目录 8 个文件, 8/8 的字节数, SHA-256 与 mtime (ISO 毫秒) 均与 MANIFEST 的 `config` 段一致.
- `PROJECT-MAP.md` 记录口径 [实测]: 当前 `server.js` 按 `split('\n')` 为 13383 (PROJECT-MAP 口径), `public/index.html` 为 21613, 与重生成文本一致.

## 2 改动面与残留扫描 ([实测] + [读码])

方法: 因工作区含大量前序任务的未提交改动, 不使用 `git diff HEAD` 判定改动面, 而是对每个文件与 T-27 回滚快照做 `git -c core.autocrlf=false diff --no-index --numstat` 与逐行 diff.

### 2.1 与快照的 numstat

| 文件 | 增 | 删 | 说明 |
| --- | --- | --- | --- |
| `server.js` | 1 | 30 | 5 个 hunk |
| `src/task-registry.js` | 1 | 1 | 单行替换 |
| `public/index.html` | 13 | 17 | 6 处注释 + 1 处 gate |
| `PROJECT-MAP.md` | 10 | 10 | 行数 / 分区名 / 路由表 |
| `test/dpcheck.mjs` | 13 | 13 | 结构-18 |
| `test/taskregistry.mjs` | 3 | 3 | 夹具 + 断言 |
| `test/syncgatecheck.mjs` | 2 | 2 | 头注释 + gate 正则 |
| `test/syncaliascheck.mjs` | 1 | 1 | CRLF 断言 |
| `docs/current/ARCHITECTURE.md` | 1 | 0 | 第 7 节新增 T-27 行 |
| `docs/decisions/D-20261216-04-dead-code-cleanup-assessment.md` | 2 | 0 | 头部实施记录 1 段 (含换行) |

### 2.2 `server.js` 逐行 diff

唯一新增行 (当前 11135, 快照 11138): `(见 sweepPlayJobs 那段注释)` 改为 `(见上面关于宽限期清扫已删除的说明)`. 其余全部为删除, 仅涉及:

- 快照 2347: `'play/background': '换播放背景',` (AUDIT_ACT).
- 快照 7785: `background: !!oj.background,` (playStatus 的 oj 分支).
- 快照 7801: `background: !!job.background, ...` (playStatus 的 job 分支).
- 快照 11205-11229 路由块: 4 行注释 + 21 行代码 (`if (p === '/api/play/background' && req.method === 'POST') { ... }` 至闭合 `}`), 连同尾空行 11230 共删 26 行; 路由块前空行保留一行作为分隔. 与报告 "4 + 21 + 尾空行共 26 行" 一致. 无其他逻辑改动.

### 2.3 残留与消费者扫描

- `server.js`: `\.background\b` 0 处, `play/background` 0 处 [实测]. 其余 `background` 字样 12 行均为 CSS 颜色串 (3258, 3262, 3291, 3295, 3296, 3307, 3355, 3379, 3401), 374 行注释中的 CSS, 6544 行 `THUMB_BG` 的 `flatten({ background: ... })`, 以及第 14 行英文头注释 `starts the remux in the background` [实测]. `AUDIT_ACT` 定义 (2329) 与读取 (2366) 各 1 处, 键表已无该键 [读码]. `sweepPlayJobs` 仅剩 7843 行历史说明注释 1 处 [实测].
- `src/task-registry.js`: 全文 `background` 0 处 [实测]. `playJobsSnapshot` 条目源码 (131-143) 字段顺序为 `rel, forced, audioIdx, tier, stage, pct, speed, seconds, idleSec, watching` [读码].
- `public/index.html`: `\.background` 0 处, `play/background` 0 处, `sweepPlayJobs` 0 处 [实测]. 其余 `background` 13 行均为 CSS 属性, `background-image` 相关代码或注释, 以及 2861 行历史说明注释 [实测]. `bgchip` spec gate 现为 `gate: () => jobsByRel.size > 0 || Date.now() < jobsExpectUntil,` (9669) [读码].
- 全仓 (排除 backup, logs, test-manual, config, .git, 以及 T-25/T-26 旧任务文档) 扫描 [实测]: 仅以下位置仍出现相关字样, 均非被破坏的消费者:
  - `test/dpcheck.mjs` 783/786/787/792: 结构-18 的负向断言与说明文字.
  - `test/selftest.js`: 桩数据中 `background: true/false` 字段 (267, 366, 1040, 1088, 1099, 1120, 1181-1182, 1223, 1244), 以及注入脚本中 `remuxBackground = true` 赋值与 `out.q3bgReset` 采集 (1207, 1215); 断言清单中无 `q3bgReset` (1964-1966 只断言 `q3cancelCalled` 与 `q3audio`), 赋值成为普通全局变量不影响结果. 该文件不在允许修改范围, 原样保留合理.
  - `test/setcheck.mjs` (694, 1154, 1682, 2292) 与 `test/refusecard.mjs` (203): 均为 `style.background` CSS 赋值.
  - `tools/`: 无相关引用 [实测].
  - 文档: T-27 的 brief/status, ARCHITECTURE 117 行, D-04 的实施记录与历史评估正文, T-24 历史任务包, 均为说明文字.
- 前端任务快照形状 [读码]: `spBgChipPick` (`public/sp-util.js` 254) 直接把 `/api/play/jobs` 回包里的 job 对象放进 Map, `jobsByRel` 不再可能带 `background`; 前端其他读点已不存在. 结论: 未发现被破坏的消费者 [推断, 依据上述静态扫描与测试复跑].

### 2.4 `dpcheck` 结构-18 断言核验 [读码 + 实测]

- `csSrc` 为 `test/dpcheck.mjs:693` 读取的 `server.js` 原文 (未剥注释). 新断言要求 `indexOf('play/background') < 0` 且 `indexOf('.background') < 0`, 并要求 `p === '/api/play/jobs'`, `p === '/api/play/done'` 分支仍在, 以及 `server.js` 中保留 `function playJobsSnapshot()` (4961 行薄转发) 与 `function notePlayDone(` (4958 行). 上述字符串均存在, 断言通过且合理: 它把 "路由与字段已删" 和 "jobs/done 仍可用" 同时钉住, 不会因注释措辞变化而假红 (说明文字在断言之外). 轻微局限: `indexOf('.background')` 比 `\.background\b` 更宽, 将来若出现 `.backgroundImage` 之类也可能误命中, 属风格问题, 不阻断.
- 未覆盖 `src/task-registry.js` 的字段剥离, 该点由 `test/taskregistry.mjs` 覆盖.

### 2.5 `taskregistry` 字段顺序断言 [读码 + 实测]

`test/taskregistry.mjs:232` 断言 `Object.keys(snap.jobs[0]).join(',') === 'rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching'`, 与 `src/task-registry.js:131-143` 的对象字面量顺序逐项一致; 226 行断言 `!('background' in snap.jobs[0])`; 夹具 (219) 已去掉 `background: true`. 合理.

## 3 语义核对 ([实测])

- `analyze(html)` (经 `tools/dev/parts.mjs`): 顶层函数 658 (去重后仍 658, 无重名), 闭包 8 轮, 归属 `{ home: 72, set: 325, both: 261 }`. 与报告一致.
- 主脚本编译: `new vm.Script(res.script)` 成功, 主脚本 907651 字符.
- `buildManifest(analyze(html))` 经 `JSON.stringify(manifest, null, 2) + '\n'` 为 18434 字节, 与磁盘 `public/parts.json` 字符串逐字节相等, SHA 与快照一致.
- 从快照重建 index: 用快照 `public__index.html` 与当前 `public/index.html` 的 7 组片段 (1 节头 3318-3324 映射到当前同区间; 2 jobsByRel 3327; 3 bgNow 3375-3376; 4 renderBgChip 3394-3395 映射到 3394; 5 goBackground 4895-4896 映射到 4894; 6 "把标志立回来" 5245-5247 映射到 5243-5244; 7 gate 9672-9673 映射到 9669), 每组旧片段在重建串中恰出现 1 次, 顺序替换后为 1309856 字节, 与当前文件逐字节相等, SHA `065A57D6...6B93`. 与报告一致. 该重建也独立印证 diff 中除这 7 组外无任何其他字节变化.
- PROJECT-MAP 独立重生成: 复制 `tools/dev/gen-map.mjs` 到 `%TEMP%\v34\`, 仅把输出路径改到临时文件 (源路径常量仍指向 `E:\LanShelf`), 运行后产出 25009 字节 / SHA `854D83C0...8237`, 与仓库 `PROJECT-MAP.md` 逐字节相等. 生成器摘要 [实测]: server.js 34 分区 / 419 函数 / 400 已归类 / 31 锚点; index.html 102 分区 / 676 函数; 路由 43 条; 20 个未归类函数名单与旧版相同.
- bgchip gate 语义等价性 [读码 + 实测]: 旧表达式为 `[...jobsByRel.values()].some((j) => j.background) || jobsByRel.size > 0 || Date.now() < jobsExpectUntil`; `some(...)` 为真必然推出 `size > 0`, 因此第一项在布尔或中被第二项完全吸收, 删除前后对所有 Map 状态与时间取值完全等价 (不依赖是否还有写入者). 实测 16 组组合 (4 种 Map 内容 x 4 种时间关系) 旧新结果 0 处不一致; 空表且窗口过期 false, 空表且窗口内 true, 非空表 true. 另外删除路由后服务端 jobs/status 不再回传该字段, 也不存在向 jobsByRel 写入该字段的路径 [推断]. 该等价只在 `background` 仅作 gate 判据的前提下成立, 扫描确认前端无其他读点 [实测].

## 4 文档核对 ([读码 + 实测])

- `docs/current/ARCHITECTURE.md`: 与快照 diff 仅第 7 节 "前端边界" 下新增 1 行 (当前 117 行), 内容为 T-27 整链清理记录. 其中的数字核对: 路由块 25 行 (4+21, 不计尾空行) 成立; `AUDIT_ACT` 标签删除, status 两处回包删除, 键序 10 键, gate 新表达式, 6 处注释位置名, 4 个测试同步, 函数数 658 / 8 轮, 路由 44 -> 43, 行为面变化描述, 回滚快照路径: 均与实测一致. 小瑕疵: 列出注释位置 4895 / 5245 为快照行号, 当前实际在 4894 / 5243 [实测].
- `docs/decisions/D-20261216-04-...md`: 与快照 diff 仅头部新增实施记录 1 段 (13 行), 原有评估正文 (含 D-9 "不建议本轮删" 与第 7 节 T-27 建议) 原样保留, 符合决策记录追溯用途. 记录中大部分数字与实测一致. 发现 1 处明确笔误: 第 13 行写 `syncaliascheck.mjs CRLF 断言 21616 -> 21614`, 实际测试文件与该记录同一段后文写的是 `CRLF 21616 -> 21612`, 当前文件 CRLF 实测 21612 [实测]. 该笔误不改变任何行为或校验, 列为非阻断观察.
- 另一处措辞观察: D-04 写 `POST /api/play/background 不再路由 (落到 404/405 静态路由表)`. 实测 POST 无该路由时落到后面的 `req.method !== 'GET' && !isHead` -> 405 `只支持 GET`; GET 无该路由时落到末尾 404 `未找到` [实测]. 表述笼统但结论正确, 非阻断.
- 行号类引用 (7785 / 7801 / 4895 / 5245) 均为快照行号或近似位置, 属 AGENTS.md 已声明的易漂移断言, 非阻断.
- `report.md` / `brief.md` / `status.md` 已落盘, 字节数与内容与 lead 转述一致. 报告称 fwlint `461 文件`; 本次复跑为 464 文件 (报告落盘后新增的 T-27 任务文档计入), 当前结果仍为零全角 [实测]. 该计数差异由扫描时点不同引起, 非缺陷.

## 5 测试复跑 ([实测], Node v26.15.0, 工作目录 `E:\LanShelf`)

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node test/sputilcheck.mjs` | 0 | 通过 292 条, 失败 0 条 |
| `node test/syncaliascheck.mjs` | 0 | 通过 58 条, 失败 0 条 (含 CRLF 21612 / 裸 LF 0 / 无 BOM / 658 / 8 轮 / 编译通过) |
| `node test/syncgatecheck.mjs` | 0 | 通过 31 条, 失败 0 条 |
| `node test/syncwiringcheck.mjs` | 0 | 通过 40 条, 失败 0 条 |
| `node test/taskregistry.mjs` | 0 | 76 通过 / 0 失败 |
| `node test/dpcheck.mjs` | 0 | 通过 109 条, 失败 0 条 |
| `node test/partlint.mjs` | 0 | 3 项通过, 0 违规 (658, home 72 / set 325 / both 261) |
| `node test/tierlint.mjs` | 0 | 108 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | 464 文件, 零全角 (验证结论落盘前) |
| `node test/commentlint.mjs` | 1 | 违规 5 处 (index 11922, 12398; setcheck 4361 等), 与既有基线一致, 无新增 |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过 |
| `node test/themelint.mjs` | 0 | 10 项一致 |
| `node test/versionlint.mjs` | 0 | 1.10.1 两处一致 |
| `node test/docacheck.mjs` | 0 | 通过 36 条, 失败 0 条 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 |
| `node test/selftest.js` | 0 | 284 PASS / 0 FAIL |
| `node test/gracetailcheck.mjs` | 0 | 通过 33 条, 失败 0 条 |
| `node test/logpoll.mjs` | 0 | pass=24 fail=0 |
| `node --check server.js` / `src/task-registry.js` / `test/dpcheck.mjs` / `test/taskregistry.mjs` / `test/syncgatecheck.mjs` / `test/syncaliascheck.mjs` | 0 | 全部通过 |

说明: 浏览器组 4 支 (synclive, selftest, gracetailcheck, logpoll) 均全部复跑, 复跑时将 `LOCALAPPDATA` 指向 `%TEMP%\v34\lapp` 以隔离临时令牌与缓存; 各支自带临时端口 (8796 / 8813 / 8899) 与临时数据目录, 未使用 8787. 未运行无参数 `node test/runall.mjs`, 未运行 `test/setcheck.mjs` 对真实服务的探测.

## 6 隔离与真实环境核对 ([实测])

- git: `HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76` (与基线相同, 无新 commit), `git diff --cached --name-only` 为 0 行 (无暂存). 工作区含前序任务的未提交改动, 属既有状态; 与 T-27 快照比对的改动面见第 2 节.
- 真实进程: PID 10724 (node, 命令行 `E:\LanShelf\server.js`, 启动 2026/12/15 10:08:33) 与 PID 16420 (node, 启动 2026/12/15 02:07:06) 存活且启动时间未变; 8787 监听持有者仍为 10724.
- 端口: 8799, 8796, 8813, 8899, 8806, 9340, 9341, 9361, 9349 在我全部操作结束时均无监听; 8787 仅 10724. 无残留的临时 node 或 chrome 进程 [实测, 按命令行过滤].
- 真实日志:
  - `logs/admin-audit.log`: 18212 字节, SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 149 行, 无 `play/background` 记录; 我操作前后一致.
  - `logs/server.diag.log`: 175501 字节, 自 T-27 快照以来未再增长; 末尾 4 行为 2026-12-16 17:58:39 至 17:58:44 的 sync open / broadcast / close, 与已披露的误跑时间窗吻合.
  - `logs/server.out.log`: 我首次读取 182352 字节, 结束时 182996 字节, 增量来自真实托盘每 30 秒一次的 `GET 200 /api/stats` 既有轮询; 2026-12-16 日志中 17:58:36 至 17:58:40 出现一组一次性只读请求 (`HEAD /`, `GET /`, `/app.css`, `/sp-util.js` 404, `/cue-preview.vtt`, `/favicon.svg`, `/api/config?full=1` 两次, `/api/browseopts`, `/cue-preview.mp4` 206), 之后恢复为纯 `/api/stats` 轮询; 该窗口内无 POST, 无 `/api/play/background`, 无配置写入请求. 与报告披露的 "误执行无参 runall, 第一批 setcheck 打向真实 8787, 只读 GET, 约 1 分钟内终止" 一致; 日志中 `/sp-util.js` 404 是该测试对旧静态路径的既有探测结果, 不属写入.
  - `logs/server.err.log` 0 字节, `logs/tray.log` 131897 字节, 均未变.
- `test-manual/`: 无 T-27 新增, 最新条目时间均为 2026-12-15 及更早 [实测].
- 回滚快照: `backup/rollback-T-20261216-27/` 含 14 个快照文件 + `MANIFEST.json` (4671 字节), 自洽 [实测].

## 7 隔离临时实例探测 ([实测])

方法: 将 `server.js`, `src/`, `public/`, `tools/` 复制到 `%TEMP%\v34\inst` 与 `inst2`, 设 `PORT=8799`, `HOST=127.0.0.1`, `LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, `BROWSE_ROOT` 全部指向临时目录, `SHARP_DISABLE=1`. 使用 `E:\LanShelf\server.js` 的当前版本副本启动, 以 `127.0.0.1` 访问; 结束后 kill 子进程并确认 8799 无监听, 无残留进程. 两次临时实例 PID 为 16220 与 5236, 均已停止.

| 请求 | 状态 | 回包摘要 | 与报告对照 |
| --- | --- | --- | --- |
| `GET /api/play/jobs` | 200 | `{"jobs":[],"queue":0,"active":0,"max":20,"now":<ts>}` | 一致; 无 `background` 键 |
| `POST /api/play/background?rel=x` | 405 | `{"error":"只支持 GET"}` | 一致; 落 method 检查 |
| `GET /api/play/background?rel=x` | 404 | `{"error":"未找到"}` | 补充观察; GET 无专用路由 |
| `GET /api/play/status?rel=nonexistent.mp4` | 404 | `{"error":"这个文件不在列表里,或路径越界"}` | 一致 |
| `GET /api/play/done?rel=x` | 200 | `{"events":[],"now":<ts>}` | 一致 |
| `GET /api/stats` (无凭据) | 401 | `{"error":"需要管理员登录(或会话已过期)","code":"admin-required"}` | 该端点要求管理员; 报告称 200, 见下 |
| `GET /api/stats` (带临时 `local.token` 的 `x-local-token`) | 200 | 运行统计 JSON | 与报告 200 一致; 说明报告探测时携带了本机令牌或等价身份 |
| `GET /api/config` | 200 | version 1.10.1, dataDir 为临时目录 | 正常 |

补充说明: 因测试目录内没有可播放视频, `/api/play/status` 的两个 converting 分支未能通过 HTTP 命中; 两处回包对象已无 `background` 字段由 2.2 逐行 diff 与 `\.background` 零残留静态证明 [读码]. `/api/stats` 的首次 401 是我未带头部的探测方式导致, 带本机令牌后 200, 不构成与报告的矛盾.

## 8 验收者自身写入与操作说明

- 仓库内唯一写入: 本文件 `docs/work/T-20261216-27/verdict.md`. 未修改任何产品代码, 测试, 其他文档或配置, 未执行 git add / commit / push.
- 所有临时脚本与临时实例目录均在 `%TEMP%\v34\` 下. 未写真实 logs / config.
- 实测过程启动的临时服务仅两组 (8799, 临时目录), 已停止并确认端口释放; 未触碰 PID 10724 / 16420, 未运行无参数 `node test/runall.mjs`.
- 运行只读测试与浏览器组期间, 真实 `logs/server.out.log` 因托盘轮询 `/api/stats` 正常增长, `admin-audit.log`, `server.diag.log`, `server.err.log`, `tray.log` 与 `config/` 均未变化.

## 9 结论

### 阻断项

无.

### 非阻断观察

1. `D-20261216-04` 第 13 行实施记录写 `syncaliascheck.mjs CRLF 断言 21616 -> 21614`, 与实际 `21612` 不符 (笔误); 建议后续顺手更正为 `21612`.
2. `D-20261216-04` 第 13 行 "落到 404/405 静态路由表" 措辞笼统: 实测 POST 得 405 (方法检查), GET 得 404 (无路由); 建议改为 "POST 落 405 只支持 GET, GET 落 404".
3. `ARCHITECTURE.md` T-27 行写 "删路由块 (25 行)", 报告写 "共 26 行"; 两者计数口径不同 (路由块本体 25 行, 含尾空行 26 行), 建议统一为 "含尾空行 26 行".
4. 文档中引用的注释与回包位置 (4895, 5245; 7785, 7801) 为快照行号; 当前实际注释在 4894, 5243, 两处回包对象分别在 7776-7785 与 7792-7800 (被删字段原位于当前 7783 与 7798 之后); 属 AGENTS.md 已说明的可漂移行号, 不阻断.
5. `server.js` 仍保留少量历史说明性质的中文 "后台" 措辞: 12309-12310 行注释 (`后台续命轮询`, `有没有转后台`) 与 7734 行注释 (`从后台切回前台`), 以及 7822 行日志串 `后台转封装失败`. 它们不读写 `background` 字段, 不在本任务标志范围内, 属注释/日志措辞残留, 不影响行为.
6. `public/index.html` 2861, 4757, 6296 行注释仍提到已删除的 `remuxBackground` / `backgroundRemux` 名称, 但均以历史说明口吻出现 (如 "已经删了"), 不构成字段消费; 不在本任务要求的 6 处注释内, 可选后续清理.
7. `dpcheck` 结构-18 的 `indexOf('.background')` 判定略宽于 `\.background\b`, 将来若 `server.js` 出现 `.backgroundImage` 类标识符会误红; 目前通过且不影响正确性.
8. `report.md` 中 fwlint 文件数为 461, 当前复跑为 464 (因 T-27 任务文档落盘后文件数增加), 当前仍零全角.
9. 历史夹具: `test/selftest.js` 的桩数据与注入脚本仍含 `background` 字段赋值与 `remuxBackground` 全局赋值, 按 brief 明确排除而未改; 该文件断言不依赖这些值, 复跑 284/0 通过.

结论: 接受 (PASS-WITH-NOTES). 报告声称的全部哈希, 行尾指标, 改动面, 语义指标, 测试计数与隔离事实均经独立复核成立; 仅文档数字笔误与少量注释措辞残留, 无阻断项.
