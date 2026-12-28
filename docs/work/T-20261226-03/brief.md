# T-20261226-03 任务包

任务编号: T-20261226-03

目标: 完成视频全屏舞台收尾优化. 原生全屏与伪全屏共用同一套视频舞台几何: 视频元素占满视口并按比例 contain, 去圆角/阴影/固定留白; 全屏视频播放期间把顶栏, 底栏, 翻页条与鼠标指针纳入同一套显隐状态, 播放静置 3000ms 后整层退场, 交互时整层恢复. 窗口态灯箱与图片灯箱既有构图和顶部信息栏常态不变. 本任务不实现 T-20261226-04 的播放模式功能, 也不改顶栏下载/字幕按钮视觉.

背景摘要: 桌面 12.26 立案计划 `C:\Users\CyLin\Desktop\12.26\T-20261226-03 视频全屏舞台收尾优化-计划文案.md` 已确认三层模型与 T1-T5 参数. 现状 A 版全屏只放大灯箱外壳, 视频仍是约 75%x75% 的圆角卡片; 只有底栏 `#vCtl` 参与自动隐藏, 顶栏 `.ov-top` 与左右翻页条 `.nav` 常驻. T-20261226-01 已提供自建控制层 `window.PlayerControls` 与 `playerGlue`; 本任务在其上收尾.

授权记录: 用户于 2026-12-27 将计划规划, 管理, 增删人员与全局指挥权交予 lead. lead 据此建立本任务包并分派实施与独立复核. 按仓库 AGENTS.md, 本轮不执行 git commit 或 git push, 只保留可交付工作区改动.

允许修改的文件:

- `public/index.html`
- `public/app.css`
- `test/playerstage.mjs` (新建, 专用回归)
- `test/runall.mjs`
- `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/current/BACKLOG.md`
- `docs/work/T-20261226-03/report.md`
- `docs/work/T-20261226-03/evidence/**`

只读范围:

- `server.js`, `src/**`, `config/**`, `logs/**`
- `public/parts.json`, `PROJECT-MAP.md`
- 既有测试 `test/playercontrols.mjs`, `test/playdecode.mjs`, `test/selftest.js`, `test/e2e.mjs` 等
- 桌面计划文案与 `C:\Users\CyLin\Desktop\12.26\播放模式样板\**`
- 对照目录 `H:\Download\对照测试\20261226-01 B版` 只作观感对照, 不改
- `docs/work/T-20261226-04/**`

明确排除的事项:

- 不实现播放模式按钮/面板/连播/随机逻辑, 不改播放模式相关测试.
- 不修改顶栏下载/字幕按钮的视觉样式, 不改 `#vOpen` 文案与结构; 顶栏只加入全屏态整体显隐.
- 不改变窗口态视频灯箱, 图片灯箱的既有构图, 不改顶部信息栏在窗口态的常态.
- 不改变编码, 转封装, HEVC 能力预检与兜底, 字幕正文样式/位置算法/原生 cue 渲染.
- 不改变播放/暂停, 桌面单击, 移动端横滑 seek, 双击/单击语义, 键盘翻页快捷键.
- 不新增第三方依赖, 不新增服务端接口, 不改 `server.js`/`src/**`.
- 不新增主脚本顶层 `function` 声明 (避免触发 `partlint` 与 `parts.json` 失配); 新逻辑放在现有 IIFE/const 对象或 `window.PlayerControls` 模块内.
- 不执行 git commit / git push.

已知候选事实 (基线 `d30729d`, 实施时以当前源码与符号为准):

