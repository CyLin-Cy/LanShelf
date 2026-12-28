# T-20261227-01 实施报告

任务编号: T-20261227-01
报告类型: 实施完成报告 (独立复核 [PASS], 完整隔离全量回归 93/93 通过)
基线提交: d30729d (T-03/T-04 与桌面 12.26 归档改动作为已通过前置改动存在于工作区, 未提交)
最后更新时间: 2026-12-27

## 1. 修改文件

生产代码:
- `public/index.html`
  - `window.PlayerControls` 新增 T-20261227-01 纯函数: `videoContentRect(stageRect, videoWidth, videoHeight)`, `subtitleGeometry({contentRect,barRect,topBarRect,blockH,p,gap})`, `normalizeSubPos`/`stepSubPos` (0-100 步长 5 默认 0), `normalizeSubFont`/`stepSubFont` (50-300 步长 10 默认 100), `subtitleFontPx` (min(w,h)*5%*x/100); 导出到 `window.PlayerControls` 与 `_const`.
  - 删除: `cueLiftLine`, `getLiftPx`, `refreshLift`, `applySubStyle`, `resetCuePosition`, `applyRestingCue`, `measureText`, `SUB_LINE_*`, `SUB_FONT_PRESETS`, `SUB_FONT_NAME`, `subPref`, `subFont`/`subNudge` 变量; `syncVisible`/`destroy` 不再回调 `onVisibilityChange` 作为字幕信号.
  - 字幕状态: `subPos` (0-100) 与 `subFontSize` (50-300, 启动从 `fb-sub-font-size` 读取并容错) 取代 `subNudge`/`subFont`; `subNudgeText` -> `p%`; `subFontText` -> `x%`; `subFontChanged` (x !== 100), 新增 `subPosChanged` (p !== 0); `loadVideoSubPrefs`/`saveVideoSubPrefs`/`beginVideoSubPrefs` 改用 `{t,o,p}`, 不读取旧 `n`, 不做迁移; 新增 `saveSubFontSize`/`stepSubFont`/`resetSubFont`/`setSubFont(x)`; `nudgeSubLine`/`resetSubLine` 改为百分比步进/复位 (原生回退模式直接 return, 不写 p); `applySubFont` 写 `--cue-font-size: x%` 并触发自绘层刷新; `refreshSubtitleLayer` 转发到 `playerGlue.refreshSubOverlay`.
  - 菜单 `renderSubMenu`: 位置行仅在 `playerMode === 'custom'` 输出 (`字幕位置` 读数 `p%` + `[↓ ↺ ↑]`, `aria-pressed` 仅 p===0 为 true); 大小行标题 `字幕大小`, 读数 `x%`, 三格 `[ - | ↺ | + ]` (data-subf=dec/reset/inc, 复位 aria-pressed 仅 100% 为 true); 位置/大小都是动作按钮, 不再有 `menuitemradio`/`aria-checked`; `syncSubMenu` 就地改读数, `.k` 强调色与 aria-pressed; `pickSubItem` 分派 `resetSubLine`/`nudgeSubLine`/`resetSubFont`/`stepSubFont`; 延迟行保持不变 (`-0.5s | ↺ | +0.5s`).
  - `attachSubTrack`: 自建模式 `track.mode='hidden'`, 原生回退 `showing`; load 回调重做基线/延迟/刷新浮层并调用 `playerGlue.rebindSubTrack()`; 移除 `setTimeout(refreshLift, 60)` 与 `__playerLiftSuspend`.
  - `clearSubTrack`: 额外调用 `playerGlue.hideSubOverlay()`; `showChooseDialog` 隐藏浮层, `hideChooseDialog` 刷新浮层; `closeViewer` 清理浮层; `playerGlue.onViewerCloseGlue` 清浮层.
  - `playerGlue` 新增自绘字幕层控制器 (在 IIFE 内, 不增加顶层函数): `ensureSubLayer` (`#vSubLayer`/`.vsub-block` 挂 `#viewer`), `hideSubOverlay`, `subOverlayAllowed`, `appendCueRich` (`cue.getCueAsHTML()` 的受限片段, 不可用/抛错回退 `textContent`), `renderSubContent` (文本签名去重, 每条 cue 独立 `.vsub-cue`, 空文本不输出), `layoutSubOverlay` (`videoContentRect` -> contentRect viewer 局部坐标, `barRect`/`topBarRect` 相对 viewer, `subtitleFontPx` + `subtitleGeometry` 得 bottomPx/maxWidth; 只读布局, 不读 controls 可见性), `refreshSubOverlay`, `onSubTrackCueChange`/`onSubVideoTime`/`onSubVideoSeek`/`onSubVideoMeta`/`onSubVideoEmptied`, `bindSubEventsOnce` (window resize/orientationchange, document fullscreenchange/webkitfullscreenchange), `bindSubVideo` (timeupdate/seeking/seeked/loadedmetadata/resize/emptied + ResizeObserver), `rebindSubTrack`, `ensureSubLayerReady`; `createController` 的 `onLayoutChange` 仅调用 `layoutSubOverlay`, 不再注册 `onVisibilityChange`; 导出 `refreshSubOverlay`/`layoutSubOverlay`/`hideSubOverlay`/`rebindSubTrack`/`bindSubVideo`/`_subDebug`.
  - `applySubFont()` 启动时写 `--cue-font-size: 100%` (或读取值).
