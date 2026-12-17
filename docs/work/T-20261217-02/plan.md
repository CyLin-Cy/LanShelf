# LanShelf 运行日志 / 管理审计全屏退出后残留文本选区的修复计划

- 日期: 2026-12-17
- 状态: 已实施并验收通过 (T-20261217-02, 2026-12-17; 第一至七节为原计划文案, 实施与验收记录见第八节)
- 范围: 高级设置 > 管理员与远程访问 > 管理审计, 以及高级设置 > 运行日志 两个分区的"全屏 文本区"顶栏
- 关联: 本次只修选择行为, 不改全屏布局, 工具条按钮, 日志/审计数据与轮询逻辑
- 存档状态: 已归档入库为 `docs/work/T-20261217-02/plan.md` (2026-12-17, 自桌面临时副本归档); 任务已实施并验收通过; 上下文压缩或换会话后以本文件为准
- 审核与规划: 2026-12-17 已对照当前源码审核并写入第七节; 结论为定案可行, 实际产品代码改动仅 2 个文件 3 个编辑点; 随后由 T-20261217-02 实施并结案, 见第八节

## 一. 用户报告 (原文要点)

- 操作步骤: 管理审计进入 [全屏 文本区] -> 鼠标在左侧标题 "管理审计" 的 "计" 字上按住左键不松手 -> 向左侧水平拖动 -> 拖到浏览器窗口外侧松开左键 -> 退出全屏.
- 结果: 退出全屏后整个页面文字都变成选中高亮 (不只是标题).
- 用户不确定是否属界面交互 bug, 要求先检查定案.
- 视频证据: `C:\Users\CyLin\Videos\NVIDIA\Desktop\Desktop 2026.12.17 - 06.24.32.02.mp4` (约 13.6 MB, 14.4 秒, 2560x1440).
- 页面地址: `http://127.0.0.1:8787/settings#~-2` (本机免密页面).

## 二. 证据与现象 [实测]

对视频抽帧查看 (ffmpeg 抽到临时目录, 属只读检查):

- 约 8.5s / 9.5s: 管理审计处于全屏态, 顶部工具条左侧标题 "管理审计", 鼠标停在 [退出全屏] 按钮上.
- 约 10.5s: 退出全屏回到常规档, 右侧权限清单里大量权限名称与描述文字整段变蓝 (原生文本选区).
- 约 12s / 14s: 保持高亮, 向下滚动后选区覆盖到远程管理, 会话时限, 远程管理员权限等多个面板的文字, 视觉上就是 "整个页面文字都被选中".
- 现象定性: 界面交互缺陷 (残留原生文本选区), 不是数据错误, 不是安全问题; 不会修改配置或数据.

## 三. 根因 (两层叠加)

### 1. 全屏顶栏标题没有禁止文本选择

- 全屏工具条由 `public/sp-util.js` 的 `spFsBar(o)` (约 138-168 行) 生成, 日志与审计共用.
- 标题结构是 `<div class="lg-bar"> ... <h2>` + `o.title` + `</h2> ...`; 审计传 `title: '管理审计'` (`public/index.html` `spRenderAudit`, 约 16715 行); 日志传 `title: '运行日志'` (`public/index.html` `spRenderLog`, 约 16495 行).
- `public/app.css` 约 4136-4139 行 `.lg-bar` 与 `.lg-bar h2` 只设了字体, 颜色, `white-space:nowrap`, **没有 `user-select:none`**.
- 对照: 常规态折叠面板标题 `.acc > .hd` (`public/app.css` 约 3376 行) 明确写了 `user-select:none`, 所以常规面板标题拖不出选区; 全屏顶栏漏了.
- 结果: 在标题文字上按住左键拖动, 浏览器启动原生文本选区; 拖到窗口外松开会扩展到文档边界.

### 2. 退出全屏重画 DOM 时没有清除选区, Chrome 把旧选区按文本偏移重挂到新 DOM

