# LanShelf 剩余工作再梳理与执行计划

日期: 2026-12-21 (Asia/Shanghai)

适用计划: `LanShelf-关键问题整改方向与目标计划-2026-12-18.md` 的 Q-01 至 Q-10, 以及 `LanShelf-剩余工作执行计划-2026-12-20.md` 的 P1-P6 收尾余量.

当前仓库基线: HEAD `0db6dfd07be8cae57f0ff5117ef3dbc168823943` (docs-only: Round 16/16 收口快照, 2026-12-20; 其父为 d95d1cf03255e8a72409a9525b6a01c6a7dd294f C11 docs-only); 最新代码提交 C7 `ebe7acd` (Q-10 E5 N1 修复), C8 `5e50c43` (Q-09 A3 Matroska/WebM 解析器模块化), C9 `6aa92e1` (独立复验与附注收尾), C10 `0278080` (Node 22 全量门禁记录), C11 `8458705` (Q-07 hadData 修复); origin/main 与本地一致, 工作区干净.

权威状态源: 仓库内 `docs/work/T-20261218-03/current-summary.md` (含 Round 16/16 收口快照), `docs/current/CONFLICTS.md`, `docs/ops/CAPACITY.md`, `docs/current/ARCHITECTURE.md` 及各任务包 `docs/work/T-20261218-xx/{report,status,verdict}.md`. 本计划为仓库内执行计划, 与桌面副本 `C:\Users\CyLin\Desktop\12.18\LanShelf-剩余工作再梳理与执行计划-2026-12-21.md` 同步 (仓库副本仅将顿号转为 ASCII 逗号). 若与磁盘最新证据冲突, 以仓库代码/实测/记录为准并同步更新.

## 1. 结论重新整理

### 1.1 已完成的阶段与验证基线

- P1-P5 主体与 P6 可执行收口项均已实现并提交推送; C0-C11 全部 GitHub Actions run 均 success.
- 独立复验: Q-05 verdict-p1, Q-07 verdict-p2, Q-10 verdict-p3/p4/e5/n1, Q-06 verdict-p5, Q-09 MKV 增量 verdict-a3-p6 均为 accepted with notes.
- 最新默认 Node 26.15.0 完整门禁 s: `docs/work/T-20261218-08/gate-full-2026-12-20s.log`, 2026-12-20 15:07:30-15:28:49, 1279s (21m19s), exit 0; quick-static 9/9 (4.6s), doc 6/6 (4.0s), package-smoke ok 17.4s (packagesmoke 46/0), iso-full ok 1253.0s `selected=92 passed=91 failed=0 skipped=1` (唯一 skipped 为 p1check 按设计无 LS_PASS), `[gate] done failed=0`; fwlint 698 文件零全角.
- Node 22.24.0 完整门禁: `docs/work/T-20261218-08/gate-full-2026-12-20-node22.log`, 2026-12-20 14:14:24-14:35:51, 1287s, exit 0; 同计数 (quick-static 9/9, doc 6/6, package-smoke 46/0, iso-full ok 1260.1s, gate done failed=0); fwlint 698 文件零全角. 本地默认 node/.node-version/CI 仍为 v26.15.0.
- 门禁 r (`gate-full-2026-12-20r.log`) 曾唯一失败 syncaliascheck 57/1 (index.html CRLF 旧基线 21920 断言); 更新为 21922 后门禁 s 全绿, 失败日志与修复记录均已入库.

### 1.2 三类剩余项总表

| 类别 | 编号/任务 | 现状 | 是否阻塞关闭对应台账 |
| --- | --- | --- | --- |
| A 未完成工程余量 | Q-09 A2 | shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 仍含源码形状/字面量断言, 未迁成行为测试 | 是 (Q-09 仍 accepted with notes + 部分增量, 未整体关闭) |
| A 未完成工程余量 | Q-09 A3 | 默认档 admcrypto 仍用 new Function 抽取 index.html 内联 FBC 原语; groupOnly dpcheck 另有 6 处非 MKV 区间 new Function (parseTkhdDims/ffmpegEncoderAvailable/AVI-ASF-FLV 时长/normalizePathKey/expiredCache/详情面板沙箱). MKV 系列 (mkvfuzz/mkvread/mkvseek/mkvtime) 与 dpcheck 的 Matroska 纯函数已迁 src/mkv-parse.js; themelint 已迁 src/theme-resolve.js | 是 |
| A 未完成工程余量 | Q-07 (C-35 open) | jobs/conv 两 spec 仍直接写 SP; store.signature 运行期未接线; 无提交内真实浏览器状态条用例; D3 事件注册未按宿主拆独立模块 (统一 HOST 分流为当时记录的取舍). hadData 不随身份清理已在 round 15 修复 (resetSpecHadData + spAuthClear 接线, q07stores 42/0) | 是; C-35 保持 open |
| A 未完成工程余量 | Q-06 (C-30 部分关闭) | probeExtSubs/checkExtSub/字幕清扫器定时器, rootCmpKey/armSearchRebuildTimer/searchEntryFromIndex, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/findCachedThumb/readCacheEngine, cacheFilePath/cacheTmpName 等未提取辅助仍留 server.js (以注入/上下文方式调用) | 是; C-30 保持 open/部分关闭, 未书面接受残余 |
| A 未完成工程余量 | Q-10 (C-32 open) 低风险加固 | listSingle 大目录 readdir 热点 (1M 场景 7813 文件约 734ms); 搜索遍历仍 O(n) 全表 (1M 约 38ms/次); loadIndexFile 读整文件后解析, 峰值内存未采样 | 是; C-32 保持 open |
| B 环境受限未验证项 | Q-10 E4 | 原先三项: 慢盘/网络盘模拟, 真实 512MB 内存注入, 长时多路解码/转码. 环境准备见第 4 节; 截至本文档编写时仍未执行实测 | 是; 必须实跑并留存证据后才能在 CAPACITY 第 6 节与 T-13 report 更新为 [实测], 不得写成已通过 |
| C 已明确不做/书面取舍 | Q-05 B4 | 完整 owner-generation 状态机明确不做 (见 CONFLICTS C-28 / verdict); 仅保留已实现的 beginPlayCommit/endPlayCommit/isPlayCommitLocked | 否 (已记录取舍); 不得把 Q-05 写成无残留 |
| C 未书面接受项 | C-30/C-32/C-35 | 均保持 open; 未经过甲方/维护者书面接受残余范围, 不得自行改 fixed | 不适用 |

