[PASS] 接受

任务编号: T-20261217-03

验收角色: 独立验收者 verifier-cap

验收时间: 2026-12-17 10:02 +08:00

基线提交: HEAD 6d9a3b8, 工作区含本任务未提交改动 (产品 4 文件, 测试 4 文件, 文档与任务包)

## 1. 独立执行的命令与关键输出 [实测]

1. `node --check src/cache-policy.js` 与 `node --check server.js`
   - 两者 exit 0.

2. `node test/cachepolicy.mjs`
   - 输出: `119 通过 / 0 失败`, exit 0, 进程自然退出, 无管道假挂起.
   - 覆盖常量导出, effectiveCapMode 默认回落, effectiveCapLimit 的 0/上限/下限/非有限 capCeil/null/环境变量分支, 读数失败日志 首次 -> 连续 -> 恢复 -> 再失败 的状态迁移, planTrim/admitPlay/trimPlayCache 与模块独立性.

3. `node test/capcheck.mjs`
   - 第一次执行与实现侧收尾重叠: `通过 122 / 失败 1`. 唯一失败为 `说明行报的可用空间是服务端实测值 (256.2 GB, 容差 0.3)`, 页面渲染读数为 257.9 GB, 差 1.7 GB. 该断言比较的是 API 抽样时的 statfs 与页面渲染时另一次 statfs, 并发收尾期间临时文件增删使真实磁盘可用空间变化, 不是产品读数写错; 同次其余 122 条全过.
   - 实现侧停止测试后无并发重跑: `通过 123 / 失败 0`, exit 0. 重跑时 API 与页面同为 257.9 GB.
   - 覆盖: 新配置默认 unlimited/0/10/20; capFixed=0 归一化为 1 GB 并生效; 服务端夹取; 旧存盘 auto/100/20/20 不迁移; 三可编辑框 79x32 与原生 min/max/step; 空串/字母/小数/越界拒绝且恢复显示与 toast 正确, 配置 mtime 不变; 最大值与手动值独立 GB/TB 预览, 换算取整, 两键独立, 未知值回退 GB, localStorage 抛异常回退与切换不抛异常, 切换不写配置; 自动只读框 79x32 与 GB/TB 文本态不限; 五分支定稿文案逐字匹配; 51.64 GB 显示 52 GB 但 51.8 GB 仍判超限 0.2 GB; 缺失读数真实实例的 POST/GET 字段, acc-warn, 正文与公式互斥; 手动/不限不告警; PLAY_CACHE_MAX 锁定与单位预览不写配置; 1280/560/420 自动与手动无溢出.

4. `node test/fwlint.mjs` 与 `node test/bomlint.mjs`
   - `[ok] fwlint   501 文件, 零全角`, exit 0.
   - `[ok] bomlint  489 文件, 无 BOM`, exit 0.

5. `node test/runall.mjs --only=dpcheck,syncaliascheck,sputilcheck,syncgatecheck,syncwiringcheck,partlint,tierlint`
   - `SUMMARY 7/7 通过, 总耗时 1.6s`, exit 0.
   - tierlint 108/0; dpcheck 109/0; sputilcheck 292/0; syncwiringcheck 40/0; syncgatecheck 31/0; syncaliascheck 58/0; partlint counts 一致 home 72 / set 325 / both 261, 0 违规.
   - 说明: index.html 仍 658 个顶层 function, 行尾仍 CRLF 21743 行, 其余改动源码 LF; `git ls-files --eol` 核对一致.

6. 写入本 verdict.md 后复核
   - `node test/fwlint.mjs`: `[ok] fwlint   503 文件, 零全角`, exit 0; `node test/bomlint.mjs`: `[ok] bomlint  491 文件, 无 BOM`, exit 0.

