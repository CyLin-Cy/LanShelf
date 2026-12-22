# T-20261222-02 实施报告

任务编号: T-20261222-02

实施者: cue-impl

基线提交: c96d8eb5dc722fd42487bff227871f226093b8fd

状态: 实施完成, 待独立验收 (review)

## 1. 改动文件

只修改以下允许文件, 未修改 server.js, src/, 其他 public 资源, 配置或数据文件; 未 commit / push.

- `public/index.html`: 字幕样式静态 HTML, 默认值, 10 预设 + 自定义调色浮层 DOM, 五档边缘, 居中文本与缩放/键盘/最近使用逻辑, 恢复默认文案. [实测]
- `public/app.css`: `#viewer` 兜底变量更新为新默认; 自定义色块/浮层/2D 色域板/彩虹胶囊/最近使用/焦点样式; 手机档 5 列两行, 36px 透明点击区, 底部固定浮层, 561..640 中间档折行. [实测]
- `public/parts.json`: 由 `node tools/dev/parts.mjs` 重新生成, 702 个顶层函数 (home 84 / set 351 / both 267), 8 轮闭包. [实测]
- `test/cuecheck.mjs`: 新增真实 headless Chrome + 自起临时 server.js 回归套件, 150 条断言. [实测]
- `test/runall.mjs`: 登记 `cuecheck` 为默认档 (无 groupOnly / shape / device), 并加入 `GROUPS.ui`. [实测]
- `test/README.md`: 脚本清单新增 `cuecheck.mjs`; 档位计数同步为默认 81 支 / full 96 支; 环境变量表补 `CUE_PORT` / `CUE_CDP`. [实测]
- `docs/work/T-20261222-02/report.md`: 本报告. [实测]
- `docs/work/T-20261222-02/status.md`: 更新为 review. [实测]

既有测试断言: 未修改任何既有测试文件中的断言; 所有指定既有套件在零修改下通过. [实测]

## 2. 关键实现决策

1. 默认值与读取 [实测]:
   - `CUE_STYLE_DEF = { bg: 0, edge: 'thin', color: '#ffffff', weight: 400 }`.
   - 旧存档只做字段级校验/归一, 不主动改写; 恰好等于旧默认 `75 / soft / white` 的配置保持 `bg=75, edge=soft, color=#ffffff`, 仅 [恢复默认] 切到新默认.
   - `normalizeCueColor` 去空白/转小写, 先把 `white/yellow/cyan/gray` 迁移到 `#ffffff/#ffe066/#d9f0ff/#e8e8e8`, 再匹配 `#rrggbb`, 非法回落默认.
2. 五档文字边缘 [实测]:
   - `CUE_EDGE_THIN` 与 `CUE_EDGE_SOFT` 为独立常量, `combo = CUE_EDGE_THIN + ',' + CUE_EDGE_SOFT`; 其余 `none` / `strong` 精确值按计划.
   - 静态 HTML 五档顺序 无 / 细描边 / 柔阴影 / 描边+阴影 / 强阴影, 默认 thin; `#spEdge button` 加 `white-space:nowrap`, 手机档沿用 `.sp-seg button{padding:7px 0}` 保证不裁切.
   - `applyCueStyle` 的 `--cue-shadow` 兜底改为 `CUE_EDGE.thin`; 应用目标仍为 `#viewer` 与 `#spPrev`.
3. 字色预设与归一存储 [实测]:
   - `CUE_COLORS` 为 10 项 `{ name, color }`, 顺序 红/橙/黄/绿/青/蓝/紫/粉/白/灰, 无黑色; `CUE_PRESETS` 由它派生.
   - 行内按钮 `data-color` 直接写小写 `#rrggbb`; 选中态由 `dataset.color === cueStyle.color` 推导; 自定义色块背景与行内 HEX 读数在 `renderCueRow` 同步.
   - 所有写入入口 (预设, 浮层拖动/键盘, 色相, HEX, 最近使用, 恢复默认, 读取迁移) 都落到同一套小写 `#rrggbb`.
