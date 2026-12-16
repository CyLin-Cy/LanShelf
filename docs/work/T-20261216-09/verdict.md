# T-20261216-09 验收结论

任务编号: T-20261216-09

验收者: verifier-11 (独立只读复核)

验收日期: 2026-12-16

基线 HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76` (与 brief 一致, 未提交)

## 结论

**PASS**

13 个监督器函数中 10 个逐字节一致, 3 个差异全部落在 UI 触达行且非 UI 实参逐字相同; UI 边界, 注入点实参映射, 加载方式, 5.1 语法, 既有断言未放宽, 文案未变, 7 支检查全部达到预期.

阻断问题 0 个, 建议 4 条.

## 逐项核对表

| 序 | 核对点 | 结论 | 证据强度 | 关键位置 |
| --- | --- | --- | --- | --- |
| 1 | 13 函数逐函数等价 | 通过: 10 逐字节一致, 3 仅 UI 触达行不同 | [实测] | `backup/rollback-T-20261216-09/tray.ps1` 与 `tray-supervisor.ps1` |
| 2 | UI 边界 (无 WinForms 等) | 通过: 8 类模式全部 0 处 | [实测] | `tray-supervisor.ps1` 全文 |
| 3 | `$script:SupUi` 五键实参映射 | 通过: 8 个场景的记录实参与抽出前逐字相同 | [实测] | `tray.ps1` 的 `SupUi` 块; `tray-supervisor.ps1` 的 `Alert`/`Balloon`/`NewTimer`/`OnRestartOk`/`RestartBalloon` 调用点 |
| 4 | 加载方式与 BOM | 通过: dot-source 单行载入, 0 处重复定义, 两文件首三字节 239,187,191 | [实测] | `tray.ps1` 的 `. (Join-Path $script:Root 'tray-supervisor.ps1')` |
| 5 | Windows PowerShell 5.1 语法 | 通过: 两文件各 0 语法错误 | [实测] | `Parser::ParseFile`, PSVersion 5.1.26100.10248 |
| 6 | 测试未放宽 | 通过: 既有断言 0 删 0 改, 新增 31 条 | [实测] | `test/trayhealthcheck.mjs` 与快照 diff |
| 7 | 文案未变 | 通过: 23 条日志载荷, 3 条气泡, 2 条消息框全部逐字一致 | [实测] | 见下第 7 节 |

### 1. 逐函数等价 (自算, 未引用 report 数字)

做法: 自写脚本按函数名从快照与当前文件各自截出函数体 (按花括号深度配对), 去注释 (`<# #>` 块注释与行内 `#`, 字符串内的 `#` 不误伤), 归一空白后比较.

结果: `identical=10 differing=3 missing=0`.

10 个"完全一致"的函数另做了一次**保留注释的原始字节**比较, 10 个全部逐字节相同:

| 函数 | 快照行数 | 当前行数 | 归一后字符数 | 原始字节比较 |
| --- | --- | --- | --- | --- |
| `Test-PortBusy` | 8 | 8 | 300 | 一致 (319 字节) |
| `Get-ErrLogTail` | 9 | 9 | 249 | 一致 (275 字节) |
| `Start-Server` | 98 | 98 | 2436 | 一致 (2755 字节) |
| `Stop-Server` | 43 | 43 | 1203 | 一致 (1463 字节) |
| `Restart-Server` | 5 | 5 | 91 | 一致 (97 字节) |
| `Get-HealthIntervalMs` | 5 | 5 | 167 | 一致 (173 字节) |
| `Get-HealthTimeoutSec` | 5 | 5 | 161 | 一致 (167 字节) |
| `Get-HealthFailMax` | 5 | 5 | 152 | 一致 (158 字节) |
| `Health-Decide` | 16 | 16 | 312 | 一致 (351 字节) |
| `Health-ProbeOnce` | 12 | 12 | 437 | 一致 (467 字节) |

3 个差异函数用 token 级 LCS diff 展开, 逐个 hunk 判定:

- `Health-OnProbeResult`: 2 个 hunk, 均为 UI 触达.
  - `Show-RestartBalloon` -> `& $script:SupUi.RestartBalloon`.
  - `if ($script:Ni) { $script:Ni.ShowBalloonTip(4000, '...', "...", 'Warning') }` -> `& $script:SupUi.Balloon 4000 '...' "..." 'Warning'`.时长 4000, 标题, 正文, 图标 `Warning` 逐字相同.
- `Start-HealthWatch`: 2 个 hunk, 均为定时器创建.
  - `New-Object System.Windows.Forms.Timer` + `$tm.Interval = $ms` + `$tm.add_Tick({` -> `& $script:SupUi.NewTimer $ms {`.
  - `})` + `$tm.Start()` -> `}`.
- `Start-RestartNow`: 6 个 hunk, 均为 UI 触达 (两处消息框, 三行收尾, 两处气泡).

**Tick 脚本块逐字保留**: 直接取快照与当前文件里 `add_Tick({` 的下一行做字节比较, 两边均为
`    try { Health-ProbeOnce } catch { Write-TrayLog "探活调度异常: $(Get-ErrText $_)" }`, `-ceq` 为 True.5 行换 1 行只发生在容器写法, 块内文本未动.

### 2. UI 边界

对 `tray-supervisor.ps1` 全文做逐项搜索, 结果全部 0 处:

| 模式 | 命中数 |
| --- | --- |
| `System.Windows.Forms` | 0 |
| `System.Drawing` | 0 |
| `Add-Type` | 0 |
| `ShowBalloonTip` | 0 |
| `MessageBox` | 0 |
| `New-Object System.Windows.Forms.Timer` | 0 |
| `Application::Run` / `ApplicationContext` | 0 |
| 主流程标记 (`# =====...===== 主流程`) | 0 |

附加核对 (任务未列, 但同属越界风险): `$script:Ni` 在监督器层 0 处.快照里 `Health-OnProbeResult` 曾直接读 `$script:Ni`, 当前已不再读, 图标对象完全留在宿主侧.

### 3. 注入点实参映射 (最易错项, 逐项比对)

`tray.ps1` 的 `$script:SupUi` 为 Hashtable, 实测键集合 `Alert,Balloon,NewTimer,OnRestartOk,RestartBalloon` 共 5 个, 与监督器 5 个调用点一一对应.

静态比对: 快照与当前各自的字符串字面量多重集, 13 个函数逐个比.12 个完全相同; `Start-RestartNow` 少 4 个 (`'OK'` x2, `'Warning'` x2), 原因是这两个常量随消息框调用一起移进了 `tray.ps1` 的 `Alert` 实现体内 (`[System.Windows.Forms.MessageBox]::Show($text, $title, 'OK', 'Warning')`).这是**搬运**而非丢失, 已确认这 4 个字面量在 `tray.ps1` 中存在.

**参数顺序核对 (核心)**:

- 抽出前: `[System.Windows.Forms.MessageBox]::Show(正文, 标题, 'OK', 'Warning')`, 即形参序为 正文, 标题, 按钮, 图标.
- 注入后: `Alert` 的签名是 `param($title, $text)`, 体为 `Show($text, $title, 'OK', 'Warning')`.调用侧写 `& $script:SupUi.Alert '需要重启服务' (正文)`.
- 所以 `Alert` 的形参序是 标题, 正文, 与 `MessageBox::Show` 的 正文, 标题 **相反**, 并在 `Alert` 体内对调回来.对调正确, 不是简单照抄.

不只看数量, 我做了运行时实测: 用 `Add-Type` 伪造 `System.Windows.Forms.MessageBox` 与 `Forms.Timer`, 让它们把收到的实参记下来, 然后把**同一套桩**分别套在快照 `tray.ps1` 与当前 `tray.ps1` 上跑 8 个场景, 输出逐字节 diff:

```
场景                                    记录到的调用 (类型 | 参数)
A 非本托盘拉起 -> 消息框                  MESSAGEBOX | 正文 | 需要重启服务 | OK | Warning
B 重启抛异常 -> 消息框                    MESSAGEBOX | 重启失败:... | 需要重启服务 | OK | Warning
C 重启成功且 Owned                        MENU | False ; RESTARTBALLOON | called
D 重启成功但非本托盘 -> 气泡              BALLOON | 3000 | Lan Shelf - 服务不是本托盘拉起的 | ... | Warning
E 重启失败 -> 气泡                        BALLOON | 3000 | Lan Shelf - 重启失败 | 服务没有起来,详情见 logs\tray.log. | Error
F 探活重启失败 -> 气泡                    BALLOON | 4000 | Lan Shelf - 服务没有响应 | 连续 3 次探活失败, ... | Warning
G 探活重启成功 -> RestartBalloon          RESTARTBALLOON | called
H Start-HealthWatch -> 定时器             type=System.Windows.Forms.Timer interval=700 started=True tickIsScriptBlock=True
```

`git diff --no-index` 结果: **NO DIFF**.即 8 个场景下, 抽出前后到达 WinForms 的实参元组完全一致, 包含消息框的 正文/标题/按钮/图标 与气泡的 时长/标题/正文/图标.

补充实测 (任务未点名但同属等价性风险): 快照在 `Health-OnProbeResult` 内用 `if ($script:Ni)` 守卫"图标未建好时不弹气泡"; 当前把守卫移进了 `tray.ps1` 的 `Balloon` 体 (`if (-not $script:Ni) { return }`).在 `$script:Ni = $null` 条件下对拍两边, 均只产生 1 次消息框调用,0 次气泡调用, 行为一致.这是守卫位置的结构性搬迁, 不是行为变更.

### 4. 加载方式与 BOM

- `tray.ps1` 以单行 `. (Join-Path $script:Root 'tray-supervisor.ps1')` 载入, 前后各有一行注释说明职责与作用域共享.在快照与当前的全文件 diff 中, 这是唯一一个 hunk (`@@ -333,343 +333,41 @@`), 且前缀 (1..332) 与后缀 (快照 676 起 / 当前 374 起) 分别与快照**逐字节相同** (13363 与 15656 字符, `-ceq` 为 True).即除监督器段外, `tray.ps1` 一个字节没动.
- 重复定义: `tray.ps1` 中 13 个函数名 0 处 `function` 定义; `tray-supervisor.ps1` 中 13 个各 1 处.用 PowerShell AST 交叉验证: `tray.ps1` 19 个 `FunctionDefinitionAst` 全为 UI 侧, `tray-supervisor.ps1` 13 个全为监督器侧, 无交集.
- BOM: `tray.ps1` 首三字节 239,187,191; `tray-supervisor.ps1` 首三字节 239,187,191.两文件均为 CRLF (777 与 368 个行尾, 无裸 LF).
- 独立可加载: 单独 `. tray-supervisor.ps1` 后 13 个函数全部可用 (`missing functions: [] count=0`), `$script:` 健康状态初值齐全 (FailCount=0, Timer=null, Busy=False, Restarting=False, WasFailing=False), 默认值 30000/3/3, `$script:SupUi` 为 `$null`.此时触碰 UI 的调用会**抛错**而不是静默跳过 (`Alert` 与 `NewTimer` 路径均抛 `The expression after '&' in a pipeline element produced an object that was not valid`), 与文件头注释"缺一个就在调用处抛错, 不静默降级"一致.注意: `Health-OnProbeResult` 内的 `Balloon` 调用被 `try/catch` 包住, 缺键时只写日志不外抛, 这是快照原有的结构, 未改.

### 5. Windows PowerShell 5.1 语法

用 `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` (PSVersion 5.1.26100.10248, 非 pwsh 7) 跑 `[System.Management.Automation.Language.Parser]::ParseFile`:

| 文件 | token 数 | 语法错误 | 函数定义 |
| --- | --- | --- | --- |
| `tray.ps1` | 4445 | 0 | 19 |
| `tray-supervisor.ps1` | 1786 | 0 | 13 |

两文件均零语法错误.

### 6. 测试未放宽

- `git diff --no-index --numstat` 对 `test__trayhealthcheck.mjs` -> `test/trayhealthcheck.mjs`: `81 0`, 即**新增 81 行, 删除 0 行**.
- 更强的一步: 按 diff 的 hunk 行号把当前文件里的 81 个新增行剔除, 重建结果与快照**逐字节相同** (13044 = 13044, True).这证明既有断言文本一个字符都没被改写, 不是"看起来没删".
- 断言计数 (自算, 按 `ok(` 调用点): 快照 16 条 PowerShell 侧 + 19 条 JS 侧 = 35 个静态调用点; 其中 1 条在"逐 node PID"循环体内, 真机段有 2 个 PID 时实际执行 36 条 (与 report 的"原 36 条"吻合, 该 36 为 [推断] 算术, 我未回滚文件实跑).当前 34 + 32 = 66 个静态调用点, 同一循环执行 2 次, 实跑 67 条 [实测].
- 新增 31 条按段落分布 (自算): UI 参数逐字核对 +7, 定时器工厂 +5, `Start-RestartNow` UI 触达 +6, 边界静态文本 +13.覆盖了 brief 要求的 (a)(b)(c) 三组.

### 7. 文案未变

- 日志: 快照监督器段 (334-674) 与当前 `tray-supervisor.ps1` 各有 23 处 `Write-TrayLog`, 载荷多重集比较**完全相同**, 无增无减无改写.
- 气泡: 3 条 (`Lan Shelf - 服务没有响应` / `Lan Shelf - 服务不是本托盘拉起的` / `Lan Shelf - 重启失败`) 的标题, 正文, 图标, 时长在运行时对拍中逐字一致 (见第 3 节).
- 消息框: 2 条 (`需要重启服务` 标题 + 两段正文) 与 按钮 `OK` / 图标 `Warning` 在运行时对拍中逐字一致.
- 探活默认值与环境变量名: 30000 / 3 / 3, `LANSHELF_HEALTH` / `HEALTH_INTERVAL_MS` / `HEALTH_TIMEOUT_SEC` / `HEALTH_FAIL_MAX` 均未变 [读码 + 实测默认值].

## 测试复跑表

全部在 `E:\LanShelf` 下用 pwsh 执行, 时间取本机 Stopwatch.

| 套件 | 通过 | 失败 | 耗时 | 退出码 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `node test/trayhealthcheck.mjs` | 67 | 0 | 28.87s (首跑) | 0 | 端口 8808; 另跑第二次 28.7s, 同样 67/0 |
| `node test/bomlint.mjs` | 345 文件 | 0 | 0.1s | 0 | 无 BOM |
| `node test/commentlint.mjs` | 违规 5 处 (基线 32) | - | 3.61s | 1 | 扫描 111 文件; 退出码 1 是"有违规"的既定语义, runall 按基线判绿 |
| `node test/fwlint.mjs` | 357 文件 | 0 | 0.31s | 0 | 零全角 |
| `node test/runall.mjs --only=doc` | 6 | 0 | 4.2s | 0 | SUMMARY 6/6 |
| `node test/shutdowncheck.mjs` | 46 | 0 | 3.05s | 0 | - |
| `node test/gracetailcheck.mjs` | 33 | 0 | 11.33s | 0 | - |

`trayhealthcheck` 真机段实测细节 (与 report 描述一致, 本次独立复现): 临时实例拉起, `tray.log` 出现 `健康探活已启动: 每 600 ms 一次 /api/stats, 超时 1s, 连续 3 次失败自动重启`; 2.6s 内无误报; `server.out.log` 有 `GET 200 /api/stats`; 卡死后端口仍通但 HTTP 1.2s 无应答; 连续 3 次失败触发真重启 (PID 84 -> 3536, 第二次 7288 -> 16320); 日志顺序为 失败达阈值 -> 结束旧 node -> 自动重启成功; 到点退出且端口释放, 两个 node PID 均被收走.

