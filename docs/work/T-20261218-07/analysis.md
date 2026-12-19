# T-20261218-07 (Q-03) 只读分析

- 基线: `a15d1c7a8066651821a838ce5bad87adabedf82b`
- 阶段: 只读分析. 本阶段只写 `docs/work/T-20261218-07/analysis.md` 与 `status.md`; 未改产品, 测试, 当前契约或其他任务包.
- 方法: 静态读取当前 `server.js`, `src/config-store.js`, 相关测试与 `docs/current/`. 未启动服务, 未运行任何测试或需要端口的命令; 除特别标注 `[文档]` 外, 本文件结论均为 `[读码]`.
- 范围: `setThumbCfg`, `setSearchCfg`, `writeRootsFile`, `writeAdminCfg`, `persistCfgOrThrow`, `writeFileAtomic`, `/api/thumbcache` 的 `setDir`/`prevClear`/`cap`/`video` 等写回点, 以及同一模式相邻配置写入口.

## 1. 结论摘要

1. 计划候选事实成立 `[读码]`: `/api/thumbcache` 的 `setDir`, `prevClear` 在 `await` 之前捕获整份 `cfg`, 恢复后用 `{ ...cfg, ... }` 调 `setThumbCfg` 整份写回; `await` 期间其他请求写入的 `cap`, `video`, `auto`, `dir` 等字段会被旧快照覆盖.
2. 额外发现同类旧快照写回点 `[读码]`:
   - `GET /api/thumbcache` 的空旧位置登记自动清理在 `await cacheStatCached`/`prevStatCached` 后用启动时捕获的 `cfg` 整份写回, 与 `cap`/`video`/`setDir` 并发会覆盖用户修改.
   - `runAutoClean` 与 `runPrevMove` 虽然是在写盘前重新 `getThumbCfg()`, 仍是整份对象写回; `prevMove` 收尾无条件清空 `prevDir`, 会抹掉搬运期间新登记的旧位置.
   - `setThumbCfg` 在 `/api/thumbcache` 的 `auto`, `cap`, `video`, `browse`, `engine`, `format`, `sharp` 与 `/api/playcfg` 的 `transcoder`, `ffmpeg` 分支中仍是整份快照写回; 这些分支当前大多在 `cfg` 读取后无 `await`, 但仍是旧模式, 且会被上述带 `await` 的旧快照写回覆盖.
   - `setSearchCfg`, `writeRootsFile`, `writeAdminCfg`, `writeCoversFile`, `setBrowseOpts` 也是整份配置写回. 这些路由当前在 `readJsonBody` 后到写盘前没有 `await`, 单进程下暂时不易交错, 但缺少统一字段级入口, 且 `writeAdminCfg` 的会话清理副作用发生在写盘之前, 存在失败不一致.
3. `src/config-store.js` 的 `writeFileAtomic` 语义本身是好的 `[读码]`: 先写 `<file>.tmp`, 再 `renameSync`; 写或改名失败会尝试 `unlinkSync(tmp)` 并抛出原错误; 成功后才调用 `onWritten`, 广播异常被捕获只记日志. `persistCfgOrThrow` 把写失败包装为 `httpStatus=500` 与 `httpMessage="写入 <label> 失败: ..."`, 并记日志. 当前 `setThumbCfg`, `setSearchCfg`, `setThemeCfg` 已经做到先落盘, 后提交内存; 但 `writeRootsFile`, `writeAdminCfg`, `writeCoversFile`, `setBrowseOpts` 直接用 `writeFileAtomic` 或自行写盘, 错误形状不统一.
4. 建议新增 `src/config-update.js`, 为每个配置文件创建一个单进程串行化的 read-modify-write 入口: 在临界区内取最新内存配置, 在深拷贝草稿上只修改本次字段, 归一化, 经 `persistCfgOrThrow` 原子落盘, 成功后再提交内存并返回 `{ before, next }`. 临界区只包含读当前值, 纯同步计算, 原子写盘和内存提交; 目录检查, 缓存清理, 搬运, 缩略图清理, 索引重建, ffmpeg/sharp 探测等耗时工作全部留在锁外.
5. 必须迁移的 `setThumbCfg` 调用点共 18 处, `setSearchCfg` 3 处, `writeRootsFile` 2 处, `writeAdminCfg` 2 处; 相邻的 `writeCoversFile` 2 处, `setBrowseOpts` 1 处, `setThemeCfg` 2 处, `writeUsersFile` 3 处. 逐点清单见第 3 节.

## 2. 当前实现与证据

### 2.1 持久化基础设施

- `src/config-store.js`:
  - `writeFileAtomic(file, body)`: `writeFileSync(file + '.tmp', body, 'utf8')` -> `renameSync(tmp, file)`; `catch` 中尽力 `unlinkSync(tmp)` 后抛出原错误; 成功后调用 `onWritten(file)`, 其异常被捕获并写 `sync commit error` 日志. `[读码]`
  - `persistCfgOrThrow(label, writer, cfg)`: 捕获 `writer(cfg)` 的异常, 生成 `写入 ${label} 失败: ${message}` 日志与 `httpStatus=500`, `httpMessage=...` 的 Error 并抛出. `[读码]`
  - `sendCfgSaveError(res, e, sendError)`: 仅对带整数 `httpStatus` 的错误转响应, 其余错误原样抛出. `[读码]`
- `server.js` 保留同名薄转发: `writeFileAtomic` 在 `server.js` 约 939 行, `persistCfgOrThrow` 约 3651 行, `sendCfgSaveError` 约 9953 行; 均只转发到 `configStore`. `[读码]`
- `test/configstore.mjs` 有静态结构钉子: `writeFileAtomic`/`persistCfgOrThrow`/`sendCfgSaveError` 必须保持 `function ... { ... configStore.xxx ... }` 且不超过 5 行. 迁移时不能把新逻辑塞进这三个薄转发. `[读码]`

### 2.2 配置读取, 缓存与提交模式

当前 7 个配置对象均为模块级变量 + 1 秒节流 + mtime 戳缓存:

| 配置 | 文件 | 读取/归一化 | 当前写入函数 | 内存提交 |
| --- | --- | --- | --- | --- |
| 缩略图/缓存/播放 | `thumbs.json` (`THUMB_CFG_FILE`) | `getThumbCfg`, `normalizeThumbCfg`, `readThumbCfgFile` | `setThumbCfg` -> `persistCfgOrThrow('thumbs.json', writeThumbCfgFile, normalized)` | 写成功后 `thumbCfg = normalized; thumbCfgStamp = -1; thumbCfgCheckedAt = 0` |
| 搜索 | `search.json` (`SEARCH_CFG_FILE`) | `getSearchCfg`, `normalizeSearchCfg`, `readSearchCfgFile` | `setSearchCfg` -> `persistCfgOrThrow('search.json', writeSearchCfgFile, normalized)` | 写成功后 `searchCfg = normalized; searchCfgStamp = -1; searchCfgCheckedAt = 0` |
| 共享文件夹/权限覆盖 | `folders.json` (`CONFIG_FILE`) | `getRoots`, `getOverrides`, `readRootsFile`, `normalizeRoots`, `normalizeOverrides` | `writeRootsFile(list, overridesIn)` -> `writeFileAtomic(CONFIG_FILE, ...)` | 路由写成功后分别给 `roots`, `overrides`, `rootsSorted`, `rootsStamp` 赋值; 启动初始化只写文件 |
| 远程管理员 | `admin.json` (`ADMIN_FILE`) | `getAdminCfg`, `readAdminCfg`, `clampAdminNum`, `normAdminPerms`, `normUserPerms` | `writeAdminCfg(next)` -> `writeFileAtomic(ADMIN_FILE, ...)` | 写成功后 `adminCfg = cfg; adminCfgCheckedAt = Date.now(); adminCfgStamp = statSync(...)` |
| 主题 | `theme.json` (`THEME_FILE`) | `getThemeCfg`, `normalizeThemeCfg`, `readThemeCfgFile` | `setThemeCfg` -> `persistCfgOrThrow('theme.json', writeThemeCfgFile, normalized)` | 写成功后 `themeCfg = normalized; themeCfgStamp = -1; themeCfgCheckedAt = 0` |
| 封面名单 | `covers.json` (`COVERS_FILE`) | `getCovers`, `readCoversFile`, `normalizeCovers` | `writeCoversFile(list, auto)` -> `writeFileAtomic(COVERS_FILE, ...)` | `/api/covers` 写成功后 `covers = { list: next, auto }` 并刷新 stamp/checkedAt |
| 浏览选项 | `browse.json` (`BROWSE_CFG_FILE`) | `getBrowseOpts`, `setBrowseOpts` | `setBrowseOpts(patch)` -> `writeFileAtomic(BROWSE_CFG_FILE, ...)` | 写成功后 `browseCfgCache = { stamp: -2, value: next }` |

