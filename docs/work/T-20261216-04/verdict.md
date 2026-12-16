# T-20261216-04 独立验收结论

结论: [PASS] 接受

复核人: verifier-06

复核时间: 2026-12-16 03:19 至 03:36 +08:00

复核对象: T-20261216-04 session-store 模块边界提取 (工作目录 E:\LanShelf, HEAD 31a868ac8de8fe072814944dac3ad7edd1f47d76, 未暂存, 未提交).

## 1. 复核依据

- [读码] AGENTS.md, docs/current/README.md, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261216-04/brief.md, report.md, docs/work/T-20261216-03/manager-close.md 第 15 至 19 行, 以及 git status / git diff / git diff --cached.
- [读码] src/session-store.js 全文 (369 行); server.js 与 backup/rollback-T-20261216-04/server.js 的全量 diff (git diff --no-index, 49 插入 / 277 删除); test/sessionstore.mjs 全文; test/runall.mjs 与快照的 diff; 两份 docs/current 与快照的 diff.
- [实测] 所有命令在 2026-12-16 03:19 至 03:36 +08:00 实际执行, 退出码取自执行环境; 独立探针位于系统临时目录 %TEMP%\v06-T-20261216-04, 结束后已删除; 未向仓库写入除本文件外的任何内容.

## 2. 验收标准逐项核对

### 2.1 模块独立性 (标准 1) [读码]

- src/session-store.js 仅有 1 处 require: `require('crypto')` (内置); 无相对路径 require, 无 fs, 无 process / globalThis / global / eval / new Function.
- 三个 Map (adminSessions, adminChallenges, contentSessions) 与全部常量 (ADMIN_SESSION_MAX=200, ADMIN_SESSION_PER_USER=5, ADMIN_CHALLENGE_TTL=60000, ADMIN_CHALLENGE_MAX=1000, CONTENT_SESSION_MAX=500, CONTENT_IDLE_MS=12h, CONTENT_MAX_MS=7d, CONTENT_COOKIE='fb-sid', ADMIN_SID_PUB=12, SID_PUB_RE) 只在 createSessionStore 闭包内定义, 不导出 Map 本体.
- 依赖全部通过工厂注入并做函数类型校验 (缺依赖抛 TypeError): ipOf, uaOf, cookieOf, findUser, roleOf, isAdminRole, keyEpochOf, adminCfg, audit, log, diag; now 默认 Date.now; timers 默认 true. server.js 中对应注入 clientIp, UA 截断 120, cookieValue, findUser, normRole(rec.role), normRole(rec.role)===ROLE_ADMIN, userKeyEpoch, getAdminCfg, adminAudit, log, diag. userKeyEpoch 算法与 SCRAM 密码学留在 server.js, 符合 brief 的排除项.
- server.js 侧: 全文 grep 无 adminSessions / adminChallenges / contentSessions 标识符; 旧的两个 setInterval 定时器 (contentSweepTimer, adminSweepTimer) 已移除, 由模块在 timers !== false 时创建两个 60000ms 并 unref; server.js 未调用 stopTimers, 进程退出由 unref 语义保持原行为.
- server.js 解构得到 10 个常量与 23 个函数/存储操作; 调用点核对: contentSessionFrom (checkAuth), createContentSession/contentCookie/CONTENT_IDLE_MS/CONTENT_COOKIE/dropContentSession (/api/login, /api/logout), adminSessionFrom (requireAdminInner, requireAdmin 预判), createAdminSession/adminSessionFrom/removeAdminSession/listAdminSessions/dropAdminSessions/clearAdminSessions/findSessionByPub/SID_PUB_RE/dropContentSessionsFor/dropUserSessions/addChallenge/getChallenge/deleteChallenge/ADMIN_CHALLENGE_TTL 均在使用处有定义. 模块导出项中 adminSweep, sessPub, ADMIN_SESSION_MAX, ADMIN_SESSION_PER_USER, ADMIN_CHALLENGE_MAX, CONTENT_SESSION_MAX, ADMIN_SID_PUB 在 server.js 中当前无调用点, 仅为保持同名引用而解构, 不构成缺陷.

