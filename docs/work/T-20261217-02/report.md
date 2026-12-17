# T-20261217-02 实施报告

任务编号: T-20261217-02

对应要求: 修复管理审计与运行日志在桌面端 [全屏 文本区] 退出后残留原生文本选区的问题, 补可失败的浏览器回归断言, 同步文档与测试.

## 1. 结论

- 产品修复: `public/app.css` `.lg-bar` 增加 `user-select:none;-webkit-user-select:none`; `public/index.html` `spAuditFullscreen` / `spLogFullscreen` 在早退判断后, 改状态与重画前调用 `spKillSelection()`. 正文 `.sp-log` 保持可选, 通用重画函数 `spRenderLog` / `spRenderAudit` 不加入清理调用. `[读码]`
- 回归断言固化在 `test/sbdeskfull.mjs`, 覆盖日志与审计两个分区的进入/退出, 顶栏禁选, 标题上真实鼠标拖动, 正文真实鼠标拖选, 通用重画函数不清理选区.
- 改前实测新增断言 8 处失败; 改后 `sbdeskfull` 通过. 定向 12 套件首轮 11/12, 唯一失败为 `syncaliascheck` 钉住 index.html CRLF 21612 行, 已同步为 21616 并复跑 58/0. 全量 `--iso` 结果见第 5 节. `[实测]`

## 2. 改动清单与文件指纹

| 文件 | 改动 | 结果 |
| --- | --- | --- |
| `public/app.css` | 约 4136 行 `.lg-bar` 规则追加两个属性, 仅此一处; 末尾保留原空行 | 402633 字节, LF 4801, 无 BOM, SHA-256 `4fdad634a859f119fa0b66076dbe2146b7be8ede4b131272b072df9bd6f0a2fb` |
| `public/index.html` | 两个全屏开关内各加注释 1 行与 `spKillSelection();` 1 行; 未新增顶层函数 | 1310120 字节, CRLF 21616, 裸 LF 0, 无 BOM, SHA-256 `3e4c7c7bb8e78bb8af6cf79db8408d96344d245a0dbe971179ac32b5d5fef70e` |
| `test/sbdeskfull.mjs` | 增加选区回归: `selStatus` / `clearSel` / `mouseDrag` 与每分区 5 组断言; 头部说明追加; 原高度链断言保留 | 17580 字节, LF 371, SHA-256 `a1185cb967bee27fd140adab1c2f152801c19bbc1e4f951db3cf3d439f17389a` |
| `test/runall.mjs` | 仅 sbdeskfull 条目的 note 文字补选区回归说明; 未改套件数与调度 | 54279 字节, SHA-256 `d8a107811733d012c2727783edcabb7fbd69a03b10128cdad1ba342b3eed3c01` |
| `test/README.md` | sbdeskfull 行补 2026-12-17 选区覆盖说明 | 41544 字节, SHA-256 `05dd591df08eba4f54d96ecdf2dc03a37a414379a4cb931e974ec90b8fcf5e6d` |
| `test/syncaliascheck.mjs` | index.html CRLF 21612 断言同步为 21616 (新增 4 行所致) | 9137 字节, SHA-256 `7a0cefc2ceacc5875f04e9118b0be2f495fa2c43862ff10833d1791674aa31d4` |
| `docs/current/ARCHITECTURE.md` | 第 7 节前端边界追加全屏文本区选区契约 1 条 | 33830 字节, SHA-256 `314280dce20374dcbb400152da754b2299d68cbea5c0bf478229425ed8ef748f` |
| `docs/work/T-20261217-01/manager-close.md` | 清理基线中已存在的 UTF-8 BOM (HEAD 首字节 `EF BB BF`), 仅去 BOM, 可见内容不变 | 2423 -> 2420 字节, 无 BOM, SHA-256 `1725c64edfb9d5783568fa833ed65e64ece7016b8ced3e59843e073594a56e3a` |

说明: `index.html` 保持 CRLF, 新增行尾部 CR 使 `git diff --check` 报 4 处 trailing whitespace, 属该文件 CRLF 基线的正常表现, 未把文件整体转为 LF. `app.css` 编辑时工具曾去掉文件末尾空行, 已补回 `\n`, 最终 diff 仅 `.lg-bar` 一行. `[实测]`

