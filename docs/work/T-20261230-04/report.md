# T-20261230-04 (H-02) 员工报告: package.mjs 输出目录守卫缺口

- 任务编号: T-20261230-04
- 基线: 3016f67 + 工作区已有改动
- 负责人: w0-fix04
- 完成时间: 2026-12-30
- 状态: 待独立验收

## 1. 结论

H-02 已修复 [实测]. tools/dev/package.mjs 在 fs.rmSync 之前拒绝以下输出目录: 盘根 (含 Windows 盘符根与 UNC 共享根), 仓库根, 仓库子树, 仓库根的祖先. 路径先按 path.resolve 归一, Windows 下按小写比较, 覆盖尾斜杠, 相对路径, 点段, 正反斜杠混用和大小写变体. 未传 --out 时的默认输出 `<repo>/dist/LanShelf-<version>/` 保持可用; 显式 --out 指向仓库内任何位置仍被拒绝. 正常仓库外输出目录与默认发布打包语义不变.

## 2. 改动文件

允许修改范围内实际落盘:

- `tools/dev/package.mjs`: 新增归一化函数 `outputCompareKey` 与导出纯函数 `outputDirBlockedReason(outDir, root, { defaultOut })`; `buildPackage` 改为先读版本并计算默认输出, 调用守卫, 再执行白名单校验与 `fs.rmSync`; 守卫位于 `validateSources` 和 `fs.rmSync` 之前, 前置仅 `readVersion` 的只读读取. `RELEASE_FILES` 白名单, 复制, manifest, zip 逻辑未改.
- `test/packageguard.mjs` (新增): 54 项断言; 纯路径用例只传字符串, 集成用例只用 os.tmpdir() 下的临时夹具仓库, 不向真实仓库或真实盘根调用打包.
- `test/runall.mjs`: `SUITES` 登记 `packageguard` (base:false, 非 groupOnly), `QUICK_TIERS` 加入 `packageguard`.
- 本目录 `report.md`, `status.md`.

未改 `server.js`, `public/`, 其它 `tools/`, 其它 docs; 未提交. 工作区中其它已修改文件 (`public/index.html`, `server.js`, `src/*`, `test/bomlint.mjs`, `test/pathperm.mjs`, `test/q06routes.mjs`, `tools/thumb.ps1`, `tray-supervisor.ps1` 等) 属并行任务, 本任务未触碰.

## 3. 守卫设计

