# T-20261216-13 管理者结案

结案时间: 2026-12-16 09:34 +08:00

结案角色: 本仓库管理员(管理者)

依据: 独立验收者 verifier-19 的 `verdict.md` 结论 `PASS`, 0 阻断, 3 条非阻断建议.

## 结案结论

- T-20261216-13 结案. 交付物是评估文档 `docs/decisions/D-20261216-03-sync-bus-extraction.md`: 对批次 B 第 1 步 (迁 `SP.sync` 14 子字段到独立对象) 给出 3 个方案与推荐. 未改任何产品代码 (index.html SHA 仍 `7B438A76...80DBE`, 1351982 字节).
- 事实基线 (verifier-19 自算一致): `SP.sync` token 93 次, 26 个归属 (25 个 `spSync*` + `spLoadJobs` 3 次为唯一非 spSync 归属), 14 子字段 w=30 / r=62 + 1 次裸读; `SP` 字面量 8787-8864, `sync` 块 8848-8863, 8847 注释 "字段与第 5 节冻结清单同名".
- 方案: A (顶层 `const SyncBus` + `SP` 字面量里 `sync: SyncBus` 引用别名; 93 处 `SP.sync.*` 与测试零改; 约 35 行局部 diff) / B (93 处直接改名 `SyncBus`, 同时要改 synclive 等 10+ 处 EV 断言) / C (工厂注入 `createSyncBus(deps)`, 33 个函数签名与 gate 全改). **推荐 A**; verifier-19 在临时副本上模拟 A 改写后 `vm.Script` 通过, `SP.sync === SyncBus` 为真, 14 键默认值不变, 711 个顶层函数名不变, 未发现遗漏硬约束.

## 建议 (非阻断, 记录在案)

1. 测试依赖清单漏列 logpoll / sbauditsrc / sbrealtime / setcheck 及 setcheck 源码级正则 - 实现任务 (T-14) 执行时要一并 grep `SP.sync` 在 test/ 下的全部出现.
2. 方案 A 的验证方法可改为可操作的求值断言 (verifier-19 已用临时副本证过) - T-14 直接采用.
3. report 的 380 文件数 (时点值) 与 "spSyncKick 8 处调用" 措辞可微调 - 时点值以当次输出为准.

## 对计划的影响

- 第 4 阶段第 3 项现状: 5.2 第 2 步 (DOM 适配器) 已做 (T-12); 第 1 步 (迁子字段) 只有方案 (T-13), 未实施; 第 3/4/5 步未做. 第 2 项 批次 C 已做 (T-11), 批次 A/D 未做.

## 下一任务决定

管理者决定: 立 `T-20261216-14` 实施 方案 A (按 D-20261216-03 第 5 节清单):
- 在 `const SP = {` 之前插入 `const SyncBus = { ...14 子字段原默认值... };`, 把 `SP` 字面量内 `sync: { ... },` 替换为 `sync: SyncBus,`; 注释 8846-8847 的 "冻结清单" 说明挪到 SyncBus 上方并注明来源.
- 只改这一块; 93 处 `SP.sync.*` 不动, 测试不动. 预期净 diff ~ -16/+20 行.
- 验证: vm.Script 语法; `tools/dev/parts.mjs` tokenize/analyze (711 不变); 临时副本上 `SP.sync === SyncBus`; `partlint`, `fwlint`, `commentlint`, `runall --only=doc`, `themelint`, `versionlint`, `docacheck`, `synclive` (120/0). 回滚: `backup/rollback-T-20261216-14/public__index.html`.
- 若 `SP` 之前插入 `const SyncBus` 与 `SP` 之间隔着其他依赖 `SP` 的顶层代码导致 TDZ 风险, 就把 SyncBus 放在紧邻 SP 上一行 (只隔着注释). 这是计划内最后一项实现.

## 未做

- 未提交; 方案 B/C, 批次 A/D 未做.
