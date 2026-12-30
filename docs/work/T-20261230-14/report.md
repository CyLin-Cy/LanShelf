# T-20261230-14 (M-03 + M-04) 实施报告

任务编号: T-20261230-14
实施者: w1-fix14 实现主体, lead 补完 M-04 回归与 reset 清理后验收 (子代理因 API 配额中断, 已核对落盘产物)
完成时间: 2026-12-30
基线提交: 90e5646

## 1. 改动摘要

- M-03 src/encoder-probe.js: x264Probe 缓存项改为 `{ has, exp }`; 成功 (has=true) 的 exp=0 长期缓存; 失败/异常 (含 execFileSync 抛错/超时) 的负结果只缓存 `negTtlMs` (默认 120000 ms, 可注入 `negTtlMs`/`now` 便于测试; negTtlMs<=0 时不缓存负结果). 过期后自动重探; `reset()` 仍清空全部; 键仍为 `${ff}|${enc}`.
- M-03 server.js: 新增 `HW_PROBE_NEG_TTL_MS = 120000` 与 `hwProbeNegUntil` (Map: key -> 过期时刻). `hwEncoderPreflight` 命中 `hwProbe=true` 直接返回; 命中 false 且未过期返回 false; 过期则清掉旧条目重新预检. 预检成功写 true 并删过期项; 失败写 false 并记 `Date.now()+HW_PROBE_NEG_TTL_MS`. `resetFfmpeg` 同时清 `hwProbe` 与 `hwProbeNegUntil`. 键 `hwProbeKey` 与 M-01 语义未变 (hardware 预检全失败仍抛错不回落 x264).
- M-04 src/thumb-service.js: 抽出 `metaCacheSet(out, rec)` 统一有界写 (FIFO 淘汰到 `META_CACHE_MAX`, 缺省/无效后回退 4000; 注入的 metaCache 不可用时用服务自有 Map); `writeCacheMeta` 与 `readCacheEngine` 的 .meta 文件回填都走 `metaCacheSet`, 不再无界增长.
- 测试: test/dpcheck.mjs 新增 encoder-probe 负 TTL 14 条断言 (编码器-5..17) 与 hwEncoderPreflight 负 TTL 切片测试 7 条 (硬预检-0..6); test/thumbservice.mjs 新增 M-04 断言 10 条 (writeCacheMeta 有界/淘汰最旧, 重启后 readCacheEngine 回填有界, 无效上限回落默认).

## 2. 口径

| 项 | 口径 |
| --- | --- |
| encoder-probe 成功缓存 | exp=0, 长期有效直到 reset() |
| encoder-probe 负缓存 | has=false 或 execFileSync 抛错/超时: exp=now()+negTtlMs (默认 120000 ms) |
| hwEncoderPreflight 成功 | hwProbe true, 长期有效直到 hwProbe.clear()/resetFfmpeg |
| hwEncoderPreflight 失败 | hwProbe false + hwProbeNegUntil=now+120000 ms; 过期后删除旧条目重新预检 |
| metaCache | 每次写入 (生成写 .meta 或命中回填) 后容量 <= META_CACHE_MAX (无效回落 4000), FIFO 淘汰最旧 |

## 3. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check src/encoder-probe.js` / `src/thumb-service.js` / `server.js` / `test/thumbservice.mjs` | exit 0 |
| `node test/dpcheck.mjs` | `dpcheck:通过 130 条,失败 0 条` (含编码器-5..17 与硬预检-0..6) |
| `node test/thumbservice.mjs` | `thumbservice: 57 通过 / 0 失败` (含 M-04 10 条) |
| `node test/playservice.mjs` | `playservice: 64 通过 / 0 失败` |
| `node test/transcodecheck.mjs` (TC_PORT=8821) | `transcodecheck: 通过 144 条, 失败 0 条` |
| `node test/channels.mjs` | `12 通过 / 0 失败` |
| `node test/fwlint.mjs` | 1043 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` |

## 4. 残余风险

- `src/routes/playcfg.js` 的 probe/transcoder 动作直接调用 `c.hwProbe.clear()`, 不会清 `hwProbeNegUntil`; 但 hwProbe 条目已删, 下次预检走未命中路径重新探测, 旧 negUntil 条目被覆盖, 仅内存上保留少量过期键 (键空间 = 编码器|格式|像素格式|分辨率档, 有界). 如需彻底清理可在 playcfg 注入 clear 包装 (未改, 不在允许文件范围).
- hwProbe 仍存布尔给 `ffmpegEncoderStatus().hardware[].probed` 展示; 过期条目会在下次预检前仍显示上次的 false, 属展示层小滞后.
- 硬预检切片测试使用 new Function 加载源码区间与 Map 桩, 与真实 server 接线之间由 playservice/transcodecheck/channels 端到端回归覆盖.
- 未跑完整 --iso 全量门禁.

## 5. 证据强度

- [实测]: 上述全部命令输出 (dpcheck 130/0, thumbservice 57/0, playservice 64/0, transcodecheck 144/0, channels 12/0, doc 6/6, quick 10/10).
- [读码]: encoder-probe.js / thumb-service.js / server.js diff; resetFfmpeg 清 hwProbeNegUntil.
- [推断]: 残余风险中的 playcfg 旧 negUntil 键内存影响.
