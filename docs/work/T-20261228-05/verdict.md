# T-20261228-05 独立复核结论

复核时间: 2026-12-28 19:15 +08:00

复核角色: 独立复核者 t0128-05-reviewer

复核范围: 当前工作区未提交改动, 含 `src/play-owner.js`, `src/task-registry.js`, `src/play-service.js`, `src/routes/play-status.js`, `play.js`, `play-cancel.js`, `play-jobs.js`, `play-done.js`, `src/routes/list.js`, `public/index.html`, `public/app.css`, `public/parts.json`, 相关测试与任务包.

结论: **[RETURN]**

服务端按 owner 隔离完成事件, `owned` 标记, 取消权限校验, toast 统一迁移的主体实现正确; 但前端任务轮询的启动门控导致全新页面永远不拉取全局任务快照, 文件级进行中角标对 B 机实际不可见, 且 A 机在任务进行中重载页面后也收不到完成提示. 另有 `ack` 未指定 rel 时清空本人全部事件等边界缺陷, 需返工后复核.

## 一. 已核对通过项

1. [读码] 归属键实现正确: `src/play-owner.js` 的 `normClientId` 只接受 16-64 位十六进制, `ownerKey` 生成 `JSON.stringify([cid, user])`, 无有效 cid 返回空串; `src/task-registry.js:167-179` `notePlayDone` 对空 owner 直接返回 false, 不产生事件.
2. [读码] 完成事件按 owner 存入内存 Map `playDoneByOwner` (`src/task-registry.js:118`), 每 owner 最多 `PLAY_DONE_MAX=20` 条, `PLAY_DONE_TTL_MS=24h`; `forOwner` 只返回该 owner 且 `at > since` 的事件 (`:418-424`); 无 cid 或无效 cid 在 `src/routes/play-done.js:18-30` 返回空数组; 服务重启丢失 (无磁盘持久化).
3. [读码] 任务记录只在首次创建时写 owner: `src/play-service.js:636-640` 新建 rec 写入 owner; `src/routes/play.js:89-93` 已有记录不覆盖; `ensurePlayable` 的 token 带 owner (`src/play-service.js:507`), 提交成功后 `notePlayDone(..., token && token.owner)` (`:452`). B 加入同键在途任务时事件仍归 A.
4. [读码] `/api/play/status` 在取消记录, 失败记录, 另一键在途任务, 当前在途任务, 新建任务各返回路径均带 `owned` (`src/play-service.js:569,586,606,622,667`); 前端仅在 `d.owned === true` 时显示取消按钮 (`public/index.html:7062`, `:4858`), 非 owner 隐藏 `#vConvert`.
5. [读码] `/api/play/cancel` 在存在任务记录且请求者非 owner 时, 仅当 `requireAdmin` 通过且 `admPerm(req,'play')` 为真才放行, 否则 403 且不调用取消 (`src/routes/play-cancel.js:36-49`); 设置页取消不带 cid, 走管理员分支 (`public/index.html:23285-23287`); 发起者带 cid 可取消.
6. [读码] `/api/play/jobs?cid=` 返回按 `canAccess` 过滤的全局只读任务并附 `mine` 标记, 顶层计数取 owner 范围 (`src/routes/play-jobs.js:33-44`); 无 cid 且非管理员返回空, 管理员/设置页保留全局快照 (`:23-31`). `/api/list` 搭车的 jobs 也改为按 `canAccess` 过滤 (`src/routes/list.js:19-24` 及 4 处调用).
7. [读码] toast 统一: 产品代码中 `bgToast` 函数与调用, `#toastBox` 节点与样式, `.out` 退场规则, `--chipH` 计算均已移除; 原 6 处 `bgToast` 调用全部改为通用 `toast()`; `toast(msg,ms,opt)` 复用唯一 `#toast` 节点, 覆盖文本并重置定时器, 支持 `opt.onClick` 与 `.act` (`public/index.html:8964-9000`); 单条完成提示可点击打开文件, 多条合并为一条 `N 个视频已转好: ...` (`:5254-5259`); 当前播放器打开同 rel 时静默 ack (`:5250-5252`), `startRemux` 时 ack (`:6570`).
8. [实测] `node test/taskregistry.mjs` 129 通过 / 0 失败; `node test/q06routes.mjs` 970 通过 / 0 失败; `node test/dpcheck.mjs` 110 通过 / 0 失败; `node test/playservice.mjs` 41 通过 / 0 失败; 变更的 10 个 JS 文件 `node --check` 全部通过.
9. [读码] `public/parts.json` 与 `tools/dev/package.mjs` 已同步新增/删除的函数与模块白名单.

## 二. 返工项

### R1 [阻断] 全新页面不拉取 `/api/play/jobs`, 全局只读角标对 B 不可见, A 重载后丢失完成提示

证据:

- `public/index.html:12237-12245` 的 bgchip spec 门控为 `gate: () => jobsByRel.size > 0 || myJobsByRel.size > 0 || Date.now() < jobsExpectUntil`.
- `public/index.html:11599-11609` `spSyncKick` 与 `:11614-11630` `spSyncRestart` 最终都进入 `spSyncRun`, 而 `:11475` 在发请求前统一检查 `spec.gate()`, 为假直接返回, 不发 fetch.
- 页面启动 `:25375-25376` 调用 `pollBgJobs()` 与 `checkPlayDone()`, 此时 `jobsByRel`/`myJobsByRel` 均为空且 `jobsExpectUntil=0`, `pollBgJobs()` 被门控挡掉; `load()` (`:2893`) 与 `visibilitychange` (`:5606-5607`) 同样被挡.
- `/api/list` 响应里的 jobs 已不再被生产前端使用: `load()` (`:2887-2893`) 明确忽略 `data.jobs`; `syncJobs()` (`:5168`) 仅被测试调用, 生产代码无调用点.

