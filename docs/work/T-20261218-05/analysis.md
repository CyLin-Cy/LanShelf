# T-20261218-05 Q-02 只读分析

状态: current

分析人: analyst-q02 (只读分析阶段)

基线: 工作区 HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`, `git status --short` 仅显示其他未跟踪任务包目录, 产品文件无未提交改动.

证据口径: 本文件只做静态读取, 未启动服务, 未运行测试, 未修改产品/测试/契约文件. 当前代码结论均为 `[读码]`; 计划内容转述为 `[文档]`; 未验证的 Windows 行为或取舍为 `[推断]`. 行号为本次读取快照, 长期引用以符号和路径为准.

## 1. 结论摘要

- 现状确认 `[读码]`: 远程管理默认权限中 `cache: true` 和 `play: true`. 默认远程管理员可直接调用 `POST /api/thumbcache` 的 `action: 'sharp'` 和 `POST /api/playcfg` 的 `action: 'ffmpeg'`, 两条路径分别先执行 `require` 与 `execFileSync`, 当前没有可信路径策略, 也没有针对路径变更的专项审计. 计划候选事实成立.
- 建议拆出两个独立权限键: `sharpPath` 和 `ffmpegPath`, 默认值均为 `false`, 同时加入 `STRICT_NEW_KEYS`; 不提高 `PERM_SCHEMA`. 权限项从 19 项变为 21 项, 默认开启仍为 6 项, 默认关闭从 13 项变为 15 项.
- 建议路由闸改为端点预闸加动作级闸: `/api/thumbcache` 的 `sharp` 只认 `sharpPath`, 其余动作仍认 `cache`; `/api/playcfg` 的 `ffmpeg` 只认 `ffmpegPath`, `transcoder`/`probe` 仍认 `play`. 本机 `viaLocal` 仍全部放行.
- 建议路径策略: 只接受盘符绝对本地路径; 拒绝相对路径, UNC, 映射网络盘, 设备命名空间, 临时目录, 不可信根目录, 不存在路径, 任意 JS 文件和任意可执行文件. Sharp 只接受静态校验通过的 sharp 包目录或其 `node_modules` 容器目录; FFmpeg 只接受文件名 `ffmpeg.exe`, 具备 PE 头且版本探测输出匹配的本地文件.
- 建议执行顺序: 纯静态校验 -> 通过后才加载/执行验证 -> 验证通过后才持久化配置 -> 直接把已验证候选应用到运行态, 不再触发全候选表重扫. 配置为空时, 恢复默认/自动探测仍走原有内置候选表, 但每个候选也必须先通过同一套路径策略, 再 `require` 或 `execFileSync`.
- 前端只需新增两个权限项和对应置灰键 `data-need="sharpPath"` / `data-need="ffmpegPath"`; 注意 `public/index.html` 不能随意新增顶层函数, 否则会触发 `parts.json` 与 658 函数计数钉子, 且 CRLF 行数钉子需要同步更新.

## 2. 现状代码核对

### 2.1 权限定义与鉴权入口 `[读码]`

- `server.js` 的 `ADMIN_PERM_DEFAULTS` (约 L1996-2004): 当前 19 项. `cache: true`, `play: true`; `log`, `audit`, `look`, `search`, `cache`, `play` 为默认开 6 项; 其余 13 项默认关. 注释明确写着 `play` 是 2026-11-17 从 `cache` 拆出的"视频播放"能力, 范围包含"转码器 / 硬件预检 / FFmpeg 位置".
- `server.js` 的 `PERM_SCHEMA = 2` 和 `STRICT_NEW_KEYS = new Set(['browseopts', 'sessTtlCtl', 'kickBatch', 'perms'])` (约 L2010-2012). `normAdminPerms(src, migrate)` (约 L2017-2036) 按 `ADMIN_PERM_KEYS` 遍历: `STRICT_NEW_KEYS` 在 `migrate=true` 时强制 `false`, 在 `migrate=false` 时只认显式 `true`; 非 strict 缺省取 `ADMIN_PERM_DEFAULTS[k]`.
- `readAdminCfg()` 用 `o.permVer !== PERM_SCHEMA` 计算 `migrate` (约 L2100, L2105). `writeAdminCfg()` 落盘 `permVer: PERM_SCHEMA` (约 L2184). `normUserPerms()` 逐账号调用 `normAdminPerms(v, migrate)` (约 L2113-2124). `POST /api/admin/config` 的权限保存用 `normAdminPerms(Object.assign({}, cur, body.perms), false)` (约 L3073, L3084), 因此新增键只要进入 `ADMIN_PERM_DEFAULTS` 就会自动进入全局清单, 按账号清单和 `permListDelta` 差异摘要.
- `requireAdmin(req)` (约 L2477-2483) 把结果写到 `req.__adm`; 本机 `isLocalRequest` + 托盘令牌或本机同源页面返回 `viaLocal: true`; 远程需要 `remoteEnabled` 和有效管理会话. `admPerm(req, key)` (约 L2674-2684) 本机直接放行, 远程按该账号 `userPerms` 清单优先, 否则按全局 `remotePerms[key] === true`.
- `GET /api/config` 返回 `admin.remotePerms` 和调用人自己的 `admin.myPerms` (约 L11359-11366), 前端首屏据此判权限.

### 2.2 Sharp 路径链 `[读码]`

- `sharpCandidates()` (约 L6276-6303) 按顺序列出: 配置 `getThumbCfg().sharpPath` (`manual`) -> `SHARP_PATH` (`env`) -> `NODE_PATH` 各段 (`env`) -> `BASE_DIR` (`bundled`) -> npm 全局 `APPDATA\npm\node_modules` / 家目录 AppData / `npm_config_prefix` (`npm-global`) -> pnpm `global\5|4|3\node_modules` (`pnpm-global`) -> yarn classic 全局 (`yarn-global`) -> `ProgramFiles\nodejs\node_modules` / `path.dirname(process.execPath)\node_modules` (`node-dir`). 当前只列目录, 不做真加载; `detectSharp()` 对候选先 `fs.statSync(c.dir)` 再调用 `loadSharpFrom`.
- `loadSharpFrom(p)` (约 L6307-6318): 先 `fs.statSync(p)`. 若 `st.isFile()` 直接 `require(p)` 并返回; 若目录, 当 basename 是 `sharp` 或目录内有 `package.json` 时 `require.resolve(p)`, 否则 `require.resolve('sharp', { paths: [p] })`, 最后 `require(entry)`. 也就是说当前任何 JS 文件路径都会在 `isSharpLike` 检查之前被 `require` 执行.
- `isSharpLike(m)` (约 L6321-6323) 只检查 `typeof m === 'function' && m.versions && m.versions.vips`; 该检查发生在 `require` 之后, 不能防止任意 JS 代码在检查前执行.
- `detectSharp()` (约 L6359-6462) 在模块加载时直接执行一次 (`detectSharp();` 约 L6480). 没有手工候选时先 `tryDefault()`: `require.resolve('sharp')` + `require(entry)`; 有手工候选时遍历候选, 每次 `loadSharpFrom` 后 `isSharpLike`; 手工失败后还会 `tryDefault()` 兜底. 初始化成功时调用 `sharpMod.cache()`, `sharpMod.concurrency(2)`, `sharpMod.simd(true)`, 并读取 `sharpMod.format` 生成 `SHARP_EXT`; 随后检查全局包被顶掉的 `sharpShadowed`, 其中 `canLoadSharpFrom` (约 L6327-6338) 只做 `require.resolve` 不执行, 但会解析候选目录.
- `resetSharp()` (约 L6467-6478) 清空 `sharpMod`, `sharpSource`, `sharpShadowed`, `sharpLoadedFrom`, `sharpVersions`, `sharpError`, `SHARP_EXT`, 然后调用 `detectSharp()` 并返回 `imageThumbsInfo()`.
- `normalizeThumbCfg(raw)` (约 L4976-5055) 对 `sharpPath` 只做 `trim` + `path.resolve` (约 L5016-5017), 不校验; 注释明确说三种写法 (node_modules 或父目录 / sharp 包目录 / sharp 入口文件) 都认. `setThumbCfg(next)` (约 L5080-5087) 归一化后 `persistCfgOrThrow('thumbs.json', ...)`, 成功才替换内存 `thumbCfg`.
- `POST /api/thumbcache` (约 L10532-10534) 当前路由级只检查 `requireAdmin(req).ok` 和 `admPerm(req, 'cache')`, 然后才 `readJsonBody`. `action === 'sharp'` (约 L10828-10878):
  - `raw` 为空: `setThumbCfg({ ...cfg, sharpPath: '' })`, `resetSharp()`, 写日志, 返回 `{ sharpPath: '', active, engine, auto: true }`.
  - `raw` 非空: 先 `path.resolve(raw)`. 若 `sharpMod` 已存在, 且 `samePath(p, keepPath)` 且 `canLoadSharpFrom(p)` 与 `sharpLoadedFrom` 相同, 直接返回 `unchanged: true`, 不再校验也不重新加载.
  - 否则直接 `loadSharpFrom(p)`; 失败返回 400. 加载成功后 `isSharpLike(loaded.mod)` 不通过返回 400. 通过后 `setThumbCfg({ ...cfg, sharpPath: p })`, 再 `resetSharp()` 触发完整自动探测, 最后返回 `{ sharpPath: p, active: now.sharpActive || loaded.from, engine: now.engine, auto: false }`.
- 当前 `sharp` 动作没有审计 target/action 细分; 只会在响应结束时由通用钩子记一条 `action: 'thumbcache'` 的粗记录 (见 2.6).

### 2.3 FFmpeg 路径链 `[读码]`

- `ffmpegCandidates(onPath)` (约 L722-738) 按顺序: 环境变量 `FFMPEG` (`env`) -> `FFMPEG_PATH` (`env`) -> 配置 `getThumbCfg().ffmpeg` (`manual`) -> 程序目录自带的 5 个候选 (`bundled`: `ffmpeg\bin\ffmpeg.exe`, `ffmpeg\ffmpeg.exe`, `ffmpeg.exe`, `bin\ffmpeg.exe`, `tools\ffmpeg.exe`) -> `which('ffmpeg')` (`path`) -> `%LOCALAPPDATA%\ffmpeg\bin\ffmpeg.exe` (`localappdata`) -> `%ProgramFiles%\ffmpeg\bin\ffmpeg.exe` (`programfiles`). `normFfmpegEnv(v)` (约 L709-719) 处理引号和目录补 `ffmpeg.exe`.
- `ffmpegPath()` (约 L745-773): 惰性探测并缓存 (`ffmpegChecked` / `ffmpegResolved` / `ffmpegSource`). 对每个候选: `fs.statSync(cand.p).isFile()` -> `execFileSync(cand.p, ['-hide_banner', '-version'], { windowsHide: true, timeout: 10000, stdio: 'ignore' })` -> 成功即设为生效. 非 `path` 来源生效时还会再执行一次 PATH 上那份 `-version` 来记录 `ffmpegShadowed`.
- `resetFfmpeg()` (约 L922-931) 清空 `ffmpegChecked` / `ffmpegResolved` / `ffmpegSource` / `ffmpegShadowed`, 清 `x264Probe` / `hwProbe`, 清缩略图失败记录并 `resetLegacyUsable()`. 注意未清 `aacCoderProbe` (约 L798-810), 切换 ffmpeg 后可能有旧结论残留, 属于同链路的相邻观察.
- `ffmpegEncoderStatus()` (约 L864-879) 调用 `ffmpegPath()` 并对 x264 与各硬件编码器执行 `ffmpegEncoderAvailable` (`-encoders`) 探测, 结果按 exe 路径缓存; `ffmpegPath()` 被多个媒体路径和读接口调用.
- `normalizeThumbCfg` 对 `ffmpeg` 同样只做 `trim` + `path.resolve` (约 L5010-5011).
- `POST /api/playcfg` (约 L10891-10893) 当前路由级只检查 `requireAdmin(req).ok` 和 `admPerm(req, 'play')`, 然后才读 body. `action === 'ffmpeg'` (约 L10935-10956):
  - `raw` 为空: `setThumbCfg({ ...cfg, ffmpeg: '' })`, `resetFfmpeg()`, `const auto = ffmpegPath()`, 写日志, 返回 `{ ffmpeg: '', active: auto || '', auto: true }`.
  - `raw` 非空: 先 `path.resolve(raw)`, 再 `fs.statSync(p).isFile()`, 然后直接 `execFileSync(p, ['-hide_banner', '-version'], { windowsHide: true, timeout: 15000, stdio: 'ignore' })`. 只要退出码为 0 就 `setThumbCfg({ ...cfg, ffmpeg: p })`, `resetFfmpeg()`, 写日志, 返回 `{ ffmpeg: p, active: p, auto: false }`.
  - 这里没有检查文件名, PE 头, 目录可信性, 也没有校验 `-version` 输出内容; 任意可执行文件路径会在保存前被执行. 另外响应把 `active` 固定写成 `p`, 但 `ffmpegCandidates` 中环境变量优先级高于 `manual`, 实际生效值可能不是 `p`, 属于现状漂移.

### 2.4 自动探测与恢复默认 `[读码]`

- Sharp 自动探测: `detectSharp()` 在启动时执行一次; 手工路径为空或 `resetSharp()` 时遍历 `sharpCandidates()`; `tryDefault()` 走 `require.resolve('sharp')` 裸解析. 恢复默认前端 `spSharpReset()` 发 `POST /api/thumbcache` `{ action: 'sharp', path: '' }`; 空值保存 `sharp-save` 也走同一函数. 当前恢复默认同样受 `cache` 权限闸限制.
- FFmpeg 自动探测: `ffmpegPath()` 惰性执行; 手工路径为空时遍历 `ffmpegCandidates()`; `GET /api/config` (约 L11370-11375) 和 `GET /api/thumbcache` 的 `?cfg=play` (约 L11461-11471) 以及完整 GET 的字段 (约 L11615-11627) 都会调用 `ffmpegPath()` / `ffmpegEncoderStatus()`, 也就是说读接口可触发候选 exe 执行与编码器探测. 恢复默认前端 `spFfAuto()` 发 `POST /api/playcfg` `{ action: 'ffmpeg', path: '' }`; 空值保存 `ff-save` 也走同一函数. 当前恢复默认受 `play` 权限闸限制.
- 计划要求不删除内置候选, 自动探测和恢复默认仍可用. 因此新策略不能简单禁止 `detectSharp()` / `ffmpegPath()` 的全部候选, 而应在执行前对每个候选应用同一套可信路径校验, 并保留内置候选列表和来源标签.

### 2.5 前端权限表与置灰逻辑 `[读码]`

- `public/index.html` 的 `ADMIN_GROUPS` (约 L17104-17179) 含 3 组基础项: `watch` 4 项, `ops` 4 项 (`look`, `cache`, `search`, `play`), `content` 3 项; `ADMIN_PRIV` (约 L17189-17245) 含 8 项权限与通道项; `ADMIN_ALL_ITEMS` (约 L17246) 合并为 19 项. `ADMIN_PRESETS` (约 L17256-17265): `ops` 6 项 (`log`, `audit`, `look`, `cache`, `search`, `play`), `content` 8 项 (ops + `roots`, `browse`), `all` 取 `ADMIN_ALL_KEYS.slice()`.
- 权限查询: `spPerm(key)` (约 L17274-17283) 读 `SP.adm.remotePerms` 或 `SP.cfg.admin.remotePerms`, 优先按账号 `spOwnPerms()` (约 L17289-17298), 读不到按 false. `spSecDenied(key)` (约 L10179-10181) 为 `spIsRemotePage() && !spPerm(key)`, 本机永远 false. `spNeed(key, detail)` (约 L10209-10212), `spNeedInput(key, detail)` (约 L10218-10224), `spPermLock(detail)` (约 L10154-10156), `spDefaultLock(why, say)` (约 L10146-10150) 构成声明式置灰.
- 锁文案常量: `LK_CACHE` / `LK_LOOK` / `LK_PLAY` (约 L10136-10138); 当前没有 Sharp 路径或 FFmpeg 路径专用文案.
- Sharp 面板 `spRenderThumb()` (约 L15007-15041): `#spSharpPath` 输入框用 `spNeedInput('cache', LK_CACHE)`; `sharp-save` 用 `spNeed('cache', LK_CACHE)`; `sharp-reset` 挂 `data-need="cache"` 并用 `spSecDenied('cache') ? spPermLock(LK_CACHE) : (it.sharpPath ? '' : spDefaultLock(...))`; `sharp-pick` 用 `spDisPick()` (走 `browse` 权限, 远程本地专属选目录); `sharp-copy` 只读无锁.
- FFmpeg 面板 `spRenderPlay()` (约 L15748-15781): `#spFfmpegPath` 输入框用 `spNeedInput('play', LK_PLAY)`; `ff-save` 用 `spNeed('play', LK_PLAY)`; `ff-auto` 挂 `data-need="play"` 并用 `spSecDenied('play') ? spPermLock(LK_PLAY) : (t.ffmpeg ? '' : spDefaultLock(...))`; `ff-pick` 用 `spDisPick()` (`browse`); `ff-copy` 只读无锁. 转码器分段和 `ff-probe` 仍用 `play`.
- 事件处理: `spOnCover` 中 `sharp-pick` / `sharp-save` / `sharp-reset` (约 L19540-19565) 与 `spSharpReset()` (约 L19368-19385) 发 `/api/thumbcache`; `spOnPlay` 中 `ff-pick` / `ff-auto` / `ff-save` (约 L19964-19980) 与 `spFfSave()` / `spFfAuto()` (约 L19912-19936) 发 `/api/playcfg`. 前端 `SP.admin` 为 false 时只读 toast; 远程权限置灰依赖 `data-need` 和全局 capture 拦截.
- `public/sp-util.js`: `spFfmpegSource` (约 L433-439), `spAdmPick` (约 L292-296), `spThumbPick` (约 L298-309), `spPermsOf` (约 L468-474). 权限表在 `index.html`, 不在 `sp-util.js`; 若只加权限数据与常量, 可不动 `sp-util.js`.