- [读码] `public/index.html` 内联模块 `window.PlayerControls` 从 `/* T-20261226-01: self-built player control layer` 开始, 到紧随其后的 `</script>` 结束; `test/playercontrols.mjs` 通过这两个锚点切出模块做 vm 单测. 不要改动该起始注释锚点.
- [读码] `createController` 当前只创建 `#vCtl` 与 `#vCtlHud`; 可见性状态为 `visible/userVisible`, 自动隐藏 `AUTO_HIDE_MS=3000`, 过渡约 180ms; `shouldAutoHide` 已覆盖 paused/ended/error/buffering/menuOpen/dragging/focusWithin/pointerOver/gesture; `resolveVisible` 已覆盖暂停/结束/菜单/拖动/焦点/悬停.
- [读码] 当前 `onWaiting` 置 `buffering=true` 并 `syncVisible`; `onPlaying` 清 buffering 后 `scheduleHide`; 已显示时缓冲保持, 原本隐藏时不强制显示. T4 需保持并测试.
- [读码] `.ov-top` 是 `#viewer` 的静态子节点, 不在控制器 DOM 内; `.nav.prev/.next` 同理. `.ov-top` 的 `z-index:2`, `.nav` 为 `3`, `.vctl` 为 `4`.
- [读码] `public/app.css` 的 `.stage` 有 `max-width:calc(100% - 130px); max-height:calc(100% - 90px)`; `.stage video` 有 `max-width:calc(100vw - 130px); max-height:calc(100dvh - 90px); border-radius:8px; box-shadow:...`; `#viewer.vfs-pseudo` 只改 viewer 自身, `#viewer:fullscreen` 只改背景.
- [读码] 字幕菜单 `vSubMenu` 打开时调用 `window.__playerCtl.setMenuOpen(true)`, 关闭时 `closeSubMenu` 调用 `setMenuOpen(false)`. 外部播放器面板 `#vLink` 由 `showOpenLink` / `hideOpenLink` 控制, 当前未通知控制器.
- [读码] `focusablesIn(root)` 目前排除隐藏的 `.vctl`, 但仍会包含 `visibility:hidden` 或 `inert` 的顶栏/翻页按钮; 需要补过滤.
- [读码] 翻页条受 `body.lbnv-hidden` (不可见但可点), `body.lbnv-off` (关闭/不可点/disabled), `body.lbnb` (大条), `body.lbrv` (反转) 设置影响. 全屏整体隐藏必须压过这些规则且不破坏其原有语义.
- [读码] `playerGlue` 位于主脚本末尾, 通过 `onVisibilityChange`/`onLayoutChange` 调 `refreshLift`; `getLiftPx()` 在 `!visible` 时返回 0, 字幕上移已依赖底栏可见性.
- [实测/文档] T-20261226-01 的 `test/playercontrols.mjs` 为 132 条断言; 修改后必须保持通过.

实施口径与已决定事项:

1. 统一控件层的整层退场只作用于自建视频全屏态 (原生容器全屏或伪全屏). 这是依据计划第 1.6, 3.2.3, FR-2.9 与 7.4.5 条: 窗口态顶部信息栏与构图保持常态, 底栏沿用 T-01 的 3000ms 自动隐藏; 退出全屏必须移除全屏整层隐藏状态并恢复窗口态规则. 窗口态不新增顶栏/翻页条自动隐藏.
2. 全屏舞台几何必须同时覆盖原生 `:fullscreen` 与 `.vfs-pseudo`, 且只作用于当前为视频的灯箱; 图片/音频灯箱不应用全屏视频舞台规则. 可由控制器维护 `vfs-video` 类或等价明确状态, 不依赖不确定的 `:has`.
3. 全屏视频舞台: viewer 无安全区 padding 挤压, 舞台宽高 100%, 视频元素宽高 100%, `object-fit:contain`, 去圆角/阴影/固定边距, 背景纯黑. 控件为覆盖层, 不参与舞台排版.
4. 控制器是唯一显隐状态源. 全屏时 `viewer` 增加统一隐藏类 (如 `vchrome-hidden`), 同步隐藏 `.ov-top`, `.nav`, `#vCtl` 与鼠标指针; 隐藏态顶栏与翻页条设置 `inert`, 不接收指针事件, 不进入 Tab 序. 恢复时同一状态移除.
5. 悬停保持 (T3): 底栏区域, 顶栏可交互按钮, 翻页按钮 (交互控件) 可保持; 顶栏空白处只重置计时不保持. 打开的字幕菜单 `#vSubMenu` 与外部播放器面板 `#vLink` 保持显示; 需在打开/关闭两处同步控制器, 不要让 `closeSubMenu(false)` 误清外部面板的保持状态. 建议由一个统一函数根据 `subOpen() || linkOpen()` 计算后通知控制器.
6. 焦点保持: 焦点位于底栏控件, 顶栏可交互控件或翻页按钮时保持显示; `focusablesIn` 必须排除 `[inert]` 祖先与隐藏控件层. 隐藏时若焦点仍在控件层, 应先移出或确保不自动隐藏.
7. 键盘/遥控器任意有效操作唤回整层并重新计时; 暂停, 结束, 出错保持显示; 缓冲按 T4: 已显示保持到恢复播放后再计时, 原本隐藏只显示转圈/进度, 不强制唤回整层.
8. 触屏轻点视频在全屏下切换整层显隐 (隐藏时唤出, 显示时隐藏), 保留 T-01 暂停/结束保持显示与横滑 seek/翻页语义; 桌面单击视频仍是播放/暂停, 鼠标移动唤回.
9. 顶栏, 翻页条与底栏退场/恢复过渡统一约 180ms opacity/visibility, 同步不各自错峰; 尊重 `prefers-reduced-motion`.
10. 字幕正文不受整层隐藏影响; 字幕上移仍只依据底栏可见与几何, 底栏隐藏时回到默认基线; 字幕菜单打开期间整层固定显示; 关闭后若仍在播放重新计时, 暂停则保持.
11. 退出全屏, 关闭灯箱, 切换视频/切到非视频/重置控制器时必须清理全屏整层隐藏类与舞台类, 不遗留不可见但可聚焦的控件或隐藏指针.
12. 用户设置翻页条为隐形/关闭/大条/反转时, 全屏整层隐藏仍不得让隐藏翻页条拦截点击; 恢复可见时原有设置语义保持.

