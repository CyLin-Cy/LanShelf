# T-20261218-08 任务包 (Q-09)

状态: current

任务编号: T-20261218-08
对应计划: Q-09 让发布与测试门禁真实可信
目标: 按计划六步修正发布清单与白名单打包, 增加解压 smoke, 定义测试档位和真实统计, 迁移源码形状断言, 改关键测试加载真实模块/HTTP, 统一 Node 版本并建立可重复的 Windows 发版门禁.
背景摘要: 计划指出 README 发布清单漏 `src/` 与 `tray-supervisor.ps1`, 默认只选部分套件, 跳过用例被计为通过, 测试大量依赖函数数和源码片段, Node 声明与实际工具链不一致. 以上为计划候选事实, 实施前核对当前源码.
允许修改的文件:
- `README.md`, `test/README.md`, `package.json`
- `test/runall.mjs` 及 `test/` 下 Q-09 相关现有测试与新增测试/工具
- `tools/dev/` 下新增打包脚本
- `.node-version`, `.gitattributes`, `.github/workflows/` 或本地可重复门禁脚本
- `server.js` (仅打包 smoke 暴露的真实缺陷修复)
- `docs/current/*`, `docs/work/T-20261218-08/*`
只读范围: `public/` (除 smoke 发现且经 lead 批准的缺陷), 配置, 日志, 其他任务包.
明确排除的事项: 不用删除覆盖或把 skip 计为 pass 换取绿灯; 不伪造 CI 结果; 不执行 commit/push; 不与产品整改同时改 `server.js` 未经 lead 授权.
已知候选事实: 计划六步: 修发布清单并建白名单打包; 解压 smoke 覆盖模块/监听/首页/设置页/托盘; 定义快速, 隔离全量, 设备扩展档位和 selected/passed/skipped/failed 统计; 形状断言迁入重构专用套件并以行为测试接管; 关键模块测试改真实模块/HTTP; 统一 Node 版本与 CI. [文档]
验收标准:
- 按清单打包目录可直接启动服务和托盘, 无缺文件错误.
- 全量输出明确总套件, 通过, 失败, 跳过及原因; skip 不计 passed.
- 默认安全入口不依赖真实数据; live 与扩展测试显式命名.
- 增删顶层函数或清理过时注释不再导致无关默认测试失败; 安全与行为回归仍能抓住故障.
- Node 版本, 门禁与实际工具链一致.
检查命令: `npm run check:doc`; 打包脚本与解压 smoke; `node test/runall.mjs --iso`; 各档位入口; `node test/selftest.js`.
证据要求: 报告列出打包清单, smoke 实测输出, 各档位统计, 迁移前后行为测试对照, 命令退出码和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-08/analysis.md`; 收到 lead 写入指令后才能改文件. 第 1-2 步可先于其他 Q 落地, 第 3-6 步按批次执行.
