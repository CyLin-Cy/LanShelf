# T-20261226-03 实施报告

任务编号: T-20261226-03
报告类型: 实施完成报告(待独立复核)
基线提交: `d30729d` (工作区改动未提交)
最后更新时间: 2026-12-27

## 1. 修改文件

生产代码:

- `public/index.html`
  - `window.PlayerControls` 模块新增纯函数 `resolveStage(st)`: `videoFullscreen = fullscreen && video`, `chromeHidden = videoFullscreen && !visible`.
  - `createController` 新增状态 `chromeHover`, `chromeHidden`, `mediaIsVideo` 及 `bufSpin`/`topBar`/`navBtns` 引用; `applyChrome()` 根据 `resolveStage` 切换 `#viewer` 的 `.vfs-video`/`.vchrome-hidden`/`.vfs-native`, 对顶栏与左右翻页按钮设置/移除 `inert`, 并在全屏视频原本隐藏时显示/隐藏 `.vctl-bufspin` 转圈.
  - `.vfs-native` 在 `applyChrome()` 中由 `fsElement() === viewer` 实时镜像, 让原生全屏与伪全屏共用同一组几何规则, 同时使本机自动化 Chrome 的原生状态垫片能驱动同一 CSS 几何路径.
  - `syncVisible()` 在全屏视频出错时强制整层可见; 隐藏时 `hideHudNow()` 并 blur 位于顶栏/底栏/翻页条内的焦点; 每次可见性变化同步 `applyChrome()`.
  - 焦点: `viewer` 级 `focusin`/`focusout`, 仅底栏 `#vCtl`, 顶栏按钮 `.ov-top button`, 翻页条 `.nav` 算控件层焦点; `:focus-visible` 才算保持.
  - 悬停: 底栏沿用 `pointerOver`; 全屏视频下悬停顶栏按钮或翻页按钮置 `chromeHover` 并保持; 顶栏空白与视频区域只经 `viewer pointermove` 重置计时.
  - 触屏轻点沿用 `toggleControls()` 切换整层; 键盘任意操作在全屏视频态调用 `wake()`.
  - `setVideoKind(on)` 由 `showCurrent()` 在 `reset()` 后调用; 非视频内容时退出伪全屏并调用 `document.exitFullscreen` 退出原生全屏, 清除视频舞台与整层隐藏状态.
  - `destroy()`/`onViewerClose()` 清理 `.vfs-native`/`.vfs-video`/`.vchrome-hidden`/`vfs-pseudo` 与 `inert`; `onViewerClose()` 退出原生/伪全屏并刷新.
  - 主脚本新增 `syncPlayerOverlayHold()` (`const` 箭头函数, 非顶层 function 声明), 统一 `setMenuOpen(subOpen() || (vLink && !vLink.hidden))`; `closeSubMenu`, `vSubBtn.onclick`, `showOpenLink`, `fillOpenLink`, `hideOpenLink` 均改为调用它, 字幕菜单与外部播放器面板互不误清保持状态; `closeViewer()` 增加 `hideOpenLink()` 清理.
  - `focusablesIn(root)` 排除 `[inert]` 祖先内元素 (同时保留 T-01 的隐藏 `.vctl` 过滤).
  - `playerGlue.init()` 改用 `syncPlayerOverlayHold()`.
- `public/app.css`
  - 末尾追加 T-03 规则: 仅 `#viewer.vfs-video` 且 `.vfs-pseudo`/`.vfs-native`/`:fullscreen` 时 viewer 纯黑无 padding/backdrop, `.stage` 与 `.stage video` 100% 宽高, `object-fit:contain`, 去圆角/阴影/固定最大宽高; 原生与伪全屏共享同一组选择器.
  - `.ov-top` 与 `.nav.prev/.next` 在 `.vfs-video` 下统一约 180ms opacity/visibility 过渡; `.vchrome-hidden` 下 opacity 0/visibility hidden/pointer-events none/cursor none, 特异性高于翻页条隐形/关闭/大条/反转/拖动规则.
  - `.vctl-bufspin` 全屏隐藏态缓冲转圈样式 (居中, z-index 3, pointer-events none, 复用 `sp` 动画).
  - `prefers-reduced-motion: reduce` 下移除顶栏/翻页条过渡.

测试与文档:

- `test/playerstage.mjs` (新建): 纯函数 `resolveStage`/`shouldAutoHide`/`resolveVisible` 单测 + CSS 规则对拍 + 临时隔离实例 + headless Chrome 真实交互回归, 共 191 条断言.
- `test/runall.mjs`: 在 `playercontrols` 后登记 `playerstage`.
- `test/README.md`: 新增 `playerstage.mjs` 说明行.
- `docs/current/ARCHITECTURE.md`: 追加 T-20261226-03 契约说明.
- `docs/current/BACKLOG.md`: 追加 T-20261226-03 收口记录.
- `docs/work/T-20261226-03/report.md`, `status.md`, `evidence/playerstage-final.log`, `evidence/playercontrols-final.log`, `evidence/targeted-regression.log`.