### 2.6 审计现状 `[读码]`

- `adminAudit(rec)` (约 L2302-2329) 写 JSONL 到 `LOG_DIR/admin-audit.log`, 单份 1 MB 轮转留 3 份, 失败只 warnOnce 不阻断管理操作. `AUDIT_ACT` (约 L2334-2353) 是动作中文名表; `auditFmt` 按 `via`/`user`/`ip`/`action`/`ok`/`reason`/`target` 格式化.
- `handle()` 通用审计钩子 (约 L10287-10305): 对所有 `POST`/`DELETE` 且路径以 `/api/` 开头且非 `/api/admin/` 的请求, 在 `res.on('finish')` 时如果 `req.__adm && req.__adm.ok`, 写一条 `{ ip, user, via, action: p.slice(5), status, ok: status < 400 }`. 因此:
  - `/api/thumbcache` 的所有 POST (含 `sharp` 路径设置) 只记 `action: 'thumbcache'`, 在审计页显示为"清缓存", 无法区分清缓存与改 Sharp 路径, 也没有目标路径和动作名.
  - `/api/playcfg` 的所有 POST (含 `ffmpeg` 路径设置) 只记 `action: 'playcfg'`, `AUDIT_ACT` 没有对应标签, 页面显示原始字符串; 同样没有路径/动作细分.
  - 权限 403 (只要 `requireAdmin` 已 ok) 和 400 校验失败也会被通用钩子记为 `ok: false`, 但同样缺少路径和失败原因.
