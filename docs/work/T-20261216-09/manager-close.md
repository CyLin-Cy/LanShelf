# T-20261216-09 管理者结案

结案时间: 2026-12-16 06:16 +08:00

结案角色: 本仓库管理员(管理者)

依据: 独立验收者 verifier-11 的 `verdict.md` 结论 `PASS`, 0 阻断, 4 条建议已逐项处置.

## 结案结论

- T-20261216-09 结案. `LanShelf 分阶段整改计划` 第 4 阶段第 4 项 (托盘监督器从 WinForms UI 抽离) 已落地: 13 个监督器函数从 `tray.ps1` 抽到新文件 `tray-supervisor.ps1` (UTF-8 带 BOM, 零 WinForms/Drawing/Add-Type/消息循环), 三处 UI 触达 (气泡, 消息框, 定时器) 改经 `$script:SupUi` 五个注入点, `tray.ps1` 提供真实实现并以 dot-source 载入, 共享同一脚本作用域.
- 等价性经独立验收: verifier-11 独立重算, 10 个函数逐字节一致 (另做保留注释的字节比较亦全同), 3 个函数 (`Health-OnProbeResult`/`Start-HealthWatch`/`Start-RestartNow`) 的差异全部落在 UI 触达行; Tick 脚本块逐字保留; `Alert` 的 正文/标题 对调经运行时实测 (伪造 `MessageBox` 与 `Forms.Timer`, 8 个场景对拍 `git diff --no-index` 为 `NO DIFF`), 气泡 3 条与消息框 2 条的标题/正文/图标/时长抽出前后到达 WinForms 的实参元组完全一致; `$script:Ni` 守卫从监督器迁入 `tray.ps1` 的 `Balloon` 体, 行为一致; 23 处 `Write-TrayLog` 载荷多重集完全相同; 两文件 PS 5.1 语法各 0 错误.
- 最终实测: `trayhealthcheck` 69/0 (验收时 67/0, 结案前按建议补 2 条后 69/0); `bomlint` 346 文件无 BOM; `commentlint` 违规 5 处 (基线 32, 扫描 111 文件, 新文件零违规); `fwlint` 358 文件零全角; `runall --only=doc` 6/6; `shutdowncheck` 46/0; `gracetailcheck` 33/0.
- 真实数据: `logs/admin-audit.log` 18212 字节 SHA-256 `C6E29767...A41C` 未变; `server.diag.log` 175266, `server.err.log` 0, `tray.log` 131826 未变; `server.out.log` 110987 未变; `config/` 8 文件 mtime 均早于本任务; PID 10724 与 16420 未触碰; 开机自启快捷方式未触碰.
- 产物: 新增 `tray-supervisor.ps1`; `tray.ps1` 由 1079 行降到 777 行 (除监督器段外与快照逐字节相同); `test/trayhealthcheck.mjs` 新增 33 条 (纯插入, 删除 0 行, 剔除新增行后与快照逐字节相同); `test/bomlint.mjs` 与 `test/commentlint.mjs` 纳入新文件; `test/runall.mjs` 仅改 `bomlint` 的注释措辞; `ARCHITECTURE.md` 第 8 节与 `CONFLICTS.md` M-6,`README.md` 文件表已更新; 回滚快照 8 份与 `MANIFEST.json` 一致. HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 未暂存, 未提交.

## 建议级事项处置

verifier-11 提出 4 条建议, 均在结案前处理:

1. `Alert` 的参数对调缺自动化断言. 处置: 在 `test/trayhealthcheck.mjs` 静态段新增正则断言, 钉住 `Alert` 体内 `MessageBox::Show($text, $title, 'OK', 'Warning')` 的实参顺序; 对副本做反向验证 (改错顺序后正则转假). `[实测]`
2. `tray.ps1` 侧只断言了 5 个键中的 2 个. 处置: 新增断言从 `SupUi` 赋值块提取五键 (`Balloon`/`Alert`/`NewTimer`/`RestartBalloon`/`OnRestartOk`) 逐个确认; 反向验证 (删一个键后能报缺). `[实测]`
3. `git diff --check` 在 CRLF 的 `tray.ps1` 上非 0. 处置: report 已写明这是 CRLF 假阳性 (真实行尾空白 0 处, `git -c core.whitespace=cr-at-eol diff --check` 退出 0); 后续任务包对涉及 `tray.ps1` 的检查改用该形式或按判定忽略. 不引入 `.gitattributes`, 不改 `core.whitespace` (超出允许修改范围且会改变全仓库行尾策略). `[实测][读码]`
4. `test/commentlint.mjs` 未纳入回滚快照. 处置: 补入 `backup/rollback-T-20261216-09/` 与 `MANIFEST.json` (现 8 份), 快照内容为 T-09 之前状态; 回滚步骤同步. `[实测]`