补充 `[读码]`:
- `getThumbCfg`/`getSearchCfg`/`getThemeCfg`/`getAdminCfg`/`getCovers`/`getRoots`/`getUsers` 都返回内存缓存对象引用, 不是拷贝. 更新器不得原地修改传入的当前对象; 必须先经归一化/深拷贝得到草稿, 写成功后再替换内存引用.
- `getThumbCfg` 等在 setter 后把 `CheckedAt` 设为 0 或 `Date.now()`, 下次读取会重新 stat/read 或命中新缓存. 新入口提交内存时需保持同等缓存刷新语义, 否则下一次读取可能拿到旧值或重新读盘失败回默认值.
- `writeAdminCfg` 的 `prevLog` 取 `(adminCfg || {}).permLog` (约 2180 行), 不是 `getAdminCfg()`. 若缓存尚未加载而直接调用, 可能把已有 `permLog` 当作 `null` 写回; 新入口从最新已加载配置构造草稿可消除此隐患.
- `setBrowseOpts` 路由 `/api/browseopts` POST 约 11035 行直接返回 `setBrowseOpts(body || {})`, 没有本地 `try/catch`; 写失败时由 `handle` 外层捕获 (约 13117 行), 非 `httpStatus` 错误会返回 500 `服务器内部错误`, 内存与磁盘保持旧值. `[读码]`

## 3. 全部写回点审查表

### 3.1 `setThumbCfg` 调用点 (thumbs.json)

`setThumbCfg` 定义在 `server.js` 约 5080 行, 接收整份配置并归一化后写盘; 下面列出全部调用点.

| # | 位置 (当前基线行号) | 调用形态 | 旧快照/交错风险 | 迁移动作 |
| --- | --- | --- | --- | --- |
| T1 | `runPrevMove` 完成分支约 1789 行 | `setThumbCfg({ ...getThumbCfg(), prevDir: '' })` | 写前同步重新取当前值, 单进程内暂无跨 await 丢失; 但整份写回; 搬运期间若 `setDir` 登记了新的 `prevDir`, 这里会无条件清掉新登记; 写失败会抛出使搬运 job 进入 error | 改为条件字段更新: 仅当当前 `prevDir` 仍等于本次搬运源 `prevDir` 时清空; 写失败只记录日志, 不把已完成搬运标成失败, 保留旧登记等待后续清理 |
| T2 | `runAutoClean` 收尾约 6015 行 | `const current = getThumbCfg(); try { setThumbCfg({ ...current, lastClean, lastCleanRemoved, lastCleanFreed, lastCleanKept }) } catch` | 写前同步重新取值, P0-5 已保证不覆盖期间修改; 仍整份写回; 若未来 `get`/写盘变异步会回归 | 改为只提交 `lastClean*` 四个字段的原子 patch; 保持 `try/catch` 只记日志, 清理动作在锁外 |
| T3 | `/api/thumbcache` `action='setDir'` 约 10609 行 | `setThumbCfg({ ...cfg, dir: next, prevDir })`, `cfg` 捕获于约 10538 行 | **高风险**: 在 `cfg` 捕获后依次 `await readJsonBody` 之后的 `fsp.mkdir`, `fsp.access`, `dirHasCache(before)`; 期间并发 `cap`/`video`/`auto`/`browse`/`engine` 等已提交, 本分支恢复后用旧 `cfg` 覆盖这些字段; 同时 `prevDir` 基于旧 `cfg.prevDir` 计算; `before=cacheDir()` 在 await 前取值, 并发改目录时可能错误登记 | 目录创建/可写校验/`dirHasCache` 留在锁外; 锁内只读最新草稿计算 `dir`/`prevDir`; 采用乐观重试: 若锁内发现当前生效目录已不同于本次检查的 `before`, 释放锁重新检查; 锁内只提交 `dir`, `prevDir` 两字段 |
| T4 | `/api/thumbcache` `action='prevClear'` 无有效 `prevDir` 分支约 10631 行 | `setThumbCfg({ ...cfg, prevDir: '' })` | 本分支在 `cfg` 读取后没有 `await`, 当前单进程内暂不同步交错; 仍整份写回; 若并发请求已登记新 `prevDir`, 会无条件清掉 | 改为条件 patch: 仅当前 `prevDir` 仍为空/无效时写空; 若已有新有效登记则不覆盖 |
| T5 | `/api/thumbcache` `action='prevClear'` 主分支约 10635 行 | `const r = await clearCache(pdir, 'all'); setThumbCfg({ ...cfg, prevDir: '' });` | **高风险**: `clearCache` 是长时间磁盘删除; 期间 `video`, `cap`, `auto`, `setDir` 等写入成功后, 本分支用旧 `cfg` 整份覆盖; 若期间 `setDir` 登记了新的 `prevDir`, 也会被清空 | `clearCache` 留在锁外; 锁内条件 patch: 仅当最新 `prevDir` 仍等于本次清理的 `pdir` 时置 `''`; 响应中的 `prevDir` 取自更新结果 |
| T6 | `/api/thumbcache` `action='auto'` 约 10703 行 | 基于 `cfg` 构造 `patch`, `normalizeThumbCfg(patch)`, `setThumbCfg(next)` | 分支内无 await, 当前单进程下不易被同路由交错; 但整份写回且 `cfg` 是路由入口快照; 会被 T3/T5/T17 的旧快照写回覆盖; 并发两笔不同类 `auto` 若将来出现 await 会丢一类 | 锁内 mutator 以最新草稿为基底, 只合并请求携带的类与字段 (`on`/`unit`/`value`); 写成功后 `cleanOldThumbs` 继续 fire-and-forget, 不在锁内 |
| T7 | `/api/thumbcache` `action='cap'` 约 10726 行 | `const patch = { ...cfg }; ... setThumbCfg(normalizeThumbCfg(patch))` | 分支内无 await, 但 `cfg` 来自入口快照; 与 T3/T5/T17 并发时 `cap` 结果会被旧快照覆盖; 整份写回 | 只 patch 请求携带的 `capMode`/`capCeil`/`capRatio`/`capFixed` 字段; 保留其他字段; 写后 `readCapState()` 读最新 |
| T8 | `/api/thumbcache` `action='video'` 约 10744 行 | `setThumbCfg({ ...cfg, videoSecond: seconds })` 后 `await purgeVideoThumbs(...)` | 写盘发生在长清理之前, 当前同步写入本身在锁外无长等待; 但整份 `cfg` 快照会被 T3/T5/T17 覆盖; 写盘成功后的 `purgeVideoThumbs` 若抛错会让响应 500 但配置已改; 并发 `setDir` 会改变 `purgeVideoThumbs` 读取的 `cacheDir()` | 锁内只 patch `videoSecond`; 返回 `before/next` 计算 `changed`; 提交后再 `clearThumbFailures()` 与清理; 清理放锁外, 并决定捕获清理异常只记日志/返回 200 以免写成功却 500 |
| T9 | `/api/thumbcache` `action='browse'` 约 10778 行 | `if (changed) setThumbCfg(next)` | 分支内无 await; 整份快照; 会被带 await 的旧写回覆盖; `changed` 与响应基于旧 `cfg` | 只 patch 请求提供的 `browseSource`/`maxSourceMB`; 从 `before/next` 算 `changed` |
| T10 | `/api/thumbcache` `action='engine'` 约 10798 行 | `setThumbCfg({ ...cfg, imageEngine: want })` | 分支内无 await; 整份快照; 响应 `changed` 基于旧 `cfg` | 只 patch `imageEngine`; 写后清失败记录与 `resetLegacyUsable` |
| T11 | `/api/thumbcache` `action='format'` 约 10817 行 | `setThumbCfg({ ...cfg, thumbFormat: want })` | 分支内无 await; 整份快照 | 只 patch `thumbFormat`; 写后清失败记录 |
| T12 | `/api/thumbcache` `action='sharp'` 清空分支约 10831 行 | `setThumbCfg({ ...cfg, sharpPath: '' })` | 分支内无 await; 整份快照 | 只 patch `sharpPath: ''`; `resetSharp` 留锁外 |
| T13 | `/api/thumbcache` `action='sharp'` 设置分支约 10869 行 | `loadSharpFrom(p)` 等完成后 `setThumbCfg({ ...cfg, sharpPath: p })` | `loadSharpFrom` 是同步耗时操作, 当前无 await; 整份快照; 应避免把探测放进锁内 | `loadSharpFrom` 与路径校验在锁外; 锁内只 patch `sharpPath`; 写后 `resetSharp` 在锁外 |
| T14 | `/api/playcfg` `action='transcoder'` 约 10908 行 | `setThumbCfg({ ...cfg, transcoder: want })` | 分支内无 await; 整份快照; 会被带 await 的旧写回覆盖 | 只 patch `transcoder`; 写后清 `hwProbe` 在锁外 |
| T15 | `/api/playcfg` `action='ffmpeg'` 清空分支约 10938 行 | `setThumbCfg({ ...cfg, ffmpeg: '' })` | 分支内无 await; 整份快照 | 只 patch `ffmpeg: ''`; `resetFfmpeg` 锁外 |
| T16 | `/api/playcfg` `action='ffmpeg'` 设置分支约 10952 行 | `execFileSync(p, ['-hide_banner', '-version'])` 校验后 `setThumbCfg({ ...cfg, ffmpeg: p })` | `execFileSync` 同步耗时, 当前无 await; 整份快照; 不应放进锁内 | 校验与探测在锁外; 锁内只 patch `ffmpeg`; `resetFfmpeg` 锁外 |
| T17 | `GET /api/thumbcache` 空旧位置自动清登记约 11500 行 | `const cfg = getThumbCfg()` (约 11436 行); `await cacheStatCached(dir)` (约 11474 行); `await prevStatCached(pv)` (约 11481 行); `setThumbCfg({ ...cfg, prevDir: '' })` | **高风险**: 两个 await 期间 `cap`/`video`/`setDir`/`auto` 已提交, 恢复后旧 `cfg` 整份覆盖; 并发 `setDir` 登记的新 `prevDir` 也可能被清空; 该写回发生在 GET 中, 失败只 catch 记日志 | 统计与空判断留在锁外; 锁内条件 patch: 仅当最新 `prevDir` 仍等于本次判定为空的原始值且 `prevJob` 不在运行, 才置空; 失败保持原日志不抛 500 |
| T18 | `main()` 启动初始化约 13208 行 | `if (!existsSync(THUMB_CFG_FILE)) setThumbCfg(getThumbCfg())` | 启动阶段单线程, 尚未监听, 无并发; 用整份 setter 创建默认文件 | 可保留兼容 setter 或改用同步/await 的 updater 初始化; 需保证启动顺序不变 |

