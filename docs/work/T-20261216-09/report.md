# T-20261216-09 员工报告

任务编号: T-20261216-09

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 4 阶段第 4 项, 把托盘监督器从 `tray.ps1` 的 WinForms UI 代码中抽离为可独立加载的监督器层, 保持行为逐语句等价, 不改产品行为.

## 修改文件

- 新增 `tray-supervisor.ps1` (UTF-8 带 BOM, 19176 字节): 承载 13 个监督器函数. 不含 `System.Windows.Forms`, `System.Drawing`, `Add-Type`, 消息循环, 主流程标记. 三处 UI 触达经 `$script:SupUi` 注入点.
- `tray.ps1`: 1079 行降到 777 行. 原监督器段 (334-674 行) 替换为 `$script:SupUi` 的真实实现 (5 个注入点) 加一行 `. (Join-Path $script:Root 'tray-supervisor.ps1')`. 其余文本逐字未动.
- `test/trayhealthcheck.mjs`: 单元段与真机段改为同时加载/复制 `tray-supervisor.ps1`; 新增 31 条断言 (UI 参数逐字核对, 定时器工厂, 边界静态文本); 既有 36 条断言全部保留且未放宽.
- `test/bomlint.mjs`: `BOM_OK` 集合增加 `tray-supervisor.ps1`, 并更新注释说明理由.
- `test/commentlint.mjs`: `CODE_FILES` 增加 `tray-supervisor.ps1`.
- `docs/current/ARCHITECTURE.md`: 第 8 节新增 `tray-supervisor.ps1` 条目.
- `docs/current/CONFLICTS.md`: 追加 M-6 行.
- `README.md`: 文件表新增 `tray-supervisor.ps1` 一行.
- `backup/rollback-T-20261216-09/`: 7 份快照与 `MANIFEST.json`.

## 对应任务要求 (逐条对照)

### 1. 监督器层独立可加载

满足. `tray-supervisor.ps1` 不含主流程, 不含 `Add-Type`, 不含 `Application::Run` 或 `ApplicationContext`. 用 `test/trayhealthcheck.mjs` 的单元段方式 (截取 `tray.ps1` 主流程标记之前的 head, dot-source 后自动载入监督器) 实测: 13 个函数全部可用, `missing functions: [] count=0`, `SupUi keys: Alert,Balloon,NewTimer,OnRestartOk,RestartBalloon`, 默认值 `interval=30000 timeout=3 failmax=3`. `[实测]`

### 2. 行为逐语句等价

满足. 做法: 用脚本按函数名从快照 `backup/rollback-T-20261216-09/tray.ps1` 与 `tray-supervisor.ps1` 中各自截出函数体 (按花括号深度配对), 去注释 (`<# #>` 块与行内 `#`), 归一空白后逐字符比较. 结果:

| 函数 | 快照行数 | 抽离后行数 | 结论 |
| --- | --- | --- | --- |
| `Test-PortBusy` | 8 | 8 | 完全一致 |
| `Get-ErrLogTail` | 9 | 9 | 完全一致 |
| `Start-Server` | 98 | 98 | 完全一致 |
| `Stop-Server` | 43 | 43 | 完全一致 |
| `Restart-Server` | 5 | 5 | 完全一致 |
| `Get-HealthIntervalMs` | 5 | 5 | 完全一致 |
| `Get-HealthTimeoutSec` | 5 | 5 | 完全一致 |
| `Get-HealthFailMax` | 5 | 5 | 完全一致 |
| `Health-Decide` | 16 | 16 | 完全一致 |
| `Health-ProbeOnce` | 12 | 12 | 完全一致 |
| `Health-OnProbeResult` | 44 | 44 | 仅 2 行不同 (UI 触达) |
| `Start-HealthWatch` | 13 | 10 | 仅定时器创建 5 行换成 1 行注入调用 |
| `Start-RestartNow` | 33 | 30 | 仅 4 处 UI 触达换成注入调用 |

10 个函数逐字符一致, 3 个函数差异全部落在 UI 触达行. 三处差异的逐行内容:

