# T-20261228-03 报告

任务编号: T-20261228-03
任务名称: Via 全屏兼容独立样板与模拟器实测
基线提交: 9d3b918 (HEAD, 工作区干净)
报告人: lead
日期: 2026-12-28

## 1. 结论摘要

- 已按约定完成独立样板并在 `OnePlus_Ace5` 模拟器的 Via 7.3.3 上完成三模式实测; 未修改任何正式产品代码, 测试, 当前契约或服务配置. `[实测]`
- 基线复现成立: `#viewer.requestFullscreen()` 全屏后触摸画面或控件, Via 原生 `Playback speed/Picture in picture/Lock/Orientation/1.0X` 与页面标题覆层叠在项目自建控件上并抢触摸. `[实测]`
- 候选 A 伪全屏功能上可行: `.vfs-pseudo` 不调用 `requestFullscreen()`, 在播放/暂停/结束/触摸/拖动进度/静音/播放模式/翻页/退出各状态均未出现 Via 原生节点; 自建控件, 字幕层级与触摸都正常; Android 返回键经 `popstate` 退出伪全屏回窗口态; 系统旋转到横屏后布局可重排. `[实测]`
- 候选 A 的代价明确: 伪全屏只铺满 WebView 内容区, Via 顶栏与底栏, 系统状态栏/手势栏仍占位. 竖屏 WebView CSS 视口 362x651; 横屏 WebView 795x266, 而基线真全屏是 795x362. 16:9 内容在横屏伪全屏为 473x266 CSS, 基线真全屏为 644x362 CSS, 线性约 73.5%, 面积约 54%. `[实测]`
- 关键新发现: Via 7.3.3 的 UA 与 Android Chrome 完全同形 (无 `Via/`, 无 `Version/4.0`, 无 `; wv)`), `navigator.userAgentData` 为 `none`. 之前设想的 UA 标记自动门控在本机 Via 上不能命中; 若正式采用候选 A 或 B, 需要显式用户设置/一次性提示或其他已验证的识别方式, 不能只靠 UA 字符串. `[实测]`
- 候选 B (隐藏项目自建 chrome + 原生 `<video controls>` + `video.requestFullscreen()`) 仍会出现 Via 原生覆盖层(Playback speed/Picture in picture/Lock/Orientation/1.0X 与 Via 标题), 只是没有项目自建控件与之重叠; 它会丢失自建控制条, 字幕定位, 播放模式, 自绘翻页等体验. 仅作 A 不可接受时的退路对照. `[实测]`

## 2. 环境与基线

- 仓库: `E:\LanShelf`, 分支 `main`, HEAD `9d3b918`, 起始 `git status` 干净. `[实测]`
- 设备: `OnePlus_Ace5` (Android 15, SDK 35, 1264x2780, density 560, DPR 3.5), Via 7.3.3 (`mark.via`, versionCode 20260823). `[实测]`
- 访问: 独立样板经宿主机局域网 IP `http://192.168.0.150:8903/` 在 Via 打开; 临时 Node 静态服务只监听 8903, 不接入正式 8787, 不经过 LanShelf 登录墙, 未新增或修改测试账号. `[实测]`
- 视频夹具: `sample/test.mp4`, 640x360 H.264 baseline + AAC, 12 秒, 805825 字节, 由本机 ffmpeg 9.0.2 的 testsrc2/sine 生成. `[实测]`
- Via 页面指标 (sample 首页): UA `Mozilla/5.0 (Linux; Android 15; sdk_gphone64_x86_64 Build/AE3A.240806.036) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.219 Mobile Safari/537.36`; `navigator.userAgentData` 不存在 (`uad:none`); inner 362x651; outer 362x651; dpr 3.5; screen 362x795; visualViewport 362x651 offsetTop 0; 初始 `fs:null`. 见 `evidence/shots/00-lab.png`, `evidence/server-requests.log`. `[实测]`

## 3. 样板说明

位置: `docs/work/T-20261228-03/sample/`