### 2.2 行为等价性 (标准 2, 规则层) [读码] + [实测]

以提取前快照 backup/rollback-T-20261216-04/server.js (SHA-256 CD76EBE8...6256, 与 MANIFEST.json 一致) 为基准逐条对照, 以下规则除注明外与快照逐语句同逻辑:

- contentCookie: `fb-sid=<encodeURIComponent(sid)>; Path=/; HttpOnly; SameSite=Lax; Max-Age=<String(maxAgeSec)>`, 属性顺序与编码一致.
- contentSweep: 注入时钟; `now - last > CONTENT_IDLE_MS || now - created > CONTENT_MAX_MS` 时删除.
- createContentSession: 32 字节 randomBytes base64url; size >= 500 先 sweep, 仍 >= 500 取 last 最小 (严格 <, 平手保留先插入者) 淘汰一条; 记录 user/ip/ua/created/last/keyEpoch.
- contentSessionFrom: 无 cookie 或未知 -> null; 过期删除并 null; findUser 不存在删除并 null; keyEpoch 缺失或不符删除并 null; 通过则 last = now, 返回 `{ user: rec.name, session: s }`; 不绑定 IP.
- dropContentSession: 有 cookie 才删除其哈希键.
- adminSweep: 挑战 `expires < now` (严格) 删除; 管理会话按 idleMs/maxMs 过期删除.
- dropUserSessions: 账号小写比较, 逐条删除并写 audit `{ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: why, ok: true }`, 再以该小写名调用 dropContentSessionsFor.
- dropContentSessionsFor: 小写匹配, 逐条删除并 diag `content session drop user=<原 s.user> reason=<why>`.
- sessPub 取 sidHash 前 12 位; SID_PUB_RE = /^[0-9a-f]{12}$/; findSessionByPub 返回 `[key, session]` 或 null.
- createAdminSession: adminCfg() 换算 idleMs/maxMs (sessTtl === false -> Infinity); 同账号小写 + 同 IP + 同 UA 覆盖旧会话且不写审计; 每人 5 条: 收集后按 last 升序, `while (mine.length >= 5)` 丢最旧并逐条写 `session.drop`/`per-user-limit` 审计; 全局 200: 先 adminSweep, 仍 >= 200 丢 last 最小一条 (不写审计); 写入返回 `{ sid, s }`.
- adminSessionFrom: 空/未知 sid -> null; IP 不符写 `session.ip-mismatch` 审计 `{ ip: 新IP, user, via: 'remote', target: 旧IP, ok: false }` 并返回 null, 不删会话不续期; idle/max 过期删除返回 null; findUser 不存在或 isAdminRole 为假删除返回 null; 通过刷新 last 与 role.
- 新增存储操作均为路由适配的最小面: peekAdminSession (只读, 不校验不续期), removeAdminSession (Map.delete 布尔), listAdminSessions, dropAdminSessions, clearAdminSessions, addChallenge/getChallenge/deleteChallenge (原 if size >= max 先 adminSweep 再 set 的逻辑移入 addChallenge).

### 2.3 路由适配 (标准 2, 路由层) [读码] + [实测]

server.js 相对快照的非会话块改动仅为: 顶部 require; 会话块替换为 createSessionStore 调用与解构; 以下调用点. 其余 49 行新增中不含任何非会话逻辑变更.

