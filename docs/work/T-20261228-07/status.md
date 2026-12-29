# T-20261228-07 状态

任务编号: T-20261228-07

当前状态: passed

当前负责人: lead

最后更新时间: 2026-12-29

## 已完成的交付

- `public/app.css`: `#bgChip` 收起态 52/46 圆形, right 28/14, 转圈 18/16; `.fab` bottom 增加 `var(--topfab-lift, 0px)` (桌面与 <=720px 两条规则).
- `public/index.html`: `fb-bgchip-collapsed` 仅 `'0'` 视为展开; `bgcPrefersCollapsed/bgcSaveCollapsed/bgcSetCollapsed`; `layoutBgChipStack()` 写入 `--topfab-lift` 与 `--bgc-bottom`; 圆点点击展开, 收起按钮 / Esc 收回并归还焦点.
- `test/bgpanel.mjs` 覆盖: 默认收起, 18x18 转圈, 展开写 0, 收起写 1, 刷新恢复展开, 无痕默认收起, 桌面/手机各状态 #topFab 位置.
- `docs/current/ARCHITECTURE.md` 追加契约条目.

## 未解决事项

- 无. 07 记录 4.2 (旧横条) 与 4.5 (旧动态避让) 的历史地位已在桌面记录与 ARCHITECTURE 注明由 08 取代.

## 下一步

- 无; 等待甲方验收.
