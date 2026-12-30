# T-20261230-16 (M-08 + M-09 + M-10 + M-11): 播放失败自愈, ASS 临时文件, probeSubInfo 缓存, ownJob 保留

任务编号: T-20261230-16
目标: 修复审查结论 M-08, M-09, M-10, M-11.
- M-08: play.js 在 "matches no streams|does not contain any stream" 时清字幕/音轨探测缓存; 后台任务失败只记 error, play-status 无自愈. 需下沉到 play-service.
- M-09: subtitle-service.js assToVtt 中 assTmpPaths.add 与 writeFileSync(tmpIn) 在 try 之外, 写失败会泄漏登记/临时文件.
- M-10: server.js probeSubInfo 注释称不缓存, 但 `if(!fp){ subInfoCache.set(key,quick); return quick; }` 实际缓存了无 ffprobe 的 quick 结果.
- M-11: play.js ownJob 在 finally 无论成功/失败/取消都删除; play-service 后台路径保留记录 TTL. 阻塞路径应保留失败/取消记录并按 TTL 淘汰.
背景摘要: 审查结论 M-08..M-11 [P3][媒体]. src/play-service.js ensurePlayable/convertPlayable/playStatus; src/routes/play.js; src/subtitle-service.js assToVtt; server.js probeSubInfo; src/routes/play-status.js.
允许修改的文件: src/play-service.js, src/subtitle-service.js, src/routes/play.js, src/routes/play-cancel.js, server.js (probeSubInfo/注入), test/playservice.mjs, test/subtitleservice.mjs, test/q06routes.mjs, test/probesub.mjs (新建), test/runall.mjs, docs/work/T-20261230-16/.
只读范围: src/routes/play-status.js, docs/current/.
明确排除的事项: 不改转码档位/候选/提交窗口语义; 不改字幕转换算法; 不提交 (由 lead 验收提交).
验收标准:
1. M-08: ensurePlayable/convertPlayable 档位失败 why 或 ensurePlayable 抛出错误命中流不匹配正则时, 服务层调用 forgetSubInfo(abs,st) 与 forgetAudioInfo(abs,st) (一次转换最多一次); playStatus 命中 job.error 含流不匹配时也自愈; 一般错误不清缓存; deps 缺失安全跳过.
2. M-09: writeFileSync(tmpIn) 移入 try; 写失败时 finally 清 tmpIn/tmpOut 并从 assTmpPaths 摘除; 不调用 ffmpeg.
3. M-10: 无 ffprobe 时 probeSubInfo 直接返回 quick 不写 subInfoCache; 有 ffprobe 时重新探测并缓存; 再次命中缓存不重跑.
4. M-11: play.js 阻塞路径失败时写 jrec.error/failedAt, 取消保持 jrec.cancelled; finally 对失败/取消的自建记录按 PLAY_JOB_TTL_MS (缺省 300000) 定时删除, 成功仍立即删除; 与 playStatus 后台路径一致. 保留 M-11 后: 只读状态查询在旧键 cancelled 记录存在但另一键有活跃任务时回报活跃任务 (converting); 无 force 取消优先取消另一键活跃任务而非旧的终态记录.
5. 测试与门禁: playservice M-08 回归; subtitleservice M-09 回归; probesub (vm 切片) M-10; q06routes M-11 回归; transcodecheck/playcancel/refusecard/auditcover 回归; fwlint/doc/quick 全绿.
检查命令: node --check ...; node test/playservice.mjs; node test/subtitleservice.mjs; node test/probesub.mjs; node test/q06routes.mjs; node test/transcodecheck.mjs (TC_PORT 非 8796); node test/auditcover.mjs; node test/playcancel.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动摘要/口径/真实输出/残余风险; verdict.md 由验收者写.
基线提交: 38f1186 (T15 完成)