- syncAdminStillValid: `adminSessions.get(sha256Hex(raw))` -> `peekAdminSession(raw)`; 两处删除 -> `removeAdminSession(s.sidHash)`; 自身保留 IP/TTL/角色复核及 `session.ip-mismatch` / `session.expired` / `session.role-revoked` 三条审计, 不续期.
- /api/admin/logout: `removeAdminSession(who.session.sidHash)`; 审计 `admin.logout` 不变.
- /api/admin/sessions GET: `listAdminSessions({ seeAll, selfHash: who.session ? who.session.sidHash : '' })`. 快照 now = Date.now(); 模块默认 nowFn() 即 Date.now, 同一取值时点语义. who.session 为 undefined 时: 快照 `s.sidHash !== (undefined && ...)` 恒真, 远程只看自己得空列表, self = Boolean(undefined && ...) = false; 模块 selfHash='' 时 `!seeAll && s.sidHash !== ''` 恒真得空列表, self = Boolean('' && ...) = false. 字段集合与顺序 sid/user/role/ip/ua/created/last/idleUntil/expiresAt/self, 过期顺手删除 (含远程只看自己时对他人过期条目的清理), 排序 `b.last - a.last`, Infinity -> null, 均一致.
- /api/admin/session DELETE: `?sid=` 分支 SID_PUB_RE 校验, findSessionByPub 未命中 missing:true, 命中 removeAdminSession(key) 后 dropContentSessionsFor(s.user, 'kicked-by-session'), 审计 `sid:<pub>` 与日志文案不变 (审计行前的多余空格为空白差异, 语义不变). `?others=1`: 见 2.4. 远程踢他人仍走 dropUserSessions(target, 'kicked-by-remote-admin') 与日志; 远程自踢 `removeAdminSession(who.session.sidHash)` + dropContentSessionsFor(who.user, 'kicked-self'); 本机 dropUserSessions(target, 'kicked-by-local').
- /api/admin/config 关闭远程管理: `for (const s of clearAdminSessions())` 逐条写 `session.drop`/`remote-disabled` 审计; clearAdminSessions 先复制 `[...adminSessions.values()]` 再逐条 delete, 顺序同快照的 `[...adminSessions.values()]`, 审计条数/对象/顺序一致.
- adminChallenge: `addChallenge(snonce, {...})`, 上限检查与 sweep 在模块内, 挑战对象字段 (name/saltB64/iterations/expires/ip) 不变.
- adminLoginVerify: `getChallenge(snonce)`; 不存在或过期时 `deleteChallenge(snonce)` 返回 stale-challenge; 随后无条件 `deleteChallenge(snonce)` 保证一次性; IP 不符返回 stale-challenge; 其余证明校验未改.

### 2.4 others 分支差异专项 [读码] + [实测]

快照: `for (const [k, s] of adminSessions) { if (pred) continue; adminSessions.delete(k); kickedUsers.add(...); n++; }`. Map 迭代器在 delete 当前项后继续访问下一个未访问条目, 不会跳过或重复访问; 等价于按插入顺序遍历删除前的全部条目并对命中项删除.

模块: `for (const [k, s] of [...adminSessions]) { if (!predicate(s, k)) continue; adminSessions.delete(k); removed.push(s); }`.

- 被删集合: 两者都是"遍历开始时 Map 中满足谓词的全部条目", 谓词只读 `who.viaLocal / isSelfName(s.user) / admPerm(req, 'kickBatch')`, 不依赖 Map 状态或迭代位置, 不修改 Map. 快照中在遍历期间新增的条目不存在 (单线程同步循环无 await), 故快照与副本被删集合相同.
- 顺序: 快照按 Map 插入顺序; 模块 `[...adminSessions]` 生成插入顺序的 `[k, s]` 数组, 同序. removed 顺序即插入顺序, 用于 kickedUsers 的 Set 插入顺序.
- 审计/日志计数: 两者 n 都是被删条数; kickedUsers 先加入被删记录账号的小写名 (Set 去重, 保持首次出现顺序), 远程再追加发起者小写名; 之后逐个 dropContentSessionsFor. 因此 admin.session.kick target `others+N`, 响应 count, log `已下线 N 个远程会话`, 以及 kicked-batch diag 的账号集合与顺序一致. 观察: 被删记录若与发起者同名, 发起者加入不改变集合; 若发起者名下无管理会话但仍有内容会话, 追加发起者仍会撤销其内容会话, 与快照一致 (实测 H6 远程 bruno 被覆盖时生效).
- 无行为漂移.

