# T-20261227-01 状态

任务编号: T-20261227-01
当前状态: passed(独立复核 [PASS], 完整隔离全量回归 93/93 通过)
当前负责人: lead (全局管理, 实施与集成); 独立复核者 t0127-reviewer (只读)

已完成:
- 读取 AGENTS.md, docs/current/ARCHITECTURE.md, CONFLICTS.md 与当前工作区 diff (T-03/T-04 为通过态前置改动).
- 桌面计划 `C:\Users\CyLin\Desktop\12.27\T-20261227-01 视频字幕位置, 大小与自绘字幕层-计划文案.md` 已定轨, 原文副本 `docs/work/T-20261227-01/plan.md`.
- 实施:
  - `public/index.html`: PlayerControls 纯函数 `videoContentRect`/`subtitleGeometry`/`normalizeSubPos`/`stepSubPos`/`normalizeSubFont`/`stepSubFont`/`subtitleFontPx`; 删除 `cueLiftLine`, `getLiftPx`, `refreshLift`, `applySubStyle`, `resetCuePosition`, `applyRestingCue`, `SUB_LINE_*`, `SUB_FONT_PRESETS`/`SUB_FONT_NAME`, `subPref`; `subNudge`/`subFont` 改为 `subPos`/`subFontSize`; 新全局键 `fb-sub-font-size`; `fb-vsub` 改 `{t,o,p}` 不迁移; 三行菜单 (延迟 / 位置 [↓ ↺ ↑] custom-only / 大小 [- ↺ +]); `playerGlue` 实现 `#vSubLayer` 自绘层 (contentRect/content 安全区/ResizeObserver/getCueAsHTML 白名单富文本/cuechange/时间事件/生命周期隐藏); 原生回退隐藏位置行且不清 `p`.
  - `public/app.css`: `.vsub-layer`/`.vsub-block`/`.vsub-cue` 样式, `#viewer.pc-custom video::-webkit-media-text-track-container/display{display:none}` (S11), `.vseg>button[aria-pressed="true"]::before{display:none}`.
  - `public/parts.json`: 由 `node tools/dev/parts.mjs` 重新生成 (733 项); partlint 3 项 0 违规.
  - 测试: `test/playercontrols.mjs` (142/0), `test/playerstage.mjs` (191/0), `test/selftest.js` (288/0), `test/subtitlepos.mjs` 新增 (76/0, 含 D1 回归), `test/runall.mjs` / `test/README.md` 登记.
  - 文档: docs/current/ARCHITECTURE.md 与 BACKLOG.md 追加 T-20261227-01 条目.
- 静态门禁: fwlint 879 文件零全角, bomlint 862 无 BOM, commentlint 0 违规, partlint 3 项 0 违规, git diff --check 0.
- 首轮 `subtitlepos` 自测 65/5 -> 修正测试问题后 70/0 -> D1 修复后新增 C7 回归 76/0.
- 首轮 `selftest` 279/13 -> 适配原生回退 S7 (位置行隐藏) 与两个 CSS/断言细节后 288/0.

未解决事项 / 待做:
- 独立复核 t0127-reviewer: 首轮发现 D1 (错误/取消/拒绝卡残留旧字幕), lead 修复后复审通过, 最终 [PASS] 接受 (verdict.md 192 行, 2026-12-27 20:38 +08:00).
- 完整隔离全量回归 [实测]: `node test/runall.mjs --iso` exit 0, 93/93 通过, 0 失败, 0 跳过, 29m33s (evidence/iso-full.log); 已还原 shots 并清理临时目录.
- report.md/status.md 已回写最终证据与收口.
- 非阻塞残余: 原生真实 Fullscreen 自动化限制沿用 T-03 垫片; Android WebView 124 / Via 的 activeCues 与 getCueAsHTML 行为未在真机/模拟器实测 (计划 6.2 备选, 仅 Chrome 159 实测); 未提交 (按要求).

下一步:
- 等待复核者结论; 完成后执行完整隔离全量回归, 回写 report/status, 再交付.

- 独立复核发现阻塞项 D1 (错误/取消卡显示时自绘浮层残留旧字): 已修复 (showViewerCard/showPhase hideSubOverlay, video error 监听, playerGlueBlocked 含 #vCancelled, loadeddata 后 refresh); 顺手修按钮 title/aria-label 同步与 #vToast z-index:6; subtitlepos 新增 C7 回归 -> 76/0.
- 定向隔离回归 (D1 修复后): subtitlepos 76/0, playercontrols 142/0, playerstage 191/0, selftest 288/0, 4/4 通过, 6m60s (evidence/targeted-iso-post-d1.log).
- 待: 复核者 D1 复审 verdict, 完整 runall --iso.
