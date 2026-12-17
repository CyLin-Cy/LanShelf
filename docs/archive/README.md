# 历史资料索引

状态: current

本目录和下列路径保存历史资料, 不构成当前架构约束.

## 历史资料位置

| 路径 | 内容 | 当前用途 |
| --- | --- | --- |
| `docs/archive/*.md` | 已完成计划的归档原文 (含 historical 标记) | 只读历史 |
| `test/定案-*.md` | 过去已实施或已决策的整改记录 | 追溯决策原因, 核对后参考 |
| `test/archive/` | 归档计划, 草案和过程报告 | 只读历史 |
| `test-manual/` | 真机, 浏览器, 过程取证和临时说明 | 只读历史或取证资料 |
| `backup/` | 旧快照和批次报告 | 回滚资料, 不作为当前架构事实 |
| `CHANGELOG.md` | 版本和决策目录 | 查历史版本, 不替代当前契约 |

## 标记约定

历史 Markdown 文档在首个标题前加:

```text
文档属性: historical
历史说明: 本文件只用于追溯历史, 不构成当前架构约束.
```

标记不改变正文. 旧文档正文里的结论, 数量, 行号和权限描述, 一律按历史资料处理.

## 当前资料入口

- `AGENTS.md`: agent 执行硬规则.
- `docs/current/README.md`: 上下文治理协议.
- `docs/current/ARCHITECTURE.md`: 当前架构契约入口.
- `docs/current/CONFLICTS.md`: 当前冲突台账.
- `docs/work/README.md`: 任务包格式.
