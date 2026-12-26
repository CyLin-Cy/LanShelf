# T-20261226-01 员工报告

任务编号: T-20261226-01
报告类型: 实施完成报告(独立复核 [PASS])
基线提交: ec8cf90(T-01 收口后; 方案基线 a0f0b28)
最后更新时间: 2026-12-26

## 修改文件

生产代码:

- `public/index.html`:
  - 在主脚本之前内联 `window.PlayerControls` 模块(纯函数 + `createController`), 不改 `server.js` 静态路由, 不改 `public/parts.json`/`PROJECT-MAP.md`.
  - 主脚本增加 `playerMode` 平台门控; `setViewerControls` 按模式分派; 视频创建时 `v.controls = (playerMode !== 'custom')`; `showCurrent` 开始时 `reset`, `appendChild(v)` 后 `bind(v)`; `closeViewer` 时 `onViewerClose`; `focusablesIn` 排除隐藏的 `.vctl`; 字幕菜单开/关通知控制器; 自建路径下旧 `touchstart` 翻页逻辑忽略落在视频上的触摸; 全局 keydown 在焦点位于 `#vCtl` 内时不执行翻页/空格/字幕延迟快捷键, Escape 可退出伪全屏; 字幕 `applySubStyle`/`resetCuePosition`/`setSubFont`/`attachSubTrack` 增加上移刷新钩子.
  - 主脚本末尾增加 `playerGlue`: 根据控制条与视频底边重叠计算字幕上移, 用负值 `snapToLines` 调整原生 cue; 初始化异常时回退 `playerMode='native'` 并恢复 `v.controls=true`.
- `public/app.css`: 新增约 63 行 `#vCtl`/`.vctl` 样式: 底部渐变控制条, 进度轨道/缓冲/已播放/滑块/目标时间气泡, 播放/暂停/重播, 时间, 静音, 全屏按钮(内联 SVG 图标), 居中 HUD, 移动端 44px 按钮与 44px 进度热区, 安全区 padding, `prefers-reduced-motion`, `#viewer.vfs-pseudo` 伪全屏, `#viewer.pc-custom .stage video{touch-action:none}`.

测试:

- `test/playercontrols.mjs`(新建, 已登记 `test/runall.mjs` 与 `test/README.md`): 纯函数单测 + 临时隔离实例 + headless Chrome CDP, 共 132 条断言.
- `test/selftest.js`: 仅把 stub URL 改为 `/?player=native`, 让原有断言继续覆盖原生 controls 回退路径; 断言本身未改.
- `test/runall.mjs`: 登记 `playercontrols`; `test/README.md`: 增加说明行.

文档:

- `docs/current/ARCHITECTURE.md`: 追加 T-20261226-01 自建播放控制层与平台边界/手势/字幕/全屏说明.
- `docs/current/BACKLOG.md`: 追加 T-20261226-01 收口记录.
- `docs/archive/2026-12-25-player-controls/`: 归档桌面 T-02 方案原文(加 historical 头), README, manifest; `docs/archive/README.md` 增加索引; 桌面 12.25 目录(T-01/T-02 均已归档)已删除.
- `docs/work/T-20261226-01/**`: 任务包,报告,验收,证据.

未修改: `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`.

## PoC 结果(plan 第 10.3 节)

