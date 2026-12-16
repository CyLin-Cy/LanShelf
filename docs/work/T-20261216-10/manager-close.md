# T-20261216-10 管理者结案

结案时间: 2026-12-16 08:06 +08:00

结案角色: 本仓库管理员(管理者)

依据: 第四轮独立验收者 verifier-15 的 `verdict.md` 结论 `PASS`, 0 阻断; 4 条非阻断建议已在结案前处理.

## 结案结论

- T-20261216-10 结案. 交付物是设计文档 `docs/decisions/D-20261216-02-frontend-state-ownership.md` (12 节, 547 行), 为 `LanShelf 分阶段整改计划` 第 4 阶段第 2 项 (前端 `bootShared / bootHome / bootSettings` 拆分) 与第 3 项 (同步总线脱离 DOM 与全局 `SP`) 的前置设计. 未改任何产品代码 (产品文件 mtime 均 2026-12-14, HEAD 仍 `31a868ac...`).
- 验收历程 (四轮, 全部留档在任务包):
  - r1 verifier-12: **RETURN**, 4 阻断 (纯度 303-96 与 213 矛盾; `SP.sync` 写点错与 `sec` 写漏; 5.1 调用面不实; "只有两个 IIFE" 不实) + 6 建议.
  - r2 verifier-13: **RETURN**, 确认 r1 已消除, 新 N1 (闭包含值传递引用漏算) / N2 (3.3 r 合计 62 非 66) + 4 建议.
  - r3 verifier-14: **RETURN**, 确认 N2/S1/S3/S4 主体消除, 新阻断 R3-1 (lead 修 S2 时的说明句称箭头助手计入闭包, 与表格矛盾) + 3 建议.
  - r4 verifier-15: **PASS**, 0 阻断, 4 建议 (已处理).
- 设计核心事实 (均经独立复算, 以最终文档为准): `public/index.html` 1350647 字节 / 22324 行 / 非空 21279; 主脚本 857-22320; 顶层声明 1029 (const 198, let 121, fn 646, asyncfn 64); 顶层函数 711 与 `parts.json` 711 键一一对应; `SET_DOC` 21 次 = 定义 1 + 分支 17 (if(SET_DOC) 9, if(!SET_DOC) 4, 混合 4) + 注释 3; 12 处 `})();` 闭合 (head 1, const 赋值 4, 独立语句 6, 函数内 1); `SP` 字面量 23 顶层字段 + 13 动态属性 = 36, `SP.sync` 14 子字段, 36 字段 token 出现 840 次 (r 752 w 88), `SP.sync` 子字段 w 30 r 62 (+1 裸读 = 93); 函数纯度: 口径 A 303 纯 / 408 触达, 其中 95 个命中 51 项 DOM 属性表 -> 口径 B 208 (行数 161/41/6); 引用闭包 (只跟顶层 function 声明的边, 不展开 25 个 const 箭头助手) 208 中干净 130 个; 总线 33 个 `spSync*` = 总线段内 4 个触达 DOM (10 行 15 次) + 28 零触达 + 1 个 `spSyncSecTitles` (段外); `spSyncRegisterSpecs` 9806-10068 共 263 行; 19 个 `spSyncReg` 域; 5.1 候选 15 个逐项调用面与闭包, 4 个闭包干净候选 (`prettyName`, `spFsBar`, `spCacheAgo`, `extSubLabels`).
- 设计结论: 不直接改代码; 迁移顺序建议先做批次 C (把 `init()` 三段职责显式化为 `bootShared / bootHome / bootSettings`, 仅改 `init()` 一个函数体, 不新建文件), 再做批次 B (总线解耦: 4 个 DOM 触达函数改注入适配器, `SP.sync` 14 子字段迁到独立对象, `SEC_CONTAINERS`/`SEC_RENDER` 变构造参数), 批次 A (纯工具函数 -> 新文件) 可并入 B 或单独, 批次 D (删旧兼容) 延后. `parts.json` 在搬迁后必须重生成.
- 真实数据: 全程未写 `config/`, `logs/`, 缓存; PID 10724 与 16420 未触碰; 未执行 git 写操作. 设计文档与任务包在 `docs/` (untracked).
- 最终检查: `fwlint` 367 文件零全角; `runall --only=doc` 6/6; `commentlint` 违规 5 处 (基线 32, 既有项, 新文档零违规).

