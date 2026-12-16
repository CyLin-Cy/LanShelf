# D-20261216-04 批次 D 死代码与旧兼容路径清理评估

日期: 2026-12-16

状态: current (评估文档, 未改动任何产品代码)

决策编号: D-20261216-04

任务编号: T-20261216-24

背景: `D-20261216-02` 第 6 节批次 D "删旧兼容路径" 原定延后; `T-20261216-23` 已清完 `docs/current/CONFLICTS.md` 中 C-01..C-17 的文档漂移. 本评估在动手删除之前, 对 `public/index.html` 与 `server.js` 做一次只读盘点, 给出每个候选的证据, 风险与处置建议.

实施记录: T-20261216-27 已按第 7 节 T-27 整链删除 `background` 历史字段与 `POST /api/play/background` 路由: `server.js` 删该路由块 (含其 4 行注释, 25 行) 与 `AUDIT_ACT` 的 `play/background` 标签, 删 `/api/play/status` 两处回包的 `background: !!oj/job.background` (7785 / 7801 处); `src/task-registry.js` 的 `playJobsSnapshot` 条目去掉 `background` 字段 (键序变为 `rel,forced,audioIdx,...`); `public/index.html` 的 bgchip gate 去掉 `some((j) => j.background)` 半句 (现为 `jobsByRel.size > 0 || Date.now() < jobsExpectUntil`), 并修正 6 处过时注释 (节头 3318 "后台任务/2 秒轮询/宽限期"; jobsByRel 3327 形状; bgNow 3375; renderBgChip 3394; goBackground 4895; "把标志立回来" 5245). 测试同步: `test/taskregistry.mjs` 夹具与断言 (快照不再含 background, 字段顺序 10 键), `test/syncgatecheck.mjs` gate 正则与头注释, `test/dpcheck.mjs` 结构-18 改为钉住路由与字段已删, `test/syncaliascheck.mjs` CRLF 断言 21616 -> 21612. `public/index.html` CRLF 21616 -> 21612 (函数数 658 不变, 0 函数增删), `PROJECT-MAP.md` 重生成 (路由 44 -> 43). 行为面变化: `POST /api/play/background` 不再有专用处理 (落到通用方法检查, 回 405 `只支持 GET`; `GET` 同路径回 404 未找到), `/api/play/status` 与 `/api/play/jobs` 回包不再带 `background` 键. 前端与测试无消费者, 真实审计日志 149 行无该 action.

实施记录: T-20261216-26 已按第 7 节 T-26 删除 `spConfirm` (零调用薄确认, 注释 + 函数 + 尾空行共 11 行, 现 10090 起 spAsk 上移); 同步改 `test/setcheck.mjs` 6658-6661 静态断言: `okText: okText || '确定'` 计数 2 -> 1, 说明文字 `spConfirm+spAsk 确定` -> `spAsk 确定`; `test/sputilcheck.mjs` 的 `spEsc(` 调用点计数 170 -> 169 (spConfirm 体内 1 处随删); `public/index.html` 659 -> 658 函数 (home 72 / set 325 / both 261), CRLF 21627 -> 21616, `parts.json` / `PROJECT-MAP.md` 重生成; 4 个测试计数与 CRLF 行数断言同步. `test/setcheck.mjs:1865` 与 `index.html` 19102 的历史沿革注释保留 (不是调用). 行为零变化. 未做: T-27 `/api/play/background` 全链.

实施记录: T-20261216-25 已按第 7 节实施第一批低风险清理: 删 `scheduleBgPoll` (D-3) 与专用死状态 `let bgPollTimer = 0;` (D-6, 并从 `pollBgJobs` / `refreshJobsNow` 去掉对它的无效 clearTimeout), 删 `spBarDetach` (D-5), 删 `spAuditFollow` 旧 id 半支 (D-7, `if (b.dataset['a'] === 'au-follow')` 保留); 同步改 index 两处 `(见 scheduleBgPoll)` 注释, `test/selftest.js` 注释与 `test/sbbarleak.mjs` 头注释; `public/index.html` 661 -> 659 函数, `parts.json` 重生成 (home 72 / set 326 / both 261), `PROJECT-MAP.md` 重生成; 4 个测试计数与 CRLF 行数断言同步 (CRLF 21644 -> 21627); C-22 已修 (README 改为无自动迁移的现行说明). 行为零变化. 未做: T-26 `spConfirm` + setcheck 断言, T-27 `/api/play/background` 全链.

