# T-20270101-06 report

任务编号: T-20270101-06
负责人: implementer (lead 分派)
日期: 2027-01-01
基线提交: 54b44b8

## 1. 交付范围

- 新建归档目录 `docs/archive/2027-01-01-warning-ui/`, 共 15 个文件:
  - 13 个来源文件副本 (文件名不变): 2 份 Markdown 整改方案, 2 份 HTML 样板, 9 张 PNG 样板 / 预览截图.
  - `README.md`: 来源, 关联任务, 处理说明, 口径提示与 13 个文件内容清单.
  - `manifest.json`: source, archivedAt, relatedTask 与 13 个文件的 origBytes / archBytes / origSha / archSha / mapped.
- 更新 `docs/archive/README.md` 历史资料索引, 新增 `2027-01-01-warning-ui` 行.
- 写 `docs/work/T-20270101-06/report.md` (本文件).
- `C:\Users\CyLin\Desktop\1.1\` 13 个原件只读未动, 未移动, 未重命名, 未删除; 删除由 lead 在归档提交推送并从远端验证后执行.
- 未改产品, 测试, 当前契约, 其他归档或任务包; 未执行 git commit / git push.

## 2. 处理说明

- 文本文件 (2 md + 2 html):
  - 在文件头加入三行 historical / 归档说明注释 (md 置于首行; html 置于 `<!doctype html>` 之后, `<html>` 之前).
  - 按 `test/fwlint.mjs` 的 MAP 对原文逐字符归一全角标点为 ASCII. 实际映射数:
    `整改方案-告警条按钮.md` 115, `整改方案-左侧分区告警符号.md` 49,
    `样板-告警条按钮.html` 65, `样板-左侧分区告警符号.html` 40; 合计 269.
  - 换行统一为 LF; 无 BOM. 桌面原件本身已是 LF 且无 BOM, 换行归一没有增减字符.
  - 除头部注释与标点映射外正文未改写: 结论, 历史数字, "待实施 (暂不动项目)" 等过程措辞保留; 由归档 README 说明已被 T-20270101-02 / T-20270101-03 实施推翻.
- PNG (9 张): 逐字节复制, 归档与原件字节数, SHA-256 完全相同; mapped 均为 0.
- `manifest.json`: 顶层字段 `source`, `archivedAt` (`2027-01-01`), `relatedTask` (字符串, 依次列出 `docs/work/T-20270101-02`, `docs/work/T-20270101-03`, `docs/work/T-20270101-04`, `docs/work/T-20270101-05`), `files` (13 项, 与桌面源文件同名并按名称排序). 每个文件项为
  `name`, `origBytes`, `archBytes`, `origSha`, `archSha`, `mapped`; PNG 的 `origSha == archSha` 且 `origBytes == archBytes`.
- `README.md` 在顶部标注 `文档属性: historical`; 来源写为 "用户提供的桌面原始目录", 并注明归档时原件保留, 删除由 lead 在推送验证后执行.
  口径提示写明计划中的 "待实施" 措辞不构成当前待办, 当前行为以 `docs/current/ARCHITECTURE.md` 与 T-20270101-04 `verdict.md` 为准.

## 3. 13 个文件哈希与字节数 (`[实测]`)

| 文件 | origBytes | archBytes | mapped | origSha | archSha |
| --- | --- | --- | --- | --- | --- |
| `整改方案-告警条按钮.md` | 13832 | 13976 | 115 | `E25A611BA8B1E015B6D37A3E528595E694790BCECB8A23581FA225E2C1C42192` | `44FF097A30A04328E371541110BBDED5520BAC62306BCE38A0B314857869DEDF` |
| `整改方案-左侧分区告警符号.md` | 12674 | 12950 | 49 | `0B3080BD2F151CEB5658A0A3C281A261FED79E947B9BB24FE5B34618EF5F29E1` | `55931B7FC238BAE7DB83427D4F35FF9FCEBC508F892317009CC8E747E11714F9` |
| `样板-告警条-C浅色-手机361.png` | 89364 | 89364 | 0 | `D6C5641803C6BEBBA9BCC72DEBC7D14F0A231A4FA445A6481539ADDE62AF492B` | `D6C5641803C6BEBBA9BCC72DEBC7D14F0A231A4FA445A6481539ADDE62AF492B` |
| `样板-告警条-C浅色-现状调色.png` | 88869 | 88869 | 0 | `4DB85A3B65303CEB1E6B18EC5832C8A330C89BFE030B5E57C4F190D8BB1AE170` | `4DB85A3B65303CEB1E6B18EC5832C8A330C89BFE030B5E57C4F190D8BB1AE170` |
| `样板-告警条-C深色-手机361.png` | 89214 | 89214 | 0 | `6365B1F61D4BFB581C0E9B0AAFFD53572F9B52C50F72A3FB26BB54B4925B763C` | `6365B1F61D4BFB581C0E9B0AAFFD53572F9B52C50F72A3FB26BB54B4925B763C` |
| `样板-告警条-C深色-现状调色.png` | 88897 | 88897 | 0 | `8C609009DFED7BA134C80B8ECD4F34C57ACBA05096CC480E6958D75350603BD6` | `8C609009DFED7BA134C80B8ECD4F34C57ACBA05096CC480E6958D75350603BD6` |
| `样板-告警条按钮.html` | 12799 | 13043 | 65 | `7EE0B71CD0DDF41EE3D4300708D859FA61BC60D5D70264F0B315293A7A00AEFE` | `1CD6FE15C49066D7E709FA8AC07369D7C57AED7285E23C5C3C69C6E7A756688D` |
| `样板-左侧分区告警符号.html` | 24986 | 25280 | 40 | `CF8212AF274EDEC68EB6C8D4E4B77D7BE5A7F61A4E8138250E80334534FFBED5` | `A2168AE622B268FBE920AC7196440DABF651C2CCB9CAB4805782D390D31F44B4` |
| `样板-预览-浅色-当前项.png` | 108602 | 108602 | 0 | `CFEDD4FD1E4F3BA6E87959CDD3F0394CFE4BE6C44671D4D22364B570C09E24F0` | `CFEDD4FD1E4F3BA6E87959CDD3F0394CFE4BE6C44671D4D22364B570C09E24F0` |
| `样板-预览-浅色-推荐.png` | 108937 | 108937 | 0 | `C39E717E1BFF45D905148C78129B44DFE46A47A7BA5CD6ACCEA54FFC5E75EA87` | `C39E717E1BFF45D905148C78129B44DFE46A47A7BA5CD6ACCEA54FFC5E75EA87` |
| `样板-预览-深色-当前损坏项.png` | 108422 | 108422 | 0 | `475B433AD0E78BEC39A6F686BAB332D64AA1C8FE8C903E4A10E6E26972C499C6` | `475B433AD0E78BEC39A6F686BAB332D64AA1C8FE8C903E4A10E6E26972C499C6` |
| `样板-预览-深色-推荐.png` | 108888 | 108888 | 0 | `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011` | `E70685ABBAC61A36D34F9AAE72AF88E1C1B251078949578D06DAF7F45C4B1011` |
| `样板-预览-窄屏示意.png` | 109299 | 109299 | 0 | `CFCCD6ABCB8C75455C701A3B83FCB05B1FE46F671BB9446A348462E9863744B7` | `CFCCD6ABCB8C75455C701A3B83FCB05B1FE46F671BB9446A348462E9863744B7` |

## 4. 独立校验 (`[实测]`)

独立校验脚本位于 `%TEMP%`, 只读桌面原件与归档目录, 从磁盘重算全部值 (脚本用后已删除):

- 结果: `verify: 57 通过 / 0 失败`, exit 0.
- manifest: source 为 `C:\Users\CyLin\Desktop\1.1`; archivedAt 为 `2027-01-01`; relatedTask 列出 T-20270101-02/03/04/05; files 13 项.
- 桌面源文件列表与 manifest 名称一致 (13); 归档目录文件集合 = 13 份来源副本 + `README.md` + `manifest.json`.
- 逐文件重算: 13 个 orig/arch 字节数与 SHA-256 全部等于 manifest 且与磁盘文件一致; 9 张 PNG `origSha == archSha`, 字节完全相同且 mapped 0.
- 文本文件: 归档均无 BOM, 仅 LF (无 CR); 重算 mapped 数等于 manifest 与预期 (115/49/65/40, 合计 269); 归档文本零 `fwlint` MAP 字符;
  三行 historical / 历史说明 / 归档说明注释存在; 去除头部注释后与 "桌面原文经 MAP 映射 + LF 归一" 逐字符一致 (正文未被改写).
- `README.md` 与 `manifest.json`: 无 BOM, 仅 LF, 零 MAP 字符; `README.md` 含 historical 标记, 并列出 13 个文件名与 `manifest.json`.
- `docs/archive/README.md`: 含新归档路径行, 零 MAP 字符.
- 桌面最终状态: 仍为同一组 13 个文件, 全部存在; 13 个文件的 SHA-256 与字节数等于 manifest 的 orig 值; mtime 与首次只读扫描一致
  (2026-12-31T22:31:06.752Z 至 2026-12-31T22:33:09.156Z), 未被本任务修改.

## 5. 检查命令结果

| 命令 | 实际结果 | 证据强度 |
| --- | --- | --- |
| `npm run check:doc` | 6/6 通过, exit 0; commentlint 0 违规; fwlint 1163 文件零全角 | `[实测]` |
| `npm run check` | 10/10 通过, exit 0 (约 7s); bomlint 1151 文件无 BOM, BOM_OK 4/4; packageguard 55/0 | `[实测]` |
| `git diff --check` | exit 0 | `[实测]` |

说明:

- 归档完成后的首轮 `check:doc` / `check` 唯一失败是 `fwlint` 报告 1 处全角字符, 定位在管理者编写的
  `docs/work/T-20270101-06/brief.md` 第 22 行 `哈希` 与 `校验命令` 之间的全角顿号 (U+3001). 该文件不在实施者允许修改清单内, 由 lead 改为 ASCII 逗号后,
  复跑 `check:doc` 为 6/6, `check` 为 10/10. 归档 13 文件与归档 README / manifest / 索引均零全角.
- 归档目录 `README.md` 的来源说明按 lead 2027-01-01 复核意见改为 "用户提供的桌面原始目录" (不假设目录创建者), 其余保留;
  修改后 `fwlint` 复跑仍为零全角.
- 本报告写入后再次复跑 `check:doc` 与 `check`, 上表计数与退出码为包含本报告后的最终结果.

## 6. 最终工作区

```text
 M docs/archive/README.md
?? docs/archive/2027-01-01-warning-ui/
?? docs/work/T-20270101-06/
```

- 只修改了允许路径: 新增 `docs/archive/2027-01-01-warning-ui/` 全部文件, 修改 `docs/archive/README.md`, 新增本报告.
- `docs/work/T-20270101-06/brief.md` 由管理者修正标点, 实施者未改; `status.md` 由管理者维护.
- 未 commit / push; 未删除或修改桌面 13 个原件.

## 7. 未解决事项与残留风险

1. 桌面原件的删除按任务分工由 lead 在归档提交推送并从远端验证后执行; 本报告只验证归档与原件只读保持, 不执行删除.
2. 归档文本标点已按 `fwlint` MAP 归一, 因此 4 个文本文件的归档版 SHA-256 与桌面原件不同 (预期; 差异仅头部注释与标点映射);
   9 张 PNG 与原件的 SHA-256 完全相同.
3. `manifest.json` 的 `relatedTask` 沿用既有归档的字符串风格, 以逗号分隔列出 4 个任务目录; 详细关联说明见归档 `README.md`.
4. 归档副本的正文保留了原始过程措辞 (例如 "待实施"), 已在归档 `README.md` 口径提示中说明其不构成当前待办.
