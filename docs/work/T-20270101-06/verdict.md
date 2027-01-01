[PASS] 接受

# T-20270101-06 独立验收结论

任务编号: T-20270101-06
复核时间: 2027-01-01 19:20 - 19:26 (+08:00); 初验 19:20 - 19:24, 复验 19:24 - 19:26
基线提交: 54b44b8
复核者: verifier (未参与实施)
结论: [PASS] 接受 (D1 已修正并复验关闭). 初验 [RETURN] 仅因 report.md 第 49 行一处哈希笔误; 归档本体, manifest, README, 索引与桌面原件保持均通过复核, 修正报告该行后已复验通过, 详见第 7 节.

## 1. 结论摘要

归档交付的实质内容正确且完整: 13 个来源文件齐全并与桌面原件同名, 9 张 PNG 逐字节一致, 4 个文本归档为桌面原文经 fwlint MAP 归一加三行头部注释的精确结果, manifest 全部字段与磁盘重算一致, README 与历史索引准确且不把计划当当前待办, 桌面 13 个原件仍存在且哈希与 mtime 未变, `npm run check:doc` 6/6, `npm run check` 10/10, `git diff --check` 通过.

但初验时 `docs/work/T-20270101-06/report.md` 第 49 行 `样板-预览-深色-推荐.png` 的 `archSha` 写成了 66 位十六进制串 (比正确 SHA-256 多出 `C1`), 与 manifest 及磁盘实际哈希不一致, 不满足任务包 "报告记录 13 个文件的原始/归档 SHA-256" 与 lead "检查 report 中数字与实际一致" 的要求. 因此当时退回修正该行; 不需要改动归档目录, manifest, README, 索引, 测试或桌面原件. implementer 已修正该行, 复验确认 D1 关闭 (第 7 节).

## 2. 缺陷清单

### D1 [初验缺陷, 已修正并关闭] report.md 的 PNG archSha 为 66 位且与 manifest/磁盘不一致

- 位置: `docs/work/T-20270101-06/report.md` 第 49 行 (`样板-预览-深色-推荐.png` 行), `archSha` 列.
- 报告值 (66 字符): `E70685ABBAC61A36D34F9AAE72AF88E1C1C1B251078949578D06DAF7F45C4B1011`
- 正确值 (64 字符): `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011`
- 差异: 报告在 `...72AF88E1` 之后多了一段 `C1`, 使 `archSha` 长度为 66, 不是合法 SHA-256 的 64 位十六进制.
- 证据强度 `[实测]`:
  - 对 `C:\Users\CyLin\Desktop\1.1\样板-预览-深色-推荐.png` 与归档同名文件分别重算 SHA-256, 两者均为 `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011`, 归档与原件字节完全相同 (108888 字节).
  - `docs/archive/2027-01-01-warning-ui/manifest.json` 第 98-99 行 `origSha` 与 `archSha` 均为上述 64 位正确值, 与磁盘一致.
  - 报告同一行的 `origSha` 正确; 其余 12 个报告行 (字节数, mapped, origSha, archSha) 全部与 manifest/磁盘一致; 独立校验脚本对 report 表格的 13 行逐字段对账, 唯一差异即本条.
- 影响: 归档文件与 manifest 本身无误, 但报告记录的哈希不能用于复核该 PNG 的归档一致性, 属于交付证据的事实错误. 虽然只是文档笔误, 但 SHA-256 是归档任务的核心校验值, 不能按残余风险放行.

复核要求:
1. 仅将 `docs/work/T-20270101-06/report.md` 第 49 行的 `archSha` 改为 64 位正确值 `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011`; 不改其它字段, 归档目录, manifest, README, 索引或桌面原件.
2. 修正后确认该行 `archSha` 为 64 个十六进制字符, 且等于同行 `origSha` 与 manifest 的 `archSha`.
3. 修正后重跑 `npm run check:doc`, `npm run check`, `git diff --check`, `git status --short --branch`, 并保持计数与范围不变; 提交验收者复核该行即可.

## 3. 已通过的复核项

以下除注明外均为 `[实测]`, 由独立脚本从磁盘重算 (脚本位于 `%TEMP%` 并在运行后删除), 不依赖实施者的临时校验脚本.

### 3.1 文件齐全与桌面原件

