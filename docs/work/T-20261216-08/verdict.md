# T-20261216-08 验收结论

任务编号: T-20261216-08

验收对象: 服务端生命周期边界 `server-lifecycle` 提取 (优雅关闭状态与流程).

验收方式: 只读复核. 未修改 `server.js`, `src/`, 任何测试文件, 配置与文档. 唯一写入文件是本文件.

事实源: 磁盘当前源码, `backup/rollback-T-20261216-08/` 快照, 本次实测输出. 不以 `report.md` 断言为准.

验收时间: 2026-12-16 05:07 至 05:20 +08:00.

## 结论

**PASS**

提取后模块与快照内原实现逐语句等价, 六项核对点全部成立, 必须复跑的七个套件全部通过 (0 失败). 未发现阻断问题. 另有三条建议级事项, 均不影响产品行为, 见"发现的问题".

## 逐项核对表

### 核对点 1: 模块 `createServerLifecycle` 与原 `beginShutdown` / `draining` / `shutdownStarted` / `DRAIN_MAX_MS` 逐语句等价

结论: 等价.

证据强度: [读码] 逐段对照 + [实测] 边界值数值对拍.

关键位置: `src/server-lifecycle.js` 的 `createServerLifecycle` / `beginShutdown` / `finish`; 快照 `backup/rollback-T-20261216-08/server.js` 中同名 `beginShutdown` 与 `DRAIN_MAX_MS` 定义.

做法: 把快照内 `beginShutdown` 整体与模块内 `beginShutdown` 整体抽出, 按注入点做归一替换后逐 token 比对. 替换仅三处, 且都是等价改写: `[...getSyncClients()]` 对应 `[...syncClients]`, `[...getPlayAborts().values()]` 对应 `[...playAbort.values()]`, `const server = getServer();` 对应外层作用域已有的 `server`. 归一后两条函数体除注释文字外完全一致.

分项确认:

- `DRAIN_MAX_MS` 归一形式: 快照为 `Math.max(100, Number(process.env.DRAIN_MAX_MS || 3000))`. 现 `server.js` 传入 `drainMaxMs: process.env.DRAIN_MAX_MS || 3000`, 模块内为 `Math.max(100, Number(d.drainMaxMs === undefined ? 3000 : d.drainMaxMs))`. 生产路径上 `process.env.DRAIN_MAX_MS || 3000` 的取值只可能是非空字符串或数字 `3000`, 永不为 `undefined`, 故模块内的 `undefined` 分支在生产路径上不触发, 两侧表达式等价. [读码]
- `DRAIN_MAX_MS` 边界值语义: 对 `undefined` / `''` / `'400'` / `'abc'` / `'0'` / `'-5'` / `'3000'` / `3000` / `50` / `null` / `'2.5'` 十一组输入实测对拍, 基线表达式与模块结果逐组相等, 含 `'abc'` 两侧同为 `NaN`, `50` 与 `'-5'` 两侧同为钳到 `100`. [实测]
- 幂等保护: 两侧均为入口 `if (shutdownStarted) return;` 紧跟 `shutdownStarted = true; draining = true;`, 语句与顺序一致. [读码]
- 关闭顺序: 两侧一致, 均为 SSE 客户端逐个 `closeSyncClient(client, 'shutdown', true)` -> `playAbort.values()` 逐个置 `cancelled='服务正在关闭'` 并 `abort` -> `server.close(() => finish('drained'))` -> `closeIdleConnections()` -> `setTimeout(closeAllConnections + finish('timeout'), DRAIN_MAX_MS)`; 同步异常走 `finish('error')`. [读码] 注: 任务书正文把顺序概述为"停止接受新连接 -> 关闭长连接/同步客户端 -> 中止播放 -> 等待在途请求 -> 退出", 与代码字面顺序 (SSE 收尾在 `server.close` 之前) 不同. 以代码为准: 提取前后代码字面顺序完全相同, 等价性成立; 任务书那句是概述, 不是对代码顺序的重新规定.
- 退出码归一: 两侧同为 `const code = Number.isFinite(Number(exitCode)) ? Number(exitCode) : 0;`, 原样保留. [读码]
- `finish` 只执行一次并清定时器: 两侧同为 `if (exited) return; exited = true; if (timer) { clearTimeout(timer); timer = null; }`, 一致. [读码]
- 退出前清理与日志失败被吞: 快照在一个 `try` 内顺序执行 `sweepOwnCacheTmps()` / 条件 `log` / `diag`, 单一 `catch` 记 `关闭时清理半成品出错:`. 现模块对注入的 `onBeforeExit(reason, how, code)` 整体套同一个 `try` / `catch`, 而 `server.js` 的 `onBeforeExit` 回调体内正是同样三条语句. 覆盖范围与被吞语义一致. [读码]
- 503 响应体与头: `handle()` 内 `res.setHeader('Connection', 'close')` 与 `sendJson(res, 503, { error: '服务正在关闭', code: 'draining' })` 与快照逐字节相同, 仅前置判断由 `if (draining)` 改为 `if (isDraining())`. 对 `handle()` 开头到 `const u = new URL(...)` 之前整段做归一比对 (只替换该判断表达式), 结果完全一致. [读码]
- 三条日志文案: `开始优雅关闭 (${reason}), 退出码 ${code}, 最长等待 ${DRAIN_MAX_MS}ms` / `优雅关闭结束 (${reason}/${how}), 退出码 ${code}` / `优雅关闭过程出错, 直接退出:` 三处字面量在快照与模块中各出现一次且文本一致. [读码] [实测] `gracetailcheck` 与 `shutdowncheck` 黑盒断言命中同文案.

