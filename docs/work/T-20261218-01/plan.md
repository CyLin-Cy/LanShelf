# LanShelf 高级设置数值框校验与 toast 统一计划

- 日期: 2026-12-17
- 状态: 已实施, 验收并归档 (T-20261218-01, 2026-12-18); 第一至七节为原计划与审核文案, 实施与验收记录见第八节
- 来源: 由 `LanShelf-视频缓存上限整改计划-2026-12-17.md` 拆出, 独立立项
- 范围: 高级设置各分区 `<input type=number>` 数值框的非法输入处理与 toast 文案统一
- 边界: "视频缓存上限"面板的范围/单位改造 (1~99%, 0~1048576 GB, [GB|TB] 等) 归该计划所有; 本计划只统一校验与提示行为, 复用其范围口径, 不重新定义
- 存档状态: 已归入 `docs/work/T-20261218-01/plan.md` (2026-12-18, 自桌面临时副本迁移并做 ASCII 标点归一); 上下文压缩或换会话后以本文件为准

## 一,目标

1. 非法输入一律不提交, 恢复原值, 弹 toast; 输入 `-1` 与输入 `A` 得到同一句提示 (对用户而言都是"填的值不合法, 告诉我合法范围").
2. 文案统一模板: `请填 <下界>~<上界> 的整数(<单位>), 已恢复原值`; 允许小数的字段把"整数"换成"数字".
3. 单位统一放括号内, 去掉 ` 月`, ` 日` 这类前后多出的空格.
4. 先判原始输入是否为空串, 再做 `Number()` 转换 (最大值 0 合法后, 空串转出的 0 不得被当成合法值).
5. 范围常量单点定义, 前端校验与提示由同一份范围生成; 服务端夹取保留作兜底, 正常操作下不再出现"提交后被静默改值还提示已保存".

## 二,全部数值框 (可编辑 17 个, 只读/镜像 2 个)

| 分区 | 控件 id | 标签 | 范围与步进属性 |
| --- | --- | --- | --- |
| 封面图 | `spBrowseMB` | 浏览图源: 图片超过 N MB 生成缩略图 | 1~100, 有 min/max, 无 step |
| 封面图 | `spVideoSec` | 视频封面: 取视频第 N 秒 | 0~3600, 有 min/max, 无 step |
| 缓存与清理 | `spCapRatio` | 视频缓存上限: 可用空间比例 | 1~50 %, 无 min/max/step (上限计划改 1~99) |
| 缓存与清理 | `spCapCeil` | 视频缓存上限: 最大值 | 1~5000 GB, 无 min/max/step (上限计划改 0~1048576 GB 并加 [GB\|TB]) |
| 缓存与清理 | `spCapFixed` | 视频缓存上限: 手动模式实际上限 | 1~5000 GB, 无 min/max/step (上限计划改 1~1048576 GB 并加 [GB\|TB]) |
| 缓存与清理 | `spKeep-thumb` | 自动清理: 图片封面保留期 | 1~120 月 / 1~3600 日, 有 min/max |
| 缓存与清理 | `spKeep-cover` | 自动清理: 视频封面保留期 | 同上 |
| 缓存与清理 | `spKeep-sub` | 自动清理: 字幕缓存保留期 | 同上 |
| 缓存与清理 | `spKeep-play` | 自动清理: 视频缓存保留期 | 同上 |
| 搜索与索引 | `scanLimit` | 上限与节奏: 文件上限 | 0~5000000, 只有 min=0, 无 max |
| 搜索与索引 | `resultMax` | 上限与节奏: 结果条数 | 10~2000, 只有 min=10, 无 max |
| 搜索与索引 | `staleHours` | 上限与节奏: 偏旧阈值 | 0~720, 只有 min=0, 无 max |
| 搜索与索引 | `rebuildHours` | 上限与节奏: 自动重建 | 0~720, 只有 min=0, 无 max |
| 搜索与索引 | `evTimeoutMs` | 上限与节奏: 问 Everything | 1~60 秒, min=0 step=0.5, 无 max |
| 搜索与索引 | `evCooldownMs` | 上限与节奏: 失败冷却 | 0~600 秒, min=0 step=0.5, 无 max |
| 管理员与远程 | `spAdmIdle` | 空闲超时 | 分钟 1~720 / 小时 0.02~12, 有 min/max/step |
| 管理员与远程 | `spAdmMax` | 最长登录 | 分钟 1~10080 / 小时 0.02~168, 有 min/max/step |

- 只读 / 镜像 (不参与输入): `spBrowseMBEcho` (浏览图源第二行镜像, disabled), `spCapLimit` (自动模式"实际上限", disabled; statfs 读不到时按上限计划显示 `不限`).
- 状态遮罩: 自动清理关闭时, 会话时限关闭时, 对应框变 `type=text` 的 `-` 且只读, 不接受输入.
- 字幕背景 `spBg` 是 `type=range` 滑块, 不算数值框.
- 说明: 在浏览器里往 `type=number` 输入字母 "A", 输入框 value 为空串 `''`, `Number('')` 等于 0, 所以很多框 "A" 与 "-1" 走到同一条校验路径.

## 三,改前效果

