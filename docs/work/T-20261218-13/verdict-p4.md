# Q-10 P4 独立复验结论 (T-20261218-13, 第二轮)

复验时间: 2026-12-20 10:04-10:15 +08:00

复验角色: 独立复验人

范围与基线: HEAD `a2318b3` + 当前工作区全部未提交 P4 修订. 重点核对修订后的 `server.js`, `src/search-index.js`, `test/searchidxasync.mjs`, `tools/dev/bench-capacity.mjs`, 两份基准 JSON, `docs/work/T-20261218-13/report.md` 第 12/12.1 节, `status.md`, `docs/ops/CAPACITY.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261218-03/current-summary.md` 与 `gate-full-2026-12-20k.log`.

## 结论

**accepted with notes (接受, 带附注)**. 对应治理状态 `[PASS]`, 附注不阻塞 C4 提交.

首轮 verdict 的三个缺陷 D1-D3 已修复并通过独立复验: D1 启动旧索引载入期间 deleteidx 不再被撤销; D2 跨世代单飞 Promise 不再复用, 切引擎回切后可正常载入; D3 保存提交改为同步 rename, 提交点 abort 不再覆盖旧索引, 服务端 rename 后的 sidecar 写入也处于同一微任务链内, 无外部世代变化插入窗口. A1-A5 已落实, A6 主要记录已同步但仍有一些陈旧表述需收尾. 修订后 `test/searchidxasync.mjs` 本机独立运行 84/0, `gate-full-2026-12-20k.log` 全绿且与 report 12.1 一致.

## 独立核验证据

### 1. 实跑修订测试

`node test/searchidxasync.mjs` `[实测]`: 84 通过 / 0 失败, 耗时 6.1s, exit 0. 新增断言均实际执行并通过:
- parse abort: 30000 行输入在 `yieldMs:1` 下 shouldAbort 生效 (`aborted:true, ok:false`).
- 心跳: parse/save/load/searchIndexMap 四项均断言 `beats>=1 && maxGap<500`.
- D3 提交点: `shouldAbort` 恒真时 `renameSync` 调用 0 次, 旧 `OLD-INDEX` 保留且 tmp 清理; 成功路径同步 rename 调用 1 次并写出 `#fbsi2`.
- 第 6 节 D1: 500k 行无 sidecar 旧索引, up 后 deleteidx 200; 2s 后 `indexed:0, scanning:false, indexLoaded:false`, 盘上无 search.idx, 日志无 `旧索引读不出内容`/`开始后台重建`, 进程正常退出.
- 第 7 节 D2: 500k 行+有效 sidecar, 懒载入中切 everything 再切回 index; 再次搜索命中真实文件, `indexLoaded:true, indexed:N`, 日志含 `已载入` 且无 `没有可用的 search.idx`, 进程正常退出.

### 2. 复验人独立重现旧缺陷场景 (针对修订后代码)

以下均为内联 Node 脚本 + 系统临时目录, 运行后清理, 未在仓库落盘脚本或数据. 证据强度 `[实测]`.

- D1 场景: 预置 800000 行旧索引 (29488897 字节, 无 sidecar, engine=index). 监听后 561ms 发起 deleteidx (564ms 返回), 响应 200 `{removed:1,freed:29488897,indexBytes:0}`. 等待 1.5s 后 `/api/searchcfg` 为 `indexed:0,dirs:0,scanning:false,indexLoaded:false,scanError:""`, `search.idx` 不存在, 日志只有 "旁边还没有 search.idx.meta" 与 "搜索索引已删除", 无重建日志, 开始后台扫描次数 0. 与首轮同场景的 `indexed:1` 且重建相反, D1 已修复.
- D2 场景: 预置 1500000 行索引 (53.3MB) 与匹配 sidecar, engine=index, `LANSHELF_IDX_YIELD_MS=1`; 先确认 `indexed:1500000,indexLoaded:false,scanning:false`. 搜索触发懒载入后 8ms 开始操作, 31ms 切 everything, 34ms 切回 index, 紧接着发起第二个搜索并创建对应的真实文件. 结果: 第二个搜索 200 命中 `old_1499998.txt` (`total:1`), 最终 `indexed:1500000,indexLoaded:true,scanning:false,engine:index`, 日志出现 `已载入 1500000 个文件 ... (53.3 MB)` 与 `按需载入 ... 用时 1300 ms`, 无 `没有可用的 search.idx` 跳过日志. 与首轮同场景的 `indexLoaded:true` 但永久跳过载入相反, D2 已修复.
- D3 场景: 审阅与测试确认提交路径改为同步 rename; 运行测试第 2 节确认提交点 abort 不调用 rename 且保留旧文件. 另做并发保存探针 (见附注 N1), 那是不同调用重叠使用同一 tmp 路径的剩余风险, 不属于原 D3 的 await rename 窗口.