验收标准 (按计划第 7 节设计用例):

- 16:9 视频在 16:9 视口全屏: 视频元素矩形等于视口, 无圆角/阴影/固定留白; 4:3, 21:9 或竖屏视频: 元素占满视口且 `object-fit:contain`, 可见画面保持比例, 至少一方向贴满, 无裁切/拉伸.
- 控件显示与隐藏前后视频矩形位置尺寸一致.
- 原生全屏与伪全屏分别验证, 结果一致; 退出全屏恢复窗口态卡片构图, 顶栏恢复常态.
- 全屏暂停/结束/出错: 顶栏 (标题/大小/下载/字幕), 底栏, 翻页条按设置可见, 舞台满屏.
- 全屏播放静置 3000ms 后: 顶栏, 底栏, 翻页条与鼠标指针全部不可见; 隐藏状态点击原控件位置无动作, Tab 不落入隐藏控件.
- 鼠标移动一次整层同帧恢复, 静止后再一起退场; 悬停底栏/顶栏按钮/翻页按钮期间保持; 顶栏空白移动只重置计时.
- 触屏轻点切换整层; 暂停/结束不自动隐藏; 继续播放后重新计时.
- 字幕菜单全屏可用; 菜单打开超过 3000ms 仍保持; 切轨/延迟/位置/字号正常; 菜单关闭后按播放状态重新计时或保持; 底栏隐藏时字幕回默认基线, 可见时上移避让; 无字幕视频不显示字幕按钮.
- 外部播放器面板打开时整层保持; 关闭后恢复计时; 选择转码/音轨的选择屏不被自动确认 (本任务只保证不误隐藏/不误点).
- 缓冲: 已显示保持到恢复播放后再计时; 原本隐藏只显示转圈/进度, 不唤回整层.
- 拖进度条期间保持, 松手后重新计时.
- 全屏切换视频/字幕轨/退出全屏/关闭灯箱后无残留隐藏类, 无不可聚焦/错位.
- 翻页条设置隐藏/关闭/大条/反转与整体退场叠加无冲突.
- `test/playercontrols.mjs` 既有断言继续通过; 新增 `test/playerstage.mjs` 覆盖上述纯函数与真实浏览器行为; 相关回归与静态检查通过.

检查命令 (实施者至少执行, 完整全量由 lead 在两任务后统一执行):

- `node --check test/playerstage.mjs`
- `node test/playerstage.mjs`
- `node test/playercontrols.mjs`
- `node test/runall.mjs --iso --only=playerstage,playercontrols,selftest`
- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/commentlint.mjs`
- `node test/partlint.mjs`
- `node test/runall.mjs --only=doc`
- `git diff --check`

证据要求:

- 结论标 `[实测]` / `[读码]` / `[推断]` / `[文档]`.
- 实施完成写 `docs/work/T-20261226-03/report.md`, 列出修改文件, 关键实现, 实际命令与结果, 截图/日志路径, 未解决边界.
- 关键截图或运行日志放 `docs/work/T-20261226-03/evidence/`.
- 不写 `verdict.md`; 由独立复核者只读复核后写.

基线提交: `d30729d` (`fix(T-20261226-02): HEVC 无硬解静默无画面预检与兜底`); 工作区干净.
