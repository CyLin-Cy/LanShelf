# T-20261217-03 任务包

状态: planned (计划归档; 尚未实施)

## 任务编号

T-20261217-03

## 目标

按 `docs/work/T-20261217-03/plan.md` 实施 "视频缓存上限" 整改: 模式初始默认由 auto 改为 unlimited, 最大值初始默认由 20 GB 改为 0 且 0 表示不设最大值上限, 可用空间比例 1%~99%, 最大值 0~1048576 GB, 手动值 1~1048576 GB, 两行单位 [GB|TB] 独立切换并记住选择, 自动模式只读实际上限自适应单位, 统一数值框 79x32, 公式说明行五分支定稿, statfs 读不到时按不限处理并告警, 服务端字段 capFreeMissing 与前端回写, 同步测试与文档.

## 背景摘要

该计划于 2026-12-17 定口径并经只读审核, 审核结论与 7 步实施方案写入 `plan.md` 第五节. 原唯一存档为桌面临时目录 `C:\Users\CyLin\Desktop\12.17\LanShelf-视频缓存上限整改计划-2026-12-17.md`; 甲方 2026-12-17 指示迁移入库并清理桌面副本. 本次仅做计划归档, 产品代码, 配置, 测试均未改动; 实施需甲方明确指令后启动, 启动时将状态改为 running.

## 允许修改的文件 (实施阶段预计)

- `src/cache-policy.js`, `server.js`
- `public/index.html`, `public/app.css`
- `test/cachepolicy.mjs`, `test/cachecheck.mjs`, `test/p0fix.mjs`, `test/capcheck.mjs` 及计划第三节点名的测试
- `docs/current/ARCHITECTURE.md`, `docs/decisions/`, `docs/work/T-20261217-03/*`

实施前按 `plan.md` 第三节与当时代码复核; 本任务包未列出的文件保持只读, 除非甲方另行授权.

## 只读范围

`config/thumbs.json` (当前已存配置不主动迁移, 只读核对), `public/sp-util.js` (若无需改动), 历史任务包与归档.

## 明确排除的事项

- 本次迁移归档不改任何产品文件, 配置或测试.
- 不主动迁移已存盘 `thumbs.json`; 环境变量 `PLAY_CACHE_MAX` 优先语义不变.
- 不改非 "视频缓存上限" 面板的数值校验与 toast 文案 (归 T-20261217-04).
- 不在未获实施指令时启动服务, 写配置或修改测试期望.

## 已知候选事实

- 计划基线审核日为 2026-12-17; 计划正文见 `plan.md`, 包含 15 条已确认口径, 13 条审核风险与 7 步实施方案. `[文档]`
- 迁移时仓库 HEAD `ede605a`; `config/thumbs.json` 当时记录为 `capMode: auto`, `capCeil: 100`, `capRatio: 20`, `capFixed: 20`; 实施前需复核实际值. `[文档]`
- `plan.md` 中行号与旧常量值属审核日读数; 实施时以符号名与当前文件复核. `[文档]`
- 审核发现的关键口径: `CAP_FIXED_MIN_GB=1` 与 `CAP_CEIL_MIN_GB=0` 必须分开; `effectiveCapLimit` 在 ceil=0 时跳过截断只保留 8 GB 下限; 空串经 Number('')=0 必须显式判空; GB 档小数拒绝是新行为; `capFreeMissing` 需 GET/POST 返回并由 `spCapFlush` 回写; 读失败日志需节流; `cachepolicy` / `p0fix` / `p0gate` 为 `groupOnly`, 定向回归需显式列出. `[文档]`

## 验收标准

1. 按 `plan.md` 一至三节实现全部整改项; 已存盘配置不迁移; 默认值变化仅作用于新建或缺失字段.
2. `plan.md` 第五节步骤 1~7 的验收项全部满足, 含五个公式分支, 单位切换往返不写盘, statfs 读不到时只读框显示 `不限` 且 `acc-warn`, 布局 79x32.
3. 定向与全量隔离回归通过; 旧断言的修改逐条有理由; 当前契约 `docs/current/ARCHITECTURE.md`, 决策记录与任务包报告同步.
4. 提交仅在实施阶段获得明确要求后按显式路径执行.

## 检查命令

- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/cachepolicy.mjs`
- `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck --timeout=600000`
- `node test/runall.mjs --only=doc`
- 实施后收尾: `node test/runall.mjs --iso --timeout=600000`

## 证据要求

实施完成后写 `report.md` 与 `verdict.md`, 结论标 `[实测]` / `[读码]` / `[推断]`; 记录定向/全量结果, 旧断言修改理由, 文件指纹与行尾, 残余风险. 计划归档阶段不需要 report/verdict.

## 基线提交或基线哈希

迁移归档基线 HEAD `ede605a`; 计划文档 `docs/work/T-20261217-03/plan.md` 随归档提交入库. 实施前重新核对 HEAD 与工作区状态.
