# T-20261226-04 只读架构分析与实施设计

- 任务编号: T-20261226-04
- 角色: 只读架构分析者 t04-architect
- 基线: d30729d (HEAD). 分析收尾时观察到工作区已有 t03-impl 的未提交改动 (public/index.html, public/app.css; task-3 in_progress, 未验收), 非 T-04 改动. 第 1.5 节按该实际工作区实现给出最小合并方案; T-03 通过后实施前仍需按最终源码复核.
- 写入范围: 仅本文件 docs/work/T-20261226-04/design.md; 未改产品文件, 测试, 配置; 未提交
- 证据口径: 未特别标注处为 [读码] (d30729d 或观察到的 T-03 工作区 diff); git status / 行尾 / 文件存在性为 [实测]; T-03 尚未定稿的行为为 [文档] 或 [推断]

## 0. 关键结论摘要

1. 控制器当前只有一个 menuOpen 布尔, closeSubMenu() 无条件 setMenuOpen(false). 观察到的 T-03 工作区实现用单个 menuOpen + syncPlayerOverlayHold() = subOpen() || (vLink && !vLink.hidden) 驱动整层显隐; T-04 模式面板若复用同一布尔会被字幕/外部面板的关闭覆盖. 最小合并方案: 控制器新增独立 modeOpen 布尔, snapshot().menuOpen = menuOpen || modeOpen (menuOpen 保持 T-03 overlay hold 语义, setMenuOpen 不动), 模式面板只用 modeOpen; 或进一步重构为命名 holds (见 1.5).
2. 当前 onEnded() 无重入守卫, onTime() 在 video.ended && !ended 时会再次调用 onEnded(), 因此 ended 事件与 timeupdate 可能各触发一次. 需在控制器内加 ended 标记 + video.ended 检查 + 手动拖到末尾的 seekEnded 守卫, 回调只在状态同步后触发一次.
3. 模式面板与模式按钮全部放在 #vCtl 根节点内, 复用 .vmenu 与 placeMenu(panel, modeBtn), 自动继承 ownsKeyboardTarget / closest('#vCtl') 触摸守卫 / inert / T-03 整层显隐; 需补 .vctl .ov-modemenu{pointer-events:auto}.
4. 随机袋是纯函数状态机: shuffleReset(queue, cur, rng) 与 shuffleNext(state, queue, rng); 状态为 { bag, cur }, 一轮耗尽重洗整条队列并保证新首部不等于上轮末部; 单视频由主脚本回退为循环当前视频; 袋子不持久化.
5. 自然结束动作由主脚本 playerGlue IIFE 统一分发: stop 无动作, one 直接 currentTime=0 + play() 不重建 video, order/list/shuffle 更新 viewer.i 后调用现有 showCurrent() (不写历史, 继承预检/音轨选择/失败卡/取消), 单视频的 list/shuffle 也走重播.
6. 顶栏只给 #vDownload / #vSub 加 .ov-act 与 .ov-ico, 保留 .ov-open-full / .ov-open-short 两个 span 供 applySubsInfo 写 textContent; #vOpen 完全不动. 新增全局 --accent-line; 必须显式补 .ov-open.ov-act[hidden]{display:none}, 否则新 display:inline-flex 会盖掉现有 .ov-open[hidden].
7. 计划中的无障碍完整文案含全角冒号与逗号, 与仓库 fwlint 零全角硬规则冲突. 产品代码应使用 ASCII 标点: "播放模式: <当前模式>, 点击更改" (与现有 aria-label="视图:网格 小号" 同风格). 建议 lead 确认此口径.
8. T-03 落地后实施前必须复核 T-03 实际控制器状态字段, 外部面板/选择屏 hold 名称与整层显隐类; T-04 不得覆盖 T-03 对 showCurrent/closeViewer/closeSubMenu/PlayerControls 的改动.

## 1. PlayerControls 控制器扩展与 T-03 合并

### 1.1 当前结构 (d30729d)

