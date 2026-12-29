# T-20261228-04 任务包

任务编号: T-20261228-04
任务名称: Via 全屏字幕面板滚动与音量手势冲突
基线提交: 9d3b918 (HEAD, 工作区只含未跟踪任务包 docs/work/T-20261228-03 与 T-20261228-04)
负责人: lead

## 目标

解决 Via 7.3.3 在原生全屏播放时, 字幕面板内上下拖动滚动列表与 Via 宿主右侧上下拖动调音量同时触发的问题; 在保持 Via 原生全屏和自建控件路径不变的前提下, 给出并验证针对性的菜单定位修复, 同步回归测试与当前契约.

## 背景摘要

- 用户报告: Via 全屏播放时右侧上下拖动是 Via 音量手势, 项目 `#vSubMenu` 字幕面板上下滚动同场触发, 两者打架. 测试视频 `G:\0.测试\金无间.2023.BluRay.1080p.Remux.AVC.TrueHD.7.1.2-SONYHD.mkv`; 同目录另有 2 个 mkv 与 53 个 `.srt` 外挂字幕.
- 上一项问题 (Via 原生媒体预览覆盖层与自建控件重叠) 用户已明确保持现状, 不做改动.
- 前序结论 (T-20261228-03): Via 原生层在 WebView 之上, CSS/JS 无法控制; Via UA 与 Chrome 相同. 本任务转向字幕面板滚动与宿主手势的具体冲突.

## 允许修改的文件

- `docs/work/T-20261228-04/**`: 任务包, 报告, 证据, 探针页与静态探针服务脚本.

> 2026-12-28 16:35 +08:00 更正: 甲方指出尚未批准修改产品代码. 本任务只保留调研, 候选原型验证记录与证据; 正式代码/测试/契约不得在未获批准时改动. 此前临时落盘的 `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md` 改动已全部回退.

## 只读范围

- `docs/work/T-20261228-03/**`, `public/app.css`, 其余 `src/`, `server.js`, `config/`, 现有账号与测试.
- 真实 LanShelf 8787 服务, 8903 样板静态服务与模拟器状态.

## 明确排除的事项

- 不修改前一项 Via 原生覆盖层与自建控件冲突的既定现状.
- 未经甲方明确批准, 不修改 `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md` 及其他产品文件.
- 不修改 `public/app.css`, `server.js`, 配置, 账号, 既有任务包 T-20261228-03 与 8903 样板.
- 不 commit, 不 push.

## 已知候选事实

- `[读码]` `#vSubMenu` 是 `#viewer` 内的 `.vmenu.ov-submenu`, CSS 为 `position:fixed`, `overflow-y:auto`, `touch-action:pan-y`, `overscroll-behavior:contain`; 项目只有 video 上的 Pointer Events seek/tap 手势, 菜单自身依赖 WebView 原生滚动.
- `[读码]` `placeMenu(menu, btn)` 在打开菜单时计算 left/top/max-height, 原先 `#vSubMenu` 始终右对齐到 `#vSub` 按钮 (`r.right - w`).
- `[实测]` 前序 T-20261228-03 已确认 Via 原生层不可被网页 CSS/JS 覆盖; Via 7.3.3 的 `Enable video player gestures` 开关只控制滑动调进度/亮度/音量.
- `[推断]` Via 原生全屏可能按屏幕横向分区处理亮度/音量; 若菜单避开这些分区, 可以不改 Via 设置而恢复面板独立滚动.

## 验收标准

1. 用给定测试视频在模拟器 Via 7.3.3 真实 8787 页面复现冲突: 全屏右对齐字幕面板内上下拖动时, 面板滚动且 Via 音量 HUD 出现, Android 媒体音量发生变化.
2. 证明网页侧无法阻止宿主手势: 在面板注入 `preventDefault`/`stopPropagation`/`touch-action:none` 后, 面板自身滚动被阻止但 Via 音量仍变化.
3. 记录 Via 设置 `Enable video player gestures` 关闭对照与手势分区测量.
4. 实现最小修复: 仅 Via 原生横屏全屏且字幕菜单内容超高需要滚动时, 菜单水平居中并限制宽度在屏幕中三分之一内; 短菜单, Chrome 与窗口态保持原定位.
5. `test/subtitlepos.mjs` 新增 Via 对照用例并通过; 真实 Via 页面加载更新后的代码后复验: 居中面板内拖动只滚动, 音量不变, 无音量/亮度 HUD.
6. 同步 `docs/current/ARCHITECTURE.md`, 写 `report.md` 与 `evidence/README.md`; 静态门禁通过.

## 检查命令

- `node test/subtitlepos.mjs`
- `node test/playmodes.mjs` (placeMenu 共用菜单回归)
- `node test/fwlint.mjs`, `node test/bomlint.mjs`, `node test/runall.mjs --only=doc`
- `git diff --check`, `git status --short`

## 证据要求

- 证据保存在 `docs/work/T-20261228-04/evidence/`: 冲突前后截图, 注入反证截图, 设置开关对照截图, 分区探针截图, 正常模式 `window.via` 探针截图, 真机复验截图与关键 `uiautomator` XML.
- 结论标注 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 不写账号口令; 不新增或修改 LanShelf 账号.
