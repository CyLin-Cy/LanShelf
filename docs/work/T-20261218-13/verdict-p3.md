# T-20261218-13 Q-10 P3 (E1-E2) 独立复验结论 (verdict-p3)

- 复验时间: 2026-12-20 07:36-07:42 +08:00
- 复验人: q10-p3-verifier (独立复验, 未参与 P3 实施)
- 基线: HEAD `1fa3e63` + 本轮未提交 P3 改动
- 范围: Q-10 E1 (日志异步有界队列) 与 E2 (运行期 out/err 轮转与 diag 轮转入队), 含 `src/log-queue.js`, `server.js` 日志接线, `src/stats-snapshot.js`, `test/logqueue.mjs`, `test/runall.mjs`, `test/p0fix.mjs`, `tools/dev/package.mjs` 与相关文档.

## 0. 基线核对

- `git rev-parse --short HEAD` 输出 `1fa3e63`. [实测]
- `git status --short` 显示 11 个已跟踪修改: `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261218-03/current-summary.md`, `docs/work/T-20261218-13/report.md`, `docs/work/T-20261218-13/status.md`, `server.js`, `src/stats-snapshot.js`, `test/p0fix.mjs`, `test/runall.mjs`, `tools/dev/package.mjs`; 新增未跟踪 `src/log-queue.js`, `test/logqueue.mjs`; 另有 `docs/work/T-20261218-08/gate-full-2026-12-20{e,f,g}.log` 三个未跟踪门禁日志. 与任务说明列出的 P3 改动范围一致, 未见 `src/admin-audit*` 或 `adminAudit` 相关改动. [实测]
- 已按要求读取 `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` (log-queue 条目与 Q-10 变更段), `docs/current/CONFLICTS.md` C-32, `docs/work/T-20261218-13/brief.md`, `report.md`, `status.md`, `docs/work/T-20261218-03/remaining-plan.md` 4.5 与 P3 行. [读码]

## 1. 结论

**accepted with notes** (P3 E1-E2 主体验收通过, 附注跟踪项不阻塞主线).

- `src/log-queue.js` 的有界队列, 单在途写, 批大小, 丢弃/写失败计数, `flushSync`, `drainThen`, `syncMode` 与三类 sink 轮转逻辑与契约一致; 未发现产品功能性缺陷. [读码]
- `server.js` 接线: out 5MB, err 5MB, diag 20MB 默认与环境变量覆盖, TTY/管道/文件三种路径, 退出 flush 覆盖 `api/shutdown`, 异常退出码 `EXC_EXIT_CODE`, `server.on('error')` 与监听失败直退; `admin-audit.log` 仍为同步严格追加 (`fs.appendFileSync`). [读码]
- 本轮全部命令实测通过: `logqueue` 97/0, 定向隔离 14/14 (156.4s), `fwlint` 678 文件零全角, `q10rss` 7/0, 另单独复跑 `p0fix` 77/0. [实测]
- 报告第 11 节数值与实测基本一致, 但存在若干文档陈旧与测试修订残余问题, 见第 5 节附注. [实测][读码]
- 本结论只覆盖 P3 E1-E2; C-32 仍 open, Q-10 整体目标未完成. [文档][实测]

## 2. 实跑证据

### 2.1 单独命令 (顺序执行, 未并发重型测试)

| 命令 | 结果 | 耗时 |
| --- | --- | --- |
| `node test/logqueue.mjs` | 97 通过 / 0 失败, exit 0 | 6.7s |
| `node test/runall.mjs --iso --only=logpoll,logboundcheck,exccheck,q04privacy,q08reliability,q08methods,shutdowncheck,p1lock,q06routes,statscheck,p0gate,docacheck,packagesmoke,trayhealthcheck` | selected=14 passed=14 failed=0 skipped=0, exit 0 | 156.4s |
| `node test/fwlint.mjs` | 678 文件零全角, exit 0 | 0.4s |
| `node test/q10rss.mjs` | 7 通过 / 0 失败, exit 0 | 0.5s |
| `node test/p0fix.mjs` (额外单独复跑) | 77 通过 / 0 失败, exit 0 | 31.5s |

以上全部为 [实测].

### 2.2 定向隔离套件分项 (来自 `runall --iso` 输出)

