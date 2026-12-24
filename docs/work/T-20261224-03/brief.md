# T-20261224-03 任务包

任务编号: T-20261224-03

目标: 视频列表 `native` 判定由"列目录时为每个视频读 moov 预算"改为"打开视频时由 `/api/play/plan` 按需判定", 列目录不再逐视频读文件头; 删除失去调用者的 11 个异步 MP4 解析函数; 同步前端打开流程,控制条,转圈兜底, 测试与当前契约.

背景摘要: `其他 (I:)/(beta)视频/av` 129 个 `.mp4` 进入慢, 根因是 `makeEntry` 对每个视频调 `rawPlayableAsync` -> `mp4TracksAsync` -> `mp4TopBoxAsync` 先读 2MB 头找 moov.方案见桌面 `C:\Users\CyLin\Desktop\12.24\整改方案-视频native按需判定.md` (R1/R2 修订后定稿).甲方 2026-12-24 全权委托 lead 规划,实施,验收与提交.

允许修改的文件:

- `server.js`
- `public/index.html`
- `test/mp4async.mjs`, `test/transcodecheck.mjs`, `test/playcancel.mjs`, `test/mobilecheck.mjs`, `test/selftest.js`
- `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`, `docs/current/BACKLOG.md`
- `docs/ops/CAPACITY.md`
- `PROJECT-MAP.md`, `tools/dev/sections.mjs` (如涉及)
- `docs/work/T-20261224-03/`

只读范围: `src/routes/*`, `src/play-service.js`, `src/mkv-parse.js` (打开路径同步解析保留, 不改); 桌面三份文档只读.

明确排除的事项: 打开路径异步化 (`/api/play/plan`,`/api/probe` 仍同步); `mp4TopBox` 2MB 窗口优化; `trackCache` 持久化; 列表"需转封装"视觉提示; 缩略图/时长/类型/分辨率角标; 3 个 TS 同步字节 `.mp4` (另备案 T-20261224-04); 推送远端.

已知候选事实 (基线 `af23892`):

- [读码] `makeEntry` (server.js:3871-3894) 对 video 调 `rawPlayableAsync` 写 `entry.native`.
- [读码] 11 个异步函数位于 server.js:7850-8042, 唯一外部调用点 `makeEntry`.
- [读码] 前端读列表 `native` 仅 `public/index.html:4429` (loadOpenInfoFailed 兜底) 与 `:4837` (nonNative).
- [实测] 改造前热态 `/api/list` 101ms (stat 95ms), 冷盘 async 读约 2.1s.

验收标准: 见方案 §10 (1-9 条), 重点: 列表无 `native`; plan 判定正确; 直出片先问 plan 且不弹选择框,`vSpinTimer` 4 秒兜底; 非 native 进选择屏前控制条收起; 异步链删除无残留; 受影响测试全绿.

检查命令: `node test/mp4async.mjs`; `node test/transcodecheck.mjs`; `node test/playcancel.mjs`; `node test/channels.mjs`; `node test/q06routes.mjs`; `node test/selftest.js`; `node test/runall.mjs --tier=quick`; `node test/runall.mjs --only=doc`; `node test/runall.mjs --iso`; `npm run check:doc`.

证据要求: 每个结论标 `[实测]`/`[读码]`; 报告落 `report.md`, 验收落 `verdict.md`.

基线提交: `af23892` (`docs(T-20261224-01/02): 归档桌面样板并收口任务记录`), 工作区干净.
