# T-20261228-03 状态

任务编号: T-20261228-03
当前状态: review
当前负责人: lead (样板与模拟器实测完成, 待甲方审阅)

已完成:
- 读取仓库约定与当前基线 (HEAD 9d3b918, 工作区干净).
- 建立任务包 brief.md 与本状态文件.
- 制作独立样板 `sample/via-fs-proto.html`, `sample/serve.mjs`, 12 秒 H.264 MP4 夹具 `sample/test.mp4`.
- 启动临时静态服务 8903 与 `OnePlus_Ace5`, 在 Via 7.3.3 完成基线/候选 A/候选 B 三模式实测.
- 保存 23 张截图, 8 份 uiautomator XML, `evidence/README.md`, `evidence/ui-checks.txt`, `evidence/server-requests.log`.
- 完成 `report.md`; 静态门禁: fwlint 900 文件零全角, bomlint 883 文件无 BOM, runall --only=doc 6/6, git diff --check 0.
- 已停止 8903 服务与模拟器, 还原旋转设置; 未改正式代码/测试/契约, 未新增账号, 未 commit/push.
- 追加调研 (2026-12-28 下午): 检查 Via 7.3.3 APK 资源字符串与 Settings > General > Gestures; `Enable video player gestures` 关闭后基线全屏仍出现 Via 原生覆盖层, 已恢复开启; 证据与网络案例见 `evidence/via-settings-and-web-research.md`. 模拟器与 8903 样板服务应甲方要求保持运行.
- 追加 Android Chrome 124 对照 (2026-12-28 下午): 同一模拟器, 同一独立样板; Chrome 容器 requestFullscreen 真全屏成功, 自建控件/翻页/进度/自动隐藏/触摸/横屏旋转/返回键均正常, 全程无 Via 原生覆盖层; 仅见 Chrome 一次性全屏教学提示与因模拟器离线产生的 `No internet connection` 顶条. 证据 `shots/23..34-chrome-*`, `ui/24,25,27,32-chrome-*`; 报告第 10 节. 模拟器与 8903 样板服务仍保持运行.

关键结果:
- 基线复现: Via 原生 Playback speed/Picture in picture/Lock/Orientation/1.0X 与页面标题覆盖项目自建控件; PiP 图标落在项目左翻页按钮范围内, 右图标覆盖右翻页区域.
- 候选 A 伪全屏: 全程无 Via 原生覆盖层节点; 自建控件/触摸/翻页/进度拖动/静音/模式/返回键/退出/横屏重排均通过. 代价: Via 顶栏/底栏/系统栏仍占位; 横屏内容 473x266 CSS vs 基线 644x362 CSS, 线性约 73.5%, 面积约 54%.
- 候选 B 原生回退: 仍出现 Via 原生覆盖层; 只是无项目自建控件重叠, 且丢失自建控件/字幕定位/播放模式/翻页等.
- 关键新事实: Via UA 是纯 Chrome/124 UA, 无 `Via/`, `Version/4.0`, `; wv)`, userAgentData 缺失; 之前 UA 标记自动判定不能命中, 正式方案需显式设置/入口或其他已验证判别.

未解决事项:
- 等待甲方决定走保留自建控件的显式兼容伪全屏, 还是 Via 原生回退; 以及正式实现时返回栈/设置入口/手势/字幕回归设计.
- 独立复核未启动; 本任务包没有 verdict.md.

下一步:
- 按甲方选择另立正式整改任务; 本轮样板不改正式播放器.

最后更新时间: 2026-12-28 14:34 +08:00
