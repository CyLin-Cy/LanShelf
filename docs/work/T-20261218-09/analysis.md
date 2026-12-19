# T-20261218-09 Q-08 只读分析

任务编号: T-20261218-09
对应计划: Q-08 统一异常, 审计, 方法与能力声明
分析者: analyst-q08
基线: `a15d1c7a8066651821a838ce5bad87adabedf82b`
证据口径: 本文件全部结论为 `[读码]` (只读当前源码) 或 `[文档]` (任务包/当前契约转述). 本阶段未启动服务, 未运行任何测试, 无 `[实测]` 结论. 行号是当前基线快照, 长期引用优先使用符号名和路径.

## 0. 结论摘要

| 步骤 | 当前实现 | 与计划/验收的差距 | 结论 |
| --- | --- | --- | --- |
| 1. 未捕获异常受控退出与托盘重启 | `server.js` 已有异常计数与 `beginShutdown` 退出路径; 托盘只有 `/api/stats` 健康探活 | 首次异常仍继续运行; 托盘没有进程退出监听, 端口关闭时健康状态机返回 `ignore`, 退出码 3 不会触发自动重启; 健康日志缺异常原因与退出码字段 | 部分实现, 需补服务端语义和托盘监督 |
| 2. 审计删除与写失败 | `DELETE /api/admin/audit` 对 `truncate` 所有异常静默; `adminAudit` 吞掉所有写异常且只 `warnOnce` 一次 | 非 ENOENT 失败返回 200; 可能无删除留痕却报成功; 无重试, 无计数, 无持续可见告警 | 缺陷确认 |
| 3. GET 副作用与方法处理 | `GET /api/thumbcache` 在空旧位置登记时调用 `setThumbCfg` 写盘; `GET /api/play/status` 可启动转封装任务 | GET/HEAD 有配置/文件/任务副作用; 405 缺 `Allow`; 部分路由方法落空或错误方法执行读逻辑 | 缺陷确认 |
| 4. tls 能力字段 | `GET /api/admin/config` 根据两个环境变量是否存在拼出 `tls`; 服务只调用 `http.createServer` | 字段不代表真实监听; 前端只透传保存, 无任何消费点 | 误导字段确认, 建议删除并明确仅 HTTP |
| 5. 限速 Map 与挑战表上限 | 三个限速 Map 在 `server.js`, 溢出时整表 `clear()`; `src/session-store.js` 的 `addChallenge` 清扫后仍写入 | 限速 Map 位置与任务描述不一致, 不在 `src/session-store.js`; 挑战表可超过 1000; 限速溢出重置旧退避 | 缺陷确认, 需分两处修改 |

## 1. 进程级异常与托盘重启

### 1.1 当前实现 [读码]

服务端 `server.js`:

- 顶层异常处理器: `process.on('uncaughtException', ...)` 与 `process.on('unhandledRejection', ...)` 位于 `server.js` 约 L13124-L13131. 两者都只做 `log(...)` 与 `noteServerError(kind, e)`, 不直接退出.
- `noteServerError` 位于约 L13015-L13032. 它把异常时间戳压入 `excTimes`, 用 `EXC_WINDOW_MS` (默认 5 分钟) 和 `EXC_LIMIT` (默认 10) 计数; 达到阈值后置 `excExiting = true`, 写 `异常过多 ... 主动退出` 日志, 调用 `beginShutdown('too-many-errors', EXC_EXIT_CODE)` (默认退出码 3).
- `noteReqOk` (约 L13036-L13043) 每 100 个 2xx/3xx 请求衰减一次计数. `EXC_LIMIT`, `EXC_WINDOW_MS`, `EXC_DECAY_EVERY`, `EXC_EXIT_CODE` 可由环境变量覆盖 (约 L12998-L13001).
- `beginShutdown` 来自 `src/server-lifecycle.js` 的 `createServerLifecycle` (server.js 约 L13066-L13084). 顺序为 SSE 收尾, abort 运行中的 ffmpeg, `server.close`, `closeIdleConnections`, 硬上限超时后 `closeAllConnections`, `onBeforeExit` 清理本次 `.tmp`, 写 `优雅关闭结束 (reason/how), 退出码 N`, 最后 `process.exit(code)`. 幂等, 退出码非有限归 0, 同步异常走 `finish('error')`.
- 健康/诊断日志: `beginShutdown` 写 `diag('shutdown begin reason=... exitCode=... drainMaxMs=...')`; `noteServerError` 写 `diag('exc <kind> inWindow=<n>/<limit> windowMs=...')`. `uncaughtException` 原文与 `异常过多 ... 主动退出` 写 `log()` (out.log).
- 注释漂移: `server.js` 约 L12986-L12997 与 `tray-supervisor.ps1` 约 L206-L210 仍把现状描述为 "记一条日志然后继续跑". 实际已有阈值退出, 但首次异常确实仍继续. `server.js` 约 L12989-L12990 写 "托盘的退出码判断会把它当作异常退出, 走自己的重启流程", 当前托盘源码没有这段退出码判断.

托盘 `tray-supervisor.ps1` / `tray.ps1`:

- `Start-Server` (约 L57-L154) 仅在启动时拉起 node, 等待端口; 启动失败时读取 `ExitCode` 只用于异常文案 (约 L149).
- `Stop-Server` (约 L156-L198) 主动协作关闭或强杀; `Restart-Server` (约 L200-L204) 只被健康探活或菜单重启调用.
- `Start-HealthWatch` / `Health-ProbeOnce` (约 L312-L334) 每 30 秒请求 `/api/stats`; `Health-Decide` (约 L246-L261) 的规则是: 请求成功清零; `-not $portBusy` 返回 `ignore`; `-not $owned` 返回 `ignore`; 仅端口通但 HTTP 失败且本托盘持有时累加, 连续 3 次才 `restart`.
- 未发现 `Register-ObjectEvent`, `EnableRaisingEvents`, `add_Exited` 或轮询 `HasExited` 的退出监听. `tray.ps1` 只在启动, 菜单, 退出清理中使用 `Proc`; `Start-HealthWatch` 在 `tray.ps1` 约 L617-L618 启动.
- 结论 `[读码]`: 当 node 因 `EXC_EXIT_CODE=3` 退出, 端口不再忙. 健康探活下一次得到 `portBusy=false`, 状态机返回 `ignore`, 不重启. 菜单 `Start-RestartNow` 可人工重启, 但不是自动托盘重启. 托盘注释所称 "退出码判断走重启流程" 与源码不符.

### 1.2 实现设计

#### A. 服务端异常语义

建议把 `uncaughtException` 与 `unhandledRejection` 默认都视为致命, 进入受控退出, 不再默认累计 10 次后才退出. 为保留验收可调性, 可保留现有环境变量, 把 `EXC_LIMIT` 默认值改为 1, 或者把两个处理器分成 `fatal` 立即路径. 推荐保留 `EXC_LIMIT` 机制并把默认值改为 1, 理由:

- 默认行为满足 "未捕获异常记录后受控退出"; 单次异常即进入 `beginShutdown`.
- 既有 `EXC_LIMIT=3/2` 的窗口, 衰减, 合计计数测试逻辑仍可作为可选容错模式保留, 但测试描述和默认值断言要更新.
- 需要 lead 明确: `unhandledRejection` 是否与 `uncaughtException` 同样默认致命. 若只让同步未捕获异常致命, 则未处理 Promise 拒绝仍可累计到阈值; 验收口径需写明.

服务端具体改动:

1. `server.js` 顶层处理器:
   - 记录原始异常栈, 同时写诊断日志 `fatal kind=<uncaughtException|unhandledRejection> reason=<kind> exitCode=<EXC_EXIT_CODE> error=<message>`.
   - 调用 `noteServerError(kind, e)`; 达到阈值时以具体原因调用 `beginShutdown(kind, EXC_EXIT_CODE)` 或 `beginShutdown('too-many-errors', EXC_EXIT_CODE)`, 使健康日志同时包含原因和退出码.
   - `excExiting` 置位后后续异常只记日志, 不重复 `beginShutdown`; `beginShutdown` 自身幂等.
   - 处理器外层仍包 `try/catch`, 保证日志或计数失败不会在异常处理器内再次抛出.
2. `server.js` `noteServerError`:
   - 在调用 `beginShutdown` 前写一条稳定的, 可 grep 的健康日志, 例如 `diag('fatal kind=' + kind + ' exitCode=' + EXC_EXIT_CODE + ' reason=' + kind + ' inWindow=' + ...)`.
   - 保留 `log('异常过多 ... 主动退出, 退出码 ...')` 兼容现有 grep, 或改成同时包含 kind 的文案; 若改文案需同步 `exccheck` 与 `shutdowncheck`.
   - `beginShutdown` 的 reason 建议使用 `uncaughtException` / `unhandledRejection`; 若是累计阈值, 可用 `too-many-errors:<kind>`. 需同步 `test/shutdowncheck.mjs` 中 `too-many-errors` 断言.
3. 退出前行为:
   - 保持 `server-lifecycle.js` 现有排空顺序; `onBeforeExit` 继续清本次 `.tmp`; 确认 `process.exit(code)` 退出码为 3.
   - 若异常发生在 `server` 赋值前, `getServer()` 可能 TDZ 抛错, `beginShutdown` 的 catch 会走 `finish('error')` 并仍以 code 退出; 测试覆盖该早期异常路径.
4. 托盘健康日志消费:
   - `server.diag.log` 已有 `shutdown begin reason=... exitCode=...`; 新增 `fatal` 行后可被托盘 `Get-ErrLogTail` 类函数读取. 托盘退出时记录 `exitCode` 和最后一条 `fatal`/`shutdown begin` 行.

