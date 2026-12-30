# T-20261230-15 (M-05 + M-06 + M-07) 实施报告

任务编号: T-20261230-15
实施者: lead (原计划子代理派发, 因 API 429 配额改为 lead 直接实施)
完成时间: 2026-12-30
基线提交: 7a968ea (T12 完成)

## 1. 改动摘要

- M-05 src/thumb-service.js cacheStat:
  - 识别缩略图半成品 (CACHE_TMP_RE, `<40hex>.(jpg|webp).<pid>.<ts>.tmp`, 位于缓存根或 img/vid 桶) 并单列统计: 新增 `thumbTmpFiles/thumbTmpBytes/thumbTmpStaleFiles/thumbTmpStaleBytes`, 不混入 imgFiles/vidFiles 或既有 playTmp 口径 (tmpStaleFiles 仍只统计 playTmp, 既有断言保持).
  - stale 判据: 文件名 pid != process.pid 必 stale; 本进程 pid 但 mtime 超过 `THUMB_TMP_STALE_MS` (默认 10 分钟, 可经 deps.thumbTmpStaleMs 注入) 也计 stale, 阈值内视为可能正在写. stat 批改为同时取 size 与 mtimeMs (仍 24 并发有界).
  - server.js getThumbSvc deps 增加 CACHE_TMP_RE; test/thumbservice.mjs makeDeps 同步补齐.
- M-06/M-07 server.js:
  - 新增 `activeRawReads` 引用计数 Map 与 `activeReadKey/ isActiveRead / incActiveRead / decActiveRead` (path.resolve + Windows 小写归一); 注入 `createCachePolicy({ ..., isActiveRead })`.
  - `serveRaw`: 在真正建立读流前 incActiveRead(abs); stream close / stream error / res close 三处调用幂等 releaseRead (只释放一次, 计数不会泄漏或负数); 304/HEAD/0 字节/404/400 提前返回不计数.
  - `clearCache`: 新增 `keptActive`; `protectedFromClear(p, n)`: isActiveRead(p) 的文件跳过; 若 n 为 CACHE_META_RE 且对应缓存文件 isActiveRead 也跳过 (保护元数据); 若 n 为 CACHE_PLAY_TMP_RE 且 pid===process.pid 且 countActiveConversions()>0 (正在写入中的转封装半成品) 跳过; 被保护项不删, 不计入 removed/removedTmp/removedPlay/freed, 计入 keptActive; 返回值新增 keptActive 字段. 非活跃旧文件与原有行为一致.
- M-07 src/cache-policy.js:
  - createCachePolicy deps 新增可选 `isActiveRead` (非函数时默认 ()=>false, 既有调用/测试不传仍兼容).
  - `planTrim`: mtime 5 分钟保护之后新增 `if (isActiveRead(f.p)) { blocked++; continue; }` -- 活跃读流文件即使 mtime 很旧也不进 victims, 计入 blocked; 计划返回结构不变.
  - `applyTrim`: 删除每个 victim 前再查 `isActiveRead(f.p)`, 活跃则 skipped++ 跳过并继续下一个; 因此生成计划后文件才被打开也能挡住.
- 测试:
  - test/thumbservice.mjs: 新增 M-05 断言 (3 个缩略图半成品: 异 pid stale, 本进程旧文件 stale, 本进程新文件 active; 不计入 img/vid/files).
  - test/cachepolicy.mjs: make() 透传 isActiveRead; 新增 5b 节 9 条断言: planTrim 排除活跃旧文件 (blocked) 且关闭后可入候选; applyTrim 前复查跳过活跃 (skipped 1) 并继续删其它满足 need; 活跃项不足时 over=true; 真实临时目录 planTrim/applyTrim 活跃保护与关闭后删除.
  - test/activecache.mjs (新建): 自起隔离真实 server (临时 data/cache/logs/localappdata/media, 随机端口), roots 含 CACHE 指向临时缓存根, /file 经 serveRaw 读取 8MB play 缓存文件并暂停响应消费 (保持流打开):
    - HEAD /file 后 clear scope=play: 删除 HEAD 文件与不活跃文件 (removed=2), 活跃读文件保留;
    - 活跃读流期间再放一个不活跃旧文件并 clear: 只删该文件 (removed=1), 活跃文件保留;
    - 读完响应待 close 后再 clear: 删除此前活跃文件 (removed=1);
    - 校验 activeReads 不泄漏 (关闭后可删) 与 HEAD 不计数.
  - test/runall.mjs: 登记 activecache (base:false, 非 quick).

