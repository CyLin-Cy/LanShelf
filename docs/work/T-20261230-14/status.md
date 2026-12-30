任务编号: T-20261230-14
当前状态: passed
当前负责人: w1-fix14 / lead 补完验收
已完成的交付:
- src/encoder-probe.js: 负结果短 TTL (默认 120s, 可注入), 成功长期缓存, reset 清空.
- server.js: hwProbeNegUntil + HW_PROBE_NEG_TTL_MS=120000, hwEncoderPreflight 负缓存过期重探, resetFfmpeg 清理两表.
- src/thumb-service.js: metaCacheSet 统一有界写, writeCacheMeta/readCacheEngine 共用.
- test/dpcheck.mjs: 编码器负 TTL 14 条 + 硬预检 TTL 7 条.
- test/thumbservice.mjs: M-04 有界淘汰/回填 10 条.
- report.md, verdict.md: 已落盘.
未解决事项:
- playcfg probe 清 hwProbe 不带 negUntil 清理 (键空间有界, 仅内存少量过期项).
- ffmpegEncoderStatus probed 展示在过期后下次预检前有滞后.
下一步: lead 验收 [PASS], 提交后派发 T15.
最后更新时间: 2026-12-30
