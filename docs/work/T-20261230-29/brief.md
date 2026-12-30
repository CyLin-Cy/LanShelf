# T-20261230-29 (A-11 + 全量文档同步): 注释口径修正与当前架构/冲突台账同步

任务编号: T-20261230-29
目标: 修复审查结论 A-11 并同步本批次已落地行为到 docs/current/.
- A-11: 认证/权限注释漂移: 权限项数写 19/默认关 13 (实际 21/关 15); server.js 与 browse.js 注释称 users/roots/browse 只认本机 (实际 requireAdmin + 分项权限, 仅 browse 走 requireLocalPage || admPerm('browse')); server.js 称回环永远免密 (Q-01 后需回环 Host + 同源或令牌); 称无用户时 checkAuth 放行 (实际 noaccount 403); admin-session.js 头部注释与实现不符.
- 同步 docs/current/ARCHITECTURE.md 与 CONFLICTS.md 记录本批次 A-05/A-07..A-14, D-09..D-23, M-12..M-19, H-03..H-12 的行为变化与残余.
允许修改的文件: server.js (仅注释), src/routes/browse.js (仅注释), src/routes/admin-session.js (仅注释), docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261230-29/.
只读范围: 其它 src 模块, 测试文件.
明确排除的事项: 不改任何运行时逻辑; 不改测试; 不改历史归档; 不提交 (由 lead 验收提交).
验收标准:
1. server.js 注释: 权限项 21 项/默认关 15; checkAuth 本机免密需回环 TCP + 回环 Host + 同源或有效托盘令牌; 无用户返回 noaccount 403; requireAdmin 注释不再称 users/roots 只认本机; admPerm 注释 21 项; handle 内 browse 注释说明 users/roots 走 requireAdmin + 分项权限.
2. browse.js 注释说明 requireLocalPage 或 admPerm('browse'); admin-session.js 头部注释准确描述 sid > others > user 优先级与各自语义.
3. ARCHITECTURE.md 末尾追加 2026-12-30 整改批次当前行为摘要 (认证/路由/搜索/列表缓存/媒体/宿主前端 + 残余 T17/T27).
4. CONFLICTS.md 末尾追加本批次记录与已知取舍.
5. fwlint 零全角, commentlint/doc 门禁通过, npm test quick 通过.
检查命令: node --check 改动 js; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test; node test/q06routes.mjs; node test/q01trust.mjs.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 4827f81 (T24 完成)