7. 实现侧记录 [文档 + 实现侧实测, 本验收者未重复执行]
   - report.md 记录 `node test/runall.mjs --iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck --timeout=600000` 7/7: setcheck 658, capcheck 123, trimplan 51, admit 21, p0fix 75, p0gate 54, cachepolicy 119; 另有 doc 组 6/6. 本验收者按职责未跑需要修改权限或真实 8787 的套件, 未触碰 config/thumbs.json 与运行中的 8787.

## 2. 逐项对照任务包验收标准 [读码 + 实测]

1. 常量与默认值: `src/cache-policy.js` 中 `DEFAULT_CAP_MODE='unlimited'`, `DEFAULT_CAP_CEIL_GB=0`, `CAP_CEIL_MIN_GB=0`, `CAP_CEIL_MAX_GB=1048576`, `CAP_FIXED_MIN_GB=1`, `CAP_RATIO_MAX=99`, `DEFAULT_CAP_RATIO=10`, `DEFAULT_CAP_FIXED_GB=20`, `CAP_FLOOR_GB=8` 均与计划一致; 已存有效配置原样读取, 不写回迁移. [读码 + 实测]

2. 策略: auto 下 free=null 返回 null; 日志仅在首次失败记一行, 连续失败不重复, 恢复后再次失败重新记; capCeil=0 跳过截断并保留 8 GB 下限; capCeil 仅有限 number 才采用, 缺失/字符串/NaN 回落 0; 比例 1/99 与最大值 1048576 边界算术正确; manual 层归一化 0 -> 1 GB. [读码 + 实测 cachepolicy 与 capcheck]

3. 接口: POST action=cap 返回 capFreeMissing 与 capFreeGB; GET 的 capMode/capLimit/capFreeGB/capFreeMissing/freeBytes 由 `readCapState()` 一次 statfs 读数派生; capFreeMissing 仅在生效模式 auto 且读数缺失时为 true, 手动/不限/环境变量锁定为 false; PLAY_CACHE_MAX 仍锁定 manual 并优先. [读码 + 实测]

4. 前端数值: 比例 1~99, 最大值 0~1048576 (0 合法), 手动值 1~1048576 (0 非法); 先 trim 判空再 Number; GB 档要求 Number.isInteger; TB 档先 Math.round(n*1024) 再按 GB 范围校验; 非法值按当前单位恢复当前保存值的显示并 toast, 配置与 mtime 不变; 合法保存后 TB 视图显示规范化值且不把舍入显示值写回. 四个数值框实测均 79x32. [读码 + 实测]

5. 单位与只读框: 最大值与手动值各有独立 spSeg 与独立 localStorage 键 `fb-cap-ceil-unit` / `fb-cap-fixed-unit`, 仅接受 'gb'/'tb', 缺省/未知/异常读回退 GB, 写失败静默; 切换只改偏好与当前行 input value/属性/aria-pressed, 不调 spCapFlush, 不改配置; 自动模式无手动单位段, 手动模式无最大值单位段; 只读框按精确字节 `<1024 GB` 取整 GB, `>=1024 GB` 两位小数 TB, 32440.32 GB 实测显示 31.68 TB; 读不到时 type=text 值 `不限`, disabled, 无单位后缀, 79x32. [读码 + 实测]

6. 公式: 五分支措辞与计划第 9 节模板逐字一致 (capcheck 精确字符串断言); `按四舍五入取整` 仅在比例生效且精确 GB 结果确需取整时出现, 上下限限制分支不写; TB 比例生效结论使用 `按四舍五入保留两位小数`; 最大值 0 的分支写 `未设最大值限制` 且不出现 `受最大值`; 读不到时公式与正文均为 `读不到可用空间, 当前不设上限.`; 告警比较 playBytes 与 capLimit 字节, 合成用例 51.64 GB 上限显示 52 GB 仍抓出 51.8 GB 超限. [读码 + 实测]

