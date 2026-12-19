# T-20261218-10 Q-07 报告 (部分实施 + 真实浏览器行为验证)

日期: 2026-12-18 19:38 +08:00
状态: running, 先行修复, SyncBus 域失败态/退避/可见重试与真实浏览器回归已完成; 域 store 模块化与显式外壳完整化仍未实施, 整体 Q-07 未验收.

## 1. 已实施行为 (`public/index.html`)

- 设置页快捷键隔离: 全局 keydown 首行 `if (SET_DOC) return;`, `/settings` 独立文档中 F5 为浏览器原生 reload, `t`/`/` 等主页快捷键不串入; 主页 F5 软刷新与快捷键行为保留.
- dirty 草稿保护: `spSyncMarkDirty` 不再设置 30 秒自动清标定时器, 记录 `data-sync-dirty-key`; `spSyncClearDirty` 按 id/name/随机 key 删除 `SyncBus.dirtyAt`; 写请求成功只清与本次提交路径对应的域 (search/play/cache/users/admin/folders), 未知域只释放渲染.
- 手动切回分区同样经过 dirty 门: `spLoadSec('cache')` 在 `spSyncRenderHeld('cache')` 为真时不直接 `spRenderCache()`, 而是标记 `renderQ.cache.held` 并返回, 待提交/显式清标后由 `spSyncRenderRelease` 补画; 未提交节点/值/dirty 标记保留, 不遗留孤立 `dirtyAt` 键.
- 身份清理: `spAuthClear` 清空 `SP.auth`, `SP.admin`, `SP.adm`, `SP.sess`, `SP.admTarget`, `SP.admUnit`, `SP.audit.health`, 丢弃 `SP.cfg.admin` 身份权限仅保留 `remoteEnabled`, 并清 `SP.cfg.me` 的 `user/role/admin` 保留 `viaLocal`; `spLogout` 先携 sid 调 `/api/admin/logout` 再断 SSE/清本地/重取基础配置 (重取后 `me.user` 为仍有效的内容登录账号, `role=null/admin=false` 为正确语义); `spFetch` 401 仅在原本带管理员身份或残留管理员态时重画登录条, 避免未登录错误口令销毁 `#apErr`; 自踢 [全部下线] 分支先 `spSyncDisconnect('logout')` 再 `spAuthClear`, 重登可建立新 SSE.
- `#srAnnounce` 位于 `SP:SETDOM` 内, 设置页 `#setPage` 内存在且 `announce()` 可写.
- SyncBus 域失败态/退避/可见重试 (本轮新增): `spSyncTick` 跳过 `retryAt` 窗口内的 snapshot 域; `spSyncRun` 成功后清 `fail/retryAt`, catch 记录 `spec.fail = { msg, count, at }` 并给 snapshot 设指数退避 `retryAt` (1s 起, 上限 15s), once 沿用 `spSyncBackoff`; finally 更新 `#spSyncFail` 告警条 (域失败才创建于 `#setPage .sp-main` 首部), 显示失败域与错误文案及 [重试] 按钮; 点击重试清失败并 `spSyncKick`; `spSyncLeave`/`spSyncStop` 清失败状态, 全局 leave 隐藏告警条. CRLF 21845 -> 21899, 顶层函数仍 658.

## 2. 真实浏览器测试

### 2.1 `test/q07behavior.mjs` (既有 125 条)

- `/settings` 独立文档按钮焦点与 body 焦点 F5 原生 reload, `t`/`/` 不触发主页动作; 主页 F5 与 `t` 回归.
- dirty 输入切分区, 外部广播重画被挂起; 切回 cache 保留节点/值/dirty, `renderQ.cache.held=true`, 无孤立 dirtyAt; `spSyncMarkDirty` 无 setTimeout.
- search/play/cache 三域保存只清本域 dirty; 无 id/name 随机 key 也能清除.
- `spLogout`, 401, 用户会话行 [下线], `spSyncAuthLeave`, `kickothers` 自踢与重登 SSE.
- `#srAnnounce` 位置/属性/announce 可用.

### 2.2 `test/q07syncfail.mjs` (本轮新增 14 条)