- 模块位置: public/index.html 第一个内联 script, 起于注释标记 "T-20261226-01: self-built player control layer" (约 L957), 终于该 script 的 </script> (约 L1982). test/playercontrols.mjs 与 test/playdecode.mjs 都用这个注释标记切片做 vm 单测, 不得改掉标记前缀.
- 纯函数与图标: formatTime / formatAriaTime / mapDragToDelta / seekableRanges / clampSeekTarget / gestureStep / detectPlayerMode / cueLiftLine / shouldAutoHide / resolveVisible / isHevcCodec / probeHevcDecode / silentVideoFailure; ICON 在 L1256.
- createController(opts) 在 L1268. 状态: enabled, ready, error, ended, playing, paused, buffering, visible, userVisible, menuOpen, dragging, focusWithin, pointerOver, gesture, pseudoFs 等.
- DOM: buildDom() L1292 建 #vCtl (root) 与 #vCtlHud (HUD 挂在 viewer, 不在 root). 底栏 .vctl-row 当前顺序: #vCtlPlay, #vCtlTime, .vctl-gap, #vCtlMute, #vCtlFs.
- 显隐: snapshot() L1342 输出 menuOpen; resolveVisible(st) L1191 在 paused/ended/menuOpen/dragging/focusWithin/pointerOver 时保持可见; shouldAutoHide(st) L1181 在这些条件或 !playing/buffering 时禁止隐藏; syncVisible() L1349 切 root.show 与 inert, 并通知 o.onVisibilityChange(visible); scheduleHide() L1365 使用 AUTO_HIDE_MS=3000.
- 菜单保持现状: setMenuOpen(on) L1947 直接 menuOpen=!!on, 打开时 showControls(), 关闭时 syncVisible(). 调用点只有两处: closeSubMenu() L7129 调 setMenuOpen(false); vSubBtn.onclick L7663 调 setMenuOpen(true). showCurrent() L5750 与 applySubsInfo(null) L7176 都会 closeSubMenu(false).
- 媒体事件: bind(v) L1824 挂 ended -> onEnded, timeupdate -> onTime, seeking/seeked -> onSeek 等; onPlay L1516 / onPlaying L1527 清 ended; onEnded L1523 只置 ended=true 并同步 UI; onTime L1540 为 updateProgress(); if (video && video.ended && !ended) onEnded(); onError L1544 置 error=true, ready=false, paused=true; unbind() L1860 用 AbortController abort 全部媒体监听并 resetState(); onViewerClose() L1935 调 unbind() 并退出伪全屏/原生全屏.
- 主脚本 playerGlue IIFE 在 L24311-24393, init() L24373 里 createController({ viewer: vEl, onVisibilityChange, onLayoutChange }) 并 mount(); 返回值目前只有 { init, refreshLift }. 这是 T-04 主脚本胶水最合适的落点, 不新增顶层 function 声明.
- 分析收尾时 [实测 git diff, 非 T-04 改动] 观察到 t03-impl 的工作区改动: PlayerControls 新增 resolveStage, chromeHover/chromeHidden/mediaIsVideo, applyChrome() (在 #viewer 上切 vfs-video / vchrome-hidden, 对 .ov-top 与 .nav 设 inert), setVideoKind, isVideoFullscreen, wake; 整层显隐只在全屏视频时隐藏顶栏/翻页条/指针 (窗口态保持原构图); resetState 把 menuOpen=false; 主脚本新增顶层 const syncPlayerOverlayHold = () => window.__playerCtl.setMenuOpen(!!(subOpen() || (vLink && !vLink.hidden))); 并在 hideOpenLink/fillOpenLink/showOpenLink/closeSubMenu/vSubBtn 打开/init 调用. 这套实现是单布尔 overlay hold, T-04 必须按 1.5 的合并方案接入 modeOpen, 且保留 T-03 全部改动.

### 1.2 模式按钮 DOM 与五套 SVG 图标

在 buildDom() 的 .vctl-row 中, #vCtlMute 之后, #vCtlFs 之前插入:

```html
<button type="button" class="vctl-mode" id="vCtlMode" aria-haspopup="menu" aria-expanded="false"
        aria-label="播放模式: 播完停止, 点击更改" title="播放模式: 播完停止, 点击更改">
  <span class="vctl-mode-ico" id="vCtlModeIco" aria-hidden="true"></span>
  <span class="vctl-mode-label" id="vCtlModeLabel">播完停止</span>
  <svg class="vcaret" viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" focusable="false">
    <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
</button>
```

注意: 不要复用 .vctl-btn (其 width:32px), 用独立 .vctl-mode; 图标 span 由 renderModeButton() 写 innerHTML, 五套字符串如下 (取自最终样板, 均为 viewBox 0 0 24 24, 20x20, aria-hidden="true", focusable="false"):

```js
var MODE_ICON = {
  stop: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 5.5v13l8.5-6.5L6 5.5z" fill="currentColor"/><path d="M17 5.5h2.2v13H17z" fill="currentColor"/></svg>',
  one: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="15" text-anchor="middle" font-size="8.5" font-weight="700" font-family="Arial, sans-serif" fill="currentColor">1</text></svg>',
  order: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 6.5h11M4 12h7M4 17.5h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18.5 7.5v10m0 0l3-3m-3 3l-3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  list: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
var MODE_LIST = [
  { id: 'stop', name: '播完停止', icon: MODE_ICON.stop },
  { id: 'one', name: '循环播放', icon: MODE_ICON.one },
  { id: 'order', name: '顺序播放', icon: MODE_ICON.order },
  { id: 'list', name: '列表循环', icon: MODE_ICON.list },
  { id: 'shuffle', name: '随机播放', icon: MODE_ICON.shuffle }
];
```

面板 DOM 由控制器在 buildDom() 内创建并 append 到 root (#vCtl) 末尾 (不放进 .vctl-bar, 避免影响底栏布局; 不放进 #vStage, 否则 showCurrent 的 vStage.innerHTML='' 会清掉它):

```html
<div class="vmenu ov-modemenu" id="vCtlModeMenu" role="menu" aria-label="播放模式" hidden>
  <button type="button" role="menuitemradio" aria-checked="true" data-mode="stop" tabindex="0">
    <span class="ov-mode-ico" aria-hidden="true">...stop SVG...</span><span class="vtxt">播完停止</span>
  </button>
  <button type="button" role="menuitemradio" aria-checked="false" data-mode="one" tabindex="-1">...</button>
  <button type="button" role="menuitemradio" aria-checked="false" data-mode="order" tabindex="-1">...</button>
  <button type="button" role="menuitemradio" aria-checked="false" data-mode="list" tabindex="-1">...</button>
  <button type="button" role="menuitemradio" aria-checked="false" data-mode="shuffle" tabindex="-1">...</button>
</div>
```

- 面板内不得有 .vhead, .vsep, 标题, 说明小字, 勾选列; 五项顺序固定为 MODE_LIST 顺序.
- 每项只含图标 span 与 .vtxt 文本; 无 aria-label 覆盖, 可访问名即四字名称.
- 放 root 内的收益: ownsKeyboardTarget() 直接覆盖面板焦点 (L24184 的文档快捷键分支不会把方向键当翻页); touchstart L7998 的 closest('#vCtl') 直接排除面板; root 隐藏时 inert 一并作用到面板; T-03 整层退场对 #vCtl 的规则自动涵盖面板.
- 代价与对策: .vctl 有 pointer-events:none, 必须给 .vctl .ov-modemenu 设 pointer-events:auto; .vctl 是 z-index:4 的 stacking context, 面板在内部 z-index:60 高于 .vctl-hud(6); .ov-link(z-index:5, #viewer 子节点) 理论上高于 .vctl 上下文, 所以打开模式面板时必须先收起外部面板; 同理打开外部面板时收起模式面板. 不要给 #viewer 或 #vCtl 祖先加 transform/filter/backdrop-filter/perspective, 否则 .vmenu 的 position:fixed 定位基准会改变, placeMenu 计算失效.

### 1.3 模式状态, 图标, 文字, 折角, aria 更新

控制器新增状态与 API:

```js
var mode = 'stop';                  // 初始化时 readStoredMode() 的返回值
var naturalEndCount = 0;            // 仅测试/诊断用, 每次真正触发 onNaturalEnded 前自增
var modeOpen = false;               // T-04 模式面板独立 hold; 与 T-03 的 menuOpen 聚合
// T-03 已使用 menuOpen 作为 overlay hold (subtitle menu || external link panel).
// snapshot().menuOpen 返回 menuOpen || modeOpen; _debug() 额外暴露 modeOpen 与 overlayHold: menuOpen.
```

- renderModeButton(): 按 MODE_LIST 查当前项; modeIco.innerHTML = meta.icon; modeLabel.textContent = meta.name; modeBtn.classList.toggle('is-active', mode !== 'stop'); label = '播放模式: ' + meta.name + ', 点击更改'; 同步 aria-label 与 title. aria-expanded 只由 openModeMenu/closeModeMenu 改.
- syncModePanelSelection(): 遍历 panel 的 [data-mode] 按钮, aria-checked = (id === mode ? 'true' : 'false'), tabIndex = (id === mode ? 0 : -1).
- applyMode(id): normalizeMode(id); 若与 mode 相同直接返回 false (不改状态, 不写存储, 不回调); 否则 prev=mode, mode=next, writeStoredMode(mode), renderModeButton(), syncModePanelSelection(), 调 o.onModeChange(mode, prev) (try/catch). 不调用任何 toast/HUD/announce/showViewerHint/subHint/bgToast; 不调用 showCurrent; 不触碰 video.currentTime / paused; 不延长控件常显计时.
- 公开 API: getMode(), setMode(id) (只应用并持久化, 不开关面板), openModeMenu(focusItem), closeModeMenu(focusBack), isModeMenuOpen(), toggleModeMenu(), setModeOpen(on) (内部/可选公开, 只改 modeOpen 并 showControls/syncVisible). setMenuOpen(on) 保持 T-03 的 overlay hold 原语义不变. 若 T-03 最终版本改为命名 holds, 则按 1.5 的可选重构对齐.
- 折角: 默认 transform:none, opacity:.75; 面板打开 (aria-expanded="true") 时 transform:rotate(180deg), opacity:1.
- 按钮宽度固定 112px (border-box), 文字 span 宽 4em 左对齐, 四字名称切换不改变按钮外盒; 静音与全屏位置不跳动.
- 视觉状态组合 (详见第 5 节之外的底栏 CSS 建议):
  - 默认停播收起: 透明底, 透明 1px 边框, 文字/图标 #f2f6fb; hover/focus-visible 背景 rgba(255,255,255,.16), 边框透明, 文字 #fff.
  - 非默认激活: class is-active; 背景 rgba(76,154,255,.19), 边框 rgba(126,184,255,.4), 文字 #eef6ff, 图标 #8fc4ff; hover/focus-visible 背景 rgba(76,154,255,.27), 边框 var(--accent-line), 文字 #fff.
  - 默认展开: 背景 rgba(255,255,255,.16), 边框 var(--acc), 文字 var(--fg); 展开且 hover/focus 仍保持该展开外观, 不被白色 hover 覆盖.
  - 激活展开: 背景 rgba(76,154,255,.22), 边框 var(--acc), 文字 #eef6ff; 展开且 hover/focus 仍保持该外观, 不被 .27 蓝色 hover 或白色 hover 覆盖. 规则顺序上把 [aria-expanded="true"] 及 is-active[aria-expanded="true"] 的规则放在对应 :hover 规则之后, 必要时再加带 :hover 的展开规则提高特异性.
- 移动端 max-width:720px: 按钮 44x44, padding 0, gap 0; .vctl-mode-label 与 .vcaret display:none; 图标容器 22x22, 内部 svg 20x20; aria-label/title 仍为完整 ASCII 标点文案.

### 1.4 面板打开/关闭/键盘/焦点归还/定位

- openModeMenu(focusItem):
  1. 若已开或未 mount 则返回; modeOpen = true; hideHudNow().
  2. 调 o.onModeMenuOpen() (try/catch), 由主脚本收起字幕菜单, 外部直链面板与瞬时提示.
  3. syncModePanelSelection(); panel.hidden = false; modeBtn.setAttribute('aria-expanded','true'); showControls() (userVisible=true, syncVisible, scheduleHide; snapshot().menuOpen = menuOpen || modeOpen 为真, 不会启动隐藏).
  4. 调 placeMenu(panel, modeBtn) (window.placeMenu 由主脚本顶层函数声明暴露; 如不可用可内联同样的 6px/8px 夹取算法作兜底). 必须先将 panel.hidden=false 再量 offsetWidth/offsetHeight.
  5. 默认聚焦当前选中项 (aria-checked="true"), 用 focus({preventScroll:true}) 并 try/catch 回退 focus(). 若 focusItem===false 可不抢焦点 (但推荐总是聚焦当前项, 让鼠标打开后也能直接按上下键; 触摸端若出现多余焦点环, 参照字幕菜单的 finePtr 判断, 改为仅键盘/fine pointer 聚焦, 同时在按钮 keydown 上处理 ArrowDown/ArrowUp 进入面板).
- closeModeMenu(focusBack):
  1. 若 panel 已 hidden 则返回.
  2. panel.hidden = true; modeBtn.setAttribute('aria-expanded','false'); modeOpen = false; syncVisible().
     - 播放中且无其它 hold (menuOpen 为假): syncVisible 内 scheduleHide() 重新从 3000ms 计时.
     - 暂停/结束/出错: shouldAutoHide 为假, 保持可见 (出错时由 onError 关闭面板).
  3. focusBack 为真时 modeBtn.focus({preventScroll:true}) (Esc/选择/再次点击按钮).
- 面板事件 (绑定在 panel 上, 用 mountAbort signal):
  - click: ev.target.closest('[data-mode]'); stopPropagation; 若与当前 mode 不同则 applyMode(id); 无论是否相同都 closeModeMenu(true) (点击当前已选项只关闭不改状态).
  - keydown:
    - Escape: preventDefault + stopPropagation + closeModeMenu(true).
    - Tab: preventDefault + stopPropagation + closeModeMenu(true) (菜单标准行为, 避免焦点落到隐藏项; 回到按钮后下一次 Tab 正常走 trapTab).
    - ArrowDown/ArrowUp: preventDefault + stopPropagation; 在当前焦点索引上 +1/-1 并对 5 取模循环 (0 -> 4, 4 -> 0); 若焦点不在项上, 从当前选中项起算. ArrowLeft/ArrowRight: preventDefault + stopPropagation 但不移动 (防止灯箱翻页).
    - Home/End: preventDefault + stopPropagation; 聚焦第一项/最后一项.
    - Enter/Space: 只 stopPropagation, 让按钮原生 click 触发选择 (避免文档级 Space=播放/暂停).
  - 面板打开期间若收到 document keydown 且焦点在面板内, ownsKeyboardTarget() 为真, 文档处理器直接 return, 不会翻页/切播放; 面板自己的 stopPropagation 是第二道保险.
- 按钮事件: modeBtn click -> stopPropagation; 已开则 closeModeMenu(false), 否则 openModeMenu(true). 按钮本身是原生 button, Enter/Space 触发 click.
- 点击外部: 控制器在 mount() 里用 document pointerdown (mountAbort signal) 检查: 若 modeOpen 且 target 不在 panel 也不在 modeBtn 内, 则 closeModeMenu(false); 若 target 在 #vStage/video 内, 设 suppressClickUntil = now()+400 避免这次点击继续触发视频播放/暂停. 主脚本 L23820 的 document pointerdown 负责其它菜单, 无需为模式面板重复处理 (若控制器监听先执行/后执行都不影响, 因为按钮与面板已排除).
- 滚轮: 主脚本 vEl wheel 处理器 L7978 增加: 若 target.closest('#vCtlModeMenu') 则直接 return (不 preventDefault, 让面板自己滚; 即使面板不可滚也不翻页).
- 视口变化/主区滚动: closeAllMenus() L23763 增加关闭模式面板 (放在 subOpen 分支旁, 不带 return), 因此 resize/orientation/scroll 时面板关闭, 不悬空.
- 打开互斥: 打开字幕菜单 (vSubBtn.onclick) 前先 closeModeMenu(false); 打开外部直链面板 (showOpenLink) 前先 closeModeMenu(false); 打开转码选择屏 (openChoose) 前先 closeModeMenu(false); 模式面板打开回调里 closeSubMenu(false) + hideOpenLink().
- 关闭/重置: unbind()/resetState()/onViewerClose()/destroy() 隐藏面板, aria-expanded=false, modeOpen=false (T-03 的 resetState 已清 menuOpen, 不动); onError 与 setEnabled(false) 也关闭模式面板. showCurrent() 开头已 closeSubMenu/hideChooseDialog/hideOpenLink, 随后 reset() -> unbind() 清 modeOpen, 状态一致.

### 1.5 与 T-03 的合并: 实际工作区实现与最小方案

当前源码 (d30729d) 只有底栏 #vCtl 的显隐, .ov-top 与 .nav 常驻. 观察到的 T-03 工作区实现 (t03-impl, 未提交, 未验收) 采用:

1. 整层显隐仅在视频全屏 (viewer.vfs-video 且 !visible) 生效: applyChrome() 切 #viewer 的 vfs-video / vchrome-hidden, 对 .ov-top 与 .nav 设 inert; 窗口态保持原构图 (顶栏/翻页条常驻, 只底栏显隐).
2. 单个 menuOpen 作为 overlay hold; 顶层 const syncPlayerOverlayHold = () => window.__playerCtl.setMenuOpen(!!(subOpen() || (vLink && !vLink.hidden))); 在 hideOpenLink/fillOpenLink/showOpenLink/closeSubMenu/vSubBtn 打开/init 调用; closeViewer 已补 hideOpenLink().
3. focusin/focusout 提升到 viewer 并只认 inChromeFocus (#vCtl, .ov-top button, .nav); focusablesIn 增加 [inert] 祖先排除.
4. resetState 清 menuOpen/focusWithin/pointerOver/chromeHover; setMenuOpen(on) 仍是单布尔 (on 时 showControls, 否则 syncVisible).

因此 T-04 推荐的最小合并方案 (不改 T-03 helper 的语义, 风险最低):

- 控制器保留 menuOpen 专供 T-03 overlay hold (字幕菜单 || 外部直链面板), 新增独立 modeOpen 布尔只供模式面板. snapshot().menuOpen 返回 menuOpen || modeOpen; _debug() 额外暴露 modeOpen, overlayHold: menuOpen, mode, naturalEndCount.
- openModeMenu 置 modeOpen=true 后 showControls(); closeModeMenu 置 modeOpen=false 后 syncVisible(); T-03 的 setMenuOpen(false) 只改 menuOpen, 不会清 modeOpen; 模式面板关闭也不会清 T-03 的 overlay hold. shouldAutoHide(st) 与 resolveVisible(st) 签名和 menuOpen 语义不变, T-03 整层显隐继续读 visible/snapshot, 无需第二套计时.
- 若 T-03 最终版本把 setMenuOpen 改为带 owner 的 holds 映射, T-04 实施时把 modeOpen 并入同一映射即可; 但不要同时保留两套互不聚合的开关.

合并规则:

1. 整层显隐联动: 模式按钮在 #vCtl 内, 随 T-03 对 #vCtl 的隐藏/恢复/inert 一起进退; 模式面板是 #vCtl 子节点, 同样随整层隐藏. 面板打开期间 snapshot().menuOpen=true -> shouldAutoHide 返回 false 且 resolveVisible 返回 true -> 视频全屏下 T-03 不会加 vchrome-hidden, root.show 保持; 面板关闭后 modeOpen=false -> syncVisible -> 播放中重新计时, 暂停/结束保持. T-03 的 applyChrome 在 visible 变化时调用, 无需额外通知.
2. 外部面板与字幕菜单互斥: 模式面板打开时先收起字幕菜单 (closeSubMenu(false), T-03 helper 会把 overlay hold 重算为外部面板是否打开) 与外部直链面板 (hideOpenLink(), 同时清 T-03 overlay hold); 打开字幕菜单/外部面板/选择屏时先 closeModeMenu(false). 各 close 只清自己的状态 (modeOpen 或 T-03 menuOpen), 互不覆盖.
3. 重置: showCurrent() 依次 clearSubTrack/closeSubMenu/hideChooseDialog/hideOpenLink/.../reset(); closeViewer() 先关字幕菜单/选择屏/hideOpenLink, 最后 onViewerClose(). 控制器 resetState 只清 modeOpen 与隐藏模式面板, 保留 T-03 对 menuOpen 的清零; T-03 的 hideOpenLink 已调用 syncPlayerOverlayHold, 关闭路径一致.
4. 自动下一部加载反馈: T-03 计划要求不强制唤回整套控件. 现有 showCurrent -> reset/unbind -> bind 新 video -> onReady 会 userVisible=true 显示控件. T-04 的自动下一部通过 showCurrent({ reason: 'auto' }) 传入原因; 若 T-03 提供自动切换静默标记/钩子, 应接入该标记, 只显示短暂反馈 (反馈层 #vToast/#vHint), 不强制把整层控件唤回. 若 T-03 未提供, 至少保证反馈不来自模式切换, 并在验收时记录该差异由 T-03 侧规则裁定.
5. T-03 的 wake()/键盘唤回/悬停保持: 模式面板打开时焦点在 panel 内 (root 内), T-03 的 focusin 逻辑认 inChromeFocus -> focusWithin 可能为真; 即使为假, modeOpen 聚合保证可见. 面板内按键被 panel 自身 stopPropagation, 不会触发 T-03 的文档级 wake() 副作用 (仅 showControls).

## 2. 自然结束动作

### 2.1 控制器: ended 与 timeupdate 只回调一次

现状问题: onEnded() 无 "已处理" 守卫; onTime() 在 video.ended && !ended 时调用 onEnded(). 当 timeupdate 先到, ended 被置 true; 随后原生 ended 事件仍会再调 onEnded(), 回调会触发两次. 反之 ended 事件先到, timeupdate 被 !ended 挡住, 只触发一次. 另外手动拖动进度到末尾可能使 video.ended 为真并触发 ended/timeupdate, 不应视为自然播完.

建议实现:

```js
var seekEnded = false;        // 本次 seek 落点是否已在末尾附近
var naturalEndCount = 0;

function onPlay() {
  playing = true; paused = false; ended = false; buffering = false; error = false;
  seekEnded = false;          // 只有 play 事件重置; 不要在 onPlaying/onSeek 里无条件清
  userVisible = true; updatePlayUi(); syncVisible(); scheduleHide();
}
function onEnded() {
  if (ended) return;                       // 同一结束点只处理一次
  if (!video || !video.ended) return;      // 忽略非结束态的合成/迟到 ended
  if (error) return;
  ended = true; playing = false; paused = true; buffering = false;
  userVisible = true; updatePlayUi(); updateProgress(); syncVisible();
  if (seekEnded) return;                   // 手动拖到末尾: 只显示重播态, 不触发自动动作
  if (typeof o.onNaturalEnded === 'function') {
    naturalEndCount++;
    try { o.onNaturalEnded({ video: video }); } catch (_) {}
  }
}
function onTime() { updateProgress(); if (video && video.ended && !ended) onEnded(); }
function onSeek() {
  updateProgress();
  if (!video) return;
  var dur = Number(video.duration);
  if (isFinite(dur) && dur > 0 && video.currentTime >= dur - 0.05) seekEnded = true;
  else {
    seekEnded = false;
    if (ended && !video.ended) { ended = false; updatePlayUi(); }   // 从末尾拖回: 恢复非结束态 UI
  }
}
function onError() {
  error = true; ready = false; playing = false; paused = true;
  if (modeOpen) closeModeMenu(false);
  syncVisible();
}
```

- bind(v) 里重置 ended/seekEnded (从 v.ended 取值, seekEnded=false).
- 回调必须在 onEnded 的状态同步与 syncVisible 之后调用, 且在 try/catch 内; 回调内部可能同步调用 showCurrent() (触发 reset/unbind, 清空 video) 或 currentTime=0 + play(), 回调之后不得再访问 video 或改 UI.
- 循环单曲不重载: 回调里拿到 info.video, 若仍等于当前绑定元素且未 ended 错误: try { v.currentTime = 0; var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (_) {}. 不调用 showCurrent, 不重建 <video>, viewer.i 不变. 播放开始后 onPlay 重置 ended/seekEnded; 下一轮自然结束可再次触发.
- 防连跳: order 模式从 a 自然结束自动进入 b 时, showCurrent() 会 reset/unbind 旧 video 并 bind 新 video; 旧 video 的后续事件已被 abort; 新 video 的 ended 为 false, 不会因旧结束点再动作.
- 诊断: _debug() 返回 naturalEndCount, 测试可断言一次自然结束只增加 1.

### 2.2 主脚本: 按模式分发 (playerGlue IIFE)

在 playerGlue 内新增 (不放顶层 function 声明):

```js
var modeBag = { bag: [], cur: null };

function modeOf() {
  var c = window.__playerCtl;
  return (c && typeof c.getMode === 'function') ? c.getMode() : 'stop';
}
function videoQueueIndices() {
  var out = [];
  if (!viewer.open || !Array.isArray(viewer.list)) return out;
  for (var i = 0; i < viewer.list.length; i++) {
    var e = viewer.list[i];
    if (e && !e.dir && e.kind === 'video') out.push(i);
  }
  return out;
}
function resetModeBag() {
  if (!viewer.open) { modeBag = { bag: [], cur: null }; return; }
  var q = videoQueueIndices();
  var curE = viewer.list[viewer.i];
  var cur = (curE && curE.kind === 'video') ? viewer.i : null;
  modeBag = window.PlayerControls.shuffleReset(q, cur, Math.random);
}
function onModeChange(mode) {
  if (mode === 'shuffle') resetModeBag();
  else modeBag = { bag: [], cur: null };
}
function onManualNav() {
  if (modeOf() === 'shuffle') resetModeBag();
}
function onViewerCloseGlue() {
  modeBag = { bag: [], cur: null };
}
function onNaturalEnded(info) {
  var v = info && info.video;
  if (!viewer.open || !v || v !== vStage.querySelector('video')) return;
  var cur = viewer.list[viewer.i];
  if (!cur || cur.dir || cur.kind !== 'video') return;
  var mode = modeOf();
  if (mode === 'stop') return;
  var replay = function () {
    try {
      v.currentTime = 0;
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } catch (_) {}
  };
  if (mode === 'one') { replay(); return; }
  var q = videoQueueIndices();
  var pos = q.indexOf(viewer.i);
  if (pos < 0) return;
  if (q.length <= 1) {
    if (mode === 'order') return;          // 顺序播放单视频: 播完停止
    replay();                              // list / shuffle 单视频: 等价循环播放
    return;
  }
  var old = viewer.i, target = -1;
  if (mode === 'order') {
    if (pos >= q.length - 1) return;       // 末部: 停止, 保持重播
    target = q[pos + 1];
  } else if (mode === 'list') {
    target = q[(pos + 1) % q.length];      // 末部回队列第一部 (不是 viewer.list[0] 若它不是视频)
  } else if (mode === 'shuffle') {
    var res = window.PlayerControls.shuffleNext(modeBag, q, Math.random);
    modeBag = res.state;
    target = res.next;
    if (target == null) return;
  }
  if (target < 0 || target >= viewer.list.length || target === old) return;
  viewer.i = target;
  vpreDir = target > old ? 1 : -1;
  showCurrent({ reason: 'auto' });         // 沿用现有加载/预检/选择屏/失败卡/取消; 不写 history
  if (viewer.open) subHint('即将播放下一部', 1500);   // 可选提示; 在 showCurrent 之后调用, 因 showCurrent 会 hideSubHint
}
```

- 自动下一部调用现有 showCurrent(): 不新建第二套播放器, 不 pushState, 继承 HEVC 预检, 默认音轨预选, 转码选择屏, 失败卡与取消; 需要转码/选音轨时 applyPlan 走 openChoose -> showChooseDialog, 不点击确认; 失败走 finalFail, 不再自动前进; 取消/出错不当作 ended.
- 提示可选: 若实现, 用 subHint('即将播放下一部', 1500) (显示在 #vToast, 反馈层, 不动控件显隐); 打开模式面板时 hideSubHint() 收起; 若 lead 决定不要提示, 删除该行即可, 不影响动作.
- 主脚本打开灯箱重置: openViewer() 在 viewer.list/viewer.i 设定且 viewer.open=true 后, showCurrent() 前调 resetModeBag() (或 playerGlue.resetBag()). 重开灯箱/换目录/新搜索快照都会走 openViewer.
- 手动 step 后重建随机袋: step(d) L7764 在 n 越界时直接 return; 通过后 viewer.i=n; vpreDir=...; 调 playerGlue.onManualNav(); showCurrent(). 这样随机模式下手动上一部/下一部/方向键/滑动/滚轮都按原列表顺序走, 并把新当前视频排除在新袋外, 不会立刻重复.
- 模式切换: createController 的 onModeChange 回调调 playerGlue.onModeChange(mode); 切到 shuffle 时按当前视频重建袋 (当前视为本轮已播), 切到其它模式清袋; 点击当前已选模式不触发 onModeChange, 不重置.
- 关闭灯箱/重置: closeViewer() L7776 在 onViewerClose 通知前调 playerGlue.onViewerCloseGlue() 清袋; 控制器 onViewerClose 隐藏面板, unbind 移除媒体监听并清 modeOpen (T-03 侧同时清 menuOpen). 关闭后不会再有 ended/timeupdate 回调; 自动动作全部在回调内同步执行, 不设延时定时器 (仅提示的隐藏定时器存在, 不触发播放动作).
- 队列变化: viewer.list 只在 openViewer L5710 赋值 (grep 确认无其它赋值点), 因此队列变化必然经 openViewer 重置. switchAudio() L7605 调 showCurrent({keepAudio:true}) 不改变 viewer.i 与队列, 不重置袋 (保持当前轮进度). 自动下一部不改队列, 只按 shuffleNext 推进袋.
- 当前位置判断: 始终以 viewer.i 在 viewer.list 中的位置为准; 队列只取 kind==='video' 且 !dir 的索引, 保持 viewer.list 的显示顺序 (即打开灯箱时的排序/筛选/搜索结果快照). 不递归扫描, 不跨目录, 不按文件名重排.

### 2.3 模式动作与边界对照表

| 模式 | 自然结束动作 | 队列末尾 | 单视频队列 | 手动下一部 |
| --- | --- | --- | --- | --- |
| stop 播完停止 | 无, 控制器显示重播 | 停 | 停 | 原列表顺序/边界 |
| one 循环播放 | currentTime=0 + play(), 同一 video | 持续循环 | 持续循环 | 原列表顺序/边界 |
| order 顺序播放 | 打开队列下一部 | 停, 显示重播 | 停 | 原列表顺序/边界 |
| list 列表循环 | 打开队列下一部 | 回队列第一部 | 循环当前 | 原列表顺序/边界 |
| shuffle 随机播放 | 取袋中下一部 | 重洗整条队列继续, 新首部 != 刚播完末部 | 循环当前 | 原列表顺序/边界, 之后重建袋 |

- 当前视频 error: 控制器 onError 只置错误态, 不调 onNaturalEnded; 主脚本 finalFail 不自动前进.
- 选择屏: 自动进入的下一部若需选择转码/音轨, 停在 #vChoose, 不自动点 vcUse; 用户点取消/关闭灯箱后不再继续.
- 失败不跳过: 下一部文件缺失/转封装失败/无权限, 停在 finalFail 或取消卡, 不继续到再下一部, 不循环重试.
- 重复结束: ended 标记 + video.ended 检查保证同一次结束只调用一次; 循环重播后由 onPlay 重新布防.

## 3. 随机洗牌袋纯函数/状态机设计

放在 PlayerControls 模块纯函数区, 导出到 window.PlayerControls, 不依赖 DOM/localStorage:

```js
function randInt(rng, n) {
  var r = Number((typeof rng === 'function' ? rng : Math.random)());
  if (!isFinite(r) || r < 0) r = 0;
  if (r >= 1) r = 0.999999999;
  return Math.floor(r * n);
}
function shuffleCopy(arr, rng) {
  var a = (arr || []).slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = randInt(rng, i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
/** 新建一轮: cur 视为本轮已播放, 其余元素洗牌成待播袋. 不修改入参. */
function shuffleReset(queue, cur, rng) {
  var q = Array.isArray(queue) ? queue : [];
  var rest = q.filter(function (x) { return x !== cur; });
  return { bag: shuffleCopy(rest, rng), cur: (cur === undefined ? null : cur) };
}
/** 取下一部. state = { bag: [...], cur: 上次播放的元素 }. 返回 { next, state }; 不修改旧 state. */
function shuffleNext(state, queue, rng) {
  var q = Array.isArray(queue) ? queue : [];
  var s = state || { bag: [], cur: null };
  var cur = s.cur;
  if (!q.length) return { next: null, state: { bag: [], cur: cur } };
  if (q.length === 1) return { next: q[0], state: { bag: [], cur: q[0] } };
  var seen = {};
  var bag = [];
  var src = Array.isArray(s.bag) ? s.bag : [];
  for (var i = 0; i < src.length; i++) {
    var x = src[i];
    if (x === cur || seen[x] || q.indexOf(x) < 0) continue;
    seen[x] = true; bag.push(x);
  }
  if (bag.length) {
    var next = bag.shift();
    return { next: next, state: { bag: bag, cur: next } };
  }
  // 一轮耗尽: 重洗整条队列; 多于一部时新首部不得等于刚播完的 cur.
  var full = shuffleCopy(q, rng);
  if (full.length > 1 && full[0] === cur) {
    var j = 1 + randInt(rng, full.length - 1);   // 1..n-1
    var tmp = full[0]; full[0] = full[j]; full[j] = tmp;
  }
  var first = full.shift();
  return { next: first, state: { bag: full, cur: first } };
}
function videoQueueIndices(list) {
  var out = [];
  for (var i = 0; i < (list || []).length; i++) {
    var e = list[i];
    if (e && !e.dir && e.kind === 'video') out.push(i);
  }
  return out;
}
```

- 初始袋: shuffleReset(queue, cur) 排除当前视频, 其余 n-1 个洗牌; 当前视为本轮已播放. 若当前不是视频 (cur=null), 袋为全部视频洗牌.
- 一轮内每个视频恰好一次: 袋中元素只在被取出时移除, 取出前会剔除 cur/重复/不在队列中的陈旧项; 因此不会连续两次同一部.
- 一轮耗尽重洗: 袋空时 full=shuffleCopy(queue); 若 full[0]===cur (刚播完的末部), 与随机位置 j in [1, n-1] 交换, 保证新首部不等于上轮末部; 弹出 first 后 bag 为剩余 n-1 项, cur=first.
- 单视频: shuffleReset 得到空袋; 主脚本对 q.length<=1 的 shuffle 直接 replay, 不进入 shuffleNext; 纯函数 shuffleNext 对单元素队列返回 next=q[0], 供单测覆盖.
- 手动导航重建: step(d) 后调 resetModeBag(), 新当前不计入袋, 其余重新洗牌; 避免立即重复. 手动落在非视频项时 cur=null, 袋为全部视频; 之后手动进入视频再重建.
- 模式切换: onModeChange('shuffle') 调 resetModeBag(); 切到其它模式清空 { bag:[], cur:null }; 点击当前已选项不触发.
- 重开灯箱/序列变化: openViewer() 调 resetModeBag(); closeViewer() 清空; 随机袋不写 localStorage, 刷新后仅保留模式值, 重开灯箱按当前视频新建袋.
- 自动下一部: shuffleNext 返回的 state 存回 modeBag, next 作为目标索引; 目标不存在/等于当前时不动作.
- RNG 注入: 两函数第三参 rng 可传种子函数做确定性单测; 生产传 Math.random. randInt 夹取异常/越界值 (r>=1 当 0.999999999), 避免 j 越界.

## 4. 偏好存储与异常处理, 无 toast 与瞬时提示接入

### 4.1 存储

- 键: localStorage 独立键 'fb-play-mode' (建议; 全库无同名键, grep 确认).
- 值: 纯字符串 id 之一: 'stop' | 'one' | 'order' | 'list' | 'shuffle'; 只保存模式, 不保存随机袋, 不保存当前视频, 不写 Cookie, 不写服务端配置, 不进 SP/SyncBus.
- 读取:

```js
var MODE_IDS = ['stop', 'one', 'order', 'list', 'shuffle'];
function normalizeMode(raw) {
  if (typeof raw === 'string') {
    var s = raw.trim();
    if (MODE_IDS.indexOf(s) >= 0) return s;
    try {
      var j = JSON.parse(s);
      if (typeof j === 'string' && MODE_IDS.indexOf(j) >= 0) return j;
      if (j && typeof j === 'object' && typeof j.mode === 'string' && MODE_IDS.indexOf(j.mode) >= 0) return j.mode;
    } catch (_) {}
  }
  if (raw && typeof raw === 'object' && typeof raw.mode === 'string' && MODE_IDS.indexOf(raw.mode) >= 0) return raw.mode;
  return 'stop';
}
function readStoredMode(storage) {
  try {
    var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return 'stop';
    return normalizeMode(st.getItem('fb-play-mode'));
  } catch (_) { return 'stop'; }
}
function writeStoredMode(mode, storage) {
  try {
    var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (st) st.setItem('fb-play-mode', normalizeMode(mode));
  } catch (_) {}
}
```

- 容错: 缺失/null/空串/非法字符串/损坏 JSON/JSON 数字或数组/未知 id 都回退 'stop'; 兼容直接 id, JSON 引号字符串与 {"mode":"order"} 对象; localStorage 访问器本身抛错 (隐私模式/禁用) 也由 try/catch 捕获. 读失败不影响 createController/mount 初始化; 写失败只影响跨刷新持久化, 本次内存模式照常生效.
- 控制器初始化: mode = readStoredMode() (函数内部已兜底); 不要因为存储异常抛出到 playerGlue.init 的 catch 导致整体回退 native 控制条.
- 跨标签页: 不要求 storage 事件实时同步; 刷新/重开读取最新值. 如后续要加, 监听 window.storage 只更新模式与 UI, 不重建视频, 不改随机袋以外状态.
- 导出供单测: MODE_LIST, MODE_IDS, normalizeMode, readStoredMode, writeStoredMode, shuffleReset, shuffleNext, shuffleCopy, videoQueueIndices.

### 4.2 无 toast 与打开面板时收起瞬时提示

- 切换模式反馈仅按钮图标/文字/面板选中态/aria-label/title; applyMode 不调用 bgToast, subHint, showViewerHint, announce, HUD; 不加动画类; 不额外 showControls 或重排计时. 面板关闭时由 closeModeMenu -> syncVisible -> scheduleHide 重新计时 (这是关闭面板的规定动作, 不是切换提示延长).
- 打开面板时收起其它瞬时提示: createController opts 新增 onModeMenuOpen, 由 playerGlue 注入:

```js
function dismissTransientForMode() {
  hideSubHint();                       // #vToast (自动下一部/字幕提示) + 清 subToastTimer
  clearTimeout(vOpenToastT); vOpenToastT = 0;
  var h = document.getElementById('vHint');
  if (h) h.classList.remove('show');
  vEl.style.removeProperty('--hintH');
  // 不要调用 hideViewerHint(): 它顺带 hideViewerPct(), 转码进度期间会误收进度行.
  // 可选: 清理 #toastBox 中仍在显示的全局 toast (若实测与面板重叠); 默认只收灯箱内瞬时提示.
}
```

- 接入点: openModeMenu 调 o.onModeMenuOpen() -> playerGlue.dismissTransientForMode(); 之后如果自动下一部提示正在显示也被 hideSubHint 收起. 选择模式不产生任何新提示; 自动下一部提示仅在 showCurrent 之后短暂显示, 并遵守面板打开收起规则.
- 瞬时提示元素位置: #vHint (showViewerHint, 用于转封装说明与 vOpenToast), #vToast (subHint, 建议自动下一部复用它), #toastBox (bgToast 全局右下). 模式面板在底栏上方, 与 #vToast/#vHint 中心区域可能重叠; 故打开时收起.

## 5. 顶栏按钮重构 (vDownload / vSub)

### 5.1 HTML 改动 (只改 #vDownload 与 #vSub)

现状: L909 #vOpen (不动), L913 #vDownload 文本 "⬇️ 下载"/"⬇️", L918 #vSub 纯文本 "字幕"/"字幕".

改为 (保留 id, hidden, .ov-open, .ov-sub, aria-* 与 .ov-open-full/.ov-open-short 两个 span):

```html
<button class="ov-open ov-act" id="vDownload" type="button" hidden>
  <span class="ov-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M12 4v11m0 0l-4.2-4.2M12 15l4.2-4.2M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
  <span class="ov-open-full">下载</span><span class="ov-open-short">下载</span>
</button>
<button class="ov-open ov-act ov-sub" id="vSub" type="button" hidden aria-haspopup="menu" aria-expanded="false">
  <span class="ov-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 14.5h4.2M13.2 14.5H17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>
  <span class="ov-open-full">字幕</span><span class="ov-open-short">字幕</span>
</button>
```

- applySubsInfo() L7164 仍只对 #vSub 内 .ov-open-full 与 .ov-open-short 写 textContent ("字幕"/"音轨"/"字幕/音轨"); 图标 .ov-ico 是这两个 span 的兄弟节点, 不会被 textContent 覆盖. test/selftest.js L612-616 与 L809-813 会读这两个 span 的 textContent, 必须保留.
- 不再使用 emoji 图标; 下载按钮的 short span 也写 "下载", 保证 <=560px 切换 short 时仍有文字.
- 不改 vDownloadBtn.onclick / vSubBtn.onclick 的业务动作; 不改 vSub 的 aria-haspopup / aria-expanded / title / aria-label 由 applySubsInfo 更新的逻辑.

### 5.2 CSS 改动与变量

- 新增全局变量: public/app.css :root (L25-60) 加 `--accent-line:rgba(126,184,255,.5);`; html[data-theme="light"] (L64-81) 加 `--accent-line:rgba(47,122,229,.5);` (或等价浅色强调线). 不要复用 --acc-line 替代, 因为计划要求暗色 rgba(126,184,255,.5), 现有 --acc-line 暗色是 rgba(76,154,255,.42). 新变量在 app.css 定义且被使用后, test/cssvar.mjs 静态"用了但没定义"与运行期全局变量非空检查都能通过; 不必改 test/cssvar.mjs.
- 新增规则只针对 .ov-open.ov-act (vDownload/vSub 都带, vOpen 不带), 不写 .ov-open 单类覆盖, 避免误伤 vOpen:

```css
.ov-open.ov-act{flex:0 0 auto;align-items:center;justify-content:center;gap:6px;height:29px;padding:0 11px;
  border:1px solid var(--line);border-radius:9px;background:var(--bg2);color:var(--fg2);
  font-size:13px;font-weight:400;line-height:1;white-space:nowrap;text-shadow:none;cursor:pointer;
  -webkit-tap-highlight-color:transparent;transition:background .15s,border-color .15s,color .15s}
.ov-open.ov-act:not([hidden]){display:inline-flex}
.ov-open.ov-act[hidden]{display:none}
.ov-open.ov-act .ov-ico{flex:0 0 auto;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:inherit}
.ov-open.ov-act .ov-ico svg{display:block}
.ov-open.ov-act:hover,.ov-open.ov-act:focus-visible{background:var(--bg3);border-color:var(--line-hover);color:var(--fg)}
.ov-open.ov-act.on{background:rgba(76,154,255,.19);border-color:rgba(126,184,255,.4);color:#eef6ff}
.ov-open.ov-act.on .ov-ico{color:#8fc4ff}
.ov-open.ov-act.on:hover,.ov-open.ov-act.on:focus-visible{background:rgba(76,154,255,.27);border-color:var(--accent-line);color:#fff}
.ov-open.ov-act[aria-expanded="true"]{background:var(--bg3);border-color:var(--line-hover);color:var(--fg)}
.ov-open.ov-act[aria-expanded="true"]:hover,.ov-open.ov-act[aria-expanded="true"]:focus-visible{background:var(--bg3);border-color:var(--line-hover);color:var(--fg)}
.ov-open.ov-act.on[aria-expanded="true"]{background:rgba(76,154,255,.22);border-color:var(--acc);color:#eef6ff}
.ov-open.ov-act.on[aria-expanded="true"]:hover,.ov-open.ov-act.on[aria-expanded="true"]:focus-visible{background:rgba(76,154,255,.22);border-color:var(--acc);color:#eef6ff}
@media (max-width:720px){
  .ov-open.ov-act{padding:0 9px;gap:5px}
}
```

- 特异性说明: `.ov-open.ov-act` (0,2,0) 覆盖现有 `.ov-open` (0,1,0) 的 padding/font/background/border-radius/text-shadow; 必须在新增规则里写 `.ov-open.ov-act[hidden]{display:none}`, 否则新 display:inline-flex 与现有 `.ov-open[hidden]{display:none}` 同特异性且源序更后, 会把 hidden 按钮显示出来. `.ov-open.ov-act.on` (0,3,0) 覆盖现有 `.ov-sub.on` (0,2,0) 的蓝色 .42/描边 .85/白字; 展开组合规则放最后并带 :hover 版本, 防止 `.on:hover` 把展开态改回 .27/非强调描边. `.ov-open.ov-act` 的 font-size:13px/font-weight:400 特异性高于 <=560px 的 `.ov-open{font-size:11.5px}` (0,1,0), 所以移动端字号保持 13px; <=560px 仍由现有 `.ov-open .ov-open-full{display:none}` / `.ov-open .ov-open-short{display:inline}` 切换 span, 因为 short 文本与 full 相同, 图标+文字均可见.
- 下载按钮没有 .on 与 aria-expanded 状态; 始终中性表面; 不新增蓝色激活态. 禁用态沿用 .ov-open:disabled.
- #vOpen 只带 .ov-open, 继续使用现有 L895-907 的半透明胶囊与 <=560px 紧凑规则; 本任务不改它的 HTML/CSS/JS.
- 主题: 默认表面用 var(--bg2)/var(--line)/var(--fg2)/var(--bg3)/var(--line-hover)/var(--fg), 暗色为 #151a21/#2a333f/#9aa7b8, 白色主题自动为 #fff/#d7dee8/#5a6675; .on 与 .on 展开的蓝色 rgba 与 #eef6ff/#8fc4ff 是固定暗房强调色, 按计划保留.

### 5.3 移动端 361/320 布局风险

- 顶栏: .ov-top 在 <=720px padding 左右 12px, gap 8px (app.css L1754-1756). 新按钮约 67px 宽 (padding 9*2 + 边框 2 + 图标 16 + gap 5 + 两字 26 = 67). 361px 可用 337px: 标题 flex:1 可缩, 信息约 45px, 两按钮 134px, 三处 gap 24px -> 标题约 110px; 短夹具名 "1 / 4 a.mp4" 可完整显示, 超长名走省略号. 320px 可用 296px -> 标题约 69px, 长名按需省略, 两按钮完整不溢出.
- 底栏: <=720px .vctl-btn 44x44, 现有 .vctl-row gap 8px; 新增模式按钮 44x44 后右组 44*3+8*2=148px. 361px 可用 337px, 左组 播放 44 + gap + 时间 (0:00 / 0:00 约 62px) 约 114px, 余量约 75px; 320px 可用 296px, 余量约 34px, 短时间文本可容纳. 风险是超长时长 "10:00:00 / 10:00:00" 在 320px 可能挤压; 建议在移动段补 `.vctl .vctl-row{gap:6px}` 与 `.vctl .vctl-time{margin-left:0}` (与最终样板一致), 使 320px 余量增至约 46px; 不改 font-size 12px. 实测 361/320 用短夹具, 并额外量一次长时间文本是否仍不重叠或记录为已知边界.
- 面板: 5 项 * 44px + 4 gap + padding 8 + border 2 = 234px 高; 宽约 116px, max-width min(260px, 100vw - 24px); 361/320 宽均完整显示, 右边与按钮右边对齐并夹在视口 8px 内, 底部按钮场景自然翻到上方 6px.
- 顶栏 320px 时 .ov-title 需 min-width:0 已有 (flex:1 overflow hidden ellipsis white-space nowrap); 检查新按钮 flex:0 0 auto 不被压缩, 文本 span 不被截断.

## 6. 测试夹具与用例建议 (test/playmodes.mjs)

### 6.1 结构

- Part A: 从 public/index.html 用现有注释标记 "T-20261226-01: self-built player control layer" 到下一个 </script> 切片, vm.runInNewContext 执行, 取 window.PlayerControls 做纯函数/状态机单测 (与 test/playercontrols.mjs L38-44 同法). 不启动服务.
- Part B: 真实隔离 server + headless Chrome CDP (参照 test/playercontrols.mjs L168-238 与 test/playdecode.mjs L143-278 的启动/WS/EV/J/waitFor 写法). 临时目录 DATA/CACHE/LOGS/LOCALAPPDATA, BROWSE_ROOT 指向临时媒体目录; 端口用独立 PLAYMODES_PORT / PLAYMODES_CDP_PORT; 结束 kill Chrome/server 并删临时目录.

### 6.2 夹具生成 (ffmpeg)

- 4 个短视频 a.mp4 / b.mp4 / c.mp4 / d.mp4: `-f lavfi -i testsrc2=duration=1.2:size=160x90:rate=10 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -movflags +faststart` (无音轨, 便于 autoplay 与快速结束; 1.2s 足够触发真实 ended).
- 1 张图片 pic.png (ffmpeg color 或小 PNG) 与 1 个音频 tone.m4a (ffmpeg sine + aac) 用于混合队列过滤; 1 个子目录 sub/ 放一个视频, 验证队列不递归, 搜索/递归快照不扩展.
- 字幕: 为 a.mp4 生成 a.srt (或 a.zh.srt) 让 #vSub 显示, 用于顶栏按钮与字幕菜单互斥测试.
- 转码边界夹具 needs.mkv: 短 H.264 + 无音轨或 AAC 放入 MKV 容器 (`-c:v libx264 -preset ultrafast -pix_fmt yuv420p -f matroska`); MKV 不在浏览器原生容器白名单, 打开后 plan 非 native, 会走 applyPlan -> openChoose 显示 #vChoose, 且不会自动点 vcUse. 不需要真的等转码完成.
- 失败边界: 打开包含 a.mp4 与 b.mp4 的列表后, 在 a 播放期间从磁盘删除 b.mp4; a 自然结束后自动 showCurrent(b) 会 fileinfo/plan 失败 -> finalFail 失败卡; 验证不跳到 c. 当前视频出错: 对当前 video 设 src 为不存在路径并 load(), 触发 error -> finalFail; 验证不前进且自然结束计数不增.
- 可选 lossy.mkv (H.264 + AC-3) 让 #vOpen 显示, 用于确认 #vOpen 胶囊样式未变; 或仅在测试中临时 `vOpen.hidden=false` 量计算样式.

### 6.3 Part A 纯函数用例

- MODE_LIST 顺序与五名严格四字; MODE_IDS 与 normalizeMode 全组合.
- normalizeMode: 'stop'/'one'/'order'/'list'/'shuffle', 空白, 大小写未知, 'invalid', '', null, undefined, 123, '{}', '{bad', '"order"', '{"mode":"order"}', 对象 {mode:'list'} -> 期望值.
- readStoredMode / writeStoredMode: mock storage 正常读写往返五种模式; getItem 抛错 -> 'stop'; setItem 抛错不抛异常; getItem 返回 null -> 'stop'; 缺失 storage -> 'stop'.
- shuffleCopy: 不修改入参; 结果是原数组排列; 空/单元素; 固定 rng 可预测.
- shuffleReset: 排除 cur; 长度 n-1; 结果集合等于 queue 去掉 cur; 不修改 queue; cur 不在 queue 时长度 n; 单视频时 bag 为空.
- shuffleNext: 种子 rng (LCG) 跑 4 项队列 10 轮: 每轮内元素不重复; 每轮覆盖全队列; 相邻轮边界 first !== 上一轮 last; 连续两次 next 不相同; state 不被原地修改; 袋中陈旧元素/重复项被过滤; 空队列 next=null; 单元素队列 next=该元素; rng 返回 0/1/NaN 不越界.
- videoQueueIndices: 混合 [image, video, audio, video, dir video] -> [1,3]; 空数组; 保持显示顺序; 忽略未知 kind.
- 可选: shouldAutoHide/resolveVisible 在 menuOpen=true 时保持可见 (既有函数回归).

### 6.4 Part B 浏览器用例 (按验收分节)

1. 控件 DOM 与默认态:
   - 打开 a.mp4, custom 模式, controls=false; .vctl-row 子节点顺序: #vCtlPlay -> #vCtlTime -> .vctl-gap -> #vCtlMute -> #vCtlMode -> #vCtlFs; #vCtlMute.nextElementSibling === #vCtlMode; #vCtlMode.nextElementSibling === #vCtlFs.
   - #vCtlMode 文本 "播完停止"; aria-label/title "播放模式: 播完停止, 点击更改"; aria-haspopup="menu"; aria-expanded="false"; 计算宽 112px 高 32px; 背景 rgba(0,0,0,0); 边框透明; 颜色 rgb(242,246,251); caret opacity .75 且 transform 无旋转; 图标 svg 20x20.
   - hover: 鼠标移到按钮中心, 背景 rgba(255,255,255,.16), 文字 #fff; 移开后恢复透明.
   - 五模式逐个点击后: 文本/aria-label/title 同步, 图标 innerHTML 互不相同且与当前模式对应, 宽仍 112px, 静音与全屏的 x 坐标不变, 标签不截断 (scrollWidth <= clientWidth).
   - 默认态透明; 非默认四模式 class is-active, 背景 rgba(76,154,255,.19), 边框 rgba(126,184,255,.4), 文字 rgb(238,246,255), 图标 rgb(143,196,255); hover 背景 rgba(76,154,255,.27), 边框 var(--accent-line) 解析值 rgba(126,184,255,.5), 文字 #fff; 切回 stop 恢复透明无框.
2. 面板:
   - 点 #vCtlMode 打开: 面板可见, role=menu, aria-label="播放模式", 5 个直接子按钮 role=menuitemradio, 文本顺序 播完停止/循环播放/顺序播放/列表循环/随机播放; 只有当前项 aria-checked=true; 无 .vhead/.vsep/标题/说明小字/勾选元素.
   - 样式: 面板背景 rgb(21,26,33), 边框 rgb(42,51,63), 圆角 10px, padding 4px, gap 1px, box-shadow rgba(0,0,0,.55) 0 12px 30px; 桌面行高 32px, 圆角 7px, 字号 13px, padding 0 12px, gap 10px; 选中项字重 600, 左缘 ::before 宽 2px 蓝色 rgb(76,154,255), 未选中 400 且无整行底色.
   - 定位: 底部按钮场景面板底边 = 按钮顶边 - 6px (误差 <=1px), 面板右边 = 按钮右边 (误差 <=1px), 在视口内.
   - 打开后等 >3200ms 且鼠标移开: 播放中控件仍 visible, dbg.menuOpen=true, dbg.modeOpen=true; 关闭面板 (Esc) 后等 >3300ms 播放中控件自动隐藏; 暂停状态下关闭后等 >3300ms 仍可见.
   - Esc 关闭: 焦点回到 #vCtlMode, aria-expanded=false, 模式不变; 再次点击按钮关闭; 点击外部关闭; 点击视频关闭且不改变暂停状态 (若实现 suppressClickUntil).
   - 键盘: 聚焦按钮按 Enter 打开, 焦点在当前选中项; ArrowDown 依次移动并在末项回第一项; ArrowUp 首项回末项; Home/End; Space/Enter 确认应用并关闭; Esc 关闭; 全程 viewer.i 不变, 空格不切换播放/暂停.
   - 点击当前已选模式: 关闭, 模式不变, video 元素同一引用且 currentTime 继续推进 (不重载不跳进度).
   - 切换模式无 toast/HUD: 选择后 #toastBox 无新增可见 .toast, #vToast/#vHint 不显示模式文案, #vCtlHud 不显示; 页面无可视 "播放模式" 标题.
   - 瞬时提示收起: 若实现自动下一部提示, 触发后立即打开模式面板, #vToast 应隐藏; 或手动调 showViewerHint/subHint 后打开面板, 对应提示隐藏且转码进度 (#vPct) 不被误收.
   - 与字幕菜单互斥: 打开字幕菜单后点模式按钮 -> 字幕菜单关闭, 模式面板打开; 反之打开字幕菜单 -> 模式面板关闭, 字幕菜单保持可见且 dbg.menuOpen=true.
3. 五模式行为 (真实自然结束):
   - 为加速并保持真实 ended: 在视频播放中设 `v.currentTime = Math.max(0, v.duration - 0.15)`, 让最后 0.15s 自然播放到结束; 至少一个场景完整等待 1.2s 短片自然播完, 证明非仅合成事件.
   - stop: a 播完 -> viewer.i 不变, video 元素同一引用, paused=true, ended=true, 重播按钮 label "重播"; 等 >1s 无新加载; naturalEndCount 增 1.
   - one: 设循环播放, a 播完 -> viewer.i 不变, video 同一引用 (无重载), ended=false, paused=false, currentTime 回绕继续播放; 连续触发两轮 (再次设近末尾) 仍同一引用, naturalEndCount 每次增 1.
   - order: 队列 [a,b,c,d], 从 a 开始: 每次自然结束依次到 b,c,d; d 结束后停在 d (ended=true, 重播), viewer.i=3, 不回到 a; 每次 naturalEndCount 只增 1 (ended+timeupdate 不双触发).
   - list: 从 c 开始 (index 2): 播完到 d, d 播完回到队列第一部 a (不是停在末尾), 继续到 b; 若队列首项是图片, 回到首个视频而不是图片.
   - shuffle: 4 视频队列, 从 a 开始; 连续自然结束记录访问序列; 第一轮剩余 3 个各出现一次; 第二轮 4 个各出现一次且第二轮首项 != 第一轮末项; 全程不切到图片/音频/文件夹; 连续相同视频不出现. 可注入固定 Math.random 使序列可预期, 或只断言不变量.
   - 单视频队列: order -> 播完停止; one/list/shuffle -> 同一 video 回绕循环, 不前进.
   - 中途切换模式: 播放 a 到中途从 stop 切到 order, video 引用不变, currentTime 不重置; 本次自然结束后进入 b. 播放中从 order 切回 stop, 自然结束后停在当前.
   - 手动导航: shuffle 模式下点下一部/调 step(1): viewer.i 按列表顺序 +1 (不随机跳), 之后随机袋已重建, 下一次自然结束不立即重复刚手动进入的视频; 末部手动下一部仍无效 (不因 list 模式越界); order/list/shuffle 下手动上一部/下一部边界与原逻辑一致.
4. 队列与边界:
   - 混合列表: viewer.list 含 image/audio/video/dir 时, videoQueueIndices 只含 video; 顺序/列表循环/随机只切视频; 手动翻页仍按 viewer.list 原顺序 (会经过图片/音频).
   - 递归/搜索: 用 openViewer 传入包含子目录条目的列表或真实搜索结果, 验证只连播传入快照中的视频, 不扫描未出现文件; 重新打开灯箱后队列随新显示顺序重建 (可反转 sort 再打开验证).
   - 关闭灯箱: list 模式 a 播放中 closeViewer() (或 Esc/back); 等 >2s 后 viewer.open=false, 无新视频/无加载请求 (检查 server 日志或网络), naturalEndCount 不再增加.
   - 转码选择屏: order 模式队列 [a.mp4, needs.mkv, c.mp4]; a 自然结束后 viewer.i 指向 needs.mkv, #vChoose.show=true, vcUse 文本 "使用转封装" 或 "使用转码"; 等待 >1.5s 仍停在该屏, 不自动点击; server 日志无 "开始后台转封装:needs.mkv"; 不前进到 c. 可随后点 vcUse 验证用户确认后按现有流程继续 (可选).
   - 失败不跳过: 删除下一部文件, 自动进入后出现失败卡 (#vStatus.show / fail tone) 或取消卡; 等待 >2s viewer.i 不继续前进, 无再下一部加载.
   - 当前视频出错不触发: 播放 a 中令当前 video error; 等 >2s viewer.i 不变, 不自动进入 b.
   - 重复事件: 真实自然结束时 naturalEndCount 只增 1, viewer.i 只前进 1; 可选在当前 video.ended=true 后同步再 dispatch 两次 ended, 断言不再增加计数/不跳两部.
   - 手动拖到末尾不自动: 播放中设 currentTime = duration (或 duration-0.01) 触发 seek 到末尾; 等 ended 后 naturalEndCount 不增, viewer.i 不变, 控制器显示重播态.
5. 偏好存储:
   - 选顺序播放 -> 关闭灯箱重开其它视频/换目录/刷新页面 -> 仍为顺序播放 (按钮文本/aria 与面板选中).
   - localStorage 'fb-play-mode' 写非法 '{bad' / 'nope' / '' -> 刷新后回退播完停止, 无未捕获异常.
   - 注入脚本让 Storage.prototype.getItem/setItem 对 'fb-play-mode' 抛错 -> 页面初始化正常, 控件存在, 面板可开, 选择模式后按钮即时更新, 无 pageErrors.
   - 只写 'fb-play-mode', 不出现随机袋键; 刷新后 shuffle 模式保留但袋重新按当前视频生成.
6. 顶栏按钮:
   - 打开带字幕的 a.mp4 (vSub 可见) 桌面 1600x900 / 1305x900: #vDownload 与 #vSub 计算样式: height 29px, border-radius 9px, border 1px solid rgb(42,51,63), background rgb(21,26,33), color rgb(154,167,184), font-size 13px, font-weight 400, padding-left/right 11px, column-gap 6px, display inline-flex; 图标 16x16, svg path stroke-width 2, round, fill none; 文本 "下载"/"字幕"; #vSub 无 .on 时与下载同款.
   - hover #vDownload: 背景 rgb(28,35,44), 边框 rgb(58,71,87), 文字 rgb(230,235,242); 下载按钮无蓝色态.
   - 切换 html[data-theme="light"] 后: 背景 rgb(255,255,255), 边框 rgb(215,222,232), 文字 rgb(90,102,117); hover 背景 rgb(234,238,245), 边框 rgb(185,195,209), 文字 rgb(27,36,48).
   - 字幕未开启展开: 点 #vSub 打开菜单 -> aria-expanded=true 且无 .on: 背景 rgb(28,35,44), 边框 rgb(58,71,87), 文字 rgb(230,235,242).
   - 字幕开启 (.on): 点外挂字幕挂载 -> 背景 rgba(76,154,255,.19), 边框 rgba(126,184,255,.4), 文字 rgb(238,246,255), 图标 rgb(143,196,255); hover 背景 rgba(76,154,255,.27), 边框 rgba(126,184,255,.5), 文字白.
   - 字幕开启且展开: 再点 #vSub 打开菜单 -> 背景 rgba(76,154,255,.22), 边框 rgb(76,154,255), 文字 rgb(238,246,255); hover 保持同值不被覆盖.
   - applySubsInfo 兼容: 打开视频后检查 #vSub 内 .ov-ico svg 存在且未被 textContent 覆盖; 切到有音轨/多字幕的夹具或直接调 applySubsInfo({subCount:1,audios:[...]}) 后, .ov-open-full 与 .ov-open-short 文本更新为 "字幕/音轨" 等, 图标仍在.
   - #vOpen 未受影响: 显示 vOpen (lossy 夹具或临时 hidden=false) 后检查仍为 .ov-open 无 .ov-act, 圆角 999px/半透明背景/600 字重 (或与改动前 computed 快照一致).
   - 移动端 361x794 与 320x568/794: .ov-top 内 title/info/vDownload/vSub 的 rect: 全部可见 (width/height >0), info.right <= download.left, download.right <= sub.left, sub.right <= viewport - 12 + 1, 无重叠; 361 标题完整 (scrollWidth <= clientWidth+1), 320 标题允许截断但两按钮各自 scrollWidth <= clientWidth+1, 图标+文字完整, 按钮宽约 67px (允许 62-74), 高 29px; .ov-top.scrollWidth <= clientWidth+1.
7. 移动端底栏与面板:
   - 361x794 与 320x568 touch 仿真: #vCtlMode 宽高 44px, label/caret display none, 图标约 20-22px; 默认透明 ghost, 激活淡蓝胶囊+蓝图标; aria-label/title 仍完整.
   - 底栏 rect 不重叠不溢出: time.right <= mute.left, mute.right <= mode.left, mode.right <= fs.left, fs.right <= viewport - 12 + 1; play.left >= 12 - 1; 时间文本完整 (scrollWidth <= clientWidth+1).
   - 打开面板: 面板 5 项行高 44px, 总高约 234px, 宽约 116px, 在 361/320 视口内完整显示不裁切, 底边 = 按钮顶边 - 6px, 右边 = 按钮右边 (误差 <=1px); 项文本完整四字; 选中项左缘条+加粗.
8. 无页面异常: pageErrors 过滤 SecurityError/NotAllowedError 后为空; server 正常退出.

### 6.5 测试实现注意

- 真实自然结束: 先确保 video 未暂停 (autoplay flag 或点击播放), 再设 near-end seek; 每次设 seek 后等待 viewer.i 或 video 引用/currentTime 变化, 并轮询 naturalEndCount.
- 用 CDP Input.dispatchMouseEvent/KeyEvent 模拟真实点击与键盘; 触摸用 Input.dispatchTouchEvent 或直接 click (panel item click 已足够).
- 颜色断言: getComputedStyle 返回 rgb/rgba 字符串, 注意透明为 rgba(0, 0, 0, 0), 边框透明为 rgba(0, 0, 0, 0) 或 transparent; 浮点容差 <=1px.
- 时间预算: 4 短片 * 1.2s + near-end 加速, 全文件目标 < 60s; 若 CI 慢可延长 waitFor 超时而非缩短断言.
- 注入脚本用 Page.addScriptToEvaluateOnNewDocument, 每次导航前移除旧脚本 (参照 playdecode reset()).

## 7. 文件级改动清单, 风险排序, 分步顺序与回归

### 7.1 文件级改动清单 (只列允许范围)

| 文件 | 改动 |
| --- | --- |
| public/index.html | PlayerControls 模块: 新增 MODE 常量/图标/存储/袋纯函数; createController 增加模式按钮与面板 DOM, modeOpen 与聚合 menuOpen, onNaturalEnded/onModeChange/onModeMenuOpen, 结束防重与 seekEnded, 面板交互, API 与 _debug 扩展. 主脚本: #vDownload/#vSub HTML 改 ov-act + 内联线性 SVG, 保留两个文字 span; playerGlue 增加模式胶水与回调; openViewer/step/closeViewer 接入 reset/manual/close; vSubBtn.onclick/showOpenLink/openChoose 关闭模式面板; closeSubMenu 保持 T-03 syncPlayerOverlayHold 兼容; closeAllMenus 关闭模式面板; wheel 处理器排除模式面板; 不新增主脚本顶层 function 声明. |
| public/app.css | :root 与 html[data-theme="light"] 增加 --accent-line; 新增 .ov-open.ov-act 系列 (含 [hidden] 与 <=720px 紧凑); 新增 .vctl .vctl-mode 系列 (ghost/active/expanded/caret/label/icon); 新增 .vctl .ov-modemenu / .vmenu.ov-modemenu 面板样式与移动 44px 行高; 移动底栏 gap/time 微调; prefers-reduced-motion 纳入模式按钮与折角. 不改 #vOpen 与其它 .vmenu 菜单规则. |
| test/playmodes.mjs | 新建: Part A 纯函数/状态机/存储容错; Part B 真实隔离实例 + Chrome 控件/面板/五模式/边界/顶栏/移动端用例. |
| test/runall.mjs | SUITES 增加 playmodes 条目 (id: playmodes, file: playmodes.mjs, base: false, note 简述). |
| test/README.md | 套件表增加 playmodes.mjs 行 (夹具与覆盖点). |
| docs/current/ARCHITECTURE.md | 第 7 节前端边界补 T-20261226-04 播放模式与顶栏按钮口径 (短段落). |
| docs/current/BACKLOG.md | 如 lead 要求在办/收口记录中登记 T-04 (当前 grep 无 T-04 条目, 可选). |
| docs/work/T-20261226-04/design.md | 本文件. |
| docs/work/T-20261226-04/report.md, evidence/** | 实施阶段写; 本阶段不写. |

不改: server.js, src/**, public/parts.json, 既有测试 (playercontrols/playdecode/selftest/e2e/mobilecheck/cssvar 等只读回归), config/**, logs/**; 不执行 git commit/push.

### 7.2 风险排序 (高 -> 低)

1. hold 覆盖: 单 menuOpen 被字幕菜单/外部面板关闭清掉, 模式面板仍开着但整层控件自动隐藏/可聚焦性异常; 或 T-04 误用 setMenuOpen 驱动模式面板. 必须 modeOpen 独立 + snapshot().menuOpen 聚合 + 全调用点核对 (T-03 工作区已是单布尔 overlay hold, 见 1.5).
2. 自然结束误触发/重复触发: ended+timeupdate 双回调导致一次结束跳两部或循环重播抖动; 手动拖到末尾被当自然结束; 出错/关闭后被旧事件或异步回调继续动作.
3. 洗牌袋边界: 轮次边界新首部等于上轮末部; 单视频未回退循环; 手动导航/模式切换/重开灯箱未重置; 队列含图片/音频/文件夹或索引陈旧导致切到非视频.
4. 自动下一部边界: 自动确认转码/音轨选择; 失败自动跳过; 下一部加载失败后循环重试; 关闭灯箱后仍有延时动作; 自动切集写浏览器历史.
5. CSS 优先级/变量: .ov-open.ov-act 的 display 覆盖 [hidden]; --accent-line 未定义导致 cssvar 失败; .ov-sub.on 或 hover 覆盖展开/激活态; 移动端 320px 底栏/顶栏溢出.
6. applySubsInfo 兼容: 新图标误放进 .ov-open-full/.ov-open-short 内被 textContent 清除; selftest 对两个 span 的断言失败.
7. fwlint 全角: 无障碍文案中的全角冒号/逗号直接导致 fwlint 失败; 必须 ASCII 标点并同步测试期望.
8. T-03 合并: T-03 对 showCurrent/closeViewer/closeSubMenu/PlayerControls 的改动与 T-04 重叠; 自动下一部强制唤回整套控件与 T-03 反馈层口径不一致; 必须按 T-03 实际源码复核并保留 T-03 测试.
9. 测试稳定性: 短片解码/autoplay 时序; 颜色计算值/亚像素误差; 需 near-end 加速与明确 waitFor 条件.

### 7.3 建议分步实施顺序

1. 纯函数层: PlayerControls 模块加入 MODE 常量/图标/存储/袋/videoQueueIndices 与导出; 写 test/playmodes.mjs Part A 并跑通; 跑 fwlint/bomlint/commentlint/partlint.
2. 顶栏按钮视觉: 改 #vDownload/#vSub HTML + app.css 的 --accent-line 与 .ov-open.ov-act; 单独验证桌面/浅色/361/320 与 selftest/mobilecheck/e2e/cssvar.
3. 控制器模式 UI 与 modeOpen: buildDom 增加按钮与面板; render/applyMode/存储; 面板开关/键盘/焦点/外部点击/placeMenu; modeOpen 与 menuOpen 聚合, setMenuOpen 保持 T-03 语义; closeAllMenus/wheel/字幕菜单互斥. 跑 playercontrols 回归与 Part B 面板/移动端用例.
4. 自然结束与主脚本胶水: onEnded 防重/seekEnded/onNaturalEnded; playerGlue 队列/袋/分发/重播/自动下一部/提示收起; openViewer/step/closeViewer/onModeChange 接入. 跑五模式与边界浏览器用例.
5. T-03 合并复核: 读 T-03 最终改动 (当前工作区已见 vfs-video/vchrome-hidden/syncPlayerOverlayHold), 对齐 modeOpen 聚合/整层显隐/自动下一部反馈; 跑 playerstage 与全量定向回归.
6. 收尾: 文档同步, 静态检查, 收集 evidence, 写 report.md, 交独立复核.

### 7.4 必须回归的既有套件与命令

- node --check test/playmodes.mjs
- node test/playmodes.mjs
- node test/playercontrols.mjs (字幕菜单 setMenuOpen, 自动隐藏, 焦点循环, 移动端手势, 全屏, 字幕上移)
- node test/playdecode.mjs (HEVC 预检/强制转码/静默兜底; 确认自动下一部与现有转码链路不冲突)
- node test/playerstage.mjs (T-03 落地后必须; 整层显隐/舞台几何/字幕菜单固定显示)
- node test/selftest.js (vSub 两个 span textContent, 字幕菜单尺寸, 手机其它菜单 38px 不被误伤)
- node test/e2e.mjs (全页流程/零 JS 异常)
- node test/mobilecheck.mjs, node test/mobmenu.mjs (顶栏 vOpen/灯箱移动布局)
- node test/cssvar.mjs (新增 --accent-line 两端主题非空, 无未定义变量)
- node test/runall.mjs --iso --only=playmodes,playercontrols,playerstage,playdecode,selftest,e2e,cssvar,mobilecheck
- node test/fwlint.mjs
- node test/bomlint.mjs
- node test/commentlint.mjs
- node test/partlint.mjs
- node test/runall.mjs --only=doc
- git diff --check

### 7.5 需 lead 确认的两点

1. 无障碍完整文案的全角标点: 计划文案用全角冒号与全角逗号写作 播放模式 + 当前模式 + 点击更改, 但仓库 fwlint 零全角. 建议产品代码与 test/playmodes.mjs 统一用 ASCII: "播放模式: <当前模式>, 点击更改"; 若甲方坚持全角, 需另行决定是否调整 fwlint 规则 (超出 T-04 允许范围).
2. 自动下一部提示是否实施: 计划为可选. 建议实施短暂提示 (subHint('即将播放下一部', 1500), 打开模式面板收起), 若不要则删除提示调用, 其它动作不变.
