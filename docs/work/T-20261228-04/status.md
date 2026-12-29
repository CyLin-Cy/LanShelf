# T-20261228-04 状态

任务编号: T-20261228-04
当前状态: stopped
当前负责人: lead (甲方决定: Via 浏览器兼容问题, 项目不做改动; 任务收口)

## 重要说明

- 甲方在 2026-12-28 16:31 左右指出尚未批准修改产品代码.
- 2026-12-28 16:35 +08:00 已回退 `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md` 到基线 `9d3b918`; 当前 `git diff --stat` 为空, 工作区只新增未跟踪任务包 `docs/work/T-20261228-03` 与 `docs/work/T-20261228-04`.
- 后续在甲方明确批准前, 不修改任何产品代码, 测试或当前契约.
- 甲方 2026-12-28 16:55 决定: 以上问题均属 Via 软件全屏承载兼容问题, 不关项目的事; 最有效方法是关闭 Via 全屏手势; 项目按自身设计走, 不刻意礼让单一浏览器, 也不因其它浏览器可能在中间设置手势而改动. 决策记录 `docs/decisions/D-20261228-01-via-fullscreen-compatibility.md`.

## 已完成的调研与证据

- 读取仓库约定, 当前架构与冲突台账; 确认素材 `G:\0.测试` (3 个 mkv, 53 个 srt), 8787/8903 服务运行中.
- 在 `OnePlus_Ace5` / `emulator-5554`, Via 7.3.3, 真实 `http://192.168.0.150:8787/#备份 (G:)/0.测试` 页面用 `金无间...mkv` 复现: 右对齐字幕面板内上拖, 面板滚动且 Via 音量 HUD `100%`, Android 媒体音量 `11/15 -> 15/15`.
- 运行时注入反证: `#vSubMenu` 上 capture `touchstart/touchmove/pointerdown/pointermove` 监听全部 `preventDefault`/`stopPropagation`, 加 `touch-action:none`; 面板 `scrollTop` 保持 0, 但 Via 音量仍 `11/15 -> 15/15` 并出现 HUD. 网页侧无法阻止宿主手势.
- Via 设置对照: `Settings > General > Gestures > Enable video player gestures` 临时关闭后, 同一面板内拖动只滚动列表 (顶部 -> `01..11`), 音量保持 `11/15`, 无音量 HUD; 松手后 Via 的 1.0X/锁屏/画中画图标仍短暂出现约 3 秒后自动消失. 已恢复 ON.
- 手势分区测量 (2780x1264 物理): 左侧 `x=200`/`x=900` 出现 Via 亮度 HUD `76%`/`100%`; 右侧 `x=1950/2050/2150` 媒体音量 `8 -> 15`; 中间 `x=1100..1850` 无亮度/音量变化. 边界与左/中/右各三分之一吻合.
- 正常模式探针: 关闭 Via 网页调试后, 探针页确认 `window.via` 仍存在 (object, keys `via,via_gm`, methods `addon,cmd,download,getInstalledAddonID,postMessage,record,toast`).
- Via 官方 GitHub 核查 (2026-12-28): 仓库仅含 README 与多语言 `strings.xml`, 无 Android 源码; 字符串只有全局 `enable_video_player_gestures` 与手势名称标签; issues (#1177/#1088/#1268/#912/#896 等) 无网页侧覆盖/关闭宿主手势层的方案; 见 `evidence/via-github-research.md`.
- 候选修复原型 (仅临时落盘验证, 已回退): `placeMenu` 对 `#vSubMenu` 在 `window.via` 存在, `vEl` 带 `.vfs-native`, 横屏且菜单内容高度超过 `innerHeight - 16` 时, 限制宽度 `max(168, floor(innerWidth/3)-16)` 并水平居中; 短菜单, Chrome 与窗口态保持原定位.
- 候选原型临时落盘期间检查: `node test/subtitlepos.mjs` 82 passed / 0 failed; `node test/playmodes.mjs` 334 passed / 0 failed; `fwlint` 907 文件零全角; `bomlint` 890 文件无 BOM; `runall --only=doc` 6/6; `git diff --check` 通过. 这些结果对应临时补丁, 不代表当前仓库含修复.
- 候选原型临时落盘期间的真机 Via 复验: 53 条外挂字幕面板居中到 x=1095..1690 物理像素; 面板内上拖只滚动 (顶部 -> `01..11`), 音量 `8/15` 不变, 拖动期间无 Via 覆盖层标记; 松手后两侧出现短暂覆盖层图标. 补丁回退后已重新加载 8787 页面, 面板恢复右侧 x=2117..2712.
- 证据已落盘至 `docs/work/T-20261228-04/evidence/shots` 21 张与 `evidence/ui` 9 份 XML.
- 环境收尾: 探针标签页已关闭 (Via 恢复 3 个标签), 临时 8904 服务已停, adb forward 已清, 临时目录已清理; Via `Enable video player gestures` 已恢复 ON, `Enable webpage debugging` 已关闭; 媒体音量 11/15; 模拟器保持全屏并打开原始右侧字幕面板; 8787/8903 服务保留运行.

## 决定与边界

- 甲方决定不做任何页面侧改动; 候选居中方案不采用, 正式代码/测试/契约保持基线, 不保留 Via 专用分支.
- Via 侧处理: 用户关闭 `Enable video player gestures` (`启用视频播放器手势`) 或换用 Android Chrome 等非 WebView 宿主; 不修改 Via 客户端本体.
- 松手后 Via 覆盖层按钮短暂出现属于 Via 既有行为, 不在项目侧处理.
- 未做独立验收; 本任务包无 verdict.md.

## 下一步

- 无. 任务停止, 不改产品代码; 仅保留调研, 证据与决策记录. 未 commit, 未 push.

最后更新时间: 2026-12-28 17:00 +08:00
