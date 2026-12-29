# T-20261228-04 报告: Via 全屏字幕面板滚动与音量手势冲突

> 2026-12-28 16:35 +08:00 状态更正: 甲方指出尚未批准修改产品代码. 第 8 节记录的代码/测试/契约改动曾临时落盘验证, 已全部回退; 当前仓库产品代码与基线 `9d3b918` 一致, 本任务包只保留调研, 候选原型记录与证据. 是否采用任何页面侧改动由甲方决定.

## 1. 结论摘要

- `[实测]` 冲突根因: Via 7.3.3 在原生全屏承载态把宿主视频手势层叠在 WebView 之上; 横屏右外三分之一上下拖动会调媒体音量并显示 Via 音量 HUD, 同时 WebView 内的 `#vSubMenu` 仍在原生滚动, 两者同场发生.
- `[实测]` 网页侧无法阻止宿主手势: 在字幕面板注入 capture 阶段 `touchstart/touchmove/pointerdown/pointermove` 监听, 调用 `preventDefault()`/`stopPropagation()` 并设 `touch-action:none` 后, 面板自身 `scrollTop` 保持 0 (滚动被网页阻止), 但 Via 音量仍从 `11/15` 升到 `15/15` 并出现 `100%` HUD.
- `[实测]` Via 设置 `Settings > General > Gestures > Enable video player gestures` 关闭后, 同样拖动只滚动字幕面板, 音量保持 `11/15`, 无音量 HUD; 代价是同时关闭 Via 自己的全屏滑动调进度/亮度/音量. 松手后 Via 覆盖层图标仍会短暂出现约 3 秒后自动隐藏.
- `[实测]` 手势分区: 模拟器横屏 2780x1264 物理像素下, 左外三分之一上下拖动调亮度 (Via 窗口级亮度, `x=200` 出现 `76%`, `x=900` 出现 `100%` HUD), 右外三分之一调音量 (`x=1950/2050/2150` 使媒体音量 `8 -> 15`), 中间三分之一 (`x=1100..1850`) 无宿主亮度/音量手势. 边界在 `900<x<1100` 与 `1850<x<1950` 之间, 与 2780/3=926.7 和 2780*2/3=1853.3 吻合.
- `[实测]` 正常模式 (关闭 Via 网页调试) 下 Via 仍注入 `window.via` 与 `window.via_gm`; `window.via` 可作为 Via 识别信号, 不依赖 UA.
- `[实测]` 候选修复原型 (未获甲方批准, 已回退): `placeMenu` 在 Via 原生横屏全屏且字幕菜单内容超高需要滚动时, 将菜单水平居中并限制宽度到屏幕中三分之一内; 临时补丁期间真实 Via 上 53 条外挂字幕菜单居中后, 面板内拖动只滚动, 音量 `8/15` 不变, 无 HUD; 临时测试补丁 `subtitlepos` 82/0, 现已随产品改动回退.

## 2. 测试环境与素材

- 模拟器 `OnePlus_Ace5` / `emulator-5554`: Android 15 SDK35, 1264x2780 物理, density 560, DPR 3.5; 横屏全屏时 2780x1264 物理, CSS 视口 795x362.
- 浏览器: Via 7.3.3 (`mark.via`), Android System WebView / Chromium 124.0.6367.219.
- 真实页面: `http://192.168.0.150:8787/#备份 (G:)/0.测试` (LanShelf 8787 真服务, 局域网 IP 经内容登录态).
- 测试视频: `G:\0.测试\金无间.2023.BluRay.1080p.Remux.AVC.TrueHD.7.1.2-SONYHD.mkv`, 实测 ffprobe 为该文件名下的 10.023 秒 1280x720 H.264 + AAC 单声道 + SubRip 字幕测试夹具, 209426 字节; 同目录 3 个 mkv, 53 个 `.srt`.
- 菜单实测内容: `内置字幕(1 条)` + `外挂字幕(53 条)`; 横屏全屏下面板 CSS 185.7x346, `scrollHeight=2071`, `clientHeight=344`, 可滚动; 原关闭/延迟/位置/大小等控件在更下方.

## 3. 冲突复现 (Enable video player gestures = ON)

