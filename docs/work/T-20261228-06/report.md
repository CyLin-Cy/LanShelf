# T-20261228-06 员工报告

任务编号: T-20261228-06

报告人: lead

日期: 2026-12-29

## 完成内容

1. 完成提示由 5 秒 toast 改为底部常驻通知栏, 事件来源与归属不变 (`/api/play/done?since=&cid=`, owner = clientId + 用户). [实测]
2. 单条形态: `片名 已转好` (prettyName + truncMid 24) + `打开` / `已读`; 无三角. [实测: bgpanel]
3. 多条形态: `.done-acc` 折叠面板, `column-reverse`, 默认收起; 标题 `N 个视频已转好` + `全部已读` (z-index 2, 三角左侧) + 三角; 透明覆盖按钮 `.hd-hit` 承接整条开合与键盘焦点; 正文最多 3 行 + `另有 K 个视频已转好`; 逐条确认后自动补位. [实测: bgpanel]
4. 批次形态: 本批 1 条用单条; 2 条及以上进入折叠面板; 2 -> 1 保持折叠面板与展开态, 清空才消失; 新批次默认收起, 开合状态只在内存, 不写 fb-sp-acc. [实测: bgpanel]
5. ack 持久语义: `checkPlayDone()` 改为 `since=0` 拉取服务端未确认事件; 用户点击 已读 / 打开 / 全部已读 后才 `ack=1&rel=`; 未确认事件在刷新后仍显示, 已确认事件不再出现; 当前播放器打开同一 rel 时保持旧口径静默 ack. [实测: bgpanel reload 用例]
6. 焦点与键盘: 标题栏 `.hd-hit` 为真 button, `aria-expanded` / `aria-controls` / `aria-labelledby` 同步; 收起时正文 `hidden` 不进入 Tab; 逐条确认后焦点落到同索引行的首个可用按钮, 清空后落到可见圆点 / 回到顶部按钮 / 主内容区. [实测: bgpanel]
7. 位置联动: `layoutBgChipStack()` 统一写入 `--dock-bottom`, 桌面宽屏 >= 1000 且面板展开时 `.left` 分列 (left 28 / bottom 28); 手机 361 贴底 bottom 14; 窄桌面居中并在与面板水平重叠时上移; `--toast-lift` 把普通 toast 抬到浮层上方. [实测: bgpanel]

## 实测结果 (无头 Chrome, 临时实例 + fetch 夹具)

- `node test/bgpanel.mjs`: 125 通过 / 0 失败.
- 桌面 1014, 3 条任务 + 2 条完成事件 + 面板展开 + topFab: dock 560x49 left 28 bottom 28; panel 360x246 right 28 bottom 28; 间距 38px; topFab bottom 286; 折叠标题栏 2 个视频已转好; 展开 2 行高 49/50, 外框高 151.
- 手机 361: dock 337x54 left 12 bottom 14; 3 任务面板 333x279 bottom 81; topFab 46x46 bottom 372; 5 条展开行高 56/57/57, 摘要行 57; 5 -> 4 -> 3 -> 2 -> 1 保持折叠面板, 1 -> 0 消失.
- 全部已读在收起状态可用; 单击 打开 调用 openRel + 高亮卡片 + ack; 单条已读直接隐藏.
- 刷新: 未确认 2 条仍显示为折叠面板; 全部已读后刷新不再出现.
- 无页面运行时异常, 无 console error.

## 未解决事项

- 服务端仍为内存态完成事件队列 (TTL 24h, 每 owner 20 条); 服务重启会清空未确认事件. 这是 T-20261228-05 既有契约, 本轮未改.
- 通知栏与 #bgChip 的最终相对位置以 T-20261228-08 立案记录 6.4/6.6 为准; 06 记录 12.11 的旧公式仅作历史.
