# LanShelf 待办与收口后残余清单

状态: current (工作清单, 不是契约; 完成一项后在对应任务包里留证据)

最后核对: 2026-12-17

写入原因: 用户 2026-12-16 要求把收口后剩下的任务记在本地, 供压缩上下文后恢复. 写入后本文件经提交入库.

## 0. 当前基线 (写入时, [实测])

- 仓库: `E:\LanShelf`, 分支 `main`, HEAD `9fc0ae6ed0bc99695dca3deb70902fc2795a8af6`, 工作区干净, 无 remote (未 push).
- 版本: `1.11.0` (`server.js` APP_VERSION 与 `package.json` version 一致).
- 计划状态: `LanShelf 分阶段整改计划` 已收口; `docs/work/` 30 个任务目录全部 passed (T-20261215-01..02, T-20261216-01..28), 另有收口后任务 T-20261216-29 (setcheck 两条静态断言), T-20261216-30 (commentlint 清零 + 夹具隔离 + 发版 1.11.0), T-20261216-31 (runall --iso 隔离全量模式), 共 33 个任务包.
- 本地提交 (自 31a868a 起): 542f8e3 代码, 3188d06 文档, 7f2fcdc T-29, c92367d T-30, af93170 T-30 状态, a1ff4c3 T-31, 8cabb7f T-31 补记.
- 全量: `node test/runall.mjs --iso --timeout=600000` -> 55/55 通过 (15m50s, exit 0, 2026-12-16 21:06 起; 日志 `%TEMP%\lanshelf-check\check-2026-12-16T13-06-17.log`).
- 真实服务: PID 10724 (server.js, 8787) 与 16420 (宿主 service-host.mjs) 存活, 启动时间 2026/12/15 10:08:33 / 02:07:06; 真实 `logs/admin-audit.log` 18212 字节 SHA `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `config/` 8/8 未动; 不要杀或重启真实服务, 不要写真实 config/logs.
- `commentlint` 违规 0 处 (runall baseline 0); `setcheck` 隔离复跑 658/0.

## 1. 待办 (按建议优先顺序)

### B-1 `--iso` 的 npm 包装与默认回退 (用户上一轮点名可继续做)

- 1a. `package.json` 加脚本 `"check:iso": "node test/runall.mjs --iso"`. 低风险, 一行 scripts.
- 1b. 可选: 默认 `npm test` / `runall` 在 8787 被占用时自动切隔离模式. 需先决定语义: 现默认 `BASE=http://127.0.0.1:8787/` 只对有真实实例的 base:true 套件做存活检查, 不会自动启动实例; 自动切 `--iso` 会改变默认行为且可能掩盖真实实例问题. 做之前写清选择与回退方式, 建议保留默认不改, 只加显式 `check:iso`; 若要做自动切换, 用 `--auto-iso` 之类的显式开关而不是隐式改变默认.

### B-2 12 条 groupOnly 套件在 --iso 下整组跑一遍

