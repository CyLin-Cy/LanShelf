# T-20261224-01 任务包

任务编号: T-20261224-01

目标: 按已定轨的彩色内联 SVG "照片相框" 替换全部图片占位 `🖼`, 统一图标出口, 新增 `.ico-img`, 更新测试, 当前契约与任务记录, 形成可独立验收和提交的图片占位图标任务.

背景摘要:

- 甲方 2026-12-24 确认最终方案为彩色内联 SVG "照片相框", 不再使用 `🖼`, `🖼️`, 其他 Emoji, 单色 SVG, CSS 纯绘制或外部图标.
- 完整需求, 最终 SVG, 5 处替换点, 验收标准与测试计划见 `C:\Users\CyLin\Desktop\12.23\LanShelf-图片占位图标重设计-计划.md`. 该文件与桌面样板只读, 不得修改.
- 本任务是两次提交中的第一个; T-20261224-02 的主页卡片预览将直接复用本任务产出的统一 SVG 出口与 `.ico-img`.

允许修改的文件:

- `public/index.html`
- `public/app.css`
- `test/imgplaceholder.mjs` (新增)
- `test/selftest.js`, `test/setcheck.mjs`, `test/syncaliascheck.mjs`, `test/runall.mjs`, `test/README.md` (仅本任务直接相关断言或登记)
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261224-01/`

只读范围:

- `server.js`, `src/`, 其他生产源码, 其他任务包, 桌面计划与样板.
- 真实 8787 服务仅可在需要时只读确认, 不得重启.

明确排除的事项:

- 不改文件夹 `📁`, 视频 `🎬`/`▶`, 音频 `🎵`, 其他文件 `📄`.
- 不改正常图片缩略图/原图路径, 图片缓存, 服务端, 配置或数据.
- 不改 `.ico` 字号变量, 占位容器尺寸, 卡片/列表布局.
- 不实施 T-20261224-02 的主页卡片设置.
- 不创建 git 提交, 不推送; 由 lead 验收后提交.

已知候选事实:

- `[读码]` `public/index.html` 当前有 5 处运行时图片占位: `listImageThumb` onerror, `thumbBox` 图片分支, `cardImageThumb` 原图分支 onerror, `cardImageThumb` 缩略图分支 onerror, `coverFallback`.
- `[读码]` `iconSpan` 当前只创建 `span.ico` 并设置 `textContent`.
- `[读码]` `public/index.html` 使用 CRLF; `test/syncaliascheck.mjs` 有 CRLF 行数基线, 增删行后需同步.
- `[读码]` 设置分区与导航相关测试 `test/setcheck.mjs` 可能对函数/字面量或分区数量有形状断言, 若因本任务新增函数或注释需要同步, 只做最小更新并在报告列明.

最终 SVG 与样式:

- `IMG_PLACEHOLDER_SVG` 使用 `viewBox="0 0 48 48"`, `class="ico-img"`, `aria-hidden="true"`, `focusable="false"`.
- 外框 `rect x="2" y="5" width="44" height="38" rx="5.5" fill="#fff7e6" stroke="#d8c59d" stroke-width="1.4"`.
- 内画面 `rect x="5.5" y="8.5" width="37" height="25.5" rx="3" fill="#69c9ff"`.
- 太阳 `circle cx="34" cy="15.5" r="4.2" fill="#ffd34f"`; 高光 `circle cx="33.2" cy="14.7" r="2.6" fill="#ffe58c" opacity=".85"`.
- 远山 `path d="M7 31 L16 18 L24.5 25.5 L30.5 21 L41 31 L41 33.5 L7 33.5 Z" fill="#5b7fe3"`.
- 近景绿山 `path d="M7 33.5 C11 28.5 16 29 21.5 33.5 L7 33.5 Z" fill="#49bd72"`; `path d="M21 33.5 C27 28 34 27.5 41 31 L41 33.5 L21 33.5 Z" fill="#3eaa6a"`.
- 相框底部短线 `rect x="18.5" y="38" width="11" height="1.8" rx=".9" fill="#d8c59d" opacity=".75"`.
- `.ico-img { display:block; width:1em; height:1em; flex:0 0 auto; }`; 固定彩色填充, 不使用 `currentColor` 或 `--fg2`; 继承 `.ico` 字号.

实施要求:

1. 在 `public/index.html` 新增唯一 SVG 常量与统一出口 (`iconHtml` 返回字符串, `iconSpan('image')` 返回真实 DOM; 其他字符保持原行为).
2. 替换 5 处运行时图片占位, 不手写多份 SVG; `public/index.html` 全文件不再出现 `🖼` 或 `🖼️`.
3. `coverFallback` 保持先 dims 占位再试原图, 原图也失败才落到新 SVG 的链路.
4. `public/app.css` 新增 `.ico-img`; 核对 `.thumb .ico`, `.mini` 内 `span.ico` 的居中与行高.
5. 新增 `test/imgplaceholder.mjs`: 用真实服务与 headless Chrome 覆盖计划 7.1 的运行时行为, 至少包括 `iconSpan('image')`, 网格图片 onerror, 列表图片 onerror, 手机 `thumbBox` 无背景图, 文件夹封面失败最终回退, 正常图片不出现占位, 非图片图标不变, 全文件无 `🖼`; 检查 1278/2560 与 390px 下网格/列表/手机布局及浅色/深色截图. 截图放 `docs/work/T-20261224-01/shots/`.
6. 更新直接相关测试与 `test/runall.mjs`/`test/README.md` 登记; 同步 `ARCHITECTURE.md` 当前契约与 `BACKLOG.md` 记录.
7. 将日志与证据放任务目录, 写 `report.md` 和更新 `status.md`; 报告列出改动文件, 命令, 通过/失败数, 截图清单, 未解决事项.

验收标准:

- 5 处运行时路径统一输出彩色 SVG 照片相框, 无 `🖼` 文本, 正常图片与文件夹/视频/音频/其他图标不变.
- SVG 几何与颜色逐项符合最终定轨; `.ico-img` 固定 1em, 无 currentColor/--fg2/外部请求.
- 网格/列表/手机占位尺寸与位置正常, 不改变卡片尺寸, 列数, 行高; 浅色/深色可辨识.
- 新测试通过, `test/selftest.js` 及相关 UI/布局/静态/文档检查通过; `fwlint`, `commentlint`, `npm run check:doc` 通过; `git diff --check` 干净.

检查命令:

- `node test/imgplaceholder.mjs`
- `node test/selftest.js` (按该套件说明运行)
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --iso --only=setcheck,cardmenustyle,tmodel,spgrid,ovgrid,mobmenu,widecheck,cssvar,imgplaceholder` (按实际登记名调整并记录)
- `node test/fwlint.mjs`; `node test/commentlint.mjs`; `node test/runall.mjs --only=doc`

证据要求: 实测日志, 关键断言结果, 桌面 1278/2560 与 390px 截图, 浅色/深色对照, 报告与验收结论.

基线提交: `12f9096` (`HEAD == origin/main`, 改动前工作区干净).
