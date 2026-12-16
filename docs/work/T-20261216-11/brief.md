# T-20261216-11 任务包

状态: current

## 任务编号

T-20261216-11

## 目标

按 `LanShelf 分阶段整改计划` 第 4 阶段第 2 项与设计文档 `docs/decisions/D-20261216-02-frontend-state-ownership.md` 第 6 节 "批次 C": 把 `public/index.html` 的主启动 `(async function init()` (22206-22320 行) 改写为显式调用三个具名函数 `bootShared` / `bootSettings` / `bootHome` 的 `init()`, 让启动序列的三个阶段有明确名字与边界, 行为逐语句等价.

## 背景摘要

设计文档 (T-20261216-10, 四轮验收 PASS) 确认:
- `bootShared / bootHome / bootSettings` 三函数当前不存在; 真实启动是 `(async function init() { ... })()` 一个 async 函数体 (115 行).
- 三个名字对应 init() 内三段可指认的职责: 开头公共段 (adoptThemePref 到 writeThemeCookie), `if (SET_DOC) { ... return }` 设置页段, "以下全部是主页 boot" 到结尾.
- 设计结论: 批次 C 风险最低 (仅改 init() 一个函数体, 不新建文件), 建议先做.

## 允许修改的文件

- `public/index.html` (仅 init() 段及其三段具名函数, 其余行一个字节不动)
- `public/parts.json` 或 `tools/dev/parts.mjs`: 仅当新增顶层函数导致 partlint 不通过时才允许; 优先方案是不新增顶层函数 (见"做法要求")
- `docs/current/ARCHITECTURE.md` (第 7 节补一句启动已显式化)
- `docs/current/CONFLICTS.md` (如发现新冲突则追加, 无则不动)
- `docs/work/T-20261216-11/` 下 `report.md`, `status.md`

## 只读范围

- `server.js`, `src/`, `tray.ps1`, `tray-supervisor.ps1`, `public/app.css`: 只读.
- 其余 `test/` 套件: 只读 (若确有需要改测试, 先在不改测试的前提下跑, 在报告里写清楚为什么).
- 真实 `config/`, `logs/`, 缓存: 绝对只读.
- PID 10724 与 16420: 不得杀, 不得重启.

## 明确排除

- 不改 `SET_DOC` 17 个分支点的任何判断逻辑 (9 个 `if (SET_DOC)`, 4 个 `if (!SET_DOC)`, 4 个混合: 7169/7977/20872/20890).
- 不改 init() 里的调用顺序, 不改任何 await 的时点, 不改 try/catch 的范围.
- 不把 boot 函数拆到新文件 (批次 B/D 才有跨文件的事).
- 不改 `spSync*` 总线, 不改 `parts.json` 生成器口径.
- 不加新依赖, 不引入构建.
- 不提交 git.

## 做法要求 (以设计文档 5.3 与源码为准)

1. 先精读 init() 22206-22320 与它调到的 adoptThemePref (22201), showConfigWarning, applyTheme, writeThemeCookie, updateFindBtns, isSetHash 的定义.
2. 把 init() 的三段改写为具名 async 函数 `bootShared`, `bootSettings`, `bootHome`, `init` 只负责 `await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`.
3. **新增顶层函数会改变 parts.json 的 711 键与 counts (home 74 / set 352 / both 285), 导致 partlint 漏标红** (partlint 规则 1: 主脚本里每个顶层函数必须在 parts.json 有标记). 二选一, 以风险低者为准:
   - (a) 三个函数写成顶层 `async function bootShared/bootSettings/bootHome`, 然后运行 `node tools/dev/parts.mjs` 重生成 `public/parts.json` (确认它能接受), partlint 应变绿; 报告写明新 counts.
   - (b) 三个函数写成 init() 内的嵌套函数 (不影响顶层函数表与 parts.json), 优点是不动 parts.json; 缺点是 init() 体更长, 且三函数的作用域仍共享 init 的闭包 (但行为完全等价).
   优先 (a) 因为三个具名函数应在 `parts.json` 有稳定归属 (设计文档 5.3 的意图就是让它们成为显式名字); 但若重生成 parts.json 会牵动 faultinject 等测试对 names 的假设, 需先核对 `test/faultinject.mjs` 的引用 (它只引用 spGoSettings / adoptThemePref / render, 不涉 boot*).