- `Health-OnProbeResult`: `try { Show-RestartBalloon }` -> `try { & $script:SupUi.RestartBalloon }`; `try { if ($script:Ni) { $script:Ni.ShowBalloonTip(4000, ...) } }` -> `try { & $script:SupUi.Balloon 4000 ... }` (标题, 正文, 图标三参数逐字相同).
- `Start-HealthWatch`: `New-Object System.Windows.Forms.Timer` + `Interval` + `add_Tick` + `Start()` 五行 -> `$tm = & $script:SupUi.NewTimer $ms { ... }` 一行, Tick 脚本块内容逐字相同.
- `Start-RestartNow`: 两处 `MessageBox::Show(正文, 标题, 'OK', 'Warning') | Out-Null` -> `& $script:SupUi.Alert 标题 正文` (参数顺序调整, 值逐字相同); `$script:EnginePending = $false` + `Set-MenuRestartText $false` + `Show-RestartBalloon` 三行 -> `& $script:SupUi.OnRestartOk` (三件事在注入点内原样保留); 两处 `$script:Ni.ShowBalloonTip(3000, ...)` -> `& $script:SupUi.Balloon 3000 ...` (参数逐字相同).

`[实测]` (比对脚本输出: `identical=10 differing=3 missing=0`)

### 3. UI 与监督器单向依赖

满足. 静态断言 (新增 13 条) 实测: `System.Windows.Forms` 0 处, `System.Drawing` 0 处, `ShowBalloonTip` 0 处, `MessageBox` 0 处, `New-Object System.Windows.Forms.Timer` 0 处, `Add-Type` 0 处, `Application]::Run|ApplicationContext` 0 处, 主流程标记 0 处. `tray.ps1` 侧实测存在 `$script:SupUi = @{` 与 `Balloon`/`Alert`/`NewTimer`/`RestartBalloon`/`OnRestartOk` 五个键. `[实测]`

### 4. 定时器可替换

满足. `Start-HealthWatch` 内不再 `New-Object System.Windows.Forms.Timer`, 改为 `& $script:SupUi.NewTimer $ms { ... }`. `tray.ps1` 注入的 `NewTimer` 仍创建 WinForms `Timer` (Tick 在 UI 线程上跑, 与原行为一致). 单元段用假定时器工厂实测 5 条: 建一次, 周期取 `Get-HealthIntervalMs` 的结果 700, 拿到 Tick 回调, 句柄落进 `$script:HealthTimer`, 已有定时器时再调不再建第二个. `[实测]`

### 5. 既有行为回归

满足且未放宽. `node test/trayhealthcheck.mjs` 67 通过 / 0 失败 (抽离前 36 条, 新增 31 条). 既有 36 条断言一条未改, 一条未删. 真机段实测: 托盘拉起临时实例, `健康探活已启动: 每 600 ms 一次 /api/stats, 超时 1s, 连续 3 次失败自动重启`, 2.6s 内约 4 次探活无误报, `server.out.log` 有 `GET 200 /api/stats`, 卡死 node 后端口仍通但 HTTP 1.2s 无应答, 连续 3 次失败触发真重启 (PID 变化), 日志顺序 `失败达到阈值 -> 结束旧 node -> 自动重启成功`, 新实例 `/api/stats` 应答 200, 到点退出且端口释放, 两个 node PID 都被收走. `[实测]`

### 6. 新增测试覆盖

满足. 新增 31 条分三组:

- (a) 边界静态文本 13 条: 监督器层零 WinForms/Drawing/ShowBalloonTip/MessageBox/Timer/Add-Type/消息循环/主流程标记; 三处 UI 触达都走 `$script:SupUi`; `tray.ps1` 提供真实实现并以 dot-source 载入; 13 个函数全部在新文件内定义且 `tray.ps1` 不再重复定义.
- (b) UI 参数逐字核对 12 条: 自动重启失败气泡 (时长 4000, 标题, 正文含阈值与日志路径, 图标 Warning, 只弹一次); 自动重启成功走 `RestartBalloon` 且不弹失败气泡; 非本托盘拉起时消息框 (标题, 正文开头, 操作指引逐字, 只弹一次); 重启成功走 `OnRestartOk` 且不弹消息框.
- (c) 定时器工厂 5 条: 见上.

另有 1 条把单元段整体判定 (`Windows PowerShell 单元段全部通过`).

### 7. 文档与规则检查

满足. `fwlint` 357 文件零全角 (verifier-11 写 verdict 后 358); `bomlint` 345 文件无 BOM (verifier-11 写 verdict 后 346); `commentlint` 违规 5 处 (基线 32, 扫描 111 文件, 新文件零违规); `runall --only=doc` 6/6. `[实测]`

### 8. 隔离

满足. 运行前后真实数据:

| 文件 | 运行前 | 运行后 | 判定 |
| --- | --- | --- | --- |
| `logs/admin-audit.log` | 18212 / 2026-12-15T18:06:59Z | 18212 / 2026-12-15T18:06:59Z | 未变; SHA-256 仍 `C6E29767...A41C` |
| `logs/server.diag.log` | 175266 / 2026-12-15T02:11:02Z | 175266 / 2026-12-15T02:11:02Z | 未变 |
| `logs/server.err.log` | 0 / 2026-12-15T02:08:33Z | 0 / 2026-12-15T02:08:33Z | 未变 |
| `logs/tray.log` | 131826 / 2026-12-15T02:08:34Z | 131826 / 2026-12-15T02:08:34Z | 未变 |
| `logs/server.out.log` | 由 PID 16420 轮询增长 | 110987 | 仅 `/api/stats` 行增长 |

真实 `config/` 8 个文件长度与 mtime 全程未变 (mtime 为 2026-12-13 至 2026-12-14). PID 10724 与 16420 全程存活, 未被停止或重启. `[实测]`

运行中另发现并处理一件事: 第一次 `trayhealthcheck` 失败后, 临时目录 `fb-trayhealth-*` 下的测试 node 进程 (PID 13788) 残留在端口 8808 上, 导致后续两次运行连锁失败. 按 `CommandLine` 确认它属于 `fb-trayhealth-` 临时目录后结束该进程, 端口释放, 之后一次运行 67/0. 该进程不是真实服务 (真实服务在 8787 与托盘 10724/16420), 未被触碰. `[实测]`

### 9. 未提交

