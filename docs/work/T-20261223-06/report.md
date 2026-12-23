# T-20261223-06 报告

日期: 2026-12-23

## 交付

- 样板: `test-manual/card-truncate-proto-2026-12-23/index.html`
- 验证: `test-manual/card-truncate-proto-2026-12-23/verify.mjs`
- 数据: `test-manual/card-truncate-proto-2026-12-23/metrics.json`
- 截图: `test-manual/card-truncate-proto-2026-12-23/shots/`
- 说明: `test-manual/card-truncate-proto-2026-12-23/README.md`

## 样板内容

三栏并排, 同一 29 位数字文件夹名, 每栏包含手机小号, 中号, 大号三档卡片:

- A 改前现状: 三档 `⋮` 都在文字区右下角, 保留两层右侧内边距.
- B 推荐分档: 小号 `⋮` 移到缩略图右上角, 标题使用整行; 中号和大号保留右下角 `⋮`, 合并重复右内边距.
- C 可选统一: 三档 `⋮` 都移到缩略图右上角, 三档标题和日期都使用整行宽度.

v2 更新 (2026-12-23 12:36):

- 甲方选定 C 三档统一, 并确认桌面端不改, 仅针对移动端.
- 甲方认为 v1 圆形悬浮按钮与现有设计不搭配; v2 改为参照现有角标设计.
- 悬浮 `⋮`: `20px x 18px`, `border-radius:4px`, `background:rgba(0,0,0,.66)`, `color:#cfd8e3`, `right:5px`, `top:5px`; 保留 `30px x 30px` 透明热区及悬停/按下加深态.
- 面板底部增加 `JPG` 类型角标, `12:34` 数值角标, 新 `⋮` 按钮的并排样式参照.

v3 更新 (2026-12-23 12:52):

- 甲方反馈 v2 单款"一般般", 要求设计多款样式供挑选.
- 新增 `test-manual/card-truncate-proto-2026-12-23/styles.html` 五款样式选款板.
- 五款分别为: 01 角标同款, 02 白底浮钮, 03 蓝色描边, 04 蓝色实底, 05 玻璃深胶囊.
- 每款含 `2.5x` 放大样片, 实际尺寸 `80.8px` 小号卡和 `166.5px` 大号卡, 浅灰/亮图/暗图三种背景样片.
- 默认高亮并实时预览 02 白底浮钮; 点击任一款式或"选用此款"后, 下方 361px 手机预览三档同步切换.
- 五款均保持 C 布局与 `30px x 30px` 热区, 热区完整在卡片内部且不压标题.

默认视口 `361px`; 可切换 `320` / `361` / `390` / `412`; 可勾选显示 `30px` 触控热区.

## 验证结果

命令:

```powershell
node test-manual/card-truncate-proto-2026-12-23/verify.mjs
```

实际输出: `RESULT pass=33 fail=0`.

v3 样式选款板验证命令:

```powershell
node test-manual/card-truncate-proto-2026-12-23/verify-styles.mjs
```

实际输出: `RESULT pass=29 fail=0`.

- 五款样式都渲染并通过尺寸, 圆角, 底色, 字色核对.
- 五款按钮的 `30px x 30px` 热区均完整落在卡片内且不压标题.
- 五款在三张背景样片上的外观一致.
- 款式 5 的 `backdrop-filter: blur(8px)` 生效.
- 逐一点击款式 1, 3, 4, 5 后, 361px 实时预览三档同步切换并通过相同规格断言.

v4 最终决定 (2026-12-23 13:22):

- 甲方决定不做新按钮设计, 直接使用现有 `⋮` 控件样式.
- 最终组合: C 三档统一布局 (仅移动端) + 现有 `.list-more.card-more` 手机视觉.
- `index.html` 的 B 小号与 C 三档已去掉 v2 角标同款底板与阴影, 改回透明底, `var(--fg3)` 灰色三点, `20px x 20px`, `border-radius:6px`, `font-size:14px`, `line-height:1`, 无投影.
- 悬停与按下恢复为现有 `background:var(--bg3); color:var(--fg)`.
- 位置仍是缩略图右上角 `right:5px`, `top:5px`; `30px x 30px` 透明热区完整在卡片内且不压标题.
- v3 五款样式候选全部未采用; `styles.html` 仅作为历史候选留档.
- 更新后 `verify.mjs` 实测: `RESULT pass=32 fail=0`.
- 生产代码, 生产样式, 8787 服务均未改动.

