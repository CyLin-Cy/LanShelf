# T-20261228-01 状态

任务编号: T-20261228-01
当前状态: passed
当前负责人: lead (已收口); 独立复核 t0128-reviewer [PASS]

已完成:
- 用户 2026-12-28 指令: 移除"安全区底边"设计.
- 修改 `public/index.html`: `subtitleGeometry` 移除 `barRect`/`bottomOverlap` 计算, `B=gap` (6px) 恒定; `layoutSubOverlay` 不再读取 `#vCtlBar` 矩形.
- 更新 `test/playercontrols.mjs` (B=6, N/travel/bottomPx 期望; 新增无底栏矩形输入与有底栏矩形输入 B/travel 一致断言), `test/subtitlepos.mjs` (纯函数 B=6 断言; 浏览器 p=0 底边距 content bottom 6px 断言; 头注释).
- 更新 `docs/current/ARCHITECTURE.md` T-20261227-01 条目的几何描述为当前口径; `docs/current/BACKLOG.md` 追加 T-20261228-01 收口条目; `test/README.md` subtitlepos 行同步.

已完成测试与报告:
- 用户人工检查效果并确认 "字面贴底效果不错非常好" (2026-12-28).
- `node test/subtitlepos.mjs`: 77/0 (evidence/subtitlepos.log).
- 定向隔离回归 `--only=subtitlepos,playercontrols,selftest` (T-20261228-02 D1 返工后): 3/3 通过, 3m44s; subtitlepos 77/0, playercontrols 143/0, selftest 288/0 (evidence/targeted-iso.log).
- `node test/playerstage.mjs`: 239/0, 212.6s (evidence/playerstage.log; 含 T-20261228-02 最终 48 条断言, 其中 1920x1080 纯白 p=0/p=100 像素回归通过).
- `report.md` 已写.

最终结果:
- 独立复核 `verdict.md`: [PASS] 接受 (2026-12-28 12:17 +08:00, 无阻塞); 非阻塞残余见 verdict.
- 完整隔离回归 `node test/runall.mjs --iso`: 93/93 通过, 0 失败, 0 跳过, 29m53s, exit 0 (docs/work/T-20261228-02/evidence/iso-full.log); 已还原 shots 并清理临时目录.
- 最终静态门禁: fwlint 893 零全角, bomlint 876 无 BOM, commentlint 0, partlint 3 项 0 违规, runall --only=doc 6/6, git diff --check 0.
- 未 commit/push.
