# T-20261226-02 报告

任务编号: T-20261226-02
报告类型: 实施完成报告(独立复核 [PASS])
基线提交: 41afe60
最后更新时间: 2026-12-26

## 问题根因 [实测]

- 目标 MKV: HEVC Main 10, yuv420p10le, 1920x832, 24fps; 两条 AC-3 5.1 与两条 PGS 字幕. 服务端此前已生成 hvc1 HEVC 10bit + AAC 5.1 缓存(4,198,739,205 字节, tier=1 音轨转 AAC).
- 本机 Chrome 配置 hardware_acceleration_mode.enabled=false. 该状态下 Chrome 不能解码 HEVC:
  - canPlayType('video/mp4; codecs="hvc1.2.4.L120.90"') 为空, MediaCapabilities supported=false.
  - video 元素仍报告 readyState=4, duration=6048.834, error=null, currentTime 正常推进; 但 videoWidth/videoHeight=0, 解码帧=0, 画布全 0, 元素退化为 300x150 黑块.
  - 项目原有兜底仅监听 video.error, 捕获不到这种静默失败.
- 并发边界 [实测, 首轮复核 D1]: 若其他客户端已先启动普通 key 的 HEVC 转封装, 原服务端 playStatus 的 otherKey 分支会把 force=1 的查询/start 也回报成 converting:true(forced:false); 普通任务结束后 force key 无缓存无任务, 无 HEVC 能力的页面只轮询 GET status(start:false) 并永久停在 converting. 首轮实现未处理该分支, 已修复.

## 生产代码改动

- public/index.html (+174/-1 相对基线):
  - window.PlayerControls 模块新增并导出:
    - isHevcCodec(codec): 识别 hev1/hvc1/hvc2/hevc 及带点后缀.
    - probeHevcDecode(env, info): 注入式能力探测. canPlayType 对 H.265 Main 8bit 与 Main10 两条代表性 MP4 codec string 任一为空即 unsupported; 有 mediaCapabilities.decodingInfo 时任一 supported=false 即 unsupported; canPlayType 抛异常按不支持, MediaCapabilities 拒绝或总超时(1800ms) fail-open 返回 true; 不依赖 DOM, 无共享缓存.
    - silentVideoFailure(st): error 为空, 未暂停/结束, hasSource, readyState>=2, 时间推进 >0.25s, videoWidth/videoHeight 为 0, 无解码帧 -> true.
  - showCurrent 的 video 闭包:
    - 新增 expectVideoCodec 与 planApplySeq.
    - applyPlan 改 async: 进入 native/ready/remux 分派前调用能力预检. 不支持时:
      - plan.native 或 plan.ready: 设置 forceRemux=true/triedRemux=true, 显示兼容转码提示, 直接 waitRemux(Date.now(), undefined, true) 自动请求 force=1.
      - 首次未就绪: 设置 forceRemux=true, 只读重取 force plan, 继续原选择屏(理由为浏览器不支持编码, 用户点[使用转码]后才起任务; 保留音轨选择).
      - forceRemux 或 plan.forced 为真时跳过预检, 避免递归; await 后用 applyId/remuxCancelled/isCurrent 防陈旧回写.
    - 原 native/ready/remux 逻辑不变; force 产物仍走已有独立键.
    - 运行时看门狗: playing 后 1200ms 读取当前源/error/paused/ended/readyState/尺寸/时间增量/解码帧, 仅当 expectVideoCodec 为 HEVC 且 silentVideoFailure 为真时:
      - 一次性置 forceRemux=true/triedRemux=true/remuxKind='transcode';
      - 暂停并撤销假播放源;
      - 显示 "当前浏览器无法解码 HEVC, 正在转为 H.264 兼容版本...";
      - 直接 waitRemux(Date.now(), undefined, true) 自动起 force=1; 失败走 existing finalFail.
      - pause/ended/emptied/error 清除定时器; forceRemux 守卫阻止循环.
    - 原 video.error 兜底保留.
    - D1 修复: waitRemux 收到 `d.ready === false && d.converting === false` 的空闲只读状态时, 非显式重试自动补发一次 waitRemux(t0, whyTxt, true), 显式重试仍空闲则 finalFail; 避免跨键任务结束后永久轮询.
- src/play-service.js (+10/-5):
  - playReason 增加 videoWidth=t.width||0, videoHeight=t.height||0.
  - D1 修复: playStatus 的 otherKey 回报仅在 `!job && !force && !mayStart` 时生效, 即普通只读状态查询仍能看到他人强制任务; force=1 的查询/start 与普通显式 start 都走自己的 key, 不再被其他键任务吞并.
- src/routes/play-plan.js (+8/-1): native 早分支调用 playReason 并附 video/videoLabel/videoWidth/videoHeight; 原 native/ready/kind 判定不变; /api/play/status native 三字段形状不变.
- 未改 server.js, public/app.css, PROJECT-MAP.md, parts.json.

## 测试改动

