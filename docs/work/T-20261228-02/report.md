# T-20261228-02 实施报告

任务编号: T-20261228-02
报告类型: 实施完成报告 (复核 r2 [PASS], 完整隔离全量回归 93/93 通过)
基线提交: d30729d (T-20261226-03/T-04, T-20261227-01, T-20261228-01 改动在工作区, 均未提交)
实施者: lead
日期: 2026-12-28

## 1. 背景与批准

用户询问全屏控件顶部/底部渐变黑边的颜色深浅, 渐变与高度是否需要调整. 只读分析结论:

- 原顶部 `.ov-top` 渐变为 `linear-gradient(rgba(0,0,0,.82), rgba(0,0,0,.4) 64%, transparent)`, 直接铺在 53px (窄屏 49px) 控件条上.
- 原底部 `.vctl .vctl-bar` 渐变为 `linear-gradient(to top, rgba(0,0,0,.82) 0%, rgba(0,0,0,.55) 55%, rgba(0,0,0,0) 100%)`, 直接铺在 84px (窄屏 112px) 控件条上.
- 按纯白画面最坏情况估算: 顶栏标题字形下部所在处 alpha 约 0.34 (对比度约 2.1:1), 信息行更低; 底栏进度条中心 (距底 56px) alpha 约 0.41, 未播放轨/蓝色填充在纯白画面上对比度仅约 1.35:1 / 1.02:1. 底栏按钮区 (距底 8-40px, alpha 0.77-0.58) 与两端 .82 颜色深度本身合理.
- 建议方向: 不继续加深两端, 改为加长渐变载体, 放缓中段衰减, 并提高进度条对比; 用户 2026-12-28 回复 "建议没问题".

## 2. 首轮实施与复核 D1

首轮实施把顶/底渐变分别放在 `.ov-top::before` (z-index:-1 于 `.ov-top` z2 上下文内) 与 `.vctl` 根层背景 (z-index:4). 独立复核者 t0128-reviewer 实测 [RETURN] 阻塞缺陷 D1:

- `.vsub-layer` z-index:1 低于 `.ov-top` z2 与 `.vctl` z4, 控件可见时渐变盖在自绘字幕之上.
- 1920x1080 16:9 灰底底行白字峰值由 255 降到约 75, 对比度约 1.77:1; 1305x900 4:3 底行中位 1.76:1; 纯白画面下白字与白底被同一渐变等比压暗, 几乎不可见; 控件隐藏后恢复.
- 复核确认渐变数值/曲线/尺寸/点击穿透/显隐同步/控件高度本身正确, 新增 21 条数值断言有效但漏测字幕层叠/可读性.

按复核要求返工 (保持渐变数值/曲线/尺寸/点击穿透/控件高度不变, 只理顺层叠并补回归):

1. 渐变脱离控件层叠上下文, 改由 `#viewer::before` (顶) 与 `#viewer::after` (底) 两个绝对定位伪元素承载: `pointer-events:none; z-index:1`, 位于 stage video (auto) 之上, 自绘字幕层之下.
2. 显隐与控件行一致:
   - 顶部 `#viewer::before` 默认可见; 全屏视频 `.vchrome-hidden` 下 `opacity:0;visibility:hidden`; windowed 顶栏常显时保持可见.
   - 底部 `#viewer::after` 默认 `opacity:0;visibility:hidden`; 仅 `#viewer:has(.vctl.show)::after` 时 `opacity:1;visibility:visible`; windowed 底栏自动隐藏时只隐底渐变, 顶渐变仍可见.
   - 两者过渡 `opacity .18s ease,visibility .18s ease`; `prefers-reduced-motion` 下 `transition:none`.
3. 层叠整体重排 (保持原相对顺序, 仅整体让出字幕层位):

| 层 | z-index |
| --- | --- |
| `#viewer::before` / `#viewer::after` 渐变 | 1 |
| `.vsub-layer` 自绘字幕 | 2 |
| `.ov-top` 顶栏 | 3 |
| `.nav.prev/.next` 翻页条 | 4 |
| `.vctl` 底栏/控件/HUD/模式菜单上下文 | 5 |
| `.ov-link` 外链面板 | 6 |
| `#vToast` | 7 |
| `#vCancelled` / `#vChoose` | 8 / 9 |
| `.vmenu` / `.vctl-hud` (上下文内) | 60 / 6 不变 |

4. `public/app.css` 中 `.ov-top::before` 与 `.vctl` 背景规则删除; `.ov-top`/`.vctl`/`.vctl-bar` 自身均不带渐变; 初始 `vsub-layer` z-index 1 -> 2; 注释中旧 z-index 引用同步 (overlay link 注释, lbnb 注释).