未修改: `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`, 既有 `test/playercontrols.mjs`, `test/playdecode.mjs`, `test/selftest.js`, `test/e2e.mjs` 等.

## 2. 关键实现与取舍

1. **全屏视频舞台仅在全屏视频态生效**: 由控制器 `resolveStage` 决定 `.vfs-video`; 窗口态视频/图片灯箱保持原有 `.stage`/`.stage video` 圆角, 阴影, 最大宽高与顶部常态. 退出全屏后 `applyChrome()` 立即移除舞台/隐藏类并恢复窗口态规则.
2. **原生与伪全屏共用几何**: 控制器把 `document.fullscreenElement === viewer` 镜像为 `.vfs-native`; CSS 同时列出 `.vfs-pseudo`, `.vfs-native`, `:fullscreen`, 避免两套样式漂移.
3. **统一控件层状态源**: `visible` 仍由控制器 `resolveVisible` 决定, `applyChrome` 据此派生 `.vchrome-hidden`; 顶栏与翻页条 `inert` + `pointer-events:none`; 隐藏时主动 blur 控件层焦点; `focusablesIn` 过滤 `[inert]`.
4. **菜单/面板保持合并**: `syncPlayerOverlayHold()` 统一计算字幕菜单与外部播放器面板的保持状态, 修复"关闭字幕菜单误清外部面板保持"的潜在冲突; `closeViewer()` 同时 `hideOpenLink()` 防止遗留.
5. **T4 缓冲**: 已显示时 `onWaiting` 置 `buffering` 后 `shouldAutoHide` 为 false 保持显示, `onPlaying` 清缓冲并重新计时; 原本隐藏时只在 `.vfs-video && buffering && !visible` 显示 `.vctl-bufspin`, 不改变 `visible`, 恢复播放后转圈消失且控件保持隐藏.
6. **全屏出错**: 全屏视频 `error` 时控制器将 `want` 覆盖为 true 保持整层可见; 窗口态仍沿用 T-01 的 `resolveVisible(error) -> false` 规则, 不改动既有纯函数语义.
7. **切到非视频自动退出视频全屏**: `setVideoKind(false)` 退出伪全屏并请求 `exitFullscreen`; 图片/音频回到窗口态灯箱构图, 避免仅视频可用的全屏状态困住图片.
8. **不新增主脚本顶层 function 声明**: 新逻辑置于 `window.PlayerControls` 模块与 `playerGlue`/`const syncPlayerOverlayHold`, `partlint` 保持通过, `parts.json` 未改.
9. **原生全屏自动化限制**: 本机自动化 Chrome (headless 与 headful 探针均验证) 对 `requestFullscreen` 返回 `TypeError: not granted`; `test/playerstage.mjs` 在无法真实进入原生全屏时使用 `document.fullscreenElement` + `fullscreenchange` 原生状态垫片, 由控制器真实设置 `.vfs-native`, 实际计算并断言全屏舞台几何/显隐/切换/退出. 真实用户浏览器中的 `:fullscreen` 与 `.vfs-native` 由同一控制器状态驱动, CSS 对拍确保两者同组规则.

## 3. 实际执行的检查 [实测]

| 检查 | 结果 |
| --- | --- |
| `node --check test/playerstage.mjs` | 通过 |
| `node test/playerstage.mjs` | 191 passed / 0 failed (`evidence/playerstage-final.log`) |
| `node test/playercontrols.mjs` | 132 passed / 0 failed (`evidence/playercontrols-final.log`) |
| `node test/runall.mjs --iso --only=playerstage,playercontrols,playdecode,selftest,e2e,cssvar` | 6/6 通过, 总耗时 8m10s (`evidence/targeted-regression.log`): playercontrols 132/0, playerstage 191/0, playdecode 35/0, selftest 292/0, cssvar 8/0, e2e 34/0 |
| `node test/runall.mjs --only=doc` | 6/6 通过 (commentlint/fwlint/versionlint/themelint/partlint/changeloglint) |
| `node test/fwlint.mjs` | 869 文件零全角 (报告标点修正后复跑, 见 `evidence/doc-final.log`) |
| `node test/bomlint.mjs` | 852 文件无 BOM (报告标点修正后复跑) |
| `node test/commentlint.mjs` | 0 违规 |
| `node test/partlint.mjs` | 3 项通过, 0 违规, 顶层函数 729 个均有标记 |
| `git diff --check` | 通过 |

