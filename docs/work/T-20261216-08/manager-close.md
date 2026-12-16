# T-20261216-08 管理者结案

结案时间: 2026-12-16 05:28 +08:00

结案角色: 本仓库管理员(管理者)

依据: 独立验收者 verifier-10 的 `verdict.md` 结论 `PASS`, 无阻断缺陷, 3 条建议级事项已逐项处置.

## 结案结论

- T-20261216-08 结案. `LanShelf 分阶段整改计划` 第 4 阶段第一步 (服务端生命周期边界) 已落地: 优雅关闭的状态与流程从 `server.js` 提取到 `src/server-lifecycle.js` (`createServerLifecycle`, 零 `require`, 依赖全部注入), `server.js` 改为装配与解构, `handle()` 的排空判断改为 `isDraining()`, 退出前清理经 `onBeforeExit` 注入.
- 等价性经独立验收: verifier-10 把快照 `beginShutdown` 与模块 `beginShutdown` 按三处注入点归一后逐 token 比对, 函数体完全一致; `DRAIN_MAX_MS` 边界值 11 组实测对拍逐组相等 (含 `'abc'` 两侧同为 `NaN`, `50` 与 `'-5'` 两侧同为钳到 `100`); 幂等, 退出码归一, `finish` 只执行一次, 清理异常被吞, 三条日志文案, 503 响应体与 `Connection: close` 头全部一致; 日志行与诊断行经字节级比对相同.
- 最终实测: `serverlifecycle` 61/0; `shutdowncheck` 46/0; `gracetailcheck` 33/0; `exccheck` 24/0; `transcodecheck` 131/0; `runall --only=serverlifecycle` 1/1; `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle` 8/8 (75/54/52/48/106/103/76/61); `fwlint` 352 文件零全角; `runall --only=doc` 6/6.
- 真实数据: `logs/admin-audit.log` 18212 字节 SHA-256 `C6E29767...A41C` 未变; `server.diag.log` 175266, `server.err.log` 0, `tray.log` 131826 未变; `server.out.log` 由原有 PID 16420 的 `/api/stats` 轮询增长, 内无关闭相关行; `config/` 8 文件 mtime 均早于本任务; PID 10724 与 16420 未触碰.
- 产物: 新增 `src/server-lifecycle.js` 与 `test/serverlifecycle.mjs`; `test/runall.mjs` 只新增一条 `groupOnly` 登记; `docs/current/ARCHITECTURE.md` 第 3 节与 `CONFLICTS.md` M-5 各追加一条; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未暂存, 未提交.

## 建议级事项处置

verifier-10 提出 3 条建议, 均已在结案前处理:

1. `server.js` 解构的 `DRAIN_MAX_MS` 无代码引用. 处置: 保留该绑定, 在解构处补一段说明, 写明它的四处使用都在模块内, 保留是为让关闭预算的名字在装配处可见; 若后续清理, 同步 `ARCHITECTURE.md` 第 3 节那一句. 依据: 保留与清理对行为等价, 保留可减少一次跨文件同步改动. `[读码]`
2. `test/serverlifecycle.mjs` 第 10 组分节标题打印字面 `\n`, 第 2 组有重复条件 `t.beforeExitCalls === 1 && t.beforeExitCalls === 1`. 处置: 标题改为真实换行, 重复条件收敛为单次判断. 复跑 `serverlifecycle` 仍 61/0, 断言数与通过数未变. `[实测]`
3. `report.md` 两处前置评估数字与源码不符. 处置: `SET_DOC` 由"14 处分支"改为"21 次出现, 17 处分支点 (11 处 `if (SET_DOC`, 5 处 `!SET_DOC`)"; 行数由"21279 行"改为"总行数 22324, 非空行 21279"; `server.js` 同步标注"总行数 13442, 非空行 12757"; `fwlint` 文件数补注"以当次输出为准". `[实测]`

## 观察项 (不阻断, 无需修订)

