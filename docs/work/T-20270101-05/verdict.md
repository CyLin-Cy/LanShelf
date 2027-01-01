[PASS] 接受

# T-20270101-05 独立验收结论

任务编号: T-20270101-05
复核时间: 2027-01-01 19:01 - 19:04 (+08:00)
基线提交: e298731
复核者: verifier (未参与实施)
结论: [PASS] 接受
复核方式: 只读 brief, status, report, 当前测试源码与 diff, 独立在真实工作区和深层临时克隆中重跑检查并做负向对照; 只新增本文件, 不改其它文件.

## 1. 范围核对 [实测]

`git status --short --branch` (复核开始与结束时一致):

```text
## main...origin/main
 M test/bomlint.mjs
 M test/packageguard.mjs
?? docs/work/T-20270101-05/
```

`git diff --name-only` 仅 `test/bomlint.mjs` 与 `test/packageguard.mjs`; `git diff --numstat` 为 `test/bomlint.mjs` +4 / -1, `test/packageguard.mjs` +16 / -7, 合计 2 files changed, 20 insertions(+), 8 deletions(-). 未跟踪仅 `docs/work/T-20270101-05/` (brief / status / report 与本 verdict). `test/README.md`, `tools/dev/package.mjs`, `server.js`, `public/`, 告警实现与其它测试均未改; `git status --short -- test/README.md tools/dev/package.mjs` 为空. 无运行时代码改动. 未执行 `git commit` / `git push`; HEAD 仍为 `e298731`.

`git diff --check`: exit 0 (无输出).

## 2. `test/packageguard.mjs` 复核 [读码 + 实测]

### 2.1 改动内容 [读码]

- 第 3 节不再对真实仓库 `process.chdir(ROOT)` 后断言 `..` / `..\..` 为 `盘根` 或 `..\LanShelf\src` 命中真实仓库.
- 改为自建固定形状夹具: `relTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-packageguard-rel-'))`, `relRepo = <relTmp>/a/b/LanShelf`, 创建 `src` 与 `public` 后 `process.chdir(relRepo)`; `finally` 中先恢复原 cwd, 再 `fs.rmSync(relTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })`, 并新增 1 条 `ok(!fs.existsSync(relTmp))` 断言.
- 六条相对路径断言改为以 `relRepo` 为第二参:
  - `src` -> `仓库子树`;
  - `.\src\..\public` -> `仓库子树`;
  - `..` -> `仓库根的祖先`;
  - `..\..` -> `仓库根的祖先`;
  - `..\LanShelf\src` -> `仓库子树`;
  - `..\LanShelf-other` -> `''` (放行).
- 第 2 节盘根 / 祖先 / UNC 的绝对路径语义与第 4-6 节 `buildPackage` / CLI / 正常打包夹具未改. `tools/dev/package.mjs` 未改.

### 2.2 语义核对 [读码]

`tools/dev/package.mjs` 的 `outputDirBlockedReason(outDir, root, { defaultOut })` 顺序为: 输出等于盘根 -> `盘根`; 等于仓库根 -> `仓库根`; 输出在仓库内 -> `仓库子树` (defaultOut 例外); 输出是仓库祖先 -> `仓库根的祖先`; 否则 `''`. 夹具位于 `<tmp>/a/b/LanShelf`, 因此 `..` 与 `..\..` 分别为 `<tmp>/a/b` 与 `<tmp>/a`, 都是仓库根的祖先而非盘根; `..\LanShelf-other` 是与仓库同前缀的兄弟目录, 应放行; `..\LanShelf\src` 回到夹具仓库内, 应为 `仓库子树`. 断言与实现语义一致, 与真实仓库深度或目录名无关.

### 2.3 实跑结果 [实测]

