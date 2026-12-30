# T-20261230-11 报告: D-02 索引 sidecar rootPaths 与 D-03 载入失败态/新鲜度

任务编号: T-20261230-11
负责人: w3-fix11
状态: 待独立验收 (review)
基线提交: da2dd89
执行时工作区 HEAD: c5d1072 (期间其他任务的并发提交 8749a4b / c5d1072 未改本任务文件; T10 提交后 server.js 已按更新后的 brief 释放)
提交状态: 未提交, 未 push

## 1. 改动摘要

修改文件范围为更新后的允许清单: src/search-service.js, server.js (仅旧索引无 sidecar 启动失败分支与必要注释), test/searchservice.mjs, test/searchidxasync.mjs, docs/work/T-20261230-11/. 未改 src/search-index.js, src/routes/* 或其他文件.

### 1.1 src/search-service.js

- D-02: `readIdxSidecar` 新增解析 `rootPaths`: `Array.isArray(j.rootPaths) ? j.rootPaths.map((x) => String(x)) : []`. 旧 sidecar 缺字段时回退 `[]`. `readIdxMeta` 原已透传 `side.rootPaths || []`, 由此恢复真实根路径. [读码]
- D-02: `loadSearchIdx` 为无 sidecar 的旧索引补写 sidecar 时, 显式传 `roots=null, rootPaths=null`, 不再可能把当前配置中的 `scanRootPaths` 冒充成旧索引身份. [读码]
- D-03: 状态对象 `S` 新增 `tried: false` 与内部字段 `triedEpoch: -1`. [读码]
- D-03: `ensureSearchIdxLoaded`:
  - `loaded` 为真直接返回 `S.idx`.
  - 仅当 `tried && triedEpoch === epoch` 时直接返回; 同一世代内失败后不重复读盘, 也不重复打日志. [读码]
  - 载入失败: 不置 `loaded=true`, 置 `tried=true, triedEpoch=epoch`, 记录"没有可用的 search.idx"日志.
  - 载入成功: `loaded=true, tried=false, triedEpoch=-1`.
  - 在途 epoch 变化分支保持在设置 tried 之前直接返回 `S.idx`, 不冒充成功. [读码]
  - 加 `triedEpoch` 的原因: server.js 切引擎路径 (applySearchCfgChange) 直接 `idx=空, loaded=false, epoch++`, 不改 tried. 若只存布尔 tried, 一次失败会阻止切回后的重新载入. 以 epoch 限定后, 世代变化自然允许重试. [读码]
- D-03: `loadSearchIdx` 成功载入时 `loaded=true, tried=false, triedEpoch=-1`.
- D-03: `startSearchScan` 收尾成功时 `loaded=true, tried=false, triedEpoch=-1`.
- D-03: `reindexSearch`, `deleteSearchIdx`, `abortSearchScan` 均置 `loaded=false, tried=false, triedEpoch=-1`; 三者同时递增 `epoch`, 旧世代 tried 不再生效.
- D-03: `searchIdxFresh`: 保留 `running` 分支 `return S.scan.savedAt > 0`; 保留 `files==0 -> false`; 将 `savedAt==0 -> true` 改为 `savedAt==0 -> false`; 其余顺序不变 (`!rootsCoveredByIndex() -> false`; `staleHours<=0 -> true`; 未超时 `true`). [读码]
- 模块头注释状态字段说明补充 tried flag. 新增注释描述 tried 的世代语义; 无历史长注释.

### 1.2 server.js

- D-03 补完 (lead 复核发现): 旧索引无 sidecar 的启动异步分支 (main 内, `else if (meta.files === null)`) 在 `loadSearchIdx()` 失败时原先执行 `sSt().loaded = true`, 把空 S.idx 伪装成已载入, 后续列目录可能写入残条目. 现改为:
  - 去掉 `sSt().loaded = true`.
  - 置 `sSt().tried = true` 且 `sSt().triedEpoch = epoch` (与 src/search-service.js 的 tried/triedEpoch 语义一致).
  - `if (!sSt().scan.running)` 时记录"旧索引读不出内容,开始后台重建"日志并调用 `startSearchScan()`.
- 保持 epoch 变化放弃逻辑 (`if (epoch !== sSt().epoch) return`), 启动重建行为与其它分支不变. 同步更新该段注释, 不再写"失败保持旧行为置 loaded". [读码]

### 1.3 test/searchservice.mjs

基线 97 通过 / 0 失败, 修复后 116 通过 / 0 失败.

受 bug 影响的旧断言更新:
- `readIdxMeta` 期望由 `rootPaths.length === 0` 改为 `rootPaths === ['X:\\Media']`.
- 无索引 `ensureSearchIdxLoaded` 期望由 `loaded=true` 改为 `loaded=false && tried=true && triedEpoch===epoch && loadCalls===1`, 并保留失败日志断言.
- `searchIdxFresh` 的 `files>0, savedAt=0` 期望由 `true` 改为 `false`.

新增覆盖:
- 初始状态 `tried=false, triedEpoch=-1`.
- `readIdxSidecar` 返回含 rootPaths; 旧 sidecar (无 rootPaths) 回退 `[]` 且 files/roots/scanMs 照读.
- `writeIdxSidecar()` 无参读取 scan 当前字段时写出 `rootPaths: ['P1']`; `applyIdxMeta` 恢复 `scanRootPaths`.
- `loadSearchIdx` 直接成功时 `tried` 复位.
- 8a: 模拟 server.js 切引擎的 `idx=Map(), loaded=false, epoch++` 后, 旧 tried 不阻止重新载入.
- 8b: 载入失败后再次 ensure 不重复读盘/打日志; `idxNoteDir` 不写入; `searchIndexed` 返回空且不产生残条目; 随后 `loadSearchIdx` 成功可恢复. 另起实例验证 `startSearchScan` 收尾成功, `deleteSearchIdx`, `reindexSearch`, `abortSearchScan` 各自复位 loaded/tried, 且 delete 后 ensure 会重试一次, abort 后搜索可按盘上索引恢复.
- D-02 路径往返: `writeIdxSidecar` -> `readIdxMeta` 读回真实媒体根 -> `applyIdxMeta` 恢复 `scanRootPaths` -> `rootsCoveredByIndex` 为 true; 同名根换不同路径为 false; 不同显示名同路径为 true (按路径不按名).
- 扫描完成/重建完成/删除/中止断言补充 tried 复位.

### 1.4 test/searchidxasync.mjs

基线 104 通过 / 0 失败, 修复后 146 通过 / 0 失败 (新增 42 条, 既有 104 条不变).

新增真实 server 集成场景:
- 9: D-02 根路径往返与重启覆盖. 9a 首次扫描写出 sidecar, 校验 `roots=['media']`, `rootPaths=[mediaA]`. 9b 原路径重启, 只信任 sidecar (`indexLoaded=false, indexed=1`), 不启动后台扫描, 搜索触发惰性载入后命中旧根文件. 9c 保持显示名 `media` 不变, 把 `folders.json` 路径改成 `mediaB` 后重启; 由恢复的 `rootPaths` 判定不覆盖并启动重建, 搜索命中 mediaB 文件, 旧 mediaA 文件返回空, sidecar rootPaths 更新为 mediaB.
- 10: D-03 真实服务载入失败流程. 构造仅含 `#fbsi2` 头且 sidecar 记 files=3 的索引; 启动只信 sidecar (`indexLoaded=false, indexed=3`), 搜索触发按需载入失败, 返回空且 `indexLoaded=false`, 日志出现"没有可用的 search.idx"; 列目录触发 `idxNoteDir` 后再次搜索仍为空; POST reindex 后重建完成并命中真实文件, 新 sidecar 保留真实 rootPaths; 优雅退出码 0.
- 11: D-03 server.js 旧索引无 sidecar 启动失败分支. 构造只有 `#fbsi2` 头且无 sidecar 的旧索引, 并放置 16000 个填充文件让启动重建持续一段时间. 启动后旧索引读取失败并启动重建; 在重建运行中观测到 `indexLoaded=false`, 日志含"旧索引读不出内容"; 列目录后搜索 marker 文件返回空 (idxNoteDir 未写入残条目); 扫描进行中状态仍为 scanning=true/indexLoaded=false; 启动重建完成后 loaded=true 且 marker 可搜; 显式 reindex 后再次完成并可搜; 退出码 0. 连续 3 次运行均 146 通过 / 0 失败, 耗时约 15.4s 至 15.5s.

## 2. sidecar 字段与状态迁移表

### 2.1 sidecar (search.idx.meta) 字段

| 字段 | 写出 | 读取 | 缺字段回退 | 消费点 | 证据 |
| --- | --- | --- | --- | --- | --- |
| bytes / mtime | writeIdxSidecar 取 search.idx 的 stat | readIdxSidecar 校验后返回 | 校验失败返回 null | readIdxMeta 入口 | [读码] |
| files / dirs / limit / hit / scanMs | 默认取 S.scan 当前值, 或显式参数 | Number/boolean 归一 | 0/false | readIdxMeta, applyIdxMeta | [读码] |
| roots | 扫描完成时写 S.scan.scanRoots; 旧索引补写显式 null | 数组 map String | [] | scanRoots 显示名兜底 | [读码] |
| rootPaths | 扫描完成时写 S.scan.scanRootPaths; 旧索引补写显式 null | 新增: 数组 map String | [] | readIdxMeta -> applyIdxMeta -> scanRootPaths -> rootsCoveredByIndex | [读码] + [实测] |

### 2.2 索引状态迁移 (loaded / tried / triedEpoch)

| 事件 | loaded | tried | triedEpoch | 说明 |
| --- | --- | --- | --- | --- |
| 初始 | false | false | -1 | 状态对象初值 |
| ensure 首次成功 (经 loadSearchIdx) | true | false | -1 | 载入 S.idx, done/savedAt/files 更新 |
| ensure 失败且 epoch 未变 | false | true | = epoch | 不置 loaded, 记日志 |
| ensure 时 epoch 已变 (在途被接管) | 不变 | 不变 | 不变 | 直接返回 idx |
| ensure 时同世代且 tried | false (通常) | true | = epoch | 直接返回 idx, 不读盘/不日志 |
| ensure 时 tried 但 epoch 已变 | 不变 | 不变 | 旧值 | 条件不命中, 允许重试 (覆盖 server.js 切引擎) |
| loadSearchIdx 直接成功 | true | false | -1 | 成功路径统一复位 |
| startSearchScan 收尾成功 | true | false | -1 | 刚扫出的内存表即真相 |
| reindexSearch | false | false | -1 | 同时 epoch++, startSearchScan |
| deleteSearchIdx | false | false | -1 | 同时 epoch++ |
| abortSearchScan | false | false | -1 | 同时 epoch++, 回读盘上 meta |
| server.js 旧索引无 sidecar 启动载入失败 | 不变 (false) | true | = epoch | 不再置 loaded; 空闲则 log + startSearchScan; 扫描收尾/abort 会复位 |

## 3. 复现与断言

### 3.1 D-02 复现

基线行为: `writeIdxSidecar` 写入 rootPaths, 但 `readIdxSidecar` 返回对象无 rootPaths, `readIdxMeta` 的 `side.rootPaths || []` 恒为空, 重启后 `applyIdxMeta` 把 `scanRootPaths` 置空, `rootsCoveredByIndex` 退回显示名比较. [读码]

复现断言 (已落盘 test/searchservice.mjs / test/searchidxasync.mjs):
- 旧断言根路径长度为 0 改为读取回 `X:\Media`, 直接钉住读取字段.
- 旧 sidecar 无 rootPaths -> 回退 `[]`, 保证向后兼容.
- sidecar 往返 -> readIdxMeta -> applyIdxMeta 恢复 scanRootPaths.
- 同名根不同路径 -> rootsCoveredByIndex false; 不同名同路径 -> true.
- 真实 server 重启三阶段 (9a/9b/9c) 证明 rootPaths 持久化, 惰性载入和跨重启覆盖判定生效.

### 3.2 D-03 复现

基线行为: 无索引时 ensure 置 `loaded=true`; 后续 `idxNoteDir` 把目录条目写入空 S.idx 形成残索引; `searchIdxFresh` 在 files>0 且 savedAt=0 时返回 true. [读码]

复现断言:
- 无索引 ensure 后 `loaded=false && tried=true`, 日志记录失败.
- 失败后再次 ensure 不重复读盘/打日志.
- 失败后 idxNoteDir 与搜索不写入条目, 搜索返回空.
- 真实 server 场景 10: 载入失败的搜索返回空且 loaded 保持 false, 列目录后仍为空, reindex 后恢复.
- 真实 server 场景 11: 旧索引无 sidecar 启动失败后, 重建运行中 loaded 保持 false, 列目录/搜索不产生残条目; 重建完成或显式 reindex 后可恢复.
- `files>0, savedAt=0` 的新鲜度返回 false; 保留 running/files=0/根不覆盖/staleHours<=0/未超时语义.
- 8a/8b 覆盖 tried 不卡死重试与重建: epoch 变化, 扫描完成, reindex, delete, abort 后均可恢复或重试.

## 4. 测试真实输出

执行环境: Windows, 仓库 E:\LanShelf, 2026-12-30 (本地时间).

```text
> node --check src/search-service.js
exit 0

> node --check server.js
exit 0

> node test/searchservice.mjs
searchservice: 116 通过 / 0 失败
exit 0

> node test/searchidxasync.mjs
searchidxasync: 146 通过 / 0 失败
exit 0

> node test/q06routes.mjs
  OK  mainRouteTable 分派注入搜索连续失败计数与 searchLast setter
1037 通过 / 0 失败
exit 0

> npm run check:doc
================================================================
[ok] commentlint 违规 0 处 (基线 0)
[ok] fwlint      1034 文件, 零全角
[ok] versionlint 完成
[ok] themelint   完成
[ok] partlint    完成
[ok] changeloglint完成
================================================================
COUNTS selected=6 passed=6 failed=0 skipped=0
SUMMARY 6/6 通过, 总耗时 4.9s
exit 0

> npm test
档位      quick
套件      bomlint > commentlint > fwlint > versionlint > themelint > partlint > changeloglint > runallscore > q09modules > packageguard
[ok] runallscore 71 通过 / 0 失败
[ok] q09modules  49 项, 失败 0 项
[ok] packageguard54 通过 / 0 失败
COUNTS selected=10 passed=10 failed=0 skipped=0
SUMMARY 10/10 通过, 总耗时 5.8s
exit 0
```

说明:
- `npm test` 按 package.json 对应 `node test/runall.mjs --tier=quick`, 选中 10 支静态/快速套件, 全部通过. 完整隔离全量 `npm run check:iso` 不在本任务要求的命令清单内, 未在本轮执行. [实测]
- `q06routes` 本次实测为 1037 通过 / 0 失败 (T10 已改该测试, 断言数较上一轮 1012 增加); 本任务未修改 test/q06routes.mjs. [实测]
- `npm test` 中 partlint 输出一条 `[WARN] parts.json.counts` 与 `public/index.html` 实际函数数不一致 (home 90 / set 353 / both 318, 记录值 352/316); 该警告不影响退出码, 且本任务未改 `public/index.html` 或 `parts.json`, 属工作区既有警告, 未在本次范围处理. [读码] + [推断]
- `git status --short` 在工作期间只显示本任务四个修改文件 (src/search-service.js, server.js, test/searchservice.mjs, test/searchidxasync.mjs) 及未跟踪的 docs/work/T-20261230-11; 其他任务的并发提交 (8749a4b / c5d1072) 未涉及本任务文件. 本任务未执行 git commit/push. [实测]

## 5. 残余风险

1. 已修复 (T-20261230-11 复核补完): server.js 旧索引无 sidecar 的启动异步分支在加载失败时不再置 `sSt().loaded = true`, 改为记录 `tried=true, triedEpoch=epoch` 后按原逻辑记录日志并启动后台重建; 注释同步更新. 真实 server 场景 11 实测: 16000 个填充文件使重建持续运行, 重建中 `indexLoaded=false`, 列目录后搜索 marker 返回空, 重建完成与显式 reindex 后均可搜; 连续 3 次 146 通过 / 0 失败. [实测]
2. tried 的世代语义覆盖 server.js 切引擎路径 (epoch++ 且 loaded=false); 若未来新增绕过服务直接重置 loaded/idx 且不递增 epoch 的调用点, 需要同步复位 tried/triedEpoch. [推断]
3. 旧 sidecar 缺少 rootPaths 时仍退回显示名比较, 这是任务要求的向后兼容; 同名不同路径的旧 sidecar 仍可能误判覆盖, 直到下一次扫描写出 rootPaths. [读码]
4. `searchIdxFresh` 对 `savedAt=0` 改为 false 后, 内存中 files>0 但 savedAt 丢失的状态会触发重建, 属预期收紧; 现有测试与真实场景未观察到额外重建. [实测]
5. 本轮未运行完整 21 分钟级隔离全量门禁; 已运行任务包列出的全部命令. [实测]

## 6. 证据强度

- [实测] `node --check src/search-service.js`, `node --check server.js`, `test/searchservice.mjs` (116/0), `test/searchidxasync.mjs` (146/0, 连续 3 次), `test/q06routes.mjs` (1037/0), `npm run check:doc` (6/6, fwlint 1034 文件零全角), `npm test` (10/10).
- [实测] 真实 server 9a/9b/9c, 场景 10 与场景 11 的 sidecar 读写, 重启惰性载入, 同名换路径重建, 载入失败不写残索引, 旧索引无 sidecar 启动失败保持 unloaded, 启动重建/reindex 恢复断言.
- [读码] src/search-service.js 全部改动点; server.js 中 sSt().loaded/idx/epoch/tried 的直接写入点 (切引擎与旧索引启动分支); readIdxMeta/applyIdxMeta/rootsCoveredByIndex/searchIdxFresh 调用链.
- [推断] 基线源码下新断言必然失败 (由当前 diff 与断言内容直接对应; server.js 旧分支置 loaded=true 会直接使场景 11 的 indexLoaded=false 断言失败); partlint 警告与本任务无关.
