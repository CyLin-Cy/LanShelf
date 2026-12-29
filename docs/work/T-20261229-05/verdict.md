# T-20261229-05 验收结论

任务编号: T-20261229-05

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (执行者同为 lead, 以定向套件与隔离浏览器回归结果确认; 原执行代理因上游 QUOTA/502 中断未产出代码)

## 核对内容

- F-04 任务身份: 快照每项带任务键 `taskKey` (含听觉指纹/音轨/force); `mine` 按 taskKey 集合标记; 前端 `jobsByRel`/`myJobsByRel` 按 taskKey 索引; 任务面板每行/按钮带 `data-taskkey`; 取消接口 `taskKey` 优先定位任务并校验任务属于本次请求解析出的文件; 完成通知按 taskKey 去重/确认.
- F-08 取消类型: 取消原因与 cancelled 响应 `kind` 优先取任务记录 `rec.kind`; playStatus cancelled/converting/otherKey 返回 `kind` 与 `taskKey`; 前端取消屏与进行中文案优先用服务端 `d.kind`.
- F-09 取消结果: 后台任务面板取消等待服务端响应, 仅 HTTP 成功且 `stopped:true` 才删行; 失败/`stopped:false` 保留任务行并提示; 请求带 `taskKey` 与 `force`; 灯箱 `cancelThisRemux` 改为 async 并检查 `stopped`, 失败保留轮询与界面.
- F-17 doneAcked: 记录 `{evAt, ackAt}`, 容量上限 300, TTL 24h, `spAuthClear` 清空; ack 等待并检查响应, 失败保留本地通知并提示; 已读/打开按钮带 `data-taskkey`; 全部已读逐条等待并统计失败.

## 实际运行结果

- `node test/taskregistry.mjs`: 154 通过 / 0 失败, 含新增同文件多任务身份 16 条 [实测].
- `node test/q06routes.mjs`: 995 通过 / 0 失败, 含新增 mine/taskKey; done ack/taskKey 断言 [实测].
- `node test/playservice.mjs`, `playcancel.mjs`, `sputilcheck.mjs`, `syncaliascheck.mjs`, `syncwiringcheck.mjs`: 退出码 0 [实测].
- 隔离套件 `--iso --only=mobilecheck,playdecode,playmodes,bgpanel,selftest,playcancel`: 6/6; bgpanel 131/0 -> 新增多任务段后 137/0; mobilecheck 48/0; selftest 295/0; playcancel 20/0 [实测].
- `node test/runall.mjs --only=doc`: 6/6 [实测].

## 残余风险

- 未传 taskKey 的旧客户端仍按 rel/audio/force 定位, 与之前一致.
- playStatus 返回对象新增附加字段 (taskKey/kind), 旧客户端忽略即可.
- 完成通知对旧服务端无 taskKey 回包仍按 rel 合并 (兼容).

## 结论

接受.