- `POST /api/admin/config` 改权限清单另有 `admin.config` 审计, `adminCfgDiff` 用 `permListDelta` 自动纳入新增键, 不需要额外改审计格式.

## 3. 权限拆分方案

### 3.1 权限键与默认值

| key | 默认 | 前端名称 | 服务端动作闸 | 说明 |
| --- | --- | --- | --- | --- |
| `sharpPath` | `false` | `[Sharp 路径]项目,操作权限` | `/api/thumbcache` POST `action === 'sharp'` -> `admPerm(req, 'sharpPath')` | 指定或清除 Sharp 模块位置; 默认关闭, 即使 `cache: true` 也不能改 |
| `ffmpegPath` | `false` | `[FFmpeg 路径]项目,操作权限` | `/api/playcfg` POST `action === 'ffmpeg'` -> `admPerm(req, 'ffmpegPath')` | 指定或清除 FFmpeg 位置; 默认关闭, 即使 `play: true` 也不能改 |

- `cache` 仍负责 `/api/thumbcache` 除 `sharp` 外的 10 个动作 (`clear`, `setDir`, `prevClear`, `prevOpen`, `prevMove`, `auto`, `cap`, `video`, `browse`, `engine`, `format`; 当前路由注释写 11 个动作含 sharp, 拆分后实际为 10 个 + sharp 单独一闸). `play` 仍负责 `/api/playcfg` 的 `transcoder` 和 `probe`.
- `ADMIN_PERM_DEFAULTS` 增加 `sharpPath: false, ffmpegPath: false`; 注释从 19 项/默认开 6/默认关 13 更新为 21 项/默认开 6/默认关 15.
- `STRICT_NEW_KEYS` 增加 `sharpPath`, `ffmpegPath`; `PERM_SCHEMA` 保持 2 不变. 原因: 现有 `permVer: 2` 配置缺新键时 `migrate=false`, strict 分支得到 `o[k] === true` 即 false; 老配置缺 `permVer` 时 `migrate=true` 也得到 false; 未来用户显式打开后 `migrate=false` 可正常保存 true. 若提高 `PERM_SCHEMA` 到 3, 现有 `permVer: 2` 的旧配置会被当成迁移前文件, 其中已显式打开的 `browseopts`/`sessTtlCtl`/`kickBatch`/`perms` 会被 strict 分支强制关掉, 属于静默收权, 不应采用.
- 前端 `ADMIN_GROUPS` 的 `ops` 组末尾增加两项, 均 `level: 1`, `warn: 1`, 带 `confirm` 说明任意本地代码/程序执行风险; 不加入 `ADMIN_PRESETS.ops` 和 `ADMIN_PRESETS.content`; `ADMIN_PRESETS.all` 自动包含它们. `perm-reset` 遍历 `ADMIN_BASE_KEYS` 按 `ops.on.includes` 赋值, 新键会自动回到 false.
- 权限项数量变化: 19 -> 21; 基础项 11 -> 13; `敏感` 徽标 5 -> 7; `危险` 仍 8; `致命` 仍 3; 无等级仍 3; 远程全关时开关格 38 -> 42; 默认读数 `已开放 6 / 19` -> `已开放 6 / 21`; 按账号继承读数 `N / 19` -> `N / 21`.

### 3.2 路由闸实现要点