| 控件 | 输入 -1 (改前) | 输入 A / 清空 (改前) |
| --- | --- | --- |
| `spBrowseMB` | 拒绝, 恢复旧值, toast `请填 1~100 的整数, 已恢复原值` | 空串 -> 0 -> 同一句 toast |
| `spVideoSec` | 拒绝, 恢复旧值, toast `请填 0~3600 的整数, 已恢复原值` | 同上, 同一句 |
| `spCapRatio` | 拒绝, 恢复旧值, toast `请填 1~50 的整数(%), 已恢复原值` | 同上, 同一句 |
| `spCapCeil` | 拒绝, 恢复旧值, toast `请填 1~5000 的整数(GB), 已恢复原值` | 同上, 同一句 |
| `spCapFixed` | 拒绝, 恢复旧值, toast `请填 1~5000 的整数(GB), 已恢复原值` | 同上, 同一句 |
| `spKeep-thumb/cover/sub/play` | 拒绝, 恢复旧值, toast `请填 1~120 月 的整数, 已恢复原值` (日档 `1~3600 日`) | 同上, 同一句 |
| `scanLimit` | 前端放行, 提交; 服务端夹成 0, 回填 0, toast `已保存` | 空串被拦, 恢复旧值, toast `请填一个数字, 已恢复原值` |
| `resultMax` | 提交, 服务端夹成 10, 框变 10, toast `已保存` | 同上, `请填一个数字, 已恢复原值` |
| `staleHours` | 提交, 夹成 0, toast `已保存` | 同上 |
| `rebuildHours` | 提交, 夹成 0, toast `已保存` | 同上 |
| `evTimeoutMs` | 提交, 夹成 1 秒, toast `已保存` | 同上 |
| `evCooldownMs` | 提交, 夹成 0 秒, toast `已保存` | 同上 |
| `spAdmIdle` | 静默重画还原, 无 toast, 不发请求 | 空串 -> 0 < 下限, 同样静默还原, 无 toast |
| `spAdmMax` | 静默重画还原, 无 toast, 不发请求 | 同上, 静默还原, 无 toast |

补充缺陷 (改前, 读码):
- 搜索 6 个框前端只判 `Number.isFinite`, 越界值被服务端静默夹取后仍报"已保存"; 超上界的正数同样被静默夹取; 这 6 个框没有 `max`, 滚轮可滚到超上界.
- 远程管理两个框只查下限不查上限; 超上界会先弹确认窗, 确认后服务端夹取并提示"已保存".

## 四,改后目标效果 (仅设计, 未实施)

| 控件 | 改后 (-1 与 A 效果相同) |
| --- | --- |
| `spBrowseMB` | 拒绝, 恢复旧值, `请填 1~100 的整数(MB), 已恢复原值` |
| `spVideoSec` | `请填 0~3600 的整数(秒), 已恢复原值` |
| `spCapRatio` | `请填 1~99 的整数(%), 已恢复原值` (随上限计划放开) |
| `spCapCeil` | GB 档 `请填 0~1048576 的整数(GB), 已恢复原值`; TB 档 `请填 0~1024 的数字(TB), 已恢复原值`; 空值拒, 0 合法 |
| `spCapFixed` | GB 档 `请填 1~1048576 的整数(GB), 已恢复原值` (随上限计划放开); TB 档按换算后的上限显示, 用"数字" |
| `spKeep-*` | `请填 1~120 的整数(月), 已恢复原值`; 日档 `请填 1~3600 的整数(日), 已恢复原值` |
| `scanLimit` | `请填 0~5000000 的整数(个), 已恢复原值` |
| `resultMax` | `请填 10~2000 的整数(条), 已恢复原值` |
| `staleHours` | `请填 0~720 的整数(小时), 已恢复原值` |
| `rebuildHours` | `请填 0~720 的整数(小时), 已恢复原值` |
| `evTimeoutMs` | `请填 1~60 的数字(秒), 已恢复原值` |
| `evCooldownMs` | `请填 0~600 的数字(秒), 已恢复原值` |
| `spAdmIdle` | 分钟档 `请填 1~720 的整数(分钟), 已恢复原值`; 小时档 `请填 0.02~12 的数字(小时), 已恢复原值`; 不进入确认窗 |
| `spAdmMax` | 分钟档 `请填 1~10080 的整数(分钟), 已恢复原值`; 小时档 `请填 0.02~168 的数字(小时), 已恢复原值`; 不进入确认窗 |

改后行为另有两处变化: `spBrowseMB` 与 `spVideoSec` 填小数 (如 3.5) 由改前通过前端改为按整数口径拒绝; 搜索 6 个框补 `max` 并在前端拦截超上界值, 不再静默夹取.

## 五,实现建议与影响面 (未实施)

- 抽公共前端校验函数 (例如 `spNumFail(el, { min, max, unit, integer })`): 负责回读旧值并按模板弹 toast; 各数值框共用, 不再各写一份字面文案.
- 范围常量单点定义, 前端校验与提示都由同一份范围生成; 服务端夹取保留作兜底.
- 搜索 6 个框: 补前端范围校验与 `max` 属性, 拦截越界值, 不再提交后静默夹取.
- 管理员与远程两个框: 补上限校验 (`n > maxAllowed`), 非法值走 toast 而不进入确认窗.
- 缓存上限三个框: 范围随上限计划放开; 格式/校验与提示接入本计划的公共函数.
- 受影响的静态断言: `test/setcheck.mjs` 锁着 `请填 1~100 的整数, 已恢复原值` 字面量 (第 6714 行附近) 与掩码路径不弹"请填一个数字"的断言 (第 3372 行附近), 改模板时同步.
- 验证命令 (实施后): `node test/fwlint.mjs`; `node test/runall.mjs --only=doc`; `node test/runall.mjs --iso`.