## 1. 判据

沿用历史定案 `test/定案-死代码清理-2026-12-14.md` 第 0 节的主判据, 并加两条工程约束:

1. 输入是否还可能存在: 这段代码服务的输入 (旧配置 / 旧布局 / 旧 DOM) 在这台机器上是否还可能存在? 不可能 -> 候选; 可能 -> 保留.
2. 是否仍有调用点: 必须同时检查普通调用, 模板字符串里的内联事件处理器 (`onerror="..."`), 以及 `test/` 里经 CDP `Runtime.evaluate` 调用的字符串代码. 任何一类命中都算活代码.
3. 删除是否改变外部可见行为: 包括 HTTP 接口 / 响应字段, 页面 HTML 输出, 以及静态断言钉住的源码字面.
4. 文档或注释的口径是否与实际一致: 不一致本身登记为冲突, 不借清理顺手改.

本次没有发现 "输入已不可能存在且无调用点且无测试依赖" 的大块兼容代码; 现存的旧兼容残留以单函数 / 单分支 / 单状态变量为主.

## 2. 方法

- 词法口径: `tools/dev/parts.mjs` 的 `tokenize()` 对角色的 id token 计数, 范围: `public/index.html` 主脚本, `public/sp-util.js`, `server.js`, `src/*.js`, `tray*.ps1`, `test/**/*.{mjs,js}`, `tools/dev/*.mjs`.
- 原始文本口径: 全文子串扫描, 用于捕捉模板字符串与 HTML 内联属性 (token 口径把它们当不透明字符串).
- 逐个候选 `[读码]` 核对上下文. 临时脚本只读, 放在 `%TEMP%\t24\`.

## 3. 事实基线 (`[实测]`, 2026-12-16)

| 指标 | 当前值 |
| --- | --- |
| `public/index.html` | 1311461 字节, 21644 行 CRLF, 661 个顶层函数, 8 轮闭包 |
| `public/sp-util.js` | 42455 字节, 57 个顶层名字 (50 function + spEsc 箭头 + 4 表 + 2 正则) |
| `server.js` | 748735 字节, 419 个顶层函数 (`sections.mjs` 归 400/419) |
| `public/index.html` 顶层 `const` 箭头 | 27 个 (口径: 箭头函数 + 3 个箭头 IIFE `WEBP_OK` / `THUMB_NO_IMG` / `cueStyle`; 纯箭头 24 个), 名字出现次数 <= 1 的 0 个 |
| `public/index.html` 顶层 `let` | 122 个, 名字出现次数 <= 1 的 0 个 |
| 经 token 口径 (含测试) 出现次数 <= 1 的顶层函数 | 5 个: `coverFallback`, `scheduleBgPoll`, `syncJobs`, `spConfirm`, `spBarDetach` |

说明: "出现次数 <= 1" 只说明没有其他**代码文本**出现, 不等于死代码; 必须做第 4 节的内联处理器与测试字符串复核.

## 4. 候选总表

| 编号 | 候选 | 当前位置 | 引用事实 (`[实测]` 扫描 + `[读码]`) | 结论 | 建议 | 风险 |
| --- | --- | --- | --- | --- | --- | --- |
| D-1 | `coverFallback` | index 2305-2327 | 定义 1 处; index 2271 的模板字符串 `onerror="coverFallback(this)"` 是内联调用; `server.js` 5290 注释提到 | 活代码 | 不删 | - |
| D-2 | `syncJobs` | index 3471-3476 | 定义 1 处; `test/selftest.js` 1077, 1088, 1092, 1099, 1120, 1169 (`setJobs` 内), 1246, 1248 共 8 处页面 EV 调用 | 测试夹具依赖的薄包装 | 保留; 如要删须同任务改 selftest 并重跑 | 中 |
| D-3 | `scheduleBgPoll` | index 3455-3458 | 定义 1 处; 无调用; 注释提及 index 3330, 5260, `test/selftest.js` 1095 | 死函数 | 建议删 (与 D-6 同批), 同步改注释 | 低 |
| D-4 | `spConfirm` | index 10100-10108 | 定义 1 处; 无调用; 注释提及 index 19130, `test/setcheck.mjs` 1865; `test/setcheck.mjs` 6658-6661 静态断言 `okText: okText || '确定'` 出现 2 次 (spConfirm 10105 + spAsk 10126) 并 labelling 提到 spConfirm | 死函数, 但测试静态钉住 | 可删但必须同改 setcheck 6659 计数断言 (2 -> 1) 与 6661 文案; 另任务 | 中 |
| D-5 | `spBarDetach` | index 16463-16466 | 定义 1 处; 无调用; 注释提及 index 16343, `test/sbbarleak.mjs` 5 / 15 (注释) | 死函数 | 可删; 注意 sbbarleak 注释会提到它, 该文件是取证工具不进 runall | 低 |
| D-6 | `bgPollTimer` | index 3328 (声明) | 声明 1 处; 只在 index 3456 / 3461 / 3466 三个包装里 `if (bgPollTimer) clearTimeout(...)`; 全项目无非 0 写入 | 死状态变量 | 删声明与三处 if (在 D-3 删除 scheduleBgPoll 后只剩 pollBgJobs / refreshJobsNow 两处) | 低 |
| D-7 | `spAuditFollow` 旧 id 分支 | index 17947 | 条件 `b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow'`; 全仓库 `id="spAuditFollow"` 0 处; `spFollowBtn` (sp-util.js) 只输出 `data-a="...-follow"` | 已无对应 DOM 的旧 id 兼容 | 删 id 半支, 保留 `data-a` 判定; 同步删注释 17943 | 低 |
| D-8 | `isProgramFilesDir` | server.js 90-98 | 定义 1 处; 注释 86-89 自认 "当前没有任何调用点"; `tools/dev/sections.mjs` 17 行登记其名 | 未启用的更严策略实现 (非旧兼容) | 保留 (若要启用应接在选缓存目录处); 不属死代码首批 | 低 |
| D-9 | `POST /api/play/background` | server.js 11205-11229; 路由标签 2347 | 前端已无调用 (index 4904 注释); 但 `background` 字段仍用于 server.js 7785 / 7801 (status 回包), 11225 (`rec.background = true`), 11228, `src/task-registry.js` 131, index 3327 注释与 9681 bgchip gate; 测试 `taskregistry.mjs` 226 / 232, `syncgatecheck.mjs` 55, `selftest.js` 267 / 366 / 1088 / 1099 / 1120 等 | 历史接口 (2026-10-17 起无实际作用), 但字段有活消费者 | 另立任务: 要么保留并改注释为准, 要么整链删字段并改测试; 不建议本轮删 | 高 |
| D-10 | `localStorage.removeItem('fb-sp-logbig' / 'fb-sp-auditbig')` | index 8537 / 8544 | 2026-11-12 从 localStorage 迁到 sessionStorage 时的一次性旧键清理; `test/setcheck.mjs` 3641-3666 (断言 `ls === null`), `test/guardback.mjs` 296-299 仍清理这两个键 | 幂等旧键清理, 测试断言依赖 | 保留; 删须同改 setcheck 断言 | 中 |
| D-11 | `pollBgJobs` / `refreshJobsNow` 薄包装与 `bgPollTimer` 清理 | index 3460-3468 | 调用 index 1237, 3432, 3886, 5265, 6493, 21618 等; 均 `return spSyncKick/Restart('bgchip')` | 薄包装仍是活入口; 内部 `bgPollTimer` 清理是 D-6 死状态 | 包装保留, 只删 D-6 | 低 |
| D-12 | README 第 64-66 行 "首次启动自动迁移老布局配置" | `README.md` 64-66 | `git show f250431` (2026-12-14 18:41, HEAD 祖先) 删除了 `LEGACY_CONFIG_FILES` / `MIGRATED_CONFIG` / `migrateLegacyConfig` 与 `test/cfgmigrate.mjs`; 当前 `server.js` 与 `src/config-store.js` 无该实现, `CONFIG_DIR` 只用于 `DATA_DIR` 缺省 | 文档与实现冲突 | 登记为 C-22; 另任务修正 README (改写为 "2026-12-14 起无自动迁移, 旧数据需手工搬") | 文档 |
| D-13 | `permVer` / `STRICT_NEW_KEYS` / `normAdminPerms(src, migrate)` | server.js 2003-2027, 2094-2100, 2179 | 历史定案 12-14 第 3.1 节明确 "保留: 配置形状演进的基础设施"; `test/admsec.mjs` 567 / 578 构造 `old.permVer = 1` 验证迁移 | 当前配置形状演进设施 | 保留 | - |
| D-14 | server.js 内已删历史功能的注释提及 (`migrateLegacyCache`, 旧 1.9 hash, 盘符根改名等) | server.js 1431, 1637-1639, 2499-2504 等 | 代码已删, 仅注释作历史说明; 注释本身解释了删除原因 | 注释残留 | 可选文档清理, 不属本轮 | - |