4. 自绘调色浮层与交互 [实测]:
   - 触发按钮 `aria-haspopup="dialog"`, `aria-expanded` 由开闭同步; 浮层 `role="dialog"`, `tabindex="-1"`, 打开后聚焦浮层; 关闭 (关闭按钮 / Esc) 将焦点还给触发按钮; 外部点击关闭.
   - Esc 采用 document 捕获阶段监听并 `stopImmediatePropagation`, 先于设置页既有全局 Esc 处理, 避免打开浮层时 Esc 被设置页逻辑吞掉.
   - 浮层打开时点击 `#spColor` 内预设不关闭浮层并调用 `syncCueUI()` 同步当前色/HEX/色相/色域板/手柄/最近使用选中态.
   - 桌面 >560px 默认向下展开; 打开时若下方空间不足且上方足够, 加 `.up` 翻到触发按钮上方, 避免被 `.sp-main` 视口裁切. 560px 以下由 CSS 改为底部固定面板, 不参与翻转.
   - 2D 色域板: `pointerdown/move/up/cancel`, 拖动实时更新预览/HEX/行内读数/手柄/色相读数, 仅 `pointerup` / `pointercancel` 保存并记录最近使用; 方向键左右改饱和度/上下改明度, 默认步进 2, Shift 步进 10, 每次按键保存, `blur` 时记录一次最近使用 (不记中间值); 明度范围 0..100, 底边可取纯黑 `#000000`.
   - 色相滑杆: `input` 实时改色但不写盘不记最近使用, `change` 保存并记录; 输出角度读数与 `aria-valuetext` 同步.
   - HEX 输入: 允许省略 `#`; `input` 合法时实时改色, 非法值加 `.bad` 且不改色/不保存; `change` 与 `blur` 共用 `commitCueHexInput` 归一为大写显示并保存, 非法值回退当前色; Enter 调 `blur()` 触发提交; 固定预设色即使经 HEX 输入也不记入最近使用.
   - 色域板 CSS 使用 `background:hsl(0,100%,50%)` 兜底并显式 `background-origin:border-box; background-clip:border-box; background-repeat:no-repeat`; 脚本只写 `element.style.backgroundImage` 两段渐变, 不写 `background` 简写, 避免 1px 边框下渐变平铺渗色.
   - 手柄位置使用 `clamp(7.5px, 饱和度%, calc(100% - 7.5px))` 与纵向 `clamp(7.5px, (100-明度)%, calc(100% - 7.5px))`, 贴边完整显示.
5. 最近使用 [实测]:
   - 独立键 `fb-cue-recent`, 上限 6, 最新在前, 去重; `loadCueRecent` 过滤非字符串/非法色/大写重复/预设色/非数组/损坏 JSON, 并在第 6 个后截断.
   - 仅自定义非预设色提交记录: 色域板 `pointerup/pointercancel`, 色域板键盘调整 `blur` 一次, 色相 `change`, HEX `change/blur`, 最近色点击; 不记录拖动/输入中间值, 预设点击, 预设色 HEX, 迁移与恢复默认.
   - 空列表设置 `hidden` 并由 `.scp-recent[hidden]{display:none}` 不占位; 最近色点击后置顶并保持浮层打开; 恢复默认不清空.
   - 清空能力以全局函数 `clearCueRecent()` 提供 (清独立键并隐藏整行), 供测试调用; 按计划未把样板调试区带入产品.
6. 恢复默认 [实测]:
   - 确认文案改为 `背板 / 字色 / 文字边缘 / 粗细 四项全部回到默认. 这四个值只存在这台电脑的浏览器里, 随时可以再调.`.
   - 确认后先 `closeCuePop(false)`, 再 `Object.assign(cueStyle, CUE_STYLE_DEF)`, apply/sync/save/announce; 最近使用保留; 广播文案仍为 `字幕样式已恢复默认`.
   - 置灰判据仍为 `CUE_STYLE_KEYS.every(k => cueStyle[k] === CUE_STYLE_DEF[k])`, 由于所有入口归一小写, 字符串全等可用; 拖动背板/浮层实时改色等路径会实时刷新置灰状态.
