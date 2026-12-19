# T-20261218-09 独立验收结论 (Q-08)

任务编号: T-20261218-09
验收者: verifier-q08 (独立验收, 与实施者分离)
验收时间: 2026-12-18 10:15 +08:00
基线提交: a15d1c7a8066651821a838ce5bad87adabedf82b
审查对象: 当前工作区 (含 Q-08 及并行任务未提交改动; 未做 git commit/push)
证据口径: [实测] 实际执行过命令或探测; [读码] 只读当前源码; [推断] 由实测/读码推导; [文档] 转述既有文档或报告.

## 1. 结论

**有条件通过 ([PASS] 接受, 附范围确认条件).**

Q-08 计划五步的代码行为与专项测试总体满足 brief 的功能验收标准:
未捕获异常默认单次受控退出并由托盘自动重启; 严格审计路径在写入/截断故障下返回 500 且不落假成功记录;
关键路由方法负向矩阵与 GET 纯读成立; tls 误导字段已删除且服务仅 HTTP; 限速退避表溢出不清空旧退避,
挑战表硬上限 1000 并在 HTTP 层明确 429 拒绝.

但以下两项范围问题需要 lead 在关闭 C-27 前明确接受或另立跟进, 因此本次不作无条件通过:
1. 显式审计 best-effort: `/api/admin/challenge`, `/api/admin/login`, `/api/admin/logout`,
   `DELETE /api/admin/session` 以及 `auditToolPath` 覆盖的 `sharp.path`/`ffmpeg.path` 动作,
   在审计 append 失败时仍返回 200, 成功审计记录进入重试队列, 故障解除后落盘为 `ok:true`.
   这些操作确实成功, 因此不是假成功审计, 告警也可见, 但不满足 brief 字面 "非幂等失败返回 500" 的全覆盖要求.
2. GET 副作用范围: `/api/thumbcache` 与 `/api/play/status` 已不产生新文件/任务/配置;
   但 `GET /api/play/status` 在缓存命中时仍经 `touchPlayCache` 更新缓存 mp4 的 mtime [实测],
   `/api/play` 的 GET 懒转封装与写缓存仍保留 [读码]. 若 "GET 不产生文件, 任务或配置副作用" 按全站零写口径执行,
   这两项是残留缺口; 按 Q-08 明确列出的两个端点口径则满足.

C-27 建议在 lead 书面接受上述两项范围确认后关闭; 确认前保持 open.

## 2. 审查范围与角色边界

- 只读审查 AGENTS.md, docs/current/README.md, docs/current/ARCHITECTURE.md 相关段,
  docs/current/CONFLICTS.md C-27/C-33/C-36, 以及 T-20261218-09 的 brief.md, analysis.md, report.md, status.md.
- 只读核对当前源码: server.js, src/rate-limit.js, src/session-store.js, src/server-lifecycle.js,
  public/index.html, public/app.css, tray-supervisor.ps1, tray.ps1,
  test/q08reliability.mjs, test/q08methods.mjs, test/q08auditui.mjs, test/trayhealthcheck.mjs,
  test/sessionstore.mjs, test/cachecheck.mjs, test/transcodecheck.mjs 等.
- 仅写入本文件 docs/work/T-20261218-09/verdict.md. 未修改产品, 测试或既有报告, 未执行 git commit/push.
- 独立探测脚本放在系统临时目录, 使用临时数据/缓存/日志目录与独立端口 8977-8979, 不写仓库配置/日志/测试夹具.
- 证据边界: 未独立复跑全量 `node test/runall.mjs --iso` (约 17 分钟, lead 允许只跑快速专项和定向回归).
  本结论针对当前工作区; 工作区同时包含 Q-01 至 Q-13 等并行任务的未提交改动, 不能把本轮定向通过等同于全量回归.

