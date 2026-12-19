# T-20261218-13 Q-10 现状核对与整改设计

状态: analysis

基线: `a15d1c7a8066651821a838ce5bad87adabedf82b` (`T-20261218-02: 补记收尾提交 3882a4e`)

日期: 2026-12-18

角色: 只读分析员 analyst-q10

## 0. 范围, 方法与证据口径

- 本文件只核对现状并提出可落地的保守设计, 不修改产品代码, 测试, 当前契约或其他任务包.
- 本阶段未启动服务, 未运行全量或需要端口的测试, 未运行基准. 隔离全量基线由 lead 在后台运行.
- 证据强度: `[读码]` 表示只读当前源码; `[推断]` 表示由源码推导但未运行验证; `[文档]` 表示转述源码注释中的历史实测或旧报告; 本文件没有新的 `[实测]` 结论.
- 行号是基线 `a15d1c7` 的快照, 只用于本次核对定位; 长期引用以符号名和路径为准.
- 计划原文来源: `C:\Users\CyLin\Desktop\12.18\LanShelf-关键问题整改方向与目标计划-2026-12-18.md` 的 Q-10 节与第六节步骤表; 本仓库内的任务包为 `docs/work/T-20261218-13/brief.md`.

## 1. 结论摘要

1. `scanLimit` 默认值是 `0` 表示不限 (`SEARCH_CFG_DEFAULT.scanLimit`, `server.js:3659`), 归一化范围 `0..5000000` (`normalizeSearchCfg`, `server.js:3688`), 环境变量 `SEARCH_SCAN_LIMIT` 可覆盖 (`SEARCH_ENV`, `server.js:3814`). 上限只统计文件, 不统计文件夹 (`startSearchScan`, `server.js:4134-4217`). `[读码]`
2. 搜索索引的主线程同步点不止一处: 全量扫描使用 `readdirSync` + 每文件 `statSync`; 按需载入 `loadSearchIdx` 用 `readFileSync` 整份读入并 `split('\n')` 解析; 保存 `saveSearchIdx` 用数组 `join('')` 拼出整份字符串再走同步原子写; 全表遍历 `searchIndexed` 同步遍历整个 `Map`; 浏览时 `idxNoteDir` 同步修改索引且不受 `scanLimit` 限制. `[读码]`
3. `hitLimit` 已经写入日志, `/api/config`, `/api/searchcfg`, `/api/search` 响应和 sidecar, 但前端 `public/index.html` 与 `public/sp-util.js` 没有读取 `hitLimit` 或 `limitUsed` 的代码; 现有设置页只显示扫描进度, 文件数, 文件夹数, 索引字节, 偏旧和扫描错误. 当前触顶告知在网页上不完整. `[读码]`
4. `listCache` 只有条数上限 `LIST_CACHE_MAX` 默认 200 (`server.js:486`), 没有任何字节预算; 每条缓存的是整个响应体对象 `body`, 单条上限约等于 `LIST_LIMIT=5000` 条目的序列化大小, 理论上 200 条可占用上百 MB. `[读码]` + `[推断]`
5. 请求日志, 诊断日志, 管理审计都在主线程同步写盘: `log()` 走 `fs.writeSync(1, ...)`; `diag()` 走 `fs.writeSync(diagFd, ...)` 并同步轮转; `adminAudit()` 走 `fs.statSync` + `fs.renameSync` + `fs.appendFileSync`. 三者在写后都调用 `broadcastInvalidate` 触发 SSE 失效通知, 广播自身又写一行 `diag()`. `[读码]`
6. `server.out.log` / `server.err.log` 的 5 MB 轮转只在托盘启动服务前做一次 (`tray-supervisor.ps1:65-77`), 服务运行期间持续追加没有硬上限; `server.diag.log` 单份 20 MB 保留 1 份备份; `admin-audit.log` 单份 1 MB 保留 3 份备份. `[读码]`
7. `/api/stats` 当前字段齐全但偏计数: 有 `uptime`, `rss` (MB), `reqTotal`, `requestsPerMin`, 21 个 `caches.*` 条数, `syncClients`, `playQueue`, `diskFree`. 没有缓存字节, 索引条目/字节/预算, 事件循环延迟, 日志队列或丢弃计数, 工作队列总览. 前端 `public/` 没有任何 `/api/stats` 消费; 消费者是托盘健康探活 (`tray-supervisor.ps1` 的 `Health-ProbeOnce`) 和测试. `[读码]`
8. 响应体上限目前按条数或 KB 参数控制, 不按统一字节预算控制: `/api/list` 普通目录 5000 条, 递归 2000 条; `/api/search` 最多 2000 条; `/api/log` 与 `/api/admin/audit` 单次最多 2048 KB; 大 JSON 在主线程用 `zlib.gzipSync` 压缩. 源码注释记录历史实测: 3525 条目录 JSON 为 600,613 B 或 606,310 B, gzip 后 53,133 B, 冷盘列目录 1.6 到 7.2 秒. `[读码]` + `[文档]`
9. 运行时无外部 npm 依赖: `package.json` 没有 `dependencies`, `server.js` 只 require Node 内置模块与 `./src/*`, `src/` 现有 4 个模块只 require `fs`, `fs/promises`, `crypto`, `path`. Node engine 为 `>=18`, 本机为 `v26.15.0`. `worker_threads`, `perf_hooks`, `fs/promises`, `readline`, `stream` 均可作为内置能力使用, 不需要新增依赖. `[读码]`
10. 建议按计划四步实施: 第 1 步预算与触顶告知; 第 2 步索引载入/扫描/保存/遍历异步化; 第 3 步日志异步有界队列 + 结构化字段 + 资源指标与设置页展示; 第 4 步 10 万到 100 万文件, 慢盘, 并发播放基准与运维文档. 详细默认预算见第 3.1 节, 落地顺序见第 4 节. `[推断]`

## 2. 现状核对

### 2.1 scanLimit 与搜索扫描/索引同步路径

#### 2.1.1 配置与语义

| 项 | 当前实现 | 位置 | 证据 |
| --- | --- | --- | --- |
| 默认值 | `scanLimit: 0`, 注释写 `0 = 不限` | `SEARCH_CFG_DEFAULT.scanLimit`, `server.js:3659` | `[读码]` |
| 归一化 | `intIn(o.scanLimit, 0, 5000000, 0)` | `normalizeSearchCfg`, `server.js:3688` | `[读码]` |
| 环境变量覆盖 | `SEARCH_SCAN_LIMIT` 写入 `SEARCH_ENV.scanLimit` | `server.js:3800-3822` | `[读码]` |
| 前端数值规格 | `scanLimit: { min: 0, max: 5000000, integer: true, unit: '个', step: '1' }` | `public/sp-util.js:767` | `[读码]` |
| 前端提示 | `num('scanLimit', '文件上限', '个', '0 = 不限')` | `public/index.html:16288` | `[读码]` |
| 扫描时取上限 | 每次 `startSearchScan` 固定读取 `cfgLimit = searchCfgEffective().scanLimit`, 转成 `Infinity` 或整数 | `server.js:4134-4135` | `[读码]` |
| 计数口径 | 只对 `it.isFile()` 的 `nFiles++`, 文件夹只进 `next` Map 和 `nDirs++`, 不占上限 | `server.js:4164-4190` | `[读码]` |
| 触顶标记 | `searchScan.hitLimit = Number.isFinite(scanLimit) && nFiles >= scanLimit` | `server.js:4217` | `[读码]` |
| sidecar 持久化 | `writeIdxSidecar` 写入 `limit` 和 `hit` | `server.js:3957-3974` | `[读码]` |
| 状态接口 | `/api/config` 的 `search.hitLimit` / `limitUsed`; `/api/searchcfg` 的 `status.hitLimit` / `limitUsed`; `/api/search` 的 `hitLimit` | `server.js:11393-11429`, `11663-11694`, `11974-11997` | `[读码]` |
| 前端消费 | `public/index.html` 与 `public/sp-util.js` 中 `hitLimit` / `limitUsed` 零匹配; `spIdxHtml` 只显示 `indexBytes`, `indexed`, `dirs`, `indexSavedAt`, `stale`, `scanError`, 扫描进度 `dirsDone/pendingDirs` 等 | `public/index.html:9325-9378`, grep 结果 | `[读码]` |

结论: 默认配置下扫描没有文件数上限, 文件夹也不计数; 触顶标记只在服务端日志和 API 字段里, 设置页没有黄色提醒或文字告知. `[读码]`

#### 2.1.2 扫描路径 (重建)

`startSearchScan()` (`server.js:4129-4234`) 的现状:

- 使用 `setTimeout(step, 0)` 分片, 每片条件 `(Date.now() - sliceStart) < 60`, 片间让出事件循环. `[读码]`
- 片内对每个目录调用 `fs.readdirSync(dir, { withFileTypes: true })`; 对每个文件调用 `fs.statSync(full)` 取 size 和 mtime; 全部同步. `[读码]`
- 时间片检查只在进入下一个目录前发生; 单个超大目录的 `readdirSync` 与内部逐条 `statSync` 循环中途不让出. 一个含数万文件的目录可能让单片远超 60 ms, 形成秒级事件循环冻结. `[推断]`
- 扫描过程中每 5 秒 `log(...)` 一次进度; 扫描完成后 `searchIdx = next`, `searchIdxLoaded = true`, 同步调用 `saveSearchIdx()`. `[读码]`
- 扫描结果 `next` 是完整的新 `Map`, 旧 `searchIdx` 在扫描期间保留, 扫描结束时整份替换; 峰值内存至少包含旧索引 + 新索引两份. `[读码]` + `[推断]`
- 扫描期间的 `searchScan` 状态和 `searchScanTimer` 是模块级单例, 用 `searchScanGen` 代际号处理取消/接管 (`server.js:3912-3917`, `4155`, `4243-4258`). `[读码]`

#### 2.1.3 索引载入路径

- 启动时 `main()` 只调用 `readIdxMeta()` (`server.js:3983-4004`) 读 64 字节头和 sidecar, 不整读索引; 旧版本没有 sidecar 时会在启动阶段调用 `loadSearchIdx()` 整读一次 (`server.js:13354-13370`). `[读码]`
- `ensureSearchIdxLoaded()` (`server.js:4091-4100`) 是惰性入口; 真正搜索时由 `searchIndexed()` 同步调用 (`server.js:4785`). `[读码]`
- `loadSearchIdx()` (`server.js:4023-4054`):
  - `fs.readFileSync(SEARCH_IDX_FILE, 'utf8')` 整份读入;
  - `raw.split('\n')` 生成整份行数组;
  - 逐行 `line.split('\t')`, `Number(...)`, `map.set(p[0], [size, mt])`;
  - 成功后替换 `searchIdx`, 统计 `nFiles/nDirs`, 必要时 `writeIdxSidecar` (同步原子写), 并 `log(...)`.
  - 整个读取 + 切分 + Map 构建都在一次同步调用内完成, 期间事件循环不能处理 HTTP, 播放 Range 请求和取消请求. `[读码]`
