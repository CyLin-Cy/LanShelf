# T-20261218-12 Q-06 只读分析

状态: 分析完成, 待 lead 审阅并授权写入
基线: `a15d1c7a8066651821a838ce5bad87adabedf82b`
范围: 仅静态读取当前源码, 任务包, 计划与测试; 未启动服务, 未运行任何需要端口的测试, 未修改产品/测试/契约文件.
证据标签: `[实测]` 本轮实际执行的只读命令或计数; `[读码]` 当前源码静态阅读; `[文档]` 计划/任务包/旧报告转述; `[推断]` 尚未运行验证的设计判断.

## 1. 现状核对与计划差距

| 项目 | 计划候选事实 | 当前核对 | 证据 |
| --- | --- | --- | --- |
| `server.js` 规模 | 约 13,405 行 | 13,405 行, 748,249 字节 | `[实测]` |
| `handle()` | 约 2,400 行, 集中约 42 个路由 | 定义在 `server.js:10271-12673`, 共 2,403 行; 范围内 `if (p === ...)` 分支 42 处, 按 method+path 展开为 47 个处理入口(含同路径 GET/POST 与别名) | `[实测]` `[读码]` |
| `handleAdminApi()` | 计划未单列行数 | 定义在 `server.js:2770-3145`, 共 376 行; 8 个路径分支, 按 method 展开为 9 个处理入口 | `[实测]` `[读码]` |
| `src/` 五个模块 | 约 1,036 行 | 5 个文件共 1,036 行, 48,939 字节 | `[实测]` |
| `task-registry` 暴露内部 Map | 仍暴露 | 实例返回对象直接包含 `inFlight`, `playJobs`, `playProg`, `playLoss`, `playDone`, `playAbort` 六份可变容器; `server.js` 解构后直接读写 | `[读码]` `[实测]` |
| `sessionsView` 旁路 | 绕过统一权限函数 | `server.js:2845` 直接读 `getAdminCfg().remotePerms.sessionsView`, 不经 `admPerm`, 不读按账号 `userPerms` | `[读码]` |
| 工作区状态 | 基线提交 | `git status --short` 仅显示 `docs/work/T-20261218-03..13/` 未跟踪文档目录, 无已跟踪文件改动; HEAD `a15d1c7` | `[实测]` |

结论: 计划中的规模, 路由集中, 五模块提取未迁移业务状态, `task-registry` 可变 Map 暴露, `sessionsView` 权限旁路均与当前代码一致. 计划对 `handle()` 的 "约 42 个路由" 是源码 `if (p === ...)` 分支口径, 实际 method+path 入口更多, 迁移清单必须按入口而不是按路径字符串统计. `[读码]` `[实测]`

## 2. 路由清单与统一管线

### 2.1 `handle()` 入口公共管线

源码顺序如下, 迁移时必须保持顺序语义 `[读码]`:

1. `isDraining()`: 任意请求立刻 `503` + `Connection: close`, body `{ error: '服务正在关闭', code: 'draining' }` (`server.js:10275-10278`).
2. `new URL(req.url, ...)` + `decodeURIComponent(u.pathname)`: 非法转义 `400 { error: '请求路径不合法' }` (`10279-10283`).
3. `noteReqStat(p)` 请求计数 (`10284`).
4. 审计 finish 钩子: 仅对 `POST`/`DELETE` 且路径以 `/api/` 开头且不以 `/api/admin/` 开头的请求注册; `res.on('finish')` 时若 `req.__adm && req.__adm.ok` 才写 `adminAudit({ action: p.slice(5), status, ok: statusCode < 400 })` (`10291-10305`). `req.__adm` 由 `requireAdmin(req)` 写入 (`2477-2483`), 因此不调用 `requireAdmin` 的写路由(如 `/api/play/cancel`, `/api/play/ack`, `/api/login`, `/api/logout`, `/api/shutdown`) 不产生这条自动审计.
5. `getRoots(); getUsers();` 刷新配置与损坏状态 (`10312-10313`).
6. `/api/admin/*` 整段交给 `handleAdminApi(req, res, p, u)` 并 return (`10318-10321`), 排在内容认证之前.
7. `GET /api/sync/events` -> `handleSyncEvents` (`10324-10326`), 内部自行 `requireAdmin`.
8. `POST /api/login` -> `handleContentLogin` (`10330-10333`).
9. `POST /api/logout` -> `dropContentSession`, 清 Cookie, `200 { ok: true }` (`10334-10339`).
10. `/api/shutdown`: 非 POST -> `405` + `Allow: POST`; 只认 `x-local-token` 与 `localToken` 的常量时间比较; 失败 `403 { error: '需要本机托盘令牌', code: 'local-token-required' }`; 成功 `200 { ok: true }` + `Connection: close`, finish 后 `beginShutdown('api/shutdown', 0)` (`10346-10358`).
11. 内容认证门: `/file` 先尝试直链钥匙 `fileTokenOk`; 否则若本机/非本机有有效管理会话 `adminSessionFrom` 则 `user = adm0.user`; 否则 `checkAuth(req)` (`10368-10391`). 失败分支: `wait` -> `sendTooManyAuth`(429), `broken` -> `sendConfigBroken`(503), `noaccount` -> `sendNoAccount`(403), 其他 -> `sendAuthRequired`(API 401 JSON `{ error: '需要登录', code: 'login-required' }`, HTML 请求返回登录页). 静态页面/样式/脚本/预览素材也在该门之后, 本机回环免密.
12. 业务路由(见 2.3).
13. `if (req.method !== 'GET' && !isHead) return sendError(res, 405, '只支持 GET');` (`11224`). 这是全局后置方法闸, 导致未知路径的 POST 不是 404 而是 405 `只支持 GET`; 已知路径不支持的方法多数也落到这里, 部分路由内部有自己的 405 文案.
14. 未匹配 GET/HEAD -> `404 { error: '未找到' }` (`12672`).
15. 外层 `http.createServer` 在 `handle(req,res).catch(...)` 记录 `ERROR`, 未发头时返回 `e.httpStatus`(整数) 或 `500`, 文案 `e.httpMessage || '服务器内部错误'`; 已发头则 `res.destroy()` (`13117-13121`). `res.on('finish')` 负责请求日志与 2xx/3xx 异常计数衰减 (`13086-13116`).

### 2.2 `handleAdminApi()` 路由清单

`method = req.method === 'HEAD' ? 'GET' : req.method` (`2771`). 除 challenge/login 外都先 `const who = requireAdmin(req)`; 失败 `sendAdminDenied(res, who)` -> `remote-off` 为 `403 { error, code: 'remote-off' }`, 其余 `401 { error: '需要管理员登录(或会话已过期)', code: 'admin-required' }` (`2511-2519`). 所有 JSON body 均调用 `readJsonBody(req)` 默认上限 256KB (`10144`). `[读码]`

| 入口 | method + path | auth / perm | body | 审计 | 错误与说明 |
| --- | --- | --- | --- | --- | --- |
| admin.challenge | POST `/api/admin/challenge` | 公开, 在内容认证前; 需 `isAdminHostAllowed` 且 `isAdminOriginOk`; 限速; 非本机需 `remoteEnabled` | JSON, 256KB | `admin.challenge`, `ok = status === 200` | body 先解析, 失败 400 `e.message`; Host/Origin 失败 401 `admin-required`; 限速 429 `{ error: '尝试过于频繁,请等 N 秒', code: 'wait' }`; 远程关闭 403 `remote-off`; `adminChallenge` 空用户 400 `用户名不能为空`, 成功 200 `{ nonce, salt, iterations }` |
| admin.login | POST `/api/admin/login` | 同上 | JSON, 256KB | `admin.login`, 失败 `ok:false, reason:r.code`, 成功 `ok:true, target:s.ua, via:'remote'` | 400 解析错误; 401 `admin-required`; 429 `wait`; 403 `remote-off`; 失败 401 `{ error: '用户名或密码不正确,或这个账号不是管理员', code: 'login-failed' }`; 成功 200 `{ sid, serverSig, user, role, idleMinutes, maxMinutes, expiresAt }` |
| admin.logout | POST `/api/admin/logout` | `requireAdmin` | 无 | 有 `who.session` 时写 `admin.logout`, `via:'remote'` | 401/403 管理失败; 200 `{ ok:true }`; 本机无 session 不写审计 |
| admin.sessions.list | 任意 method `/api/admin/sessions` (HEAD 按 GET) | `requireAdmin`; 当前旁路: `seeAll = who.viaLocal || getAdminCfg().remotePerms.sessionsView === true` | 无 | 无 | 401/403 管理失败; 200 `{ sessions: [...] }`; 不走 `admPerm`, 不读按账号 `userPerms`; 没有方法限制 |
| admin.session.kick | DELETE `/api/admin/session` | `requireAdmin`; 条件权限: `?sid=` 踢别人需 `kickOthers`; `?others=1` 需 `kickBatch`(远程只清自己名下); `?user=` 踢别人需 `kickOthers`; 本机放行 | 无 | 显式 `admin.session.kick`, target `sid:<id>` / `others+N` / `<user>` / `self`; 本机 `?user=` 分支没有显式 `adminAudit` 调用, 只有 `dropUserSessions` 内部的 `session.drop` | 400 `会话标识不对`(sid 非 12 位十六进制); 403 `当前账号没有[当前会话]操作权限, 请联系管理员开放`; 不存在 sid 幂等 200 `{ ok:true, missing:true }`; 其他 200 `{ ok:true }` 或 `{ ok:true, count:n }`; 本机无 `?user=` 400 `需要 ?user=<名字>` |
| admin.audit.clear | DELETE `/api/admin/audit` | `requireAdmin` + `admPerm(req,'auditDel')` | 无 | 截断后立即 `admin.audit.clear` 留痕 | 401/403 管理失败; 403 `删除审计未开放(需要[管理审计]删除权限)`(本机三元文案实际不可达, 因本机 `admPerm` 恒真); 200 `{ ok:true }` |
| admin.audit.read | 任意非 DELETE method `/api/admin/audit` | `requireAdmin`; `admPerm(req,'audit')` 在 `stat` 文件之后才检查 | 无 | 无 | 审计文件不存在时先返回 200 `{ size:0, off:0, next:0, text:'', rotated:false, missing:true }`, 无 `audit` 权限的远程管理员也能观察到 missing; 有权限检查失败 403 `未开放[管理审计]查看权限`; 读失败 500 `读审计失败:...`; 成功 200 `{ size, off, next, text, rotated, more }`; 没有方法限制 |
| admin.config.get | GET `/api/admin/config` | `requireAdmin` | 无 | 无 | 401/403 管理失败; 200 `{ tls: Boolean(env LANSHELF_TLS_PFX/CERT), ...getAdminCfg() }` |
| admin.config.post | POST `/api/admin/config` | `requireAdmin`; 按字段条件检查: `perms`/`permReset` 需 `perms`, `remoteEnabled` 需 `chanCtl`, `sessTtl`/`idleMinutes`/`maxMinutes` 需 `sessTtlCtl`; 仅远程检查, 本机恒放行 | JSON, 256KB | 显式 `admin.config`, target 为 `adminCfgDiff(...)`, ok:true; 关闭远程管理时为每个被清会话补 `session.drop` target `remote-disabled` | 401/403 管理失败; 其他 method 405 `只支持 GET / POST`; 400 解析错误 / `没有这个账号` / `这个账号不是管理员, 没有独立权限可设`; 403 三个权限文案; `writeAdminCfg` 抛错无 `httpStatus` 时由外层转 500 `服务器内部错误`; 成功 200 返回保存后的完整配置 |
| admin.fallback | 其他 `/api/admin/*` | 先 `requireAdmin`(challenge/login 除外) | 无 | 无 | 401/403 管理失败; 通过后 404 `没有这个管理接口` |

