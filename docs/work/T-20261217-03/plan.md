# LanShelf "视频缓存上限" 整改计划

- 日期: 2026-12-17
- 状态: 已实施并验收通过 (T-20261217-03, 2026-12-17; 第一至五节为原计划文案, 实施与验收记录见第六节)
- 范围: "高级设置 > 缓存与清理 > 视频缓存上限" 面板, 服务端上限策略与对应测试
- 关联计划: 高级设置数值框校验与 toast 统一另立文档 `LanShelf-高级设置数值框校验与toast统一计划-2026-12-17.md` (尚未归档入库), 本文不再收录 toast 清单
- 参考代码: `src/cache-policy.js`, `server.js` (normalizeThumbCfg / action=cap / effectiveCapLimit), `public/index.html` (spCapPanel / spCapLimitFormula / spCapFlush / capNums 监听), `public/app.css` (.capnum)
- 存档状态: 已归档入库为 `docs/work/T-20261217-03/plan.md` (2026-12-17, 自桌面临时副本迁移); 任务已实施并验收通过; 上下文压缩或换会话后以本文件为准

## 一. 已确认口径

| 序 | 项目 | 结论 |
| --- | --- | --- |
| 1 | 模式初始默认值 | 由"自动"改为"不限"; 仅初始默认值, 已存盘配置不迁移 |
| 2 | 数值框滚动到负数 | 属缺陷, 三个数值框补 min / max / step 等原生约束; 手输非法值仍由现有校验拒绝 |
| 3 | 可用空间比例范围 | 1%~99% (现为 1%~50%), 默认 10% 不变 |
| 4 | 最大值范围与 0 语义 | 0~1,048,576 GB (0~1024 TB); 0 表示不设最大值上限 |
| 5 | 最大值初始默认值 | 由 20 GB 改为 0; 仅初始默认值, 已存盘配置不迁移 |
| 6 | 最大值单位 | 增加 [GB\|TB] 切换, 1 TB = 1024 GB, 存储仍为 GB 整数 |
| 7 | 自动模式只读"实际上限" | 不跟随 [GB\|TB] 切换, 按数值大小自动选单位: 小于 1024 GB 用 GB 取整; 大于等于 1024 GB 用 TB 最多 2 位小数 |
| 8 | 手动模式"实际上限" | 右侧静态文字 `GB` 改为 [GB\|TB] 切换控件, 与最大值一行的切换各自独立; `capFixed` 范围 1~1,048,576 GB (1~1024 TB) |
| 9 | 数值框尺寸 | 自动模式只读"实际上限", 手动模式可编辑"实际上限"与"最大值"等数值框统一 79x32, 取消 52px 特例 |
| 10 | 公式说明行 | 统一句式与"实际上限为"措辞, 见第 9 节五分支定稿; 只在确实发生舍入时写"按四舍五入取整"; 告警与准入始终用精确字节 |
| 11 | 8 GB 下限 | 保留 (CAP_FLOOR_GB = 8), 自动模式公式在比例算出的小于 8 GB 时抬到 8 GB |
| 12 | statfs 取不到可用空间 | 不设上限 (按不限处理), 不做"退回默认 20 GB"; 仅保留可得的物理磁盘约束 |
| 13 | [GB\|TB] 记住选择 | 按浏览器用 localStorage 记住, 不做全局/跨设备; 两行各存一个键, 互不影响; 首次默认 GB; 存储不可用时回退 GB |
| 14 | 已存盘配置 | 不主动迁移. 本机当前 `config/thumbs.json` 实测为 `capMode: auto`, `capCeil: 100`, `capRatio: 20`, `capFixed: 20` (2026-12-17 审核日读取; 旧记录写的 50/13 已过期). 默认值变化不改变已存值 |
| 15 | statfs 读不到时的界面 | 只读"实际上限"框显示 `不限` (文本态, 不显示单位后缀), 说明行写明读不到可用空间当前不设上限, 面板标题进入告警态 (与 Everything 面板标题同款 acc-warn 橙色边框与三角图标); 仅自动模式触发该告警 |

数值安全边界 (说明, 非改动): 项目内数值均为 JavaScript Number (IEEE 754 双精度), 没有 32 位 int 溢出. 能精确表示的整数上限是 2^53 - 1 = 9,007,199,254,740,991 字节, 换算回 GB 约 8,388,607 GB. 上限取 1,048,576 GB (约 1.126e15 字节), 在安全范围内, 且正好等于 1024 TB, TB 档上限为整数.

## 二. 整改项明细

### 1. 模式初始默认值改为"不限"

- `src/cache-policy.js`: `DEFAULT_CAP_MODE` 由 `'auto'` 改为 `'unlimited'`.
- `public/index.html`: `spCapPanel` 中前端兜底 `t.capMode || 'auto'` 改为 `|| 'unlimited'`.
- `server.js`: `normalizeThumbCfg` 用 `CAP_MODES.has(o.capMode) ? o.capMode : DEFAULT_CAP_MODE`, 随常量自动生效, 无需另改.
- 环境变量 `PLAY_CACHE_MAX` 优先于网页模式 (锁定为 manual), 该行为不变.
- 已确认: 只影响新建配置或配置缺字段时的初始默认值; 已存盘的 `'auto'` 不主动迁移, 由用户自行切换.

### 2. 数值框原生约束

- 位置: `spCapPanel` 内的局部 helper `num(id, val, unit, dis)`; 由它统一为三个框输出 `min` / `max` / `step`.
- 范围口径:
  - `spCapRatio`: min=1, max=99, step=1
  - `spCapCeil`: GB 档 min=0, max=1048576, step=1; TB 档换算为 0~1024
  - `spCapFixed`: GB 档 min=1, max=1048576, step=1; TB 档按换算后的范围
- 只读的 `spCapLimit` 不参与步进, 维持 disabled.
- `change` 校验同步改范围: 比例 1~99; 最大值 0~1048576, 0 合法且表示不限; 手动值 1~1048576, 0 非法; 非法值回读旧值并提示.
- 负数, 小数 (GB 档), 空值仍以 `change` 校验拒绝; 服务端 `clampInt` 继续兜底.
- 注意: 最大值下限放开为 0 后, 空串经 `Number('')` 会得到 0, 被误当成合法的"0 = 不限". 校验必须先显式判空 (trim 后为空串直接拒绝), 再判断数值.

### 3. 可用空间比例 1%~99%

