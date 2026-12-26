# T-20261226-01 任务包

任务编号: T-20261226-01

目标: 把桌面 12.25 的草案正式化为 "自建播放控制层与移动端手势" 整改方案并建立任务包. 实施阶段目标: 在 Android Chrome/Via 与桌面 Chromium 关闭原生 controls, 保留 `<video>` 播放引擎, 自建底部播放控制条与手势层, 实现视频画面横滑快进/快退与 HUD; iOS/iPadOS 所有浏览器与桌面非 Chromium 浏览器回退现有原生 controls; 保持字幕/音轨/转封装/转码链路与现有回归稳定. 本阶段只完成立案与方案正式化, 不修改生产代码.

背景摘要: 用户 2026-12-25 至 2026-12-26 讨论确认路线 C(关闭原生 controls, 自建控制层与手势层), 确认平台支持边界, 第 8 节 1-10 项设计决定与第 10 节实施前补充建议. 2026-12-26 用户同意将草案转为正式整改方案并建立本任务包. 详细方案见 `docs/work/T-20261226-01/plan.md`; 桌面副本见 `C:\Users\CyLin\Desktop\12.25\整改方案-自建播放控制层与移动端手势.md`.

实施授权记录(2026-12-26): 用户将本计划全部交予 lead 规划/管理/实施, 允许自行增删人员; 验收通过后直接提交推送. 实施以本 brief 与 plan.md 为准, 完成后桌面方案归档到 `docs/archive/2026-12-25-player-controls/`.

允许修改的文件(实施阶段):

- `public/index.html` 或评估新增 `public/player-controls.js`(独立模块, 需在实施时确认)
- `public/app.css`
- `test/*` 新增/调整回归; `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261226-01/**`

本阶段(立项/正式化)只写 `docs/work/T-20261226-01/**` 与桌面正式方案; 不改生产代码, 不提交, 不推送.

只读范围: `server.js`, `src/**`, `config/**`, `logs/**`, 现有播放/转封装/转码/字幕接口, `public/parts.json`, `PROJECT-MAP.md`, T-20261225-01 相关文档与桌面 12.25 既有方案.

明确排除:

- 不改服务端播放/转封装/转码/字幕接口, 不改现有字幕抽取/VTT 转换链路(除非实施中发现必要 bug 并另行确认).
- 不做 iOS 真机/云真机验收, 不购买设备或云真机; iOS/iPadOS 所有浏览器回退原生 controls 并标注未验收.
- 不默认引入 Playwright 依赖; Playwright WebKit 仅可选, 非阻塞, 手动执行, 不进入必跑门禁.
- 第一版不做音量滑杆, 画中画, 倍速, 双击快进/快退, 长按倍速, 竖滑音量/亮度, Media Session API.
- 不将 T-20261225-01(字幕菜单三项控件尺寸调整)混入本任务实施; 两者都涉及 `public/app.css`, 需分开提交/验收.
- 未经用户指示不提交, 不推送.

已知候选事实(基线 `a0f0b28`, 实施时按符号名复核):

- [读码] 灯箱视频当前使用原生 `<video controls>`; `setupVideo` 设置 `v.controls = true`, `setViewerControls(on)` 直接切 `v.controls`; `loadeddata` 等路径会再次打开原生 controls.
- [读码] 现有触摸逻辑为原生 controls 服务: `vSeekProbe`, `vSwipeDecide`, `SEEK_SETTLE_MS = 320` 等; 视频区域横滑需等原生 seeking 结果再决定翻页. 自建路径需与原生回退路径分开.
- [读码] 现有键盘快捷键: 方向键/WASD 翻页, 空格播放/暂停, `,`/`.` 调字幕延迟; 滚轮翻页.
- [读码] 现有代码未见自建 `requestFullscreen`; 全屏依赖原生 controls 全屏按钮.
- [实测] Chrome 159 的 `VTTCue.prototype` 无 `lineAlign`, `cue.lineAlign` 为 undefined; 不能依赖 `lineAlign="end"`.
- [实测] 临时页面对照: 原生 controls 显示/隐藏会改变原生字幕位置; `controls=false` 后字幕容器稳定; 但关闭原生 controls 后默认字幕停在底部, 与自建控制条遮挡问题需按方案第 4.5/10.3 节处理.
- [读码] 当前 `package.json` 无第三方依赖; 测试以 Node + 本机 Chrome CDP 为主.

验收标准(实施阶段, 详见 plan.md 第 7 节与第 10 节):

1. 平台门控: Android Chrome/Via 与桌面 Chromium 启用自建层; iOS/iPadOS 所有浏览器与桌面非 Chromium 回退原生 controls; `?player=custom` 可强制自建; `?player=native` 可强制原生回退; 初始化异常能回退.
2. 原生回退路径回归: 强制原生模式下播放, 字幕, 切音轨, 转封装/转码, 全屏正常; 审计所有 `v.controls = true`/`setViewerControls` 调用点, 自建路径不重新打开原生 controls.
3. 自建控制条 MVP: 播放/暂停, 当前/总时长, 进度条点击/拖动, 静音, 全屏; 自动隐藏 3 秒; 暂停常显; 字幕菜单打开时常显; 点击控制条不误触发画面手势.
4. 移动端手势: 视频画面横滑 seek, 右滑前进/左滑后退, 线性映射画面宽度对应单侧最大约 60 秒, HUD 显示实际可执行秒数, 松手提交, 多指/`pointercancel`/切后台/切媒体取消, 视频区域横滑不翻页, 非视频区域横滑仍翻页.
5. 键盘与无障碍: 按钮可聚焦, `aria-label` 完整; 进度条 `role=slider`/`aria-valuetext`, 方向键/Home/End/PageUp/PageDown 由进度条消费, 不被全局翻页快捷键抢走; `focusablesIn`/`trapTab` 焦点循环不破.
6. 全屏: 容器全屏进入/退出, 旋转, 容器全屏不可用时优先伪全屏, 原生视频全屏最后兜底; 退出后控制条/字幕/布局恢复.
7. 字幕配合: 控制条显示时动态上移原生字幕(按 Chrome 实际顶边对齐校准), 隐藏时恢复 `line:auto`; 多行/不同字号/不同视频比例实测; 若 PoC 不稳定按方案回退并记录.
8. 播放链路: 原生直出, 转封装, 转码, 取消, 失败, 重新转封装, 切音轨, 字幕挂载/切换/延迟/字号/位置均无回归.
9. 门禁: `node test/runall.mjs --tier=quick`, `--only=doc`, 相关隔离套件; 实施完成后跑完整 `--iso`; `fwlint`, `bomlint`, `git diff --check`.
10. 证据: 日志, 截图/录屏, 手势参数与测试结果落 `docs/work/T-20261226-01/evidence/`.

检查命令: `node test/runall.mjs --tier=quick`; `node test/runall.mjs --only=doc`; 相关隔离套件(实施时按 `test/README.md` 选); `node test/runall.mjs --iso`(完成前); `node test/fwlint.mjs`; `node test/bomlint.mjs`; `git diff --check`.

证据要求: 结论标 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 实施前先完成方案第 10.3 节 PoC 并记录; 实施后报告落 `report.md`, 验收落 `verdict.md`, 原始证据落 `evidence/`.

基线提交: `a0f0b286c23a7d8089c7e638cbff48c378ffba6e` (main, 2026-12-24).
