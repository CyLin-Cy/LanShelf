# T-20261228-02 复审结论 (r2)

任务编号: T-20261228-02
任务名称: 全屏控件顶/底渐变黑边与进度条对比调整
复审者: t0128-reviewer (独立只读复核, 仅写本 verdict-r2)
复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (工作区另含 T-20261226-03/T-04, T-20261227-01, T-20261228-01 已通过改动与桌面 12.26 归档; 全部未提交)
首轮结论: `docs/work/T-20261228-02/verdict.md` **[RETURN]** 退回, 阻塞 D1 (渐变层盖住自绘字幕). 首轮 verdict 原样保留作为历史记录.
最后更新时间: 2026-12-28 12:52 +08:00

结论: **[PASS] 接受**

## 1. 复审摘要

- D1 返工已按首轮复核要求关闭: 顶/底渐变从 `.ov-top::before` 与 `.vctl` 根背景迁到 `#viewer::before` / `#viewer::after` 两个绝对定位伪元素 (`pointer-events:none; z-index:1`), 位于 stage video 之上, 自绘字幕层 `#vSubLayer` 升到 `z-index:2` 后位于渐变之上; 控件层顺延 `ov-top 3 / nav 4 / vctl 5 / ov-link 6 / #vToast 7 / #vCancelled 8 / #vChoose 9`, 相对顺序保持不变. `public/app.css` 中旧 `.ov-top::before` 与 `.ov-top`/`.vctl`/`.vctl-bar` 渐变背景均已移除. `[读码]` `[实测]`
- 独立探针 (非 lead 测试代码) 50/50 断言通过, 独立复跑官方套件 `playerstage` 239/0, `subtitlepos` 77/0, `playercontrols` 143/0, `selftest` 288/0, 全部 exit 0; 静态门禁全绿. `[实测]`
- 原 D1 像素实测 (独立截图 + Pillow 像素分析): 控件可见时自绘字幕文字峰值保持 255, 不再被渐变压暗; 背景仍被渐变真实压暗 (同位置 visible/hidden 比值测得的 alpha 曲线与首轮逐点一致). 灰底 1305x900 4:3 底行中位文字值 255 (首轮 70), 对比中位 16.48:1 (首轮 1.76:1); 灰底 1920x1080 16:9 底行中位 255 (首轮 75), 对比中位 16.29:1 (首轮 1.77:1); 1920x1080 纯白满屏 p=0 底行可见白像素 2341/10240, 峰值 255, 背景采样 (73,73,73), 隐藏基线背景 255; p=100 顶行可见白像素 1392/8320, 峰值 255, 背景采样 (202,202,202), 隐藏基线 255. `[实测]`
- 显隐与过渡独立实测: windowed 暂停时 `:has(.vctl.show)::after` 可见, 播放自动隐藏底栏后仅底渐变与底栏同步淡出, 顶渐变与顶栏常显; fullscreen 整层隐藏时两渐变同时 opacity 0/visibility hidden; 唤醒恢复. 正常动效 `transition-duration:0.18s, 0.18s` (root/before/after), 70ms 采样 root 与 after 的 opacity 同为 0.362057 (淡出) / 0.638364 (淡入), 结束分别为 0/hidden 与 1/visible; `prefers-reduced-motion: reduce` 下四者均为 0s. `[实测]`
- 层叠重排后控件可交互性独立实测: 顶/底尾巴 `elementFromPoint` 命中 video 且点击切换播放/暂停; 播放/静音按钮点击生效; 模式菜单 (#vCtlModeMenu, z60) 与字幕菜单 (#vSubMenu, z60) 按钮命中; 外链面板 z6 复制按钮命中; toast z7 显示且 pointer-events none; 取消卡 z8 与选择屏 z9 的按钮分别命中; 切到图片灯箱后底渐变隐藏且不残留. T-20261228-01 的字幕几何, 菜单, 字号, 富文本与存储回归保持通过. `[实测]`
- 未发现新的阻塞缺陷; 判定 **[PASS] 接受**. 非阻塞残余见第 8 节. 完整 `node test/runall.mjs --iso` 仍由 lead 在本复审 PASS 后执行收口.

## 2. 复审范围与工作区核对

必读文档 (已读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md` (含末尾 T-20261227-01, T-20261228-02 D1 返工后最终口径条目), `docs/current/BACKLOG.md` (T-20261228-02 收口条目)
- `docs/work/T-20261228-02/{brief,status,report,verdict}.md` 与 `evidence/{playerstage-r2.log,targeted-iso-r2.log}`
- `docs/work/T-20261228-01/{brief,status,report,verdict}.md` (确认 T-01 结论 [PASS] 不变, 返工未改其产品代码)
- `test/README.md` `playerstage.mjs` 行

返工改动范围与基线:

- `HEAD` 仍为 `d30729dc4cc9e186407cb5183f1f0046e379aa9f`, 工作区全部未提交. `[实测]`
- 返工产品/测试文件: `public/app.css` (mtime 2026-12-28 12:20:32, LF 5367 行, 较首轮 +5 行), `test/playerstage.mjs` (12:30:47, LF 1084 行, 较首轮 924 行增加 B3/新断言). `public/index.html` 仍为 11:16:38 (T-20261228-01 时间戳, 返工未触碰), 25352 行全 CRLF; `public/parts.json`, `test/playercontrols.mjs`, `test/subtitlepos.mjs`, `test/selftest.js`, `test/runall.mjs`, `test/playmodes.mjs` 均为 12-27 或 11:16 时间戳, 返工未触碰. `[实测]`
- 返工文档: `docs/current/ARCHITECTURE.md` (12:27:08), `test/README.md` (12:30:54), `docs/current/BACKLOG.md` (12:31:59), `docs/work/T-20261228-02/{brief,report,status}.md` (12:31), 以及 T-20261228-01 包内 `report.md`/`status.md` (12:31) 与两份 evidence 副本同步 playerstage 239 结果; 属文档同步, 无产品行为改动. 12:32 之后仅本复审新增 `verdict-r2.md`, 未改首轮 `verdict.md` 或任何产品/测试文件. `[实测]`
- 相关文档与 verdict 均 UTF-8 无 BOM, LF; 未发现凭据写入 (返工未新增账号/口令). 复核仅写本 verdict-r2 一个仓库文件, 未 commit/push. `[实测]`
- 技能/工具: 本会话技能目录无 LanShelf 播放器专用技能; 使用本机 shell, read/grep, Node v26.15.0, 本机 headless Chrome 159, ffmpeg, 系统临时探针 `%TEMP%\t0128probe\probe-r2.mjs` 与 Pillow 像素分析 `analyze-r2.py`. `[实测]`

## 3. 实际命令与结果 [实测]

全部由复审者串行执行; 官方套件使用默认端口且运行前后无残留监听; 自写探针使用专用端口 8989/9498 与独立临时 DATA/CACHE/LOGS/BROWSE_ROOT/Chrome profile, 不触碰真实 8787 实例.

| 命令 | 结果 |
| --- | --- |
| `node test/playerstage.mjs` | exit 0, `RESULT playerstage: 239 passed / 0 failed` (含 B3 像素回归) |
| `node test/subtitlepos.mjs` | exit 0, `RESULT subtitlepos: 77 passed / 0 failed` |
| `node test/playercontrols.mjs` | exit 0, `RESULT playercontrols: 143 passed / 0 failed` |
| `node test/selftest.js` | exit 0, `缩略图版式自检:288 PASS / 0 FAIL` |
| `node test/fwlint.mjs` | exit 0, `[ok] fwlint 892 文件, 零全角` (写入本 verdict-r2 前) |
| `node test/bomlint.mjs` | exit 0, `[ok] bomlint 875 文件, 无 BOM` (写入本 verdict-r2 前) |
| `node test/commentlint.mjs` | exit 0, 扫描 178 个文件, 注释 932,526 字符, 违规 0 处 |
| `node test/partlint.mjs` | exit 0, 3 项通过 0 违规; 733 个顶层函数均有合法标记, counts 一致 home 90 / set 352 / both 291 |
| `node test/runall.mjs --only=doc` | exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.8s |
| `git diff --check` | exit 0 |
| 独立探针 `%TEMP%\t0128probe\probe-r2.mjs` | 最终 50 项断言全过, failed=0, `Z no uncaught page exceptions`; 初始运行 4 个 FAIL 全为探针自身假设 (宿主默认 reduced-motion 使 transition 为 0s, 静音初始值为 true, STATE 漏采 top transitionDuration), 修正探针后复跑 50/50, 详见第 7 节 |
| 独立像素分析 `%TEMP%\t0128probe\analyze-r2.py` | 结果见第 4 节; 与 lead B3 独立实测计数互相印证 (p=0 白像素 2341, p=100 白像素 1392, 背景 73/202, 均逐值一致) |

写入本 verdict-r2 后的最终门禁复跑结果见本文件末尾 "最终门禁复核" 段落.

## 4. 原 D1 关闭证据 (独立实测)

### 4.1 层叠与载体 [读码] + [实测]

- `public/app.css` 约 875-887 行:

```text
#viewer::before,#viewer::after{content:"";position:absolute;left:0;right:0;pointer-events:none;z-index:1}
#viewer::before{top:0;height:calc(104px + env(safe-area-inset-top, 0px)); background:linear-gradient(to bottom, .80 0%, .64 32%, .42 55%, .18 78%, 0 100%); transition:opacity .18s ease,visibility .18s ease}
#viewer::after{bottom:0;height:132px; background:linear-gradient(to top, .84 0%, .68 35%, .28 64%, .10 80%, 0 100%); opacity:0;visibility:hidden;transition:opacity .18s ease,visibility .18s ease}
#viewer:has(.vctl.show)::after{opacity:1;visibility:visible}
#viewer.vfs-video.vchrome-hidden::before{opacity:0;visibility:hidden}
```

  - 窄屏 `@media (max-width:720px)`: `#viewer::before{height:calc(92px + env(safe-area-inset-top, 0px))}`; `#viewer::after{height:140px;background-image:linear-gradient(to top,.84 0%,.72 35%,.56 55%,.24 78%,0 100%)}`. `[读码]`
  - `prefers-reduced-motion: reduce`: `#viewer::before,#viewer::after{transition:none}`. `[读码]`
  - `.ov-top::before` 规则已删除 (全文件零匹配); `.ov-top` 仅 padding 与 `z-index:3`; `.vctl` `z-index:5` 无背景图; `.vctl-bar` 无背景; `.vsub-layer` `z-index:2`. `[读码]` `[实测]`
- 独立探针 computed z-order (实际 DOM, 非仅静态文本):

| 元素 | computed z-index | 备注 |
| --- | --- | --- |
| `#viewer` | 100 | position fixed, 内部 stacking context |
| `#viewer::before` / `#viewer::after` | 1 | absolute, pointer-events none, content `""` |
| `#vSubLayer` | 2 | absolute, pointer-events none, 显示时 block |
| `.ov-top` (#viewer .ov-top) | 3 | absolute |
| `#vNext` / `.nav` | 4 | absolute |
| `#vCtl` (.vctl) | 5 | absolute, inset 0, pointer-events none |
| `#vLink` (.ov-link) | 6 | 外链面板 |
| `#vToast` | 7 | pointer-events none, 创建后显示 z7 |
| `#vCancelled` | 8 | show 时 display flex, 卡片按钮命中 |
| `#vChoose` | 9 | show 时 display flex, 使用按钮命中 |
| `#vSubMenu` / `#vCtlModeMenu` | 60 | fixed, 打开时按钮均命中 |
| `#vCtlHud` / `#vCtlBufSpin` | 6 / 3 | 上下文内值保持 |

- 实际 DOM 命中/交互验证 (1305x900 伪全屏全屏态, 浏览器 CDP 真实点击):
  - 尾巴: `x=653`, 顶尾 y=73 (bar 底 53+20), y=98 (+45); 底尾 y=796 (bar top 816-20), y=776 (-40): 全部 `elementFromPoint` 为 `VIDEO`, isVideo=true; 查看器中心 (653,450) 为 VIDEO; 栏中心 (653,858) 为 `DIV#vCtlBar`.
  - 点击底尾 y=796 与顶尾 y=73 均实现 paused->playing->paused 切换 (两次点击各验证播放与暂停). `[实测]`
  - 播放按钮 `#vCtlPlay` 点击切换播放/暂停; 静音按钮 `#vCtlMute` 点击切换 `is-muted` (初始 true -> false -> true). `[实测]`
  - 模式菜单: 点 `#vCtlMode` 后 `#vCtlModeMenu.hidden=false`, 第一项中心命中 `closest('#vCtlModeMenu')`, 首项文案 `播完停止`. 字幕菜单: 点 `#vSub` 后 `#vSubMenu.hidden=false`, 按钮中心命中 `closest('#vSubMenu')`. `[实测]`
  - 外链面板: `showOpenLink('browse/g16.mp4', true)` 后 `#vLink.hidden=false`, z6, `#vLinkCopy` 按钮中心命中 `closest('#vLink')`. `[实测]`
  - `#vToast`: `subHint('ZORDER TOAST PROBE', 5000)` 后显示, z7, display block, pointer-events none; 截图 `desk1305-toast.png` 可见提示条. `[实测]`
  - `#vCancelled`: `showViewerCancelled('transcode','probe')` 后显示, z8, display flex, 按钮 `#vCanAlt` 中心命中 `closest('#vCancelled')`. `#vChoose`: `showChooseDialog({kind:'transcode',name:'probe.mp4'},...)` 后显示, z9, display flex, 按钮 `#vcUse` 中心命中 `closest('#vChoose')`. 均截图留证并已关闭. `[实测]`
  - 切到图片: `openRel('browse/red.png')` 后 `cls="overlay pc-custom show"`, 无 `vfs-video`; `#vCtl` visibility hidden/opacity 0 且无 show; `#viewer::after` opacity 0/visibility hidden; `#viewer::before` opacity 1/visibility visible 与顶栏一致; 无底渐变残留. `[实测]`

### 4.2 字幕可读性与背景压暗对比 (独立截图 + 像素统计)

方法: 真实隔离 `server.js` + headless Chrome, ffmpeg 生成 60s 灰底 `0x707070` / 纯白视频, 两行外置 SRT, 自定义模式暂停 t=2s 进入伪全屏, 保持控件可见截图; 再播放静置 >3.5s 让控件自动隐藏, 同帧截图作为基线. 对字幕块上下两行分别取 `hidden` 与 `visible` 的最大像素值, 并在字幕块左侧同一行取无字视频背景像素计算局部对比度; 被进度条等控件覆盖的行单独识别, 不计入文字可读性统计.

| 场景 | 行 | 首轮 (D1) 控件可见 | r2 控件可见 (文字峰值 / 本行背景 / 对比度) | 控件隐藏基线 | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1305x900 16:9 灰底 | 顶行 | 255 / 112 / 4.95:1 | 255 (255..255) / 112 / 4.95:1 | 255 / 112 / 4.95:1 | 未受影响 |
| 1305x900 16:9 灰底 | 底行 | 中位 239 / 94..112 / 中位 4.81:1 | 255 (255..255) / 94..112 / 中位 5.49:1 (4.95..6.48) | 255 / 112 / 4.95:1 | 压暗消失, 背景仍被轻度压暗 |
| 1305x900 4:3 灰底 (填满高度) | 顶行 | 中位 191 / 3.41..4.68:1 | 255 (255..255) / 65..99 / 中位 7.63:1 (6.01..10.21) | 255 / 112 / 4.95:1 | 压暗消失, 背景显著压暗 |
| 1305x900 4:3 灰底 (填满高度) | 底行 | 中位 70 / 24..40 / 中位 1.76:1 | 255 (255..255) / 24..40 / 中位 16.48:1 (14.74..17.76) | 255 / 112 / 4.95:1 | D1 严重压暗关闭, 白字满亮 |
| 1920x1080 16:9 灰底 (填满视口) | 顶行 | 中位 227 / 4.06..4.94:1 | 255 (255..255) / 80..108 / 中位 6.01:1 (5.25..8.06) | 255 / 112 / 4.95:1 | 压暗消失 |
| 1920x1080 16:9 灰底 (填满视口) | 底行 | 中位 75 / 约 1.77:1 | 中位 255 (共 37 行, 1 行峰值 178, 其余 255) / 25..43 / 中位 16.29:1 (7.41..17.58) | 255 / 112 / 4.95:1 | D1 严重压暗关闭; 另 4 行 y=1022..1025 为进度条覆盖 (控件在上) |
| 390x844 竖屏灰底 | 顶行 | 约 225 / 约 5.1:1 | 255 (255..255) / 86..98 / 中位 6.69:1 (6.10..7.34) | 255 / 112 / 4.95:1 | 压暗消失 |
| 390x844 竖屏灰底 | 底行 | 约 173 / 约 4.4:1 | 255 (255..255) / 59..75 / 中位 9.82:1 (8.72..11.20) | 255 / 112 / 4.95:1 | 压暗消失 |

- 1920x1080 纯白满屏 + 白色字幕 (首轮几乎不可见的关键场景):
  - p=0 (block=[799.88,942.03,1120.12,1074], 底行进入 132px 底渐变): 控件可见截图 `white1920-p0-visible.png` 中 `WHITE TWO` 为明亮纯白, 底行带区域 [800..1120] x [1028..1060] 内 RGB>=245 的白像素 2341/10240, 峰值 255; 同为白底的隐藏基线该区域亮像素 8414/10240 (其余为字形描边像素), 峰值 255. 背景采样 (400,1044): 可见 (73,73,73), 隐藏 (255,255,255); 可见白字峰值相对局部背景对比度 9.00:1. 逐行最大值 y=1028..1060 全为 255, 背景从 96 递减到 58. `[实测]`
  - p=100 (block top=59, 顶行进入 104px 顶渐变带): 可见截图 `white1920-p100-visible.png` 中 `WHITE ONE` 白色字形保持, 区域 [800..1120] x [65..91] 内亮像素 1392/8320, 峰值 255; 隐藏基线亮像素 7068/8320, 峰值 255. 背景采样 (400,78): 可见 (202,202,202), 隐藏 (255,255,255); 白字峰值相对可见背景对比度 1.64:1 (白底纯白画面上顶部渐变较浅; 修复前白字被压暗后更差; 字形本身已不再被压暗, 相对隐藏白底 1.00:1 有改善). `[实测]`
- 关键判断: 在灰底上控件可见时对比度不但未下降, 反而高于控件隐藏基线 (背景被压暗而文字保持 255); 在纯白底上文字保持 255 而背景被压暗到 73/202, 不再出现首轮白字与白底一同被等比压暗至几乎融为一体的现象. D1 关闭. `[实测]`

### 4.3 渐变仍然真实绘制在视频之上 (未丢失)

1305x900 4:3 灰底, 同位置无字背景列 `x=398` 的 `alpha = 1 - visible/hidden` (hidden 全为 112):

- 顶部 `#viewer::before` (104px): y=2 alpha 0.786, y=20 0.705, y=40 0.571, y=52 0.464, y=60 0.393, y=80 0.188, y=96 0.062, y=103 0.009, y=110 0.000. 与首轮复核同一采样点逐值一致. `[实测]`
- 底部 `#viewer::after` (132px, 距底距离): 0px 0.839, 9px 0.812, 19px 0.777, 29px 0.741, 39px 0.705, 49px 0.643, 59px 0.545, 69px 0.438, 79px 0.330, 83px (bar 顶) 0.295, 94px 0.196, 109px 0.089, 129px 0.009, 131px 0.000. 与首轮逐值一致. `[实测]`
- 结论: 渐变数值, 曲线, 高度, 位置不变且确实绘制在视频之上; 改变的只是其 stacking context 位于字幕层 (z2) 之下, 因此字幕不再被压暗. `[实测]`

### 4.4 控件压在字幕之上 (保留的已知取舍)

- 1920x1080 16:9 灰底 p=0 底行有 4 行 (y=1022..1025) 与进度条轨道重叠: 该处无字背景采样为 178..179 (进度条像素), 而其余底行背景为 25..43; 这证明 `.vctl` z5 的进度条仍绘制在 `.vsub-layer` z2 的字幕之上. 控件自身可读可点 (第 4.1 节命中与点击), 字幕其余行保持 255; 低位字幕可能与底栏控件/进度线空间重叠, 属 report 第 6 节记录且用户此前接受的 "底栏可见时低位字幕可能被底栏覆盖" 取舍. 本轮不再将 "控件遮字幕" 判为缺陷, 但作为残余列明 (第 8 节). `[实测]`

## 5. 显隐同步, 动效与减少动态效果 [实测]

| 状态 | `#viewer::before` | `#viewer::after` | `.vctl` root / 顶栏 |
| --- | --- | --- | --- |
| windowed 暂停, 控件可见 (g16, 1305x900) | op 1, visible, h104 | op 1, visible, h132 (`:has(.vctl.show)`) | root show/op1/visible; top op1/visible |
| windowed 播放静置 >3.5s (底栏自动隐藏) | op 1, visible, h104 (保持) | op 0, hidden | root 无 show/op0/hidden; top op1/visible |
| windowed 唤醒 | op 1, visible | op 1, visible | root show/op1/visible; top op1/visible |
| fullscreen 暂停, 控件可见 (1305/1920/390 均测) | op 1, visible, h104/92 | op 1, visible, h132/140 | root op1 visible; top op1 visible |
| fullscreen 播放静置 >3.5s (`vchrome-hidden`) | op 0, hidden | op 0, hidden | root op0 hidden; top op0 hidden |
| fullscreen 唤醒 | op 1, visible | op 1, visible | root op1 visible; top op1 visible |
| 图片灯箱 (切到 red.png) | op 1, visible (顶栏在) | op 0, hidden | vctl hidden/op0, 无 vfs-video |

- windowed 底栏显隐的像素佐证 (灰底卡片底缘 x=650): y=770 可见 (111,111,111) -> 隐藏 (112,112,112) -> 唤醒 (111,111,111); y=778 107 -> 112 -> 107; 顶栏区/卡片主体 (y=120) 始终 112. 底渐变按显隐在卡片底缘小幅压暗/恢复, 顶渐变不受影响. `[实测]`
- 正常动效 (`prefers-reduced-motion: no-preference` 显式模拟): root/before/after `transition-duration` 均为 `0.18s, 0.18s`; 手动移除 `.vctl.show` 后 70ms 采样 root opacity `0.362057`, after opacity `0.362057`, after visibility `visible`; 350ms 后 root `0`, after `0`/`hidden`. 再添加 `.vctl.show` 后 70ms 两者同为 `0.638364`; 350ms 后同为 `1`, after `visible`. 说明底渐变与底栏 180ms 淡入淡出同步. `[实测]`
- `prefers-reduced-motion: reduce`: root/before/after/top 的 transition-duration 均为 `0s`. [注] 宿主 headless Chrome 默认环境似乎已是 reduce (初测未显式设置时读到 0s); 探针显式设置 no-preference 后才进行上面的 180ms 同步测试, 再设 reduce 验证 0s. 这是复核环境/探针假设修正, 非产品问题. `[实测]`

## 6. T-20261228-01 功能未受返工影响 [实测]

- 字幕几何: 1305x900 16:9 p=0 content bottom 817.03, block bottom 811.03, gap 6.00; B=6, T=0, N=728.06, travel=618.09, bottomPx=6. 1305x900 4:3 p=0 gap 6.00. 1920x1080 p=0 gap 6.00; p=100 subPos=100, block top 59, topOffset=59=T. 390x844 竖屏 p=0 gap 6.01, block rect 与隐藏前相同. `[实测]`
- 返工未改 `public/index.html`, 未改字幕几何/字号/菜单位置/存储逻辑; 官方 `subtitlepos` 77/0 (含富文本, XSS, 原生回退, 旧偏好不迁移, D1 旧字幕隐藏回归) 与 `playercontrols` 143/0 (含字幕浮层底栏显隐 0px, 字号步进, 位置步进) 独立复跑通过. `[实测]`
- 原 T-20261228-01 verdict [PASS] 继续有效, 本复审未修改该文件.

## 7. 测试增量评估

- 计数: `test/playerstage.mjs` 独立运行 239 passed / 0 failed; 较首轮 212 增加 27 条, 较 T-03 基线 191 增加 48 条 (静态 13 + 桌面/窗口态动态 15 + 窄屏 4 + B3 白底像素 16), 与 lead 报告一致. `[实测]` `[读码]`
- 断言有效性:
  - 静态正则直接读 `public/app.css` 去注释后的规则体; 覆盖 `#viewer::before/after` 承载, pointer-events none/z1, 桌面/窄屏高度与曲线, `:has(.vctl.show)::after`, `.vchrome-hidden::before`, `.ov-top` 无自带渐变与伪元素, `.vctl`/`.vctl-bar` 无渐变, z-order 链, reduced-motion, 轨道 .32 + 1px 描边 + 缓冲 .46. `[读码]`
  - 动态断言读真实 computed style: 窗口态底栏隐藏时 after op0/hidden 而 before op1/visible, 唤醒恢复; 全屏整层隐藏两渐变同时隐藏并恢复; 控件条高度 53/84 与 49/112; 尾巴命中与点击穿透; 进度条计算值. `[实测]`
  - B3 (1920x1080 纯白满屏): 新增 `w-white.mp4` 与两行 SRT; `resetSubLine` p=0 与 `nudgeSubLine(1)` x20 到 p=100; 断言字幕层 z2 > 渐变 z1, 控件可见两渐变 op1/visible; 用 CDP 截图并经内置 zlib PNG 解码统计区域像素; p=0 断言底行峰 >=250 且白像素 >=120 (实测 2341), 背景采样 <=150 (实测 73) 与隐藏基线 >=250 (实测 255); p=100 断言峰 >=250 且白像素 >=80 (实测 1392), 背景 <=235 (实测 202), 隐藏 255; 隐藏时两渐变 op0/hidden. 复核者独立探针与 Pillow 分析得到 2341/73/202/1392 等相同数值, 证明并非自证式空断言. `[实测]` `[读码]`
- 复核探针自身修正记录 (非产品问题): 初跑 4 个 FAIL 分别为 W7/W8 过渡中间值 (宿主默认 reduced-motion 直接跳到终值), W9 读取了未采集的 top.transDur, A6 未考虑 `openPausedSub` 先静音导致初值 true. 修正探针 (显式设置 no-preference/reduce, 补采字段, 按初值断言切换) 后 50/50 全过; 最终产品页面无未捕获异常. `[实测]`

## 8. 非阻塞残余与后续注意

1. 低位字幕 (位置 0%-5%) 与底栏控件/进度线仍可能在空间上重叠: 控件层 z5 在字幕 z2 之上, 1920x1080 p=0 实测进度条覆盖底行 y=1022..1025 四行; 字幕其余字形仍 255 且可读, 控件命中/点击正常. 这是 report 第 6 节及用户已接受的 "底栏可见时低位字幕可能被底栏覆盖" 取舍; 若后续要求完全无遮挡, 需另改字幕安全区或控件透明/布局设计.
2. `#viewer::after` 的显隐依赖 CSS `:has(.vctl.show)` (Chrome/Android WebView 105+, Safari 15.4+, Firefox 121+); 更旧内核不支持时底渐变不会显示, 但不影响控件条与交互; 与本机仅验证 Chromium 159 一致, 旧内核真机未测.
3. 纯白满屏 p=100 顶部渐变处白字虽保持 255, 但可见背景约 202, 对比约 1.64:1, 对纯白画面的顶部行对比仍偏弱 (隐藏白底时 1.00:1, 已改善); 属白底上渐变较浅的固有表现, 不是 D1 压暗回归, 如需更强可后续调顶部曲线/描边, 不在本任务范围.
4. 进度条已播放蓝填充在纯白画面上的亮度对比仍有限 (首轮复核约 1.87:1); 已加 1px 深色描边与更高轨道底色, 未改品牌蓝, 与 report 残余一致.
5. 固定 px 渐变在 4K/高 DPI 下占视口比例更小; 原生真实 Fullscreen API 在本机自动化被拒, 本轮使用伪全屏并验证同套 `#viewer` 伪元素规则; 真机 Android WebView/Via 与原生全屏肉眼观感仍建议发布前人工确认.
6. 窗口态顶栏 `#viewer::before` 同样在窗口态/图片灯箱应用顶部 104px (窄屏92px) 渐变; 底渐变只在自定义控件 `.vctl.show` 时出现. 与 report 第 6 节残余及首轮非阻塞注意一致; 图片灯箱实测无底渐变残留.
7. 文档小项 (非阻塞): `brief.md` 原始目标/验收段仍保留首轮 `.ov-top::before` 与 `.vctl` 背景的旧载体措辞 ("复核者只写 verdict.md" 亦未改为 verdict-r2), 已由文末 "返工记录" 与新 report/ARCHITECTURE/BACKLOG/README 覆盖; 后续可在收口时顺手把原始段标注为已被返工记录取代. T-20261228-01 的 `status.md` 仍写 "review/待复核者写 verdict.md", 待 lead 收口回写 (其 verdict [PASS] 已存在, 不影响本复审).
8. 完整 `node test/runall.mjs --iso` 未由复审者执行; 按前例由 lead 在本复审 [PASS] 后运行并还原 shots, 回写最终 report/status. 本轮已完成相邻套件独立复跑与全部静态门禁.

## 9. 临时产物与清理

- 复审探针脚本 `probe-r2.mjs`, 像素分析脚本 `analyze-r2.py`, 夹具, 截图 (win-visible/hidden/wake, desk1305-p0, desk1305-43, desk1920, white1920 p0/p100, mobile390-tall, windowed-image, overlay-cancelled/choose/toast 等), 状态 JSON 与日志全部位于 `%TEMP%\t0128probe\` 与系统临时 `t0128-run-*`; 未写入仓库其它文件.
- 复审结束时已结束临时 server 与 headless Chrome 进程并删除上述临时目录; 仓库仅新增 `docs/work/T-20261228-02/verdict-r2.md`, 未改首轮 `verdict.md`, 产品代码, 测试, 其它文档或配置, 未 commit/push.

## 10. 最终门禁复核 (含本 verdict-r2)

- `node test/fwlint.mjs`: exit 0, `[ok] fwlint 893 文件, 零全角` (写入本 verdict-r2 前为 892 文件; 本文件为 UTF-8 无 BOM, LF, 非 ASCII 仅中文正文与 ASCII 标点, 无非 ASCII 符号).
- `node test/bomlint.mjs`: exit 0, `[ok] bomlint 876 文件, 无 BOM` (写入前 875).
- `node test/runall.mjs --only=doc`: exit 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 4.6s; commentlint 违规 0 处, partlint 3 项 0 违规, versionlint/themelint/changeloglint 全过.
- `git diff --check`: exit 0 (限定已跟踪改动; 本 verdict-r2 为未跟踪新文件, 已另行核对编码与行尾).
- 复核结束时工作区仅新增 `docs/work/T-20261228-02/verdict-r2.md`; 首轮 `docs/work/T-20261228-02/verdict.md` 与 `docs/work/T-20261228-01/verdict.md` 原样保留, 未修改产品代码, 测试, 其它文档或配置, 未 commit/push.
