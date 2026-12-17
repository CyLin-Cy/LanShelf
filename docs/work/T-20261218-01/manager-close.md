# T-20261218-01 结案记录

结论: `[PASS] 接受` 并完成收尾. 甲方授权范围已执行完毕.

任务编号: T-20261218-01

计划: [plan.md](plan.md) 已归档生效, 第八节记录实施与验收事实.

结论文件: [verdict.md](verdict.md), 独立验收者 `verifier-num` 于 2026-12-18 01:16 +08:00 出具 `[PASS] 接受`.

## 1. 交付摘要

- 产品: `public/sp-util.js` 增加 19 项规格与纯校验/属性函数; `public/index.html` 五分区 17 个可编辑数值框接入统一校验, 恢复与 toast, 搜索整批拒绝, 管理员不进确认窗, browse Echo 同步, 缓存上限沿用前置口径.
- 测试: 新增 `test/numcheck.mjs` 真实 Chrome 回归 75 条; `test/sputilcheck.mjs` 扩至 301 条; `test/setcheck.mjs` 同步新口径 658/0; `test/admui.mjs` 188/0; `test/capcheck.mjs` 原文件不改且 123/0; `test/runall.mjs`, `test/README.md`, `test/syncaliascheck.mjs` 同步.
- 契约与决策: `docs/current/ARCHITECTURE.md` 第 7 节更新; 新增 `docs/decisions/D-20261218-01-numeric-input-validation.md`.
- 任务事实: `brief.md`, `status.md`, `report.md`, `verdict.md`, `plan.md`, `manager-close.md` 均在任务目录. 桌面原计划副本已删除.
- 未改: `server.js`, `src/*`, `public/app.css`, `public/parts.json`, `config/*`. 无接口变更, 无数据迁移, 无发版.

## 2. 验收闭环

1. 甲方于 2026-12-18 将计划全权交 admin-gate; 已自行确定小数档不校验步进, 规格放纯函数文件, 参数经临时隔离环境实跑; 无需增员, 仅启用独立验收者 verifier-num.
2. 独立验收者只读核对源码, diff, 配置快照并独立实跑: sputilcheck 301/0, numcheck 75/0, capcheck 123/0, 隔离 setcheck 658/0, admui 188/0, 静态结构 6/6, bomlint 无 BOM, doc 6/6; 与产品 owner 证据一致.
3. 产品实现无阻断缺陷. verifier 第 5 节提出的两项结案必须项已补齐: 计划第八节已写, report 对账已校正, 隔离全量已实跑通过.
4. 验收后仅对新加入的 `test/numcheck.mjs` 做测试稳定化 (保留期快照只比较 auto 段; 合法保存轮询 API 而非目标磁盘文件, 并对 Windows 临时 EPERM 重试; 保留落盘断言), 未改动产品代码或既有套件断言. 最终全量已运行该最终版本.

## 3. 最终验证 `[实测]`

- 定向隔离回归 `node test/runall.mjs --iso --only=sputilcheck,capcheck,admui,setcheck,numcheck --timeout=600000`: 5/5, 4m49s, exit 0 (setcheck 658/0, capcheck 123/0, numcheck 75/0, admui 188/0, sputilcheck 301/0).
- 最终全量 `OPORT=8951 APORT=8952 node test/runall.mjs --iso --timeout=600000`: `SUMMARY 56/56 通过, 总耗时 17m03s`, exit 0; 最终 numcheck 75/0, setovroot 123/0, admcheck 66/0, 临时隔离目录自动删除. `p1check` 因未提供 `LS_PASS` 按其设计 skip, 其余默认套件全部通过.
- 静态结构 6/6: tierlint108, partlint counts 72/325/261, sputilcheck301, syncwiringcheck40, syncgatecheck31, syncaliascheck58.
- 字节与只读: `public/index.html` CRLF 21729 / 裸 LF 0, `public/sp-util.js` LF, 顶层 function 658; `git -c core.whitespace=cr-at-eol diff --check` exit 0; 真实 `config/thumbs.json` mtime 2026-12-17 13:13:03, `search.json` 13:09:27, `admin.json` 15:50:23, 任务开始前已存在且收尾时未变.
- 文档终检: manager-close 落盘后复跑 `node test/runall.mjs --only=doc` 得 SUMMARY 6/6, fwlint 513 文件零全角; `node test/bomlint.mjs` 501 文件无 BOM. 本轮新增文档均为 UTF-8 无 BOM, ASCII 标点.

## 4. 首次全量失败的证据与归因

- 首次 `--iso` 为 53/56, 16m48s: numcheck 74/1, setovroot 0/1, admcheck 0/1.
- numcheck 的 1 条: `spVideoSec` 保存 3600 时临时 `thumbs.json` rename EPERM; 产品按原逻辑提示写盘失败, 其余 74 条含恢复值/toast/不写盘全过. 测试改为不反复读磁盘目标, 对合法提交做有限重试并检查最终文件, 连续单跑与最终全量通过; 未隐藏产品写盘错误处理, 未改服务端.
- setovroot 与 admcheck 均表现为自起服务 15~20 秒内未监听. 独立检查端口发现无关进程 4920 在 IPv6 `[::]:8893` Bound 且与外部443建连, 与两支默认端口8893相同. 使用套件自带 `OPORT`/`APORT` 改到确认空闲的8951/8952后两套分别 123/0 与 66/0; 源码与产品无关.

## 5. 残余事项与提交状态

- 非阻断: 小数档不按 step 拒绝, 存储换算取整导致重画显示近似 (0.025h -> 2 分钟 -> 0.03h); 手动 TB 下限原生精确 0.0009765625 与提示0.001 的既有人读近似; 搜索保存在飞交错未新增专项慢网测试. 已由决策, 报告与 verdict 登记.
- 非阻断: `test/numcheck.mjs` 运行后保留 `%TEMP%\ls-num-*` 数据目录便于排障, 与仓库和真实配置隔离. 未改历史任务包, 未清其他任务临时产物.
- 提交状态: 甲方于 2026-12-18 03:05 明确要求提交与迁移入库归档. 实施提交 `7943aaf` 已落盘本地 main (11 文件, 含产品, 测试, ARCHITECTURE 与决策记录); 归档提交 `db7e9e3` 已落盘 (6 文件, 含计划全文与任务包). 本补记提交记录两哈希并确认工作区干净, 完整哈希以 git log 为准. 仓库无 remote, 未执行 push.

最后更新: 2026-12-18 03:06 +08:00