### 核对点 2: `handle()` 的 draining 判断改为 `isDraining()`, 且无遗留裸 `draining` 变量引用

结论: 成立, 无遗留裸引用.

证据强度: [读码] 全文件搜索 + [实测] 黑盒 503 行为.

关键位置: `server.js` 的 `handle` 函数首段; `server.js` 的 `const { DRAIN_MAX_MS, isDraining, beginShutdown } = lifecycle;` 解构处.

- `server.js` 中 `draining` 一词的全部出现位置为四处, 全部是注释或字符串, 无代码级裸变量引用: `handle()` 内的说明注释, `503` 响应体里的 `code: 'draining'` 字符串, 优雅关闭段落的说明注释, 以及"已提取到 src/server-lifecycle.js"的注释. [读码]
- `shutdownStarted` 在 `server.js` 中代码级出现 0 次 (仅快照中存在), 已被移出. [读码]
- 黑盒验证: `shutdowncheck` 的 B 组在同一活跃 keep-alive 连接上管线化补发 `GET /api/stats`, 实得 `503`, 带 `Connection: close`, 正文 `{error: 服务正在关闭, code: draining}`, 且 `out.log` 出现 `GET 503 /api/stats` 请求行. [实测]

### 核对点 3: `getServer` 为延迟取值

结论: 成立.

证据强度: [读码] + [实测] 探针.

关键位置: `server.js` 注入的 `getServer: () => server`; `server` 的 `const server = http.createServer(...)` 声明位于 `createServerLifecycle` 调用之后.

- `server.js` 先创建 `lifecycle`, 之后才 `const server = http.createServer(...)`, 故注入必须是闭包延迟取值, 不能创建时缓存. 当前实现为 `getServer: () => server`, 是延迟取值. [读码]
- 探针实测: 创建时 `server` 为 `undefined`, 构造 `lifecycle` 后 `getServer` 未被调用; 随后给 `server` 赋一个桩对象再调 `beginShutdown`, `getServer` 在调用时才执行并拿到对象, 关闭链路 `server.close` -> `closeIdleConnections` -> `exit 0` 正常走完. [实测]
- 与快照语义一致: 快照内 `beginShutdown` 直接引用自由变量 `server`, 也是调用时解析; 快照中 `beginShutdown` 定义同样早于 `server` 声明, 两者处于同一 TDZ 关系, 未引入新的时序风险. [读码]
- 同类注入 `getSyncClients: () => syncClients` 与 `getPlayAborts: () => playAbort` 亦为延迟取值. `syncClients` 为 `const syncClients = new Set();` 单次赋值, 之后无重新赋值; `playAbort` 由 `src/task-registry.js` 解构而来, 在 `server.js` 中无重新赋值. 故延迟取值与快照的直接引用等价. [读码]