- 真实工作区 `E:\LanShelf`: `node test/packageguard.mjs` -> `packageguard: 55 通过 / 0 失败`, exit 0; 输出含 `OK relative-path fixture removed after cwd restored`.
- 深层临时克隆 `C:\Users\CyLin\AppData\Local\Temp\ls-verify05-5392b847\deep\a\b\c\RepoNotLanShelf` (basename 非 `LanShelf`, 深度 5 层; `git clone --no-hardlinks` 自 `E:\LanShelf`, HEAD `e298731`, 叠加工作区修改后的 `test/packageguard.mjs` 与 `test/bomlint.mjs`): `node test/packageguard.mjs` -> `packageguard: 55 通过 / 0 失败`, exit 0.
- 克隆内 `node test/runall.mjs --tier=quick` -> packageguard 55/0, 整组 `selected=10 passed=10 failed=0 skipped=0`, exit 0, 6.9s.

结论: 原 3 项因仓库深度/名称导致的误报已消除, 断言未削弱, 夹具与清理正常. 接受.

## 3. `test/bomlint.mjs` 复核 [读码 + 实测]

### 3.1 改动内容 [读码]

- `SKIP_DIRS` 仅新增 `'dist'` 一项, 并补 3 行注释说明 `dist` 是 `.gitignore` 忽略, 由 `tools/dev/package.mjs` 生成的发布打包输出, 其中 `tray*.ps1` 是带 BOM 的源码副本, 不参与 BOM 体检; 同时说明源码根 `tray.ps1` / `tray-supervisor.ps1` 与 `tools/` 两个脚本仍由 `BOM_OK` 强制核对.
- `BOM_OK` 仍为 4 个路径: `tray.ps1`, `tray-supervisor.ps1`, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1`; 强制核对代码 (`walk` 后逐文件读首 3 字节, 缺失 / 过短 / 读不到均 `requiredBad`, 最终 `exitCode=1`) 未改.
- `walk` 的未列入 `EXTS` 跳过, 非 `BOM_OK` 文件带 BOM 判 `bad`, `scanned < 50` 防假绿, `unreadable` 报告等逻辑均未改.

### 3.2 实跑与负向对照 [实测]

真实工作区 (旧 `dist/` 已删除):

- `node test/bomlint.mjs` -> `[ok] bomlint  1140 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`, exit 0.
- `npm run check` 内 bomlint 同样通过并显示 `4/4`.

深层临时克隆 (basename `RepoNotLanShelf`):

- 无 `dist` 时: `[ok] bomlint  1130 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`, exit 0.
- 创建 `dist/LanShelf-x/tray.ps1` 与 `dist/LanShelf-x/tray-supervisor.ps1` (由克隆根带 BOM 的源码复制; 实测两文件首 3 字节均为 `EF BB BF`, 长度 42295 / 34347): 新 `bomlint` 输出与无 `dist` 时逐字相同 (`1130 文件 ... 4/4`), exit 0. 扫描计数未包含 `dist` 内文件, 且没有提前删除 `dist` 来换取通过.
- 基线对照: 用 `git show HEAD:test/bomlint.mjs` (未含 `dist` 跳过) 对同一 `dist` 运行 -> exit 1, 输出 `[XX] bomlint  2 个文件带 UTF-8 BOM: dist/LanShelf-x/tray-supervisor.ps1, dist/LanShelf-x/tray.ps1`. 证明修复前会失败, 修复后通过, 且 `dist` 确实是唯一差异来源.
- `BOM_OK` 4/4 强制检查负向对照: 逐个临时剥离 `tray.ps1`, `tray-supervisor.ps1`, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1` 的首 3 字节 BOM 后运行 `bomlint`, 四次均 exit 1, 输出均含 `必须带 UTF-8 BOM 的文件不符合要求` 且列出对应文件; 每次运行后按原字节恢复. 说明 `BOM_OK` 未被移出或放宽.
- 源文件通用扫描负向对照: 在克隆 `src/bom-probe-verify.js` 写入 `EF BB BF` 开头内容后运行 -> exit 1, 输出 `[XX] bomlint  1 个文件带 UTF-8 BOM: src/bom-probe-verify.js`; 删除探针后恢复通过.
- `dist` 目录内任意 BOM 文件对照: 在 `dist/LanShelf-x/probe-in-dist.js` 写入 BOM 开头内容后运行 -> exit 0, `1130 文件 ... 4/4`; 删除探针.
- 恢复状态复跑: `[ok] bomlint  1130 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`, exit 0.
- 克隆内 `runall --tier=quick` (此时带 BOM 的 `dist` 仍在): `bomlint 完成`, `selected=10 passed=10 failed=0 skipped=0`, exit 0.