定义与依赖: `normalizeThumbCfg` 约 4976 行, `writeThumbCfgFile` 约 5057 行, `readThumbCfgFile` 约 5061 行, `getThumbCfg` 约 5068 行, `setThumbCfg` 约 5080 行. `[读码]`

### 3.2 `setSearchCfg` 调用点 (search.json)

`setSearchCfg` 定义在约 3725 行; `writeSearchCfgFile` 约 3700 行; `applySearchCfgChange` 约 3738 行.

| # | 位置 | 调用形态 | 风险 | 迁移动作 |
| --- | --- | --- | --- | --- |
| S1 | `/api/searchcfg` `action='defaults'` 约 10995 行 | `const before = getSearchCfg(); const lim = { ...SEARCH_CFG_DEFAULT }; delete lim.engine; next = setSearchCfg({ ...before, ...lim });` | 分支内无 await, 当前单进程下不易交错; 整份快照写回; 必须保留 "只恢复六项数值, 不覆盖 engine" 语义; `test/setcheck.mjs` 约 3269 行静态钉住字面量 `setSearchCfg({ ...before, ...lim })` | 锁内以最新草稿为基底, 只 patch 六个数值默认字段 (排除 `engine`); 返回 `{ before, next }`; 同步更新 `test/setcheck.mjs` 的静态断言或经 lead 同意保留等价字面量 |
| S2 | `/api/searchcfg` `action='set'` 约 11007 行 | `const before = getSearchCfg(); next = setSearchCfg({ ...before, ...((body && body.cfg) || {}) });` | 分支内无 await; 整份快照; 并发 `defaults`/`set` 若将来有 await 会互相覆盖; 响应与 `applySearchCfgChange` 基于 `before`/`next` | 只 patch 请求 `cfg` 中属于 `SEARCH_CFG_KEYS` 的字段; 锁内基于最新草稿合并; 写成功后再调用 `applySearchCfgChange(before, next)` (其内部可能启动扫描/拉起 Everything/挂定时器, 全部在锁外) |
| S3 | `main()` 启动初始化约 13223 行 | `if (!existsSync(SEARCH_CFG_FILE)) setSearchCfg(getSearchCfg())` | 启动阶段无并发 | 可保留兼容 setter 或迁移初始化 |

### 3.3 `writeRootsFile` 调用点 (folders.json)

`writeRootsFile(list, overridesIn)` 定义在约 1030 行, 直接 `writeFileAtomic(CONFIG_FILE, body)`, 不经过 `persistCfgOrThrow`; 文件同时保存 `folders` 与 `overrides` 两个顶层字段.

| # | 位置 | 调用形态 | 风险 | 迁移动作 |
| --- | --- | --- | --- | --- |
| R1 | `POST /api/roots` 约 11131 行 | 读 `diskRoots = getRoots()` (约 11068 行), `nextOv = getOverrides()` (约 11087 行), 同步计算后 `writeRootsFile(next, nextOv)`; 成功后更新 `roots`, `overrides`, `rootsSorted`, stamps; 失败 `sendError(res, 500, '写入 folders.json 失败: ...')` | `readJsonBody` 后到写盘前无 await, 当前单进程下暂不交错; 但整份对象写回; 错误未走 `persistCfgOrThrow`; 若将来在计算中插入 await 会丢失并发修改; 若写成功而后续内存赋值异常会不一致 | 用 folders.json 专用 updater, 锁内以最新 `{folders, overrides}` 草稿执行请求的规范化/重命名/校验/覆盖表迁移, 只提交该文件的两个字段; 写盘经 `persistCfgOrThrow('folders.json', ...)`; 成功后一次提交 `roots`, `overrides`, `rootsSorted`, `rootsStamp`, `rootsBroken=false`; `scheduleSearchRebuild` 留锁外 |
| R2 | `main()` 启动初始化约 13188 行 | 若 `folders.json` 不存在, `writeRootsFile(DEFAULT_ROOT ? normalizeRoots(...) : [], {})` | 启动阶段无并发 | 可保留直接写或走 updater 初始化 |

### 3.4 `writeAdminCfg` 调用点 (admin.json)

`writeAdminCfg(next)` 定义在约 2177 行; 内部重新归一化各字段, 生成 `permVer: PERM_SCHEMA`, 保留 `prevLog` (当 `next` 无 `permLog` 时沿用 `(adminCfg || {}).permLog`), 直接 `writeFileAtomic(ADMIN_FILE, ...)`, 成功后设置 `adminCfg`, `adminCfgCheckedAt`, `adminCfgStamp`.