- `via-fs-proto.html`: 单文件独立样板. 内联 CSS 从 `public/app.css` 选取并复刻相关规则: `.vfs-pseudo`, 全屏舞台, `#viewer::before/::after` 渐变, `.ov-top`, `.nav`, `.vctl`, `.vsub-layer`, `.vsub-block`, 移动端 <=720px 媒体查询; 含真实 `<video>` 与 12 秒测试视频.
- `serve.mjs`: 临时静态服务 (默认 0.0.0.0:8903), 支持 Range 206, GET/HEAD, 只暴露 `.html` 与 `.mp4`, 请求日志打印 UA.
- `test.mp4`: 生成测试视频; 不含外部版权素材.
- 三种模式按钮:
  1. `Baseline`: 恢复项目自建 UI 后直接对 `#viewer` 调 `requestFullscreen()`.
  2. `Candidate A`: 直接加 `.vfs-pseudo`, 走伪全屏, 不调用 `requestFullscreen()`; 用 `history.pushState` 压一条历史状态并在 `popstate` 退出, 模拟正式实现需要补的返回键处理.
  3. `Candidate B`: 隐藏项目自建 chrome, 设 `v.controls=true`, 调 `video.requestFullscreen()`; 简化对照, 不等同于正式项目完整 native 模式.

样板按钮/状态观测点: 点击视频切换整层 chrome; 播放中 3 秒自动隐藏; 暂停/结束保持显示; 左/右翻页会改标题 `N / 3 test.mp4` 并显示短 toast; 进度条支持 Pointer 拖动; 静音/播放模式有可见状态变化; 底栏全屏按钮退出. 环境信息与运行日志显示在样板首页, 退出后可回读.

说明: 该样板只验证全屏承载与触摸/布局, 未复刻正式项目的完整播放列表, 字幕解析, 音轨菜单, 转封装流程, 设置页与返回栈; 正式实现仍需按正式代码路径补测试. `[推断]`

## 4. 实测结果

### 4.1 基线: `#viewer.requestFullscreen()`

- 进入: JS 日志 `requestFullscreen resolved`, `fullscreenchange fs=viewer mode=base`; 屏幕转横屏 2780x1264, WebView CSS 视口 795x362, `layout stage=795x362 content=644x362 font=18.1`. 见 `evidence/shots/01-base-entered.png`, `evidence/ui/06-pseudo-entered.xml` 内嵌的页面运行日志 (日志跨模式保留). `[实测]`
- 自动隐藏/结束: 播放中约 3 秒整层隐藏(`chrome hidden`), 12 秒 `video ended` 后控制条保持可见; `02-base-playing-hidden.png` 实际截在结束状态, `04-base-tap-2300ms.png` 与 02 字节一致. `[实测]`
- 结束/暂停态触摸: 轻点中心后约 500ms 截图 `03-base-tap-500ms.png`: 左上角 `Via fullscreen prototype` 与项目标题 `3 / 3 test.mp4` 重叠糊成一片; 左侧 Via `Picture in picture` 图标位于项目 `<` 翻页按钮内部; 右侧出现 Via `1.0X`, `Lock`, `Orientation` 并覆盖项目 `>` 区域; 项目底栏与字幕仍在下方正常绘制. 约 2.3s 后 `04` 显示 Via 层已淡出, 只剩项目 UI. `[实测]`
- 播放中触摸: `22-base-playing-tap.png` 显示项目顶层 chrome 已被轻点隐藏, 但 Via 原生层单独出现(标题, `Picture in picture`, `1.0X`, `Lock`, `Orientation`); 同一触摸两套状态不同步. `[实测]`
- UI 树坐标 (来自 `03-base-overlay.xml`, 物理像素, 横屏 2780x1264): `[实测]`

```text
项目标题     [56,56][2184,129]      Via 标题(原生 TextView) [0,0][2584,178]      -> 重叠
项目上一部   [56,497][238,773]      Via Picture in picture   [56,562][196,702]    -> 完全落入按钮内
项目下一部   [2544,497][2730,773]   Via Lock                 [2584,562][2724,702]  -> 完全落入按钮内
                                   Via Orientation          [2584,758][2724,898]  -> 压住按钮下半
                                   Via Playback speed       [2584,366][2724,506]  -> 压住按钮上缘
项目底栏     重播 [49,1127][164,1242], 静音 [2061,1127][2177,1242],
             播放模式 [2201,1127][2597,1242], 全屏 [2621,1127][2737,1242]
```