### 残留测试进程与清理

- 首跑前检查: 端口 8808 无监听; `Get-CimInstance Win32_Process` 过滤 `CommandLine` 含 `fb-trayhealth-` 的 `node.exe` 为 0 个.**本次未发生残留, 未执行任何进程结束操作**.这与 report 里"清掉 PID 13788"的经历不同, 属环境差异, 不是缺陷.
- 两次跑完后复查: 端口 8808 仍无监听, `fb-trayhealth-` 的 `node.exe` 为 0 个.

### 隔离与不可触碰对象

| 项 | 运行前 | 运行后 | 判定 |
| --- | --- | --- | --- |
| `logs/admin-audit.log` | 18212 / 2026-12-16 02:06:59 | 同 | 未变 |
| `logs/server.diag.log` | 175266 / 2026-12-15 10:11:02 | 同 | 未变 |
| `logs/server.err.log` | 0 / 2026-12-15 10:08:33 | 同 | 未变 |
| `logs/tray.log` | 131826 / 2026-12-15 10:08:34 | 同 | 未变 |
| `logs/server.out.log` | 110987 / 2026-12-16 05:19:46 | 同 | 未变 |
| `config/` 8 文件 | 长度与 mtime 全记 | 全部未变 | 未变 |
| PID 10724 (node) | 存活 | 存活 | 未触碰 |
| PID 16420 (node) | 存活 | 存活 | 未触碰 |
| 开机自启快捷方式 | Startup 目录无 `Lan Shelf.lnk` | 同 | 未触碰 |

第二次 `trayhealthcheck` 前后对 `logs/` 五个文件做 `Compare-Object`, 输出 `no change in logs/`.

### 回滚快照

`backup/rollback-T-20261216-09/` 7 份快照按 `MANIFEST.json` 逐份核对 `bytes` 与 `sha256`, **14 项全部 [OK]**.`tray.ps1` 快照哈希 `259DEC25...AB118A` 与 brief 记录一致.