- `readIdxSidecar()` (`server.js:3937-3951`) 用 `fs.readFileSync(SEARCH_IDX_META, 'utf8')` 同步读 JSON; `readIdxMeta()` 用 `statSync` + `openSync` + `readSync` + `closeSync`. `[读码]`
- `indexStat()` (`server.js:5877-5883`) 每次 `/api/config`, `/api/thumbcache`, `/api/searchcfg` GET 都会 `fs.statSync(SEARCH_IDX_FILE)`. 慢盘上每次读状态都可能阻塞事件循环. `[读码]`

#### 2.1.4 索引保存路径

- `saveSearchIdx()` (`server.js:4067-4084`):
  - 空索引时 `dropSearchIdxFiles()` 同步 `statSync` + `rmSync` 删除 `search.idx` 与 `search.idx.meta`;
  - 非空时 `const parts = [prefix + '\n']`, 遍历 `searchIdx` 逐条 `parts.push(rel + '\t' + v[0] + '\t' + Math.round(v[1]) + '\n')`, 然后 `parts.join('')` 拼成一个大字符串;
  - 调用 `writeFileAtomic(SEARCH_IDX_FILE, ...)`, 最终走 `src/config-store.js` 的 `fsImpl.writeFileSync(tmp, body, 'utf8')` + `fsImpl.renameSync(tmp, file)` (`src/config-store.js:38-50`);
  - 保存后再 `fs.statSync` 并 `writeIdxSidecar()` (又一次同步原子写).
  - 同步点包含: 遍历整张 Map, 生成大字符串, 写临时文件, rename, 写 sidecar. 索引越大阻塞越久. `[读码]`
- 源码注释记录历史现象: 35.3 万文件扫描 91.8 秒写出 43.9 MB; 80 万条索引 80+ MB, 读入要 1 到 2 秒, 常驻 100+ MB (`server.js:3741-3744`, `3978-3982`, `4086-4089`). 这些是注释中的历史实测, 当前未复测. `[文档]`

#### 2.1.5 全表遍历与查询路径

- `searchIndexed()` (`server.js:4782-4812`):
  - 先同步调用 `ensureSearchIdxLoaded()`, 首次查询会触发整份同步载入;
  - `for (const [rel, v] of searchIdx)` 同步遍历全表, 对每条做前缀判断, `lastIndexOf('/')`, `indexOf(needle)`, `kindOf`, `canAccess(rel, user)` 权限过滤;
  - 命中候选最多保留 `limit * 8` 条 (`out.length >= limit * 8` 时 break), 然后 `out.sort(...)` 再 `slice(0, limit)`;
  - 800k 条历史注释称查询约 10 到 60 ms (`server.js:3600`), 但遍历本身是同步的, 1M 条或复杂权限过滤时可能更长. `[读码]` + `[文档]`
- `/api/search` 路由 (`server.js:11893-11998`):
  - `limit = Math.min(2000, Math.max(1, Number(limit) || searchCfgEffective().resultMax))`, 默认 `resultMax=500`;
  - 对 `searchIndexed` 返回的每条命中同步调用 `searchEntryFromIndex()` (`server.js:4815-4839`), 内部对每个命中 `fs.statSync(abs)`; 失效条目顺手 `searchIdx.delete(h.rel)`;
  - `searchViaEverything()` 对每条 Everything 结果也同步 `fs.statSync(r.abs)` (`server.js:4733`), 最多处理 `limit` 条.
  - 这些逐条 `statSync` 在慢盘或大量命中时叠加阻塞. `[读码]`
- `idxNoteDir()` (`server.js:4103-4122`): 每次非递归 `/api/list` 成功后由路由同步调用 (`server.js:12065`), 直接把当前目录条目 `searchIdx.set(...)`. 它没有条目上限, 字节预算或 `scanLimit` 检查; 即使全量扫描已触顶, 浏览仍可继续扩大 Map. 在 `searchIdxLoaded === false` 时故意跳过, 避免产生残索引. `[读码]`

#### 2.1.6 索引异步化必须覆盖的同步点清单

| 编号 | 同步点 | 符号/位置 | 当前阻塞性质 | 证据 |
| --- | --- | --- | --- | --- |
| S1 | 全量扫描目录与 stat | `startSearchScan` 的 `readdirSync` / `statSync`, `server.js:4166-4193` | 单片 60 ms 只是目标; 单目录内不 yield; 大目录可秒级阻塞 | `[读码]` + `[推断]` |
| S2 | 索引首次载入 | `loadSearchIdx` / `ensureSearchIdxLoaded`, `server.js:4023-4100` | `readFileSync` + `split` + Map 构建一次完成 | `[读码]` |
| S3 | 索引保存 | `saveSearchIdx` + `writeFileAtomic`, `server.js:4067-4084`, `src/config-store.js:38-50` | Map 遍历 + 大字符串 + `writeFileSync` + `renameSync` + sidecar 同步写 | `[读码]` |
| S4 | 全表查询遍历 | `searchIndexed`, `server.js:4782-4812` | 同步遍历全 Map + 排序 | `[读码]` |
| S5 | 查询结果逐条 stat | `searchEntryFromIndex` `server.js:4823`; `searchViaEverything` `server.js:4733` | 每条命中一次 `statSync` | `[读码]` |
| S6 | 浏览增量更新 | `idxNoteDir`, `server.js:4103-4122`, 调用点 `12065` | 同步 `Map.set`, 无预算 | `[读码]` |
| S7 | 元数据/状态同步读 | `readIdxMeta`, `readIdxSidecar`, `indexStat`, `getSearchCfg` | `statSync` / `readFileSync`; `/api/config` 等状态路由也触发 `indexStat` | `[读码]` |
| S8 | 重建/删除索引 | `reindexSearch`, `deleteSearchIdx`, `dropSearchIdxFiles`, `server.js:4058-4065`, `5889-5916` | `statSync` / `rmSync` 同步删文件; 重建后启动扫描 | `[读码]` |
| S9 | 扫描期间双份索引 | `next` 新 Map 与旧 `searchIdx` 并存, `server.js:4146`, `4210` | 内存峰值约 2 倍索引 | `[读码]` + `[推断]` |

### 2.2 listCache 容量口径

#### 2.2.1 当前结构

- `const listCache = new Map();` 键为 `` `${normalizePathKey(absDir)}|${recursive ? 'r' : 's'}|${kind || ''}` `` 再在路由里拼用户, `rootsStamp`, `hideSystem` 等后缀 (`server.js:5371-5375`, `12045-12049`). `[读码]`
- 值为 `{ at, dirMtimeMs, body }`; `body` 是完整响应体对象, 包含 `dir`, `absPath` (本机), `parent`, `recursive`, `kind`, `total`, `limit`, `truncated`, `entries` 数组 (`server.js:12072-12085`). `[读码]`
- `listCacheGet(key, dirMtimeMs)` 命中条件: 存在, `dirMtimeMs` 相同, `Date.now() - at <= LIST_CACHE_TTL_MS`. 不匹配或过期时只返回 `null`, 不从 Map 删除, 旧条目继续占条数直到被 FIFO 淘汰或覆盖. `[读码]`
- `listCachePut(key, dirMtimeMs, body)` 直接 `set`, 然后 `while (listCache.size > LIST_CACHE_MAX) listCache.delete(listCache.keys().next().value)`. `[读码]`
- `LIST_CACHE_TTL_MS` 默认 `60000` ms; `LIST_CACHE_MAX` 默认 `200`, 最小夹到 8 (`server.js:485-486`). `[读码]`
- 缓存命中时响应为 `{ ...cachedBody, ...playJobsSnapshot() }`, jobs 不进缓存体 (`server.js:12053-12058`, `12086-12089`). `[读码]`

#### 2.2.2 缺口

| 缺口 | 说明 | 证据 |
| --- | --- | --- |
| 只限条数, 不限字节 | 200 条 x 单条可达 5000 条目 JSON. 源码注释的历史样本 3525 条为 600,613 B; 若按 200 条接近该规模估算, 最坏约 120 MB 级别的对象图常驻, 长中文路径或更多字段会更大 | `[读码]` + `[推断]` |
| 无大响应不入缓存阈值 | 一个 5000 条目的目录也会整份缓存, 反复访问不同大目录会把条数额度全部换成大对象 | `[读码]` |
| 过期条目不主动清理 | `listCacheGet` 过期返回 `null` 但不 delete; 过期条目继续占条数, 且不会在 `/api/stats` 区分有效与过期 | `[读码]` |
| 无字节/hit/miss/淘汰指标 | `/api/stats` 只暴露 `listCache.size`; 无法观察字节占用, 命中率, 被拒绝缓存的大响应数量 | `[读码]` |
| 多用户与配置维度共享 200 条 | 键含用户, `rootsStamp`, `hideSystem`; 同一目录不同用户/开关各占一条, 更易触顶 | `[读码]` |
| 序列化成本重复 | 命中后仍要 `JSON.stringify` 整份对象; 大响应 `gzipSync` 在主线程; 缓存的是对象而不是已序列化字节 | `[读码]` |

### 2.3 请求日志/诊断日志/管理审计同步写盘点

#### 2.3.1 通道总表