现场初始状态: Via 全屏横屏 2780x1264, 视频停在 `0:10 / 0:10` (结束态), 字幕面板在右侧, 节点物理 x 约 2117..2712, 显示 `内置字幕(1 条)` 与 `外挂字幕(53 条)` 及 `01.srt..10.srt`, 无 Via 覆盖层. 媒体音量 `11/15`. 见 `evidence/shots/01-initial-right-panel.png`.

在面板内部 `x=2400` 做受控上拖 (`DOWN -> MOVE y=930,860,760,660,560 -> UP`, 物理像素):

- 拖动中/后截图: 面板从顶部滚到 `08.srt` 起 (`08..17` 可见), 同时画面中央出现 Via 原生音量 HUD `100%`.
- Android `cmd media_session volume --stream 3 --get`: 拖前 `11/15`, 拖中 `15/15`, 拖后 `15/15`.
- `uiautomator` 树同时包含 `android.app.Dialog | 媒体预览` 根节点, 项目节点 (`1 / 3 金无间...`, `字幕:内置 1 条 / 外挂 53 条`, `内置字幕(1 条)`, `外挂字幕(53 条)` 等) 以及 Via 覆盖层节点.
- 证据: `evidence/shots/02-on-panel-drag-volume-hud.png`, `03-on-after-drag.png`, `evidence/ui/02-on-drag.xml`.

结论: `[实测]` 面板滚动与 Via 音量调节不是先后抢占, 而是同时执行. 项目侧只有视频元素上的 seek/tap 手势与字幕菜单 click (点击选中, 拖动滚动), 面板滚动本身走 WebView 原生 `overflow-y:auto`; 项目没有向 Via 发送音量指令.

## 4. 网页侧能否阻止: 运行时注入反证

打开 Via `Advanced > Enable webpage debugging` 后, 通过 `adb forward` 连 Chromium 124 DevTools, 在真实页 `#vSubMenu` 上注入:

- capture, `passive:false` 的 `touchstart/touchmove/touchend` 与 `pointerdown/pointermove/pointerup` 监听;
- `touchstart/touchmove` 中调用 `e.preventDefault()` 与 `e.stopPropagation()`;
- `vSubMenu.style.touchAction='none'`.

同样在 `x=2400` 做上拖:

- 注入前 `vol=11/15`; 拖动期间注入日志记录到 12 个事件 (`pointerdown`, `touchstart`, 3 次 `pointermove/touchmove`, `pointerup`, `touchend` 等), 事件可取消.
- 面板 `scrollTop` 拖前 0, 拖中 0, 拖后 0 (网页成功阻止了 WebView 自身滚动).
- Via 音量仍从 `11/15` 变为 `15/15` (拖动期间已到 15), 截图显示界面中央仍有 Via 音量 HUD `100%`, 面板停在顶部 `内置字幕 / [1] 中文 - SRT / 外挂字幕(53 条) / 01.srt..07.srt`.
- 证据: `evidence/shots/09-preventdefault-panel-static-volume-hud.png`.

结论: `[实测]` DOM 事件 `preventDefault`/`stopPropagation`/`touch-action` 只能影响 WebView 内的默认滚动, 不能阻止 Via 宿主层的手势检测; 因此通过网页侧事件拦截来保住滚动并去掉音量手势不可行. 该实验后已 `AbortController.abort()` 撤销全部注入并恢复 `touchAction=pan-y`.

## 5. Via 设置开关对照 (Enable video player gestures = OFF)

路径: `Settings > General > Gestures > Enable video player gestures` (说明: Allow swipe to adjust video progress, screen brightness, device volume when playing video in full screen if possible).

- 初始 ON: `uiautomator` checkbox 状态 `true,false,true` (Back/Forward gesture, Use volume keys to scroll, Enable video player gestures). 见 `04-via-gestures-on.png`.
- 关闭后状态 `true,false,false`, 截图 `05-via-gestures-off.png`, XML `05-via-gestures-off.xml`.
- 同页重新打开视频进入全屏并打开字幕面板, 媒体音量 `11/15`, 在面板内同一受控上拖:
  - 音量拖前/拖中/拖后均为 `11/15`.
  - 无音量/亮度 HUD.
  - 面板正常滚动, 从顶部 (含 `内置字幕`, `外挂字幕(53 条)`, `01.srt`) 滚到 `01..11` 可见.
  - `uiautomator` 拖中树无 `Playback speed`/`Picture in picture`/`Lock`/`Orientation`/`1.0X`; 仅项目节点.
  - 松手并等待后, Via 的 `1.0X`/锁屏/画中画图标仍出现约 3 秒后自动消失, 不覆盖滚动后的列表内容 (与 T-20261228-03 已知行为一致).
