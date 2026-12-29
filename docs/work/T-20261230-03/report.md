# T-20261230-03 (H-01 + H-10) 实施报告

任务编号: T-20261230-03
实施者: w0-fix03
基线提交: 3016f67
最后更新: 2026-12-30
状态: review 待验收

## 1. 结论

[实测] H-01 与 H-10 已修复:

- `tray-supervisor.ps1` 与 `tools/thumb.ps1` 均已在文件开头补 UTF-8 BOM (`EF BB BF`), 除新增 3 字节外正文逐字节不变, 换行风格不变.
- `test/bomlint.mjs` 的 `BOM_OK` 改为按仓库相对路径的正向断言: 必须带 BOM 的文件缺 BOM, 过短, 不可读或缺失均判失败; 其余扫描到的文件仍按原规则不得带 BOM.
- 未修改其他文件, 未执行 git commit/push.

## 2. 修改文件

| 文件 | 修改 |
| --- | --- |
| `tray-supervisor.ps1` | 开头前置 `EF BB BF`, 仅多出 BOM |
| `tools/thumb.ps1` | 开头前置 `EF BB BF`, 仅多出 BOM |
| `test/bomlint.mjs` | `BOM_OK` 正向断言, 失败信息与注释, 输出 |
| `docs/work/T-20261230-03/report.md` | 本报告 |
| `docs/work/T-20261230-03/status.md` | 当前状态更新为 review |

本任务写入范围之外的工作区改动由其他并发任务产生, 未触碰. 检查时 `git status` 还显示 `server.js`, `src/play-service.js`, `src/routes/list.js`, `test/pathperm.mjs`, `test/q06routes.mjs`, `test/runall.mjs`, `tools/dev/package.mjs`, `test/packageguard.mjs` 与 `docs/work/T-20261230-01` 至 `06` 等改动, 均不属于本任务.

## 3. 脚本字节检查 [实测]

修复前:

- `tray-supervisor.ps1`: 33204 字节, 首 3 字节 `23 20 3D`, SHA-256 `1119ade7474fc22d529e251a8051759e6bcc07be339b4bc0e48c07f1465c3b37`, CRLF 687, 裸 LF 0.
- `tools/thumb.ps1`: 3755 字节, 首 3 字节 `23 20 74`, SHA-256 `1e5aa1c6833a202c2ddaf1c4918ab105459d91aec2bf1b38fc735eeb38cecafd`, CRLF 0, 裸 LF 96.

修复后:

| 文件 | 字节数 | 首 8 字节 | 正文 SHA-256 (去掉前 3 字节) | CRLF | 裸 LF |
| --- | --- | --- | --- | --- | --- |
| `tray-supervisor.ps1` | 33207 | `EF BB BF 23 20 3D 3D 3D` | `1119ade7474fc22d529e251a8051759e6bcc07be339b4bc0e48c07f1465c3b37` | 687 | 0 |
| `tools/thumb.ps1` | 3758 | `EF BB BF 23 20 74 68 75` | `1e5aa1c6833a202c2ddaf1c4918ab105459d91aec2bf1b38fc735eeb38cecafd` | 0 | 96 |

字节级核对结果: 新长度 = 旧长度 + 3; 新文件第 4 字节起的正文 SHA-256 与修复前完全一致; CRLF 与裸 LF 计数不变. 结论: 只多出 `EF BB BF`. 当前整文件 SHA-256: `tray-supervisor.ps1` 为 `5929b93b64ddc1a06d4a36f9876b23c5a9ab6bb1266cd22f171bb3f8c197bae2`; `tools/thumb.ps1` 为 `9999a3a11066f9781c68b896df5e0d25f3d50427140c19bcfa6b322987800acf`.

写入方法: .NET `ReadAllBytes`, 新建长度 +3 的字节数组, 前 3 字节写 `EF BB BF`, 复制原字节, `WriteAllBytes`. 未经过文本编辑器重编码.

## 4. bomlint 行为与输出 [实测]

### 4.1 修复前 (原脚本, 假绿)

命令: `node test/bomlint.mjs`

输出: `[ok] bomlint  976 文件, 无 BOM`

退出码: 0

原因: `BOM_OK` 中 `tray.ps1` 与 `tray-supervisor.ps1` 在打开文件前 `continue`; `tools` 目录在 `SKIP_DIRS` 中, `tools/thumb.ps1` 完全未检查.

