# D-20261216-03 同步总线 `SP.sync` 子字段迁出方案评估

日期: 2026-12-16

状态: current (评估文档, 未改动任何产品代码)

决策编号: D-20261216-03

任务编号: T-20261216-13

实施记录 (方案 B 第一步): T-20261216-15 已把代码层 93 处 SP.sync 改名 SyncBus (字节数不变), SP 内 sync: SyncBus, 保留为兼容别名; SP.sync === SyncBus 经 vm 确认, synclive 120/0. 第 3 节所述 93 处替换已完成; 删除别名与注释清理属 5.2 第 5 步.

实施记录 (方案 B 收官): T-20261216-20 已删除 `SP` 字面量内 `sync: SyncBus,` 别名并清理注释 5 处 `SP.sync` 字样; 源码与测试统一经 `SyncBus` 读写; 详见 `docs/work/T-20261216-20/report.md`.

实施记录: T-20261216-14 已按第 5 节实施 方案 A (const SyncBus 位于 8792 行起, SP 内 sync: SyncBus 在 8868 行; SP.sync === SyncBus 经 vm 求值确认; synclive 120/0). 第 5 节第 5 条的 "sync: SyncBus 出现 1 次" 已满足.

依据: `docs/decisions/D-20261216-02-frontend-state-ownership.md` 第 5.2 节第 1 步; `docs/work/T-20261216-13/brief.md`

## 1. 背景与目标

T-20261216-12 已把总线 4 个直接触达 DOM 的函数改为经 `const SyncDom` 适配器 (设计 5.2 第 2 步). 本评估针对 5.2 第 1 步: 把 `SP.sync` 的 14 个子字段从 `SP` 字面量搬到一个独立对象 (下文称 bus state), 让总线拥有自己的状态容器; 目标是**零行为变化**, 且迁移可机械核对.

不做的: 5.2 第 3/4/5 步 (`SEC_CONTAINERS`/`SEC_RENDER` 注入, `SP.admin` gate 注入, apply 回调), 以及跨文件拆分.

## 2. 事实基线 (对当前 public/index.html, token 口径)

口径: `tools/dev/parts.mjs` 的 `tokenize()`; 数 `SP` `.` `sync` 序列. T-12 后 `SP.sync` 字面量仍在 8787-8864 行 (`sync: {` 在 8848, 闭于 8863).

- `SP.sync` token 出现 **93 次** (与 T-10 设计 3.1 的 sync 行 r=93 一致); 分布在 **26 个归属**: 25 个 `spSync*` 函数 + **1 个非 spSync 函数 `spLoadJobs`** (3 次, 读 `specs.jobs` 相关).
- 26 个归属 (次数降序, 合计 93): spSyncConnect 18, spSyncRegisterSpecs 12, spSyncDisconnect 7, spSyncScheduleRetry 7, spSyncStop 7, spSyncLeave 4, spSyncRun 4, **spLoadJobs 3** (唯一非 spSync* 归属), spSyncCatchUp 3, spSyncInvalidate 3, spSyncStart 3, spSyncTick 3, spSyncKick 2, spSyncRenderFocusTimeout 2, spSyncRenderQueue 2, spSyncRenderRelease 2, spSyncRestart 2, spSyncAuthLeave 1, spSyncClearAllDirty 1, spSyncClearDirty 1, spSyncDedupFetch 1, spSyncFrozen 1, spSyncMarkDirty 1, spSyncPause 1, spSyncReg 1, spSyncRenderFlush 1.
- 14 子字段的读写拆分 (T-10 设计 3.3, token 口径): w 共 30, r 共 62, 另 1 次裸 `SP.sync` 读 (共 93). 写点分布: specs (spSyncReg 1), gen (spSyncLeave, spSyncStop), timer (spSyncStart, spSyncStop), dedup (spSyncTick, spSyncKick, spSyncRestart, spSyncStop, spSyncCatchUp, spSyncInvalidate), conn (spSyncDisconnect, spSyncConnect), connState (spSyncDisconnect 1, spSyncConnect 3), stopped (spSyncConnect 1), connSeq (spSyncDisconnect 1, spSyncConnect 1), retryMs (spSyncAuthLeave 1, spSyncConnect 3), retryTimer (spSyncDisconnect 1, spSyncScheduleRetry 2), renderQ (spSyncRenderQueue 1), dirtyAt (spSyncMarkDirty 1, spSyncClearAllDirty 1). 只读: tickMs (spSyncStart), testFreeze (spSyncFrozen).
- 函数外 (顶层代码) 对 `SP.sync` 的引用: 注释里的说明 (8935 行标题等) 与 T-12 的 `SyncDom` 无关; 代码级没有顶层对 `SP.sync` 的直接读写 (token 归属只落在函数里). 另有 `spLoadJobs` 读 `specs.jobs.lastSig` / 触发 `spSyncRestart('jobs')` 等.
- 测试对 `SP.sync` 的直接依赖 (不算源码文本断言): `test/synclive.mjs` 在页面里 `EV("SP.sync.connState === 'open'")`, `SP.sync.specs.sess.active`, `SP.sync.specs.covercfg.active`, `SP.sync.specs.playcfg.active`, `SP.sync.specs.everything.lastRun`, `SP.sync.renderQ.cache`; `gracetailcheck.mjs` 的 EV 读 `SP.sync.stopped` / `connState` / `retryTimer` / `conn`. 即 **测试把 `SP.sync.<x>` 当稳定入口直接读**, 迁移后必须保留这个访问路径 (或同步改测试, 但那是行为面变更).
- `SP` 字面量注释 (8847) 写明 "字段与第 5 节冻结清单同名, 不得改名或挪进闭包".

