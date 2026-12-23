# T-20261224-01 员工报告

任务编号: T-20261224-01

负责人: icon-dev

基线提交: 12f9096 (改动前工作区干净; 仅 docs/work/T-20261224-01/ 未跟踪)

当前状态: 实施与自测完成, 待 lead 验收与提交

## 1. 交付摘要

按任务包 `brief.md` 与桌面定轨计划完成彩色内联 SVG "照片相框" 落地:

- `public/index.html` 新增唯一图形常量 `IMG_PLACEHOLDER_SVG` 与统一出口 `iconHtml` / `iconSpan('image')`.
- 5 处运行时图片占位全部改走统一出口, `public/index.html` 全文件不再出现 U+1F5BC 图片占位 Emoji.
- `public/app.css` 新增 `.ico-img` 规则, 固定 `display:block;width:1em;height:1em;flex:0 0 auto`, 不依赖 `currentColor` / `--fg2` / 外部资源.
- 新增 `test/imgplaceholder.mjs` 真实服务 + headless Chrome 回归 (207 通过 / 0 失败), 并登记到 `test/runall.mjs` 与 `test/README.md`.
- 同步 `docs/current/ARCHITECTURE.md` 第 7 节当前契约与 `docs/current/BACKLOG.md` 第 0 节记录.
- 未改 `server.js`, `src/`, 配置, 数据, 真实 8787, 桌面计划/样板; 未实施 T-20261224-02; 未创建 git 提交, 未推送.

## 2. 改动文件清单

| 文件 | 改动 |
| --- | --- |
| `public/index.html` | 新增 `IMG_PLACEHOLDER_SVG` 与 `iconHtml`, 改造 `iconSpan`; 替换 5 处图片占位. CRLF 22799 -> 22804 (+5 行), 裸 LF 0, 裸 CR 0, 无 BOM. |
| `public/app.css` | `.thumb .ico` 之后新增 1 行注释与 `.ico-img{display:block;width:1em;height:1em;flex:0 0 auto}`. 未改 `.ico` 字号变量, 占位容器, 卡片/列表布局. |
| `test/imgplaceholder.mjs` | 新增回归套件, 207 条断言, 覆盖静态定轨, 统一出口, 5 处回退路径, 正常图片/非图片图标不变, 1278/2560/390 布局, 浅色/深色截图. |
| `test/selftest.js` | 仅更新 2 行注释中的旧占位描述: 图片占位改为 SVG 图标, `iconSpan('image')`. 断言未改. |
| `test/runall.mjs` | SUITES 新增 `imgplaceholder` (base:false); ui 分组加入 `imgplaceholder`. |
| `test/README.md` | 测试表新增 `imgplaceholder.mjs` 行, 位于 `cardmenustyle.mjs` 之后. |
| `docs/current/ARCHITECTURE.md` | 第 7 节新增图片占位彩色内联 SVG 契约条 (1 行). CRLF 221 -> 222, 裸 LF 0. |
| `docs/current/BACKLOG.md` | 第 0 节新增 T-20261224-01 实测记录 (1 行). |
| `docs/work/T-20261224-01/report.md` | 本报告. |
| `docs/work/T-20261224-01/status.md` | 更新为 review 待验收. |
| `docs/work/T-20261224-01/shots/*.png` | 12 张浅色/深色截图. |
| `docs/work/T-20261224-01/*.log` | 实测日志. |

只读范围保持未改: `server.js`, `src/`, 其他生产源码, 其他任务包, 桌面计划与样板. 工作区中另有未跟踪的 `docs/work/T-20261224-02/` 属其他任务, 未触碰.

## 3. 实现细节

### 3.1 统一出口

`public/index.html` 主脚本在 `iconSpan` 之前新增:

- `const IMG_PLACEHOLDER_SVG = '<svg class="ico-img" viewBox="0 0 48 48" aria-hidden="true" focusable="false">...8 个图元...</svg>';`
- `const iconHtml = (ch) => (ch === 'image' ? IMG_PLACEHOLDER_SVG : esc(ch));`
- `iconSpan(ch)`: 创建 `span.ico`; `ch === 'image'` 时 `s.innerHTML = iconHtml(ch)`, 其他字符保持 `s.textContent = ch`.

`iconHtml` 采用顶层 `const` 箭头函数 (与 `esc` / `fileUrl` / `thumbUrl` 同形态), 不新增顶层 `function` 声明, 因此 `public/parts.json` 的 702 个顶层函数清单无需变化, 也未修改任务包允许范围外的 `public/parts.json`.

### 3.2 五处运行时替换