### 3. D1-D3 修复代码核对

- D1 `[读码]`: `server.js` 启动旧索引无 sidecar 的异步自执行块在 await 前捕获 `const epoch = searchIdxEpoch`, `await loadSearchIdx()` 后第一句为 `if (epoch !== searchIdxEpoch) return;`, 不再置 `searchIdxLoaded` 或调用 `startSearchScan()`. `deleteSearchIdx`/`reindexSearch`/`abortSearchScan`/切 Everything/扫描收尾均递增 `searchIdxEpoch`, 所以载入期间被删除会命中 epoch 变化并静默退出; 未被接管的真实损坏仍走原 "置 loaded 并重建" 逻辑. D1 关闭.
- D2 `[读码]`: 新增 `searchIdxLoadEpoch = -1`; `loadSearchIdx()` 仅当 `searchIdxLoadPromise && searchIdxLoadEpoch === epoch` 时复用旧 Promise, 否则启动新 run 并覆盖单飞记录; `finally` 只在 `searchIdxLoadPromise === run` 时清空 promise 与 epoch, 旧 run 完成不会清掉新 run. `ensureSearchIdxLoaded` 仍捕获调用时 epoch, await 后 epoch 变化直接返回当前 `searchIdx`; 当前世代的新调用会获得新 run 的结果, 不再把旧世代失败误当没有索引. D2 关闭.
- D3 `[读码]`: `src/search-index.js` `saveIndexFile` 最终提交为 `if (shouldAbort()) ...` 后立即同步 `renameSync(tmpFile, file)` (默认 `fs.renameSync`, 可注入), 检查与覆盖之间无 await, 其他事件无法在 JS 单线程内插入. abort/异常仍关闭句柄并 `cleanTmp`, 不改旧文件. 服务端 `saveSearchIdx` 在 `await saveIndexFile` 返回 ok 后只做 `statSync(SEARCH_IDX_FILE)`, `writeIdxSidecar()` 与 return, 其间无 await; `writeIdxSidecar` 内部调用的 `writeFileAtomic` 也是同步 writeFileSync+renameSync. 从 renameSync 完成到 sidecar 写入及 `startSearchScan` 收尾都在同一轮微任务排空中完成, HTTP 请求/定时器/其它 I/O 回调不能在其间改变世代, **因此原 D3 所述 "saveIndexFile 返回后写陈旧 sidecar" 的外部窗口已关闭**. D3 关闭. 残留的同路径并发保存风险见 N1.

### 4. Gate k 日志与 report 12.1 核对

`[实测]` 以 PowerShell `-Encoding Unicode` 读取 UTF-16LE `docs/work/T-20261218-08/gate-full-2026-12-20k.log`:
- 文件创建时间 09:41:59, 最后写入 10:03:19; 开头 `回归开始 2026/12/20 09:41:59`.
- quick-static ok 5.0s (COUNTS 9/9), doc ok 4.4s (6/6), package-smoke ok 17.7s (packagesmoke 46/0), iso-full ok 1253.2s, `COUNTS selected=88 passed=87 failed=0 skipped=1`, 唯一 skip 为 p1check 无 `LS_PASS`, `[gate] done failed=0`.
- iso-full 内 capcheck 123/0 (55.5s), packagesmoke 46/0 (17.3s), q10ui 13/0 (1.8s), logqueue 101/0 (6.8s), searchidxasync 84/0 (6.1s).
- report 12.1 第 3 轮 k 所列启动/结束时间, 各套件结果, 1253.2s, 87/88, skip 1, done failed=0 均与日志一致. 仅 "耗时 20m52s" 是 iso-full SUMMARY 的耗时, 整轮从创建到结束实际约 21m20s (quick/doc/package 在其之前), 属表述精度问题, 见 N2.

