# T-20261228-08 状态

任务编号: T-20261228-08

当前状态: passed

当前负责人: lead

最后更新时间: 2026-12-29

## 已完成的交付

- `public/app.css`: 新 `#bgChip` (圆点 + 面板 .bgp-*), `--danger/-line/-soft` 变量, 列表滚动渐隐, 手机 <=720px 两行 grid 覆盖, 对比度修正后的 --fg3; `.done-dock` 系列; `.card.done-hit` 高亮; `.fab` / `.toast` 联动变量.
- `public/index.html`: `ensureBgChipDom/renderBgChip/renderBgChipPanel/bgcSetCollapsed/onBgChipClick/bgcCancelJob/bgcOpenJob/flashRelCard/layoutBgChipStack/updateBgChipFade/captureBgFocus/restoreBgFocus/bgcFocusRow/bgcFocusAfterCancel` 等; 查看禁用, 焦点回收, 滚动渐隐, 键盘焦点保持, ResizeObserver + resize 重算; Esc 仅当焦点在面板内或页面空白处生效.
- `src/task-registry.js`: playJobsSnapshot 每项加 `queued: waiting.has(key)`; 字段顺序 rel,forced,audioIdx,tier,stage,pct,speed,queued,seconds,idleSec,watching.
- `public/parts.json` 由 `node tools/dev/parts.mjs` 重新生成 (758 函数: home 90 / set 352 / both 316).
- 测试: `test/bgpanel.mjs` 新增并登记 runall (ui 组 + SUITES); `taskregistry` 字段顺序更新并新增 queued 两项断言; `setcheck` 过时文案钉子更新; `cssvar` 注入变量白名单补齐.
- 文档: `docs/current/ARCHITECTURE.md` 追加契约条目; 三份桌面立案记录标注已实施与最终口径; `test/README.md` 补 bgpanel 说明.

## 未解决事项

- 无功能未解项. 11.7 reduced-motion 仍暂缓 (桌面 待加入-关闭动画偏好支持-计划.md).
- 测试差异说明: 产品视口 361 下面板宽 333 / 通知栏 337 (按 100%/viewport 计算), 样板 app 内宽 347 下是 319 / 323; 属于样板外壳与产品视口的差异, 布局规则一致.

## 下一步

- 无; 等待甲方验收.
