# T-20261229-06 报告

任务编号: T-20261229-06

状态: review

负责人: lead (原子代理 t06-roots 因上游 QUOTA/502 中断, 留下 test/rootsconcurrency.mjs 后由 lead 接管完成)

## 实现摘要

- `src/routes/roots.js` 在 POST 入口读取 `baseRoots` / `baseOv` 作为本次请求基线, 计算相对基线的字段级 diff: 增根, 删根, 每根 `name` / `users` / `hidden` 字段变化, 根顺序变化, 显式覆盖表的增改删.
- `updateRootsCfg` 的 mutator 锁内把 diff 合并到最新草稿:
  - 字段写入前比较锁内当前值: 等于入口旧值才写入; 已等于目标值则幂等跳过; 已被别的请求改成不同值则抛 409 `共享文件夹清单正在被并发修改, 请重试`.
  - 删除根时若该根已被并发修改则 409; 已被并发删除则幂等跳过; 删除时清理该根名下的覆盖项.
  - 新增根若同路径已存在且内容不同则 409; 同名冲突 409.
  - 顺序变化只调整本请求基线内仍存在的根, 并发新增的根排在后面; 基线相对顺序被并发重排时 409.
  - 显式 overrides 按键合并: 覆盖键的第一段按根路径映射到锁内最新根名 (改名并发时 `share/a` 映射为 `renamed/a`); 同键值冲突 409.
  - 未提交 overrides 时沿用原迁移规则: 根改名迁移覆盖键, 根删除丢弃覆盖键, 并保留并发请求新增的覆盖项.
  - 最终所有覆盖键必须在最终根清单之下, 否则抛 400 原文案.
- 响应改为回显 `upd.next` 的合并后最终状态; `beforeCover` / `afterCover` 取 `upd.before` / `upd.next`, 仅覆盖范围实际变化时调度重建.
- 单请求行为, 响应字段集合, 400/500 错误语义保持不变.

## 修改文件

- `src/routes/roots.js`
- `test/rootsconcurrency.mjs` (新增, 由中断代理留下)
- `test/q06routes.mjs` (4e 节 roots 路由契约断言更新为锁内合并模型)
- `test/runall.mjs` (登记 rootsconcurrency)
- `docs/work/T-20261229-06/report.md`, `status.md`

## 测试结果

- 修复前 `node test/rootsconcurrency.mjs`: 25 通过 / 14 失败, 退出码 1 [实测].
- 修复后 `node test/rootsconcurrency.mjs`: 39 通过 / 0 失败, 退出码 0 [实测].
- `node test/q03atomiccfg.mjs`: 退出码 0 [实测].
- `node test/q06routes.mjs`: 991 通过 / 0 失败, 退出码 0 [实测].
- `node test/configstore.mjs`: 退出码 0 [实测].
- `node test/p0fix.mjs`: 退出码 0 [实测].

## 残余风险

- 同字段并发冲突返回 409 后, 前端当前只显示错误提示; 用户重新提交 (新请求重新取基线) 可成功, 无需重启或手工改文件.
- 根身份按规范化路径匹配; 同一请求同时改路径视为删除旧根加新增根, 与既有语义一致.
- 显式覆盖键在入口按 wantRoots 预校验, 在锁内按最终根清单再校验; 并发删根时显式覆盖请求可能得到 400 而不是 409.
- 根顺序并发重排可能返回 409; 单一顺序修改正常生效.

## 后续

- 独立验收并填写 verdict.md.
- 隔离全量回归由 lead 在集成阶段统一执行.
