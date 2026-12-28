# T-20261228-05 状态

状态: done (独立复核复审 [PASS], 最终树完整回归已跑完并回填, 已本地提交)

负责人: lead

## 已完成

- 按甲方授权定案全部待确认项: 第 2 项文件角标全局只读可见, 任务状态条/取消与完成 toast 归发起客户端; 全部 bgToast 迁移到通用 toast.
- 新增 `src/play-owner.js` (`normClientId` / `ownerKey` / `owns`), 归属键为 JSON `[clientId, user]`, 无有效 cid 不产生 owner.
- `src/task-registry.js`: 完成事件改为按 owner 保存的 Map, 每归属最多 20 条, TTL 24h, 内存态; `playDone.forOwner` / `ack`; `playJobsSnapshot(filter)` 支持按 owner 过滤并返回范围内 queue/active 计数.
- `src/play-service.js`: 任务记录创建时写 owner; `playStatus` 返回 `owned`; token 带 owner 传入 `convertPlayable`; 提交成功后 `notePlayDone(..., owner)`.
- 路由: `play-status`/`play`/`play-cancel`/`play-jobs`/`play-done` 传递并校验 owner; `/api/play/done` 需 cid 且只返回本人事件, 支持 `ack=1&rel=`; `/api/play/jobs?cid=` 返回可见全局只读任务 (mine 标记) + 自己的 scoped 计数; 无 cid 时仅管理员返回全局快照, 非管理员返回空列表; `/api/play/cancel` 非 owner 非管理员 403.
- `src/routes/list.js`: 新增 `visiblePlayJobs`, `/api/list` 四条响应路径的 jobs 均按当前用户 `canAccess` 过滤.
- 前端: `playClientId()` (localStorage `fb-play-client-id`); 所有 play start/status/cancel/jobs/done/`/api/play` 请求携带 cid; `checkPlayDone()` 按 cid 拉取, 全部事件合并为一条 toast (超过 3 条只显示前 3 个名称加 "等"), 当前播放器打开同文件时静默 ack; `startRemux` ack; `spBgChipApply` 检测自己的任务消失后补查完成事件; `jobsByRel` 全局只读角标, `myJobsByRel` 自己任务控制条; 非 owner 不显示取消按钮.
- Toast: 删除 `bgToast` / `#toastBox` / `.out` 样式与相关 JS; 通用 `toast()` 增加可选 `onClick` 与 `.act` 样式; 6 处 bgToast 调用全部迁移; 完成/取消提示 5 秒, 其它沿用原毫秒参数.
- 更新 `public/parts.json`, `tools/dev/package.mjs`, `docs/current/ARCHITECTURE.md`.
- 桌面立案记录追加实施收口: `C:\Users\CyLin\Desktop\12.28\T-20261228-05 已转好完成提示toast移除独有收起动画-立案记录.md` 第 16 节.

## 独立复核首轮返工 (t0128-05-reviewer, [RETURN])

- R1 全新页面永不拉取 `/api/play/jobs`: `pollBgJobs`/`refreshJobsNow` 置 `bgPollOnce=true` 放行首次/显式拉取, 拉到任务后由非空 map 维持 1.5 秒轮询; 另修复 `spBgChipRender` 未同步总线 `lastSig` 导致轮询回到相同快照时跳过重画, 状态条停在旧 DOM 的问题.
- R2 `ack=1` 无 rel 会清空本人全部事件: `playDone.ack` 空 rel 返回 0 不删除; `/api/play/done` 对 `ack=1` 缺 rel 返回 400 且不调用 ack.
- N1 `checkPlayDone` 只取最后 3 条: 改为全部事件参与合并, 超过 3 条显示前 3 个名称加 " 等".
- N2 非 owner 切音轨误取消: `setConvertBar({canCancel:false})` 清空 `convertKind` 并隐藏按钮行; `showCurrent` 闭包新增 `remuxOwned`, `cancelThisRemux` 在非 owner 时只停本地轮询/收进度, 不发 cancel 请求, 不显示取消屏.
- N3 文档漂移: 同步 `/api/play/jobs` 无 cid 仅管理员返回全局, brief 允许文件清单加入 `src/routes/list.js` 与 `test/dpcheck.mjs`.
- N4 测试缺口: 补 ack 空 rel/其它 rel/TTL 过期 (taskregistry), ack 400/无 cid/jobs 管理员门控/canAccess/list 过滤 (q06routes), owned 标记与 scoped 计数 (transcodecheck), 4 条事件合并 (selftest), 全新页面全局角标 / A 重载后完成 toast / 非 owner 无取消按钮且切音轨不误取消 (selftest 新增两趟真实页面回归).

