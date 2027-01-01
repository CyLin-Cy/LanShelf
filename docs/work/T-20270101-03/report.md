# T-20270101-03 report

任务编号: T-20270101-03
负责人: implementer (lead 分派)
日期: 2027-01-01
基线提交: 16f7321

## 1. 交付范围

- `public/index.html`: 仅在 `#spNav` 的 `folders` 与 `users` 两个按钮的 `.nvt` 之后追加
  `<span class="nvw" aria-hidden="true">\u26A0</span><span class="nvw-sr">配置异常</span>`
  (源码内为单个 U+26A0, 无 VS16, 未加 `sr-only` 类). 不包装标题行, 不改标题结构, 未改其它导航项.
  文件为 26314 行 CRLF, 裸 LF 0, 无 BOM. T-20270101-02 已完成的 `spWarnBar` 按钮 `title` 移除保持原样.
- `public/app.css`:
  - `.sp-nav button` 规则补 `position:relative`;
  - `.nvw,.nvw-sr{display:none}` 默认隐藏, 仅 `.sp-nav button.nav-warn` 下显示;
  - 桌面 `.nvw`: `position:absolute; left:31px; top:1px; width:15px; height:15px; display:inline-flex; align-items:center; justify-content:center; margin:0; font-size:13px; line-height:1; font-weight:400; color:var(--warn-fg); z-index:2`, 无圆圈 / 底色 / 描边 / 阴影;
  - `.sp-nav button.nav-warn .nvw-sr`: `display:block` + 1px 裁切 (position:absolute, width/height 1px, margin:-1px, padding:0, overflow:hidden, clip:rect(0 0 0 0), white-space:nowrap, border:0);
  - 保留定案要求的独立 `@media (max-width:560px)` 规则: `left:21px; top:0; width:14px; height:14px; font-size:12px`;
  - 当前告警项的 `.nvi` 规则由 `background:var(--warn); color:#fff` 改为 `background:var(--warn-bg); color:var(--warn)`;
  - 按管理者决策 2027-01-01 07:04 (brief): 在既有窄导航媒体块 `@media (max-width:800px), (pointer:coarse) and (max-width:929px), (hover:none) and (max-width:720px)` 内追加同值窄规格 `.nvw{left:21px;top:0;width:14px;height:14px;font-size:12px}`.
- 新增 `test/warnnav.mjs` (735 行, 309 条断言): 状态, 两主题 x 多宽度几何, 当前告警瓦片, 无障碍树, 点击符号命中.
- `test/configwarn.mjs`: `__cw.warn` 探针补导航符号信息, 新增 `navSym` 探针; 覆盖两侧损坏 / 暂不提示 / 不再提示 / 刷新 / 文件夹修复后仅 users 损坏 / users 修复后健康 / 模拟远程管理员与普通用户 / 配置恢复后的符号显隐. 113 -> 121 条断言.
- `test/configwarnplus.mjs`: N1 真实远程管理员会话与 N2 健康只读实例增加 `.nvw` / `.nvw-sr` 隐藏断言; N4 修复后增加 folders 符号隐藏断言. 82 -> 83 条断言.
- `test/runall.mjs`: 登记 `warnnav`, 加入 `GROUPS.ui` 与 `GROUPS.settings`, 备注记录 700 / 900 触控用例与管理决策.
- `test/README.md`: 套件表补登记 `warnnav.mjs`.
- `docs/current/ARCHITECTURE.md`: 配置类告警条目补导航符号口径 (含窄导航面板断点), 当前告警瓦片, 读屏文本与测试覆盖.
- 新增本报告 `docs/work/T-20270101-03/report.md`.
- 未改 `spWarnSync` 判定, 未改后端 / `/api/config`, 未改主页 `#cfgWarn` 或 N3 行为, 未新增 JS 状态; 未改桌面只读原件; 未执行 `git commit` / `git push`; 未开始 T-20270101-04.

## 2. 断点差异与管理者决策

- `[读码]` `public/app.css` 的窄导航面板 (20px 瓦片与 `.nvd` 隐藏) 在
  `@media (max-width:800px), (pointer:coarse) and (max-width:929px), (hover:none) and (max-width:720px)` 生效,
  不是在 `<=560px` 才生效. 原定案只写 "桌面 15px / left:31px" 与 "`<=560px` 14px / left:21px".