## 六,待确认

1. 本计划的实施时机, 是否等"视频缓存上限"整改完成后再做. 审核判断与建议顺序见第七节 4.
2. 允许小数的字段是否校验步进 (0.5 / 0.01), 还是只校验范围与整数口径, 见第七节 3 第 3, 4 条.
3. "范围常量单点定义"的落点, 见第七节 3 第 5 条.

## 七,审核与实施方案规划 (2026-12-17; 仅审核与规划, 项目未改动)

### 1. 审核结论

- 口径成立, 可实施. 方向 (非法输入不提交, 恢复原值, 统一提示模板, 范围与提示同源) 与当前代码结构一致, 不存在服务端接口变更需求; 本计划只动前端 (`public/index.html`, 可选 `public/sp-util.js`) 与测试, 不动 `server.js` 与配置数据.
- 审核方式与证据强度: 只读当前源码 (`public/index.html`, `public/sp-util.js`, `server.js`, `test/setcheck.mjs`, `test/admui.mjs`, `test/sputilcheck.mjs`, `test/runall.mjs`, `tools/dev/parts.mjs`), 未启动服务, 未跑测试, 未改任何项目文件. 下方结论均为 `[读码]`; 文中 `[推断]` 项需浏览器实测. `git status --short` 为空, HEAD `daac63a`. `public/index.html` 为 CRLF, `public/sp-util.js` 与 `server.js` 为 LF, 实施时保持各自行尾.
- 17 个可编辑数值框清点正确 `[读码]`: 封面 2 (`spBrowseMB`, `spVideoSec`) + 缓存上限 3 (`spCapRatio`, `spCapCeil`, `spCapFixed`) + 自动清理保留期 4 (`spKeep-*`) + 搜索与索引 6 (`data-sk`) + 管理员与远程 2 (`spAdmIdle`, `spAdmMax`); 只读/镜像 2 (`spBrowseMBEcho`, `spCapLimit`) 与 `type=range` 的 `spBg` 不参与. 全文件 `type="number"` 出现点均落在以上控件与渲染模板内, 无遗漏.

### 2. 逐字段核对 (行号为审核当日, 实施时以符号名核对)

| 控件 | 计划口径 | 当前前端 (index.html) | 服务端现状与核对结果 |
| --- | --- | --- | --- |
| `spBrowseMB` | 1~100 整数(MB) | 渲染 L14963-14966 已有 min=1 max=100; 校验在 `spOnCover` L19343-19347: 只判有限与 1<=n<=100, 无整数判断; 12.7 会提交, 服务端取整 13 后提示已保存 | `server.js` `SOURCE_MAX_MB_MIN=1` / `SOURCE_MAX_MB_MAX=100`, `normalizeThumbCfg` L5037 `clampInt`; 一致 `[读码]` |
| `spVideoSec` | 0~3600 整数(秒), 空值拒 | 渲染 L15051 已有 min=0 max=3600; `spOnCover` L19361-19365 只判 0<=n<=3600, 无整数判断; 3.5 提交后服务端取整 4 | `normalizeThumbCfg` L5024 `clampInt(o.videoSecond, 0, 3600, ...)`, 一致 `[读码]` |
| `spCapRatio` | 1~99 整数(%), 随上限计划 | `spRenderCache` 内 `capNums` L15616-15636: 1~50, `Math.round`, 无 min/max/step 属性 | `src/cache-policy.js` 现 `CAP_RATIO_MAX=50`, 由上限计划改为 99; 本计划不重新定义 |
| `spCapCeil` | 0~1048576 GB, TB 档 0~1024 数字, 随上限计划 | 同上: 1~5000, `Math.round`, 无属性 | 现 `CAP_CEIL_MIN_GB=1` / `MAX=5000`, 由上限计划改 0 / 1048576, 且需新增 `CAP_FIXED_MIN_GB=1` 见上限计划第五节 |
| `spCapFixed` | 1~1048576 GB, TB 档数字, 随上限计划 | 同上: 1~5000 | 同上; 上限计划已指出手动值下限需独立常量 |
| `spKeep-*` (4) | 1~120 月 / 1~3600 日 整数 | `q3Card` L15499-15501 已有 min=1 max=120/3600; 委托 change L15588-15608: `Math.round(Number(el.value))`, 12.7 静默存 13 并提示已保存; 文案为 `请填 1~120 月 的整数, 已恢复原值` (L15602) | `server.js` `KEEP_MONTH_MAX=120` / `KEEP_DAY_MAX=3600`, `normalizeThumbCfg` L4989 夹取; 一致 `[读码]` |
| `scanLimit` | 0~5000000 整数(个) | `spRenderSearch` 的 `num()` L16070-16085 只输出 min=0 (无 max); 失焦即存 L15987-16003 只判 `raw === ''` 与非有限, 无数值范围与整数校验; `spSrUiToCfg` L15942-15944 `Math.round(n)` | `SEARCH_CFG_DEFAULT` L3655-3665, `normalizeSearchCfg` L3688 夹取 0~5000000 `[读码]` |
| `resultMax` | 10~2000 整数(条) | `num()` min=10 (L16080 传 minV), 无 max; 同上无范围/整数校验 | L3691 夹取 10~2000 `[读码]` |
| `staleHours` | 0~720 整数(小时) | `num()` min=0, 无 max; 同上 | L3689 夹取 0~720 `[读码]` |
| `rebuildHours` | 0~720 整数(小时) | `num()` min=0, 无 max; 同上 | L3690 夹取 0~720 `[读码]` |
| `evTimeoutMs` | 1~60 数字(秒) | `sec()` L16086-16101: min=0 step=0.5, 无 max; 空值走 L15996-15999 `请填一个数字, 已恢复原值`; 范围全不判 | L3695 夹取 1000~60000 ms (界面 1~60 秒); 注意现有属性 min=0 与计划口径 1~60 不一致 `[读码]` |
| `evCooldownMs` | 0~600 数字(秒) | `sec()` 同上 min=0 step=0.5, 无 max | L3696 夹取 0~600000 ms `[读码]` |
| `spAdmIdle` | 分钟 1~720 整数 / 小时 0.02~12 数字 | `spRenderAdmin` 的 `BOUNDS` L17708-17711, `numRow` L17717-17740 已输出 min/max/step; `spOnAdmin` L17920-17943 只判 `n < minAllowed`, 不判上限; 非法 `spRenderAdmin()` 静默重画; 小数经 `spUnitMinutes` (`public/sp-util.js` L529-533) `Math.round` 存储 | `ADMIN_LIMITS` L1977: idle [1,720], max [1,10080]; `clampAdminNum` L2060 `Math.round`; 一致 `[读码]` |
| `spAdmMax` | 分钟 1~10080 整数 / 小时 0.02~168 数字 | 同上 | 同上 `[读码]` |

