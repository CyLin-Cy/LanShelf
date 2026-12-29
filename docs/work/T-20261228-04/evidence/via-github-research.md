# Via 官方 GitHub 核查 (2026-12-28)

## 1. 仓库与源码情况

- 仓库: https://github.com/tuyafeng/Via
- API 元数据: https://api.github.com/repos/tuyafeng/Via
  - `description`: `Via is a simple browser, and this repository is set for localization.`
  - `language`: null; `size`: 5535 KB; `default_branch`: `master`; `has_downloads`: false.
  - 分支 API `https://api.github.com/repos/tuyafeng/Via/branches`: 只有 `master` 一个分支 (`55ee89294c363ed0198ccafefaf8db41dc3afea6`).
- 完整树 `https://api.github.com/repos/tuyafeng/Via/git/trees/master?recursive=1`: `truncated=false`, 仅包含 `.gitignore`, 10 个 README 多语言文件, `app/src/main/res/values*/strings.xml` 各语言翻译文件; 没有 Java/Kotlin/AndroidManifest/build.gradle/smali 等任何 Android 实现代码.
- README (https://raw.githubusercontent.com/tuyafeng/Via/master/README.md): 只说明功能简介, APK 下载链接和如何参与本地化 (复制 values/strings.xml 到 values-<lang>/strings.xml 后提 PR); FAQ 只提到 Via 使用系统 Android WebView 渲染, 未说明开放源码.
- 作者 tuyafeng 的其他仓库 (`https://api.github.com/users/tuyafeng/repos?per_page=100&sort=updated`): Via, OrientationLock, via-homepage-cn, Watt 等, 未发现 Via Android 客户端源码仓库.

结论: `[网络]` Via 客户端闭源; GitHub 上的 `tuyafeng/Via` 只用于多语言字符串翻译. 无法从官方 GitHub 取得全屏播放器/手势层的实现代码.

## 2. 字符串资源里与视频手势有关的设置

来源: `app/src/main/res/values/strings.xml` 与 `values-zh-rCN/strings.xml`.

English:

```text
enable_video_player_gestures = Enable video player gestures
enable_video_player_gestures_description = Allow swipe to adjust video progress, screen brightness, device volume when playing video in full screen if possible
external_video_player = External video player
external_video_player_description = When selecting an external video player to play the video, use
video_gesture_settings = Video player gestures
video_gesture_seek = Swipe to seek
video_gesture_speed = Hold to speed up
video_gesture_volume = Adjust volume
video_gesture_brightness = Adjust brightness
hold_playback_speed = Playing at increased speed
```

中文 (引用时标点按仓库 ASCII 规范转写):

```text
enable_video_player_gestures = 启用视频播放器手势
enable_video_player_gestures_description = 如果可能, 在全屏播放视频时允许滑动屏幕以调整视频进度, 屏幕亮度, 设备音量
external_video_player = 外置视频播放器
external_video_player_description = 当选择外置播放器播放视频时, 使用
video_gesture_settings = 视频播放器手势
video_gesture_seek = 滑动快进快退
video_gesture_speed = 长按倍速
video_gesture_volume = 音量调节
video_gesture_brightness = 亮度调节
hold_playback_speed = 倍速播放中
```

其他 `hide`/`overlay`/`control` 相关键只找到 `auto_hide_toolbars` (自动隐藏操作栏), `hide_popup_window`, `hide` 等通用文案; 没有找到关闭/隐藏"视频播放器手势覆盖层/媒体预览/全屏按钮"的文案或独立开关; `video_gesture_*` 只是四个手势名称标签, 没有对应 `video_gesture_volume_enabled` 之类的单项开关键.

结论: `[网络]` + `[推断]` 官方资源里只存在全局启用/禁用视频手势的开关 (与模拟器 `Settings > General > Gestures > Enable video player gestures` 一致); 没有网页侧或设置项可只隐藏/覆盖音量手势层或全屏控制层. 因无源码, 不能从 GitHub 证明闭源 APK 内部不存在隐藏调试项; 但公开字符串和已测 APK 中均未发现此类入口.

## 3. GitHub Issues 检索

检索 API: `https://api.github.com/search/issues?q=repo:tuyafeng/Via+<关键词>&per_page=20&sort=updated`.

关键结果:

- #1177 `期望优化播放器功能` [open, 0 comments, 2022-08-20]
  https://github.com/tuyafeng/Via/issues/1177
  Body 请求增加: 1.画面左划右划快进快退 2.音量调节功能和亮度调节功能 3.投屏功能. 说明音量/亮度/快进是 Via 原生播放器手势能力, 并非网页 API.
- #1088 `Video player volume and brightness gestures are not working` [open, 0 comments, 2022-05-01]
  https://github.com/tuyafeng/Via/issues/1088
  用户报告升级后在多数站点 Via 的音量/亮度手势失效; 说明手势由 Via 宿主层判定.
- #1268 `Swipes do not work in full-screen mode` [open, 1 comment, 2023-01-25]
  https://github.com/tuyafeng/Via/issues/1268
  用户报告 YouTube 等站点全屏时 Via 手势无效, 评论确认仍存在; 讨论的是 Via 手势是否工作, 非关闭或覆盖方式.
- #912 `一些bug及功能建议` [open, 4 comments, 2021-08-13 创建, 2023-11-17 更新]
  https://github.com/tuyafeng/Via/issues/912
  长清单中包含 `部分视频网站全屏不出现视频手势, 如一下全屏iframe的播放器`, `全屏观看视频时调起应用不会有询问`, `竖屏视频的全屏导致反复旋转` 等 Via 原生全屏问题; 未出现网页侧禁用/隐藏宿主手势层的方案.
- #896 `视频全屏后亮度最大` [open, 2 comments, 2021-07-14]
  https://github.com/tuyafeng/Via/issues/896
  维护者回复 `看起来一加做了一些奇怪的改动导致系统的 API 异常了`; 用户建议增加记住上次亮度; 说明亮度由 Via 在宿主层调整, 未提供关闭亮度手势的选项.
- 关键词 `媒体预览` 搜索: total_count=0.
- 关键词 `隐藏 控件` / `全屏 控件 重叠` / `video controls overlay` / `hide video controls` 搜索: total_count=0.
- 关键词 `全屏 控件 重叠` / `overlay` 等仅返回无关 issue (如 #1883 地址栏伪造, #885 YouTube 广告, #1947 闪退).

结论: `[网络]` 在可检索到的 Via GitHub issues 中, 没有网页作者成功从 CSS/JS/用户脚本盖住或关闭 Via 原生全屏手势层的公开方案, 也没有维护者提供相关接口; 已有讨论都把这些手势视为 Via 宿主播放器功能 (要求添加或修复), 而不是网页可接管的 DOM 层.

## 4. 综合判断

- 从 Via 官方 GitHub 仓库无法取得实现代码, 也没有可用的公开开关/接口只关闭音量手势层; 唯一公开相关设置是全局 `Enable video player gestures`.
- 网页侧 CSS/JS 无法盖住 WebView 之上的宿主原生层; 此前模拟器实测的 `window.via` 只暴露 `addon/cmd/download/getInstalledAddonID/postMessage/record/toast`, 未见控制全屏手势层的文档或方法.
- 真正"盖住"该层只能由 Via 应用自身修改 (闭源), 或不用 Via 原生全屏承载 (如页面内伪全屏 / 换用 Chrome 等非 WebView 宿主); 第三方网页侧没有公开可行代码.
- 参考链接:
  - https://github.com/tuyafeng/Via
  - https://github.com/tuyafeng/Via/blob/master/README.md
  - https://github.com/tuyafeng/Via/blob/master/app/src/main/res/values/strings.xml
  - https://github.com/tuyafeng/Via/blob/master/app/src/main/res/values-zh-rCN/strings.xml
  - https://github.com/tuyafeng/Via/issues/1177
  - https://github.com/tuyafeng/Via/issues/1088
  - https://github.com/tuyafeng/Via/issues/1268
  - https://github.com/tuyafeng/Via/issues/912
  - https://github.com/tuyafeng/Via/issues/896
