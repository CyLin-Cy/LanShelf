# T-20261216-03 验收结论

任务编号: T-20261216-03

复核人: verifier-05 (独立验收, 只读)

复核时间: 2026-12-16 03:11 +08:00

结论: [PASS] 接受

## 1. 复核依据

开工时按任务要求读取: `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261216-03/brief.md`, `docs/work/T-20261216-03/report.md`, `docs/work/T-20261216-02/manager-close.md` (第 15 至 19 行: 只做 `config-store` 第一项, 其余三项另立任务, 第 4 阶段仍延后), 以及桌面原始计划 `LanShelf-分阶段整改计划-2026-12-16.md` 第 3 阶段 (第 155 至 174 行: 先修并发问题, 并开始提取四个模块边界) 与第 4 阶段 (第 176 至 186 行). 同时读取了 `git status`, `git diff`, 当前 `server.js`, `src/config-store.js`, `test/configstore.mjs` 与回滚快照. 旧注释, 旧归档, 聊天摘要只作线索, 以下事实均以当前源码, 实际运行结果和磁盘为准.

## 2. 改动范围与基线核对 [实测]

- HEAD 仍为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `git diff --cached --name-only` 为 0 行, 未暂存, 未提交.
- `backup/rollback-T-20261216-03/MANIFEST.json` (带 UTF-8 BOM) 记录 `task=T-20261216-03`, `phase=pre-extract`, `generatedAt=2026-12-16 02:57:16 +08:00`, 7 个条目. 逐条对快照文件重算 SHA-256 与字节数: 7/7 一致.
  - `server.js` 快照 779495 字节, SHA-256 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`, 与 brief 基线一致.
  - 其余 6 份快照 (`test/runall.mjs`, `test/docacheck.mjs`, `test/trayhealthcheck.mjs`, `test/commentlint.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`) 哈希与字节数均与清单一致.
- 当前 `server.js` 779391 字节, SHA-256 `CD76EBE8DDB46F151399437005D13550670CA2651FC2083D8D65C676954D6256`, 与快照不同.
- `git diff --no-index --stat` 快照 vs 当前 `server.js`: 1 个文件, 14 插入 / 22 删除. 逐 hunk 核对, 差异仅四类: 顶部 `require('./src/config-store')` 与 `createConfigStore({ onWritten, log })` 创建; `writeFileAtomic` 改为一行转发并更新注释; `persistCfgOrThrow` 改为一行转发并更新注释; `sendCfgSaveError` 改为一行转发. 无其他产品函数体, 路由或归一化规则改动. (相对 HEAD 的其余 diff 属于先前任务的未提交改动, 快照已包含它们, 不计入本任务.)
- 以快照生成时刻 02:57:16 为界, 工作区 (排除 `.git`) 之后被修改或新增的文件只有: `docs/work/T-20261216-03/brief.md`, `src/config-store.js`, `server.js`, `test/docacheck.mjs`, `test/trayhealthcheck.mjs`, `test/commentlint.mjs`, `test/configstore.mjs`, `test/runall.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/work/T-20261216-03/report.md`, 以及本结论 `verdict.md`. 均在 brief "允许修改的文件" 范围内. `src/` 下只有 `config-store.js` 一个文件.
- 既有测试 `test/p0fix.mjs` (mtime 00:06:12), `test/p0-gate.mjs` (00:54:13), `test/p1lock.mjs` (02:38:34), `test/cachecheck.mjs` (02:50:53), `test/trimplan.mjs` (00:06:12) 的 mtime 均早于本任务快照时刻, 本任务未改. `AGENTS.md`, `CHANGELOG.md` 等的改动同样早于本任务.
- 与快照逐文件 diff:
  - `test/runall.mjs`: 仅新增 1 行注释与 1 条 `configstore` 登记 (`groupOnly: true`), 位于 `p1lock` 之后.
  - `test/docacheck.mjs`: 仅新增 1 行注释与 `fs.cpSync(path.join(ROOT, 'src'), path.join(appDir, 'src'), { recursive: true })`.
  - `test/trayhealthcheck.mjs`: 仅新增 1 行注释与 `fs.cpSync(path.join(ROOT, 'src'), path.join(app, 'src'), { recursive: true })`.
  - `test/commentlint.mjs`: 仅新增 `src/` 扫描段 (注释 + try 块, 将 `src/*.js|mjs` 追加到 `CODE_FILES`).
  - `docs/current/ARCHITECTURE.md`: 仅第 3 节追加 `src/config-store.js` 一条 (1 行).
  - `docs/current/CONFLICTS.md`: 仅文件末尾追加 "模块边界提取记录 (T-20261216-03)" 标题, 表头与 M-1 一行, C-01 至 C-20 未改.

## 3. 源码复核 [读码]

### 3.1 模块独立性与注入

- `src/config-store.js` 为 CommonJS, `'use strict'`, 唯一依赖 `require('fs')`, 无第三方依赖, 不 `require` 或引用 `server.js`.
- 模块内不出现 `syncBroadcastForFile`, `FILE_SYNC_KEYS`, `broadcastInvalidate`, `log` 等 `server.js` 私有符号. 三个依赖全部由 `createConfigStore({ fsImpl, onWritten, log })` 注入; 模块只导出 `{ createConfigStore }`.
- `server.js` 顶部创建 `configStore` 时注入 `onWritten: (file) => syncBroadcastForFile(file)` 与 `log: (...a) => log(...a)`; 转发 `sendCfgSaveError` 时把自身的 `sendError` 作为第三参传入.

### 3.2 与提取前快照逐语句对照

提取前原文取自 `backup/rollback-T-20261216-03/server.js` 的 `writeFileAtomic` (第 922 至 934 行), `persistCfgOrThrow` (第 3873 至 3882 行), `sendCfgSaveError` (第 10514 至 10517 行).

- `writeFileAtomic(file, body)`: 原实现 `const tmp = file + '.tmp'; try { fs.writeFileSync(tmp, body, 'utf8'); fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }`, 之后 `try { syncBroadcastForFile(file); } catch (e) { log(...) }`. 模块实现结构逐语句一致, 只把 `fs` 换成注入的 `fsImpl`, 把广播与日志换成 `onWritten` / `logFn`, 日志文案仍为 `sync commit error: ${e && e.message ? e.message : e}`. 写临时文件与改名都在同一 try 内; 任一步失败都尝试 `unlinkSync(tmp)` 并原样 `throw e`; 清理自身的异常被空 catch 吞掉, 不覆盖原始错误; 成功后才调用广播, 广播异常被捕获且只记日志.
- `persistCfgOrThrow(label, writer, cfg)`: 成功时 `writer(cfg)` 后直接返回 `undefined`; 失败时 `msg = 写入 ${label} 失败: ${e && e.message ? e.message : e}`, 先 `logFn(msg)`, 再抛 `new Error(msg)` 并设 `httpStatus = 500`, `httpMessage = msg`. 与快照一致.
- `sendCfgSaveError(res, e, sendError)`: `e && Number.isInteger(e.httpStatus)` 时返回 `sendError(res, e.httpStatus, e.httpMessage || '配置写入失败')`, 否则 `throw e` (原样抛出同一值). `server.js` 的两参包装只做 `return configStore.sendCfgSaveError(res, e, sendError)`, 与原两参签名一致.
- 仅存在于模块独立使用场景的差异: 未注入 `onWritten` 时跳过广播, 未注入 `log` 时静默; `server.js` 始终注入两者, 因此产品路径无行为差异.

### 3.3 TDZ 与初始化顺序

- `server.js` 顶部第 39 行创建 `configStore` 时只保存箭头函数, 不求值 `syncBroadcastForFile` 或 `log`; 两者又都是函数声明 (提升), 因此创建时刻不触发 TDZ.
- 用脚本枚举 `server.js` 全部 438 个函数体中对三个迁移函数的调用: 均位于函数体内 (`writeRootsFile`, `setBrowseOpts`, `writeUsersFile`, `writeAdminCfg`, `writeThemeCfgFile`, `setThemeCfg`, `writeSearchCfgFile`, `setSearchCfg`, `writeIdxSidecar`, `saveSearchIdx`, `writeCoversFile`, `writeThumbCfgFile`, `setThumbCfg`, `extractExtSubtitle`, `extractSubtitle`, `handle` 及三个转发函数), 无顶层调用; `main()` 在文件末尾第 14010 行才被调用, 此时所有顶层 const/let 已初始化.
- 启动期写默认配置发生在 `main()` 内, `FILE_SYNC_KEYS` (第 3855 行) 与 `syncReady` 闸门均已就绪; `log` 内部有 `if (syncReady)` 闸, 早期调用不会经 `broadcastInvalidate` 触碰未初始化的 `syncPendingKeys` 等常量. 与提取前调用结构相同.
- 真实临时实例 (见第 5 节) 与 `docacheck`, `trayhealthcheck`, `p0fix`, `p1lock` 等子进程套件均正常启动并完成写盘, 未观察到 ReferenceError 或启动失败.

### 3.4 调用点行为

- `writeFileAtomic` 的 15 个调用点 (folders, browse, users, admin, theme, search, search.idx.meta, search.idx, covers, thumbs, 两处字幕 meta) 签名与返回不变, 全部仍走同一原子写与广播逻辑.
- `persistCfgOrThrow` 仅由 `setThemeCfg`, `setSearchCfg`, `setThumbCfg` 调用, 三者仍是先落盘成功后提交内存, 失败抛错由路由层 `sendCfgSaveError` 转 500. 相对快照这三个 setter 无改动.
- `sendCfgSaveError` 的调用点为 `/api/thumbcache`, `/api/playcfg`, `/api/searchcfg` 的 catch 分支, 行为不变.

## 4. 实际执行的命令与结果 [实测]

环境: Windows, Node v26.15.0, 工作目录 `E:\LanShelf`, 时间 2026-12-16 03:01 至 03:09 +08:00.

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `node test/configstore.mjs` | 0 | 14 组, 48 通过 / 0 失败 |
| `node test/runall.mjs --only=configstore` | 0 | SUMMARY 1/1 通过, configstore 48 通过 / 0 失败 |
| `node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore` | 0 | SUMMARY 4/4 通过, 1m10s; p0fix 75/0, p0gate 54/0, p1lock 52/0, configstore 48/0 |
| `node test/p0fix.mjs` | 0 | 75 通过 / 0 失败 (含 P0-2 写盘失败注入 500 且内存磁盘保持旧值, P0-4 启动清理) |
| `node test/p0-gate.mjs` | 0 | 54 通过 / 0 失败 |
| `node test/p1lock.mjs` | 0 | 52 通过 / 0 失败 |
| `node test/fwlint.mjs` | 0 | `[ok] fwlint 317 文件, 零全角` |
| `node test/runall.mjs --only=doc` | 0 | SUMMARY 6/6 通过, 4.2s; commentlint 违规 5 处 (基线 32), fwlint 317 文件零全角, versionlint, themelint, partlint, changeloglint 通过 |
| `git diff --check` | 0 | 无输出 |
| `node test/docacheck.mjs` | 0 | 通过 36 条, 失败 0 条 (临时 appDir 带 src/ 启动并完成埋点) |
| `node test/trayhealthcheck.mjs` | 0 | 通过 36 条, 失败 0 条 (临时 app 带 src/, 托盘真机链路与健康重启通过) |
| `node test/admcheck.mjs` | 0 | 66 通过 / 0 失败 |
| `node test/admsec.mjs` | 0 | 212 通过 / 0 失败 |
| `node test/synclive.mjs` | 0 | 通过 120 / 失败 0 (FILE_SYNC_KEYS 解析仍成立) |
| `node test/cachecheck.mjs` | 0 | 98 通过 / 0 失败 |
| `node test/trimplan.mjs` | 0 | 51 通过 / 0 失败 |
| `node test/admit.mjs` | 0 | 21 通过 / 0 失败 |
| `node test/capcheck.mjs` | 0 | 通过 26 / 失败 0 |
| `node test/shutdowncheck.mjs` | 0 | 通过 46 条, 失败 0 条 |
| `node test/versionlint.mjs` | 0 | `[ok] versionlint 1.10.1 (两处定义一致)` |
| `node test/changeloglint.mjs` | 0 | `[ok] changeloglint 4 项通过, 0 处违规` |

补充核对:

- `node test/commentlint.mjs` 单独运行时退出码为 1, 这是该工具对存在违规的既有设计; runall 的 doc 组按 `baseline: 32` 判定通过. 输出为 5 处违规 (public/index.html 两处, test/measure-q1.mjs 两处, test/setcheck.mjs 一处), 均非本任务文件; 另用同一构造逻辑核对 `CODE_FILES` 共 102 个文件, 含 `src/config-store.js`, 该文件内无全角标点, 违规数 5 不超过基线 32.
- 真实数据隔离: 运行前对 `logs/` (5 个文件) 与 `config/` (8 个文件) 记录 SHA-256, 字节数, mtime; 在首批套件后, `cachecheck` 单独前后, 以及全部套件结束后三次比对, 均无差异. `cachecheck` 前后真实 `logs/` 与 `config/` 哈希与 mtime 不变.
- 运行中服务 PID 10724 与 16420 在验收开始与结束时均存活, 启动时间未变, 未被触碰或终止.
- 本验收者未执行 `git add`, `git commit`, `git push`, 未改产品, 测试, 契约, 配置; 只新增本 `verdict.md`.
- 写入本 `verdict.md` 后复跑 `node test/fwlint.mjs` (318 文件, 零全角, 退出码 0) 与 `node test/runall.mjs --only=doc` (SUMMARY 6/6 通过, 4.3s, commentlint 违规 5 处, fwlint 318 文件, 退出码 0), 均通过.

## 5. 独立探针 [实测]

探针脚本只放在系统临时目录 `%TEMP%\v05-e1675b22`, 结束后删除; 服务实例只用系统临时数据目录, 临时缓存, 临时日志, 临时 LOCALAPPDATA, 绑定 127.0.0.1 的随机高位端口, 不接触真实 `config/`, 缓存或日志.

### 5.1 模块直接加载

- 默认 `fsImpl`: 向临时目录写入 `a.json`, 内容正确, 无 `.tmp` 残留; 注入 `onWritten` 抛 `Error('boom')` 时写入成功且日志为 `sync commit error: boom`.
- 不传任何依赖 (`createConfigStore()`): 写盘成功, 无回调也可用; 返回对象含三个函数.
- `onWritten` 抛非 Error 值 `'raw'`: 日志为 `sync commit error: raw`.
- 目标路径为已存在的非空目录 (真实 rename 失败): 抛出 `EPERM`, `.tmp` 已清理, 目标目录保持.
- `persistCfgOrThrow`: writer 抛 `Error('inner')` 时得到 `httpStatus=500`, `httpMessage=写入 x.json 失败: inner`.
- `sendCfgSaveError(res, null, ...)`: 原样抛出 `null`, 不调用 sendError.
- `require('src/config-store.js')` 导出键只有 `["createConfigStore"]`.

### 5.2 真实 `server.js` 临时实例 (P0-2 与广播)

- 正常模式 (端口 39514, 子进程 pid 284): `POST /api/thumbcache` `{action:"video",seconds:7}` 回 200, `thumbs.json` 磁盘 `videoSecond=7`, 无 `.tmp`; `GET /api/thumbcache` 返回 7. `POST /api/searchcfg` 设 `resultMax=654` 回 200, `search.json` 磁盘为 654, `GET /api/searchcfg` 返回 654.
- 故障注入模式 (端口 39299, 子进程 pid 19176): 只在临时数据目录把 `thumbs.json.tmp` 与 `search.json.tmp` 建成目录, 使 `writeFileSync` 失败. `POST /api/thumbcache` `{action:"video",seconds:9}` 回 500, 响应 `{"error":"写入 thumbs.json 失败: EISDIR: illegal operation on a directory, open '...\\thumbs.json.tmp'"}`; 磁盘 `thumbs.json` 仍为旧值 4, `GET /api/thumbcache` 内存仍为 4. `POST /api/searchcfg` 设 `resultMax=777` 回 500, 错误形如 `写入 search.json 失败: EISDIR...`; 磁盘与 `GET /api/searchcfg` 仍为 500. 两份 JSON 字节级未变. 临时服务 `server.out.log` 中出现两条与响应一致的 `写入 <label> 失败: <msg>` 日志. 删除注入目录后再次 `POST video=11` 回 200, 磁盘为 11, 证明失败路径未破坏后续写入.
- 广播观测 (端口 42968, 子进程 pid 17608): 通过 `GET /api/sync/events` 建立 SSE. 保存 `video=4` 成功后收到 `{"keys":["thumb","cleancfg","playcfg","log","audit"]}`; 再保存 `video=8` 成功后再收到同类 key 帧; 注入 `thumbs.json.tmp` 目录后保存 `video=9` 回 500, 该窗口只收到日志/审计产生的 `{"keys":["log","audit"]}`, 无 `thumb` 等写盘广播 key; 磁盘不变. 恢复后保存 `video=12` 回 200, 磁盘 12, 再次收到 `{"keys":["thumb","cleancfg","playcfg","log","audit"]}`. 说明成功写盘后广播回调确实被调用, 写盘失败不触发广播.
- 三个临时服务实例均经 `/api/shutdown` 正常退出 (子进程 exit code 0), 临时目录已删除; 验收结束时 `%TEMP%` 下无 `v05-srv-*`, `v05-sse-*`, `v05-mod-*`, `lanshelf-configstore-*` 残留, 也无本次套件遗留的 node 子进程 (仅 10724 与 16420 两个真实服务).

## 6. 文档与契约一致性 [读码] + [实测]

- `docs/current/ARCHITECTURE.md` 第 3 节新增条目所述: 模块承载 `writeFileAtomic`, `persistCfgOrThrow`, `sendCfgSaveError`; 通过 `createConfigStore({ fsImpl, onWritten, log })` 注入文件系统, 广播回调与日志; 不读 `server.js` 私有状态; `server.js` 保留同名薄转发; 归一化, 配置读取与内存缓存提交仍在 `server.js`; `docacheck` 与 `trayhealthcheck` 临时副本复制 `src/`. 均与源码和实测一致.
- `docs/current/CONFLICTS.md` 追加的 M-1 行所列修改证据与验证数字, 经本次复跑逐项核对一致 (见第 4 节). 追加内容只涉及新记录, C-01 至 C-20 及既有 P0/P1-1/C-20 记录原文未动.
- 非阻断观察项 (不构成缺陷, 无需修订):
  - N1: 报告与 M-1 写 `fwlint 316 文件`; 本次在写入本结论前实测为 317, 写入后复跑为 318 (退出码 0, 零全角). 原因是该数字随工作区文件数变化, 报告写入 (03:00:20) 晚于员工运行 fwlint, 新增的报告文件与 `verdict.md` 本身各使计数加 1. 属时点快照数字, 不是不一致缺陷.
  - N2: `ARCHITECTURE.md` 与 `CONFLICTS.md` 文首 "最后核对: 2026-12-15" 未更新为 2026-12-16; brief 只要求追加本任务记录, 未要求改文首日期.
  - N3: `docs/work/T-20261216-03/status.md` 尚未落盘; 按治理协议由管理者维护, 不属于员工交付物与本次验收标准.
  - N4: `test/configstore.mjs` 与其他套件一致, 在 `NODE_TEST_CONTEXT` 下打印 SKIP 并退出 0; 需直接运行或经 `runall --only=configstore` 运行, 不属于本任务缺陷.

## 7. 验收标准 1 至 7 对照

1. 新增 `src/config-store.js`, CommonJS, 零第三方依赖 (仅 `fs`), 导出配置持久化基础设施并含原子写, 持久化错误包装, 保存错误响应转换与广播/日志/fs 注入点, 不读 `server.js` 私有状态. [实测]+[读码] 满足.
2. `server.js` 三个函数改为同名薄转发, 保持函数名, 参数, 返回/抛出语义, 日志文案与广播时机; 与快照逐语句等价, 无调用点行为变化, 无 TDZ 风险. [读码]+[实测] 满足.
3. `test/configstore.mjs` 覆盖原子写成功与失败清理, 广播回调异常不影响写盘成功, `persistCfgOrThrow` 错误字段与日志, `sendCfgSaveError` 有/无 `httpStatus` 分支; 既有 `p0fix` (含 P0-2 写盘失败注入), `p0-gate`, `p1lock`, `trimplan`, `admit`, `capcheck`, `admcheck`, `admsec`, `cachecheck`, `shutdowncheck` 复跑全部通过. [实测] 满足.
4. 依赖新模块的真实子进程测试 `docacheck`, `trayhealthcheck` 通过 (仅在临时副本复制逻辑补 `src/`); `versionlint`, `changeloglint`, `fwlint`, `runall --only=doc` 通过. [实测] 满足.
5. `test/runall.mjs` 登记 `configstore` 为 `groupOnly: true`, 不在默认全量选取条件内; `commentlint` 已纳入 `src/config-store.js`, 违规 5 处不超过基线 32. [实测]+[读码] 满足.
6. `docs/current/ARCHITECTURE.md` 与 `docs/current/CONFLICTS.md` 已追加本任务记录且与实现一致; HEAD 未变, 未暂存, 未提交; 真实 `config/`, `logs/` 与运行中服务未改. [实测] 满足.
7. 独立验收者复核结论 `[PASS] 接受`; 回滚基线 `backup/rollback-T-20261216-03/` 7 份快照与 `MANIFEST.json` 哈希可核对, 当前 `server.js` 与快照的差异仅为 `config-store` 提取. [实测] 满足.

## 8. 范围结论

- 本任务只提取 `config-store` 一项. `src/` 下无 `session-store`, `cache-policy`, `task-registry` 或其他新模块; `server.js` 的会话, 缓存策略, 任务注册, 归一化规则, 配置读取与内存提交均保持原样.
- 未做第 4 阶段重构: 无前端脚本拆分, 无同步总线脱离 DOM/SP, 无托盘监督器抽离, 无删除兼容路径.
- 未发现越界改动, 未发现顺带实现其他阶段事项.

## 9. 问题清单

- 缺陷: 无 (D1 及以后无条目).
- 要求修订: 无.
- 非阻断观察项见第 6 节 N1 至 N4.

## 10. 结论

[PASS] 接受. T-20261216-03 交付满足 brief 验收标准 1 至 7, 行为与提取前快照等价, 改动范围受控, 回滚基线可核对, 真实数据与运行中服务未受影响. 由管理者更新任务状态并结案.