#### B. 托盘自动重启设计 (需先解决写范围)

`tray-supervisor.ps1` 与 `tray.ps1` 不在 `brief.md` 的允许修改文件清单中. 若要满足 "托盘可重启", 必须让 lead 批准把这两个文件加入写范围; 否则只能在服务端记录原因, 无法实现自动重启.

建议托盘侧改动:

1. 状态: 增加 `$script:Stopping` (托盘主动停止/重启中), `$script:Restarting` (统一重启互斥), `$script:ExitWatchTimer`, `$script:RapidExitCount`, `$script:LastStartAt`.
2. 退出监听: `Start-Server` 成功后为 `$script:Proc` 建立退出监听. 可选方案:
   - 用 `Register-ObjectEvent -InputObject $Proc -EventName Exited`; 但 PowerShell 5.1 事件回调与 WinForms 消息循环交互需测试, 且 `$script:` 作用域共享要验证.
   - 更稳妥: 用现有 `$script:SupUi.NewTimer` 注入点增加 1 秒轮询 `Check-ServerExit`, 检查 `$script:Owned -and $script:Proc -and $script:Proc.HasExited`; 单测可注入 timer 桩. 退出清理时停止该 timer.
3. `Check-ServerExit`:
   - 捕获 `$pid`, `$code = $script:Proc.ExitCode`, 清空 `$script:Proc` / `$script:Owned` 前先记录.
   - 读取 `server.diag.log` 或 `server.out.log` 尾部, 提取 `fatal` / `shutdown begin` 的 reason 和 exitCode, 写 `tray.log`: `服务进程退出 pid=... exitCode=... reason=...`.
   - 若 `$script:Stopping` 为真 (Stop-Server / Restart-Server 主动触发), 不自动重启.
   - 若退出码为 0 且非托盘停止, 视为外部正常关闭, 不自动重启; 非 0 且非主动停止则进入自动重启. 该策略需 lead 确认; 至少 code 3 必须重启.
4. 自动重启:
   - 与健康探活共享 `$script:Restarting` 互斥; `Health-ProbeOnce` / `Health-OnProbeResult` 在 `$script:Proc` 已退出时交给退出监听处理, 不再让健康状态机重复重启.
   - 退避与风暴保护: 记录 `$script:LastStartAt`; 若进程存活不足 60 秒即再次退出, 递增 `RapidExitCount`, 延迟 1s, 2s, 4s, 最大 30s 后调用 `Start-Server`; 连续快速退出达到 3 次后停止自动重启, 写 `tray.log` 并弹一次 Warning 气泡, 提示查看日志. 进程稳定运行超过 60 秒或健康成功时清零 `RapidExitCount`.
   - `Start-Server` 若发现端口已被非本托盘服务占用 (`Owned=false`), 不进入自动重启循环, 不把外部服务当作本托盘子进程.
   - `Stop-Server` 在发 `/api/shutdown` 前置 `Stopping=true`, 在 finally 复位; `Restart-Server` 也置位, 避免主动重启被退出监听误判为崩溃.
5. 日志与可观测性:
   - `tray.log` 记录退出码, 原因, 是否自动重启, 第几次, 下次延迟; 失败时写清 `Start-Server` 返回原因.
   - `Health-Decide` 纯函数可新增 `ProcessExited` 参数或独立纯函数 `Exit-Decide([int]$code, [bool]$stopped, [bool]$owned, [int]$rapidCount)` 便于单测.

### 1.3 测试设计

- 服务端正向: 单次 `uncaughtException` 与单次 `unhandledRejection` (默认 `EXC_LIMIT=1`) 均写异常栈, `fatal` 诊断行含 kind/exitCode/reason, `beginShutdown` 日志含 reason/exitCode, 进程退出码 3, 排空完成后退出; 在途请求/SSE 按现有排空规则收尾.
- 服务端可选阈值: 设置 `EXC_LIMIT=3`, 验证前 2 次继续响应 `/api/stats`, 第 3 次退出; 衰减和窗口测试沿用并更新注释.
- 服务端故障注入: 异常处理器内日志/诊断失败 (例如诊断目录只读或注入 log 抛错) 仍不二次抛出, 仍按阈值退出; 连续异常只触发一次 `beginShutdown`; 异常发生在 `main()` 早期/监听前仍以 code 3 退出且日志有 reason.
- 托盘单元: `Exit-Decide` / `Check-ServerExit` 桩测试: 主动停止不重启; code 0 不重启; code 3 触发重启; 快速退出计数到上限后停止并弹 Warning; 外部占用端口不重启; 健康探活与退出监听不会双重启.
- 托盘真机/子进程: 用现有 `NODE_OPTIONS=--require` 预加载注入方式让真实 `server.js` 抛异常退出码 3; 托盘监督器 (测试中 dot-source `tray-supervisor.ps1`, 注入 UI 桩) 观察到新 PID 启动, `tray.log` 含退出码和原因, `/api/stats` 200. 另测托盘 `Stop-Server` 后不自动重启.
- 既有测试同步: `test/exccheck.mjs` (阈值/默认值/日志文案), `test/shutdowncheck.mjs` (C 段 `too-many-errors` 文案与退出码), `test/trayhealthcheck.mjs` (健康探活与注释, 新退出监听用例).

### 1.4 风险与未决

- 写范围缺口: `tray-supervisor.ps1` / `tray.ps1` 当前不允许改; 不改则无法满足托盘自动重启验收.
- 语义选择: 默认单次即退出会改变既有 "文件服务器小异常不重启" 设计; 需 lead 确认 `unhandledRejection` 是否也默认致命.
- PowerShell 5.1 事件/定时器线程安全与测试可注入性需在写入阶段验证; 不要依赖不可靠的 `Register-ObjectEvent` 回调直接操作 WinForms UI.
- 托盘退出监听与健康探活共用状态时可能双重启; 必须有统一互斥和单测.

## 2. 审计删除与写入失败语义

### 2.1 当前实现 [读码]

`server.js`:

- 常量: `ADMIN_AUDIT_FILE = path.join(LOG_DIR, 'admin-audit.log')`, `ADMIN_AUDIT_MAX = 1MB`, `ADMIN_AUDIT_KEEP = 3` (约 L1967-L1969).
- `adminAudit(rec)` 约 L2302-L2329:
  - `try { fs.mkdirSync(LOG_DIR, { recursive: true }); ... fs.appendFileSync(ADMIN_AUDIT_FILE, line + '\n'); if (syncReady) broadcastInvalidate(['audit']); } catch (e) { warnOnce('admin-audit', '警告:管理审计日志写不进去(管理操作仍然生效):' + e.message); }`.
  - 轮转: 文件大于 `ADMIN_AUDIT_MAX` 时依次 `renameSync` `.2 -> .3`, `.1 -> .2`, 当前 -> `.1`; 每次 rename 的异常都被单独 `catch {}` 吞掉; `statSync` 的 catch 也吞掉.
  - 写失败时只调用 `warnOnce`; `warnOnce` 约 L676-L680 用 `warned` Set 保证同一 key 整个进程只输出一次. 之后持续失败不再记录, 恢复也不记录; 没有计数, 没有重试队列, 没有健康状态, 没有 API 字段, 没有前端告警.
  - 返回值是 `undefined`; 调用方无法知道是否落盘.
- `DELETE /api/admin/audit` 约 L2923-L2935:
  - 权限检查 `admPerm(req, 'auditDel')`.
  - `try { await fsp.truncate(ADMIN_AUDIT_FILE, 0); } catch { /* 不存在 = 本来就没得删 */ }`.
  - 无条件调用 `adminAudit({ ..., action: 'admin.audit.clear', ok: true })`, 再 `log('管理审计已清空(留一条删除记录)')`, 返回 200 `{ok:true}`.
  - 缺陷 `[读码]`: `truncate` 的 EACCES/EPERM/EBUSY/EISDIR 等非 ENOENT 错误全部被吞, 文件未截断也返回 200; 随后 `adminAudit` 失败同样吞掉, 仍返回 200 且无成功留痕; 日志还声称已清空并留记录.
- 其他审计调用:
  - `adminAudit` 被 `handleAdminApi` 多处显式调用: challenge/login 成功失败, logout, session.kick, audit.clear, admin.config 等.
  - `createSessionStore({ audit: adminAudit, ... })` (约 L2396) 注入后, `dropUserSessions`, `adminSessionFrom` 的 IP 不符, `createAdminSession` 的 per-user-limit 淘汰等也会调用 `audit(...)`; 这些是后台/会话路径, 无法向 HTTP 响应返回 500.
  - 通用审计钩子约 L10287-L10305: 对 `POST` 或 `DELETE` 且 `/api/*` 且非 `/api/admin/*` 的请求, 在 `res.on('finish')` 里读取 `req.__adm`, 若已认证则调用 `adminAudit({ action: p.slice(5), status: res.statusCode, ok: res.statusCode < 400, ... })`. 由于在响应 finish 后才执行, 此时已无法改变 HTTP 状态码; 失败只会被 `warnOnce` 吞掉.
- `GET /api/admin/audit` 约 L2937-L3014: 先 `stat` 文件再查 `admPerm(req, 'audit')`; 返回 `{size, off, next, text, rotated, more}` 或 missing 时 `{size:0, off:0, next:0, text:'', rotated:false, missing:true}`. 无健康字段.
- 前端: `spRenderAudit` (public/index.html 约 L16746-L16831) 只渲染文本和按钮; `SP.audit` 初始状态 (约 L8469-L8475) 无 health 字段; `spStreamPull` (约 L16623-L16702) 只处理 `missing/rotated/next/text`, 不读取额外健康字段; `au-clear` 分支 (约 L18325-L18334) 依赖 `spFetch` 非 2xx 抛错, 通过 `spAct` toast 显示错误. 当前没有写失败告警 UI.

