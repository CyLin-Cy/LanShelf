# T-20261216-01 任务包

状态: current

## 任务编号

T-20261216-01

## 目标

在既有五项 P0 已验收但未提交的工作区上, 先完成 Phase R0: 建立当前已验收状态的字节级回滚基线和 P0-1 至 P0-5 的逐项回滚路径记录. 随后完成 Phase P1-1: `server.js` 对同一解析数据目录实现单实例独占锁, 使后续实例在写配置/缓存和监听端口前明确失败, 并补齐真实 HTTP 与真实临时目录回归, 更新当前契约和冲突台账. 本任务不实现多实例协作, 不开始模块提取和第 4 阶段重构.

## 背景摘要

T-20261215-01 上下文止血已 passed 并获管理员 [CONFIRM]. T-20261215-02 修复五项 P0 并获 verifier-02 最终 [PASS]; P0-4 与 P0-5 是 `server.js` 内局部补丁, 未提取模块; P0 改动仍未提交, 且缺少逐项代码回滚路径. 全盘计划 `LanShelf 分阶段整改计划` 位于 `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md`, 只作线索. 管理者取舍, 排序与当前磁盘证据见 `manager-decision.md`.

## 允许修改的文件

- `backup/rollback-T-20261216-01/` (只新增字节级基线快照, 替换记录和 SHA-256 清单; 不改既有 backup 内容)
- `server.js` (仅 P1-1 最小集成; R0 阶段不得改)
- `src/instance-lock.js` (可新增; 只放本任务锁实现, 不提取其他模块)
- `test/p1lock.mjs` (新增回归)
- `test/runall.mjs` (只登记新回归及必要说明, 不修改其他条目行为)
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md` (只追加或更新本任务 P1-1 记录, 不顺带改 C-01 至 C-19)
- `docs/work/T-20261216-01/` (任务交付文档; 员工写 `rollback.md` 和 `report.md`, 不改 `brief.md` 与 `manager-decision.md`)

## 只读范围

- `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261215-01/`, `docs/work/T-20261215-02/` 的 brief, status, report, verdict
- `README.md`, `test/README.md`, `CHANGELOG.md`, `docs/decisions/`, `docs/archive/`
- `public/`, `tray.ps1`, `tools/`, `package.json`
- `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/trimplan.mjs` 及其他既有测试
- 真实 `config/`, 真实日志, 真实缓存目录, 正在运行的服务与托盘进程

## 明确排除的事项

- 不执行 `git add`, `git commit` 或 `git push`; 不清理, 还原或提交别人的未提交改动.
- 不改产品源码之外的 `public/`, `tray.ps1`, `tools/`, `package.json`; 不新增依赖或原生扩展.
- 不用真实配置, 真实缓存或真实日志做故障注入; 不杀正在运行的服务(含 10724)或托盘宿主(含 16420); 不调用真实实例的关闭接口.
- 不修改, 削弱或顺手重建既有 `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/trimplan.mjs`; 若 P1-1 导致既有测试失败, 先报告具体冲突和证据, 不改夹具掩盖问题.
- 不在本任务提取 `config-store`, `session-store`, `cache-policy`, `task-registry`, 不开始前端, 托盘监督器或第 4 阶段重构.
- 不在本任务处理 `CONFLICTS.md` 的 17 个既有 `open` 项和任何 P1/P2 范围外项.
- 不把托盘互斥体当作 P1-1 的完成; 不引入多实例配置同步, 会话共享, 缓存协调或任务接管.
- 不向仓库, 测试, 日志或报告写入任何调试账号凭据.

## 已知候选事实(修改前须按当前磁盘复核)

- `[实测]` 2026-12-16 01:30 +08:00: `HEAD` 为 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; staged 为空; 108 个 tracked 修改, 17 个 untracked 路径; `server.js` 相对 HEAD 为 +179/-59; `test/runall.mjs` +3; `test/trimplan.mjs` +2/-1; `test/p0fix.mjs`, `test/p0-gate.mjs` 为 untracked.
- `[实测]` 当前基线哈希: `server.js` SHA-256 `CD996EA99F68AE04091C0BC6CFFDF4A4D81AA9E48D2780F4F1248BCE1B36B4BA`; `test/runall.mjs` `715B53E42D31B183B7BE1A945A275AC8B6FED968DFB2A28507DF1A42569EAF06`; `test/trimplan.mjs` `DD28D9FBB9D9AB782B14E3E54E4A43E85524DB7312C25847E0EB461093EC7921`; `test/p0fix.mjs` `DF8051BAAE60E64AF223EF6E463C0BB7E8471B620695D3079149D4AEC9DEA873`; `test/p0-gate.mjs` `8C0E9419CEB95548FD8E1D5C9B7C72AEBC87C391BC89AE881D3BE5F9A2B2BC62`.
- `[实测]` T-20261215-02 的 `verdict.md` 最终为 `[PASS]`, 记录 `p0fix` 75 通过 / 0 失败, `p0-gate` 54 通过 / 0 失败, `trimplan` 51 通过 / 0 失败等. 这是 T-02 报告与验收记录, 管理者本次未重跑这些功能套件.
- `[实测]` 任务文档未提供 P0-1 至 P0-5 的逐项代码回滚补丁或独立检查点; 现有回滚字样只描述 P0-2 写盘失败时内存不提交. 当前未提交状态不能按项 `git revert`; 恢复 HEAD 会丢失全部 P0 修复.
- `[读码]` `server.js` 的 `PORT` 来自环境变量 `PORT`, 默认 8787; `DATA_DIR` 可由 `LANSHELF_DATA` 指定, 否则在程序目录可写时用程序目录下 `config/`; `CACHE_ROOT` 可由 `LANSHELF_CACHE` 指定. `main()` 先创建数据目录并写默认配置, 再执行启动前 `sweepCacheTmps({ all: true })` 与 `sweepSubOrphans()`, 之后才 `server.listen(...)`. 当前未发现数据目录独占锁.
- `[读码]` `tray.ps1` 的 `Local\LanShelfTray_$Port` 只保证同一端口的托盘宿主唯一; 直接运行 `node server.js` 或换端口不受该互斥体约束.
- `[读码]` 现有 P0 测试均以临时 `LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, 随机或独立 `PORT` 启动真实 `server.js`; 参考其隔离方式, 不复用真实目录.
- `[读码]` `docs/current/ARCHITECTURE.md` 当前声明单进程服务, 不把同数据目录多实例行为当作已支持能力; `docs/current/CONFLICTS.md` 有 17 个 `open` 项, 与本任务无直接依赖.

