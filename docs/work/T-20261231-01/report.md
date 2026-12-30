# T-20261231-01 完整门禁 --full 复核报告

任务编号: T-20261231-01
实施者: lead
完成时间: 2026-12-31
基线提交: 70b166e (T17/T27 完成)

## 1. 门禁命令

`node tools/dev/gate.mjs --full` (quick-static + doc + package-smoke + `node test/runall.mjs --iso --tier=full`).
日志位于 `%TEMP%\lanshelf-gate-full-2026-12-31-run{1..4}.log`, 不随仓库提交.

## 2. 第一轮 (run1)

结果: gate exit 1; iso-full 110/118 通过, 失败 7 个套件, 跳过 1 (p1check 按设计缺 LS_PASS).

| 失败套件 | 根因 | 处置 |
| --- | --- | --- |
| synclive (119/2) | 0a 静态自检仍按 T17 之前的 spFetch 形态: 1600 字符窗口内找 spSyncClearDirtyDomain, 且要求 spSyncClearAllDirty(clearSec) 回退 | 断言改为: 写成功按域/字段清 dirty (spSyncClearDirtyDomain / spSyncClearDirtyFields), 其余只 spSyncRenderRelease; 不再要求分区级全清; 单跑 121/0 |
| mobilecheck (45/1), selftest (45/1) | T26 F-07 新增 `#viewer.media .nav{display:none}`: 视频/音频灯箱收掉翻页热区; 旧用例在选择屏(媒体灯箱)下断言箭头可见 | mobilecheck 改为断言媒体灯箱选择屏在场时 navs.length === 0; selftest 复跑 289 PASS / 0 FAIL |
| playerstage (235/4) | 同上 F-07: B1 悬停翻页按钮保持 chrome, B2 lbnv-hidden/lbnb/lbrv 在视频灯箱里断言箭头可见/可点 | B1 改为断言媒体灯箱 #vNext display:none 且空闲后 chrome 隐藏; B2 改为 4 种 nav 设置下媒体灯箱箭头均 display:none; 在 B2 末尾新增图片夹具灯箱 (无 .media) 覆盖 lbnv-hidden/off/lbnb/lbrv 四种设置; 单跑 239/0 |
| q05taskstate (15/1) | 外挂 ASS 日志计数在请求返回后立即同步读 server.out.log, 日志走异步队列落盘, 存在竞态 | 新增 waitCount 轮询等待日志行 (上限 3s), 外挂与内嵌两处均用; 单跑 16/0 |
| gracetailcheck | 固定端口 8813 被同机外部 Chrome network service 的临时出站连接占用, 实例起不来 (ECONNREFUSED); 非代码缺陷 | 换 GTPORT=8843 GT_CDP=9371 单跑 33/0 |
| fwlint | `.trae/attachments/.../Exec.json` 含 4 处 U+2014; 该目录由另一进程在 02:45 生成 (未跟踪的 IDE/agent 工具缓存), 非仓库内容 | 按既有 `.workbuddy/` 先例把 `.trae` 加入 fwlint SKIP_DIRS; fwlint 1109 文件零全角 |

另: 全量门禁中 imgplaceholder / homecardprefs 会重写 docs/work/T-20261224-01/shots 与 -02/shots 下已跟踪的截图 PNG (字节级差异, 属测试产物); 每轮结束后 `git checkout --` 恢复为 HEAD, 未提交. 其它进程生成的 `.trae/`, `docs/overview.html`, `docs/overview-homepage-controls.svg` 未删除未提交.

## 3. 第二轮 (run2)

结果: gate exit 1; iso-full 116/118 通过, 仅 gracetailcheck 失败 (同一 8813 端口冲突), 跳过 p1check.
处置: test/gracetailcheck.mjs 在未显式给 GTPORT / GT_CDP 时自动选择空闲端口 (net.createServer listen(0) 取端口后关闭; env 显式给出时仍优先), 同步 runall.mjs 注释; 无 env 单跑 33/0.

## 4. 第三轮 (run3)

结果: gate exit 1; iso-full 116/118 通过, 仅 thumbservice 失败 (58/1), 跳过 p1check.
根因: `M-04 生成 3: .meta 写出` 断言在 `await ensureThumb(...)` 返回后立刻 `fs.existsSync(out + '.meta')`, 而 `writeCacheMeta` 有意用不 await 的 `fsp.writeFile` 异步写出, 属测试竞态.
处置: 该断言改用测试已有的 `waitFile(...)` 轮询等待 (上限 2s); 连续 10 次单跑全部 59/0.

## 5. 第四轮 (run4, 最终)

结果: gate exit 0, `[gate] done failed=0`.

| 步骤 | 结果 |
| --- | --- |
| quick-static | 10/10 通过 (5.9s) |
| doc | 6/6 通过 (5.0s) |
| package-smoke | 通过 (17.6s) |
| iso-full | 117/118 通过, 跳过 1 (p1check 按设计缺 LS_PASS), 失败 0, 36m11s |

## 6. 提交 (测试与 lint 侧, 无产品行为改动)

- b3b5a12: synclive/mobilecheck/playerstage/q05taskstate 测试契约与异步日志跟进.
- a3b2da8: fwlint 跳过本地 `.trae` 工具缓存目录.
- eddd2ad: gracetailcheck 默认自动选空闲端口 (GTPORT/GT_CDP 未给时).
- 748ac85: thumbservice 等待异步 .meta 写出再断言.
- 本任务包与文档同步: 见随后提交.

## 7. 残余风险

- 完整门禁单次约 36 分钟, 且部分套件依赖真实 Chrome/ffmpeg 与机器负载; 本轮 4 次运行中前 3 次的失败均为测试侧契约/竞态/端口问题, 已逐一修复.
- p1check 仍因缺 LS_PASS 跳过 (按设计), 真机/设备链路未在门禁内覆盖.
- 其它进程持续在同一工作区生成 `.trae/` 与 `docs/overview*`; 与本批次无关, 未处置.

## 8. 证据强度

- [实测]: run1..run4 门禁日志摘要; 各失败套件单跑输出 (synclive 121/0, selftest 289 PASS/0 FAIL, playerstage 239/0, q05taskstate 16/0, gracetailcheck 33/0 x2, thumbservice 59/0 x10, fwlint 1109 文件零全角).
- [读码]: test/synclive.mjs 静态断言; test/mobilecheck.mjs probeNav 与选择屏断言; test/playerstage.mjs B1/B2; src/thumb-service.js writeCacheMeta; test/fwlint.mjs SKIP_DIRS.
- [推断]: 无.