### 2.2 实现设计

建议抽出 `src/audit-log.js` 或在 `server.js` 建立独立审计写入层, 核心是把 "写失败" 从吞掉改为有返回值, 有状态, 有严格模式.

#### A. 写入层 API

- `write(rec, opts)`:
  - 先确保 `LOG_DIR` 存在; 轮转按现有规则, 但轮转失败计入 `rotateFailCount` 并写告警, 不静默; 只有当前文件超过上限才尝试轮转.
  - 组装 JSONL 行, `appendFileSync`; 成功更新 `lastOkAt`, 清零 `consecutiveFails`; 若之前处于失败态, 写 `审计写入恢复` 日志并广播 `['audit']`.
  - 失败: `consecutiveFails++`, `failCount++`, 记录 `lastError`, `lastFailAt`, 置 `health.ok=false`; 写 `diag('audit write failed kind=... errno=... msg=...')`; 用状态迁移节流写 `log` (首次失败, 每 N 次, 恢复), 不再使用永久只报一次的 `warnOnce('admin-audit')`.
  - 返回 `{ok:true}` 或 `{ok:false, error}`; 不抛异常给后台调用方.
- `writeStrict(rec)`:
  - 供非幂等 HTTP 变更路由使用. 先调用 `preflight()` (确保目录存在, 打开追加句柄或检查可写; 失败立即抛带 `httpStatus=500, httpMessage='管理审计写入失败: ...'` 的错误, 且不执行后续变更).
  - 操作成功后调用 `write(rec)`; 若失败, 抛 `httpStatus=500`, 错误码 `audit-failed`; 不写入 `ok:true` 记录 (或仅在成功追加时写入).
  - 操作失败时写 `ok:false` 记录; 若写失败同样返回 500 并告警.
- `truncateAndRecord(rec)`:
  - 仅用于 `DELETE /api/admin/audit`. 步骤:
    1. 确保 `LOG_DIR` 存在.
    2. 打开审计文件 `'a+'` (不存在则创建; 若存在目录等非 ENOENT 错误直接抛 500).
    3. `truncate(0)`; 只有 `ENOENT` 视为幂等成功 (若 open 时文件不存在, 创建后截断为空即可); 其他错误 (EACCES/EPERM/EBUSY/EISDIR 等) 关闭句柄并抛 500.
    4. 向同一句柄写入 `admin.audit.clear` 记录并 `sync`; 写入失败同样抛 500, 此时已截断但无留痕, 响应必须说明 `审计已清空但删除记录写入失败` 并置告警; 不得返回 200.
    5. 成功后广播 `['audit']`, 写日志.
  - 这样截断与留痕尽量在同一打开句柄内完成, 且只有 ENOENT 被当作幂等.
- `health()` 返回快照: `{ok, failCount, consecutiveFails, lastError, lastFailAt, lastOkAt, pendingRetries, rotateFailCount}`.
- 重试: 可选但建议实现有界内存重试队列:
  - `write` 失败时把 `{rec, attempts}` 放入最多 100 条的队列; 指数退避 (1s/5s/30s) 最多 3 次后台重试; 成功则写恢复日志并广播 `['audit']`; 耗尽后丢弃并增加 `droppedCount`, 持续告警. 注意: 严格路径在操作成功但 append 失败时是否入队要谨慎, 若入队成功会把 `ok:true` 记录补写; 响应仍为 500, 需在文档说明 "已生效但审计延迟落盘". 若 lead 要求严格 all-or-nothing, 需改为预写意图/回滚, 复杂度更高, 列为未决.
  - 后台会话路径 (session-store 注入的 audit) 使用 `write` 非严格模式, 失败只计数告警, 不回滚会话操作; 这些路径本身无法返回 500.

#### B. 路由改造

- 删除 `res.on('finish')` 的通用审计钩子 (约 L10287-L10305), 改为在响应发送前完成审计:
  - 在 `handle()` 中对 `POST`/`DELETE` 且 `/api/*` 非 `/api/admin/*` 设置 `res.__auditCtx = { req, p }`.
  - 在 `sendJson` 发送响应前检查 `res.__auditCtx` 且 `req.__adm && req.__adm.ok`; 计算 `status` 与 `ok=status<400`; 调用 `writeStrict`; 若失败, 把状态改为 500, 响应体改为 `{error:'管理审计写入失败: ...', code:'audit-failed'}`; 成功后标记已写, 再发送原响应.
  - 为降低 "操作已提交但审计失败" 的窗口, 在路由执行变更前对需审计的请求调用 `auditPreflight()`; 失败直接返回 500, 不执行变更. 对非幂等 POST 路由, 预检应放在 `requireAdmin` 之后, 变更之前.
  - 注意: 某些路由在 `sendJson` 之前已经异步完成变更并可能已经写盘; 预检通过后 append 仍可能因磁盘满/权限瞬间变化失败; 此时返回 500 且不写 `ok:true` 记录, 告警可见. 是否接受 "已生效但响应 500" 需 lead 确认.
- `/api/admin/*` 显式调用处:
  - `DELETE /api/admin/audit` 使用 `truncateAndRecord`; 失败返回 500; 不写 `ok:true`.
  - `POST /api/admin/config` 在保存前预检, 保存成功后严格写审计; 失败返回 500 (配置可能已保存, 同上述窗口); `POST /api/admin/logout` 等会话动作同样处理或明确 best-effort 并告警.
  - `adminAudit` 保留为 best-effort 包装给 session-store/后台路径, 但必须返回结果并更新健康状态.
- `GET /api/admin/audit`:
  - 调整权限检查顺序: 先 `admPerm(req, 'audit')`, 再 `stat`/读文件 (避免无权限者通过 `missing`/`size` 侧信道; 这是顺带发现的改进点, 需确认不破坏现有测试).
  - 响应增加 `health: audit.health()` (missing 分支也返回).
  - `GET /api/stats` 增加 `audit: audit.health()` 或 `auditOk/auditFails` 供托盘/排障读取.
- 日志与可见告警:
  - 服务端 `diag` 稳定字段 `audit write failed`, `audit write recovered`, `audit truncate failed errno=...`; `log` 写人读告警.
  - 前端 `SP.audit` 增加 `health: null`; `spStreamPull` 若响应含 `health` 则写入 `st.health` (可加可选回调), `spRenderAudit` 在 `health && health.ok === false` 时在文本区上方显示告警条: `管理审计写入失败: <lastError> (连续 N 次), 管理操作可能未留痕`. 恢复后移除并显示恢复提示. `spOnAdmin` 的 `au-clear` 失败由现有 `spAct` toast 展示; 可再在审计区显示健康条.
  - 不要只依赖 `warnOnce`; 至少保留首次失败和恢复日志, 并在 `/api/stats` 与审计接口暴露计数.

### 2.3 调用方与官方前端同步点

- `server.js` `adminAudit` 调用点: `handleAdminApi` 约 L2787, L2807, L2812, L2837, L2876, L2896, L2914, L2932, L3131, 以及约 L10296 的通用钩子; `sessionStore` 注入约 L2396 后内部调用 `audit(...)` (session drop/ip mismatch/per-user-limit). 修改返回值和严格/非严格语义时逐一核对.
- `src/session-store.js`: 注入的 `audit` 仍按 `(rec)=>void` 调用即可, 若 `adminAudit` 返回对象被忽略不影响; 但 `dropUserSessions` 等在循环中调用, 若审计失败计数告警要避免循环刷屏 (状态迁移节流).
- `public/index.html`: `SP.audit` 初始化 (约 L8469), `spRenderAudit` (约 L16746), `spStreamPull` (约 L16623), `spAuditPull` (约 L16833), `au-clear` (约 L18325), `spOnAdmin`; `public/sp-util.js` 无审计逻辑, 无需改.
- 测试: `test/admsec.mjs` 约 L812-L820 (DELETE 成功 200), `test/admcheck.mjs` 约 L428 读取审计文件, `test/admui.mjs` 约 L1378-L1397 与 `test/setcheck.mjs` 约 L3693+ 审计 DOM/文本断言, `test/sbrealtime.mjs` 审计增量推送, `test/logpoll.mjs` 审计轮询. 新增审计健康条会改变 DOM, 需同步这些断言.

### 2.4 测试设计

- 正常: DELETE 审计文件存在 -> 200, 文件长度等于一条 `admin.audit.clear` 记录; 再次 DELETE -> 200 幂等; 文件不存在 -> 200 且创建并写入一条 clear 记录; 轮转副本 `.1/.2/.3` 保留不动.
- 故障注入:
  - 把 `admin-audit.log` 建成目录 (EISDIR) 或设只读 (EPERM): DELETE -> 500, 响应含错误; 目录/文件未被假报清空; 无 `admin.audit.clear` `ok:true` 记录; `audit.health().ok === false`, `failCount >= 1`, 日志有告警, `/api/admin/audit` 或 `/api/stats` 可见.
  - `truncate` 前权限正常但 append 失败 (例如预检后替换为目录/只读): DELETE -> 500, 不返回 200; 告警可见.
  - 非幂等配置 POST (如 `POST /api/thumbcache {action:'video',seconds:9}`) 在审计不可写时: 预检失败 -> 500, `thumbs.json` 未变, 无成功审计; 若预检后注入失败 -> 500, 无 `ok:true` 记录, 告警可见, 记录配置是否已落盘的语义.
  - 恢复: 移除故障后下一次写成功, `health.ok` 恢复 true, 日志有恢复行, 前端告警条消失; 后台重试队列按预期补写/丢弃并计数.
