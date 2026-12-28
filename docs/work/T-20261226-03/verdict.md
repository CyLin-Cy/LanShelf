# T-20261226-03 独立复核结论

任务编号: T-20261226-03

复核者: t03-reviewer (独立只读复核)

复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (工作区改动未提交)

结论: **[PASS] 接受** (首轮 [RETURN] 的唯一阻塞项 D1 已修复并经复审确认; 产品实现, 测试与回归未发现阻塞性功能缺陷.)

最后更新时间: 2026-12-27 02:17 +08:00

## 1. 结论摘要

- 产品改动 (`public/index.html`, `public/app.css`, `test/playerstage.mjs`, `test/runall.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`) 经读码与实测, 满足 brief 与桌面计划的 FR-1..FR-4, T1..T5, 验收 7.1..7.5 的功能口径; 未发现阻塞性产品缺陷.
- 首轮 [RETURN] 的唯一阻塞项 D1 (`docs/work/T-20261226-03/report.md` 自身 27 处全角顿号导致 fwlint 退出 1, doc 5/6, 且报告证据表过期) 已由 lead 修复: 27 处 U+3001 全部改为 ASCII 逗号, 证据表 fwlint/bomlint 行更新并补充复审说明.
- 复审实测: `node test/fwlint.mjs` 退出 0 (869 文件零全角), `node test/bomlint.mjs` 退出 0 (852 文件无 BOM), `node test/runall.mjs --only=doc` 退出 0 (6/6), `node --check test/runall.mjs` 退出 0, `git diff --check` 退出 0.
- 复审范围确认: `public/index.html`, `public/app.css`, `test/playerstage.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 的 mtime 与 numstat 与首轮复核时一致, 产品代码与测试逻辑未变; `test/runall.mjs` 仅新增 `GROUPS.ui` 中的 `'playerstage'` (采纳首轮非阻塞建议 N4). 首轮已完成的 Chrome 套件结果 (playerstage 191/0, playercontrols 132/0, 定向隔离 5/5, playdecode 35/0) 继续有效.
- 结论: [PASS] 接受. 首轮非阻塞项 N1..N7 保留为附注/残余风险, 不阻塞验收.

## 2. 审查范围

必读文档 (已完整读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261226-03/brief.md`, `status.md`, `report.md`, `evidence/*.log`
- 桌面计划 `C:\Users\CyLin\Desktop\12.26\T-20261226-03 视频全屏舞台收尾优化-计划文案.md`
- 可用技能/工具: 本会话技能目录无与 LanShelf 播放器或测试相关的专用技能; 使用本机 shell, 读码工具, 系统 Node 与 Chrome 完成复核.

工作区改动 (`git status --short`):

