# T-20261230-14 (M-03 + M-04) 验收结论

任务编号: T-20261230-14
验收者: lead
验收日期: 2026-12-30
基线提交: 90e5646

[PASS] 接受

## 复核依据

- [读码] src/encoder-probe.js: 成功结果 exp=0 长期缓存; 失败/超时/异常负结果 exp=now()+negTtlMs (默认 120000 ms, 可注入 now/negTtlMs), 过期后重探; reset() 清空.
- [读码] server.js hwEncoderPreflight: hwProbe=true 直接命中; false 且未过期返回 false; 过期删旧条目重探; 成功写 true 并删 negUntil; 失败写 false 并记 now+120000 ms; resetFfmpeg 清 hwProbe 与 hwProbeNegUntil; M-01 语义保持.
- [读码] src/thumb-service.js: metaCacheSet 统一有界写 (FIFO 淘汰到 META_CACHE_MAX, 无效回落 4000); writeCacheMeta 与 readCacheEngine 回填均走它.
- [实测] 独立复跑 node test/dpcheck.mjs 130/0 (含编码器-5..17 负 TTL 断言与硬预检-0..6 切片测试), node test/thumbservice.mjs 57/0 (含 lead 补写的 M-04 10 条断言), node test/playservice.mjs 64/0, node test/transcodecheck.mjs 144/0 (TC_PORT=8821), node test/channels.mjs 12/0, node test/fwlint.mjs 零全角, node test/runall.mjs --only=doc 6/6, npm test quick 10/10.
- 说明: 子代理 w1-fix14 因 API 429 中断前已落盘 encoder-probe/thumb-service/server/dpcheck 改动; lead 复核 diff, 补齐 thumbservice M-04 测试与 resetFfmpeg 清理 hwProbeNegUntil 后完成验收.

## 附注 (不阻塞接受)

- src/routes/playcfg.js 的 probe/transcoder 调 c.hwProbe.clear() 不清 hwProbeNegUntil; 键空间有界且下次预检覆盖, 仅少量过期键留在内存.
- ffmpegEncoderStatus 的 hardware[].probed 展示在负缓存过期后, 下次预检前可能仍显示旧 false, 属展示层滞后.
- 未跑完整 --iso 全量门禁.