## 验收标准

### Phase R0: 回滚基线(必须先于任何产品改动完成)

1. 在 `backup/rollback-T-20261216-01/` 保存字节级只读快照与 SHA-256 清单, 至少覆盖 `server.js`, `test/runall.mjs`, `test/trimplan.mjs`, `test/p0fix.mjs`, `test/p0-gate.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`. 清单同时记录生成时间, HEAD, 原路径和哈希; 快照与当时工作区逐文件一致. 不编辑既有 backup 内容.
2. 在 `docs/work/T-20261216-01/rollback.md` 为 P0-1, P0-2, P0-3, P0-4, P0-5 逐项写明: 对应缺陷与代码符号/差异块, 相关回归, 反向改动序列或反向补丁, 验证命令, 以及该项与共享 hunk 或其他 P0 项的依赖.
3. 每项回滚路径必须可执行, 不能只写恢复 HEAD 或重新提交之类的笼统语句. 对能独立反向的项, 提供反向补丁并在临时副本上做应用检查或恢复演练; 对受同一 hunk/同一新建测试文件牵连而无法独立反向的项, 明确最小同时回退集合和原因. 不得把回滚演练作用到真实工作区, 真实配置或运行实例.
4. `rollback.md` 写明 P1-1 的回滚方法: 停止本次临时实例, 按清单恢复计划修改的既有文件并删除本任务新增的实现/测试文件; 以快照哈希校验恢复结果. R0 完成且快照可校验前不得改 `server.js`.

### Phase P1-1: 同一数据目录单实例