- 回归: 审计成功路径仍产生原字段 `ts/ip/user/via/action/status/ok`; `sbrealtime` 推送仍及时; 审计读取增量/轮转逻辑不受影响; 无权限用户先 403 不泄露文件状态.

### 2.5 风险与未决

- "非幂等失败返回 500" 与 "操作已经落盘后审计才失败" 之间存在不可避免的窗口; 预检能缩小窗口但不能消除. 需 lead 确定是否接受 "操作已生效但响应 500" 或要求回滚/两阶段提交 (后者改动大, 尤其 users/sessions/文件清理不可回滚).
- 通用钩子从 `res.finish` 改为发送前同步写, 可能影响响应延迟和并发审计顺序; 同步 append 在慢盘上会阻塞事件循环; 若改为异步需保证响应前完成, 需压测/评审.
- 前端新增健康条会改动审计区 DOM 与滚动位置逻辑; `spRenderAudit` 的旧选区/滚动断言 (sbrealtime/setcheck/admui) 需同步, 并保持 `spKillSelection` 约束.
- 轮转 rename 失败当前吞掉; 若改为严格错误可能影响现有写路径, 需决定轮转失败是否只告警不阻断 append.
- 通用钩子只覆盖 `POST`/`DELETE` 非 `/api/admin/*`; `/api/admin/*` 显式调用需逐个补严格处理, 容易漏; 建议列出清单并用测试覆盖.

## 3. GET 副作用与方法白名单

### 3.1 当前实现 [读码]

#### `/api/thumbcache`

- POST 分支: `server.js` 约 L10532-L10885, 仅匹配 `req.method === 'POST'`; 权限 `requireAdmin` + `admPerm(req,'cache')`; 支持 `clear/setDir/prevClear/prevOpen/prevMove/auto/video/browse/engine/format/sharp` 等 action, 未知 action 400.
- GET 分支: `server.js` 约 L11435-L11638, 无 `req.method` 判断, 位于通用 GET 守卫 (约 L11224: `if (req.method !== 'GET' && !isHead) return sendError(res, 405, '只支持 GET')`) 之后. 因此:
  - `GET` 与 `HEAD` 进入同一处理逻辑.
  - `?cfg=1` (约 L11442-L11458): 只返回自动清理配置 10 字段, 不遍历目录, 不写盘 (调用 `getThumbCfg`, 只读).
  - `?cfg=play` (约 L11461-L11472): 返回播放配置, 不遍历目录; 调用 `ffmpegPath()` 与 `ffmpegEncoderStatus()`; `ffmpegEncoderStatus` (约 L864-L879) 首次可能调用 `ffmpegEncoderAvailable` 启动 ffmpeg 探测子进程并写内存缓存 `x264Probe/hwProbe`, 不写盘/不建任务.
  - 完整 GET (约 L11473-L11637): `await cacheStatCached(dir)` (约 L5758, 仅 readdir/stat 与内存记忆); `prevStatCached(pv)` (约 L5163, 30 秒内存记忆); 然后约 L11498-L11505:
    ```
    if (pv && prevFiles === 0 && !(prevJob && prevJob.state === 'running')) {
      try {
        setThumbCfg({ ...cfg, prevDir: '' });
        invalidatePrevStat();
        log(`旧位置已空, 清掉登记:${pv}`);
        pv = '';
      } catch (e) { log('清理旧位置登记失败:', ...); }
    }
    ```
    `setThumbCfg` (约 L5080-L5087) 调用 `persistCfgOrThrow('thumbs.json', writeThumbCfgFile, normalized)` 写盘并提交内存, 写盘成功会经 `onWritten` 广播 `['thumb','cleancfg','playcfg']` 失效信号. 这就是 GET 的配置写入副作用.
  - 完整 GET 还调用 `readCapState()` (statfs), `ffmpegEncoderStatus()`, `imageThumbsInfo()`, `coverCacheStat()`, `indexStat()` 等; 其中 `ffmpegEncoderStatus()` 首次探测会启动子进程 (内存缓存), 不产生文件/任务/配置.
- 方法处理: `PUT/PATCH/DELETE/OPTIONS` 等 `/api/thumbcache` 因不匹配 POST 分支, 落到约 L11224 的通用守卫, 返回 405 `{"error":"只支持 GET"}` 但**没有 `Allow` 响应头**; 错误文案也没有说明允许 POST, 与实际支持的方法不一致. `HEAD` 虽被允许, 但执行与 GET 相同的副作用逻辑.
- 测试现状: `test/cachecheck.mjs` 约 L466-L485 明确断言空登记自动清 (GET 后 `prevDir === ''` 且落盘), 改造后需迁移为显式 POST 动作测试.

#### `/api/play/status`

- 路由位于 `server.js` 约 L12346-L12432, 在通用 GET 守卫 (约 L11224) 之后. 因此仅 `GET`/`HEAD` 可到达; 其他方法落到通用守卫返回 405 `只支持 GET`, 无 `Allow` 头.
- 处理逻辑:
  - 解析 `rel`, 校验文件/视频, `probeAudioInfo`, `clampAudioIdx`, `force`.
  - 若 `!force && rawPlayable(...)` 返回 `{ready:true, converting:false, native:true}`.
  - 先调 `playStatus(abs, st, audioIdx, { start:false, retry: retry===1, force })` 做只读快照; 若未 settled, 调 `admitPlay(...)` 做准入; 被拒则返回 `refused:true` 对象 (不写 `playJobs`).
  - 最后约 L12430 调 `playStatus(abs, st, audioIdx, { retry: ..., force })`, 没有传 `start:false`, 所以 `mayStart = true`.
- `playStatus` 约 L7738-L7844:
  - 缓存命中: `touchPlayCache(hit)` 更新最近使用时间 (内存/可能触碰缓存 mtime? 见 `touchPlayCache`; 至少内存状态变化).
  - 无 ffmpeg 返回错误.
  - `job && job.cancelled`: 只有 `opts.retry` 且无 inFlight 才 `playJobs.delete` 并继续; 否则返回 cancelled.
  - `job && job.error`: 负缓存未过期且无 retry 返回 error; 否则删除记录继续.
  - 另一键在跑: 更新 `oj.lastSeen` 并返回 converting.
  - 当前 job 在跑: 更新 `job.lastSeen` 并返回 converting.
  - 走到末尾且 `mayStart` 为真时: `playJobs.set(t.key, rec)`, 写日志 `开始后台转封装`, 调用 `ensurePlayable(...)`; `ensurePlayable` 会做 `admitPlay`, `probeAudioInfo`, 创建 token, `playAbort.set`, 通过 `withPlaySlot` 排队执行 `convertPlayable`, 最终启动 ffmpeg 并写缓存 MP4. 这是 GET 的任务/文件副作用.
  - `opts.start === false` 时在 `if (!mayStart) return {ready:false, converting:false}` 掉头, 不起任务.
- 前端调用: `public/index.html` 的 `waitRemux` (约 L5134-L5165) 用 `fetch('/api/play/status?rel=...&audio=...' + (isRetry ? '&retry=1' : '') + (forceRemux ? '&force=1' : ''))`; 首次由用户点击 [使用...] 触发 `waitRemux(Date.now(), undefined, true)` (约 L5050, L5121), 轮询递归 `waitRemux(t0, whyTxt)` 不带 retry. 约 L5152-L5157 的 `d.native && !forceRemux` 分支把 `forceRemux = true` 后调用 `waitRemux(t0, whyTxt)` (无 retry, 但带 force=1), 当前依赖 GET 启动强制重编码任务. 约 L5212-L5215 的取消重试分支再次传 `true`. `planThenMaybeAsk` 先调只读 `/api/play/plan` (约 L4978-L4988), `plan.converting` 时 `waitRemux(Date.now())` 只轮询 (约 L5006).
- 其他测试大量直接 GET `/api/play/status?...&retry=1` 期望启动任务, 例如 `test/p0fix.mjs` L146/L175, `test/p0-gate.mjs` L146, `test/admit.mjs` L208/L234, `test/playcancel.mjs` L188/L207, `test/refusecard.mjs` L135/L152, `test/transcodecheck.mjs` 多处; 改 GET 为纯读后这些调用方都要迁移.

#### 其他相关方法问题

- `/api/admin/audit`: `handleAdminApi` 约 L2771 把 `HEAD` 归一为 `GET`; DELETE 分支约 L2923 只在 `method === 'DELETE'` 时命中; 随后的读分支约 L2937 没有方法判断, 因此 `POST/PUT/PATCH` 也会返回审计内容 200. 应限制为 `GET/HEAD/DELETE`, 其他方法 405 + `Allow: GET, HEAD, DELETE`.
- `/api/admin/config`: 约 L3018-L3022, GET 读; 非 POST 返回 405 `只支持 GET / POST`, 无 `Allow`. `HEAD` 被归一为 GET.
- 其他现有 405 调用 (约 L10349 `/api/shutdown`, L10400 `/api/users`, L10514 `/api/covers`, L11046 `/api/roots`, L11224 通用, L11253 `/api/stats`) 多数没有 `Allow` 头, 可统一替换为 helper.
- `/api/play` GET 约 L12577+ 仍会在需要时调用 `ensurePlayable` 并阻塞转封装/写缓存; 这是媒体流端点的既有懒转封装设计, 不在 Q-08 明确列出的两个端点内. 若验收 "GET 不产生文件/任务" 按全站口径执行, 此项也是缺口, 需 lead 明确范围 (见风险).

### 3.2 实现设计

