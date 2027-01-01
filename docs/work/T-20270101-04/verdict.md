[PASS] 接受

# T-20270101-04 独立验收结论

任务编号: T-20270101-04
复核时间: 2027-01-01 07:22 - 07:55 (+08:00)
基线提交: 16f73210c1d477ff40a6dd40ca5605340a7cef6d (16f7321)
复核者: verifier (未参与实施)
结论: [PASS] 接受
复核方式: 只读当前源码, 测试, 桌面定案计划与实施报告, 独立重跑全部检查命令并记录实际输出; 不依赖父会话摘要.

## 1. 范围核对 [实测]

### 1.1 git diff --stat (复核开始与结束时一致)

| 文件 | 增 | 删 | 归属 |
| --- | --- | --- | --- |
| docs/current/ARCHITECTURE.md | 1 | 1 | T-20270101-02 / 03 契约同步 |
| public/app.css | 25 | 6 | T-20270101-02 / 03 产品改动 |
| public/index.html | 4 | 2 | T-20270101-02 / 03 产品改动 |
| test/README.md | 2 | 0 | 套件登记 |
| test/configwarn.mjs | 56 | 12 | 断言更新与扩展 |
| test/configwarnplus.mjs | 28 | 9 | 符号隐藏断言扩展 |
| test/runall.mjs | 11 | 2 | 套件登记 |

共 7 个已跟踪文件修改, 127 插入 / 32 删除. 未跟踪新增: `test/warnbtnstyle.mjs`, `test/warnnav.mjs`, `docs/work/T-20270101-02/`, `docs/work/T-20270101-03/`, `docs/work/T-20270101-04/`. 均落在两份实施 brief 与本验收 brief 允许的写范围内. 没有产品, 测试或文档越界改动.

### 1.2 public/index.html 仅两类改动 [读码 + 实测]

`git diff -U0 -- public/index.html` 只有 4 个 hunk, 合计 +4 / -2:

1. `#spNav` 的 `folders` 与 `users` 两个按钮在 `.nvt` 之后各追加一行 `<span class="nvw" aria-hidden="true">U+26A0</span><span class="nvw-sr">配置异常</span>` (2 行新增).
2. `spWarnBar` 模板两颗按钮各删除 `title` 属性: `title="问题修复前不再提示"` 与 `title="只隐藏本次, 下次进入仍会出现"` 被删去, 余下属性, 文案, 顺序, `data-warn-dismiss`, `data-warn-id`, `ghost` 类不变 (2 行替换).

没有其它 hunk. 字节核对: 26314 行 CRLF, 裸 LF 0, 无 BOM. 旧 title 两条文案已不在产品与测试源码中 (`git grep` 在排除任务文档/历史资料后 0 命中); `spWarnBar` 是这两颗按钮的唯一生成点, 其余 `.title =` 赋值均属于别的控件, 不会为这两颗按钮补出 title.

### 1.3 public/app.css 改动均在计划内 [读码]

- `:root` 新增 `--warn-line:rgba(255,176,32,.55)`; `html[data-theme="light"]` 新增 `--warn-line:rgba(178,106,0,.55)`.
- `.wbtn` 边框 `var(--warn-line)`, 文字 `var(--fg)`, 背景保持 `rgba(255,255,255,.04)`; `.wbtn:hover` 文字 `var(--fg)` / 边框 `var(--warn)`; `.wbtn.ghost` 透明底 / 透明边 / `var(--fg)`; `.wbtn.ghost:hover` 底 `var(--warn-bg)` / 边 `var(--warn-bd)` / 字 `var(--fg)`. `.wbtn:focus-visible` 与 `<=560px` 尺寸规则未改. 未新增 `--warn-btn` / `--warn-btn-hover`.
- `.sp-nav button` 补 `position:relative`; `.nvw,.nvw-sr{display:none}` 默认隐藏; 仅 `.sp-nav button.nav-warn` 下显示; 桌面 `.nvw` left 31px / top 1px / 15x15 / 13px / line-height 1 / 字重 400 / `--warn-fg` / z-index 2; `.nvw-sr` 1px 裁切; 独立 `<=560px` 规则 left 21px / top 0 / 14x14 / 12px.
- 窄规格按管理者决策 2027-01-01 07:04 追加在既有窄导航媒体块内 (同值): left 21px / top 0 / 14x14 / 12px.
- 当前告警项瓦片改为 `background:var(--warn-bg); color:var(--warn)`; 非告警当前项蓝色实心规则未动.
- 未改 `spWarnSync` 判定或调用时机, 未改后端 / `/api/config`, 未新增 JS 状态.

