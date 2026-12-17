# [PASS] 接受

任务编号: T-20261218-01

验收角色: 独立验收者 verifier-num

验收时间: 2026-12-18 01:16 +08:00

基线提交: HEAD `f44bc6f065e4c914ec413a6d41ab18ef1ba88159`, 工作区含本任务的未提交改动.

验收方式: 只读核对当前源码, 当前任务包, git diff 与实跑结果; 唯一写入文件是本 `verdict.md`. 未改产品, 测试, 其他文档, 配置或 git 历史; 未执行 commit/push.

## 1. 结论摘要

产品实现, 新增测试与旧断言更新符合任务包口径. 17 个可编辑数值框及 19 项规格变体已经接入统一规格/纯校验/原生属性; 五个分区的非法恢复, toast 模板, 搜索整批拒绝, 管理员不进确认窗, browse Echo 恢复与缓存上限既有口径均经独立实跑验证. 未发现阻断产品缺陷, 同意 `[PASS] 接受` 进入结案.

本结论接受的是实现改动. brief.md 验收标准 8 中仍有结案前必须补齐的管理性收尾事项, 见第 5 节: 隔离全量回归尚未执行; `plan.md` 还没有其头部所称的第八节实施/验收记录; `report.md` 两处声称计划已追加实施记录与磁盘不符, 且部分检查结果仍写"待最终结果/待执行". 这些是收尾文档与证据缺口, 不影响接收上述产品改动, 但不得把本文件当作 brief 第 8 条已全部完成或最终 manager-close 已完成.

## 2. 独立执行的命令与关键输出 [实测]

1. `git status --short`, `git diff --stat`, `git diff -- public/sp-util.js public/index.html test/sputilcheck.mjs test/setcheck.mjs test/admui.mjs test/runall.mjs test/syncaliascheck.mjs docs/current/ARCHITECTURE.md`
   - 工作区改动限定在任务包允许范围. `test/capcheck.mjs`, `server.js`, `src/*`, `public/app.css`, `public/parts.json` 无 diff.
   - 未跟踪新增为 `test/numcheck.mjs`, 决策记录与任务包文件.

2. `node test/sputilcheck.mjs`
   - 结果: `sputilcheck: 通过 301 条, 失败 0 条`, exit 0.
   - 含新增 2e 数值规格段: 19 项规格/文案逐字核对, 114 个非法样例, 38 个上下界, 13 个整数规格的 26 个小数拒绝样例, 非步进小数, TB 换算与原生属性输出; 纯度仍不含 DOM/SP 标识符; analyze() 顶层函数 658.

3. `node test/numcheck.mjs`
   - 结果: `通过 75 / 失败 0`, exit 0, 自起临时服务 8921 与独立 Chrome profile, 临时数据目录 `ls-num-*`.
   - 覆盖封面 2 框, 缓存上限 3 框, 保留期 4 框月档/play 日档, 搜索 6 框, 管理员 2 框分钟与小时档. 每项核对原生 min/max/step, 非法样例的显示恢复/精确 toast/不写盘; 搜索失焦与整批保存; 管理员确认窗不弹与合法确认保存; 合法边界与 1.3s/0.3s/0.025h 换算.
   - 关键输出: browse 2 框与 Echo 同步恢复; 搜索 `[全部保存]` resultMax=5 且 staleHours 为空时整批零 POST, 两框回填, toast `请填 10~2000 的整数(条), 已恢复原值`, search.json 未改; 管理员小时档 0.025 -> 2 分钟并回显 0.03.

4. `node test/capcheck.mjs`
   - 结果: `通过 123 / 失败 0`, exit 0, 四临时实例 `plain/envLocked/missing/legacy`.
   - 覆盖并保持 T-20261217-03 口径: 默认 unlimited/0/10/20, 服务端夹取与旧配置不迁移, GB/TB 独立视图/换算/属性, 拒绝与恢复, 五分支公式, 精确字节告警, statfs 缺失, PLAY_CACHE_MAX 锁定, 1280/560/420 无溢出.
   - `git diff --quiet HEAD -- test/capcheck.mjs` exit 0, 本任务没有改动该套件断言.

5. `node test/runall.mjs --only=tierlint,partlint,sputilcheck,syncwiringcheck,syncgatecheck,syncaliascheck`
   - 结果: `SUMMARY 6/6 通过, 总耗时 1.4s`, exit 0.
   - tierlint 108/0; partlint counts home 72 / set 325 / both 261, 0 违规; sputilcheck 301/0; syncwiringcheck 40/0; syncgatecheck 31/0; syncaliascheck 58/0.
   - syncaliascheck 核对 `index.html` CRLF 21729 / 裸 LF 0, 主脚本 vm.Script 编译通过.