| # | 位置 | 调用形态 | 风险 | 迁移动作 |
| --- | --- | --- | --- | --- |
| A1 | `/api/admin/config` POST 约 3126 行 | `const before = getAdminCfg()` (约 3025 行); 计算 `next`; 若 `remoteEnabled` 由开变关, 先在约 3117-3124 行 `clearAdminSessions()`; 然后 `const saved = writeAdminCfg(next)`; 之后 `adminAudit(...)`; 该路由无本地 `try/catch` | 当前 `readJsonBody` 后到写盘前无 await, 暂不交错; 但整份写回; **会话清理发生在写盘之前**, 写盘失败时会话已清空而 `remoteEnabled` 仍为旧值, 失败不一致; `writeAdminCfg` 抛原始 fs 错误, 外层 `handle` 仅返回 500 `服务器内部错误` 且不记 `admin.config` 审计; `prevLog` 依赖原始 `adminCfg` 变量 | 锁内基于最新草稿计算权限/通道/时限/单位变更, 只提交本次相关字段 (含条件 `permLog`); 写盘经 `persistCfgOrThrow('admin.json', ...)`; **先成功提交, 再**执行 `clearAdminSessions()` (关闭远程时), 记日志, 记审计; 路由捕获错误用 `sendCfgSaveError` 返回 `写入 admin.json 失败`; 保持 `permVer`, `maxHours` 迁移, 权限联动规则不变 |
| A2 | `/api/users` `action='delete'` 约 10471 行 | `const ac = getAdminCfg(); ... writeAdminCfg(Object.assign({}, ac, { userPerms: up }))` 包在 `try/catch` 中, 失败只 `log('清理账号权限失败:' + e.message)` | 跨文件事务问题: `writeUsersFile(next)` 已成功删除账号后, 清理 `admin.json` 的 `userPerms` 失败会被吞掉并返回 200, 留下孤儿权限记录; 整份快照写回; 成功后下一次同名账号可能继承旧权限 | 改用 admin updater 的字段 patch: 只删除匹配大小写不敏感的 `userPerms` 键; 是否把清理失败升级为响应错误需 lead 决策; 至少不能再用旧整份快照覆盖并发 admin 配置; 记录跨文件非原子残余风险 |

### 3.5 `persistCfgOrThrow` 与 `writeFileAtomic` 调用点

`persistCfgOrThrow` 当前调用者 `[读码]`:
- `setThemeCfg` 约 3207 行 (`theme.json`)
- `setSearchCfg` 约 3727 行 (`search.json`)
- `setThumbCfg` 约 5082 行 (`thumbs.json`)
- 定义转发 `server.js` 约 3651 行

`writeFileAtomic` 全部调用点 `[读码]`:

| 位置 | 目标 | 类别 | Q-03 处置 |
| --- | --- | --- | --- |
| `writeRootsFile` 约 1045 行 | `folders.json` | 配置 | 迁入 folders updater, 内部经 `persistCfgOrThrow` |
| `setBrowseOpts` 约 1135 行 | `browse.json` | 配置 | 迁入 browse updater 或至少字段 patch + 统一错误包装 |
| `writeUsersFile` 约 1512 行 | `users.json` | 账号配置 | 相邻审查: 当前在路由写成功后才 `reloadUsers()`, 失败不提交内存, 基本一致; 非本次核心但建议后续纳入统一入口; 删除用户跨文件清理见 A2 |
| `writeAdminCfg` 约 2195 行 | `admin.json` | 配置 | 迁入 admin updater, 经 `persistCfgOrThrow` |
| `writeThemeCfgFile` 约 3180 行 | `theme.json` | 配置 | 无 HTTP 写入口, 仅启动初始化; 可经 updater 统一 |
| `writeSearchCfgFile` 约 3701 行 | `search.json` | 配置 | 经 search updater |
| 搜索索引元数据约 3960 行 | `SEARCH_IDX_META` | 索引/缓存 | 非配置, 不纳入字段级配置更新; 长任务写盘, 保持现状 |
| 搜索索引文件约 4081 行 | `SEARCH_IDX_FILE` | 索引/缓存 | 非配置, 不纳入 |
| `writeCoversFile` 约 4871 行 | `covers.json` | 配置 | 迁入 covers updater 或字段 patch |
| `writeThumbCfgFile` 约 5058 行 | `thumbs.json` | 配置 | 经 thumbs updater |
| 字幕缓存 `.meta` 约 8169 行 | 字幕缓存 | 缓存 | 非配置, 不纳入 |
| 字幕缓存 `.meta` 约 8246 行 | 字幕缓存 | 缓存 | 非配置, 不纳入 |

未经过 `writeFileAtomic` 的其他文件写: 本机令牌约 1626 行, `admin-secret.key` 约 2214 行, 文件直链密钥约 10092 行, 管理审计轮转约 2313 行, 诊断日志约 601 行等; 不属于 JSON 配置字段级 RMW 范围. `[读码]`

### 3.6 相邻配置写入口 (建议同批统一, 避免遗漏)

| 入口 | 位置 | 当前行为 | 风险/迁移建议 |
| --- | --- | --- | --- |
| `/api/covers` POST | 约 10508-10529 行 | `writeCoversFile(next, auto)` 成功后 `covers = {list, auto}`; 失败返回 500 `写入 covers.json 失败` | 整份写回; `auto` 省略时用 `getCovers().auto`; 当前无 await, 但建议 covers updater: 只 patch 请求提供的 `covers` 与可选 `auto`; 写失败内存/磁盘不变 |
| `/api/browseopts` POST -> `setBrowseOpts` | 约 1130 行, 路由约 11035 行 | 同步读 `getBrowseOpts()`, 写全量 `{hideSystem}`, 成功后更新 `browseCfgCache` | 整份写回; 错误未包装; 建议 browse updater 只 patch `hideSystem`, 经 `persistCfgOrThrow('browse.json', ...)` |
| `setThemeCfg` | 约 3205 行; 仅启动初始化约 13216 行 | `persistCfgOrThrow` 写盘后提交内存 | 已满足失败一致性; 无 HTTP 写入口; 可统一入口但不强制 |
| `/api/users` 三个写点 | 约 10444, 10461, 10489 行 | `writeUsersFile` 成功后 `reloadUsers()`; 失败返回 500 `写入 users.json 失败` | 当前内存/磁盘一致; `writeUsersFile` 直接 `writeFileAtomic`, 未走 `persistCfgOrThrow`; 与 A2 跨文件清理相关 |
| `writeAdminCfg` 内部 `prevLog` | 约 2180 行 | 读 `(adminCfg || {}).permLog` | 依赖缓存已加载; 新 updater 以 `getAdminCfg()` 最新草稿为基底 |

## 4. 旧快照覆盖风险与交错时序

以下时序均基于当前代码 `[读码]`, 单进程 Node 事件循环中 `await` 会让出执行权.

### 4.1 `setDir` 与 `cap` (验收必测)

1. 请求 A `POST /api/thumbcache { action:'setDir', dir: X }`:
   - 约 10536 行 `await readJsonBody(req)` 后, 约 10538 行 `const cfg = getThumbCfg()` 捕获旧配置 (假设 `capMode='unlimited'`).
   - 约 10593 `await fsp.mkdir(X, {recursive:true})`, 约 10594 `await fsp.access(X, W_OK)`, 约 10606 `await dirHasCache(before)` 连续让出.
2. 请求 B `POST /api/thumbcache { action:'cap', capMode:'manual', capFixed: 3 }`:
   - 读取到同一旧 `cfg` (或当前配置), 在约 10726 行 `setThumbCfg({...cfg, capMode:'manual', capFixed:3})` 同步落盘并提交内存; 此时 `thumbs.json` 与内存均为新 cap.
3. 请求 A 恢复:
   - 约 10609 行 `setThumbCfg({ ...cfg, dir: next, prevDir })`, 其中 `cfg` 仍是步骤 1 的 `capMode='unlimited'`, 写回后把 B 的 cap 覆盖回 `unlimited`; B 响应曾为 200, 但最终丢失.
   - 同样会覆盖期间 B 修改的 `videoSecond`, `auto`, `browseSource`, `imageEngine`, `thumbFormat`, `transcoder`, `ffmpeg`, `sharpPath` 等.

### 4.2 `prevClear` 与 `video` (验收必测)

1. 请求 A `POST /api/thumbcache { action:'prevClear' }`:
   - 约 10538 行捕获 `cfg` (假设 `videoSecond=4`, `prevDir=P`).
   - 约 10634 行 `await clearCache(pdir, 'all')` 长时间删除旧位置缓存.
2. 请求 B `POST /api/thumbcache { action:'video', seconds: 9 }`:
   - 约 10744 行 `setThumbCfg({ ...cfg, videoSecond: 9 })` 成功提交, 内存/磁盘均为 9; 然后 B 自己 `await purgeVideoThumbs(...)`.
3. 请求 A 的 `clearCache` 完成:
   - 约 10635 行 `setThumbCfg({ ...cfg, prevDir: '' })`, 其中 `cfg.videoSecond` 仍为 4, 把 B 的 9 覆盖回 4; 最终内存/磁盘只有 `prevDir=''`, 丢失 `videoSecond=9`.

### 4.3 `GET /api/thumbcache` 空登记自动清与 `cap`

