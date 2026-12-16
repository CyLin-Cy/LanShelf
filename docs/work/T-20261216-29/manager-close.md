# T-20261216-29 管理者结案

任务编号: T-20261216-29

结案时间: 2026-12-16 20:02 +08:00

结论: **passed** (manager 依据隔离实测与自检直接结案; 改动为 1 个测试文件 3 处, 无产品代码改动)

## 1 根因与修复

T-20261216-26 隔离跑 setcheck 得 651/7, 当时把 7 条统称 "既有夹具失败". 本次逐条核对发现其中 2 条不是环境夹具, 而是 T-20261216-16..22 把 `spJobLine` 与 `basedir-fallback` 界面文案迁到 `public/sp-util.js` 后留下的静态断言漂移:

- `setcheck.mjs` 第 81 行 `HTML_SRC` 只读 `public/index.html`;
- 断言 `' · 共 '` (现 sp-util.js:447) 与 `'程序目录(回退)'` (现 sp-util.js:427) 在 index 中找不到, 转红.

修复 (`test/setcheck.mjs`, 487222 -> 487904 字节 `A3D5F7EF62F793C98EE7235C4EE93D0A091F04941F32A1422FDEFA4C5EA3F8AA`, CRLF 7353, 裸 LF 0, 无 BOM): 新增 `UTIL_SRC` 单读 `public/sp-util.js` (不拼进 HTML_SRC, 沿用文件头 76-78 行理由); 两条断言改为旧串在两源都不得出现, 目标串任一源出现即通过. 其余断言 (含 07:17 定案 "spPermAsk 确认 / spAsk 确定") 未动.

## 2 实测 ([实测])

隔离临时实例 `%TEMP%\t29\run\*` (data/cache/logs/LOCALAPPDATA/TEMP 全临时, PORT 8799, PID 13692, 探活 / 200): `BASE=http://127.0.0.1:8799/ node test/setcheck.mjs` -> **653 通过 / 5 失败** (改前 651/7). 修复的两条断言 OK; 07:17 定案断言仍 OK. 余 5 条全部为环境夹具类且与 T-26 日志同组: 管理审计时间 ts 0/0 一条, 手机 joined 夹具 no-row 四条. 临时实例已停 (13692 不在, 8799 无监听).

`node --check test/setcheck.mjs` 0; `fwlint` 477 文件零全角; `runall --only=doc` 6/6. 真实 PID 10724/16420 存活启动时间未变; 真实 logs 未变 (admin-audit 18212 `C6E29767...AA41C`, diag 175501, err 0, tray 131897, out 185656); config 8/8 未触; 临时脚本只在 `%TEMP%\t29\*`.

## 3 结案与提交

本任务改动随本次提交入库, 提交标题: `测试: setcheck 两条静态字面断言改查 sp-util.js (T-20261216-29)` (提交号以 git log 为准; 本文件随该提交 amend 入库) (test/setcheck.mjs + 任务包 brief/report/status). 此前同一轮已按用户授权提交:

- `542f8e3 整改计划落地: P0 修复, 模块边界提取与架构重构 (30 任务收口)` (44 files: server.js, public/, src/, tray*.ps1, test/*, PROJECT-MAP.md)
- `3188d06 收口文档与任务包: 架构契约, 冲突台账, 30 个任务记录与历史标注` (281 files: docs/, README, AGENTS, CHANGELOG, test/README, .gitignore, test 历史文档标注)
- 本任务的 setcheck 提交 (标题 `测试: setcheck 两条静态字面断言改查 sp-util.js (T-20261216-29)`; 提交号以 git log 为准)

工作区干净 (`git status --short` 0), 无 remote (未 push). backup/ logs/ config/ test-manual/ 按 .gitignore 未入库.

## 4 残余

- setcheck 余 5 条环境夹具失败 (手机 joined 夹具 4 条 + 管理审计时间 1 条) 未处理.
- commentlint 5 处既有违规 (基线 32).
- 默认全量整组未一次性运行 (单套件/分组已覆盖).
- 报告在 T-20261216-27/28 中把 7 条统称 "既有夹具失败" 的说法由此更精确为 2 条已修 + 5 条环境类.