6. `node test/runall.mjs --only=doc`
   - 结果: `SUMMARY 6/6 通过, 总耗时 4.1s`, exit 0.
   - commentlint 117 文件 0 违规; fwlint 511 文件零全角; versionlint 1.11.0 一致; themelint 10 项一致; partlint 0 违规; changeloglint 4 项 0 违规.

7. `node test/runall.mjs --iso --iso-port=8940 --only=setcheck --timeout=600000`
   - 结果: `setcheck 658 通过 / 0 失败`, SUMMARY 1/1, 2m34s, exit 0; 隔离目录 `%TEMP%\lanshelf-iso-rzUvEE` 已删除.
   - 覆盖改动后的搜索失焦/金额条数非法不收, 合法 10 发一笔再同值不发, 六框原生属性精确断言, 遮挡态无提示, browse 合法镜像同步等.

8. `node test/admui.mjs`
   - 结果: `188 通过 / 0 失败`, exit 0, 自起临时实例与独立 Chrome.
   - 含新增精确断言: 空闲超时清空失焦还原 10, 不弹确认窗, toast `请填 1~720 的整数(分钟), 已恢复原值`.

9. `node test/bomlint.mjs`
   - 结果: `[ok] bomlint 499 文件, 无 BOM`, exit 0.

10. 行尾/结构/只读基线复核
    - 独立字节统计: `public/index.html` CRLF 21729, 裸 LF 0; `public/sp-util.js` LF 812, CRLF 0; `tools/dev/parts.mjs` 的 analyze() 顶层函数 658, rounds 8.
    - `git diff --quiet HEAD -- server.js src public/app.css public/parts.json` exit 0; `git -c core.whitespace=cr-at-eol diff --check` exit 0.
    - 测试前后对 `server.js`, `public/app.css`, `config/thumbs.json`, `config/search.json`, `config/admin.json` 等做长度/mtime/SHA-256 快照, 均逐项相同. 关键值: thumbs.json mtime `2026-12-17 13:13:03.123`; search.json mtime `2026-12-17 13:09:27.483`; admin.json mtime `2026-12-17 15:50:23.344`; server.js SHA-256 `AE6133D58CB86FD9A1F036A11EAD093880A9145FA0FBC101BC696C97FF9DFB78`; app.css SHA-256 `CC3FBCD8C279CC8ED5341FD2B5DA1102430E51C1BCCFFFCE46848EFA2BC2C7AC`. 真实 config 未被本次验收测试改写.
    - 说明: 仓库 `index.html` 与 `setcheck.mjs` 为 CRLF, 未配置 `cr-at-eol` 的裸 `git diff --check` 会把每行 CR 报成 trailing whitespace; 用仓库约定的 CRLF 感知参数后 exit 0, 不是源码尾部空格缺陷.

## 3. 逐项对照 brief.md 验收标准 [实测 + 读码]

1. 纯规格/校验/属性: 满足. `public/sp-util.js` 新增 `SP_NUM_SPECS` 19 项, `spNumCheck`, `spNumAttrs`; 无 DOM/SP/全局状态依赖. 校验源码顺序为 `String -> trim -> 判空 -> Number -> Number.isFinite -> 整数档 Number.isInteger -> 输入闭区间 -> (仅 factor 档) 换算取整 -> 存储闭区间`; 整数档没有先 round; 小数档不按 step 拒绝. 模板由同一 spec 的 integer/unit/上下界/可选 sayMin 拼接; 属性由同 spec 的输入上下界与 step 拼接. sputilcheck 与独立 vm 探针均通过. [实测 + 读码]

2. 封面: 满足. `spBrowseMB` 1~100 整数(MB), `spVideoSec` 0~3600 整数(秒), step=1. 非法分支调用 `spNumCheck` 后恢复旧值并 toast; browse 分支同时写 `spBrowseMBEcho`. `spVideoSec` 0 在旧值 3600 时经真实 UI 保存成功. 成功分支保留原 POST 与 `toast('已保存', 1800)`. numcheck 实测拒绝空/A/负数/小数/越界/0 越下界并检查文件未改; 代码核对成功提示. [实测 + 读码]

3. 保留期: 满足. 四张卡统一委托到 `q3num` change, 规格按各自当前月/日档取 `keepMonth`/`keepDay`; 1~120 月, 1~3600 日, 均整数. 四框月档均拒绝空/A/0/1.5/121 并恢复 6 弹整数(月)模板; play 切日档后核对 1~3600 属性, 拒绝恢复 3600 弹整数(日)模板, 合法 1 保存. 合法保存仍只 patch 被改那类 auto. [实测 + 读码]