- Android 返回键: 按键后全屏退出回样板窗口态并转回竖屏; `05-base-after-back.png` 显示样板首页; JS 日志 `fullscreenchange fs=null mode=base`, `exit mode=base reason=fs-exit`. `[实测]`
- UI 树标记: `03-base-overlay.xml` 与 `22-base-playing-tap.xml` 均含 Via 原生节点 `Playback speed`, `Picture in picture`, `Lock`, `Orientation`, `1.0X`; 见 `evidence/ui-checks.txt`. `[实测]`
- 注: 本次 `uiautomator` 原始 XML 未出现字面 `媒体预览` 或 `android.app.Dialog` 类名(与上一轮只读排查观察到的 Dialog 标题记录不同); 本任务的冲突判定以 Via 原生节点坐标, 截图重叠与触摸结果为证据, 不依赖该字符串. `[实测]`

### 4.2 候选 A: `.vfs-pseudo` 伪全屏

**进入与页面内表现**

- 点击 Candidate A 后日志 `open mode=pseudo controls=false fsApi=true`, 随后 `pseudo entered: no requestFullscreen called`; 无全屏 Promise/`fullscreenchange` 日志; 页面仍为窗口态 WebView. `[实测]` 对应实现为直接加 `.vfs-pseudo`, 未调用 `requestFullscreen()` `[读码]`.
- 竖屏伪全屏 (`06-pseudo-entered.png`, `07-pseudo-current.png`): Via 顶部标题栏(搜索图标 + `Via fullscreen prototype` + 刷新)仍占据 y 84..252 左右, Via 底部工具栏(返回/前进/主页/标签/菜单)仍占据 y 2528..2696; WebView bounds `[0,252][1264,2531]` (UI 树 06; 有的 dump 为 2528), CSS 视口 362x651; 系统状态栏(时间/信号/电池)仍可见. 项目 `.vfs-pseudo` 内铺满整个 WebView 区域: 自建顶栏从 y~301 起, 自建底栏在 WebView 底部, 字幕层在内容区底部. `[实测]`
- 视频为 16:9; 竖屏下内容矩形 `content=362x204` CSS (日志), 居中上下大片黑边; 字幕位于视频画面内底边上方 6px (`[192,1648][1074,1729]` UI bounds), 未被 Via 层覆盖. `[实测]`
- 伪全屏全过程 UI 树检查 (`06`, `09`, `18`): `Playback speed`, `Picture in picture`, `Lock`, `Orientation`, `1.0X` 全部不存在; 对照基线/候选 B 的 XML 为存在. 截图 `06`-`18` 也未出现 Via 原生覆盖层或标题重叠. `[实测]`

**触摸与自建控件**

- 播放: 结束态点重播(播放按钮)开始播放; 控制条显示; 约 3 秒后自动隐藏整层 (`11-pseudo-autohide.png`, 视频 4.25s 时只剩画面与字幕); 日志 `chrome hidden (auto/play tap)`. `[实测]`
- 唤回: 自动隐藏后点画面中心, 控制条/顶栏/翻页重新出现 (`12-pseudo-tap-show.png`, 时间 0:05); 日志 `stage tap hidden=true paused=false ended=false`; 无 Via 覆盖层, 无触摸被抢. `[实测]`
- 结束态触摸: 视频 12s 结束后控制条保持可见; 点中心后截图 `08` 与 `07` 字节一致 (状态未变), 无 Via 层. `[实测]`
- 翻页: 结束态点左侧翻页条 (x 0..119 物理范围属于项目按钮), 标题从 `3 / 3 test.mp4` 变为 `2 / 3 test.mp4`, 顶部 toast 显示 `项目左翻页命中 -> 上一部` (`09-pseudo-left-arrow.png`); 未触发画中画或 Via 触摸接管, 与基线左箭头被 PiP 图标覆盖形成对照. `[实测]`
- 进度拖动: 播放中从 x=400 拖到 x=900 (y=2273, 约 500ms); 日志 `seek down 0:03`, `seek up 0:08`; `13-pseudo-seek.png` 显示 `0:08 / 0:12`, 滑块移至约 68%, 视频继续播放. `[实测]`
- 静音与播放模式: 点底栏静音 (`mute=true`) 后图标变为静音态; 点播放模式 (`play-mode=循环播放`) 后模式按钮变蓝激活胶囊; `16-pseudo-mode.png` 同屏可见. `[实测]`
- 底栏全屏按钮退出: 点击后日志 `exit request -> history.back()`, `popstate mode=pseudo state=null`, `exit mode=pseudo reason=popstate`; `17-pseudo-exit-button.png` 显示回到样板首页, 伪全屏关闭, 视频暂停并复位. `[实测]`
- Android 返回键: 伪全屏中按 `keyevent 4`, 1.1s 后截图 `14-pseudo-after-back.png` 回到样板首页; 内嵌日志 `popstate mode=pseudo state=null`, `exit mode=pseudo reason=popstate`. 未直接退出页面/播放器. `[实测]`

