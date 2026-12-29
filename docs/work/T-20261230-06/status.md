任务编号: T-20261230-06
当前状态: passed
当前负责人: w1-fix06
已完成的交付:
- src/play-service.js: hardware 模式 needEncode 时移除 x264 档, 预检全失败在 runChild 前抛明确错误, 运行时失败不回落; auto/software/仅音频转码行为保持.
- src/mkv-parse.js: mkvTracks out/merge 透传 channels, 快路径与 8MB 回退路径一致.
- server.js: probeAudioInfo 单音轨 channels<=0 回退 ffprobe 且失败不缓存; hwEncoderPreflight 日志措辞修正.
- test/playservice.mjs, test/mkvread.mjs, test/channels.mjs: M-01/M-02 回归与 5.1 MKV 夹具.
- report.md, verdict.md: 已落盘.
未解决事项:
- channels>0 不多跑 ffprobe 未做调用计数断言.
- docs/current 架构与冲突台账同步留给 T29.
下一步: lead 验收 [PASS], 随 W0+W1 收尾批次提交.
最后更新时间: 2026-12-30
