# T-20261230-09 (A-03) 验收结论

任务编号: T-20261230-09
验收者: lead
验收日期: 2026-12-30
基线提交: da2dd89 (开工时 HEAD)

[PASS] 接受

## 复核依据

- [读码] src/rate-limit.js 新增 createDenyLogGate({maxEntries,gapMs,now}): 默认容量 4096, 窗口 60000ms; keyOf user 截 64 + '\0' + rel 截 240, key 上限 305 字符; 满容量插入新 key 时删除 Map 最旧项 (O(1)); 窗口内命中按 LRU delete+set 但不改时间戳; 超过窗口更新并允许; createBackoffMap 既有实现与语义未改.
- [读码] server.js 移除 denyLogAt/DENY_LOG_GAP_MS, 改为 denyLogGate = createDenyLogGate({maxEntries:4096,gapMs:60000}); logDenied 仅做 shouldLog 判定, 原日志正文与格式逐字不变; 全库无 denyLogAt/DENY_LOG_GAP_MS 残留.
- [实测] 独立复跑 node test/q08methods.mjs: 116 通过 / 0 失败; 新增 1b 段 33 条假时钟断言覆盖窗口抑制/恢复, LRU 淘汰与触达保留, 默认 4096 容量下 5000 key 有界, 超长 user/rel 305 字符 key 与同前缀共享节流.
- [实测] 独立复跑 node test/pathperm.mjs: 73 通过 / 0 失败 (429 相关断言不受影响); node test/q09modules.mjs 49/0; node test/q06routes.mjs 1012/0; npm test quick 10/10; npm run check:doc 6/6.

## 附注 (不阻塞接受)

- 日志总写入量未按条数限速: 每个新 key 首次仍写 1 条日志, 大量不同 key 仍可产生大量日志行; 仅消除 Map 无界增长与全表扫描, 日志队列/轮转边界由 log-queue 承接.
- LRU 淘汰与截断副作用: 活跃 key 可能被大量新 key 挤出而 60 秒内重记一次; 同前缀 key 共享节流可能漏记具体值首条日志, 属验收允许取舍.
- 端到端真实 HTTP 触发 resolvePath 失败并统计日志条数未新增; 工厂单测 + 接线读码 + 回归间接覆盖.
- 系统时钟回拨行为与原实现一致; 单进程作用域与现有架构一致.
