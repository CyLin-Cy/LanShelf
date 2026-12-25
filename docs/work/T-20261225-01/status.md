# T-20261225-01 状态

任务编号: T-20261225-01

当前状态: passed(独立复核 [PASS], 已按用户授权提交并推送)

当前负责人: lead(实施); 复核者 t01-reviewer

已完成的交付:

- 任务包: `brief.md`, `status.md`, `report.md`, `verdict.md`, `evidence/README.md`, `plan.md`.
- `public/app.css`: 既有 `.ov-submenu` 增加 `overflow-x:hidden`; C1 `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}`; O2 `.ov-submenu .vhead{padding-bottom:4px}`; O1 `@media (max-width:720px)` 内 `.ov-submenu button{height:44px}`.
- `test/selftest.js`: `withChrome(fn, opts)` 增加可选 `realScrollbars`; 新增 `SUB_SIZE_PROBE` 与 `sizeRun` 趟(传 `{ realScrollbars: true }`), 8 条尺寸断言(其中 4 条含 `hScroll <= 0.5`; 桌面仅字幕另含 `overflowXStyle === 'hidden'` 与 `menuW` 184-188px); 现有断言保留.
- 首轮独立复核: [RETURN], 原因: 经典占位滚动条下 11px 横向滚动条, selftest `--hide-scrollbars` 漏检; 已修复.
- 修复后回归: quick 9/9, doc 6/6, 定向隔离 4/4(selftest 292/0, sbprobe2 12/0, mobilecheck 48/0, e2e 34/0); 完整 `--iso` 88/88 通过, 20m54s.
- 真实隔离页面截图与实测数据已按最终 CSS 重出: `evidence/real-page-metrics.json`, `evidence/shots/` 共 7 张(含模拟器 Via 361x794); 修复后横向滚动条高度 0, menuH-clientH 均为 2px(仅边框).
- 当前契约: `docs/current/ARCHITECTURE.md` 与 `docs/current/BACKLOG.md` 各追加 1 条(含 overflow-x:hidden).
- 归档: `docs/archive/2026-12-25-vsubmenu-size/` 与 `docs/archive/README.md` 索引; 桌面 T-01 方案副本已删除, 桌面 T-02 方案保留.

未解决事项:

- 无阻塞项.
- 提交与推送按用户 2026-12-26 指示随本收口执行 T-01 相关显式路径(不包含未跟踪的 `docs/work/T-20261226-01/`).

下一步:

- 提交并推送 T-01 相关文件; 后续 T-20261226-01 单独实施与提交.

最后更新时间: 2026-12-26