| 通道 | 入口 | 写入方式 | 轮转/上限 | 广播/附带动作 | 失败处理 | 证据 |
| --- | --- | --- | --- | --- | --- | --- |
| 业务/请求日志 out | `log(...)` (`server.js:644-656`), 写 `server.out.log` | `SYNC_STDOUT = !process.stdout.isTTY`; 管道/重定向下 `fs.writeSync(1, line + os.EOL)`; TTY 下 `console.log` | 托盘只在启动前把超过 `5MB` 的 `server.out.log` / `server.err.log` 改名为 `.1` (`tray-supervisor.ps1:65-77`); 运行中无上限 | 写后 `broadcastInvalidate(['log'])` | `try/catch` 吞掉写错误 | `[读码]` |
| 请求日志路由 | `http.createServer` 的 `res.on('finish')` (`server.js:13086-13116`) | 每个非 `/api/thumb` 请求结束调用 `log(reqLine)` 或 `diag(reqLine)` | 同上 / 见 diag | 成功且 GET/HEAD 的 `/api/log`, `/api/admin/audit` 改走 `diag`; 非 2xx 和其余请求走 `log` | 同上 | `[读码]` |
| 诊断日志 diag | `diag(...)` (`server.js:660-662`) -> `diagWrite` (`server.js:605-624`) | `fs.mkdirSync` (首次) + `fs.openSync(..., 'a')` + `fs.statSync` (首次) + `fs.writeSync(diagFd, buf)`; 超限时 `diagRotate`: `closeSync` + `renameSync(DIAG_FILE, DIAG_FILE + '.1')` | `DIAG_MAX = 20 * 1024 * 1024`, 只留 1 份 `.1` (`server.js:590-603`) | 不广播 | `diagFail++`, 仅首次 `warnOnce` 写 out; 每次失败仍重试同步 open/stat/write | `[读码]` |
| 管理审计 audit | `adminAudit(rec)` (`server.js:2302-2329`) | `fs.mkdirSync` + `fs.statSync(ADMIN_AUDIT_FILE)`; 超限时循环 `fs.renameSync` 轮转; `fs.appendFileSync(ADMIN_AUDIT_FILE, line + '\n')` | `ADMIN_AUDIT_MAX = 1024 * 1024`, `ADMIN_AUDIT_KEEP = 3`, 保留 `.1`..`.3` (`server.js:1967-1969`, `2306-2314`) | 写成功后 `broadcastInvalidate(['audit'])` | `warnOnce('admin-audit', ...)`; 审计失败不使管理操作失败 | `[读码]` |
| 诊断触发源 | 请求行, `broadcastInvalidate` 合并后的 `sync broadcast keys=...` 行 (`server.js:2619`), SSE open/close/reject (`2584`, `2632`, `2655`), 异常计数 (`13023`), 关闭清理 (`13076`), 启动实例锁 (`13165`), 等 | 同 diag | 同 diag | 无 | 同 diag | `[读码]` |
| 审计触发源 | `session-store` 注入的 `audit` 回调 (`server.js:2396`; `src/session-store.js`), `/api/admin/*` 登录/登出/会话/配置/清空审计, 所有 `/api/admin/*` 之外的 POST/DELETE `/api/*` 在 `res.finish` 由 `req.__adm` 记一条 (`server.js:10287-10305`), 以及 `adminAudit` 直接调用点 `server.js:2554-2565`, `2787`, `2807`, `2812`, `2837`, `2876`, `2896`, `2914`, `2932`, `3121`, `3131`, `10296` | 同 audit | 同 audit | 同 audit | 同 audit | `[读码]` |

补充:

- `server.out.log` 与 `server.err.log` 由托盘 `Start-Server` 重定向 Node 子进程 stdout/stderr 写盘 (`server.js:345-355` 注释, `tray-supervisor.ps1` 启动段). Node 侧在管道模式下用 `fs.writeSync(1, ...)` 同步写 fd 1, 每次请求至少一次同步写. `[读码]`
- `diag()` 当前不只是请求日志: `broadcastInvalidate` 合并窗口 50 ms 后每轮写一行 `sync broadcast keys=...`, 每次 SSE 建连/断开/拒绝写一行. 高频写操作会放大 diag 写盘次数. `[读码]`
- `log()` 在写完后调用 `broadcastInvalidate(['log'])`, 广播合并定时器到期后又写一行 `diag()`; 因此一次业务日志在有 SSE 客户端时可连带产生一次诊断同步写. `[读码]` + `[推断]`
- 请求行中 `req.url` 先 `decodeURIComponent`, 再 `replace(/[\r\n]/g, '')` 去掉换行防日志伪造 (`server.js:13108-13114`). 现有日志没有 request id, 等级字段或任务 key; 只有总耗时和手动 `markPhase` 的阶段串 (`server.js:9895-9901`, `13112-13115`). `[读码]`
- `/api/log` 读取 `LOG_FILES` 中的 `out` / `err` (`server.js:11806-11890`), 使用 `fsp.stat` / `fsp.open` / `fh.read` 异步读, 单次上限 `maxKB` 夹在 `8..2048`, 默认 256 KB; 远程按 `adminRedactLog` 脱敏. `/api/admin/audit` (`server.js:2937-3014`) 同样异步读, 单次默认 256 KB, 最大 2048 KB, 渲染成文本行. `[读码]`
- `server.diag.log` 不在 `LOG_FILES`, 网页没有读取入口 (`server.js:356-358`, `588-589`). `[读码]`
- 管理审计是 JSONL (`{ ts, ...rec }`), 由 `auditFmt` 转人读行 (`server.js:2366-2379`). `[读码]`

#### 2.3.2 慢盘/写失败影响分析

- 同步 `fs.writeSync` / `fs.appendFileSync` / `fs.renameSync` 在慢盘, 网络盘, 杀毒软件扫描, 只读目录或磁盘满时都会阻塞调用线程, 即 Node 主事件循环. 请求日志在 `res.on('finish')` 写, 会阻塞后续请求处理, 包括认证, 列表和取消. `[读码]` + `[推断]`
- `adminAudit` 的 `fs.mkdirSync` 与 `statSync` 每次调用都执行; 只读目录下虽然 `try/catch` 吞掉错误, 但每次仍同步尝试并可能阻塞; 失败后只记一次警告, 没有失败计数指标. `[读码]`
- `diagWrite` 首次失败后 `diagFd` 保持 `-1`, 每次调用都会再次 `mkdirSync` + `openSync`, 慢盘或失败时每次诊断行都重复同步尝试. `[读码]`
- 写失败不会使认证或取消逻辑抛错 (有 try/catch), 但延迟不受控; 审计写失败与诊断写失败缺少可见的运行时指标, 仅一次 warn 日志. `[读码]`

### 2.4 /api/stats 现有字段与前端消费

#### 2.4.1 路由与字段

`GET|HEAD /api/stats` (`server.js:11250-11286`), 先 `requireAdmin(req)`, 非 GET/HEAD 返回 405. 响应字段:

| 字段 | 类型/口径 | 说明 | 证据 |
| --- | --- | --- | --- |
| `uptime` | 秒, `Math.round(process.uptime())` | 进程运行时长 | `[读码]` |
| `rss` | MB, `Math.round(process.memoryUsage().rss / 1048576)` | 仅当前 RSS, 无上限/告警/堆细分 | `[读码]` |
| `reqTotal` | 累计请求数 | `noteReqStat` 自增 | `[读码]` |
| `requestsPerMin` | 对象, 最近 60 秒按 pathname 聚合 | 60 个一秒槽位, 每槽最多 128 key, 未知路径并入 `(其他)` (`server.js:9957-10000`) | `[读码]` |
| `caches` | 21 个数字 | `listCache`, `coverCache`, `coverInFlight`, `staticCache`, `derivedDoc`, `realRootCache`, `dimCache`, `metaCache`, `fpCache`, `durCache`, `videoDimsCache`, `extSubCache`, `probeCache`, `trackCache`, `mkvCache`, `subInfoCache`, `audioInfoCache`, `playJobs`, `playProg`, `inFlight`, `thumbFailed`; 全部是 Map/Set 的 `.size`, 无字节 | `[读码]` |
| `syncClients` | 数字 | SSE 连接数 | `[读码]` |
| `playQueue` | `{ queued, active }` | `taskRegistry.getPlayWaiting()`, `getPlayActive()` | `[读码]` |
| `diskFree` | 字节或 `null` | `cacheFreeBytes()` 内部调用 `fs.statfsSync(cacheDir())` (`server.js:1654-1660`), 是同步系统调用 | `[读码]` |

缺失的关键资源指标:

- `listCache` 总字节, 最大字节, 单条大小, 命中/未命中/淘汰/拒绝计数;
- 索引条目数, 目录数, 文件字节, 估算内存字节, 条目/字节预算, 是否触顶与原因, 载入/保存/扫描/查询耗时与是否进行中;
- 日志队列深度, 字节, 丢弃计数, 写入失败计数, 轮转次数;
- 事件循环延迟 (p50/p95/p99/max) 或长任务计数;
- 其他缓存字节 (`staticCache`, `derivedDocs`, `coverCache` 等) 与工作队列深度 (`gen`, `play`, 字幕, 搬运等).

#### 2.4.2 消费方

- `public/index.html` 与 `public/sp-util.js`: grep `/api/stats` 零匹配, 设置页当前不显示 `/api/stats` 数据. `[读码]`
- `tray-supervisor.ps1`: `Health-ProbeOnce` 定时请求 `/api/stats` (`tray-supervisor.ps1:209-333`), 默认间隔 30 秒, 短超时 3 秒, 连续失败 3 次触发重启; 只判 HTTP 可达, 不解析资源字段. `[读码]`
- 测试: `test/statscheck.mjs` (字段形状, 401, 请求计数, `listCache`/`staticCache` 为真实数字, `syncClients`, POST 405), `test/docacheck.mjs` (`caches.derivedDoc` 有界 >= 1), `test/exccheck.mjs`, `test/shutdowncheck.mjs`, `test/trayhealthcheck.mjs`. 修改字段形状需保持这些断言兼容或同步测试. `[读码]`

### 2.5 响应体大小

