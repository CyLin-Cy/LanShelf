# LanShelf 待办与收口后残余清单

状态: current (工作清单, 不是契约; 完成一项后在对应任务包里留证据)

最后核对: 2026-12-24

写入原因: 用户 2026-12-16 要求把收口后剩下的任务记在本地, 供压缩上下文后恢复. 2026-12-18 由 admin-gate 刷新当前基线; 本文件纳入 git 跟踪.

## 0. 当前基线 (2026-12-22 核对)

- 仓库: `E:\LanShelf`, 分支 `main`, 已配置 `origin` 并推送. 本轮收口提交为 `13ffd84402687ff40a8c900980cce40765f846a9` (父提交 `606118d0c73ce58913d8e34c72402f29f1a9ce81`), 已推送 `origin/main`. `[实测]`
- 版本: `1.12.0` (`server.js` APP_VERSION 与 `package.json` version 一致, CHANGELOG 有 1.12.0 小节).
- 计划状态: `LanShelf 分阶段整改计划` 已收口; `LanShelf 三阶段改进路线计划` 于 2026-12-22 完成最终判定与书面残余接受, 见 `docs/decisions/D-20261222-01-three-phase-closure.md`. 第一阶段完成; 第二阶段主体完成并收口; 第三阶段 R3-03 完成, R3-01/R3-02/R3-05/R3-06 按残余接受, R3-04 未实施并按残余接受. 待办清单 B-1..B-5 口径下无在办必做项. `[实测 + 文档]`
- 最新全量 (T-20261222-01 实测): `node tools/dev/gate.mjs --full` (1.12.0) -> exit 0, node 26.15.0, 21m08s; quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full ok 1268.5s `COUNTS selected=95 passed=94 failed=0 skipped=1`; 唯一 skip 为 p1check 按设计无 LS_PASS; 日志 `docs/work/T-20261222-01/gate-full-2026-12-22b.log`. `[实测]`
- 最近回归与文档终检 (T-20261222-01 实测): `node test/runall.mjs --only=doc` 6/6, `fwlint` 零全角, `bomlint` 无 BOM, `commentlint` 违规 0, versionlint 1.12.0; 完整结果见 `docs/work/T-20261222-01/verdict.md`. `[实测]`
- 最新任务 (T-20261222-02, 2026-12-22): 字幕样式默认值与字色调色板已实施并收口. 产品提交 `569042a3926832c0ebaa9431a75471953987e0eb`, 收尾文档提交 `83d1512`; 验收 `verdict.md` 与修订复核 `verdict-r2.md` 均为 `[PASS]`; `cuecheck` 162/0, 隔离 UI 子集 7/7, 桌面探针 140/0, 模拟器 Chrome 真实触摸 45/0; `doc` 6/6, `fwlint` 740 文件零全角, `bomlint` 723 文件无 BOM; `node tools/dev/gate.mjs --full` exit 0 (quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full 1289.4s selected=96 passed=95 failed=0 skipped=1, 唯一 skip 为 p1check 按设计缺 LS_PASS), 日志 `docs/work/T-20261222-02/gate-full-2026-12-22.log`. 残余 N2/N3/N5/N6 与未单独验证的 Via/其他内核/真机输入法, 触发条件见 `docs/work/T-20261222-02/report.md` 第 8 节与 `docs/current/CONFLICTS.md` 的 T-20261222-02 记录. 已推送 `origin/main`. `[实测]`
- 最新任务 (T-20261222-03, 2026-12-22): 系统目录识别补全已完成并收口. `SYS_DIR_NAMES` 扩为 10 个 Windows 系统目录名, `listSingle`/`listRecursive` 系统目录过滤移到 `entryKindOf` 之后以覆盖 junction; `admsec` 238/0, `q06routes` 955/0, `doc` 6/6, `fwlint` 746 文件零全角, `bomlint` 729 文件无 BOM; 完整门禁 `node tools/dev/gate.mjs --full` exit 0 (quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full selected=96 passed=95 failed=0 skipped=1, 21m29s, 唯一 skip 为 p1check 按设计缺 LS_PASS), 日志 `docs/work/T-20261222-03/gate-full-2026-12-22.log`; 独立验收 `docs/work/T-20261222-03/verdict.md` `[PASS]`. 真实服务重启后 H: 根列表不再显示 `Recovery`. 残余见 `docs/work/T-20261222-03/report.md` 第 4 节. `[实测]`
- 最新任务 (T-20261223-01, 2026-12-23): 列表 ETag 改为稳定内容哈希并已收口. `listEtagForBody` 对排除 `jobs`/`queue`/`active`/`max` 的稳定列表 body 计算 SHA-256 128 bit 摘要, 生成 `W/"list2-<hash>"`; `listCache` 命中复用保存的 etag, 未命中或跳过写缓存仍返回内容 ETag; mtime/TTL 只用于服务端缓存失效. 产品提交 `283f501f2b330edce95cf36b83fc12b852bbcdf2`; `q06routes` 962/0, `admsec` 249/0, `q08methods` 83/0, `q10rss` 7/0, `doc` 6/6, `fwlint` 750 文件零全角; 完整门禁 `gate.mjs --full` exit 0 (quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full selected=96 passed=95 failed=0 skipped=1, 21m28s, 唯一 skip p1check 按设计缺 LS_PASS), 日志 `docs/work/T-20261223-01/gate-full-2026-12-23.log`; 独立验收 `docs/work/T-20261223-01/verdict.md` `[PASS]`. 真实 8787 已重启到 PID 6120, H: 列表返回新 ETag 且不含 `Recovery`, 旧格式条件请求 200, 新 ETag 条件请求 304 空正文. 残余见 `report.md` 与 `CONFLICTS.md`. `[实测]`
- 最新任务 (T-20261223-05, 2026-12-23): 桌面三档 T 模型双目标缓增已实施并收口. 小号按 T-20261223-04 校准为1278/2560: 6列x约194.17 / 12列x约196.92. 甲方同意推荐方案后, 中号扩大为1278四列295.25, 2560八列298.875; 大号扩大为1278三列397, 2560六列约401.17; 均保留列数并用1000->1278过渡线/1278->2560慢增线/上限封顶, 保持视口函数/floor列数/居中留白/1:1. `gridCardWidth` 兜底197/299/402. `tmodel` 28通过/0失败, quick9/9, cssvar8/0, widecheck52/0; 完整门禁94/96+1skip, 唯一numcheck因模拟器动态端口占用启动失败, 换空闲端口复跑75/0; 真实8787已返回新CSS. 产品与测试提交 `e627d85`; 报告与验收见 `docs/work/T-20261223-05/`. `[实测]`
- 最新任务 (T-20261223-06, 2026-12-23): 手机卡片标题截断与 `⋮` 样式样板已收口. 甲方先选 C 布局仅移动端, 经多轮样式对比最终选定 `STYLE 05 玻璃深胶囊`; 样板任务 verdict `[PASS]`, 生产迁移见 T-20261223-07. `[实测]`
- 最新任务 (T-20261223-07, 2026-12-23): 手机网格三档 `⋮` 已按选定玻璃深胶囊落地 (22x20, r6, 深蓝56% + blur8px + 浅色三点), 移到缩略图右上角, 30x30 透明热区; 标题与日期右侧让位归零, 三档标题整行. 仅 `<=720px` 生效; 桌面, 手机列表, 共享文件夹不变; <=400px 列表规则收窄为 `.li .list-more`. 新增 `cardmenustyle` 39/0, `tmodel` 28/0, `mobmenu` 134/0, 隔离 `setcheck` 666/0, quick 9/9, mobilecheck48/0, widecheck52/0, landscape33/0, cssvar8/0, tierlint108/0; 真实8787已返回新CSS. 证据与残余见 `docs/work/T-20261223-07/`. 产品提交 `3a4e11d`, 文档提交 `fd11788`, 已推送 `origin/main`. `[实测]`
- 最新任务 (T-20261223-08, 2026-12-23): 共享文件夹分区网格大/中/小已改为 1278/2560 双目标缓增. 仅改 `#spFolders[data-sz]` 的 `--sp-c`: 小号 1278 为 7列x130.1429, 2560 为 16列x131.4375; 中号 1278 为 5列x184.6, 2560 为 11列x193.9091; 大号 1278 为 4列x232.25, 2560 为 9列x237.8889; 两目标点居中余量约0, 卡片1:1. 低视口保持130/154/190固定值, 中号1125/大号1109起过渡, 小号缓增线约1137起抬; >=2560封顶. 列表, 手机两列铺满, 添加浮层, 目录选择器未改. 新增 `spgrid` 45/0, `tmodel` 26/0, 隔离 UI 子集 setcheck666/0, mobmenu134/0, widecheck52/0, cardmenustyle39/0, cssvar8/0, quick9/9通过; 真实8787已返回新CSS. 报告与验收见 `docs/work/T-20261223-08/`. 甲方已确认效果良好; 产品与测试提交 `2900ac0`, 文档与任务记录随收口提交并推送 `origin/main`. `[实测]`
- 最新任务 (T-20261223-09, 2026-12-23): 添加文件夹浮层 `#spAddOvl` 与选择文件夹浮层 `#spPick` 网格大/中/小已改为共用浮层视口缓增曲线. 真实11px滚动条下: 小号 1278 为 6列x145.36, 2560 为 7列x152.98; 中号 1278 为 5列x174.836, 2560 为 6列x178.48; 大号 1278 为 4列x220.05, 2560 为 4列x272.23; 两目标点居中余量约0, 卡片1:1. 低视口保持130/154/190固定值, 约1119~1156起过渡, 约1553浮层宽度封顶后卡宽与列数封顶; 无滚动条时多出的11px居中平分. 手机规则与列表未改. 新增 `ovgrid` 99/0, `spgrid` 更新为44/0, `tmodel` 26/0, quick 9/9, 隔离 UI 子集5/5套件(setcheck666/0, mobmenu134/0, widecheck52/0, cardmenustyle39/0, cssvar8/0), 真实8787已返回新CSS; 报告与验收见 `docs/work/T-20261223-09/`. 三档卡片网格桌面四宿主(主页/共享文件夹/添加浮层/选择浮层)已全覆盖. 甲方已确认效果无问题; 产品与测试提交 `e28fe22`, 文档与任务记录随收口提交并推送 `origin/main`. `[实测]`
- 最新任务 (T-20261224-01, 2026-12-24): 图片占位已由 Emoji 替换为定轨的彩色内联 SVG 照片相框, 新增唯一常量 `IMG_PLACEHOLDER_SVG` 与统一出口 `iconHtml` / `iconSpan('image')`, 覆盖列表 onerror, 网格缩略图与原图 onerror, 手机 `thumbBox` 无背景图, 文件夹封面 `coverFallback` 五处运行时路径; `public/app.css` 新增 `.ico-img` (display block, 1em x 1em, flex 0 0 auto); 文件夹/视频/音频/其他图标与正常图片路径不变. 新增 `imgplaceholder` 207/0 (真实服务 + headless Chrome, 含封面回退顺序, 1278/2560/390 三档布局, 浅深主题 12 张截图); 隔离 UI 子集 9/9 (setcheck666/0, cardmenustyle39/0, tmodel26/0, spgrid44/0, ovgrid99/0, mobmenu134/0, widecheck52/0, cssvar8/0, imgplaceholder207/0), selftest 284/0, syncaliascheck 11/0, quick 9/9, doc 6/6, fwlint 791 文件零全角, commentlint 0 违规, partlint 0 违规. `public/index.html` CRLF 22804, 裸 LF 0; 报告见 `docs/work/T-20261224-01/report.md`; 独立验收 `verdict.md` `[PASS]`, 提交 `8d9c449`. `[实测]`
- 最新任务 (T-20261224-02, 2026-12-24): 主页网格卡片五类元素 x 三档 15 个本地显示偏好已落地. `localStorage['fb-home-grid-cards']` 只保存 15 个布尔状态, 默认全开, 仅明确 false 关闭, 未知字段忽略; 高级设置 "常用" 组字幕样式后新增 `homegrid` 分区 `#spHomeGrid`, 包含预览框 (Folder / Picture.jpg 复用 `IMG_PLACEHOLDER_SVG` / video.mp4), 三档与批量设置切换, 当前档位 5 个纯 `.sp-seg` 开关 (外框 104x32px, 每格约 50.5x30px, 与同页 "自动寻找封面" 同宽; 限定词列 8.5em, 尾词同列, 副称含内联 SVG 三点), 计数最多 5/5/5/15, 批量固定三槽映射与混合态, 恢复默认复用 `spPermAsk` lv1 提醒框且保留批量模式. 初始预览在每次 `spEnter` 跟随主页当前档位; 手动切预览不写回. `applyViewMode` 按主页档位挂五个 `body.hgc-off-*` 类; CSS 仅命中 `#vgrid .card`, 控制类型/转封装转码进度/图片分辨率/视频时长角标与更多操作按钮, 进度开启让位类型, 关闭后类型按自身开关显示; 更多按钮隐藏时 `wireCardMenu` 实时回退卡片锚点并回收桌面文字右内边距. 新增 `homecardprefs` 237/0, 隔离相关套件 18/18 (setcheck669/0, e2e34/0, selftest284/0, partlint/commentlint/fwlint/bomlint ok, cssvar8/0, cardmenustyle39/0, mobmenu134/0, tmodel26/0, spgrid44/0, ovgrid99/0, q10ui61/0, q07behavior128/0, q07stores70/0, synclive120/0). 报告与截图见 `docs/work/T-20261224-02/`. `[实测]`
- T-20261224-02 后续宽度校准 (R2, 2026-12-24): 按甲方截图复核, "自动寻找封面" 实际输出纯 `.sp-seg` (按钮沿用全局 `padding:6px 13px`, 外框 104x32px, 每格约 50.5x30px); 主页卡片原先手写 `.sp-seg.onoff` 命中 79px 紧凑口径, 单格只有约 38px, 视觉偏挤. 已改为纯 `.sp-seg`, 在 `#spHomeGrid .hgc-ctl-side .sp-seg` 固定 `width:104px;flex:0 0 auto`, 保留内容高 30px + 上下边框共 32px, 390px 窄屏同样 104px; 选中态仍为 `--acc2` 白字. 同步更新 `test/homecardprefs.mjs` (断言外框 104x32, 每格约 50.5x30, 390 窄屏仍 104), `test/setcheck.mjs` (分区开关查询改 `.sp-seg`), `test/README.md`, `docs/current/ARCHITECTURE.md`, 桌面样板 HTML/CSS 及 7 张样板截图, 桌面计划口径. R2 实测: `homecardprefs` 237/0, `setcheck` 669/0, `tmodel` 26/0, `cardmenustyle` 39/0, quick 9/9, doc 6/6, `git diff --check` exit 0; 证据见 `docs/work/T-20261224-02/verdict-r2.md` 与 `*-r2.log`. `[实测]`
- T-20261224-02 预览框界面优化 (R3, 2026-12-24): 甲方确认三项并实施. 1) 垂直留白: `#spHomeGrid .hgc-prev` 顶部内边距桌面 46->52px, <=560 42->50px; 单档卡片距工具栏底由 3.5px / -0.5px 提高到约 9.5px / 7.5px. 2) 极窄档: <=560 时单档三卡在 <=372px 按 104:94:82 等比连续缩放 (gap 7/7/6), 批量三槽在 <=342px 按 104:94:82 连续缩放 (gap 8); 320px 实测单档大/中/小约 86.67/78.33/68.33px, 批量约 95.83/86.61/75.51px, s/m/l/all 四模式卡片全部位于预览内容盒内, 无横向溢出且大>中>小. 3) 浅色主题工具条: 浅色底 `rgba(255,255,255,.9)` + `--line` 边 + `--fg2` 未选文字, 选中项 `--acc2` 白字, 分隔线 `rgba(22,32,44,.18)`; 深色保持原深色浮层; 仅作用于 `#spHomeGrid`. 同步 `test/homecardprefs.mjs` (新增顶部间距/浅色工具条/320px 四模式断言, 244/0), `test/README.md`, `docs/current/ARCHITECTURE.md`, 桌面样板 HTML/CSS 与 7 张样板截图, 桌面计划 R3. 实测: `homecardprefs` 244/0, 隔离 `setcheck,tmodel,cardmenustyle` 3/3 (669/26/39), quick 9/9, doc 6/6, `git diff --check` exit 0; 证据见 `docs/work/T-20261224-02/verdict-r3.md`, `homecardprefs-r3.log`, `ui-r3.log`. `[实测]`
- T-20261224-02 预览框界面跳动优化 (R4, 2026-12-24): 甲方确认固定预览框高度方案. `#spHomeGrid .hgc-prev` 由内容撑高改为固定 `height`: >560px 256px (取四模式最高, 批量内容 182px), <=560px 190px (批量内容 122px); `align-items:center` 使单档小/中/大卡片在工具栏下方内容区垂直居中, 批量网格保持原布局并在极窄档居中. 顶部内边距 52/50px, 工具栏 absolute 贴顶不参与居中. 改动前实测 1280 四模式框高 188/212/238/256px, 390 为 150/162/172/190px, 320 为 136.3/146.3/154.7/181.8px, 控制项标题随之上下跳 24/26/18px (桌面). 改动后 1280/720/390/320 四模式外框顶底, 控制项标题与恢复默认位置全程一致; 桌面小号卡片距工具栏约 43.5px, 390px 小号约 27.5px, 批量标签约 9.5/7.5px; 默认小号框较改前桌面增高 68px, 390 增高 40px, 900/844 高视口仍完整显示. `test/homecardprefs.mjs` 断言 244 -> 252 (四视口 x 四模式固定高度/控件不位移/单档与批量网格居中; R3 单档顶距断言按 R4 新位置更新为 43.5/27.5). 实测 `homecardprefs` 252/0, 隔离 `setcheck,tmodel,cardmenustyle` 3/3 (669/26/39), quick 9/9, doc 6/6, `git diff --check` exit 0 (`homecardprefs-r4.log`, `ui-r4.log`, `quick-r4.log`, `doc-r4.log`); 同步 `test/README.md`, `docs/current/ARCHITECTURE.md`, 桌面样板 HTML/CSS 与 7 张截图, 桌面计划 R4; 详见 `verdict-r4.md`. `[实测]`
- T-20261224-01/02 收口 (2026-12-24): R2/R3/R4 修复与验收记录提交 `670a490`; 桌面 `C:\Users\CyLin\Desktop\12.23` 的 13 个文件归档至 `docs/archive/2026-12-24-home-card/` (含 `README.md` 与 `manifest.json`), MD/HTML 加 historical 标记并归一 ASCII 标点与 LF, PNG 哈希一致; 桌面原目录已删除. 归档索引 `docs/archive/README.md` 已更新; 最终 quick/doc 通过. `[实测]`
- T-20261224-03 收口 (2026-12-24): 视频列表 `native` 改按需判定. `/api/list` 视频条目不再含 `native` (`makeEntry` 只返回基础元数据, 写 `entry.native` 的 `rawPlayableAsync` 调用删除); 删除 11 个列目录专用异步 MP4 函数 (readChunkFromHandle/mp4TopBoxAsync/.../rawPlayableAsync); `native` 由打开时 `/api/play/plan` 现算 (同步 `rawPlayable`/`mp4Tracks`/`mp4TopBox`/`trackCache` 保留, 打开路径仍同步). 前端 `setupVideo`: 有 ffmpeg 时打开任何视频先只读问一次 plan; `plan.native` 真 -> 直出并安排 `vSpinTimer` 4 秒兜底; 非 native -> `triedRemux=true`,收起控制条 (非 native 分支与选择屏 `openChoose`), 走原 ready/converting/cancelled/选择屏; 删 `nonNative`/`audioSwitched`/`if (triedRemux) v.controls=false`/`loadOpenInfoFailed` 的 `cur.native===false`. 测试改 `mp4async` 19/0, `transcodecheck` 133/0, `playcancel` 20/0, `channels` 10/0, `q06routes` 962/0, `mobilecheck` 48/0, `selftest` 284/0 (桩 RMXVID 去 native, 普通片 plan 桩按 audio 区分), quick 9/9, doc 6/6; 隔离全量 86 项 82 通过, 4 项失败定位为系统进程占用固定端口 8806/8902 与任务文档全角标点 (已修正/换端口复验通过, exccheck 以基线 worktree 证明同样失败). 真实 8787 复测: `av` 目录 `/api/list` 131 条 70ms 日志 `stat=3ms` (改造前热态 101ms/stat=95ms), 129 视频无 native, 逐一 plan 均 native=true; `/api/probe` 8ms. 文档同步 ARCHITECTURE/CONFLICTS C-32/CAPACITY/PROJECT-MAP (重新生成)/test/README. 详见 `docs/work/T-20261224-03/report.md` 与 `verdict.md` (`[PASS]`). `[实测]`
- T-20261224-05 收口 (2026-12-24): 列目录图片尺寸内联读取改为按需懒补. `listSingle`/`listRecursive` 两处内联 `readImageSizeCached` 段移除, 列目录与递归不再为图片读文件头; 删除 `DIM_BUDGET_MS`/`DIM_INLINE_MAX`/`dimsInlineWanted` 及日志; `listRecursive` 的 `mark('scan+dim')` 改 `mark('scan')`. 图片尺寸仍由前端 `observeDims` 按需调 `/api/dims` 补齐 (`dimCache`/`readImageSizeCached` 不变, 现为 `/api/dims` 唯一调用方); 前端消费点容错未改, `public/index.html` 无改动. 新增 `test/listdims.mjs` (纯 Node PNG 小图 + 临时实例, 14/0) 并在 `runall.mjs`/`test/README.md` 登记; `tools/dev/sections.mjs` 去 `dimsInlineWanted`, `PROJECT-MAP.md` 重新生成. 同步 `ARCHITECTURE.md`. 真实 8787 复测: `其他 (I:)/(图集)` 目录 `/api/list` 日志无 `dim=` 阶段 (改造前 287ms 其中 dim 280ms). 详见 `docs/work/T-20261224-05/report.md` 与 `verdict.md` (`[PASS]`). `[实测]`
- T-20261224-06 收口 (2026-12-24): 返回上一级在缩略图加载期间变慢. 复现: 清空 .thumbcache 重启 8787, 真实 Chrome 冷缓存进入 O.N.A (414 张约 10MB PNG, browseSource=thumb) 500ms 后 history.back(), 返回 1924ms 其中 /api/list fetch 1876.8ms, 服务端日志同请求 0-1ms; 对照实验在途 23 个 /api/thumb 时页面内 fetch('/api/list') 429ms, 摘除 30 个 img 的 src/srcset 后 11ms. 根因: 冷缩略图请求占满浏览器同源 6 个 HTTP/1.1 连接, load() 的 /api/list 排在后面; 非服务端 /api/list 慢. 修复: public/index.html 的 load() 开头调用 cancelListMedia(), 摘除旧网格 img src/srcset 与 /api/thumb|/file 内联 background-image, 并 cancelPrefetch()/cancelVideoThumbs() 清队列 + AbortController 中止在途预取; parts.json 重新生成 (729 函数). 新增 test/thumbcancel.mjs (临时实例 + 代理延迟 /api/thumb 500ms + Chrome): 修复后 7/0, 基线 worktree 5 通过 2 失败 (2568ms/2518ms); 回归 quick 9/9, doc 6/6, 隔离定向 12/12 (selftest 284/0, mobilecheck 48/0, homecardprefs 252/0, e2e 34/0, imgplaceholder 207/0, sputilcheck 104/0 等). 临时 browseSource 已恢复 auto, 测试缓存副本已清理. 详见 docs/work/T-20261224-06/report.md 与 verdict.md ([PASS]). 完整 --iso 全量: 88 项 87 通过, 唯一失败 capcheck 为可用空间读数瞬时波动 (页面 229.2 GB vs 服务端 228.5 GB, 容差 0.3 GB), 单独重跑 123/0; 其余全通过. [实测]
- T-20261225-01 收口 (2026-12-26): 灯箱字幕菜单三项控件尺寸调整. `public/app.css` 改动: `.ov-submenu` 增加 `overflow-x:hidden`(消除经典占位滚动条下亚像素取整多出的 11px 横向滚动条); `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}`(仅字幕场景分段控件不再收缩到约 107px); `@media (max-width:720px)` 内 `.ov-submenu button{height:44px}`(字幕菜单普通行与分段控件统一 44px, 其他菜单仍 38px); `.ov-submenu .vhead{padding-bottom:4px}`. `test/selftest.js` 新增 `SUB_SIZE_PROBE` 与 8 条尺寸断言(含 `realScrollbars: true` 经典占位滚动条下 `hScroll <= 0.5`), 保留原有断言. 独立复核首轮 [RETURN] 指出横向滚动条漏检, 修复后完整 `--iso` 88/88 通过; 验收见 `docs/work/T-20261225-01/verdict.md`.
- T-20261226-01 收口 (2026-12-26): 自建播放控制层与移动端手势已实施(验收结论见 docs/work/T-20261226-01/verdict.md). 在 `public/index.html` 内联 `window.PlayerControls` 模块与 `playerGlue`, `public/app.css` 增加 `#vCtl` 控制条/HUD/全屏伪全屏样式; 桌面 Chromium 与 Android Chrome/Via 关闭原生 controls, 提供播放/暂停, 时间, 进度条(拖动/键盘/ARIA slider), 静音, 全屏, 3 秒自动隐藏与暂停/菜单/拖动常显; 移动端视频画面横滑 seek(右滑前进/左滑后退, 宽度对应单侧 60 秒, HUD 显示实际可执行秒数, 松手提交, 多指/取消不提交, 20px 边缘死区, 非视频区仍翻页); 容器全屏失败回退伪全屏; 控制条遮挡视频底部时原生字幕用负值 snapToLines 上移, 隐藏恢复 auto, 用户手动位置优先; iOS/iPadOS 与桌面非 Chromium 回退原生 controls; `?player=native`/`?player=custom` 调试开关. 新增 `test/playercontrols.mjs`(132 断言)并登记 `runall.mjs`/`test/README.md`; `test/selftest.js` 固定 `?player=native` 保留原生路径回归. 验收见 `docs/work/T-20261226-01/verdict.md`. `[实测]`
- 运行环境: 真实服务, `config/`, `logs/` 与隔离测试无关; 整组测试优先 `--iso` 自起临时实例. 当前有效授权与边界以 `AGENTS.md` 为准.

