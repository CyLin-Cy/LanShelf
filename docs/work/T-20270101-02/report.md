# T-20270101-02 report

任务编号: T-20270101-02
负责人: implementer (lead 分派)
日期: 2027-01-01
基线提交: 16f7321

## 1. 交付范围

- `public/app.css` (T-20270101-02):
  - 深色 `:root` 新增 `--warn-line:rgba(255,176,32,.55)`;
  - `html[data-theme="light"]` 新增 `--warn-line:rgba(178,106,0,.55)`;
  - `.wbtn` 边框改为 `1px solid var(--warn-line)`, 文字改为 `var(--fg)`, 背景保持 `rgba(255,255,255,.04)`;
  - `.wbtn:hover` 文字 `var(--fg)`, 边框 `var(--warn)`;
  - `.wbtn.ghost` 保持透明底 / 透明边, 文字 `var(--fg)`;
  - `.wbtn.ghost:hover` 背景 `var(--warn-bg)`, 边框 `var(--warn-bd)`, 文字 `var(--fg)`;
  - `.wbtn:focus-visible` 与 `<=560px` 尺寸规则未改; 未新增 `--warn-btn` / `--warn-btn-hover`.
- `public/index.html`: `spWarnBar` 模板删除两颗按钮的 `title` 属性 (原值 `问题修复前不再提示` / `只隐藏本次, 下次进入仍会出现`). 其余属性, 顺序, 文案与 JS 逻辑未改. 文件仍为 26312 行 CRLF, 裸 LF 0, 无 BOM.
- `test/configwarn.mjs`: 旧 `title` 等值断言改为 `hasAttribute('title') === false` 且 `getAttribute('title') === null`; 文案, 顺序, `ghost` 类, `data-warn-dismiss`, `data-warn-id` 断言保留; 探针新增 `hasTitle` 并保留原始 `title` 属性值.
- 新增 `test/warnbtnstyle.mjs`: 真实 headless Chrome 样式套件 (164 条断言), 不写死账号口令, 不改真实 8787 / config / logs.
- `test/runall.mjs`: 登记 `warnbtnstyle`, 并加入 `GROUPS.ui` 与 `GROUPS.settings`.
- `test/README.md`: 套件表补登记 `warnbtnstyle.mjs`.
- `docs/current/ARCHITECTURE.md`: 配置类告警条目补明按钮文字 / 边框口径与 `title` 移除, 并登记 `test/warnbtnstyle.mjs`.
- 新增本报告 `docs/work/T-20270101-02/report.md`.
- 桌面只读定案 `C:\Users\CyLin\Desktop\1.1\整改方案-告警条按钮.md` 与样板 HTML / 截图未修改; 未执行 `git commit` / `git push`; 未开始 T-20270101-03.

## 2. 真实浏览器验证设计 (`test/warnbtnstyle.mjs`)

- 自起临时 `server.js` (损坏的 `folders.json` / `users.json`, 临时 data / cache / log / localappdata) + headless Chrome CDP. 端口取空闲端口, 可用 `WB_PORT` / `WB_CDP_PORT` / `CHROME_PATH` 覆盖.
- 进入路径: 主页损坏空态 -> 点击 `去设置页修复` -> `/settings` 的 folders 分区出现 `#wbFolders`.
- 矩阵: 浅 / 深主题 x 桌面 1280x900 (`mobile=false`) 与 361x780 (`mobile=true`, `deviceScaleFactor=3.5`) 共 4 组. 主题通过 `document.documentElement.setAttribute('data-theme', ...)` 切换后重新读取 token 与计算样式.
- hover: 先用 `scrollIntoView({block:"center"})`, 再以 CDP `Input.dispatchMouseEvent` 的 `mouseMoved` 移到按钮中心; 同时断言按钮中心 hit-test 命中且 `b.matches(':hover') === true`. 移开指针后再读基线, 验证 hover 外观可恢复.
- focus-visible: 先 blur, 再以 CDP `Input.dispatchKeyEvent` 发送真实 `rawKeyDown` / `keyUp` Tab; 断言 Tab 先到左侧 ghost 按钮, 下一次 Tab 到右侧 once 按钮, 两者 `:focus` 与 `:focus-visible` 均为 true, 并读取 outline 计算值.
- title: 同时检查 `hasAttribute('title')`, `getAttribute('title')`, `.title` 三项, 并核对 `public/index.html` 不再包含两条旧 title 文案.
- 全程收集 `Runtime.exceptionThrown`, `Log.entryAdded` error 与页面 `error` / `unhandledrejection`, 断言均为 0.