| 接口/资源 | 当前限制/生成方式 | 规模证据 | 证据 |
| --- | --- | --- | --- |
| `/api/list` 普通目录 | `LIST_LIMIT = 5000` 条, `entries.length > limit` 时 `truncated: true` | 源码注释历史实测: 3525 条 = 600,613 B 未压缩 JSON, 冷盘 1.6 到 7.2 秒; gzip 600,613 B -> 85,321 B 或 606,310 B -> 53,133 B | `[读码]` + `[文档]` |
| `/api/list` 递归/图片视频标签 | `RECURSIVE_LIMIT = 2000` 条; 虚拟根 `all.slice(0, RECURSIVE_LIMIT)` | `entries.length >= limit` 即 `truncated: true` | `[读码]` |
| `/api/search` | `limit = min(2000, max(1, queryLimit || resultMax))`, 默认 `resultMax=500`; 索引候选最多 `limit * 8` | 每条命中带 `name`, `rel`, `dir`, `kind`, `ext`, `size`, `mtime`, 本机还有 `absPath` | `[读码]` |
| `/api/log` | `maxKB` 夹在 `8..2048`, 默认 256 KB; `off` 增量读取 | 返回 `text` 最多约 maxKB 原文, JSON 转义后略大 | `[读码]` |
| `/api/admin/audit` | `maxKB` 夹在 `8..2048`, 默认 256 KB | 返回渲染文本, 上限约 maxKB | `[读码]` |
| `/api/stats` | 无显式字节上限, 固定字段 + `requestsPerMin` | 通常小于 1 KB 到数 KB, 随活跃 API 路径数增长, key 有界 | `[读码]` + `[推断]` |
| `/` 与 `/settings` | 静态模板 `public/index.html` 当前 1,316,366 字节; `derivedDocs` 缓存正文 + gzip, 上限 12 条 | 源码注释: 单条 settings 约 2.36 MB (正文 1.72 MB + gz 0.64 MB), index 约 1.85 MB, 12 条全满约 25 MB | `[读码]` + `[文档]` |
| `sendJson` 压缩 | 原始 JSON >= `GZIP_MIN_BYTES=1024` 且客户端接受 gzip 时 `zlib.gzipSync(raw, { level: Z_BEST_SPEED })` | 压缩在主线程同步执行; 大 JSON 会额外占用事件循环时间 | `[读码]` |
| `/file` 与 `/api/play` 流响应 | `serveRaw` / 流式读取, 非整包 JSON | 不适用单次 JSON 响应体预算, 但不能被索引/日志阻塞 | `[读码]` |

缺口: 没有统一的字节预算; `truncated` 只有布尔值, 没有截断原因/阈值/返回条数字段; 搜索 `hitLimit` 没有前端提示; 响应体在 `JSON.stringify` 与 `gzipSync` 阶段仍可能因超大对象图造成主线程卡顿. `[读码]`

### 2.6 运行时, worker_threads 与无外部依赖约束

- `package.json`: `"type": "commonjs"`, `"engines": { "node": ">=18" }`, 没有 `dependencies` / `devDependencies`; scripts 仅调用本地 `node test/runall.mjs` 等. `[读码]`
- 本机 `node --version` 为 `v26.15.0`. `[读码]` (命令输出)
- `server.js:1-39` 只 require `http`, `net`, `fs`, `fs/promises`, `path`, `crypto`, `os`, `zlib`, `child_process` 和 `./src/*`. 文件头注释: `Zero npm dependencies - Node builtins only`. `[读码]`
- `src/config-store.js` 只 require `fs`; `src/session-store.js` 只 require `crypto`; `src/cache-policy.js` 只 require `fs/promises`; `src/task-registry.js` 只 require `path`; `src/server-lifecycle.js` 零 require. `[读码]`
- 可直接使用的内置能力: `worker_threads` (`Worker`, `parentPort`, `workerData`), `fs/promises`, `fs.createReadStream` / `createWriteStream`, `readline`, `perf_hooks` (`monitorEventLoopDelay`, `performance`), `zlib` 异步回调 API, `AbortController`. 不需要新增 npm 依赖. `[读码]`
- 既有测试约束: 部分测试从 `server.js` 文本切函数或做字符串钉子 (`test/setcheck.mjs:3243-3260`, `test/dpcheck.mjs:797`, `test/sessionstore.mjs:378` 等); 部分测试复制 `server.js` 与 `src/` 到临时目录运行 (`docacheck`, `trayhealthcheck`); 新增 `src/` 模块需被复制/打包覆盖. `[读码]`
- 路由与任务边界现状: `server.js` 单进程, 路由集中在 `handle()`; Q-05/Q-06 尚在整改计划中; Q-10 按总控计划在批次 4 执行, 避免在即将迁移的内部实现上过早优化. `[文档]` + `[读码]`

## 3. 整改设计

### 3.1 保守默认预算

以下数值为保守建议值, 需在基准后校准. 默认原则: 普通 10 万文件级库可用; 触顶有明确字段和网页提示; 显式配置可提高上限; 不删除正常规模浏览, 搜索与播放能力; 所有预算通过环境变量可调, 便于隔离测试. `[推断]`

| 预算 | 建议默认值 | 现有值 | 触顶行为 | 说明 |
| --- | --- | --- | --- | --- |
| 扫描文件条目 `scanLimit` | `200000` 个文件 | `0` = 不限 | 停止继续收录文件, 已收条目保留, `searchScan.hitLimit=true`, `truncationReason='scan_limit'`, `limitUsed=200000`; 日志和 API/设置页明确告知 | 约 200k 条索引估算内存 40 到 60 MB, 文本索引约 15 到 25 MB; 1M 文件库需显式调高或触发截断; 保留 `0` 作为显式不限但 UI 提示不推荐默认使用. `[推断]` |
| 扫描目录条目 `scanDirLimit` | `50000` 个文件夹 | 无上限, 不计数 | 停止继续收录文件夹, `dirLimitHit=true`, `truncationReason='scan_dir_limit'`; 文件预算与目录预算分别计数 | 防止海量空目录绕过文件数上限; 现有注释历史样本 12k 目录/536? 实际为文件 12k/目录 536 量级, 50k 留足余量. `[推断]` |
| 索引总条目预算 `indexMaxEntries` | `250000` 条 (文件 + 文件夹) | 无 | 扫描, `idxNoteDir`, 载入均不得越过; 超出时截断并标记 `indexTruncated=true` | 与 `scanLimit + scanDirLimit` 对齐, 封堵 `idxNoteDir` 无界增长; 载入旧索引超过预算时按预算截断或拒绝并提示重建. `[推断]` |
| 索引文件字节 `indexMaxBytes` | `64 MiB` | 无 | 保存前按实际 UTF-8 字节检查; 超出时停止写入更多条目或拒绝本次保存并保留旧文件, 标记 `indexBytesLimitHit=true`, 记录 `indexBytes` 与预算 | 防止超长路径/文件名让条目数未超但文件巨大; 64 MiB 可容纳 200k 条常规路径并有冗余. `[推断]` |
| 索引估算内存 `indexMemBudgetBytes` | `96 MiB` | 无 | 计入 key UTF-8 字节 + 固定每条开销估算; 超出时停止新增条目并标记 `indexMemLimitHit` | 只是记账预算, 不是 V8 堆硬上限; 与 RSS 软预算配合. `[推断]` |
| RSS 软预算 `rssWarnMB` / `rssActionMB` | `384 MiB` 警告 / `512 MiB` 降级 | 无 | 达到警告: 结构化日志 + `/api/stats` 标记 + 设置页提示; 达到动作阈值: 暂停/中止索引扫描或载入, 清理 `listCache`, 跳过非关键缓存写入; 不终止正在播放或认证请求 | Node 无法可靠硬限制 RSS; 主约束是条目/字节硬预算, RSS 作为熔断/降级信号. 需要明确 worker 内存是否计入进程 RSS 的实测确认. `[推断]` |
| 单次 JSON 响应体 `responseMaxBytes` | `1 MiB` 原始 UTF-8 JSON | `/api/list` 5000/2000 条, `/api/search` 最多 2000 条, 无统一字节上限 | 列表/搜索在加入条目时按 UTF-8 字节累计, 超过预算即停止加入, 返回 `truncated:true`, `truncationReason='response_bytes'`, `limitBytes`, `returned`, `total`; 日志/审计沿用 `maxKB` 上限 | 3525 条历史样本 600,613 B; 1 MiB 允许约 5000 条常规条目; 中文长路径可能提前截断并明确告知. 静态文档与流式媒体不套用 JSON 预算. `[推断]` |
| 全局响应硬上限 `responseHardMaxBytes` | `4 MiB` | 无 | `sendJson` 发现序列化后超过硬上限时返回 500 并记结构化错误, 防止漏改路由产生超大响应 | 仅作最后防线; 正常截断应在列表/搜索路由内完成; 需避免先构造超大对象再检查. `[推断]` |
| listCache 总字节 `LIST_CACHE_MAX_BYTES` | `32 MiB` | 无 | 写入时按字节淘汰最老条目直到总字节与条数都不超限 | 与 `LIST_CACHE_MAX=200` 双上限; 按缓存 body 的 UTF-8 JSON 字节记账. `[推断]` |
| listCache 单条上限 `LIST_CACHE_ENTRY_MAX_BYTES` | `256 KiB` | 无 | 超过阈值的响应不写入缓存, 只正常返回; 计数 `listCacheSkipped` | 大目录仍可浏览, 但不占常驻内存; 3525 条样本约 600 KB 会跳过缓存, 可通过环境变量调高. `[推断]` |
| listCache TTL | 保持 `60 s` | `60000 ms` | 过期即不命中并删除条目 | 保持现有目录变更语义. `[推断]` |
| 日志队列 (out / diag / audit) | out `4096` 条 / `4 MiB`; diag `4096` 条 / `4 MiB`; audit `2048` 条 / `2 MiB` | 无队列, 同步写 | 队列满时按通道策略丢弃并累计 `dropped`, `droppedBytes`, 首次/周期写警告; 调用方永不阻塞 | 队列上限同时按条数和字节; 批量刷盘 `64 KiB` 或 `50 ms`. audit 为安全审计保留较大配额和独立通道, 溢出必须可见. `[推断]` |
| 事件循环分片预算 | 索引扫描 worker 内不限; 主线程合并/遍历每片 `8 ms` 或 `2000` 条; 扫描分片在 worker 内以 `50 到 100 ms` 为一批回报 | 扫描主线程 60 ms; 载入/保存/遍历不分片 | 单片超过预算即让出事件循环; 记录 `eventLoopDelay` p99 与 `longTask` 计数 | 目标是浏览/播放请求不出现秒级冻结; 具体阈值基准后校准. `[推断]` |

配置与兼容要点:

- `SEARCH_CFG_DEFAULT.scanLimit` 改为 `200000` 后, 需同步 `public/sp-util.js` 的 `SP_NUM_SPECS.scanLimit` 说明 (仍保留 `min: 0`, `max: 5000000`), `public/index.html` 的 `num('scanLimit', ...)` 提示, 以及 `test/setcheck.mjs`, `test/numcheck.mjs`, `test/sputilcheck.mjs`, `test/dlgback.mjs` 等仍以 `scanLimit: 0` 为默认的夹具. `[读码]`
- 旧 `search.json` 中已保存 `scanLimit: 0` 的语义: `0` 继续表示显式不限; 为避免旧默认值永久绕过新默认, 建议在读取配置时若文件没有新版本标记且值为 `0`, 记录一次迁移日志并采用新默认, 或由 lead 决定是否直接要求用户重新保存. 此点需与 Q-03 配置更新纪律协调. `[推断]`
- 所有新预算常量集中在 `src/` 新模块或 `server.js` 常量区, 同时支持环境变量覆盖, 便于故障注入与基准测试; 不引入外部依赖. `[推断]`

