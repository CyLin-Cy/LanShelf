# T-20261217-02 验收结论

任务编号: T-20261217-02

验收角色: 独立验收者 (verifier)

验收时间: 2026-12-17 07:44 +08:00

基线提交: HEAD daac63a (工作区含本任务未提交改动)

结论: [PASS] 接受

## 1. 独立执行的命令与关键输出 [实测]

1. `node test/fwlint.mjs`
   - 输出: `[ok] fwlint   494 文件, 零全角`, exit 0.
   - 说明: 较 report 中 493 多 1, 因 report.md 落盘后纳入扫描; 仍为零全角.

2. `node test/bomlint.mjs`
   - 输出: `[ok] bomlint  482 文件, 无 BOM`, exit 0.

3. `node test/runall.mjs --only=doc`
   - 输出: `SUMMARY 6/6 通过, 总耗时 4.1s`, exit 0.
   - 分项: commentlint 违规 0 处 (基线 0); fwlint 494 文件零全角; versionlint 1.11.0 两处一致; themelint 10 项一致; partlint counts 一致 (home 72 / set 325 / both 261, 合计 658) 0 违规; changeloglint 4 项 0 违规.

4. `node test/runall.mjs --iso --only=sbdeskfull,syncaliascheck --timeout=180000`
   - 输出: `SUMMARY 2/2 通过, 总耗时 36.3s`, exit 0.
   - sbdeskfull: 合计失败 0 (36.1s).
     - 运行日志: 进入全屏选区 rangeCount 1 len 2760 -> rangeCount 0 len 0 [OK]; 高度链 pre 占比 95% 能滚 [OK]; 顶栏禁选 bar=none h2=none 正文=auto [OK]; 标题内鼠标拖动 rangeCount 0 text "" [OK]; 退出全屏选区 rangeCount 1 len 1376 -> rangeCount 0 len 0 [OK]; 正文鼠标拖动 rangeCount 1 len 19 text "2026-12-17 07:43:34" [OK]; 通用重画不清理选区 log=false audit=false [OK].
     - 管理审计: 进入全屏选区 rangeCount 1 len 8 -> rangeCount 0 len 0 [OK]; 高度链 pre 占比 95% 能滚 [OK]; 顶栏禁选 bar=none h2=none 正文=auto [OK]; 标题内鼠标拖动 rangeCount 0 text "" [OK]; 退出全屏选区 rangeCount 1 len 1376 -> rangeCount 0 len 0 [OK]; 正文鼠标拖动 rangeCount 1 len 4 text "读取中)" [OK]; 通用重画不清理选区 log=false audit=false [OK].
   - syncaliascheck: 通过 58 条, 失败 0 条.
   - 隔离实例: http://127.0.0.1:8790/ (临时目录 C:\Users\CyLin\AppData\Local\Temp\lanshelf-iso-KSyPhK); 成功结束后 runall 已自动删除临时目录, 无失败目录残留.

5. 写入本 verdict.md 后复核 `node test/fwlint.mjs`: `[ok] fwlint   495 文件, 零全角`, exit 0.

## 2. 逐项独立核对

### 2.1 public/app.css [读码 + 实测]

- `git diff --numstat`: `1 1 public/app.css`, 唯一有效改动为 `.lg-bar` 规则行尾追加 `;user-select:none;-webkit-user-select:none}`.
- 文件为 LF 4801 行, CRLF 0, 裸 LF 0, 无 BOM; 402633 字节, SHA-256 `4fdad634a859f119fa0b66076dbe2146b7be8ede4b131272b072df9bd6f0a2fb`, 与 report 一致.
- `.sp-log` 自身及其它规则未加禁选; 浏览器实测正文 computed user-select 为 auto, 真实鼠标拖动可选中.

### 2.2 public/index.html [读码 + 实测]

- `git diff --numstat`: `4 0 public/index.html`, 只在 `spAuditFullscreen` (line 17885) 与 `spLogFullscreen` (line 19997) 的早退 `if (SP.xxx.big === want) return;` 之后, 修改状态与重画之前各加 1 行注释与 1 行 `spKillSelection();`; 其它路径无改动.
- `spRenderLog` 与 `spRenderAudit` 函数体内无 `spKillSelection`; 全文件 `getSelection` / `removeAllRanges` 仅出现在 `spKillSelection` 定义处 (lines 12867-12868).
- 未新增顶层 function; syncaliascheck 实测 `analyze()` 顶层函数 658 通过; partlint counts 合计 658.
- `spEsc(` 调用点计数 169.
- 文件 CRLF 21616, 裸 LF 0, 无 BOM; 1310120 字节, SHA-256 `3e4c7c7bb8e78bb8af6cf79db8408d96344d245a0dbe971179ac32b5d5fef70e`, 与 report 一致.