### 1.4 桌面原件未改 [实测时间戳 + 推断]

`C:\Users\CyLin\Desktop\1.1\` 下 13 个文件 (2 份计划, 2 份样板 HTML, 9 张样板/预览截图) 的 LastWriteTime 为 2027-01-01 06:31:06 至 06:33:09, 早于 T-20270101-02 brief (06:41), T-20270101-03 brief (07:03) 与两份实施报告的落盘时间. 复核过程只读取这些文件, 未写入. 桌面目录不受 git 跟踪, 内容一致性依据时间戳未变判断.

## 2. 管理决策 (窄规格绑定既有窄导航媒体条件) 复核

- [读码] `public/app.css` 的窄导航面板条件为 `@media (max-width:800px), (pointer:coarse) and (max-width:929px), (hover:none) and (max-width:720px)`. 该块内 `.sp-nav button` 使用 20px 瓦片, `.nvd` 隐藏, 并非只在 `<=560px` 生效. 定案原文只写了桌面 (15px / left 31px) 与 `<=560px` (14px / left 21px) 两档.
- [推断 + 实测] 若 561-800px 桌面窗口或粗指针 900px 仍套桌面规格, 15px 槽 / left 31px 会落到 20px 瓦片右侧的标题列上, 违反定案核心要求"角标位于图标右上角且不压标题". 管理者在 T-20270101-03 brief 07:04 明确批准在既有媒体块内追加同值窄规格, 并保留独立 `<=560px` 规则.
- [实测] 实施结果: 700px 桌面窗口走 `max-width:800px` 分支, 900px 触控模拟走 `pointer:coarse` 分支, 两者均为 20px 瓦片 + 14x14 / 12px 角标, left 21px / top 0, 相对瓦片偏移 (15, -6), 标题完整, 无横向溢出; 1278 / 930 仍为 32px 瓦片 + 15x15 / 13px; 560 / 361 / 320 为 20px 瓦片 + 14x14 / 12px.

结论: 该决策由管理者在任务包中书面批准, 只作用于既有断点的样式值, 不改 JS 状态, 不改后端, 不改变外观定案, 且保留定案要求的独立 `<=560px` 规则. 处置合理, 验收接受. [读码 + 实测]

## 3. 验收项逐条

### 3.1 告警条按钮 (T-20270101-02, 对应桌面计划 `整改方案-告警条按钮.md`)

以下除注明外均为 `[实测]` (本轮重跑 `test/warnbtnstyle.mjs` 164 通过 / 0 失败, `test/configwarn.mjs` 121 通过 / 0 失败):

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 主题 token | light `--fg #1b2430`, `--warn-line rgba(178,106,0,.55)`; dark `--fg #e6ebf2`, `--warn-line rgba(255,176,32,.55)`; `--warn-btn` / `--warn-btn-hover` 为空 | warnbtnstyle 四组用例读取 `getComputedStyle` token 与 `getPropertyValue`; cssvar 8/0 |
| `.wbtn` / `.wbtn.ghost` 静态文字色 | 两主题 x 1280 / 361 均等于当前 `--fg` (light `rgb(27,36,48)`, dark `rgb(230,235,242)`) | warnbtnstyle 3.1-3.4 |
| `.wbtn` 边框 / 背景 | 边框 `--warn-line` 1px solid, 背景 `rgba(255,255,255,0.04)` | warnbtnstyle 3.1-3.4 |
| ghost 基线 | 背景与边框透明, 文字 `--fg` | warnbtnstyle 3.1-3.4 |
| hover (真实指针) | ghost: 底 `--warn-bg`, 边 `--warn-bd`, 字 `--fg`; once: 边 `--warn`, 字 `--fg`, 底不变; 移开指针恢复基线; hover 几何不变 | `Input.dispatchMouseEvent` mouseMoved 后读 `:hover` 与计算样式, 四组用例 |
| focus-visible (真实键盘) | Tab 先到左侧 ghost 再到右侧 once; `:focus` 与 `:focus-visible` 均 true; outline 2px solid `--acc`, offset 2px; 聚焦不改变文字/边框/背景 | `Input.dispatchKeyEvent` rawKeyDown/keyUp Tab, 四组用例 |
| 尺寸 / 圆角 / 字号 / 字重 | 1280: 70x32; 361: 78x36; 圆角 8px, 字号 12px, 字重 400; padding 10px / 14px, min-height 32px / 36px | warnbtnstyle 四组用例 |
| 顺序 / 文案 | 左 ghost `不再提示`, 右 `暂不提示`, 同一行; `data-warn-dismiss` forever / once; `data-warn-id` folders-broken; `role="group"` + `aria-label="告警操作"` | warnbtnstyle 第 2 节; configwarn |
| title 移除 | 两颗按钮 `hasAttribute('title') === false`, `getAttribute('title') === null`, `.title === ''`; 焦点后仍无 title | warnbtnstyle 四组用例 |
| 告警条桌面高度 | 50px; 圆角 9px; padding 8/10/8/12 不变 | warnbtnstyle desktop 两组 |
| 窄屏 361 换行 | `flex-wrap: wrap`; 动作行在正文行下方; 右对齐 (computed 值 `flow-end` / `end` 等等价) | warnbtnstyle 361 两组 |
| 关闭语义不变 | once 仅本次隐藏, 不写 localStorage, 重进复发; forever 写 `fb-sp-warn-dismiss-v1`, 重进与刷新仍隐藏; 修复后清除 | configwarn 121/0 (folders 与 users 两路) |
| warnings / 其它逻辑未动 | `spWarnBar` 之外无 JS diff; `/api/config` 行为由 configwarn / configwarnplus 回归 | git diff; configwarn 121/0; configwarnplus 83/0 |