- `/api/thumbcache` POST 当前在 `readJsonBody` 之前只有 `admPerm(req, 'cache')`. 若只在原位置保留 `cache`, 远程仅有 `sharpPath` 而 `cache=false` 的账号会被错误挡住; 若直接删掉预闸, 无任何权限的请求也会先读 body. 建议:
  1. `const canCache = admPerm(req, 'cache'); const canSharp = admPerm(req, 'sharpPath');`
  2. 两者都为 false 时, 保持现状在 `readJsonBody` 前返回 403 (`未开放[缓存与清理]操作权限` 或统一无权限文案, 需测试固定).
  3. 读取 body 并解析 `action` 后: `action === 'sharp'` 时要求 `canSharp`, 否则返回 403 `当前账号没有[Sharp 路径]操作权限, 请联系管理员开放`; 其他动作要求 `canCache`, 否则返回 403 `未开放[缓存与清理]操作权限`.
- `/api/playcfg` POST 同理: `const canPlay = admPerm(req, 'play'); const canFfmpeg = admPerm(req, 'ffmpegPath');` 两者都 false 时在 body 前 403; 解析 `action` 后 `action === 'ffmpeg'` 要求 `canFfmpeg` (403 文案 `当前账号没有[FFmpeg 路径]操作权限, 请联系管理员开放`), `transcoder`/`probe` 要求 `canPlay`.
- 本机 `viaLocal` 在 `admPerm` 直接 true, 所有既有本机设置与测试不受新键影响.
- 远程默认账号: `cache=true, play=true, sharpPath=false, ffmpegPath=false`. 调用 `sharp` 和 `ffmpeg` (包括 `path: ''` 恢复默认) 都应 403; 默认调用 `transcoder`/`probe`/其他 `thumbcache` 动作仍按原权限放行.

## 4. 可信路径策略

### 4.1 路径类型判定矩阵

| 路径类型 | 示例 | Sharp 处理 | FFmpeg 处理 | 依据/说明 |
| --- | --- | --- | --- | --- |
| 相对路径 | `sharp`, `.\sharp`, `..\sharp`, `C:sharp` | 拒绝 | 拒绝 | 当前 `path.resolve` 会按服务进程 cwd 静默转绝对; 必须在 `path.resolve` 前用原串检查 |
| 根相对/设备命名空间 | `\Windows\x`, `\\?\C:\x`, `\\.\x` | 拒绝 | 拒绝 | 只接受 `^[A-Za-z]:[\\/]` 的盘符绝对路径; 设备前缀不是普通本地路径 |
| UNC | `\\server\share\sharp`, `//server/share/ffmpeg.exe` | 拒绝 | 拒绝 | 不执行 stat/require/exec |
| 映射网络盘 | `Z:\tools\sharp` (Z 映射到 `\\server\share`) | 拒绝 | 拒绝 | 先 `fs.realpathSync.native` 规范化, 若得到 `\\?\UNC\...` 或 `\\...` 即拒绝; 或用 Win32 DriveType 仅允许 `DRIVE_FIXED`; 具体方法 `[推断]` 需实测 |
| 临时目录 | `%TEMP%\x`, `%TMP%\x`, `%LOCALAPPDATA%\Temp\x`, `C:\Windows\Temp\x`, `os.tmpdir()` 下 | 拒绝 | 拒绝 | 规范化后按目录边界比较; 即使其中是合法 sharp 包或真实 ffmpeg.exe 也拒绝 |
| 任意 JS 文件 | `E:\LanShelf\test\evil.js`, `D:\x\index.js`, 任意 `.cjs`/`.node` 单文件 | 拒绝 | 拒绝 | Sharp 只接受 sharp 包目录或 `node_modules` 容器目录; 不再走 `loadSharpFrom` 的文件直 `require` 分支 |
| 任意可执行/脚本 | `.bat`, `.cmd`, `.ps1`, `.js`, `.com`, 改名的非 PE 文件 | 拒绝 | 拒绝 | FFmpeg 要求 basename 为 `ffmpeg.exe`, 常规文件, 前两字节 `MZ`, 且 `-version` 输出匹配 |
| 不可信目录 | `C:\Users\<u>\Downloads\x`, `%LOCALAPPDATA%\Temp`, 任意未列入可信根的 `D:\random` | 拒绝 | 拒绝 | 手动配置路径必须落在可信根白名单内; 具体根清单见 4.2 未决点 |
| 符号链接/junction 逃逸 | 可信根下的链接指向临时目录/UNC/不可信目录 | 拒绝 | 拒绝 | 先对原路径 `realpathSync.native`, 再用规范路径复检本地盘/非临时/可信根; 比较时大小写不敏感并按目录边界 |
| 不存在的路径 | `C:\tools\sharp-not-found` | 拒绝 | 拒绝 | 静态阶段返回 400, 不写配置, 不 require, 不 exec |
| 合法本地 Sharp 路径 | 可信根下 `...\node_modules\sharp`, 或含 `sharp\package.json` 的 `node_modules`/父目录 | 允许 | 不适用 | 目录内 `package.json` 的 `name === 'sharp'`; 解析入口必须位于包目录内; 先静态校验, 再 require, 再 `isSharpLike` |
| 合法本地 FFmpeg 路径 | 可信根下 `ffmpeg.exe`, PE 文件 | 不适用 | 允许 | 先静态校验, 再 `execFileSync(canonical, ['-hide_banner', '-version'])` 并检查输出含 `ffmpeg version` |
| 内置/自动探测候选 | `BASE_DIR\node_modules\sharp`, `BASE_DIR\ffmpeg\bin\ffmpeg.exe`, 全局包管理器目录, PATH 结果, ProgramFiles | 允许 (通过校验时) | 允许 (通过校验时) | 内置候选表不删除; 每个候选在 require/exec 前应用同一结构校验; 不合法候选静默跳过或记录原因 |

### 4.2 可信根与路径规范化建议