### 2.5 契约文档与实现/实测一致性 (标准 6) [读码] + [实测]

- docs/current/ARCHITECTURE.md 仅新增第 39 行一条: 模块承载三份内存状态与规则; 注入清单 `ipOf, uaOf, cookieOf, findUser, roleOf, isAdminRole, keyEpochOf, adminCfg, audit, log, diag, now, timers` 与实现一致; 只 require 内置 crypto 一致; server.js 解构引用与路由改调的方法名均存在; SCRAM 密码学与 userKeyEpoch 仍在 server.js 一致; 60 秒清扫定时器一致.
- docs/current/CONFLICTS.md 仅追加 M-2 节 (6 行), 未改 C-01 至 C-20 与 M-1. M-2 所述实测数字与本次复跑一致 (见 3). 一处措辞观察: M-2 写 "server.js 删除约 230 行内联会话块", diff 统计为删除 277 行 / 新增 49 行, 其中会话块约 233 行, "约 230" 指内联会话块本身, 不构成事实错误.

## 3. 实际执行的命令与结果 [实测]

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| node test/sessionstore.mjs | 106 通过 / 0 失败 (13 组) | 0 |
| node test/runall.mjs --only=sessionstore | SUMMARY 1/1 通过 (106/0, 0.1s) | 0 |
| node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore | p0fix 75/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0; SUMMARY 5/5 通过, 1m10s | 0 |
| node test/admcheck.mjs | 66 通过 / 0 失败 | 0 |
| node test/admsec.mjs | 212 通过 / 0 失败 | 0 |
| node test/synclive.mjs | 通过 120 / 失败 0 | 0 |
| node test/docacheck.mjs | 通过 36 条, 失败 0 条 | 0 |
| node test/trayhealthcheck.mjs | 通过 36 条, 失败 0 条 | 0 |
| node test/cachecheck.mjs | 通过 98 条, 失败 0 条 | 0 |
| node test/trimplan.mjs | 51 通过 / 0 失败 | 0 |
| node test/admit.mjs | 21 通过 / 0 失败 | 0 |
| node test/capcheck.mjs | 通过 26 / 失败 0 | 0 |
| node test/shutdowncheck.mjs | 通过 46 条, 失败 0 条 | 0 |
| node test/versionlint.mjs | 两处版本号一致 1.10.1 | 0 |
| node test/changeloglint.mjs | 4 项通过, 0 处违规 | 0 |
| node test/fwlint.mjs | 324 文件, 零全角 (写本文件前); 写入本文件并修正其两行全角顿号后复跑: 325 文件, 零全角 | 0 |
| node test/commentlint.mjs | 扫描 104 文件, 违规 5 处 (基线 32); 退出码 1 为该工具既有设计, 5 处均不在 src/session-store.js 或本任务新增文件 | 1 (预期) |
| node test/runall.mjs --only=doc | 写本文件前 6/6 通过; 写入本文件并修正其两行全角顿号后复跑 6/6 通过 (fwlint 325 文件零全角, themelint, partlint, versionlint, changeloglint, commentlint 违规 5 处) | 0 |
| git diff --check | 无输出 | 0 |

注: 本任务相关目录在 03:13:00 (MANIFEST 生成) 之后到 03:18:42 之间只有 brief.md, src/session-store.js, server.js, test/sessionstore.mjs, test/runall.mjs, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, report.md 发生写入; 本次验收期间未再变化.

### 3.1 独立探针 A: 直接加载 src/session-store.js (注入桩) [实测]

%TEMP%\v06-T-20261216-04\probe-module.mjs, `node probe-module.mjs` 退出码 0, 130 通过 / 0 失败. 覆盖:

- M1 模块面: 仅 require crypto; 无相对/fs require; 无 global/process/eval; 缺注入依赖抛 TypeError.
- M2 contentCookie 精确串 (含 `a b/c=d%` 编码, 空 sid, 字符串 maxAge).
- M3 内容会话: sid 43 字符 base64url; 规范用户名; ip/ua 截断 120; keyEpoch 记录; 未知/缺失 cookie; idle 恰好 12h 仍有效并续期, +1ms 失效且记录已删; 7d 恰好仍有效 (14 次续期), +1ms 失效且已删; 用户删除 -> null 且记录删除 (重新加回仍 null); keyEpoch 不符/角色变化 -> null 且记录删除; dropContentSession 只删自身, 空/未知 no-op.
- M4 contentSweep 与 500 上限: 只清过期; 满 500 且有 10 条过期时先 sweep 不误伤 490 条活跃; 平手淘汰最早插入者; 读取续期后淘汰 least-recent last.
- M5 管理会话: sid/哈希/字段/时限换算; 空/未知 sid; IP 不符返回 null, 仅写一条 6 字段审计 (ip 新, target 旧, ok false, via remote), 不续期不删除, 原 IP 仍有效并续期; idle 恰好有效, +1ms 失效且记录删除; 绝对 60min 恰好有效, +1ms 失效; 降级/删号 -> null 且记录删除; 通过时 role 由 roleOf 刷新.
- M6 sessTtl=false: idleMs/maxMs = Infinity, 一年后有效, sweep 不误删, 列表 idleUntil/expiresAt 为 null; 改配置不影响已登录会话快照, 新登录用新配置.
- M7 上限: 同账号+同 IP+同 UA 覆盖, 改 IP 或 UA 保留, 不写审计; 每人 5 条丢最旧并写 6 字段 `session.drop`/`per-user-limit` 审计; 平手丢最早插入; 全局 200 丢全局 last 最旧, 不写审计; 满 200 但含过期时先 sweep 且不淘汰活跃.
- M8 adminSweep/dropUserSessions/dropContentSessionsFor: 挑战 expires < now 严格; 过期会话按 idle 或 max 清除; dropUserSessions 大小写不敏感, 审计按插入顺序逐条, diag 使用原 s.user 大小写, 只影响目标账号管理会话与内容会话; 内容清理不写管理审计.
- M9 公开标识/列表/批量清理: sessPub 12 位十六进制, SID_PUB_RE 拒绝大写/错长度/非十六进制; findSessionByPub 返回 [sidHash, session]; 列表字段名与顺序, 按 last 倒序, 值算术, self 标记 (selfHash 为空/undefined 时 false, seeAll=false 时为空列表), 显式 now 选项, 过期行对他人也清除, Infinity -> null; dropAdminSessions 谓词按插入顺序访问全部条目, 返回被删对象按插入顺序; clearAdminSessions 返回剩余并清空, 幂等; peek 不续期不校验, 空/null/undefined/未知 -> null; removeAdminSession 返回布尔.
- M10 挑战: TTL 60000 / 上限 1000; get 返回原对象或 undefined; delete 一次性返回布尔; 达上限先 sweep 清过期, 活跃不误删; 全活跃时新写入不被拒 (1001 条), 与快照同逻辑.
- M11 定时器: 默认创建两个 60000ms 且 unref; 回调使用注入时钟清扫两类存储; stopTimers 清除两 handle 且幂等; timers:false 不创建.

### 3.2 独立探针 B: 真实临时实例 HTTP [实测]

%TEMP%\v06-T-20261216-04\probe-http.mjs, `node probe-http.mjs` 退出码 0, 132 通过 / 0 失败. 探针把当前 server.js, src/, public/, tools/ 复制到系统临时目录, 以 HOST=127.0.0.1, 随机空闲端口 (net listen 0), 临时 LANSHELF_DATA / LANSHELF_CACHE / LANSHELF_LOG_DIR / LOCALAPPDATA 启动; 账号与随机密码只在临时数据目录内创建, 未写入仓库或任何持久位置; 结束时通过临时 local.token 调用 /api/shutdown 优雅关闭并删除整个临时目录. 未触碰真实 config/, logs/, 缓存, 未触碰 PID 10724 与 16420.