### 1.3 关于 Q-10 E4 的状态更新 (2026-12-21)

原先把 E4 三项全部归为 "环境/资源受限". 2026-12-21 已在主机准备环境后重新评估:

| E4 子项 | 环境现状 | 剩余限制 | 状态 |
| --- | --- | --- | --- |
| 慢盘模拟 | E: 为 ST1000DM010-2EP102 SATA HDD (7200rpm 机械盘), 75GB 分区/约 45GB 可用, 已确认; bench 需把 TEMP/TMP 重定向到 E: 临时目录才真正测 HDD (默认 TEMP 在 C: NVMe SSD) | 尚无实测数字; 1M 文件在 E: 需更多生成时间/注意 45GB 余量 | 环境已具备, 待实测 |
| 网络盘模拟 | VMware Workstation 17.6.3 + Debian 12.12 VM `LanShelf-Samba` (D:\VMs\LanShelf-Samba), 2 vCPU/2GB/20GB, 桥接, IP 192.168.0.108; Samba 共享 \\192.168.0.108\share 已映射为 Z:; netem 已施于 ens33: delay 50ms 10ms rate 20Mbit; ping <1ms -> 44-54ms; 4MB 写入/读取校验通过 | netem 仅作用于 VM 出口 (主要限制 VM->Windows 响应/读方向), 写方向非对称; 50ms RTT 下直接在 Z: 生成 100k 文件会非常慢, 建议 5k-10k 规模或预生成夹具; 仍需实跑 bench | 环境已具备, 待实测 |
| 真实 512MB 内存注入 | 主机 16GB RAM 足够; D: SSD 约 873GB 空闲可生成更大合成树/索引; 默认阈值 warn 384MB / action 512MB (不覆盖 env) | 无内置测试注入开关; 1M 文件实测采样 RSS 仅约 325-331MB, 未自然触达 512MB; 需要 200-300 万文件或更大索引, 或增加仅测试用的进程内分配钩子; 阈值下行为待实测 | 不再是硬件环境限制, 属于待执行测试/夹具工作 |
| 长时多路解码/转码 | 6 CPU / 16GB RAM + ffmpeg/ffprobe 可用; D: 约 873GB 空闲可生成 30-120 分钟样本 (ffmpeg testsrc/sine 等) | 当前基线只有 2 路 0.3s 短 remux; 6 核/16GB 可做小规模长时 (2-4 路 720p/1080p 低码率 30-60 分钟); 8+ 路 1080p 软件转码或 4K 多路仍受 CPU/RAM 限制, 可标注为高规格未实测; 需 30-120 分钟运行窗口 | 小规模长时环境已具备, 待实测; 高规格并发仍受限 |

## 2. 状态术语与关闭规则

| 术语 | 含义 | 处理要求 |
| --- | --- | --- |
| 已关闭/fixed | 原计划范围内整改全部完成, 代码/测试/文档落盘, 定向+完整门禁通过, 独立验收或书面接受完成 | 必须记录证据; 不得用部分增量冒充整体关闭 |
| accepted with notes | 主体验收通过但有附注/跟踪项; 不等于全部细节做完 | 附注逐项处理或记录为余量; 台账可保持 open 并写明现状 |
| 部分完成 | 只完成原计划一部分; 已完成的保留, 未完成项继续跟踪 | 继续保持对应 C 编号 open, 直到补齐或书面接受残余 |
| 环境已具备待实测 | 硬件/软件/样本条件已准备好, 但还没有实测数据 | 必须先跑出日志/JSON/报告再改成 [实测]; 未跑前仍计入余量 |
| 明确不做 | 原 verdict/CONFLICTS 已记录理由的取舍 (如 Q-05 B4 完整状态机 C-28) | 不再作为待办; 保留记录, 不能写成已实现 |

关闭对应台账的最低证据要求:

1. 代码/文档改动: 目标文件 + 测试/夹具 + 对应任务包 report/status 更新 + 必要的 current-summary/CONFLICTS/ARCHITECTURE/CAPACITY 更新.
2. 代码类改动: 定向测试 + `node tools/dev/gate.mjs --full` exit 0 (含 fwlint 零全角); 阶段末独立复验 preferable; 至少一次独立探针/评审.
3. 提交/推送: 显式 `git add -- <paths>`, commit, `git push origin main`, 轮询 GitHub Actions run 到 completed/success 并记录 run id; docs-only 补记提交同样记录.
4. C-30/C-32/C-35 只有在全部子项完成, 或甲方/维护者书面接受残余范围后, 才能改状态为 fixed/关闭; 在此之前保持 open, 并在现状列写清楚剩余内容.

## 3. 执行计划 (建议顺序 P-A -> P-E)

### 阶段 P-A: Q-10 E4 实测 (优先, 环境已具备)

目标: 把 "环境已具备待实测" 三项变成 [实测] 证据; 更新 docs/ops/CAPACITY.md 第 3/6 节与 docs/work/T-20261218-13/report.md/status.md; C-32 剩余项收敛为低风险加固项 (仍 open 直到全部处理/书面接受).

