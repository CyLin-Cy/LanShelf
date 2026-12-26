# 整改方案: 自建播放控制层与移动端手势

文档属性: 正式整改方案(已立案, 待实施)
任务编号: T-20261226-01
当前状态: planned(方案已定稿, 待实施)
确认记录: 2026-12-26 用户确认第 8 节 1-10 项按推荐方案定稿, 并同意第 10 节实施前补充建议
正式化记录: 2026-12-26 由桌面草稿转为正式整改方案并建立 docs/work/T-20261226-01/ 任务包; 仅立案, 未实施
当前负责人: 未指派(建议 lead)
基线提交: a0f0b286c23a7d8089c7e638cbff48c378ffba6e (main, 2026-12-24)
最后更新时间: 2026-12-26
调研记录: 2026-12-26 已检索公开文档与开源播放器资料并回写第 5 节
存放位置: docs/work/T-20261226-01/plan.md; 桌面副本: C:\Users\CyLin\Desktop\12.25\整改方案-自建播放控制层与移动端手势.md

## 0. 文档说明

- 本文件是正式整改方案, 由 2026-12-25 至 2026-12-26 的桌面草稿转正而来; 记录设计方向, 范围边界, 已确认决定, 实施与验收计划.
- 本任务已立案: 任务编号 T-20261226-01, 任务包位于 `docs/work/T-20261226-01/`; 本阶段只完成方案正式化与任务包建立, 不修改生产代码, 不提交, 不推送, 不重启服务.
- 实施按任务包 `brief.md`/`status.md` 推进; 方案变更需回写本文件与任务包.
- 文中涉及现有代码的行号与行为, 以基线 `a0f0b28` 为准; 实施前若 HEAD 变化, 需重新核对.

## 1. 背景与目标

### 1.1 背景

- 当前灯箱视频使用浏览器原生 `<video controls>` 播放.
- 移动端原生控件体验不友善: 需要先点击画面唤醒控制条, 再找到进度条并拖动, 才能前进或后退视频时长.
- 用户期望的移动端主流交互是: 在视频画面上直接横向拖动, 向左或向右拖动对应后退或前进, 拖动距离越长, 跳转秒数越多.
- 此前排查过灯箱字幕菜单三项控件(字幕延迟, 字幕位置, 字幕字号)尺寸问题, 以及字幕位置随原生控制条显隐上下移动的问题; 原生 controls 关闭后, 字幕容器高度不再随原生控制条变化, 这是自建控制层的附带收益.

### 1.2 目标

1. 移动端(Android Chrome/Via)与桌面 Chromium 使用自建播放控制层, 提供更适合触屏的播放操作.
2. 实现视频画面内横向拖动快进/快退, 距离映射到秒数, 并显示 HUD 与目标时间.
3. 保留 `<video>` 作为播放引擎, 继续使用现有解码, 缓冲, 字幕/音轨, 转封装/转码链路, 只替换控制条 UI 与手势层.
4. iOS Safari 与桌面 Safari 不启用自建层, 回退原生 controls, 不破坏现有可用性.
5. 不在本轮为 iOS 验收购买设备或云真机, 不把 Playwright WebKit 结果当作 iOS 验收.

### 1.3 已明确不采用的路线

- 路线 A(接受原生行为, 不改): 用户已否定. 原生 controls 的移动端交互不满足需求.
- 只改字幕复位逻辑或写死 `line` 百分比: 不能解决字幕位置随原生控制条显隐变化, 也不能提供移动端手势.
- 自建播放控制层与原生 controls 长期混用: 不采用; 正式路径按平台二选一, 避免两套控件和两套手势互相抢事件.

## 2. 已确认决策(截至 2026-12-26)

### 2.1 路线选择

- 采用路线 C: 保留 `<video>` 作为播放引擎, 关闭原生 controls(`v.controls = false`), 自建一套播放控制条和手势层.
- 这里的 "弃用原生 controls" 仅指弃用原生控制条界面, 不是弃用原生视频播放能力.
- 保留的原生能力: `<video>` 元素, 解码/缓冲/播放/暂停, `currentTime`/`duration`/`seekable`, `volume`/`muted`, `<track>`/`VTTCue` 字幕与音轨数据, 现有播放/转封装/转码链路.
- 由自建层接管的: 原生控制条 UI, 播放/暂停按钮, 进度条与拖动定位, 静音/音量入口, 全屏按钮与全屏容器, 控制条显隐与自动隐藏, 视频区域手势状态机.

### 2.2 支持边界(已确认)

| 平台 | 策略 | 验收方式 |
| --- | --- | --- |
| Android Chrome / Via | 正式支持, 启用自建控制层和横滑手势 | OnePlus_Ace5 模拟器内 Via + headless Chrome |
| 桌面 Chrome / Chromium | 正式支持, 自建控制层 + 鼠标操作 | 本机 Chrome + 现有测试 |
| iOS / iPadOS 所有浏览器(WebKit) | 不启用自建控制层, 回退现有原生 controls | 不做正式验收, 文档标注 iOS 未支持/未验收 |
| 桌面 Safari 与非 Chromium 桌面浏览器(如 Firefox) | 默认回退原生 controls 或标注未验收 | 不做正式验收, 不宣称支持 |

### 2.3 iOS 回退策略(已确认)

- iOS/iPadOS 所有浏览器必须走原生 controls 回退, 不能全局关闭原生 controls; iOS 上 Chrome(CriOS), Firefox, Edge 等同样基于 WebKit/系统限制, 不因 UA 不是 Safari 就启用自建层.
- 判定: 以 AppleWebKit/iOS 平台判定为主, 关键能力检测(容器全屏/指针事件等)兜底, 决定是否启用自建控制层(见第 8 节第 7 项).
- 桌面非 Chromium 浏览器(如 Firefox)默认回退原生 controls 或标注未验收; 正式支持仍以 Android Chrome/Via 与桌面 Chromium 为准.
- 自建层初始化失败时也要 `try/catch` 回退到原生 controls, 避免无控制条或黑屏.
- 保留调试开关 `?player=custom`, 供未来借到 iPhone 时强制启用自建层做验证; 同时增加 `?player=native` 强制原生回退, 供没有 iPhone 时在 Android/Chrome 回归原生路径; 默认 iOS 仍走原生回退.
- 本次不购买 iPhone, 不购买云真机平台; 网页项目不需要 Apple 开发者账号, 不需要上架 App Store, 不需要 Xcode 工程.
- Windows 上没有可用的 iOS 模拟器; iOS Simulator 仅能在 macOS + Xcode 上运行.
- iOS 上原有 "原生字幕随控制条显隐移动" 现象会继续存在, 属于现有行为, 不是本次回归; iOS 上不提供横滑快进/快退和自建控制条.
- 若未来借到 iPhone, 再用调试开关启用自建层, 按 iOS 真机清单人工验证; 未验证前文档不得宣称 iOS 已支持.