原生 title 工具提示由浏览器/系统绘制, headless 无法截图验证其不出现; 按定案以 DOM 层证据为准 (属性不存在, 旧文案已从源码移除, 无其它赋值来源). 列为残余风险, 非缺陷.

### 3.2 左侧设置分区导航告警符号 (T-20270101-03, 对应桌面计划 `整改方案-左侧分区告警符号.md`)

以下除注明外均为 `[实测]` (本轮重跑 `test/warnnav.mjs` 309 通过 / 0 失败, configwarn 121/0, configwarnplus 83/0, warnbtnstyle 164/0):

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| DOM | 仅 folders / users 按钮在 `.nvt` 后带 `.nvw` + `.nvw-sr`; 其余 9 项无该类名; 11 个标题文案不变; 不包装标题行 | warnnav 第 2 节与静态计数; 源码 diff |
| 符号文本 / 无障碍 | `.nvw` 文本为单个 U+26A0 (code point 9888), 无 VS16; `aria-hidden="true"`; `.nvw-sr` 文本 `配置异常`, 无 aria-hidden | warnnav 第 2, 4 节 |
| 默认隐藏 / 派生显隐 | 无 `.nav-warn` 时 `.nvw` 与 `.nvw-sr` 计算 `display:none`; 仅 `.sp-nav button.nav-warn` 下显示; 无独立状态 | warnnav 第 2, 3, 5, 6 节; configwarn |
| 桌面规格 | 1278 / 930: 符号盒 15x15, 字号 13px, line-height 1, 字重 400, `left 31px` / `top 1px`, absolute, z-index 2, pointer-events auto; 两枚同 x; 不进入标题列 | warnnav 第 3 节 |
| 窄屏规格 | 700 (细指针) / 900 (触控粗指针) / 560 / 361 / 320: 14x14, 12px; `left 21px` / `top 0`; 瓦片 20x20; 相对偏移 (15, -6) | warnnav 第 3 节 |
| 颜色 | light `rgb(138,82,0)` (= `--warn-fg`), dark `rgb(255,212,137)` | warnnav 第 3 节 |
| 无圆圈 / 底 / 边 / 阴影 | 背景透明, border 0px none, radius 0px, box-shadow none, text-shadow none | warnnav 第 3 节 |
| 当前告警项瓦片 | `--warn-bg` 浅底 + `--warn` 图标; 行选中 `--acc-soft` 底 + `--acc-line` 边 + 加粗 `--fg` 标题 | warnnav 第 2, 3, 5 节 |
| 非告警当前项 | cue (健康当前) 与修复后的 users 均为蓝色实心 `--acc` 瓦片 + 白色图标 + 蓝色胶囊 + 加粗标题 | warnnav 第 4, 5 节 |
| 非当前告警项 | 瓦片 `--warn-bg` / `--warn`, 标题 `--warn-fg`; 健康非当前项保持 `--bg3` / `--fg2` | warnnav 第 2, 3 节 |
| 两侧损坏 | folders / users 符号均显示; 读屏文本均 `display:block`; 桌面两枚同 x | warnnav 第 2 节 |
| 仅一侧损坏 | 第二实例仅 folders.json 损坏: 仅 folders 符号显示; 修复 folders 后仅 users 显示; 修复 users 后均隐藏 (标记仍在 DOM) | warnnav 第 5, 6 节; configwarn |
| 关闭告警条后 | once / forever 隐藏告警条后符号仍显示; 刷新, 切分区, 重进仍显示; 修复后随 `.nav-warn` 消失 | configwarn 121/0 |
| 远程管理员 / 普通用户 | 模拟 remote admin 与 ordinary user: 无告警条, 无 `.sec-warn`, 无 `.nav-warn`, 符号与读屏文本均 `none`; 真实 LAN 远程管理员 (N1) 同样无符号; 健康只读实例 (N2) 两枚均 `none` | configwarn 121/0; configwarnplus 83/0 |
| 标题完整 / 溢出 | 1278 / 930 / 700 / 900 / 560 / 361: 标题完整 (clientW == scrollW); 320: 既有省略号 (49 / 55, 11px), 至少 4 字符可见; 所有宽度 `#spNav` scrollW == clientW, 文档 scrollW == innerW; `nvt.right` 到按钮内容右缘 <= 1px | warnnav 第 3 节 |
| 无障碍树 | CDP `Accessibility.getPartialAXTree`: 告警 folders / users 按钮名称分别为 `共享文件夹 路径 / 权限 配置异常`, `用户与账号 登录 / 会话 配置异常`; 不含 U+26A0; 健康 cue 不含 `配置异常`; 全树 role=button 含 `配置异常` 恰 2 个, StaticText `配置异常` 恰 2 个; 单侧 / 修复后相应为 1 / 0 | warnnav 第 4, 5, 6 节 |
| 指针不阻挡 | 真实 CDP 鼠标点击 users 符号中心后切到 users 分区 | warnnav 第 4 节 |
| 其它导航项 | 仅 folders / users 带 `.nvw`; 11 个标题逐字未变 | warnnav 第 2, 3 节 |

