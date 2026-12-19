# T-20261218-04 Q-01 只读分析

状态: current (analysis only, 未改产品/测试/当前契约)
分析员: analyst-q01
基线提交: a15d1c7a8066651821a838ce5bad87adabedf82b
最后核对: 2026-12-18

证据说明:
- `[读码]`: 只读当前 `server.js`, `src/session-store.js`, `tray.ps1`, `tray-supervisor.ps1`, `public/index.html`, `test/*` 的结果.
- `[实测]`: 本阶段实际执行的只读命令. `git status --short` 只显示未跟踪的任务包目录, 产品与测试无改动; `git log -1` 为基线提交; `node --check server.js` 退出码 0.
- `[文档]`: 转述 `docs/work/T-20261218-04/brief.md` 与桌面整改计划 Q-01 段落.
- `[推断]`: 尚未运行验证的浏览器/兼容性推导.
- 本文行号按当前磁盘文件核对, 后续实施后会漂移; 长期引用以符号名和路径为准.

## 1. 结论摘要

1. 计划 Q-01 的候选事实成立. `[读码]`
   - `isLocalRequest(req)` 只看 `req.socket.remoteAddress` 经 `clientIp` 归一后的地址, 只认 `127.0.0.1` 与 `::1`.
   - `checkAuth(req)` 在 `isLocalRequest(req)` 为真时直接返回 `{ ok: true, user: null }`, 不看 Host, Origin, Referer, Sec-Fetch-Site, 也不看托盘令牌.
   - Host 白名单与 Origin/Sec-Fetch-Site 校验目前只存在于管理入口与 `requireLocalPage` 使用的 `isLocalPageRequest`; 内容入口 `/api/list`, `/api/thumb`, `/file`, `/api/cover`, `/api/search`, `/api/play/status` 等共用 `checkAuth` 的本机免密结果.
2. 当前存在两套来源判断, 已出现可证的漂移. `[读码]`
   - `isLocalPageRequest(req)` 在 `sec-fetch-site` 存在时直接 `return site === 'same-origin'`, 不再检查同时携带的 `Origin`; `isAdminOriginOk(req)` 则同时检查 `Sec-Fetch-Site` 与 `Origin`. 因而 `Sec-Fetch-Site: same-origin` + 外站 `Origin` 在本机页面判据里会被放行, 在管理判据里会被拒绝.
   - `isLocalPageRequest` 接受 `http://` 与 `https://` 两种 Origin/Referer 前缀, `isAdminOriginOk` 按 `req.socket.encrypted` 推导协议. 两者口径不同.
   - `/api/config` 的 `me.viaLocal` 在 `adm.ok` 为假时回退到裸 `isLocalRequest(req)`, 会使来源不可信的回环请求仍向前端报告 `viaLocal: true`.
   - `/api/shutdown` 只比较 `x-local-token`, 不检查 TCP 来源是否为回环, 也不检查 Host; 有令牌的非回环请求或错误 Host 请求当前可关闭服务.
   - `handleSyncEvents` / `syncAdminStillValid` 对本地令牌用普通 `===`, 且心跳复核只重查令牌字符串, 不重查 Host/Origin; 远程分支只重查 `remoteEnabled` 与会话, 不重查 Host/Origin.
3. 需要新增唯一入口 `resolvePrincipal(req)` 或等价同步核心, 统一输出身份与来源可信状态; 所有认证判断改为消费它, 不再各自读取 Host/Origin/Sec-Fetch-Site/remoteAddress. `[推断]` 设计见第 3 节.
4. 收紧会打破一批现有测试夹具和本机无头调用. 现有测试大量用 Node `http.request` / `fetch` 从 `127.0.0.1` 直连内容接口且不带 Origin/Referer/Sec-Fetch-Site/令牌. 必须与产品改动同批更新, 否则全量回归会出现大面积假红. 清单见第 5.2 与 7.2 节. `[读码]`

## 2. 当前实现核对

### 2.1 来源与主机判据

| 符号 | 位置 (当前) | 行为 | 证据 |
| --- | --- | --- | --- |
| `clientIp(req)` | `server.js:10005` | 取 `req.socket.remoteAddress`, 去掉 `::ffff:` 前缀; 不读 `X-Forwarded-For`. | `[读码]` |
| `isLocalRequest(req)` | `server.js:10011` | `a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'`. `clientIp` 已剥前缀, 第三项实际不可达; 不认 `127.0.0.2` 等其他 127/8 地址. 测试用 `localAddress: '127.0.0.2'` 模拟非本机即依赖这一点. | `[读码]` |
| `hostAllowAddresses()` | `server.js:2420` | 枚举 `os.networkInterfaces()` 的非 internal IPv4; 注释明确不加私网过滤, 以容纳 Tailscale/CGNAT/link-local. | `[读码]` |
| `adminHostNames()` | `server.js:2438` | 10 秒缓存 Set: `127.0.0.1`, `localhost`, `[::1]`, `::1`, 全部非回环 IPv4, `os.hostname()`, `<host>.local`, `<host>.lan`. 不含非回环 IPv6. | `[读码]` |
| `isAdminHostAllowed(req)` | `server.js:2451` | 取 Host 小写, 去掉末尾 `:\d+`, 查 `adminHostNames()`. | `[读码]` |
| `isAdminOriginOk(req)` | `server.js:2459` | `sec-fetch-site` 存在时必须为 `same-origin`; `Origin` 存在时必须等于 `proto://Host` (`proto` 按 `socket.encrypted`); 两者都缺失时返回 true; 不检查 Referer. | `[读码]` |
| `isLocalPageRequest(req)` | `server.js:10056` | 先要求 `isLocalRequest`; Host 去端口后必须是 `127.0.0.1` / `localhost` / `[::1]` / `::1`; `sec-fetch-site` 存在时仅判 `=== 'same-origin'` 并短路; 否则 `Origin` 必须等于 `http://Host` 或 `https://Host`; 否则 `Referer` 必须以 `http://Host/` 或 `https://Host/` 开头或等于无尾斜杠形式; 三者皆无返回 false. | `[读码]` |
| `requireLocalPage(req)` | `server.js:10031` | 要求 `isLocalRequest`; 若 `x-local-token === localToken` 直接 true; 否则 `isLocalPageRequest(req)`. 令牌比较是普通 `===`. | `[读码]` |
| `isLocalRequest` 调用点 | `server.js:1897, 2486, 2783, 2787, 2800, 2807, 10032, 10057, 10380, 11353` | 共 10 处直接调用; 全部需要改为消费统一 principal. | `[读码]` |
| `isLocalPageRequest` 调用点 | `server.js:2490, 2544, 10034, 10643` | 分别用于本机管理员判定, SSE 心跳, `requireLocalPage`, `prevOpen` 动作. | `[读码]` |
| `isAdminHostAllowed` 调用点 | `server.js:2494, 2778, 2795` | `requireAdminInner` 与 `/api/admin/challenge`, `/api/admin/login`. | `[读码]` |
| `isAdminOriginOk` 调用点 | `server.js:2494, 2778, 2795` | 同上. | `[读码]` |

### 2.2 `checkAuth(req)`

位置 `server.js:1896-1932`. `[读码]`

- 第 1 行: `if (isLocalRequest(req)) return { ok: true, user: null };` 这是内容免密的唯一来源. 只判 TCP 来源, 不判 Host/Origin/Sec-Fetch-Site/令牌.
- 后续顺序: `usersBroken` -> `broken`; `getUsers().length === 0` -> `noaccount`; `contentSessionFrom(req)` 命中 `fb-sid` -> `{ ok: true, user: cs.user }`; 退避 `authBackoffMs` -> `wait`; 无 `Basic ` 前缀 -> `denied`; 解析并 `verifyUser` -> 成功返回规范用户名, 失败计 `noteAuthFail` 并返回 `denied`.
- 结论: 内容登录 Cookie, Basic 与回环免密共用此函数; 回环判断在 Cookie/Basic 之前, 因此错误 Host 或跨站来源只要 TCP 源是 `127.0.0.1` / `::1`, 就直接拿到 `user: null` 超级用户.

### 2.3 管理入口与令牌

位置 `server.js:2410-3145`. `[读码]`

- `requireAdmin(req)` (`2477`) 调 `requireAdminInner(req)` (`2485`) 并把结果写到 `req.__adm`:
  - `isLocalRequest(req)` 为真时: `localToken && req.headers['x-local-token'] === localToken` -> `{ ok:true, viaLocal:true, user:null, role:'admin' }`; 否则 `isLocalPageRequest(req)` -> 同结果; 否则 `{ ok:false, reason:'denied' }`.
  - 非回环时: `remoteEnabled` 为假 -> `remote-off`; `!isAdminHostAllowed || !isAdminOriginOk` -> `denied`; `adminSessionFrom(req)` 无会话 -> `denied`; 有会话 -> `{ ok:true, viaLocal:false, user:s.user, role:s.role, session:s }`.