- `src/cache-policy.js`: `CAP_RATIO_MAX` 由 50 改为 99, `CAP_RATIO_MIN` 保持 1, `DEFAULT_CAP_RATIO` 保持 10.
- 前端校验范围与提示文案同步改为 1~99.
- 公式中 `cfg.capRatio || DEFAULT_CAP_RATIO` 对 0 的处理保持不变 (0 非法, 回落默认 10%).
- 8 GB 下限 (`CAP_FLOOR_GB = 8`) 保留不变.

### 4. 最大值范围 0~1,048,576 GB, 初始默认值 0, 0 = 不设最大值上限

- `src/cache-policy.js`:
  - `CAP_CEIL_MIN_GB` 由 1 改为 0; `CAP_CEIL_MAX_GB` 由 5000 改为 1048576.
  - `DEFAULT_CAP_CEIL_GB` 由 20 改为 0 (初始默认值仅用于新建/缺失字段, 已存盘值为 20 或 50 的不迁移).
  - `effectiveCapLimit` 自动分支: 最大值为 0 时不再用最大值截断, 结果 = max(8 GB, 可用空间 * 比例); 最大值为 0 与 8 GB 下限并存, 下限仍独立生效.
  - 现有 `cfg.capCeil || DEFAULT_CAP_CEIL_GB` 的写法会把 0 当假值, 必须改为显式判空 (仅 undefined / null / 非数字回落默认, 0 保持 0); 默认值改为 0 后, 缺省回落结果也是 0.
  - `free === null` (statfs 取不到可用空间): 直接返回 `null` 表示不设上限 (不做"退回默认 20 GB"), 见第 10 节.
- `server.js`: `normalizeThumbCfg` 用 `clampInt(o.capCeil, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, DEFAULT_CAP_CEIL_GB)`, 常量改后 0 通过, 缺省回落 0.
- 前端渲染: `spCapPanel` 中 `t.capCeil || 20` 会把 0 显示成 20, 改为显式判空 (0 正常显示 0; 缺失按 0).
- 手动模式的 `capFixed` 仍是独立字段, 语义不变 (见第 7 节).
- 手动值初始默认值 `DEFAULT_CAP_FIXED_GB` 保持 20 GB 不变 (用户只要求改最大值初始默认, 未要求改手动值默认).

### 5. 最大值增加 [GB|TB] 切换

- 位置: "最大值"一行数值框右侧, 现为静态文字 `GB`, 改为分段控件 `[GB|TB]`.
- 控件形态: 复用现有 `spSeg([['gb','GB'],['tb','TB']], ...)`, 两格短单位不需要脱钩 79px 契约; 动作名与 data 属性按 spSeg 既有约定 (act 名建议与 cap 前缀一致, 例如 `cap-ceil-unit`), 由 `spOnCache` 增加对应分支; 切换不重画面板, 只就地重绘该行数值与单位.
- 仅作用于最大值这一项输入. 默认 GB. 切换只改显示与输入换算, 不改存储值, 不写配置.
- 存储: `capCeil` 始终是 GB 整数.
- 换算: 1 TB = 1024 GB. TB 档输入值 x 1024 后四舍五入为 GB 整数, 再走 0~1048576 校验; 上限为 1024 TB.
- 0 在两档都表示不设最大值上限.
- 显示: GB 档显示整数; TB 档按 GB/1024 显示, 最多 3 位小数, 去掉尾零 (例: 20 GB 显示 0.02 TB, 100 TB 显示 100).
- 仅切换单位且未编辑时不得触发保存, 也不得把显示的舍入值写回服务端 (避免 20.39 GB 显示为 0.02 TB 后被存成 20 GB).
- 记住选择: 按浏览器 localStorage 记住 (建议键名 `fb-cap-ceil-unit`), 取值 `'gb'` / `'tb'`, 缺省或异常回退 GB; 不写入服务端配置, 不跨设备, 不影响手动值一行的单位.
- 读数与写入: 读 localStorage 用 try/catch; 只接受 `'gb'` / `'tb'` 两个字面量, 其它值按 GB; 切换时写值, 不因写失败报错.
- 输入精度: 允许输入任意位小数, 换算时 x 1024 后四舍五入为 GB 整数存储; 显示最多 3 位小数去尾零.

### 6. 自动模式"实际上限"只读框自适应单位

- 不跟随最大值的 [GB|TB] 切换, 也没有切换控件.
- 显示规则:
  - 小于 1024 GB: 用 GB 显示, 取整 (四舍五入).
  - 大于等于 1024 GB: 用 TB 显示, 最多 2 位小数 (四舍五入).
  - 示例: 可用空间 32768 GB, 比例 99%, 最大值 0 -> 实际上限 32440.32 GB, 显示 `31.68 TB`.
- 单位文字 (现为静态 `GB`) 由只读框所在行按实际显示单位动态给出; 只读框保持 disabled.
- 准确字节值由公式说明行给出 (它写原始 GB 算式), 作为精确出处.
- 尺寸统一为 79px 宽 (见第 8 节), `1024.00 TB` 这类最长显示可完整容纳.
- 告警判断 (playBytes > limit) 与准入不受显示舍入影响, 始终用字节比较.

### 7. 手动模式"实际上限"增加 [GB|TB] 切换, capFixed 范围放开

- 位置: 手动模式下"实际上限"一行 (可编辑, 存 `capFixed`), 右侧静态文字 `GB` 改为分段控件 `[GB|TB]`, 与最大值一行的交互一致.
- 仅手动模式出现; 自动模式该行是只读结果, 不显示此切换; 不限模式该行不画.
- 范围: `capFixed` 由 1~5000 GB 放开到 1~1,048,576 GB (1~1024 TB); 服务端 `CAP_CEIL_MIN_GB` / `CAP_CEIL_MAX_GB` 或独立常量随最大值同口径.
- 存储: `capFixed` 始终是 GB 整数. 换算: 1 TB = 1024 GB; TB 输入值 x 1024 四舍五入为 GB 整数.
- 切换只改显示与输入换算, 不改存储值, 不写配置; 未编辑时不得触发保存, 不得回写舍入值.
- 0 不适用于手动值 (下限仍为 1).
- 记住选择: 按浏览器 localStorage 记住 (建议键名 `fb-cap-fixed-unit`), 与最大值一行的键独立, 缺省或异常回退 GB.
- 最大值与手动值两行的切换控件各自独立, 互不影响.

### 8. 数值框尺寸统一

