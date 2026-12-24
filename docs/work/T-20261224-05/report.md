# T-20261224-05 报告

任务编号: T-20261224-05
基线: `108b0de` (T-20261224-03 提交之后)
实施者: lead (甲方 2026-12-24 全权委托)

## 1. 结论摘要

[实测] 列目录不再内联为图片读文件头尺寸:
- `listSingle` / `listRecursive` 两处内联 `readImageSizeCached` 循环移除; 三个失效常量/函数删除; `mark('scan+dim')` 改 `mark('scan')`.
- 真实 8787 新代码 (PID 9852, T-03+T-05) 复测 `其他 (I:)/(图集)` (96 图 + 1 子目录, 服务端返回 96 条): `/api/list` 首次 37ms, 日志 `dirstat=1ms readdir=0ms stat=2ms cover=1ms json=0ms` 无 `dim=` 阶段 (改造前 287ms 其中 dim=280ms); 96 图片条目 `withWidth=0`.
- `/api/dims?rel=其他 (I:)/(图集)/901.jpg` 返回 `{width:850,height:1529}` (11ms), 懒补链路正常.
- 递归 `recursive=1&kind=image`: 13ms, 96 图片无 width, 日志 `scan=2ms` (非 `scan+dim=`).

## 2. 改动清单

### 2.1 服务端 (server.js, LF)

- `listSingle`: 删除内联段 (原 `const imgs = entries.filter(...image...)`,`if (imgs.length && !dimsInlineWanted(imgs.length))` 分支,`await mapLimit(imgs, 8, ... readImageSizeCached ...)`,`mark('dim')`,两条 `log(...)`), 改为两行说明注释: 图片宽高不在列目录时预读, 由前端进入视口附近按需调 `/api/dims` 补.
- `listRecursive`: 删除原 `const imgs = out.filter(...image...)`,`const deadline = Date.now() + DIM_BUDGET_MS`,`if (dimsInlineWanted(imgs.length)) { await mapLimit(...) } else if (imgs.length) { log(...) }`; `if (mark) mark('scan+dim')` 改为 `if (mark) mark('scan')`; 改为一行说明注释.
- 删除常量/函数: `DIM_BUDGET_MS` (原 :518),`DIM_INLINE_MAX` 及其 8 行注释 (原 :583-590),`dimsInlineWanted` (原 :591-595).
- [实测] `node --check server.js` 通过; 全库 grep `DIM_BUDGET_MS|DIM_INLINE_MAX|dimsInlineWanted|scan\+dim|mark('dim')` 在 `server.js`/`src/*.js`/`test/*.mjs` 零命中; `readImageSizeCached` 调用方现仅 `src/routes/dims.js:26` (以及定义处 `server.js`), `readImageSize` 调用方 `server.js` `withCoverDims` (:5345 附近, 未改) 与定义.
- `public/index.html` 未改动 (前端消费点 `cardHtml`/`listSub`/灯箱信息行/`vphMode`/`vpreKeepable`/详情面板均有缺省容错, `observeDims`+`pumpDims` 已存在, 按方案预计无需改).

### 2.2 索引

- `tools/dev/sections.mjs`: utilities 正则去 `|dimsInlineWanted`.
- `PROJECT-MAP.md`: `node tools/dev/gen-map.mjs` 重新生成 (server.js 365/431 已归类; dimsInlineWanted 与 DIM_INLINE_MAX 均不再出现).

### 2.3 测试

- 新建 `test/listdims.mjs` (无 ffmpeg/sharp/Chrome 依赖; 纯 Node 生成 8x6/48x12/12x48 PNG 夹具, 起临时实例):
  1. `/api/list` 返回条目, `small.png` 为 image 且无 `width`/`height` 自有属性;
  2. `/api/dims?rel=...small.png` 返回 8x6; `wide.png` 48x12; `tall.png` 12x48;
  3. 请求日志无 `dim=` 阶段; 全日志无 `scan+dim=`; 递归请求 `recursive=1&kind=image` 找到 3 张图, 均无 width/height, 日志含 `scan=\d+ms` 且无 `scan+dim=`.
  - [实测] `node test/listdims.mjs` -> 14 通过 / 0 失败.
- `test/runall.mjs`: 登记 `listdims` (file listdims.mjs, base false, note: 图片尺寸不内联预算(列表无 width/height; /api/dims 懒补; 递归 scan)).
- `test/README.md`: 新增 `listdims.mjs` 行说明.

### 2.4 文档

- `docs/current/ARCHITECTURE.md`: 在 T-03 条目后新增 T-20261224-05 契约条 (列表图片条目无 width/height, 内联段移除, `/api/dims` 按需, 常量删除, `scan` 阶段名, `test/listdims.mjs` 14/0).
- `docs/current/BACKLOG.md`: 新增 T-20261224-05 收口记录.

## 3. 回归结果 ([实测])

- `node test/listdims.mjs`: 14 通过 / 0 失败.
- `node test/q06routes.mjs`: 962 通过 / 0 失败.
- `node test/selftest.js`: 284 PASS / 0 FAIL (前端懒补未受影响).
- `node test/runall.mjs --tier=quick`: 9/9.
- `node test/runall.mjs --only=doc`: 6/6.
- `node test/fwlint.mjs`: 812 文件零全角; `node test/bomlint.mjs`: 795 文件无 BOM.
- `node test/runall.mjs --iso`: 87 项 86 通过 / 1 失败 (21m02s); 失败仅 `logboundcheck` EADDRINUSE 8902 (系统 `nvcontainer` 占用), 备用端口复验 19/0; 日志 `docs/work/T-20261224-05/t05-iso.log` 与 `t05-logboundcheck-8912.log`.

## 4. 过程记录与偏差

- `fwlint` 与 `bomlint` 期间各拦下一处: `test/README.md` 新增行含全角顿号 1 处 (改 ASCII 逗号); `docs/work/T-20261224-03/status.md` 被 PowerShell `Set-Content` 写成带 UTF-8 BOM (已去 BOM). 修正后 quick 9/9.
- 隔离全量 `node test/runall.mjs --iso` (2026-12-24 19:20 起, 21m02s): 87 项 86 通过, 仅 `logboundcheck` 失败; 经查为 `EADDRINUSE 0.0.0.0:8902` (系统 `nvcontainer` PID 11048 占用), 与 T-03 同一环境端口冲突; `LB_PORT=8912 LB_CDP_PORT=9371 node test/logboundcheck.mjs` -> 19 通过 / 0 失败. 其余套件全通过 (含 `listdims`, `q06routes`, `selftest`, `e2e`, `mobilecheck`). 全量运行改写的 T-01/T-02 历史截图已 `git checkout` 还原, 未混入本次改动.

## 5. 未解决事项

- 已推送远端 main (实现提交 d899217; 本报告与全量日志随后续文档提交).
- 真实 8787 为 lead 启动的 `node server.js` (PID 9852); 托盘未恢复.