## 2. 口径

| 项 | 口径 |
| --- | --- |
| 缩略图半成品统计 | 新字段 thumbTmpFiles/Bytes/thumbTmpStaleFiles/Bytes; 异 pid 必 stale; 本进程 pid 且 mtime 超 10 分钟 (可注入) 也 stale; 不计入 files/bytes/img/vid |
| 活跃读流 | serveRaw 建立读流时 +1, stream close/error 与 res close 首次触发时 -1; 同一路径多次并发读按引用计数 |
| trim 保护 | planTrim 排除活跃项 (blocked++), applyTrim rm 前复查 (skipped++) ; 5 分钟 mtime 保护仍在 |
| clear 保护 | 活跃读文件及其 .meta 跳过; 本进程 pid 的 playTmp 且 convActive>0 跳过; 计入 keptActive; 其余照旧 |

## 3. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `src/cache-policy.js` / `src/thumb-service.js` / `test/activecache.mjs` / `test/runall.mjs` | exit 0 |
| `node test/thumbservice.mjs` | `thumbservice: 59 通过 / 0 失败` |
| `node test/cachepolicy.mjs` | `129 通过 / 0 失败` |
| `node test/activecache.mjs` | `activecache: 7 通过 / 0 失败` |
| `node test/runall.mjs --only=activecache` | `[ok] activecache 7 通过 / 0 失败`, selected=1 passed=1 |
| `node test/q06routes.mjs` | `1037 通过 / 0 失败` |
| `node test/trimplan.mjs` | `71 通过 / 0 失败` |
| `node test/admit.mjs` | `21 通过 / 0 失败` |
| `node test/playservice.mjs` | `playservice: 64 通过 / 0 失败` |
| `node test/cachecheck.mjs` | `cachecheck: 通过 100 条, 失败 0 条` |
| `node test/transcodecheck.mjs` (TC_PORT=8823) | `transcodecheck: 通过 144 条, 失败 0 条` |
| `node test/fwlint.mjs` | 1048 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` |

## 4. 残余风险

- 活跃读保护基于 serveRaw 的进程内引用计数与 path.resolve 归一; 若缓存路径与 serveRaw 传入路径在大小写/8.3 短名上不同 (本机测试未出现) 可能不命中; 跨进程无协调 (单进程架构).
- clearCache 跳过活跃项时响应仍 200 并如实少报 removed; 前端提示文案未改 (仍会显示清掉的数量, 保留项下次可清).
- M-06 对活跃转封装半成品的保护只覆盖当前进程 pid 且 convActive>0 的 playTmp; 其它进程/历史残留仍由清理路径删除 (原本就属垃圾).
- M-05 stale 判据用了文件名 pid + mtime 阈值, 若本进程一次缩略图生成超过 10 分钟会被误标 stale (极端慢盘/超大图, 仅统计展示用途, 不影响实际清理; 清理仍按 sweepCacheTmps 的 24 小时/启动规则).
- transcodecheck 未覆盖活跃读流期间 clear; 由 activecache 新套件覆盖.
- 未跑完整 --iso 全量门禁.

## 5. 证据强度

- [实测]: 上述全部命令输出; activecache 真实隔离实例对 /file 暂停读流期间 clearCache 跳过活跃文件的 7 条断言.
- [读码]: server.js activeRawReads/serveRaw/clearCache 改动, cache-policy.js planTrim/applyTrim 改动, thumb-service.js cacheStat 改动.
- [推断]: 残余风险中的路径归一差异与长生成耗时误标.
