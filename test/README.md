# test/ - 开发期自检脚本

本目录只放**开发期用的自检脚本**, 不参与运行. 整个目录可以移出发布包, 删掉不影响服务.

> 边界提醒: 给人读的开发文档 (`fixlist-remux-cancel.md` / `fixlist-history.md`) 原本在
> `../docs/`, 该目录已于 2026-11 归档丢失; 新写的开发文档不要再放进本目录.
> 判据是 "能不能跑" - 要 `node xxx.mjs` 执行的才留在这里.

> **2026-11-09 归档 (档 2)**: 一次性诊断脚本 / 日志 / 截图 / 过程记录已移到同级
> `../test-manual/` (**只移不删**, 清单见 `../test-manual/README.md`).
> ⚠ `package.json` 的 `test` 已改指 `node test/runall.mjs --tier=quick` (安全静态档). 但**别依赖这一点**: `node --test`
> 的默认 glob 是 `**/test/**/*.{cjs,mjs,js}` **含子目录**, 任何人手敲一次它,
> 常驻服务 (`listen` 不退出) 或连真机/adb 的脚本就会让全量回归挂死或乱连设备 --
> **放子目录也没用, 必须移出 `test/` 根**. (2026-11-09 实测: 本机 Node v22.22.2 上
> `node --test test/` 这种传目录的写法直接报 `Cannot find module`, 压根跑不起来.)
> 本目录另保留少量活跃结论文档 (定案 / 须知 / 待办 + `docs/` 配图), 属例外.
> 找不到时按名字搜: `须知-` 是操作纪律, `待办-` 是等决策项, `归档-` 是一次性计划的完结存档.

> **2026-12-11 文档分层**: 34 份 `归档-*.md` (已完成的一次性计划存档) 已移入
> `test/archive/`, 根目录只剩活跃结论 (`定案-` / `须知-`) 与套件.
> 引用写法: `test/archive/归档-xxx.md`; 同目录内的裸文件名引用不受影响.
> `commentlint` 第 7 条的正则已同步补上中文支持与子目录支持
> (`[\u4e00-\u9fa5\w.-]` + `(?:...\/)*`), 所以 `test/archive/` 里的路径引用照样受检.
> 这一步之前, 中文名文档的路径引用**从未被检查过** -- 补正则后一次性浮出 7 处
> 指向已丢失 `docs/` 的死链, 已全部修成"已归档丢失"的说明.

## 为什么不放在 tools/ 里

`tools/` 混着两类完全不同的东西:

- **运行时资产**: `thumb.ps1` (缩略图兜底引擎) 与 `everything/` (可选搜索后端). 这两个被
  `server.js` 直接引用, 删了缩略图接口会 500.
- **开发期脚本**: 全是当时为了钉住某个 bug 写的一次性验证工具.

按生命周期混在一处, 后果是清理时不敢删, 也不敢整体打包排除. 所以按 Node 官方约定拆出 `test/`.

选 `test/` (单数) 而不是 `tests/` 或 `__tests__/`: 按 Node 官方约定命名. 注意不能因此把
`node --test` 当全量入口: 它的默认 glob 会扫到本目录及子目录下的全部脚本, 而大量需要
外部资源 (Chrome / 真机 / 现成服务) 的脚本在 `NODE_TEST_CONTEXT` 下打印 `SKIP` 并退出 0,
既漏跑回归又会把跳过当成通过. 默认入口只用 `npm test` (= `node test/runall.mjs --tier=quick`, 秒级静态体检);
隔离全量用 `npm run check:iso`; 设备扩展用 `npm run check:device`; 依赖现成 8787 的 live 套件必须显式 `npm run check:live`.

## 怎么跑

```bash
# 单个跑 (推荐, 输出更完整)
node test/dpcheck.mjs

# 默认安全入口: 秒级静态体检 (不起服务, 不碰真实数据)
npm test              # = node test/runall.mjs --tier=quick (9 支)
npm run check:quick   # 同上
npm run check         # 同上 (安全默认)

# 档位: quick 静态体检 / default(未指定 tier) 非 groupOnly 非 device 非 shape 套件 (81 支) / full 全部登记套件 (96 支)
#       device 仅设备扩展套件 (p1check, 无设备/凭据时按套件规则跳过)
#       live 仅依赖现成实例的 base 套件 (默认 8787, 可 --base 覆盖; 必须显式运行)
#       shape 源码形状钉子/切片求值套件 (setcheck; 658 函数/CRLF/字面量等); 默认档不包含, 结构重构后显式运行; trimplan/admit/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck 已行为化回到默认档; p0fix 已改用真实 createCachePolicy 与 createAutoClean 模块, 仅因 groupOnly 不在默认档
npm run check:iso     # 隔离默认全量: 临时实例/临时目录, 不碰真实 8787/config/logs
npm run check:full    # 隔离 full 档 (--iso --tier=full): 全部登记套件, 含 groupOnly/device
npm run check:device  # 隔离设备档: --iso --tier=device
npm run check:live    # 现成实例档: --tier=live (默认 8787)
npm run check:shape   # 形状钉子/切片求值显式档: --tier=shape (默认档不含)
npm run gate          # 本地发版门禁: quick-static + doc + package-smoke; `node tools/dev/gate.mjs --full` 追加隔离 full 全量
node test/packagesmoke.mjs   # 白名单打包/解压后启动/托盘 smoke (48 项)
node test/q09modules.mjs     # 真实 src 模块 require + 真实临时实例 HTTP 契约 (48 项)
node test/runallscore.mjs    # runall 结果分类/退出码/JSON 计数 (71 项)

# 只跑某一组 (doc / ui / phone / folders / overlay / settings / sec / legacy)
npm run check -- --only=doc
npm run check -- --only=setcheck,mobmenu

# 隔离全量: 自起一份临时实例 (临时 data/cache/logs/LOCALAPPDATA, 默认端口 8790, 可 --iso-port= 改),
# BASE/SB_BASE/P1_BASE 都指向它, 不碰真实 8787 / config / logs; 结束后停掉临时实例.
# 成功结束时自动删除本次临时目录; 失败时保留以便排查; 加 --iso-keep 强制保留.
npm run check:iso
npm run check -- --iso --iso-port=8791 --only=setcheck,mobmenu
npm run check:iso -- --iso-keep --only=doc

# 想连 transcodecheck (ffmpeg 现造 9 个短片, 很慢) 就单独跑
node test/transcodecheck.mjs
```

### 按改动选套件, 别默认全量

全量耗时随套件清单与环境波动 (Chrome 启动快慢, 端口是否被占都会影响), 不写固定秒数;
套件数量以 `test/runall.mjs` 的 `SUITES` 与 `GROUPS` 为准. 只删一段注释却跑全量不划算,
照这张表挑 (耗时列只是量级参考, 不是承诺):

| 这次动了什么 | 命令 | 耗时 |
| --- | --- | --- |
| 只动注释 / 文档 / 说明性文案 | `npm run check:doc` | ~4 秒 |
| 动了 `public/app.css` (任何排版 / 样式规则) | `npm run check:ui` | 全组里最重的一档 |
| 手机那一档 (媒体查询 / 触屏闸 / 手势) | `npm run check:phone` | ~1 分钟 |
| 只动共享文件夹分区 (列表 / 网格 / 目录层 / 角标) | `npm run check:folders` | ~2 分半 |
| 只动添加浮层与目录独立名单 | `npm run check:overlay` | ~1 分钟 |
| 上面两处都动了 | `npm run check:settings` | ~6 分钟 |
| 视频缓存上限 (模式 / 三个数值框 / 环境变量接管) | `node test/capcheck.mjs` | ~15 秒 |
| 高级设置数值框校验与 toast 统一 (五分区 17 框) | `node test/numcheck.mjs` | ~30 秒 |
| 视频/音频轨解析 (声道数 / 编码白名单 / 转封装档位判据) | `node test/channels.mjs` | ~20 秒 |
| 转封装缓存清理 (上限 / 腾地方 / 准入判据) | `node test/trimplan.mjs` | ~5 秒 |
| 播放准入拒绝 (装不下时拦任务) | `node test/admit.mjs` | ~15 秒 |
| 灯箱拒绝卡 (拒绝时的卡片文案与数字) | `node test/refusecard.mjs` | ~25 秒 |
| 共享选择器 / 公共函数 / 一次攒了很多改动 | `npm run check` | 整组串行 |

⚠ **`ui` 是按"读了哪个文件"划的, 不是按"动了哪块界面"** (2026-12-13 改).
`setcheck` 里有一批读 `CSS_SRC` (样式字面钉子) 的断言, 它原来只挂在 `folders` / `settings` 下,
于是"改 CSS 就跑 ui"会漏掉它. 这个漏法在 2026-12-13 查出过两次:

```
b7df7fc  改 app.css 的网格规则  -> 跑 --only=ui 7/7 绿, setcheck 没跑 -> 红一个月
e81a1b4  改 index.html 的节拍   -> 跑 --only=ui 15/15 绿, logpoll 没跑 -> 同样红着
```

两次执行者都照这张表做了, 错在分组维度: 界面区块与文件读取是两个正交的划分.
现在 `ui` 把读 `app.css` / 钉 `index.html` 字面的那几支都收进来, 代价是这一组运行时间最长.

**分组不是"越小越快越好"**: 上面两次都是"跑得快 / 跑得绿 / 漏了真的".

判据是"这段代码被几个套件同时看着". 改了 `.sp-frow .mini` 这种三个宿主共用的选择器,
或者动了 `spInputTouch()` 这种到处被读的函数, 就该上全量.

⚠ 有一类例外: 注释里被断言锁住的字面串 (setovroot 里有 `/独立权限/` 这种直接扫
innerHTML 的, setcheck 末尾还有一批"字面必须还在"的钉子). 删那种注释要跟着改断言,
`check:doc` 会红 -- 红了就说明你删的注释不是纯注释.