1. GET 请求约 11436 行捕获 `cfg`, 约 11474 `await cacheStatCached(dir)`, 约 11481 `await prevStatCached(pv)` 让出; 此时判定旧位置为空 (`prevFiles===0`).
2. 并发 `cap` 请求成功写入新 `capMode`/`capFixed`.
3. GET 恢复, 约 11500 行 `setThumbCfg({ ...cfg, prevDir: '' })`, 用旧 `cfg` 覆盖掉刚写入的 cap; 同时若期间 `setDir` 登记了新的 `prevDir`, 也会被无条件清空.

### 4.4 `runPrevMove` 收尾清空新登记

- `prevMove` 搬运可能持续数分钟; 期间 `setDir` 可能把当前目录切走并登记新的 `prevDir` (新旧位置).
- 搬运完成且 `remainFiles===0` 时, 约 1789 行 `setThumbCfg({ ...getThumbCfg(), prevDir: '' })` 无条件清空 `prevDir`; 虽然它写前取到了最新对象, 未覆盖其他字段, 但会把期间新登记的 `prevDir` 抹掉, 面板丢失旧位置提示. 若期间 `cap` 等变更已提交, 因同步取+写, 单进程内不会丢失; 仍需改为条件字段更新.

### 4.5 `runAutoClean` 收尾

- 约 5957-6016 行: 清理开始时读 `cfg` 仅用于决定扫描范围; 多轮 `await sweep(...)` 期间用户修改保留期/上限/目录; 结束时约 6013 重新 `getThumbCfg()` 后只合并 `lastClean*`; 当前单进程内基本正确 (P0-5), 但仍整份写回; 若 `getThumbCfg` 缓存或将来异步化会丢修改. 应改为只 patch 四个 `lastClean*` 字段.

### 4.6 写盘失败与副作用不一致

- `/api/admin/config` 约 3117-3126 行: 若 `remoteEnabled` 由开变关, 先 `clearAdminSessions()` 清空全部管理会话, 再 `writeAdminCfg(next)`. 若写盘失败:
  - 磁盘与内存 `adminCfg` 保持旧值 `remoteEnabled=true`;
  - 但管理会话已被清空; 远程管理员被迫重新登录, 与配置状态不一致; 且路由无本地 `try/catch`, 外层返回 500 `服务器内部错误`, 不记 `admin.config` 审计.
- `/api/users` `action='delete'` 约 10459-10479 行: `writeUsersFile(next)` 成功后才 `writeAdminCfg` 清理权限; 后者失败被 `catch` 吞掉只写日志, 路由仍返回 200, 磁盘 `users.json` 已删除账号而 `admin.json.userPerms` 仍留孤儿键.
- `/api/thumbcache` `video` 约 10744-10752 行: 配置写成功后 `await purgeVideoThumbs(...)`; 若 `purgeVideoThumbs`/`purgeCacheBucket` 抛出异常, 外层 `sendCfgSaveError` 对非 `httpStatus` 错误原样抛出, 最终响应 500, 但内存与磁盘均已是新 `videoSecond`, 客户端可能误以为保存失败而重试.
- `/api/thumbcache` `prevClear` 写盘失败: 文件已删除 (不可逆), 但 `prevDir` 内存/磁盘保持旧登记; 返回 500; 下次 GET 若发现旧位置为空会再次尝试清登记. 这是可接受的最终一致路径, 但测试需明确.

## 5. 字段级原子更新入口设计

### 5.1 模块与 API

建议新增 `src/config-update.js`, 不引入外部依赖, 只 require 内置模块 (可不 require 任何模块), 依赖注入到 `server.js`. 每个配置文件创建一个独立 updater, 例如:

```js
const thumbsUpdater = createConfigUpdater({
  label: 'thumbs.json',
  getCurrent: getThumbCfg,
  normalize: normalizeThumbCfg,
  persist: (next) => persistCfgOrThrow('thumbs.json', writeThumbCfgFile, next),
  commit: (next) => { thumbCfg = next; thumbCfgStamp = -1; thumbCfgCheckedAt = 0; },
  log: (...a) => log(...a),
});
```

核心函数:

```js
// createConfigUpdater(deps) -> { update, pending, active }
// update(mutator) -> Promise<{ before, next, skipped? }>
// mutator(draft) 接收最新配置的深拷贝/归一化副本; 可直接修改草稿字段,
// 也可返回 { skip: true } 表示条件不满足不写盘.
```

建议行为 `[设计]`:
1. 每个 updater 内部维护 Promise 链 `tail`; `update` 串行排队, 同一配置文件任一时刻最多一个执行者 (`active <= 1`). 不同配置文件用不同 updater, 可独立并行; 不实现跨进程锁, 继续依赖现有 `acquireInstanceLock(DATA_DIR)` 的单实例保证.
2. 临界区内:
   - `const before = normalize(getCurrent())`; 归一化必须产生全新对象及全新嵌套对象 (或显式 `structuredClone`/JSON 深拷贝), 禁止修改缓存原对象.
   - 调 `mutator(draft)`; mutator 必须是纯同步函数, 不调用任何异步 I/O 或耗时任务; 只改本次负责的字段.
   - 若 mutator 返回 `{ skip: true }` 或抛出校验错误: 不写盘, 不提交, 不广播; 校验错误按原错误抛出 (路由映射 400/500).
   - `const next = normalize(draft)`; `await persist(next)`; `persist` 用 `persistCfgOrThrow` 包装, 写失败会抛出 `httpStatus=500` 错误.
   - 仅在 `persist` 成功后执行 `commit(next)`; 提交应只做简单赋值, 不抛异常; 建议用 `try/catch` 包住并在异常时记录并回读磁盘/保持内存与磁盘一致.
   - 返回 `{ before, next }`; 调用方从两者差异计算 `changed`, 并生成响应与日志.
   - `finally` 中释放活动标记并让队列继续; 前一任务失败不阻断后续任务 (内部 `tail = run.catch(() => {})`).
3. 提供 `patch` 语义的辅助: 对顶层字段使用 `update((d) => ({ ...d, ...patch }))` 或直接 `Object.assign(d, patch)`; 对嵌套对象 (`auto`, `userPerms`, `overrides`) 由 mutator 在草稿副本上逐字段合并, 保留未提及字段. 不要提供接受旧整份对象并整份覆盖的兼容入口给路由使用; 旧 `setThumbCfg` 等仅可保留给启动初始化和现有测试桩, 并标注为内部兼容.
4. 锁范围只覆盖: 取当前值 -> 纯同步 mutator -> 归一化 -> 原子写盘 -> 内存提交 -> 返回. 不把 `dirHasCache`, `mkdir`, `access`, `clearCache`, `purgeVideoThumbs`, `cleanOldThumbs`, `runAutoClean` 的 sweep, `loadSharpFrom`, `execFileSync`, `applySearchCfgChange`, `scheduleSearchRebuild`, `clearAdminSessions`, `adminAudit`, `readJsonBody` 放进锁内.

### 5.2 各配置文件适配