- H1 启动与权限配置: 本机同源页面 (Host 127.0.0.1:port + sec-fetch-site same-origin) 开启远程管理与设置 perms 成功.
- H2 内容登录: alice 登录 200; Set-Cookie 完整匹配 `^fb-sid=[A-Za-z0-9_-]{43}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200$`; 有效 cookie /api/list 200, 伪造与缺失 401; /api/logout 清除 cookie 串精确为 `fb-sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`, 只撤销自身, 其他账号内容会话仍 200.
- H3 SCRAM: 真实挑战-响应登录成功且 serverSig 与客户端计算一致; 登录响应含 user/role/idleMinutes/maxMinutes/expiresAt; 重放同一 proof 被拒 401 且审计 reason=stale-challenge; 未知 nonce 401; 从非签发 IP 提交 proof 401, 且该挑战随即被消费 (签发 IP 再提交同 proof 仍 401), 审计 stale-challenge; 之后重新登录成功.
- H4 会话列表与登出: 远程 bruno 在 sessionsView=false 时只看到自己 1 条且 self=true; 本机无会话看到全部且所有行 self=false; 行键顺序与快照一致; 按 last 倒序; sid 为 sha256(sid) 前 12 位; idleUntil = last + 10min, expiresAt = created + 120min (默认配置); /api/admin/logout 200 后该 sid 401, 审计 admin.logout; 用错误 IP 访问 A 得 401, 新增一条 session.ip-mismatch 审计 target=旧 IP ok=false, 原 IP 仍 200 (未删除).
- H5 `?sid=`: 本机读取 A2 的 12 位标识; 踢出后 A2 401, A1/B 仍有效, alice 旧 fb-sid 401, bruno 内容 cookie 200; 审计 `admin.session.kick` target `sid:<pub>` via remote ok=true; diag `content session drop user=alice reason=kicked-by-session`; out 日志 `已下线一个远程会话: alice(来源 127.0.0.22)`; 重复踢返回 `{ok:true,missing:true}`; 非法格式 400; 合法但不存在 missing:true.
- H6 `?others=1`: 远程 bruno (kickBatch=false) 只清自己, count=1, 自身管理 sid 401, 自身内容 cookie 401, alice 管理与内容均保留; 审计 target `others+1`; out 日志 `已下线 1 个远程会话`. 开 kickBatch 后远程 bruno others=1: 事前列表为 alice(.21) + carol x2(.13,.15) + bruno(.32) 共 4 条, count=4, 四者均失效, alice 内容撤销; 审计 target `others+4`; diag kicked-batch 覆盖有内容会话的 alice 与 bruno (carol 无内容会话故无 diag). 本机 others=1: 事前 alice + dave 2 条, count=2, 均失效, dave 内容撤销; 审计 target `others+2` via local user=null.
- H7 `?user=`: 远程 bruno (kickOthers=true) 踢 alice: alice 两条管理会话与内容会话均失效, bruno 管理/内容不受影响; 2 条 `session.drop`/`kicked-by-remote-admin` 审计; diag 与 out 日志文案匹配. 远程 `?user=BRUNO` (大小写变体) 自踢: 当前管理 sid 与 bruno 全部内容 cookie 失效; 审计 target 原样 `BRUNO`; diag `kicked-self`. 关 kickOthers 后远程踢 carol 返回 403 且 carol 仍有效. 本机 `?user=bruno`: bruno 管理/内容失效, carol 保留; 审计 `session.drop`/`kicked-by-local`; diag `kicked-by-local`; out 日志 `已踢掉 bruno 的远程管理员会话`. 本机无 user 参数 400.
- H8 改密/降级/删号: 改密后旧管理 sid 401, 旧内容 cookie 401, 审计 `session.drop`/`password-changed` (1 条), diag `reason=password-changed`; 旧密码内容登录 401, 新密码管理+内容登录成功. 降级 admin->viewer 后旧管理 sid 401, 旧内容 cookie 401, 审计 `role-changed` (1 条), diag `reason=role-changed`, 降级账号不能再通过 SCRAM 管理登录. 删除 dave 后旧管理 sid 与内容 cookie 均 401, 审计 `user-deleted`, diag `reason=user-deleted`.
- H9 关闭远程管理: 关闭前活跃 3 条 (alice@.66, carol@.54 与 carol@.67); 本机关闭 200; 新增 3 条 `session.drop`/`remote-disabled` 审计且 user/ip 与三条被清会话一一对应; out 日志 `已关闭远程管理`; 关闭后远程用旧 sid 调用返回 403 (remote-off), 重新开启后旧 sid 401 (记录已删), 新登录可用; 无 chanCtl 的远程管理员关闭请求 403 且自身会话保留.
- H10 上限与同设备覆盖: alice 达 5 条后第 6 次登录成功, 最旧一条 (ip .68) 被淘汰, 新增一条 `per-user-limit` 审计 user=alice ip=.68 action=session.drop ok=true; 第二旧仍有效; 随后同账号同 IP 同 UA 再次登录: 新 sid 有效, 旧 sid 401, 期间无新增 `session.drop` 审计, alice 仍为 5 条.

