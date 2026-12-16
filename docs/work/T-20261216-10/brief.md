# T-20261216-10 任务包

状态: current

## 任务编号

T-20261216-10

## 目标

为 `LanShelf 分阶段整改计划` 第 4 阶段第 2 项 (前端 `bootShared / bootHome / bootSettings` 拆分) 与第 3 项 (同步总线 `SP.sync` 脱离 DOM 与全局 `SP`) 产出**前置结构与状态归属设计**. 本任务**不修改产品代码** `public/index.html` 与 `public/app.css`, 交付物是设计文档.

## 背景摘要

- T-20261216-08 前置评估结论: `bootShared / bootHome / bootSettings` 三个函数在 `public/index.html` 中并不存在. 真实启动序列是文件末尾的 `(async function init()` 加若干具名 IIFE; 主脚本是单层 IIFE 内 1029 个顶层声明, 302 个函数不触达 DOM/`SP`/`state`/storage/`fetch`, 408 个触达. 由此确认: 按计划原文 "不要先按 `parts.json` 把函数机械搬到多个文件" 的要求, 前端拆分必须先有状态归属设计.
- 计划原文第 4 阶段顺序: "1. 服务端先拆配置, 会话, 缓存策略, 任务注册和生命周期; 2. 前端再拆 `bootShared / bootHome / bootSettings`; 3. 同步总线脱离 DOM 和全局 `SP`; 4. 托盘监督器从 WinForms UI 中抽离; 5. 最后删除旧兼容路径."
- 服务端第 1 项 (T-20261216-03/04/05/07/08) 与第 4 项 (T-20261216-09) 已完成并验收. 剩余第 2, 3, 5 项都依赖本设计.

## 允许修改的文件

- `docs/decisions/D-20261216-02-frontend-state-ownership.md` (新增, 设计文档本体)
- `docs/current/ARCHITECTURE.md` (第 7 节前端边界补一条指向设计文档的引用)
- `docs/current/CONFLICTS.md` (如设计过程中发现新的文档与源码冲突, 追加 C 行; 无新冲突则不动)
- `docs/work/T-20261216-10/` 下的 `report.md`, `status.md`
- 不修改其他任何文件.

## 只读范围

- `public/index.html` 全文只读. 不得编辑一个字节.
- `public/app.css`, `public/parts.json` 只读.
- `tools/dev/parts.mjs` 只读 (理解生成器口径).
- `test/` 下全部套件只读.
- `server.js`, `src/`, `tray.ps1`, `tray-supervisor.ps1` 只读.
- 真实 `config/`, `logs/`, 缓存目录只读.
- 运行中 PID 10724 与 16420: 不得杀, 不得重启.

## 明确排除

- 不改任何产品代码 (`public/`, `server.js`, `src/`, `tray*.ps1`).
- 不新增测试文件 (设计任务不产出行为变更; 若需要验证统计数字, 用一次性脚本, 产物放系统临时目录并在报告中说明已清理).
- 不改 `package.json`, 不改任何 lint 基线.
- 不引入构建工具 (当前项目零构建, 前端是单文件 + 原生脚本).
- 不删除 `public/parts.json` 或改其生成口径.
- 不提交 git.

## 已知候选事实 (均需在动手前复核)

