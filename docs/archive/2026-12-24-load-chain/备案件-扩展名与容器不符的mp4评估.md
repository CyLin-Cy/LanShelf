<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
<!-- 归档说明: 原文来自桌面 12.24 目录, 2026-12-24 归档; 标点已归一为 ASCII, 换行统一为 LF. 最终实现与验收见 docs/work/T-20261224-03/ 与 docs/work/T-20261224-05/. -->
# 备案件:扩展名为 `.mp4` 但实际是 MPEG-TS 容器的文件评估

文档属性: 备案(仅记录,待以后评估是否需要做)

任务编号: T-20261224-04(暂不立项,仅登记)
当前状态: deferred(暂缓,待评估)
当前负责人: 未指派
最后更新时间: 2026-12-24

## 1. 缘起

在排查 `其他 (I:)/(beta)视频/av` 打开慢的问题时(见 `C:\Users\CyLin\Desktop\12.24\整改方案-视频native按需判定.md`,任务 T-20261224-03),发现该目录 129 个 `.mp4` 中有 3 个文件的开头是 MPEG-TS 同步字节 `0x47`,并非 MP4 的 `ftyp` 盒结构,实际容器是 MPEG-TS,只是扩展名被写成了 `.mp4`.

T-20261224-03 已决定这 3 个文件**不纳入本次整改**:去掉列表预算后,它们与普通视频一样在打开时由 plan 现判,行为与改造前一致;列目录不再读它们反而是收益.是否单独修复属于另一个议题,本文件即该议题的备案记录.

## 2. 现场证据

[实测] 目录位置:`I:\(beta)视频\av`.3 个文件:

| 文件名 | 大小 | 实际容器 | 编码 | ffprobe 时长 |
|---|---|---|---|---|
| `花嫁1吉他妹妹- 福利姬cuteli 花嫁 职业装 (1).mp4` | 约 74.9 MB | mpegts | H.264 + AAC | 562.423s(约 9 分 22 秒) |
| `视频_2023-4-5_23-18-24 (1).mp4` | 约 1244 MB | mpegts | H.264 + AAC | 10026.336s(约 2 小时 47 分) |
| `视频_2023-4-5_23-19-25 (1).mp4` | 约 226.9 MB | mpegts | H.264 + AAC | 2229.143s(约 37 分 9 秒) |

[实测] 文件前 64 字节十六进制:`47 40 11 10 00 42 f0 25 ...`,ASCII 可见 `G@...B.%...FFmpeg.Service0`.首字节 `0x47` 是 MPEG-TS 包的同步字节,后续无 `ftyp`.

[实测] `ffprobe -show_entries format=format_name,duration` 对 3 个文件均返回 `format_name: "mpegts"`,流为 `h264` + `aac`.

## 3. 现有代码行为(读码)

按文件名分派的链路对这类文件会给出与真实容器不一致的判断:

1. `kindOf(name)` 只按扩展名分类,`.mp4` 归为 `video`.
2. `makeEntry` 对视频调 `rawPlayableAsync`(`server.js:3888-3891`);改造后该调用移出列表路径,改由打开时的 `/api/play/plan` 现判,走同一套 `rawPlayable`/`mp4Tracks`.
3. `rawPlayable`(`server.js:7838-7844`)先判 `isNativeVideoExt(abs)`,`.mp4` 在白名单内;再因 `MP4_FAMILY` 含 `.mp4`,进入 `mp4CodecsOk -> mp4Tracks -> mp4TopBox`.
4. `mp4TopBox`(`server.js:7298-7318`)读到的不是合法 MP4 box:`readUInt32BE` 读出 0x47401110 作为 box size,类型字节也不是已知 box,`findBox` / 逐盒跳循环走完 guard 或越界后返回 `null`.
5. `mp4Tracks` 读不出轨,返回 `{ video: null, audio: null }`;`mp4CodecsOk` 对读不出的情况**按老行为当它能播**(`videoTrackOk(null)` 为 true,无音频编码即不拦),于是 `native` 为 `true`.

结果是:服务端把这 3 个文件标成"浏览器能直接播",但浏览器拿到的是 `.mp4` 的 MIME 与 TS 字节,`<video src>` 很可能报 `MEDIA_ERR_SRC_NOT_CONTAINER / error.code=4`.

**打开后的兜底链(读码)**:

- `public/index.html:5502-5527` 的 `v.addEventListener('error')`:若 `!triedRemux && canRemux`,置 `triedRemux = true; forceRemux = true;`,调 `planThenMaybeAsk()`,由服务端 `force=1` 走转码/转封装档.即能自动兜底,但会先经历一次原生失败.
- 若 `canRemux` 为假(无 ffmpeg),则看 MSE 兜底:`isTs(e)`(`public/index.html:2726-2728`)只认扩展名 `ts / m2ts / mts`,这 3 个文件的扩展名是 `mp4`,**不进 MSE 路径**,最终落到 `finalFail()` 提示无法播放.
- 时长角标:`/api/probe`(`src/routes/probe.js:27-74`)先走 `probeFile`,对 `.mp4` 分派 `probeMp4` 得到 `durationSec: null`;随后 `needDurProbe` 为真,若 `ffprobePath` 存在则用 ffprobe 兜底拿到真实时长.所以只要本机有 ffprobe,时长角标能显示.
- `probeMp4` 同样读不出宽高,`src/routes/probe.js:33-54` 有 `probeVideoDims` / `probeDurationSec` 的 ffprobe 兜底.

## 4. 影响小结

- **有 ffmpeg/ffprobe 的当前环境**:列目录,时长角标,打开后自动转码兜底都能工作;代价是打开时先按 `native=true` 尝试直出,失败一次后才转,属于"能播但多一跳".
- **无 ffmpeg 的环境**:这类文件标 `native=true`,浏览器报错后 `canRemux` 为假,MSE 不认 `.mp4` 扩展名,直接 `finalFail()`,**表现为打不开**.
- 根因是**判定按扩展名分派**,与真实容器不符;不是 T-20261224-03 引入,改造前后一致.

## 5. 候选修复方向(待评估,均未实施)

**方向 A:按内容嗅探容器,而非只看扩展名.** 判定视频能否直出前,读文件头前若干字节:首字节 `0x47` 且按 188 字节步进多个同步字节命中,即认定为 MPEG-TS,走 TS 分支(直出判定,MSE 兜底,probe 时长解析都按 TS 处理).改动集中在 `rawPlayable` / `mp4Tracks` / `probeFile` 的分派入口;风险是嗅探成本与误判(普通 MP4 首字节不可能是 `0x47`,误判概率低).

**方向 B:仅对 `.mp4` 扩展名做一次 TS 同步字节检测,命中则交给现有 TS 链路.** 比 A 范围更窄,只解决这一类"扩展名与容器不符";缺点是只覆盖 TS 伪装成 mp4 这一种,别的错配仍走原路.

**方向 C:不改代码,仅由用户把扩展名改回 `.ts`.** 不动产品代码,但改用户文件名影响来源文件,且不属于产品能力,仅作备注,不推荐作为产品方案.

**方向 D:不处理.** 依赖现有"原生失败后 force 转码"兜底,无 ffmpeg 环境仍打不开.需用户确认可接受.

## 6. 评估决策要点

以后评估时按以下标准决定是否立项:

1. 这类文件是否常见(是否只在个别媒体库出现,还是普遍).
2. 无 ffmpeg 环境是否需要支持这类文件.
3. 方向 A/B 的改动面与回归成本(`mp4async.mjs`,`transcodecheck.mjs`,`channels.mjs`,`q06routes.mjs` 等).
4. 方向 A 的容器嗅探是否会拖慢打开路径(每文件多读一次头部),以及是否复用现有 `trackCache`.
5. 是否需要产品侧给这类"容器识破后走 TS 兜底"的界面反馈(例如提示而不是静默重试).

## 7. 验收标准(若日后立项)

- 这类 `.mp4` 实际为 MPEG-TS 的文件,服务端原生判定与真实容器一致(按 TS 处理).
- 有 ffmpeg 时打开不再先失败一次;无 ffmpeg 时按 TS 的 MSE 兜底可用或有明确提示.
- 时长角标,分辨率信息与改造前一致或更好.
- 既有 MP4 / 正常 TS / 其他容器回归通过.

## 8. 风险与备注

- 本备案不改任何代码,不动源文件,不改扩展名.
- 与 T-20261224-03 的关系:T-20261224-03 去掉列表 `native` 预算后,这 3 个文件在打开时由 plan 现判,结论仍为 `native=true`(按上面读码链路),行为与改造前一致.
- 后续如果决定做,应新开任务编号,先写 brief 与验收标准,再改代码.

## 9. 基线

- 基线提交:`af23892`
- 相关任务:T-20261224-03(视频 native 按需判定,已立案未实施).
- 本文件仅存于 `C:\Users\CyLin\Desktop\12.24`,未写入仓库,未修改任何代码或测试.
