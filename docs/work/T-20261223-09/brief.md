# T-20261223-09 任务包

任务编号: T-20261223-09

目标: 按 T-20261223-08 的视口缓增思路, 调整添加文件夹浮层 (#spAddOvl) 与选择文件夹浮层 (#spPick) 网格大/中/小三档卡宽, 使 1278 半屏与 2560 全屏均贴满可用宽度并保持 1:1; 盘点并说明大/中/小三档网格是否还有未覆盖项.

背景摘要:

- 甲方 2026-12-23 询问主页/共享文件夹是否还有 "选择目录..." 分区; 核实后确认无独立分区, 但存在两个浮层网格仍使用 130/154/190px 固定卡宽.
- 甲方指示仅处理添加文件夹浮层与选择文件夹浮层的网格大/中/小, 并询问网格是否还有遗留.
- 基线 `[实测]` (headless Chrome, 真实 app.css, 36 个子目录使内容区出现 11px 垂直滚动条):
  - `.sp-adlg` 宽 `min(1180px, 76vw)`, 1px 边框, `.bd` 左右内边距各 18px; 桌面滚动条占 11px. 可用网格宽 `G = min(1180px, 76vw) - 49px`; 1278 时 922.27px, 约 1553px 起封顶 1131px. 无滚动条时宽度多 11px.
  - 两浮层同一视口下网格可用宽度相同. 改前 1278: s 6列x130, m 5列x154, l 4列x190; 2560: s 8列x130, m 6列x154, l 5列x190. 留白分别最多单侧约 79px.
- 方案: 仅改 `#spAddOvl[data-sz]` 与 `#spPick[data-sz]` 的 `--sp-c`, 两宿主共用同一组公式. 以可见滚动条时的可用宽度为基准, 1278 保留原列数并贴满; 2560 取卡宽不小于 1278 的最大列数. 低视口保持旧固定值, 1278 后继续缓增, 浮层宽度封顶后卡宽封顶.
  - s g=10: 1156.74 起从 130 过渡; 1278 为 6列x145.36; 封顶 152.98, 2560 为 7列.
  - m g=12: 1140.92 起从 154 过渡; 1278 为 5列x174.836; 封顶 178.48, 2560 为 6列.
  - l g=14: 1119.74 起从 190 过渡; 1278 为 4列x220.05; 封顶 272.23, 2560 仍为 4列.

允许修改的文件:

- `public/app.css`
- `test/ovgrid.mjs` (新增), `test/spgrid.mjs`, `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261223-09/`

只读范围:

- `public/index.html`, `server.js`, `public/sp-util.js`, 其他生产源码.
- 真实 8787 服务进程 (只确认返回新 CSS; 不重启).

明确排除的事项:

- 不改主页 `.grid` / `--card-w` / `gridCardWidth`.
- 不改共享文件夹分区 `#spFolders[data-sz]` 的曲线.
- 不改 `#spAddOvl` / `#spPick` 的列表视图, gap, 字号, 图标字号, 列表变量.
- 不改手机规则: `<=720px` 隐藏滚动条的既有规则, `<=560px` 添加浮层两列 1fr 与选择器固定 92px 列宽保持不变.
- 不改 HTML/JS, 服务端, 配置或数据.
- 不创建 git 提交, 不推送.

已知候选事实:

- `[读码]` `--sp-c` 只在 `#spFolders/#spAddOvl/#spPick` 的 `[data-sz]` 规则和 `.sp-fgrid` 基础规则中使用; 列表用 `--sp-g/--sp-mw/--sp-mfs/--sp-rh` 等, 不读 `--sp-c`.
- `[读码]` 四处 `.sp-fgrid` 模板分别用于共享文件夹卡片与目录层, 添加浮层网格, 目录选择器网格; 添加浮层与选择器网格均复用 `.sp-fcard` 的 1:1 方卡.
- `[读码]` 选择器手机段 `#spPick .sp-fgrid{grid-template-columns:repeat(auto-fill,92px);gap:8px;justify-content:center}` 覆盖全局两列规则, 不读 `--sp-c`; 添加浮层手机段走全局 `.sp-fgrid{grid-template-columns:repeat(2,1fr);gap:10px}`.
- `[实测]` 桌面 >720px 且内容溢出时 `.sp-adlg .bd` 的经典滚动条占 11px; <=720px 由既有媒体规则隐藏.

验收标准:

- @1278: s 6列x145.36, m 5列x174.836, l 4列x220.05, gap 10/12/14, offsetX<=0.35, 卡高=卡宽.
- @2560: s 7列x152.98, m 6列x178.48, l 4列x272.23, offsetX<=0.35, 卡高=卡宽.
- 801~3840 采样: 卡宽贴合分段曲线(偏差<=0.08px), 随视口不减, 1100~1300 过渡无宽度台阶, >=1553 封顶, 全段无横向溢出; 余量对称居中.
- 两个宿主均覆盖, 且 1278/2560 确实在 11px 滚动条可见条件下测量.
- <=1100 及 721~1100 保持旧固定值 130/154/190; <=720 保持隐藏滚动条与旧值; <=560 添加浮层两列 1fr, 选择器 92px 固定列宽.
- 无滚动条时(少量条目)卡宽不变, 多出的 11px 居中平分且无溢出.
- spgrid 不再断言浮层固定值, ovgrid 全覆盖; spgrid 与相关 UI 回归全绿, quick 静态门禁通过.

检查命令:

- `node test/ovgrid.mjs`
- `node test/spgrid.mjs`
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --iso --only=setcheck,cardmenustyle,widecheck,cssvar,mobmenu`

证据要求: 实测日志, 两浮层三档 1278/2560 截图, 报告与验收结论, 真实 8787 静态 CSS 片段确认.

基线提交: `88edbe7` (`HEAD == origin/main`, 改动前工作区干净).
