# T-20270101-05 report

任务编号: T-20270101-05
负责人: implementer (lead 分派)
日期: 2027-01-01
基线提交: e298731

## 1. 根因与修复前结果

### 1.1 packageguard 相对路径测试依赖真实仓库形状

- `[读码]` 原 `test/packageguard.mjs` 第 3 节 `process.chdir(ROOT)` 后直接对真实仓库根断言:
  - `..` 与 `..\..` 期望 `盘根`;
  - `..\LanShelf\src` 期望 `仓库子树`.
- 本机 `E:\LanShelf` 恰好位于盘根下一层且目录名为 `LanShelf`, 所以本地一直通过;
  CI runner 与深层克隆不满足该形状.
- 修复前 `[实测]` 本机 `node test/packageguard.mjs`: 54 通过 / 0 失败, exit 0.
- 修复前 `[实测]` 深层临时克隆 `C:\Users\CyLin\AppData\Local\Temp\ls-ci-before-8ade8681\a\b\c\PortableRepo`
  (克隆 HEAD `e298731`, 目录名 `PortableRepo`): `packageguard: 51 通过 / 3 失败`, exit 1:
  - `relative parent resolves to drive root -> got="仓库根的祖先" want="盘根"`
  - `relative double parent stays at drive root -> got="仓库根的祖先" want="盘根"`
  - `relative path returning into repo blocked -> got="" want="仓库子树"`
- 前两条根因: 深层父目录是祖先而不是盘根; 第三条根因: 仓库目录不叫 `LanShelf`, `..\LanShelf\src` 落到兄弟目录而非仓库内.

### 1.2 bomlint 扫描到 gitignored 的旧构建产物

- 修复前 `[实测]` 本机 `node test/bomlint.mjs` (旧 `dist/` 存在): exit 1, 输出
  `[XX] bomlint 2 个文件带 UTF-8 BOM: dist/LanShelf-1.12.0/tray-supervisor.ps1` 与
  `dist/LanShelf-1.12.0/tray.ps1`.
- 这两个文件是 `tools/dev/package.mjs` 打包时复制的带 BOM 源码副本; `dist/` 由 `.gitignore:45` 忽略, 未跟踪, 可重新生成.
- 修复前 `npm run check` 为 9/10, 唯一失败为 `bomlint` (见 T-20270101-04 `verdict.md` 与本次修复前单跑结果, `[文档]` + `[实测]`).

## 2. 改动

### 2.1 `test/packageguard.mjs`

- 第 3 节改为自建固定形状临时夹具 `<os.tmpdir()>/ls-packageguard-rel-*/a/b/LanShelf`, 内含 `src` 与 `public` 目录.
- `process.chdir(relRepo)` 放进 `try/finally`; finally 恢复原 cwd 并删除夹具临时目录; 另加 1 条断言确认夹具目录已删除.
- 相对路径断言改为以夹具根 `relRepo` 为第二参:
  - `src` -> `仓库子树`;
  - `.\src\..\public` -> `仓库子树`;
  - `..` -> `仓库根的祖先`;
  - `..\..` -> `仓库根的祖先`;
  - `..\LanShelf\src` -> `仓库子树`;
  - `..\LanShelf-other` -> `''` (放行).
- 绝对盘根语义仍由第 2 节覆盖, 未改.
- 第 3 节的外部临时输出断言与第 4-6 节集成夹具保持原逻辑; 未改 `tools/dev/package.mjs`.
- 本机断言数由 54 增至 55 (新增 1 条夹具清理断言).

### 2.2 `test/bomlint.mjs`

- `SKIP_DIRS` 新增 `dist`, 并补注释: `dist` 是 `.gitignore` 忽略的发布打包输出 (由 `tools/dev/package.mjs` 生成, 可随时重建),
  其中的 `tray*.ps1` 是带 BOM 的源码副本, 不属于仓库源文件, 不参与 BOM 体检.
