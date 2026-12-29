# T-20261230-09 (A-03) 修复报告

任务编号: T-20261230-09
状态: review
负责人: w2-fix09
日期: 2026-12-30
基线说明: 任务包写 934f051; 实际开工时 HEAD 为 da2dd89 (含后续 T02/T06/T07/T08 提交). 本次工作区改动仅涉及允许修改的 3 个代码文件与任务包目录.

## 1. 目标与结论

修复 A-03: `server.js` 的 `denyLogAt` 是 60 秒节流 Map, 窗口内大量新 key 时无界增长, 每次超限全表扫描; key 直接拼未截断的原始 user/rel.

结论: 已新增固定容量 LRU 节流门 `createDenyLogGate` 并用其替换 `server.js` 的 `denyLogAt` 块; 原 `createBackoffMap` API 与行为保持不变. 指定检查命令全部通过, 未提交. [实测]

## 2. 改动摘要

| 文件 | 改动 | 证据 |
| --- | --- | --- |
| `src/rate-limit.js` | 新增并导出 `createDenyLogGate({maxEntries, gapMs, now})`, 返回 `{shouldLog, keyOf, size, maxEntries}`; `createBackoffMap` 实现与导出保留; 模块仍零 require, 无模块级可变状态 | [读码][实测] |
| `server.js` | require 增加 `createDenyLogGate`; 删除 `denyLogAt` 与 `DENY_LOG_GAP_MS`; 原位置创建 `denyLogGate = createDenyLogGate({maxEntries: 4096, gapMs: 60 * 1000})`; `logDenied` 只做 `shouldLog` 判定并输出原有 `log(...)` 文案 | [读码][实测] |
| `test/q08methods.mjs` | require 增加 `createDenyLogGate`; 在 rate-limit 区新增 `== 1b. 越权日志节流门 ==` 4 组假时钟断言, 共 33 条; 原 `createBackoffMap` 断言保持 | [实测] |
| `docs/work/T-20261230-09/report.md` | 本报告 | [实测] |
| `docs/work/T-20261230-09/status.md` | 状态更新为 `review` | [实测] |

未修改其它文件; 未执行 `git commit` / `git push`. `git diff --name-only` 为 `server.js`, `src/rate-limit.js`, `test/q08methods.mjs`; `git diff --check` 退出 0. [实测]

## 3. 容量, 窗口与截断口径

- 容量: `maxEntries` 默认 4096; `server.js` 显式传入 4096. 非有限数字或小于 1 归为 4096, 小数向下取整. 表大小硬上限为 `maxEntries`.
- 淘汰: 插入新 key 且 `size >= maxEntries` 时, 删除 `map.keys().next().value` (Map 插入序最旧项, 即 LRU 端), 再插入新 key; 单次 O(1), 不做全表扫描.
- 窗口: `gapMs` 默认 60000 ms; `server.js` 显式传入 `60 * 1000`. key 不存在时返回 true 并写入当前时间; key 已存在且 `now - last < gapMs` 时返回 false, 记录时间不变; `now - last >= gapMs` 时返回 true 并更新记录时间.
- LRU 触碰: 窗口内命中被抑制的 key 会 `delete` + `set` 移到 Map 最新端, 记录时间不变; 窗口外重新允许记录的 key 同样移到最新端.
- 截断: `keyOf(user, rel) = String(user == null ? '(本机)' : user).slice(0, 64) + '\u0000' + String(rel || '').slice(0, 240)`. key 长度上限 64 + 1 + 240 = 305 个 UTF-16 code units. Map 中不保存任意长的原始 user/rel.
- 日志正文: 仍为 `log('权限过滤:用户 ' + (user == null ? '本机' : cleanLogText(user, 120)) + ' 访问 ' + cleanLogText(rel, 240) + ' 被拒')`, 与修改前逐字一致; `cleanLogText` 未改.
- 保留的取舍: 前 64 字符相同的不同 user 共享节流, 前 240 字符相同的不同 rel 共享节流 (验收允许); 被 LRU 淘汰的 key 在窗口内再次出现会重新允许记录一次; 窗口内命中只刷新 LRU 位置, 不刷新时间戳.

## 4. 复现与断言

新增断言位于 `test/q08methods.mjs` 的 `== 1b. 越权日志节流门 ==`, 全部使用注入的假时钟:

1. `maxEntries=3, gapMs=60000`: 同 key 首次 `shouldLog` 返回 true, 窗口内第二次返回 false 且 size 仍为 1; 推进 60001ms 后同 key 返回 true; 填满 3 条后 size 为 3; 窗口内命中 alice 返回 false 并触达 LRU; 插入 dave 后 size 保持 3, 最旧 bob 被淘汰 (bob 再次 `shouldLog` 返回 true); alice 仍保留 (返回 false); carol 可再次记录; 多轮淘汰后 size 恒为 3.
2. 默认 gap: 未传 `gapMs` 时首次 true, 推进 59999ms 为 false, 再推进 1ms 到 60000ms 为 true.
3. 默认容量: 未传 `maxEntries` 时 `maxEntries === 4096`; 连续 5000 个不同新 key 后 size 为 4096 且不超过上限; 最新 u4999 被抑制, 最旧 u0 已淘汰可再记录; 淘汰重插后 size 仍为 4096.
4. 截断: 100000 字符 user 与 100000 字符 rel 生成的 key 长度为 305, 等于前 64 字符 + `'\u0000'` + 前 240 字符; 同前缀长值共享节流且只占 1 条; 不同前缀 user 不共享节流; `null` 与 `undefined` user 归一; rel 为空时 key 为 `(本机)` 加分隔符.
5. 原有 `== 1. 有界退避表 ==` 11 条 `createBackoffMap` 断言未改并全部通过.

