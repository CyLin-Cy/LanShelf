# T-20261218-10 Q-07 P2 (D1-D3 第 1 步) 独立验收结论

- 验收者: q07-p2-verifier
- 时间: 2026-12-20 05:52 +08:00
- 基线提交: fe067b3567c0c8baa2fd635911cfd5432c9f3fce (C2: Q-07 D1-D3 第 1 步)
- 结论: accepted with notes (接受, 附必须跟进项 D2-1 与文档同步项)
- 角色边界: 只读源码与测试, 仅写入本文件; 未 commit/push; 测试均在隔离临时实例运行, 未触碰真实配置与 8787.

## 1. 逐项结论

| 项 | 结果 | 证据 |
| --- | --- | --- |
| D1 八域 store 导出 | PASS | [读码] `public/sp-stores.js` 的 `createSpDomains` 返回 config/cache/search/admin/folders/users/audit/identity 8 个对象; `node test/q07stores.mjs` 36/0 中首条断言键序一致. |
| D1 域对象方法面 | PARTIAL | [读码] 除 identity 外 7 域均有 `initial` 与写回命令 (config.applyCfg/setAdmin, cache.applyThumb/applyPlaycfg/applyCovercfg, search.applySearchCfg/applySridx/applyEverything, admin.applyAdm/applySess, folders.applyRoots/applyBrowse, users.apply, audit.applyHealth) 及 state/signature/reset; identity 只有 fields/initial/reset, 无 apply/state/signature (跨域身份清理, 属设计取舍, 但报告未明写). config 无同名 `apply`, 用 applyCfg/setAdmin. |
| D1 SyncBus spec 改走 SP_DOMAINS | PASS | [读码] `public/index.html` 9508-9737 内 cleancfg/thumb/covercfg/playcfg/searchcfg/sridx/everything/prevmove/evwait/adm/sess/roots/browse/users 的 apply 均调用 `SP_DOMAINS.*`; 不再存在 `SP.thumb = spSyncMerge(SP.thumb || {}, patch)` 形态的 apply. |
| D1 spec 内残留直接写 SP | PARTIAL | [读码] 仍有两处: jobs spec `apply: (patch) => { SP.jobs = patch.jobs; }` (index 9677); conv spec `apply: (patch) => { SP.thumb = SP.thumb || {}; SP.thumb.convActive = patch.convActive; }` (index 9686). 另 spLoadConfig/spLoadAdmin/spLoadRootsOpts 等在 spec 外直接写 SP.cfg/SP.adm/SP.sess/SP.hideSystem. 报告第 15 节 "不再在 spec 内直接写 SP" 表述过宽, 应改为 "已迁移的 N 条 spec". |
| D1 spAuthClear 走 identity.reset | PASS | [读码] index 9809-9813 只留 sessionStorage 删除与 `SP_DOMAINS.identity.reset()`; 对照 `git show fe067b35 -- public/index.html` 旧体逐字段一致: 清 auth/admin/adm/sess/audit.health/admTarget/admUnit, cfg.admin 仅保留 `{ remoteEnabled: Boolean(...) }`, cfg.me 保留 viaLocal 并置 user:null/role:null/admin:false. [实测] q07stores 第 2 组 5 条断言全过, q07behavior 第 6 组真实浏览器登出/401/自踢 125/0. |
| D2 分区状态条工厂 | PASS | [读码] `public/sp-shell.js` 提供 resolveHost/firstFailure/createShell; notice 在分区 `.sp-sechd` 之后插入 `#secNotice-<sec>` (.sp-warn.sp-sec-notice, role=status), 带 [重试]; clear 隐藏并清空. [实测] 独立 headless Chrome 探针: 首败后 `#secNotice-search` 位于 `#spSearch` 内, previousElementSibling 为 `.sp-sechd`, role=status, buttons=1, kind=error. |
| D2 firstFailure 首次/刷新区分 | PASS | [读码] `firstFailure(false)` 返回 `{kind:'error', label:'加载失败'}`; `firstFailure(true)` 返回 `{kind:'stale', label:'刷新失败, 显示的是上次数据'}`. index 9072-9084 在 finally 用 `spec.hadData` 分支, 成功且 apply 执行后置 true; 本分区仍有失败 spec 时不清条. [实测] 独立浏览器探针: 首败 kind=error 文案含 "加载失败"; 点分区条 [重试] 恢复后 notice hidden, hadData=true, retryAt=0; 再次失败 kind=stale, 文案含 "刷新失败, 显示的是上次数据", 且 `SP.search` 仍为上次真实数据. |
| D2 分区条渲染文案 | PARTIAL (缺陷 D2-1) | [实测] 真实浏览器与 fake DOM 均实测: 条内文本为 `undefined: 加载失败: probe cfg failure 重试` / `undefined: 刷新失败, 显示的是上次数据: probe cfg failure 重试`. 根因: `sp-shell.js` paint() 读 `rec.label`, 但 notice() 构造的 rec 只有 `{ sec, msg, kind }` 不含 label. 首行 `undefined: ` 是用户可见缺陷. q07stores 只断言 `textContent.indexOf('加载失败: boom') >= 0` 未断言不含 undefined, 故未拦截. |
| D2 spLoadSec catch 画 notice | PASS | [读码] index 17209-17215 catch 内 `SHELL.notice(sec, '加载失败: ' + msg, 'error')` 后再写原 sp-empty; 该路径对不可渲染分区 (SP_EL 缺失) 会被 createShell 的 ensureNotice 返回 null 吞掉, 不抛错. |
| D2 未破坏全局 #spSyncFail | PASS | [读码] index 9088-9126 全局告警条逻辑未改, 与分区条并存. [实测] 独立浏览器探针首败与刷新失败时 `#spSyncFail` 均 hidden=false 且文案含域 key 与错误消息; 点分区条重试后隐藏. q07syncfail 14/0. 注意: 两处告警同时显示同一错误, 属信息重复, 不构成缺陷. |
| D3 HOST 定义早于首个使用 | PASS | [读码] index 867 `const SET_DOC = ...`; 869 `const HOST = resolveHost(SET_DOC)`; 首个 HOST 使用在 6644 (灯箱绑定守卫). [实测] 脚本解析主脚本: SET_DOC 定义第 9 行, HOST 定义第 11 行, 首个 HOST 使用第 5786 行, 定义早于使用. sp-shell.js 在 857 行先于主脚本加载. |
| D3 宿主分支改 HOST | PASS | [读码] 顶层分支与事件守卫 6644/6821/6957/6985/7629/7815/7840/7841/9513/9770/20433/20456/20474/20520/21277/21658/21801/21836/21915 均为 `HOST === 'settings' | 'home'`. SET_DOC 残留仅: 定义 867, HOST 输入 869, 3 处 else 块注释 6727/6999/21307, 注释 8529/21794. [实测] 独立扫描主脚本, 非定义/注释的 SET_DOC 行仅 1 处 (21794 注释行). |
| D3 init 调度用 HOST | PASS | [读码] 21914 `await bootShared();` 21915 `if (HOST === 'settings') { await bootSettings(); return; }` 21916 `await bootHome();`. |
| 运行 q07stores | PASS | [实测] `node test/q07stores.mjs` -> `q07stores: 36 通过 / 0 失败`, exit 0. |
| 运行隔离套件 | PASS | [实测] 运行前 Get-CimInstance 确认无其它 gate/lanshelf node 进程, 8790/8791 空闲. `node test/runall.mjs --iso --only=q07behavior,q07syncfail,setcheck,docacheck,synclive` -> `COUNTS selected=5 passed=5 failed=0 skipped=0`, `SUMMARY 5/5 通过, 总耗时 3m16s`, exit 0. 分项: setcheck 658/0 (2m34s), synclive 120/0 (12.3s), docacheck 36/0 (8.7s), q07behavior 125/0 (18.5s), q07syncfail 14/0 (2.0s). |
| 运行静态形状套件 | PASS | [实测] 单独复跑: q07syncfail 14/0 exit 0; syncaliascheck 58/0 exit 0; syncgatecheck 31/0 exit 0; syncwiringcheck 40/0 exit 0; sputilcheck 301/0 exit 0. |
| 静态服务与打包白名单 | PASS | [读码] server.js 10897-10898 提供 `/sp-stores.js` 与 `/sp-shell.js` (serveStatic, text/javascript, no-cache); 11230-11231 serveSettings 注入两 script; index.html 857-858 主页加载两 script; tools/dev/package.mjs 88-89 RELEASE_FILES 含两文件; selftest.js 桩服务新增两路由. |
| README 一致性 | PARTIAL | [读码] README 第 41 行 `public/` 资产清单仍只列 `index.html, app.css, sp-util.js, favicon.svg, cue-preview.mp4, cue-preview.vtt`, 缺两新文件; 第 81 行发布白名单同样缺 `public/sp-stores.js` `public/sp-shell.js`. README 第 40 行 `src/` 57 个文件与实测一致 (顶层 13 + src/routes 44 = 57), 无需改. |
| 当前契约文档 | PARTIAL | [读码] docs/current/ARCHITECTURE.md 第 7 节与 CONFLICTS.md C-35 仍未反映本次 D1-D3 第 1 步: 全文检索无 SP_DOMAINS/sp-stores/sp-shell/分区状态条; C-35 验证列仍写 CRLF 21899, 处置列仍写 "域 store 模块化未做", 状态仍 open. C-35 保持 open 符合实际 (D1-D3 仅为第 1 步, 且为对象级 store 与统一 HOST 分流), 但 C-35 行应补记本次进展与残留. |
| fwlint | PASS | [实测] `node test/fwlint.mjs` -> `[ok] fwlint 675 文件, 零全角`, exit 0. |

