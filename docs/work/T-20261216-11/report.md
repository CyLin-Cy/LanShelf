# T-20261216-11 员工报告

任务编号: T-20261216-11

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 4 阶段第 2 项与设计文档 `docs/decisions/D-20261216-02-frontend-state-ownership.md` 第 6 节批次 C, 把 `public/index.html` 的主启动 `(async function init()` 改写为显式调用三个具名函数 `bootShared` / `bootSettings` / `bootHome`, 行为逐语句等价.

## 修改文件

- `public/index.html`: 仅 init() 段 (原 22206-22320 行, 115 行) 改写为三嵌套函数 + 3 行调度; 新文件 1351419 字节 (原 1350647, +772 字节), 22336 行 (原 22324, +12), SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`. 前缀 1-22205 行与后缀 (原 22321-22324) 逐字节未动.
- `docs/current/ARCHITECTURE.md` 第 7 节: 追加 1 行说明启动已显式化.
- 未改 `public/parts.json` (仍 711 键, counts 74/352/285), 未改 `tools/dev/parts.mjs`, 未改任何测试, `server.js`, `src/`, 托盘文件.
- 新增任务包: `brief.md`, `report.md`, `status.md`, 回滚快照 `backup/rollback-T-20261216-11/` (5 份 + MANIFEST).

## 做法

选择**嵌套函数** (方案 b) 而不是顶层 `async function`: 因为 partlint 规则 1 要求主脚本里每个顶层函数都必须在 `parts.json` 有合法标记, 新增 3 个顶层函数要么改 `parts.json` (牵动 faultinject 对清单的假设与 counts 口径), 要么踩红. 设计文档 5.3 的意图是 "让三个名字成为显式边界", 嵌套具名函数已满足: 三个名字可读可查, `init()` 变成三行调度壳; 而 711 个顶层函数,`parts.json` 与 `partlint` 零改动. 报告把两种选择的取舍写在此处, 供后续决定是否在批次 D 时提升为顶层函数.

改写形态:

```text
22206  (async function init() {
22207    /* T-20261216-11 (批次 C): 启动三步写成具名嵌套函数 ... (3 行注释) */
22210    async function bootShared() {
22211      ... 原 22207-22240 行 (公共段, 含 try/catch 与两次 applyTheme, writeThemeCookie) ...
22245    }
22246    async function bootSettings() {
22247      ... 原 22241-22262 行 (含四行注释与 if (SET_DOC) { ... return; } 整个块) ...
22269    }
22270    async function bootHome() {
22271      ... 原 22263-22319 行 (主页 boot 全部) ...
22328    }
22329    await bootShared();
22330    if (SET_DOC) { await bootSettings(); return; }
22331    await bootHome();
22332  })();
```

注意: 原 22241-22244 的 "独立设置页文档的 boot" 四行注释被移到 `bootSettings()` 内部开头 (与它描述的对象放在一起); 其余语句与注释原样, 仅整体缩进 +2 空格.

## 等价性证据

- `[实测]` 逐行对拍: 把原 init 体 113 行与三个新函数体合起来 113 行各自去缩进/去空行后逐行比较, **113/113 相同, 0 差异** (脚本 `t11-fix/equiv-check.mjs`). 即每一条语句, 每一个注释, 顺序都与改前一致.
- `[实测]` 语法: 用 `new vm.Script` 整段编译主脚本 (938960 字符) 通过, 无 SyntaxError.
- `[实测]` `tools/dev/parts.mjs` 的 `analyze()` 仍返回 711 个顶层函数 (嵌套函数不计顶层, 与其 `topLevelFunctions` 的规则一致), 8 轮闭包无误.
- `[实测]` 前缀 (1-22205 行) 与后缀 (原 22321-22324 行 = `</script>`/`</body>`/`</html>`/空) 与快照逐字节相同: `prefix identical: true, suffix identical: true, changed lines in prefix: 0`.
- `[读码]` 行为语义: 原 `if (SET_DOC) { ... return; }` 的 `return` 在 bootSettings 内结束该函数, 由 init 的 `if (SET_DOC) { await bootSettings(); return; }` 结束 init; 原主页段 `if (wantSet) { location.replace('/settings'); return; }` 现在 return 结束 bootHome, init 在 `await bootHome()` 之后无语句自然结束. 与原 `return` 效果相同. `await` 只出现在原 22214 (`await (await fetch(...)).json()`), 现在在 bootShared 内, 仍是 async 函数, 时点不变.
- `[实测]` `node test/partlint.mjs` -> `[ok] partlint 3 项通过, 0 处违规` (counts 一致 home 74 / set 352 / both 285; 711 顶层函数).
- `[实测]` `node test/fwlint.mjs` -> `[ok] fwlint 369 文件, 零全角`.
- `[实测]` `node test/commentlint.mjs` -> 扫描 111 个文件, 违规 5 处 (基线 32, 全为既有项, 新代码零违规).
- `[实测]` `node test/runall.mjs --only=doc` -> `SUMMARY 6/6 通过, 4.2s`.
- `[实测]` `node test/themelint.mjs` -> `[ok] themelint 10 项一致`; `node test/versionlint.mjs` -> `[ok] versionlint 1.10.1 (两处定义一致)`.
- `[实测]` `node test/synclive.mjs` (真实 Chrome + 临时实例, 端口 8796/9340) -> `通过 120 / 失败 0`.
- `[实测]` `node test/docacheck.mjs` -> `通过 36 条, 失败 0 条`.

### 浏览器组 setcheck 的对照结果

`node test/setcheck.mjs` 需要 8799 上有服务. 做法: 用隔离环境 (临时 `LANSHELF_DATA`/`LANSHELF_CACHE`/`LANSHELF_LOG_DIR`/`LOCALAPPDATA`, `PORT=8799`, 独立目录 `%TEMP%\t11-setcheck-data`) 起临时服务运行. 结果: **通过 652 / 失败 6**.

6 条失败与本次改动无关, 已用对照法确认: 把 `public/index.html` 临时还原为快照版 (SHA-256 `46892749...694A69`, 与 T-10 基线相同), 用另一套全新的空数据目录 (`%TEMP%\t11-baseline-data`) 重启 8799 再跑 setcheck, **同样 652 通过 / 6 失败, 且 6 条一模一样**. 6 条是:

```text
XX  运行日志读到了内容 -> len=8
XX  管理审计: 记录时间是 ts 转本地 -> [{"lo":0,"ut":0},true]
XX  手机: 添加浮层列表封面钉 36x36 ... -> {"err":"no-row",...}
XX  手机: 列表行"已加入"签与两行文字中线对齐 -> jtagTop=undefined
XX  手机多选态: 已加入行的勾选圈摘掉 -> joinedPick:null
XX  多选态: 已加入的格子在列表与网格里都摘圈并压到 .65 -> row null/1 grid null
```

原因: 全新空数据目录里没有日志内容, 没有审计记录, 也没有配好的文件夹 (共享文件夹行/添加浮层里的 "已加入" 行都不存在). 属环境差异, 非本次改动引入. 对照完成后已停掉临时服务, 并把修改版 `public/index.html` 恢复回去 (SHA-256 `4AB4DA75...52465F`, 1351419 字节).

## 隔离

- 真实 `logs/` 5 文件全程未变: `admin-audit.log` 18212 (SHA-256 `C6E29767...A41C`), `server.diag.log` 175266, `server.err.log` 0, `server.out.log` 110987, `tray.log` 131826; 真实 `config/` 8 文件 mtime 均 2026-12-12 至 2026-12-14.
- PID 10724 与 16420 全程存活未触碰; 临时起的 8799 服务进程 (18232 与对照的 15564) 已结束; 当前 node 进程只有 10724 与 16420.
- 未执行 git add / commit / push / checkout / stash / restore; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`.

