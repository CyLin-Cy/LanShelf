# T-20261228-04 证据索引

> 2026-12-28 16:35 +08:00: 甲方指出未批准修改产品代码. 以下证据保留为调研与候选原型验证记录; 临时落到产品代码/测试/契约的改动已全部回退, 当前仓库 `public/index.html`, `test/subtitlepos.mjs`, `docs/current/ARCHITECTURE.md` 与基线 `9d3b918` 一致.

环境: OnePlus_Ace5 / emulator-5554, Android 15, Via 7.3.3, WebView/Chromium 124; 真实 LanShelf 8787 页面; 测试视频 `G:\0.测试\金无间.2023.BluRay.1080p.Remux.AVC.TrueHD.7.1.2-SONYHD.mkv`.

## shots (21 张 PNG)

- `01-initial-right-panel.png`: 修复前现场, 全屏右对齐字幕面板, 外挂字幕 53 条, 首屏 01.srt..10.srt, 音量 11/15.
- `02-on-panel-drag-volume-hud.png`: Via 手势 ON, 面板内上拖中; 面板滚动到 08.srt 起, 同时出现 Via 音量 HUD 100%.
- `03-on-after-drag.png`: 同上拖后, 面板停在 08.srt..17.srt.
- `04-via-gestures-on.png`: Via Settings > General > Gestures 初始 ON (checkbox true,false,true).
- `05-via-gestures-off.png`: 关闭 Enable video player gestures 后 (true,false,false).
- `06-off-panel-open.png`: gestures OFF, 全屏打开字幕面板, 右对齐在顶部.
- `07-off-panel-drag-no-hud.png`: gestures OFF, 面板内上拖中; 面板滚动, 无音量/亮度 HUD.
- `08-off-panel-drag-settled.png`: gestures OFF, 拖后稳定态; 面板继续滚动, 无 HUD.
- `09-preventdefault-panel-static-volume-hud.png`: 注入 preventDefault/stopPropagation/touch-action:none 后面板内上拖; 面板停在顶部 (scrollTop 0), Via 音量 HUD 仍在.
- `10-prototype-centered-open.png`: 运行时把面板 left 改为居中后的打开态.
- `11-prototype-centered-drag.png`: 居中面板内上拖中; 面板滚动, 无 HUD.
- `12-prototype-centered-after.png`: 居中面板拖后; 两侧出现 Via 覆盖层图标, 不覆盖居中面板.
- `13-zone-x200-brightness-hud.png`: x=200 物理像素上拖, Via 亮度 HUD 76%.
- `14-zone-x900-brightness-hud.png`: x=900 上拖, Via 亮度 HUD 100%.
- `15-zone-x1300-none.png`: x=1300 上拖, 无亮度/音量 HUD.
- `16-zone-x2050-volume-hud.png`: x=2050 上拖, Via 音量 HUD 100%, 媒体音量 8->15.
- `17-via-normal-mode-window-via.png`: Via 网页调试 OFF 时打开的探针页, 显示 window.via=object 及方法列表.
- `18-live-fix-centered-open.png`: 候选原型临时落盘期间真实 Via 重新加载页面, 53 条字幕菜单居中打开 (补丁已回退).
- `19-live-fix-during-drag.png`: 候选原型期间居中面板内上拖中; 面板滚到 01.srt..11.srt, 无音量/亮度 HUD (补丁已回退).
- `20-live-fix-after-drag-overlay-edged.png`: 候选原型期间拖后 600ms, 面板保持滚动结果; 两侧出现 Via 短暂覆盖层图标.
- `21-live-fix-final.png`: 候选原型验证时的恢复现场, 全屏居中面板打开在顶部, 无宿主覆盖层, 音量恢复 11/15.

## ui (9 份 XML)

- `01-initial-right-panel.xml`: 修复前初始态; 面板行 x=2117..2712; 无 Via 覆盖层文字.
- `02-on-drag.xml`: ON 状态面板内上拖中; 含 `媒体预览`, 项目标题/字幕按钮/外挂字幕菜单, 面板滚动后条目.
- `05-via-gestures-off.xml`: Gestures 页关闭后 checkbox 状态 true,false,false.
- `05b-via-gestures-restored.xml`: 恢复后 true,false,true.
- `06-off-drag.xml`: gestures OFF 拖动中树; 有项目字幕条目, 无 Playback speed/Picture in picture/Lock/Orientation/1.0X.
- `17-via-normal-mode-window-via.xml`: 探针页文本; `typeof window.via=object`, viaKeys=via,via_gm, viaMethodKeys=..., UA 无 Via 标记.
- `18-live-fix-centered-open.xml`: 候选原型期间全屏; 内置字幕/外挂字幕/行节点物理 x=1095..1690, 居中.
- `19-live-fix-during-drag.xml`: 候选原型期间居中面板上拖中; 行节点 x=1095..1690, 面板滚动到 01..11, 无 Via 覆盖层节点.
- `21-live-fix-final.xml`: 候选原型期间恢复全屏居中面板在顶部.

## sample

- `../sample/via-probe.html`: 探针页, 页面文本输出 `typeof window.via`, keys, methods, `via_gm`, UA.
- `../sample/probe-server.mjs`: 临时静态服务 (0.0.0.0:8904), 仅供探针; 测后已停, 端口 8904 已释放.

## 文档

- `via-github-research.md`: 2026-12-28 对 Via 官方 GitHub 仓库, 完整文件树, 字符串资源与相关 issues 的核查记录 (结论: 仓库仅本地化, 无 Android 源码与网页侧覆盖手势层方案).

## 关键测量摘要

- 冲突: 面板内上拖时 Android 媒体音量 `11/15 -> 15/15`, 面板同时滚动; 拖前 01..10, 拖后 08..17.
- 注入反证: `touchmove` 事件可取消且 12 条事件到达, `scrollTop` 保持 0, 但音量仍 `11/15 -> 15/15`.
- gestures OFF: 同一拖动音量 `11/15` 不变, 面板正常滚动, 无 HUD.
- 手势分区 (2780x1264 物理): 左 x<=900 亮度; 右 x>=1950 音量; 中 x=1100..1850 无宿主亮度/音量手势; 阈值与三等分一致.
- 候选修复原型验证时真实 Via: 菜单 x=1095..1690 (中心 1392.5, 屏幕中心 1390), 拖动音量 `8/15` 不变, 面板滚动正常, 无 HUD. 该原型补丁已回退, 当前 8787 页面恢复右侧原布局 x=2117..2712.