### 2.3 `handle()` 路由清单

以下 `auth` 列的 `content` 表示已过内容认证门(本机回环免密, 或 Basic/Cookie/管理会话). 所有 JSON body 默认上限 256KB, 所有路由都不校验 `Content-Type`, 只做 `JSON.parse`. `audit` 列的 `auto:<action>` 指 2.1 第 4 步 finish 钩子. `[读码]`

| 入口 | method + path | auth / perm | body | 审计 | 错误与关键成功形状 |
| --- | --- | --- | --- | --- | --- |
| auth.content.login | POST `/api/login` | 公开, 在内容认证前 | JSON 256KB, 解析失败统一 400 `请求格式不正确` | 无 | 503 `用户配置损坏, 请到运行服务的那台电脑修复 users.json`; 403 `尚未配置任何账号, 请先在设置页添加`; 429 `尝试过于频繁, 请稍后再试`; 400 `用户名和密码都要填`; 401 `用户名或密码不正确`; 200 `{ ok:true, user, role }` + `Set-Cookie: fb-sid=...` |
| auth.content.logout | POST `/api/logout` | 公开 | 无 | 无 | 200 `{ ok:true }` + 清 Cookie |
| lifecycle.shutdown | `/api/shutdown` (POST) | 公开但需 `x-local-token` 等于启动时 `localToken` | 无 | 无 | 非 POST 405 `只支持 POST` + `Allow: POST`; 令牌缺失/错误 403 `{ error:'需要本机托盘令牌', code:'local-token-required' }`; 200 `{ ok:true }` 后触发 `beginShutdown` |
| sync.events | GET `/api/sync/events` | 在内容认证前; 内部 `requireAdmin` | 无 | 无 | 401 `admin-required` / 403 `remote-off`; 客户端上限 32 -> 429 `{ error:'sync events client limit', code:'sync-client-limit' }`; 200 `text/event-stream`, 25 秒心跳, 50ms 合并广播, 关闭时最后一帧 `{ reason:'shutdown' }` |
| users.get | GET `/api/users` | content + `requireAdmin` (失败 403 `需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)`) | 无 | 无 | 403; 200 `{ users: publicUsers(true) }` |
| users.post | POST `/api/users` | content + `requireAdmin`; `action==='role'` 需 `grantRole`; 其他动作远程修改/删除 admin 账号需 `adminAcct`(目标为 admin 时); 远程管理 viewer 不需额外项 | JSON 256KB, 在 requireAdmin 之后, action 权限之前解析 | auto:`users` | 403 `需要管理员(...)`; 405 `只支持 GET / POST`; 400 解析错误 / `用户名不能为空` / `已经有同名账号(...), 名字不区分大小写` / `role 只能是 admin 或 viewer` / `密码不能为空` / `密码至少 8 位`; 403 `当前账号没有[删除账号]操作权限, 请联系管理员开放` / `当前账号没有[设置管理员资格]操作权限, 请联系管理员开放`; 404 `没有这个用户`; 500 `写入 users.json 失败: ...`; 200 `{ users, firstAccount?, foldersAllVisible? }` |
| covers.get | GET `/api/covers` | content + `requireAdmin` | 无 | 无 | 403; 200 `{ covers, auto }` |
| covers.post | POST `/api/covers` | content + `requireAdmin` + `admPerm(req,'look')` 在 body 之前 | JSON 256KB | auto:`covers` | 403 `需要管理员(...)` / `未开放[封面图]操作权限`; 405 `只支持 GET / POST`; 400 解析错误 / `需要 { covers: ["1","01"], auto: true }`; 500 `写入 covers.json 失败: ...`; 200 `{ covers, auto }` |
| thumbcache.post | POST `/api/thumbcache` | content + `requireAdmin` + `admPerm(req,'cache')` 在 body 之前 | JSON 256KB | auto:`thumbcache` | 403 `需要管理员(...)` / `未开放[缓存与清理]操作权限`; 400 解析错误, `路径不合法`, `这个目录不是缓存目录, 不能从这里清`, `scope 只能是 ...`, `这个文件夹不能用:...`, `action 只能是 clear / setDir / prevClear / prevOpen / prevMove / auto / video / browse / engine / format / sharp`(注意该文案没有列出已实现的 `cap`), `capMode 只能是 unlimited / auto / manual`, `source 只能是 thumb / auto / original`, `maxSourceMB 必须是数字`, `engine 只能是 auto / sharp / legacy`, `format 只能是 jpg / webp`, `webp 需要 sharp;...`, `这个路径用不了:...`, `这个路径能加载,但看着不是 sharp(...)`; 409 `正在搬运, 等这一趟结束再操作` / `已经在搬了, 等这一趟结束`; 配置写盘失败经 `sendCfgSaveError` 返回 500; 成功 200 形状随 action 变化. 实际分支 12 个: `clear`, `setDir`, `prevClear`, `prevOpen`, `prevMove`, `auto`, `cap`, `video`, `browse`, `engine`, `format`, `sharp` |
| playcfg.post | POST `/api/playcfg` | content + `requireAdmin` + `admPerm(req,'play')` 在 body 之前 | JSON 256KB | auto:`playcfg` | 403 `需要管理员(...)` / `当前账号没有[视频播放]操作权限, 请联系管理员开放`; 400 解析错误 / `路径不合法` / `这个路径不是文件` / `这个 ffmpeg 跑不起来:...` / `action 只能是 transcoder / probe / ffmpeg`; 配置写盘失败 500; 200 形状随 action(`transcoder`, `probe`, `ffmpeg`) |
| searchcfg.post | POST `/api/searchcfg` | content + `requireAdmin` + `admPerm(req,'search')` 在 body 之前 | JSON 256KB | auto:`searchcfg` | 403 `需要管理员(...)` / `未开放[搜索与索引]操作权限`; 400 解析错误 / `action 只能是 set / defaults / reindex / deleteidx`; 409 `正在扫描/重建索引,等它结束再删(不然扫完又会把文件写回来)`; 写盘失败经 `sendCfgSaveError` 500; 200 形状随 action |
| browseopts.get | GET `/api/browseopts` | content + `requireAdmin` (失败 403 `需要管理员`) | 无 | 无 | 403; 200 `getBrowseOpts()` |
| browseopts.post | POST `/api/browseopts` | content + `requireAdmin` + `admPerm(req,'browseopts')` 在 body 之前 | JSON 256KB | auto:`browseopts` | 403 `需要管理员` / `当前账号没有[隐藏系统文件夹]操作权限, 请联系管理员开放`; 400 解析错误; 200 `setBrowseOpts(body || {})` |
| roots.get | GET `/api/roots` | content + `requireAdmin` | 无 | 无 | 403 `需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)`; 200 `{ folders, overrides }` |
| roots.post | POST `/api/roots` | content + `requireAdmin`; body 解析之后才 `admPerm(req,'roots')` | JSON 256KB, 在权限闸之前 | auto:`roots` | 403 `需要管理员(...)` / `当前账号没有[共享文件夹]操作权限, 请联系管理员开放`; 405 `只支持 GET / POST`; 400 解析错误 / `需要 { folders: [{name,path}] }` / `覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)`; 500 `写入 folders.json 失败: ...`; 200 `{ folders, overrides, reindexing, indexCoversRoots, indexBuilding }` |
| play.cancel | POST `/api/play/cancel` | 仅 content, 无管理员检查; 路径权限由 `resolvePath(rel,user)` 约束 | 无(参数在 query: `rel`, `audio`, `force`, `from`) | 无(未调用 `requireAdmin`, 无 `req.__adm`) | 404 `这个文件不在列表里,或路径越界` / `文件不存在`; 400 `这不是文件` / `这不是视频`; 200 `{ rel, audioIdx, stopped, cancelled, ...playStatus(abs,st,audioIdx,{start:false,force}) }` |
| play.ack | POST `/api/play/ack` | 仅 content | 无(query: `rel`, `audio`, `force`) | 无 | 404 路径/文件; 400 不是文件/不是视频; 200 `{ rel, audioIdx, cleared }`; 内部直接 `playJobs.delete(t.key)` |
| static.index | GET `/`, GET `/index.html` | content | 无 | 无 | 200 HTML(主题注入, `derivedDocs` 正文缓存, ETag/304, gzip); 模板缺失 404 `未找到` |
| static.settings | GET `/settings`, GET `/settings.html` | content | 无 | 无 | 200 派生设置页 HTML; 模板缺失 404 |
| static.favicon | GET `/favicon.ico`, GET `/favicon.svg` | content | 无 | 无 | `serveStatic` 返回 `favicon.svg`, `image/svg+xml`, `private, max-age=3600` |
| static.css | GET `/app.css` | content | 无 | 无 | `serveStatic` `text/css; charset=utf-8`, `no-cache`, ETag/304, gzip |
| static.sputil | GET `/sp-util.js` | content | 无 | 无 | `serveStatic` `text/javascript; charset=utf-8`, `no-cache`, ETag/304, gzip |
| static.cue.mp4 | GET `/cue-preview.mp4` | content | 无 | 无 | `serveRaw` 返回随包预览 MP4, 支持 Range/ETag/304 |
| static.cue.vtt | GET `/cue-preview.vtt` | content | 无 | 无 | `serveRaw` 返回随包预览 VTT |
| stats | GET `/api/stats` (HEAD 同) | content + `requireAdmin` 失败走 `sendAdminDenied` | 无 | 无 | 401/403 管理失败; 405 `只支持 GET`(实际后置方法闸已先挡); 200 运行统计, caches 各 Map/Set size, syncClients, playQueue(调用 `taskRegistry.getPlayWaiting/getPlayActive`), diskFree |
| config | GET `/api/config` | content; `full=1` 时要求 `requireAdmin` | 无 | 无 | `full=1` 且非管理员 403 `需要管理员: 本机页面,托盘令牌,或已登录的远程管理员`; 200 大对象: version, folders(全量/可见), overrides(full), authRequired, configBroken, dataDir, appDirWritable, lanUrls, port, warnings, users(full), userCount, me, admin(remoteEnabled/remotePerms/myPerms), covers, videoThumbs, remux, transcoder, encoders, imageThumbs, thumbs, thumbBg, theme, listLimit, search 状态, queues |
| thumbcache.get | GET `/api/thumbcache` | content; 无强制管理员; `?cfg=1` 与 `?cfg=play` 轻量分支; 完整分支仅 `requireAdmin(req).ok` 时附带 `capCeil/capRatio/capFixed` | 无 | 无 | 无显式错误分支, 异常走外层 500; 200 形状按分支不同; 完整 GET 在发现 `prevDir` 为空且不在搬运时调用 `setThumbCfg` 清登记, 是 GET 的写副作用 |
| searchcfg.get | GET `/api/searchcfg` | content; `?probe=1` 触发 `evProbe()` | 无 | 无 | 探测异常被捕获进 `probeResult`; 200 `{ cfg, defaults, effective, envLocked, envValues, file, probed, status }` |
| browse | GET `/api/browse` | content; 先 `requireAdmin(req)` 仅为挂 `req.__adm`; 放行条件 `requireLocalPage(req) || admPerm(req,'browse')` | 无 | 无 | 403 `当前账号没有[显示服务器磁盘]查看权限, 请联系管理员开放`; 400 `路径不合法` / `需要绝对路径` / `打不开:...`; 200 `{ path, parent, dirs, files, drives, truncated }`; 目录项最多 2000 |
| log | GET `/api/log` | content + `requireAdmin`; 远程还需 `admPerm(req,'log')`; 原文需 `admPerm(req,'logRaw')` | 无 | 无 | 403 `需要管理员才能查看运行日志` / `未开放[运行日志]查看权限`; 400 `src 只能是 out / err`; 500 `读日志失败:...`; 文件缺失 200 `{ missing:true, ... }`; 200 增量 `{ src, file, size, off, next, text, rotated, mtime, more, redacted }`; 远程非原文时 `adminRedactLog` |
| search | GET `/api/search` | content; 无管理员权限项; `scope=dir` 时范围目录需 `canAccess` | 无 | 无 | 越权目录 404 `这个文件夹不在列表里,或路径越界`; 空 `q` 快速 200 空结果; 200 `{ q, what, entries, total, truncated, engine, mode, engineMs, evErr, fellBack, noFallback, indexed, dirs, ready, indexReady, scanning, indexAgeMs, stale, hitLimit, dropped, elapsedMs }`; Everything 失败/超时回退内置索引, 可能 spawn 助手 |
| list | GET `/api/list` | content; 无管理员权限项; 结果按 `rootsFor/canAccess` 过滤 | 无 | 无 | 404 路径/文件夹; 400 `不是文件夹`; 200 列表 + `...playJobsSnapshot()`; ETag/304; 虚拟根与递归分支同样带 jobs; 缓存键含用户, rootsStamp, hideSystem |
| cover | GET `/api/cover` | content | 无 | 无 | 404 路径/文件夹; 400 `这不是文件夹`; 200 `{ rel, cover: cover || null }` |
| thumb | GET `/api/thumb` | content; `w` 夹取 64..1600, 视频固定宽度 | 无 | 无 | 404 路径; 负缓存命中 415 `{ error, fallback:'client' }`; 生成失败 501 `{ error, fallback:'client' }` / 415 `{ error, fallback:'icon' }` / 404 或 500 `缩略图生成失败`; 200 图片流 + `X-Thumb-Engine/X-Thumb-Requested/X-Thumb-Format` |
| dims | GET `/api/dims` | content | 无 | 无 | 404 路径; 415 `不是图片` / `读不出尺寸`; 200 `{ width, height }` |
| probe | GET `/api/probe` | content | 无 | 无 | 404 路径/文件; 400 `这不是文件`; 200 容器/编码/时长信息; 按需调用 `mediaTracks`, `ffprobePath`, `probeVideoDims`, `probeDurationSec` |
| fileinfo | GET `/api/fileinfo` | content | 无 | 无 | 404 路径/文件; 400 `这不是文件`; 200 文件信息 + `direct` 直链 + `plan/lossy/lossKind/tier/stage` + 内嵌/外挂字幕清单; 调用 `probeAudioInfo`, `playPlan`, `playReason`, `probeSubInfo`, `probeExtSubs` |
| file | GET `/file` | content 或有效直链钥匙 `?rel=&k=`(在内容认证前尝试) | 无 | 无 | 404 `这个文件不在列表里,或路径越界`; 200 `serveRaw(abs, download=1)` 支持 Range/ETag/304; 直链钥匙无效则回落到内容认证 |
| play.jobs | GET `/api/play/jobs` | content | 无 | 无 | 200 `{ ...playJobsSnapshot(), now }` |
| play.done | GET `/api/play/done` | content | 无 | 无 | 200 `{ events, now }`; 直接 `playDone.filter(...)` |
| play.status | GET `/api/play/status` | content | 无(query: `rel`, `audio`, `retry`, `force`) | 无 | 404 路径/文件; 400 `这不是文件` / `这不是视频`; 直出 200 `{ ready:true, converting:false, native:true }`; 准入拒绝 200 `{ rel, audioIdx, audios, kind, ...reason, ready:false, converting:false, refused:true, refuseReason, needBytes, capLimit, freeBytes, margin, playBytes }`; 否则 200 `{ rel, audioIdx, audios, ...reason, ...playStatus(...) }`, 可能启动后台任务并写 `playJobs` |
| play.plan | GET `/api/play/plan` | content | 无(query: `rel`, `audio`, `force`) | 无 | 404/400 同上; 直出 200 `{ rel, audioIdx, audios, size, ready:true, converting:false, native:true, ...playQueueInfo() }`; 否则 200 `{ rel, audioIdx, audios, size, kind, ...reason, ...playStatus(start:false,force), ...playQueueInfo() }` |
| subtitle.extract | GET `/api/subtitle` | content | 无(query: `rel`, `track`) | 无 | 404 路径/文件; 400 `这不是文件` / `这不是视频` / `这个文件只有 N 条字幕轨`; 无字幕 200 `{ ready:false, noSub:true, message }`; 图片字幕 200 `{ ready:false, image:true, codec, tracks, message }`; 命中 200 `{ ready:true, bytes, cached:true, codec }`; 无 ffmpeg 200 `{ ready:false, message }`; 取消 200 `{ ready:false, cancelled }`; 无流 200 `{ ready:false, nostream:true, message }`; 其他失败 200 `{ ready:false, message: '抽字幕失败:...' }`; 成功 200 `{ ready:true, bytes, cached, codec, track }` |
| subtitle.ext | GET `/api/subtitle/ext` | content | 无(query: `rel`, `name`) | 无 | `checkExtSub` 错误: 404 路径/文件/字幕不在视频旁边/字幕文件不存在/字幕路径不合法, 400 不是文件/不是视频/字幕文件名不合法/字幕不是一个文件; 成功 200 `{ ready, bytes, cached, kind }` 或失败 200 `{ ready:false, message }` |
| subtitle.ext.file | GET `/api/subtitle/ext/file` | content | 无(query: `rel`, `name`, `download`) | 无 | 同上 `checkExtSub` 错误; 未转好 404 `这条外挂字幕还没转好`; 200 `serveRaw(hit.file, download=1)` |
| subtitle.file | GET `/api/subtitle/file` | content | 无(query: `rel`, `track`, `download`) | 无 | 404 路径/文件/`没有这条字幕轨`/`这条字幕还没抽好`; 400 `这不是视频`; 200 `serveRaw(hit.file, download=1)` |
| play.stream | GET `/api/play` | content | 无(query: `rel`, `audio`, `force`, `retry`, `download`) | 无 | 404 路径/文件; 400 不是文件/不是视频; 取消记录且非 retry 410 `prevRec.cancelled`; 准入拒绝 507/503 结构化 `{ rel, audioIdx, ready:false, converting:false, kind?, refused:true, refuseReason, error, needBytes, capLimit, playBytes }`; 其他失败 501/500 `{ error, ffmpeg:Boolean(ffmpegPath()) }`; 成功 200 流式 `serveRaw(out, download=1)`; 内部创建/清理 `playJobs`, 心跳 30 秒, `ensurePlayable`, `touchPlayCache` |
| fallback | 未匹配 GET/HEAD | content(若未提前返回) | 无 | 无 | 404 `未找到`; 未匹配的非 GET/HEAD 在 2.1 第 13 步 405 `只支持 GET` |

