# T-20261230-09 (A-03): denyLogAt 无硬上限与每次插入全表扫描

任务编号: T-20261230-09
目标: 修复审查结论 A-03. server.js 的 logDenied 使用 denyLogAt Map: 60 秒窗口内每 key 一条, 表大小超过 4096 只删除已过期项, 当窗口内不断出现新 key 时 Map 无界增长; 且每次插入超限都全表扫描; key 直接拼原始 user/rel 不截断.
背景摘要: 审查结论 A-03 [P2][安全/状态无界]. server.js:1820-1832, 调用点 :1889-1890, :1913-1914 (resolvePath/resolvePathAsync 及 canAccessReal 失败).
允许修改的文件: server.js, src/rate-limit.js, test/q08methods.mjs, docs/work/T-20261230-09/.
只读范围: test/q09modules.mjs, test/pathperm.mjs, docs/current/.
明确排除的事项: 不改权限判定逻辑/日志文案; 不改其它限速表 (adminIpFails/adminUserFails 在 T08); 不新增模块文件; 不提交.
已知候选事实:
- [读码] server.js: `const denyLogAt = new Map(); const DENY_LOG_GAP_MS = 60*1000; function logDenied(user, rel){ key=String(user??'(本机)')+'\\0'+String(rel||''); now; last; <gap return; set; if(size>4096) for([k,t] of map) if(now-t>GAP) delete; log(...) }`.
- [读码] 日志行自身对 user 截 120 字符, 对 rel 截 240 字符 (cleanLogText); 限速 key 未截断.
- [读码] src/rate-limit.js 已导出 createBackoffMap, q08methods.mjs 直接 require 并测试它; q09modules.mjs 检查 rate-limit 导出/行为.
验收标准:
1. 有界与淘汰: denyLogAt 改为固定容量 (4096) 的 LRU/FIFO, 插入新 key 满容量时淘汰最旧项; 同一 key 在 60 秒窗口内只记一次日志, 超过 60 秒再次允许; 表大小硬上限 <= 4096 且无每次插入全表扫描.
2. 键截断: user 侧截断到 64 字符, rel 侧截断到 240 字符 (与日志展示上限同量级); 不在 Map 中保存任意长原始 key. 截断后同前缀 key 共享节流是允许的, 日志正文仍按原 cleanLogText 输出.
3. 实现方式: 建议在 src/rate-limit.js 新增纯工厂 (例如 createDenyLogGate({maxEntries, gapMs, now}) 返回 {shouldLog(user,rel), keyOf, size, maxEntries}), server.js 用该工厂替换 denyLogAt 块; logDenied 只负责 shouldLog 与 log. 保持 src/rate-limit.js 只依赖内置/无副作用, 不破坏 createBackoffMap 既有 API/语义.
4. 测试: 在 test/q08methods.mjs 的 rate-limit 区新增断言, 用假时钟覆盖: 同 key 窗口内不重复; 超过 gap 再次允许; 插入 maxEntries+批量新 key 后 size 恒等于 maxEntries; 最旧 key 被淘汰 (被淘汰后可再次记录), 最近使用/触达的 key 保留 (LRU 口径); 超长 user/rel 生成有限长度 key 且不会按原始长度增长; 窗口内大量新 key 不导致无界增长. 可对工厂单测; 若工厂导出被 q09modules 检查, 不影响原断言.
5. 运行 node --check server.js; node --check src/rate-limit.js; node test/q08methods.mjs; node test/q06routes.mjs; node test/pathperm.mjs; node test/q09modules.mjs; npm run check:doc; npm test. 如 pathperm 依赖日志节流的断言受影响, 记录并仅修相关断言.
检查命令: 同上.
证据要求: report.md 记改动摘要, 容量/窗口/截断口径, 测试命令真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 934f051 (W0+W1+T07)
