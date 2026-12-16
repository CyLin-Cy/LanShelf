# T-20261216-13 任务包

状态: current

## 任务编号

T-20261216-13

## 目标

评估批次 B 第 1 步 (迁 `SP.sync` 14 子字段到独立对象) 的可选方案并给出推荐, 产出设计文档 `docs/decisions/D-20261216-03-sync-bus-extraction.md`; 不改产品代码.

## 允许修改的文件

- docs/decisions/D-20261216-03-sync-bus-extraction.md (新增)
- docs/current/ARCHITECTURE.md 第 7 节 (加 1 行指向 D-03)
- docs/work/T-20261216-13/ 下 report.md, status.md
- 不改 public/ 任何文件, 不改测试.

## 只读范围

全部产品文件 (public/index.html, server.js, src/, tray*, public/parts.json, tools/dev/parts.mjs, test/, config/, logs/) 只读; PID 10724/16420 不触碰.

## 验收标准

1. D-03 给出方案 A/B/C 三选项与推荐, 有事实基线 (93 次 SP.sync token, 26 归属含非 spSync 的 spLoadJobs 3 次, 14 子字段 w=30/r=62), 有实施清单,验证与回滚.
2. 不改任何产品代码; 产品文件 mtime 不变 (index.html SHA 仍 7B438A76...80DBE).
3. fwlint 零全角; runall --only=doc 6/6.

## 证据要求

[实测]/[读码]/[推断]/[文档].
