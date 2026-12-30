# T-20261230-13 (D-07): Everything 命中未做真实路径边界校验

任务编号: T-20261230-13
目标: 修复审查结论 D-07. searchViaEverything 对 Everything 返回的绝对路径只做 rootFor(abs) + canAccess(toRel(abs), user) + statSync, 未走 resolvePathAsync/canAccessReal 的 realpath 边界校验; 根内 junction 指向受限子树或指向根外时, 可能把受限/越界条目当成命中返回. 按已批准决策: 直接修, 命中逐条走 resolvePathAsync/canAccessReal 边界校验 (可异步批量, 限额), 失败丢弃; 保留正常结果行为.
背景摘要: 审查结论 D-07 [P2][安全/权限/搜索]. server.js searchViaEverything (约 4827-4904): rootsFor(user) 过滤交给 Everything 的根; j.entries 循环内 rootFor(abs) + canAccess(toRel(abs), user) 后 rows.push; 之后 entries 循环内 statSync(r.abs) 并 toRel(r.abs). 同文件已有 resolvePathAsync(rel,user) (realpath + rootRealpath + canAccessReal) 与 canAccessReal(real,user).
允许修改的文件: server.js, test/evboundary.mjs (新建), test/runall.mjs (登记), docs/work/T-20261230-13/.
只读范围: src/routes/search.js, src/root-realpath.js, src/play-service.js, docs/current/.
明确排除的事项: 不改搜索索引/扫描 (T12 在 src/search-service.js); 不改 q06routes; 不改 searchViaEverything 的排序/名字优先规则/结果字段形状; 不提交.
已知候选事实:
- [读码] searchViaEverything 先按 rootsFor(user) 限定 Everything 查询范围, 但结果路径 e.p 未做 realpath 越界校验; toRel(abs) 对 junction 根内路径只看逻辑 rel 的 canAccess, 未做 canAccessReal.
- [读码] resolvePathAsync(rel, user): normRelPath -> canAccess -> resolveCandidate -> fsp.realpath -> rootRealpath.mapNativeRealToConfigured -> canAccessReal -> 返回映射回配置根形式路径或 null; 不存在时返回字面 abs (交给调用方 404).
- [读码] searchViaEverything 返回 { entries, scanned: rows.length, ms: j.ms } 或 null; entries 形如 { name, rel, dir, kind, ext, size, mtime, absPath: user===null?abs:undefined }.
- [读码] evAsk 可在测试中通过源码切片 + vm 建桩; 现有测试无对 searchViaEverything 的直接单测 (q06routes 只用 mock searchViaEverything).
验收标准:
1. 每条 Everything 命中路径 e.p 必须经过真实路径边界校验: 走 resolvePathAsync(toRel(abs), user) (可先按现有 rootFor/canAccess 粗筛再精确校验), 结果为 null 或映射失败即丢弃; 对解析后的真实/映射路径再 stat 并校验类型 (文件或目录) 与 kind 过滤.
2. 根内 junction 指向受限子树 (对当前 user 不可见) 或指向根外的命中必须被丢弃; 同一真实目标若经不同根名/别名映射, rel 与 absPath 以解析后的配置根路径为准, 不泄露不可见根名或真实越界路径.
3. 正常命中 (配置根内普通文件/目录, 本机与远程用户) 行为不变: 排序 (rank/at/len/abs), kind 过滤, 目录/文件字段, 返回 { entries, scanned, ms }, 本地 user===null 仍给 absPath, 远程不给; 已删除条目 stat 失败仍跳过; entries 仍受 limit 限制.
4. 性能与限额: 边界校验对候选行做有界并发 (例如 mapLimit / 分批, 复用 ENTRY_CONCURRENCY 或自带常量, 不要无限 Promise.all 或逐条串行到很慢); 可在排序后只对候选做精确校验但需保证 entries 达到 limit 或候选耗尽时正确停止; 记录 scanned 口径 (保持为行数或与实际一致, 在 report 说明).
5. 测试 test/evboundary.mjs (新建, 自包含, 不进 quick 档; 通过 runall 登记 base:false, 非 groupOnly):
   - 用源码切片 + vm (参考 test/rootrealpath.mjs / test/q06routes.mjs / test/rootsconcurrency.mjs 的 sliceFn 方式) 加载真实 searchViaEverything, 注入桩: evAsk 返回构造的 entries (含正常文件, 根内 junction 指向受限子树, 根内 junction 指向根外, 不存在文件, 目录, 大小写/kinds); 桩 resolvePathAsync/canAccessReal 或使用真实临时目录 + 真实安全根配置模拟 (优先真实临时目录 + junction, 参考 test/pathperm.mjs 的搭建), 断言: 受限 junction 命中被丢弃且响应不含受限文件名/路径; 越界命中丢弃; 正常命中保留且字段/排序不变; limit 生效.
   - 也覆盖纯桩路径: resolvePathAsync 返回 null 的命中丢弃; 返回映射路径的命中保留; 确认每条命中都调用了 resolvePathAsync (或等价 realpath 校验), 不是仅 rootFor/canAccess.
   - 不依赖真实 Everything 服务 (用 evAsk 桩/替换), 不启动真实 8787, 不写真实 config/logs.
6. 运行 node --check server.js; node test/evboundary.mjs; node test/pathperm.mjs; node test/rootrealpath.mjs; node test/q06routes.mjs (只验证不修改; 若 T12 同时在改 q06routes 导致失败, 记录并复核是否相关); node test/runall.mjs --only=evboundary; npm run check:doc; npm test. 报告/测试 ASCII 标点.
检查命令: 同上.
证据要求: report.md 记改动摘要, 边界校验流程, 测试夹具与断言, 真实输出, 残余风险; 证据强度 [实测]/[读码]/[推断].
基线提交: 2854d8f (T11 完成; T12 执行中, server.js 写范围归本任务)
