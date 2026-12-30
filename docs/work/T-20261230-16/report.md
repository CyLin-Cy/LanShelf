# T-20261230-16 (M-08 + M-09 + M-10 + M-11) 实施报告

任务编号: T-20261230-16
实施者: lead (原计划子代理派发, 因 API 429 配额改为 lead 直接实施)
完成时间: 2026-12-30
基线提交: 38f1186 (T15 完成)

## 1. 改动摘要

- M-08 (自愈下沉到 play-service):
  - src/play-service.js deps 新增 forgetSubInfo / forgetAudioInfo (server.js getPlaySvc 注入两者).
  - 新增 `STALE_PROBE_ERR_RE = /matches no streams|does not contain any stream/i` 与 `healStaleProbes(abs, st, msg)` (匹配则调用两个 forget, 依赖缺失安全跳过, 返回是否命中); 并在 service 返回对象导出 healStaleProbes 便于测试.
  - convertPlayable 档位失败处: 计算 why 后若命中流不匹配正则则 heal 一次 (`staleHealed` 标记保证一次转换最多一次).
  - ensurePlayable 任务体 catch: 任何向上抛出的错误命中正则时也 heal (幂等, 覆盖非档位来源消息).
  - playStatus: 命中 job.error 负缓存分支时调用 healStaleProbes (幂等); 后台任务失败处理也显式调用 healStaleProbes.
  - src/routes/play.js 原有 forget 调用保留 (幂等, 双保险).
- M-09 src/subtitle-service.js assToVtt: `fs.writeFileSync(tmpIn, text, 'utf8')` 移入 try 内; 失败时 finally 清理 tmpIn/tmpOut 并从 assTmpPaths 摘除, 不调用 ffmpeg.
- M-10 server.js probeSubInfo: 删除无 ffprobe 分支的 `subInfoCache.set(key, quick)`, 改为 `if (!fp) return quick;`; 有 ffprobe 时照旧探测并缓存.
- M-11 src/routes/play.js:
  - catch: 非取消且尚未有 error 时写 `jrec.error = msg || '转封装失败'` 与 `jrec.failedAt = Date.now()` (取消优先: cancelPlayJob 先置 jrec.cancelled).
  - finally: ownJob 且记录匹配时, 若 `jrec.error || jrec.cancelled` 则保留并 setTimeout(PLAY_JOB_TTL_MS 或缺省 300000) 到期删除 (unref); 成功/无终态仍立刻删除.
  - server.js mainRouteTable 上下文注入 PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS.
  - 保留 M-11 记录后的跨键一致性 (transcodecheck 回归暴露并修复):
    1) src/play-service.js playStatus cancelled 分支: 只读查询 (!mayStart) 时若另一键 (force/普通) 有活跃任务 (!cancelled/!error), 返回该活跃任务的 converting 状态, 不被旧取消记录遮蔽 (无其它活跃任务时仍返回 cancelled).
    2) src/routes/play-cancel.js: findPlayJob 命中的记录若已是终态 (cancelled/error, 阻塞路径按 TTL 保留) 而另一键有活跃任务, 改用活跃任务记录与 taskKey 取消 (不重复取消旧记录, 不放跑真正在跑的任务).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `src/play-service.js` / `src/subtitle-service.js` / `src/routes/play.js` / `src/routes/play-cancel.js` / 测试文件 | exit 0 |
| `node test/playservice.mjs` | `playservice: 70 通过 / 0 失败` (新增 M-08 6 条: ensurePlayable 两档失败各清一次, does not contain any stream 同样清, 一般错误不清, playStatus 读旧错误记录自愈, healStaleProbes 仅匹配返回 true) |
| `node test/subtitleservice.mjs` | `subtitleservice: 78 通过 / 0 失败` (新增 M-09 4 条: 写 tmpIn 失败抛错, 不调 ffmpeg, assTmpPaths 清空, 无 .in.ass/.part 残留) |
| `node test/probesub.mjs` | `probesub: 7 通过 / 0 失败` (无 ffprobe quick 不缓存; 恢复 ffprobe 后探测得 language/title 并缓存; 命中缓存不重跑; subCount=0 快退) |
| `node test/runall.mjs --only=probesub` | 1/1 通过 |
| `node test/q06routes.mjs` | `1039 通过 / 0 失败` (新增 M-11 2 条: 失败记录保留含 error/failedAt; 取消记录保留 cancelled 且不写 error) |
| `node test/transcodecheck.mjs` (TC_PORT=8826) | `transcodecheck: 通过 144 条, 失败 0 条` |
| `node test/playcancel.mjs` | `playcancel: 通过 20 条, 失败 0 条` |
| `node test/refusecard.mjs` | `88 通过 / 0 失败` |
| `node test/auditcover.mjs` | `25 通过 / 0 失败` |
| `node test/fwlint.mjs` | 1051 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` |

过程记录: 首次 transcodecheck 因 M-11 保留阻塞路径的取消记录, 导致第 15 节对 slow2.mkv 的跨键查询/取消命中旧终态记录, 2 条失败; 按上述跨键一致性修复后复跑 144/0.

## 3. 残余风险

- M-08 自愈只在错误消息命中两段固定正则时触发; 若 ffmpeg 输出本地化/改写措辞, 需补充正则.
- convertPlayable 档位失败后仍继续尝试后续档位 (原行为); 自愈本身不会中断当前尝试, 只清缓存供后续档位/下次请求重新探测.
- M-11 保留的失败/取消记录占用 playJobs 到 TTL (默认 5 分钟); 期间同键新的 /api/play 非 retry 可能按 cancelled/负缓存语义被挡住 (与后台路径一致, 属预期).
- 跨键取消/只读状态在存在终态旧记录与另一键活跃任务时优先活跃任务; 若两键都活跃属异常状态 (未定义优先级).
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上述全部命令与输出; 初次 transcodecheck 失败与修复后 144/0 对照.
- [读码]: play-service.js healStaleProbes/convertPlayable/ensurePlayable/playStatus 改动; play.js catch/finally; subtitle-service assToVtt; server.js probeSubInfo; play-cancel 跨键回落.
- [推断]: 残余风险中的正则覆盖面与 TTL 期间行为.
