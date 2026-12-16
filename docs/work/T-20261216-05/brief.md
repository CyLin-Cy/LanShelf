# T-20261216-05 任务包

状态: current

## 任务编号

T-20261216-05

## 目标

按 `LanShelf 分阶段整改计划` 第 3 阶段要求, 提取第三项模块边界 `cache-policy` (缓存上限策略与清理计划的纯策略计算): 生效上限模式/数值 (`effectiveCapMode`, `effectiveCapLimit`), 清理计划 (`planTrim`), 执行计划 (`applyTrim`), 准入判据 (`admitPlay`), 组合清理 (`trimPlayCache`), 准入拒绝错误 (`playAdmissionError`). 产品行为保持不变. 不提取 `task-registry`, 不做第 4 阶段重构.

## 背景摘要

T-20261216-03 提取 `config-store`, T-20261216-04 提取 `session-store`, 均已 [PASS] 结案 (`docs/work/T-20261216-04/manager-close.md` 第 18 行决定本任务). 当前 `server.js` 中缓存策略相关函数分散在: `effectiveCapMode`/`effectiveCapLimit` (约 5072 行), `planTrim`/`applyTrim`/`admitPlay`/`trimPlayCache`/`playAdmissionError` (约 7086-7229 行). 常量 `CAP_MODES`, `DEFAULT_CAP_*`, `CAP_FLOOR_GB`, `CAP_CEIL_MIN_GB`, `CAP_CEIL_MAX_GB`, `CAP_RATIO_MIN`, `CAP_RATIO_MAX`, `GB`, `PLAY_CACHE_MAX` 在 4926-4947 行. 既有测试 `trimplan.mjs` 与 `admit.mjs` 用 `sliceFn` 从 `server.js` 文本抽取 `planTrim`/`applyTrim`/`trimPlayCache`/`admitPlay` 在沙箱运行; `p0fix.mjs` 同样抽取 `planTrim`/`applyTrim`/`trimPlayCache` (另有 `cleanOldThumbs`/`runAutoClean` 留在 `server.js`). 提取后这些测试需要最小适配才能继续运行, 断言不得放宽.

## 允许修改的文件