- 现状: `.capnum` 基础 79px 宽; 带 `unit` 类 (自动/手动"实际上限") 为 52px, 其余 (比例/最大值) 为 79px, 故视觉上一大一小.
- 整改: 取消 `.capnum.unit` 的 52px 特例, "视频缓存上限"面板的数值框 (可用空间比例 / 最大值 / 实际上限只读 / 手动实际上限) 统一为 79x32 (同 `.segsize` 口径).
- 只做宽度统一, 不改字号/居中/对齐; 不影响 `.sp-in.num.smnum` 等别处仍在使用的 52px 规则.
- 只读框改为自适应单位后最长约 `1024.00 TB`, 79px 足够容纳.

### 9. 公式说明行 (五个分支定稿)

最大值 0 (不设最大值上限), 比例生效:
```
可用空间 258.2 GB 的 20% 为 51.64 GB; 未设最大值限制; 按四舍五入取整, 实际上限为 52 GB.
```

最大值 0, 下限生效:
```
可用空间 20 GB 的 20% 为 4 GB; 未设最大值限制; 受下限 8 GB 限制, 实际上限为 8 GB.
```

比例生效 (有最大值):
```
可用空间 100 GB 的 10% 为 10 GB; 实际上限为 10 GB.
```

最大值限制生效:
```
可用空间 263.9 GB 的 10% 为 26.4 GB; 受最大值 20 GB 限制, 实际上限为 20 GB.
```

下限限制生效 (有最大值):
```
可用空间 20 GB 的 10% 为 2 GB; 受下限 8 GB 限制, 实际上限为 8 GB.
```

- 统一用"实际上限为" (不再是"结果为"), 与字段名对应.
- "按四舍五入取整"只在原始比例值带小数, 结果确实经过取整时出现; 原始值恰为整数时不写.
- 实际上限框 GB 档取整, TB 档保留 2 位小数 (四舍五入); 说明行算式始终用 GB 精确原始值, 作为精确出处.
- 告警与准入判断始终用精确字节数, 与显示取整无关 (例如原始 51.64 GB, 框里显示 52 GB, 缓存 51.8 GB 仍判超限).
- 只读框 TB 档的舍入说明建议并入结论句: `按四舍五入保留两位小数, 实际上限为 31.68 TB.` (与 GB 档句式对应).
- 8 GB 下限 (`CAP_FLOOR_GB`) 保留.
- 已确认: 统一用"实际上限为"; TB 档舍入说明并入结论句; spCapFixed 的 TB 档提示按"数字(TB)"处理.

### 10. statfs 取不到可用空间时: 不设上限

- `src/cache-policy.js` `effectiveCapLimit` 自动分支: `free === null` 时不再返回 `capCeil * GB`, 改为返回 `null` (表示不限).
- 调用方 `planTrim` / `admitPlay` 已把 `limit === null` 当作不限处理 (跳过策略约束), 无需另改; 物理磁盘约束在 `freeBytes !== null` 时才参与, 读不到时同样跳过.
- 不实现"退回默认 20 GB": 该读数失败不是安全问题, 静默退回 20 GB 会让不知情用户遇到"磁盘明明够却被拒转封装"且界面看不到原因; 占用与清理面板本身能看到缓存大小.
- 日志记录一行读数失败说明.
- 界面呈现 (已确认):
  - 自动模式下 statfs 读不到 (服务端 `capLimit` 为 null 且 `capFreeGB` 为 null): 只读"实际上限"框显示 `不限`, 改为文本态 (type=text, 只读, disabled 语义), 不显示单位后缀.
  - 公式说明行此时不写算式, 改为一句陈述: 读不到可用空间, 当前不设上限.
  - 面板标题进入告警态: `spAcc` 的 `opt.warn` 为真, 渲染 `acc-warn` 类 (橙色边框, 标题底色, 左侧三角图标, 与截图里 Everything 面板标题一致).
  - 告警判据: 自动模式且读不到可用空间时 `warn` 为真; 手动模式与不限模式不需要 statfs 读数, 不因读不到而挂告警; 能读到读数时仍按超限判据 (playBytes > limit) 决定告警.
  - 面板正文顶部同时给一行 `.sp-warn` 说明 (与超限告警同款位置), 内容说明读不到可用空间当前不设上限.
- 8 GB 下限只在能读到可用空间, 比例值参与计算时才生效; 读不到时不走公式.
- 前端取态: 服务端现有 `capFreeGB` 读不到时为 null, 自动模式 `capLimit` 此时也为 null, 前端可据此判定; 如有歧义可另增显式字段 (实施时定).
- 前端取态定案: 仅靠 `capLimit === null` 无法区分"不限模式"与"自动模式读不到可用空间". 服务端 GET /api/thumbcache 增加显式字段 `capFreeMissing: boolean` (仅自动模式且 statfs 读不到时为 true, 其它情况 false); 前端三个判据分别用 `mode` (`capMode`), `capFreeMissing`, `capLimit`, 不靠 null 猜.
- 告警与超限并存的处理: `capFreeMissing` 为真时上限不存在, 超限判据 (playBytes > limit) 跳过, 只挂"读不到可用空间"那一条告警; 两条告警不同时出现.

## 三. 涉及文件与测试

- 源码: `src/cache-policy.js`, `server.js`, `public/index.html`, `public/app.css`.
- 现有会受影响的断言 (实施时需同步更新):
  - `test/cachepolicy.mjs`: `DEFAULT_CAP_MODE === 'auto'`, `DEFAULT_CAP_CEIL_GB === 20`, `CAP_CEIL_MIN_GB === 1`, `CAP_CEIL_MAX_GB === 5000`, `CAP_RATIO_MAX === 50`, "默认值未变"那组, `capCeil: 0` 回落 20 的旧断言, `free: null` 时自动模式返回 `capCeil * GB` 的旧断言.
  - `test/capcheck.mjs`: 面板数值, 上限范围, 模式默认, 说明行正则 (`结果为 N GB`) 相关的断言.
  - `test/p0fix.mjs`, `test/p0-gate.mjs`, `test/trimplan.mjs`, `test/admit.mjs` 等对上限常量或默认模式有依赖的用例.
