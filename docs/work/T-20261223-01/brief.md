# T-20261223-01 /api/list 内容哈希 ETag

任务编号: T-20261223-01

目标:

1. 将 `/api/list` 的浏览器缓存校验器从目录 mtime 推导改为基于实际列表内容的 SHA-256 哈希.
2. 使用 `W/"list2-<hash>"` 新格式, 使旧格式浏览器缓存自动失效.
3. 哈希覆盖稳定列表字段, 排除 `jobs`/`queue`/`active`/`max` 等易变任务字段.
4. 保留服务端 `listCache` 的目录 mtime 与 TTL 失效机制; ETag 随列表缓存项一起保存和复用.
5. 增加单元与真实服务回归, 更新当前契约与任务记录.

背景摘要:

- 2026-12-23 排查发现真实服务 `/api/list?dir=数据 (H:)` 返回 12 项且不含 `Recovery`, 但本机 Chrome 仍显示修复前的 13 项. [实测]
- 旧 ETag 只由 `dirMtimeMs`, `recursive`, `mediaKind` 决定. 修复代码未改变 `H:\` 的 mtime, 旧 `If-None-Match` 命中 `304`, 浏览器复用旧响应体. [实测]
- 清理 Chrome `缓存的图片和文件` 后页面恢复 12 项, `Recovery` 消失. [实测]
- 甲方同意按内容哈希方案修改项目, 并要求记录性能影响评估. [文档]
- 已评估: 新增成本仅发生在服务端 `listCache` 未命中时, 12 项小目录约 0.0066 ms, 2000 项递归列表约 1.25 ms; 缓存命中无新增哈希计算. [实测]

允许修改的文件:

- `server.js`
- `src/routes/list.js`
- `test/q06routes.mjs`
- `test/admsec.mjs`
- `test/q08methods.mjs`
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md`
- `docs/current/BACKLOG.md`
- `docs/work/T-20261223-01/brief.md`
- `docs/work/T-20261223-01/status.md`
- `docs/work/T-20261223-01/report.md`
- `docs/work/T-20261223-01/verdict.md`
- `docs/work/T-20261223-01/gate-full-2026-12-23.log`

只读范围:

- 其余仓库文件, 真实用户的媒体目录与系统目录, 运行中的 8787 服务配置.

明确排除的事项:

- 不修改列表条目格式, 过滤规则, 排序规则, 截断上限或 `jobs` 快照协议.
- 不改变虚拟根分支的响应与缓存策略.
- 不删除或绕过服务端 `listCache` 的 mtime/TTL 机制.
- 不把易变任务状态纳入 ETag.
- 不使用 `git add -A`, 不覆盖或还原他人改动.

已知候选事实:

- `server.js` 的 `listEtag` 当前只接收 `dirMtimeMs`/`recursive`/`kind`; `listCache` 项当前只存 `at`/`dirMtimeMs`/`body`/`bytes`. [读码]
- `src/routes/list.js` 在缓存未命中时构造 `body` 后调用 `listCachePut`, 随后才在响应中追加 `playJobsSnapshot()`. [读码]
- `test/dpcheck.mjs` 已有结构断言: 缓存体不含 `jobs`, `jobs` 仅发出去时追加. [读码]
- `test/admsec.mjs` 第 7c 节已有真实隔离服务和系统目录夹具, 可直接扩展 ETag 两态与 mtime 回归. [读码]

验收标准:

1. `/api/list` 返回 `W/"list2-<32位十六进制SHA-256截断值>"` 弱 ETag.
2. 同一稳定列表内容的 ETag 可重复计算一致; 相同 ETag 的 `If-None-Match` 返回 `304` 且正文为空.
3. `hideSystem` 切换导致列表内容变化时, 携带旧 ETag 返回 `200` 和新正文, 新 ETag 不同; 切回后 ETag 恢复.
4. 父目录 mtime 不变但子项元数据变化, 服务端列表重新计算后 ETag 改变, 旧 ETag 返回 `200` 而不是 `304`.
5. `jobs`/`queue`/`active`/`max` 变化不影响 ETag; 缓存体仍不含这些字段.
6. 旧格式 `W/"list-<...>"` ETag 不再匹配新响应.
7. 服务端 `listCache` 未命中仍写入并在命中时复用保存的 ETag; 因内存预算跳过写缓存时响应仍带有效 ETag.
8. `q06routes`, `admsec`, `dpcheck`, `q08methods`, 完整门禁通过; 文档与静态检查通过.

检查命令:

```text
node --check server.js
node test/q06routes.mjs
node test/admsec.mjs
node test/dpcheck.mjs
node test/q08methods.mjs
node test/runall.mjs --iso --only=q06routes,admsec,dpcheck,q08methods,statscheck
node test/q10rss.mjs
node test/runall.mjs --tier=quick
node test/runall.mjs --only=doc
node test/fwlint.mjs
node test/bomlint.mjs
git diff --check
node tools/dev/gate.mjs --full
```

证据要求:

- 结论标注 `[实测]` / `[读码]` / `[推断]` / `[文档]`.
- 实施者在 `docs/work/T-20261223-01/report.md` 记录改动, 测试输出, 性能说明与残余.
- 独立验收者只读产品改动并写 `docs/work/T-20261223-01/verdict.md`, 结论只用 `[PASS]` / `[RETURN]` / `[STOP]`.

基线提交或基线哈希: `843dd2f58b56b89ee448174e15218d1f39d9bef2`