| 路径 | 改后行为 |
| --- | --- |
| `listImageThumb` onerror | `this.replaceWith(iconSpan('image'))`, 不再替换为文本节点 |
| `thumbBox` 无背景图图片分支 | `iconHtml('image')` 拼入 `<span class="ico">...</span>` |
| `cardImageThumb` 原图分支 onerror | `this.replaceWith(iconSpan('image'))` |
| `cardImageThumb` 缩略图分支 onerror | `this.replaceWith(iconSpan('image'))` |
| `coverFallback` | `iconSpan('image')`; 保持先 dims 占位, 再试原图, 原图失败才最终落 SVG 的链路 |

`public/index.html` 中 `<svg class="ico-img"` 仅出现 1 次 (常量定义内); `iconSpan('image')` 4 处, `iconHtml('image')` 1 处; 无 U+1F5BC.

### 3.3 样式

`public/app.css` 新增:

```css
.ico-img{display:block;width:1em;height:1em;flex:0 0 auto}
```

- 位于 `.thumb .ico` 规则之后, 继承 `.ico` 字号: 桌面网格 46/54/68px, 列表 18/20/30px, 手机网格 24/28/34px.
- 颜色全部由 SVG 内部固定填充决定, 规则中无 `currentColor`, `--fg2`, 背景或边框.
- `.thumb .ico` 的 `opacity:.9` 继续生效; `.thumb` 与 `.li .mini` 的 flex 居中, `.sp-fthumb` 的 inline-block 居中不变.

## 4. 实测结果

| 命令 | 结果 | 日志/证据 |
| --- | --- | --- |
| `node test/imgplaceholder.mjs` | 207 通过 / 0 失败, exit 0 | `docs/work/T-20261224-01/imgplaceholder-run3.log` |
| `node test/selftest.js` | 284 PASS / 0 FAIL, exit 0 | `docs/work/T-20261224-01/selftest.log` |
| `node test/runall.mjs --tier=quick` | 9/9 通过, exit 0 (4.6s) | `docs/work/T-20261224-01/quick.log`, `quick-final.log` |
| `node test/runall.mjs --iso --only=setcheck,cardmenustyle,tmodel,spgrid,ovgrid,mobmenu,widecheck,cssvar,imgplaceholder` | 9/9 套件通过, exit 0 (8m06s) | `docs/work/T-20261224-01/ui-subset.log` |
| `node test/fwlint.mjs` | 791 文件 (报告落盘后), 零全角, exit 0 | 见 quick-final/doc-final 输出 |
| `node test/commentlint.mjs` | 扫描 170 文件, 违规 0 处, exit 0 | 见 quick/doc 输出 |
| `node test/partlint.mjs` | 3 项通过, 0 处违规, exit 0 | 见 quick/doc 输出 |
| `node test/runall.mjs --only=doc` | 6/6 通过, exit 0 (4.0s) | `docs/work/T-20261224-01/doc.log`, `doc-final.log` |
| `node test/syncaliascheck.mjs` | 11 通过 / 0 失败, exit 0 | `docs/work/T-20261224-01/syncaliascheck.log` |
| `git diff --check` | exit 0, 无空白错误 | 见第 7 节复跑 |

隔离 UI 子集各套件明细 (来自 `ui-subset.log`):

- `setcheck` 666/0
- `cardmenustyle` 39/0
- `tmodel` 26/0
- `spgrid` 44/0
- `ovgrid` 99/0
- `mobmenu` 134/0
- `widecheck` 52/0
- `cssvar` 8/0
- `imgplaceholder` 207/0

### 4.1 行尾与编码核对

`[实测]` 改动后 `public/index.html`: bytes 1365196, CRLF 22804, 裸 LF 0, 裸 CR 0, 无 BOM. 改动前基线: bytes 1364172, CRLF 22799, 裸 LF 0, 裸 CR 0. 新增 5 行来自统一出口注释与常量, 其余替换均等行数, 未重排全文件.

`[实测]` `docs/current/ARCHITECTURE.md`: CRLF 221 -> 222, 裸 LF 0, 裸 CR 0, 无 BOM.

## 5. `test/imgplaceholder.mjs` 覆盖明细

自起隔离服务 (PORT 8957, CDP 9397), 临时 data/cache/log/localappdata, `SHARP_DISABLE=1`, 临时共享根 "数据" 含:

- `sub_empty/` 空文件夹
- `sub_badcover/cover.jpg` 损坏图片 (文件夹自动封面)
- `坏图.jpg` 损坏图片
- `好图.png` 运行期纯 Node 生成的 160x120 有效 PNG
- `片子.mp4` 非视频字节
- `歌曲.mp3` 非音频字节
- `说明.txt` 文本