4. 搜索: 满足. 六框 `spNumAttrs(SP_NUM_SPECS[k])` 输出精确属性: scanLimit 0~5000000 step1, resultMax 10~2000 step1, staleHours/rebuildHours 0~720 step1, evTimeoutMs 1~60 step0.5, evCooldownMs 0~600 step0.5. 失焦委托与 `spSrCfgFromDom` 都调用 `spNumCheck`; 失焦非法回填配置值并 toast 不调用 flush. 整批遍历全部 data-sk, 任一不合法时记首个错误, 每个非法框回填配置 UI 值, 最后 toast 并返回 null; `sr-save` 对 null 直接 return, 不调用 POST; 全部合法才 `spSrUiToCfg` 换算. numcheck 实测两项非法整批 0 POST, 两框回填, 文件内容与 mtime 不变. 合法 1.3 秒与 0.3 秒保存为 1300/300 ms. [实测 + 读码]

5. 管理员: 满足. 两框根据 SP.admUnit 取 admIdleHour/admIdleMinute/admMaxHour/admMaxMinute. 分钟档整数, 小时档数字; 上下界均由同一 spec 校验. 非法分支 `spRenderAdmin()` 还原后再 `toast(checked.msg)` 并 return, 位于 `spPermAsk` 之前; numcheck 实测各非法样例回填 10/120 或 12/168, toast 精确, `spAsk.hidden` 保持 true, admin.json 未改. 合法分钟四边界与小时 0.02/0.5/12/168/0.025 经确认保存; 0.025h -> 2 min, 回显 0.03h, 最终 idleMinutes=720/maxMinutes=10080. [实测 + 读码]

6. 缓存上限: 满足. 三框由 `SP_NUM_SPECS` 驱动; GB 档整数, TB 档数字允许小数, factor=1024 后取整再核 GB 范围; 原始 min/max/step 属性与 T-20261217-03 保持. `capcheck` 未改且 123/0; numcheck 三框 GB/比例拒绝 17 个非法样例并核对边界保存; capcheck 覆盖 TB 0.123456 -> 126 GB, 0.001 -> 1 GB, 0.0001 拒绝, 1024.1 拒绝, 单位独立与回退. 手动 TB 原生下限 `0.0009765625`, toast 显示 `0.001` 是任务包与决策明确沿用的显示近似, 不是同源破坏. [实测 + 读码]

7. 回归与旧断言: 满足. numcheck 75 条实跑全部通过, 覆盖五分区 17 框各字段非法与恢复/精确 toast/不写盘, 以及合法边界. 静态结构 6/6, doc 6/6, admui 188/0, isolated setcheck 658/0; capcheck 123/0. 逐条核对旧断言更新: resultMax=0 改为零 POST 并新增合法 10 提交和同值不发, 比旧断言更严格; 空 staleHours 从泛匹配改为精确带单位模板; evTimeoutMs min 改 1 并钉六框全部属性; browse 镜像合法样例改 13 且 12.7 拒绝由 numcheck 补; 遮挡态由排除旧文案改为排除全部 `请填`; 静态旧硬编码改为排除旧串加源码共享调用断言; admui 增加精确 toast; syncalias 只调 CRLF 行数. 未发现放松. [实测 + 读码]

8. 收尾与落盘: 部分完成, 待结案补齐. lint(含 tierlint/partlint/commentlint/fwlint/bomlint/versionlint/themelint/changeloglint)与定向隔离回归已通过; ARCHITECTURE.md 与 D-20261218-01 已落盘且与实现一致; report.md 已写, verdict.md 即本文件. 但隔离全量 `node test/runall.mjs --iso --timeout=600000` 尚未执行, report.md 第 56 行与 status.md 第 11 行均标待办; `plan.md` 在第 4 行写"实施与验收记录见第八节"但全文件止于第七节, 无第八节; report.md 第 20/34 行称计划已追加实施记录与磁盘不符; report.md 第 55 行 doc 仍写待最终结果, 本验收者现已实测 6/6. 以上列入第 5 节结案必须项, 不退回产品实现. [实测 + 读码 + 文档比对]

## 4. 重点专项核对

- 规格覆盖与单位变体: 2 封面 + 3 可编辑缓存上限对应 5 规格(比例, 最大值 GB/TB, 手动值 GB/TB) + 2 保留期单位 + 6 搜索 + 4 管理员单位 = 19. 页内 `type="number"` 模板点均映射到这些规格或只读镜像 `spBrowseMBEcho` / `spCapLimit`; 遮罩态 type=text 与 spBg range 未纳入. [读码 + 实测 DOM 属性]