## 3. 证据命令与结果

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `node --check server.js` | exit 0 | [实测] |
| `node --check src/rate-limit.js` / `src/session-store.js` | 均 exit 0 | [实测] |
| `node --check test/q08reliability.mjs` / `q08methods.mjs` / `q08auditui.mjs` / `trayhealthcheck.mjs` | 均 exit 0 | [实测] |
| `node test/q08reliability.mjs` | 29 通过 / 0 失败, exit 0, 7.1s | [实测] |
| `node test/q08methods.mjs` | 81 通过 / 0 失败, exit 0, 2.3s | [实测] |
| `node test/q08auditui.mjs` | 29 通过 / 0 失败, exit 0, 10.6s (真实 Chrome) | [实测] |
| `node test/trayhealthcheck.mjs` | 156 通过 / 0 失败, exit 0, 35s (单测 + 真托盘) | [实测] |
| `node test/runall.mjs --iso --only=admcheck,admsec,admui,logpoll,sbrealtime,statscheck` | 6/6 通过, 2m39s, exit 0 | [实测] |
| `node test/runall.mjs --iso --only=exccheck,shutdowncheck,cachecheck,sessionstore` | 4/4 通过, 12.2s, exit 0 | [实测] |
| `npm run check:doc` | 6/6 通过, 4.4s, exit 0; commentlint 违规 0; fwlint 596 文件零全角 | [实测] |
| 独立临时实例探测 (challenge 上限, 严格/非严格审计, 真实视频 play status) | 全部按预期返回; 明细见第 4 节 | [实测] |

定向回归明细:
- admcheck 67 通过 / 0 失败; admsec 233 通过 / 0 失败; admui 188 通过 / 0 失败;
  sbrealtime 17 通过 / 0 失败; statscheck 30 通过 / 0 失败; logpoll 完成, exit 0
  (runall 汇总未打印 logpoll 条数; report.md 记为 24/0).
- cachecheck 100 通过 / 0 失败; exccheck 24 通过 / 0 失败; shutdowncheck 46 通过 / 0 失败;
  sessionstore 112 通过 / 0 失败.

## 4. 验收标准逐项对照

### 4.1 未捕获异常记录后受控退出, 健康日志含原因和退出码, 托盘可重启

结论: [OK] 满足.

- [读码] server.js 的 `EXC_LIMIT` 默认值为 1 (`Math.max(1, Number(process.env.EXC_LIMIT || 1))`).
  `process.on('uncaughtException')` 与 `process.on('unhandledRejection')` 记录原始栈后调用 `noteServerError`;
  `noteServerError` 写 `diag('fatal kind=<kind> reason=<kind> exitCode=<EXC_EXIT_CODE> error=<message>')`,
  out.log 写 `致命未捕获异常 (<kind>): 受控退出, 退出码 <code>`, 然后调用
  `beginShutdown(kind, EXC_EXIT_CODE)`; `beginShutdown` 在 src/server-lifecycle.js 中先写
  `shutdown begin reason=... exitCode=...`, 再按 SSE -> ffmpeg -> server.close -> drain -> 清理 -> exit(code) 顺序退出.
- [实测] `node test/q08reliability.mjs` 第 1, 2 节:
  - 单次 uncaughtException: 进程退出, 退出码 3; out.log 含 `uncaughtException` 与 `inject-exc`;
    out.log 含 `致命未捕获异常 (uncaughtException): 受控退出, 退出码 3`;
    diag.log 含 `fatal kind=uncaughtException reason=uncaughtException exitCode=3 error=inject-exc`
    与 `shutdown begin reason=uncaughtException exitCode=3`.
  - 单次 unhandledRejection: 进程退出, 退出码 3; out.log 含 `unhandledRejection` 与 `inject-rej`;
    diag.log 含 `fatal kind=unhandledRejection reason=unhandledRejection exitCode=3 error=inject-rej`
    与 `shutdown begin reason=unhandledRejection exitCode=3`.
- [实测] `node test/trayhealthcheck.mjs` 真托盘段 (端口 8808, 临时目录, Windows PowerShell 5.1):
  - 单元与静态边界 116 条通过; 真托盘 40 条通过; 合计 156/0.
  - 健康探活触发一次真重启后, 注入未捕获异常使服务以退出码 3 退出:
    tray.log 记录 `服务进程退出 pid=6812 exitCode=3 reason=uncaughtException`,
    随后出现 `退出后自动重启成功` 与新 PID 15528; 新实例 `/api/stats` 返回 200.
  - 总 PID 序列 6164 -> 6812 -> 15528, 共 3 个; 健康重启与退出重启各一次, 无双重启.
  - 外部调用 `/api/shutdown` 返回 200 后, tray.log 记录退出码 0, 未自动重启, 无新 PID.
  - 托盘到点退出后, 3 个 node PID 均已不存在.