### 2.3 test/sbdeskfull.mjs 判别力 [读码 + 实测]

- 覆盖两个分区: 进入前正文选区 -> 进入后 `rangeCount === 0` 且文本为空; 顶栏 `.lg-bar` 与 `h2` computed `user-select` 为 none, 正文不为 none; 标题上经 CDP `Input.dispatchMouseEvent` 真实按下/移动/释放后 `rangeCount === 0` 且文本为空; 退出前正文选区 -> 退出后 `rangeCount === 0` 且文本为空; 正文真实鼠标拖动可选中; `spRenderLog` / `spRenderAudit` 源码串不含 `spKillSelection`.
- 改前失败 8 处与 report 一致: 每个分区 4 处 (进入残留, 顶栏 CSS 未禁选, 标题拖动产生选区, 退出残留), 两分区共 8 处; 正文拖动与高度链改前即 OK, 合计仍为 8, 与 report 第 4 节相符.
- 改后首次夹具调整属实: 顶栏 `user-select:none` 后, 程序化在 h2 建立 Range 的 `toString()` 为空, 不满足退出前置 `beforeExit.text.length > 0`; 将退出种子选区改到正文 `#spLogText` / `#spAuditText` 后通过. report 第 4 节如实记录该调整. 标题仍由 CSS 断言与真实鼠标拖动覆盖, 且 `spKillSelection()` 清除任意来源选区, 对产品行为的判别力未被削弱.
- report 已注明 headless 不能完全复刻把指针拖出浏览器窗口; 建议结案说明保留桌面 Chrome 人工复验.

### 2.4 文档与测试同步 [读码 + 实测]

- `test/syncaliascheck.mjs`: index.html CRLF 断言行由 21612 改为 21616, 与当前文件 (21616 / 裸 LF 0) 一致; 隔离实跑 58 通过 / 0 失败.
- `docs/current/ARCHITECTURE.md`: 第 7 节前端边界追加 1 条全屏文本区选区契约.
- `test/README.md`: `sbdeskfull.mjs` 行补 2026-12-17 选区覆盖说明.
- `test/runall.mjs`: 仅 `sbdeskfull` 条目的 note 补选区回归说明, 未改套件清单与调度.
- 基线 BOM 清理: HEAD 中 `docs/work/T-20261217-01/manager-close.md` 首 3 字节为 239 187 191; 当前 2420 字节无 BOM; 去掉 BOM 后与 HEAD 剩余 2420 字节逐字节一致; report 第 2 节与第 6 节记录清楚, 且属 brief 允许的修改范围.

### 2.5 report.md 如实性 [读码 + 独立复跑]

- report 第 4 节记录改前新增断言 8 处失败与改后首次夹具调整; 改前输出无法在不改产品的只读验收中复现, 其失败点数与当前断言结构一致. [读码]
- report 第 5 节记录定向 12 套件首轮 11/12, 唯一失败 syncaliascheck 行数钉死 21612, 改为 21616 后单独复跑 58/0. 该定向批次未由验收者重跑, 属 [文档] 转述; 其中 sbdeskfull 与 syncaliascheck 已由本次独立隔离实跑复现通过. [实测]
- 全量 `--iso` 未执行, report 第 5 节仅指向补记, 第 6 节声明未做与残留, 未宣称全量通过; 本验收亦不声称全量通过. [读码]

## 3. 发现的问题或偏差

1. 非阻断: `docs/work/T-20261217-02/status.md` 仍为 "当前状态: running", 且写有 "report.md 与 manager-close.md 尚未写入", 与 report.md 已落盘不一致; 由管理者在结案时更新.
2. 非阻断: 本次 fwlint / bomlint 文件数 (494 / 482) 与 report 中 (493 / 481) 各差 1, 因 report.md 落盘后被纳入扫描; 两次均为通过.
3. 非阻断提示: 自动化覆盖真实鼠标拖动与程序化选区, headless 不能模拟指针拖出浏览器窗口; 结案说明可保留桌面 Chrome 人工复验建议.
4. 全量 `node test/runall.mjs --iso` 尚未执行, 由管理者在验收后执行并如实记录; 本结论仅代表本次独立核对与上述定向检查.

## 4. 验收判定

产品改动范围与注入位置, 行尾与函数计数, 回归断言判别力, 文档与测试同步, 报告如实性均符合任务包及本次验收要求.

结论: [PASS] 接受

后续 (管理者): 执行全量 `node test/runall.mjs --iso`, 如实记录结果并更新 status.md 结案; 本次验收未执行 git commit 或 git push, 仅写入本文件.