结论: 仅跳过生成目录 `dist` 的通用 BOM 扫描; 源码根与 `tools/` 的 4 个必须带 BOM 文件仍被强制核对, 源码中新增 BOM 仍会被抓到, 未放宽源文件扫描. 接受.

## 4. 旧构建产物清理核对 [实测 + 文档]

复核时 `Test-Path -LiteralPath` 对以下四个路径均为 `False`:

- `E:\LanShelf\dist\LanShelf-1.12.0`
- `E:\LanShelf\dist\LanShelf-1.12.0.manifest.json`
- `E:\LanShelf\dist\LanShelf-1.12.0.zip`
- `E:\LanShelf\dist`

`E:\LanShelf` 顶层目录列表中已无 `dist`; `git status --short --ignored -- dist` 无输出. 删除操作本身发生于实施阶段, 本复核确认删除后的最终状态; 三项产物名称与删除前时间/大小见 `report.md` 第 2.4 节 (`[文档]`, 与本复核者上一任务 T-20270101-04 实测观察到的旧 `dist/` 三项一致). 未改源码根或 `tools/` 下的 PowerShell 脚本.

## 5. 实际执行命令与结果 [实测]

| 命令 / 场景 | 工作区 | 结果 | 退出码 |
| --- | --- | --- | --- |
| `node test/packageguard.mjs` | 真实 `E:\LanShelf` | 55 通过 / 0 失败 | 0 |
| `node test/bomlint.mjs` | 真实 `E:\LanShelf` | 1140 文件无 BOM, 4/4 已带 BOM | 0 |
| `npm run check` | 真实 `E:\LanShelf` | selected=10 passed=10 failed=0 skipped=0; 6.6s | 0 |
| `npm run check:doc` | 真实 `E:\LanShelf` | selected=6 passed=6 failed=0 skipped=0; 5.3s | 0 |
| `node test/packagesmoke.mjs` | 真实 `E:\LanShelf` | 检查项 48 通过 / 0 失败 / 0 跳过; 临时目录已删除 | 0 |
| `node test/packageguard.mjs` | 深层临时克隆 `RepoNotLanShelf` | 55 通过 / 0 失败 | 0 |
| `node test/bomlint.mjs` (无 dist) | 深层临时克隆 | 1130 文件, 4/4, exit 0 | 0 |
| `node test/bomlint.mjs` (带 BOM 的 dist/LanShelf-x 两份 tray 副本) | 深层临时克隆 | 1130 文件, 4/4, exit 0 | 0 |
| 基线 `bomlint` (HEAD) 对同一 dist | 深层临时克隆 | 2 个 BOM 文件, 正确失败 | 1 |
| 逐个剥离 4 个 `BOM_OK` 源文件 BOM | 深层临时克隆 | 4 次均失败并列出对应文件 | 1 x 4 |
| `src/bom-probe-verify.js` 写入 BOM | 深层临时克隆 | 失败并列出探针 | 1 |
| `dist/LanShelf-x/probe-in-dist.js` 写入 BOM | 深层临时克隆 | 1130 文件, 4/4, 未报错 | 0 |
| `node test/runall.mjs --tier=quick` (运行时 dist 仍含 BOM 副本) | 深层临时克隆 | selected=10 passed=10 failed=0 skipped=0; 6.9s | 0 |
| `git diff --check` | 真实 `E:\LanShelf` | 无输出 | 0 |
| `git status --short --branch` | 真实 `E:\LanShelf` | 仅 2 个测试文件 + T-20270101-05 目录 | 0 |