真实 headless Chrome + 临时隔离实例 (随机端口/临时数据/无账号口令). 断言: 注入 `/api/searchcfg?probe=1` 失败后 `spec.fail.count=1` 与错误文案一致, `retryAt > now`; `#spSyncFail` 可见, 含 `searchcfg` 与错误文案, 有且仅有一个按钮; 解除注入点击按钮后 `fail=null`, `retryAt=0`, 告警条隐藏, `SP.search` 来自真实服务端, 页面零未捕获异常.

## 3. 实测

| 命令 | 结果 |
| --- | --- |
| `node test/q07syncfail.mjs` | 14 通过 / 0 失败 |
| `node test/q07behavior.mjs` | 125 通过 / 0 失败 |
| `node test/syncaliascheck.mjs` | 58 通过 / 0 失败 (CRLF 21899) |
| `node test/syncgatecheck.mjs` | 31 通过 / 0 失败 |
| `node test/syncwiringcheck.mjs` | 40 通过 / 0 失败 |
| `node test/sputilcheck.mjs` | 301 通过 / 0 失败 |
| `node test/runall.mjs --iso --only=q07behavior,q07syncfail,syncaliascheck,syncgatecheck,syncwiringcheck,sputilcheck,setcheck,setovroot,dlgback,guardback,logpoll,sbrealtime` | 12/12 通过, 7m24s, exit 0; setcheck 658/0 |

`q07syncfail` 已登记 runall SUITES (`base:false`).

## 4. 未完成

- 域 store: 数据域仍以 `SP` 字段 + `SyncBus.specs` 状态存在, 未抽成独立域 store 模块/对象; 各分区内部的加载/错误空态 (而非仅全局告警条) 未逐个实现.
- 显式宿主外壳完整化 (槽位声明/共享工具边界) 未做.
- 独立验收未出具.

## 8. 续做 (2026-12-19 21:24 +08:00): Q-07 显式宿主外壳 - 服务端必需节点清单与校验

- `server.js`: 新增 `HOST_SHELL_NODES` (home: `status`, `main`, `toast`; settings: `setPage`, `spAuthBar`, `toast`, `srAnnounce`) 与 `validateHostShell(template)` (按 id 正则检查 div/main 节点), `validateHostShellOnce(rec)` 按 etag/size/mtimeMs 缓存结果 (命中路径不重复扫描全文, 满足 docacheck < 0.2ms); `serveSettings` 开头先校验模板, 缺失任一必需节点时 log 警告并回 500 `设置页模板损坏`.
- `serveSettings` 组装独立文档时, 除 `#toast` 外再从模板原样搬一份 `#srAnnounce` (live region) 进设置页外壳, 不再依赖它恰好位于 SP:SETDOM 内; 模板缺失时已被 validateHostShell 拒绝.
- 说明: 这是 Q-07 "启动时校验宿主必需节点, #toast/#srAnnounce 等纳入显式外壳" 的服务端部分; 前端域 store 模块化,各分区专属错误空态,完整显式宿主外壳 (HOST 调度/事件拆分) 仍未完成.
- 实测 `[实测]`: `node --check server.js` exit 0; `node test/docacheck.mjs` 36/0 (首次实现未缓存使 /settings 命中路径 p50~1.7ms 超 0.2ms 判据失败 2 条, 加 validateHostShellOnce 缓存后恢复); `runall --iso --only=docacheck,doc,q06routes,q07behavior` 9/9 (31.0s, q07behavior 125/0, q06routes 948/0); `runall --tier=quick` 9/9; `packagesmoke` 46/0; `fwlint` 666 零全角. Q-07 宿主外壳校验后复跑完整门禁 `node tools/dev/gate.mjs --full` (21:22 启动, 约 20m40s, exit 0): 日志 `docs/work/T-20261218-08/gate-full-2026-12-19g.log`, runall `check-2026-12-19T13-22-42.log`; quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full ok 1240.1s `COUNTS selected=83 passed=82 failed=0 skipped=1` (唯一 skipped `p1check` 无 LS_PASS 按设计), gate done failed=0; docacheck 36/0 随全量通过.