- 桌面 `C:\Users\CyLin\Desktop\1.1` 共 13 个文件 (无其它文件): 2 份 Markdown 计划, 2 份 HTML 样板, 9 张 PNG.
- 归档 `docs/archive/2027-01-01-warning-ui/` 共 15 个文件: 上述 13 个同名副本 + `README.md` + `manifest.json`; 归档文件名集合与 "13 个来源文件名 + README.md + manifest.json" 完全相等, 无遗漏, 无多余.
- 桌面 13 个原件全部存在; 逐个 mtime 与任务开始前的观察一致 (2027-01-01 06:31:06 至 06:33:09; UTC 范围 2026-12-31T22:31:06.752Z 至 2026-12-31T22:33:09.156Z), 13 个文件全部匹配, 未被本任务修改, 移动或重命名.
- 桌面 13 个原件当前 SHA-256 与字节数全部等于 manifest 的 `origSha` / `origBytes`, 也等于报告表格的 `origSha` / `origBytes`.
- 本复核未写入, 删除或移动桌面任何文件; 桌面原件尚未删除 (见第 4 节).

### 3.2 manifest 结构与哈希/字节数

- 顶层字段: `source = C:\Users\CyLin\Desktop\1.1`, `archivedAt = 2027-01-01`, `relatedTask` 为字符串并依次包含 `docs/work/T-20270101-02`, `docs/work/T-20270101-03`, `docs/work/T-20270101-04`, `docs/work/T-20270101-05`; `files` 为 13 项.
- 每个文件项字段恰为 `name`, `origBytes`, `archBytes`, `origSha`, `archSha`, `mapped`, 与既有 `2026-12-31-config-warning/manifest.json` 格式一致.
- 13 项逐文件重算: `origBytes` / `origSha` 等于桌面原件, `archBytes` / `archSha` 等于归档副本, 全部一致.
- 9 张 PNG: `archSha == origSha`, `archBytes == origBytes`, `mapped == 0`, 且归档与原件字节逐一 `Buffer.equals` 为真, 即逐字节相同. 9 张分别为 `样板-告警条-C浅色-手机361.png` (89364), `样板-告警条-C浅色-现状调色.png` (88869), `样板-告警条-C深色-手机361.png` (89214), `样板-告警条-C深色-现状调色.png` (88897), `样板-预览-浅色-当前项.png` (108602), `样板-预览-浅色-推荐.png` (108937), `样板-预览-深色-当前损坏项.png` (108422), `样板-预览-深色-推荐.png` (108888), `样板-预览-窄屏示意.png` (109299).

### 3.3 文本归一与头部注释

在脚本中按 `test/fwlint.mjs` 第 51-60 行完整复制 MAP (U+FF01..U+FF5E 94 字符, 全角空格, 中文标点与引号, 省略号, 破折号, 波浪号), 对桌面原文执行 "CRLF/CR -> LF, 再逐字符 MAP", 并与归档全文逐字符比较:

| 文件 | 桌面字节 | 归档字节 | mapped (重算 = manifest = 报告) | 桌面 CR | 桌面 BOM |
| --- | --- | --- | --- | --- | --- |
| `整改方案-告警条按钮.md` | 13832 | 13976 | 115 | 0 | 无 |
| `整改方案-左侧分区告警符号.md` | 12674 | 12950 | 49 | 0 | 无 |
| `样板-告警条按钮.html` | 12799 | 13043 | 65 | 0 | 无 |
| `样板-左侧分区告警符号.html` | 24986 | 25280 | 40 | 0 | 无 |

- mapped 合计 269, 与 manifest 及报告一致.
- 4 个文本归档均无 BOM, 不含 CR (仅 LF), 且对归档全文扫描 fwlint MAP 字符为 0.
- 头部三行精确存在: `<!-- 文档属性: historical -->`, `<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->`, `<!-- 归档说明: 原文来自桌面 1.1 目录, 2027-01-01 归档; 标点已归一为 ASCII, 换行统一为 LF. 实施见 docs/work/T-20270101-02/ 与 docs/work/T-20270101-03/, 验收见 docs/work/T-20270101-04/, 维护见 docs/work/T-20270101-05/. -->`. Markdown 置于首行; HTML 保留首行 `<!doctype html>`, 注释置于其后, `<html>` 之前, 格式与既有 `2026-12-31-config-warning` 归档一致.
- 逐字符比较结果: 归档全文 === 头部注释 + 桌面原文经 LF 归一与 MAP 归一后的全文 (Markdown 为头部+全文; HTML 为首行 doctype + 头部 + 其余), 4 个文件全部精确相等. 即除头部注释与标点映射外正文未改写, 历史结论与 "待实施" 等过程措辞保留.
- HTML 映射位置检查: `样板-告警条按钮.html` 65 处映射中 10 处在 `<script>` 内 (第 196 行单引号提示文案中的全角引号, 冒号, 括号), 0 处在 `<style>`; `样板-左侧分区告警符号.html` 40 处映射中 6 处在 `<script>` 内 (显示文案字符串与一个 `aria-label` 字符串), 1 处在 `<style>` 注释中 (第 205 行全角顿号). 逐一读取上下文确认均位于单引号 JS 字符串字面量, 字符串外文案或 CSS 注释中, 不是 JS/CSS 语法记号, 映射后仍为合法单引号字符串; 未改变运行逻辑分支或 DOM 结构. [读码 + 实测]

