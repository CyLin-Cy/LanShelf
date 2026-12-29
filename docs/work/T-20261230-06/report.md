# T-20261230-06 员工报告 (M-01 + M-02)

任务编号: T-20261230-06
当前状态: review
基线: 3016f67 (任务包记录); 本次开工时 HEAD ed643e5, 未提交.
允许修改范围: src/play-service.js, src/mkv-parse.js, server.js, test/mkvread.mjs, test/playservice.mjs, test/channels.mjs, docs/work/T-20261230-06/report.md, status.md.

## 1. 改动摘要

### M-01 硬件转码器静默回落 (src/play-service.js convertPlayable)

- x264 档移除条件改为 `!hasX264 || (needEncode && xcoder === 'hardware')`: hardware 模式且 needEncode 为真时, x264 档在硬件预检之前即从 tries 移除, 因此 queue = tries.filter(t => t.tier >= from) 不含 x264.
- 新增局部变量 `hwPicked`: 硬件预检循环中某个编码器通过时记录该编码器.
- 预检循环之后, queue 构造与 runChild 之前新增判断: `needEncode && xcoder === 'hardware' && !hwPicked` 时写日志并抛错 `这台机器上的硬件编码(...)预检全部失败,而转码器档位被设成了只用硬件.请在设置页的"视频播放"里改回"自动"或"软件".` 该路径不调用 runChild, 不启动转码 ffmpeg.
- 运行时硬件档失败: 原有 `if (t.hardware && ...) { if (xcoder === 'hardware') throw ...; continue; }` 保留; 因 queue 已不含 x264, 即使 continue 也不会回落到 libx264.
- auto 模式: xcoder !== 'hardware' 时 x264 保留, 预检全失败走原 x264 档; 运行时硬编失败仍 `continue` 回退 x264. software 模式原逻辑未改.
- needEncode=false (仅音频需要转码): 不移除 x264 档, 也不插入硬件档; from 为 0 或 1, queue 只含 tier 0/1, hardware 档位下仍可完成音轨转码.
- hvc1 tag fallback: 仅对带 `hvc1: true` 的 tier 0/1 在同档插入重试副本; 硬件档未设置 hvc1, 且 queue 过滤按 tier 值而非下标, 与 x264 移除和硬件档插入位置不冲突. dpcheck "缺x264-*" 源码钉子断言 110/0 通过.
- server.js hwEncoderPreflight 失败日志由 `硬编预检失败(x),这部片回落软件编码:` 改为 `硬编预检失败(x):`, 避免 hardware 模式预检失败时日志与实际行为(不回落)矛盾.

### M-02 MKV 声道丢失

- src/mkv-parse.js mkvTracks: `out` 增加 `channels: 0` (位于 height 之后); `merge` 增加 `if (!out.channels && got.channels) out.channels = got.channels;`; 快路径与 8MB 回退路径共用 merge, 两条路径均透传 mkvReadTracks 已读出的 Channels. 旧注释 "旧路径从来不输出 channels 字段" 更新为 "channels 取第一个非 0, 字幕编码去重".
- server.js probeAudioInfo: `needProbe` 追加 `|| (box.audioCount === 1 && !(box.channels > 0))`. 单音轨但 channels 读不出 (<=0) 时走 ffprobe 复核; ffprobe 失败时 terminal 保持 false, 不写入 audioInfoCache, 不缓存 channels 0 结论; ffprobe 成功后以 ffprobe 结果为准并缓存. 已有 channels>0 的单音轨 MKV (audioCount===1 且 channels>0) 不触发 ffprobe. mp4/TS/无音轨/ffprobe 失败路径的其它分支保持原样.
- test/mkvread.mjs: EXPECT 增加 channels=6; 新增 fast-1b 与 fallback-{none,end,bad}-3 的 channels=6 断言; audio-only-1 增加 channels===6 断言. 夹具 trackEntry(kind=2) 原已写 Channels=6.
- test/playservice.mjs: makeDeps 的 taskRegistry 补 beginPlayCommit/endPlayCommit 桩; 新增 convHarness 纯服务级夹具 (fake runChild 捕获 args 与调用次数, fake hwEncoderPreflight, fake ffmpegEncoderAvailable, 真实 fsp 在临时目录写产物). 新增 M-01a..f 与 M-02a..d 断言.
- test/channels.mjs: 夹具新增 aac-51.mkv (ffmpeg -f matroska 生成, 单音轨 5.1 AAC), 断言 /api/play/plan 的 channels 与 ffprobe 均为 6 且不为 0; 原有 4 个 MP4 夹具不变.

## 2. 复现与断言

修复前 (仅加入回归断言, 未改源码) [实测]:

- `node test/playservice.mjs`: `playservice: 61 通过 / 3 失败`
  - `XX M-01a hardware + 预检全失败: 抛明确错误 (硬件不可用/只用硬件) -> null`
  - `XX M-01a 预检全失败不启动 ffmpeg (runChild 0 次) -> 1`
  - `XX M-01a 无 libx264 调用`
  - 即 hardware 模式预检全失败仍调用了一次 libx264, 复现 M-01.
- `node test/mkvread.mjs`: `mkvread: 通过 17 条, 失败 13 条`
  - fast-1 / big-2 / limit-2 / fallback-{none,end,bad}-1 / fallback-none-big / unknown-seg-1 输出均为 `{"video":"avc1","audio":"ac-3","width":1920,"height":1080,"subs":[],"subCount":0,"audioCount":1}` (无 channels), fast-1b 与 fallback-*-3 channels=6 失败, audio-only-1 失败, 复现 M-02.

修复后 [实测]:

- M-01a: hardware + 预检全失败 -> 抛含 "硬件编码"/"只用硬件" 的错误, runChild 0 次, 无 libx264 参数.
- M-01b: auto + 预检全失败 -> 不抛错, runChild 1 次且 args 含 libx264, lastTranscode.engine=software.
- M-01c: hardware + 预检成功 -> runChild 1 次, args 含 `-c:v h264_nvenc`, 不含 libx264, `-hwaccel cuda` 位于 `-i` 之前, lastTranscode 记 hardware/NVENC.
- M-01d: 仅音频坏 (video avc1, audio truehd) + hardware -> 不抛错, 1 次调用含 `-c:v copy` 与 aac, 无 libx264.
- M-01e: hardware + 预检成功但运行时 Device setup failed -> 抛 "硬件编码"/"只用硬件" 错误, 仅 1 次硬编调用, 无 libx264.
- M-01f: auto + 运行时硬编失败 -> 第 2 次调用 libx264 成功.
- M-02a: 选中第 2 条 channels=6 音轨 -> args 含 `-map 0:a:1?`, `-ac 6`, `640k`, 不含 `-ac 2`.
- M-02b: channels=2 -> `-ac 2`, `192k`, 无 640k. M-02c: channels=0 -> `-ac 2`, `192k` (原行为). M-02d: channels=8 -> `-ac 6`, `640k`.
- mkvread: fast 与 fallback (none/end/bad, >8MB, 超 1MB) 全部输出 channels=6, 30/0.
- channels.mjs: aac-51.mkv 服务端 channels 6 == ffprobe 6, 且不为 0, 12/0.

## 3. 测试命令与真实输出

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `node --check src/play-service.js` | exit 0 | [实测] |
| `node --check src/mkv-parse.js` | exit 0 | [实测] |
| `node --check server.js` | exit 0 | [实测] |
| `node test/mkvread.mjs` | `mkvread: 通过 30 条, 失败 0 条`, exit 0 | [实测] |
| `node test/playservice.mjs` | `playservice: 64 通过 / 0 失败`, exit 0 | [实测] |
| `node test/channels.mjs` | `12 通过 / 0 失败`, exit 0 (ffmpeg/ffprobe 可用, 含 aac-51.mkv) | [实测] |
| `node test/dpcheck.mjs` | `dpcheck:通过 110 条,失败 0 条`, exit 0 | [实测] |
| `node test/mkvfuzz.mjs` | `mkvfuzz: 通过 12 条, 失败 0 条`, exit 0 | [实测] |
| `node test/mkvseek.mjs` | `mkvseek: 通过 35 条, 失败 0 条`, exit 0 | [实测] |
| `node test/transcodecheck.mjs` | `transcodecheck: 通过 144 条, 失败 0 条`, exit 0 | [实测] |
| `npm run check:doc` | 5/6, 失败: fwlint (外部文件, 见下) | [实测] |
| `npm test` | 9/10, 失败: fwlint (外部文件, 见下) | [实测] |

`npm run check:doc` 与 `npm test` 的 fwlint 失败详情 [实测]:

```text
[XX] fwlint   全角 14 处, 分布在 1 个文件:
  docs/work/T-20261230-07/brief.md  14 处  U+3001->,
...
COUNTS selected=10 passed=9 failed=1 skipped=0
SUMMARY 9/10 通过, 失败: fwlint, 总耗时 5.8s
```

`docs/work/T-20261230-07/brief.md` 于 2026-12-30 03:42:55 由并发任务写入, 不在本任务允许修改范围, 未触碰. commentlint 0 违规, bomlint/versionlint/themelint/partlint/changeloglint/runallscore/q09modules/packageguard 均通过. 工作区另有并发任务对 test/q07behavior.mjs 的未提交修改, 本任务未触碰. 待 T-20261230-07 brief 修正后需复跑 `npm run check:doc` 与 `npm test` 确认 6/6 与 10/10.

## 4. 残余风险

- "已有 channels>0 的单音轨 MKV 不再多跑 ffprobe" 当前为 [读码] 结论 (needProbe 条件) 加 [实测] 端到端 channels=6 (aac-51.mkv); 未构造直接统计 ffprobe 调用次数的运行时断言. 若需要更强证据, 可在 channels.mjs 以损坏 Channels 字段的 MKV 对照 (mkvTracks 值 vs ffprobe 值) 验证是否触发复核.
- hardware 运行时硬件失败若 stderr 不匹配现有硬编错误正则 (`Unknown encoder|Cannot load|Error initializing|...`), 不会命中专用抛错分支, 但 queue 已无 x264 且循环结束会抛通用失败, 不会回落软件.
- 单音轨但音频 CodecID 读不出且 channels>0 的情形仍不会触发 ffprobe (既有行为, 不在 M-02 范围).
- `test/channels.mjs` 依赖 PATH 中的 ffmpeg/ffprobe; 缺失时按原设计 SKIP 并 exit 0.
- 行为变更通常需要同步 `docs/current/ARCHITECTURE.md` / `CONFLICTS.md`; 本次允许写范围不含 docs/current, 未修改, 由 lead 决定是否补记架构条目与冲突台账.

## 5. 证据强度汇总

- [实测] 修复前 3+13 条失败复现, 修复后 playservice 64/0, mkvread 30/0, channels 12/0, dpcheck 110/0, mkvfuzz 12/0, mkvseek 35/0, transcodecheck 144/0, 三个 node --check exit 0, npm test 9/10 与 check:doc 5/6 (仅外部 T-07 brief 的 fwlint).
- [读码] needProbe 条件使 channels>0 的单音轨 MKV 跳过 ffprobe; hvc1 fallback 与 tier 过滤不冲突; ffprobe 失败不缓存.
- [推断] 待 T-20261230-07 brief 修正后 npm test / check:doc 转全绿.