- 归一化: `path.resolve` 处理相对路径, `.`, `..`, 路径分隔符与尾斜杠; Windows (`process.platform === 'win32'`) 转小写比较, 盘根尾斜杠保留.
- 拒绝规则 (按顺序): 输出目录等于 `path.parse(...).root` (盘根, 含 `E:\` 与 UNC `\\server\share\`) -> 等于仓库根 -> 位于仓库子树 -> 仓库根的祖先. 返回空串表示允许.
- 默认输出例外: `buildPackage` 计算 `defaultOut = path.join(root, 'dist', 'LanShelf-' + version)`; 仅当 `outDir` 为空 (未传 --out) 时把 `defaultOut` 传给守卫的 `defaultOut` 选项. 因此 `npm run pack:release` / `pack:release:zip` 仍写入仓库 `dist/`; 显式 `--out <repo>/dist/LanShelf-<version>` 也属于仓库子树并被拒绝.
- 拒绝文案: `拒绝把输出目录设为<原因>: <resolvedOut>`, 原因取值 `盘根`, `仓库根`, `仓库子树`, `仓库根的祖先`.
- 顺序: `readVersion` -> 计算 defaultOut/resolvedOut -> `outputDirBlockedReason` -> 失败即 `fail` -> `validateSources` -> `fs.rmSync`. 守卫失败时不会到达 `fs.rmSync`.

## 4. 守卫用例与实测输出

[实测] `node --check tools/dev/package.mjs` 退出 0; `node --check test/packageguard.mjs` 退出 0.

[实测] `node test/packageguard.mjs`: `packageguard: 54 通过 / 0 失败`. 分组如下:

| 分组 | 覆盖 | 关键断言 |
| --- | --- | --- |
| 1. 仓库根与子树 | 11 项 | `ROOT`, `ROOT + '\'`, 小写形式, 正斜杠形式均判 `仓库根`; `ROOT\src`, `ROOT\src\`, `ROOT\SRC` 正斜杠大写, `ROOT\dist\LanShelf-1.12.0` 判 `仓库子树`; 仅带 `defaultOut` 选项的默认 dist 路径返回允许, 其它子树不被放行 |
| 2. 祖先与盘根 | 13 项 | 合成仓库 `E:\Work\Team\LanShelf` 的父目录与更高祖先判 `仓库根的祖先`; 前缀相似的兄弟目录 `E:\Work\Team\LanShelf2` 允许; `E:\`, `e:\`, `E:/`, `D:\`, `D:/`, `\\server\share\`, `\\server\share` 判 `盘根`; UNC 仓库子树判 `仓库子树`, UNC 前缀兄弟允许 |
| 3. 相对路径与外部目录 | 9 项 | 在仓库 cwd 下 `src`, `.\src\..\public`, `..\LanShelf\src` 判 `仓库子树`; `..`, `..\..` 判 `盘根`; `..\LanShelf-other` 允许; 临时目录及嵌套子目录, `E:\LanShelf-out` 前缀兄弟允许 |
| 4. buildPackage 拒绝且不动盘 | 10 项 | 临时最小夹具仓库, 分别以 `fixture\src`, `fixture\src\nested`, `fixture` 根, 显式 `fixture\dist\LanShelf-9.9.9`, 夹具父目录为输出; 每次抛 `isPackageError` 且消息含 `拒绝把输出目录设为<原因>`, 目标目录内 sentinel 文件内容保持原样, 证明未执行 `rmSync` |
| 5. CLI 路径 | 4 项 | `node tools/dev/package.mjs --root <tmp fixture> --out <fixture>\src` 与 `--out=<fixture>\src\nested` 均非零退出, 输出含 `PACKAGE_FAIL` 与 `仓库子树`, sentinel 保持原样 |
| 6. 正常打包语义 | 7 项 | 从真实仓库复制 88 个白名单文件到临时夹具仓库, 再对外部临时输出目录打包成功 (返回 outDir, manifest 文件数 88, server.js/package.json 存在); 对临时夹具仓库不传 outDir 时, 默认输出为 `fixture/dist/LanShelf-1.12.0` 且包含打包文件 |

[实测] `node test/packagesmoke.mjs`: `检查项: 通过 48 / 失败 0 / 跳过 0 / 共 48`; 末尾 `##LS_RESULT## {"suite":"packagesmoke","status":"passed","reason":"","passed":48,"failed":0,"skipped":0,"total":48}`; 临时目录已删除. 其中 `--zip` 打包 `files=88`, 缺 `src/config-store.js` 与 `tray-supervisor.ps1` 的负向用例仍报 `白名单文件不存在`, 不产生输出目录.

[实测] `npm test` (quick 档):

```text
套件  bomlint > commentlint > fwlint > versionlint > themelint > partlint > changeloglint > runallscore > q09modules > packageguard
[ok] commentlint 违规 0 处 (基线 0)
[ok] q09modules  49 项, 失败 0 项
[ok] packageguard 54 通过 / 0 失败
[XX] fwlint 异常退出 code 1
COUNTS selected=10 passed=9 failed=1 skipped=0
SUMMARY 9/10 通过, 失败: fwlint, 总耗时 5.8s
```

fwlint 失败明细为 104 处全角标点, 分布在 6 个文件: `docs/work/T-20261230-01/brief.md`, `docs/work/T-20261230-02/brief.md`, `docs/work/T-20261230-03/brief.md`, `docs/work/T-20261230-04/brief.md`, `docs/work/T-20261230-05/brief.md`, `docs/work/T-20261230-06/brief.md`. 均为任务包 brief.md, 不在本任务允许修改范围 (本任务只允许 report.md/status.md 以及打包代码与测试), 且不是本次改动引入; fwlint 报告未列出本次改动的 `tools/dev/package.mjs` 或 `test/packageguard.mjs` / `test/runall.mjs`. 因此 `npm test` 要全绿仍需管理者统一规范上述 brief.md 的标点; 本任务未越权修改这些文件.

## 5. 证据强度与残余风险

- [实测] 守卫纯函数用例, 临时夹具下的 buildPackage/CLI 拒绝与 sentinel 保留, 外部临时目录与默认 dist 正向打包, packagesmoke 48/0, quick 档各套件结果, node --check 均实际执行并有输出.
- [读码] 守卫顺序 (`readVersion` -> 守卫 -> `validateSources` -> `rmSync`), `defaultOut` 仅在 `outDir` 为空时传入, 白名单与打包流程未改.
- [读码] 残余风险: 守卫按路径字符串归一化比较, 不解析符号链接, junction, Windows 8.3 短名; 若允许的外部目录通过链接别名指向仓库或盘根, 仍可能绕过. 本任务范围只要求 path.resolve 归一与盘根判断, 未引入 realpath 依赖; 如需封堵链接别名, 应另立任务并明确输出目录不存在时的父目录解析规则.
- [读码] 残余风险: `--out` 显式指向仓库内原默认 dist 路径现在会被拒绝; 未传 `--out` 的默认打包保持原语义. 依赖显式传默认 dist 路径的外部脚本需改为不传 `--out` 或输出到仓库外.
- [实测] 当前 `npm test` 唯一失败项为 fwlint 对 6 个任务包 brief.md 的全角标点检查, 属既有工作区文档问题, 不在本任务允许修改范围.
