# T-20261229-08 报告

任务编号: T-20261229-08

状态: review

负责人: lead (原子代理 t08-search 因上游 QUOTA/502 中断, 留下回归用例后由 lead 接管完成)

## 实现摘要

- `src/search-service.js` 的 `idxNoteDir` 改为按目录增量同步:
  - 完整 rel 经 `idxKey` 统一小写后入索引, 与全量扫描键规则一致.
  - 新列表中的文件/目录按小写键 upsert; 目录变文件时先裁剪旧子树再改类型; 文件变目录时调整计数.
  - 旧索引中属于本目录直接子项但本次列表没有的键: 先 `fsp.readdir(dirAbs)` 核对磁盘, 仍存在则保留 (过滤后的列表不误删), 确实不存在则删除; 若该键是目录标记, 同时按 `key + '/'` 前缀裁剪整棵子树, 不误伤 `SubTwo` / `SubDir` 这类同前缀兄弟.
  - 增删与类型变化同步维护 `S.scan.files` / `S.scan.dirs`; 计数未知 (非数值) 时跳过调整.
- 保留原有 `S.loaded` 与 everything 模式门控; 增量更新失败仍不影响列目录.

## 修改文件

- `src/search-service.js`
- `test/searchidxasync.mjs` (新增第 8 节 F-07 真实实例回归, 由中断代理留下)
- `test/searchservice.mjs` (新增 11b 节 idxNoteDir 单元/状态回归, 由中断代理留下)
- `docs/work/T-20261229-08/report.md`, `status.md`

## 测试结果

- 修复前: 新增用例在 `searchservice.mjs` 与 `searchidxasync.mjs` 中失败 (大写文件名搜不到, 删除/改名后残留) [实测, 见中断代理运行记录与修复后对照].
- 修复后 `node test/searchservice.mjs`: 97 通过 / 0 失败 [实测].
- 修复后 `node test/searchidxasync.mjs`: 104 通过 / 0 失败 [实测].
- `node test/q06routes.mjs`: 991 通过 / 0 失败 (与 T-06 同批运行) [实测].

## 残余风险

- `idxNoteDir` 只更新内存索引, 不单独落盘; 下一次全量扫描或保存时写入 (既有行为).
- 缺失项核对依赖一次额外 `fsp.readdir`; 仅在存在未列出的旧键时发生.
- 大小写不敏感文件系统上的纯大小写改名会落到同一小写键, 不改变计数 (已由用例覆盖).
- 目录被整体删除时, 其子树依赖父目录列表的增量调用或下一次全量扫描清理; 用例已覆盖父目录列表缺失该目录的场景.

## 后续

- 独立验收并填写 verdict.md.
- 隔离全量回归由 lead 在集成阶段统一执行.
