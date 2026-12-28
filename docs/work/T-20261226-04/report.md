# T-20261226-04 实施报告

任务编号: T-20261226-04
报告类型: 实施完成报告 (待独立复核)
基线提交: d30729d (T-03 成果与本次改动均在工作区, 未提交)
最后更新时间: 2026-12-27

## 1. 修改文件

生产代码:

- public/index.html
  - window.PlayerControls 模块新增 T-20261226-04 纯函数与常量: MODE_IDS, MODE_ICON, MODE_LIST, normalizeMode, readStoredMode, writeStoredMode, shuffleCopy, shuffleReset, shuffleNext, videoQueueIndices, modeMenuHtml; 导出到 window.PlayerControls.
  - createController: 新增 mode/modeOpen/naturalEndCount/seekEnded/autoAdvance 状态; buildDom 在 #vCtlMute 与 #vCtlFs 之间插入 #vCtlMode (图标 span + 四字 label + 11px 折角 svg.vcaret), 在 #vCtl 末尾追加 #vCtlModeMenu (.vmenu.ov-modemenu, role=menu aria-label=播放模式, 五个 role=menuitemradio 按钮).
  - 模式按钮渲染/切换: renderModeButton, syncModePanelSelection, applyMode (只写 localStorage fb-play-mode 并回调 onModeChange; 不写 toast/HUD/announce, 不动 video); 面板 openModeMenu/closeModeMenu/toggleModeMenu/placeModeMenu (复用 window.placeMenu, 带 6px/8px 夹取兜底); 面板内键盘循环/Home/End/Enter/Space/Esc/Tab; 外部 pointerdown 关闭并设置 suppressClickUntil 防止视频误暂停; 打开时调用 onModeMenuOpen 收起其它面板与瞬时提示.
  - snapshot().menuOpen = menuOpen || modeOpen (T-03 overlay hold 保持原语义, modeOpen 独立); _debug() 追加 overlayHold, naturalEndCount, seekEnded, mode/modeOpen/autoAdvance.
  - 自然结束防重与 quiet auto-next: onEnded 加 ended/video.ended/error 守卫, 通过可选 opts.willAutoContinue 在 ended 同步前识别自动续播; onTime/onEnded 共用守卫; onSeek 设置 seekEnded (手动拖到末尾或拖回); onPlay 清 seekEnded; autoAdvance 为真时 resetState/bind/onReady/onPlay/onEmptied/setEnabled(true) 不把 userVisible 置 true; showControls/toggleControls/togglePlay/toggleMute/onVideoPointerDown/onProgDown/viewer pointermove/wake 清除 autoAdvance; onError 关闭模式面板 (独立复核 N2 指出 setEnabled(false) 当时未关闭, 收口后已补上, 见第 6 节); onViewerClose/destroy 清 autoAdvance.
  - resetState 隐藏模式面板并复位 modeOpen/aria-expanded; 新增公开 API getMode/setMode/openModeMenu/closeModeMenu/toggleModeMenu/isModeMenuOpen/setModeOpen/setAutoNext.
  - 顶栏 #vDownload/#vSub HTML 改为 .ov-open.ov-act + 16px 线性 svg (.ov-ico 放在两个文字 span 之外), 保留 .ov-open-full/.ov-open-short 供 applySubsInfo 写 textContent; #vOpen 未改.
  - 主脚本: showCurrent(opts) 开头按 opts.reason==='auto' 调 setAutoNext; openViewer 重置随机袋; step 调 onManualNav 重建随机袋; closeViewer 清袋; showOpenLink/showChooseDialog/vSubBtn 打开时关闭模式面板; showChooseDialog 的 #vcUse 点击先 wake() 再走原 onUse (用户确认后恢复控件可见); closeAllMenus 关闭模式面板 (不 return); vEl wheel 对 #vCtlModeMenu 直接放行不翻页.
  - playerGlue: 新增 modeBag, modeOf, videoQueue, resetBag, onModeChange, onManualNav, onViewerCloseGlue, dismissTransientForMode (hideSubHint + 清 vOpenToastT + 收 #vHint, 不碰 #vPct; 同时 closeSubMenu/hideOpenLink), replayCurrent, currentVideoEntry, willAutoContinue, onNaturalEnded (stop/one/order/list/shuffle 分发, 单视频回退, 自动下一部走 showCurrent({reason:'auto'}) 后 subHint('即将播放下一部', 1500)); init 注入 onNaturalEnded/willAutoContinue/onModeChange/onModeMenuOpen; 返回对象追加胶水方法. 未新增主脚本顶层 function 声明.
- public/app.css
  - :root 新增 --accent-line:rgba(126,184,255,.5); html[data-theme="light"] 新增 --accent-line:rgba(47,122,229,.5).
  - 末尾追加 T-04 规则块: .ov-open.ov-act 系列 (主页 .btn 实底/描边/圆角 9/高 29/内距 11/间距 6/13px 400; :not([hidden]) inline-flex; 显式 .ov-open.ov-act[hidden]{display:none}; hover/focus bg3+line-hover+fg; .on 淡蓝 .19/.4/#eef6ff/#8fc4ff 与 .on:hover .27+accent-line+白字; [aria-expanded=true] 主页按下态; .on[aria-expanded=true] .22+var(--acc)+#eef6ff 含 hover; <=720px padding 0 9px/gap 5px).
  - .vctl .vctl-mode 系列 (112x32, 圆角 8, gap 6, padding 0 6, 12.5px/500, 默认透明 ghost, hover .16, 激活 .19/.4/#eef6ff/#8fc4ff, hover .27+accent-line+白字, 展开 .16+var(--acc)+#e6ebf2, 激活展开 .22+var(--acc)+#eef6ff 含 hover 不被覆盖; 折角 11x11 默认 opacity .75/向下, 展开 rotate(180deg)/opacity 1; label 固定 4em 左对齐).
  - .vmenu.ov-modemenu 面板 (pointer-events:auto, width max-content, max-width min(260px,100vw-24px), overflow-y auto, 子项 flex:0 0 auto, 图标 20px 继承行色; 复用 .vmenu 既有选中态: 左缘 2px var(--acc) 竖条 + 600 加粗, 无整行底色/勾选).
  - <=720px: 模式按钮 44x44 纯图标 (label/caret display:none, 图标容器 22x22, 底栏 gap 6px, time margin-left 0), 模式面板行高 44px; (hover:none) 还原触屏默认/激活态; prefers-reduced-motion 下模式按钮与折角去过渡.
- test/playmodes.mjs (新建): Part A 纯函数 39 断言 + Part B 真实隔离实例与 headless Chrome 295 断言, 合计 334 断言. 夹具由 ffmpeg 现场生成: a/b/c/d.mp4 (3s), hold/l1,l2.mp4 (20s, l1 带外挂 srt), sub/child.mp4, tr/a.mp4 + b-needs.mkv (H.264 MKV) + c.mp4, fail/x1,x2,x3.mp4, wrap/0-pic.png + v1,v2.mp4, pic.png, tone.m4a, a.zh-1.srt. 端口 PLAYMODES_PORT(8982) / PLAYMODES_CDP_PORT(9422), 临时 DATA/CACHE/LOGS/LOCALAPPDATA, 结束时清理.
- test/runall.mjs: SUITES 在 playerstage 后新增 playmodes 条目; GROUPS.ui 末尾追加 'playmodes'.
- test/README.md: 套件表 playerstage 行后新增 playmodes.mjs 行.
- docs/current/ARCHITECTURE.md: 第 7 节前端边界末尾追加 T-20261226-04 契约段.
- docs/current/BACKLOG.md: 末尾追加 T-20261226-04 收口记录.
- docs/work/T-20261226-04/report.md, evidence/*.log.

未修改: server.js, src/**, config/**, logs/**, public/parts.json, PROJECT-MAP.md, 既有测试文件 (playercontrols/playerstage/playdecode/selftest/e2e/cssvar 等); 未执行 git commit / git push.

## 2. 关键实现与决定

1. 模式与顺序: 五个 id stop/one/order/list/shuffle 对应 播完停止/循环播放/顺序播放/列表循环/随机播放; 默认 stop. 按钮位于静音与全屏之间; 图标使用计划 §4.1.14 的五套 20px SVG (播完停止为实心三角+竖条, 循环播放环形箭头+数字1, 顺序播放三行列表+下箭头, 列表循环无数字环形箭头, 随机播放交叉箭头).
2. 面板: 完全复用 .vmenu 外观与 placeMenu; 无可见标题/说明小字/分隔线/勾选/整行底色; 选中态为左缘 2px var(--acc) 竖条 + 600 加粗. 面板颜色来自主题变量 (暗色 #151a21, 浅色跟随 light 主题变量); 桌面 116x174, 移动 116x234.
3. modeOpen 独立于 T-03 menuOpen: snapshot().menuOpen 聚合两者; setMenuOpen 语义不变; 模式面板打开时 showControls() 固定整层控件, 关闭时 syncVisible 重新计时; 字幕菜单/外部直链面板/转码选择屏与模式面板互斥; 关闭字幕菜单不会误清模式面板, 反之亦然.
4. 自然结束一次性: 控制器 ended 标记 + video.ended 检查 + error 守卫; onEnded 与 onTime 共用; seekEnded 由 seeking/seeked 按 currentTime >= duration-0.05 设置, 仅 play 事件清除; 手动拖到末尾只进入重播态不触发回调; 迟到/合成的 ended 与旧 video 元素的 ended 均被忽略. naturalEndCount 仅在真正调用 onNaturalEnded 前自增.
5. 队列: videoQueueIndices(viewer.list) 只取 !dir 且 kind==='video' 的索引, 保持当前显示顺序与过滤快照; 不递归,不扫描,不跨目录. 重新打开灯箱按新显示顺序 (含降序排序与自定义快照) 重新取队列; 随机袋不持久化.
6. 随机袋: shuffleReset 把当前视频视为本轮已播并洗牌其余; shuffleNext 过滤陈旧/重复/当前项, 一轮耗尽时重洗整条队列并保证新首部不等于刚播完项; 单视频由胶水回退为循环当前 (order 为停止); 手动 step 后以新当前为起点重建; 切到 shuffle/重开灯箱/切换模式按设计重置; 随机模式下手动导航仍按原列表顺序与边界 (含跨越图片/音频).
7. quiet auto-next: 自动下一部/循环重播时控制器保持 userVisible=false, 新视频 bind/onReady/onPlay/onPlaying/setEnabled(true) 均不强制唤回整套控件; 窗口态底栏保持隐藏, 全屏视频保持 .vchrome-hidden 且 root inert; 仅 subHint 短暂显示 即将播放下一部 1500ms. 用户鼠标移动/轻点/键盘/拖进度/播放/静音/全屏切换/openModeMenu 等真实交互清除 autoAdvance 并恢复整层; 手动 step/openViewer/switchAudio 等非 auto 的 showCurrent 置 false; 关闭灯箱/出错/暂停按 resolveVisible 规则保持可见.
8. 与 lead 口径的一处实现取舍: lead 列表中提到 setEnabled(true) 清除 autoAdvance; 实测现有加载流程在每次视频 loadeddata 时都会调用 setViewerControls(true) -> setEnabled(true) (含自动下一部的新视频). 若在 setEnabled(true) 清标志并置 userVisible=true, 自动下一部就绪时会立刻唤回整套控件, 与 quiet 目标冲突. 因此实现为: setEnabled(true) 在 autoAdvance 为真时保持安静 (不清标志, 不置 userVisible); 真正的用户交互按列表清除 autoAdvance; 转码/音轨选择屏的用户确认路径在 #vcUse 点击处理器中先调 wake() (清除 autoAdvance 并恢复可见), 随后沿用现有 waitRemux/loadeddata -> setEnabled(true) 可见流程. playmodes B4 chooser 用例实测: 自动进入选择屏不确认, 点击 #vcUse 后恢复可见并正常播放/继续连播.
9. 循环播放 (one) 与单视频 list/shuffle: 控制器 onEnded 通过 willAutoContinue 查询在 syncVisible 之前置 autoAdvance, 随后同一任务内 replayCurrent 让新播放保持安静; 未引入第二套播放器或延时定时器.
10. 顶栏按钮: 仅 #vDownload/#vSub 加 .ov-act/.ov-ico; applySubsInfo 仍只写 .ov-open-full/.ov-open-short 的 textContent, 图标在 span 之外不被清掉; 下载始终中性实底, 字幕 .on 与 .on+展开保留淡蓝/深蓝强调, 未开启展开用主页按下态; #vOpen 保持原胶囊. 展开默认态文字用 #e6ebf2 (暗色下等于 var(--fg)), 使浅色主题下暗色控制条上仍可读; 面板/激活色仍按计划使用主题变量.
11. 无切换 toast/HUD; 打开面板收起 #vToast/#vHint 与 vOpenToast 定时器, 但不清 #vPct 转码进度; 面板打开期间瞬时提示不会遮挡面板.
12. 未新增主脚本顶层 function 声明 (新逻辑全部在 PlayerControls 模块,playerGlue IIFE 内部与既有函数体内); partlint 通过.

## 3. 实际执行的检查 [实测]

| 检查 | 结果 |
| --- | --- |
| node --check test/playmodes.mjs | 退出 0 |
| node test/playmodes.mjs | 退出 0, RESULT playmodes: 334 passed / 0 failed (evidence/playmodes-final.log) |
| node test/playercontrols.mjs | 退出 0, RESULT playercontrols: 132 passed / 0 failed (evidence/playercontrols-final.log) |
| node test/playerstage.mjs | 退出 0, RESULT playerstage: 191 passed / 0 failed (evidence/playerstage-final.log) |
| node test/playdecode.mjs | 退出 0, RESULT playdecode: 35 passed / 0 failed (evidence/playdecode-final.log) |
| node test/runall.mjs --iso --only=playmodes,playercontrols,playerstage,playdecode,selftest,e2e,cssvar | 退出 0, COUNTS selected=7 passed=7 failed=0 skipped=0, SUMMARY 7/7 通过, 总耗时 10m16s (evidence/targeted-regression.log): playmodes 334/0, playercontrols 132/0, playerstage 191/0, playdecode 35/0, selftest 292/0, cssvar 8/0, e2e 34/0 |
| node test/fwlint.mjs | 退出 0, 871 文件零全角 (evidence/static-final.log) |
| node test/bomlint.mjs | 退出 0, 854 文件无 BOM |
| node test/commentlint.mjs | 退出 0, 扫描 177 个文件, 违规 0 处 |
| node test/partlint.mjs | 退出 0, 3 项通过, 0 处违规, 顶层函数 729 个均有标记 |
| node test/runall.mjs --only=doc | 退出 0, COUNTS selected=6 passed=6 failed=0 skipped=0 |
| git diff --check | 退出 0 |

全部按串行执行, 未与其它测试并行; 端口 8982/9422 与 8976/9391/9393/9394/9502 运行前均为空闲; 临时目录 ls-playmodes-* 与 fb-pm-chrome-* 已在套件结束时清理.

## 4. playmodes 334 断言覆盖摘要

- Part A (39): MODE_IDS/MODE_LIST 顺序与四字名称; 五套图标结构与区分度 (stop 双实心路径, one 带 1, list 无数字, order 两路径, shuffle 交叉); normalizeMode 21 种输入 (含 JSON 字符串/对象/非法/损坏/数字/数组); readStoredMode/writeStoredMode 正常往返/缺失/抛错/归一化; shuffleCopy 不变性/确定性; shuffleReset 排除当前项/单视频/不去重非当前重复; shuffleNext 8 轮每轮全覆盖/状态不变/轮次首部不等于上轮末部/无相邻重复/陈旧重复项过滤/空队列/单视频/rng 越界夹取; videoQueueIndices 混合列表; menuOpen 保持控件的既有纯函数回归.
- Part B (295):
  - B1 控件与面板: 底栏子节点顺序与相邻关系; 默认文字/ASCII aria-label/title/aria-haspopup/aria-expanded; 面板结构 (role, aria-label, 五个直接 menuitemradio, 四字名称, 仅图标+文字两 span, 无标题/小字/分隔/勾选, 当前项唯一 aria-checked); 按钮 112x32/圆角 8/gap 6/padding 0 6/12.5px 500/透明 ghost/#f2f6fb; 折角 11x11 24-viewBox/stroke2 round/向下 .75; 图标 20x20; label 不截断; hover .16 白字; 面板暗色变量/116x174/上方 6px/右对齐/视口内; 行高 32/圆角 7/13px/padding 0 12/gap 10; 选中 600/左缘 2px #4c9aff/无底色; 未选 400/无竖条; 默认展开 .16+var(--acc)+#e6ebf2/折角 180 度 opacity 1; 打开聚焦当前项; ArrowDown/Up 循环, Home/End; Esc 关闭不改模式并归还焦点; 面板内按键不切换播放; Enter 打开, ArrowDown+Enter 应用 循环播放; 激活 .19/.4/#eef6ff/#8fc4ff, hover .27/accent-line/白字, 激活展开 .22/var(--acc)/#eef6ff 且 hover 不覆盖; 五模式图标各异; 切回 stop 恢复透明; 点击应用并归还焦点; 无 toast/HUD/无可见标题; 点击当前项只关闭; 点视频外部关闭且不改变暂停; 再次点击按钮关闭; 字幕菜单与模式面板双向互斥且保持 menuOpen; 打开面板收起 #vToast/#vHint 而保留 #vPct.
  - B2 五模式真实 ended: stop 完整 3s 自然播完一次计数/重播态/无下一部/额外 ended 不重复; one 两轮同一 video 元素回绕, 每轮计数 +1, 无 toast; order a->b->c->d 各一次计数, 旧元素 ended 不跳部, 末部停不回绕; list c->d->a->b, 末尾回首个视频; wrap 目录首项为图片时回第一个视频 v1 而非图片; shuffle 4 视频 8 次自然结束, 两轮各覆盖 4 部一次, 轮次首尾不重复, 无相邻重复, 仅队列视频; 单视频 order 停, one/list/shuffle 同元素回绕.
  - B3 中途切换/手动导航/队列: 播放中从 stop 切 order 同一元素不重置进度, 本次结束进入 b, 再切回 stop 后结束停在 b; shuffle 手动 step 按列表顺序 a->b, 之后自动下一部不立即重复 b; 手动从 d 依次经过图片/音频, 末项 no-op, 返回 d/c 均按列表顺序; 降序排序后通过真实 open 路径重开灯箱, 队列随显示顺序 d,c,b,a; 自定义两项快照只播传入的 a 与 sub/child, 不扩展根目录其它文件.
  - B4 边界: 关闭灯箱 (接近结尾) 后无自动跳转/无 toast/无计数增加; 转码选择屏: 自动进入 b-needs.mkv 后 #vChoose 显示且 vcUse 为 使用...; 等待 1.6s 不自动确认, 服务端日志无 开始后台转封装:b-needs.mkv; 用户点击 vcUse 后经现有流程播放且控件恢复可见, 下一次结束继续到 c; 缺失下一部 x2 停在失败卡不跳过 x3; 当前视频出错 (先走现有强制重规划, 再失败) 不触发自动下一部不前进; 手动 seek 到末尾进入 ended 重播态但不触发自动动作.
  - B5 偏好: UI 选择 order 后 localStorage fb-play-mode=order 且无额外 fb-play-mode* 键; reload/换视频仍为顺序播放; 5 种非法值 ({bad, nope, 空串, {"mode":"nope"}, 123) reload 回退 stop 且无页面异常; Storage.prototype.getItem/setItem 对 fb-play-mode 抛错时仍正常启动/打开视频/面板选择 order 即时生效且写入未持久化, 移除注入后读回 stop; shuffle 只存模式 id 不存袋 (localStorage 无 bag), reload 保留模式并按当前快照重建队列; 切回 stop 保存默认并 reload 保留.
  - B6 quiet auto-next: 窗口态 20s 长片播放 3s 后底栏隐藏, l1 结束自动进入 l2 时 dbg.visible=false/无 show/autoAdvance=true, 短暂提示显示后 1.5s 消失且 l2 继续播放, 鼠标移动恢复底栏并清标志; 移动触摸伪全屏 794x361 下同样隐藏整层 (.vchrome-hidden, root inert, 隐藏控件不在 focusables), 自动进入 l2 后仍隐藏且播放, 轻触视频恢复整层并清标志; 伪全屏打开模式面板保持整层超过 3000ms, Esc 关闭后焦点回按钮, blur 后重新计时 3.4s 再次隐藏.
  - B7 顶栏: 暗色 1600x900 下 #vDownload/#vSub 默认实底/边框/圆角 9/高 29/内距 11/间距 6/13px 400/无阴影; 下载/字幕 16px 线性图标属性 (stroke currentColor 2 round, fill none, 字幕框 rx3+两短线); 下载 hover bg3/line-hover/fg 且无 .on; 浅色主题默认白底/浅边/fg2 与 hover bg3/line-hover/fg; 字幕未开启展开为主页按下态 bg3/line-hover/fg; 真实挂载外挂字幕后 .on 淡蓝 .19/.4/#eef6ff/#8fc4ff, hover .27/accent-line/白字, ON+展开 .22/var(--acc)/#eef6ff 且 hover 保持; applySubsInfo 重写 字幕/音轨 时图标仍在; #vOpen 仍为原 999px 半透明胶囊且无 .ov-act.
  - B8 移动端: 361x794 与 320x568 顶栏 info->下载->字幕 无重叠,右缘在 12px 安全内,按钮约 67px 宽 29px 高,图标+文字完整,短文本 span 可见,无横向溢出, 361 标题完整; 底栏模式按钮 44x44 纯图标 (label/caret 隐藏, 图标 22 容器/20 svg), 默认透明 ghost, 激活蓝胶囊+蓝图标+完整 aria; 底栏 play/time/mute/mode/fs 无重叠无截断且在安全内; 面板 5x44=234px 高/116px 宽,视口内,底边距按钮顶 6px,右缘对齐,五项四字不截断,选中 600+左缘 2px #4c9aff,无行底色; 全程真实页面未捕获异常 0.

## 5. 未解决边界与残余风险

- 真实原生 Fullscreen API 仍无法在本机自动化 Chrome 中进入 (requestFullscreen 返回 not granted, 与 T-03 N1 相同); 本轮 quiet auto-next 与面板保持用伪全屏覆盖, 原生分支由 T-03 的原生状态垫片与其测试保证; 建议发布前在正常桌面 Chrome 人工确认一次全屏自动连播观感.
- one 循环重播与单视频 list/shuffle 重播: onEnded 的 ended 态先触发一次 syncVisible, 随后同一任务内 onPlay 再隐藏; headless 断言无异常且最终保持安静, 但真实显示器上理论上可能有一帧控件闪现, 未肉眼确认.
- 浅色主题: 模式面板遵循计划复用主题变量, 在浅色主题下呈浅色面板 (与现有字幕菜单一致); 展开默认按钮文字改用 #e6ebf2 而非字面 var(--fg) 以保证暗色控制条上的可读性, 暗色主题下两者数值相同.
- 未在真实 Android 模拟器 Via 上复测移动端新布局; 361/320 由设备仿真计算样式与矩形覆盖.
- mobilecheck / mobmenu 未在本轮执行 (brief 必需清单与 lead 定向列表未含; 移动端顶栏/底栏/面板布局由 playmodes B8 覆盖).
- 自动下一部进入选择屏后若用户点外部播放器/取消/关闭灯箱, 沿用现有流程不自动继续; 未新增自动确认或跳过逻辑.
- 跨标签页实时同步模式偏好未实现 (计划不要求); 刷新/重开读取最新值.
- 未执行 git commit / git push (按要求).

## 6. 独立复核与收口后修订

- 独立复核 t04-reviewer 结论 [PASS] 接受 (verdict.md, 2026-12-27 03:10 左右), 无阻塞缺陷; 列 N1-N10 非阻塞附注.
- 采纳并修复 N1 (窗口态纯键盘 Space 暂停/继续后 autoAdvance 残留): 主脚本全局 keydown 的 Space 分支在自定义模式下先调用 window.__playerCtl.wake() 再切换播放/暂停, 使恢复播放时底栏保留正常 3000ms 窗口.
- 采纳并修复 N2 (setEnabled(false) 未关闭模式面板且报告表述不一致): 控制器 setEnabled(false) 现调用 closeModeMenu(false); 本节上方第 1 节相关表述已同步更正.
- 采纳并修复 N3 (触摸选择屏/重试按钮不清 autoAdvance): viewer 的 pointerdown 监听现对任意指针类型清除 autoAdvance, 覆盖视频, #vChoose 音轨行, 失败/取消卡按钮与顶栏.
- 未改动: N4 320px 超长时长 (10:00:00 / 10:00:00) 仅按钮贴近安全内边距约 9px, 无重叠无裁切; N5/N6 原生 Fullscreen 自动化限制与 one 循环理论闪现保留为残余 (复核 rAF 采样 0 帧可见); N7 伪全屏下自动进入 #vChoose 为读码判断; N8 外部面板与模式面板互斥由复核探针补证; N9 展开默认文字 #e6ebf2 可读性取舍; N10 mobilecheck/mobmenu 未跑.
- 收口后复跑: 见 evidence/post-review-fixes.log 与 targeted 回归日志.
- 收口后完整隔离全量回归 [实测]: `node test/runall.mjs --iso` exit 0, COUNTS selected=92 passed=92 failed=0 skipped=0, SUMMARY 92/92 通过, 总耗时 28m33s, 运行时间 2026-12-27 03:17:39 至 03:46:13 +08:00 (日志 evidence/iso-full.log). 全量运行前模拟器关闭, 运行后已从备份还原 docs/work/T-20261224-01/shots 与 docs/work/T-20261224-02/shots, 工作区不保留测试改写的截图.
- 收口后静态门禁复跑: fwlint 872 文件零全角, bomlint 855 文件无 BOM, commentlint 0 违规, partlint 3 项 0 违规, runall --only=doc 6/6, git diff --check exit 0.