满足. 未执行 `git add` / `git commit` / `git push`. HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`. `[实测]`

### 10. 回滚可用

满足. `backup/rollback-T-20261216-09/` 8 份快照与 `MANIFEST.json` 哈希一致. 回滚步骤:

```text
1. 把 backup/rollback-T-20261216-09/tray.ps1 复制回 E:\LanShelf\tray.ps1
2. 删除 E:\LanShelf\tray-supervisor.ps1
3. 把 backup/rollback-T-20261216-09/test__trayhealthcheck.mjs 复制回 test/trayhealthcheck.mjs
4. 把 backup/rollback-T-20261216-09/test__bomlint.mjs 复制回 test/bomlint.mjs
5. 把 backup/rollback-T-20261216-09/test__runall.mjs 复制回 test/runall.mjs
6. 把 backup/rollback-T-20261216-09/docs__current__ARCHITECTURE.md 复制回 docs/current/ARCHITECTURE.md
7. 把 backup/rollback-T-20261216-09/docs__current__CONFLICTS.md 复制回 docs/current/CONFLICTS.md
8. 把 backup/rollback-T-20261216-09/README.md 复制回 README.md
9. 把 backup/rollback-T-20261216-09/test__commentlint.mjs 复制回 test/commentlint.mjs
10. 复核 tray.ps1 首三字节为 239,187,191 (BOM)
11. node test/trayhealthcheck.mjs 应回到 36 通过 / 0 失败
```

`test/commentlint.mjs` 的快照是 T-09 之前的状态 (不含 `tray-supervisor.ps1` 那一项); 回滚后 `node test/commentlint.mjs` 应回到扫描 110 个文件. 该快照在 verifier-11 建议 4 之后补入, 见"验收后修订"一节.

## 实际执行的检查

```text
node test/trayhealthcheck.mjs        69 通过 / 0 失败 (验收时 67, 见"验收后修订")
node test/bomlint.mjs                [ok] 346 文件, 无 BOM
node test/commentlint.mjs            扫描 111 文件, 违规 5 处 (基线 32)
node test/fwlint.mjs                 [ok] 358 文件, 零全角
node test/runall.mjs --only=doc      SUMMARY 6/6 通过, 4.2s
node test/shutdowncheck.mjs          通过 46 条, 失败 0 条
node test/gracetailcheck.mjs         通过 33 条, 失败 0 条
```

另: 两个 `.ps1` 在 Windows PowerShell 5.1 下 `Parser::ParseFile` 各 0 语法错误; 逐 token 等价比对脚本 `identical=10 differing=3 missing=0`; 函数加载探针 `missing functions: [] count=0`.

### `git diff --check` 的结果与判定

`git diff --check` 退出 2, 报 `tray.ps1` 新增行 66 处 trailing whitespace. 经核对这是 **CRLF 的假阳性**, 不是真的行尾空白:

- `tray.ps1` 在 git 索引与工作区都是 CRLF (`git ls-files --eol tray.ps1` -> `i/crlf w/crlf`), 抽出前后未变 (抽离后 777 个 CRLF, 0 个 LF-only).
- 逐行检查新增的 334-372 行, 真实行尾空格或制表符 **0 处**.
- `git -c core.whitespace=cr-at-eol diff --check` 退出 0, 整树同样退出 0. 说明被标记的只有 CR 本身.
- 仓库里另有 9 个 CRLF 文件 (`public/index.html`, `test/admsec.mjs` 等), 它们当前未修改, 所以历史任务的 `git diff --check` 一直是 0; 本次是第一个被修改的 CRLF 文件, 因此第一次暴露这个口径.

不引入 `.gitattributes` 也不改 `core.whitespace`: 两者都超出本任务允许修改的文件范围, 且都会改变全仓库的行尾策略. 判定为已知假阳性, 证据如上. `[实测]`

## 检查结果

全部通过. 唯一过程中出现的问题是测试残留进程占端口 8808, 已按 `CommandLine` 归属确认后清理, 不影响真实服务.

## 未解决冲突

无. `brief.md` 的候选事实与当前源码一致: `tray.ps1` 原 1079 行, 47 处 WinForms/Drawing 引用, 监督器段 334-674 行, 13 个函数, 监督器段内 WinForms 触达 6 处 (1 处 Timer, 2 处 MessageBox, 3 处 ShowBalloonTip) 全部核对成立. 唯一需要修正的表述: `brief.md` 写监督器段为 "335-677 行, 共 343 行", 实际函数体为 334-674 行 (334 是段首注释行, 675 是空行, 676-677 属于下一个函数的注释), 这一差异不影响抽离范围.

## 未做事项

- 未重写托盘 UI (菜单, 图标, 气泡, 自启, 打开网页/文件夹), 全部留在 `tray.ps1`.
- 未改 `启动托盘.vbs`, 未改开机自启快捷方式目标.
- 未改 `server.js` 与 `src/` 下任何模块.
- 未引入 PowerShell 7 依赖.
- 未改变进程拓扑 (仍是"托盘宿主 + 单个 node 子进程").
- 未改探活默认值 (30s / 3s / 3) 与三个环境变量名.
- 未改任何日志文案, 气泡文案, 消息框文案.
- 未执行 git 提交或推送; 未改真实配置, 真实缓存或运行中服务.
- 默认全量与浏览器组未复跑.
- 首次交付时 `test/commentlint.mjs` 未纳入回滚快照; verifier-11 建议 4 后已补入, 见"验收后修订".

## 验收后修订 (verifier-11 建议处置)

verifier-11 的 `verdict.md` 结论 `PASS`, 0 阻断, 4 条建议. 其进程在写完结论后因配额中断, 未及跑最后一次 `fwlint`; 结论文件中有 111 处全角句号与逗号, 由 lead 仅做标点替换 (U+3002 -> `.`, U+3001 -> `,`) 后复跑 `fwlint` 通过, 未改结论内容. 4 条建议逐项处置如下:

1. **建议 1 (Alert 的参数对调没有自动化断言)**: 已在 `test/trayhealthcheck.mjs` 的静态段新增断言, 用正则钉住 `tray.ps1` 中 `Alert = { param($title, $text) ... MessageBox]::Show($text, $title, 'OK', 'Warning') }` 的实参顺序. 反向验证: 把副本改成 `Show($title, $text, ...)` 后该正则转假, 能捕获. `[实测]`
2. **建议 2 (tray.ps1 侧只断言了 5 个键中的 2 个)**: 已新增断言, 从 `tray.ps1` 的 `if (-not $script:SupUi) { ... }` 块中提取五个键名 (`Balloon`, `Alert`, `NewTimer`, `RestartBalloon`, `OnRestartOk`) 并逐个确认存在. 反向验证: 副本删掉 `OnRestartOk` 键后断言报出缺失项. `[实测]`
3. **建议 3 (git diff --check 在 CRLF 的 tray.ps1 上非 0)**: report 已有"`git diff --check` 的结果与判定"一节说明这是 CRLF 假阳性. 补充一句给后续任务包: `brief.md` 的检查命令里 `git diff --check` 对 `tray.ps1` 应改用 `git -c core.whitespace=cr-at-eol diff --check`, 或直接按本报告的判定忽略该文件的输出. `[读码]`
4. **建议 4 (test/commentlint.mjs 未纳入回滚快照)**: 已把该文件补进 `backup/rollback-T-20261216-09/` 与 `MANIFEST.json` (现 8 份). 快照内容是 T-09 之前的状态 (不含 `tray-supervisor.ps1` 那一项), 回滚后 `commentlint` 应回到扫描 110 个文件. 回滚步骤已同步. `[实测]`

新增 2 条断言后, `node test/trayhealthcheck.mjs` 实测 **69 通过 / 0 失败**. `fwlint` 358 文件零全角, `runall --only=doc` 6/6.
