# T-20261218-04 任务包 (Q-01)

状态: current

任务编号: T-20261218-04
对应计划: Q-01 统一本机信任边界
目标: 建立唯一 principal 解析和来源可信校验, 收口本机免密内容与管理入口, 保留正常本机同源, 托盘令牌和局域网认证访问.
背景摘要: 计划指出 `isLocalRequest()` 只看 TCP 来源, `checkAuth()` 对回环来源直接授予本机身份, 而 Host/Origin/Sec-Fetch-Site 只在部分管理入口校验. 以上为计划候选事实, 实施前必须核对当前源码与测试.
允许修改的文件:
- `server.js`
- `test/` 下与 Q-01 相关的现有测试和新增专项测试
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` (仅确需同步的当前契约)
- `docs/work/T-20261218-04/*`
只读范围: `public/`, `src/`, 其他任务包, 配置, 日志.
明确排除的事项: 不顺手重构认证 UI; 不改变局域网 IP 正常认证; 不修改测试账号口令; 不与 Q-02/Q-04 同时写 `server.js`, 写入前须由 lead 授权.
已知候选事实: 计划要求三步: 建立 `resolvePrincipal(req)` 与矩阵; 接入全部免密入口; 补正常本机, 错误 Host, 跨站 Origin, 无 Origin/Referer, 局域网 IP, 托盘令牌回归. [文档]
验收标准:
- `/api/list`, `/file`, `/api/thumb` 等免密读接口在错误 Host 或跨站来源下返回 403/401, 不泄露目录和文件.
- 回环地址, 正确 Host, 同源页面的正常本机访问保持可用; 托盘令牌路径可用.
- 至少覆盖计划列出的六类来源对照, 以及管理入口不出现两套判定漂移.
- 正常交互回归无降级, 有意收紧行为写入当前契约与报告.
检查命令: `node --check server.js`; 新增 Q-01 专项测试; 相关既有认证/安全套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出源码位置, 正反矩阵实际请求结果, 命令退出码和未解决事项; 结论带证据强度.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-04/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