- `public/app.css`
  - 追加 `.vsub-layer` (absolute, display:none, pointer-events:none, `z-index:1`), `.vsub-layer.show{display:block}`, `.vsub-block` (居中, `bottom` 由 JS 写, `max-width` 由 JS 写, `white-space:pre-wrap`, 行高 1.222, `color/background/text-shadow` 复用 `--cue-*`), `.vsub-cue` 分块, `b/strong/i/em/u` 样式; `#viewer.pc-custom video::-webkit-media-text-track-container{display:none !important}` 与 `::-webkit-media-text-track-display{...}` (S11); `.vmenu .vseg>button[aria-pressed="true"]::before{display:none}`; `prefers-reduced-motion` 禁过渡.
  - 更新 `.vseg` 注释为 T-20261227-01 三行动作控件口径.
- `public/parts.json`: 由 `node tools/dev/parts.mjs` 重新生成 (733 项: home 90/set 352/both 291). 增: normalizeSubFont/normalizeSubPos/refreshSubtitleLayer/resetSubFont/saveSubFontSize/stepSubFont/subPosChanged; 删: applySubStyle/resetCuePosition/subPref.

测试:
- `test/subtitlepos.mjs` (新增, 76 断言, 含 D1 回归与按钮 label 断言): Part A 纯函数 (contentRect 16:9/4:3/竖屏/窗口留黑/自然尺寸 0; subtitleGeometry B/T/N/travel/bottomPx/p=0/100/50/块高于安全区; normalize/step pos & font; fontPx); Part B 隔离实例+headless Chrome (三行菜单标题/按钮; 位置 0->100 与 100 夹住, ->0 与 0 夹住/复位; 大小 100->300 与 300 夹住, ->50 夹住/复位/焦点留在按钮; 伪全屏 1000x600 的 contentRect 几何与 p=0/p=100; 底栏 3s 隐藏和鼠标唤醒前后浮层矩形 0px; 300% 90px 不出画面; 竖屏浮层跟随 contentRect 宽度/左边; 白名单富文本 i/b/u 与 XSS script/img 不建节点不执行; fb-sub-font-size 存值 250 与 113->110, 旧 fb-sub-font=l 不读, 旧 fb-vsub n=3 不迁移; ?player=native 原生回退隐藏位置行且已存 p=25 不被改写, track.mode=showing 无自绘浮层, 切回 custom 恢复位置行显示 25%; 全程 pageErrors=[]).
- `test/playercontrols.mjs`: 删除 cueLiftLine 6 条断言; 新增纯函数断言 (videoContentRect/subtitleGeometry/normalize/step/fontPx, 含 props 导出检查); B3 段由"原生 cue 负值上移"改为自绘字幕层断言 (可见/文本/原生 cue 保持 line auto+snap true; 底栏隐藏前后与唤醒后矩形 0px; 字号 100->130 高度增长且底边不变; 位置 +5% 与复位); 结果 142 通过 / 0 失败.
- `test/playerstage.mjs`: SNAP 增加 `subLayer`/`subBlock` 矩形与 shown/text; 全屏与伪全屏字幕段改为断言自绘浮层显示, 底栏隐藏和唤醒前后矩形不变, cue.line=auto; 结果 191 通过 / 0 失败.
- `test/selftest.js`: SUB_PROBE3 改为 T-20261227-01 模型; 因 selftest 固定跑 `?player=native`, 位置断言按 S7 改为原生回退隐藏位置行且位置控制器不改写 (nudgeSubLine 不生效); 字号断言 x=100/130/120/300/50/非法100/150 与 --cue-font-size; 点菜单 + / - / ↺ 走 stepSubFont/resetSubFont; MENU_PROBE2 字号段改 `aria-label="字幕大小"` 与 `[data-subf]` 动作格; 尺寸段 segs 由 3 行改 2 行 (延迟+大小) 并锁定 `-|↺|+`; 断点/极窄断言适配; 结果 288 通过 / 0 失败.
- `test/runall.mjs`: ui 分组加入 `subtitlepos`; SUITES 加入 subtitlepos 条目 (note 说明); playercontrols/playerstage/playmodes 的 note 未改文字口径 (历史说明).
- `test/README.md`: 更新 playercontrols/playerstage 描述; 新增 subtitlepos 行.

