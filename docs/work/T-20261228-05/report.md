# T-20261228-05 报告: 任务归属定向完成提示与统一 toast

## 1. 背景

甲方反馈两个问题:

1. A 机发起转封装/转码后退出 LanShelf 网页, 任务完成后 B 机主页也会出现 `xxx 已转好` toast; 完成提示应只提醒发起任务的 A 机, 不提醒 B 机.
2. 同时完成多个视频后重新打开网页, 多个 `"已转好"` toast 重叠; `"已取消这个后台转封装/转码"` toast 同样使用独立 `bgToast` 体系. 要求统一改用现有通用 `toast()`, 减少碎片化.

甲方随后将计划指挥权与控制权交给 lead, 并同意: 浏览器配置文件级归属, 绑定当前登录用户, 服务重启不持久化待提示, 自动播放接管不叠加 toast.

## 2. 任务归属设计

- 前端 `playClientId()` 生成/读取 `localStorage['fb-play-client-id']` (16-64 位十六进制随机串), 每次 play 请求携带 `cid`.
- 服务端 `src/play-owner.js` 校验 cid, 归属键为 `JSON.stringify([cid, user])`; 本机免密 user 为空串, LAN 用户为账号名.
- 任务记录 (`playJobs` rec) 只在首次创建时写入 owner; 后续其它客户端查询/加入同一任务不覆盖.
- `/api/play/status` 响应增加 `owned` 布尔; 播放器 `showPhase('converting')` 仅在 `owned === true` 时显示取消按钮.
- `/api/play/cancel`: 查找到任务记录且请求者不是 owner 时, 仅允许 `requireAdmin` 成功且 `admPerm(req, 'play')` 为真的管理员 (设置页) 取消; 否则 403 `这条任务由其它客户端发起, 只能由发起客户端或管理员取消`.
- `/api/play/jobs?cid=`:
  - `jobs` 为按当前用户 `canAccess` 过滤后的全局只读进行中任务, 每项加 `mine: boolean` (不暴露 owner).
  - 顶层 `queue/active/max` 为当前归属范围的计数.
  - 无 cid: 仅管理员 (`requireAdmin` 通过) 返回全局快照供设置页使用; 非管理员返回空列表.
- 前端 `spBgChipPick` 保持不变; `spBgChipApply` 把 `jobs` 填入 `jobsByRel` (文件角标, 全局只读), 把 `mine !== false` 的项填入 `myJobsByRel` (右下角状态条/取消, 仅自己); `bgNow`/`renderBgChip` 只读 `myJobsByRel`.
- `spBgChipApply` 检测到自己原有任务从 map 中消失时调用 `checkPlayDone()`, A 机停留主页也能在任务完成后收到提示; 当前播放器打开同文件或 `startRemux` 时静默 ack.

## 3. 完成事件队列

- `notePlayDone(abs, tier, stage, size, owner)`: 仅带 owner 的任务产生事件; 无 owner 不广播.
- 事件按 owner 存入内存 Map; 每 owner 最多 20 条; TTL 24h; 服务重启清空.
- `/api/play/done?since=<ms>&cid=<cid>` 只返回该 owner 的事件; 无 cid/无效 cid 返回空数组.
- `/api/play/done?ack=1&rel=<rel>&cid=<cid>` 清除该 owner 指定 rel 的待补播事件, 返回 `{ok, removed, now}`.
- 前端 `checkPlayDone()` 发送 cid; 对返回的全部待补播事件:
  - 若当前播放器打开的是同一 rel, 静默 ack 且不显示.
  - 1 条: `toast(name + ' 已转好', 5000, {onClick: () => openRel(rel)})`.
  - 多条: 合并为单条 `N 个视频已转好: 名称1, 名称2, ...` (超过 3 条只显示前 3 个名称加 ` 等`, 不产生多节点重叠).
  - 写回 `fb-play-done-seen = d.now` 防重复.

## 4. Toast 统一

- 删除 `bgToast()` 函数, `#toastBox` CSS 规则与 `.out` 退场动画; 删除 `--chipH` 计算.
- 通用 `toast(msg, ms, opt)` 仍是唯一 `#toast` 单节点: 重复调用覆盖文本并重置定时器; 新增可选 `opt.onClick`, 增加 `.toast.act{cursor:pointer}` 与 hover 边框; 到时直接 `hidden=true`, 无退场动画.
- 原 6 处 `bgToast` 调用全部迁移: 完成提示, 取消后台任务提示, 看不到文件提示, 两条没拿到信息提示, 切音轨说明.
- 完成提示/取消提示传入 5000ms; 其它调用沿用原 2500/4000ms.

## 5. 测试改动

