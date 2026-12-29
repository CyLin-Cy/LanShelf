# T-20261228-08 任务包: #bgChip 展开面板重新设计 + 三项联动落地

任务编号: T-20261228-08

任务名称: #bgChip 展开态逐条任务面板 (含 11.1-11.6 后续优化) 与 06/07/08 三任务统一落地

基线提交: d081b0b (工作区含他人未提交文档/任务包, 不触碰)

负责人: lead

## 目标

1. 用右下角 "后台任务" 面板替换旧单行横条: 头部 (14px 转圈 + 后台任务 + 数量胶囊 + 摘要 + 收起) + 逐条任务行 (类型标签, 片名, 进度条, 状态, 查看/取消) + 列表内部滚动.
2. 任务行: 桌面单行 flex (状态列 78, 轨道 136, 按钮 46x28); 手机 <=720px 两行 grid (片名行; 进度条 + 百分比 + 查看/取消 同行), 状态列 40, 轨道 flex, 按钮 51x36, 隐藏速度文字.
3. 摘要: 进行中 / 准备中 / 排队 只显示非零项, ` · ` 连接.
4. 后续优化 11.1-11.6: 取消后焦点回收; dock aria-hidden 同步; --fg3 对比度达标 (浅色 #667280 / 暗色 #788696); 排队中 查看 禁用 (原生 disabled + aria-disabled + title, 尺寸不变); 边界样例开关仅样板演示不加产品; 列表底部 18px 滚动渐隐.
5. 与 06/07 统一: 面板展开 + 通知栏可见时桌面宽屏 (视口 >= 1000) 左右分列; 手机通知栏贴底, 面板在其上方 13px, #topFab 再上方 12px; 窄桌面通知栏上移避让.
6. 服务端 `playJobsSnapshot` 每项增加 `queued` 布尔 (是否在 playQueue 等槽位), 供面板区分 排队中 (查看禁用) 与 准备中 (查看可用).

## 允许修改的文件

- `public/index.html`, `public/app.css`, `public/parts.json`
- `src/task-registry.js` (仅 playJobsSnapshot 增加 queued)
- `test/bgpanel.mjs`, `test/taskregistry.mjs`, `test/runall.mjs`, `test/setcheck.mjs`, `test/cssvar.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261228-08/**`

## 只读范围

- `openRel` 语义 (打开查看器, 非跳目录), `/api/play/cancel`, `/api/play/jobs`, `/api/play/done` 路由实现.
- 桌面样板与三份立案记录 (收口时回写实施状态).

## 明确排除的事项

- 不改轮询节奏, 任务归属, 取消接口与队列并发.
- 不在产品里加边界样例开关; 不改旧任务角标 `jobBadge`/`.jbadge` 视觉.
- 不改 `prefers-reduced-motion`; 不新增动效.
- 不 commit, 不 push.

## 已知候选事实

- 旧 `renderBgChip` 单行文字 + 只对 `bgNow()` 单条生效的 查看/取消; 默认展开. [读码]
- `playJobsSnapshot` 原字段: rel, forced, audioIdx, tier, stage, pct, speed, seconds, idleSec, watching; 不含排队标记. [读码]
- 产品 body 行高 1.5 与样板默认 normal 不同, 需给 `.bgp-name-line/.bgp-stat/.bgp-collapse` 显式 line-height 才能回到样板的高度数值. [实测]

## 验收标准

- `node test/bgpanel.mjs` 全部通过 (125 断言).
- `node test/taskregistry.mjs` 全部通过 (含 queued 标记与字段顺序).
- 手机 361 / 桌面 1014 / 900 / 1440 宽度下布局数值与 6.4/6.5 一致: 桌面面板 360x246/180, 手机面板 279/230, 行高 85/86, 轨道对齐, 按钮尺寸, 通知栏/面板/topFab 间距正确.
- 无运行时异常, 无 console error, 无横向溢出.

## 检查命令

- `node test/bgpanel.mjs`
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --iso --only=setcheck,cssvar`
- `node test/taskregistry.mjs`, `node test/q06routes.mjs`
