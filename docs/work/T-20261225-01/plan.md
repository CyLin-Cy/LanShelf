# 整改方案: 灯箱字幕菜单三项控件尺寸调整

文档属性: 整改方案(已立案, 未实施)
任务编号: T-20261225-01
当前状态: confirmed(方案已确认, 未实施)
确认记录: 2026-12-25 用户确认 Q1-Q8 全部按推荐方案定稿; 仅记录, 未实施
复核记录: 2026-12-26 聚焦复核通过, 无阻塞修订; 结论见第 11 节; 未实施
当前负责人: 未指派(建议 lead)
基线提交: a0f0b286c23a7d8089c7e638cbff48c378ffba6e (main, 2026-12-24)
最后更新时间: 2026-12-26
计划存放: C:\Users\CyLin\Desktop\12.25\整改方案-灯箱字幕菜单三项控件尺寸调整.md

## 0. 立案说明

2026-12-25 用户要求: 针对灯箱 `#vSubMenu` 底部三项控件(字幕延迟, 字幕位置, 字幕字号)在"仅字幕"场景下文字贴住控件外框的问题立案, 把推荐方案与可选微调的改动计划, 改动细节全部写入计划文档, 并先立案, 不动手.

本阶段只创建本计划文档, 不修改 `E:\LanShelf` 仓库内任何文件, 不提交, 不推送, 不重启服务. 当前仓库基线 `a0f0b28`, 生产代码未变; 工作区有未跟踪的 `docs/work/T-20261226-01/` 任务包(T-02 正式化产生), 尚无 `docs/work/T-20261225-01/` 任务包. 后续实施时再按仓库规则建立 `docs/work/T-20261225-01/` 任务包并落盘报告与验收.

## 1. 结论摘要

- 问题不是"字幕"和"字幕/音轨"使用了两套面板. DOM 只有一个 `#vSubMenu`, CSS 只有一份 `.ov-submenu`; 差别来自 `width:max-content` 按当前菜单里最宽的一行决定面板宽度.
- "字幕/音轨"场景里长音轨名(例如 `[1] 中文 国语 AAC 1.0 默认`)把面板撑宽, 三项控件作为纵向 flex 子项被拉伸, 三格各约 58px, 文字两侧约 14-15px 余量.
- "仅字幕"场景里最宽的一行就是三项控件自己, 面板宽度收缩到控件自然宽度(约 117px, 有滚动条约 125px), 三格各约 35px, `-0.5s` / `+0.5s` 两侧只剩约 2-4px, 看起来贴住外框.
- 推荐核心改动 C1: 只改 `public/app.css`, 给 `.ov-submenu .vseg` 增加最小宽度 `min-width: min(168px, calc(100vw - 44px))`. 三格各约 56px, 纯字幕面板外宽约 178px(有滚动条约 186px), 有音轨场景不受影响.
- 纳入本次计划的可选微调:
  - O1: 手机段(视口宽度 <= 720px)把灯箱字幕菜单内所有按钮行高统一从 38px 提到 44px, 三项分段控件与普通行保持一致, 不只加高三项控件.
  - O2: 标题行 `.ov-submenu .vhead` 的底部内边距从 2px 提到 4px, 标题与下方控件之间的垂直间距从 3px 增到 5px, 改善纵向呼吸感.
- 不改: `public/index.html` 的三项控件 DOM/JS/ARIA, `.ov-submenu` 的 `width:max-content` 与 `max-width:260px`, 字号 13px, 分段按钮左右 padding 6px, 桌面行高 32px, 滚动条宽度 8px, 其他菜单的 38px 手机行高.
- 本计划未执行任何改动; 文中"改动后数值"除注明外为临时 HTML 加载真实 `app.css` 的实测或按 CSS 公式推算, 实施时须用真实页面与回归测试复核.

## 2. 缘起与现场证据

### 2.1 用户提供的截图证据

- `C:\Users\CyLin\Desktop\字幕.PNG` (1305x1392): 仅字幕场景, 顶部文件 `金无问.2023.BluRay.1080p.Remux.AVC.TrueHD.7.1.2-SONYHD.mkv`, 外挂字幕 22.srt 至 53.srt 等共 53 条. 绿色圈出菜单底部三项控件, 面板很窄, `-0.5s` 与 `+0.5s` 几乎贴住分段框左右边.
- `C:\Users\CyLin\Desktop\字幕 音轨.PNG` (234x442): 字幕/音轨场景, 含"内置音轨(2 条)"与"内置字幕(1 条)". 绿色圈出底部同样三项控件, 面板较宽, 文字与分段框之间有明显留白.
- 两张图是同一颗顶栏按钮 `#vSub` 打开的同一个面板 `#vSubMenu`, 不是两套面板.

### 2.2 当前代码事实 [读码]

