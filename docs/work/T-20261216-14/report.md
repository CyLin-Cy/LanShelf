# T-20261216-14 员工报告

任务编号: T-20261216-14

对应要求: 按 D-20261216-03 第 5 节实施方案 A (SP.sync 14 子字段迁出到 const SyncBus, SP 内保留 sync: SyncBus 引用).

## 修改

- public/index.html: 在 const SP 之前 (新 8787-8808 行) 插入注释 + const SyncBus = { 14 子字段, 默认值同原 }; SP 字面量内 (原 8846-8863) 的两行注释(迁入 SyncBus 头部)与 sync: { ... } 替换为 8868 行 sync: SyncBus,. 93 处 SP.sync.* 未改.
- 新文件: 1352419 字节 (原 1351982, +437), 22349 `
` split 行 (22348 CRLF + 末行), SHA-256 5AC0D41BFE2957E604BF7A8B683A0261F95A96D969806DFBD71ACE5A1576F615, 全 CRLF 无裸 LF, 无 BOM.
- ARCHITECTURE.md 第 7 节 +1 行; D-03 实施记录 +1 行.

## 验证

- [实测] node:vm new vm.Script 主脚本语法通过.
- [实测] 抽出 SyncBus 与 SP 两段字面量在 vm 求值: SP.sync === SyncBus 为 true; SyncBus 14 键默认值 {"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}} 与原 SP.sync 一致.
- [实测] analyze() -> 711 top-level functions, 8 rounds (const SyncBus 不是 function). partlint 3 项 0 违规 (711 键 74/352/285).
- [实测] fwlint 385 文件零全角; commentlint 违规 5 处 (基线 32); runall --only=doc 6/6; themelint 10; versionlint 1.10.1; docacheck 36/0; synclive 120/0.
- [实测] LCS 行级 diff 41 ops: 18 minus (2 注释 + sync: { + 14 子字段 + },) + 23 plus (5 注释 + const SyncBus + 14 子字段 + }; + 空行 + sync: SyncBus,).
- [实测] 首版误把替换行写成 LF (LF-only at 8868), 已修回 CRLF; 修后又发现 verifier-20 指出的 14 处 \`\r\r\n\` (SyncBus 14 子字段行多一个 CR), 已统一 \`\r\r\n\` -> \`\r\n\`; 修后 CRLF 22348 / LF-only 0 / double-CR 0; SHA 5AC0D41B...F615.

## 隔离

- 真实 logs 未变 (admin-audit.log 18212, SHA C6E29767...; server.out.log 由真实服务轮询增长到 131273 (轮询者是 PID 10724; 16420 为宿主)); config 未变; PID 10724/16420 存活; 无额外进程; HEAD 31a868ac; 未 commit.

## 未做

- 方案 B (93 处 SP.sync. 直接替换为 SyncBus.) 与 5.2 第 3/4 步未做; 其它浏览器组未复跑.
