# T-20261215-01 任务包

状态: current

## 任务编号

T-20261215-01

## 目标

完成第一阶段: 上下文止血. 建立当前契约, 历史边界和冲突台账, 不修改产品行为.

## 背景摘要

旧注释,旧归档和旧报告与当前代码存在不一致. 本任务只建立权威入口, 历史标记和冲突台账, 为后续 P0 修复提供干净上下文.

## 只读范围

- 当前源码与测试: `server.js`, `public/`, `test/`, `package.json`.
- 历史资料: `test/定案-*.md`, `test/archive/`, `test-manual/`, `backup/`, `CHANGELOG.md`.
- 现有配置和运行目录只作背景, 不修改.

## 已知候选事实

- `[读码]` README 的测试命令描述与 `package.json` 当前入口不一致.
- `[读码]` 当前 `test/runall.mjs` 有 55 个条目, 默认排除 4 个 groupOnly 后为 51 个.
- `[读码]` 当前 `public/index.html` 有 9 个 `sp-sec` section.
- `[读码]` 当前仓库存在 `test/themelint.mjs`.
- 以上候选事实进入冲突台账前必须逐条核对当前文件.

## 证据要求

- 结论标注 `[实测]`, `[读码]`, `[推断]` 或 `[文档]`.
- 冲突条目必须有当前文件路径和行号或稳定符号名.
- 不得把旧归档或旧注释直接当作当前事实.

## 基线提交

`31a868ac8de8fe072814944dac3ad7edd1f47d76`

## 允许修改的文件

- `docs/current/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md`
- `docs/decisions/README.md`
- `docs/archive/README.md`
- `docs/work/`
- `AGENTS.md`
- 历史 Markdown 文档的顶部元数据标记

## 明确排除

- 不修改 `server.js`, `public/`, `tray.ps1`, `tools/`, `package.json` 或配置.
- 不修改测试脚本的行为.
- 不删除历史文档正文.
- 不执行 `git commit` 或 `git push`.

## 验收标准

1. `docs/current/README.md` 定义权威顺序, 冲突处理和压缩恢复流程.
2. `docs/current/ARCHITECTURE.md` 给出当前架构入口, 不复制旧事故叙述.
3. `docs/current/CONFLICTS.md` 登记已核实冲突及证据位置.
4. `docs/decisions/` 和 `docs/archive/` 存在并有职责说明.
5. 历史 Markdown 顶部带 `文档属性: historical` 标记, 正文不删除.
6. `AGENTS.md` 保留执行硬规则, 读取顺序和冲突规则.

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```