| 位置 | 当前内容 | 作用 |
| --- | --- | --- |
| `public/index.html:949` | `<div class="vmenu ov-submenu" id="vSubMenu" role="menu" aria-label="字幕" hidden></div>` | 全仓唯一的字幕菜单面板, `aria-label` 固定为"字幕" |
| `public/index.html:918` | `<button class="ov-open ov-sub" id="vSub" ...>` | 灯箱顶栏唯一的字幕/音轨入口按钮 |
| `public/index.html:6006-6053` | `applySubsInfo(info)` | 只按可用轨道把按钮正面文字改为"字幕"/"音轨"/"字幕/音轨", 不切换面板 |
| `public/index.html:6090-6261` | `renderSubMenu()` | 每次打开重画 `#vSubMenu` 的 innerHTML; 音轨, 内置字幕, 外挂字幕, 关闭字幕, 三项控件都在这一个面板里 |
| `public/index.html:6202-6253` | `SUB_DELAY_SEG` / `SUB_LINE_SEG` / `SUB_FONT_NAME` | 三项控件输出三个 `.vseg`, 每行三格 |
| `public/app.css:291-293` | `.vmenu{position:fixed;...;padding:4px;display:flex;flex-direction:column;gap:1px}` | 面板基础外壳, 纵向 flex, 内边距 4px, 子项间距 1px |
| `public/app.css:295` | `.vmenu button{...height:32px;padding:0 12px;...font-size:13px;...}` | 桌面菜单按钮行高 32px, 字号 13px |
| `public/app.css:312` | `.vmenu .vhead{font-size:11px;color:var(--fg3);padding:6px 12px 2px;...}` | 标题行样式, 底部内边距 2px |
| `public/app.css:321` | `.vmenu .vhead .vv{color:var(--fg2);margin-left:5px}` | 标题后当前值读数间距 5px |
| `public/app.css:345-348` | `.vmenu .vseg{display:flex;flex:0 0 auto;...}`; `.vmenu .vseg>button{flex:1 1 0;min-width:0;width:auto;padding:0 6px;...font-size:13px;...}` | 分段控件: 三格等分, 无最小宽度, 左右 padding 6px, 单行不换行, 溢出省略 |
| `public/app.css:350` | `.vmenu .vseg>button+button{border-left:1px solid var(--line)}` | 格间 1px 分隔线 |
| `public/app.css:924-926` | `.ov-submenu{width:max-content;max-width:min(260px,calc(100vw - 24px));overflow-y:auto;...}` | 面板宽度按内容收缩, 260px 封顶, 超出高度后纵向滚动 |
| `public/app.css:937` | `.ov-submenu > *{flex:0 0 auto}` | 子项不允许被纵向压扁 |
| `public/app.css:938` | `.ov-submenu::-webkit-scrollbar{width:8px}` | 字幕菜单滚动条宽 8px |
| `public/app.css:1555` | `@media (max-width:720px)` 内 `.vmenu button{height:38px}` | 手机段所有菜单按钮行高 38px |

### 2.3 根因

1. `.ov-submenu` 宽度由 `width:max-content` 决定, `max-width:260px` 只是上限, 不是固定宽度; 面板不会主动撑到 260px.
2. `.vseg` 在纵向 flex 面板中作为子项默认拉伸到面板内容宽度, 三格按钮 `flex:1 1 0` 平分该宽度. 面板越宽, 每格越宽, 文字两侧余量越大.
3. 三项分段控件本身有自然宽度: 左右两格文字约 27.6px / 31.3px, 各加左右 6px padding 与格间 1px 分隔线, 三格合计约 106.8px; 加面板内边距 8px 与边框 2px, 外框约 116.8px.
4. "字幕/音轨"场景: 内置音轨行文字远宽于分段控件, `max-content` 被撑到约 184.7px; `.vseg` 被拉到 174.7px, 三格各约 58px, 于是文字两侧约 14-15px 余量.
5. "仅字幕"场景: 外挂文件名只有 `22.srt` 这类短尾巴, 标题也不长, 最宽的一行就是 `.vseg` 自身, 面板宽度等于控件自然宽度, 没有额外余量; 左右格文字两侧只剩约 2-4px, 视觉上与外框相贴.
6. 滚动条不是挤压原因. 实测封顶出现 8px 滚动条时, 面板外宽从 116.8px 变为 124.8px(增加 8px), 三格宽度完全不变. 之前把滚动条说成"扣掉 8px 挤压格子"不准确, 以实测为准.

### 2.4 改动前实测数据 [实测]

测量方法: 在系统临时目录构造只含 `#vSubMenu` 菜单结构的 HTML, 内联真实 `public/app.css`, 用 headless Chrome 以 1305x1392 视口渲染并读取 `getBoundingClientRect()`. 这是对 CSS 布局的合成夹具实测, 不是真实视频播放; 但与两张真实截图的比例和宽度一致.

| 场景 | 面板外宽 | `.vseg` 宽 | 三格宽度 | 左格文字宽 | 右格文字宽 | 左右格文字两侧余量(约) |
| --- | --- | --- | --- | --- | --- | --- |
| 字幕/音轨, 有长音轨行, 无滚动条 | 184.7px | 174.7px | 57.5 / 58.6 / 58.6px | 27.6px | 31.3px | 约 15px / 14px |
| 仅字幕, 短文件名, 不封顶 | 116.8px | 106.8px | 34.9 / 35.9 / 35.9px | 27.6px | 31.3px | 约 3.6px / 2.3px |
| 仅字幕, 短文件名, 封顶 700px 出现滚动条 | 124.8px | 106.8px | 34.9 / 35.9 / 35.9px | 27.6px | 31.3px | 同上 |

说明: 余量 = (格子宽度 - 文字宽度) / 2, 未单独扣除 1px 分隔线或内阴影, 所以实际视觉余量还要略小; 仅字幕时 `+0.5s` 约 2px, 与截图观感一致.

## 3. 目标与验收标准