窄屏与桌面几何数据 (light / dark 数值一致, 两主题各跑一次):

| 宽度 / 环境 | `#spNav` display / clientW:scrollW | 符号盒 / 字号 | 瓦片 | 符号相对瓦片 (dx, dy) | folders / users 标题 clientW:scrollW | 文档 scrollW:innerW |
| --- | --- | --- | --- | --- | --- | --- |
| 1278 | block / 240:240 | 15x15 / 13px | 32x32 | 22, -7.83 | 153:153 / 153:153 | 1278:1278 |
| 930 | block / 240:240 | 15x15 / 13px | 32x32 | 22, -7.83 | 153:153 / 153:153 | 930:930 |
| 700 (细指针) | grid / 674:674 | 14x14 / 12px | 20x20 | 15, -6 | 176:176 / 176:176 | 700:700 |
| 900 (触控) | grid / 874:874 | 14x14 / 12px | 20x20 | 15, -6 | 243:243 / 243:243 | 900:900 |
| 560 | grid / 534:534 | 14x14 / 12px | 20x20 | 15, -6 | 129:129 / 129:129 | 560:560 |
| 361 | grid / 335:335 | 14x14 / 12px | 20x20 | 15, -6 | 63:63 / 63:63 | 361:361 |
| 320 | grid / 294:294 | 14x14 / 12px | 20x20 | 15, -6 | 49:55 / 49:55 | 320:320 |