- 建议新增断言: 最大值 0 不截断且受 8 GB 下限约束; 空串不被当成 0; statfs 读不到时返回不限; statfs 读不到时只读框显示 `不限` (无单位), 说明行写读不到可用空间, 标题带 acc-warn; 能读到时不误挂告警; 最大值与手动实际上限的 [GB|TB] 切换往返不丢值且不写盘, 任意位小数输入按换算取整; 两行单位各自独立; localStorage 记住与回退 GB; 只读框 32440.32 GB 显示 31.68 TB, GB 档取整; 30.12 GB 这类小数显示; 滚动/步进不低于 min; 比例 99 与 1 边界; 四个数值框宽度均为 79px; 说明行五个分支措辞与"按四舍五入取整"出现条件.
- 验证命令 (实施后): `node test/fwlint.mjs`; `node test/bomlint.mjs`; `node test/runall.mjs --only=doc`; 定向 `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck`; 整组 `node test/runall.mjs --iso`. 注意 `cachepolicy`, `p0fix`, `p0gate` 在 SUITES 里标了 `groupOnly`, 不会被默认 `--iso` 选中, 必须像上面这样显式列出 (详见第五节). 单套件也可直接 `node test/cachepolicy.mjs`, `node test/capcheck.mjs`.
- 文档: 更新 `docs/current/ARCHITECTURE.md` 相关处, 在 `docs/decisions/` 补一份决策记录, 建 `docs/work/<TASK_ID>/` 任务包.

## 四. 剩余待确认项

1. 实施时机: 本计划尚未动手, 等用户明确指示后再改项目.

原 toast 规范与界面呈现等事项均已拍板或拆出, 无其他待确认口径. 高级设置数值框校验与 toast 统一见独立计划文档. 审核与实施方案规划见第五节.

## 五. 审核与实施方案规划 (2026-12-17; 仅审核与规划, 项目未改动)

### 1. 审核结论

- 口径成立, 可实施. 整改不是 10 个并列功能, 而是一条贯穿链路: 常量 -> `effectiveCapLimit` 策略 -> `normalizeThumbCfg` 归一化 -> `GET/POST /api/thumbcache` 字段 -> 前端渲染 / 校验 / 公式 / 告警 -> CSS 尺寸, 加测试与文档. 估算产品代码改动 4 个文件: `src/cache-policy.js`, `server.js`, `public/index.html`, `public/app.css`; 无数据结构迁移, 无服务端新增路由.
- 审核方式与证据强度: 本次只读当前源码与文档, 未改任何项目文件, 未启动服务, 未跑测试. 下方核对结论均为 `[读码]`. 工作区干净 (HEAD `daac63a`), `git ls-files --eol` 确认 `src/cache-policy.js` / `server.js` / `public/app.css` 为 LF, `public/index.html` 为 CRLF, 实施时保持各自行尾.
- `config/thumbs.json` 当前实测为 `capMode: "auto"`, `capCeil: 100`, `capRatio: 20`, `capFixed: 20`; 旧记录的 50 / 13 已过期 (第一节表格已更正). 默认值修改不得改写这份已存配置.

### 2. 逐项核对 (行号为审核当日, 实施时以符号名核对)