### 3.2 触顶截断与告知

统一截断结果对象, 保留现有字段并增量扩展:

```text
{
  truncated: true,
  truncationReason: 'scan_limit' | 'scan_dir_limit' | 'index_bytes' | 'response_bytes' | 'list_limit' | 'recursive_limit' | 'result_max',
  limit: <当前生效上限>,
  limitBytes: <字节预算, 适用时>,
  total: <发现或命中总数>,
  returned: <实际返回数>,
  hitLimit: <兼容旧字段>
}
```

- 扫描触顶: 日志写明确原因, 已扫文件数, 目录数, 上限值; `searchScan` 新增 `truncationReason`, `dirLimitHit`, `indexBytesLimitHit`, `indexMemLimitHit`; sidecar 持久化这些标记, 重启后仍可读. `[推断]`
- API 触顶: `/api/config` 的 `search.*`, `/api/searchcfg` 的 `status.*`, `/api/search` 顶层, `/api/list` 顶层都返回上述字段; `/api/list` 现有 `truncated` 保持布尔语义不变. `[推断]`
- 网页告知: `spIdxHtml` 增加 `hitLimit` / `truncationReason` / `limitUsed` 的可见提示 (例如 `索引达到上限 200000 个文件, 结果可能不全`), 并在 `scanLimit` 输入框旁显示新默认值和 `0 = 不限(不推荐)`; 搜索结果区在 `hitLimit` 或 `truncated` 时显示原因; 列表已有截断提示需补充字节预算原因. `[推断]`
- 指标告知: `/api/stats` 增加 `index.truncated`, `index.truncationReason`, `index.hitLimit`, `index.limitUsed`, `budgets.*`, `lastTruncation`; 运维文档给出 grep 字段和阈值说明. `[推断]`

### 3.3 异步索引设计

#### 3.3.1 模块边界建议

- 新增 `src/search-index.js`: 承载索引状态机, 预算常量, 载入/保存/扫描/查询/增量更新接口, 通过依赖注入接收 `fs`, `fsp`, `log`, `diag`, `roots`, `cacheFile`, `metaFile`, `now`, `workerFactory`; 不在模块内读取 `server.js` 私有状态. `[推断]`
- 可选新增 `src/search-index-worker.js`: 内置 `worker_threads` worker, 负责目录扫描, 索引解析/序列化, 全表查询或大块 CPU 工作; 主线程只做预算校验, 状态更新, HTTP 响应组装. `[推断]`
- 若 lead 希望先降低改动面, 第 2 步可先落地分片异步主线程版本, 接口按 worker 可替换设计; 但验收要求包含 1M 条目与并发播放, 建议默认启用 worker, 并提供环境变量 `SEARCH_INDEX_WORKER=0` 回退到分片异步, 便于测试和故障对照. `[推断]`

#### 3.3.2 各操作设计

| 操作 | 异步方案 | 状态与取消 | 兼容/风险 |
| --- | --- | --- | --- |
| 首次载入 `loadSearchIdx` | 主线程用 `fs.createReadStream` + `readline` 分块解析, 每 `5000` 行或 `8 ms` `await setImmediate`; 或 worker 解析后分批回传. 单飞 `loadPromise` 防止并发搜索重复读盘; 载入期间 `indexLoading=true`, 搜索请求 `await` 该 Promise, 不阻塞其他路由 | 载入失败保留 `searchIdxLoaded=false` 或空索引并记录 `scanError`; 取消/重建代际号使旧载入结果丢弃 | 解析旧 `#fbsi2` 文本格式; 不一次 `split('\n')`; 载入时执行 `indexMaxEntries/indexMaxBytes` 预算, 超出按预算截断并标记. `[推断]` |
| 扫描/重建 `startSearchScan` | worker 内用异步 `fsp.readdir` 或同步 API 但只阻塞 worker 线程; 按目录批量发送 `{gen, files, dirs, bytes, progress}`; 主线程在 `setImmediate` 分片中合并到 `next` Map, 每片 `<=8 ms`; 主线程不调用任何 `readdirSync`/`statSync` | 主线程保留 `searchScanGen`, 取消时 `worker.postMessage({type:'cancel', gen})` 或 `worker.terminate()`; worker 退出/错误设置 `scanError`, `running=false`; 同一时刻只允许一个扫描 worker | worker 回传条目有结构化克隆和内存复制成本; 需分批 (如 2000 条/批) 并限制在途批次; 扫描期间旧索引仍服务搜索; 完成后替换. `[推断]` |
| 保存 `saveSearchIdx` | 在 worker 中或主线程分片遍历 `searchIdx`, 每 `2000` 条生成一批 Buffer/字符串, 通过 `fs.createWriteStream` 或 `fsp.open` + `fh.write` 顺序写临时文件, 每批让出; 完成后 `await fsp.rename(tmp, final)`; 再异步写 sidecar | 保存前检查 `indexMaxBytes`; 写失败删除 tmp 并保留旧索引文件; `searchScan.error` 记录; 保存期间 `indexSaving=true`, 不阻塞其他路由 | 不能再调用同步 `writeFileAtomic` 写 `search.idx`; 需保留原子 rename 语义; sidecar 写仍可用小文件异步 `fsp.writeFile` + rename. `[推断]` |
| 全表遍历 `searchIndexed` | 改为 `async function searchIndexed(...)`: 每 `2000` 条或 `8 ms` 让出 `setImmediate`; 或把查询发到 worker, worker 返回最多 `limit * 8` 候选, 主线程再做权限过滤和 `searchEntryFromIndex`. 遍历期间检查 `gen/version` 与请求断开 | 取消: 请求 `res` 关闭或 `AbortSignal` 时停止; 并发 `idxNoteDir` 修改 Map 时, 异步遍历使用快照版本号或 worker 持有的索引副本, 避免遍历中 Map 被改导致结果不一致 | 查询结果排序与 `limit*8` 语义保持; 权限过滤 `canAccess` 不能漏; 800k 条查询历史 10 到 60 ms, 分片后单次查询总耗时可能略增但事件循环延迟受控. `[推断]` |
| 查询命中 stat | `searchEntryFromIndex` 改为 `async`, 使用 `await fsp.stat` 并发上限 (如 8 到 16); `searchViaEverything` 同样改异步 stat | 结果组装按顺序; 单条失败跳过并清理失效索引条目 | `/api/search` 路由需 `await`; 不要在主线程同步 `statSync`. `[推断]` |
| 浏览增量 `idxNoteDir` | 改为 `enqueueIndexNote(entries)` 批量异步投递; 主线程或 worker 侧执行预算检查后合并; 若 `indexLoading` 或 `indexSaving` 中, 排队/合并到有界小队列, 满则丢弃并计数 | 超预算时停止新增并标记 `indexTruncated`; 不允许绕过 `scanLimit` | 保留现有语义: 索引未载入时不从浏览增量生成残索引; Everything 模式下不维护索引. `[推断]` |
| 状态元数据 `readIdxMeta` / `indexStat` | 启动时保留必要的一次小读取; 运行期缓存 `indexStatCache` (save/delete/reindex 时更新, 或异步刷新); `/api/config` 等不再每次 `statSync` | 慢盘上状态读取不阻塞; 缓存过期可用异步刷新 | `getSearchCfg` 每秒 `statSync` 可一并改为异步或降频, 但属相邻优化, 需评估. `[推断]` |
| 重建/删除 | `reindexSearch` / `deleteSearchIdx` 改为异步流程或立即返回并后台执行; 删除用 `fsp.rm`, 扫描启动前等待旧 worker 停止 | 正在扫描时删除仍返回 409; 重建时旧索引先保留还是删除需明确: 当前 `reindexSearch` 先删再扫, 新设计建议先建新文件/新 Map 再原子切换, 避免重建期间搜索完全空窗 | 现有 `/api/searchcfg` POST 响应 `removed/freed/...indexStat()` 形状尽量保持; 测试 `admsec` 覆盖 reindex 权限. `[推断]` |

#### 3.3.3 索引格式与预算

- 第 2 步优先保持 `SEARCH_IDX_PREFIX = '#fbsi2'` 与行格式 `rel\tsize\tmtime\n`, 保证现有 `search.idx` 可读, 不强制用户重建; 若后续需要压缩格式再升级前缀并自动重建. `[推断]`
- 索引字节预算按最终写入文件的 UTF-8 字节计算; 内存预算按每条 key 的 UTF-8 字节 + 值数组与 Map 条目估算系数 (基准后校准, 初版可记 `keyBytes + 64` 每文件/目录) 记账, 并在 `/api/stats` 中同时暴露 `indexBytes` (文件字节) 和 `indexMemEstimateBytes` (估算). `[推断]`
- 扫描 worker 返回的条目由主线程合并时仍做一次 `indexMaxEntries/indexMaxBytes` 检查; `idxNoteDir` 和载入共用同一预算函数, 避免多个入口口径不一致. `[推断]`

### 3.4 有界异步日志与结构化字段

#### 3.4.1 模块与写入模型

- 新增 `src/log-writer.js`: 创建 out / diag / audit 三个通道的有界队列与写入器; 通过依赖注入接收 `logDir`, `fs`, `workerFactory`, `onFlushed`, `warn`, `now`, `maxBytes`, `maxEntries`, `flushIntervalMs`, `flushBatchBytes`. `[推断]`
- 推荐模型: 一个日志 worker 线程 (或每通道一个 worker, 初版一个即可) 负责实际文件写入与轮转; 主线程的 `log()`, `diag()`, `adminAudit()` 只做格式化 + 入队, 不做任何同步文件系统调用. 入队前检查队列条数和字节上限; 队列满时按通道策略丢弃并累计 `dropped` 计数. `[推断]`
- 备选模型: 主线程使用异步 `fs.write` / `fs.promises.appendFile` 队列; 优点是无需 worker 间消息; 缺点是异步写仍由主线程发起, 轮转 `rename` 和错误处理在事件循环中, 慢盘时写请求排队但仍不阻塞; 若 worker 线程打包/启动风险需控制, 可先用异步队列. 设计接口保持两者可切换. `[推断]`

#### 3.4.2 队列, 丢弃与失败策略