- `[读码]` `public/index.html` 1350647 字节, 总行 22324, 非空行 21279.
- `[读码]` 主脚本 `<script>` 起于 857 行, 主脚本 IIFE 闭于 22320 行.
- `[读码]` `SP` 对象字面量定义在 8787 行, 闭于 8864 行. 对字面量表达式求值取 `Object.keys` 得**声明**的顶层字段 23 个 (`cfg`, `admin`, `sec`, `thumb`, `search`, `log`, `audit`, `dlg`, `dir`, `view`, `size`, `hideSystem`, `browse`, `multi`, `lp`, `sel`, `selAnchor`, `inputMode`, `add`, `auth`, `adm`, `sess`, `sync`); 其中 `selAnchor` 与 `inputMode` 与 `sel` 同行声明 (`sel: [], selAnchor: null, inputMode: 'pointer',`), 按行首缩进取键的正则会漏. 源码中另出现 13 个 `SP.<name>` (`acc`, `covercfg`, `playcfg`, `searchCfgSig`, `jobs`, `foldersSig`, `browseSig`, `usersSig`, `showHidden`, `viewHost`, `hintCounted`, `admTarget`, `admUnit`), 是运行时挂到 `SP` 上的属性. 去重后**源码引用的 `SP.<name>` 共 36 个** (23 + 13). 设计文档的状态归属表必须同时覆盖 23 个声明字段与 13 个动态属性, 并标注哪一类.
- `[读码]` `SP` 引用次数最高的是 `SP.cfg` (146 处), `SP.browse` (106), `SP.sync` (96), `SP.add` (70), `SP.thumb` (63), `SP.admin` (59).
- `[读码]` `SP.sync` 有 14 个子字段 (`specs`, `gen`, `timer`, `tickMs`, `dedup`, `testFreeze`, `conn`, `connState`, `stopped`, `connSeq`, `retryMs`, `retryTimer`, `renderQ`, `dirtyAt`), 全在 `SP` 字面量内声明.
- `[读码]` 名字以 `spSync` 开头的顶层函数 33 个, **全部位于主脚本内** (从 8047 行的 `spSyncIdx` 到 17444 行的 `spSyncSecTitles`); 其中 32 个集中在 8947-9806 行的总线段, `spSyncIdx` 在守卫段, `spSyncSecTitles` 在分区段.
- `[读码]` `SP.sync` 总线所在区域 (约 8940-9820 行) 有 15 处 DOM 查询 (`document.querySelector`, `document.getElementById`, `document.activeElement`), 集中在 `spSyncRenderHeld` / `spSyncRenderFocusTimeout` / `spSyncClearAllDirty` / `spSyncWatchDirty` 4 个函数内 (不是 `spSyncRenderFlush`).
- `[读码]` `SEC_CONTAINERS` 在 9082 行定义, 是同步总线与 DOM 的桥: 键为 `cache`, `search`, `play`, `admin`, `log`, `folders`, `users` (7 个), 值为对应容器选择器数组.
- `[读码]` `SP_SECS` 在 17417 行, 9 个分区: `cue`, `folders`, `users`, `thumb`, `cache`, `play`, `search`, `log`, `admin`.
- `[读码]` `public/parts.json` 由 `tools/dev/parts.mjs` 生成, 统计口径是 "对函数体的静态引用图闭包": 顶层 1029 个声明中, 646 个行首 `function` 与 64 个行首 `async function` 合计 710; 但 `toast` 定义在同一行的中途 (`let toastTimer = 0;function toast(msg, ms) {`, 7434 行), 行首正则数不到它. 含同行声明后顶层函数声明共 711 个, 与 `parts.json` 的 711 个键完全一一对应 (文件有而 `parts.json` 无: 0; `parts.json` 有而文件无: 0); `parts.json` 的 counts `{home: 74, set: 352, both: 285}` 合计 711. 设计文档若引用 "710/711" 须写明这个口径差异.

## 设计文档必须包含的内容

1. **事实基线章节**: 用脚本实测的数字 (顶层声明数, 函数数, `SP` 字段数, 各字段引用次数, `SP.sync` 字段数, DOM 触达点位置). 每个数字注明测量脚本口径, 可复算.
2. **状态归属表**: 对 `SP` 的每个顶层字段, 写清: 拥有者 (哪个域), 主要读方, 主要写方 (用函数名而非行号), 生命周期 (文档级 / 页面级 / 分区级 / 请求级), 是否进持久化 (localStorage / sessionStorage / 服务端配置).
3. **依赖方向图**: 用 ASCII 文本画出 "启动序列 -> 分区进入 -> 数据拉取 -> 渲染" 与 "SSE -> 总线 -> spec -> 渲染" 两条链, 标注每个环节读写哪些 `SP` 字段.
4. **可安全拆分的边界**: 基于引用图, 指出:
   - 哪些函数是纯的 (不触达 DOM/`SP`/`state`/storage/`fetch`), 可直接搬进新文件而无需改签名;
   - 哪些函数与 `SP.sync` 强耦合 (需先做总线解耦);
   - 哪些函数与 `SET_DOC` 双宿主有关.