### 核对点 4: `onBeforeExit` 注入语义与文案逐字一致

结论: 成立, 文案逐字一致.

证据强度: [读码] 字节级比对 + [实测] 黑盒日志断言.

关键位置: `server.js` 注入的 `onBeforeExit` 回调; 快照 `finish` 内的 `sweepOwnCacheTmps` 块.

- 回调体内仍调用 `sweepOwnCacheTmps()`, 并把返回值取 `removed` 与 `freed`. [读码]
- 日志行逐字节比对: 快照与当前 `server.js` 该行去除行首缩进后完全相同, 为 `if (gp.removed) log(\`关闭时清掉本次进程写的半成品 ${gp.removed} 个 (${fmtBytes(gp.freed)})\`);`. [读码]
- 诊断行逐字节比对: 快照与当前完全相同, 为 `diag(\`shutdown tmp sweep removed=${gp.removed} freed=${gp.freed}\`);`. [读码]
- `fmtBytes` 仍在 `server.js` 定义并被回调引用, 两侧 token 计数同为 24, 未失效. [读码]
- 黑盒验证: `gracetailcheck` 实得 `关闭时清掉本次进程写的半成品 2 个 (2.9 KB)` 与 `shutdown tmp sweep removed=2 freed=3000`, 断言通过; 同时验证本进程 `.tmp` 被删, 别的 pid 的 `.tmp` 未动, 正式缓存未动. [实测]

### 核对点 5: 模块零 require, 无内置依赖, 外部能力全部经 deps 注入

结论: 成立.

证据强度: [读码] + [实测] 扫描.

关键位置: `src/server-lifecycle.js` 全文; `test/serverlifecycle.mjs` 的"模块独立性"组.

- `src/server-lifecycle.js` 中 `require(` 出现 0 次, 无 `import`. 文件仅 102 行, 无 `fs` / `crypto` / `path` 等内置模块引用. [读码]
- 模块引用的非局部标识符只有 `process` (2 次, 用于默认 `exit` 的兜底) 与 `setTimeout` / `clearTimeout` (各 1 次, 硬上限定时器), 以及 `module.exports`. 均为 Node 运行时全局, 不构成模块间依赖. [读码]
- 全部外部能力经 deps 注入: `log` / `diag` / `getServer` / `getSyncClients` / `closeSyncClient` / `getPlayAborts` / `onBeforeExit` / `exit` / `drainMaxMs`. 前六个缺失时构造函数抛 `TypeError` 并指出缺哪个; `onBeforeExit` 与 `exit` 有默认值. [读码]
- 模块不读取 `server.js` 私有全局: 文件中无 `server.js` 路径引用, 无 `sweepOwnCacheTmps` / `syncCloseClient` / `log` / `diag` 的本地定义, 三者均由注入提供. [读码]
- 回归套件第 12 组"模块独立性"对上述四点做了文本断言, 实测通过. [实测]

### 核对点 6: 死代码与未使用导出

结论: 无删除后无人调用的死代码; 存在一个"模块导出但 `server.js` 解构后未在代码中使用"的绑定, 属建议级, 不影响行为.

证据强度: [读码] 符号 token 计数与全库搜索.