### 2.4 横切错误与审计语义

- `sendError(res, status, msg)` 输出 `{ error: msg }`, 没有 `code` (`9949-9951`). `sendJson` 支持 `opts.etag/req/cache`, 会做 304 与 gzip, 并设置 `Cache-Control` 默认 `no-store` (`9903-9947`). `sendCfgSaveError` 只把带整数 `httpStatus` 的错误转成 `sendError`, 其他错误重新抛出 (`src/config-store.js:65-68`, `server.js:9953-9955`).
- 结构化错误: 管理通道 `sendAdminDenied` 带 `code`; 限速 `code:'wait'`; 登录失败 `code:'login-failed'`; 内容认证 `code:'login-required'`; 排空 `code:'draining'`; 关闭令牌 `code:'local-token-required'`; SSE 上限 `code:'sync-client-limit'`; 其余大多是 `{ error }` 或业务结构(拒绝卡, 字幕 ready:false 等). 统一错误格式时不能删除既有 `error` 字段, 也不能随意改变状态码, 否则前端与既有测试会断.
- 自动审计的 actor 来自 `req.__adm`, 且只在 `requireAdmin` 成功后存在; 因此 `POST /api/users` 等即使返回 400, 只要鉴权通过也会以 `ok:false` 记录. `GET` 路由不写自动审计. `/api/admin/*` 绕过自动钩子, 全部由 handler 显式写 `adminAudit` (challenge/login/logout/kick/audit clear/config), 其中 `/api/admin/sessions` GET 与 `/api/admin/audit` GET 不写审计.
- 当前存在若干兼容性陷阱, 迁移时必须显式建模或登记为契约漂移:
  - `/api/admin/sessions` 与 `/api/admin/audit`(非 DELETE)没有限制 HTTP 方法, POST/PUT 也会进入读取分支; `/api/admin/config` 才有 405.
  - 未知路径的非 GET/HEAD 请求在当前全局后置闸返回 405 `只支持 GET`, 不是 404; 未知 `/api/admin/*` 在通过 `requireAdmin` 后返回 404 `没有这个管理接口`.
  - 鉴权, body 解析, 细粒度权限的先后顺序按路由不同: `covers/thumbcache/playcfg/searchcfg/browseopts` 先权限后读 body; `users/roots/admin/config` 先读 body 再做动作级权限; `admin/challenge` 与 `admin/login` 先读 body 再做 Host/Origin 与限速; `admin/audit` 先 stat 文件再做 `audit` 权限检查, 文件不存在时无权限也可得到 `missing:true`.
  - `/api/thumbcache` 的错误文案与注释称 11 个 action, 实际实现包含 `cap` 共 12 个; GET 完整分支有清空空 `prevDir` 登记的写盘副作用.
  - `play/cancel` 与 `play/ack` 是内容认证的 POST 但未调用 `requireAdmin`, 当前没有管理审计; `DELETE /api/admin/session?user=` 的本机分支没有显式 `adminAudit` 调用, 只在 `dropUserSessions` 内对删除的管理会话写 `session.drop`.

## 3. 可先迁移的简单领域与高风险路径

### 3.1 建议先迁移的简单领域

