# T-20261228-03 任务包

任务编号: T-20261228-03
任务名称: Via 全屏兼容独立样板与模拟器实测
基线提交: 9d3b918 (HEAD, 工作区干净)
基线哈希: 9d3b918
负责人: lead

## 目标

用户 2026-12-28 同意先做独立样板并在 Via 上测试. 在 `docs/work/T-20261228-03/sample/` 下制作不改正式播放器的独立 HTML 样板, 同场对照三种全屏方式:

1. 基线 `requestFullscreen(#viewer)`: 复现 Via 原生媒体预览层与项目自建控件冲突.
2. 候选 A `.vfs-pseudo`: 不调用 `requestFullscreen()`, 用项目同款伪全屏与自建控件骨架, 验证是否避开 Via 原生层以及实际视口, 旋转, 返回键, 触摸表现.
3. 候选 B 原生 `<video controls>` + `video.requestFullscreen()`: 作为 Via 回退原生模式时的观感对照.

在 `OnePlus_Ace5` 模拟器的 Via 7.3.3 中实测并保存截图/界面树/日志与报告. 不修改正式播放器代码, 测试与当前契约.

## 背景摘要

- 上一轮只读排查 [实测]: Via 7.3.3 在容器 `requestFullscreen()` 全屏态下触摸会显示 Android 原生覆盖层(节点 `android.app.Dialog | 媒体预览`, 含 Playback speed/1.0X, Picture in picture, Lock, Orientation 与页面标题), 与项目自建顶栏/翻页条/底栏重叠; 播放/暂停状态错相, 点击重叠区触发系统画中画. Via 窗口态与桌面 Chrome 正常.
- 根因 [读码 + 实测]: 项目在 Via/Chromium 走自建控件 `custom`, `v.controls=false`, 全屏优先对 `#viewer` 调 `requestFullscreen()`; Via 作为 WebView 宿主用自带全屏承载层呈现, 原生层位于 WebView DOM 之上, CSS/JS/controls=false 无法控制.
- 候选方案 [推断]: Via 上跳过 `requestFullscreen()`, 直接走项目已有 `.vfs-pseudo`/`enterPseudoFs()`; 代价是可能保留 Via 工具栏/状态栏, 旋转/返回键需验证.

## 允许修改的文件

- `docs/work/T-20261228-03/**` (任务包, 样板页, 静态服务脚本, 视频夹具, 证据截图/日志, report.md).

## 只读范围

- `public/index.html`, `public/app.css` (仅参考结构与 CSS, 不复制正式代码改动).
- `docs/current/**`, 现有测试与任务包.

## 明确排除的事项

- 不修改 `public/index.html`, `public/app.css`, `test/**`, `docs/current/**`, `server.js`, 配置或现有任务包.
- 不接入真实 `127.0.0.1:8787`/局域网 8787 服务, 不新增或修改 LanShelf 账号.
- 不 commit, 不 push.
- 不基于样板直接落正式修复; 样板结论只作为是否推进及选 A 或 B 的依据.

## 已知候选事实

- [实测] Via 7.3.3 (mark.via, WebView/Chromium 124) 真实全屏出现 `媒体预览` 与原生覆盖层; 窗口态正常. 证据: 上一轮只读排查对话; 任务包尚无该轮落盘证据.
- [读码] 正式项目 `detectPlayerMode()` 对官方 Chromium/Android(含 Via) 返回 custom; `toggleFullscreen()` 先调 `viewer.requestFullscreen()`, 失败才 `enterPseudoFs()`; `.vfs-pseudo{position:fixed;inset:0;width:100vw;height:100dvh;z-index:100;background:#000;padding:0}`.
- [文档] T-20261226-01 只验证过 Via 容器全屏 API 成功, 旋转与返回键退出, 未在 Via 全屏内触摸观察原生覆盖层.

## 验收标准

1. 样板为独立 HTML, 不依赖正式服务与登录; 三模式可切换, 内含真实可播放 H.264 MP4 和代表性自建 UI(顶栏, 左右翻页, 底部进度条与控制按钮, 底部字幕与顶/底渐变).
2. Via 基线: 进入容器全屏并触摸后可见 Via 原生覆盖层/媒体预览, 与项目控件冲突复现.
3. Via 候选 A: 进入 `.vfs-pseudo` 后触摸/播放/暂停/结束均不出现 Via `媒体预览` 与 Playback speed/Picture in picture/Lock/Orientation 节点; 自建控件, 字幕, 翻页触摸正常; 记录 UA, WebView bounds, 横竖屏与返回键表现.
4. Via 候选 B: 记录原生控件全屏的实际表现, 供 A 不合格时决策.
5. 证据落盘到 `docs/work/T-20261228-03/report.md` 与 `evidence/`; 临时静态服务与模拟器关闭, 工作区只新增 `docs/work/T-20261228-03/**`.
6. 新增文本文件通过 `test/fwlint.mjs` 与 `test/bomlint.mjs`; `git diff --check` 通过.

## 检查命令

- `node docs/work/T-20261228-03/sample/serve.mjs` (临时静态服务, 端口 8903)
- `adb -s emulator-5554 ...` 操作与取证
- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/runall.mjs --only=doc`
- `git status --short`, `git diff --check`

## 证据要求

- `evidence/` 内保留 Via 基线/候选 A/候选 B 截图, 关键 `uiautomator` 界面树, 日志与命令输出; `report.md` 结论标注 `[实测]`/`[读码]`/`[推断]`.
- 不记录任何账号口令; 本任务不登录正式服务, 不新增测试账号.

## 当前边界说明

- 本轮只交付样板与实测结论, 不写 `verdict.md`; 如需独立复核由后续验收者只读复核后写入.
