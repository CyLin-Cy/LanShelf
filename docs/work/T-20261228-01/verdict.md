# T-20261228-01 独立复核结论

任务编号: T-20261228-01
任务名称: 移除字幕底部安全区设计 (字面贴底 0%)
复核者: t0128-reviewer (独立只读复核, 仅写本 verdict)
复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (工作区另含 T-20261226-03/T-04, T-20261227-01 已通过前置改动与桌面 12.26 归档; T-20261228-01 与本轮 T-20261228-02 改动均未提交)
最后更新时间: 2026-12-28 12:25 +08:00

结论: **[PASS] 接受**

## 1. 结论摘要

- T-20261228-01 的实现, 测试增量与当前契约符合任务包与用户 2026-12-28 "移除安全区底边, 字面贴底" 指令: `subtitleGeometry` 不再读取 `barRect` 或计算 `bottomOverlap`, 默认 `B = SUB_POS_GAP = 6px` 恒定; `layoutSubOverlay` 不再读取 `#vCtlBar` 几何; 0% 实际落点为内容矩形 `contentRect` 底边上方 6px, 100% 顶边贴内容顶 + `T`, 底栏显隐不移动浮层. `[读码]` `[实测]`
- 独立 headless Chrome 探针在桌面 1305x900 (16:9 与 4:3 填充高度两种画面), 1920x1080 16:9, 窄屏 390x844 竖屏视频下均实测 p=0 底边距 `contentRect` 底边约 6px, 底栏隐藏前后浮层矩形 0px 变化; 纯函数探针实测有无 `barRect` 输入结果完全一致. `[实测]`
- 官方套件由复核者独立复跑: `subtitlepos` 77 passed / 0 failed, `playercontrols` 143/0, `playerstage` 212/0, `selftest` 288/0, 全部 exit 0; 静态门禁全绿. `[实测]`
- 未发现 T-20261228-01 自身的阻塞缺陷. 但存在必须列明的非阻塞残余: `public/index.html` 两处旧注释仍写 "安全区底部/顶部"; `subtitleGeometry` 留有未使用的 `cBottom`; `test/subtitlepos.mjs` 仍从 `#vCtlBar` 取矩形并把 `barRect` 传入纯函数探针; 以及 T-20261228-02 新增的高渐变层在控件可见时会压暗低位字幕的跨任务视觉问题 (已在 T-20261228-02 复核结论中判为阻塞并退回, 详见该 verdict).
- T-20261228-01 的字面贴底几何本身符合用户已人工确认并接受的取舍 "底栏可见时低位字幕可能被底栏覆盖"; 在正常播放且底栏自动隐藏时低位字幕完整明亮显示, 截图与像素实测一致. `[实测]`

## 2. 审查范围与工作区核对