### 5. 基准脚本与 JSON 核对

`[读码 + 数据核对]` `tools/dev/bench-capacity.mjs` 修订有效:
- 播放: 在发起 `POST /api/play/start` 前取 `performance.now()` 起点, 每个播放 Promise 独立轮询 `/api/play/status`, `readyMs` 为起点到首次看到 ready 的墙钟耗时, 与并发请求循环并行, 不再等循环结束才开始计时; `startMs` 仍为 start POST 本身耗时 (报告/CAPACITY 已明确标注).
- 并发: 每轮按 `CONCURRENT` 生成批次并轮换 4 条路径, 循环只由 `scanning===false` 或超时/安全上限终止, 不再有 `CONCURRENT*50` 提前截断. 两份 JSON 的 `reindexScan.waitMs` 均为 1, `scanRunningObserved == rounds`, 表明并发覆盖直到扫描结束.
- 100k JSON: scanMs 2288, indexed 100000, dirs 65, indexBytes 4701303; 大目录 p50/p95 1.7/7.4ms, 子目录 108.1/120.9ms, 搜索 37.1/39.4ms; RSS 134.38/141.95/162.66MB (statsBefore/statsAfter/statsFinal); eventLoop statsAfter p50/p95/p99/max 10.02/14.76/37.88/268.96ms; 并发 65 轮 260 请求 0 失败 p50/p95/max 2/6.2/220.1ms; 播放 startStatus 200 x2, startMs 56.9/143.9, readyMs 266/353; reindexScan scanMs 2393, indexed 100002. 与 report 第 12 节修订条及 CAPACITY 表一致.
- 1M JSON: scanMs 26564, indexed 1000000, dirs 129, indexBytes 47221311; 大目录 1.7/10.1ms, 子目录 734/734.5ms, 搜索 37.7/40.1ms; RSS 325.6/330.87/317.55MB (statsBefore/statsAfter/statsFinal); eventLoop statsAfter 10.02/13.34/20.22/341.31ms; 并发 728 轮 2912 请求 0 失败 p50/p95/max 1.8/3.1/233ms; 播放 startStatus 200 x2, startMs 95.8/93.3, readyMs 414/310; reindexScan scanMs 26438, indexed 1000002; rssBudgetOverride warnMB "2048"/actionMB "4096". 与 report 修订条, CAPACITY 表及 12.1 一致.
- A3 表述: report 与 CAPACITY 已改为 "使用 --rsswarn=2048 --rssaction=4096 避开默认 384MB warn 附近软阈值降级; 采样 RSS 低于默认 384/512MB; 默认阈值下峰值是否触发 action 未经实测; q10rss 覆盖低阈值 action 路径; 真实 512MB 注入未做". 与 JSON 一致, 原夸大表述已收敛.
- A5: `searchIndexMap` limit 改为 `Number.isFinite && >=0 ? floor : 100`, `limit===0` 直接返回空; `readdir` 失败分支为 `catch { continue; }`, 不再增加 `dirsDone`. 编译与测试通过.

## 仍然存在的附注与建议

### N1 - 修复后的 `saveIndexFile` 仍不支持同一目标文件的并发调用 (低风险加固项, 未在真实 server 路径复现)

- 定位: `src/search-index.js` `saveIndexFile` 默认/服务端显式使用固定 `tmpFile = file + '.tmp'`, 无跨调用互斥或每任务唯一 tmp 名; `server.js` `saveSearchIdx` 固定传 `SEARCH_IDX_FILE + '.tmp'`.
- 独立探针 `[实测]`: 对同一目标文件并发调用两次 `saveIndexFile` (各 8000 条不同 Map, 同一 tmp 路径, `yieldMs:1`): `ra` 返回 `{ok:true,bytes:277787,entries:8000}`, `rb` 返回 `{ok:false,error:{code:"ENOENT",syscall:"rename"}}`; 最终盘上内容为 `rb` 的 8000 条 `b/` 键而非 `ra` 的 `a/` 键, tmp 不存在. 说明固定 tmp 名在调用重叠时会互相 unlink/rename, 返回值与最终内容可错配.
- 服务端可达性 `[读码 + 推断]`: 正常扫描串行, `deleteSearchIdx` 在 running 时拒绝, 当前测试未复现 server 级重叠保存. 仅当旧扫描保存挂起时 `reindexSearch` 启动新扫描, 且新扫描在旧保存下一次检查 `shouldAbort` 之前完成并进入 `saveIndexFile`, 才可能使用同一 tmp 路径; 在慢盘或极小共享根下属于低概率残余风险. 建议后续给每次保存分配唯一 tmp (含世代/随机后缀), 或对 `saveSearchIdx` 做互斥/所有权, 从根本上去掉共享 tmp; 至少将该场景列入慢盘测试. 该附注不否定原 D3 已修复.