| 套件 | 结果 | 耗时 |
| --- | --- | --- |
| logpoll | pass=24 fail=0 | 25.6s |
| logboundcheck | 19 通过 / 0 失败 | 7.6s |
| docacheck | 36 通过 / 0 失败 | 8.5s |
| statscheck | 30 通过 / 0 失败 | 0.8s |
| exccheck | 24 通过 / 0 失败 | 7.8s |
| trayhealthcheck | 156 通过 / 0 失败 | 35.1s |
| shutdowncheck | 46 通过 / 0 失败 | 3.1s |
| p0gate | 54 通过 / 0 失败 | 10.1s |
| p1lock | 52 通过 / 0 失败 | 28.7s |
| q04privacy | 51 通过 / 0 失败 | 1.5s |
| q06routes | 948 通过 / 0 失败 | 0.2s |
| q08reliability | 29 通过 / 0 失败 | 7.1s |
| q08methods | 81 通过 / 0 失败 | 2.3s |
| packagesmoke | 46 通过 / 0 失败 | 17.4s |

以上全部为 [实测], 无环境失败, 无需环境噪声复跑. 关键语义回归证据: `exccheck` 断言异常退出码 3 且 `server.diag.log` 留 `exc`/`fatal` 行; `shutdowncheck` 断言 `api/shutdown` 退出码 0 且 out.log 含开始/结束关闭行, diag 含 `shutdown begin reason=api/shutdown`, 异常过多路径退出码 3; `statscheck` 断言 `/api/stats` 整体 JSON 不含 `\\` 与临时目录名; `q04privacy` 覆盖日志脱敏; `docacheck` 覆盖文档/宿主结构; `packagesmoke` 覆盖发布白名单含 `src/log-queue.js`. [实测][读码]

### 2.3 完整门禁日志核对 (未重跑, 按任务要求核对 lead 产出)

`docs/work/T-20261218-08/gate-full-2026-12-20g.log` [实测-日志核对]:

- `[gate] node 26.15.0`, 回归开始 `2026/12/20 07:14:43`.
- quick-static `COUNTS selected=9 passed=9 failed=0 skipped=0` 4.9s; doc `COUNTS selected=6 passed=6 failed=0 skipped=0` 4.2s; package-smoke `通过 46 / 失败 0 / 跳过 0 / 共 46`, `[gate] package-smoke ok 17.4s`.
- iso-full: `COUNTS selected=87 passed=86 failed=0 skipped=1`, 唯一跳过为 `p1check` (`[skip] 没有 LS_PASS ... 跳过 (exit 0)`), 总耗时 20m46s; 尾部 `[ok] logqueue 97 通过 / 0 失败`, `[gate] iso-full ok 1246.9s`, `[gate] done failed=0`. 日志最后写入 07:35:57.
- 报告第 11 节仍留 `RESULT_PENDING` 且未记载第三轮门禁结果, `status.md` 最后更新 06:40 仍写待第三轮门禁; 见附注 N-1. [读码]

## 3. 读码核验

### 3.1 `src/log-queue.js` (全文 468 行) [读码]

