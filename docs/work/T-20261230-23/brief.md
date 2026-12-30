# T-20261230-23 (D-20 + D-21 + D-22 + D-23): 扫描跟随链接与规则统一, 递归环检测与嵌套根隐藏, 浏览选项批量读取, 非管理员隐去工具路径

任务编号: T-20261230-23
目标: 修复审查结论 D-20, D-21, D-22, D-23.
- D-20: 全量扫描不跟随 junction/符号链接目录 (Dirent.isDirectory false), 且无条件跳过 `$` 开头条目, 与 list/listRecursive 可达范围不一致.
- D-21: listRecursive 环检测集合漏初始目录 (baseReal 未预置), 且递归进入嵌套根时 hidden 仍用父根 owner.
- D-22: list/listRecursive/browse 逐条调用 getBrowseOpts() (每次 statSync), probe 对同一文件重复调用 mediaTracks.
- D-23: /api/probe 对内容用户返回 ffmpeg 绝对路径; /api/config 与 /api/searchcfg 也含绝对路径.
允许修改的文件: src/search-service.js, server.js, src/routes/probe.js, src/routes/browse.js, src/routes/config.js, test/q06routes.mjs, test/searchservice.mjs, test/listrecursive.mjs, test/runall.mjs, docs/work/T-20261230-23/.
只读范围: src/search-index.js, src/route-table.js.
明确排除的事项: 不改 listSingle 的权限过滤口径与 junction 真实目标判定; 不改 thumbcache/playcfg 的管理员路径动作; 不提交 (由 lead 验收提交).
验收标准:
1. D-20: 扫描对符号链接/junction 用 stat 判类型, realpath 后做根边界校验与环检测; 普通目录仍走 Dirent 快路径不 realpath; 跳过规则与列表一致 (点开头与 desktop.ini/Thumbs.db/.DS_Store 永远跳, 系统目录名单镜像 server.js, `$` 开头普通条目保留).
2. D-21: listRecursive 的 seenDirs 预置 baseReal (Windows 下小写比较), 每层记录 realDir; 每层 owner 由 rootFor 重算, 嵌套根按自身 hidden 名单过滤.
3. D-22: listSingle/listRecursive/browse 的 hideSystem 每个目录批次只取一次; probe 用 getTracks 缓存, mediaTracks 只调用一次.
4. D-23: probe 的 ffmpeg 字段仅管理员非空 (remux 能力位保留); /api/config 的 search.indexFile/scanError/lastQuery 非管理员置空/null.
检查命令: node --check 改动文件; node test/q06routes.mjs; node test/searchservice.mjs; node test/listrecursive.mjs; node test/pathperm.mjs; node test/searchidxasync.mjs; node test/listdims.mjs; node test/admsec.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 8d0dbc2 (T22 完成)
