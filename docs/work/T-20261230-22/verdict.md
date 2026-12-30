# T-20261230-22 (D-11 + D-12 + D-14 + D-16 + D-17) 验收结论

任务编号: T-20261230-22
验收者: lead
验收日期: 2026-12-30
基线提交: 9d7e3fe

[PASS] 接受

## 复核依据

- [读码] list.js: kind 规范为 image/video 或 '', mediaKind = kind || null, body/缓存键/ETag 同源; 非规范 kind 不再原样回显.
- [读码] server.js: LIST_CACHE_TTL_MS / LIST_CACHE_MAX 对空值与非有限值回退 60000 / 200, MAX 夹到 >= 8 整数.
- [读码] route-table.js allowed(): 合并同路径全部条目 methods 去重, '*' 原样, 不存在路径 null; pathOf 语义不变.
- [读码] roots.js: 改名在锁内查重 (排除自身, normRelKey 大小写口径), 冲突 409; 增删改后锁内最终校验全表无重名.
- [读码] users.js: delete 清理 userPerms 失败完成 reload/authCache/dropUserSessions 与日志后回 500 perm-cleanup-failed; 成功仍 200.
- [实测] q06routes 1063/0, rootsconcurrency 42/0, q08methods 116/0 (含 D-12 断言), admcheck 67/0, admsec 287/0, fwlint 零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- D-17 回 500 时账号已删, 前端若按通用失败处理需人工清理权限; 未改前端.
- D-16 冲突沿用 409 并发文案.
- 未跑完整 --iso 全量门禁.
