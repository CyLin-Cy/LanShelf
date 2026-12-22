# T-20261222-03 实施报告

任务编号: T-20261222-03

基线提交: `faadc9319fd3bc3db07af901ed740db025061613`

## 1. 问题确认与磁盘扫描

- `[实测]` `H:\Recovery` 属性为 `Hidden, System, Directory, NotContentIndexed`, 创建时间 `2026-10-23 03:59:22`, 当前账户访问被拒绝.
- `[实测]` 全部磁盘根目录 Hidden/System 目录扫描结果:
  - `C:\`: `$RECYCLE.BIN`, `System Volume Information`, `Boot`, `Documents and Settings` (junction), `Recovery` (仅 Hidden).
  - `D:\`, `E:\`, `F:\`, `G:\`, `I:\`: 仅 `$RECYCLE.BIN`, `System Volume Information`.
  - `H:\`: `$RECYCLE.BIN`, `System Volume Information`, `Recovery`.
- `[实测]` `C:\Documents and Settings` 的 `Dirent` 为 `isDirectory()=false, isSymbolicLink()=true`; 旧 `listSingle`/`listRecursive` 在 `entryKindOf` 之前用 `it.isDirectory()` 过滤系统目录, 会漏掉 junction 形式的系统目录.
- `[实测]` `C:\Boot`, `C:\Documents and Settings`, `C:\Recovery`, `H:\Recovery` 均已通过重启后的真实服务 `/api/browse?hidden=1` 验证带 `sys:true`.

## 2. 改动

### 2.1 `server.js`

- `SYS_DIR_NAMES` 扩展为 10 个大小写不敏感目录名:
  `$recycle.bin`, `system volume information`, `recovery`, `boot`, `documents and settings`,
  `$winreagent`, `$windows.~bt`, `$windows.~ws`, `$sysreset`, `config.msi`.
- `listSingle` 与 `listRecursive` 的系统目录过滤移到 `entryKindOf` 之后, 以 `k === 'dir'` 判断目录身份; junction/符号链接不再因为 `Dirent.isDirectory()` 为 false 而绕过过滤.
- 普通目录与非系统 junction 的既有判定路径不变.

### 2.2 测试

- `test/q06routes.mjs`: 新增扩展系统目录名单在 `hideSystem=true` 时全部过滤, `hideSystem=false` 时全部保留且带 `sys:true`, 普通目录不误标的断言.
- `test/admsec.mjs`: 临时根夹具扩展为全部 10 个系统目录名 (`System Volume Information` 为真实目录, `Recovery` 用混合大小写 `rEcOvErY` 验证大小写不敏感); `Documents and Settings` 用 junction 指向含 `sysjunction.txt` 的 `.sys-target`, 另造非系统 junction `normalLink` 指向含 `link.txt` 的 `.link-target`. 覆盖 `/api/browse` 两态, 主界面 `/api/list` 非递归与递归两态: 开启隐藏时不进入系统目录与系统 junction, 非系统 junction 正常遍历; 关闭隐藏时全部列出.

### 2.3 文档

- `README.md`: 列出系统目录名单, 说明按目录名识别且同名普通目录也会被当作系统目录.
- `docs/current/ARCHITECTURE.md`: 目录与搜索条目补充系统目录识别契约与名单.

## 3. 验证结果

- `[实测]` `node --check server.js`: exit 0.
- `[实测]` `node test/q06routes.mjs`: 955 通过 / 0 失败.
- `[实测]` `node test/admsec.mjs`: 238 通过 / 0 失败; 日志 `test-manual/admsec-sysdir-2026-12-22.log`.
- `[实测]` `node test/runall.mjs --iso --only=mp4async,q01trust`: 2/2 通过 (mp4async 19/0, q01trust 34/0).
- `[实测]` `node test/runall.mjs --tier=quick`: 9/9 通过.
- `[实测]` `node test/runall.mjs --only=doc`: 6/6 通过.
- `[实测]` `node test/fwlint.mjs`: 746 文件零全角; `node test/bomlint.mjs`: 729 文件无 BOM; `git diff --check`: exit 0.
- `[实测]` 真实服务重启 (PID 3844 -> 15856, 托盘退出监督自动重启) 后, 本机 `/api/list?dir=数据 (H:)` 不再列出 `Recovery`; `/api/browse?path=H:\&hidden=1` 中 `Recovery` 为 `sys:true`.
- `[实测]` `node tools/dev/gate.mjs --full`: exit 0, `[gate] done failed=0`; quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full `COUNTS selected=96 passed=95 failed=0 skipped=1` (唯一 skip 为 p1check 按设计缺 LS_PASS), 21m29s; 日志 `docs/work/T-20261222-03/gate-full-2026-12-22.log`.

## 4. 残余与边界

- 系统目录识别仍按目录名, 不读取 Windows 文件属性. `Boot` / `Recovery` 等同名普通目录也会被当作系统目录; README 已写明, 用户可通过开关显示.
- `C:\Program Files`, `C:\ProgramData`, 用户目录下的嵌套 Hidden+System 目录/junction (例如 `Program Files\Windows Sidebar`, 用户配置目录兼容 junction) 不在本次名单内. 这些目录通常不在共享根下; 若后续共享此类系统目录, 需要另行评估属性识别或补充名单.
- `$WinREAgent`, `$Windows.~BT`, `$Windows.~WS`, `$SysReset`, `Config.Msi` 当前机器根目录未出现, 作为 Windows 更新/安装/重置场景的前瞻名单纳入; 其中 `$Windows.~BT` / `$Windows.~WS` 等名字若被用户普通目录占用也会被隐藏.
- 未修改或删除任何磁盘系统目录, 未调整 ACL.

## 5. 任务包

- `docs/work/T-20261222-03/brief.md`
- `docs/work/T-20261222-03/status.md`
- `docs/work/T-20261222-03/report.md`
- `docs/work/T-20261222-03/verdict.md` (验收者写)