## 3. 最终实现 (`public/app.css`)

顶部 `#viewer::before`:

- 桌面 `top:0; height:calc(104px + env(safe-area-inset-top, 0px))`; 窄屏 `@media (max-width:720px)` 下 `calc(92px + env(safe-area-inset-top, 0px))`.
- 曲线 (桌面与窄屏相同 5 停): `rgba(0,0,0,.80) 0% -> rgba(0,0,0,.64) 32% -> rgba(0,0,0,.42) 55% -> rgba(0,0,0,.18) 78% -> rgba(0,0,0,0) 100%`.

底部 `#viewer::after`:

- 桌面 `bottom:0; height:132px`; 曲线 `.84 0% -> .68 35% -> .28 64% -> .10 80% -> 0 100%`.
- 窄屏 `height:140px`; 曲线 `.84 0% -> .72 35% -> .56 55% -> .24 78% -> 0 100%`.

进度条 (首轮已实现, 未回退):

- `.vctl .vctl-track`: 底色 `rgba(255,255,255,.24)` -> `.32`; 新增 `box-shadow:0 0 0 1px rgba(0,0,0,.30)`.
- `.vctl .vctl-buf`: 缓冲段 `.36` -> `.46`; 已播放填充 `#4c9aff` 与白色滑块/滑块阴影保持不变.

未改动: `public/index.html`, `public/parts.json`, 控件条 padding/高度/按钮布局/自动隐藏逻辑, 字幕几何 (`B=GAP=6px` 等 T-20261228-01 口径), 服务端与配置; 未 commit/push.

## 4. 测试 (`test/playerstage.mjs`)

测试总数 191 -> 239, 新增 48 条:

- 静态 CSS 13 条: viewer 伪元素承载/pointer-events none/z1; 桌面顶 104px + 5 停曲线; 窄屏顶 92px; 桌面底 132px + 5 停曲线 + 默认隐藏; 窄屏底 140px + 移动曲线; `:has(.vctl.show)::after` 显示; `.vchrome-hidden::before` 隐藏; `.ov-top` 无渐变无伪元素; `.vctl`/`.vctl-bar` 无渐变; z-order 链 (scrim1 < sub2 < top3 < nav4 < vctl5 < link6 < toast7 < cancelled8 < choose9); reduced-motion 含渐变; 轨道 `.32` + 1px 描边; 缓冲 `.46`.
- 桌面 1305x900 全屏动态 15 条: 控件条高度仍 53/84px; 顶/底渐变计算样式 (高度/曲线/z/p-e/opacity/visibility); `.ov-top`/`.vctl-bar`/`.vctl` 自身 background none; 计算 z-order; 轨道/缓冲/阴影; 顶/底尾巴 elementFromPoint 命中 video; 顶尾巴点击穿透切换播放/暂停; windowed 底栏隐藏时底渐变隐/顶渐变留, 唤醒恢复; 全屏整层隐藏时两渐变同时隐; 唤醒恢复两渐变.
- 窄屏 390x844 动态 4 条: 控件条高度 49/112px; 顶 92px + 曲线 + z1; 底 140px + 移动曲线 + z1; 轨道/描边.
- B3 1920x1080 纯白满屏像素回归 16 条:
  - 新增 ffmpeg 纯白 1280x720 视频 `w-white.mp4` 与两行外置字幕 `WHITE ONE` / `WHITE TWO`; 在 1920x1080 视口下伪全屏, 内容填满视口 (无上下黑边), 控件可见时 CDP 截图 (内置 zlib PNG 解码).
  - p=0: 块底 = 1080-6, 顶行进入 132px 底渐变带; 校验字幕层 z2 > 渐变 z1; 可见状态下两块渐变 opacity1/visible; 截取字幕底行区域统计白像素 (RGB>=245): 最大通道仍 255 且白像素 2341 (阈值 >=120); 隐藏 chrome 后同区域基线背景 255; 背景采样点 (x=400,y=block.bottom-30) 可见时 rgb(73,73,73) (<=150), 隐藏时 255 -> 证明底渐变仍绘制在字幕之下, 白字未被压暗.
  - p=100: 调用 `nudgeSubLine(1)` 20 次到 100%, 块顶 = 顶栏底 53 + 6 = 59; 顶行进入 104px 顶渐变带; 截图取样 y=65..91: 可见时白像素 1392, 最大 255 (阈值 >=80); 背景采样点可见 rgb(202,202,202) (<=235), 隐藏 255 -> 证明顶渐变绘制在字幕之下, 白字未被压暗; 控件隐藏后两渐变 opacity0/hidden.