## 独立复核复审 (t0128-05-reviewer, verdict-r2.md)

- 结论: **[PASS]** (接受, 无阻断项). 原 `verdict.md` 保留, 复审结论写入 `docs/work/T-20261228-05/verdict-r2.md`.
- 复核者独立实测: taskregistry 134/0, q06routes 986/0, dpcheck 110/0, playservice 41/0; partlint 通过, commentlint 0 违规, fwlint 914 文件零全角, git diff --check exit 0, 10 个变更 JS `node --check` 全过.
- 非阻断附注 N-R2-1 (窄窗口): `remuxOwned` 初始 false, 发起者点 [使用]/[重新转封装] 后首个状态回包前立刻切音轨会走非 owner 本地分支, 旧任务不被取消. 已按建议在 `onUse` / `retryThisRemux` / `startForcedHevc` 乐观置 `remuxOwned = true`, 首个状态回包仍按 `d.owned === true` 校正; B 打开同片走 `applyPlan` 的 converting 分支保持初始 false. selftest owner 对照新增 "切音轨会发 cancel" 断言.
- 非阻断附注 N-R2-2: 已回填完整回归结果 (见下).

## 已运行验证 (最终树)

- `node test/taskregistry.mjs`: 134 通过 / 0 失败
- `node test/q06routes.mjs`: 986 通过 / 0 失败
- `node test/transcodecheck.mjs`: 140 通过 / 0 失败
- `node test/playcancel.mjs`: 20 通过 / 0 失败
- `node test/playservice.mjs`: 41 通过 / 0 失败
- `node test/selftest.js`: 295 PASS / 0 FAIL (含 N-R2-1 修复后的 owner 切音轨发 cancel 对照断言)
- `node test/playmodes.mjs`: 334 passed / 0 failed
- `node test/playdecode.mjs`: 35 passed / 0 failed
- `node test/mobilecheck.mjs`: 48 通过 / 0 失败
- `node test/dpcheck.mjs`: 110/0; `partlint` 通过; `commentlint` 0 违规; `fwlint` / `bomlint` 通过; `git diff --check` 通过
- 最终树完整回归 (含 N-R2-1 修复): `node test/runall.mjs` 93 个套件 92 通过 / 1 失败, 总耗时 30m21s; 日志 `%TEMP%\lanshelf-T-20261228-05-full3.log`, 汇总 JSON `%TEMP%\lanshelf-check\check-2026-12-28T11-47-54.json`.
  - 唯一失败 `q05taskstate` (11/5): 首条 "实例启动" 失败, 原因是该测试硬编码端口 8903, 而 8903 正被另一任务 T-20261228-03 的样板服务 `docs/work/T-20261228-03/sample/serve.mjs` (PID 15532, 14:39 启动, `status.md` 注明应甲方要求保持运行) 占用, 测试实际连到了旧服务 (prevMove 返回 405).
  - 用临时副本 (只改端口 8903 -> 8913 与 ROOT 常量, 不改仓库文件, 跑完删除) 单独运行 `q05taskstate`: 16 通过 / 0 失败. 结论: 该失败为环境端口冲突, 与本任务改动无关 [实测].

## 收尾

- 桌面立案记录已追加第 16 节 (实施收口), 第 16.1 节 (复核与返工收口) 与第 16.2 节 (提交记录); 2026-12-28 已归档到 `docs/archive/2026-12-28-toast-owner/` (含 README 与 manifest 哈希清单), 桌面 12.28 原目录已删除.
- 已按甲方指示本地提交 (commit), 未 push.
- 遗留环境事项 (非本任务缺陷): `test/q05taskstate.mjs` 硬编码端口 8903, 与 T-20261228-03 应甲方要求保持运行的样板服务冲突; 该测试换空闲端口后 16/0 通过. 是否把测试端口改为可配置留待另立任务.
- 本任务未改动 `docs/decisions/README.md`, `docs/decisions/D-20261228-01-via-fullscreen-compatibility.md`, `docs/work/T-20261228-03/`, `docs/work/T-20261228-04/` 等无关未提交项.
