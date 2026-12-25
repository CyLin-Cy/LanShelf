# T-20261225-01 验收结论

任务编号: T-20261225-01
复核人: t01-reviewer
复核时间: 2026-12-26
复核轮次: 复审(首轮 [RETURN] 后修订复核)
基线提交: a0f0b286c23a7d8089c7e638cbff48c378ffba6e (HEAD 未变)

## 结论

[PASS] 接受.

首轮复核结论为 [RETURN], 原因是真实 Chrome(经典占位滚动条)下仅字幕可滚动菜单在 1305px, 361px, 176px 三档底部出现 11px 高横向滚动条, 而 selftest 因 `--hide-scrollbars` 与 `scrollWidth > clientWidth + 1` 判据漏检. 本轮修订在既有 `.ov-submenu` 规则增加 `overflow-x:hidden`, 并为 selftest 增加 `realScrollbars` 与 `hScroll <= 0.5` 等断言. 经独立测量, 变异测试, 新截图与最终全量日志核验, 横向滚动条已消除且回归能被新断言真实捕获, AC-01..AC-08 全部满足, 归档与门禁完整. 首轮缺陷已关闭.

## 首轮 [RETURN] 记录与修订内容

首轮复核(2026-12-26, 复核人 t01-reviewer)确认的缺陷:

- 真实页面截图 `desktop-1305-only-sub.png`, `mobile-361-only-sub.png`, `narrow-176-only-sub.png` 底部均可见横向滚动条; `real-page-metrics.json` 中可滚三档 `menuH - clientH = 13`(2px 边框 + 11px 横向滚动条), 不可滚动场景仅差 2.
- 根因: `.ov-submenu` 为 border-box + `width:max-content`, 8px 纵向滚动条使内容盒在 1305/361 变为 168px(176 档 132px), C1 的 `.vseg` min-width 恰好零余量贴合, Chrome 亚像素取整触发横向滚动条.
- selftest 的 `withChrome` 固定带 `--hide-scrollbars`, 桩内 menuW 为 178/142(真实为 186/150), 且 `overflowX` 只判 `scrollWidth > clientWidth + 1`, 因而假绿.

本轮修订(对应上述缺陷):

- `public/app.css`: 既有 `.ov-submenu` 规则内增加 `overflow-x:hidden`(保留 `overflow-y:auto`, width/max-width/padding/border/gap 未改); C1 `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}`, O2 `.ov-submenu .vhead{padding-bottom:4px}`, O1 `@media (max-width:720px)` 内 `.ov-submenu button{height:44px}` 三条规则取值与位置不变.
- `test/selftest.js`: `withChrome(fn, opts)` 增加可选 `realScrollbars`, 默认仍带 `--hide-scrollbars`; 仅 `sizeRun` 传 `{ realScrollbars: true }`; `SUB_SIZE_PROBE` 新增 `hScroll = offsetHeight - clientHeight - borderTop - borderBottom` 与 `overflowXStyle`; 桌面仅字幕, mixed, 361 仅字幕, 176 仅字幕 4 条断言加入 `hScroll <= 0.5`, 桌面仅字幕另加 `overflowXStyle === 'hidden'` 与 `menuW` 184-188px 区间, 锁定纵向滚动条确实占位.

## 复审依据

### 1. git 状态与改动范围 [实测]