## 1. 待办 (按建议优先顺序)

状态 (2026-12-22): B-1, B-2, B-3, B-4 已全部完成, 实测证据见 `docs/work/T-20261217-01/report.md`. B-5 为可选项保留; 当前无在办必做任务, 三阶段路线计划已按 `D-20261222-01` 收口. T-20261222-02 (字幕样式默认值与字色调色板) 已完成并收口, 非阻断残余见任务包与 `CONFLICTS.md` 对应记录, 当前无新增必做项.

### B-1 `--iso` 的 npm 包装与默认回退 (已完成)

- 1a. `package.json` 已加 `"check:iso": "node test/runall.mjs --iso"`; 实测 `npm run check:iso -- --only=doc --iso-port=8792` 6/6 通过 (4.2s).
- 1b. 决定不做隐式自动切换: 默认 `npm test` / `runall` 语义不变, 仍指向 8787. 理由见上一版: 隐式切换会掩盖真实实例问题.

### B-2 12 条 groupOnly 套件在 --iso 下整组跑一遍 (已完成)

- 清单 (SUITES 标 `groupOnly: true`; 2026-12-16 当时默认 55 条, T-20261218-01 加入 numcheck 后当前默认 56 条): dpcheck, p0fix, p0gate (文件 p0-gate.mjs), p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle, sethash, setwrite, trayhealthcheck.
- 实测命令: `node test/runall.mjs --iso --only=dpcheck,sethash,setwrite,p0fix,p0gate,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle,trayhealthcheck --timeout=600000` -> SUMMARY 12/12 通过 (2m21s, exit 0, 日志 `check-2026-12-16T17-10-50.log`). 注意 `--only` 要写 SUITES 的 id `p0gate`, 写文件名 `p0-gate` 会被判为不认识的套件并退出 1 (第一次试跑即因此失败).
- 各套件结果: dpcheck 完成 (exit 0), sethash 9/0, setwrite 50/0, p0fix 75/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0, cachepolicy 103/0, taskregistry 76/0, serverlifecycle 61/0, trayhealthcheck 69/0. sethash 经 BASE 指向隔离 8790 可达; setwrite 与 p0fix/p0gate/p1lock 自起实例未受继承环境变量影响.

