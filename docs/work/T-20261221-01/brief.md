# T-20261221-01 任务包 (运行日志与管理审计文本区方案 B)

状态: current

任务编号: T-20261221-01
对应计划: `C:\Users\CyLin\Desktop\12.21\LanShelf-日志文本区增量追加方案B-2026-12-21.md`
目标: 按方案 B 将运行日志与管理审计文本区改为增量追加文本节点, 选区存在时保护选区并延迟裁剪/轮转重建; 管理审计面板改为局部更新, 避免周期刷新重建 `#spAuditText`.
背景摘要: 当前 `spStreamPull` 每轮执行 `pre.textContent = st.text`, 选区锚点随文本节点替换失效; `spRenderAdmin` 在 `adm`/`sess` 周期刷新时整块替换 `#spAdminBody`, 连 `#spAuditText` 一起重建. 计划决定采用方案 B, 由管理员直接组织实施与验收.
允许修改的文件:
- `public/index.html`, `public/parts.json`, `public/app.css` (仅在必要时)
- `test/` 下相关测试与新增专项测试
- `test/README.md`, `test/runall.mjs`
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261221-01/*`
只读范围: 其他任务包, 配置, 日志, 历史资料, `dist`, 桌面原件.
明确排除的事项: 不改变 `/api/log` 与 `/api/admin/audit` 协议; 不改服务端日志写入/轮转策略; 不新增后端存储; 不引入外部运行时依赖; 不提交或推送 Git (除非甲方另行要求); 不杀用户现有进程.
已知候选事实:
- `spStreamPull` 在 `public/index.html` 中直接赋值 `pre.textContent` 并裁剪 `st.text`. [读码]
- `spSyncRenderHeld` 只保护 `INPUT`/`TEXTAREA` 与 dirty, 不保护 `pre` 选区. [读码]
- `spRenderAdmin` 每次整块重建, `sess` 轮询更新 `last` 触发重画. [读码]
- 计划已确认采用方案 B, 硬上限默认 2000000 字符, 轮转选区存在时延迟重建, 管理面板保持现开合键. [读码]
验收标准:
- 日志与审计增量追加不替换 pre 节点与已有文本节点, 选中一行后多轮刷新选区与文本保持.
- 选区存在时裁剪遇到相交前缀则延迟; 选区在保留尾部时裁剪不破坏选区; 选区清除后恢复裁剪/拉取.
- 管理审计在 `spRenderAdmin` 周期刷新或配置保存后 `#spAuditText` 节点不变, 选区保持; 其他面板正常更新.
- 全屏切换等显式操作仍清选区并重建; 轮转/重置/缺失/错误路径行为正确, 现有专项测试通过.
- `node test/logboundcheck.mjs`, `test/setcheck.mjs`, `test/admui.mjs`, `test/q08auditui.mjs`, 新增选区专项, `node tools/dev/gate.mjs --full` (视环境执行) 通过.
检查命令: `node --check server.js`; `node --check public/*.js` (相关模块); 上述测试; `node tools/dev/parts.mjs`; `node test/fwlint.mjs`; `node test/commentlint.mjs`; `node test/runall.mjs --iso --tier=quick`.
证据要求: 报告列出修改点, 命令与实际输出摘要, 已知局限; 验收结论按 `docs/current/README.md` 三类给出.
基线提交或基线哈希: `d6a8d75`.
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` 与本任务包; 旧注释与聊天摘要只作线索; 发现冲突先记录证据.