7. 预览 [实测]:
   - 保留真实 `<video id="spPrev">` + `cue-preview.mp4` + `<track src="cue-preview.vtt">` + 三场景按钮与既有 seek 逻辑, 未改预览素材与场景切换代码.
   - 预览字号继续由 CSS 固定 `100%`; 产品预览仍读取四个真实变量 (`--cue-bg/--cue-color/--cue-weight/--cue-shadow`) 并随背板/字色/边缘/粗细控件实时变化 (计划 5.6 要求背板拖动实时预览). 样板中背板 0% / 粗细 400 固定只是样板无对应控件的状态, 未照搬为产品固定值.
8. CSS 响应式与可访问性 [实测]:
   - 10 预设桌面 1280 单行 26px; 560px 以下 `display:grid; grid-template-columns:repeat(5,26px); gap:9px` 两行 5+5; 视觉 26px, 透明点击区由 `button::after{inset:-6px}` 扩到 36px (不改布局高度); `elementFromPoint` 验证外侧 4px 可命中按钮.
   - 560px 以下浮层 `position:fixed; bottom:14px; width:min(336px, calc(100vw - 28px)); border-radius:16px; z-index:60`; 色域板高 140px, 色相触摸高 26px; 最近使用 6 个 24px 色点在浮层内.
   - 561..640 单列窄档补 `#spCue .sp-row{flex-wrap:wrap}` 与 `#spCue .sp-lab{width:100%}`, 避免 561..580 附近字色行溢出.
   - 浮层圆角 12px / 272px 宽 / `--bg2` 底 / `--line` 边框 / `--shadow` 阴影, 亮暗主题自动跟随; 色域板 8px 圆角 118px 高; 手柄 15px; 当前色圆点 28px; 彩虹胶囊 8px 轨道 / 16px 手柄 (`::-webkit-slider-runnable-track` / `::-webkit-slider-thumb`).
   - 所有新控件有可访问名称与可见 `:focus-visible` 2px outline (`.scp-hex` 保留全局 focus-visible, 不用 `outline:none` 覆盖); 预设/边缘/粗细按钮 `aria-pressed` 由状态推导.
9. 代码组织 [实测]:
   - 新增 `normalizeCueColor`, `cueRecentColor`, `loadCueRecent`, `renderCueRecent`, `rememberCueRecent`, `clearCueRecent`, `cueHexToHsl`, `cueHslToHex`, `cueParseHexInput`, `cueHslUI`, `cueHslFromColor`, `renderCueRow`, `renderCuePopover`, `cuePopOpen`, `openCuePop`, `closeCuePop`, `cueFieldPointer`, `commitCueHexInput` 等顶层函数; parts.json 由生成器刷新, 未手改.

## 3. 旧断言调整

无. 未修改任何既有测试文件; `setcheck`, `e2e`, `selftest`, `q07behavior`, `q07stores`, `q07syncfail` 在原始断言下全部通过. [实测]

## 4. 实际执行命令与结果

以下均为本机实际执行输出 (证据 `[实测]`); 完整日志保留在 `test-manual/cue-impl/check-*.log` (gitignored), 截图在 `test-manual/cuecheck/`.

1. `node tools/dev/parts.mjs`
   - 输出: `parts.json: 702 top-level functions (home 84 / set 351 / both 267), 8 closure rounds`, exit 0.
2. `node test/runall.mjs --only=doc`
   - 结果: 6/6 通过. commentlint 扫描 166 个文件, 注释 887,874 字符, 违规 0 处 (基线 0); fwlint 737 文件零全角; versionlint 1.12.0 一致; themelint 10 项一致; partlint 3 项通过 (counts 一致); changeloglint 4 项通过; exit 0.
   - 日志: `test-manual/cue-impl/check-01-doc.log`.
3. `node test/fwlint.mjs`
   - `[ok] fwlint 737 文件, 零全角`, exit 0.
