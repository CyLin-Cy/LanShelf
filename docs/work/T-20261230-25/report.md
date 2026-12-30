# T-20261230-25 (M-15 + M-18 + M-19) 实施报告

任务编号: T-20261230-25
实施者: lead
完成时间: 2026-12-30
基线提交: b4acd33 (T28 完成)

## 1. 改动摘要

- M-15 src/play-owner.js `owns(recOwner, owner)`: 改为比较规范化字符串 (`String(x == null ? '' : x)`): 双方空串/null 相等 -> true (无 cid 的默认客户端归自己, 可取消/管理自己发起的任务); 一方空一方非空仍 false; 非空 owner 相等语义不变.
- M-18 src/routes/play-status.js:
  - 只读预读改为 `c.playStatus(abs, st, audioIdx, { start:false, retry:false, force, owner, kind })` -- 不再在准入判定前删除 cancelled/error 记录.
  - `settled = ro.ready || ro.converting || (!wantRetry && (ro.cancelled || ro.error))`: retry 请求下 cancelled/error 旧记录不短路, 继续走 admitPlay.
  - 准入拒绝路径直接返回拒绝卡 (未调用最终 start 调用, 旧记录保留); 准入通过后才以 `{ start:startTask, retry:wantRetry, ... }` 调最终 playStatus, 此时才删除旧记录并重开.
- M-19 docs/current/ARCHITECTURE.md 第 6 节: GET/HEAD /api/play/status 口径改为 "只读快照: 忽略 retry 的清理/重开效果, 不登记任务, 不写缓存产物, 不应用 retry; 允许的副作用仅两项: 缓存命中时 LRU touch (touchPlayCache) 与准入拒绝时日志 (log)". src/routes/play-status.js 注释同步注明.
- 测试: test/playservice.mjs 新增 M-15 owns/ownerKey 断言 4 条 (74/0); test/q06routes.mjs 更新 retry 预读断言 (retry:false) 并新增 M-18 两条: 准入拒绝时 status.length 1 且只读 retry:false 旧记录保留; 准入通过时两次调用 (预读 retry:false + 最终 retry:true/start:true) (1041/0).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check src/play-owner.js` / `src/routes/play-status.js` / `test/playservice.mjs` / `test/q06routes.mjs` | exit 0 |
| `node test/playservice.mjs` | `playservice: 74 通过 / 0 失败` |
| `node test/q06routes.mjs` | `1041 通过 / 0 失败` |
| `node test/playcancel.mjs` | `playcancel: 通过 20 条, 失败 0 条` |
| `node test/transcodecheck.mjs` (TC_PORT=8827) | `transcodecheck: 通过 144 条, 失败 0 条` |
| `node test/fwlint.mjs` | 1067 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` |

## 3. 残余风险

- retry=1 且旧记录为 cancelled/error 时, 现在会先走 admitPlay; 准入通过后的最终 playStatus 才删除旧记录 (与原来"先删再看准入"相比, 记录保留到通过, 符合 M-18 要求). 拒绝卡返回时 ro 的字段未并入 (与旧 refused 卡字段一致).
- M-15 双方空串放行意味着所有无 cid 的请求共享默认归属 (可互相取消/查看 owned 状态); 这是"无 cid 也能取消自己任务"的必要取舍, 有 cid 的隔离语义不变.
- M-19 仅文档化, 无行为变化; 回归以 q06/q08/selftest/transcodecheck 既有断言为准.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上述全部命令输出.
- [读码]: play-owner.js owns; play-status.js 预读/settled/最终调用; ARCHITECTURE 第 6 节原文与改写.
- [推断]: 残余风险中的默认归属共享影响面.
