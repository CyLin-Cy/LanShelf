# T-20261230-12 (D-04 + D-05 + D-06): 根改名重建, 扫描去重计数与失败根保留

任务编号: T-20261230-12
目标: 修复审查结论 D-04, D-05, D-06.
- D-04: roots.js/rootsCoveredByIndex 只比较根路径, 根显示名改变(路径不变)不触发重建; 但索引 rel/key 含根名, 旧索引在新根名下全部失效. 需比较 (path, name) 对.
- D-05: 搜索扫描对嵌套/重叠根没有 key 去重计数: 目录/文件每遇一次就 nDirs++/nFiles++, 上限判断 nFiles 被重复计数, 可能提前触顶.
- D-06: readdir 失败只 continue; 某根离线时旧条目被清空; S.idx 整表替换; 全根失败时 0 条会走 saveSearchIdx 的删索引分支把盘上旧索引也删掉.
背景摘要: 审查结论 D-04/D-05/D-06 [P2][数据/搜索]. src/routes/roots.js coverOf (约 282-287) 与 beforeCover/afterCover; src/search-service.js startSearchScan (约 299-440), rootsCoveredByIndex (约 462-470), saveSearchIdx 0 条删盘 (约 166-170); server.js rootCmpKey (约 4406-4414). T11 已完成 sidecar rootPaths/载入态修复.
允许修改的文件: src/routes/roots.js, src/search-service.js, test/q06routes.mjs, test/searchservice.mjs, test/searchidxasync.mjs, docs/work/T-20261230-12/.
只读范围: server.js, src/search-index.js, src/routes/searchcfg.js, docs/current/.
明确排除的事项: 不改 junction 跟随/环检测/跳过规则 (D-20 在 T23); 不改 server.js (如需 rootCmpKey 行为可在 search-service/roots 侧组合); 不提交.
已知候选事实:
- [读码] roots.js coverOf=(list)=>list.map(r=>rootCmpKey(r.path))..., beforeCover/afterCover 仅路径; reindexing = beforeCover!==afterCover ? scheduleSearchRebuild : false.
- [读码] search-service rootsCoveredByIndex: nowPaths 与 scanRootPaths 比较; 无 scanRootPaths 时回退 scanRoots/名字; 不含名字对路径的联合比较.
- [读码] startSearchScan: stack 仅路径; dkey 命中 next.set 前就 nDirs++; 文件批 stat 后 next.set 并 nFiles++ 每次; 上限 while nFiles<scanLimit.
- [读码] 根 readdir 失败直接 continue; 收尾 S.idx=next 全量替换; saveSearchIdx 在 S.idx.size===0 时 dropSearchIdxFiles 删除盘上索引与 sidecar.
- [读码] T11 后的 search-service 有 tried/triedEpoch, rootPaths 往返; 保持这些语义.
验收标准:
1. D-04: 根覆盖比较同时纳入路径与显示名 (path 按 rootCmpKey 归一, name 按大小写不敏感? 与索引 rel/key 小写语义一致, 建议小写; 路径与名字成对比较). roots.js 的 beforeCover/afterCover 在根名改变时不同, 触发 scheduleSearchRebuild 并返回 reindexing; 仅改权限/覆盖/顺序(不改 path/name 集合) 不应误触发重建 (保持原语义). rootsCoveredByIndex 在根改名后返回 false, 即使路径集合相同; 路径或名字任一变化返回 false; 完全一致返回 true. 旧 sidecar 无 rootPaths 的按名字回退保持兼容.
2. D-05: 扫描按最终 index key 去重计数: 同一目录 key 重复出现只计 1 个目录; 同一文件 key 在重叠根/别名下重复扫到只计 1 个文件且只保留一条 (后见条目可更新 size/mtime); 目录 key 与文件 key 冲突时以最终类型维护计数 (不得同时计入 files 与 dirs). scanLimit 按去重后的文件数判断. 不得因重复计数提前触顶. 用例: 构造嵌套根或同一根重复配置/别名使同一文件在多个根路径下被扫到多次, 断言 idx 条数, files/dirs 计数与 scanLimit 行为.
3. D-06: 扫描跟踪每个配置根的成败 (至少根 readdir 失败算失败; 建议该根内任一 readdir 失败视为整根失败, 避免半截结果). 失败根的旧条目从扫描前的 S.idx (或上次成功索引) 保留进 next, 并计入最终 files/dirs 计数 (避免显示丢失); 失败根的 key 不进入新的 scanRoots/scanRootPaths 覆盖元数据 (排除 coverage), 使 rootsCoveredByIndex 返回 false; 成功根的 key 正常扫描覆盖. 全部配置根失败 (roots.length>0 且成功根数为 0) 时: 不得调用会删除盘上索引的 saveSearchIdx 0 条分支, 盘上 search.idx/search.idx.meta 保持原样; 内存保留旧索引/旧状态 (至少不丢旧条目), 记录 scan.error 可诊断. 无任何配置根 (roots.length===0) 的语义可保持原行为, 不要把它当全根失败.
4. 测试:
   - test/q06routes.mjs roots 路由段: 补根改名(同 path 不同 name) before/after 触发 scheduleSearchRebuild/reindexing; 不变更或仅改 users/顺序不触发; 更新旧断言如需.
   - test/searchservice.mjs: 新增嵌套/重复根扫描去重计数 (files/dirs 不重复, idx 键唯一, scanLimit 按唯一文件数); 根改名 rootsCoveredByIndex false; 某根离线失败时保留该根旧条目并排除 coverage (rootsCoveredByIndex false), 成功根更新; 全根失败时盘上旧索引文件与 sidecar 保留不变 (字节/mtime 或内容对照), 不进入 0 条删盘分支; 混合成功+失败时失败根旧条目保留, 成功根旧条目被新扫描替换. 可注入 getRoots/fsp/目录模拟失败.
   - test/searchidxasync.mjs: 真实 server 集成至少补一个根改名触发重建并搜索到新名前缀结果的用例; 如可行补全根离线/不可读不删盘 (Windows 可临时改名根目录路径制造失败) 注意清理与隔离; 若环境难稳定, 以 searchservice 单测 + q06routes 为主, 集成选一个稳定用例.
5. 运行 node --check src/search-service.js; node --check src/routes/roots.js; node test/searchservice.mjs; node test/searchidxasync.mjs; node test/q06routes.mjs; node test/searchcfg? (无); npm run check:doc; npm test. 记录真实输出, ASCII 标点.
检查命令: 同上.
证据要求: report.md 记改动摘要, 去重/失败/全失败口径, 复现与断言, 测试输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 待 T11 完成后更新 (当前 8749a4b)