## verifier-15 的 4 条建议处置 (结案前已做)

1. 2.3 的 "约 77 个" -> 改为 78 (与 5.1 一致; 208 - 130 = 78). `[实测]`
2. 9 节闭包句截断 -> 已补全 "verifier-13 算 131 因其把 spViewMenuRestoreFocus 以值传给 requestAnimationFrame 的 spFocusBackTry 当边; spFrameUrl 在 spFrame 体内是直接调用...", 并去掉重复的 "4 个干净候选两套定义下不变". `[实测]`
3. report 的 `t10-closure4.mjs` 行改为 "(中间版本, 已被 verifier-14/15 口径取代)" 且 303 池不作断言; "未做事项" 中 "总量不稳定 (130 vs 131)" 改为 "function-only 口径 130 (verifier-14/15 与 lead 一致), 其余 193 个留给实现任务第一步". `[实测]`
4. `ARCHITECTURE.md` 第 7 节末行的 "约 130 个 (边缘定义...)" 改为 "按引用闭包 (仅顶层 function 为边) 干净的 130 个, 逐项以设计文档 5.1 表为准". `[实测]`

## 观察项 (不阻断)

- 四轮验收耗时较长 (r1 至 r4 约 1.5 小时), 主要卡在 "自动口径" 的数字复现上: 纯度与闭包这类统计量, 必须先固定唯一口径 (标识符集, 属性表, 边定义, 是否含 const 助手, 是否含自身), 再写数字; 否则每轮验收者按自己的实现会得到不同的边缘值. 本轮最终把 function-only 口径定为唯一口径, 不再发布不可靠的 withHelpers 数值, 是收敛的关键.
- lead 自写的 withHelpers 脚本两次给出不同数 (735/517 与 529/361), 根因是 locals 遮蔽处理不一致, 未采信. 记录在此供后续实现任务写闭包工具时参考: 必须像 `tools/dev/parts.mjs` 的 `collectLocals` 那样收集形参/局部声明后再判引用.

## 对 LanShelf 分阶段整改计划的影响

- 第 1, 2, 3 阶段与第 4 阶段第 1, 4 项已完成并验收 (见 T-20261216-09 manager-close 的汇总).
- 第 4 阶段第 2 项 (前端 boot 拆分) 与第 3 项 (同步总线解耦): 前置设计完成 (本任务). 下一步可立实现任务 `T-20261216-11` 做批次 C (`init()` 显式化), 然后批次 B.
- 第 5 项 删旧兼容路径: 未开始, 延后.

## 下一任务决定

管理者决定: 立 `T-20261216-11` 实现批次 C - 把 `public/index.html` 的 `init()` (22206-22320) 改写为显式调用 `bootShared()` / `bootSettings()` / `bootHome()` (定义可为同文件内 `async function` 或 const 箭头, 以不改变 `parts.json` 711 键口径为优先: 若新增顶层函数, 需重生成 parts.json 或说明; 更稳妥是把三段写成 `init()` 内部或紧邻的具名函数并在报告中说明). 要求: 行为逐语句等价; 不改任何 `SET_DOC` 分支的判断逻辑; 用 `node test/setcheck.mjs`/`sethash`/`s1` 等浏览器组与 `runall` doc 检查验证; 运行前后真实 logs/config 不变; 不碰 PID 10724/16420. 由于新增/改名函数会影响 `parts.json` 与 `partlint`, 该任务必须先读设计文档 2.1/5.3 与 `tools/dev/parts.mjs` 的 `analyze()` 再动手.

## 未做事项

- 未执行 git 提交或推送; 未改真实配置, 真实缓存或运行中服务; 浏览器组与默认全量未跑 (设计任务未改产品代码).
- 既有 `CONFLICTS.md` open 项未在本任务处理.