- `admPerm(req, key)` (`2674`) 依赖 `req.__adm`: 未 ok 为 false; `viaLocal` 直接 true; 远程管理员按 `userPerms` 或 `remotePerms` 判断. 因此只要 `viaLocal` 被错误置真, 全部权限项都会被绕过.
- `handleAdminApi(req, res, p, u)` (`2770`) 在内容 `checkAuth` 之前运行 (`handle` 的 `10318`):
  - `/api/admin/challenge` POST (`2774`): 先 `readJsonBody`, 再 `isAdminHostAllowed && isAdminOriginOk` 不过返回 `sendAdminDenied` (401 `admin-required`); 再退避; 再 `!remoteEnabled && !isLocalRequest(req)` 返回 403 `remote-off`; 再 `adminChallenge`; 审计 `via: isLocalRequest(req) ? 'local' : 'remote'`.
  - `/api/admin/login` POST (`2791`): 同样的 Host/Origin 与 `remoteEnabled`/`isLocalRequest` 判据; 审计同样用裸 `isLocalRequest`.
  - `/api/admin/logout`, `/api/admin/sessions`, `/api/admin/session`, `/api/admin/audit`, `/api/admin/config` 均在 `const who = requireAdmin(req)` (`2831`) 之后.
- `handleSyncEvents(req, res)` (`2628`): 调 `requireAdmin(req)`; 建立 SSE 客户端时存 `viaLocal: Boolean(adm.viaLocal)`, `localTokenAuth: Boolean(localToken && req.headers['x-local-token'] === localToken)`, `user`, `ip`. 心跳 25 秒调用 `syncAdminStillValid(client)` (`2540`):
  - `client.viaLocal` 且 `localTokenAuth`: 只重比 `x-local-token === localToken`.
  - `client.viaLocal` 且非令牌: `isLocalPageRequest(req)`.
  - 远程: 只查 `remoteEnabled`, `x-admin-sid` 存在, `peekAdminSession`, IP 相同, TTL 未过, 角色仍为管理员; 不重查 Host/Origin.
- 令牌生成与存储: `ensureLocalToken()` (`1613`) 读或生成 `localToken`, `writeTokenFile()` (`1623`) 写到 `TOKEN_FILE = path.join(TOKEN_DIR, 'local.token')`; `TOKEN_DIR` 在 `server.js:343` 取 `LOCAL_APP_DATA/LanShelf` 或 `BASE_DIR`. `main()` 在 `13227` 调用 `ensureLocalToken()`. `localToken` 是 24 字节随机数的 hex 字符串, 只存内存和该文件.
- `/api/shutdown` (`10346-10358`): 非 POST 回 405; 取 `x-local-token`, 与 `localToken` 做长度比较后 `crypto.timingSafeEqual`; 不检查 `isLocalRequest` 与 Host; 失败统一 403 `local-token-required`; 成功 `finish` 后 `beginShutdown`.
- `/api/config` 的 `me` (`11349-11358`): `viaLocal: adm.ok ? adm.viaLocal : isLocalRequest(req)`, `user`, `role`, `admin`. 这里是把裸回环来源当作本机的第二个判据.

### 2.4 `handle(req)` 路由顺序与内容入口

位置 `server.js:10271` 起. `[读码]`

1. `isDraining()` -> 503.
2. `new URL(req.url, http://${req.headers.host || 'localhost'})`, `decodeURIComponent`, `noteReqStat`, `isHead`.
3. 注册 `res.on('finish')` 审计钩子: 对非 `/api/admin/*` 的 POST/DELETE `/api/*`, 读 `req.__adm` 记审计.
4. `getRoots()`, `getUsers()` 刷新.
5. `/api/admin/*` -> `handleAdminApi` (在内容认证之前).
6. `/api/sync/events` GET -> `handleSyncEvents` (自己 `requireAdmin`, 在内容认证之前).
7. `/api/login` POST -> `handleContentLogin` (无 Host/Origin 检查).
8. `/api/logout` POST -> `dropContentSession` + 清 Cookie (无 Host/Origin 检查).
9. `/api/shutdown` -> 只认令牌.
10. 内容认证闸 (`10368-10391`):
    - `user = null; viaToken = false`.
    - 若 `p === '/file'`: `fileTokenOk(rel, k)` 有效 -> `user = tk.user; viaToken = true`. 注意本机签发的直链 `tag === '~'` 解出 `user: null`, 与本地超级用户共用 `null` 值, 但路由只用它做该文件的 `resolvePath`/`canAccess`.
    - 若 `!viaToken`: `adm0 = isLocalRequest(req) ? null : adminSessionFrom(req)`; 有 `adm0` 则 `user = adm0.user`; 否则 `auth = await checkAuth(req)`; 按 `wait/broken/noaccount/!ok` 分别响应; 成功则 `user = auth.user`.
11. 各业务路由按 `user` 做路径与权限过滤; 管理接口另外调 `requireAdmin(req)`/`admPerm(req, key)`.

当前路由闸分布 (`[读码]`):

| 路由组 | 当前闸 | 备注 |
| --- | --- | --- |
| `/api/users`, `/api/covers`, `/api/thumbcache` POST, `/api/playcfg` POST, `/api/searchcfg` POST, `/api/browseopts`, `/api/roots`, `/api/stats`, `/api/config` (`full=1` 与 `me`), `/api/browse`, `/api/log`, `/api/thumbcache` GET 的原始上限字段 | 内容认证闸 + `requireAdmin(req)` (部分再 `admPerm`) | `/api/browse` 额外要求 `requireLocalPage(req) || admPerm(req,'browse')`; `/api/thumbcache` POST 的 `prevOpen` 分支另查 `isLocalPageRequest(req)` (`10643`). |
| `/api/admin/sessions`, `/api/admin/session`, `/api/admin/audit`, `/api/admin/config` | `handleAdminApi` 内 `requireAdmin(req)` + `admPerm`/全局 `sessionsView` | 权限矩阵见 `ARCHITECTURE.md` 4.1. |
| `/api/list`, `/api/cover`, `/api/thumb`, `/api/dims`, `/api/probe`, `/api/fileinfo`, `/file`, `/api/play/jobs`, `/api/play/done`, `/api/play/status`, `/api/play/plan`, `/api/subtitle`, `/api/subtitle/ext`, `/api/subtitle/ext/file`, `/api/subtitle/file`, `/api/play`, `/api/play/cancel`, `/api/play/ack`, `/api/search`, `/api/thumbcache` GET 通用字段, `/api/config` 非 full, `/api/searchcfg` GET | 仅内容认证闸的 `user` | 回环来源当前经 `checkAuth` 得到 `user: null`, 即本机超级用户; 其中 `/api/play/status`, `/api/subtitle`, `/api/play` 等 GET 有副作用. |
| `/`, `/settings`, `/favicon*`, `/app.css`, `/sp-util.js`, `/cue-preview.*` | 内容认证闸的 `user` (认证闸在路由之前) | 本机回环当前免密; 远程未登录回 401 登录页或 JSON. |
| `/api/login`, `/api/logout` | 在认证闸之前, 无来源校验 | 仅 JSON 解析与 Cookie 机制限制. |
| `/api/shutdown` | 令牌比较 | 无回环/Host 限制. |

### 2.5 托盘令牌与托盘调用

`[读码]`

- `tray.ps1:105-107` 的 `AsyncWorker` 固定请求 `http://127.0.0.1:$Port$Path`, 有令牌时加 `X-Local-Token`; `Invoke-LocalApiAsync` (`126-139`) 每次先 `Get-LocalToken`.
- `tray.ps1:194-205` 的 `Get-LocalToken` 依次读 `%LOCALAPPDATA%\LanShelf\local.token` 与 `$script:Root\local.token`.
- 托盘调用点: `/api/config` (`tray.ps1:282, 310, 543, 707`), `/api/thumbcache` (`711`), `/api/roots` POST (`716`), `/api/stats` (`tray-supervisor.ps1:316` 经 `Invoke-LocalApiAsync`), `/api/shutdown` POST (`tray-supervisor.ps1:169` 直接 `Invoke-RestMethod` 带 `X-Local-Token`).
- 这些请求的 Host 由 `Invoke-RestMethod` 生成为 `127.0.0.1:<port>`; 没有 Origin/Referer/Sec-Fetch-Site; 因此统一后的令牌路径必须保留: 回环 TCP + 回环 Host + 有效令牌 -> 本机 principal.
- 托盘不调用 `/api/admin/*`, `/api/login`, `/api/play`, `/api/list`; 它只用令牌读配置/统计并关闭服务.

### 2.6 已发现的缺陷与契约漂移

1. `[读码]` 内容免密只看 TCP 来源: `checkAuth` `1897`. DNS rebinding 场景中, 浏览器把恶意域名解析到 `127.0.0.1` 后, Host 为恶意域名, TCP 来源仍为回环, `/api/list`, `/api/thumb`, `/file` 等直接返回数据.
2. `[读码]` `isLocalPageRequest` `10063-10064` 在 `sec-fetch-site` 存在时短路, 忽略不匹配的 `Origin`; 与 `isAdminOriginOk` 的双重校验不一致.
3. `[读码]` `isLocalPageRequest` 接受 `https://` 前缀但服务端是 `http.createServer`; `isAdminOriginOk` 按 `socket.encrypted` 判断. 统一后应只按实际协议或明确允许的协议集合判断.
4. `[读码]` `/api/shutdown` `10351-10354` 不验证回环来源与 Host; 持有令牌的局域网客户端或错误 Host 请求可关闭服务.
5. `[读码]` `me.viaLocal` `11353` 在 `adm.ok` 为假时回退裸 `isLocalRequest(req)`; 与 "未通过鉴权的回环请求不是本机" 的目标冲突.
6. `[读码]` `requireAdminInner` `2487`, `requireLocalPage` `10033`, `handleSyncEvents` `2646`, `syncAdminStillValid` `2543` 用普通 `===` 比较令牌; `/api/shutdown` 用 `timingSafeEqual`. 统一为常量时间比较.
7. `[读码]` `syncAdminStillValid` 本地分支只重比令牌字符串; 远程分支不重查 Host/Origin. 若统一 principal, 心跳应复用同一 `resolvePrincipal`.
8. `[读码]` `handleAdminApi` 的 challenge/login 审计 `via` 用裸 `isLocalRequest` (`2787, 2807`); 来源不可信的回环请求可能被记成 `local`.
9. `[读码]` `adminHostNames` 只含非回环 IPv4; 若后续对远程内容也强制 Host 白名单, 非回环 IPv6 访问会被误伤. 当前远程管理员经 IPv6 同样不在白名单内.
10. `[读码]` `/api/login` 与 `/api/logout` 无来源检查; 浏览器侧 JSON/预检与 SameSite=Lax 降低了风险, 但与 "内容接口和带副作用动作使用同一套判断" 的目标不一致.
11. `[读码]` `isLocalRequest` 第三项 `::ffff:127.0.0.1` 在 `clientIp` 剥前缀后不可达; 属低风险冗余.

