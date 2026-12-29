# T-20261228-06 状态

任务编号: T-20261228-06

当前状态: passed

当前负责人: lead

最后更新时间: 2026-12-29

## 已完成的交付

- `public/index.html`: 底部常驻完成通知栏 `.done-dock` (单条 `.done-bar` / 多条 `.done-acc`), `doneEvs/doneMulti/doneOpen` 状态, `ensureDoneDock/renderDoneDock/doneHtml/onDoneDockClick/ackDoneEvent/afterDockAction`, `checkPlayDone` 改为 since=0 + 用户确认后 ack; `layoutBgChipStack()` 统一写入 `--dock-bottom`; 完成提示不再走一次性 toast.
- `public/app.css`: `.done-*` / `.bar-btn` / `.hd-hit` / `.tri` 样式, 手机 361 覆盖; `.toast` 支持 `--toast-lift` 避免与底部浮层重叠; `.card.done-hit/.li.done-hit` 高亮.
- `test/bgpanel.mjs` (新增) 与 `test/runall.mjs` 登记; `test/setcheck.mjs` 旧状态条文案钉子更新; `test/cssvar.mjs` JS 注入变量白名单补充.
- `docs/current/ARCHITECTURE.md` 追加 T-20261228-06/07/08 契约条目.
- 桌面立案记录回写实施状态 (C:\Users\CyLin\Desktop\12.28\T-20261228-06 转码与转封装完成提示多条toast-立案记录.md).

## 未解决事项

- 无功能未解项. 注意: 06 记录 12.11 的手机动态避让旧口径由 T-08 最终口径取代 (通知栏贴底 bottom 14, #bgChip 在其上方 13px); 已在桌面记录标注.

## 下一步

- 无; 等待甲方验收.