v6 试用 (2026-12-23 13:44):

- 甲方指定参考高级设置共享文件夹分区的 `[所有人可见]` 角标设计 `⋮` 控件, 先改样板.
- 读取生产样式 `.sp-fthumb .tag` / `.sp-frow .who .tag` 与移动端覆盖: 实底 `var(--bg3)`, 实线边 `var(--line)`, 字色 `var(--fg2)`, `border-radius:6px`, 无投影; 可点角标悬停转 `var(--bg2)` + `var(--line-hover)` + `var(--fg)`.
- `index.html` C 三档按钮更新为: `26px x 25px`, `border:1px solid var(--line)`, `border-radius:6px`, `background:var(--bg3)`, `color:var(--fg2)`, `font-size:16px`, `font-weight:400`, `line-height:1`, `box-shadow:none`, 无 `backdrop-filter`.
- 白天主题实测: 底 `rgb(234,238,245)` (#eaeef5), 边 `rgb(215,222,232)` (#d7dee8), 字 `rgb(90,102,117)` (#5a6675).
- 位置仍为缩略图右上角, `30px x 30px` 透明热区完整在卡片内且不压标题.
- A/B 保持现有 `⋮` 样式作对照; 标题截断宽度仍为 C 方案 `9 / 13 / 20` 位.
- 更新后 `verify.mjs` 实测: `RESULT pass=33 fail=0`.
- 生产代码, 生产样式, 8787 服务均未改动.

v5 试用 (2026-12-23 13:36):

- 甲方看 v4 样板后仍觉一般, 询问推荐 `⋮` 设计.
- 推荐"奶白玻璃胶囊按钮", 甲方同意先做样板, 暂不动项目.
- `index.html` C 三档按钮更新为: `26px x 22px`, `border-radius:11px`, `background:rgba(255,255,255,.78)`, `backdrop-filter:blur(10px) saturate(1.25)`, 内高光 + 外细边 + 轻投影, `color:#3568a8`, `font-size:15px`, `font-weight:600`.
- 悬停底色 `rgba(255,255,255,.94)`, 点阵转 `#2f7ae5`; 按下底色 `rgba(240,247,255,.98)`, `scale(.96)`.
- A/B 全部按钮及 B 小号悬浮按钮保持现有 `⋮` 样式作参照.
- 位置仍为缩略图右上角, `30px x 30px` 透明热区完整在卡片内且不压标题.
- 更新后 `verify.mjs` 实测: `RESULT pass=33 fail=0`.
- 生产代码, 生产样式, 8787 服务均未改动.

361px 实测:

| 档位 | A 改前名称槽 / 可见位数 | B 推荐名称槽 / 可见位数 | C 统一名称槽 / 可见位数 |
| --- | --- | --- | --- |
| 小号 | 36.3px / 5 位 | 64.3px / 9 位 | 64.3px / 9 位 |
| 中号 | 48.3px / 6 位 | 66.3px / 9 位 | 92.3px / 13 位 |
| 大号 | 105.5px / 14 位 | 123.5px / 16 位 | 149.5px / 20 位 |

- 三套三档卡片均为 `1:1`.
- 所有 `⋮` 均保留 `30px x 30px` 触控热区.
- 所有 `30px` 热区均完整落在卡片内部.
- 热区均不与标题文字区重叠.
- 仍使用右下角按钮的档位, 文字边界与热区之间约留 `4px`.
- `320px`, `390px`, `412px` 切换后同样保持 `1:1` 且热区不与标题重叠.
- B/C 悬浮按钮的底色, 字色, 圆角与现有类型角标一致, 尺寸 `20px x 18px`, 距卡片外缘约 `6px`.

## 注意

- 样板只用于方案对比, 未修改 `public/app.css`, `public/index.html` 与生产页面.
- 样板字体为 Windows `Segoe UI`; 改前小号和中号可见位数与手机截图一致, 大号样板为 14 位, 手机截图是 13 位, 约 1 位差异来自字体宽度.
- `390px` 及以上小号可能自动增加列数而变窄, 属现有手机 `1fr` 网格行为.