- `controls=false` 原生字幕稳定性: headless Chrome 桌面 640x360 黑场视频, 单行字幕在 `controls=true` 时底边距视频底 76px(被原生控制条顶起), `controls=false` 时底边距视频底 4px 且多次截屏稳定; Via 真实页面 `controls=false` 下两行字幕稳定显示在视频底部.
- Chrome 159 `VTTCue.prototype` 无 `lineAlign`; `snapToLines=false` 的百分比 `line` 按顶边定位, 多行 cue 在 line 较大时被底边夹住不移动, 不适合做动态上移.
- `snapToLines=true` 的负值 `line` 在桌面 Chrome 159 按底边锚定: 实测 1/2/3 行 cue 在 `line=-1` 均与 `auto` 同底(底距 4px), 每多负一行上移约 22px(360px 高视频, 中号); 负值行号 `-(n+k)` 可使 n 行字幕整体上移 k 行, 多行/字号稳定.
- Android Via(OnePlus_Ace5, WebView 124, 整屏 361x794 CSS, WebView 页面视口约 362x651 CSS, Via 7.3.3):
  - 容器全屏可用: `requestFullscreen` 返回 Promise 并 `fullscreenchange` 触发 `fullscreenElement===wrap`, 视口由 362x795 切到 795x362, 返回键退出后恢复; 伪全屏作为降级保留.
  - Pointer Events 可用: `PointerEvent` 为 function, `pointerdown/move/up` 随触摸触发且 `setPointerCapture` 成功; Touch Events 同时触发, 因此自建路径只走 Pointer Events 并在旧 `touchstart` 中忽略落在视频上的触摸.
  - WebView 124 对已显示字幕的 `cue.line` 修改不会立即重排; 经实测需要切换一次 `TextTrack.mode`(hidden -> showing) 强制重排; 仅在 Android UA 且 cue 位置实际变化时执行, 桌面 Chromium 不触发.
  - Via 真实视口约 `innerWidth=362, innerHeight=651`, 竖屏 9:16 视频 `videoRect` 高约 587, 控制条高 112, 重叠约 80px; 修复后负值行号 + mode 切换使两行字幕抬到进度条上方(物理 y 1855-1982, 控制条在 2200 之后), 隐藏控制条后回到底部.

## 实现摘要

- 平台门控 `detectPlayerMode`: `?player=native` 强制原生; `?player=custom` 强制自建; iOS/iPadOS(`iP(ad|hone|od)` 或 `MacIntel && maxTouchPoints>1`)与桌面 Safari,非 Chromium 浏览器回退原生; Chromium 且具备 PointerEvent 时启用自建. 初始化 try/catch 失败回退原生.
- 控制器 `createController`: 创建 `#vCtl`/`#vCtlBar`/`#vCtlProg`/`#vCtlHud` 等稳定兄弟节点(不放进 `#vStage`), 绑定当前 `<video>`; 单一状态源, 事件驱动更新图标/时间/进度/静音/全屏; 自动隐藏单一定时器 3 秒, 暂停/结束/缓冲/菜单/拖动/焦点/指针悬停保持显示; 进度条 Pointer 拖动 + 键盘(方向键 5s, PageUp/Down 30s, Home/End), 松手提交; 全屏容器优先, 失败回退伪全屏(保留控制条与手势); 原生 controls 回退路径的全屏由浏览器原生 controls 负责; 移动端点击视频切换控制条显隐(暂停/结束保持显示), 桌面点击播放/暂停.
- 手势: `gestureStep` 纯状态机 `idle -> pressing -> seeking -> idle`; 10px 启动阈值, 1.2 主轴比, 左右 20px 死区; 右滑前进/左滑后退; `mapDragToDelta` 线性映射单侧最大 60 秒; `clampSeekTarget` 夹在 `[0,duration]` 与 seekable 范围; HUD 显示实际可执行秒数(如只剩 3 秒显示 +3s); 拖动中只更新 HUD 不写 `currentTime`, 松手一次性提交; 多指/`pointercancel`/`pointercancel` 后抬起抑制 click/切后台/切媒体/关灯箱取消不提交.
- 字幕上移 `playerGlue`: 仅在控制条可见且 `video.bottom > bar.top` 时计算 liftPx; `cueLiftLine` 以 `min(videoWidth,videoHeight)*0.05*fontScale` 估算字号行高, `line = -(renderedLines + ceil(liftPx/stepPx))`; 多行/换行按 canvas 测宽估算; 隐藏控制条恢复 baseline(`line:auto` 或用户手动位置); 用户在字幕菜单手动调整位置时优先于自动上移.
- 无障碍: 原生 `<button>` + `aria-label`/`aria-pressed`, `role=slider` + `aria-valuemin/max/now/valuetext`, 焦点样式, `focusablesIn` 排除隐藏控制条, `trapTab` 顺序保持.