补充 (读码): 所有整数口径的框当前都不拒绝小数, 由 `Math.round` 或 `spUnitMinutes` 静默取整 (见 3 第 3 条); 计划第四节"改后行为另有两处变化"只点了 `spBrowseMB` 与 `spVideoSec`, 实际受影响的是全部 17 个框中的整数档.

### 3. 审核发现的问题与风险清单

1. **`spVideoSec` 空串现状与计划第三节表格不符 (必须修口径)**: 现状 `Number('')` 为 0, 而 `0 <= 0 <= 3600` 通过校验且不等于旧值时直接提交, 服务端存 0 并提示已保存. 计划第三节把 `spVideoSec` 的空串写成"回读旧值并提示", 实际是"静默存 0". 目标效果"空值拒"正确, 实施必须先 `trim()` 判空再做 `Number()`, 全部范围含 0 的框 (videoSecond, scanLimit, staleHours, rebuildHours, evCooldownMs, capCeil 等) 都依赖这条守卫.
2. **"输入 A 得空串"的前提需浏览器实测 `[推断]`**: `type=number` 对字母键入通常直接不接受, 已填值的框中敲 A 值保持原样而不是变成空串; 只有字段原本为空, 或脚本赋值 `el.value='A'` 时读到 `''`. 计划第二节注与第三节表格的"A 与 -1 同一句"需在真实 Chrome 中复核; 结论可能改为"清空或非法数字串时的统一提示". 不影响核心方向, 但计划文字应如实.
3. **小数静默取整是全部整数档的既有行为**: `spBrowseMB` / `spVideoSec` 只判有限与范围; `spKeep-*` L15599 `Math.round`; `capNums` L15626 `Math.round`; 搜索 `spSrUiToCfg` L15943 `Math.round` (秒字段乘 1000 后取整); 管理员 `spUnitMinutes` L532 `Math.round(n * 60)` (分钟档也取整). 因此"整数档拒绝小数"是 15 个整数框共同的新增行为 (上限 3 框随上限计划同时落地), 不是两处. 实施时每个整数档先判 `Number.isInteger(n)` 再判范围, 拒绝时不得先 `Math.round`.
4. **允许小数的字段要定"步进是否算非法"**: `evTimeoutMs` / `evCooldownMs` 标 step=0.5 秒, 管理员小时档 step=0.01 小时. 计划只写了"数字", 未说明 0.3 秒 / 0.025 小时这类不在步进上的值是否拒绝. 现状均接受并取整存储. 建议明确为"只校验范围与有限, 不校验步进" (与原行为连续), 或在公共规格里加 step 并校验; 无论选哪种, 计划须写明. 若小时档 0.025 小时经 `spUnitMinutes` 记成 2 分钟, 保存后界面显示会由 0.025 变 0.03 `[读码]`, 需接受或限制步进.
5. **"范围常量单点定义"的边界需定**: 服务端范围常量散在 `server.js` (`SOURCE_MAX_MB_*`, `KEEP_*`, `SEARCH_CFG_DEFAULT` 与 `normalizeSearchCfg` 内联字面, `ADMIN_LIMITS`) 与 `src/cache-policy.js`, 前端拿不到 (GET `/api/searchcfg` 只回 `defaults` / `envLocked`, 不回上下限; `GET /api/thumbcache` 只回 cap 配置字段). 可行做法是在前端放一份 UI 规格表 (每框 min/max/step/整数与小数单位变体), 校验, 提示文案与 `min`/`max`/`step` 属性都从它生成; 服务端夹取保留为独立兜底, 两份数值靠测试或评审同步. 不建议为此扩接口. 若要求真正跨端单点, 需另立共享常量模块并与浏览器加载方式一并设计, 超出本计划.
6. **搜索有两条提交路径, 计划只提了失焦一条**: 单项 `change` L15987-16003, 以及 `[全部保存]` L19932-19936 调用 `spSrCfgFromDom()` L15923-15934. 后者对非有限值直接 `return` 跳过 (整批仍提交其余), 对越界与小数照发 `Math.round` 值. 新校验须同时覆盖两条; 建议 `[全部保存]` 遇到任一非法值整批不发并提示 (与"非法输入一律不提交"一致), 具体取舍在计划定稿时写明.
7. **`spBrowseMB` 拒绝时镜像框会不同步 (既有缺陷, 顺带修)**: `spThumbBody` 的 `input` 监听 L18406-18410 把键入内容实时写进 `spBrowseMBEcho`; `spOnCover` 拒绝分支 L19346 只回填 `b.value = old`, 不同步 Echo, 于是框里已还原而镜像仍是被拒的文本. 新校验的恢复动作须同时写 `spBrowseMBEcho = b.value`.
8. **管理员两框的恢复方式**: 非法路径现在是 `spRenderAdmin()` 整块重画 (L17929, L17931). 接入后非法值仍走重画还原, 在重画之后弹统一 toast, 且不得进入 `spPermAsk` 确认窗; 上限校验补 `n > maxAllowed` (小时档 max 12 / 168, 分钟档 720 / 10080), 整数口径只在分钟档要求, 小时档按第 4 条结论处理.
9. **公共校验函数不要依赖 DOM / SP**: 计划建议 `spNumFail(el, ...)`, 但若放 `public/index.html` 顶层作为 `function` 声明, 会把顶层函数数从 658 改为 659, 需同步 `test/sputilcheck.mjs` L456 / L461-462, `test/syncwiringcheck.mjs` L125, `test/syncgatecheck.mjs` L132, `test/syncaliascheck.mjs` L139 与 `public/parts.json` (重跑 `node tools/dev/parts.mjs`). 更稳的做法是把纯解析/校验函数 (如 `spNumCheck(raw, spec) -> { ok, value }` 或 `null`) 放进 `public/sp-util.js`: 它不触达 `SP` / `document` / `localStorage` 等标识符, 满足 `sputilcheck` 纯度检查 (L405), 可在其 vm 沙箱直接单测; 恢复原值与弹 toast 仍留在 `index.html` 各处理器 (需要 DOM / SP). 若采用此法, 顶层函数表 `parts.json` 不变, 但 `sputilcheck` 头注释 (L6) 与 `runall.mjs` 的 note (L369) 里"57 个顶层名字 / 50 function"需按新数量更新; 未见断言钉死 57, 但为免漂移应同步文字. 另外 `test/sputilcheck.mjs` L436 钉死 `index.html` 中 `spEsc(` 调用点恰好 169 处, 公共校验代码与提示拼装不要新增 `spEsc(` 调用. 顶层 `const` 箭头与常量表不计入 658 (parts.mjs 只数 `function` 声明).
10. **与"视频缓存上限"计划重叠的 3 个框**: `capNums` 块 (L15616-15636) 与 `spCapPanel` (L15113 起) 会被上限计划修改范围, 单位与 `num()` 属性; 上限计划第五节步骤 3-4 已把校验与提示列为待改. 两计划若并行改同一函数会互相覆盖, 必须先定顺序; 建议见第 4 小节.
11. **预期会红的既有断言 (比计划第五节列出的两处多)**:
    - `test/setcheck.mjs` L6714 静态字面 `请填 1~100 的整数, 已恢复原值`: 加 `(MB)` 后需同步改为 `请填 1~100 的整数(MB), 已恢复原值`.
    - `test/setcheck.mjs` L3324 断言 toast 匹配 `/数字/`: 新模板对搜索整数框输出 `请填 0~720 的整数(小时), 已恢复原值`, 不含连续的"数字"两字 -> 必红, 需改判据为 `/整数\(小时\)/` 之类或精确串.
    - `test/setcheck.mjs` L2651-2661 与 L3321-3323: 现测试 `resultMax` 填 0 失焦, 期望发 1 笔, 服务端夹成 10, 框变 10; 改后 0 < 10 属非法, 不发请求并还原, 该组断言与桩不再成立, 连带 L2673-2678 的 `p4 === 3` 计数 (a 不再产生提交) 也需重写; 同时 L2673 用 staleHours=24 / rebuildHours=48 仍合法.
    - `test/setcheck.mjs` L3330-3332: `out.toMin === '0'` 来自 `evTimeoutMs` 的 `min="0"`; 按目标口径改为 min=1 后需同步为 `'1'` (并应新增 `max="60"` 等断言).
    - `test/setcheck.mjs` L3009-3021 与 L3093-3095: 夹具给 `spBrowseMB` 填 `12.7`, 桩 POST 返回 13, 期望框与 Echo 都为 `13`; 改后 12.7 被整数校验拒绝, 不发请求且回填旧值, 这两段需改为合法整数 (如 12) 并另加非法小数拒绝断言.
    - `test/setcheck.mjs` L3372 遮挡态不弹"请填一个数字": 新文案为规范模板后仍应不弹, 判据建议随模板改名 (如 `/请填/`), 否则此断言对新文案失去判别力.
    - `test/admui.mjs` L1098-1103 清空 `spAdmIdle` 失焦期望还原 '10' 且 `spAsk` 关闭: 行为仍满足 (值回填, 不弹确认窗), 不红; 可补 toast 文案断言.
    - `test/capcheck.mjs` 未断言 cap 校验 toast 字面 (其 L235 / L289 的 formula 正则归上限计划), 若本计划先于上限计划改 cap 框文案, 需复核其涉及 `capNums` 的用例; 若按建议顺序后做, 不受影响.