## 3. 关键计算样式实测结果

以下均为 `[实测]` (warnbtnstyle 四组用例通过, 计算值由 `getComputedStyle` 读取并与期望比较). 颜色字符串为 Chrome 计算值; token 原始值为 `getPropertyValue` 读回.

### 3.1 主题 token

| token | light | dark |
| --- | --- | --- |
| `--fg` | `#1b2430` | `#e6ebf2` |
| `--warn` | `#b26a00` | `#ffb020` |
| `--warn-line` | `rgba(178,106,0,.55)` | `rgba(255,176,32,.55)` |
| `--warn-bg` | `rgba(255,176,32,.14)` | `rgba(255,176,32,.1)` |
| `--warn-bd` | `rgba(178,106,0,.38)` | `rgba(255,176,32,.35)` |
| `--acc` | `#2f7ae5` | `#4c9aff` |
| `--warn-btn` / `--warn-btn-hover` | 未定义 (空) | 未定义 (空) |

### 3.2 非 hover / 非 focus 基线

| 项 | light 1280 | dark 1280 | light 361 | dark 361 |
| --- | --- | --- | --- | --- |
| `.wbtn` 与 `.wbtn.ghost` 文字色 | `rgb(27,36,48)` | `rgb(230,235,242)` | `rgb(27,36,48)` | `rgb(230,235,242)` |
| `.wbtn` 边框色 / 宽度 / 线型 | `rgba(178,106,0,0.55)` / 1px / solid | `rgba(255,176,32,0.55)` / 1px / solid | 同 light 桌面 | 同 dark 桌面 |
| `.wbtn` 背景色 | `rgba(255,255,255,0.04)` | `rgba(255,255,255,0.04)` | 同左 | 同左 |
| `.wbtn.ghost` 背景 / 边框 | `rgba(0,0,0,0)` / `rgba(0,0,0,0)` | 同左 | 同左 | 同左 |
| 两颗按钮尺寸 | 70x32 | 70x32 | 78x36 | 78x36 |
| 圆角 / 字号 / 字重 | 8px / 12px / 400 | 8px / 12px / 400 | 8px / 12px / 400 | 8px / 12px / 400 |
| 左右内边距 / min-height | 10px / 32px | 10px / 32px | 14px / 36px | 14px / 36px |
| 告警条高度 | 50px | 50px | 换行 (高于 50px) | 换行 (高于 50px) |
| 告警条圆角 / 内边距 | 9px / 8px 10px 8px 12px | 同左 | 同左 | 同左 |
| 告警条背景 / 边框 | `rgba(255,176,32,0.14)` / `rgba(178,106,0,0.38)` | `rgba(255,176,32,0.1)` / `rgba(255,176,32,0.35)` | 同 light 桌面 | 同 dark 桌面 |
| 按钮顺序 | 左 ghost 不再提示 / 右 暂不提示, 同一行 | 同左 | 同左 | 同左 |

说明: `<=560px` 下 `.warnbar` 计算 `flex-wrap: wrap`; `.wact` 顶边在 `.wtxt` 底边之下 (说明独占一行 + 按钮行另起一行); 动作组右缘等于告警条右缘减 11px (1px 边框 + 10px 右内边距). 现代 Chrome 把 `justify-content:flex-end` 计算为 `flow-end`, 套件同时接受 `flex-end` / `end` / `flow-end` / `right`, 并以右缘几何作为右对齐主判据.

### 3.3 真实指针 hover