| 顺序 | 领域/入口 | 理由 | 主要约束 |
| --- | --- | --- | --- |
| A1 | static 7 组路径(`/`, `/settings`, favicon, `/app.css`, `/sp-util.js`, `/cue-preview.mp4/.vtt`) | 无权限项, 无 body, 无审计, 响应由独立函数产生; 迁移只改变路由声明与薄分发 | 仍必须走内容认证门; `serveIndex/serveSettings` 依赖 `derivedDocs`/`readStaticCached`/主题注入; `serveRaw` 的 Range/ETag/304 不能改 |
| A2 | `/api/stats`, `/api/admin/logout`, `/api/admin/sessions` GET, `/api/admin/audit` GET/DELETE | 读/小写路由, 权限模型清晰; 适合先建立路由表, 审计元数据和错误档案; `sessionsView` 修复就在此落地 | `/api/admin/*` 必须排在内容认证前; `/api/admin/audit` 当前 stat 早于权限检查, 需决定是否顺手修正并补测试; `/api/stats` 依赖多个 Map size 与队列计数, 应改为访问器/快照, 不传整个 Map |
| A3 | `/api/login`, `/api/logout`, `/api/sync/events` | 公开认证入口与 SSE, 无管理员权限项; SSE 长连接需要执行器允许 handler 接管响应 | 登录有退避, 用户配置损坏/无账号分支, 失败计数; SSE 有 32 连接上限, 心跳, 关闭帧, 权限复核, 不能套用普通 JSON 错误/超时 |
| A4 | `/api/browseopts`, `/api/covers` | 单一权限项, 读写简单; 可验证自动审计 finish 钩子迁移后的 actor/status/ok 一致性 | `browseopts` POST 权限在 body 前; `covers` POST 权限在 body 前; GET 无自动审计 |
| A5 | `/api/config`, `/api/admin/config` GET, `/api/roots`, `/api/users` | 配置与账号管理核心; 迁移后可直接审查每个字段/动作的权限声明 | `/api/config` 的 full 与普通视图差异大; `/api/admin/config` 三类条件权限与写盘错误语义; `/api/users` 动作分支多且涉及密码哈希与会话撤销; `/api/roots` 写盘+覆盖映射+索引重建, 建议 A5 后段再做 |
| A6 | `/api/search`, `/api/searchcfg` GET/POST | 读搜索与维护配置, 权限项单一(`search`), 但涉及后台索引/Everything | 搜索索引与扫描状态较多; 需把 `searchIdx/searchScan/ev*` 等封装为窄接口, 不把整张 Map 或全局变量注入模块 |

### 3.2 高风险媒体/播放/字幕/缓存路径

| 路径 | 风险点 | 证据/依赖 |
| --- | --- | --- |
| `GET /api/play` | 长连接流式响应 + Range/ETag/304; 取消记录 410; 准入拒绝 507/503; 501/500; 心跳 30 秒; `res.on('close')` 日志; `ensurePlayable` 的 `inFlight`/`playJobs`/`playProg`/`playAbort` 直接操作; `touchPlayCache` 影响 LRU; 失败时 `forgetSubInfo/forgetAudioInfo` | `server.js:12577-12670`; 依赖 `serveRaw`, `playTarget`, `playCacheHit`, `playJobs`, `ensurePlayable`, `playReason`, `admitPlay` |
| `GET /api/play/status` | `playStatus` 默认带副作用(可能启动后台任务); 必须先 `start:false` 再 `admitPlay`; `force` 与普通键双键互查; 取消/失败负缓存 TTL; 排队提示补丁; 响应字段被前端/测试逐项消费 | `server.js:7738-7859`, `12346-12432`; 依赖 `taskRegistry.getPlayWaiting/getPlayActive`, `playJobs/playProg`, `playQueueInfo`, `runningBlocking` |
| `GET /api/play/plan` | 只读计划但调用 `playStatus(start:false)` 与 `playQueueInfo`; 必须不启动任务; `native` 与 `kind` 判据与 status 共用 | `server.js:12440-12471` |
| `POST /api/play/cancel`, `/api/play/ack` | 取消归属与音轨维度; `probeAudioInfo` 可能 ffprobe; `cancelPlayJob` 内部改 `rec` 与 `playAbort`; `playStatus(start:false,force)` 防误起任务; ack 直接 `playJobs.delete`; 与 Q-05 的取消所有权/单飞改造直接交叉 | `server.js:11159-11222`, `src/task-registry.js:192-209` |
| `GET /api/play/jobs`, `/api/play/done` | 直接读 `playJobsSnapshot`, `playDone` 数组; 完成事件上限与 `since` 语义; Q-05 将改为命令接口 | `server.js:12334-12344`; `src/task-registry.js:114-146` |
| `GET /api/subtitle` | 长耗时 ffmpeg; `req.on('close')` 触发 abort; 当前 `subJobs` 全局 Map 与 3 分钟清扫器(Q-05 要移除误杀并改单飞/唯一临时文件); 缓存 meta 路径校验; 多种 200 业务失败形状; 图片字幕判断 | `server.js:8203-8259`, `12476-12529`; `subCachePaths`, `readSubCache`, `extractSubtitle`, `probeSubInfo`, `subToVtt`, `ffmpegPath`, `runChild` |
| `GET /api/subtitle/ext`, `/api/subtitle/ext/file`, `/api/subtitle/file` | `checkExtSub` 的 realpath 子目录约束; `.srt/.vtt` 同步读/正则转换; `.ass/.ssa` 走 ffmpeg 与 `assTmpPaths`; `readSubCache` 只服务 `subs/`; 文件流 `serveRaw`; 与 Q-05 外挂字幕任务/临时文件规则交叉 | `server.js:8096-8174`, `8179-8201`, `12534-12574` |
| `GET /api/thumbcache` 与 `POST /api/thumbcache` | 12 个 action 各自不同依赖与错误; GET 有写配置副作用; `prevJob/prevMove/prevClear` 全局搬运状态; `clearCache` 白名单; `setDir` 路径校验与 prevDir 记账; `sharp/ffmpeg` 同步加载/探测最长 15 秒; `cleanOldThumbs` 调度; 与 Q-05 `prevMove` 互斥所有权 409 改造直接交叉 | `server.js:10532-10885`, `11435-11638`; 依赖 `cache-policy`, `config-store`, `cacheDir/prevSafe/clearCache/prevStatCached/startPrevMove`, `readCapState`, `imageThumbsInfo/ffmpegPath` |
| `GET /api/list`, `/api/cover`, `/api/thumb`, `/api/dims`, `/api/probe`, `/api/fileinfo`, `/file` | 路径权限过滤, 列表缓存键(用户/rootsStamp/hideSystem), ETag/304, jobs 注入; 缩略图负缓存与引擎回退; 同步容器解析与 ffprobe 探测; `fileinfo` 直链签名与多路探针; `/file` Range/活动 MIME(与 Q-04 相关) | `server.js:12000-12329`; 依赖 `resolvePath/canAccess/rootsFor`, `listCache*`, `coverCached`, `ensureThumb`, `thumbFailed/thumbFailReason`, `probe*`, `playPlan/playReason`, `serveRaw`, `fileToken` |
| `GET /api/log`, `/api/search` | `/api/log` 增量字节偏移与脱敏; `/api/search` Everything 子进程/冷却/内置索引回退与 `searchIdx.delete` 副作用; 状态对象多 | `server.js:11806-11998` |

### 3.3 为什么简单领域先迁移

- 简单领域没有子进程, 长连接, 多张任务 Map 或复杂写盘事务, 适合先建立并验证声明式路由表, 统一执行器, 错误档案和审计元数据. `[推断]`
- `sessionsView` 修复属于权限语义变化, 应尽早与路由表一起落地, 但必须先补按账号允许/拒绝测试, 并同步修改当前契约中把旁路写成事实的段落. `[读码]`
- 播放/字幕/缓存的 handler 即使先迁入声明式表, 也应只做薄委托到服务端口, 业务状态机等 Q-05 完成后再搬, 避免把竞态一起搬进新模块导致 Q-05 与 Q-06 双向 diff. `[推断]`

## 4. `sessionsView` 权限旁路核对

当前代码 (`server.js:2842-2848`):

```js
if (p === '/api/admin/sessions') {
  const seeAll = who.viaLocal || getAdminCfg().remotePerms.sessionsView === true;
  const all = listAdminSessions({ seeAll, selfHash: who.session ? who.session.sidHash : '' });
  return sendJson(res, 200, { sessions: all });
}
```

统一权限函数 `admPerm(req, key)` (`server.js:2674-2684`) 的规则: `req.__adm.ok === true` 且 `viaLocal` 时恒真; 否则取 `lookupUserPerms(cfg.userPerms, adm.user) || cfg.remotePerms`, 再判断 `[key] === true`. `sessionsView` 当前直接读全局 `remotePerms.sessionsView`, 不读按账号 `userPerms`, 也不经过 `admPerm`. `[读码]`

| 场景 | 当前行为 | `admPerm(req,'sessionsView')` 期望行为 |
| --- | --- | --- |
| 本机请求 `viaLocal:true` | 全量名单 | 全量名单(不变) |
| 远程管理员无个人清单, 全局 `sessionsView:false` | 只看自己 | 只看自己(不变) |
| 远程管理员无个人清单, 全局 `sessionsView:true` | 全量名单 | 全量名单(不变) |
| 远程管理员个人清单 `sessionsView:true`, 全局 `false` | 只看自己(忽略个人授权, 功能缺陷) | 全量名单(修复) |
| 远程管理员个人清单 `sessionsView:false`, 全局 `true` | 全量名单(忽略个人拒绝, 权限泄漏) | 只看自己(修复) |

证据与影响:
- `docs/current/ARCHITECTURE.md:66,73,90` 与 `README.md` 远程管理员段已经把该旁路写成当前行为; T-20261216-23 的 `verdict-r2.md` O3 也记录前端权限面板把它当普通按账号项. Q-06 修改代码后必须同步更新 ARCHITECTURE 4.1 表, README 远程管理员说明, 并在 `docs/current/CONFLICTS.md` 追加/关闭对应冲突记录. `[文档]`
- 既有 `test/admsec.mjs:735-741` 只测试全局开关: 关闭只看自己, 全局打开看全部. `test/admsec.mjs:974-977` 只断言按账号配置 `sessionsView:true` 能存进 `userPerms`, 未断言该账号实际看到全量. 修复后这些断言仍应通过, 但必须新增按账号允许/拒绝的对照测试. `[读码]`
- 修复本身只有一行级别: 把 `getAdminCfg().remotePerms.sessionsView === true` 改为 `admPerm(req, 'sessionsView')`; 注意此时 `requireAdmin` 已先调用并写入 `req.__adm`, 本机仍由 `admPerm` 首行放行. `[读码]`
- 同类观察: `/api/admin/audit` 的 `admPerm(req,'audit')` 排在 `fsp.stat(ADMIN_AUDIT_FILE)` 之后, 文件不存在时无 `audit` 权限的远程管理员也能拿到 `missing:true`; 建议在 Q-06 简单领域迁移时决定是否把权限检查移到 stat 之前, 并补权限对照测试, 同时记录行为变化. `[读码]`

## 5. `src/` 五模块依赖与导出

