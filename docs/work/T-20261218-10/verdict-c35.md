# T-20261218-10 Q-07 C-35 独立验收结论

- 验收者: q07-c35-verifier
- 日期时间: 2026-12-21 02:30 +08:00
- 结论: [PASS] 接受 (accepted with notes)
- 基线: HEAD `c05e274` 加工作区未提交 C-35 改动 (6 个文件)
- 建议: 建议 C-35 fixed, 由 lead 将 D3 取舍与本轮证据同步到 `docs/current/CONFLICTS.md` C-35, `docs/current/ARCHITECTURE.md` 第 7 节, `docs/work/T-20261218-10/status.md` 与 `report.md`

## 1. 审查范围

只读核对以下资料, 当前源码与测试. 未修改产品或测试文件, 未执行 git commit/push, 未运行完整 `gate --full`, E4 基准或后台长任务. 仅写入本 verdict 文件.

- 治理与任务包: `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` 第 7 节 Q-07 条目, `docs/current/CONFLICTS.md` C-35, `docs/work/T-20261218-10/{brief.md,status.md,report.md,verdict-p2.md}`.
- 待验收 diff: `git diff` 中的 `public/index.html`, `public/sp-stores.js`, `test/q07stores.mjs`, `test/q07syncfail.mjs`, `test/syncaliascheck.mjs`, `test/synclive.mjs`.
- 只读产品辅助: `public/sp-shell.js`; 测试辅助: `test/setcheck.mjs`, `test/runall.mjs`.
- 并发 E4 产物与改动 (`tools/dev/bench-capacity.mjs`, `tools/dev/bench-longplay.mjs`, `docs/work/T-20261218-13/*`) 未读入评价, 未修改, 未纳入本轮验收范围.

## 2. 独立实测结果

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node test/q07stores.mjs` | `q07stores: 70 通过 / 0 失败` | 0 |
| `node test/q07syncfail.mjs` | `34 通过 / 0 失败` (真实 headless Chrome, 2249ms) | 0 |
| `node test/q07behavior.mjs` | `通过 125 / 失败 0` (真实 headless Chrome, 18928ms) | 0 |
| `node test/synclive.mjs` | `通过 120 / 失败 0` | 0 |
| `node test/syncaliascheck.mjs` | `通过 58 条, 失败 0 条` | 0 |
| `node test/setcheck.mjs` 经 `node test/runall.mjs --iso --only=setcheck` 隔离复跑 | `setcheck: 658 通过 / 0 失败` (2m38s/158516ms) | 0 |
| `node test/fwlint.mjs` | `[ok] fwlint 705 文件, 零全角` (写入本 verdict 后复跑; 此前一次为 703 文件零全角) | 0 |
| `node --check public/sp-stores.js`; `node --check public/sp-shell.js` | 两文件语法通过 | 0 |
| `git diff --check -- <6 个 C-35 文件>` | 无输出 | 0 |
| 独立读取 `public/index.html` | `CRLF=21923 bareLF=0 BOM=false` | 0 |

独立真实 headless Chrome 探针 (stdin 执行, 未落盘, 临时实例与临时 profile 已清理):

- 先触发 roots 刷新失败, 确认 `#secNotice-folders` 真实可见: `{"visible":true,"kind":"stale","text":"刷新失败, 显示的是上次数据: probe roots failure 重试","shell":true,"hasHad":true}`.
- 直接调用 `spAuthClear()` 后: `{"hidden":true,"text":"","shell":false,"hasHad":false}`.
- 说明 `spAuthClear` 对已画出的可见分区状态条确有隐藏效果, 同时清掉 `hadData` 与 `SHELL` 状态; [实测].

setcheck 尝试记录:

- 直接运行 `node test/setcheck.mjs` 默认连 `127.0.0.1:8799`, 当时 8799 没有服务, 得到 42/2 与 `openSetPage is not defined`; 属无效目标环境, 不计入产品结论.
- 第一次隔离运行得到 497/4 (exit 1, 1m30s), 失败集中在添加浮层/目录选择器读盘符卡片为 0 及随后的空节点读取. 当时并发 E4 基准占用大量 CPU/IO, 隔离服务日志在固定 1.3s 等待窗口内没有完成根 `/api/browse` 的盘符响应; `listDrives()` 需经 PowerShell `Get-CimInstance` (超时上限 6s). [推断] 为并发负载下盘符枚举时延超过测试固定等待. 失败路径不涉及 C-35 改动, 随即隔离复跑为 658/0.
- 手动 8799 缺失与首次隔离超时均保留真实数字, 未用复跑结果覆盖.

## 3. 逐项结论