- 证据: `06-off-panel-open.png`, `07-off-panel-drag-no-hud.png`, `08-off-panel-drag-settled.png`, `06-off-drag.xml`.
- 测完已恢复 ON (`true,false,true`, 截图 `gestures-restored.png` 如存在; XML `05b-via-gestures-restored.xml`).

结论: `[实测]` 关闭该 Via 设置可阻断音量/亮度滑动与进度滑动, 字幕面板滚动恢复单归 WebView; 代价是失去 Via 的全屏滑动手势, 且默认态 (ON) 用户仍会遇到冲突.

## 6. 手势分区与 Via 覆盖层边界

在 ON 状态, 屏幕横屏 2780x1264, 面板关闭, 音量重置到 `8/15`, 亮度系统值 `102` (Via 亮度 HUD 显示的是窗口级百分比, 系统设置值不随其变化, 因此亮度以截图 HUD 为准). 受控竖向拖动 (由 y=900 上移到约 420, 中途截图):

| 起始 x 物理像素 | 约屏宽比例 | 观察到 |
| --- | --- | --- |
| 200 | 7.2% | 出现 Via 亮度 HUD `76%`; 音量不变 |
| 900 | 32.4% | 出现 Via 亮度 HUD `100%`; 音量不变 |
| 1100 | 39.6% | 无亮度/音量 HUD; 有时出现 Via 覆盖层图标 |
| 1300, 1390, 1500, 1700, 1850 | 46.8%-66.5% | 无亮度/音量 HUD; 音量不变 |
| 1950, 2050, 2150 | 70.1%, 73.7%, 77.3% | 音量 `8/15 -> 15/15`, 出现 Via 音量 HUD `100%` |
| 2400 | 86.3% | 音量 `8/15 -> 15/15` |

- 分区边界落在 `900 < x < 1100` 与 `1850 < x < 1950`, 与左/中/右各 926.7px 的三等分吻合; 本机实测中三分之一 `[927,1853]` 物理像素为无宿主竖向手势区.
- 证据: `13-zone-x200-brightness-hud.png`, `14-zone-x900-brightness-hud.png`, `15-zone-x1300-none.png`, `16-zone-x2050-volume-hud.png`.
- 说明: 在中间区拖动松手后 Via 仍会短暂显示其覆盖层按钮 (1.0X/锁屏/画中画/标题), 但这些按钮位于屏幕两侧, 不覆盖居中的字幕面板; 此现象与 T-20261228-03 的已接受现状同源, 本任务不改.

## 7. Via 识别信号

前序 T-20261228-03 已知 UA 为纯 Chrome 形态, 无 Via 标记; 但正常模式 (Via 网页调试 OFF) 下打开探针页 `sample/via-probe.html` (由 `sample/probe-server.mjs` 在 8904 临时提供, 测后已停) 读取得到:

```text
typeof window.via=object
viaKeys=via,via_gm
viaMethodKeys=addon,cmd,download,getInstalledAddonID,postMessage,record,toast
via_gm=object
UA=Mozilla/5.0 (Linux; Android 15; sdk_gphone64_x86_64 Build/AE3A.240806.036) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.219 Mobile Safari/537.36
```

- 探针截图 `17-via-normal-mode-window-via.png`, UI 树 `17-via-normal-mode-window-via.xml`.
- `[实测]` `window.via` 在关闭调试后存在; 可用于在网页侧判断当前为 Via (虽然不能从 UA 判断).
- `[推断]` `window.via` 是 Via 注入的页面接口对象, 不同 Via 版本可能存在或字段变化; 当前修复用其存在性做特性检测.

## 8. 候选修复原型 (未获甲方批准, 已回退)