## 实际执行的检查

- `node --check test/playercontrols.mjs`, `node --check test/selftest.js`: 通过.
- `node test/fwlint.mjs`: 852 文件零全角; `node test/bomlint.mjs`: 835 文件无 BOM.
- `node test/runall.mjs --iso --only=playercontrols`: 最终 132 通过 / 0 失败(直接运行 1m17s 亦 132/0). 日志 `evidence/playercontrols-run.log`(最终完整全量内亦为 132/0).
- `node test/runall.mjs --iso --only=selftest`: 292 通过 / 0 失败, 1m25s(原生回退路径).
- 既有相关套件批量: `sbprobe2,mobilecheck,e2e,cuecheck,widecheck,thumbcancel,tmodel,homecardprefs,cardmenustyle` 9/9 通过(3m59s).
- 字幕上移像素校验(临时实例 + headless Chrome, `evidence/subtitle-lift-metrics.json`, 截图 `evidence/shots/land-*.png`, `portrait-*.png`):
  - 横屏 794x361 16:9 视频: 1 行 line=-4 底边距条 16px; 2 行 line=-5 距 16px; 3 行 line=-6 距 16px; 2 行大字号 line=-4 距 10px; 隐藏控制条 line=auto 回到底部(距视频底 3px); 再显示恢复 line=-5 距 16px.
  - 竖屏 361x794 9:16 高视频: 2 行 line=-4 底边距条 21px; 隐藏 line=auto 回到底部(距视频底 4px).
- 真实页面证据截图: `evidence/shots/desktop-1305-custom-controls.png`, `mobile-361-portrait-controls.png`, `mobile-361-swipe-hud.png`(HUD +15s / 0:25 / 2:00, 当前时间未提交), `mobile-794-landscape-lift.png`, `mobile-794-landscape-hidden.png`.
- 自动隐藏态 HUD 证据: `evidence/shots/mobile-361-swipe-hud-autohidden.png` 与 `evidence/autohidden-hud.json`(控制条根 opacity 0/visibility hidden, HUD show/opacity 1/visibility visible, 显示 +15s / 0:25 / 2:00, 当前时间 11.26s 未提交, 松手后提交到 ~25.9s).
- 模拟器 Via 真实截图: `via-android-custom-controls.png`(播放/暂停/时间/进度条/静音/全屏), `via-android-swipe-hud.png`(拖动中 +28s / 0:28 / 2:00, 当前 0:02 / 2:00 未变), `via-android-subtitle-lift.png`(两行字幕抬到控制条上方), `via-android-controls-hidden.png`(控制条隐藏后字幕回到底部).
- 完整 `--iso` 全量(最终, D1-D3 修复后): **89/89 通过, 22m10s, exit 0**(含 playercontrols 132/0, selftest 292/0, cssvar 8/0, e2e 34/0, homecardprefs 252/0, imgplaceholder 207/0). 日志 `evidence/iso-full.log`.
  - 历史: 第一次完整全量 88/89, 唯一失败 cssvar(新增 `--vpos`/`--vbuf` 仅由 JS 内联写入, CSS 未静态定义); 在 `.vctl` 规则补 `--vpos:0%;--vbuf:0%` 默认值后 cssvar 8/0. 之后独立复核首轮 [RETURN] 的 D1-D3 修复完成, 最终完整全量 89/89 通过.
  - 全量过程中 `test/selftest.js` 以 `?player=native` 覆盖原生回退路径, 自建路径由 `playercontrols` 覆盖; 既有 88 支全部通过, 无回归.

## 独立复核首轮 [RETURN] 与修订(2026-12-26)

