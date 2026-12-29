# T-20261230-01 (F-01) 验收结论

任务编号: T-20261230-01
验收者: lead
验收日期: 2026-12-30
基线提交: 3016f67

[PASS] 接受

## 复核依据

- [读码] public/index.html 的 fillOpenLink: why 在写入 vLinkHint.innerHTML 前整段经 esc(), extra 中动态 what 经 esc(), name 不再提前转义但只进入被 esc() 的为什么; 正常文案与链接行为未改.
- [读码] src/play-service.js 的 playReason 改走 codecLabel: 映射表自有属性命中且安全时原样返回; 未命中只接受安全 ASCII 短串 (24 字符上限); 危险或超长 CodecID 回退 未知. 正常 H.264/H.265/AAC/AC-3/TrueHD 显示不变.
- [实测] node test/f01xss.mjs: 32 通过 / 0 失败. 覆盖纯服务标签归一化, 隔离 server 真实 /api/fileinfo, headless Chrome 下 fillOpenLink 对原始恶意 info 与服务端归一化 info 均不产生注入节点/不执行脚本, 正常标签仍显示.
- [实测] 独立复跑: npm test quick 10/10, npm run check:doc 6/6, node test/playservice.mjs 41/0, node test/q06routes.mjs 996/0, node test/q07behavior.mjs 128/0, node test/syncaliascheck.mjs 11/0.
- [实测] 实施者隔离复跑 setcheck 669/0 (runall --iso --only=setcheck), 记录见 report.md.

## 附注 (不阻塞接受)

- src/routes/probe.js 纯音频 audioLabel 的独立回落未归一化, 超出本任务写范围; 当前前端该值走带 esc() 的展示路径. 后续可复用 play-service 标签归一化.
- 未知且含斜杠的旧 CodecID 现在回退 未知, 属严格字符集的预期取舍.
- docs/current/ARCHITECTURE.md 与 test/README.md 未同步, 留给 T-20261230-29 文档收尾 (新测试已登记 runall).