- `BOM_OK` 保持 4 个源文件不变 (`tray.ps1`, `tray-supervisor.ps1`, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1`),
  仍强制核对必须具备 UTF-8 BOM; 其它扫描规则未放宽.

### 2.3 `test/README.md`

- 未修改. `[实测]` 检索 `test/README.md` 无 `bomlint` / `packageguard` / `SKIP_DIRS` 说明条目, 没有需要同步的 `dist` 跳过口径.
- 附带发现 (未改): README 第 50 行写 `npm test ... --tier=quick (9 支)`, 实际 `QUICK_TIERS` 与 `runall` 输出为 10 支;
  该数字陈旧不属于本任务 "bomlint 说明同步" 范围, 留给后续文档任务处理.

### 2.4 旧构建产物清理

删除前 `[实测]` 核对:

- `E:\LanShelf\dist` 解析结果等于 `E:\LanShelf\dist`; 其内仅三个条目, 无其它文件:
  - `E:\LanShelf\dist\LanShelf-1.12.0\` (目录, 2027-01-01 02:46:22)
  - `E:\LanShelf\dist\LanShelf-1.12.0.manifest.json` (13856 bytes, 2027-01-01 02:46:22)
  - `E:\LanShelf\dist\LanShelf-1.12.0.zip` (1264763 bytes, 2027-01-01 02:46:23)
- 三项目标解析后的绝对路径逐一等于上述路径, 且 `dist` 内无额外条目.
- 用显式字面路径删除目录, manifest 与 zip; `dist` 变空后删除空目录.
- 删除后 `[实测]` 四个路径 (`dist\LanShelf-1.12.0`, manifest, zip, `dist`) 均 `Test-Path=False`; 父目录 `E:\LanShelf` 仍存在.
- 未改源码根 `tray.ps1` / `tray-supervisor.ps1` 或 `tools/` 下脚本; 未改 `tools/dev/package.mjs`.

## 3. 修复后验证结果

| 命令 / 场景 | 实际结果 | 证据强度 |
| --- | --- | --- |
| `node test/packageguard.mjs` (E:\LanShelf) | 55 通过 / 0 失败, exit 0 | `[实测]` |
| 深层克隆 `node test/packageguard.mjs` (目录名 `PortableClone`) | 55 通过 / 0 失败, exit 0 | `[实测]` |
| `node test/bomlint.mjs` (旧 `dist/` 仍存在, 未删除前) | `[ok] bomlint 1139 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`, exit 0 | `[实测]` |
| `npm run check` (旧 `dist/` 仍存在) | selected=10, passed=10, failed=0, skipped=0, exit 0 (6.7s); packageguard 55/0; bomlint 4/4 | `[实测]` |
| `npm run check:doc` | selected=6, passed=6, failed=0, skipped=0, exit 0 (5.6s / 清理后 5.1s) | `[实测]` |
| `node test/packagesmoke.mjs` | 检查项 通过 48 / 失败 0 / 跳过 0, exit 0; 临时目录已删除 | `[实测]` |
| 深层克隆 `node test/runall.mjs --tier=quick` | selected=10, passed=10, failed=0, skipped=0, exit 0 (6.8s) | `[实测]` |
| `node test/bomlint.mjs` (删除旧 `dist/` 后) | `[ok] bomlint 1139 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`, exit 0 | `[实测]` |
| `npm run check` (删除旧 `dist/` 后) | selected=10, passed=10, failed=0, skipped=0, exit 0 (6.2s) | `[实测]` |
| `git diff --check` | exit 0 | `[实测]` |

补充说明:

- 旧 `dist/` 存在时的 `bomlint` 输出确认 `4/4` 个 `BOM_OK` 源文件仍带 BOM, 且扫描文件数 `1139` 不含 `dist` 内文件;
  随后才执行清理, 不是靠提前删除产物通过检查.
- 深层克隆验证路径: `C:\Users\CyLin\AppData\Local\Temp\ls-ci-after-802a6418\a\b\c\PortableClone`
  (基线 `e298731` 的 `--no-hardlinks` 克隆, 目录名故意不是 `LanShelf`; 叠加本次修改后的
  `test/packageguard.mjs` 与 `test/bomlint.mjs`). 克隆内 `packageguard` 55/0; `runall --tier=quick` 10/10
  (`bomlint 1130 文件, 4/4`; `commentlint 0`; `fwlint 1147 文件零全角`; `runallscore 71/0`; `q09modules 49 项 0 失败`;
  `packageguard 55/0`). 验证后临时克隆已删除.
- 修复前深层克隆 `PortableRepo` (同样位于 `%TEMP%` 下固定深度) 已在本任务开始时删除.
- `packagesmoke` 只写入自身临时目录 (`%TEMP%\lanshelf-pkg-smoke-*`), 运行后临时目录已删除; 旧 `dist/` 的清理在其后进行,
  清理后已确认 `dist` 不存在.

## 4. 工作区与纪律

- `git status --porcelain` (最终):

```text
 M test/bomlint.mjs
 M test/packageguard.mjs
?? docs/work/T-20270101-05/
```

- 允许修改范围内改动的跟踪文件仅 `test/packageguard.mjs` 与 `test/bomlint.mjs`; `test/README.md` 与 `tools/dev/package.mjs` 未改.
- 未改运行时代码, 未改两份告警实现, 未改 `T-20270101-04` 的 CI 记录; 未执行 `git commit` / `git push`.
- 临时克隆与临时夹具均位于 `%TEMP%` 且已清理; 未改真实工作区以外的仓库外原件.

## 5. 未解决事项与残留风险

1. 实际 GitHub Actions CI 结果显示仍需 lead 推送后观察; 本报告只覆盖本机与深层临时克隆的 `[实测]`.
   按 brief, `T-20270101-04` 的 CI 过期记录本次未改.
2. `bomlint` 现在跳过仓库根下的任何 `dist` 目录. 若将来有人在 `dist/` 放入需要体检的手写源文件, 将不在扫描范围;
   按定案 `dist/` 仅为 gitignored 可再生产物, 风险可接受.
3. `test/README.md` 无 `bomlint` / `packageguard` 说明可同步, 本次未改; README 第 50 行的 quick 支数仍写 `9 支`
   (实际 10 支), 属既有文档陈旧, 建议后续文档任务顺手修正.
4. `packageguard` 仍是 Windows 路径语义套件 (非 win32 直接 SKIP, 既有行为未改); CI `windows-latest` 适用.