| 模块 | 行/字节 | `require` | 工厂依赖(注入) | 模块导出 | 实例导出/能力 |
| --- | --- | --- | --- | --- | --- |
| `src/config-store.js` | 73 行 / 3,068 B | `fs` (可被 `fsImpl` 覆盖) | `{ fsImpl, onWritten, log }` | `{ createConfigStore }` | `{ writeFileAtomic, persistCfgOrThrow, sendCfgSaveError }`; 原子写 `.tmp` + rename, 失败清 `.tmp` 并抛, 写后广播回调失败只记日志 |
| `src/session-store.js` | 369 行 / 15,303 B | `crypto` | `{ ipOf, uaOf, cookieOf, findUser, roleOf, isAdminRole, keyEpochOf, adminCfg, audit, log, diag, now?, timers? }` | `{ createSessionStore }` | 常量 `ADMIN_SESSION_MAX/PER_USER`, `ADMIN_CHALLENGE_TTL/MAX`, `CONTENT_SESSION_MAX`, `CONTENT_IDLE_MS`, `CONTENT_MAX_MS`, `CONTENT_COOKIE`, `ADMIN_SID_PUB`, `SID_PUB_RE`; 方法 `contentCookie, contentSweep, createContentSession, contentSessionFrom, dropContentSession, dropContentSessionsFor, adminSweep, dropUserSessions, sessPub, findSessionByPub, createAdminSession, adminSessionFrom, peekAdminSession, removeAdminSession, listAdminSessions, dropAdminSessions, clearAdminSessions, addChallenge, getChallenge, deleteChallenge, stopTimers` |
| `src/cache-policy.js` | 257 行 / 13,737 B | `fs/promises` (可被 `fsp` 覆盖) | `{ getThumbCfg, cacheFreeBytes, eachCacheFile, log, invalidateCacheStat, fsp?, playCacheMax?, fmtBytes?, playRe? }` | `{ createCachePolicy, CAP_MODES, DEFAULT_CAP_MODE, DEFAULT_CAP_CEIL_GB, DEFAULT_CAP_RATIO, DEFAULT_CAP_FIXED_GB, CAP_FLOOR_GB, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, CAP_FIXED_MIN_GB, CAP_RATIO_MIN, CAP_RATIO_MAX, GB, DEFAULT_PLAY_RE }` | 常量同上 + `PLAY_CACHE_MAX`; 方法 `effectiveCapMode, effectiveCapLimit, planTrim, applyTrim, admitPlay, trimPlayCache, playAdmissionError`; 只做策略计算/清理计划/准入, 不持有队列 |
| `src/task-registry.js` | 235 行 / 11,698 B | `path` | `{ log, playTarget, toRel, genConcurrency, playConcurrency }` | `{ createTaskRegistry, GEN_QUEUE_MAX, PLAY_QUEUE_MAX, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, PLAY_DONE_MAX }` | 常量 + 方法 `withGenSlot, withPlaySlot, playQueueInfo, runningBlocking, findPlayJob, cancelPlayJob, notePlayDone, playJobsSnapshot, countActiveConversions, getGenActive, getGenWaiting, getPlayActive, getPlayWaiting, queueCounts`; **另返回六份可变容器 `inFlight, playJobs, playProg, playLoss, playDone, playAbort`** |
| `src/server-lifecycle.js` | 102 行 / 5,133 B | 无 | `{ log, diag, getServer, getSyncClients, closeSyncClient, getPlayAborts, onBeforeExit?, exit?, drainMaxMs? }` | `{ createServerLifecycle }` | `{ DRAIN_MAX_MS, isDraining, beginShutdown }`; 顺序: SSE 收尾 -> abort `playAbort` 中的 ffmpeg -> `server.close` -> `closeIdleConnections` -> 硬上限 `closeAllConnections` + `finish('timeout')`; 退出前回调清理半成品 |

接线位置:
- `server.js:35-45` require 五个模块并创建 `configStore`; `server.js:2387-2408` 创建 `sessionStore` 并解构; `server.js:4936-4959` 创建 `cachePolicy` 与 `taskRegistry` 并解构; `server.js:13066-13084` 创建 `lifecycle` 并解构. `[读码]`
- `configStore` 的 `writeFileAtomic/persistCfgOrThrow/sendCfgSaveError` 在 `server.js:939-941, 3651-3653, 9953-9955` 保留同名薄转发. `[读码]`
- 观察: `ARCHITECTURE.md` 第 3 节写 `cache-policy.js` 为 13,190 字节, 当前实际 13,737 字节; `task-registry` 段仍描述六份容器以同一引用解构, 这是 Q-06/Q-05 要改变的现状. `[实测]` `[文档]`

## 6. `task-registry` 可变 Map 暴露与 Q-05 共享接口

### 6.1 当前暴露与 `server.js` 直接使用点

`src/task-registry.js:227-232` 返回对象包含 `inFlight, playJobs, playProg, playLoss, playDone, playAbort`. `server.js:4955-4959` 直接解构; 关键直接使用点 `[读码]`:

| 容器 | 类型 | `server.js` 使用点(行号) | 用途 |
| --- | --- | --- | --- |
| `inFlight` | Map | `6977, 7025, 7027`; `7696, 7710, 7714`; `7761`; `11279` | 缩略图与转封装共享在途 Promise; `ensureThumb`/`ensurePlayable` 读写删; `playStatus` 判断取消后是否仍在收尾; `/api/stats` 读 size |
| `playJobs` | Map | `7751, 7767, 7783, 7792, 7828, 7834, 7845`; `11217`; `11277`; `12607, 12613, 12614, 12617, 12656` | 任务登记/删除/取消与失败负缓存; `/api/play/ack` 直接 delete; `/api/play` 直接 get/has/set/delete; `/api/stats` size |
| `playProg` | Map | `7708, 7711`; `7795, 7811, 7852`; `11179`; `11278` | 进度回调写入与 finally 删除; 状态/取消读取; `/api/stats` size |
| `playLoss` | Map | `7640, 7643`; `7745`; `12279` | 产物档位/有损记录, FIFO 淘汰; 状态与 fileinfo 查询 |
| `playDone` | 数组 | `12342`; 另由 `notePlayDone` 内部写入 | `/api/play/done` 直接 filter 返回完成事件 |
| `playAbort` | Map | `7707, 7712`; `13072` | 当前子进程句柄登记/清理; 传给 `lifecycle.getPlayAborts` 做关闭 abort |

此外, `server.js` 与模块内部仍直接改 `rec` 字段(如 `rec.error`, `rec.cancelled`, `rec.lastSeen`, `rec.failedAt`), `cancelPlayJob` 内部也直接写 `rec` 与 `tok.cancelled`. 这说明当前 `task-registry` 只是状态容器 + 若干辅助函数, 不是唯一状态所有者; 并发预占, 取消归属, 状态写回, 关闭登记仍分散在 `server.js` 与模块中. `[读码]`

### 6.2 与 Q-05 的共享边界

`docs/work/T-20261218-11/analysis.md:357-367` 记录 Q-05 的分析建议 `[文档]` `[设计]`:

1. Q-05 交付 `src/task-registry.js` 稳定命令接口, 快照结构和关闭接口; 不再导出可变 Map/数组. Q-06 只通过 `start/cancel/get/snapshot/queueInfo/counts/noteDone/noteLoss/shutdown/stats` 使用注册表, 不读写内部容器.
2. Q-05 负责注册表, 队列, 取消, 临时文件, 原子提交与关闭注册表, 以及 `server.js` 中现有调用点的适配; Q-06 负责声明式路由与把 `ensurePlayable`/`convertPlayable`/字幕业务迁入领域服务. 两者不得同时写 `src/task-registry.js` 或 `server.js`, 必须由 lead 串行排定.
3. 为 Q-06 保留兼容入口: `server.js` 的 `notePlayDone`/`playJobsSnapshot` 薄转发暂留(`test/dpcheck.mjs` 有文本钉子), Q-06 可在迁移测试后更新钉子; 路由响应字段, 状态码, 错误文案保持兼容, 新 `code` 字段只增不改旧字段.
4. Q-05 实施完成后把公开接口签名, 快照字段, 关闭钩子写入任务包 `report.md` 或当前架构契约; Q-06 需要额外查询(例如子进程统计)先与 lead 协调一次实现, 不重复造第二套注册表.
5. 风险: Q-06 迁移播放/字幕服务时若仍调用旧 `inFlight`/`playJobs` Map, 会绕过命令接口并破坏单飞; Q-05 需清零旧调用点, 并在测试中直接 require 真实模块验证无 Map 导出.

Q-06 的衔接方案:
- 在 `src/services/play-service.js` 和 `src/services/subtitle-service.js` 中定义窄端口 `jobs` (或分 `playJobs`/`subtitleJobs`), 只暴露命令方法; 具体实现由 Q-05 的 `task-registry` 实例在装配处注入. 服务模块不 import `server.js`, 不接收整个 `taskRegistry` 对象中的 Map, 不接收 `playAbort` Map.
- 播放键计算 `playTarget` 当前在 `server.js:7100-7115`, 同时被 `task-registry` 注入和路由/服务使用. 为避免 Q-06 与 Q-05 循环依赖, 建议在步骤 4 把纯键计算提取为 `src/media/play-key.js`(或等价纯模块), 依赖 `crypto/path`, 由装配处注入 `cacheDir/PLAY_CACHE_SUB/playFingerprint`; `task-registry` 与 `play-service` 共用同一实现, 保证 key/out/shard 口径唯一.
- 字幕任务同样由 Q-05 注册表管理单飞, 取消, 唯一临时文件, 原子发布与关闭登记; `subtitle-service` 只负责 ffmpeg 参数, 缓存路径与 meta 校验, VTT/ASS 转换和结果映射. Q-06 不自行实现第二套 `subJobs` Map 或 3 分钟清扫器.
- 若 Q-05 的最终方法名/签名与上述建议不同, 以 Q-05 落地后的 `report.md` 和当前源码为准; Q-06 的端口适配层只做一次映射, 不在路由或领域模块里散落调用. `[推断]`
- Q-05 交付前, Q-06 的简单领域和路由表工作可以独立推进; 步骤 4(播放/字幕服务迁移)必须等 Q-05 命令接口与不变量(同步预占, 单飞, 取消归属, 关闭注册表)落地后再动, 否则会把旧的竞态代码原样搬进新模块. `[推断]`

## 7. 声明式路由表与统一执行器设计

### 7.1 路由描述符

建议新增 `src/http/route-table.js` (或 `src/routes/*.routes.js` 汇总) 与 `src/http/executor.js`, 路由表是纯数据, 处理函数放在领域模块. 描述符字段建议:

```js
{
  id: 'admin.sessions.list',
  channel: 'admin',                 // 'admin' 先于内容认证分发; 'content' 走内容认证管线
  method: 'GET',                    // 只写真实方法; HEAD 由执行器按路由 head 策略处理
  path: '/api/admin/sessions',      // 精确路径; 需要前缀时显式 prefix: '/api/admin/'
  auth: 'admin',                    // 'public' | 'content' | 'admin' | 'localToken'
  requireAdmin: false,              // content 通道内是否再要求 requireAdmin
  perm: {                           // 没有权限项写 null
    keys: ['sessionsView'],         // 本路由可能检查的全部 ADMIN_PERM_DEFAULTS key, 供静态审查
    check: 'admPerm',               // 'admPerm' 或领域策略名, 默认对每个适用 key 调 admPerm
    phase: 'beforeBody'             // 'beforeBody' | 'afterBody' | 'inHandler'
  },
  body: null,                       // 或 { type:'json', limit: 262144, phase:'afterPerm'|'beforePerm'|'beforeAuth', errorProfile:'raw'|'login' }
  audit: { mode: 'handler', actions: ['admin.logout'] }, // 'none' | {mode:'auto', action:'users'} | {mode:'handler', actions:[...]}
  errors: 'adminDenied',            // 'json' | 'adminDenied' | 'cfgSave' | 'structured' | 'none'
  response: 'json',                 // 'json' | 'json-etag' | 'static' | 'raw' | 'html' | 'sse'
  handler: 'admin.sessions.list'    // 领域 handler 注册名, 由装配处注入
}
```

