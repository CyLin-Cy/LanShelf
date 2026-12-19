# T-20261218-10 (Q-07) 只读分析

分析者: analyst-q07
时间: 2026-12-18 06:24 +08:00 起
基线: a15d1c7a8066651821a838ce5bad87adabedf82b (git status 仅有未跟踪任务包目录)
范围: 只读静态核对 public/index.html, public/sp-util.js, server.js (serveSettings 与 SSE/登出部分), test/ 现有前端套件, docs/decisions/D-20261216-02-frontend-state-ownership.md 与桌面计划 Q-07 原文.
限制: 本阶段未启动服务, 未运行任何测试或浏览器, 未修改产品/测试/契约. 下列行号均按当前工作区文件核对; 除标注 [实测] 的既有记录外, 新结论以 [读码] 和 [推断] 标注.

## 0. 结论摘要

- 计划指出的五个候选事实均能在当前源码中定位, 但细节与计划措辞有差异:
  1. [读码] public/index.html 为 21,729 行, 1,316,366 字节; 主脚本在 858-21727 行; 顶层函数 658 个 (parts.json counts 72/325/261). 单脚本双宿主成立.
  2. [读码] SET_DOC 由 body[data-page="settings"] 决定 (index.html:866), 全文有 1 处定义 + 18 处代码分支点 (见 1.2). 但大量主页事件监听并未放进 SET_DOC 分支, 其中 21467 行的全局 keydown 就是 F5 缺陷的直接位置.
  3. [读码 + 推断] 设置页 F5 确实进入主页 load(): 全局 keydown 在 21501 行无条件 preventDefault 并调用 load(state.dir); 设置页缺 #status (index.html:183 在 SP:SETDOM 外), load 在 setStatus (1358) 处抛 TypeError, 成为未处理拒绝; 浏览器默认刷新已被取消, 所以表现为 F5 不刷新且页面无变化. 仅当焦点在 INPUT/SELECT 内时 21498 行提前 return, 原生刷新才生效.
  4. [读码] spFetch 8578 行对任何非 GET 成功响应调用 spSyncClearAllDirty(); spSyncClearAllDirty (8854) 清掉全部 8 个容器选择器内所有 [data-sync-dirty="1"], 重置 SyncBus.dirtyAt={}, 并 spSyncRenderRelease() 立即放行被挂起的重画. 因此保存 A 会清掉 B 的草稿保护并触发 B 重画覆盖草稿.
  5. [读码] spLogout (9874) 只清 SP.auth (经 spAuthClear 9703) 与 SP.admin, 不清 SP.adm / SP.sess / SP.admTarget / SP.admUnit / SP.cfg.admin 派生权限快照; 401 分支 (8567) 与 spSyncAuthLeave (9149) 同样残留. 另外 spLogout 先 spAuthClear() 再 POST /api/admin/logout, 导致请求不带 X-Admin-Sid, 服务端 requireAdmin 先拒绝, 远程会话实际未撤销; 且 spLogout 不调用 spSyncDisconnect.
  6. [读码] server.js serveSettings (12845) 用 indexOf / lastIndexOf 切第一段 script, SP:SETDOM 标记之间内容, 最后一段 script, 用正则挑 meta / toast, 不校验必需节点; #srAnnounce 在 index.html:759, 位于 SP:SETDOM 结束标记 756 之外, serveSettings 只补了 #toast (12900), 未补 #srAnnounce. announce() (20466) 找不到节点时静默返回, 设置页切换主题时读屏播报丢失.
  7. [读码] SyncBus (8438) 与 SP (8455) 已分容器, SyncBus 的 14 个子字段多为调度 / 连接 / 去重 / renderQ / dirtyAt; 业务字段仍在 SP 与 state 及 13 个动态属性上. spSyncRun 的 catch (9016-9019) 静默吞掉 fetch / pick / apply 异常, snapshot 域没有错误态 / 重试入口, manual 域 (thumb / searchcfg) 失败后无自动重试; spLoadSec 的 catch 错误 UI (17035) 对 SyncBus 失败不生效.
  8. [读码] public/sp-util.js (812 行, 60 个顶层名字) 不触达 DOM / SP / state, 但并非只含纯变换: spFsBar / spMoreIcon / spSkeletonHtml / spWhoExc / spFollowBtn / spUsersBrief / spNumAttrs 产出 HTML / SVG / 属性片段. 当前 spFsBar 两个调用点 (16578, 16798) 只传字面量或已归一值, 未发现当前可利用的未转义外部输入; 但边界声明与实现不符, 且 spFsBar 内部对 o.title / o.src / o.menuId / o.menuGrp 直接拼接.
- 现有前端回归已有大量真实 Chrome + CDP 行为套件 (setcheck, synclive, admui, setwrite, setovroot, capcheck, numcheck, e2e, guardback, dlgback, sbrealtime, logpoll, gracetailcheck 等), 但 Q-07 五个验收点均无对应用例; 同时多处测试用源码字面 / 函数计数钉子 (658 函数, SP.admin 6 个写点, SyncBus 键序, sp-util 60 个名字, dirty 单点清理正则等), 拆分时必须同步更新并用行为测试接管, 不能直接删除.

## 1. 计划 Q-07 与当前代码事实

### 1.1 文件形态与启动脚本

- [读码] public/index.html: 21,729 行, 1,316,366 字节. head 主题引导 script 在 41-83 行; sp-util.js 以经典 script 在 857 行加载; 主脚本 858-21727 行.
- [读码] public/parts.json: counts {home:72, set:325, both:261}, 合计 658; 与 sputilcheck / syncaliascheck / syncgatecheck / syncwiringcheck 当前断言一致.
- [读码] public/sp-util.js: 812 行, 46,668 字节; 顶层名字 60 个 (52 个 function + const 箭头 spEsc + 5 个集合 / 查找表 + 2 个正则, 与 sputilcheck 第 6 行一致).
- [读码] server.js: 13,405 行; /settings 与 /settings.html 在 11228 行进入 serveSettings; /sp-util.js 在 11238 行经 serveStatic 返回.

### 1.2 SET_DOC 定义与 18 处分支点

定义: index.html:866 `const SET_DOC = !!(document.body && document.body.dataset.page === 'settings');`

代码分支点 (逐处读码核对):

| 行 | 位置 / 符号 | 形态 | 作用 |
| --- | --- | --- | --- |
| 6638 | 灯箱事件绑定块 | `if (SET_DOC) {} else { ... }` | 设置页跳过 vPrev/vNext/wheel/touchstart/touchend 绑定 |
| 6815 | popstate 收栈分支 | 混合条件 `if (!ours && SET_DOC && kind !== 'out' && spOpen())` | 独立设置页补本体守卫 |
| 6951 | popstate 顶层出口 | `if (SET_DOC) { ... }` | 设置页双击守卫与 closeSetPage |
| 6979 | 面包屑 / tabs 绑定 | `if (SET_DOC) {} else { ... }` | 设置页跳过 crumbs / tabs 绑定 |
| 7623 | bindGuardContinuity onGesture | 混合条件 `if (SET_DOC && spCurrentTop())` | 设置页手势后补守卫条目 |
| 7809 | pagehide 打点 | `if (!SET_DOC) return;` | 仅设置页写 fb-sp-resume |
| 7834 | pageshow.persisted | `if (!SET_DOC) spSyncKick('bgchip');` | 主页恢复角标域 |
| 7835 | pageshow.persisted | `if (SET_DOC) spResumeMaybeShow(...)` | 设置页恢复遮罩 |
| 9392 | spBgChipRender | `if (SET_DOC) return;` | 设置页不画主页角标 |
| 9664 | spSyncRegisterSpecs | `if (!SET_DOC) { ... }` | bgchip 域仅主页注册 |
| 20243 | openSetPage 历史条目 | `if (SET_DOC) { ... } else ...` | 设置页不压 setpage 条目 |
| 20266 | openSetPage 夜色类 | 混合条件 `spNight \|\| (!SET_DOC && !!viewer.open)` | 主页灯箱打开时暗色 |
| 20284 | closeSetPage | `if (SET_DOC && !fromHistory)` | 独立设置页关闭走 location.replace('/') |
| 20330 | closeSetPage | `if (SET_DOC)` | 独立设置页返回跨文档导航 |
| 21087 | 排序 / 查看菜单绑定 | `if (SET_DOC) {} else { ... }` | 设置页跳过主页菜单绑定 |
| 21610 | bootShared | `if (!SET_DOC) spSyncKick('bgchip');` | 主页启动角标域 |
| 21645 | bootSettings | `if (SET_DOC) { ... }` | 已在 SET_DOC 调度内, 条件冗余 |
| 21724 | init 调度 | `if (SET_DOC) { await bootSettings(); return; }` | 显式宿主分流 |

说明:
- [读码] 分支点 18 处 (含混合条件 4 处, 提前 return 3 处); 与 D-20261216-02 第 2.1 节当时的 17 处不同, 因为后续新增了 pagehide / pageshow / openSetPage / closeSetPage / boot 内分支. 旧文档只作线索.
- [读码] SET_DOC 只是散落判断, 不是显式路由: 启动处虽有 21724 的显式分流, 但事件绑定和生命周期监听仍在顶层无条件注册.

### 1.3 bootShared / bootSettings / bootHome / init

[读码] index.html:21600-21726:

- `(async function init()` (21600) 内定义三个嵌套具名 async 函数, 不是顶层函数, 因此不增加 parts.json 顶层函数计数 (21601-21603 注释).
- `bootShared()` (21604-21639): adoptThemePref -> spSyncWatchDirty -> spSyncRegisterSpecs -> spSyncStart -> spSyncConnect -> (if !SET_DOC) spSyncKick('bgchip') -> try { state.cfg = await (await fetch('/api/config')).json(); showConfigWarning; applyTheme; 搜索状态; updateFindBtns } catch { state.cfg = { rootLabel:'首页', folders:[], videoThumbs:false } } -> applyTheme -> writeThemeCookie.
  - [读码] 设置页也执行整段 bootShared: 包括向 state.cfg 拉一份过滤配置, 但设置页主要用 SP.cfg (spLoadConfig 另拉一次 /api/config?full=1 或 /api/config). 设置页 boot 至少拉两次配置, 且 state.cfg 的 catch 把失败静默降级为空目录.
