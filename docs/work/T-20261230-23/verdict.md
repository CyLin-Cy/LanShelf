# T-20261230-23 (D-20 + D-21 + D-22 + D-23) 验收结论

任务编号: T-20261230-23
验收者: lead
验收日期: 2026-12-30
基线提交: 8d0dbc2

[PASS] 接受

## 复核依据

- [读码] search-service.js: 新增 SKIP_FILE_NAMES/SYS_DIR_NAMES, 链接走 stat+realpath+underAny 边界校验, visitedReal 预置各根真实路径做环检测, 普通目录仍走 Dirent 快路径; `$` 开头普通条目不再无条件跳过.
- [读码] server.js: listRecursive 的 seenDirs 预置 baseReal 且 Windows 小写比较; owner 改为栈项字段按层 rootFor 重算, 嵌套根 hidden 生效; listSingle/listRecursive 的 hideSystem 每批一次; browse.js 循环前取一次.
- [读码] probe.js: getTracks 懒缓存, mediaTracks 只调用一次; ffmpeg 字段仅管理员给出, remux 保留. config.js: 非管理员 search.indexFile/scanError 置空, lastQuery null.
- [实测] 独立复跑: q06routes 1072/0, searchservice 150/0, listrecursive 10/0, pathperm 73/0, searchidxasync 156/0, listdims 14/0, admsec 287/0, q08methods 116/0, q01trust 37/0, rootsconcurrency 42/0, fwlint 1088 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- SYS_DIR_NAMES 在 search-service.js 与 server.js 各一份, 需同步维护.
- listRecursive 的权限过滤仍按原根逻辑 rel, 未改权限主体语义.
- /api/thumbcache 的 ffmpeg 相关字段仍对内容用户可见 (既有设置页读取面).
- 未跑完整 --iso 全量门禁.
