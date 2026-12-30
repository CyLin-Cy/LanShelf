# T-20261230-20 (A-07 + A-09 + A-10 + A-13) 验收结论

任务编号: T-20261230-20
验收者: lead
验收日期: 2026-12-30
基线提交: 8bd1738

[PASS] 接受

## 复核依据

- [读码] server.js adminAudit 成功 return true, catch return false; adminAuditStrict 用 `wrote === false`; sendJson 用 `auditOk === false && status < 400`; 全局不再用 writeFails 差值判定本次.
- [读码] A-09: noteAuthFail 返回 note() 结果; handleContentLogin noted===false 回 429; Basic 三处 noteAuthFail 失败出口按 false 回 reason wait 走 429; noteAdminFail 任一表满返回 false; admin-login.js failNoted 为 false 回 429 wait 且审计照写, undefined mock 视为成功.
- [读码] A-10: users/roots/covers 405 走 sendMethodNotAllowed(['GET','POST']) (文案仍 只支持 GET / POST, 带 Allow); browseopts methods GET,HEAD,POST, 其它方法 (含直调) 405 + Allow: GET, HEAD, POST; play-done methods GET,HEAD,POST, 仅 POST 可 ack, GET/PUT ack=1 回 405 且不调 ack.
- [读码+实测] A-13: evaluateSource 仅单冒号 host 去端口, 裸 ::1 保留; handle() URL base 对裸 IPv6 补方括号, 修复 q01trust 初版暴露的 500; 裸 ::1 与 [::1]:port + 托盘令牌 200 viaLocal, 非回环 ::2 被拒.
- [实测] 独立复跑: q06routes 1053/0, q01trust 37/0, q08methods 116/0, admsec 278/0, admcheck 67/0, q08reliability 29/0, q08auditui 29/0, transcodecheck 144/0 (TC_PORT=8827), fwlint 零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 满表降级后本次校验成本仍发生; 满表淘汰策略未改.
- Basic 路径表满后返回 429 直到条目过期.
- 未改 covers 的 methods ['*'] 与 users/roots 的 opt-in 405 策略; 未跑完整 --iso 全量门禁.
