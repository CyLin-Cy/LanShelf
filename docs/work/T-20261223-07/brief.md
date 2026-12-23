# T-20261223-07 任务包

任务编号: T-20261223-07

目标: 按甲方选定的 C 布局与 Style 05 玻璃深胶囊样式, 实施手机网格三档卡片 `⋮` 按钮与标题/日期整行宽度改动; 仅移动端生效, 桌面端, 列表和共享文件夹网格不变.

背景摘要:

- 甲方 2026-12-23 确认 C 布局仅移动端; 经多轮样式对比后, 最终选定 `test-manual/card-truncate-proto-2026-12-23/styles.html` 中 `STYLE 05 玻璃深胶囊`.
- 原型规格: `22x20`, r6, 深蓝 `rgba(18,28,43,.56)`, `backdrop-filter:blur(8px) saturate(1.15)`, 浅色 `#f4f8ff` 三点 13px, 内描边 + 外投影; 悬停 72%, 按下 84%; 触控热区 30x30.
- 手机三档标题区改为整行宽度: `.meta` static, 三档 padding `4px 8px 5px 6px`, name/sub `padding-right:0`.
- 原任务 `T-20261223-06` 样板阶段已 `[PASS]`, 见 `docs/work/T-20261223-06/verdict.md`.

允许修改的文件:

- `public/app.css`
- `test/cardmenustyle.mjs`
- `test/runall.mjs`
- `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/current/BACKLOG.md`
- `docs/work/T-20261223-06/status.md`
- `docs/work/T-20261223-06/verdict.md`
- `docs/work/T-20261223-07/`

只读范围:

- `public/index.html` (本轮无需改模板与 JS)
- `server.js`
- 真实 8787 服务进程 (只验证返回 CSS; 不重启)

明确排除的事项:

- 不改桌面端 (>720px) 卡片菜单按钮与名称让位.
- 不改手机列表视图与共享文件夹 `.sp-fmore` / `.sp-fgrid`.
- 不改 `public/index.html` 与业务 JS.
- 不创建 git 提交, 不推送.

已知候选事实:

- `[读码]` 原手机 `.card-more` 宽20高20, 位于文字区右下角; 小号 `.meta` 右内边距14 + name 22, 中/大号 26 + 26.
- `[读码]` 手机 <=400px 的 `body.list-s .list-more` 规则会误命中卡片按钮, 本次收窄为 `.li .list-more` 以确保 22x20 规格生效.
- `[推断]` 按钮移出文字区后, 三档名称槽分别约 64.75 / 93 / 150.5px (361px 视口).

验收标准:

- 361px 手机网格三档按钮: 22x20, r6, 深蓝56%, blur8px, 浅色三点, 右上角, 30x30 透明热区完整在卡片内且不压标题/副信息.
- 三档 `.meta` static, padding-right 8px; name/sub padding-right 0; 名称槽 = 卡宽-16px; 卡宽仍约 80.8/109/166.5 且 1:1.
- 桌面 1280px 三档按钮仍透明灰点 24x24 在文字区右下角, name padding-right 22/26px 不变.
- 手机列表行按钮仍原 24x24 透明样式.
- 现有 `mobmenu` 点击功能与 `tmodel` 几何回归通过.
- quick 静态门禁与新增回归通过.

检查命令:

- `node test/cardmenustyle.mjs`
- `node test/tmodel.mjs`
- `node test/mobmenu.mjs`
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --iso --only=setcheck`

证据要求: 命令输出, 截图 `docs/work/T-20261223-07/shots/`, 任务报告与验收结论.

基线提交: `32ebec3` (`HEAD == origin/main`, 改动前工作区仅有原型任务记录 T-20261223-06 未跟踪).
