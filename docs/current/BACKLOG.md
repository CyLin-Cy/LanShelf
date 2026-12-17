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

状态 (2026-12-17): B-1, B-2, B-3, B-4 已全部完成, 实测证据见 `docs/work/T-20261217-01/report.md`. B-5 为可选项保留.

### B-1 `--iso` 的 npm 包装与默认回退 (已完成)

- 1a. `package.json` 已加 `"check:iso": "node test/runall.mjs --iso"`; 实测 `npm run check:iso -- --only=doc --iso-port=8792` 6/6 通过 (4.2s).
- 1b. 决定不做隐式自动切换: 默认 `npm test` / `runall` 语义不变, 仍指向 8787. 理由见上一版: 隐式切换会掩盖真实实例问题.

### B-2 12 条 groupOnly 套件在 --iso 下整组跑一遍 (已完成)

- 清单 (SUITES 标 `groupOnly: true`, 不在默认 55 条): dpcheck, p0fix, p0gate (文件 p0-gate.mjs), p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle, sethash, setwrite, trayhealthcheck.
- 实测命令: `node test/runall.mjs --iso --only=dpcheck,sethash,setwrite,p0fix,p0gate,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle,trayhealthcheck --timeout=600000` -> SUMMARY 12/12 通过 (2m21s, exit 0, 日志 `check-2026-12-16T17-10-50.log`). 注意 `--only` 要写 SUITES 的 id `p0gate`, 写文件名 `p0-gate` 会被判为不认识的套件并退出 1 (第一次试跑即因此失败).
- 各套件结果: dpcheck 完成 (exit 0), sethash 9/0, setwrite 50/0, p0fix 75/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0, cachepolicy 103/0, taskregistry 76/0, serverlifecycle 61/0, trayhealthcheck 69/0. sethash 经 BASE 指向隔离 8790 可达; setwrite 与 p0fix/p0gate/p1lock 自起实例未受继承环境变量影响.

### B-3 临时目录清理策略 (已完成)

- 实现: `test/runall.mjs` 新增 `--iso-keep`; 成功结束默认删除本次 `%TEMP%\lanshelf-iso-*` 目录 (先停临时实例并等退出, 再 rmSync 重试); 失败时保留现场; `--iso-keep` 强制保留. `test/README.md` 已写明.
- 实测: `npm run check:iso -- --only=doc --iso-port=8792` -> 输出 `临时目录已删除  ...\lanshelf-iso-hguR9O`; 加 `--iso-keep` -> `临时目录保留  ...\lanshelf-iso-S2IheJ (--iso-keep)`; `--timeout=1` 令套件全失败 -> `临时目录保留  ...\lanshelf-iso-h8FUHF (失败保留, 便于排查)`, exit 1. 旧遗留的 6 个 `lanshelf-iso-*` 目录已清理.

### B-4 p1check 完整链路 (已完成)

- 脚本改造: `test/p1check.mjs` 的日志路径改为 `P1_LOG_DIR` 覆盖 (默认仍是 `E:/LanShelf/logs`), `runall --iso` 给 p1check 设 `P1_LOG_DIR=isoLogs`; 8s 阶段改为 17s 并断言 `polls >= 1` (2026-12-13 方案 D 后 stream 域 15s 兜底周期, 8s 内可能只有 1 次; 旧断言 `>= 3` 是 1.5s 周期时代的形状, 实测卡在 got=1).
- 实测 (模拟器 emulator-5554, Chrome 经 `adb forward tcp:9223 localabstract:chrome_devtools_remote`, 隔离实例 8790 用复制的 config 起在 `%TEMP%\t32\p1iso`, 经 LAN IP `http://192.168.0.150:8790/` 访问, 凭据来自全局 `~/.dsh/AGENTS.md` 经环境变量传入): **35 通过 / 0 失败**, exit 0, 证据 `%TEMP%\lanshelf-check\p1check-output-2026-12-16T17-17-33-977Z.json`. 覆盖: 远程落地登录页, 未登录 8 次不累计失败, 站点登录, 主应用, 管理员 SCRAM, 日志面板, 17s 稳态零 4xx 且 diag 有 /api/log 痕迹, 站点退出后 sid 仍有效 (两层独立), 无效 sid 真实 401 + off 归零 + 停表, 重新登录恢复, 连续错密码 429, 退避后恢复, 收尾退出.
- 此前 34/1 首跑失败仅因上述旧断言, 改为 17s 后通过; 另一次 34/1 失败是误用站点账号 `Beta` (viewer) 登录管理通道被拒, 换管理员账号即过 (非产品缺陷).

### B-5 其它已知遗留 (非紧急, 可选项)

- 历史文档里 "commentlint 5 处 / 基线 32" 的旧记录保留原样 (属历史快照); D-05 残余事项与 ARCHITECTURE 第 7 节已注记清零/发版.
- `transcodecheck` 等未注册进 SUITES 的取证/工具脚本 (约 36 个 on-disk, 含 faultinject, logstreamcheck, sbdevice14, tmodel-phone, vresize 等) 按设计不进默认全量, 需要时单跑.
- 仓库无 remote; 若将来加 remote 或公开仓库, 已复查 tracked 文本无调试账号/口令 (`Beta_Root`/`Beta_NoRoot` 0 处; `12345678` 命中均为十六进制串/字符表/二进制), 无需清理凭据字样. 之前对话里的 "历史文档含调试凭据" 是误报, 已作废.
- 发版节奏: 当前 1.11.0; 后续有行为变更再决定是否 1.12.0 并同步 CHANGELOG / versionlint.
- 原桌面计划副本 `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md` 只在头部加收口指引与提交哈希 (正文未动, 核对时 9363 字节, SHA-256 `E86BB364B28022DD05897141E86C794092DF324BF1DA1F6CFCCBDC388DFE6F78`); 2026-12-17 核对还原文件大小与 SHA-256 均与记录一致后, 按甲方指示归档为 `docs/archive/LanShelf-分阶段整改计划-2026-12-16.md` 并删除桌面副本. 归档版在首个标题前加 historical 标记, 全角标点归一为 ASCII 且换行统一为 LF, 正文语义未改; 归档后 8996 字节, SHA-256 `c3c7cbbd6391beb6aee340c9ea4497389578183486a62ecd542c3f3837d6d44d`. 只作历史追溯, 不是当前事实源.

## 2. 2026-12-16 当时明确未做 (2026-12-17 已全部完成, 留作历史)

- 未设置 git remote, 未 push (仍未做, 属可选项).
- 未给 `--iso` 加 npm 脚本, 未改默认 `npm test` 行为 -> 2026-12-17 已加 `check:iso`, 默认行为有意不改.
- 未在 `--iso` 下整组跑 12 条 groupOnly 套件 -> 已跑, 12/12.
- 未做临时目录自动清理 -> 已做 (成功删, 失败留, `--iso-keep`).
- 未跑 p1check 完整链路 -> 已跑, 模拟器 35/0.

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
