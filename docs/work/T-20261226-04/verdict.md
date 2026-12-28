# T-20261226-04 独立复核结论

任务编号: T-20261226-04

复核者: t04-reviewer (独立只读复核)

复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (T-03 与 T-04 改动均在工作区, 未提交)

结论: **[PASS] 接受** (产品实现, 新增测试, 文档与回归未发现阻塞性缺陷; 3 处非阻塞边界缺陷与若干残余风险见第 5 节, 不影响验收.)

最后更新时间: 2026-12-27 03:18 +08:00

## 1. 结论摘要

- 工作区改动范围与 brief 允许范围一致: 仅 `public/index.html`, `public/app.css`, `test/playmodes.mjs` (新建), `test/runall.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 以及 T-03 已通过复核的 `test/playerstage.mjs` 与任务包文档. `server.js`, `src/**`, `config/**`, `logs/**`, `public/parts.json`, `PROJECT-MAP.md` 与既有测试逻辑 (`playercontrols`/`playerdecode`/`selftest`/`e2e`/`cssvar` 等) 未改; 未执行 git commit / git push.
- 对照 brief 与桌面计划 §4.1-§4.5, §5.1-§5.4, §6, §7, §8, §9.1-§9.5 逐项读码并实测: 五模式自然结束, 队列过滤与快照, 随机袋公平与手动导航重建, 转码/音轨选择屏不自动确认, 失败不跳过, 当前视频出错不动作, 关闭灯箱不动作, 偏好保存与容错, 无切换 toast, 顶栏/底栏/面板视觉, 移动 361/320 布局, quiet auto-next 均符合口径.
- 亲自串行执行: `playmodes` 334/0, `playercontrols` 132/0, `playerstage` 191/0, `playdecode` 35/0, `selftest` 292/0, `cssvar` 8/0, `e2e` 34/0; `fwlint`/`bomlint`/`commentlint`/`partlint`/`runall --only=doc` (6/6)/`git diff --check` 全部通过.
- 独立临时探针 (仅写 `%TEMP%\t04probe\`, 已清理) 实测确认: order 自动下一部与 one 循环重播的 rAF 采样中可见控件帧数均为 0; 模式面板与外部直链面板双向互斥; step/showCurrent 与 closeViewer 清理干净; 同时确认 3 处非阻塞边界: 窗口态 Space 暂停/继续后 `autoAdvance` 残留, `setEnabled(false)` 不关闭模式面板, 320px 下 10 小时时长文本使右侧按钮侵入安全内边距 (不重叠不裁切).
- 判定: [PASS] 接受. 第 5 节 N1-N9 作为非阻塞附注与残余风险, 其中 N1/N2/N3 建议另案修复, 不阻塞本次验收.

## 2. 审查范围

必读文档 (已完整读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261226-04/brief.md`, `status.md`, `report.md`, `design.md`, `evidence/*.log`
- `docs/work/T-20261226-03/report.md`, `verdict.md`
- 桌面计划 `C:\Users\CyLin\Desktop\12.26\T-20261226-04 视频播放模式-计划文案.md` 与 `C:\Users\CyLin\Desktop\12.26\播放模式样板\样板说明.md`
- 可用技能/工具: 本会话技能目录无与 LanShelf 播放器或测试相关的专用技能; 使用本机 shell, 读码/搜索工具, 系统 Node 与 Chrome 完成复核.

工作区改动 (`git status --short`):

- 修改: `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, `public/app.css`, `public/index.html`, `test/README.md`, `test/runall.mjs`
- 新增未跟踪: `test/playerstage.mjs`, `test/playmodes.mjs`, `docs/work/T-20261226-03/**`, `docs/work/T-20261226-04/**`
- 未修改: `server.js`, `src/**`, `config/**`, `logs/**`, `public/parts.json`, `PROJECT-MAP.md`, 既有测试文件; 未提交未推送.

代码审阅重点 (`git diff` 全量 + 当前源码调用点):

- `public/index.html` `window.PlayerControls`: `MODE_IDS`/`MODE_ICON`/`MODE_LIST`/`normalizeMode`/`readStoredMode`/`writeStoredMode`/`shuffleCopy`/`shuffleReset`/`shuffleNext`/`videoQueueIndices`/`modeMenuHtml`; `createController` 的 `mode`/`modeOpen`/`naturalEndCount`/`seekEnded`/`autoAdvance`, `snapshot().menuOpen = menuOpen || modeOpen`, `_debug().overlayHold = menuOpen`, `openModeMenu`/`closeModeMenu`/`placeModeMenu`/`applyMode`/`renderModeButton`/`syncModePanelSelection`, `onPlay`/`onPause`/`onEnded`/`onTime`/`onSeek`/`onError`/`onEmptied`/`onReady`/`onWaiting`/`onPlaying`, `resetState`/`bind`/`unbind`/`setEnabled`/`destroy`/`onViewerClose`/`setVideoKind`, `mount` 内面板键盘与外部 pointerdown, `syncVisible`/`applyChrome`.
- 主脚本: `showChooseDialog`/`#vcUse` 唤醒, `hideOpenLink`/`fillOpenLink`/`showOpenLink` 调用 `syncPlayerOverlayHold`, `openViewer` 重置随机袋, `showCurrent(opts)` 的 `setAutoNext(opts.reason==='auto')`, `closeSubMenu`/`vSubBtn.onclick` 与模式面板互斥, `step` 调 `onManualNav`, `closeViewer` 清袋并 `hideOpenLink`, `closeAllMenus` 关闭模式面板, `vEl` wheel 排除 `#vCtlModeMenu`, 全局 keydown 的 `wake()`, `playerGlue` 的 `modeBag`/`modeOf`/`videoQueue`/`resetBag`/`onModeChange`/`onManualNav`/`onViewerCloseGlue`/`dismissTransientForMode`/`replayCurrent`/`currentVideoEntry`/`willAutoContinue`/`onNaturalEnded`.
- `public/app.css`: `:root` 与 `html[data-theme="light"]` 的 `--accent-line`; `.ov-open.ov-act` 系列与 `[hidden]`/hover/focus/`.on`/`[aria-expanded="true"]` 组合; `.vctl .vctl-mode` 默认/激活/展开/折角/label; `.vmenu.ov-modemenu` 面板; `<=720px` 44x44 纯图标/行高 44/gap 6/time margin 0; `(hover:none)` 与 `prefers-reduced-motion`; 既有 `.ov-open`/`.ov-sub.on`/`.vmenu`/`.vctl*` 基础规则对照.
- `test/playmodes.mjs` Part A 纯函数 + Part B 真实隔离实例与 headless Chrome 用例结构, 断言密度与夹具; `test/runall.mjs` 仅 `GROUPS.ui` 与 `SUITES` 追加 `playerstage`/`playmodes`; `test/README.md` 两行套件说明.
- T-03 回归: `playerstage` 191 断言与 `playercontrols` 132 断言覆盖整层显隐/舞台几何/字幕上移/缓冲/悬停焦点/翻页条设置.

## 3. 实际命令与结果 [实测]

全部按串行执行, 未与其它测试并行; 运行前核对仅存在无关的 `service-host.mjs` node 进程, 测试端口均空闲; 运行后无残留 Chrome/测试 server 或 `ls-playmodes-*`/`fb-pm-chrome-*`/`t04-probe*` 临时目录. 复核者未运行 `mobilecheck`/`mobmenu` (brief 必需清单与 lead 定向列表未含; 移动端顶栏/底栏/面板由 playmodes B8 与 playerstage 移动触摸用例覆盖).

| 命令 | 结果 |
| --- | --- |
| `git status --short` / `git diff --stat` / `git diff --check` | 改动文件与 brief 允许范围一致; `git diff --check` 退出 0 |
| `node test/playmodes.mjs` | 退出 0, 127s, `RESULT playmodes: 334 passed / 0 failed`; 无未捕获页面异常 |
| `node test/playercontrols.mjs` | 退出 0, 77s, `RESULT playercontrols: 132 passed / 0 failed` |
| `node test/playerstage.mjs` | 退出 0, 196s, `RESULT playerstage: 191 passed / 0 failed`; 无未捕获页面异常 |
| `node test/runall.mjs --iso --only=playdecode,selftest,e2e,cssvar` | 退出 0, 3m36s, `COUNTS selected=4 passed=4 failed=0 skipped=0`: playdecode 35/0, selftest 292/0, cssvar 8/0, e2e 34/0 |
| `node test/fwlint.mjs` | 退出 0, `871 文件, 零全角` |
| `node test/bomlint.mjs` | 退出 0, `854 文件, 无 BOM` |
| `node test/commentlint.mjs` | 退出 0, 扫描 177 个文件, 违规 0 处 |
| `node test/partlint.mjs` | 退出 0, 3 项通过, 0 处违规, 729 个顶层函数均有标记 |
| `node test/runall.mjs --only=doc` | 退出 0, 4.5s, `COUNTS selected=6 passed=6 failed=0 skipped=0` |
| `node --check test/playmodes.mjs` / `test/playerstage.mjs` / `test/runall.mjs` | 均退出 0 |
| 独立临时探针 `%TEMP%\t04probe\probe.mjs` (端口 8992/9432, 临时 DATA/CACHE/LOGS, 结束后清理) | 退出 0; P0-P5 结果见第 5 节与下表 |

独立探针结果摘要 (headless Chrome 1305x900 窗口态, 除 P4 为 320x568 触摸仿真):

| 编号 | 场景 | 实测结果 |
| --- | --- | --- |
| P0 | order 模式 20s 长片自然结束自动进入下一部, rAF 采样 | 36 帧, `visFrames=0`; 切换后 `visible=false`, `autoAdvance=true`, `vchrome-hidden=false` (窗口态仅底栏, 最终隐藏) |
| P1 | one 模式 20s 长片, 底栏先自动隐藏, 自然结束回绕, rAF 采样 | 35 帧, `visFrames=0`; 回绕后 `visible=false`, `autoAdvance=true`; 未见控件闪现帧 |
| P2 | 窗口态 order 自动下一部后, 用 CDP Space 暂停再继续 | 暂停后 `visible=true, paused=true, autoAdvance=true`; 继续后 `visible=false, paused=false, autoAdvance=true`; 3.3s 后仍 `visible=false, autoAdvance=true` (标志残留, 底栏立即隐藏而非保留 3s) |
| P3 | 模式面板打开时调 `setEnabled(false)` 再 `setEnabled(true)` | false 后 `visible=false, root hidden/inert`, 但 `modeOpen=true, panel.hidden=false, aria-expanded=true, menuOpen=true`; true 后原面板重新显示且仍为打开态 |
| P4 | 320x568 移动视口底栏, 分别写入 `0:02 / 0:20`, `1:00:00 / 1:00:00`, `10:00:00 / 10:00:00` 量矩形 | 短时长与 1 小时: 按钮 44px 且 `#vCtlFs` 右缘 308px (安全内边距内), 无重叠; 10 小时: time 宽 99.3px, mute/mode/fs 右移到 173.3/223.3/317.3px, 无重叠无裁切, 但 fs 右缘距视口仅 2.7px (侵入右侧 12px 内边距约 9.3px) |
| P5a | 外部直链面板打开, 再开模式面板, 再关模式面板 | 直链面板: `overlayHold=true, modeOpen=false, menuOpen=true, visible=true`; 开模式: `overlayHold=false, modeOpen=true, menuOpen=true, visible=true`; 关模式: 两者 false, `visible=true` |
| P5b | 模式面板打开, 再 `showOpenLink` | `modeOpen=false, panelHidden=true, aria-expanded=false, overlayHold=true, menuOpen=true, visible=true` |
| P5c | 模式面板打开时 `step(1)` | 进入 idx 1, `modeOpen=false, panelHidden=true, aria-expanded=false, menuOpen=false, overlayHold=false`, `visible=true` |
| P5d | 模式面板打开时 `closeViewer(true)` | `open=false, hasVideo=false, modeOpen=false, menuOpen=false, overlayHold=false, panelHidden=true, aria-expanded=false, visible=false` |

## 4. 对照 brief 与计划逐项核查

证据标注: [实测] = 本次实际运行; [读码] = 只读当前源码; [推断] = 未直接运行验证.

### 4.1 modeOpen 与 T-03 menuOpen/syncPlayerOverlayHold 合并与互斥

- [读码] 控制器 `menuOpen` 只由 `setMenuOpen` 与 `resetState` 写; `modeOpen` 只由 `openModeMenu`/`closeModeMenu`/`resetState`/`onError` 写; `snapshot().menuOpen = menuOpen || modeOpen`; `_debug().overlayHold = menuOpen`; T-03 的 `syncPlayerOverlayHold` 语义不变, 只写 `menuOpen`.
- [读码] `openModeMenu` 先置 `modeOpen=true`, 再经 `onModeMenuOpen -> dismissTransientForMode` 关闭字幕菜单 (`closeSubMenu(false)`) 与外部直链面板 (`hideOpenLink()`); 二者触发的 `syncPlayerOverlayHold -> setMenuOpen(false)` 只清 `menuOpen`, 因 `modeOpen` 已为 true, `snapshot().menuOpen` 仍为 true, 不会误隐整层. `showControls()` 同时清除 `autoAdvance`.
- [读码] 反向: `vSubBtn.onclick` 打开字幕菜单前先 `closeModeMenu(false)`; `showOpenLink` 先 `closeModeMenu(false)`; `showChooseDialog` 先 `closeModeMenu(false)`; `closeAllMenus` 关闭模式面板; `resetState`/`onViewerClose`/`destroy` 隐藏面板并清 `modeOpen`/`menuOpen`/`aria-expanded`; `onError` 在 `modeOpen` 时关闭模式面板.
- [实测] playmodes B1 覆盖字幕菜单与模式面板双向互斥且 `menuOpen` 保持; B6 覆盖伪全屏打开面板超过 3000ms 保持整层, 关闭后重新计时; 探针 P5a/P5b 覆盖外部直链面板与模式面板双向互斥; P5c/P5d 覆盖 step/showCurrent 与 closeViewer 清理; playerstage 覆盖字幕菜单/外部面板 hold 合并.
- [实测] 无整层误隐/误显或面板被自动隐藏的阻塞缺陷. 非阻塞边界见 N2 (setEnabled(false) 不关闭面板).

### 4.2 ended/timeupdate 防重, seekEnded, 出错/关闭/旧 video, 循环与单视频

- [读码] `onEnded`: `if (ended) return; if (!video || !video.ended) return; if (error) return;`; `onTime` 仅在 `video.ended && !ended` 时调用 `onEnded`; `naturalEndCount` 仅在真正调用 `onNaturalEnded` 前自增; `onPlay`/`onSeek` 恢复 `ended` 与 `seekEnded`; `bind` 时 `seekEnded=false` 且 `unbind` abort 旧监听.
- [读码] `onSeek`: `currentTime >= duration - 0.05` 置 `seekEnded=true`; 手动拖到末尾时 `onEnded` 只同步重播 UI 并 `return`, 不调用 `onNaturalEnded`; 拖回或重播 (`onPlay`) 清除. `onError` 置 `error=true, ready=false, playing=false, paused=true`, 不调用自然结束回调.
- [读码] `currentVideoEntry` 校验 `viewer.open`, `v === vStage.querySelector('video')`, 当前条目 `!dir && kind==='video'`; 旧元素/关闭后的回调直接返回; `closeViewer` 先清随机袋, `onViewerClose` 置 `autoAdvance=false` 并 `unbind`, `vStage.innerHTML=''` 移除旧 video; `showCurrent` 无 `pushState`/`replaceState`.
- [实测] playmodes B2: stop 完整 3s 自然播完一次计数/重播/额外 ended 不重复; one 两轮同元素; order a->b->c->d 各一次, 末部停; list 回首个视频; wrap 跳过首项图片; shuffle 4 视频 8 次切换两轮覆盖; 单视频 order 停, one/list/shuffle 同元素回绕; B4: 关闭灯箱/当前视频出错/拖到末尾不触发; playerstage 覆盖关闭灯箱清理.
- [实测] 探针 P0/P1: order 自动下一部与 one 循环重播的 rAF 采样 `visFrames=0`, 无控件闪现帧 (理论残余见 N6).

### 4.3 五模式真实自然结束行为

- [读码] `playerGlue.willAutoContinue` 与 `onNaturalEnded` 对 stop/one/order/list/shuffle 的判定一致; `onNaturalEnded` 按 `videoQueueIndices(viewer.list)` 的当前视频位置分发: stop 无动作; one 同一 video `currentTime=0` + `play()`; order 下一部, 末部停; list 下一部, 末部回队列首个视频; shuffle 走 `shuffleNext`; 单视频 order 停, one/list/shuffle 回绕; 自动下一部经 `showCurrent({reason:'auto'})` 不写历史.
- [实测] playmodes B2/B3 覆盖五模式真实自然结束, 顺序到头停, 列表循环回首个视频, 随机两轮覆盖与轮次首尾不重复, 无相邻重复, 仅队列视频; B3 覆盖中途切换模式同一元素不重置进度, 下一次自然结束按新模式动作; 手动导航在随机/连播模式按原列表顺序与边界.
- [读码] 随机袋: `shuffleReset` 以当前视频为本轮已播并洗牌其余; `shuffleNext` 过滤陈旧/重复/当前项, 一轮耗尽重洗整条队列且多于一部时保证新首部不等于刚播完项; 手动 `step` 后 `onManualNav` 以新当前重建; 切到 shuffle 时 `onModeChange` 重建, 切其它模式清袋; `openViewer` 重建, `closeViewer` 清袋; 袋只在内存, 不写 localStorage.

### 4.4 队列与自动下一部

- [读码] `videoQueueIndices(list)` 只收 `e && !e.dir && e.kind === 'video'` 的索引, 保持 `viewer.list` 顺序; `viewer.list` 由 `openViewer` 对传入快照过滤 `!e.dir && kind in image/video/audio` 后赋值; 不递归扫描, 不跨目录, 不重排; 当前队列随新打开灯箱/排序/搜索结果快照重建.
- [读码] 自动下一部只调用现有 `showCurrent({reason:'auto'})`; 不新建播放器, 不写浏览器历史; `openViewer` 是唯一 `history.pushState({viewer:1})` 处.
- [实测] playmodes B3: 混合列表只切视频; 手动翻页仍经过图片/音频且末项 no-op; 降序排序后重开灯箱队列随显示顺序 d,c,b,a; 自定义两项快照只播传入的 a 与 sub/child, 不扩展根目录其它文件.

### 4.5 转码/音轨选择屏, 失败, 出错边界

- [读码] 自动下一部进入 `setupVideo -> planThenMaybeAsk -> applyPlan`; 非 native 且未就绪/未在转时走 `openChoose -> setViewerControls(false) + showChooseDialog`; `showChooseDialog` 不点击 `#vcUse`, 不自动调用 `vChooseUse`; 唯一启动入口仍是用户点击 `#vcUse` (`onUse -> waitRemux(Date.now(), undefined, true)`); `showChooseDialog` 先关闭模式面板; 失败走 `finalFail -> showViewerCard`, 不自动跳到再下一部; `waitRemux` 轮询有 `isCurrent()`/`remuxCancelled` 守卫, 关闭灯箱后 `isCurrent()` 为假.
- [实测] playmodes B4: order 队列 a, b-needs.mkv, c; a 自然结束后 `viewer.i=1`, `#vChoose.show=true`, `vcUse` 为 使用...; 等 1.6s 不自动确认, 服务端日志无 `开始后台转封装:b-needs.mkv`; 点击 `#vcUse` 后正常播放且控件恢复可见, 下一次自然结束继续到 c; 缺失下一部 x2 停在失败卡不跳过 x3; 当前视频出错 (先走现有强制重规划, 再失败) 不触发自动下一部; 手动 seek 到末尾进入 ended 重播态但不触发自动动作.
- [读码] HEVC 无硬解预检与运行时兜底沿用 T-20261226-02 既有路径, 未新增自动强制转码分支; 自动下一部不绕过预检. 自动进入选择屏时 `autoAdvance` 保持, 用户点 `#vcUse` 先 `wake()` 清标志并恢复可见, 随后现有 `waitRemux/loadeddata -> setEnabled(true)` 显示; 非阻塞边界见 N3/N7.

### 4.6 偏好保存 fb-play-mode

- [读码] 键 `fb-play-mode`, 只保存模式 id; `readStoredMode` 在缺失/非法/损坏 JSON/未知 id/对象/抛错时回退 `stop`; `createController` 初始化 `try { mode = readStoredMode(); } catch (_) { mode='stop'; }`; `writeStoredMode` try/catch 吞写入异常; 随机袋不持久化.
- [实测] playmodes B5: UI 选 order 后 localStorage 仅 `fb-play-mode=order`; reload/换视频仍为顺序播放; 5 种非法值 (`{bad`, `nope`, 空串, `{"mode":"nope"}`, `123`) reload 回退 stop 且无页面异常; `Storage.prototype.getItem/setItem` 对 `fb-play-mode` 抛错时仍正常启动/打开视频/面板选择 order 即时生效且未持久化, 移除注入后读回 stop; shuffle 只存模式 id 不含 bag, reload 保留模式并按当前快照重建队列; 切回 stop 保存默认并 reload 保留.

### 4.7 quiet auto-next 与 T-04 §6.1.6 / §9.5.3

- [读码] `showCurrent(opts)` 以 `opts.reason==='auto'` 调 `setAutoNext(true)`; `onEnded` 在 `!seekEnded && !autoAdvance` 时调 `willAutoContinue`, 为真则置 `autoAdvance=true` 且不置 `userVisible=true`; `resetState` 在 `autoAdvance` 时 `userVisible=false`; `onPlay`/`onReady`/`onEmptied`/`bind`/`setEnabled(true)` 在 `autoAdvance` 时均不把 `userVisible` 置 true; 整层显隐仍由 `resolveVisible` 决定, 全屏视频由 `applyChrome` 维护 `.vchrome-hidden` 与顶栏/翻页条 `inert`.
- [读码] 用户交互清除 `autoAdvance` 的入口: `showControls` (鼠标移动/悬停可交互控件/进入或退出全屏/全局 keydown 在视频全屏时的 `wake`/点击播放/静音/全屏/打开面板/确认 `#vcUse`), `toggleControls`, `togglePlay`, `toggleMute`, `onVideoPointerDown`, `onProgDown`, `viewer pointermove` (鼠标), `openModeMenu`; `onViewerClose`/`destroy` 清标志.
- [实测] playmodes B6: 窗口态 20s 长片播放 3s 后底栏隐藏, l1 结束自动进入 l2 时 `visible=false`, `autoAdvance=true`, 无 show; 短暂提示 `即将播放下一部` 显示后 1.5s 消失且 l2 继续播放, 底栏仍隐藏; 鼠标移动恢复底栏并清标志; 移动触摸伪全屏 794x361 下 `.vchrome-hidden` + root inert + 隐藏控件不在 focusables; 自动进入 l2 后仍隐藏且播放; 轻触视频恢复整层并清标志; 伪全屏打开模式面板保持整层超过 3000ms, Esc 关闭后焦点回按钮, blur 后重新计时 3.4s 再次隐藏.
- [实测] 探针 P0/P1: order 自动下一部与 one 循环重播 rAF 采样无可见控件帧; P2 确认窗口态 Space 暂停/继续后 `autoAdvance` 残留; P3 确认 `setEnabled(false)` 不关闭模式面板.
- [读码] 暂停/结束/出错可见性: `resolveVisible` 在 `paused`/`ended` 时返回 true (不受 `userVisible=false` 影响); `syncVisible` 在 `error && videoFsOn()` 时覆盖 `want=true`; 窗口态 error 沿用 T-01 规则 (`resolveVisible` 遇 error 返回 false). `autoAdvance` 为真时暂停显示控件, 结束显示重播态, 全屏出错整层可见.
- 结论: 核心 quiet 口径满足 §6.1.6/§9.5.3 (自动下一部/循环重播不强制唤回整套控件, 反馈仅 1500ms 提示); 非阻塞边界见 N1/N2/N3/N6/N7.

### 4.8 顶栏下载/字幕按钮视觉定稿

- [读码] `#vDownload`/`#vSub` 改为 `.ov-open.ov-act` (+ `.ov-sub`), `.ov-ico` 16px 线性 SVG 位于 `.ov-open-full`/`.ov-open-short` 之外; `#vOpen` HTML 未改且无 `.ov-act`.
- [读码] `app.css`: `.ov-open.ov-act` 实底 `var(--bg2)`/1px `var(--line)`/圆角 9/高 29/内距 `0 11px`/gap 6/`inline-flex` 居中/13px 400/`var(--fg2)`/`text-shadow:none`; hover/focus `var(--bg3)`+`var(--line-hover)`+`var(--fg)`; `.on` 淡蓝 `.19`/`.4`/`#eef6ff`/图标 `#8fc4ff`; `.on:hover/:focus-visible` `.27`+`var(--accent-line)`+白字; `[aria-expanded="true"]` (未开启) `bg3/line-hover/fg`; `.on[aria-expanded="true"]` 含 hover `.22`+`var(--acc)`+`#eef6ff`; 显式 `.ov-open.ov-act[hidden]{display:none}`; `<=720px` padding `0 9px`/gap `5px`; `--accent-line` 暗色 `rgba(126,184,255,.5)`/浅色 `rgba(47,122,229,.5)`.
- [读码] `applySubsInfo` 只写 `vSubBtn` 内 `.ov-open-full`/`.ov-open-short` 的 `textContent`; `.ov-ico` 是兄弟节点不被清除; `vSubBtn.title`/`aria-label`/`hidden` 逻辑未变; `#vOpen` 仍走原 `.ov-open` 胶囊规则.
- [实测] playmodes B7: 暗色默认/下载 hover/浅色主题默认与 hover/字幕未开启展开/字幕 ON 三态/ON+展开 hover/applySubsInfo 重写字幕与 字幕/音轨 后图标保留/`#vOpen` 仍 999px 胶囊且无 `.ov-act` 全部通过; B8: 361x794 与 320x568 顶栏 info->下载->字幕 无重叠, 按钮约 67x29, 图标+文字完整, 361 标题完整, 无横向溢出, `<=560px` 隐藏 full 保留 short 文本; 无未捕获页面异常.

### 4.9 底栏模式按钮与面板

- [读码] `#vCtlMode` 插在 `#vCtlMute` 与 `#vCtlFs` 之间; 桌面 112x32 圆角 8/gap 6/padding `0 6px`/12.5px 500/默认透明底透明边框 `#f2f6fb`/hover `.16` 白字/激活 `.19`/`.4`/`#eef6ff`/图标 `#8fc4ff`/激活 hover `.27`+`var(--accent-line)`+白字/默认展开 `.16`+`var(--acc)`+`#e6ebf2`/激活展开 `.22`+`var(--acc)`+`#eef6ff` 含 hover; 折角 `svg.vcaret` viewBox 24/11x11/path `M6 9l6 6 6-6`/stroke 2 round/收起 `.75` 向下, 展开 180 度向上 `opacity:1`; label 固定 `4em`; 五套 20px SVG 图标 (stop 实心三角+竖条, one 环形箭头+1, order 三行列表+下箭头, list 无数字环形箭头, shuffle 交叉箭头).
- [读码] `#vCtlModeMenu` 为 `#vCtl` 内 `.vmenu.ov-modemenu` (`pointer-events:auto`, `width:max-content`, `max-width:min(260px,calc(100vw - 24px))`, `overflow-y:auto`, 子项 `flex:0 0 auto`), `role=menu aria-label="播放模式"`, 五个直接 `menuitemradio` 按钮固定顺序 播完停止/循环播放/顺序播放/列表循环/随机播放, 每项仅图标+四字文本, 无标题/小字/分隔/勾选/整行底色; 复用 `.vmenu` 左缘 2px `var(--acc)` 竖条+600 加粗; 桌面行高 32, 移动 44; `placeModeMenu` 复用 `placeMenu` (底部按钮翻到上方 6px, 右边对齐, 视口 8px 夹取); 键盘上下循环/Home/End/Enter/Space/Esc/Tab; 外部 pointerdown 关闭并 `suppressClickUntil` 防止点视频误暂停; `vEl` wheel 排除 `#vCtlModeMenu`; 打开面板 `hideHudNow`, 收起 `#vToast`/`#vHint` 不清 `#vPct`; `applyMode` 不写 toast/HUD/announce, 不触碰 video.
- [读码] `<=720px`: `.vctl .vctl-mode` 44x44/padding 0/gap 0, label 与 caret `display:none`, 图标容器 22x22/SVG 20x20; 底栏 gap 6px, time margin-left 0; 面板行高 44; `(hover:none)` 还原触屏默认/激活外观; reduced-motion 去过渡.
- [实测] playmodes B1: 子节点顺序/相邻关系, 默认文字/aria-label/title/aria-haspopup/aria-expanded, 面板结构/五项四字名称/仅两 span/无标题/唯一 aria-checked, 按钮 112x32 圆角 8/gap 6/padding 6/12.5px 500/透明 ghost/#f2f6fb, 折角 11x11 属性与向下 .75, 图标 20x20, hover `.16` 白字, 面板暗色 116x174/上方 6px/右对齐/视口内, 行高 32/圆角 7/13px/padding 12/gap 10, 选中 600/左缘 2px #4c9aff/无底色, 未选 400/无竖条, 默认展开 `.16`+var(--acc)+#e6ebf2/折角 180 度 opacity 1, 键盘循环/Home/End/Enter 应用/Esc 关闭不改模式并归还焦点, 面板内按键不切播放, 激活/hover/激活展开组合, 五图标各异, 切回 stop 恢复透明, 无切换 toast/HUD, 点击当前项只关闭, 点外部关闭且不改暂停, 再次点击按钮关闭, 字幕菜单与模式面板双向互斥且保持 menuOpen, 打开面板收起 #vToast/#vHint 保留 #vPct; B8: 361/320 模式按钮 44x44 纯图标/22 容器/20 SVG/默认 ghost/激活蓝胶囊/完整 aria, 底栏无重叠无截断且在安全内, 面板 5x44=234 高/116 宽/视口内/底边距按钮顶 6px/右缘对齐/四字不截断/选中 600+左缘 2px/无行底色. 全部通过.
- [实测] 320px 超长时长边界见 N4.

### 4.10 无切换 toast / 面板收起瞬时提示

- [读码] `applyMode` 只写存储/按钮/面板选中/回调; 不调用 bgToast/subHint/showViewerHint/announce/HUD; `dismissTransientForMode` 调 `hideSubHint`, 清 `vOpenToastT`, 移除 `#vHint.show` 与 `--hintH`, 关闭字幕菜单与直链面板, 不碰 `#vPct`.
- [实测] playmodes B1 断言切换模式后 `#toastBox` 无新增可见 toast, `#vToast`/`#vHint`/`#vCtlHud` 无 show, 页面无可视 播放模式 标题; 打开面板前手动显示的 `#vToast`/`#vHint` 被收起且 `#vPct` 仍 show.

### 4.11 T-03 回归

- [实测] `playerstage` 191/0 (196s): 原生状态垫片与伪全屏几何, 整层显隐/inert/焦点/Tab, 鼠标/键盘/触屏唤回, 悬停可交互控件与顶栏空白, 焦点保持, 拖动保持, 缓冲 T4, 暂停/结束/出错保持, 字幕菜单/外部面板 hold 合并, 字幕上移/回基线, 翻页条隐形/关闭/大条/反转叠加, 切视频/切图片/退出全屏/关闭灯箱清理.
- [实测] `playercontrols` 132/0, `selftest` 292/0, `e2e` 34/0, `cssvar` 8/0, `playdecode` 35/0 全部通过; 新增 `--accent-line` 两端主题有值且无未定义变量 (`cssvar` 8/0, 读码 `app.css` `:root`/light 各一处定义).

## 5. 发现与残余风险

### 阻塞缺陷

无.

### 非阻塞边界缺陷与附注

- N1 [非阻塞, 边界缺陷, 实测 P2] 窗口态 Space 暂停/继续后 `autoAdvance` 残留.
  - 现象: order 自动下一部 quiet 播放中, 全局 Space 暂停后 `visible=true, paused=true, autoAdvance=true`; 再按 Space 继续后 `visible=false, autoAdvance=true`, 底栏在继续播放瞬间立即隐藏而不是像普通播放那样显示后重新计时 3s; 标志保持到鼠标移动/其它清除入口.
  - 原因: 全局 keydown 的 Space 分支直接 `v.play()/v.pause()`, 未经 `togglePlay`/`showControls`; `onPause`/`onPlay` 不清 `autoAdvance`; 只有视频全屏时 keydown 才会先 `wake()` 清标志.
  - 影响: 仅窗口态纯键盘 Space 路径的底栏 3s 宽限丢失与标志残留; 不改变五模式分发结果, 不导致跳部/重复/漏播; 全屏 (原生/伪) keydown 走 `wake()` 清除, 触摸/鼠标路径清除. 建议后续在 `onPause` 或 Space 分支清 `autoAdvance`/调用 `showControls`.
- N2 [非阻塞, 报告与实现不一致 + 边界缺陷, 实测 P3] `setEnabled(false)` 不关闭模式面板, 与 report.md §2 第 2/7 条声称的 `onError 与 setEnabled(false) 关闭模式面板` 不一致.
  - 现象: 模式面板打开时调 `setEnabled(false)` 后 `visible=false`, root 隐藏且 inert, 但 `modeOpen=true, panel.hidden=false, aria-expanded=true, menuOpen=true`; 再 `setEnabled(true)` 后原面板重新显示且仍为打开态.
  - 可达路径: 面板打开期间发生 `showPhase(...)`/`openChoose` 调 `setViewerControls(false)` 的路径, 如播放中 HEVC 静默无画面看门狗在 1.2s 后触发 `waitRemux -> showPhase('converting')`, 或失败卡重试时面板仍为打开态; 常规自动进入选择屏由 `showChooseDialog` 先关闭面板, 不受影响.
  - 影响: 转换/重试完成后模式面板意外复现并保持整层控件; 属罕见边界, 不导致数据或播放错误. 建议在 `setEnabled(false)` 时关闭模式面板, 并同步 report.md 表述.
- N3 [非阻塞, 触摸/选择屏交互边界, 读码] 选择屏内非 `#vcUse` 交互不清 `autoAdvance`.
  - 读码: `#vcUse` 点击先 `wake()` 清标志; `#vcOpen` 经 `showOpenLink -> syncPlayerOverlayHold -> setMenuOpen(true) -> showControls()` 清标志; 但 `#vAudios` 选轨 `onPick` 与失败卡 再试一次/回到选择/返回列表 不经 `wake()`/`showControls`. 鼠标用户因 pointermove 已清标志; 触摸用户若选到已就绪/在转的其它音轨或重试成功, 新视频继续在 quiet 状态下播放, 控件保持隐藏直到下一次触摸/按键/移动.
  - 影响: 仅触摸端选择屏/失败卡后续的控件显示时机; 不自动确认, 不跳部, 不误播; `#vcUse` 主路径已覆盖. 建议后续在 `#vAudios` 点击与失败卡按钮点击处调用 `wake()`.
- N4 [非阻塞, 320px 超长时长边界, 实测 P4] 320x568 下 `10:00:00 / 10:00:00` 使右侧按钮侵入安全内边距.
  - 现象: 短时长与 `1:00:00 / 1:00:00` 时 `#vCtlFs` 右缘 308px (安全内边距内), 无重叠; `10:00:00 / 10:00:00` 时 time 宽 99.3px, mute/mode/fs 右移到 173.3/223.3/317.3px, 无重叠无裁切无横向滚动, 但 fs 右缘距视口仅 2.7px, 比 12px 安全内边距右移约 9.3px. design.md §5.3 已提示超长时长风险, report.md 残余未记录.
  - 影响: 仅 320px 极窄屏且时长 >= 约 2 小时以上的极端文本; 不重叠不溢出视口, 不阻塞.
- N5 [非阻塞, 残余风险, 实测受限] 原生 Fullscreen API 仍无法在本机自动化 Chrome 实际进入 (`requestFullscreen` 返回 not granted, 与 T-03 N1 相同); playerstage 使用 `.vfs-native` 原生状态垫片; playmodes quiet 用例用伪全屏 (移动触摸) 与窗口态覆盖, 原生全屏分支沿用同一控制器 `visible`/`autoAdvance` 状态与 `applyChrome` 规则, 未在真实原生全屏下直接跑自动下一部. 建议发布前在正常桌面 Chrome 人工确认一次原生全屏自动连播/循环重播观感.
- N6 [非阻塞, 理论残余, 实测未见] one 循环重播与单视频 list/shuffle 回绕的"控件闪现"理论风险: `onEnded` 先以 ended 态 `syncVisible` (可见), 随后 `onPlay` 才隐藏; 本次探针 P0/P1 用 rAF 采样分别 36/35 帧, 可见控件帧均为 0, 未观测到闪现; 真实显示器/不同调度下仍可能有一帧, report.md 已如实记录, 不阻塞.
- N7 [非阻塞, 未直接测试的边界, 读码] 自动下一部进入选择屏发生在伪全屏/原生全屏时, `#vChoose` 是 `#viewer` 直接子节点, 不在 `.vchrome-hidden` 的 `.ov-top`/`.nav`/`.vctl` 规则内, 也不在 `inert` 列表内, 读码判断仍可见可点; playmodes B4 仅在 1305x900 窗口态实测, 未在伪全屏下实测自动进入选择屏的观感 (T-03 N3 已记录同类"全屏切未就绪视频"边界). 建议后续补一条伪全屏选择屏用例.
- N8 [非阻塞, 测试覆盖小缺口, 已由独立探针补证] `test/playmodes.mjs` 未显式断言外部直链面板与模式面板双向互斥 (只覆盖字幕菜单); 本次独立探针 P5a/P5b 已实测通过, 代码路径清晰. 建议后续把该互斥加入正式回归, 防未来回退.
- N9 [非阻塞, 视觉口径说明] 底栏默认模式展开态文字用 `#e6ebf2` 字面值而非 `var(--fg)`; 暗色下等于 `--fg`, 浅色主题下 `--fg` 会变深色而底栏始终压在视频暗底上, 实现取舍保证可读性; report.md 已说明, 属可接受偏离, 不阻塞.
- N10 [非阻塞, 范围说明] 本次复核未运行 `mobilecheck`/`mobmenu` (不在 lead 定向清单); 移动 361/320 由 playmodes B8 与 playerstage 伪全屏触摸用例覆盖; 真实 Android 模拟器 Via 观感仍属发布前人工确认项 (与 report.md 残余一致).

## 6. 最终判定

**[PASS] 接受.** 未发现阻塞性功能缺陷或门禁失败; 全部定向回归, 静态检查, 文档门禁与独立边界探针通过. N1-N10 为非阻塞附注/残余风险, 其中 N1/N2/N3 建议另案修复, 不影响 T-20261226-04 验收.

## 7. 复核记录

- 2026-12-27 03:09 +08:00: 独立只读复核完成; 仅写入本文件 `docs/work/T-20261226-04/verdict.md`; 未修改任何产品代码, 测试, 其它文档或配置, 未提交未推送; 临时探针与日志仅位于系统临时目录并已清理.

## 8. 收口修订复核 (2026-12-27 03:18 +08:00)

本节覆盖第 5 节 N1/N2/N3 的收口状态; 结论: 维持 **[PASS] 接受**, N1/N2/N3 关闭, N4-N10 仍为非阻塞附注/残余风险, 未发现收口引入的新缺陷.

复核范围与方法:

- 只读核对 `public/index.html` 相对首轮复核新增的 3 处改动 (`setEnabled`, `viewer` pointerdown, 全局 keydown Space 分支), 全量 diff stat 为 `public/index.html 694 insertions / 33 deletions` (首轮 679/31, 增量 +15/-2 与 3 处改动及注释一致); `docs/work/T-20261226-04/report.md` 第 1 节更正与新增第 6 节; `docs/work/T-20261226-04/evidence/post-review-*.log` 与 `post-review-fixes.log`.
- 未改文件核对 [实测 mtime]: `public/app.css` 2:25:18, `test/playmodes.mjs` 2:32:25, `test/playerstage.mjs` 1:42:20, `test/playercontrols.mjs` 2026-12-26 12:35:22, `test/runall.mjs`/`ARCHITECTURE.md`/`BACKLOG.md` 2:34:56, `server.js` 2026-12-24 14:23:52 均与首轮一致; `public/index.html` 3:10:28, `report.md` 3:10:43; post-review 日志时间 3:12:55/3:14:13/3:17:29 均晚于代码与报告修改时间. `git status --short` 与首轮相同, 无新增改动文件.
- 遵守 lead 的端口让行要求: 本轮未运行任何会启动服务或 Chrome 的测试/探针 (lead 正在后台执行完整 `node test/runall.mjs --iso`), 仅做只读 diff/源码审阅与不占端口的静态 lint.

三处收口改动核对 [读码]:

1. N2 关闭: `setEnabled(on)` 现为 `enabled = !!on; if (!enabled && modeOpen) closeModeMenu(false); if (enabled && !autoAdvance) userVisible = true; syncVisible();`.
   - `closeModeMenu(false)` 在 `syncVisible()` 之前调用, 面板打开时清 `modeOpen=false`, 隐藏面板, `aria-expanded=false`, 并在内部 `syncVisible()` (此时 `enabled` 已为 false, 故整层隐藏/inert); 随后外层 `syncVisible()` 幂等. 面板已关时 `closeModeMenu` 只复位 `modeOpen/aria-expanded` 并返回. 无递归或顺序问题.
   - 转换选择屏 (`openChoose -> setViewerControls(false)`), `showPhase('converting'/'cancelled'/'off'/'refused')`, 失败/取消屏等禁用路径均会关闭模式面板; 之后 `setEnabled(true)` 不再让旧面板重新出现.
   - `setEnabled(true)` 行为未变 (`!autoAdvance` 时才置 `userVisible=true`), quiet auto-next 不受影响.
2. N3 关闭: `viewer` 的 pointerdown 监听改为 `viewer.addEventListener('pointerdown', function (e) { autoAdvance = false; if (e.pointerType === 'mouse') { focusWithin = false; } }, sig);`.
   - 任意指针类型 (mouse/touch/pen) 在 `#viewer` 内按下都清除 `autoAdvance`; 事件冒泡覆盖视频, `#vChoose` 音轨行/按钮, 失败/取消卡按钮, 顶栏与底栏 (底栏原有入口冗余无害); mouse 时 `focusWithin=false` 的原语义保留, touch 不触碰 `focusWithin`.
   - `#vcUse`/`#vcOpen` 原有 `wake()`/`setMenuOpen(true)` 路径保留; 程序化 `.click()` 不经 pointerdown 的既有测试路径不受影响.
3. N1 关闭: 全局 keydown Space 分支改为 `const v = vStage.querySelector('video'); if (v) { ev.preventDefault(); if (playerMode === 'custom' && window.__playerCtl && window.__playerCtl.wake) window.__playerCtl.wake(); v.paused ? v.play() : v.pause(); }`.
   - `wake` 即 `showControls`: 清 `autoAdvance`, 置 `userVisible=true`, `syncVisible()`, `scheduleHide()`; 随后 `play()` 或 `pause()`. 暂停时 `onPause` 保持可见; 继续时 `onPlay` 因 `autoAdvance=false` 重置 3s 计时, 修复窗口态 Space 暂停/继续后底栏立即隐藏与标志残留.
   - 全屏视频下文档级 keydown 顶部已先 `wake()` 一次, 此处再次调用幂等无害; `playerMode==='native'` 不调用 `wake()`, 原生回退路径不变; 焦点在 `#vCtl` 内时 `ownsKeyboardTarget` 提前返回, 面板/按钮的 Space 仍由原生按钮处理, 不冲突.

文档与证据核对:

- `report.md` 第 1 节原 "onError 与 setEnabled(false) 关闭模式面板" 已更正为 "onError 关闭模式面板 (独立复核 N2 指出 setEnabled(false) 当时未关闭, 收口后已补上, 见第 6 节)"; 新增第 6 节 8 条记录 N1/N2/N3 修复内容, 保留 N4-N10 非阻塞项与收口后复跑说明. [实测 fwlint] report.md 含全角标点清零 (fwlint 872 文件零全角).
- `evidence/post-review-fixes.log` 内容: `playmodes exit=0 sec=126.7 RESULT playmodes: 334 passed / 0 failed`; `playercontrols exit=0 sec=77.3 RESULT playercontrols: 132 passed / 0 failed`; `playerstage exit=0 sec=196.6 RESULT playerstage: 191 passed / 0 failed`. 复核者独立统计三份 post-review 日志的 `OK`/`XX` 行: 334/0, 132/0, 191/0, 与 RESULT 行及 lead 汇报一致; 日志时间晚于收口代码与报告修改时间, 属收口后实测 [文档日志核对].
- 本轮未重跑 Chrome 套件, post-review 回归结果以 lead 串行执行并落盘的日志为证据; 完整 `runall --iso` 正在 lead 后台执行, 其结果不在本次静态收口复核范围内.

本轮静态门禁 [实测]:

| 命令 | 结果 |
| --- | --- |
| `node test/fwlint.mjs` | 退出 0, `872 文件, 零全角` |
| `node test/bomlint.mjs` | 退出 0, `855 文件, 无 BOM` |
| `node test/commentlint.mjs` | 退出 0, 扫描 177 个文件, 违规 0 处 |
| `node test/partlint.mjs` | 退出 0, 3 项通过, 0 处违规, 729 个顶层函数均有标记 |
| `node test/runall.mjs --only=doc` | 退出 0, 4.5s, `COUNTS selected=6 passed=6 failed=0 skipped=0` |
| `git diff --check` | 退出 0 |

收口判定: 维持 **[PASS] 接受**. N1 (窗口态 Space 暂停/继续 autoAdvance 残留), N2 (setEnabled(false) 不关闭模式面板及报告表述), N3 (触摸选择屏/重试按钮不清 autoAdvance) 均已关闭; 无新阻塞缺陷. N4-N10 保留为非阻塞附注/残余风险 (N4 320px 超长时长, N5 原生 Fullscreen 自动化限制, N6 one 循环理论闪现, N7 伪全屏选择屏未直接实测, N8 外部面板互斥断言已由独立探针补证, N9 展开默认文字 #e6ebf2, N10 mobilecheck/mobmenu 未跑).
