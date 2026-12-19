# T-20261218-10 任务包 (Q-07)

状态: current

任务编号: T-20261218-10
对应计划: Q-07 拆分双宿主并建立显式状态所有权
目标: 按计划五步拆分主页与设置页启动和事件, 建立域 store 与 SyncBus 失效调度, 统一 resetPrincipalState, 限定 dirty 清理范围, 建立显式宿主外壳并补真实浏览器行为回归.
背景摘要: 计划指出 `public/index.html` 约 21,729 行单脚本, 双宿主共享全局事件和隐式状态, `/settings` 由字符串切片组装并漏 `#srAnnounce`, 设置页 F5 触发主页加载, 任意写清全站 dirty, 登出只清 `SP.auth`. 以上为计划候选事实, 实施前核对当前源码.
允许修改的文件:
- `public/index.html`, `public/*.js`, `public/*.css`
- `server.js` (仅 `serveSettings` 模板组装和静态资源服务所需)
- `test/` 下 Q-07 相关现有测试和新增真实浏览器行为测试
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261218-10/*`
只读范围: `src/` 其他模块, 配置, 日志.
明确排除的事项: 不引入构建工具或运行时依赖; 不删除正常主页快捷键, 灯箱, 返回守卫, 滚动记忆; 不与 Q-05/Q-06 同时写 `public/index.html`/`server.js`.
已知候选事实: 计划五步: 拆启动与事件并修设置页 F5/快捷键串入; 域 store 与 SyncBus 失败状态/重试; 统一 resetPrincipalState; 域/字段级 dirty 与草稿保护; 显式外壳/槽位补 `#srAnnounce`, 区分共享工具并完成真实浏览器回归. 另计划要求先修 F5, dirty, 账号残留三个已确认缺陷. [文档]
验收标准:
- `/settings` 不挂主页全局快捷键, F5 正常刷新; 两个宿主只加载本宿主事件.
- 登出, 401, 身份切换后权限显示与服务端一致.
- 保存设置 A 不丢失设置 B 未提交草稿; SSE 重画有明确保护.
- 数据域拉取失败有错误态, 重试入口或退避, 不显示零值伪装成功.
- 共享模板节点由显式外壳保证, 两宿主可访问性区域完整.
- 真实浏览器行为测试覆盖上述路径.
检查命令: `node --check server.js`; 前端语法检查; Q-07 浏览器行为测试; 设置/同步/主页 UI 既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出行为测试实际输出, 有意变化与兼容性对照, 命令退出码和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-10/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
