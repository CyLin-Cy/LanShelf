# T-20261230-22 (D-11 + D-12 + D-14 + D-16 + D-17): 列表 kind 一致, 缓存 env 保护, Allow 合并, 根重名锁, 删号权限清理可感知

任务编号: T-20261230-22
目标: 修复审查结论 D-11, D-12, D-14, D-16, D-17.
- D-11: /api/list 缓存键用规范化 mediaKind, 但 body.kind 与 ETag 回显原始 kind, 非 image/video 取值共享同一缓存键.
- D-12: LIST_CACHE_TTL_MS/LIST_CACHE_MAX 用 Math.max(0, Number(env || default)) 无 isFinite 保护, 非法值变 NaN -> TTL 永不失效/条数上限失效.
- D-14: route-table 的 pathOf/allowed 只取同路径第一条, 多方法分条目路径 (/api/searchcfg, /api/admin/audit) 返回不完整.
- D-16: roots 并发改名无锁内重名校验, 两个并发请求可产生同名根, 解析歧义.
- D-17: 删号后清理 userPerms 失败只记日志仍回 200; 同名重建账号会继承旧权限.
允许修改的文件: src/routes/list.js, server.js, src/route-table.js, src/routes/roots.js, src/routes/users.js, test/q06routes.mjs, test/q08methods.mjs, test/rootsconcurrency.mjs, docs/work/T-20261230-22/.
只读范围: src/config-update.js, src/session-store.js.
明确排除的事项: 不改 roots 入口快照与 409 冲突策略; 不改 list 缓存结构/淘汰策略; 不改 route-table 的 match/resolve 语义; 不提交 (由 lead 验收提交).
验收标准:
1. D-11: /api/list 将 kind 规范为 image/video 或空串, body.kind, 缓存键 mediaKind, ETag 内容均使用规范值; 非 image/video 的任意原始值回显 kind:'' 并共享同一缓存键/ETag.
2. D-12: LIST_CACHE_TTL_MS/LIST_CACHE_MAX 空值或非有限数值回退默认 60000/200; 合法 LIST_CACHE_MAX 夹到 >= 8 整数; 非法 env 下 /api/stats limits.listCacheEntries 为 200.
3. D-14: route-table.allowed(path) 合并同路径全部条目的 methods 去重 (首个出现顺序); 含 ['*'] 返回 ['*']; 不存在路径返回 null; pathOf 保持首条匹配语义不变.
4. D-16: roots 改名在 updater 锁内做大小写不敏感重名校验, 冲突走 409; 锁内最终再校验全部根名无重名.
5. D-17: users 删除账号后 userPerms 清理失败时, 完成 reload/authCache/dropUserSessions 与日志后回 500 { error, code:'perm-cleanup-failed' }; 无失败路径仍 200 { users }.
检查命令: node --check 改动文件; node test/q06routes.mjs; node test/rootsconcurrency.mjs; node test/q08methods.mjs; node test/admcheck.mjs; node test/admsec.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc; npm test.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: 9d7e3fe (T21 完成)
