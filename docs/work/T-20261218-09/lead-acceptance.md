# T-20261218-09 Q-08 独立验收条件处置 (lead, 2026-12-18 10:20 +08:00)

独立验收见 `verdict.md` (verifier-q08): 有条件通过. lead 对两项条件书面处置如下, 据此关闭 C-27/C-36 的整改状态 (独立验收结论原文保留, 不改写).

## 条件 1: 显式审计 best-effort 范围

接受以下显式/细粒度审计路径保持 best-effort (不因审计 append 失败改变操作响应):
- `/api/admin/challenge`, `/api/admin/login`, `/api/admin/logout`, `DELETE /api/admin/session` 等会话生命周期动作;
- `auditToolPath` 覆盖的 `sharp.path` / `ffmpeg.path` 路径动作.

理由与契约:
- 这些动作本身确实成功时, 审计写失败会累计 `writeFails/lastError/lastFailAt`, 记录进入有界重试队列, `/api/stats`, `/api/admin/audit` 与前端 `#spAuditHealth` 可见; 恢复后落盘的是操作真实结果, 不是假成功.
- 主要配置写入口已严格化: 已认证普通 API POST/DELETE 经 `sendJson` 严格审计, `/api/admin/config` 保存后审计与 `DELETE /api/admin/audit` 留痕使用 `adminAuditStrict`; 审计不可写时返回 500 `audit-failed` 且不把成功记录入队, 改记 `ok:false, reason:audit-failed` 失败审计.
- 后续可选改进 (不阻塞 Q-08): 将 `auditToolPath` 与会话生命周期显式审计改为严格模式并同步响应文案.

## 条件 2: GET 副作用范围

接受 Q-08 的收口范围为计划明确列出的两个端点:
- `GET/HEAD /api/thumbcache`: 不写配置, 不清旧位置登记, 不发广播; 仅报告 `prevEmpty`.
- `GET/HEAD /api/play/status`: 不登记任务, 不启动转封装, 不写缓存, 忽略 retry 的清理/重开效果; 只有 `POST /api/play/start` 启动.
- 缓存命中时的 `touchPlayCache` 更新缓存文件 mtime 属于访问时间维护, 不产生新文件/任务/配置; `/api/play` GET 的懒转封装是媒体流端点既有设计, 不在 Q-08 两个端点范围内. 后续如需全站 GET 零写口径, 另立任务设计 (流 token/显式 POST 获取媒体).

## 补充改进

- 审计截断失败 (非 ENOENT) 现在同时累计 `writeFails/lastError/lastFailAt`, 使 `/api/stats`, 审计接口与前端告警条可见; `q08reliability` 复跑 29/0.
- 清理了异常段, `auditToolPath` 与 `playStatus` 的过时注释 (默认单次致命, 严格审计替代 finish 钩子, GET status 只读).

## 结论

lead 接受独立验收的有条件通过结论并确认上述范围. Q-08 整改项视为完成; 后续全量隔离回归仍应覆盖当前工作区的严格审计与并行任务改动.
