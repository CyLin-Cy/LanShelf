# T-20261230-05 (D-01): junction/映射盘根下 rel 丢根名

任务编号: T-20261230-05
目标: 修复审查结论 D-01. 根自身是 junction / 映射盘 / SUBST 时, resolvePath 返回真实路径, rootFor 只按字面根匹配失败, toRel 退化为 basename, 使 /api/list 的 entry.rel/body.dir/parent 与 /api/search, /api/cover 的 rel 丢失根名, 前端导航与读取 404.
背景摘要: 审查结论 D-01 [P1][数据/路径]. server.js 当前已有 realRoot/rootForReal/relFromReal, 但 toRel 未使用它们; listSingle 已算出 childRel 却未传给 makeEntry; listRecursive 同理; src/routes/list.js 的 body.dir/parent 仍经 toRel(realpath).
允许修改的文件: server.js, src/routes/list.js, test/pathperm.mjs, test/q06routes.mjs, docs/work/T-20261230-05/.
只读范围: src/search-service.js, src/routes/search.js, src/routes/cover.js, docs/current/.
明确排除的事项: 不改搜索索引扫描规则 (D-20 在 T23); 不改权限判定核心 (canAccess/canAccessReal); 不改 server.js 其它功能; 不提交.
已知候选事实:
- [读码] server.js toRel 仅用 rootFor(abs), 失配返回 path.basename(abs).
- [读码] server.js rootForReal/relFromReal 已存在, 可把真实路径映射回配置根的 显示名/子路径.
- [读码] server.js listSingle 的 kept 项已有 childRel, listRecursive 的 batch 项已有 childRel, 但 makeEntry 未接收 rel, 内部仍调 toRel(abs).
- [读码] src/routes/list.js 的 dir=toRel(abs), parent 用 rootFor(abs)/toRel(dirname(abs)); 根为 junction 时 both 错.
- [读码] test/pathperm.mjs 现有 LinkRoot 断言只查响应含 sub/a.txt, 未断言 entry.rel/body.dir/parent; test/q06routes.mjs 对 list 的 dir/parent 用 mock toRel 断言.
- [实测] 之前审查已确认 E:/LanShelf 之外该行为可通过新建 junction 根复现; T05 实施时应补可复现断言.
验收标准:
1. makeEntry 接受可选逻辑 rel 并由 listSingle/listRecursive 传入已算好的 childRel; 无显式 rel 时回退 toRel(abs).
2. toRel(abs) 在 rootFor 失配时回退 rootForReal(abs) 并用 relFromReal(abs, r) 生成带根名的 rel; 大小写按 Windows 语义比较; 根为 junction 时 /api/list, /file 与 /api/search 结果 rel 可继续解析.
3. src/routes/list.js 的 body.dir/parent 基于请求逻辑 rel 生成 (保留根内别名子路径, 根名大小写可规范化); 根/顶层目录 parent 为 "", 普通子目录 parent 为其逻辑父路径.
4. test/pathperm.mjs 增加根为 junction 时的 entry.rel/body.dir/parent 断言 (含子目录与递归), 并验证用返回的 entry.rel 继续读取 200; 现有权限边界断言全部保持通过.
5. test/q06routes.mjs 更新因 dir/parent 来源变化而失效的 mock 断言, 其它 list 断言保持; 定向运行 pathperm, q06routes 全通过.
6. 运行 node --check server.js, node --check src/routes/list.js, npm run check:doc, node test/pathperm.mjs, node test/q06routes.mjs, 相关回归 (q01trust/q04privacy 或 runall --iso 定向).
检查命令: node --check server.js; node --check src/routes/list.js; node test/pathperm.mjs; node test/q06routes.mjs; npm run check:doc; npm test.
证据要求: report.md 记改动摘要与关键符号, 复现/断言, 测试命令与真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 3016f67
