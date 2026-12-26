# T-20261226-02 任务包

任务编号: T-20261226-02

目标: 修复 Chrome 无 HEVC 硬解能力时, 网页播放 HEVC 进行片只出声音/无画面并停在 300x150 黑块的问题; 增加播放前 HEVC 解码能力预检与运行时静默无画面兜底, 自动走现有 force=1 的 H.264 独立缓存.

背景摘要: 2026-12-26 用户报告 G:\6.电影\无间道.Affairs.2002.BluRay.1080p.x265.10bit.2Audio-MNHD-FRDS.mkv 在项目内可播放进度但无画面. 只读排查实测: 该片视频为 HEVC Main 10 (yuv420p10le), 服务端已成功生成 hvc1 HEVC + AAC 5.1 缓存 (tier=1, 4,198,739,205 字节); 本机 Chrome 配置 hardware_acceleration_mode.enabled=false. 无硬解时 Chrome 对该 HEVC 文件返回 readyState=4, duration=6048.834, error=null, currentTime 正常推进, 但 videoWidth/videoHeight=0, 解码帧=0, video 元素退化为 300x150 黑块. 项目现有兜底只监听 video.error, 捕获不到该静默失败. 用户已同意先定位不动项目, 随后批准按推荐方案修复.

允许修改的文件:
- public/index.html
- src/play-service.js
- src/routes/play-plan.js
- test/playdecode.mjs (新建)
- test/runall.mjs
- test/README.md
- test/q06routes.mjs
- docs/current/ARCHITECTURE.md
- docs/current/BACKLOG.md
- docs/work/T-20261226-02/**

只读范围:
- server.js 其余部分
- src 其余模块
- public/app.css 与 public 其余文件
- PROJECT-MAP.md
- G:\6.电影 原片与其缓存
- test 其余既有用例

明确排除的事项:
- 不修改 Chrome 用户配置或系统设置
- 不删除/迁移现有 HEVC 缓存, 不修改真实 G:\视频测试 产物
- 不做播放器全量重构, 不改音量/画中画/倍速等已暂缓能力
- 不强制所有 HEVC 文件一律重编码; 能做硬解的浏览器保持现有 HEVC 直出/复制路径
- 不新增顶层函数到主脚本, 不改 parts.json

已知候选事实:
- [实测] G:\6.电影 目标 MKV: HEVC Main 10, yuv420p10le 1920x832 24fps, 两条 AC-3 5.1 (国语/粤语), 两条 PGS 字幕; 服务端 /api/play/plan?audio=1 返回 ready=true, tier=1, stage=音轨转 AAC.
- [实测] Chrome 配置 hardware_acceleration_mode.enabled=false; 该配置下 canPlayType('video/mp4; codecs="hvc1.2.4.L120.90"') 为空, MediaCapabilities.decodingInfo supported=false; readyState=4 且 error=null 时无任何视频帧.
- [实测] 开启 GPU/硬解时同一缓存可正常解码播放; 最近提交 41afe60 只改前端控制层/样式/测试/文档, 未改解码判定.
- [读码] public/index.html 的 showCurrent video 分支依赖 v.addEventListener('error') 才设置 forceRemux/进入重编码; applyPlan 对 plan.native/plan.ready 直接播放, 不先判断客户端 HEVC 能力.
- [读码] 服务端已支持 /api/play/plan?force=1,/api/play/start?force=1&retry=1 与独立 force 缓存键, 产物为 H.264 8-bit + AAC.

验收标准:
- 播放前: plan.video 为 HEVC 且客户端探测不支持时, 不播放 HEVC, 不启动普通 HEVC 重封装; 已有强制 H.264 缓存时直接播, 已就绪 HEVC 缓存/原生 HEVC 时自动启动 force=1 转码, 未就绪的首次请求显示现有转码选择框且理由为浏览器不支持编码; 选择音频后按 force=1 转码.
- 运行时: 播放中在 error=null,readyState>=2,currentTime 持续推进,videoWidth/videoHeight=0,解码帧=0 持续一个观察窗后, 仅触发一次 force=1 转码, 收起假播放并显示兼容转码提示; 不依赖 error 事件, 不循环触发.
- 能力探测为保守判断: canPlayType 对 Main/Main10 探测串任一为空或 MediaCapabilities supported=false 即判不支持; 探测失败/超时不得阻断正常播放, 交给运行时兜底.
- 支持 HEVC 的浏览器继续使用 HEVC 原生/复制路径, 不产生额外强制转码; H.264/正常缓冲/暂停/切后台不误触发.
- /api/play/plan 对 native 结果补充 video/videoLabel/videoWidth/videoHeight, 非 native 的 playReason 补充 videoWidth/videoHeight; 不改变既有 native/ready/kind 判定和 /api/play/status native 三字段形状.
- 新 test/playdecode.mjs 覆盖纯函数与真实隔离实例 + Chrome: 预检,静默兜底一次性,H.264 对照,支持 HEVC 条件对照; 相关既有套件与完整 --iso 回归通过.
- 文档同步: ARCHITECTURE/BACKLOG/test README; 独立复核 [PASS]; 提交与推送按既有授权在验收通过后执行.

检查命令:
- node --check server.js; node --check src/play-service.js; node --check src/routes/play-plan.js
- node test/playdecode.mjs
- node test/q06routes.mjs; node test/playservice.mjs; node test/transcodecheck.mjs; node test/playercontrols.mjs; node test/selftest.mjs
- node test/fwlint.mjs; node test/bomlint.mjs; node test/commentlint.mjs; node test/partlint.mjs; node test/runall.mjs --only=doc
- node test/runall.mjs --iso (完整回归前关闭 Android 模拟器; 跑完还原 docs/work/T-20261224-01/shots 与 T-20261224-02/shots)

证据要求:
- docs/work/T-20261226-02/evidence/ 保存关键测试日志与无 GPU/有 GPU 对照结果.
- report.md 列出改动,实测数字,证据路径,已知边界; verdict.md 由独立复核者写.

基线提交或基线哈希: 41afe60 (feat(T-20261226-01): 自建播放控制层与移动端手势); 工作区干净.