## 5. 逐项详述

### D-1 `coverFallback` (不能删)

`public/index.html` 2271 的 `coverMedia` 模板字符串拼出 `<img ... onerror="coverFallback(this)">`, 2305 是函数定义. 主脚本不是 IIFE 包裹 (`'use strict';` 之后直接顶层声明), 顶层函数声明成为全局函数, 内联 `onerror` 在图片加载失败时按名字调用它. 按 token 口径只有 1 次出现, 正是因为模板字符串是单个不透明 token. 删掉它会让缩略图加载失败时失去 `/api/dims` 回退与图标兜底. `server.js` 5290 的注释也依赖这个兜底语义.

### D-2 `syncJobs` (保留, 测试夹具依赖)

3471-3476 的薄包装: `spBgChipPick(snap)` 拿 patch, 有则 `spBgChipApply` + `spBgChipRender`, 否则 `renderBgChip()`. 当前 `index.html` 代码里没有调用点 (bgchip spec 的 pick/apply 直接走总线). 但 `test/selftest.js` 的页内 PROBE 脚本 (第 530 行起) 在 1077 / 1088 / 1092 / 1099 / 1120 直接调用 `syncJobs({...})` 模拟任务快照, 并在 1169 的 `setJobs` helper 里 `.then(function () { syncJobs(o); })`; 1246 / 1248 是空目录与搜索快照的兼容调用. 这是 `test/selftest.js` 自检套件的页内夹具 (条数随版本变化, 以实际运行输出为准; 2026-12-14 的历史定案记为 284 条), 删函数会让 selftest 在页内抛 ReferenceError. 若未来要收口, 应把 selftest 改调 `spBgChipPick` / `spBgChipApply` / `spBgChipRender` 三步并重跑, 属中风险另任务.

