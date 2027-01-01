# T-20270101-06: 归档桌面 1.1 告警整改计划与样板, 验证后清理桌面原件

任务编号: T-20270101-06
基线提交: 54b44b8
上级来源: 用户 2027-01-01 同意对 `C:\Users\CyLin\Desktop\1.1` 执行 "先归档推送验证, 后删除桌面原件"

## 目标

在不修改桌面原件的前提下, 将桌面 `1.1` 目录全部 13 个文件归档进仓库, 供历史追溯; 由 lead 完成提交推送并在远端验证后再删除桌面目录.

1. 新建归档目录 `docs/archive/2027-01-01-warning-ui/`.
2. 完整处理 13 个来源文件: 2 份 Markdown 计划, 2 份 HTML 样板, 9 张 PNG 样板 / 预览截图. 不遗漏, 不改文件名.
3. 文本文件 (2 md + 2 html):
   - 添加 historical 标记与归档说明注释, 格式参照 `docs/archive/2026-12-31-config-warning/`.
   - 按 `test/fwlint.mjs` 的 MAP 将全角标点归一为 ASCII; 换行统一为 LF; 不带 BOM.
   - 不改写正文结论或历史数字; "待实施 (暂不动项目)" 等过程措辞保留, 由归档 README 说明已被 T-20270101-02/03 实施推翻, 不作为当前待办.
   - HTML 只加头部注释与文本归一, 不改运行逻辑或 DOM.
4. PNG 文件 9 张逐字节复制, 内容与 SHA-256 必须与桌面原件相同.
5. 生成 `docs/archive/2027-01-01-warning-ui/manifest.json`: 对应现有归档格式, 记录 source, archivedAt, relatedTask, 每个文件的 origBytes, archBytes, origSha, archSha, mapped (标点映射数); 可用附加字段标明 PNG.
6. 写归档目录 `README.md`: 来源, 关联任务 (T-20270101-02/03 实施, T-20270101-04 验收, T-20270101-05 维护), 处理说明, 13 个文件内容清单与口径提示.
7. 更新 `docs/archive/README.md` 历史资料索引, 新增本归档行, 口径与既有行一致.
8. 写 `docs/work/T-20270101-06/report.md`, 记录实际映射数, 每个文件原始/归档哈希, 校验命令与结果.

## 允许修改的文件

- `docs/archive/2027-01-01-warning-ui/` 下全部新增文件
- `docs/archive/README.md`
- `docs/work/T-20270101-06/report.md`

## 只读范围

- `C:\Users\CyLin\Desktop\1.1\` 下全部 13 个原件; 本任务不得修改, 移动, 重命名或删除.
- `public/`, `test/`, `docs/current/`, 其他归档与任务包.

## 明确排除的事项

- 不删除桌面原件; 删除由 lead 在归档提交推送并从远端验证后执行.
- 不修改产品, 测试, 契约或历史归档中的既有内容.
- 不执行 git commit / git push.

## 已知候选事实

- `[实测]` 桌面 13 个文件修改时间为 2027-01-01 06:31:06 至 06:33:09, 自任务开始未被本会话修改.
- `[实测]` 当前分支/远端均为 `54b44b8`, 工作区干净.
- `[读码]` 前次归档 `docs/archive/2026-12-31-config-warning/` 使用 historical 头部注释, ASCII 标点归一, LF 与 SHA-256 manifest.
- `[实测]` 两个 plan 文件当前用全角中文标点, 必须归一以通过 `test/fwlint.mjs`.

## 验收标准

1. 归档目录包含 13 个来源文件 + README.md + manifest.json, 文件名与来源一一对应.
2. manifest 的 origSha 与桌面原件逐文件一致; PNG 的 archSha 等于 origSha 且 archBytes 等于 origBytes.
3. 文本归档文件均为 LF, 无 BOM, fwlint 零全角; historical 标记存在.
4. 独立重算 manifest 中所有哈希与字节数一致; 桌面 13 个原件仍全部存在且未改.
5. `npm run check:doc` 6/6; `npm run check` 10/10; `git diff --check` 通过.
6. 工作区仅含本任务归档与索引/报告变更.

## 证据要求

- 每项结论标注 `[实测]`, `[读码]` 或 `[推断]`.
- 报告记录 13 个文件的原始/归档 SHA-256, 字节数, mapped 计数与验证输出.