- `bootSettings()` (21640-21663): 读 sessionStorage fb-sp-goto-sec / fb-sp-sec -> spApplySec(SP.sec) -> openSetPage(null, true) -> spResumeBoot -> return. 内层 if (SET_DOC) 恒真.
- `bootHome()` (21664-21722): 恢复 fb-view / fb-grid-size / fb-list-size -> applyViewMode -> 恢复灯箱侧边条偏好 -> applyLbSettings -> applySubFont -> syncSetMenu -> pollBgJobs -> checkPlayDone -> syncMenuChecks -> syncSortMenu -> syncSearchBtn -> #set 深链跳 /settings -> ~n hash 洗回 # -> dirFromHash -> load(start, {fromHistory:true}).
- 调度: 21723-21725 `await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`.

[读码] 问题: 两宿主共享的顶层 IIFE 与监听器在 init 之前已执行 (见 1.4), boot 的显式分流并没有把事件注册也变成显式宿主选择.

### 1.4 事件绑定与快捷键现状

顶层 / 文档级监听 (grep `window.addEventListener` / `document.addEventListener` / `mainEl` 等逐项核对):

| 行 | 监听 | 是否受 SET_DOC 保护 | 说明 |
| --- | --- | --- | --- |
| 946 | window pagehide -> rememberScroll | 否 | 设置页 mainEl=null, rememberScroll 内部 try/catch 吞掉 TypeError |
| 947 | document visibilitychange -> rememberScroll | 否 | 同上 |
| 984 | topFab click | 条件 if (topFab) | 设置页 topFab=null 不绑定 |
| 987, 2089, 7433, 21142 | mainEl scroll / click | 条件 if (mainEl) | 设置页 mainEl=null 不绑定 |
| 6654, 6672, 6695 | vEl wheel / touchstart / touchend | 是 (6638 else 块) | 设置页跳过 |
| 6725 | window popstate | 否 | 共享; 内部多处 SET_DOC 分支 (6815, 6951) 及设置页浮层 / 返回路由 |
| 7808, 7827, 7828 | window pagehide / pageshow | 否 (内部判 SET_DOC) | 共享生命周期: spSyncStop, bfcache 恢复, 设置页 resume |
| 7837, 7843 | visibilitychange / focus | 否 | 共享; spGuardRecheck 只在有 fb-sp-resume 标记时动作 |
| 9975 | document keydown capture (Tab) | 否 | 共享浮层焦点循环, 设置页也需要 |
| 11415, 11450 | document click / window scroll capture | 否 | 视图菜单外部点击 / 滚动关闭; 设置页 spViewMenu 也可能用到 |
| 14212 | #spAddBody keydown | 设置页浮层 IIFE 内 | 设置页功能 |
| 16070 | document change | 否 | 需在实现时逐分支核对; 不是 Q-07 计划点名项 |
| 18355 | spWire IIFE | 否 | 共享绑定: 登录胶囊 / 导航 / 分区委托 / Esc 收导航与登录气泡 (18392) |
| 19094, 19104 | document mousedown / click capture | 否 | 设置页数值锁与权限锁 toast; 共享 |
| 20180 | document click capture | 否 | 设置页 lgMenu / auMenu 外部点击 |
| 20355 | document keydown capture (Escape) | 否 | 设置页浮层 / 全屏 / 分区返回, 设置页需要 |
| 20426 | window storage (fb-theme) | 否 | 主题跨标签同步; 设置页也有主题控件, 需要 |
| 20634 | document contextmenu | 否 | 主页卡片 / 行图片长按兜底; 设置页无 .li/.card 基本空转 |
| 20884 | document keydown capture (Escape 关详情面板) | 否 | dpOpen() 在设置页因 dpEl=null 为假 |
| 21123 | document pointerdown 关闭主页菜单 | 否 | 设置页各菜单 open() 均因元素 null 为假, 属空转 |
| 21227, 21236 | window resize / orientationchange | 否 | 回调 handleViewportChange: 设置页 spNavSet 等动作后 `if (!mainEl) return`; 每帧 quickRelayout 因 !mainEl 返回 |
| 21330 | document pointerdown 关搜索 | 否 | searchOpen() 在设置页为假 |
| 21467 | document keydown 主页快捷键 | 否 | 直接缺陷位置, 见下 |
| 21552 | window hashchange | 否 | 主页目录导航; 设置页 hash 变化也会执行 load() |

21467-21523 全局 keydown 细节 [读码]:
- 21468 `if (viewer.open) { ... }`: 设置页 viewer 常量存在 (2852 `const viewer = { open:false, list:[], i:0 }`), 从未 open, 分支不进入.
- 21498 `if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT') return;`: 焦点在输入框 / 下拉框时不拦截; 焦点在 body / button / textarea 时继续往下.
- 21500 `if (ev.key === '/') { ev.preventDefault(); openSearch(); }`: 设置页 searchRow=null, openSearch 在 21298 行早退, 实际无效果.
- 21501 `if (ev.key === 'F5') { ev.preventDefault(); load(state.dir); }`: 设置页拦截 F5 并调用主页 load. 设置页 state.dir 恒为 '', load('') 先在 1201 行 rememberScroll('') (mainEl=null 抛 TypeError, 被 rememberScroll 内 try/catch 吞掉), 再在 1202 行 setStatus('正在加载...') 调 `$('status').innerHTML`; 设置页无 #status (183 行在 SP:SETDOM 外), 抛 TypeError; load 为 async, 异常变成 rejected Promise, 调用点未 catch, 成为 unhandledrejection; 由于前面已 preventDefault, 浏览器默认刷新不发生. [推断] 最终用户可见效果是 F5 无反应且页面不刷新.
- 21502 Backspace: state.dir 为空, 不触发 goUp.
- 21514 `t` / `T`: 未按 Ctrl/Meta/Alt 时, 设置页 moreBtn=null, 走 else 分支循环 state.theme 并 setThemeMode, 即主页的 "t 切主题" 快捷键在设置页生效.
- 其他快捷键 (ArrowLeft/a/w/ArrowUp, ArrowRight/d/s/ArrowDown, Space, ,/.): 仅在 viewer.open 分支内, 设置页不可达.
- 主页正常 F5 语义: preventDefault 后 load(state.dir) 软刷新当前目录列表; 整改后必须保留.

## 2. SyncBus / SP / state 与失败语义

### 2.1 状态容器

[读码] index.html:

| 容器 | 位置 | 字段 |
| --- | --- | --- |
| SyncBus | 8438-8453 | specs, gen, timer, tickMs, dedup, testFreeze, conn, connState, stopped, connSeq, retryMs, retryTimer, renderQ, dirtyAt (14 个) |
| SP 字面量 | 8455-8514 | cfg, admin, sec, thumb, search, log, audit, dlg, dir, view, size, hideSystem, browse, multi, lp, sel, selAnchor, inputMode, add, auth, adm, sess (22 个, 无 sync) |
| SP 动态属性 | 运行时挂载 | acc, admTarget, admUnit, browseSig, covercfg, foldersSig, hintCounted, jobs, playcfg, searchCfgSig, showHidden, usersSig, viewHost (13 个) |
| state | 868-889 | dir, filter, sort, view, q, cfg, items, truncated, gridSize, listSize, lbNavMode, lbNavSize, lbNavRev, searchWhat, searchFrom, searching, searchReady, indexedCount, dirCount, searchEvErr, searchFellBack, searchIndexBuilding, theme |
| SyncWiring | 8715-8732 | render 8 键 (cache/search/play/admin/log/global/folders/users), containers 7 键 8 个选择器 (cache 两个, 其余各一) |
| SyncDom | 8743-8747 | activeElement / querySelector / getElementById 三个适配器 |
| SyncGate | 8750-8752 | isAdmin: () => !!SP.admin |

[读码] 归属现状:
- SyncBus 已不含业务数据字段, 但 dirtyAt 与 renderQ 是 UI 节点级状态, specs / dedup / conn 是总线运行时状态; 业务字段仍散在 SP (22 + 13) 与 state (23) 两套全局对象.
- 双份 cfg: state.cfg 由 bootShared 拉取 (主页主要读 state.cfg), SP.cfg 由 spLoadConfig 拉取 (设置页主要读 SP.cfg, 同时写入 SP.cfg.folders / overrides / users / covers / coverAuto / admin 等). 两份配置生命周期不同步.
- SP.thumb 初值为 {} (8459 注释称合法空对象), SP.sess 初值 [] (8513), SP.adm 初值 null (8512), SP.search 初值 null (8460). 这些初值会直接被渲染函数当作空 / 零数据显示, 是失败伪装成功的条件之一.

### 2.2 数据域 spec

[读码] spSyncRegisterSpecs (9415-9676) 共注册 19 个域:
- 设置页与主页都注册 (18 个): cleancfg, thumb, covercfg, playcfg, searchcfg, sridx, everything, prevmove, evwait, jobs, conv, adm, sess, roots, browse, users, log, audit.
- 仅主页注册 (1 个): bgchip (9664-9675), 写入 jobsByRel / bgTotals 模块级槽, 依赖主页角标 DOM.
- gate 全部经 SyncGate.isAdmin() (17 个读 SP.admin 的 gate + thumb gate true; bgchip 用 jobsByRel.size 或 jobsExpectUntil), 3 个复合 gate 叠加 !spSecDenied('search'|'log'|'audit').
- spec 运行时字段由 spSyncReg (9301) 补齐: active, pending, nextAt, gateMiss, lastRun, seq, busy, running, lastSig, resetNext, suppressRender, frozen; sig 默认由 state() 经 spSyncStable + SIG_SKIP_PATHS 派生; render 默认委托 SyncWiring.render[sec] -> spSyncRenderQueue.
- 三种 mode: snapshot / once / stream; manual 域 (thumb, searchcfg) 不进 tick, 只由首帧 restart / kick / SSE 广播触发.

### 2.3 失败处理现状

[读码]:
- spSyncRun (8966-9027) 的 catch (9016-9019):
  ```
  } catch (e) {
    /* 异常兜底: fetch 失败静默 return, 不 toast 不重画, 下一轮心跳自然重试.
       once 域按退避推进 nextAt, 不让 pending 每 250ms 狂重试. */
    if (isOnce) spSyncBackoff(spec);
  }
  ```
  没有日志, 没有错误状态字段, 没有错误 UI, 没有手动重试入口; snapshot 域的 lastSig 不更新, 旧数据继续显示; 首次拉取失败时保留初值 ({} / [] / null).
