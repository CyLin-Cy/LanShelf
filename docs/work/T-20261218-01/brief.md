# T-20261218-01 任务包

状态: current

## 任务编号

T-20261218-01

## 目标

完整实施已授权的 [高级设置数值框校验与 toast 统一计划](plan.md): 17 个可编辑数值框统一为非空, 有限数, 整数口径与闭区间校验; 非法输入不提交, 恢复原值并弹同一模板 toast; 规格单点定义并生成原生属性与提示; 同步测试, 当前契约与决策记录, 完成任务归档和独立验收.

## 背景摘要

甲方于 2026-12-18 将计划完整交给 admin-gate (本会话 lead) 规划, 管理和验收, 允许自行增删协作人员; 甲方不提供进一步方向. 前置 `T-20261217-03` 的视频缓存上限整改已验收并归档. 本轮计划源为 2026-12-17 桌面副本, 迁移前 SHA-256 `46592B260C3254FCB958D8A2DF238DA447834232FF04065B62AE87A7F81E7A46`, 原文件 29670 字节. 已归档为 `docs/work/T-20261218-01/plan.md`.

## 已定口径

- 17 个可编辑框: 封面 2, 缓存上限 3, 自动清理保留期 4, 搜索 6, 管理员与远程 2; 只读镜像 2, 遮罩态与滑块不参与.
- 模板: `请填 <下界>~<上界> 的整数(<单位>), 已恢复原值`; 允许小数的字段使用 `数字`. 单位随括号, 不再写 ` 月` / ` 日`.
- 顺序: 原始输入 `trim()` 判空 -> `Number()` -> `Number.isFinite` -> 整数档 `Number.isInteger` -> 闭区间; 不允许先 `Math.round`.
- 小数档只校验有限且落在闭区间, 不校验原生 `step`; `evTimeoutMs` / `evCooldownMs` 的范围是 1~60 / 0~600 秒, 存储仍由现有换算取整到毫秒; 管理员小时档 0.02~12 / 0.02~168, 现有 `spUnitMinutes` 存储分钟不变.
- 搜索 `[全部保存]` 任一可见字段非法则整批不提交; 所有非法字段回填配置原值, 只弹首个错误文案.
- 规格表与纯解析校验, 提示生成, 原生属性生成放在 `public/sp-util.js`, 不触达 DOM / SP; `server.js` 的夹取兜底和接口不变.
- 视频缓存上限沿用 `T-20261217-03` 的范围与单位口径; GB 档整数, TB 档允许小数并换算四舍五入为整数 GB, 沿用当前提示边界 `0~1024` / `0.001~1024`.
- 旧测试中 12.7 被静默取整后保存的期望, 搜索 resultMax=0 被服务端夹取后仍提交的期望, 均为本次要纠正的旧行为; 更新理由逐条记录.

## 允许修改的文件