5. **分批迁移计划**: 至少给出 3 个候选批次 (例如: 批次 A 纯工具函数 -> 新模块; 批次 B 总线核心 -> 新模块 + 注入 DOM 适配层; 批次 C boot 序列显式化). 每批写: 前置条件, 改动文件, 等价性验证方法, 风险与回滚.
6. **不建议动的部分**: 明确列出哪些不适合拆 (例如单函数 172 行的 `renderSubMenu` 与 DOM 结构强绑定), 并给出理由.
7. **对 `parts.json` 的口径说明**: 说明它在后续拆分中的角色 (定位工具, 不是事实源), 以及是否建议更新.
8. **决策记录格式**: 落在 `docs/decisions/D-20261216-02-frontend-state-ownership.md`, 带 `状态: current`, `日期`, `决策编号`, `背景`, `决定`, `影响`, `验证` 字段, 与既有 `D-20261216-01-plan-name.md` 同格式.

## 验收标准

1. 设计文档落盘 `docs/decisions/D-20261216-02-frontend-state-ownership.md`, 含上述 8 节内容.
2. 所有统计数字可复算: 报告中给出测量脚本的存放位置 (临时目录) 或复算命令; 数字与当前 `public/index.html` 一致.
3. 状态归属表覆盖 `SP` 全部 36 个顶层字段, 无遗漏; `SP.sync` 的 14 个子字段单独列表.
4. 依赖方向图与实际代码调用关系一致 (抽查 3 条以上调用链, 写明函数名与所在段落).
5. 迁移批次每批都有 "等价性验证方法" 与 "回滚路径", 不能只写"跑测试".
6. 未修改 `public/index.html`, `public/app.css`, `public/parts.json`, 任何测试文件, 任何后端文件. 仓库内唯一新增/修改是允许列表内的文档.
7. `node test/fwlint.mjs` 零全角; `node test/runall.mjs --only=doc` 6/6; `node test/commentlint.mjs` 违规数不超过基线 (5 处).
8. 不执行 git add / commit / push; 不写真实 config / logs / 缓存; 不碰 PID 10724 与 16420.
9. 若在设计中确认 `public/index.html` 头部注释, `README.md` 或其他当前文档与源码有新冲突, 追加到 `CONFLICTS.md` 并在报告中列出; 无新冲突则明确写"无".

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
node test/commentlint.mjs
git diff --stat -- public/ server.js src/ tray.ps1 tray-supervisor.ps1
git status --porcelain -- docs/
```

注意: 涉及 `tray.ps1` 的 `git diff --check` 在 CRLF 文件上有假阳性 (见 `docs/work/T-20261216-09/manager-close.md`), 本任务不改 `tray.ps1` 可忽略.

## 证据要求

- 结论标注 `[实测]`, `[读码]`, `[推断]` 或 `[文档]`.
- 每个统计数字写明来源 (脚本或命令) 与实测值.
- 设计判断 (哪些可拆, 哪些不可拆) 必须给出源码证据 (函数名, 引用次数, 具体代码形态), 不能只凭 "经验".
- 报告写明发现的新冲突 (如有) 与未覆盖范围.

## 基线提交或基线哈希

- HEAD: `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html`: 1350647 字节
- `public/app.css`: 402591 字节
- `public/parts.json`: 19835 字节
- `tray.ps1`: 777 行, 40496 字节 (T-20261216-09 后)
- `tray-supervisor.ps1`: 19176 字节 (T-20261216-09 新增)
