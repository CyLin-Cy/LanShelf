# T-20261230-07 (A-01) 验收结论

任务编号: T-20261230-07
验收者: lead
验收日期: 2026-12-30
基线提交: 1bc09e8

[PASS] 接受

## 复核依据

- [读码] src/routes/searchcfg.js: 进入 handler 后先调用 requireAdmin(req) 得 isAdmin=!!(adm && adm.ok), 再按需调用 admPerm(req,'search'); 仅 ?probe=1 && isAdmin && admPerm('search')===true 时调用 evProbe/evApplyProbe 并 probed:true, 否则 200 缓存状态且 probed:false.
- [读码] rootCount/rootNames 使用 rootsFor(c.user) 的可见根 (缺失时回退 getRoots); 非管理员 indexRoots 只保留可见根名; 顶层 file, status.indexFile, status.scanError 置空, status.lastQuery 置 null; 管理员 (含本机) 保持原完整字段与 JSON 顺序.
- [读码] server.js 未改: mainRouteTable 分派上下文已注入 requireAdmin/admPerm/user/rootsFor/getRoots/getSearchRuntime/evProbe/evApplyProbe 等依赖, 核对无缺.
- [实测] 独立复跑 node test/q06routes.mjs: 1005 通过 / 0 失败; 覆盖本机/管理员完整字段+探活, 远程 viewer 根过滤与字段隐藏+不探活, 管理会话 search=false 不探活, 授权探活抛错仍 200+probed:true.
- [实测] 独立复跑 node test/admsec.mjs: 262 通过 / 0 失败; 第 14 节真实 HTTP 覆盖本机管理员, 远程 viewer (fb-sid), 远程管理员 search=false 与 ?probe=1, 断言响应全文不含受限根名/查询词/数据目录绝对路径/受限根路径, viewer ?probe=1 返回 probed:false 且 evCheckedAt 未变.
- [实测] 独立复跑 npm test quick 10/10, npm run check:doc 6/6. 实施者复跑 searchidxasync 104/0, numcheck 75/0, q07syncfail 36/0, p0fix 77/0, q07stores 70/0, q07behavior 152/0, synclive 121/0, 记录见 report.md.

## 附注 (不阻塞接受)

- GET /api/searchcfg 仍为 auth:'content': 已登录内容用户仍能看到非敏感 cfg/defaults/effective/envLocked/envValues/索引计数/引擎状态等; 属本任务验收口径内保留面.
- status.everything.error 未额外做路径脱敏 (不在本任务验收字段内), 后续如需纳入敏感面可另案处理.
- indexRoots 按根名过滤, 若未来允许同名根可能出现展示歧义, 不会泄露额外信息.
- quick 档不含真实 HTTP/浏览器套件, 已由 q06routes/admsec 等定向套件补充实测; 未跑完整 --iso 全量.
