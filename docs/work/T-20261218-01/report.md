# T-20261218-01 员工报告

角色: 员工 / 实施者 lead (admin-gate)

基线: HEAD `f44bc6f065e4c914ec413a6d41ab18ef1ba88159`, 任务开始时工作区干净.

## 1. 修改文件

- `public/sp-util.js`: 新增 `SP_NUM_SPECS` (17 个可编辑框及单位变体共 19 项), `spNumCheck` (纯校验与统一提示), `spNumAttrs` (原生属性输出); 无非纯依赖.
- `public/index.html`: 封面 2 框, 缓存上限 3 框, 保留期 4 框, 搜索 6 框, 管理员 2 框全部接入共享规格; 搜索整批保存改为遇非法整批拒绝; 管理员非法还原后弹 toast 且不进入确认; browse 非法同步恢复 Echo; 单位切换属性改读同一规格.
- `test/sputilcheck.mjs`: 头注释计数更新为 52 function / 60 顶层名字; 新增规格与纯校验断言; 新增 9 条分组断言后总数 301.
- `test/numcheck.mjs` (新增): 独立临时服务与 Chrome 的 17 框浏览器回归, 75 条断言.
- `test/setcheck.mjs`: 更新被新口径有意替换的旧断言 (resultMax=0 不再提交, 空值提示带单位, evTimeoutMs min=1/max=60 与六框原生属性, browse 合法镜像输入 12.7 -> 13, 遮挡态判据 `/请填/`, 静态旧硬编码退场并接入共享规格). 最终 658/0.
- `test/admui.mjs`: 管理员空闲超时空值还原断言增加精确 toast `请填 1~720 的整数(分钟), 已恢复原值`. 最终 188/0.
- `test/syncaliascheck.mjs`: `index.html` CRLF 行数期望 21743 -> 21729.
- `test/runall.mjs`: 登记 `numcheck` 为默认套件; 更新 `sputilcheck` 说明中的顶层名字计数.
- `test/README.md`: 增加 `numcheck` 运行入口与套件说明.
- `docs/current/ARCHITECTURE.md`: 第 7 节新增数值框规格, 校验顺序, 模板, 批处理与兜底边界.
- `docs/decisions/D-20261218-01-numeric-input-validation.md` (新增): 决策与取舍.
- `docs/work/T-20261218-01/plan.md`: 桌面计划原创已迁入 (29670 字节, SHA-256 `46592B260C3254FCB958D8A2DF238DA447834232FF04065B62AE87A7F81E7A46`, 初始归一文本 29656 字节), 补齐归档状态与实施记录; 归档补记后为 UTF-8 无 BOM LF; 桌面副本已删.
- `docs/work/T-20261218-01/brief.md`, `status.md`, `report.md`, `verdict.md`, `manager-close.md`: 任务事实源.

未改: `server.js`, `src/*`, `public/app.css`, `public/parts.json`, `config/*`, 其他产品文件.

## 2. 实施明细与验收标准对照 `[读码 + 实测]`