4. **三函数签名与返回值**: 用 async 函数, 无参数. 原 init() 内所有 `return;` 变成 `return;` 在相应函数内 (bootSettings 里的 `return` 对应设置页段结束; bootHome 内 `if (wantSet) { location.replace('/settings'); return; }` 后无更多语句, 结束即返回). 原 init 里 `try/catch` 不要跨函数移动: 每段内的 try/catch 留在该段.
5. **call 顺序与时点**: `await bootShared()` 必须包含原 22207-22240 全部语句 (含 22213-22233 的 try/catch 与两次 applyTheme, writeThemeCookie); `if (SET_DOC) { await bootSettings(); return; }` 对应 22245-22262 (含 `spApplySec(SP.sec); openSetPage(null, true); spResumeBoot(); return;`); `await bootHome()` 对应 22264-22319 全部 (含 `if (wantSet) { location.replace('/settings'); return; }` 与末尾 load).
6. **游标/注释**: 三函数的注释用 ASCII 标点; 不要写行号锚点. 不改变任何行内注释的语义.
7. 改动后实测: `node -e "new Function(require('fs').readFileSync('public/index.html','utf8').split('<\/script>')[0]...)"` 不可取 (HTML), 改用 `node test/partlint.mjs` (含 tokenize 解析主脚本, 若语法错会报) 与 `node test/fwlint.mjs` / `commentlint` / `runall --only=doc`; 至少跑 `node test/partlint.mjs` 与 `node test/themelint.mjs` 和 `node test/runall.mjs --only=doc`; 若环境允许跑浏览器组 (setcheck / synclive / admsui) 请在报告写明是否实际执行; 不能执行时标注 [读码].

## 已知候选事实 (动手前复核)

- `[读码]` init 在 22206-22320 行; 22207-22240 为公共段; 22245-22262 为 `if (SET_DOC)` 段; 22264-22319 为主页段.
- `[读码]` init 内无模板字面量与反斜杠 (缩进调整安全); 每行 2 空格缩进.
- `[读码]` `adoptThemePref` 是 22201 行顶层函数; `init` 通过 `(async function init() { ... })()` 自调用.
- `[读码]` `parts.json` counts `{home:74,set:352,both:285}`, 711 键; `tools/dev/parts.mjs` 可重新生成.
- `[读码]` partlint 规则 1: 顶层函数漏标 = 红; 规则 2: 幽灵 = 红; counts 不一致只 WARN.
- `[读码]` faultinject 引用 `spGoSettings`, `adoptThemePref`, `render` 的 parts.json 键, 不引用 boot*.

## 验收标准

1. 行为逐语句等价: `init()` 改成三函数调用后, 三段内每条语句的字面与顺序与改造前一一对应 (逐行 diff 可核: 只缩进/包裹变化, 不增删语义语句); `if (SET_DOC)` 两处分流语义不变.
2. 三函数有明确名字 `bootShared`, `bootSettings`, `bootHome` (顶层或嵌套, 报告中写明选择与理由).
3. `node test/partlint.mjs` 通过 (若新增顶层函数则已重生成 parts.json; 若 parts.json 改动, 报告新 counts 与新键).
4. `fwlint` 零全角; `commentlint` 违规不超过 5; `runall --only=doc` 6/6.
5. 若可跑浏览器组 (`setcheck`/`synclive`/`admui` 等), 报告实测结果; 不可跑则写 [推断] 并说明.
6. 真实 `logs/` 5 文件与 `config/` 8 文件前后不变 (`admin-audit.log` 18212 字节 SHA-256 `C6E29767...A41C`); PID 10724/16420 存活未触碰.
7. 未 commit; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`.
8. 回滚快照 `backup/rollback-T-20261216-11/` 中 5 份 (index.html, parts.json, ARCHITECTURE.md, CONFLICTS.md, runall.mjs) 与 MANIFEST 一致.

## 检查命令

```text
node test/partlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
```

(浏览器组按本机实际条件决定是否执行; 若执行, 只跑 setcheck / synclive, 不用真实 8787.)

## 证据要求

- 结论标注 `[实测]`, `[读码]`, `[推断]`, `[文档]`.
- 给出改造后的 init 段逐行 diff (只结构变化) 与三函数所在行号 (符号名优先).
- 报告写明 `parts.json` 变动 (若有) 与新 counts.
- 未做事项写明.

## 基线提交或基线哈希

- HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html`: 1350647 字节, SHA-256 `46892749E553F8C3B4AF7739035F1720D0218E3B0E072422...` (全见 MANIFEST)
- `public/parts.json`: 19835 字节, 711 键, home 74 / set 352 / both 285
- `tools/dev/parts.mjs`: 14225 字节
- 快照: `backup/rollback-T-20261216-11/` (5 份 + MANIFEST.json)
