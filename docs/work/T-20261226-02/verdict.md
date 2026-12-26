# T-20261226-02 独立复核结论

任务编号: T-20261226-02
复核人: playdecode-reviewer
复核时间: 2026-12-26
复核对象: `docs/work/T-20261226-02/` 的 brief.md, plan.md, status.md, report.md, evidence/**, 当前工作区代码与测试
当前 HEAD: 41afe60 (T-20261226-01 收口); T-20261226-02 改动未提交
复核方式: 只读仓库, 仓库内只写本文件; 复跑与独立探针的临时实例, 夹具和日志均放在系统 TEMP 并已清理; 未在真实 8787 目标上触发任何转码.

## 结论

[RETURN] 退回, 修复下列阻塞缺陷 D1 后复审.

主路径 (没有其他任务在跑时) 的 HEVC 预检, 强制转码选择屏, 运行时静默无画面看门狗一次性回退, H.264 对照与真实 HEVC 能力对照均经独立复跑和隔离实测成立. 但在"同一片已有普通键转封装任务在跑 (plan.converting)"这一真实并发状态下, 无 HEVC 能力浏览器无法得到 H.264 播放: 页面不显示选择屏, 不赋 src, 不启动 force=1 任务, 普通任务结束后仍永久停在转码中/旧进度轮询. 该状态违反 brief 验收标准第 1 条中"未就绪的首次请求显示现有转码选择框且理由为浏览器不支持编码"以及"不支持时自动走现有 force=1 的 H.264 独立缓存"的契约.

## 阻塞缺陷

### D1 普通键任务 converting 期间, 无 HEVC 能力浏览器打开同一片会永久卡住, 不启动 force=1, 也不弹选择屏

- 触发条件 [读码 + 实测]: 某 HEVC 片的普通键 (未带 force=1) 转封装任务已在运行 (例如另一台能解 HEVC 的设备或另一个标签页已点过[使用转码]), 此时无 HEVC 能力浏览器打开同一片. 首份 `/api/play/plan` 返回非 native, `ready:false`, `converting:true`.
- 代码路径 [读码]:
  - `public/index.html` 的 `applyPlan`: 预检判不支持 -> `routeUnsupportedHevc` 置 `forceRemux=true`, `triedRemux=true`; 因 plan 非 native/ready, 以 `force=1` 重取 plan 并递归 `applyPlan`.
  - 服务端 `src/play-service.js` 的 `playStatus`: force 键无命中且无任务时检查 `!force` 的 otherKey 普通任务, 仍在跑就回 `{ready:false, converting:true, forced:false, ...}`. `src/routes/play-plan.js` 把该对象 spread 在 reason 之后, 所以 force plan 带 `converting:true`.
  - `applyPlan` 命中 `if (plan.converting) { waitRemux(Date.now()); return; }`; 之后轮询是 GET `/api/play/status?...&force=1`, 不带 retry, 纯读. 普通任务结束后 force 键既无缓存也无任务, 只读 status 回 `{ready:false, converting:false}`; `waitRemux` 中 `if (!d || d.ready) startRemux()` 不成立, 其余 refused/cancelled/error 分支也不命中, 于是继续 `showPhase('converting')` 并每 1.5 秒轮询, 既不启动 force=1 任务, 也不回到选择屏.
  - 进一步 [实测]: 即使显式 `POST /api/play/start?...&retry=1&force=1`, 普通任务在跑时服务端仍先命中 otherKey 分支返回 `converting:true, forced:false`, 不登记 force 任务; 所以仅补一颗[使用转码]按钮不足以关闭本缺陷.
- 独立实测 A (仅服务端; TEMP 隔离实例 8976; 6s HEVC Main10 视频 + 60s AC-3 音轨 MKV):
  - 普通任务运行中: `GET /api/play/plan?...&force=1` -> `{ready:false, converting:true, forced:false, kind:"transcode", lossKind:"video"}`; `/api/play/jobs` 列出 `forced:false` 的普通任务.
  - 普通任务 ready:true (tier=1) 后: force plan -> `{ready:false, converting:false, forced:true}`; force status -> `{ready:false, converting:false, forced:true}`; jobs 空; 日志只有 1 条 `开始后台转封装:slow.mkv(...)`.
- 独立实测 B (隔离实例 8976 + headless Chrome `--disable-gpu --disable-accelerated-video-decode --disable-gpu-compositing`, 注入 canPlayType 对 HEVC 返回空; 6s HEVC Main10 视频 + 300s AC-3 音轨 MKV; 普通任务先由 HTTP POST start normal 启动, 再由页面 openRel):
  - 普通任务运行中页面: `open:true, choose:false, src:"", pctText:"转码中 音轨转 AAC 4%", convertText:"取消转码"`.
  - 普通任务 ready:true (tier=1, 约 11.8s) 后 3.6s 与再等 5s 两次采样一致: `open:true, choose:false, src:"", t:0, paused:false`; 可见提示为 `无法播放 AC-3音轨,正在用 ffmpeg 换成能播的 MP4` (归因也不准确, 主因是 HEVC 解不了); force=1 status 轮询持续 (5s 内新增 3 次 GET 200); 日志 `开始后台转封装` 始终只有 1 条 (普通任务), `POST ...force=1` 0 次; jobs []; 直接查 HTTP force status 为 `{ready:false, converting:false, forced:true}`; 页面无未捕获异常.
- 独立实测 C (显式 force start): 普通任务运行中 `POST /api/play/start?...&retry=1&force=1` -> 200 `{converting:true, ready:false, forced:false, tier:1}`; 普通任务 ready 后 force status 仍 `{ready:false, converting:false, forced:true}`, jobs 空, 日志仍只有普通任务 1 条.
- 期望行为: 该状态按"尚未就绪"处理, 不赋 HEVC 源; 要么显示选择屏并标明浏览器不支持编码, 要么在普通任务结束后自动或经一次显式启动真正登记并运行 force=1 H.264 任务, 最终可播放.
- 修复方向建议: 前端不要把"由 otherKey 普通任务导致的 converting"当成 force 键任务并只做只读轮询; 服务端 `playStatus` 对 force 请求在 otherKey 运行期间不宜永久吞掉显式 start (可排队, 或在响应中标明来自其它键并在结束后允许显式启动). 修复后为 `plan.converting + 不支持 HEVC` 补浏览器回归: 另一客户端先起普通任务 -> 无能力页面打开 -> 普通任务完成后必须出现选择屏或自动 force=1 并最终有 src, `videoWidth>0`, 解码帧 `>0`, 且 force 任务只启动 1 次.

## 复核成立的部分

### 1. 改动面, 工作区与静态检查

- `git status/diff` [实测]: 已跟踪改动仅 8 个: `docs/current/ARCHITECTURE.md` (+1), `docs/current/BACKLOG.md` (+1), `public/index.html` (+165/-1, git numstat), `src/play-service.js` (+3), `src/routes/play-plan.js` (+8/-1), `test/README.md` (+1), `test/q06routes.mjs` (+7/-3), `test/runall.mjs` (+1); 新增未跟踪 `test/playdecode.mjs` 与 `docs/work/T-20261226-02/**`. 均在 brief 允许清单内; 未改 `server.js`, `public/app.css`, `public/parts.json`, `PROJECT-MAP.md`, `test/playservice.mjs`, 其余 `src/**`. 复核前后运行静态检查与测试未造成已跟踪文件变化.
- `public/index.html` [实测]: 字节 1,445,838; CRLF 24,516 行, 裸 LF 0, 孤立 CR 0 (基线 41afe60 为 CRLF 24,352, 裸 LF 0, 差 +164 行与 +165/-1 一致). 新文件 `test/playdecode.mjs` 为 LF, 469 行.
- 调试残留 [实测]: 新增 diff 行中无 `console.log`, `debugger`, `TODO`, `FIXME`, `XXX`, `HACK`.
- 静态门禁 [实测, 本次复跑]: `node test/fwlint.mjs` -> 859 文件零全角; `bomlint` -> 842 文件无 BOM (写入本 verdict.md 后复跑为 fwlint 860 文件零全角 / bomlint 843 文件无 BOM); `commentlint` -> 扫描 175 文件 911,533 字符, 违规 0 处; `partlint` -> 3 项通过 0 违规; `git diff --check` exit 0; `node --check src/play-service.js` / `src/routes/play-plan.js` / `test/playdecode.mjs` exit 0.

### 2. 纯函数 [读码 + 复跑 playdecode Part A 通过]

- `isHevcCodec`: 取 `.` 前四字符并小写, 识别 hev1/hvc1/hvc2/hevc 及带点完整 codec 串; avc1/av01/空/null 为 false.
- `probeHevcDecode`: 依赖注入 `canPlayType`/`mediaCapabilities`, 不直接访问 DOM; 无模块级缓存, 每次现探测. 对 hvc1.1.6 (Main 8bit) 与 hvc1.2.4 (Main10) 两条探测串: 任一 canPlayType 空/空白/抛异常 -> false; 有 MediaCapabilities.decodingInfo 时任一 `supported===false` -> false; 无 MediaCapabilities 且两条通过 -> true; decodingInfo reject -> true; 默认总超时 1800ms (可注入 timeoutMs) 到期 -> true; 尺寸取 plan 值并下限保护, 透传给 decodingInfo (单测已核对 width/height 1920x832).
- 观察 (非阻塞): `canPlayType` 抛异常时实现按空串处理并判"不支持" (fail-closed), 与 report/plan 写的"异常 fail-open"不完全一致, 测试本身钉的是 unsupported. 对真实 HTMLVideoElement 的字符串调用不会抛异常, 结果只是更保守, 但报告措辞应限定为"MediaCapabilities 拒绝/超时 fail-open". 另: MediaCapabilities 两条探测用 `Promise.all` 等全部完成, 若一条已回 supported=false 而另一条挂起, 1800ms 超时会先 resolve true; 可在报告注明为已知边界或改为单条 false 即胜出.
- `silentVideoFailure`: error 真值/paused/ended/hasSource 假/readyState<2/videoWidth>0 或 videoHeight>0/advancedSec<=0.25/frames 为有限正数 -> false; 其余条件满足且 frames=0/undefined/null/NaN -> true. 边界 0.25 不触发, 0.26 触发, 与 brief 一致.

### 3. 前端状态机 [读码, 结合复跑与隔离实测]

- `applyPlan` 改为 async 后全部调用点已核对: `planThenMaybeAsk` 两处, `onPick`, `reopenChoose`, `routeUnsupportedHevc`; 进入即 `++planApplySeq`, `await hevcProbeUnsupported` 后与 `routeUnsupportedHevc` 的 `await fetchPlan` 后均检查 `applyId !== planApplySeq || remuxCancelled || !isCurrent()`; `fetchPlan` 的 `planSeq`/`forced.stale` 守卫仍在. 未发现陈旧回写路径.
- 预检触发条件: 仅 `!forceRemux && !plan.forced && isHevcCodec(plan.video)` 且 `PC.probeHevcDecode` 可用; 非 HEVC 或 force 计划直接跳过. 递归路径 `routeUnsupportedHevc` 已置 `forceRemux=true` 且服务端 force 计划带 `forced:true`, 递归 `applyPlan(forced.plan)` 不再探测; B1 日志显示只取一次 `plan?...&force=1`, 无循环.
- 原生/已就绪且不支持: `startForcedHevc` 置 `forceRemux/triedRemux/remuxKind='transcode'`, 显示 HEVC 兼容转码提示, `waitRemux(Date.now(), undefined, true)` -> POST /api/play/start 带 `retry=1&force=1`; force 缓存已存在时 status ready 后 `startRemux` 直接给 force=1 源. 该分支本身未见逻辑错误, 但自动化浏览器用例未直接覆盖 (见测试观察).
- 首次未就绪且不支持: 重取 force plan 后走原选择屏, `why` 为"这台浏览器不支持这个文件的编码, 需要重编码一遍才能播放", 按钮"使用转码", audios/audioIdx 保留; 点击前未给 video 赋 src, 未启动任何普通 HEVC 任务; 点击后只启动 1 次 force=1 任务并播放 H.264 (B1 实测).
- D1 之外的 converting 分支问题见阻塞缺陷; 原生 H.264, 支持 HEVC (native/ready) 时 probe 返回 true 走原路径未变.
- 运行时看门狗: 仅在 `playing` 后 arm 1200ms; 要求 `expectVideoCodec` 为 HEVC, `!forceRemux`, `!remuxCancelled`, `isCurrent()`, 有源; 到点复查守卫与 `silentWatchSrc` 相同后读 error/paused/ended/hasSource/readyState/宽高/时间增量/帧数 (getVideoPlaybackQuality, 回退 webkitDecodedFrameCount), 仅 `silentVideoFailure` 为真时触发. `pause`/`ended`/`emptied`/`error` 均清除定时器; 触发时先清定时器, 置 `forceRemux/triedRemux/remuxKind`, pause, 撤 src + load, 显示 HEVC 提示, `waitRemux(..., true)`; 失败经现有 d.error -> `finalFail`. `forceRemux` 置真后既不再 arm 也不再触发, 保证只一次; 关闭/切卡由 isCurrent 与 src 比较拦截.
- 原 native/ready/remux/error 兜底/取消/重开代码除 applyPlan 入口预检与新看门狗块外未被改写. B2 实测: 能力伪报 supported 且原生 HEVC 静默 (width/height=0, frames=0, error null, currentTime 推进) -> 1.2s 看门狗自动切换, force 任务恰好 1 次, 产物 320x180, 1.8s 后继续播放且不重复触发. B3 实测 H.264 正常播放 2.7s, 45 帧, 无 force 源与任务. B4 实测默认 GPU headless Chrome canPlayType `probably`, 原生 HEVC 直出 320x180, 35 帧, 无强制任务.

### 4. 服务端

- `src/play-service.js` `playReason`: 新增 `videoWidth: Number(t.width) || 0`, `videoHeight: Number(t.height) || 0`; 既有字段名, 计算顺序与判定 (containerBad/audioBad/videoBad/kind 等) 未改.
- `src/routes/play-plan.js`: native 早分支先取 `playReason(...) || {}`, 回包在原 `rel/audioIdx/audios/size/ready/converting/native` 之外补 `video/videoLabel/videoWidth/videoHeight`, 再接 `playQueueInfo()`; 非 native 分支判定与 force 逻辑不变; 头注释与 `test/q06routes.mjs` 的 stub 同步. q06 断言核对 native 回包带四字段且 playReason 以 audioIdx=1 调用; 复跑 963/0.
- `/api/play/status` native 早分支仍精确回 `{ready:true, converting:false, native:true}` (src/routes/play-status.js 未改); 非 native status 与 fileinfo 因复用 playReason 额外携带 videoWidth/videoHeight, 属向后兼容的增量字段.
- `playReason` 对 native MP4 走 `mediaTracks -> mp4Tracks` (rawPlayable 已调用过同一缓存), `.webm/.ogv` 返回 video null/宽高 0, 客户端 `isHevcCodec(null)` 为 false 走原播放; 未见新增开销或副作用.

### 5. 测试质量与复跑

- 独立复跑 [实测]: `node test/q06routes.mjs` -> 963 通过 / 0 失败, exit 0; `node test/playservice.mjs` -> 41 通过 / 0 失败, exit 0; `node test/playdecode.mjs` -> `RESULT playdecode: 31 passed / 0 failed`, exit 0 (B1/B2/B3/B4/B5 全执行, B4 未跳过, cap="probably").
- `test/playdecode.mjs` 真实性: Part A 从当前 `public/index.html` 内联模块切片后在 vm 中执行并测导出函数, 不是测试内复制实现; Part B 自起隔离临时实例 (8975, 独立 data/cache/logs/LOCALAPPDATA/BROWSE_ROOT) 与 ffmpeg 现场生成的 HEVC Main10 MP4/MKV + H.264 MP4 夹具, 用 CDP 读真实 video 元素属性. B1 依据真实 picker DOM, video src/宽高/帧数, 服务端日志任务次数与档位行; B2 通过注入媒体属性构造静默失败并用真实 ffmpeg 强制转码产物播放; B5 用 ffprobe 核对缓存产物均为 `h264,yuv420p`. 等待窗口充足 (B1 30s, B2 30s, B4 15s; 看门狗 1.2s 窗口内 B2 每 70ms 采样且要求 t>0.2 才判 native 已出现), 证据日志与本次复跑结果一致, 未发现假阳性或过紧时序.
- 测试观察 (非阻塞, 但与 D1 相关): 浏览器用例未覆盖 (a) `plan.converting` 且不支持 HEVC 的并发状态 (即 D1); (b) 不支持 HEVC 时 `plan.native/plan.ready` 自动走 `startForcedHevc` 的端到端路径; (c) 直接断言 force plan 只取一次/`plan.forced` 跳过探测. B1 仅覆盖首次未就绪 -> force plan 未就绪 -> 选择屏; B2 的探测被伪报 supported, 走的是运行时看门狗. 建议修复 D1 时一并补 (a), 可选补 (b).
- 登记 [实测]: `test/runall.mjs` SUITES 新增 `playdecode` (`base:false`), `test/README.md` 新增对应说明行; 完整 `iso-full.log` 内含 `RESULT playdecode: 31 passed / 0 failed` 与 `[ok] playdecode 完成 27.6s`.

### 6. 证据与报告一致性

- 证据文件齐全: brief.md, plan.md, status.md, report.md, evidence/README.md, iso-full.log, targeted-iso.log, targeted-unit.log, transcodecheck.log, playdecode-direct.log, live-target-after-restart.json.
- 数字核对 [实测读盘]:
  - `evidence/iso-full.log` 1350 行: `COUNTS selected=90 passed=90 failed=0 skipped=0`; `SUMMARY 90/90 通过, 总耗时 22m39s`; 含 `playercontrols 132 passed / 0 failed`, `playdecode 31 passed / 0 failed`, `q06routes 963 通过 / 0 失败`, `playservice 41 通过 / 0 失败`. 完整 --iso 按指示未重跑, 结论来自磁盘日志.
  - `evidence/playdecode-direct.log`: 45 行, `RESULT playdecode: 31 passed / 0 failed`, 与本次独立复跑一致.
  - `evidence/transcodecheck.log`: `transcodecheck: 通过 133 条, 失败 0 条` (未重跑, 来自证据日志).
  - `evidence/targeted-iso.log`: `COUNTS selected=4 passed=4 failed=0 skipped=0`, `SUMMARY 4/4 通过, 总耗时 4m01s`, 含 playdecode 31/0.
  - `evidence/targeted-unit.log`: dpcheck 110/0, partlint 3 项 0 违规, q06routes 963/0, playservice 41/0 等, 与 report 一致.
  - `evidence/live-target-after-restart.json`: 840 字节, UTF-16LE BOM; 解码后 `clicked:true`, `state.src` 为 `/api/play?rel=...无间道...mkv&audio=1` (无 force), `t:1.574, ready:4, vw:1920, vh:832, frames:42, err:null, paused:false, ctl:true, hint:"", errors:[]`, 与 report 真实直出描述一致. 该文件为 UTF-16LE 带 BOM (PowerShell 重定向默认), 部分按 UTF-8 读取的工具会显示为二进制; 建议后续证据统一 UTF-8, 不阻塞.
- live 只读复核 [实测]: 8787 由 PID 20468 (`node server.js`) 监听; 复核前后 `GET /api/play/jobs` 均 `{"jobs":[],"queue":0,"active":0,"max":20}`; `GET /api/play/plan?rel=备份 (G:)/6.电影/无间道...mkv&audio=1` 回 `ready:true, converting:false, audioIdx:1, audios 两条 AC-3 (国语/粤语), video:"hev1", videoLabel:"H.265", videoWidth:1920, videoHeight:832, kind:"remux", containerBad:true, audioBad:true, videoBad:false`; `GET /api/play/status` 同片只读回 `ready:true, converting:false, videoWidth:1920, videoHeight:832`. 未在真实目标上触发任何强制/普通长任务.
- 报告非阻塞数字/措辞偏差 (不构成退回, 建议随 D1 修复一并修正):
  - report.md 写 `public/index.html (+166/-1 相对基线)`, 实际 `git diff --numstat` 为 `165 1`.
  - report.md 静态计数写 fwlint 856 文件 / bomlint 839 无 BOM; 本次复跑为 859 / 842 (差 3 个, 与后续落盘的 evidence 文档数量一致), commentlint 0 违规与复跑一致.
  - report.md 纯函数写"异常与超时 fail-open 返回 true", 应限定为 MediaCapabilities 拒绝/超时 fail-open; canPlayType 抛异常按空串判不支持 (测试同口径).
  - report.md 已知边界未列 D1 的普通任务并发状态; 修复后应补充真实并发边界说明与回归证据.

## 处理要求

1. 修复 D1, 覆盖 `plan.converting + 不支持 HEVC` 的前端与服务端启动语义, 保证该状态不永久停在转码中, 且最终能进入 force=1 H.264 播放或至少回到可选音频的强制转码选择屏.
2. 为 D1 补真实隔离实例 + headless Chrome 回归 (另一客户端先起普通任务, 不支持 HEVC 的页面打开, 普通任务结束后断言选择屏出现或自动 force=1 完成且 src/videoWidth/解码帧/任务次数正确).
3. 复跑 `node test/playdecode.mjs`, `node test/q06routes.mjs`, `node test/playservice.mjs`, 相关静态 lint; 若产品改动波及服务端, 追加 `node test/transcodecheck.mjs`; 更新 report.md 与 evidence 后重新提请复核.
4. 修正上述报告非阻塞数字/措辞偏差; 不需要改动已成立的主路径实现与测试.