- `test/taskregistry.mjs`: 适配 `notePlayDone(..., owner)`, 增加 owner 隔离, forOwner since, ack (含空 rel 返回 0 且不删除, 只清指定 rel), 24h TTL 过期与 owner 过滤快照断言.
- `test/q06routes.mjs`: `/api/play/done` 改用 facade + cid; 增加无 cid 返回空, ack 缺 rel 返回 400 且不调用 ack, ack 无 cid removed=0, 归属键带登录用户, cancel owner/管理员权限测试, play/status owner 传递测试; `/api/play/jobs` 增加无 cid 非管理员空列表/管理员全局快照, 带 cid 的 mine 标记与 scoped 计数, 无效 cid, canAccess 过滤; `/api/list` 增加四条路径 jobs 按 canAccess 过滤断言.
- `test/transcodecheck.mjs`: start/status/done 带 cid; 增加 B cid 取不到完成事件, ack 清除并不可再查, owned true/false, jobs mine 标记与 scoped 计数断言.
- `test/selftest.js`: bgToast/#toastBox 选择器改为通用 toast; 桩 status 返回 `owned` 可切换 (默认 true); 增加 4 条完成事件合并为单条 toast 且只显示前 3 个名称加 "等" 与无 #toastBox 断言; 新增真实页面回归: 全新页面显示别人任务的只读角标但无自己状态条, A 重载后任务完成补一条 toast, 非发起客户端无取消按钮且切音轨不发 cancel/不弹 "已取消"/不落取消屏, 发起客户端仍显示 "取消转封装".
- `test/playmodes.mjs`: toastBox 计数改为检查 `#toast.hidden`.
- `test/dpcheck.mjs`: 结构-18b 改为断言 `visiblePlayJobs(c, user)` 追加点 4 处.

## 5b. 独立复核首轮返工

- 复核结论 [RETURN], 阻断项 R1 (全新页面被本地 map 门控挡住, 永不拉取 `/api/play/jobs`) 与 R2 (`ack=1` 无 rel 清空本人全部事件), 附注 N1-N4.
- R1: `pollBgJobs`/`refreshJobsNow` 置 `bgPollOnce=true` 放行首次/显式拉取, 拉到任务后由非空 map 维持 1.5 秒轮询; 另修复 `spBgChipRender` 在每次实际渲染后同步总线 `lastSig`, 避免直接注入任务后轮询回到相同空快照时跳过重画导致状态条不收起.
- R2: `playDone.ack(owner, '')` 返回 0 不删除; `/api/play/done?ack=1` 缺 rel 返回 400 且不调用 ack.
- N1: `checkPlayDone` 使用全部事件参与合并, 超过 3 条只显示前 3 个名称加 " 等".
- N2: `setConvertBar({canCancel:false})` 清空 `convertKind` 并隐藏按钮行; `showCurrent` 闭包新增 `remuxOwned`; 非 owner 的 `cancelThisRemux` 只停本地轮询并收进度, 不发 cancel 请求, 不显示取消屏.
- N3: 同步 `/api/play/jobs` 无 cid 仅管理员返回全局快照的文档, brief 允许文件清单补 `src/routes/list.js` 与 `test/dpcheck.mjs`.
- N4: 补齐 TTL, ack 边界, jobs 管理员门控与 canAccess 过滤, list canAccess 过滤, 4 条事件合并, 以及 R1/N2 的真实页面回归断言.

## 5c. 独立复核复审

- 复核者 `t0128-05-reviewer` 复审结论 **[PASS]** (无阻断项), 写入 `docs/work/T-20261228-05/verdict-r2.md`; 首轮 `verdict.md` 保留不动.
- 复核者独立实测: taskregistry 134/0, q06routes 986/0, dpcheck 110/0, playservice 41/0; partlint 通过, commentlint 0 违规, fwlint 914 文件零全角, git diff --check exit 0, 10 个变更 JS `node --check` 全过.
- 非阻断附注 N-R2-1 (窄窗口) 已修复: `onUse` / `retryThisRemux` / `startForcedHevc` 在明确由本页发起任务时乐观置 `remuxOwned = true`, 首个状态回包仍按 `d.owned === true` 校正; B 打开同片走 `applyPlan` 的 converting 分支保持初始 false. selftest owner 对照新增 "切音轨会发 cancel" 断言.

## 6. 验证结果

见 `status.md` 已运行验证清单; 最终树相关套件全部通过: taskregistry 134/0, q06routes 986/0, transcodecheck 140/0, playcancel 20/0, playservice 41/0, selftest 295/0, playmodes 334/0, playdecode 35/0, mobilecheck 48/0, dpcheck 110/0 与静态门禁; 独立复核复审 [PASS].

最终树完整回归 `node test/runall.mjs`: 93 个套件 92 通过 / 1 失败, 总耗时 30m21s, 日志 `%TEMP%\lanshelf-T-20261228-05-full3.log`, 汇总 JSON `%TEMP%\lanshelf-check\check-2026-12-28T11-47-54.json`. 唯一失败 `q05taskstate` (11 通过 / 5 失败) 的首条断言为 "实例启动": 该测试硬编码端口 8903, 而 8903 被另一任务 T-20261228-03 的样板服务 `docs/work/T-20261228-03/sample/serve.mjs` (PID 15532, 该任务 status.md 注明应甲方要求保持运行) 占用, 测试实际连到旧服务 (prevMove 返回 405), 后续 4 条为连锁失败. 用临时副本 (仅改端口 8903 -> 8913 与 ROOT 常量, 不改仓库文件, 跑完删除) 单独运行 `q05taskstate`: 16 通过 / 0 失败. 该失败为环境端口冲突, 与本任务改动无关 [实测].
