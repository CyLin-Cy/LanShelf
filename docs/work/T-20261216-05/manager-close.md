# T-20261216-05 管理者结案

结案时间: 2026-12-16 04:15 +08:00

结案角色: 本仓库管理员(管理者)

依据: 独立验收者 verifier-07 二次只读复核后 `verdict.md` 结论 `[PASS] 接受`; 产品交付物 (src/cache-policy.js, server.js 薄转发, 测试适配, 新增回归, 契约追加, 备份快照) 全部通过, 无产品缺陷.

## 结案结论

- T-20261216-05 结案. 原计划第 3 阶段第三项模块边界 `cache-policy` 已提取到 `src/cache-policy.js` (只依赖内置 `fs/promises`, 依赖注入), `server.js` 保留同名薄转发与常量解构引用; 七个策略函数与全部常量行为与提取前逐语句等价.
- 最终实测: `cachepolicy` 103/0; `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy` 6/6 (75/54/52/48/106/103); `trimplan` 51/0; `admit` 21/0; `capcheck` 连续 5 次 26/0 (此前并行运行时一次 25/1 未复现); `dpcheck` 109/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `cachecheck` 98/0; `shutdowncheck` 46/0; `docacheck` 36/0; `trayhealthcheck` 36/0; `refusecard` 88/0 (2 次); `versionlint` 一致; `changeloglint` 4 项 0 违规; `fwlint` 332 文件零全角 (verifier 写 verdict 后); `runall --only=doc` 6/6; `git diff --check` 退出 0. 独立探针 A 152/0 (快照原实现 vm 对拍 + 手算), 探针 B 28/0 x3 (真实临时实例含 ffmpeg mkv: 手动 1GB 拒绝 507, 不限放行, 已缓存产物仍 ready, trim 真实删旧片, PLAY_CACHE_MAX 覆盖网页 unlimited, 受保护单片回 cap).
- 产物哈希 (verifier-07 复核时): `server.js` 759434 字节 `FB21BDF5...DE8A1`; `src/cache-policy.js` 13190 字节 `5A05178E...EBAD`; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未暂存, 未提交.

## 验收过程中的真实日志污染事件 (D1) 与处置

- 事实: verifier-07 为核实既有测试日志隔离, 在系统临时目录起真实 `server.js` 探针实例时漏设 `LANSHELF_LOG_DIR`, 导致其两次 `POST /api/thumbcache` 向真实 `logs/admin-audit.log` 追加 2 行本地 `thumbcache` 审计 (18212 -> 18456 字节, mtime 2026-12-15T18:06:59.1923279Z -> 20:06:31.6355458Z). verifier-07 如实登记并退回, 未自行修改真实日志.
- 管理者处置: 确认该文件当时 18456 字节且末尾恰为那 2 行 (244 字节) 后, 以读写方式把文件截回 18212 字节并恢复 mtime 为事件前值; 未编辑或删除原有任何行. 恢复后实测长度 18212, mtimeUtc 2026-12-15T18:06:59.1923279Z, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`, 与 verifier-06 在 T-20261216-04 验收时记录的事件前哈希一致, 末两行为 18:06:59.190Z 与 18:06:59.193Z. verifier-07 二次只读复核确认恢复到位.
- 真实 `config/` 8 文件长度与 mtime 全程未变; 真实缓存未被指向; `server.diag.log`, `server.err.log`, `tray.log` 未变; `server.out.log` 增长来自原有 PID 16420 的 `/api/stats` 轮询; PID 10724 与 16420 未触碰.
- 管理者反思: 既有多个测试 (admit, refusecard, transcodecheck, cachecheck 已修, 等) 未设置 `LANSHELF_LOG_DIR`/`LOCALAPPDATA`, 是真实日志被写的结构性原因; 后续验收探针与任务包应强制要求探针同时设置 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 指向临时目录, 并在启动后核对真实 logs/ 哈希.

## 后续事项 (管理者决定)

- D2: `node test/transcodecheck.mjs` 第 9 节 "没装 ffmpeg" 用同一 `DATA` 目录另起第二实例, 被 T-20261216-01 P1-1 单实例锁拒绝 (期望第二实例可启动并回 501), 本次 68/1 且连续多次一致. 这是 P1-1 行为与既有夹具的预期冲突, 属真实回归缺口. 管理者决定另立任务 `T-20261216-06`: (a) 评估并最小修正 `transcodecheck.mjs` 第 9 节夹具 (例如第二实例使用独立临时 `DATA` 目录, 或先停止首实例), 不削弱产品锁行为, 保持该节仍验证 "无 ffmpeg 时回 501"; (b) 为 `admit.mjs`, `refusecard.mjs`, `transcodecheck.mjs` 等未隔离日志的既有测试补 `LANSHELF_LOG_DIR`/`LOCALAPPDATA` 临时目录, 防止写真实日志; (c) 复跑相关套件并核对真实 logs/ 不变.
- D4: `ARCHITECTURE.md` 与 `CONFLICTS.md` 文首 "最后核对" 日期未更新, 属文档时点, 不阻断.
- 原计划第 3 阶段剩余第四项模块边界 `task-registry` 仍未开始; `cleanOldThumbs`/`runAutoClean`/`autoCutoffMs`/`expiredCache`/`anyAutoOn`/`fmtBytes` 仍在 `server.js`. 待 T-20261216-06 收口后另立任务执行; 第 4 阶段架构重构仍延后.
- 既有 `CONFLICTS.md` 17 个 `open` 项仍未处理.

## 未做事项

- 未执行 git 提交或推送; 除上述恢复 admin-audit.log 到事件前状态外, 未改真实配置, 真实缓存或运行中服务; 默认全量, 浏览器组未重跑.
