# T-20261223-07 报告

日期: 2026-12-23

## 1. 实施内容

仅修改 `public/app.css` 产品样式, 不改 HTML/JS/server. 仅 `<=720px` 生效.

### 1.1 手机网格三档菜单按钮

- 选择器: `body.grid-s .card-more, body.grid-m .card-more, body.grid-l .card-more`.
- 位置: 缩略图右上角 `top:5px; right:5px; bottom:auto; z-index:2`; `.meta` 在手机网格置 `static`, 按钮以 `.card` 为定位祖先.
- 外观: 22x20px, `border-radius:6px`, `background:rgba(18,28,43,.56)`, `color:#f4f8ff`, `font-size:13px`, `line-height:1`.
- 材质: `box-shadow:inset 0 0 0 1px rgba(255,255,255,.3),0 2px 6px rgba(10,16,26,.28)`; `backdrop-filter:blur(8px) saturate(1.15)` 及 `-webkit-` 同值.
- 交互: `:hover` / `:focus-visible` 背景 `rgba(18,28,43,.72)` 白点, 内描边 .38 + 外投影 `0 3px 8px rgba(10,16,26,.32)`; `:active` 背景 `rgba(18,28,43,.84)` 白点.
- 热区: `::after` 仍为 30x30px 居中透明热区.

### 1.2 标题与日期整行

- `body.grid-s .meta`: `position:static; padding:4px 8px 5px 6px`.
- `body.grid-m .meta, body.grid-l .meta`: `position:static; flex:0 0 auto; padding:4px 8px 5px 6px`.
- `body.grid-s/m/l .meta .name`: `padding-right:0`.
- `body.grid-s/m/l .meta .sub`: `padding-right:0`; 大号 `sub` 保持单行排列.
- 原小号隐藏副信息, 中号隐藏"文件夹"字样保持不变.
- 361px 三档卡宽约 80.8/109/166.5px; 名称槽 = 卡宽 - 16px (2px 边框 + 6px 左 + 8px 右), 约 64.8/93/150.5px; 原为约 36.3/48.3/105.5px.

### 1.3 窄屏 <=400px 规则收窄

- 原 `body.list-s .list-more, body.list-m .list-more, body.list-l .list-more` 会同时命中卡片按钮, 将 22x20 覆盖成 24x24.
- 收窄为 `body.list-s .li .list-more, ...`, 只作用于列表行; 卡片在 <=400px 仍为 22x20; 列表行保持原 24x24.

### 1.4 明确未改

- 桌面 `>720px`: 按钮仍 `.list-more.card-more` 透明灰点 24x24 在文字区右下角, `.meta` relative, 名称 padding-right 22/26px 不变.
- 手机列表视图, 共享文件夹 `.sp-fmore` / `.sp-fgrid`, 业务 JS 均未改.
- 真实 8787 服务未重启; 已确认 `GET /app.css` 返回新规则.

## 2. 验证结果

新增回归 `test/cardmenustyle.mjs` 并登记到 `test/runall.mjs` (default + ui 组) 与 `test/README.md`.

- `node test/cardmenustyle.mjs` -> `39 通过 / 0 失败`, 7.5s. 覆盖:
  - 361px 三档: 22x20/r6/深蓝56%/浅色三点/blur8px/内描边+外投影/右上角约6px.
  - 30x30 热区完整在卡片内且不压标题/副信息.
  - `.meta` static, 右8px, name/sub padding-right 0, 名称槽=卡宽-16.
  - 卡宽约80.8/109/166.5 且 1:1; 中/大号副信息行文字完整显示.
  - 桌面1280三档仍原透明灰点24x24在文字区右下角, meta relative, 名称让位22/26.
  - 361px 列表行按钮仍原24x24透明样式.
- `node test/tmodel.mjs` -> `28 通过 / 0 失败`.
- `node test/mobmenu.mjs` -> `通过 134 / 失败 0`; 主页卡片右上 `⋮` 点击菜单与重建关闭均正常.
- `node test/runall.mjs --tier=quick` -> `COUNTS selected=9 passed=9 failed=0`.
- `node test/runall.mjs --only=setcheck,mobilecheck,widecheck,landscapecheck,cssvar,cardmenustyle`:
  - mobilecheck 48/0, widecheck 52/0, landscapecheck 33/0, cssvar 8/0, cardmenustyle 39/0.
  - 非隔离 setcheck 连真实 8787 时 664/2, 失败为 `浮层列出了盘符 -> cards=0` 与 `桌面双击卡片 -> no-card`, 因真实实例 folders 夹具为空; 非样式失败.
- `node test/runall.mjs --iso --only=setcheck` -> `666 通过 / 0 失败` (隔离实例带合成根).
- `node test/tierlint.mjs` -> `108 通过 / 0 失败`.
- `node test/runall.mjs --only=doc` -> `COUNTS selected=6 passed=6 failed=0` (最终 fwlint 775 文件零全角, commentlint 0 违规).
- 真实服务 8787 `GET /app.css` 已返回新规则, 无需重启.

日志: `cardmenustyle.log`, `tmodel.log`, `mobmenu.log`, `setcheck-iso.log`, `quick.log`, `subset.log`.

## 3. 视觉证据

- `shots/mobile-361-grid-s.png`: 361px 小号真实生产页面, 长数字文件夹名, 玻璃胶囊按钮在缩略图右上.
- `shots/mobile-361-grid-m.png`: 中号, 标题与日期完整行.
- `shots/mobile-361-grid-l.png`: 大号, 标题与日期完整行.

## 4. 注意与残余

- `[实测]` 在临时实例 + headless Chrome 361x794 与 1280x900 完成验证; 未做真机 Via 实拍. 真实 8787 已直接返回新 CSS, 刷新页面即可生效.
- 浏览器不支持 `backdrop-filter` 时, 仍有 `rgba(18,28,43,.56)` 半透明深底与浅色三点, 按钮可读.
- 本轮未创建 git 提交或推送.