| 编号 | 验收标准 | 判定方式 |
| --- | --- | --- |
| AC-01 | 桌面与常见手机宽度下, 仅字幕场景的 `.vseg` 宽度 >= 160px, 目标 168px; 三格各约 56px | 真实页面或 CDP 量 `getBoundingClientRect().width` |
| AC-02 | 仅字幕场景 `-0.5s` 与 `+0.5s` 文字两侧余量均 >= 10px; 面板外宽不超过 260px 上限 | 量格子与文字范围; 检查无省略号, 无裁切 |
| AC-03 | 字幕/音轨场景无回归: `.vseg` 约 174.7px, 面板约 184.7px, 三格约 58px, 观感与改动前一致 | 同夹具对比改动前后数值 |
| AC-04 | 三项分段控件宽度一致, 高度与同面板普通菜单行一致(桌面 32px, 手机 44px) | `test/selftest.js` 现有断言 `lineSeg.w === fontSeg.w`, `segH === rowH0`, `lineSeg.h === rowH0` |
| AC-05 | 176px 极窄视口下菜单不撑出视口: 面板宽度 <= 176px, `.vseg` 宽度 <= 132px, 三格文案仍为完整的 `-0.5s` / 复位符号 / `+0.5s` | `test/selftest.js` 现有 176px 档断言; 实施时复核 |
| AC-06 | 视口 <= 720px 时 `.ov-submenu` 内所有按钮(普通行与三项分段控件)高度为 44px; 桌面端保持 32px; 其他菜单手机行高保持 38px(已确认) | 计算样式 `getComputedStyle(btn).height` 或 `getBoundingClientRect().height` |
| AC-07 | 标题与下方分段控件之间的垂直间距增加 2px(由 3px 到 5px); 标题字号 11px, 左右 padding 12px, 读数间距 5px 不变 | 量 `.vhead` 的 `padding-bottom` 为 4px 与相邻间距 |
| AC-08 | 不修改 `public/index.html`, JS, ARIA, 服务端, 配置与数据; 无横向溢出, 无控制台异常; 相关回归与门禁全部通过 | `git diff` 仅 CSS/测试/文档; 运行测试与 lint |

## 4. 改动方案

### 4.1 核心改动 C1: 三项分段控件最小宽度

文件: `public/app.css`

位置: 紧邻 `.ov-submenu` 规则区, 建议放在 `.ov-submenu > *{flex:0 0 auto}` 之后, 即当前 937 行之后.

新增:

```css
/* 分段控件最小宽度: 仅字幕时面板按 max-content 会收缩到控件自然宽度,
   给 168px 下限, 极窄视口按可用宽度收缩. */
.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}
```

细节说明:

- 选择器限定在 `.ov-submenu .vseg`, 不改基础 `.vmenu .vseg`, 避免将来其他菜单复用 `.vseg` 时被意外套用最小宽度.
- 用 `min-width` 而不是固定 `width`, 保留有长音轨名或长字幕名时继续变宽的能力, 最大仍受 `.ov-submenu` 的 `max-width:260px` 限制.
- `calc(100vw - 44px)` 的来源: 面板最大宽度 `100vw - 24px` 减去左右边框 2px 与内边距 8px 得内容宽 `100vw - 34px`, 再减 8px 滚动条得 `100vw - 42px`, 取 44px 留 2px 余量. 176px 视口下最小宽度为 132px, 面板内容可用宽度约 134px, 能放下, 不会触发横向溢出.
- 三项控件都带 `.vseg` 类, 一处规则同时覆盖字幕延迟, 字幕位置, 字幕字号, 不需要改 `renderSubMenu()` 或 HTML.
- 字号 13px, 分段按钮左右 padding 6px, 行高 32px(桌面)/38px 改 44px(手机, 见 O1)均不变.

改动后实测(临时 HTML 内联真实 `app.css` 并追加上述规则, 1305x1392 视口) [实测]:

| 场景 | 面板外宽 | `.vseg` 宽 | 三格宽度 | 左/右格文字两侧余量(约) |
| --- | --- | --- | --- | --- |
| 字幕/音轨, 无滚动条 | 184.7px(不变) | 174.7px(不变) | 57.5 / 58.6 / 58.6px | 约 15px / 14px |
| 仅字幕, 不封顶 | 178px(原 116.8px) | 168px(原 106.8px) | 55.3 / 56.3 / 56.3px | 约 13.9px / 12.5px |
| 仅字幕, 封顶 700px 有滚动条 | 186px(原 124.8px) | 168px(原 106.8px) | 55.3 / 56.3 / 56.3px | 约 13.9px / 12.5px |

说明: 手机 361px 与 176px 视口的最终数值需在实施时用 CDP 设备模拟或 `selftest` 复核; 按公式 176px 时 `.vseg` 为 132px, 三格各约 43-44px, 文案不降级且不溢出.

### 4.2 可选微调 O1(已纳入本次计划): 手机端字幕菜单整行统一 44px 触控高度

文件: `public/app.css`

位置: `@media (max-width:720px){ ... }` 内, 紧跟现有 `.vmenu button{height:38px}` 之后(当前 1555 行附近).

新增:

```css
.ov-submenu button{height:44px}   /* 灯箱字幕菜单整行统一 44px 触控高度 */
```

细节说明:

- 作用范围是整个灯箱字幕菜单 `#vSubMenu` 内的所有按钮: 内置音轨行, 内置字幕行, 外挂字幕行, 关闭字幕, 以及三个 `.vseg` 内的九格按钮. 不只加高三项分段控件, 避免同一面板里普通行 38px 而分段行 44px 的节奏不一致.
- 选择器 `.ov-submenu button` 与 `.vmenu button` 优先级同为 0,1,1, 必须写在 `.vmenu button{height:38px}` 之后才能覆盖成功.
- `.vmenu .vseg>button` 没有单独设置 `height`, 自动继承按钮行高; `.ov-submenu > *{flex:0 0 auto}` 保证菜单超高时不会被压扁, 仍由 `placeMenu` 设定 `max-height` 并纵向滚动.
- 桌面端不进入该媒体查询, 行高保持 `.vmenu button` 的 32px.
- 其他菜单(`#moreMenu`, `#viewMenu`, `#sortMenu`, `#entryMenu`, `.dp-panel` 等)手机行高仍为 38px, 本计划不改(已确认, 见第 8 节 Q1).
- 影响: 字幕菜单每行增高 6px. 以 53 条外挂字幕为例, 菜单总滚动高度约增加 318px; `placeMenu` 封顶与滚动逻辑不变, 仍可滚到底. 手机端普通行与分段控件行高一致, 现有 `selftest` 的 `segH === rowH0` 与 `lineSeg.h === rowH0` 关系仍成立.

### 4.3 可选微调 O2(已纳入本次计划): 标题与分段控件之间的垂直间距

文件: `public/app.css`

位置: `.ov-submenu` 规则区, 建议紧邻 C1 规则之后.

新增:

```css
.ov-submenu .vhead{padding-bottom:4px}
```

细节说明:

- 现状 `.vmenu .vhead{padding:6px 12px 2px}`: 标题行底部内边距 2px, 加 `.vmenu` 子项间距 1px, 标题文字与下方控件外框间距约 3px, 视觉上标题贴控件.
- 改为底部 4px 后, 间距约 5px, 增加 2px; 顶部 padding 6px, 左右 padding 12px, 字号 11px, `.vv` 读数间距 5px 均不变.
- 只作用于 `.ov-submenu .vhead`, 不影响其他 `.vmenu`; `.vmenu .vhead:first-child{padding-top:2px}` 仍生效, 只覆盖底部.
- 每个标题行增加 2px 高度, 完整菜单最多 5 个标题(内置音轨, 内置字幕, 外挂字幕, 字幕延迟, 字幕位置, 字幕字号等按实际存在项), 总高增加约 2-10px, 滚动与封顶逻辑不变.
- O2 已经用户确认保留(见第 8 节 Q4).

### 4.4 参数汇总

| 参数 | 现值 | 计划值 | 说明 |
| --- | --- | --- | --- |
| `.ov-submenu .vseg` 最小宽度 | 无 | `min(168px, calc(100vw - 44px))` | 核心改动, 三格各约 56px |
| `.ov-submenu` 最大宽度 | `min(260px, calc(100vw - 24px))` | 不变 | 上限, 不写死宽度 |
| `.ov-submenu` 宽度模式 | `width:max-content` | 不变 | 由最宽一行决定, 最小宽度由 C1 托底 |
| 分段按钮 padding | `0 6px` | 不变 | 最小宽度下已足够留白 |
| 分段按钮字号 | 13px | 不变 | 可读性不变 |
| 分段按钮等分 | `flex:1 1 0` | 不变 | 三格等宽 |
| 桌面菜单行高 | 32px | 不变 | 鼠标场景不动 |
| 手机菜单行高(其他菜单) | 38px | 不变 | 已确认不改(仅灯箱字幕菜单 44px) |
| 手机字幕菜单行高 | 38px | 44px | O1, 含普通行与分段控件 |
| 标题底部 padding | 2px | 4px | O2, 仅 `.ov-submenu .vhead` |
| 标题字号 / 左右 padding | 11px / 12px | 不变 | 仅调底部间距 |
| 标题读数左间距 | 5px | 不变 | 不动 `.vv` |
| 滚动条宽度 | 8px | 不变 | 只随内容出现, 不额外处理 |

### 4.5 明确不改的部分

- `public/index.html`: 不改 `#vSub` 按钮, 不改 `#vSubMenu` 容器, 不改 `applySubsInfo`, `renderSubMenu`, `SUB_DELAY_SEG`, `SUB_LINE_SEG`, `SUB_FONT_NAME` 的 DOM/文案/ARIA/data 属性.
- `public/app.css`: 不改 `.ov-submenu` 的 `width`, `max-width`, `overflow-y`, `padding`, `border`, `gap`; 不改 `.vmenu .vseg` 基础规则; 不改 `.vmenu .vseg>button` 的 padding, font-size, flex; 不改桌面 `.vmenu button` 32px; 不改滚动条样式; 不改其他菜单手机 38px 规则.
- `server.js`, `src/**`, `config/**`, `logs/**`, `public/parts.json`, `PROJECT-MAP.md`: 不改, 不重新生成(无 JS 顶层函数变化).
- 不做: 不给"字幕"单独写样式分支; 不把面板写死 260px; 不缩字号; 不改三项控件的文案或三格顺序; 不改滚动条行为.

## 5. 影响面与风险

### 5.1 影响文件

- 生产代码: 仅 `public/app.css`, 预计 3 条新增规则(C1, O1, O2)与配套注释.
- 测试(已确认): `test/selftest.js` 增补少量断言, 不改现有断言语义.
- 文档(实施时): `docs/work/T-20261225-01/` 四件套与证据; 视需要同步 `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`; 结项时归档桌面 12.25 原文到 `docs/archive/`.

### 5.2 视觉影响