## 3. 统一 `resolvePrincipal(req)` 设计

### 3.1 入口形态

建议保留一个同步核心 `resolvePrincipal(req)` (或 `resolvePrincipalSync`), 返回当前请求唯一的身份与来源判定; `checkAuth` 只在其结果上追加异步 Basic 口令校验. 理由: `requireAdmin(req)` 当前是同步函数, 被大量路由同步调用; 若直接改为 async 会扩大改动面并可能引入未 await 的回归. `[推断]`

如果 lead 希望函数名严格为 `resolvePrincipal(req)` 且 async, 也可以让 `resolvePrincipal(req)` 做异步 Basic 校验, 另设 `resolvePrincipalSync(req)` 给 `requireAdmin` 与心跳使用; 两者必须共用同一个来源评估函数, 不允许复制逻辑. `[推断]`

建议把结果缓存到 `req.__principal` (非枚举或普通属性均可, 与现有 `req.__adm` 类似), 同一请求只解析一次, `requireAdmin` 只读取并派生 `req.__adm`. 注意 `adminSessionFrom` 会滑动续期, 不要在单请求内重复调用. `[推断]`

返回对象建议:

```text
{
  ok: boolean,
  kind: 'local' | 'account' | 'anonymous' | 'rejected',
  viaLocal: boolean,
  user: string | null,        // local 为 null; account 为规范用户名; anonymous/rejected 为 null
  role: 'admin' | 'viewer' | null,
  session: object | null,     // 管理会话对象, 供 admin 路由使用
  auth: 'tray-token' | 'local-page' | 'local-document' | 'admin-session' | 'content-cookie' | 'content-basic' | 'file-link' | 'none',
  source: {
    ip, loopback,
    host, hostName, hostLoopback, hostAllowed,
    site, mode, dest, origin, referer,
    sameOrigin, explicitCrossSite, documentNavigation,
    tokenValid
  },
  reason: string               // 例如 local-page, tray-token, cross-site, bad-host, no-origin,
                               // remote-off, no-session, login-required, noaccount, broken, wait
}
```

### 3.2 来源评估 `evaluateSource(req)`

单一函数计算全部来源事实, 不读 `X-Forwarded-For`, 不信任客户端可改的转发头. `[推断]`

```text
ip = clientIp(req)
loopback = ip === '127.0.0.1' || ip === '::1'
host = lower(req.headers.host || '')
hostName = host.replace(/:\d+$/, '')   // 可选: 去掉单个尾点, 需与测试同步
hostLoopback = hostName in ['127.0.0.1','localhost','[::1]','::1']
hostAllowed = adminHostNames().has(hostName)
site = lower(req.headers['sec-fetch-site'] || '')
mode = lower(req.headers['sec-fetch-mode'] || '')
dest = lower(req.headers['sec-fetch-dest'] || '')
origin = lower(req.headers.origin || '')
referer = lower(req.headers.referer || '')
proto = req.socket && req.socket.encrypted ? 'https' : 'http'
selfOrigin = proto + '://' + host
originMatches = Boolean(origin) && origin === selfOrigin
refererMatches = Boolean(referer) && (
  referer === proto + '://' + host || referer.startsWith(proto + '://' + host + '/')
)
// 所有同时存在的信号都必须自洽, 不再因 Sec-Fetch-Site 存在而忽略 Origin.
sameOrigin = false
if (site) {
  sameOrigin = site === 'same-origin' && (!origin || originMatches)
} else if (origin) {
  sameOrigin = originMatches
} else if (referer) {
  sameOrigin = refererMatches
}
explicitCrossSite = (site && site !== 'same-origin' && site !== 'none') || (origin && !originMatches)
documentNavigation = site === 'none' && mode === 'navigate' && dest === 'document'
tokenValid = verifyLocalToken(req.headers['x-local-token'])
```

说明:
- `Origin` 与 `Referer` 比较使用实际 `proto`; 若需兼容 `https` 终止代理, 必须显式配置可信代理, 不能直接回到 "http/https 都接受". `[推断]`
- `Referer` 只按前缀 `proto://host/` 或完全等于 `proto://host`; 防止 `host.evil.com` 类前缀绕过. `[推断]`
- `documentNavigation` 只作为文档 GET/HEAD 的豁免依据, 不自动给 API 或副作用 GET 免密. `[推断]`
- 令牌校验函数 `verifyLocalToken(raw)`: `localToken` 非空, `raw` 为字符串且长度等于 `localToken` 长度, 长度大于 0, 使用 `crypto.timingSafeEqual(Buffer.from(raw), Buffer.from(localToken))`. 现有 `requireAdminInner`/`requireLocalPage`/`handleSyncEvents` 的 `===` 全部替换. `[读码 + 推断]`

### 3.3 身份解析顺序

建议顺序 (在 `evaluateSource` 之后): `[推断]`

1. `source.explicitCrossSite` 且不是允许的文档导航: 返回 `kind:'rejected', reason:'cross-site'`; 任何 Cookie/Basic/管理 sid/令牌都不再授予身份 (或令牌路径单独见下).
2. `source.loopback && source.hostLoopback && source.tokenValid && !source.explicitCrossSite`: `kind:'local', viaLocal:true, user:null, role:'admin', auth:'tray-token'`.
3. `source.loopback && source.hostLoopback && source.sameOrigin`: `kind:'local', viaLocal:true, user:null, role:'admin', auth:'local-page'`.
4. `source.documentNavigation && method is GET/HEAD && path in ['/','/settings','/index.html','/settings.html']` (可选加 `Accept: text/html` 校验): `kind:'local', viaLocal:true, user:null, role:'admin', auth:'local-document'`. 只用于返回静态页面外壳; 不用于 `/api/*`, `/file`, `/api/thumb` 等数据接口. 这是保持地址栏直接打开主页/设置页可用的关键. `[推断]`
5. 管理会话: `source.hostAllowed && !source.explicitCrossSite` 且 `adminSessionFrom(req)` 有效 -> `kind:'account', viaLocal:false, user:s.user, role:s.role, session:s, auth:'admin-session'`. 保留现有远程管理员对 Host 白名单的要求; 保留无 Origin 的非浏览器管理客户端可用 (现状 `isAdminOriginOk` 允许两者皆缺). 如 lead 决定对管理入口也强制同源证据, 则在此加 `source.sameOrigin`; 现有 `admcheck` 默认 `adminLogin()` 不带头调用需要同步补头. `[读码 + 推断]`
6. 内容会话: `!source.explicitCrossSite` 且 `contentSessionFrom(req)` 有效 -> `kind:'account', viaLocal:false, user:cs.user, role:..., auth:'content-cookie'`. 保留 `fb-sid` 的现有语义; 若对远程内容也强制 `hostAllowed`, 需先扩展 IPv6 白名单并评估反向代理/自定义域名兼容性, 见第 8 节. `[读码 + 推断]`
7. Basic 凭据存在 (远程或无本机 principal 的回环): 返回 `kind:'anonymous', basic:true`; 由异步 `checkAuth` 验证后升级为 `account` (`auth:'content-basic'`). 验证失败按现有逻辑返回 `denied` 并计退避; 无凭据不计数. `[读码 + 推断]`
8. 其余: `kind:'anonymous', reason:'login-required'` (若 users 为空/损坏, 由 `checkAuth` 按现状返回 `noaccount`/`broken`).

路由侧策略:

- `checkAuth(req)`:
  - 先取 `principal = resolvePrincipal(req)`.
  - `kind === 'local'` -> `{ ok:true, user:null, principal }` (仅当 principal 来自令牌/同源/文档导航; 文档导航只应发生在页面路由, 不应让 `/api/list` 借用, 因此文档导航豁免建议只在 `handle` 的页面路由使用, 不进入通用 `checkAuth` 的 local 判定. 实施时建议把 `documentNavigation` 作为 `handle` 页面分支的显式条件, 或在 `resolvePrincipal` 接受 `{document:true}` 选项. `[推断]`)
  - `kind === 'account'` -> `{ ok:true, user:principal.user, principal }` (管理 sid 作为内容凭据的既有通道保留, 测试 `p0fix` 依赖).
  - `kind === 'rejected'` -> `{ ok:false, reason:'denied', principal }`.
  - 其余沿用 `usersBroken`/空用户/退避/Basic 校验流程; Basic 成功返回 account principal.