复现命令:

```text
node --check server.js
node --check src/rate-limit.js
node test/q08methods.mjs
node test/q06routes.mjs
node test/pathperm.mjs
node test/q09modules.mjs
npm run check:doc
npm test
```

## 5. 检查命令真实输出

以下均为本机实际执行结果. [实测]

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `node --check server.js` | 0 | 无输出 |
| `node --check src/rate-limit.js` | 0 | 无输出 |
| `node --check test/q08methods.mjs` | 0 | 无输出 |
| `node test/q08methods.mjs` | 0 | `q08methods: 116 通过 / 0 失败` |
| `node test/q06routes.mjs` | 0 | `1012 通过 / 0 失败` |
| `node test/pathperm.mjs` | 0 | `== 结果: 73 通过 / 0 失败 ==`; 第 6 节 429 断言全部通过, 未受本次改动影响 |
| `node test/q09modules.mjs` | 0 | `49 通过 / 0 失败` 与 `##LS_RESULT## {"status":"passed","assertions":49,"bad":0}`; rate-limit 原有断言全部通过 |
| `npm run check:doc` | 0 | `COUNTS selected=6 passed=6 failed=0 skipped=0`; `SUMMARY 6/6 通过, 总耗时 4.9s`; commentlint 违规 0 处; fwlint 1025 文件零全角 |
| `npm test` | 0 | `COUNTS selected=10 passed=10 failed=0 skipped=0`; `SUMMARY 10/10 通过, 总耗时 5.9s`; q09modules 49/0; runallscore 71/0; packageguard 54/0 |

补充观察:

- 写完本报告与 `status.md` 后复跑: `npm run check:doc` 退出 0, `COUNTS selected=6 passed=6 failed=0 skipped=0`, `SUMMARY 6/6 通过, 总耗时 4.8s`, fwlint 1026 文件零全角; `npm test` 退出 0, `COUNTS selected=10 passed=10 failed=0 skipped=0`, `SUMMARY 10/10 通过, 总耗时 5.8s`. 日志为同目录 `check-2026-12-29T20-12-26.log` 与 `check-2026-12-29T20-12-31.log`. [实测]
- `npm run check:doc` 与 `npm test` 的日志位于 `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\` 下当次 `check-2026-12-29T20-11-03.log` 与 `check-2026-12-29T20-11-13.log`; 其中 `partlint` 有 1 条 `[WARN] parts.json.counts={"home":90,"set":352,"both":316} 与实际={"home":90,"set":353,"both":318} 不一致; 运行 node tools/dev/parts.mjs 重新生成`, 同时 `[ok] partlint 3 项通过, 0 处违规`. 本任务未增删 `server.js` 顶层函数, 也未修改 `parts.json`; 该 WARN 为既有清单漂移, 不在允许修改文件范围内, 未处理.
- 残留检查: 在 `server.js`, `src/rate-limit.js`, `test/q08methods.mjs` 中检索 `denyLogAt` 与 `DENY_LOG_GAP_MS` 无匹配.
- 工作区状态: 开工与验证期间 `git diff --name-only` 仅 `server.js`, `src/rate-limit.js`, `test/q08methods.mjs`; 收尾检查时并行任务新增 `M src/search-service.js` (非本任务改动, 本任务未触碰). 本次改动未暂存, 未提交.

## 6. 残余风险

- 日志总写入量未按条数限速: 每个新 key 首次仍会写 1 条日志, 大量不同 key 在 60 秒内仍可产生大量日志行. 本次只消除 Map 无界增长与超限全表扫描; 日志队列/轮转边界仍由 `src/log-queue.js` 的容量上限承接. [推断]
- LRU 淘汰与截断的副作用: 活跃 key 可能被大量新 key 挤出, 导致同一 key 在 60 秒内再次记录; 同前缀 key 共享节流, 可能漏记某个具体值的首条日志. 验收标准允许该取舍. [推断]
- 单进程作用域: 节流门状态只在单个 `server.js` 进程内生效; 仓库当前不支持同一数据目录多实例协调, 与现有架构一致. [读码][推断]
- 系统时钟回拨: `now - last < gapMs` 在时钟回拨时仍会延长抑制, 与原实现行为一致. [推断]
- 端到端日志观测: 新增断言只覆盖纯工厂; `server.js` 的接线为 [读码] 核对, 并由 `npm test` 的 q09modules 真实启动与 q06routes/q08methods 回归间接覆盖, 未新增真实 HTTP 触发 `resolvePath` 失败并统计日志条数的端到端断言. [实测][推断]

## 7. 证据强度

- [读码]: `src/rate-limit.js` 中 `createDenyLogGate` 实现与导出; `server.js` 中 `logDenied` 接线与日志文案; `test/q08methods.mjs` 新增断言.
- [实测]: 上述全部检查命令与输出, 工作区 diff 范围, 残留检查, `git diff --check`.
- [推断]: 残余风险中的日志总量, 淘汰副作用与时钟回拨分析.

## 8. 未解决事项与交接

- 待验收者独立复核并写 `verdict.md`.
- 工作区改动未提交; 由 lead 在确认后提交, 建议显式添加 `server.js`, `src/rate-limit.js`, `test/q08methods.mjs`, `docs/work/T-20261230-09/report.md`, `docs/work/T-20261230-09/status.md`.
- `partlint` 既有 counts WARN 与本次改动无关, 保持未处理.
