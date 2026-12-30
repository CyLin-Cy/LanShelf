# T-20261230-11 (D-02 + D-03) 验收结论

任务编号: T-20261230-11
验收者: lead
验收日期: 2026-12-30
基线提交: c5d1072 (开工时 HEAD)

[PASS] 接受

## 复核依据

- [读码] src/search-service.js:
  - D-02: readIdxSidecar 新增 rootPaths 解析 (Array.isArray ? map String : []) 并返回; 旧 sidecar 缺字段回退 []; readIdxMeta -> applyIdxMeta 恢复 scanRootPaths; loadSearchIdx 为无 sidecar 旧索引补写时显式传 roots=null, rootPaths=null, 不冒充当前配置.
  - D-03: state 增加 tried/triedEpoch; ensureSearchIdxLoaded 失败不置 loaded, 置 tried=true, triedEpoch=epoch; 同世代 tried 不重复读盘, epoch 变化允许重试; 载入成功/scan 收尾 loaded=true 且 tried 复位; reindex/delete/abort 复位 loaded/tried; searchIdxFresh 在 files>0 且 savedAt==0 时返回 false, 其余分支保留.
- [读码] server.js 旧索引无 sidecar 启动异步分支: loadSearchIdx 失败时不再 `sSt().loaded = true`, 改为设置 tried/triedEpoch=epoch 后按原逻辑 log + startSearchScan; epoch 变化放弃逻辑与其它分支不变; 注释同步更新.
- [实测] 独立复跑 node test/searchservice.mjs: 116 通过 / 0 失败; 覆盖 sidecar rootPaths 往返/旧格式回退/同名不同路径覆盖 false/载入失败不重复读盘且 idxNoteDir 不写残索引/切引擎 epoch 后可重试/reindex/delete/abort/扫描完成复位.
- [实测] 独立复跑 node test/searchidxasync.mjs: 146 通过 / 0 失败; 含真实 server 场景 9 (rootPaths 写出/重启惰性载入/同名换路径触发重建更新 sidecar), 场景 10 (头-only 索引惰性载入失败 loaded 保持 false, 列目录不写残条目, reindex 恢复), 场景 11 (旧索引无 sidecar 启动失败分支: 重建运行中 indexLoaded=false, 列目录后搜索 marker 为空, 重建/reindex 后可搜).
- [实测] node --check server.js / src/search-service.js exit 0; npm run check:doc 6/6; npm test quick 10/10. (实施者运行 searchidxasync 连续 3 次 146/0, 记录在 report.md; 期间 API 配额中断但产物与报告已落盘, lead 独立复跑确认.)
- [实测] 修正 report.md 两处全角顿号为 ASCII, fwlint 1033 文件零全角.

## 附注 (不阻塞接受)

- 角色名称/路径比较口径: rootsCoveredByIndex 仍以路径 (rootCmpKey) 为主, 无 rootPaths 的旧 sidecar 回退显示名比较; 根改名触发重建由 T12 (D-04) 处理.
- tried 的世代语义依赖 epoch 递增; 未来若新增绕过服务直接重置 loaded/idx 且不递增 epoch 的调用点需同步复位 tried/triedEpoch.
- searchIdxFresh 对 savedAt=0 改为 false 后, 内存有 files 但无落盘时间会触发重建, 属预期收紧.
- 本轮未运行完整 --iso 全量门禁; 已运行任务包列出的全部命令.