- `git status --short`: 已跟踪修改仍仅 `docs/archive/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, `public/app.css`, `test/selftest.js`; 未跟踪 `docs/archive/2026-12-25-vsubmenu-size/`, `docs/work/T-20261225-01/`, `docs/work/T-20261226-01/`. 未评价 T-20261226-01.
- `git diff --numstat`: `docs/archive/README.md` 1/0, `docs/current/ARCHITECTURE.md` 1/0, `docs/current/BACKLOG.md` 1/0, `public/app.css` 13/1, `test/selftest.js` 200/4. 与修订说明一致.
- `public/app.css`: 唯一删除行为 `.ov-submenu` 规则中 `overflow-y:auto;overscroll-behavior:contain;...` 替换为 `overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;...`; 其余新增为 C1/O1/O2 与配套注释, 未改其他规则. `public/index.html`, `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md` 未改.
- `test/selftest.js`: 4 行删除均在 `withChrome` 参数与 spawn 参数重构, 现有断言未被改弱或删除; 新增 `realScrollbars`, `SUB_SIZE_PROBE` 的 `hScroll`/`overflowXStyle` 与 8 条尺寸断言. `realScrollbars` 仅 `sizeRun` 一处传 `true`.

### 2. 真实滚动条下修复效果与变异验证 [实测]

- 独立脚本 `%TEMP%\t01-review\layout-check.mjs` 用真实当前 `public/app.css`, 仅移除 `overflow-x:hidden` 的临时变异 CSS, 以及 `HEAD` 基线 CSS 三方对比(带经典占位滚动条的 headless Chrome, 不带 `--hide-scrollbars`, 夹具与 `renderSubMenu` 相同的 53 条仅字幕菜单):

| 视口 | CSS | menuW | .vseg 宽 | clientH | scrollH | 横向滚动条高度 | overflowX | overflowXStyle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1305x900 | 基线 | 124.8 | 106.8 | 882 | 1994 | 0 | false | - |
| 1305x900 | 当前(修复) | 186 | 168 | 882 | 2002 | 0 | false | hidden |
| 1305x900 | 变异(去掉 overflow-x:hidden) | 186 | 168 | 871 | 2002 | 11 | false | auto |
| 361x794 | 当前(修复) | 186 | 168 | 776 | 2686 | 0 | false | hidden |
| 361x794 | 变异(去掉 overflow-x:hidden) | 186 | 168 | 765 | 2686 | 11 | false | auto |
| 176x700 | 当前(修复) | 150 | 132 | 682 | 2686 | 0 | false | hidden |
| 176x700 | 变异(去掉 overflow-x:hidden) | 150 | 132 | 671 | 2686 | 11 | false | auto |

  横向滚动条高度按 `offsetHeight - clientHeight - borderTop - borderBottom` 计算. 当前 CSS 三档均为 0, 与更新后的 `real-page-metrics.json` 一致(desktopOnly `884/882` 差 2, mobile361 `778/776` 差 2, narrow176 `684/682` 差 2, 修复前均为 13); 仅移除 `overflow-x:hidden` 即复现 11px 横向滚动条, 且此时旧判据 `overflowX` 仍为 false, 说明新 `hScroll` 判据是有效补充.

- 断言变异测试: 在 `%TEMP%\t01-review\mut\` 复制 `public/` 与 `test/selftest.js`, `test/mobilecheck.mjs`, 仅在临时副本 `public/app.css` 去掉 `overflow-x:hidden` 后运行 `node test/selftest.js`. 结果 exit 1, `缩略图版式自检:289 PASS / 3 FAIL`, 失败项恰为:
  - `字幕菜单尺寸: 仅字幕时桌面 .vseg 宽度 >= 160px, 三行同宽(桌面 1280)`: `hScroll:11, overflowXStyle:"auto", overflowX:false, menuW:186`.
  - `字幕菜单尺寸: 手机 361x794 仅字幕 ...`: `hScroll:11, rowH:44, widths:[168,168,168]`.
  - `字幕菜单尺寸: 176px 极窄仅字幕 ...`: `hScroll:11, menuW:150, widths:[132,132,132]`.
  证明新断言能在经典占位滚动条下真实捕获横向滚动条回归, 不会因旧 `overflowX` 判据假绿.

- 修复后仓库重跑 `SELFTEST_SHOW_SIZE=1 node test/runall.mjs --iso --only=selftest`: 292 通过 / 0 失败, 1m25s, exit 0. SIZE 行关键值: d1280 仅字幕 `menuW=186, clientH=882, hScroll=0, overflowXStyle=hidden, clientW=176, scrollW=176, rowH=32, .vseg=168/168/168`; d720 仅字幕 `menuW=186, hScroll=0, rowH=44`; m361 仅字幕 `menuW=186, clientH=776, hScroll=0, rowH=44, .vseg=168/168/168`; n176 仅字幕 `menuW=150, clientH=682, hScroll=0, clientW=140, scrollW=140, rowH=44, .vseg=132/132/132`, 三格 43.3/44.3/44.3, `clipped:false`; mixed d1280 `menuW=241.7, hScroll=0`. 桩内 menuW 由修复前 178 变为 186, 证明 `realScrollbars:true` 已让纵向滚动条真实占位.

### 3. 截图复核 [实测]

- 新截图哈希与首轮不同: `desktop-1305-only-sub.png` 13C840F81D640C0A, `mobile-361-only-sub.png` ED90E6C4CA20771F, `narrow-176-only-sub.png` EF5EDF444A6F3495, `via-emulator-361-only-sub.png` CC46CCA0A559FC09; 三张不可滚动对照图 mixed/longname/via-short 哈希与首轮一致(渲染结果相同, 可重复).
- 逐张查看并放大三张可滚动图底部: 菜单底部干净, 仅右侧有纵向滚动条, 不再出现首轮的圆角灰色横向滚动条; 176px 三格 `-0.5s` / 复位符号 / `+0.5s` 仍完整无省略号, 面板 150px 完整在 176px 视口内; 手机 361 普通行与分段按钮均 44px; 模拟器 Via 重拍图面板完整在屏内, 无横向滚动条.
- 更新后的 `real-page-metrics.json`: desktopOnly `menuW=186, menuH=884, clientH=882, .vseg=168, 三格 55.3/56.3/56.3, rowH=32`; mobile361 `186/778/776, .vseg=168, 55.3/56.3/56.3, rowH=44`; narrow176 `150/684/682, .vseg=132, 43.3/44.3/44.3, rowH=44`; desktopMixed `201.3/389.5/388, .vseg=191.3, 63.1/64.1/64.1, rowH=32`; desktopLong `260/288/286, .vseg=250, 82.7/83.7/83.7, rowH=32`; viaShort `178/321/319, .vseg=168, rowH=32`. 全部 `clipped:false`, `headPadBottom:4px`.

### 4. 最终日志摘要 [读日志 + 复核重跑]

- `selftest-iso.log`: 292 通过 / 0 失败, 1m25s, 含 `SELFTEST_SHOW_SIZE=1` 的 SIZE 行(真实占位滚动条, 字段见第 2 节).
- `quick.log`: 9/9 通过, 8.3s. `doc.log`: 6/6 通过, 4.1s.
- `targeted-iso.log`: 4/4 套件通过, 2m31s; selftest 292/0, sbprobe2 12/0, mobilecheck 48/0, e2e 34/0.
- `iso-full.log`: `COUNTS selected=88 passed=88 failed=0 skipped=0`, `SUMMARY 88/88 通过, 总耗时 20m54s`; 其中 `setovroot 123 通过 / 0 失败 55.6s`; 日志无 XX/FAIL 失败套件行. 首轮完整 `--iso` 的 setovroot 冷启动超时已由本次最终全量 88/88 覆盖关闭; `setovroot-rerun.log` 保留为首轮历史证据.
- 复核者本轮独立重跑: `node --check test/selftest.js` exit 0; `node test/fwlint.mjs` 846 文件零全角 exit 0; `node test/bomlint.mjs` 829 文件无 BOM exit 0; `node test/runall.mjs --only=doc` 6/6 4.1s exit 0; `node test/runall.mjs --tier=quick` 9/9 4.6s exit 0; `git diff --check` exit 0; 隔离 selftest 292/0 1m25s exit 0.

### 5. AC-01..AC-08 逐项判定(修订后)

| 编号 | 判定 | 依据 |
| --- | --- | --- |
| AC-01 | 通过 | 1280 桩与 361 真实页面仅字幕 `.vseg` 168px(>=160), 三行同宽, 三格 55.3/56.3/56.3px 约 56px. |
| AC-02 | 通过 | 仅字幕桌面/手机三格 55-56px, 文字两侧余量约 13.9/12.5px(>=10), 面板 178-186px <=260px, `scrollWidth==clientWidth`, 无省略号无裁切, 无横向滚动条. |
| AC-03 | 通过(夹具数值说明见下) | 长音轨行仍撑宽面板: 真实 mixed 201.3px 面板 / 191.3px `.vseg` / 63.1-64.1px 三格, 32px 行高; 独立同夹具基线与当前宽度完全一致(230.9/220.9/73/74), 仅 O1/O2 引起高度/标题 padding 变化. 方案中 174.7/184.7/58 来自另一组音轨标签的合成夹具, selftest 桩标签更长(241.7/231.7), 属夹具内容差异, 不是宽度回归. |
| AC-04 | 通过 | 三项 `.vseg` 宽度一致(168/168/132), 高度与同面板普通行一致(桌面 32px, 手机 44px). |
| AC-05 | 通过 | 176px 视口面板 150px <=176px, `.vseg` 132px <=132px, 三格 43.3/44.3/44.3 文案完整无裁切; `hScroll=0`, `overflowXStyle=hidden`, 新截图底部无横向滚动条, 满足无横向溢出. |
| AC-06 | 通过 | 720px/361px/176px 的 `.ov-submenu` 普通行与分段按钮均 44px; 721px/1280px 为 32px; `#moreMenu` 手机仍 38px, 桌面 32px. |
| AC-07 | 通过 | `.vhead` computed padding-top 6px, padding-bottom 4px, padding-left 12px, 字号 11px, `.vv` margin-left 5px; 标题与下方控件间距约 3px 增到约 5px. |
| AC-08 | 通过 | 未改 HTML/JS/ARIA/服务端/配置/数据; 无横向溢出(三档 hScroll=0, 新截图与真实页面 metrics 证实); e2e 34/0 无 JS 异常; 最终完整 `--iso` 88/88, quick 9/9, doc 6/6, fwlint/bomlint/diff-check 通过. |

