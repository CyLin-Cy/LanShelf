# T-20261228-02 独立复核结论

任务编号: T-20261228-02
任务名称: 全屏控件顶/底渐变黑边与进度条对比调整
复核者: t0128-reviewer (独立只读复核, 仅写本 verdict 与 T-20261228-01 verdict)
复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (工作区另含 T-20261226-03/T-04, T-20261227-01, T-20261228-01 改动; 均未提交)
最后更新时间: 2026-12-28 12:28 +08:00

结论: **[RETURN] 退回**

阻塞缺陷 D1: 底部渐变 (`.vctl` 根层, z-index:4) 与顶部渐变 (`.ov-top::before` 位于 z-index:2 的 `.ov-top` 内) 在层叠上位于自绘字幕层 `#vSubLayer` (z-index:1) 之上. 控件可见时, 低位字幕 (位置 0%, T-20261228-01 字面贴底后距内容底边仅 6px) 被 .84/.68 等高 alpha 渐变严重压暗; 在 1920x1080 16:9 或 1305x900 4:3 等内容贴近视口底部的常见全屏画面中, 字幕底行对比度由 4.95:1 降至约 1.5-2.4:1, 白底画面下白色字幕与白色画面被同一渐变等比压暗后几乎融为一体, 肉眼接近不可读. 该问题在控件自动隐藏后恢复, 但暂停/移动鼠标/唤回控件时必现. 任务包验收要求确认可读性, 报告第 5 节称 "轻微压暗" 与实测不符, 故退回修复层叠并补回归.

## 1. 结论摘要

- 实现数值层面对得上 brief: 桌面 `.ov-top::before` 104px + safe-area, 窄屏 92px + safe-area; `.ov-top` 自身 background-image 为 none; `.vctl` 底部渐变 132px, 窄屏 140px; `.vctl-bar` 自身 background-image 为 none; 轨道底色 rgba(255,255,255,.32) + `0 0 0 1px rgba(0,0,0,.30)`, 缓冲 .46, 填充 #4c9aff 与滑块不变; 控件条高度保持桌面 53/84px, 窄屏 49/112px; 尾巴区 `elementFromPoint` 命中 video 且点击穿透; 控件隐藏时渐变随 `.vctl`/`.ov-top` 的 opacity/visibility 一并隐藏. 以上均独立实测通过. `[实测]`
- 官方套件独立复跑: `playerstage` 212 passed / 0 failed, `subtitlepos` 77/0, `playercontrols` 143/0, `selftest` 288/0, 全部 exit 0; 静态门禁全绿. `[实测]`
- 新增 21 条断言真实执行且不是自证式空断言 (静态 8 + 桌面 9 + 窄屏 4), 但只测了渐变载体自身计算值/尾巴命中/顶栏尾巴点击, 没有测渐变与字幕层的层叠与字幕可读性; 桌面夹具为 1305x900 下的 16:9 视频, 上下各有 83px 黑边, 恰好把低位字幕托离底部重压区, 掩盖了常见 16:9 屏幕 1920x1080 填充全屏时的严重压暗. `[读码]` `[实测]`
- 阻塞项 D1 详见第 4 节; 修复前不写 [PASS]. 修复方向与复核要求见第 4.5 节. 其余非阻塞残余见第 7 节.

## 2. 审查范围与工作区核对