### D-3 `scheduleBgPoll` + D-6 `bgPollTimer` (建议删, 低风险)

- 3455-3458: `scheduleBgPoll()` 清 `bgPollTimer` 后 `return spSyncKick('bgchip')`. 无任何调用点; `pollBgJobs` (3460-3463) 与 `refreshJobsNow` (3465-3468) 是它保留了活的同类名.
- 3328: `let bgPollTimer = 0;` 全项目只有三处 `if (bgPollTimer) { clearTimeout(bgPollTimer); bgPollTimer = 0; }` (分别在 scheduleBgPoll / pollBgJobs / refreshJobsNow 内), 没有任何 `setTimeout` 赋值给它. 属死状态.
- 关联注释: index 3330 的注释 `(见 scheduleBgPoll)` 与 5260 的 `(见 scheduleBgPoll)` 应改为指向 `bgchip` spec 或 `pollBgJobs`; `test/selftest.js` 1095 的注释提到 scheduleBgPoll 也应同步改写.
- 删除后 661 -> 660 函数 (只删 scheduleBgPoll 时), 需重生成 `parts.json` 并更新 4 个测试的计数与 `test/syncaliascheck.mjs` 的 CRLF 行数断言.

### D-4 `spConfirm` (可删但需同步断言)

10100-10108 是 `spDialog({ title:'确认', ... }).then(v => v === true)` 的薄封装; 全项目已无调用 (`spPermAsk` / `spAsk` / `spDialog` 是现行入口, 见 10110-10112 的注释). 但 `test/setcheck.mjs` 6658-6660 断言 `okText: okText || '确定'` 全文件出现 2 次 (10105 的 spConfirm 与 10126 的 spAsk), 6661 的说明文字也写着 `spConfirm+spAsk`. 删除时必须把计数改为 1 并把说明改为 `spPermAsk 确认 / spAsk 确定`; 该断言位于 `setcheck` 末尾的静态字面钉子段, 与真实页面无关.