#### A. `/api/thumbcache` GET 纯读

1. 将路由方法分派前置到 `if (p === '/api/thumbcache')` 块内或显式分支:
   - `POST`: 保留现有 action 处理 (权限 `cache` 等).
   - `GET` / `HEAD`: 纯读分支.
   - 其他方法: 405 + `Allow: GET, HEAD, POST`.
2. 删除完整 GET 中约 L11498-L11505 的 `setThumbCfg` / `invalidatePrevStat` / 日志 "旧位置已空" 写操作.
   - 保留 `pv = prevSafe()`, `prevFiles/prevBytes/prevBuckets` 的计算和返回.
   - 当 `pv` 非空且 `prevFiles === 0` 且搬运未运行: 返回 `prevDir: pv`, `prevFiles: 0`, 可增加 `prevEmpty: true`; 不修改 `thumbs.json`, 不清 `prevStatMemo`. 前端现有面板条件 `t.prevDir && (t.prevFiles || 0) > 0` (public/index.html 约 L15430) 已经会隐藏空登记面板; 残留登记对只读请求只是重复 stat 空目录.
   - 若希望保留自动清理体验: 前端管理员在收到 `prevEmpty: true` 时可显式调用 `POST /api/thumbcache {action:'prevClear'}` (该动作对空旧位置也会清登记, 见约 L10624-L10639), 或新增明确 POST action `prevEmptyClear`; 不建议恢复已删除的 `prevForget` (test/cachecheck.mjs 约 L256-L258 已断言其 400). 自动 POST 应只由管理员操作触发, 避免 GET 替代写入.
3. `?cfg=1` / `?cfg=play` 保持纯读; 若严格要求 GET 无子进程副作用, 可把 `ffmpegEncoderStatus()` 的首次探测移到 POST `probe` 或缓存预热, GET 只返回缓存结果; 需评估现有 `playcfg` 轮询依赖 (public/index.html 约 L9473-L9492 每 1.5s 拉 `?cfg=play`). 至少当前它不写配置/文件/任务.
4. HEAD 行为: 允许 HEAD 走纯读; `sendJson` 会写 body 到 Node 响应, Node 对 HEAD 自动不发送 body (但处理器逻辑完整执行). 测试断言 HEAD 状态码和副作用为零.

#### B. `/api/play/status` 纯读 + 显式启动端点

推荐新增 `POST /api/play/start` (也可复用 `POST /api/play/status`, 但推荐独立路径使语义清晰):

- `GET` / `HEAD` `/api/play/status`:
  - 只调用 `playStatus(abs, st, audioIdx, { start:false, retry: ..., force })`; 不调用 `ensurePlayable`/不写 `playJobs`.
  - 保留当前只读快照响应形状 (ready/converting/cancelled/error/native/refused 等). 注意 `playStatus` 在缓存命中时仍 `touchPlayCache` (更新最近使用时间) 和 `job.lastSeen` (内存状态), 这是状态访问的活跃度记录; 若严格要求零写, 可评估 `touchPlayCache` 是否触碰文件 mtime; 见风险.
  - 非 GET/HEAD: 405 + `Allow: GET, HEAD`.
- `POST /api/play/start`:
  - 方法非 POST: 405 + `Allow: POST`.
  - 校验参数/文件/视频/audio/force 与现有 `/api/play/status` 完全一致; 权限沿用内容通道认证 (现有 `/api/play/status` 无额外管理员权限; 启动只针对当前用户可见文件, `resolvePath` 做权限边界).
  - 做与当前相同的只读快照 `start:false` 与 `admitPlay` 准入; 拒绝时返回同样 `refused:true` 对象, 不写 `playJobs`.
  - 调用 `playStatus(abs, st, audioIdx, { start:true, retry: q.retry==='1', force })` 启动/接续; 返回当前回包形状.
  - 审计: 这是 POST `/api/*` 非 admin, 走通用审计钩子记录 action `play/start` (状态 200/错误). 若担心高频审计, 只在前端显式用户意图时调用; 轮询仍走 GET 不产生审计.
  - 并发: 同键重复 POST 由 `playStatus`/`inFlight` 合并, 保持 `transcodecheck` 并发断言 (4 并发只起 1 个任务); 可另测并发 POST.
- 前端 `waitRemux` 迁移:
  - 增加 `startUrl`/`pollUrl`: 当 `isRetry` 为真时使用 `POST /api/play/start?...` (带 `retry=1`, `force=...`), 否则 `GET /api/play/status?...`.
  - `d.native && !forceRemux` 分支 (约 L5152-L5157): 置 `forceRemux = true` 后必须显式发起一次 `POST /api/play/start?...&force=1&retry=1` (或设置标志让下一轮 `waitRemux(..., true)` 走 POST), 否则当前依赖 GET 启动强制重编码的逻辑会失效.
  - 约 L5212-L5215 的取消重试递归保持 `isRetry=true`, 自动走 POST.
  - `planThenMaybeAsk` 的 `plan.converting` 分支 (约 L5006) 保持 `waitRemux(Date.now())` 只轮询; 不触发启动.
  - `test/selftest.js` 的 mock 路由, `test/mobilecheck.mjs` 的 fetch 桩需要识别新 POST 路径; 所有直接 GET retry=1 的测试改为 POST `/api/play/start`.
- `/api/play/plan`: 保持只读, 方法限定 GET/HEAD, 其他 405 + `Allow: GET, HEAD`; 在通用守卫前或路由内显式判断以返回正确 Allow.
- `/api/play` GET 的懒转封装: 见风险, 若需全站 GET 纯读, 需另立设计 (例如播放端点改为 POST 获取流 token 或接受 GET 媒体请求的懒转封装例外), 不在本轮擅自扩大.

#### C. 统一 405 + Allow

新增 helper:

```js
function sendMethodNotAllowed(res, allow) {
  res.setHeader('Allow', allow.join(', '));
  return sendError(res, 405, '只支持 ' + allow.join(' / '));
}
```

在已认证/已进入对应路由块后使用; 建议矩阵:

| 路径 | 允许方法 | 其他方法 |
| --- | --- | --- |
| `/api/thumbcache` | GET, HEAD, POST | 405, Allow: GET, HEAD, POST |
| `/api/play/status` | GET, HEAD | 405, Allow: GET, HEAD |
| `/api/play/start` | POST | 405, Allow: POST |
| `/api/play/plan` | GET, HEAD | 405, Allow: GET, HEAD |
| `/api/admin/config` | GET, HEAD, POST | 405, Allow: GET, HEAD, POST |
| `/api/admin/audit` | GET, HEAD, DELETE | 405, Allow: GET, HEAD, DELETE |
| 其他现有 405 路由 | 保持各自允许集 | 统一补 Allow |

注意 `handleAdminApi` 已把 HEAD 归一为 GET, 因此 `GET/HEAD` 判定用归一后的 `method`; 对 `/api/admin/audit` 的读分支必须显式 `if (method !== 'GET') return sendMethodNotAllowed(...)` 防止 POST/PUT 落入读逻辑.

### 3.3 测试设计

- 方法负向矩阵: 对 `/api/thumbcache`, `/api/play/status`, `/api/play/start`, `/api/play/plan`, `/api/admin/config`, `/api/admin/audit` 分别发 GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS (带有效本机令牌/同源头; 未认证另测 401 优先); 断言:
  - 允许方法返回预期非 405;
  - 不允许方法返回 405, `Allow` 头逐字符合上表, 响应体有 `error`;
  - 405 请求不产生副作用 (无任务, 无配置写入, 无缓存文件, 无审计成功行).
- `/api/thumbcache` GET/HEAD 纯读: 种一个空旧位置登记 (`setDir` 到有缓存目录再 `setDir` 到新目录, 删空旧目录), 记录 `thumbs.json` 字节与 mtime, 清空日志缓冲; GET 与 HEAD 后断言:
  - 返回 200, `prevDir` 仍为旧路径且 `prevFiles === 0` (或 `prevEmpty:true`);
  - `thumbs.json` 字节/mtime 不变, 无 `旧位置已空` 日志, 无 `thumb/cleancfg/playcfg` 广播 (如可观测);
  - 随后显式 `POST /api/thumbcache {action:'prevClear'}` 才清登记并写盘.
  - `?cfg=1` GET 不写盘; `?cfg=play` GET 不写盘/不建任务.
- `/api/play/status` GET/HEAD 纯读: 用需要转封装的视频夹具 (`tiny.mkv` 等), 记录缓存目录文件列表/`playJobs`/日志; GET 与 HEAD `/api/play/status?rel=...&retry=1&force=...` 后断言无 `开始后台转封装`, 无新缓存文件, 返回 `converting:false`/`ready:false` (若已有缓存则 ready); 然后 `POST /api/play/start` 返回启动并最终 ready; 再 GET 只读轮询到 ready; 负向方法无任务.
- 前端: `test/selftest.js` 等模拟 fetch 检查 `waitRemux` 首次/重试/force 分支分别发 POST 启动, 轮询发 GET; `plan.converting` 只发 GET; 原生回退 `forceRemux` 路径确实 POST 启动.
- 迁移既有测试: `cachecheck` 空登记段改为 POST 显式清理; `p0fix/p0-gate/admit/playcancel/refusecard/transcodecheck` 中 GET retry=1 改 POST `/api/play/start`; `test/admit` 等并发测试同步; `test/selftest.js` mock; `mobilecheck` 桩.
- 回归: 现有 `/api/play/status` 只读快照字段形状不变; `/api/play/plan` 行为不变; `/api/play` 流媒体/取消/确认仍工作.

### 3.4 风险与未决

