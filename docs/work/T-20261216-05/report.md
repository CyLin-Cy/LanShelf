# T-20261216-05 员工报告

任务编号: T-20261216-05

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 3 阶段要求提取第三项模块边界 `cache-policy`, 保持产品行为不变, 补齐回归并同步契约.

## 修改文件

- 新增 `src/cache-policy.js`: `createCachePolicy(deps)` 返回策略实例, 零第三方依赖 (只 require 内置 `fs/promises`), 同时导出上限常量.
- `server.js`: 顶部 require `./src/cache-policy` 并解构常量 `CAP_MODES`, `DEFAULT_CAP_MODE`, `DEFAULT_CAP_CEIL_GB`, `DEFAULT_CAP_RATIO`, `DEFAULT_CAP_FIXED_GB`, `CAP_FLOOR_GB`, `CAP_CEIL_MIN_GB`, `CAP_CEIL_MAX_GB`, `CAP_RATIO_MIN`, `CAP_RATIO_MAX`, `GB`; 创建 `cachePolicy` (注入 `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log`, `invalidateCacheStat`, `playCacheMax: PLAY_CACHE_MAX`); `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 改为同名薄转发; 删除这些函数的内联实现与重复常量; `PLAY_CACHE_MAX` 解析仍留在 `server.js`. 其余产品代码未改.
- 新增 `test/cachepolicy.mjs`: 10 组, 103 通过 / 0 失败.
- `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs`: 仅把 `sliceFn` 的抽取来源从 `server.js` 改为 `src/cache-policy.js` (模块内函数缩进 2 格, 正则允许前导空白); 沙箱注入桩, 参考实现对拍, 断言与用例全部不变.
- `test/runall.mjs`: 只新增 `cachepolicy` 登记 (`groupOnly: true`).
- `docs/current/ARCHITECTURE.md` 第 3 节与 `docs/current/CONFLICTS.md` 追加 M-3 记录.
- `backup/rollback-T-20261216-05/`: 提取前 7 份快照与 `MANIFEST.json`.
- 本任务 `brief.md`, `report.md`.

未改: `public/`, `tray.ps1`, `tools/`, `package.json`, 其他既有测试 (`p0-gate`, `p1lock`, `configstore`, `sessionstore`, `docacheck`, `trayhealthcheck`, `commentlint`, `admcheck`, `admsec` 等), 真实 `config/` 与缓存. 未执行 `git add`, `git commit`, `git push`.

## 实现要点

- 迁出的函数: `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与常量 `CAP_MODES`, `DEFAULT_CAP_MODE`, `DEFAULT_CAP_CEIL_GB`, `DEFAULT_CAP_RATIO`, `DEFAULT_CAP_FIXED_GB`, `CAP_FLOOR_GB`, `CAP_CEIL_MIN_GB`, `CAP_CEIL_MAX_GB`, `CAP_RATIO_MIN`, `CAP_RATIO_MAX`, `GB`, 播放缓存文件名正则 `DEFAULT_PLAY_RE`. `PLAY_CACHE_MAX` 由 `server.js` 在启动时读环境变量后经 `playCacheMax` 注入, 模块内引用名仍为 `PLAY_CACHE_MAX`.
- 注入依赖: `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log`, `invalidateCacheStat`, `playCacheMax`, 可选 `fsp`, `fmtBytes`, `playRe`.
- `[读码]` 行为对照: 环境变量优先 (mode manual 且 limit 为环境变量值, 覆盖网页 unlimited/manual/auto); unlimited 返回 null 且 planTrim 空计划; manual `(capFixed || 20) * GB`; auto `free === null ? (capCeil || 20) * GB : min((capCeil||20)*GB, max(8*GB, free * (capRatio||10)/100))`; `planTrim` 用 `arguments.length >= 3` 区分显式上限与缺省读取, 非有限或 <= 0 返回空计划, 5 分钟保护 `now - mtime < 300000` 计入 blocked, 按 mtime 升序, `need = max(0, total + (needBytes||0) - limit)`, 0 时返回带 total/limit 的空计划; `applyTrim` 够了就停, 失败 skipped++, 返回 `skipped + blocked`; `admitPlay` 先判物理 `freeBytes !== null && need + margin > freeBytes` 时读 `planTrim(root,0).total` (不采用传入 plan), margin `max(512MB, round(need*0.1))`, unlimited 放行, 否则 `plan || planTrim(root, need, capLimit)`, `total+need <= capLimit` 放行, `need <= freeable` 为 trim, 否则 cap; `trimPlayCache` 日志文案与 `invalidateCacheStat` 触发条件; `playAdmissionError` 的 status 507/503 与 `refused/needBytes/capLimit/playBytes`.
- 沙箱兼容: 模块内策略函数引用的自由变量名 (`PLAY_CACHE_MAX`, `CACHE_PLAY_RE`, `fsp`, `fmtBytes`, `log`, `invalidateCacheStat`, `eachCacheFile`, `effectiveCapLimit`, `cacheFreeBytes`, `planTrim`, `applyTrim`, `Date.now`) 与既有 `sliceFn` 沙箱注入的桩名一致, 因此 `trimplan`/`admit`/`p0fix` 只需改抽取来源, 参考实现对拍继续有效.

