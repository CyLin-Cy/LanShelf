# T-20261224-05 任务包

任务编号: T-20261224-05

目标: 列目录不再为图片内联读文件头尺寸 (`listSingle` / `listRecursive` 两处移除内联读取); 图片尺寸全部由前端现有 `/api/dims` + `observeDims` 按需懒补; 删除因此失效的 `DIM_BUDGET_MS` / `DIM_INLINE_MAX` / `dimsInlineWanted` 与相关日志; `listRecursive` 的 `mark('scan+dim')` 改为 `mark('scan')`; 新建独立套件 `test/listdims.mjs` 并在 `runall.mjs` / `test/README.md` 登记; 同步契约文档.

背景摘要: 与 T-20261224-03 同类问题.实测进入 `其他 (I:)/(图集)` (96 图 + 1 目录) 首次 `/api/list` 287ms 其中 `dim` 阶段 280ms (97%); 前端 `observeDims` 已现成 (rootMargin 600px, 并发 3), 消费点均有缺省容错.方案见桌面 `C:\Users\CyLin\Desktop\12.24\整改方案-图片尺寸改为按需懒补.md` (R1 修订后定稿).甲方 2026-12-24 全权委托 lead 规划,实施,验收与提交.

允许修改的文件:

- `server.js`
- `test/listdims.mjs` (新建), `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `PROJECT-MAP.md`, `tools/dev/sections.mjs`
- `docs/work/T-20261224-05/`

只读范围: `src/routes/dims.js`, `src/routes/list.js`, `public/index.html` (预计无需改动, 实施时核对), `test/q06routes.mjs`, `test/selftest.js`, 桌面三份文档.

明确排除的事项: 不改视频 `native` (T-03 已做); 不改缩略图/封面/预取/时长懒补; 不改 `readImageSizeCached`/`readImageSize` 实现; 不新增配置项/环境变量开关; 不处理列表缓存 256KB/P2/P3; 不推送远端.

已知候选事实 (基线 `af23892`, T-03 已落地后行号有偏移, 实施时按符号名核对):

- [读码] `listSingle` (server.js 约 :5517-5532) 与 `listRecursive` (约 :5596-5612) 各有一段内联 `readImageSizeCached` 循环.
- [读码] 常量 `DIM_BUDGET_MS` (:518), `DIM_INLINE_MAX` (:591), `dimsInlineWanted` (:592-594).
- [读码] `readImageSizeCached` 调用方仅 `listSingle`,`listRecursive` 内联与 `/api/dims`; 封面走 `readImageSize`; `coverFromCache` 不读尺寸.
- [实测] `/api/list?dir=其他 (I:)/(图集)` 改造前首次 287ms (dim 280ms), 二次 1ms.

验收标准: 见方案 §10 (1-6 条), 重点: 列表与递归图片条目不含 `width`/`height`; 日志无 `dim=`,递归为 `scan=`; `/api/dims` 仍返回正确宽高; 前端角标/灯箱/详情经懒补正常; 回归通过; 文档/索引同步.

检查命令: `node test/listdims.mjs`; `node test/q06routes.mjs`; `node test/selftest.js`; `node test/runall.mjs --tier=quick`; `node test/runall.mjs --only=doc`; `npm run check:doc`.

证据要求: 每个结论标 `[实测]`/`[读码]`; 报告落 `report.md`, 验收落 `verdict.md`.

基线提交: `af23892` 之上 T-20261224-03 提交之后 (见 T-03 report/verdict).
