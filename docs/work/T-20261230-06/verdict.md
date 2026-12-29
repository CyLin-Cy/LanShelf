# T-20261230-06 (M-01 + M-02) 验收结论

任务编号: T-20261230-06
验收者: lead
验收日期: 2026-12-30
基线提交: 3016f67 (开工时 HEAD ed643e5)

[PASS] 接受

## 复核依据

- [读码] src/play-service.js convertPlayable: needEncode 且 xcoder='hardware' 时 x264 档在预检前移除 (条件 !hasX264 || (needEncode && hardware)); 新增 hwPicked 记录预检成功编码器; 预检全失败时在 queue 构造与 runChild 前抛明确错误; 运行时硬件档失败保留原抛错/continue 路径, 因 queue 无 x264 不会回落软编; auto 预检失败仍回退 x264, software 行为不变; needEncode=false 时 hardware 仍可做音轨转码.
- [读码] src/mkv-parse.js mkvTracks: out 与 merge 增加 channels (取第一个非 0), 快路径与 8MB 回退路径共享 merge; mkvReadTracks 现有 channels 语义不变.
- [读码] server.js probeAudioInfo: needProbe 追加 box.audioCount===1 && !(box.channels>0); 单音轨无色声道时回退 ffprobe, ffprobe 失败 terminal 保持 false 不缓存 0 声道; 已有 channels>0 单音轨 MKV 不再多跑 ffprobe. hwEncoderPreflight 失败日志措辞同步修正.
- [实测] 独立复跑: node --check 三个源文件 exit 0; mkvread 30/0; playservice 64/0; channels 12/0 (aac-51.mkv 服务端 channels 6 == ffprobe 6); dpcheck 110/0; mkvfuzz 12/0; mkvseek 35/0; transcodecheck 144/0 (TC_PORT=8816).
- [实测] 实施者记录修复前 playservice 61/3 与 mkvread 17/13, 复现 M-01 (hardware 预检全失败仍调用 libx264) 与 M-02 (channels 缺失); 修复后对应断言全绿.
- [实测] npm test quick 10/10, npm run check:doc 6/6 (在 T07 brief 标点清理后由 lead 复跑).

## 附注 (不阻塞接受)

- 默认 transcodecheck 端口 8796 与并发套件 (synclive 同用 8796) 发生端口冲突时曾出现 404 假失败; 使用独立 TC_PORT=8816 复跑 144/0, 确认非产品回归. 后续并行跑测试需注意固定端口冲突.
- "channels>0 单音轨 MKV 不再多跑 ffprobe" 为 [读码] 条件 + 端到端 channels=6 [实测], 未做 ffprobe 调用计数断言.
- hardware 运行时硬件失败若 stderr 不匹配既有硬编错误正则, 走通用失败收尾, 因 queue 无 x264 仍不会回落软件.
- docs/current/ARCHITECTURE.md 与 CONFLICTS.md 未同步, 留给 T-20261230-29 文档收尾.
