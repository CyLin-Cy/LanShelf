# T-20261216-13 员工报告

任务编号: T-20261216-13

## 修改文件

- 新增 docs/decisions/D-20261216-03-sync-bus-extraction.md (评估文档: 方案 A 顶层 const SyncBus + SP.sync 引用别名; 方案 B 93 处直接改名; 方案 C 工厂注入; 推荐 A).
- docs/current/ARCHITECTURE.md 第 7 节加 1 行指向 D-03.
- 未改产品代码 (public/index.html SHA 仍 7B438A76...80DBE).

## 事实 (实测, token 口径)

- SP.sync token 93 次, 26 个归属: 25 个 spSync* + spLoadJobs 3 次 (唯一非 spSync 归属).
- 14 子字段 w=30 / r=62; 另 1 次裸读.
- 测试依赖: synclive.mjs 多处 EV("SP.sync.*"), gracetailcheck.mjs EV 读 SP.sync.stopped 等; 迁移必须保留 SP.sync 访问路径或同步改测试.

## 推荐

方案 A: SP 字面量前定义 const SyncBus (14 子字段), SP 内 sync: SyncBus (同一对象引用). 93 处 SP.sync.* 零改动, 测试零改动, 行为零变化; 后续再按函数分批把 SP.sync. 替换成 SyncBus. (方案 B).

## 检查

- fwlint 380 文件零全角; runall --only=doc 6/6.