文档:
- `docs/current/ARCHITECTURE.md`: 追加 T-20261227-01 条目 (自绘字幕层, contentRect 几何, S7/S8/S11/S12, 存储与回归).
- `docs/current/BACKLOG.md`: 追加 T-20261227-01 收口条目.
- `docs/work/T-20261227-01/plan.md`: 桌面定轨计划原文副本 (仅全角顿号按仓库门禁归一为 ASCII 逗号).
- `docs/work/T-20261227-01/brief.md`, `status.md`, `report.md`, `evidence/*`.

## 2. 关键实现与决定

1. **自绘层位次**: `#vSubLayer` 作为 `#viewer` 直接子节点 (与 `#vStage` 同级), `z-index:1`, 视频之上, `.vctl` (4) / `.ov-top` (2) / `.nav` (3) / `.ov-link` (5) / `#vChoose` (9) / `.vmenu` (60) / HUD (6) 之下; `pointer-events:none` 不拦截任何操作; `#vStage.innerHTML=''` 不会清掉它.
2. **几何**: `contentRect = videoContentRect({0,0,vr.width,vr.height}, videoWidth, videoHeight)` 然后加到 `video` 在 viewer 内的 left/top; `subtitleGeometry` 内 `cBottom=cTop+ch`; `bottomOverlap=max(0, cBottom - bar.top)`, `topOverlap=max(0, topBar.bottom - cTop)`; `B=overlap?overlap+GAP:GAP`, `T=overlap?overlap+GAP:0`, `N=contentH-B-T`, `travel=max(0,N-blockH)`, `bottomPx=B+travel*p/100`, `maxWidth=contentW*0.9`. 所有 rect 传 viewer 局部坐标, 避免 fixed/scroll 偏移.
3. **只读布局**: `layoutSubOverlay` 只调用 `getBoundingClientRect` / `video.videoWidth|videoHeight`, 不读 `isControlsVisible`/`.show`; `onVisibilityChange` 从 `createController` 回调和 `syncVisible` 中移除; 因此底栏/顶栏显隐不会触发任何重排.
4. **字号**: `subtitleFontPx(vr.width, vr.height, subFontSize)` 使用舞台 (`video` 渲染盒) 短边, 不随 `contentRect` 缩小; `line-height:1.222`; `fontPx` 直接写 `subBlock.style.fontSize`, `--cue-font-size` 写 `subFontSize%` 供原生回退与预览.
5. **S7 原生回退**: `renderSubMenu` 仅在 custom 输出位置行; `nudgeSubLine`/`resetSubLine` 在 `playerMode !== 'custom'` 直接 return; `subOverlayAllowed`/`refreshSubOverlay` 在非 custom 不创建/不显示浮层; `fb-vsub` 的 `p` 在原生模式加载但不写回.
6. **S8 白名单富文本**: `appendCueRich` 调用 `cue.getCueAsHTML()` 得到 DocumentFragment, 直接 append 到 `.vsub-cue`; 不使用 `innerHTML`; `getCueAsHTML` 不存在或抛错时 `target.textContent = cue.text`; 文本签名基于 `cue.text` 避免重复写 DOM. `<c>/<v>/<lang>/<ruby>` 作为惰性节点保留, 无额外样式.
7. **S11 双保险**: 自建模式 `track.mode='hidden'`; 同时 CSS `#viewer.pc-custom video::-webkit-media-text-track-container/display{display:none !important}`; 原生回退为 `track.mode='showing'`, CSS 不进 `.pc-custom` 不生效 (`#viewer` 在自建模式才有 `.pc-custom`, 由 `createController.mount()` 加上, 非 `?player=native`).
8. **不迁移**: `loadVideoSubPrefs` 只读 `p` (经 `normalizeSubPos` 容错, 缺失/非法->0); 旧 `n` 不读不写; `fb-sub-font-size` 启动读取经 `normalizeSubFont`, 非法->100; 旧 `fb-sub-font` 不读; 旧记录写回时只写 `{t,o,p}`.
9. **兼容 ID**: 保留 `#vSubLayer` 为浮层 ID (与 `#vSubMenu` 区分), `.vsub-block`/`.vsub-cue` 类名; 原生回退不创建 `#vSubLayer`.
10. **内存/事件**: `bindSubEventsOnce` 只挂一次 window/document 监听; `bindSubVideo` 用 `subVideoBound` 防重复绑定, `ResizeObserver` 断开旧的再观察; `rebindSubTrack` 先 remove 再 add `cuechange`; `hideSubOverlay` 清空 `subBlock.innerHTML` 与 `subTextSig`.