1. 纯规格与校验: `SP_NUM_SPECS` 19 项; `spNumCheck` 非空, 有限, 整数档 `Number.isInteger`, 输入/存储范围与可选 factor 换算; `spNumAttrs` 输出 `min/max/step`. 模板由 `spec.integer`, `unit`, 显示上下界同源生成. `sputilcheck` 新增规格/纯校验块后 301/0. `[实测]`
2. 封面: `spBrowseMB` 1~100 整数 MB; 空/A/0/-1/1.5/101 均恢复当前值并弹 `请填 1~100 的整数(MB), 已恢复原值`; 每个非法样例 Echo 同值, 文件内容与 mtime 未变; 100 与 1 经真实 UI 保存. `spVideoSec` 0~3600 整数; 空/A/-1/3.5/3601 拒绝, 0 合法, 0 与 3600 保存. `[实测]`
3. 保留期: 四张月档卡各拒绝空/A/0/1.5/121 并恢复 6 弹 `请填 1~120 的整数(月), 已恢复原值`; 四类合法 120 分别经真实 UI 单项保存; play 卡切日档后属性 1~3600 整数, 空/A/0/1.5/3601 拒绝并恢复 3600 弹 `请填 1~3600 的整数(日), 已恢复原值`, 合法 1 保存. 因自动清理开启后后台可能写 `lastClean*`, 保留期非法组比较 `auto` 配置段未变, 避免假红. `[实测]`
4. 搜索: 六框原生属性逐项核对 (scanLimit 0~5000000, resultMax 10~2000, staleHours/rebuildHours 0~720, evTimeoutMs 1~60 step0.5, evCooldownMs 0~600 step0.5). 六框分别拒绝空/A/负数/越界与整数档小数, 恢复原显示并弹对应单位模板; 不写 `search.json`. 合法边界逐框保存: scanLimit 0/5000000, resultMax 10/2000, staleHours 0/720, rebuildHours 0/720, evTimeoutMs 1/60 秒 -> 1000/60000 ms, evCooldownMs 600/0 秒 -> 600000/0 ms. 非步进小数 1.3 秒与 0.3 秒分别保存 1300/300 ms. `[全部保存]` 在结果条数 5 与偏旧阈值为空时零 POST, 两框回填, 弹首个错误 `请填 10~2000 的整数(条), 已恢复原值`, 文件内容与 mtime 未变. `[实测]`
5. 管理员: 分钟档空闲 1~720 整数 / 最长登录 1~10080 整数, 分别拒绝非法并恢复 10/120, 弹对应模板, 确认窗保持隐藏, `admin.json` 不变; 四个边界经确认后保存 1/720/1/10080. 切小时档后原生属性空闲 0.02~12 / 最长登录 0.02~168 step0.01; 空闲非法空/A/0/0.01/-1/12.01 恢复 12 且不进确认窗; 最长登录非法空/A/0/0.019/168.1 恢复 168 且不进确认窗. 合法非步进小数 0.5h -> 30 分钟并显示 0.5, 0.025h -> 2 分钟并显示 0.03; 边界 0.02h -> 1 分钟, 12h -> 720 分钟, 168h -> 10080 分钟均保存. 最终持久值 idleMinutes=720, maxMinutes=10080. `[实测]`
6. 缓存上限: 三框改用 `SP_NUM_SPECS` 与 `spNumCheck`, 原生属性和提示与 `T-20261217-03` 相同. 比例空/A/0/1.5/100 拒绝回填10, 99与1保存; 最大值空/A/-1/12.5/1048577 拒绝回填20, 0与1048576保存; 手动模式空/A/0/-1/12.5/1048577 拒绝回填20, 1与1048576保存. 既有 `capcheck` 未改断言 123/0, 覆盖 GB/TB 独立视图, 换算, 公式, 告警, 缺读数与环境变量锁定. `[实测]`
7. 搜索/管理员/封面/保留期/缓存五分区全部由 `numcheck` 真实 Chrome 交互覆盖 17 个可编辑框, 共 75/0. 既有 `setcheck` 658/0, `admui` 188/0, 静态结构 6/6. `[实测]`
8. 文档与收尾: ARCHITECTURE 与决策已更新; 任务包与 verdict 落盘; 归档 plan 已追加实施记录; 桌面副本已删. `[实测]`

## 3. 旧断言修改理由

- `test/setcheck.mjs` 搜索失焦组: 旧断言期望 `resultMax=0` 被提交并由服务端夹成 10 后仍提示已保存, 与"非法输入一律不提交"直接冲突; 改为 0 零 POST, 回填 500, 精确整数(条)模板. 合法 10 仍发一笔, 重复同值不发; 空 staleHours 从 `/数字/` 泛匹配改为精确 `请填 0~720 的整数(小时), 已恢复原值`; p4 计数 3 保持 (0 不再发, 合法 10 首笔发, 同值第二笔不发, 后两项各一笔).
- `test/setcheck.mjs` 六框原生属性: 旧 `evTimeoutMs min=0` 与目标 1~60 冲突; 改为逐框精确 min/max/step, evTimeoutMs min=1.
- `test/setcheck.mjs` browse 镜像组: 旧用例输入 12.7 期望服务端取整 13 并回写, 属本次有意取消的静默取整; 合法镜像同步改用 13. 12.7 与 Echo 同步恢复改由 `numcheck` 覆盖.
- `test/setcheck.mjs` 遮挡态: 旧断言只排除 `请填一个数字`; 模板统一后泛化到 `请填`. 无 data-sk 的遮罩态仍不得进失焦保存.
- `test/setcheck.mjs` 静态文案组: 旧字面文案已由规格动态生成, 改为钉旧硬编码退场, `MB 数` 仍不存在且 browse 接入共享校验; 精确模板由 `sputilcheck` 与 `numcheck` 实测.
- `test/admui.mjs`: 清空空闲超时原只验还原与不弹窗, 新增精确整数(分钟) toast 断言以覆盖管理员统一提示.
- `test/syncaliascheck.mjs`: index.html 从 21743 行 CRLF 变为 21729 行 CRLF, 仍零裸 LF; 顶层 function 仍 658, parts.json 未变.
- `test/capcheck.mjs`: 未修改; 它原有的 GB/TB 提示/属性/行为断言全部通过, 说明统一校验没有改变已验收缓存口径.

## 4. 实际执行的检查