12. **原生属性不代替 JS 校验**: `min` / `max` / `step` 只约束滚轮/上下键提示与 `:invalid` 样式, 不阻止用户键入越界值, 也不阻止 `change` 事件; 无 `<form>` 提交, 项目也未调用 `checkValidity()`. 所有拒绝都必须在 `change` 处理器里做; 属性与规格表一致的意义是滚轮可达范围与提示一致, 而非拦截.
13. **服务端兜底保持不变**: `clampInt` / `clampAdminNum` / `normalizeSearchCfg` 的夹取保留; 本计划不改服务端, 也不把 400 拒绝引入 (会改变既有 API 行为). 合法输入经前端后仍显示服务端返回值 (如 browse 取 `maxSourceMBFromCfg`, 管理员 `spSaveAdmin` 后重画), 不新增静默改值路径.
14. **未改动的部分**: 只读镜像 `spBrowseMBEcho` 与 `spCapLimit` (上限计划会改为文本态"不限", 只读不校验); 遮罩态 `type=text` 的 `-` (无 `data-sk` / 无 `q3num` / 管理员 `masked` 分支, 不进校验); `spBg` 滑块; `playcfg` 等其他设置区的文本/路径框. 已核对全文件所有 `type="number"` 渲染点均在这 19 个之内 `[读码]`.

