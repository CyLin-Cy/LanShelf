# Q-06 C-30 二次下沉独立复验: armSearchRebuildTimer 迁入 search-service

- 复验者: c30-timer-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js, src/search-service.js, test/searchservice.mjs 的未提交改动; Q-06 C-30 续做.

## 结论: [PASS] 无阻塞问题

- 读码: 新函数逻辑与 HEAD 逐句等价, 仅替换状态名, 注入定时器和 S.scan.running; 先清旧定时器, 再判 everything 与 h>0, 间隔 h*3600*1000, 回调跳过, 记日志, startSearchScan 均不变. 默认回退 setIntervalImpl || setInterval 与裸全局等价. server.js 仅薄包装, 启动与 applySearchCfgChange 调用点不变, 无残留状态.
- 复验实测: searchservice 77/0, q06routes 953/0, fwlint 零全角, commentlint 0, node --check 通过.
- 附注 (非阻塞): 新测试空闲回调只断言日志, waitFor 返回值未断言, 未直接证明 startSearchScan 被调; 未覆盖已挂载后切 everything 或 rebuildHours<=0 时清旧定时器. 实现本身已逐句比对等价, 独立复验不阻塞; 文档 (ARCHITECTURE/CONFLICTS/report) 与模块顶部注释的旧归属在收口时同步.

## 边界

- C-30 仍为部分关闭: 本轮关闭 armSearchRebuildTimer 与 searchRebuildTimer 状态残留; 仍余 rootCmpKey, Everything 客户端, 缩略图底层生成器 runImageThumb/runFfmpegThumb/findCachedThumb/readCacheEngine, cacheFilePath/cacheTmpName 等.