- `requireAdmin(req)`:
  - 调 `resolvePrincipal(req)`; `kind === 'local'` -> `{ ok:true, viaLocal:true, user:null, role:'admin', auth }`.
  - `kind === 'account'` 且 `auth === 'admin-session'` -> 检查 `remoteEnabled` 已在解析时或此处, 返回 `{ ok:true, viaLocal:false, user, role, session }`.
  - 注意: 远程内容 Cookie/Basic 不得通过 `requireAdmin`; 只有 `auth === 'admin-session'` 才可作为远程管理员.
  - 远程未开启 -> `{ ok:false, reason:'remote-off' }`; 其余 `{ ok:false, reason:'denied' }`.
  - 写入 `req.__adm = out`, `req.__principal = principal`.
- `admPerm` 不变, 继续读 `req.__adm`, 但 `viaLocal` 只可能来自 principal 的 local/token.
- `handleAdminApi` challenge/login:
  - 用 `evaluateSource` 或 `resolvePrincipal` 的 `source`: 必须 `hostAllowed && !explicitCrossSite`; 失败返回 `sendAdminDenied` 401.
  - 远程关闭判断: `!remoteEnabled && principal.kind !== 'local'` -> 403 `remote-off`.
  - 审计 `via: principal.viaLocal ? 'local' : 'remote'`; 不再用裸 `isLocalRequest`.
- `handleSyncEvents`:
  - 初始 `adm = requireAdmin(req)`; 客户端存 `auth: adm.auth`, `viaLocal`, `user`, `ip`.
  - 心跳 `syncAdminStillValid`: 重新 `resolvePrincipal(client.req)` 或 `requireAdmin(client.req)`; 要求 `ok` 且 `viaLocal` 与 `auth` 类别一致 (令牌仍有效, 本机页面仍同源, 远程会话仍有效且 remoteEnabled/Host/Origin 仍通过). 避免复制令牌比较.
- `/api/shutdown`:
  - 先判方法 (`GET` -> 405).
  - 取 `source`; 仅当 `source.loopback && source.hostLoopback && source.tokenValid && !source.explicitCrossSite` 才 200; 否则统一 403 `local-token-required`.
- `/api/login`, `/api/logout`:
  - 若 `source.explicitCrossSite` 返回 403 (JSON `{ error:'来源不受信任', code:'untrusted-origin' }` 或现有 `sendError`), 其余保持现有逻辑. 不要求无 Origin 的非浏览器登录失败, 以免破坏既有脚本; 但必须拒绝显式跨站 Origin/Sec-Fetch-Site. `[推断]`
- `/file` 直链:
  - 现有顺序: 先 `fileTokenOk(rel,k)`, 有效则 `viaToken=true, user=tk.user`, 跳过内容认证. 保留此能力 (VLC 等无 Origin 客户端).
  - 建议对 `k` 路径增加 `source.hostAllowed && !source.explicitCrossSite` 门槛 (不要求 `sameOrigin`); 这样错误 Host/跨站来源下 `/file` 即使带 k 也返回 403/401, 同时 LAN IP/回环 Host 的 VLC 仍可用. 若 lead 认为直链是纯 bearer capability, 也可不加 Host 门槛, 但需在报告中明确与验收口径的差异. `[推断]`
  - 无论是否通过 `k`, `viaToken` 请求不得设置 `viaLocal`/admin 身份; 本机签发 `~` 的 `user:null` 只用于该文件的 `resolvePath`/`canAccess`, 不应影响 `/api/config` 的 `me` 或管理权限.
- `prevOpen` (`/api/thumbcache` POST action):
  - 现为 `isLocalPageRequest(req)`; 建议改为 `principal.kind === 'local' && principal.auth === 'local-page'` (保留令牌不触发本机 explorer 的现状) 或按 lead 决定允许令牌; 需写入行为变化清单. `[推断]`
- `me.viaLocal`:
  - 改为 `principal.viaLocal` 或 `adm.ok ? adm.viaLocal : principal.viaLocal`; 未通过鉴权的回环请求不再显示 `viaLocal:true`. `[读码 + 推断]`
- `requireLocalPage`:
  - 改为 `principal.kind === 'local'` (令牌或同源页面); 不再重复 `isLocalRequest` + 字符串比较. `[推断]`

## 4. 认证矩阵

以下均以 "请求目标为内容读接口 `/api/list`, `/file` (无 k), `/api/thumb`" 与 "管理接口 `/api/config?full=1`, `/api/users`, `/api/admin/sessions`" 为对照. `[读码 + 推断]`, 状态码建议取现有语义: 内容未认证 401 (`login-required`) 或空用户 403 (`noaccount`); 管理未认证 401 (`admin-required`) 或远程关闭 403 (`remote-off`); 显式跨站建议 403/401 均可, 以测试固定为准.

| 编号 | 场景 | TCP 来源 | Host | Origin / Referer / Sec-Fetch-Site | 令牌 | 解析结果 | 内容读接口 | 管理接口 | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | 正常本机同源页面 | 127.0.0.1 或 ::1 | 回环别名 + 端口 | `Sec-Fetch-Site: same-origin`; 或 Origin 同源; 或 Referer 同源 | 无 | local, local-page | 200 | 200, viaLocal=true | 当前行为保留; 正常浏览器 fetch 走此路. |
| M2 | 本机地址栏打开文档 | 回环 | 回环别名 | `Sec-Fetch-Site: none`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, GET/HEAD | 无 | local, local-document (仅文档路由) | `/` `/settings` 200; `/api/list` 401/403 | `/api/*` 401/403 | 保持本机正常打开主页/设置页; 豁免只给页面外壳, 不给数据/副作用 GET. |
| M3 | 回环源 + 错误 Host | 回环 | `evil.example.com:PORT`, `127.0.0.1.evil.com`, 或机器 LAN IP/主机名 | 任意 (即使 same-origin) | 无 | 非 local; hostLoopback=false; 若 hostAllowed=false 则 rejected; 若 LAN IP 在 hostAllowed 则按远程 | 401/403 | 401 (或 403) | 核心修复: DNS rebinding 不再获得本机超级用户. 回环源 + LAN IP Host 也走正常认证. |
| M4 | 回环源 + 跨站 Origin | 回环 | 回环别名 | `Origin: http://evil.example.com`, `Sec-Fetch-Site: cross-site` 或 `same-site`; 或 `Sec-Fetch-Site: same-origin` + 外站 Origin | 无 | rejected (cross-site) | 401/403 | 401/403 | 即使同时带合法 Cookie/管理 sid 也建议拒绝; 两套判据统一后无短路漏洞. |
| M5 | 回环源 + 无 Origin/Referer/Sec-Fetch-Site | 回环 | 回环别名 | 三个都没有 | 无 | anonymous | 401/403 | 401 | 当前会被 `checkAuth` 当作本机超级用户; 修复后必须靠令牌或同源证据. 无用户时 403 noaccount. |
| M6 | 回环源 + 仅同源 Origin | 回环 | 回环别名 | `Origin: http://127.0.0.1:PORT` (或 localhost 对应 Host) | 无 | local, local-page | 200 | 200 | 旧浏览器无 Sec-Fetch-Site 的兜底; Origin 必须与 Host 完全一致. |
| M7 | 回环源 + 仅同源 Referer | 回环 | 回环别名 | `Referer: http://127.0.0.1:PORT/...` | 无 | local, local-page | 200 | 200 | 旧浏览器兜底; 外站 Referer 拒绝. |
| M8 | 回环源 + 外站 Origin 或外站 Referer | 回环 | 回环别名 | `Origin: http://evil...` 或 `Referer: http://evil...` | 无 | rejected | 401/403 | 401/403 | 显式跨站. |
| M9 | 局域网 IP 正常访问 (无凭据) | 非回环 (测试可用 127.0.0.2) | LAN IP 或主机名 | `Sec-Fetch-Site: same-origin` (浏览器) 或缺失 (脚本) | 无 | anonymous | 401 (登录页/JSON) | 401 | 不再因为与服务器同机而免密; 必须走内容认证. |
| M10 | 局域网 IP + 内容 Cookie/Basic | 非回环 | LAN IP | 同源浏览器或脚本缺失 | 无 | account (content-cookie/basic) | 200 按用户权限 | 非管理员 401/403; 管理员仍需 X-Admin-Sid | 保留正常认证; 若显式跨站则拒绝. |
| M11 | 局域网 IP + 远程管理员会话 | 非回环 | LAN IP | `Sec-Fetch-Site: same-origin` 或缺失 (现有管理策略) | `X-Admin-Sid` | account, admin-session | 200 按用户权限 | 200 按权限, viaLocal=false | `remoteEnabled=false` 时 403 remote-off; Host 必须在白名单; Origin 不得跨站. |
| M12 | 托盘令牌 (正常) | 回环 | `127.0.0.1:PORT` (托盘固定) | 缺失 (托盘无 Origin/Referer/Sec-Fetch) | 有效 `x-local-token` | local, tray-token | 200 | 200, viaLocal=true | 托盘 `/api/config`, `/api/stats`, `/api/thumbcache`, `/api/roots`, `/api/shutdown` 全保留. |
| M13 | 托盘令牌 + 错误 Host / 跨站 Origin | 回环 | 非回环 Host 或 Origin 外站 | 外站 Origin | 有效令牌 | rejected (建议) | 401/403 | 401/403 | 令牌是显式凭据, 但按计划仍要求回环 Host; 建议跨站也拒绝. 若 lead 决定令牌优先于跨站, 需明确记录. |
| M14 | 托盘令牌 + 非回环来源 | LAN IP / 127.0.0.2 | 任意 | 任意 | 有效令牌 | 非 local, 不认令牌 | 401/403 | 401/403; `/api/shutdown` 403 | 当前 `/api/shutdown` 会放行; 修复后拒绝. |
| M15 | 托盘令牌错误/缺失/短令牌 | 回环 | 回环别名 | 任意 | 无效/空 | 非 local | 401/403 | 401 | `/api/shutdown` 统一 403 `local-token-required`, 防枚举. |
| M16 | `/file` 直链 k 有效 (VLC 类客户端) | LAN 或回环 | LAN IP / 回环 Host | 无 Origin/Referer/Sec-Fetch (非浏览器) | k | account/file-link (signed user; 本机签发为 null scope) | 200 仅该文件 | 401/403 (不升格) | 建议要求 hostAllowed 且非显式跨站; 不要求 sameOrigin. |
| M17 | `/file` 直链 k 缺失/错误 | 回环或 LAN | 任意 | 任意 | 无/坏 k | 回退普通内容认证; 回环错误 Host 为 rejected/匿名 | 401/403 | 401/403 | 不能因回环来源泄露文件. |
| M18 | `/api/shutdown` 无令牌但本机同源页面 | 回环 | 回环别名 | same-origin | 无 | local 但 shutdown 仍要求令牌 | 不适用 | 403 `local-token-required` | 保留 "页面不能一键关服务". |
| M19 | `/api/admin/challenge` / `login` 本机可信 | 回环 | 回环别名 | 同源 | 无 | local | 不适用 | 200 (即使 remoteEnabled=false) | 本机管理通道保留. |
| M20 | `/api/admin/challenge` / `login` 回环但无同源证据 | 回环 | 回环别名 | 无 | 无 | anonymous | 不适用 | 401 或 403 remote-off | 不再因回环来源绕过 remoteEnabled. |

