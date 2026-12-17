# T-20261217-03 员工报告

修改文件:

- `src/cache-policy.js`: 默认值, 范围常量, `CAP_FIXED_MIN_GB`, `effectiveCapLimit` 0/null/floor 分支, 读数失败状态迁移日志, 可选读数复用入参.
- `server.js`: 解构 `CAP_FIXED_MIN_GB`, `normalizeThumbCfg` 手动值独立下限, `readCapState()` 单次 statfs 快照, GET/POST `capFreeMissing` 与 POST `capFreeGB`.
- `public/index.html`: `spCapFlush` 回写新字段; `spCapPanel` 默认 unlimited, 原生约束, 独立 GB/TB 分段, 自动只读框自适应与文本态, 告警互斥; `spCapLimitFormula` 五分支与 TB 结论; `spRenderCache` `capNums` 严格校验与恢复; `spOnCache` 两个单位切换分支.
- `public/app.css`: 取消 `.sp-in.capnum.unit` 52px 特例, 统一 79x32; 其余样式未改.
- `test/cachepolicy.mjs`: 更新旧默认/范围/文案期望, 新增策略边界与日志节流断言; 收尾改 `process.exitCode` 避免 Windows 管道在汇总输出后假挂起.
- `test/capcheck.mjs`: 扩为四实例与 123 条断言, 覆盖默认/归一化/旧配置/数值校验/单位/公式/告警/缺失读数/环境变量/布局.
- `test/p0fix.mjs`: 写失败回滚组的默认上限期望改为新默认.
- `test/runall.mjs`: capcheck 说明文字.
- `test/syncaliascheck.mjs`: `index.html` CRLF 行数期望更新.
- `test/README.md`: capcheck 套件说明.
- `docs/current/ARCHITECTURE.md`: 当前上限常量, 默认, statfs null 语义, 接口字段与前端边界.
- `docs/decisions/D-20261217-01-video-cache-cap-units.md`: 新决策记录.
- `docs/work/T-20261217-03/plan.md`, `brief.md`, `status.md`, `report.md`, `verdict.md`, `manager-close.md`: 计划全文归档与任务包事实源.

对应任务要求:

1. 默认值与范围 `[读码]` + `[实测]`: `DEFAULT_CAP_MODE='unlimited'`, `DEFAULT_CAP_CEIL_GB=0`, `CAP_CEIL_MIN_GB=0`, `CAP_CEIL_MAX_GB=1048576`, `CAP_FIXED_MIN_GB=1`, `CAP_RATIO_MAX=99`; 手动默认20, 比例默认10, 地板8未变. `cachepolicy` 常量与边界断言, `capcheck` 新配置 GET/首屏与旧配置种子断言通过.
2. 策略层 `[实测]`: 最大值0不截断且8 GB下限生效; 32768 GB x 99% = 32440.32 GB; 最大值上界1048576; 比例1/99; 非数字/NaN回落默认0; `free=null` 返回 null; `PLAY_CACHE_MAX` 仍优先. 读数失败首次记一行, 连续失败不重复, 恢复后可再记, 不限/手动不记. `cachepolicy` 119/0.
3. 服务端 `[实测]`: `capFixed=0 -> 1` 且生效1 GB, 不再变20 GB; 越界夹取; 已存 auto/100/20/20 原样读取不写回; POST 与 GET 回传 `capFreeMissing`/`capFreeGB`; statfs 缺失实例 auto 返回 null + missing true + freeGB null, manual/unlimited 不标 missing. `capcheck` 与 `p0fix` 75/0.
4. 前端数值 `[实测]`: 比例空串/A/12.7/0/100 拒绝并恢复10; 最大值空串/A/-1/12.5/1048577 拒绝并恢复20; 0 与1048576保存成功; 手动值空串/A/0/-1/12.5/1048577拒绝, 1与1048576保存. 非法均不写盘且 toast 符合当前计划口径. `capcheck` 断言全过.
5. 单位与精度 `[实测]`: 最大值64 GB显示0.063 TB并切回64, 配置内容与mtime未变; TB输入0.123456保存为126 GB并规范化显示0.123; 手动值同样换算且与最大值偏好键独立; TB 0 合法于最大值, 0非法于手动值; 未知偏好回退GB; localStorage get/set 抛异常时渲染回退GB, 点击切换不抛异常且就地更新. 环境变量锁定时数值框 disabled 但单位仍可预览10 GB <-> 0.01 TB, 不写配置.
6. 公式 `[实测]`: 五分支逐字断言通过; 51.64 GB按GB取整显52并注明取整; 10 GB与4 GB/8 GB限制分支无取整说明; 32440.32 GB显示31.68 TB, 结论句写保留两位小数; 30.12 GB显示30 GB并注明取整; 最大值2048 GB生效时结论2.00 TB且不写取整说明; 缺失读数时公式为固定陈述.
7. 告警 `[实测]`: 实际上限51.64 GB显示52 GB时, 占用51.8 GB仍判超限0.2 GB; 自动+capFreeMissing标题 acc-warn, 文本态不限无单位79x32, 公式与正文各一条, 不含超限文案; 手动/不限不因该字段告警; 真实缺失实例同样通过.
8. 布局与静态 `[实测]`: 四个数值框79x32, 单位分段79宽; 自动与手动在1280/560/420宽度控件均在面板内且无横向溢出; 顶层函数仍658; `index.html` CRLF 21743, 裸LF 0; `fwlint` 501文件零全角; `bomlint` 489文件无BOM; doc组6/6.

