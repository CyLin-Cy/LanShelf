# T-20261230-25 (M-15 + M-18 + M-19) 验收结论

任务编号: T-20261230-25
验收者: lead
验收日期: 2026-12-30
基线提交: b4acd33

[PASS] 接受

## 复核依据

- [读码] src/play-owner.js owns: 规范化空值后比较, 双方空串/null -> true; 一方空一方非空 -> false; 非空相等语义不变.
- [读码] src/routes/play-status.js: 只读预读 retry:false; settled 在 wantRetry 时忽略 ro.cancelled/ro.error (不短路), 继续 admitPlay; 拒绝路径不调最终 start (旧记录保留); 通过后最终 playStatus 传 retry:wantRetry, 删除旧记录并重开.
- [读码] docs/current/ARCHITECTURE.md 第 6 节: GET /api/play/status 只读快照口径明确列出允许副作用仅 LRU touch (touchPlayCache) 与准入拒绝日志 (log), 不登记任务/不写缓存产物/不应用 retry; play-status.js 注释同步.
- [实测] 独立复跑: playservice 74/0 (M-15 4 条新断言), q06routes 1041/0 (M-18 2 条新断言 + retry 预读断言更新), playcancel 20/0, transcodecheck 144/0 (TC_PORT=8827), fwlint 1067 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 无 cid 的请求共享默认归属, 可互相取消/查看 owned 状态; 有 cid 的隔离语义不变 (M-15 取舍).
- M-19 仅文档化, 无行为变化.
- 未跑完整 --iso 全量门禁.