| 通道 | 队列上限 | 批量刷盘 | 满队列策略 | 写失败策略 | 轮转 |
| --- | --- | --- | --- | --- | --- |
| out | `4096` 条 / `4 MiB` | `64 KiB` 或 `50 ms` | 丢弃最旧的低等级条目 (优先保留 ERROR/WARN), `dropped++`, `droppedBytes +=`; 定期写一行 `log queue overflow dropped=N` | 记录 `writeErrors++`, 首次及每 N 次通过 stderr/备用通道告警; 不抛出到业务; 重试退避 | 服务端自管 `server.out.log` 5 MB 轮转 (或保留托盘启动轮转 + 运行中自管), 保留 `.1`; 需与托盘协调, 避免双写 |
| diag | `4096` 条 / `4 MiB` | `64 KiB` 或 `50 ms` | 丢弃最旧, `dropped++`; 不广播 | 同 out; `diag` 写失败不进入递归 `diag` | 20 MB 保留 1 份 `.1` 语义保持, 轮转在 worker 内执行 |
| audit | `2048` 条 / `2 MiB` | `64 KiB` 或 `50 ms` | 优先保留安全关键事件, 队列满时丢弃最旧并 `auditDropped++`; 恢复后写一条 `audit.dropped` 合成记录或通过 stats/告警告知; 绝不阻塞管理请求 | 记录 `writeErrors++`; 管理操作仍成功 (保持现有语义); 失败可见于 `/api/stats` 与设置页告警 | 1 MB 保留 `.1`..`.3` 语义保持, 轮转在 worker 内执行 |

补充:

- 入队复制字符串后即可释放调用方引用; 队列按条数和 UTF-8 字节双上限, 防止单条超长日志绕过条数限制. 单条日志本身也应截断到合理上限 (如 8 KiB, 堆栈可到 16 KiB), 防止一条日志占满队列. `[推断]`
- `log()` 的 `broadcastInvalidate(['log'])` 与 `adminAudit()` 的 `broadcastInvalidate(['audit'])` 应改为在对应批次成功刷盘后的回调中触发 (可合并去重), 避免前端读到尚未落盘的文件而出现空刷新; 同时避免广播回调再次写同步日志. `[推断]`
- 启动早期与致命退出: 在 worker/队列初始化前或进程即将 `process.exit` 时, 提供有界同步 fallback 写 fd 1 或直接写文件, 保证实例锁拒绝, 启动失败, 未捕获异常等最后信息不丢失; 正常关闭在 `beginShutdown` 的退出前钩子中等待队列刷盘, 上限纳入 `DRAIN_MAX_MS` (如 500 ms), 超时记录未刷条数后退出. `[推断]`
- 托盘兼容: 目前 `server.out.log` 由托盘重定向 stdout 写, 托盘启动时轮转. 若服务端自管 out 文件, 需要与 `tray-supervisor.ps1` 约定: 要么托盘只保留启动前轮转且服务端异步写同一文件 (需避免 stdout 重定向重复写), 要么托盘继续重定向 stdout 而服务端用异步流写 stdout (但 Node 对管道背压难保证有界). 建议服务端自管 out/diag/audit 文件并保留 stdout 仅用于非 TTY 控制台/早期致命日志, 更新托盘和测试. 该点列为未决点. `[推断]`

#### 3.4.3 结构化字段

目标: 增加 request id, 等级, 耗时, 任务 key 等结构化字段, 同时保留脱敏, 分通道和现有 grep/测试兼容的子串. `[推断]`

建议格式 (示例, 保留现有 `GET 200 /api/list 12ms` 连续子串, 在其后追加结构化 token):

```text
[2026-12-18 06:30:00] INFO GET 200 /api/list 12ms rid=7f3a9c21 lvl=INFO ms=12 route=list task=dir:Movies
[2026-12-18 06:30:00] INFO GET 200 /api/search 45ms rid=7f3a9c22 lvl=INFO ms=45 route=search task=q:movie
[2026-12-18 06:30:00] WARN play job failed rid=... lvl=WARN ms=... task=play:Movies/a.mkv key=...
```

- 请求 ID: 每请求入口生成短随机/单调 ID (例如 `crypto.randomBytes(6).toString('hex')` 或进程前缀 + 计数), 写入 `res.setHeader('X-Request-Id', rid)` 便于浏览器/curl 对照; 日志行携带 `rid=`; 同请求的 `diag` 阶段行, 错误日志, 任务日志尽量带同一 rid; 任务 key 由调用方传入 `logTask(level, taskKey, msg)` 或在 `res.__taskKey` 上附带. `[推断]`
- 等级: `INFO` / `WARN` / `ERROR`; 现有 `log('ERROR', ...)` 与 `log('uncaughtException', ...)` 映射 ERROR, 警告类映射 WARN, 普通业务 INFO; 请求行按状态码映射 (2xx/3xx INFO, 4xx WARN, 5xx ERROR). `[推断]`
- 耗时: 请求行已有 `ms`; 索引扫描/载入/保存/查询日志增加 `ms`; 任务日志增加 `ms` 或持续时间; `/api/stats` 提供最近耗时直方图或 max/last. `[推断]`
- 脱敏与分通道: 保留 out / diag / audit 三文件与 `/api/log` 的 `adminRedactLog` 读时脱敏; 结构化字段写入前仍需过滤 CR/LF 和控制字符; 不把令牌, 密码, Cookie, 直链密钥写入结构化字段; Q-04 的日志清洗范围如覆盖请求行, 应在入队前统一执行, 避免 worker 中遗漏. `[推断]`
- 兼容性: 现有测试断言 `server.out.log` 含 `GET 200 /api/stats`, `GET 503 /api/stats`, 含 `exc` 行等; `server.diag.log` 含 `sync broadcast`, `shutdown tmp sweep` 等; `logpoll` 要求成功的 `/api/log` 与 `/api/admin/audit` 请求行只出现在 diag 不出现在 out. 新格式必须保留这些子串和分流规则, 或同步更新测试并取得 lead 同意. `[读码]`

### 3.5 资源指标与设置页

#### 3.5.1 /api/stats 增量 schema (保持旧字段兼容)

保留现有全部顶层字段与类型, 新增:

```text
{
  ...现有字段,
  memory: {
    rssBytes, heapUsedBytes, heapTotalBytes, externalBytes, arrayBuffersBytes,
    rssWarnBytes, rssActionBytes, rssState: 'ok' | 'warn' | 'action'
  },
  eventLoop: {
    delayP50Ms, delayP95Ms, delayP99Ms, delayMaxMs, longTaskCount
  },
  index: {
    files, dirs, entries, bytes, memEstimateBytes,
    maxEntries, maxBytes, memBudgetBytes,
    loaded, loading, scanning, saving,
    hitLimit, truncationReason, limitUsed, scanError,
    lastLoadMs, lastSaveMs, lastScanMs, lastQueryMs
  },
  cacheBytes: {
    listCache, staticCache, derivedDocs, coverCache, ... (能计算的 Map 字节估算)
  },
  listCache: {
    entries, bytes, maxEntries, maxBytes, entryMaxBytes,
    hits, misses, expired, evicted, skipped, rejectedBytes
  },
  logs: {
    out:   { queuedEntries, queuedBytes, writtenBytes, dropped, writeErrors, rotations },
    diag:  { queuedEntries, queuedBytes, writtenBytes, dropped, writeErrors, rotations },
    audit: { queuedEntries, queuedBytes, writtenBytes, dropped, writeErrors, rotations }
  },
  queues: { genActive, genWaiting, playActive, playWaiting, subJobs, ... },
  budgets: { ...当前生效预算常量... },
  truncations: { listCount, searchCount, scanCount, indexBytesCount, lastAt, lastReason }
}
```

兼容要求:

- 现有 `caches.listCache`, `caches.staticCache`, `caches.derivedDoc` 等必须继续是数字, 因为 `test/statscheck.mjs` 与 `test/docacheck.mjs` 有类型/数值断言. 新字节字段放 `cacheBytes` 或 `listCache.bytes`, 不改变旧字段类型. `[读码]`
- `/api/stats` 的 `rss` 保留为 MB 数字; 新增 `memory.rssBytes` 或保持同一口径并文档说明. `[推断]`
- `/api/stats` 自身请求会写一行 out.log (通过 `log()`), 也会计入 `requestsPerMin`; 改为异步队列后不能因 stats 轮询导致队列溢出; 托盘每 30 秒一次, 量很小. `[读码]`
- `diskFree` 的 `cacheFreeBytes()` 当前是同步 `statfsSync`; 可保留字段但改为缓存值/异步刷新, 避免慢盘阻塞 `/api/stats`. `[推断]`

#### 3.5.2 设置页展示

- 设置页新增或扩展资源指标区 (可与搜索与索引/缓存分区并列), 通过 `spFetch('/api/stats')` 读取; 显示: RSS 与预算状态, 索引条目/字节/预算/是否截断, `listCache` 条目与字节/预算/命中率, 日志队列丢弃/写错误计数, 事件循环延迟, 工作队列深度. `[推断]`
- 在 `spIdxHtml` 中增加 `hitLimit` / `truncationReason` / `limitUsed` 告警; 在搜索结果区域增加 `hitLimit` 与 `truncated` 的告知; 列表截断提示补充字节预算原因. 保持现有 UI 结构测试 (`setcheck`, `dlgback`, `numcheck`) 通过或同步更新. `[推断]`
- 远程管理员访问 `/api/stats`: 当前 `requireAdmin` 允许本机页面, 托盘令牌, 或已登录远程管理员; 设置页远程只读用户需按现有 `spFetch` 处理 403, 不新增匿名暴露面. `[读码]`

### 3.6 基准方案 (10 万到 100 万文件, 慢盘, 并发播放)

#### 3.6.1 环境与数据

- 记录环境: Windows 版本, CPU 型号/核数, 内存, Node 版本, 磁盘类型 (SSD/HDD/USB/网络映射), 文件系统, 杀毒软件是否开启, 仓库基线 commit. `[推断]`
- 基准工具: 新增 `test/bench-q10.mjs` 或 `test-manual/bench-q10.mjs` (纯 Node 内置模块), 支持 `--files 100000|300000|500000|1000000`, `--dirs`, `--depth`, `--name-len`, `--cjk`, `--cache-dir`, `--out`, `--slow-ms`, `--with-playback`; 生成器在临时目录或 `test-manual/` 创建目录树, 不提交大夹具, 结束后清理; 记录生成耗时与磁盘占用. `[推断]`
- 数据形态至少覆盖: 宽目录 (单目录 1 万到 5 万文件), 深目录 (多层嵌套), 中文长文件名, 空目录, 大媒体文件夹具 (用于 Range 播放与转封装). `[推断]`

