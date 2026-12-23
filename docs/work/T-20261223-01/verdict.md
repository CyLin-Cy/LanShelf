# T-20261223-01 独立验收结论

任务编号: T-20261223-01

结论: [PASS] 接受

验收者: etag-verify

验收时间: 2026-12-23 08:15 +08:00

基线: 843dd2f58b56b89ee448174e15218d1f39d9bef2

## 1. 验收范围与证据

[实测] 独立执行命令与结果:

- `node --check server.js`, `node --check src/routes/list.js`, `node --check test/q06routes.mjs`, `node --check test/admsec.mjs`, `node --check test/q08methods.mjs`: 全部退出 0.
- `node test/q06routes.mjs`: 962 通过 / 0 失败.
- `node test/admsec.mjs`: 249 通过 / 0 失败 (独立隔离实例, 临时数据目录与 150 ms list TTL; 未触碰 8787).
- `node test/q08methods.mjs`: 83 通过 / 0 失败 (独立隔离实例 8902; 未触碰 8787).
- `git diff --check`: 退出 0; `git status --short` 仅 brief 允许的 6 个修改文件与任务包目录, 无越界改动.
- `docs/work/T-20261223-01/gate-full-2026-12-23.log`: 末尾 `COUNTS selected=96 passed=95 failed=0 skipped=1`, `SUMMARY 95/96 通过, 跳过: 1, 总耗时 21m28s`, `[gate] iso-full ok 1288.5s`, `[gate] done failed=0`. 唯一 skip 为按设计缺 `LS_PASS` 的 p1check.
- 只读核验时发现 `src/routes/list.js:104` 旧注释仍称弱 ETag 以目录 mtime 为准; lead 已改为说明目录 mtime 只用于服务端 listCache 命中/失效, 浏览器 ETag 由稳定列表内容哈希生成. 修正后复读该行与同文件头部注释, `docs/current/ARCHITECTURE.md` 第 57 行一致, 行为未变.

## 2. 逐条验收标准

1. [读码][实测] 格式: `listEtagForBody` 对排除易变键后的稳定列表对象做 `JSON.stringify`, SHA-256 十六进制取前 32 位, 返回 `W/"list2-<32 hex>"`. q06routes 与 admsec 正则断言及真实响应 ETag 实测通过.
2. [读码][实测] 同内容确定性与 304: q06routes 重复计算结果相等; admsec 对默认列表, 关闭 hideSystem 列表, 子项变化后的新 ETag 均实测条件请求 304 且正文为空, ETag 回显一致; q08methods 对未写缓存的大列表也实测 304 且空正文.
3. [读码][实测] hideSystem 切换: 缓存键含 `|hs0/1`, 新请求 miss 构造新 body. admsec 实测切换后携带旧 ETag 返回 200 且新 ETag 不同, 切回后返回 200 且 ETag 恢复初始值; 递归分支同一开关也实测切换后 ETag 改变. 普通与递归两分支均有覆盖.
4. [读码][实测] 父目录 mtime 不变而子项变化: admsec 夹具写入 normal 子目录文件并更新其 mtime, 断言 SYSROOT mtime 前后不变; 等 TTL 150 ms 后携带旧 ETag 请求返回 200, normal 条目 mtime 变化且新 ETag 不同, 新 ETag 再次请求 304. 符合 brief 保留 TTL/mtime 缓存机制的约束.
5. [读码][实测] 易变字段排除: 路由 body 字面量不含 jobs/queue/active/max, 缓存体为追加 playJobsSnapshot 之前的 body; 发送时才展开快照. q06routes 实测两组不同 jobs/queue/active/max 值的 ETag 与基准一致, 路由桩实测缓存命中/未命中响应追加新 jobs 且不污染缓存体; q08methods 与 admsec 真实服务证据见上.
6. [读码][实测] 旧格式失效: 新格式恒为 `list2-` 前缀, 旧 `W/"list-..."` 与新 ETag 精确串不等; admsec 实测携带旧格式 `W/"list-1234-s-a"` 返回 200 与新格式 ETag.
7. [读码][实测] 缓存命中/未命中/跳过写入: `listCacheGet` 命中返回 `{ body, etag }`, 路由使用 `cached.etag`; 未命中由 `listCachePut` 先算 ETag, RSS action 跳过写与字节预算跳过写均返回该 ETag, 正常写入记录 `{ at, dirMtimeMs, body, bytes, etag }` 并返回. q06routes 路由桩实测命中复用 `CACHED-ETAG`, 未命中采用 `FRESH-ETAG`; q08methods 实测超过单条字节预算未写缓存时响应仍带合法新格式 ETag 且条件请求 304. RSS action 跳过分支由 q06routes 源码串断言与共享 `return etag` 路径保证, 无单独运行时 ETag 断言.
8. [实测] q06routes 962/0, admsec 249/0, q08methods 83/0 独立通过; 完整门禁 exit 0; `docs/current/ARCHITECTURE.md` 第 57 行已同步当前契约, report.md 已记录实施, 性能, 残余与门禁结果. 完整门禁中 doc 6/6 与静态检查通过.

