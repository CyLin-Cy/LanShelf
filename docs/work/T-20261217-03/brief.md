# T-20261217-03 任务包

状态: current

## 任务编号

T-20261217-03

## 目标

完整实施 2026-12-17 已定口径的 [视频缓存上限整改计划](plan.md): 默认模式 unlimited, 最大值默认 0 且 0 表示不设最大值上限, 范围与单位换算统一, statfs 读不到时不设上限并给出界面告警, 修复 0 被当假值与小数值静默取整, 补齐对应单元与浏览器回归, 同步当前契约与决策记录.

## 背景摘要

甲方于 2026-12-17 把本计划完整委托给 admin-gate (本会话 lead) 规划, 管理和验收, 允许自行增删协作人员. 计划审核基线 `daac63a`; 当前 HEAD `6d9a3b8`, 之后只合入全屏选区修复与文档归档, 未触及缓存上限代码. 计划全文是口径来源, 本任务包负责实施事实.

## 允许修改的文件

- `src/cache-policy.js` (LF)
- `server.js` (LF)
- `public/index.html` (CRLF)
- `public/app.css` (LF)
- `test/cachepolicy.mjs`
- `test/capcheck.mjs`
- `test/p0fix.mjs` (仅默认值变化导致的旧断言与必要断言辅助)
- `test/syncaliascheck.mjs` (仅 `index.html` CRLF 行数期望随本次新增行更新)
- `test/runall.mjs` (仅 capcheck 说明文字, 如需要)
- `test/README.md` (仅 capcheck 套件说明)
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md` (仅新增或改动本次发现的冲突, 如需要)
- `docs/decisions/D-20261217-01-video-cache-cap-units.md` (新增决策记录)
- `docs/work/T-20261217-03/*`

## 只读范围

`public/sp-util.js`, `src/config-store.js` 及其他 `src/*`, `config/`, 历史任务包, `docs/work/T-20261217-03/plan.md` 原文 (实施时以桌面计划为源, 收尾时迁入并删桌面副本). 如回归暴露其他套件的旧断言, 先记录证据再决定是否扩围, 不静默改无关文件.

## 明确排除的事项

- 不做高级设置 17 个数值框的全域 toast 统一; 本计划只改视频缓存上限三个可编辑框与只读实际上限, 沿用既有 toast 句式.
- 不迁移或重写已有 `config/thumbs.json`; 默认值只影响新建或缺字段.
- 不新增路由, 不改 `PLAY_CACHE_MAX` 优先于网页配置的既有语义, 不改 `planTrim` / `admitPlay` 的 null 语义.
- 不修 `spCapFlush` 回写列表 `capEnvLocked` 与 POST `envLocked` 的既有键名差异.
- 不新增 `public/index.html` 顶层 function, 不新增顶层可变状态污染同步签名; 单位偏好每次读 localStorage 或放函数局部.
- 实施期间不执行 `git commit` / `git push`; 甲方 2026-12-17 收尾时已明确要求提交与迁移归档, 由 `status.md` 与 `manager-close.md` 记录; 不跑无参数 `node test/runall.mjs`.

## 已知候选事实

- `[读码]` `src/cache-policy.js`: 当前 `DEFAULT_CAP_MODE='auto'`, `DEFAULT_CAP_CEIL_GB=20`, `CAP_CEIL_MIN_GB=1`, `CAP_CEIL_MAX_GB=5000`, `CAP_RATIO_MAX=50`; 无 `CAP_FIXED_MIN_GB`. `effectiveCapLimit` 自动分支对 `free === null` 返回 `capCeil * GB`, 且用 `cfg.capCeil || DEFAULT` 与 `Math.min`.
- `[读码]` `server.js` `normalizeThumbCfg` 的 `capFixed` 与 `capCeil` 共用 `CAP_CEIL_MIN_GB`; POST `action='cap'` 回包无 `capFreeMissing`; GET `/api/thumbcache` 的 `capLimit` / `capFreeGB` 各自调用 `cacheFreeBytes`.
- `[读码]` `public/index.html` 的 `spCapPanel` 默认 `auto`, `t.capCeil || 20`, 所有上限框固定 52px 且静态 GB, `spCapLimitFormula` 只读一位小数 `capFreeGB` 且三分支, `spCapFlush` 未回写 `capFreeMissing` 或 `capFreeGB`, `capNums` 仍为 1~50 与 1~5000 且用 `Math.round` 接受小数.
- `[读码]` `public/app.css` `.sp-in.capnum.unit` 为 52px 特例; `#spCacheBody .sp-seg` 默认 79px, `.capseg` 脱钩.
- `[读码]` `test/cachepolicy.mjs` / `test/capcheck.mjs` / `test/p0fix.mjs` 的旧默认值与文案断言按计划第二节第 8 条更新; `cachepolicy`, `p0fix`, `p0gate` 是 groupOnly, 必须显式 `--only`.
- `[读码]` `public/index.html` 顶层 function 658, `spEsc(` 169; `public/index.html` CRLF, 其他源码 LF.

## 验收标准

1. 常量与默认值: `DEFAULT_CAP_MODE='unlimited'`, `DEFAULT_CAP_CEIL_GB=0`, `CAP_CEIL_MIN_GB=0`, `CAP_CEIL_MAX_GB=1048576`, `CAP_FIXED_MIN_GB=1`, `CAP_RATIO_MAX=99`; `DEFAULT_CAP_RATIO=10`, `DEFAULT_CAP_FIXED_GB=20`, `CAP_FLOOR_GB=8` 不变; 已存配置不迁移.
2. 策略: auto 下 `free === null` 返回 `null` 且日志按可用 -> 不可用状态迁移只记一次, 恢复后再次失败可再记; `capCeil=0` 不截断, 仍受 8 GB 下限; 缺失/非有限 capCeil 回落默认 0; 最大值 1048576 GB 与比例 1/99 边界正确; manual 0 在归一化后为 1 而非 20.
3. 接口: POST `action='cap'` 与 GET `/api/thumbcache` 都返回 `capFreeMissing`; POST 同时返回刷新用的 `capFreeGB`; GET 的 `capLimit/capFreeMissing/capFreeGB` 取同一份 statfs 读数; 默认新配置 unlimited/0; 已存 auto/20 保留; `PLAY_CACHE_MAX` 仍锁定 manual.
4. 前端数值: 四个上限数值框均 79x32; 原生 min/max/step GB/TB 正确; 空串与 A 输入拒绝; GB 档小数拒绝; 比例 1~99, 最大值 0~1048576 且 0 合法, 手动值 1~1048576 且 0 非法; 非法值恢复显示当前保存值(含单位视图)并 toast, 不发请求; 合法保存后单位视图不把舍入显示值写回.
5. 单位与只读框: 最大值与手动值各有独立 `[GB|TB]` 分段与 localStorage 键 `fb-cap-ceil-unit` / `fb-cap-fixed-unit`; 切换仅视图, 不保存, 不触发 `spCapFlush`, 不改配置, 异常值回退 GB; 手动隐藏时不出现手动单位切换; 自动只读框按精确字节 `<1024 GB` 四舍五入 GB, `>=1024 GB` TB 两位小数; 精确 32440.32 GB 显 `31.68 TB`; 读不到时文本态 `不限`, 无单位后缀.
6. 公式: 五分支逐字符合计划第 9 节; 仅比例分支原始值需要取整时加 `按四舍五入取整`; TB 只读显示舍入时结论句用 `按四舍五入保留两位小数`; 最大值 0 不说受最大值限制; 读不到时写 `读不到可用空间, 当前不设上限.`; 告警与准入仍用精确字节, 不用显示舍入值.
7. 告警: 自动 + `capFreeMissing` 时面板标题 `acc-warn`, 只读框 `不限`, 正文 `.sp-warn` 一条, 不出现超限告警; 手动/不限不因缺失告警; 读数可用时仍只在 `playBytes > limit` 告警; 环境变量锁定仍显示生效值且不可编辑.
8. 浏览器回归覆盖以上关键路径与窄屏不溢出; 修改的旧断言逐条说明理由.
9. lint, 定向回归与隔离全量通过; 更新 ARCHITECTURE 与决策记录, 完成任务状态, 员工报告与独立验收结论.

## 检查命令

- `node --check src/cache-policy.js`
- `node --check server.js`
- `node test/cachepolicy.mjs`
- `node test/capcheck.mjs`
- `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck`
- `node test/runall.mjs --iso --only=sputilcheck,syncaliascheck,syncgatecheck,syncwiringcheck,partlint,tierlint,dpcheck`
- `node test/runall.mjs --only=doc`
- `node test/fwlint.mjs`, `node test/bomlint.mjs`
- 收尾: `node test/runall.mjs --iso --timeout=600000`

## 证据要求

员工报告写入 `docs/work/T-20261217-03/report.md`, 结论标 `[实测]` / `[读码]` / `[推断]`. 记录改前基线, 改后通过输出, 旧断言改动理由, 行尾与函数计数, 残余风险. 独立验收者结论写入 `verdict.md`.

## 基线提交或基线哈希

基线 HEAD `6d9a3b8`, 当时工作区干净; `public/index.html` 21616 行 CRLF, `public/app.css` 4801 行 LF. 设计依据: `plan.md` 2026-12-17 全文 (审核基线 `daac63a`, 原桌面副本已迁移归档并删除).