### 2.4 Playwright WebKit 定位(已确认)

- 标记为 "可选, 非阻塞, 手动执行".
- 不加入 `npm test`, `check:iso`, `gate` 等必跑门禁, 不默认引入 Playwright 依赖.
- 原因: 项目当前 `package.json` 无第三方依赖; Playwright WebKit 需要额外依赖与浏览器下载; 默认 WebKit 会走原生 controls 回退, 测不到自建层; 即使强制走自建层, 也不是 iOS Safari, 不能验证全屏限制, 触摸手势, 自动播放策略, 安全区, 编解码与性能.
- 仅在实施中发现较多 WebKit 差异 CSS/API, 或未来准备正式支持 iOS 时, 用临时脚本跑一次近似冒烟; 结果只能写 "WebKit 桌面近似冒烟", 不能写 "iOS 已验证".

### 2.5 与字幕功能的关系

- 正式路径关闭原生 controls 后, Chrome 原生字幕容器高度不再随原生控制条显隐变化, 字幕位置稳定.
- 没有原生控制条后, 原生字幕默认稳定停在视频底边(即此前截图中的 "问题位置"), 不会再有 "控制条可见时被顶上去" 的默认位置.
- 自建控制条显示时可能与底部字幕重叠; 处理方式已确认(见第 8 节第 6 项): 第一版采用方案 1 动态上移原生字幕, 隐藏时恢复; 方案 2 自绘字幕层 B 后置.
  - 方案 1: 控制条显示时临时上移原生字幕(动态调整 cue line), 隐藏时恢复; 需要处理 `lineAlign` 在 Chrome 不支持导致的对齐偏差与多行/字号变化.
  - 方案 2: 后续做自绘字幕层 B, 统一控制字幕位置与样式; 本轮不默认包含.
- 现有字幕/音轨入口 `#vSub`, `#vSubMenu`, 字幕延迟/位置/字号控件继续保留; 自建控制层不重复造字幕菜单.
- 之前已确认的 T-20261225-01(字幕菜单三项控件尺寸调整)与本方案是两个独立事项; 本方案不自动包含或实施 T-20261225-01.

## 3. 范围划分

### 3.1 本轮 MVP 范围(已确认)

1. 自建底部播放控制条:
   - 播放/暂停;
   - 当前时间/总时长;
   - 可拖动进度条(含缓冲进度显示可选);
   - 静音切换(手机音量由实体键控制, 第一版可不做音量滑杆);
   - 全屏按钮与容器全屏管理;
   - 字幕/音轨入口继续复用现有顶栏 `#vSub` 与 `#vSubMenu`;
   - 播放中约 3 秒无操作自动隐藏; 暂停时保持显示; 字幕菜单打开期间不自动隐藏;
   - 加载/缓冲状态, 播放结束重播状态, 错误/失败状态; 转封装/转码选择屏/取消卡/失败卡等阶段不显示空控制条.
2. 移动端手势:
   - 视频画面内单击: 移动端切换控制条显隐(已确认); 桌面端单击播放/暂停(已确认);
   - 视频画面内横向拖动: 快进/快退, 带 HUD 与目标时间;
   - 视频两侧黑边/非视频区域保留左右滑翻页;
   - 控制条按钮, 进度条, 字幕菜单, 顶栏, 侧边按钮优先响应自身, 不触发画面手势.
3. 平台门控与回退:
   - Android Chrome/Via 与桌面 Chromium 启用自建层;
   - iOS Safari/桌面 Safari 走原生 controls 回退;
   - `?player=custom` 调试开关;
   - 初始化失败回退原生 controls.
4. 全屏:
   - Chromium 支持容器全屏时对灯箱容器调用 `requestFullscreen`, 自建控制条与字幕一起进入全屏;
   - 容器全屏不可用时优先伪全屏(`position:fixed; inset:0; height:100dvh`)保留自建控制条与手势; 原生视频全屏作为最后兜底(已确认).
5. 桌面鼠标:
   - 移入视频显示控制条, 移出自动隐藏;
   - 桌面端单击视频播放/暂停(已确认);
   - 拖动进度条定位;
   - 键盘先保持现有语义: 方向键/WASD 翻页, 空格播放/暂停, `,`/`.` 调字幕延迟;
   - 滚轮翻页保持现状.
6. 测试与文档:
   - OnePlus_Ace5 模拟器内 Via + headless Chrome + 桌面 Chrome 验收;
   - 新状态机与布局回归;
   - 现有回归门禁;
   - 任务包, 当前契约与支持边界文档同步.

### 3.2 明确暂缓/不做

- iOS Safari 正式支持与 iOS 真机验收; iOS 只保留原生 controls 回退.
- 为 iOS 购买设备或云真机.
- Playwright WebKit 必跑门禁与默认依赖.
- 自绘字幕层 B(除非后续确认与 C 一起做).
- 双击左右快进/快退, 中间双击播放/暂停, 长按倍速, 竖滑音量/亮度, 画中画, 倍速菜单, 章节标记等增强手势/功能, 第一版不做, 后续按需另议.
- 更改桌面键盘翻页语义, 更改滚轮翻页语义.
- 重做顶部标题栏, 下载, 外部播放器, 字幕菜单等其他灯箱 UI.

## 4. 详细设计方案

### 4.1 平台门控与回退(示意, 非最终代码)

```js
// 示意: 具体判定函数实施时确认
const isAppleWebKit = /iP(ad|hone|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent));
const isOfficialChromium = /Chrome|Chromium|Edg/.test(navigator.userAgent) && !isAppleWebKit;
const mode = new URLSearchParams(location.search).get('player');
const useCustomPlayer = mode === 'native' ? false
  : (mode === 'custom' || (isOfficialChromium && !isAppleWebKit));
```

- `useCustomPlayer === true`: `v.controls = false`, 挂载自建控制条和手势层.
- `useCustomPlayer === false`: 保持 `v.controls = true`, 不挂自建手势, 继续现有原生播放路径.
- 自建层初始化包在 `try/catch` 中; 失败时隐藏自建控制条, 设 `v.controls = true`, 记录错误日志, 保证仍可播放.
- `?player=custom` 仅作为调试/未来 iOS 验证入口, 不在界面暴露; `?player=native` 用于强制原生回退回归; 默认 iOS 仍回退原生.
- 桌面非 Chromium 浏览器(如 Firefox)默认回退原生 controls 或标注未验收; 正式支持仍以 Android Chrome/Via 与桌面 Chromium 为准.
- 现有 `setViewerControls(on)` 需要区分模式: 原生回退路径继续控制 `v.controls`; 自建路径改为控制自建控制条显隐/可用状态, 不再打开原生 controls.