探针首次运行中出现的不一致均为探针自身假设错误, 已逐条修正后复跑通过, 不属于产品缺陷, 例如: 探针的请求辅助函数把 Host 写成 LAN IP 导致本机同源判据不通过; 默认 UA 为 Node 默认值, 使不同登录被同设备覆盖规则合并; 预期活跃会话数未计入前序小节遗留会话; 预期审计对象字段数多算了 ts (ts 由 adminAudit 落盘时附加). 模块探针的初版失败同理 (探针 req 辅助覆盖显式 ip, 计数断言错误等). 此处记录以说明没有把探针错误计入产品问题.

## 4. 改动范围与卫生核对 (标准 5, 6) [读码] + [实测]

- HEAD 仍 31a868ac8de8fe072814944dac3ad7edd1f47d76; `git diff --cached --stat` 为空, 未暂存; 未执行 git add/commit/push.
- 03:13:05 之后到报告落盘期间仓库内被写入的文件仅: docs/work/T-20261216-04/brief.md, src/session-store.js, server.js, test/sessionstore.mjs, test/runall.mjs, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261216-04/report.md. 均在 brief 允许范围或任务文档内.
- server.js 与 T-04 快照 diff: 49 插入 / 277 删除, 全部为会话块替换与调用点适配 (见 2.3).
- test/runall.mjs 与快照 diff: 仅 2 行新增 (注释 + `{ id: 'sessionstore', file: 'sessionstore.mjs', base: false, groupOnly: true, note: ... }`); 无其他改动. sessionstore 标 groupOnly:true, 不进默认全量.
- 既有测试未改: p0fix.mjs (mtime 00:06:12, 31332 B), p0-gate.mjs (00:54:13, 23006 B), p1lock.mjs (02:38:34, 22706 B), trimplan.mjs (00:06:12, 11121 B), docacheck.mjs (02:57:51, 15683 B), trayhealthcheck.mjs (02:57:51, 14768 B), commentlint.mjs (02:58:03, 15036 B), admcheck.mjs (12-13 20:58:09, 32811 B), admsec.mjs (12-10 13:37:28, 83099 B), synclive.mjs (12-14 18:06:48, 46337 B), admit.mjs, capcheck.mjs, shutdowncheck.mjs, cachecheck.mjs (02:50:53) 的 mtime 与大小均早于本任务开始 (src/session-store.js 首次写入 03:14:11), 内容未变. 其中 docacheck/trayhealthcheck/commentlint 与 T-03 备份哈希不同, 是 T-03 自身在 02:57 至 02:58 的改动 (已在 T-03 结案记录), 不是本任务所为; git status 中 test/p0fix.mjs 等显示为未跟踪是 T-02 之前的既有状态.
- public/, tools/, tray.ps1, package.json, src/config-store.js (SHA-256 7308A2C8...32B5 与 T-03 结案一致) 未被本任务改动.
- backup/rollback-T-20261216-04/: 4 份快照 + MANIFEST.json; MANIFEST 中 server.js SHA-256 CD76EBE8DDB46F151399437005D13550670CA2651FC2083D8D65C676954D6256 与快照文件实测一致; test__runall.mjs / 两份 docs 快照哈希与 MANIFEST 一致; backup/ 被 .gitignore 忽略 (git check-ignore 命中 .gitignore:35), 属预期的只本地快照.
- 工作区当前哈希: server.js DB3B2603FA9CCC6B7450BBF3630BB398DCCAF7C8332F8A8683EF042F52664E7C (769600 B); src/session-store.js 556665DD23B8711A7B2BD357C686BAEEA823D14235B578502BBFE8B79BB77B60 (15303 B, 无 BOM, LF); test/runall.mjs 5A83DFCB3FCD81DD735DA5757EE86D6286BBCED22D561E4596195CBBC822515D; docs/current/ARCHITECTURE.md 3B3E727E579EDBF5724D87E7031503FBFA3F11BC539FFBB8D2D31DF6019EFE; docs/current/CONFLICTS.md 9BE60CA2D62AC4396A58D009CEB3CBAC0D284EC55FF127D2356E65D69E088365. report.md 未记录 server.js / 模块哈希, 属可选信息, 不影响验收.
- 真实数据隔离: 验收前记录真实 logs/ (5 个文件) 与 config/ (8 个文件) 共 13 个文件的大小与 mtimeUtc, 全部测试与探针结束后重新记录, Compare-Object 无差异; logs/admin-audit.log SHA-256 前后均为 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C. PID 10724 (E:\LanShelf\server.js, 启动于 12-15 10:08:33) 与 16420 仍在, 启动时间未变; 验收结束时无本次启动的残留 node 进程, 临时探针目录已删除.