#### A1. E: HDD 机械盘基准
- 命令模板 (PowerShell):
  - `New-Item -ItemType Directory -Force 'E:\LanShelf\test-manual\hdd-bench-tmp' | Out-Null`
  - 保存并设置 `$env:TEMP`/`$env:TMP` 到该目录 (测试后恢复).
  - `node tools/dev/bench-capacity.mjs --files=100000 --dirs=64 --rounds=5 --json=docs/work/T-20261218-13/bench-capacity-100k-hdd.json`
  - 可选 1M: `--files=1000000 --dirs=128 --rounds=3 ...` (注意 E: 45GB 余量与生成时长; 若空间不足改 300k 并如实记录).
- 记录: 磁盘型号/接口/分区大小/空闲空间, 临时目录在 E:, scanMs, 大目录/子目录 list p50/p95, 搜索 p50/p95, 事件循环 p50/p95/p99/max, RSS 采样, 失败数; 与 SSD 基线对比.
- 验收: exit 0, 0 请求失败, 结果 JSON + 日志落盘; CAPACITY 新增 "本机 HDD 实测" 小节, 注明未覆盖 USB 2.0/更慢机械盘.

#### A2. Z: 网络盘 (Samba + netem) 基准
- 当前环境: VM 运行中, Z: 映射正常, netem delay 50ms 10ms rate 20Mbit; 重新映射/启用命令见第 4 节.
- 规模建议: 50ms RTT 下不要直接生成 100k; 先跑小规模 `--files=3000 --dirs=16 --rounds=3 --play=0` 或 5k-10k 文件 (视生成耗时), 也可降低 netem 参数 (如 delay 20ms rate 50mbit) 跑更大规模但须在报告写明参数; 把 TEMP/TMP 指向 `Z:\lanshelf-bench-tmp` 并创建该目录.
- 记录: netem 参数 (delay/jitter/rate/方向), VM/Samba 版本, 文件规模, 生成耗时, scanMs, list/search/eventLoop/RSS/失败数; 说明仅覆盖 VM 出口方向.
- 验收: exit 0, 0 失败, JSON/日志落盘; CAPACITY 新增 "SMB + netem 网络盘实测" 小节.

#### A3. 默认阈值真实 512MB 注入
- 不覆盖 `LANSHELF_RSS_WARN_MB`/`LANSHELF_RSS_ACTION_MB` (保持默认 384/512); 准备 D: SSD 临时目录 (空间充足) 并生成更大合成树/索引 (建议先 2,000,000 文件 / 256-512 目录, rounds=1, play=0; 1M 约 RSS 325-331MB, 2-3M 预计越过 512MB; 若 2M 仍不足则加到 3M 或增大索引/单条数据).
- 观察 `/api/stats` 的 memory.rssMB, rssLevel, rssTransitions, searchScan.rssActionAborts; listCache 被清空/跳过; 索引扫描是否被中止以及后续搜索/列表/重启恢复行为; 用 PowerShell 记录 RSS 时间序列 (进程 WorkingSet64 或 stats).
- 若自然数据规模不可行/不可控, 在独立测试分支加仅测试用的进程内分配钩子 (不改变生产默认行为; 需单独提交/测试/门禁, 并在 report 写明属于注入测试, 不等同自然负载).
- 验收: 默认阈值下捕获 action 进入与恢复证据; 结论写清是自然负载还是注入钩子; 更新 CAPACITY 第 6 节.

#### A4. 长时多路解码/转码
- 资源: 测试时先停 Samba VM (`vmrun -T ws stop ... soft`) 释放 2GB/2 vCPU, 除非测网络盘 + 转码组合.
- 样本: 用 ffmpeg 在 D: SSD 生成 2-4 个 30-60 分钟 720p/1080p 测试视频 (建议低码率控制体积; 如 testsrc2 + sine + libx264/aac, 必要时循环 testsrc), 预留 20-50GB 空间.
- 压测: 并发 `POST /api/play/start` 4 路 (可先用 2 路验证) 持续 30-60 分钟; 周期轮询 `/api/play/status`,`/api/stats` 的内存/事件循环; 期间穿插 `/api/list`,`/api/search`; 记录每路 startMs/readyMs,完成/取消/失败,子进程回收,临时文件清理,日志; 中途取消 1-2 路验证清理/恢复; 最后优雅关闭验证.
- 记录: CPU/内存/RSS/事件循环时间序列, 转码进程数, 有无泄漏/卡死/错误; 如只跑到 2-4 路, 明确写 "8+ 路 1080p/4K 高规格未覆盖" 并说明当前 6C/16GB 上限.
- 验收: 至少 1 轮长时多路 (建议 4 路 × 30 分钟) 完整日志与指标落盘; CAPACITY/report 更新 [实测] 与范围.

### 阶段 P-B: Q-09 A2/A3 测试现代化 (先易后难, 逐支提交)

#### B1. A2 shape 档 5 支迁移
- sputilcheck: 逐步把对 index.html/sp-util.js 的结构字面量改为直接 require/加载真实 `public/sp-util.js` 导出对象做行为断言; 保留必要的最小集成断言; 通过后移除 shape 标记 (同步 test/runall.mjs 的 shape 计数说明).
- syncaliascheck / syncgatecheck / syncwiringcheck: 改为在 vm/浏览器环境加载真实 index.html 与真实对象 (SyncBus/SyncGate/SyncWiring/SP) 做行为验证; 移除源码字面量/CRLF 行数钉子 (或改为可维护的契约检查). 每改一支跑对应套件 + setcheck + q07* + 完整门禁.
- setcheck: 把几何/结构字面量逐步替换为真实 Chrome 行为断言 (九分区布局/可见性/交互状态); 体量大, 可分批; 每批更新 CRLF 基线与形状说明.
- 完成标准: 5 支逐个去掉 shape:true 标记或降级为行为套件; runall full 计数/文档同步; 任意增删无关顶层函数后测试仍通过 (故障注入验证行为覆盖).