### 4.2 自建控制条 MVP

- 位置: 灯箱底部覆盖层, 建议带底部渐变背景, 避免按钮与亮画面直接叠在一起; 具体样式实施时设计.
- 元素:
  - 播放/暂停按钮;
  - 当前时间 / 总时长文本(`mm:ss / mm:ss`, 超过 1 小时用 `h:mm:ss`);
  - 进度条(可点击/拖动, 支持触摸与鼠标; 显示已播放与可选缓冲段);
  - 静音切换按钮;
  - 全屏按钮.
- 触控与布局:
  - 移动端按钮触控目标不小于 44x44px(已确认); 桌面端保持约 32px;
  - 适配 `env(safe-area-inset-bottom)` / `env(safe-area-inset-left/right)`;
  - 竖屏/横屏布局都不溢出, 不遮挡关键内容;
  - 控制条显示时, 点击控制条区域不触发视频单击/横滑手势.
- 显隐:
  - 播放中约 3 秒无操作自动隐藏; 移动鼠标/触摸/按键/拖动进度条时重新计时;
  - 暂停时保持显示; 播放结束显示重播/播放按钮;
  - 字幕菜单打开期间不自动隐藏; 菜单关闭后重新计时;
  - 转封装/转码选择屏, 取消卡, 失败卡, 加载占位等阶段不显示自建控制条或只显示对应状态.
- 状态:
  - 播放/暂停图标随 `play`/`pause`/`ended` 事件更新;
  - `timeupdate`/`durationchange`/`seeked` 更新进度条与时间;
  - 拖动进度条期间暂停自动隐藏; 松手提交 seek; `seekable` 为空或越界时夹取/不提交;
  - 加载/缓冲显示现有加载指示或控制条内状态, 不新增重复 spinner 造成冲突;
  - 视频源重建(切音轨, 转封装完成等)后控制条重新绑定当前 `<video>`.
- 桌面鼠标:
  - 鼠标移入视频/控制条区域显示, 移出后延时隐藏;
  - 桌面端单击视频播放/暂停; 移动端单击切换控制条显隐(已确认);
  - 进度条支持鼠标拖动;
  - 全屏按钮对容器全屏; 浏览器不支持容器全屏时按降级方案处理.
- 键盘与无障碍:
  - 自建按钮使用原生 `<button>` 或带 `role="button"` 的可聚焦元素, 提供 `aria-label`, `aria-pressed`/`aria-valuenow` 等必要属性;
  - 保留现有空格播放/暂停; 方向键/WASD 翻页语义本轮不改;
  - 进度条获得焦点时, 左右键/Home/End/PageUp/PageDown 必须由进度条消费, 不得被全局翻页快捷键抢走; 全局翻页快捷键只在焦点不在自定义控件内时生效;
  - 控制条按钮可通过 Tab 聚焦, 焦点样式与现有主题一致; 需同步检查 `focusablesIn`/`trapTab` 的焦点顺序, 避免新增按钮导致 Tab 循环异常;
  - 第一版不要求完整复刻原生 controls 的全部菜单(PiP, 下载, 设置等), 但必须保证播放, 进度, 静音, 全屏, 字幕/音轨可用.

### 4.3 移动端横向拖动快进/快退

#### 4.3.1 手势状态机

建议状态: `idle -> pressing -> seeking -> commit/cancel`.

- `idle`: 无接触.
- `pressing`: 单指落在视频画面内; 记录起点 `(x0, y0, t0)`, 起始 `currentTime`; 未超过阈值时不判定方向.
- `seeking`: 位移超过阈值且主轴为水平后锁定; 此后只更新 seek 预览, 不触发翻页/滚动.
- `commit`: 松手时把目标时间写入 `video.currentTime`.
- `cancel`: `touchcancel`, 多指, 切后台, 关闭灯箱, 切换媒体, 旋转/布局失效时取消; 未提交则保持原播放位置.

#### 4.3.2 判定参数(方案, 可调)

- 水平启动阈值: 约 8-10px.
- 主轴判定: `|dx| >= |dy| * 1.2` 才算横向 seek; 否则不进入 seek(竖滑本轮不实现功能, 也不触发翻页).
- 方向: 右滑 = 前进, 左滑 = 后退(已确认).
- 映射: 线性映射, 视频画面宽度对应单侧最大约 60 秒; 即 `delta = sign(dx) * |dx| / videoWidth * 60`, 按秒取整(已确认); 不采用 90 秒或按时长自适应, 如后续需要另行评估.
- 范围: 目标时间夹在 `[0, duration]`; 若 `duration` 非有限值或 `seekable` 为空, 不提交并给出提示.
- 最小步长: 拖动超过阈值后至少 1 秒, 避免微小抖动只跳 0 秒; 具体值可调.
- 最大时长: 单次拖动最多跳转不超过视频总时长, 不跨过 0 或 duration.
- HUD: 视频中央显示 `+15s` / `-30s` 与目标时间 `01:23 / 10:00`; 松手后约 0.5 秒淡出; 取消时立即收起.

#### 4.3.3 提交时机

- 第一版已确认: 拖动过程中只更新 HUD, 不连续修改 `video.currentTime`; 松手时一次性提交目标时间.
- 原因: 大文件, HDD, 转封装产物或移动端解码器上, 每帧 seek 可能卡顿/花屏; 一次性提交更稳, 也更容易取消.
- 若后续需要实时预览画面, 再增加节流 seek(约 80-120ms 一次)作为可选项; 不进入第一版默认行为.

#### 4.3.4 与现有翻页/触摸逻辑的关系

- 当前代码在视频/音频区域横滑时会用 `vSeekProbe`, `vSwipeDecide`, `SEEK_SETTLE_MS=320` 判断原生控件是否产生 seek, 再决定翻页; 这套逻辑是为原生 controls 服务的.
- 自建路径下, 视频画面内横滑明确归 seek, 不再等待原生 seeking 探针; 相关探针只在原生回退路径保留或整体退役(实施时按门控决定).
- 非视频区域(两侧黑边/空白)左右滑仍走 `step()` 翻页; 侧边按钮, 键盘方向键/WASD, 滚轮翻页保持现状.
- 单击视频切换控制条显隐, 不与翻页/播放暂停冲突; 双击等增强手势本轮不做.
- 多指接触: 第二指落下时取消 seek 手势, 不做缩放/旋转.

### 4.4 全屏设计