| 计划项 | 核对结果与代码位置 |
| --- | --- |
| 常量当前值 | 属实. `src/cache-policy.js` L22-25, L29-33: `DEFAULT_CAP_MODE='auto'`, `DEFAULT_CAP_CEIL_GB=20`, `DEFAULT_CAP_FIXED_GB=20`, `CAP_FLOOR_GB=8`, `CAP_CEIL_MIN_GB=1`, `CAP_CEIL_MAX_GB=5000`, `CAP_RATIO_MIN=1`, `CAP_RATIO_MAX=50`. |
| 0 会被当假值 | 属实, 共三处: (1) `src/cache-policy.js` L102 `const ceil = (cfg.capCeil || DEFAULT_CAP_CEIL_GB) * GB`, 0 会回落 20; 默认值改 0 后虽碰巧得 0, 但 L103 `Math.min(ceil, ...)` 会把上限压成 0, 必须按"最大值为 0 则跳过截断"分支. (2) `public/index.html` L15169 `t.capCeil || 20` 会把 0 显示成 20. (3) `public/index.html` L15185 / L15191 `(limit || 0)` 不能区分"不限"与"读到 0". |
| 空串陷阱 | 属实. 服务端 `clampInt` (server.js L4970-4974) 对 `Number('') = 0` 会返回 0; 前端 `Number('') = 0`. 最大值允许 0 后, 前端 `change` 必须先 `trim()` 判空再转数字; 服务端兜底允许把空串收成 0 属既有行为, 不据此放宽前端. |
| 前端当前校验不拒绝小数 | 计划第 2 节写 "小数 (GB 档) ... 仍以 change 校验拒绝", 但现状不符: `public/index.html` L15626-15634 用 `Math.round(Number(inp.value))`, 12.7 会被悄悄存成 13 并提示已保存. 实施时需在 GB 档显式新增 `Number.isInteger(n)` 拒绝; TB 档先 `Math.round(n * 1024)` 换算成 GB 整数再走范围校验. 这是整改新增行为, 不只是"保持现有校验". |
| 手动值下限与最大值下限不同 | 属实. 现状 `normalizeThumbCfg` (server.js L5051, L5053) 中 `capCeil` 与 `capFixed` 共用 `CAP_CEIL_MIN_GB`. 该常量改为 0 后 `capFixed: 0` 会通过归一化, 随后 `effectiveCapLimit` 的 `cfg.capFixed || DEFAULT_CAP_FIXED_GB` 又把它变成 20 GB, 与 "手动值 0 非法, 范围 1~1048576" 冲突. 实施必须给手动值单独的下限常量 (建议 `CAP_FIXED_MIN_GB = 1`), 或 server 端对 capFixed 单独以 1 为下限. |
| 前端默认与公式 | 属实. `spCapPanel` L15116 `t.capMode || 'auto'`; `spCapLimitFormula` L15225-15254 只读 `SP.thumb.capFreeGB/capRatio/capCeil`, 缺读数回 `结果为 N GB`, 有读数三分支且尾句为 `; 结果为 N GB.`; `floor = 8` 硬编码. L15245 `if (rawByRatio > ceil)` 在 ceil 为 0 时会恒真, 必须改为 `ceil > 0 && rawByRatio > ceil`. |
| 公式调用参数丢精度 | 需注意. `spCapPanel` L15191 传给公式的是 `Math.round((limit || 0) / GB1)`, 已把字节数取整成 GB 整数. 新的五分支措辞与 TB 两位小数显示需要精确的实际上限, 建议公式改为读取 `SP.thumb.capLimit` (字节) 自行换算, 或传入字节数; 否则 "51.64 GB 四舍五入为 52 GB" 与 TB 显示会缺少原始值. |
| 自动只读框与手动行渲染 | 属实. L15182-15187 统一用 `num(...)` 加静态 `<span class="capunit">GB</span>`; 手动行与自动只读行, 最大值行都要改结构: 自动只读框按 limit 字节自适应 GB / TB 单位并保持 disabled; 手动行右侧 `GB` 改为 `spSeg([['gb','GB'],['tb','TB']], ...)`; 最大值行同样改分段; 最大值框的 `num()` L15153-15157 当前没有 min / max / step 属性. 读不到可用空间时只读框需 `type="text"` + `value="不限"` + disabled 且无单位文字, 现有 `num()` 不支持文本态, 需在此处单独处理或扩展 num. |
| 单位切换事件与接线 | 可行. `#spCacheBody` 的 click 委托绑定在 `spOnCache` (`bound` 数组 L18334-18353). `spOnCache` 现有 `cap-mode` 分支在 L19717-19734; 新增两个单位切换动作 (如 `cap-ceil-unit`, `cap-fixed-unit`) 走同一处即可. `spSeg` 定义在 L10256-10279, 输出 `data-a` = opt.act, `data-v` = 选项值, 选中态 `aria-pressed="true"`; 切换后仅更新展示, 不得调 `spCapFlush`. `spSegPress` (L14615-14620) 只翻 aria 状态. |
| 前端提交回写 | 属实. `spCapFlush` L14626-14644 只回写 `['capMode','capCeil','capRatio','capFixed','capLimit','capEnvLocked']` 与 `capModeEffective`; 新字段 `capFreeMissing` 必须同时由服务端 POST action=cap 返回并加入该回写列表, 否则 POST 后字段变旧. 观察到现有 POST 返回键名是 `envLocked` 而回写列表用 `capEnvLocked` (既有不一致, 非本计划必须修). 注意: 不要为了记住单位把字段塞进 `SP.thumb` / `SP.cfg`, 同步总线签名由整槽派生 (`spSyncStable`), 会额外触发重画; 单位偏好直接每次读 localStorage 或独立模块变量. |
| GET / POST 接口现状 | 属实. GET L11545-11574 下发 `capLimit` / `capMode` / `capFreeGB` (1 位小数) / `capEnvLocked`; 管理员额外 `capCeil/capRatio/capFixed`. POST L10701-10722 返回 `capMode, capCeil, capRatio, capFixed, capLimit, capModeEffective, envLocked`. `capFreeMissing` 需在两处返回: `effMode === 'auto' && cacheFreeBytes() === null`. 现有 GET 在 `capLimit` 与 `capFreeGB` 两条路径各自调 `cacheFreeBytes()`; 建议 `capFreeMissing` 与 `capFreeGB` 共用一次读数, 避免同一响应两次 statfs 结论不一致. |
| statfs 读失败与调用方 | 属实. 策略层 `effectiveCapLimit` L96-103 自动分支; `planTrim` L117-120 对 null 上限返回空计划; `admitPlay` L171-198 物理约束只在 `freeBytes !== null` 时判, 策略约束在 `capLimit === null` 时跳过; `trimPlayCache` L204-219 跟随. 因此策略层 `free === null -> null` 不需要改调用方. 另 `server.js` L7366-7372 的清理后复核 `planTrim(..., effectiveCapLimit())` 也需在 null 时自然跳过得益于既有逻辑, 实施后需在 `p0fix` / `admit` 回归确认. |
| 读失败日志会刷屏 | 新发现. 计划第 10 节要求 "日志记录一行读数失败说明", 但 `effectiveCapLimit` 被 GET 轮询 (thumb 域每分钟及 SSE 失效), 每次准入, 每次转封装前清理调用. 若在 `free === null` 分支无条件 `log(...)`, 无 statfs 的环境会持续刷日志. 实施需节流: 仅在状态由可用变为不可用时记一行 (或至少数分钟一次), 并保留原有 `cacheFreeGB === null` 无日志的现状判断. 这是实现口径, 建议按状态迁移记一次. |
| 只读框自适应与阈值 | 按计划: `limit / GB < 1024` 显 GB 四舍五入整数; `>= 1024` 显 TB 两位小数 (`32440.32 GB -> 31.68 TB`). 建议阈值按 limit/GB 的精确值判断, 不先取整 (否则 1023.6 GB 会被先取成 1024 再切 TB). 告警 `over = limit !== null && playBytes > limit` 保持字节比较; 新增 `capFreeMissing` 为真时 `over` 必须为 false 且 `warn` 为 true. |
| 告警复用 | 可行. `spAcc(key, title, bodyHtml, opt)` L14649-14684 已按 `opt.warn` 输出 `acc-warn`, `.wico` 图标恒在 DOM, 靠 `.acc-warn` 显示; `.sp-warn` 样式已在 app.css L3347. `spRenderCache` L15540-15544 调 `spCapPanel` 并传 `{ warn: capPanel.warn }`. 只需 `spCapPanel` 的 `warn` 与 `warnHtml` 增加 `capFreeMissing` 分支, 并保证与 `over` 互斥 (读不到时 limit 为 null, over 自然 false). |
| CSS | 属实. `app.css` L3501-3503: `.sp-linerow .grow > .sp-in.capnum` 为 79x32, `.sp-in.capnum.unit` 为 52px; 删除或取消 `.unit` 特例即可. 新增 `[GB|TB]` 分段可用 `#spCacheBody .sp-seg{width:79px}` (L3491) 现有规则, 但注意 L3491 作用于 `#spCacheBody` 内所有 `.sp-seg`, 而 `.capseg` 三档靠 L3497 `width:auto` 脱钩, 两格单位控件用默认 79 宽正好; 需确认窄屏 (560 / 420 等媒体查询) 不溢出, 验收加一条布局检查. 不动 `.sp-in.num.smnum` 等别处 52px 规则. |
| 无新增顶层函数更稳 | `public/index.html` 顶层函数数被多处钉死为 658: `sputilcheck` L456, L461-462, `syncwiringcheck` L125, `syncgatecheck` L132, `syncaliascheck` L139, 以及 `public/parts.json` 条目数 658. 本计划无需新增顶层函数; 若新增必须跑 `tools/dev/parts.mjs` 更新 parts.json 并同步这些断言, 否则 4 个套件会红. 建议把单位换算 / 格式化做成 `spCapPanel` 内局部 helper 或内联. |
| 环境变量锁定与权限锁 | 现有 `envLocked` 置灰模式三档与数值框 (L15135, L15155, L15196), `cacheDeny` 通过 `spNeedNumDisabled` 置灰数值框. 新增两个单位分段控件属纯视图偏好, 不提交配置; 计划未规定是否随权限/环境变量锁定. 建议: 三档区已锁时不拦单位查看切换, 但绝不发保存请求; 若实施时希望与模式一致置灰, 走 `need: 'cache'` 或 `dis`, 并在计划中写明. |

### 3. 审核发现的问题与风险清单

