# T-20261230-24 (M-12 + M-13 + M-14 + M-16 + M-17) 实施报告

任务编号: T-20261230-24
实施者: lead
完成时间: 2026-12-30
基线提交: 53322cc (T23 完成)

## 1. 改动摘要

- M-12 src/cache-policy.js:
  - planTrim: 用 `unlimited = !Number.isFinite(limit) || limit <= 0` 替代原提前 return; 仍扫描桶求 total, 不限时返回 `{ ...empty, total, limit: null }`. 拒绝卡的 total 不再恒为 0.
  - effectiveCapLimit(freeOverride): 显式传 undefined 时归为 null, 按未传参读取实时可用空间, 不再算出 NaN.
- M-13 server.js + src/thumb-service.js:
  - sweepCacheTmps 的 subs 匹配增加 `|| /\.(vtt|json)\.tmp$/i.test(n)`.
  - clearCache 的 subs 分支遇到 `.vtt.tmp`/`.json.tmp` 直接删除并 continue (不计入 removed).
  - thumb-service cacheStat 增加 subTmpFiles/subTmpBytes 并随返回值导出.
- M-14 src/routes/thumb.js: 负缓存键改为 `${abs}|${size}|${kind}|${srcStamp}` (srcStamp = size|mtimeMs, stat 失败为 nostat), 视频再拼 videoSecond; 源文件替换/修复后旧失败记录不再命中.
- M-16 server.js: PLAY_CONCURRENCY 用 IIFE 夹取: `!Number.isFinite(n) || n < 1 -> 1`, 否则 `Math.min(16, Math.floor(n))`; 新增 PLAY_CONCURRENCY_MAX = 16.
- M-17 src/mkv-parse.js mkvFindTracks: 声明长度越界时 `end = Math.min(declaredEnd, buf.length)` 截断遍历; 子元素 cstart >= end 提前 break, csize 用 min(csz, end-cstart); 非 Segment 顶层元素越界仍返回 null; 空负载 end <= start 返回 null.
- 测试:
  - test/cachepolicy.mjs: unlimited 空计划断言更新为 total=10MB/limit null; 缺省不限断言 total=1MB; 新增 effectiveCapLimit(undefined) 不产生 NaN 断言 (130/0).
  - test/q06routes.mjs: mkThumb 增加 fsp.stat 桩与 STAMP, 负缓存键断言同步; 末尾新增 M-16 与 M-13 源码断言 (1074/0).
  - test/thumbservice.mjs 59/0, test/cachecheck.mjs 100/0, test/capcheck.mjs 123/0, test/channels.mjs 12/0, test/mkvread.mjs 30/0, test/mkvfuzz.mjs 12/0, test/trimplan.mjs 71/0, test/playservice.mjs 74/0 均通过.
  - 修复 server.js 注释中一处全角顿号 (fwlint/commentlint 门禁).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` server.js / src/cache-policy.js / src/routes/thumb.js / src/mkv-parse.js / src/thumb-service.js / 修改测试 | exit 0 |
| `node test/cachepolicy.mjs` | 130 通过 / 0 失败 |
| `node test/trimplan.mjs` | 71 通过 / 0 失败 |
| `node test/q06routes.mjs` | 1074 通过 / 0 失败 |
| `node test/thumbservice.mjs` | 59 通过 / 0 失败 |
| `node test/cachecheck.mjs` | 100 通过 / 0 失败 |
| `node test/capcheck.mjs` | 123 通过 / 0 失败 |
| `node test/mkvread.mjs` | 30 通过 / 0 失败 |
| `node test/mkvfuzz.mjs` | 12 通过 / 0 失败 |
| `node test/channels.mjs` | 12 通过 / 0 失败 |
| `node test/playservice.mjs` | 74 通过 / 0 失败 |
| `node test/admsec.mjs` | 287 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1092 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 |
| `npm test` (quick) | 10/10 通过 |

## 3. 残余风险

- M-12: 不限模式下 planTrim 现在也会遍历播放缓存目录计算 total, 比原先早退多一次目录扫描; 仅在磁盘不足拒绝路径上发生, 可接受.
- M-13: clearCache 删除 subs .tmp 时不计入 removed/freed 统计 (与既有的 .mock 清理口径一致); 设置页占用数字来自 cacheStat 的 subTmpFiles 新字段, 前端未接入该字段展示.
- M-14: 负缓存键每次请求多一次 fsp.stat (源文件大小/mtime); stat 失败回落 nostat 键, 与旧行为近似.
- M-16: 上限 16 为硬编码; 极大并发下每个槽位仍受 PLAY_QUEUE_MAX 与准入控制.
- M-17: 截断遍历对损坏声明的文件可能解析出部分轨道 (与旧字节扫描兜底同向), mkvfuzz 已覆盖不抛异常与形状合法.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上表全部命令输出; git diff 审阅.
- [读码]: cache-policy.js planTrim/effectiveCapLimit; server.js PLAY_CONCURRENCY/sweepCacheTmps/clearCache; thumb.js failKey; mkv-parse.js mkvFindTracks.
- [推断]: 残余风险中的不限模式多一次目录扫描与前端未展示 subTmp 字段.