- 自建路径优先对灯箱容器(建议 `#viewer` 或专门包装层)调用 `requestFullscreen()`/`webkitRequestFullscreen()`; 进入后自建控制条, 字幕浮层, 顶栏都保留.
- 若容器全屏 API 不可用:
  - 已确认优先伪全屏: 容器固定铺满视口 `position:fixed; inset:0; height:100dvh`, 保留自建控制条与手势; 需要适配 iOS Safari 地址栏/安全区(但 iOS 默认回退原生 controls, 此路径主要给不支持容器全屏的 Android WebView/Via 兜底).
  - 或原生视频全屏 `video.webkitEnterFullscreen()` / `webkitSetPresentationMode('fullscreen')`: 使用系统原生播放器界面, 自建手势不可用.
- 监听 `fullscreenchange` / `webkitfullscreenchange` / `resize` / `orientationchange`, 退出全屏后恢复控制条, 字幕与布局.
- 现有代码中没有自建 `requestFullscreen`, 全屏依赖原生 controls 的全屏按钮; 自建路径需要新增容器全屏按钮与状态同步.
- iOS Safari 原生回退路径继续使用现有原生 controls 与原生全屏, 本轮不做 iOS 容器全屏验收.

### 4.5 字幕配合

- 自建路径关闭原生 controls 后, 原生字幕容器稳定; 默认原生字幕在底部.
- 自建控制条显示时可能与字幕重叠; 已确认方案(见第 8 节第 6 项): 第一版采用方案 1 动态上移原生字幕, 方案 2 自绘字幕层 B 后置; 具体如下:
  1. 控制条显示时动态上移原生字幕: 已知控制条显隐状态, 可在显示时给 cue 设置较高 line(或临时调整), 隐藏时恢复 `line:'auto'`; 需要处理 Chrome 不支持 `VTTCue.lineAlign` 的事实, 重新校准 line 与步长, 避免第一次上移无效果或多行字幕被裁.
  2. 后续做自绘字幕层 B: 完全用 DOM 浮层渲染当前 cue, 位置/样式/安全区都由项目控制; 本轮不默认包含.
- 动态上移是当前方案中风险最高的子项, 列为独立验收项; 实施前先做 PoC; 若校准不稳定, 回退到控制条显示时接受短暂遮挡或缩短自动隐藏时间, 或再评估自绘字幕层 B, 不硬撑.
- 现有 `#vSub` 顶栏按钮与 `#vSubMenu` 面板保留; 三项控件(字幕延迟, 字幕位置, 字幕字号)继续工作; 不因自建控制条而删减.
- T-20261225-01(三项控件尺寸调整)仍按已确认方案单独实施, 不并入本方案.

## 5. 外部资料调研: 构建思路与设计细节(2026-12-26)

### 5.1 调研目的与范围

- 目的: 在正式实现自建播放控制层前, 先核对公开规范与成熟开源播放器的构建思路, 避免凭直觉拼控件导致反复返工.
- 范围: 公开文档与开源项目 README/文档, 不涉及商业 App 反编译或抓包; 只借鉴设计思想, 不直接复制代码, 不默认引入第三方依赖.
- 资料获取: 2026-12-26 通过系统代理抓取公开页面; 搜索接口当时不可用, 以下结论均来自直接抓取的文档页面与开源仓库 README.
- 说明: 文档内容会随版本变化, 实施前以链接页面为准.

### 5.2 开源播放器的构建思路对比

| 项目/资料 | 公开资料中的核心思路 | 值得借鉴 | 不照搬 |
| --- | --- | --- | --- |
| Media Chrome | 用 Web Components 做可组合控件: `<media-controller>` 包住 `<video slot="media">` 与 `<media-control-bar>`, 内部放 `media-play-button`, `media-time-range`, `media-fullscreen-button` 等 | 控制器包住媒体与控件; 控件声明式组合; 媒体状态集中管理; 控件可增删可换皮肤 | 不引入 Web Components 依赖, 不照搬其组件体系 |
| Plyr | 在标准 HTML5 media 元素外扩展; 强调 accessible, VTT 字幕与 screen reader, 干净语义 HTML(`<input type="range">`, `<progress>`, `<button>`), 标准 API/events, 全屏失败时回退 full-window 模式, 键盘快捷键, CSS 变量定制 | 语义化控件; 进度条与滑杆的键盘/无障碍; CSS 变量做主题; 全屏失败回退 full-window; 事件标准化 | 不引入库, 不照搬整套皮肤与 YouTube/Vimeo 适配 |
| Video.js | v10 定位为 modern, modular, composable media player framework; 公开说明中 Plyr/Vidstack/Media Chrome 团队已合流 | 媒体层/状态层/UI 层分离; 组件可组合; 可测试; 可替换渲染 | 不引入框架; 不把简单需求做成通用播放器框架 |
| Vidstack | production-ready, customizable, accessible; 支持组件与预制布局; 目前 README 标注 security-only maintenance, 已引导迁移到 Video.js | 可访问性与组件组合; 预制布局与自定义布局分层 | 不引入依赖; 不采用维护期项目 |

共同规律: 成熟播放器都不是把按钮事件直接写到 `<video>` 上, 而是有清晰的 "媒体适配层 + 状态层 + 视图层 + 输入层", 并有能力检测与回退路径.

### 5.3 推荐的构建思路(适合本项目零依赖 vanilla JS)

#### 5.3.1 分层结构

1. **媒体适配层(Media Adapter / PlayerCore)**
   - 包住当前灯箱 `<video>`, 对外只暴露状态读取与命令: `play()`, `pause()`, `seekTo(t)`, `seekBy(sec)`, `toggleMute()`, `setVolume(v)`, `requestFullscreen()` 等.
   - 负责监听 `HTMLMediaElement` 事件, 归一化成内部状态; 不直接操作控制条 DOM.
   - 视频源重建(切音轨, 转封装完成, 重新加载)时, 由该层重新绑定新 `<video>` 并清理旧监听.
2. **状态层(Store / State Machine)**
   - 单一状态快照: `status`(idle/loading/playing/paused/buffering/ended/error), `currentTime`, `duration`, `seekable`, `buffered`, `muted`, `volume`, `fullscreen`, `controlsVisible`, `gesture`(idle/seeking/cancelled), `seekPreview`(target/delta), `sourceReady`.
   - 所有 UI 从状态派生, 禁止同时维护 "暂停图标状态" 与 "video.paused" 两份真值; 避免状态漂移.
   - 状态变化由媒体事件或用户命令驱动; 纯状态转移函数可单元测试, 不依赖 DOM.
