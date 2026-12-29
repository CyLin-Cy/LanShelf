# 证据索引

目录: `docs/work/T-20261228-03/evidence/`

## 截图 (shots, PNG)

- `shots/00-lab.png`: Via 窗口态样板首页; 环境信息显示 UA, inner/outer, dpr, screen, visualViewport.
- `shots/01-base-entered.png`: 基线 `#viewer.requestFullscreen()` 进入后, 项目自建 UI 全屏.
- `shots/02-base-playing-hidden.png`: 基线自动隐藏后; 实际截到视频已结束状态(控制条保持).
- `shots/03-base-tap-500ms.png`: 基线结束/暂停态触摸 500ms; Via 原生标题与项目标题重叠, PiP 图标压住左翻页, 1.0X/Lock/Orientation 覆盖右侧.
- `shots/04-base-tap-2300ms.png`: 触摸后约 2.3s; Via 覆盖层已淡出, 回到项目 UI.
- `shots/05-base-after-back.png`: 基线按 Android 返回键退出全屏回样板页.
- `shots/06-pseudo-entered.png`: 候选 A 伪全屏进入约 1.4s; 仍在 Via WebView 内, Via 顶栏与底栏可见.
- `shots/07-pseudo-current.png`: 候选 A 视频结束后控制条保持可见; 无 Via 原生覆盖层.
- `shots/08-pseudo-ended-tap.png`: 候选 A 结束后再触摸画面; 无 Via 覆盖层 (哈希与 07 相同).
- `shots/09-pseudo-left-arrow.png`: 候选 A 点左侧翻页命中; 标题 2 / 3 test.mp4, toast 显示; 无 Via 覆盖层.
- `shots/10-pseudo-playing.png`: 候选 A 重播中控制条可见.
- `shots/11-pseudo-autohide.png`: 候选 A 播放中约 4s 自动隐藏控制条与顶栏/翻页.
- `shots/12-pseudo-tap-show.png`: 候选 A 自动隐藏后点画面, 控制条/顶栏/翻页重新显示; 无 Via 覆盖层.
- `shots/13-pseudo-seek.png`: 候选 A 进度条拖动后 0:08 / 0:12, 滑块移动.
- `shots/14-pseudo-after-back.png`: 候选 A 按 Android 返回键经 popstate 退出回样板页.
- `shots/15-pseudo-mute.png`: 候选 A 点静音按钮后的状态.
- `shots/16-pseudo-mode.png`: 候选 A 点静音与播放模式; 静音图标变为静音, 模式按钮变蓝激活态(播放模式=循环播放).
- `shots/17-pseudo-exit-button.png`: 候选 A 点底栏全屏按钮经 history.back + popstate 退出回样板页.
- `shots/18-pseudo-landscape.png`: 候选 A 强制转横屏后; Via 顶栏仍占位, 无 Via 原生覆盖层.
- `shots/19-native-entered.png`: 候选 B `video.requestFullscreen()` 进入后; 项目 chrome 隐藏, 视频全屏.
- `shots/20-native-tap-500ms.png`: 候选 B 触摸后; Via 原生覆盖层(1.0X/PiP/Lock/Orientation/标题)与 HTML5 原生控件同时出现, 无项目自建控件重叠.
- `shots/21-native-after-back.png`: 候选 B 按 Android 返回键退出回样板页.
- `shots/22-base-playing-tap.png`: 基线播放中触摸; 项目控件被轻点隐藏, Via 原生层单独出现并盖在画面上.
- `shots/via-settings-gestures.png`: Via Settings > General > Gestures 页; `Enable video player gestures` 初始开启.
- `shots/via-gestures-off-baseline-tap.png`: 关闭该开关后, 基线全屏触摸仍出现 Via 标题/倍速/画中画/锁屏/旋转覆盖层.
- `shots/23-chrome-lab.png`: Android Chrome 124 窗口态样板页与环境指标 (inner 362x670).
- `shots/24-chrome-base-entered.png`: Chrome 容器 requestFullscreen 进入后的全屏画面; 底部 Chrome 一次性全屏提示.
- `shots/25-chrome-base-idle.png`: Chrome 全屏提示消失后, 项目自建 UI 完整; 无 Via 原生媒体层.
- `shots/26-chrome-ended-tap.png`: Chrome 结束态轻点中心, 项目 UI 保持不变.
- `shots/27-chrome-left-arrow.png`: Chrome 全屏点左翻页成功, 标题 2 / 3 test.mp4 + toast.
- `shots/28-chrome-playing.png`: Chrome 全屏重播中.
- `shots/29-chrome-autohide.png`: Chrome 全屏播放自动隐藏项目 chrome 后.
- `shots/30-chrome-tap-show.png`: Chrome 全屏点画面唤回项目控件.
- `shots/31-chrome-seek.png`: Chrome 全屏进度拖动后 0:07 / 0:12.
- `shots/32-chrome-landscape.png`: Chrome 全屏旋转横屏, 项目 UI 重排; Chrome 一次性提示短暂出现.
- `shots/33-chrome-landscape-clean.png`: Chrome 横屏全屏提示消失后的项目自建 UI.
- `shots/34-chrome-after-back.png`: Chrome Android 返回键退出全屏回窗口态.

## UI 树 (ui, XML)

- `ui/00-lab.xml`: 窗口态 Via 原生 chrome 节点 (uiautomator 当时未展开 WebView DOM).
- `ui/03-base-overlay.xml`: 基线触摸时; 含项目自建按钮坐标与 Via 原生节点坐标.
- `ui/06-pseudo-entered.xml`: 候选 A 自动隐藏后; 无 Via 原生节点, WebView bounds 与页面日志可见.
- `ui/09-pseudo-controls.xml`: 候选 A 控制条可见; 项目按钮坐标齐全, 无 Via 原生节点.
- `ui/18-pseudo-landscape.xml`: 候选 A 横屏; WebView bounds [0,252][2780,1183], 无 Via 原生节点.
- `ui/19-native-entered.xml`: 候选 B 刚进入放置后的界面树快照.
- `ui/20-native-tap.xml`: 候选 B 触摸; Via 原生节点存在.
- `ui/22-base-playing-tap.xml`: 基线播放中触摸; 项目控件节点不在树中, Via 原生节点存在.
- `ui/via-settings-gestures-off.xml`: 关闭开关后的 Gestures 页 checkbox 状态 (true,false,false).
- `ui/via-settings-gestures-on-restored.xml`: 恢复后的 Gestures 页 checkbox 状态 (true,false,true).
- `ui/via-gestures-off-baseline-overlay.xml`: 关闭开关后进入基线全屏并触摸的 UI 树; 原生覆盖层节点仍在.
- `ui/24-chrome-base-entered.xml`: Chrome 刚进入容器全屏时; 含 `No internet connection` 条, 无 Via 原生标记.
- `ui/25-chrome-base-idle.xml`: Chrome 全屏 idle; WebView [0,74][1264,2780], 项目控件节点齐全, 无 Via 原生标记.
- `ui/27-chrome-left-arrow.xml`: Chrome 全屏左翻页后; 标题 2 / 3 test.mp4, 无 Via 原生标记.
- `ui/32-chrome-landscape.xml`: Chrome 横屏全屏; WebView [0,74][2780,1264], 无 Via 原生标记.

## 文本摘要

- `ui-checks.txt`: 各 XML 的 Via 原生节点标记检查与关键 bounds.
- `server-requests.log`: 临时静态服务请求日志摘要与 Via UA/页面 metrics.
