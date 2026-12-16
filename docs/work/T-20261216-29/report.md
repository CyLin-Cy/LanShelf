# T-20261216-29 员工报告

任务编号: T-20261216-29

对应要求: 修复 `test/setcheck.mjs` 两条因 `public/sp-util.js` 迁移造成的静态字面断言漂移 (非环境夹具类), 不改产品代码.

## 1 改动 ([实测])

`test/setcheck.mjs`: 487222 字节 `984EE0BE...6BCB` -> 487904 字节 `A3D5F7EF62F793C98EE7235C4EE93D0A091F04941F32A1422FDEFA4C5EA3F8AA`, CRLF 7346 -> 7353, 裸 LF 0, 无 BOM, `node --check` 0. 仅三处:

1. HTML_SRC 读取后新增 `UTIL_SRC` 常量 (读 `public/sp-util.js`, 读不到为空串), 不拼进 HTML_SRC (沿用文件头 76-78 行"别拼成一个源"的理由).
2. 计划B 顺位1 双空格断言 (原 6651-6654): 旧串 `'  ·  '` 改为 HTML_SRC 与 UTIL_SRC 两源都不得出现; 目标串 `' · 点这里可取消'` 仍在 index; `' · 共 '` 改为两源任一出现即可 (现位于 `public/sp-util.js:447` spJobLine 内).
3. 计划B 顺位3 术语断言 (原 6675-6681): 旧串 `'程序目录(兜底)'` 两源都不得出现; 目标串 `'程序目录(回退)'` 改为两源任一出现即可 (现位于 `public/sp-util.js:427` basedir-fallback 文案).

## 2 隔离实测 ([实测])

隔离临时实例: `%TEMP%\t29\run\*` (LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA/TEMP/TMP 全部临时, PORT=8799, PID 13692), 探活 `/` 200. 跑 `BASE=http://127.0.0.1:8799/ node test/setcheck.mjs`: **通过 653 / 失败 5** (改动前 651 / 7).

- 修复的两条断言实测 **OK**: `计划B 顺位1: 双空格间隔号 2 处归一为单空格`, `计划B 顺位3: 兜底 已按术语表改 回退 / 可用`. 07:17 定案断言仍 OK.
- 剩余 5 条失败均为临时实例环境夹具类, 与 T-26 日志同组: 管理审计时间 ts 0/0 一条; 手机 joined 夹具 no-row 四条 (列表封面 36x36 / 已加入签中线 / 多选态摘圈 / 多选格子 .65). 与本次改动无关, 未新增失败.
- 临时实例已停 (13692 已不在), 8799 无监听.

## 3 回归与隔离 ([实测])

- `node test/fwlint.mjs`: 475 文件零全角; `node test/runall.mjs --only=doc`: 6/6; `node --check test/setcheck.mjs`: 0.
- HEAD `3188d06` (T-28 收口文档提交后); 本任务改动未提交 (工作区 M test/setcheck.mjs + 本任务 docs).
- 真实 PID 10724 / 16420 存活, 启动时间未变; 真实 logs 全部未变 (admin-audit 18212 `C6E29767...AA41C`, diag 175501, err 0, tray 131897, out 185656); config 8/8 (未触碰); 临时脚本在 `%TEMP%\t29\*`.

## 4 未做

- 剩余 5 条环境夹具失败 (手机 joined 夹具 + 管理审计时间) 未处理; 本任务改动未提交; 完整全量未跑.