3. **视图层(Controls View)**
   - 自建控制条 DOM, HUD, 进度条, 时间文本, 图标按钮.
   - 只做增量更新: 时间变化改 `textContent`/CSS 变量, 不重建整段 `innerHTML`(会丢焦点, 触发重排, 打断拖动).
   - 控件位置与样式由 `public/app.css` 的类与 CSS 变量控制; 用 `data-state`/类名切换播放, 暂停, 缓冲, 结束, 全屏等状态.
4. **输入/手势层(Input / Gesture Controller)**
   - 指针/触摸/鼠标/键盘事件先进入手势状态机, 再转换成命令调用媒体适配层; 不直接散落改 `video.currentTime`.
   - 手势与控件点击分离: 控件区域优先, 视频画面手势仅在非控件区域生效.
5. **浮层与提示层(HUD / Toast)**
   - 快进/快退 HUD, 缓冲提示, 错误提示, 字幕提示独立于控制条; 可单独显示/隐藏与淡出.
6. **平台门控与回退层**
   - 决定使用自建控制层还是原生 controls; `?player=custom` 调试开关; 初始化失败回退原生; iOS/Safari 默认原生.

#### 5.3.2 状态与事件映射(参考 MDN HTMLMediaElement)

| 媒体事件/属性 | 建议状态变化 | UI 动作 |
| --- | --- | --- |
| `play` / `pause` | status = playing / paused | 更新播放/暂停图标, `aria-label`, 自动隐藏计时 |
| `ended` | status = ended | 显示重播/播放按钮, 进度到末尾 |
| `timeupdate` / `seeked` | currentTime | 更新时间文本与进度条; `timeupdate` 频率约 4Hz 且不保证逐帧, 拖动时由本地预览值覆盖 |
| `durationchange` / `loadedmetadata` | duration, seekable | 更新总时长, 进度条范围; 处理 `NaN`/`Infinity` |
| `progress` | buffered | 更新缓冲段显示(可选) |
| `seeking` / `waiting` / `stalled` / `playing` / `canplay` | buffering / playing | 显示缓冲状态; 避免重复 spinner |
| `volumechange` | muted, volume | 更新静音图标/滑杆 |
| `fullscreenchange` / `webkitfullscreenchange` | fullscreen | 切换全屏图标, 重算布局与安全区 |
| `error` / `emptied` / `loadstart` | error / idle / loading | 显示错误卡或重置控制条; 清理旧源状态 |

补充: 播放中进度条要平滑更新时, 可用 `requestAnimationFrame` 按 `video.currentTime` 计算显示位置, 但不要把高成本 DOM 操作放进每帧; `timeupdate` 只做低频同步.

#### 5.3.3 DOM 位置与生命周期(结合当前项目)

- 当前 `showCurrent()` 会执行 `vStage.innerHTML = ''` 清空舞台, 视频切歌/切音轨也可能重建 `<video>`; 自建控制条与 HUD **不能放进 `#vStage`**, 应像 `#vSubMenu`/`#vLink` 一样作为 `#viewer` 内的稳定兄弟节点, 通过绑定函数关联当前 `<video>`.
- 进入新视频/重新绑定视频时: 解绑旧 video 事件, 重置状态, 绑定新 video, 初始化进度条与按钮; 切换音轨后 `showCurrent(keepAudio)` 重建时也要重新绑定并保留需要保留的状态(音量/静音可按产品决定).
- 关闭灯箱 `closeViewer()`: 解绑事件, 清除自动隐藏定时器, 取消进行中的手势/指针捕获, 隐藏 HUD 与控制条, 避免定时器打到已销毁的 video.
- 页面切后台/`visibilitychange`: 取消进行中的 seek 手势, 暂停自动隐藏计时, 避免回来后状态错乱.
- 单一实例: 每个灯箱会话只应有一个自建控制层实例; 重复初始化前先 `destroy` 旧实例, 防止重复监听导致一次点击触发两次.

#### 5.3.4 可测试性设计

- 把纯逻辑抽成不依赖 DOM 的函数: `formatTime(sec)`, `clampSeekTarget(start, delta, duration, seekable)`, `mapDragToDelta(dx, width, maxSec)`, `nextControlsVisible(state, action)`, `nextGestureState(state, event)` 等, 便于纯 Node 单测.
- 浏览器层只测 DOM 绑定, 事件映射, 布局, 手势与全屏; 自动隐藏用可控定时器/注入时钟测试, 避免长等待.
- 用事件驱动更新而不是轮询大定时器; 减少测试脆弱性.

### 5.4 控件与手势设计细节(调研补充)

#### 5.4.1 触控目标与布局

- WCAG 2.2 AA 2.5.8 Target Size (Minimum): 指针目标至少 24x24 CSS px, 且有过小目标的间距等例外; 本项目移动端按钮建议做到 44x44px 左右, 更符合手指操作习惯; 桌面可保持 32px 左右, 与现有菜单一致.
- 进度条视觉轨道可以细, 但触摸热区必须明显大于视觉高度(建议热区至少 32-44px 高), 避免手指按不中.
- 底部控制条使用渐变底或半透明暗底保证对比度; 适配 `env(safe-area-inset-bottom)` / `env(safe-area-inset-left/right)`; 横竖屏都不溢出.
- 图标按钮使用语义化 `<button>` 或等价可聚焦元素; 图标可 `aria-hidden`, 按钮本身有 `aria-label`; 焦点可见样式与现有主题一致.
- 布局建议: 进度条独占一行(或位于控制条上沿), 下方一行左侧播放/暂停 + 当前/总时长, 右侧静音 + 全屏; 顶栏继续放标题/下载/外部播放器/字幕音轨入口, 不在底部重复.

#### 5.4.2 进度条与 Slider 无障碍

- 参考 W3C ARIA APG Slider 模式: `role="slider"`, `tabindex="0"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext`(把秒格式化为 `mm:ss`, 如 "当前 1 分 23 秒, 总长 10 分 0 秒").
- 键盘: `ArrowLeft`/`ArrowDown` 减少一步, `ArrowRight`/`ArrowUp` 增加一步, `Home` 到起点, `End` 到末尾; `PageUp`/`PageDown` 可选做更大步进; 步进采用 5 秒, Page 步进 30 秒(按推荐默认).
- 指针: 使用 Pointer Events + `setPointerCapture` 处理拖动, 监听 `pointercancel` 恢复; 拖动中暂停自动隐藏, 松手提交 seek; 不要在 `pointermove` 里做重布局.
- 点击轨道任意位置可直接跳转; 拖动滑块时显示时间预览(可选气泡); 缓冲段用单独底层显示; 可 seek 范围外不提交; duration 未知/无限时禁用或降级.
- 拖动中 `timeupdate` 不应覆盖用户正在拖的预览值; 松手 `seeked` 后再以媒体时间为准.
- 注意 APG 提醒: 部分触屏读屏用户对 slider 手势支持不完整, 需要真机/读屏测试; 至少保证按钮与键盘可用.