本节记录的是调研阶段为验证可行性而临时落盘的补丁; 2026-12-28 16:35 +08:00 已按甲方意见回退 `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md` 的全部改动. 当前仓库与基线 `9d3b918` 一致; 以下内容只作为候选方案记录.

### 8.1 代码

临时补丁文件: `public/index.html`, 函数 `placeMenu(menu, btn)` (已回退).

改动逻辑:

- 每次进入 `placeMenu` 时, 对 `#vSubMenu` 清空上一次可能写入的 inline `maxWidth` (与已有的 `maxHeight = ''` 重置同理, 避免短菜单继承长菜单宽度上限).
- 新条件 `viaSubCenter`:
  - `menu.id === 'vSubMenu'`;
  - `!!window.via`;
  - `vEl.classList.contains('vfs-native')` (仅原生全屏承载态, 由 `applyChrome` 镜像 `document.fullscreenElement === vEl`; `vEl` 是 `#viewer` DOM 元素, 不是视频查看状态对象 `viewer`);
  - `window.innerWidth > window.innerHeight` (横屏; 本机 Via 全屏自动横屏, 也是 Via 外三分之一手势分区的方向);
  - `h > window.innerHeight - 16` (字幕菜单内容高度超过原先的视口封顶, 即确实需要竖向滚动; 短菜单不触发).
- 命中时: `maxWidth = Math.max(168, Math.floor(window.innerWidth / 3) - 16) + 'px'`; 重新量取 `w/h/hEff`; 最终 `left = Math.round((window.innerWidth - w) / 2)`.
- 其他菜单 (`viewMenu`, `sortMenu`, `moreMenu`, mode menu, detail panel 等) 和 `#vSubMenu` 在 Chrome/窗口态/短内容时仍走原右对齐与视口夹取逻辑.

为什么 `168` 下限: CSS `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}` 保证三格分段控件不裁切; 常见横屏 CSS 宽度 (795 时上限 249px, 640 时上限 197px) 均大于 168. 若未来设备横屏宽度小于约 504 CSS px, 上限会被 168 下限顶住而略超中三分之一, 属极窄横屏边界, 当前未在真机验证.

### 8.2 为什么居中能避开

本机横屏 795x362 CSS, 中三分之一水平范围约 x=265..530 CSS. 候选原型居中后实测面板 CSS left=309, width=178, right=487, 中心 398, 完整落在中三分之一内; 拖动起点无论落在面板左/中/右部位都处于 Via 的无手势区, WebView 正常滚动, Via 不触发亮度/音量手势.

### 8.3 回归测试

临时补丁文件: `test/subtitlepos.mjs`, 曾新增 `C8. Via landscape fullscreen: long subtitle menu centered in middle third` (已回退; 当前测试文件恢复基线).

模拟 (headless Chrome + 临时实例 + 795x362 CSS, 页面上设置 `window.via`, `#viewer` 加 `vfs-native/vfs-video`, 构造 40 条内置字幕使菜单溢出):

- Via 长菜单: `overflow=1229`, `maxWidth='249px'`, `left=309, right=487, center=398` (vw=795, 中心 397.5 误差 0.5), 满足 `left >= vw/3` 且 `right <= vw*2/3`. PASS.
- Via 短菜单: 795x520 CSS, 1 条内置字幕, height=288, `overflow<=0`, `maxWidth=''`, `left=601` 等于原按钮锚点 `min(btnRight - w, innerWidth - w - 8)` 且不居中. PASS.
- 非 Via 对照 (删除 `window.via`, 795x362, 40 条字幕): `maxWidth=''`, `left=601, right=779, center=690`, 保持右对齐. PASS.
- 原有测试全部保持通过; 总结 `RESULT subtitlepos: 82 passed / 0 failed`.

### 8.4 候选原型临时落盘期间的真实 Via 复验

关闭 Via 网页调试并重新加载 8787 页面后 (加载新 `public/index.html`), 重新打开 `金无间...mkv`, 进入全屏, 点开字幕面板:

- 菜单首项 UI 树物理坐标: `内置字幕(1 条)` x=1095..1690, `外挂字幕(53 条)` x=1095..1690, 行节点 x=1095..1690; 居中于屏幕 1390; 旧版为 x=2117..2712. 见 `18-live-fix-centered-open.png`, `18-live-fix-centered-open.xml`.
- 面板内受控上拖 (x=1390, y=930 -> 560):
  - 媒体音量拖前 `8/15`, 拖中 `8/15`, 拖后 `8/15`.
  - 面板实际滚动: 首屏顶部为 `内置字幕` + `外挂字幕` 标题 + `01.srt..07.srt`, 拖中/后 `01.srt` 移到列表顶部, 可见 `01..11`.
  - 拖动期间 UI 树无 `Playback speed/Picture in picture/Lock/Orientation/1.0X` 节点, 截图无音量/亮度 HUD.
  - 松手后 Via 覆盖层短暂出现于两侧 (1.0X/锁屏/画中画/标题), 不在居中的面板范围内; 不拦截面板滚动.
- 证据: `19-live-fix-during-drag.png`, `20-live-fix-after-drag-overlay-edged.png`, `19-live-fix-during-drag.xml`.
- 最终恢复现场截图: `21-live-fix-final.png`, `21-live-fix-final.xml`.

## 9. 影响, 边界与未决事项

- `[实测]` 候选原型 (临时补丁期间) 对 Via 原生全屏 + 长字幕菜单生效; 短菜单 (不溢出) 与 Chrome/窗口态保持原位置.
- `[推断]` 该候选实现依赖 Via 7.3.3 在该模拟器上的手势分区等于屏幕外三分之一; 其他 Via 版本或不同宽高比设备若分区比例不同, 居中面板可能仍与宿主手势区有少量重叠. 当前没有多设备证据.
- `[实测]` 本机 Via 进入全屏自动变为横屏 795x362; 移动端 Chrome 全屏默认保持竖屏, 要横屏需手动切 90 度 (用户提示, 与 T-20261228-03 的 Chrome 结果一致). 候选分支只在横屏启用; 若某些设备 Via 全屏保持竖屏, 该分支不触发, 音量手势冲突仍在.
- `[实测]` 松手后 Via 原生覆盖层按钮仍短暂出现 (1.0X/锁屏/画中画/标题), 与 T-20261228-03 记录的宿主层行为一致; 用户已明确前一项保持现状, 本任务未改动该行为.
- `[实测]` Via 设置 `Enable video player gestures` 关闭可作为不依赖页面改动的全局替代, 但会同时关闭 Via 滑动手势; 候选原型期间无需关闭该设置即可滚动字幕菜单.
- `[推断]` 候选原型把面板从右侧锚点改为全屏横屏时居中, 覆盖视频画面中部; 这是有意的避让取舍, 尚未经甲方批准, 相关正式代码已回退. 是否采用居中方案或仅保留 Via 设置关闭方案由甲方决定.
- 回退后当前状态: `git status` 仅剩未跟踪任务包 `docs/work/T-20261228-03` 与 `T-20261228-04`; 模拟器已重新加载回退后的页面, 字幕面板恢复右侧对齐 (节点物理 x=2117..2712).
- 未独立复核; 本任务包未写 `verdict.md`. 未提交, 未 push.

## 10. 证据清单

`docs/work/T-20261228-04/evidence/`:

- `shots/01-initial-right-panel.png`: 复现前现场, 右侧字幕面板, 音量 11/15.
- `shots/02-on-panel-drag-volume-hud.png`: ON 状态面板内上拖中, 面板滚动 + Via 音量 HUD `100%`.
- `shots/03-on-after-drag.png`: ON 状态拖后, 面板停在 08.srt 起.
- `shots/04-via-gestures-on.png`, `05-via-gestures-off.png`: Via Gestures 设置 ON/OFF 勾选态.
- `shots/06-off-panel-open.png`, `07-off-panel-drag-no-hud.png`, `08-off-panel-drag-settled.png`: OFF 状态面板打开, 拖中, 松手后; 只滚动, 无音量 HUD.
- `shots/09-preventdefault-panel-static-volume-hud.png`: WebView 注入 `preventDefault` 后, 面板停在顶部但 Via 音量 HUD 仍在.
- `shots/13..16-zone-*.png`: 手势分区探针: x=200/900 亮度 HUD, x=1300 无 HUD, x=2050 音量 HUD.
- `shots/17-via-normal-mode-window-via.png`: 关闭调试后的 Via 探针页, 显示 `window.via` 存在.
- `shots/10..12-prototype-centered-*.png`: 运行时居中面板原型三张.
- `shots/18-live-fix-centered-open.png`, `19-live-fix-during-drag.png`, `20-live-fix-after-drag-overlay-edged.png`, `21-live-fix-final.png`: 候选原型临时落盘期间的真实 Via 复验 (补丁已回退).
- `ui/01-initial-right-panel.xml`, `02-on-drag.xml`, `05-via-gestures-off.xml`, `05b-via-gestures-restored.xml`, `06-off-drag.xml`, `17-via-normal-mode-window-via.xml`, `18-live-fix-centered-open.xml`, `19-live-fix-during-drag.xml`, `21-live-fix-final.xml`: 对应 `uiautomator` 树.
- `../sample/via-probe.html`, `../sample/probe-server.mjs`: 正常模式 `window.via` 探针页和临时静态服务脚本 (端口 8904, 已停).