- 迁移成本: 大量测试和外部脚本使用 `GET /api/play/status?...&retry=1` 启动任务; 改 GET 纯读是行为破坏性变更, 需 lead 批准并统一更新; 建议保留旧 GET 只读语义, 不保留 `retry` 启动兼容 (否则验收失败).
- `/api/play` GET 仍懒转封装并写缓存; 若验收 "GET 不产生文件/任务" 覆盖全站, 需要额外决策; 本轮按 brief 明确列出的两个端点收口.
- `touchPlayCache` / `playStatus` 在缓存命中或任务在跑时更新 `lastSeen`/最近使用; 严格来说 GET 仍改变内存状态, 并可能触碰缓存文件时间. 需确认验收口径是 "无文件/任务/配置副作用" (内存活跃度可接受) 还是绝对无状态变化.
- `ffmpegEncoderStatus()` 首次 GET 可能启动 ffmpeg 探测子进程; 若视为副作用, 需把探测缓存预热或延迟到 POST.
- `HEAD` 由 `sendJson` 写 body 的 Node 行为需实测确认 (本阶段未运行); 即使 Node 抑制 body, 处理器已执行, 副作用仍需消除.
- 与 T-20261218-07 等正在修改 `/api/thumbcache` 的任务存在写冲突; 实施前必须串行/合并.

## 4. tls 能力字段来源与前后端消费

### 4.1 现状 [读码]

- 唯一来源: `server.js` 约 L3020:
  ```js
  return sendJson(res, 200, Object.assign({ tls: Boolean(process.env.LANSHELF_TLS_PFX || process.env.LANSHELF_TLS_CERT) }, getAdminCfg()));
  ```
  该字段只在 `GET /api/admin/config` 的响应里出现; 只是判断两个环境变量是否存在, 不读取证书文件, 不校验 PFX/证书, 不创建 TLS server.
- 全仓 `tls` / `LANSHELF_TLS` 检索结果仅 `server.js:3020` 与任务包 `brief.md`; 无其他服务端使用.
- 监听: `server.js` 仅 `const server = http.createServer(...)` (约 L13086) 与 `server.listen(PORT, HOST, ...)` (约 L13246); 无 `require('https')`, 无 `https.createServer`, 无 TLS 参数. 因此即使设置了 `LANSHELF_TLS_PFX` 或 `LANSHELF_TLS_CERT`, 服务仍是明文 HTTP, 但接口会回报 `tls:true`, 属误导能力声明.
- 前端:
  - `public/index.html` 无 `.tls` 读取, 无 `tls` 字面消费; 只有 `SP.adm = r.data` 保存 `/api/admin/config` 响应 (约 L17937) 与 `spSyncRegisterSpecs` 的 `adm` 域 `spAdmPick` (约 L9580-L9588).
  - `public/sp-util.js` 的 `spAdmPick` (约 L292-L296) 对输入对象所有自有键原样复制, 因此 `tls` 会被带入 `SP.adm` 内存对象, 但没有任何 UI/逻辑读取. `POST /api/admin/config` 成功返回 `saved = getAdminCfg()` (约 L3141), 不包含 `tls`, 所以保存后 `SP.adm` 里的 `tls` 自然消失. 该字段对官方前端是死字段.
  - `public/index.html` 中 `https://` 仅在来源判断 (如 `isLocalPageRequest` 相关) 出现, 不是 TLS 监听或能力展示.
- 文档: `README.md` 与 `docs/current/ARCHITECTURE.md` 未声明支持 HTTPS; 但 `brief.md` 明确本轮 "不选择实现 TLS 路线, 本轮删除误导字段并明确仅 HTTP".

### 4.2 实现设计

1. 删除 `GET /api/admin/config` 响应中的 `tls` 键, 改为直接 `sendJson(res, 200, getAdminCfg())`; 移除 `LANSHELF_TLS_PFX` / `LANSHELF_TLS_CERT` 判断.
2. 若希望显式能力字段, 可考虑在 `getAdminCfg()` 或该响应增加 `transport: 'http'` (或 `scheme: 'http'`), 但这是新增 API 字段, 需前端与文档同步; 更小改动是只删除 `tls` 并在 `README.md` / `docs/current/ARCHITECTURE.md` 明确 "服务仅 HTTP 明文监听, 不提供 HTTPS/TLS; 旧环境变量被忽略". 推荐后者, 避免再造一个无消费的字段.
3. 前端无需迁移消费点; 但需确认 `spAdmPick` 的透传不会因字段删除产生断言问题; 可在测试中检查 `GET /api/admin/config` 与 `POST /api/admin/config` 均无 `tls` 键, `SP.adm.tls === undefined`.
4. 文档同步: `README.md` 安全/远程访问说明, `docs/current/ARCHITECTURE.md` 的运行时/认证边界可补一句仅 HTTP; 同步 `test/` 中若有静态断言涉及 `tls` (当前检索未见).

### 4.3 测试设计

- 正向: 普通 GET `/api/admin/config` 200, JSON 无 `tls` 键, 含 `remoteEnabled/sessTtl/idleMinutes/maxMinutes/remotePerms/userPerms` 等原字段; POST 保存响应同样无 `tls`.
- 负向/环境对照: 启动测试实例时设置 `LANSHELF_TLS_PFX` 或 `LANSHELF_TLS_CERT` (指向任意字符串), 验证响应仍无 `tls`, 且实际用 HTTP 请求成功 (若用 HTTPS 请求应失败/不是 TLS 服务), 证明能力声明与监听一致; 不实现 HTTPS.
- 前端: `spAdmPick` 透传对象中无 `tls`; 管理页渲染/保存流程不依赖该字段.

### 4.4 风险与未决

- 删除字段可能影响仓库外旧客户端; 官方前端无消费, 风险低, 但需 lead 确认是否保留 `tls:false` 兼容而不是删除. `brief.md` 明确 "删除误导字段", 推荐删除.
- 若未来要实现 HTTPS, 应另立任务设计证书加载, 端口/证书校验, HSTS/Cookie Secure 等, 不在本轮.

## 5. 限速 Map 清空与挑战表上限

### 5.1 当前实现 [读码]

先纠正位置: 限速 Map **不在** `src/session-store.js`, 而在 `server.js`; `src/session-store.js` 只有会话 Map 与挑战表 `adminChallenges`. 任务描述 "限速 Map 清空与挑战表上限 (`src/session-store.js`)" 的前半句与源码不符, 实施时需同时改 `server.js` (或新建 `src/rate-limit.js`), 否则只改 session-store 无法修复限速溢出.

`server.js` 限速 Map:

- 内容登录/Basic 退避: `authFails = new Map()` (约 L1829), `AUTH_FAIL_FREE = 5`, `AUTH_BACKOFF_MAX = 30000`.
  - `noteAuthFail(ip)` (约 L1841-L1850): `const rec = authFails.get(ip) || { n:0, until:0 }; rec.n++; if (rec.n > AUTH_FAIL_FREE) { const ms = Math.min(AUTH_BACKOFF_MAX, 500 * Math.pow(2, rec.n - AUTH_FAIL_FREE)); rec.until = Date.now() + ms; } if (authFails.size > 1000) authFails.clear(); authFails.set(ip, rec);`
  - `authBackoffMs(ip)` 读 `rec.until - Date.now()`; `clearAuthFail(ip)` 只删当前 key.
- 管理 SCRAM 限速: `adminIpFails = new Map()`, `adminUserFails = new Map()` (约 L2259-L2260); `ADMIN_FAIL_FREE = 5`, `ADMIN_BACKOFF_MAX = 5 * 60 * 1000`, `ADMIN_USER_FREE = 10`, `ADMIN_USER_LOCK = 15 * 60 * 1000`.
  - `noteAdminFail(req, user)` (约 L2273-L2292): IP 记录同型; `if (adminIpFails.size > 1000) adminIpFails.clear();`; 用户名记录 `if (adminUserFails.size > 1000) adminUserFails.clear();`.
  - `adminWaitMs(req, user)` 取 IP 与用户两个等待时间的最大值.
- `authCache` (成功 Basic 校验缓存) 约 L1879: `if (authCache.size > 500) authCache.clear();` 这是性能缓存, 不是失败退避, 清空不影响安全退避; 可顺带改为 LRU, 但不是本项验收重点.
- 缺陷 `[读码]`: 当 Map 大小达到 1001 时下一次 `note*Fail` 会 `clear()` 整表, 再写入当前 key. 结果是所有已有 IP/用户名的 `until` 退避被清零, 包括正在被锁定的受害者或其他攻击源; 攻击者可通过制造 1000 个不同来源/用户名条目把已有退避清掉. 检查条件是 `> 1000` 而非 `>= 1000`, 表实际可到 1001 条.

`src/session-store.js` 挑战表:

- `adminChallenges = new Map()` (约 L65), `ADMIN_CHALLENGE_TTL = 60 * 1000`, `ADMIN_CHALLENGE_MAX = 1000` (约 L66-L67).
- `adminSweep` (约 L155-L161): 遍历 `adminChallenges`, `if (c.expires < now) adminChallenges.delete(k)`; 同时清理过期管理会话.
- `addChallenge(snonce, rec)` (约 L332-L335):
  ```js
  function addChallenge(snonce, rec) {
    if (adminChallenges.size >= ADMIN_CHALLENGE_MAX) adminSweep();
    adminChallenges.set(snonce, rec);
  }
  ```
  清扫后若仍 `size >= 1000` (全部未过期), 仍然 `set`, 表可无限超过 1000. 返回值是 `undefined`, 调用方无法判断拒绝.