测试头注释同步说明 T-20261228-02 层叠与像素回归.

## 5. 验证结果

### 5.1 已完成 [实测]

| 命令 | 结果 | 备注 |
| --- | --- | --- |
| `node test/playerstage.mjs` (返工后) | 239 passed / 0 failed, 212.6s, exit 0 | `evidence/playerstage-r2.log`; 含 B3 白底像素回归 |
| `node test/runall.mjs --iso --only=subtitlepos,playercontrols,selftest` (返工后) | 3/3 通过, 3m44s, exit 0 | `evidence/targeted-iso-r2.log`; subtitlepos 77/0 (1m01s), playercontrols 143/0 (1m17s), selftest 288/0 (1m26s) |
| 首轮 (返工前) 记录 | playerstage 212/0, subtitlepos 77/0, playercontrols 143/0, selftest 288/0 | `evidence/playerstage.log`, `evidence/targeted-iso.log`; 已被 r2 取代 |
| 独立复核 r2 (`verdict-r2.md`) | **[PASS] 接受**, 独立探针 50/50 通过 | 原 D1 关闭: 1305x900 4:3 灰底底行对比 1.76:1 -> 16.48:1 (峰值 255), 1920x1080 16:9 灰底 1.77:1 -> 16.29:1; 白底 p=0/p=100 白像素 2341/1392 与 lead B3 一致; 渐变背景 alpha 采样与首轮逐点一致; 显隐/动效/交互/T-01 几何均通过 |
| 完整 `node test/runall.mjs --iso` | 93/93 通过, 0 失败, 0 跳过, 29m53s, exit 0 | `evidence/iso-full.log` (2026-12-28 12:50:27 至 13:20:20 +08:00); 其中 playerstage 239/0, subtitlepos 77/0, playercontrols 143/0, selftest 288/0, playmodes 334/0; 已还原两个 shots 目录并清理临时目录 |
| 最终静态门禁 | 全绿 | fwlint 893 文件零全角, bomlint 876 无 BOM, commentlint 0 违规, partlint 3 项 0 违规, runall --only=doc 6/6, git diff --check 0 |

### 5.2 复核与收口

- 首轮 `verdict.md` [RETURN] 与复审 `verdict-r2.md` [PASS] 均保留; 复核者独立探针/截图/临时目录已清理; 本任务已收口.

## 6. 残余与注意

- 低位字幕 (位置 0%-5%) 仍可能与底栏交互控件/进度细线在空间上重叠, 且底栏可见时字幕会绘制在控件之下 (控件层 z5 > 字幕 z2, 用户此前接受 "底栏可见时低位字幕可能被底栏覆盖" 的取舍); 但渐变不再压暗字幕字形, 字幕可读性由 B3 像素回归保护. 若希望控件也完全不遮字幕, 需另改字幕安全区或控件透明度设计.
- `#viewer::after` 显隐依赖 CSS `:has()` (Chrome/Android WebView 105+, Safari 15.4+, Firefox 121+); 更旧浏览器不支持时底渐变不会显示 (控件条/交互不受影响), 如要兼容更旧内核需 JS 同步类名或回退规则.
- 进度条已播放蓝色在纯白画面上的亮度对比仍有限 (约 1.87:1, 首轮复核值); 已加 1px 深色描边与更高轨道底色, 未改品牌蓝. 如实际观感仍需加强可另议填充色/描边.
- 4K/高 DPI 下固定 px 渐变占比更小, 未使用 vw/vh 自适应.
- 本机自动化 Chrome 以伪全屏/状态垫片验证; 真实浏览器原生 Fullscreen API 肉眼观感, Android WebView/Via 实机仍建议发布前人工确认.
- 窗口态与图片灯箱同样应用顶部 `#viewer::before` 渐变 (与原 `.ov-top` 共享层一致), 底部渐变仅在自定义视频控件 `.vctl.show` 时出现; 与首轮复核 "非阻塞注意" 一致.
- 复核 r2 残余: 1920x1080 p=0 下进度条等控件覆盖字幕底行约 4 行 (控件在字幕之上, 属已接受取舍); 纯白 p=100 顶行字形 255 满亮但对压暗后背景对比约 1.64:1 (较隐藏/白底 1.0 改善); `:has()` 旧内核依赖; 蓝色填充白底约 1.87:1; 4K/原生 Fullscreen 真机未测.