## 5. 发现的问题

无阻断缺陷, 无需修订.

观察项 (不阻断, 不要求本任务修订):

- O-1 [读码] server.js 解构了 7 个当前无调用点的导出项 (adminSweep, sessPub, ADMIN_SESSION_MAX, ADMIN_SESSION_PER_USER, ADMIN_CHALLENGE_MAX, CONTENT_SESSION_MAX, ADMIN_SID_PUB), 与报告 "保留同名常量与函数" 的意图一致; 后续若清理死引用可另行处理.
- O-2 [读码] 模块为注入的 11 个依赖做类型校验并抛 TypeError, 属新增的防御性检查; 在 server.js 正常注入下无行为差异.
- O-3 [读码] CONFLICTS.md M-2 的 "删除约 230 行" 是内联会话块行数口径, diff 统计为 277 删除 / 49 新增; 内容与实际一致.
- O-4 [读码] docs/current 两份文首 "最后核对: 2026-12-15" 未更新, 与 T-03 结案时记录的观察项相同, 属时点记录, 不影响内容.

## 6. 结论与后续

- 验收标准 1 至 7 均满足: 模块零第三方依赖且不读 server.js 私有全局; 三个 Map 与全部规则已迁出, server.js 仅保留解构引用与调用点适配; 规则与路由行为, 审计/日志文案, 响应字段, Cookie 属性, TTL/上限/淘汰顺序与提取前一致; 新增回归与既有回归, 探针全部通过; 改动范围合规; 契约追加与实现一致; 未提交, 未改真实数据.
- 结论: [PASS] 接受. 建议管理者据此结案 T-20261216-04; 第 3 阶段剩余 cache-policy 与 task-registry 另行立项.
- 复核人 verifier-06, 2026-12-16 03:38 +08:00. 本文件写入后首次 fwlint 报告 8 处全角顿号 (均在本文件第 110 与 156 行), 已改为 ASCII 逗号并复跑 `node test/fwlint.mjs` (325 文件零全角, 退出码 0) 与 `node test/runall.mjs --only=doc` (6/6, 退出码 0), 以及 `git diff --check` (退出码 0).
