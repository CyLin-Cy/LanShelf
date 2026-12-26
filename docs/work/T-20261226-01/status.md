# T-20261226-01 状态

任务编号: T-20261226-01

当前状态: passed(独立复核 [PASS], 已按授权提交并推送)

当前负责人: lead(实施); 复核者待指派

已完成的交付:

- PoC: controls=false 字幕稳定性, Chrome cue line 行为, Via 容器全屏/Pointer Events/Touch 事件, WebView 124 字幕重排特性(见 report.md).
- `public/index.html`: 内联 `window.PlayerControls` 模块与 `playerGlue`, 平台门控, 控制条/手势/全屏/字幕上移集成; `public/app.css`: `#vCtl` 样式与伪全屏/移动端安全区.
- `test/playercontrols.mjs`: 132 条断言(纯函数 + 临时实例 + headless Chrome), 已登记 `runall.mjs` 与 `test/README.md`; `test/selftest.js` 强制 `?player=native` 保留原生路径回归.
- 定向回归: playercontrols 132/0, selftest 292/0, 既有相关 9 套件 9/9; 字幕上移像素校验(横屏 1/2/3 行/大字号,竖屏高视频,隐藏恢复)通过; 模拟器 Via 真实截图通过(控制条/HUD/字幕上移/隐藏恢复).
- 独立复核首轮 [RETURN]: D1 触摸拖动进度条误翻页, D2 自动隐藏态 HUD 不可见, D3 HUD 松手立即消失; 已全部修复并新增回归(详见 report.md).
- 文档: `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 追加; 桌面 T-02 方案归档到 `docs/archive/2026-12-25-player-controls/`, 桌面 12.25 目录已删除.
- 证据: `evidence/shots/`, `evidence/playercontrols-run.log`, `evidence/subtitle-lift-metrics.json`.

未解决事项:

- 完整 `--iso` 全量(最终, D1-D3 修复后): 89/89 通过, 22m10s, exit 0(含 playercontrols 132/0, selftest 292/0, cssvar 8/0); 日志 `evidence/iso-full.log`.
- 独立复核 [PASS]: 首轮 RETURN 的 D1-D3 已关闭, 复审通过; 验收结论见 `verdict.md`.
- 提交与推送按用户 2026-12-26 授权随收口执行.

下一步:

- 提交并推送 T-20261226-01 相关显式路径; 后续新任务单独实施.

最后更新时间: 2026-12-26
