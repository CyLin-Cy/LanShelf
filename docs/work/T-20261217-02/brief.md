# T-20261217-02 任务包

状态: current

## 任务编号

T-20261217-02

## 目标

修复管理审计与运行日志在桌面端 [全屏 文本区] 退出后残留原生文本选区的问题: 顶栏 `.lg-bar` 禁止文本选择, 两个全屏开关在重画前调用 `spKillSelection()`, 并补可失败的浏览器回归断言.

## 背景摘要

用户 2026-12-17 报告: 管理审计进入 [全屏 文本区], 在标题 "管理审计" 上按住左键向窗口外拖动后松开, 退出全屏, 页面权限清单等无关文字整段变蓝. 根因两层: `.lg-bar` 未设 `user-select:none`; `spAuditFullscreen` / `spLogFullscreen` 重画 `innerHTML` 前未调用现有 `spKillSelection()`, Chrome 将旧选区按文本偏移重挂到新 DOM. 运行日志共用 `spFsBar` 与 `.lg-bar`, 同源. 完整分析与方案见桌面存档 `LanShelf-全屏文本区退出残留选区修复计划-2026-12-17.md` 第七节; 该存档为计划来源, 本任务包为实施事实源.

## 允许修改的文件

- `public/app.css` (保持 LF)
- `public/index.html` (保持 CRLF)
- `test/sbdeskfull.mjs`, `test/README.md`
- `test/syncaliascheck.mjs` (index.html CRLF 行数 21612 -> 21616)
- `test/runall.mjs` (仅 sbdeskfull 说明文字, 如需要)
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261217-02/*`
- `docs/work/T-20261217-01/manager-close.md` (仅清理基线中已存在的 UTF-8 BOM, 不改内容; 验证 bomlint 时发现)

## 只读范围

`public/sp-util.js` (不改输出), `server.js`, `src/`, `config/`, 历史任务包与桌面计划正文.

## 明确排除的事项

- 不改全屏布局, 工具条按钮, 日志与审计数据, 轮询逻辑.
- 不在 `spRenderLog` / `spRenderAudit` 通用重画路径清理选区 (会破坏正文拖选复制).
- 不改 `sp-util.js`, 不新增 index.html 顶层 function.
- 不执行 `git commit` 或 `git push` (用户未明确要求提交); 不跑无参数 `node test/runall.mjs`.

## 已知候选事实

- `[读码]` `public/app.css` `.lg-bar` 规则块 (约 4136 行) 只有布局与背景, 无 `user-select`; `.lg-bar h2` 同. 正文 `.sp-log` 是兄弟节点, 应保持可选中.
- `[读码]` `public/index.html` `spAuditFullscreen` (约 17881 行) 与 `spLogFullscreen` (约 19991 行) 在早退判断后直接改状态并重画, 无选区清理. `spKillSelection` 定义在约 12865 行, 只清 `window.getSelection()` 的 range.
- `[读码]` `public/sp-util.js` `spFsBar` 产出 `<div class="lg-bar">` 为根节点; `.lg-menu` 是其兄弟, 不继承禁选.
- `[读码]` 入口: 常规档按钮 `log-big`/`audit-big`, 全屏工具条退出, Esc, popstate 均调用对应开关函数; 刷新驻留直接恢复状态后首次绘制, 无旧选区.
- `[读码]` `public/index.html` 为 CRLF 21612 行, 顶层 function 658; `public/app.css` 为 LF. `sputilcheck` 钉住 `spEsc(` 169 处与 658 函数, 本任务不触碰.
- `[读码]` `test/sbdeskfull.mjs` 已用 headless Chrome + CDP 打开 `/settings`, 对日志与审计两个分区进出全屏并做高度链断言; 可在同一夹具中补选区断言, 不新增端口或套件.

## 验收标准

1. `.lg-bar` computed `user-select` 为 `none`, 正文 `.sp-log` 仍可选中 (computed 不为 `none`), 且正文内容仍能被程序化 Range 选中.
2. 日志与审计各两个方向: 进入全屏前在正文/标题建立选区后进入, 退出后 `getSelection().rangeCount === 0`; 全屏标题上建立 Range 后退出, `rangeCount === 0` 且选中文本为空.
3. 顶栏内用真实鼠标按下并拖动后 `getSelection().rangeCount === 0` (或选中文本为空).
4. 改前运行新增断言至少一条失败; 改后全部通过, 原高度链断言仍通过.
5. `node test/fwlint.mjs`, `node test/bomlint.mjs`, 定向回归 (含 setcheck / sbrepaint / e2e / sbdeskfull 等) 通过; 文档组通过.
6. 行尾与函数计数保持不变: `index.html` CRLF, `app.css` LF; 顶层函数仍 658, `spEsc(` 仍 169.

## 检查命令

- `node --check test/sbdeskfull.mjs`
- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/runall.mjs --iso --only=sbdeskfull`
- `node test/runall.mjs --iso --only=sbdeskfull,sbrepaint,setcheck,e2e,guardback,widecheck,admui`
- `node test/runall.mjs --only=doc`
- 收尾: `node test/runall.mjs --iso`

## 证据要求

报告写入 `docs/work/T-20261217-02/report.md`, 结论标 `[实测]` / `[读码]` / `[推断]`. 记录改前失败输出, 改后通过输出, 定向与全量结果, 行尾与文件摘要. 验收结论写入 `verdict.md` 或 `manager-close.md`.

## 基线提交或基线哈希

HEAD `daac63a`, 工作区干净; `public/index.html` 21612 行 CRLF, `public/app.css` 4801 行 LF. 桌面计划文档只读, 除非需要补写实施记录.