## 3. 方案选项

### 方案 A: 顶层独立对象 + 在 `SP` 上保留 `sync` 引用 (别名)

- 把 `sync: { ...14 字段... }` 从 `SP` 字面量删去; 在 `SP` 之前 (或紧邻) 定义 `const SyncBus = { specs: {}, gen: 0, timer: 0, tickMs: 250, dedup: {}, testFreeze: false, conn: null, connState: 'closed', stopped: false, connSeq: 0, retryMs: 1000, retryTimer: 0, renderQ: {}, dirtyAt: {} };`; 然后在 `SP` 字面量里 `sync: SyncBus,`.
- 效果: 所有 93 处 `SP.sync.<x>` **一行不改**; `SyncBus` 与 `SP.sync` 是同一对象 (不是副本); 测试里 `SP.sync.*` 照常可用; 总线的状态所有权名义上归 `SyncBus`, `SP` 只挂引用.
- diff: `SP` 字面量 16 行 (14 字段 + 注释) 移出 + 新增 `const SyncBus = {...}` 16 行 + `sync: SyncBus,` 1 行; 再加 1-2 行注释. 约 35 行的局部改动, 其余全文件 0 变化.
- 风险: 极低. 注意 `SP` 字面量之前不能有依赖 `SP` 的求值; `SyncBus` 字面量只含字面量值 (`{}` / 0 / '' / false / null / 1000 / 250), 不依赖任何运行时外部量, 求值安全. `SyncBus` 是新的顶层 `const` (不是顶层 function), `parts.json` 711 键与 partlint 不变.
- 后续: 想真正 "脱离 SP" 时, 再把 93 处 `SP.sync.` 机械替换为 `SyncBus.` (或局部别名 `const SYNC = SyncBus` 放进每个函数), 那时是一步纯文本替换 + 全测试回归 + synclive 真浏览器验证; 可分函数小步做 (先改 1 个函数, 跑 synclive, 再下一批).

### 方案 B: 直接改名 `SP.sync` -> `SyncBus` (93 处一次替换)

- 立即把 93 处全部换成 `SyncBus`; `SP` 上不再有 `sync`.
- 效果: 总线完全脱离 `SP`, 但测试里 10+ 处 `EV("SP.sync...")` 会挂 (synclive 5 处, gracetailcheck 4 处以上), 需同步改那些测试 (或保留 `SP.sync = SyncBus` 兼容别名, 那就退化成方案 A + 替换).
- 风险: 中. 93 处替换可脚本化, 但 `SP.sync` 在字符串/模板中的出现 (测试里的 EV 字符串,注释 "SP.sync" 字样) 不能误伤; 且注释里多处提到 `SP.sync` 名字, 改名后文档-源码一致性需要一并处理. 一次换 93 处 + 改 10+ 测试断言, 单任务内回归面大.

### 方案 C: 工厂函数注入 `createSyncBus(deps)` (完全脱离全局)

- 做成 `const bus = createSyncBus({ SyncDom, SEC_CONTAINERS, SEC_RENDER, isAdmin })`, 再让 33 个 spSync* 函数经参数或闭包引用 bus. 这是 5.2 第 1+3+4 步的合并终态.
- 风险: 高. 33 个函数签名 (或作用域) 全改, 且它们被模块级顶层代码与其他函数交叉调用 (spSyncKick 8 处调用等), 还要动 SEC_CONTAINERS / gate; 超出 "零行为变化" 的最小步. 不建议现在做.