- 仅字幕场景面板变宽: 外宽约 116.8px -> 178px, 有滚动条约 124.8px -> 186px. 外挂字幕行如 `22.srt` 右侧空白增加, 这是给三项控件留出统一最小宽度的必然代价; 仍小于 260px 上限, 也小于此前被否定的写死 260px.
- 字幕/音轨场景不变: 长音轨行仍是定宽因素, 面板 184.7px, 分段控件 174.7px, 视觉与改动前一致.
- 长外挂字幕名场景: 仍按 `max-content` 增长到 260px 封顶, 最小宽度不会限制它.
- 手机端字幕菜单整体变高: 每行 44px, 三项控件与普通行一致; 列表长时滚动距离增加, 封顶与滚动行为不变.
- 标题与控件之间多 2px 垂直间距, 完整菜单总高略增.

### 5.3 风险与边界

- 极窄视口: 若只写 `min-width:168px` 而不带 `calc` 下限, 176px 视口下 `.vseg` 会被强制到 168px, 超过面板可用内容宽度约 134px, 触发 `selftest` 的"菜单不被撑爆"断言失败或横向溢出. 因此 `min(168px, calc(100vw - 44px))` 是必须的, 不是可选装饰.
- CSS `min-width` 在极窄情况下会压过 `max-width`; 上述 clamp 已避免该冲突, 实施时必须用 176px 档实测确认.
- O1 若只加在三项分段控件而漏掉普通行, 会破坏 `segH === rowH0` 与 `lineSeg.h === rowH0` 的既有断言与视觉节奏; 计划要求整菜单 `.ov-submenu button` 统一 44px.
- O1 选择器必须位于手机媒体查询中 `.vmenu button{height:38px}` 之后, 否则同优先级被覆盖失败.
- O2 只覆盖 `.ov-submenu .vhead` 的底部 padding, 不要误写成 `.vmenu .vhead` 全局修改, 以免影响其他菜单.
- 不改 JS/HTML/ARIA, 因此不存在接口, 缓存, 字幕加载, 音轨切换, 播放链路回归风险.
- 回滚成本低: 撤销 3 条 CSS 规则即可, 无数据迁移, 无配置变更.

## 6. 实施步骤(方案已确认, 等待实施指令; 本阶段不执行)

1. 按第 8 节已确认决定冻结 C1/O1/O2 参数(无需再次确认).
2. 建立任务包 `docs/work/T-20261225-01/`: `brief.md`, `status.md`, `report.md`, `verdict.md`, `evidence/`; 核对 `git status` 与基线 HEAD.
3. 修改 `public/app.css`: 添加 C1, O1, O2 三条规则与注释; 注释使用 ASCII 标点; 不改其他规则.
4. 增补回归断言(建议在 `test/selftest.js`):
   - 桌面仅字幕夹具: `.vseg` 宽度 >= 160px(目标 168px 左右), 三个 `.vseg` 宽度相等.
   - 手机 361x800 夹具: `.ov-submenu` 内普通按钮与分段按钮高度均为 44px; 桌面为 32px.
   - O2 已确认纳入: `.ov-submenu .vhead` 计算 `padding-bottom` 为 4px.
   - 保留现有断言: `segH === rowH0`, `lineSeg.w === fontSeg.w`, 176px 档 `menuW <= 176` 且 `segW > 40` 且文案完整.
5. 运行门禁与回归(见第 7 节), 记录日志与截图到 `docs/work/T-20261225-01/evidence/`.
6. 人工验收截图: 桌面 1280 或 1305 宽下的仅字幕(含 53 条外挂与滚动条), 字幕/音轨, 长字幕名, 176px 窄视口; 手机 361x794 或模拟器 Via 下同一面板.
7. 更新 `report.md`, `verdict.md`, `status.md`; 按仓库规则评估并同步 `docs/current/ARCHITECTURE.md` 与 `docs/current/BACKLOG.md` 是否需要记录本条界面约束.
8. 验收通过后按用户指示提交与推送; 结项时按 12.24 惯例把桌面 `12.25` 计划原文归档到 `docs/archive/2026-12-25-*/` 并删除桌面副本.

## 7. 测试与验证计划

### 7.1 静态与门禁

- `node test/fwlint.mjs`: 零全角标点.
- `node test/bomlint.mjs`: 无 BOM.
- `git diff --check`: 无空白错误.
- `node test/runall.mjs --tier=quick`: 9 支静态体检.
- `node test/runall.mjs --only=doc`: 若修改了仓库文档或测试文档, 6 支文档检查.

### 7.2 隔离定向回归

- `node test/runall.mjs --iso --only=selftest`: 重点, 覆盖字幕菜单 DOM/ARIA/几何/滚动/极窄 176px 档.
- `node test/runall.mjs --iso --only=selftest,sbprobe2,mobilecheck,e2e`: 覆盖字幕菜单, 滚动条策略, 手机版式与端到端零异常.
- 视改动范围与时间, 提交前跑一次完整 `node test/runall.mjs --iso` (2026-12-24 全量约 21 分钟, 88 支).

### 7.3 人工/截图验证矩阵

