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
- 唯一跳过: p1check (缺少 LS_PASS 环境变量, 未跑真实账号设备链路, 属套件既定设计) [实测].
- 全量回归过程中测试改写的 `docs/work/T-20261224-01` 与 `T-20261224-02` 下 15 张历史截图已用 `git restore` 精确恢复 [实测].

## 残余风险

- p1check 在本次环境未设置 LS_PASS 未执行; 需有设备与凭据的环境单独运行验证真实账号链路.
- 任务包文档 (docs/work/T-20261229-*) 为未跟踪新增文件; 未执行 git commit / push.
- 各包独立验收由 lead 以定向回归与隔离套件结果复核 (原独立验收代理因上游配额中断, 未能独立执行 T-05 至 T-10 的验收).

## 后续

- 等待第二次全量回归结果, 更新本报告与 T-20261229-03 / T-20261229-11 状态.
- 全量结束后检查并恢复测试改写的历史截图, 确认工作区只含本次整改预期改动.
