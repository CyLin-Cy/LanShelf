# T-20261216-30 任务包

状态: current

## 任务编号

T-20261216-30

## 目标

收口后第一批收尾 (用户 2026-12-16 授权 lead 指挥): 清零 `commentlint` 5 处存量违规 (只改注释, 不改产品行为), 把 `setcheck` 的隔离夹具适配做全 (审计时间按 `LANSHELF_LOG_DIR` 读, 已加入行夹具只在客户端补种并复原), 并发版 `1.11.0` (`server.js` APP_VERSION 与 `package.json` version 同步, `CHANGELOG.md` 新节, `test/runall.mjs` commentlint baseline 32 -> 0).

## 允许修改的文件

- `public/index.html` (两处注释的间隔号改为加号/去掉, 不改代码与界面字符串)
- `test/setcheck.mjs` (注释 1 处间隔号; 审计时间读 `LANSHELF_LOG_DIR`; 添加浮层 joined 夹具客户端补种/复原)
- `test/measure-q1.mjs` (仅文件头注释: 命令示例本机盘符改占位 X:\, 产物路径注明是运行时产物)
- `test/runall.mjs` (commentlint baseline 32 -> 0 与 note)
- `server.js` (仅 APP_VERSION 1.10.1 -> 1.11.0 与 1.11.0 版本注释; 无逻辑改动)
- `package.json` (version 1.11.0)
- `CHANGELOG.md` (新增 1.11.0 节)
- `docs/decisions/D-20261216-05-plan-closure.md`, `docs/current/ARCHITECTURE.md` (T-30 记录)
- `docs/work/T-20261216-30/*`, `backup/rollback-T-20261216-30/*`

## 明确排除的事项

- 不改任何运行逻辑; 不删任何界面文案中的间隔号; 不改其它断言; 不写真实 config/logs; 不碰真实 PID 10724/16420.

## 验收标准

1. `commentlint` 违规 0 处 exit 0; `runall --only=doc` 6/6 (commentlint 基线 0 通过).
2. `versionlint` 1.11.0 两处一致; `changeloglint` 通过; `fwlint` 零全角.
3. `setcheck` 隔离 8799 复跑 **658 通过 / 0 失败** (改前 T-29 后 653/5).
4. 静态回归: sputilcheck 292/0, syncaliascheck 58/0, syncgatecheck 31/0, syncwiringcheck 40/0, dpcheck 109/0, taskregistry 76/0, partlint 3/0, tierlint 108/0, themelint 10; 运行时: selftest 284/0, synclive 120/0, logpoll 24/0, gracetailcheck 33/0, docacheck 36/0, gzipcheck 34/0, statscheck 30/0, exccheck 24/0, shutdowncheck 46/0, trayhealthcheck 69/0.
5. 隔离: 真实 admin-audit 18212 `C6E29767...AA41C`, config 8/8, PID 10724/16420 存活; 临时 8799 实例已停.
