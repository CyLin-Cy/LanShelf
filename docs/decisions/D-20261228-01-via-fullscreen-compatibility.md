# D-20261228-01 Via 全屏兼容按浏览器侧问题处理

状态: current

日期: 2026-12-28

关联任务: T-20261228-04

## 1. 背景

Via 7.3.3 在 Android WebView 全屏承载态下, 宿主原生层位于 WebView 之上, 产生两类兼容现象:

1. 触摸后出现 Via 原生媒体预览覆盖层 (`Playback speed` / `Picture in picture` / `Lock` / `Orientation` / `1.0X` 与页面标题), 与项目自建顶栏, 底栏和左右翻页按钮重叠.
2. 横屏原生全屏的左右外三分之一竖向拖动分别由 Via 调节亮度/音量; 同时 WebView 内的字幕面板仍按原生方式上下滚动, 同一手势同时触发面板滚动与 Via 音量/亮度调节.

实测在字幕面板上注入 `preventDefault` / `stopPropagation` / `touch-action:none` 只能阻止 WebView 自身滚动, 不能阻止 Via 宿主手势. Via 官方 GitHub (`tuyafeng/Via`) 仅包含多语言 `strings.xml`, 无 Android 客户端源码; 可检索到的资源字符串与 issues 中没有网页侧覆盖/关闭原生手势层的接口或方案, 唯一相关公开设置是全局 `Enable video player gestures`.

## 2. 决定

1. 以上两类冲突属于 Via 浏览器全屏承载方式引起的第三方浏览器兼容问题, 不认定为 LanShelf 项目的设计缺陷.
2. 项目保持自身界面与交互设计, 不为了 Via 的原生覆盖层或私有三等分手势区改动字幕面板位置, 宽度, 手势或控件布局, 也不加入 Via 专用检测与礼让分支.
3. Via 上的用户侧处理: 在 Via `设置 -> 通用 -> 手势` 关闭 `Enable video player gestures` (`启用视频播放器手势`); 关闭后字幕面板上下拖动不再触发 Via 的音量/亮度手势. 需要完整自建全屏控件时, 优先使用 Android Chrome 等非 WebView 宿主浏览器. 松手后 Via 原生覆盖层按钮短暂出现仍属 Via 自身行为.
4. 若未来其他第三方浏览器因自有的中间区域或其他手势区与页面交互冲突, 同样按浏览器兼容问题处理, 不针对单一浏览器做页面设计礼让.

## 3. 影响

- 产品代码, 测试与当前架构契约: 无改动. T-20261228-04 中临时落盘的 `placeMenu` 居中候选, `test/subtitlepos.mjs` C8 与 `docs/current/ARCHITECTURE.md` 条目已于 2026-12-28 16:35 全部回退, 仓库与基线 `9d3b918` 一致.
- 保留 T-20261228-03/T-20261228-04 任务包与证据, 不实施任何页面侧 Via 适配.
- 不改 Via 安装包, 不依赖逆向修改闭源客户端.

## 4. 验证

- `git status --short`: 仅未跟踪任务包 `docs/work/T-20261228-03/` 与 `docs/work/T-20261228-04/`.
- `git diff --stat`: 空.
- `[实测]` 关闭 Via `Enable video player gestures` 后, 同样面板内上下拖动只滚动列表, 媒体音量保持 `11/15` 不变, 无音量 HUD; 对照记录见 `docs/work/T-20261228-04/report.md` 第 5 节与 `evidence/`.
- `[实测]` 项目原右侧面板定位 (`x=2117..2712` 物理像素) 已恢复并保留为最终状态.