### D-5 `spBarDetach` (可删, 低风险)

16463-16466 断开 `pre.__sbRO`. 16343 的"三个入口"注释仍列它; 自 2026-12-12 起无调用点. `test/sbbarleak.mjs` 是旧取证探针 (不进 runall), 注释里说 "spBarDetach 从来没有调用点"; 探针只测 `spRenderAudit` 换 DOM 后旧 pre 是否被 GC, 不调用该函数. 若删除, 应同步删 16343 注释行并改 `test/sbbarleak.mjs` 的注释措辞 (或保留历史措辞, 它属取证资料). 删除后 661 -> 659 (与 D-3 同批时).

### D-7 `spAuditFollow` 旧 id (建议删, 低风险)

17942-17947 的注释与条件: `if (b.id === 'spAuditFollow' || b.dataset['a'] === 'au-follow')`. 实测全仓库 grep `id="spAuditFollow"` 0 处, `spFollowBtn` 只生成 `data-a="...-follow"`; `id=spAuditFollow` 是 2026-11-12 前常规档复选框的旧 id. `dataset['a']` 判定仍活 (setcheck 3685 / 3745 断言 `au-follow` 存在). 只需去掉 `b.id === 'spAuditFollow' ||` 并删 17943 注释行 (17942 的首句保留). 该行不涉及函数计数.

### D-8 `isProgramFilesDir` (保留, 不是旧兼容)

server.js 90-98, 注释 86-89 已明说 "当前没有任何调用点" 与 "要启用就接在选目录处"; 它是更严策略的现成实现, 不是为不存在的旧数据写的兼容. 本评估不建议删; 若维护者决定不启用, 可在后续 server 清理任务中一并删并同步 `tools/dev/sections.mjs` 第 17 行的函数名清单 (否则 PROJECT-MAP 的 utilities 分区会列出幽灵函数).

### D-9 `POST /api/play/background` (不建议本轮删)

server.js 11205-11229 的路由处理; 注释自述 "2026-10-17 起降级为无实际作用, 只剩记录一个字段 + 回包, 给旧页面/旧脚本兼容用". 前端 index 已无调用 (仅 4904 注释说 goBackground 已删), 全项目代码也无 HTTP 调用. 但 `background` 字段仍参与: `src/task-registry.js` 131 的快照输出 (字段顺序被 `taskregistry.mjs` 226 / 232 钉住), server.js 7785 / 7801 的 `/api/play/status` 回包, index 9681 的 bgchip gate (`[...jobsByRel.values()].some((j) => j.background)`), 以及 selftest.js 267 / 366 / 1088 / 1099 / 1120 的夹具. 删路由本身容易, 但整链 (路由 + 模块级 `play/background` 标签 + rec.background 写入 + 快照字段 + gate + 测试) 是行为面变更, 必须另立任务, 逐项核对 `dpcheck.mjs` 的静态钉子 (它专门检查 `(rec|job|oj).background` 豁免分支) 与 `taskregistry` 字段顺序断言. 本评估只登记.

### D-10 `fb-sp-logbig` / `fb-sp-auditbig` 旧键清理 (保留)

index 8537 / 8544 在读取 sessionStorage 后 `localStorage.removeItem(...)` 一次, 属 2026-11-12 迁移时留下的一次性清理 (注释 8532 说明"顺手清掉 localStorage 里那个旧键"). `test/setcheck.mjs` 3641-3666 断言全屏驻留存 sessionStorage 且 `localStorage.getItem('fb-sp-logbig') === null`, guardback 296-299 也主动清理这两个键. 保留即可; 删掉这两行不会破功能, 但会让残留旧键永远留在用户浏览器里, 收益为负.

### D-11 薄包装 (保留)

`pollBgJobs` (3460-3463) 被 index 1237 (列表加载), 3432 (取消任务), 3886 (visibilitychange), 21618 (init) 调用; `refreshJobsNow` (3465-3468) 被 6491-6493 (关灯箱) 与 5265 (起任务) 调用. 它们只是 `bgchip` spec 的触发入口; 若要收口应把调用点直接改成 `spSyncKick('bgchip')` / `spSyncRestart('bgchip')`, 属可选重构, 不在本轮.

