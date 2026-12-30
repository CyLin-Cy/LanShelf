# T-20261230-12 (D-04 + D-05 + D-06) 实施报告

任务编号: T-20261230-12
实施者: w3-fix12b 实现主体 (src/routes/roots.js, src/search-service.js), lead 补齐测试与验收后提交 (子代理因 API 429 中断前已落盘实现)
完成时间: 2026-12-30
基线提交: 6949e40 (T14 完成)

## 1. 改动摘要

- D-04 src/routes/roots.js: `coverOf(list)` 改为按 (rootCmpKey(path), 小写去空白显示名) 成对构造覆盖键并排序拼接; 根显示名变化 (同路径) 现在使 beforeCover !== afterCover, 触发 `scheduleSearchRebuild` 并返回 reindexing; 仅改 users/覆盖/顺序不触发.
- D-04 src/search-service.js `rootsCoveredByIndex()`: 新 sidecar 同时有 rootPaths 与 roots 时按 (路径, 显示名) 成对比较 (名字按 idxKey 归一), 任一变化返回 false; 仅有 rootPaths 无名字的旧 sidecar 回退按路径比较; 只有名字的回退按名字比较 (原逻辑).
- D-05 src/search-service.js `startSearchScan`: 新增 `putEntry(key, val, rootIdx)`: 按最终 index key 去重; 新 key 按类型计 nFiles/nDirs; 已有 key 类型变化时在 files/dirs 间迁移计数; 同 key 后见条目覆盖前值; 根重复/嵌套/别名扫到同一 key 只计一次; scanLimit 判断仍用去重后的 nFiles.
- D-06 src/search-service.js `startSearchScan`: 每个配置根独立 `rootState` (failed/error/keys) 与 `ownerCount` (key 被多少根产出):
  - 根内任一 readdir 失败 -> failRoot 标记整根失败, 后续不再展开该根目录;
  - 收尾: 全部配置根失败 (roots.length>0 且 fail 数相等) -> 不替换 S.idx, 不调用 saveSearchIdx (不触发 0 条删盘), 盘上 search.idx/sidecar 原样保留, 内存旧索引与 prevScan 计数保留, 写 scan.error "全部 N 个文件夹读取失败...", scanDirty 清空;
  - 部分失败 -> 先撤回仅由失败根贡献的 key (ownerCount 归 0 才删, 类型计数同步减), 再从旧索引 (S.idx, 未载入时从盘上 loadIndexFile 读一份仅用于回填, 不改 S.idx/loaded) 按失败根当前名与扫描前旧名 (按路径对应) 找回旧条目补进 next (next 已有的 key 不覆盖), 重新统计 counts; 覆盖元数据 scanRoots/scanRootPaths 只含成功根, rootsCoveredByIndex 因此 false; scan.error 记录 "部分文件夹读取失败, 已保留旧条目: ...";
  - 无配置根 (roots.length===0) 保持原行为 (扫描出空表, 走 0 条删盘).
- 测试:
  - test/q06routes.mjs: 更新 3 条依赖旧"仅比路径"口径的 roots 断言 (改名现在触发重建 reindexing 为调度返回值); 其余 1037 条通过.
  - test/searchservice.mjs: 更新 1 条旧 D-02 断言 (不同显示名同路径 -> rootsCoveredByIndex false); 新增第 13 节 T12 用例 19 条: 基线双根扫描, D-04 改名覆盖 false/旧 sidecar 回退, D-05 重复根去重计数与不触顶, 同名目录/文件冲突计数, D-06 部分失败 (成功根更新 + 失败根旧条目保留 + 覆盖 false + 计数含旧条目), 全根失败 (盘上 idx 字节/mtime 不变 + sidecar 保留 + 内存保留 + scan.error), 根恢复后重新扫描成功; 共 135 通过.
  - test/searchidxasync.mjs: 新增场景 12 (真实 server: 根 alpha 扫描写 sidecar -> 同路径改名 beta 重启 -> 触发后台重建 -> sidecar roots=['beta'] -> 搜索返回 rel 'beta/gamma_rename_probe.txt'); 共 156 通过.

## 2. 口径

| 项 | 口径 |
| --- | --- |
| 覆盖比较 | 新 sidecar: (path, name) 成对; 仅 rootPaths 无 roots: 退回路径; 仅 roots: 退回名字 |
| 扫描计数 | 以 next Map 最终 key 为准; 新 key 按 val[0]<0 计 dir 否则 file; 类型翻转迁移; 收尾重算 files/dirs 覆盖所有 |
| 根失败判定 | 根内任一 readdir 失败 = 整根失败; 被 scanLimit 截停未走到的根不算失败 |
| 部分失败 | 失败根旧条目保留 (当前名与扫描前旧名按路径对应), 覆盖元数据排除失败根 |
| 全根失败 | 不写盘不删盘不替换内存, scan.error 记录, 旧覆盖元数据保留 |
| 0 根 | 保持原语义 (空索引 -> 删空壳) |

## 3. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check src/search-service.js` / `src/routes/roots.js` | exit 0 |
| `node test/searchservice.mjs` | `searchservice: 135 通过 / 0 失败` |
| `node test/q06routes.mjs` | `1037 通过 / 0 失败` |
| `node test/searchidxasync.mjs` | `searchidxasync: 156 通过 / 0 失败` (含场景 12 D-04) |
| `node test/rootsconcurrency.mjs` | `39 通过 / 0 失败` |
| `node test/fwlint.mjs` | 1045 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` |

## 4. 残余风险

- D-06 采用"根内任一 readdir 失败 = 整根失败"策略: 某个深层子目录瞬态不可读时, 该根本轮新扫描结果全部丢弃并回退保留整根旧条目, 恢复后下轮扫描重新覆盖.
- 部分失败时若旧索引既不在内存也未成功从盘上读回, 只能保留成功根的新结果, 失败根旧条目无法找回 (report 已说明; 正常启动/扫描后内存有旧索引).
- 全根失败分支保持 S.scan.running=false 与 done 取 prevScan.done; 若之前有扫描完成历史, done 可能为 true 且 error 非空, 设置页据 error 展示.
- 集成测试未新增全根失败 (需真实目录不可读) 场景; 该路径由 searchservice 单测覆盖.
- 未跑完整 --iso 全量门禁.

## 5. 证据强度

- [实测]: 上述全部命令与输出; searchservice 新增 19 条 T12 断言, searchidxasync 场景 12 真实 server 重启重建证据.
- [读码]: roots.js coverOf, search-service.js startSearchScan/rootsCoveredByIndex 改动.
- [推断]: 残余风险中的深层瞬态失败整根回退影响面.
