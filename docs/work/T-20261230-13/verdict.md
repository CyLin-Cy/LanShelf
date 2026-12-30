# T-20261230-13 (D-07) 验收结论

任务编号: T-20261230-13
验收者: lead
验收日期: 2026-12-30
基线提交: 2854d8f

[PASS] 接受

## 复核依据

- [读码] server.js searchViaEverything: 粗筛 (rootFor/canAccess/kind/排序) 保留; 排序后按批 16 并发对每条候选调用 resolvePathAsync(toRel(abs), user) 做 realpath 越界与 canAccessReal 校验; null/抛错丢弃; 校验通过后 fsp.stat 复核类型, 以解析后 mapped 路径生成 rel/name/absPath, 受 limit 限制; scanned 仍为 rows.length; 返回结构 { entries, scanned, ms } 不变.
- [实测] node test/evboundary.mjs 22 通过 / 0 失败 (由 lead 编写并独立运行): 根内 junction 指向受限子树与根外 junction 命中被丢弃, 响应不含受限/越界路径; 正常命中按 rank 排序保留; alias junction 返回规范 rel; limit/kind 过滤/absPath 字段/无根不查询/边界抛错安全丢弃/每个候选均调用 resolvePathAsync 均覆盖.
- [实测] node test/pathperm.mjs 73/0, node test/rootrealpath.mjs 30/0, node test/q06routes.mjs 1037/0, node test/runall.mjs --only=doc 6/6, node test/fwlint.mjs 零全角, npm test quick 10/10, node test/runall.mjs --only=evboundary 1/1.
- [实测] 新测试文件原被 PowerShell Set-Content 写入 UTF-8 BOM, bomlint 报出后已用字节方式移除并复跑通过.

## 附注 (不阻塞接受)

- evboundary 的 resolvePathAsync 为按真实语义实现的边界桩 (realpath + 根越界 + 受限子树), 未启动完整 server 实例做端到端 Everything 查询; 真实 resolvePathAsync/rootRealpath 由 pathperm/rootrealpath 套件覆盖.
- alias junction 命中以解析后的规范路径返回, 同一真实目录经不同 alias 命中可能出现多条同 rel 条目, 属原有 alias 语义范围.
- 发往 Everything 的 roots 仍只按 rootsFor(user) 过滤 (原行为); 命中侧已有真实路径边界兜底.