- snapshot 自动重试: spSyncTick (8901-8947) 每 250ms 检查 now - spec.lastRun >= spec.interval 再 spSyncRun; 各域 interval 为 1200 / 1500 / 10000 / 15000 / 20000 / 60000 ms 不等. 失败后只是静默重试.
- once 域 (prevmove, evwait): 失败走 spSyncBackoff (8956-8961), retryMs 从 300/500 起 2 倍递增上限 5000ms, 仍无可见错误态.
- manual 域 (thumb, searchcfg): 不进入 tick, 首次 restart 失败后不会自动重试, 除非再次 kick / restart / SSE 广播; 期间界面显示初值或旧值.
- stream 域 (log, audit): fetch 委托 spLogPull / spAuditPull 自行处理增量与失败; spSyncRun 对 stream 只做 isStream 分支, 异常同样静默.
- spLoadSec (16984-17040) 虽有 try/catch 把 e.message 写进 body, 但 spSyncRestart / spSyncRun 内部吞掉异常, 这些 await 正常 resolve, 该错误 UI 对 SyncBus 域拉取失败不生效; 只有 spLoadConfig 等显式抛错路径才会显示.
- SSE 连接 (spSyncConnect 9159-9227): 401 -> spSyncAuthLeave; 403 -> spSyncDisconnect('denied') 且不重试; 429 -> 60s 后重试; 其他失败按 retryMs 100ms 起倍增, 上限 15000ms; 全程无连接错误 UI, connState 仅测试读取.
- bootShared 的 /api/config 失败 (21631): 静默置 state.cfg={rootLabel:'首页', folders:[], videoThumbs:false}, 主页可能显示空目录而非错误.
- 结论 [读码 + 推断]: 计划要求 "数据域拉取失败有错误态, 重试入口或退避, 不显示零值伪装成功" 对应至少三类现状: (a) snapshot 首次失败保留初值 / 旧值, 无错误提示; (b) manual 域无重试; (c) boot 配置失败静默空目录. 需要区分首次失败与有旧数据的刷新失败 (后者宜保留旧数据并显示过期 / 重试提示).

## 3. dirty 清理现状与缺陷

### 3.1 打标