- 点击 [退出全屏] -> `spAuditFullscreen(false)` (`public/index.html` 约 17881-17901 行) -> 调 `spRenderAudit()` (`public/index.html` 约 16663 行起).
- `spRenderAudit()` 用 `box.innerHTML = ...` 整块替换 `#spAuditBox` 的内容: 全屏的 `.lg-bar` + `spPreWrap('spAuditText')` 换成常规档的 `<h3 class="sp-audit-h">` + 动作行 + 文本窗.
- 该路径没有任何清除选区动作.
- `spKillSelection()` (`public/index.html` 约 12865-12870 行) 的注释已经记录过同型故障: 换 `innerHTML` 时 Chrome 会把旧选区按文本偏移重新挂到新 DOM 上, 于是新画出的无关文字看起来被选中.
- `spKillSelection()` 现状只在这些位置调用: 共享文件夹换层/重画 (约 10981, 12101, 13983 行) 与框选起步 (约 12918 行); 日志, 审计的全屏切换路径都没有调用.
- 所以退出全屏后, 旧标题上的选区被重映射到重建出来的权限说明等文本节点, 形成 "退出全屏后整页文字被选中".

### 3. 运行日志同源, 同样有问题

- `spFsBar()` 同一函数, `.lg-bar h2` 同一 CSS, 同样没有 `user-select:none`.
- `spLogFullscreen()` (`public/index.html` 约 19991-20014 行) 与 `spAuditFullscreen()` 同构: 调 `spRenderLog()` (`public/index.html` 约 16458 行起) 用 `innerHTML` 重画全屏/常规两套 DOM, 未调用 `spKillSelection()`.
- 结论: 运行日志 [全屏 文本区] 同一套步骤预期同样复现 [推断]; 截图视频只覆盖管理审计, 日志未实测.

## 四. 定案修复方案 (用户已同意, 未实施)

### 1. CSS: 全屏顶栏禁止选择

- 文件: `public/app.css`.
- 位置: `.lg-bar` 规则块 (约 4136 行) 追加 `user-select:none;-webkit-user-select:none`.
- 可以加在 `.lg-bar` 容器上而不是只加 `.lg-bar h2`: 顶栏内只有标题和按钮/分段控件, 整条不需要文本选择, 一处覆盖两个分区; 也可另给 `.lg-bar h2` 补一条, 但容器一条足够.
- 边界: **不能**影响 `.sp-log` 正文 (日志/审计文本内容需要能拖选复制), 也不能全局禁选整个设置页.
- 不改 `.lg-bar` 的布局, 字号, 颜色, 高度.

### 2. JS: 全屏切换重画前后清选区

- 在 `spAuditFullscreen(on)` 与 `spLogFullscreen(on)` 中调用 `spKillSelection()`, 两处写法一致.
- 调用点定死: 每个函数开头 `if (SP.xxx.big === want) return;` 的无变化早退之后, 改状态与 `spRenderXxx()` 重画之前, 调用一次 `spKillSelection()`. 进入与退出都经过这一行, 自动覆盖两个方向; 此时旧 DOM 完好, 清掉旧选区后重画不会发生选区重挂.
- 不在重画之后再补第二次调用, 也不放进 `spRenderXxx` 的通用路径 (见下条).
- 必须复用现有 `spKillSelection()` (helper 已在 index.html 约 12865 行), 不另写选择清理逻辑.
- **不要**把清理调用放进 `spRenderAudit()` / `spRenderLog()` 的通用重画路径: 这两个函数会被周期同步 (snap/stream 域) 和保存配置等路径调用, 会把用户正在日志/审计正文里拖选复制的选区清掉, 破坏正常复制.
- 其它 `innerHTML` 重画路径本次不动.

### 3. 影响面

- 只改 `public/app.css` 与 `public/index.html` 两个文件.
- 共用 `spFsBar()` 所以日志, 审计两个分区一次覆盖; 无需改 `public/sp-util.js`.
- 不改服务端 `server.js`, 不改配置, 不改数据结构.

### 4. 回滚