必读文档 (已读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` (含末尾 T-20261226-03/T-04, T-20261227-01, T-20261228-01/T-02 条目), `docs/current/CONFLICTS.md` 末尾
- `docs/work/T-20261228-02/{brief,status,report}.md`, `docs/work/T-20261228-01/{brief,status,report}.md`
- `docs/work/T-20261227-01/{verdict,status}.md` (前置上下文)

工作区范围与编码:

- 本轮 T-20261228-02 改动落在允许文件: `public/app.css` (mtime 2026-12-28 11:48:38), `test/playerstage.mjs` (11:49:26), `test/README.md` / `docs/current/ARCHITECTURE.md` / `docs/current/BACKLOG.md` (11:53-11:57), `docs/work/T-20261228-02/**`. `public/index.html` (11:16:38), `test/playercontrols.mjs` (11:16:03), `test/subtitlepos.mjs` (11:16:33) 的 11:16 mtime 属 T-20261228-01, T-20261228-02 未改它们; `public/parts.json`, `test/selftest.js`, `test/runall.mjs`, `test/playmodes.mjs` 的 12-27 mtime 属已通过前置任务. 未触碰 `server.js`, `src/**`, `config/**`, `package.json`, `PROJECT-MAP.md`; 未 commit/push. `[实测]`
- `public/index.html` 25352 行全部 CRLF; `public/app.css` LF 5362 行; `test/playerstage.mjs` LF 924 行; 相关 md LF; 全部无 BOM. `[实测]`
- 凭据扫描: 任务包允许/相关文件与 tests 中未发现调试账号或口令写入 (只命中 BACKLOG 原有 "不得写入凭据" 的说明行). `[实测]`

## 3. 实际命令与结果 [实测]

全部串行执行; 正式套件使用默认端口, 运行前后无残留监听; 独立探针用专用端口 8989/9498, 独立临时 DATA/CACHE/LOGS/BROWSE_ROOT/profile, 不触碰真实 8787 实例.

| 命令 | 结果 |
| --- | --- |
| `node test/playerstage.mjs` | exit 0, `RESULT playerstage: 212 passed / 0 failed` |
| `node test/subtitlepos.mjs` | exit 0, `RESULT subtitlepos: 77 passed / 0 failed` |
| `node test/playercontrols.mjs` | exit 0, `RESULT playercontrols: 143 passed / 0 failed` |
| `node test/selftest.js` | exit 0, `缩略图版式自检:288 PASS / 0 FAIL` |
| `node test/fwlint.mjs` | exit 0, `[ok] fwlint 890 文件, 零全角` (写入 verdict 前) |
| `node test/bomlint.mjs` | exit 0, `[ok] bomlint 873 文件, 无 BOM` (写入 verdict 前) |
| `node test/commentlint.mjs` | exit 0, 扫描 178 个文件, 注释 931,966 字符, 违规 0 处 |
| `node test/partlint.mjs` | exit 0, 3 项通过 0 违规; 733 个顶层函数合法标记, counts 一致 home 90 / set 352 / both 291 |
| `node test/runall.mjs --only=doc` | exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.7s |
| `git diff --check` | exit 0 |
| 独立 headless Chrome 探针 A-F 段 `%TEMP%\t0128probe\probe.mjs` | 35/35 断言通过 (计算样式, 尾巴命中, 点击穿透, 显隐同步, 字幕几何) |
| 独立 headless Chrome 探针 1920x1080 段 (ONLY_G, 灰底与白底各一次) | 各 4/4 通过; 白底截图 `desk1920-p0-visible.png` / `desk1920-p0-hidden.png` 与灰底对照用于可读性判定 |
| 独立像素分析 `%TEMP%\t0128probe\analyze.py` 与行匹配脚本 | 结果见第 4.3 节; 对灰底字幕文字行逐行取 hidden/visible 文字峰值与同位置背景, 计算可见对比度 |

写入本 verdict 后的最终静态门禁复跑结果见本文件末尾 "最终门禁复核" 段落.

## 4. 阻塞缺陷 D1: 渐变层盖住自绘字幕, 低位字幕在控件可见时不可读

### 4.1 层叠链路 [读码] + [实测]

- `public/app.css`:
  - `.vctl` (约 5164 行): `position:absolute; inset:0; z-index:4; pointer-events:none;` 并承载 `background-image:linear-gradient(to top, rgba(0,0,0,.84) 0%, rgba(0,0,0,.68) 35%, rgba(0,0,0,.28) 64%, rgba(0,0,0,.10) 80%, rgba(0,0,0,0) 100%); background-size:100% 132px; background-position:left bottom`; 窄屏改为 140px 与 `.84/.72/.56/.24/0` 曲线. 整个 `.vctl` 是 stacking context z-index:4.
  - `.ov-top` (约 875 行): `position:absolute; z-index:2`, 同时是 stacking context; `.ov-top::before` z-index:-1 仅退到 `.ov-top` 自身内容之后, 但整个 `.ov-top` 上下文仍在 z-index:1 之上.
  - `.vsub-layer` (约 5342 行): `position:absolute; z-index:1`, `.vsub-block` 无更高层叠.
- `public/index.html`: `ensureSubLayer` 把 `#vSubLayer` appendChild 到 `vEl` (#viewer, 约 24883 行); `#vCtl` 同样挂在 #viewer; 二者为兄弟. `window.__playerCtl` 的 `.vctl` z-index:4 与 `.ov-top` z-index:2 都高于字幕层 z-index:1.
- 独立探针实测 computed: `sub.zIndex=1`, `.ov-top zIndex=2`, `.vctl zIndex=4`; 灰底截图像素显示渐变确实绘制在视频与字幕之上, 不是仅计算值存在.
- 结论: 只要控件可见 (暂停, 点击唤回, 鼠标移动唤回), `.vctl` 底部 132px/140px 渐变与 `.ov-top::before` 顶部 104px/92px 渐变都会给下方字幕再叠一层黑色; 控件隐藏 (opacity:0/visibility:hidden) 时渐变消失, 字幕恢复全亮.

### 4.2 复现步骤 (独立探针, 可作为修复后回归脚本基础)

1. 起临时隔离 `server.js`, 临时媒体目录含 ffmpeg 生成的 60s 视频: `g16.mp4` 1280x720 纯灰 `0x707070`, `g43.mp4` 640x480 同灰, `white.mp4` 1280x720 纯白, `gtall.mp4` 360x640 同灰; 各配 `<base>.zh-1.srt` 两行字幕 `BOTTOM LINE ONE` / `BOTTOM LINE TWO` (白底用 `WHITE ONE` / `WHITE TWO`, 竖屏用 `TALL ONE` / `TALL TWO`).
2. headless Chrome 打开 `http://127.0.0.1:PORT/?player=custom`, `openRel('browse/<video>')`, 暂停并把 `currentTime=2`, 打开字幕菜单点击外置字幕行, 关闭菜单.
3. 用 `requestFullscreen=()=>Promise.reject()` + 点击 `#vCtlFs` 进入伪全屏 `.vfs-pseudo` (本机自动化 Chrome 拒绝真实 Fullscreen, 与 lead 测试同路径), `window.__playerCtl.wake()` 保持控件可见; 此时 p=0 (默认), 捕获 `Page.captureScreenshot`.
4. 播放静置 > 3.5s 让控件自动隐藏 (`controlsVisible=false`, `.vctl` opacity:0/visibility:hidden, `.ov-top` 同), 同帧暂停前再截图作为同画面无渐变基线; 因视频帧静止且字幕相同, 两张图的差异只来自控件/渐变层.
5. 对字幕文字行逐行取 hidden 与 visible 截图的最大像素值, 并在字幕块左侧同一行取无字视频背景像素 (visible 与 hidden 之比给出该行实际渐变 alpha), 计算 WCAG 相对亮度对比度.

### 4.3 实测数据

探针状态:

| 场景 | p=0 块 rect (CSS px) | 结果 |
| --- | --- | --- |
| 桌面 1305x900 16:9 灰底 | block [438.91, 701.06, 866.09, 811.03]; content [0, 82.97, 1305, 817.03]; bar top 816 | block 底距 content 底 6px, 位于 bar 上方; 顶行几乎不压暗, 底行下半进入 132px 渐变尾 |
| 桌面 1305x900 4:3 灰底 | block [438.91, 784.03, 866.09, 894.00]; content [52.5, 0, 1252.5, 900]; bar top 816 | 内容填满视口高度; 底行落在 bar 内, 顶行上部进入渐变尾 |
| 桌面 1920x1080 16:9 灰底/白底 | block [703.70, 942.03, 1216.30, 1074.00] (灰底两行较宽); content [0,0,1920,1080]; bar top 996 | 常见 16:9 全屏: 内容填满视口, 字幕贴底 6px, 整个两行块处于底部渐变覆盖区 |
| 窄屏 390x844 竖屏灰底 (dpr2) | block [146.79, 715, 243.21, 762.66]; content [0,75.33,390,768.67]; bar top 732 | 底部 140px 渐变覆盖底行下半; 压暗存在但中灰底上仍保留一定对比度 |

字幕文字行对比度 (hidden 为控件隐藏基线, visible 为控件可见; 文字均白色 #ffffff, 背景为 0x707070 灰视频):

| 场景 | 行 | 控件隐藏 文字峰值 / 背景 / 对比度 | 控件可见 文字峰值 (范围, 中位) / 本行背景 / 对比度 (范围, 中位) |
| --- | --- | --- | --- |
| 1305x900 16:9 灰底 | 顶行 | 255 / 112 / 4.95:1 | 255 / 112 / 4.95:1 (完全未受影响) |
| 1305x900 16:9 灰底 | 底行 | 255 / 112 / 4.95:1 | 216..255, 中位 239 / 94..112 / 4.55..4.98:1, 中位 4.81:1 (轻微压暗) |
| 1305x900 4:3 灰底 | 顶行 | 255 / 112 / 4.95:1 | 149..227, 中位 191 / 65..99 / 3.41..4.68:1, 中位 4.17:1 |
| 1305x900 4:3 灰底 | 底行 | 255 / 112 / 4.95:1 | 56..91, 中位 70 / 24..40 / 1.51..2.17:1, 中位 1.76:1 (严重压暗) |
| 1920x1080 16:9 灰底 | 顶行 | 255 / 112 / 4.95:1 | 184..248, 中位 227 / 80..108 / 4.06..4.94:1, 中位 4.67:1 |
| 1920x1080 16:9 灰底 | 底行 | 255 / 112 / 4.95:1 | 约 58..100, 中位约 75 / 约 25..40 / 约 1.3..2.4:1, 中位约 1.77:1 (严重压暗; 另有一行 y~1022 与进度条重叠, 未计入文字对比度范围) |
| 390x844 竖屏灰底 | 顶行 | 255 / 112 / 4.95:1 | 峰值 225 / 92 / 约 5.1:1 |
| 390x844 竖屏灰底 | 底行 | 255 / 112 / 4.95:1 | 峰值 173 / 67 / 约 4.4:1 (中灰底仍可读, 同样被压暗) |

渐变实际落点 (1305x900 4:3 灰底, visible vs hidden 同一无字背景像素比, `alpha = 1 - visible/hidden`):

- 顶部 104px 渐变: y=2 alpha 0.786, y=20 0.705, y=40 0.571, y=60 0.393, y=80 0.188, y=96 0.062, y=103 0.009, y>=110 0.000. 证明 `.ov-top::before` 确实绘制在视频之上, 且 z-index:-1 只在 `.ov-top` 上下文内部退到文字/按钮之后 (顶栏文字与按钮截图清晰, 未被自身渐变盖住).
- 底部 132px 渐变: 距底 0px alpha 0.839, 9px 0.812, 19px 0.777, 29px 0.741, 39px 0.705, 49px 0.643, 59px 0.545, 69px 0.438, 79px 0.330, 83px (bar 顶) 0.295, 94px 0.196, 109px 0.089, 129px 0.009, 131px 0.000. 证明根层渐变真实可见; 同时显示 bar 上方新增尾巴在 83..131px 仍有最高约 0.30 的 alpha, 正好落到 "字面贴底" 后位于 bar 上方的字幕行上.
- 白底 1920x1080 截图 (`desk1920-p0-visible.png` 对比 `desk1920-p0-hidden.png`): 纯白背景下, 白色字幕与白色背景被同一渐变按 `(1-alpha)` 等比压暗, 相对亮度对比在任意 alpha>0 时为 1.00:1, 仅剩 0.5px 的深色 text-shadow 描边; 截图中 `WHITE ONE` 只剩灰色轮廓, `WHITE TWO` 几乎完全融入底部暗带, 控件隐藏后两行白字恢复可见. 这不是 "轻微压暗", 而是低字幕在最需要看清的暂停/寻址状态下接近不可读.

### 4.4 为什么是阻塞缺陷

- T-20261228-01 的用户指令是 "移除安全区底边, 字面贴底", 用户已人工确认; T-20261228-02 在未改变字幕层的情况下新增/加高渐变载体. 二者叠加后, 只要控件可见, p=0 低位字幕在常见 16:9 全屏 (1920x1080, content 填满视口, 字幕底边距视口底 6px) 或 4:3 视频于 1305x900 全屏时, 底行文字峰值由 255 降到约 70-75, 对比度由 4.95:1 降到约 1.5-1.8:1; 白底或亮画面下更差. 这超出了 T-20261228-01 已知取舍 "底栏可见时低位字幕可能被底栏覆盖" 的合理范围: 被底栏覆盖可以理解为 bar 区域遮挡, 但此处是渐变把整个字幕底行压到接近背景亮度, 而且影响延伸到 bar 上方 48px 的尾巴区 (桌面 84->132px).
- T-20261228-02 report 第 5 节只写 "轻微压暗靠近底部的画面/字幕" 并列为待观感反馈残余; 实测 1305x900 4:3 底行对比度跌至 1.51:1, 白底几乎不可见, 不属轻微. 当前用户只对方案方向 ("建议没问题") 表态, 记录中未见用户对最终成品该压暗程度的明确接受; 验收标准要求确认可读性, 因此不能按 [PASS] 放行.
- 归因说明: `.vctl` 根层与旧 `.vctl-bar` 背景同属 z-index:4 上下文, 旧 84px 渐变在 bar 区域内原本就压在 z-index:1 字幕层上 (T-20261227-01/T-20261228-01 已存在), 并非本任务独创; 但 T-20261228-02 将渐变改为 132px/140px, 提高中段 alpha (.68@35%/.28@64% 对比旧 .55@55% 后衰减), 并把覆盖区向 bar 上方外扩 48px/28px, 显著加重了底行压暗 (1920x1080 底行可见文字中位从旧渐变下约 140 级别降到约 75; T-01 前的旧安全区把它移出 bar 时底行原本全亮). 本任务有机会也有责任在承载新渐变时理顺 z-order 或明确取得接受, 因此 D1 记在 T-20261228-02 名下要求修复. T-20261228-01 的几何契约单独 [PASS].

### 4.5 修复要求与复核标准

- 目标: 保持本任务已实现的渐变高度/曲线/颜色, 尾巴区 pointer-events:none 不新增命中区, 控件条尺寸/交互不变, 显隐同步不变; 同时保证控件可见时自绘字幕层 (0%-100% 各级位置) 绘制在顶/底渐变之上而仍位于可交互控件之下或不被控件遮挡到不可读 (具体 z-order/独立 scrim 层方案由 lead 定, 允许改 `public/app.css`; 若需改 `public/index.html` 属任务包外, 请先更新 brief 或与用户确认).
- 回归补充 (由 lead 实施, 复核者只给要求): `test/playerstage.mjs` 增加覆盖 "内容填满视口的全屏画面" (如 1920x1080 + 16:9 视频, 或 1305x900 + 4:3 视频) 的 p=0 字幕+控件可见断言, 校验字幕相对渐变的 z-order 或可见文字/对比度 (亮色或白色画面下控件可见与控件隐藏对比); 覆盖顶/底两个方向, 不只测 1305x900 16:9 上下留 83px 黑边的情形.
- 修复后复跑: `playerstage`, `subtitlepos`, `playercontrols`, `selftest`, 静态门禁, 并回写 report/status; 如用户最终明确接受当前压暗作为取舍, 需在任务记录写明并由 lead/用户确认, 复核者再按书面接受重新评估 (当前无此记录, 按缺陷处理).

## 5. 其余实现核对 [读码] + [实测]

### 5.1 CSS 静态读码

- `.ov-top` 旧 `background:linear-gradient(...)` 已移除, 现仅 padding 与 z-index:2; 全文件无其它 `.ov-top` 背景覆盖规则 (只有 `body.lbnb .ov-top` 调 padding 与 `#viewer.vfs-video...` transition). `[读码]`
- `.ov-top::before`: `content:""; position:absolute; left:0; right:0; top:0; height:calc(104px + env(safe-area-inset-top, 0px)); z-index:-1; pointer-events:none; background:linear-gradient(to bottom, rgba(0,0,0,.80) 0%, rgba(0,0,0,.64) 32%, rgba(0,0,0,.42) 55%, rgba(0,0,0,.18) 78%, rgba(0,0,0,0) 100%)`. 窄屏 `@media (max-width:720px)` 内 `.ov-top::before{height:calc(92px + env(safe-area-inset-top, 0px))}`. 绝对定位不参与 flex, 不改变 53/49px 顶栏高度. `[读码]`
- `.vctl` 新增 `background-image` 桌面 5 停, `background-position:left bottom; background-size:100% 132px; background-repeat:no-repeat`; 窄屏媒体查询内覆盖为移动曲线与 140px; base 的 position/pe 保持. `[读码]`
- `.vctl .vctl-bar` 旧 `background:linear-gradient(to top,...)` 已移除; 全文件无其它 `.vctl-bar` 背景覆盖规则. `[读码]`
- `.vctl .vctl-track`: `background:rgba(255,255,255,.32); box-shadow:0 0 0 1px rgba(0,0,0,.30)`; `.vctl .vctl-buf`: rgba(255,255,255,.46); `.vctl-fill` 仍 #4c9aff; `.vctl-knob` 仍 #fff + 原阴影. `[读码]`
- 选择器作用域: `.ov-top` 与 `.vctl` 为全局灯箱规则, 不限 `.vfs-video`; 因此窗口态视频灯箱也应用了新渐变 (顶栏 104px 与底栏 132px). brief 主要描述全屏控件, 但规则位置沿用原 `.ov-top`/`.vctl-bar` 共享层, 未造成窗口态布局错误; 窗口态 1305x900 16:9 截图字幕仍清晰 (卡片底距视口底较大). 列为非阻塞注意: 若产品期望仅全屏生效需另行限定选择器; 当前不据此退回. `[读码]` `[实测]`

### 5.2 计算样式独立实测 (headless Chrome, 伪全屏与窄屏)

| 项目 | 桌面 1305x900 实测 | 窄屏 390x844 (dpr2) 实测 |
| --- | --- | --- |
| `.ov-top` 高度 / background-image | 53px / none | 49px / none |
| `.ov-top::before` | height 104px, position absolute, z-index -1, pointer-events none, display block, 5 停曲线 (.8/.64/.42/.18/0) | height 92px, 同 5 停曲线, absolute/z -1/pe none |
| `.vctl` rect / background-image / size / pos / repeat / pe | 0,0,1305,900 / 桌面 5 停曲线 (.84/.68/.28/.1/0) / `100% 132px` / `0% 100%` (left bottom) / no-repeat / none | full 390x844 / 移动 5 停曲线 (.84/.72/.56/.24/0) / `100% 140px` / left bottom / no-repeat / none |
| `.vctl-bar` 高度 / background-image / pointer-events | 84px / none / auto | 112px / none / auto |
| `.vctl-track` | height 4px, bg rgba(255,255,255,0.32), shadow rgba(0,0,0,0.3) 0px 0px 0px 1px | height 5px, 同 bg/shadow |
| `.vctl-buf` | bg rgba(255,255,255,0.46) | 同 .46 |
| `.vctl-fill` / `.vctl-knob` | rgb(76,154,255) / rgb(255,255,255) + rgba(0,0,0,0.5) 0 1px 4px 未变 | 同左 |
| 控件隐藏后 (播放静置 > 3s) | `.vctl` opacity 0 visibility hidden; `.ov-top` opacity 0 visibility hidden; 灰底截图无渐变 | 同: root/top opacity 0 visibility hidden; 灰底截图无渐变 |

窄屏媒体查询在仅窗口态时也读到 49/112/92/140px; 上表窄屏计算值另在进入伪全屏后复测, 结果一致 (E 段断言). `[实测]`

### 5.3 尾巴区命中, 点击穿透与控件可交互性

- 桌面 1305x900 全屏 (16:9 灰底, 控件可见, 坐标 x=653):
  - 顶栏尾巴 y=73 (bar 底 53 + 20), y=98 (bar 底+45): `elementFromPoint` 均为 `VIDEO`, isVideo=true.
  - 底栏尾巴 y=796 (bar top 816 - 20), y=776 (bar top - 40): 均为 `VIDEO`, isVideo=true.
  - 栏中心 y=858: 命中 `DIV#vCtlBar`; `#vCtlPlay` 中心: 命中 button 内 `path` (insideBtn=true); 轨道中心: 命中 `DIV#vCtlBuf` (closest #vCtlProg 为真); 字幕块中心: 命中 `VIDEO` (pointer-events:none 生效).
- 桌面点击穿透实测: 点击底栏尾巴 (x653,y796) 播放状态 paused->playing 成功, 再点一次 playing->paused 成功; 点击顶栏尾巴 (x653,y73) 同样 play->pause 成功. 官方 `playerstage` 只测顶栏尾巴点击, 复核者额外验证底栏尾巴点击也生效. `[实测]`
- 窄屏 390x844 伪全屏: x=195, topTail20 y=69, bottomTail20 y=712, bottomTail50 y=682 全部命中 `VIDEO`. `[实测]`
- 控件自身文字/按钮: `.ov-top::before` z-index:-1 在 `.ov-top` 上下文内退到文字/按钮之后; `.vctl` 背景在根层元素背景层, 子元素 `.vctl-bar` 与其按钮/进度条绘制在上方; 截图与命中测试确认标题/按钮可读可点. 唯一被盖住的是兄弟层 `#vSubLayer` (D1). `[实测]`

### 5.4 进度条对比独立观察

- 桌面 1920x1080 白底视频, 控件可见, 临时将进度值固定为 0% 且缓冲宽度固定前测量 (--vpos=0, --vbuf=0; 注意生产 JS 会写内联 width, 复核时 --vbuf 变量覆盖未生效, 故缓冲段仅按计算样式确认 .46, 未单独做像素对比): 轨道中心像素约 (200..201,200..201,200..201), 同行左侧无控件区域被渐变压暗后的白底背景约 (107,107,107), 对比度约 3.2:1; 轨道上下可见 1px 深色描边 (边缘像素约 2..76, 外侧回到底部渐变背景), 比旧 .24 无描边明显. 蓝填充像素 (76,154,255) 对同行压暗后白底背景对比度约 1.87:1, 仍偏低; 与本任务 report 已列为残余 ("已播放蓝色亮度对比仍有限") 一致, 且 brief 要求填充色不变, 不据此退回. `[实测]`

## 6. 新增测试断言评估 (test/playerstage.mjs)

- 数量核对: 静态 CSS 8 条 (topScrimRules 2 条曲线 2 个, .ov-top 无渐变, vctlScrimRules 2 条曲线 2 个, .vctl-bar 无渐变, .vctl-track .32+shadow, .vctl-buf .46), 桌面 9 条 (53/84 高度, top 5 停, 104px/z/pe, top/bg none, root 132px/曲线/pe, track .32/.46/阴影, 顶尾命中, 底尾命中, 顶尾点击播放暂停), 窄屏 4 条 (49/112, 92px 曲线, 140px 移动曲线, track/shadow) = 21 条; 与 212-191=21 一致. `[实测]`
- 断言有效性: 静态正则直接读真实 `public/app.css` 去注释后规则体, 精确匹配数值/曲线/关键字; 浏览器侧读 `getComputedStyle` 真实计算值与 `elementFromPoint`/真实 CDP 点击, 未发现条件恒真, 跳过执行或只与自身常量比较的自证式断言; 官方独立复跑 212/0 与探针 35/35 互证. `[实测]` `[读码]`
- 漏测与脆弱点 (非独立阻塞, 与 D1 相关):
  1. 没有字幕层与渐变层 z-order/可读性断言, 也没有控件可见/隐藏条件下字幕像素或对比度对比; 导致 D1 未被 212 条覆盖.
  2. 桌面全屏夹具为 1305x900 下 16:9 视频, 上下各留约 83px 黑边, p=0 字幕底距视口底约 89px, 只擦到 132px 渐变尾的最上沿, 底行仍保留 4.55:1 以上; 未覆盖 16:9 屏幕 (1920x1080) 或 4:3 内容填满 1305x900 时字幕深入渐变重压区的情况.
  3. 尾巴点击只断言顶栏尾巴; 底栏尾巴仅 `elementFromPoint` 未点击. 复核者实测底栏尾巴点击正常, 属覆盖缺口而非当前实现失败.
  4. 窄屏段在退出伪全屏后的窗口态测量计算值 (`.vctl` 已隐藏), 未在窄屏全屏可见态验证渐变真实绘制/命中; 复核者另行在窄屏伪全屏验证了计算值, 尾巴命中和隐藏同步, 当前实现通过.
  5. 静态窄屏 92px/140px 断言只验证存在某条规则, 未在静态层验证位于 @media(max-width:720px); 浏览器窄屏计算值 92px/140px 可补足, 当前实现通过.
- 结论: 212 条断言可作为实现数值与基础交互回归, 但不能替代 D1 所需的字幕可读性/层叠测试; 退回时要求补测.

## 7. 文档与非阻塞残余

1. `docs/work/T-20261228-02/report.md` 第 5 节称底部软尾巴会 "轻微压暗靠近底部的画面/字幕" 并列为待观感反馈; 实测在 bar 内字幕底行对比度 1.5-2.4:1, 白底接近不可辨, 非轻微. 修复后应更新报告与残余口径.
2. `docs/current/ARCHITECTURE.md` T-20261228-02 条目数值/曲线/点击穿透/显隐描述与实现一致; 未提及渐变与自绘字幕层 z-order; 修复 D1 后需同步层叠口径 (若修改了 scrim 承载/层级). `test/README.md` `playerstage.mjs` 行描述与现有测试一致; `BACKLOG.md` T-20261228-02 收口条目数值一致, 但 "复核与完整回归见 docs/work/T-20261228-02/" 应在本轮 [RETURN]->修复->[PASS] 后再回写最终状态.
3. 进度条已播放蓝填充在白底仍仅约 1.87:1 (按 report 残余, 不阻断本任务; brief 明确填充色不变). 4K/高 DPI 下渐变固定 px 高度占比更小, 未覆盖; 沿用 report 残余.
4. 真实原生 Fullscreen API 在本机自动化被拒, 复核与 lead 测试均用伪全屏/状态垫片; 真机与原生全屏肉眼观感仍属发布前人工确认残余.
5. 完整 `node test/runall.mjs --iso` 未由复核者执行 (按前例由 lead 在复核闭环后执行), 本轮已独立复跑 playerstage/subtitlepos/playercontrols/selftest 与全部静态门禁.
6. 探针自身记录: 独立探针初版因探针代码误用 `document.exitFullscreen()` 在非活动文档抛错及 1920x1080 加载时序导致 G 段首次未取到字幕; 修正探针脚本 (只在伪全屏内 `window.__playerCtl.exitPseudoFs()`, 1920 段等待 4.8s 并重试字幕行) 后灰底/白底 1920 段与 A-F 段全部通过, 最终产品页面无未捕获异常. 属复核工具问题, 非产品缺陷.

## 8. 临时产物与清理

- 复核探针脚本 `%TEMP%\t0128probe\probe.mjs`, 分析脚本 `analyze.py`, 夹具, 截图, 状态 JSON, 官方套件日志全部放在 `%TEMP%\t0128probe\` 与系统临时 `t0128-run-*`; 未写入仓库任何其它文件.
- 复核结束时已结束临时 server 与 headless Chrome 进程并删除上述临时目录; 仓库仅新增两份 verdict 文件, 未 commit/push.

## 9. 最终门禁复核 (含本 verdict 与 T-20261228-01 verdict)

- `node test/fwlint.mjs`: exit 0, `[ok] fwlint 892 文件, 零全角` (写入两份 verdict 前为 890 文件; 本 verdict 首次写入时曾含 20 处 U+3001 并列逗号与 1 处 U+2248, 已改为 ASCII 逗号与 `~` 后复跑全绿; T-20261228-01 verdict 中的旧注释引用也改为 ASCII 描述).
- `node test/bomlint.mjs`: exit 0, `[ok] bomlint 875 文件, 无 BOM` (写入前 873).
- `node test/runall.mjs --only=doc`: exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.7s; commentlint 违规 0 处, partlint 3 项 0 违规, versionlint/themelint/changeloglint 全过.
- `git diff --check`: exit 0 (限定已跟踪改动; 两份未跟踪 verdict 的编码/行尾另行核对: UTF-8 无 BOM, LF, 无非 ASCII 标点).
- 复核结束时工作区仅新增 `docs/work/T-20261228-01/verdict.md` 与 `docs/work/T-20261228-02/verdict.md`, 未修改任何产品代码, 测试, 其它文档或配置, 未 commit/push.