- `[推断]` 若严格只实现 `<=560px` 覆盖, 在 561-800px 桌面窗口 (如 700px) 或 coarse 指针 900px 下,
  15px / left:31px 的桌面规格会落在 20px 瓦片右侧 / 标题列上, 不在图标右上角.
- 管理者决策 2027-01-01 07:04 (`docs/work/T-20270101-03/brief.md`): 批准在既有窄导航媒体块内追加同值窄规格,
  保留 `<=560px` 独立规则, 不改 JS / 后端; 新增 700px 桌面窗口与 900px 触控 / 移动模拟回归.
- `[实测]` 实施后 700px (fine pointer, `max-width:800px` 分支) 与 900px 触控模拟 (`pointer:coarse` + `max-width:929px` 分支)
  均为 20px 瓦片 + 14px 角标, 位于瓦片右上角, 无横向溢出; 1278 / 930 桌面侧栏与 560 / 361 / 320 验收宽度行为不变.

## 3. 真实浏览器验证设计

- 实例 A: 临时 `server.js` + 损坏的 `folders.json` / `users.json` + 临时 data / cache / log / localappdata,
  headless Chrome CDP; 通过主页损坏空态的 `去设置页修复` 进入 `/settings` 的 folders 分区.
- 实例 B: 在 A 修复后复制有效的 `folders.json` / `users.json`, 再把 `folders.json` 写坏, 用第二个隔离实例验证
  "仅 folders.json 损坏时只有 folders 符号可见".
- 修复动作走真实 UI 函数: `spSaveFolders` 与 `spSaveUser`; 新账号口令在运行时随机生成 (`crypto.randomBytes`),
  不写入仓库, 不打印, 不复用任何基线凭据.
- 宽度 / 环境: 1278 与 930 桌面侧栏 (fine pointer); 700 桌面窗口 (fine pointer, 窄导航面板);
  900 触控 / 移动模拟 (`Emulation.setDeviceMetricsOverride` mobile=true + `Emulation.setTouchEmulationEnabled`,
  实测 `matchMedia('(pointer:coarse)')` 为 true); 560 / 361 / 320 触控移动; 每档 x light / dark.
- 用 `matchMedia` 与 `#spNav` 计算样式确认环境分支: 700px `m800=true, m560=false`; 900 触控 `coarse=true, m929=true, m800=false`;
  窄面板 open 后 `#spNav` computed display 为 grid.
- 几何读取: `.nvw` 与 `.nvi` 的 `getBoundingClientRect`, `getComputedStyle` 的 width / height / font / position / color / background /
  border / radius / box-shadow / text-shadow / z-index / pointer-events / display / left / top; `.nvl` 的 clientWidth / scrollWidth /
  font-size / text-overflow; `.nvt.right` 与按钮内容右缘比较.
- 无障碍: 通过 CDP `Accessibility.getPartialAXTree` 读取 folders / users / cue 按钮的可访问名称与 role;
  通过 `Accessibility.getFullAXTree` 统计 role=button 且名称含 `配置异常` 的节点与 role=StaticText 且名称等于 `配置异常` 的节点.
- 指针: 真实 CDP 鼠标点击 users 告警符号中心, 断言切换到 users 分区 (pointer-events 不阻挡).
- 全程收集 `Runtime.exceptionThrown`, `Log.entryAdded` error 与页面 `error` / `unhandledrejection`.

## 4. 关键实测数据

以下均为 `[实测]` (warnnav 309/0, configwarn 121/0, configwarnplus 83/0). 颜色为 Chrome 计算值.

### 4.1 符号盒 / 瓦片 / 标题几何 (light 与 dark 的几何数值相同; 两主题各跑一次)