### 3.4 归档 README 与历史索引

- `docs/archive/2027-01-01-warning-ui/README.md`: 无 BOM, 仅 LF, fwlint MAP 字符 0; 含 `文档属性: historical`; 文件清单表 14 行 = 13 个来源文件 + `manifest.json`, 13 个文件名逐一出现; 含 "口径提示" 并写明计划中的 "待实施 (暂不动项目)" 等过程措辞 "不构成当前待办", 指向 `docs/current/ARCHITECTURE.md` 与 `docs/work/T-20270101-04/verdict.md` 作为当前事实; 来源写明为用户提供的桌面原始目录, 并注明建议 lead 推送验证后删除; 关联任务覆盖 T-20270101-02/03 (实施), T-20270101-04 (验收 [PASS]), T-20270101-05 (维护).
- `docs/archive/2027-01-01-warning-ui/manifest.json`: 无 BOM, 仅 LF, fwlint MAP 字符 0.
- `docs/archive/README.md`: 仅新增一行 (1 insertion), 行含 `docs/archive/2027-01-01-warning-ui/`; 内容写明 2027-01-01 归档桌面 1.1 目录, 两份方案, 2 份样板 HTML, 9 张 PNG 与 manifest, T-20270101-02/03 已实施, T-20270101-04 已验收 [PASS], T-20270101-05 维护完成, "桌面原件由 lead 在推送验证后删除"; 右列标明 "只读历史" 与当前事实来源; 未把历史计划写成当前待办; 该文件零 CR. 既有索引行未改.

### 3.5 实际执行命令与结果 [实测]

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `npm run check:doc` | selected=6 passed=6 failed=0 skipped=0; 5.2s; commentlint 193 文件 0 违规; fwlint 1163 文件零全角 | 0 |
| `npm run check` | selected=10 passed=10 failed=0 skipped=0; 6.7s; bomlint 1151 文件无 BOM 且 4/4 已带 BOM; packageguard 55/0; runallscore 71/0; q09modules 49 项 0 失败 | 0 |
| `git diff --check` | 无输出 | 0 |
| `git status --short --branch` | `## main...origin/main`; ` M docs/archive/README.md`; `?? docs/archive/2027-01-01-warning-ui/`; `?? docs/work/T-20270101-06/` | 0 |
| `git log -1 --oneline` | `54b44b8 docs(T-20270101-05): record CI green and close maintenance` | 0 |

`git diff --stat` 仅 `docs/archive/README.md | 1 +`. 报告第 5 节的 fwlint 1163, bomlint 1151, check:doc 6/6, check 10/10 与上述实测一致. 未 commit / push.

### 3.6 工作区范围

已跟踪改动仅 `docs/archive/README.md` (新增 1 行); 新增未跟踪仅 `docs/archive/2027-01-01-warning-ui/` (15 个归档文件) 与 `docs/work/T-20270101-06/` (brief, status, report). 未改产品, 测试, 当前契约, 既有归档内容或桌面原件. 本验收者只新增 `docs/work/T-20270101-06/verdict.md`, 其余文件未写.

## 4. 桌面原件状态与删除时机

- [实测] 桌面 `C:\Users\CyLin\Desktop\1.1` 13 个原件在复核时仍全部存在, 名称, 字节数, SHA-256 与 mtime 均与任务开始前一致; 本任务未删除, 未移动, 未修改它们.
- 按任务分工, 桌面原件的删除由 lead 在归档提交推送并从远端验证后执行; 本复核不执行删除. D1 已修正并复验关闭 (第 7 节), 删除的前置条件已满足; 删除动作仍由 lead 执行.

## 5. 未覆盖项与说明