- 两处改动都是纯前端且独立: 撤销 CSS 追加行与两个函数里的 `spKillSelection()` 调用即可恢复原行为. 不涉及持久化状态或迁移.

## 五. 验证步骤 (实施后)

1. 启动本地服务, 桌面 Chrome 打开 `http://127.0.0.1:8787/settings`, 进 [管理员与远程访问], 打开管理审计面板.
2. 点 [全屏 文本区], 在顶栏 "管理审计" 文字上按住左键, 向左水平拖到浏览器窗口外侧, 松开, 点 [退出全屏].
3. 断言: 退出后页面没有残留选区 `window.getSelection().rangeCount === 0` (或 `toString()` 为空), 权限清单文字不再变蓝; 连续放大/退出多次结果一致.
4. 进入全屏后, 在标题和顶栏空白/按钮之间拖动也不应产生选区.
5. 运行日志按相同步骤验证 (进 [运行日志] -> [全屏 文本区] -> 拖 "运行日志" 标题出窗口 -> 松开 -> [退出全屏]), 同样无残留选区.
6. 回归: 日志/审计正文 `.sp-log` 仍能用鼠标正常拖选文字并按现有 [复制全部] / 复制行为使用; 全屏进出后内容, 滚动位置, 工具条按钮可用性不变.
7. 现有浏览器套件回归: 定向运行 `node test/runall.mjs --iso --only=sbdeskfull,sbrepaint,setcheck,e2e,admui,guardback,widecheck` (admui 无局域网地址时自行跳过), 收尾跑 `node test/runall.mjs --iso` (不要无参跑默认 8787 整组). 原列的 `test/sboverlay*.mjs` 是移动端滚动条探针 (`sboverlay.mjs` 需真机 adb/CDP, `sboverlayphone.mjs` 默认连 8787), 未注册进 runall 且与本缺陷无关, 不作为回归项 (见第七节). 另跑 `node test/fwlint.mjs`, `node test/bomlint.mjs`; 注释与文档改动跑 `node test/runall.mjs --only=doc`.

## 六. 实施注意与纪律

- 只改项目源码, 用户已授权本地提交, 但本次计划**暂不动手**, 等用户明确指令.
- 提交只用显式路径 `git add -- public/app.css public/index.html`, 不 `git add -A`.
- 参考行号属于易漂移断言, 实施时以符号名 (spFsBar / spAuditFullscreen / spLogFullscreen / spKillSelection / .lg-bar) 现场核对.
- 写代码注释按项目约定 ASCII 标点, 不写全角.
- 改动前先看 `git status` / `git diff`, 不覆盖别的会话改动.

## 七. 审核与实施方案规划 (2026-12-17; 仅审核, 项目未改动)

### 1. 审核结论

- 定案成立, 可实施. 实际产品代码改动量为 2 个文件, 3 个编辑点: CSS 一处规则追加属性; JS 两个全屏开关函数各加一行 `spKillSelection();`. 其余篇幅是根因证据, 影响边界与验证方法. 计划标题看起来条目多, 但各项不是并列的 10 个功能, 只是同一次缺陷的两层原因及其验证.
- 审核依据: 本次只读 `git status` (工作区干净, HEAD `daac63a`), `git ls-files --eol`, 以及当前 `public/app.css`, `public/index.html`, `public/sp-util.js` 与 `test/` 的相关代码; 未启动服务, 未运行测试, 未改项目文件. 下方核对结论均为 `[读码]`.
- 行尾基线 (`git ls-files --eol`, `[实测]`): `public/app.css` 为 LF, `public/index.html` 为 CRLF. 实施时必须保持各自行尾, 不得把 index.html 整体转成 LF.

### 2. 逐项核对 (行号为审核当日, 实施时按符号名复核)

