# T-20261222-03 系统目录识别补全

任务编号: T-20261222-03

目标:

1. 将 `Recovery` 纳入显示层系统目录识别, 使其与其他 Windows 系统目录一致受 `hideSystem` 开关控制.
2. 排查当前机器全部磁盘根目录及浅层路径, 补全已确认的 Windows 系统目录名.
3. 修复主界面列表在符号链接/junction 场景下系统目录过滤失效的问题.
4. 补充真实服务回归与路由回归, 同步 README 与当前契约说明.

背景摘要:

- 用户发现 `H:\Recovery` 在 LanShelf 中显示而资源管理器默认不显示. 该目录属性为 `Hidden, System, Directory, NotContentIndexed`, 创建时间 `2026-10-23 03:59:22`; 当前账户访问被拒绝. [实测]
- 现有 `SYS_DIR_NAMES` 仅包含 `$recycle.bin` 与 `system volume information`; 旧版本快照同样只有这两个名字, 不是最近改动引入. [实测]
- 用户已同意推荐方案: 将 `recovery` 加入系统目录名单, 并提前排查其余未收纳目录. [文档]
- 扫描 C: 至 I: 根目录发现 C: 根还有 `Boot` (Hidden, System, Directory) 与 `Documents and Settings` (Hidden, System, Directory, ReparsePoint); 其余盘根仅有已收录的两项与 H:\Recovery. [实测]
- `Documents and Settings` 在 Node `readdir` 中 `isSymbolicLink() === true` 且 `isDirectory() === false`; 主界面 `listSingle`/`listRecursive` 当前在 `entryKindOf` 之前用 `it.isDirectory()` 过滤系统目录, 会漏掉这类系统 junction. [实测]
- 已知 Windows 根目录系统目录候选还包括 `$WinREAgent`, `$Windows.~BT`, `$Windows.~WS`, `$SysReset`, `Config.Msi`; 当前机器根目录未出现, 作为前瞻名单纳入. [读码/推断]

允许修改的文件:

- `server.js`
- `README.md`
- `docs/current/ARCHITECTURE.md` (仅补充系统目录识别契约)
- `test/q06routes.mjs`
- `test/admsec.mjs`
- `docs/work/T-20261222-03/brief.md`, `status.md`, `report.md`, `verdict.md`

只读范围:

- 其余仓库文件, 磁盘上的系统目录与用户文件, 运行中服务配置与日志.

明确排除的事项:

- 不修改或删除 `H:\Recovery`, `C:\Boot`, `C:\Documents and Settings` 等磁盘目录, 不调整其 ACL.
- 不引入文件属性读取的原生依赖或外部进程; 保持按目录名识别的现有实现路线.
- 不扩大到 `Program Files`, `ProgramData`, 用户目录下嵌套 junction 的全量属性识别.
- 不使用 `git add -A`, 不提交或覆盖他人改动.

已知候选事实:

- `SYS_DIR_NAMES` 与 `isSysDirName` 定义在 `server.js` 顶部; `/api/browse` 通过依赖注入调用, `/api/list` 的 `listSingle`/`listRecursive` 直接调用. [读码]
- `src/routes/browse.js` 已对符号链接先 `stat` 再判定目录并调用 `isSysDirName`, 无需改代码. [读码]
- `test/admsec.mjs` 已有临时根 `/api/browse` 系统目录夹具, 可扩展为真实服务回归; 也可在同一夹具追加 `/api/list` 的 junction 断言. [读码]

验收标准:

1. `SYS_DIR_NAMES` 至少包含 `$recycle.bin`, `system volume information`, `recovery`, `boot`, `documents and settings`, `$winreagent`, `$windows.~bt`, `$windows.~ws`, `$sysreset`, `config.msi`; 比较仍大小写不敏感.
2. `/api/browse` 在 `hideSystem=true` 默认过滤上述目录; `hideSystem=false` 或 `hidden=1` 时保留并带 `sys:true`; 普通目录不误标.
3. `/api/list` 对真实目录和 junction 形式的系统目录都执行 `hideSystem` 过滤, 不再因 `Dirent.isDirectory()` 对 junction 为 false 而漏过.
4. 普通目录与非系统 junction 行为不变.
5. `q06routes` 与 `admsec` 通过; `doc` 检查, `fwlint`, `bomlint`, `git diff --check` 通过.
6. README 与 `docs/current/ARCHITECTURE.md` 同步系统目录识别说明.

检查命令:

```text
node --check server.js
node test/q06routes.mjs
node test/admsec.mjs
node test/runall.mjs --only=doc
node test/fwlint.mjs
node test/bomlint.mjs
git diff --check
```

证据要求:

- 结论标注 `[实测]` / `[读码]` / `[推断]` / `[文档]`.
- 实施者写 `docs/work/T-20261222-03/report.md`, 记录扫描结果, 改动, 命令输出摘要与残余.
- 验收者只读产品文件复核并写 `docs/work/T-20261222-03/verdict.md`, 结论只用 `[PASS]` / `[RETURN]` / `[STOP]`.

基线提交或基线哈希: `faadc9319fd3bc3db07af901ed740db025061613`