- 基础结构校验 (所有来源): 非空字符串; 无 NUL/控制字符; 原始串满足 `/^[A-Za-z]:[\\/]/`; 不存在时返回 `not_found`; 用 `fs.realpathSync.native` 得到规范路径, 去掉本地 `\\?\` 前缀; 规范路径仍满足盘符绝对格式; 拒绝 `\\?\UNC\` 或任何 `\\` 开头结果; 拒绝临时根及其子路径.
- 临时根清单建议至少包括: `os.tmpdir()`, `process.env.TEMP`, `process.env.TMP`, `path.join(process.env.LOCALAPPDATA || '', 'Temp')`, `path.join(process.env.SystemRoot || 'C:\\Windows', 'Temp')`; 各根也先规范化再比较.
- 可信根白名单 (手动配置): 建议从现有内置候选和安装位置派生, 例如 Sharp: `BASE_DIR`, `%APPDATA%\npm\node_modules`, `%LOCALAPPDATA%\pnpm\global\<v>\node_modules`, `%PNPM_HOME%\global\<v>\node_modules`, `%LOCALAPPDATA%\Yarn\Data\global\node_modules`, `%ProgramFiles%\nodejs\node_modules`, `path.dirname(process.execPath)\node_modules`, 以及 `%ProgramFiles%`, `%ProgramFiles(x86)%`, `%ProgramData%` 等系统安装根; FFmpeg: `BASE_DIR`, `%ProgramFiles%`, `%ProgramFiles(x86)%`, `%ProgramData%`, `%LOCALAPPDATA%\ffmpeg`, 可选 `%LOCALAPPDATA%\Programs` 等.
- 是否允许本地管理员通过环境变量 (如 `LANSHELF_TRUSTED_SHARP_ROOTS` / `LANSHELF_TRUSTED_FFMPEG_ROOTS`) 追加自定义工具目录 (例如 `D:\Tools\sharp`), 以及可移动盘是否算可信, 属于需要 lead/甲方确认的策略点; 若不允许追加, 需在 README 说明自定义安装路径应放在可信根或改由环境变量直接指定.
- 环境变量来源 `SHARP_PATH`, `NODE_PATH`, `FFMPEG`, `FFMPEG_PATH` 由本机运维设置, 但建议仍应用结构校验 (拒绝 UNC/映射/相对/临时/任意 JS/非 PE), 只是可信根限制可放宽或单独按来源处理; 这是取舍点而非当前代码事实.
- 规范化时大小写不敏感, 比较目录边界要带尾部分隔符或使用 `path.relative` 不以 `..` 开头; 避免 `C:\tools2` 误命中 `C:\tools` 前缀.

### 4.3 Sharp 包静态校验

- 输入必须是目录 (手动配置不再接受单个文件); 定位包目录:
  - 目录 basename 为 `sharp` 且存在 `package.json` -> 该目录为包目录;
  - 目录 basename 为 `node_modules` 且其下 `sharp\package.json` 存在 -> 该子目录;
  - 目录本身存在 `sharp\package.json` -> 该子目录;
  - 目录存在 `node_modules\sharp\package.json` -> 该子目录.
- 读取 `package.json` 文本并 `JSON.parse`; 要求 `name === 'sharp'`; 入口解析使用 `require.resolve(pkgDir)` 或按 `package.json` 的 `main`/`exports` 解析但不执行; 解析结果必须是包目录内的普通文件 (用 `path.relative(pkgDir, entry)` 不以 `..` 开头且非绝对路径), 拒绝 `main`/`exports` 指向包外的包. 可限制入口扩展名 `.js`/`.cjs`.
- 静态校验通过后才 `require(entry)`; 加载后仍用 `isSharpLike` 检查; 只有 `isSharpLike` 为真才写入配置并应用运行态.
- 局限: 静态校验不能证明包内 JS 无恶意代码; 若攻击者能在可信根写入名为 `sharp` 的恶意包, `require` 仍会执行. 因此可信根必须尽量位于管理员控制的目录; 当前 `APPDATA\npm` 等用户可写全局目录属于残余风险, 需在风险章节明示.

### 4.4 FFmpeg 静态校验与版本验证

- 原始串结构校验和规范路径复检通过后, 要求 basename (不区分大小写) === `ffmpeg.exe`, `lstat`/`stat` 为普通文件 (不是目录), 读取前 2 字节为 `MZ`; 可选限制最小文件大小.
- 静态校验通过后才执行 `execFileSync(canonical, ['-hide_banner', '-version'], { windowsHide: true, timeout: 10000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })`; 要求退出码 0 且合并输出匹配 `/ffmpeg version/i`; 仅退出码 0 不足以证明是 FFmpeg.
- 局限: 恶意程序可以伪造 `MZ` 和版本输出, 并在探测执行时产生副作用; 因此对未通过静态校验的路径 (UNC/映射/相对/临时/不可信根/非 `ffmpeg.exe`/非 PE) 必须在执行前拒绝, 测试要断言这些负向用例没有执行标记文件.

## 5. 先校验后加载实现思路

### 5.1 建议的服务端辅助函数 (放在 server.js, 不改 src/)

- `isDriveAbsoluteLocal(raw)`: 纯字符串检查 `/^[A-Za-z]:[\\/]/` 且无 NUL/控制字符, 不调用 `path.resolve`.
- `canonicalLocalPath(raw)`: 返回 `{ ok, canonical, reason }`; 依次做原始串检查 -> `fs.realpathSync.native` -> 去 `\\?\` 前缀 -> 复检盘符绝对/非 UNC -> 临时目录检查. `reason` 可取 `empty`, `not-absolute-local`, `not-found`, `unc-or-device`, `mapped-or-network`, `temp-dir`.
- `isUnderRoots(canonical, roots)`: 大小写不敏感, 目录边界安全的根比较.
- `inspectSharpCandidate(raw, source)`: 调 `canonicalLocalPath`; 检查目录/包结构/`package.json` `name === 'sharp'`/入口在包内; 对 `source === 'manual'` 检查规范路径在可信根内; 返回 `{ ok, canonical, pkgDir, entry, reason }`. 不调用 `require`.
- `verifySharpModule(entry)`: `require(entry)` + `isSharpLike` + 初始化 `sharpMod`/`sharpVersions`/`SHARP_EXT`; 返回 `{ ok, mod, reason }`. 只在 `inspectSharpCandidate` 通过后调用.
- `applySharpModule(mod, entry, source)`: 把已验证模块写入运行态并设置 `sharpSource` / `sharpLoadedFrom`, 更新 `SHARP_EXT`, 初始化 cache/concurrency/simd, 不再扫描候选表.
- `inspectFfmpegCandidate(raw, source)`: 调 `canonicalLocalPath`; 检查 basename `ffmpeg.exe`, 普通文件, `MZ` 头; 对 `source === 'manual'` 检查可信根; 返回 `{ ok, canonical, reason }`. 不调用 `execFileSync`.
- `verifyFfmpegExe(canonical)`: 执行 `-hide_banner -version`, 检查输出含 `ffmpeg version`; 返回 `{ ok, reason }`.
- `applyFfmpegResolved(canonical, source)`: 设置 `ffmpegChecked = true`, `ffmpegResolved`, `ffmpegSource`, 并清理 `x264Probe`/`hwProbe`/缩略图失败记录; 不再遍历全部候选. 若需保留环境变量优先, 可随后只调用一次 `ffmpegPath()` 或按 `ffmpegCandidates` 顺序决定实际生效值, 响应中的 `active` 必须返回实际生效值.

### 5.2 探测与配置分离

1. `normalizeThumbCfg`: 对 `sharpPath`/`ffmpeg` 不再无条件 `path.resolve`; 至少相对路径原样保留或置为原始 trim 值, 由校验层返回 `not-absolute-local`. 若只做 `path.resolve`, 手写 `thumbs.json` 中的相对路径会在读取时变成绝对路径, 绕过"相对路径拒绝"的要求.
2. 配置动作 `sharp` / `ffmpeg`:
   - 空路径 = 恢复自动: 先写配置空串, 清运行态/缓存, 再调用 `resetSharp()` 或 `ffmpegPath()` 自动探测. 自动探测仍保留内置候选, 但每个候选先 `inspect*Candidate` 校验, 通过后才 `loadSharpFrom`/`execFileSync`.
   - 非空路径 = 显式配置: 先 `inspect*Candidate` 静态校验 -> 失败直接 400, 不写配置, 不 require/exec -> 通过后 `verify*` 加载/执行验证 -> 失败 400, 不写配置 -> 通过后 `setThumbCfg` 持久化 -> 成功后 `apply*` 直接切换运行态. 不再在设置显式路径后调用 `resetSharp()` 重新扫描所有候选, 也不依赖 `resetFfmpeg()` 后下一次 `ffmpegPath()` 重扫.
   - 持久化失败 (`persistCfgOrThrow` 抛 500) 时保持旧运行态; 但需注意 `verifySharpModule` 已经 `require` 过候选, 模块副作用无法撤销; 因此静态校验必须在 `require` 前完成.
   - `sharp` 的"同一路径已加载直接返回 unchanged"捷径必须放在静态策略校验之后, 避免旧配置中不安全路径因已加载而绕过新策略.
3. 自动探测入口 `detectSharp()` / `ffmpegPath()`:
   - `detectSharp()` 对 `sharpCandidates()` 每个候选先 `inspectSharpCandidate`; `tryDefault()` 先用 `require.resolve('sharp')` 得到入口 (不执行), 由入口反推包目录并校验 `package.json`/可信根后再 `require(entry)`.
   - `ffmpegPath()` 对每个候选先 `inspectFfmpegCandidate`, 通过后才 `statSync` 和 `execFileSync`; PATH 结果 `which('ffmpeg')` 也走同一校验; 对 `ffmpegShadowed` 的二次 `-version` 也只针对已通过校验的候选.
4. 读接口副作用: 当前 `GET /api/config` 和 `GET /api/thumbcache` (含 `?cfg=play`) 会调用 `ffmpegPath()` / `ffmpegEncoderStatus()`, 可能触发候选执行. 可选方案:
   - 方案 A (改动小): 保留惰性探测, 但所有执行前已加路径校验; GET 仍可能执行一次已通过校验的候选.
   - 方案 B (更彻底分离): 启动时只做一次受控自动探测并缓存, GET 只读缓存状态; 显式 `probe` 动作才重新探测. 方案 B 可能影响依赖 GET 现场探测的测试与首次启动体验, 需要 lead 决策.

### 5.3 关键修改点清单

- `server.js`: `ADMIN_PERM_DEFAULTS`, `STRICT_NEW_KEYS`, 权限注释; 新增路径校验/验证/应用函数; 修改 `normalizeThumbCfg`; 修改 `detectSharp`, `resetSharp`, `loadSharpFrom` 或新增受控入口, `sharpCandidates` 的调用点, `ffmpegPath`, `resetFfmpeg`, `ffmpegCandidates` 调用点; 修改 `/api/thumbcache` POST 预闸与 `sharp` 分支; 修改 `/api/playcfg` POST 预闸与 `ffmpeg` 分支; 新增 `AUDIT_ACT` 条目与显式 `adminAudit` 调用; 可选修改 GET 接口探测策略.
- `public/index.html`: `LK_SHARP` / `LK_FFMPEG` 常量; `ADMIN_GROUPS` 增加两项; `spRenderThumb` Sharp 面板的 input/save/reset 改用 `sharpPath`; `spRenderPlay` FFmpeg 面板的 input/save/reset 改用 `ffmpegPath`; 其余控件保持 `cache`/`play`/`browse`.
- `public/sp-util.js`: 预计无需改动; 如改动 `spFfmpegSource` 或新增函数, 需要同步 `test/sputilcheck.mjs` 输出基线/名字清单, 且新增顶层函数会触发 658 函数计数.
- `README.md`: 默认开 6/关 13 -> 6/关 15; 默认关闭列表加入 `sharpPath` (Sharp 路径) 和 `ffmpegPath` (FFmpeg 路径); 默认关闭限制加入说明; 权限表链接保持.
- `docs/current/ARCHITECTURE.md`: 4.1 节权限项 19 -> 21, 默认开 6/关 13 -> 6/关 15; 表中 `cache` / `play` 含义注明不含路径设置; 新增两行; 补充可信路径策略和审计说明.
- `docs/current/CONFLICTS.md`: 按 C-19 之后追加新编号 (C-23), 记录 Q-02 旧权限可写路径的问题和修复验证命令; 分析阶段可先标 proposed/open, 实施后标 fixed 并写验证结果.

## 6. 审计记录设计

- 保留 `handle()` 通用审计钩子对一般管理写操作的兜底, 但在 `sharp` / `ffmpeg` 路径动作中增加显式细粒度记录:
  - `AUDIT_ACT` 增加例如 `'sharp.path': '改 Sharp 路径'`, `'ffmpeg.path': '改 FFmpeg 路径'`; 也可用 `'thumb.sharpPath'` / `'play.ffmpegPath'`, 只要与 `adminAudit` 的 `action` 一致并在 `AUDIT_ACT` 有中文标签.
  - 成功设置: `{ ip, user: req.__adm.user || null, via: req.__adm.viaLocal ? 'local' : 'remote', action: 'sharp.path', target: canonicalPath, ok: true, status: 200 }`; 清除/恢复自动: `target: '(auto)'` 或 `'(cleared)'`; FFmpeg 同理.
  - 拒绝: 权限 403 记录 `ok: false, reason: 'perm-denied'`; 路径策略 400 记录 `ok: false, reason: <校验原因码>, target: <原始路径截断到 200/240 字符>`; 加载/执行验证失败 `reason: 'verify-failed'`; 持久化失败 `reason: 'persist-failed'`; 记录目标路径时避免写入任何凭据或口令.
  - 为避免同一次请求既产生详细记录又产生通用 `thumbcache`/`playcfg` 粗记录, 可在显式 `adminAudit` 后设置 `req.__auditDetail = true`, 通用钩子检测到该标记就跳过; 若保留两条, 需要测试明确接受重复. 推荐前者, 审计页每条路径动作只留一条可读记录.
- `adminAudit` 自身失败不阻断请求的语义保持; 新记录仍写入同一 JSONL 并触发 `audit` 广播.
- 权限清单变更的审计已有 `admin.config` 的 `permDelta`, 新增键会自动出现在差异摘要, 不需要再改 `adminCfgDiff`.

## 7. 受影响测试与前端/文档同步点

| 文件/区域 | 当前断言或依赖 `[读码]` | Q-02 需要同步 |
| --- | --- | --- |
| `test/admsec.mjs` 第 13 节 (约 L631-685) | `PLAY_BODIES` 含 `ffmpeg` 动作; 断言 `play=true` 时 playcfg 三个动作全部 200; `cache=false` 时 thumbcache 动作列表含 `sharp` 全部 403 | 拆分 `transcoder`/`probe` 与 `ffmpeg` 路径动作; `play=true` 不再自动允许 `ffmpeg`; 从 cache 动作列表移除 `sharp`; 增加默认权限下 `sharp`/`ffmpeg` 403, 单独开 `sharpPath`/`ffmpegPath` 后 200/400 的矩阵 |
| `test/admsec.mjs` 按账号段 (约 L1005-1030) | 按账号 `play=false`/`play=true` 断言 playcfg 三个动作全部 403/200 | 同样拆分路径动作与 `play`; 增加按账号单独开关新键的用例 |
| `test/admsec.mjs` (约 L959) | `Object.keys(r.json.admin.myPerms).length === 19` | 改为 21, 并断言 `sharpPath`/`ffmpegPath` 为 false |
| `test/admcheck.mjs` 第 15 节迁移 (约 L453-476) | 老 `admin.json` 缺 `permVer`; 断言 `browseopts`/`sessTtlCtl`/`kickBatch`/`perms` 不继承残留 true | 增加 `sharpPath`/`ffmpegPath` 缺省 false 与残留 true 不继承的断言; 验证现有 `permVer=2` 配置缺新键也得到 false |
| `test/admui.mjs` (约 L534-565, L591-592, L617, L837-838, L899-900, L905-951, L1230, L1362, L1835, L1848) | 19 项/38 格; `ADM_NAMES` 19 个; 5 敏感/8 危险/3 致命/3 无等级; `已开放 6 / 19`; 账号行 `N / 19`; 权限锁覆盖率按全 false 注入 | 更新为 21 项/42 格; `ADM_NAMES` 增加 `[Sharp 路径]项目,操作权限` 和 `[FFmpeg 路径]项目,操作权限`; 敏感 7; `已开放 6 / 21`; 同步注释中的 19 |
| `test/admui.mjs` 5b (约 L713-725) | 远程默认视角断言 `sharp-save` `.disabled` 为 false (只测真 disabled, 没测 aria-disabled) | 改为断言 `sharp-save`/`ff-save` 在默认远程权限下被 `aria-disabled="true"` + `data-lock="权限不足"` 锁住; 单独开新键后才解锁; `sharp-pick`/`ff-pick` 仍按 `browse` 锁 |
| `test/admui.mjs` 第 10 节覆盖率 (约 L1832-1976) | 注入远程全 false, 扫描三个分区所有 `data-need`; 断言 `spVideoSec` 等仍 `cache` | 新键自动纳入扫描; 增加显式断言 Sharp 输入/保存/恢复默认 `data-need="sharpPath"`, FFmpeg 输入/保存/恢复默认 `data-need="ffmpegPath"`; 确认其他控件仍 `cache`/`play` |
| `test/setcheck.mjs` Sharp 面板 (约 L1090-1270) | 注入 `it.sharpPath`; 检查恢复默认锁, 保存, 空值确认; 依赖 `cache` 权限上下文 | 本地页面仍不受新权限影响; 增加远程/全关状态下新键锁; 同步 `data-need`/`LK_SHARP` 相关断言 (若测试检查) |
| `test/setcheck.mjs` 视频播放面板 (约 L1540-1660, L1795-1848) | `needKeys` 断言 `needCache===0`, `needPlay>=7`, 含 `browse`; 断言 `spFfSave` 发 `/api/playcfg` `action:'ffmpeg'` | FFmpeg 路径 3 个控件从 `play` 改为 `ffmpegPath` 后 `needPlay` 数量下降; 改为断言 `needFfmpegPath>=3`, 非路径控件仍 `play`; 请求端点不变; 增加远程全关锁测试 |
| `test/syncaliascheck.mjs` (约 L139-145) | 顶层函数 658, CRLF 行数 21729 | 若不新增顶层函数, 658 不变; 修改 `public/index.html` 后 CRLF 行数必须更新为新值并保持 CRLF |
| `test/sputilcheck.mjs`, `syncwiringcheck.mjs`, `syncgatecheck.mjs`, `syncaliascheck.mjs`, `partlint.mjs` | 658 个顶层函数; `public/parts.json` 对账; `sp-util.js` 输出基线 | 避免在 `public/index.html` / `public/sp-util.js` 新增顶层函数; 若必须新增, 需要 lead 允许修改 `public/parts.json` 并同步这些计数; 若改 `sp-util.js` 输出需更新哈希基线 |
| `test/synclive.mjs` | 初始 `thumbs.json` 字段与 `playcfg` 签名键 (`ffmpeg`, `transcoder`, `lastTranscode` 等) | 若 GET `/api/thumbcache` 返回字段不变, 预计无影响; 若新增字段或改变探测时机, 需同步 |
| `test/p0fix.mjs`, `cachecheck.mjs`, `capcheck.mjs`, `numcheck.mjs`, `p0-gate.mjs` | 使用本机管理请求调用 `thumbcache`/`playcfg` | 本机 `viaLocal` 放行, 预计不受权限拆分影响; 若改 `normalizeThumbCfg`/GET 探测需回归 |
| lint 套件 | `fwlint` 零全角, `commentlint` 0 违规, `bomlint`, `tierlint`, `versionlint`, `changeloglint` | 所有改动文件 (含本分析文档) 只用 ASCII 标点; 不新增无对应函数的注释引用; 不改版本号; 不触发档位变化 |
| 新专项测试 | 尚无 Q-02 专项套件 | 建议新增 `test/q02pathguard.mjs` 并在 `test/runall.mjs` 登记; 是否同步 `test/README.md` 由 lead 确认 |

## 8. 正负测试设计

### 8.1 权限与迁移

- 正: 本机 `viaLocal` 调用 `sharp`/`ffmpeg` 合法路径 200; 远程 `cache=true, sharpPath=false` 调用 `sharp` 403; 远程 `play=true, ffmpegPath=false` 调用 `ffmpeg` 403; 远程 `cache=false, sharpPath=true` 调用 `sharp` 不再被 `cache` 挡住, 其他 `thumbcache` 动作仍 403; 远程 `play=false, ffmpegPath=true` 调用 `ffmpeg` 不再被 `play` 挡住, `transcoder`/`probe` 仍 403; `path: ''` 清除/恢复默认同样受新键保护.
- 正: 全新 `admin.json` 的 `remotePerms` 含 21 键且 `sharpPath=false`, `ffmpegPath=false`; 旧配置无 `permVer` 或 `permVer=2` 缺新键时两键为 false; 老配置残留 `sharpPath:true`/`ffmpegPath:true` 不被继承; 用户显式打开并保存后为 true.
- 负: 远程默认权限账号提交 `{action:'sharp', path:'C:\\...'}` 和 `{action:'ffmpeg', path:'C:\\...'}` 均 403, `thumbs.json` 内容与 mtime 不变; 关闭 `cache` 不影响 `sharpPath=true` 的合法设置, 反向亦然.

### 8.2 路径策略负向 (必须断言未加载/未执行)

- 为每种负向输入创建带副作用的标记文件: 恶意 `evil.js` 在 `require` 时写标记; 恶意 `sharp` 包在 `index.js` 中写标记; 恶意 `.bat`/`.cmd`/`.js` 或改名的 `ffmpeg.exe` 在运行时写标记. 调用 API 或启动探测后断言返回 400/403, 配置未变, 标记文件不存在.
- UNC: `\\server\share\sharp`, `\\server\share\ffmpeg.exe`, `//server/share/...`.
- 映射盘: 若测试机有网络映射盘, 直接测; 否则对 `canonicalLocalPath` 做注入/桩测试, 模拟 `realpathSync.native` 返回 `\\?\UNC\server\share\...`, 断言拒绝且不执行.
- 相对/根相对/设备路径: `sharp`, `.\sharp`, `..\sharp`, `C:sharp`, `\Windows\x`, `\\?\C:\x`, `\\.\x`.
- 临时目录: `%TEMP%\q02\evil\sharp`, `%TEMP%\q02\ffmpeg.exe`, `%LOCALAPPDATA%\Temp\...`, `C:\Windows\Temp\...` (若可写).
- 任意 JS/脚本: `E:\LanShelf\test\fixtures\q02\evil.js`, `%TEMP%\evil.js`, `%TEMP%\evil.cmd`, `%TEMP%\evil.ps1`, `%TEMP%\notpe.exe`.
- 不可信目录: 未列入可信根的本地目录 (例如临时创建的 `C:\Users\<user>\Downloads\q02\sharp` 或 `D:\q02\...`), 即使内含结构完整的 fake sharp 包或 PE 文件也应拒绝.
- 不存在路径: 可信根下的不存在目录/文件; 断言 400 且不写配置.
- 符号链接/junction: 在可信根或仓库测试夹具下创建指向 `%TEMP%` 或 UNC 的链接, 断言 realpath 复检拒绝且标记不存在; 测试后清理链接.
- 配置文件篡改: 直接把 `thumbs.json` 写成 UNC/临时/任意 JS 路径, 启动或触发 `detectSharp`/`ffmpegPath`; 断言跳过危险候选, 标记不存在, 服务不崩溃; 自动探测仍能回退到合法内置候选.
- 环境变量候选: `SHARP_PATH` / `FFMPEG` 指向临时目录或任意 JS/非 PE, 断言跳过且不执行; 合法内置候选仍可用.
- FFmpeg 非 FFmpeg 文件: 把文本文件或普通 JS 重命名为 `ffmpeg.exe` 放在可信测试目录, 断言静态阶段或版本输出校验失败; 注意若 MZ 头伪造且路径可信, 版本探测阶段会执行, 该用例应放在不可信路径以验证执行前拒绝, 或明确预期为版本校验失败.