**旋转与实际可用面积**

- 设备原始旋转设置: `accelerometer_rotation=1`, `user_rotation=0`. 测试中临时改为 `accelerometer_rotation=0, user_rotation=1` 强制横屏, 完成后已还原为 `1/0` (`settings get` 复查). `[实测]`
- 横屏伪全屏 (`18-pseudo-landscape.png`): 屏幕 2780x1264; Via 顶部工具栏仍显示(搜索/标题/刷新/返回/前进/主页/标签/菜单), 占 y 84..252; WebView bounds `[0,252][2780,1183]`; 系统手势栏在底部 y 1183..1264; CSS 视口 795x266; JS 日志 `orientationchange landscape-primary`, `layout stage=795x266 content=473x266 font=13.3`. `[实测]`
- 对比基线真全屏得同一 16:9 视频: 基线 WebView 795x362, 内容 644x362; 伪全屏横屏 WebView 795x266, 内容 473x266. 伪全屏的可用高度为基线的 266/362=73.5%, 内容宽度为 644 的 73.4%; 面积约 54%. 竖屏下 16:9 内容仅 362x204 CSS, 黑边明显. `[实测]`
- 伪全屏可以跟随系统旋转重排横屏, 但不会主动强制横屏(本样板未尝试 Screen Orientation lock); 横屏时 Via 顶栏仍在, 因此不是真正满屏. `[实测]` + `[推断]` (不主动强制横屏)

### 4.3 候选 B: 原生 `<video controls>` 回退对照

- 入口为样板按钮 (隐藏自建 chrome, `v.controls=true`, `v.requestFullscreen()`); 进入后屏幕横屏 2780x1264, 视频全屏, 约 2 秒后原生控件自动隐藏 (`19-native-entered.png`). `[实测]`
- 轻点画面后 `20-native-tap-500ms.png`: 底部显示 HTML5 原生视频控件(时间, 进度条, 播放/暂停, 静音, 全屏, 更多)与中央播放/暂停指示; 同时 Via 原生覆盖层再次出现: 标题 `Via fullscreen prototype` (y0..168), `Playback speed / 1.0X`, `Picture in picture`, `Lock`, `Orientation`; `20-native-tap.xml` 中这几个原生节点全部存在. 没有项目自建顶栏/底栏/翻页条与之重叠. `[实测]`
- 返回键可退出回样板首页 (`21-native-after-back.png`). `[实测]`
- 结论: 方案 B 仍无法去掉 Via 原生覆盖层, 只是把"两套控件叠加"变成"单套浏览器原生播放器 + Via 快捷层"; 正式项目若在 Via 走 native, 会失去自建控制条, 字幕后处理, 播放模式, 自绘翻页/手势等能力. `[实测]` + `[读码/推断]`

## 5. 设计含义与建议

1. **候选 A 在功能与触摸层面通过, 但显示面积损失明显.** 若"保留自建控件与字幕体验, 能正常播/点/拖/翻页/返回"是优先目标, 候选 A 可行; 但用户需要接受 Via 顶/底栏与系统栏保留, 横屏内容高度约为真全屏的 73.5%, 竖屏 16:9 视频上下大片黑边. `[实测]`
2. **候选 B 不是"屏蔽 Via 层", 只是回避项目控件重叠.** 若"满屏面积优先, 原生控件可接受"是优先目标, 可考虑 Via 上回退 native; 否则不建议为 Via 整体切 native. `[实测]`
3. **UA 自动判定不可用.** Via 7.3.3 的 UA 是纯 Chrome/124 形态, 无 `Via/`, `Version/4.0`, `; wv)`; `navigator.userAgentData` 也不存在. 之前讨论的 `preferPseudoFs()` UA 规则在本机 Via 上会返回 false; 因此正式实现不能只靠 UA 自动切入伪全屏, 需要:
   - 显式用户设置/选项, 如"兼容全屏 (Via/WebView)"或"全屏方式: 浏览器全屏 / 页面内伪全屏";
   - 或经单独验证的可信判别方式; 目前看 `userAgentData` 缺失只能作为弱线索(Android 旧 Chrome 也可能缺失), 不宜单独决定;
   - 或由用户一次性手动选择并记住.
   `[实测]` + `[推断]`