### 3.3 测试真实性与断言强度

- [读码] `test/warnbtnstyle.mjs` (568 行) 与 `test/warnnav.mjs` (非空 735 行; 含 33 个空行共 768 物理行) 均为自起隔离实例 + headless Chrome + CDP: 真实 `Input.dispatchMouseEvent` / 键盘 Tab, `getComputedStyle` / `getBoundingClientRect`, CDP `Accessibility.getPartialAXTree` / `getFullAXTree`; 静态源码断言只作补充, 主判据在浏览器.
- [读码] `test/configwarn.mjs` 的改动仅把旧的 `title === 旧文案` 等值断言改为"无 title"断言 (定案要求), 保留文案, 顺序, 控件类, `ghost`, `data-warn-dismiss`, `data-warn-id`, 关闭/复发/修复与远程视角断言, 并新增导航符号断言 (113 -> 121 条). 未删除或放宽既有非 title 断言.
- [读码] `test/configwarnplus.mjs` 仅在 N1 / N2 / N4 追加 `.nvw` / `.nvw-sr` 隐藏断言 (82 -> 83 条), 未削弱既有断言.
- [实测] 两套件注册于 `test/runall.mjs` 的 `GROUPS.ui` 与 `GROUPS.settings` 及 `SUITES`; `test/README.md` 已登记; 本轮 settings 与 ui 两组的运行输出均实际执行了 `warnbtnstyle` 与 `warnnav`.

## 4. 实际执行命令与结果 [实测]

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node test/configwarn.mjs` | 121 通过 / 0 失败 | 0 |
| `node test/configwarnplus.mjs` | 83 通过 / 0 失败 | 0 |
| `node test/warnbtnstyle.mjs` | 164 通过 / 0 失败 | 0 |
| `node test/warnnav.mjs` | 309 通过 / 0 失败 | 0 |
| `npm run check:doc` | selected=6 passed=6 failed=0 skipped=0; 5.3s; commentlint 193 文件 0 违规; fwlint 1232 文件零全角 | 0 |
| `npm run check` | selected=10 passed=9 failed=1 skipped=0; 失败仅 bomlint (见第 5 节); 6.6s | 1 |
| `node test/runall.mjs --iso --only=settings` | selected=14 passed=14 failed=0 skipped=0; 8m30s | 0 |
| `node test/runall.mjs --iso --only=ui` | selected=33 passed=31 failed=1 skipped=1; 21m21s; 失败仅 bomlint; p1check 因无 LS_PASS 跳过 | 1 |
| `git diff --check` | 无输出 | 0 |
| `git status --short` | 见第 6 节最终状态 | 0 |

settings 组分项: setcheck 669/0, setovroot 123/0, dlgback 34/0, guardback 59/0, landscapecheck 33/0, logpoll 24/0, logboundcheck 19/0, logselectcheck 39/0, homecardprefs 252/0, configwarn 121/0, configwarnplus 83/0, warnbtnstyle 164/0, warnnav 309/0, commentlint 0 违规.

ui 组分项: setcheck 669/0, cuecheck 162/0, mobilecheck 46/0, widecheck 52/0, landscapecheck 33/0, logpoll 24/0, p1check 跳过, playerstage 239/0, playmodes 334/0, subtitlepos 77/0, bgpanel 137/0, gzipcheck 34/0, docacheck 36/0, tmodel 26/0, spgrid 44/0, ovgrid 99/0, cardmenustyle 39/0, imgplaceholder 207/0, homecardprefs 252/0, configwarn 121/0, configwarnplus 83/0, warnbtnstyle 164/0, warnnav 309/0, sbprobe2 12/0, sbdeskfull 通过 / 0 失败, sbrepaint 6/0, cssvar 8/0, themedark 16/0, e2e 34/0, sbrealtime 17/0, bomlint 失败, commentlint 0 违规, fwlint 1232 文件零全角.

运行日志:
- check:doc: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T23-23-07.log`
- check: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T23-23-14.log`
- settings: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T23-24-01.log`
- ui: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T23-32-58.log`

说明: settings 组与 ui 组内 `homecardprefs` 重写的截图是测试副产物 (见第 6 节), 已在每次运行后恢复, 不属于实现改动. ui 组因 bomlint 失败按 runall 设计保留了隔离临时目录 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-iso-XYDmqI`, 位于仓库外, 不含任务交付.