### 4. 与"视频缓存上限整改"的先后关系 (建议)

- 两个计划共用 `spRenderCache` 的 `capNums` 块, `spCapPanel` 的渲染与校验, 三个 cap 框的合法范围与单位口径由上限计划定稿 (0~1048576 GB, TB 换算, 0 合法, 空串拒). 若先做本计划, cap 三框按旧范围 1~50 / 1~5000 改一次, 上限计划再改一次, 测试也要改两遍. 建议顺序:
  - 首选: 先实施"视频缓存上限整改计划", 完成后实施本计划; 本计划的公共纯函数与规格表在设计时预留 GB/TB 变体口径 (min/max/步进 0 与整数判定的组合), 接入 cap 三框时直接替换上限计划写入的字面模板.
  - 备选 (若希望先取得较小的改动): 先实施本计划的纯校验层与规格表, 以及除 cap 三框外的 14 个可编辑框; cap 三框保留原样, 待上限计划实施时直接调用公共函数.
- 第三份"全屏文本区退出残留选区修复计划"与本计划无共同函数, 可任意时点独立实施, 不构成依赖.

### 5. 实施方案与建议顺序 (步骤 0~6, 共 7 步)

前提: 上限计划已完成, 或采用第 4 小节备选方案把 cap 三框留后.

- 步骤 0 准备与口径定稿 (只读/评审): 确认第 3 小节第 2, 3, 4, 5, 6 条涉及的口径 (A 行为以实测为准; 小数与步进规则; `[全部保存]` 遇非法整批拒绝; 规格表落点; 公共函数放 `sp-util.js` 或接受 658->659 的计数更新). 复核 `git status --short` 为空; 对照上限计划已完成部分的改动.
- 步骤 1 纯校验层 (`public/sp-util.js` + `test/sputilcheck.mjs` 或新增纯函数用例): 新增一个无 DOM/SP 依赖的校验函数, 输入原始字符串与规格 (min, max, integer), 按"trim 判空 -> Number -> Number.isFinite -> 整数档 Number.isInteger -> 闭区间范围"顺序返回拒绝或数值; 拒绝文案由规格按统一模板生成 (`请填 <下界>~<上界> 的整数|数字(<单位>), 已恢复原值`), 保证校验与文案同源. 断言空串 (含空白), 字母串, `-1`, 上界外, 下界外, 小数在整数档被拒/在小数档通过, 上下界本身通过. 验收: 该套件通过, `parts.json` 不变.
- 步骤 2 前端规格表与属性输出 (`public/index.html`): 建立一份规格表 (按控件及其单位变体: 整数/小数, min, max, step, 单位名), 由它生成各框的 `min`/`max`/`step` 属性与提示参数; 更新 `spRenderSearch` 的 `num()` / `sec()` (搜索 6 框补 `max`: scanLimit 5000000, resultMax 2000, staleHours 720, rebuildHours 720, evTimeoutMs max 60 且 min 改 1, evCooldownMs max 600), 并让 `spRenderCache` / `spRenderAdmin` 的属性也读同一规格. 注意不增加 `spEsc(` 调用点. 暂不改变提交逻辑.
- 步骤 3 各分区处理器接入统一校验与恢复 (按分区逐个改, 每改一段可单独跑测试):
  - 3.1 封面 2 框 (`spOnCover` L19343-19373): 整数判定; `spBrowseMB` 拒绝时同步恢复 `spBrowseMBEcho`; `spVideoSec` 空串拒绝且 0 仍合法.
  - 3.2 缓存保留期 4 框 (L15588-15609): 先判整数再判 1~120/3600; 拒绝回读当前 SP 值并弹模板文案; 注意恢复值与单位对应的月/日.
  - 3.3 搜索 6 框 (L15987-16003 与 `spSrCfgFromDom` L15923-15934): 失焦即存与 `[全部保存]` 共用同一校验; 拒绝时不发 POST, 回填 `spSrCfgToUi(k, cfg[k])` 并弹模板文案; `[全部保存]` 遇非法整批不发并提示; 空串按范围文案 (不再用"请填一个数字"); 小数档按定稿口径.
  - 3.4 管理员 2 框 (L17920-17943): 补上限判定 (分钟/小时各自 max); 分钟档整数; 非法先还原 (重画) 再弹模板文案, 不进入 `spPermAsk`; 小时档小数按定稿口径.
  - 3.5 缓存上限 3 框 (`capNums` L15616-15636, 依赖上限计划): 接入公共校验; GB 档整数与范围, TB 档按换算后 GB 整数校验范围, 空串拒且最大值 0 合法, 手动值 0 非法; 文案按上限计划已定的 GB/TB 模板; 若上限计划尚未做, 此子项留后.
