# Via 设置与自建控件方案网络调研 (T-20261228-03 追加, 2026-12-28)

## 1. 本地 Via 7.3.3 设置与 APK 检查

### 1.1 设置菜单实测

环境: OnePlus_Ace5 模拟器, Via 7.3.3 (mark.via, versionCode 20260823), 英文界面.

已展开的设置页:

- Settings 顶层: General, Customization, Privacy, Advanced, Scripts.
- General: Sync, User-agent, Clear data, Ad blocking, Site configuration, Password manager, Night mode, Reader mode, Toolbars settings, Customize menu, Customize context menu, Language, System, Homepage, Search settings, AI settings, Orientation, Download location, Download manager, External video player, Clear data on exit, Font, Gestures, Import/export bookmarks, Import data, Export data.
- Advanced: Save data, Show sniffer button automatically, Enable webpage debugging, Disable predictive back gesture, Disable Custom Tabs, Disable safe browsing, Ignore SSL certificate warnings.
- General > Gestures:
  - Back/Forward gesture
  - Use volume keys to scroll
  - Enable video player gestures
    Description: Allow swipe to adjust video progress, screen brightness, device volume when playing video in full screen if possible
  - Keyboard shortcuts

### 1.2 Enable video player gestures 开关对照实验

- 初始状态: `Enable video player gestures` = ON (`checked=true`).
- 临时关闭后复核该页 checkbox: Back/Forward gesture=true, Use volume keys=false, Enable video player gestures=false.
- 在关闭状态下打开样板页, 进入 Baseline `#viewer.requestFullscreen()`, 触摸画面后抓取 UI XML:
  - `Playback speed` / `1.0X`: 存在
  - `Picture in picture`: 存在
  - `Lock`: 存在
  - `Orientation`: 存在
  - Via 页面标题: 存在
- 截图 `shots/via-gestures-off-baseline-tap.png` 仍可见 Via 标题与项目标题重叠, 左侧 PiP 图标, 右侧 1.0X/Lock/Orientation 覆盖.
- 结论: 关闭 `Enable video player gestures` 只关闭 Via 的滑动调进度/亮度/音量手势, 不会移除全屏媒体覆盖层. `[实测]`
- 测试后已将开关恢复 ON (checkbox 复核: true,false,true). `[实测]`

### 1.3 APK 字符串检查

- 从模拟器拉取 `mark.via` base.apk (2628334 字节), 用 SDK build-tools 36.0.0 的 `aapt2 dump strings` 导出资源字符串并检索.
- 资源字符串中与设置相关的只有:
  - `Enable video player gestures` / `Allow swipe to adjust video progress, screen brightness, device volume when playing video in full screen if possible` (resource 0x7f100139 string/hq, 0x7f10013a string/hr)
  - `External video player` / `When selecting an external video player to play the video, use` (0x7f10015b string/in, 0x7f10015c string/io)
- 这些是 `Playback speed`, `Picture in picture`, `Lock`, `Orientation`, `Any` 等覆盖层标签, 不是开关.
- 未发现 `Disable media preview` / 关闭视频全屏层 / 关闭画中画 等设置字符串.
- 结论: Via 7.3.3 没有面向用户的"关闭媒体预览/全屏媒体覆盖层"开关; `External video player` 只是选择外置播放器, 不是关闭内置覆盖层. `[实测]`
- 注意: 本次仅检查了资源字符串和已展开的设置页; 未对闭源 APK 做完整控制流还原, 因此"没有隐藏调试开关"只能标为 `[推断]`.

### 1.4 能否用网页代码"盖住"Via 层

- Via 原生节点的类为 `android.widget.FrameLayout` / `TextView` / `ImageView`, 位于 `android.webkit.WebView` 之上; 页面 CSS 的 z-index / position / opacity / display / pointer-events 只作用于 WebView DOM, 无法绘制或遮挡宿主窗口的 View. `[实测]` + `[读码]`
- `controls=false` 只影响 HTML5 `<video>` 的原生控件; Via 的覆盖层是宿主自己的窗口, 不受其控制. `[实测]` + `[读码]`
- Via 脚本 / 自定义 CSS 仍只运行在 WebView 页面内, 无法修改原生 View. `[推断]`
- `navigator.userAgentData` 等浏览器 API 不提供关闭宿主 UI 的能力. `[读码]`
- 因此网页侧只有两条路: 不调用 `requestFullscreen()` (伪全屏 A), 或让 Via 按原生全屏处理 (原生回退 B). 若要在保留真全屏的同时去掉 Via 覆盖层, 只能由 Via 自身修改 (版本更新/设置/改包) 或 Android 系统级悬浮层, 不是网页代码能做到的. `[推断]`

## 2. 网络检索结果: 别人怎么处理自建控件与浏览器/WebView 原生全屏 UI 的冲突

### 2.1 根因的公开说明

- StackOverflow "Playing HTML5 video on fullscreen in android webview":
  https://stackoverflow.com/questions/15768837/playing-html5-video-on-fullscreen-in-android-webview
  高票回答 (VideoEnabledWebChromeClient) 说明: Android WebView 全屏时由宿主 App 的 `WebChromeClient.onShowCustomView()` / `onHideCustomView()` 接收并添加自定义全屏视图; 宿主可以选择如何展示, 这也解释了 Via 的"媒体预览"层是 Via 自己加的, 网页无法控制. `[网络]`