### 4.2 改后代码 + 补 BOM 前

命令: `node test/bomlint.mjs`

输出:

```text
[XX] bomlint  2 个必须带 UTF-8 BOM 的文件不符合要求:
  tray-supervisor.ps1  (缺 UTF-8 BOM, 首 3 字节: 23 20 3D)
  tools/thumb.ps1  (缺 UTF-8 BOM, 首 3 字节: 23 20 74)

这些 .ps1 在 Windows PowerShell 5.1 下无 BOM 会按系统 ANSI 代码页解析,
中文注释与字符串会变乱码. 修复: 在文件开头写入 EF BB BF, 正文与换行不变.
```

退出码: 1

### 4.3 补 BOM 后

命令: `node test/bomlint.mjs`

输出: `[ok] bomlint  985 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`

退出码: 0

说明: 任务开始基线输出为 976 文件; 补 BOM 后各次实测依次为 980, 982, 985 文件, 增加的计数来自并发任务新建的文档. 必需文件断言稳定为 4/4. 本脚本的目录扫描范围 (`SKIP_DIRS`) 与扩展名范围 (`EXTS`) 未改, `BOM_OK` 必需文件在 walk 后单独核对.

### 4.4 实现要点

- `BOM_OK` 改为仓库相对路径集合: `tray.ps1`, `tray-supervisor.ps1`, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1`. 前三个为任务要求 (`tray.ps1` 原已在列表); `ev-helper.ps1` 同为 PowerShell 5.1 运行脚本且现有 BOM, 一并正向核对, 避免同类的缺 BOM 假绿.
- walk 中按 `rel(p)` 跳过 `BOM_OK` 文件, 通用扫描规则与退出码不变; walk 后逐一核对 `BOM_OK`: 必须以 `EF BB BF` 开头, 缺失, 不足 3 字节, 不可读或不存在均记入 `requiredBad` 并 exit 1.
- 其它扫描到的文件带 BOM 仍记入 `bad` 并 exit 1; `scanned < 50` 的防假绿检查与不可读 `[WARN]` 行为保留.
- 失败输出逐文件给出仓库相对路径与原因为可定位; 通过输出保留 `[ok] bomlint  N 文件, 无 BOM` 形式并追加必需 BOM 文件计数.

### 4.5 反向验证 (临时镜像, 不污染仓库)

在 `%TEMP%` 建立 `lanshelf-bomlint-rev-xxxx` 镜像, 复制当前 `test/bomlint.mjs` 与 4 个 `BOM_OK` 文件, 生成 60 个 ASCII dummy `.md`, 运行镜像内 bomlint; 结束后删除镜像. 结果:

- A 全正确: exit 0, `[ok] bomlint  61 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM`.
- B 去掉镜像 `tools/thumb.ps1` 的 BOM: exit 1, 定位 `tools/thumb.ps1  (缺 UTF-8 BOM, 首 3 字节: 23 20 74)`.
- C 去掉镜像 `tray-supervisor.ps1` 的 BOM: exit 1, 定位 `tray-supervisor.ps1  (缺 UTF-8 BOM, 首 3 字节: 23 20 3D)`.
- D 给镜像 `dummy/dummy-01.md` 加 BOM: exit 1, 定位 `dummy/dummy-01.md  (应去掉开头 EF BB BF)`.
- E 删除镜像必需文件 `tools/thumb.ps1`: exit 1, 定位 `tools/thumb.ps1  (open: ENOENT)`.

镜像删除后复核 `MIRROR_EXISTS_AFTER=False`, 全部期望为 True. 仓库内未留下临时文件.

## 5. PowerShell 5.1 解析 [实测]

使用 Windows PowerShell 5.1 执行 `[System.Management.Automation.Language.Parser]::ParseFile(...)`:

```powershell
$files = @('E:\LanShelf\tray-supervisor.ps1','E:\LanShelf\tools\thumb.ps1')
foreach ($f in $files) {
  $tokens = $null; $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$tokens, [ref]$errors)
  Write-Output ("{0}: errors={1} tokens={2}" -f $f, $errors.Count, $tokens.Count)
}
```

环境: Windows PowerShell 5.1 (5.1.26100.10248); 系统 ACP 为 65001 (utf-8).

修复前基线: 两文件 errors=0. 说明本机 ACP 为 65001, 缺 BOM 在本机解析不一定报错; BOM 是跨机器契约, 因此以字节检查与 bomlint 正向断言作为主要闸门, PS 解析结果作为验收补充.

修复后结果:

```text
E:\LanShelf\tray-supervisor.ps1: errors=0 tokens=3746
E:\LanShelf\tools\thumb.ps1: errors=0 tokens=761
PSVersion=5.1.26100.10248
```

## 6. 测试与门禁 [实测]

| 命令 | 结果 | 说明 |
| --- | --- | --- |
| `node --check test/bomlint.mjs` | exit 0 | 语法检查通过 |
| `node test/bomlint.mjs` | exit 0 | `[ok] bomlint  985 文件, 无 BOM; 必须带 BOM 的 4/4 个文件已带 BOM` (扫描计数随并发文档变化) |
| `npm test` | exit 1 | 最终 selected=10 passed=9 failed=1, 唯一失败 `fwlint` |
| `npm run check:doc` | exit 1 | selected=6 passed=5 failed=1, 同一 `fwlint` 原因 |
| `node test/commentlint.mjs` (由 quick 运行) | 通过 | 扫描 182 个文件, 违规 0 处 |
| `git -c core.whitespace=cr-at-eol diff --check` | exit 0 | 无空白错误 |
| 允许修改文件全角检查 | 通过 | 0 处全角字符 |

`npm test` 通过项: `bomlint`, `commentlint`, `versionlint`, `themelint`, `partlint`, `changeloglint`, `runallscore` (71/0), `q09modules` (49/0), `packageguard` (54/0). 写入本报告前首次运行 selected=9 passed=8; 最终复跑 selected=10 passed=9, 新增的 `packageguard` 来自并发任务 T-20261230-04. `partlint` 输出既有 `parts.json.counts` WARN 但判定 3 项通过 0 违规.

`fwlint` 失败明细: 104 处全角字符, 分布在 6 个文件, 均为并发任务新建的未跟踪 brief:

| 文件 | 全角处数 |
| --- | --- |
| `docs/work/T-20261230-01/brief.md` | 13 |
| `docs/work/T-20261230-02/brief.md` | 12 |
| `docs/work/T-20261230-03/brief.md` | 13 |
| `docs/work/T-20261230-04/brief.md` | 13 |
| `docs/work/T-20261230-05/brief.md` | 27 |
| `docs/work/T-20261230-06/brief.md` | 26 |

这些文件均不在本任务允许修改的文件清单中 (本任务仅允许 `report.md` 与 `status.md`), 未改动. 本任务修改的 `test/bomlint.mjs`, `tray-supervisor.ps1`, `tools/thumb.ps1` 与写入的 `report.md`, `status.md` 均为零全角; `commentlint` 0 违规. `git diff --check` exit 0.

## 7. 遗留与风险

1. [需 lead 在收口前处理, 非本任务写入范围] `npm test` 与 `npm run check:doc` 的 `fwlint` 因 `docs/work/T-20261230-01` 至 `06` 的 `brief.md` 全角标点失败; 需由 lead 或对应任务改为 ASCII 标点后复跑 quick 与 doc. 本任务自身改动文件无此问题.
2. [非阻塞文档漂移] `test/runall.mjs` 的 `bomlint` 条目 note 仍写 "tray.ps1 与 tray-supervisor.ps1 例外"; 该文件不在本任务允许修改范围且已有其他任务改动, 未触碰; 建议 lead 同步为 "必需 BOM 文件必须带 BOM, 其余文件不得带 BOM".
3. [取证口径] 本机 ACP=65001, 修复前 PS 5.1 `ParseFile` 已为 0 错误; PS 解析零错误不能单独证明 BOM 正确性, 本任务以首 3 字节与正文 SHA-256 为主证据, PS 解析为验收补充.
4. [回归范围] 未执行完整 `--iso` 全量回归, 未做真实托盘与缩略图运行测试; 两脚本仅加 BOM, 正文未变, 本任务按 brief 要求执行字节检查, bomlint, PS 解析, `npm test` 与 doc 检查.
5. [提交纪律] 未执行 git commit/push. 工作区存在其他并发任务改动, lead 提交时需按显式路径仅加入本任务的 3 个跟踪文件与任务文档, 不要使用 `git add -A`.

## 8. 结论

H-01 与 H-10 修复完成, 待独立验收. [实测]