### 8.3 路径策略正向

- 正: 使用本机已安装 sharp 的包目录 (`require.resolve('sharp')` 所在包目录) 或测试夹具在可信根 (如 `BASE_DIR` 下测试目录) 构造的 fake sharp 包 (仅测试用) 设置路径, 断言 200, `thumbs.json` 保存规范路径, `imageThumbs.engine === 'sharp'`, `sharpSource` 含 `manual`.
- 正: 使用本机 `which('ffmpeg')` 或项目自带 `ffmpeg\bin\ffmpeg.exe` 设置路径, 断言 200, `thumbs.json` 保存规范路径, 返回的 `active` 与实际 `ffmpegPath()` 一致, 后续媒体路径可用.
- 正: 清空 `sharpPath` / `ffmpeg` 或调用恢复默认, 断言 200 且 `auto: true`, `thumbs.json` 对应字段为空, 内置自动探测仍能找到合法候选 (有安装时).
- 正: 同一路径重复保存走 no-op 捷径但先通过路径策略校验; 合法路径仍 200.
- 正: 持久化失败注入 (目录只读/写失败) 返回 500, 旧配置和旧运行态保持; 不把未验证或未落盘的路径当成成功.

### 8.4 审计与前端

- 审计: 成功设置 Sharp/FFmpeg 路径后读取 `logs/admin-audit.log`, 断言有 `sharp.path`/`ffmpeg.path` 记录, 含 `user`/`ip`/`via`/`ok:true`/规范 `target`; 拒绝路径有 `ok:false` 与原因码; 权限 403 有失败记录; 清除/恢复默认有记录; 通用钩子不重复或重复策略符合实现约定; 审计格式化输出中文标签.
- 前端静态/浏览器: 权限面板渲染 21 项, 两个新项在 ops 组且默认关闭; 开启/关闭可保存; `ops`/`content` 预设不含新项, `all` 含新项; 远程全关时 Sharp/FFmpeg 路径输入框只读 + `aria-disabled` + `data-lock`, 保存/恢复默认按钮 `aria-disabled` + `data-lock`; 仅有 `cache`/`play` 时仍锁; 仅有 `sharpPath`/`ffmpegPath` 时对应控件解锁; `sharp-pick`/`ff-pick` 仍按 `browse` 锁; 只读复制按钮不受影响; 保存/恢复默认请求体不变.
- 文档/契约: `npm run check:doc` 通过; README 与 ARCHITECTURE 中权限项数量, 默认值, 默认关闭列表, 路径策略描述与代码一致; CONFLICTS 新条目有验证命令与结果.

