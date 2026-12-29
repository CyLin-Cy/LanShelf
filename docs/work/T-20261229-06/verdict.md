# T-20261229-06 验收结论

任务编号: T-20261229-06

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (执行者同为 lead, 以独立回归套件结果复核; 原执行代理因上游 QUOTA/502 中断未产出代码)

## 核对内容

- `src/routes/roots.js` 的 POST 改为锁内字段级合并: 入口只读基线快照, 计算相对基线的字段 diff; mutator 内对根字段 name/users/hidden, 增根, 删根, 顺序与覆盖表逐项合并.
- 同字段并发: 锁内当前值等于入口旧值才写入; 已等于目标值幂等跳过; 否则抛 409 `共享文件夹清单正在被并发修改, 请重试` (带 httpStatus, 由 sendCfgSaveError 输出 409).
- 删除根: 已被并发删除幂等跳过; 该根被并发改动则 409; 删除时清理其覆盖项.
- 覆盖表: 显式提交按键合并, 覆盖键首段按根路径映射到锁内最新根名; 未提交时保留迁移/丢弃规则并保留并发新增覆盖项; 最终覆盖键必须落在最终根清单之下.
- 响应回显 upd.next; beforeCover/afterCover 取 upd.before/upd.next, 仅在覆盖范围变化时调度重建.
- 单请求响应字段与错误语义不变.

## 实际运行结果

- `node test/rootsconcurrency.mjs`: 修复前 25/14, 修复后 39 通过 / 0 失败 [实测].
- `node test/q03atomiccfg.mjs`: 通过 [实测].
- `node test/q06routes.mjs`: 991 通过 / 0 失败 (后经 T-05 新增断言为 995/0) [实测].
- `node test/configstore.mjs`, `node test/p0fix.mjs`: 通过 [实测].
- `node test/runall.mjs --only=doc`: 6/6 [实测].

## 残余风险

- 测试中未对前端多标签页同时编辑 roots 的 UI 提示做真实浏览器端到端验证; 409 经 spFetch 抛错由现有 _err 提示路径显示, 用户重新提交可成功.
- 根顺序并发重排可能 409; 单一顺序修改正常.

## 结论

接受.
