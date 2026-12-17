# D-20261217-01 视频缓存上限范围, 单位与 statfs 缺失语义

日期: 2026-12-17

状态: current

决策编号: D-20261217-01

任务编号: T-20261217-03

背景: 高级设置 > 缓存与清理 > 视频缓存上限沿用旧口径: 默认自动模式, 最大值默认 20 GB, 最大值与手动值 1~5000 GB 共用下限, 比例上限 50%, statfs 读不到时退回最大值. 计划 `LanShelf-视频缓存上限整改计划-2026-12-17.md` 已由甲方定稿, 本次由 admin-gate 组织实施. 本记录固定已落地的口径与取舍, 不替代源码与任务包.

## 1. 常量与默认值

| 项目 | 值 | 说明 |
| --- | --- | --- |
| `CAP_MODES` | `unlimited` / `auto` / `manual` | 未变 |
| `DEFAULT_CAP_MODE` | `unlimited` | 新建配置或缺失字段的初始模式; 已存盘值不迁移 |
| `DEFAULT_CAP_CEIL_GB` | `0` | 最大值初始默认; 0 表示不设最大值上限 |
| `DEFAULT_CAP_RATIO` | `10` | 比例默认 10% 未变 |
| `DEFAULT_CAP_FIXED_GB` | `20` | 手动值默认 20 GB 未变 |
| `CAP_FLOOR_GB` | `8` | 自动公式下限未变, 最大值为 0 时仍生效 |
| `CAP_CEIL_MIN_GB` | `0` | 最大值允许 0 |
| `CAP_CEIL_MAX_GB` | `1048576` | 等于 1024 TB |
| `CAP_FIXED_MIN_GB` | `1` | 新增并导出; 手动值独立下限, 防止 0 被归一化接受后回退 20 GB |
| `CAP_RATIO_MIN` / `CAP_RATIO_MAX` | `1` / `99` | 可用空间比例上限由 50 放开到 99 |

默认值变更只影响新建配置或缺字段配置. `normalizeThumbCfg` 不覆盖已存盘的有效旧值; `config/thumbs.json` 当前已存的 `auto / 100 / 20 / 20` 保持不变.

## 2. 上限策略

- `effectiveCapMode`: `PLAY_CACHE_MAX > 0` 时仍锁定为 `manual`; 否则读取网页配置, 缺失回落 `unlimited`.
- `effectiveCapLimit`: `unlimited` 返回 `null`; `PLAY_CACHE_MAX > 0` 返回环境变量字节数; `manual` 使用 `capFixed` (0 等非法值回退 20 GB 仅作策略层兜底, 配置层已将手动值归一化到至少 1 GB).
- `auto` 分支先读可用空间. `free === null` 时返回 `null` 表示不限, 不再退回最大值, 也不把上限当 0. 调用方既有的 `limit === null` 视为不限, 物理约束只在 `freeBytes !== null` 时参与.
- `auto` 能读到可用空间时: `byRatio = free * (capRatio || 10) / 100`; `byFloor = max(8 GB, byRatio)`; `capCeil` 仅在为有限 number 且大于 0 时作为最大值截断, 否则返回 `byFloor`. 因此最大值 0 不截断, 8 GB 下限仍生效.
- 策略实例提供可选 `effectiveCapLimit(freeOverride)` 供服务端同一响应复用一次 statfs 读数; 省略时现读注入的 `cacheFreeBytes`.
- statfs 读不到日志按状态迁移节流: 仅从可读变为不可读时记一行; 恢复可读后再次失败会重新记一行. 不限/手动模式不记该失败日志.

## 3. 服务端接口

- `GET /api/thumbcache` 的 `capMode`, `capLimit`, `capFreeGB`, `capFreeMissing`, `freeBytes` 来自同一份 `readCapState()` 快照, 避免一个响应内多次 statfs 结论不一致.
- `POST /api/thumbcache` 的 `action='cap'` 返回 `capFreeMissing` 与 `capFreeGB`, 供前端在保存数值或切换模式后立即刷新公式与告警; 两者只走响应, 不写入 `thumbs.json`.
- `capFreeMissing` 仅在生效模式为 `auto` 且本次 statfs 读不到时为 `true`; 不限模式, 手动模式, 环境变量锁定模式均为 `false`.
- 请求参数仍由 `normalizeThumbCfg` 夹取兜底: 最大值 0~1048576, 手动值 1~1048576, 比例 1~99. 无新路由, 无数据结构迁移.

## 4. 前端显示, 校验与告警