关键约束:
- `perm.keys` 必须覆盖 handler 内实际可能调用的 `admPerm` 项; 可用静态测试扫描 `src/` 中 `admPerm(req, '...')` 字面量并与路由表 keys 对账, 防止声明漏项. 条件权限策略(如 `users.write`, `admin.config`, `admin.session.kick`, `log.read`)在路由表中声明全部相关 key 和策略名, 策略实现放在领域模块或 `src/http/policies.js`, 接收 `ctx` 并只调用注入的 `admPerm`.
- `sessionsView` 路由声明为 `perm: { keys:['sessionsView'], check:'admPerm', phase:'beforeBody' }`, 执行器在 `requireAdmin` 成功后调用 `admPerm(req,'sessionsView')`; 本机仍由 `admPerm` 放行.
- `authFail` 档案: `/api/admin/*` 与 `/api/sync/events`, `/api/stats` 使用 `adminDenied`(401/403 带 code); `/api/users`, `/api/covers`, `/api/thumbcache`, `/api/playcfg`, `/api/searchcfg`, `/api/browseopts`, `/api/roots`, `/api/log`, `/api/browse` 使用当前 `sendError` 403 文案; `/api/config?full=1` 使用当前 403 文案; `/api/login` 的 body 错误使用 `login` 档案映射为 `请求格式不正确`. 统一错误格式的最终目标可以是 `{ error, code? }`, 但迁移阶段保留原状态码与原 `error` 文案, `code` 只增不改.
- `audit` 声明: `auto` 仅用于当前挂 finish 钩子的 POST/DELETE(users/covers/thumbcache/playcfg/searchcfg/browseopts/roots), 记录 `action = p.slice(5)`, `status`, `ok = statusCode < 400`, actor 来自 `req.__adm`; `handler` 用于 admin 路由的显式详细审计; `none` 用于登录/登出/关闭/同步/播放取消/播放确认等当前无审计入口. `audit` 为 `auto` 时由执行器在进入 handler 前挂 `res.on('finish')`, 保持响应结束时记录语义.
- `body.phase` 必须保留当前顺序差异: `admin/challenge`, `admin/login`, `api/login` 解析在 Host/Origin/限速之前; `users`, `roots`, `admin/config` 解析在条件权限之前; `covers`, `thumbcache`, `playcfg`, `searchcfg`, `browseopts` 解析在权限之后. 所有 JSON body 上限声明为 `256 * 1024`; 错误状态当前都是 400, 不改成 413, 除非另立契约变更.
- `response` 类型防止执行器误把二进制/流式响应 JSON 化: 静态页/文件, `serveRaw` Range, SSE, 304, 大目录 gzip/ETag 都由对应 handler 或响应适配器处理; 执行器只负责统一管线, 不重写 `serveRaw`/`serveStatic`/`sendJson`.
- 路由表应包含显式的 fallback 元数据: admin 通道未知路径 -> 404 `没有这个管理接口`; content 通道未知 GET -> 404 `未找到`; content 通道未知非 GET/HEAD -> 当前 405 `只支持 GET`(legacy quirk, 是否在步骤 5 规范化为 404/405 需单独决策并同步测试与契约).

### 7.2 执行器管线

建议 `createHttpExecutor({ lifecycle, hooks, auth, perms, body, audit, errors, router })` 按下列顺序执行:

1. `isDraining()` -> 503 + `Connection: close` + `code:'draining'`.
2. URL 解析与 `decodeURIComponent` -> 400 `请求路径不合法`; `noteReqStat(p)`.
3. 预路由刷新 `getRoots(); getUsers()`(通过注入的 `beforeRoute` 钩子), 保持配置损坏状态先更新.
4. 按 channel 分发: `/api/admin/` 前缀先匹配 admin 表; 其余匹配 content 表(含 public 路由).
5. 路由匹配: 路径 + method; 已知路径方法不符按路由 `methodNotAllowed` 或全局 legacy 规则返回 405; 未匹配按 fallback.
6. 安装 `audit.mode === 'auto'` 的 finish 钩子(在鉴权前挂, 实际写记录仍要求 `req.__adm.ok`).
7. 认证: `public` 跳过; `content` 执行 `/file` 直链钥匙尝试, 远程管理会话, `checkAuth`, 失败走对应 401/403/429/503; `admin` 执行 `requireAdmin`, 失败按 `adminDenied` 档案; `localToken` 只给 shutdown; `localPage` 或 `perm` 中的 `requireLocalPage || admPerm` 由策略处理.
8. body 解析: 按 `body.phase` 在权限前/后执行; 解析失败按 `body.errorProfile` 映射 400; 超大/非法 JSON/中断的现有文案保持.
9. 权限: `perm.keys` 为单一 key 时直接 `admPerm`; 条件策略调用领域策略函数; 失败按路由错误档案 403.
10. 调用 handler: handler 接收窄上下文 `ctx = { req, res, url, query, pathname, params, body, user, admin, perm, services, log, diag }`; 返回/自行写响应; handler 内部显式审计用注入的 `audit` 函数.
11. 错误映射: handler 抛错时, 若 `e.httpStatus` 为整数(配置写盘等)按 `errors` 档案映射; 未预期错误记日志并 500 `服务器内部错误`; 已发头则销毁连接; 保持外层 `handle().catch` 的最终兜底.
12. 响应收尾: 保持 `res.on('finish')` 请求日志, 异常计数衰减, 2xx/3xx 成功计数.

执行器本身不 require 任何业务模块, 只依赖注入的窄函数; 业务模块不访问 `req.__adm` 之外的私有全局, 需要当前管理员身份时使用 `ctx.admin`.

## 8. 领域模块边界与窄依赖

建议目录(全部 CommonJS, 零第三方依赖, 可按需合并小文件):

```text
src/
  http/
    route-table.js        # 汇总路由描述符, 纯数据
    executor.js           # 统一管线: method/auth/perm/body/error/audit/fallback
    policies.js           # 条件权限策略: users.write, admin.config, admin.session.kick, log.read 等
    responses.js          # 对 sendJson/sendError/sendAdminDenied/sendCfgSaveError 的窄适配
  routes/
    static.routes.js
    auth.routes.js
    admin.routes.js
    config.routes.js
    users-roots.routes.js
    search.routes.js
    cache.routes.js
    media.routes.js
    play.routes.js
    subtitle.routes.js
  domains/
    static.js             # 静态页/样式/预览素材分发
    auth.js               # 内容登录/登出, 管理挑战/登录/登出
    admin.js              # 会话名单/踢人, 审计读写, 管理配置
    config.js             # /api/config, /api/browseopts
    users-roots.js        # /api/users, /api/roots, /api/covers
    search.js             # /api/search, /api/searchcfg
    cache.js              # /api/thumbcache GET/POST 与 action 分派
    media.js              # /api/list, cover, thumb, dims, probe, fileinfo, /file
  services/
    play-service.js       # ensurePlayable, convertPlayable, playStatus, playPlan, 取消/确认/快照
    subtitle-service.js   # 内嵌/外挂字幕提取, 缓存 meta, VTT/ASS 转换, 取消
    media-probe.js        # 可选: probeFile/mediaTracks/probeAudioInfo 等纯媒体探针
  media/
    play-key.js           # 可选: playTarget/playFingerprint 等纯键计算
```

边界与依赖表:

| 模块 | 负责路由/能力 | 窄依赖(示例) | 不接收/不依赖 |
| --- | --- | --- | --- |
| `http/executor.js` | 管线, 方法, 认证, 权限, body, 审计钩子, 错误映射, fallback | `isDraining`, `noteReqStat`, `getRoots/getUsers`, `requireAdmin`, `admPerm`, `checkAuth`, `fileTokenOk`, `readJsonBody`, `sendError/sendJson/sendAdminDenied`, `adminAudit`, `clientIp`, `log/diag` | 不 require 领域模块; 不直接读业务 Map; 不写死路由清单 |
| `domains/static.js` | 7 组静态/预览路径 | `publicDir`, `serveIndex`, `serveSettings`, `serveStatic`, `serveRaw` | 不接触业务配置与权限状态 |
| `domains/auth.js` | `/api/login`, `/api/logout`, `/api/admin/challenge`, `/api/admin/login`, `/api/admin/logout`, `/api/sync/events` 可拆 SSE | `verifyUser/findUser`, `createContentSession/contentCookie/dropContentSession`, `adminChallenge/adminLoginVerify`, `createAdminSession/removeAdminSession`, `adminWaitMs/noteAdminFail/clearAdminFail`, `isAdminHostAllowed/isAdminOriginOk`, `getAdminCfg`, `adminAudit`, `log`, SSE 客户端注册/广播 | 不接收整个 `sessionStore` Map; 通过会话命令接口 |
| `domains/admin.js` | `/api/admin/sessions`, `/api/admin/session`, `/api/admin/audit` GET/DELETE, `/api/admin/config` GET/POST | `listAdminSessions/findSessionByPub/removeAdminSession/dropAdminSessions/dropContentSessionsFor`, `getAdminCfg/writeAdminCfg/normAdminPerms/permListDelta/adminCfgDiff`, `lookupUserPerms`, `fsp.stat/open/truncate`, `auditFmt`, `clampInt`, `adminAudit`, `getUsers/readUsersFile` | 不直接读会话 Map; 条件权限只经注入的 `admPerm`/策略 |
| `domains/config.js` | `/api/config`, `/api/browseopts` | `getRoots/rootsFor/getOverrides/getCovers/getUsers/publicUsers`, `getAdminCfg`, `lookupUserPerms`, `getThumbCfg`, `ffmpegPath/ffmpegEncoderStatus/imageThumbsInfo/thumbBrowseInfo`, `searchCfgEffective/searchEngineMode/searchIdxLoaded/searchScan/searchLast/indexStat/rootsCoveredByIndex/evStatus`, `getBrowseOpts/setBrowseOpts`, `DATA_DIR/APP_DIR_WRITABLE/APP_VERSION/PORT`, `lanUrls` | 不接收整份 server 状态; 只接收 getter/视图函数 |
| `domains/users-roots.js` | `/api/users`, `/api/roots`, `/api/covers` | `getUsers/findUser/makeUserRecord/writeUsersFile/reloadUsers/publicUsers`, `authCache.clear`, `dropUserSessions`, `getRoots/getOverrides/normalizeRoots/normalizeOverrides/validOverrideKey/writeRootsFile/scheduleSearchRebuild/rootsCoveredByIndex`, `getCovers/normalizeCovers/writeCoversFile`, `writeAdminCfg`, `log` | 不直接改 `users/roots/covers` 全局; 通过命令函数; 不在模块内保留独立副本 |
| `domains/search.js` | `/api/search`, `/api/searchcfg` GET/POST | `searchIndexed/searchViaEverything/searchIdx/searchScan/searchLast/ev*`, `searchEngineMode/searchCfgEffective/searchReady/searchIdxFresh`, `getSearchCfg/setSearchCfg/applySearchCfgChange/reindexSearch/deleteSearchIdx`, `SEARCH_CFG_DEFAULT/SEARCH_ENV/SEARCH_IDX_FILE`, `rootsCoveredByIndex`, `broadcastInvalidate`, `log` | 不接收整个 `searchIdx` Map; 只通过查询/变更命令 |
| `domains/cache.js` | `/api/thumbcache` GET/POST 与 12 个 action | `getThumbCfg/setThumbCfg`, `cacheDir/prevSafe/clearCache/CLEAR_SCOPES/cacheStatCached/prevStatCached/cacheFreeBytes`, `readCapState/effectiveCap*`, `prevJob` 只读快照, `startPrevMove/collectPrevFiles/prevCopyBytes`, `imageThumbsInfo/resetSharp/loadSharpFrom/ffmpegPath/resetFfmpeg`, `cleanOldThumbs`, `broadcastInvalidate`, `indexStat`, `fsp/spawn/isLocalPageRequest`, `log` | 不接收整个 `thumbCfg` 可变对象; 不直接改 `prevJob`; 与 Q-05 的搬运所有权接口对齐 |
| `domains/media.js` | `/api/list`, `/api/cover`, `/api/thumb`, `/api/dims`, `/api/probe`, `/api/fileinfo`, `/file` | `resolvePath/canAccess/rootsFor/toRel/kindOf`, `listRoots/listSingle/listRecursive/listCache*`, `coverCached`, `ensureThumb/thumbFailed/thumbFailReason`, `readImageSizeCached`, `probeFile/mediaTracks/probeAudioInfo/probeSubInfo/probeExtSubs/ffprobePath/probeVideoDims/probeDurationSec`, `playPlan/playReason/playTarget/playCacheHit/playLoss` 查询, `fileToken`, `serveRaw`, `log` | 不接收整个媒体缓存 Map; 媒体探针可进一步下沉到 `media-probe.js` |
| `services/play-service.js` | `ensurePlayable`, `convertPlayable`, `playStatus`, `playPlan`, 取消/确认/快照, `/api/play*` 领域逻辑 | `jobs` 端口(Q-05 命令接口: 预占/查询/进度/取消/完成/失败/关闭), `policy`(`effectiveCapLimit/planTrim/trimPlayCache/admitPlay/playAdmissionError`), `media`(`ffmpegPath/ffprobePath/probeAudioInfo/playReason/mediaTracks/rawPlayable/playCacheHit/touchPlayCache`), `fsio`(`fsp` 必要子集), `paths`(`cacheDir/PLAY_CACHE_SUB/playTarget`), `child`(`runChild`), `log/diag/now/fmtBytes`, `config`(`getThumbCfg`) | 不接触 HTTP `req/res`; 不读写 `inFlight/playJobs/playProg/playLoss/playDone/playAbort`; 不读 `server.js` 全局; 取消信号/断开由路由层转成服务参数 |
| `services/subtitle-service.js` | 内嵌/外挂字幕提取, 缓存 meta, VTT/ASS 转换, 取消/结果 | `jobs` 端口(Q-05 字幕任务/单飞/唯一临时文件/原子发布/关闭), `fsio`, `paths`(`subCacheDir/subCachePaths/extSubCachePaths`), `media`(`probeSubInfo/probeExtSubs/kindOf/resolvePath/subToVtt/readTextSmart/srtToVtt/vttNormalize`), `child`(`runChild/ffmpegPath`), `cache`(`readSubCache/writeFileAtomic`), `log/now` | 不接触 HTTP `req/res`; 不保留 `subJobs` Map 或 3 分钟清扫器; 不直接读全局 `assTmpPaths`(由 Q-05 关闭登记表管理) |