- 非阻塞观察:
  - [读码] server.js 顶部注释, `auditToolPath` 注释及异常段注释仍写旧行为
    (`GET /api/play/status` 启动转封装, 默认 10 次, 记日志后继续跑, finish 钩子), 属文档漂移, 建议后续清理.
  - [读码] 异常处理器在 `noteServerError` 之前直接调用 `log(...)`; `log` 自身对 console 写入有 try/catch,
    但 `broadcastInvalidate` 未包 try; 若日志层在异常处理器内抛错, 可能无法进入受控退出路径.
    未做故障注入实测, 记为 [推断] 级残余风险, 不阻塞本次验收.
  - [读码] `Check-ServerExit` 在进程存活超过 stable 阈值后退出时把 rapid 计为 1 而非 0,
    因此稳定运行后连续快速退出达到上限会比 3 次略早; 仍会先重启并在上限告警, 不阻塞.

### 4.2 审计写入/截断故障注入: 非幂等失败返回 500, 不产生假成功审计, 告警可见

结论: [OK] 严格审计覆盖范围满足; [WARN] 显式审计 best-effort 不满足字面全覆盖, 列为条件 1.

已满足部分:

- [实测] `node test/q08reliability.mjs` 第 3 节:
  - 预加载注入 `fsp.truncate` EACCES 后 `DELETE /api/admin/audit` 返回 500;
    原审计保留且无 `admin.audit.clear` 假成功留痕; diag.log 记录 `audit truncate failed errno=EACCES`.
  - 预加载注入 `fs.appendFileSync` EIO 后 `POST /api/thumbcache` 返回 500 `audit-failed`;
    审计文件字节不变; `/api/stats` 的 `audit` 为 `writeFails >= 2`, `pending >= 1`, `ok === false`;
    `/api/admin/audit` 响应同样暴露失败健康; 恢复后重试队列清空, 落盘的是 `ok:false, reason:audit-failed` 失败记录;
    正常 DELETE 审计返回 200 并写入 `admin.audit.clear` 留痕.
- [实测] `node test/q08auditui.mjs` (真实 Chrome, 真实临时服务 + preload 注入 append 失败):
  - missing 审计文件时, 管理写请求返回 500 `audit-failed`, 审计文件未创建;
    `SP.audit.health` 来自真实 `/api/admin/audit` 响应, `#spAuditHealth` 告警条可见,
    文本含 `管理审计写入失败`, `injected audit append failure`, `待重试` 与条数.
  - 移除故障后告警条隐藏并清空, 审计文本恢复; 再次故障后增量拉取只更新告警条,
    不重建 `#spAuditText`, 不重置 offset, 滚动与选区保持; 全屏重画与增量更新同样保持告警条与选区/滚动.
  - 判据边界: `ok:true` 但 `pending>0` 显示; `lastError` 未恢复显示; `recoveredAt>=lastFailAt` 隐藏.
- [实测] 独立临时实例探测 (端口 8978, 临时目录, preload 注入 append EIO):
  - 正常 `POST /api/thumbcache {action:'cap',capMode:'unlimited'}` 返回 200, 审计写入.
  - 故障下 `POST /api/thumbcache {action:'cap',capMode:'manual',capFixed:5}`:
    返回 500, `code='audit-failed'`, 文案 `管理审计写入失败: injected audit append failure; 操作可能已生效但未留痕`;
    审计文件字节不变; 但 `data/thumbs.json` 已变为 `capMode='manual', capFixed=5` [实测].
    这验证了已知语义: 操作可能已生效, 但返回 500 且不落成功记录.
  - 故障下 `POST /api/admin/config {idleMinutes:33}`:
    返回 500, 文案 `管理员配置已保存但审计写入失败: injected audit append failure`;
    随后 `GET /api/admin/config` 返回 `idleMinutes=33` [实测], 同样是已生效但返回 500.
  - 故障期间 `/api/stats` 的 `audit`: `ok:false, writesOk:1, writeFails:2, lastError:'injected audit append failure', pending:1, recoveredAt:0`.
  - 故障解除后正常写请求返回 200, 队列清空: `ok:true, writesOk:8, writeFails:8, pending:0, recoveredAt=1797559917632`.
    审计文件记录为:
    `thumbcache ok:true` x2 (故障前正常写 + 恢复后正常写),
    `thumbcache ok:false status:500 reason:audit-failed` x1,
    `admin.config ok:false status:500 reason:audit-failed` x1,
    没有为故障下失败的 thumbcache/config 写成功记录; `thumbcache ok:true` 计数为 2 而非 3 [实测].
  - 故障下 `DELETE /api/admin/audit`: 截断成功但留痕失败, 返回 500,
    文案 `删除审计后写入删除记录失败: injected audit append failure`; 审计文件被截为 0 字节.
    故障解除后再次 DELETE 返回 200; 文件中有且仅有一条 `admin.audit.clear ok:true`,
    另有一条上一次失败的 `admin.audit.clear ok:false status:500 reason:audit-failed`;
    没有为第一次失败 DELETE 写成功留痕 [实测].

