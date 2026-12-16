# AGENTS.md

给在这个仓库里干活的 agent 看的约定. 人读文档在 `README.md` 与 `test/README.md`.
当前架构入口见 `docs/current/ARCHITECTURE.md`; 上下文治理协议见 `docs/current/README.md`;
当前冲突台账见 `docs/current/CONFLICTS.md`.

## 上下文治理硬规则

本仓库的聊天上下文只作通知, 磁盘文件是事实源.

1. 每次任务开始,上下文压缩后,会话恢复或新会话接管时, 先读取:
   - `AGENTS.md`
   - `docs/current/README.md`
   - `docs/current/ARCHITECTURE.md`
   - `docs/current/CONFLICTS.md`
   - `docs/work/<TASK_ID>/brief.md`
   - `docs/work/<TASK_ID>/status.md`
   - 相关的 `report.md`,`verdict.md`
   - `git status` 与 `git diff`
2. 任务包,状态,员工报告和验收结论必须落盘到 `docs/work/<TASK_ID>/`.
3. 旧注释,旧归档,旧报告和聊天记忆只作线索, 不作当前事实.
4. 摘要,记忆与磁盘证据冲突时, 以当前代码,实际运行结果和磁盘文件为准. 应有行为与实际行为不一致时, 先记录为缺陷或契约漂移, 不按旧注释自行改回旧行为.
5. 行为变更时同步更新当前契约,测试,任务状态和验收记录.
6. 启动子代理时, 在提示中明确要求它先读 `AGENTS.md` 和任务包, 不依赖父会话摘要.

## 多会话并行提交纪律

- 本仓库可能同时有多个会话修改同一工作区.
- 只 add 自己改的文件, 使用显式路径. 不要使用 `git add -A`.
- 提交前先看 `git status`, 确认没有混入别人的改动.
- 发现别人未提交的改动时, 不要提交, 不要还原, 不要覆盖. 先确认归属.
- 未经用户明确要求, 不执行 `git commit` 或 `git push`.

## 工程约定

- 代码,注释,界面文案,测试夹具和文档使用 ASCII 标点. `test/fwlint.mjs` 零容忍.
- 测试产物默认放 `test/` 或 `test-manual/`. 需要临时放桌面时, 结案前移回并删除桌面副本.
- 测试入口以 `package.json` 为准. 文档或注释改动先跑 `npm run check:doc`; 界面改动按 `test/README.md` 选分组; 大改或公共函数改动再跑 `npm run check`.
- 结论标注证据强度: `[实测]` 表示实际执行过, `[读码]` 表示只读当前源码, `[推断]` 表示尚未验证, `[文档]` 表示转述旧文档或旧报告.
- 文档里的 `file:行号` 和旧命令属于易漂移断言. 写入前当场核对当前文件; 长期引用优先使用符号名,测试名或路径.
- `PROJECT-MAP.md` 是生成索引,只用于定位函数,不作为架构事实来源.
- 改完一处要检查同文件,同变量,同规则的调用点; 测试全绿不代表没有结构性盲区.

## 当前与历史

- `docs/current/` 保存当前有效的治理协议,架构入口和冲突台账.
- `docs/decisions/` 保存新的决策记录; 旧决策不自动成为当前约束.
- `docs/archive/` 保存历史资料索引.
- `test/定案-*.md`,`test/archive/`,`test-manual/`,`backup/` 和 `CHANGELOG.md` 属于历史资料,顶部带 `文档属性: historical` 标记.
- 历史资料默认不进入 agent 读取范围. 需要引用时, 先核对当前代码,测试或当前契约.