## 2. 实测命令汇总

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `node test/q07stores.mjs` | 36 通过 / 0 失败 | 0 |
| `node test/runall.mjs --iso --only=q07behavior,q07syncfail,setcheck,docacheck,synclive` | 5/5 套件, 3m16s; setcheck 658/0, synclive 120/0, docacheck 36/0, q07behavior 125/0, q07syncfail 14/0 | 0 |
| `node test/q07syncfail.mjs` | 14 通过 / 0 失败 | 0 |
| `node test/syncaliascheck.mjs` | 58 通过 / 0 失败 | 0 |
| `node test/syncgatecheck.mjs` | 31 通过 / 0 失败 | 0 |
| `node test/syncwiringcheck.mjs` | 40 通过 / 0 失败 | 0 |
| `node test/sputilcheck.mjs` | 301 通过 / 0 失败 | 0 |
| `node test/fwlint.mjs` | 675 文件, 零全角 | 0 |
| 独立 headless Chrome 探针 (未落盘, 临时目录已删) | 首败 notice/刷新 stale/分区重试/全局条/零 page error 均符合预期; 暴露 D2-1 `undefined:` 前缀 | 0 |

未由本次验收复跑: `packagesmoke`, `runall --tier=quick`, 完整 `gate --full`. 三者数字为 lead 报告值, 本次不背书.