| 宽度 / 环境 | innerWidth | `#spNav` display / clientW:scrollW | 符号盒 | 符号字号 | 瓦片 | 符号相对瓦片 (dx, dy) | folders / users 标题 clientW:scrollW (字号) | 文档 scrollW:innerW |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1278 桌面侧栏 | 1278 | block / 240:240 | 15x15 | 13px | 32x32 | 22, -7.83 | 153:153 (13px) | 1278:1278 |
| 930 桌面侧栏 | 930 | block / 240:240 | 15x15 | 13px | 32x32 | 22, -7.83 | 153:153 (13px) | 930:930 |
| 700 桌面窗口 (窄面板) | 700 | grid / 674:674 | 14x14 | 12px | 20x20 | 15, -6 | 176:176 (11px) | 700:700 |
| 900 触控模拟 (窄面板) | 900 | grid / 874:874 | 14x14 | 12px | 20x20 | 15, -6 | 243:243 (11px) | 900:900 |
| 560 | 560 | grid / 534:534 | 14x14 | 12px | 20x20 | 15, -6 | 129:129 (11px) | 560:560 |
| 361 | 361 | grid / 335:335 | 14x14 | 12px | 20x20 | 15, -6 | 63:63 (11px) | 361:361 |
| 320 | 320 | grid / 294:294 | 14x14 | 12px | 20x20 | 15, -6 | 49:55 (11px, 既有省略号) | 320:320 |

补充坐标: 1278 / 930 时 folders `.nvw` rect 为 `[44, 226.81]`, `.nvi` 瓦片 rect 为 `[22, 234.64, 32, 32]`,
users 相对瓦片偏移同为 `(22, -7.83)` 且 `.nvw.x` 与 folders 相同; 窄面板时 folders `.nvw` rect 为 `[45, 161.5]`,
瓦片 rect 为 `[30, 167.5, 20, 20]`, users 瓦片相对偏移同为 `(15, -6)`. 桌面 `.nvt` 两行比 32px 瓦片高,
瓦片在网格行内垂直居中, 因此相对 dy 为 -7.83 (不是整 -7); 窄屏副标题隐藏, 瓦片行高 20px, dy 为 -6.

- 所有宽度下 `.nvt.right` 与按钮内容右缘之差 <= 1px: 符号绝对定位, 不占用标题列宽.
- 1278 / 930 / 700 / 900 / 560 / 361 的 folders / users 标题完整 (clientW == scrollW); 320 沿用既有省略号截断
  (clientW 49 / scrollW 55, 11px, 文本仍在 DOM, 可见字符 >= 4 个), 与定案 "320px 沿用改造前截断" 一致.
- 所有宽度下 `#spNav` 的 scrollWidth == clientWidth 且文档 scrollWidth == innerWidth: 无横向溢出.
- 桌面两枚 `.nvw` 同 x; 窄面板两枚 `.nvw` 分别在各自瓦片右上角, 相对偏移相同.

### 4.2 计算样式

| 项 | light | dark |
| --- | --- | --- |
| `.nvw` 颜色 (`--warn-fg`) | `rgb(138,82,0)` | `rgb(255,212,137)` |
| `.nvw` 背景 / 边框 / 圆角 / 阴影 | `rgba(0,0,0,0)` / 0px none / 0px / none | 同左 |
| `.nvw` text-shadow / position / z-index / pointer-events | none / absolute / 2 / auto | 同左 |
| `.nvw` 计算 display | `flex` (`position:absolute` 把 inline-flex 块化; 断言接受 flex / inline-flex) | 同左 |
| 当前告警项瓦片 | `rgba(255,176,32,0.14)` + `rgb(178,106,0)` | `rgba(255,176,32,0.1)` + `rgb(255,176,32)` |
| 当前告警项行底 / 边框 | `rgba(47,122,229,0.106)` / `rgba(47,122,229,0.5)` | `rgba(76,154,255,0.14)` / `rgba(76,154,255,0.42)` |
| 当前告警项标题 | `rgb(27,36,48)`, 600 | `rgb(230,235,242)`, 600 |
| 非当前告警项瓦片 / 标题 | 告警浅底 + `rgb(178,106,0)` / `rgb(138,82,0)` | 告警浅底 + `rgb(255,176,32)` / `rgb(255,212,137)` |
| 非告警当前项瓦片 (cue; 修复后的 users) | 实心 `rgb(47,122,229)` + 图标 `rgb(255,255,255)` | 实心 `rgb(76,154,255)` + 图标 `rgb(255,255,255)` |
| 非告警当前项行底 / 边框 / 标题 | acc-soft / acc-line / `rgb(27,36,48)`, 600 | acc-soft / acc-line / `rgb(230,235,242)`, 600 |
| 非告警非当前项瓦片 / 标题 | `rgb(234,238,245)` + `rgb(90,102,117)` / `rgb(27,36,48)` | `rgb(28,35,44)` + `rgb(154,167,184)` / `rgb(154,167,184)` |