- 快照中被删除的符号在 `server.js` 中均已无残留代码引用: `shutdownStarted` 代码级 0 次, 裸 `draining` 0 次, 本地 `beginShutdown` 定义 0 次. [读码]
- 保留并仍被调用的外部符号未失效: `sweepOwnCacheTmps` 在 `server.js` 中 token 数由快照 2 升至 3 (新增了 `onBeforeExit` 内的一次调用), 定义仍在; `fmtBytes` 24 对 24; `syncCloseClient` 8 对 8; `EXC_EXIT_CODE` 仍被 `noteServerError` 使用. [读码]
- 模块导出 `{ DRAIN_MAX_MS, isDraining, beginShutdown }` 三项, `server.js` 全部解构. `isDraining` 被 `handle()` 调用一次, `beginShutdown` 被 `/api/shutdown` 的 `res.on('finish', ...)` 与 `noteServerError` 各调用一次, 均有实际使用. [读码]
- `DRAIN_MAX_MS` 在 `server.js` 中解构后未被任何代码引用: 全文件中该符号共 5 次出现, 其中 3 次在注释, 1 次为 `process.env.DRAIN_MAX_MS` 读取, 1 次为解构本身. 快照中该符号有 4 处代码级使用 (定义, 两条日志, 定时器), 这些使用已随实现迁入模块. 因此 `server.js` 侧该绑定成为未使用变量. 无行为影响, 见"发现的问题"建议级第 1 条. [读码]
- 反向检查: 未发现"模块定义了但无人调用"的函数. 模块内 `finish` 为内部闭包, 经 `server.close` 回调与定时器两路可达. [读码]

## 测试复跑表

全部在 `E:\LanShelf` 下用 `pwsh` 执行, 命令与任务书一致. 未自造启动探针, 未设置或改写任何环境变量.

| 套件 | 命令 | 通过 | 失败 | 耗时 | 退出码 |
| --- | --- | --- | --- | --- | --- |
| serverlifecycle | `node test/serverlifecycle.mjs` | 61 | 0 | 0.81s | 0 |
| shutdowncheck | `node test/shutdowncheck.mjs` | 46 | 0 | 3.08s | 0 |
| gracetailcheck | `node test/gracetailcheck.mjs` | 33 | 0 | 11.41s | 0 |
| exccheck | `node test/exccheck.mjs` | 24 | 0 | 7.78s | 0 |
| transcodecheck | `node test/transcodecheck.mjs` | 131 | 0 | 54.37s | 0 |
| fwlint | `node test/fwlint.mjs` | 351 文件零全角 | 0 | 0.32s | 0 |
| runall doc 组 | `node test/runall.mjs --only=doc` | 6 套件 | 0 | 5.24s | 0 |

补充复跑 (任务书未强制, 用于交叉确认登记与集成无回归):

| 套件 | 命令 | 结果 | 耗时 | 退出码 |
| --- | --- | --- | --- | --- |
| runall 单套件 | `node test/runall.mjs --only=serverlifecycle` | SUMMARY 1/1 通过 | 0.88s | 0 |
| runall 八套件 | `node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle` | SUMMARY 8/8 通过 (p0fix 75, p0gate 54, p1lock 52, configstore 48, sessionstore 106, cachepolicy 103, taskregistry 76, serverlifecycle 61) | 73.85s | 0 |

任务书要求的七个测试文件全部存在, 无缺失: `test/serverlifecycle.mjs`, `test/shutdowncheck.mjs`, `test/gracetailcheck.mjs`, `test/exccheck.mjs`, `test/transcodecheck.mjs`, `test/fwlint.mjs`, `test/runall.mjs`.

隔离与副作用核查 [实测]:

- 真实 `logs/` 五个文件长度与 mtime 在本次验收前后不变; `admin-audit.log` 仍为 18212 字节, SHA-256 仍为 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 与快照 `real-logs-before.txt` 一致.
- `logs/server.out.log` 由 PID 16420 的既有 `/api/stats` 轮询持续增长 (每 30 秒一行), 非测试写入; 该文件内无 `开始优雅关闭` / `优雅关闭结束` / `shutdown tmp sweep` / `GET 503` 任何一行, 说明测试未落到真实日志.
- 真实 `config/` 八个文件 mtime 均早于本任务, 未被写入.
- 存活 node 进程仍为 PID 10724 与 PID 16420 两个, 未杀未重启.
- 未执行 `git add` / `git commit` / `git push` / `git checkout` / `git stash` / `git restore`. `git status` 与 `git diff --check` 仅用于读取.