## 5. 需要同步的调用点

### 5.1 产品文件

只允许在 lead 授权写入后修改 `server.js`; 以下为所有相关符号与建议动作. `[读码]`

| 符号 / 位置 | 当前作用 | 建议动作 |
| --- | --- | --- |
| `clientIp` (`server.js:10005`) | 来源 IP 归一 | 保留; 明确不作为权限判断依据. |
| `isLocalRequest` (`10011`) | 回环 TCP 判据 | 改为内部 `isLoopbackSource(req)` 或保留名字仅供 `evaluateSource` 使用; 删除所有认证分支的直接调用. |
| `checkAuth` (`1896`) | 内容认证 | 本地分支改为消费 `resolvePrincipal`; 其余顺序保留; 返回 principal. |
| `requireAdmin` / `requireAdminInner` (`2477, 2485`) | 管理认证 | 完全改用 `resolvePrincipal`; 令牌比较改常量时间; 保留返回形状 `{ ok, viaLocal, user, role, session, reason }` 供现有路由与 `sendAdminDenied` 使用. |
| `isAdminHostAllowed` (`2451`), `isAdminOriginOk` (`2459`) | 管理 Host/Origin | 并入 `evaluateSource`; 可保留薄包装供兼容, 但只调用共享函数; 不要保留第二套 Origin 逻辑. |
| `adminHostNames` (`2438`), `hostAllowAddresses` (`2420`) | Host 白名单 | 保留; 评估是否补非回环 IPv6 (见第 8 节). |
| `isLocalPageRequest` (`10056`) | 本机页面判据 | 改为基于 `evaluateSource` 的薄包装或删除; 不再在 `site` 存在时忽略 `Origin`. |
| `requireLocalPage` (`10031`) | 严格本机页面/令牌 | 改为 `principal.kind === 'local'`; 令牌比较统一. |
| `handleAdminApi` (`2770-2812`) | challenge/login 来源判断与审计 | Host/Origin 改用 `source`; `remoteEnabled` 判断改用 `principal.kind !== 'local'`; 审计 `via` 用 `principal.viaLocal`. |
| `handleSyncEvents` (`2628-2668`) | SSE 建连 | 存 `adm.auth` 而非重算 `===` 令牌; 心跳调用统一复核. |
| `syncAdminStillValid` (`2540-2569`) | SSE 心跳 | 改用 `resolvePrincipal`/`requireAdmin` 复核; 令牌/同源/远程 Host+Origin 全量复核. |
| `admPerm` (`2674`) | 权限项 | 保留; 依赖新的 `req.__adm`; 确认 `viaLocal` 只来自 local principal. |
| `handle` 审计 finish 钩子 (`10291-10305`) | POST/DELETE 审计 | 依赖 `req.__adm`; 若路由未调 `requireAdmin`, 不产生审计; 保持. |
| `handle` 内容认证闸 (`10368-10391`) | `viaToken`, `adm0`, `checkAuth` | 先直链 `k`; 再 `resolvePrincipal`; 内容 cookie/Basic 与管理 sid 的顺序保持 (管理 sid 作为内容凭据的既有通道保留); 本地 principal 必须来自统一判定. |
| `handle` `/api/login` (`10330`), `/api/logout` (`10334`) | 无来源检查 | 增加显式跨站拒绝; 其余保留. |
| `handle` `/api/shutdown` (`10346-10358`) | 令牌关闭 | 改为 `source.loopback && source.hostLoopback && tokenValid && !explicitCrossSite`; 失败统一 403; 方法 405 保留. |
| `handle` `/api/config` `me` (`11349-11358`) | `me.viaLocal` | 改为 `principal.viaLocal` (或 `adm.ok ? adm.viaLocal : principal.viaLocal`); 删除 `isLocalRequest` 回退. |
| `handle` `/api/thumbcache` `prevOpen` (`10641-10644`) | 本机打开文件夹 | 改为 `principal.kind === 'local' && principal.auth === 'local-page'` (或 lead 决定允许令牌); 记录行为变化. |
| `handle` `/api/browse` (`11707-11713`) | `requireLocalPage || admPerm` | 依赖新 `requireLocalPage` 与 `requireAdmin`; 无需额外逻辑. |
| `handle` 各 `requireAdmin(req)` 调用点 (`10397, 10509, 10533, 10892, 10964, 11023, 11041, 11251, 11296, 11588, 11710, 11807`) | 管理鉴权 | 统一走新 `requireAdmin`; 检查每个路由在读取 body 前已鉴权 (现状保持). |
| `ensureLocalToken` (`1613`), `writeTokenFile` (`1623`), `localToken` (`1460`), `TOKEN_FILE` (`344`) | 令牌生命周期 | 不改存储位置与 ACL; 仅新增统一校验函数. |
| `fileTokenOk` (`10121`), `/file` 分支 (`10370-10372, 12324-12329`) | 直链能力 | 保留 `viaToken`; 评估对 k 增加 `hostAllowed && !explicitCrossSite`; 确保不升格为 local/admin. |
| `sendAuthRequired` (`3339`), `sendAdminDenied` (`2511`) | 失败响应 | 保持现有 401/403 语义; 如对显式跨站新增 403 JSON, 同步测试与契约. |
| `handleContentLogin` (`10243`) | 内容登录 | 若在 `handle` 入口已拒绝跨站, 函数内部可不重复; 否则加来源校验. |

`tray.ps1`, `tray-supervisor.ps1`, `public/index.html` 预计无需修改: 托盘走回环 + 令牌 + 回环 Host; 前端走真实浏览器同源请求与地址栏文档导航. 需在实现后复核 `public/index.html` 中 `spFetch` / `fetch('/api/config')` 的 401 分支与 `me.viaLocal` 显示; 本轮只读分析不修改. `[读码 + 推断]`

### 5.2 测试夹具与调用点 (必须同批更新)

现有测试大量从 `127.0.0.1` 无头直连, 收紧后会被判为匿名. 需更新的是"本应模拟本机页面"的请求, 负向测试应保留无头/跨站/错误 Host 形态. `[读码]`

