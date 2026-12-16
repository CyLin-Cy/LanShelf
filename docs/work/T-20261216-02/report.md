# T-20261216-02 员工报告

任务编号: T-20261216-02

对应任务要求: 修复 `test/cachecheck.mjs` 夹具与 P0-4 启动清理行为不一致导致的 1 条失败, 并补齐该套件的日志目录与本机令牌目录隔离; 不改产品清理语义.

## 修改文件

- `test/cachecheck.mjs`: 仅夹具与子进程环境变量, 见下.
- `docs/work/T-20261216-02/brief.md`, `report.md`: 任务文档.
- `docs/current/CONFLICTS.md`: 追加 C-20 记录 (见文末).

未改: `server.js` 及任何产品代码, `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/p1lock.mjs`, `test/trimplan.mjs`, `test/runall.mjs`, 真实 `config/`, 真实缓存, 真实日志. 未执行 `git add`, `git commit`, `git push`.

## 根因 (复核 verifier-03 结论)

- `CACHE_SEED` 中 `play\a1\<40hex>.mp4.999.888.tmp` (999 字节) 在服务启动前写入临时 `LANSHELF_CACHE`. P0-4 规定启动阶段 `sweepCacheTmps({ all: true })` 全量清理遗留半成品, 所以该文件在第一个 HTTP 请求前已被删除. 之后 `prevClear` 只删除 7 个缓存文件与 3 个 `.meta` 共 `7015530` 字节, 而测试期望 `seedBytes + 30 + 999 = 7016529`.
- 子实例未设置 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`, 日志与令牌目录落回仓库 `logs/` 与真实用户目录; 运行 `cachecheck` 会向真实 `logs/admin-audit.log` 追加审计行.

## 实际改动

1. 在 `prevClear` 之前 (服务已启动, 启动清理已结束) 直接向临时缓存写入 `play\a1\<40hex>.mp4.777.666.tmp` (999 字节), 使 `prevClear` 的白名单与 `freed` 口径仍被完整校验: `removed === seedFiles`, `freed === seedBytes + 30 + 999`.
2. 新增四条断言: (a) 启动后种子 `.tmp` 已不存在, 证明 P0-4 启动清理生效; (b) 可观测判别: 临时删去 7,000,000 字节种子 play mp4, 经 `setDir ''` + `setDir target` 使服务端 `prevStatCached` 的 30 秒记忆失效后 GET, `prevFiles` 变为 6, `prevBytes` 变为 15500, 证明随后读数是现算而非记忆值; (c) 恢复该文件并再次失效记忆后 GET, `prevFiles/prevBytes` 回到 7/7015500, 即 `prevClear` 前写入的 `.tmp` 不计入 `prevFiles/prevBytes`; (d) `prevClear` 把该 `.tmp` 一并删掉. (verifier-04 首轮指出初版 `c5b` 直接 GET 被 30 秒记忆掩盖, 本轮已修订为失效后现算并加判别.)
3. 子进程环境新增 `LANSHELF_LOG_DIR: path.join(tmp, 'logs')` 与 `LOCALAPPDATA: path.join(tmp, 'localappdata')`, 使日志与本机令牌写入临时目录, 随 `finally` 删除.
4. 原有 `prevClear` 的 `removed`, `freed`, `prevDir` 断言与其余 93 条均保留, 未放宽或删除任何原有断言.

## 实际执行的检查 [实测]

```text
node test/cachecheck.mjs
  cachecheck: 通过 98 条, 失败 0 条, 退出码 0 (复跑仍 98/0)
  关键断言: 启动阶段遗留的半成品 .tmp 已被 P0-4 启动清理删除; 判别: 删去大 play 文件并失效记忆后 prevFiles/prevBytes 现算变小 (非记忆值); prevClear 前的半成品 .tmp 不计入 prevFiles/prevBytes (记忆失效后现算); prevClear 删掉 7 个; prevClear 报出腾出的字节(含 .meta 与 .tmp); prevClear 把 prevClear 前写入的半成品 .tmp 一并删掉
  运行前后 logs/ 5 个文件 (admin-audit.log, server.diag.log, server.err.log, server.out.log, tray.log) 长度与 mtime 完全一致 (logsUnchanged=True)
  server.js SHA-256 仍为 C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC
node test/runall.mjs --only=p0gate,p0fix,p1lock
  p0fix 75 通过 / 0 失败; p0gate 54 通过 / 0 失败; p1lock 52 通过 / 0 失败; SUMMARY 3/3 通过, 1m10s, 退出码 0
node test/fwlint.mjs
  [ok] fwlint 309 文件, 零全角 (写入任务文档后文件数递增, 以最终复跑为准)
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s
git diff --check
  退出 0, 无输出
```

- 通过数由 94 条 (93 通过 + 1 失败) 增至 98 条 (新增 4 条断言, 原有 94 条全部通过).
- `%TEMP%\fb-cachecheck-HPB1pb` 为 2026-12-10 历史遗留目录, 非本次运行产生; 本次运行的临时目录已由测试 `finally` 删除.

## 首轮验收退回修订 (verifier-04)

- verifier-04 首轮结论 `[RETURN]`: 阻断项仅 D1, 初版在写入 `lateTmp` 后直接 GET `c5b`, 被服务端 `prevStatCached` 的 30 秒记忆返回旧值, 未真正校验 "`.tmp` 不计入 `prevFiles/prevBytes`". 产品行为与其余改动经其复核通过.
- 本轮修订: 在 `lateTmp` 写入后增加可观测判别与 `setDir ''` + `setDir target` 往返使记忆失效, 再断言 `c5b` 现算值为 7/7015500; 断言总数 97 -> 98. 产品代码未改, `prevClear` 的 `removed/freed` 期望值未改. 本轮复跑结果见上, 已提交 verifier-04 复核.

## 未解决事项与边界

- 未改 `server.js` 的启动清理或任何产品语义; 未改既有 17 个 `open` 项.
- 默认全量, 浏览器组与 `transcodecheck` 未复跑; 本任务只涉及 `cachecheck` 夹具与隔离.
- 任务状态由 lead 更新; 独立验收者复核后由管理者结案.