- GitHub 上有大量 WebView 宿主 App 的同类 PR/issue (如 nsgo #5707, superdash #109, Materialbook #1): 当宿主不实现 onShowCustomView 时 fullscreen 不可用; 实现后宿主控制全屏 View. 这些是"宿主 App 自己写", 不是网页方案. `[网络]`

### 2.2 常见处理方式 (开源播放器/项目)

1. **接受平台原生控件/原生全屏, 在移动端回退**
   - Video.js 提供 `nativeControlsForTouch` 选项; 其源码摘录 (issue #7830) 显示触屏且该选项为 true 时保留 `<video controls>`, 否则删除 controls 属性. Issue #7548 也描述了在 Android 上开启该选项后使用 "Native Android Video Player" 的行为.
     https://github.com/videojs/video.js/issues/7830
     https://github.com/videojs/video.js/issues/7548
   - Video.js #975 (Mobile support issues and some solutions) 记录了多个移动浏览器的自建控件/全屏问题, 并指出 Safari 全屏时使用原生控件, Opera 返回全屏后原生控件重新出现; 作者的做法是针对平台修改全屏/点击逻辑, 而不是隐藏浏览器原生层.
     https://github.com/videojs/video.js/issues/975
   - Plyr 提供 `fullscreen: { iosNative: true }` 走 iOS 原生全屏; issue #1945 询问 Android 是否有类似 iosNative 的默认系统播放器, 维护讨论没有给出关闭 Android 原生 UI 的页面 API.
     https://github.com/sampotts/plyr/issues/1945
     https://github.com/sampotts/plyr/issues/1406
   - 结论: 许多库遇到原生全屏路径时选择"使用原生控件"或"接受浏览器控制", 而不是试图盖住浏览器 UI. `[网络]`

2. **页面内全屏 / Web Fullscreen / CSS Fullscreen (伪全屏): 保留自建控件, 接受浏览器栏占位**
   - xgplayer 有 `cssFullscreen` 配置/API, 与浏览器原生 fullscreen 区分; issue #1820 标题就是 "cssfullscreen 时控制栏", issue #1911 配置中出现 `cssFullscreen: true`, PR #2003 还列出 `CSSFULLSCREEN_TIPS` 文案. 这与我们候选 A 的思路一致: 不用 Fullscreen API, 在页面/CSS 内铺满, 保留自建控制栏.
     https://github.com/bytedance/xgplayer/issues/1820
     https://github.com/bytedance/xgplayer/issues/1911
     https://github.com/bytedance/xgplayer/issues/2003
   - DPlayer 也区分 "Web Fullscreen": DPlayer PR #697 ("Fix Web Fullscreen layout error..."), PR #395 ("Added webfullscreen event"), PR #149 ("hide scrollbars after web-fullscreen") 都表明 DPlayer 用 CSS 页面内全屏作为独立模式. 这种模式无法隐藏宿主浏览器工具栏, 但能让自建控件留在页面上.
     https://github.com/DIYgod/DPlayer/pull/697
     https://github.com/DIYgod/DPlayer/pull/395
     https://github.com/DIYgod/DPlayer/pull/149
   - 结论: "页面内全屏"是开源播放器里已有的通用方案, 但它是另一套模式, 不解决"既要真全屏满屏又要自建控件"的矛盾. 与我们实测的候选 A 表现一致. `[网络]` + `[实测]`

3. **webkitEnterFullscreen / 原生视频全屏**
   - 在 iOS/部分移动浏览器上, 调 `video.webkitEnterFullscreen()` 或走原生全屏会切到系统/浏览器播放器; Plyr 的 iosNative 和 Video.js 的移动端问题都说明这会交出控制权给平台, 自定义控件/字幕可能不再生效, 需要同步字幕等额外工作 (Plyr PR #2888).
     https://github.com/sampotts/plyr/issues/2888
   - 即候选 B 的模式; 无法在原生全屏中保留自建层. `[网络]` + `[实测]`

4. **宿主 App 自绘全屏 UI 或修改 Via 本身**
   - 只有 WebView 宿主 App (如 Via, 内置浏览器 App) 能在 `onShowCustomView` 里决定不显示自己的控制层; 普通网站无权修改. 若使用自己的 Android WebView App, 可以实现干净的全屏 View; 但对 Via 无效. `[网络]`
   - Via 官方 FAQ 未提及关闭媒体预览/全屏覆盖层的设置: https://viayoo.com/zh-cn/docs/via-for-android-faq.html
   - Via 的 GitHub issue 中能检索到用户报告全屏视频播放/手势/旋转/UI 问题 (#1953, #1269, #1553 等), 说明这是 Via 自身原生全屏功能的一部分; 本次未检索到网页作者成功用 CSS/JS 隐藏 Via 原生层的案例. `[网络]`

### 2.3 综合判断

- 本次检索没有发现任何公开的网页侧 CSS/JS 技巧可以从第三方网站内部移除 Via 的"媒体预览"原生层. 公开可复现的解决方案就是: (a) 原生控件/原生全屏, 或 (b) 页面内 CSS/Web fullscreen. `[网络]` + `[推断]`
- 如果要"Via 真全屏 + 满屏面积 + 自建控件", 在 Via 7.3.3 上目前无解; 需更换浏览器 (例如路径不同的 Android Chrome, 尚未在真机/模拟器全屏实测) 或等待/修改 Via 客户端. `[推断]`
- 对 LanShelf 而言, 候选 A/B 都已实测: A 保自建 UI 但损失约 26% 线性尺寸, B 保满屏但丢自建 UI. 若两者都不满意, 继续在 LanShelf 页面代码上投入很可能收益有限; 建议先在 Android Chrome 上做一次真实全屏对照, 或接受在 Via 上使用原生控件/换浏览器. `[推断]`