| 文件 | 位置 / 符号 | 现状 | 建议同步 |
| --- | --- | --- | --- |
| `test/runall.mjs` | `411`, `539` | `fetch(BASE, { method:'HEAD' })` 以 `status < 500` 判存活 | 保持可过 (401/403 仍 < 500); 若希望探活精确可加同源头. |
| `test/admcheck.mjs` | `req` (`80-104`), `localHdr` (`180`), `adminLogin` (`122-123`), 远端用例 (`214-251, 364...`) | 本机请求带 `Sec-Fetch-Site: same-origin`; `adminLogin` 默认不带 Origin | 本机用例保持; 若管理入口收紧为必须同源, 给 `adminLogin` 默认加 `Sec-Fetch-Site: same-origin`; 否则无需改. |
| `test/admsec.mjs` | `H` (`161`), 本机写 (`203-224, 520...`), 远端攻击用例 | 本机带同源; 跨站/错误 Host 用例已有 | 复核期望仍为 401/403; 新增一致 Origin 用例可放新专项. |
| `test/admui.mjs` | `187` 就绪检查; `193-195` 本机写 | 就绪 `fetch(api/config)` 无头; 写请求带同源 | 就绪检查加 `Sec-Fetch-Site: same-origin` (或改为 `status < 500`). |
| `test/synclive.mjs` | `103-112` `localReq`, `338` 就绪, `373` SSE | `localReq`/SSE 带 Referer+Sec-Fetch-Site; `338` 无头 | `338` 加同源头. |
| `test/statscheck.mjs` | `57-58` `page`, `91`, `109-117`, `183` | 有凭据测试带同源; 无凭据/错令牌测试故意无头 | 保持; 这正是无头回环应 401 的回归. |
| `test/p0fix.mjs` | `95` waitUp, `180, 187, 307-310, 331-332` 无头读 | 本应本机页面 | 给这些请求加 `sec-fetch-site: same-origin`; `login` (`359`) 可保留无头或加同源; 远端 cookie 用例 (`385, 405`) 保持无 Origin 以验证远程认证. |
| `test/p0-gate.mjs` | `85` waitUp, `144, 146` 无头读; `local` 头其余 | 同上 | 给 3 处加同源头; `scram`/`account` 已有头. |
| `test/p1lock.mjs` | `request` (`34-45`) 所有 `/api/config`, `/api/list` 无头 | 自起实例探活与读 | 在 `request` 默认头加 `Host: 127.0.0.1:port` 与 `'Sec-Fetch-Site': 'same-origin'`; `/api/shutdown` 令牌不受影响. |
| `test/cachecheck.mjs` | `get` (`66-68`), `jget` (`186-193`), `postJson` 已有同源 | 无头取 `/index.html`, `/settings`, `/api/thumbcache` | `get`/`jget` 默认加 `Host` + `Sec-Fetch-Site: same-origin`. |
| `test/docacheck.mjs` | `gz`/`plain` (`66-67`), 就绪 `136` | 无头取 `/`, `/settings` | `gz`/`plain` 默认合并 `page` 头; 就绪请求可加 `page`. |
| `test/gzipcheck.mjs` | `get` (`37-39`), `gz`/`plain` (`72-73`), `108` | 无头取静态资源 | `get` 默认加 `Host` + `Sec-Fetch-Site: same-origin`. |
| `test/shutdowncheck.mjs` | `waitUp` (`90-94`), raw `/file` (`172-173`) | 无头 `/favicon.svg` 期望 200; raw `/file` 仅 Host | `waitUp` 用 `page(port)`; raw `/file` 增加 `Sec-Fetch-Site: same-origin`; `/api/stats` 管线请求已有同源. |
| `test/gracetailcheck.mjs` | `waitUp` (`94-97`), `req` (`78-92`) | 无头 `/favicon.svg` 期望 200 | `waitUp` 加 `Host` + `Sec-Fetch-Site: same-origin`. |
| `test/exccheck.mjs` | `waitUp` (`118-121`), 衰减请求 (`175`) | 无头 `/favicon.svg` 期望 200 且用于成功请求衰减 | 两处加 `page(port)`; 否则 401 不触发 `noteReqOk`. |
| `test/trayhealthcheck.mjs` | `httpGet` (`55-66`), `278, 299` | 带 `Sec-Fetch-Site: same-origin` 与 Host 回环 | 保持; 这是令牌/本机页面通道回归. |
| `test/transcodecheck.mjs` | `req` (`197-200`), `postJson` 令牌, `bareReq` (`602-603`), blocker (`645, 662`) | 大量无头内容 GET | `req` 默认加 `Host` + `Sec-Fetch-Site: same-origin`; `bareReq` 与 blocker 同样加; `postJson` 令牌保留. |
| `test/playcancel.mjs` | `req` (`104-107`) | 无头内容接口 | 默认加 `Host` + `Sec-Fetch-Site: same-origin`. |
| `test/perfcheck.mjs` | `get` (`25-28`) | 无头 `/index.html` | 默认加 `Host` + `Sec-Fetch-Site: same-origin`. |
| `test/channels.mjs` | `H` (`136`), `waitUp` (`138-141`) | 已有同源头 | 无需改. |
| `test/admit.mjs`, `test/refusecard.mjs` | `H` (`195` / `98`) | 已有同源头 | 无需改. |
| `test/capcheck.mjs` | `HDR`/`getThumb` 已有同源; 就绪 `128` `fetch(s.base)` 无头 | 无头读 `/` 期望 ok | 就绪请求加 `Sec-Fetch-Site: same-origin` (或改判 `status < 500`). |
| `test/numcheck.mjs` | `HDR` 已有同源; 就绪 `96` 无头 | 同上 | 就绪加同源头. |
| `test/logpoll.mjs`, `test/logboundcheck.mjs`, `test/setwrite.mjs`, `test/setovroot.mjs`, `test/mobmenu.mjs`, `test/widecheck.mjs`, `test/tmodel.mjs`, `test/landscapecheck.mjs`, `test/vresize.mjs`, `test/tmodel-phone.mjs` | 各自就绪检查 (`logpoll:106`, `logboundcheck:90`, `setwrite:85`, `setovroot:100`, `mobmenu:88/100`, `widecheck:84`, `tmodel:58`, `landscapecheck:74`, `vresize:99`, `tmodel-phone:64`) | Node `fetch(BASE)` 无头期望 ok | 加 `headers: { 'Sec-Fetch-Site': 'same-origin' }` (或判 `status < 500`); 浏览器页内 fetch 由真实浏览器发头, 不需改. |
| `test/sbrealtime.mjs` | `pokeAudit` (`183-190`) | 无头 POST `/api/admin/challenge`, 依赖 local 来源绕过 remoteEnabled 产生审计 | 加 `Sec-Fetch-Site: same-origin` (及可选 Origin), 否则新逻辑下 remoteEnabled=false 时 403 无审计. |
| `test/p1check.mjs` | 设备 Chrome + `post` fetch | 真实浏览器自动带同源头; 远程内容/管理走同源 fetch | 复核登录页/管理登录在真实浏览器头下通过; 无需改夹具. |
| `test/selftest.js` | 桩服务 | 非真实服务 | 不涉及. |

## 6. 行为变化清单

有意收紧 (`[读码 + 推断]`, 实施后以实测为准):

1. 回环 TCP 来源单独不再等于本机超级用户. 必须同时满足: 回环来源 + 回环 Host + 同源证据 (Sec-Fetch-Site same-origin, 或 Origin/Referer 与 Host 自洽) 或有效托盘令牌. 影响: 无头 curl/脚本/旧测试直连 `/api/list`, `/api/thumb`, `/file`, `/api/cover`, `/api/probe`, `/api/fileinfo`, `/api/play/status`, `/api/subtitle` 等将得到 401/403, 除非带同源头或 `x-local-token`.
2. 回环来源 + 非回环 Host (DNS rebinding 域名, 机器 LAN IP, 主机名) 不再免密; 走正常内容认证/远程管理认证. 这是 Q-01 的核心修复.
3. 显式跨站来源 (Origin 不匹配或 Sec-Fetch-Site 为 cross-site/same-site) 不再获得任何本机免密; 建议对内容/管理 API 直接拒绝 403/401, 即使同时带 Cookie 或管理 sid.
4. 无 Origin/Referer/Sec-Fetch-Site 的回环请求不再免密; 需要令牌. 本机浏览器地址栏打开 `/` `/settings` 通过文档导航豁免保持可用; 但地址栏直接打开 `/api/*` 或 `/file` 不再免密.
5. `isLocalPageRequest` 在 Sec-Fetch-Site 存在时忽略外站 Origin 的短路漏洞关闭; 所有入口对同时存在的信号做一致性校验.
6. `x-local-token` 仅在回环来源 + 回环 Host (+ 建议非显式跨站) 生效. `/api/shutdown` 以前只要令牌正确即放行, 现在非回环来源或错误 Host 即使持令牌也 403. 托盘仍走 `127.0.0.1` + 回环 Host, 不受影响.
7. `/api/config` 的 `me.viaLocal` 在来源不可信的回环请求上由 true 变为 false; 前端本机判断更准确.
8. `/api/admin/challenge` 与 `/api/admin/login`: 回环但无同源证据且 `remoteEnabled=false` 时, 以前可拿 salt/登录, 现在拒绝 (401 或 403 remote-off). 本机同源页面调用与远程开启后的正常浏览器登录保持.
9. `/api/sync/events` 心跳复核覆盖 Host/Origin 与统一令牌校验; 远程心跳也复核 Host/Origin. 既有连接在头部不变时行为不变.
10. `/api/login` 与 `/api/logout` 增加显式跨站拒绝; 正常同源登录/退出与无头脚本 (无 Origin) 登录保持 (建议策略).
11. 直接链接 `/file?rel=&k=` 保持非浏览器播放器可用; 若采用 `hostAllowed && !explicitCrossSite` 门槛, 错误 Host 或跨站来源的直链请求也会被拒绝. 本机签发直链的 `user:null` 仅是该文件的权限范围, 不升级为 local/admin principal.
12. `prevOpen` 的判定随 principal 统一; 若采用建议的 `auth === 'local-page'`, 令牌仍不能触发本机 explorer (与现状一致); 若改为允许令牌, 需明确记录为有意变化.
13. 反向代理/自定义域名/TLS 终止场景: 若 Host 不在 `adminHostNames` 或 `Origin` 与 `socket.encrypted` 推导的协议不一致, 本机免密与远程管理员 Host 校验会失败. 这是计划预期收紧的一部分; 迁移方式是直接使用本机回环地址或局域网 IP 正常认证, 不要依赖异常 Host/Origin 免密.

保持不变:

- 正常本机同源页面 (含真实 Chrome 的 `fetch` 同源头) 的管理与内容访问.
- 托盘令牌调用 `/api/config`, `/api/stats`, `/api/thumbcache`, `/api/roots`, `/api/shutdown`.
- 局域网 IP 正常内容认证 (fb-sid, Basic), 远程管理员 SCRAM + `X-Admin-Sid` + 权限矩阵, `remoteEnabled` 默认关闭语义.
- `remoteEnabled=false` 时远程管理员 challenge/login 返回 403 remote-off.
- `admPerm` 的 19 项权限与 `sessionsView` 直接读全局 `remotePerms` 的现状.
- 会话撤销, 退避, 审计字段与权限响应形状 (除 `via` 判定来源更准确外).

## 7. 测试设计

### 7.1 新增 Q-01 专项测试