- `node test/sputilcheck.mjs` -> 301 通过 / 0 失败, exit 0 `[实测]`.
- `node test/numcheck.mjs` -> 最终形式 75 通过 / 0 失败, exit 0, 约30秒 `[实测]`. 输出中 Chrome 观察: `type=number` 值 5 全选后经 CDP `Input.insertText` 键入 A, `value` 为空串. 最终稳定化后的版本还被收尾隔离全量命中并通过.
- `node test/capcheck.mjs` -> 123 通过 / 0 失败, exit 0 `[实测]`.
- 隔离定向回归 `node test/runall.mjs --iso --only=sputilcheck,capcheck,admui,setcheck,numcheck --timeout=600000` -> 复跑 SUMMARY 5/5 通过, 总耗时 4m49s, exit 0 `[实测]`: setcheck 658/0, capcheck 123/0, numcheck 75/0, admui 188/0, sputilcheck 301/0; 临时目录已删除.
- 首次隔离定向为 4/5: 唯一失败是 numcheck 保留期开启后后台 `lastClean` 更新击穿 mtime 对比, 当时产品恢复值/toast/auto 配置均正确. 测试改为该组只比较配置自身 `auto` 段后, 单套件与 --iso 复跑均 75/0; 产品代码未因此改动. `[实测]`
- 首次隔离全量为 SUMMARY 53/56, 16m48s, exit 1, 失败 `numcheck`, `setovroot`, `admcheck`. numcheck 唯一红项为 spVideoSec 保存 3600 时服务端原子写报临时 EPERM rename 失败, 界面正确显示写入失败且其余 74 条通过; 测试侧随后不再反复读临时目标 JSON 以减轻 Windows 文件占用, 对真实 UI 合法保存增加最多 3 次重试并用 API 内存态观察, 同时保留最终落盘字段核对, 产品代码与写盘错误处理未改. 另两支失败均为自起 `server.js` 超时, 独立检查发现无关进程 4920 占用 IPv6 端口 8893 (Bound 到外部443), 属本机端口碰撞, 与源码改动无关; 结案复跑用两套件已支持的 `OPORT=8951` / `APORT=8952` 覆盖到已确认空闲端口.
- `node test/runall.mjs --only=tierlint,partlint,sputilcheck,syncwiringcheck,syncgatecheck,syncaliascheck` -> SUMMARY 6/6, exit 0 `[实测]`: tierlint108, partlint counts 72/325/261, sputilcheck301, syncwiringcheck40, syncgatecheck31, syncaliascheck58.
- `node test/runall.mjs --only=doc` -> 最终复核 SUMMARY 6/6, exit 0, fwlint 513 文件零全角, commentlint 117 文件违规0, partlint 72/325/261 违规0; `node test/bomlint.mjs` -> 501 文件无 BOM, exit 0; `git -c core.whitespace=cr-at-eol diff --check` -> exit 0.
- 收尾隔离全量 `$env:OPORT='8951'; $env:APORT='8952'; node test/runall.mjs --iso --timeout=600000` -> `SUMMARY 56/56 通过, 总耗时 17m03s`, exit 0, 隔离临时目录自动删除 `[实测]`. 该次命中最终稳定化后的 numcheck; setovroot 123/0 与 admcheck 也在覆盖空闲端口后通过. 默认端口 8893 被无关进程占用是首次失败的唯一环境原因.

## 5. 证据形态与残余风险

- `[实测]` 行尾: `public/index.html` 21729 CRLF, 0 裸 LF; `public/sp-util.js` 813 行, 812 LF, 0 CRLF. `public/index.html` 顶层 function 仍 658, `parts.json` 未改.
- `[读码]` 服务端兜底 `normalizeThumbCfg` / `normalizeSearchCfg` / `clampAdminNum` 未改, 本任务无接口与数据迁移.
- `[实测]` 真实配置 `config/thumbs.json` mtime `2026-12-17 13:13:03`, 早于本任务运行; 当前值 `unlimited/0/10/20`. 本任务测试均指向临时数据目录.
- 计划中 `A` 行为 `[实测]` 为 `type=number` 清洗成空串, 与空串分支同句; 纯校验对脚本传入的 "A" 仍判非数拒绝.
- 小数档只校验范围, 不拒绝不在 step 上的 1.3 秒或 0.025 小时; 存储取整会造成重画显示近似 (0.025h -> 2 min -> 0.03h), 按 D-20261218-01 接受.
- TB 档沿用上限计划既有口径: 手动 TB 原生下限精确值 `0.0009765625`, 提示下限沿用既有人读数值 `0.001`; 小于原生下限或超过显示上界不再接受; 这是共享规格后与既有提示对齐的边界收紧, 既有 capcheck 123条全过.
- 搜索单项保存为异步请求, 保存在飞期间连续输入的交错场景未新增专项覆盖; 原有单飞更新与回包写回策略未改.

## 6. 未做事项与提交入库

- 未改 `server.js` / `src` / `app.css` / 真实 config; 未新增路由或服务端400拒绝; 未发版.
- 甲方于 2026-12-18 03:05 明确要求进行提交与迁移入库归档收尾. 实施提交 `7943aaf` (完成高级设置数值框校验与toast统一, 11 文件) 与归档提交 `db7e9e3` (计划全文, brief, status, report, verdict, manager-close 共 6 文件) 已落盘到本地 main; 本补记提交更新提交哈希与工作区状态, 完整哈希以 git log 为准. 仓库无 remote, 未 push.

最后更新: 2026-12-18 03:06 +08:00
