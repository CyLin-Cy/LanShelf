# T-20261226-02 实施计划

任务编号: T-20261226-02
基线: 41afe60

## 1. 纯函数与能力探测 (public/index.html 的 PlayerControls 模块)

在模块内增加并导出:

- isHevcCodec(codec): 归一化后识别 hev1 / hvc1 / hvc2 / hevc 及带点后缀.
- probeHevcDecode(env, info): 依赖注入 canPlayType 与 mediaCapabilities, 不直接访问 DOM. 同时探测 H.265 Main 8-bit 与 Main10 的代表性 MP4 codec string; canPlayType 任一为空返回 false; 有 MediaCapabilities 时任一 supported=false 返回 false; 异常按 true (不阻断播放, 由运行时兜底); 总超时 1800ms 按 true. 保守策略: 8bit-only 设备可能被判定不支持 10bit 而走 H.264, 宁可多转码也不黑屏.
- silentVideoFailure(st): 纯判定: 有源, 未暂停, 未结束, error 为空, readyState>=2, videoWidth/videoHeight 均 <=0, 时间推进超过 0.25s, 已解码帧数不为正 -> true.

## 2. 服务端 plan 元数据

- src/play-service.js playReason 返回 videoWidth = t.width || 0, videoHeight = t.height || 0.
- src/routes/play-plan.js 的 native 早分支读取 playReason 的 video / videoLabel / videoWidth / videoHeight 并附在 200 回包里; 其他字段与判定不变.
- /api/play/status native 回包仍保持三字段, 不改.

## 3. 播放前预检 (showCurrent 的 applyPlan)

- applyPlan 改 async, 进入后先判断 plan 的 HEVC 能力 (仅非 force/非 plan.forced/HEVC 编码时).
- 探测为不支持:
  - 若 plan.native 或 plan.ready (用户本可立即看) : 设置 forceRemux=true, triedRemux=true, 显示兼容转码提示, 直接 waitRemux(Date.now(), undefined, true) 自动请求 force=1; 或强制缓存已就绪时由 waitRemux 的 ready 分支直接播.
  - 若尚未转好: 设置 forceRemux=true, triedRemux=true, 只读重取 force plan 并 applyPlan; 现有选择框展示 "不支持这个文件的编码, 需要重编码一遍才能播放", 用户点使用后才起 force 转码, 保留选音轨.
- 递归守卫: forceRemux 或 plan.forced 为真时不再探测, 防止循环.
- 异步 await 后检查 remuxCancelled / isCurrent, 切片或关闭时不写状态.

## 4. 运行时兜底 (showCurrent 的 video 分支)

- 增加卡片闭包变量 expectVideoCodec (applyPlan 写入 plan.video) 与单定时器.
- 在 existing error 兜底旁增加:
  - playing -> arm 1200ms 检查;
  - pause / ended / emptied / error -> clear timer;
  - 到点读取当前源,error,paused,ended,readyState,videoWidth/videoHeight,currentTime - t0,getVideoPlaybackQuality().totalVideoFrames / webkitDecodedFrameCount, 用 silentVideoFailure 判定.
- 判定成立且 !forceRemux: 清 timer, forceRemux=true, triedRemux=true, remuxKind='transcode', pause 并撤 src, 显示 "当前浏览器无法解码 HEVC, 正在转为 H.264 兼容版本...", 直接 waitRemux(Date.now(), undefined, true) 一次; 之后 forceRemux 守卫保证不重复触发. 失败沿用 waitRemux/finalFail 现有出口.
- 不改原有 error 事件分支的行为.

## 5. 测试

新增 test/playdecode.mjs:

- A 纯函数: isHevcCodec;probeHevcDecode 的空 canPlayType,mediaCapabilities false,全通过,异常/超时; silentVideoFailure 各边界.
- B 真实临时实例 + ffmpeg 小 HEVC Main10 夹具 + headless Chrome:
  - 预检拦截 (注入 canPlayType 对 HEVC 返回空): 首次打开 HEVC MKV 显示强制转码选择框, 未启动普通任务; 点击后发生 force=1 转码并播放 H.264 产物.
  - 已有原生 HEVC 可直出但客户端不支持: 自动进入 force=1 转码, 无选择框, 最终播放 H.264.
  - 运行时静默失败 (注入媒体属性使非 force 播放表现为无尺寸/0 帧, 同时能力探测伪报支持): 自动进 force=1, 只触发一次, 最终源带 force=1 且正常推进; 强制产物不再触发.
  - H.264 对照: 正常播放, 不产生 /api/play 强制请求.
  - 能力可用条件对照: 若无头 Chrome 真能解 HEVC, 验证仍直出 HEVC 且不产生强制转码; 不满足则记录跳过原因, 由纯函数 true 分支覆盖.
- 更新 runall 登记与 test/README.md.
- 更新 q06routes native plan 断言, 补 video 字段和 playReason 调用口径.

## 6. 文档与收口

- ARCHITECTURE 追加能力预检/静默失败兜底契约; BACKLOG 追加收口记录.
- report.md 记录改动,测试输出,证据; 独立复核者审核后写 verdict.md.
- 完整 --iso 全量, 清理测试重生成截图, 验收通过后提交推送 (遵守既有授权模式).