- D1: `drainMaxMs` 传 `null` / `false` / `''` / `0` 时模块内得 `100`, 而基线表达式 `Math.max(100, Number(x || 3000))` 应得 `3000`. 生产路径 `server.js` 传入的是 `process.env.DRAIN_MAX_MS || 3000`, 该表达式已把四者归为 `3000`, 差异在真实调用路径不可达. 不改代码, 记录在案.
- D2: 真实生产实例的关闭演练未做 (任务书禁止杀或重启 PID 10724 与 16420). 关闭流程的等价性证据来自源码逐语句比对, 注入桩单元测试, 以及 `shutdowncheck`/`gracetailcheck`/`exccheck` 自起的临时实例黑盒测试.
- D3: `server.js` 的 TDZ 极端时序 (在 `const server = http.createServer(...)` 执行前触发 `noteServerError` 达阈值导致 `getServer()` 抛错) 未构造实测. 该风险在提取前快照中同样存在, 非本次引入.

## 对 LanShelf 分阶段整改计划的影响

- 第 1 阶段上下文止血: T-20261215-01 已 passed 并获管理员确认.
- 第 2 阶段 P0-3, P0-2, P0-1 与第 3 阶段 P0-5, P0-4: T-20261215-02 已修复并验收.
- 第 3 阶段 P1-1 多实例数据目录锁: T-20261216-01 已完成并验收.
- 第 3 阶段四项模块边界: T-20261216-03/04/05/07 完成并验收; 测试夹具与隔离由 T-20261216-02/06 完成.
- 第 4 阶段 (原计划 5 项): 第 1 项"服务端先拆配置, 会话, 缓存策略, 任务注册和生命周期"至此**全部完成** (配置/会话/缓存策略/任务注册/生命周期五个模块). 第 2 项前端 `bootShared / bootHome / bootSettings` 拆分, 第 3 项同步总线脱离 DOM 与全局 `SP`, 第 4 项托盘监督器从 WinForms UI 抽离, 第 5 项删旧兼容路径, 均未开始.

## 下一任务决定

管理者决定启动 `T-20261216-09`, 目标为第 4 阶段第 4 项: 把托盘监督器 (`Start-Server` / `Stop-Server` / `Restart-Server` / 健康探活状态机与调度) 从 `tray.ps1` 的 WinForms UI 中抽离为可独立加载的监督器层, 保持行为等价. 取舍依据 (以当前源码为准):

- `tray.ps1` 1079 行, 47 处 WinForms / Drawing 引用, 其中监督相关 (`Start-Server` 到 `Start-RestartNow`, 含健康探活全部函数) 与 UI 相关的耦合面窄: 监督器只通过 `$script:Ni.ShowBalloonTip` 与 `[System.Windows.Forms.MessageBox]::Show` 触达 UI, 其余是进程, 端口, HTTP, 日志.
- `test/trayhealthcheck.mjs` 已用 "截取 `# ===== 主流程` 之前整段 dot-source" 的方式加载函数区, 说明函数区与主流程已天然分界; 抽出监督器后该套件可直接改为加载新文件, 并新增对 UI 桩的断言.
- 前端两项 (boot 拆分, 同步总线解耦) 经 T-20261216-08 前置评估确认: `bootShared/bootHome/bootSettings` 三函数在文件中并不存在, 主脚本是单层 IIFE 内 1029 个顶层声明 (646 个 `function`, 198 个 `const`, 121 个 `let`, 64 个 `async function`), 302 个函数不触达 DOM/`SP`/`state`/storage/`fetch`, 408 个触达; 拆分必须先有状态归属设计, 不适合直接开工, 故排在托盘监督器之后.

## 未做事项

- 未执行 git 提交或推送; 未改真实配置, 真实缓存或运行中服务; 默认全量与浏览器组未重跑.
- 既有 `CONFLICTS.md` 中 `open` 项未在本任务处理.