## 观察项 (不阻断, 无需修订)

- 首次交付后曾出现一次测试残留: 第一次 `trayhealthcheck` 失败后, 临时目录 `fb-trayhealth-*` 下的测试 node 进程 (PID 13788) 占着端口 8808 导致连锁失败; 按 `CommandLine` 确认归属后结束该进程, 之后一次 69/0. 真实服务 (PID 10724/16420, 端口 8787) 未被触碰. verifier-11 两次独立运行均未复现残留. 记录为测试清理的偶发缺口, 不属产品缺陷.
- 未运行真实托盘 (`启动托盘.vbs` 与真实 WinForms 气泡/模态消息框端到端) - 硬约束禁止.
- 未复现"图标尚未建好"的真实时序; 仅用 `$script:Ni = $null` 桩验证守卫搬迁前后等价.
- 未跑默认全量 `runall`, 未跑浏览器组.

## 对 LanShelf 分阶段整改计划的影响

- 第 1 阶段上下文止血: T-20261215-01 已 passed 并获管理员确认.
- 第 2 阶段 P0-3, P0-2, P0-1 与第 3 阶段 P0-5, P0-4: T-20261215-02 已修复并验收.
- 第 3 阶段 P1-1 多实例数据目录锁: T-20261216-01 已完成并验收.
- 第 3 阶段四项模块边界: T-20261216-03/04/05/07 完成并验收; 测试夹具与隔离 T-20261216-02/06 完成.
- 第 4 阶段 (原计划 5 项):
  - 第 1 项 服务端拆配置/会话/缓存策略/任务注册/生命周期: 完成 (T-03/04/05/07/08).
  - 第 2 项 前端 `bootShared / bootHome / bootSettings` 拆分: 未开始. 前置评估确认三函数在文件中并不存在, 主脚本是单层 IIFE 内 1029 个顶层声明, 拆分需先做结构与状态归属设计.
  - 第 3 项 同步总线脱离 DOM 与全局 `SP`: 未开始.
  - 第 4 项 托盘监督器从 WinForms UI 抽离: 完成 (T-20261216-09).
  - 第 5 项 删旧兼容路径: 未开始.

## 下一任务决定

管理者决定启动 `T-20261216-10`, 目标为第 4 阶段剩余两项的前置**设计** (不改产品代码):

- 前端结构与状态归属设计. 依据 T-20261216-08 与本次复核的实测: `public/index.html` 1350647 字节, 总行 22324, 主脚本为单层 IIFE 内 1029 个顶层声明 (646 个 `function`, 64 个 `async function`, 198 个 `const`, 121 个 `let`), 其中 302 个函数不触达 DOM/`SP`/`state`/storage/`fetch`, 408 个触达; `SET_DOC` 21 次出现 17 处分支点.
- 同步总线 `SP.sync` (13 个字段, 约 80 处引用) 的 13 个 DOM 触达点与 96 处 `SP.` 引用集中在 `SP.sync` 自身.
- 设计任务应产出: 状态归属表 (每个 `SP.*` 字段由谁拥有/读写), 依赖方向图, 可分批迁移的边界与每批的等价性验证方法, 并明确哪些部分不值得动. **不直接改代码**: 计划原文要求 "不要先按 `parts.json` 把函数机械搬到多个文件". 验收标准是设计文档与源码事实一致 (字段数, 函数数, 触达点可核对), 不是测试变绿.

## 未做事项

- 未执行 git 提交或推送; 未改真实配置, 真实缓存或运行中服务; 默认全量与浏览器组未重跑.
- 既有 `CONFLICTS.md` 中 `open` 项未在本任务处理.