- 模板同源抽查: browse `请填 1~100 的整数(MB), 已恢复原值`; video `请填 0~3600 的整数(秒), 已恢复原值`; capFixedTB `请填 0.001~1024 的数字(TB), 已恢复原值`; keepDay `请填 1~3600 的整数(日), 已恢复原值`; evTimeoutMs `请填 1~60 的数字(秒), 已恢复原值`; admIdleHour `请填 0.02~12 的数字(小时), 已恢复原值`. 全部由 spNumCheck 输出且与原逐字核对断言一致; 无旧 `月`/`日` 前置空格文案或 `请填一个数字` 残留. [实测 + 读码]

- 搜索提交路径: `spSrLimFlush` 只接受已校验的单项 `next`, 不会重新读 DOM; `sr-save` 只有 `spSrCfgFromDom` 返回对象才发 POST. 因此非法失焦单框不会提交; 整批任一非法不会把其余合法框发出的路径漏掉. [读码 + 实测整批零 POST]

- 搜索六项 data-sk 穷举: grep 结果仅六个数值字段使用 data-sk, 与 SP_NUM_SPECS 六个同名键一一对应, 不存在未知键导致 spec undefined. [读码]

- 管理员还原顺序: 源码先 `spRenderAdmin()` 再 toast; `spUnitMinutes(0.02,'hour')=1`, 合法非零输入不会落入 `if(!minutes)` 静默返回; 非法分支没有调用 spPermAsk. numcheck 真实 DOM 核对确认窗隐藏且 admin.json mtime 不变. [实测 + 读码]

- 缓存三框接入保持: 原 capcheck 文件零改动且 123/0; `spCapPanel` 渲染属性, `spOnCache` 单位切换属性均从同一 spec 取; `spAutoFlush`/`spCapFlush` 成功回写与失败提示沿用; 服务端 normalizeThumbCfg 等未改. [实测 + 读码]

- 受保护文件/真实配置: `server.js` 748249 bytes, `public/app.css` 402596 bytes, 前后 mtime 与 SHA-256 不变; config 三份关键 JSON 前后 mtime 与 SHA-256 不变; 所有执行套件均指向临时端口与临时数据目录或隔离实例. [实测]

## 5. 结案必须补齐事项与非阻断建议

1. 必须补齐文档一致性 (非产品阻断): 在完成隔离全量和最终文档复核后, 向 `docs/work/T-20261218-01/plan.md` 补实际第八节实施/验收记录(包括最终全量实际结果, 而非预先写通过), 更正 `report.md` 第 20/34 行的"已追加实施记录"和补全第 55/56 行当前结果, 同步 status.md 与 manager-close; 改动后复跑 `node test/runall.mjs --only=doc`, `node test/bomlint.mjs` 并确认行尾. [实测磁盘状态]

2. 必须执行结案全量: 按 status.md 与 brief.md 运行 `node test/runall.mjs --iso --timeout=600000`, 记录实际 SUMMARY 并处理任何红项. 本验收者未执行该项, 不对全量结果作通过断言; 当前可断言的是本 verdict 第 2 节列出的独立套件全部通过. [文档 + 实测独立部分]

3. 非阻断残留, 已由报告登记: 搜索单项失焦保存为异步请求, 在保存请求在飞期间连续输入的交错未新增专项覆盖; 原单飞/回包回写结构未改. 建议后续若补强, 可加慢网络/乱序回包浏览器用例. [读码]

4. 非阻断边界观察: `spNumCheck` 按 brief 固定的 `Number()` 语义处理原始串, 独立 vm 探针显示对纯函数传入 `0x10` 会得 16, `1e3` 在范围内会按 1000 接受, `+1` 接受; 正常 type=number 用户输入不会产生十六进制串, 属规格选择而非本次缺陷. 小数档不拒绝非 step 值(1.3s, 0.025h)与 TB 下限显示 0.001/精确输入 0.0009765625 均已在 brief 与 D-20261218-01 明确接受. [实测纯函数 + 读码]

5. 非阻断测试卫生: `numcheck.mjs` finally 杀 Chrome/服务进程但未删除自身 `%TEMP%\ls-num-*` 数据目录, 截图目录按文件头说明保留; 未触碰仓库或真实 config. 可在后续统一测试临时目录清理. [读码]

## 6. 最终结论

实现侧与独立可执行验收范围内未发现阻断缺陷, 确认 `[PASS] 接受` 产品实现, 新增/同步测试与当前契约改动. 结案前仍须完成第 5 节第 1, 2 项: 补计划第八节并更正报告陈述, 实跑隔离全量, 更新 status/manager-close 后再宣布整个任务最终结案. 若最终全量或文档复核发现新红项, 应按新证据重新处置, 不得用本 verdict 覆盖失败事实.
