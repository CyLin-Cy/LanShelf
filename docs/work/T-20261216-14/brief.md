# T-20261216-14 任务包

状态: current

## 任务编号
T-20261216-14

## 目标
按 D-20261216-03 第 5 节实施方案 A: 新建 const SyncBus (14 子字段), SP 字面量内 sync: SyncBus; 93 处 SP.sync.* 与测试零改; 行为零变化.

## 允许修改
public/index.html (仅 SyncBus 插入与 SP 字面量 sync 行), docs/current/ARCHITECTURE.md, docs/decisions/D-20261216-03-sync-bus-extraction.md (实施记录), docs/work/T-20261216-14/.

## 只读范围
其余产品, 测试, 真实 config/logs; PID 10724/16420.

## 验收标准
SP.sync === SyncBus (vm); 14 键默认值同前; 711 顶层函数; diff 仅 SP 段; partlint/fwlint/doc/synclive/docacheck 全绿; 真实 logs/config 未变.

## 检查命令
node test/partlint.mjs; node test/fwlint.mjs; node test/commentlint.mjs; node test/runall.mjs --only=doc; node test/themelint.mjs; node test/versionlint.mjs; node test/docacheck.mjs; node test/synclive.mjs