`runall.mjs` 按固定顺序跑 setcheck / setovroot / dlgback / guardback / mobilecheck /
mobmenu / widecheck / selftest / commentlint, 每支带硬超时, 全部输出另存一份日志到系统临时目录, 最后打一行
`SUMMARY n/m 通过`. 后台跑的话等它结束再 grep 这一行即可:

```bash
npm run check > /tmp/check.out 2>&1 &
grep SUMMARY /tmp/check.out
```

`runall` 只跑那几支需要真实例的套件, 用来贴着手改 UI; `transcodecheck` 要 ffmpeg
现造文件, 很慢, 不并进来, 需要时单独跑.

## 脚本清单

| 文件 | 钉住什么 | 额外前提 |
| --- | --- | --- |
| `selftest.js` | 缩略图版式. 手机档不许出现 `<img>/<video>/<audio>` (否则 via 等国产浏览器长按会弹自己的菜单), 桌面档反过来必须 > 0 (右键"图片另存为"要能用). 顺带跑 4 种模式的移动端排版 | 无头 Chrome |
| `transcodecheck.mjs` | 转封装/转码整条链的每条不变量. 临时端口起一份真 `server.js`, ffmpeg 现造 9 个短片, 只走 HTTP 断言; T-20261229-01 起钉住任务快照的 `kind`(在跑转封装 kind=remux, 排队转码 tier=null 时 kind=transcode) | ffmpeg + ffprobe |
| `dpcheck.mjs` | 详情面板的纯函数 (`parseTkhdDims` / `mkvReadTracks` 等). 直接从 `server.js` 抠函数定义求值, 不启动服务 | 无 |
| `mobilecheck.mjs` | 移动端状态卡排版. headless Chrome 设备模拟 361x614, 断言卡片几何无重叠 | Chrome + 一个在跑的服务 |
| `mobmenu.mjs` | 共享文件夹的**手机**手势与 ⋮ 菜单. 361x780 触摸模拟: 长按进选择模式 / 多选只剩批量动作 / 批量隐藏与全部恢复 / 菜单在 361 宽不截断不出屏 | Chrome |
| `playcancel.mjs` | "取消转封装"只做减法 - 不许起任务, 不许落缓存. 对 native 视频与从没打开过的非原生视频都要成立 | 无 |
| `mp4async.mjs` | 列表不再预算 native + plan 按需判定 (T-20261224-03, 2026-12-24 起). 用 ffmpeg 生成 H.264+AAC, H.264+AC3, MPEG-4 Part 2+AAC, faststart/moov-at-end, MOV 与 1 字节坏文件, 断言 `/api/list` 视频条目不携带 `native`, `/api/play/plan` 对各夹具的 native 结论正确, `/api/probe` 元数据仍由同步 mp4Tracks 解析 | ffmpeg |
| `listdims.mjs` | 列表不再内联读图片尺寸 (T-20261224-05, 2026-12-24 起). 纯 Node 生成 PNG 小图, 临时实例断言 `/api/list` 与 `recursive=1&kind=image` 的图片条目不含 `width/height`, 请求日志无 `dim=` 阶段, 递归为 `scan=` 非 `scan+dim=`, `/api/dims` 仍返回正确宽高 | 无 |
| `thumbcancel.mjs` | 返回上级不被在途缩略图阻塞 (T-20261224-06, 2026-12-24 起). 临时实例 + 30 张小 PNG, 代理对 `/api/thumb` 延迟 500ms; headless Chrome 进入 C 后在至少 6 个缩略图请求在途时 `history.back()` 回 B, 断言返回 <350ms 且 `/api/list` fetch <250ms; 修复前同夹具为 2568ms/2518ms | Chrome + 无头 CDP |
| `playercontrols.mjs` | 自建播放控制层与移动端手势 (T-20261226-01, 2026-12-26 起; T-20261227-01 改为自绘字幕层断言; T-20261228-01 移除字幕底部安全区 B=GAP 6px, 底栏重叠不影响 0% 位置). 纯函数单测(formatTime/mapDragToDelta/clampSeekTarget/gestureStep/detectPlayerMode/shouldAutoHide 与字幕几何 helpers videoContentRect/subtitleGeometry/normalizeSubPos/stepSubPos/normalizeSubFont/stepSubFont/subtitleFontPx) + 临时实例与 headless Chrome: 桌面自定义模式 `controls=false`,播放/暂停/静音/进度点击拖动/键盘滑块/焦点循环/字幕菜单常显/自动隐藏 3 秒; 移动触摸: 单击切换,右滑前进左滑后退,HUD 实际秒数,近结尾夹取,竖滑与边缘死区忽略,多指取消,非视频区仍翻页; 横屏自绘字幕层: 底栏显隐前后矩形 0px 变化,位置与字号步进立即重排; 容器全屏/伪全屏降级; `?player=native` 与 iPhone/Firefox UA 原生回退; `?player=custom` 强制调试. 需 ffmpeg 生成 120 秒黑场夹具 | 无头 Chrome + 临时实例 |
| `playerstage.mjs` | 全屏舞台收尾与整层控件显隐 (T-20261226-03, 2026-12-27 起; T-20261227-01 更新字幕断言; T-20261228-02 新增控件渐变与进度条对比断言). 纯函数: `resolveStage`(仅全屏视频启用舞台与整层隐藏)/`shouldAutoHide`/`resolveVisible`; 静态 CSS 对拍: 原生 `.vfs-native`/`:fullscreen` 与伪全屏 `.vfs-pseudo` 共用同一套 100% contain 舞台规则, 隐藏态覆盖 opacity/visibility/pointer-events/cursor 与 reduced-motion. 真实隔离实例 + headless Chrome: 窗口态视频卡片构图与顶部常态不变; 原生全屏(本机自动化 Chrome 拒绝 requestFullscreen, 用 `document.fullscreenElement` + `fullscreenchange` 原生状态垫片, 几何由 `.vfs-native` 实际计算) 与伪全屏(移动触摸 794x361) 下视频/舞台/viewer 矩形等于视口, 圆角阴影边距为 0, 控件显隐前后矩形一致; 播放静置 3000ms 后顶栏/底栏/翻页条/鼠标指针整层退场, 隐藏态 inert 且 Tab 不可达, 旧控件位置不可点; 鼠标移动/键盘/触屏轻点整层恢复并重新计时; 悬停底栏/顶栏可交互按钮/翻页按钮保持, 顶栏空白只重置计时; 焦点保持与 blur 后恢复计时; 拖进度保持; 缓冲 T4(已显示保持到恢复播放后计时, 原本隐藏只显示转圈不唤回); 暂停/结束/出错保持; 字幕菜单与外部播放器面板打开期间固定整层, 互不误清保持; 全屏与伪全屏下自绘字幕层显示且底栏显隐前后矩形不变, 原生 cue.line 保持 auto; 翻页条隐形/关闭/大条/反转与整体退场叠加; 切换视频沿用全屏舞台, 切到图片自动退出视频全屏并恢复窗口态; 退出全屏/关闭灯箱无残留 class/inert/cursor; T-20261228-02 新增渐变载体/层叠断言: 顶/底渐变由 `#viewer::before`/`::after` (z-index:1, pointer-events:none) 承载, 顶栏伪元素 104px/窄屏 92px 软曲线, 底部伪元素 132px/140px 曲线, `.ov-top`/`.vctl`/`.vctl-bar` 自身不画渐变; 字幕层 z-index:2, 控件层顺延 (顶栏 3/翻页 4/底栏 5/外链面板 6/toast 7), 显隐同步 (windowed 仅底栏隐, fullscreen 全隐, 唤醒恢复); 进度条轨道 .32+1px 深描边/缓冲 .46; 桌面全屏 1305x900 下控件条高度仍 53px/84px, 渐变尾巴区 elementFromPoint 命中视频且点击穿透切换播放; 窄屏 390x844 顶栏 49px/底栏 112px; B3 1920x1080 纯白满屏视频 p=0 与 p=100 像素回归 (控件可见时白字峰值仍 255 且背景被渐变正确压暗, 旧层叠下白字会被压暗); `test/playercontrols.mjs` 断言保持通过. 需 ffmpeg 生成 16:9/4:3/21:9/竖屏短片与图片夹具 | 无头 Chrome + 临时实例 + ffmpeg |
| `subtitlepos.mjs` | 字幕位置/大小/自绘字幕层 (T-20261227-01, 2026-12-27 起). Part A 纯函数: `videoContentRect`(16:9/4:3/21:9/竖屏/留黑边/自然尺寸 0 回退), `subtitleGeometry`(B/T/N/travel/bottomPx/p=0/100/50/块高于安全区), `normalizeSubPos`/`stepSubPos`(0-100 每档 5), `normalizeSubFont`/`stepSubFont`(50-300 每档 10 默认 100), `subtitleFontPx`(min(w,h)*5%*x/100), `cueLiftLine` 已移除. Part B 真实隔离实例 + headless Chrome: 自建模式三行菜单(字幕延迟 0.0s / 字幕位置 0% [↓ ↺ ↑] / 字幕大小 100% [- ↺ +]); 位置与大小连续步进到上下限, 夹住, 复位, aria-pressed, 读数强调色, 点后焦点留在按钮; 伪全屏 1000x600 几何: 浮层覆盖 `contentRect` 不含 16:9 上黑边, T-20261228-01 起 p=0 底边=content bottom-6 (底栏不再预留, 底栏重叠不影响 B), p=100 顶边=content top+T, 90% 宽度; 底栏 3s 自动隐藏与鼠标唤醒前后浮层矩形 0px 变化; 300% 字号 90px 且不出画面; 竖屏视频浮层宽度/左边跟随 contentRect(不含左右黑边); 白名单富文本 `<i>/<b>/<u>/嵌套` 渲染为元素且 XSS `<script>/<img onerror>` 不建节点不执行; `fb-sub-font-size` 存值与 113->110 取整, 旧 `fb-sub-font=l` 不读取, 旧 `fb-vsub` 只有 n=3 时位置归 0 不迁移; `?player=native` 原生回退: 位置行按钮与标题均不输出, 延迟/大小行可用, 已存 p=25 不清空不改写, track.mode=showing 且无自绘浮层, 切回自建恢复 25% | 无头 Chrome + 临时实例 + ffmpeg |
| `playmodes.mjs` | 视频播放模式与顶栏动作按钮 (T-20261226-04, 2026-12-27 起). Part A 纯函数: MODE_LIST 五项四字名称与五套 20px 图标, normalizeMode/readStoredMode/writeStoredMode 容错, shuffleCopy/shuffleReset/shuffleNext 洗牌袋一轮覆盖与轮次边界, videoQueueIndices. Part B 真实隔离实例 + headless Chrome: 底栏模式按钮顺序/112x32 ghost/激活蓝胶囊/展开组合/折角与 hover/focus; 无标题五项 menuitemradio 面板结构/样式/placeMenu 定位/打开超过 3000ms 保持/关闭重新计时/键盘循环/Esc 焦点归还/外部点击; 无切换 toast/HUD 且打开面板收起瞬时提示而不动 #vPct; 五模式真实 ended: 播完停止完整自然播完, 循环同元素两轮, 顺序 a->b->c->d 末部停, 列表循环回首个视频(跳过图片/音频), 随机 4 视频 8 次切换两轮全覆盖且轮次首尾不重复, 单视频四模式; 中途切模式不重载不跳进度; 手动导航列表顺序与随机袋重建; 降序/自定义快照队列不扩展; 关闭灯箱/转码选择屏不自动确认/失败不跳过/当前视频出错不前进/拖到末尾与重复 ended 不触发; 偏好保存/非法回退/存储抛错/随机袋不持久化; quiet auto-next 窗口态与伪全屏保持控件隐藏且鼠标/轻触恢复; 顶栏按钮默认/hover/浅色主题/字幕未开启展开/字幕 ON 三态/applySubsInfo 图标保留/#vOpen 不变; 移动端 361 与 320 顶栏/底栏/44px 面板布局无重叠溢出. 需 ffmpeg 生成短片与 MKV 夹具 | 无头 Chrome + 临时实例 + ffmpeg |
| `playdecode.mjs` | HEVC 解码能力预检与静默无画面兜底 (T-20261226-02, 2026-12-26 起). 纯函数: `isHevcCodec` / `probeHevcDecode`(canPlayType 空或抛异常按不支持,MediaCapabilities false,拒绝/超时 fail-open) / `silentVideoFailure`(无 error,readyState>=2,时间推进,宽高 0,帧数 0). 真实隔离实例 + ffmpeg 生成 HEVC Main10 MP4/MKV 与 H.264 对照夹具: 无 HEVC 能力时首次打开 MKV 显示强制转码选择框且不启动普通重封装, 点击后只走 force=1 并播放 H.264; 能力探测被绕过时原生 HEVC 的静默无画面由运行时看门狗自动触发一次 force=1, 产物继续播放且不重复触发; H.264 对照不误报; 本机无头 Chrome 真正支持 HEVC 时仍直出且不产生强制任务; B1/B2 强制产物在 B6 前均为 h264/yuv420p(B6 随后按设计生成普通 HEVC 重封装缓存); B6 另一客户端普通任务在跑时无能力页面仍出现强制选择框并成功起独立 force=1 任务 | 无头 Chrome + 临时实例 + ffmpeg/libx265 |
| `rootrealpath.mjs` | P2 native realpath 根映射回归 (2026-12-21 起). 纯函数单测注入 fs/underRoot/realRoot, 覆盖映射盘根/子根, UNC, junction/SUBST, 根自身, 尾随斜杠, 大小写, 根外/前缀伪装/缺失, 缓存与 native 不可用回退; Windows 上额外用 `subst` 映射临时盘并起临时实例验证 `/api/search` 的 rel/absPath 为盘符形式 | Windows subst 可选 |
| `cachecheck.mjs` | 静态文件 `no-store` -> `no-cache` 后 304 协商是否真通; 以及 `/api/thumbcache` 的缓存数字口径 | 无 |
| `perfcheck.mjs` | 静态文件"全量 200" vs "304 协商"两条路径的耗时对比 | 无 |
| `mkvseek.mjs` | MKV/WebM 两段式读取的纯解析函数 (2026-12-15 加): `mkvSeekIndex` 解析 SeekHead 拿到 Tracks / Info 相对 Segment 负载起点的偏移, `mkvSeekTarget` 校验偏移处元素 ID 与声明长度. 覆盖正常 SeekHead / 没有 SeekHead / SeekHead 在 64KB 窗口外 / 未知长度 Segment / 错误 SeekID / 偏移越界 / 目标元素跨出窗口. 从 `server.js` 抠 `ebmlId..mkvReadTracks` 求值, 不启动服务 | 无 |
| `mkvread.mjs` | MKV/WebM `mkvTracks` 两段式读取 (2026-12-15 加): 快路径只读 64KB 且输出与旧路径逐字段一致 / Tracks 超过 64KB 时二次读完整元素 / 元素超过 1MB, 没有 SeekHead, SeekHead 在窗口外, 错误 SeekID 都退回旧 8MB 路径 / 未知长度 Segment / 只有音频与字幕 / 随机字节与截断文件不抛异常 / 声明长度撒谎时不越界读. 夹具在进程内拼 EBML 写到临时文件, 读字节数与次数由注入的 `readChunkSync` 统计, 不启动服务 | 无 |
| `mkvtime.mjs` | MKV/WebM 时长读取 (2026-12-15 加): `probeMkv` 快路径只读 min(大小, 64KB) / Info 超过 64KB 时二次补读完整元素 / 元素超过 1MB 或没有 SeekHead 时退回旧路径 / `mkvHeaderDuration` 在已知 Segment 长度大于读窗口时仍解析窗口内的 Info / 未知长度 Segment 仍按窗口边界 / Info 截断或在窗口外返回 0 / 7 天上限与 TimestampScale 换算. 从 `server.js` 抠 `ebmlId..probeFile` 求值, 注入计数版 `readChunkSync` 与 `rawPlayable` 桩, 不启动服务 | 无 |
| `mkvfuzz.mjs` | MKV/WebM 两段式读取异常面 (2026-12-15 加): 小夹具逐字节截断 (0..文件末尾) 与头部前 160 字节逐字节取反, `mkvTracks` 与 `probeMkv` 不抛异常且返回形状合法 / 超大 Tracks 与超大 Info (>1MB) 退回旧路径, 输出仍正确 / 零字节文件与只有 EBML 头的文件返回空结果. 从 `server.js` 抠 `ebmlId..probeFile` 求值, 不启动服务 | 无 |
| `gzipcheck.mjs` | 静态资源 gzip (2026-12-14 加): `/`, `/settings`, `/app.css` 在 `Accept-Encoding: gzip` 下确实被压; 两种表示共用 ETag + Vary; 304 在两种表示下都成立; 小于 `GZIP_MIN_BYTES` 不压; `serveRaw` 的 Range 响应不压; 改 mtime 后 ETag 变. 自起实例 + 临时数据目录 | 无 |
| `partlint.mjs` | 函数归属清单对账 (2026-12-15 加, 架构评测 3.1+3.2 的 B-1): 用 `tools/dev/parts.mjs` 的 `analyze()` 现算 `public/index.html` 主脚本顶层函数, 对账 `public/parts.json`. 规则 1: 每个顶层函数必须有合法归属 `home` / `set` / `both` (漏标或非法值 = 红); 规则 2: `parts.json` 里的每个名字必须在代码里存在 (幽灵条目 = 红); 规则 3 (顶层 `let` 不许存在) 等方案 C 之后启用, 现在只报告数量 122. 另报 `counts` 与实际是否一致. 零依赖, 不进默认全量, 挂 doc 组. 判别力已由 `faultinject` 的 `part-missing` / `part-ghost` / `part-badvalue` 三项验过 | 无 |
| `changeloglint.mjs` | CHANGELOG 对账 (2026-12-15 加, 架构评测 3.7): 规则 1 CHANGELOG 里提到的每份 `test/定案-*.md` 必须存在 (漏链 = 红; 通配写法 `test/定案-*.md` 不算链接); 规则 2 每份 `test/定案-*.md` 必须在 CHANGELOG 里被提到 (白名单 `WHITELIST` 目前为空, 可豁免), 且覆盖率 = 提到且存在 / 总数 >= 80%; 规则 3 CHANGELOG 的每个 `## x.y.z (日期)` 版本小节必须能在 `server.js` 带版本号的注释段找到对应, 现为 1.9.0 / 1.10.0 / 1.10.1. 另提示是否含 "基线之前" 小节. 零依赖, 不进默认全量, 挂 doc 组. 判别力由 `faultinject` 的 `changelog-deadlink` / `changelog-miss` / `changelog-version` 三项钉住 | 无 |
| `docacheck.mjs` | 派生文档正文缓存 (2026-12-15 加, 架构评测 3.1+3.2 的 A-1b): 对 `/` 与 `/settings` 钉住命中内容 (gzip 解压与不压逐字节一致, 同 ETag + Vary, 304), 三档主题 auto/light/dark 各自成条且 ETag 不同, 属性正确, 命中路径服务端函数内中位 < 0.2ms (临时副本里埋点到 res.writeHead 前), `caches.derivedDoc` 是真数字且 <= 12, 改 index.html mtime 两文档 ETag 都变, 改 app.css mtime 只有 `/settings` 变, 连造新 ETag 被 FIFO 淘汰后仍正确. 自起实例 (端口 8806, `DCPORT` 可覆盖), 复制 `public/` 到临时目录, 不碰 8787 与仓库文件. 挂 ui 组 (读了 index.html/app.css). 判别力由 `faultinject` 的 `docacheck-key` 钉住 | 无 |
| `statscheck.mjs` | /api/stats 与请求计数体检 (2026-12-15 建): 字段齐 (uptime/rss/reqTotal/requestsPerMin/caches/syncClients/playQueue/diskFree) / 不带凭据或错令牌 401 admin-required / reqTotal 与 requestsPerMin (?sec= 不同 query 归并成同一 key) 上涨 / 不存在的路径并进 (其他), 不产生任意外来 key / listCache 与 staticCache 反映真实 Map.size / syncClients 连上 SSE 后为 1, 断开为 0 / POST 405. 自起实例 + 临时数据/缓存/令牌目录, 不碰 8787, 不写 logs/ | 无 |
| `exccheck.mjs` | 异常计数与主动退出 (2026-12-15 加): 少量异常只记日志不退 / 5 分钟窗口内 uncaughtException + unhandledRejection 累计到 EXC_LIMIT (默认 10) 主动退出, 退出码 EXC_EXIT_CODE (默认 3) / 每 EXC_DECAY_EVERY (默认 100) 个 2xx-3xx 请求减 1 / 超过窗口的旧异常不计数 / out.log 有原异常行与"主动退出"一行, diag.log 有 exc 计数行. 用 `node --require` 预加载注入, 产品代码不改; 自起 4 个临时实例 | 无 |
| `trayhealthcheck.mjs` | 托盘健康探活 (2026-12-15 加, 第 3 步): 默认间隔 30s / 短超时 3s / 连续失败阈值 3, 环境变量可覆盖 / 状态机 Health-Decide + Health-OnProbeResult (tray.ps1 原文 dot-source 注入桩): ok 清零, 端口通 + 本托盘拉起 + HTTP 失败才计数, 第 3 次失败走重启钩子, 端口不通或非本托盘不计数, 重启失败保留计数 / 真机: 复制 tray.ps1 + server.js 到临时目录, NODE_OPTIONS 预加载把 event loop 挂死 -> 端口仍通但 HTTP 不通 -> tray.log 先记"探活连续 3 次失败 ... 自动重启服务"再"已重启成功" -> 新 PID 的 /api/stats 200; 正常阶段无误报, 退出收走 node. 自起临时实例 (端口 8808) | Windows PowerShell 5.1 |
| `shutdowncheck.mjs` | 优雅关闭 (2026-12-15 加, 第 4 步): `/api/shutdown` 授权黑盒 -- 无令牌 / 错令牌 / 短令牌 / 本机同源页面 / 仅 Cookie 全 403 且回包逐字节相同, GET 405 / 正确托盘令牌 200 后 <2.5s 进程退出码 0, out.log 有 开始优雅关闭 与 drained 结束行 / draining 时同一活跃连接上管线化的第二个请求 503 + Connection: close + code=draining, 新 TCP 连接被拒 / 半截请求头的连接由硬上限 closeAllConnections 断开, out.log 记 timeout / 异常过多走 beginShutdown 仍退出码 3 / SSE 连接被服务端断开. 自起 4 个临时实例 (端口 8809-8812) | 无 |
| `gracetailcheck.mjs` | 优雅关闭收尾 (2026-12-15 加, 第 5 步): SSE 最后一帧 `{reason:"shutdown"}` 在 EOF 之前且是最后事件 / 客户端自行断开不带该帧 / 真 headless Chrome: 收到帧后 `SyncBus.stopped=true`, `connState=shutdown`, `retryTimer=0`, toast 显示"服务已停止", 4.2s 内不再发起 `/api/sync/events` / 关闭时精确删 `.tmp`: 本进程 pid 的缩略图与 play 半成品删除, 别的 pid 的,正式缓存,`.meta`,用户 `other.tmp`,`subs` 里未登记的半成品都不动; `out.log` 与 `diag.log` 有计数. 自起临时实例 (端口 8813) + headless Chrome (CDP 9361) | Chrome |
| `dlgback.mjs` | 提示弹窗的返回键消费. 真 Chrome 用 `Page.navigateToHistoryEntry` 做浏览器级历史 traverse, 验弹窗开着按返回只关弹窗, 留在高级设置页; 兼钉点[取消]/Esc, 刷新, 目录层内弹窗, 真实按钮, 工具栏前进回放 | Chrome + 一个在跑的服务 |
| `guardback.mjs` | 三处双击返回守卫(高级设置页 / 添加浮层 / 目录选择器). 同样用浏览器级历史 traverse, 验第一击留在原界面, 第二击才退出; 目录选择器先逐级退回 🏠 此电脑 才轮到守卫; 兼钉两种设置页形态, 页面内按钮不受守卫影响, 弹窗叠加, 前进回放自愈, 刷新后守卫条目复用仍是两次退出 | Chrome + 一个在跑的服务 |
| `logpoll.mjs` | 运行日志/管理审计两支轮询: 服务端不写自引用行到 `server.out.log`(2026-12-14 起改落 `server.diag.log`, 套件成对断言: out 里 0 行 + diag 里 >= 1 行),只读态不启轮询,403 后归零停表且可恢复,rotated 成功路径不回归. 自起实例 + 临时日志目录 | Chrome |
| `logboundcheck.mjs` | 运行日志边界: 900000 字符裁剪(面板与缓冲必须一致),off>size 的 rotated 回退,5MB 档的 maxKB 上限与单次 256KB. 自起实例 + 临时日志目录, **不碰真实 logs/** | Chrome |
| `logselectcheck.mjs` | T-20261221-01 方案 B 流式文本区专项: 运行日志/管理审计真实增量追加保持 pre 节点, 旧文本节点与选区; 真实鼠标拖选后追加仍可复制; 900000 裁剪时前缀选区推迟 (holdTrim), 触及 2000000 硬上限暂停 (holdPaused, off 不推进), 清除选区后延迟裁剪并恢复拉取; 保留尾部选区可裁剪且选区保留; rotated 有选区延迟重建/无选区立即重建; spRenderAdmin 局部更新不改审计 pre 节点与选区. 自起实例 + 临时日志目录 | Chrome |
| `admui.mjs` | 远程管理员在真浏览器里的整条路: 从局域网 IP 打开(只读) -> 页面登录 SCRAM -> 各分区解锁 -> **服务端 403 矩阵在 UI 上的镜像**(哪些键该灰/该放行) -> 踢自己 -> 退出 -> 四档布局. 含一条元断言钉"远程置灰走 aria-disabled" | Chrome + 一个非 loopback 的局域网 IPv4 (没有则跳过, 可用 `ADMUI_LAN_IP` 指定) |
| `p1check.mjs` | 设备 Chrome 完整链路: 站点登录页 -> `/api/login` -> 主应用 -> 管理员 SCRAM -> 日志轮询 -> 站点退出 -> 无效 sid 的真实 401 -> 恢复; 兼钉限流两侧(未登录浏览不累计 / 连续错误密码仍 429). 2026-12-17 起日志目录可由 `P1_LOG_DIR` 覆盖; 8s 阶段改 17s 以覆盖 15s 推送兜底周期 | 设备 Chrome + `LS_PASS`, 缺任一项自动跳过 |
| `logstreamcheck.mjs` | **取证工具, 不进 runall**: 两端(桌面 Chrome + 移动端)分机/并发/登出/轮转四阶段的原始数字, 用来做整改前后对照 | 双 CDP + `LS_PASS` |
| `tmodel.mjs` | 卡片尺寸模型 T(2026-12-11 起; 2026-12-23 三档 1278/2560 双目标缓增). 钉住: 桌面小号/中号/大号沿各自曲线且单调不减 / 小号1278为6列x约194.17, 2560为12列x约196.92 / 中号1278为4列x295.25, 2560为8列x298.875 / 大号1278为3列x397, 2560为6列x约401.17 / 三档目标点居中余量约0 / >=2560封顶(3000/3200/3840) / gridCardWidth兜底197-299-402 / 已采样中间段(600~980)连续 / 全程无 >10px 卡宽跳变 / 无横向溢出 / 卡片1:1 / 桌面余量居中 / 手机段六个宽度 offsetX=0. 共享文件夹分区网格三档曲线另由 spgrid 覆盖. 自起实例 + 临时数据目录 | Chrome |
| `spgrid.mjs` | 共享文件夹分区网格三档视口缓增(2026-12-23 T-20261223-08). 钉住: `#spFolders[data-sz=s|m|l]` 的 `--sp-c` 为分段视口函数 / 1278 命中为 s 7列x130.1429, m 5列x184.6, l 4列x232.25 / 2560 命中为 s 16列x131.4375, m 11列x193.9091, l 9列x237.8889 / 两目标点居中余量约0 / m 1125起, l 1109起自旧固定值过渡到1278无台阶 / 小号缓增线约1137起抬 / 1000~1300密采样与到3840共65个宽度点沿曲线, 卡宽不减, 无横向溢出, 卡片1:1 / >=2560封顶 / <=1100保持旧值130/154/190 / 561~800仍旧固定值 / <=560三档都两列1fr铺满. 更新后 44 通过 / 0 失败. 浮层网格另见 `ovgrid.mjs`. 自起实例 + 24个临时共享根 + Chrome | Chrome |
| `ovgrid.mjs` | 添加文件夹浮层与选择文件夹浮层网格三档视口缓增(2026-12-23 T-20261223-09). 钉住: `#spAddOvl` 与 `#spPick` 共用同一组 `--sp-c` 分段视口函数, 在真实 11px 垂直滚动条下 / 1278 命中为 s 6列x145.36, m 5列x174.836, l 4列x220.05 / 2560 命中为 s 7列x152.98, m 6列x178.48, l 4列x272.23 / 两目标点居中余量约0, 卡片1:1 / 801~3840 共52个宽度点沿曲线, 卡宽不减, 1100~1300过渡相邻变化<=5px, >=1553浮层封顶后卡宽与列数不变 / 3条目录无滚动条时卡宽与列数不变, 多出的11px居中平分 / <=1100与721~561保持旧固定值130/154/190 / <=560添加浮层两列1fr, 选择器92px固定列宽且居中 / 全程无横向溢出与JS异常. 自起实例 + 36个临时目录 + Chrome(不加 `--hide-scrollbars`). | Chrome |
| `cardmenustyle.mjs` | 手机网格卡片菜单按钮样式(2026-12-23 T-20261223-07). 钉住: 361px 三档 ⋮ 移到缩略图右上角, 玻璃深胶囊 22x20 / r6 / 深蓝56% / blur8px / 浅色三点 / 内描边+外投影 / 30x30 透明热区完整在卡片内且不压标题与副信息 / .meta static 且 6+8 内边距 / 名称与副信息 padding-right 0 / 名称槽 = 卡宽-16 / 卡片仍1:1与4:3:2列卡宽约80.8/109/166.5 / 桌面1280三档仍原透明灰点24x24在文字区右下角并保留22或26名称让位 / 361列表行仍原24x24透明样式. 自起实例 + 临时数据 + Chrome | Chrome |
| `imgplaceholder.mjs` | 图片占位彩色内联 SVG(2026-12-24 T-20261224-01). 钉住: `public/index.html` 无 U+1F5BC 且只有一份 `IMG_PLACEHOLDER_SVG` / `iconHtml` 与 `iconSpan('image')` 共用同一 SVG, 其他字符保持原行为 / 五处运行时路径(网格缩略图与原图 onerror, 列表 onerror, 手机 `thumbBox` 无背景图, `coverFallback` 先 dims 占位再试原图最后 SVG) / 正常图片不出现占位, 文件夹 📁 / 视频 🎬 / 音频 🎵 / 其他 📄 不变 / 1278 与 2560 桌面三档网格和列表的列数, 卡片/行高, 1em 宽高, 居中, 无溢出 / 390px 手机三档网格和列表无媒体节点与背景图回退 / 浅色与深色截图落 `docs/work/T-20261224-01/shots/`. 自起实例 + 临时数据 + headless Chrome | Chrome |
| `homecardprefs.mjs` | 主页卡片显示偏好(2026-12-24 T-20261224-02, 同日开关宽度校准 R2). 钉住: `localStorage['fb-home-grid-cards']` 15 个布尔状态默认全开, 归一化只认明确 false, 未知字段忽略, 不存 `all`; 单开关只改目标档位/项, 批量写三档, 恢复默认只改本组, 写失败(抛错与静默不存)保留内存并提示, 无服务端保存请求/Cookie; 设置分区位于字幕样式之后, 上方预览框 + 下方 5 开关, 名称分段 8.5em 限定词列/尾词同列, 副称逐字与内联 SVG 三点 17px 底框, 开关为纯 `.sp-seg` 外框 104x32px/每格约 50.5x30px(与同页 "自动寻找封面" 同宽, 不用管理页 `.onoff` 79px 紧凑口径, 390 窄屏也保持 104px), 计数 5/5/5/15, 批量混合态, 初始预览跟随主页档位(含主页浮层重开与 `/settings` 首次 boot), 代表卡片 Folder/Picture.jpg/video.mp4 与批量固定三槽映射, 预览即时显隐与进度让位; R3/R4 预览框优化: 桌面/<=560 顶部内边距 52/50px; R4 固定预览框高度 256/190px, 单档 s/m/l 卡片与批量网格在工具栏下方内容区垂直居中, 1280/720/390/320 四模式外框底边与控制项/恢复默认位置完全不动, 小号卡片距工具栏约 43.5/27.5px, 批量档位标签约 9.5/7.5px; <=372px 单档与 <=342px 批量按 104:94:82 等比连续缩放, 320px 四种模式卡片都在内容盒内且档位大小关系保留; 浅色工具条浅底深字+强调蓝选中, 深色保持原浮层; 恢复默认 lv1 提醒框文案/焦点/取消/Esc/遮罩/确认/批量模式保留; 主页网格 `#vgrid .card` 五类显隐/四组合/文字宽度回收/卡片尺寸列数居中余量不变, 搜索与筛选结果生效, 列表/共享文件夹/添加浮层/选择浮层不误伤, 更多按钮隐藏后右键与长按仍开菜单且锚点回退到卡片, 隐藏按钮不进入 Tab, 卡片点击仍打开; 390/720/721 预览按钮位置与玻璃胶囊, 390 批量计数不溢出, 两宿主一致; 多标签页 storage 同步(本键与 key===null)不回写. 自起实例 + 临时数据 + headless Chrome; 截图落 `docs/work/T-20261224-02/shots/` | Chrome |
| `tmodel-phone.mjs` | **取证工具, 不进 runall**: 真机(emulator-5554, 361 CSS 视口)截图取证, 验证手机段 4 列 / 无横向溢出. 需要 adb 与已 boot 的模拟器 | adb + 模拟器 |
| `vresize.mjs` | 拖动跟手与节点复用. 拖窄后卡宽跟不跟 / 拖动中不横向溢出 / 节点复用(标记还在) / 停手后布局自洽 / 只拖高度还能继续重画 / 列表模式不重建 / 设置页竖滚动条不横跳 / 手机档仍正方形 | Chrome |
| `sbprobe2.mjs` | 手机段滚动条总策略(2026-12-11 起). 用户定案: 移动端只有 4 项显示滚动条(.ov-submenu / #moreMenu / #spLogText / #spAuditText), 其余全部隐藏不占位. 断言: 十项隐藏容器 sbW 必须 ~0 且 scrollbar-width 为 none / 四项保留必须 sbW > 0 且 auto(继承全局 11px) / 桌面段作对照. 不造业务状态, 秒级 | Chrome |
| `sbdevice14.mjs` | **真机全量核对, 不进 runall**: 在 emulator-5554 上同时连 Chrome 156 与 Via/WebView 124 两个 devtools socket, 注入全部 14 个容器, 逐项比对占宽. 钉的是"两个引擎表现一致" -- 这是 2026-12-11 那次 Via 与 Chrome 滚动条不一样的根因所在(WebView 124 不认 scrollbar-width). 容差 0.5px(DPR3.5 取整残差) | adb + 模拟器 + 已装 Via |
| `sbprobe.mjs` / `sbprobe3.mjs` | **取证工具, 不进 runall**: sbprobe 运行时枚举所有 overflow 容器(走 /settings 独立文档, 按 spShowSec 逐分区); sbprobe3 专查六容器清单之外的三处(.vmenu.dp-panel / .ov-link / #vChoose .vc-card). 两者用来**发现**漏网, 不用于回归 | Chrome + 一个在跑的服务 |
| `sbdeskfull.mjs` | 桌面端(1313x900)全屏态的高度链与选区. 2026-12-12 起: `spPreWrap()` 给 pre 包了层 `.sp-prebox`, 而外壳规则原本只写在 `@media (max-width:720px)` 里, 桌面端那层 div 无样式 -> 全屏态 flex 高度链断掉, pre 退化成内容高度, 既没条也滚不动. 断言两个文本区 pre 占容器 > 50% 且能滚. 2026-12-17 起追加: 顶栏 `.lg-bar` 禁选, 日志与审计进出全屏先清选区 (`rangeCount === 0`), 全屏标题上真实鼠标拖动不产生选区, 正文 `.sp-log` 仍可真实鼠标拖选, 通用重画函数不清理选区. 手机段套件与真机套件都看不出这类"只在某个断点生效"或桌面全屏专属的错误 | Chrome + 一个在跑的服务 |
| `sbrepaint.mjs` | 方案 B 契约 (T-20261221-01 起): `spRenderAdmin()` 的周期/配置刷新只局部更新 chan/sess/perms 面板, `#spAuditText` pre 节点不得被替换, 滚动位置与选区保持. 四个带选区组合 + 一个无选区组合; 注入并还原合成会话, 必须真的出现在会话面板才算走到局部更新路径 (防假绿); 另留运行日志 `spRenderLog` 显式重建的对照, 该路径仍重建节点并从缓冲回填而保持滚动位置. 主动调 `spRenderAdmin()` 而非等轮询 | Chrome + 一个在跑的服务 |
| `sbauditjump.mjs` / `sbauditsrc.mjs` | **取证工具, 不进 runall**: 前者每 200ms 采样审计文本区的 scrollTop 并包装 `spRenderAudit`/`spRenderAdmin` 计数, 报每次跳变的时刻与幅度; 后者记 `adm`/`sess`/`log` 三条域的 `lastSig` 变化, 用来判定"是谁在触发整块重画". 两者是 2026-12-12 那条跳变报障的取证链, 结论已固化成 `sbrepaint` | Chrome + 一个在跑的服务 |
| `sbbarleak.mjs` | **取证工具, 不进 runall**: 用 `WeakRef` 拿住第一个 `<pre>`, 强制重画 N 次后强制 GC, 看旧节点是否被 `ResizeObserver` 钉住. 2026-12-12 实测结论是**没有泄漏**(9 个引用存活 1), 留着防以后有人给 `spBarAttach` 加进强引用 | Chrome(带 `--expose-gc`) + 一个在跑的服务 |
| `cssvar.mjs` | CSS 变量必须有值(2026-12-12 起). 静态侧解析 `app.css`(剥注释)交叉核对定义与使用, 运行期在 light/dark 两端主题下逐个读 computed 值. 钉的是"被 `var()` 引用且无兜底值的变量必须解析出非空" -- 少一个, 对应控件就退化成透明底白字且**不报错**. 两处按直觉写会假阳性: 不剥注释会把注释里的 `--x:` 当定义(实测 `--sp-mh`); 不区分作用域会把 `#viewer` / `#spAdminBody` / `.sp-ovrow` 上的局部变量当全局(实测 6 个) | Chrome + 一个在跑的服务 |
| `themedark.mjs` | 暗色主题体检(2026-12-12 起). 强制 `data-theme="dark"` 后验 12 个核心变量非空 / `body` 背景不透明 / 正文对比度 >= 4.5(WCAG AA) / 设置页容器不塌陷, 并对设置页与主页各截一张图存 `test-manual/`. 与 `cssvar` 分工: 前者只看变量有没有值, 这支看"暗色下看不看得见". ⚠ 两页必须分开断言: 设置页把 `app.css` 内联成 `<style>`, 主页用 `<link>`, 而 BOM 在两种载入方式下表现完全不同(实测内联失效 / link 正常) | Chrome + 一个在跑的服务 |
| `capcheck.mjs` | 视频缓存上限整改的浏览器与接口回归(2026-12-13 起, 2026-12-17 扩展): 新建默认 `unlimited / 0 / 10 / 20` 与旧存盘不迁移 / 服务端夹取与 `capFixed=0 -> 1` / 三个可编辑框的空串, 字母, 小数, 范围拒绝与恢复 / 最大值与手动值的独立 `[GB|TB]` 视图, 换算取整, localStorage 两键独立与异常回退, 切换不写盘 / 自动只读框 GB 取整与 TB 两位小数 / 五分支公式, TB 结论句与精确字节告警 / `capFreeMissing` 时 `不限` 文本态, `acc-warn` 与超限告警互斥 / `PLAY_CACHE_MAX` 锁定与单位预览 / 1280, 560, 420 宽度无溢出. 起**四个**临时实例: 普通, 环境变量锁定, statfs 缺失, 旧配置种子 | Chrome |
| `cuecheck.mjs` | 字幕样式默认值与字色调色板 (T-20261222-02). 新配置默认背板 0% / 细描边 / #ffffff / 400 与恢复默认置灰, 未进设置页灯箱生效; 旧标识符 white/yellow/cyan/gray 迁移到历史色值, 旧默认 75/soft 不强制迁移; 10 个预设顺序/值/点击/持久化与浮层打开时保持打开并同步控件; 五档文字边缘顺序/默认/combo 精确阴影/切换/持久化; 自定义浮层打开关闭/Esc 焦点归还/外部点击, 色域板拖动与 pointercancel, 方向键步进与失焦记录一次, 色相 input/change, HEX 合法非法/Enter/失焦, 纯黑可选与无预设选中; 最近使用空态隐藏/仅记自定义非预设色/去重/最新在前/上限 6/刷新持久/点击置顶且浮层保持/恢复默认不清空/损坏存储过滤/清空; 恢复默认文案与四项回默认; 窄视口 5+5 网格, 五档文案不裁切不换行, 浮层与最近使用不溢出, 透明点击区约 36px; 全流程无 JS 异常与无新增网络请求. 自起临时实例 + 临时数据目录 | Chrome |
| `numcheck.mjs` | 高级设置数值框校验与 toast 统一 (T-20261218-01): 封面 2 框, 缓存上限 3 框, 保留期 4 框, 搜索 6 框, 管理员 2 框. 每框覆盖空串, 字母, 负数 (适用时), 小数 (整数档), 上界外均不提交/不写盘, 回填原值并弹统一模板; 合法边界可保存; browse 镜像同步; 保留期月/日单位; 搜索失焦与[全部保存]整批拒绝; 管理员小时档小数与上下界, 非法不进确认窗; 先 trim 判空再 Number; 全过程临时数据目录与临时端口 | Chrome |
| `channels.mjs` | MP4 音轨声道数(2026-12-13 起). 背景: `mp4Tracks` 读 `stsd.abs + 16` 当 `channelcount`, 那是 sample entry 负载 + 0 即 6 字节 reserved, **恒为 0**. 后果不是少一个数字: `channels = 0` -> `convertPlayable` 的 `srcCh = 0` -> 走 `-b:a 192k -ac 2` 分支, 5.1/7.1 源被静默下混成立体声, 而紧邻注释明写不许这样做. 修法**必须分两条路**, 单一来源都会错: AAC 读 `esds` -> `AudioSpecificConfig` 的 `channelConfiguration`(实测 7 部单声道 AAC 的 `channelcount` 全是 2, ffprobe 说 1), 其余编码(TrueHD / AC-3 / DTS)读 `AudioSampleEntry.channelcount`(没有 esds). 现场用 ffmpeg 生成 4 个夹具(AAC 1/2/6 声道 + AC-3 6 声道), 每个都比对服务端 `/api/play/plan` 的 `audios[0].channels` 与 ffprobe, 另加"不许是 0"的守门断言. 已用变异验过(改回 `+16` 后 8 条红, 表现正是 `channels = 0`). 5.1 夹具用 6 条不同频率 `amerge`, 不用 `pan`(部分构建解析不了增益写法) | ffmpeg + ffprobe |
| `trimplan.mjs` | 转封装缓存清理的"算/删"拆分(2026-12-13 起). 准入拒绝(作用 B)要在**提交任务之前**回答"这部片装得下吗", 那时绝不能删任何东西 -- 先删了才发现还是不够, 用户既没看成片又丢了缓存. 原来 `trimPlayCache` 把"算"与"删"写在一个函数里, 只有"先删后判"一种用法; 现在拆成 `planTrim`(纯算) / `applyTrim`(只删) / `trimPlayCache`(组合, 留给转封装起跑前腾地方那一处调用点). 拆分本身不改任何数字, 但重写一遍容易把边界条件改掉, 所以本套件把**旧实现原样抄一份当参考实现**, 在同一批构造的桶上逐个比输出: 9 个用例 × (删掉个数 + 剩余文件集合), 覆盖不够上限 / 刚好够 / 全部受保护 / 部分受保护 / 单片超上限 / `needBytes` 推高 / 空桶 / 不限模式 / 刚好不够一个. 另钉三条拆分后才有的性质: `planTrim` 调完文件一个不少 / `over` 与 `need > freeable` 等价 / `applyTrim` 够了就停不多删. 已用两个变异验过断言有效(去掉"够了就停"红 6 条, 去掉 5 分钟保护红 2 条). ⚠ 不 `import` `server.js`(一执行就起服务), 用正则切出三个函数体在沙箱里 `eval`; 切不到就报错, 不让测试静默变成空跑 | 无 |
| `admit.mjs` | 作用 B 准入拒绝(2026-12-13 起). 两条机制不要混: **作用 A 超限提示**是 `playBytes > capLimit` 时面板挂橙三角, 不删不拦, 是事后陈述; **作用 B 准入拒绝**是 `needBytes` 装不下时拦任务, 是事前算术. 三层验证: 层 1 单元(`admitPlay` 的四种结论: 放行 / `cap` 清不出来 / `trim` 清了就够 / `disk` 物理不够, 外加不限模式 / `freeBytes=null` / 8GB 地板陷阱 / 边距四条边界) / 层 2 集成(装不下时提交被拒, 且**盘上文件一个不少**) / 层 3 真机(已实测). 判据取严: 策略约束 `playBytes + needBytes <= capLimit` 与物理约束 `needBytes <= freeBytes - margin` 各判一次, 不能合成一个 `min` -- `capLimit` 有 8 GB 地板, 盘只剩 5 GB 时它报 8 GB, 按策略判会放行 6 GB 的任务然后写到一半 `ENOSPC`. 层 2 那条"文件一个不少"是核心: 拒绝路径最容易出的 bug 是**先删了才判断装不下**, 删完发现还是不够, 任务没起,缓存没了. 已用变异验过(在 `admitPlay` 里插"先删后判", 3 条红, 表现 `4 -> 0`). ⚠ 夹具路径必须是 `<cache>/.thumbcache/play/<两位分片>/<40位键>.mp4` -- `cacheDir()` 返回 `.thumbcache` 那一层, 第一版放在 `<cache>/play` 差一层, `planTrim` 收到 0 个候选, 断言看着绿但测不到那个 bug | 无 |
| `refusecard.mjs` | 拒绝卡的前端部分(2026-12-14 起). 作用 B 的服务端 2026-12-13 就落了(`7e7c316`), 前端一直没读 `refused` -- 服务端说"装不下", 界面却掉进失败卡, 还带一颗"再试一次", 而按算术重试必然同样结果, 用户白点. 三层验证: 层 1 服务端回包(`refused` / `refuseReason` / `kind` / 四个数字 / `playBytes`) / 层 2 前端四种组合(`cap`|`disk` x `remux`|`transcode`)的标题,副标题,三行数字,单颗按钮 / 层 3 拒绝不写 `playJobs` 也不动盘. 三段分工: 标题只写判据(超出缓存上限 / 磁盘空间不足), 副标题只写后果(无法提交转封装\|转码任务, 动作词用 `convertWord(kind)`), 数字区只写量(需要 / 上限可用或磁盘可用 / 当前占用). ⚠ 夹具必须先把 `#viewer` 弄成可见: 它默认 `display:none`, 灯箱没打开时里面**所有**元素 rect 都是 0x0, 第一版量出按钮宽 0,报"撑满 0%", 看着像 CSS 坏了 -- 是夹具没把容器摆出来. ⚠ 断言不写死两位小数: 3059793920 字节 = 2.8496... GB, 一位小数舍入是 2.8, 而样板图上写 2.85; 期望值按同一个换算函数算, 顺带把"小于 0.1 GB 用两位"这条规则钉住. ⚠ 量高度要量 `.can-card`, 不量 `#vCancelled`(后者 `inset:0` 铺满灯箱, 高度恒等于灯箱). 已用三个变异验过断言有效(去掉 rows 清空 -> 行数累积到 6/9/12 红 5 条; 副标题写死转封装 -> 红 2 条; 去掉 `flex-grow` -> 按钮 24.2% 红 4 条) | 一个在跑的服务 + Chrome |
| `e2e.mjs` | 端到端走流程(2026-12-12 起). 点 11 个分区(含 homegrid 专用映射) / 5 个分区的折叠面板全收全展 / 运行日志进出全屏 / 切主题 / 切 4 个视口 / 回主页, 全程要求 `Runtime.exceptionThrown` 与 `Log.entryAdded(error)` 为 0, 每步之后页面不能塌(高度归零 / `display:none` / 背景透明 / 缺容器). 与 `mobilecheck` 等"量布局"的套件互补: 那些不点按钮, 抓不到"点完之后状态坏了" | Chrome + 一个在跑的服务 |
| `faultinject.mjs` | **工具, 不进 runall**: 注入故障验套件会不会红. 十三个注入项覆盖五支新套件, 四个 lint 与两张清单(BOM / 删变量定义 / 回退审计修复 / 折叠默认开合 / 折叠类名改名 / body 背景透明 / parts.json 删条目 / 改名成幽灵条目 / 归属改成非法值 / CHANGELOG 改坏定案路径 / 删掉一条定案登记 / 版本小节改错号 / 派生文档缓存键删 t.src). 每项必须写期望红绿, 锚点必须恰好出现一次, 恢复走 `git checkout` 且在 `finally` 里无条件执行, 收尾再查工作区干净. 用法: `node test/faultinject.mjs [id...]` / `--list`. ⚠ 要注入的文件有未提交改动时拒绝运行(exit 2) | 一个在跑的服务 + 干净工作区 |
| `sbrealtime.mjs` | 两条流的实时性 + 增量不丢(2026-12-12 起, 2026-12-13 方案 D 后扩充). 背景: 用户报"关于[管理审计]和[运行日志]的实时性", 实测发现审计会**静默丢记录** -- 根因是 `/api/admin/audit` 的 `if (off > 0)` 无条件丢掉第一个换行之前的内容, 而增量场景里 `off` 几乎总是正好落在行首, 整条记录被当"半行"丢弃且 `next` 已推进 = 永久读不回. **2026-12-13 起方案 D(SSE 推送)上线**, 断言随之变成三层: 1) N 轮造的标记必须全部到达页面(不丢); 2) 两流中位都 <= 300ms(推送下限, 远低于 interval) 且同量级 0.3x-3x -- 旧版"延迟比 1.5x-8x"的前提是"延迟由 interval 决定", 推送后自然变成 1.0x, 那条已重写; 3) **广播必须触发增量而非全量重拉**: 抓 `/api/log` 的 `off` 参数, 修之前每次广播都是 `off=null` 重拉 22KB, 修之后单调递增. ⚠ 前置: 服务 stdout 必须重定向到 `logs/server.out.log`, 否则运行日志不增长, 这支会假绿. ⚠ 造事件前必须先把 `off` 推到末尾, 否则首次拉取会把标记一起读走, 延迟测成假的. 实测方案 D 后 运行日志中位 101ms / 审计 110ms. **2026-12-13 补 RT-12**: 钉"停在非日志分区时不得发出任何 `/api/log` 请求". 来历是用户真机报的现象 -- B 机在 [视频播放]/[搜索与索引] 时服务端日志持续成对出现 `GET /api/play/jobs` + `sync broadcast keys=log`, 在别的分区不出现. 根因在方案 D 自己: `log()` 每写一行日志就广播, 而前端 `spSyncInvalidate` 只挡 `manual` 域, stream 域的 `manual` 恒为 false, 于是不在日志分区也照拉; `log()` 又是每条请求都写的, 所以"别的分区在轮询"本身就制造持续的日志拉取(实测停在 [视频播放] 30s 拉 20 次 9690 字节, 新开页面第一次广播还会 `off=0` 把整个文件读完). 前几节全部在"日志域已激活"前提下测量, 一次都没问过"不在该分区时该不该发" -- 这正是本项目反复出现的结构性盲区. ⚠ RT-12 必须带**阳性对照**(`jobs > 0` 且两域 `active === false`): 光断言"0 次"在"守卫生效"和"页面根本没在工作"两种情况下都成立, 没有对照的 0 什么也证明不了. 判别力已实测: 抽掉守卫后这支从 17 通过变成 15 通过 / 2 失败(`/api/log=13`, 缓冲 91155 -> 91369), 其余 15 条仍绿 | Chrome + 一个在跑的服务(stdout 已重定向) |
| `bgpanel.mjs` | 后台任务面板与底部完成通知栏 (T-20261228-06/07/08, 2026-12-29 起). 临时实例 + headless Chrome + 仅拦截 `/api/play/jobs` `/api/play/done` `/api/play/cancel` 的 fetch 夹具. 钉住: `#bgChip` 无任务不建节点, 默认收起 52/46 圆形 (right 28/14, bottom 28/14), 转圈 18/16, `fb-bgchip-collapsed` 仅 `'0'` 恢复展开, 展开焦点到 收起 / 收起与 Esc 回圆点; 面板头部/摘要/逐条行, 桌面与手机两行 grid 尺寸 (面板 360x246 与 333x279, 2 条 180/230, 行高 85/86, 状态列 78/40, 轨道 136 或手机等长 141, 按钮 46x28 / 51x36, 手机隐藏速度文字), 排队中 `查看` 原生 disabled + aria + title 且尺寸不变, 禁用点击不触发 openRel, 可用 `查看` 触发 openRel 与卡片 `done-hit`; 列表渐隐 18px 只在可继续滚动时显示, 滚到底消失, pointer-events none; 完成通知栏单条 / 多条折叠 (默认收起, `aria-expanded` / `aria-controls` / `aria-labelledby`, 全部已读在三角左侧, 三角展开 `rotate(-90deg)`, 桌面行高 49/50 与手机 56/57 同高摘要行, 2 行展开高 151), 5 条链路 5->4->3->2->1 保持折叠面板且 1->0 消失, 逐条确认回包 ack, 全部已读在收起状态可用, 打开 调 openRel + 高亮 + ack, 未确认事件刷新后仍在, 已确认刷新后不出现; 取消后焦点回收 (同索引下一可用按钮, 排队行取 取消, 无行回 topFab 或 #main); 布局联动: 桌面 1014 宽屏分列 (dock left 28 bottom 28 560x49, panel right 28 bottom 28, 间距 38, topFab 286), 900 窄屏 dock 居中上移 bottom 287 与 topFab 286 不重叠, 1440 分列, 手机 361 dock 337x54 bottom 14 / panel bottom 81 / topFab 372, 收起 139, 无 dock 收起 72 / 1 条面板 144 与 topFab 170, 无任务 topFab 28/14; toast `--toast-lift` > 0. 全程无页面异常 / console error / 横向溢出; T-20261229-01 起另钉住任务类型取服务端 `kind`: 排队/准备中的转码任务 `tier=null` 仍显示 `转码`, 缺 `kind` 且无 `tier` 时面板与卡片角标显示中性 `处理中` 而非默认 `转封装` | 无头 Chrome + 临时实例 |
| `configwarn.mjs` | 配置告警迁入设置页分区 (T-20261231-02). 自起临时实例 (损坏的 folders.json / users.json) + Chrome: 无旧黄条 / warnings / sharp 长文案; folders 与 users 告警条, 关闭与复发语义; 保存修复后消失; 远程内容响应字段收敛与远程管理员视角无告警色; 程序信息两行; 主页损坏与健康空态对照 | 自起实例 + Chrome |
| `configwarnplus.mjs` | 配置告警补测 (T-20270101-01, T-20261231-02 附注 N1/N2/N4). N1: LAN IP 非回环来源 + fb-sid + SCRAM x-admin-sid, 真实远程管理员 /api/config?full=1 字段收敛与设置页无告警条/告警色. N2: 临时程序副本 icacls 拒绝 WD,AD, appDirWritable=false, 配置落数据目录, 程序信息显示 不可写 + 配置已放在数据目录. N4: 损坏 folders.json -> 设置页修复 -> 两次浏览器返回 (先过既有守卫) 命中 bfcache (同文档 token + pageshow.persisted=true) -> 主页重拉配置并显示新文件夹 | 自起实例 + Chrome; N2 需 Windows NTFS ACL |
| `warnbtnstyle.mjs` | 告警条按钮定案样式 (T-20270101-02). 真实 headless Chrome + 临时损坏配置实例: 浅/深主题 x 桌面 1280 / 361px 视口下 `.wbtn` 与 `.wbtn.ghost` 计算文字色等于 `--fg`, `.wbtn` 边框等于 `--warn-line`, ghost 背景与边框透明; 真实指针 hover 后 `.wbtn` 边框变 `--warn`, ghost 变 `--warn-bg` 底 / `--warn-bd` 边 / `--fg` 字; 真实 Tab 依次聚焦两颗按钮且 `:focus-visible` 外环 2px `--acc` 偏移 2px; 尺寸 70x32 / 78x36, 圆角 8px, 字号 12px, 字重 400, 顺序左 ghost 不再提示 / 右 暂不提示, 桌面告警条高度 50px; 两颗按钮均无 `title` 属性; 不新增 `--warn-btn` / `--warn-btn-hover` | 自起实例 + Chrome |
| `warnnav.mjs` | 左侧设置分区导航告警符号 (T-20270101-03). 真实 headless Chrome + 临时损坏配置实例: `#spNav` 的 folders / users 按钮在 `.nvt` 后带 `.nvw` (U+26A0 无 VS16, `aria-hidden="true"`) 与 `.nvw-sr` (`配置异常`), 仅 `.nav-warn` 时显示; 浅/深主题 x 1278 / 930 桌面侧栏, 700 桌面窗口 (窄导航面板) / 900 触控模拟 (粗指针窄面板) / 560 / 361 / 320 下符号盒 15x15 / 13px 与 14x14 / 12px, 计算色等于 `--warn-fg`, 无背景 / 边框 / 圆角 / 阴影, 位置相对 `.nvi` 瓦片右上角 (窄面板为 20px 瓦片 + 14px 角标, 与管理者决策 2027-01-01 07:04 一致); 当前告警项瓦片为 `--warn-bg` + `--warn`, 行选中为蓝色胶囊 + 加粗 `--fg` 标题; 非告警当前项仍为蓝色实心瓦片; 两侧损坏 / 仅一侧损坏 / 健康 / 当前告警 / 修复后状态; 320px 沿用既有省略号截断且 361px 以上标题完整; 通过 CDP Accessibility 核对按钮可访问名称包含 `配置异常`, `aria-hidden` 符号不进入名称与全局 AX 树; 点击符号本身仍触发对应导航项 | 自起实例 + Chrome |

### 双击守卫的已知边界

- **刷新已修复**(2026-11-07): 刷新保留当前条目的 `history.state`, 页面重载时曾重复压一条守卫条目, 导致多按几次返回才退得出去. 现在 `spGuardPush` 直接复用栈顶已有的本界面守卫条目, 弹窗开着刷新留下的孤儿条目由 `replaceState` 原地改写成守卫条目, 且 `spFrameSeq` 从当前条目 id 接上避免重复 id. 全程不新增可见界面, 不动 popstate 路由. `guardback.mjs` 的 H 组钉住"刷新后历史长度不变 / 仍是两次退出", I 组钉住"第一击后刷新"与"弹窗开着刷新"(后者 3 击, 旧弹窗条目本身仍要被吃掉). 样本阶段的"点击继续遮罩"因此不再需要.
- 主页**内嵌**设置页刷新后设置页自身不恢复(既有的驻留恢复 / hash 所有权问题, 与守卫无关), 此时守卫不介入; 独立文档 `/settings` 无此问题.
- 工具栏前进落回守卫条目时会清掉 armed 并重新开始计数(等于守卫自愈, 不会出现样本里"前进后一次返回就退出"). `guardback.mjs` 的 G 组已钉, 这一项属于已完成, 不是待办.
- 两击之间**没有时间窗**: 第一击之后 armed 一直留到退出或重新进目录层. 加时间窗需要超时后改动当前历史位置(补影子条目或发 forward), 会让历史结构与初始化路径再次错位, 且收益有限, 当前定案不做.

## 隔离性

套件的隔离性要按源码实际读的环境变量核对, 不能一概而论:

- **自起实例** (大多数 `base: false` 套件): 自己起临时端口 + 临时数据/缓存/令牌/日志目录拉起一份 `server.js`, 不碰正在跑的 8787 实例, 也不写真实 `logs/` 与 `LOCALAPPDATA`. 各支具体端口和环境变量见源码与 `runall.mjs` 的端口预检.
- **需要现成服务的套件**: `runall` 对 `base: true` 条目会设 `BASE=<--base 或默认 8787>`, 但各支实际读的变量不同: `setcheck` / `dlgback` / `guardback` / `sethash` / `mobilecheck` 默认读 `BASE` (其中 `mobilecheck` 默认 8787); `setovroot` / `mobmenu` / `widecheck` 只读各自的 `OPORT` / `MPORT` / `WPORT` 并自起 `server.js`, 不读 `BASE`; `sbdeskfull` / `sbrepaint` / `cssvar` / `themedark` / `e2e` / `sbrealtime` 读 `SB_BASE` 默认直连 `http://127.0.0.1:8787`; `p1check` 默认读 `P1_BASE` (`http://192.168.0.150:8787/`) 且写死本机日志路径, 需显式传隔离实例地址; `sbprobe2` 的 `base: false` 但读 `BASE` 默认 8787. 直接对真实 8787 跑这些套件前先确认它只读, 或改用 `--base=` / 对应环境变量指到临时实例.
- **真机/取证类** (`p1check` / `logstreamcheck` / `sbrealtime` 等) 需要设备 Chrome 或已运行且日志重定向的实例, 见各行"额外前提".

`setcheck` 单独隔离运行的例子 (临时实例监听 8799, 数据/缓存/日志都在 `%TEMP%` 下):

```bash
BASE=http://127.0.0.1:8799/ node test/setcheck.mjs
```

## 并行污染 (2026-12-10)

**不要同时跑两批测试.** 各支套件自己起服务与 Chrome, 端口是写死在源码里的默认值, 两批
一起跑就会抢同一批端口. 症状不是"报错", 而是**某支莫名其妙慢十倍或莫名超时** -- 结论会
指向错误的套件.

一次实测的账:

```
各支耗时加总            10.2 分钟
实际一轮(有外部干扰)     22.1 分钟     差 11.9 分钟
实际一轮(无干扰, 插桩)   10m10s        与加总完全吻合
```

差的 11.9 分钟全耗在端口互撞的重试与超时上. 当时外部那批测试占着
8795 / 8797 / 8798 / 8799 / 9335 / 9336 / 8896 / 9352, 与全量自用的
8794 / 8799 / 9336 / 9352 重叠.

现在 `runall.mjs` 起跑前会扫一遍这些端口, 被占就**立刻报错退出**, 并列出哪个端口
被哪几支套件需要. 端口从各支源码现抠 (`process.env.X || N` / `const PORT = N` /
`BASE` 默认 URL 里的端口三种写法), 不维护第二份硬编码表.

几条踩过的坑:

- **`--only=a,b` 不能穿过 PowerShell 的 `Start-Job`**: 逗号会被当成数组分隔符,
  `--only=fwlint,tierlint` 变成两个参数, Node 只看到 `--only=fwlint`.
  验证结果就是"跑 2 支却只出 1 支", 很容易被误读成 flaky. 要隔离跑就写个小 .ps1 或在
  子 shell 里跑, 别用 `Start-Job { node ... --only=a,b }`.
- **`getComputedStyle` 的序列化拼写会随浏览器版本变**: Chrome 158 起
  `align-items: flex-start` 算出来是 `flow-start` (CSS Box Alignment 改名). 断言这类
  属性要接受新旧两个名, 别锁浏览器版本 -- 锁版本会让整个项目对升级过敏.
- **`close` 事件可能比 `exit` 晚很多**: 套件起过 Chrome 或常驻子服务时, 孙进程可能
  短暂持有 stdio 管道. `runall` 因此补了 `exit` 兜底.

## 常用环境变量

| 变量 | 用在 | 作用 |
| --- | --- | --- |
| `CHROME_PATH` | `selftest.js` / `mobilecheck.mjs` | Chrome 可执行文件路径 |
| `SELFTEST_CDP_PORT` | `selftest.js` | 调试端口, 默认 9361 |
| `SELFTEST_DUMP` | `selftest.js` | 导出中间结果 |
| `SELFTEST_UA` | `selftest.js` | 覆盖 UA |
| `BASE` | `mobilecheck.mjs` | 被测服务地址 |
| `ADMUI_LAN_IP` | `admui.mjs` | 强制指定造"远程"用的局域网地址. 不指定时按私网段打分取最优(192.168 > 10 > 172.16-31), 排除 CGNAT 与 link-local; 只剩 loopback/VPN 时脚本自己跳过 |
| `LS_USER` / `LS_PASS` | `p1check.mjs` / `logstreamcheck.mjs` | 站点账号密码. `p1check` 没有 `LS_PASS` 就跳过 |
| `P1_CDP` / `P1_BASE` | `p1check.mjs` | 设备 Chrome 的调试端口(默认 9223)与被测地址. 模拟器可先 `adb forward tcp:9223 localabstract:chrome_devtools_remote`; 被测地址必须是设备可达的非回环地址 (局域网或 Tailscale IP), 回环 127.0.0.1 会免密, 测不出登录墙 |
| `P1_LOG_DIR` | `p1check.mjs` | 被测实例的日志目录(默认 `E:/LanShelf/logs`). 针对隔离实例跑时指向该实例的 `LANSHELF_LOG_DIR`, 否则读到的是真实服务日志; `runall --iso` 已自动设为隔离日志目录 |
| `MOB_CDP` / `MOB_BASE` / `DESK_CDP` | `logstreamcheck.mjs` | 移动端与桌面端的调试端口与地址 |
| `SB_BASE` / `SB_PORT` | `e2e.mjs` / `cssvar.mjs` / `themedark.mjs` / `sbrealtime.mjs` / `sbdeskfull.mjs` / `sbrepaint.mjs` | `SB_BASE` 是被测服务地址, 默认 `http://127.0.0.1:8787`; 这 6 支的 `SB_PORT` (9506 / 9502 / 9504 / 9508 / 9495 / 9501) 是它们自起 Chrome 的调试端口, 不是服务端口 |
| `LB_PORT` / `LB_CDP_PORT` | `logboundcheck.mjs` | 自起实例端口(默认 8902)与无头 Chrome 调试端口(默认 9361) |
| `DIR` | `mobilecheck.mjs` | 选择界面档位 |
| `TC_FFMPEG` / `TC_FFPROBE` | `transcodecheck.mjs` | 指定 ffmpeg / ffprobe |
| `MPORT` / `CDP_PORT` | `mobmenu.mjs` | 临时端口, 默认 8908 / 9352. ⚠ 端口被占用会直接报错退出, 不静默跑在别人的实例上 |
| `PLAYCANCEL_PORT` | `playcancel.mjs` | 临时端口 |
| `MP4ASYNC_PORT` | `mp4async.mjs` | 临时端口 |
| `ROOTREALPATH_PORT` | `rootrealpath.mjs` (subst 集成) | 临时端口 |
| `CUE_PORT` / `CUE_CDP` | `cuecheck.mjs` | 可选临时服务端口与 Chrome 调试端口, 默认各取空闲端口 |

## 约定

- 每个脚本都自带一段头部注释, 说明**为什么需要它** (通常是某次用户报的 bug) 和**要钉住的不变量**.
  改这块代码前先读那段, 比读断言更快理解意图.
- 新增脚本请沿用"退出码 0 = 过, 非 0 = 挂"的形态, 这样 `runall` 能直接按退出码判定.
  不要承诺 `node --test` 入口: 需要外部资源的脚本在 `NODE_TEST_CONTEXT` 下会打印 `SKIP` 并退出 0.
- 路径一律从脚本自身位置推 (`import.meta.dirname` 或 `__dirname`), 不要写死绝对路径,
  否则从别的目录跑会 ENOENT, 或者静默去校验另一份安装目录里的旧源码 (假阳性).
- **产物默认不写桌面**, 落 `test/` 或 `test-manual/` (过程存档区); 需要给人看就用预览面板打开.
  历史上往桌面放过一批样板和定案, 后来要逐份归档 + 改文档指针, 是白花的力气.
- **例外: 用户点名"临时放桌面 + 结案归档"时照办** (2026-11-12 二次明确). 此时按两段生命周期走:
  起草期放 `~/Desktop/`, 文件名带 `排查方案-` / `草案-` 前缀; **结案时移入 `test/`** 并把
  前缀改成 `定案-`, 桌面副本删除. 正文同样守零全角, 免得归档时还要再转一遍标点.
  判据: 桌面只是中转站, 不是终点 -- 没跟"结案归档"这句一起说, 就按默认条走.