说明: Chrome 将浅色 `--acc-soft` 的 `rgba(47,122,229,.105)` 计算并序列化为 `rgba(47, 122,229, 0.106)`;
导航按钮颜色有 0.13s 过渡, 套件在切换分区后等待 300ms 再读计算值.

### 4.3 状态与关闭 / 修复语义

- 两侧损坏, 当前分区 folders: 两枚符号均显示 (`display:flex`), `.nvw-sr` 均 `display:block`; 左 folders 瓦片为告警浅底 + 琥珀图标,
  行底为 acc-soft, 边框 acc-line, 标题 `--fg` 600; 非当前 users 瓦片告警浅底 + 琥珀图标, 标题 `--warn-fg`.
- 当前分区切到健康 cue: cue 瓦片为蓝色实心 + 白色图标, 行底 acc-soft, 标题 `--fg` 600; folders / users 符号仍显示.
- 当前分区切到 users (损坏): users 瓦片为告警浅底 + 琥珀图标, 行底 acc-soft, 标题 `--fg` 600; 符号显示.
- 暂不提示 (`once`): 告警条隐藏后 folders 符号仍显示, `nav-warn` 与读屏文本保留; 同分区重画与重新进入后仍显示.
- 不再提示 (`forever`): 告警条隐藏并写 `localStorage` 后 folders 符号仍显示; 切分区, 重新进入与页面刷新后仍显示.
- 修复 folders.json (spSaveFolders): folders 符号隐藏, users 符号仍显示 (users.json 仍损坏); 读屏仅 users 含 `配置异常`.
- 修复 users.json (spSaveUser, 运行时随机口令): 两枚符号与 `.nvw-sr` 均隐藏, 标记仍在 DOM; 当前 users 瓦片恢复蓝色实心.
- 仅 folders.json 损坏 (实例 B): folders 符号显示且瓦片告警浅底, users 符号与读屏文本隐藏.
- 模拟远程管理员 (`me.admin=true, viaLocal=false, configBroken=true`): 无告警条, 无 `.sec-warn`, 无 `.nav-warn`, 两枚符号与读屏文本均 `display:none`.
- 模拟普通远程用户 (`me.admin=false, viaLocal=false, foldersBroken=true`): 同上.
- 真实远程管理员 (configwarnplus N1, LAN IP + 真实 fb-sid + SCRAM x-admin-sid): folders / users 分区均无告警条,
  无告警色, `.nvw` / `.nvw-sr` 均为 `display:none`.
- 健康只读实例 (configwarnplus N2): `#spNav .nvw` 2 个与 `.nvw-sr` 2 个均 `display:none`; folders 列表正常.
- 修复后 bfcache 回主页 (configwarnplus N4): 设置页 folders 符号隐藏.
- 点击 users 告警符号中心: 真实 CDP 鼠标按下 / 抬起后 `SP.sec` 变为 users 且 users 分区显示 (pointer-events 不阻挡).
- 其它 9 个导航项不含 `.nvw` / `.nvw-sr`; 11 个标题逐字未变.

### 4.4 无障碍树证据

- 符号文本: 单字符 U+26A0 (code point 9888), 无 U+FE0F VS16; 两个 `.nvw` 均 `aria-hidden="true"`; `.nvw-sr` 无 aria-hidden, 文本 `配置异常`.
- 健康态: `.nvw-sr` 计算 `display:none`, 不在无障碍树; 告警态 `display:block`.
- CDP `Accessibility.getPartialAXTree` (role=button, ignored=false) 读取的可访问名称:
  - folders (告警): `共享文件夹 路径 / 权限 配置异常`
  - users (告警): `用户与账号 登录 / 会话 配置异常`
  - cue (健康): `字幕样式 字号 / 颜色 / 描边` (不含 `配置异常`)
  - 告警按钮名称不含 U+26A0 (aria-hidden 生效).