建议新增 `test/q01trust.mjs` (可在 `test/runall.mjs` SUITES 登记 id `q01trust`, `base:false`, 自起临时实例, 临时 `LANSHELF_DATA`/`LANSHELF_CACHE`/`LANSHELF_LOG_DIR`/`LOCALAPPDATA`, 端口选未占用且符合 runall 端口提取规则, 如 8980; 不依赖真实 8787/真实配置). 结构:

- 夹具: 临时共享根含 `夹具/hello.txt`, 可选小 PNG; 从临时 `localappdata/LanShelf/local.token` 读取令牌; `lanIp()` 取首个非 internal IPv4, 无则用 `127.0.0.2` 仅作 Host 字符串时需注意 hostAllowed 不认 `127.0.0.2`; 远程源用 `localAddress: '127.0.0.2'`.
- 阶段 A (无用户实例):
  1. 本机同源: `src=127.0.0.1`, Host `127.0.0.1:PORT`, `Sec-Fetch-Site: same-origin`; `/api/list?dir=` 200, `/file?rel=夹具/hello.txt` 200 字节一致, `/api/config` 200 且 `me.viaLocal===true`, `/api/config?full=1` 200, `/api/stats` 200, `/api/browse` 200.
  2. 文档导航: 同源地址栏头 `Sec-Fetch-Site: none`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, `Accept: text/html`; `GET /` 与 `/settings` 200; 同样头 `GET /api/list` 与 `/file` 401/403; `GET /api/thumb` 401/403.
  3. 错误 Host: 回环源, Host `evil.example.com:PORT`, `127.0.0.1.evil.com:PORT`, `localhost.evil.com:PORT`, `192.168.x.x:PORT` (若有 LAN IP); 带 `Sec-Fetch-Site: same-origin` 与不带; `/api/list`, `/file`, `/api/thumb`, `/api/config`, `/api/config?full=1`, `/api/users`, `/api/stats`, `/api/browse`, `/api/log`, `/api/sync/events` 全部 401/403 且响应不含夹具文件名/目录项; `/` 也不得返回本地应用内容 (应为 401/403 或登录页).
  4. 跨站 Origin: 回环源, 回环 Host; 组合 (a) `Origin: http://evil.example.com` + `Sec-Fetch-Site: cross-site`; (b) `Sec-Fetch-Site: same-site`; (c) `Sec-Fetch-Site: same-origin` + `Origin: http://evil.example.com` (旧短路漏洞); (d) `Origin: http://evil.example.com` 仅此一个; 全部 401/403, 无数据.
  5. 无 Origin/Referer/Sec-Fetch: 回环源, 回环 Host; `/api/list`, `/file`, `/api/thumb`, `/api/config`, `/api/stats` 401/403; 带 `x-local-token` 后 `/api/config?full=1` 200, `/api/list` 200, `/api/stats` 200.
  6. 旧浏览器兜底: 仅 `Origin: http://127.0.0.1:PORT` 200; 仅 `Referer: http://127.0.0.1:PORT/` 200; `Origin` 为 `http://127.0.0.1:OTHERPORT` 或 `http://localhost:PORT` (Host 为 127.0.0.1) 401/403.
  7. 令牌对照: 回环 + 回环 Host + 有效 token (无任何 Origin/Referer/Sec-Fetch) -> `/api/config?full=1`, `/api/stats`, `/api/users` GET, `/api/roots` GET, `/api/thumbcache` GET, `/api/sync/events` (连接后立即 destroy) 200; 错误/短/空 token -> 401 (管理) 或 403 (shutdown); token + 错误 Host -> 401/403; token + 跨站 Origin -> 401/403 (若采用建议); token + `src=127.0.0.2` -> 401/403; token + `src=127.0.0.2` 调 `/api/shutdown` -> 403.
  8. `/api/shutdown`: GET 405; POST 本机同源页面无 token 403 `local-token-required`; POST 错误 Host + 正确 token 403; 最后正确 token + 回环 Host 200 并等待退出; 退出码 0.
- 阶段 B (有用户/远程对照, 可在同一实例先建号再测, 或第二实例):
  1. 用本机同源 `POST /api/users` 建 viewer 与 admin 账号 (口令用测试随机值或环境变量; 仓库内不写基线口令, 遵循凭据纪律; 可用随机生成并只存内存/临时目录).
  2. 局域网 IP 无凭据: `src=127.0.0.2`, Host `${lanIp()}:PORT`, `Sec-Fetch-Site: same-origin`; `GET /api/list`, `/file`, `/api/thumb` -> 401 `login-required` (HTML/JSON 视 Accept), 不含数据; `GET /` -> 401 登录页.
  3. 局域网 IP 内容登录: `POST /api/login` 同源头 -> 200 + `Set-Cookie: fb-sid`; 带 Cookie 访问 `/api/list` -> 200 且按权限过滤; 无同源但带 Cookie 的远程请求 -> 200 (若保留远程无头脚本兼容).
  4. 局域网 IP + 显式跨站 Origin -> 401/403, 即使带 Cookie.
  5. 远程管理员: `remoteEnabled=false` 时 LAN 源 challenge -> 403 `remote-off`; 本机同源开启 `remoteEnabled=true`; LAN 源 SCRAM challenge/login 同源头 -> 200 sid; 带 `X-Admin-Sid` + 同源头访问 `/api/admin/sessions` 200; 错误 Host/跨站 Origin -> 401.
  6. `me.viaLocal` 对照: 本机同源 `/api/config` -> true; 回环无同源但带 viewer 的 `fb-sid` (或 LAN 源带 Cookie) -> 200 时 `me.viaLocal===false`; 回环无同源无凭据 -> 401.
  7. 直链 `/file`: 本机同源 `/api/fileinfo?rel=夹具/hello.txt` 取 `direct`; 用 `src=127.0.0.2`, Host `${lanIp()}:PORT`, 无 Origin/Referer/Sec-Fetch 访问该直链 -> 200; 用错误 Host `evil.example.com:PORT` 访问 -> 若采用 hostAllowed 门槛则 403/401; 仅用 k 访问 `/api/config` 仍 401/403 (不升格).
  8. `/api/sync/events`: 本机同源 200; 本机无同源无 token 401; token 200; 错误 Host 401.

断言注意:
- 不把跳过计为通过; 测试输出统一 `通过 N 条, 失败 N 条` 或现有风格.
- 负向响应只断言状态码与"不含目录/文件名/文件字节", 不依赖错误文案细节 (除非要固定 `code`).
- 测试结束后用正确令牌 `/api/shutdown` 优雅退出, 失败则 kill 并清理临时目录.
- 口令只用随机测试值或环境变量, 不写入仓库/文档.

### 7.2 现有套件与回归命令

实施后建议至少执行 (按 lead 安排; 本分析阶段未运行这些需要端口/服务的测试):

- 语法: `node --check server.js` (本阶段已执行, 退出 0).
- 新增专项: `node test/q01trust.mjs`.
- 认证/安全: `node test/admcheck.mjs`, `node test/admsec.mjs`, `node test/admui.mjs`, `node test/synclive.mjs`, `node test/statscheck.mjs`, `node test/shutdowncheck.mjs`, `node test/gracetailcheck.mjs`, `node test/trayhealthcheck.mjs`.
- 受影响自起实例: `node test/p0fix.mjs`, `node test/p0-gate.mjs`, `node test/p1lock.mjs`, `node test/transcodecheck.mjs`, `node test/cachecheck.mjs`, `node test/docacheck.mjs`, `node test/gzipcheck.mjs`, `node test/playcancel.mjs`, `node test/perfcheck.mjs`, `node test/exccheck.mjs`, `node test/capcheck.mjs`, `node test/numcheck.mjs`, `node test/channels.mjs`, `node test/admit.mjs`, `node test/refusecard.mjs`.
- 浏览器/UI 回归: `node test/setcheck.mjs`, `node test/sethash.mjs`, `node test/setwrite.mjs`, `node test/setovroot.mjs`, `node test/mobilecheck.mjs`, `node test/widecheck.mjs`, `node test/landscapecheck.mjs`, `node test/mobmenu.mjs`, `node test/tmodel.mjs`, `node test/e2e.mjs`, `node test/logpoll.mjs`, `node test/logboundcheck.mjs`, `node test/sbrealtime.mjs`, `node test/sbrepaint.mjs`, `node test/sbdeskfull.mjs` 等 (以 `test/runall.mjs` 分组为准).
- 文档/静态门禁: `npm run check:doc` (含 fwlint, commentlint, versionlint, themelint, partlint, changeloglint); `node test/bomlint.mjs`; `git diff --check`.
- 最终全量隔离: `node test/runall.mjs --iso` (由 lead 在写入完成后安排; 注意基线全量正在后台运行, 本阶段不要抢端口或启动服务).

## 8. 风险与未决点

1. 地址栏文档导航与 "无 Origin/Referer" 拒绝的边界 (高优先级).
   - 真实 Chrome 从地址栏打开 `http://127.0.0.1:PORT/` 或 `/settings` 时, 通常 `Sec-Fetch-Site: none`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, 无 Origin/Referer. 如果所有本机免密一律要求同源证据, 主页/设置页首屏会 401/403, 所有浏览器套件失败.
   - 建议: 仅对 GET/HEAD 文档路由 `/`, `/settings`, `/index.html`, `/settings.html` 允许 `documentNavigation` 作为 local-document; 不给 `/api/*`, `/file`, `/api/thumb` 等任何数据或副作用接口豁免. 需 lead 确认是否还要校验 `Accept: text/html` 或 `Sec-Fetch-User: ?1`, 以及是否允许 `HEAD`.
   - 若 lead 要求连 `/` 也必须同源, 则浏览器地址栏打开会失效, 与验收标准 "回环地址, 正确 Host, 同源页面的正常本机访问保持可用" 冲突, 不推荐.

