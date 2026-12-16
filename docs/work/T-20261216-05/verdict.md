# T-20261216-05 独立验收结论

结论: [PASS] 接受

复核人: verifier-07

复核时间: 2026-12-16 03:47 至 04:12 +08:00 (含 D1 恢复后的二次只读复核)

复核对象: T-20261216-05 cache-policy 模块边界提取 (工作目录 E:\LanShelf, HEAD 31a868ac8de8fe072814944dac3ad7edd1f47d76, 未暂存, 未提交).

## 1. 结论摘要

- 产品实现通过验收: `src/cache-policy.js` 独立性, 七个策略函数与常量迁出的完整性, `server.js` 薄转发与创建时机, 逐条行为等价性, 测试适配, 文档追加, 快照哈希, 以及所有要求的回归命令均实测通过. 无产品缺陷, 无需修改任何产品代码, 测试或契约.
- 首轮结论为 [RETURN] 退回, 唯一阻断项 D1 是复核者 verifier-07 自身探针漏设 `LANSHELF_LOG_DIR` 造成的真实 `logs/admin-audit.log` 追加 2 行 (18212 -> 18456 字节), 不是产品交付物缺陷.
- 管理者已就 D1 作出处置并恢复: 仅截去末尾 244 字节 (即复核者记录的那 2 行追加), 并把 mtime 设回事件前值. 复核者二次只读复核确认: `logs/admin-audit.log` 当前 18212 字节, mtimeUtc 2026-12-15T18:06:59.1923279Z, SHA-256 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C, 与 verifier-06 在 T-20261216-04 验收中记录的事件前哈希完全一致, 末两行回到 18:06:59.190Z 与 18:06:59.193Z. 真实数据已恢复到事件前逐字节相同状态, D1 关闭.
- D3 已修: `test/cachepolicy.mjs` 顶层改为 `try { ... } finally { ... }`, 断言抛错也重试清理临时目录; 复核者复跑 103 通过 / 0 失败, 运行前后 `%TEMP%\lanshelf-cachepolicy-*` 均为空. 此前员工遗留的 `%TEMP%\lanshelf-cachepolicy-AsGQlb` 与 `%TEMP%\lanshelf-r0-head-14004` 已由管理者删除, 复核时已不存在.
- D2 (transcodecheck 第 9 节被 P1-1 单实例锁拒绝) 与 D4 (文档日期与计数观察) 转后续事项, 不在 T-20261216-05 范围, 不阻断.
- 真实 `config/` 与缓存未被改写. 运行中服务 PID 10724 与 16420 未被杀, 未被重启, 复核前后 PID 与启动时间不变.

## 2. 复核依据

