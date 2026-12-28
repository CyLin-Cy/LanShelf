# T-20261226-04 任务包

任务编号: T-20261226-04

目标: 在 T-20261226-03 完成后, 为自建视频控制层实现五种播放模式 (播完停止, 循环播放, 顺序播放, 列表循环, 随机播放), 包括底栏播放模式控件, 无标题五项单选面板, 浏览器本地偏好保存, 自然结束动作, 仅当前灯箱序列的视频队列, 随机洗牌袋公平性, 以及异常/转码选择边界. 同时按最终样板完成顶栏下载/字幕按钮视觉定稿 (主页 `.btn` 实底描边按钮; 字幕已开启/已开启展开的淡蓝强调保持).

背景摘要: 桌面 12.26 两份计划文案已确认并获用户验收样板:
- `C:\Users\CyLin\Desktop\12.26\T-20261226-04 视频播放模式-计划文案.md`
- `C:\Users\CyLin\Desktop\12.26\T-20261226-03 视频全屏舞台收尾优化-计划文案.md`
- `C:\Users\CyLin\Desktop\12.26\播放模式样板\播放模式样板.html`
- `C:\Users\CyLin\Desktop\12.26\播放模式样板\样板说明.md`
- 主页按钮参考截图 `C:\Users\CyLin\Desktop\捕获.PNG`

授权记录: 用户于 2026-12-27 将计划规划, 管理, 增删人员与全局指挥权交予 lead. 本任务在 T-03 通过后实施, 不混入 T-03 的舞台与显隐改动. 按仓库 AGENTS.md, 本轮不执行 git commit 或 git push.

允许修改的文件 (实施阶段, T-03 完成后):

- `public/index.html`
- `public/app.css`
- `test/playmodes.mjs` (新建, 专用回归)
- `test/runall.mjs`
- `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/current/BACKLOG.md`
- `docs/work/T-20261226-04/design.md` (只读架构分析阶段可先写)
- `docs/work/T-20261226-04/report.md`
- `docs/work/T-20261226-04/evidence/**`

只读范围:

- `server.js`, `src/**`, `config/**`, `logs/**`
- `public/parts.json`, `PROJECT-MAP.md`
- 既有测试 `test/playercontrols.mjs`, `test/playdecode.mjs`, `test/playerstage.mjs`, `test/selftest.js`, `test/e2e.mjs` 等
- 桌面计划文案, 样板 HTML/说明/预览, 参考截图; 只读不修改
- 对照目录 `H:\Download\对照测试\20261226-01 B版`

明确排除的事项:

- 不修改 `server.js` 或 `src/**`, 不新增服务端接口, 不新增账号同步/跨设备同步/外部队列服务.
- 不改变原生回退模式, 音频播放器, 图片灯箱, 设置页, 列表, 字幕菜单内部功能.
- 不改变编码, 转封装, HEVC 能力预检与兜底, 音轨默认策略; 不自动确认转码/音轨选择屏, 不自动启动强制转码.
- 不增加倒计时, 推荐算法, 自动跳过失败文件, 播放列表编辑界面, 独立队列面板.
- 不改动 T-03 的舞台几何与全屏整层显隐主体逻辑; 只按 T-04 规范把新按钮/面板纳入同一控件层与菜单保持状态.
- 不显示模式切换 toast/HUD; 面板无可见标题/说明小字/副标题/分组标题/分隔线/右侧勾选.
- 不新增主脚本顶层 `function` 声明 (避免 `partlint`/`parts.json` 失配); 新逻辑放在现有 IIFE/const 对象或 `window.PlayerControls` 模块内.
- 不执行 git commit / git push.

已知候选事实 (基线 `d30729d`, T-03 完成后按当前源码复核):