### B-3 临时目录清理策略 (已完成)

- 实现: `test/runall.mjs` 新增 `--iso-keep`; 成功结束默认删除本次 `%TEMP%\lanshelf-iso-*` 目录 (先停临时实例并等退出, 再 rmSync 重试); 失败时保留现场; `--iso-keep` 强制保留. `test/README.md` 已写明.
- 实测: `npm run check:iso -- --only=doc --iso-port=8792` -> 输出 `临时目录已删除  ...\lanshelf-iso-hguR9O`; 加 `--iso-keep` -> `临时目录保留  ...\lanshelf-iso-S2IheJ (--iso-keep)`; `--timeout=1` 令套件全失败 -> `临时目录保留  ...\lanshelf-iso-h8FUHF (失败保留, 便于排查)`, exit 1. 旧遗留的 6 个 `lanshelf-iso-*` 目录已清理.

### B-4 p1check 完整链路 (已完成)

- 脚本改造: `test/p1check.mjs` 的日志路径改为 `P1_LOG_DIR` 覆盖 (默认仍是 `E:/LanShelf/logs`), `runall --iso` 给 p1check 设 `P1_LOG_DIR=isoLogs`; 8s 阶段改为 17s 并断言 `polls >= 1` (2026-12-13 方案 D 后 stream 域 15s 兜底周期, 8s 内可能只有 1 次; 旧断言 `>= 3` 是 1.5s 周期时代的形状, 实测卡在 got=1).
- 实测 (模拟器 emulator-5554, Chrome 经 `adb forward tcp:9223 localabstract:chrome_devtools_remote`, 隔离实例 8790 用复制的 config 起在 `%TEMP%\t32\p1iso`, 经 LAN IP `http://192.168.0.150:8790/` 访问, 凭据来自全局 `~/.dsh/AGENTS.md` 经环境变量传入): **35 通过 / 0 失败**, exit 0, 证据 `%TEMP%\lanshelf-check\p1check-output-2026-12-16T17-17-33-977Z.json`. 覆盖: 远程落地登录页, 未登录 8 次不累计失败, 站点登录, 主应用, 管理员 SCRAM, 日志面板, 17s 稳态零 4xx 且 diag 有 /api/log 痕迹, 站点退出后 sid 仍有效 (两层独立), 无效 sid 真实 401 + off 归零 + 停表, 重新登录恢复, 连续错密码 429, 退避后恢复, 收尾退出.
- 此前 34/1 首跑失败仅因上述旧断言, 改为 17s 后通过; 另一次 34/1 失败是误用站点账号 `Beta` (viewer) 登录管理通道被拒, 换管理员账号即过 (非产品缺陷).