1. **必须修口径冲突**: 手动值下限必须与最大值下限分开. 直接把 `CAP_CEIL_MIN_GB` 改 0 会让 `capFixed=0` 通过归一化, 再被 `|| 20` 静默变成 20 GB. 方案: 新增 `CAP_FIXED_MIN_GB = 1` (导出并在 server.js 解构, `capFixed` 用它; 前端校验同用 1), `CAP_CEIL_MIN_GB` 改 0.
2. **必须改 `effectiveCapLimit` 截断分支**: 最大值为 0 时必须跳过 `Math.min(ceil, ...)`, 只保留 `Math.max(floor, byRatio)`; 不能把 `ceil=0` 直接带入 `Math.min`. 同时 `cfg.capCeil` 取默认要显式判 `typeof === 'number' && Number.isFinite` 而不是 `||`.
3. **必须新增 GB 档小数拒绝**: 现状 `Math.round` 接受小数; GB 档需 `Number.isInteger(n)` 拒绝并回读原值加提示 (与 toast 统一计划口径联动).
4. **必须由服务端返回 `capFreeMissing` 并接通回写**: 仅靠 `capLimit === null` 分不清不限模式与自动读不到. GET 与 POST 都要给; `spCapFlush` 回写列表要加; `spThumbPick` 会自动透传新字段 (不在 skip 集合), 无需另改.
5. **建议修公式入参**: 公式改用精确 `capLimit` 字节, 不再用 `Math.round` 后的 GB 整数; 否则无法正确判断 "按四舍五入取整" 与 TB 两位小数.
6. **读失败日志需节流**: 避免无 statfs 环境每个轮询/准入写一行日志.
7. **测试命令缺口**: `cachepolicy`, `p0fix`, `p0gate` 在 `test/runall.mjs` 的 SUITES 中标注 `groupOnly: true`, 默认 `--iso` 全量**不会**选中它们. 原计划的 `--iso` 单独跑会漏掉最直接受影响的策略/服务端断言. 定向命令必须显式列出, 见下节步骤 6. `capcheck` 无 groupOnly, 会被默认全量选中, 但仍单独列在定向命令里.
8. **已知测试断言会红 (预期, 需随改)**: `test/cachepolicy.mjs` L60 默认值 (`auto/20/20` -> `unlimited/0/10/20`), L62 范围 (`1/5000/1/50` -> `0/1048576/1/99`), L73-74 空 / undefined capMode 回落 (`auto` -> `unlimited`), L91 `free: null` 期望由 20GB 改为 null, L93 `capCeil: 0, capRatio: 0` 期望由 20GB 改为按默认 10% 且无最大值截断 (300GB 磁盘 -> 30GB, 需按实现的 floor 规则核对); `test/capcheck.mjs` L235 正则 `结果为 20 GB` 与 L289 正则 `结果为` 需改 `实际上限为`; `test/p0fix.mjs` L316 失败回滚断言期望 `capMode==='auto' && capLimit===20*GB`, 默认改为 unlimited/0 后应改为 `capMode==='unlimited' && capLimit===null` (或给该夹具显式写旧配置). 其余 `p0fix`/`p0gate`/`trimplan`/`admit` 的 cap 断言显式 POST 了模式与数值, 不受默认值影响 (审核只读确认, 实施时以实跑为准).
9. **精度边界提示**: `capFreeGB` 目前是 1 位小数 (`Math.round(fb/GB*10)/10`), 前端五分支公式用它重算 `rawByRatio` 判断分支, 在极少数临界点可能与服务端用原始字节算出的分支不一致 (如 266.6 x 3% = 7.998 的既有注释案例). 现有代码有同样的取舍; 本次整改可维持现状, 若要彻底消除, 需服务端额外下发分支或精确可用字节 (超出本次已定字段范围, 实施时如要做需另行确认). 新增 UI 断言应避免卡在临界点.
10. **只读框文本态实现**: `num()` 只输出 `type="number"`, 需要为自动读不到的分支单独输出 `type="text"` + `disabled` + `value="不限"` 且不渲染 `.capunit` 后缀; 该框仍归 "实际上限" 行, 布局宽度 79x32 保持一致. 空串判空与 `type=number` 的 `inp.value === ''` 都要处理 (输入字母 A 时 value 为空串).
11. **只读框/单位切换的 DOM 局部更新**: 单位切换只改本行显示的数值字符串, min/max/step, 以及该行分段选中态; 不调用 `spCapFlush`, 不写 `config/thumbs.json`. 简单把整个 `spRenderCache()` 重画会丢焦点/折叠问题 (SP.acc 保留但焦点丢), 计划既定口径是 "就地重绘该行", 实施按此做. 注意切换仅改显示后若用户直接点击行外失焦, 不能把显示舍入值回写 (例如 64 GB 显 0.063 TB, 直接切回不编辑时仍以存储的 64 GB 格式化显示; 不触发 change 或 `v === cur` 早退不保存).
12. **小口径建议 (不阻塞, 实施时在文档写明)**: (a) 自动只读框单位阈值按精确 `limit/GB >= 1024`; (b) TB 档输入 `step="any"`, 范围在换算为 GB 整数后再校验 (`capCeil` 允许 0, `capFixed` 下限 1); GB 档 `step="1"`; (c) 环境变量锁定或无 cache 权限时单位切换控件仍可切换查看 (纯视图), 不触发保存; (d) 单位偏好读写用 try/catch, 仅接受 `'gb'` / `'tb'`, 其它值回落 `'gb'`.
13. **当前计划未涉及但需知晓**: `spCapFlush` 回写列表里的 `capEnvLocked` 与 POST 实际返回的 `envLocked` 名称不一致 (既有); 本次不强制修, 但不要误以为回写列表已覆盖环境变量状态. 新增字段不要沿用错名.

### 4. 实施方案与建议顺序 (共 7 步, 含准备与收尾; 暂不执行, 等用户明确指令)

原则: 先后端策略与接口, 再前端展示与交互, 最后 CSS 与回归收尾; 每步都能独立验收与回滚. 先做 `src/cache-policy.js` 的理由: 纯函数 + 可注入桩, `cachepolicy.mjs` 直接断言, 无需浏览器/服务, 是整条链路的语义源头; 它未定时前端和接口都没有稳定依据.