- [读码] AGENTS.md, docs/current/README.md, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261216-05/brief.md, report.md, docs/work/T-20261216-04/manager-close.md 第 15 至 19 行; docs/work/T-20261216-04/verdict.md 第 141 行 (事件前 admin-audit.log SHA-256 记录); git status / git diff / git diff --cached.
- [读码] src/cache-policy.js 全文 (245 行); server.js 相对 backup/rollback-T-20261216-05/server.js 的全量 diff (git diff --no-index, 278 行); test/cachepolicy.mjs 全文 (首轮 333 行, D3 修复后 339 行, 复核者读过 1-73, 280-339 行并检索全文 103 处 ok( 调用与顶层 try/finally 结构); test/trimplan.mjs, test/admit.mjs, test/p0fix.mjs, test/runall.mjs, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md 相对各自快照的 diff; backup/rollback-T-20261216-05/MANIFEST.json 与 7 份快照的字节数与 SHA-256.
- [实测] 首轮命令在 2026-12-16 03:47 至 04:08 +08:00 实际执行; D1 恢复后的二次复核在 04:09 至 04:12 +08:00 执行. 独立探针放在系统临时目录 `%TEMP%\v07-probe-20261216` 与 `%TEMP%\v07_rc_logs`, 结束后已删除. 探针启动的子进程全部结束, 仅剩原有 PID 10724 与 16420.

## 3. 验收标准逐项核对

### 3.1 模块独立性与完整性 (标准 1) [读码] + [实测]

- src/cache-policy.js 只有 1 处 require: `require('fs/promises')` (内置); 无相对路径 require, 无 process / global / globalThis / eval / new Function.
- 七个函数 `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与常量 `CAP_MODES`, `DEFAULT_CAP_MODE`, `DEFAULT_CAP_CEIL_GB`, `DEFAULT_CAP_RATIO`, `DEFAULT_CAP_FIXED_GB`, `CAP_FLOOR_GB`, `CAP_CEIL_MIN_GB`, `CAP_CEIL_MAX_GB`, `CAP_RATIO_MIN`, `CAP_RATIO_MAX`, `GB`, `DEFAULT_PLAY_RE` 全部在模块内定义并导出; 模块同时导出 `createCachePolicy`.
- 工厂内绑定: `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log`, `invalidateCacheStat` 取自注入对象并做函数类型校验 (缺失抛 TypeError); `fsp = d.fsp || require('fs/promises')`; `PLAY_CACHE_MAX = Number.isFinite(Number(d.playCacheMax)) ? Number(d.playCacheMax) : 0`; `fmtBytes = d.fmtBytes 或 defaultFmtBytes` (defaultFmtBytes 与 server.js 的 fmtBytes 文本逐字一致); `CACHE_PLAY_RE = d.playRe || DEFAULT_PLAY_RE`; `DEFAULT_PLAY_RE = /^[0-9a-f]{40}\.mp4$/` 与 server.js 的 CACHE_PLAY_RE 同值. 模块内引用名 `PLAY_CACHE_MAX`, `CACHE_PLAY_RE`, `fsp`, `fmtBytes`, `log`, `invalidateCacheStat`, `eachCacheFile` 全部有绑定, 无未定义引用, 无重复声明, 无 `PLAY_FILE_RE` 残留.
- 静态自由标识符扫描: 模块工厂体内除参数, 局部声明, 注入名与 JS 内建外无其他自由变量.
- server.js 顶部第 37 行 require 并解构 11 个常量; 第 4930 行 `createCachePolicy({...})` 注入 `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log: (...a) => log(...a)`, `invalidateCacheStat: () => invalidateCacheStat()`, `playCacheMax: PLAY_CACHE_MAX`. `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log`, `invalidateCacheStat`, `fmtBytes` 在 server.js 中均为函数声明 (提升), `PLAY_CACHE_MAX` 在第 4926 行先声明后传入; 创建时模块只读取 `d` 的字段, 不调用这些函数; `log` 与 `invalidateCacheStat` 以箭头函数延迟到方法被调用时才解析, 无 TDZ 风险. server.js 中不再有 `CAP_MODES` 等常量的内联定义, `PLAY_CACHE_MAX` 解析与 `CACHE_PLAY_RE` 定义仍留在 server.js, 与 ARCHITECTURE.md 描述一致.

### 3.2 行为等价性 (标准 2) [读码] + [实测]

以 backup/rollback-T-20261216-05/server.js 为基准逐条对照:

- `effectiveCapMode`: `PLAY_CACHE_MAX > 0` 返回 `'manual'`; 否则 `getThumbCfg().capMode || DEFAULT_CAP_MODE`. 等价.
- `effectiveCapLimit`: unlimited -> null; `PLAY_CACHE_MAX > 0` -> `PLAY_CACHE_MAX`; manual -> `(cfg.capFixed || 20) * GB`; auto -> `free === null` 时 `(cfg.capCeil || 20) * GB`, 否则 `min(ceil, max(8*GB, free * (cfg.capRatio || 10) / 100))`. 等价.
- `planTrim`: `arguments.length >= 3 ? limitIn : effectiveCapLimit()`; 非有限或 <= 0 返回 7 字段空计划; `eachCacheFile(root, n => CACHE_PLAY_RE.test(n), async p => { try stat; catch ignore })`; `need = max(0, total + (needBytes || 0) - limit)`; need 为 0 返回 `{...empty, total, limit}`; 按 mtime 升序; `now - mtime < 5 * 60 * 1000` 计 blocked 不入 victims; 返回 `{need, freeable, victims, over, blocked, total, limit}`. 等价. server.js 薄转发 `arguments.length >= 3 ? cachePolicy.planTrim(root, needBytes, limitIn) : cachePolicy.planTrim(root, needBytes)` 保留显式 undefined 上限与缺省上限的区别.
- `applyTrim`: 无 plan / 无 victims 返回 `{removed:0, freed:0, skipped: plan ? plan.blocked : 0}`; 顺序 `await fsp.rm(f.p, { force: true })`, `left -= f.size`, `left <= 0` 即停; 失败 skipped++; 返回 `{removed, freed, skipped: skipped + plan.blocked}`. 等价.
- `admitPlay`: `need = max(0, Number(needBytes) || 0)`; `capLimit = effectiveCapLimit()`; `freeBytes = cacheFreeBytes()`; `margin = max(512MB, round(need * 0.1))`; 输出对象始终含 `ok, needBytes, capLimit, freeBytes, margin, reason, total`; 先判 `freeBytes !== null && need + margin > freeBytes` 时读 `planTrim(root, 0).total` (不采用传入 plan, 异常吞为 0) 返回 disk; `capLimit === null` 放行; `p = plan || await planTrim(root, need, capLimit)`; `p.total + need <= capLimit` 放行; `p.need <= p.freeable` 为 trim; 否则 cap. 等价.
- `trimPlayCache`: `limit = effectiveCapLimit()`; `plan = await planTrim(root, needBytes, limit)`; `!plan.need` 返回 0; `applyTrim`; `r.removed || r.skipped` 时 log `转封装缓存超上限(<fmtBytes(plan.limit)>):删了 N 个[, M 个删不掉(正被占用或刚播过)]` 并 `invalidateCacheStat()`; `plan.over` 时 log `转封装缓存仍有 <fmtBytes(plan.total + (Number(needBytes) || 0) - r.freed)>(上限 <fmtBytes(plan.limit)>):多半是单片体积就超过上限(这种片删光别的也腾不出来), 可调整网页缓存上限或环境变量 PLAY_CACHE_MAX`; 返回 `r.removed`. 文案逐字一致.
- `playAdmissionError`: 默认文案, status 507 (cap) / 503 (其余), 字段 `refused`, `needBytes`, `capLimit`, `playBytes = gate.total`, message 优先. 等价.
- server.js diff 仅为: 顶部 require; 常量区改为注释 + `cachePolicy` 创建; `effectiveCapMode`/`effectiveCapLimit` 改转发; 七个策略函数内联块替换为 5 个薄转发函数; 其余调用点 (`convertPlayable`, `ensurePlayable`, `/api/play/status`, `/api/play`, `/api/thumbcache`, `/api/config`, `normalizeThumbCfg`) 未改.
- 差异观察 (不阻断, 不计缺陷): 模块对 `d.playCacheMax` 做了非有限归零; 快照在环境变量字面为 `Infinity` 时 `PLAY_CACHE_MAX > 0` 为真而返回 null. 真实进程 `Number(process.env.PLAY_CACHE_MAX || 0)` 不会得到 Infinity, 且 `normalizeThumbCfg` 已把网页数值限制在 1 至 5000, 此差异仅能经 JS API 构造, 不影响产品行为.
- 独立探针 A [实测]: 直接从快照文本切出提取前七个函数, 在 vm 中与模块新实现用同构但互相独立的注入桩逐项对拍, 并另写手算期望值. 覆盖: effectiveCapMode/effectiveCapLimit 24 组配置 (auto/manual/unlimited/空/未知值/环境变量覆盖/floor/ceil/ratio/null 回退), 常量, planTrim 25 组 (含 5 分钟恰好 300000ms 可删, 少 1ms 受保护, 未来 mtime, 显式 null/0/负数/NaN/Infinity/字符串上限, 缺省上限, 显式 undefined, stat 失败忽略, eachCacheFile 异常传播, 等 mtime 稳定序), applyTrim 6 种空计划与 5x4 组失败注入 (含 rm 选项必须为 `{force:true}`), admitPlay 27 组 (放行/trim/cap/disk, `need == freeable` 为 trim, `total+need == capLimit` 放行, `need+margin == free` 放行, 少 1 字节 disk, margin 10% 与 512MB 分界, 负值/NaN/undefined/字符串 need, freeBytes null, unlimited, 缺省 plan, disk 分支读 total 失败吞为 0, 环境变量优先), trimPlayCache 14 组 (日志, invalidate 次数, 删除顺序, 失败跳过, over 第二条日志, 不限模式不扫桶), playAdmissionError 5 组. 另用真实临时目录与真实 `fs.promises` 验证 planTrim 只算不删, 5 分钟边界, applyTrim 够了就停, trimPlayCache 真实删除并保留受保护文件与非缓存文件. 结果: `PROBE-A pass=152 fail=0`, 退出码 0.
- 独立探针 B [实测]: 系统临时目录 + 随机端口启动真实 server.js 临时实例 3 个, 结束全部停止并删除目录. 结果: `PROBE-B pass=28 fail=0` 连续 3 次 (修正探针自身夹具后的最终版本 2 次, 加首次通过 1 次). 覆盖: 默认 auto 上限 20GB, `capEnvLocked=false`; 网页手动 1GB + 桶内 1.2GB 刚碰过文件 -> `/api/play/status` 回 `refused:true, refuseReason:'cap', capLimit:1073741824, playBytes:1258291200, needBytes=源大小, margin=512MB`, 未起任务, 缓存文件快照前后一致; 阻塞式 `GET /api/play` 回 507 且 `refused:true, refuseReason:'cap', capLimit, playBytes` 正确, 缓存未变; 网页切不限 -> `capLimit:null`, 状态准入并转出 ready; 再把网页上限降回 1GB 并放 1.5GB 旧文件, 已缓存产物仍 ready (准入前命中); 新文件在手动 1GB + 可删旧文件时不被 refused, 走清理后转出 ready 且旧 1.5GB 文件被真实删除; `PLAY_CACHE_MAX=1024` 时 `capEnvLocked:true`, 生效模式 manual, capLimit 1024, POST 网页 unlimited 后存储 capMode=unlimited 但生效仍 manual 1024, `/api/play/status` 与 `GET /api/play` 分别回拒绝对象与 507 (`error:'超过缓存上限'`, `playBytes:0`), 不产生任何 play 产物; 单片刚碰过 1.1GB 被保护时回 cap 且 `playBytes=1100MB`, 重复请求仍拒绝.

### 3.3 测试适配 (标准 3) [读码] + [实测]

- test/trimplan.mjs 相对快照: 新增 `POLICY_SRC` 读取 src/cache-policy.js, `sliceFn` 正则加 `\\s*` 前导空白并从 `POLICY_SRC` 切片, 报错文案改为模块路径, 一处断言标签由 "从 server.js 里切出来了" 改为 "从 src/cache-policy.js 里切出来了". 沙箱 `makeSandbox`, 参考实现 `refTrim` (自包含旧实现, 不 import 服务端), 9 个 CASES 与全部断言未改.
- test/admit.mjs 相对快照: 仅新增 `POLICY_SRC` 与 `sliceFn` 来源/正则/报错文案. 层 1 桩, 层 2 真实临时实例 (`LANSHELF_DATA`/`LANSHELF_CACHE`/`PORT`/`PLAY_CACHE_MAX`, 上限 1MB) 与断言未改.
- test/p0fix.mjs 相对快照: `sliceFn` 正则加 `\\s*`; `pUnit` 中新增 `policySrc`, `policyNames` 集合, 仅把 `planTrim`/`applyTrim`/`trimPlayCache` 的切片来源换成模块, `cleanOldThumbs`/`runAutoClean` 仍从 server.js 切; 沙箱 `ctx`, 用例, 断言未改. 其余 p01/p02/p03/p04 未改.
- test/runall.mjs 相对快照: 仅新增 2 行注释与 1 条 `cachepolicy` 登记 (`groupOnly: true`). 该文件相对 HEAD 的其他新增行属此前任务 (p0fix/p0gate/p1lock/configstore/sessionstore), 已在快照中.
- test/cachepolicy.mjs: 10 组 103 条, 纯单元注入桩 + 真实临时目录 (`fs.mkdtempSync`), 不碰真实目录; 模块独立性组用正则核对唯一 require 与 server.js 转发. 覆盖 brief 标准 3 所列各点. D3 修复后 (28308 字节, SHA-256 A1589E7F6C2C9BC4FE7D4719C157B5675A49F24BF0AD90C965776C2C2C2F6590, 339 行): 第 55 行起顶层 `try {`, 第 332 至 337 行 `} finally {` 内 5 次重试 `fs.rmSync(OUT, { recursive: true, force: true })`, 第 338 至 339 行输出结果并 `process.exit(fail ? 1 : 0)`. 复核者核对 103 处 `ok(` 调用与各分组内容未变, 仅新增清理包裹, 未放宽任何断言或用例.
- 对拍有效性: trimplan 的 `refTrim` 与模块新实现仍相互独立 (前者是测试内自包含的旧组合算法, 后者是提取后的 plan/apply/trim 三段); admit 与 p0fix 继续从模块文本切出函数在独立沙箱运行, 注入桩名与模块内自由变量名一致. 未发现断言被放宽或删除.

### 3.4 实际执行的命令与结果 [实测]

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| node test/cachepolicy.mjs | 0 | 首轮 103 通过 / 0 失败 (共跑 2 次); D3 修复后二次复核再跑 1 次仍 103 通过 / 0 失败, 运行前后 `%TEMP%\lanshelf-cachepolicy-*` 均为空 |
| node test/runall.mjs --only=cachepolicy | 0 | SUMMARY 1/1 通过, 2.2s |
| node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy | 0 | p0fix 75/0; p0gate 54/0; p1lock 52/0; configstore 48/0; sessionstore 106/0; cachepolicy 103/0; SUMMARY 6/6 通过, 1m12s |
| node test/trimplan.mjs | 0 | 51 通过 / 0 失败 |
| node test/admit.mjs | 0 | 21 通过 / 0 失败 (含真实临时实例拒绝且 4 文件 4194304 字节不变) |
| node test/capcheck.mjs | 0 | 连续单独运行 5 次均 26/0 (通过 26 / 失败 0), 无 25/1 |
| node test/dpcheck.mjs | 0 | 通过 109 条, 失败 0 条 |
| node test/admcheck.mjs | 0 | 66 通过 / 0 失败 |
| node test/admsec.mjs | 0 | 212 通过 / 0 失败 |
| node test/synclive.mjs | 0 | 通过 120 / 失败 0 |
| node test/cachecheck.mjs | 0 | 通过 98 条, 失败 0 条 |
| node test/shutdowncheck.mjs | 0 | 通过 46 条, 失败 0 条 |
| node test/fwlint.mjs | 0 | 写入 verdict 前 fwlint 331 文件, 零全角 (首轮写入后 332; 二次更新后复跑仍 332, 见第 6 节) |
| node test/runall.mjs --only=doc | 0 | SUMMARY 6/6 通过, 4.2s (含本 verdict 后复跑) |
| git diff --check | 0 | 无输出 |
| node test/docacheck.mjs | 0 | 通过 36 条, 失败 0 条 |
| node test/trayhealthcheck.mjs | 0 | 通过 36 条, 失败 0 条 |
| node test/refusecard.mjs | 0 | 88 通过 / 0 失败 (复跑 2 次, 第二次同步取退出码) |
| node test/transcodecheck.mjs | 1 | 68 通过 / 1 失败: 第 9 节 "没装 ffmpeg" 起第二实例被 P1-1 单实例锁拒绝 (同一临时 DATA 目录已有第一实例), 非本任务引入, 见 D2 |
| node test/commentlint.mjs | 1 | 扫描 106 文件, 违规 5 处 (基线 32); src/cache-policy.js 无违规 |

- capcheck 稳定性: 报告称首轮并行运行曾出现一次 25/1, 未记录失败项. 本次验收在无其他并行测试占用端口时连续单独运行 5 次全部 26/0. 从测试源码看其断言含 "说明行报的可用空间落在服务端实测值 +-0.3 GB 内", 且套件起两个真实临时实例与一个 headless Chrome; 并行资源竞争时该容差可能不足, 属已知观察项, 不阻断本任务. 本任务改动只涉及策略函数抽取, 不涉及可用空间读数路径.
- git: HEAD 仍 31a868ac8de8fe072814944dac3ad7edd1f47d76, `git diff --cached --name-only` 为空 (0 个暂存文件), 未提交.

### 3.5 改动范围 (标准 5 与 6) [读码] + [实测]

- 新增: src/cache-policy.js (13190 字节, SHA-256 5A05178E67A305C351CFBA37D057C06FFF00747436F3B113E6A581EBCFA4EBAD), test/cachepolicy.mjs (首轮 28094 字节 SHA-256 8675816456AD9E355E8449B65205C182F4B86DFD9BE4F81274549BC4DDCB3B65; D3 修复后 28308 字节 SHA-256 A1589E7F6C2C9BC4FE7D4719C157B5675A49F24BF0AD90C965776C2C2C2F6590).
- server.js 相对快照只改缓存策略相关 (见 3.2), 当前 759434 字节, SHA-256 FB21BDF5CC1B82CE86DFBF4D1D43005BF591F4771571A9454C949586874DE8A1; D3 修复与 D1 恢复均未改动它 (复核哈希未变).
- test/trimplan.mjs, test/admit.mjs, test/p0fix.mjs 只改抽取来源 (见 3.3); test/runall.mjs 只加 cachepolicy 登记. 三者相对 HEAD 的差异分别是 trimplan/admit 只含本任务改动; runall 相对 HEAD 还含此前任务已登记的 p0fix/p0gate/p1lock/configstore/sessionstore 条目, 这些条目已在提取前快照中, 不属本任务新增. D1 恢复与 D3 修复后复核, 这些文件哈希均未变.
- docs/current/ARCHITECTURE.md 相对快照只追加第 41 行 cache-policy 段; docs/current/CONFLICTS.md 相对快照只追加第 85 至 89 行 T-20261216-05 / M-3 记录; C-01 至 C-20, M-1, M-2 未改. 追加内容与实现核对: 只 require fs/promises, 注入清单, 环境变量解析留在 server.js, 薄转发, 自动清理调度仍在 server.js, 三份测试 sliceFn 改来源, runall 登记均属实; 验证栏数字与本次实测一致 (fwlint 文件数 330 为员工写入时的值; 复核者写入 verdict 前为 331, 写入后为 332; 二次复核时 333, 属正常增长).
- 其他既有测试: test/cachecheck.mjs, test/commentlint.mjs, test/docacheck.mjs, test/trayhealthcheck.mjs 相对 HEAD 的改动分别带 T-20261216-02, T-20261216-03 注释, 且已在提取前快照中 (哈希与快照一致), 不属本任务; test/p0-gate.mjs, test/p1lock.mjs, test/configstore.mjs, test/sessionstore.mjs, test/admcheck.mjs, test/admsec.mjs 等未改. public/, tray.ps1, tools/, package.json 未改.
- backup/rollback-T-20261216-05/: 7 份快照的字节数与 SHA-256 全部与 MANIFEST.json 一致; server.js 快照 SHA-256 DB3B2603FA9CCC6B7450BBF3630BB398DCCAF7C8332F8A8683EF042F52664E7C 与 brief.md 基线一致. MANIFEST 中 head 字段为 31a868ac..., 与当前 HEAD 一致.
- test/runall.mjs 中 cachepolicy 条目 `{ id: 'cachepolicy', file: 'cachepolicy.mjs', base: false, groupOnly: true, ... }`, 不进入默认全量.

## 4. 发现的问题与处置状态

### D1 (已由管理者恢复关闭; 首轮阻断验收标准 6, 由复核者 verifier-07 自身造成)

- 事实: 04:05:49 与 04:06:31 (本地时间) 两次用系统临时目录 + 临时端口启动的 server.js 探针实例, 仅设置了 `LANSHELF_DATA`, `LANSHELF_CACHE`, `PORT`, `HOST`, `SEARCH_ENGINE`, `SHARP_DISABLE`, 未设置 `LANSHELF_LOG_DIR`. server.js 在未设置该环境变量时 `LOG_DIR` 回退到程序目录下的 `logs/`, 于是探针发出的 `POST /api/thumbcache` (action=cap) 各追加 1 行审计到真实 `logs/admin-audit.log`. 真实文件长度 18212 -> 18334 -> 18456 字节, mtime 2026-12-15T18:06:59.1923279Z -> 2026-12-15T20:05:49.2306150Z -> 2026-12-15T20:06:31.6355458Z. 新增 2 行为: `{"ts":"2026-12-15T20:05:49.230Z","ip":"127.0.0.1","user":null,"via":"local","action":"thumbcache","status":200,"ok":true}` 与 `{"ts":"2026-12-15T20:06:31.635Z","ip":"127.0.0.1","user":null,"via":"local","action":"thumbcache","status":200,"ok":true}`.
- 首轮影响范围: 仅真实 `logs/admin-audit.log` 追加 2 行本地 thumbcache 审计. 真实 `config/` 全部 8 个文件长度与 mtime 不变; 真实缓存未被探针指向; `logs/server.diag.log` (175266 字节, mtime 2026-12-15T02:11:02Z), `logs/server.err.log` (0 字节), `logs/tray.log` (131826 字节) 不变; `logs/server.out.log` 的持续增长来自原有服务 PID 16420 每 30 秒一次的 `/api/stats` 轮询, 非探针写入. 运行中服务 PID 10724 与 16420 未被触碰.
- 管理者处置 (登记): 确认当前文件为 18456 字节且末尾恰为那 2 行后, 以读写方式截回 18212 字节 (仅去掉末尾 244 字节, 即上述两行追加), 并把 mtime 设回事件前值 2026-12-15T18:06:59.1923279Z. 恢复动作是管理者对真实日志的唯一一次写操作, 未编辑或删除原有任何行.
- 复核者二次只读复核 [实测] (2026-12-16 04:09 至 04:12 +08:00, 仅读文件属性与内容, 未写真实 logs/):
  - `logs/admin-audit.log`: 长度 18212, mtimeUtc 2026-12-15T18:06:59.1923279Z, SHA-256 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C. 该哈希与 docs/work/T-20261216-04/verdict.md 第 141 行 verifier-06 记录的事件前哈希逐字符一致.
  - 末三行实测为 `{"ts":"2026-12-15T18:06:58.927Z",...}`, `{"ts":"2026-12-15T18:06:59.190Z",...}`, `{"ts":"2026-12-15T18:06:59.193Z",...}`; 复核者首轮事件前记录的末两行为 18:06:59.190Z 与 18:06:59.193Z, 已回到该状态; 20:05:49.230Z 与 20:06:31.635Z 两行已不在文件中.
  - 真实 `config/` 8 文件: admin.json 1236 (mtimeUtc 2026-12-14T18:16:37Z), admin-secret.key 64 (2026-12-14T10:35:47Z), covers.json 34 (2026-12-14T09:36:12Z), folders.json 229 (2026-12-14T09:39:15Z), search.json 152 (2026-12-14T09:38:50Z), theme.json 23 (2026-12-14T09:36:12Z), thumbs.json 721 (2026-12-14T09:42:03Z), users.json 1269 (2026-12-13T14:11:34Z); 与首轮事件前记录一致. 仓库根 `.thumbcache` 不存在.
  - 其余真实日志: server.diag.log 175266 (2026-12-15T02:11:02.0931958Z), server.err.log 0 (2026-12-15T02:08:33.0859056Z), tray.log 131826 (2026-12-15T02:08:34.2199869Z) 均未变; server.out.log 持续增长且末尾全部为原有 PID 16420 的 `GET 200 /api/stats` 30 秒轮询行, 非探针写入.
  - 进程: node 仅 PID 10724 (启动 2026/12/15 10:08:33) 与 16420 (启动 2026/12/15 2:07:06), chrome 0 个.
  - 复核者自己的复跑 `node test/cachepolicy.mjs` 前后, admin-audit.log 长度/mtime/哈希不变.
- 状态: D1 由管理者恢复关闭. 真实数据已恢复到事件前逐字节相同状态, 产品交付物未受其影响. 不再阻断.

### D2 (转后续事项, 不阻断本任务)

- `node test/transcodecheck.mjs` 本次退出码 1: 前 8 节 68 条全过, 第 9 节 "没装 ffmpeg" 用同一 `DATA` 目录另起第二个实例时被 P1-1 单实例锁拒绝启动 (`拒绝启动: 数据目录 ... 已有另一个 LanShelf 实例在运行`), 该测试期望第二实例可启动并回 501. 这是此前 T-20261216-01 P1-1 单实例锁与既有 transcodecheck 第 9 节夹具的交互, 与本任务 cache-policy 抽取无关; 本次连续 4 次 (含后台 1 次) 结果一致, 均为 68/1. 另外 transcodecheck 的 `startServer` 与 `bare` 子进程未设置 `LANSHELF_LOG_DIR`; 本次运行时外层已设 `LANSHELF_LOG_DIR` 指向临时目录, 真实审计日志未变. 管理者已记录为后续事项, 不在 T-20261216-05 范围.

### D3 (已修)

- 首轮观察: test/cachepolicy.mjs 第 331 行仅在 try 正常路径清理 OUT; 若中途异常退出, `%TEMP%\lanshelf-cachepolicy-*` 会残留. 首轮运行前已存在一个 `%TEMP%\lanshelf-cachepolicy-AsGQlb` (03:43:48, 员工运行残留, 非复核者产生); 首轮复核者运行的临时目录均已清理.
- 修复复核 [读码]: 顶层改为 `try { ... } finally { ... }` (第 55 行 try, 第 332 至 337 行 finally), finally 内 5 次重试 `fs.rmSync(OUT, { recursive: true, force: true })`, 失败间隔 300ms; 第 338 至 339 行保留结果输出与退出码. 103 处 ok( 调用与各分组用例未变, 未放宽断言.
- 修复复核 [实测]: 复跑 `node test/cachepolicy.mjs` 退出码 0, 103 通过 / 0 失败, 耗时约 2 秒; 运行前后 `%TEMP%\lanshelf-cachepolicy-*` 目录列表均为空. 复核开始时 `%TEMP%\lanshelf-cachepolicy-*` 与 `%TEMP%\lanshelf-r0-head-*` 已为空 (管理者已删除 AsGQlb 与 lanshelf-r0-head-14004).
- 状态: D3 已修并复核通过.

### D4 (转后续事项, 不阻断)

- ARCHITECTURE.md 与 CONFLICTS.md 文首 "最后核对: 2026-12-15" 未随任务更新; M-3 记录中 fwlint 文件数 330 为员工写入时的值, 复核者写入 verdict 前为 331, 首轮写入后为 332, 二次更新后复跑为 332, 属正常增长; CONFLICTS.md 的 M-3 验证栏写 "capcheck 26/0 (复跑 3 次均 26/0)", 本次单独复跑 5 次均 26/0, 与之一致. 管理者已记录为后续事项, 不在 T-20261216-05 范围.

## 5. 修订要求

- 产品交付物 (src/cache-policy.js, server.js, 三份测试适配, test/cachepolicy.mjs, test/runall.mjs 登记, 两份当前契约追加, 备份快照): 无需修订, 未要求修改任何产品文件或契约.
- D1: 已由管理者恢复关闭, 无需进一步修订.
- D3: 已修并复核通过, 无需进一步修订.
- D2 与 D4: 转后续事项, 不属本任务修订范围.

## 6. 文档检查复跑 (二次更新本文件后)

- `node test/fwlint.mjs`: 退出码 0, fwlint 332 文件, 零全角 (以本次复跑实际输出为准; 与管理者报告的 333 相差 1, 复核时仓库内仅有本 verdict.md 于 04:10:48 更新, 无其他新增文件, 不影响通过).
- `node test/runall.mjs --only=doc`: 退出码 0, SUMMARY 6/6 通过, 4.3s (commentlint 违规 5 处, 基线 32; fwlint 332 文件零全角; versionlint, themelint, partlint, changeloglint 完成).
- `git diff --check`: 退出码 0, 无输出. HEAD 仍 31a868ac8de8fe072814944dac3ad7edd1f47d76, 暂存 0 个文件, 未提交. 复核者除本文件外未修改仓库任何文件.

## 7. 清理与残留

- 首轮已删除本人创建的全部临时文件与目录: `%TEMP%\v07-probe-20261216` (含 probeA.js, probeB.js, probeInfinity.js 及其输出, tc_logs), `%TEMP%\v07_tc_logs`, `%TEMP%\v07_rc_logs`, 本次运行产生的 `ls-a-*`, `ls-sec-*`, `ls-sync-*`, `ls-cap-*`, `ls-capchrome-*` 与 Chrome 临时目录, 本次 runall 日志, `%TEMP%\v07_*` 输出文件. 未删除任何他人或历史残留.
- 二次复核结束: `%TEMP%` 下 `v07*`, `lanshelf-cachepolicy-*` 均为空; node 进程仅 PID 10724 与 16420 (启动时间与复核开始时一致), chrome 进程 0 个.
- 未写入任何调试账号凭据; 探针与测试未登录任何账号. 二次复核全程只读, 未写真实 logs/ 或 config/.

## 8. 二次复核结论

- D1 已由管理者恢复关闭, 真实 `logs/admin-audit.log` 的内容哈希, 长度, mtime 与事件前一致; 其余真实日志与 `config/` 保持事件前状态; 真实数据无残留改动.
- D3 已修, 复跑通过且临时目录清理正常; 产品交付物与测试断言未因修复而变化.
- D2 与 D4 转后续事项, 不阻断.
- 综上, 结论由 [RETURN] 退回 改为 [PASS] 接受. 复核人 verifier-07, 二次复核时间 2026-12-16 04:09 至 04:12 +08:00.
