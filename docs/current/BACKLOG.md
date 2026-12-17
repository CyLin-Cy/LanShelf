# LanShelf 待办与收口后残余清单

状态: current (工作清单, 不是契约; 完成一项后在对应任务包里留证据)

最后核对: 2026-12-18

写入原因: 用户 2026-12-16 要求把收口后剩下的任务记在本地, 供压缩上下文后恢复. 2026-12-18 由 admin-gate 刷新当前基线; 本文件纳入 git 跟踪.

## 0. 当前基线 (2026-12-18 核对)

- 仓库: `E:\LanShelf`, 分支 `main`, 无 remote (未 push). 本轮基线核对起点为提交 `7925226f6a9153938436b162357bb5cb20c81da3`; T-20261218-02 收尾后当前 HEAD 以 `git rev-parse HEAD` 为准. `[实测]`
- 版本: `1.11.0` (`server.js` APP_VERSION 与 `package.json` version 一致).
- 计划状态: `LanShelf 分阶段整改计划` 已收口; `docs/work/` 共 38 个任务目录全部 passed. 最近完成任务: T-20261217-01 (收口后待办收尾), T-20261217-02 (全屏文本选区), T-20261217-03 (视频缓存上限整改), T-20261218-01 (高级设置数值框统一校验与 toast), T-20261218-02 (本基线刷新). 待办清单 B-1..B-5 口径下无在办必做项. `[实测 + 文档]`
- 最新全量 (T-20261218-01 实测记录): `OPORT=8951 APORT=8952 node test/runall.mjs --iso --timeout=600000` -> SUMMARY 56/56 通过, 17m03s, exit 0; `p1check` 因未提供 `LS_PASS` 按设计 skip. 本次 BACKLOG 刷新未重跑全量. `[文档]`
- 最近回归与文档终检 (T-20261218-01 实测记录): `setcheck` 658/0, `capcheck` 123/0, `numcheck` 75/0, `admui` 188/0, `sputilcheck` 301/0; `node test/runall.mjs --only=doc` 6/6, `fwlint` 零全角, `bomlint` 无 BOM, `commentlint` 基线 0. `[文档]`
- 运行环境: 真实服务, `config/`, `logs/` 与隔离测试无关; 整组测试优先 `--iso` 自起临时实例. 当前有效授权与边界以 `AGENTS.md` 为准.

## 1. 待办 (按建议优先顺序)

状态 (2026-12-18): B-1, B-2, B-3, B-4 已全部完成, 实测证据见 `docs/work/T-20261217-01/report.md`. B-5 为可选项保留; 当前无在办必做任务, T-20261218-02 基线刷新已结案.

### B-1 `--iso` 的 npm 包装与默认回退 (已完成)

- 1a. `package.json` 已加 `"check:iso": "node test/runall.mjs --iso"`; 实测 `npm run check:iso -- --only=doc --iso-port=8792` 6/6 通过 (4.2s).
- 1b. 决定不做隐式自动切换: 默认 `npm test` / `runall` 语义不变, 仍指向 8787. 理由见上一版: 隐式切换会掩盖真实实例问题.

### B-2 12 条 groupOnly 套件在 --iso 下整组跑一遍 (已完成)

- 清单 (SUITES 标 `groupOnly: true`; 2026-12-16 当时默认 55 条, T-20261218-01 加入 numcheck 后当前默认 56 条): dpcheck, p0fix, p0gate (文件 p0-gate.mjs), p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle, sethash, setwrite, trayhealthcheck.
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
- 发版节奏: 当前 1.11.0; T-20261217-03 与 T-20261218-01 的行为变更未伴随发版, 后续由维护者决定是否升 1.12.0 并同步 CHANGELOG / versionlint.
- 原桌面计划副本 `C:\Users\CyLin\Desktop\LanShelf\LanShelf-分阶段整改计划-2026-12-16.md` 只在头部加收口指引与提交哈希 (正文未动, 核对时 9363 字节, SHA-256 `E86BB364B28022DD05897141E86C794092DF324BF1DA1F6CFCCBDC388DFE6F78`); 2026-12-17 核对还原文件大小与 SHA-256 均与记录一致后, 按甲方指示归档为 `docs/archive/LanShelf-分阶段整改计划-2026-12-16.md` 并删除桌面副本. 归档版在首个标题前加 historical 标记, 全角标点归一为 ASCII 且换行统一为 LF, 正文语义未改; 归档后 8996 字节, SHA-256 `c3c7cbbd6391beb6aee340c9ea4497389578183486a62ecd542c3f3837d6d44d`. 只作历史追溯, 不是当前事实源.
- 已知非阻断质量遗留 (均未立项): T-20261217-03 的 `capcheck` 实时可用空间容差, 公式显示近似与部分边界测试盲区, 见 `docs/work/T-20261217-03/verdict.md`; T-20261218-01 的小数档不校验 step, 存储换算显示近似, 手动 TB 下界提示近似, 搜索异步保存在飞交错无慢网专项, `numcheck` 保留临时目录, 见 `docs/work/T-20261218-01/manager-close.md` 第 5 节. T-20261217-02 留有可选桌面 Chrome 人工复验项.

## 2. 2026-12-16 当时明确未做 (2026-12-17 已完成, 历史快照)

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
7. 最近任务包: `docs/work/T-20261218-02/` (本基线刷新), `docs/work/T-20261218-01/` (数值框整改), `docs/work/T-20261217-03/` (视频缓存上限), `docs/work/T-20261217-02/`, `docs/work/T-20261217-01/`
8. `git status` / `git log --oneline -8` / `git rev-parse HEAD`

核对结果: 38 个任务包全部 passed; B-1..B-4 已完成, B-5 为可选遗留. 后续工作按甲方新目标另立任务包, 当前 HEAD 以 `git rev-parse HEAD` 为准.

## 4. 纪律提醒 (压缩后别丢)

- 当前有效授权与文件处置边界以 `AGENTS.md` 的 2026-12-17 用户授权一节为准; 历史任务包中的旧隔离记录仅作历史快照.
- 仍保留: 调试凭据只在全局 `~/.dsh/AGENTS.md`, 不写进仓库/脚本/文档; 测试脚本从环境变量读取.
- 新增代码/文档一律 ASCII 标点, 写完立即 `node test/fwlint.mjs` 与 `node test/runall.mjs --only=doc`; doc 6/6 必须过.
- 改 `public/index.html` 后检查 CRLF 全量 / 裸 LF 0 / 无 BOM; 跑 `node test/sputilcheck.mjs`, `node test/syncaliascheck.mjs`, `node test/syncgatecheck.mjs`, `node test/syncwiringcheck.mjs`, `node test/dpcheck.mjs`, `node test/partlint.mjs`, 与浏览器相关套件.
- 任务包 / 报告 / 结论落盘 `docs/work/<TASK_ID>/`; 证据标 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 返工写 `verdict-r2.md` 不覆盖原件.
- 整组测试优先 `node test/runall.mjs --iso` (自起临时实例); 默认无参 runall 仍指向 8787, 若真实服务在跑会打真实实例, 混用前先确认.
- 纯文档改动至少跑 `node test/runall.mjs --only=doc`, `node test/bomlint.mjs` 与 `git diff --check`; 不改产品代码时不跑全量回归.
- 临时脚本放 `%TEMP%\tNN\`; 提交只用显式路径 `git add -- <files>`, 不 `git add -A`.