模块约束:
- 所有模块 `module.exports = { createXxx }`, 创建时校验必需依赖类型(沿用现有 `config-store`/`session-store`/`task-registry` 风格), 测试可直接 require 真实模块并注入桩, 不需要正则切片或 vm 重建实现.
- 禁止 `require('../server')`, 禁止读取 `process.env`(环境解析留在装配层), 禁止 `process.exit`, 禁止模块级可变业务状态; 状态所有权归装配层或 Q-05 注册表, 模块只做计算/转换.
- 不向模块注入"整份 server 状态"或"大量 Map"; 只注入函数/窄端口. 对只读快照类需求(例如 `/api/stats` 的 cache size), 提供 `getStats()` 或显式快照命令, 不暴露 Map 本体.
- 路由 handler 统一签名为 `(ctx) => Promise<Result|void>`, `ctx` 只含当前请求数据和注入的领域服务; 领域服务不感知 HTTP 方法/头/状态码, 路由层负责参数提取与响应映射.
- 共享的纯键/纯解析逻辑(如 `playTarget`, `playFingerprint`, 媒体扩展名/编码表, VTT 规范化)放入无状态纯模块, 避免 server 与 service 重复实现.

## 9. 分步迁移顺序与验收门

与计划五步对应, 并标注对 Q-05/其他 Q 任务的依赖:

### 步骤 1: 路由表与统一执行器

- 新增 `src/http/route-table.js`, `src/http/executor.js`, `src/http/policies.js`, `src/http/responses.js`; 路由表先覆盖全部现有入口的元数据(可暂时 handler 指向 server.js 现有实现或薄包装), 执行器接入 `handle()` 与 `handleAdminApi()` 的分发.
- 先保持现有响应, 状态码, 错误文案, 审计动作, body 顺序不变; 用契约测试逐路由对照迁移前行为.
- 交付: 路由清单可由表直接审查; 执行器单元测试覆盖 method/auth/perm/body/audit/error/fallback; `node --check server.js`; 相关安全/管理/设置/缓存/媒体/播放/字幕测试通过.
- 此步不依赖 Q-05; 但写 `server.js` 需 lead 排定写锁, 避开其他 Q 任务并行写.

### 步骤 2: 迁移简单领域并修复 `sessionsView`

- 迁移 A1-A4 领域: static, stats, admin logout/sessions/audit, 内容登录/登出, sync events, browseopts, covers; 视风险纳入 config 读与 admin config GET.
- 修复 `sessionsView`: `seeAll = admPerm(req,'sessionsView')`; 新增按账号允许/拒绝对照测试; 更新 `ARCHITECTURE.md` 4.1, `README.md`, `CONFLICTS.md` 中旁路说明; 评估 `/api/admin/audit` 权限检查提前到 stat 之前并补测试.
- 每个领域模块 `src/domains/*.js` 直接 require 真实模块测试; 删除对应 server 内联分支前先确认新路由接管且旧行为测试通过.
- 交付: `sessionsView` 按账号覆盖生效; 路由表/模块测试; 既有 `admsec`, `admcheck`, `admui`, `admcheck` 等通过; 文档同步.

### 步骤 3: 迁移媒体/搜索/缓存/播放/字幕路由

- 迁移 `domains/config.js`, `users-roots.js`, `search.js`, `cache.js`, `media.js`; 为 play/subtitle 路由建立 `routes/play.routes.js`, `routes/subtitle.routes.js` 并由 `services/play-service.js`/`subtitle-service.js` 门面处理(门面内部可暂时委托现有函数, 但接口固定).
- 先迁移读路由与中等风险写路由, 再迁移 `thumbcache`, `media`, `play`, `subtitle`; 每迁一组即跑对应既有套件: `statscheck`, `cachecheck`, `capcheck`, `trimplan`, `admit`, `refusecard`, `playcancel`, `transcodecheck`, `setcheck`, `logboundcheck`, `gzipcheck`, `docacheck`, `shlex` 等(具体以 `test/runall.mjs` 为准).
- 注意: 播放/字幕路由迁移时不得改变 `playStatus` 副作用, `admitPlay` 调用顺序, 响应 spread 字段, 字幕 200 业务失败形状; 不提前搬 `ensurePlayable/convertPlayable/subtitle` 实现, 等 Q-05 不变量落地.
- 交付: `handle()` 中不再有领域实现分支, 只保留装配/分发; 路由清单迁移前后对照表; 端到端契约测试覆盖主要路由.

### 步骤 4: 播放/字幕业务迁入独立服务并复用 Q-05

- 前置: Q-05 步骤 1-4 完成并交付稳定命令接口(`start/claim`, `attach`, `complete/fail/cancel`, `get/find`, `snapshot`, `queueInfo/counts`, `noteDone/noteLoss`, `shutdown/stats` 等最终名称以 Q-05 报告为准), `task-registry` 不再导出可变 Map, 旧调用点清零.
- 迁移 `ensurePlayable`, `convertPlayable`, `playStatus`, `playPlan`, `playTarget/playFingerprint`, 取消/确认/快照逻辑到 `services/play-service.js`; 字幕提取/外挂字幕/缓存 meta/VTT/ASS 到 `services/subtitle-service.js`; 使用 Q-05 命令接口, 不读写任何 Map; 删除 `server.js` 中对应实现与直接 Map 解构.
- 保留 `server.js` 薄转发 `notePlayDone`/`playJobsSnapshot` 直至更新 `test/dpcheck.mjs` 钉子; 更新 `test/taskregistry.mjs` 按 Q-05 新契约测试; 新增 `test/playservice.mjs`, `test/subtitleservice.mjs` 直接 require 真实模块(注入桩端口)覆盖缓存命中, 准入拒绝, 取消归属, 负缓存, 字幕取消/失败/缓存命中/路径校验.
- 交付: 播放/字幕服务单元测试 + 端到端 `/api/play*`, `/api/subtitle*` 契约测试; `test/transcodecheck.mjs`, `playcancel.mjs`, `refusecard.mjs`, `p0-gate.mjs`, `p0fix.mjs`, `trimplan.mjs`, `admit.mjs`, `capcheck.mjs`, `shutdowncheck.mjs`, `gracetailcheck.mjs` 通过; 不再有 `inFlight/playJobs/...` 导出或直接使用.

### 步骤 5: 窄接口, 边界测试与旧分支清理

- 清理 `handle()`/`handleAdminApi()` 中残留的领域分支, 只保留装配与生命周期; 路由表成为路由清单唯一来源; 删除旧兼容分支前确认新测试已接管.
- 增加静态/单元边界测试: 每个 `src/` 模块不 require `../server`, 不读取 `process.env`, 不导出可变 Map; 路由表每个条目含 method/path/auth/perm/body/audit/errors; 扫描 `admPerm` 调用与表 keys 对账; 检查 `server.js` 不再含 `admPerm`/业务路由 `if (p === ...)`(除装配所需).
- 统一错误格式: 在保持旧 `error` 字段与状态码的前提下补 `code`; 决策并测试 legacy 方法语义(未知 POST 405, admin sessions/audit 任意方法, `/api/admin/audit` 权限检查顺序); 更新 `docs/current/ARCHITECTURE.md`, `CONFLICTS.md`, `BACKLOG.md`, `README.md`, `test/README.md`/`runall.mjs` 登记.
- 交付: 模块测试直接 require 真实模块; 少量端到端契约测试; 最终 `npm run check:doc` 与 `node test/runall.mjs --iso` 由 lead 在隔离全量基线完成后执行.

## 10. 兼容性与测试策略

### 10.1 现有测试中的易碎钉子(必须同步更新或保留兼容)