- CDP `Accessibility.getFullAXTree`:
  - 两侧损坏: 名称含 `配置异常` 的 role=button 节点 2 个 (folders / users) + role=StaticText 且名称等于 `配置异常` 的节点 2 个.
  - 仅 users 损坏: button 1 个 (用户与账号) + StaticText 1 个.
  - 仅 folders 损坏: button 1 个 (共享文件夹) + StaticText 1 个.
  - 两侧修复: button 0 个; 全树无名称含 `配置异常` 的节点.
  - 修复 folders 后的 folders 按钮名称不再含 `配置异常`; 修复 users 后两者均不含.

## 5. 实际执行命令与结果

| 命令 | 实际结果 | 证据强度 |
| --- | --- | --- |
| `node test/warnnav.mjs` | 309 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/configwarn.mjs` | 121 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/configwarnplus.mjs` | 83 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/warnbtnstyle.mjs` | 164 通过 / 0 失败, exit 0 (T-20270101-02 回归) | `[实测]` |
| `npm run check:doc` | selected=6, passed=6, failed=0, skipped=0, exit 0 (5.1s); fwlint 1231 文件零全角; commentlint 193 文件 0 违规 | `[实测]` |
| `npm run check` | selected=10, passed=9, failed=1, skipped=0, exit 1; 唯一失败为 bomlint, 见第 6 节 | `[实测]` |
| `node test/bomlint.mjs` | 2 个 BOM 文件均在 gitignored 的 `dist/LanShelf-1.12.0/`; 本次改动文件 BOM 均为 false | `[实测]` |
| `node test/runall.mjs --iso --only=settings` (最终代码) | selected=14, passed=14, failed=0, skipped=0, exit 0; 8m30s | `[实测]` |
| `git diff --check` | exit 0 | `[实测]` |

补充说明:

- `runall --iso --only=settings` 最终分项: setcheck 669/0, setovroot 123/0, dlgback 34/0, guardback 59/0,
  landscapecheck 33/0, logpoll 24/0, logboundcheck 19/0, logselectcheck 39/0, homecardprefs 252/0,
  configwarn 121/0, configwarnplus 83/0, warnbtnstyle 164/0, warnnav 309/0, commentlint 违规 0.
  运行日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T23-12-57.log`;
  隔离临时目录已在结束后删除.
- 同一命令在断点补齐前先跑过一轮: 14/14 通过, 8m27s, 当时 warnnav 为 223 条断言 (五个验收宽度).
  补齐 700 / 900 触控规则与用例后重新完整复跑, 即上表最终的 14/14 (warnnav 309 条).
- `warnnav` 首轮曾为 165 通过 / 47 失败, 逐项核对后全部是测试断言校准, 不是产品缺陷:
  绝对定位元素 computed display 被块化为 `flex`; Chrome 把浅色 `--acc-soft` 的 alpha 结算为 `0.106`;
  导航切换有 0.13s 颜色过渡 (改为切换后等 300ms 再读); AX 树同时包含按钮名称含 `配置异常` 与独立 StaticText `配置异常`
  (改为按 role 分别计数); 桌面瓦片在 33.67px 行内垂直居中使相对 dy 为 -7.83 (改用区间断言); 320px 既有省略号
  (改为允许既有截断并断言 >= 4 字符可见, 361px 以上要求完整). 产品 CSS 仅为断点补齐做过一次变更.
- `check:doc` 首轮因本任务在 `test/README.md` 新增行里误写一个全角顿号 (U+3001) 失败 1 处, 改为 ASCII 逗号后
  6/6 通过; 最终报告中同为 ASCII 标点.
- `homecardprefs` 两次 settings 运行都重写了 `docs/work/T-20261224-02/shots/` 下 4 张已跟踪截图
  (`03-initial-s.png`, `16-more-off-context-menu.png`, `29-mobile-home-more-off.png`, `30-mobile-home-context-menu.png`),
  属测试副产物; 每次运行后均用显式 `git checkout --` 恢复, 最终 `git status` 仅剩本任务文件与管理者预置的未跟踪任务目录.