- **步骤 0 准备 (只读)**: `git status --short` 确认无其它会话改动; 记录 HEAD; 按符号名复核 `src/cache-policy.js` 常量与 `effectiveCapLimit`, `server.js` `normalizeThumbCfg` / `action=cap` / GET `/api/thumbcache`, `public/index.html` `spCapPanel` / `spCapLimitFormula` / `spCapFlush` / `spRenderCache` / `spOnCache`, `app.css` `.capnum`.
- **步骤 1 策略层 (src/cache-policy.js + test/cachepolicy.mjs)**:
  - 改 `DEFAULT_CAP_MODE='unlimited'`, `DEFAULT_CAP_CEIL_GB=0`, `CAP_CEIL_MIN_GB=0`, `CAP_CEIL_MAX_GB=1048576`, `CAP_RATIO_MAX=99`; 新增导出 `CAP_FIXED_MIN_GB=1`; `DEFAULT_CAP_FIXED_GB=20`, `DEFAULT_CAP_RATIO=10`, `CAP_FLOOR_GB=8` 不动.
  - `effectiveCapLimit` auto: `free === null` 返回 null; `ceilGB` 显式数值判空; 仅 `ceilGB > 0` 时截断, `ceilGB === 0` 时不设最大值上限只保留下限.
  - 读失败日志在状态迁移时记一次 (节流口径见 2.3 第 6 条).
  - 同步更新 `test/cachepolicy.mjs` 旧断言, 新增: 0 不截断且 floor 生效; 最大 1048576; 最小 0; 比例 1/99 边界; `free: null` 自动返回 null; `playCacheMax` 覆盖仍优先; `capFixed` 最小 1 不在本文件但常量导出可断言.
  - 验收: `node test/cachepolicy.mjs` 全绿.
- **步骤 2 服务端配置与接口 (server.js)**:
  - 顶部解构 `CAP_FIXED_MIN_GB`; `normalizeThumbCfg` 中 `capFixed` 用 `clampInt(o.capFixed, CAP_FIXED_MIN_GB, CAP_CEIL_MAX_GB, DEFAULT_CAP_FIXED_GB)`, `capCeil` 继续用 `CAP_CEIL_MIN_GB` (现为 0); 默认值随常量生效.
  - GET `/api/thumbcache`: 增加 `capFreeMissing: effMode === 'auto' && cacheFreeBytes() === null` (与 `capFreeGB` 共用同一次读数更佳); 可选同步让 `capLimit` 与 `capFreeMissing` 一致 (现状 `effectiveCapLimit()` 内部再读一次 statfs, 有极小竞态). POST `action='cap'`: 返回体加 `capFreeMissing` (以及可选 `capFreeGB` 供前端即时刷新公式, 不加也可依赖后续快照), 保持现有键名约定.
  - 验收: 更新并运行 `node test/fwlint.mjs`; 定向跑 `node test/runall.mjs --iso --only=p0fix,p0gate,capcheck` (需按步骤 6 先改测试期望); 确认默认新建配置为 unlimited / 0 且已存 `config/thumbs.json` 不迁移.
- **步骤 3 前端数值与基础渲染 (public/index.html)**:
  - `spCapPanel` 默认 `mode = t.capMode || 'unlimited'`; `capCeil` 显式判空 (0 显示 0, 缺失按 0), `capRatio` / `capFixed` 同理保留; `num()` 增加 min / max / step 参数输出, 提供自动/手动实际框的文本态处理.
  - `capNums` 校验 (L15616-15636): 最大值 GB 档 0~1048576, 手动值 1~1048576, 比例 1~99; 先判空串; GB 档要求整数; 非法回读原值并 toast (toast 文案统一另立计划, 此处只改范围和判定; 若先实施本计划需保持现有文案格式不另造); 手动值与最大值下限不同.
  - 先不接 GB/TB 切换, 先让新的数值边界与默认值通过; 可同步调用现有 `capcheck` 更新后的断言.
- **步骤 4 单位切换, 自适应只读框与公式 (public/index.html)**:
  - 最大值行 / 手动实际上限行右侧改 `spSeg([['gb','GB'],['tb','TB']], 当前单位, { act: 'cap-ceil-unit' | 'cap-fixed-unit', ... })`; 当前单位每次从 localStorage 读 (`fb-cap-ceil-unit` / `fb-cap-fixed-unit`, 仅 'gb'/'tb', 异常回退 'gb'); 手动行只在 manual 模式渲染, 自动行不画切换, 不限模式不画行.
  - `spOnCache` 增加两个分支: 更新 localStorage, 就地刷新该行输入值/范围/单位与分段选中态; 不发 POST, 不写盘; 仅切换不触发 change 保存.
  - 换算与格式: 1 TB = 1024 GB; TB 输入 `Math.round(n * 1024)` 得 GB 整数; 最大值范围 0~1048576 GB, 手动值 1~1048576 GB; TB 显示最多 3 位小数去尾零; GB 显示整数; 自动只读框按 limit 字节: `<1024 GB` 取整显 GB, `>=1024 GB` 显 TB 最多 2 位小数; 读不到 (capFreeMissing) 显 `不限` 文本态无单位.
  - 五分支公式: `spCapLimitFormula` 改用精确 limit (字节或精确 GB, 建议读 `SP.thumb.capLimit`), 输出定稿的五句 + TB 舍入句; `ceil === 0` 不再走最大值限制分支; 缺读数 / capFreeMissing 时输出 "读不到可用空间, 当前不设上限."; 仅比例结果确需取整时写 "按四舍五入取整"; 带最大/最小值限制的句子不写取整.
  - 告警: `capFreeMissing` 时 `warn = true`, 正文顶部 `.sp-warn` 写明读不到可用空间当前不设上限, 面板 `opt.warn` 触发 `acc-warn`; `over` 与 `capFreeMissing` 互斥; 手动/不限模式读不到不告警; 能读到仍按 `playBytes > limit`.
  - `spCapFlush` 回写列表加入 `capFreeMissing` (及 POST 若返回 capFreeGB 则一并回写).
  - 验收: 浏览器断言覆盖 (capcheck 扩展或新探针): 默认新建配置显示不限; 最大 0 显示 0 且自动公式无最大值限制; 五个分支文案; 32440.32 GB -> 31.68 TB; 30.12 GB / GB 档取整; TB 切换往返不改存储不写盘; 两键独立; localStorage 异常回退; 读不到可用空间时只读框 `不限` 无单位 + acc-warn + 正文告警, 且能与否超限告警互斥; 环境变量锁定仍显示环境变量值; 所有数值框含新单位控件布局.
