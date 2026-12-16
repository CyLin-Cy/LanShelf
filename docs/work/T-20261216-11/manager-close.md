# T-20261216-11 管理者结案

结案时间: 2026-12-16 08:54 +08:00

结案角色: 本仓库管理员(管理者)

依据: 第二轮独立验收者 verifier-17 的 `verdict.md` 结论 `PASS`, 0 阻断 (第一轮 verifier-16 的 1 项文档阻断已消除, 代码未动).

## 结案结论

- T-20261216-11 结案. `LanShelf 分阶段整改计划` 第 4 阶段第 2 项的预备 (设计文档第 6 节批次 C) 已实施: `public/index.html` 的主启动 `(async function init()` 改写为三个嵌套具名 async 函数 `bootShared` / `bootSettings` / `bootHome` 加 3 行显式调度 (`await bootShared(); if (SET_DOC) { await bootSettings(); return; } await bootHome();`). 行为逐语句等价.
- 等价性经两轮独立验收: 原 init 体 113 行与新三函数体 113 行去缩进后 0 差异 (每行恰为原行 +2 空格), 去注释 token 635/635 序列相同; 三函数括号净计数 0/0/0; 唯一 `await fetch` 位于 bootShared (async); 三处 `return` 对应原 `if (SET_DOC)` 内, 原 `if (wantSet)` 内, 与 init 结束; `vm.Script` 编译主脚本通过.
- 选择嵌套函数而非顶层函数: 顶层函数表与 `parts.json` 保持 711 键 / 74-352-285 不变 (`analyze()` 8 轮, `buildManifest` 与磁盘 parts.json 深度相等), `partlint` 3 项 0 违规; 代价是三函数不在 `parts.json` 清单里, 后续若需提升为顶层函数 (例如批次 B 拆到新文件) 时再改清单.
- 最终实测 (verifier-17 复跑): `partlint` 3 项 0 违规; `fwlint` 373 文件零全角; `commentlint` 111 文件违规 5 处 (全为既有项, 新区域零违规, 单独 exit 1 为既有语义); `runall --only=doc` 6/6; `themelint` 10 项; `versionlint` 1.10.1; `docacheck` 36/0; `synclive` 120/0. lead 另跑 `setcheck` 对照: 修改版与快照版在同一空数据目录下同为 652 通过 / 6 失败 (6 条为空数据环境固有, 与改动无关).
- 文件: `public/index.html` 1351419 字节 (原 1350647, +772), 22336 行 (原 22324, +12), SHA-256 `4AB4DA75CF139CCE6A3CE41BA2FF2534F1123BDA19382976A9E9107A2C52465F`; 前缀 1-22205 与 `</script>` 之后后缀与快照逐字节相同; CRLF 保持, 无 BOM. 未改 `public/parts.json`, `tools/dev/parts.mjs`, 测试, `server.js`, `src/`, 托盘.
- 文档: `ARCHITECTURE.md` 第 7 节新增 T-11 一行并修订 T-10 指向行 (标注三函数为 T-10 基线时不存在, T-11 已改写, 见本节上一条; 去除行号锚点); 设计文档 `D-20261216-02` 头部加实施记录一行 (其余数字为 T-10 基线读数); `report.md` 含 r1 审查与 "验收后修订" 一节.
- 隔离: 真实 `logs/` 5 文件未变 (`admin-audit.log` 18212, SHA-256 `C6E29767...A41C`); `config/` 8 文件未变; PID 10724 与 16420 存活未触碰; 临时起过的 8799 服务与对照服务均已关闭; HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未提交.

## 历史结论

- r1 verifier-16: RETURN, 唯一阻断为 `ARCHITECTURE.md` 第 7 节 T-10 旧行与现状矛盾, 其明确写 "代码本身零缺陷, 无需改代码". 备份 `verdict-r1-return.md`.
- r2 verifier-17: PASS. 剩 2 条非阻断小项 (设计文档历史标注已按建议补上; report/status 文件数与时点为时点值).

## 观察项 (不阻断)

- 三函数为嵌套函数, `parts.json` 看不到它们; 设计文档 5.3 "让三函数成为显式名字" 已满足到 "可读可查" 层, 未到 "清单可见" 层. 若后续批次 B 要把 boot 段迁到独立文件, 需要同时把它们提升为顶层并在 `parts.json` 里补条目 (并重生成 counts).
- `setcheck` 对空数据目录的 6 条失败是环境固有, 不是回归; 以后在全新临时数据上跑 setcheck 应知道这 6 条.
- `commentlint` 单独运行 exit 1 (低于基线) 是既有语义.

## 对 LanShelf 分阶段整改计划的影响

- 第 4 阶段 5 项现状: 第 1 项 (服务端五模块) 完成; 第 2 项 (前端 boot 拆分) 的批次 C 完成 (三段已显式化并联调, 但仍在同一文件/同一 init 内, 跨文件迁移未做); 第 3 项 (同步总线脱离 DOM 与全局 SP) 未开始 (批次 B); 第 4 项 (托盘监督器) 完成 (T-09); 第 5 项 (删旧兼容) 未开始.
- 设计文档的批次 A (纯工具 -> 新文件) 与批次 B (总线解耦) 可接着做.

## 下一任务决定

管理者决定: 继续第 4 阶段第 3 项, 立 `T-20261216-12` 做批次 B 的第一步 - **同步总线 DOM 适配器注入 (不迁移 SP.sync 字段)**:
- 依据设计文档 4.3 与 5.2: 总线内直接触达 DOM 的只有 4 个函数 10 行 (`spSyncRenderHeld` 3 行, `spSyncRenderFocusTimeout` 4 行, `spSyncClearAllDirty` 2 行, `spSyncWatchDirty` 1 行), 其余 28 个 `spSync*` 零触达.
- 第一步只把 4 个函数里的 `document.activeElement` / `document.querySelector` / `getElementById` / `querySelectorAll` 访问改为经一个注入的 DOM 适配对象 (`SyncDom`: `activeElement()`, `querySelector(sel)`, `querySelectorAll(sel, root)`, `getElementById(id)`, `getBody()` 之类按实际用到的最小集), 默认实现指向 `document`; 这样 4 个函数体内不再出现 `document`, 总线核心 (8940-9820) 对 `document` 的依赖归零, 为后续同文件拆出/跨文件拆出铺路.
- 不改 `SP.sync` 字段, 不改总线行为与任何测试断言; `synclive` 120/0 与 `setcheck` 对照应保持. 若发现适配化后行为难以保证等价 (例如 focus/blur 时序), 允许只做 `spSyncWatchDirty`/`spSyncClearAllDirty` 两个不涉焦点的函数并把结论与剩余项写进报告.
- 详细 brief 由 lead 在 T-20261216-12 任务包中给出.

## 未做事项

- 未执行 git 提交或推送; 未改真实配置, 真实缓存或运行中服务; 浏览器组除 synclive/setcheck 对照与 docacheck 外未逐支复跑.
- 既有 `CONFLICTS.md` 中 open 项未处理.
