# T-20261217-04 任务包

状态: planned (计划归档; 尚未实施)

## 任务编号

T-20261217-04

## 目标

按 `docs/work/T-20261217-04/plan.md` 实施高级设置数值框校验与 toast 统一: 17 个可编辑数值框的非法输入一律不提交, 恢复原值并弹统一模板 toast; 文案模板 `请填 <下界>~<上界> 的整数|数字(<单位>), 已恢复原值`; 整数档拒绝小数; 空格/空串/字母/越界统一处理; 搜索 `[全部保存]` 遇非法整批不发; 管理员框补上限并避免进入确认窗; 规格表生成属性与文案; 与 T-20261217-03 的 cap 三框口径衔接.

## 背景摘要

该计划由 "视频缓存上限整改计划" 拆出独立立项, 于 2026-12-17 经只读审核并写入 7 步实施方案. 原唯一存档为桌面临时目录 `C:\Users\CyLin\Desktop\12.17\LanShelf-高级设置数值框校验与toast统一计划-2026-12-17.md`; 甲方 2026-12-17 指示迁移入库并清理桌面副本. 本次仅做计划归档, 产品代码, 配置, 测试均未改动; 实施需甲方明确指令后启动.

## 允许修改的文件 (实施阶段预计)

- `public/sp-util.js` (纯校验函数, 无 DOM/SP 依赖)
- `public/index.html` (规格表, 属性输出, 各分区处理器; 保持 CRLF)
- `test/setcheck.mjs`, `test/admui.mjs`, `test/sputilcheck.mjs`, `test/runall.mjs` 及计划点名测试
- `docs/current/ARCHITECTURE.md`, `docs/decisions/`, `docs/work/T-20261217-04/*`

不修改 `server.js` 与配置数据; 不重定义 "视频缓存上限" 面板的范围/单位 (归 T-20261217-03). 实施前按 `plan.md` 第七节与当时代码复核.

## 只读范围

`src/cache-policy.js`, `server.js` 中现有夹取常量与接口字段, `public/app.css` (预计只读), `config/` 与历史任务包.

## 明确排除的事项

- 本次迁移归档不改任何产品文件, 测试或配置.
- 不改服务端夹取逻辑, 不新增 400 拒绝, 不扩接口.
- 不把 "视频缓存上限" 三框的 1~99%, 0~1048576 GB, [GB|TB] 口径纳入本计划重新设计.
- 不在未获实施指令时改动代码或运行会产生真实配置写入的测试.

## 已知候选事实

- 计划基线审核日为 2026-12-17; 正文见 `plan.md`, 含 17 个可编辑框逐字段核对, 14 条问题风险与 7 步实施方案. `[文档]`
- 依赖 T-20261217-03 定稿 cap 三框的范围/单位; 首选先实施 T-03 再实施本计划. 若先做, 只能先做纯校验层, 规格表与除 cap 三框外的 14 个框, cap 三框留后. `[文档]`
- 待确认口径包括 number 框输入 A 的实际浏览器行为 (需实测), 小数/步进是否合法, 搜索 `[全部保存]` 遇非法整批拒绝, 公共校验函数落点 (倾向 `sp-util.js`). 审核日实测/读码关键发现见 `plan.md` 第七节. `[文档]`
- `public/index.html` 顶层函数数 658 与 `spEsc(` 169 处被测试钉住; 若新增顶层 function 需同步 `parts.json` 与 4 个结构套件; 公共纯函数放 `sp-util.js` 不破 `parts.json` 但需同步头注释计数. `[文档]`

## 验收标准

1. 按 `plan.md` 第一至七节定稿口径实现; 17 个可编辑框与非范围的只读/遮罩/滑块边界明确.
2. 每个分区接入统一校验与恢复; 搜索失焦与 `[全部保存]` 共用校验; 管理员非法先还原再 toast 且不进入 `spPermAsk`; cap 三框按 T-03 口径.
3. 更新预期会红的旧断言 (setcheck 6 处等) 并新增浏览器断言; `sputilcheck` / `partlint` / `tierlint` 等按落点同步.
4. 定向与全量隔离回归通过; 当前契约, 决策记录, 任务包 report 与 verdict 同步.

## 检查命令

- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `node test/runall.mjs --iso --only=setcheck,admui,capcheck,sputilcheck --timeout=600000`
- `node test/runall.mjs --only=doc`
- 实施后收尾: `node test/runall.mjs --iso --timeout=600000`

## 证据要求

实施完成后写 `report.md` 与 `verdict.md`, 结论标 `[实测]` / `[读码]` / `[推断]`; 记录改前红项, 旧断言修改理由, 定向/全量结果与文件指纹. 计划归档阶段不需要 report/verdict.

## 基线提交或基线哈希

迁移归档基线 HEAD `ede605a`; 计划文档 `docs/work/T-20261217-04/plan.md` 随归档提交入库. 实施前重新核对 HEAD 与 T-20261217-03 状态.