## 9. 风险与未决点

1. 可信根白名单范围未定 `[推断]`: 需要决定手动配置是否只允许 `BASE_DIR`/ProgramFiles/ProgramData/包管理器全局目录, 是否允许本地管理员通过环境变量追加自定义目录 (例如 `D:\Tools\sharp`), 以及可移动盘是否允许. 范围过宽会削弱"不可信目录拒绝", 过窄会拒绝现有合法自定义安装.
2. 映射盘检测方法未实测 `[推断]`: `fs.realpathSync.native` 对 Windows 映射盘是否稳定返回 `\\?\UNC\...` 需要实测; 备选是调用 Win32 `GetDriveTypeW`/PowerShell/CIM 获取 DriveType 并只允许 `DRIVE_FIXED`, 但会增加探测开销和缓存策略.
3. TOCTOU 风险 `[推断]`: 静态校验与 `require`/`execFileSync` 之间路径可能被替换或符号链接切换; 可信根应尽量由管理员 ACL 保护, 避免用户可写目录; 需要明确残余风险.
4. Sharp 静态校验无法保证包内代码安全 `[读码+推断]`: 恶意包可以命名为 `sharp` 并伪造 `package.json`/导出函数; 一旦在可信根中被 `require`, 代码已经执行. `require` 缓存无法卸载, 多次加载不同原生副本会占用内存. 当前全局 npm/pnpm/yarn 目录在用户目录下, 是否算可信需要明确.
5. FFmpeg 验证本身是执行 `[读码+推断]`: 恶意程序可伪造 PE 头和 `ffmpeg version` 输出并在验证时执行; 静态校验只能拦截未通过路径策略的负向用例. PATH 和 `%LOCALAPPDATA%\ffmpeg` 候选位于用户可控位置, 自动探测是否应默认信任它们需决策.
6. 环境变量来源策略未定 `[推断]`: `SHARP_PATH`, `NODE_PATH`, `FFMPEG`, `FFMPEG_PATH` 由本机运维设置, 是否视为可信来源, 还是同样套用严格可信根白名单; 无论哪种都应至少拒绝 UNC/映射/相对/临时/任意 JS/非 PE.
7. Sharp 单文件入口兼容性 `[读码]`: 当前注释和 `loadSharpFrom` 支持直接传 sharp 入口文件. Q-02 要求拒绝任意 JS, 需要决定是彻底拒绝单文件输入, 还是仅允许位于已验证 sharp 包内且等于解析入口的文件; 前者更简单安全, 但属于行为变更, 需要文档说明.
8. 读接口触发探测 `[读码]`: `GET /api/config`, `GET /api/thumbcache`, `GET /api/thumbcache?cfg=play` 当前调用 `ffmpegPath()` / `ffmpegEncoderStatus()`, 可能执行候选 exe; 若要做到"无恶意模块在探测/校验前被加载或执行", 自动探测候选本身也需校验; 是否进一步把探测从 GET 移到启动/显式 probe, 需要权衡测试与首次访问体验.
9. 新权限默认关闭的影响 `[读码+推断]`: 现有远程管理员即使有 `cache`/`play` 也不能再改 Sharp/FFmpeg 路径, 属于 Q-02 预期收紧; 需在 README/UI 确认文案中明确说明, 避免被误认为故障. `all` 预设会包含两项高危路径权限, 现有确认文案会按数据列出它们, 需确认文案足够醒目.
10. 审计重复与格式 `[读码]`: 通用钩子已为每次 POST 记录 `thumbcache`/`playcfg`; 若新增细粒度审计而不去重, 同一次操作会出现两条记录; 需确定去重标记或保留两条的约定.
11. `normalizeThumbCfg` 当前 `path.resolve` 会吞掉相对路径 `[读码]`: 若只改 API 校验而不改归一化, 手写 `thumbs.json` 的相对路径在读取时会被解析成绝对路径, 可能绕过相对路径拒绝; 修改归一化可能影响依赖当前回显格式的测试, 需回归.
12. 相邻缺陷 `[读码]`: `resetFfmpeg()` 未清 `aacCoderProbe`; `ffmpeg` 动作非空时返回 `active: p` 未考虑环境变量优先级; 可在 Q-02 一并修正或登记为独立问题.
13. 写入范围与测试约束 `[读码]`: 本任务允许文件不含 `public/parts.json`, `tools/dev/parts.mjs`, `package.json`; 因此前端不要新增顶层函数, 不要改版本号; 若确实需要新增前端函数, 需先由 lead 扩大允许范围并同步 `parts.json` 与 658 函数计数.
14. 基线全量尚未完成 `[文档]`: 隔离全量基线在后台运行, 本分析未执行任何测试; 实施后需按 brief 跑 `node --check server.js`, Q-02 专项, 权限/设置相关既有套件, `npm run check:doc`, 最终 `node test/runall.mjs --iso`.

## 10. 建议实施顺序 (等待 lead 授权)

1. 先落权限键与路由动作闸, 同步 `admin.json` 归一化和测试 (admsec/admcheck/admui/setcheck 的权限矩阵部分).
2. 落路径策略纯函数与 Sharp/FFmpeg 静态校验, 接入 `sharp`/`ffmpeg` 动作和 `detectSharp`/`ffmpegPath` 自动探测, 处理 `normalizeThumbCfg`.
3. 落配置与探测分离 (显式路径直接应用; 空路径才自动探测) 和审计记录.
4. 同步前端权限表/置灰文案, README, ARCHITECTURE, CONFLICTS, 新增专项测试并登记 runall.
5. 运行检查命令并等待独立验收; 记录实测输出到 report.md 与 status.md.