- `adminChallenge` (`server.js` 约 L2709-L2725): 调用 `addChallenge(snonce, {...})` 后无条件返回 `{status:200, body:{nonce, salt, iterations}}`; 无失败分支.
- `adminLoginVerify` (约 L2728+): `getChallenge`, 过期删除, 成功后 `deleteChallenge` 一次性消费, 校验 IP 等; 行为正常.
- 现有测试 `test/sessionstore.mjs` 约 L339-L359: 断言 `ADMIN_CHALLENGE_MAX === 1000`, 循环添加 1000 条后再加过期条和 overflow 条, 只断言过期条被清且 overflow 存在, 没有断言表大小不超过 1000, 因此漏掉溢出缺陷.

### 5.2 实现设计

#### A. 限速 Map 溢出

建议抽出 `src/rate-limit.js` (纯逻辑, 注入时钟) 或至少在 `server.js` 提供可单测的工厂函数, 三个 Map 统一使用:

- 数据结构 `{n, until, last}`; `last` 记录最后一次失败时间 (用于清理非活跃记录).
- `noteFail(key)`:
  1. 若 key 已存在, 原地更新 `n/until/last`, 不增加条目数.
  2. 若 key 不存在且 `size >= MAX_ENTRIES`:
     - 先 `prune(now)`: 删除 `until <= now` 且 `now - last >= IDLE_MS` (例如 10 分钟) 的过期条目; 可同时删除已过期且 `n <= FREE` 的记录.
     - 若仍 `size >= MAX_ENTRIES`: **不插入新 key**, 返回 `{inserted:false, ...}`; 绝不 `clear()`, 不淘汰任何 `until > now` 的活跃退避记录. 可选淘汰 `until <= now && n <= FREE` 的非活跃记录 (若还有) 为新 key 腾位.
  3. 写入当前 key; 更新 `until` 规则保持现有阈值 (内容 IP 5 次后 0.5s 指数到 30s; 管理 IP 5 次后 0.5s 指数到 5 分钟; 管理用户名 10 次后 15 分钟锁定).
- `waitMs(key)`: 返回 `max(0, until - now)`; 过期记录可返回 0 并保留/清理.
- `clear(key)`: 只删指定 key (登录成功/显式清除).
- `size()`/`prune()` 供 `/api/stats` 或测试读取; 可选每 60 秒 unref 定时清理过期记录, 避免 Map 长期占内存.
- 接入 `server.js`:
  - `authFails` 替换为 `createBackoffMap({ maxEntries: 1000, free: AUTH_FAIL_FREE, backoffMax: AUTH_BACKOFF_MAX, baseMs: 500, now: Date.now })`; `authBackoffMs/noteAuthFail/clearAuthFail` 改为调用实例.
  - `adminIpFails` / `adminUserFails` 使用同工厂不同参数 (admin IP: free 5, backoffMax 5 分钟, base 500; admin user: free 10, lock 15 分钟, 固定 until=now+ADMIN_USER_LOCK).
  - 保留 `clientIp`/用户小写 key 归一; 保持 `adminWaitMs` 取 max.
- 验收不变量: 溢出时已有 key 的 `waitMs` 不减小; Map 大小不超过硬上限; 过期条目可被清理并接纳新 key; 不存在对三个失败 Map 的 `.clear()` 调用.

#### B. 挑战表硬上限

- `src/session-store.js` `addChallenge(snonce, rec)`:
  ```js
  function addChallenge(snonce, rec) {
    if (!adminChallenges.has(snonce) && adminChallenges.size >= ADMIN_CHALLENGE_MAX) {
      adminSweep();
      if (adminChallenges.size >= ADMIN_CHALLENGE_MAX) return false;
    }
    adminChallenges.set(snonce, rec);
    return true;
  }
  ```
  - 已存在的 `snonce` 覆盖不算新增; 否则满 1000 且清扫后仍满, 明确拒绝返回 `false`.
  - `adminSweep` 可将过期判断改为 `c.expires <= now` (边界一致, 可选); 保持 `ADMIN_CHALLENGE_TTL=60000`, `ADMIN_CHALLENGE_MAX=1000` 不变.
- `server.js` `adminChallenge`:
  - 若 `addChallenge(...) === false`, 返回 `{status: 429, body: {error: '登录挑战过多, 请稍后再试'}}` (或 503; 推荐 429 并在路由设置 `Retry-After: 60`).
  - 不把失败挑战计入 `adminChallenges`; 路由 `handleAdminApi` 已按 `r.status === 200` 写审计 `ok:false`, 可保留.
  - 前端 `spLogin` 通过 `spFetch` 非 2xx 抛错, `spOnLogin` 在 `#apErr` 显示服务端 error, 无需专门改; 可补测试确认 429 文案可见.
- 可选增强: 按 IP/用户名限制挑战创建频率, 防止单个来源占满 1000 条; 但硬上限拒绝已满足验收, 新增策略需 lead 确认.

### 5.3 调用方与同步点

- `server.js`: `authBackoffMs`, `noteAuthFail`, `clearAuthFail` 调用点 (checkAuth, handleContentLogin 约 L10250-L10265 等); `adminWaitMs`, `noteAdminFail`, `clearAdminFail` 调用点 (handleAdminApi challenge/login 约 L2781-L2810); `ADMIN_CHALLENGE_MAX` 从 `sessionStore` 解构 (约 L2401).
- `src/session-store.js`: `addChallenge` 返回布尔, 导出不变; `test/sessionstore.mjs` 需更新断言; 注意 `test/sessionstore.mjs` 模块独立性检查 (约 L374-L384) 只允许 `crypto` 依赖, 因此不要把限速逻辑放进 session-store.
- 前端: `spLogin`/`spOnLogin` 已有错误展示; 若返回 429 且带 `error`, 直接显示. 无需改 `spFetch` 特殊分支 (它只对 401 做登出处理).
- 文档: `ARCHITECTURE.md` 会话边界可补挑战上限拒绝语义; `README.md` 如有限速描述可同步.

### 5.4 测试设计

- 限速单元 (注入假时钟):
  - 填满 1000 条 active 退避, 记录某受害 key `waitMs`; 对第 1001 个新 key 调 `noteFail`; 断言受害 key `waitMs` 不变, `size() <= 1000`, 新 key 未被写入 (或只淘汰过期项); 旧实现会 `clear` 使受害 `waitMs === 0`, 测试可判别.
  - 填充 1000 条后, 对已存在 key 再失败仍更新其 `n/until`; 过期时间过后 `prune` 清理并允许新 key; 内容登录和管理 IP/用户名分别覆盖.
  - 管理用户名锁定: 第 10 次后 15 分钟等待, 溢出后仍保持; 成功登录 `clear` 只删当前 key, 不影响其他 key.
- 挑战表单元:
  - 加满 1000 条未过期 -> 第 1001 条 `addChallenge` 返回 `false`, `getChallenge` 不存在, 表大小 1000, 已有 1000 条仍可取用; 删除/过期一条后可再写入.
  - 过期条目在满表时先被 `adminSweep` 清理并接纳新挑战; 重复 `snonce` 覆盖不增加大小.
- HTTP 集成:
  - 连续 `POST /api/admin/challenge` 1001 次 (有效 Host/Origin; 若失败限速不涉及 challenge 成功; 注意测试时间/性能) -> 第 1001 次返回 429, 之前 1000 次 200; 之后用已有 nonce 仍可完成登录; 删除一条或过期后恢复 200; 审计记录失败 challenge `ok:false`.
  - 限速溢出若无法通过 HTTP 制造 1000 个不同 IP (clientIp 不信任 XFF), 用模块单元测试覆盖, 并做静态断言 `server.js` 中三个失败 Map 无 `.clear()`; 可考虑测试专用环境变量不放入产品代码, 仅模块注入.
- 回归: `test/sessionstore.mjs`, `test/admsec.mjs`, `test/admcheck.mjs`, `test/admcrypto.mjs`, `test/p1check.mjs` 等认证/限速用例.

### 5.5 风险与未决

- 位置偏差: 只改 `src/session-store.js` 无法修复限速 Map; 必须允许改 `server.js` 或新增 `src/rate-limit.js`. 若 lead 要求写范围最小, 可只在 `server.js` 内实现 helper, 但单测覆盖较差; 推荐新模块.
- 满表时拒绝新 key 而非淘汰旧 key: 对全新来源的攻击者仍会获得首次尝试 (前 5 次不惩罚), 但不会重置已有退避; 若要求同时限制新来源, 需增加全局计数/令牌桶策略, 属安全策略增强, 需另定.
- 内存清理节奏: 若不定期清理, 满表且无新 key 时 Map 会保留过期条目直到下次 `noteFail`; 可加 unref 定时器, 需避免测试进程不退出 (unref).
- 挑战表 429 可能影响正常用户在大量并发登录时的体验; 1000 条/60s 对单机足够, 但攻击下会拒绝新挑战; 可考虑按 IP 配额, 需 lead 确认是否超出本轮.

## 6. 跨模块调用方与官方前端同步点汇总

