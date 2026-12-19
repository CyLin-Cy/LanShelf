# T-20261218-07 员工报告 (Q-03)

角色: 实施者 lead (基于 analyst-q03 只读分析)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 修改文件

- `src/config-update.js` (新增): `createConfigUpdater({ label, getCurrent, normalize, persist, commit, log })`, 每个配置文件独立 Promise 串行队列; 锁内取最新当前值, 归一化深拷贝草稿, 同步 mutator, 归一化, 原子持久化, 成功后提交内存; 失败不提交; 前一任务失败不阻断后续; `pending()/active()` 供观测.
- `server.js`:
  - require `src/config-update.js`; 新增 `thumbsUpdater` / `updateThumbCfg`, `searchUpdater` / `updateSearchCfg`, `adminUpdater` / `updateAdminCfg`, `rootsUpdater` / `updateRootsCfg`, `browseUpdater` / `updateBrowseOpts`, `coversUpdater` / `updateCovers`.
  - `writeAdminCfg` 改为 `persistCfgOrThrow('admin.json', ...)`; `adminUpdater.persist` 复用 `writeAdminCfg`; `writeRootsFile` 由 roots updater 经 `persistCfgOrThrow` 包装; covers/browse 持久化也包装为 500 错误.
  - `runPrevMove` 收尾仅当最新 `prevDir` 仍等于本次搬运源时清空, 不再无条件抹掉新登记; 写失败只记日志.
  - `runAutoClean` 收尾改为仅 patch `lastClean`, `lastCleanRemoved`, `lastCleanFreed`, `lastCleanKept` 四个字段.
  - `/api/thumbcache` `setDir`: 目录创建/可写/`dirHasCache` 留在锁外; 锁内以最新草稿检查当前生效目录, 如被并发改变则 skip 并重试, 最多 4 次, 仍冲突返回 409; 只提交 `dir`/`prevDir`.
  - `/api/thumbcache` `prevClear`: 删除留在锁外; 锁内仅当 `prevDir` 仍等于本次清理目录时清空, 不覆盖新登记; 空登记分支条件清空.
  - `/api/thumbcache` `auto` / `cap` / `video` / `browse` / `engine` / `format` / `sharp` 与 `/api/playcfg` `transcoder` / `ffmpeg`: 全部改为字段级 updater, 只修改本次字段; 校验在锁外, 耗时探测/清理/日志/广播在锁外; `changed` 由 before/next 或闭包计算.
  - `/api/searchcfg` `defaults` / `set`: 使用 search updater; `defaults` 仍只恢复六项数值并保留 engine; `set` 只合并 `SEARCH_CFG_DEFAULT` 已知键.
  - `/api/roots` POST: 使用 roots updater 写入 `folders` 与 `overrides`; 若覆盖范围在并发期间改变返回 409, 不静默覆盖.
  - `/api/covers` POST 使用 covers updater; `/api/browseopts` POST 使用 browse updater.
  - `/api/admin/config` POST: 使用 admin updater 保存; `clearAdminSessions` 与关闭远程日志移到写盘成功之后, 写失败不再清会话; 持久化错误经 `sendCfgSaveError` 返回 500.
  - `/api/users` 删除账号后清理 `admin.json` 的 `userPerms` 改用 admin updater 字段删除, 不再用旧整份快照覆盖.
  - `GET /api/thumbcache` 空旧位置自动清登记改为条件 updater, 只在最新 `prevDir` 仍等于本次判定为空的值时清空; 并发新登记保留.
- `test/q03atomiccfg.mjs` (新增): 19 条专项断言.
- `test/p0fix.mjs`: 单元沙箱补 `updateThumbCfg` 桩; 真实 HTTP 部分保持.
- `test/setcheck.mjs`: searchcfg defaults 源码钉子改为 `updateSearchCfg` 字段合并.
- `docs/current/ARCHITECTURE.md` 第 5 节与 `docs/current/CONFLICTS.md` C-26 同步.

## 2. 对应计划要求与行为变化

- 并发 `setDir` 与 `cap`: 最终 `dir` 与四个 cap 字段同时保留; 磁盘与内存一致. `[实测]`
- 并发 `prevClear` 与 `video`: 最终 `videoSecond=9` 保留且 `prevDir` 清空; 删除旧位置不再覆盖期间保存. `[实测]`
- 写盘失败注入: `POST /api/thumbcache` cap 返回 500; 内存与磁盘保持旧值; 故障解除后可继续保存并同时保留其他字段. `[实测]`
- 同一配置文件更新器同时最多一个执行者; 失败不提交且后续更新继续. `[实测]`
- 会话清理副作用移到 admin.json 写盘成功之后; 写失败不会出现会话已清而配置未改. `[读码 + 专项未注入 admin 写失败]`
- 有意变化: 并发 roots 覆盖范围冲突返回 409; 自动清理与搬运收尾只提交自己字段; `prevDir` 不再被搬运/清理无条件清空; `covers.json`/`browse.json` 写失败统一 500 文案. `[实测 + 读码]`
- 回滚方式: 反向应用本任务 diff; 不执行 git 回滚他人改动.

## 3. 实际执行的检查 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q03atomiccfg.mjs` | 19 通过 / 0 失败 |
| `node test/runall.mjs --iso --only=configstore,cachecheck,capcheck,numcheck,p0fix,p0gate,admcheck,admsec,admui,statscheck,synclive,setcheck,trimplan,admit` | 首轮 13/14, 仅 p0fix 单元沙箱缺 `updateThumbCfg` 桩; 补桩后复跑 p0fix 75/0 |

## 4. 未解决事项与残余风险

- 独立验收尚未出具 `verdict.md`.
- `/api/admin/config` POST 的草稿仍基于请求进入时的 `before` 计算; 当前无 await 至 updater 调用, 单进程交错窗口很小, 但未实现管理员配置的乐观重试.
- `/api/users` 删除账号跨 `users.json` 与 `admin.json` 两个文件非事务; 后者清理失败仍只记日志, 不改变已删除账号的 200 响应 (与旧语义一致, 已不再用旧快照覆盖).
- `setThumbCfg`/`setSearchCfg`/`writeAdminCfg`/`writeRootsFile` 保留为启动初始化或 updater 内部持久化/兼容入口; 路由与后台任务不再直接整份写回.
- 完整隔离全量与交互回归需在批次 1 收口时执行.
- 批次 1 收口全量 `node test/runall.mjs --iso` 56/56 通过, 17m02s, exit 0; 记录见 `docs/work/T-20261218-03/batch1-regression.md`.

## 5. 结论

Q-03 核心实现与专项/相关回归已完成, 状态提交为 review, 等待独立验收.
