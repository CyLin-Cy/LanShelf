# T-20261230-25 (M-15 + M-18 + M-19): 无 cid 取消归属, retry 延迟删除, status 只读口径文档化

任务编号: T-20261230-25
目标: 修复审查结论 M-15, M-18, M-19.
- M-15: play-owner.owns 要求双方非空, 无 cid 时 rec.owner 与 owner 均空串被拒; 应允许双方空串放行 (无 cid 的默认客户端归属自己).
- M-18: POST /api/play/start?retry=1 在准入前经只读 playStatus 删除 cancelled/error 记录, 准入拒绝时旧状态丢失; 应延后删除到准入通过.
- M-19: GET /api/play/status 副作用 (LRU touch 与拒绝日志) 未在 ARCHITECTURE 说明; 按已批准策略保持行为并文档化.
允许修改的文件: src/play-owner.js, src/routes/play-status.js, docs/current/ARCHITECTURE.md, test/playservice.mjs, test/q06routes.mjs, docs/work/T-20261230-25/.
只读范围: src/play-service.js, src/task-registry.js.
验收标准: owns 对双方空串/null 返回 true, 一方空一方非空 false, 非空相等语义不变; play-status 只读预读改用 retry:false, retry=1 时 cancelled/error 不短路, 先 admitPlay, 拒绝时不再调用最终 start 且旧记录保留, 通过后最终 start 调用带 retry:true 删除并重开; M-19 写入 ARCHITECTURE 第 6 节并注明允许副作用仅 LRU touch 与准入拒绝日志.
检查命令: node --check; node test/playservice.mjs; node test/q06routes.mjs; node test/playcancel.mjs; node test/transcodecheck.mjs; npm run check:doc; npm test.
证据要求: report.md 记录改动与实测输出; verdict.md 验收结论.
基线提交: b4acd33 (T28 完成)
