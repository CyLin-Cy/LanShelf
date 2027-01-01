# T-20270101-03: 左侧设置分区导航告警符号

任务编号: T-20270101-03
基线提交: 16f7321
上级来源: 用户 2027-01-01 授权统筹两份定案计划; `C:\Users\CyLin\Desktop\1.1\整改方案-左侧分区告警符号.md`

## 目标

按桌面定案计划为设置页左侧 `folders` / `users` 导航告警项增加图标右上角纯 U+26A0 符号和读屏文本, 并保持告警浅底, 选中态与既有告警逻辑.

1. `public/index.html`: 仅 `#spNav` 的 `folders` 与 `users` 两个按钮, 在 `.nvt` 之后追加 `.nvw` (`aria-hidden="true"`, 文本为 U+26A0 无 VS16) 与 `.nvw-sr` (文本 `配置异常`); 不包装标题行, 不改标题结构.
2. `public/app.css`:
   - `.sp-nav button` 补 `position:relative`.
   - `.nvw,.nvw-sr` 默认不显示; 仅 `.sp-nav button.nav-warn` 下显示.
   - 桌面 `.nvw`: 绝对定位 `left:31px; top:1px`, 15x15, 13px 字形, `line-height:1`, 字重 400, 色 `var(--warn-fg)`, `z-index:2`; 无圆圈, 无底色, 无描边, 无阴影; `pointer-events` 不得妨碍按钮点击可另行核对.
   - `<=560px`: `left:21px; top:0`, 14x14, 12px 字形.
   - 当前告警项瓦片保持 `background:var(--warn-bg); color:var(--warn)`, 替换原实心 `--warn` + 白图标; 非告警当前项仍为蓝色实心瓦片.
   - `.nvw-sr` 仅在告警态进入无障碍树; 可复用现有 `.sr-only` 样式, 但须同时满足默认隐藏与告警态可读.
   - 不改 `spWarnSync` 判定与调用时机; 不改后端或 `/api/config`.
3. 补齐真实浏览器测试:
   - 状态: 两侧损坏时两枚符号可见且 x 一致; 仅一侧损坏只显示对应符号; 健康时隐藏; 当前分区为损坏项时仍可见; 暂不提示/不再提示后仍可见; 修复后隐藏; 远程管理员与普通用户不可见.
   - 样式: 浅/深主题下符号计算色等于 `--warn-fg`, 无背景/边框/圆角/阴影; 当前告警项瓦片为 `--warn-bg` + `--warn`, 非告警当前项仍是蓝色实心; `.nvw` 的 `aria-hidden="true"`; `.nvw-sr` 文本为 `配置异常`.
   - 几何: 1278, 930, 560, 361, 320 宽度下导航无横向溢出, 标题可读; 桌面 15x15 / 13px, 窄屏 14x14 / 12px, 位置相对瓦片右上角; 当前态与告警态叠加正常.
   - 无障碍: 告警态读屏可访问名称包含 `配置异常`, 健康态不含; 不改变其它导航项.
   - 可扩展 `test/configwarn.mjs` / `test/configwarnplus.mjs`, 并新建必要时专用几何或无障碍套件; 新增套件须登记到 `test/runall.mjs` 与 `test/README.md`.
4. 同步 `docs/current/ARCHITECTURE.md` 的配置类告警条目.
5. 写 `docs/work/T-20270101-03/report.md`, 记录改动, 命令, 实际结果与未解决事项.

## 允许修改的文件

- `public/app.css`
- `public/index.html`
- `test/configwarn.mjs`
- `test/configwarnplus.mjs`
- 新增的告警导航专用测试文件, 以及登记所需的 `test/runall.mjs` 与 `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20270101-03/report.md`

## 只读范围

- `C:\Users\CyLin\Desktop\1.1\` 下全部计划, 样板与截图; 保持原样.
- 其余源码, 测试与文档.

## 明确排除的事项

- 不采用已弃用的桌面行尾槽, 贴标题行方案, 圆圈, 光环, 圆形底, 彩色 emoji 或动画.
- 不改 `spWarnSync` 判定, 不改后端, 不改主页 `#cfgWarn` 或 N3 行为.
- 不改按钮可读名称的原有标题与副标题; 不用 `aria-label` 覆盖按钮名, 不用 `title` 作为唯一说明.
- 不改桌面原件, 不执行 `git commit` / `git push`.

## 已知候选事实

- `[读码]` 基线 `public/index.html` 的 folders/users 按钮仅有 `.nvi` 与 `.nvt`; 当前没有 `.nvw`.
- `[读码]` 基线 `public/app.css` 有 `.sp-nav button.nav-warn[aria-current="true"] .nvi{background:var(--warn);color:#fff}` 与通用 `.sr-only`.
- `[读码]` `spWarnSync` 已维护 `.nav-warn`; 本任务只从其派生显示, 不新增独立状态.
- `[实测]` 2027-01-01 基线 `node test/configwarn.mjs`: 113 通过 / 0 失败.

## 管理者决策 2027-01-01 07:04 (实施中发现断点差异)

- `[读码]` 实际窄导航面板在 `@media (max-width:800px), (pointer:coarse) and (max-width:929px), (hover:none) and (max-width:720px)` 生效, 使用 20px 瓦片并隐藏 `.nvd`; 不是只在 `<=560px` 生效.
- 定案的核心要求是角标位于图标右上角且窄屏无溢出. 若 561-800px 或粗指针 900px 仍用桌面 15px / left:31px 规格, 角标会离开 20px 瓦片, 违反核心要求.
- 批准处置: 在上述既有窄导航媒体块内追加与 `<=560px` 同值的窄规格 `.nvw{left:21px;top:0;width:14px;height:14px;font-size:12px}`; 定案要求的独立 `<=560px` 规则保留. 不新增 JS 状态, 不改后端.
- 测试追加: 700px 桌面窗口与 900px 触控 / 移动模拟各覆盖一次, 断言采用窄规格, 位于 20px 瓦片右上角且无溢出; 既定 1278/930/560/361/320 验收不变.
- 此决策是对实际断点的适配, 不改变外观定案; 实施报告须记录.

## 验收标准

1. 两侧损坏时 `folders` 与 `users` 的 U+26A0 符号均可见且 x 一致; 仅一侧损坏只显示对应项; 健康时都隐藏.
2. 当前分区为损坏项时瓦片为浅琥珀底 + 琥珀图标, 符号清晰; 选中态仍由蓝色胶囊底, 边框与加粗标题表示; 非告警当前项仍为蓝色实心.
3. 告警色, 分区标题告警色与内联告警条不变; 关闭告警条后符号仍显示; 修复后符号随告警消失.
4. 远程管理员与普通用户不显示告警色与符号.
5. 桌面 1278/930 与窄屏 560/361/320 的几何断言通过; 361/320 无横向溢出, 标题未被符号遮挡或截断到不可读.
6. 浅/深主题下符号颜色等于当前 `--warn-fg`, 无背景/边框/圆角/阴影; 读屏告警态名称含 `配置异常`.
7. 既有告警套件, 相关文档检查与 `npm run check` 通过.

## 检查命令

- `node test/configwarn.mjs`
- `node test/configwarnplus.mjs`
- 新增或扩展的几何/无障碍测试
- `npm run check:doc`
- `node test/runall.mjs --iso --only=settings`
- `npm run check`

## 证据要求

- 每项结论标注 `[实测]`, `[读码]` 或 `[推断]`.
- 报告须包含实际命令与结果, 各宽度下的符号盒/瓦片/标题几何数据, 无障碍树证据与改动文件清单.
- 发现冲突先记录证据, 不按旧摘要直接修改.
