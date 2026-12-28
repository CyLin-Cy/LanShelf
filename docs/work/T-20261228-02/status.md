# T-20261228-02 状态

任务编号: T-20261228-02
当前状态: passed
当前负责人: lead (已收口); 独立复核 t0128-reviewer [PASS] (verdict-r2.md)

已完成:
- 用户 2026-12-28 认可顶部/底部渐变与进度条对比调整建议.
- 首轮复核 t0128-reviewer: T-20261228-01 [PASS]; T-20261228-02 [RETURN] 阻塞 D1 (渐变层盖住自绘字幕, 亮/白画面低位字幕被严重压暗). 见 verdict.md.
- D1 返工 (2026-12-28): 渐变改挂 `#viewer::before`/`::after` (z-index 1, pointer-events none), 字幕层 z-index 2, 控件层顺延 (ov-top 3/nav 4/vctl 5/ov-link 6/toast 7/cancelled 8/choose 9); `:has(.vctl.show)` 控制底渐变显示; 未改 index.html.
- 已补 `test/playerstage.mjs`: 现存 239 断言 (较 T-03 原 191 新增 48: 静态规则/z-order 13 + 桌面计算样式/显隐同步/点击穿透 15 + 窄屏 4 + 1920x1080 纯白满屏 p=0/p=100 像素回归 16).
- 已同步 `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, `report.md`.
- 测试: `node test/playerstage.mjs` 239/0 (212.6s, evidence/playerstage-r2.log); 定向隔离 `subtitlepos,playercontrols,selftest` 3/3 通过 3m44s (evidence/targeted-iso-r2.log: 77/0, 143/0, 288/0).

最终结果:
- 复核 r2 `verdict-r2.md`: **[PASS] 接受**, 独立探针 50/50 通过; 原 D1 关闭 (灰底底行对比恢复到 16.48:1/16.29:1, 白底白字峰值 255 与 lead B3 计数一致); 首轮 `verdict.md` [RETURN] 保留.
- 完整隔离 `node test/runall.mjs --iso`: 93/93 通过, 0 失败, 0 跳过, 29m53s, exit 0 (evidence/iso-full.log, 2026-12-28 12:50:27 至 13:20:20 +08:00); 已还原两个 shots 目录并清理临时目录.
- 最终静态门禁: fwlint 893 零全角, bomlint 876 无 BOM, commentlint 0, partlint 3 项 0 违规, runall --only=doc 6/6, git diff --check 0.
- 未 commit/push.
