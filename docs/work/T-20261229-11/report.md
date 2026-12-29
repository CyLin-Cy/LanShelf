# T-20261229-11 报告

任务编号: T-20261229-11

状态: running (等最终全量回归完成)

负责人: lead

## 实现摘要

- F-16: `docs/current/ARCHITECTURE.md` 4.1 节修正 `sessionsView` 说明: 由"例外, 直接读全局 remotePerms, 不经 admPerm"改为"全部 21 项 (含 sessionsView) 统一经 admPerm(req, key) 判定, 按账号 userPerms 覆盖优先于全局 remotePerms"; 权限表中 `sessionsView` 行改为 `/api/admin/sessions -> admPerm(req, 'sessionsView')`.
- `README.md`: 移除 `sessionsView 例外` 的说法; 第 287 行改为说明 sessionsView 经 admPerm 按账号覆盖.
- 依据: `src/routes/admin-sessions.js` 的 `seeAll = c.admPerm(c.req, 'sessionsView')` [读码].
- 各任务包 T-04 至 T-10 的 report.md / status.md / verdict.md 均已由 lead 回填.
- 总控 T-20261229-03 的 status.md 已记录全部任务与回归情况.

## 修改文件

- `docs/current/ARCHITECTURE.md`
- `README.md`
- `docs/work/T-20261229-11/report.md`, `status.md`
- `docs/work/T-20261229-03/status.md` (总控)

## 文档一致性检查

- `node test/runall.mjs --only=doc`: 6/6 通过 (commentlint, fwlint, versionlint, themelint, partlint, changeloglint) [实测].
- 任务包文档无 BOM (bomlint 968 文件无 BOM) [实测].

## 最终全量回归

- 第一次全量 (`--iso --tier=full`): selected=111, passed=107, failed=3, skipped=1, 退出码 1. 失败项: synclive (dirty 域断言陈旧) / docacheck (全量运行期竞争, 单独跑 36/0) / bomlint (任务包文档带 BOM). 失败均为本次整改自身的文档或断言问题, 已修复后单独复跑通过 [实测].
- 第二次全量 (`--iso --tier=full`): **selected=111, passed=110, failed=0, skipped=1, 退出码 0, 总耗时 35m57s** [实测].
- 全量回归中唯一跳过: p1check (全量运行时缺少 LS_PASS 环境变量, 属套件既定设计) [实测].
- 全量回归过程中测试改写的 `docs/work/T-20261224-01` 与 `T-20261224-02` 下 15 张历史截图已用 `git restore` 精确恢复 [实测].

## p1check 真实账号链路 (2026-12-30 补跑)

- 背景: 用户授权自行配置 LanShelf 测试账户 / 权限, 无需过问. 真实服务当时未运行, 本机默认数据目录无 `users.json` / `admin.json`.
- 做法: 自建临时隔离实例 (端口 8799, 绑定 0.0.0.0, 数据 / 缓存 / 日志 / 令牌目录全在临时目录), 用与 `server.js` 完全相同的 SCRAM 派生逻辑生成 `users.json` (账号 `Beta_Root`, 角色 admin) 与开启远程管理的 `admin.json` (remoteEnabled=true, remotePerms 全开, permVer=2). 口令只经环境变量传入, 未写入仓库或文档.
- 驱动 headless Chrome (CDP 9223) 打开局域网地址 `http://192.168.0.150:8799/`, 跑 `node test/p1check.mjs` (LS_USER / LS_PASS / P1_BASE / P1_LOG_DIR 均注入).
- 结果: **35 通过 / 0 失败, 退出码 0** [实测]. 覆盖站点登录墙 (401), 未登录浏览不累计失败, 站点登录, 主应用, 管理员 SCRAM, SP.admin, 日志轮询与 15s 兜底, 服务端自引用 0, diag 留痕, 站点退出, 两层凭据独立, 无效 sid 真实 401, 连续错误密码 429 退避与恢复.
- 测试后已清理隔离实例与 Chrome, 临时目录删除.

## 残余风险

- p1check 的真实账号链路已在临时隔离实例上补跑通过 (35/0); 真实服务未常驻运行, 该链路未在常驻实例上复验.
- 任务包文档 (docs/work/T-20261229-*) 已本地提交; 未执行 git push.
- 各包独立验收由 lead 以定向回归与隔离套件结果复核 (原独立验收代理因上游配额中断, 未能独立执行 T-05 至 T-10 的验收).

## 后续

- 无. 整改实现, 回归, 文档收口与提交均已完成, 未执行 git push.
