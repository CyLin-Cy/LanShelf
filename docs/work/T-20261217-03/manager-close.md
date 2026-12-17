# T-20261217-03 结案记录

结论: [PASS]

负责人: lead (admin-gate, 管理者兼实施)

独立验收: verifier-cap, 结论 [PASS] 接受, 详见 `verdict.md`

提交: 实施提交 `a11ba8f`; 计划归档提交 `91a014a`; 归档补记另行本地提交; 本地 main, 仓库无 remote 未 push

## 1. 验收核对

| 项 | 证据 | 结果 |
| --- | --- | --- |
| 默认值与范围 | 新配置默认 `unlimited / 最大值 0 / 比例 10 / 手动 20`; `CAP_CEIL_MAX_GB=1048576`, `CAP_FIXED_MIN_GB=1`, `CAP_RATIO_MAX=99`; 旧存盘 auto/100/20/20 未迁移 | 达成 |
| 策略层 | `capCeil=0` 不截断且保留 8 GB 下限; `free=null` 返回 null; 日志按状态迁移节流; `cachepolicy` 119/0 | 达成 |
| 服务端 | `capFixed=0 -> 1 GB`; GET/POST 返回 `capFreeMissing`, POST 返回 `capFreeGB`; GET 由 `readCapState()` 单次 statfs 快照派生 | 达成 |
| 前端数值 | 三个可编辑框拒绝空串, 字母, GB 档小数, 越界和手动值 0; 非法值恢复当前显示且不写盘; 合法边界保存通过 | 达成 |
| 单位与精度 | 最大值与手动值独立 `[GB|TB]` 分段与 localStorage 键; 64 GB <-> 0.063 TB 往返不保存; TB 任意位小数按换算取整; 异常偏好回退 GB | 达成 |
| 公式与告警 | 五分支逐字断言通过; 51.64 GB 显示 52 GB 时 51.8 GB 仍判超限; statfs 缺失时 `不限` 文本态, `acc-warn` 与超限互斥 | 达成 |
| 布局与结构 | 四个数值框 79x32; 1280/560/420 宽自动与手动无横向溢出; 顶层函数仍 658; `index.html` CRLF 21743 | 达成 |
| 独立验收 | verifier-cap 独立复跑 `cachepolicy` 119/0, `capcheck` 123/0, 静态 7/7, lint 通过; 结论 `[PASS]` 接受 | 达成 |
| 定向隔离回归 | `--iso --only=cachepolicy,p0fix,p0gate,capcheck,trimplan,admit,setcheck`: SUMMARY 7/7, 4m16s, exit 0 | 达成 |
| 隔离全量 | `node test/runall.mjs --iso --timeout=600000`: SUMMARY 55/55, 16m34s, exit 0, 临时目录自动删除; groupOnly 由定向补足 | 达成 |
| 文档与配置 | ARCHITECTURE 更新, D-20261217-01 落盘; 真实 `config/thumbs.json` 保持 auto/100/20/20 未改写 | 达成 |

## 2. 说明与偏差

1. `test/cachepolicy.mjs` 收尾由 `process.exit()` 改为 `process.exitCode`, 避免 Windows 管道在已输出汇总后假挂起; 断言与失败码语义不变, 自然退出后 119/0.
2. 独立验收首跑 `capcheck` 与实现侧收尾并行, 旧有可用空间容差断言因真实 statfs 波动差 1.7 GB 报 1 条失败; 停止并发后重跑 123/0, 验收者判定为测试外部资源波动, 非产品缺陷.
3. `capcheck` 扩为四实例 (普通 / 环境变量锁定 / statfs 缺失 / 旧配置种子), 123 条断言; 新增 `syncaliascheck` 行数期望 21743; `p0fix` 默认回滚期望改为新默认.
4. 非阻断建议保留在 `verdict.md` 第 5 节: 并发测试容差, TB 限制分支舍入说明, TB 极小正数提示近似, 可选入参 undefined 防御, 交错场景补测. 产品代码未因非阻断意见再改动, 验收结论保持有效.
5. 甲方 2026-12-17 明确指示提交并迁移归档; 本任务实施与归档提交均为本地 main, 仓库无 remote, 不 push.

## 3. 最终工作区改动

- `src/cache-policy.js`
- `server.js`
- `public/index.html`
- `public/app.css`
- `test/cachepolicy.mjs`
- `test/capcheck.mjs`
- `test/p0fix.mjs`
- `test/syncaliascheck.mjs`
- `test/runall.mjs`
- `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/decisions/D-20261217-01-video-cache-cap-units.md`
- `docs/work/T-20261217-03/{plan,brief,status,report,verdict,manager-close}.md`

## 4. 计划文档迁移归档

- 甲方 2026-12-17 指示将桌面临时副本 `C:\Users\CyLin\Desktop\12.17\LanShelf-视频缓存上限整改计划-2026-12-17.md` 迁入仓库; 原副本 SHA-256 `86AC9B00A2B932B77DE43967215A1963E7900805F782F19BC8D4FC80655117FA`, 40627 字节. 全文归档为 `docs/work/T-20261217-03/plan.md`, 仅做 ASCII 标点归一, 更新关联计划说明与存档/实施状态, 末尾补第六节实施与验收记录; 计划口径未改. 原桌面副本已删除, 桌面仅保留未归档的 toast 统一计划. `[实测]`
- 归档后复核: `node test/runall.mjs --only=doc` 6/6 通过, `node test/bomlint.mjs` 无 BOM, `git -c core.whitespace=cr-at-eol diff --check` 通过. `[实测]`
- 提交哈希: 实施提交 `a11ba8f`; 计划归档提交 `91a014a`; 归档后文档补记另行本地提交. `[实测]`
