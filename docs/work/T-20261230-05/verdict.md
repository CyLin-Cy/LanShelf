# T-20261230-05 (D-01) 验收结论

任务编号: T-20261230-05
验收者: lead
验收日期: 2026-12-30
基线提交: 3016f67

[PASS] 接受

## 复核依据

- [读码] server.js toRel(abs): rootFor 命中保留原行为并处理子路径为空; 失配时回退 rootForReal + relFromReal 生成 根名/子路径; 两者都失配才 basename.
- [读码] makeEntry 接受可选显式 rel, listSingle 与 listRecursive 均把已算出的 childRel 传入; 当前 makeEntry 调用点仅此两处.
- [读码] src/routes/list.js 新增 logicalListRel: 斜杠归一, 首段根名按 ctx.getRoots() 规范化 (兼容无 getRoots 的 mock), 保留根内别名子路径; body.dir 与 parent 由逻辑 rel 生成, 顶层 parent 为 "", 虚拟根分支不变; listCacheKey/ETag/jobs 语义不变.
- [实测] 独立复跑 node test/pathperm.mjs: 73 通过 / 0 失败; LinkRoot 场景断言 dir/parent/entry.rel, 递归 rel, 小写根名规范化与用返回 rel 读取 200; 原权限边界断言全保留.
- [实测] 独立复跑 node test/q06routes.mjs: 996 通过 / 0 失败; dir/parent mock 断言随逻辑 rel 更新, 其它 list 行为断言保持.
- [实测] 实施者复跑 q01trust 34/0, q04privacy 51/0, rootrealpath 30/0, dpcheck 110/0; 独立复跑 npm test quick 10/10, npm run check:doc 6/6, syncaliascheck 11/0.
- [实测] node --check server.js 与 src/routes/list.js 通过.

## 附注 (不阻塞接受)

- rootForReal 按配置根字面路径长度排序; 多根真实目标重叠且排序与嵌套层级不一致时, 回退 rel 可能取到另一根名 (既有 rootForReal 语义).
- realRootCache/rootRealpath 仍只在根配置刷新时清空; 运行期重指 junction 需配置刷新或重启.
- list 缓存键 |b: 段仍小写化, 仅大小写不同的子路径共享缓存体; Windows 语义下不影响本任务范围.
- /api/search 与 /api/cover 的 junction 端到端断言未补, 仅通过共享 toRel 回退修复; 后续任务 (T23 等) 可补强.