## 3. 残余风险与跟进项

1. 缺陷 D2-1 (必须修): `public/sp-shell.js` paint() 用 `rec.label`, notice() 未写入 label, 所有分区状态条显示 `undefined: <文案>`. 修法二选一: notice() 构造 rec 时给 label 默认值 `firstFailure(kind === 'stale').label` (或 `rec.label = rec.label || ''` 并改 paint 拼接), 或在 paint 用 `rec.label || firstFailure(rec.kind === 'stale').label`; 并在 `test/q07stores.mjs` 增加 `el.textContent.indexOf('undefined') < 0` 与 stale 文案断言.
2. D2 缺提交内的真实浏览器用例: q07stores 仅 fake DOM, q07syncfail 只覆盖全局 `#spSyncFail`, 新增的 `#secNotice-<sec>` 与首次/刷新文案只由本次探针实测. 建议把探针场景固化进 `test/q07syncfail.mjs` 或新套件, 覆盖: 首败 kind=error -> 点分区 [重试] 恢复隐藏 -> 再失败 kind=stale 且旧数据保留.
3. D1 为纯数据层对象, 未拆 ES 文件, 且 identity 无 apply/state/signature, config 无同名 apply; SyncBus spec 的 sig 仍由 `spSyncReg` 从 state 箭头派生, store 的 signature() 只有单测消费, 运行期未接线. 报告第 15 节已记 "D1 为纯数据层 store 对象 (不拆成独立 ES 文件)" 的取舍, 但应补充 signature 未接线与 identity 方法面不全两项.
4. D1 残留直接写 SP: index 9677 (jobs), 9686 (conv), 以及 spLoadConfig/spLoadAdmin/spLoadRootsOpts 等非 spec 写入点. 报告 "不再在 spec 内直接写 SP" 需改为已迁移清单口径.
5. D3 为统一 HOST 分流而非把事件注册按宿主拆成独立模块, 顶层仍注册全部监听后靠 HOST 守卫跳过; report 第 15 节最后一条已如实记为取舍, 但未写为 "全部完成", 符合事实. ARCHITECTURE 第 7 节与 C-35 需同步补记本次 D1-D3 第 1 步后仍 open 的原因 (域 store 模块化/签名接线/分区专属空态/真浏览器回归).
6. README 第 41 行与第 81 行需补 `sp-stores.js` `sp-shell.js`; `src/` 57 个文件计数实测仍准确, 不必改.
7. `hadData` 未随身份重置清除: spAuthClear/登出后 spec.hadData 保留, 换号后首次失败会显示 "刷新失败" 而非 "加载失败". 低风险, 建议在 identity.reset 处或 SyncBus 重启路径一并清 `spec.hadData`.
8. 全局 `#spSyncFail` 与分区状态条同时显示同一失败, 信息重复; 不阻断, 后续可考虑任一主显.

## 2. lead 跟进 (2026-12-20 06:05 +08:00)

- D2-1 label 缺陷已修: `public/sp-shell.js` notice() 记录 `label: firstFailure(k === 'stale').label`, paint() 不再读取未定义字段; 调用方已带 label 前缀时不重复拼. `test/q07stores.mjs` 增加两条回归断言 (error 条与 stale 条文本均不含 `undefined`, stale 含 `刷新失败`), 实测 38/0.
- 文档同步: README `public/` 资产行与发布白名单行加入 `sp-shell.js`/`sp-stores.js`; ARCHITECTURE 第 7 节补 Q-07 D1-D3 第 1 步条目 (含取舍与 jobs/conv 未走 store); CONFLICTS C-35 处置/验证栏更新为 P2 第 1 步进展 (保持 open).
- 仍未处理 (保留为后续/取舍, 不阻塞): D1 jobs/conv spec 仍直接写 SP (下一小步可纳入 cache 域); store.signature 运行期未接线; 提交内无真实浏览器分区状态条用例 (本轮以独立探针验证, 建议后续并入 q07syncfail 或新增 Chrome 套件); hadData 不随身份清理重置 (低风险, 换号后首败可能显示 stale 文案); D3 事件注册未按宿主拆独立模块 (统一 HOST 分流为有意取舍).