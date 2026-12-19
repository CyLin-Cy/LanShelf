# T-20261218-06 任务包 (Q-04)

状态: current

任务编号: T-20261218-06
对应计划: Q-04 清洗直链令牌并隔离活动文件内容
目标: 对访问日志, 诊断日志, 管理审计实施白名单式脱敏; 活动 MIME 强制附件或二进制并补安全响应头; 保持正常媒体内联与 Range 播放.
背景摘要: 计划指出请求日志写入完整 URL, `k` 未清洗, `serveRaw` 默认内联并包含 HTML/SVG 等活动类型. 以上为计划候选事实, 实施前核对当前源码.
允许修改的文件:
- `server.js`
- `test/` 下 Q-04 相关现有测试和新增专项测试
- `README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`
- `docs/work/T-20261218-06/*`
只读范围: `public/`, `src/`, 其他任务包, 配置, 日志.
明确排除的事项: 不实施可选的直链短 TTL/撤销/轮换增强, 除非 lead 另行批准; 不破坏图片/视频/字幕/缩略图/Range/下载文件名; 不与 Q-01/Q-02 同时写 `server.js`.
已知候选事实: 计划核心三步: 白名单清洗日志/审计; 活动 MIME 强制附件或二进制, 补 `nosniff` 和 sandbox 策略; 覆盖 HTML/SVG/大小写扩展名/查询串/日志重放及正常媒体回归. [文档]
验收标准:
- 访问日志, 诊断日志, 管理审计不出现完整直链令牌或密码类参数.
- 仅有 `log` 权限的远程管理员无法从日志还原可用直链.
- `/file` 的 HTML/SVG/XML/MHTML 等活动内容不在主 origin 执行; 以附件或安全隔离方式返回.
- 正常图片, 视频直链, Range, 下载文件名, 字幕和缩略图保持可用.
- 负向测试包含大小写扩展名和带查询串直链.
检查命令: `node --check server.js`; Q-04 专项测试; 媒体/日志/安全相关既有套件; `npm run check:doc`; 最终 `node test/runall.mjs --iso`.
证据要求: 报告列出脱敏前后样例, 响应头与 Content-Disposition 实测, Range 播放回归, 命令结果和未解决事项.
基线提交或基线哈希: `a15d1c7a8066651821a838ce5bad87adabedf82b`
实施纪律: 先读 `AGENTS.md`, `docs/current/README.md`, 本任务包和基线结果; 分析阶段只写 `docs/work/T-20261218-06/analysis.md`; 收到 lead 写入指令后才能改产品与测试文件.
