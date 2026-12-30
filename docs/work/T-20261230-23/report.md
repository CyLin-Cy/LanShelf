# T-20261230-23 (D-20 + D-21 + D-22 + D-23) 实施报告

任务编号: T-20261230-23
实施者: lead
完成时间: 2026-12-30
基线提交: 8d0dbc2 (T22 完成)

## 1. 改动摘要

- D-20 src/search-service.js (startSearchScan):
  - 新增 SKIP_FILE_NAMES (desktop.ini/thumbs.db/.ds_store) 与 SYS_DIR_NAMES (镜像 server.js 名单, 含 $recycle.bin/System Volume Information/Recovery/Boot/Config.Msi 等); 逐条判定不再 `name.startsWith('$')` 无条件跳过.
  - 链接处理: Dirent 既非目录也非文件且 isSymbolicLink 时, fsp.stat 判类型 + fsp.realpath 取真实路径, 并要求目标仍在该根的配置路径或真实路径之下 (underAny), 与 list 的 entryKindOf 边界口径一致.
  - 环检测: visitedReal 预置各根 realpath (ensureRealRoots, 首次 step 时计算), 链接目录 realpath 已访问则跳过; 普通目录仍走 it.isDirectory() 快路径, 不调用 realpath.
- D-21 server.js (listRecursive):
  - 环检测集合 seenDirs 预置本次递归起点 baseReal (Windows 下小写比较), 每层进入时补记 realDir; junction 分支按小写键判定.
  - owner 从闭包常量改成栈项字段: 入栈时 rootFor(abs), 出栈时 `top.owner || rootFor(dir)`, 子目录入栈用 `rootFor(abs) || owner`; 递归进入嵌套根时改用该子根自己的 hidden 名单, 并用它过滤本层条目.
  - listSingle 与 listRecursive 的 hideSystem 改为每个目录批次取一次.
- D-22: 同上的 hideSystem 批量化 (listSingle/listRecursive); src/routes/browse.js 目录树循环前取一次 `const hideSystem = c.getBrowseOpts().hideSystem`; src/routes/probe.js 新增 getTracks 懒缓存, 宽高/audioCodec/audioLabel/audioBad/videoProfileBad 共用一个 mediaTracks 结果 (此前最多 4 次).
- D-23:
  - src/routes/probe.js: `const isAdmin = requireAdmin(req).ok`; 响应 `ffmpeg: isAdmin ? (ff || '') : ''`, `remux: Boolean(ff)` 不变.
  - src/routes/config.js: 新增 `const admOk = !!adm.ok`; `search.indexFile`/`search.scanError` 非管理员置空串, `search.lastQuery` 置 null (与 A-01 的 /api/searchcfg 口径一致).
- 测试:
  - test/q06routes.mjs: mkProbe 增加 req/requireAdmin 桩; 新增 D-22 两条 (音频/视频分支 mediaTracks 各只调一次) 与 D-23 两条 (非管理员 ffmpeg 为空且 remux 保留, 管理员仍给路径); config 非管理员用例增加 indexFile/scanError/lastQuery 置空断言; 末尾新增 4 条源码级断言覆盖 D-20/D-21/D-22/D-23. 1072 通过 / 0 失败.
  - test/searchservice.mjs: 新增 D-20 场景 7 条 (junction 环与系统目录下扫描正常完成; $ 开头普通文件与目录保留; $Recycle.Bin 跳过; junction 目录被跟随收录; 指回起点的环被跳过; 条目数有界). 150 通过 / 0 失败.
  - test/listrecursive.mjs (新增集成套件, 已登记 runall): 真实实例验证递归下钻, 嵌套根 hidden, junction 指回起点的环拦截 (结果有界), 递归跟随 junction 子目录, 系统目录按开关过滤. 10 通过 / 0 失败.

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` server.js / src/search-service.js / src/routes/probe.js / browse.js / config.js / 测试 | exit 0 |
| `node test/q06routes.mjs` | 1072 通过 / 0 失败 |
| `node test/searchservice.mjs` | 150 通过 / 0 失败 |
| `node test/listrecursive.mjs` | 10 通过 / 0 失败 |
| `node test/pathperm.mjs` | 73 通过 / 0 失败 |
| `node test/searchidxasync.mjs` | 156 通过 / 0 失败 |
| `node test/listdims.mjs` | 14 通过 / 0 失败 |
| `node test/admsec.mjs` | 287 通过 / 0 失败 |
| `node test/q08methods.mjs` | 116 通过 / 0 失败 |
| `node test/q01trust.mjs` | 37 通过 / 0 失败 |
| `node test/rootsconcurrency.mjs` | 42 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1088 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 |
| `npm test` (quick) | 10/10 通过 |

## 3. 残余风险

- D-20: 跟随 junction 会让索引覆盖链接目标 (若在根边界内); 大范围链接会延长扫描时间, 仍受 scanLimit 与内存 action 中止保护.
- D-20: SYS_DIR_NAMES 在 search-service.js 内是 server.js 名单的镜像, 两处需同步维护 (已加注释说明).
- D-21: 嵌套根模式下 hidden 按当前层根判定, 但 users 权限过滤仍只按请求根的逻辑 rel (listRecursive 的 baseRel 从原根拼接), 未改权限主体语义.
- D-23: /api/thumbcache (?cfg=play 与整份 GET) 的 ffmpeg/ffmpegActive/ffmpegShadowed 仍对内容用户可见, 属既有设置页读取面, 本次未改.
- 未跑完整 --iso 全量门禁 (listrecursive 已登记 runall, 需在全量档复跑).

## 4. 证据强度

- [实测]: 上表全部命令输出; git diff 审阅.
- [读码]: search-service.js startSearchScan 链接/环/跳过规则; server.js listSingle/listRecursive; probe.js getTracks/isAdmin; config.js admOk.
- [推断]: 残余风险中的链接扫描耗时与两处名单同步维护.
