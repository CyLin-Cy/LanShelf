# T-20261230-05 (D-01) 实施报告

任务编号: T-20261230-05
当前负责人: w1-fix05
完成时间: 2026-12-30
基线提交: 3016f67 (本次改动未提交)

## 1. 结论

D-01 已修复: 根自身为 junction / 映射盘 / SUBST 时, /api/list 的条目 rel, body.dir, body.parent 保留配置根名与逻辑子路径; 既有权限边界断言全部通过. [实测]

## 2. 改动摘要与关键符号

### server.js

- toRel(abs): 保留 rootFor 命中路径的原行为, 并在相对路径为空时返回 r.name (覆盖 Windows 根自身大小写差异); rootFor 失配时回退 rootForReal(abs), 命中后由 relFromReal(abs, r) 返回 "配置根名/子路径"; 两者都失配才返回 path.basename(abs). [读码]
- makeEntry(abs, name, isDir, rel): 新增可选第 4 参 rel; 显式非空字符串优先, 缺省回退 toRel(abs). [读码]
- listSingle: kept 项记录已算出的 childRel, 调用 makeEntry(x.abs, x.it.name, x.dir, x.childRel). [读码]
- listRecursive: batch 项记录 childRel, 调用 makeEntry(x.abs, x.name, false, x.childRel). [读码]
- 调用点核对: 当前源码中 makeEntry 的调用点仅 listSingle 与 listRecursive 两处, 均已传入 childRel. [读码]

### src/routes/list.js

- 新增 logicalListRel(rel, getRoots): 统一反斜杠为 /, 折叠空段, 去首尾斜杠; 首段根名用 ctx.getRoots() 的配置根名做大小写规范化; 根内别名子路径保留请求后续段; ctx.getRoots 缺失或抛错时保持请求根名, 兼容纯单元 mock. [读码]
- 非虚拟根分支先计算 logicalRel, 作为 baseRel 传给 listSingle/listRecursive; 未命中时 body.dir = logicalRel, body.parent = 逻辑父路径 (顶层根目录为 ""); 不再调用 toRel(abs) / rootFor(abs) / toRel(dirname(abs)). [读码]
- 虚拟根分支不变; 列表缓存键, ETag, jobs 注入语义不变. [读码]

## 3. 复现与新增断言

test/pathperm.mjs 的 LinkRoot 场景 (LinkRoot 为指向真实目录的 junction) 新增 [实测]:

- /api/list?dir=LinkRoot: body.dir === "LinkRoot", body.parent === "", entries 中 sub.rel === "LinkRoot/sub".
- /api/list?dir=LinkRoot/sub: body.dir === "LinkRoot/sub", body.parent === "LinkRoot", a.txt.rel === "LinkRoot/sub/a.txt"; 用返回的 a.txt.rel 请求 /file 返回 200 且正文 LINKROOT-OK.
- /api/list?dir=LinkRoot&recursive=1: 条目 a.txt.rel === "LinkRoot/sub/a.txt", body.dir === "LinkRoot", body.parent === "".
- /api/list?dir=linkroot&recursive=1: 小写根名按配置规范化, body.dir === "LinkRoot", 条目 rel === "LinkRoot/sub/a.txt".

test/q06routes.mjs 变更 [实测]:

- list mock 增加可选 getRoots; 原依赖 toRel(dirname(abs)) 的 parent 断言改为逻辑 rel 语义: 顶层 parent="", 子目录 parent="movies"; dir 断言改为逻辑 rel.
- 新增根名规范化用例: dir=linkroot%2FSub -> body.dir="LinkRoot/Sub", parent="LinkRoot", listSingle 收到 "LinkRoot/Sub"; 缓存键沿用归一 rel 小写 "b:linkroot/sub".
- 其余 list 行为断言保持, 套件总数由 996 条通过断言构成.

## 4. 检查命令与真实输出

均在本机 E:\LanShelf, Node v26 环境执行. [实测]

| 命令 | 结果 |
| --- | --- |
| node --check server.js | 退出 0, 无语法错误 |
| node --check src/routes/list.js | 退出 0, 无语法错误 |
| node test/q06routes.mjs | 996 通过 / 0 失败, 退出 0 |
| node test/pathperm.mjs | 73 通过 / 0 失败, 退出 0 |
| node test/q01trust.mjs | 34 通过 / 0 失败, 退出 0 |
| node test/q04privacy.mjs | 51 通过 / 0 失败, 退出 0 |
| node test/rootrealpath.mjs | 30 通过 / 0 失败, 退出 0 (含 SUBST root /api/search 的 rel 带配置根名既有用例) |
| node test/dpcheck.mjs | 110 条通过 / 0 条失败, 退出 0 |
| npm run check:doc | 5/6 通过, 失败 fwlint; 总耗时 4.9s, 退出 1 |
| npm test | 9/10 通过, 失败 fwlint; 总耗时 5.9s, 退出 1 |

check:doc 与 npm test 的唯一失败项 fwlint 明细 (npm test 输出):

- docs/work/T-20261230-01/brief.md 13 处
- docs/work/T-20261230-02/brief.md 12 处
- docs/work/T-20261230-03/brief.md 13 处
- docs/work/T-20261230-04/brief.md 13 处
- docs/work/T-20261230-05/brief.md 27 处
- docs/work/T-20261230-06/brief.md 26 处

以上 104 处全角标点均在任务包 brief.md, 属于其他任务/管理侧文件, 不在本任务允许修改范围. 本次改动的 server.js, src/routes/list.js, test/pathperm.mjs, test/q06routes.mjs, report.md, status.md 经 fwlint 过滤检查零违规. [实测]

check:doc / npm test 中其余项: bomlint 981 文件无 BOM, commentlint 违规 0 处 (扫描 183 文件), versionlint 1.12.0 一致, themelint 10 项一致, partlint 3 项通过 (带 parts.json.counts 与实际不一致的既有 WARN), changeloglint 4 项通过, runallscore 71 通过 / 0 失败, q09modules 49 / 0, packageguard 54 / 0. [实测]

## 5. 残余风险

- [读码] rootForReal 按 rootsSorted 的配置路径字面长度优先匹配. 若多个配置根的真实目标重叠且嵌套层级与配置路径长度顺序不一致, 回退得到的 rel 可能取到另一个包含同一真实目标的根名. 这是沿用 rootForReal 既有排序语义; 本轮 LinkRoot 与既有 rootrealpath / pathperm 场景未触发.
- [读码] realRootCache 与 rootRealpath 只在 roots 配置刷新时清空. 运行期在不改配置的情况下把已有根 junction 重新指向其他目标时, 回退映射可能沿用旧真实路径直到配置刷新或重启. 权限路径判定共用同一缓存, 本次未改其失效时机.
- [读码] list 路由缓存键的 `|b:` 段仍对请求逻辑 rel 做小写化 (既有行为). 仅大小写不同的子路径共享缓存体, body.dir 以首次写入时的大小写为准. Windows 大小写不敏感, 本轮实测无影响; 非 Windows 平台不在本任务范围.
- [推断] /api/search 与 /api/cover 的 rel 也通过 server.js 注入的 toRel 生成, 本次按任务范围未改这些路由或服务, 未新增 junction 下的端到端搜索/封面断言.

## 6. 改动文件与纪律

- 修改: server.js, src/routes/list.js, test/pathperm.mjs, test/q06routes.mjs.
- 新增/更新: docs/work/T-20261230-05/report.md, docs/work/T-20261230-05/status.md.
- 未改: src/search-service.js, src/routes/search.js, src/routes/cover.js, src/play-service.js, public/index.html 及其他文件.
- 未执行 git commit / git push.