4. **返回键处理需与正式项目返回栈整合.** 样板用 `history.pushState` + `popstate` 可以做到返回键先退出伪全屏, 但正式项目有自己的 hash/history/popstate 守卫, 不能直接照搬样板; 需要专门设计与回归. `[实测]` + `[读码/推断]`
5. **推荐下一步**: 由用户依据观感在两条路线中选一条:
   - 保留自建控件 -> 正式实现"显式兼容全屏"伪全屏模式, 并补正式返回栈/手势/字幕/无原生层回归;
   - 接受原生控件 -> 正式实现 Via 可选的 native 回退, 并明确功能降级.
   两条路线都需要显式入口/设置, 不建议按 UA 黑箱自动切换.

## 6. 残差与未验证

- 本轮只验证独立样板, 未验证正式 `public/index.html` 的完整播放器; 正式代码未改. `[实测]`
- 只在 `OnePlus_Ace5` 模拟器 Via 7.3.3 (Android WebView/Chromium 124) 实测; 真机 Via, Android Chrome 真机/模拟器, 其他 WebView 壳浏览器未测. `[推断]`
- 未测真机刘海/挖孔 safe-area; 模拟器无刘海. 伪全屏中 `env(safe-area-inset-*)` 的实际值未单独测量. `[推断]`
- 未测水平滑动手势 seek, 双击, 长按等正式手势; 样板只测触屏点击/翻页/进度拖动/按钮. `[推断]`
- 未测真实外挂字幕(VTT), 多行字幕, 字幕字号/位置偏好; 样板使用静态字幕 DOM 验证层级与位置. `[推断]`
- 未测系统自动旋转开启时实际物理旋转(通过设置 `user_rotation=1` 强制), 未测 Screen Orientation API lock; 结果说明布局可跟随 orientationchange 重排. `[推断]`
- 未测 4K/高码率, HEVC, 音频输出; 测试视频为 640x360 H.264/AAC. `[推断]`
- 未测试多种 Via 版本; 版本差异未知. `[推断]`
- 本轮未运行完整 `node test/runall.mjs --iso` (未改产品代码/测试); 只运行静态门禁与文档检查. `[实测]`

## 7. 静态检查与清理

- `node test/fwlint.mjs`: 通过 (900 文件, 零全角). `[实测]`
- `node test/bomlint.mjs`: 通过 (883 文件, 无 BOM). `[实测]`
- `node test/runall.mjs --only=doc`: 6/6 通过 (总耗时 4.6s). `[实测]`
- 新增文本文件二进制检查: 全部 UTF-8 无 BOM + LF, 零行尾空白; `git diff --check` exit 0. `[实测]`
- 临时 8903 静态服务已停止 (端口无监听); `OnePlus_Ace5` 模拟器已关闭 (adb 无设备, emulator/qemu 进程 0); 设备旋转设置已还原 `accelerometer_rotation=1, user_rotation=0`; 未创建账号/凭据, 未改正式 8787 服务/配置; `git status` 只新增 `docs/work/T-20261228-03/`; 未 commit/push. `[实测]`

## 8. 产物清单

- 任务包: `docs/work/T-20261228-03/brief.md`, `status.md`, `report.md`
- 样板: `docs/work/T-20261228-03/sample/via-fs-proto.html`, `serve.mjs`, `test.mp4`
- 证据: `docs/work/T-20261228-03/evidence/README.md`, `ui-checks.txt`, `server-requests.log`, `via-settings-and-web-research.md`, `shots/` 37 张 PNG, `ui/` 15 份 XML
- 正式仓库其余文件零改动 (待收尾 `git status` 确认).

## 9. 追加调研: Via 设置开关与网络案例 (2026-12-28 下午)

详见 `evidence/via-settings-and-web-research.md`.

- APK 资源字符串检查: Via 7.3.3 仅有 `Enable video player gestures` 与 `External video player` 两个与视频相关的设置文案; 未发现关闭媒体预览/全屏覆盖层/画中画的开关. `[实测]`
- 设置实测: `Settings > General > Gestures > Enable video player gestures` 关闭后, Baseline 全屏触摸仍出现 Via 的 Playback speed / Picture in picture / Lock / Orientation / 1.0X 覆盖层; 现已恢复开启. 该开关只控制滑动调进度/亮度/音量手势. `[实测]`
- 网页侧无法遮挡 Via 原生层; 常见公开方案为页面内 CSS Fullscreen (xgplayer `cssFullscreen`, DPlayer Web Fullscreen) 或移动端回退原生控件 (Video.js `nativeControlsForTouch`, Plyr `iosNative`). 未检索到从第三方页面隐藏 Via 原生覆盖层的网页侧方案. `[网络]`

