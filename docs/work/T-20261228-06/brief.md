# T-20261228-06 任务包: 底部常驻完成通知栏

任务编号: T-20261228-06

任务名称: 底部常驻完成通知栏 (方案 C, 多条折叠 + 逐条确认)

基线提交: d081b0b (工作区含他人未提交文档/任务包, 不触碰)

负责人: lead (甲方 2026-12-29 将三份计划的规划/管理/执行权全部交给 lead)

## 目标

1. 把完成提示从一次性 5 秒 toast 改为底部常驻完成通知栏: 不自动消失, 用户 已读 / 打开 / 全部已读 后才确认.
2. 单条: 片名 + 已转好 + 打开 / 已读, 无三角. 多条: 沿用设置页 .acc 折叠语言, 默认收起, 标题 N 个视频已转好 + 全部已读 (三角左侧) + 三角; 正文向上展开, 最多 3 行 + 另有 K 个视频已转好.
3. 逐条确认自动补位; 多条批次 2 -> 1 保持折叠面板形态, 清空才消失; 全部已读在收起/展开状态都可用.
4. 持久与 ack: 完成事件仍由服务端按 owner (clientId + 用户) 内存保存; 未确认事件刷新/切回前台后继续显示, 用户确认后才 POST /api/play/done?ack=1&rel=. 当前播放器正打开同一 rel 时保持旧口径静默 ack.
5. 与 #bgChip / #topFab 联动 (最终口径以 T-20261228-08 为准): 手机 361 通知栏贴底 bottom 14, #bgChip 在其上方 13px, #topFab 再上方 12px; 桌面宽屏 (视口 >= 1000px) 面板展开且通知栏可见时左右分列 (通知栏 left 28 / bottom 28, 面板 right 28 / bottom 28); 窄桌面通知栏居中并在与面板水平重叠时上移; 其它情况居中 bottom 22.

## 允许修改的文件

- `public/index.html`
- `public/app.css`
- `public/parts.json`
- `test/bgpanel.mjs` (新增), `test/runall.mjs`, `test/setcheck.mjs`, `test/cssvar.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261228-06/**`

## 只读范围

- `src/routes/play-done.js`, `src/task-registry.js` 的 playDone 语义 (本轮不修改; T-20261228-08 在 task-registry.js 增加 queued 字段).
- T-06 桌面样板与立案记录 (只读; 收口时回写状态).

## 明确排除的事项

- 不改 /api/play/done 路由或服务端 TTL/上限; 不新增磁盘持久化完成事件队列.
- 不保留一次性完成 toast; 普通 toast (取消提示等) 不变, 仅在底部浮层可见时上移避免重叠.
- 不做 prefers-reduced-motion 关闭规则 (已归档待加入计划).
- 不 commit, 不 push.

## 已知候选事实

- 旧实现: `checkPlayDone()` 以 `fb-play-done-seen` 为 since 拉事件, 合并为 5 秒 toast, 并推进 seen; 刷新后不保留未确认事件. [读码]
- `/api/play/done` 支持 `since` 与 `ack=1&rel=`; ack 按 owner+rel 清除; 事件 TTL/上限由服务端内存管理. [读码]
- 三份桌面立案记录中, 06 的 12.11 手机避让旧口径与 07 的 4.2/4.5 已被 T-08 的最终口径取代. [文档]

## 验收标准

- 页面加载 / 切回前台 / 自己的任务从任务表消失时触发 checkPlayDone; 完成事件进入底部通知栏而非 toast.
- 单条 / 多条 / 5 条链路 / 全部已读 / 打开 / 已读 的形态, 文案, 行高, 自动补位, 焦点回落符合 T-06 立案 12.10 与 T-08 第 11 节.
- 刷新后未确认事件仍在; 已确认事件不再出现.
- 手机 361 与桌面 1014 / 900 / 1440 宽度下与 #bgChip / #topFab 不重叠 (按 08 最终规则).
- 无运行时异常, 无横向溢出.

## 检查命令

- `node test/bgpanel.mjs` (自起临时实例 + headless Chrome; 125 断言)
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --iso --only=setcheck,cssvar`

## 证据要求

- 证据标注 [实测] / [读码] / [推断] / [文档]; 落盘 report.md 与 status.md; 关键数值写入 `docs/work/T-20261228-06/report.md`.