- 清单 (SUITES 标 `groupOnly: true`, 不在默认 55 条): dpcheck, p0fix, p0-gate (文件 p0-gate.mjs), p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle, sethash, setwrite, trayhealthcheck.
- 状态: 本会话早前均已单独/按组跑过并通过 (dpcheck 109/0, p0fix 75/0, p0-gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0, cachepolicy 103/0, taskregistry 76/0, serverlifecycle 61/0, trayhealthcheck 69/0; sethash / setwrite 早前记录为转正时通过), 但**没有用 `--iso --only=...` 把 12 条一次性跑过**.
- 要做: 跑 `node test/runall.mjs --iso --only=dpcheck,p0fix,p0-gate,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle,sethash,setwrite,trayhealthcheck --timeout=...`, 核对: sethash 用 BASE 指向隔离实例 8790 是否可达 (它只跑到 #set 设置页); setwrite 自起临时实例 (8893 还是自选) 是否与预检冲突; p0fix / p0-gate / p1lock 自起服务与临时目录, 是否受 `--iso` 继承的 `LOCALAPPDATA` 影响 (runall 在 ISO 时给子进程设了 LOCALAPPDATA=isoLocal, 自起套件一般自己覆盖). 如有失败, 记录原因并决定是否改 runall 或套件夹具.

### B-3 临时目录清理策略

- `--iso` 在 `%TEMP%\lanshelf-iso-*` 留下的目录未自动删除 (数据/缓存/日志/localappdata/e2e/browse). 当前保留供排查.
- 可选: 加 `--iso-keep` (默认结束时删) 或维持现状并在 test/README 写明手工清理. 若改默认删, 失败时保留 (照 p1lock 的 `LSP1_KEEP=1` 风格) 便于排查. 需决定.

### B-4 p1check 完整链路

- `p1check` 需要设备 Chrome CDP (默认 9223, `P1_CDP`) 与 `LS_USER`/`LS_PASS` 环境变量; 隔离 `--iso` 下无 `LS_PASS` 按设计跳过 (默认全量中显示 完成).
- 不阻断; 要跑全链路需另备设备/模拟器与凭据 (凭据只能放环境变量, 不入库). 本轮未做.

### B-5 其它已知遗留 (非紧急, 可选项)

- 历史文档里 "commentlint 5 处 / 基线 32" 的旧记录保留原样 (属历史快照); D-05 残余事项与 ARCHITECTURE 第 7 节已注记清零/发版.
- `transcodecheck` 等未注册进 SUITES 的取证/工具脚本 (约 36 个 on-disk, 含 faultinject, logstreamcheck, sbdevice14, tmodel-phone, vresize 等) 按设计不进默认全量, 需要时单跑.
- 仓库无 remote; 若将来加 remote 或公开仓库, 已复查 tracked 文本无调试账号/口令 (`Beta_Root`/`Beta_NoRoot` 0 处; `12345678` 命中均为十六进制串/字符表/二进制), 无需清理凭据字样. 之前对话里的 "历史文档含调试凭据" 是误报, 已作废.
- 发版节奏: 当前 1.11.0; 后续有行为变更再决定是否 1.12.0 并同步 CHANGELOG / versionlint.
- 桌面计划副本 `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md` 只在头部加收口指引与提交哈希 (正文未动, 当前 9363 字节, SHA `E86BB364B28022DD05897141E86C794092DF324BF1DA1F6CFCCBDC388DFE6F78`), 在仓库之外, 不是仓库事实源.

## 2. 本轮明确未做 (与用户确认过不阻断的)

- 未设置 git remote, 未 push.
- 未给 `--iso` 加 npm 脚本, 未改默认 `npm test` 行为.
- 未在 `--iso` 下整组跑 12 条 groupOnly 套件.
- 未做临时目录自动清理.
- 未跑 p1check 完整链路.

## 3. 压缩后恢复入口

按序读:

1. `AGENTS.md`
2. `docs/current/README.md`
3. `docs/current/ARCHITECTURE.md` 第 10 节 (治理入口)
4. `docs/current/CONFLICTS.md` (C-01..C-22; open 0)
5. `docs/current/BACKLOG.md` (本文件)
6. `docs/decisions/D-20261216-05-plan-closure.md` (阶段与任务映射, 最终度量, 残余事项)
7. 最近任务包: `docs/work/T-20261216-31/{brief,report,manager-close}.md`, `docs/work/T-20261216-30/`, `docs/work/T-20261216-29/`
8. `git status` / `git log --oneline -8` / `git rev-parse HEAD`

然后从第 1 节 B-1 开始做即可.

## 4. 纪律提醒 (压缩后别丢)

- 用户 2026-12-17 授权: 模拟器与真机可直接用 (移动端人工/界面优先 Via, 桌面 Chrome); 项目配置, 数据, 日志, 缓存, 快照, 桌面副本可自行改删; 服务可停可重启; 用户资料目录可新建我们创建的文件, 原有文件只读. 旧约束 "不要碰真实 8787 / 不要杀 PID 10724/16420 / 不要写真实 config/logs" 已被该授权取代 (完整声明见 `AGENTS.md` 用户授权一节). 历史任务包里的旧记录保留原样作历史快照.
- 仍保留: 调试凭据只在全局 `~/.dsh/AGENTS.md`, 不写进仓库/脚本/文档; 测试脚本从环境变量读取.
- 新增代码/文档一律 ASCII 标点, 写完立即 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc`; doc 6/6 必须过.
- 改 `public/index.html` 后检查 CRLF 全量 / 裸 LF 0 / 无 BOM; 跑 `node test/sputilcheck.mjs`, `node test/syncaliascheck.mjs`, `node test/syncgatecheck.mjs`, `node test/syncwiringcheck.mjs`, `node test/dpcheck.mjs`, `node test/partlint.mjs`, 与浏览器相关套件.
- 任务包 / 报告 / 结论落盘 `docs/work/<TASK_ID>/`; 证据标 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 返工写 `verdict-r2.md` 不覆盖原件.
- 整组测试优先 `node test/runall.mjs --iso` (自起临时实例); 默认无参 runall 仍指向 8787, 若真实服务在跑会打真实实例, 混用前先确认.
- 临时脚本放 `%TEMP%\tNN\`; 提交只用显式路径 `git add -- <files>`, 不 `git add -A`.
