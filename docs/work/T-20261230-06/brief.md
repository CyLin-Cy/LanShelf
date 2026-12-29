# T-20261230-06 (M-01 + M-02): 硬件转码器静默回落与 MKV 声道丢失

任务编号: T-20261230-06
目标: 修复审查结论 M-01 与 M-02.
- M-01: transcoder='hardware' 且硬件预检全部失败时, x264 软编档仍在 tries/queue 中被选中, 静默回落软件, 与"只用硬件"契约相反.
- M-02: mkvTracks 输出缺 channels, 单音轨 MKV 的 5.1/7.1 被 probeAudioInfo 读成 0 声道, convertPlayable 走 -ac 2 被下混.
背景摘要: 审查结论 M-01 [P1][媒体], M-02 [P1][媒体]. M-01: src/play-service.js:278-350, 408-412; M-02: src/mkv-parse.js:324-405, server.js probeAudioInfo (约 7952-8011), src/play-service.js:197,215-220.
允许修改的文件: src/play-service.js, src/mkv-parse.js, server.js, test/mkvread.mjs, test/playservice.mjs, test/channels.mjs (如需新增 MKV 断言), docs/work/T-20261230-06/.
只读范围: src/routes/*, docs/current/, test/transcodecheck.mjs.
明确排除的事项: 不改其它转码档位/缓存/准入策略; 不改 UI; 不改其它审查项; 不提交.
已知候选事实:
- [读码] play-service.js: 当 xcoder='hardware' 时未摘除 x264 档, 预检循环全部失败后无抛错, queue=tries.filter(t.tier>=from) 会选 x264.
- [读码] mkv-parse.js mkvReadTracks 会读 channels, 但 mkvTracks 的 out 与 merge 无 channels 字段.
- [读码] server.js probeAudioInfo 的 needProbe 仅比较 audioCount!==1; 单轨且 channels=0 时不问 ffprobe, 直接缓存 channels 0.
- [读码] play-service convertPlayable 在 srcCh=0 时走 -c:a aac -b:a 192k -ac 2; srcCh>2 时 -b:a 640k -ac min(srcCh,6).
- [读码] test/mkvread.mjs 的夹具 trackEntry(kind=2) 已写 Channels=6, 但 EXPECT 不含 channels.
验收标准:
1. M-01: needEncode 且 transcoder='hardware' 时, x264 档不得留在 queue/tries (或在 queue 构造前明确排除), 保证任何硬件失败都不会静默跑 libx264; 硬件预检全部失败时抛出明确错误 (提示硬件编码不可用/切换设置), 不再启动 ffmpeg 软编. auto 模式行为保持不变 (硬件预检失败可回退 x264), software 模式行为保持不变. needEncode=false (仅音频坏) 时 hardware 模式仍可做音轨转码, 不误伤.
2. M-02: mkvTracks 的 out 与 merge 增加 channels, 快路径与 8MB 回退路径均正确透传 Channels; mkvReadTracks 现有 channels 语义不变.
3. probeAudioInfo: 单音轨但 channels 读不出 (<=0) 时必须回退 ffprobe 复核, 不缓存 0 声道错误结论; 已有 channels>0 的单音轨 MKV 不再多跑 ffprobe.
4. 测试: 更新/扩展 mkvread.mjs 夹具断言 channels=6 且 EXPECT 对齐 (注意不要破坏其它字段断言); 新增 M-01 的纯服务级回归 (playservice.mjs 可用 fake runChild/hwEncoderPreflight 捕获调用参数与错误, 断言 hardware+预检全失败时抛错且 runChild 未被调用/不含 libx264; auto 模式仍回落) 与 M-02 的 play-service 参数回归 (channels=6 时 args 含 -ac 6 与 640k, 不再 -ac 2) 或 channels.mjs 的真实 MKV 5.1 断言; 至少保证能复现原 bug 的断言在修复前失败, 修复后通过.
5. 运行 node --check src/play-service.js, node --check src/mkv-parse.js, node --check server.js, node test/mkvread.mjs, node test/playservice.mjs, 相关转码/声道套件, npm run check:doc, npm test.
检查命令: node --check src/play-service.js; node --check src/mkv-parse.js; node --check server.js; node test/mkvread.mjs; node test/playservice.mjs; node test/channels.mjs (如可跑); npm run check:doc; npm test.
证据要求: report.md 记改动摘要与关键符号, 复现/断言, 测试命令与真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 3016f67