- [读码] `public/index.html` 内联 `window.PlayerControls` 模块提供 `createController`, 创建 `#vCtl` 底栏与 `#vCtlHud`; 底栏 DOM 目前顺序为 播放 -> 时间 -> 间隔 -> 静音 -> 全屏. 新播放模式按钮必须插在静音与全屏之间.
- [读码] 控制器目前通过 `onEnded` 置 ended 并显示控件, 没有自然结束回调; T-04 需要一次性 `onNaturalEnded` 或等价回调, 并防止 `ended` 事件与 `timeupdate` 重复触发.
- [读码] 当前自然结束后只停住显示重播; `showCurrent()` 负责按 `viewer.i` 打开/加载当前项并 `v.play()`, 不写浏览器历史; `step(d)` 是手动翻页唯一出口 (按钮/键盘/滚轮/滑动都汇入), 只有 `step` 与 `openViewer` 会改 `viewer.i`.
- [读码] `viewer.list` 是打开灯箱时的过滤快照 (`!dir && kind in image/video/audio`); 视频队列必须从该快照过滤 `kind === 'video'`, 跳过图片/音频/文件夹, 保持原显示顺序与当前过滤.
- [读码] `showCurrent()` 内 `applyPlan` 处理 native/ready/converting/选择屏/失败/取消; 自动下一部直接调用现有 `showCurrent()` 路径即可继承 HEVC 预检, 音轨选择, 失败卡, 取消机制.
- [读码] `applySubsInfo` 会把 `vSubBtn` 内的 `.ov-open-full` / `.ov-open-short` 的 `textContent` 改为 "字幕"/"音轨"/"字幕/音轨"; 顶栏新线性图标必须放在这两个 span 之外, 否则会被改字清掉.
- [读码] 顶栏 `vDownload` 目前是 `⬇️ 下载` 文本; `vSub` 为纯文本 "字幕"; `vOpen` 也共用 `.ov-open` 类. 新样式只作用于下载/字幕, 不改 `vOpen`.
- [读码] `.vmenu` 基础样式已是背景 `var(--bg2)`, 边框 `var(--line)`, 圆角 10, 内边距 4, gap 1, 阴影 `var(--menu-shadow)`; 菜单项桌面 32px, 手机 `.vmenu button` 38px, 灯箱字幕 `.ov-submenu button` 44px; 选中态已有左缘 2px `var(--acc)` 竖条 + 文字加粗, 无勾选. 新面板复用 `.vmenu` 并补 44px 移动行高规则.
- [读码] `placeMenu(menu, btn)` 会先清 max-height, 量尺寸, 优先下方 6px, 下方放不下翻到上方 6px, 右边对齐按钮右边并夹在视口 8px; 底部按钮场景会自然翻到按钮上方.
- [读码] `--accent-line` 当前在 `public/app.css` 未定义, 样板使用 `rgba(126,184,255,.5)`. 产品实施需在主题变量中定义或使用等价现有变量, 保证 `var(--accent-line)` 有效且 `cssvar` 检查通过.
- [读码] `test/runall.mjs` 的 `SUITES` 已有 `playercontrols` 与 `playdecode` 条目; 新套件需登记并同步 `test/README.md`.
- [文档] 桌面样板最终验证 14 项通过; 视觉口径以 `样板说明.md` 与计划 §4.1, §4.2, §4.4, §4.5, §8, §9.1 为准.

已确认功能与视觉口径 (详见桌面计划文案):

