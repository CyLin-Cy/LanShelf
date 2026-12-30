# T-20261230-14 (M-03 + M-04): 编码器负缓存永久生效与 metaCache 无界回填

任务编号: T-20261230-14
目标: 修复审查结论 M-03 与 M-04.
- M-03: ffmpeg 编码器探测 (src/encoder-probe.js ffmpegEncoderAvailable) 在 execFileSync 超时/异常时也写 x264Probe.set(key,false) 永久缓存; server.js hwEncoderPreflight 失败同样永久写 hwProbe.set(key,false), 只有 resetFfmpeg 清; 之后换好 ffmpeg/驱动或临时故障恢复后仍一直报不可用.
- M-04: src/thumb-service.js readCacheEngine 命中 .meta 文件后直接 metaCache.set(out, rec), 不走上限淘汰 (writeCacheMeta 有 if(size>META_CACHE_MAX) delete 最旧); metaCache 可无界增长 (上限 4000 由 server.js 传入).
背景摘要: 审查结论 M-03 [P2][媒体], M-04 [P2][媒体]. src/encoder-probe.js (29 行), server.js hwEncoderPreflight (约 1240-1260), hwProbeKey (1182), resetFfmpeg (1267-1276), thumb-service.js writeCacheMeta/readCacheEngine (约 52-73), metaCache/META_CACHE_MAX 注入 (test/thumbservice.mjs:58).
允许修改的文件: src/encoder-probe.js, src/thumb-service.js, server.js (仅 hwEncoderPreflight 负缓存 TTL/异常不缓存与相关注释/常量), test/dpcheck.mjs, test/thumbservice.mjs, test/playservice.mjs (如需), docs/work/T-20261230-14/.
只读范围: src/play-service.js, test/q06routes.mjs, test/transcodecheck.mjs, docs/current/.
明确排除的事项: 不改转码档位/硬件检测成功路径语义; 不改 thumb-service 其它缓存统计/清理; 不提交.
已知候选事实:
- [读码] encoder-probe.js: x264Probe Map key=`${ff}|${enc}`; `try { execFileSync(...); has = lines.some(...) } catch (_) { has = false; } x264Probe.set(key, has); return has;` 无 TTL, 异常永久 false; reset() clear.
- [读码] server.js hwEncoderPreflight: `if (hwProbe.has(key)) return hwProbe.get(key);` 成功后 set true, catch 后 set false; hwProbe 只在 resetFfmpeg 清.
- [读码] thumb-service.js writeCacheMeta: `metaCache.set(out, rec); if (metaCache.size > META_CACHE_MAX) metaCache.delete(metaCache.keys().next().value);` readCacheEngine 文件命中分支: `metaCache.set(out, rec);` 无淘汰.
- [读码] test/dpcheck.mjs 305-370 用 createEncoderProbe 注入 fake execFileSync 测试缓存与 reset; test/thumbservice.mjs makeDeps 注入 metaCache:new Map(), META_CACHE_MAX:4000.
验收标准:
1. M-03 encoder-probe: 成功结果可缓存 (无 TTL 或长缓存保持); 失败/异常 (execFileSync 抛错/超时) 的负结果不得永久缓存: 负缓存设短 TTL (例如 NEG_TTL_MS 默认 30s, 可注入 opts.negTtlMs 便于假时钟测试; 或直接用时间戳记录) 或异常不缓存; 超时/错误后能重探恢复; reset() 仍清空全部; 键与返回值语义不变. 成功判定为 false (命令成功但未列该编码器, 可能 ffmpeg 确实不带) 也建议短 TTL 负缓存, 避免永久误判.
2. M-03 hwEncoderPreflight: 预检失败同样为负缓存加短 TTL (默认例如 5 分钟? 见原注释"十分钟内不重试"; 要短 TTL, 建议 60s-5min 内可重探; 在报告中明确) 或异常不缓存; 成功 true 继续缓存; 键 hwProbeKey 不变; resetFfmpeg/hwProbe.clear 仍立即清空; 预检失败时不得把永久 false 留在 hwProbe (带过期时间即可). 保持 M-01 语义不变: hardware 模式下预检全失败仍抛错不回落 x264; auto 可回落; 使用过期条目时要重新探测.
3. M-04 thumb-service readCacheEngine: .meta 命中回填 metaCache 时走统一的有上限写函数 (例如把 writeCacheMeta 的 set+evict 抽成 metaCacheSet(out, rec) 或让 readCacheEngine 复用), metaCache.size 不超过 META_CACHE_MAX; writeCacheMeta 行为 (异步写 .meta 失败忽略, 时间戳 at) 保持; readCacheEngine 返回 engine/attempted/fallback 逻辑不变. 若 metaCache 未注入或 META_CACHE_MAX 无效, 保持合理默认/不抛.
4. 测试:
   - test/dpcheck.mjs (或同文件 305-370 附近): 用假时钟/注入 negTtlMs 覆盖 encoder-probe: 首次失败后立即再调是否命中负缓存 (按实现), 等 TTL 过后重建/重探 (fake execFileSync 改为成功, 断言返回 true); 成功结果缓存; execFileSync 抛错/超时 (模拟 throw timeout) 能恢复; reset() 清空后重探.
   - test/thumbservice.mjs: 构造 META_CACHE_MAX 小值 (如 2) 与多个 .meta 文件, 调 readCacheEngine 回填超过上限次, 断言 metaCache.size <= 上限且最旧被淘汰; writeCacheMeta 同; 原有 cacheStat/meta 断言保持.
   - 如需, 在 test/playservice.mjs 或 dpcheck 补 hwEncoderPreflight 的 TTL 行为单测 (可用源码切片或经 play-service deps; 若切片复杂, 至少在 dpcheck 用 sliceFn 加载 hwEncoderPreflight 与注入 runChild/log 桩, 断言失败后 TTL 内不重跑, 过期后重跑, 成功缓存, 失败不永久).
5. 运行 node --check src/encoder-probe.js; node --check src/thumb-service.js; node --check server.js; node test/dpcheck.mjs; node test/thumbservice.mjs; node test/playservice.mjs; node test/transcodecheck.mjs (可用 TC_PORT 换端口避免冲突); node test/channels.mjs (如可行); npm run check:doc; npm test. 报告/测试 ASCII 标点.
检查命令: 同上.
证据要求: report.md 记改动摘要, TTL/淘汰口径, 复现与断言, 测试真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 2854d8f (T11 完成; 需等 T13 提交后再派发, 避免 server.js 写冲突)