明确判断 - 已知语义是否满足 brief:

1. "严格审计失败时操作可能已生效但返回 500 且不落假成功记录":
   满足 brief. 响应为 500, 错误文案明确说明可能已生效但未留痕; 成功记录以 `noQueue` 写入, 失败时不入重试队列;
   改为写入 `status=500, ok:false, reason=audit-failed` 的失败审计, 该失败审计写失败时进入有界重试队列.
   实测恢复后落盘的也是 `ok:false` 失败记录, 没有把失败请求补写成成功.
   该窗口已在 ARCHITECTURE.md 第 9 节与 C-36 记录; 不构成验收阻塞.

2. "登录等显式审计仍 best-effort":
   不满足 "所有非幂等操作在审计写入失败时返回 500" 的字面全覆盖.
   [实测] 同一故障实例中:
   - `POST /api/admin/challenge` 返回 200, 含 nonce; 其 `admin.challenge ok:true` 记录入队并在恢复后落盘.
   - `POST /api/admin/login` (真实 SCRAM proof) 返回 200, 含 sid, `user='q08probeadmin'`;
     其 `admin.login ok:true` 记录入队并在恢复后落盘.
   - `DELETE /api/admin/session?others=1` 返回 200 `{ok:true,count:1}` (确实踢掉了刚建立的会话);
     其 `admin.session.kick ok:true` 记录入队并在恢复后落盘.
   - `POST /api/thumbcache {action:'sharp',path:''}` 返回 200 `{sharpPath:'',active:'',engine:'legacy',auto:true}`;
     其 `sharp.path ok:true` 记录入队并在恢复后落盘.
     原因 [读码]: `auditToolPath` 将 `req.__auditDetail` 置真, `sendJson` 的严格审计条件跳过该请求.
   上述操作在故障期间返回 200, 不是假成功 (操作确实完成, 记录内容真实), 告警在 `/api/stats` 与审计接口可见,
   恢复后成功记录落盘; 但它们没有返回 500. 因此:
   - 若 brief 的 "非幂等失败返回 500" 仅针对普通已认证 API POST/DELETE 与管理员配置保存/审计清空等严格路径:
     满足.
   - 若按字面覆盖登录, 挑战, 会话踢出等所有非幂等显式审计动作: 不满足, 需 lead 明确接受该 best-effort 例外
     或另立跟进将上述动作严格化.

其他非阻塞观察:
- [实测] 截断失败 (EACCES) 只写 diag `audit truncate failed errno=...` 并返回 500,
  不递增 `auditHealth.writeFails`, 也不置 `auditHealth.ok=false`; 因此截断类失败不会驱动 `#spAuditHealth` 告警条,
  但 HTTP 500 错误与 diag 日志可见. 若 "告警可见" 要求截断失败也进入健康条, 建议后续补齐.
- [读码] 审计重试队列为内存队列, 最多 100 条, 5 秒定时; 进程重启会丢失未落盘记录, 超过 100 条会丢弃新失败记录,
  计数与告警仍保留; 不阻塞.
- [文档/实测] 告警条更新依赖 `/api/admin/audit` 拉取; 写入失败时服务端不广播, 新失败最多延迟一个兜底轮询周期显示;
  `au-clear` 失败路径会立即重拉. q08auditui 已覆盖真实故障驱动与恢复.