- `src/cache-policy.js` (新增, 本任务唯一新模块)
- `server.js` (缓存策略函数与常量迁出, 调用点做最小适配)
- `test/cachepolicy.mjs` (新增回归)
- `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs` (仅当被抽取函数移到模块导致 `sliceFn` 找不到时的最小适配; 断言与参考实现不得删除或放宽)
- `test/runall.mjs` (只登记新回归)
- `backup/rollback-T-20261216-05/` (只新增基线快照)
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (追加本任务记录, 不改 C-01 至 C-20, M-1, M-2)
- `docs/work/T-20261216-05/` (任务文档)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, 既有任务包, `public/`, `tray.ps1`, `tools/`, `package.json`, `README.md`, `test/README.md`, 其他既有测试.
- 真实 `config/`, 真实缓存, 真实日志, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改任何策略语义: 环境变量优先于网页配置, 不限模式不限制, 自动模式 `min(capCeil, max(8GB, free*capRatio%))` 与 statfs 取不到退回最大值, 手动模式 `capFixed*GB`; `planTrim` 的 5 分钟保护/最旧优先/need/freeable/over/blocked/total/limit 字段; `applyTrim` 够了就停与跳过计数; `admitPlay` 的 disk 先判/margin `max(512MB, 10%)`/trim/cap 四结论; `trimPlayCache` 日志文案与返回值; `playAdmissionError` 的 status 507/503 与字段.
- 不迁 `cleanOldThumbs`/`runAutoClean`/`autoCutoffMs`/`expiredCache`/`anyAutoOn` (自动清理调度仍属 `server.js`/后续 `task-registry` 范围); 不迁 `fmtBytes` 除非必要且报告说明.
- 不提取 `task-registry`; 不动 `public/`, `tray.ps1`, `tools/`, `package.json`.
- 不执行 `git add`, `git commit`, `git push`; 不改真实配置/缓存/日志; 不杀运行中进程; 不写入调试账号凭据.
- 既有 P0/P1-1/cachecheck/其他测试断言不得放宽或减少.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` `effectiveCapMode()`: `PLAY_CACHE_MAX > 0` 返回 `'manual'`; 否则 `getThumbCfg().capMode || DEFAULT_CAP_MODE`. `effectiveCapLimit()`: mode unlimited -> null; PLAY_CACHE_MAX > 0 -> 该值; manual -> `(cfg.capFixed || DEFAULT_CAP_FIXED_GB) * GB`; auto -> `cacheFreeBytes()` 为 null 时 `(cfg.capCeil || DEFAULT_CAP_CEIL_GB) * GB`, 否则 `min(ceil, max(8GB, free * capRatio/100))`.
- `[读码]` `planTrim(root, needBytes, limitIn)`: `arguments.length >= 3 ? limitIn : effectiveCapLimit()`; 非有限或 <=0 返回空计划 (need 0, freeable 0, victims [], over false, blocked 0, total 0, limit null); `eachCacheFile(root, CACHE_PLAY_RE, stat)` 收集文件; `need = max(0, total + needBytes - limit)`; 0 时返回 `{...empty,total,limit}`; 按 mtime 升序; `now - mtime < 5min` 计 blocked 不入 victims; 返回 `{need, freeable, victims, over, blocked, total, limit}`.
- `[读码]` `applyTrim(plan)`: 无 victims 返回 `{removed:0, freed:0, skipped: plan ? plan.blocked : 0}`; 否则顺序 `fsp.rm(f.p,{force:true})`, `left -= f.size`, 够了停; 失败 skipped++; 返回 `{removed, freed, skipped: skipped + plan.blocked}`.
- `[读码]` `admitPlay(root, needBytes, plan)`: `need = max(0, Number(needBytes)||0)`, `capLimit = effectiveCapLimit()`, `freeBytes = cacheFreeBytes()`, `margin = max(512MB, round(need*0.1))`; 物理约束先判 `freeBytes !== null && need + margin > freeBytes` -> 读 `planTrim(root,0).total` (失败当 0) 返回 `{ok:false,reason:'disk',total}`; `capLimit === null` 放行; `p = plan || planTrim(root,need,capLimit)`; `p.total + need <= capLimit` 放行; `p.need <= p.freeable` -> `{ok:false,reason:'trim',total:p.total}`; 否则 `{ok:false,reason:'cap',total:p.total}`. 返回对象始终含 `ok, needBytes, capLimit, freeBytes, margin, reason, total`.
- `[读码]` `trimPlayCache(root, needBytes)`: `limit = effectiveCapLimit()`; `plan = planTrim(root,needBytes,limit)`; `!plan.need` 返回 0; `applyTrim(plan)`; removed 或 skipped 时 log `转封装缓存超上限(<fmtBytes(limit)>):删了 N 个[, M 个删不掉(正被占用或刚播过)]` 并 `invalidateCacheStat()`; `plan.over` 时 log `转封装缓存仍有 <fmtBytes(total+needBytes-freed)>(上限 <fmtBytes(limit)>):多半是单片体积就超过上限(这种片删光别的也腾不出来), 可调整网页缓存上限或环境变量 PLAY_CACHE_MAX`; 返回 `r.removed`.
- `[读码]` `playAdmissionError(gate, message)`: text = message 或 (`cap` ? '超过缓存上限' : '磁盘不符合转封装准入条件'); Error 带 `status` (cap 507 否则 503), `refused = gate.reason`, `needBytes`, `capLimit`, `playBytes = gate.total`.
- `[读码]` 调用点: `convertPlayable` 调 `trimPlayCache(playRoot, st.size)`, `planTrim(playRoot, st.size, effectiveCapLimit())`, `playAdmissionError(gate, msg)`; `ensurePlayable` 调 `admitPlay(path.join(cacheDir(), PLAY_CACHE_SUB), st.size)` 并 `playAdmissionError(gate)`; 后台任务同; `/api/play` catch 检查 `e.refused` 等; `/api/thumbcache` 使用 `effectiveCapMode`/`effectiveCapLimit`/`PLAY_CACHE_MAX`/`GB`; `/api/playcfg` 同; `/api/config` 用 `effectiveCapLimit()`/`effectiveCapMode()`/`GB`/`PLAY_CACHE_MAX`; `normalizeThumbCfg` 用 `CAP_MODES`, `DEFAULT_CAP_*`, `CAP_CEIL_MIN/MAX_GB`, `CAP_RATIO_MIN/MAX`, `GB`; `runAutoClean` 等用 `fmtBytes`.
- `[读码]` 测试: `trimplan.mjs` `sliceFn('planTrim'|'applyTrim'|'trimPlayCache')` 从 server.js 抽取, 沙箱注入 `PLAY_CACHE_MAX`, `effectiveCapLimit`, `effectiveCapMode`, `CACHE_PLAY_RE`, `fsp`, `fmtBytes`, `log`, `invalidateCacheStat`, `eachCacheFile`; `admit.mjs` `sliceFn('admitPlay')` 注入 `effectiveCapLimit`, `cacheFreeBytes`, `planTrim`, `fmtBytes`; `p0fix.mjs` `sliceFn` 抽取 `['planTrim','applyTrim','trimPlayCache','cleanOldThumbs','runAutoClean']` 注入多个桩.

## 验收标准

1. 新增 `src/cache-policy.js` (CommonJS, 零第三方依赖或只用 Node 内置), 导出 `createCachePolicy(deps)` 或等效工厂, 承载 `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与上限常量 (`CAP_MODES`, `DEFAULT_CAP_*`, `CAP_FLOOR_GB`, `GB` 等); 文件系统, 时间, 配置读取, 可用空间, 缓存文件遍历, 日志, 缓存统计失效回调全部注入, 模块不读取 `server.js` 私有全局.
2. `server.js` 中上述函数改为委托模块或解构引用, 调用点与常量名保持可用; 所有策略数字, 边界条件, 返回字段, 日志文案, 错误对象字段与提取前一致.
3. 新增 `test/cachepolicy.mjs`: 纯单元 (注入桩) 覆盖 `effectiveCapMode`/`effectiveCapLimit` 的环境变量优先/不限/手动/自动三分支与 statfs null 回退, `planTrim` 的 5 分钟保护/最旧优先/need/freeable/over/blocked/空计划/不限/非有限上限/arguments 缺省, `applyTrim` 够了就停/跳过计数/空计划/null, `admitPlay` 四种结论 (放行/disk/trim/cap) 与 margin, `trimPlayCache` 日志与返回值, `playAdmissionError` 字段; 另加真实临时目录与真实 server.js 临时实例的行为对照 (环境变量 PLAY_CACHE_MAX, 网页手动/不限上限) 或说明复用既有真实 HTTP 套件.
4. 既有行为回归全部通过: `trimplan` 51, `admit` 21, `p0fix` 75, `p0-gate` 54, `p1lock` 52, `configstore` 48, `sessionstore` 106, `capcheck` 26, `admcheck` 66, `admsec` 212, `synclive` 120, `cachecheck` 98, `docacheck` 36, `trayhealthcheck` 36, `shutdowncheck` 46, `fwlint`, `runall --only=doc`, `git diff --check`. 若 `trimplan`/`admit`/`p0fix` 需最小适配, 只改抽取来源或注入的桩以匹配模块化后的结构, 原断言与参考实现对拍逻辑保持不变; 若 `transcodecheck`/`refusecard` 可运行则复跑并报告.
5. `test/runall.mjs` 登记 `cachepolicy` 为按需套件 (`groupOnly: true`), 不进默认全量; `commentlint` 违规不超过基线 32.
6. 更新 `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 记录本任务; `backup/rollback-T-20261216-05/` 快照哈希可核对; 未提交, 未改真实数据.
7. 独立验收者复核 `[PASS]`.

## 检查命令

```text
node test/cachepolicy.mjs
node test/trimplan.mjs
node test/admit.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/configstore.mjs
node test/sessionstore.mjs
node test/capcheck.mjs
node test/admcheck.mjs
node test/admsec.mjs
node test/synclive.mjs
node test/cachecheck.mjs
node test/shutdowncheck.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

`docacheck`, `trayhealthcheck`, `transcodecheck`, `refusecard` 按需要运行.

## 证据要求

- `[实测]` 记录命令, 退出码与关键输出; `[读码]` 注明文件与符号; 不伪造通过.
- 报告记录迁出的符号, 注入依赖, 既有测试改动点与理由, 回滚方法.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 工作区含 T-20261215-01/02, T-20261216-01/02/03/04 未提交改动; `server.js` 快照 SHA-256 `DB3B2603FA9CCC6B7450BBF3630BB398DCCAF7C8332F8A8683EF042F52664E7C`; 快照在 `backup/rollback-T-20261216-05/`.
