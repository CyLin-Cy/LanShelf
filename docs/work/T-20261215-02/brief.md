# T-20261215-02 任务包

状态: current

## 任务编号

T-20261215-02

## 目标

管理员已确认 T-20261215-01. 本任务核实并修复架构审阅报告列出的五项 P0 缺陷, 补齐可重复回归测试, 同步当前契约和冲突台账, 不扩大产品功能面.

## 背景摘要

架构审阅报告位于桌面 `LanShelf-架构审阅报告-2026-12-15.md`, 只作候选线索. 旧注释和旧报告不自动构成当前事实, 每项先读当前源码, 再以运行证据确认.

## 允许修改的文件

- `server.js`
- `test/p0fix.mjs` (新增回归)
- 既有测试中因被测函数签名或桩变化而必须同步的夹具
- `test/runall.mjs` (仅登记新回归和必要说明)
- `docs/current/`, `docs/decisions/`, `docs/work/T-20261215-02/`
- `CHANGELOG.md` 与 `docs/current/CONFLICTS.md` 的状态和验证证据

## 只读范围

- 产品前端 `public/`, 托盘 `tray.ps1`, `tools/`, `package.json`, 运行配置与日志.
- 未明确列入允许修改范围的历史资料.

## 明确排除

- 不提交或推送 git.
- 不修改真实配置 `config/` 或真实缓存来制造故障; 写入失败与缓存竞态夹具只使用临时数据目录.
- 不顺手处理 P1/P2 或台账内非 P0 项.

## 已知候选事实

- `[读码]` `planTrim` 只判断进程常量 `PLAY_CACHE_MAX`, 而 `effectiveCapLimit` 支持网页配置上限.
- `[读码]` `setThumbCfg`, `setThemeCfg`, `setSearchCfg` 先改内存再捕获写盘错误, 路由可能仍回 200.
- `[读码]` `dropUserSessions` 只清理 `adminSessions`; 内容会话只检查账号存在.
- `[读码]` 服务监听后 15 秒才执行 `sweepCacheTmps({ all: true })`.
- `[读码]` `cleanOldThumbs` 异步完成后用旧 `cfg` 快照整份写回, 且无单例互斥.
- 以上均需在修改前以当前文件或运行结果复核.

## 验收标准

1. 网页配置的缓存上限驱动准入与清理, 环境变量覆盖仍优先, 不限模式不清理.
2. 三处配置 setter 写盘成功后才提交内存; 写盘失败时 HTTP 路由回 500, 内存和磁盘保持旧值.
3. 改密码, 改角色, 删号后旧 `fb-sid` 立即失效; 正常登录会话继续有效.
4. 启动全量临时文件清理在服务接收请求前完成; 启动后新产生的有效 `.tmp` 不被迟到的全量清理删除.
5. 自动清理并发触发共享同一任务; 完成时只合并 `lastClean*` 统计, 不覆盖期间用户修改的其他配置.
6. 新回归在修复前能红, 修复后通过; 相关既有测试同步, 全量 doc 和针对性产品测试通过.

## 检查命令

```text
node test/fwlint.mjs
node test/runall.mjs --only=doc
node test/p0fix.mjs
node test/trimplan.mjs
node test/admit.mjs
node test/capcheck.mjs
node test/admcheck.mjs
node test/admsec.mjs
git diff --check
```

## 证据要求

- `[实测]` 记录命令和真实结果; `[读码]` 注明文件和符号.
- 故障注入只作用于临时目录; 不伪造通过.
- 任务状态, 报告与独立验收结论落盘到本任务目录.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 基线工作区含 T-20261215-01 的上下文治理文档与历史标记.