### 4.3 请求方法负向矩阵通过, GET 不产生文件, 任务或配置副作用

结论: [OK] Q-08 明确的两个端点满足; [WARN] 全站 GET 零写口径存在已知残留, 列为条件 2.

- [实测] `node test/q08methods.mjs` 方法矩阵:
  - `/api/thumbcache`: GET/HEAD/POST 允许; PUT/PATCH/DELETE/OPTIONS -> 405 `Allow: GET, HEAD, POST`.
  - `/api/play/status`: GET/HEAD 允许; POST/PUT/DELETE -> 405 `Allow: GET, HEAD`.
  - `/api/play/start`: POST 允许; GET/PUT/DELETE -> 405 `Allow: POST`.
  - `/api/play/plan`: GET/HEAD 允许; POST/PUT/DELETE -> 405 `Allow: GET, HEAD`.
  - `/api/admin/config`: GET/HEAD 允许; PUT/PATCH/DELETE -> 405 `Allow: GET, HEAD, POST`.
  - `/api/admin/audit`: GET/HEAD 允许; POST/PUT/PATCH/OPTIONS -> 405 `Allow: GET, HEAD, DELETE`.
  - `/api/admin/sessions`: GET/HEAD 允许; POST/PUT/PATCH/DELETE -> 405 `Allow: GET, HEAD`.
  405 响应均带 `error` 字段; 允许方法返回非 405.
- [实测] thumbcache 纯读:
  - 种入空旧位置登记后, GET `/api/thumbcache` 返回 200, `prevFiles=0, prevEmpty=true`;
    HEAD 返回 200; GET/HEAD 后 `thumbs.json` 字节与 mtime 不变; out.log 不出现 `旧位置已空`.
  - 显式 POST `{action:'prevClear'}` 后 `prevDir` 清空并落盘.
  - `cachecheck` 定向 100/0 也覆盖 GET 纯读与 POST prevClear 迁移.
- [实测] 独立探测 (端口 8979, 真实 ffmpeg 生成 remux.mkv / remux2.mkv, 临时目录):
  - `GET /api/play/status?rel=root%2Fremux.mkv&audio=0&retry=1&force=1`:
    返回 200, `ready:false, converting:false, forced:true`; 等待 1.8s 后 `playJobs=0`;
    缓存目录没有 play 产物 (仅后台搜索索引生成的 `search.idx` 与 `search.idx.meta`, 与 GET 无关);
    out.log 无 `开始后台转封装`.
  - `HEAD /api/play/status?rel=root%2Fremux2.mkv&audio=0&retry=1&force=1`:
    返回 200, `playJobs=0`, 无 play 产物, 无 `开始后台转封装` 日志.
  - `POST /api/play/start?rel=root%2Fremux.mkv&audio=0&retry=1`:
    返回 200, `converting:true`; 随后 GET 轮询到 `ready:true`, 缓存目录出现
    `.thumbcache/play/7a/7a5d83bf3833ac7eee135f6f5f43935d25f8f540.mp4`, `开始后台转封装` 日志 1 条.
    最终 `playJobs=0`.
- [读码] 前端 `public/index.html` 的 `waitRemux`:
  - 首次打开, `[重新转封装]`/`[重新转码]` 按钮, 后台切回前台以及原生编码回退强制重编码分支,
    使用 `POST /api/play/start` 且带 `retry=1`; 普通轮询使用 `GET /api/play/status` (无 retry).
  - `plan.converting` 分支只调用 `waitRemux(Date.now())` 走 GET 轮询, 不启动任务.
- 非阻塞观察 / 范围确认:
  - [实测] `GET /api/play/status` 在缓存命中时仍调用 `touchPlayCache(hit)`, 对缓存 mp4 执行 `fsp.utimes`;
    实测 mtime 从 1797559922084 变为 1797559923287. 这不产生新文件/任务/配置, 但属于文件元数据写入.
  - [读码] `playStatus` 在任务运行中或另一键运行中会更新内存 `job.lastSeen` / `oj.lastSeen`;
    这是状态访问活跃度记录, 不产生文件/任务/配置.
  - [读码/文档] `/api/play` 的 GET 仍会按既有设计懒转封装并写缓存 (analysis.md 已列为风险).
    若 "GET 不产生文件, 任务或配置副作用" 按全站口径执行, 此项不满足; 按 Q-08 两个端点口径则满足.
  - [读码] `GET /api/thumbcache?cfg=play` 首次可能经 `ffmpegEncoderStatus()` 启动探测子进程并写内存缓存,
    不写文件/不建任务/不改配置.
  - [测试缺口] q08methods 对 `/api/play/status` 只测了缺文件 404, 未用真实视频夹具断言 GET 不启动任务;
    本次独立探测补上了该验证. 建议将该探测固化为正式回归用例 (非阻塞).