| 状态 | light | dark |
| --- | --- | --- |
| ghost hover 背景 | `rgba(255,176,32,0.14)` (`--warn-bg`) | `rgba(255,176,32,0.1)` |
| ghost hover 边框 | `rgba(178,106,0,0.38)` (`--warn-bd`) | `rgba(255,176,32,0.35)` |
| ghost hover 文字 | `rgb(27,36,48)` | `rgb(230,235,242)` |
| once hover 边框 | `rgb(178,106,0)` (`--warn`) | `rgb(255,176,32)` |
| once hover 文字 / 背景 | `rgb(27,36,48)` / `rgba(255,255,255,0.04)` | `rgb(230,235,242)` / `rgba(255,255,255,0.04)` |
| hover 时尺寸 / 圆角 / 字号 / 字重 | 与基线一致 | 与基线一致 |

两种宽度下 hover 前后按钮几何不变; 移开指针后 ghost 回到透明底 / 透明边, once 回到 `--warn-line` 边框.

### 3.4 真实 Tab 聚焦与 focus-visible

| 项 | light | dark |
| --- | --- | --- |
| 聚焦顺序 | 左侧 ghost 不再提示 -> 右侧 once 暂不提示 | 同左 |
| `:focus` / `:focus-visible` | 两颗按钮均为 true | 两颗按钮均为 true |
| outline 线型 / 宽度 / 偏移 | solid / 2px / 2px | solid / 2px / 2px |
| outline 颜色 | `rgb(47,122,229)` (`--acc`) | `rgb(76,154,255)` |
| 聚焦时文字 / 边框 / 背景 | 保持基线值 | 保持基线值 |

### 3.5 title 缺失与结构不变

- `#wbFolders` 内两颗按钮: `hasAttribute('title') === false`, `getAttribute('title') === null`, `.title === ''`, 四组主题 / 宽度均成立.
- 左按钮 `class="wbtn ghost"`, `data-warn-dismiss="forever"`, `data-warn-id="folders-broken"`, 文案 `不再提示`; 右按钮 `class="wbtn"`, `data-warn-dismiss="once"`, `data-warn-id="folders-broken"`, 文案 `暂不提示`.
- `.wact` 保持 `role="group"` 与 `aria-label="告警操作"`; `.warnbar` 保持 `id="wbFolders"` 与 `role="note"`; 告警条正文逐字未变.
- 关闭语义由 `test/configwarn.mjs` 复跑覆盖: 暂不提示仅本次隐藏, 不再提示写 `localStorage`, 修复后告警条与记录清除, folders 与 users 两处均通过.

## 4. 实际执行命令与结果

| 命令 | 实际结果 | 证据强度 |
| --- | --- | --- |
| `node test/warnbtnstyle.mjs` | 164 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/configwarn.mjs` | 113 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/configwarnplus.mjs` | 82 通过 / 0 失败, exit 0 | `[实测]` |
| `npm run check:doc` | selected=6, passed=6, failed=0, skipped=0, exit 0 (5.0s) | `[实测]` |
| `npm run check` | selected=10, passed=9, failed=1, skipped=0, exit 1; 唯一失败为 bomlint, 见第 5 节 | `[实测]` |
| `node test/bomlint.mjs` | 2 个 BOM 文件均在 gitignored 的 `dist/LanShelf-1.12.0/`; 本次改动文件 BOM 均为 false | `[实测]` |
| `node test/runall.mjs --iso --only=settings` | selected=13, passed=13, failed=0, skipped=0, exit 0 (8m14s) | `[实测]` |
| `git diff --check` | exit 0 | `[实测]` |

补充说明:

- `warnbtnstyle` 首轮为 162 通过 / 2 失败, 唯一原因是 361px 用例断言 `justify-content` 计算字符串必须等于 `flex-end`, 而当前 Chrome 序列化为 `flow-end`; 该断言同时已有右缘几何主判据. 调整为接受规范等价值后复跑 164 通过 / 0 失败. 这是测试断言的修正, 不是产品缺陷.
- `npm run check:doc` 分项: commentlint 扫描 192 个文件, 违规 0 处; fwlint 1229 文件零全角; versionlint 1.12.0 两处一致; themelint 10 项一致; partlint 3 项通过; changeloglint 4 项通过. 报告与新增测试均在扫描范围内.
- `runall --iso --only=settings` 分项: setcheck 669/0, setovroot 123/0, dlgback 34/0, guardback 59/0, landscapecheck 33/0, logpoll 24/0, logboundcheck 19/0, logselectcheck 39/0, homecardprefs 252/0, configwarn 113/0, configwarnplus 82/0, warnbtnstyle 164/0, commentlint 违规 0. 运行日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-31T22-45-44.log`; 隔离临时目录已在结束后删除.
- `npm run check` 的 9 支通过项: commentlint, fwlint, versionlint, themelint, partlint, changeloglint, runallscore (71/0), q09modules (49 项, 失败 0), packageguard (54/0).
- `runall --iso --only=settings` 中的 `homecardprefs` 套件按自身设计重写了 `docs/work/T-20261224-02/shots/` 下 4 张已跟踪截图; 文件时间戳 06:52-06:53 与本轮运行吻合, 属测试副产物, 不属于本任务交付. 已用 `git checkout --` 将这 4 张截图恢复到基线; 最终 `git status` 仅显示本任务文件与管理者预置的 `T-20270101-03` / `T-20270101-04` 未跟踪任务目录.

## 5. 未解决事项与残留风险

1. `npm run check` 汇总退出码为 1, 唯一失败项是 `bomlint`: 它扫到 `dist/LanShelf-1.12.0/tray.ps1` 与 `dist/LanShelf-1.12.0/tray-supervisor.ps1` 带 UTF-8 BOM. 这两个文件是 2026-12-30 / 2026-12-31 生成的旧构建产物, `git check-ignore` 显示由 `.gitignore:45:dist/` 忽略, `git ls-files` 为空, 不在本次允许修改的文件清单内, 早于本任务存在; 本次未改动 `dist/`, 未运行发布打包. 需要由产生 `dist/` 的流程清理或修复. 除此之外的 9 支快速检查全部通过, `check:doc` 6/6 通过. 桌面定案计划也注明外部 `dist/` 的 bomlint 与本次无关.
2. 原生 title 工具提示由操作系统 / 浏览器绘制, headless Chrome 无法直接截图验证其不出现; 本任务按定案以 DOM 层证据为准: 两颗按钮均无 `title` 属性, 且旧 title 文案已从 `public/index.html` 移除. 没有发现其它会为这两颗按钮提供 title 的来源.
3. 独立套件 `test/cssvar.mjs` 与 `test/themedark.mjs` 默认依赖真实 8787 实例, 不在 brief 的检查命令内, 本次未单独运行. 新增 `--warn-line` 在 `:root` 与 `html[data-theme="light"]` 均有定义, 且浅 / 深主题下的 token 解析与使用已由 `test/warnbtnstyle.mjs` 在真实浏览器中覆盖.
4. `docs/work/T-20270101-02/status.md` 按 brief 的允许修改清单不由实施者更新 (由管理者维护); Team 任务板 `task-1` 已由实施者完成并标记 completed.
5. 未执行 `git commit` / `git push`; 工作区改动仅限本任务允许的文件与新增套件 / 报告.

## 6. 验收标准对照

| 验收项 | 证据 |
| --- | --- |
| 浅 / 深主题按钮文字等于 `--fg`; `.wbtn` 边框为 `--warn-line`; ghost 透明 | 第 3.1 / 3.2 节, warnbtnstyle 四组用例 `[实测]` |
| hover 后 `.wbtn` 边框 `--warn`; ghost hover 为 `--warn-bg` / `--warn-bd` / `--fg` | 第 3.3 节, 真实指针事件 `[实测]` |
| 尺寸 70x32 / 78x36, 圆角 8px, 字号 12px, 字重 400, 顺序, 桌面告警条 50px | 第 3.2 节 `[实测]` |
| 两颗按钮无 `title`; 文案 / `data-warn-dismiss` / `data-warn-id` / ghost 类 / 关闭语义不变 | 第 3.5 节与 configwarn 113/0 `[实测]` |
| 焦点外环 2px `--acc`, 偏移 2px | 第 3.4 节, 真实 Tab `[实测]` |
| 相关浏览器套件, 文档检查与 `npm run check` 通过 | configwarn / configwarnplus / warnbtnstyle 全通过; `check:doc` 6/6; `npm run check` 9/10, 失败项为外部 `dist/` 的 bomlint, 见第 5 节 |