### B-5 其它已知遗留 (非紧急, 可选项)

- 历史文档里 "commentlint 5 处 / 基线 32" 的旧记录保留原样 (属历史快照); D-05 残余事项与 ARCHITECTURE 第 7 节已注记清零/发版.
- `transcodecheck` 等未注册进 SUITES 的取证/工具脚本 (约 36 个 on-disk, 含 faultinject, logstreamcheck, sbdevice14, tmodel-phone, vresize 等) 按设计不进默认全量, 需要时单跑.
- 仓库已配置 origin 并推送; 已复查 tracked 文本无调试账号/口令 (`Beta_Root`/`Beta_NoRoot` 0 处; `12345678` 命中均为十六进制串/字符表/二进制), 无需清理凭据字样. 之前对话里的 "历史文档含调试凭据" 是误报, 已作废.
- 发版节奏: 当前 1.12.0; 2026-12-22 发布 1.12.0 版本记录, 覆盖 Q-01 至 Q-10 与 T-20261221-01 的行为变更, CHANGELOG 已同步, versionlint 通过. 发布门禁为本地 `node tools/dev/gate.mjs --full`; CI 只负责 quick / doc / package-smoke 快速检查.
- 原桌面计划副本 `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md` 只在头部加收口指引与提交哈希 (正文未动, 核对时 9363 字节, SHA-256 `E86BB364B28022DD05897141E86C794092DF324BF1DA1F6CFCCBDC388DFE6F78`); 2026-12-17 核对还原文件大小与 SHA-256 均与记录一致后, 按甲方指示归档为 `docs/archive/LanShelf-分阶段整改计划-2026-12-16.md` 并删除桌面副本. 归档版在首个标题前加 historical 标记, 全角标点归一为 ASCII 且换行统一为 LF, 正文语义未改; 归档后 8996 字节, SHA-256 `c3c7cbbd6391beb6aee340c9ea4497389578183486a62ecd542c3f3837d6d44d`. 只作历史追溯, 不是当前事实源.
- 已知非阻断质量遗留 (均未立项): T-20261217-03 的 `capcheck` 实时可用空间容差, 公式显示近似与部分边界测试盲区, 见 `docs/work/T-20261217-03/verdict.md`; T-20261218-01 的小数档不校验 step, 存储换算显示近似, 手动 TB 下界提示近似, 搜索异步保存在飞交错无慢网专项, `numcheck` 保留临时目录, 见 `docs/work/T-20261218-01/manager-close.md` 第 5 节. T-20261217-02 留有可选桌面 Chrome 人工复验项.