## 3. 根因与修法

- 根因 1: `.lg-bar` 与 `.lg-bar h2` 没有 `user-select:none`, 顶栏标题可被鼠标拖出原生选区. `.lg-bar` 容器一条规则覆盖两个分区顶栏; `.sp-log` 是 `.lg-bar` 的兄弟节点, 不继承, 正文保持可选. `[读码]`
- 根因 2: `spAuditFullscreen` / `spLogFullscreen` 在重画 `innerHTML` 前没有清除旧选区, Chrome 把旧选区按文本偏移重挂到新 DOM. 修法是在两个开关的早退判断之后, 改状态与重画之前调用现有 `spKillSelection()`; 进入与退出两个方向都覆盖; 刷新驻留直接恢复状态后首次绘制, 没有旧选区. `[读码]`
- 未改 `server.js`, `src/`, `public/sp-util.js`, 配置与数据. 未在 `spRenderLog` / `spRenderAudit` 通用路径加清理. `[实测]`

## 4. 回归断言与改前失败证据

改前 (仅新增 `test/sbdeskfull.mjs` 断言, 产品代码未改) 执行 `node test/runall.mjs --iso --only=sbdeskfull --timeout=180000` `[实测]`:

- SUMMARY 0/1 通过, 合计失败 8, 耗时 36.2s.
- 运行日志: 进入全屏后选区 `rangeCount=1 len=0` 判 FAIL; 顶栏 computed `bar=auto h2=auto` 判 FAIL; 标题内真实鼠标拖动选中 `运行日` 判 FAIL; 退出全屏后 `rangeCount=1 text=""` 判 FAIL; 正文鼠标拖动选中日志首行 OK.
- 管理审计: 同四项 FAIL (`管理审`, 退出后 `rangeCount=1 text=""`); 正文鼠标拖动选中 `读取中)` OK.
- 原高度链断言两分区均 OK (pre 占比 95%, 能滚), 未受新增断言影响.

改后过程与结果 `[实测]`:

- 首次改后运行出现 2 处失败, 原因在测试夹具: 顶栏已 `user-select:none` 后, 程序化对 h2 建立 Range 的 `toString()` 为空, 退出测试的前置条件 `beforeExit.text.length > 0` 不成立; 产品行为实际 `rangeCount=0`. 将退出测试的种子选区改到全屏正文 `#spLogText` / `#spAuditText` (正文仍可选中), 标题由 CSS 与真实鼠标拖动断言覆盖. 产品代码未因此改动.
- 重跑 `node test/runall.mjs --iso --only=sbdeskfull --timeout=180000`: SUMMARY 1/1 通过, 失败 0, 36.2s. 两分区各项 `[OK]`: 进入全屏清选区, 顶栏 `bar=none h2=none` 正文 `auto`, 标题真实拖动无选区, 退出全屏 `rangeCount=0`, 正文真实鼠标拖动可选中, 通用重画函数不含 `spKillSelection`.
- 断言中的 `mouseDrag` 通过 CDP `Input.dispatchMouseEvent` 发真实按下/移动/释放; 标题拖动文本改前可选中, 正文拖动改后仍可选中. headless 无法完全复刻 "拖出浏览器窗口", 桌面 Chrome 人手复验建议保留在最终验收说明中; 自动化覆盖了两层修法的可判别信号. `[实测]` + `[推断]`

## 5. 定向与静态检查

