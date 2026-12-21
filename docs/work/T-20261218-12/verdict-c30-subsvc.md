# Q-06 C-30 二次下沉独立复验: probeExtSubs/checkExtSub 迁入 subtitle-service

- 复验者: c30-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js, src/subtitle-service.js, test/subtitleservice.mjs 的未提交改动; Q-06 C-30 二次下沉.

## 结论: [PASS] 行为等价, 无阻塞问题

- 读码: `probeExtSubs`/`checkExtSub` 去掉注释后与 HEAD 逐字一致, `EXT_SUB_*` 常量与 `extSubCache` 也一致; `evictOldest`/`resolvePath`/`kindOf` 都是函数声明, 且已由 `getSubSvc` 注入, 延迟调用安全; `server.js` 只余薄包装, stats getter 与路由注入, 没有残留旧定义或遗漏调用点.
- 复验实测: subtitleservice 74/0, q06routes 953/0, dpcheck 110/0, statscheck 30/0; 隔离端口 E2E 15/0, 覆盖 fileinfo 排序与 other, stats 的 extSubCache=1, subtitle/ext 转换缓存与错误码文案; 边界探针验证 rank2, 大小写, other, 目录 mtime 失效以及超过 200 条时的淘汰.
- 附注 (非阻塞): 新测试未覆盖缓存淘汰, rank2, mtime 失效及"字幕不存在/非文件"分支; `src/subtitle-service.js` 顶部注释与 `docs/current/ARCHITECTURE.md` 仍写旧归属, 建议收口时同步. ARCHITECTURE 文档归属已在收尾更新; subtitle-service 顶部注释仅列已迁函数清单, 未声明排他, 本轮不改源码注释以保持门禁 g 覆盖最终代码.

## 边界

- C-30 仍为部分关闭: 本轮只完成 probeExtSubs/checkExtSub/EXT_SUB_*/extSubCache 二次下沉; rootCmpKey/armSearchRebuildTimer, Everything 客户端, 缩略图底层生成器, cacheFilePath/cacheTmpName 等残留辅助仍在 server.js.
