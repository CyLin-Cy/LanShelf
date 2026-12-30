# T-20261230-29 (A-11 + 全量文档同步) 实施报告

任务编号: T-20261230-29
实施者: lead
完成时间: 2026-12-30
基线提交: 4827f81 (T24 完成)

## 1. 改动摘要

- A-11 server.js 注释 (仅注释, 无逻辑改动):
  - 文件头说明: checkAuth 回环免密需回环 Host + 同源或托盘令牌; 其它来源未配账号返回 403 noaccount.
  - ADMIN_PERM_DEFAULTS 注释: 项数 19/默认关 13 -> 21/默认关 15 (实测源码 21 项, false 15 项).
  - checkAuth 文档块: 本机免密条件改为回环 TCP + 回环 Host + 同源或有效托盘令牌 (Q-01); 无用户返回 noaccount 403.
  - requireAdmin 上方历史注释: 不再称 users/roots/browse 只认本机; 改为 /api/browse 走 requireLocalPage || admPerm('browse'), /api/users 与 /api/roots 走 requireAdmin + 各自分项权限.
  - admPerm 文档: 当前 19 项 -> 21 项.
  - handle 内 checkAuth 注释: 删除"没有配置任何用户时 checkAuth 直接放行", 改为返回 noaccount 403, 仅本机可信来源免密.
  - handle 内 browse 段注释: 修正 users/roots "也只认本机" 的旧说法.
- src/routes/browse.js 注释: "接口本身只认本机(requireLocalPage)" 改为 "要求 requireLocalPage 或 admPerm('browse') (远程管理员仅在显式开放 browse 权限时可读)".
- src/routes/admin-session.js 头部注释: 改为准确描述 sid > others > user 的优先级与语义 (sid 远程需 kickOthers 除非本人; others 本地全清, 远程按 own name 或 kickBatch; user 远程缺省踢自己, 本地必须给名字).
- docs/current/ARCHITECTURE.md: 末尾追加 "T-20261230 整改批次当前行为 (T01-T29 落码摘要)" 一节, 按 认证与权限 / 路由与配置 / 搜索索引 / 列表与缓存 / 播放与媒体 / 宿主与前端 六组列出本批次已落地行为 (含 A-05/A-07..A-14/D-09..D-23/M-12..M-19/H-03..H-12), 并注明残余 T17/T27 未落码与未跑完整 --iso.
- docs/current/CONFLICTS.md: 末尾追加 "T-20261230 整改批次记录" 一节, 记录已关闭条目范围, 未完成 T17/T27, 已知取舍 (退避表满降级校验成本/时限重置续期/SYS_DIR_NAMES 两处镜像/thumbcache 路径字段/listRecursive 权限 rel 口径) 与门禁说明.

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check server.js / src/routes/browse.js / src/routes/admin-session.js` | exit 0 |
| `node test/fwlint.mjs` | 1096 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 (含 commentlint) |
| `npm test` (quick) | 10/10 通过 |

## 3. 残余风险

- 本次仅改注释与当前文档; 未改运行时逻辑. 完整 --iso 全量门禁未跑.
- T17 (F-03/F-04/F-05) 与 T27 (F-09..F-12) 前端任务尚未落码, ARCHITECTURE/CONFLICTS 已如实注明为残余; 完成后需再补一次文档同步.
- README/CHANGELOG 中仍保留历史版本段落, 未改写 (属历史资料).

## 4. 证据强度

- [实测]: 上表命令输出; git diff 审阅仅注释与文档改动.
- [读码]: server.js 相关注释块; browse.js/admin-session.js 头部; ARCHITECTURE.md/CONFLICTS.md 追加内容.
- [推断]: 无 (本次无行为变更).
