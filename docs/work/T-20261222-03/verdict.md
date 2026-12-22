# T-20261222-03 验收结论

任务编号: T-20261222-03
验收者: sysdir-verify
基线提交: faadc9319fd3bc3db07af901ed740db025061613
复核轮次: 第 2 轮 (按首轮 [RETURN] 意见补强测试后复核)
结论: [PASS]

## 1. 核对事实

### 1.1 SYS_DIR_NAMES 与大小写逻辑

- [读码] `server.js` 的 `SYS_DIR_NAMES` 包含 10 项: `$recycle.bin`, `system volume information`, `recovery`, `boot`, `documents and settings`, `$winreagent`, `$windows.~bt`, `$windows.~ws`, `$sysreset`, `config.msi`. 与任务要求逐项一致.
- [读码] `isSysDirName(name)` 仍为 `SYS_DIR_NAMES.has(String(name).toLowerCase())`, 大小写不敏感逻辑保留. 生产调用点为 `src/routes/browse.js` 经 `c.isSysDirName` 注入, 以及 `server.js` 的 `listSingle`/`listRecursive` 直接调用; 未发现遗漏的目录过滤调用点.
- [实测] `test/admsec.mjs` 真实服务夹具含全部 10 个名字, 其中 `System Volume Information` 为真实目录, `Recovery` 使用混合大小写 `rEcOvErY`; `/api/browse` 与 `/api/list` 的 10 个系统目录断言均通过, 证明生产 `SYS_DIR_NAMES` 与大小写不敏感逻辑在真实服务中生效.

### 1.2 /api/browse 与 /api/list 行为

- [读码] `src/routes/browse.js`: 对 `Dirent.isSymbolicLink()` 先 `fsp.stat` 再判定目录, 之后用 `isSys = c.isSysDirName(d.name)` 与 `hideSys = c.getBrowseOpts().hideSystem && isSys`; `hideSys && !showHidden` 时过滤; `hideSystem=false` 或 `hidden=1` 时保留; `cell.sys = true` 只对 `isSys` 设置. 普通目录与非系统 junction 不设置 `sys`.
- [读码] `server.js` `listSingle` 与 `listRecursive`: 系统目录过滤位于 `entryKindOf(it, abs, owner)` 之后, 条件为 `k === 'dir' && getBrowseOpts().hideSystem && isSysDirName(it.name)`. 对真实目录与 junction 形式系统目录均生效; `k === 'file'` 不参与系统目录过滤; 普通目录与非系统 junction 在 `entryKindOf` 返回 `'dir'` 后不被过滤, 保持原有路径. `listRecursive` 中过滤发生在 `seenDirs`/入栈之前, 隐藏时不会遍历系统目录. `src/routes/list.js` 的缓存键含 `|hs` 开关位, 切换 `hideSystem` 不会命中旧缓存.
- [实测] `admsec` 真实服务验证: `/api/browse` 的 4 种 `hideSystem`/`hidden` 组合均按预期过滤或保留全部 10 个系统目录并标 `sys:true`; 普通目录 `normal` 与非系统 junction `normalLink` 在两态下均保留且不标 `sys`; `/api/list` 非递归在两态下列出/过滤全部 10 个系统目录并保留普通目录与普通 junction; `/api/list?recursive=1` 在 `hideSystem=true` 时仅包含非系统 junction 目标中的 `link.txt`, 不包含系统目录内 `marker.txt` 与系统 junction 目标中的 `sysjunction.txt`; `hideSystem=false` 时 `link.txt`, `marker.txt`, `sysjunction.txt` 均出现.

### 1.3 测试断言审查

- [读码] `test/admsec.mjs` 夹具: `sysDirs` 为 `$RECYCLE.BIN`, `System Volume Information`, `rEcOvErY`, `Boot`, `$WinREAgent`, `$Windows.~BT`, `$Windows.~WS`, `$SysReset`, `Config.Msi` 共 9 个真实目录, 每个含 `marker.txt`; `Documents and Settings` 为 junction 指向 `.sys-target` (含 `sysjunction.txt`); `normalLink` 为非系统 junction 指向 `.link-target` (含 `link.txt`). `.sys-target` 与 `.link-target` 以点开头, 在根目录列目录时被跳过, 因此递归结果中的 `sysjunction.txt`/`link.txt` 只能分别由系统 junction 与非系统 junction 遍历产生, 断言具有区分力.
- [读码] `test/admsec.mjs` 断言: 覆盖 `/api/browse` 两态与 `hidden=1` 组合下 10 个系统目录的过滤/`sys:true` 注记, 普通目录与非系统 junction 不误标; 覆盖 `/api/list` 非递归 `hideSystem=true/false` 下 10 个系统目录的过滤/列出与普通 junction 保留; 覆盖 `/api/list?recursive=1` 两态下系统目录/系统 junction 不遍历与遍历, 非系统 junction 两态均正常遍历. 首轮退回的 D1-D3 均已落实.
- [读码] `test/q06routes.mjs` 新增块仍使用 `mkBrowse` 的 `sysNames` 注入桩, 该桩是大小写敏感的数组匹配, 不执行生产 `SYS_DIR_NAMES`/`isSysDirName`. 因此该路由单测只证明 `/api/browse` 按注入谓词过滤与注记, 不能单独证明生产名单; 生产名单与大小写不敏感覆盖现由 `admsec` 真实服务回归承担. 该点作为附注保留, 不阻塞验收.
- [读码] 既有断言未放宽: `admsec` 原 `sysOf` 长度断言从 `=== 1` 提升为 `=== sysNames.length`, 并新增 `every(x => x.sys === true)`; `normalOf` 的普通目录两态与 `sys` 字段检查保留; 其余测试段未删改. `q06routes` 只追加新断言, 未改旧断言.