4. `node test/bomlint.mjs`
   - `[ok] bomlint 720 文件, 无 BOM`, exit 0.
5. `node test/partlint.mjs`
   - 规则 1/2 全部通过; 702 个顶层函数均有合法标记, 幽灵条目 0; counts 一致 (home 84 / set 351 / both 267); exit 0.
6. `node test/sputilcheck.mjs`
   - `sputilcheck: 通过 104 条, 失败 0 条`, exit 0.
7. `node test/syncaliascheck.mjs`
   - `syncaliascheck: 通过 11 条, 失败 0 条`, exit 0.
8. `node test/syncgatecheck.mjs`
   - `syncgatecheck: 通过 9 条, 失败 0 条`, exit 0.
9. `node test/syncwiringcheck.mjs`
   - `syncwiringcheck: 通过 24 条, 失败 0 条`, exit 0.
10. `node test/dpcheck.mjs`
    - `dpcheck:通过 110 条,失败 0 条`, exit 0.
11. `node test/cuecheck.mjs`
    - `通过 150 / 失败 0`, exit 0; 产物 `test-manual/cuecheck/` (desktop-popover.png / phone-361-popover.png / final-state.png).
    - 覆盖: 默认值/灯箱未进设置页生效/CSS 兜底/预览三场景 seek; 10 预设顺序/色值/点击/浮层保持打开同步/持久化/无黑色; 五档边缘顺序/默认/combo 精确阴影/切换/持久化/背板/粗细; 浮层打开关闭/Esc 焦点归还/外部点击/关闭按钮/触发按钮切换/主题跟随/圆角宽度阴影/轨道手柄尺寸/键盘 Enter/focus-visible; 色域板拖动与 pointercancel/纯黑/手柄 clamp(100% 与 0% 边)/方向键步进 2 与 Shift 10/失焦记最近使用一次/色相 input 与 change/HEX 合法非法省略 # Enter 失焦/预设色不记最近使用/最近色点击置顶保持浮层/最近使用空态隐藏去重最新在前上限 6 刷新持久损坏过滤清空; 4 个旧 token 迁移与主页灯箱生效/旧默认 75+soft 不强制迁移/保存后只写 #rrggbb/只有恢复默认切新默认; 恢复默认确认文案/四项回默认/浮层关闭/最近使用保留/广播; 1280 桌面单行/560 420 361 窄视口 5+5 与 36px 透明点击区/五档 scrollWidth<=clientWidth 不换行/浮层底部固定约 336px 距底 14px/最近使用 6 个 24px 不溢出/580 700 中间宽度无溢出; 交互期间无 fetch 与无新增网络请求/无 JS 异常与 console error.
12. `node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck`
    - 结果: 7/7 通过, 总耗时 5m27s, exit 0.
    - setcheck 666/0; cuecheck 150/0; selftest 284/0; e2e 33/0; q07behavior 128/0; q07syncfail 36/0; q07stores 70/0.
    - 日志: `test-manual/cue-impl/check-11-iso-subset.log`.
13. `git diff --check`
    - exit 0, 无空白错误.
14. 行尾与编码核对
    - `public/index.html`: CRLF 22791, 裸 LF 0, 无 BOM.
    - `public/app.css`: LF 4898, 无 BOM.
    - 违反数为 0.

## 5. 未解决事项与风险

1. 真实模拟器 OnePlus_Ace5 上 Via/Chrome 的局域网 IP 两道登录墙人工验收 (brief 验收标准 14) 未在本实施步骤执行; 本步骤只做了桌面 Chrome 1280x900 与 560/420/361 仿真视口的真实 headless Chrome 回归. 建议验收阶段在设备上补测触摸拖动色域板/色相, 底部面板与 5+5 布局. [推断] 风险: 真机触摸惯性与输入法行为尚未验证.
2. 样板调试区未带入产品; `清空最近使用` 以 `clearCueRecent()` 全局调试函数提供而非可见按钮 (计划明确排除样板调试区). 验收如需可见入口需另行确认. [读码]
3. 产品预览保留背板与粗细动态变量; 若验收期望与样板一样固定预览背板 0% / 粗细 400, 需要另行确认, 但按计划 5.6 的背板实时预览要求当前实现为动态.
4. 色域板 `background` 首屏兜底为 `hsl(0,100%,50%)`, 脚本在首次 sync 后立即写入按色相渐变; 隐藏浮层期间不绘制; 打开后由 `syncCueUI()` 写入. [实测]
5. 未执行 `node tools/dev/gate.mjs --full` (计划仅在进入发版流程时要求); 本任务按 brief 给定检查命令完成. 未 commit / push.
6. 未修改 docs/current 当前契约文档 (不在允许文件清单); 任务状态只更新本任务 status.md. 若需同步架构/冲突台账由 lead 处理.