| 场景 | 视口/环境 | 检查点 |
| --- | --- | --- |
| 仅字幕, 多条外挂字幕(如 53 条) | 桌面 1280-1305 宽, Chrome | 面板外宽约 178-186px, `.vseg` 约 168px, `-0.5s`/`+0.5s` 两侧约 12-14px 留白, 无省略号, 可滚到底 |
| 字幕/音轨(多条内置音轨 + 字幕) | 桌面 1280-1305 宽, Chrome | 面板仍约 184.7px, 三项控件不变宽不挤压, 与改动前一致 |
| 仅字幕, 超长外挂字幕名 | 桌面, Chrome | 面板仍可增长到 260px 封顶, 最小宽度不限制增长, 长名尾部扩展名仍可见 |
| 极窄视口 | 176x700, CDP 模拟 | 面板宽度 <= 176px, `.vseg` <= 132px, 三格文案仍完整, 无横向溢出 |
| 手机字幕菜单 | 361x794, headless 或模拟器 Via | 普通行与三项分段控件均 44px, 面板宽度约 178px(不超视口), 长列表可滚动, 底部三项可达 |
| 手机其他菜单(对照) | 361x794 | `#moreMenu` 等仍为 38px, 未被 O1 误伤 |
| 桌面其他菜单(对照) | 1280x900 | 所有菜单行高仍 32px, 未被 O1 误伤 |

### 7.4 关键数值对照(验收用)

| 指标 | 改动前 | 改动后目标 |
| --- | --- | --- |
| 仅字幕 `.vseg` 宽 | 106.8px | 168px(允许 160-176px 区间内按最终确认值) |
| 仅字幕三格宽 | 34.9 / 35.9 / 35.9px | 约 55.3 / 56.3 / 56.3px |
| 仅字幕面板外宽(无滚动条) | 116.8px | 约 178px |
| 仅字幕面板外宽(有 8px 滚动条) | 124.8px | 约 186px |
| `-0.5s` 两侧余量 | 约 3.6px | 约 13.9px |
| `+0.5s` 两侧余量 | 约 2.3px | 约 12.5px |
| 字幕/音轨 `.vseg` 宽 | 174.7px | 174.7px(不变) |
| 字幕/音轨面板外宽 | 184.7px | 184.7px(不变) |
| 桌面行高 | 32px | 32px(不变) |
| 手机字幕菜单行高 | 38px | 44px |
| 手机其他菜单行高 | 38px | 38px(不变) |
| 标题底部 padding | 2px | 4px(已确认) |

## 8. 已确认决定(Q1-Q8)

2026-12-25 用户确认: Q1-Q8 全部按推荐方案定稿. 以下为已确认决定, 不再作为待定问题; 仅记录, 未实施.

### Q1: 手机 44px 触控高度的作用范围

- 决定: 只作用于灯箱字幕菜单 `.ov-submenu button` (视口 <= 720px 的手机段), 字幕菜单内所有行(普通行 + 三项分段控件)统一 44px; 其他菜单保持 38px.
- 不采用: 全局 `.vmenu button` 44px.
- 状态: 已确认(2026-12-25).

### Q2: `.vseg` 最小宽度取值

- 决定: 最小宽度取 168px, 完整表达式 `min(168px, calc(100vw - 44px))`; 三格各约 56px, 面板外宽约 178-186px.
- 不采用: 174px 与 160px 两个备选值.
- 状态: 已确认(2026-12-25).

### Q3: 仅字幕面板变宽的取舍

- 决定: 接受面板统一最小宽度约 178-186px, 接受短文件名行 `22.srt` 右侧留白增加.
- 状态: 已确认(2026-12-25).

### Q4: 可选微调 O2(标题底部间距 2px -> 4px)是否保留

- 决定: 保留 O2, 使用 `.ov-submenu .vhead{padding-bottom:4px}`; 标题与下方控件垂直间距由约 3px 增到约 5px.
- 状态: 已确认(2026-12-25).

### Q5: 桌面端行高是否保持 32px

- 决定: 桌面端行高保持 32px 不变; 不调为 34px 或 36px.
- 状态: 已确认(2026-12-25).

### Q6: 手机端验收方式

- 决定: headless Chrome 361x794 几何断言 + 本机 Android 模拟器 OnePlus_Ace5 内 Via 截图; 真机 Via 作为可选加测.
- 状态: 已确认(2026-12-25).

### Q7: 是否允许增补 `test/selftest.js` 断言

- 决定: 允许在 `test/selftest.js` 增补仅字幕最小宽度, 手机 44px, 标题 padding 4px 的断言, 保留现有全部断言.
- 状态: 已确认(2026-12-25).

### Q8: 任务包与桌面 12.25 归档惯例

- 决定: 沿用 12.24 惯例. 实施时建立 `docs/work/T-20261225-01/` 四件套与证据; 结项后把桌面 `12.25` 原文归档到 `docs/archive/2026-12-25-*/` 并删除桌面副本.
- 状态: 已确认(2026-12-25).

## 9. 计划改动文件清单

| 阶段 | 文件 | 变更内容 |
| --- | --- | --- |
| 立案与确认阶段(已完成) | `C:\Users\CyLin\Desktop\12.25\整改方案-灯箱字幕菜单三项控件尺寸调整.md` | 本计划文档: 立案, 记录证据, 回写 Q1-Q8 已确认决定; 仅记录, 未实施 |
| 实施阶段(生产代码) | `public/app.css` | C1 最小宽度规则; O1 手机 44px 规则; O2 标题底部 padding 4px 规则; 配套注释 |
| 实施阶段(测试, 已确认) | `test/selftest.js` | 增补仅字幕最小宽度, 手机 44px, 标题 padding 断言 |
| 实施阶段(任务记录) | `docs/work/T-20261225-01/brief.md`, `status.md`, `report.md`, `verdict.md`, `evidence/*` | 任务包与证据 |
| 实施阶段(当前契约, 视需要) | `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` | 记录界面约束与收口结论 |
| 结项阶段(已确认) | `docs/archive/2026-12-25-*/` | 归档桌面计划原文与 manifest, 删除桌面副本 |