### 4.4 能力字段与真实 HTTP 监听一致

结论: [OK] 满足.

- [实测] `node test/q08methods.mjs`: 启动实例时设置 `LANSHELF_TLS_PFX` 与 `LANSHELF_TLS_CERT` 指向不存在的路径,
  `GET /api/admin/config` 返回 200 且响应对象没有 `tls` 键; 仍含 `remoteEnabled` 等原有字段.
- [读码] `handleAdminApi` 的 `/api/admin/config` GET 分支直接 `sendJson(res, 200, getAdminCfg())`;
  POST 成功返回 `saved = getAdminCfg()`, 同样不含 `tls`.
- [读码] server.js 仅使用 `http.createServer` 创建监听; 全文件未检索到 `require('https')`,
  `https.createServer`, `createSecureServer`, `LANSHELF_TLS` 或 `tls` 字段残留;
  public/index.html 也未检索到 `.tls` 或 `tls:` 消费点.
- [文档] ARCHITECTURE.md 第 7 节已写明服务只监听明文 HTTP, `GET /api/admin/config` 不再输出环境变量拼出的 `tls`;
  brief 明确本轮不实现 TLS, 删除误导字段符合任务包.

### 4.5 限速溢出不重置旧退避; 挑战数量不超过硬上限或明确拒绝

结论: [OK] 满足.

- [读码] `src/rate-limit.js` 的 `createBackoffMap`:
  - 已有 key 走原地更新, 不受满表限制; 新 key 满表时先 `prune` 清理 `until <= now` 且空闲超过 `idleMs` 的条目,
    仍满返回 `false` 且不插入; 没有整表 `clear`.
  - `prune` 不会删除仍在退避窗口内的条目; `waitMs` 只按 `until - now` 返回非负等待.
- [读码] server.js 三张失败表 `authFails`, `adminIpFails`, `adminUserFails` 全部改用 `createBackoffMap`;
  已无 `authFails.clear()` / `adminIpFails.clear()` / `adminUserFails.clear()` 全表清空调用
  (仅有单 key 的 `clear(ip)` / `clear(user)`).
- [实测] `node test/q08methods.mjs` 第 1 节:
  - 1000 条满表后新 key `note` 返回 false, 表大小保持 1000; 受害 key 退避 1000ms 未被清空或缩短;
    已有 key 满表仍可更新并增长到 2000ms; 退避到期归零; 空闲过期后可接纳新 key; `clear` 只删指定 key.
- [实测] `node test/sessionstore.mjs` 112/0 与 `q08methods` 第 2 节:
  - `addChallenge` 前 1000 条写入, 第 1001 条返回 false 且不存在; 已有挑战仍可取用;
    覆盖已有 snonce 不算新增; 删除一条后可再写入; 满表时新增过期记录同样被拒, 过期清扫后可接纳新挑战.
- [实测] 独立 HTTP 探测 (端口 8977):
  - 连续 1000 次 `POST /api/admin/challenge {"user":"ghost-N"}` 均返回 200 且含 nonce (ok200=1000).
  - 第 1001, 1002 次返回 429, 响应头 `Retry-After: 60`,
    响应体 `{"error":"登录挑战过多, 请稍后再试","retryAfterSec":60}`.
  - 探测结束后 `/api/stats` 的 `audit` 为 `ok:true, writesOk:1002, writeFails:0, pending:0`.
- 非阻塞观察:
  - [读码/推断] 失败表满且无可清理条目时, 新 IP/用户名的 `note` 返回 false 但调用方未处理,
    新 key 不被记录, 因而在表腾出空间前不会进入退避; 旧 key 的退避不受影响, 内存有界 1000.
  - [读码/推断] 挑战表按全局 1000 硬上限拒绝; 单个来源在 60 秒 TTL 内可填满挑战表使其他来源得到 429,
    属可用性风险; 验收标准允许 "不超过硬上限或明确拒绝", 因此不阻塞.

