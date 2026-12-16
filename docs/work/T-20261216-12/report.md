# T-20261216-12 员工报告

任务编号: T-20261216-12

对应任务要求: 第 4 阶段第 3 项 (同步总线脱离 DOM) 的第一步: 4 个直接触达 DOM 的总线函数改经同文件常量 SyncDom 适配器读 DOM.

## 修改文件

- public/index.html: 在 SEC_CONTAINERS 之后 (新 9088-9095 行) 插入 3 行注释 + const SyncDom; 7 处 document.* 调用改为 SyncDom.* (9113, 9115, 9148, 9156, 9160, 9199, 9211). 新文件 1351982 字节 (原 1351419, +563), 22344 行 (原 22336, +8). 其余行未动 (LCS 行级 diff 共 22 个 ops: 8 个 + 行, 7 对 -/+ 行).
- docs/current/ARCHITECTURE.md 第 7 节: 加 1 行 (T-20261216-12).
- docs/decisions/D-20261216-02-frontend-state-ownership.md: 头部实施记录加 1 行 (T-20261216-12).
- public/parts.json, tools/dev/parts.mjs, 测试, server.js, src/, 托盘: 未动.

## 等价性

- [实测] LCS 行级 diff (对快照 public__index.html): 22 个 ops. 新增 8 行 (3 注释 + SyncDom 5 行); 7 处替换 (原 document.activeElement/querySelector/getElementById 改为 SyncDom 同名方法, 参数不变).
- [实测] vm.Script 编译主脚本通过; analyze() 仍 711 顶层函数, 8 轮; counts 74/352/285.
- [读码] SyncDom 方法为箭头函数, 每次调用时读取 document.activeElement / 调用 document.querySelector / getElementById, 与原代码求值时点一致 (原也是每次执行该行时读取). SyncDom 是 const 局部不可改; 不是顶层 function, 不进入 parts.json.
- [读码] 4 个函数内不再出现 document; SyncDom 3 行实现是总线区域仅有的 3 处 document (新 9092-9094).

## 实测结果

- partlint 3 项通过 0 违规
- fwlint 375 文件零全角 (随文档落盘递增, 以当次输出为准)
- commentlint 111 文件违规 5 处 (基线 32, 新代码零违规)
- runall --only=doc SUMMARY 6/6
- themelint 10 项一致; versionlint 1.10.1 一致
- synclive 120/0 (Chrome + 临时实例)
- docacheck 36/0
- setcheck (隔离临时服务 8799, 隔离 env): 652/6, 与 T-11 记录的 652/6 同 (6 条为空数据环境固有)

## 隔离

- 临时服务 PID 3084 已停; node 进程仅 10724/16420; 真实 logs admin-audit.log 18212 SHORT C6E29767...A41C, config 未变; server.out.log 由真实 PID 16420 轮询 /api/stats 增长 (129985 字节, 末 5 行均为 /api/stats 200); 临时目录 t12-setcheck-data 已删.
- 未 commit; HEAD 31a868ac.

## 未做 / 未解决

- 未迁 SP.sync 14 子字段 (5.2 第 1 步), 未改 SEC_CONTAINERS/SEC_RENDER (第 3 步), 未改 gate (第 4 步).
- 其余浏览器组 (admui/sethash/setovroot/setwrite/e2e) 未逐支复跑.