7. 告警: freeMissing 仅在 mode=auto 且 capFreeMissing=true 生效; over 与该状态互斥; 面板 warn 为 over||freeMissing; 实测与合成用例均验证 acc-warn, 只读框文本态 `不限`, 正文仅一条 `.sp-warn` 且无超限文案; 手动/不限不因缺失告警; 有读数时只在 playBytes>limit 告警; 环境变量锁定真实实例显示生效值 10 GB 且三档/数值框 disabled, 单位预览不改配置与模式. [读码 + 实测]

8. 回归与文档: 本验收者独立复跑 cachepolicy, capcheck, fwlint, bomlint, 静态结构 7 套件均通过; ARCHITECTURE 已补常量/默认/statfs null/接口字段/前端边界, D-20261217-01 决策记录已落盘, test/README 与 runall 说明已同步; report.md 与 status.md 已更新为 review. [实测 + 读码]

## 3. 边界与测试质量审视

- 0 / -0: GB 档 `-0` 不满足 `<0`, 最大值按 0 走且恢复显示为 `0`; 手动值因下限 1 被拒绝. 空串先被 trim 判空, 不会经 Number('') 变成合法 0; 字母经 number 输入成为空串同样被拒绝. [读码 + 推断]
- TB 边界: 换算先四舍五入到 GB 再校验范围. 手动值 0.0005 TB 会得到 1 GB 并被接受, 但原生 min 属性为 0.0009765625 且 toast 写 `0.001~1024`, 提示与实际可接受下限 0.00048828125 TB 不完全一致; 最大值下 (0, 0.00048828125) TB 的正小数会四舍五入为 0 并按不限保存. 这是计划 `先换算再走 0~1048576 / 1~1048576 校验` 的直接结果, 不影响既有合法输入与已测边界, 列为非阻断改进建议. [读码 + 推断]
- 最大值限制分支的 TB 显示: capCeil 为 1024 的整数倍时结论精确 (如 2048 GB -> 2.00 TB, 测试覆盖); 若 capCeil 非 1024 整数倍, 如 1500 GB 会显示 1.46 TB, 结论句不写 `按四舍五入保留两位小数`. 计划第 5 节步骤 4 有 `带最大/最小值限制的句子不写取整`, 决策记录也明确最大值/下限分支不写取整说明, 故按已记录口径可接受; 建议在决策记录中补一句显式说明 TB 显示取整也归于该豁免, 或在该分支加舍入说明, 消除计划另一句 `TB 只读显示舍入时结论句用...` 的歧义. [读码 + 推断]
- 精度残余: 公式首句的可用空间沿用一位小数 `capFreeGB`, 而只读框与结论使用 capLimit 精确字节换算. 极靠近比例/最大值/8 GB 边界时, 前端分支判断可能与服务端原始字节分支不同; 告警与准入使用精确字节, 不受影响. 该风险在计划第 5 节与决策记录已登记为接受风险, 测试用例避开临界点. [读码 + 实测]
- 并发与单位切换: `spOnCache` 单位切换同步读当前 SP.thumb 并就地改写 input; 若在保存 POST 在飞期间点击单位, 可能短暂显示旧存储值, 但 spCapFlush 写回后 `cleancfg` restart 会因 SP.thumb 签名变化触发缓存页重画, 实测保存后说明行与只读框能更新; 该交错本身未被 capcheck 专门覆盖, 建议补一条切单位紧接保存的浏览器用例. [读码 + 实测部分 + 推断]
- locale: 所有数值格式化与输入换算均使用 JS number 与点号十进制, input type=number 的 value 由浏览器归一化为点号; 未发现依赖 locale 的比较或 sort 行为. [读码]
- statfs 状态恢复: 策略单测实测 失败 -> 重复失败 -> 恢复 -> 再次失败 的日志条数为 1 -> 1 -> 1 -> 2; 服务端 readCapState 单次读数消除同响应内多次 statfs 不一致. 既有调用方 `planTrim`/`admitPlay`/`trimPlayCache` 对 null 上限语义未改, 相关旧回归在实现侧 run 中通过. [读码 + 实测 + 文档]
- 环境变量锁定与 cache 权限: 环境变量锁定真实实例覆盖了三档/数值框 disabled, 生效值显示, 单位预览与点击不写配置; 无 cache 权限分支沿用 spNeedNumDisabled 禁用输入, 单位切换按决策记录仍允许纯视图查看, 该组合未在 capcheck 中单独起实例, 属测试盲区但不改变写权限闸. [读码 + 实测部分]

