# T-20261230-13 (D-07) 实施报告

任务编号: T-20261230-13
实施者: lead (原派发 w3-fix13 因 API 502 未产出任何改动, 由 lead 接手完成)
完成时间: 2026-12-30
基线提交: 2854d8f (T11 完成)

## 1. 改动摘要

- server.js `searchViaEverything`: 命中从"rootFor + canAccess(toRel) + statSync"改为逐条经过 `resolvePathAsync(toRel(abs), user)` 的真实路径边界校验.
  - 粗筛 (rootFor / canAccess / kind 名字过滤 / 排序) 保持不变; 排序后的 rows 按每批 16 条并发 (`CHECK_BATCH = 16`, `Promise.all`) 做精确校验.
  - `resolvePathAsync` 做 normRelPath -> canAccess -> resolveCandidate -> fsp.realpath -> rootRealpath 映射回配置根 -> canAccessReal; 返回 null (越界/受限/映射失败) 或抛错即丢弃该命中.
  - 校验通过后用 `fsp.stat(mapped)` 复核存在与类型 (目录 isDirectory / 文件 isFile), 以解析后的路径生成 `rel: toRel(mapped)`, `name: path.basename(mapped)`, `absPath: user === null ? mapped : undefined`; 仍受 `limit` 限制, 满额即停.
  - `scanned` 仍为粗筛后的 rows.length; 返回结构 `{ entries, scanned, ms }` 不变.
- test/evboundary.mjs (新建): 22 条断言, 源码切片 + vm 加载真实 searchViaEverything, 真实临时目录 + junction + resolvePathAsync 边界桩 (真实 realpath 判断越界/受限), evAsk 桩返回构造候选.
- test/runall.mjs: 登记 evboundary (base:false, 非 quick, 非 groupOnly).

## 2. 边界校验流程

1. evAsk 按 rootsFor(user) 限定范围查询 Everything; 无可见根返回 null (不查询).
2. 对 j.entries 逐条粗筛: abs 存在, rootFor(abs) 命中, canAccess(toRel(abs), user), 文件 kind 过滤; 生成 rows 并排序.
3. 排序后分批 (16) 对每条候选调用 `resolvePathAsync(toRel(abs), user)`:
   - null / 抛错 -> 丢弃;
   - 返回 mapped 路径 -> `fsp.stat(mapped)` 失败或无类型/kind 不匹配 -> 丢弃;
   - 通过 -> 以 mapped 计算规范 rel/name/absPath 進 entries, 直到 limit.
4. 全部候选耗尽或满 limit 后返回 { entries, scanned: rows.length, ms }.

## 3. 测试与断言 [实测]

命令 `node test/evboundary.mjs` -> `evboundary: 22 通过 / 0 失败`.

覆盖:
- 正常命中保留并按 rank 排序 (image -> video -> file), 响应不含受限/越界路径; scanned=7 (根外路径在 rootFor 粗筛即被剔除, 不计入 rows), ms 透传.
- 根内 junction `leak -> SECRET` 命中 (leak/secret.txt) 与根外 junction `out -> OUTSIDE` 命中 (out/outside.txt) 被 resolvePathAsync 边界桩返回 null 后丢弃; 结果 JSON 不含 secret.txt/outside.txt/SECRET-DATA/OUTSIDE-DATA/leak/outside.
- alias junction (指向可见 dir1) 命中返回规范 rel `MEDIA/dir1/inner.txt`.
- 远程用户 absPath 为 undefined 且字段保留; 本地 user=null 给解析后 absPath.
- limit=1 只回 rank 最高项 (z.jpg) 且 scanned 仍为 7; kind=image/video 只保留对应类型.
- 目录查询: 正常目录保留, 受限/越界 junction 目录 (leak/out) 丢弃, 别名目录解析为规范 rel, 目录字段形状不变.
- resolvePathAsync 全部返回 null 或抛错时安全丢弃, 不产生条目.
- 无可见根时不调用 evAsk 返回 null.
- 每个进入 rows 的候选 (含受限/越界/别名/缺失文件) 都调用了 resolvePathAsync 且带当前用户.

## 4. 检查命令真实输出

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` / `node --check test/evboundary.mjs` / `node --check test/runall.mjs` | exit 0 |
| `node test/evboundary.mjs` | `evboundary: 22 通过 / 0 失败` |
| `node test/runall.mjs --only=evboundary` | `[ok] evboundary 22 通过 / 0 失败`, selected=1 passed=1 |
| `node test/pathperm.mjs` | `73 通过 / 0 失败` |
| `node test/rootrealpath.mjs` | `30 通过 / 0 失败` |
| `node test/q06routes.mjs` | `1037 通过 / 0 失败` |
| `node test/fwlint.mjs` | 1039 文件零全角 |
| `node test/runall.mjs --only=doc` | `SUMMARY 6/6 通过` |
| `npm test` (quick) | `COUNTS selected=10 passed=10 failed=0` (修正新测试文件被 PowerShell Set-Content 写入的 BOM 后复跑) |

过程注记: 用 PowerShell `Set-Content -Encoding utf8` 修正测试期望时被自动加了 UTF-8 BOM, `bomlint` 报出后已用 Node 去字节方式移除, bomlint 恢复 `无 BOM; 4/4 必带文件已带 BOM`.

## 5. 残余风险与未解决

- 测试中的 resolvePathAsync 为按真实语义实现的边界桩 (realpath + 根越界 + 受限子树返回 null), 不是完整 server 实例的端到端 Everything 搜索; 真实 resolvePathAsync/rootRealpath 由 pathperm/rootrealpath 套件覆盖, 两者组合未见回归.
- 分发到 Everything 的 roots 仍只按 rootsFor(user) 过滤, 这是原有行为; 命中侧现在另有真实路径边界兜底.
- 正常目录/别名命中以解析后的规范路径去重前的形态返回 (同一真实目录经不同 alias 命中可能出现多条同 rel 条目), 属原有 alias 语义范围; 不影响权限.
- 未跑真实 Everything 服务查询 (本机服务运行与否不影响单测); 未跑完整 --iso 全量门禁.

## 6. 证据强度

- [实测]: 上述所有命令与输出, 22 条 evboundary 断言, pathperm/rootrealpath/q06routes/doc/quick.
- [读码]: server.js searchViaEverything 改动; resolvePathAsync (1911-1928) 与 canAccessReal/rootRealpath 语义; 粗筛逻辑保持不变.
- [推断]: 残余风险中的 alias 重复条目与真实服务组合行为.
