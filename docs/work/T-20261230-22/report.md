# T-20261230-22 (D-11 + D-12 + D-14 + D-16 + D-17) 实施报告

任务编号: T-20261230-22
实施者: lead
完成时间: 2026-12-30
基线提交: 9d7e3fe (T21 完成)

## 1. 改动摘要

- D-11 src/routes/list.js: 读取原始 requestedKind 后规范化为 `kind = requestedKind === 'image' || requestedKind === 'video' ? requestedKind : ''`; `mediaKind = kind || null`. body.kind, 缓存键 (listCacheKey 第三参), ETag 内容哈希均基于同一规范值; 非 image/video 的任意原始值一律按无过滤处理, 响应回显 kind:'' 而不是原始值.
- D-12 server.js: LIST_CACHE_TTL_MS 与 LIST_CACHE_MAX 改用 IIFE 解析: 空值或 `!Number.isFinite(n)` 回退默认 60000 / 200; TTL 仍 `Math.max(0, n)`; MAX 为 `Math.max(8, Math.floor(n))` (与既有默认语义一致).
- D-14 src/route-table.js allowed(): 遍历同路径全部条目合并 methods 并去重 (按首次出现顺序); 若某条 methods 含 '*' 返回 ['*']; 路径不存在仍返回 null. pathOf 不动, 仍返回该路径第一条条目 (用于 handler 分派/405 判定), 其语义不是方法列表.
- D-16 src/routes/roots.js:
  - set/name 分支: 改名值先 `c.normRelKey(name)` 归一, 在 updater 锁内检查 d.folders 中除自身 (idx !== i) 是否已有同名根; 有则 conflict() -> 409 CONCURRENT_MSG. 大小写与空白口径和 add 分支一致.
  - 在增删改字段之后, 顺序调整之前增加锁内最终校验: 遍历 d.folders 用 normRelKey 建集合, 发现重名 conflict().
- D-17 src/routes/users.js delete 分支: 捕获 permCleanupError (仍写 日志 清理账号权限失败:<msg>), 完成 c.reloadUsers(), c.authCache.clear(), c.dropUserSessions(name,'user-deleted'), c.log(已删除用户:<name>). 若清理失败则 `sendJson(res, 500, { error:'用户已删除, 但清理单独权限失败: ...; 请修复管理员配置后重新设置该账号权限', code:'perm-cleanup-failed' })`, 不再静默 200. 无失败保持 200 { users }.
- 测试:
  - test/q06routes.mjs: route-table 新增 D-14 两条 (合并去重 GET,HEAD,DELETE,POST; 不存在路径 null); users 清理失败用例由"只记日志"改为断言 500 + code + error + 清理完成; list 新增 D-11 两条 (bogus 规范为空/缓存键 mediaKind null; bogus 与 other 共享缓存键且内容 ETag 一致). 共 1063 通过 / 0 失败.
  - test/q08methods.mjs: 子进程 env 增加 LIST_CACHE_TTL_MS:'not-a-number', LIST_CACHE_MAX:'NaN'; 上限断言改为 listCacheEntries === 200 (D-12 回退默认), 116/0.
  - test/rootsconcurrency.mjs: 新增第 11 节 D-16 三条: 不同根并发改同名 -> 先 200 后 409; 409 文案; 内存与磁盘均无重名 (42/0).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check` server.js, src/routes/list.js, roots.js, users.js, src/route-table.js, 修改的测试 | exit 0 |
| `node test/q06routes.mjs` | 1063 通过 / 0 失败 |
| `node test/rootsconcurrency.mjs` | 42 通过 / 0 失败 |
| `node test/q08methods.mjs` | 116 通过 / 0 失败 (含 D-12 断言) |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 |
| `node test/admsec.mjs` | 287 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1083 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 |
| `npm test` (quick) | 10/10 通过 |

## 3. 残余风险

- D-11: 之前带 kind=bogus 等非规范 kind 的 HTTP 缓存/前置代理若按 URL 缓存, 回显变化仅影响响应 body 的 kind 字段 (由原始值变为 ''), 客户端过滤行为不变 (本就走无过滤路径).
- D-12: 非法 env 回退默认值且不抛错; 若部署方误写非数字值 (如 60s), 不会告警, 直接按默认 60000ms / 200 条生效. 可观测性只通过 /api/stats limits.
- D-14: 仅 allowed() 合并; server.js 全局 405 分支目前直接按路径/方法字面判断 Allow (未使用 allowed), 本次不改变那些分支行为.
- D-16: 重名冲突复用 409 并发文案 "共享文件夹清单正在被并发修改, 请重试", 用户改名撞已有根时看到提示后需自行改目标名; 未新增更细的 400 文案.
- D-17: 删号已落盘但清理失败回 500, 前端删除流程可能按失败处理显示 '写入 users.json 失败' 类通用文案 (若前端忽略 error 字段); 账号确实已删, 需重试或手动清理 userPerms. 未改前端.
- 未跑完整 --iso 全量门禁.

## 4. 证据强度

- [实测]: 上表全部命令输出; git diff 审阅.
- [读码]: list.js kind 规范化; server.js env 解析; src/route-table.js allowed 合并; roots.js 改名查重与最终校验; users.js delete 失败分支.
- [推断]: 残余风险中前端/部署侧表现.