- `npm run check` 的 9 支通过项: commentlint, fwlint, versionlint, themelint, partlint, changeloglint,
  runallscore (71/0), q09modules (49 项, 失败 0), packageguard (54/0).

## 6. 未解决事项与残留风险

1. `npm run check` 汇总退出码为 1, 唯一失败项是 `bomlint`: `dist/LanShelf-1.12.0/tray-supervisor.ps1` 与
   `dist/LanShelf-1.12.0/tray.ps1` 带 UTF-8 BOM. 这两个文件是 `.gitignore` 忽略的旧构建产物 (2026-12-30 / 31 生成,
   未被 git 跟踪), 早于本任务存在, 不在允许修改范围; 本次未改动 `dist/`, 未运行发布打包. 需要由产生 `dist/` 的流程处理.
   其余 9 支快速检查全部通过, `check:doc` 6/6 通过.
2. 320px 下 folders / users 标题沿用改造前的省略号截断 (clientW 49 / scrollW 55, 11px), 这是定案明确保留的既有行为;
   符号为绝对定位且标题列仍铺满按钮内容右宽, 未因本改动进一步变窄. 若以后要求 320px 也完整显示 5 字标题,
   需要单独调整窄屏网格列宽或标题字号, 不在本任务范围.
3. 断点耦合: 窄导航面板的 `.nvw` 窄规格放在既有窄导航媒体块内, 与 `(max-width:800px), (pointer:coarse) and (max-width:929px),
   (hover:none) and (max-width:720px)` 条件绑定; 若以后改窄导航断点, 必须同步该规则. 定案要求的独立 `<=560px` 规则同时保留.
4. U+26A0 的像素外观依赖系统字体回退; 本任务已实测文本为单个 U+26A0, 无 VS16, 计算色等于 `--warn-fg`, 未做像素截图比对.
5. N3 目录树子层在 `folders.json` 损坏时不可达; 未新增子层内联告警条, 符号仅由 `.nav-warn` 派生, 在当前与非当前 folders 视图均显示.
   若以后要求可到达的损坏子层专项, 需要独立的可测状态.
6. 独立套件 `test/cssvar.mjs` / `test/themedark.mjs` 默认依赖真实 8787 实例, 不在 brief 检查命令内, 本次未单独运行;
   本任务未新增 CSS token, 导航符号色使用既有 `--warn-fg`, 其两主题计算值已由 `test/warnnav.mjs` 覆盖.
7. `docs/work/T-20270101-03/status.md` 由管理者维护, 实施者未改; Team 任务板 `task-2` 完成后标记 completed.
   未执行 commit / push.

## 7. 验收标准对照

| 验收项 | 证据 |
| --- | --- |
| 两侧损坏时 folders / users 符号均可见且桌面 x 一致; 仅一侧损坏只显示对应项; 健康时隐藏 | 4.1 / 4.3, warnnav 与 configwarn 121/0, configwarnplus N2 `[实测]` |
| 当前告警项瓦片浅琥珀底 + 琥珀图标, 符号清晰; 行选中仍为蓝色胶囊 + 边框 + 加粗; 非告警当前项蓝色实心 | 4.2, 两主题 x 七环境 `[实测]` |
| 告警色 / 标题告警色 / 内联告警条不变; 关闭告警条后符号仍显示; 修复后消失 | 4.3, configwarn (once / forever / reload / repair) `[实测]` |
| 远程管理员与普通用户不显示告警色与符号 | 4.3, configwarn 模拟 + configwarnplus N1 真实远程管理员 `[实测]` |
| 1278 / 930 与 560 / 361 / 320 几何; 361 / 320 无横向溢出, 标题不被符号遮挡或截断到不可读 | 4.1 表, 320 既有省略号按定案保留, 361+ 完整 `[实测]` |
| 浅 / 深主题符号色等于 `--warn-fg`, 无背景 / 边框 / 圆角 / 阴影; 读屏告警态名称含 `配置异常` | 4.2 / 4.4, CDP AX 树 `[实测]` |
| 既有告警套件, 文档检查与 `npm run check` 通过 | configwarn 121/0, configwarnplus 83/0, check:doc 6/6; `npm run check` 9/10, 唯一失败为外部 `dist/` 的 bomlint (第 6 节) |