| 变更 | 服务端/模块 | 官方前端 | 测试/文档 |
| --- | --- | --- | --- |
| 异常默认致命 + 健康日志 | `server.js` 顶层 handlers, `noteServerError`; `src/server-lifecycle.js` 复用 | 无直接前端 | `exccheck`, `shutdowncheck`, `trayhealthcheck`; README/ARCHITECTURE |
| 托盘退出重启 | `tray-supervisor.ps1`, `tray.ps1` (需扩写范围) | 无 | `trayhealthcheck` 或新 tray 专项 |
| 审计写失败/截断语义 | `server.js` `adminAudit`, DELETE audit, 通用钩子, `GET /api/admin/audit`, `/api/stats`; 可新增 `src/audit-log.js` | `SP.audit.health`, `spStreamPull`, `spRenderAudit`, `au-clear` 错误 toast | `admsec`, `admcheck`, `admui`, `setcheck`, `sbrealtime`, `logpoll`; 新审计故障注入 |
| GET thumbcache 纯读 | `server.js` `/api/thumbcache` GET 分支 | 现有 `spRenderCache` 已按 `prevFiles>0` 隐藏; 可选管理员 POST `prevClear` | `cachecheck` 空登记段迁移; 新方法/副作用测试 |
| GET play status 纯读 + POST start | `server.js` `/api/play/status` 路由, 新 `/api/play/start`; `playStatus` | `public/index.html` `waitRemux` 首次/重试/force/native 分支改 POST, 轮询保持 GET | `selftest.js`, `mobilecheck`, `p0fix`, `p0-gate`, `admit`, `playcancel`, `refusecard`, `transcodecheck`; 新方法矩阵 |
| 405 + Allow | `server.js` 新 `sendMethodNotAllowed` 及路由 | 无 | 新方法矩阵; 现有 405 断言可能更新 |
| 删除 tls | `server.js` GET `/api/admin/config` | 无消费; `spAdmPick` 透传无需改 | 新能力声明测试; README/ARCHITECTURE |
| 限速 Map 防清空 | `server.js` 三个失败 Map 或新 `src/rate-limit.js` | 无 | 新单元溢出测试; 认证回归 |
| 挑战表硬上限 | `src/session-store.js` `addChallenge`; `server.js` `adminChallenge` 429 | `spLogin`/`spOnLogin` 已有错误显示 | `sessionstore` 更新; 新 HTTP 429 测试 |

## 7. 正负/故障注入测试矩阵 (汇总)

1. 异常: 单次 uncaughtException / unhandledRejection -> 退出码 3 + 原因 + 健康日志; 可选阈值 3 次; 异常处理器内故障注入; 重复异常幂等; 早期异常; 排空超时; 托盘自动重启/主动停止不重启/风暴上限.
2. 审计: 正常删除/缺失文件幂等/非 ENOENT 500/截断后留痕失败 500/非幂等配置写入审计失败 500/无假成功审计/告警计数与恢复/重试队列/轮转失败告警.
3. 方法: GET/HEAD 纯读文件, 任务, 配置零副作用; POST start 正向; PUT/PATCH/DELETE/OPTIONS 405 + 精确 Allow; 未认证 401 优先; 无权限 403 优先; 未知 action 400 无写入.
4. 能力: GET/POST admin config 无 tls; 设置 TLS 环境变量仍 HTTP; 前端无 tls 消费.
5. 限速/挑战: 1000 条 active 溢出不清旧退避; 新 key 拒绝或只淘汰过期; 过期后可插入; 挑战 1001 条拒绝, 已有挑战仍可用, 过期后可接纳, HTTP 429 与审计失败记录.
6. 回归: 现有播放/缓存/审计/会话/托盘套件; `node --check server.js`; `npm run check:doc`; 最终 `node test/runall.mjs --iso` (待授权且基线结束后执行).

## 8. 风险与未决点 (需 lead 决策)

1. **写范围**: `tray.ps1` / `tray-supervisor.ps1` 不在 `brief.md` 允许修改清单; 不扩展无法实现托盘自动重启. 另 `server.js`/`public/index.html` 与 task-5 等多个任务写范围重叠, 必须串行或分片协调.
2. **异常默认策略**: 是否让 `uncaughtException` 与 `unhandledRejection` 默认单次即致命; 是否保留 `EXC_LIMIT` 环境变量兼容; 退出 reason 文案 (`too-many-errors` vs 具体 kind) 需同步测试.
3. **审计严格语义**: 预检后操作已提交但 append 失败时, 是返回 500 接受 "已生效但审计未落盘", 还是要求回滚/两阶段; 后台 session-store 审计失败无法回滚, 需明确为 best-effort + 告警.
4. **审计健康 UI**: 新增 `/api/admin/audit` 的 `health` 字段与前端告警条会改变 DOM/滚动/轮询断言; 需评估与 `sbrealtime`/`setcheck`/`admui` 的兼容, 可能需只在失败态渲染避免常态布局变化.
5. **GET 语义范围**: `/api/play` GET 仍有懒转封装/写缓存; `/api/thumbcache?cfg=play` 首次可能启动 ffmpeg 探测; `playStatus` 命中缓存/轮询会 `touchPlayCache`/`lastSeen` 内存更新; 验收 "GET 不产生文件, 任务或配置副作用" 是否覆盖这些次要副作用需明确.
6. **API 兼容**: `GET /api/play/status?...&retry=1` 启动行为被大量测试/外部脚本依赖; 改 POST `/api/play/start` 是破坏性变更, 需统一迁移; 是否提供过渡期兼容 (会违反 GET 纯读验收) 需决定.
7. **限速模块位置**: 三个限速 Map 实际在 `server.js`, 新增 `src/rate-limit.js` 或留在 server.js 需确认; 满表拒绝新 key 的策略是否接受, 是否需按 IP/用户名额外挑战限流.
8. **挑战 429 状态与 Retry-After**: 使用 429 还是 503, 是否需要 `Retry-After`; 现有前端只显示 error 文案, 无需专门处理, 但测试/文档需统一.
9. **tls**: 删除字段 vs 返回 `tls:false`/`transport:'http'`; 推荐删除并文档明确仅 HTTP, 需 lead 确认旧客户端兼容.
10. **未执行验证**: 本阶段禁止启动服务和运行测试, 所有结论均为 `[读码]`; 基线全量结果和实际故障注入输出需在写入阶段由 lead 授权后补测.

## 9. 当前证据索引

- `server.js`: `authFails`/`authBackoffMs`/`noteAuthFail`/`clearAuthFail` (约 L1829-L1852); `adminIpFails`/`adminUserFails`/`adminWaitMs`/`noteAdminFail`/`clearAdminFail` (约 L2259-L2297); `adminAudit`/`AUDIT_ACT` (约 L2302-L2353); `createSessionStore` 注入 (约 L2387-L2408); `adminChallenge`/`adminLoginVerify` (约 L2709-L2767); `handleAdminApi` (约 L2770-L3145); `DELETE /api/admin/audit` (约 L2923-L2935); `GET /api/admin/audit` (约 L2937-L3014); `GET /api/admin/config` 的 `tls` (约 L3018-L3022); `setThumbCfg` (约 L5080-L5087); `prevSafe`/`prevStatCached` (约 L5139-L5171); `cacheStat`/`cacheStatCached` (约 L5657-L5766); `playStatus` (约 L7738-L7844); `ensurePlayable` (约 L7685-L7716); `ffmpegEncoderStatus` (约 L864-L879); `sendJson`/`sendError` (约 L9903-L9951); 通用审计钩子 (约 L10287-L10305); `handle` 方法守卫 (约 L11224); `POST /api/thumbcache` (约 L10532-L10885); `GET /api/thumbcache` (约 L11435-L11638, 写盘 L11498-L11505); `/api/play/status` (约 L12346-L12432); `/api/play/plan` (约 L12440-L12471); `/api/play` (约 L12577+); `noteServerError`/`noteReqOk` (约 L13015-L13043); `beginShutdown` 装配 (约 L13066-L13084); `http.createServer` (约 L13086); 异常处理器 (约 L13124-L13131); `server.listen` (约 L13246).
- `src/session-store.js`: `adminChallenges`/`ADMIN_CHALLENGE_MAX` (约 L65-L67); `adminSweep` (约 L155-L161); `addChallenge` (约 L332-L335); 导出 (约 L358-L366).
- `src/server-lifecycle.js`: `beginShutdown` (约 L48-L97).
- `src/config-store.js`: `writeFileAtomic`/`persistCfgOrThrow` (约 L38-L62).
- `tray-supervisor.ps1`: `Start-Server` (约 L57-L154), `Stop-Server` (约 L156-L198), `Restart-Server` (约 L200-L204), `Health-Decide` (约 L246-L261), `Health-OnProbeResult` (约 L265-L308), `Health-ProbeOnce` (约 L312-L323).
- `tray.ps1`: `Start-HealthWatch` 调用 (约 L617-L618), 菜单重启 (约 L678-L681); 无进程退出监听.
- `public/index.html`: `SP.audit` (约 L8469-L8475); `spSyncRegisterSpecs` adm 域 (约 L9580-L9588); `spLogin` (约 L9719-L9749); `spOnLogin` (约 L9852-L9872); `spSaveAdmin` (约 L17925-L17953); `spStreamPull` (约 L16623-L16702); `spRenderAudit` (约 L16746-L16831); `au-clear` (约 L18325-L18334); `waitRemux` (约 L5134-L5165, 5212-L5215); `planThenMaybeAsk` (约 L4955-L5010); 旧位置面板条件 (约 L15430).
- `public/sp-util.js`: `spAdmPick` (约 L292-L296).
- `test/exccheck.mjs` (约 L1-L208); `test/shutdowncheck.mjs` (约 L230-L282); `test/trayhealthcheck.mjs` (约 L1-L306); `test/sessionstore.mjs` (约 L339-L359); `test/cachecheck.mjs` (约 L466-L485); `test/admsec.mjs` (约 L812-L820); `test/admui.mjs` (约 L1378-L1397); `test/p0fix.mjs` (约 L143-L190); `test/p0-gate.mjs` (约 L146); `test/admit.mjs` (约 L208, L234); `test/playcancel.mjs` (约 L188-L220); `test/refusecard.mjs` (约 L135, L152); `test/transcodecheck.mjs` (约 L239+).