- **步骤 5 CSS (public/app.css)**:
  - 删除 `.sp-in.capnum.unit{width:52px}` 或改为统一 79px; 四个数值框 (`spCapRatio`, `spCapCeil`, `spCapLimit`, `spCapFixed`) 均 79x32; 不动 `.sp-in.num.smnum` 等别处规则; 核对窄屏媒体查询下单位分段不挤出面板.
  - 验收: `node test/fwlint.mjs`; 与步骤 4 一起跑浏览器断言; 需要时截图核对 1280/设备窄宽度.
- **步骤 6 定向回归 (自起隔离实例, 不动真实 8787)**:
  - `node test/fwlint.mjs`, `node test/bomlint.mjs`.
  - `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck` (显式列出 `groupOnly` 套件; 等价单独 `node test/cachepolicy.mjs` 等).
  - 若改了 `public/index.html` 结构或函数计数, 追加 `node test/runall.mjs --iso --only=sputilcheck,syncaliascheck,syncgatecheck,syncwiringcheck,partlint,tierlint,dpcheck` (或 `node test/sputilcheck.mjs` 等; 按当时 `test/README.md` 选组). 未改文档前不必跑 `doc` 组, 但有注释 / 文档改动时跑 `node test/runall.mjs --only=doc`.
  - 断言要求: 直接受影响的套件全绿; 记录每条旧断言改动理由.
- **步骤 7 收尾 (仅在用户指示实施后)**:
  - `node test/runall.mjs --iso` 全量隔离回归 (注意 `groupOnly` 套件不在默认全量内, 以步骤 6 结果补足).
  - 更新 `docs/current/ARCHITECTURE.md` (上限常量 / 默认 / statfs null 语义 / `capFreeMissing` 字段), 在 `docs/decisions/` 记一份决策 (编号按届时既有序列), 建 `docs/work/<TASK_ID>/` (brief / status / report 与验收记录); `CHANGELOG.md` 与 `test/定案-*.md` 是否需要按当时规则定.
  - 仅在用户明确要求时本地提交: `git add -- src/cache-policy.js server.js public/index.html public/app.css test/<改动测试> docs/...`, 不用 `git add -A`; 提交前复核 `git diff --stat` 与行尾 (`public/index.html` 仍 CRLF, 其余 LF).

### 5. 工作量, 依赖与回滚

- 预估: 后端策略与 server.js 约 40-70 行有效改动; 前端约 150-250 行 (含新分支与格式化); CSS 约 1-2 行; 测试改动/新增约 100-200 行; 文档若干. 主要工作量在前端数值/单位/公式/告警与对应浏览器断言, 不在核心公式 (公式本身只有 1 个 min / max 分支和 1 个 null 分支).
- 依赖顺序: 步骤 1 (策略) -> 步骤 2 (server 归一化与接口) -> 步骤 3 (前端基础) -> 步骤 4 (前端交互与公式) -> 步骤 5 (CSS) -> 步骤 6/7 回归与收尾. 步骤 5 可与步骤 4 并行做, 但需同轮验证. 步骤 2 的 `capFreeMissing` 字段依赖步骤 1 的 `effectiveCapLimit` null 语义稳定; 步骤 4 的告警/只读框依赖步骤 2 的字段.
- 兼容面: 已存配置不迁移; 环境变量 `PLAY_CACHE_MAX` 仍优先; `planTrim` / `admitPlay` / `trimPlayCache` 的 null 语义无需改; `PUT` 无新路由. 持久化字段仍 `capMode/capCeil/capRatio/capFixed` 四个, 新增 `capFreeMissing` 只走接口响应, 不写盘.
- 回滚: 按步骤回退对应文件; 无迁移无 schema 变化. 如只回退前端, 后端默认值已变会影响新建配置, 建议整套一起回退或用 `git revert` 对应提交 (在允许提交后).
- 残余风险: 前端公式基于 1 位小数 `capFreeGB` 的临界点误差 (既有, 不建议靠本次悄悄扩大接口范围解决); 单位显示舍入 (最多 3 位小数) 与底层 GB 整数之间的有意差异需由 "仅切换不保存" 规则守住, 测试必须覆盖 "切换不写盘 / 不 POST"; 新增 `[GB|TB]` 分段在窄屏的换行/溢出需实机或 headless 三档宽度核对; 环境变量锁定与无权限时单位切换控件可用性属小口径建议, 实施时需在报告中写明所选行为.

## 六. 实施与验收记录 (T-20261217-03, 2026-12-17)

- 结论: 已实施并验收通过. 项目事实源为 `docs/work/T-20261217-03/` 下的 `plan.md`, `brief.md`, `status.md`, `report.md`, `verdict.md`, `manager-close.md`.
- 产品改动: `src/cache-policy.js` 新默认与范围, `CAP_FIXED_MIN_GB=1`, `effectiveCapLimit` 的 0/null/floor 分支与读数失败状态迁移节流; `server.js` 手动值独立下限与 `readCapState()` 单次 statfs 快照, GET/POST 返回 `capFreeMissing` 与 POST `capFreeGB`; `public/index.html` 数值严格校验, 最大值与手动值独立 `[GB|TB]` 视图, 自动只读框自适应与 `不限` 文本态, 五分支公式与告警互斥; `public/app.css` 四个数值框统一 79x32. `[实测]`
- 默认与兼容: 新建配置默认 `unlimited / 最大值 0 / 比例 10 / 手动 20`; 已存盘 `auto / 100 / 20 / 20` 不迁移; `PLAY_CACHE_MAX` 仍优先并锁定 manual. `[实测]`
- 测试与验收: `cachepolicy` 119/0; `capcheck` 123/0 (四实例: 普通 / 环境变量锁定 / statfs 缺失 / 旧配置种子); 定向隔离回归 7/7 (4m16s); 静态结构 7/7; doc 组 6/6; 隔离全量 `--iso` 55/55 (16m34s, exit 0). 独立验收者 verifier-cap 结论 `[PASS] 接受`, 非阻断建议见 `verdict.md`. `[实测]`
- 文档: 更新 `docs/current/ARCHITECTURE.md` 与 `test/README.md`; 新增决策记录 `docs/decisions/D-20261217-01-video-cache-cap-units.md`; 未改历史 `CHANGELOG.md`, 未发版. `[实测]`
- 真实配置: 测试全程临时数据目录, 运行前后 `config/thumbs.json` 保持 `capMode=auto, capCeil=100, capRatio=20, capFixed=20`, 未改写. `[实测]`
- 提交与归档: 实施提交 `a11ba8f` (本地 main, 仓库无 remote 未 push); 甲方 2026-12-17 指示迁移归档, 计划全文归档为 `docs/work/T-20261217-03/plan.md`, 原桌面副本删除; 归档提交与最终复核补记见 `manager-close.md`. `[实测]`