`npm run check` 分项: bomlint 1140 文件 4/4; commentlint 193 文件 0 违规; fwlint 1152 文件零全角; versionlint 1.12.0 一致; themelint 10 项一致; partlint 3 项; changeloglint 4 项; runallscore 71/0; q09modules 49 项 0 失败; packageguard 55/0. 日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2027-01-01T11-02-21.log`; `check:doc` 日志: `...\check-2027-01-01T11-02-28.log`; 克隆 quick 日志: `...\check-2027-01-01T11-03-24.log`.

## 6. 临时目录与工作区清洁 [实测]

- 深层临时克隆根 `C:\Users\CyLin\AppData\Local\Temp\ls-verify05-5392b847` 在验证后已用 `Remove-Item -Recurse -Force` 删除, 脚本输出 `CLEANUP base_exists=False`.
- 复核后 `%TEMP%` 下 `ls-verify05-*` 与 `ls-packageguard*` 匹配数均为 0 (packageguard 自身夹具已清理).
- `packagesmoke` 输出 `临时目录已删除 C:\Users\CyLin\AppData\Local\Temp\lanshelf-pkg-smoke-fThTYr`.
- 真实工作区未新增任何文件; 仅新增本 verdict 与任务原有 brief/status/report. 未改 `test/README.md` 或其它测试/文档.

## 7. 未覆盖项与残余风险

1. 实际 GitHub Actions CI 结果: 本任务按 brief 不提交不推送, 因此未在远端 CI 观察; 证据为本机真实工作区, 深度 5 层且 basename 非 `LanShelf` 的临时克隆, 以及基线/修复后 bomlint 对照. 远端 CI 结果待 lead 推送后观察. [推断] 修复覆盖 CI 根因, 但远端实际运行未验证.
2. `dist` 跳过范围: `SKIP_DIRS` 按目录名在 walk 的任意深度生效, 因此仓库内任何名为 `dist` 的目录都不参与通用 BOM 扫描, 不只是仓库根生成的 `dist/`. 若将来把需要体检的手写源文件放进名为 `dist` 的目录, 会被跳过; 但 4 个 `BOM_OK` 文件由独立读取强制核对, 不受影响. 按本任务定案 `dist` 仅为 gitignored 可再生产物, 风险可接受. [读码 + 实测: 克隆 `dist/LanShelf-x/probe-in-dist.js` 被跳过, `src/` 探针被抓住]
3. `test/README.md` 第 50 行既有 `--tier=quick (9 支)` 与实际 10 支不符; 属既有文档陈旧, 明确不在本任务范围, 未修改, 留作后续文档任务. 另 `test/README.md` 无 `bomlint` / `packageguard` / `SKIP_DIRS` 说明条目, 本任务无需同步说明, 未改.
4. `packageguard` 仅在 win32 运行, 非 win32 直接 `SKIP` (既有行为未改); CI 的 `windows-latest` 适用. 本次未在 Linux 环境验证.
5. 旧 `dist/` 三项产物的删除前内容与大小只能依据实施报告与上一任务实测记录; 本任务复核确认的是删除后不存在, 且它们为 gitignored 不进入 git 跟踪. 不需要提交删除记录.

## 8. 验收结论

`packageguard` 相对路径断言已改为自建固定形状夹具, 不再依赖真实仓库深度或名称, 本机与深层临时克隆 (目录名 `RepoNotLanShelf`) 均 55/0; `bomlint` 仅将生成目录 `dist` 加入 `SKIP_DIRS`, 实测旧式带 BOM 的 dist 副本存在时仍 exit 0 且扫描计数不增加, 基线 HEAD 版本对同一 dist 正确失败, 4 个 `BOM_OK` 源文件逐个剥离 BOM 均被判红, `src/` 新增 BOM 探针被判红, 未放宽源文件扫描; 旧 `dist` 三项与空目录已不存在; `npm run check` 10/10, `check:doc` 6/6, `packagesmoke` 48/0, 克隆 quick 10/10, `git diff --check` exit 0; 工作区仅包含 `test/packageguard.mjs`, `test/bomlint.mjs` 与 `T-20270101-05` 任务目录. 未发现缺陷.

结论: [PASS] 接受.