#### 5.4.3 自动隐藏与焦点

- 显示触发: 视频区域单击/触摸, 鼠标移入, 键盘操作, 进度条拖动, 暂停/结束/错误状态, 字幕菜单打开.
- 自动隐藏条件: 播放中且无交互约 3 秒, 且没有指针在控制条上, 焦点不在控制条内, 没有拖动进度条, 没有打开字幕菜单; 任一条件不满足则暂不隐藏.
- 暂停/结束/错误/缓冲等待时保持控制条可见; 播放恢复后重新计时.
- 键盘用户焦点进入控制条时不得自动隐藏; `:focus-within` 可保持显示.
- 隐藏用透明度/visibility 过渡并设 `pointer-events:none`; 尊重 `prefers-reduced-motion` 时减少或取消动画.
- 定时器统一管理, 新交互先清旧定时器再重排, 避免多个计时器竞争.

#### 5.4.4 手势细节补充

- 统一用 Pointer Events 可同时覆盖鼠标与触摸, 配合 `touch-action: none`(仅视频画面手势区)与 `setPointerCapture`; 如果 Android Via/WebView 对 Pointer Events 支持有差异, 可在实施时回退到 Touch Events, 但第一版以实测为准.
- 只在视频画面手势区阻止默认滚动/缩放; 不要给整页加 `touch-action:none`, 否则影响字幕菜单滚动/侧边按钮.
- 手势开始先记录起点与起始时间; 超过阈值并锁定水平后才显示 HUD 与进入 seeking; 竖直方向不进入 seek, 也不误触发翻页.
- 多指: 第二个 pointerdown/touchstart 到达时取消当前 seek, 不提交; 恢复 idle.
- 取消来源: `pointercancel`/`touchcancel`, 指针离开捕获目标, 切后台, 切媒体, 关灯箱, 旋转屏幕导致尺寸变化; 取消时收起 HUD, 不改变 currentTime.
- HUD 显示实际可执行的秒数: 例如距结尾只剩 3 秒, 右滑请求 +15s 时显示 +3s 与目标时间, 而不是显示 +15s 后停在结尾; 目标夹在 `[0, duration]`.
- 系统边缘手势: Android 左右边缘返回手势可能抢占横滑; 可考虑在视频手势区左右边缘留 16-24px 不启动 seek(具体数值在模拟器/真机实测后定), 或按实际冲突调整.
- 手势结束后抑制一次合成 click, 避免松手时误触发 "单击切换控制条".

#### 5.4.5 全屏与 Media Session 补充

- MDN Fullscreen API 标注为 Limited availability: 需要用户手势(transient activation), 可能被 Permissions-Policy 阻止, 要处理 Promise reject 与 `fullscreenerror`; 不能假定 `requestFullscreen` 一定可用.
- 容器全屏: 对 `#viewer` 或包装层请求全屏, 使自建控制条/字幕/HUD 一起进入全屏; 监听 `fullscreenchange` 与 `webkitfullscreenchange`, 退出后恢复布局与安全区.
- 全屏失败/不支持: 按方案降级为伪全屏(full-window 模式, 参考 Plyr 的 full-window fallback 思路)或原生视频全屏; 不把异常抛到控制台无人处理.
- 可选增强(不纳入 MVP): Media Session API 可设置媒体元数据与 play/pause/seekbackward/seekforward/seekto 动作, 让锁屏/通知栏/耳机按键控制播放; 需要确认 Android WebView/Via 支持度, 本轮先记录为后续候选.

#### 5.4.6 字幕配合补充

- MDN VTTCue 定义了 `lineAlign`, 但本项目在 Chrome 159 实测 `VTTCue.prototype` 无 `lineAlign`, `cue.lineAlign` 为 `undefined`; 不能依赖 `lineAlign="end"` 做底边对齐.
- 因此若采用 "控制条显示时临时上移原生字幕" 方案, 应按 Chrome 实际的顶边对齐行为校准 line 数值与多行/字号差异, 并在控制条显示/隐藏切换时只改需要改的 cue; 不要把 `lineAlign` 当作生效属性.
- 如果后续要完全控制字幕位置与样式, 再做 B 自绘字幕层; 届时可复用自建控制层已有的状态(控制条显隐, 全屏容器, 视频尺寸)来定位字幕浮层.

#### 5.4.7 性能与实现纪律

- 事件监听按需绑定与解绑; 视频源重建时不要留下旧监听; 可用 `AbortController` 统一移除一组监听.
- `pointermove` 只做轻量计算(HUD 文本/位置); 第一版不在移动中频繁写 `currentTime`; HUD 更新用 `requestAnimationFrame` 合并.
- 进度条更新优先改 CSS 变量/transform, 避免每次 `timeupdate` 触发整条控制条重排.
- 自动隐藏与 HUD 淡出用 CSS transition/animation, JS 只切类; 避免多个并发定时器.
- 控制层初始化与销毁幂等; 重复调用不会叠加监听或 DOM.

### 5.5 参考来源(公开页面)

- MDN HTMLMediaElement: https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement
- MDN Fullscreen API: https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API
- MDN Pointer events: https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- MDN Media Session API: https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API
- MDN VTTCue: https://developer.mozilla.org/en-US/docs/Web/API/VTTCue
- W3C ARIA APG Slider Pattern: https://www.w3.org/WAI/ARIA/apg/patterns/slider/
- WCAG 2.2 Understanding SC 2.5.8 Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- Plyr README: https://github.com/sampotts/plyr
- Video.js README: https://github.com/videojs/video.js
- Vidstack Player README: https://github.com/vidstack/player
- Media Chrome README: https://github.com/muxinc/media-chrome

### 5.6 对方案其他章节的影响(回写摘要)

- 4.2 自建控制条 MVP 需要补充: 语义化按钮与 slider 无障碍, 进度条键盘操作, 拖动 pointer capture, 自动隐藏与焦点规则, 触摸热区 44px.
- 4.3 手势需要补充: 指针取消/多指取消, HUD 显示实际可执行秒数, 边缘手势避让, 松手抑制合成 click.
- 4.4 全屏需要补充: Fullscreen API 可能不可用/被拒绝, 监听 `fullscreenerror`, 失败回退伪全屏或原生全屏.
- 4.5 字幕配合: 不能依赖 `lineAlign`; 动态上移需按 Chrome 顶边对齐实测校准.
- 建议实施顺序: 先实现媒体适配层与状态层(可单测), 再做控制条视图, 再做进度条/无障碍, 再做横滑手势与 HUD, 最后接全屏与平台门控; 避免先写 DOM 再补状态导致返工.