- 静态: `node --check test/sbdeskfull.mjs`, `test/runall.mjs`, `test/syncaliascheck.mjs` 退出 0; `node test/fwlint.mjs` 493 文件零全角; `node test/bomlint.mjs` 481 文件无 BOM; `node test/runall.mjs --only=doc` 6/6; `node test/sputilcheck.mjs` 292/0; `node test/syncaliascheck.mjs` 58/0; parts `analyze()` 顶层函数 658 / 8 轮; index.html 内 `spEsc(` 169 处. `[实测]`
- 定向命令: `node test/runall.mjs --iso --only=sbdeskfull,sbrepaint,e2e,setcheck,guardback,widecheck,admui,sputilcheck,syncaliascheck,syncgatecheck,syncwiringcheck,dpcheck --timeout=600000` `[实测]`
- 首轮 SUMMARY 11/12, 耗时 7m00s; 唯一失败 `syncaliascheck` 断言行数 21612, 已改测试断言为 21616 后单独复跑 58/0.
- 其余 11 项: setcheck 658/0, guardback 59 passed/0 failed, widecheck 52/0, admui 188/0, sbdeskfull 完成 (0 失败), sbrepaint 5/0, e2e 31/0, dpcheck 109/0, sputilcheck 292/0, syncwiringcheck 40/0, syncgatecheck 31/0.
- 全量 `node test/runall.mjs --iso --timeout=600000`: 2026-12-17 07:44:56 起, 总耗时 15m53s, **SUMMARY 55/55 通过**, exit 0, 临时目录 `%TEMP%\lanshelf-iso-z8BmE5` 成功结束后自动删除. `[实测]`
- 全量相关分项: setcheck 658 通过/0 失败, capcheck 26/0, setovroot 123/0, dlgback 完成, guardback 完成, mobilecheck 48/0, mobmenu 134/0, widecheck 52/0, landscapecheck 33/0, logpoll 完成, logboundcheck 19/0, admui 188/0, admcheck 66/0, synclive 120/0, p1check 完成 (0.0s, 无 LS_PASS 自动跳过, 非完整链路), selftest 284/0, cachecheck 98/0, docacheck 36/0, statscheck 30/0, tmodel 10/0, sbprobe2 12/0, **sbdeskfull 完成 (0 失败)**, sbrepaint 5/0, cssvar 8/0, themedark 16/0, e2e 31/0, sbrealtime 17/0, admsec 212/0, commentlint 0 违规, fwlint 495 文件零全角, tierlint 108/0, partlint 完成, sputilcheck 292/0, syncwiringcheck 40/0, syncgatecheck 31/0, syncaliascheck 58/0. 全量日志 `%TEMP%\lanshelf-check\check-2026-12-16T23-44-56.log` 与 `%TEMP%\T20261217-02-full-iso.log`. `[实测]`
- 补充: `runall --iso` 默认全量 55 条不包含 12 条 `groupOnly` 套件; 本次已在定向中执行 dpcheck 109/0, 其余 groupOnly 与前端改动无直接关系, 且未改服务端. 结案文档全部写入后的最终 lint 复核见 `manager-close.md`. `[实测]`

## 6. 未做与残留

- 收到甲方 2026-12-17 提交与归档指令后, 已完成本地提交 `b0dd3de`; 仓库无 remote, 未 push. 后续仅追加本提交哈希的文档补记.
- 未改 `server.js`, `src/`, 配置数据与其它计划文档.
- 除去 BOM 外未改 T-20261217-01 任何内容; 该 BOM 在 HEAD 中已存在, 属前序任务遗留的文件格式问题, 记录在此以便追溯.
- headless Chrome 真实鼠标拖动已覆盖顶栏与正文, 但无法完全复刻 "拖出浏览器窗口" 的物理指针越界; 两层修法 (CSS 禁选阻止起选, JS 重画前清任意存活选区) 均有自动化判别, 如需可在桌面 Chrome 按计划第五节步骤人工复验一次.
- 全量 `--iso` 已 55/55 通过; 12 条 `groupOnly` 未随全量重跑, 仅 dpcheck 在定向中实测通过, 其余与本任务无关.

## 7. 计划文档迁移归档 (2026-12-17)

- 甲方 2026-12-17 指示将桌面临时副本 `C:\Users\CyLin\Desktop\12.17\LanShelf-全屏文本区退出残留选区修复计划-2026-12-17.md` 迁入仓库. 全文归档为 `docs/work/T-20261217-02/plan.md`, 原桌面副本已删除. `[实测]`
- 迁移时仅做 ASCII 标点归一 (顿号转逗号, 章节编号后的顿号转点号), 存档状态与事实源路径更新, 第八节补计划迁移入库一条; 计划口径与实施结论未改. `[实测]`
- 归档后复核: `fwlint` 503 文件零全角, `bomlint` 491 文件无 BOM, doc 组 6/6. `[实测]`
- 归档提交: `edba11c` (本地 main; 仓库无 remote, 未 push). `[实测]`