| 配置文件 | 当前值草稿 | 归一化 | 写盘 | 提交内存 | 字段 patch 示例 |
| --- | --- | --- | --- | --- | --- |
| `thumbs.json` | `getThumbCfg()` | `normalizeThumbCfg` | `persistCfgOrThrow('thumbs.json', writeThumbCfgFile, next)` | `thumbCfg=next; thumbCfgStamp=-1; thumbCfgCheckedAt=0` | `{videoSecond}`, `{dir,prevDir}`, `{capMode,capCeil,capRatio,capFixed}`, `{imageEngine}`, `{thumbFormat}`, `{sharpPath}`, `{transcoder}`, `{ffmpeg}`, `{browseSource,maxSourceMB}`, `{auto:{...}}`, `{lastClean,...}` |
| `search.json` | `getSearchCfg()` | `normalizeSearchCfg` | `persistCfgOrThrow('search.json', writeSearchCfgFile, next)` | `searchCfg=next; searchCfgStamp=-1; searchCfgCheckedAt=0` | 请求 `cfg` 中的已知键; `defaults` 六个数值键 (排除 `engine`) |
| `folders.json` | `{ folders: getRoots(), overrides: getOverrides() }` | `normalizeRoots` + `normalizeOverrides` | `persistCfgOrThrow('folders.json', writeRootsFile, next)` | `roots=next.folders; overrides=next.overrides; rootsBroken=false; setRootsSorted(roots); rootsCheckedAt=Date.now(); rootsStamp=statSync(CONFIG_FILE).mtimeMs` (失败 stat 时 -1) | 整文件两个顶层字段由同一 mutator 计算并一起提交; 不允许单独半写 |
| `admin.json` | `getAdminCfg()` | 现有字段归一化逻辑抽为 `normalizeAdminCfg(draft)` (保留 `permVer`, `maxHours` 迁移, `permLog` 规则) | `persistCfgOrThrow('admin.json', writeAdminCfgFile, next)` | `adminCfg=next; adminCfgCheckedAt=Date.now(); adminCfgStamp=statSync(...)` | `remoteEnabled`, `sessTtl`, `idleMinutes`, `maxMinutes`, `uiUnits`, `remotePerms`, `userPerms`, 条件 `permLog` |
| `covers.json` | `getCovers()` 转 `{covers: list, auto}` | `normalizeCovers` + boolean auto | `persistCfgOrThrow('covers.json', writeCoversFile, next)` | `covers={list:next.covers, auto:next.auto}; coversCheckedAt=Date.now(); coversStamp=statSync(...)` | 请求 `covers` 必填; `auto` 仅在提供时 patch |
| `browse.json` | `getBrowseOpts()` | `{hideSystem: boolean}` | `persistCfgOrThrow('browse.json', writeBrowseOptsFile, next)` | `browseCfgCache={stamp:-2, value:next}` | `hideSystem` |
| `theme.json` | `getThemeCfg()` | `normalizeThemeCfg` | `persistCfgOrThrow('theme.json', writeThemeCfgFile, next)` | `themeCfg=next; themeCfgStamp=-1; themeCfgCheckedAt=0` | 仅启动默认写入, 无 HTTP 入口 |

注: `folders.json` 的 `writeRootsFile` 当前是自定义 body 构造; 新 updater 的 `persist` 可继续调用 `writeRootsFile(next.folders, next.overrides)`, 但外层用 `persistCfgOrThrow('folders.json', ...)` 包装以统一错误. `admin.json` 的 `writeAdminCfg` 现有归一化逻辑应拆成纯归一化函数供 updater 使用, 不要在 mutator 内写盘. `[设计]`

### 5.3 各动作迁移后的流程

- `setDir`:
  1. 锁外校验 `raw`/`path.resolve`; `await fsp.mkdir(next)` 与 `fsp.access(next, W_OK)`; 失败直接 400, 不碰配置.
  2. 乐观循环 (建议最多 3 次):
     - 取当前 `beforeDir = cacheDir()`; `await dirHasCache(beforeDir)` (锁外).
     - `await thumbsUpdater.update((draft) => { const curDir = draft.dir || DEFAULT_CACHE_DIR; if (normalizePathKey(curDir) !== normalizePathKey(beforeDir)) return { skip: true, retry: true }; ...计算 prevDir...; draft.dir = next; draft.prevDir = prevDir; })`.
     - 若返回 `retry`, 继续下一轮; 否则退出. 这样并发 `cap`/`video`/`auto` 只改其他字段时一次成功; 并发 `setDir` 改目录时重读重检, 不登记错误旧位置.
  3. 写成功后 `invalidateCacheStat(); invalidatePrevStat(); await cacheStatCached(cacheDir())`; 响应使用 updater 返回的 `next`/最新 `cacheDir()`; 日志与响应不再使用旧 `cfg`.
- `prevClear`:
  1. 锁外检查 `prevJob && prevJob.state === 'running'` -> 409; 取 `rawPrev = getThumbCfg().prevDir`, `pdir = prevSafe()`.
  2. 无 `pdir`: `await thumbsUpdater.update((d) => { if ((d.prevDir || '') === rawPrev) d.prevDir = ''; else return { skip: true }; })`; 返回 200 空转.
  3. 有 `pdir`: `const r = await clearCache(pdir, 'all')` 锁外; 然后 `const u = await thumbsUpdater.update((d) => { if (d.prevDir !== rawPrev) return { skip: true }; d.prevDir = ''; })`; 条件不满足说明期间已登记新值, 不覆盖; 响应 `prevDir` 取 `u.next.prevDir`; `invalidatePrevStat()`.
- `prevMove`:
  - 路由/启动时把本次源 `rawPrev` 记入 job (`job.sourcePrevDir`), 不改对外快照字段.
  - 搬运完成后若 `remainFiles===0`: `try { await thumbsUpdater.update((d) => { if (d.prevDir === job.sourcePrevDir) d.prevDir = ''; else return { skip: true }; }); } catch (e) { log(...); }`; 登记清理失败不把 job 改为 error, 保持 done/partial, 下次 GET 可再清.
- `GET /api/thumbcache`:
  - 统计 `cacheStatCached`/`prevStatCached` 锁外; 若判定空且 `prevJob` 不在运行, 用条件 patch 清 `prevDir`, 仅当最新 `prevDir` 仍等于本次 `pv` 的原始配置值; 失败只 log; 响应 `prevDir` 按结果.
- `auto`:
  - 锁内 `update((d) => { const auto = {}; for k of AUTO_KEYS { auto[k] = {...d.auto[k]}; const it = body.auto?.[k]; if (it) { if (it.on !== undefined) auto[k].on = it.on === true; ... } } d.auto = auto; })`; 返回 `next`; 写后记录日志; 若 `anyAutoOn(next.auto)` 调 `cleanOldThumbs('刚开启').catch(() => {})`, 不 await.
- `cap`:
  - 先校验 `capMode` 合法; 锁内 `update((d) => { if (body.capMode !== undefined) d.capMode = body.capMode; ... })`; `normalizeThumbCfg` 负责夹取; 响应基于 `next` 与 `readCapState()`.
- `video`:
  - 锁内 `update((d) => { d.videoSecond = seconds; })`; `changed = before.videoSecond !== next.videoSecond`; 写成功后 `clearThumbFailures()`; 若 `changed`, 锁外 `await purgeVideoThumbs(...)`; 建议捕获 purge 错误只记日志/返回 200 + `purgeError` 或不改变 200, 避免保存成功却 500; 响应 `videoSecond: next.videoSecond`.
- `browse`/`engine`/`format`/`sharp`/`transcoder`/`ffmpeg`:
  - 校验与探测 (`execFileSync`, `loadSharpFrom`, `sharpMod` 判断) 放锁外; 锁内只 patch 对应字段; 写后内存副作用 (`clearThumbFailures`, `resetLegacyUsable`, `resetSharp`, `hwProbe.clear`, `resetFfmpeg`) 放锁外; 响应 `changed` 用 `before/next` 计算.
- `runAutoClean`:
  - sweep 全程锁外; 结束后 `try { await thumbsUpdater.update((d) => { d.lastClean = Date.now(); d.lastCleanRemoved = removed; d.lastCleanFreed = freed; d.lastCleanKept = kept; }); } catch (e) { log(...); }`.
- `/api/searchcfg`:
  - `defaults`: 锁内只合并六个数值默认键 (不碰 `engine`); 返回 `before/next`; 写后 `applySearchCfgChange(before, next)`.
  - `set`: 锁内合并 `body.cfg` 中属于 `SEARCH_CFG_KEYS` 的键; 写后 `applySearchCfgChange(before, next)`; 注意 `applySearchCfgChange` 中 `startSearchScan`, `resyncSearchEngine` (可能 spawn Everything), `armSearchRebuildTimer` 全在锁外.
- `/api/roots`:
  - 锁内 mutator 完成当前代码 11068-11127 行的规范化/保留原字段/改名覆盖表迁移/合法性校验; 校验不通过时抛错或返回 skip -> 路由返回 400 且不写盘; 写成功后再更新内存与日志; `scheduleSearchRebuild` 锁外.
- `/api/admin/config`:
  - 锁内 mutator 基于最新 `draft` 完成 3051-3116 行的权限/通道/时限计算并返回变更元数据; 写成功后: 若 `before.remoteEnabled && !saved.remoteEnabled` 则 `clearAdminSessions()` + 记日志; 然后 `adminAudit`; 失败不执行任何会话清理/审计.
- `/api/covers`, `/api/browseopts`: 对应 updater 字段 patch; 写后日志/响应; 失败统一 500.
- `/api/users` 删除: 用户文件写成功后调用 admin updater 条件删除 `userPerms`; 失败处理需决定 (见未决点).