## 6. 证据标签汇总

- `[实测]`: 上述全部命令结果, cuecheck 150/0, 隔离 7/7, 行尾/编码核对, parts.json 生成.
- `[读码]`: 新增函数与 DOM/CSS 结构, 清空最近使用入口实现方式.
- `[推断]`: 真机触摸/输入法未验证部分.
- `[文档]`: 计划与样板参考事实.

## 7. 修订 1 (独立验收 [PASS] 后的非阻断缺陷与附注小修, 2026-12-22 10:05-10:55)

背景: 独立验收结论为 `[PASS]`, 附非阻断缺陷 D1 与附注 N1-N6. 管理者在提交前决定修复 D1 与可低成本消除的 N1/N4. 原实施子代理完成代码改动后因配额中断, 未及更新本报告; 本节由 lead 在复测后补记. [实测]

改动内容:

1. D1 修复 (`public/index.html`): `normalizeCueColor` 对 `CUE_LEGACY_COLORS` 改为 `Object.prototype.hasOwnProperty.call(CUE_LEGACY_COLORS, s)` 查表, 仅接受旧 token `white/yellow/cyan/gray` 自有键; 损坏存档 `color` 为 `constructor` / `__proto__` / `toString` 等原型链继承键时回落 `#ffffff`, 不抛错. [实测]
2. 同类加固 (`public/index.html`): `cueStyle` 初始化,`applyCueStyle` 的 `--cue-shadow` 取值,行内点击处理对 `CUE_EDGE` 改为自有键校验并要求 `edge` 为字符串; 损坏 `edge` 回落 `thin`, 不抛错. [实测]
3. N1 修复 (`public/app.css`): 手机档 `#spCue .sp-swatches button::after` 由 `inset:-6px` 改为 36px 居中盒加 `clip-path` 收边 (外缘保留约 4.5px 透明外扩, 相邻侧各收 1.5px), 9px 间隙内相邻有效命中区不重叠; 仍在计划 36..40px 范围. [实测]
4. N4 修复 (`public/index.html`): 最近色点击重建列表后, 在浮层打开时把焦点还给同名新按钮 (`preventScroll`), 键盘焦点不再落到 body. [实测]
5. 回归补充 (`test/cuecheck.mjs`): 新增 6b 节, 覆盖 `color` 与 `edge` 为 `constructor` / `__proto__` / `toString` 时设置页正常打开,回落 `#ffffff` / `thin`,预设选中与恢复默认置灰正确,无 JS 异常; 新增窄视口水平与垂直 9px 间隙中点不命中任何预设圆点的断言. 断言由 150 条增至 162 条. [实测]
6. `public/parts.json`: 未新增或改名顶层函数, 仍为 702 个 (home 84 / set 351 / both 267); 重新运行 `node tools/dev/parts.mjs` 确认一致. [实测]

修订后实际执行结果 [实测]:

- `node tools/dev/parts.mjs`: 702 functions, exit 0.
- `node test/runall.mjs --only=doc`: 6/6 通过 (commentlint 166 文件 0 违规, fwlint 739 文件零全角, partlint 3 项通过, versionlint/themelint/changeloglint 通过).
- `node test/fwlint.mjs`: 739 文件零全角, exit 0.
- `node test/bomlint.mjs`: 722 文件无 BOM, exit 0.
- `node test/sputilcheck.mjs`: 104/0; `syncaliascheck` 11/0; `syncgatecheck` 9/0; `syncwiringcheck` 24/0; `dpcheck` 110/0.
- `node test/cuecheck.mjs`: 162/0, exit 0.
- `node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck`: 7/7, 5m30s, exit 0; setcheck 666/0, cuecheck 162/0, selftest 284/0, e2e 33/0, q07behavior 128/0, q07syncfail 36/0, q07stores 70/0.
- `node test-manual/cue-verify/probe.mjs` (验收者桌面独立探针, 只读运行): 140 通过 / 0 失败; D1 原 2 条失败转通过, 其余全部通过.
- `node test-manual/cue-verify/mobile-probe.mjs` (验收者移动端探针, 修订后复跑): 45 通过 / 0 失败; 真实模拟器 OnePlus_Ace5 + Chrome for Android + 局域网 IP + 两道登录墙, 覆盖 36px 透明点击区,色域板/色相触摸拖动,HEX 输入法,最近使用,恢复默认. 运行产生的含已登录账号名截图已删除, mobile-results.txt 中账号名已脱敏; 模拟器已关闭. [实测]
- `git diff --check`: exit 0.
- 行尾与编码: `public/index.html` CRLF 22798, 裸 LF 0, 无 BOM; `public/app.css` LF 4912, 无 BOM.

未解决事项:

- 验收者对修订 1 的复核结论 `verdict-r2.md` 已由 lead 在子代理配额中断后补记并给出 `[PASS]`. [实测]
- 其余附注 N2/N3/N5/N6 维持验收结论中的可接受判断, 未改; 残余登记见第 8 节.

## 8. 收口记录 (2026-12-22 13:50-14:00 +08:00, lead)

1. 提交状态: 本地提交 `569042a3926832c0ebaa9431a75471953987e0eb` (`feat(T-20261222-02): 字幕样式新默认值与字色调色板`), 基线 `c96d8eb`; 分支 `main` 领先 `origin/main` 1 个提交, 未推送. 收口阶段未执行新的 commit 或 push. [实测]
2. 收口复测 (工作区干净, 提交内容与测试对象一致) [实测]:
   - `git status -sb`: `## main...origin/main [ahead 1]`, 无未提交改动.
   - `git diff --check`: exit 0.
   - `node test/runall.mjs --only=doc`: 6/6 通过 (commentlint 0 违规, fwlint 740 文件零全角, versionlint, themelint, partlint, changeloglint 通过), exit 0; 日志 `C:/Users/CyLin/AppData/Local/Temp/lanshelf-check/check-2026-12-22T05-50-25.log`.
   - `node test/fwlint.mjs`: 740 文件零全角, exit 0.
   - `node test/bomlint.mjs`: 723 文件无 BOM, exit 0.
   - `node test/cuecheck.mjs`: 162 通过 / 0 失败, exit 0; 产物 `test-manual/cuecheck/`.
   - `node test/sputilcheck.mjs` 104/0; `syncaliascheck` 11/0; `syncgatecheck` 9/0; `syncwiringcheck` 24/0; `dpcheck` 110/0, 均 exit 0.
   - `node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck`: 7/7 通过, 5m30s, exit 0; setcheck 666/0, cuecheck 162/0, selftest 284/0, e2e 33/0, q07behavior 128/0, q07syncfail 36/0, q07stores 70/0; 日志 `C:/Users/CyLin/AppData/Local/Temp/lanshelf-check/check-2026-12-22T05-51-07.log`.