- 三个可编辑框沿用 `change` 提交, 不新增顶层 function. 先 `trim()` 判空再 `Number()`; 拒绝负数, GB 档非整数, 越界与字母输入 (number 框会把字母清成空串). 拒绝时恢复当前保存值在当前单位下的显示并 toast, 不提交.
- GB/TB 仅在最大值与手动值两行各自独立切换, 存储值始终是 GB 整数. 1 TB = 1024 GB; TB 输入按 `Math.round(n * 1024)` 得 GB 整数后校验范围. TB 显示最多 3 位小数去尾零.
- 单位偏好存在浏览器 localStorage: `fb-cap-ceil-unit` 与 `fb-cap-fixed-unit`, 仅接受 `'gb'` / `'tb'`, 其它值与读取异常回退 GB, 写入异常静默忽略. 切换只更新 localStorage, 该行输入值, min/max/step 与分段选中态; 不调用 `spCapFlush`, 不发 POST, 不把舍入显示值写回. 环境变量锁定或无 cache 权限时仍可切换查看, 输入框保持 disabled.
- 自动只读实际上限: 按精确字节判断 `< 1024 GB` 用 GB 取整, `>= 1024 GB` 用 TB 保留两位小数; 不跟随任何单位偏好, 无切换控件. 读不到时显示 `type=text` 的 `不限`, disabled 且无单位后缀.
- 公式说明行改读精确 `capLimit` 字节, 五分支措辞按计划第 9 节. 比例算式最多保留两位小数; GB 档仅在原始比例结果确实舍入为整数时写 `按四舍五入取整`; TB 档结论写 `按四舍五入保留两位小数, 实际上限为 N TB.`; 最大值/下限限制分支不写取整说明 (包括以 TB 显示并保留两位小数的舍入). 计划样例 `263.9 GB` 的 10% 按实际计算为 `26.39 GB`, 实现显示计算值而不硬编码样例数字.
- 告警与准入始终用服务端精确字节. 显示值 52 GB 而实际上限 51.64 GB 时, 51.8 GB 仍判超限.
- 自动模式且 `capFreeMissing=true` 时: 只读框 `不限`, 公式与正文 `.sp-warn` 均为 `读不到可用空间, 当前不设上限.`, 面板标题 `acc-warn`; 与超限告警互斥. 手动/不限模式不因该字段告警.
- CSS 取消 `.sp-in.capnum.unit` 的 52px 特例; 四个数值框统一 79x32. `#spCacheBody .sp-seg` 的 79px 契约复用于两格单位控件.

## 5. 验收与测试

- `test/cachepolicy.mjs`: 更新默认值/范围/旧断言; 新增最大值 0, 1048576 上界, 比例 1/99, 非数字回落, statfs null, 日志迁移节流断言.
- `test/capcheck.mjs`: 扩为四实例 (普通 / 环境变量锁定 / statfs 缺失 / 旧配置种子); 覆盖 API 默认与归一化, 旧配置不迁移, 原生属性与拒绝规则, GB/TB 往返与任意位小数换算, 两键独立, localStorage 异常回退, 五分支公式, TB 结论, 精确字节告警, 真实 statfs 缺失下的告警互斥, 环境变量锁定切换预览, 1280/560/420 宽布局.
- `test/p0fix.mjs`: 写失败回滚组的默认模式期望由 `auto / 20 GB` 改为 `unlimited / null`.
- `test/syncaliascheck.mjs`: `index.html` CRLF 行数期望按实际更新为 21743, 顶层函数仍 658.
- `test/cachepolicy.mjs` 收尾由 `process.exit()` 改为设置 `process.exitCode`, 避免 Windows 管道上已输出汇总后仍等待 stdout 刷新导致假挂起.
- 证据与最终结果记录在 `docs/work/T-20261217-03/report.md` 与 `verdict.md`.

## 6. 兼容, 回滚与残余风险

- 兼容面: 已存配置不迁移, `PLAY_CACHE_MAX` 优先权不变, `planTrim / admitPlay / trimPlayCache` 的 null 语义不变, 无持久化结构变化.
- 回滚: 单次整改涉及四个产品文件与相关测试/文档, 可按文件整体回到整改前提交; 因默认值已变, 不建议只回退前端或只回退后端.
- 残余风险: 公式的可用空间读数沿用既有 `capFreeGB` 一位小数, 极靠近比例/最大值/8 GB 边界的判断可能与服务端原始字节分支不同; 本次未扩展精确可用字节接口, 属已接受风险. 告警与准入不受此显示近似影响.
- TB 输入按计划先乘 1024 再四舍五入为 GB 整数校验: 最大值小于约 0.00048828125 TB 的正小数会归 0 (不限), 手动值最小可接受值约为 0.00048828125 TB; 界面 min 属性与 toast 下限按显示精度近似表达, 不改变换算规则.
- 既有未修项: POST 回包的 `envLocked` 与 `spCapFlush` 回写列表的 `capEnvLocked` 键名差异不是本次引入, 本次未改; 环境变量锁定时写操作本就被拦截.
