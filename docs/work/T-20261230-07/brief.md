# T-20261230-07 (A-01): GET /api/searchcfg 信息泄露与探活副作用

任务编号: T-20261230-07
目标: 修复审查结论 A-01 (合并 A-06/D-08). GET/HEAD /api/searchcfg 只要求内容登录, 却返回未过滤的 rootNames/rootCount, 配置文件与索引绝对路径, lastQuery.q, 且 ?probe=1 触发 Everything 实时探活并修改全局 evInfo/冷却状态.
背景摘要: 审查结论 A-01 [P2][安全/信息泄露]. src/routes/searchcfg.js:23-24,35-39,60-61; server.js:4705-4725. 当前路由 auth:content, 使用 getRoots() 全量; server.js mainRouteTable 已注入 rootsFor, requireAdmin, admPerm, user, getRoots 等.
允许修改的文件: src/routes/searchcfg.js, server.js (仅在注入缺失时), test/admsec.mjs, test/q06routes.mjs, docs/work/T-20261230-07/.
只读范围: src/routes/searchcfg-post.js, public/index.html, docs/current/.
明确排除的事项: 不改 POST searchcfg 写权限; 不改搜索/索引逻辑 (D-02..D-06 在 T11/T12); 不改前端渲染; 不新增 POST 探活端点 (本轮保留 GET 但加闸); 不提交.
已知候选事实:
- [读码] searchcfg.js 的 handler 直接 c.getRoots() 两次, rootCount/rootNames 全量; 每个 status 回包包含 SEARCH_IDX_FILE 绝对路径, 顶层 SEARCH_CFG_FILE, lastQuery 的 q/err, scanError; indexRoots 来自 scanRoots.
- [读码] server.js 的 mainRouteTable 分派上下文已经注入 requireAdmin, admPerm, rootsFor, user, getRoots, getSearchRuntime 等 (实现前核对实际注入).
- [读码] admPerm(req,key) 依赖 req.__adm, 必须先调用 requireAdmin(req); 本机 viaLocal 永远放行; 远程管理员按 search 权限.
- [读码] public/index.html 的 spIdxHtml 使用 st.indexFile, st.rootNames, st.lastQuery; lq = st0.lastQuery || {} 能容忍 null/空对象; 探活调用为 GET /api/searchcfg?probe=1.
- [读码] test/q06routes.mjs 的 mkSc mock 目前只注入 getRoots 等, 断言 rootCount/rootNames 取 getRoots() 两次, 需要随行为更新; test/admsec.mjs 目前只覆盖 POST searchcfg 权限, 缺少 GET 过滤用例.
验收标准:
1. roots 过滤: rootCount/rootNames 使用 rootsFor(user) (本机 user===null 拿全量; 远程按根 users 名单过滤); 不向不可见用户泄露受限根名. status.indexRoots 对非管理员按可见根名过滤.
2. 非管理员隐去敏感信息: 需先判定 admin = requireAdmin(req).ok. 非管理员 (无有效管理会话的远程内容用户) 响应中 file==='', status.indexFile==='', scanError 不含路径 (建议置空), status.lastQuery 置为 null 或仅保留非敏感字段 (必须确保 q 与 err 不出现); 管理员/本机保持原完整字段与前端显示不变. 注: 管理员指通过 requireAdmin 的有效管理会话 (角色管理员且会话有效), 不以对根可见性代替.
3. probe=1 副作用闸: 仅当 admin.ok 且 admPerm(req,'search') 为真时才调用 evProbe/evApplyProbe 并返回 probed:true; 其他情况 (无管理会话或管理会话无 search 权限) 一律不调用探活, 仍返回 200 与缓存状态, probed:false. 必须先 requireAdmin(req) 再 admPerm. 探活失败仍按原逻辑 evApplyProbe({ok:false, reason:'探活失败:'+msg}) 并 probed:true (仅授权者). 不修改 evInfo 对未授权请求.
4. 验证: 在 test/q06routes.mjs 补路由单测 (mock requireAdmin/admPerm/rootsFor/user/evProbe), 覆盖: 本机/管理员完整字段+可探活; 远程普通内容用户 roots 过滤, 路径/lastQuery/scanError 隐去, probe=1 不调用 evProbe 且 probed:false; 有管理会话但 search=false 不探活; 有管理会话且 search=true 探活并 probed:true; 探活抛错仍 200. 在 test/admsec.mjs 补真实 HTTP 权限对照 (至少 viewer 内容用户 GET /api/searchcfg 不泄露受限根名/绝对路径/查询词, probe=1 不改变 Everything 状态或 probed:false; 管理员/本机可见完整信息). 按现有 admsec 结构选择最小改动, 不破坏既有 212+ 断言.
5. 运行 node --check src/routes/searchcfg.js; node --check server.js; node test/q06routes.mjs; node test/admsec.mjs; npm run check:doc; npm test; 如 admsec 需要真服务, 按现有测试方式跑并在报告写清环境. 若其它既有测试因 GET searchcfg 字段变化失败, 只修相关断言并列出.
检查命令: node --check src/routes/searchcfg.js; node --check server.js; node test/q06routes.mjs; node test/admsec.mjs; npm run check:doc; npm test.
证据要求: report.md 记改动摘要, 权限矩阵, 请求/响应证据, 测试命令与真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 87611aa (W0) + ed643e5 (T05)