### 6. 归档与当前契约 [实测]

- `docs/archive/2026-12-25-vsubmenu-size/` 仍为 `README.md`, `manifest.json` 与方案原文 `整改方案-灯箱字幕菜单三项控件尺寸调整.md`; 归档原文保持原方案不变.
- 现场重算: 归档文件 34862 字节, SHA-256 `B3F0714E61DF2A3720F981F74B3D48F15808068342854CD439CA4D474FC6972E`, 与 manifest `archSha`/`archBytes` 一致; 归档文件以 `docs/work/T-20261225-01/plan.md` 全文(34572 字节, SHA-256 `A2E1688B2C9DA362E3FCAA45B5846D0FBDAD96B88D280F9D0064AE9461A684C5`)原样结尾, 与 manifest `origSha`/`origBytes` 一致; 多出 290 字节 historical 文件头, `mapped=0`.
- 桌面 `C:\Users\CyLin\Desktop\12.25\` 仅剩 T-02 方案 `整改方案-自建播放控制层与移动端手势.md`(46719 字节); 桌面 T-01 方案已删除, T-02 未动.
- `docs/current/ARCHITECTURE.md` 追加 1 条(含 `overflow-x:hidden` 与经典滚动条回归说明), 工作副本 LF 226 行(基线 225 行 LF), 已无 CRLF 警告, 无 BOM; `docs/current/BACKLOG.md` 追加 1 条(含 overflow-x:hidden 与首轮 RETURN 修复记录), LF 104 行(基线 103), 无 BOM; `docs/archive/README.md` 索引 +1. `fwlint` 846 文件零全角, `bomlint` 829 文件无 BOM, `git diff --check` exit 0.

### 7. 本轮复核实际执行命令与结果 [实测]

- `git status --short`, `git diff --numstat`, `git diff --check`, `git diff -- public/app.css`, `git diff -- test/selftest.js`, `git diff -- docs/archive/README.md docs/current/ARCHITECTURE.md docs/current/BACKLOG.md`: 结果见第 1 节; `git diff --check` exit 0 且无 CRLF 警告.
- `node --check test/selftest.js`: exit 0.
- `node test/fwlint.mjs`: `[ok] fwlint 846 文件, 零全角`, exit 0.
- `node test/bomlint.mjs`: `[ok] bomlint 829 文件, 无 BOM`, exit 0.
- `node test/runall.mjs --only=doc`: 6/6 通过, 4.1s, exit 0.
- `node test/runall.mjs --tier=quick`: 9/9 通过, 4.6s, exit 0.
- `$env:SELFTEST_SHOW_SIZE='1'; node test/runall.mjs --iso --only=selftest`: 292 通过 / 0 失败, 1m25s, exit 0; SIZE 行显示 d1280 `menuW=186 hScroll=0 overflowXStyle=hidden`, n176 `menuW=150 clientW=140 scrollW=140 hScroll=0`.
- `node %TEMP%\t01-review\layout-check.mjs`: 当前/变异/基线三方对比, 当前三档 hScrollbarPx=0, 变异三档 11, 基线 0, 结果见第 2 节.
- 临时副本变异测试: 复制 `public/` 与 `test/selftest.js`, `test/mobilecheck.mjs` 至 `%TEMP%\t01-review\mut\`, 去掉临时 `public/app.css` 的 `overflow-x:hidden` 后 `node test/selftest.js`: 289 PASS / 3 FAIL, exit 1, 失败项为桌面 1280, 手机 361, 极窄 176 仅字幕三条尺寸断言(均 `hScroll:11`), 见第 2 节.
- `node %TEMP%\t01-review\manifest-check.cjs`, `node %TEMP%\t01-review\eol-check.cjs`: 哈希, 字节数, 行尾, BOM 结果见第 6 节.
- 复核期间仅写 `docs/work/T-20261225-01/verdict.md` 一个仓库文件; 其余临时脚本与放大截图在 `%TEMP%\t01-review\`. 重跑测试后 `git status --short` 与复核前一致, 无已跟踪文件被改写.

## 发现的问题

- 无阻塞问题. 首轮阻塞缺陷(经典占位滚动条下 11px 横向滚动条及 selftest 漏检)已修复并经独立复现验证关闭.
- 非阻塞观察 1: `docs/work/T-20261225-01/evidence/README.md` 仍是首轮版本, 其中 `iso-full.log` 一行仍写"完整 --iso 88 项 87 通过; 唯一失败 setovroot 的 列出盘符", 与当前最终 `iso-full.log` 的 88/88, setovroot 123/0 不一致; `setovroot-rerun.log` 现为首轮历史证据. 建议提交前顺手更新该索引说明, 不影响产品验收.
- 非阻塞观察 2: 修订说明与 report 中"8 条尺寸断言加入 hScroll <= 0.5"表述略宽, 实际为 4 条断言含 hScroll 判定(桌面仅字幕, mixed, 361 仅字幕, 176 仅字幕), 其中桌面仅字幕另含 `overflowXStyle === 'hidden'` 与 `menuW` 184-188 区间; 变异测试证明桌面 1280, 手机 361, 极窄 176 三条仅字幕断言足以捕获回归, 覆盖充分.
- 非阻塞观察 3: AC-03 的方案参考值 174.7/184.7/58 来自另一组音轨标签的合成夹具; 真实 mixed 为 201.3/191.3/63.1-64.1, selftest 桩为 241.7/231.7. 独立同夹具基线与当前宽度完全一致, 属夹具内容差异, 不是宽度回归.
- 非阻塞观察 4: 首轮完整 `--iso` 的 setovroot `列出盘符` 冷启动超时已在最终全量 88/88 中消失(setovroot 123/0), 无需处理.

## 要求修订

- 无阻塞修订项. 建议提交前更新 `evidence/README.md` 的 `iso-full.log` 摘要为最终 88/88 并注明 `setovroot-rerun.log` 为首轮历史证据(非阻塞).

## 复核意见

首轮 [RETURN] 所指的横向滚动条回归已由 `.ov-submenu` 增加 `overflow-x:hidden` 修复, 真实页面三档 `menuH - clientH` 由 13px 降为 2px(仅边框), 新截图底部无横向滚动条, 176px 三格文案仍完整. selftest 的 `realScrollbars: true` 使纵向滚动条真实占位(menuW 186/150), `hScroll <= 0.5` 与 `overflowXStyle` 断言经变异测试可真实捕获 11px 横向滚动条; 修复后 292/0 且完整 `--iso` 88/88. AC-01..AC-08 全部满足, 归档 manifest 哈希与字节数复核一致, 当前契约与桌面文件状态正确. 结论 [PASS], 可提交推送 T-01 相关显式路径(不包含未跟踪的 T-20261226-01).