- test/playdecode.mjs (新建, 已登记 test/runall.mjs 与 test/README.md): 最终 35 条断言.
  - A 纯函数: isHevcCodec; probeHevcDecode 空串/仅 Main10 空/全通过/MediaCapabilities false/拒绝 fail-open/超时 fail-open/canPlayType 异常按不支持; silentVideoFailure 全边界.
  - B1 预检: 注入 canPlayType 对 HEVC 返回空, 打开 HEVC Main10 MKV 显示强制转码选择屏且未分配 HEVC 源/未启动普通任务; 点击后仅起一次 force=1, 产物 H.264 并播放.
  - B2 运行时看门狗: 注入能力 supported 且原生 HEVC 表现为无尺寸/0 帧; 页面先走原生源, 看门狗自动起一次 force=1 并切到可播放 H.264; 持续播放 1.8s 不重复触发.
  - B3 H.264 正常播放对照: 不触发强制转码.
  - B4 真 HEVC 能力对照: 本机默认 GPU 参数无头 Chrome canPlayType=probably, 原生 HEVC 直出且不产生强制任务.
  - B5 截至 B5 由 B1/B2 生成的强制产物均为 h264/yuv420p(B6 随后按设计生成普通 HEVC 重封装缓存; 标签已按首轮复审非阻塞观察改为限定口径, 避免字面误解).
  - B6 (首轮复核 D1 新增): 另一客户端先 POST 启动普通 HEVC+AC3 转封装(240s 夹具, tier1 在跑), 无 HEVC 能力页面打开后立即得到 forced picker(normal 任务仍 converting), 点击后服务端同时有普通+强制任务各一次, 强制任务不被吞并, 最终 force=1 H.264 正常播放.
- test/q06routes.mjs: play/plan native 用例补 reason 视频元数据与回包字段断言; 963/0.

## 验证结果 [实测]

- 新增套件直接运行: playdecode 35/0.
- 转封装集成: node test/transcodecheck.mjs -> 133/0 (cross-key 普通只读查询仍看到 others 强制任务).
- 单元/静态: runall --tier=quick 9/9; playservice 41/0; q06routes 963/0.
- 完整 node test/runall.mjs --iso: 90/90 通过, 23m07s, exit 0; 含 playdecode 35/0, playercontrols 132/0, selftest 292/0, e2e 34/0, q06routes 963/0, fwlint 860 文件零全角, commentlint 0 违规. 日志 evidence/iso-full.log. (transcodecheck 不在 runall 默认清单, 单独 133/0.)
- 完整跑后已还原 docs/work/T-20261224-01/shots 与 docs/work/T-20261224-02/shots.
- 最终 git diff --check exit 0.
- 复审后仅调整 B5 断言标签与 test/README 的探测异常措辞(纯文字), 再次直接运行 playdecode 35/0 并更新 evidence/playdecode-direct.log; 生产代码未再改动.

## 真实运行复核 [实测]

- 首轮复核前已重启 8787 并由新 headless Chrome(默认 GPU)打开真实目标: HEVC 直出 frames>0, jobs 空.
- D1 修复后再次重启 8787 托盘服务: 旧 PID 20468 -> 最终 PID 13976 (tray.log 17:54:33-17:54:35).
- /api/play/plan?rel=...无间道...mkv&audio=1 回包含 video:"hev1", videoLabel:"H.265", videoWidth:1920, videoHeight:832, ready:true; jobs 空.
- 最终 headless Chrome 打开真实目标: src=/api/play?...&audio=1 (无 force), vw=1920, vh=832, frames=40 @ t=1.501s, err=null, ctl=true, 无异常; jobs 空. 记录 evidence/live-target-after-restart.json (UTF-8).
- 未在真实 1h40m 目标上触发无硬解强制转码以避免启动长任务; 该路径,D1 并发路径均由小夹具真实执行覆盖.

## 首轮独立复核结论与修订

- verdict.md: [RETURN] D1 (阻塞) + 非阻塞观察.
- D1 已按上文生产改动修复, B6 回归覆盖; transcodecheck cross-key 兼容通过; 完整全量 90/90 已重跑.
- 非阻塞文字修订: report 文件数与 diff 数字以本条为准; 能力探测失败语义按实现区分 canPlayType 异常 fail-closed, MediaCapabilities 拒绝/超时 fail-open; live evidence JSON 已转 UTF-8 无 BOM.
- 复审 verdict-r2.md: [PASS] 接受, D1 已关闭, 无阻塞残余. 复核者独立实测了 D1 原方向(普通任务运行中无能力页面立即出现选择屏, 点击后强制任务独立启动并播放)与反向并发(普通客户端等待他人强制任务后空闲态自动补发普通 start 并恢复播放); 独立复跑 playdecode 35/0, transcodecheck 133/0, q06routes 963/0, playservice 41/0. 首轮非阻塞项 B5 标签与 README 措辞已按建议修订并复跑 playdecode 35/0; native/ready 单独编号用例仍列为非阻塞后续项.

## 已知边界

- 能力预检保守要求 Main 与 Main10 两条探测都通过; 仅支持 8bit HEVC 的设备可能被提前转码为 H.264(安全侧多一次转码, 不黑屏).
- MediaCapabilities 两条探测用 Promise.all 加总超时; 若一条 supported=false 而另一条永久挂起, 超时按 fail-open 交运行时看门狗. 正常浏览器两条都立即返回.
- 首次尚未转好的 HEVC 片仍展示原选择屏(不自动起耗时任务); 已就绪缓存或原生可播的 HEVC 在不支持时自动起 force=1; 首次选择屏会标明浏览器不支持编码并按用户点击启动 H.264.
- 无硬解时强制 H.264 转码为有损且长片耗时/占缓存; 独立 force 键不覆盖原 HEVC 缓存与其它硬解浏览器.
- 看门狗只对 HEVC 计划启用, 文案固定为 HEVC; 其它编码若出现同类静默失败需另立任务.
- 反向并发(普通客户端只读轮询遇到他人的 force 任务)由 waitRemux 空闲态补发 start 兜底, 逻辑由代码审查覆盖; B6 直接覆盖的是报告缺陷方向(普通任务在跑 + 无 HEVC 页面).

## 未解决冲突与残余

- 无已知阻塞. 首轮 verdict.md 保留 [RETURN] D1 原件; 复审 verdict-r2.md 为最终 [PASS].