- 修改: `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, `public/app.css`, `public/index.html`, `test/README.md`, `test/runall.mjs`
- 新增未跟踪: `test/playerstage.mjs`, `docs/work/T-20261226-03/**`; 另有他任务 `docs/work/T-20261226-04/**` 未触碰
- 未修改: `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`, 既有测试文件; 未执行 commit/push

代码审阅重点:

- `public/index.html` 内联 `window.PlayerControls`: `resolveStage`, `createController` 的 `applyChrome`/`syncVisible`/`resetState`/`bind`/`mount`/`destroy`/`setVideoKind`/`onViewerClose`/`enterPseudoFs`/`exitPseudoFs`/`onFsChange`/`getLiftPx`, 焦点/悬停/键盘事件绑定
- 主脚本: `syncPlayerOverlayHold`, `closeSubMenu`, `vSubBtn.onclick`, `hideOpenLink`, `fillOpenLink`, `showOpenLink`, `applyOpenInfo`, `showCurrent`, `closeViewer`, `focusablesIn`, document keydown, `playerGlue`
- `public/app.css`: `.stage`, `.stage video`, `.ov-top`, `.nav*`, `body.lbnv-*`/`lbnb`/`lbrv`, `.vctl*`, `#viewer.vfs-pseudo`/`:fullscreen`, `@keyframes sp`, reduced-motion, 末尾新增 T-03 规则
- 既有与新增测试, 以及读取 `public/app.css`/`public/index.html` 的其它测试的字面断言

## 3. 实际命令与结果 [实测]

全部按串行执行, 未与其它测试并行; 端口 8976/9394/8977/9395 在运行前均为空闲; 临时探针脚本只写在 `%TEMP%\t03probe\`, 结束后已删除, 并核对无残留监听端口, 无残留 `ls-playerstage-*`/`fb-ps-chrome-*`/`t03-probe-*` 临时目录.

| 命令 | 结果 |
| --- | --- |
| `git status --short` / `git diff --stat` / `git diff --check` | 改动文件与 brief 允许范围一致; `git diff --check` 退出 0 |
| `node test/playerstage.mjs` | 退出 0, 196.6s, `RESULT playerstage: 191 passed / 0 failed`; 日志显示 `native fullscreen mode: shim (requestFullscreen rejected in this automated browser; ...)`; 无未捕获页面异常 |
| `node test/playercontrols.mjs` | 退出 0, 77.4s, `RESULT playercontrols: 132 passed / 0 failed` |
| `node test/runall.mjs --iso --only=playerstage,playercontrols,selftest,e2e,cssvar` | 退出 0, 434.8s (7m14s), `COUNTS selected=5 passed=5 failed=0 skipped=0`: selftest 292/0, playercontrols 132/0, playerstage 191/0, cssvar 8/0, e2e 34/0 |
| `node test/playdecode.mjs` | 退出 0, 56.1s, `RESULT playdecode: 35 passed / 0 failed` |
| `node test/fwlint.mjs` | 首轮: 退出 1, `全角 27 处, 分布在 1 个文件: docs/work/T-20261226-03/report.md`. 复审 (D1 修复后): 退出 0, `[ok] fwlint 869 文件, 零全角` |
| `node test/runall.mjs --only=doc` | 首轮: 退出 1, 5/6 通过, 失败 fwlint. 复审: 退出 0, 6/6 通过, `COUNTS selected=6 passed=6 failed=0 skipped=0` |
| `node test/bomlint.mjs` | 首轮: 退出 0, 851 文件无 BOM. 复审: 退出 0, 852 文件无 BOM |
| `node --check test/runall.mjs` | 复审: 退出 0 |
| `node test/commentlint.mjs` | 退出 0, 扫描 176 个文件, 违规 0 处 |
| `node test/partlint.mjs` | 退出 0, 3 项通过, 0 处违规 (顶层 let 131 个为 INFO) |
| headful Chrome 一次性探针 (真实鼠标点击 `#vCtlFs`) | 见 N1; `requestFullscreen` 仍返回 `TypeError: not granted`; 回退 `.vfs-pseudo` 几何实测通过 |

复审说明: 首轮 Chrome 套件结果 (playerstage 191/0, playercontrols 132/0, 定向隔离 5/5, playdecode 35/0) 见上表前三行与本节首轮记录; 复审期间未改产品代码与测试逻辑, 只复跑文档门禁与静态检查, 未重复运行 Chrome 套件.

## 4. 对照 brief / 计划逐项核查

证据标注: [实测] = 本次实际运行; [读码] = 只读当前源码; [推断] = 未直接运行验证.

### 4.1 舞台几何 (FR-1, T1..T5, 验收 7.1)

- [实测] 窗口态视频: `playerstage` B1 断言视频矩形小于视口, 保留 8px 圆角, 阴影, max-width/max-height 上限, 顶栏/翻页条常态且不 inert; 底栏 3000ms 后仅底栏退场, 视频矩形不变.
- [实测] 伪全屏 (移动触摸 794x361): viewer/stage/video 三者矩形等于视口, `object-fit:contain`, 圆角 0, 阴影 none, viewer 纯黑且 padding 0, stage max-width/max-height none; 16:9 高度贴满, 宽度自然留黑边.
- [实测] 原生分支 (本机为状态垫片): `.vfs-native` 下 1305x900 的 viewer/stage/video 矩形均等于视口, `object-fit:contain`, 圆角 0, 阴影 none, 最大宽高 none, 纯黑无 padding; 16:9, 4:3, 21:9, 竖屏四种比例切集后仍满屏 contain, 至少一轴贴满, 比例保持.
- [实测] 控件显示与隐藏前后 videoRect 完全一致 (原生垫片与伪全屏两套用例均断言).
- [实测] 退出原生 (垫片) 与 Escape 退出伪全屏后恢复窗口态视频卡片矩形, 圆角/阴影/最大宽高/光标恢复, 顶栏/翻页条/底栏恢复窗口态规则.
- [实测] 图片灯箱: 视频全屏中切到图片后 `fullscreenElement` 为 null, `.vfs-video/.vfs-native/.vchrome-hidden` 全部移除, 顶栏/翻页条可见且不 inert, 图片保持窗口态构图 (高度不超过视口减 80), 底栏隐藏且 inert, 3000ms 后顶栏仍常态.
- [读码] CSS 把 `.vfs-pseudo`, `.vfs-native`, `:fullscreen` 写在同一条 viewer/stage/video/backdrop 规则组中; 控制器 `applyChrome` 以 `fsElement() === viewer` 实时镜像 `.vfs-native`, 原生与伪全屏共用同一组声明.
- [读码] 新增规则均以 `#viewer.vfs-video` 为前提, 窗口态视频与图片灯箱不匹配; `.vctl-bufspin` 默认 `display:none`, 仅在 `vfs && buffering && !visible` 时显示.

### 4.2 整层控件显隐 (FR-2, T2, T3, 验收 7.2)

- [实测] 全屏视频暂停: 顶栏/底栏/翻页条可见且可交互, 3000ms 后仍保持; 全屏出错: 控制器记录 error 后整层保持可见且 3000ms 不隐藏.
- [实测] 播放静置 3000ms: `.vchrome-hidden` 生效, `.ov-top` 与两侧 `.nav` 的 opacity 0 / visibility hidden / pointer-events none / inert, `#vCtl` 隐藏且 inert, 视频与 viewer 光标 none; 矩形与可见态完全一致.
- [实测] 隐藏态旧字幕按钮位置原始鼠标按下: 不打开菜单, 不翻页, 整层被唤回; 视频中心原始点击: 暂停并唤回; Tab: 整层唤回且落点属于可见控件层, 不落入 inert 节点; blur 后重新计时并隐藏.
- [实测] 鼠标移动一次同时恢复顶栏/底栏/翻页条, 静止后一起退场; 悬停底栏, 顶栏字幕按钮, 翻页按钮均保持超过 3000ms; 移开重新计时并隐藏; 悬停顶栏空白处 (标题左侧空白) 只重置计时, 不保持.
- [实测] 任意键 (x) 唤回整层; 3000ms 内再按键重置计时; 最后静止 3000ms 后隐藏.
- [实测] 拖动进度条期间保持, 松手移开后隐藏, seek 已提交.
- [实测] 触屏轻点切换整层: 播放中轻点隐藏, 再点恢复, 第三下再隐藏; 暂停时轻点不隐藏; 暂停时隐藏态自动唤回; 隐藏态横滑 seek 仅显示 HUD 且不唤回控件, 松手提交且不翻页.
- [读码] `focusablesIn` 新增排除 `[inert]` 祖先; `viewer` 级 `focusin/focusout` 仅把底栏 `#vCtl`, 顶栏 `.ov-top button`, 翻页条 `.nav` 且 `:focus-visible` 的焦点计为保持; 隐藏时主动 blur 控件层焦点.
- [读码] `.vctl` 与 `.ov-top`/`.nav` 均使用约 180ms 的 opacity/visibility 过渡; `prefers-reduced-motion: reduce` 下顶栏/翻页条/底栏过渡移除.

### 4.3 字幕与反馈层 (FR-3, 验收 7.3)

- [实测] 全屏播放中唤出并点击字幕按钮: 菜单打开且通知控制器, 超过 3000ms 整层保持; 从菜单挂载外挂字幕成功, 菜单关闭, 底栏可见时 cue 上移为负行号; 指针移到视频后计时, 整层隐藏时 cue 回到 `line: auto`; 再次移动鼠标 cue 回到同一负行号.
- [实测] 暂停时菜单打开超过 3000ms 仍保持; 关闭菜单后暂停态仍保持.
- [实测] 伪全屏 (移动) 同样覆盖字幕菜单保持, 挂载外挂字幕, 上移/回基线/轻点唤回再上移.
- [实测] 无字幕视频 (`b-wide2.mp4`) 字幕按钮保持 hidden.
- [实测] 手势 HUD 在控件隐藏时仍可显示, 松手后淡出; 整层隐藏触发 `hideHudNow`.
- [实测] T4 缓冲两分支: 已显示时 waiting 后 3000ms 整层保持且不显示额外转圈, playing 后清缓冲并重新计时, 约 3000ms 后隐藏; 原本隐藏时 waiting 不唤回控件, 仅显示 `.vctl-bufspin` (display block), 持续缓冲 3200ms 仍隐藏, playing 后转圈消失且控件仍隐藏.
- [实测] 播放自然结束: 整层可见并保持, 重播按钮 aria-label 为 "重播"; 点击重播恢复播放后 3000ms 整层隐藏.
- [读码] 菜单内延迟/位置/字号/切轨的原有逻辑未改; 菜单打开期间 `menuOpen` 为真使 `shouldAutoHide` 为假, 因此这些操作期间不会自动隐藏.

### 4.4 状态与边界 (FR-4, 验收 7.4)

- [实测] 字幕菜单与外部播放器面板保持状态合并: 面板打开后 `menuOpen` 为真并保持整层超过 3000ms; 连续开/关字幕菜单两次后菜单已关但 `menuOpen` 仍为真且整层保持; 关闭面板后 `menuOpen` 为假, 静止后整层隐藏.
- [实测] 全屏中切视频: 仍保持全屏舞台, 新视频就绪后整层显示, 播放静置后再次整层隐藏; 切到图片自动退出全屏并恢复窗口态 (见 4.1).
- [实测] 关闭灯箱 (全屏态): `fullscreenElement` 为 null, `.vfs-video/.vchrome-hidden/.vfs-pseudo` 均清除, 顶栏/翻页条不 inert, body 光标不为 none; 伪全屏移动端关闭同样清理干净.
- [实测] 翻页条设置叠加: 默认隐藏态 elementFromPoint 不命中 `#vNext`; `lbnv-hidden` + 整层显示时翻页条 opacity 0/visibility visible/可点击且命中自身 (保留隐形可点语义), 整层隐藏时 visibility hidden/pointer-events none/inert 且不拦截; `lbnv-off` 显示态 disabled 且不可点, 隐藏态不拦截; `lbnb` 显示态高度吃满 viewer, 隐藏态不拦截; `lbrv` 显示态左右对调, 隐藏态不拦截; 之后设置恢复默认.
- [实测] 伪全屏 Escape 退出: viewer 保持打开, 顶栏/翻页条/底栏恢复窗口态规则, 窗口态播放后仅底栏自动隐藏, 顶栏常态.
- [读码] `syncPlayerOverlayHold` 统一计算 `subOpen() || (vLink && !vLink.hidden)`; `vSubMenu.hidden` 的 2 处写点与 `vLink.hidden` 的 3 处写点均调用该函数; `closeViewer` 新增 `hideOpenLink()`; `playerGlue.init` 改用该函数; `vLink` 声明在 `playerGlue.init` 之前, 无 TDZ 风险.
- [读码] `resetState` 重置 `menuOpen/focusWithin/pointerOver/chromeHover`; `setVideoKind(false)` 与 `onViewerClose` 退出伪全屏/原生全屏并调用 `applyChrome`; `destroy` 移除全部类与 inert.

### 4.5 计划参数 T1..T5

- T1: `AUTO_HIDE_MS=3000` 未改 [读码].
- T2: 底栏与顶栏/翻页条均为约 180ms opacity/visibility 过渡, reduced-motion 下移除 [读码][实测 CSS 对拍].
- T3: 仅底栏/顶栏可交互按钮/翻页按钮悬停保持; 顶栏空白只重置计时 [实测].
- T4: 已显示保持到恢复播放后再计时; 原本隐藏仅显示转圈 [实测].
- T5: 顶栏结构/文案/按钮视觉未改, 仅增加整层显隐 [读码]; 无播放模式按钮或面板实现 [读码].

### 4.6 回归范围 (验收 7.5)

- [实测] `playercontrols` 132/0, `selftest` 292/0, `e2e` 34/0, `cssvar` 8/0, `playdecode` 35/0, 新增 `playerstage` 191/0.
- [实测] 全量浏览器运行中页面未捕获异常 0 (playerstage 末条断言; playercontrols 同样为 0).
- [实测] bomlint/commentlint/partlint/git diff --check 通过; fwlint 与 doc 失败, 原因仅为 report.md 标点 (D1).
- [读码] `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md` 无改动; 无新增第三方依赖, 无新增服务端接口; 未新增顶层 function 声明 (`syncPlayerOverlayHold` 为顶层 const 箭头函数, partlint 通过).

## 5. 发现

### D1 [已修复, 首轮阻塞, 复审关闭] report.md 全角标点导致 fwlint 失败, 且报告中的 fwlint 证据已过期

- 证据: `node test/fwlint.mjs` 退出 1, 输出 `全角 27 处, 分布在 1 个文件: docs/work/T-20261226-03/report.md`; 具体位置为第 44 行 2 处, 第 75 行 20 处, 第 76 行 5 处, 字符均为 U+3001 (顿号). `node test/runall.mjs --only=doc` 退出 1, 5/6, 失败 fwlint.
- 证据冲突: report.md 第 63 行表格写 `node test/fwlint.mjs | 867 文件零全角`; 当前 fwlint 失败, 且 bomlint 当前扫描 851 文件. report.md mtime 为 2026-12-27 1:56:35, 晚于 evidence 日志 (1:45..1:56:12) 与产品文件 (1:34..1:47), 表明报告最终编辑后未重跑 fwlint.
- 影响: 按 AGENTS.md 的 fwlint 零容忍规则与 brief 的检查命令, 本任务交付物当前不能通过文档门禁; `npm run check:doc` / `runall --only=doc` 为红.
- 修复范围: 仅 `docs/work/T-20261226-03/report.md` (brief 允许修改文件). 将三行的全角顿号改为 ASCII 逗号 (或分号), 并按实际重跑结果更新证据表中的 fwlint/doc 行; 不改产品代码, 不改测试.
- 复核要求: 修复后运行 `node test/fwlint.mjs` (期望退出 0, 零全角) 与 `node test/runall.mjs --only=doc` (期望 6/6), 把输出回报 lead; 复核者复跑确认后改判接受.
- 复审确认 (2026-12-27 02:16 +08:00) [实测]: report.md 第 44/75/76 行已全部改为 ASCII 逗号; report.md 证据表 fwlint/bomlint 行已更新为 869 文件零全角 / 852 文件无 BOM 并补充复审说明; `evidence/doc-final.log` 存在且显示 `fwlint 869 文件, 零全角` 与 `SUMMARY 6/6 通过`; 复核者独立复跑 `node test/fwlint.mjs` (退出 0, 869 文件零全角), `node test/bomlint.mjs` (退出 0, 852 文件无 BOM), `node test/runall.mjs --only=doc` (退出 0, 6/6), `node --check test/runall.mjs` (退出 0), `git diff --check` (退出 0). D1 关闭.

### 非阻塞项与残余风险

- N1 [非阻塞, 残余风险] 原生 Fullscreen API 未在本机自动化环境实际进入; 垫片覆盖评估为充分, 真实浏览器风险低, 建议发布前人工确认一次.
  - 本次 headless `playerstage` 运行日志明确为 `native fullscreen mode: shim`.
  - 复核者另用 headful Chrome (独立临时 profile, 1000x700) + CDP 可信鼠标事件真实点击 `#vCtlFs`: 包装 `requestFullscreen` 记录到 `TypeError: not granted`, `document.fullscreenElement` 仍为 null, 应用回退 `.vfs-pseudo`; 回退后实测 viewer/stage/video 矩形均为 1000x700 全视口, `object-fit:contain`, 圆角 0px, 阴影 none, viewer padding 0px 且背景 rgb(0,0,0), stage max-width/max-height none, 顶栏不 inert, 控件可见. 与报告 "headless 与 headful 均 not granted" 的陈述一致.
  - 垫片覆盖范围: 控制器只消费 `document.fullscreenElement` 与 `fullscreenchange`; 垫片驱动真实 `applyChrome` 与真实 `.vfs-native` 类, 浏览器真实计算几何; CSS 静态对拍确认 `:fullscreen` 与 `.vfs-native`/`.vfs-pseudo` 位于同一组规则. 未被直接观测的仅是 `:fullscreen` 的 UA 顶层布局与 `::backdrop` 渲染; 由于几何由同组 `.vfs-native` 规则提供, 该差异风险低.
  - 建议: 发布前在正常桌面 Chrome 人工点一次全屏按钮 (以及 Esc 退出) 确认观感; 不作为本次阻塞项.
- N2 [非阻塞, 策略合理] 切到图片/音频自动退出全屏.
  - 理由: 全屏舞台规则仅服务视频 (FR-1.9, brief 第 2 条); 图片灯箱原本没有全屏模式, 保持原生全屏会把图片留在视频专用全屏容器里或迫使改动图片构图; 退出后图片恢复窗口态既有构图, 符合 "切到非视频时清理舞台与隐藏类" 与 "图片灯箱不被误伤". 已由 B1 实测覆盖. 副作用是混合列表中从最后一个视频翻到图片会退出全屏并回到窗口态灯箱, 属可接受的产品取舍, 已在 report.md 与 ARCHITECTURE.md 记录.
- N3 [非阻塞, UX 边界, 读码] 全屏中切换到尚未就绪的视频 (需转码/出现选择屏) 时, 控制器 `ready/enabled` 为假导致 `visible` 为假, 整层 (含顶栏与翻页条) 隐藏且 inert, 直到 `loadeddata` 后 `setViewerControls(true)` 才恢复; `#vChoose` 与转码状态卡是 `#viewer` 直接子节点, 不匹配 `.vchrome-hidden` 的 `.ov-top`/`.nav`/`.vctl` 选择器, 仍可见可点, 按钮自带 `cursor:pointer`. 这与 "选择屏不被误隐藏/误点" 及 T-01 "未就绪不显示控制条" 口径一致; 仅在非按钮区域光标为 none, 且转码等待期间顶栏暂不可用. 属可接受边界, 未用真实转码夹具运行验证, 记录备查.
- N4 [非阻塞, 测试分组, 已部分采纳] `test/runall.mjs` 已把 `playerstage` 登记进 `SUITES` (默认全量/`--iso` 会包含); 复审时确认 `GROUPS.ui` 已加入 `'playerstage'` (diff 仅此 1 处数组追加, `node --check test/runall.mjs` 退出 0, `--only=doc` 6/6 仍通过). `GROUPS.phone` 仍未加入 `playerstage` (既有 `playercontrols` 也不在其中), 仅影响 `--only=phone` 的手工选择, 默认全量与 `--only=ui` 已覆盖; 不阻塞验收.
- N5 [非阻塞, 既有问题, 非本任务引入] 键盘焦点位于顶栏按钮 (如字幕按钮) 时按空格: 全局 keydown 先进入 `k === ' '` 分支执行播放/暂停并 `preventDefault`, 因 `ownsKeyboardTarget()` 只检查 `#vCtl`, 按钮不会触发; Enter 正常. 该行为在 T-01 的窗口态即存在, T-03 仅新增顶栏/翻页按钮焦点保持使该路径更常被触达; 不属本次改动缺陷, 建议另案处理.
- N6 [非阻塞, 观感细节, 读码/推断] 全屏下 `getLiftPx()` 用 video 元素矩形 (现为整个视口) 与底栏矩形求重叠; 对宽于视口比例的影片 (如 21:9 在 16:9 屏), 若浏览器把 cue 锚定在 contain 后的画面盒而非元素盒, 则上移量会大于实际所需. 16:9 满屏用例实测正确, 隐藏回 `line:auto` 正确; 不影响验收项.
- N7 [非阻塞, 文档时序, 已关闭] `docs/current/BACKLOG.md` 末尾新增行写 "验收结论见 docs/work/T-20261226-03/verdict.md" 且标题为 "收口"; 首轮时 verdict 为 [RETURN], 复审后 verdict 已更新为 [PASS] 接受并落盘, 引用与 "收口" 表述现已一致, 无需改 BACKLOG 文案.

## 6. 最终判定

**[PASS] 接受.** 首轮唯一阻塞缺陷 D1 已修复并经复核者独立复跑确认关闭 (fwlint 869 文件零全角, bomlint 852 文件无 BOM, doc 6/6, git diff --check 通过); 产品代码与测试逻辑自首轮复核后未变, 首轮实测的 playerstage 191/0, playercontrols 132/0, 定向隔离 5/5, playdecode 35/0 继续有效. 残余风险与附注 N1..N7 不阻塞验收.

## 7. 复审记录

- 2026-12-27 02:16 +08:00: lead 通知 D1 已修复并采纳 N4 部分建议 (`GROUPS.ui` 增加 `playerstage`). 复核者只读核对 git status/diff, report.md, status.md, evidence/doc-final.log 与文件 mtime; 独立复跑 `node --check test/runall.mjs` (退出 0), `node test/fwlint.mjs` (退出 0, 869 文件零全角), `node test/bomlint.mjs` (退出 0, 852 文件无 BOM), `node test/runall.mjs --only=doc` (退出 0, 6/6), `git diff --check` (退出 0). 结论由 [RETURN] 更新为 [PASS] 接受. 本次复审仅修改本文件 verdict.md.