## 6. 涉及文件与改动面(实施时评估)

| 文件/范围 | 可能改动 | 说明 |
| --- | --- | --- |
| `public/index.html` | 平台门控, 自建控制条 DOM, 手势状态机, 全屏管理, `setViewerControls` 分派, 触摸探针分派 | 保留原生回退路径, 不改服务端接口; 需逐一审计现有 `v.controls = true`/`setViewerControls` 调用点, 防止自建路径被重新打开原生 controls |
| `public/player-controls.js`(可选评估) | 独立自建播放控制层模块 | 建议评估独立文件/IIFE 隔离, 降低 `index.html` 膨胀与污染风险; 若沿用单文件则至少用命名空间隔离 |
| `public/app.css` | 自建控制条样式, HUD, 安全区, 横竖屏, 状态样式 | 与现有灯箱样式隔离, 不影响列表页 |
| `test/*` | 新增手势/控制条回归; 调整受影响的触摸/布局断言 | 原有 Chrome CDP 测试框架优先复用 |
| `test/runall.mjs`, `test/README.md` | 登记新套件与说明 | 只在实施时 |
| `docs/work/<TASK_ID>/` | brief, status, report, verdict, evidence | 实施时建立 |
| `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` | 记录自建播放控制层与平台边界 | 实施验收后同步 |

不改动: `server.js`, `src/**` 服务端播放/转封装/字幕接口, `config/**`, 现有字幕抽取/VTT 转换链路(除非发现必要 bug), iOS 原生回退路径的既有行为.

## 7. 验收计划

### 7.1 正式验收平台

| 平台 | 环境 | 验收重点 |
| --- | --- | --- |
| Android Chrome/Via | OnePlus_Ace5 模拟器(emulator-5554)内 Via + headless Chrome 361x794 等 | 自建控制条显示/隐藏, 横滑 seek 方向与距离映射, HUD, 松手提交, 取消, 进度条拖动, 播放/暂停, 静音, 全屏降级, 横竖屏/安全区, 字幕/音轨入口, 转封装/转码状态 |
| 桌面 Chrome/Chromium | 本机 Chrome, 现有 headless/CDP 测试 | 鼠标移入显示/移出隐藏, 点击播放/暂停, 进度条拖动, 容器全屏, 键盘/滚轮翻页语义不变, 无 JS 异常 |
| iOS/iPadOS 所有浏览器(WebKit) | 不启用自建层, 原生 controls 回退 | 只做代码路径/静态/可选 WebKit 近似冒烟; 不做正式验收, 不宣称支持 |
| 桌面 Safari 与非 Chromium 桌面浏览器 | 原生 controls 回退或标注未验收 | 同上 |
| 强制原生回退模式 | `?player=native` 在 Chrome/Android 模拟器运行 | 验证原生 controls 回退路径的播放, 字幕, 切音轨, 转封装/转码与全屏无回归 |

### 7.2 验收清单

1. 平台门控: Android Chrome/Via 与桌面 Chromium 启用自建层; iOS/iPadOS 所有浏览器与桌面非 Chromium 回退原生 controls; `?player=custom` 可强制启用; `?player=native` 可强制原生回退并验证回退路径无回归; 初始化异常能回退.
2. 控制条: 播放/暂停, 时间显示, 进度条点击/拖动, 静音, 全屏; 自动隐藏 3 秒; 暂停常显; 字幕菜单打开时常显; 点击控制条不误触发画面手势.
3. 手势: 横滑阈值/主轴锁定; 右滑前进/左滑后退; 距离映射与取整; 目标时间夹在 `[0, duration]`; `seekable` 为空不提交; 松手提交; `touchcancel`/切后台/切媒体取消; 多指取消.
4. 手势隔离: 视频画面内横滑不再翻页; 非视频区域横滑仍翻页; 侧边按钮/键盘方向键/WASD/滚轮翻页不变.
5. 播放链路: 原生直出, 转封装, 转码, 取消, 失败, 重新转封装, 切音轨, 字幕挂载/切换/延迟/字号/位置均无回归.
6. 字幕: 自建控制条显示时字幕不被遮挡(按最终确认方案验收); 字幕菜单与顶栏可用; 原生回退路径字幕行为保持现状.
7. 全屏: 容器全屏进入/退出; 旋转; 伪全屏或原生全屏兜底; 退出后控制条/字幕/布局恢复.
8. 无障碍与键盘: 按钮可聚焦, `aria-label` 完整; 空格播放/暂停, 字幕延迟键不变; 进度条聚焦时左右键/Home/End/PageUp/PageDown 操作进度条且不被全局翻页抢走; 桌面 Tab 循环与 `focusablesIn`/`trapTab` 不破.
9. 回归门禁: `node test/runall.mjs --tier=quick`, `--only=doc`, 相关隔离套件; 实施完成后建议跑完整 `--iso`; `fwlint`, `bomlint`, `git diff --check`.
10. 证据: 日志, 截图/录屏, 手势参数与测试结果写入任务包 `evidence/`.

### 7.3 iOS/WebKit 边界

- 本轮不对 iOS 做正式验收; 没有真机/云真机结果前, 文档标注 "iOS 未支持/未验收".
- Playwright WebKit 为可选非阻塞手动冒烟; 不进入必跑门禁; 结果不能作为 iOS 验收证据.
- 如果以后借到 iPhone: 用 `?player=custom` 强制启用自建层, 按 iOS 清单人工验证全屏限制, 触摸手势, 自动播放策略, 安全区, 旋转, 字幕遮挡等; 验证通过后再评估是否把 iOS 纳入支持范围.

## 8. 已确认决定(原待确认问题 1-10)

2026-12-26 用户确认: 原待确认问题 1-10 全部按推荐方案定稿. 以下为已确认决定, 不再作为待定问题; 仅记录, 未实施.