## 5. 外部 bomlint 失败核实 [实测]

`npm run check` 与 `--only=ui` 的唯一失败项都是 `bomlint`, 且日志只列出两个文件:

- `dist/LanShelf-1.12.0/tray-supervisor.ps1` (LastWriteTime 2026-12-30 15:56:20)
- `dist/LanShelf-1.12.0/tray.ps1` (LastWriteTime 2026-12-31 15:24:40)

`git check-ignore -v` 显示两者均由 `.gitignore:45:dist/` 忽略; `git ls-files` 对两者输出为空 (未跟踪); `git status --short -- dist` 无输出. 两文件时间戳早于本任务, 本次测试与复核未改动 `dist/`. 定案计划第 8 节已注明"外部 dist/ 的 bomlint 与本次无关". 除 bomlint 外, `npm run check` 的 9 支与 ui 组其余 31 支全部通过, 没有其它失败被掩盖.

`p1check` 在 ui 组为 `[skip] 没有 LS_PASS`, 按套件自身设计跳过 (退出 0), 不是失败.

## 6. 测试副作用与工作区范围核对 [实测]

本次 settings 组与 ui 组重写了下列仅因回归运行产生的已跟踪截图, 均不属于本任务交付. 复核开始时 `git status --short` 中这些路径全部干净. 运行后已用显式 `git checkout -- <路径>` (逐文件列出) 恢复到 16f7321 基线; 未恢复任何产品, 测试源码或任务文档.

- settings 组重写 5 张, 位于 `docs/work/T-20261224-02/shots/`: `03-initial-s.png`, `04-initial-m.png`, `16-more-off-context-menu.png`, `29-mobile-home-more-off.png`, `30-mobile-home-context-menu.png`. brief 的副作用条款只列了 4 张, 实际多出 `04-initial-m.png`; 根因是 `test/homecardprefs.mjs` 按条件写 `04-initial-m.png` / `05-initial-l.png`. 这是任务包对测试副作用清单的不完整, 不是产品缺陷, 也不影响测试正确性; 建议后续把 04 / 05 一并写入副作用条款.
- ui 组重写 17 张: `docs/work/T-20261224-01/shots/` 12 张 (`desktop-1278-grid-s-{dark,light}.png`, `desktop-1278-list-m-{dark,light}.png`, `desktop-2560-grid-m-{dark,light}.png`, `desktop-2560-list-l-{dark,light}.png`, `mobile-390-grid-m-{dark,light}.png`, `mobile-390-list-m-{dark,light}.png`); `docs/work/T-20261224-02/shots/` 5 张 (`04-initial-m.png`, `05-initial-l.png`, `16-more-off-context-menu.png`, `29-mobile-home-more-off.png`, `30-mobile-home-context-menu.png`). 按 lead 2027-01-01 扩大的副作用清理授权全部显式恢复.
- `test-manual/` 下的 cuecheck / themedark 产物为 gitignored, 不在已跟踪范围.

恢复后最终 `git status --short`:

```text
 M docs/current/ARCHITECTURE.md
 M public/app.css
 M public/index.html
 M test/README.md
 M test/configwarn.mjs
 M test/configwarnplus.mjs
 M test/runall.mjs
?? docs/work/T-20270101-02/
?? docs/work/T-20270101-03/
?? docs/work/T-20270101-04/
?? test/warnbtnstyle.mjs
?? test/warnnav.mjs
```

`git status --porcelain -- docs/work/T-20261224-01/shots docs/work/T-20261224-02/shots` 为空; `git diff --stat` 与复核开始时一致 (7 files, 127 insertions, 32 deletions). 验收者仅新增本文件 `docs/work/T-20270101-04/verdict.md`. 未执行 `git commit` / `git push`.

## 7. 未覆盖项与残余风险

1. 原生 title 工具提示: headless Chrome 无法验证 OS 级 tooltip 不出现; 已实测两颗按钮无 `title` 属性, 旧文案已从 `public/index.html` 移除, 源码中无其它为这两颗按钮设置 title 的路径. 与定案验收口径一致.
2. 320px 既有截断: folders / users 标题在 320px 下 clientW 49 / scrollW 55 (11px), 保持改造前省略号; 定案明确保留该既有行为, 测试断言全文仍在 DOM 且可见字符 >= 4 个. 符号为绝对定位, 标题列仍铺满按钮内容右宽, 未因本次改动进一步变窄. 若后续要求 320px 显示完整 5 字标题, 需另调网格列宽或字号, 不属本任务.
3. 窄屏角标与标题的盒级几何: 窄导航面板中 `.nvw` 盒 x 45..59, `.nvl` 所在 `.nvt` 从 x 54 开始 (瓦片 30..50 加 gap 4), 两者外框水平重叠 5px; 这正是定案样板使用的同一组值 (20px 瓦片, gap 4, left 21px, 14px 槽). warnnav 断言标题 clientW == scrollW, 标题列到达按钮内容右缘, 361 及以上无截断, 320 至少 4 字符可见; 定案样板预览图 (`样板-预览-窄屏示意.png`) 中 361px 标题完整可读, 未见字形被压住. 本轮未做像素级字形相交比对; 若后续需要严格零接触, 需调整定案参数, 不属实现偏离.
4. U+26A0 的字体回退外观依赖系统字体; 已实测单个 U+26A0 无 VS16, 计算色与字号正确; 未做像素比对.
5. 普通远程用户的浏览器视图: configwarn 以模拟 remote user 验证无符号 / 无告警色; configwarnplus N1 以真实 LAN 远程管理员会话验证无符号, 并验证真实远程内容账号的 API 视角; 未做普通远程用户的完整浏览器交互流程. 符号显隐只由 `.nav-warn` 派生, 而 N1 与模拟用例均确认非本机管理员不设置 `.nav-warn`, 风险低.
6. 本轮未在真机或 Android 模拟器的 Via 中人工查看; 宽度 / 触控 / 粗指针条件由 headless Chrome 的 `Emulation.setDeviceMetricsOverride` + `setTouchEmulationEnabled` + 真实 `pointer:coarse` 媒体特性覆盖, 与 brief 的测试要求一致.
7. `npm run check` 退出码为 1 是外部旧 `dist/` 的 bomlint 造成, 见第 5 节; 该退出码不应记为本任务缺陷, 但也不代表全部快速检查通过 -- 实际为 9/10 通过, 1 项外部环境失败.

## 8. 验收结论

两份桌面定案计划在允许范围内落地: 告警条按钮的 token, 四态, 尺寸, 顺序, 文案, title 移除与关闭语义符合计划; 导航告警符号的 DOM, CSS, 几何, 无障碍, 状态转换与当前告警瓦片符合计划, 管理者对窄断点的适配决策合理且经实测; 专用测试为真实浏览器证据, 既有断言未被削弱; 桌面原件未改; 工作区仅含任务允许的改动. 除外部 `dist/` 的 bomlint 与已说明的未覆盖项外, 未发现缺陷.

结论: [PASS] 接受.