未提交: `git rev-parse HEAD` 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`.本次验收未执行 `git add` / `commit` / `push` / `checkout` / `stash` / `restore`.

## 发现的问题

### 阻断

无.

### 建议

1. **`Alert` 的正文/标题对调没有自动化断言钉住** [读码].
   单元段把 `$script:SupUi` 整体换成记录桩, 只记录 `(title, text)`, 所以 `tray.ps1` 里 `Alert` 体若把 `Show($text, $title, ...)` 写成 `Show($title, $text, ...)`, 现有 67 条断言**全绿**而实际弹窗标题与正文互换.这是本任务最容易出错的一处, 目前靠人工核对与本次验收的一次性探针保证.建议在 `test/trayhealthcheck.mjs` 里加一条针对 `tray.ps1` 的 `Alert` 体静态断言 (匹配 `Show($text, $title, 'OK', 'Warning')` 的字面顺序), 或用伪造 `MessageBox` 跑一次真实 `Alert`.

2. **`tray.ps1` 侧只断言了 5 个键中的 2 个** [读码].
   静态断言 `ok(/\$script:SupUi\s*=\s*@\{/.test(...) && /Balloon\s*=/.test(...) && /NewTimer\s*=/.test(...), 'tray.ps1 提供 SupUi 的真实实现')` 只检查 `Balloon` 与 `NewTimer`.`Alert` / `RestartBalloon` / `OnRestartOk` 三个键缺失时该断言仍绿, 且单元段因为整块替换也测不出来, 只有走到运行时才炸.建议改为五键齐全的断言.

3. **`git diff --check` 在 `tray.ps1` 上非 0 退出, 属既有 CRLF 状况, 但 brief 把它列为检查命令且 report 未提** [实测].
   输出 33 条 `trailing whitespace`, 全部指向新增的 33 行.逐字节确认: 每行末尾是 `CR` (13), 不是空格; 原因是 `tray.ps1` 在 HEAD 里本身就是 CRLF (`git ls-files --eol` 为 `i/crlf w/crlf`), 而新增行同样用 CRLF, git 把 `CR` 当成行尾空白.对照: 同为 CRLF 且**未修改**的 `public/index.html`, `test/dpcheck.mjs` 等 `git diff --check` 无告警, 因为它们不在 diff 里.结论是这不是本次引入的缺陷, 但建议在 brief 的检查命令里注明该文件为 CRLF, 或在 report 里显式说明该项非 0 的原因, 否则后续验收者会反复踩.

4. **`test/commentlint.mjs` 仍未纳入回滚快照** [读码].
   `status.md` 已把这点列为未解决事项, report 也写了"回滚时需手工去掉 `CODE_FILES` 里的新文件名".建议补进 `MANIFEST.json`, 让回滚步骤不需要手工记忆.

## 未覆盖范围

- **未运行真实托盘** (硬约束禁止, 也未运行 `启动托盘.vbs`).因此"真 WinForms + 真 NotifyIcon 气泡 + 真模态消息框"的端到端视觉表现未经本验收确认.`trayhealthcheck` 真机段虽用真 `tray.ps1` + 真 `SupUi`, 但它不点菜单, 所以 `Start-RestartNow` 的两条 UI 路径在真机段未被触发, 只有单元段的桩覆盖.
- **未复现"图标尚未建好"的真实时序**.我用 `$script:Ni = $null` 桩验证了守卫搬迁前后等价, 但没有在真实启动早期抓那一刻.
- **未跑默认全量 `runall`, 未跑浏览器组与 `mobilecheck` 等自起实例套件**.本次只跑任务指定的 7 支.
- **未做回滚演练** (只读约束).只核对了 7 份快照的哈希与 report 回滚步骤的可执行性, 没有真的覆盖文件.
- **未验证开机自启快捷方式的建立/删除** (禁止修改).只确认 Startup 目录当前无 `Lan Shelf.lnk` 且全程未被触碰.
- **未验证 `server.js` 与 `src/` 的行为**: 不在本任务范围, 也未运行相关套件 (`p0fix`, `p1lock`, `shutdowncheck` 与 `gracetailcheck` 除外, 后两者已跑).
- **未验证 PowerShell 7 下的行为**: 任务要求仍是 5.1, 未做 7 的对照.
- **既有断言"原 36 条"是算术推断, 不是回滚实跑**: 我数出快照 35 个静态 `ok(` 调用点, 其中 1 条在逐 PID 循环内, 真机段 2 个 PID 时为 36.我没有为了验证这个数字去还原文件.

## 与 report.md 的差异汇总

以当前源码与实测为准, 逐条列出 report 断言与本验收结果不一致之处.核心结论 ("10 个逐字符一致, 3 个仅 UI 触达行不同") 我独立重算后**成立**, 数字也吻合, 但下列细节需要修正.

| 序 | report 的断言 | 实测或读码结果 | 判定 |
| --- | --- | --- | --- |
| 1 | "`commentlint` 违规 5 处 (基线 5, 扫描 111 文件, 新文件零违规)" (第 7 节), 以及"实际执行的检查"里 "违规 5 处 (基线 5)" | `test/runall.mjs` 里 `commentlint` 条目的 `baseline` 字段是 **32**, 不是 5.`runall --only=doc` 的实际输出为 `[ok] commentlint 违规 5 处 (基线 32)`.扫描 111 文件这一项正确 | report 数字有误, 应为基线 32 |
| 2 | "`fwlint` 356 文件零全角" | 实测 **357** 文件零全角 | 文件数 +1, 见下 |
| 3 | "`bomlint` 344 文件无 BOM" | 实测 **345** 文件无 BOM | 文件数 +1, 见下 |
| 4 | (未提及) | `git diff --check` 在 `tray.ps1` 上 **非 0 退出** (33 条 trailing whitespace, 系 CRLF 文件的既有特性, 非本次引入).brief 把该命令列为检查项, report 的"实际执行的检查"未包含它 | report 漏报该项 |
| 5 | "第一次 `trayhealthcheck` 失败后 ... 残留 PID 13788 ... 清理后一次 67/0" | 本次首跑前端口 8808 空闲, `fb-trayhealth-` 进程 0 个, **未发生残留也无需清理**; 两次连跑均 67/0 | 环境差异, 不构成缺陷, 但说明该残留不是必然复现 |
| 6 | "`tray.ps1` 原 1079 行 ... 监督器段 (334-674 行)" 与 "brief 写 335-677 行 共 343 行, 实际函数体为 334-674" | 核对成立: 段首注释在 334, `Start-RestartNow` 收尾花括号在 674, 跨度 341 行; 676-677 属下一个函数 (`Set-MenuRestartText`) 的注释.`tray.ps1` 1079 -> 777 行, 新文件 369 行 | 一致 |
| 7 | "13 个函数中 10 个逐字符一致, 3 个仅 UI 触达行不同", "identical=10 differing=3 missing=0" | 独立重算: `identical=10 differing=3 missing=0`; 10 个另做保留注释的字节比较亦全同; 3 个的 hunk 全部落在 UI 触达行 | 一致 |
| 8 | "既有 36 条断言全部保留且未放宽" | diff 为纯插入 (新增 81 行, 删除 0 行), 剔除新增行后与快照逐字节相同 | 一致, 且证据比 report 更强 |
| 9 | "新增 31 条断言 (UI 参数逐字核对, 定时器工厂, 边界静态文本)" | 自算 +31: UI 参数 +7, 定时器 +5, `Start-RestartNow` UI +6, 边界静态 +13 | 一致 |
| 10 | "`SupUi` 五个键" | Hashtable, 键集合 `Alert,Balloon,NewTimer,OnRestartOk,RestartBalloon` | 一致 |
| 11 | "`Alert` 的 MessageBox::Show 参数顺序是 正文, 标题, 'OK', 'Warning', 而注入调用是 Alert 标题 正文" | 运行时对拍 8 个场景, 抽出前后到达 `MessageBox::Show` 的实参元组 **NO DIFF** | 一致, 且已从静态推断升级为运行时实测 |
| 12 | 隔离表: 五个日志文件与 `config/` 8 文件未变, PID 10724/16420 存活 | 全部复核成立 | 一致 |
| 13 | "两个 `.ps1` 在 Windows PowerShell 5.1 下 `Parser::ParseFile` 各 0 语法错误" | 复跑成立 (5.1.26100.10248, tray.ps1 4445 token, supervisor 1786 token, 各 0 错误) | 一致 |
| 14 | (未提及) | `Health-OnProbeResult` 的 `$script:Ni` 守卫已迁进 `tray.ps1` 的 `Balloon` 体.这是一处**结构性搬迁** (守卫位置变了), 行为等价但 report 未点出.建议在 report 或 `ARCHITECTURE.md` 里注明, 避免后续维护者在监督器里重新加一遍守卫 | 遗漏说明, 不构成缺陷 |

## 验收者声明

本次复核只读.唯一写入的文件是本文件 `docs/work/T-20261216-09/verdict.md`.探针脚本与对拍产物全部落在系统临时目录 `%TEMP%\lsverify-09\`, 未写入仓库, 未写入真实 `config/`, `logs/`, 缓存目录.未修改 `tray.ps1`, `tray-supervisor.ps1`, 任何测试文件, 文档或配置.未执行任何 git 写操作.未结束 PID 10724 与 16420, 也未结束任何进程.

写完本文件后复跑 `node test/fwlint.mjs`, 结果见下方追加行.
