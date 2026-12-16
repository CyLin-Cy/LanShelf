# T-20261216-30 员工报告

任务编号: T-20261216-30

## 改动 ([实测])

| 文件 | 改前 | 改后 | 说明 |
| --- | --- | --- | --- |
| `public/index.html` | 1309856 `065A57D6...6B93` | 1309855 `D553C08D368157C0ED25DE145DD7EE9CAE83DA06B6752BF397C7456C21668E02` | 仅两处注释内间隔号改为加号/去掉 (11922-12402 注释块); CRLF 21612 不变; 界面字符串未动 |
| `test/setcheck.mjs` | 487904 `A3D5F7EF...F8AA` | 489290 `816BCF053AFE9986437A0DFEAF52F4460B5BE5DD7890D9C89ED5A233BCF24E63` | 1) 注释 4368 间隔号改 `-`; 2) 审计时间: 有 `LANSHELF_LOG_DIR` 时读该目录下 `admin-audit.log`, 否则 `工作目录/logs`; 3) 添加浮层 joined 夹具: 量前在客户端 `SP.cfg.folders` 临时补一个可见盘符根并 `spAddRender()`, 量完恢复原数组并 `spRenderFolders()`; 不写服务端. CRLF 7369 |
| `test/measure-q1.mjs` | 10973 `52FCD2DE...` | 11084 `95CD96754858A71FCBB9087CA6E89C6F2E85BB8276793722457E65097C46F161` | 仅头注释: 用法示例盘符改占位 `X:\`, 产物注明是运行时生成的 `test/measure-q1-result.json` (不入库, 当前不存在); LF 保持 |
| `test/runall.mjs` | 48167 `1964F360...` | 48213 `F9328AF63A8F0721D3B6199FDFCD71D91ADD64F7AA4C5A8E05DF3C3722C57C87` | commentlint `baseline: 32` -> `0`, note 注明 |
| `server.js` | 746733 `92B5F8D5...107AE` | 747440 `6FFBDAAD9680EE525C72840DF687A844BDA9192CBB3D3CCF6634119B610F36D4` | 仅 APP_VERSION `1.10.1` -> `1.11.0` 与 5 行 1.11.0 版本注释 (注释避免旧名/`play/background` 字面, 否则 syncaliascheck / dpcheck 的负向断言会红); 逻辑零改动 |
| `package.json` | 828 `8501072F...` | 828 `E85A2D96E88840B437E6A4F706B35403EAD243B5C8F5EC6F28E7EB1FA975008C` | version `1.11.0` |
| `CHANGELOG.md` | 8448 `5C80D665...` | 9801 `9DFF62A268477511DD252BDADC193D8D56CDDFD6F5C380BC4945AFC1FBAF463E` | 新增 `## 1.11.0 (2026-12-16)` 一节 (整改收口摘要), 原 `未发版` 节保留 |
| `docs/decisions/D-20261216-05-plan-closure.md` | 11299 `02F3721A...` | 11872 `865D4871...ADE97` | 版本/HEAD 行改为 "收口时 1.10.1; 随后提交 542f8e3 / 3188d06 / 7f2fcdc, T-30 发版 1.11.0"; 残余事项 3 注记 commentlint 已清零; 第 2 节前补 T-30 记录 |
| `docs/current/ARCHITECTURE.md` | 31272 `3645D4BA...` | 31906 `29C8830D...F77` | 第 7 节新增 T-30 记录 1 行 |

回滚快照 `backup/rollback-T-20261216-30/`: 7 个文件改前内容 (取自 git HEAD 7f2fcdc) + MANIFEST (config 8 项).

## 验证 ([实测])

- `commentlint`: 违规 **0 处**, exit 0 (扫描 116 文件, 注释 856215 字符).
- `runall --only=doc`: **6/6**, commentlint 显示 `违规 0 处 (基线 0)`.
- `versionlint`: `1.11.0 (两处定义一致)`; `changeloglint`: 4 项通过 0 违规; `fwlint`: 478 文件零全角.
- `setcheck` 隔离复跑 (`%TEMP%\t30\run\*`: data/cache/logs/LOCALAPPDATA/TEMP/TMP 全临时, PORT 8799, PID 276, 探活 200): **658 通过 / 0 失败**, exit 0. 临时 logs 目录有 admin-audit.log 123 字节 (证明审计时间断言读的是隔离日志); 临时实例已停, 8799 无监听.
- 静态回归: sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, dpcheck 109/0, taskregistry 76/0, partlint 3/0, tierlint 108/0, themelint 10.
- 运行时: selftest 284/0, synclive 120/0, logpoll 24/0, gracetailcheck 33/0, docacheck 36/0, gzipcheck 34/0, statscheck 30/0, exccheck 24/0, shutdowncheck 46/0, trayhealthcheck 69/0; `node --check server.js` 0.
- 真实 PID 10724/16420 存活启动时间未变; 真实 logs 未变 (admin-audit 18212 `C6E29767...AA41C`, diag 175501, err 0, tray 131897, out 185656); config 8/8; 临时脚本只在 `%TEMP%\t30\`.

## 过程注记

- 首次给 server.js 加 1.11.0 版本注释时写了 `SP.sync` 与 `play/background` 字面, 触发 `syncaliascheck` 2 条与 `dpcheck` 结构-18 1 条红线 (它们扫 server.js 源码找旧名/旧路由); 已改写注释措辞 (不出现旧名与旧路由字面), 三条均恢复通过. 版本号本身不受影响.