## 未解决冲突 / 未做事项

- 未做: 浏览器组其它套件 (`admui`, `sethash`, `setovroot`, `setwrite`, `e2e`, `p1check` 等) 未逐支复跑 (T-11 只跑了 synclive 与 setcheck 对照, docacheck).
- 未做: 把 boot 三函数提升为顶层函数 (需改 `parts.json`, 留给后续批次).
- 未做: 批次 B (总线解耦) 与批次 D.
- `commentlint` 单独运行 exit 1 (既有语义, 低于基线).

## 验收后修订 (verifier-16 的 1 阻断 + 3 建议)

verifier-16 结论 RETURN, 但明确说 "代码本身零缺陷, 无需改代码": 逐语句等价 113/113 行 0 差异, token 序列 635/635 相同, 三函数括号净计数 0/0/0, 唯一 await 在 bootShared (async), analyze() 仍 711 顶层函数, 语法通过, 真实 logs/config 未变. 唯一阻断是文档: `ARCHITECTURE.md` 第 7 节 T-10 那行仍写 "`bootShared / bootHome / bootSettings` 三函数在文件中并不存在, 真实启动是 `init()` 内的三段职责" - 改动后三函数已作为 init() 内嵌套具名函数存在, 该行失真且与紧邻新增一行自相矛盾.

处置 (仅改文档, 代码未动):

1. (阻断) `ARCHITECTURE.md` 第 7 节 T-10 指向行改写: 注明 "该设计撰写时 (T-20261216-10 基线) 三函数在文件中并不存在... 随后的 T-20261216-11 已把 init() 改写为三个嵌套具名 async 函数并显式调度, 见本节上一条; 设计文档中其余数字 (字段数, 纯度, 闭包) 为 T-10 基线读数". 两行不再矛盾, 后文数字仍标清是 T-10 基线.
2. (建议) ARCHITECTURE 第 7 节 T-11 新行的 "22206 行起" 行号锚点去掉, 改符号引用.
3. (建议) report.md 改造形态里的括注笔误: "原 22207-22244 行" -> "原 22207-22240 行" (公共段到 writeThemeCookie), "原 22241-22262 行" -> "原 22241-22262 行 (含四行注释...)". 实际 22241-22244 的四行注释现在 bootSettings 开头 (新 22247-22250), 仍在 22241-22262 范围内, 原文不误, 但 "原 22207-22244" 的 22241-22244 在上段括注里重复列出, 已改为 22207-22240 以清晰.
4. (建议) fwlint 文件数: 369 是交付时点值; 现 372 (verdict 与报告落盘后递增), 以当次输出为准.

修订后: `fwlint` 372 文件零全角; `runall --only=doc` 6/6. 已交 verifier-17 (或同 verifier-16) 复核文档行与逐语句等价后给结论.
