# T-20261216-20 管理者结案

任务编号: T-20261216-20

结案时间: 2026-12-16 16:00 +08:00

结论: **passed** (独立验收 verifier-27 判定 PASS-WITH-NOTES, 无阻断项)

## 1 交付内容

按 `D-20261216-02` 第 5.2 节第 5 步 (删旧兼容), 完成同步总线脱离 `SP` 的最后一步并同步清理旧名:

1. `public/index.html`: 删除 `SP` 字面量内 `  sync: SyncBus,` 1 行; 注释 5 处旧名改写为 `SyncBus` 或现状描述; 顶层 `const SyncBus` 成为总线状态唯一容器; `SP` 自有键 23 -> 22; 保持 CRLF 21844 / 裸 LF 0 / 双 CR 0 / 无 BOM; 文件 1324770 字节 SHA-256 `2C76993057BB1DB8534615C0C461F7FF5A864C3E80316B7B83098762638FF868`.
2. `server.js`: 注释 1 处旧名改为 `SyncBus` (同长).
3. 6 个测试文件读数改为 `SyncBus.*`: `synclive` 14, `gracetailcheck` 13, `logpoll` 6, `setcheck` 27 处 + 5 处转义源码正则, `sbauditsrc` 3, `sbrealtime` 3; `runall` 注释 1 处; `test/README.md` 1 处.
4. 新建 `test/syncaliascheck.mjs` (58 条断言, 不启动服务/浏览器), 登记进 `test/runall.mjs` 的 `SUITES`.
5. 文档: `docs/current/ARCHITECTURE.md` 第 7 节当前描述更新 + T-20 记录; `D-20261216-02` 与 `D-20261216-03` 头部实施记录; `PROJECT-MAP.md` 由 `node tools/dev/gen-map.mjs` 重生成 (2 行变化: 行数统计与总线分区标题).
6. 回滚快照 `backup/rollback-T-20261216-20/`: 17 快照 + MANIFEST (含 config 8 文件哈希).

不新增或删除顶层函数; `analyze()` 仍 675 函数 / 8 轮 / 74-328-273; `public/parts.json` 与 `public/sp-util.js` 逐字节未变; 行为零变化.

## 2 独立验收结论 (verifier-27, [实测])

| 项 | 实测 | 判定 |
| --- | --- | --- |
| (a) 形态哈希 | index.html 1324770 字节 `2C769930...FF868`, CRLF 21844 / 裸 LF 0 / 双 CR 0 / 无 BOM; MANIFEST 17/17 快照自洽; config 8/8 一致; 从快照删 1 行 + 改 5 行注释后重建与当前逐字节一致 | 吻合 |
| (b) 改动面 | index.html `SP.sync` 0 / `sync: SyncBus` 0; 各文件替换计数与报告一致; setcheck 5 处 `SyncBus\.` 均为单反斜杠; 全仓 124 文件扫描旧名 0 命中; parts.json / sp-util.js / README.md 与快照一致 | 吻合 |
| (c) vm 行为结构 | SyncBus 14 键同名同序, 初值 JSON 与 T-19 基线逐字一致; SP 22 键, `hasOwnProperty(SP,'sync')=false`, `SP.sync=undefined`, `SP !== SyncBus`; 快照旧版 `SP.sync === SyncBus` 成立; 主脚本编译通过; 675/8 函数名集合无变化 | 吻合 |
| (d) 测试复跑 | syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, sputilcheck 180/0, partlint 3/0, tierlint 108/0, fwlint 零全角, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, synclive 120/0, gracetailcheck 33/0, logpoll 24/0, selftest 284/0, node --check 均 0 | 吻合 |
| (d) setcheck 对照 | 自行隔离复跑当前版 430/4; 用改前快照 server.js + index.html 在另一临时实例复跑同样 430/4 且 4 条失败逐字相同 -> 与本次改动无关 (既有夹具健壮性) | 吻合 |
| (e) 隔离 | HEAD `31a868ac` 无新 commit; 真实 logs/admin-audit.log 18212 字节 SHA `C6E29767...A41C` 未动; config 8/8; PID 10724/16420 存活; test-manual 无 T-20 残留; 临时服务与 Chrome 均已停 | 吻合 |

## 3 非阻断观察 (verifier-27 Notes, 已记录, 不阻断结案)

1. `setcheck` 夹具敏感 (既有测试局限): 在缺少目录层 / 已加入行的临时夹具上会出现失败, 与 T-20 改名无关; 如需要任意夹具全绿应另立任务加固.
2. `fwlint` 文件数: 报告记 426, 验收时 427 (report.md 已落盘被计数); 均为零全角.
3. `PROJECT-MAP.md` 行数基数: 旧存储值 21836 与本轮重生成 21845 的差异来自生成器对 `\n` 的既有口径 (含末尾空项), 重生成结果与生成器输出逐字节一致; 属存量口径漂移, 仅记录.
4. 文档历史行与 `docs/work/T-20261216-20/` 任务说明保留旧名字面; 代码 / 测试 / 当前描述行已清零; 后续若做全仓 grep 门禁应豁免 docs 历史段与 backup.

## 4 计划位置

- 第 4 阶段第 3 项 (同步总线脱离 DOM 与全局 SP), `D-20261216-02` 5.2 五步全部完成:
  - 第 1 步 SyncBus: T-20261216-14
  - 第 2 步 SyncDom: T-20261216-12
  - 方案 B 第一步 (93 处改名): T-20261216-15
  - 第 3 步 SyncWiring: T-20261216-18
  - 第 4 步 SyncGate: T-20261216-19
  - 第 5 步 删 SP.sync 别名 + 清注释: T-20261216-20 (本次)
- 第 4 阶段第 2 项: 批次 C 完成 (T-11); 批次 A 第 1/2 片完成 (T-16/T-17).
- 第 4 阶段第 1 项 (服务端模块边界 config/session/cache/task/lifecycle): T-03/04/05/07/08 完成.
- 第 4 阶段第 4 项 (托盘监督器抽离): T-09 完成.

## 5 未做与后续

- 未做: 批次 A 其余候选 (依赖全局常量的纯函数), 批次 D 其余项 (`parts.json` 旧生成口径, 旧兼容注释与死代码), `docs/current/CONFLICTS.md` open 项, 默认全量与浏览器其它组整组复跑.
- 未执行 git 提交或推送; 未改真实配置或日志; 未动运行中服务.
- 建议下一任务: 对批次 A 其余候选做选型评估 (依赖单一全局常量的 `audioCodecText` / `subCodecName` / `spUsersBrief` 等), 或先处理 CONFLICTS 中低风险文档漂移项; 由下一轮决定.