### D-12 README 配置迁移说明 (C-22)

README 64-66 说 "首次启动会自动把平铺在程序目录根的 10 个配置 (含两个 .key) 搬进 config/, 升级日志里会出现 `配置已从程序目录根迁移到 config/: ...`". 实测: `git merge-base --is-ancestor f250431 HEAD` 成功 (是 HEAD 祖先), 该提交删除 `migrateLegacyConfig` 与 `test/cfgmigrate.mjs`; 当前 `server.js` 全文无 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / `配置已从程序目录根迁移` 字样, 只有 `CONFIG_DIR = path.join(BASE_DIR, 'config')` 与 `DATA_DIR` 回退. 这是文档与实现不一致, 不是死代码; 已在 `docs/current/CONFLICTS.md` 登记为 C-22 (open), README 修正留后续任务.

### D-13 / D-14 (保留)

`permVer` 等见总表. server.js 内已删功能的注释 (1431 旧 1.9 hash 说明, 1637-1639 migrateLegacyCache 注释, 2499-2504 requireLocalAdmin 历史, 2501 等) 是解释删除原因的沿革, `commentlint` 的 "标识符不存在" 规则只查带括号的调用形态, 这些不带括号, 不构成违规.

## 6. 不建议动的清单

| 对象 | 理由 |
| --- | --- |
| `coverFallback` | 模板内联 onerror 调用, 活代码 |
| `syncJobs` | selftest.js 页内 EV 夹具 8 处调用 |
| `fb-sp-logbig` / `fb-sp-auditbig` 现行 sessionStorage 逻辑 | 活功能, setcheck 断言 |
| `background` 字段全链 | 有活消费者 (task-registry, status 回包, bgchip gate, 3 个测试) |
| `permVer` / `STRICT_NEW_KEYS` / `normAdminPerms(src, migrate)` | 12-14 定案明确保留, admsec 依赖 |
| `isProgramFilesDir` | 注释已说明定位; 删须同步 sections.mjs |

## 7. 下一实施任务建议

- T-25 (低风险, 建议作为下一实施任务): D-3 `scheduleBgPoll` + D-6 `bgPollTimer` + D-5 `spBarDetach` + D-7 `spAuditFollow` id 半支. 预计影响: `index.html` 661 -> 659 函数, 行数减约 10-13 行 (21644 -> 约 21631-21634), CRLF 保持; `parts.json` 重生成 (home / set 归属待生成器判定); 同步 4 个测试的 661 -> 659 与 CRLF 行数断言; 更新 index 3330 / 5260 / 16343 / 17943 注释与 selftest 1095 注释; 回归 fwlint / doc / sputilcheck / syncaliascheck / syncgatecheck / syncwiringcheck / partlint / synclive / selftest; 真实行为零变化 (无调用点, 无测试调用).
- T-26 (中风险, 可选): D-4 `spConfirm` + `test/setcheck.mjs` 6658-6661 断言改写. 需先判断该断言是保留 "两处 确定 兜底" 还是接受 `spAsk` 一处.
- T-27 (高风险评估, 可选): D-9 `/api/play/background` 与 `background` 字段全链删除; 需同时改 `src/task-registry.js`, `server.js` status 回包, `public/index.html` bgchip gate, `taskregistry.mjs` / `syncgatecheck.mjs` / `selftest.js` 断言, 并评估旧脚本兼容性. 本评估不推荐直接做.
- 文档: C-22 的 README 64-66 修正 (删或改写为现行布局说明).

## 8. 限制

- 本评估只覆盖 `public/index.html` 与 `server.js` 的顶层函数 / 旧 id / 旧状态的词法可见面; 不覆盖 UI 交互路径的运行时死分支 (需要浏览器覆盖) 与 `tray.ps1` 的命令面.
- 测试调用面的扫描范围是 `test/**/*.{mjs,js}` 子串; `test/archive` 与 `test/定案-*.md` 历史文档未计入 (它们不是可执行调用).
- 行号随文档编辑会漂移; 长期引用请用符号名或 grep.