#### B2. A3 admcrypto 去 new Function
- 方案: 将 `public/index.html` 内 `const FBC = (function () { ... })()` 抽为真实可加载文件 (例如 `public/fbc.js`, UMD/经典脚本 + `module.exports` 双模式), index.html 通过 `<script src="/fbc.js">` 在依赖前加载; server.js 静态白名单/路由,tools/dev/package.mjs RELEASE_FILES,README 发布清单同步; 保持 CRLF/顶层函数计数/前端加载顺序与 q09modules/partlint/docacheck/setcheck 等断言同步.
- test/admcrypto.mjs 改为 `createRequire` 加载真实模块 (仍跑原测试向量与 Node crypto 对拍), 不再从 html 切片/new Function.
- 验收: 浏览器明文 HTTP 场景 FBC 行为不变, admcrypto 全绿, 完整门禁通过 + 独立复验.

#### B3. A3 dpcheck 其余 6 处 non-MKV new Function 逐步迁移
- 顺序建议: parseTkhdDims (纯函数直接 require 模块) -> AVI/ASF/FLV 时长函数 -> ffmpegEncoderAvailable -> normalizePathKey/字幕辅助 -> expiredCache -> 详情面板沙箱 (若依赖 index.html 内联脚本, 按 B2 方式抽真实模块).
- 每次迁移一个区段: 新建/扩展 src 模块 + dpcheck 改用 require, 保留原有 109 条断言并视需要加对拍; 跑 dpcheck + 相关套件 + fwlint; 最后统一完整门禁 + verdict 增补.
- 完成标准: 默认档仅剩真实模块 require, groupOnly dpcheck 不再有 new Function 抽取源码; Q-09 verdict/current-summary 更新 (Q-09 整体是否关闭需另行独立验收).

### 阶段 P-C: Q-07 C-35 处理

- C1 jobs/conv 两 spec 改走 SP_DOMAINS: 在 public/sp-stores.js 补 jobs/conv 域字段/apply/reset/signature 或统一命令; 修改 index.html 两个 spec 的 apply 不再直接写 SP; 更新 q07stores 断言 + q07behavior/q07syncfail/setcheck/CRLF 基线; full gate.
- C2 store.signature 运行期接线: 让 SyncBus 运行期使用 SP_DOMAINS signature (单一来源) 或明确删除未使用 API 并调整测试; 若接线, 验证渲染去重/行为不变 (q07behavior/syncwiringcheck/setcheck).
- C3 真实浏览器状态条用例: 在 q07stores/q07syncfail 或新增 Chrome 套件中覆盖首次失败("加载失败") vs 刷新失败("刷新失败, 显示的是上次数据"),旧数据保留,点击重试恢复,身份清理后首次失败/hadData 复位; 提交内可复跑.
- C4 D3 事件注册按宿主拆分: 可选做 (工作量大) 或由甲方/维护者书面接受统一 HOST 分流取舍; 无论哪种, 在 CONFLICTS C-35 记录; 只有全部子项完成或书面接受残余才改 fixed.

### 阶段 P-D: Q-06 C-30 辅助实现二次下沉

- 按主题分批提取 (每批一个模块/提交, 注入依赖, 不 require server.js, 不读 env):
  1. 字幕辅助: probeExtSubs/checkExtSub/字幕清扫器定时器 -> 可并入 src/subtitle-service.js 或 src/subtitle-ext-*.js.
  2. 搜索辅助: rootCmpKey/armSearchRebuildTimer/searchEntryFromIndex -> src/search-service.js/search-index.js.
  3. Everything 客户端 -> src/everything-client.js.
  4. 缩略图底层: runImageThumb/runFfmpegThumb/findCachedThumb/readCacheEngine/cacheFilePath/cacheTmpName -> src/thumb-*.js.
- 每批: 新增/扩展单测 + q06routes/transcodecheck/q10rss/searchservice/thumbservice/subtitleservice + packagesmoke + 完整门禁 + CI; 更新 ARCHITECTURE/CONFLICTS C-30; C-30 是否 fixed 需全部完成或书面接受残余 + 独立验收.

### 阶段 P-E: Q-10 C-32 低风险加固

- listSingle 大目录热点: 先量测 (7813 文件约 734ms 来自 readdir; 已用 fsp.readdir 异步但仍占 libuv 线程/延迟); 评估分片/流式列举/前端分页/服务层异步化; 改动需 q06routes/q07*/q10ui/perfcheck 等回归.
- 搜索 O(n): 评估索引辅助结构 (前缀/倒排/分片缓存) 或明确记录为可接受残余; 若做需 1M/基准对比 + searchservice/searchidxasync/q10rss 回归.
- loadIndexFile 峰值内存采样: 在 bench 或诊断中采样加载峰值 (process.memoryUsage / 采样线程), 记录并更新 CAPACITY; 也可评估流式解析降峰值.
- 以上全部完成或书面接受残余后, 由独立验收确认才可将 C-32 从 open 改为 fixed.

## 4. 已准备的环境与操作速查

### 4.1 主机磁盘

- C: WDC WDS500G2B0C NVMe SSD 500GB (约 276GB 可用, 默认 TEMP/TMP 在此).
- D: KINGSTON SA400S37960G SATA SSD 960GB (约 873GB 可用; 放 VM/大基准临时数据; 注意与 E: HDD 区分).
- E: Seagate ST1000DM010-2EP102 SATA HDD 7200rpm 1TB 物理盘上的 75GB 分区 (约 45GB 可用; 仓库 E:\LanShelf 也在该盘; 慢盘测试用 E: 时避免同时跑门禁/其他重 IO 任务).

