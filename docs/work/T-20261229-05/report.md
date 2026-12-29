# T-20261229-05 报告

任务编号: T-20261229-05

状态: review

负责人: lead (原子代理 t05-tasks 因上游 QUOTA/502 中断, 尚未写任何代码; 由 lead 接管完成)

## 实现摘要

### 后端

- `src/task-registry.js`:
  - `playJobsSnapshot` 每项新增 `taskKey` (等于任务表键, 由 `playTarget` 生成, 含音频指纹/音轨/force), 字段顺序变为 `rel,taskKey,forced,audioIdx,kind,tier,stage,pct,speed,queued,seconds,idleSec,watching`.
  - `notePlayDone(abs, tier, stage, size, owner, taskKey)` 新增 `taskKey` 参数, 完成事件记录 `taskKey`.
  - `playDone.ack(owner, rel, taskKey)` 优先按任务键精确确认; 未给 taskKey (旧客户端) 时退回按 rel 清除, 保持向后兼容.
  - `cancelPlayJob(..., key)` 新增可选任务键参数: 提供且存在时直接按该键定位任务, 同文件不同音轨/强制任务互不误伤; 未提供时走原 `findPlayJob` (force 优先) 逻辑.
- `src/play-service.js`:
  - 取消 token 记 `taskKey`; `notePlayDone` 传入 `token.taskKey`.
  - `playStatus` 的 cancelled / converting / otherKey 返回对象新增 `taskKey` 与 `kind` (任务登记时固定的类型), 排队/准备中也能说准类型.
- `src/routes/play-jobs.js`: `mine` 标记按 `taskKey` 集合计算 (无 taskKey 的旧记录退回按 rel), 不再按 rel 连带误标同文件其他人的任务.
- `src/routes/play-done.js`: ack 支持 `taskKey` 查询参数 (rel 可选), 传给 `playDone.ack(owner, rel, taskKey)`.
- `src/routes/play-cancel.js`: 支持 `taskKey` 参数优先定位任务; 取消原因与回包 `kind` 优先取任务记录 `rec.kind` (排队转码也能显示"转码"), 回包含 `taskKey` 与 `kind`.
- `server.js`: `notePlayDone` 薄转发增加 `taskKey` 形参 (签名透传).

### 前端

- `public/sp-util.js`: `spBgChipPick` 以 `taskKey` (缺省 rel) 为 Map 键, 同文件多任务不再互相覆盖.
- `public/index.html`:
  - `jobsByRel` / `myJobsByRel` 改为按任务键索引; `spBgChipApply` 以 `v.taskKey || k` 写入.
  - 任务面板每行/按钮带 `data-taskkey`; 焦点保持按任务键匹配; 取消/查看/切换按任务键取任务.
  - `bgcCancelJob` 改为等待服务端确认: 检查 HTTP 成功且 `stopped:true` 才删行; 失败 (403/409/500/网络/`stopped:false`) 保留任务行并 toast 错误; 请求带 `taskKey` 与 `force`.
  - 灯箱 `cancelThisRemux` 改为 async: 先发取消请求并检查 `stopped`, 失败/未确认时保留轮询与界面并提示, 不再乐观显示"已取消"; 请求带当前任务键 `remuxTaskKey`(从 `d.taskKey` 记录).
  - 取消屏与进行中文案类型优先用服务端 `d.kind`, 旧回包按 tier/lossKind 兼容.
  - 完成通知: 事件按 `taskKey`(缺省 rel) 去重, 独立显示与独立已读; `doneAcked` 记录 `{evAt, ackAt}` (事件时刻用于去重判断, 确认时刻用于 TTL) 并加容量上限 `DONE_ACK_MAX=300` 与 24h TTL; `ackPlayDone` 返回 Promise 并检查响应, `ackDoneEvent` 等服务端确认成功后才移除本地通知; ack 失败保留本地通知并提示; `spAuthClear` 清空 `doneAcked`.
  - 已读/打开按钮带 `data-taskkey`; `onDoneDockClick` 改为 async 等待确认; "全部已读"逐条等待并统计失败.
- `public/parts.json`: 新增 `doneAckedTrim`, `doneTaskKey` 标记为 both.

## 修改文件

- `src/task-registry.js`, `src/play-service.js`, `src/routes/play-jobs.js`, `src/routes/play-done.js`, `src/routes/play-cancel.js`, `server.js`
- `public/sp-util.js`, `public/index.html`, `public/parts.json`
- `test/taskregistry.mjs`, `test/q06routes.mjs`, `test/bgpanel.mjs`, `test/selftest.js`, `test/mobilecheck.mjs`
- `docs/work/T-20261229-05/report.md`, `status.md`

## 测试结果

- `node test/taskregistry.mjs`: 154 通过 / 0 失败 (新增同文件多任务身份 16 条) [实测].
- `node test/q06routes.mjs`: 995 通过 / 0 失败 (新增 mine/taskKey/done ack/taskKey 断言) [实测].
- `node test/playservice.mjs`, `playcancel.mjs`, `sputilcheck.mjs`, `syncaliascheck.mjs`, `syncwiringcheck.mjs`: 全部退出码 0 [实测].
- 隔离套件 `--iso --only=mobilecheck,playdecode,playmodes,bgpanel,selftest,playcancel`: 6/6 通过; `bgpanel` 131/0 (后新增多任务段后单独运行 137/0), `mobilecheck` 48/0, `selftest` 295/0, `playcancel` 20/0 [实测].
- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].
- 测试桩 `bgpanel.mjs`/`selftest.js`/`mobilecheck.mjs` 随新取消/ack 契约更新 (取消回 `stopped:true`, ack=1 返回 `{ok:true, removed}` 并按 taskKey 过滤).

## 残余风险

- 取消接口旧参数 (rel+audio+force) 仍保留: 未传 taskKey 的旧客户端行为与之前一致 (可能取消同文件同音轨的普通/强制之一).
- `playStatus` cancelled 分支新增的 `taskKey`/`kind` 为附加字段; 已有测试未断言严格字段集, 但若有外部消费者依赖精确键集需注意.
- `cancelPlayJob` 按任务键定位时不校验该键对应的 rel/abs 是否与请求一致: 调用方 (路由) 先用 resolvePath+stat 校验了请求 rel 可访问, 但恶意客户端理论上可传入他人任务键; 归属校验仍按 rec.owner 执行 (非 owner 且非管理员 403). 建议后续在取消入口再加一次 key 与 rel 的一致性校验.
- 完成通知按 taskKey 去重后, 旧服务端回包 (无 taskKey) 仍按 rel 合并, 兼容.
- 全量隔离回归由 lead 在集成阶段统一执行.

## 后续

- 独立验收并填写 verdict.md.
- 下一任务 T-20261229-07 (设置页草稿与状态).