1. **横滑方向**: 右滑前进, 左滑后退.
2. **距离映射**: 采用线性映射, 视频画面宽度对应单侧最大约 60 秒; `delta = sign(dx) * |dx| / videoWidth * 60`, 按秒取整并夹在可 seek 范围内. 不采用 90 秒或按时长自适应; 如后续有需要另行评估.
3. **拖动反馈**: 第一版拖动过程中只更新 HUD, 松手时一次性提交目标时间; 拖动中实时跳帧预览留作后续可选增强.
4. **单击视频**: 移动端单击切换控制条显隐; 桌面端单击播放/暂停.
5. **桌面键盘**: 方向键/WASD 继续翻页, 不改; 本轮不新增快进/快退快捷键, 后续另议.
6. **控制条与字幕遮挡**: 第一版采用动态上移原生字幕: 控制条显示时上移, 隐藏时恢复 `line:auto`; 自绘字幕层 B 后置. 注意 Chrome 不支持 `VTTCue.lineAlign`, 需按实际顶边对齐校准 line 与多行/字号差异.
7. **iOS/WebKit 判定**: 以 AppleWebKit/Safari 平台判定为主, 关键能力检测(容器全屏/指针事件等)兜底; `?player=custom` 仅作为调试 query, 不默认做 localStorage 持久化.
8. **全屏兜底优先级**: 容器全屏不可用时优先伪全屏, 保留自建控制条与横滑手势; 原生视频全屏作为最后兜底; iOS 默认原生回退路径使用原生全屏.
9. **MVP 范围**: 音量滑杆,画中画,倍速,双击快进/快退,长按倍速,竖滑音量/亮度全部暂缓; 第一版只做底部控制条 MVP + 单击 + 横滑 seek + 必要全屏/字幕配合.
10. **进度条样式与显示**: 显示已播放进度,缓冲段(数据可得时)和可拖动滑块; 拖动时显示目标时间气泡; 横屏适配安全区; 具体视觉在正式设计稿确认.

## 9. 当前状态

- 本方案已正式立案, 任务包 `docs/work/T-20261226-01/` 已建立; 生产代码未改动, 未提交, 未推送.
- 第 8 节 1-10 项与第 10 节补充建议已于 2026-12-26 确认; 待用户发出实施指令后按第 10.6 节分阶段实施.
- 仓库基线: `a0f0b28` (main), 工作区干净.
- 2026-12-26 完成外部公开资料调研并回写第 5 节, 并完成桌面草稿转正式方案.

## 10. 已同意的实施前补充建议与检查清单(2026-12-26)

2026-12-26 用户对上一轮静态检查提出的建议全部同意. 以下为已同意事项, 与第 8 节 1-10 项共同构成实施前基线; 仅记录, 未实施.

### 10.1 支持边界与回退补充

- iOS/iPadOS 所有浏览器(包括 Chrome/CriOS, Firefox, Edge 等 WebKit/系统限制下的浏览器)一律回退原生 controls, 不启用自建层; 桌面 Safari 与非 Chromium 桌面浏览器(如 Firefox)默认回退原生 controls 或标注未验收.
- 保留 `?player=custom` 作为未来 iPhone 验证的强制自建入口; 新增 `?player=native` 作为强制原生回退测试入口, 在没有 iPhone 时也能在 Android/Chrome 回归原生路径.
- 原生回退路径必须做回归: 强制原生模式下验证播放, 字幕, 切音轨, 转封装/转码, 全屏均正常; 逐一审计现有 `v.controls = true`/`setViewerControls(true/false)` 调用点, 确保自建路径下不会被某处重新打开原生 controls.

### 10.2 键盘焦点与全局快捷键

- 进度条获得焦点时, 左右键/Home/End/PageUp/PageDown 必须由进度条消费, 不得被全局 `ArrowLeft/ArrowRight/WASD` 翻页快捷键抢走; 全局翻页快捷键只在焦点不在自定义控件内时生效.
- 检查 `focusablesIn`/`trapTab` 对新增按钮与进度条的焦点顺序, 避免 Tab 循环异常; 按钮具备 `aria-label` 与清晰 `:focus-visible` 样式.

### 10.3 实施前 PoC 与字幕上移风险

- 正式展开完整 UI 前先做小范围 PoC, 至少验证三件事:
  1. `controls=false` 后原生字幕在目标 Android 环境是否稳定停在底部;
  2. Android Via/WebView 是否支持容器全屏; 不支持时伪全屏是否可用;
  3. Pointer Events 与现有 Touch Events/翻页手势是否冲突.
- 字幕动态上移是当前方案风险最高的子项, 列为独立验收项; 按 Chrome 实际顶边对齐校准 `line`, 覆盖多行字幕, 不同字号, 不同视频比例; 若 PoC 发现校准不稳定, 回退到控制条显示时接受短暂遮挡或缩短自动隐藏时间, 或再评估自绘字幕层 B, 不硬撑.

### 10.4 架构与性能优化

- 纯逻辑独立可测: `formatTime`, `mapDragToDelta`, `clampSeekTarget`, 状态转移, 自动隐藏计时等抽成纯函数, 先做无浏览器单测.
- 新代码尽量独立成模块或 IIFE(可评估 `public/player-controls.js`), 只暴露少量 `init/bind/unbind/destroy` 接口; 若沿用单文件至少用命名空间隔离.
- 自建路径下, 现有为原生 controls 服务的 `vSeekProbe`, `vSwipeDecide`, `SEEK_SETTLE_MS=320` 等探针应停用或只保留在原生回退路径; 触摸事件与 Pointer Events 统一或去重, 避免同一手势触发两套逻辑.
- 自动隐藏用单一定时器; HUD 更新用 `requestAnimationFrame` 合并; 进度条用 CSS 变量/transform 更新, 避免 `timeupdate` 触发整条控制条重排; 拖动中只更新 HUD, 松手提交.
- 短时长视频: 保持单侧最大 60 秒的已确认基线; HUD 显示实际可执行秒数; 若后续体验认为过于敏感, 再单独评估按时长自适应.
- 手势边缘与合成 click: 在视频手势区左右边缘留 16-24px 死区并在模拟器/真机实测, 避免 Android 系统返回手势抢占; 手势松手后抑制一次合成 click, 避免误触 "单击切换控制条".

### 10.5 暂缓与不引入项

- 不把 Playwright WebKit 加入必跑门禁或默认依赖; 继续可选, 非阻塞, 手动执行, 不作为 iOS 验收.
- 第一版不加入音量滑杆, 画中画, 倍速, 双击快进/快退, 长按倍速, 竖滑音量/亮度; Media Session API 作为后续候选.
- 自建路径下不再需要原生 controls 的全屏按钮, 原生进度条, 原生字幕容器随控制条缩放行为; 旧探针只在原生回退路径保留.
- T-20261225-01(字幕菜单三项控件尺寸调整)与本任务分开实施, 明确先后顺序, 分提交验收; 两者都改 `public/app.css`, 避免互相覆盖.

### 10.6 流程与分阶段实施

- 本任务已正式立案并建立 `docs/work/T-20261226-01/` 任务包(brief/status/report/verdict/evidence); 待用户发出实施指令后开始分阶段实施.
- 分阶段实施:
  1. 媒体适配层与状态层(纯函数可单测);
  2. 控制条视图, 进度条与无障碍;
  3. 横滑手势与 HUD;
  4. 全屏与字幕配合;
  5. 平台回退, 回归, 文档收口.
- 验收完成后同步 `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 并按 12.24 惯例归档桌面 `12.25` 文档.

