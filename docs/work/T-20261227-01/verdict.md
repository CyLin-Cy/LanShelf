# T-20261227-01 独立复核结论

任务编号: T-20261227-01

复核者: t0127-reviewer (独立只读复核)

复核基线: d30729dc4cc9e186407cb5183f1f0046e379aa9f (当前工作区另含 T-20261226-03/T-20261226-04 已通过前置改动与桌面 12.26 归档改动; T-20261227-01 改动均未提交)

结论: **[PASS] 接受** (首轮复核发现的阻塞缺陷 D1 已由 lead 修复并经复审实测关闭; 修复后的产品实现, 测试与门禁未发现阻塞性缺陷; 非阻塞边界与残余见第 5 节.)

最后更新时间: 2026-12-27 20:38 +08:00

## 1. 结论摘要

- 工作区改动范围与任务包允许范围一致: 仅 `public/index.html`, `public/app.css`, `public/parts.json`, `test/subtitlepos.mjs` (新), `test/playercontrols.mjs`, `test/selftest.js`, `test/runall.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 与 `docs/work/T-20261227-01/**`; `server.js`, `src/**`, `config/**`, 发布脚本, `package.json`, `PROJECT-MAP.md`, 其它既有测试 (playdecode/e2e/cssvar/mobilecheck/mobmenu 等) 未修改; 未 commit/push.
- 修复前实测: `subtitlepos` 70/0, `playercontrols` 142/0, `selftest` 288/0; 静态门禁全绿; `parts.json` 与临时目录重新生成结果 SHA-256 完全一致 (733 项: home 90 / set 352 / both 291), 差异仅字幕相关函数.
- 首轮阻塞缺陷 D1: 错误/取消/拒绝卡出现时, 自绘字幕浮层仍保持 `.show` 并残留旧字幕文本. 已向 lead 即时报告; lead 修复后复审实测: 模拟 `error` 事件与真实网络 error (事件序列 `waiting,error`, 无 `emptied`) 两条路径均验证卡片显示时浮层隐藏且文本清空, 重试/恢复后字幕正确重现; 独立回归 `subtitlepos` 增至 76/0.
- 修复后本人独立串行复跑: `subtitlepos` 76/0 (60.5s), `playercontrols` 142/0 (77.4s), `selftest` 288/0 (85.5s), `playerstage` 191/0 (196.5s); `fwlint`/`bomlint`/`commentlint`/`partlint`/`runall --only=doc` (6/6)/`git diff --check` 全部退出 0.
- 首轮非阻塞附注中的按钮 `title`/`aria-label` 点击后未更新与 `#vToast` 被浮层压住两项已随 D1 修复一并修正; 剩余边界与残余 (300% 多行在竖屏全屏的兜底裁切, 长文本换行溢出, custom 启动即创建空 `#vSubLayer`, 生成索引/注释漂移, Android WebView 124/Via 与真实原生 Fullscreen 未实测, 完整 `--iso` 全量回归待 lead 收口执行) 列为非阻塞附注与残余风险.
- 判定: **[PASS] 接受.** 无未关闭阻塞项.

## 2. 审查范围

必读文档 (已完整读取):

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261227-01/plan.md`, `brief.md`, `status.md`, `report.md`, `evidence/subtitlepos-run4.log`, `evidence/subtitlepos-post-d1.log`
- `docs/work/T-20261226-03/verdict.md`, `docs/work/T-20261226-04/verdict.md`

技能与工具: 本会话技能目录无 LanShelf 播放器或测试专用技能; 使用本机 shell, read/grep, Node v26.15.0, 系统 headless Chrome 159 (自动化环境 `requestFullscreen` 返回 not granted, 沿用 `.vfs-native` 状态垫片与 `.vfs-pseudo` 伪全屏), ffmpeg 生成临时媒体/字幕夹具. 临时探针与夹具只在 `%TEMP%\t0127probe\` 与系统临时目录, 不写入仓库; 复核结束时已清理.

工作区改动 (`git status --short`):

- 修改: `docs/archive/README.md` (mtime 16:07, 前置桌面 12.26 归档改动, 非 T-20261227-01), `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, `public/app.css`, `public/index.html`, `public/parts.json`, `test/README.md`, `test/playercontrols.mjs`, `test/runall.mjs`, `test/selftest.js`
- 新增未跟踪: `docs/archive/2026-12-26-fullscreen-playmode/`, `docs/work/T-20261226-03/`, `docs/work/T-20261226-04/`, `docs/work/T-20261227-01/`, `test/playerstage.mjs`, `test/playmodes.mjs`, `test/subtitlepos.mjs`
- 未修改: `server.js` (mtime 2026-12-24 14:23:52), `src/**`, `config/**`, `package.json`, `PROJECT-MAP.md`, `tools/**` 其它脚本, `test/playdecode.mjs`, `test/e2e.mjs`, `test/cssvar.mjs`, `test/mobilecheck.mjs`, `test/mobmenu.mjs` 等; 未执行 commit/push/清理他人文件.
- D1 修复只触及 `public/index.html`, `public/app.css` (`#vToast` 增 `z-index:6`) 与 `test/subtitlepos.mjs` (mtime 20:16:45 / 20:16:22 / 20:18:10); `test/selftest.js` (19:28:58) 与 `test/playercontrols.mjs` (19:16:48) 未变.
- `git diff --numstat` 修复后: `public/index.html 1139/311`, `public/app.css 151/9`, `public/parts.json 9/5`, `test/playercontrols.mjs 56/32`, `test/selftest.js 94/90`, `test/runall.mjs 4/1`, `test/README.md 4/1`, `docs/current/ARCHITECTURE.md 3/0`, `docs/current/BACKLOG.md 3/0`, `docs/archive/README.md 1/0`; 新增测试未入 numstat.
- `public/index.html` 为 CRLF 25322 行, 裸 LF 0; `public/app.css` 为 LF 5352 行; 行尾风格保持.

代码审阅重点:

- `window.PlayerControls`: `videoContentRect`, `subtitleGeometry`, `normalizeSubPos`/`stepSubPos`, `normalizeSubFont`/`stepSubFont`, `subtitleFontPx`; `createController` 的 `onLayoutChange`/`syncVisible`/`resetState`/`onError`; 已移除 `cueLiftLine`/`getLiftPx`/`refreshLift` 等旧链.
- 主脚本: `subPos`/`subFontSize`/`loadVideoSubPrefs`/`saveVideoSubPrefs`/`beginVideoSubPrefs`/`applySubFont`/`setSubFont`/`stepSubFont`/`resetSubFont`/`nudgeSubLine`/`resetSubLine`/`syncSubMenu`/`renderSubMenu`/`attachSubTrack`/`clearSubTrack`/`closeViewer`/`showCurrent`, 以及 D1 修复后的 `showViewerCard`/`showPhase`/`loadeddata` handler.
- `playerGlue`: `ensureSubLayer`/`hideSubOverlay`/`subOverlayAllowed`/`playerGlueBlocked`/`appendCueRich`/`renderSubContent`/`layoutSubOverlay`/`refreshSubOverlay`/`bindSubEventsOnce`/`bindSubVideo`/`rebindSubTrack`/`onSubVideoError` 及导出表.
- `public/app.css`: `.vsub-layer`/`.vsub-block`/`.vsub-cue`, S11 `#viewer.pc-custom video::-webkit-media-text-track-container/display`, `.vmenu .vseg>button[aria-pressed="true"]::before`, `#vToast z-index:6`.
- 测试: `test/subtitlepos.mjs` 全 414 行 (含 C7 D1 回归与 label 更新), `test/playercontrols.mjs` B3, `test/playerstage.mjs` SNAP 字幕段, `test/selftest.js` SUB_PROBE3/MENU_PROBE2/RMX_PROBE 变更, `test/runall.mjs`/`test/README.md` 登记.

## 3. 实际命令与结果 [实测]

全部串行执行; 正式套件使用默认端口 8977/9395, 8976/9394 等, 运行前后确认无残留监听. 独立探针使用专用端口 8996/9466 (首轮) 与 8997/9467 (复审), 独立临时 DATA/CACHE/LOGS/BROWSE_ROOT, 不影响真实 8787 实例; 探针结束后清理.

| 命令 | 结果 |
| --- | --- |
| `node test/subtitlepos.mjs` (修复前 20:0x) | 退出 0, 58.5s, `RESULT subtitlepos: 70 passed / 0 failed` |
| `node test/playercontrols.mjs` (修复前) | 退出 0, 77.2s, `RESULT playercontrols: 142 passed / 0 failed` |
| `node test/selftest.js` (修复前) | 退出 0, 85.4s, `缩略图版式自检:288 PASS / 0 FAIL` |
| `node test/subtitlepos.mjs` (D1 修复后 20:2x) | 退出 0, 60.5s, `RESULT subtitlepos: 76 passed / 0 failed`; 新增 C7 5 条 D1 断言与 size button title/aria-label 更新断言全过 |
| `node test/playercontrols.mjs` (D1 修复后) | 退出 0, 77.4s, `RESULT playercontrols: 142 passed / 0 failed` |
| `node test/selftest.js` (D1 修复后) | 退出 0, 85.5s, `缩略图版式自检:288 PASS / 0 FAIL` |
| `node test/playerstage.mjs` (D1 修复后) | 退出 0, 196.5s, `RESULT playerstage: 191 passed / 0 failed` |
| `node test/fwlint.mjs` (修复后, verdict 写入前) | 退出 0, `883 文件, 零全角` |
| `node test/bomlint.mjs` (修复后, verdict 写入前) | 退出 0, `866 文件, 无 BOM` |
| `node test/commentlint.mjs` (修复后) | 退出 0, 扫描 178 文件, 注释 931380 字符, 违规 0 处 |
| `node test/partlint.mjs` (修复后) | 退出 0, 3 项通过, 0 处违规; 733 个顶层函数均有标记, counts 一致 home 90 / set 352 / both 291 |
| `node test/runall.mjs --only=doc` (修复后) | 退出 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, 总耗时 4.6s |
| `git diff --check` (修复后) | 退出 0 |
| `fwlint`/`bomlint`/`runall --only=doc`/`git diff --check` (含本 verdict.md 的最终状态) | `fwlint 884 文件, 零全角` 退出 0; `bomlint 867 文件, 无 BOM` 退出 0; doc `6/6 通过` 退出 0; `git diff --check` 退出 0 |
| `node tools/dev/parts.mjs` 在临时副本重新生成后与仓库 `public/parts.json` 比对 | 733 顶层函数, home 90 / set 352 / both 291, 8 closure rounds; 两边 SHA-256 均为 `EC8EF050E88F2A22503B06F850E4890A52E154913BB812CFA5CE5D7C29C4C7BF`, `PARTS_MATCH=YES` |
| lead 定向隔离回归 `node test/runall.mjs --iso --only=subtitlepos,playercontrols,playerstage,selftest` | lead 报告 exit 0, 4/4, 6m60s; 日志 `docs/work/T-20261227-01/evidence/targeted-iso-post-d1.log`; 复核者已核对日志尾部 76/0 并与本人独立实测计数一致 |
| 独立探针 1 (`%TEMP%\t0127probe\probe.mjs`, 首轮/修复前, 239.3s) | 189 次几何测量; 确认真实缺陷 D1; 另得大量通过项与边界数据 (见 4, 5 节). 探针自身有若干错误断言/夹具命名问题, 均已在探针 2 修正, 不属产品缺陷 |
| 独立探针 2 (`%TEMP%\t0127probe\probe2.mjs`, 修复后, 72.4s) | S8 富文本/敌意 VTT/多 cue/回退, 正常/异常存储, 短行 3 行 300% 几何, D1 修复后 synthetic error + 真实网络 error, S11 截图, toast 层级均验证; 探针自身两处断言错误 (要求字面 `<c>/<v>` 标签而非浏览器输出的 `SPAN`, 及 fallback 后元素子节点计数应为 1) 不属产品缺陷; 末段 overlap 数值因探针 DOMRect 属性名写错触发一次 TypeError, 已用 rect 数据与截图人工核对 |

独立探针关键结果:

| 编号 | 场景 | 结果 |
| --- | --- | --- |
| P-D1a (修复前) | 转封装产物播放中挂 3 行字幕, 派发 video `error` (triedRemux=true -> finalFail -> showViewerCard) | 修复前: `#vCancelled.show=true` ("这次没能转好"), `#vSubLayer` 仍含 `show`, `.vsub-block` 文本仍为 `REMUX ONE\nREMUX TWO\nREMUX THREE`, `ctlError=true` |
| P-D1b (修复后) | 同上 synthetic error, 1305x900 窗口态 | `cardShown=true, cardWhat="这次没能转好", ctlError=true, layerShown=false, overlayText="", blockRect` 全 0; 截图 `error-card-residue.png` 确认卡片下方无旧字幕; 约 450ms 后点 `再试一次`: `cardShown=false, ctlError=false, layerShown=true, overlayText="REMUX ONE\nREMUX TWO\nREMUX THREE"` 恢复 |
| P-D1c (修复后) | big.mkv (约 4Mbps testsrc2, 25s) 转封装后播放中挂字幕, CDP 阻断 `*api/play*` 并把 currentTime 跳到末尾, 等待真实媒体错误 | `gotErr=true, cardShown=true, cardWhat="这次没能转好", ctlError=true, layerShown=false, overlayText=""`; 视频事件序列 `["waiting","error"]` (无 `emptied`, 说明真实网络 error 路径可达且修复有效) |
| P-S8 | rich/hostile/multi/fallback | rich 标签 `{DIV:1,I:2,B:2,U:1,SPAN:2,RUBY:1,RT:1}` 与四行文本保留; hostile VTT 仅 `{DIV:1,B:1}`, bad 属性 0, `xss=0`, 文本 `SAFE window.__xss=1    LINK body{display:none}` 与 `<b>BOLD</b>` 保留; multi 两 cue 顺序 `FIRST CUE`/`SECOND CUE`, activeCues=2, blockH 83.39; getCueAsHTML 抛错/undefined 均回退 raw textContent 且浮层保持显示, 恢复后富元素 5 个; 无 active cue 隐藏清空, 回 cue 再显示 |
| P-S11 | custom 模式 track.mode 强制 `showing` 截图 vs `hidden` 截图 | 两截图 SHA-256 均为 `4a69a8e1b2491ca1...`, 完全相同 (无原生双字幕); native 模式实际截图 `s11-native-captions.png` (SHA-256 `1f757b42189130b4...`) 显示浏览器原生字幕 `ONE/TWO/THREE`, 证明 Chrome 原生绘制可用且 S11 CSS 实际阻止了 custom 下的原生绘制 |
| P-storage | Storage.prototype getItem/setItem 对 `fb-sub*` 与 `fb-vsub:*` 抛错; 损坏 JSON | 页面不抛未捕获异常; `setSubFont(150)` -> font 150, css `150%`; `stepSubFont(1)` -> 160; `resetSubFont()` -> 100; `nudgeSubLine(1)` 25->30; `loadVideoSubPrefs` 回退 `{t:"",o:0,p:0}`; `{bad` JSON 重开 p=0; 未捕获异常 0 |
| P-listeners (修复前) | 4 轮循环, 每轮 3 次切轨 + wide2/wide 切视频 | window: resize 3->3, orientationchange 3->3; document: fullscreenchange 2->2, webkitfullscreenchange 2->2; 当前 video: timeupdate 2->2, seeking 3->3, seeked 2->2, loadedmetadata 2->2, resize 1->1, emptied 3->3; track cuechange 1->1; 切换后浮层仍正常显示. D1 修复新增的 video error 监听经 `bindSubVideo` 同一 `subVideoBound` 防重路径 [读码], 不累积 |
| P-lifecycle | 选择屏显示/关闭, 切图片, 切音频, 关灯箱, 切无字幕视频 | `showChooseDialog`: 浮层 hidden + text ""; `hideChooseDialog`: 恢复显示当前 cue; 图片/音频/关灯箱/切 wide2: 均 hidden + text ""; 浮层 DOM 节点保留但无旧内容 |
| P-toast (修复后) | 全屏 300% + p=100 时触发边界提示 | `.vsub-layer` z-index 1; `#vToast` 现为 z-index 6, 截图确认提示条绘制在大字字幕之上且可读; 浮层块 443.3..861.7 x 83.0..577.9 与 toast 589.5..715.5 x 516..550 区域重叠, 因 z6 在 z1 之上不再被压住 |

## 4. 对照计划 S0-S12 逐项核查

证据强度: `[实测]` 本次实际运行; `[读码]` 只读当前源码; `[推断]` 未直接运行验证.

### 4.1 S0 自绘层, 底边百分比与底栏解耦

- [实测] 自建模式由 `#viewer` 内 `#vSubLayer` + `.vsub-block` + 每个激活 cue 一个 `.vsub-cue` 绘制; `track.mode='hidden'` 且原生 cue `line='auto'`, `snapToLines=true` 未被改写; 原生回退 `track.mode='showing'` 且无 `#vSubLayer`.
- [实测] 位置 0-100 每档 5 默认 0: 连续 20 次上移到 100% 读数 `100%` + `.k` 强调 + 复位 `aria-pressed=false`, 100% 再上移保持并提示 `字幕已到最高位置`; 连续 20 次下移到 0% 读数 `0%` 不高亮 + 复位 `aria-pressed=true`, 0% 再下移保持并提示 `字幕已在最底部`; 复位立即回 0%.
- [实测] 窗口态 1305x900 (video/content 1175x660, top 119.53, bottom 780.47, bar top 816, topbar bottom 53): B=6, T=0; p=0 浮层底边 774.47 与 `content bottom - B` 完全相等; p=100 浮层顶边 119.53 与 `content top + T` 完全相等; p=0/25/50/75/100 扫描 bottomDiff 均 <= 0.03px.
- [实测] 伪全屏 1000x600 与 1305x900/1600x900/794x361 下底栏 3000ms 自动隐藏与鼠标/触摸唤醒前后浮层矩形 0px 变化; p=50 等中间档同样不变; 菜单打开期间控件保持且浮层位置不变; 位置调节立即生效.
- [实测] 菜单三行顺序 字幕延迟 -> 字幕位置 -> 字幕大小; 位置行 custom 输出 `↓|↺|↑`, 原生回退整行不输出; `SUB_MENU_SEL` 含新按钮, 键盘可遍历.
- [读码] 旧自动上移链已删除: `public/index.html` 与 `public/app.css` 中无 `cueLiftLine`/`getLiftPx`/`refreshLift`/`applySubStyle`/`resetCuePosition`/`applyRestingCue`/`SUB_LINE_`/`SUB_FONT_PRESETS`/`__playerLiftSuspend`/`subNudge` 变量引用; `onVisibilityChange` 不再作为字幕回调, `onLayoutChange` 只调 `layoutSubOverlay`; 仅剩测试 `cueLiftLine removed` 断言, 计划/历史文档文字与 `PROJECT-MAP.md`/`app.css` 旧注释 (见 N3).

### 4.2 S10 contentRect 参照与几何

- [实测纯函数] `videoContentRect`: 21:9 (2100x900) 在 1000x600 非零原点舞台 -> `{l:10,t:105.714,w:1000,h:428.571}`; 自然尺寸 0/0 -> 回退 `{l:10,t:20,w:1000,h:600}`; 16:9 在 16:9 舞台完全相等; 4:3 -> 左右居中留黑; 竖屏 -> 左右居中; 无 NaN/负尺寸.
- [实测纯函数] `subtitleGeometry`: 底栏重叠 -> `B=overlap+6`; 不重叠 -> `B=6`; 顶栏重叠 -> `T=overlap+6`; 不重叠 -> `T=0`; `N=contentH-B-T`; `travel=max(0,N-blockH)`; `bottomPx=B+travel*p/100`; `maxWidth=0.9*contentW`; 块高于安全区 -> `travel=0,bottomPx=B` 且不出现负值/NaN.
- [实测] 伪全屏 1000x600 16:9: 浮层矩形 `{l:0,t:18.75,w:1000,h:562.5}` 等于 contentRect (非 stage 1000x600), B=71.25, T=40.25, N=451, travel=377.69; p=0 底边 510 = content bottom 581.25 - 71.25; p=100 顶边 59 = content top 18.75 + 40.25; 100% 两行/三行文字 blockH 73.31 / 121.13, 块宽均 <= contentW*0.9.
- [实测] 竖屏 360x640 于 1000x600 伪全屏: layer `{w:337.5,h:600,l:331.25}` 等于 contentRect, 不含左右 pillarbox; 位置 +5% 在 contentRect 内上移.
- [实测] 4:3 / 21:9 / 9:16 短 3 行 @300% 在桌面 1600x900/1305x900 与横屏 794x361 全屏均完整留在安全区: 例 4:3 1600x900 content 1200x900, B=90, T=59, N=751, travel=256.09, blockH 494.91, p0/p100 bottomDiff 0; 9:16 1600x900 contentW 506.3, font 135px 与 16:9 相同, 证明字号按 stageRect 短边而非 contentRect; 21:9 1600x900 content 1600x685.7, B=6, T=0.
- [实测] 窗口态短 3 行 @300% 在 1600x900/1305x900/390x844 对 4:3/21:9/9:16 均有 travel > 0 且 bottomDiff 0 (例如 4:3 1600x900 window: video 1024x768, B=24, N=744, travel=321.7; 21:9 390x844 window: N=157.7, travel=67.7).
- [实测] 字号像素: 1000x600 舞台 @300% = 90px; 1305x900 伪全屏 @300% = 135px; 390x844 伪全屏 @300% = 58.5px; 短 3 行 blockH 分别 494.91 / 494.91 / 214.45, 与 `3*fontPx*1.222` 几何一致 (4:3/16:9/9:16/21:9 同短边时字号相同).
- [实测] 边界: 见 N1 (竖屏全屏 300% + 3 行短字的 1px 级溢出, 21:9 竖屏溢出, 长文本换行后大幅超出安全区, 均走 `travel=0` 贴 B 并由浮层裁切, 无负值/NaN/横向溢出; 居中偏差 <= 0.02px).

### 4.3 S11 原生字幕容器隐藏兜底

- [读码] `public/app.css`: `#viewer.pc-custom video::-webkit-media-text-track-container{display:none !important}` 与 `::-webkit-media-text-track-display{display:none !important}`, 只匹配 `#viewer.pc-custom`; `#spPrev::cue`/`#viewer video::cue` 样式变量保留未改; `#viewer` 只在自定义控制器 `mount()` 成功时获得 `.pc-custom`.
- [实测] custom 模式 `track.mode='hidden'`; 用探针把 `trackEl.track.mode` 强制改为 `'showing'`, 600ms 后整页截图与 `hidden` 状态截图 SHA-256 完全相同 (`4a69a8e1...`), 画面仅有自绘浮层三层文字, 无原生双字幕重影.
- [实测] 原生回退 `?player=native` 同尺寸截图显示浏览器原生字幕 `ONE/TWO/THREE` (hash `1f757b42...`), 证明截图方法能捕获原生绘制且 S11 CSS 在 custom 下确实生效; `?player=native` 与 Firefox UA 的 `#viewer` class 均无 `pc-custom`.
- [实测] `/settings` 文档: `#spPrev` 存在且不在 `#viewer` 内, 文档中无 `#viewer`/`.pc-custom`/`.vsub-layer`; S11 选择器与浮层不会影响设置页预览.

### 4.4 S12 字幕大小与菜单

- [实测] custom 菜单标题 `字幕大小100%` (读数 span `data-fonttxt`), 三格 `[ - | ↺ | + ]` 均为 `role=menuitem` 的动作按钮, 无 `aria-checked`/`menuitemradio`/小号中号大号; 字号连续 + 到 300% 读数为 `300%` + 强调色 + 复位 `aria-pressed=false`, 300% 再点保持并提示 `字幕大小已到最大值`; 连续 - 到 50% 提示 `字幕大小已到最小值`; 复位回 100% 且 `aria-pressed=true`; 点击后菜单 DOM 节点同一引用, 焦点留在所点按钮; 位置按钮同样不重建 DOM/焦点保持.
- [实测] 读数与实际字号同步: `--cue-font-size` 写 `300%`/`110%`/`150%` 等; 自绘层 `fontPx = min(stageW,stageH) * 5% * (x/100)` 经 50/100/150/200/300 与窗口/伪全屏/多比例验证; `line-height` 由块高反推为 1.222 (3 行 * fontPx * 1.222).
- [实测] 新键 `fb-sub-font-size` 存字符串 `250`/`150` 等; 冷启动读取: `999 -> 300` 且 `--cue-font-size:300%`; `113 -> 110`; `abc -> 100`; `-5 -> 50`; `104 -> 100`; `106 -> 110` (纯函数表); 空/缺省 -> 100.
- [实测] 旧键 `fb-sub-font='l'` 存在时界面与 CSS 仍按新键/默认 100 (110) 工作, 旧键值保持 `'l'` 未被改写或迁移; 代码中无旧键 getItem/setItem; `SUB_FONT_PRESETS`/`SUB_FONT_NAME` 已删除.
- [实测] D1 修复后 `syncSubMenu` 就地更新所有 `[data-subnudge]`/`[data-subf]` 的 `title` 与 `aria-label` (读数为 `当前 N%`), 复位文案保持固定; 新回归实测点击字号 `+` 后标签 `字幕大小增大一档, 当前 60%`, title 与 aria-label 一致; 位置按钮更新路径对称 [读码] (循环对 subnudge `-1`/`reset`/`1` 均写入). 不再有旧 "当前 0%/100%" 过期标签.
- [实测] 存储抛错: `Storage.prototype.getItem/setItem` 对 `fb-sub*` 与 `fb-vsub:*` 抛错时, `setSubFont(150)/stepSubFont/resetSubFont/nudgeSubLine` 仍即时生效, `loadVideoSubPrefs` 回退默认值, 保存异常被吞, 无控制台未捕获异常; 损坏 JSON `{bad` 重开位置归 0.

### 4.5 S7 原生回退

- [实测] `?player=native`: `playerMode='native'`, 启动及打开视频/挂字幕/调大小/调延迟全过程 `#vSubLayer` 不存在 (`layerExists=false`), 无 `window.__playerCtl`; 原生 `controls=true`; 挂外挂字幕 `track.mode='showing'`, `activeCues>=1`.
- [实测] 原生字幕菜单: 标题仅 `字幕延迟 0.0s`/`字幕大小 110%`, 无 `字幕位置` 文本, `[data-subnudge]` 0 个, `[data-nudgetxt]` 0 个, 无禁用占位/解释文本; 延迟 3 格与大小 3 格存在; 点大小 `+` 110->120 且 `--cue-font-size` 120%; 关闭字幕/切换轨等既有路径正常.
- [实测] 存 `p=25` 的记录: 原生模式加载后 `subPos=25`; 点大小 `+` 不改 `fb-vsub`; 点延迟 `+0.5s` 保存为 `{t:"ext:wide.zh-3.srt",o:0.5,p:25}` (p 保留, o/t 更新); 原生全程不创建浮层; 回到 custom 模式后位置行恢复并显示 `25%`, `subPos=25`.
- [实测] Firefox UA (无 `?player=native`) 同样 `playerMode='native'`, 无 `#vSubLayer`, `raw` 原生 controls, `track.mode='showing'`, `p=25` 未被改写; iPhone/Safari UA 在既有 `playercontrols` 142/0 中保持 native 回归.
- [读码] `renderSubMenu` 位置行由 `if (playerMode === 'custom')` 整段包裹; `nudgeSubLine`/`resetSubLine` 在 `playerMode !== 'custom'` 直接 return; `syncSubMenu` 对不存在位置节点安全跳过; 无旧 "上移 N 档" 逻辑残留.

### 4.6 S8 白名单富文本

- [实测] 外挂 SRT 含 `<i>/<b>/<u>/<c.yellow>/<v Speaker>/<ruby>/<rt>` 经服务端转 VTT 后由 `cue.getCueAsHTML()` 渲染为 `I:2,B:2,U:1,SPAN:2,RUBY:1,RT:1`; 四行文本, 嵌套, 下划线, CLASS/VOICE 文本, `漢kan` 均保留; SPAN/RUBY/RT 为惰性节点, 无额外样式错误; 一条 cue 一个 `.vsub-cue`.
- [实测] 敌意 VTT 含 `<script>`, `<img onerror>`, `<iframe src=javascript:>`, `<svg onload>`, `<a href=javascript:>`, `<style>body{display:none}</style>`, `<b onclick=...>`: 输出仅 `DIV.vsub-cue` 与 `B` (无属性/事件处理器), `window.__xss` 未定义 (0), 页面无未捕获异常, 文本 `SAFE window.__xss=1 ... LINK body{display:none}` 与 `BOLD` 仍在; 即脚本/标签不执行, 只作为文本/安全标签保留.
- [实测] 两条同时激活的 cue (`.vtt` 重叠) 顺序输出 `FIRST CUE`/`SECOND CUE` 两个 `.vsub-cue`, `activeCues=2`, blockH 83.39 (含两条 cue 及 `.08em` 间距), 浮层正常显示; 空 cue 不输出 (renderSubContent 过滤 trim 为空的行).
- [实测] `cue.getCueAsHTML` 抛错 -> 该 cue 走 `target.textContent = cue.text`, 浮层仍显示原始标记文本 `<i>ITALIC</i>...`, 不消失; 将 `getCueAsHTML` 置 undefined -> 同样回退纯文本; 删除覆盖恢复原型方法后重新渲染出 5 个富元素且文本恢复为 `ITALIC and BOLD ...`; 控制台无异常.
- [实测] 无激活 cue (seek 到 14.6s, cue 0-14s): 浮层隐藏且文本清空; 回到 2s 重新显示. 原生 cue `line='auto'`/`snapToLines=true` 全程未改.
- [读码] `appendCueRich` 仅用 `cue.getCueAsHTML()` 或 `textContent`; `innerHTML` 仅用于清空 (`subBlock.innerHTML=''`), 无 `innerHTML=cue.text` 或原始字符串拼 HTML; `#viewer video::cue` 只服务原生回退与预览; 不承诺 ASS/SSA 样式, 无 libass/第三方依赖.

### 4.7 按片存储, 不迁移与生命周期

- [实测] `fb-vsub:<rel>` 读只取 `t/o/p`, `p=normalizeSubPos`; 写只 `{t,o,p}`; 存 `{n:3,p:25}` 重开 `subPos=25`, 旧 `n` 未被读取/换算/删除 (未触发写回时原记录仍在); 只含 `n=3` 时 `subPos=0`; 切换视频加载各片自己的 p, 切音轨同 rel 不重读, 图片/音频清空上下文; 位置/字号只写 localStorage, 不写服务端/不进 SyncBus.
- [实测] 生命周期 (修复后): `showChooseDialog` 隐藏并清空浮层, `hideChooseDialog` 恢复; 切图片 (kind=image) 隐藏且文本空; 切音频 (kind=audio) 隐藏且文本空; `closeViewer` 后 `viewer.open=false`, 浮层隐藏且文本空; 切到无字幕 wide2 隐藏且文本空; 重新挂字幕/回 cue 正常显示. 旧字幕不串到新视频/图片/音频/关闭态/选择屏/错误卡.
- [实测] D1 修复后错误卡: 见 P-D1b/P-D1c; 卡片显示时浮层 hidden + 文本空; 卡片可见时触发 video resize 不复活 (lead 回归 C7 已断言, 本人 [读码] `layoutSubOverlay` -> `subOverlayAllowed` -> `playerGlueBlocked` 同时检查 `#vCancelled.show` 与 `_debug().error`, 结论一致); `hideViewerCancelled()` + `refreshSubOverlay()` 或 loadeddata 恢复; `cardDismissed` 后重试恢复字幕.
- [实测, 修复前探针] 事件监听不累积: 4 轮循环 (每轮 3 次切轨 + wide2/wide 切视频) 前后 window/document/当前 video/当前 track 各事件计数完全相同; 每次切轨 `rebindSubTrack` 先 remove 后 add `cuechange`, `bindSubVideo` 由 `subVideoBound` 防重合并 disconnect 旧 ResizeObserver, `bindSubEventsOnce` 由 `subEventsBound` 只挂一次; 旧 video 元素被 `vStage.innerHTML=''` 移除并 GC; D1 新增的 video `error` 监听走同一 `bindSubVideo` 防重路径 [读码].
- [实测] `parts.json` 差异只涉及字幕函数: 新增 `normalizeSubFont`/`normalizeSubPos`/`refreshSubtitleLayer`/`resetSubFont`/`saveSubFontSize`/`stepSubFont`/`subPosChanged`, 删除 `applySubStyle`/`resetCuePosition`/`subPref`; 重新生成哈希完全一致.
- [实测] 文档 `docs/current/ARCHITECTURE.md` 与 `BACKLOG.md` 已追加 T-20261227-01 条目, 描述与实现一致 (S7/S8/S10/S11/S12, contentRect 几何, 新键与不迁移); `test/README.md`/`runall.mjs` 已登记 `subtitlepos`; `report.md`/`status.md` 截至本 verdict 写入时仍为修复前文本 (见 N3 收口待办).

## 5. 发现

### D1 [首轮阻塞, 已修复/关闭] 错误卡, 取消卡, 拒绝卡下自绘字幕浮层残留旧字

- 首轮实测 (修复前 `probe.mjs`, 20:12-20:13): 转封装产物 `remux.mkv` 播放中挂 3 行外挂字幕, 暂停 2s, 浮层显示 `REMUX ONE/TWO/THREE`; 对当前 `<video>` 派发 `error` 事件 (与真实媒体 error 同一事件路径, 此时 `triedRemux=true` -> `setupVideo` error handler -> `finalFail()` -> `showViewerCard()`): `#vCancelled.show=true`, `.can-what="这次没能转好"`, `ctlError=true`, 但 `#vSubLayer` 仍 `classList.contains('show')===true`, `.vsub-block` 文本仍为旧 3 行. 根因 [读码]: `showViewerCard`/`showPhase`/`finalFail` 均未隐藏浮层; 浮层只监听 video 的 timeupdate/seeking/seeked/loadedmetadata/resize/emptied, 无 error 监听; `refreshSubOverlay` 内 `dbgErr` 分支仅在刷新时生效而 error 事件不触发刷新; `layoutSubOverlay` 不检查 error; `#vCancelled` 全屏容器透明仅中间卡片不透明, 旧字幕在画面底部可见, 违反计划 5.3.2 "错误卡不显示字幕浮层" 与 9.4.6 "选择屏或错误卡出现时不显示空浮层".
- 向 lead 即时报告后, lead 修复 (仅 `public/index.html`, `public/app.css`, `test/subtitlepos.mjs`):
  1. `showViewerCard()` 末尾调用 `playerGlue.hideSubOverlay()`; `showPhase()` 顶部调用 `playerGlue.hideSubOverlay()` (覆盖 converting/cancelled/refused/off); `loadeddata` handler 在 `showPhase('off')` + `setViewerControls(true)` 之后调用 `playerGlue.refreshSubOverlay()` 恢复.
  2. `bindSubVideo` 新增 video `error` -> `onSubVideoError()` -> `hideSubOverlay()`; `playerGlueBlocked()` 增加 `#vCancelled.show` 检查; `subOverlayAllowed()` 增加 controller `_debug().error` 检查, 使 refresh/layout/ResizeObserver 在错误/卡片态均不恢复浮层.
  3. `syncSubMenu` 同步更新位置/大小按钮 `title` 与 `aria-label`; `#vToast` 增 `z-index:6`.
  4. `test/subtitlepos.mjs` 新增 C7 D1 回归 5 条 (卡片显示 -> 隐藏且 text 空; 卡片可见时 video resize 不复活; `hideViewerCancelled()+refreshSubOverlay` 恢复; video error 立即隐藏) 与按钮标签更新断言.
- 复审确认 [实测]: `probe2.mjs` (修复后, 20:17-20:19): synthetic error 与真实网络 error (big.mkv, `Network.setBlockedURLs('*api/play*')` + seek 末尾, 视频事件序列 `["waiting","error"]` 无 `emptied`) 均得到 `cardShown=true, cardWhat="这次没能转好", ctlError=true, layerShown=false, overlayText="", blockRect` 全 0; 截图中卡片下方无旧字幕; 点 `再试一次` 约 450ms 后 `cardShown=false, ctlError=false, layerShown=true`, 当前 cue 文本恢复. 本人独立复跑 `node test/subtitlepos.mjs`: 76/0, 60.5s; `playercontrols` 142/0, `selftest` 288/0, `playerstage` 191/0 全部通过. D1 关闭.

### 非阻塞附注与残余风险

- N1 [非阻塞, 边界缺陷/文档口径, 实测] 300% + 3 行短字幕在竖屏手机全屏的顶部 1-2px 裁切与长文本大幅溢出.
  - 16:9 短 3 行 (`ONE/TWO/THREE`) @300% 伪全屏: 390x844 blockH 214.45 vs N 213.38 (travel=0) 顶部溢出 1.08px; 361x794 blockH 198.52 vs N 197.06 溢出 1.45px; 320x568 blockH 175.92 vs N 174 溢出 1.92px; 桌面 1600x900/1305x900 与横屏 794x361 均 travel > 0 且完整留在安全区; 窗口态 390x844 也通过.
  - 21:9 短 3 行 @300% 伪全屏竖屏: 390x844 N 161.14, blockH 214.45, travel=0, 顶部溢出 53.32px; 361x794 溢出 49.81px; 320x568 溢出 44.79px; 桌面与横屏 794x361 通过 (travel 184.81/58.38/13.48).
  - 4:3 与 9:16 短 3 行 @300% 全屏/窗口全部视口通过; 9:16 在 794x361 全屏 travel 13.48 仍完整.
  - 长文本换行: 16:9 三行中文长句 @300% 在 390x844 全屏 blockH 857.81 vs N 213.38, 顶部裁切 644.44px; 320x568 裁切 529.69px; 794x361 裁切 251.20px; 4:3/21:9/9:16 使用长英文 3 行在 300% 也被换成 4-6 行后超出.
  - 评估: 所有情形的几何公式, B/T, bottomDiff, 居中, maxWidth 均正确; 溢出只发生在 `blockH > N` 时, 实现严格走 `travel=max(0,N-blockH)=0`, 底边贴 B, 由 `.vsub-layer{overflow:hidden}` 顶部裁切, 无 NaN/负值/底部溢出, 符合计划 4.3.6 的极端兜底. 但计划 4.3.6 "正常手机与桌面尺寸不会出现" 与验收 9.1.11 "300% + 1/2/3 行在手机 390x844/361x794/320x568 完整留在安全区" 在竖屏全屏 300% + 3 行时并不严格成立 (16:9 差 1-2px, 21:9 差 45-53px; 普通长度长句会严重裁切). 建议后续二选一: 修订验收/计划口径明确 "竖屏全屏 300% + 3 行按兜底裁切" 并如实记录观感, 或在设计层增加竖屏大字号适配 (如按内容区高度约束最大字号/行数, 或允许自动缩小). 属极端字号与竖屏全屏组合, 不影响常规 50%-200% 与横屏/桌面, 不作为本次阻塞项.
- N2 [非阻塞, 轻微实现偏离, 实测] custom 模式页面启动时 `applySubFont()` -> `refreshSubtitleLayer()` -> `refreshSubOverlay()` -> `ensureSubLayer()` 在任何视频打开前即创建空 `#vSubLayer`/`.vsub-block` (隐藏, 0 子节点, display none); 计划 6.1.3 描述为首次显示或打开视频时按需创建. 原生回退模式启动与挂字幕全程均不创建 (实测 `layerExists=false`). 无可见影响, 仅多一个空 DOM 节点; 可接受.
- N3 [非阻塞, 文档/测试漂移] 生成索引与旧注释残留: `PROJECT-MAP.md` 仍列已删除的 `applySubStyle`/`resetCuePosition`/`subPref` 与旧 `{t,o,n}` 描述 (未重新生成); `public/app.css` 约 857-859 行注释仍写 "line/lineAlign(见 applySubStyle)"; `docs/current/ARCHITECTURE.md` 早期 T-20261226-01/T-20261226-03 条目仍保留旧原生字幕上移/回基线描述而未就地标注被 T-20261227-01 取代 (末尾 T-27 条目已写新契约); `docs/current/BACKLOG.md` 的 T-20261226-04 行仍写 "验收结论待独立复核者写入" (实际 verdict 已存在); `test/runall.mjs` 的 `ui:` 行缩进从 2 空格变为 0 空格 (纯格式). 均不影响运行或门禁, 建议收口时顺手清理/重生成.
- N4 [非阻塞, 测试覆盖与注释, 读码/实测] `test/subtitlepos.mjs` 约 274 行注释写 "size 300% + 3-line subtitle" 但实际挂的是 `wide.zh-2.srt` 两行, 断言标签也写 "300% + 2 lines"; 夹具 `wide.zh-3.srt` 已创建却未在浏览器段使用; 正式套件未覆盖 300% + 3 行与竖屏 390x844/361x794/320x568 的边界 (本次独立探针已补测, 结果见 N1). 另约 386 行 `nativeAfterCard` 为无实际作用的测试死变量. 建议后续把 3 行 @300% 与 390x844 用例加入正式回归, 并修正注释/清理死变量; 不阻塞.
- N5 [非阻塞, 残余风险] Android WebView 124 / Via 未在 emulator-5554 实测: `track.mode='hidden'` 下 `activeCues`/`cuechange` 是否持续更新, `cue.getCueAsHTML()` 是否可用, 以及 `::-webkit-media-text-track-container/display` 私有选择器在该内核的效果, 仅在桌面 Chrome 159 验证. 代码另有每次 `timeupdate`/`seeking`/`seeked` 刷新兜底, 若真机 `getCueAsHTML` 不可用会按 S8 回退 `textContent` 纯文本; 计划 6.2 的备选 (showing + CSS 隐藏 + 轮询) 未启用. 发布前建议按 AGENTS 全局记忆在模拟器 Via/Chrome 实测一次.
- N6 [非阻塞, 残余风险] 原生 Fullscreen API 在本机自动化 Chrome 仍返回 not granted; 全屏几何通过 `.vfs-native` 状态垫片与 `.vfs-pseudo` 两条路径用同一组 CSS/控制器状态验证, 真实 `:fullscreen` 顶层布局与 `::backdrop` 渲染未直接观测; 发布前建议桌面正常 Chrome 人工点一次全屏进入/退出确认.
- N7 [非阻塞, 收口待办] 截至本 verdict 写入时 `docs/work/T-20261227-01/report.md` (mtime 19:51) 与 `status.md` (19:50) 仍为 D1 修复前文本 (report 还写 "待独立复核" 与 "实测 70/0/142/0/191/0/288/0"), 未记录 D1 修复内容与复审后的 76/0 等证据; lead 已说明在收到 verdict 后回写 report/status 并执行完整 `node test/runall.mjs --iso`. 该全量回归结果不在本次 verdict 实测范围内, 属 lead 收口阶段待办; 收口后需重新跑 `fwlint`/`bomlint`/`doc` 门禁确认报告标点 (fwlint 零容忍) 与证据一致.

## 6. 最终判定

**[PASS] 接受.** 首轮唯一阻塞缺陷 D1 (错误/取消/拒绝卡下自绘字幕浮层残留旧字) 已修复并经复审在多条路径 (合成 error 事件, 真实网络 error, 重试恢复, 新增 C7 回归) 独立确认关闭; 修复后 `subtitlepos` 76/0, `playercontrols` 142/0, `selftest` 288/0, `playerstage` 191/0 与全部静态门禁通过; 未发现新的阻塞性功能缺陷或门禁失败. 非阻塞附注 N1-N7 与残余风险见第 5 节, 其中 N1 (300% + 3 行竖屏全屏 1-2px/45-53px 兜底裁切, 长文本严重裁切) 与 N5/N6 (Android/native Fullscreen 未实测) 建议在收口报告与后续排期中如实保留.

## 7. 复核记录

- 2026-12-27 19:51 +08:00: 认领 task-8, 完整读取治理文档, 任务包, 前置 verdict, 工作区 diff; 首轮读码与独立探针开始.
- 2026-12-27 20:00-20:13 +08:00: 串行复跑修复前 `subtitlepos` 70/0 (58.5s), `playercontrols` 142/0 (77.2s), `selftest` 288/0 (85.4s); 独立探针 1 完成 189 次几何测量并确认 D1; 静态门禁与 parts 重生成比对通过.
- 2026-12-27 20:14 +08:00: 向 lead 即时报告 D1 阻塞候选与非阻塞观察.
- 2026-12-27 20:16-20:19 +08:00: lead 修复 D1, 按钮标签与 #vToast 层级, 新增 C7 回归; 复核者读码复审修改, 探针 2 在独立端口复测 D1 (合成 error + 真实网络 error big.mkv `waiting,error` 无 emptied 路径), S8, 短行 300% 几何, 存储抛错, S11 截图, toast 层级; D1 关闭确认.
- 2026-12-27 20:2x-20:33 +08:00: lead 释放端口; 复核者本人串行复跑修复后 `subtitlepos` 76/0 (60.5s), `playercontrols` 142/0 (77.4s), `selftest` 288/0 (85.5s), `playerstage` 191/0 (196.5s); 复跑 `fwlint`/`bomlint`/`commentlint`/`partlint`/`runall --only=doc` 6/6/`git diff --check` 全部通过; 修复后 parts 重生成哈希仍完全一致.
- 2026-12-27 20:36 +08:00: 写入本 verdict.md; 随后对含 verdict 的最终状态复跑 fwlint/bomlint/doc/diff-check. 本次复核仅写入本文件; 未修改任何产品代码, 测试, 其它文档或配置; 未执行 commit/push; 临时探针, 截图与日志仅位于系统临时目录并于结束时清理.
