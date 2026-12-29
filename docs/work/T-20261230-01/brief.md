# T-20261230-01 (F-01): MKV CodecID 标签未转义进入 innerHTML 的存储型 XSS

任务编号: T-20261230-01
目标: 修复审查结论 F-01. 构造 MKV 的 CodecID 经 audioLabel/videoLabel 下发后, 在 fillOpenLink 被未转义拼进 vLinkHint.innerHTML.
背景摘要: 审查结论 F-01 [P1][安全/XSS]. 数据流: src/mkv-parse.js:194-200,331 原样返回未知 CodecID -> src/play-service.js:706-719 大写入 audioLabel/videoLabel -> src/routes/fileinfo.js:34,53 展开 pr -> public/index.html:6698-6724 fillOpenLink 拼 why 到 vLinkHint.innerHTML.
允许修改的文件: public/index.html, src/play-service.js, test/ 下相关或新增测试, docs/work/T-20261230-01/.
只读范围: src/mkv-parse.js, src/routes/fileinfo.js, docs/current/.
明确排除的事项: 不改其它功能与其它审查项; 不改 server.js; 不提交 (由 lead 复核后提交).
已知候选事实: 详见上述行号 (基线 3016f67).
验收标准: 前端对 why/extra 统一 esc() 或改用 DOM textContent; 服务端对 audioLabel/videoLabel 做白名单/长度截断, 正常标签 (H.264/HEVC/AAC/AC-3 等) 显示不变; 新增回归证明 CodecID 中的 HTML 片段不会成为节点/不执行脚本; node --check 与相关测试通过.
检查命令: node --check server.js; node --check src/play-service.js; npm run check:doc; node test/setcheck.mjs; 新增/相关测试.
证据要求: report.md 记改动摘要, 测试命令与输出, 残余风险.
基线提交: 3016f67