1. 实施者报告中 `57 通过 / 0 失败` 来自其位于 `%TEMP%` 且已删除的独立校验脚本; 该脚本未保留, 无法复现其具体断言计数. 初验复核使用自有只读脚本做 162 项断言, 结果 161 通过 / 1 失败, 唯一失败为第 2 节 D1; D1 修正后复验脚本 126 项断言全部通过 (第 7 节). [实测 + 文档]
2. 4 个归档 HTML 未在浏览器中重新打开渲染; 已做逐字节文本等价与脚本/样式内映射上下文检查, 确认无语法记号改变. 归档本身是历史资料, 浏览器运行验证非本任务验收项. [读码 + 推断]
3. 桌面原件的删除前状态由本次哈希与 mtime 实测确认; 删除动作与远端 GitHub 验证在 lead 侧, 超出本复核范围. [实测 + 推断]

## 6. 验收结论

归档目录, manifest, README, 历史索引与桌面原件保持全部符合任务要求; 初验唯一缺陷 D1 (`report.md` 第 49 行 `样板-预览-深色-推荐.png` 的 `archSha` 曾多出 `C1` 为 66 位) 已由 implementer 修正, 复验确认该行为正确 64 位且与 manifest 及磁盘一致, 13 行报告表格全部一致, 归档与桌面原件未再变化 (第 7 节).

结论: [PASS] 接受. D1 关闭; 桌面原件尚未删除, 待 lead 提交推送并从远端验证后执行.

## 7. 复验记录 (D1 关闭, task-8, 2027-01-01 19:24 - 19:26 +08:00)

- [实测] D1 修正: `docs/work/T-20270101-06/report.md` 第 49 行 `样板-预览-深色-推荐.png` 的 `origSha` 与 `archSha` 现均为 64 位十六进制且相等: `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011`. 该文件 mtime 2027-01-01 19:23:52 (+08), 大小 9115 字节 (初验 9117 字节, 差 2 字符即删去的多余 `C1`), 与修正范围一致. 初验缺陷 D1 关闭.
- [实测] 独立复验脚本 (只读, 位于 `%TEMP%`, 运行后已删除): 126 项断言全部通过 (126 通过 / 0 失败). 覆盖: 报告表格 13 行逐字段 (`origBytes`, `archBytes`, `mapped`, `origSha`, `archSha`) 与 manifest 及磁盘一致; manifest 13 项与桌面原件/归档副本重算一致; 9 张 PNG 字节逐一同 `Buffer.equals`, `origSha == archSha`, `mapped = 0`; 4 个文本归档仍精确等于桌面原文经 LF 归一 + fwlint MAP 归一 + 三行头部注释 (mapped 115/49/65/40, 合计 269); archive README 仍含 historical 标记, "不构成当前待办" 与 13 个文件名; 历史索引新行仍恰为 1 行.
- [实测] 归档与索引未再变化: `docs/archive/2027-01-01-warning-ui/` 15 个文件列表与大小同初验, 全部来源副本与 manifest mtime 仍为 2027-01-01 19:17:29 (+08), README mtime 仍为 19:19:17 (+08); `docs/archive/README.md` 的 `git diff --numstat` 仍为 `1 0`, 即只新增一行, 内容与初验一致.
- [实测] 桌面原件未再变化且未删除: 13 个文件仍全部存在, mtime 仍为 2026-12-31T22:31:06.752Z 至 22:33:09.156Z (即 2027-01-01 06:31:06 至 06:33:09 +08), SHA-256/字节数仍等于 manifest `origSha`/`origBytes`. 桌面原件尚未删除, 待 lead 提交推送并从远端验证后执行.
- [实测] 复跑检查 (修正后): `npm run check:doc` -> selected=6 passed=6 failed=0 skipped=0, exit 0, 5.2s (commentlint 0 违规, fwlint 1164 文件零全角); `npm run check` -> selected=10 passed=10 failed=0 skipped=0, exit 0, 6.3s (bomlint 完成, runallscore 71/0, q09modules 49 项 0 失败, packageguard 55/0); `git diff --check` exit 0.
- [实测] 工作区范围: `git status --short --branch` 仍为 `## main...origin/main`, ` M docs/archive/README.md`, `?? docs/archive/2027-01-01-warning-ui/`, `?? docs/work/T-20270101-06/`; HEAD 仍为 `54b44b8`. 未 commit / push. 复验者只更新本 `verdict.md`, 未改其它文件.

复验结论: 初验唯一缺陷 D1 已关闭, 归档, manifest, README, 历史索引, 报告与桌面原件保持全部符合任务要求.
结论: [PASS] 接受.
