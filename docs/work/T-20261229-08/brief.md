# T-20261229-08 任务包: 搜索增量索引

任务编号: T-20261229-08

任务名称: 修复增量搜索索引大小写和删除残留

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-07: `idxNoteDir` 写入的键统一小写, 混合大小写文件名可被搜索.
2. 增量更新时清理已不存在的目录条目, 避免索引计数残留.
3. 增加混合大小写, 改名, 删除的回归测试.

## 背景摘要

`idxNoteDir` 对目录前缀调用 `idxKey`, 但拼接 `e.name` 时保留原始大小写; `searchIndexMap` 把查询转小写后直接 `indexOf`, 因此新增大写文件名搜不到. 审查探针显示键为 `share/Movie.MP4`, 搜索 `movie` 和 `Movie` 均 0 命中.

详细证据见桌面审查报告 F-07.

## 覆盖问题

- F-07 [P2]: 增量搜索索引大小写不匹配; 只增不删导致旧条目残留.

## 允许修改的文件

- `src/search-service.js`
- `src/search-index.js`
- `test/searchidxasync.mjs`, `test/searchservice.mjs`, `test/q06routes.mjs`
- `test/runall.mjs`
- `docs/work/T-20261229-08/**`

## 只读范围

- `server.js`, `public/`, `tray*.ps1`, `src/routes/search.js` (除非接口字段需要, 先登记).
- `docs/current/` 作为契约参考.

## 明确排除

- 不改搜索 O(n) 架构, 不改 Everything 桥接.
- 不改列表缓存和任务队列.

## 已知候选事实

- `idxNoteDir` 的 `base` 已小写, `e.name` 未小写 [读码].
- `searchIndexMap` 的 `needle` 转小写, `rel` 直接匹配 [读码].
- 探针键为 `share/Movie.MP4`, 搜索 `movie` 和 `Movie` 均 0 命中 [实测].

## 验收标准

1. 新增 `Movie.MP4` 经 `idxNoteDir` 收录后, 搜索 `movie` 能命中.
2. 文件改名后旧条目不再命中; 删除文件后索引计数和结果不残留.
3. 全量扫描索引和增量索引键大小写规则一致.
4. 原有搜索索引套件通过.

## 检查命令

- `node test/searchidxasync.mjs`
- `node test/searchservice.mjs`
- `node test/q06routes.mjs`
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录增量索引键生成规则和清理逻辑.
- 提供混合大小写/改名/删除探针结果.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-03.
- 可与 T-20261229-04, T-20261229-06, T-20261229-10 并行.
