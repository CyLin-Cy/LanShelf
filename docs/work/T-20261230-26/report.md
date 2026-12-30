# T-20261230-26 (F-06 + F-07 + F-08) 实施报告

任务编号: T-20261230-26
实施者: lead
完成时间: 2026-12-30
基线提交: 1bd6b0a (T16 完成)

## 1. 改动摘要 (全部在 public/app.css, 不改 JS 写入)

- F-06: 窄档媒体块 (max-width:929px/720px 触控) 内 .sp-navbar 规则之后新增
  `body.sp-local .sp-navbar{max-width:calc(100vw - 32px)}`. 本机免密时右侧登录胶囊隐藏, 中间分区胶囊保持 left:50% + translateX(-50%) 居中, 同时放宽最大宽度 (不再为登录胶囊预留 244px).
- F-07: 灯箱翻页条规则处 (body.lbnb/.lbnv-hidden/.lbry 等之后, .spin 之前) 新增
  `#viewer.media .nav{display:none}`. 视频/音频灯箱 (#viewer 带 media 类) 下两侧翻页条不渲染不可点, 直接收掉翻页热区; 特异性 (1,2,0) 高于既有 body 类规则 (0,2,1), 不会被 lbnb/lbnv-hidden 重新点亮. 键盘方向键/滚轮/左右滑逻辑未改.
- F-08: .sp-warn 规则之后新增分区状态条样式:
  - .sp-sec-notice: display:flex, align-items:center, gap:8px, flex-wrap:wrap, margin:0 0 12px, padding:8px 12px, 1px 边框, 10px 圆角, bg3 背景, 12px 字号.
  - .sp-sec-notice[data-kind="error"]: 警示色边框 rgba(255,176,32,.45), 背景 rgba(255,176,32,.10), 文字 var(--warn).
  - .sp-sec-notice[data-kind="stale"]: 中性色边框 var(--line), 背景 var(--bg3), 文字 var(--fg2) -- 与首次失败 (error) 视觉可区分.
  - .sp-sec-notice button{margin-left:auto;flex:0 0 auto}: [重试] 按钮靠右.
  - .sp-sec-notice[hidden]{display:none}: 作者 display:flex 会压过 UA 的 [hidden], 显式补回, 避免 clear() 后空条仍占位.

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check public/sp-shell.js` | exit 0 (未改 JS, 确认无语法问题) |
| `node test/fwlint.mjs` | `[ok] fwlint 1055 文件, 零全角` |
| `node test/runall.mjs --only=themelint` | 1/1 通过 |
| `node test/q07syncfail.mjs` | `36 通过 / 0 失败` (状态条 notice/clear/重试/无异常回归) |
| `node test/q07behavior.mjs` | `通过 152 / 失败 0` |
| 后续门禁: `node test/runall.mjs --only=doc` 与 `npm test` | 见提交时复跑记录 (预期 6/6 与 10/10) |

## 3. 残余风险

- F-06 为窄档媒体块内规则; 桌面档 (.sp-navbar display:none) 无影响. calc(100vw - 32px) 在极窄屏 (<320px) 可能仍略宽, 受既有胶囊内容 ellipsis 处理.
- F-07 视频/音频灯箱两侧翻页条隐藏后, 键盘与滑动翻页依赖 JS 既有路径; 若产品希望视频下完全禁用翻页, 需另改 JS (本任务按"收掉两侧热区"处理).
- F-08 颜色采用既有主题变量与固定警示色, 未新增主题变量; 深浅主题下 error 文字在浅色背景的对比度沿用 --warn 定义.
- 未新增截图或 headless 视觉像素断言; 以 DOM/行为回归与 CSS 源码检查为主.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: fwlint / themelint / q07syncfail / q07behavior 输出; node --check.
- [读码]: public/app.css 既有窄档 .sp-navbar 规则 (4558-4559), 灯箱 .nav 规则段 (1041-1099), .sp-warn (3546); public/sp-shell.js notice 元素 class/data-kind 设置 (75, 88-89).
- [推断]: 残余风险中的极窄屏宽度与主题对比度.

## 5. 2026-12-31 全量门禁跟进

- `node tools/dev/gate.mjs --full` 首轮暴露: T26 F-07 的 `#viewer.media .nav{display:none}` 使旧用例 mobilecheck (45/1) 与 playerstage (235/4) 失败 -- 两者仍假设视频/音频灯箱中翻页箭头可见或可悬停.
- 按 F-07 契约更新测试: mobilecheck 在选择屏 (媒体灯箱) 断言 navs.length === 0; playerstage B1 断言媒体灯箱 #vNext display:none, B2 断言 4 种 nav 设置下媒体灯箱箭头均 display:none, 并在 B2 末尾新增图片夹具灯箱 (无 .media) 继续覆盖 lbnv-hidden/off/lbnb/lbrv 四种设置.
- 单跑 selftest 289 PASS / 0 FAIL, playerstage 239/0; 最终全量门禁 iso-full 117/118 (1 skip) 通过. 跟进提交 b3b5a12; 完整记录见 docs/work/T-20261231-01/.