必读文档 (已读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` (含末尾 T-20261226-03/T-04, T-20261227-01, T-20261228-01/T-02 条目), `docs/current/CONFLICTS.md` 末尾
- `docs/work/T-20261228-01/{brief,status,report}.md`, `docs/work/T-20261228-02/{brief,status,report}.md`
- `docs/work/T-20261227-01/{verdict,status}.md` (前置已通过上下文)

工作区范围 (`git status --short`, mtime 核对):

- 本轮 T-20261228-01 改动落在允许文件: `public/index.html` (mtime 2026-12-28 11:16:38), `test/playercontrols.mjs` (11:16:03), `test/subtitlepos.mjs` (11:16:33), `docs/current/ARCHITECTURE.md` / `docs/current/BACKLOG.md` / `test/README.md` (11:53), `docs/work/T-20261228-01/**`; `public/app.css` 与 `test/playerstage.mjs` 的 11:48-11:49 mtime 属 T-20261228-02.
- 工作区其余改动为已通过前置任务: `public/parts.json` (12-27 19:12), `test/selftest.js` (12-27 19:28), `test/runall.mjs` (12-27 20:39), `test/playmodes.mjs`, `test/playerstage.mjs` (T-03/T-04 创建), `test/subtitlepos.mjs` (T-27 创建), `docs/archive/README.md` 与 `docs/archive/2026-12-26-fullscreen-playmode/`, `docs/work/T-20261226-03/`, `T-20261226-04/`, `T-20261227-01/`.
- 未修改 `server.js`, `src/**`, `config/**`, `package.json`, `PROJECT-MAP.md`, `public/parts.json` (T-20261228-01 无新增/删除顶层函数, 未触碰). 未执行 commit/push. `[实测]`
- 凭据扫描: 在本任务允许/相关文件与 T-20261228-02 任务包中做常规凭据模式扫描 (不记录具体凭据值), 仅命中 `docs/current/BACKLOG.md` 原有关于不得写入凭据的说明文字, 无凭据泄漏. `[实测]`
- 编码/行尾: `public/index.html` 25352 行全部 CRLF, 无裸 LF, 无 BOM; `public/app.css` 5362 行 LF; `test/playercontrols.mjs`, `test/subtitlepos.mjs`, `test/playerstage.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 与两任务包 md 均为 LF, 无 BOM. `[实测]`

## 3. 实际命令与结果 [实测]

全部由复核者串行执行; 正式套件使用默认端口且运行前后确认无残留监听; 自写探针使用专用端口 8989/9498 与独立临时 DATA/CACHE/LOGS/BROWSE_ROOT, 未触碰真实 8787 实例.

| 命令 | 结果 |
| --- | --- |
| `node test/subtitlepos.mjs` | exit 0, `RESULT subtitlepos: 77 passed / 0 failed` |
| `node test/playercontrols.mjs` | exit 0, `RESULT playercontrols: 143 passed / 0 failed` |
| `node test/playerstage.mjs` | exit 0, `RESULT playerstage: 212 passed / 0 failed` |
| `node test/selftest.js` | exit 0, `缩略图版式自检:288 PASS / 0 FAIL` |
| `node test/fwlint.mjs` | exit 0, `[ok] fwlint 890 文件, 零全角` (写入本 verdict 前) |
| `node test/bomlint.mjs` | exit 0, `[ok] bomlint 873 文件, 无 BOM` (写入本 verdict 前) |
| `node test/commentlint.mjs` | exit 0, 扫描 178 个文件, 注释 931,966 字符, 违规 0 处 |
| `node test/partlint.mjs` | exit 0, 3 项通过 0 违规, 733 个顶层函数均有合法标记, counts 一致 home 90 / set 352 / both 291 |
| `node test/runall.mjs --only=doc` | exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.7s |
| `git diff --check` | exit 0 |
| 独立纯函数探针 (Node vm 提取 `window.PlayerControls`) | `subtitleGeometry.toString()` 不含 `barRect|bottomOverlap`; 多组输入结果见第 4 节; 全部符合预期 |
| 独立 headless Chrome 探针 `%TEMP%\t0128probe\probe.mjs` | A-F 段 35/35 断言通过; 1920x1080 灰底与白底补测各 4/4 通过; 无产品页面异常 (探针自身修正记录见第 6 节) |
| 独立像素分析 `%TEMP%\t0128probe\analyze.py` 与行匹配脚本 | 见 T-20261228-02 verdict 第 4 节; T-01 相关 gap/rect 读数与本 verdict 第 4 节一致 |

写入本 verdict 后的最终静态门禁复跑结果见本文件末尾 "最终门禁复核" 段落.

## 4. 逐项对照任务包 [读码] + [实测]

### 4.1 实现读码

- `public/index.html` `subtitleGeometry` (当前 `function subtitleGeometry(o)`):

```text
var c = opt.contentRect ...; cw, ch, cTop, cBottom = cTop + ch (未使用)
gap = max(0, finiteOr(opt.gap, SUB_POS_GAP));            // 默认 6
topOverlap = topBar && topBar.height > 0 ? max(0, topBar.bottom - cTop) : 0;
B = gap;                                                 // 不再读 barRect, 无 bottomOverlap
T = topOverlap > 0 ? topOverlap + gap : 0;
N = max(0, ch - B - T);
travel = max(0, N - blockH);
bottomPx = B + travel * normalizeSubPos(p) / 100;
maxWidth = cw * 0.9;
```

  - 无 `bottomOverlap`, 无 `barRect`; 传与不传 `barRect` 结果相同. `[读码]` `[实测]`
  - 顶部安全区保留 `T = topOverlap + gap`, 未重叠为 0; 符合 brief 第 2 条. `[读码]`
  - `layoutSubOverlay` 只读 `v.getBoundingClientRect()`, `vEl` 与 `vEl.querySelector('.ov-top')`; 不再出现 `#vCtlBar` 或 `barRect`; 传参为 `{contentRect, topBarRect, blockH, p}`; 不读控件可见性. `[读码]`
  - `#vCtlBar` 在 `public/index.html` 中仅剩控制器内部两处 (创建 DOM 的字符串与 `bar = root.querySelector('#vCtlBar')`), 不参与字幕几何. `[读码]`
  - 全库 grep `bottomOverlap|barRect|安全区底部|安全区顶部` 仅命中: 两任务包报告/状态与 T-20261227-01 历史计划/报告, `public/index.html` 两处旧注释 (见残余), 以及 `test/playercontrols.mjs` / `test/subtitlepos.mjs` 的忽略性输入. 未发现产品代码仍按底栏矩形计算 B. `[读码]`

### 4.2 纯函数独立探针 [实测]

| 输入 | 结果 |
| --- | --- |
| contentRect 1920x1080, topBar bottom 53, blockH 100, p=0 | `B=6, T=59, N=1015, travel=915, bottomPx=6, maxWidth=1728` |
| 同上并附加 `barRect={top:996,height:84}` | 结果逐字段相同, `B=6, bottomPx=6` |
| 同上 p=100 | `bottomPx=921 = 6 + 915`, 块顶 = contentTop + 59 |
| contentRect top 100 h720, topBar bottom 40 (无重叠), blockH 30, p=100 | `B=6, T=0, N=714, travel=678, bottomPx=6` |
| contentRect top 100 h720, topBar bottom 153 h80 (重叠53), blockH 36, p=100 | `B=6, T=59, N=655, travel=619, bottomPx=625`, 块顶 = contentTop + 59 |
| 自定义 gap=12, blockH=10, p=100 | `B=12, T=0, N=88, travel=78, bottomPx=90` (gap 仅由默认 6 或显式 opt 决定, 与底栏无关) |
| contentRect 400x120, topBar null, blockH=200, p=80 | `B=6, T=0, N=114, travel=0, bottomPx=6` (块高于安全区时 travel=0) |

### 4.3 浏览器几何独立探针 [实测]

探针使用真实隔离 `server.js` + headless Chrome (本机自动化环境 `requestFullscreen` 被拒绝, 使用伪全屏 `.vfs-pseudo`, 与 T-20261227-01/T-20261228-02 既有自动化路径一致), 加载外置双语两行 SRT, 暂停 t=2s.

| 场景 | 实测 |
| --- | --- |
| 桌面 1305x900 窗口态, 16:9 视频 | 视频 rect 1175x660.94; 浮层块底距 contentRect 底 `gapAboveBottom=6`; `B=6`; 文本两行 |
| 桌面 1305x900 伪全屏, 16:9 (content top 82.97, h 734.06, bottom 817.03) | 块 rect t=701.06 b=811.03 h=109.97; `gapAboveBottom=6.00`; `B=6, T=0, N=728.06, travel=618.09, bottomPx=6`; 块底 = content bottom - 6 |
| 同上, 底栏自动隐藏 (播放静置 > 3s, `controlsVisible=false`, `#vCtl` opacity 0 / visibility hidden, `.ov-top` 同) | 浮层仍 `.show`, 文本不变, 块 rect 与可见时逐值相同 (t/b/l 差 0px), `gapAboveBottom=6` |
| 同上, p=100 (`nudgeSubLine(1)` x20) | `subPos=100`; 块 rect t=82.97; `topOffset=0 = T`; `geo.T=0, bottomPx=624.09 = B + travel`; 块顶不小于 content top |
| 同上, `resetSubLine()` 回 0% | 块 rect 与初始逐值相同, gap 6px |
| 桌面 1305x900 伪全屏, 4:3 灰底视频 (content l52.5 w1200 h900, bottom=900) | 块 rect t=784.03 b=894.00; `gapAboveBottom=6.00`; `B=6, T=59`; 80% 位置时 `bottomPx=6` |
| 同上隐藏底栏 | 块 rect 不变, gap 6.01 |
| 窄屏 390x844 (dpr2), 竖屏视频 (content t75.33 h693.33 bottom768.67) | 块 rect t=715.00 b=762.66 h47.66; `gapAboveBottom=6.01`; `B=6, T=0, bottomPx=6`, `bottomStyle=6px` |
| 同上隐藏底栏 | 块 rect 不变 (t/b/l 相同), 仍 `.show` |
| 1920x1080 16:9 填充视口 (content 0..1080) | 块 rect t=942.03 b=1074.00 h131.97; `gapAboveBottom=6.00`; `B=6, T=59, N=1015, travel=883.03, bottomPx=6` |

结论: 0% 为 "contentRect 底边上方 6px", 底栏重叠/显隐不改变 B; 100% 顶边贴 `contentTop + T`; `bottomPx = B + travel*p/100` 成立; travel 夹 0. 用户 "字面贴底" 的几何意图成立. `[实测]`

### 4.4 是否真正符合用户意图

- 是. 几何上 0% 不再预留整条底栏高度, 而是字面贴到画面内容底边上方 GAP 6px; 与 `brief.md` 第 1-4 条一致; 用户已人工检查并反馈效果良好 (`report.md` 与 `status.md` 记录). `[文档]` + `[实测]` 几何复核一致.
- 已知取舍 "底栏可见时低位字幕可能被底栏覆盖": 实测在 content 贴近视口底部的画面 (4:3 于 1305x900, 16:9 于 1920x1080, 竖屏于 390x844 等) 中, p=0 的字幕块落在 `.vctl-bar` 84px/112px 区域内或其上方软渐变内, 控件可见时字幕变暗/被控件压住; 控件隐藏后恢复. 此点属 T-20261228-01 已知取舍 + T-20261228-02 放大后的视觉问题; T-20261228-01 几何验收不受影响, T-20261228-02 已按阻塞退回要求修复渐变层叠. `[实测]`

### 4.5 测试增量核对

- `test/playercontrols.mjs`:
  - 纯函数断言改为 `B===6, T===66, N===648, travel===612, bottomPx===6`; 新增无底栏输入与有底栏输入 `B/bottomPx/travel` 一致的忽略性断言; p=100/p=50/块高于安全区/步进/字号/内容矩形断言存在且非空转. `[读码]`
  - 浏览器 B3 段已从旧 `cueLiftLine`/`snapToLines` 断言改为自绘浮层断言: 横屏底栏可见/隐藏 0px 变化, 字号 100->130 底部不动向上长, 位置 +5% 上移, 复位回原底. 旧 `cueLiftLine` 仅保留 "已移除" 断言. `[读码]`
- `test/subtitlepos.mjs`:
  - 纯函数: 带 `barRect` 输入断言 `B===6` 且 `p=100` 在 travel 顶; 无重叠顶栏仍 `T=overlap+GAP`; 浏览器 p=0 新增 `B===6` 且 `contentBottom - blockBottom = 6 +/-1`, 并保留底栏显隐 0px 断言. `[读码]`
  - 独立复跑 77/0; 其中新断言 `B=6 / gapAboveBottom=6` 实测通过. `[实测]`
- `test/playerstage.mjs` 212/0 (含 T-20261228-02 21 条) 与 `test/selftest.js` 288/0 证明 T-20261227-01 的菜单/字号/富文本/原生回退/存储等既有功能未被 T-20261228-01 破坏. `[实测]`
- 未发现残留的旧 `barRect` 几何期望断言 (没有断言旧 B=overlap+gap 或断言旧 `bottomOverlap` 输出). `[读码]`

### 4.6 文档与注释口径

- `docs/current/ARCHITECTURE.md` T-20261227-01 条目已改为当前口径: "T-20261228-01 起移除底部安全区, 底栏不再预留高度, `B=GAP` 恒为 6px, 0% 即画面内容底边上方 6px; 顶部仍保留 `T=顶栏重叠+GAP`; `N=contentH-B-T`, `travel=max(0,N-blockH)`, `bottomPx=B+travel*p/100`". 与代码一致. `[读码]`
- `docs/current/BACKLOG.md` 追加 T-20261228-01 收口条目, 描述与实测一致; 旧 T-20261227-01 收口条目保留当时 "固定安全区 B/T" 历史快照, 已被新条目取代. `[读码]`
- `test/README.md` `playercontrols.mjs` 行已同步 "T-20261228-01 移除字幕底部安全区 B=GAP 6px, 底栏重叠不影响 0% 位置"; `subtitlepos.mjs` 行同步 "p=0 底边=content bottom-6 (底栏不再预留, 底栏重叠不影响 B)". `[读码]`
- 历史记录 `docs/work/T-20261227-01/{plan,report}.md` 中的 `barRect`/`bottomOverlap` 原文按历史保留, 不作为当前契约. `[读码]`

## 5. 非阻塞残余清单 (不阻断 T-20261228-01 验收, 建议后续清理)

1. `public/index.html` 两处旧注释仍写旧安全区口径:
   - `resetSubLine` 上方: `/** [复位符号]: 字幕位置回到 0% (安全区底部). */` (当前约 7546 行)
   - `renderSubMenu` 字幕位置段注释: `0% = 安全区底部, 100% = 安全区顶部` (当前约 7901 行)
   实际行为已是 `0% = content bottom - 6px`, `100% = content top + T`. 纯注释漂移, 不影响运行与 UI 文案; 但维护者按注释理解会误判, 建议改为 "0% = 内容底边上方 6px, 100% = 内容顶部下方 T".
2. `subtitleGeometry` 中 `var cBottom = cTop + ch;` 在移除 `bottomOverlap` 后成为未使用局部变量 (约 1181 行), 建议删除.
3. `test/subtitlepos.mjs` 仍保留旧 `barRect` 探针输入: 纯函数第 54/59 行手工传入 `barRect`; 浏览器 `geo0`/`geo100` 探针 (约 246/255 行) 仍从 `#vCtlBar` 取矩形并传入 `subtitleGeometry`. 当前断言均已改为 `B=6`/gap 6, 且该字段被函数忽略, 不构成契约漂移; 但保留 `#vCtlBar` 取样会让读者误以为生产路径仍依赖底栏矩形, 建议清理为无 `barRect` 输入. `test/playercontrols.mjs` 第 145-153 行传 `barRect` 是刻意验证 "有/无均忽略", 建议保留或注明意图.
4. `docs/current/BACKLOG.md` 较早的 T-20261227-01 收口条目仍含 "固定安全区 B/T" 表述; 属历史收口记录, 已被 T-20261228-01 条目取代, 无需改历史, 但引用时注意以最新条目为准.
5. 跨任务视觉风险: T-20261228-02 将底部渐变放到 `.vctl` 根层后, 控件可见时低位字幕会被渐变压暗甚至近乎不可读 (详见 `docs/work/T-20261228-02/verdict.md` D1 与实测像素). 该问题不影响 T-20261228-01 的几何契约, 但在 T-20261228-02 修复层叠前不应视为最终可交付的合并观感; 修复应由 T-20261228-02 处理并回归.
6. 完整 `node test/runall.mjs --iso` 未由复核者执行 (按前例由 lead 在复核后执行), 本轮独立实测为四套相邻回归全绿 + 静态门禁全绿; 正式收口仍需 lead 补完整隔离全量日志. 原生真实 Fullscreen API 在本机自动化拒绝, 使用伪全屏; 真机/真实全屏肉眼观感仍属既有残余.
7. 探针自身记录: 独立探针初版因探针代码误用 `document.exitFullscreen()` 在非活动文档抛错与 1920x1080 加载时序导致 G 段重试; 修正探针脚本后灰底/白底 1920 段与 A-F 段全部断言通过, 产品页面在最终运行中无未捕获异常. 该问题属复核工具, 非产品缺陷.

## 6. 临时产物与清理

- 复核探针脚本, 夹具, 截图, 状态 JSON 与日志全部放在 `%TEMP%\t0128probe\` 与系统临时运行目录 `t0128-run-*`, 未写入仓库其它文件.
- 复核结束时已结束 headless Chrome 与临时 server 进程, 删除 `%TEMP%\t0128probe\` 与临时运行目录; 仓库仅新增本 verdict (T-20261228-01) 与 T-20261228-02 verdict 两个文件, 未执行 commit/push.

## 7. 最终门禁复核 (含本 verdict 与 T-20261228-02 verdict)

- `node test/fwlint.mjs`: exit 0, `[ok] fwlint 892 文件, 零全角` (写入两份 verdict 前为 890 文件; 两份 verdict 首次写入时本复核者的 T-20261228-02 verdict 曾含 20 处 U+3001 并列逗号, 已改为 ASCII 逗号后复跑全绿).
- `node test/bomlint.mjs`: exit 0, `[ok] bomlint 875 文件, 无 BOM` (写入前 873).
- `node test/runall.mjs --only=doc`: exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.7s; commentlint 违规 0 处, partlint 3 项 0 违规, versionlint/themelint/changeloglint 全过.
- `git diff --check`: exit 0 (限定已跟踪改动; 两份未跟踪 verdict 的编码/行尾另行核对: UTF-8 无 BOM, LF, 无非 ASCII 标点).
- 复核结束时工作区仅新增 `docs/work/T-20261228-01/verdict.md` 与 `docs/work/T-20261228-02/verdict.md`, 未修改任何产品代码, 测试, 其它文档或配置, 未 commit/push.