- 步骤 4 测试同步与新增 (见第 3 小节第 11 条清单):
  - 更新 `test/setcheck.mjs` L2651-2678, L3009-3021, L3093-3095, L3321-3332, L6714 (及 L3372 判据措辞).
  - 可选: `test/admui.mjs` 补管理员非法值 toast 且不弹确认窗断言; `test/sputilcheck.mjs` 补纯校验函数用例并更新头注释计数; `test/runall.mjs` 的 note 同步.
  - 新增浏览器断言覆盖每个分区的非法 (空串/负值/越界/整数档小数) 不提交, 回填原值, 弹统一文案, 以及合法边界可提交与保存成功; 至少每个分区取代表字段, 不要求 17 个字段全做重浏览器交互.
- 步骤 5 定向回归: `node test/fwlint.mjs`; `node test/bomlint.mjs`; `node test/runall.mjs --iso --only=setcheck,admui,capcheck,sputilcheck` (若 sp-util 改动加 `partlint`, `tierlint`; `setcheck` 已含大量 CSS 与静态断言, 也属基准套件). 涉及文档/注释改动跑 `node test/runall.mjs --only=doc`. `runall.mjs` 中 `cachepolicy` / `p0fix` / `p0gate` 是 `groupOnly`, 不在默认 `--iso` 全量, 只有在上限计划联调时才需显式列; 本计划不改服务端, 通常不需要.
- 步骤 6 收尾 (仅在用户指示实施后): `node test/runall.mjs --iso` 全量, 核对无新增红项; 更新 `docs/current/ARCHITECTURE.md` 的相关契约 (数值校验模板与规格落点), 在 `docs/decisions/` 记录决策, 建 `docs/work/<TASK_ID>/` 任务包; 提交仅在用户明确要求时按显式路径 `git add` 执行.

### 6. 工作量, 依赖, 风险与回滚

- 改动面估算: `public/sp-util.js` 新增纯函数约 30~50 行; `public/index.html` 规格表与属性输出约 40~70 行, 各处理器改造约 150~250 行; 测试更新与新增约 150~300 行; 总计约 370~670 行 (以实施为准). 主要工作量在 `setcheck` 既有交互断言的改写与新增浏览器断言.
- 依赖: 无服务端依赖, 无配置/数据迁移, 无 schema 变化; 唯一跨计划依赖是 cap 三框的范围与单位口径 (见第 4 小节).
- 行为风险: 原先静默取整为整数的输入从"被接受并保存"变为"被拒绝并提示", 属有意变更; 保存路径不走原生表单校验, 需按第 11 条同步既有测试, 避免把旧断言误当回归. 若公共函数放 `index.html` 顶层, 需同步 4 个套件与 `parts.json`; 若放 `sp-util.js`, 需维护 `sputilcheck` 头注释与 `runall` note 文本计数, 并避免触碰 `spEsc(` 169 处断言.
- 回滚: 按步骤撤销 `public/index.html` / `public/sp-util.js` / 相关测试即可; 无数据与配置变化, 回滚后已保存配置仍按服务端归一化读取; 建议整套一次性回滚而非只撤公共函数 (处理器会失去调用目标). 未改动 `server.js` 时无需回滚服务端.
- 证据状态: 本审核全部为 `[读码]`; 计划第 1, 2 小节与第 3 小节第 11 条中涉及测试会红的判断是静态推断, 实跑后以结果为准; 第 3 小节第 2 条浏览器键入行为为 `[推断]`, 实施前在 Chrome 实测确认.

## 八. 实施与验收记录 (T-20261218-01, 2026-12-18)

### 1. 实施结果