- `public/sp-util.js` (LF)
- `public/index.html` (CRLF)
- `test/sputilcheck.mjs`
- `test/setcheck.mjs`
- `test/admui.mjs`
- `test/capcheck.mjs` (仅当统一规格接入需要补断言; 既有期望应保持通过)
- `test/numcheck.mjs` (新增: 各分区浏览器交互与统一校验回归)
- `test/syncaliascheck.mjs` (仅 `index.html` CRLF 行数期望随新增行更新)
- `test/runall.mjs` (新增 numcheck 条目与 sputil 说明计数)
- `test/README.md` (仅同步 sputilcheck / numcheck 说明)
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md` (仅新增本轮发现的冲突, 如需要)
- `docs/decisions/D-20261218-01-numeric-input-validation.md` (新增决策记录)
- `docs/work/T-20261218-01/*`

## 只读范围

`server.js`, `src/*`, `public/app.css`, `config/`, 历史任务包与历史计划原文不改. 若回归暴露其他套件的旧断言, 先记录证据再决定是否扩围.

## 明确排除的事项

- 不改服务端接口, 归一化, 上限策略与配置数据.
- 不改非数值控件, 文本/路径框, `spBg` 滑块, 只读镜像 `spBrowseMBEcho` / `spCapLimit`.
- 不新增 `public/index.html` 顶层 function, 不改 `public/app.css` 布局.
- 不调步进拒绝小数档的 0.3 秒或 0.025 小时; 只校验范围.
- 未经甲方明确要求不执行 `git commit` / `git push`; 不跑无参数 `node test/runall.mjs`.

## 已知候选事实

- `[读码]` 基线 HEAD `f44bc6f`, 工作区启动时干净; `public/index.html` 21743 行 CRLF, `public/sp-util.js` 740 行 LF, 顶层 function 658, `spEsc(` 调用点 169.
- `[读码]` `public/sp-util.js` 当前 50 个 function 与 7 个 const 类顶层名字, 共 57; `sputilcheck` 未断言顶层总数但头注释与 `runall` note 写 57/50, 需同步为新增后计数.
- `[读码]` 封面 `spOnCover` 只判有限与范围; 保留期委托先 `Math.round`; 搜索只判空串与非有限且无 max; 管理员只判下限且非法静默重画; cap 三框已有字面校验, 共用模板后应保持全部 capcheck 断言.
- `[读码]` `test/setcheck.mjs` 的搜索失焦组固定 resultMax=0 被夹取提交, 空值 toast 匹配 `/数字/`, evTimeoutMs min=0; 镜像同步组输入 12.7 期望 13; 静态文案组钉 `请填 1~100 的整数, 已恢复原值`.
- `[推断]` 真实 Chrome 中 type=number 键入字母不会形成可读 value; 计划第三节表格的 A 案例以脚本赋值 `el.value='A'` (结果为空串) 复核, 行为归入空串分支.

## 验收标准

1. `sp-util.js` 有纯规格表与 `spNumCheck` / `spNumAttrs`; 无 DOM/SP 依赖; 校验顺序与模板逐字正确; 所有 17 框及单位变体的数值, 单位, step 与提示一致.
2. 封面: 2 框补整数校验; 空串/A/负数/小数/上界外拒绝, 恢复旧值并弹模板; browse 拒绝同时恢复 Echo; video 0 合法; 合法保存路径与成功提示保持.
3. 保留期: 4 框共用委托; 月 1~120 / 日 1~3600 整数; 非法恢复并弹模板; 合法单项 patch 保持.
4. 搜索: 6 框原生 max 正确且 evTimeoutMs min=1 max=60; 失焦与 `[全部保存]` 共用校验; 非法不提交, 恢复配置原值并弹带单位模板; `[全部保存]` 遇任一非法整批不发; 小数秒只校验范围, 合法换算毫秒保存.
5. 管理员: 分钟档整数, 小时档小数; 两档上下界均校验; 非法先重画还原再弹模板, 不进确认窗; 合法仍走确认后保存, 原有分钟换算不变.
6. 缓存上限: 3 框改用共用规格与校验, 既有 capcheck 全部通过, GB/TB 属性, 范围, 提示, 单位切换与精度行为无回退.
7. 浏览器回归覆盖 5 个分区代表与全部关键字段, 至少含每字段非法 (空, 负, 越界, 整数档小数) 不提交/恢复/精确 toast, 合法边界可保存; 既有静态与交互断言按新口径更新且无放松.
8. lint, 定向隔离回归与隔离全量通过; `ARCHITECTURE.md`, 决策记录, 报告, 独立 verdict 和计划实施记录落盘; 桌面副本删除.

## 检查命令

- `node test/sputilcheck.mjs`
- `node test/capcheck.mjs`
- `node test/runall.mjs --iso --only=sputilcheck,capcheck,admui,setcheck,numcheck --timeout=600000`
- `node test/runall.mjs --iso --only=syncaliascheck,syncgatecheck,syncwiringcheck,partlint,tierlint,sputilcheck`
- `node test/runall.mjs --only=doc`
- `node test/fwlint.mjs`, `node test/bomlint.mjs`
- 收尾: `node test/runall.mjs --iso --timeout=600000`

## 证据要求

员工报告写入 `docs/work/T-20261218-01/report.md`, 结论标 `[实测]` / `[读码]` / `[推断]`. 记录基线, 实施差异, 旧断言变更理由, 行尾与函数计数, 未改服务端证据, 残余风险. 独立验收者写 `verdict.md`.

## 基线提交或基线哈希

基线 HEAD `f44bc6f065e4c914ec413a6d41ab18ef1ba88159`, 工作区干净. `public/index.html` 21743 行 CRLF; `public/sp-util.js` LF. 初始计划归档时已归一为 ASCII 标点.