## 3. 实际执行的检查 [实测]

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| `node test/subtitlepos.mjs` | 76 passed / 0 failed, exit 0 (60.5s, 含 D1 回归) | 首轮 65/5 / 70/0 (测试问题), 复核 D1 修复后新增 C7 回归与按钮 label 断言 -> 76/0; 证据 evidence/subtitlepos-post-d1.log |
| `node test/playercontrols.mjs` | 142 passed / 0 failed, exit 0 (~77s) | 首轮 141/1 是测试误用 stepSubFont(3) (应为 3 次 stepSubFont(1)), 修正后 142/0 |
| `node test/playerstage.mjs` | 191 passed / 0 failed, exit 0 (~196s) | 全屏/伪全屏自绘层断言通过 |
| `node test/selftest.js` | 288 PASS / 0 FAIL, exit 0 (~86s) | 首轮 279/13 (旧位置断言 + 原生回退 2 行尺寸 + 伪元素判据), 适配后 288/0 |
| `node test/partlint.mjs` | 3 项通过, 0 违规 | parts.json 733 项; 重新生成与手改一致 |
| `node test/fwlint.mjs` | 882 文件, 零全角, exit 0 | 含任务包/文档 |
| `node test/bomlint.mjs` | 865 文件, 无 BOM, exit 0 | |
| `node test/commentlint.mjs` | 0 违规 | |
| `node test/runall.mjs --only=doc` | (在任务包最终成文后复跑, 见 evidence) | 需在报告落盘后复跑一次确认 6/6 |
| `git diff --check` | exit 0 | |
| `node --check` | index.html 3 个 script 块 + subtitlepos/playercontrols/playerstage/selftest 全 0 | |
| 完整 `node test/runall.mjs --iso` | 待复核后执行并回写 | 计划约 30+ 分钟 |

## 4. 未解决边界与残余风险

1. 本机自动化 Chrome 对 `requestFullscreen` 仍返回 not granted, 全屏用 `.vfs-native` 状态垫片与伪全屏覆盖; 原生全屏真实观感建议发布前在正常桌面 Chrome 人工确认.
2. Android 模拟器 `OnePlus_Ace5` 内 Via / WebView 124 未实测: `mode='hidden'` 下 `activeCues` 与 `getCueAsHTML()` 的持续更新, 以及 `::-webkit-media-text-track-container` 私有选择器行为未在真机/模拟器验证; 计划 6.2 备选 (showing + CSS 隐藏 + 定时轮询) 未启用, 仅本机 Chrome 159 验证. 如后续要加移动端验收, 需按 AGENTS 全局记忆启动 AVD 复测.
3. 原生回退模式下 `--cue-font-size: x%` 的百分比基准是浏览器默认 cue 字号, 自绘层基准是舞台短边 5%; 数值与相对语义一致但像素不逐像素相等 (设计如此).
4. `x%` 字号在 300% + 3 行 + 361px 横屏时 `blockH` 可能接近/超过安全区 `N`, 此时 `travel=0`, 底部贴 `B` 并可能顶部裁切; 属计划兜底口径, 未在极小横屏 320x360 逐项跑 (subtitlepos 测 300% 两行 1000x600 不出画面).
5. `parts.json` 由生成器重生成, 变更仅字幕相关函数; 未改其它顶层函数归属.
6. VTT `<c.class>`/`<v Speaker>`/`<lang>`/`<ruby>` 按惰性节点保留, 不提供视觉样式; `<img>`/`<script>` 在 VTT cue 中不被 getCueAsHTML 生成节点 (测试已验证 script/img=0), 若未来改用自写解析器须保持白名单.
7. 报告成文后 `runall --only=doc` 与完整 `--iso` 结果待补 (见第 6 节).
8. 未执行 git commit / push (按要求).

## 5. 独立复核