## 4. 推荐

**推荐方案 A**, 并把方案 B 的 93 处替换拆成后续独立任务 (按函数分 3-4 批, 每批跑 synclive 120/0). 方案 C 留作 5.2 第 3/4 步的终态, 不在本阶段.

理由:
- 方案 A 让 "状态容器从 `SP` 字面量挪出来" 这一步发生 (所有权在源码结构上已分离), 且 `SP.sync` 路径对测试与其它代码零破坏; `synclive` / `gracetailcheck` 的 EV 读 `SP.sync.*` 继续有效, 不必同时改测试.
- 风险最小, 且和 T-11/T-12 的 "最小步,零行为变化" 节奏一致.
- 方案 B 虽更彻底, 但要同时改 93 处 + 10+ 测试断言, 在单任务里出错面明显更大; 且 "去掉 SP.sync 别名" 属 5.2 第 5 步 (删旧兼容) 的范畴, 应等新名字稳定后再删.

## 5. 方案 A 实施清单 (供 T-20261216-14 实现任务)

1. 读取 `public/index.html` 8787-8864 的 `SP` 字面量, 把 8848-8863 的 `sync: { ... },` 整块摘出.
2. 在 `const SP = {` 之前插入:

```text
/* T-20261216-14 (批次 B 第 1 步): 总线状态容器单独成对象; SP.sync 只是它的引用 (同一对象, 非副本).
   本步不替换 93 处 SP.sync.* 访问 (后续批次 B 第 1b 步按函数分批替换), 行为零变化. */
const SyncBus = {
  specs: {},
  gen: 0,
  timer: 0,
  tickMs: 250,
  dedup: {},
  testFreeze: false,
  conn: null,
  connState: 'closed',
  stopped: false,
  connSeq: 0,
  retryMs: 1000,
  retryTimer: 0,
  renderQ: {},
  dirtyAt: {},
};
```

3. `SP` 字面量内原位置改为 `  sync: SyncBus,`.
4. 注释 (原 8846-8847 关于 "字段与第 5 节冻结清单同名, 不得改名或挪进闭包") 跟着搬到 `SyncBus` 上方并注明: 名字仍是冻结清单里的那 14 个; 位置从 SP 字面量挪到顶层 const.
5. 核对: `node -e "assert SP.sync === SyncBus"` 在纯语法层无法直接跑 (浏览器环境), 用 `tools/dev/parts.mjs` 的 tokenize 检查 `const SyncBus` 出现 1 次,`sync: SyncBus` 1 次; 用 vm.Script 编译; 跑 synclive 120/0, gracetailcheck, docacheck, partlint, fwlint, commentlint, doc.

## 6. 验证与回滚

- 验证: `node test/partlint.mjs` (711 键, SyncBus 非函数不计), `fwlint` 零全角, `commentlint` ≤5, `runall --only=doc` 6/6, `synclive` 120/0, `gracetailcheck` 33/0 (若可跑), `docacheck` 36/0. T-12 已跑过的 setcheck 对照可免.
- 回滚: 用 T-13/T-14 回滚快照 `backup/rollback-T-20261216-1x/public__index.html` 恢复; 因仅 1 块字面量移动, 回滚后哈希应回到 7B438A76... (T-12 后的 index.html SHA-256 `7B438A76AC3219780370A4486F8A9A3B85DED289F651658EC8CBC6A7E7880DBE`).

## 7. 未决问题 (留给实现任务)

- 是否 `Object.freeze` 不适用 (运行时要写 specs/gen 等).
- `spLoadJobs` (非 spSync* 函数, 3 次引用 SP.sync) 在第 1b 步替换时也需改 (它是唯一非 spSync 归属).
- 注释中大量 "SP.sync" 字样在第 1b 步改名时是否同步更新: 建议只在行为代码改完后随一批文档清理, 不同批混做.

## 8. 证据强度

- `[实测]` 93 次 SP.sync 出现, 26 个归属 (25 spSync* + spLoadJobs), 14 子字段 w=30/r=62, 由 `t13/eval.mjs` (tokenize 口径) 输出.
- `[读码]` SP 字面量位置 (8787-8864), `sync:` 块 8848-8863, 8847 行冻结清单注释.
- `[读码]` 测试依赖: synclive.mjs 206/561/563/565/578/590/670/719 等 EV 字符串, gracetailcheck.mjs 227 等; 这些是 `SP.sync.<x>` 的稳定入口.
- `[推断]` 方案 A 的零行为变化: 因为 SP.sync 与 SyncBus 是同一对象引用, 所有现读写路径指向同一容器.