## 发现的问题

### 阻断

无.

### 建议

1. `server.js` 中解构出的 `DRAIN_MAX_MS` 未被任何代码引用, 是未使用绑定. [读码] 位置: `server.js` 的 `const { DRAIN_MAX_MS, isDraining, beginShutdown } = lifecycle;`. 影响: 无行为影响, 仅为死绑定; 保留它使 `DRAIN_MAX_MS` 名字在 `server.js` 侧继续可见, 与 `ARCHITECTURE.md` 的描述一致. 处置建议: 二者取一. 若要保留名字, 在解构处加一行说明它当前无调用点; 若要清理, 改为只解构 `isDraining` 与 `beginShutdown`, 并同步 `ARCHITECTURE.md` 第 3 节该句. 不属本任务允许修改范围的必须项, 故不阻断.
2. `test/serverlifecycle.mjs` 第 10 组的分节标题写成单引号字符串内的双反斜杠, 运行时会原样打印 `\n== exit 调用 ==` 而不是换行, 与其他分组的输出形态不一致. [实测] 位置: `test/serverlifecycle.mjs` 的 `console.log('\\n== exit 调用 ==')`. 影响: 仅测试输出观感. 建议改为 `'\n== exit 调用 =='`. 另同一文件第 2 组有一处重复条件 `t.beforeExitCalls === 1 && t.beforeExitCalls === 1`, 语义上等价于单次判断, 建议去掉重复项.
3. `report.md` 第 4 阶段前置评估中的两处计数与当前源码不符, 以源码为准. [实测] 位置: `report.md` 的"第 4 阶段评估结论 (本任务前置)". 差异一: 报告写"全文 14 处 `SET_DOC` 分支", 实际 `public/index.html` 中 `SET_DOC` 共 21 次出现, 去掉 1 处定义与 3 处 `} /* SET_DOC else 块结束 ... */` 收尾注释后, 参与判定的分支点为 17 处. 差异二: 报告写"`public/index.html` 1350647 字节 / 21279 行", 字节数正确, 但文件实际总行数为 22324, 21279 是非空行数. 影响: 属前置评估背景数字, 不进入本次交付物, 不改变提取等价性的任何结论. 建议后续把该类数字标注为"非空行"或直接不写固定行数. 另: 报告与 `CONFLICTS.md` M-5 记录的 `fwlint` 文件数分别为 349 与 348, 本次实测为 351, 属文档落盘导致文件数递增, 不是缺陷, 按 `AGENTS.md` 约定以当次输出为准.

## 未覆盖范围

明确写出本次未验证的部分:

1. 未做真实生产实例的关闭演练. 任务书禁止杀或重启 PID 10724 与 16420, 故未对运行中的真实服务发起 `/api/shutdown`, 也未观察真实实例的关闭日志与退出码. 关闭流程的等价性证据来自: 源码逐语句比对, 注入桩单元测试, 以及 `shutdowncheck` / `gracetailcheck` / `exccheck` 自起的临时实例黑盒测试. [推断] 真实实例行为应与临时实例一致, 但未直接实测.
2. 未复跑任务书"验收标准"第 4 条列出的其余套件: `p0-gate`, `p1lock`, `configstore`, `sessionstore`, `cachepolicy`, `taskregistry`, `admcheck`, `admsec`, `synclive`, `cachecheck`, `playcancel`, `capcheck`, `dpcheck`, `refusecard`, `statscheck`, `docacheck`, `trayhealthcheck`, `versionlint`, `changeloglint`, `commentlint`. 其中八套件 (含前七个中的六个) 经 `runall` 批量复跑通过; 其余未跑. 未跑的原因: 任务书"必须复跑的测试"只列七项, 且未跑项与本任务的关闭流程边界无直接调用关系. [推断] 未跑项不受本次提取影响, 依据是本次改动只涉及 `beginShutdown` 所在段落与 `handle()` 首段一处判断, 但该推断未经实测.
3. 未验证浏览器组与前端行为. `public/index.html` 未改动, SSE 关闭帧 `{reason:'shutdown'}` 与前端 `SP.sync.stopped` 的联动只由 `gracetailcheck` 的既有断言间接覆盖, 未做真实浏览器端到端.
4. 未验证 `server.js` 在 TDZ 边界上的极端时序. 理论上若在 `const server = http.createServer(...)` 执行前就有异常触发 `noteServerError` 达到阈值, `getServer()` 会因 `server` 尚在 TDZ 而抛错. 该风险在快照中同样存在 (`beginShutdown` 直接引用同一自由变量), 不是本次提取引入的. 未构造该时序实测. [推断]
5. 未验证 `drainMaxMs` 传入 `null` / `false` / `''` / `0` 时的生产等价性. 实测这四组在模块内得到 `100`, 而按基线表达式 `Math.max(100, Number(x || 3000))` 应得 `3000`, 存在差异. 但生产路径 `server.js` 传入的是 `process.env.DRAIN_MAX_MS || 3000`, 该表达式已把 `null` / `false` / `''` / `0` 全部归为 `3000`, 故差异在真实调用路径上不可达. 未改动代码验证, 仅静态确认调用点唯一. [读码] [推断]
6. 未核对 `backup/rollback-T-20261216-08/` 之外是否存在其他未提交改动的归属. `git status` 显示除本任务文件外还有大量既有 `M` 项 (`AGENTS.md`, `CHANGELOG.md`, 多个 `test/archive/` 与 `test/定案-*.md`, 以及前序任务新增的 `test/cachepolicy.mjs` 等). 按 mtime 判断, 本次任务只写入了 `src/server-lifecycle.js`, `server.js`, `test/serverlifecycle.mjs`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261216-08/*` 与 `backup/rollback-T-20261216-08/*`. 其余未提交改动的归属未逐一确认, 不属本次验收范围.
7. 未验证回滚流程本身. 快照 `MANIFEST.json` 记录的四份文件哈希与磁盘快照一致 (`server.js` `1B2954C9E240070BF8E781942FFD3BD760FB85BCEB1108BA945A35B87A00102E` 且 749643 字节, `test/runall.mjs` `5E6EEC30...E91E7`, `ARCHITECTURE.md` `E0D2C52C...7F13`, `CONFLICTS.md` `ED11E162...B85F`), 但未实际执行回滚, 也未验证"用快照覆盖后 `server.js` 哈希回到快照值"这一步骤.

## 与 report.md 的差异汇总

以源码与实测为准, 与 `report.md` 不一致之处:

1. `report.md` 写"`SET_DOC` 全文 14 处分支", 实际为 17 处分支点 (共 21 次出现). 见建议级第 3 条.
2. `report.md` 写"`public/index.html` ... 21279 行", 实际总行数 22324, 21279 为非空行数. 见建议级第 3 条.
3. `report.md` 写"`fwlint` 349 文件", 本次实测 351 文件. 属文档落盘后文件数递增, 非缺陷.
4. `report.md` 写"`server.js` ... 12757 行, 420 个函数", 与快照一致 (非空行 12757, `function` 声明 420 处), 无差异. 但需注意 12757 同样是非空行数, 快照总行数为 13442.

`report.md` 其余断言本次均独立复核成立, 包括: 模块零 require; `server.js` 不再定义 `beginShutdown`; `draining` / `shutdownStarted` 已移出; `handle()` 改用 `isDraining()`; `getServer` 为延迟取值; 退出前清理经 `onBeforeExit` 注入且文案逐字一致; `test/runall.mjs` 只新增 `serverlifecycle` 一条登记 (`groupOnly: true`); 既有测试断言未放宽未减少 (`runall.mjs` 相对快照为纯新增两行).
