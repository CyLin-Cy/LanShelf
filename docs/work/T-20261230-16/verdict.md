# T-20261230-16 (M-08 + M-09 + M-10 + M-11) 验收结论

任务编号: T-20261230-16
验收者: lead
验收日期: 2026-12-30
基线提交: 38f1186

[PASS] 接受

## 复核依据

- [读码] src/play-service.js: STALE_PROBE_ERR_RE + healStaleProbes (匹配则调 forgetSubInfo/forgetAudioInfo, 依赖缺失跳过); convertPlayable 档位失败 why 命中一次自愈; ensurePlayable catch 兜底; playStatus job.error 分支与后台失败处理也调用; server.js getPlaySvc 注入两 forget.
- [读码] src/subtitle-service.js: assToVtt writeFileSync(tmpIn) 移入 try, finally 清两临时文件与 assTmpPaths.
- [读码] server.js probeSubInfo: 无 ffprobe 直接返回 quick 不写 subInfoCache; 有 ffprobe 时探测并缓存.
- [读码] src/routes/play.js: catch 写 jrec.error/failedAt (不覆盖 cancelled); finally 对 error/cancelled 的自建记录按 PLAY_JOB_TTL_MS 定时删除, 成功立即删除. server.js 注入 PLAY_JOB_TTL_MS/PLAY_ERR_TTL_MS.
- [读码] 跨键一致性: playStatus cancelled 分支在只读查询且另一键有活跃任务时回报活跃任务 converting; play-cancel 在命中终态记录而另一键有活跃任务时改取消活跃任务.
- [实测] 独立复跑: playservice 70/0 (M-08 6 条), subtitleservice 78/0 (M-09 4 条), probesub 7/0 + runall --only=probesub 1/1, q06routes 1039/0 (M-11 2 条), transcodecheck 144/0 (TC_PORT=8826), playcancel 20/0, refusecard 88/0, auditcover 25/0, fwlint 零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- M-08 依赖两段英文错误正则; 若 ffmpeg 措辞变化需补充.
- 自愈不中断当前档位循环, 仅清缓存供后续档位/下次请求重探.
- M-11 保留的失败/取消记录占用 playJobs 到 TTL (默认 5 分钟), 期间同键非 retry 请求按 cancelled/负缓存语义处理 (与后台路径一致).
- 跨键查询/取消优先活跃任务; 两键同时活跃属异常, 未定义优先级.
- 未跑完整 --iso 全量门禁.
