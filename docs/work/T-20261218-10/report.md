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
## 15. P2 续做 (2026-12-20 04:35-05:00 +08:00, lead 作为 admin-gate 自主推进): Q-07 D1-D3 第 1 步

- D1 域 store: 新增 public/sp-stores.js (`createSpDomains({ sp, merge, stable, skip })`), 8 个域对象 config/cache/search/admin/folders/users/audit/identity, 每个有 fields/initial/state/signature/reset 及对应 apply 命令 (applyThumb 保留 auto 逐类深并; applySridx/applyEverything/applySearchCfg; applyAdm/applySess; applyRoots/applyBrowse; users.apply; audit.applyHealth). public/index.html 在 SP 之后新增 `const SP_DOMAINS = createSpDomains({...})`, SyncBus 各 spec 的 apply 改为调用 SP_DOMAINS 对应命令 (不再在 spec 内直接写 SP); spAuthClear 改为 `SP_DOMAINS.identity.reset()` (sessionStorage 清除仍留在 index). sp-stores.js 由 index.html 与 serveSettings 注入 `<script src="/sp-stores.js"></script>`, server.js 静态服务 /sp-stores.js, package.mjs 白名单加入.
- D2 分区状态条: 新增 public/sp-shell.js (`resolveHost`, `firstFailure`, `createShell`), createShell.notice(sec,text,kind) 在分区头部后插入 `#secNotice-<sec>` (.sp-warn.sp-sec-notice, role=status) 带 [重试] 按钮; clear(sec) 隐藏. spSyncRun finally 中: spec.fail 时按 spec.hadData 区分首次失败 ('加载失败') 与刷新失败 ('刷新失败, 显示的是上次数据', kind=stale), 本分区所有 spec 无失败时 SHELL.clear; 成功且 apply 执行后置 spec.hadData=true. spLoadSec catch 也写 SHELL.notice(..., 'error'). 与既有 #spSyncFail 全局告警条并存.
- D3 显式宿主: `const HOST = resolveHost(SET_DOC)` 定义在 SET_DOC 之后 (修复过一次 TDZ: HOST 原定义在 8531 行晚于 6642 行的顶层分支导致 ReferenceError, 已移到 869 行); index.html 中所有宿主分支与顶层事件绑定守卫 (灯箱/面包屑/菜单/快捷键/bootShared/bootSettings/openSetPage/closeSetPage/pageshow/bgchip/#set 历史分支) 改为 `HOST === 'settings' | 'home'`; init 调度 `if (HOST === 'settings') { await bootSettings(); return; }`. 仍保留 SET_DOC 作为 HOST 的输入与 3 处 else 块注释.
- 测试: 新增 test/q07stores.mjs 36/0 (多域 apply/reset/signature 对照, identity reset 语义, 假 DOM 下 SHELL.notice/clear/retry, 源码接线断言), 登记 runall SUITES. syncaliascheck CRLF 基线 21913 -> 21920; syncgatecheck SP.admin 写点 3 -> 2 (index 内 2 处, 清理迁到 sp-stores.js); setcheck 三处宿主形状断言改认 HOST 形态; selftest 桩服务增加 /sp-shell.js 与 /sp-stores.js.
- 实测 [实测]: `node --check` server.js/public 两新脚本/两新测试 exit 0; q07stores 36/0; q07behavior 125/0; q07syncfail 14/0; docacheck 36/0; synclive 120/0; syncaliascheck 58/0; syncgatecheck 31/0; syncwiringcheck 40/0; sputilcheck 301/0; setcheck 658/0; capcheck 123/0; dlgback/guardback 完成; runall --tier=quick 9/9; packagesmoke 46/0; fwlint 675 文件零全角.
- 阶段门禁: 首轮 gate --full 运行期间仍在对 index.html 做 HOST 重构(并发编辑污染), 且一次 HOST 定义晚于顶层分支导致 TDZ (已修: HOST 移到 SET_DOC 之后第 869 行); 修正后的完整门禁 node tools/dev/gate.mjs --full (2026-12-20 05:19 启动, 约 20m47s) exit 0, 日志 docs/work/T-20261218-08/gate-full-2026-12-20d.log: quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full ok 1247.5s `COUNTS selected=86 passed=85 failed=0 skipped=1` (唯一 skipped p1check 无 LS_PASS 按设计), gate done failed=0. 中间 c 轮 exccheck 0/3 失败为 8804 端口被并发 test 占用 (EADDRINUSE, 事后单独复跑 24/0 三次通过), 非产品缺陷.
- 取舍说明: D1 为纯数据层 store 对象 (不拆成独立 ES 文件), 调度/去重/生命周期仍归 SyncBus; D3 未把顶层事件注册按宿主拆成独立 boot 模块, 而是统一用 HOST 显式分流 (改动面可控, 既有形状测试最小同步).

## P6 续做 round 15 (2026-12-20 14:50 +08:00): Q-07 残留 - hadData 随身份清理复位

- 问题: Q-07 P2 复验附注列出 "hadData 不随身份清理重置": SyncBus 各 spec 的 hadData 由 spSyncRun 成功加载后置 true, 但 spAuthClear 只调用 SP_DOMAINS.identity.reset() 清 SP 字段, 不清 spec.hadData; 身份切换/退出后新身份首次加载失败会沿用 true, 分区状态条误显示 "刷新失败" 而不是 "首次失败".
- 变更: public/sp-stores.js 新增顶层纯函数 resetSpecHadData(specs): 删除每个 spec 自有属性 hadData (只删该键, 不改 fail/seq/busy 等调度状态), 返回被清除的 spec 数, 对 null/空对象/非对象宽容返回 0; module.exports 同时导出 createSpDomains 与 resetSpecHadData (浏览器经典脚本下该顶层函数为全局). public/index.html 的 spAuthClear 在 SP_DOMAINS.identity.reset() 之后增加 `try { resetSpecHadData(SyncBus.specs); } catch (_) {}`; SyncBus 定义在 8444 行早于 spAuthClear 调用点, 无 TDZ. test/q07stores.mjs 导入 resetSpecHadData 并新增 4 条断言 (删除所有 hadData, 保留 fail/other 字段, null/空对象/非对象宽容, index.html 存在接线), 套件 38/0 -> 42/0.
- 实测: q07stores 42/0; q07behavior 125/0; q07syncfail 14/0; `runall --tier=quick` 9/9; `runall --iso --only=q07stores,q07syncfail,q07behavior,doc,packagesmoke` 10/10 (41.6s); node --check public/sp-stores.js 通过. 最终门禁与提交/CI 见后续补记.
- Q-07 仍余 (C-35 保持 open): jobs/conv 两 spec 仍直接写 SP; store.signature 运行期未接线; 无提交内真实浏览器状态条用例; D3 事件注册未按宿主拆独立模块 (统一 HOST 分流的取舍).
- CRLF 基线: index.html spAuthClear 新增 2 行 (注释 + try 调用), CRLF 行数 21920 -> 21922 (裸 LF 0); test/syncaliascheck.mjs 的基线断言同步更新为 21922, 套件 58/0. 首轮门禁 r 唯一失败 syncaliascheck 57/1 即该旧基线断言 (其余 91 支通过); 修正后单跑 syncaliascheck 58/0, 随后门禁 s 复跑见后续补记.
- 最终门禁 s [实测] (2026-12-20 15:07:30-15:28:49 +08:00, 1279s/21m19s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20s.log`): quick-static ok 4.6s 9/9, doc ok 4.0s 6/6, package-smoke ok 17.4s (packagesmoke 46/0), iso-full ok 1253.0s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 698 文件零全角, syncaliascheck 58/0, q07stores 42/0, q07behavior 125/0, q07syncfail 14/0, setcheck 658/0, sputilcheck 301/0, syncwiringcheck 40/0, syncgatecheck 31/0, q09modules 44/0, q06routes 948/0, searchidxasync 88/0, searchservice 71/0, q10ui 13/0, logqueue 101/0. 此门禁在 hadData 修复, CRLF 基线同步与文档更新后运行, 全部通过; C11 提交 `8458705` (84587050a9692fb7821688c42b9d15e5b6be0db0, fix(Q-07): hadData 随身份清理复位 (P6 续做 round 15)) 已推送 origin/main; GitHub Actions lanshelf-gate run 50596660215 对该提交 completed/success (2026-12-20 15:30:57 +08:00). 本行由随后的 docs-only 提交补记.

## 16. C-35 收口 (2026-12-21 02:55 +08:00): D1/D2 残余关闭, D3 取舍经 admin-gate 书面接受

- 背景: C-35 剩余 4 项: jobs/conv 直接写 SP, store.signature 运行期未接线, 无提交内真实浏览器状态条用例, D3 事件注册未按宿主拆模块. 甲方于 2026-12-21 将剩余工作计划指挥权与控制权授予 admin-gate (lead), 允许自主安排人员与书面取舍.
- D1 jobs/conv 走 store: public/sp-stores.js 的 cache store 新增 applyJobs(patch)/applyConv(patch), fields/initial/reset 纳入 jobs; applyConv 保留 thumb 为空时先建对象的语义. public/index.html 中 jobs/conv 两个 spec 的 apply 改为 SP_DOMAINS.cache.applyJobs/applyConv, 不再直接写 SP.jobs 或 SP.thumb.convActive.
- D1 signature 运行期接线: cache/search/admin/folders 的 signature(key) 按 domain key 拆分口径 (thumb/cleancfg/covercfg/playcfg/jobs/conv; searchcfg/sridx/everything; adm/sess; roots/browse); 14 个 snapshot spec (cleancfg/thumb/covercfg/playcfg/searchcfg/sridx/everything/jobs/conv/adm/sess/roots/browse/users) 由 state 派生改为 `sig: () => SP_DOMAINS.<domain>.signature('<key>')`; bgchip 不在本轮. 各域 skip 路径保持旧口径 (everything:checkedAt 等).
- D2 真实浏览器状态条用例: test/q07syncfail.mjs 14/0 -> 36/0; 新增覆盖 roots 刷新失败 (旧 SP.foldersSig 保留, kind=stale, 文案含真实错误且无 undefined, 单重试按钮), 点击分区重试恢复, 清理前先保持可见 stale 状态条再 spAuthClear 验证隐藏与 SHELL 清空, 清理后所有 spec 无 hadData 且首次失败用 kind=error/加载失败 标签. public/index.html spAuthClear 遍历 SP_EL 调 SHELL.clear 隐藏已画出的分区状态条 (CRLF 21922 -> 21923, 裸 LF 0); test/syncaliascheck.mjs CRLF 基线同步 21923 (58/0).
- D3 取舍书面接受: admin-gate (lead) 依据甲方授权接受最终形态为统一 `HOST = resolveHost(SET_DOC)` 显式分流, 主要宿主专属绑定按 HOST 跳过, 通用 document/window 委托共享; 不物理拆两份事件注册文件. 残余风险: 后续新增主页专属监听器或共享委托仍必须显式加 HOST 守卫; 不声称已拆独立事件模块.
- 独立验收: `docs/work/T-20261218-10/verdict-c35.md` 结论 [PASS] 接受 (accepted with notes), 建议 C-35 fixed; 附注 (第 5 段清前 notice 已隐藏导致断言接近空验证) 已按建议补测并由验收者复跑 q07syncfail 36/0 后追加第 6 节记录. 附注: spAuthClear 暂不清 spec.fail/retryAt 与全局 #spSyncFail, 属既有行为残余风险; 不阻塞.
- 实测 [实测]: q07stores 70/0; q07syncfail 36/0; q07behavior 125/0; synclive 120/0; syncaliascheck 58/0; 验收者隔离 setcheck 658/0; 完整门禁 a (2026-12-21 02:33:04-02:54:26 +08:00, 1282003ms/21m22s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-21a.log`): quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full 1255.4s selected=92 passed=91 failed=0 skipped=1 (唯一 skip p1check 按设计无 LS_PASS), gate done failed=0; fwlint 705 文件零全角 (当时含 E4 未提交产物与 verdict 文件).
- 说明: 该门禁运行在工作区同时包含 C-35 与 E4 开发工具/产物时; C-35 提交仅包含相关源码/测试/verdict/文档, E4 工具与产物另提交. C-35 状态 fixed; 提交/CI 见后续补记.- 提交与 CI: C-35 收口提交 `833c32b` (833c32b7e10e0933a4ce4d5c6bc1f478da07bf16) 已推送 origin/main; GitHub Actions lanshelf-gate run 50666143622 对该提交 completed/success (2026-12-21 02:57 +08:00). 本行由随后的 docs-only 提交补记.
- 文档与 CI 补记: C-35 后 docs-only 提交 e8b8c11 (e8b8c11a0e84fc6f99156f08cb8ab99ffa1ca354) 已推送 origin/main; GitHub Actions run 50666421482 success (2026-12-21 02:59 +08:00). Q-09 提交 2656f09 run 50672636669 success; E4 提交 c346913 run 50672666844 success.