| 测试 | 当前依赖 | 迁移影响与建议 |
| --- | --- | --- |
| `test/taskregistry.mjs` | 直接断言并操作 `reg.inFlight/playJobs/playProg/playLoss/playAbort/playDone` (`test/taskregistry.mjs:50,167-188,215-232,283-315`) | Q-05 改命令接口后按新契约重写; Q-06 不得保留 Map 兼容导出; 测试改为 require 真实模块并调用命令 |
| `test/dpcheck.mjs` | 读 `server.js` 文本断言 `function playJobsSnapshot()` / `function notePlayDone(` 存在 (`dpcheck.mjs:790-791`), 以及 `{ ...cachedBody, ...playJobsSnapshot() }` / `{ ...body, ...playJobsSnapshot() }` 两处 (`796-798`) | 步骤 4 前保留薄转发; 移动后更新 dpcheck 指向新模块或契约测试, 不能只删断言 |
| `test/admsec.mjs` | 212/0 历史基线; `sessionsView` 只测全局开关 (`735-741`), 按账号只测配置存储 (`974-977`) | 修复后新增按账号允许/拒绝测试; 保留全局对照与 `remotePerms` 继承语义 |
| `test/admcheck.mjs` | 读 `server.js` 源码切 `adminHostNames`, `applySearchCfgChange`, 校验 `VID_EXT/NATIVE_VIDEO_EXT`/`mp2t`, 顶部警告文案 (`admcheck.mjs:254-329`) | 若这些函数/常量迁出 server.js, 同步修改测试读取位置或改为直接 require 纯模块; 不要把测试改弱 |
| `test/themelint.mjs` | 从 `server.js` 与 `public/index.html` 抽取 `THEME_MODES/themeResolve` 对拍 | 若主题逻辑下沉到 `src/domains/static.js` 或纯模块, 更新对拍路径, 保持两边规则一致 |
| `test/setcheck.mjs` | 读 `server.js` 检查搜索停止文案与启动 sidecar 代码 (`3240-3261`); 另有大量静态字符串钉子 | 搜索相关代码若迁移, 同步改读取目标; 保留行为断言 |
| `test/synclive.mjs` | 读 `server.js` 的 `FILE_SYNC_KEYS` 映射与前端 spec 对账 (`236-250`) | 若 `FILE_SYNC_KEYS` 迁移, 更新读取位置; 保持广播 key 契约 |
| `test/p0fix.mjs` | 从 `server.js` 切 `cleanOldThumbs/runAutoClean` (策略函数已改从 `src/cache-policy.js` 切) (`219-225`) | 若清理调度迁入 cache 模块, 同步更新切片来源或改直接 require |
| `test/configstore.mjs`, `sessionstore.mjs`, `cachepolicy.mjs`, `serverlifecycle.mjs` | 已直接 require 真实模块并检查不 require server / 不读私有全局 | 新模块测试沿用同一风格, 并对新模块加同样边界断言 |
| `test/runall.mjs` | 静态 SUITES 清单; Q-09 负责登记规则, 其他任务新增专项测试由 lead 决定登记时机 | Q-06 新测试先按 lead 指示落盘, 不与其他任务争改 runall; 最终由 lead 统一登记 |

### 10.2 新增测试建议

- 路由表/执行器单元测试(无需端口, 纯 stub `req/res` 或注入响应器):
  - 表完整性: 每个现有 method+path 入口都有声明; 无重复 id/method+path; 每个条目有 `auth/perm/body/audit/errors/response`.
  - 方法矩阵: GET/HEAD/POST/PUT/DELETE 对每个路径的预期 405/404/200; 特别覆盖 `/api/admin/sessions` 任意方法, `/api/admin/audit` 非 DELETE, 未知 POST 的 legacy 405.
  - 权限矩阵: 遍历 `ADMIN_PERM_DEFAULTS` 19 项, 验证声明 keys 与 handler 中 `admPerm` 调用一致; 覆盖 `sessionsView` 本机/全局/按账号四种组合; `logRaw` 隐含 `log`; `users` 的 `grantRole`/`adminAcct`; `admin/config` 的 `perms/chanCtl/sessTtlCtl`; `session` 的 `kickOthers/kickBatch`.
  - body 顺序与上限: 超过 256KB 返回 400 `请求体过大`; 非法 JSON 返回 400; 验证 `covers/thumbcache/playcfg/searchcfg/browseopts` 未授权时不读 body, `users/roots/admin/config` 的 body 在动作权限前解析; login 解析错误映射 `请求格式不正确`.
  - 审计: auto 路由成功/失败(4xx)各写一条, `action = p.slice(5)`, `status`, `ok` 正确; content-only POST 不写; admin 路由显式动作与 target 正确; 不重复写.
  - 错误映射: `sendAdminDenied` 401/403 code, `sendCfgSaveError` 500 透传, 未预期错误 500 泛化且不泄露堆栈; 结构化 play/thumb 错误不被执行器改写.
- 模块单元测试(直接 require 真实模块, 注入桩依赖): static 路由分发, auth 登录/退避/会话, admin audit 读写与截断, config 视图, users/roots 写盘与权限, search, cache actions, media, play-service, subtitle-service.
- 端到端契约测试(少量, 自起临时实例, 由 lead 在授权后运行): 认证两道墙, 远程管理员 19 项权限对照(含 sessionsView 按账号), 登录/退出/踢人/审计, 设置保存失败回滚, 缓存清理/上限/搬运, 正常直链/Range/字幕/缩略图/播放取消, 关闭排空; 使用现有隔离测试风格, 凭据从环境变量读取, 不写入仓库.

### 10.3 命令与执行纪律

- 分析阶段未运行测试, 不把任何历史通过数当本轮结果. 既有报告中的 55/55, 212/0 等只是历史 `[文档]`.
- 授权实施后每步至少: `node --check server.js`; 新模块 `node --check`; 新模块测试; 相关既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso` 由 lead 统一执行并记录退出码.
- 不启动服务, 不运行需要端口的测试, 直到 lead 完成隔离全量基线并授权写入; 写 `server.js`/`src/`/`test/` 需按 lead 的写锁串行安排, 不与 Q-05 同时写 `task-registry` 或 `server.js`.

## 11. 风险与未决事项

1. **Q-05 接口未落地**: 当前 `task-registry` 仍是旧 Map 形态; Q-05 的命令接口名称/签名/快照字段尚未实现. Q-06 步骤 4 不能提前绑定猜测签名, 应先按端口设计并等 Q-05 `report.md` 与当前架构契约. `[文档]` `[推断]`
2. **跨任务写冲突**: 批次 3 中 Q-05 与 Q-06 都会改 `server.js`; 其他 Q-01..Q-04, Q-08, Q-09, Q-10 也可能改 `server.js`/测试/文档. 必须按 lead 写锁串行, 不覆盖他人未提交改动. `[文档]`
3. **权限与错误语义回归**: `sessionsView` 修复改变按账号行为; `/api/admin/audit` 权限检查顺序若调整会改变无权限时的 `missing` 观察; 统一错误格式若改状态码或删 `error` 会破坏前端/测试. 需要逐项契约测试与文档同步. `[读码]` `[推断]`
4. **路由顺序与副作用**: `playStatus` 的起任务副作用, `admitPlay` 的先后顺序, `/api/thumbcache` GET 的写配置, `/api/roots` 写后触发搜索重建, `/api/search` 删除失效索引条目, `/api/log`/audit 增量字节偏移等行为容易在"只搬路由"时被改变; 必须逐路由对照. `[读码]`
5. **流式/长连接/取消**: `/api/play` 的 Range/流式与客户端断开日志, `/api/subtitle` 的 `req.on('close')` abort, SSE 心跳与关闭帧, 均不能套用普通请求超时或 JSON 响应适配; 取消归属与关闭登记必须等 Q-05 统一状态机. `[读码]` `[推断]`
6. **静态测试钉子**: `dpcheck`, `admcheck`, `themelint`, `setcheck`, `synclive`, `p0fix` 等读取 `server.js` 文本/切片; 迁移函数会破坏这些钉子, 必须同步更新测试来源, 不能以删断言方式过关. `[读码]`
7. **旧分支清理风险**: 当前存在方法未限制, 注释过时, action 文案漏列 `cap`, GET 副作用, 审计缺口等旧行为; 若在迁移中顺手"修正"会扩大行为变化. 建议先原样保留并登记冲突/观察项, 在步骤 5 单独决策, 每项配测试与契约更新. `[读码]`
8. **未决设计点(待 lead 拍板)**:
   - 统一错误格式是否在步骤 1 就为所有错误加 `code`, 还是步骤 5 再统一; 推荐只增不改, 先保留旧状态码/文案.
   - `/api/admin/sessions` 与 `/api/admin/audit` 是否限制为 GET(当前任意方法), 未知 POST 是否从 405 规范化为 404; 推荐步骤 5 处理并同步测试.
   - `/api/admin/audit` 是否将 `admPerm(req,'audit')` 移到 `stat` 之前; 推荐在步骤 2 作为权限一致性修复并补测试.
   - `/api/thumbcache` 的 `cap` action 文案/注释修正是否纳入 Q-06; 建议登记冲突, 不混入路由迁移.
   - 播放键/媒体探针的纯模块拆分边界, 以及 `FILE_SYNC_KEYS`/主题规则等是否随领域迁移; 建议保持现有广播/主题契约, 仅更新测试读取位置.
   - Q-05 与 Q-06 最终验收顺序: 按管理计划批次 3, Q-05 步骤 1 -> Q-05 步骤 2-4 -> Q-06 路由与领域迁移 -> Q-05 步骤 5 与 Q-06 步骤 5 验收; Q-06 步骤 4 与步骤 5 的完成依赖 Q-05 最终接口. `[文档]`

## 12. 证据索引

- 计划: `C:\Users\CyLin\Desktop\12.18\LanShelf-关键问题整改方向与目标计划-2026-12-18.md:164-182` Q-06; `docs/work/T-20261218-12/brief.md`; `docs/work/T-20261218-03/management-plan.md:25-38`.
- 当前契约: `docs/current/ARCHITECTURE.md:39-43,64-90,105-108,150-153`; `docs/current/CONFLICTS.md` M-1..M-5; `docs/work/T-20261218-11/analysis.md:357-367`.
- 源码: `server.js` 关键符号 `handle`(10271), `handleAdminApi`(2770), `handleContentLogin`(10243), `handleSyncEvents`(2628), `requireAdmin`(2477), `admPerm`(2674), `sendAdminDenied`(2511), `readJsonBody`(10144), `sendJson`(9903), `sendError`(9949), `sendCfgSaveError`(9953), `adminAudit`(2302), `checkAuth`(1896), `serveIndex`(12782), `serveSettings`(12845), `serveStatic`(12934), `serveRaw`(9831), `playTarget`(7100), `playStatus`(7738), `ensurePlayable`(7685), `convertPlayable`(7375), `extractSubtitle`(8221), `extractExtSubtitle`(8149), `checkExtSub`(8096), `readSubCache`(8179), `createServer`(13086), `main`(13153).
- 模块: `src/config-store.js`, `src/session-store.js`, `src/cache-policy.js`, `src/task-registry.js`, `src/server-lifecycle.js`.
- 测试: `test/taskregistry.mjs`, `test/dpcheck.mjs`, `test/admsec.mjs`, `test/admcheck.mjs`, `test/admui.mjs`, `test/themelint.mjs`, `test/setcheck.mjs`, `test/synclive.mjs`, `test/p0fix.mjs`, `test/configstore.mjs`, `test/sessionstore.mjs`, `test/cachepolicy.mjs`, `test/serverlifecycle.mjs`, `test/runall.mjs`.

本分析只读, 未改产品/测试/契约, 未运行全量或端口测试; 后续实施以 lead 授权和隔离全量基线结果为准.
