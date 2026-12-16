# T-20261216-12 任务包

状态: current

## 任务编号

T-20261216-12

## 目标

按 `LanShelf 分阶段整改计划` 第 4 阶段第 3 项与设计文档 `docs/decisions/D-20261216-02-frontend-state-ownership.md` 第 5.2 节第 2 步: 把同步总线段内 4 个直接触达 DOM 的函数 (spSyncRenderHeld / spSyncRenderFocusTimeout / spSyncClearAllDirty / spSyncWatchDirty) 改为经一个注入式 DOM 适配对象读 DOM, 使 4 个函数体内不再出现 document; 不改 SP.sync 14 子字段, 不改任何行为.

## 背景摘要

设计文档 4.3 实测: 8940-9820 行内总线直接触达 DOM 只有 10 行, 集中在 4 个函数: Held 3, FocusTimeout 4, ClearAllDirty 2, WatchDirty 1; 其余 28 个 spSync* 零触达. 5.2 列的解耦步骤: 1) 迁 SP.sync 14 子字段到独立对象; 2) 4 个 DOM 函数改注入适配器; 3) SEC_CONTAINERS/SEC_RENDER 变注入; 4) SP.admin gate 改注入 isAdmin; 5) apply 回调仍写 SP.*. 本任务只做第 2 步 (且不迁字段), 风险最小.

## 允许修改的文件

- public/index.html (只在 SEC_CONTAINERS 之后插入 SyncDom 常量与注释, 并改 4 个函数内的 7 处访问; 其余行一字不动)
- docs/current/ARCHITECTURE.md 第 7 节 (加 1 行)
- docs/decisions/D-20261216-02-frontend-state-ownership.md (头部实施记录加 1 行)
- docs/current/CONFLICTS.md (如新冲突则追加, 无则不动)
- docs/work/T-20261216-12/ 下 report.md, status.md

## 只读范围

- public/parts.json, tools/dev/parts.mjs, public/app.css, 其余 test, server.js, src/, tray*.ps1, 真实 config/logs/缓存只读; PID 10724 与 16420 不得杀/重启.

## 明确排除

- 不迁 SP.sync 子字段, 不改 SEC_CONTAINERS/SEC_RENDER, 不改 SP.admin gate, 不改 apply.
- 不改 4 个函数的行为: document.activeElement 求值时机 (每次调用时), querySelector 参数与返回值, getElementById 调用点都保持逐次一致.
- 不把 SyncDom 做成可被外部改写的全局 (保持 const, 只读方法).
- 不新加顶层 function (const SyncDom 不是 function, 不进入 parts.json 的 711 键口径).
- 不 commit.

## 做法 (已完成, 记录在案)

在 SEC_CONTAINERS (原 9082-9087) 之后插入 8 行: 3 行注释 + const SyncDom = { activeElement, querySelector, getElementById }.
替换 7 处:
- 9105 document.activeElement -> SyncDom.activeElement()  (spSyncRenderHeld)
- 9107 document.querySelector(sel) -> SyncDom.querySelector(sel)  (spSyncRenderHeld)
- 9140 document.activeElement -> SyncDom.activeElement()  (spSyncRenderFocusTimeout)
- 9148 document.getElementById(rec.id) -> SyncDom.getElementById(rec.id)  (spSyncRenderFocusTimeout)
- 9152 document.querySelector(sel) -> SyncDom.querySelector(sel)  (spSyncRenderFocusTimeout)
- 9191 document.querySelector(box) -> SyncDom.querySelector(box)  (spSyncClearAllDirty)
- 9203 document.querySelector(s) -> SyncDom.querySelector(s)  (spSyncWatchDirty)
源行号是改前; 改后 +8.

## 验收标准

1. diff 仅 8 行新增 + 7 行替换 (共 22 处 diff ops), 其余文件逐字节未动; 新 index.html 1351982 字节 22344 行, SHA-256 见 report.
2. 4 个函数体内无 document (改后行 9113/9115/9148/9156/9160/9199/9211 全是 SyncDom.*); SyncDom 3 行实现保留 document.activeElement/querySelector/getElementById.
3. 行为等价: 4 个函数调用 SyncDom 方法的参数与原来给 document 的参数相同, 返回值语义相同; 时点 (每次调用) 相同; synclive 120/0 应保持.
4. partlint 3 项 0 违规 (711 键不变); fwlint 零全角; commentlint ≤5; runall --only=doc 6/6; themelint/versionlint 不变.
5. synclive 120/0, docacheck 36/0; setcheck 在隔离 8799 上 652/6 (与 T-11 对照基线一致, 6 条为空数据固有).
6. 真实 logs/config 未变; PID 10724/16420 存活; 未 commit.

## 证据要求

[实测]/[读码]/[推断]/[文档]; 给出 LCS diff 结果与行号; 给出测试计数.