#### 3.6.2 场景与指标

| 场景 | 输入/动作 | 采集指标 | 建议验收目标 |
| --- | --- | --- | --- |
| 冷/热全量扫描 | 100k, 300k, 500k, 1M 文件; 默认预算与调高预算两组 | 扫描总耗时, 处理文件/目录数, 峰值/稳态 RSS, 索引文件字节, 事件循环延迟 p50/p95/p99/max, 扫描期间 `/api/config` 与 `/api/list` 小目录延迟 p50/p95/p99, 截断标记与原因 | 扫描期间事件循环不出现 >=1 s 冻结; 默认预算下 1M 文件明确截断并稳定在预算内; 记录资源曲线. `[推断]` |
| 首次载入/保存 | 重启或触发惰性载入, 触发重建保存 | 载入耗时, 保存耗时, 载入/保存期间并发浏览与播放请求延迟, RSS 峰值, 是否出现秒级冻结 | 载入/保存期间普通浏览与播放无秒级事件循环冻结; p99 延迟显著低于 1 s. `[推断]` |
| 全表查询遍历 | 100k 到 1M 条目, 匹配靠前/靠后/无匹配, `scope=dir` 与全量, 不同 `limit` | 查询耗时 p50/p95/p99, 事件循环延迟, 候选数与结果数, 内存增量 | 查询不阻塞播放/认证; 结果截断字段正确. `[推断]` |
| 大目录与 listCache | 生成 1000, 3525, 5000 条目目录 (含中文长名), 反复请求并切换多个用户/目录 | 响应原始字节, gzip 字节, `listCache` 条目/字节/命中率/淘汰/跳过, RSS 曲线, 响应延迟 | `listCache` 字节不超 32 MiB, 单条超 256 KiB 不入缓存, 大目录仍可正常返回并告知截断. `[推断]` |
| 单次响应体 | `/api/list` 5000 条, 递归 2000 条, `/api/search` limit=500/2000, `/api/log` maxKB=256/2048, `/api/stats` | 原始 JSON 字节, gzip 字节, `truncated`/原因/返回数, `gzipSync` 耗时, 事件循环延迟 | 超过 1 MiB 的列表/搜索明确截断; 日志/审计不超 maxKB; 客户端能读到告知字段. `[推断]` |
| 慢盘日志 | 通过测试预加载 (`--require`) 给 `fs` 写方法注入 50/200/500 ms 延迟; 或真实 HDD/USB 盘; 另测只读目录与磁盘满 | 认证延迟, `/api/list` 延迟, `/api/play/cancel` 延迟, 日志队列深度/丢弃/写错误, RSS, 数据丢失量 | 慢盘或写失败时认证/浏览/取消延迟不随日志写延迟线性增长; 队列不超上限; 丢弃和失败在 `/api/stats` 可见. `[推断]` |
| 日志高负载与失败 | 本地循环 100 到 1000 req/s 压测 `/api/config` 或 `/api/list`; 同时触发审计写; 读取 `/api/log` 轮询 | out/diag/audit 队列深度, 丢弃计数, 写入字节, 写错误, 事件循环延迟, RSS, 日志行完整性 | 队列有界, 无内存无限增长, `/api/log` 轮询不写回 out 造成自激. `[推断]` |
| 并发播放 | 1 到 4 个客户端并发 Range 播放 (原生 MP4 直出) + 同时扫描/载入/保存索引 + 慢盘日志; 另测转封装播放与取消 | 播放启动延迟, 卡顿/重缓冲次数, 吞吐, `/api/play/status` 与取消响应延迟, 事件循环延迟, RSS, 日志丢弃 | 索引/日志操作期间播放不中断或卡顿明显; 取消路径不受慢盘拖累. `[推断]` |
| 故障注入 | 日志目录只读/不可写, 索引保存失败, 索引文件损坏/超预算, 磁盘满 | 接口状态码, 错误字段, 旧索引/旧日志保留, 队列与 stats 告警 | 失败不拖垮认证, 浏览, 取消; 错误可观测. `[推断]` |

#### 3.6.3 采集与报告

- 采样器: 每 `250 ms` 或 `1 s` 记录 `process.memoryUsage()`, `/api/stats` (若接口可用), 事件循环延迟 (用 `perf_hooks.monitorEventLoopDelay` 或独立采样定时器), 当前请求延迟直方图; 输出 CSV/JSON 到任务包或 `test-manual/` 产物目录. `[推断]`
- 报告内容: 环境, 数据规模, 每场景 p50/p95/p99/max, 吞吐, RSS 曲线, 索引字节曲线, 队列深度/丢弃曲线, 截断结果, 与基线的对比, 复现命令与退出码. 不写无证据承诺. `[推断]`
- 建议目标 (待基准校准): 索引扫描/载入/保存/查询期间事件循环最大延迟 < 200 ms, 浏览/播放请求 p99 < 500 ms; 默认预算下 1M 文件不导致 RSS 超过 `rssActionMB`; 慢盘日志注入 500 ms 延迟时认证/列表/取消仍保持亚秒级响应. 这些是验收候选阈值, 不是当前实测. `[推断]`

### 3.7 运维文档

建议新增 `docs/ops/capacity.md` (或沿用现有运维文档位置), 并在 `README.md` 与 `docs/current/ARCHITECTURE.md` 增加入口与短说明. 内容:

- 默认预算表 (条目, 索引字节, 内存估算, RSS 软预算, 响应体, `listCache` 条目/字节/单条阈值, 日志队列) 与对应环境变量; 说明 `0` 在 `scanLimit` 中的显式不限语义. `[推断]`
- 触顶表现与排查: 日志关键字, `/api/stats` 字段, `/api/searchcfg` 状态字段, 设置页提示, 截断原因枚举, 如何临时调高预算及内存代价. `[推断]`
- 日志说明: out / diag / audit 文件位置, 轮转阈值与备份数, 队列满/写失败/丢弃指标, 只读目录或慢盘时的行为, 关闭时刷盘预算, 脱敏说明. `[推断]`
- 索引说明: 存放位置 (`CACHE_ROOT/search.idx` 与 `.meta`), 重建/删除操作, 载入/保存异步行为, worker 状态, 索引损坏或超预算处理, Everything 模式不维护索引的差异. `[推断]`
- 基准复现: 环境要求, 生成数据命令, 运行命令, 产物位置, 结果解读; 提醒 100 万文件夹具的磁盘/时间成本与清理. `[推断]`
- 与托盘/打包关系: 新 `src/` 模块需进入发布清单与临时 app 复制; `server.out.log` 轮转归属; 测试隔离环境变量 (`LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`). `[推断]`

## 4. 四步落地顺序

### 第 1 步: 预算与触顶告知

- 新增预算常量/归一化 (可在 `src/capacity-budget.js` 或 `server.js` 顶部): `scanLimit` 默认 200000, `scanDirLimit` 50000, `indexMaxEntries` 250000, `indexMaxBytes` 64 MiB, `indexMemBudgetBytes` 96 MiB, `rssWarnMB` 384, `rssActionMB` 512, `responseMaxBytes` 1 MiB, `responseHardMaxBytes` 4 MiB, `LIST_CACHE_MAX_BYTES` 32 MiB, `LIST_CACHE_ENTRY_MAX_BYTES` 256 KiB; 全部支持环境变量. `[推断]`
- 改造 `startSearchScan` 计数: 文件与目录分别计数, 触顶设置 `hitLimit`/`dirLimitHit`/`truncationReason`/`limitUsed`; sidecar 读写兼容新增字段. `[推断]`
- `idxNoteDir` 增加与扫描相同的条目/字节/内存预算检查, 超限停止新增并标记. `[推断]`
- 响应体字节预算: `/api/list` 与 `/api/search` 增量累计条目 UTF-8 字节, 超限截断并返回原因字段; 保留现有 `truncated`, `total`, `limit`. `[推断]`
- `listCache` 字节记账: 每条 `{ bytes }`, 总字节上限与单条阈值, 命中/未命中/过期/淘汰/跳过计数; 过期条目在读取时删除; `GET /api/stats` 暴露计数与字节 (旧字段保持数字类型). `[推断]`
- 设置页 `spIdxHtml` 与搜索结果/列表提示增加触顶原因; 更新 `scanLimit` 默认值相关文案和测试夹具 (`setcheck`, `numcheck`, `sputilcheck`, `dlgback`). `[推断]`
- 测试: 新增 `test/q10-budget.mjs` (默认值, 归一化, 预算触顶字段, `listCache` 字节/单条阈值/过期清理, 响应截断, stats 字段兼容, 设置页静态/浏览器断言按需); 既有搜索/索引/缓存/日志/播放测试回归; `node --check server.js`; `npm run check:doc`. `[推断]`

### 第 2 步: 索引异步化

- 提取 `src/search-index.js`, 保留 `server.js` 同名薄转发/解构引用; 可选 `src/search-index-worker.js`. `[推断]`
- 实现异步扫描 (worker 或分片异步 fs), 异步流式载入 (单飞 Promise), 异步分块保存 (临时文件 + 异步 rename + sidecar), 分片/worker 全表查询, 异步命中 stat, 有界异步 `idxNoteDir`. `[推断]`
- 状态机增加 `loading/saving/truncationReason/bytes/memEstimate`, `/api/config`, `/api/searchcfg`, `/api/search` 字段增量; 取消/重建/删除/引擎切换保持现有语义; `searchScanGen` 与 worker 代际对应. `[推断]`
- 测试: 新增索引异步/预算测试 (大索引载入/保存期间定时器与 HTTP 延迟, 扫描单片时长, 取消, 保存失败保留旧文件, 超预算截断, 旧 `#fbsi2` 索引兼容); 既有 `setcheck` 结构钉子, `admsec` reindex 权限, 搜索相关回归; 基准工具先行小规模验证. `[推断]`

### 第 3 步: 日志异步有界, 结构化字段与资源指标