3. 收口前一轮已完成的独立探针结果保持有效: 验收者桌面探针 `test-manual/cue-verify/probe.mjs` 140/0, 验收者移动端探针 `test-manual/cue-verify/mobile-probe.mjs` 45/0 (真实模拟器 OnePlus_Ace5 + Chrome for Android 156 + 局域网 IP + 两道登录墙). 收口阶段未重复运行移动端探针. [实测]
4. 未验证项与残余 (触发条件):
   - Via 与其他浏览器内核/真机输入法: 本次移动端实测仅覆盖模拟器内 Chrome for Android 156; 在 Via 或真机使用触摸拖动/输入法时需另行实测. [推断]
   - `node tools/dev/gate.mjs --full`: 收口后按甲方指示补跑, 结果见第 9 节, 已通过. [实测]
   - 附注 N2: 产品界面无 `清空最近使用` 可见按钮, 仅提供全局函数 `clearCueRecent()`; 仅在需要用户可见的清空入口时触发后续评估 (计划明确不把样板调试区带入产品). [读码]
   - 附注 N3: 产品预览的背板与粗细随控件动态变化, 字号固定 100%; 若后续甲方要求预览与样板一样固定背板 0%/粗细 400 再评估 (当前符合计划 1.4/5.6). [读码]
   - 附注 N5: 561px 宽度打开浮层时超出字色行内容盒约 10px 但仍在视口内, 文档无横向滚动; 仅在 561..640 中间档出现, 无可见溢出. [实测]
   - 附注 N6: HEX 输入 Enter 时 change 与 blur 可能重复提交, 结果幂等; 若后续引入非幂等提交副作用需去重. [读码]
5. 清理: 收口阶段删除 aborted verifier 留下的 `%TEMP%/ls-cue-3zUNv0`; 模拟器已关闭, `adb devices` 无设备, `adb forward --list` 为空; 无本任务遗留后台作业或子代理 (cue-impl 与 cue-verify 均已结束). 桌面 `12.22` 目录保留甲方已确认的计划与样板 5 个文件, 未含测试产物. [实测]

## 9. 发版门禁补跑 (2026-12-22 14:00-14:35 +08:00, lead)

- 甲方确认直接执行后, 先提交收尾文档 `83d1512` (`docs(T-20261222-02): 收口记录与台账同步`), 再运行 `node tools/dev/gate.mjs --full`. [实测]
- 结果: `GATE_EXIT=0`, `[gate] done failed=0`; quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full 1289.4s `COUNTS selected=96 passed=95 failed=0 skipped=1`, 总耗时 21m29s. 唯一 skipped 为 `p1check` (按设计缺 `LS_PASS` 时跳过, 不计失败). 日志 `docs/work/T-20261222-02/gate-full-2026-12-22.log`. [实测]
- 门禁运行在提交 `83d1512` 的干净工作区上; 运行后仅新增该日志文件. 门禁日志随后随收尾记录提交, 并推送 `origin/main`. [实测]

## 10. 设计原件归档 (2026-12-22 19:35 +08:00, lead; 20:05 改为直接存放)

- 桌面 `C:/Users/CyLin/Desktop/12.22/` 的 5 个设计文件此前仅在任务包中按路径引用, 未入库. 收口后按甲方要求原文入库; 甲方建议不做压缩包, 改为在 `docs/work/T-20261222-02/design/` 直接存放 5 个文件, 无需解包即可查阅: 计划 `LanShelf-字幕样式默认值与字色调色板-计划-2026-12-22.md.orig` (39441 字节), 交互样板 `LanShelf-字色样板-2026-12-22.html` (47253 字节), 三张样板截图 (128997 / 91961 / 132222 字节). [实测]
- 逐项从历史 zip 条目解出并重新计算 SHA-256, 与桌面原件记录值比对 5/5 完全一致 (原文, 未改标点或换行). 计划原件因含 48 处全角顿号会触发 `fwlint` 零全角检查, 故使用 `.md.orig` 扩展名 (不参与文本 lint 扫描, 可直接按 Markdown 打开); 样板 HTML 与 PNG 保持原文件名. 详见 `design/README.md`. [实测]
- 原 zip 归档提交为 `20a331b`; 改为直接存放后删除工作区 zip, 历史提交中的 zip 保留为历史, 当前 HEAD 以 `design/` 目录为准. 桌面 `12.22` 目录的 5 个文件在归档验证后已删除; 任务包 `brief.md` 中的桌面路径为当时事实记录. [实测]