复核者 t02-reviewer 首轮结论 [RETURN], 指出 3 项实测缺陷, 已全部修复并补回归:

- D1 触摸拖动进度条会翻到相邻媒体(高): 旧 `vEl` touchstart 只豁免 `closest('video')`, 进度条在 `#vCtl` 内不在 video 内, 所以拖动进度条松手时旧 touchend 调 `step()`. 修复: 自建模式下 `touchstart` 同时忽略落在 `#vCtl` 内的触摸(`closest('#vCtl')`); 进度条 Pointer Events 自己处理拖动/提交. 新增回归: 触摸进度条 75%->25% 与 25%->75% 均提交目标时间且 `viewer.i` 不变.
- D2 控制条自动隐藏后横滑 HUD 不可见(高): HUD 原为 `.vctl` 子节点, 根隐藏时 HUD 随 `visibility:hidden` 不可见. 修复: 把 `#vCtlHud` 改为 `#viewer` 下与 `#vCtl` 平级的独立节点(`z-index:6`, 样式选择器改为 `.vctl-hud`), 不再受控制条根显隐影响; 手势进行中(`gesture.phase !== 'idle'`)禁止自动隐藏并清除隐藏定时器. 新增回归: 播放中控制条自动隐藏后右滑, 断言控制条根仍隐藏而 HUD computed visibility/opacity 可见且显示 +15s, 松手提交目标.
- D3 HUD 松手即消失, 无约 0.5s 淡出(中): `lostpointercapture` 与 `pointercancel` 共用 `onVideoPointerCancel`, 提交后 `gesture=idle` 仍无条件 `hideHudNow()` 清掉 fade 定时器. 修复: `onVideoPointerCancel` 在 `gesture.phase==='idle'` 时直接 return, 只在真正取消/取消 seek 时隐藏; 松手后保留 `fadeHud` 500ms 定时器. 新增回归: 松手后 160ms 断言 HUD 仍 show 且 opacity>0, 再过 900ms 断言已淡出/隐藏.
- 修订后 `test/playercontrols.mjs` 为 132 条断言, 直接运行 132 通过 / 0 失败; 完整 `--iso` 重跑结果见下方.
- 非阻塞观察处理: `public/app.css` 末尾已补换行; 归档/README/BACKLOG 的"已验收"措辞改为"已实施, 验收结论见 verdict.md"; report 全屏描述改为与实际实现一致(容器全屏失败回退伪全屏, 原生 controls 回退路径由浏览器原生全屏负责); 缓冲 waiting 时控制条若已隐藏不强制重显, 保留为已知非阻塞观察.

## 未解决冲突与残余

- iOS/iPadOS/WebKit 真机未验收(按计划不做正式验收, 不宣称支持); 仅通过 UA/平台门控单测覆盖回退分支, 未加入 Playwright WebKit 依赖.
- 真机 Via 未加测(可选项); 模拟器 Via 7.3.3 已实测控制条,横滑 HUD,字幕上移/恢复,容器全屏(PoC).
- 桌面 1305x900 下控制条不遮挡视频(视频底 780, 条顶 816), 因此桌面默认无字幕上移; 全屏/小窗口重叠时按重叠量上移.
- 模块以内联 `<script>` 形式放在 `public/index.html` 主脚本之前, 而非独立 `public/player-controls.js`: 避免改动 `server.js` 静态路由与设置页组装, 同时保持独立命名空间与纯函数可测.
- `selftest.js` 改为强制 `?player=native` 以保留原有原生 controls 断言; 自建路径由 `test/playercontrols.mjs` 覆盖, 原生回退路径由 selftest 与 playercontrols 的门控用例共同覆盖.
- 未做: 音量滑杆, 画中画, 倍速, 双击/长按/竖滑手势, Media Session, 自绘字幕层 B, 真机 iOS/云真机, Playwright WebKit 必跑门禁.