| 计划断言 | 核对结果 |
|---|---|
| `.lg-bar` / `.lg-bar h2` 没有 `user-select` | 属实. `public/app.css` 约 4136-4139 行只含布局, 字体, 颜色, `white-space`; 全文件 `user-select` 命中行中无 `.lg-bar`. 对照 `.acc > .hd` (约 3376 行) 确有 `user-select:none`. |
| 顶栏由 `spFsBar(o)` 生成, 日志与审计共用 | 属实. `public/sp-util.js` 约 138-168 行, 根节点为 `<div class="lg-bar">`; `.lg-menu` 位于 `.lg-bar` 闭合之后, 是兄弟节点, 不继承容器禁选. |
| `spAuditFullscreen` / `spLogFullscreen` 重画前未清选区 | 属实. `public/index.html` 约 17881-17901 行与约 19991-20014 行, 早退之后即改状态并调 `spRenderAudit()` / `spRenderLog()`, 无 `spKillSelection()` 调用. `spKillSelection()` 定义在约 12865-12870 行. |
| 清理不能放进通用重画函数 | 属实. `spRenderLog` 接在 `SyncWiring.render.log`; `spRenderAudit` 由 `spRenderAdmin` 调用 (后者接在 `SyncWiring.render.admin`), 两者还分别被切来源, 保存配置, 分区切换等路径调用. 放入通用函数会清掉用户在正文拖选复制到一半的选区. |
| 全部入口都被两个开关函数覆盖 | 属实. 常规档按钮 `au-big` / `lg-big` (约 18243 / 20039 行), Esc (约 20255-20256 行), 返回键 popstate (约 6764-6765 行) 都调用开关函数. 刷新驻留 (约 8523-8533 行) 直接读 sessionStorage 赋状态后首次绘制, 此时没有旧选区, 不构成漏点. |
| 只改 CSS 与 index.html, 不改 `sp-util.js` | 属实且更稳妥. `spFsBar` 的 HTML 输出不变, 因而不影响 `sputilcheck` 的输出基线; 无新增函数, `parts.json` 与 `partlint` 不受影响; `setcheck` 对 `app.css` 的字面断言未涉及 `.lg-bar`. |
| `.lg-bar` 加禁选不影响正文 | 属实. 正文 `.sp-prebox > pre.sp-log` 是 `.lg-bar` 的兄弟节点, 不继承; `.sp-log` 规则 (约 4008-4017 行) 没有禁选声明, 正文仍可拖选复制. 顶栏内只有标题, 来源标签和按钮文字, 均在 `button` / `span` 中, `user-select` 不影响点击, 键盘聚焦与布局. |

### 3. 审核发现的问题与处理

1. 第 5 节第 7 步原先把 `test/sboverlay*.mjs` 列为回归项, 有误. `sboverlay.mjs` 是移动端 vs 桌面滚动条对照探针 (需真机 adb/CDP), `sboverlayphone.mjs` 是手机段滚动条验证且默认连 8787, 两者都未注册进 `test/runall.mjs` 的 SUITES, 与本次选区缺陷无关. 已改写为实际相关且已注册的套件: `sbdeskfull`, `sbrepaint`, `setcheck`, `e2e`, `admui`, `guardback`, `widecheck`, 外加全量 `--iso` 与 `fwlint` / `bomlint` / doc 组.
2. 原计划只有手工验证步骤, 缺少可重复的自动化回归断言. 建议在实施时补一条浏览器断言 (先红后绿, 见下节步骤 1): 在 `.lg-bar h2` 上程序化建立 Range 选区, 触发进入与退出全屏, 断言 `getSelection().rangeCount === 0`; 并断言 `getComputedStyle(bar).userSelect === 'none'`. 是否固化进现有 `sbdeskfull.mjs` 或新建独立探针, 实施时决定, 倾向固化以防回归.
3. 根因 2 的原文表述是 "退出全屏重画 DOM 时没有清除选区". 进入全屏同样做 `innerHTML` 重画, 同型风险存在; 修复点放在开关函数的早退之后, 已同时覆盖进入与退出, 验证步骤 4 已覆盖进入方向, 方案本身无需改动, 仅在此明确.
4. `spKillSelection()` 只清 `window.getSelection()` 的 Range; 输入框内部选区不在本次范围, 本缺陷也不涉及输入框. 方案无需扩大.