### 4.6 C-33 管理员配置并发合并 (任务包后续补记)

结论: [OK] 满足, 作为 Q-08 后续项一并核验.

- [读码] server.js 的 `POST /api/admin/config` 将权限/时长/单位/permLog 计算整体移入 `updateAdminCfg` 的锁内回调,
  以锁内最新配置 `d` 为基底, 只修改请求涉及字段; 校验失败抛带 `httpStatus/httpMessage` 的错误,
  经 `sendCfgSaveError` 返回 400, 不写盘; 差异摘要与远程开关比较使用锁内 `upd.before`.
- [实测] `node test/q08methods.mjs`:
  - 并发 `idleMinutes=31` 与 `maxMinutes=45` 两个 POST 均 200, 最终配置同时保留 31 与 45.
  - 锁内校验失败 `permTarget='no-such-admin'` 返回 400 `没有这个账号`; 随后保存 `idleMinutes=32` 返回 200,
    仍保留 `maxMinutes=45`.
- [实测] `node test/runall.mjs --iso --only=admsec,admcheck,statscheck` 包含在 6/6 定向回归中通过.

## 5. 条件与残余风险

### 5.1 关闭 C-27 前需 lead 确认的条件

1. 严格审计范围: 明确接受或写入契约 "严格 500 审计覆盖范围为已认证普通 API POST/DELETE
   (非 /api/admin/*, 未被细粒度审计替代), POST /api/admin/config, DELETE /api/admin/audit";
   对 `/api/admin/challenge`, `/api/admin/login`, `/api/admin/logout`, `DELETE /api/admin/session`
   以及 `auditToolPath` 覆盖的 `sharp.path`/`ffmpeg.path` 动作, 接受 best-effort 语义
   (审计失败仍返回 200, 成功记录入队并在恢复后落盘, 健康告警可见).
   若 lead 认为 brief 的 "非幂等失败返回 500" 必须覆盖上述全部动作, 则应另立跟进任务后再关闭 C-27.
2. GET 纯读范围: 明确接受 Q-08 的 GET 纯读验收以 `/api/thumbcache` 与 `/api/play/status` 为范围,
   `touchPlayCache` 对缓存 mp4 mtime 的更新属于活跃度记录; `/api/play` GET 懒转封装不在本轮范围.
   若要求全站 GET 零文件写, 应另立跟进任务.

### 5.2 不阻塞项

- server.js 注释漂移: 顶部接口说明仍称 `GET /api/play/status` 启动 remux; `auditToolPath` 注释仍提 finish 钩子;
  异常段注释仍写默认 10 次, 继续运行, 以及托盘退出码判断旧描述. 建议后续同步.
- 截断失败未进入 `auditHealth.ok` 与 `#spAuditHealth` 告警条; 当前通过 HTTP 500 错误文案与 diag 日志可见.
- 审计重试队列为内存态, 进程退出会丢失未落盘记录; 上限 100 条, 超出丢弃新失败记录; 告警计数保留.
- 托盘退出监督的 rapid 计数在稳定运行后退出时从 1 起算, 不是 0; 仍能重启并在上限告警.
- 异常处理器先调 `log` 后调 `noteServerError`, `log` 内部广播未包 try; 极端日志层抛错时受控退出路径
  可能被绕过, 属未实测的 [推断] 风险.
- 测试覆盖缺口: q08methods 对 `/api/play/status` 仅测缺文件 404, 对挑战 429 未做 HTTP 级断言;
  本次独立探测已覆盖, 建议补入正式测试.
- 证据边界: 未独立复跑全量 `runall --iso`; 工作区含其他任务未提交改动, 后续合并后仍需按发布流程跑全量隔离回归.

## 6. 验收签署

- 验收者: verifier-q08
- 结论: 有条件通过 ([PASS] 接受, 附第 5.1 节两项范围确认条件)
- 建议: lead 对第 5.1 节两项作出书面确认并记录到 CONFLICTS.md/ARCHITECTURE.md 后关闭 C-27;
  若拒绝任一范围确认, 将对应项转为跟进任务并暂缓关闭 C-27.