## 2. 2026-12-16 当时明确未做 (2026-12-17 已完成, 2026-12-22 复核, 历史快照)

- 未设置 git remote, 未 push -> 2026-12-22 已配置 origin 并推送, 见第 0 节.
- 未给 `--iso` 加 npm 脚本, 未改默认 `npm test` 行为 -> 2026-12-17 已加 `check:iso`, 默认行为有意不改.
- 未在 `--iso` 下整组跑 12 条 groupOnly 套件 -> 已跑, 12/12.
- 未做临时目录自动清理 -> 已做 (成功删, 失败留, `--iso-keep`).
- 未跑 p1check 完整链路 -> 已跑, 模拟器 35/0.

## 3. 压缩后恢复入口

按序读:

1. `AGENTS.md`
2. `docs/current/README.md`
3. `docs/current/ARCHITECTURE.md` 第 10 节 (治理入口)
4. `docs/current/CONFLICTS.md` (C-01..C-38; open 0)
5. `docs/current/BACKLOG.md` (本文件)
6. `docs/decisions/D-20261222-01-three-phase-closure.md` (三阶段路线计划最终判定, 书面残余与 1.12.0 发版决定)
7. `docs/decisions/D-20261216-05-plan-closure.md` (分阶段整改计划收口记录)
8. 最近任务包: `docs/work/T-20261222-01/` (三阶段路线计划收口与 1.12.0 版本记录), `docs/work/T-20261221-01/` (日志文本区选区保护), `docs/work/T-20261218-03/` (Q 系列管理与 current-summary)
9. `git status` / `git log --oneline -8` / `git rev-parse HEAD`

