# T-20261216-28 任务包

状态: current

## 任务编号

T-20261216-28

## 目标

按计划收口: 汇总 `LanShelf 分阶段整改计划` 全部阶段与 29 个任务的映射, 落盘最终态度量与残余事项 (`docs/decisions/D-20261216-05-plan-closure.md`), 并对 C-18 作出决定 (不新增文档一致性 lint), 更新 `docs/current/CONFLICTS.md` C-18 状态与 `docs/decisions/README.md` 索引与 `docs/current/ARCHITECTURE.md` 第 10 节指针. 不改任何产品代码, 测试或运行行为.

附: 在隔离临时实例上尝试一轮默认全量 (仅当不触碰真实服务/配置/日志前提可满足) 以验证整套回归; 结果如实记录, 不计为阻断.

## 允许修改的文件

- `docs/decisions/D-20261216-05-plan-closure.md` (新建)
- `docs/decisions/README.md` (索引补 D-05)
- `docs/current/CONFLICTS.md` (C-18 proposed -> verified 并附决定)
- `docs/current/ARCHITECTURE.md` (第 10 节新增整改收口指针)
- `docs/work/T-20261216-28/{brief,status,report,manager-close}.md`
- `backup/rollback-T-20261216-28/`

## 只读范围

全部产品代码, 测试, 工具, 既有任务包, 真实 config/logs/cache; PID 10724 / 16420 运行中服务.

## 明确排除的事项

- 不改产品代码 / 测试 / 其它文档.
- 不运行无参数的 `node test/runall.mjs`; 任何全量必须带 `--base=http://127.0.0.1:<隔离端口>/` 且环境变量全部指向临时目录.
- 不 commit / push; 不杀或重启真实服务; 不写真实 config/logs/cache.

## 验收标准

1. D-05 文档含阶段->任务映射表, 最终态度量 (与磁盘实测一致), 残余事项, C-18 决定; 与快照 diff 仅允许项.
2. CONFLICTS.md 仅 C-18 行变化 (proposed -> verified 含决定说明); decisions README 仅新增 D-05 一行; ARCHITECTURE 仅第 10 节新增 1-2 行指针.
3. `fwlint` 零全角, `runall --only=doc` 6/6.
4. 产品代码与测试零改动 (与 T-27 结案态逐字节一致); 隔离: 真实 admin-audit.log 18212 `C6E29767...AA41C`, config 8/8, PID 10724/16420 存活.
5. 若执行隔离全量: 记录 SUMMARY 通过/失败数, 失败套件及原因; 结束后临时实例已停, 端口无残留监听.

## 工作量

本轮以文档与复核为主. 完成后交 verifier-35 只读验收.
