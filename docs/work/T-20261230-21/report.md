# T-20261230-21 (D-09 + D-10 + D-18 + D-19) 实施报告

任务编号: T-20261230-21
实施者: lead
完成时间: 2026-12-30
基线提交: 833bc46 (T19 完成)

## 1. 改动摘要

- D-09 src/routes/search.js: 把 `idxSnapshot = c.getSearchLive().searchIdx` 移到 `await c.searchIndexed(...)` 之前. 后续失效命中仍只在 `c.getSearchLive().searchIdx === idxSnapshot` 时调用快照 delete, 因此不会误删查询期间替换进来的新索引.
- D-10 src/search-service.js reindexSearch(): 复位 scan 后显式 `S.scanDirty = false` 再 startSearchScan. 手动重建已经取代待补扫请求, 新链收尾不再因旧 dirty 再扫一遍.
- D-18 src/search-service.js startSearchScan(): step 的 catch 先检查 `myGen !== S.scanGen` 并 return, 再写 S.scan.error 和日志. 旧链在世代变更后抛错不再污染新链.
- D-19 src/search-service.js:
  - saveSearchIdx 用 `new Map(S.idx)` 作为写盘快照, 同时保存 filesAtSave/dirsAtSave; 成功后 `writeIdxSidecar(filesAtSave, dirsAtSave)`. 异步写盘期间活表新增/删除不改变本次盘上条目与计数.
  - idxNoteDir 在分片 setImmediate, fsp.readdir, fsp.stat 后检查 `S.idx !== map || S.scan !== scan` 时立即停止, 不再继续改已脱离在线状态的旧表/计数.
- 测试:
  - test/q06routes.mjs 新增 D-09: searchIndexed 调用期间替换 live.searchIdx, 失败命中不得删除旧表或新表条目.
  - test/searchservice.mjs 新增 D-19 3 条 (写盘收到快照, 活表新增不混入盘上索引, sidecar 计数保持快照值), D-10 3 条 (dirty 复位, scanGen=2, 完成后不补扫), D-18 2 条 (旧链异常不污染新 scan.error, 不写扫描出错日志).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` src/routes/search.js / src/search-service.js / 修改的测试 | exit 0 |
| `node test/searchservice.mjs` | 143 通过 / 0 失败 |
| `node test/q06routes.mjs` | 1059 通过 / 0 失败 |
| `node test/searchidxasync.mjs` | 156 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1079 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 |
| `npm test` (quick) | 10/10 通过 |

说明: D-18 用注入 fsp.readdir 返回特殊 Dirent, 在其 isDirectory 内切换扫描世代后抛错, 实测新链正常完成且 error 为空.

## 3. 残余风险

- saveSearchIdx 只保证单次写入使用一致快照; 并发修改活表的更改需要后续保存才能落盘, 本次不引入合并写盘.
- idxNoteDir 发现引用变化后放弃本次增量更新, 后续目录访问/扫描会重建索引.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上表命令输出与 git diff 审阅.
- [读码]: search.js 快照位置; search-service.js saveSearchIdx/idxNoteDir/reindexSearch/startSearchScan catch.
- [推断]: 并发增量更新在引用变化后被放弃的恢复路径.
