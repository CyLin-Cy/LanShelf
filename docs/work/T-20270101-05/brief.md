# T-20270101-05: CI 可移植性修复, 生成目录 BOM 扫描收口与 CI 记录更新

任务编号: T-20270101-05
基线提交: e298731
上级来源: 用户 2027-01-01 对三项既有问题调整方案的同意

## 目标

修复仓库既有维护问题, 不改运行时代码, 不改两份告警计划的实现.

1. `test/packageguard.mjs` (CI Quick static tier 失败):
   - 现状: 第 3 节相对路径测试假设仓库位于盘根下一层且目录名固定为 `LanShelf`; CI 与深层克隆不满足, 导致 `packageguard` 3 项误报.
   - 改为自建固定形状的临时夹具 (例如 `<tmp>/a/b/LanShelf`, 含 `src` 与 `public`), 在 `try/finally` 中切换 cwd 并清理; 相对路径断言使用该夹具:
     - `src` 与 `.\src\..\public` 为 `仓库子树`;
     - `..` 与 `..\..` 为 `仓库根的祖先`;
     - `..\LanShelf\src` 为 `仓库子树`;
     - `..\LanShelf-other` 放行 (`''`).
   - 不再依赖真实仓库的深度或目录名; 绝对盘根语义继续由第 2 节覆盖.
   - 不修改 `tools/dev/package.mjs` 的产品逻辑.
2. `test/bomlint.mjs` (本机 `npm run check` 误报):
   - 将生成的 `dist` 加入 `SKIP_DIRS`, 并补注释说明它是 gitignored, 可再生的打包输出.
   - 保留 `BOM_OK` 对源码根 `tray.ps1` / `tray-supervisor.ps1` 与 `tools/` 两个脚本的强制 BOM 检查, 不得放宽.
   - 用现有带 BOM 副本的 `dist/` 验证 `bomlint` 通过, 证明扫描范围修好, 而非靠提前删除产物掩盖.
3. 清理旧构建产物 (用户已同意):
   - 在验证后删除 `E:\LanShelf\dist\LanShelf-1.12.0\`, `E:\LanShelf\dist\LanShelf-1.12.0.manifest.json`, `E:\LanShelf\dist\LanShelf-1.12.0.zip`; 若 `dist/` 为空可删目录.
   - 删除前核对绝对路径与生成时间; 这是忽略的旧构建产物, 不含本轮新界面. 后续需要发布时重新运行打包.
4. 文档:
   - 如 `test/README.md` 的 `bomlint` 说明需要同步 `dist` 跳过口径, 一并更新.
   - 写 `docs/work/T-20270101-05/report.md`, 记录根因, 改动, 命令与实际结果.
   - T-20270101-04 的 CI 过期记录等本任务修复推送并实际观察到 CI 结果后由 lead 更新, 本阶段不改.

## 允许修改的文件

- `test/packageguard.mjs`
- `test/bomlint.mjs`
- `test/README.md` (仅必要说明同步)
- `docs/work/T-20270101-05/report.md`
- 删除 `dist/LanShelf-1.12.0/`, `dist/LanShelf-1.12.0.manifest.json`, `dist/LanShelf-1.12.0.zip` (gitignored 旧构建产物)

## 只读范围

- `tools/dev/package.mjs`, `server.js`, `public/`, 其余测试与当前契约.
- 两份桌面计划与所有任务报告.

## 明确排除的事项

- 不改运行时代码, 不调整告警功能, 不改打包白名单.
- 不把 `tray.ps1` / `tray-supervisor.ps1` 移出 `BOM_OK`, 不给生成副本剥离 BOM.
- 不提交, 不推送; 由 lead 复核后执行.

## 验收标准

1. `node test/packageguard.mjs` 在 `E:\LanShelf` 通过, 且在深层临时克隆 (任意目录名) 通过; `packageguard` 无失败.
2. `node test/bomlint.mjs` 在旧 `dist/` 仍存在时通过, 输出仍确认 `BOM_OK` 4 个源码文件已带 BOM.
3. `npm run check` 达到 `10/10`; `npm run check:doc` 6/6; `node test/packagesmoke.mjs` 48/0.
4. 深层临时克隆中 `node test/runall.mjs --tier=quick` 10/10.
5. 旧 `dist/` 三个产物已删除并核验; 工作区只含本任务测试/文档改动.
6. `git diff --check` 通过.

## 检查命令

- `node test/packageguard.mjs`
- `node test/bomlint.mjs`
- `npm run check`
- `npm run check:doc`
- `node test/packagesmoke.mjs`
- 深层临时克隆中 `node test/runall.mjs --tier=quick`
- `git diff --check`

## 证据要求

- 每项结论标注 `[实测]`, `[读码]` 或 `[推断]`.
- 报告记录修复前后结果, 清理的文件路径与验证输出.
