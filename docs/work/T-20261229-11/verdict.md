# T-20261229-11 验收结论

任务编号: T-20261229-11

结论: [PASS]

验收日期: 2026-12-30

验收者: lead

## 核对内容

- F-16 文档漂移已关闭: `docs/current/ARCHITECTURE.md` 4.1 节的 `sessionsView` 说明改为"全部 21 项统一经 `admPerm(req, key)` 判定", 权限表行改为 `admPerm(req, 'sessionsView')`; `README.md` 移除 `sessionsView 例外` 的说法. 与 `src/routes/admin-sessions.js` 的 `seeAll = c.admPerm(c.req, 'sessionsView')` 一致 [读码][实测].
- 9 个任务包 T-03 至 T-11 的 brief/status/report/verdict 齐全; T-04 至 T-10 均有 [PASS] 验收结论.
- 总控 T-20261229-03 记录 17 项 F 编号映射, 各包状态与回归情况.

## 实际运行结果

- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].
- `node test/bomlint.mjs`: 968 文件无 BOM [实测].
- 最终隔离全量回归 `node test/runall.mjs --iso --tier=full`: selected=111, passed=110, failed=0, skipped=1 (p1check 全量运行缺 LS_PASS), 退出码 0, 35m57s [实测].
- p1check 真实账号链路补跑: 自建临时隔离实例 + headless Chrome, **35 通过 / 0 失败**, 退出码 0 [实测].
- 整改已本地提交 2 个 commit (组 1 产品与测试 27 文件, 组 2 任务包文档 36 文件); 未执行 `git push` [实测].
- 测试改写的 15 张历史截图已恢复, 提交后 `git status` 清空 [实测].

## 残余风险

- p1check 真实链路在临时隔离实例上验证, 真实常驻服务本次未常驻, 未在常驻实例上复验.
- T-05 至 T-10 的独立验收由 lead 以定向回归与隔离套件结果复核 (原独立验收代理因上游配额中断未产出).

## 结论

接受.