### 1.4 文档一致性

- [读码] `README.md` 约 143-146 行列出全部 10 个目录名, 说明全局开关默认勾选, 取消勾选显示, 首页文件列表同样生效, 并明确按目录名识别且不读文件属性, 同名普通目录也会被视为系统目录. 与当前实现一致.
- [读码] `docs/current/ARCHITECTURE.md` 约 56 行说明 `SYS_DIR_NAMES` 按目录名集合识别且大小写不敏感, 受全局 `hideSystem` 控制, 名单 10 项, `/api/browse` 与 `/api/list` 的普通目录和 junction 均适用. 与当前实现一致. 注: README 使用 "隐藏系统文件" 称呼, 界面现有按钮文案为 "隐藏系统文件夹"; 属既有文案差异, 不影响本次实现一致性判断.
- [读码] `report.md` 已同步夹具与新增断言说明; 首轮复核时报告第 30 行曾含全角顿号, 导致 `doc`/`fwlint` 失败, 已由 lead 改为 ASCII 逗号, 最终重跑通过.

## 2. 实际命令与结果

以下命令均在 `E:\LanShelf` 逐条顺序执行, 未并行, 未运行全量 gate.

| 命令 | 实际结果 | 退出码 |
| --- | --- | --- |
| `node --check server.js` | 无输出, 语法检查通过 | 0 |
| `node test/q06routes.mjs` | `955 通过 / 0 失败` | 0 |
| `node test/admsec.mjs` | `== 结果: 238 通过 / 0 失败 ==`; 新增的 10 个系统目录, 普通 junction, 非递归与递归断言全部 `OK` | 0 |
| `node test/runall.mjs --only=doc` | 修正报告标点后: `COUNTS selected=6 passed=6 failed=0 skipped=0`; `SUMMARY 6/6 通过`; commentlint 0 违规; fwlint 746 文件零全角 | 0 |
| `node test/fwlint.mjs` | `[ok] fwlint   746 文件, 零全角` | 0 |
| `node test/bomlint.mjs` | `[ok] bomlint  729 文件, 无 BOM` | 0 |
| `git diff --check` | 无空白错误; 仅 CRLF 提示 (`docs/current/ARCHITECTURE.md`, `test/admsec.mjs`) | 0 |

- [实测] 复核前后 `git status --short` 均为: `M README.md`, `M docs/current/ARCHITECTURE.md`, `M server.js`, `M test/admsec.mjs`, `M test/q06routes.mjs`, `?? docs/work/T-20261222-03/`. 验收者未修改产品文件, 测试文件或其他文档, 仅更新本 `verdict.md`.
- [实测] `admsec` 使用临时数据目录与临时根, 未修改真实配置或磁盘系统目录; 验收者未触碰真实服务.

## 3. 首轮退回项关闭情况

- D1 `System Volume Information` 缺失: 已关闭. 夹具已加入真实目录 `System Volume Information`, 全部 10 个名字通过 `/api/browse` 与 `/api/list` 真实服务断言.
- D2 `listRecursive` 未覆盖: 已关闭. 已增加 `/api/list?recursive=1` 两态断言, 以 `marker.txt`/`sysjunction.txt`/`link.txt` 区分真实系统目录, 系统 junction 与非系统 junction 的遍历结果.
- D3 非系统 junction 对照缺失: 已关闭. `normalLink` 在 `/api/browse` 两态与 `/api/list` 非递归/递归两态均有保留且不误标的断言, 递归两态均验证 `link.txt` 出现.
- D4 `q06routes` 新增断言为注入桩: 已按替代路径关闭. 真实服务回归 `admsec` 已承担全部 10 个生产名单与大小写不敏感的行为覆盖; `q06routes` 保留为路由层注入桩测试, 作为附注记录, 不单独作为生产名单证据.

## 4. 残余与附注

- `docs/work/T-20261222-03/status.md` 在验收时仍为 `running`, 未解决事项仍写 "待实施代码, 测试与文档更新"; 需由 lead 在验收后更新状态. 验收者按只读约束未改状态.
- `report.md` 所述真实服务重启 PID 变化与 `H:\Recovery` 等真实磁盘目录行为, 本次验收未重复执行 (避免触碰真实服务/真实磁盘目录), 只核对当前源码与指定检查命令.
- `report.md` 中 fwlint 744 文件, bomlint 727 文件为实施阶段前次运行值; 本次复核实测为 746 与 729, 属任务包文件落盘数量变化, 非失败.
- `test/q06routes.mjs` 的新增扩展名单断言为 mock 驱动, 生产名单与大小写不敏感的端到端证据在 `test/admsec.mjs`.
- 验收结论仅使用 `[PASS]`.
