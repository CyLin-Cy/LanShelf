# T-20261216-09 任务包

状态: current

## 任务编号

T-20261216-09

## 目标

按 `LanShelf 分阶段整改计划` 第 4 阶段第 4 项, 把托盘监督器 (服务进程启停与健康探活) 从 `tray.ps1` 的 WinForms UI 代码中抽离为一个可独立加载的监督器层, 并保持行为逐语句等价. 只抽离, 不改产品行为.

## 背景摘要

`tray.ps1` 当前 1079 行, 47 处 `System.Windows.Forms` / `System.Drawing` 引用. 函数区与主流程之间已有显式分界标记 `# ================================================================= 主流程`, 测试 `test/trayhealthcheck.mjs` 就是靠这个标记截取函数区做 dot-source 单元测试.

监督器相关函数在文件中是连续的一段:

```text
Test-PortBusy            335-344
Get-ErrLogTail           345-355
Start-Server             356-454
Stop-Server              455-498
Restart-Server           499-524
Get-HealthIntervalMs     525-529
Get-HealthTimeoutSec     530-534
Get-HealthFailMax        535-544
Health-Decide            545-563
Health-OnProbeResult     564-610
Health-ProbeOnce         611-623
Start-HealthWatch        624-641
Start-RestartNow         642-677
```

这一段 343 行里对 WinForms 的触达只有 6 处, 且全部是"提示用户"这一类, 不是监督逻辑本身:

- `Start-HealthWatch` 内 `New-Object System.Windows.Forms.Timer` (探活心跳, 唯一的结构性依赖).
- `Health-OnProbeResult` 内 `$script:Ni.ShowBalloonTip` (重启失败提示).
- `Start-RestartNow` 内两处 `[System.Windows.Forms.MessageBox]::Show` 与两处 `$script:Ni.ShowBalloonTip`.

其余全部是进程 (`Start-Process` / `taskkill`), 端口 (`TcpClient`), HTTP (`Invoke-RestMethod`), 文件 (日志轮转与尾部读取), 与日志写入.

## 允许修改的文件

- `tray.ps1` (抽出监督器段, 保留装配与 UI).
- 新增 `tray-supervisor.ps1` (监督器层, 只含函数与 `$script:` 状态, 不含主流程).
- `test/trayhealthcheck.mjs` (改为加载新文件; 新增 UI 桩断言; 既有断言不得放宽或减少).
- `test/bomlint.mjs` (新 `.ps1` 文件需要 BOM 例外, 与 `tray.ps1` 同理).
- `test/commentlint.mjs` (把新 `.ps1` 纳入注释检查).
- `test/runall.mjs` (只允许新增登记或改注释, 不得改动其他套件的条目).
- `docs/current/ARCHITECTURE.md` (第 8 节托盘边界补一条).
- `docs/current/CONFLICTS.md` (追加 M-6 行).
- `README.md` (文件表补一行, 若需要).
- `docs/work/T-20261216-09/` 下 `brief.md` 之外的文件.

## 只读范围

- `server.js` 与 `src/` 下五个模块: 本次不修改.
- `启动托盘.vbs`: 只读. 它调用的是 `tray.ps1`, 抽离后入口不变.
- `public/`: 只读.
- 其余 `test/` 下套件: 只读.
- 真实 `config/`, `logs/`, 缓存目录: 只读, 不得写入.
- 运行中的 PID 10724 与 16420: 不得杀, 不得重启.

## 明确排除

- 不重写托盘 UI (菜单, 图标, 气泡, 自启, 打开网页/文件夹). 这些留在 `tray.ps1`.
- 不改 `启动托盘.vbs`, 不改开机自启快捷方式的目标.
- 不改 `server.js` 的任何行为, 不改 `src/` 下任何模块.
- 不引入 PowerShell 7 依赖: 仍必须能在 Windows PowerShell 5.1 上运行.
- 不把监督器改成"无 UI 的独立进程": 本轮只做代码边界, 不改变进程拓扑.
- 不改探活默认值 (30s / 3s / 3) 与三个环境变量名.
- 不改任何日志文案, 气泡文案, 消息框文案.

## 已知候选事实

以下事实均需在动手前用当前源码复核, 不得直接采信:

- `[读码]` `tray.ps1` 1079 行, 47 处 `System.Windows.Forms` / `System.Drawing` 引用, 主流程标记在 `# ================================================================= 主流程`.
- `[读码]` 监督器段为 335-677 行, 共 343 行, 13 个函数.
- `[读码]` 监督器段内 WinForms 触达 6 处: 1 处 `Timer`, 2 处 `MessageBox`, 3 处 `ShowBalloonTip`.
- `[读码]` 监督器段读写的 `$script:` 状态: `Proc`, `Owned`, `Port`, `HealthFailCount`, `HealthWasFailing`, `HealthRestarting`, `HealthBusy`, `HealthRestartHook`, `HealthTimer`, `Ni`, `ErrLog`, `OutLog`, `LogDir`, `ServerJs`, `Root`, `EnginePending`.
- `[读码]` `test/trayhealthcheck.mjs` 用 `traySrc.indexOf('# ================================================================= 主流程')` 截取函数区, 复制 `tray.ps1`, `server.js` 与 `src/` 到临时目录后以 `-File` 启动.
- `[读码]` `test/bomlint.mjs` 的 `BOM_OK` 集合当前只含 `tray.ps1`; `tray.ps1` 首三字节为 `239,187,191`.
- `[读码]` `test/commentlint.mjs` 的 `CODE_FILES` 显式列出 `tray.ps1`, 并自动收集 `src/` 与 `test/` 下的 `.mjs`/`.js`.

## 验收标准

1. 监督器层独立可加载: 新文件不含主流程, 不含 `Add-Type`, 不含 `Application::Run`, 单独 dot-source 后 13 个函数与相关 `$script:` 状态可用.
2. 行为逐语句等价: 每个迁出函数与 `backup/rollback-T-20261216-09/tray.ps1` 快照中的同名函数, 去注释与归一空白后逐 token 比较一致; 唯一允许的差异是 UI 触达改为经注入的 UI 桩调用, 且该改写的调用参数 (标题, 正文, 图标, 超时) 逐字一致.
3. UI 与监督器单向依赖: 监督器层不得直接引用 `System.Windows.Forms` 或 `System.Drawing`; UI 能力 (气泡, 消息框, 定时器) 必须经注入提供. `tray.ps1` 负责注入真实实现.
4. 定时器可替换: 探活心跳不得在监督器内直接 `New-Object System.Windows.Forms.Timer`; 必须由注入的工厂创建, 且 `tray.ps1` 注入的仍是 WinForms `Timer` (行为不变: 仍在 UI 线程上 Tick).
5. 既有行为回归: `node test/trayhealthcheck.mjs` 全部通过, 断言数不得少于当前 36 条, 且不得放宽任何一条.
6. 新增测试覆盖: `test/trayhealthcheck.mjs` 增加至少三组断言: (a) 监督器层不含 WinForms 引用 (静态文本断言); (b) 用注入的假 UI 桩验证气泡与消息框的调用参数逐字一致; (c) 用注入的假定时器工厂验证探活调度的创建与停止.
7. 文档与规则检查: `node test/fwlint.mjs` 零全角; `node test/bomlint.mjs` 通过 (新 `.ps1` 需在例外集合内并说明理由); `node test/commentlint.mjs` 违规数不超过基线 5 处; `node test/runall.mjs --only=doc` 6/6.
8. 隔离: 运行前后真实 `logs/` 五个文件长度与 mtime 不变 (`server.out.log` 仅允许由 PID 16420 轮询增长, 且新增行必须全部是 `/api/stats` 行); 真实 `config/` 8 文件不变; PID 10724 与 16420 全程存活且未被触碰.
9. 未提交: 不执行 `git add` / `git commit` / `git push`.
10. 回滚可用: `backup/rollback-T-20261216-09/` 的 7 份快照与 `MANIFEST.json` 哈希一致; `report.md` 写明回滚步骤.

## 检查命令

```text
node test/trayhealthcheck.mjs
node test/fwlint.mjs
node test/bomlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/shutdowncheck.mjs
node test/gracetailcheck.mjs
git diff --check
```

`trayhealthcheck` 需手动跑 (默认在 `NODE_TEST_CONTEXT` 下 SKIP), 端口默认 8808, 与 8787 不冲突.

## 证据要求

- 结论标注 `[实测]`, `[读码]`, `[推断]` 或 `[文档]`.
- 逐 token 等价比对必须给出实际执行方式与结果计数, 不能只写"已比对".
- 真实 `logs/` 与 `config/` 的前后状态必须列表给出长度与 mtime.
- 报告必须写明: 抽离后 `tray.ps1` 的行数变化, 新文件行数, 两文件各自保留的职责边界.
- 若发现 `brief` 的候选事实与源码不符, 以源码为准并在 `report.md` 写明差异.

## 基线提交或基线哈希

- HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- 工作区: 未提交 (前序任务改动仍在工作区)
- 快照: `backup/rollback-T-20261216-09/` (7 份, 见 `MANIFEST.json`)
  - `tray.ps1` 55611 字节 `259DEC255AA20E3B789FBDC43AA6EE02AAD3CFC1FB6DE2101D...`
  - `test/trayhealthcheck.mjs` 14768 字节
  - `test/bomlint.mjs` 5386 字节
  - `test/runall.mjs` 47556 字节
  - `docs/current/ARCHITECTURE.md` 12503 字节
  - `docs/current/CONFLICTS.md` 20319 字节
  - `README.md` 23493 字节
