# T-20261226-01 独立复核结论

任务编号: T-20261226-01
复核人: t02-reviewer
复核时间: 2026-12-26
复核轮次: 第二轮(首轮 [RETURN] 修订复审)
复核对象: `docs/work/T-20261226-01/` 的 plan.md, brief.md, status.md, report.md, evidence/**, 当前工作区代码与测试
当前 HEAD: ec8cf90 (T-20261225-01 收口); T-20261226-01 改动未提交
复核方式: 全程只读仓库; 另在系统 TEMP 写临时探针脚本并已删除, 仓库内只写本文件.

## 结论

[PASS] 接受.

首轮 [RETURN] 列出的 3 个阻塞缺陷 D1, D2, D3 均已修复并经独立实测确认关闭; 新增 8 条回归断言真实有效, `test/playercontrols.mjs` 现为 132 条断言; 修订未引入阻塞回归. 其余非阻塞观察(文档数字漂移等)不影响验收, 见文末.

## 首轮 [RETURN] 摘要 (2026-12-26, 第一轮)

第一轮在同一隔离实例 + headless Chrome 361x794 触摸模拟环境下实测发现:

- D1 触摸拖动进度条会触发旧 vEl touchend 的 step() 翻页: 75% 拖到 25% (dx=-168px) 松手后 idx 0->1, rel 由 black.mp4 变 black2.mp4.
- D2 控制条自动隐藏后横滑, HUD 位于 .vctl 根内, 根 opacity:0/visibility:hidden 使 HUD computed visibility 仍为 hidden, 截图无 HUD 文本.
- D3 松手提交后 lostpointercapture 进入 onVideoPointerCancel, 对 idle 仍无条件 hideHudNow(), HUD 在 touchEnd 后 3ms 即 hidden, 无约 0.5s 淡出.

## 修订复核依据 (第二轮)

### D1 已关闭: 触摸进度条误翻页

- 代码 [读码]: `public/index.html` 旧 `vEl` touchstart 的 custom 守卫改为 `ownsTouch(ev.target) || (ev.target && ev.target.closest && ev.target.closest('#vCtl'))` (约 7825 行); 落在可见控制条 `#vCtl` 内的触摸不再进入 `tTracking`, 因此旧 touchend 不会调用 `step()`. 进度条自身的 Pointer Events 拖动/提交不变. 隐藏态控制条为 pointer-events:none/inert, 触摸目标仍为 video/stage, 旧逻辑只对 video 与其他非控制区生效.
- 独立实测 [实测] (4 个 120s 视频, ?player=custom, 361x794 触摸, 进度轨道宽 337px):
  - idx=0 从 75% 拖到 25% (dx=-168px): 拖动中气泡 `0:30`, t=10, idx=0; 松手后 idx=0, rel=browse/black.mp4, t=30, paused=true.
  - idx=0 从 25% 拖到 75% (dx=+168px): 松手后 idx=0, rel=browse/black.mp4, t=90, paused=true.
  - 切到 idx=1 (rel=browse/black2.mp4) 后从 25% 拖到 75% (dx=+168px, 首轮会翻回 idx0): 松手后 idx=1, rel=browse/black2.mp4, t=90, paused=true.
  - idx=1 从 75% 拖到 25% (dx=-168px, 首轮会翻到 idx2): 松手后 idx=1, rel=browse/black2.mp4, t=30, paused=true.
  - 事件序列仍为 pointerdown/touchstart(vCtlBuf) -> gotpointercapture(vCtlProg) -> pointerup/lostpointercapture(vCtlProg) -> touchend(vCtlBuf), 但 touchend 不再翻页.
  - 控制条空白行 (time 与 mute 间 gap 区域) 左滑 -90px: idx 保持 1, rel=black2.mp4, t=10, 不误翻页.
- 回归断言 [实测]: `test/playercontrols.mjs` 约 417-436 行新增触摸进度条 75%->25% 与 25%->75% 两条断言, 均校验 idx 不变且 t 约 30/90; 官方套件复跑 132 passed / 0 failed, 其中非视频区左滑仍翻页的既有断言继续通过.

### D2 已关闭: 自动隐藏态 HUD 不可见

- 代码 [读码]: `buildDom` 将 `#vCtlHud` 改为 `#viewer` 下与 `#vCtl` 平级的独立节点 (约 1261-1269 行), CSS 改为 `.vctl-hud` 系列 (position:absolute; z-index:6; opacity:0; transition), `.vctl-hud.show{opacity:1}`; `shouldAutoHide` 增加 `if (s.gesture && s.gesture !== 'idle') return false`; `snapshot` 增加 `gesture: gesture.phase`; `onVideoPointerDown` 在 pressed 时 `clearHideTimer()`; `onVideoPointerUp` 结束调用 `scheduleHide()`; `destroy` 同时移除 hud 节点; `resetState`/`hideHudNow` 仍清理 HUD 显隐. HUD 不再受 `.vctl` 根 opacity/visibility 影响.
- 独立实测 [实测] (播放中 muted, 等控制条自动隐藏后从视频中部右滑 1/4 宽):
  - 横滑前: dbg.visible=false, rootCls="vctl is-muted is-playing", rootOpacity=0, rootVis=hidden, paused=false, t=10.99, hudHidden=true.
  - 拖动中 (保持触摸约 260ms 后采样): dbg.visible=false, gesture="seeking"; rootOpacity="0", rootVis="hidden"; hudHidden=false, hudCls="vctl-hud show", hudOpacity="1", hudVis="visible", hudDisplay="block"; delta="+15s", time="0:25 / 2:00", t=11.50, idx=1. 同步截图显示居中 HUD `+15s / 0:25 / 2:00`, 屏幕底部无控制条, 与 `evidence/shots/mobile-361-swipe-hud-autohidden.png` 一致.
  - 松手后 200ms: idx=1, rel=browse/black2.mp4, t=26.18 (提交成功且未翻页), dbg.visible=false, rootOpacity=0, HUD 仍 show/opacity 1/visible.
  - 慢速拖动跨 3s 计时: 控制条可见且播放中开始横滑, 移动部分距离后保持不动 3.3s, 采样 dbg.visible=true, userVisible=true, gesture="seeking", rootOpacity="1", rootVis="visible", HUD show/opacity 1/visible, delta="+13s"; 松手后 t=25.57, idx=1, 控制条仍可见并按松手重新计时. 说明手势进行中不再被自动隐藏.
- 证据对照: `evidence/autohidden-hud.json` 的 during 字段 (ctlVisible=false, rootOpacity "0", rootVis "hidden", hudHidden=false, hudCls "vctl-hud show", hudOpacity "1", hudVis "visible", delta "+15s", time "0:25 / 2:00", cur 11.259) 与本次独立读数一致; afterCurrentTime 25.9075 与本次 ~26.18 同量级.
- 回归断言 [实测]: 约 453-466 行播放中自动隐藏后右滑, 断言根仍隐藏, HUD hidden=false, hudVis!=="hidden", hudOpacity>0.5, delta="+15s" 且提交 ~25s 不翻页; 复跑通过.

### D3 已关闭: HUD 松手即消失, 无淡出窗口

- 代码 [读码]: `onVideoPointerCancel` 开头 `if (!gesture || gesture.phase === 'idle') return;` 并校验 pointerId; 只有真正进入 cancel/cancel-seek 才 `hideHudNow()`, 之后 `scheduleHide()`; `onVideoPointerUp` 提交路径的 `fadeHud()` (500ms 定时器, 再 220ms hidden) 不再被紧随其后的 lostpointercapture 清除.
- 独立实测 [实测] (暂停在 10s, 控制条可见, 视频上右滑 +15s):
  - 拖动中: hidden=false, cls="vctl-hud show", opacity="1", visibility="visible", delta="+15s", time="0:25 / 2:00", t=10.
  - touchEnd 后采样 (相对松手时刻): 32ms, 174ms, 300ms, 458ms 均为 hidden=false, show=true, opacity="1", visibility="visible", t=25; 521ms 时 show=false, opacity="0", hidden=false; 821ms 时 hidden=true; 1010ms/1215ms 仍 hidden=true. HUD 在松手后约 0.5s 内保持可见, 随后淡出并在约 0.7-0.8s 隐藏, 符合"松手后约 0.5 秒淡出; 取消时立即收起".
  - MutationObserver: HUD show 类在松手约 500ms 后移除, 约 220ms 后 hidden=true; pointerup/lostpointercapture 同一时刻不再触发 hidden.
- 回归断言 [实测]: 约 469-480 行松手后 160ms 断言 HUD 仍 show/opacity>0/visible, 再等 900ms 断言已淡出/隐藏; 复跑通过.

### 非阻塞观察的处理情况

- `public/app.css` 末尾已补换行: 现场 435881 字节, 末 4 字节 125,10,125,10 (`}` LF `}` LF), 无 BOM, 全文 LF. [实测]
- 归档 README, docs/archive/README.md 新索引行, docs/current/BACKLOG.md 均已改为"已实施, 验收结论见 verdict.md"类措辞, 不再提前写已验收. [实测]
- report.md 实现摘要的全屏描述已改为实际实现 (容器全屏优先, 失败/不可用回退伪全屏; 原生 controls 回退路径由浏览器原生 controls 负责全屏), 不再宣称未实现的原生视频全屏最后兜底. [实测读文]
- evidence/README.md 的 Via 视口已改为整屏 361x794 CSS / WebView 页面视口约 362x651 CSS. [实测读文]
- evidence/README.md 末尾陈旧句已改为"最终 --iso 日志见 iso-full.log; 独立验收结论见 ../verdict.md". [实测读文]
- report.md 标题, 断言数 132, 最终完整 --iso 89/89 / 22m10s 已更新. [实测读文]

## 复核成立的其他部分 (第二轮复核/沿用首轮已核对事实)

1. 改动面 [实测 git status/diff]: 已跟踪文件仍仅 8 个变化: `public/index.html` (+1096/-3, 本次修订比首轮多 17 行), `public/app.css` (+63), `test/runall.mjs` (+1), `test/README.md` (+1), `test/selftest.js` (+3/-1, 仅 stub URL 为 `/?player=native` 与说明注释), `docs/current/ARCHITECTURE.md` (+1), `docs/current/BACKLOG.md` (+1), `docs/archive/README.md` (+1); `test/playercontrols.mjs` 新建; 任务包与归档目录为新增未跟踪. 未改 `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`. `public/index.html` 24352 行全部 CRLF, LF-only=0, 无 BOM; 所有改动/新增文本无 BOM; `git diff --check` exit 0. 未发现新增 `pcdebug`/`pcDbg`/`B3DEBUG`/`debugger`/`console.log`; 唯一新增 `console.warn` 为 custom 初始化失败回退提示.
2. 静态检查 [实测]: `node test/fwlint.mjs` 852 文件零全角; `node test/bomlint.mjs` 835 文件无 BOM; `node test/commentlint.mjs` 扫描 174 文件, 908254 字符, 违规 0 处; `node --check test/playercontrols.mjs` 与 `node --check test/selftest.js` exit 0.
3. 平台门控与 `v.controls=false` [读码 + 实测]: `detectPlayerMode` 对 Chrome/Android/iOS Chrome(CriOS)/iPhone/iPadOS/Safari/Firefox/无 PointerEvent/`?player=native`/`?player=custom` 分支与首轮一致且测试通过; 自建路径视频创建 `v.controls=(playerMode!=='custom')`, `setViewerControls` custom 分支只调 `setEnabled` 不写 `v.controls`; 其余赋值仅音频 `a.controls=true` 与 init catch 先切 native 再恢复. 未发现自建路径重新打开原生 controls.
4. 生命周期与清理 [读码]: 仍为 `showCurrent` 开头 reset -> unbind, 新 video bind, `closeViewer` -> onViewerClose; AbortController, hideTimer, HUD 两个定时器, rafPreview, rafId, dragging/dragState/gesture 均清理; 修订后 `destroy` 额外移除 hud 节点, `resetState`/`unbind` 隐藏 HUD; 未见明显泄漏.
5. 控制条, 键盘/焦点, 手势状态机, 全屏降级, 字幕上移/恢复 [读码 + 实测 + 读图]: 首轮已核对成立, 本次修订未触及这些路径的实质逻辑 (HUD 节点迁移与手势保持条件除外, 已复核); 132 条断言套件复跑通过, `mobile-794-landscape-lift/hidden`, `via-android-subtitle-lift/controls-hidden` 等既有截图未变, `subtitle-lift-metrics.json` 未改.
6. 测试可信度 [实测]: 本次复跑 `node test/runall.mjs --iso --only=playercontrols` -> 132 passed / 0 failed, 1m17s, exit 0; `--iso --only=selftest` -> 292 通过 / 0 失败, 1m26s, exit 0. 新增断言为真实触摸拖动/真实播放等待自动隐藏/真实时序采样, 非假绿: 首轮同夹具同方法实测 D1/D2/D3 均失败, 修订后全部通过, 且独立探针 (不依赖仓库测试代码) 得到相同结论.
7. 完整全量日志 [实测读取磁盘]: `evidence/iso-full.log` 已更新为修订后结果: 1333 行, 开始 2026/12/26 12:37:02, `COUNTS selected=89 passed=89 failed=0 skipped=0`, `SUMMARY 89/89 通过, 总耗时 22m10s`; 内含 `RESULT playercontrols: 132 passed / 0 failed`, `[ok] selftest 292 通过 / 0 失败`, `[ok] cssvar 8 通过 / 0 失败`, `[ok] e2e 34 通过 / 0 失败`; 无非零失败行. 完整全量本次未重跑, 为磁盘证据核对; `evidence/playercontrols-run.log` 现含 `RESULT playercontrols: 132 passed / 0 failed`.
8. 归档 [实测]: `docs/archive/2026-12-25-player-controls/` 文件仍在; 现场重算归档方案 archBytes=47009, archSha=16DC76EF57FE0ED146E41972E9F36F8FB1678CA3BD418CF823169C7905122EB9 仍与 manifest 一致; 首轮已用剥离 3 行归档头方式验证 origSha=C93DD1EA...9399 与 origBytes=46719 且与 plan.md 逐字节相等; `C:\Users\CyLin\Desktop\12.25` 仍不存在. 任务包 plan/brief/evidence 指标与磁盘一致.
9. 修订后的证据 [实测]: `evidence/shots/mobile-361-swipe-hud-autohidden.png` (722x1588, 62928B) 读图确认: 画面中央 HUD `+15s` 与 `0:25 / 2:00`, 视频区底部无进度条/无控制按钮; `evidence/autohidden-hud.json` 字段与独立探针读数相符.

## 非阻塞观察 (不构成退回, 建议提交前或后续修正文档数字)

- O1 文档数字仍有漂移: `docs/current/ARCHITECTURE.md` 与 `docs/current/BACKLOG.md` 的追加行仍写 "`test/playercontrols.mjs`(纯函数 + 临时实例 + headless Chrome, 124 断言)" / "(124 断言)", 现为 132; `report.md` 第 55 行仍写 "fwlint 851 文件零全角; bomlint 834 文件无 BOM", 当前为 852/835 (文件数随文档落盘递增); `report.md` 第 14 行摘要仍只写旧 touchstart "忽略落在视频上的触摸", 未提 `#vCtl` 豁免 (第 73 行修订记录已说明, 第 14 行可同步). 属非行为性文档漂移.
- O2 证据索引未同步: `evidence/README.md` 经检索不含 `autohidden` (0 处), 未列出新增的 `shots/mobile-361-swipe-hud-autohidden.png` 与 `autohidden-hud.json`; 该两项已由 report.md 第 63/74 行与 verdict.md 记录, 且文件实际存在并已复核. 首轮提到的 `desk-2line-l.png` 等 4 张 desk 截图仍不在 README 清单. 建议补列.
- O3 缓冲等待口径: `onWaiting` 只置 `buffering=true` 不重显已隐藏的控制条, 恢复 `playing` 后也不重显/重新计时; report.md 第 77 行已明确保留为已知非阻塞观察. 若后续需要与 plan 5.4.3 完整对齐, 可另行调整并在架构文档写明.
- O4 字幕/输入边界限制沿用首轮观察: 作者显式 line 的 cue 与手动字幕位置 (subNudge 非 null) 不参与自动上移, 控制条可见时仍可能与进度条重叠 (已声明"手动位置优先"); 折行估算对含 `<i>` 等标签的 cue.text 偏保守 (只会偏高不会压条); 旋转时未主动取消手势, 依赖浏览器 pointercancel; 桌面滚轮落在自定义控制条上仍触发旧 vEl wheel 翻页; 原生视频全屏最后兜底未实现 (report.md 已改为与实际实现一致). 以上均非本轮阻塞项.
- O5 `status.md` 第 7 行 "复核者待指派" 与第 22 行 "独立复核尚未完成" 为提交前状态记录; 复核通过后由 lead 更新为 passed 即可.

## 要求修订

无阻塞修订要求. D1, D2, D3 已关闭; 上述 O1-O5 为非阻塞文档/边界观察, 建议在提交前顺手修正 O1, O2, O5.

## 复核结论

[PASS] 接受. 首轮 RETURN 的 D1-D3 已修复并经独立实测复核关闭; 修订后 playercontrols 132/0, selftest 292/0, 全量日志 89/89 (22m10s), 静态检查通过, 无阻塞缺陷. 可按用户 2026-12-26 授权与 lead 计划, 使用显式路径提交推送 T-20261226-01 相关文件, 并将 status 更新为 passed.