## 10. 回写后状态与其他问题(仅记录)

### 10.1 当前状态

- 本计划已于 2026-12-25 回写 Q1-Q8 已确认决定, 状态为 confirmed(方案已确认, 未实施).
- 本次只更新本计划文档, 仓库 `E:\LanShelf` 未改动, 未提交, 未推送, 未重启服务.
- 实施启动条件: 等待用户明确发出实施指令后再执行第 6 节步骤.

### 10.2 其他问题与实施提醒(非阻塞)

1. 提交与推送方式: 实施并验收通过后, 是先给出 diff, 测试日志与截图等待确认再提交推送, 还是按此前"允许直接推送"的授权直接提交推送? 建议实施后先汇报证据与 diff, 经确认再提交推送.
2. 新增断言口径: 建议在 `test/selftest.js` 用范围断言而不是精确像素断言: 仅字幕 `.vseg` 宽度 >= 160px 且三行同宽, 手机 44px 精确相等, 标题 padding-bottom 精确 4px. 原因: 字体与 DPI 差异下精确 168px 容易脆.
3. 手机媒体查询副作用提醒: `@media (max-width:720px)` 对窄桌面窗口同样生效, 与现有 `.vmenu button{height:38px}` 的断点口径一致; 720px 及以下窗口内灯箱字幕菜单行高会是 44px.
4. `min()` 兼容性: `.ov-submenu` 已在用 `min(260px,calc(100vw - 24px))`, 本次沿用同一函数, 不新增兼容性要求.
5. 176px 极窄档与手机 44px: 本次仅按公式推算, 实施时必须用 `test/selftest.js` 的 176px 档与 CDP 361x794 或模拟器 Via 实测复核后再验收.
6. 当前契约留痕: 纯 CSS 视觉调整, 至少落盘 `docs/work/T-20261225-01/` 任务包; 是否在 `docs/current/ARCHITECTURE.md` 与 `docs/current/BACKLOG.md` 各记一行, 实施时按仓库规则评估, 不阻塞.

## 附录 A: 本次测量方法与环境

- 测量工具: headless Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), 临时 HTML 放在 `%TEMP%\vsubmenu-measure\`, 未写入仓库.
- 夹具内容: 按 `renderSubMenu()` 的真实 DOM 结构构造两种菜单:
  - 字幕/音轨: 内置音轨 2 条(含长标签 `[1] 中文 国语 AAC 1.0 默认`), 内置字幕 1 条, 关闭字幕, 三项控件.
  - 仅字幕: 外挂字幕 53 条(22.srt 至 53.srt), 关闭字幕, 三项控件.
- 加载样式: 内联当前 `public/app.css` 原文; 改动后测量是在同一页面追加 `min-width` 覆盖规则后重新渲染.
- 视口: 1305x1392 (与 `字幕.PNG` 同宽高).
- 读数: `getBoundingClientRect().width`, `clientWidth`, `scrollHeight`, `clientHeight`.
- 局限: 未模拟真实视频播放与真实手机 UA; 手机 44px 与 176px 极窄档需实施时用 CDP `Emulation.setDeviceMetricsOverride` 或 `test/selftest.js` 复核.

## 附录 B: 关键代码位置(基线 a0f0b28)

- `public/index.html:918`: 顶栏按钮 `#vSub`.
- `public/index.html:949`: 面板容器 `#vSubMenu`.
- `public/index.html:6006-6053`: `applySubsInfo`, 只改按钮文字与显隐.
- `public/index.html:6090-6261`: `renderSubMenu`, 菜单内容与三项控件输出.
- `public/index.html:6202-6253`: 三项控件的文案与 data 属性.
- `public/app.css:291-293`: `.vmenu` 外壳.
- `public/app.css:295`: `.vmenu button` 桌面 32px.
- `public/app.css:312`: `.vmenu .vhead` 当前 `padding:6px 12px 2px`.
- `public/app.css:321`: `.vmenu .vhead .vv` 当前 `margin-left:5px`.
- `public/app.css:345-350`: `.vmenu .vseg` 与子按钮规则.
- `public/app.css:924-926`: `.ov-submenu` 宽度与滚动.
- `public/app.css:937-938`: 子项不压缩与滚动条 8px.
- `public/app.css:1555`: 手机段 `.vmenu button{height:38px}`.
- `test/selftest.js:839-950`, `test/selftest.js:1630-1668`: 字幕菜单几何, 滚动, 极窄 176px 探针.
- `test/selftest.js:1801-1851`: 分段控件宽度/高度与极窄视口断言.

(以上行号为 2026-12-25 基线核对结果; 实施前若 HEAD 变化, 以当时文件重新核对为准.)

## 11. 聚焦复核结论(2026-12-26)

复核方式: 只读检查当前 `public/app.css` 与 `test/selftest.js`; 用临时 HTML 内联真实 `public/app.css` 并追加拟定规则, 通过 headless Chrome CDP `Emulation.setDeviceMetricsOverride` 在 1305/721/720/361/176 视口实测; 未修改项目代码.

### 11.1 结论

- [PASS] 无阻塞问题, 方案可进入实施; 不需要推翻任何已确认决定.
- CSS 规则顺序/优先级正确: `.ov-submenu .vseg` 与 `.ov-submenu .vhead` 位于基础 `.vmenu` 规则之后; 手机段 `.ov-submenu button` 位于 `@media (max-width:720px)` 内 `.vmenu button{height:38px}` 之后.
- 实测 720px 断点生效: 720px 与 361px 段高 44px; 721px 段高 32px; 1305px 段高 32px.
- 实测 1305/361/176 宽度与方案预期一致; 176px 不撑出视口; `.vhead` padding-bottom 为 4px, 字号 13px 未变.