- 复核者 t0127-reviewer 首轮实测发现阻塞项 D1: 错误/取消卡出现时 `#vSubLayer` 残留旧字 (showViewerCard/showPhase/finalFail 未隐藏浮层; 浮层只监听 timeupdate/seeking/seeked/loadedmetadata/resize/emptied, 未监听 error; refreshSubOverlay 的 dbgErr 分支在 error 时不触发).
- D1 修复 (2026-12-27):
  1. `showViewerCard()` 末尾调用 `playerGlue.hideSubOverlay()` (覆盖 fail/cancel/refused 卡).
  2. `showPhase()` 顶部调用 `playerGlue.hideSubOverlay()` (converting/cancelled/refused/off 全隐藏); `loadeddata` handler 在 `showPhase('off')` + `setViewerControls(true)` 后调用 `playerGlue.refreshSubOverlay()` 恢复.
  3. `bindSubVideo` 增加 video `error` 监听 -> `onSubVideoError()` -> `hideSubOverlay()` 立即清空; `playerGlueBlocked()` 增加 `#vCancelled.show`; `subOverlayAllowed()` 增加 controller `_debug().error` 检查 (refresh/layout/ResizeObserver 在错误或卡片态不恢复浮层).
  4. `syncSubMenu` 就地更新位置/大小按钮的 `title` 与 `aria-label` (含当前 x%).
  5. `#vToast` 增加 `z-index:6` (位于 `.vsub-layer` z-index:1 之上, 在 300% 高位置时提示条不被浮层压住).
- D1 回归断言 (test/subtitlepos.mjs C7): 卡片显示 -> 浮层 hidden 且文本清空; 卡片可见时 video resize 不复活; `hideViewerCancelled()` + `refreshSubOverlay` 恢复原字幕; video 派发 error 事件立即隐藏.
- 复核者 D1 修复后独立复测与最终 verdict 结论: **[PASS] 接受** (verdict.md, 2026-12-27 20:38 +08:00, 192 行, 无未关闭阻塞项). 独立复测: synthetic error 与真实网络 error (事件序列 waiting,error, 无 emptied) 两条路径卡片显示时 layerShown=false, overlayText="", 点 再试一次 约 450ms 后 layerShown=true 恢复当前 cue; 修复后独立复跑 subtitlepos 76/0 (60.5s), playercontrols 142/0 (77.4s), selftest 288/0 (85.5s), playerstage 191/0 (196.5s); 静态全绿; 临时探针已清理.
- 首轮复核确认通过的核心点 (复核者已实测): subtitlepos 70/0, playercontrols 142/0, selftest 288/0, 静态门禁全过, parts.json 生成器复跑 SHA-256 一致, 事件监听计数 4 轮切轨/切视频零增长, S11 强制 showing 与 hidden 截图 SHA-256 相同.
- 非阻塞附注 (复核者 verdict 第 5 节 N1-N7): 300% + 3 行短字幕在竖屏手机全屏 390x844/361x794/320x568 下 blockH 214.45/198.52/175.92 略大于安全区 N 213.38/197.06/174, travel=0, 顶部被浮层裁切 1.08/1.45/1.92px; 长文本换行多行按兜底裁切; custom 启动 `applySubFont()` 创建空 `#vSubLayer`; 原生回退不创建.

## 6. 收口待办

- 复核者复审 D1 后最终 verdict: [PASS] 接受 (docs/work/T-20261227-01/verdict.md, 2026-12-27 20:38 +08:00; 无未关闭阻塞项).
- 完整隔离全量回归 [实测]: `node test/runall.mjs --iso` exit 0, COUNTS selected=93 passed=93 failed=0 skipped=0, SUMMARY 93/93 通过, 29m33s, 运行时间 2026-12-27 20:39:28 至 21:09:02 +08:00 (evidence/iso-full.log); 运行前模拟器关闭, 运行后已还原 docs/work/T-20261224-01/shots 与 docs/work/T-20261224-02/shots (12+29 文件), 临时 lanshelf-iso-* 目录已清理.
- 本报告与 status.md 已回写最终结果; 未执行 git commit / push (按要求).
- 定向隔离回归 (D1 修复后) [实测]: `node test/runall.mjs --iso --only=subtitlepos,playercontrols,playerstage,selftest` exit 0, COUNTS selected=4 passed=4 failed=0 skipped=0, SUMMARY 4/4 通过, 6m60s (subtitlepos 76/0, playercontrols 142/0, playerstage 191/0, selftest 288/0); 日志 evidence/targeted-iso-post-d1.log.