## 实际执行的检查 [实测]

```text
node test/cachepolicy.mjs
  103 通过 / 0 失败 (常量导出/effectiveCapMode/effectiveCapLimit 三分支与回退/planTrim 计划 21 条/applyTrim/ admitPlay 四结论与 margin/trimPlayCache 日志与返回值/playAdmissionError/真实临时目录/模块独立性)
node test/runall.mjs --only=cachepolicy
  SUMMARY 1/1 通过, 2.2s
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy
  p0fix 75/0; p0gate 54/0; p1lock 52/0; configstore 48/0; sessionstore 106/0; cachepolicy 103/0; SUMMARY 6/6 通过, 1m13s
node test/trimplan.mjs        51 通过 / 0 失败
node test/admit.mjs           21 通过 / 0 失败 (含层 2 真实实例装不下拒绝且文件数不变)
node test/capcheck.mjs        通过 26 / 失败 0 (首轮并行运行曾出现 1 次 25/1, 单独复跑 4 次均 26/0)
node test/dpcheck.mjs         通过 109 条, 失败 0 条
node test/admcheck.mjs        66 通过 / 0 失败
node test/admsec.mjs          212 通过 / 0 失败
node test/synclive.mjs        通过 120 / 失败 0
node test/cachecheck.mjs      98 通过 / 0 失败
node test/shutdowncheck.mjs   通过 46 条, 失败 0 条
node test/docacheck.mjs       通过 36 条, 失败 0 条
node test/trayhealthcheck.mjs 通过 36 条, 失败 0 条
node test/versionlint.mjs     [ok] versionlint 1.10.1 (两处定义一致)
node test/changeloglint.mjs   [ok] changeloglint 4 项通过, 0 处违规
node test/fwlint.mjs          [ok] fwlint 330 文件, 零全角
node test/commentlint.mjs     扫描 106 个文件, 违规 5 处 (基线 32, src/cache-policy.js 无新增违规)
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s
git diff --check              退出 0, 无输出
```

- 修复过程: 首次实现后 `trimplan`/`admit`/`p0fix` 因 `sliceFn` 找不到 `async function` 失败, 按契约改为从模块抽取; 期间模块自身两处笔误 (`PLAY_FILE_RE` 未定义, 重复声明 `CACHE_PLAY_RE`) 导致子进程启动失败, 已修正并以真实临时实例与全套测试确认.

## 回滚方法

提取前快照在 `backup/rollback-T-20261216-05/` (`MANIFEST.json` 记录哈希, `server.js` 快照 SHA-256 `DB3B2603FA9CCC6B7450BBF3630BB398DCCAF7C8332F8A8683EF042F52664E7C`). 回滚: 用快照覆盖 `server.js`, `test/runall.mjs`, `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`; 删除 `src/cache-policy.js`, `test/cachepolicy.mjs`; 校验 `server.js` 哈希回到快照值. 未对真实工作区执行回滚.

## 未解决事项与边界

- 本任务只提取 `cache-policy`. 原计划第 3 阶段剩余 `task-registry` 未开始; 自动清理调度 (`cleanOldThumbs`, `runAutoClean`, `autoCutoffMs`, `expiredCache`, `anyAutoOn`) 仍在 `server.js`; `fmtBytes` 仍在 `server.js` (模块内默认实现与之一致, 实际调用传入 `server.js` 的 `fmtBytes`).
- `capcheck` 首轮 25/1 的具体失败项未记录 (输出被 `Select-Object -Last 2` 截断), 随后单独复跑 4 次均 26/0; 该套件起两个真实临时实例, 可能与当时并行运行的其他套件存在资源竞争, 待验收者复跑确认.
- 默认全量, 浏览器组, `transcodecheck`, `refusecard` 未复跑.
- 任务状态与验收由独立验收者复核后由管理者结案.