1. 模式与顺序: 播完停止 (默认), 循环播放 (重复当前), 顺序播放 (下一部, 末部停), 列表循环 (下一部, 末部回第一部), 随机播放 (洗牌袋持续连播). 名称严格四字.
2. 队列: 仅当前 `viewer.list` 快照中的 `kind === 'video'` 条目, 保持显示顺序与过滤; 不递归扫描, 不跨目录, 不跨出当前灯箱序列. 当前序列在重开灯箱/序列变化后重新取.
3. 手动导航: 模式只影响自然播完后的动作. 手动上一部/下一部, 方向键, 左右滑, 滚轮仍按原列表顺序与边界; 随机模式下手动下一部不随机跳. 手动跳转后若当前模式为随机, 以新当前视频为起点重建剩余随机袋 (新当前不计入袋), 避免立即重复.
4. 播完停止: ended 停住显示重播, 不切下一部, 不重播. 循环播放: 时间回 0 继续当前视频, 不切序列索引, 不重载. 顺序播放: 下一部存在则自动打开并继续播放; 末部停止. 列表循环: 下一部存在则打开; 末部回队列第一部; 单视频等价循环. 随机: 洗牌袋一轮内每个视频恰好一次; 一轮耗尽重洗, 队列多于一部时新一轮首部不得等于上一轮末部; 单视频等同循环.
5. 自动下一部沿用现有加载流程, 不新建第二套播放器; 不写新浏览器历史; 需要转码/音轨选择时停在现有选择屏不自动确认; 加载失败/文件缺失/转封装失败/解码失败停在错误, 不自动跳过, 不循环重试; 当前视频出错不触发自动下一部; 关闭灯箱后不得再触发自动动作.
6. 防重复: 同一自然结束点只触发一次; 快速连续 ended/timeupdate 不导致一次结束跳两部或重复重播.
7. 模式保存: localStorage 独立键 (建议 `fb-play-mode`), 浏览器本地全局生效, 跨视频/换目录/刷新保留; 缺失/非法/损坏 JSON 回退播完停止且不抛异常; localStorage 不可用不影响控制层初始化; 只保存模式, 随机袋不持久化. 随机袋在重开灯箱, 切换模式, 队列变化, 手动跳转时重置.
8. 切换反馈: 不显示任何 toast/HUD 提示条; 按钮图标/文字与面板选中态即时变化. 打开播放模式面板时收起仍在显示的其它瞬时提示 (如自动下一部提示) 避免遮挡. 自动下一部提示为可选, 若实现须短暂且不常驻.
9. 控件位置与尺寸: 底栏右侧顺序 静音 -> 播放模式 -> 全屏; 桌面宽 112px 高 32px 圆角 8 gap 6 padding 0 6 字体 12.5px/500; 移动端 `max-width:720px` 只显示模式图标, 44x44, 图标约 20px, 居中, 隐藏文字与折角; aria-label/title 仍完整 "播放模式:<当前模式>,点击更改".
10. 默认态 (播完停止, 收起): 透明底, 1px 透明边框, 文字/图标 `#f2f6fb`, 与静音/全屏同族 ghost. hover/focus: 背景 `rgba(255,255,255,.16)`, 边框透明, 文字 `#fff`.
11. 非默认激活态 (循环/顺序/列表循环/随机): 背景 `rgba(76,154,255,.19)`, 边框 `rgba(126,184,255,.4)`, 文字 `#eef6ff`, 图标 `#8fc4ff`; hover/focus 背景 `rgba(76,154,255,.27)`, 边框 `var(--accent-line)`, 文字 `#fff`. 切回播完停止恢复透明无框.
12. 展开态: 折角旋转 180 度向上 opacity 1. 默认模式展开: 背景 `rgba(255,255,255,.16)` + 边框 `var(--acc)` + 主文字色. 已激活展开: 背景 `rgba(76,154,255,.22)` + 边框 `var(--acc)` + `#eef6ff`, 不被白色 hover 覆盖. 收起恢复向下 opacity .75.
13. 折角: `svg.vcaret`, viewBox `0 0 24 24`, width/height 11, path `M6 9l6 6 6-6`, fill none, stroke currentColor, stroke-width 2, round. 收起向下 opacity .75; 展开向上 opacity 1.
14. 图标统一 20x20 视觉尺寸, 约 2px 圆头圆角描边; 播完停止为标准 `▶|` (实心播放三角 + 右侧竖条), 不用 `▶1`; 循环播放 = 环形箭头 + 数字1; 列表循环 = 无数字环形箭头; 顺序播放 = 三行列表 + 向下箭头; 随机播放 = 交叉箭头. 移动端只显示图标时五者仍可区分.
15. 面板: 完全复用 `.vmenu`; `role=menu aria-label="播放模式"`; 无可见标题/小标题/分隔线; 五项直接子按钮, `role=menuitemradio` + `aria-checked`; 顺序固定 播完停止/循环播放/顺序播放/列表循环/随机播放; 每项仅图标 + 四字名称, 无说明小字/副标题/右侧勾选. 桌面行高 32, 圆角 7, 字号 13, padding 0 12, gap 10, 常规 `var(--fg2)`/400; 移动行高 44. 选中态沿用 `.vmenu`: 文字 `var(--fg)`/600, 左缘 2px 圆角 2px `var(--acc)` 竖条, 无整行选中底色, 图标继承行文字色. 面板宽 max-content, max-width `min(260px, calc(100vw - 24px))`, overflow-y auto; 定位复用 `placeMenu` (底部按钮自然翻到上方 6px, 右边对齐).
16. 面板交互: 点击按钮或 Enter/空格打开; 点击一项立即应用并关闭, 当前视频不重载不跳进度; 点击当前已选模式只关闭不改状态; Esc/点外部/再次点击按钮关闭且不改模式; 上下方向键在五项间移动并循环, Home/End 可选, Enter/空格确认, Esc 关闭后焦点回按钮. 打开面板固定显示整层控件, 关闭后仍在播放则重新计时, 暂停则保持. 打开面板收起其它瞬时提示.
17. 顶栏下载/字幕最终视觉 (T-04 §4.4, §4.5):
   - 默认: 沿用主页 `.btn`: `background:var(--bg2)`, `border:1px solid var(--line)`, `border-radius:9px`, `height:29px`, `padding:0 11px`, `gap:6px`, `inline-flex` 居中, `font-size:13px`, `font-weight:400`, `color:var(--fg2)`; 暗色对应 `#151a21`/`#2a333f`/`#9aa7b8`, 白色主题自动 `#fff`/`#d7dee8`/`#5a6675`. 不再透明像文本, 不再圆角 999 胶囊.
   - 图标: 16px 线性, `stroke:currentColor`, `stroke-width:2`, 圆头圆角; 下载 = 箭头入托盘; 字幕 = 圆角字幕框 + 两段短线; 图标放在 `.ov-open-full/.ov-open-short` 之外, 避免 `applySubsInfo` 改字清除.
   - hover/focus: `background:var(--bg3)`, `border-color:var(--line-hover)`, `color:var(--fg)`; 暗色 `#1c232c`/`#3a4757`/`#e6ebf2`.
   - 下载一次性动作, 始终中性表面按钮, 不做蓝色激活态.
   - 字幕默认关闭与下载同款实底按钮. 字幕正在显示 `.on`: 背景 `rgba(76,154,255,.19)`, 边框 `rgba(126,184,255,.4)`, 文字 `#eef6ff`, 图标 `#8fc4ff`; ON hover/focus 背景 `rgba(76,154,255,.27)`, 边框 `var(--accent-line)`, 白字.
   - 字幕未开启但菜单展开 (`aria-expanded="true"` 且无 `.on`): 主页按下态 `var(--bg3)` + `var(--line-hover)` + `var(--fg)`.
   - 字幕已开启且菜单展开: 背景 `rgba(76,154,255,.22)` + 边框 `var(--acc)` + `#eef6ff`.
   - 移动端 `max-width:720px`: 仍保留图标+文字和主页式实底外观, 高度 29px; 紧凑内边距 `0 9px`, gap `5px`, 宽约 67px. 361px 标题/大小/下载/字幕全部完整可见不重叠不溢出; 320px 标题按需省略, 两按钮完整.
   - `#vOpen` 外部播放器按钮保持原样, 不被新样式误伤. 底部播放/静音/全屏保持 ghost 图标语言, 不改成实底.
