# T-20261228-05 独立复核复审结论 (R2)

复核时间: 2026-12-28 19:46 +08:00

复核角色: 独立复核者 t0128-05-reviewer

复核对象: 首轮 `verdict.md` 的 R1/R2/N1-N4 返工, 当前工作区未提交改动. 原 `verdict.md` 保留不动.

结论: **[PASS]** (接受; 无阻断项, 下列附注为非阻断残余风险与收口事项)

## 一. 首轮返工项核对

### R1 全新页面不拉取 `/api/play/jobs` [已修复]

- `public/index.html:5044` 新增 `bgPollOnce`; `:5164-5175` 的 `pollBgJobs()` 与 `refreshJobsNow()` 在调用 `spSyncKick`/`spSyncRestart` 前置真并在 finally 复位; `:12265` bgchip gate 改为 `bgPollOnce || jobsByRel.size > 0 || myJobsByRel.size > 0 || Date.now() < jobsExpectUntil`.
- `spSyncRun` (`:11475`) 的 gate 在 `bgPollOnce` 为真时放行, 且 gate 检查在同步阶段完成, 因此启动 (`:25375-25376`), `load()` (`:2893`), `visibilitychange` (`:5606-5607`) 与显式刷新都会真实发出一次 `/api/play/jobs?cid=` 请求. 返回非空任务后由 `jobsByRel`/`myJobsByRel` 非空维持 1.5s 轮询; 返回空且无 expect 窗口时不再轮询, 保持空闲无额外定时器.
- `:11998-12006` `spBgChipRender` 在每次实际渲染后把 `SyncBus.specs.bgchip.lastSig` 同步为当前 `sig()`; 直接调用 `syncJobs` 注入任务后, 下一次轮询回到相同空快照时签名不同会触发重画, 状态条能收起, 不会停在旧 DOM.
- `test/selftest.js` 新增 `ownedRun` 真实页面回归: 全新页面 (无本地任务) 仍拉到别人任务, `jobs=1`/`mine=0`/无 `#bgChip`/文件角标存在; 同一 clientId 重载后认领自己任务 (`mine=1`/状态条可见); 任务从 jobs 消失且完成事件可查时补出完成 toast 且 `#toast` 单节点. 与首轮 R1 要求一致.

### R2 `ack=1` 无 rel 清空本人全部事件 [已修复]

- `src/task-registry.js:425-434` `playDone.ack(owner, rel)` 新增 `if (typeof rel !== 'string' || !rel) return 0;`, 空 rel 不再删除任何事件; 仅按 `e.rel !== rel` 过滤指定 rel.
- `src/routes/play-done.js:20-28` 对 `ack=1` 且缺 rel 的请求直接返回 400 `缺少要确认的文件`, 不调用 `playDone.ack`; 带 rel 时才清除并返回 `removed`.
- `test/taskregistry.mjs` 覆盖空 rel 返回 0 且 20 条事件保留, 只清指定 rel 且其它事件保留; `test/q06routes.mjs` 覆盖 `ack=1` 缺 rel 返回 400 且 facade 未调用, 带 rel 只清指定 rel, 无 cid `removed=0`, 归属键带登录用户. 与首轮 R2 要求一致.

### N1 完成事件只取最后 3 条 [已修复]

- `public/index.html:5258-5268` 改为 `allEvs = d.events || []` 全部参与合并; 当前播放器打开同 rel 的事件仍逐个静默 ack 并剔除; 1 条时保留点击打开; 多条时显示 `N 个视频已转好: ` 加前 3 个名称, 超过 3 条追加 ` 等`.
- `test/selftest.js` 新增 4 条事件用例, 断言只产生一条 `#toast`, 文本含 `4 个视频已转好` 与 `等`, 且不存在 `#toastBox`.

### N2 非 owner 切音轨误取消 [已修复]

- `public/index.html:4853-4863` `setConvertBar` 在 `state.canCancel === false` 时先清空 `convertKind` 并隐藏按钮行后返回, 不再留下取消文案状态.
- `:6610` 新增 `remuxOwned`; `:7082-7083` 在 converting 状态按 `d.owned === true` 更新并仅对 owner 显示取消按钮.
- `:6616-6626` `cancelThisRemux` 在 `!remuxOwned` 时只置 `remuxCancelled`, 停轮询, 收按钮行/进度/提示后返回, 不发 `/api/play/cancel`, 不写取消屏; 仅 owner 路径在 `:6627-6651` 发取消请求.
- `switchAudio` 的 "已取消这次的..." toast 仍由 `if (convertKind)` 守卫 (`:8183-8185`), 非 owner 时 `convertKind` 为空不会误弹.
- `test/selftest.js` 新增非 owner 真实页面回归: `owned:false` 时不显示取消按钮, `convertKind` 为空, 进度可见; 切音轨后无 `/api/play/cancel` 请求, 无 "已取消" toast, 无取消屏, 音轨切换照常; 另设 `owned:true` 对照, 仍显示 "取消转封装" 按钮.