## 10. 追加对照: 同机 Android Chrome 124 (2026-12-28 下午)

- 环境: 同一 `OnePlus_Ace5` 模拟器, Android Chrome 124.0.6367.219. 首次启动跳过账号登录, 打开同一独立样板 URL `http://192.168.0.150:8903/`. `[实测]`
- Chrome 窗口态页面指标: UA `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36`; uad none; inner 362x670; outer 362x670; screen 362x795; dpr 3.5; vv 362x670. 见 `shots/23-chrome-lab.png`. Chrome 窗口 WebView 比 Via 窗口高 19 CSS px (670 vs 651). `[实测]`
- Baseline 进入: 点 `#viewer.requestFullscreen()` 后成功进入 Chrome 沉浸全屏, 初始保持竖屏 1264x2780; 项目自建顶栏/翻页/字幕/底栏全部正常显示. `24-chrome-base-entered.png`, `25-chrome-base-idle.png`; UI 树 `24`/`25` 中 Via 的 `Playback speed`, `Picture in picture`, `Lock`, `Orientation`, `1.0X` 全部不存在. `[实测]`
- Chrome 初次进入全屏时底部出现一条系统/浏览器一次性提示 `Drag from top and touch the back button to exit full screen.`, 会临时遮住底栏数秒; 约 4 秒后自动消失, 此后底栏完全可用. 该提示在横屏切换时又短暂出现一次, 同样自动消失. 它不是 Via 式常驻媒体覆盖层. `[实测]`
- Chrome 环境特有: 因为模拟器无外网连接, 页面顶部一直有 Chrome 的 `No internet connection` 提示条 (物理 74px, 约 21 CSS px); 它不属于媒体控件, 但使全屏 WebView bounds 为 `[0,74][1264,2780]` (竖屏) / `[0,74][2780,1264]` (横屏). 真实联网设备预计不出现该条, 但本轮未联网复核. `[实测]` + `[推断]`
- 触摸与控件:
  - 结束态轻点中心 `26-chrome-ended-tap.png` 与 `25` 画面一致 (保持控制条); 无额外覆盖层.
  - 点左翻页条 `27-chrome-left-arrow.png`: 标题变为 `2 / 3 test.mp4`, 出现 `项目左翻页命中 -> 上一部` toast; 未触发任何浏览器原生图标或画中画; UI 树 `27-chrome-left-arrow.xml` 中 Via 原生标记全部不存在. `[实测]`
  - 重播播放中自动隐藏 `29-chrome-autohide.png`; 点画面唤回 `30-chrome-tap-show.png`; 进度拖动后 `31-chrome-seek.png` 为 0:07 / 0:12; 自建控件/触摸正常. `[实测]`
- 旋转: 强制 `user_rotation=1` 后 Chrome 全屏自动转为横屏并在横屏下保持全屏; `32-chrome-landscape.xml` 中 WebView bounds `[0,74][2780,1264]`, 项目顶栏/底栏/字幕/翻页重新排布, Via 原生标记全部不存在; 过渡期间 Chrome 的一次性提示条短暂出现, 约 4 秒后 `33-chrome-landscape-clean.png` 干净显示项目自建 UI. Chrome 进入全屏时不会像 Via 那样主动强制横屏, 依赖设备旋转/系统自动旋转. `[实测]`
- Android 返回键退出全屏, 回到 Chrome 窗口态页面 (`34-chrome-after-back.png`). `[实测]`
- 对照结论: Android Chrome 124 的容器真全屏 + 自建控件路径干净可用; 没有 Via 的媒体预览/原生覆盖层, 自建控件, 字幕, 翻页, 进度条在竖屏和旋转后的横屏均正常. 若目标是"真全屏满屏 + 保留自建控件", 当前实测下 Android Chrome 是可行路径; Via 上候选 A/B 的限制属于 Via 宿主行为. Chrome 的环境噪声只有离线提示条与首次全屏教学气泡, 都不抢项目控件. `[实测]` + `[推断]`
- 未验证项: 本轮用独立样板而非正式 LanShelf 生产页面; 未在真机 Chrome/联网环境复测; 不涉及 iOS/其他浏览器. `[推断]`