后果:

- B 机在全新页面浏览包含 A 机正在转码文件的文件夹时, 不会请求任务快照, `jobsByRel` 永远为空, 文件级进行中角标不显示. 只有 B 自己打开该视频 (`:6811` 进入 waitRemux 后 `:7069-7070` 触发 `expectJobSoon`/`refreshJobsNow`) 或自己发起任务时才可能看到, 不满足 "文件级进行中角标全局只读可见".
- A 机在任务进行中重载或重新打开主页时, 启动检查拿不到尚未发生的事件, 随后又因门控不再轮询; 任务完成时 `spBgChipApply` (`:11962-11974`) 不会运行, 完成 toast 不会出现, 直到再次切后台回前台或再次刷新. 不满足 "A 机停留主页且自己的任务消失时补查完成事件并提示".

返工要求:

- 页面启动及每次 `load()`/回前台时, 至少执行一次不受本地 map 门控的 `/api/play/jobs?cid=` 拉取 (可用一次性 "已初始化" 标志), 拉到非空任务后再进入 1.5s 轮询; 无任务时再停止轮询. 保持 "空闲时没有定时器" 的原约束.
- 增加覆盖用例: 全新 B 页面无本地任务时, 首次加载能拿到 A 的任务并显示文件角标, `myJobsByRel` 为空且 `#bgChip` 不显示; A 在任务进行中重载后, 任务完成时能收到一条完成 toast.

### R2 [阻断] `ack=1` 缺少 rel 时清空本人全部事件, 与 "只清本人指定 rel" 不符

证据:

- `src/routes/play-done.js:20-24` 在 `ack=1` 时读取 `rel = u.searchParams.get('rel') || ''` 并调用 `c.playDone.ack(owner, rel)`.
- `src/task-registry.js:425-434` `ack(owner, rel)` 中 `const next = rel ? arr.filter((e) => e.rel !== rel) : [];`, `rel` 为空时 `next=[]`, 随后 `playDoneByOwner.delete(owner)`, 清空该 owner 的全部待补播事件.

返工要求:

- `ack` 在 `rel` 为空时返回 0 且不删除任何事件; 路由层同样拒绝空 rel.
- 在 `test/taskregistry.mjs` 增加 `ack(owner,'')` 不清事件与 `ack(owner,'other')` 不清其它 rel 的断言; 在 `test/q06routes.mjs` 增加 `ack=1&cid=...` 无 rel 时 `removed:0` 且事件仍可查的断言.

## 三. 非阻断附注与覆盖缺口

- N1 `checkPlayDone` 仅取最后 3 条事件: `public/index.html:5249` `(d.events || []).slice(-3)`. 每 owner 最多保存 20 条, 当待补播事件超过 3 条时, 较早的事件既不会出现在合并 toast 中, 又因 `:5260-5261` 把 `fb-play-done-seen` 推进到 `d.now` 而永久丢失. 建议对全部待补播事件合并为一条 (名称过多时可显示 "N 个视频已转好" 并保留点击打开或给出数量), 或至少不要推进已读时间覆盖未展示事件; 补 4 条以上事件的用例.
- N2 非 owner 在播放器内切换音轨会触发自动取消路径: `setConvertBar` 在 `canCancel === false` 时仍先写 `convertKind = kind` (`public/index.html:4857-4858`); `switchAudio` 只要 `convertKind` 非空就弹 "已取消这次的..." 并调用 `cancelRemux()` (`:8164-8169`); `cancelThisRemux` 在 `triedRemux` 为真时 POST `/api/play/cancel?...&cid=B` (`:6620-6622`). B 为局域网非管理员时服务端 403, A 的任务不会被停, 但 B 界面会误报已取消; B 为本机回环请求时 `requireAdmin` 通过, 会实际取消 A 的任务. 建议前端记录 `owned` 状态, 非 owner 不写 `convertKind`, 不弹取消提示, 不发起自动取消请求; 保留服务端校验作为兜底.
- N3 文档与任务包漂移: `docs/work/T-20261228-05/report.md:22` 与 `docs/current/ARCHITECTURE.md:233` 仍写 "无 cid 保持原全局快照", 实际 `src/routes/play-jobs.js:23-31` 对无 cid 非管理员返回空; `brief.md:23-31` 允许修改文件清单未包含本轮实际改动的 `src/routes/list.js` 与 `test/dpcheck.mjs`. 请同步任务包, 报告与架构契约.
- N4 测试缺口: `test/taskregistry.mjs` 只断言 `PLAY_DONE_TTL_MS === 24h`, 未实际验证 24h 过期淘汰; 未覆盖 `ack` 无 rel, 4 条以上事件合并, `/api/play/jobs` 无 cid 非管理员空列表, `/api/list` 的 `canAccess` 过滤, 以及 R1 所述全新页面全局角标可见性. 建议补充隔离单测与前端用例.

## 四. 复核边界

- 未修改任何产品代码, 测试, 契约, 配置或运行服务; 唯一写入文件为本 `verdict.md`.
- 复核期间工作区有并发改动 (`src/routes/play-jobs.js` 19:13:20, `src/routes/list.js` 19:13:29, `test/dpcheck.mjs` 等), 以上行号与结论以 2026-12-28 19:15 +08:00 工作区状态为准.
- 未运行会启动真实服务或修改真实数据的 E2E 套件; 引用的其他套件通过数来自 `status.md` [文档], 本次实际复跑的是上述 4 个隔离单测与语法检查 [实测].