说明: 本任务收口前的定向回归已覆盖播放器相关与主要 UI 套件. 后续 T-20261226-04 实施完成后, lead 已执行完整隔离全量 `node test/runall.mjs --iso`: 92/92 通过, 0 失败, 0 跳过, 28m33s, exit 0 (日志见 docs/work/T-20261226-04/evidence/iso-full.log), T-03 的 playerstage 191/0 与 playercontrols 132/0 在全量中继续通过.

独立复核首轮 [RETURN] 仅指出本报告自身混入全角顿号导致 fwlint 失败 (产品代码与测试无阻塞缺陷). 已把报告内 27 处 U+3001 改为 ASCII 逗号并复跑 `node test/fwlint.mjs` (869 文件零全角, exit 0), `node test/bomlint.mjs` (852 文件无 BOM, exit 0), `node test/runall.mjs --only=doc` (6/6 通过, 日志 `evidence/doc-final.log`).

## 4. 覆盖范围摘要 (playerstage 191 断言)

- 纯函数: `resolveStage` 4 种组合与空快照; `shouldAutoHide`/`resolveVisible` 既有语义 (含 T4 buffering 与 error).
- CSS 对拍: 原生 `.vfs-native`/`:fullscreen` 与伪全屏 `.vfs-pseudo` 同组几何规则; 隐藏态 opacity/visibility/pointer-events/cursor; reduced-motion.
- 桌面 1305x900: 窗口态视频卡片构图/顶部常态/底栏 3000ms 自动隐藏/矩形不变; 原生全屏 (垫片) 下暂停整层可见, 播放静置 3000ms 后顶栏/底栏/翻页条/指针整层退场, 矩形与可见态完全一致, Tab 不落入隐藏控件, 旧控件位置不可点, 原始鼠标按下唤回整层, 隐藏视频中心单击暂停并唤回, 再次单击恢复播放并重新计时, 键盘任意键唤回并重置计时, 悬停底栏/顶栏按钮/翻页按钮保持而顶栏空白只重置计时, 焦点保持与 blur 后恢复计时, 拖进度保持, 松手隐藏, 字幕菜单打开保持并上移字幕, 关闭菜单并离开按钮后隐藏且字幕回默认基线, 外部播放器面板保持且字幕菜单关闭不误清, 退出全屏恢复窗口态卡片/圆角/阴影/最大宽高/光标与顶部常态, 切视频沿用全屏舞台与隐藏, 切图片自动退出全屏并恢复窗口态/底部控件隐藏且 inert, 全屏视频出错保持整层可见且 3000ms 不隐藏, 关闭灯箱清理全部类/inert/指针.
- 伪全屏移动触摸 794x361: 全屏舞台矩形等于视口/16:9 contain 高度贴满/纯黑无 padding/无圆角阴影; 暂停整层可见; 触屏轻点隐藏/恢复整层且矩形不变; 暂停时轻点不隐藏; 暂停隐藏时自动唤回整层; 恢复播放后 3000ms 自动隐藏; 隐藏态横滑 seek 仍显示 HUD 且不唤回控件, 松手提交不翻页; T4 已显示缓冲保持/无额外转圈/恢复播放后计时/隐藏态缓冲只显示转圈不唤回/恢复后转圈消失; 自然播完整层可见并保持, 重播按钮, 重播后重新计时隐藏; 伪全屏字幕菜单保持, 挂载外挂字幕, 字幕上移/隐藏回基线/再次轻点唤回上移; 外部播放器面板保持; 翻页条隐形/关闭/大条/反转与整层隐藏叠加 (隐藏时不可拦截点击, 显示时保留原设置语义); Escape 退出伪全屏恢复窗口态矩形/圆角/顶部常态; 关闭灯箱清理干净.
- 全程页面未捕获异常: 0.

## 5. 未解决边界与残余

- 真实用户浏览器中的原生 Fullscreen API 全屏画面未在本机自动化环境直接触发 (自动化 Chrome 拒绝授权); 已用原生状态垫片 + `.vfs-native` 实际几何 + CSS 对拍覆盖, 建议人工在正常 Chrome 窗口点击一次全屏确认观感.
- 未在真实 Android 模拟器 Via 上复测全屏观感 (本轮无模拟器进程); 伪全屏几何与触屏行为由移动触摸仿真覆盖.
- 窗口态顶栏与翻页条保持常态不参与自动隐藏, 这是按计划第 1.6, 3.2.3, FR-2.9, 7.4.5 条确定的实施口径 (全屏整层退场仅作用于全屏视频态).
- 未执行 git commit / git push (本轮用户未明确要求).