## 4. 测试是否真实可失败与旧断言更新 [读码 + 实测]

- capcheck 的非法输入断言同时校验 DOM 恢复值, 精确 toast, 服务端字段值, thumbs.json mtime 未变, 能抓住 `Math.round` 静默接受小数与 Number('') 误收 0 两类回归; 合法保存等待服务端 GET 读回期望值; 公式断言使用完整字符串全等而非子串; 告警与只读框测试使用合成状态加真实缺失实例双路径. 断言非空转.
- cachepolicy 新增断言覆盖 0 不截断与 floor 并存, 1048576 上界, 比例 1/99, 非有限/字符串 capCeil 回落, null 读数, 日志状态迁移; 旧的 free=null 退回 20 GB, capCeil=0 回落 20 GB 期望按新口径更新, admitPlay null 用例改为显式 auto 旧配置并断言 capLimit=null, 理由合理.
- p0fix 仅把写失败回滚的默认期望由 auto/20 GB 改为 unlimited/null, 仍验证不乐观提交与磁盘未变; syncaliascheck 仅按 index.html 实际 CRLF 21743 更新; runall 仅改 note. 旧断言更新均可追溯到计划口径变化, 未发现放松产品行为换绿.
- 盲区建议: 布局组只以 GB 视图测宽, 未测选 TB 或 `1024.00 TB` 最长只读字符串; capcheck 未覆盖环境变量锁定下最大值/手动值外部保存与并发切换; 少量极值 (-0, 0.0005 TB, 非整数倍 1024 的 TB 上限) 仅读码核对未进测试. 均为非阻断补强项.

## 5. 非阻断改进建议

1. capcheck 的可用空间容差 0.3 GB 在并发磁盘读写时会被真实波动击穿 (本次首跑差 1.7 GB). 建议把该断言改为页面渲染后立即再取一次 API 读数比较, 或放宽容差/在测试说明中要求串行运行, 降低假红.
2. 在 D-20261217-01 或公式注释中明确: 最大值/下限限制分支若以 TB 显示且发生两位小数舍入, 当前口径为不附舍入说明 (如 1500 GB -> 1.46 TB); 或在该分支按计划 `TB 只读显示舍入时结论句用...` 补句, 二者择一固定.
3. 统一 TB 档校验提示与原生 min/换算取整口径: 对最大值输入 (0, 0.00048828125) TB 给出明确 `四舍五入为 0 即不限` 的行为或直接拒绝; 对手动值把 min 属性与 toast 下限同实际按 GB 取整后可接受的范围对齐.
4. `effectiveCapLimit(freeOverride)` 可把 `arguments.length > 0` 改为 `freeOverride === undefined` 判空, 防止未来调用方显式传 undefined 时得到 NaN; 当前服务端只传 number/null, 不是现存缺陷.
5. report.md 第 47 行 `增加126行` 与 21743 - 21616 = 127 差 1, 可顺手更正; 另建议在独立验收后按 status.md 计划补跑 `node test/runall.mjs --iso --timeout=600000` 作为结案证据.

## 6. 结论

关键口径, 边界, 接口字段, 前端交互, 告警互斥与文档均与 2026-12-17 计划一致; 未发现阻断缺陷. 既有残余风险 (capFreeGB 一位小数与精确字节的边界偏差, 公式在极值处的显示近似) 已在计划与决策记录中登记, 告警与准入保持字节精确. 同意 [PASS] 接受, 携带上述非阻断改进意见进入结案.