- 有界性: `createLogQueue.push` 先把行转字符串并按 `Buffer.byteLength(s,'utf8')+1` 计字节; `lines.length >= maxLines || bytes + b > maxBytes` 时丢弃新行并 `dropped++`, `droppedBytes += b`, 返回 false; 已排队行保留. 单行大于 maxBytes 时即使空队列也会被丢弃. 上限 `toPositiveInt` 兜底非正/非有限值为默认 (4000 行 / 4MiB / 200 行批). `maxBatchLines` 夹到 `min(maxLines, ...)`. 未见无界增长路径.
- 单在途写与批: `pump` 在 `writing` 为真时直接返回; `writing=true` 后调用 `sink.write(batch, done)`; `done` 用 `doneCalled` 防重复回调; 失败批不重排. 完成后若队列仍有行: 行数达到 `maxBatchLines` 立即 `pump`, 否则 `schedule()` 走 setImmediate. 同步抛错经 `try { sink.write } catch (e) { done(e) }` 收敛, 但 `done(null)` 后再抛会被 `doneCalled` 忽略. 正常路径未发现回调丢失或重复.
- 计时器/Immediate: `schedule()` 仅在无 `imm`, 无在途, 未 closing 且队列非空时调度; `flushSync`/`drainThen` 先 `cancelScheduled()`; `drainThen` 的 `setTimeout` 在 `finish` 中清理. `done` 在 closing 时清空 waiters 并返回. 未发现正常退出路径的定时器泄漏.
- `closing` 后 push: 仍做容量判定并入队, 不再调度异步写; 由 `flushSync`/`process.on('exit')` 同步排空. 该行仅用于进程退出路径, server.js 中 `drainThen` 只被 `exitAfterLogFlush` 调用.
- `flushSync`: 取消已调度 immediate, 不等待在途写, 将当前 `lines` 按 `maxBatchLines` 同步 `sink.writeSync` 排空; 每次出队前扣减 `bytes`; 写失败经 `reportError` 计数并继续后续批.
- `drainThen(cb, ms)`: 置 `closing=true`; 无在途写时立即 `flushSync` 后同步回调; 有在途写时挂 timer 和 waiter, 在途 `done` 触发 waiters (每个 waiter 即 `finish`, 先 `flushSync` 后回调), 或超时后 `finish`; `finished` 防重复, 超时后迟到的 `done` 再次调用 waiter 为空操作; timer 清理. 超时后迟到的在途写回调在 `closing` 分支只清 waiters 不排空剩余行, 但 `finish` 已同步排空; 若超时后仍有新 push, 只有 `process.on('exit')` 的 `flushSync` 兜底.
- bytes 记账: `push` 加 `byteLength+1`, `pump`/`drainSyncNow` 用同一 `pendingBytesOf` (每行 `byteLength+1`) 扣减并 `Math.max(0, ...)`; 逻辑一致, 未见漂移. 注意 eol 在 Windows 上为 `\r\n` (2 字节), 队列按 1 字节/行估算, 略有低估但仍有界 (附注 N-5).
- `syncMode`: `push` 入队后立即 `drainSyncNow()` 经 `sink.writeSync` 在调用栈写出并返回 true; 不调度异步写. 有界判定仍在写前执行; 在 syncMode 下队列几乎不积压, 每次 push 形成一个 batch (`batches` 等于入队次数). 测试 4b 已固定该语义.
- `safeErrText`: 先取 `e.message || e || ''`, 将 `[A-Za-z]:[\\/][^\s,']*` 替换为 `<path>`, 再把剩余 `\` 换成 `/`, 截 200 字符; 队列 `lastError` 与 sink `lastRotateError` 均经它. 无盘符路径残留于 `lastError` 的常见 Windows 错误; 含空格路径只替换到空格前, UNC 路径仅去反斜杠 (附注 N-4).
- `stats()`: 返回 `maxLines,maxBytes,maxBatchLines,syncMode,depth,bytes,inFlight,closing,enqueued,flushed,dropped,droppedBytes,writeErrors,writeFailedLines,batches,peakLines,peakBytes,lastWriteMs,lastError,sink`; 无绝对路径字段; `sink.stats()` 异常被吞为 null.
- `createOutSink`: 非 TTY 时 `fstatSync(fd)` 取 `isFile` 与初始 `pos=size`; TTY 时逐行走 `consoleLog`. 轮转仅在 `isFile` 且 `pos>0` 且 `pos+nextBytes>maxBytes` 时触发; 先 `statSync(logFile).size === pos` 校验同一文件, 不吻合则 `rotateErrors++` 且不覆盖不搬运; 复制到 `.tmp`, `ftruncateSync(fd,0)` 成功则后续用显式位置写 (`positional=true`), 失败 (追加 fd 的 EPERM) 回退 `truncateSync(logFile,0)` 并保持非位置写; 随后 rename `.tmp` 为 `.1`, rename 失败再 copy 覆盖, 仍失败则 `rotateErrors++`; 最后清理 `.tmp`. `write`/`writeSync` 用 `writeAllAsync`/`writeAllSync` 处理部分写. `stats()` 字段 `fd,isFile,isTTY,maxBytes,size,bytesWritten,rotations,rotateErrors,positional,lastRotateError`, 无 file/rotatedFile 路径.
- `createDiagSink`: node 自持 fd, `ensureOpen` 以 `'a'` 打开并 fstat 大小; 下一批将超 `maxBytes` 且当前非空时关闭 fd, rename 为 `.1` (ENOENT 忽略, 其他错误计 `rotateErrors`), 下次写惰性重开追加; 打开/写失败计 `openErrors`/`writeErrors`; `stats()` 无路径字段.
- `admin-audit.log` 不在队列内, `src/log-queue.js` 注释已写明. [读码]

### 3.2 `server.js` 接线 [读码]

- 默认值与环境覆盖: `envPositiveInt` 取正有限值取整, 否则默认; `OUT_LOG_MAX` 默认 5MB (`LANSHELF_OUT_LOG_MAX`), `ERR_LOG_MAX` 默认 5MB (`LANSHELF_ERR_LOG_MAX`), `DIAG_MAX` 默认 20MB (`LANSHELF_DIAG_MAX`), `LOG_QUEUE_MAX_LINES` 默认 4000 (`LANSHELF_LOG_QUEUE_LINES`), `LOG_QUEUE_MAX_BYTES` 默认 4MiB (`LANSHELF_LOG_QUEUE_BYTES`), `LOG_BATCH_LINES` 默认 200 (`LANSHELF_LOG_BATCH_LINES`). 与 report 第 11 节一致.
- out 队列: `syncMode: !process.stdout.isTTY && outLogSink.stats().isFile === false`. 管道/字符设备在调用栈同步写, 文件重定向与 TTY 异步. TTY sink 逐行 `console.log`. 文件重定向写入继承 fd 1, 轮转名 `LOG_DIR/server.out.1.log`, 与 `tray-supervisor.ps1` 启动前 5MB 轮转命名一致 (`server.out.1.log` / `server.err.1.log`).
- err 队列: `syncMode` 条件与 out 相同; 非 TTY 时接管 `process.stderr.write`, 将 chunk 转字符串按 `\r?\n` 拆行, 非空行入队; 无论 encoding 是函数还是第三参 cb, 同步调用回调一次并返回 true; 捕获异常不拦调用方. TTY 时不接管, err 队列不产生写入. 原生/V8 崩溃直写与 `process._rawDebug` 等绕过 JS 的输出不经该通道, 进程随后退出, 由托盘启动前轮转兜底, 与 report 描述一致.
- `log()`: 脱敏后 `try { outLogQueue.push(line) } catch {}`, 随后保持 `if (syncReady) broadcastInvalidate(['log'])`; 未改变广播闸语义. `diag()`: 脱敏后入 diag 队列, 不广播. `redactLogSecrets` 定义在 `log` 之前 (函数声明提升), `log`/`diag` 仅在运行期被调用.
- 早期调用/TDZ: 队列与 sink 的 const 初始化在 `server.js` 模块加载段 (约 685-731 行); 全文件 685 行前的 `log(` 出现仅在对象字面量的延迟箭头 `log: (...a) => log(...a)` (configStore 及若干模块注入) 与异步回调内, 未发现模块加载期直接调用 `log()`/`diag()` 的路径. 即便有早期调用, `log`/`diag` 的 try/catch 也会吞掉 TDZ 而不崩溃 (但该行会静默丢失, 属附注级观察). `warnOnce` 的所有调用点均在函数体内, `syncReady` 有显式闸. [读码]
- 退出路径: `createServerLifecycle` 注入 `exit: (code) => exitAfterLogFlush(code)`, 覆盖 `api/shutdown`, 异常过多 (`EXC_EXIT_CODE` 默认 3) 与关闭过程 error 三路 finish; `server.on('error')` 记录 FATAL 后调 `exitAfterLogFlush(1)`; `instanceLock` 失败路径与 `main().catch` 为直接 `process.exit(1)`/`exitCode=1` 自然退出, 由 `process.on('exit')` 的三队列 `flushSync` 兜底. `exitAfterLogFlush` 用 `logExitRequested` 保证只发起一次, 三条队列各自 `drainThen(finishOne, 300)`, 三条都回调后 `process.exit(code)`. `lifecycle` 内部仍先写 `关闭时任务计数`, `优雅关闭结束` 等日志再调 `exit`, 等待在途写后同步排空, 关闭行不丢, 已由 `shutdowncheck` 46/0 与 `exccheck` 24/0 实测.
- `admin-audit.log`: `server.js` 的 `adminAudit` 仍用 `fs.appendFileSync(ADMIN_AUDIT_FILE, ...)` 同步严格追加, 未进入队列; `q08reliability` 29/0 通过.
- `statsSnapshot`: `logStats: () => ({ out: outLogQueue.stats(), diag: diagLogQueue.stats(), err: errLogQueue.stats() })` 注入 `createStatsSnapshot`; `src/stats-snapshot.js` 新增 `logs: typeof d.logStats === 'function' ? d.logStats() : null`; `/api/stats` 输出顶层 `logs.{out,diag,err}`, 每个通道为队列统计加 `sink` 统计, 字段见 3.1, 无路径/反斜杠. `test/logqueue.mjs` 第 8 节对整体 stats JSON 断言无 `\\`, 临时目录名, `server.out.log`, `server.diag.log`, 本轮实测通过; `statscheck` 30/0.
- 报告中的 `log()` 广播时序附注: 异步模式下 `broadcastInvalidate(['log'])` 发生在入队后而非落盘后; `/api/log` 读取磁盘文件, 理论上 SSE 触发的拉取可能早于本行写入, 最坏由下一次日志广播或客户端 15s stream 兜底补上, 数据不丢 (见附注 N-3).

### 3.3 `test/logqueue.mjs` 覆盖质量 [读码][实测]

- 断言 97 条, 非形状空转: 第 1 节用延迟 fake sink 验证异步入队, 顺序, 批上限, `maxActive===1`; 第 2 节用永不完成 sink 验证 maxLines/maxBytes 丢弃计数与 peak; 第 3 节首写失败后计 `writeErrors=1`/`writeFailedLines=2`/`lastError`/`onWriteError` 一次且后续行继续写; 第 4 节 `flushSync` 同步排空并取消 immediate; 第 4b 节 `syncMode` 立即 `writeSync` 且统计更新; 第 5 节 `drainThen` 等在途写完成后再同步排空且回调一次; 第 6 节 out sink 非追加 fd 轮转无 NUL 空洞, 外部追加不轮转不覆盖, 追加 fd 路径截断回退轮转; 第 7 节 diag 轮转与重开不重复; 第 8 节真实 server 异步落盘/stats 形状/路径不泄漏/out 与 diag 运行期轮转/关闭行/重启不重复不丢失; 第 9 节 stdout 管道捕获启动与关闭行; 第 10 节 `process.emitWarning` 探针验证 err 通道捕获与 err.log 轮转. 正向与负向均有, 断言具体.
- 覆盖缺口 (非阻塞): 未直接构造带 Windows 路径的错误验证 `safeErrText` 正则 (normal-run 下 `lastError`/`lastRotateError` 为空, 路径清理仅靠读码与 statscheck 正常路径); 未覆盖 `drainThen` 超时后迟到完成回调与同时再次 push 的组合; 未单测 `flush()` (调试接口) 与写失败后的 rotateErrors 数据丢失边界.

## 4. 报告第 11 节数值与三处修订核实

### 4.1 数值对照

| 报告声称 | 独立实测/核对 | 判定 |
| --- | --- | --- |
| `test/logqueue.mjs` 修订后 97/0 | 97 通过 / 0 失败 (6.7s) | 一致 [实测] |
| 定向隔离套件全过 (各支计数如 shutdowncheck 46, exccheck 24, q04privacy 51, q08reliability 29, p1lock 52, q06routes 948, q08methods 81, statscheck 30, p0gate 54, docacheck 36, packagesmoke 46, trayhealthcheck 156, logboundcheck 19, logpoll 完成) | 14/14, 分项计数全部一致 (logpoll pass=24) | 一致 [实测] |
| `q10rss` 7/0 | 7/0 (0.5s) | 一致 [实测] |
| `fwlint` 678 文件零全角 | 678 文件零全角 (写本文件前) | 一致 [实测] |
| `p0fix` 复跑 77/0 | 单独复跑 77/0 (31.5s) | 一致 [实测] |
| 门禁 e 轮 84/2, f 轮 85/1, g 轮通过 | e: 84/87 failed=2 (statscheck, p0gate), f: 85/87 failed=1 (p0fix), g: 86/87 failed=0 skipped=1 (p1check), done failed=0 | 一致 [实测-日志] |
| 真实 Start-Process 重定向实测 (out rotations=2, rotateErrors=0, positional=true, size=1079; diag rotations=1; 关闭行无 NUL 空洞) | 本轮未复跑 Start-Process 手动场景; logqueue 第 8/10 节以 `fs.openSync(...,'a')` fd 与 pipe 模式验证同代码路径 | 未独立复现, 记为 [文档] |
| 报告称 finish 后 out.log 416B 等绝对尺寸 | 依赖真实系统重定向与请求量, 未复跑 | 未复核 [文档] |

### 4.2 三处修订

1. **statscheck 路径泄漏** [读码][实测]: 已核实 sink `stats()` 不含 `file`/`rotatedFile`, 队列 `lastError` 与 sink `lastRotateError` 统一经 `safeErrText`; `test/logqueue.mjs` 第 8 节断言 `/api/stats` JSON 无 `\\`, 临时目录名与日志文件名; `statscheck` 本轮 30/0. 修复真实有效. 注释位于 `src/log-queue.js` 的 `safeErrText` 与 `createOutSink` 轮转条件处, 已说明原因. 残留: 含空格/UNC 路径清理不完整且无专门单测 (N-4).
2. **p0gate 管道时序** [读码][实测]: 已核实 out/err 在 `!isTTY && isFile===false` 时启用 `syncMode`, `push` 经 `drainSyncNow -> sink.writeSync` 在调用栈同步写出; 文件重定向与 TTY 仍异步; 测试 4b/9 与 `p0gate` 54/0 实证. 既有异步语义未受影响 (第 8/10 节与 `logboundcheck` 19/0, `logpoll` 24/0). 在 `syncMode` 下 `maxBatchLines` 不参与分批, `batches` 等于 push 次数 (测试 4b 已明确断言), 属可接受语义, 仅记录.
3. **p0fix ENOTDIR** [读码][实测]: 已核实 `test/p0fix.mjs` 的 `remainingParts` 改为 `countMp4(play/ef)` 递归统计 `.mp4`, 不再假定 `ef` 下全为目录, 注释说明随机产物键前两位可能命中 `ef` (1/256) 及 2026-12-20 的 ENOTDIR 现象; 本轮单独复跑 77/0. 但该修订只消除了 ENOTDIR 崩溃, 在键前缀确实为 `ef` 时仍存在后续断言失败: 新产物落在 `play/ef/<key>.mp4`, 被递归计入 `remainingParts`, 而随后 `ok(countMp4(play) === remainingParts + 1, ...)` 仍按新产物位于 `ef` 之外计数, 将差 1 而失败 (同样 1/256 概率). 这是既有测试的结构性隐患与本次修订的残余, 不影响产品代码; 建议 `remainingParts` 排除新产物路径或改用转换前后差值比较 (N-2).

## 5. 发现与风险分级

### 缺陷

- 无 (P3 E1-E2 产品代码未发现功能性缺陷或阻塞项).

### 附注与建议

| 编号 | 级别 | 位置 | 说明 |
| --- | --- | --- | --- |
| N-1 | 附注/文档 | `docs/current/ARCHITECTURE.md` log-queue 条目, `docs/current/CONFLICTS.md` C-32, `docs/work/T-20261218-03/current-summary.md`, `docs/work/T-20261218-13/report.md` 第 11 节末尾, `status.md` | 三处文档仍写 `test/logqueue.mjs 93/0`, 与修订后实测 97/0 不一致; report 第 11 节仍留 `完整门禁 gate --full: RESULT_PENDING` 且未记录第三轮门禁 g 的结果, status 最后更新 06:40 仍写待第三轮完整门禁, 而 `gate-full-2026-12-20g.log` 已记录 done failed=0. 建议提交前同步为 97/0 并补记 g 轮结果. |
| N-2 | 附注/测试 | `test/p0fix.mjs` `p01` 的 `remainingParts` 与 `expectPlay` | 1/256 残余: 真实产物键前两位为 `ef` 时, 递归后的 `remainingParts` 已含新产物, `countMp4(play) === remainingParts + 1` 将失败. 建议排除新产物或比较转换前后总数差值; 不影响产品与本次 P3 验收. |
| N-3 | 附注/行为 | `server.js` `log()` 中 `broadcastInvalidate(['log'])` | 异步模式下广播发生在入队后而非落盘后, 文件重定向场景 SSE 触发的 `/api/log` 读取可能早于本行写入, 日志面板最新一行可能延后到下一次日志广播或 15s stream 兜底才显示; 数据不丢, 偏显示实时性. 若需严格"写完再广播", 可在 sink 写完成回调后再广播 (需衡量广播频率与批量写合并). |
| N-4 | 附注/安全卫生 | `src/log-queue.js` `safeErrText` | 正则 `[A-Za-z]:[\\/][^\s,']*` 遇含空格路径只替换到空格前, UNC `\\server\share` 仅反斜杠被换成 `/`; `lastError`/`lastRotateError` 仍可能残留部分路径段 (无盘符/无反斜杠, 不触发 statscheck). 无专门单测覆盖带路径错误文本. 建议改为更彻底的多段清理并补一条失败注入用例. |
| N-5 | 附注/记账 | `src/log-queue.js` `push`/`pendingBytesOf` | 队列字节按每行 `+1` 估算, Windows 上 out/err sink 实际以 `os.EOL` (`\r\n`) 写出, 每行多 1 字节, `stats.bytes` 略低于实际待写字节; 上界仍由 maxLines/maxBytes 约束, 无无界风险. 可在统计口径注释说明或按 eol 长度计. |
| N-6 | 附注/极端场景 | `src/log-queue.js` `rotateIfNeeded` | 若 `.1` 被占用导致 rename 失败且 copyFileSync 也失败: 当前文件已被截断, tmp 随后被删, 旧日志段可能丢失且 `rotations` 仍自增 (同时 `rotateErrors` 计数). 仅发生在外部锁住 `.1` 的极端场景; 建议双失败时保留 tmp 备查或不自增 rotations. |
| N-7 | 附注/语义 | `server.js` `writeStderrCaptured` | 接管 `process.stderr.write` 后, 无换行结尾的分块被拆为行并各补 eol, 空行被丢弃, 回调同步调用且恒返回 true (流背压语义不再反映); 仅非 TTY 生效. 对 Node 警告/console.error 行式输出足够, 若未来有进度条式无换行 stderr 输出会多出换行. 注释已说明边界 (原生崩溃直写不经队列). |
| N-8 | 附注/存量文档 | `docs/current/ARCHITECTURE.md` RSS soft threshold 条目 | 该条仍写 "Index scan pausing and non-critical cache write skipping at action level are not implemented yet", 与同文件前面 Q-10 条目/C-32/report 第 7-10 节 (action 级跳写 listCache 并中止索引扫描已实现) 矛盾. 非本轮 P3 引入, 建议一并清理. |

## 6. 未覆盖与残留 (核对与报告一致性)

与 report 第 11 节末尾"未做/残留"一致:

- E3 搜索索引扫描/载入/保存/遍历异步化未做. [读码]
- E4 百万文件/慢盘/并发播放/真实 512MB 注入基准未做. [读码]
- E5 Q-10 独立验收未出具; C-32 仍 open; 整体目标未完成. [读码]
- err 通道只捕获经 `process.stderr.write` 的输出, 原生崩溃栈/V8 直写 fd 2 不经队列与运行期轮转, 依赖托盘启动前轮转兜底. [读码]
- `drainThen(..., 300)` 超时后进程仍退出, 极端慢盘下在途异步批可能只写入部分或丢失, 已排队行由 `flushSync` 同步写出; 测试 2 以永不完成 sink 验证超时回退. [读码][实测]
- 未独立复现报告中的真实 Start-Process 重定向手动实测数字与大尺寸文件断言; 仅核对代码路径与现有集成用例; 门禁 g 结果来自日志核对, 未重跑完整门禁. [文档]
- 本轮未对 TTY 真控制台路径做人工终端实测 (仅读码确认 TTY 走 consoleLog 且不接管 stderr). [读码]

## 7. 文件改动声明

- 本复验仅新建本文件 `docs/work/T-20261218-13/verdict-p3.md`; 未修改任何产品代码, 测试, 其他文档; 未执行 `git add`/`git commit`/`git push`; 未删除任何文件.
- 测试运行仅使用系统临时目录, 各套件结束时已自行清理; 额外证据日志写入 `%TEMP%`, 未进入仓库.
- 写后运行 `node test/fwlint.mjs` 结果见下一行 (若为空则由后续校验补记).

写后 `node test/fwlint.mjs`: 679 文件零全角 (含本文件), exit 0.
