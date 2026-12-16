# 任务包目录

本目录保存当前任务的 brief,status,report 和 verdict. 任务包是聊天上下文之外的事实源.

## 命名

```text
docs/work/T-YYYYMMDD-NN/
```

例如 `docs/work/T-20261215-01/`.

## 文件

```text
brief.md      任务目标,写范围,验收标准,检查命令
status.md     当前阶段,负责人,阻塞项,下一步
report.md     员工改动,证据,检查结果,未解决项
verdict.md    验收结论和复核意见
```

## 模板

### brief.md

```text
# T-YYYYMMDD-NN 任务包

状态: current

目标:

背景摘要:

允许修改的文件:

只读范围:

明确排除:

已知候选事实:

验收标准:

检查命令:

证据要求:

基线提交或基线哈希:
```

### status.md

```text
# T-YYYYMMDD-NN 状态

任务编号:
当前状态: planned | running | review | returned | passed | stopped
当前负责人:
已完成的交付:
未解决事项:
下一步:
最后更新时间:
```

### report.md

```text
# T-YYYYMMDD-NN 员工报告

修改文件:

对应任务要求:

实际执行的检查:

检查结果:

未解决冲突:

未做事项:
```

### verdict.md

```text
# T-YYYYMMDD-NN 验收结论

结论: [PASS] | [RETURN] | [STOP]

复核依据:

发现的问题:

要求修订:

复核人:

复核时间:
```

## 约束

- 同一任务同一时间只允许一个写者.
- 任务包目录之外的文件保持只读, 除非 brief 明确允许.
- 员工和验收者不修改 brief.
- 验收者只读任务包,实际改动,报告和检查结果, 不修改产品文件.
- 任务完成后保留文件, 作为后续审计和压缩恢复依据.