2. `/file` 直链 `k` 的能力边界 (高优先级).
   - 直链是 bearer capability, VLC/nPlayer 没有浏览器 Origin/Sec-Fetch. 若强制 `sameOrigin` 会破坏直链播放.
   - 建议: 对 `k` 路径不要求 `sameOrigin`, 但要求 `hostAllowed && !explicitCrossSite`; 不接受非回环源? 直链就是给局域网设备用的, 所以必须允许非回环源; 只校验 Host 白名单与不跨站. 若保留无 Host 限制的纯 capability, 需接受 "错误 Host 下带有效 k 仍可读该单文件" 的验收差异. 请 lead 定夺.
   - 本机签发直链的 `user:null` 与 local 超级用户同值; 必须确保只在 `/file` 的 `viaToken` 分支使用, 不得让 `resolvePrincipal` 把 `fileToken` 当 local.

3. 远程内容 Host 校验范围与 IPv6/反向代理 (中高).
   - 若对远程内容也强制 `adminHostNames`, 当前不含非回环 IPv6, 且自定义反向代理 Host/HTTPS 终止会导致 Origin 与 `socket.encrypted` 不一致. 可能破坏正常远程访问.
   - 建议: 本机免密与管理员入口强制 `hostAllowed`; 远程内容认证只拒绝 `explicitCrossSite`, 保留现有 Host 行为; 或先扩展 IPv6 与可信 Host 配置再统一强制. 请 lead 明确 Q-01 是否包含远程内容 Host 白名单.

4. 远程管理员/无头管理脚本是否要求同源证据 (中).
   - 现状 `isAdminOriginOk` 允许 Origin 与 Sec-Fetch-Site 都缺失; `admcheck` 的 `adminLogin()` 默认无头. 若统一为 "必须同源", 这些脚本与测试需补 `Sec-Fetch-Site: same-origin`. 建议保留管理入口 "不跨站 + Host 白名单" 策略 (与现状一致), 仅本机免密要求同源或令牌; 如需更严, 在报告中列明行为变化并同步测试.
   - `/api/admin/challenge` 与 `login` 在本机 `remoteEnabled=false` 时是否继续允许无 Origin 的回环请求? 按计划不应; 需在测试中覆盖 `sbrealtime` 等依赖审计的夹具并补同源头.

5. 旧浏览器/隐私设置缺少全部来源头 (中).
   - Safari < 16.4 无 Sec-Fetch, 依赖 Referer; 若浏览器扩展/Referrer-Policy 去掉 Referer, 同源 fetch 也可能无 Origin/Referer. 此时本机页面会被判匿名; 可迁移为托盘令牌或登录, 但需在行为变化/README 说明.
   - 也可考虑同源 fetch 的 `Origin` 并非所有 GET 都带; 实测 Chrome 同源 fetch GET 通常只带 Sec-Fetch-Site, 无 Origin. 因此 `Sec-Fetch-Site` 与 Referer 两条都必须保留.

6. `resolvePrincipal` 同步/异步与 `checkAuth` 的职责 (中).
   - Basic 校验是异步 PBKDF2, `requireAdmin` 是同步; 需选定实现形态. 建议同步核心 + `checkAuth` 异步补充 Basic; 或者把 `checkAuth` 改为 `await resolvePrincipal(req)` 且 `requireAdmin` 调 `resolvePrincipalSync`. 无论哪种, 必须只有一个 `evaluateSource` 和一个 `resolvePrincipal` 逻辑, 不得让 `requireAdminInner` 与 `checkAuth` 各自维护分支.

7. 测试夹具更新量大, 容易漏项 (中高).
   - 第 5.2 节列出的 20+ 个测试文件/辅助函数在无头回环请求下会从 200 变 401/403; 必须与产品改动同批更新. 尤其是 `exccheck` 的成功请求衰减 (401 不衰减), `sbrealtime` 的 `pokeAudit` (无审计), `cachecheck`/`gzipcheck`/`docacheck` 的静态资源 200/304 断言, `p1lock` 的启动探活, 以及所有浏览器套件的就绪检查.
   - 负向测试 (statscheck 无凭据/错令牌, admsec 跨站/错误 Host) 应保留无头形态, 不要统一加默认头把负向用例洗绿.

8. 状态码与错误码一致性 (低中).
   - 错误 Host/跨站/无来源对内容接口应返回 401 还是 403, 管理接口 401 还是 403, 需在契约与测试固定. 建议内容匿名 401 `login-required`, 无用户 403 `noaccount`, 显式跨站 403 `untrusted-origin`, 管理 401 `admin-required`/403 `remote-off`, shutdown 统一 403 `local-token-required`. 不要向未认证请求泄露内部原因细节.

9. `prevOpen` 与令牌 (低).
   - 现状 `isLocalPageRequest` 不认令牌, 建议保持令牌不触发 explorer; 若 lead 认为托盘令牌等价本机管理员应允许, 需更新测试与行为清单.

10. `adminHostNames` 的 IPv6 与尾点 Host (低中).
    - 非回环 IPv6 不在白名单; Host `localhost.` 尾点不被接受; 端口剥离正则对 `[::1]:port` 正常, 对未加括号 IPv6 不符合 HTTP Host 语法. 可在实现时统一解析函数并补测试, 但不要顺手扩大白名单超出计划范围.

11. `localToken` 存储与权限 (低).
    - 令牌文件在 `%LOCALAPPDATA%/LanShelf/local.token`, `writeTokenFile` 尝试 `icacls` 收紧 ACL; 本轮不改存储位置与格式. 统一比较函数需处理非字符串/数组头, 避免 `timingSafeEqual` 抛错导致 500.

12. 监控/审计字段变化 (低).
    - `adminAudit` 的 `via` 从裸 `isLocalRequest` 改为 principal.viaLocal; 依赖审计日志的测试 (`admsec`, `p0fix`, `sbrealtime`) 需复核; 合法本机同源与托盘行为不变, 仅不可信回环请求不再记成 local.

13. `resolvePrincipal` 缓存与 `adminSessionFrom` 续期 (低).
    - 同一请求多次 `requireAdmin` 调用若缓存 principal 可避免多次 `adminSessionFrom` 滑动续期; 但不要跨请求缓存; 注意 `adminSessionFrom` 对 IP mismatch 会写审计, 重复调用会重复审计.

14. 直接链接与 `/api/fileinfo` 的 `direct` 字段 (低).
    - 直链生成仍用 `fileToken(rel, st, user)`; 若后续收窄直链 Host, `/api/fileinfo` 返回的 URL 仍是相对路径 `/file?...`, 由客户端按当前 Host 访问; 不受影响.

## 9. 证据索引

| 断言 | 证据 | 强度 |
| --- | --- | --- |
| `isLocalRequest` 只认回环 TCP, `checkAuth` 直接授予本机身份 | `server.js:1896-1932`, `10005-10014` | `[读码]` |
| `isLocalPageRequest` 短路忽略同时存在的 Origin | `server.js:10056-10071` | `[读码]` |
| `isAdminOriginOk` 与 `isLocalPageRequest` 两套口径 | `server.js:2459-2469`, `10056-10071` | `[读码]` |
| `requireAdminInner` 本机分支 token/isLocalPageRequest | `server.js:2485-2498` | `[读码]` |
| `handleAdminApi` challenge/login Host/Origin 与 remote-off | `server.js:2770-2828` | `[读码]` |
| `/api/shutdown` 只认令牌无回环/Host 检查 | `server.js:10346-10358` | `[读码]` |
| `me.viaLocal` 回退裸 `isLocalRequest` | `server.js:11349-11358` | `[读码]` |
| `handleSyncEvents` / `syncAdminStillValid` 令牌与心跳复核 | `server.js:2540-2569`, `2628-2668` | `[读码]` |
| 内容认证闸与 `/file` 直链 | `server.js:10360-10391`, `12324-12329` | `[读码]` |
| 内容/管理路由分布 | `server.js:10271-12673` | `[读码]` |
| 托盘调用路径与令牌读取 | `tray.ps1:105-107`, `126-139`, `194-205`, `282/310/543/707/711/716`; `tray-supervisor.ps1:160-169`, `316` | `[读码]` |
| 测试夹具无头回环请求与就绪检查 | 第 5.2 节所列文件与行 | `[读码]` |
| 基线提交与工作区状态 | `git log -1` = `a15d1c7a8066651821a838ce5bad87adabedf82b`; `git status --short` 仅未跟踪任务包目录 | `[实测]` |
| `server.js` 语法 | `node --check server.js` 退出 0 | `[实测]` |
| 计划 Q-01 三步与验收六类来源 | `docs/work/T-20261218-04/brief.md`; 桌面计划 Q-01 段落 | `[文档]` |

## 10. 分析阶段边界

- 本阶段仅写 `docs/work/T-20261218-04/analysis.md` 并更新 `docs/work/T-20261218-04/status.md`; 未修改 `server.js`, `test/`, `public/`, `src/`, `docs/current/` 或其他任务包.
- 未启动服务, 未运行全量或需要端口的测试; 仅执行只读读取与 `node --check server.js`.
- 待 lead 审阅第 8 节未决点并授权后, 再按第 5 节同步调用点与测试, 补 `report.md` 并进入独立验收.
