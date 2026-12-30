# T-20261230-26 (F-06 + F-07 + F-08) 验收结论

任务编号: T-20261230-26
验收者: lead
验收日期: 2026-12-30
基线提交: 1bd6b0a

[PASS] 接受

## 复核依据

- [读码] public/app.css:
  - F-06: 窄档媒体块 .sp-navbar 后新增 `body.sp-local .sp-navbar{max-width:calc(100vw - 32px)}`, 保持既有 left:50%+translateX(-50%) 居中, 本机免密态放宽可用宽度.
  - F-07: 灯箱翻页条段新增 `#viewer.media .nav{display:none}`, 特异性 (1,2,0) 高于 body.lbnb/.lbnv-hidden 等 (0,2,1) 规则, 视频/音频灯箱两侧翻页热区收掉; JS 写入未删.
  - F-08: 新增 .sp-sec-notice 基础样式 (flex/圆角/边框/背景/内边距), [data-kind="error"] 警示色与 [data-kind="stale"] 中性色区分, 按钮靠右, 并显式 `.sp-sec-notice[hidden]{display:none}`.
- [实测] 独立复跑: fwlint 1055 文件零全角, themelint 1/1, q07syncfail 36/0, q07behavior 152/0, node --check sp-shell.js exit 0; doc 6/6 与 npm test quick 10/10 在提交前复跑确认.
- 未改 JS 逻辑, 与已批准策略 "全部补 CSS, 不删 JS 写入" 一致.

## 附注 (不阻塞接受)

- 极窄屏 (<320px) calc(100vw - 32px) 仍可能偏宽, 由既有胶囊内 ellipsis 兜底.
- 视频/音频灯箱两侧翻页条改为 display:none; 键盘/滑动翻页仍走既有 JS 路径, 若需完全禁用需另改 JS.
- 未新增像素级视觉断言, 以 DOM/行为回归与源码检查为主.
- 未跑完整 --iso 全量门禁.