覆盖分组:

1. 静态源码与定轨 SVG: 无 U+1F5BC; 常量唯一; 与定轨最终 SVG 逐字一致; 8 个图元齐全; 无 currentColor/--fg2/var()/url()/http/xlink/href/image/foreignObject; `.ico-img` 规则唯一且不含 currentColor/--fg2/背景/边框; 统一出口计数.
2. 运行时统一出口: `iconSpan('image')` 返回 `span.ico` 内含 1 个 `svg.ico-img`, 无文本, 两次调用返回独立 DOM; `iconSpan('🎬')` 保持文本; `iconHtml` 对 image/🎬/📁/🎵/📄 与转义字符行为; `thumbBox` 在 `thumbBgUrl` 临时置空时图片返回内联 SVG, 视频仍 🎬, 文件夹仍 📁 + data-lazycover, 其他仍 📄, 有背景时仍只给属性; `cardImageThumb` 缩略图/原图模板与 `listImageThumb` 模板均含 `iconSpan('image')`; `coverFallback` 源码无旧 Emoji, 仍先请求 `/api/dims`.
3. 桌面网格缩略图分支 (`browseSource=thumb`):
   - 坏图.jpg `/api/thumb` 真实返回 >=400, onerror 后 `.thumb .ico > svg.ico-img`.
   - 逐项计算样式断言: 外框 2/5/44/38 r5.5 `rgb(255,247,230)` 描边 `rgb(216,197,157)` 1.4px; 内画面 5.5/8.5/37/25.5 r3 `rgb(105,201,255)`; 太阳 cx34 cy15.5 r4.2 `rgb(255,211,79)`; 高光 cx33.2 cy14.7 r2.6 `rgb(255,229,140)` opacity 0.85; 远山路径 `rgb(91,127,227)`; 左近景 `rgb(73,189,114)`; 右近景 `rgb(62,170,106)`; 底部短线 18.5/38/11/1.8 r.9 `rgb(216,197,157)` opacity 0.75.
   - 46px 字号下 SVG 46x46, 在 `.thumb` 居中; 卡片/缩略图尺寸与同格 `说明.txt` 一致.
   - 好图.png 正常缩略图加载 (naturalWidth > 0), 无 `.ico`/`.ico-img`.
   - sub_empty 仍 📁, 片子.mp4 失败后仍 🎬, 歌曲.mp3 仍 🎵, 说明.txt 仍 📄, 均无 SVG 占位.
   - 封面回退链: MutationObserver 记录到 `SPAN.ico:📁` -> `IMG:thumb` -> `SPAN.ico:svg` -> `IMG:file` -> `SPAN.ico:svg`; 网络记录 `/api/dims?rel=...cover.jpg` 与 `/file?rel=...cover.jpg` (200, 浏览器解码失败); 最终 `.ico-img` 无残留 img.
4. 桌面网格原图分支 (`browseSource=original`, 通过真实 `POST /api/thumbcache {action:'browse',source:'original'}` 切换):
   - 坏图.jpg 请求 `/file?rel=...` 返回 200, 解码失败触发 onerror -> `.ico-img`.
   - 好图.png 通过 `/file` 直接加载成功, 不出现占位.
5. 桌面 1278 与 2560 三档布局:
   - 网格 s/m/l 列数: 1278 = 6/4/3, 2560 = 12/8/6; 卡片 1:1 且与同格参考卡片等尺寸; SVG 宽高 = `.ico` 字号 46/54/68; 居中; 无横向溢出.
   - 列表 s/m/l: `.mini` 内 `.ico-img`; SVG 宽高 = `.mini` 字号 18/20/30; 居中; 行高与参考行一致 (60/70/112px); display block; 无溢出.
6. 浅色/深色截图: 1278 网格 s 与列表 m, 2560 网格 m 与列表 l, 共 8 张桌面截图; PNG 尺寸与视口一致.
7. 手机 390px (Android Chrome UA, mobile viewport 390x844, dpr 2):
   - `THUMB_NO_IMG === true`.
   - 直接调用 `thumbBox` (临时将 `thumbBgUrl` 置空): 图片返回 `<span class="ico"><svg class="ico-img" ... viewBox="0 0 48 48">`, 无旧 Emoji; 视频仍 🎬.
   - 网格三档列数 5/3/2; 坏图卡片无 img/video/audio, 仅背景图; 卡片 1:1; 无横向溢出; 文件夹 📁 字号 24/28/34 不变; 音频 🎵, 其他 📄 不变.
   - 列表三档: 坏图行无媒体节点, 仅背景图; 行高与参考行一致; 无横向溢出.
   - 手机浅色/深色截图: 网格 m 与列表 m, 共 4 张 (780x1688).