实际执行的检查:

- `node --check src/cache-policy.js` -> exit 0 `[实测]`.
- `node --check server.js` -> exit 0 `[实测]`.
- `node test/cachepolicy.mjs` -> 119通过/0失败, exit 0, 自然退出 `[实测]`.
- `node test/capcheck.mjs` -> 123通过/0失败, exit 0 `[实测]`.
- `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck --timeout=600000` -> SUMMARY 7/7, 总耗时4m16s, exit0 `[实测]`: setcheck 658/0, capcheck 123/0, trimplan 51/0, admit 21/0, p0fix 75/0, p0gate 54/0, cachepolicy 119/0; 临时目录自动删除.
- `node test/runall.mjs --only=tierlint,partlint,dpcheck,sputilcheck,syncwiringcheck,syncgatecheck,syncaliascheck` -> SUMMARY 7/7, exit0 `[实测]`: tierlint108, partlint3项0违规, dpcheck109, sputilcheck292, syncwiringcheck40, syncgatecheck31, syncaliascheck58.
- `node test/runall.mjs --only=doc` -> SUMMARY 6/6, exit0 `[实测]`: commentlint违规0, fwlint501文件零全角, versionlint一致, themelint10项一致, partlint counts 72/325/261, changeloglint4项0违规.
- `node test/fwlint.mjs` -> 501文件零全角, exit0 `[实测]`.
- `node test/bomlint.mjs` -> 489文件无BOM, exit0 `[实测]`.
- 独立验收者 `verifier-cap` 复核后写入 `verdict.md`: `[PASS] 接受`, 无阻断缺陷. 其独立实跑 `cachepolicy` 119/0, 无并发 `capcheck` 123/0, 静态7套件7/7, lint通过; 首次并发重叠时的可用空间读数容差失败被判定为测试外部资源波动, 串行重跑通过. 非阻断意见已记录, 本次不改已验收产品代码.
- 结案全量 `node test/runall.mjs --iso --timeout=600000` -> SUMMARY 55/55通过, 总耗时16m34s, exit0, 临时目录自动删除 `[实测]`. 默认 `--iso` 不选 groupOnly 的 cachepolicy/p0fix/p0gate, 已由上面的定向7/7补足. 运行前后真实 `config/thumbs.json` 仍为 `capMode=auto, capCeil=100, capRatio=20, capFixed=20`, 未重写 `[实测]`.

旧断言改动理由:

- `test/cachepolicy.mjs`: 默认模式/最大值/范围/空值回落均按新口径更新; `free=null` 旧期望20 GB改为null; `capCeil=0,capRatio=0` 旧期望20 GB改为30 GB (最大值0不截断, 比例0回落10%); 旧"默认值未变"改为逐值新默认断言; `admitPlay free=null` 用例显式用auto旧配置并补 `capLimit===null`.
- `test/capcheck.mjs`: 说明行旧断言 `结果为` 改 `实际上限为`; 旧正则抓取同步更新; 原组2/3/1保留并新增组0/4/5/6/7. 新增缺失实例与旧配置种子实例, 不改产品行为迁就测试.
- `test/p0fix.mjs`: 写盘失败时初始默认已从 auto/20 GB改为unlimited/null, 失败回滚断言改为保持unlimited/null, 仍验证不乐观提交.
- `test/syncaliascheck.mjs`: `index.html`因实现增加127行(CRLF 21616 -> 21743), 行数期望同步; 顶层函数仍658.
- `test/cachepolicy.mjs` 收尾: 原 `process.exit()` 在本机 Windows 管道上多次出现已输出汇总但进程不退出, 改 `process.exitCode` 后自然退出; 断言与失败码语义不变.

检查结果:

定向隔离回归7/7, 静态结构7/7, doc组6/6, 隔离全量55/55均通过; 独立验收结论 `[PASS] 接受`; 真实 `config/thumbs.json` 未改写.

未解决冲突:

无阻断冲突. 已接受残余: 说明行沿用一位小数 `capFreeGB`, 极靠近边界时公式分支可能与服务端原始字节不同; 告警/准入用精确字节不受影响. POST 返回 `envLocked` 与 `spCapFlush` 回写 `capEnvLocked` 的既有键名差异按计划不修. 独立验收非阻断建议: 并发测试下可用空间断言可能假红; 最大值限制分支以 TB 显示时按已记录口径不附舍入说明; TB 极小正数的 min/toast 显示精度与取整阈值近似; `effectiveCapLimit` 可选入参可再防显式 undefined; 可再补单位切换与在飞保存交错用例. 上述均不影响本次验收与现有合法输入.

未做事项:

- 不实施高级设置全部17个数值框的 toast 统一计划.
- 不改真实 `config/thumbs.json`; 不迁移已存配置.
- 实施期间未提交; 甲方 2026-12-17 收尾明确指示后已本地提交与归档, 不推送 (仓库无 remote). 详见第7节.
- 不新增路由, 不新增 `public/index.html` 顶层 function, 不改 `public/sp-util.js`.
- CHANGELOG 顶部标 historical, 本次未发版, 未写入新版本条目.

## 7. 提交与计划迁移归档 (2026-12-17)

- 实施提交 `a11ba8f`: `T-20261217-03: 完成视频缓存上限整改并补回归`; 含产品4文件, 测试6文件, ARCHITECTURE, 决策记录与任务包 brief/status/report/verdict/manager-close, 本地 main, 未 push. `[实测]`
- 归档提交 `91a014a`: `T-20261217-03: 迁入视频缓存上限整改计划全文归档`; 桌面临时副本 `C:\Users\CyLin\Desktop\12.17\LanShelf-视频缓存上限整改计划-2026-12-17.md` (SHA-256 `86AC9B00A2B932B77DE43967215A1963E7900805F782F19BC8D4FC80655117FA`, 40627 字节) 迁入为 `docs/work/T-20261217-03/plan.md`. `[实测]`
- 迁移处理: 以先前已归一的同源计划文本为基础, 仅做 ASCII 标点归一, 关联计划说明更新为仍在桌面的未归档文档名, 更新存档/实施状态, 末尾追加第六节实施与验收记录; 计划口径未改. 原桌面副本已删除, 桌面 `12.17` 仅保留待实施的高级设置数值框校验与 toast 统一计划. `[实测]`
- 归档后复核: `node test/runall.mjs --only=doc` 6/6, `node test/bomlint.mjs` 无 BOM, `git -c core.whitespace=cr-at-eol diff --check` 通过, 最终 lint 文件数由工具按落盘文件数输出. `[实测]`
- 提交说明: 归档后工作区改动仅为任务包文档补记与状态更新; 本补记提交哈希以 `git log` 为准. `[实测]`

最后更新: 2026-12-17 13:22 +08:00
