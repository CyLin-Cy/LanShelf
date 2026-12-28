# T-20261228-02 任务包

任务编号: T-20261228-02
任务名称: 全屏控件顶/底渐变黑边与进度条对比调整
基线提交: d30729d (T-20261226-03/T-04, T-20261227-01 与 T-20261228-01 改动在工作区, 均未提交)
负责人: lead
独立复核者: t0128-reviewer (只读, 只写 verdict.md)

## 目标

按用户 2026-12-28 认可的方案调整全屏控件渐变黑边:

1. 顶部 `.ov-top` 渐变不再直接铺在 53px/49px 的控件条上, 改由超出控件条高度的伪元素承载: 桌面 104px, 窄屏 (max-width:720px) 92px, 并计入顶部 safe-area. 颜色改为更缓的曲线:
   `rgba(0,0,0,.80) 0% -> rgba(0,0,0,.64) 32% -> rgba(0,0,0,.42) 55% -> rgba(0,0,0,.18) 78% -> transparent 100%`.
2. 底部渐变不再直接铺在 `.vctl-bar` 上, 改由 `.vctl` 根层底部背景承载 (根层 pointer-events:none, 不新增点击/悬停区域): 桌面 132px, 窄屏 140px. 桌面曲线:
   `.84 0% -> .68 35% -> .28 64% -> .10 80% -> 0 100%`;
   窄屏曲线: `.84 0% -> .72 35% -> .56 55% -> .24 78% -> 0 100%`.
3. 进度条对比: 轨道底色 `rgba(255,255,255,.24)` -> `.32`, 加 `box-shadow:0 0 0 1px rgba(0,0,0,.30)`; 缓冲段 `.36` -> `.46`; 已播放填充蓝色与滑块不变.
4. 不改控件条 padding/高度/点击区域, 不改按钮布局与自动隐藏逻辑, 不提交.

## 允许修改的文件

- `public/app.css`
- `test/playerstage.mjs`
- `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261228-02/**`

## 明确排除

- 不改 `public/index.html` 与 `public/parts.json` (无 JS 改动).
- 不改字幕位置/大小/自绘层逻辑 (T-20261227-01, T-20261228-01).
- 不改其他测试, 服务端, 配置; 不 commit/push.

## 验收标准

- 静态 CSS: `.ov-top::before` 与 `.vctl` 底部背景规则存在, 桌面/窄屏高度与曲线正确; `.ov-top`/`.vctl-bar` 不再直接带旧渐变; 轨道底色与描边存在.
- 浏览器 (headless Chrome, 临时隔离实例): 桌面全屏 1305x900 下顶栏伪元素高度 104px, `.vctl` 背景尺寸 132px, 顶栏/底栏自身高度仍 53px/84px; `elementFromPoint` 在顶栏渐变尾巴区/底栏渐变尾巴区命中视频而不是控件; 点击尾巴区仍触发视频播放暂停; 进度条轨道/缓冲/阴影计算值正确.
- 窄屏 (390x844): 顶栏伪元素 92px, `.vctl` 背景尺寸 140px, 底栏高度 112px.
- 定向回归与完整 `node test/runall.mjs --iso` 通过; 静态门禁全绿; 独立复核 [PASS].

## 检查命令

- `node test/playerstage.mjs`
- `node test/playercontrols.mjs`, `node test/subtitlepos.mjs`, `node test/selftest.js`
- `node test/runall.mjs --iso --only=subtitlepos,playercontrols,playerstage,selftest`
- `node test/fwlint.mjs` / `bomlint.mjs` / `commentlint.mjs` / `partlint.mjs` / `node test/runall.mjs --only=doc` / `git diff --check`

## 证据要求

- evidence 日志与本包 report.md 实测记录; verdict.md 由独立复核者只读复核后写入.

## 返工记录 (2026-12-28, 复核 D1)

独立复核者 t0128-reviewer 首轮结论 [RETURN]: 初版把顶/底渐变放在 `.ov-top::before` 与 `.vctl` 根层背景 (层叠上下文 z-index 2/4), 位于 `#vSubLayer` (z-index 1) 之上; 控件可见时底部渐变把 p=0 的低位字幕严重压暗 (1920x1080 纯白满屏时白字几乎融入暗带), 要求保持渐变数值/曲线/尺寸/点击穿透/控件高度不变, 理顺渐变与字幕层的 z-order 并补内容填满视口的亮/白底字幕可读性回归.

返工范围仍在本包允许文件内 (未改 `public/index.html`):

1. 渐变改由 `#viewer::before` (顶) 与 `#viewer::after` (底) 承载, `pointer-events:none; z-index:1`, 位于 stage video 之上, 自绘字幕层之下; 显隐分别跟随 `.vchrome-hidden` 与 `:has(.vctl.show)`.
2. 层叠顺延: `.vsub-layer` 2 < `.ov-top` 3 < `.nav` 4 < `.vctl` 5 < `.ov-link` 6 < `#vToast` 7 < `#vCancelled` 8 < `#vChoose` 9 (`.vmenu` 60 不变), 保持原控件/菜单/卡片的相对顺序.
3. `test/playerstage.mjs` 更新静态/计算样式断言, 新增 1920x1080 纯白满屏 p=0 与 p=100 像素回归 (CDP 截图 + 内置 PNG 解码, 校验白字峰值与背景压暗, 覆盖顶/底两个方向).

复核要求见 `verdict.md` 第 4.5 节; 返工后由 t0128-reviewer 复核并写 `verdict-r2.md` (不覆盖首轮 verdict.md).