8. 全程无 JS 异常; 所有请求均指向本机隔离实例, 无外部图标请求.

## 6. 截图清单

目录: `docs/work/T-20261224-01/shots/`

| 文件 | 尺寸 | 说明 |
| --- | --- | --- |
| `desktop-1278-grid-s-light.png` | 1278x900 | 1278 网格小号浅色; 可见 📁 / 彩色照片相框 / 🎵 / 正常图片 / 🎬 / 📄 |
| `desktop-1278-grid-s-dark.png` | 1278x900 | 1278 网格小号深色 |
| `desktop-1278-list-m-light.png` | 1278x900 | 1278 列表中号浅色; 坏图与坏封面行为彩色照片相框 |
| `desktop-1278-list-m-dark.png` | 1278x900 | 1278 列表中号深色 |
| `desktop-2560-grid-m-light.png` | 2560x1100 | 2560 网格中号浅色 |
| `desktop-2560-grid-m-dark.png` | 2560x1100 | 2560 网格中号深色 |
| `desktop-2560-list-l-light.png` | 2560x1100 | 2560 列表大号浅色 |
| `desktop-2560-list-l-dark.png` | 2560x1100 | 2560 列表大号深色 |
| `mobile-390-grid-m-light.png` | 780x1688 | 390 手机网格中号浅色 (dpr 2) |
| `mobile-390-grid-m-dark.png` | 780x1688 | 390 手机网格中号深色 |
| `mobile-390-list-m-light.png` | 780x1688 | 390 手机列表中号浅色 |
| `mobile-390-list-m-dark.png` | 780x1688 | 390 手机列表中号深色 |

目视检查 `[实测]`:

- 桌面浅色与深色: 彩色照片相框与左右 `📁` / `🎬` / `🎵` / `📄` 的体量和配色协调; 浅色卡片底上奶油色相框靠描边仍清晰可辨, 深色底上蓝天/太阳/绿山可辨识.
- 桌面列表 18/20/30px 档位: 坏图与坏封面行显示彩色相框, 行高与相邻行一致, 无撑高或错位.
- 手机网格/列表: 三档卡片与行布局正常; 无媒体节点进入缩略区.
- 截图顶部出现 `SHARP_DISABLE 已设置, 图片缩略图强制使用 Windows 自带引擎` 提示条, 来自测试实例 `SHARP_DISABLE=1` 与未安装 sharp 的环境, 与本次图标改动无关.

## 7. 与任务包/交接描述的差异说明

1. 任务包与 lead 消息提到 `test/syncaliascheck.mjs` 有 CRLF 行数基线; `[读码 + 实测]` 当前基线 12f9096 的 `test/syncaliascheck.mjs` 已是 SyncBus 行为测试, 没有 CRLF 基线断言; 实跑 11/0. 因此未修改该文件; 行尾改用直接字节统计核对 (见 4.1).
2. `iconHtml` 使用顶层 `const` 箭头函数, 不新增 `function` 声明, 以保持 `public/parts.json` (不在允许修改范围) 不变; `partlint` 702 顶层函数对账通过.
3. 手机真实页面中图片条目的 `thumbBgUrl` 始终返回非空 URL, 实际卡片走背景图路径且无子元素; `thumbBox` 的图片无背景图分支通过手机 UA 页面内直接调用并临时置空 `thumbBgUrl` 覆盖, 与任务包 "手机 `thumbBox` 无背景图" 口径一致.
4. 桌面计划/样板保持只读未改; 真实 8787 未被访问或重启.

## 8. 未解决事项与残余

- 待 lead 验收并决定提交; 当前改动未提交, 未推送.
- 真机 Via / 其他移动内核未做人工目视复验; 本次移动端为 headless Chrome 390px 模拟.
- 手机端图片缩略图失败时现有实现仍以背景图显示, 不绘制占位图标 (与桌面 `<img>` onerror 路径不同, 本次未改变该行为); 仅 `thumbBox` 无背景图分支已替换为新 SVG.
- 截图中的 `SHARP_DISABLE` 提示条仅属测试环境.
- `docs/current/ARCHITECTURE.md` 中旧条目里的历史 CRLF 数字属于历史记录, 未回写; 当前行尾与函数清单以本报告实测为准.