18. 与 T-03 联动: 新按钮随底栏一起退场/恢复; 面板打开固定整层控件; 关闭后恢复计时; 自动下一部加载反馈不强制唤回整套控件; 动效尊重 reduced motion; 隐藏态不可聚焦.

验收标准 (按计划 §9.1-§9.5 设计用例):

- 控件显示/面板: 位置顺序, 五模式动态图标/文字/固定宽, 默认 ghost, hover/focus, 激活蓝胶囊, 展开组合, 折角, 无标题/无小字/无勾选/无整行底色, 左缘蓝条+加粗, 键盘循环/Esc/焦点归还, aria 语义, 移动端纯图标与 44px 面板行高, 361/320 无重叠溢出.
- 五模式行为: 短片自然播完验证 停/循环多轮/顺序到头停/列表循环回第一部/随机一轮覆盖且无立即重复/单视频各模式. 手动导航在随机/连播模式下仍按原列表顺序与边界. 切换模式中途立即影响下一次自然结束, 不打断当前进度.
- 队列与边界: 混合图片/音频/文件夹只选视频; 保持排序/筛选; 搜索/递归快照不扩展; 关闭灯箱后不跳转; 选择屏不自动确认; 失败不跳过; 出错不触发; 重复 ended 只动作一次.
- 偏好保存: 刷新/重开/换目录保留; 缺失/非法/损坏回退; localStorage 抛错不影响初始化; 随机袋不持久化并在规定时机重置.
- 与 T-03: 播放静置按钮随层退场, 唤回同步; 面板打开超 3000ms 不隐藏; 关闭后重新计时; 切换模式无 toast/HUD; 面板打开收起旧瞬时提示.
- 顶栏按钮: 默认实底/边框/圆角/高度/内距/字重, hover/focus, 字幕未开启展开主页按下态, 字幕 ON 三态保留, 下载不蓝, `#vOpen` 不受影响, 桌面与 361/320 布局, 无页面异常.
- 新增 `test/playmodes.mjs` 覆盖纯函数与真实隔离实例 + Chrome; 既有 `playercontrols`, `playerstage`, `playdecode`, `selftest`, `e2e` 等回归通过.

检查命令 (实施者至少执行, 完整全量由 lead 统一执行):

- `node --check test/playmodes.mjs`
- `node test/playmodes.mjs`
- `node test/playercontrols.mjs`
- `node test/playerstage.mjs`
- `node test/playdecode.mjs`
- `node test/runall.mjs --iso --only=playmodes,playercontrols,playerstage,playdecode,selftest,e2e`
- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/commentlint.mjs`
- `node test/partlint.mjs`
- `node test/runall.mjs --only=doc`
- `git diff --check`

证据要求:

- 结论标 `[实测]` / `[读码]` / `[推断]` / `[文档]`.
- 只读架构分析阶段写 `docs/work/T-20261226-04/design.md` (建议不强制, 只作实施线索).
- 实施完成写 `docs/work/T-20261226-04/report.md`, 列出修改文件, 关键实现, 实际命令与结果, 截图/日志路径, 未解决边界.
- 关键截图或运行日志放 `docs/work/T-20261226-04/evidence/`.
- 不写 `verdict.md`; 由独立复核者只读复核后写.

基线提交: `d30729d`; 本任务必须等待 T-20261226-03 独立复核 [PASS] 后开始修改产品文件.