[读码] spSyncWatchDirty (8867-8877):
- 取 SyncWiring.containers 全部选择器去重后的 DOM (当前 7 键 8 个选择器: #spCacheBody, #spThumbBody, #spSearchBody, #spPlayBody, #spAdminBody, #spLogBody, #spFoldersBody, #spUsersBody; 注释写 "五个分区容器", 与实际不一致, 属注释漂移).
- 在每个容器上以 capture 监听 input: 目标为 INPUT 或 TEXTAREA 时调用 spSyncMarkDirty(el) (8870-8873).
- 同时监听 focusout: setTimeout(spSyncRenderRelease, 0) (8875), 用于释放仅因焦点挂起的分区.
- spSyncMarkDirty (8838-8846): 已有 data-sync-dirty 则早退; 否则设 data-sync-dirty="1", key = el.id || el.name || String(Math.random()), SyncBus.dirtyAt[key]=Date.now(); setTimeout 30s 后若仍带属性则 spSyncClearDirty(el).
- 注意: key 为 Math.random() 时, spSyncClearDirty 用 el.id || el.name || '' 删除, 删不到原随机 key, dirtyAt 会残留该键直到整表重置 [读码].

### 3.2 保护与解除

[读码]:
- spSyncRenderHeld(sec, ignoreFocus) (8767-8778): 对该 sec 的每个容器, 若内部存在 `[data-sync-dirty="1"]` 则 true; 若 !ignoreFocus 且 activeElement 是 INPUT/TEXTAREA 且位于容器内则 true.
- spSyncRenderFlush(sec, ignoreFocus) (8779-8790): held 则标记 q.held=true, q.heldAt 首次时间并 return; 否则调用 SyncWiring.render[sec]().
- spSyncRenderRelease() (8792-8797): 遍历 renderQ, 对 held 且已不 held 的分区清 held 并 flush.
- spSyncRenderFocusTimeout() (8799-8834): 超过 FOCUS_TIMEOUT_MS=60000ms 且无 dirty (ignoreFocus=true) 时强制重画, 记住 activeElement 的 id / name / value / selection 并恢复.
- spSyncClearDirty(el) (8847-8853): 移除属性, 按 key 删 dirtyAt, 调 spSyncRenderRelease().
- spSyncClearAllDirty() (8854-8862): 遍历 SyncWiring.containers 所有选择器, 对每个 `[data-sync-dirty="1"]` 调 spSyncClearDirty; 再 SyncBus.dirtyAt={}; 再 spSyncRenderRelease().
- 解除路径: (1) 30s 定时器; (2) spFetch 成功写请求统一清 (8578); (3) 测试 / 控制台显式调用. 代码注释明确 blur 不解除 dirty (8863-8866).

### 3.3 缺陷链路

[读码] 保存 A 丢失 B 草稿的确定性路径:
1. 用户在设置 B (例如 search 或 cache 或 users 的输入框) 输入, input 事件打上 data-sync-dirty="1".
2. 用户在设置 A (例如 cache 的 [保存] 或 admin 的写操作) 触发任意非 GET 请求.
3. spFetch 收到 2xx 后执行 8578 `spSyncClearAllDirty()`: 清除全部容器内所有 dirty 节点 (包括 B), 并 SyncBus.dirtyAt={}.
4. 每个 spSyncClearDirty 末尾调 spSyncRenderRelease(); 此时 B 不再 held, 若 B 分区此前因脏或焦点被挂起 (或随后 SSE / tick 触发重画), SyncWiring.render[B] 从服务端数据整块重画 B 的 DOM, B 的未提交草稿被覆盖.
5. 即使 B 当前未被 held, 其 dirty 标记已被清掉, 后续任意广播 / 轮询重画都会覆盖草稿.
- 触发面不止 "保存设置": 任何非 GET 成功都清, 包括 POST /api/admin/challenge 与 /api/admin/login (登录会清掉全站草稿), POST /api/admin/logout, DELETE /api/admin/session, DELETE /api/admin/audit, POST /api/admin/session 等 [读码 8543-8580].
- 30s 超时也会让长时间未提交的草稿失去保护 (计划要求保护未提交草稿, 需在设计中决定延长 / 取消超时或重画时按字段恢复; 当前仅焦点门有 60s 超时恢复逻辑, dirty 门 30s 直接清标并重画).
- 现有 synclive 第 5c 节 (525-557) 只验证 "cache 分区 dirty 后切到 search, 远端广播不重画 cache"; 未验证跨分区保存 A 时 B 的草稿; 且 synclive 269-273 的源码正则与调用点 <=3 断言正向钉住了全局清理, 修复时必须改写这两处.

## 4. 登出 / 401 / 账号切换权限残留

### 4.1 各路径当前行为

[读码]:

| 路径 | 位置 | 做了什么 | 未做什么 |
| --- | --- | --- | --- |
| spAuthClear | 9703-9706 | SP.auth=null; 删 sessionStorage fb-admin | 不清任何其他字段 |
| spFetch 401 | 8567-8573 | 仅当 SP.auth 为真: spAuthClear -> spSyncDisconnect('401') -> SP.admin=false -> spAuthRender -> if SP.sec spShowSec(SP.sec) | 不清 SP.adm / SP.sess / SP.admTarget / SP.admUnit / SP.cfg.admin 派生字段; 不清 SyncBus spec 的 lastSig / busy / seq; SP.auth 为空时的 401 完全不处理; 403 不处理 |
| spSyncAuthLeave | 9149-9156 | spSyncDisconnect('auth'); retryMs=1000; if SP.auth spAuthClear; SP.admin=false; spAuthRender; if SP.sec spShowSec(SP.sec) | 同上残留; SSE 401 / 服务端 auth 帧 / 连接 401 都走这里 |
| spLogout | 9874-9885 | 保存 a=SP.auth -> spAuthClear -> try await spFetch('/api/admin/logout',{method:'POST'}) -> try SP.cfg=await spFetch('/api/config'); SP.admin=false -> spAuthRender -> spShowSec(SP.sec) -> toast | 不清 SP.adm / SP.sess / SP.admTarget / SP.admUnit; 不 spSyncDisconnect; 不重置 SyncBus spec; 且先清 auth 导致 logout POST 不带 sid |
| spOnLogin | 9853-9872 | await spLogin -> 清密码 DOM -> await spLoadConfig -> spAuthRender -> spShowSec(SP.sec) -> toast | 登录前 / 后都不重置 SP.adm / SP.sess / SP.admTarget / SP.admUnit; 不重置 SyncBus 旧状态 |
| 远程全员下线自踢 | 18306-18314 | spAuthClear -> SP.admin=false -> spAuthRender -> spShowSec(SP.sec) -> toast | 不 spSyncDisconnect; 不清 SP.adm 等残留 |
| spLoadConfig | 17044-17063 | SP.cfg=await spFetch('/api/config?full=1'); SP.admin=true; 403/401 时 SP.admin=false 并退回 SP.cfg=await spFetch('/api/config') (失败保留旧 SP.cfg 或 {}) -> spAuthRender -> if SP.admin spSyncConnect | 不重置 SP.adm / SP.sess / SP.admTarget / SP.admUnit |
| spLoadAdmin | 17481-17489 | 若 !SP.admin: SP.adm=null; SP.sess=[]; return; 否则 restart adm / sess | 只在进入 admin 分区且已退出管理态时清 adm / sess; 其他分区不会调用 |

### 4.2 残留字段与可见后果

[读码] 依赖这些字段的读取点:
- spPerm(key) (17274-17283): 优先 `(SP.adm && SP.adm.remotePerms) || (SP.cfg && SP.cfg.admin && SP.cfg.admin.remotePerms)`; 再 spOwnPerms() 优先. SP.adm 残留时权限判定继续读旧账号 / 旧全局清单.
- spOwnPerms() (17289-17298): `u = SP.auth && SP.auth.user`; `map = SP.adm && SP.adm.userPerms`; 若 u 与 map 都在, 按新用户名查旧 map; 否则回退 `SP.cfg.admin.myPerms`. 即使 auth 已清, 只要 SP.cfg 还是旧 full 配置, spOwnPerms 仍返回旧 myPerms.
- spCurPerms(pickable) (17310-17316): 用 SP.adm 与 SP.admTarget; 残留的 admTarget 会让权限面板继续选中上一个账号 (panelPerms 17626 只在远程无 perms 时清 admTarget).
- panelPerms (17622 起) / panelChan (17788-17790): SP.admUnit 作为本轮渲染镜像, 初始取 SP.adm.uiUnits; SP.adm 残留时旧单位延续.
- spAdminSessRows (17497 起): 直接读 SP.sess; 旧会话列表残留.
- adm spec apply (9586): `SP.adm = spSyncMerge(SP.adm || {}, patch)` 是合并而非替换; 旧 SP.adm 中服务端新响应未携带的键不会被清除.
- spLoadConfig 只在 403/401 时降级; 401 后 spShowSec 触发 spLoadSec 时, 若当前分区是 admin, spLoadAdmin 在 !SP.admin 时清 adm/sess; 若当前分区是 folders / users / cache / play / search / thumb / log, 不会调用 spLoadAdmin, SP.adm / SP.sess / SP.admTarget / SP.admUnit 全部保留.
- 账号切换场景: 退出 A (若当前在非 admin 分区, adm/sess 保留) -> 登录 B -> spLoadConfig 置 SP.admin=true 并设 SP.cfg -> spShowSec 若当前是 folders / cache 等, spPerm / spOwnPerms 会优先用旧 SP.adm.remotePerms / userPerms 判定, 直到用户进入 admin 分区触发 adm 域重拉 (且 merge 仍可能留旧键). 即使进入 admin, spOwnPerms 在 adm 刷新完成前仍读旧 SP.adm. 与计划 "前端权限显示与新账号服务端权限一致" 不符 [读码 + 推断].

### 4.3 spLogout 的额外缺陷与 SSE 竞态

[读码]:
- spLogout 9876 行先 `spAuthClear()` (SP.auth=null, 删 fb-admin), 9877 行才 `await spFetch('/api/admin/logout', { method:'POST' })`. spFetch 仅在 `SP.auth && SP.auth.sid` 时附加 X-Admin-Sid (8553-8555), 此时不附加任何管理凭据. 远程浏览器只有 sid 自定义头 (无 cookie 管理态), 因此 server.js 2831 行 requireAdmin 会先拒绝, 2834 行 logout 分支到不了; 实际远程会话未在服务端撤销, 只从客户端删掉了 sid. [推断] 结果: 远程退出后服务端会话仍存活至空闲 / 最大时限, 直到被踢或过期; 客户端把这次 401 吞在 catch 里.
- spLogout 不调用 spSyncDisconnect('logout'): 旧 SSE 连接保持, SyncBus.conn 仍非空. 随后以另一账号登录时 spLoadConfig -> spSyncConnect 在 9160 行因 `SyncBus.conn` 已存在而早退, 不会用新 sid 建连; 旧连接携带旧 sid. 若旧会话后续被服务端踢掉 / 过期, handleSyncEvents 的 25s 心跳检查 (SYNC_BEAT_MS=25000, server.js:2525, 2657-2666) 会发 `{keys:[],reason:'auth'}` 并关闭; 客户端 spSyncAuthLeave 会清掉当前新登录的 SP.auth 与 SP.admin, 造成新账号被旧连接误登出 [读码 + 推断]. 即使旧会话未失效, 新账号也不会收到本应属于自己的新连接 / 权限帧.
- 正常 401 分支 (8567) 与 spSyncAuthLeave (9149) 会调用 spSyncDisconnect, 不会出现旧连接复用; 但 spLogout 与自踢分支 (18306) 没有断开.

### 4.4 服务端会话与 SSE 失效时序

[读码] server.js:
- /api/admin/logout (2834-2840) 只删 who.session 并记审计; 它排在 2831 requireAdmin 之后.
- handleSyncEvents (2628-2668): 连接建立时 requireAdmin; 之后每 SYNC_BEAT_MS=25000ms 调 syncAdminStillValid (2540-2569): 本机连接看 local token / 同源; 远程看 remoteEnabled, X-Admin-Sid 会话存在, IP 匹配, idle/max 时限, 账号仍为 admin. 失效时写 `data: {"keys":[],"reason":"auth"}` 并关闭.
- 因此服务端没有在 logout 时主动广播或关闭该 sid 的连接; 客户端必须在登出 / 切换账号时自己断开并用新凭据重连.

## 5. serveSettings 字符串切片与 #srAnnounce

### 5.1 当前组装逻辑

[读码] server.js:12845-12932 serveSettings:
- 读 public/index.html 到 rec.buf, 读 app.css 到 cssRec.
- ETag = index.html 的 size+mtime 指纹 + app.css 指纹 + '-set-' + 主题 pref/light/dark 变体; 派生文档缓存 derivedDocs (12731-12746) 上限 12, 键为 's|' + t.src + '|' + etag; 命中直接发缓存; 未命中才组装.
- 组装步骤:
  1. themeJs = tpl.slice(tpl.indexOf('<script>'), tpl.indexOf('</script>') + 9): 取全文第一对 `<script>` / `</script>`.
  2. styleCss = '<style>\n' + app.css 内容 + '\n</style>'; 读不到 app.css 时 styleCss 为空并走 500.
  3. domA = indexOf('<!-- SP:SETDOM') 后第一个 '-->' + 3; domB = indexOf('<!-- /SP:SETDOM'); setDom = slice(domA, domB).
  4. mainJs = tpl.slice(tpl.lastIndexOf('<script>'), tpl.lastIndexOf('</script>') + 9): 取最后一个精确 `<script>` 到最后一个 `</script>`.
  5. pick(re) 从全文取第一个匹配: charset meta, viewport meta, theme-color meta, link rel=icon, `<div id="toast"[^>]*></div>`.
  6. 拼装: doctype + `<html lang="zh-CN" __FB_THEME_ATTRS__>` + head (meta / title 设置 - Lan Shelf / icon / themeJs / styleCss) + `<body data-page="settings">` + setDom + toast + `<script src="/sp-util.js"></script>` + mainJs.
  7. 主题属性替换与 theme-color 替换同 serveIndex.

### 5.2 脆弱点与缺失节点

[读码]:
- 切片依赖字符串位置而非结构解析: `indexOf('<script>')` / `lastIndexOf('<script>')` 会命中注释, 字符串或新增脚本; 若主脚本内出现 `</script>` 字面量或新增 inline script, 切片立即错位. 当前恰好成立: 41-83 行是 head 主题 script; 858-21727 行是主 script; sp-util 的 `<script src=...>` 不匹配精确 `<script>`.
- SP:SETDOM 契约要求标记各占一行且块内自洽 (index.html:369-374 注释), 但服务端不校验; 标记缺失时 domA 回退到 `indexOf('<div id="setPage"')`, domB<0 才 500; 标记出现在注释 / 字符串里会误切.
- pick() 匹配失败返回 '', 不报错: #toast 的 div 若改结构 / 属性顺序 / 带子节点, 设置页会静默没有 toast 容器 (toast() 在 7080-7095 会动态创建缺失的 #toast, 所以 #toast 缺失不致命, 但静态复制本身是手工同步点). meta / icon 缺失同样静默.
- 新增静态资源 / 脚本需手动同步 serveSettings 的 `<script src="/sp-util.js">` 行; 拆分出新的经典脚本时容易漏掉设置页注入, 且 ETag 当前只含 index.html 与 app.css, 若引入独立共享壳片段 / 新 JS 文件, 需要把它们的指纹纳入 ETag 与派生缓存键, 否则缓存命中旧文档.
- #srAnnounce: index.html:759 的 `<div id="srAnnounce" class="sr-only" role="status" aria-live="polite"></div>` 在 SP:SETDOM 结束 (756) 之后; serveSettings 只额外复制了 #toast (12900), 没有复制 #srAnnounce. 设置页 DOM 中不存在该节点.
- 影响: announce(msg) (20466-20471) 先 `const el = $('srAnnounce'); if (!el) return;`, 设置页所有读屏播报静默丢失; 设置页主题三段控件 (20397-20415) 通过 setThemeMode (7423 调 announce) 或系统主题变化 (20420) / storage 事件 (20432) 会走 announce, 属实际可触发路径 [读码]. 与计划 "设置页缺 live region" 一致.
- 另外 SP:SETDOM 内是否已包含全部设置页必需节点缺少启动校验: 计划要求 "启动时校验宿主必需节点, #toast, #srAnnounce 等纳入显式外壳". 当前没有 host shell 清单或校验函数.

## 6. sp-util.js 边界

[读码] public/sp-util.js:
- 头部注释 (1-11) 与 sputilcheck 第 8 行称其为 "只含无副作用, 不触达 DOM / SP / 状态的纯变换"; 实际 812 行 / 60 个顶层名字中混有两类:
  1. 纯变换 / 纯查表: prettyName, commonNamePrefix, extSubLabels, spCacheAgo, fmtSize, fmtTime, fmtDur, parentOf, truncMid, fileExt, unsupWhat, audioBitrateText, spBgChipPick, spSearchCfgPick, spSridxPick, spEverythingPick, spAdmPick, spThumbPick, spUsersText, spSize, spUsersShort, spTagKind, spAutoOn, spCacheSource, spFfmpegSource, spJobLine, spPermsOf, spUaLabel, spWhen, spUnitShow, spUnitMinutes, subCodecName, audioCodecText, langName, subLangName, zhHintFromTitle, langHintOfLabel, audioLabelOf, audioTrackParts, audioBadges, pickInitialAudio, spNumCheck 等.
  2. HTML / SVG / 属性片段构造: spFsBar (139-169), spMoreIcon (174-179), spSkeletonHtml (344-363), spWhoExc (400-408), spFollowBtn (458-465), spUsersBrief (603-609), spNumAttrs (808-812), 以及转义助手 spEsc (595-597).
- 安全相关:
  - spFsBar 对 o.title, o.src, o.segBar, o.segMenu, o.clear, o.followBar, o.menuId, o.menuGrp, o.k 直接字符串拼接, 内部不转义.
  - 当前调用点只有 spRenderLog 内 16578-16587 与 spRenderAudit 内 16798-16805: title / menuGrp / menuId / k 为字面量, src 为 `SP.log.src === 'err' ? 'err' : 'out'`, segBar / segMenu 来自 spSeg(SRC 常量表...), clearBtn / follow 由常量键生成. [读码] 当前未发现服务端未信任数据流入 spFsBar 的路径.
  - spWhoExc 只拼 users.length (数字) 与常量类名; spUsersBrief 先 spEsc 再拼常量 span; spSkeletonHtml / spMoreIcon / spFollowBtn 为静态或布尔 / 常量键; spNumAttrs 拼 spec 的 min / max / step 数值属性 (SP_NUM_SPECS 常量表). 当前调用点亦无未转义外部字符串 [读码].
- 结论: 计划 "sp-util.js 区分纯函数与 HTML 视图构造, 避免不受信任片段直接拼接" 是结构性要求: 现有纯度测试 (sputilcheck 500-503) 只检查标识符不含 SP/document/window/fetch/storage/location/history, 无法识别 HTML 构造; 且 spFsBar 的注释明确要求输出与旧版逐字一致, 拆分 / 加转义需同步 setcheck / tierlint / sputilcheck 的基线.
- 接线依赖: index.html:857 `<script src="/sp-util.js"></script>` 在主脚本前; serveSettings 12901 手工插入同样标签; server.js 11238 显式路由 /sp-util.js; selftest.js 43-45, 152-153 的桩服务也显式提供 /sp-util.js; tierlint.mjs 46-51 从 sp-util.js 读 spFsBar; setcheck.mjs 82-87 从 sp-util.js 读静态字面; commentlint.mjs 37 将 public/sp-util.js 纳入. 若拆成新文件, 上述接线都要同步.

## 7. 现有前端行为测试盘点与盲区

### 7.1 真实浏览器 (headless Chrome + CDP, Node 原生 WebSocket, 零依赖) 套件

[读码 test/ 文件头与 runall SUITES]:
- setcheck.mjs: 设置页九分区真实浏览器检查 + 大量源码字面 / 布局钉子 (7386 行); 含 SET_DOC 定义正则 (6277-6278), closeSetPage 正则 (6314), popstate 守卫字面 (7258) 等; 是 Q-07 改动最易误伤也最需要行为接管的套件.
- synclive.mjs: 双 Chrome 页跨管理员 SSE 失效同步 (855 行); 含源码正则段 (约 230-324) 钉住 spSyncClearAllDirty 单点 (269-273); 第 5c 节 (525-557) 是唯一 dirty 门浏览器用例, 仅覆盖同分区输入 + 远端广播; 第 6 节 (559-575) 覆盖只读账号 B 只看到自己会话; 未覆盖登出 / 401 / 换号后权限残留.
- admui.mjs: 远程管理员 UI 与权限矩阵镜像; 5d 节 (760-786) 踢自己后 SP.admin=false 与登录条; 6 节 (788-797) 退出后只断言 SP.admin=false 与 sessionStorage fb-admin 已清; 7 节错误口令; 未断言 SP.adm / SP.sess / SP.admTarget / SP.admUnit 清理, 也未做不同权限账号切换后的界面对照.
- setwrite.mjs, setovroot.mjs, sethash.mjs, capcheck.mjs, numcheck.mjs: 设置页写入 / 浮层 / 深链 / 缓存上限 / 数值校验的真实浏览器回归; 可作为设置页控件保存与 toast 的既有保护.
- e2e.mjs: 九分区 / 折叠 / 全屏 / 主题 / 四视口 / 回主页, 全程要求 JS 异常与 console.error 为 0.
- guardback.mjs, dlgback.mjs: 真 Chrome 历史 traverse 覆盖返回守卫 / 弹窗返回.
- sbrealtime.mjs, logpoll.mjs, logboundcheck.mjs, gracetailcheck.mjs, sbrepaint.mjs, sbdeskfull.mjs: 日志 / 审计流, 轮询, 滚动, 全屏, 优雅关闭帧.
- mobilecheck.mjs, mobmenu.mjs, landscapecheck.mjs, widecheck.mjs, selftest.js, refusecard.mjs, tmodel.mjs, cssvar.mjs, themedark.mjs: 移动端 / 布局 / 主题 / 拒绝卡等.
- 说明: 以上套件在 test/runall.mjs 的 SUITES / GROUPS 中登记, 多数自起临时实例 + 临时 profile, 不碰 8787; 本轮按只读约束未运行, 具体通过数以 lead 的隔离全量基线为准.

### 7.2 静态 / vm 结构套件 (会钉住本次重构)

- sputilcheck.mjs: 沙箱执行 sp-util.js 对拍 50+ 函数输出 SHA-256; 断言 sp-util 顶层 60 个名字; 断言 index.html 中 spEsc( 169 处及各函数调用点数 (532-543); 断言 analyze() 658 函数, parts.json 658 条, counts 72/325/261 (552-560); 纯度仅查 8 个标识符 (500-503).
- syncaliascheck.mjs: SyncBus 14 子字段键序与初值逐字 JSON (74-75); SP 22 键无 sync; 旧名零残留; analyze() 658 函数 (139).
- syncgatecheck.mjs: SyncGate 定义体逐字 (30-36), spSyncRegisterSpecs 内 17 gate + 2 guard, SP.admin 写点 6 处 (67-72), 全文 SyncGate.isAdmin() 22 次, vm 对拍 68 组合, 658 函数 (132).
- syncwiringcheck.mjs: SyncWiring 8+7 键与渲染委托序列, 总线函数体内引用, 658 函数 (125).
- partlint.mjs: index.html 顶层函数与 parts.json 一一对应; counts 一致告警.
- dpcheck.mjs / tierlint.mjs / commentlint.mjs / fwlint.mjs / versionlint.mjs / themelint.mjs: 结构 / 档位 / 注释 / ASCII 标点 / 主题一致性; 大改后需全跑.
- docacheck.mjs: 派生文档正文缓存 / ETag / 主题变体 / 失效 / 有界; serveSettings 改动后必跑.

### 7.3 Q-07 验收点对应盲区

| Q-07 验收点 | 现有覆盖 | 缺口 |
| --- | --- | --- |
| /settings 不挂主页全局快捷键, F5 正常刷新, 两宿主只加载本宿主事件 | 无 | grep F5 在 test/*.mjs 仅命中 mobmenu 注释一处; 无设置页 F5 用例; 无快捷键串入用例 |
| 登出 / 401 / 身份切换后权限显示与服务端一致 | admui 只验 SP.admin 与 sessionStorage; synclive 只验只读账号 B | 无 SP.adm / SP.sess / SP.admTarget / SP.admUnit 残留断言; 无不同权限账号切换; 无 401 / auth 帧后重登断言; 无 logout 服务端会话撤销断言 |
| 保存 A 不丢 B 草稿; SSE 重画有保护 | synclive 5c 仅同分区 dirty + 广播; 源码正则钉住全局清 | 无跨分区保存 A 清 B 用例; 无登录 / 登出 POST 误清草稿用例; 无 30s 超时 / 长时间草稿用例 |
| 数据域拉取失败有错误态, 重试或退避, 不显示零值伪装成功 | 无 | 无 SyncBus fetch 失败 / 重试 / 错误 UI 用例; 无 boot config 失败用例 |
| 共享模板节点由显式外壳保证, 两宿主可访问性完整 | 无 srAnnounce 测试; docacheck 只测缓存 | 无 /settings 必需节点清单断言; 无 #srAnnounce 存在与 announce 生效断言; 无 serveSettings 切片健壮性用例 |
| 真实浏览器覆盖上述路径, 不再主要依赖函数计数 / 源码快照 | 已有大量真实浏览器套件, 但多处结构套件钉计数 | 需新增 Q-07 浏览器套件, 并逐步把被拆分影响的计数 / 字面钉子改为行为断言或更新基线 |

## 8. 五步拆分设计

总原则: 先行为修复, 后结构迁移; 每步独立可验收; 保持经典脚本 + 无构建部署; 不删除正常主页快捷键 / 灯箱 / 返回守卫 / 滚动记忆; 不与 Q-05 / Q-06 同时写 index.html / server.js. 计划明确 Q-07 与 Q-06 独立推进, 但先修 F5 / dirty / 账号残留三个可复现缺陷再做模块拆分 (计划第 4 节依赖 5, 第 6 节批次 2).

### 步骤 0 (先行热修, 可并入步骤 1 的首个提交): F5 与主页快捷键串入

- 目标: /settings 不执行主页全局快捷键; 设置页 F5 走浏览器原生刷新; 主页 F5 软刷新与其它快捷键不变.
- 最小改动:
  1. index.html:21467 的 keydown 监听移出顶层无条件注册, 包成 `function bindHomeShortcuts()` 或放进 `bindHomeEvents()`; 只在 bootHome 中调用. 若为降低首步风险, 也可先加 `if (SET_DOC) return;` 作为第一行, 但最终应随步骤 1 迁入主页事件绑定函数.
  2. 同一原则处理 21552 hashchange (设置页无目录语义; 设置页 hash 变化不应 load), 以及 21227 / 21236 resize 中的主页逻辑 (迁入 bindHomeEvents 或至少加 SET_DOC 守卫; 设置页自身不需要 handleViewportChange 的主页菜单关闭部分, 但注意设置页浮层菜单的 resize 收起已由 spViewMenuClose / spFolderMenuClose 等完成, 需保留).
  3. 保留 20355 设置页 Escape, 9975 Tab trap, 18392 导航 / 登录气泡 Escape, 6725 popstate, 7827-7835 生命周期; 这些是共享或设置页必需.
- 验收: 真实 Chrome 中 /settings 焦点在 body / button / textarea 时按 F5 触发原生 reload (navigation type reload, 文档重新初始化, 无 /api/list 请求, 无 unhandledrejection); 焦点在 INPUT/SELECT 时同样原生刷新; / 与 t / Backspace 在设置页不触发主页动作 (t 不再改主题); 主页 F5 仍 preventDefault 并软刷新当前目录; 主页 /, t, Backspace, 灯箱快捷键, 返回守卫, 滚动记忆均正常.
- 风险: 把监听移入 bootHome 后, 主页启动完成前 (bootShared await 配置期间) 快捷键暂不可用, 可接受但需确认不破坏现有测试; 不要误删 20355 等设置页依赖的捕获监听.

### 步骤 1: 拆分主页与设置页启动逻辑与事件绑定

- 目标: SET_DOC 从散落判断变为显式宿主路由; 两个宿主只加载本宿主事件; 保留共享生命周期与共享设置浮层事件.
- 设计:
  - 在 public/index.html 主脚本顶部显式定义宿主: `const HOST = SET_DOC ? 'settings' : 'home';` (或 `Host = Object.freeze({ id: SET_DOC ? 'settings' : 'home', isSettings: SET_DOC })`), 保留 SET_DOC 兼容但逐步用 HOST 判断.
  - 把当前顶层绑定拆成三组并显式调用:
    1. `bindSharedEvents()` (bootShared 调用或脚本加载时调用一次): 主题 storage 同步, 设置浮层所需的 Esc / Tab / 菜单外点关闭, popstate 共享路由, pagehide / pageshow / visibilitychange / focus 的 SyncBus 与守卫生命周期. 需逐个核对 1.4 表, 不能按 "有 document 监听" 一刀切.
    2. `bindHomeEvents()` (bootHome 调用): 21467 全局快捷键, 21552 hashchange, 灯箱事件 (6638-6721), crumbs / tabs (6979-6993), sort / view 菜单 (21087-21117), 主页 resize / orientationchange (21227/21236), 主页菜单 pointerdown (21123), 详情面板 Esc (20884), contextmenu (20634), pagehide / visibilitychange 滚动记忆 (946-949), mainEl scroll / click / topFab, 触摸 .tap IIFE 等.
    3. `bindSettingsEvents()` (bootSettings 或 bootShared 后设置页调用): spWire 中设置页部分 (登录胶囊, 导航, 分区委托, 锁提示, lg/au 菜单, 设置页浮层), 20355 Escape, 设置页 resize 相关菜单收起. spWire 目前是一个大 IIFE (18355 起), 可先保留内部按 HOST 分派, 再逐步拆成两个函数.
  - boot 三函数保持名字与顺序, 但内部去掉冗余 SET_DOC 判断, 由 HOST 调度: `await bootShared(); if (HOST === 'settings') { await bootSettings(); return; } await bootHome();`. bootShared 只做真正共享: 主题采纳 / 应用, 同步总线注册 / 启动 / 初始连接, 共享生命周期; 配置拉取按宿主归属拆分 (见步骤 2 的 ConfigStore), 避免设置页拉两份 /api/config.
- 验收: /settings 下只有设置事件; 主页下灯箱 / 快捷键 / 返回守卫 / 滚动记忆 / 搜索 / 排序 / 视图全部正常; 设置页分区委托 / 登录 / 浮层 / 返回 / 全屏 Esc 正常; 两宿主启动无 JS 异常.
- 风险: 事件注册时机与元素存在性 (顶层 const 如 vEl / mainEl 在设置页为 null, 迁入函数后要保证只在对应宿主调用); 重复绑定; 设置页依赖的共享监听被误迁到主页; 现有测试 (setcheck / guardback / dlgback / mobmenu / e2e) 对历史与焦点敏感.

### 步骤 2: 域 store 与 SyncBus 失效调度, 补失败状态与重试

- 目标: 每个数据域有明确字段 / 初值 / apply / reset / 签名; SyncBus 只负责失效调度 / 去重 / 生命周期 / 错误状态; 拉取失败可见可重试, 不显示零值伪装成功.
- 设计:
  - 按域建立 store (可用简单工厂 `createStore(def)` 返回 { state, initial, apply, reset, sig } 或按域对象), 至少覆盖: config (me / admin / folders / overrides / users), thumb / cache (thumb, cleancfg, playcfg, conv), search (searchcfg, sridx, everything), jobs / play, admin (adm, sess), folders / browse, log / audit 流状态, principal / auth. 先不改变现有字段访问名 (SP.* / state.*), 用 store 作为字段所有者或 getter / setter 映射, 减少一次性重写风险; 或先为每个域声明 `{ fields, init(), apply(patch), reset(), sig() }` 并把 apply / sig 从 spSyncRegisterSpecs 抽出.
  - SyncBus spec 增加失败元数据: `lastOkAt`, `lastErrAt`, `lastErr` (消息 / status), `failCount`, `nextRetryAt`, `loading`; 不直接拥有业务字段. spSyncRun catch 中记录错误并 `log` / `diag` 到可见诊断, 不再完全静默; once 继续退避; snapshot 按 interval 退避或指数退避, manual 域失败后允许用户点重试或自动排一次重试; 增加 `spSyncRetry(key)` 统一重试入口 (清 lastErr 前保留旧数据并显示错误 / 重试 UI).
  - 渲染层: 首次失败且无 lastOk 时显示错误态 (含原因与 [重试] 按钮 `data-a="sync-retry" data-key="..."`), 不显示 0 B / 暂无会话 / 暂无索引等空态; 已有旧数据时保留旧数据并显示 "更新失败 / 重试" 提示; 错误文案复用现有 sp-empty / toast 风格.
  - SSE 连接失败 / 403 在连接态 UI 给出可观察提示 (至少 connState 之外的状态位供设置页显示); 403 denied 不重试但需提示权限变化.
  - bootShared 的 /api/config 失败改为显式错误状态 (主页显示加载失败 + 重试), 不再静默空目录.
- 验收: 注入域请求失败 (CDP 拦截 / 覆盖 fetch / 服务端 503) 后对应分区出现错误态与重试入口; 点击重试或退避后恢复; 首次失败不显示零值 / 空态; 已有数据刷新失败时旧数据保留且提示可见; 原有同步 / 流 / 缓存 / 搜索 / 管理面板用例不回归.
- 风险: 各域现有 sig / pick / apply 与 SP 动态槽耦合深 (如 thumb 被 cleancfg / playcfg / conv / prevmove 共同写), 先声明字段清单再迁移, 避免一次改完; 失败 UI 文案与空态测试 (setcheck / admu i / capcheck) 可能需更新; 避免把暂时网络抖动放大成整页错误, 保留 last good 数据.

### 步骤 3: 统一 resetPrincipalState()

- 目标: 登出, 401, 403 / auth 帧, 自踢, 账号切换时一次性清空 auth, admin, adm, sess, admTarget, admUnit 与 cfg 中派生权限快照, 重置 / 作废 SyncBus 中按身份生效的域状态, 断开旧 SSE, 再按新身份重取配置与渲染.
- 设计 (具体字段见 9.3):
  - 定义单一入口 `resetPrincipalState(reason)`; 所有路径只调用它, 不各自拼清理逻辑.
  - 清理: SP.auth=null + 删 fb-admin; SP.admin=false; SP.adm=null; SP.sess=[]; SP.admTarget=null; SP.admUnit=null; SP.cfg 中的 admin / me 派生快照清空或整份 SP.cfg 置 null 后重取 (至少清 admin.remotePerms / admin.userPerms / admin.myPerms / me); 视需要清 SP.thumb / SP.search / SP.jobs 等管理数据缓存 (非权限字段但属旧身份数据).
  - 同步总线: 断开 SSE (spSyncDisconnect(reason)); 对 per-principal 域 (adm, sess, users, roots, browse, cleancfg, thumb, playcfg, searchcfg, sridx, everything, jobs, conv, log, audit) 执行 seq++, active=false, busy=false, pending=false, nextAt=0, lastSig=undefined, suppressRender=false, resetNext=false, running=null, gateMiss=0; 清 renderQ 定时器 / held 标记; 清 dirty (身份切换时旧身份草稿不应带到新身份, 但需与步骤 4 的域级清标区分).
  - 顺序: 先记录当前 sid (如需服务端 logout), 调 spSyncDisconnect 停止旧连接; 调用 reset; 再按需 POST logout (带旧 sid) / 拉 /api/config; 重新 spAuthRender + spShowSec; 若新登录成功, 再 spLoadConfig -> spSyncConnect (新连接).
  - 修复 spLogout: 先带旧 sid 调 /api/admin/logout (让服务端真正删会话), 再 resetPrincipalState; 不再先 spAuthClear 导致无凭据 POST; 或 spFetch 支持显式 sid override.
  - 修复 spFetch 401: 去掉 `&& SP.auth` 限制, 401 一律 reset (内容会话过期时也退回只读); 403 至少同步 SP.admin / 权限状态或触发重取 config.
  - 修复 spOnLogin: 登录成功后先 reset 旧 principal (或确认已 reset) 再 spLoadConfig; 防止旧 SP.adm 被 spSyncMerge 合并 / 旧 spPerm 参与首屏.
- 验收: 不同权限的两个账号 (隔离测试内临时创建或 env 凭据) A 登录 -> 渲染权限 -> 退出 -> B 登录 -> 首屏与各分区权限显示与 B 的服务端权限一致; 401 (会话撤销 / 过期 / auth 帧) 后立即只读, 无旧 SP.adm / sess / admTarget / admUnit 残留; 自踢 / 全员下线 / 登出后旧 SSE 断开, 服务端会话被撤销; 快速退出再登录不会出现旧连接 auth 帧清掉新登录.
- 风险: reset 时清 SP.cfg 会影响只读页面显示, 需先保留基础只读文案再异步重取; 清 dirty 可能丢失同标签页草稿, 属身份切换的安全取舍, 需在契约写明; 现有 syncgatecheck 钉住 SP.admin 写点 6 处与 SP.admin=false 字面, 需同步更新.

### 步骤 4: 域 / 字段级 dirty 与草稿保护

- 目标: 只有提交成功的域 / 字段清标; 非提交容器保留草稿; SSE / 轮询重画按字段恢复或阻止覆盖.
- 设计:
  - dirty 身份从 "DOM 节点 + 随机 key" 改为稳定的 `(domain, fieldKey)` 或 `(section, fieldId)`; spSyncMarkDirty 记录 domain / field; dirtyAt 键不冲突; 定时器与节点解耦或在重画后按 key 重建.
  - 清除入口从 spFetch 全局移除; 改为显式提交结果: `spFetch` 接受 `dirtyKeys` / `dirtyScope` 选项, 或在各保存成功回调里调用 `spSyncClearDirtyFor(domain, fields)`; 写请求未声明范围时默认不清任何 dirty; 登录 / 登出 / 删除会话 / 清理缓存等非表单写不清草稿 (身份切换由 resetPrincipalState 统一清).
  - 渲染保护: `spSyncRenderHeld(sec)` 继续按容器判断 dirty / 焦点; 更细粒度可按字段判断, 重画前保存所有 dirty 字段的 value / selection, 重画后按稳定 key 恢复并重新挂 dirty 标记; 或对包含 dirty 字段的容器整体阻止重画直到该字段提交 / 显式放弃. 计划要求 "保存设置 A 不丢失设置 B 未提交草稿; SSE 重画有明确保护", 推荐先做到域级 / 容器级阻止 + 提交域精确清标, 再按字段恢复.
  - 30s DIRTY_TIMEOUT_MS 处理: 当前 30s 自动清标并重画会丢长草稿; 建议取消自动清标, 改为只在提交 / 用户放弃 / 身份切换时清; 若保留超时, 超时后应先保存草稿并在重画后恢复, 不得直接覆盖. 焦点门 FOCUS_TIMEOUT_MS 的 60s 强制重画恢复逻辑可保留并扩展到 dirty 字段.
  - 草稿放弃入口 (如切分区 / 刷新) 需有明确语义; 跨分区切回仍保留 (现有 5c 行为).
- 验收: 在 B 分区输入草稿 (如 search 结果条数 / cache 保留值), 在 A 分区保存 (任意非 GET 成功) 后 B 草稿值与 data-sync-dirty 仍在, 未被重画覆盖; A 自己的字段提交后清标; SSE 广播 / 轮询 / 焦点离开不会冲掉 B 草稿; 显式提交 B 后正常清标并接受服务端重画; 超过 30s 的草稿仍受保护.
- 风险: 需逐一梳理每个保存动作的提交字段映射 (spOnThumb / spOnCache / spOnPlay / spOnSearch / spOnAdmin / spOnUsers / spOnFolders 等), 漏映射会导致 dirty 永不清或草稿被覆盖; 现有 synclive 5c 与源码正则需改写; 焦点门与 dirty 门叠加时注意释放顺序.

### 步骤 5: 显式宿主外壳 / 模板槽位, 补 #srAnnounce, 区分共享工具模块, 完成真实浏览器回归

- 目标: 用显式模板槽位或共享壳片段替代 serveSettings 字符串切片; 启动校验宿主必需节点; #toast, #srAnnounce 等纳入共享外壳; sp-util.js 区分纯函数与 HTML 视图构造; 新增 Q-07 真实浏览器回归并接管被结构套件保护的不变量.
- 设计:
  - 共享外壳: 在 public/index.html 或独立共享片段 (如 public/shell.html / public/shell.js 常量, 无构建) 定义显式槽位标记: `<!-- @slot:theme-bootstrap -->`, `<!-- @slot:styles -->`, `<!-- @slot:settings-dom -->`, `<!-- @slot:shared-shell -->`, `<!-- @slot:scripts -->`; serveSettings 只按槽位替换 / 拼接, 不再用 indexOf / lastIndexOf 猜 script 与 DOM 边界.
  - 共享外壳节点清单至少包含 #toast 与 #srAnnounce (均 role=status / aria-live=polite), 两个宿主文档都输出; 可在 index.html 中用 `<!-- SP:SHELL -->` 标记出共享节点, serveSettings 读取该槽位; 或把 #toast / #srAnnounce 放进共享片段. 保留 SP:SETDOM 契约作为设置页主体槽位.
  - 启动校验: `assertHostShell(host)` 在 bootShared 检查必需节点 (settings: #setPage, #spNav, #spAuthBar, #spBack, #toast, #srAnnounce; home: #main, #status, #toast, #srAnnounce, #viewer 等), 缺失时在控制台 / 页面错误态报告; 服务端组装时也可对必需 id 做存在性检查, 缺失返回 500 或明确日志 (不静默).
  - 资源指纹: 若拆分新 JS / 壳片段, serveSettings 的 ETag / 派生缓存键必须纳入这些文件的内容指纹 (至少 size+mtime), 与 docacheck 同步.
  - sp-util.js 边界: 拆成 `public/sp-util.js` (纯变换 / 查表 / spEsc) 与 `public/sp-views.js` (或 `sp-html.js`: spFsBar, spMoreIcon, spSkeletonHtml, spWhoExc, spFollowBtn, spUsersBrief, spNumAttrs) 等经典脚本; 或在同文件内按区块分隔并加显式契约 / 转义; 无论哪种, spFsBar 对外部字符串参数应在构造器内转义 (title / src / menuId 等), 保留对既有字面量与输出字节的基线校验; 两个宿主都按明确顺序加载 sp-util -> sp-views -> main; 更新 server.js /sp-*.js 路由, serveSettings 注入, selftest.js 桩服务, tierlint / setcheck / commentlint / sputilcheck.
  - 真实浏览器回归: 新增 test/q07browser.mjs (或拆分 q07host / q07state), 自起隔离实例 + headless Chrome + CDP, 覆盖 7.3 表全部路径; 详细路径见第 10 节. 同步更新 README.md, docs/current/ARCHITECTURE.md 第 7 节, docs/current/CONFLICTS.md, 以及受影响的旧套件 (synclive / syncaliascheck / syncgatecheck / syncwiringcheck / sputilcheck / setcheck / parts.json).
- 验收: /settings 与 / 均包含 #toast 与 #srAnnounce, 主题切换 / 系统主题变化在设置页能写入 live region; 缺失必需节点的负向测试返回明确错误; serveSettings 不再依赖脆弱的 indexOf / lastIndexOf 脚本切片 (或至少有槽位校验与失败显式报错); sp-util 纯函数与 HTML 构造分离且调用点 / 输出基线不回归; Q-07 浏览器套件与既有 UI / 设置 / 同步套件全绿; 最终 node test/runall.mjs --iso 通过.
- 风险: 新脚本加载顺序 / 全局词法环境 (sp-util 当前是顶层 const / function, 经典脚本共享全局词法环境; 拆文件后 const 不再跨 script 可见, 需改为全局对象 / var / 挂到 window 或保持同文件); serveSettings 缓存失效; 大量 sputilcheck / tierlint / setcheck 基线需更新; 不要引入构建工具或运行时依赖.

## 9. 三个先行缺陷的修复方案 (细化)

### 9.1 F5 与快捷键串入

- 代码落点: 21467 监听注册处. 推荐方案: 抽出 `function bindHomeShortcuts()` 包住 21467-21523 整段, 在 `bootHome()` 开头或末尾调用一次; 这样设置页根本不注册该监听, 也不需要依赖 SET_DOC 早退. 首步最小热修可在 21467 回调首行加 `if (SET_DOC) return;`, 但需同时确认 21552 hashchange 与 21227/21236 resize 中的主页逻辑.
- 保留主页行为: F5 -> preventDefault + load(state.dir) 软刷新; / -> openSearch; Backspace -> goUp; t -> 主题切换 / 移动端 ☰; 灯箱内方向键 / 空格 / 字幕延迟 / Tab 循环全部保留.
- 测试要点 (CDP 真实按键, 不用页面内 new KeyboardEvent, 参考 setcheck 6922 对 Tab 的做法):
  - /settings 初始焦点 body: Input.dispatchKeyEvent keyDown/keyUp F5 (key 'F5', code 'F5', windowsVirtualKeyCode 116, nativeVirtualKeyCode 116) -> 期待新文档 (Page.frameNavigated 或 performance.navigation.type === 'reload'), 网络面板无 /api/list 请求, window.__errs 无 unhandledrejection; 旧行为下会无导航且出现 TypeError.
  - /settings 焦点在 #themeSeg button / textarea / input 时分别测 F5; 确保 input 内原生刷新不被破坏.
  - /settings 按 t 不改主题, 按 / 不聚焦搜索, Backspace 不调用 load; 主页同样按键行为不变.
- 额外发现: `t` 快捷键在设置页当前会真的切主题 (不是空转), 属可复现串入; `/` 与 Backspace 在设置页是空转, 但修复应统一由宿主隔离.

### 9.2 dirty 域级清理

- 最小安全热修 (可在步骤 4 之前先落):
  1. 删除 spFetch 8578 行的全局 `spSyncClearAllDirty()` 调用.
  2. 新增 `spSyncClearDirtyIn(scope)` 或 `spSyncClearDirtyKeys(keys)`: 只清指定域容器内的 dirty 节点, 或按 `data-sync-key` 精确清; 不清 SyncBus.dirtyAt 整表, 只 delete 对应 key; 只释放对应分区的 held.
  3. 每个写操作成功回调显式声明提交字段, 例如 `spFetch('/api/searchcfg', { method:'POST', json:..., dirty: ['search'] })` 或 `spFetch(..., { dirtyKeys: ['resultMax', ...] })`; 没有声明的写操作不清任何 dirty.
  4. 30s 超时改为不清标 (或超时前保存草稿并在重画后恢复); 先保证不丢草稿.
- 字段级演进 (步骤 4): dirty 状态记录 `{ domain, key, value, selStart, selEnd }`; 重画前 `captureDirty(section)` 保存, 重画后 `restoreDirty(section)` 恢复 value / 焦点 / 选区并重新标脏; 或对含 dirty 字段的容器继续 held 直到提交.
- 回归: 扩充 synclive 或新增 q07 用例: 在 search / cache / users 等两个不同分区各填未提交值 -> 在一个分区触发保存成功 (真实 POST) -> 另一分区值与 dirty 标记保留; 等 SSE 广播 / 轮询重画后仍保留; 提交该分区后清标; 检查 login / logout POST 不再误清草稿; 超过 30s 的草稿保留. 同时更新 synclive 269-273 源码正则与 dirtyCallCount 断言.

### 9.3 resetPrincipalState()

- 建议实现 (伪代码, 符号名为提案):
  ```
  function resetPrincipalState(reason) {
    try { spSyncDisconnect(reason || 'principal'); } catch (_) {}
    spAuthClear();                 // SP.auth=null + sessionStorage fb-admin
    SP.admin = false;
    SP.adm = null;
    SP.sess = [];
    SP.admTarget = null;
    SP.admUnit = null;
    if (SP.cfg) {                  // 清派生权限快照, 基础只读字段可保留或整体重取
      if (SP.cfg.admin) {
        delete SP.cfg.admin.remotePerms;
        delete SP.cfg.admin.userPerms;
        delete SP.cfg.admin.myPerms;
      }
      SP.cfg.me = null;
    }
    // 重置 per-principal 域 spec 与 renderQ / dirty
    spSyncResetPrincipal(reason);
    spAuthRender();
  }
  ```
- 调用点:
  - spLogout: 先捕获旧 sid, 带旧 sid POST /api/admin/logout (spFetch 支持 sid override 或手动 fetch), 再 resetPrincipalState('logout'), 再 spLoadConfig 拉只读 /api/config, spAuthRender, spShowSec.
  - spFetch 401: 无论 SP.auth 是否存在, 调 resetPrincipalState('401') (内部 disconnect), 不再重复手写三件套; 403 时至少 SP.admin=false 并触发配置重取 / 只读重画.
  - spSyncAuthLeave: 调 resetPrincipalState('auth') + retryMs=1000; 注意 auth 帧是服务端要求退只读, 不应立刻自动重连; spLoadConfig 仅在重新登录时调用.
  - 自踢分支 18306-18314: 调 resetPrincipalState('kicked').
  - spOnLogin: 成功拿到 lg 后, 若之前存在旧 SP.adm / SP.sess / SP.admTarget / SP.admUnit 或 SyncBus 旧连接, 先 resetPrincipalState('switch') 再写入新 SP.auth? 注意 spLogin 内部在 spFetch 成功前已经会写 SP.auth; 更稳妥是在 spLogin 开始时 (用户提交新凭据时) 先 reset 旧 principal, 但保留旧 sid 用于 logout 可选; 或成功后显式清旧 adm/sess/target/unit 与旧连接再 spLoadConfig. 设计需保证不会清掉刚写入的新 SP.auth.
- 需要同步的测试: syncgatecheck 的 SP.admin 写点 6 处 / SP.admin=false 字面计数; syncgatecheck 的 spSyncAuthLeave / spFetch 体断言; admu i 退出路径可加 SP.adm / SP.sess 断言; 新增不同权限账号切换的浏览器用例.

## 10. 真实浏览器回归路径

### 10.1 基础设施

- 既有模式 [读码 test/setcheck.mjs, synclive.mjs, gracetailcheck.mjs, admu i.mjs]:
  - 自起临时实例: spawn(process.execPath, [server.js], { env: PORT + LANSHELF_DATA + LANSHELF_CACHE + LANSHELF_LOG_DIR + SEARCH_ENGINE=index + SHARP_DISABLE=1 ... }), 临时数据目录; 等待 /api/config 就绪.
  - headless Chrome: `--headless=new --remote-debugging-port=PORT --user-data-dir=临时 profile --no-first-run --disable-gpu ...`; 通过 http://127.0.0.1:CDP/json/list 取 webSocketDebuggerUrl, Node 原生 WebSocket 发 CDP 命令; 零第三方依赖.
  - 页面异常捕获: 注入 window.__errs / unhandledrejection / error / console.error 收集 (admu i / e2e 已有).
  - 真实按键: CDP Input.dispatchKeyEvent (setcheck 6922 已用于 Tab), 不用页面内合成 KeyboardEvent 冒充真实按键.
  - 网络观测: CDP Network.enable / Network.requestWillBeSent 统计 /api/list, /api/config, /api/sync/events 等请求; 或 Fetch.enable 拦截 / 改状态注入 401 / 403 / 503 / 延迟.
  - 隔离纪律: 不碰真实 8787 / config / logs; 测试账号用隔离实例内随机生成或环境变量 (LS_USER / LS_PASS), 不把全局基线口令写入仓库.
  - 运行入口: 新套件加入 test/runall.mjs SUITES (base:false, 自起实例), 最终 `node test/runall.mjs --iso`; 相关既有套件用 `node test/runall.mjs --only=setcheck,synclive,admui,...`; 手工交互回归按计划用桌面 Chrome 与模拟器 OnePlus_Ace5 内 Via (局域网 IP, 非模拟器 127.0.0.1) 复核.

### 10.2 建议用例矩阵

| 编号 | 路径 | 操作 | 断言 |
| --- | --- | --- | --- |
| Q07-01 | 设置页 F5 原生刷新 | 打开 /settings, 焦点 body / button / textarea, CDP 发 F5 | 发生文档 reload (navigation type reload), 无 /api/list 请求, 无 unhandledrejection, 设置页仍停在原分区 |
| Q07-02 | 主页 F5 软刷新保留 | 打开 / 进入目录, CDP 发 F5 | 页面不整页重载, 发出 /api/list 且当前目录列表重画, 无异常 |
| Q07-03 | 快捷键宿主隔离 | /settings 按 t, /, Backspace, 方向键, 空格, Escape | 不切主题 / 不聚焦主页搜索 / 不触发主页 load; 设置页自己的 Esc / 导航 / 浮层仍正常; 主页同键位全部正常 |
| Q07-04 | 登出后权限清空 | 远程账号 A (有部分权限) 登录设置页 -> 退出 | SP.admin=false, SP.auth=null, SP.adm=null, SP.sess=[], SP.admTarget=null, SP.admUnit=null; 胶囊显示只读 / 未登录; 服务端旧 sid 失效 (带旧 sid 请求 401) |
| Q07-05 | 换号后权限一致 | 退出 A -> 登录不同权限账号 B -> 进入各分区 | 首屏与各分区按钮置灰 / 只读 / 权限卡片与 B 的服务端 myPerms / remotePerms 一致; 无 A 的会话 / 目标账号 / 权限残留; 旧 SSE 不再收到 / 不误清新登录 |
| Q07-06 | 401 / auth 帧 | 登录后通过服务端撤销会话或踢出 (或 CDP 注入 401 / auth 帧) | 立即退回只读, 清 SP.auth / SP.admin / SP.adm / SP.sess / SP.admTarget / SP.admUnit, 旧 SSE 断开, 页面不残留旧权限控件 |
| Q07-07 | 保存 A 保留 B 草稿 | 分区 B 输入未提交值 (如 search resultMax 或 cache 保留值) -> 分区 A 保存 (非 GET 成功) -> 等广播 / 轮询 | B 的 value 与 data-sync-dirty 保持, B 未被重画覆盖; A 自己提交字段清标; 非提交的登录 / 登出 POST 不清草稿 |
| Q07-08 | SSE 重画保护 | B 分区 dirty -> 另一端修改触发广播 -> B 收到失效 | B 保持 held / 草稿保留; 清除 dirty 或提交后重画出现新值; 长于 30s 仍保留 |
| Q07-09 | 域失败错误态 | CDP 拦截 /api/thumbcache 或 /api/searchcfg 返回 503 / 断网 -> 打开对应分区 | 显示错误提示与重试按钮 / 退避, 不显示 0 B / 暂无索引 / 空会话作为成功; 重试成功后恢复并清错误态 |
| Q07-10 | 共享外壳与 live region | 分别打开 / 与 /settings, 检查 DOM | 两文档都有 #toast 与 #srAnnounce (role=status, aria-live=polite); 设置页切主题 / 系统主题变化后 #srAnnounce 文本更新; 缺必需节点负向检查报错 |
| Q07-11 | 既有交互基线 | 主页灯箱快捷键 / 返回守卫 / 滚动记忆 / 搜索 / 排序 / 视图; 设置页九分区 / 浮层 / 全屏 / 返回 | 与整改前行为一致, 无 JS 异常; 可复用 e2e / guardback / dlgback / setcheck / mobmenu 等既有套件 |
| Q07-12 | serveSettings 模板健壮性 | 请求 /settings, 核对脚本顺序 / 内联样式 / 共享壳 / 必需节点; 修改 index 或壳文件后 ETag 变化 | 返回文档结构完整, 无主页专属 DOM (#main / #viewer 等), sp-util 与新脚本均加载, 缓存失效正确 (docacheck 扩展) |

## 11. 风险与测试夹具影响

1. 结构钉子集中失效 [读码]:
   - syncaliascheck.mjs 74-75, 139: SyncBus 14 键逐字 JSON 初值, 658 函数. 任何给 SyncBus 加 error 字段或拆 store 都会失败, 需更新基线并说明.
   - syncgatecheck.mjs 30-36, 67-75, 132: SyncGate 定义体逐字, SP.admin 写点 6 处, SyncGate.isAdmin() 22 次, 658 函数. resetPrincipalState 集中 SP.admin=false 后会改变计数.
   - syncwiringcheck.mjs 125: SyncWiring 8+7 键与委托序列, 658 函数.
   - sputilcheck.mjs 500-560: sp-util 60 个顶层名字, 各调用点计数 (spEsc 169 等), 658 函数, parts.json counts 72/325/261. 拆分 sp-views 或改调用点后必须更新.
   - synclive.mjs 269-273: dirty 全局清源码正则与调用点 <=3; 修 dirty 必改.
   - setcheck.mjs 6277-6278, 6314, 7258 等: SET_DOC 定义正则, closeSetPage 正则, popstate 守卫字面; 移动代码或改条件会失败.
   - partlint.mjs / parts.json: 顶层函数增删或迁出 index 必须重生成 parts.json; 新增文件需确认 tools/dev/parts.mjs 与 partlint 范围.
   - tierlint / setcheck 对 spFsBar / spFollowBtn 等输出字节与 data-a 字面有断言; sp-util 加转义或拆文件后同步.
2. 行为回归风险 (计划第 7 节已点名): 事件绑定, 快捷键, 灯箱, 返回守卫, 草稿 dirty 清理, 权限状态, 共享模板节点. 控制手段: 每步先补真实浏览器行为用例, 再改结构; 逐项对照既有套件; 桌面 Chrome + 模拟器 Via 手工复核; 对有意变化 (如设置页不再响应 t / F5 行为改变, dirty 超时语义改变) 在报告与契约中列明.
3. 脚本加载与全局词法环境: 当前主脚本依赖顶层 const / function 在同一 script 内共享; 拆成多个经典脚本时 const 不会挂到 window, 后续脚本不可见. 需统一命名空间 (如 `window.LanShelfHost` / `window.LanShelfUtil`) 或先保持单文件内模块化再分文件; 同时更新 index.html, serveSettings, server.js 路由, selftest.js 桩, sputilcheck, tierlint, setcheck, commentlint.
4. serveSettings 缓存与指纹: 派生文档缓存键含 index.html 与 app.css 指纹; 若新增壳片段 / JS 文件, 必须把其指纹纳入 ETag 与键, 否则旧缓存持续命中; docacheck 的 36 条基线需同步.
5. 认证与 SSE 时序: 修 spLogout 的 sid 传递与 disconnect 顺序; 换号时防止旧连接 auth 帧清掉新登录; 服务端 25s 心跳窗口内旧连接仍存活, 客户端必须主动断开; 测试用隔离实例临时账号, 不写死全局凭据.
6. 失败 UI 与旧空态文案: 引入错误态后, 既有断言 "暂无会话 / 0 B / 暂无索引" 的空态用例需区分加载失败与真实空数据, 通过注入失败用例 + 正常空数据用例分别覆盖.
7. 无构建 / 无新依赖约束: 不引入打包器, 第三方库; 新测试沿用 Node 原生 WebSocket + CDP 模式; 所有改动同步 README / ARCHITECTURE / CONFLICTS / 任务包.

## 12. 未解决与待确认

- [待确认] 隔离全量基线结果尚未由 lead 记录到任务包; 本分析未运行测试, 不能给出当前通过数.
- [待确认] 设置页 F5 的未处理拒绝是否触发全局 unhandledrejection UI (当前代码未发现全局处理; 需真实浏览器确认). 无论是否有 UI, preventDefault + load(state.dir) 已由源码确认.
- [待确认] 登录 / 401 后的首屏权限显示在真实浏览器中的具体错显形态 (受当前所在分区与异步竞态影响), 需在实现步骤 3 前用隔离浏览器复现并固化为回归用例.
- [待确认] spFsBar 等 HTML 构造器是否已有调用方计划传入服务端字符串; 当前调用点均为常量 / 归一值 [读码], 拆分方案可按纯函数 / 视图构造分区而不改变输出字节.
- [待确认] sp-util 拆分为新文件时的命名与加载顺序需 lead 确认; 建议 sp-util.js (纯变换) + sp-views.js (HTML 构造) 或同文件显式分区, 并在步骤 5 前先补输出字节基线.

## 13. 本轮写范围与状态

- 仅写入: docs/work/T-20261218-10/analysis.md (本文件) 与 docs/work/T-20261218-10/status.md.
- 未修改: 任何产品代码, 测试, 当前契约, 其他任务包文件; 未启动服务, 未运行测试, 未执行 git 提交.
- 共享任务 task-8: 已读取 revision 1 并 claim (返回 revision 2, status in_progress, owner analyst-q07).