### N3 文档漂移 [已修复]

- `docs/work/T-20261228-05/brief.md:25,29` 允许文件清单已补 `src/routes/list.js` 与 `test/dpcheck.mjs`.
- `docs/work/T-20261228-05/report.md:22` 与 `docs/current/ARCHITECTURE.md:233` 已改为无 cid 仅管理员返回全局快照, 非管理员返回空列表; `report.md:47-62` 与 `status.md:20-41` 已记录返工与测试.
- `src/routes/list.js:19-24` 的 `visiblePlayJobs` 对四条响应路径按 `canAccess` 过滤 jobs, `test/dpcheck.mjs` 结构断言同步为 4 处 `visiblePlayJobs(c, user)`.

### N4 测试覆盖 [已补齐]

- `test/taskregistry.mjs`: 新增 ack 空 rel, ack 只清指定 rel, 24h TTL 实际过期 (临时替换 `Date.now` 后验证 `forOwner`/`filter` 清空且恢复时间不复活), 按 owner 过滤快照.
- `test/q06routes.mjs`: 新增 `/api/play/jobs` 无 cid 非管理员空列表/管理员全局快照, 带 cid 的 `mine` 标记与 scoped 计数, 同 cid 不同登录用户不归属, 无效 cid 只读可见, `canAccess` 过滤; `/api/list` 虚拟根/缓存命中/未命中 jobs 过滤; `/api/play/done` ack 边界; `play/status` 归属键.
- `test/transcodecheck.mjs`: 真实服务下覆盖 B cid 取不到完成事件, ack 清除且不可再查, `owned:true/false`, `mine:true/false` 与 scoped 计数.
- `test/selftest.js`: 覆盖 4 条事件合并, 全新页面别人任务只读角标且无自己状态条, A 重载后任务完成 toast, 非 owner 无取消按钮且切音轨不误取消, owner 对照仍显示取消按钮.

## 二. 独立复核实测证据

- `node test/taskregistry.mjs`: 134 通过 / 0 失败 [实测]
- `node test/q06routes.mjs`: 986 通过 / 0 失败 [实测]
- `node test/dpcheck.mjs`: 110 通过 / 0 失败 [实测]
- `node test/playservice.mjs`: 41 通过 / 0 失败 [实测]
- `node test/partlint.mjs`: 3 项通过 / 0 违规 [实测]
- `node test/commentlint.mjs`: 扫描 179 个文件, 违规 0 处 [实测]
- `node test/fwlint.mjs`: 914 文件, 零全角 [实测]
- `git diff --check`: 退出码 0 [实测]
- 变更的 10 个 JS 文件 (`server.js`, `src/play-owner.js`, `src/play-service.js`, `src/task-registry.js`, 6 个 play/list 路由) `node --check` 全部通过 [实测]
- 产品代码中 `bgToast`/`#toastBox`/`.out`/`--chipH` 已无残留 (仅注释与日志文件名中出现相关字样) [读码/实测 grep]

## 三. 非阻断附注

- N-R2-1 [低, 残余竞态] `remuxOwned` 初始为 `false` (`public/index.html:6610`), 只在收到 converting 状态响应时按 `d.owned` 更新 (`:7082`). 发起客户端点击 [使用] (或 [重新转封装]) 后, 若在首个 `/api/play/start` 响应返回前立刻切音轨, `switchAudio` -> `cancelRemux` 会走 `!remuxOwned` 的非 owner 分支 (`:6618-6626`), 只停本地轮询, 不取消服务端旧任务; 新音轨可能另起任务, 旧任务完成后仍会给发起者补一条完成提示. 这是 N2 修复引入的窄窗口回归, 不影响 "B 不能取消 A 任务" 与其余验收路径. 建议在明确由本页发起任务的入口 (`onUse`/`retryThisRemux`/`startForcedHevc`) 乐观置 `remuxOwned = true`, 收到响应后再以 `d.owned` 校正; B 打开同片走 `applyPlan` 的 converting 分支保持初始 false. 可在后续小修或下一任务处理.
- N-R2-2 [收口] 截至本复核, 最终树完整回归仍在后台运行; `status.md:41` 与 `report.md:66` 仍标记运行中 [文档]. 本复核按 lead 要求未运行 Chrome 类测试; `transcodecheck` 140/0, `playcancel` 20/0, `selftest` 295/0, `playmodes` 334/0, `playdecode` 35/0, `mobilecheck` 48/0 为 lead 报告 [文档], 其中 `selftest` 新增用例已逐行读码核对 [读码]. 结项前请回填完整回归日志路径与结果.

## 四. 复核边界

- 唯一写入文件为本 `verdict-r2.md`; 未修改任何产品代码, 测试, 契约, 配置, 服务或原 `verdict.md`.
- 未运行 Chrome 类测试或会修改真实数据的命令; 仅运行上述隔离单测与只读静态检查.
- 行号以 2026-12-28 19:46 +08:00 工作区状态为准.