| 项 | 结论 | 证据 |
| --- | --- | --- |
| D1 jobs/conv spec 直写 SP 残留 | PASS | [读码] `public/index.html` 的 jobs spec `apply` 调 `SP_DOMAINS.cache.applyJobs(patch)`, conv spec 调 `SP_DOMAINS.cache.applyConv(patch)`; 两 spec 的 `sig` 也已改走 `SP_DOMAINS.cache.signature('jobs')` 与 `signature('conv')`. 全文检索不再存在 `SP.jobs = patch.jobs` 或 `SP.thumb.convActive = patch.convActive` 的 spec 写点. [实测] `q07stores` 70/0 覆盖两写回与签名隔离. |
| D1 cache store 行为等价 | PASS | [读码] `public/sp-stores.js` 的 `applyJobs` 语义等同原赋值; `applyConv` 保持 `thumb` 不存在时建空对象并写 `convActive`; `cache.fields/initial/reset` 已纳入 jobs. `reset` 清除 jobs 仅在单测消费, 运行期 `spAuthClear` 走 `identity.reset`, 未改变身份清理字段集合. 其余非 spec 业务写点仍属既有 SP 直接写回边界, 不在本次 D1 残余范围. |
| D1 签名口径与 14 个 spec 接线 | PASS | [读码] 14 个 snapshot spec 全部以 `sig: () => SP_DOMAINS.<domain>.signature('<key>')` 接线, 唯一保留 `state` 派生的是非本次范围的 bgchip 域. 逐项对照旧 `state` 的域 key 与跳过路径: cleancfg 仍读 `SP.thumb` 且域为 cleancfg, conv 仍读整个 `SP.thumb` 且域为 conv, covercfg/playcfg 各自读专用槽, searchcfg 读 `SP.searchCfgSig`, sridx 读 `SP.search.status`, everything 读 `status.everything` 且仍跳过 `checkedAt`, adm/sess 分槽, roots/browse/users 分槽. 未发现签名口径漂移. [实测] `q07stores` 的 per-key 隔离断言与 `synclive` 120/0. |
| D2 hadData 身份清理复位与状态条隐藏 | PASS | [读码] `spAuthClear` 在 `SP_DOMAINS.identity.reset()` 后调用 `resetSpecHadData(SyncBus.specs)` 并按 `SP_EL` 键逐一 `SHELL.clear`. [实测] `q07syncfail` 34/0 验证清理后所有 spec 无自有 `hadData`; 独立 Chrome 探针验证可见 stale 状态条调用 `spAuthClear` 后变成 hidden=true, text='', `SHELL.secState` 为空. |
| D2 真实浏览器状态条回归 | PASS | [实测] `test/q07syncfail.mjs` 扩展至 34/0, 真实 headless Chrome 临时隔离实例覆盖: roots 基线已加载 hadData=true, 刷新失败保留旧 foldersSig 并显示 stale 文案与真实错误, 分区 [重试] 恢复隐藏, 身份清理移除 hadData, 清理后首次失败使用 error 标签, 全程 `window.__errs` 为空. |
| D1/D2 测试接线同步 | PASS | [读码]+[实测] `q07syncfail` 34/0, `q07stores` 70/0, `synclive` 120/0, `syncaliascheck` 58/0, `q07behavior` 125/0, 隔离 `setcheck` 658/0. |
| CRLF 与顶层结构 | PASS | [实测] 直接计数 CRLF 21923 / 裸 LF 0 / 无 BOM; `syncaliascheck` 主脚本 `vm.Script` 编译通过且 58/0; `git diff --check` 无输出; C-35 diff 仅涉及预期 6 个文件. |
| 身份清理/notice 既有路径 | PASS | [实测] `q07behavior` 125/0 通过登出, 401, 自踢/重登等既有用例; [读码] `spAuthClear` 新 clear 循环包在独立 try/catch 中, 非浏览器宿主与缺节点不影响清理主流程. |
| D3 HOST 显式分流取舍 | PASS (accepted with notes) | [读码] `const HOST = resolveHost(SET_DOC)` 紧跟 SET_DOC 且在首个顶层宿主分支之前; 顶层宿主专属分支与事件绑定按 `HOST === 'settings'/'home'` 显式跳过, 初始化由 `bootShared -> HOST === 'settings' ? bootSettings : bootHome` 分流; 通用 document/window 委托共享并依靠 HOST 守卫或缺失宿主节点自然空转. [实测] `q07behavior` 125/0 验证设置页 F5 为原生 reload, `t`/`/` 不触发主页动作, 主页 F5 与快捷键保留, 登出/401/自踢路径正常. |

## 4. D3 取舍意见

结论: 可以接受为 C-35 关闭范围, 当前未发现必须修复缺陷.

理由:

1. 统一 `HOST = resolveHost(SET_DOC)` 在脚本顶层最早宿主分支前定义, 设置页与主页的启动, 顶层宿主专属绑定和关键行为都有单一显式宿主判据; 用户可见契约已满足: `/settings` 不挂主页快捷键, F5 正常刷新, 两宿主只执行本宿主 boot, 共享 document/window 委托不改变另一宿主行为.
2. 该取舍以较小的改动面保留现有单脚本结构, 避免拆成两份事件注册文件后产生重复监听器, 注册顺序或行为漂移风险; 现有 q07behavior 与新增 q07syncfail 真实 Chrome 行为回归均通过.
3. 甲方已将计划控制权授予 admin-gate (lead), 只要在 `CONFLICTS.md` C-35 明确记录该最终形态及残余风险, 属于可接受的工程取舍.

残余风险与边界:

- 这是语义层面的显式 HOST 分流, 不是物理隔离的事件注册模块. 通用 document/window 监听仍会先注册再由 HOST 守卫或空节点短路; 后续新增主页专属监听器或共享委托时, 若漏加 HOST 守卫, 设置页仍可能多注册一个空转或误生效的处理器. 代码评审与新行为测试需继续盯住这一点.
- D1 仍是单脚本内的对象级 store, 非独立事件/store 模块; 源码形状断言在测试中仍占较大比例, 属 C-35 原始结构性债务的既知取舍, 未因本轮改动消失.
- `spAuthClear` 只清 `spec.hadData` 与分区状态条, 不清既有 `spec.fail/retryAt` 与全局 `#spSyncFail`; 若身份清理恰发生在失败提示期间, 全局告警条或退避窗可能保留到后续 leave/stop/成功. [读码] 该行为非本轮新增, 不阻断本次 C-35 关闭, 可在后续 notice 收口时统一处理.

## 5. 附注与非阻塞跟进

1. `test/q07syncfail.mjs` 第 5 段的 "spAuthClear hides existing section notices" 断言在调用 `spAuthClear` 前, 第 4 段重试成功已经隐藏并清空 `#secNotice-folders`, 故该断言本身对 `SHELL.clear` 循环是空验证. 产品代码已由本验收独立 Chrome 探针验证正确 (可见 stale 条 -> `spAuthClear` -> hidden=true, shell=false), 但建议补一条 "先保持可见状态条再调用 spAuthClear" 的真实浏览器回归, 防止后续误删循环.
2. `test/q07stores.mjs` 的 sign 隔离断言可继续强化 `conv` 与 `thumb` 在带 `indexAgeMs/freeBytes` 时的域差异, 当前产品实现按旧口径保留各自域 key, 无口径漂移; 本项不阻塞.
3. 文档同步属于 lead 的收尾职责: 当前 `CONFLICTS.md` C-35 与 `ARCHITECTURE.md` 第 7 节仍保留旧开放状态/旧计数, 需补记本轮 14 spec 签名接线, jobs/conv 走 cache store, q07stores 70/0, q07syncfail 34/0, q07behavior 125/0, synclive 120/0, syncaliascheck 58/0, 隔离 setcheck 658/0, CRLF 21923 裸 LF 0, 与 D3 取舍; 并将 C-35 状态改为 fixed.
4. `setcheck` 直跑依赖 8799, 本轮有效结果取自 `runall --iso --only=setcheck`; 后续验收应注明目标服务与并发负载, 避免把 8799 未启动或盘符枚举固定 1.3s 等待超时误判为 C-35 缺陷.

## 6. 附注处理补记 (2026-12-21 02:32 +08:00)

- [读码] 只读复核 `test/q07syncfail.mjs` 新增段 (第 4/5 节之间): 在上一轮 [重试] 清除状态条后, 再次注入 roots 失败, 等待 `SyncBus.specs.roots.fail.msg === "simulated roots failure"` 且 `#secNotice-folders.hidden === false`, 断言清理前 hadData=true, hidden=false, dataset.kind=stale, SHELL.secState 为 stale; 随后再执行原 `spAuthClear` 段. 该前置断言使第 5 节隐藏状态条断言不再是空验证.
- [实测] 复核后独立运行 `node test/q07syncfail.mjs`: 新增 `visible stale notice established before identity cleanup` 与 `stale notice is visible before identity cleanup` 均 OK, `spAuthClear hides existing section notices` OK, 无页面异常; 结果 `36 通过 / 0 失败`, exit 0, 2460ms (由原 34/0 增至 36/0).
- 处理结果: 第 5 节附注 1 已关闭, 其余附注不变; 验收结论维持 `[PASS] 接受 (accepted with notes)`, 仍建议 C-35 fixed. 本轮 lead 只修改了 `test/q07syncfail.mjs`, 本验收者只追加了本文件.