### N2 - 文档仍有陈旧正文, 需收尾同步 (A6 部分完成)

- `status.md` 第 12 行仍保留首轮旧数字与旧表述: 100k "scanMs 2255/p95 15.18", 1M "scanMs 26938/RSS 373.6/搜索 p50 40.2/reindex 期间 800 并发/2 路 ffmpeg ready ~155ms", "test/searchidxasync 67/0/fwlint 683"; 与本轮 report 12.1 和 JSON 不符. 同文件 line 13 仍写 "修订后需再次复验", line 14 下一步仍为 "P4 独立复验与提交 C4"; 建议按本 verdict 结果更新状态, 删除或改写旧数字段, 避免旧值被当作当前基线.
- `report.md` 第 12 节正文仍有未随修订更新的旧句: line 144 写 `fsp.rename` 覆盖目标 (现为同步 `renameSync`); line 147/151 只提 `searchIdxLoadPromise` 单飞, 未在正文摘要体现 `searchIdxLoadEpoch`; line 155 启动旧索引描述未体现 epoch 复核; line 163 基准描述仍写 "4 并发" 而非通用的 `CONCURRENT` 轮换与并行轮询; line 165 "实测" 仍写初版 `67/0`/`fwlint 683`; line 182 仍写旧索引启动路径 "覆盖有限", 而下方修订条与 12.1 已给出 500k 行 D1 回归. line 197 仍写 "结论待其落盘"; 收尾后应改成最终结论或明确以本 verdict 为准.
- `report.md` line 172/189 的 "耗时 20m52s" 只是 iso-full 子阶段 SUMMARY; 从 gate k 创建到最后写入约 21m20s. 建议写 "iso-full 20m52s (整轮约21m20s)".
- `docs/current/ARCHITECTURE.md` line 46 仍写 `saveIndexFile ... fsp.rename` 覆盖, 同文件 line 137 修订段与 `CONFLICTS.md` C-32 的 "续 P4" 段已写同步 rename 与 `searchIdxLoadEpoch`; `current-summary.md` 第 12 行仍是 P4 尚未提交时的 "fwlint 683" 快照. 这些是文档内部新旧表述并存, 建议后续任务包收口时统一.

### N3 - 仍未覆盖的容量与验收范围 (与首轮一致, 如实保留)

- 慢盘/网络盘未模拟; 真实 512MB 内存注入未做 (q10rss 只以 warn=1/action=2 验证 listCache action 路径与 search/stats 可用, 未断言扫描中途 rssActionAborts, 未覆盖保存/载入高 RSS); 长时多路解码/转码未做 (2 路 0.3s testsrc remux); `listSingle` 单目录同步 readdir 仍是热点 (1M 7813 文件 734ms, 100k 1563 文件 108ms); 搜索仍 O(n) 全表 (~38ms/1M); loadIndexFile 仍整读后解析, 峰值内存未采样; Q-10 E5 整体独立验收未出具, C-32 仍 open. 这些不阻塞 P4 accepted with notes, 但不能写成 Q-10 整体完成.
- 术语小注: 基准表列名 "载入后" 对应的是首扫完成后的 `statsBefore` 之后的 `statsAfter`, 不是从磁盘惰性载入后的独立阶段; JSON 字段和采样顺序清楚, 不影响数值核对.

## 文件改动声明

本轮复验只更新 `docs/work/T-20261218-13/verdict-p4.md` 这一个文件; 未修改产品代码, 测试, 其它文档; 未执行 `git add`, `git commit`, `git push`; 未删除他人文件. 临时复现脚本均在系统临时目录运行并已清理. 写后运行 `node test/fwlint.mjs` 复核.

写后 lint: `node test/fwlint.mjs` -> 684 文件, 零全角, exit 0.