## 3. 设计核对与残余

- [读码] 所有 listCache 写入点只有 server.js `listCachePut` 一处, 命中只读; 没有旧记录无 etag 的写入路径. 进程重启后内存 Map 清空, 无跨版本残留记录.
- [读码] `sendJson` 对 ETag 条件请求使用逗号分隔精确串匹配并返回空正文 304, 带 ETag/Cache-Control/Vary; 本轮未改其语义.
- [读码] `listEtagForBody` 哈希依赖顶层键插入顺序; 实际 body 由固定字段顺序的字面量构造并原对象缓存, 同内容重复计算稳定, 记录为设计边界而非缺陷.
- [读码] 保留的缓存语义边界: 子项元数据或同名覆盖变化在 listCache TTL (默认 60 s) 内仍先命中旧 body/旧 ETag, TTL 到期重算后 ETag 才变化; 本次按要求未缩短 TTL, 不在缺陷范围.
- [读码] 虚拟根分支保持原响应, 不新增 ETag 与缓存策略, 符合明确排除事项.
- [实测] 验收时点: 本验收独立运行使用隔离临时目录和端口, 未修改任何产品/测试/配置; 8787 上原有服务进程未被触碰, 验收时 8787 仍运行验收前代码, 尚未重启到新代码, 待结案部署阶段重启后按实际 HTTP 与浏览器显示复核 (report.md 已登记; 验收后部署复核见第 5 节).
- [文档] 验收时点: 结案记录 (status.md 状态与 CONFLICTS/BACKLOG 记录) 尚待 lead 同步; 属于任务记录收口, 不影响本次代码验收结论.

## 4. 结论

[PASS] 接受. 无阻塞缺陷; 注释漂移已在验收期修正并复核, 其余为已登记残余或结案记录事项.

## 5. 验收后部署复核 (由 lead 提供实测, 不改本验收结论)

- [实测] (lead 提供, 验收后) 真实 8787 已重启, PID 2688 -> 6120.
- [实测] (lead 提供, 验收后) `GET /api/list?dir=数据 (H:)&recursive=0&kind=` 返回 200, `ETag: W/"list2-e25c4c07da9bb292465ead6db13cf57c"`, `total=12` 且不含 `Recovery`.
- [实测] (lead 提供, 验收后) 携带旧格式 `If-None-Match` 返回 200 和新 ETag, 正文 1688 字节.
- [实测] (lead 提供, 验收后) 携带新 ETag 条件请求返回 304, 正文 0 字节.
- 本段记录验收后部署复核结果, 由 lead 提供实测; 不改变第 1-4 节验收时点证据与 [PASS] 结论.