核对结果: B-1..B-4 已完成, B-5 为可选遗留; 三阶段路线计划已按 `D-20261222-01` 收口, 第三阶段部分完成项按书面残余接受. 后续工作按甲方新目标另立任务包, 当前 HEAD 以 `git rev-parse HEAD` 为准.

## 4. 纪律提醒 (压缩后别丢)

- 当前有效授权与文件处置边界以 `AGENTS.md` 的 2026-12-17 用户授权一节为准; 历史任务包中的旧隔离记录仅作历史快照.
- 仍保留: 调试凭据只在全局 `~/.dsh/AGENTS.md`, 不写进仓库/脚本/文档; 测试脚本从环境变量读取.
- 新增代码/文档一律 ASCII 标点, 写完立即 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc`; doc 6/6 必须过.
- 改 `public/index.html` 后检查 CRLF 全量 / 裸 LF 0 / 无 BOM; 跑 `node test/sputilcheck.mjs`, `node test/syncaliascheck.mjs`, `node test/syncgatecheck.mjs`, `node test/syncwiringcheck.mjs`, `node test/dpcheck.mjs`, `node test/partlint.mjs`, 与浏览器相关套件.
- 任务包 / 报告 / 结论落盘 `docs/work/<TASK_ID>/`; 证据标 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 返工写 `verdict-r2.md` 不覆盖原件.
- 整组测试优先 `node test/runall.mjs --iso` (自起临时实例); 默认无参 runall 仍指向 8787, 若真实服务在跑会打真实实例, 混用前先确认.
- 纯文档改动至少跑 `node test/runall.mjs --only=doc`, `node test/bomlint.mjs` 与 `git diff --check`; 不改产品代码时不跑全量回归.
- 临时脚本放 `%TEMP%\tNN\`; 提交只用显式路径 `git add -- <files>`, 不 `git add -A`.