- 计划已由甲方全权交给 admin-gate (本会话 lead) 规划, 管理与验收, 于 2026-12-18 完成实施. 原桌面副本已迁入本路径并删除; 迁移前 29670 字节, SHA-256 `46592B260C3254FCB958D8A2DF238DA447834232FF04065B62AE87A7F81E7A46`. 归档文本仅做 ASCII 标点归一, 更新头部状态与存档说明, 原计划口径未改.
- 纯校验层: `public/sp-util.js` 新增 `SP_NUM_SPECS` (17 个可编辑框, 19 项规格) 与 `spNumCheck` / `spNumAttrs`. 顶层 function 总数仍 658, 主脚本 `public/index.html` 未新增 function; 规格函数全部为无 DOM 纯变换.
- 五分区接入: 封面 2, 缓存上限 3, 保留期 4, 搜索 6, 管理员 2 共 17 个可编辑数值框全部走同一规格, 校验与提示模板. 非法输入不提交, 恢复当前保存值并弹统一模板; 小数档允许区间内任意有限值, 不按原生 step 拒绝.
- 专项行为: 搜索 `[全部保存]` 任一项非法时整批不发, 全部非法框回填配置原值并弹首个错误; 管理员非法先 `spRenderAdmin()` 还原, 再弹 toast, 不进入确认窗; browse 非法同时恢复 `spBrowseMBEcho`; 缓存上限三框继续使用 `T-20261217-03` 的 GB/TB 换算, 范围与提示, 原生属性改由同一规格生成.
- 旧断言同步: 12.7 / resultMax=0 被静默夹取后仍提示已保存等旧期望按新口径更新, 理由见 `report.md` 第 3 节; 新增 `test/numcheck.mjs` 做五分区 17 框真实 Chrome 回归, `test/capcheck.mjs` 原断言零改动全部通过.
- 当前契约: `docs/current/ARCHITECTURE.md` 第 7 节与 `docs/decisions/D-20261218-01-numeric-input-validation.md` 已落盘. 服务端 `server.js` / `src/*`, `public/app.css`, `public/parts.json` 未改.

### 2. 审核待确认项的落定

- 实施时机: 前置上限整改 `T-20261217-03` 已通过并归档, 本计划按首选顺序一次实施全部 17 框.
- 小数档步进: 只校验有限与闭区间, 不校验 step; 秒字段与管理员小时档沿用既有存储换算取整. 1.3 秒 -> 1300ms, 0.3 秒 -> 300ms, 0.025 小时 -> 2 分钟并在重画时显示 0.03 小时, 均经 `numcheck` 实测保存.
- 规格落点: 放 `public/sp-util.js`; 不扩服务端接口, 不改 `server.js` 夹取兜底. 纯函数无 DOM/SP 依赖并可在 vm 直接测试.
- `A` 在浏览器中的实际行为: 真实 Chrome `type=number` 值 5 全选后键入 A, value 为空串; 脚本赋值 A 也被净化为空串. 与空串同句, 纯函数直接拒绝字母串.

### 3. 验收证据

- 员工侧定向隔离回归 `node test/runall.mjs --iso --only=sputilcheck,capcheck,admui,setcheck,numcheck --timeout=600000`: SUMMARY 5/5, 4m49s, exit 0; setcheck 658/0, capcheck 123/0, numcheck 75/0, admui 188/0, sputilcheck 301/0.
- 静态结构 6/6: tierlint 108, partlint 72/325/261 违规0, sputilcheck 301, syncwiringcheck40, syncgatecheck31, syncaliascheck58. `index.html` CRLF 21729 / 裸 LF 0, `sp-util.js` LF.
- 独立验收者 `verifier-num` 只读核对源码, diff, 临时目录配置与 diff, 独立实跑 sputilcheck 301/0, numcheck 75/0, capcheck 123/0, 静态6/6, 隔离 setcheck 658/0, admui 188/0; 结论 `[PASS] 接受`, 未发现阻断产品缺陷. 完整结论与建议见 `verdict.md`.
- 文档与字节复核: `node test/runall.mjs --only=doc` 最终 6/6 (fwlint 513 文件零全角); `node test/bomlint.mjs` 501 文件无 BOM; `git -c core.whitespace=cr-at-eol diff --check` exit 0.
- 结案全量 `node test/runall.mjs --iso --timeout=600000`: 2026-12-18 复跑成功. 本机无关进程占用默认端口8893, 因此按套件已支持的覆盖变量设置 `OPORT=8951` / `APORT=8952` 后, `SUMMARY 56/56 通过, 总耗时 17m03s`, exit 0, 隔离临时目录自动删除. 首次全量为53/56: 除旧版 numcheck 的 Windows 临时文件占用外, `setovroot` 与 `admcheck` 均因无关进程占用 IPv6 8893 超时; 覆盖空闲端口和测试侧稳定化后全绿, 产品代码未因这些环境/夹具问题改动.

### 4. 残余与未做事项

- 小数档只校验范围, 存储取整可能使重画显示略有近似; TB 手动下界原生精确值 0.0009765625 与提示 0.001 的显示近似沿用前置上限口径; 搜索异步保存的在飞交错未新增专项测试. 均为非阻断, 详见 `report.md` 与 `verdict.md`.
- 提交入库: 甲方于 2026-12-18 03:05 明确要求提交与迁移入库归档. 实施提交 `7943aaf` 与归档提交 `db7e9e3` 已落盘本地 main; 本计划全文, 任务包与补记均已入库, 补记后工作区干净. 完整哈希以 git log 为准. 仓库无 remote, 未执行 push.