### 4.2 Samba + netem VM

- VM: `D:\VMs\LanShelf-Samba\LanShelf-Samba.vmx`, 2 vCPU/2GB/20GB growable, 桥接 e1000, Debian 12.12 最小系统; IP 192.168.0.108 (DHCP, 重启后可能变化).
- SSH: `C:\Windows\System32\OpenSSH\ssh.exe -i D:\VMs\LanShelf-Samba\id_lanshelf -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL root@192.168.0.108` (root 密钥免密; VM 测试用户 lanshelf, 口令见 VM 安装配置; 不要把口令写入仓库).
- Samba: `\\192.168.0.108\share` -> `/srv/lanshelf-share`, Windows 映射 `Z:` (Samba 用户 lanshelf, 已认证映射; 系统策略禁止 guest 匿名访问, 所以用用户认证).
- netem: `tc qdisc show dev ens33` 当前为 `netem delay 50ms 10ms rate 20Mbit`; 改: `tc qdisc replace dev ens33 root netem delay 80ms 15ms rate 10mbit`; 删: `tc qdisc del dev ens33 root`; VM 重启后不保留, 需重设.
- Windows 重启后 Z: 需重映射 (`net use Z: \\192.168.0.108\share /user:lanshelf <password> /persistent:no`); 不要写入口令到脚本/文档.
- 启动/停止: `& 'E:\VMware\VMware Workstation\vmrun.exe' -T ws start 'D:\VMs\LanShelf-Samba\LanShelf-Samba.vmx' nogui` / `... stop ... soft|hard`; 当前 VM 正在后台运行 (vmrun list 1 台).
- 已做 smoke: ping 47ms 左右; 4MB 文件写入 Z: 约 1.2s, SHA256 一致并已清理; 尚未跑 bench-capacity 正式网络盘基准.

### 4.3 复现/门禁常用命令

- 定向: `node test/runall.mjs --tier=quick`; `node test/runall.mjs --iso --only=<ids>`; 单套件直接 `node test/<name>.mjs` (注意 setcheck/p1check 等需要隔离实例/端口).
- 完整: `node tools/dev/gate.mjs --full` (约 21 分钟; 默认 Node 26.15.0); Node 22: 用 `C:\Users\CyLin\tools\node-v22.24.0-win-x64\node.exe tools/dev/gate.mjs --full`.
- lint: `node test/fwlint.mjs` (当前 698 文件零全角; 新增文档/代码必须 ASCII 标点).
- 提交: 显式 `git add -- <paths>`; commit; `git push origin main`; 轮询 GitHub Actions run 到 completed/success; docs-only 记录提交同样处理; 不 force push, 不用 git add -A.

## 5. 建议优先顺序与工作量

| 顺序 | 项目 | 理由 | 预估 |
| --- | --- | --- | --- |
| 1 | P-A E4 实测 (A1 E: HDD, A2 Z: SMB/netem, A3 512MB 注入, A4 长时多路) | 环境刚准备完, 产出实测证据最快关闭环境类余量; 无需改生产代码 (A3 可能需测试钩子) | 0.5-1 天 (长时转码需 30-120 分钟运行窗口) |
| 2 | P-C Q-07 C-35 (jobs/conv, signature 接线, Chrome 状态条用例, D3 取舍) | 前端改动范围可控, 但涉及 CRLF/形状断言; 做完可关闭 C-35 或书面接受残余 | 0.5-1 天 |
| 3 | P-B Q-09 A2/A3 (shape 5 支, admcrypto, dpcheck 6 处) | 测试结构治理, 风险中高, 耗时较长; 先易后难逐支提交 | 1-2 天 |
| 4 | P-E Q-10 低风险加固 (listSingle/搜索 O(n)/load 峰值采样) | 属性能/可观测优化; 需先量测再决定改动范围 | 0.5-1 天 (搜索优化可能更长) |
| 5 | P-D Q-06 C-30 剩余辅助提取 | 最大结构改动, 影响播放/字幕/缩略图/搜索多条链路; 需分批 | 1-2 天 |

说明: 每个阶段/子项完成后按第 2 节要求提交/门禁/CI/独立复验; 任何未做的项必须继续列在余量清单, 不得写成通过. C-30/C-32/C-35 如要提前关闭, 需甲方或维护者书面接受残余范围 (建议在 CONFLICTS 台账中记录接受人, 日期, 范围), 否则保持 open.

## 6. 立即下一步 (建议)

1. 先跑 E: HDD 100k 基准 (A1) 得到机械盘实测数字; 同时注意 E: 45GB 余量与仓库同盘 IO 干扰.
2. 视 A1 耗时, 跑 Z: 网络盘小规模基准 (A2; 5k-10k 文件或调整 netem 参数, 记录方向/参数).
3. 准备 D: SSD 2M 文件/索引, 默认阈值下观测 512MB action 路径 (A3); 如需测试钩子单独提交.
4. 生成 4 路长时样本并跑 30-60 分钟 (A4; 可先停 Samba VM 释放资源).
5. E4 结果落盘后更新 CAPACITY 第 3/6 节, T-20261218-13 report/status, current-summary/CONFLICTS C-32, 并提交推送 CI.
6. 然后按 P-C -> P-B -> P-E -> P-D 或团队决定顺序继续.

## 7. 台账与禁止事项清单

禁止把以下表述写入任何报告:
- 未实测的 E4 项写成 "[实测] 通过" 或默认阈值 512MB 已覆盖 (当前只有低阈值 q10rss 7/0 与 1M 采样 325-331MB).
- 把 C-30/C-32/C-35 在未完成/未书面接受残余时改成 fixed 或关闭.
- 把 Q-05 B4 完整 owner-generation 状态机写成已实现; C-28 明确不做.
- 把 Q-09 A2/A3 写成全部完成 (目前 only theme-resolve + mkv-parse 等增量; shape 5 支/admcrypto/dpcheck 其余非 MKV 切片仍余).
- 把 Q-07 hadData 修复,Q-10 N1 修复当作整个 Q-07/Q-10 完成.
- 把 VM 环境已配置当作 E4 已实测通过; 配置就绪 != 测试通过.