### 4. 实施顺序与步骤 (共 6 步, 其中 3 个代码编辑点)

原则: 先补可失败的回归断言, 再做最小且独立的 CSS 修复, 再做 JS 修复, 最后分层回归与收尾. 每步都可单独验收与回滚; 本规划不执行, 等用户明确指令.

- 步骤 0 准备 (只读)
  - `git status --short` 确认无其它会话未提交改动; 记录 HEAD.
  - 按符号名现场核对 `.lg-bar`, `spFsBar`, `spKillSelection`, `spAuditFullscreen`, `spLogFullscreen`, `spRenderLog`, `spRenderAudit`.
  - 产出: 干净基线记录.
- 步骤 1 补回归断言 (先红)
  - 新增浏览器断言: 在标题上建立选区 -> 进入/退出全屏 -> 断言 `rangeCount === 0`; 断言 `.lg-bar` 的 computed `userSelect === 'none'`; 覆盖管理审计与运行日志两个分区.
  - 在未改代码时运行, 预期失败, 保留失败输出作为复现证据 `[实测]`.
  - 说明: headless 无法完全复刻 "拖出浏览器窗口" 的人手动作, 真实桌面 Chrome 的手工步骤 (原第五节 1-6) 仍需做一次.
- 步骤 2 CSS 修复 (编辑点 1/3)
  - `public/app.css` 的 `.lg-bar` 规则块追加 `user-select:none;-webkit-user-select:none`; 不动 `.lg-bar` 其它属性.
  - 验证: 重跑断言, CSS 相关项转绿, JS 相关项仍红; `node test/fwlint.mjs` 通过.
  - 回滚: 删除追加的两个属性.
- 步骤 3 JS 修复 (编辑点 2/3, 3/3)
  - `spAuditFullscreen` 与 `spLogFullscreen` 各自在 `if (SP.xxx.big === want) return;` 之后, 改 `SP.xxx.big` 之前调用 `spKillSelection();`; 其它位置不加.
  - 验证: 断言全绿; 桌面 Chrome 按原步骤手工复验两个分区; 正文 `.sp-log` 仍可拖选复制.
  - 回滚: 删除两行调用.
- 步骤 4 定向回归
  - `node test/runall.mjs --iso --only=sbdeskfull,sbrepaint,setcheck,e2e,admui,guardback,widecheck` (admui 无局域网地址时自行跳过).
  - `node test/fwlint.mjs`, `node test/bomlint.mjs`; 有注释/文档改动时再跑 `node test/runall.mjs --only=doc` (等价 `npm run check:doc`).
  - 复核 `git ls-files --eol -- public/index.html public/app.css`: index.html 仍为 CRLF, app.css 仍为 LF, 无 BOM.
- 步骤 5 收尾 (仅在用户指示实施后执行)
  - `node test/runall.mjs --iso` 全量隔离回归, 记录 SUMMARY.
  - 按项目约定落盘任务包 `docs/work/<TASK_ID>/` (brief, status, report 与验收记录); 是否需要 `docs/decisions/` 或 CHANGELOG 条目按当时项目规则决定.
  - 仅在用户明确要求提交时执行 `git add -- public/app.css public/index.html <新增测试或文档路径>`, 不使用 `git add -A`.

### 5. 工作量, 风险与回滚

- 产品代码: 约 3 行 (CSS 一行内追加两个属性, JS 两行调用, 注释按需). 主要工作量在补断言与回归验证, 不在代码本身.
- 风险 1: 把清理调用误放进 `spRenderAudit` / `spRenderLog` 会破坏正文拖选复制. 已由设计禁止, 验收包含 "轮询/保存重画时正文选区不被清" 与 "正文可正常拖选复制".
- 风险 2: 只做 CSS 不做 JS 属于半修: 标题拖不出选区后用户报告的原步骤不再触发, 但正文选区在切换全屏重画时仍可能重挂. 两处必须一起完成, 回归同时覆盖两个方向.
- 风险 3: index.html 为 CRLF, 编辑工具若改写行尾会造成整文件 diff. 实施后必须核对 EOL 与 `git diff --stat`.
- 风险 4: 行号易漂移, 实施定位一律用符号名; 测试套件 id 以 `test/runall.mjs` 的 SUITES 为准.
- 回滚: 撤销 CSS 追加行与两个函数中的调用即可, 无持久化状态, 无迁移, 无服务端改动.