5. 服务进程在启动阶段取得按解析后 `DATA_DIR` 标识的独占锁. 锁在写任何配置/缓存文件和启动清理前取得, 并持续持有到进程退出; 锁由 `server.js` 自身执行, 不依赖托盘互斥体.
6. 同一规范数据目录已有存活实例时, 第二个真实服务进程即使使用不同空闲 `PORT`, 也必须在监听端口, 写共享配置/缓存或执行清理前以非零退出码结束, 并留下明确的重复实例日志. 它不得打断第一个实例, 不得修改已有配置或删除已有临时文件.
7. 路径规范化覆盖绝对/相对拼写, 尾部分隔符和当前 Windows 文件系统的大小写差异; 指向同一目录的两种拼写不能绕过锁. 不同规范数据目录的实例使用各自临时端口和缓存时可以同时启动并通过真实 HTTP 响应.
8. 正常退出(至少覆盖 `/api/shutdown` 路径)后, 新实例能立即获得同一数据目录的锁并启动. 第一个实例被强杀后也不得因遗留锁永久阻断新实例; 锁资源由操作系统在进程终止时释放, 不依赖手工删文件. 两个实例同时竞争同一数据目录时最多一个进入监听.
9. 锁机制自身发生非正常错误时按拒绝启动处理, 不得静默跳过锁继续服务. 失败路径给出可排障但不含凭据的日志.
10. 新增 `test/p1lock.mjs` 使用真实 `server.js` 子进程, 真实临时数据/缓存/日志目录与真实 HTTP 覆盖上述正反对照, 至少包含: 首实例可服务, 同目录异端口第二实例被拒且首实例继续正常, 哨兵配置/临时缓存未被第二实例改写或清理, 不同目录两实例共存, 正常退出后可重新占用, 强杀后锁自动释放, 同一目录并发争抢最多一个成功. 竞态和故障注入只作用于临时目录; 测试结束清理自身临时目录与子进程.
11. `test/runall.mjs` 只把 `p1lock` 登记为显式按需套件(`groupOnly: true`), 不加入默认全量. 相关既有 P0 回归在修改后复跑通过, 证明新增锁未破坏临时目录隔离.
12. 同步更新 `docs/current/ARCHITECTURE.md` 的运行时/启动边界: 明确同一解析数据目录的运行时互斥, 退出释放, 失败快速退出, 以及不承诺仅共享缓存的跨目录并发; 在 `docs/current/CONFLICTS.md` 追加 P1-1 记录, 写明代码符号, 验证命令, 结果和状态, 不改其他台账项.

### 交付与验收

13. lead 作为员工完成实现, 修复和测试, 写 `report.md` 记录实际改动, R0 证据, 检查输出, 回滚演练结果, 未解决项和 P1-1 回滚步骤. 由独立验收者只读复核并写 `verdict.md`; 验收者不修改产品, 测试或契约. 最终 [PASS] 后管理者再关闭任务.
14. 所有新增和修改文件遵循 ASCII 标点; 不加入调试凭据; 不提交或推送.

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
node test/p1lock.mjs
node test/runall.mjs --only=p1lock
node test/p0fix.mjs
node test/p0-gate.mjs
node test/trimplan.mjs
```

回滚演练只对 `backup/rollback-T-20261216-01/` 的临时副本执行; 哈希核对使用 PowerShell `Get-FileHash -Algorithm SHA256`.

## 证据要求

- 结论标注证据强度: `[实测]` 必须有实际命令与输出/退出码; `[读码]` 注明当前文件与符号; `[推断]` 不当作已验证.
- R0 报告真实快照路径, 文件清单, 哈希对比和逐项回滚演练结果; 不得用旧报告代替本次证据.
- P1-1 报告每个锁场景的命令, 退出码, HTTP 结果, 日志关键行与临时目录清理结果. 拒绝场景要区分锁拒绝与端口占用, 成功场景要证明首实例仍存活.
- 文档检查记录实际扫描文件数和耗时; T-02 的历史测试数字明确标为转述, 除非本次复跑.
- 不伪造失败注入或通过结果; 不在测试外保留临时目录或子进程.

## 基线提交或基线哈希

HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76`

工作区基线: T-20261215-01 的治理文档和 T-20261215-02 的未提交 P0 修改与测试. 管理者核对的关键文件 SHA-256 见"已知候选事实". 员工必须在 Phase R0 以实际读到的当前工作区重新生成完整快照清单; 若哈希与上述不符, 先停止并报告差异, 不得自行覆盖.