### 11.2 实测数据(应用拟定 CSS 后)

| 视口 | 场景 | 面板外宽 | .vseg 宽 | 三格宽度 | 段高 |
| --- | --- | --- | --- | --- | --- |
| 1305 | 字幕/音轨 | 184.7px | 174.7px | 57.5 / 58.6 / 58.6px | 32px |
| 1305 | 仅字幕, 不封顶 | 178px | 168px | 55.3 / 56.3 / 56.3px | 32px |
| 1305 | 仅字幕, 700px 封顶(有滚动条) | 186px | 168px | 55.3 / 56.3 / 56.3px | 32px |
| 721 | 仅字幕, 700px 封顶 | 186px | 168px | 55.3 / 56.3 / 56.3px | 32px |
| 720 | 仅字幕, 700px 封顶 | 186px | 168px | 55.3 / 56.3 / 56.3px | 44px |
| 361 | 仅字幕, 700px 封顶 | 186px | 168px | 55.3 / 56.3 / 56.3px | 44px |
| 176 | 字幕/音轨 | 152px | 142px | 46.7 / 47.7 / 47.7px | 44px |
| 176 | 仅字幕, 不封顶 | 142px | 132px | 43.3 / 44.3 / 44.3px | 44px |
| 176 | 仅字幕, 700px 封顶(有滚动条) | 150px | 132px | 43.3 / 44.3 / 44.3px | 44px |

补充: 所有视口 `.vhead` 的 computed `padding-bottom` 均为 4px, 分段按钮字号 13px, 左右 padding 6px 未变; 有滚动条时面板外宽增加 8px, 内容宽度不变.

### 11.3 测试夹具复核(实施时照此处理)

- `test/selftest.js` 的 `SUB_PROBE`(约 587-665 行)已有 "仅字幕无音轨" 状态: `applySubsInfo({ subCount: 0, subs: [], extSubs: [...], extSubsOther: [...] })` 后 `renderSubMenu()`. 这是新增仅字幕宽度断言的现成夹具, 不必另造假数据.
- 注意 `SUB_PROBE` 运行时 `#vSubMenu` 仍 hidden 且 `#viewer` 未加 `show`, 直接量 `getBoundingClientRect()` 宽度会是 0; 新增宽度断言需临时给 `#viewer` 加 `show` 并设 `menu.hidden = false`, 量完恢复(参考 `MENU_PROBE2` 的做法).
- `subRun` 的桌面段在 1280x900 运行 `SUB_PROBE`/`SUB_PROBE3`/`MENU_PROBE`/`MENU_PROBE2`; 现有 `segH === rowH0`, `lineSeg.w === fontSeg.w`, 176px `menuW <= 176` 且 `segW > 40` 断言仍成立.
- 手机 44px 断言必须单独在 <=720 视口跑(新增 361x800 档或复用 176px 档); 桌面 1280 段不会触发 `@media (max-width:720px)`.
- 新增断言口径: 仅字幕 `.vseg` 宽 >= 160px 且三行同宽; <=720 视口 `.ov-submenu` 普通行按钮与 `.vseg` 按钮高度均为 44px; `.vhead` computed `padding-bottom` 为 4px; 保留现有全部断言.
- 176px 极窄下仅字幕 `.vseg` 132px, 右格约 44.3px, `+0.5s` 文本加左右 padding 约 43.3px, 余量约 1px; 正常 361px 不受影响. 若要求极窄下严格不省略, 实施时用真实字形/截图复核或把 clamp 略收紧(如 `calc(100vw - 48px)`); 当前 `selftest` 文案断言可通过, 不阻塞.

### 11.4 与 T-20261226-01 的交叉影响

- T-20261226-01 保留 `#vSub`/`#vSubMenu`, 仅新增自建控制条/手势层与字幕动态上移; T-20261225-01 只改 `.ov-submenu` 内部宽度, 标题底部间距与手机按钮高度; 无选择器冲突, 无 JS/HTML 改动, 可独立实施.
- 两任务都会修改 `public/app.css`, 并可能都修改 `test/selftest.js`; 必须分提交, 不混改.
- 建议顺序: 先实施 T-20261225-01(3 条 CSS 规则 + 少量断言, 低风险, 快速验收), 再实施 T-20261226-01; T-02 开始前先确保 T-01 已合入且基线测试通过.
- T-02 新增自定义控制条/浮层时需确认层级与定位不遮挡 `#vSubMenu`(当前 `.vmenu` z-index 60)与字幕菜单打开状态; 其余无直接冲突.

### 11.5 流程落盘(实施前)

- T-20261225-01 目前只有桌面计划文档, 尚无 `docs/work/T-20261225-01/` 任务包; 实施前按 Q8 建立 brief/status/report/verdict/evidence, 并引用本计划.
- 当前 `git status` 有未跟踪的 `docs/work/T-20261226-01/`(T-02 正式化产生), 生产代码未变; 已在第 0 节更新说明.
- 提交/推送按用户指示; 结项后按 12.24 惯例归档桌面 12.25 相关文档到 `docs/archive/2026-12-25-*/` 并删除桌面副本(若与 T-02 同日归档, 按实际日期与清单处理).

复核结论: 通过, 可按方案实施.