## 6. 测试设计

### 6.1 新增模块级专项测试 `test/configupdate.mjs` (建议)

用临时目录 + 内存/文件 fs 桩, 不启动服务, 不碰真实 `config/` 与端口.

- 正并发:
  1. 两个不同字段更新并发 (`{a:1}` 与 `{b:2}`), 注入可延迟的 `persist`/写盘桩制造交错; 断言最终 `next` 同时含两字段, 磁盘文件同时含两字段, `before` 各自正确.
  2. 同一字段两次更新串行, 最终值为后一次完整值, 无部分混合; 记录 `active` 峰值始终 <= 1, 写盘调用顺序 FIFO.
  3. 前一更新写失败 (ENOSPC/EISDIR/EPERM), 后一更新继续执行并基于旧磁盘值合并; 最终内存/磁盘等于 "旧值 + 后一更新", 不包含失败更新字段.
  4. 条件 patch (`skip`) 不写盘, 不广播, 不改变其他字段; 条件满足时才写.
  5. mutator 修改草稿后抛错: 缓存原对象不被污染, 队列可继续.
- 负并发/失败注入:
  6. 注入写失败, 改名失败, 清理 `.tmp` 失败: 抛出原错误或包装后的 `httpStatus=500`; 旧文件内容保持, 无 `.tmp` 残留 (清理失败场景保留 tmp 但不覆盖目标); 不调用 `onWritten`; 内存缓存不变.
  7. 注入 `persist` 成功后 `commit` 抛错 (若可注入): 验证恢复策略使内存与磁盘一致并记日志.
  8. `persist` 为异步 Promise 时锁仍串行; 慢 `persist` 不阻塞其他配置文件 updater (不同实例独立).
- 静态检查:
  9. 新模块不 require `server.js`; 不读取私有全局; 仅用注入依赖 (参照 `configstore.mjs` 的模块独立性检查).

### 6.2 真实 HTTP / 路由专项测试 `test/q03config.mjs` (建议, 或并入 `test/p0fix.mjs`)

沿用现有 `p0fix`/`cachecheck` 的隔离夹具方式: 临时 `LANSHELF_DATA`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, 临时端口, 真实启动 `server.js` 子进程, 不碰真实配置/日志.

正并发 (验收必测):
1. `setDir` + `cap` 并发: 先在默认缓存目录种足够多白名单缓存文件/分片, 使 `dirHasCache` 产生实际异步窗口; `Promise.all` 发 `setDir(target)` 与 `cap(capMode='manual', capFixed=3)`; 断言两者 200, GET 中 `effectiveDir===target`, `capMode==='manual'`, `capLimit===3*GB`, 磁盘 `thumbs.json` 同时有 `dir` 与 `capMode/capFixed`; 重复多轮. 另可加并发 `auto`/`video` 到同一批.
2. `prevClear` + `video` 并发: 通过 `setDir` 离开有货目录登记 `prevDir`, 在旧位置种较多文件使 `clearCache` 有真实窗口; 并发 `prevClear` 与 `video(seconds=9)`; 断言最终 `prevDir===''` 且 `videoSecond===9`, 磁盘两者一致; `purged` 正常.
3. `GET /api/thumbcache` 自动清登记 + `cap`: 构造 `prevDir` 登记存在但旧目录文件清空 (可先 setDir 登记再手工删旧目录缓存), 并发 GET 与 `cap`; 断言 cap 保留且 `prevDir` 被清; 旧代码会丢 cap.
4. `runAutoClean` + `cap`: 开启自动清理并种过期文件使 sweep 有等待; 触发清理同时发 `cap`; 断言 `cap` 保留且 `lastClean*` 更新; 可复用/扩展 `test/p0fix.mjs` 的 `sliceFn` 单元桩, 但桩需改为注入新 updater 或新 update 函数.
5. `searchcfg defaults` + `set`: 并发发 defaults 与改 `engine` (或两个不同数值); 断言 `engine` 保留, 六项数值恢复默认, 另一请求修改未被旧快照覆盖; 同时验证 `test/setcheck.mjs` 静态断言更新.
6. `/api/roots` 与 `/api/admin/config` 字段级并发: 两个不同字段保存最终都保留 (例如 admin `uiUnits` 与 `sessTtl`); roots 可用两个连续/并发请求验证无半写.
7. `prevMove` 搬运期间 `setDir` 登记新 `prevDir`: 搬运完成后旧源清理不应清掉新登记; 视搬运夹具可行性在模块级或 HTTP 测试.

负并发/故障注入:
8. 每个配置写入口用 `<file>.tmp` 为目录的方式注入失败 (与 `test/p0fix.mjs` p02 相同): `thumbs` 的 `video`/`cap`/`setDir`/`prevClear`/`auto`/`browse`/`engine`/`format`/`sharp`/`transcoder`/`ffmpeg`, `search` 的 `set`/`defaults`, `folders`, `admin`, `covers`, `browseopts`; 断言响应 500 且错误消息为 `写入 <label> 失败: ...` (或对应路由既有文案), GET 读回旧值, 磁盘旧 JSON 字节不变, 无新 `.tmp` 残留; 解除阻塞后重试成功并落盘; 重启实例验证持久化.
9. 并发中单笔失败: 可用模块级可控桩 (第一笔失败, 第二笔成功) 验证最终等于旧值+第二笔; HTTP 层可用两笔并发, 第一笔目标临时路径先阻塞后解除, 或借助注入环境/延迟文件目录; 至少模块级覆盖.
10. `admin.json` 写失败且 `remoteEnabled` 由开变关: 断言响应 500, 内存/磁盘仍 `remoteEnabled=true`, **管理会话未被清空** (修复前会清空), 审计无成功 `admin.config` 记录; 解除阻塞后关闭成功并清会话.
11. `/api/users` 删除时 `admin.json` 写失败: 记录当前行为/决策: `users.json` 已删除, `admin.json` 旧 `userPerms` 保留 (或若决定回滚/前置则相应断言), 不出现响应成功但两个文件都声称清理成功的假象.
12. `prevClear` 清完后 `thumbs.json` 写失败: 断言 500, 内存/磁盘 `prevDir` 仍为旧值 (一致), 文件已删; 解除阻塞后 GET 空登记清理可清掉 `prevDir`; 验证不产生 "磁盘清空但内存已改" 的不一致.
13. `runAutoClean` 统计写失败: 清理已完成但 `lastClean*` 内存/磁盘保持旧值, 仅日志; 不向 HTTP 返回错误.
14. `GET /api/thumbcache` 自动清登记写失败: GET 仍返回 200 (现有 catch/log 语义), `prevDir` 保持旧值; 不出现 500 且内存已改.
15. `video` 清理失败 (若可注入): 断言配置保存结果与响应语义符合设计, 不出现写成功却 500 的误导; 至少覆盖 `purgeVideoThumbs` 抛错时的捕获/日志.
16. 重启一致性: 所有失败用例后解除阻塞再成功写入, 重启实例 GET 校验磁盘/内存/接口一致.

### 6.3 既有测试回归与兼容点

