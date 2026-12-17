# 当前架构契约入口

状态: current

适用范围: 本仓库当前有效的架构约束和阅读入口.

最后核对: 2026-12-17

本文件只给阅读地图和当前约束, 不复制历史事故和旧方案. 它不替代源码, 也不把注释提升为规格.

## 1. 定位

LanShelf 是 Windows 单机局域网文件浏览与播放服务. 默认由 `tray.ps1` 作为托盘宿主启动 `server.js`, 浏览器访问 `/` 与 `/settings`, 托盘只负责进程, 图标, 菜单和系统级动作.

当前版本以 `package.json` 的 `version` 和 `server.js` 的 `APP_VERSION` 为准; 两处一致性由 `versionlint.mjs` 检查.

## 2. 运行时拓扑

```text
启动托盘.vbs
  -> tray.ps1
      -> node server.js
          -> HTTP 路由
          -> 内存状态: 用户, 会话, 缓存, 队列, 索引, 搜索, 任务
          -> 文件系统: config/ 配置, 日志, 临时目录, 用户共享根
          -> 子进程: ffmpeg, ffprobe, PowerShell 缩略图/Everything 桥接
  -> 浏览器
      -> /       主页文档
      -> /settings 独立设置页文档
```

`server.js` 当前是单进程 Node 服务. 它没有面向多进程的会话, 任务, 配置或缓存协调; 不要把同一数据目录的多实例行为当成已支持能力.

## 3. 服务端分区

按 `server.js` 的职责看:

- 配置与持久化: 原子写, JSON 配置, 用户/文件夹/主题/搜索/缩略图配置.
- `src/config-store.js` (T-20261216-03): 第一项提取出的服务端模块边界, 承载配置持久化基础设施 `writeFileAtomic` (先写 `.tmp` 再 rename, 失败清理并抛出, 成功后回调广播), `persistCfgOrThrow` (包装为 `httpStatus=500` 与 `httpMessage` 并记日志), `sendCfgSaveError` (持久化错误转响应, 其他错误原样抛出). 模块通过 `createConfigStore({ fsImpl, onWritten, log })` 注入文件系统, 广播回调与日志, 不读取 `server.js` 私有状态; `server.js` 保留同名薄转发函数, 归一化规则, 配置读取与内存缓存提交仍在 `server.js`. `docacheck` 与 `trayhealthcheck` 的临时 app 副本会一并复制 `src/`.
- `src/session-store.js` (T-20261216-04): 第二项模块边界, 承载管理会话 (`adminSessions`), 内容会话 (`contentSessions`) 与 SCRAM 挑战记录 (`adminChallenges`) 三份内存状态及其规则: 创建, 读取, TTL 过期, 上限淘汰, IP 绑定, 角色实时校验, keyEpoch 绑定, 按账号/公开标识/谓词删除, 列表现算, 挑战一次性存取与 60 秒清扫定时器, `contentCookie` 构造. 通过 `createSessionStore({ ipOf, uaOf, cookieOf, findUser, roleOf, isAdminRole, keyEpochOf, adminCfg, audit, log, diag, now, timers })` 注入依赖, 模块只 require 内置 `crypto`. `server.js` 用解构引用保留常量与函数名, 路由改调 `listAdminSessions`, `dropAdminSessions`, `clearAdminSessions`, `peekAdminSession`, `removeAdminSession`, `addChallenge/getChallenge/deleteChallenge`; SCRAM 密码学 (`adminChallenge`, `adminLoginVerify`) 与 `userKeyEpoch` 算法仍留在 `server.js`.
- `src/cache-policy.js` (T-20261216-05; 上限口径整改 T-20261217-03): 第三项模块边界, 承载播放转封装缓存的上限策略与清理计划: `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与上限常量 (`CAP_MODES`, `DEFAULT_CAP_*`, `CAP_FLOOR_GB`, `CAP_CEIL_MIN_GB`, `CAP_CEIL_MAX_GB`, `CAP_FIXED_MIN_GB`, `CAP_RATIO_MIN`, `CAP_RATIO_MAX`, `GB`, `DEFAULT_PLAY_RE`). 通过 `createCachePolicy({ getThumbCfg, cacheFreeBytes, eachCacheFile, log, invalidateCacheStat, playCacheMax, fsp, fmtBytes, playRe })` 注入依赖, 模块只 require 内置 `fs/promises`; `PLAY_CACHE_MAX` 环境变量解析仍由 `server.js` 在启动时读一次后传入. `server.js` 保留同名薄转发与常量解构引用; 自动清理调度 (`cleanOldThumbs`, `runAutoClean`, `autoCutoffMs`, `expiredCache`, `anyAutoOn`) 仍在 `server.js`. `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs` 的 `sliceFn` 改为从 `src/cache-policy.js` 切策略函数, 沙箱桩与参考实现对拍不变.
- `src/task-registry.js` (T-20261216-07): 第四项模块边界, 承载任务注册与调度: 缩略图生成队列 (`genQueue`/`genActive`/`withGenSlot`/`pump`), 转封装队列 (`playQueue`/`playActive`/`withPlaySlot`/`pumpPlay`), 在途任务共享表 `inFlight`, 转封装任务表 `playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort`, 以及 `playJobsSnapshot`, `notePlayDone`, `playQueueInfo`, `runningBlocking`, `findPlayJob`, `cancelPlayJob`, `countActiveConversions` 与队列计数访问器 (`getGenActive`/`getGenWaiting`/`getPlayActive`/`getPlayWaiting`/`queueCounts`). 通过 `createTaskRegistry({ log, playTarget, toRel, genConcurrency, playConcurrency })` 注入依赖, 模块只 require 内置 `path`; 六份状态容器以模块返回的同一引用解构给 `server.js` 调用点使用. `server.js` 保留 `notePlayDone`/`playJobsSnapshot` 同名薄转发 (dpcheck 结构钉子按文本匹配) 与 `playQueueInfo`/`runningBlocking`/`findPlayJob`/`cancelPlayJob`/`withGenSlot`/`withPlaySlot`/`inFlight`/`playJobs`/`playProg`/`playLoss`/`playDone`/`playAbort`/`PLAY_QUEUE_MAX`/`PLAY_JOB_TTL_MS`/`PLAY_ERR_TTL_MS`/`PLAY_DONE_MAX` 解构引用; `ensurePlayable`/`convertPlayable`/`playStatus`/`playTarget` 等业务与媒体逻辑仍在 `server.js`, 队列现状引用改为 `taskRegistry` 访问器. `GEN_CONCURRENCY` 与 `PLAY_CONCURRENCY` 仍在 `server.js` 读取 (`PLAY_CONCURRENCY` 可由环境变量覆盖) 后传入.
- `src/server-lifecycle.js` (T-20261216-08): 第 4 阶段第一步提取的服务生命周期边界, 承载优雅关闭状态与流程 (`DRAIN_MAX_MS`, `isDraining`, `beginShutdown`). 通过 `createServerLifecycle({ log, diag, getServer, getSyncClients, closeSyncClient, getPlayAborts, onBeforeExit, exit, drainMaxMs })` 注入依赖, 模块零 require. `server.js` 创建 `lifecycle` 后解构 `DRAIN_MAX_MS`/`isDraining`/`beginShutdown`; `handle()` 的排空判断改为 `isDraining()`; 退出前清理 (`sweepOwnCacheTmps` 与 `shutdown tmp sweep` 诊断行) 经 `onBeforeExit` 注入, 语义不变. 顺序仍为 SSE 收尾 -> abort 运行中的 ffmpeg -> `server.close` -> `closeIdleConnections` -> 硬上限 `closeAllConnections` + `finish('timeout')`; 同步异常走 `finish('error')`; 幂等与退出码归一未变.
- 登录与用户: 内容登录 Cookie, Basic, PBKDF2/SCRAM 派生值.
- 远程管理员通道: SCRAM 风格挑战-响应, 自定义头会话, 权限矩阵, 审计, 失效广播.
- 权限与路径: 共享文件夹, 逐层覆盖规则, 路径解析, 符号链接边界.
- 目录与搜索: 目录列表缓存, 搜索索引, Everything 可选桥接.
- 媒体: 图片/视频缩略图, ffmpeg 转封装/转码, 字幕抽取, 缓存清理与准入.
- HTTP: 静态页面, 内容接口, 管理接口, SSE 失效事件, 关闭入口.

这些分区目前主要靠函数命名, 注释和 `PROJECT-MAP.md` 定位; `PROJECT-MAP.md` 是生成索引, 只用于找函数, 不是事实来源.

## 4. 认证与权限边界

当前实现区分两条通道:

- 内容通道: `fb-sid` Cookie 或 Basic, 用于页面, 文件, 缩略图, 播放等读取.
- 管理通道: `X-Admin-Sid` 自定义头, 用于 `/api/admin/*` 和受保护的管理接口.

本机回环地址 `127.0.0.1`, `::1`, `::ffff:127.0.0.1` 在 `server.js` 中作为本机身份; 远程请求要经过内容认证和远程管理权限. 实际判定顺序, Origin/Host 校验, 会话撤销和每个路由的权限闸, 以当前源码与对应测试为准.

共享文件夹权限采用逐层可见规则; 未授权路径按不可见处理. 文件夹配置损坏时不能静默回退到默认根.

### 4.1 远程管理员权限单项表 (T-20261216-23 核对, 以 `server.js` 的 `ADMIN_PERM_DEFAULTS` 为准)

本机请求 (viaLocal: 同源页面 / 托盘令牌) 永远放行. 远程管理员除 `sessionsView` 外的 18 项经 `admPerm(req, key)` 判定: 该账号在 `admin.json` 的 `userPerms` 里有单独清单就用它, 否则继承全局 `remotePerms[key]`. `sessionsView` 例外: `/api/admin/sessions` 直接读全局 `remotePerms.sessionsView` (不走 `admPerm`, 也不读按账号 `userPerms`). 权限项共 19 个: 默认开启 6 个, 默认关闭 13 个. 下表按源码逐项核对 (`[读码]` + `[实测]` 见 `docs/work/T-20261216-23/report.md`).

| key | 默认 | 含义 (UI 名) | 服务端闸所在 (符号) |
| --- | --- | --- | --- |
| `log` | 开 | 查看脱敏版运行日志 | `/api/log` -> `admPerm(req, 'log')` |
| `logRaw` | 关 | 查看完整版运行日志 (不脱敏) | `/api/log` -> `seeRaw = adm.viaLocal || admPerm(req, 'logRaw')` |
| `audit` | 开 | 查看管理审计 | `/api/admin/audit` GET -> `admPerm(req, 'audit')` |
| `sessionsView` | 关 | 查看全部在线会话 | `/api/admin/sessions` -> `getAdminCfg().remotePerms.sessionsView` (直接读全局清单, 不经 `admPerm`, 不读按账号 `userPerms`) |
| `look` | 开 | 封面图名单维护 | `/api/covers` POST -> `admPerm(req, 'look')` |
| `cache` | 开 | 缓存与清理 (清空 / 换目录 / 自动清理) | `/api/thumbcache` POST -> `admPerm(req, 'cache')` |
| `search` | 开 | 搜索与索引维护 | `/api/searchcfg` POST -> `admPerm(req, 'search')` |
| `play` | 开 | 视频播放 (转码器 / 硬件预检 / FFmpeg 位置) | `/api/playcfg` POST -> `admPerm(req, 'play')` |
| `roots` | 关 | 共享文件夹写入口 (新增 / 修改 / 删除); 读清单不查此项 | `/api/roots` POST -> `admPerm(req, 'roots')`; GET 仅 `requireAdmin` |
| `browse` | 关 | 显示服务器磁盘目录树 | `/api/browse` -> `requireLocalPage(req) || admPerm(req, 'browse')` |
| `browseopts` | 关 | 隐藏系统文件夹 (全局显示开关) | `/api/browseopts` POST -> `admPerm(req, 'browseopts')` |
| `grantRole` | 关 | 设置管理员资格 (授予 / 撤销管理员) | `/api/users` action=role -> `admPerm(req, 'grantRole')` |
| `adminAcct` | 关 | 修改或删除管理员账号 (改密 / 删号) | `/api/users` 非 role 动作 -> `admPerm(req, 'adminAcct')` |
| `chanCtl` | 关 | 开关远程管理 | `/api/admin/config` POST `remoteEnabled` -> `admPerm(req, 'chanCtl')` |
| `sessTtlCtl` | 关 | 会话时限 (开关与两个超时数值) | `/api/admin/config` POST `sessTtl`/`idleMinutes`/`maxMinutes` -> `admPerm(req, 'sessTtlCtl')` |
| `auditDel` | 关 | 删除管理审计 (截断当前审计文件, 轮转副本保留) | `DELETE /api/admin/audit` -> `admPerm(req, 'auditDel')` |
| `kickOthers` | 关 | 下线其他会话 (单条 `?sid=` 与按 `?user=` 踢人) | `DELETE /api/admin/session` -> `admPerm(req, 'kickOthers')` |
| `kickBatch` | 关 | 批量下线 (`?others=1`) | `DELETE /api/admin/session?others=1` -> `admPerm(req, 'kickBatch')` |
| `perms` | 关 | 修改远程管理员权限清单 | `/api/admin/config` POST `perms` / `permReset` -> `admPerm(req, 'perms')` |

说明: 权限项与默认值只在 `server.js` 的 `ADMIN_PERM_DEFAULTS` 维护; 前端权限清单与中文标签在 `public/index.html` 的 `ADMIN_GROUPS` (L17052 起) / `ADMIN_PRIV` (L17137 起), 合并表为 `ADMIN_ALL_ITEMS` (L17194); 本表为便于阅读的镜像, 两者不一致时以代码与实际测试 (`admsec` / `admcheck` / `admui`) 为准. `logRaw` / `sessionsView` / `browse` / `roots` 等项的默认关闭行为由 `admsec` 与 `README` 共同说明. 读类接口不受写权限闸限制的事实: `/api/roots` GET 与 `/api/config?full=1` 只要求管理员 (后者对已登录远程管理员返回完整 `folders`/`overrides`), 不查 `roots`/`browse`.

## 5. 配置与存储边界

- 配置目录默认 `config/`; 程序目录不可写或环境变量覆盖时可重定位. 缓存和配置分开.
- 配置文件写入走临时文件 + rename; 失败语义和内存提交顺序要按当前实现核对.
- `setThumbCfg`, `setSearchCfg`, `setThemeCfg` 由 `persistCfgOrThrow` 先完成落盘再提交内存; `thumbs.json` 与 `search.json` 的管理写路由在写失败时返回 500, 磁盘旧 JSON 与内存旧值保留. `theme.json` 当前没有 HTTP 写入口, 仅在启动初始化时写默认值.
- 用户账号保存派生凭据, 不保存明文密码.
- 运行时日志和审计日志是排障证据, 不等同于配置.

## 6. 媒体与缓存边界

- 缩略图, 字幕, 转封装产物属于可再生缓存; 源文件不在清理范围.
- 缩略图生成和转封装有独立队列, 子进程有超时和停滞保护.
- 转封装/转码有缓存上限和准入判据; 上限计算, 清理计划和准入判断必须按同一口径核对.
- `effectiveCapLimit` 是策略上限的读取入口. `planTrim` 接受由 `admitPlay` 或 `trimPlayCache` 传入的同一数值, 内部缺省同样调用 `effectiveCapLimit`; 环境变量覆盖优先于 `thumbs.json`, 不限模式返回空计划. `/api/play/status` 与直接 `/api/play` 的起任务路径都由 `ensurePlayable` 调用 `admitPlay`; 缓存命中或同键在途任务在准入前直接返回, 不受当前上限重新拦截. 清理可能被占用文件或年龄保护阻断; `convertPlayable` 在清理后重新计算剩余量与策略上限, 仍超限时以 `e.refused='cap'` 终止且不启动 ffmpeg. 启动前全量清理遗留半成品, 服务监听后只执行有年龄保护的周期清理.
- 视频缓存上限口径 (T-20261217-03, D-20261217-01): 新建或缺失字段默认 `capMode=unlimited`, `capCeil=0` (0 表示不设最大值上限), `capRatio=10`, `capFixed=20`; 已存配置不迁移. 范围为比例 1~99, 最大值 0~1048576 GB, 手动值 1~1048576 GB; `CAP_FIXED_MIN_GB=1` 与 `CAP_CEIL_MIN_GB=0` 分离, 额外夹取由 `normalizeThumbCfg` 兜底. `effectiveCapLimit` 在 `auto` 且 `cacheFreeBytes()` 返回 `null` 时返回 `null` 表示不限, 不再退回最大值; 读到可用空间时 `byFloor=max(8 GB, free*capRatio/100)`, `capCeil=0` 不截断, 大于 0 才取 `min(capCeil*GB, byFloor)`; 缺少非有限 `capCeil` 回落默认 0. 读数失败日志按由可读到不可读的状态迁移节流. 可选的 `effectiveCapLimit(freeOverride)` 供服务端同一响应复用一次 statfs 读数. `PLAY_CACHE_MAX > 0` 仍优先并锁定生效模式为 `manual`.
- 视频缓存上限接口与界面: `server.js` 的 `readCapState()` 让 `GET /api/thumbcache` 的 `capMode`, `capLimit`, `capFreeGB`, `capFreeMissing`, `freeBytes` 来自同一份读数; `POST /api/thumbcache` 的 `action='cap'` 回包包含 `capFreeMissing` 与 `capFreeGB`, 前端 `spCapFlush` 回写这两项, 两者不写盘. `capFreeMissing` 仅在生效模式为 `auto` 且 statfs 读不到时为 true. 前端 `spCapPanel` 支持手动与最大值的独立 `[GB|TB]` 视图切换 (localStorage 键 `fb-cap-ceil-unit` / `fb-cap-fixed-unit`, 1 TB = 1024 GB, 存储仍为 GB 整数, 仅切换视图不保存), 自动只读实际上限按精确字节小于 1024 GB 用 GB 取整, 大于等于 1024 GB 用 TB 两位小数; 读不到时显示文本态 `不限` 且标题 `acc-warn`, 与超限告警互斥. `spCapLimitFormula` 输出五分支定稿措辞, `spRenderCache` 的 `capNums` 拒绝空串, 字母, GB 档小数与越界值并恢复原显示. 告警与准入仍用精确字节. 细节与残余风险见 `docs/decisions/D-20261217-01-video-cache-cap-units.md`, 回归见 `test/cachepolicy.mjs` 与 `test/capcheck.mjs`.
- 自动清理和手动清理有范围白名单, 不能把缓存目录之外的文件当成缓存删除.

## 7. 前端边界

`/` 与 `/settings` 共用同一份 `public/index.html` 模板和主脚本. `/settings` 是服务端从主页模板派生出的文档, 不是第二份独立前端.

- `SET_DOC` 区分独立设置页文档和主页文档.
- 设置页的数据同步由顶层 `SyncBus` 统一总线管理.
- SSE 只广播失效域 key, 数据仍由客户端通过 REST 读取.
- 主题由首屏引导脚本先决定, 主脚本复用其解析结果.
- 当前仍是单脚本内的双宿主模式; 后续结构治理要围绕显式初始化和状态归属展开, 不要先按函数数量机械拆文件.
- 高级设置数值框统一校验 (T-20261218-01, D-20261218-01): `public/sp-util.js` 的 `SP_NUM_SPECS` 是 17 个可编辑数值框及单位变体 (19 项规格) 的前端单一来源, 同时生成原生 `min` / `max` / `step` (经 `spNumAttrs`) 与统一提示; 纯函数 `spNumCheck` 按 `trim` 判空 -> `Number` -> 有限 -> 整数档 `Number.isInteger` -> 闭区间校验, 小数档只校验范围不校验 `step`. 统一模板为 `请填 <下界>~<上界> 的整数|数字(<单位>), 已恢复原值`; 非法输入不提交并恢复当前保存值, `browse` 的镜像框同步恢复. 搜索六框的失焦提交与 `[全部保存]` 共用规格与校验, `[全部保存]` 遇任一可见字段非法时整批不发并回填全部非法框; 管理员两框非法时先重画再弹 toast, 不进入确认窗; 缓存上限三框复用同一校验且保留 `T-20261217-03` 的 GB/TB 属性, 换算与提示口径. 服务端 `normalizeThumbCfg` / `normalizeSearchCfg` / `clampAdminNum` 的夹取兜底与接口不变. 回归见 `test/sputilcheck.mjs`, `test/numcheck.mjs`, `test/setcheck.mjs`, `test/admui.mjs` 与 `test/capcheck.mjs`.
- 运行日志与管理审计的全屏文本区: 顶栏 `.lg-bar` 禁止文本选择, 正文 `.sp-log` 保持可拖选复制; `spAuditFullscreen` 与 `spLogFullscreen` 在重画前调用 `spKillSelection()` 清除旧选区, 通用重画函数 `spRenderLog` / `spRenderAudit` 不清理选区. 回归见 `test/sbdeskfull.mjs` (T-20261217-02).
- 收口后待办收尾 (T-20261217-01, 2026-12-17): 用户授权写入 `AGENTS.md` (2026-12-17 测试环境与文件处置); `package.json` 加 `check:iso` 脚本; `test/runall.mjs` 加 `--iso-keep`, 成功结束默认删除本次 `%TEMP%\lanshelf-iso-*` (失败保留, `--iso-keep` 强制保留); 12 条 `groupOnly` 套件在 `--iso` 下整组 12/12 通过 (2m21s, `--only` 用 SUITES id `p0gate`, 写文件名 `p0-gate` 会被拒); `test/p1check.mjs` 日志目录改为 `P1_LOG_DIR` 覆盖 (`runall --iso` 给 p1check 设隔离日志目录), 稳态阶段 8s 改 17s 且断言 `polls >= 1` (2026-12-13 方案 D 后 stream 域 15s 兜底周期, 旧 `>= 3` 断言失效); 模拟器 emulator-5554 经 LAN IP 跑完整认证链路 35/0 (登录页 -> 站点登录 -> SCRAM -> 日志 -> 退出 -> 真实 401 -> 恢复 -> 限流). 详见 `docs/current/BACKLOG.md` 与 `docs/work/T-20261217-01/report.md`.
- 收口后收尾 (T-20261216-31, 2026-12-16): `test/runall.mjs` 新增 `--iso` 隔离全量模式 (`--iso-port=` 默认 8790): 在 `%TEMP%\lanshelf-iso-*` 建临时 data/cache/logs/localappdata 并自起 `server.js`, `BASE`/`SB_BASE`/`P1_BASE` 指向它, 预检放宽真实 8787, 结束停掉临时实例; `e2e` 另起第二个临时实例 (iso-port+1, `BROWSE_ROOT` 指向临时共享根夹具), 主实例保持空根. 实测 `node test/runall.mjs --iso` 默认全量 **55/55 通过** (15m50s, exit 0), 真实 8787 / config / logs 未变; `test/README.md` 补 `--iso` 用法.
- 收口后收尾 (T-20261216-30, 2026-12-16): `commentlint` 5 处存量清零 (`public/index.html` 两处注释的间隔号改为加号/去掉, `test/setcheck.mjs` 注释间隔号, `test/measure-q1.mjs` 注释本机盘符改为占位 X:\ 并注明产物为运行时文件); `test/runall.mjs` 的 commentlint `baseline` 32 -> 0; `setcheck` 夹具隔离适配 (审计时间改读 `LANSHELF_LOG_DIR` 下的审计日志; 添加浮层已加入夹具只在客户端临时补一个盘符根, 量完复原; 隔离 8799 复跑 658/0); 发版 1.11.0 (`server.js` APP_VERSION / `package.json` version 同步, `CHANGELOG.md` 新增 1.11.0 节).
- 批次 D 第三批清理 (T-20261216-27, 按 D-20261216-04 第 7 节 T-27): 整链删除 2026-10-17 起已无实际作用的 `background` 历史字段与 `POST /api/play/background` 路由. `server.js` 删路由块 (本体 25 行, 含尾空行共 26 行) 与 `AUDIT_ACT` 的 `play/background` 标签, 删 `/api/play/status` 两处回包的 `background` 字段; `src/task-registry.js` `playJobsSnapshot` 条目去掉 `background` (键序 `rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching`, 10 键); `public/index.html` bgchip gate 去掉 `some((j) => j.background)` 半句, 保留 `jobsByRel.size > 0 || Date.now() < jobsExpectUntil`, 并修正 6 处过时注释 (节头 3318; jobsByRel 3327; bgNow 3375; renderBgChip 3394; goBackground 4895; 状态处理 5245). 测试同步: `taskregistry.mjs` 夹具与断言, `syncgatecheck.mjs` gate 正则, `dpcheck.mjs` 结构-18 改为钉住 background 零残留, `syncaliascheck.mjs` CRLF 21616 -> 21612. 函数数 658 / 8 轮不变, `PROJECT-MAP.md` 路由 44 -> 43. 行为面变化: 该路由不再存在, status/jobs 回包不再带 `background` 键; 前端与测试无消费者, 真实审计日志 149 行无 `play/background` 记录. 回滚快照 `backup/rollback-T-20261216-27/`.
- 批次 D 第二批清理 (T-20261216-26, 按 D-20261216-04 第 7 节 T-26): `public/index.html` 删零调用的 `spConfirm` (注释 + 函数 + 尾空行 11 行), `spDialog` / `spPermAsk` / `spAsk` 为现行确认入口保留; 同步改 `test/setcheck.mjs` 6658-6661 静态字面钉子 (`okText: okText || '确定'` 计数 2 -> 1, 说明 `spPermAsk 确认 / spAsk 确定`) 与 `test/sputilcheck.mjs` 的 `spEsc(` 调用点计数 170 -> 169 (spConfirm 体内 1 处随删); 顶层函数 659 -> 658 (home 72 / set 325 / both 261), CRLF 21627 -> 21616; `parts.json` / `PROJECT-MAP.md` 重生成; `sputilcheck` / `syncaliascheck` / `syncgatecheck` / `syncwiringcheck` / `runall` 计数同步. `test/setcheck.mjs:1865` 与 index 历史沿革注释保留. 行为零变化.
- 批次 D 第一批清理 (T-20261216-25, 按 D-20261216-04 第 7 节): `public/index.html` 删 `scheduleBgPoll` (零调用薄包装) 与 `bgPollTimer` (无 set 非 0 写入的死状态, 并从 `pollBgJobs` / `refreshJobsNow` 去掉无效的 clearTimeout 行), 删 `spBarDetach` (零调用), 删 `spAuditFollow` 旧 id 兼容半支 (条件收敛为 `b.dataset['a'] === 'au-follow'`); 同步注释 (index 两处 `(见 scheduleBgPoll)` 改指 bgchip spec, `test/selftest.js` 与 `test/sbbarleak.mjs` 说明); 顶层函数 661 -> 659 (home 72 / set 326 / both 261), CRLF 21644 -> 21627; `parts.json` / `PROJECT-MAP.md` 重生成; `test/sputilcheck.mjs` / `test/syncaliascheck.mjs` / `test/syncgatecheck.mjs` / `test/syncwiringcheck.mjs` / `test/runall.mjs` 计数同步. 行为零变化. 同时修 C-22: `README.md` 删除"首次启动自动迁移旧布局配置"的错误说明, 改为现行布局 (无自动迁移, 2026-12-14 起不再读取程序目录根平铺配置).
- 文档与注释漂移清理 (T-20261216-23, 批次 D 前置): `README.md` 修正 `npm test` 入口说明 (现指 `runall`), 去掉 `node --test` 推荐与"八个分区"固定数字, 把远程管理员段改写为按 `ADMIN_PERM_DEFAULTS` 的 19 项实际口径 (默认开 6 / 关 13, 含 `grantRole` / `adminAcct` / `roots` / `auditDel` / `chanCtl` 等逐项说明) 并链接本节 4.1 权限单项表; `test/README.md` 修正 `node --test` 与 `SKIP` 说明, 去掉"约 5 分钟 / 11 支套件 / 153.6s / 657 条 / 42 处"等存量固定数字, 删除重复的 `trayhealthcheck` 行, 修复 `statscheck` 行的乱码 (?????), 重写隔离性一节为按 `base: false` / `base: true` / 真机取证分类的真实口径; `public/index.html` 头部主题注释改指 `themelint` 入口, "八个分区"改为九个; `server.js` 14 项权限旧注释与 `writeFileAtomic(715)` 旧行号注释改为符号口径; `test/runall.mjs` 头部与 admsec / ui 注释去除过时数字. `docs/current/CONFLICTS.md` 中 C-01..C-17 (C-13 为原已 verified 非冲突项) 全部标 fixed 并写明验证命令与结果; C-18 标 proposed 并写明尚未新增文档一致性 lint. 无 open 残留. 仅文档与注释改动, 零行为变化; `analyze()` 仍 661 函数; 全套回归与隔离核对结果见 `docs/work/T-20261216-23/report.md`.
- 前端纯工具函数文件 (T-20261216-22, 批次 A 第 4 片): 从 `public/index.html` 原样迁出连续的 14 个语言/音频标签单元到 `public/sp-util.js`: 11 个函数 (`subLabel` / `unsupToastText` / `unsupTitleText` / `langName` / `subLangName` / `zhHintFromTitle` / `langHintOfLabel` / `audioLabelOf` / `audioTrackParts` / `audioBadges` / `pickInitialAudio`) + 3 个 const (`LANG_NAME` 27 键表 / `ZH_HANS_RE` / `ZH_HANT_RE`); 依赖 T-21 已迁入的 `subCodecName` / `audioCodecText` / `audioBitrateText`, 迁出后闭包在 `sp-util.js` 内自足. `sp-util.js` 现含 50 个 function 声明 + 1 个 const 箭头 (`spEsc`) + 4 个 const 集合/表 (`NAME_JUNK` / `SUB_CODEC_NAME` / `AUDIO_CODEC_NAME` / `LANG_NAME`) + 2 个 const 正则 (`ZH_HANS_RE` / `ZH_HANT_RE`) = 57 个顶层名字; `public/index.html` 不再定义这 14 个名字, 调用点保持原样. `parts.json` 重生成后 661 个顶层函数 (home 73 / set 327 / both 261); `test/sputilcheck.mjs` 新增 MOVED4 与第 4 片输出基线 (11 函数 175 组 + `LANG_NAME` 27 键与两条正则 source+flags), 292/0. `analyze()` 661 / 8 轮.
- 前端纯工具函数文件 (T-20261216-21, 批次 A 第 3 片): 从 `public/index.html` 原样迁出 6 个单元到 `public/sp-util.js`: 3 个顶层函数 (`subCodecName` / `audioCodecText` / `spUsersBrief`) + 1 个 const 箭头 (`spEsc`) + 2 个 const 查找表 (`SUB_CODEC_NAME` / `AUDIO_CODEC_NAME`); `sp-util.js` 现含 39 个 function 声明 + 1 个 const 箭头 (`spEsc`) + 3 个 const 常量 (`NAME_JUNK` + 2 表) = 43 个顶层名字 (前两片 37 个 + 本片 6 个), 仍不触达 DOM / SP / 状态. `public/index.html` 不再定义这 6 个名字, 调用点保持原样 (spEsc( 170 处, 每个迁出函数 2 处); `parts.json` 重生成后 672 个顶层函数 (home 74 / set 327 / both 271). `test/sputilcheck.mjs` 新增 MOVED3 与第 3 片输出基线 SHA-256 对拍 (37+30+25+14 = 106 组 + 2 表), 215/0. `analyze()` 672 / 8 轮.
- 总线脱离 SP (T-20261216-20, 5.2 第 5 步): `public/index.html` 中 `SP` 字面量内 `sync: SyncBus,` 别名已删除, 顶层 `const SyncBus` 是总线状态的唯一容器 (14 子字段, 键序与初值不变); 注释 5 处旧名改写为 `SyncBus`; `SP` 自有键 23 -> 22. 源码与 6 个测试文件 (synclive / gracetailcheck / logpoll / setcheck / sbauditsrc / sbrealtime) 的读数全部改为 `SyncBus.*`, setcheck 的 5 处转义源码正则同步改为 `SyncBus\.`; `server.js` 注释 1 处同步改名. 行为零变化; 顶层函数仍 675, `parts.json` 未变. `test/syncaliascheck.mjs` 钉住 58 条 (vm 14 键与初值同 T-19 基线, 旧名零残留, 675 函数); `synclive` 120/0, `selftest` 284/0. 5.2 五步全部完成.
- 总线 gate 注入 (T-20261216-19, 5.2 第 4 步): 新增 `const SyncGate = { isAdmin: () => !!SP.admin };` (紧邻 `SyncDom` 之后), 总线内对 `SP.admin` 的 gate 判读统一收口为 `SyncGate.isAdmin()`: `spSyncRegisterSpecs` 内 17 个 spec 的 `gate` (14 个简单 + 3 个 `&& !spSecDenied(...)` 复合), 以及 `spSyncScheduleRetry` / `spSyncConnect` 的 `!SP.admin` 守卫; `thumb` 的 `gate: () => true` 与 `bgchip` 的 `jobsByRel` 判据未动; `SP.admin` 写点仍 6 处, 业务读点仍在各渲染/加载函数. 行为零变化; 顶层函数仍 675, `parts.json` 未变. `test/syncgatecheck.mjs` 钉住结构 (31 条) 并以 vm 对拍 68 组合一致; `synclive` 120/0, `selftest` 284/0. 5.2 第 5 步 (删旧) 未做.
- 总线接线对象 SyncWiring (T-20261216-18, 5.2 第 3 步): 原模块级常量 `SEC_RENDER` (8 键) 与 `SEC_CONTAINERS` (7 键) 合并为单一对象 `const SyncWiring = { render: {...}, containers: {...} };`, 位于总线 DOM 适配器之前; 总线内 7 处引用改为 `SyncWiring.render[...]` / `SyncWiring.containers`, `spSyncReg` 的默认 render 派生改读 `SyncWiring.render[sec]`; 旧标识符在 `public/index.html` 中零残留 (含注释). 顶层函数仍 675, `parts.json` 未变; `test/syncwiringcheck.mjs` 钉住键与渲染委托序列 (40 条); `synclive` 120/0, `selftest` 284/0. 5.2 第 4 步 (gate 注入) 与第 5 步 (删旧) 未做.
- 前端纯工具函数文件 (T-20261216-17, 批次 A 第 2 片): 在 T-16 的 `public/sp-util.js` 与 `<script src="/sp-util.js">` 接线上, 再从 `public/index.html` 原样迁出 30 个闭包干净, 只做值变换的纯函数 (`fmtSize` / `fmtTime` / `fmtDur` / `parentOf` / `truncMid` / `fileExt` / `unsupWhat` / `audioBitrateText` / `spBgChipPick` / `spSearchCfgPick` / `spSridxPick` / `spEverythingPick` / `spAdmPick` / `spThumbPick` / `spUsersText` / `spSize` / `spSkeletonHtml` / `spUsersShort` / `spTagKind` / `spWhoExc` / `spAutoOn` / `spCacheSource` / `spFfmpegSource` / `spJobLine` / `spFollowBtn` / `spPermsOf` / `spUaLabel` / `spWhen` / `spUnitShow` / `spUnitMinutes`); `sp-util.js` 现含 36 个函数定义与 `const NAME_JUNK` (共 37 个迁出单元: 第 1 片 7 个, 第 2 片 30 个), 不触达 DOM / SP / 状态. `public/index.html` 不再定义这 30 个函数; `parts.json` 重生成后 675 个顶层函数 (home 74 / set 328 / both 273). `test/sputilcheck.mjs` 增加 30 个函数的输出序列 SHA-256 基线断言 (144 组对拍, 无差异). `server.js`, `test/selftest.js`, `test/tierlint.mjs` 无需再改 (T-16 已就绪). 行为零变化.
- 前端纯工具函数文件 (T-20261216-16, 批次 A 第 1 片): `public/sp-util.js` 承载从 `public/index.html` 原样迁出的 7 个单元 (`NAME_JUNK`, `prettyName`, `commonNamePrefix`, `extSubLabels`, `spCacheAgo`, `spFsBar`, `spMoreIcon`), 以经典 `<script src="/sp-util.js">` 在主页 `index.html` 主脚本前载入, 并由 `server.js` 的 `serveSettings` 在派生设置页主脚本前插入同一标签; `server.js` 路由 `GET /sp-util.js` 经 `serveStatic` 返回 (text/javascript, no-cache, 内容 ETag 可 304, gzip, 与 `app.css` 同类). `public/index.html` 不再定义这 7 个名字; `parts.json` 重生成后 705 个顶层函数 (home 74 / set 349 / both 282). `test/sputilcheck.mjs` 钉住输出基线 (SHA-256 对拍), 纯度 (不触达 DOM/SP/状态) 与接线; `test/selftest.js` 桩服务补 `/sp-util.js` 路由; `test/tierlint.mjs` 的 `spFsBar` 元检查改从 `sp-util.js` 读取函数体 (旧备份自测时回退 `index.html`); `test/commentlint.mjs` 的 CODE_FILES 纳入新文件. 行为零变化.
- 总线代码改名 (T-20261216-15, 方案 B 第一步): 代码层 93 处 SP.sync 改为 SyncBus (同名同长, 字节数不变), 总线函数不再经全局 SP 转发; SP 字面量内 sync: SyncBus, 保留为兼容别名 (SP.sync === SyncBus), 测试与旧调用不受影响; 注释 5 处 SP.sync 字样待文档批次清理. 删除别名属 5.2 第 5 步.
- 同步总线容器独立 (T-20261216-14, 方案 A): `SP` 字面量前新增 `const SyncBus` (14 子字段, 名字与默认值同原 `SP.sync`), `SP` 字面量内 `sync: { ... }` 换成 `sync: SyncBus` (同一对象引用, `SP.sync === SyncBus`); 93 处 `SP.sync.*` 访问与测试零改, 行为不变; 后续按函数分批替换为 `SyncBus.` 属方案 B.
- 同步总线子字段迁出评估 (T-20261216-13): 方案见 `docs/decisions/D-20261216-03-sync-bus-extraction.md` (推荐方案 A: 顶层 const SyncBus + SP.sync 引用别名, 93 处访问零改; 当时未实施; 随后由 T-20261216-14 实施, 见本节 T-14 行).
- 总线 DOM 适配器 (T-20261216-12): 同步总线内直接触达 DOM 的 4 个函数 (`spSyncRenderHeld`, `spSyncRenderFocusTimeout`, `spSyncClearAllDirty`, `spSyncWatchDirty`) 现在经同文件常量 `SyncDom` (`activeElement()`, `querySelector(sel)`, `getElementById(id)`; 默认实现即 `document` 同名访问) 读 DOM, 4 个函数体内不再出现 `document`; `SP.sync` 14 子字段未迁, 行为不变. 这是设计文档 5.2 第 2 步.
- 启动显式化 (T-20261216-11): `init()` 现为三个嵌套具名 async 函数的调度壳: `await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`. 三段语句与注释是从原 `init()` 逐行搬入 (仅整体缩进 +2), 顶层函数表不变 (711 键, `parts.json` 未改); 三段是嵌套函数而非顶层函数, 所以 `parts.json` 与 `partlint` 规则不受影响. 行为与原 init 等价.
- 前端结构与状态归属设计见 `docs/decisions/D-20261216-02-frontend-state-ownership.md` (T-20261216-10). 该设计撰写时 (T-20261216-10 基线) `bootShared / bootHome / bootSettings` 三函数在文件中并不存在, 真实启动是 `init()` 内的三段职责; 随后的 T-20261216-11 已把 `init()` 改写为三个嵌套具名 async 函数 `bootShared` / `bootSettings` / `bootHome` 并显式调度 (`await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`), 见本节上一条. 设计文档中其余数字 (字段数, 纯度, 闭包) 为 T-10 基线读数; `SP` 字面量声明 23 个顶层字段, 源码另挂 13 个动态属性, `SP.sync` 14 个子字段; 同步总线 33 个 `spSync*` 函数中: 总线段内 4 个直接触达 DOM (10 行, 15 次匹配), 其余 28 个零触达, 另有 1 个 `spSyncSecTitles` (17444 行, 7 处 DOM) 在总线段外属分区 UI; 总线外再无人触达. 纯度口径: 口径 A 303 纯; 口径 B (再剔除 95 个命中 51 项 DOM 属性表者) 208 个, 其中按引用闭包 (仅顶层 function 为边) 干净的 130 个, 逐项以设计文档 5.1 表为准. 迁移按 "先 `init()` 显式化, 再总线解耦, 最后删旧兼容" 的顺序; 候选迁移函数不得只凭自动口径判定, 须人工确认调用闭包.

## 8. 运行时与托盘边界

- 托盘负责启动, 停止, 重启, 日志目录, 开机自启和系统菜单.
- `tray-supervisor.ps1` (T-20261216-09): 托盘侧的服务进程监督层, 从 `tray.ps1` 抽出. 承载 13 个函数: 端口探测 (`Test-PortBusy`), 错误日志尾部 (`Get-ErrLogTail`), 进程启停 (`Start-Server`/`Stop-Server`/`Restart-Server`), 健康探活 (`Get-HealthIntervalMs`/`Get-HealthTimeoutSec`/`Get-HealthFailMax`/`Health-Decide`/`Health-OnProbeResult`/`Health-ProbeOnce`/`Start-HealthWatch`) 与菜单重启落地 (`Start-RestartNow`). 本层不含 `System.Windows.Forms`/`System.Drawing`/`Add-Type`/消息循环; 三处 UI 触达 (气泡, 消息框, 定时器) 经 `$script:SupUi` 注入, `tray.ps1` 提供真实实现 (气泡走 `$script:Ni.ShowBalloonTip`, 消息框走 `MessageBox::Show`, 定时器走 WinForms `Timer` 以保证 Tick 在 UI 线程). `tray.ps1` 以 dot-source 载入本文件, 两者共享同一脚本作用域, 因此 `$script:Port`/`Proc`/`Owned`/`LogDir` 等状态是同一份, 全部调用点无需改动.
- 服务端负责 HTTP 业务和优雅关闭入口.
- 同一解析数据目录的运行时互斥由 `server.js` 自己执行, 不依赖托盘互斥体: `main()` 在写任何配置/缓存, 执行启动清理和监听端口之前调用 `acquireInstanceLock(DATA_DIR)`, 以规范化真实路径(展开符号链接与短名, 去尾部分隔符, Windows 统一小写)的 SHA-256 派生锁名. Windows 用命名管道, Linux 用抽象套接字, 锁由内核在进程退出(含强杀)时释放, 不依赖手工删除锁文件. 同一数据目录已有存活实例时, 第二个进程即使使用不同端口也在写盘和监听前以退出码 1 结束, 并在 `server.out.log` 写出拒绝原因与持锁实例 pid; 锁机制自身异常同样拒绝启动, 不静默跳过. 正常退出(含 `/api/shutdown`)后新实例可立即取得锁. 该互斥只承诺同一解析 `DATA_DIR`; 两个实例仅共享同一 `CACHE_ROOT` 而使用不同 `DATA_DIR` 的跨目录并发不在承诺范围内.
- 健康探活, 进程监督, 子进程回收和关闭预算属于运行时契约; 具体实现和未解决项见当前冲突台账.

## 9. 会话与任务边界

- 内容会话记录绑定账号记录的凭据与角色摘要(`storedKey`, `serverKey`, `salt`, `role`); 改密码, 改角色或删号后旧 Cookie 立即失效. 显式踢出按路径区分粒度: `?sid=` 删除目标管理会话并撤销该账号的内容会话; `?user=` 撤销该账号全部管理会话和内容会话; `?others=1` 删除当前权限覆盖的管理会话(远程包含自己)并撤销受影响账号的内容会话, 远程发起者即使不在管理会话列表中也撤销自己的内容会话. 未落入删除集合的其他账号不受影响.
- 自动清理任务通过进行中的 Promise 合并并发触发; 结束后重新读取当前配置, 只合并 `lastClean*` 统计, 不覆盖期间对保留期, 上限, 目录或转码器的修改.

## 10. 当前治理入口

- 上下文治理协议: `docs/current/README.md`
- 当前冲突台账: `docs/current/CONFLICTS.md`
- 任务包模板: `docs/work/README.md`
- 历史资料索引: `docs/archive/README.md`
- 分阶段整改计划收口记录: `docs/decisions/D-20261216-05-plan-closure.md` (阶段与任务映射, 最终度量, 残余事项)
- 收口后待办清单: `docs/current/BACKLOG.md` (B-1..B-4 已于 2026-12-17 完成, B-5 为可选项)

当前契约只描述已经确认的架构边界和稳定入口. 任何与当前源码, 测试或运行结果不一致的条款, 都先进入冲突台账, 不在本文件里用旧注释补成事实.