## 八. 实施与验收记录 (T-20261217-02, 2026-12-17)

- 结论: 已实施并验收通过. 项目事实源为 `docs/work/T-20261217-02/` 下的 `plan.md`, `brief.md`, `status.md`, `report.md`, `verdict.md`, `manager-close.md`.
- 产品改动: `public/app.css` 的 `.lg-bar` 规则追加 `user-select:none;-webkit-user-select:none`; `public/index.html` 的 `spAuditFullscreen` 与 `spLogFullscreen` 在早退判断后, 改状态与重画前各调用一次现有 `spKillSelection()`. 未改 `spRenderLog` / `spRenderAudit`, 未改服务端与配置. `[实测]`
- 回归断言: 固化在 `test/sbdeskfull.mjs`, 覆盖日志与审计两分区的进入/退出清选区, 顶栏禁选, 标题上真实鼠标拖动, 正文真实鼠标拖动, 通用重画函数不含 `spKillSelection`. 改前实测合计失败 8 处 (每分区 4 处); 改后 0 失败. 退出种子选区由标题改为正文: 顶栏禁选后程序化 h2 Range 的 `toString()` 为空, 属夹具调整, 产品行为本身为 `rangeCount=0`. `[实测]`
- 定向回归: 12 套件首轮 11/12, 唯一失败为 `syncaliascheck` 钉住 `index.html` CRLF 21612 行; 新增 4 行后同步断言为 21616, 单独复跑 58 通过 / 0 失败. 其余 11 项通过, 含 setcheck 658/0, guardback 59/0, widecheck 52/0, admui 188/0, sbdeskfull, sbrepaint 5/0, e2e 31/0, dpcheck 109/0, sputilcheck 292/0 等. `[实测]`
- 独立验收: 子代理 verifier 复核并独立复跑 fwlint, bomlint, doc 组与 `--iso --only=sbdeskfull,syncaliascheck` 2/2 通过, 结论 `[PASS] 接受`. `[实测]`
- 全量隔离回归: `node test/runall.mjs --iso --timeout=600000` 于 2026-12-17 07:44:56 起, SUMMARY 55/55 通过, 总耗时 15m53s, exit 0; 临时目录自动删除. `[实测]`
- 行尾与计数: `public/index.html` CRLF 21616 / 裸 LF 0 / 无 BOM / 顶层函数 658 / 8 轮 / `spEsc(` 169 处; `public/app.css` LF 4801 / 无 BOM. 结案时 `fwlint` 496 文件零全角, `bomlint` 484 文件无 BOM, doc 组 6/6. `[实测]`
- 附带清理: `docs/work/T-20261217-01/manager-close.md` 基线自带 UTF-8 BOM, 验证 `bomlint` 时发现并仅去 BOM, 内容未改. `[实测]`
- 提交归档: 甲方 2026-12-17 指示提交并归档, 主提交 `b0dd3de` (本地 main, 仓库无 remote 未 push), 任务包 `brief` / `status` / `report` / `verdict` / `manager-close` 五个文件随主提交入库. `[实测]`
- 未做: 未执行 `git push` (无 remote). headless 无法完全复刻物理指针拖出浏览器窗口, 两层修法均有自动化判别, 可选在桌面 Chrome 按第五节原步骤人工复验. `[实测]` / `[推断]`
- 计划迁移入库: 甲方 2026-12-17 指示将本计划迁移入库; 全文归档为 `docs/work/T-20261217-02/plan.md`, 仅做 ASCII 标点归一与存档信息更新, 计划口径与实施结论未改; 归档提交 `edba11c`. `[实测]`
