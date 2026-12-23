# T-20261223-01 实施报告

任务编号: T-20261223-01

状态: 实施完成, 完整门禁通过, 独立验收 [PASS]

## 1. 根因回顾

- [实测] 旧 `/api/list` 的 `listEtag` 只返回 `W/"list-<dirMtimeMs>-<r|s>-<kind>"`, 不含 `hideSystem`, 权限/根状态, 列表规则版本或响应内容摘要.
- [实测] 修复系统目录后 `H:\` 的目录 mtime 未变, 旧 ETag 仍为 `W/"list-1a29a846430-s-a"`; 浏览器带 `If-None-Match` 时服务端返回 `304`, 浏览器继续使用含 `Recovery` 的旧 JSON.
- [实测] 清理 Chrome 缓存的图片和文件后页面恢复 12 项且 `Recovery` 消失.

## 2. 实施内容

### 2.1 稳定列表内容哈希

- `src/routes/list.js` 新增并导出 `listEtagForBody(body)`.
- 先剔除顶层易变字段 `jobs`, `queue`, `active`, `max`, 对剩余稳定列表对象做 `JSON.stringify`, 计算 SHA-256 并取十六进制前 32 位 (128 bit), 返回 `W/"list2-<hash>"`.
- 稳定字段包含 `dir`, `absPath`, `parent`, `recursive`, `kind`, `total`, `limit`, `truncated`, `entries`; 条目过滤, 权限结果, 排序, 截断, 子项元数据变化都会进入哈希.
- 使用新前缀 `list2`; 旧版 `list-*` ETag 与新格式不相等, 首次请求直接返回 `200` 和新正文, 无需用户手工清缓存.

### 2.2 服务端缓存与路由

- `server.js` 从 `src/routes/list.js` 引入 `listEtagForBody`; 保留 `listEtag(body)` 薄包装, 委托内容哈希实现.
- `listCacheGet(key, dirMtimeMs)` 命中时返回 `{ body, etag }`; mtime 不匹配或超过 TTL 仍返回 `null`.
- `listCachePut(key, dirMtimeMs, body)`:
  - 先按 `body` 计算 ETag.
  - RSS `action` 级别或超出字节预算跳过缓存写入时, 累加 `listCacheSkipped` 并返回 ETag, 保证响应仍有有效校验器.
  - 写入时 `listCache` 记录保存 `{ at, dirMtimeMs, body, bytes, etag }`, 返回 ETag.
- `src/routes/list.js` 缓存命中使用 `cached.etag`; 未命中把 `listCachePut` 返回的 ETag 传给 `sendJson`; `jobs` 等任务快照仍只在响应发送时追加, 不进入缓存体和哈希.
- 虚拟根分支行为不变; 目录 mtime 与 60 秒 TTL 继续作为服务端列表缓存失效条件.

### 2.3 测试与契约

- `test/q06routes.mjs`: 导入 `listEtagForBody`, 新增格式/确定性/敏感字段/易变字段排除/本机与远程 `absPath` 差异断言; 路由桩改为缓存命中复用 `CACHED-ETAG`, 未命中消费 `listCachePut` 返回值; 更新 RSS action 与注入接线断言.
- `test/admsec.mjs`: 启动隔离服务时设置 `LIST_CACHE_TTL_MS=150`; 在真实系统目录夹具上新增 11 条 ETag 回归:
  - 新格式 `W/"list2-<32位哈希>"`;
  - 同内容 `If-None-Match` 返回 `304` 且正文为空;
  - 旧格式 `W/"list-..."` 不命中, 返回 `200`;
  - `hideSystem` 切换后携带旧 ETag 返回 `200` 且新 ETag 不同; 切回后内容哈希恢复;
  - 递归分支同样随 `hideSystem` 变化;
  - 父目录 `SYSROOT` mtime 不变, 只修改子目录 `normal` 元数据, TTL 过期重算后旧 ETag 返回 `200` 和新 ETag, 新 ETag 再请求返回 `304`.
- `test/q08methods.mjs`: `req` 测试助手支持附加请求头; 对超过单条字节预算未写缓存的列表响应断言仍带新格式 ETag, 且该 ETag 可命中 `304`.
- `docs/current/ARCHITECTURE.md`: 同步当前列表缓存与 ETag 契约.

## 3. 验证记录

- [实测] `node --check server.js`, `node --check src/routes/list.js`, `node --check test/q06routes.mjs`, `node --check test/admsec.mjs`: 全部通过.
- [实测] `node test/q06routes.mjs`: `962 通过 / 0 失败` (新增 7 条 ETag/路由断言).
- [实测] `node test/admsec.mjs`: `249 通过 / 0 失败` (原 238 条 + 11 条 ETag 回归).
- [实测] `node test/runall.mjs --iso --only=q08methods`: `q08methods: 83 通过 / 0 失败` (原 81 条 + 2 条跳过写缓存 ETag 回归).
- [实测] `node test/runall.mjs --iso --only=dpcheck,q08methods,statscheck,mp4async`: `4/4`; dpcheck `110/0`, q08methods `81/0` (加补丁前), statscheck `30/0`, mp4async `19/0`.
- [实测] `node test/q10rss.mjs`: `7 通过 / 0 失败`; RSS action 下列表仍 200, 缓存跳过计数增加且缓存保持空.
- [实测] `node test/runall.mjs --tier=quick`: `9/9`.
- [实测] `node test/runall.mjs --only=doc`: `6/6`; fwlint 748 文件零全角, commentlint 0 违规, bomlint 731 文件无 BOM, `git diff --check` exit 0.
- [实测] 完整门禁 `node tools/dev/gate.mjs --full`: exit 0; quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full `selected=96 passed=95 failed=0 skipped=1` (唯一 skip 为按设计缺 `LS_PASS` 的 p1check), 21m28s; 日志 `docs/work/T-20261223-01/gate-full-2026-12-23.log`.

## 4. 性能影响

- [实测] 本机 Node v26.15.0 实际响应基准: 12 项 1.8 KB 普通目录额外 `JSON.stringify + SHA-256` 约 0.0066 ms; 2000 项 482 KB 递归列表约 1.25 ms.
- [实测] 现有接口日志样本: 12 项未命中约 4-5 ms, 2000 项递归未命中约 42 ms; 增量分别约 0.1%-0.2% 和约 3%.
- [读码] 哈希仅在服务端 `listCachePut` 未命中时计算; 命中路径直接复用缓存记录中的 ETag 字符串, 无新增序列化/哈希.
- [读码] 每个缓存记录增加一个约 43 字节 ETag 字符串; 200 项上限下约 8.6 KB, 可忽略.
- [推断] 未写缓存的大目录响应仍需在每次响应构造 ETag, 与现有响应序列化成本同量级, 不改变既有吞吐上限.

## 5. 残余与边界

- [读码] 服务端列表缓存仍按父目录 mtime 与 60 秒 TTL 决定是否重算; 子项元数据变化在 TTL 内仍可能先命中原缓存, TTL 到期重算后 ETag 立即随新内容变化. 本次未缩短 TTL, 不改变原有缓存策略.
- [读码] 虚拟根分支保持原有响应, 不新增 ETag; 本次只修复带 `dir` 的普通与递归列表.
- [读码] RSS `action` 跳过写缓存分支没有单独的运行时 ETag 断言; 该分支与字节预算跳过分支共用 `return etag`, 字节预算跳过路径已由 `q08methods` 运行时覆盖, RSS 路径的列表 200 与 skipped/缓存为空由 `q10rss` 覆盖.
- [实测] 真实 8787 服务已于 2026-12-23 08:15 重启 (旧 PID 2688 -> 新 PID 6120, 托盘退出监督自动重启成功). 实测 `GET /api/list?dir=数据 (H:)&recursive=0&kind=` 返回 200, ETag `W/"list2-e25c4c07da9bb292465ead6db13cf57c"`, `total=12`, 条目不含 `Recovery`; 带旧格式 `W/"list-1a29a846430-s-a"` 条件请求返回 200 和新 ETag (1688 字节正文); 带新 ETag 条件请求返回 304 且正文 0 字节.

## 6. 完整门禁

- [实测] `node tools/dev/gate.mjs --full` 于 2026-12-23 07:53 开始, 08:14 左右结束, exit 0, `[gate] done failed=0`. quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full `selected=96 passed=95 failed=0 skipped=1` (p1check 按设计缺 `LS_PASS` 跳过), 总耗时 21m28s. 日志 `docs/work/T-20261223-01/gate-full-2026-12-23.log`.
- [实测] 独立验收者 `etag-verify` 复核 `q06routes` 962/0, `admsec` 249/0, `q08methods` 83/0, 门禁日志末尾通过, 结论 `[PASS]`, 见 `docs/work/T-20261223-01/verdict.md`; 验收者发现的列表路由旧注释漂移已修正并复读确认.
- [实测] 产品提交 `283f501f2b330edce95cf36b83fc12b852bbcdf2` (`fix(T-20261223-01): 列表 ETag 改为稳定内容哈希`).