## 11. 当前回退状态与检查

- `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md`: 已全部回退到基线 `9d3b918`, `git diff --stat` 为空.
- `docs/work/T-20261228-04/**`: 仅保留未跟踪的任务包, 报告, 探针与证据; `docs/work/T-20261228-03/**` 未改.
- 临时补丁期间的检查记录 (历史): `node test/subtitlepos.mjs` -> 82 passed / 0 failed; `node test/playmodes.mjs` -> 334 passed / 0 failed; `fwlint` 907 文件零全角; `bomlint` 890 文件无 BOM; `runall --only=doc` 6/6; `git diff --check` 通过. 这些结果对应临时补丁, 不代表当前工作区已含修复.
- 回退后模拟器复验: 重新加载 8787 页面; 字幕菜单节点恢复右侧 `x=2117..2712` (内置字幕/外挂字幕标题), 与初始现场一致; 音量 `11/15`.

## 12. Via 官方 GitHub 核查 (2026-12-28)

详见 `evidence/via-github-research.md`.

- `[网络]` `tuyafeng/Via` 仓库描述为 `Via is a simple browser, and this repository is set for localization.`; 完整 git tree 仅包含 README 多语言文件与 `app/src/main/res/values*/strings.xml`; 无 Java/Kotlin/AndroidManifest/build 等客户端源码, 只有 `master` 一个分支, 作者其他仓库也无 Via 客户端源码.
- `[网络]` GitHub 资源字符串只有全局 `enable_video_player_gestures` (`Enable video player gestures` / `启用视频播放器手势`) 及 `video_gesture_*` 手势名称标签; 未找到关闭/隐藏音量手势覆盖层或单项手势开关的文案.
- `[网络]` Issues 中 #1177 请求增加音量/亮度/快进; #1088/#1268 报告 Via 原生音量亮度/全屏手势不工作; #912 列出全屏视频手势/旋转等问题; #896 维护者回复亮度与系统 API 相关. 未检索到网页侧盖住/关闭 Via 原生手势层的方案或维护者提供的接口; `媒体预览`/`隐藏 控件`/`video controls overlay` 等搜索为 0 或仅无关结果.
- `[推断]` 从官方 GitHub 无法取得实现代码, 也没有网页侧覆盖手势层的公开代码或入口; 唯一公开相关入口仍是 Via 设置里的全局 `Enable video player gestures`. 网页侧可行方向只剩页面内避让 (候选原型, 已回退) 或不用 Via 原生全屏承载 (伪全屏/换浏览器等).

## 13. 甲方最终决定 (2026-12-28 16:55)

- 以上问题均属 Via 软件全屏承载兼容问题, 不关项目的事; 最有效的方法是关闭 Via 全屏手势; 项目按自身设计走, 不刻意礼让单一浏览器, 也不为其它浏览器可能在中间设置手势而改动.
- 因此不采用候选居中方案, 不保留任何 Via 专用页面分支; 产品代码, 测试, 当前架构契约保持基线 `9d3b918` 不变.
- Via 上的用户侧处理: 关闭 `Enable video player gestures` (`启用视频播放器手势`) 或使用 Android Chrome 等非 WebView 宿主. 决策记录见 `docs/decisions/D-20261228-01-via-fullscreen-compatibility.md`.