## 8. 执行进展 (2026-12-21 03:55 +08:00)

- Q-10 E4 四项实测完成: A1 HDD 100k exit 0; A2 SMB+netem 3000 初跑超时 exit 1 与 1k 调优重跑 exit 0; A3 2M 部分运行 (仅 warn 430.47MB, 不计通过) 与 3M 默认阈值 action (RSS 512.66MB 中止扫描, indexed 0); A4 4 路 60 分钟 720p15 mpeg4 MKV 在 affinity mask=1 (1 逻辑核) 下 hold 30min, 取消 1 路后重启, 优雅关闭 exit 0/无残留 ffmpeg/.tmp. 另 C-35 fixed (提交 833c32b, CI run 50666143622).
- Q-09 A3 部分增量: FBC 抽为 public/fbc.js (admcrypto 40/0), dpcheck 非 MKV 纯函数迁移 (新增 src/mp4-parse.js, src/encoder-probe.js, src/container-duration.js; auto-clean 导出 expiredCache; cache-policy 导出 normalizePathKey; dpcheck 110/0, 仅余详情面板 popstate 沙箱 1 处 new Function); q09modules 48/0, packagesmoke 48/0. Q-09 A2 shape 5 支与详情面板沙箱未做, Q-09 仍 accepted with notes.
- 下一阶段: Q-09 A2 shape 5 支行为化; P-E Q-10 低风险加固 (listSingle 同步 readdir, 搜索 O(n) 全表, load 峰值采样, 高延迟 SMB 同步 searchEntryFromIndex/listSingle 热点); P-D Q-06 C-30 二次下沉; C-32 保持 open (低风险与高规格余量), C-30 部分关闭.
- 2026-12-21 round 5 进展: Q-10 C-32 低风险加固完成 searchEntryFromIndex 异步化 (server.js resolvePathAsync 使用 promisify(fs.realpath) 非 native 回调版 + fsp.stat; src/routes/search.js 16 并发保序转换与 idxSnapshot 删除守卫); q06routes 953/0, searchidxasync 88/0, q02pathguard 29/0; 独立复验 c32-verifier 第一轮 [FAIL] 发现 fsp.realpath 在映射盘返回 UNC 导致误删, 修复后第二轮 [PASS] (verdict-c32-search.md). SMB+netem 1k 复测 exit 0: entries 1009 未丢, search p50 31783.7ms (旧 105183.6ms, 约 3.3x), eventLoop statsAfter p99 115.08ms (旧 104622.72ms) / max 3672.11ms (旧 105293.81ms), 0 请求失败. 完整门禁 f exit 0 (gate-full-2026-12-21f.log, 07:12:12 开始, 1281542ms/21m21s, selected=92 passed=91 failed=0 skipped=1, commentlint 0, fwlint 712 文件零全角). C-32 保持 open: search 约 31.8s (非 native realpath 逐分量 lstat 走 SMB), listSingle 子目录 15.2-15.6s (readdir/stat 已异步, makeEntry 内 rawPlayable/mp4CodecsOk 同步媒体解析仍在主线程), 搜索 O(n), load 峰值未采样, 高规格未覆盖. Q-09 A2 shape 仅剩 setcheck, A3 仅剩 dpcheck 详情面板沙箱; C-30 部分关闭.
- 提交与 CI: f492990 (f4929904bcfed30233485e59fad554534692eaf9) 已推送 origin/main; GitHub Actions lanshelf-gate run 50695493133 completed/success (2026-12-21 07:36 +08:00).
- 2026-12-21 round 6 进展: Q-06 C-30 二次下沉完成外挂字幕探测/校验整组迁移 (src/subtitle-service.js 新增注入 evictOldest/resolvePath/kindOf, 迁入 probeExtSubs/checkExtSub/EXT_SUB_*/extSubCache; server.js 仅薄包装与路由注入, stats extSubCache getter 改为 getSubSvc().getExtSubCache()); subtitleservice 58/0 -> 74/0, q06routes 953/0, statscheck 30/0, dpcheck 110/0; 独立复验 c30-verifier [PASS] 行为等价无阻塞问题 (verdict-c30-subsvc.md). 完整门禁 g exit 0 (gate-full-2026-12-21g.log, 07:39:34 开始, 1280986ms/21m21s, selected=92 passed=91 failed=0 skipped=1, commentlint 0, fwlint 713 文件零全角). C-30 仍部分关闭 (余 rootCmpKey/armSearchRebuildTimer, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/findCachedThumb/readCacheEngine, cacheFilePath/cacheTmpName 等); C-32 open; Q-09 accepted with notes.
- 提交与 CI: c0a6278 (c0a62781900ae023f03bf3eb8fdb62fd8c60cf40) 已推送 origin/main; GitHub Actions lanshelf-gate run 50698185184 completed/success (2026-12-21 08:03 +08:00).
- 2026-12-21 round 7 进展: Q-06 C-30 二次下沉续做 2 完成 armSearchRebuildTimer/searchRebuildTimer 状态迁入 src/search-service.js (新增注入 getSearchCfg 与可选 setIntervalImpl/clearIntervalImpl; server.js 仅薄包装); searchservice 71/0 -> 77/0, q06routes 953/0, searchidxasync 88/0, q09modules 48/0; 独立复验 c30-timer-verifier [PASS] 无阻塞问题 (verdict-c30-timer.md). 完整门禁 h exit 0 (gate-full-2026-12-21h.log, 08:06:53 开始, 1281714ms/21m22s, selected=92 passed=91 failed=0 skipped=1, commentlint 0, fwlint 714 文件零全角). C-30 仍部分关闭 (余 rootCmpKey, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/findCachedThumb/readCacheEngine, cacheFilePath/cacheTmpName 等); C-32 open; Q-09 accepted with notes.
- 提交与 CI: b9c9d0c (b9c9d0cec9c622760fdaa7ce347b045663f139de) 已推送 origin/main; GitHub Actions lanshelf-gate run 50701104345 completed/success (2026-12-21 08:30 +08:00).
- 2026-12-21 round 8 进展: Q-06 C-30 二次下沉续做 3 完成缩略图缓存路径辅助迁移 (src/thumb-service.js 内部 cacheMedia/shardOf/shard2Of/cacheFilePath/cacheTmpName/findCachedThumb; server.js 删除三函数与 shardOf/shard2Of, cacheMedia 保留供清理); thumbservice 42/0 -> 45/0 (连续 4 次稳定), q06routes 953/0, statscheck 30/0, capcheck 123/0, q09modules 48/0; 独立复验 c30-thumb-verifier [PASS] 无阻塞问题 (verdict-c30-thumb.md). 行为变化: findCachedThumb 对图片槽位增加同 key 下 jpg 回退 (符合原注释/测试桩契约; HEAD 单格式), 回退产物可被后续请求命中, sharp 恢复后不再重试升级 webp, 缺 .meta 时 engine 由 fallback 推断, 已记入 report/CONFLICTS/ARCHITECTURE. 完整门禁 i exit 0 (gate-full-2026-12-21i.log, 08:39:51 开始, 1281318ms/21m21s, selected=92 passed=91 failed=0 skipped=1, commentlint 0, fwlint 715 文件零全角); 前两次启动因并行复验进程占端口中止, 非断言失败. C-30 仍部分关闭 (余 rootCmpKey, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/readCacheEngine 等); C-32 open; Q-09 accepted with notes.
- 提交与 CI: 3f53390 (3f53390f2f9dd01581421cec6d79026d4095675d) 已推送 origin/main; GitHub Actions lanshelf-gate run 50707447336 completed/success (2026-12-21 09:27 +08:00).
- 2026-12-21 round 9 进展: Q-06 C-30 二次下沉续做 4 完成 readCacheEngine/writeCacheMeta 迁入 src/thumb-service.js (新增注入 metaCache/META_CACHE_MAX; server.js 删除两函数与注入项); thumbservice 45/0 -> 47/0, q06routes 953/0, q09modules 48/0; 独立复验 c30-meta-verifier [PASS] 无阻塞问题 (verdict-c30-meta.md), 附注为新测试未直接覆盖磁盘回填/非空校验/FIFO/写失败且存在创建后未写完即读的微小竞态 (不阻塞, 建议补测). 完整门禁 j exit 0 (gate-full-2026-12-21j.log, 09:30:08 开始, 1281990ms/21m22s, selected=92 passed=91 failed=0 skipped=1, commentlint 0, fwlint 716 文件零全角). C-30 仍部分关闭 (余 rootCmpKey, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb 等); C-32 open; Q-09 accepted with notes.
- 提交与 CI: b050922 (b050922f8baba6cf795b03892b18580408d8b922) 已推送 origin/main; GitHub Actions lanshelf-gate run 50710311115 completed/success (2026-12-21 09:53 +08:00).
- 2026-12-21 10:15 +08:00 收口: admin-gate/lead 依据甲方授权出具 `docs/work/T-20261218-03/lead-acceptance-residuals-2026-12-21.md`, 对 C-30 与 C-32 残余范围作书面接受 (C-30 accepted with residual: 余 rootCmpKey/Everything 客户端/缩略图底层生成器等注入实现; C-32 accepted with residual: 余 SMB search 约 31.8s/listSingle 同步媒体解析 15.2-15.6s/搜索 O(n)/load 峰值未采样/高规格未覆盖), C-35 fixed, Q-09 维持 accepted with notes. CONFLICTS 已追加接受记录并更新主行状态; 本轮目标收口, 所有残余与限制已列明, 未伪造已测结论.
- 2026-12-21 10:40 +08:00 后续优化计划接管: 用户交付桌面任务清单 `C:\Users\CyLin\Desktop\12.18\LanShelf-后续优化任务清单-2026-12-21.md`, 允许 admin-gate (lead) 规划/管理/增删人员. P1 第一步 profiling 完成: 1k SMB+netem listSub p50/p95 15469.2/15479.4ms; 125 文件聚焦 listSub 14602.8ms; server profile openSync 127 次 6834.1ms + readSync 127 次 6723.0ms + closeSync 4.3ms 约 13.56s 占 listSub 92.9%; 根因 makeEntry -> rawPlayable -> mp4CodecsOk -> mp4Tracks -> readChunkSync 每视频同步 open/read/close. 推荐方案 B (仅 listSingle 的 async native 判定, 保留 sync 版本给其他调用点) + A (size<8 fast path) 作为附带微优化; C 延迟 native 改变前端 `e.native === false` 语义不推荐; D worker 备选. 详见 docs/work/T-20261218-13/p1-listsingle-profiling-2026-12-21.md.
- 2026-12-21 11:20 +08:00 P1 实现: 方案 B 落地 (10 个 async MP4 解析函数 + readChunkFromHandle, makeEntry await rawPlayableAsync, sync rawPlayable 保留); 新增 test/mp4async.mjs 19/0 (runall default 69/full 93, README 同步). SMB+netem 125 文件 listSub 14602.8ms -> 4328.3ms (约 3.37x); 1k listSub p50/p95 5515.2/10115.2ms (基线 15469.2/15479.4ms; p50 约 2.8x), eventLoop statsAfter p99 24.44ms (基线 114.43ms), RSS 58.52MB, 0 请求失败; search 仍约 32.3s (P2). 独立复验 p1-mp4-verifier [PASS] 无阻塞问题, 附注为非独立 sync/async 对拍与多音轨/字幕轨/avcC/esds channels/64 位 box/缓存淘汰/open 失败/并发上限未直接覆盖, 32 并发 2MB 头缓冲瞬时约 64MB, 共享默认 4 线程池可能拖慢其他 fsp 请求但不阻塞事件循环 (verdict-p1-mp4.md). 完整门禁 k exit 0 (gate-full-2026-12-21k.log, 10:50:17 开始, 1284096ms/21m24s, selected=93 passed=92 failed=0 skipped=1, commentlint 0, fwlint 725 文件零全角). 方案 A 未做, 作为可选微优化保留.
- 提交与 CI: 127b99b (127b99b5aa074a8c60172e73e0bd172411a35d91) 已推送 origin/main; GitHub Actions lanshelf-gate run 50719535312 completed/success (2026-12-21 11:25 +08:00); profiling docs a6bfa69 CI run 50715356612 success.
- 2026-12-21 11:55 +08:00 P2 进展: profiling 125 文件 SMB+netem search 17577.7ms; cb:realpath 100 次 247522.8ms, cb:lstat 700 次 247510.9ms (平均 7 分量/命中), 主因非 native realpath 逐分量 lstat. 实现 realRootNative 缓存 (与 realRootCache 同点清理) + mapNativeRealToConfigured; resolvePathUnfilteredAsync 改用 await fsp.realpath(abs) (native) 并把映射盘 UNC 真实路径在 native 根内映射回配置盘符根, 根外 null; 删除 promisify/realpathAsync; 同步 resolvePathUnfiltered 未改. 验证 q06routes 953/0, q02pathguard 29/0, searchidxasync 88/0, mp4async 19/0; Z: 冒烟 8 条 dropped 0 rel/absPath 为盘符形式; SMB+netem 125 文件 search 17577.7ms -> 6922.4ms (约 2.54x); 1k search p50/p95 7235.4/7523.5ms (P1 基线 32272.1/33333.6ms, 约 4.46x/4.43x), entries 1009 未丢, eventLoop p99 123.47ms, RSS 57.91MB, 0 请求失败; search 仍约 7.2s 为保留残余. 独立复验 p2-rp-verifier [PASS] 无阻塞项 (29 例映射/UNC/junction/SUBST/越界与同步一致; 附注: 映射盘/UNC 新断言未入库, 旧 Node 无 native 时可能保守返回 null, verdict-p2-rp.md). 完整门禁 l exit 0 (gate-full-2026-12-21l.log, 11:32:16 开始, 1284469ms/21m24s, selected=93 passed=92 failed=0 skipped=1, commentlint 0, fwlint 731 文件零全角). 高规格未覆盖不变; C-32 仍 accepted with residual.
- 提交与 CI: 6fa8e4b (6fa8e4b5a0e52a176c9f7ec18f36b0e7c6258d3d) 已推送 origin/main; GitHub Actions lanshelf-gate run 50724354533 completed/success (2026-12-21 11:58 +08:00).
- 2026-12-21 13:05 +08:00 P2 回归测试入库: 新增 src/root-realpath.js (createRootRealpath({fs, underRoot, realRoot}); 导出 realRootNative/mapNativeRealToConfigured/clear); server.js 改为 require 并创建单例 rootRealpath, getRoots 与 rootsUpdater.commit 调 clear; 删除内联实现. 新增 test/rootrealpath.mjs (纯函数单测 + Windows subst 集成验证 /api/search rel/absPath); 同步 package.mjs 白名单, README (src 69/顶层 25), q09modules (49 项), runall (default 79/full 94), test/README (修正陈旧 default 70->79). 测试 rootrealpath 30/0, q09modules 49/0, packagesmoke 48/0, q06routes 953/0, q02pathguard 29/0, searchidxasync 88/0, mp4async 19/0; fwlint 734 文件零全角, commentlint 0. 独立复验 p2-test-verifier 第一轮 [FAIL] (fsNoNative 恒等值无法证明回退; README default 70 应为 79), 修复后第二轮 [PASS] (fallback 返回不同值并断言调用一次; README default 79/full 94; subst 清理等待 exit), rootrealpath 30/0, 无残留; 附注: 子进程提前退出时 finally 可能等满 2s, 仅延迟. 详见 verdict-p2-tests.md. 完整门禁 n exit 0 (gate-full-2026-12-21n.log, 12:35:28 开始, 1284649ms/21m24s, selected=94 passed=93 failed=0 skipped=1, commentlint 0, fwlint 734 文件零全角). P2 残余 search 约 7.2s 与高规格未覆盖不变; C-32 仍 accepted with residual.
- 提交与 CI: b336603 (b3366033d4cc8158409ecea3c72b6e7a8654c78a) 已推送 origin/main; GitHub Actions lanshelf-gate run 50731739934 completed/success (2026-12-21 13:10 +08:00).
- 2026-12-21 13:15 +08:00 收尾决定 (用户同意): P1 异步 MP4 native 判定, P2 native realpath 与根映射回归测试均已落地并过完整门禁/CI, 当前阶段收口. 方案 A (`size < 8` fast path) 不做, 保留 backlog (只影响极小/损坏文件, 不改善真实 MP4; 当前占位基准加入后只会美化数字); search 从约 7.2s 继续压缩, P1 并发参数调整暂不做 (仅监控: RSS 57.9MB, eventLoop p99 123.47ms, 0 请求失败); P3 暂不启动. 本轮只补收尾记录, 不改代码.