- `node test/configstore.mjs`: 48 通过基线; 保持 `writeFileAtomic`/`persistCfgOrThrow`/`sendCfgSaveError` 薄转发和原有错误包装语义. `[文档]`/`[读码]`
- `node test/p0fix.mjs` (含 `--only=p02`): 写盘失败 500, 内存旧值, 磁盘旧 JSON, 重启保留; 其单元段 `sliceFn` 直接 mock `setThumbCfg`, 迁移 `runAutoClean` 时需同步调整该测试桩. `[读码]`
- `node test/cachecheck.mjs`: `setDir`/`prevClear`/`prevMove` 行为与字段口径; 迁移后保持 `prevDir`, `prevFiles`, `prevBytes`, `prevBuckets`, `prevMove` 响应兼容. `[读码]`
- `node test/capcheck.mjs`, `test/numcheck.mjs`, `test/admcheck.mjs`, `test/admsec.mjs`, `test/synclive.mjs`: 配置接口响应字段, 权限, 同步广播不能漂移. `[文档]`
- `node test/setcheck.mjs`: 约 3269 行静态钉子需处理 (见未决点). `[读码]`
- `node test/docacheck.mjs`, `test/trayhealthcheck.mjs`: 递归复制 `src/`, 新模块会自动带入; `test/commentlint.mjs` 自动扫描 `src/` 新 `.js`; `test/fwlint.mjs` 对文档/代码标点检查, 新文件与文档必须 ASCII 标点. `[读码]`
- 检查命令按 brief: `node --check server.js`; Q-03 专项并发/故障测试; 配置, 缓存, 账号相关既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`. 本分析阶段未执行任何一条.

## 7. 风险与未决点

1. **静态测试钉子**: `test/setcheck.mjs` 约 3269 行钉住 `setSearchCfg({ ...before, ...lim })`; 迁移 `defaults` 到字段 patch 后会失败. 需 lead 决定: 允许同步更新 `setcheck.mjs` 断言 (最清晰), 或要求保留该字面量. 另 `test/configstore.mjs` 钉住三个薄转发函数, 不得破坏. `[读码]`
2. **`p0fix` 单元桩**: `test/p0fix.mjs` 约 235 行 `sliceFn` 注入 `setThumbCfg` 到 `runAutoClean`; 若改为 updater, 需同步调整测试桩, 保持 P0-5 语义断言.
3. **`get*` 返回缓存引用与归一化对象共享**: 必须验证所有 `normalize*` 产生新嵌套对象 (特别是 `normalizeThumbCfg.auto`, `normAdminPerms`, `normUserPerms`, `normUiUnits`, `normPermLog`, `normalizeRoots`, `normalizeOverrides`, `normalizeCovers`); 若不全部产生新对象, updater 内部要显式深拷贝, 否则 mutator 改草稿会污染内存旧值, 写失败时内存已被改.
4. **外部手改配置与 1 秒缓存**: 新互斥只覆盖进程内请求; 用户手工编辑 `config/*.json` 后 1 秒内或另一进程 (架构不支持多进程, 但有实例锁) 修改文件不在锁语义内. 需在文档明确单进程契约; 不要在更新时无条件以磁盘覆盖内存或反之.
5. **`/api/admin/config` 失败副作用顺序**: 将 `clearAdminSessions()` 移到写盘成功后; 需确认 `admcheck`/`admsec` 对关闭远程管理的会话失效时机测试仍通过 (响应前同步清会话即可). 写失败时不应审计成功, 也不应清会话.
6. **`/api/users` 删除跨文件清理**: `users.json` 与 `admin.json` 无跨文件事务; 现有行为失败只记日志返回 200. 建议至少不覆盖并发 admin 修改; 是否将 `userPerms` 清理失败暴露给客户端或改为可重试清理需 lead 决策, 并在 `CONFLICTS.md`/文档记录残余.
7. **`setDir` 与 `setDir` 语义**: 字段级 patch 只能保证不覆盖其他字段; 同一字段并发需要乐观重试或明确"最后写入胜出". 建议采用锁外 `dirHasCache` + 锁内比较当前目录重试; 重试耗尽需返回可理解的 409/500 而非写错 `prevDir`. 需要为并发 `setDir` 增加测试.
8. **`prevClear` 与 `prevMove` 互斥缺口**: `prevClear` 检查 `prevJob.running`, 但 `prevMove` 启动路径不检查是否有 `prevClear` 正在执行; 二者并发可能同时操作同一旧位置文件. 不属于本次配置字段覆盖, 但属于同一 `/api/thumbcache` 并发面; 建议记录为后续或在本任务增加 `prevBusy` 状态, 需 lead 定范围.
9. **`prevMove` 目的目录快照**: `collectPrevFiles` 在开始时用 `cacheDir()` 固定 `f.dst`; 搬运期间 `setDir` 改目录不影响已生成 `dst`; 条件清理可避免配置被抹, 但文件可能搬到旧目标目录. 文档说明或后续单独处理.
10. **`video` 清理与保存解耦后的响应语义**: 若 `purgeVideoThumbs` 失败, 配置已保存; 必须捕获清理异常避免 500 误导 (可返回 200 并附清理错误日志/字段, 或先完成清理再保存但会让长时间任务与配置保存顺序倒置). 建议锁外清理 + 捕获记日志, 响应 200, `purged` 可为 0 或保持原字段并加 `purgeError` (兼容性需核对前端).
11. **`GET /api/thumbcache` 中的写操作**: 现有 GET 自动清空登记是刻意设计; 改为条件字段 patch 后保留 `try/catch` 只记日志, 不能让 GET 因配置写失败返回 500; 同时响应中的 `dir`/`auto`/`lastClean` 等仍是请求开始时快照, 并发更新下可能略旧, 这是只读快照可接受, 但 `prevDir` 需按实际更新结果返回.
12. **`writeFileAtomic` 广播时机**: `onWritten` 在 `renameSync` 后, updater 内存提交前调用; 当前同步执行且 `broadcastInvalidate` 只置位并 50ms 后合并, 所以内存提交先于事件循环中其他请求; 但若未来 `persist` 异步或 `onWritten` 同步回调读内存, 应改为写盘成功 -> 内存提交 -> 再广播 (或在 updater 中拆出 `afterCommit`). 至少记录为设计注意.
13. **错误文案兼容性**: 统一经 `persistCfgOrThrow` 后, `/api/admin/config` 与 `/api/browseopts` 的失败响应会从外层 `服务器内部错误` 变为 `写入 admin.json 失败: ...`/`写入 browse.json 失败: ...`; 检查 `admsec`/`admcheck`/前端 toast 与测试是否依赖旧文案. `/api/roots` 与 `/api/covers` 原本文案已匹配 `写入 <label> 失败`.
14. **`writeUsersFile` 未统一**: 仍直接 `writeFileAtomic`, 失败时路由自定义 500; 不属于本次核心字段更新但同属 `writeFileAtomic` 审查范围; 若 lead 希望完全统一, 可为其建 list 级 updater (注意 `users.json` 保存会生成新 salt/派生凭据, 不应错误合并旧记录; 更新入口需按 action 语义处理).
15. **启动初始化**: `main()` 中 13188/13199/13208/13216/13223 处初始化写盘发生在监听前; 若改成 async updater 需 `await`, 并保持 `DATA_DIR`/`CACHE_ROOT` 创建顺序与现有日志; 可保留同步初始化路径以避免启动顺序回归.
16. **未运行验证**: 本阶段仅静态读码, 所有并发交错与故障注入结果待实现阶段实测; 本文件行号以当前基线 `a15d1c7` 为准, 实现后应改用符号名引用并更新当前契约 `docs/current/ARCHITECTURE.md` 第 5 节与 `README.md` 相关持久化说明.

## 8. 建议实现顺序

1. 先新增 `src/config-update.js` 与模块级 `test/configupdate.mjs`, 固化字段合并, 单写者, 失败回滚, 队列恢复语义.
2. 在 `server.js` 为 `thumbs`, `search`, `folders`, `admin`, `covers`, `browse`, `theme` 创建 updater 实例; 保留 `writeFileAtomic`/`persistCfgOrThrow`/`sendCfgSaveError` 薄转发与旧 `set*` 兼容函数 (仅启动初始化或测试桩使用).
3. 先迁移 `/api/thumbcache` 与 `/api/playcfg`: `setDir`, `prevClear`, `prevMove` 收尾, GET 自动清登记, `auto`, `cap`, `video`, `browse`, `engine`, `format`, `sharp`, `transcoder`, `ffmpeg`; 修复 `runAutoClean` 统计 patch.
4. 迁移 `/api/searchcfg` (`defaults`, `set`), `/api/roots`, `/api/admin/config`, `/api/covers`, `/api/browseopts`, `/api/users` 删除中的 admin 清理; 调整 admin 会话清理到写成功之后.
5. 更新 `test/p0fix.mjs` 单元桩, `test/setcheck.mjs` 静态钉子 (经 lead 同意), 新增 HTTP 并发/故障测试 `test/q03config.mjs`; 更新 `test/runall.mjs` 登记 (若新增套件) 与文档.
6. 跑 brief 指定检查命令并记录退出码与结果到 `report.md`; 保持本分析文件与 `status.md` 更新.

## 9. 证据边界

- 本文件所有行号均来自当前工作区 `server.js` (13405 行) 与 `src/config-store.js` 的只读检查; 未运行 `node --check`, 未运行任何测试或服务, 未读取真实 `config/`/日志内容.
- 旧计划与任务包只作背景线索; 以上结论以当前代码为准. 实现后若行号漂移, 以符号名与当前文件核对.