- 新增 `src/log-writer.js` (worker 或异步队列) 承载 out / diag / audit 三通道有界队列, 批量刷盘, 轮转, 失败计数, 丢弃计数, 关闭刷盘; `log()`, `diag()`, `adminAudit()` 改为入队, 广播移到刷盘成功回调; 启动早期/致命路径保留同步 fallback. `[推断]`
- 请求入口生成 request id, 响应头 `X-Request-Id`; 请求行, 阶段行, 任务日志增加 `rid`, `lvl`, `ms`, `task` 等字段; 保留现有 `GET 200 /path ms` 子串和 `/api/log` 与 `/api/admin/audit` 成功请求行进 diag 的分流; 脱敏在入队前或读时保持. `[推断]`
- `/api/stats` 增加 `memory`, `eventLoop`, `index`, `cacheBytes`, `listCache`, `logs`, `queues`, `budgets`, `truncations` 等增量字段; 保持旧字段和 401/405 语义; 设置页增加资源指标区. `[推断]`
- 测试: 新增日志异步/故障注入测试 (慢盘/只读/写失败不拖垮认证, 浏览, 取消; 队列上限与丢弃计数; 关闭刷盘; 脱敏与分通道; request id 关联; stats 字段); 既有 `statscheck`, `logpoll`, `logboundcheck`, `logstreamcheck`, `shutdowncheck`, `exccheck`, `trayhealthcheck`, `docacheck`, `synclive`, `admsec` 回归; 更新托盘/临时 app 复制若新增模块. `[推断]`

### 第 4 步: 基准, 报告与运维文档

- 落地 `test/bench-q10.mjs` 或 `test-manual/bench-q10.mjs` 与采样器; 在隔离环境运行 100k, 300k, 500k, 1M 文件, 慢盘注入, 并发播放场景; 记录命令, 退出码, 环境, 原始数据与曲线. `[推断]`
- 根据基准结果校准默认预算与分片阈值; 若不达标先修实现再复测, 不写无证据承诺. `[推断]`
- 编写 `docs/ops/capacity.md` (或现有运维文档) 与 `README.md`, `docs/current/ARCHITECTURE.md` 更新; `npm run check:doc`; 最终 `node test/runall.mjs --iso` 由 lead/验收执行. `[推断]`

## 5. 风险与未决点

| 编号 | 风险/未决点 | 影响 | 建议/需 lead 决策 | 证据 |
| --- | --- | --- | --- | --- |
| R1 | 多任务并发改 `server.js` / `public/index.html` / `test/runall.mjs` | Q-01/Q-04/Q-05/Q-06/Q-07/Q-09 的改动可能与本任务重叠或冲突; 当前基线可能已含其他任务改动 | 严格遵守总控写者串行规则; Q-10 批次 4 落地; 不自行修改其他任务文件; 新增测试登记由 Q-09/lead 决定 | `[读码]` + `[文档]` |
| R2 | 现有测试结构钉子与日志子串 | `setcheck` 检查 `searchScan.files = sidecar.files;` 与 `!searchScan.running`; `statscheck` 要求 `caches.listCache` 为数字; `logpoll`/`logboundcheck`/`shutdowncheck`/`trayhealthcheck`/`exccheck` 依赖日志行子串和文件 | 保持旧字段类型和日志关键子串; 重构时同步更新测试但需 lead 审阅; 不删除既有断言来掩盖回归 | `[读码]` |
| R3 | 默认 `scanLimit` 从 0 改 200000 的配置兼容 | 旧 `search.json` 可能保存 0, 导致新默认失效; 前端/测试夹具预期 0; 用户 100 万库会被截断 | 明确 0 = 显式不限; 提供迁移策略或一次性日志; 更新 UI 文案与夹具; 基准验证默认值 | `[读码]` + `[推断]` |
| R4 | worker_threads 打包/启动/内存 | 新 `src/` 文件未进入发布清单或临时 app 复制会导致 worker 启动失败; worker 与主线程间结构化克隆复制条目有 CPU/内存开销; worker 异常退出需回收 | 启动失败自动回退分片异步; 更新发布清单和测试复制; 分批传输; 关闭时 terminate 并等待; 基准对比 worker 与分片方案 | `[推断]` |
| R5 | RSS 不是硬上限 | Node/V8 堆, worker 堆, Buffer 外部内存, 系统缓存使 RSS 波动; 阈值触发动作可能误伤或滞后 | 以条目/字节预算为主; RSS 仅软阈值与可观测告警; 基准标定; 不在动作时终止播放或认证; 验证 `process.memoryUsage().rss` 对 worker 的覆盖口径 | `[推断]` |
| R6 | 慢盘与日志丢弃 | worker/异步队列隔离了主线程, 但慢盘导致队列满时日志/审计会丢失; 审计丢失影响排障与安全追溯; 托盘仍重定向 stdout 时可能与自管 out 文件冲突 | 队列/丢弃/写错误指标可见并在设置页告警; 审计独立配额; 与托盘约定 out.log 所有权并更新测试; 关闭时有限刷盘 | `[推断]` |
| R7 | 响应体截断语义与前端 | 1 MiB 预算可能截断合法大目录; 现有前端只认 `truncated` 布尔; `hitLimit` 未显示; `JSON.stringify` 与 `gzipSync` 仍可能阻塞 | 在序列化前按条目估算/累计字节; 截断原因字段与 UI 提示; 考虑异步 gzip 或限制压缩响应; 基准校准阈值 | `[读码]` + `[推断]` |
| R8 | `idxNoteDir` 与异步遍历并发 | 浏览增量修改 Map 与异步查询遍历并发可能产生不一致或漏条目; 增量绕过扫描预算 | 统一预算函数; 用版本号/快照或 worker 单线程串行化更新与查询; 基准验证 | `[读码]` + `[推断]` |
| R9 | 索引格式/旧文件兼容 | 现有 `#fbsi2` 文本索引与 sidecar; 改变格式或 sidecar 字段需兼容旧版本, 否则启动误判无索引或反复重建 | 保持 `#fbsi2` 前缀与旧字段可读; 新增字段给默认值; 必要时升级前缀并触发一次重建 | `[读码]` |
| R10 | Q-04 日志脱敏与 Q-06 路由迁移的接口协调 | 结构化字段/入队位置若在 Q-04/Q-06 迁移前后变化, 可能重复实现或遗漏脱敏/审计 | 在第 3 步前与 Q-04/Q-06 成果对齐; 脱敏函数单一入口; 路由层只传 `rid/taskKey`, 日志模块统一处理 | `[文档]` + `[推断]` |
| R11 | `/api/stats` 自身开销与前端访问 | `statfsSync` 同步调用; 设置页新增轮询会增加请求与日志; 远程只读权限需正确处理 403 | `diskFree` 缓存/异步; 设置页按需刷新或低频轮询; 复用现有 `spFetch` 权限处理; 保持 401/405 测试 | `[读码]` + `[推断]` |
| R12 | 基准环境与可重复性 | 100 万文件生成耗时/磁盘占用大; 慢盘注入与真实 HDD 行为可能不同; 并发播放依赖 ffmpeg/浏览器环境 | 使用临时目录并清理; 记录环境与原始数据; 慢盘同时做注入与真实盘对照; 不把单次结果写成普遍承诺 | `[推断]` |
| R13 | 现有 `getSearchCfg` 每秒 `statSync` 与多处同步配置读取 | 虽非索引主体, 慢盘上每次热路径读取仍可能阻塞 | 本任务可评估降频/异步缓存; 不扩大范围前先记录证据, 由 lead 决定是否纳入 | `[读码]` |

## 6. 关键证据索引 (基线 a15d1c7)

- 搜索配置: `SEARCH_CFG_DEFAULT` (`server.js:3655-3665`), `normalizeSearchCfg` (`3678-3698`), `getSearchCfg` (`3713-3723`), `SEARCH_ENV` (`3800-3822`), `searchCfgEffective` (`3825-3828`).
- 索引状态与载入: `searchIdx` / `searchScan` (`3887-3906`), `readIdxSidecar` (`3937-3951`), `writeIdxSidecar` (`3957-3976`), `readIdxMeta` (`3983-4004`), `applyIdxMeta` (`4009-4021`), `loadSearchIdx` (`4023-4054`), `dropSearchIdxFiles` (`4058-4065`), `saveSearchIdx` (`4067-4084`), `ensureSearchIdxLoaded` (`4091-4100`), `idxNoteDir` (`4103-4122`), `startSearchScan` (`4129-4234`), `abortSearchScan` (`4243-4258`), `searchIdxFresh` (`4755-4768`), `searchIndexed` (`4782-4812`), `searchEntryFromIndex` (`4815-4839`), `indexStat` (`5877-5883`), `reindexSearch` (`5889-5898`), `deleteSearchIdx` (`5909-5916`).
- 启动与路由: 启动索引检查 (`13328-13385`), `/api/search` (`11893-11998`), `/api/searchcfg` GET (`11643-11696`), `/api/searchcfg` POST (`10963-11017`), `/api/config` 搜索状态 (`11393-11429`).
- 列表与缓存: `LIST_LIMIT` / `RECURSIVE_LIMIT` / `LIST_CACHE_*` (`443-499`), `listCache` 及函数 (`5371-5391`), `listSingle` (`5393-5454`), `listRecursive` (`5456-5521`), `/api/list` 缓存与响应 (`12000-12090`), `sendJson` (`9903-9947`), `markPhase` (`9895-9901`), `makeEntry` (`3572-3595`).
- 日志与审计: `LOG_DIR` / `LOG_FILES` (`345-358`), `DIAG_FILE` / `DIAG_MAX` / `diagRotate` / `diagWrite` (`590-624`), `log` / `diag` (`644-662`), `ADMIN_AUDIT_*` (`1967-1969`), `adminAudit` (`2302-2329`), `broadcastInvalidate` (`2588-2625`), `/api/admin/audit` 读取 (`2937-3014`), `/api/log` 读取 (`11806-11890`), 请求 finish 日志 (`13086-13116`), `tray-supervisor.ps1` 启动前 5MB 轮转 (`65-77`).
- 统计与消费: `noteReqStat` / `reqStatsSnapshot` (`9957-10000`), `/api/stats` (`11250-11286`), `cacheFreeBytes` (`1654-1660`), `tray-supervisor.ps1` `Health-ProbeOnce` (`209-333`), `test/statscheck.mjs`, `test/docacheck.mjs`, `test/exccheck.mjs`, `test/shutdowncheck.mjs`, `test/trayhealthcheck.mjs`.
- 前端: `spIdxHtml` (`public/index.html:9325-9378`), `spRenderSearch` 数值区 (`public/index.html:16125-16304`), `public/sp-util.js:767`; `hitLimit` / `limitUsed` 在 `public/` 零匹配.
- 依赖与测试约束: `package.json:1-25`, `server.js:1-39`, `src/config-store.js:16,38-50`, `src/session-store.js:15`, `src/cache-policy.js:19`, `src/task-registry.js:22`, `test/setcheck.mjs:3243-3260`, `test/dpcheck.mjs:797`, `test/runall.mjs` SUITES.
