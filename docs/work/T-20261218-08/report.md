# T-20261218-08 员工报告

角色: 实施者 analyst-q09 (只读分析) + lead (接续实施与实测)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 已完成范围

本报告按时间顺序记录 Q-09 全部实施与验收历史. 第 1 节为 2026-12-18 初始范围 (仅第 1-2 步), 第 3-6 步及后续门禁/D1-D5 修补见后续章节 (第 14-21 节为最新状态; 21:20 复验结论 accepted with notes); 旧章节中的"未实施/未整跑"仅代表当时快照, 当前状态以最新章节与 status.md 为准.

## 2. 修改文件

- `README.md`: 程序文件表补 `src/` 与 `public/` 运行资产说明; 发布清单改为白名单, 补 `src/` 五个模块, `tray-supervisor.ps1`, `public/` 六个运行文件, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1`, `tools/everything/Everything64.dll`; 排除项补 `config/`, `logs/`, `docs/`, `backup/`, `.git/`, `test-manual/`, `tools/dev/`, `public/parts.json`; 增加打包与 smoke 入口说明.
- `package.json`: 新增 `pack:release`, `pack:release:zip`, `check:package` 三个脚本; 未改 `test`/`check` 等既有入口.
- `.gitignore`: 忽略 `dist/` 打包产物.
- `tools/dev/package.mjs` (新增): 白名单 `RELEASE_FILES` 打包; 校验版本一致, 缺文件, 禁止项, `server.js` require 的 `src/` 模块, `PUBLIC_DIR` 资产, 托盘 dot-source, Everything DLL SHA-256; 输出 `dist/LanShelf-<version>/` 与 `.manifest.json`; `--zip` 生成 zip.
- `test/packagesmoke.mjs` (新增): 打包并解压到临时目录, 核对文件集合; 直接启动解压后的 `server.js` 检查首页, 设置页, 静态资源, `/api/config` 版本, 托盘令牌关闭与日志; 用 Windows PowerShell 5.1 启动解压目录的真实 `tray.ps1` 检查托盘拉起, 首页/设置页 200, 到点退出, 端口释放, 子 node 回收; 负向删除 `src/config-store.js` 与 `tray-supervisor.ps1` 后打包必须非零退出.
- `docs/work/T-20261218-08/*`: 分析, 报告, 状态.

## 3. 实际执行的检查 `[实测]`

### 3.1 打包与解压 smoke

命令: `node test/packagesmoke.mjs`

结果: exit 0; 检查项通过 46 / 失败 0 / 跳过 0 / 共 46.

覆盖摘要:

- `PACKAGE_OK name=LanShelf-1.11.0 files=20`, 生成目录, manifest 与 zip; Q-03 新增 `src/config-update.js` 后白名单同步为 21 文件并复跑 `packagesmoke` 46/0 (0 跳过, exit 0), 见 `%TEMP%\lanshelf-pkg-smoke2.log`.
- 解压目录文件集合与白名单完全一致, 无 `config/logs/test/docs/backup/.git/tools/dev/parts.json`.
- PowerShell 5.1 解析 `tray.ps1`, `tray-supervisor.ps1`, `tools/thumb.ps1`, `tools/everything/ev-helper.ps1` 零语法错误.
- 直接启动解压后的 `server.js`: `GET /` 200, `GET /settings` 200, `/app.css`, `/sp-util.js`, `/favicon.svg`, `/cue-preview.vtt`, `/cue-preview.mp4`, `/favicon.ico`, `/api/config` 均正常; `POST /api/shutdown` 带托盘令牌 200; 进程退出码 0; 日志含开始优雅关闭与 drained; 端口释放; 解压目录未生成 `config/` 或 `logs/`.
- 真实托盘 smoke: 托盘拉起解压目录 node 服务, 首页与设置页 200, 到点退出码 0, 日志记录使用 `LANSHELF_NODE` 与 node PID, 端口释放且子 node 已收走.
- 负向: 删除 `src/config-store.js` 或 `tray-supervisor.ps1` 后 `package.mjs` 退出 1 并报告缺失, 不产生输出目录.

原始输出: `%TEMP%\lanshelf-pkg-smoke.log`.

### 3.2 文档门禁

命令: `node test/runall.mjs --only=doc`

结果: `SUMMARY 6/6 通过`, exit 0; `commentlint` 0 违规; `fwlint` 572 文件零全角; 其余四项一致.

## 4. 未解决事项

- Q-09 第 3 步 (快速/隔离全量/设备档位, 结果统计, skip 语义, live 隔离) 尚未实施.
- Q-09 第 4 步 (形状断言迁移) 尚未实施.
- Q-09 第 5 步 (关键模块测试真实加载/HTTP 集成) 尚未实施.
- Q-09 第 6 步 (Node 版本声明, `.node-version`, `.gitattributes`, CI/本地发版门禁) 尚未实施.
- `package.json` 的 `engines.node` 当前仍为 `>=18`, 待第 6 步统一为 `>=22` 并验证.
- 新增的 `test/q01trust.mjs` 属于 Q-01, 不在本报告修改范围; `packagesmoke` 尚未登记到 `runall.mjs`, 待第 3 步一起处理.

## 5. 下一步

- 等待 lead 授权批次 2 的第 3-6 步; 按计划先改 `runall.mjs` 档位与统计, 再迁形状断言与真实模块测试, 最后统一 Node/CI.

## 6. 第 3 步统计/skip 语义与第 6 步 Node 声明补记 (2026-12-18 09:15 +08:00)

### 6.1 修改

- `test/lib/runall-score.mjs` (新增): 纯函数 `score()` 与 `classifySuite({code, buf, baseline})`.
  - `baseline` 套件保持违规数 `<= baseline` 通过逻辑.
  - `failed`: 退出码非 0, 超时, spawn 异常, baseline 超限.
  - `skipped`: 退出码 0, 输出含显式 SKIP 行, 且无执行摘要与断言行. 显式 SKIP 行包括行首 `SKIP:`, `SKIP ...`, `[skip]`, `[SKIP]` (大小写不敏感, 不误伤 `SKIP_DIRS`/`skipped`).
  - 执行摘要识别 `通过 N / 失败 M`, `通过 N 条, 失败 M 条`, `N 通过 / M 失败`, `N PASS / M FAIL`, `N passed / M failed`, `pass=N fail=M`, `违规 N 处`, `N 文件, 零全角`, `N 项通过`, `N 项一致`; 断言行识别行首 `OK`/`XX`/`PASS`/`FAIL`/`[OK]`/`[XX]`/`[FAIL]` 等.
  - 整支跳过形态 (缺凭据/缺 CDP/缺 ffmpeg/无局域网 IP) 归 skipped; 部分跳过但仍有断言摘要的 `refusecard`/`gracetailcheck`/`mobmenu`/`sbprobe2` 保持 passed.
- `test/runall.mjs`: 接入 `classifySuite`; 汇总输出 `COUNTS selected=.. passed=.. failed=.. skipped=..`; 保留 `SUMMARY n/m 通过` 前缀, 有 skipped 时追加 `跳过: N`; 每次运行写 `check-<stamp>.json` (顶层 selected/passed/failed/skipped 与 counts, 逐套件 id/status/reason/exitCode/ms/label/skipLine/assertions/bad). 退出码仅由 failed>0 决定, skipped 不算失败; `--only`/`--iso` 流程未改. SUITES 登记 `runallscore` (默认回归, 秒级).
- `test/runallscore.mjs` (新增): 60 条纯函数断言, 无新依赖.
- `package.json` `engines.node >=22`, README 首段声明 (运行时与测试使用全局 `WebSocket`/`import.meta.dirname`).
- `tools/dev/package.mjs` 白名单包含 `src/rate-limit.js`, 22 文件; `packagesmoke` 46/0.

### 6.2 实测 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check test/runall.mjs` / `test/lib/runall-score.mjs` / `test/runallscore.mjs` | exit 0 |
| `node test/runallscore.mjs` | 60 通过 / 0 失败 |
| `node test/runall.mjs --only=doc` | `COUNTS selected=6 passed=6 failed=0 skipped=0`, `SUMMARY 6/6 通过`, exit 0 |
| `NODE_TEST_CONTEXT=1 node test/runall.mjs --only=configstore` | `COUNTS selected=1 passed=0 failed=0 skipped=1`, `SUMMARY 0/1 通过, 跳过: 1`, exit 0; JSON status=skipped, reason/skipLine 为 `SKIP: 本套件需手动跑 (node test/configstore.mjs)` |
| `node test/packagesmoke.mjs` | 46/0/0 跳过, exit 0 |

### 6.3 仍未完成

- runall 三档位 (快速/隔离全量/设备) 的正式档位拆分与 live 隔离策略未实施; 仅完成结果统计与 skip 语义.
- 未实现 `##LS_RESULT##` 子套件标记解析; `packagesmoke` 的 exit 2/skipped 语义未接入 runall; 未配置 CI 配置文件或 `.node-version`/`.gitattributes`.
- 形状断言迁移 (第 4 步) 与关键模块真实加载/HTTP 测试 (第 5 步) 未实施.
- 独立验收未出具.

## 7. 第 3-6 步续做 (2026-12-18 18:40 +08:00, lead 主会话直接实施)

### 7.1 修改

- `test/lib/runall-score.mjs`: 新增 `parseLsResult` 解析 `##LS_RESULT## {...}` 机器可读标记 (status 仅认 passed/skipped/failed, 坏 JSON 或未知 status 忽略并回退启发式); `classifySuite` 优先采用合法标记.
- `test/runall.mjs`:
  - 档位 `--tier=quick|default|full`: quick 为 9 支秒级静态套件 (commentlint/fwlint/versionlint/themelint/partlint/changeloglint/bomlint/runallscore/q09modules, 全部 `base:false`, 不要求服务在跑); default 为未标 groupOnly 的全部套件; full 含 groupOnly 与设备类. 显式 `--only`/分组优先于档位. 输出与 JSON 增加 `tier`.
  - 新登记 `packagesmoke` (`groupOnly:true`, 仅显式或 full 选中), `q09modules`, `q01trust`, `q02pathguard`, `q03atomiccfg`, `q04privacy`, `q05taskstate`, `q08reliability`, `q08methods`, `q08auditui`.
- `test/runallscore.mjs`: 新增 11 条 `##LS_RESULT##` 断言 (合法/坏 JSON/未知 status/覆盖启发式/优先于非零退出码).
- `test/q09modules.mjs` (新增): 直接 `require` 真实 `src/` 模块做契约测试 (config-store 原子写/错误包装, session-store 内容与管理会话/挑战上限, cache-policy 模式/上限/准入, rate-limit 满表与既有键, config-update 串行/失败不提交), 并起真实 `server.js` 临时实例验证模块加载与 HTTP 路由可达; 随机空闲端口 + 临时数据目录, 无账号口令.
- `tools/dev/gate.mjs` (新增): 本地可重复发版门禁 (quick + doc + packagesmoke, `--full` 追加 `runall --iso`, `--only=` 选步).
- `.node-version` (22), `.gitattributes` (PowerShell/bat/cmd CRLF, js/mjs/json/md/yml LF, `public/index.html` 显式 CRLF), `.github/workflows/gate.yml` (windows-latest + Node 22 + quick/doc/packagesmoke; 本地未实际运行 CI).
- `package.json`: 新增 `check:quick`, `check:full`, `gate` 脚本.
- 形状断言迁移: 未迁移现有源码形状类套件; 仅新增独立模块契约套件作为行为回归入口 (见未完成).

### 7.2 实测 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node test/runallscore.mjs` | 71 通过 / 0 失败 |
| `node test/q09modules.mjs` | 38 通过 / 0 失败, `##LS_RESULT## passed` |
| `node test/runall.mjs --tier=quick` | `COUNTS selected=9 passed=9 failed=0 skipped=0`, 5.0s, exit 0 |
| `node test/runall.mjs --iso --only=q08reliability,q08methods,q01trust,q02pathguard,q03atomiccfg,q04privacy` | 6/6 通过, 17.2s, exit 0 (新登记套件经 runall+ISO 生效) |
| `node test/packagesmoke.mjs` | 此前 46/0; 本次未复跑 |
| `node --check tools/dev/gate.mjs` / `node --check test/runall.mjs` | exit 0 |

### 7.3 仍未完成

- 源码形状断言 (函数数/源码片段/注释类) 未从默认回归迁出到重构专用套件; 新增的 q09modules 不替代该迁移.
- `packagesmoke` 已输出 `##LS_RESULT##` 标记 (status=passed/skipped/failed) 并以 exit 0/2/1 退出; `classifySuite` 识别合法标记 (标记优先于启发式; skipped 标为 skipped); 其通过/失败数量字段为 passed/failed/total 而非 assertions/bad, 标签显示为通用标记结果; 尚未经 runall 完整跑过其全路径.
- CI 仅在本地写配置文件, 未在 GitHub 执行; `tools/dev/gate.mjs` 全步骤未一次性完整跑过 (仅分段验证 quick 与专项).
- 独立验收未出具.

## 8. 夹具偶发修复 (2026-12-18 23:55 +08:00)

- 现象: 隔离全量中 `statscheck` 28/2: `不存在的随机路径不进 requestsPerMin 的 key` 与 `随机路径并进 (其他) -> 2`; 单跑通过.
- 根因: `test/statscheck.mjs` 的 `odd` 随机路径由 base36 随机串组成, 若随机段恰好只含字母, `/api/x<letters>` 或 `/api/zz<letters>/etc` 会命中 `server.js` 请求计数的命名路径白名单正则 `^/api/[a-z]+(?:/[a-z]+)?$`, 被单独记 key 而非并入 `(其他)`. 属测试夹具偶发, 与路由表/注销迁移无关.
- 修复: `odd` 两段随机串末尾固定加数字 `9`, 使未知路径必然不匹配白名单正则而稳定进入 `(其他)`.
- 实测 `[实测]`: `node test/statscheck.mjs` 连续 3 次均 30/0; 全量回归结果另行记录.

## 9. 本地发版门禁实跑 (2026-12-19 00:35 +08:00)

- 命令: `node tools/dev/gate.mjs --only=quick-static,doc,package-smoke` (两次独立执行, 第二次捕获摘要); `--full` 未由 gate 脚本整跑, 其中隔离全量部分由 lead 单独运行 `node test/runall.mjs --iso` 验证.
- 实测 `[实测]`:
  - `[gate] quick-static ok 5.0s`: `COUNTS selected=9 passed=9 failed=0 skipped=0`, 含 q09modules `##LS_RESULT## passed 38/0`.
  - `[gate] doc ok 4.4s`: `COUNTS selected=6 passed=6 failed=0 skipped=0`.
  - `[gate] package-smoke ok 17.3s`: 46 通过 / 0 失败 / 0 跳过, `##LS_RESULT## passed`.
  - `[gate] done failed=0`, exit 0.
- 仍未做: GitHub Actions 实际运行 (仅写 `.github/workflows/gate.yml`); `--full` 通过 gate 未整跑; 形状断言迁移仍余.

## 10. 本地完整发版门禁 `gate.mjs --full` 实跑 (2026-12-19 19:05 +08:00)

- 修复 `tools/dev/gate.mjs` 步骤状态累计缺陷: 原先标签使用累计 `failed`, 前一步失败后后续通过步骤也被标 FAILED; 改为每步独立 `stepFailed`, 仅本步失败标 FAILED, 累计 `failed` 仍决定最终退出码.
- 首跑 `node tools/dev/gate.mjs --full` (18:28 启动) 因 `docs/work/T-20261218-03/status.md` 1 处全角逗号导致 quick-static fwlint 失败, 且旧 gate 累计标签把已通过的 package-smoke 等也标 FAILED; 已修正文档标点与 gate 标签逻辑.
- 复跑 `node tools/dev/gate.mjs --full` (18:47:50 启动, 约 18m24s, exit 0; 日志 `docs/work/T-20261218-08/gate-full-2026-12-19b.log`):
  - `[gate] quick-static ok 5.0s`: `COUNTS selected=9 passed=9 failed=0 skipped=0` (fwlint 662 文件零全角等).
  - `[gate] doc ok 4.2s`: `COUNTS selected=6 passed=6 failed=0 skipped=0`.
  - `[gate] package-smoke ok 17.9s`: 46 通过 / 0 失败.
  - `[gate] iso-full ok 1076.9s`: `COUNTS selected=70 passed=69 failed=0 skipped=1`, 唯一 skipped `p1check` (无 LS_PASS 按设计), q06routes 948/0, q10ui 13/0, q07behavior 125/0, selftest 284/0; 日志 `check-2026-12-19T10-47-50.log`.
  - `[gate] done failed=0`, exit 0.
- 仍未做: GitHub Actions 实际在 GitHub 运行 (CI 配置未改动, 本地通过不等于远端 CI 通过); 形状断言迁移未全部完成; 独立验收未出具.
## 11. 独立验收 (rejected) 与 D1/D3/D5 修补 (2026-12-19 19:20 +08:00)

- 独立验收子代理 q09-verifier 写入 `verdict.md`: 结论 rejected ([RETURN] 退回). 阻塞项: D1 默认入口依赖现成服务/无 device/live 命名; D2 形状断言未迁移; D3 gate --full iso 仅 70/83 支且 JSON 无 registered/excluded; D4 CI 未在 GitHub 实跑且 Node 版本未统一验证; D5 文档与任务包旧表述.
- 本轮修补 D1 (入口与档位):
  - `package.json`: `test`/`check`/`check:fast` 改为 `node test/runall.mjs --tier=quick` (安全静态档, 不起服务不碰真实数据); `test:all` 改为 `node test/runall.mjs --iso`; `check:iso` 保持 `--iso`; `check:full` 改为 `node test/runall.mjs --iso --tier=full`; 新增 `check:device` (`--iso --tier=device`) 与 `check:live` (`--tier=live`, 默认 8787 可 --base); `check:ui` 保持显式分组.
  - `test/runall.mjs`: `p1check` 标记 `device: true`; default 档筛选改为 `!groupOnly && !device` (不再默认触发设备套件); 新增 tier `device` (仅 device 套件) 与 `live` (仅 base 套件); 输出 JSON 新增 `registered` (全部登记数) 与 `excluded` 数组 (id + reason: groupOnly/device/not-selected). 实测最新 quick JSON: registered=83, selected=9, excluded 含 p1check reason=device, groupOnly=13, not-selected=63.
  - `test/README.md`: 更新默认入口说明为 quick 安全档, 增加各档位/check:device/check:live/gate/packagesmoke/q09modules/runallscore 说明, 删除旧"npm test 即默认全量"表述.
- 本轮修补 D3 (gate --full 覆盖):
  - `tools/dev/gate.mjs`: `--full` 的 iso-full 命令改为 `test/runall.mjs --iso --tier=full` (全部登记套件, 含 groupOnly/device; p1check 等按套件规则 skip); 增加 Node >=22 版本预检 (低于 22 退出 1). 注意: 修改后的 `gate --full` 尚未重跑; 之前 gate-full-2026-12-19b.log 的 iso-full 仍是 70 支旧选择, 不能当作新 --tier=full 全量覆盖证据.
- 实测 `[实测]`: `node --check test/runall.mjs` / `tools/dev/gate.mjs` exit 0; `npm test` 9/9 (4.7s, 安全默认); `node test/runall.mjs --only=doc` 6/6; `packagesmoke` 46/0; `runall --iso --only=q06routes` 1/1; `fwlint` 664 文件零全角 (含 verdict.md).
- 仍未解决: D2 形状断言迁移 (658 函数/CRLF/源码字面钉子/切片求值); D4 CI 未在 GitHub 实际运行,.node-version 仍大版本 22 而本地 v26.15.0; D5 README 程序文件表/任务包旧节; 新 gate --full 与 check:full 需实跑并记录; 独立复核未重新出具.
## 12. 续做 (2026-12-19 19:38 +08:00): gate --full 覆盖 83 支与 groupOnly 套件修复

- 首次新 `gate --full` (`--iso --tier=full`) 实跑: selected=83 passed=79 failed=3 skipped=1 (p1check), 失败 dpcheck/setwrite/p1lock (日志 `gate-full-2026-12-19c.log`, runall `check-2026-12-19T11-12-44.log`). 三支均为 groupOnly 套件此前未在隔离全量运行, 暴露出过时测试假设:
  - `test/dpcheck.mjs` 结构-18b 仍查 server.js 中 `playJobsSnapshot()` 追加点; /api/list 已迁入 src/routes/list.js. 改为读取 list.js 匹配 `{ ...cachedBody, ...c.playJobsSnapshot() }` 与 `{ ...body, ...c.playJobsSnapshot() }` 两处及 `c.listCachePut(ckey, dirMtimeMs, body)` 不带 spread. 实测 dpcheck 109/0.
  - `test/p1lock.mjs` 请求 helper 未带 Origin/Referer, 同源检查后 `/api/config` 返回 403 导致实例启动探测失败. helper 默认加 `Origin: http://127.0.0.1:<port>` / `Referer`; 实测 p1lock 52/0.
  - `test/setwrite.mjs` 启动探测 `fetch(BASE)` 未带同源头, 403 -> "测试服务没起来". 加 Origin/Referer 后实测 50/0.
- 文档 D5 部分: `README.md` 程序文件表 `src/` 由 6 个模块改为完整结构说明 (顶层 11 个模块名 + src/routes 44 个声明式路由模块, 共 55 文件, 以 package.mjs 白名单为准); README 第 20/75 行入口说明改为 npm test 安全 quick 档/check:iso/check:full/check:device/check:live/gate; test/README 已在上轮更新.
- 复跑新 `gate --full` (`--iso --tier=full`, 日志 `docs/work/T-20261218-08/gate-full-2026-12-19d.log`, runall `check-2026-12-19T11-35-53.log`): 约 20m38s, exit 0; `[gate] quick-static ok 9/9`, `[gate] doc ok 6/6`, `[gate] package-smoke ok 46/0`, `[gate] iso-full ok 1239.2s`: `COUNTS selected=83 passed=82 failed=0 skipped=1`, 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); dpcheck/setwrite 50/0/p1lock 52/0/p0fix 75/0/p0gate 54/0/configstore 48/0/sessionstore 112/0/cachepolicy 119/0/taskregistry 98/0/serverlifecycle 70/0/trayhealthcheck 156/0/sethash 9/0/packagesmoke 标记通过 等全部 groupOnly 纳入并通过; `[gate] done failed=0`; 临时目录已自动删除.
- 仍未完成: D2 仍余 658 函数/CRLF/源码字面钉子/切片求值迁移 (dpcheck 一条已随路由迁移修正); D4 CI 未在 GitHub 实际运行, .node-version 仍大版本 22; D5 任务包旧节/独立复核; 新 gate --full 复跑通过: selected=83 passed=82 failed=0 skipped=1 (p1check 按设计 skip), gate done failed=0.
## 13. 续做 (2026-12-19 19:58 +08:00): D2 形状钉子套件迁入显式 shape 档

- `test/runall.mjs`: 为源码形状钉子/切片求值套件新增 `shape: true` 标记: `setcheck`, `trimplan`, `admit`, `p0fix`, `sputilcheck`, `syncwiringcheck`, `syncgatecheck`, `syncaliascheck`; default 档筛选改为 `!groupOnly && !device && !shape` (默认由 69 支降为 62 支, 不再因顶层函数数量/CRLF 基线/源码字面量钉子而失败); 新增 tier `shape` (仅 shape 套件, 含 groupOnly 的 p0fix 亦按 shape 选中); JSON `excluded` reason 优先级 groupOnly > device > shape > not-selected. `full` 档仍为全部登记套件 (83 支), 因此 gate --full 仍会运行这些形状套件.
- `package.json`: 新增 `check:shape` = `node test/runall.mjs --tier=shape`; `test/README.md` 档位注释与示例补充 shape 档 (默认档不含).
- 说明: 这是按 q09-verifier 复核要求将形状钉子从默认档移入显式档位的处置; `trimplan`/`admit`/`p0fix` 用真实 `createCachePolicy` 模块替换切片求值,以及为每条迁移项提供行为接管测试与迁移前后对照证据仍未完成; 独立复核未重新出具.

实测 `[实测]`: `node --check test/runall.mjs` exit 0; `node test/runall.mjs --tier=quick` 9/9 (4.6s); `node test/runall.mjs --only=doc` 6/6 (4.1s); `node test/fwlint.mjs` 664 文件零全角. 新 gate --full d 日志已证明 full 档 83 选中 82 通过 1 skip p1check, gate done failed=0; 本轮改动仅 runall 选择/脚本/文档, 未重跑 20 分钟 gate.
## 14. 续做 (2026-12-19 20:06 +08:00): D2 trimplan 迁移到真实 createCachePolicy 模块

- `test/trimplan.mjs`: 删除 `sliceFn` / `new Function` 沙箱, 改为 `createRequire` 加载真实 `src/cache-policy.js` 的 `createCachePolicy`; makeSandbox 通过依赖注入 getThumbCfg/cacheFreeBytes/playCacheMax/eachCacheFile/log/invalidateCacheStat/fmtBytes/fsp/playRe 创建真实策略实例, 使用其 planTrim/applyTrim/trimPlayCache. 旧参考实现 refTrim 保留用于逐桶对拍.
- `test/runall.mjs`: trimplan 已不再依赖源码切片, 移除其 `shape: true` 标记, 回到默认档 (默认档由 62 支回到 63 支; shape 档剩 7 支: setcheck/admit/p0fix/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck).
- 实测 `[实测]`: `node --check test/trimplan.mjs` / `test/runall.mjs` exit 0; `node test/trimplan.mjs` 71/0; `node test/fwlint.mjs` 664 文件零全角. 仍未完成: admit/p0fix 仍使用切片/new Function (verdict D2 要求改用真实 createCachePolicy 模块并保留真实 HTTP 层); 其余形状钉子套件仍在显式 shape 档; D4 CI/Node; 独立复核.
- 2026-12-19 20:09: test/README 档位注释补充 shape 套件清单 (setcheck/admit/p0fix/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 并注明 trimplan 已改真实 createCachePolicy 回默认档; 隔离档位分组复跑 `--iso --only=trimplan,q06routes,doc` 8/8 (4.9s), trimplan/q06routes 通过; fwlint 664 零全角.

## 15. 续做 (2026-12-19 20:10 +08:00): D4 部分处置 - .node-version 固定到实测版本

- `.node-version`: 由大版本 `22` 改为 `26.15.0` (本工作区实际全量/门禁验证版本 `v26.15.0`); `package.json` engines 保持 `>=22`, gate.mjs 保留 Node>=22 预检.
- `tools/dev/gate.mjs`: 启动时输出 `[gate] node <version>` 便于日志核对; 实测 `node tools/dev/gate.mjs --only=quick-static` 输出 `[gate] node 26.15.0`, `[gate] quick-static ok 4.7s`, `[gate] done failed=0`.
- `README.md`: Node 要求说明补 `.node-version` 已固定到本工作区实测版本 v26.15.0.
- 仍未完成: GitHub Actions 未在 GitHub 实际运行 (CI 配置未改); 未在 Node 22 上实际运行; 独立复核未重新出具.
## 16. 续做 (2026-12-19 20:14 +08:00): D4 残余 .gitattributes 覆盖补齐

- `.gitattributes`: 增加 `*.vbs text eol=crlf`, `*.dll binary`, `*.mp4 binary`, `*.zip binary`, `*.png binary`; 保留既有 ps1/bat/cmd CRLF, js/mjs/json/md/yml LF 与 public/index.html CRLF 约定. 对应 verdict 残余风险中 `.gitattributes 未覆盖 *.vbs 与二进制 DLL/MP4 的显式属性`.
- 实测 `[实测]`: `node test/runall.mjs --tier=quick` 9/9 (含 bomlint/fwlint/commentlint); `fwlint` 664 文件零全角.
- 仍未完成: GitHub Actions 未实际运行; Node 22 未实际运行 (本地固定 v26.15.0); D2 admit/p0fix 真实 createCachePolicy 模块化与行为接管/迁移对照证据; q09-verifier 重新验收.
## 17. 续做 (2026-12-19 20:12 +08:00): D2 admit 与 p0fix 迁移到真实 createCachePolicy 模块

- `test/admit.mjs`: 删除 sliceFn/new Function 沙箱; createRequire 加载真实 src/cache-policy.js createCachePolicy; makeAdmit 通过 playCacheMax/getThumbCfg 注入 capLimit, cacheFreeBytes 注入 freeBytes, plan 作为 admitPlay 第三参传入 (不读盘), eachCacheFile 为空遍历, fmtBytes/log/invalidateCacheStat/fsp/playRe 注入. 原有层 1 单元断言与层 2 真实 HTTP 隔离实例断言全部保留.
- `test/p0fix.mjs`: P0-1 策略部分改用真实 createCachePolicy (planTrim/applyTrim/trimPlayCache); cleanOldThumbs/runAutoClean 仍在 server.js, 这两个函数继续切片用于 P0-5 清理互斥单测 (未提取为独立模块, 已在文档如实标注); 真实模块使用真实 Date.now, 候选夹具 mtime 改为 10 分钟前以位于 5 分钟保护期外. P0-2/P0-3/P0-4 真实 HTTP 层不变.
- `test/runall.mjs`: admit 移除 shape:true 标记回到默认档 (默认档 64 支); p0fix 因仍含 cleanOldThumbs/runAutoClean 切片保留 shape:true 与 groupOnly:true; shape 档剩 6 支 (setcheck/p0fix/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck). `test/README.md` shape 清单同步.
- 实测 `[实测]`: node --check test/admit.mjs/test/p0fix.mjs/test/runall.mjs exit 0; `node test/admit.mjs` 21/0; `node test/p0fix.mjs` 76/0; `runall --iso --only=admit,trimplan,p0fix` 3/3 (33.3s); `runall --tier=quick` 9/9 (4.6s); `fwlint` 664 文件零全角.
- 仍未完成: p0fix 的 cleanOldThumbs/runAutoClean 仍从 server.js 切片 (未提取为独立模块); 显式 shape 档其余套件行为接管验证; D4 GitHub Actions 未实际运行与 Node 22 未实测; q09-verifier 尚未重新验收.
## 18. 复跑完整门禁 (2026-12-19 20:30 +08:00): D2 迁移后 83 支全部通过

- 命令 `node tools/dev/gate.mjs --full` (在 admit/trimplan/p0fix 测试迁移与 shape 档调整后): exit 0, 约 20m39s, 日志 `docs/work/T-20261218-08/gate-full-2026-12-19e.log`, runall `check-2026-12-19T12-09-07.log`.
- 结果: `[gate] node 26.15.0`; `[gate] quick-static ok 4.8s` (9/9); `[gate] doc ok 4.3s` (6/6); `[gate] package-smoke ok 17.9s` (46/0); `[gate] iso-full ok 1238.9s`: `COUNTS selected=83 passed=82 failed=0 skipped=1`, 唯一 skipped 为 `p1check` (无 LS_PASS 按设计); `[gate] done failed=0`.
- 关键套件: dpcheck 完成, sethash 9/0, setwrite 50/0, p0fix 76/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 112/0, cachepolicy 119/0, taskregistry 98/0, serverlifecycle 70/0, sputilcheck 301/0, syncwiringcheck 40/0, syncgatecheck 31/0, syncaliascheck 58/0, q06routes 948/0, q07behavior 125/0, q10ui 13/0, q09modules 38/0, packagesmoke 标记通过.
- 说明: full 档包含全部 83 支登记套件 (含 shape 档 6 支与 groupOnly); 默认档 (未指定 tier 的隔离全量) 为 64 支, 不含 shape/device/groupOnly.
- 仍未完成: p0fix cleanOldThumbs/runAutoClean 未提取为独立模块; 其余 shape 套件行为接管验证; D4 GitHub Actions 未实际运行/Node22 未实测; q09-verifier 尚未重新验收.
## 19. 续做 (2026-12-19 20:38 +08:00): D2 p0fix 完全迁移 - cleanOldThumbs/runAutoClean 提取为 src/auto-clean.js

- 新增 `src/auto-clean.js`: `createAutoClean(deps)` 导出 `{ cleanOldThumbs, runAutoClean }`, 行为与原 server.js 内联函数逐语句等价 (四类缓存各自保留期/过期判断, .meta 配对删除, 子字幕孤儿清扫, 统计合并, 单飞互斥 cleanSweepInFlight, 日志文案); 时钟/文件系统/配置/日志等全部注入.
- `server.js`: 删除内联 cleanOldThumbs/runAutoClean (约 3.6KB), 改为顶部 require createAutoClean; 在 `PLAY_CACHE_SUB` 声明之后创建 `autoClean` 实例并 `const cleanOldThumbs = autoClean.cleanOldThumbs` (放在此处避免引用后声明的 const 触发 TDZ; 首次尝试放在原位置导致实例 8961 等启动失败, 已修正).
- `test/p0fix.mjs`: 删除 sliceFn 与 new Function 沙箱, P0-1 使用真实 `createCachePolicy`, P0-5 使用真实 `createAutoClean(ctx)`; 真实模块使用真实 Date.now, 自动清理夹具仍通过 ctx.Date 注入 futureNow; 实测 77/0.
- `test/runall.mjs`: p0fix 移除 shape:true 标记 (仅保留 groupOnly:true); shape 档剩 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck). `test/README.md` 同步.
- `test/dpcheck.mjs`: sliceBetween('expiredCache','cleanOldThumbs') 的右边界改为 'autoCutoffMs' (cleanOldThumbs 已不在 server.js); 实测 dpcheck 109/0.
- `tools/dev/package.mjs` 白名单与 `README.md` 发布清单/程序表加入 `src/auto-clean.js` (src 共 56 文件, 顶层 12 模块).
- 实测 `[实测]`: node --check src/auto-clean.js/server.js/test/p0fix.mjs/test/runall.mjs exit 0; `node test/p0fix.mjs` 77/0; `node test/dpcheck.mjs` 109/0; `runall --tier=quick` 9/9; `packagesmoke` 46/0; `runall --iso --only=p0fix,q06routes` 2/2 (31.7s, q06routes 948/0); `fwlint` 666 文件零全角.
- 仍未完成: shape 档 5 支仍含源码字面量/切片断言 (行为接管验证); D4 GitHub Actions 未实际运行/Node22 未实测; q09-verifier 重新验收; 本轮未重跑完整 gate --full (上次 20:09 轮次 83 支通过, 早于本次 src/auto-clean.js 提取).
## 20. 复跑完整门禁 (2026-12-19 20:56 +08:00): auto-clean 提取后 83 支全部通过

- 命令 `node tools/dev/gate.mjs --full` (src/auto-clean.js 提取,p0fix 移除 shape 标记之后): exit 0, 约 20m40s, 日志 `docs/work/T-20261218-08/gate-full-2026-12-19f.log`, runall `check-2026-12-19T12-34-27.log`.
- 结果: `[gate] node 26.15.0`; quick-static ok 4.8s (9/9); doc ok 4.1s (6/6); package-smoke ok 18.0s (46/0, 含 src/auto-clean.js 白名单 71 文件); iso-full ok 1239.7s: `COUNTS selected=83 passed=82 failed=0 skipped=1` (唯一 skipped p1check 无 LS_PASS 按设计); `[gate] done failed=0`.
- 关键套件: dpcheck 完成, sethash 9/0, setwrite 50/0, p0fix 77/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 112/0, cachepolicy 119/0, taskregistry 98/0, serverlifecycle 70/0, sputilcheck 301/0, syncwiringcheck 40/0, syncgatecheck 31/0, syncaliascheck 58/0, q06routes 948/0, q07behavior 125/0, q10ui 13/0, q09modules 38/0, packagesmoke 标记通过.
- 说明: full 档 83 支; 默认档 64 支 (不含 groupOnly/device/shape); shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck); p0fix 为 groupOnly 且已无切片, 不再在 shape 档.
- 仍未完成: shape 档 5 支行为接管验证; D4 GitHub Actions 未实际运行/Node22 未实测; q09-verifier 尚未重新验收; Q-10/Q-05/Q-06/Q-07 剩余项.
## 21. 独立复验尝试受阻 (2026-12-19 21:10 +08:00)

- 两次请求独立验证子代理对 T-20261218-08 进行重新验收 (q09-verifier 发消息续跑, 以及新起 q09-reverify 子代理), 均因外部模型配额/限流失败未完成 (QUOTA 429 / 402), 未产生新 verdict; `docs/work/T-20261218-08/verdict.md` 仍是 19:10 的 rejected 原判, 不得改写为通过.
- 当前状态: Q-09 修补已完成 D1/D3/D4 部分/D5 部分/D2 (trimplan/admit/p0fix 迁移真实模块, shape 档 5 支), 最新完整门禁 gate-full-2026-12-19f.log exit 0 (83 选中 82 通过 1 skip p1check, gate done failed=0); 仍需独立验证者重新验收, 受配额限制暂时无法执行, 已在 status/batch2-progress/current-summary 记录.
- 2026-12-19 21:15 续记: 本轮又尝试更换子代理提供方重新验收 (deepseek-account/deepseek-flash -> ACCOUNT_QUOTA 402; ofm/loomy/deepseek-v4.1-flash-1214 -> RATE_LIMIT 429), 均未启动完成; `docs/work/T-20261218-08/verdict.md` 仍为 19:09:46 写入的 rejected 原判 (16797 字节, 未改写), 独立复核暂受外部模型配额限制, 恢复后需重新派发.
## 22. 独立复验通过 (2026-12-19 21:20 +08:00)

- 子代理 `q09-reverify4` (workbuddy-global/deepseek-v4.1-flash-sg) 完成独立复验并覆盖写入 `docs/work/T-20261218-08/verdict.md`: 结论 `accepted with notes` (接受, 附注); 原 19:10 rejected 记录已在文中注明为前次结论.
- 复验逐项: D1 PASS (package scripts quick/iso/full/device/live/shape, p1check device:true, 默认档 64 支, JSON registered/excluded 正确); D2 PASS (附注: trimplan 71/0, admit 21/0, p0fix 77/0 均用真实 createCachePolicy, p0fix 另用 createAutoClean, 无 sliceFn/new Function 实调用; shape 档 5 支仍含 658/CRLF/源码字面量, 默认档另有 6 支与 dpcheck 用 new Function 抽取源码); D3 PASS (gate --full 为 --iso --tier=full, gate-full-2026-12-19f.log 与 JSON 一致 selected=83 passed=82 failed=0 skipped=1 p1check 按设计, gate done failed=0); D4 WARN (.node-version 26.15.0 与本地一致, .gitattributes 已补 vbs/binary; GitHub Actions 未实跑, Node 22 未实测, gate.yml 注释称 Node22 与实际不一致); D5 PASS 附注 (README src 56 文件一致; test/README/status/report 小瑕疵).
- 复验后修补附注瑕疵: test/README.md 两处字面 `\n` 改为真实换行, default 档描述补 shape; tools/dev/gate.mjs 头部注释改为 Node>=22 本地验证 26.15.0; .github/workflows/gate.yml 注释改为 quick/doc/package-smoke 不等同 gate --full; status.md 状态头改为 accepted with notes 并更新未解决事项/下一步; report.md 顶部当前章节指向 14-21 节.
- 仍未完成/跟踪 (复验附注不阻塞接受): shape 档 5 支仍源码形状断言; 默认档 6 支 (admcrypto/mkvfuzz/mkvread/mkvseek/mkvtime/themelint) 与 dpcheck 仍 new Function 抽取源码; GitHub Actions 未实际运行; Node 22 未实测; 未做迁移故障注入对照; p1check 无 LS_PASS 按设计跳过.
- 实测 `[实测]`: 复验子代理独立运行 runallscore 71/0, q09modules 38/0, packagesmoke 46/0, trimplan 71/0, admit 21/0, p0fix 77/0, runall --tier=quick 9/9, fwlint 666 零全角; 其未重跑 20 分钟全量, 核对上一轮 gate-full-2026-12-19f.log 与 JSON. 本轮文档修改后再次 `node test/fwlint.mjs` 666 文件零全角.
## 23. 环境准备实测 (2026-12-20 02:55 +08:00, lead)

- Node 22 独立安装: 官方 zip `https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip` 下载到 `%TEMP%`, SHA256 核对为 `4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366` (与 SHASUMS256.txt 一致); 解压到 `C:\Users\CyLin\tools\node-v22.24.0-win-x64`, 未改动系统 `C:\Program Files\nodejs` (仍为 v26.15.0). winget 中也有 `OpenJS.NodeJS.22` 22.24.0, 本次用 zip 以免影响系统 Node.
- Node 22.24.0 实测 (使用 `C:\Users\CyLin\tools\node-v22.24.0-win-x64\node.exe`): `node test/runall.mjs --tier=quick` -> selected=9 passed=9 failed=0 skipped=0 (5.0s); `node test/runall.mjs --only=doc` -> selected=6 passed=6 failed=0 skipped=0 (4.3s); `node test/packagesmoke.mjs` -> 通过 46 / 失败 0 / 跳过 0 (18.1s). 未在 Node 22 下跑 gate --full 全量. A1 的 Node 22 实测部分由外部受限改为已实测(quick/doc/packagesmoke); CI 部分仍受限.
- 模拟器: 用 `emulator.exe -avd OnePlus_Ace5 -no-snapshot-save` 静默启动, adb `get-state=device`, `sys.boot_completed=1`; 包 `mark.via` 与 `com.android.chrome` 存在. 因运行本次任务前无设备档运行需求, 已 `adb emu kill` 关闭, 需要跑 p1check 时再启动.
- GitHub: 本机无 gh CLI, 无 remote, 无 token 环境变量; `github.com:443` 直连超时, `api.github.com` 可达, `ssh.github.com:443` 可达 (handshake 成功, 无公钥返回 Permission denied (publickey)). 已生成专用 key `~/.ssh/id_ed25519_lanshelf` (ed25519, 无口令, 仅用于 GitHub) 并写入 `~/.ssh/config` 使 `github.com` 走 `ssh.github.com:443`; 待用户在 GitHub 添加公钥后 `git remote add origin git@github.com:<账户>/<仓库>.git` 并 push 才能触发 Actions.
- 状态文档更新后需重跑 fwlint; 本轮未执行任何 git commit / push.
## 24. GitHub Actions 首次实跑与 CI 修复 (2026-12-20 03:20-03:36 +08:00, lead)

- 推送: 用户明确授权后 `git push -u origin main`, 远端 `git@github.com:CyLin-Cy/LanShelf.git` (SSH 经 ssh.github.com:443, 已生成专用密钥并配置 ~/.ssh/config). 三次提交与运行:
  1. `1afe4a68` (C0 检查点) -> run 50529580981: failure. Quick static tier success, Documentation tier success, Package smoke failure (用时约 5 秒). API 取 job 日志 403 (需 repo admin), check-run annotations 只有 exit code 1.
  2. `b336a9e3` (ci 诊断增强, 把 packagesmoke 失败行通过 `::error::` 注出) -> run 50530246647: failure, 注解给出根因: `Expand-Archive : Cannot find an overload for "ExtractToDirectory" and the argument count: "3"` (GitHub windows-latest 的 PowerShell 5.1 + .NET Framework 没有 3 参重载; 本机 Windows 11 的 PowerShell 5.1 有). packagesmoke 结果 `status=failed reason=解压失败 passed=6 failed=2 total=7`.
  3. `cc8be697` (fix: test/packagesmoke.mjs 解压改用 `[System.IO.Compression.ZipFile]::ExtractToDirectory(zip, dir)` 两参重载; 本机 PS 5.1 与 Node 26 实测 71 files 解压成功含中文 `启动托盘.vbs`, packagesmoke 46/0 本地 Node 26 与 Node 22 各复跑一次均通过) -> run 50530518065: success. 步骤: Set up job/checkout/setup-node/Quick static tier/Documentation tier/Package smoke/Post steps/Complete job 全部 success. 运行页 https://github.com/CyLin-Cy/LanShelf/actions/runs/50530518065 .
- 影响: 上述修复属于 Q-09 第 2 步 packagesmoke 在远端 Windows runner 上的真实可运行性缺陷; 修正后 CI 通过. 副作用备注: workflow 对 actions/checkout@v4 与 actions/setup-node@v4 在 Node 20 弃用警告下由 runner 强制跑在 Node 24, 不影响结果; workflow 仍只跑 quick/doc/package-smoke, 不等同 gate --full.
- Node 22.24.0 实测: 独立 zip 安装到 C:\Users\CyLin\tools\node-v22.24.0-win-x64, quick 9/9, doc 6/6, packagesmoke 46/0 (修复前后均通过). A1 的 CI 实跑与 Node 22 quick 级实测至此完成; Node 22 gate --full 与 A2/A4 仍待.
- 新提交: `7e07c80` (被 amend), `b336a9e3`, `cc8be697`; 推送到 origin main. 本机 git remote 已配置 origin.
## 25. P1 期间 A4 故障注入对照 (2026-12-20 03:45-03:52 +08:00, lead)

对 Q-09 A4 的迁移后真实模块做 5 次故障注入 (均先备份到 %TEMP%\ls-a4-backup, 注入后运行对应套件, 无论结果如何按文件字节原样恢复并核对 hash 与 git diff; 当前 src/cache-policy.js 与 src/auto-clean.js 无未提交改动):

| 注入 | 位置 | 套件 | 结果 |
| --- | --- | --- | --- |
| M1 applyTrim 到 need 后继续循环 | src/cache-policy.js applyTrim `if (left <= 0) break;` | trimplan | 首版改成 `continue` 属等价变异 (left 已 <=0 仍在 break 处), 退出 0/71 通过, 不构成反证; 改为 `if (left <= -1000000000)` 后 trimplan 失败 (exit 1, 如 "只删了 2 个就够 -> 实际 3", "01-不够上限: 删掉个数一致") |
| M2 准入放行条件反向 | src/cache-policy.js admitPlay `if (p.total + need <= capLimit)` 改 `>` | admit | exit 1, 10 通过 / 11 失败 |
| M3 auto-clean 单飞失效 | src/auto-clean.js cleanOldThumbs `if (cleanSweepInFlight)` 短路为 false | p0fix | exit 1, 75 通过 / 2 失败 |
| M4 auto-clean 过期删除判断失效 (漏删) | src/auto-clean.js runAutoClean `if (expiredCache(st.mtimeMs, cutoffMs))` 短路为 false | p0fix 与 q04privacy | 均 exit 0 (未检出: p0fix 单飞夹具无过期文件, 属于覆盖缺口) |
| M4 复测 (新增测试后) | 同上 | 新增 test/autocleanunit.mjs | exit 1, 12 通过中 6 条失败 (removed=0 kept=8 等); 恢复后 12/0 |

- 处置: 为 M4 缺口新增 `test/autocleanunit.mjs` (真实 createAutoClean + 临时缓存树: thumb/cover/play/sub 的过期文件与 .meta 配对删除, 新鲜文件保留, 全部关闭时不再工作, 统计合并, 单条汇总日志), 已登记 runall SUITES; 实测 12/0, 注入 M4 后失败并能恢复.
- 注入 A 行后的恢复核对: 两文件 SHA256 与备份一致, `git diff --name-only -- src/cache-policy.js src/auto-clean.js` 为空.
- 结论: trimplan/admit/p0fix 对上限/清理/准入/单飞类故障有检出能力; auto-clean 过期删除此前无检出能力, 已补测试并通过注入复验. Q-09 A4 的"未做迁移故障注入对照"至此已执行 (trimplan/admit/p0fix), 真实检出缺口如 M4 已修复测试; M4 之外的自动清理统计/配对 .meta 失败路径未逐一注入.
- 2026-12-20 04:14 +08:00 续记: P1 收尾提交 `7f3cd4c9` (Q-05 B1-B4 + Q-09 A4) 推送后 GitHub Actions run 50534687102 结论 success (job gate success: checkout, setup-node, quick static tier, documentation tier, package smoke 各步成功). 详见 T-20261218-11 report 第 13 节.

## 26. P6 续做 (2026-12-20 12:20 +08:00): Q-09 A2/A3 跟踪项增量 - 服务端主题规则提取为真实模块

- 变更: 新增 `src/theme-resolve.js` (CommonJS, 零依赖, 不读 fs/process.env), 导出 `THEME_MODES` 与 `themeResolve(pref, sysLight)` (纯函数: 非法偏好归 auto, light/dark 覆盖系统, auto 跟随 sysLight). `server.js` 顶部 require 解构引用并删除内联声明 (错误页/首屏注入/配置读取/路由分派仍用同名变量). `test/themelint.mjs` 左侧由 "从 server.js 正则抠 THEME_MODES/themeResolve + new Function 求值" 改为 `createRequire` 直接 require 模块; 右侧仍用 vm 执行 `public/index.html` head 内联脚本 (浏览器副本, 无法合并), 10 项对拍保持一致. `tools/dev/package.mjs` RELEASE_FILES 与 README 发布清单加入该模块 (src 64 文件, 顶层 20), `test/q09modules.mjs` modNames 加入 theme-resolve (43 项/失败 0).
- 实测: `node test/themelint.mjs` 10 项一致; `runall --tier=quick` 9/9; `runall --iso --only=q06routes,q09modules,packagesmoke,doc` 9/9 (q06routes 948/0, q09modules 43/0, packagesmoke 46/0, doc 6/6); `node test/fwlint.mjs` 694 文件零全角.
- A2/A3 剩余 (未做, 不写成通过): shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 仍按原样保留 shape 标记与源码形状断言; 仍用 new Function 抽取源码的测试: admcrypto (public/index.html 内联防篡改/明文 HTTP 场景的 FBC 浏览器原语, 需改前端脚本结构才能脱离), mkvfuzz/mkvread/mkvseek/mkvtime (server.js ebmlId..probeFile 区间 MKV/MP4/TS 解析器, 体量大且被多处复用), dpcheck (MP4/MKV/字幕/转封装参数的区间切片). E4 的慢盘/网络盘模拟与真实 512MB 注入, 长时多路解码/转码仍未做; Node 22 下 gate --full 未跑. 这些是本轮之后的跟踪余量.
- 最终门禁 o [实测] (2026-12-20 12:22:29-12:43:48 +08:00, 耗时 21m19s/1279s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20o.log`): quick-static ok 4.7s 9/9 (含 fwlint 695 文件零全角, themelint 10 项一致, q09modules 43 项/失败 0); doc ok 4.0s 6/6; package-smoke ok 17.5s (packagesmoke 46/0); iso-full ok 1252.9s COUNTS selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS; 其中 q09modules 43 项/失败 0, q06routes 948/0, setcheck 658/0, admcheck 67/0, q10ui 13/0, logqueue 101/0, searchidxasync 84/0, playservice 41/0, subtitleservice 58/0, thumbservice 42/0, searchservice 71/0, taskregistry 119/0, serverlifecycle 70/0, q08methods 81/0, docacheck 36/0); [gate] done failed=0. 此门禁在 P6 改动 (theme-resolve 增量与文档收尾) 后, C6 提交前运行, 全部通过; C6 提交 `b588faa` (b588faa1e8fc64334a8cdb441ce3df2a86699ba8, chore(Q-09,Q-10): P6 收口 - 主题规则模块化, E5 整体验收与最终门禁 o 记录) 已推送 origin/main; GitHub Actions lanshelf-gate run 50582494057 对该提交 completed/success (2026-12-20 12:47:39 +08:00). 本行由随后的 docs-only 提交补记.

## 27. P6 续做 round 12 (2026-12-20 13:40 +08:00): Q-09 A3 - Matroska/WebM 解析器提取为 src/mkv-parse.js

- 变更: 新增 `src/mkv-parse.js` (CommonJS 工厂 `createMkvParser({ readChunkSync, evictOldest, path, rawPlayable })`), 内容为 server.js 原 `ebmlId..mkvTracks` 区间 (421 行: EBML 工具/SeekHead 两段式/mkvCodecId/mkvReadTracks/mkvTracks/mkvCache/MKV_* 常量) 加 `probeMkv` (25 行) 的逐字提取; 每实例自有 `mkvCache`, 导出 EBML/Seek/轨道/时长函数, probeMkv, mkvTracks, mkvCache 与 MKV_* 常量. `server.js` 删除内联区间与 probeMkv 定义 (删除 450 行/插入 6 行, 净减 444 行 (10342 -> 9898)), 顶部新增 `require('./src/mkv-parse')`, 原位置以真实依赖 `readChunkSync/evictOldest/path/rawPlayable` 创建单一实例并解构 `mkvTracks/mkvCache/probeMkv`; 其余调用点 (mediaTracks, probeFile, trackCache 读取, 运行时 accessor) 未改.
- 测试迁移: `test/mkvfuzz.mjs` (12/0), `test/mkvread.mjs` (26/0), `test/mkvseek.mjs` (35/0), `test/mkvtime.mjs` (31/0) 不再读 server.js 切片或 new Function, 改 `createRequire` 后调用 `createMkvParser` 并注入原桩 (计数 readChunkSync/evictOldest/path/rawPlayable); `test/dpcheck.mjs` 的 Matroska 纯函数 (readEbmlUint/mkvReadTracks/mkvTrackSpots/mkvCodecId/mkvHeaderDuration) 改 require 真实模块, 删 `once('function mkvTracks')`, `riffDuration..flvDuration` 区间右边界由 probeMkv 改为 probeHeaderOnly (109/0); `tools/dev/mkvprobe.mjs` 与 `tools/dev/mkvmergecheck.mjs` 当前侧同步改真实模块, 后者旧基线侧仍从 git a5fa86c 切片.
- 白名单与文档: `tools/dev/package.mjs` RELEASE_FILES 与 README 发布清单加入 `src/mkv-parse.js`, README src 计数 64 -> 65, 顶层 20 -> 21; `test/q09modules.mjs` modNames 加入 mkv-parse (43 -> 44 项, 失败 0); ARCHITECTURE 模块清单与时间线已同步.
- 实测: mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 109/0; `runall --iso --only=mkvseek,mkvread,mkvtime,mkvfuzz,dpcheck,q09modules,packagesmoke,doc` 13/13 (22.2s, fwlint 696 文件零全角, q09modules 44/0, packagesmoke 46/0); `runall --tier=quick` 9/9; `node test/transcodecheck.mjs` 131/0 (54s); `node --check server.js` 与 `node --check src/mkv-parse.js` 通过.
- 仍未做 (如实记录): admcrypto 仍用 new Function 抽取 index.html 内联 FBC 浏览器原语; dpcheck 除 MKV 纯函数外仍有其他非 MKV 区间切片 (dimsSrc/playSrc/riffDuration 等 new Function); shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 未迁行为测试; Node 22 下 gate --full 未跑.
- 最终门禁 q [实测] (2026-12-20 13:35:54-13:57:13 +08:00, 耗时 21m19s/1279s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20q.log`): quick-static ok 4.7s 9/9, doc ok 3.9s 6/6, package-smoke ok 17.4s (packagesmoke 46/0), iso-full ok 1253.0s COUNTS selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), [gate] done failed=0; fwlint 696 文件零全角, mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 109/0 (直接单跑计数), q09modules 44/0, q06routes 948/0, searchidxasync 88/0, searchservice 71/0, q10ui 13/0, logqueue 101/0. 此门禁在 MKV 解析器提取与文档更新后运行, 全部通过; C8 提交 `5e50c43` (5e50c43b91f9003d7c9139dc2b39a20482dd8bac, refactor(Q-09): Matroska/WebM 解析器提取为 src/mkv-parse.js (A3, P6 续做 round 12)) 已推送 origin/main; GitHub Actions lanshelf-gate run 50588586750 对该提交 completed/success (2026-12-20 13:59:12 +08:00). 本行由随后的 docs-only 提交补记.
- 独立复验 (q09-a3-verifier, 2026-12-20 14:02-14:06): `docs/work/T-20261218-08/verdict-a3-p6.md` 结论 accepted with notes. 独立实测 mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 109/0, q09modules 44/0; 逐字等价核对: src/mkv-parse.js 第 22-442 行与原 server.js ebmlId..mkvTracks 421 行 SHA-256 一致, probeMkv 25 行 SHA-256 一致; 确认 server.js 已无 16 个被迁函数定义, require/实例化/解构接线正确, stats-snapshot 读取 d.mkvCache 经 q09modules 真实启动验证; 独立双工厂实例探针确认 mkvCache 隔离; 核对 gate q 日志计数与文档一致; 核对 RELEASE_FILES 82 项 (src/ 65 项) 与磁盘/README 一致. 附注: (1) server.js 实际删 450 行/增 6 行, 净减 444 行 (原写净减 450 行, 已在 report/status/current-summary 更正); (2) current-summary 原基线把代码基线 C8 与后续 docs-only HEAD 混写, 且把 groupOnly 的 dpcheck 归入默认档, 已在收尾更正; (3) test/dpcheck.mjs 失败提示仍写 riffDuration..probeMkv 已在收尾改为 probeHeaderOnly; server.js 两行旧区段注释已清理; (4) 第 26 节/A3 之前历史表述保留, 以本节为准. 未验证范围: 未重跑完整 gate/quick/transcodecheck/Node 22, 未运行需要真实样本的 tools/dev/mkvprobe/mkvmergecheck, 未对真实 /api/fileinfo MKV 请求, 未联网核实 CI run.
- C9 提交 `6aa92e1` (6aa92e1db13e4b3bbc279061ce6a3720f1b640bd, docs(Q-09,Q-10): P6 续做独立复验 verdict-a3-p6 与 verdict-n1 及附注收尾) 已推送 origin/main; GitHub Actions lanshelf-gate run 50589647898 对该提交 completed/success (2026-12-20 14:11:16 +08:00). 本行由随后的 docs-only 提交补记.

## 28. Node 22 全量门禁 (2026-12-20 14:35 +08:00): A1 残余关闭 - Node 22.24.0 下 gate --full exit 0

- 背景: A1 此前已完成 GitHub Actions 实跑与 Node 22 quick/doc/packagesmoke 实测, 但 `gate --full` 仅在本地默认 Node v26.15.0 (`.node-version`) 下运行, 文档一直如实列为 "Node 22 下 gate --full 未跑".
- 本轮 [实测]: 使用独立安装的 `C:\Users\CyLin\tools\node-v22.24.0-win-x64\node.exe` (v22.24.0) 直接运行 `node.exe tools/dev/gate.mjs --full`; gate.mjs 各阶段子进程使用 `process.execPath`, 因此 quick-static/doc/package-smoke/iso-full 全部在 Node 22.24.0 下执行 (日志首行 `[gate] node 22.24.0`). 未改任何源码/测试/配置, 仅新增本日志与文档记录.
- Node 22 全量门禁 [实测] (2026-12-20 14:14:24-14:35:51 +08:00, 耗时 1287s/21m27s, exit 0, node 22.24.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-20-node22.log`): quick-static ok 5.1s 9/9, doc ok 4.1s 6/6 (fwlint 698 文件零全角, themelint 10 项一致), package-smoke ok 17.6s (packagesmoke 46/0), iso-full ok 1260.1s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), [gate] done failed=0; mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, dpcheck 完成 (直接单跑 109/0), q09modules 44/0, q06routes 948/0, searchidxasync 88/0, searchservice 71/0, q10ui 13/0, logqueue 101/0.
- 结论: A1 的 "Node 22 下 gate --full" 残余已关闭; 本地默认 `node` 与 `.node-version`/GitHub Actions 仍为 v26.15.0 (CI workflow 保持 node-version-file 26.15.0 不变), Node 22 结果是额外兼容性实测. 仍余: Q-09 A2 shape 5 支, admcrypto (默认档唯一 new Function), groupOnly dpcheck 6 处非 MKV 区间切片; Q-10 E4 环境受限项与 listSingle/搜索 O(n)/load 峰值内存采样; Q-07 C-35 open; Q-06 C-30 部分关闭; C-32 open.
- C10 提交 `0278080` (0278080598e2627c9baf65df7d6c7edb836b818c, docs(Q-09): Node 22.24.0 全量门禁 gate --full exit 0 (A1 残余关闭)) 已推送 origin/main; GitHub Actions lanshelf-gate run 50592083771 对该提交 completed/success (2026-12-20 14:39:00 +08:00). 本行由随后的 docs-only 提交补记.

## 29. Q-09 A3 续做 (2026-12-21 03:06 +08:00): admcrypto 与 dpcheck 非 MKV 切片迁移到真实模块

- 背景: P6 后 Q-09 A3 仅完成 themelint (src/theme-resolve.js) 与 MKV 系列 (src/mkv-parse.js); 默认档 admcrypto 仍用 new Function 抽取 index.html 内联 FBC, groupOnly dpcheck 另有 6 处非 MKV 区间 new Function. 本轮在 E4 A4 长时基准运行期间只做小步纯函数提取与 FBC 外置, 不运行完整门禁 (门禁待 A4 完成后单独运行).
- `src/auto-clean.js`: 新增并导出 `expiredCache(mtimeMs, cutoffMs)` 纯函数 (mtime < cutoff); server.js 顶部 require 解构并删除本地定义; dpcheck 改为 require 真实模块 (移除 expiredCache..autoCutoffMs 切片).
- `src/mp4-parse.js`: 新增 CommonJS 模块, 导出 `parseTkhdDims(hdr)` (缓冲长度/version 0|1/16.16 定点宽高/矩阵 90度旋转/越界与畸变判定逐字等价); server.js 顶部 require 并删除本地函数与切片注释; dpcheck 直接 require 并删除 dimsSrc/new Function.
- `src/encoder-probe.js`: 新增 `createEncoderProbe({ execFileSync })` 工厂, 每实例自有 x264Probe Map, 导出 `ffmpegEncoderAvailable(ff, enc)` 与 `reset()`; server.js 创建 encoderProbe 并以 `const ffmpegEncoderAvailable = encoderProbe.ffmpegEncoderAvailable` 接线, `resetFfmpeg()` 改调 `encoderProbe.reset()` (原 x264Probe.clear()); dpcheck 用假 execFileSync 实例化真实工厂, 新增编码器-4b 断言 reset 后重新探测 (109 ->110 条).
- `src/container-duration.js`: 新增并导出 `riffDuration` / `asfDuration` / `flvDuration` (AVI avih 帧时长, ASF Play Duration 减 Preroll, FLV onMetaData duration 启发式) 与 ASF GUID 常量; server.js require 并删除内联 GUID/三函数; dpcheck 直接 require 真实模块.
- `src/cache-policy.js`: 新增并导出 `normalizePathKey(abs)` (slash -> backslash lowercase); server.js 顶部 require, 删除本地定义; dpcheck 直接 require.
- `test/dpcheck.mjs`: 字幕纯函数不再切片 server.js+new Function, 改为 `createSubtitleService` 注入最小桩后调用导出的 normStem/tokenPrefixMatch/safeStem/langTag/isStrictUtf8/srtToVtt/vttNormalize/extSubCachePaths; 清理未使用的 findFn/sliceBetween/SUB_SVC_SRC 等切片助手; 当前 dpcheck 仅剩详情面板 popstate 沙箱 1 处 new Function (109 ->110/0, 新增 encoder reset 断言).
- `public/fbc.js` (默认档 admcrypto 去 new Function): 从 public/index.html 原样抽出 FBC IIFE (SHA-256/HMAC/PBKDF2/UTF8/base64/hex/xor, 注释改为由 test/admcrypto.mjs 直接 require 本模块); 文件为经典脚本 (浏览器顶层 const FBC 供后续主脚本引用) + CommonJS 守卫 `module.exports = FBC`; index.html 删除 171 行内联防篡改块并新增 `<script src="/fbc.js"></script>` (在 sp-stores 之后, 主脚本之前): CRLF 21923 -> 21752, 裸 LF 0;
- server.js: 静态路由增加 `/fbc.js` (serveStatic, text/javascript, no-cache); serveSettings 组装设置页时注入 `<script src="/fbc.js"></script>` (与 sp-util/sp-shell/sp-stores 同列); test/selftest.js 桩服务提供 /fbc.js; `test/admcrypto.mjs` 改 createRequire require 真实模块, 新增 2 条 wiring 断言 (index 不再内联 FBC 且含 script 标签; server 有路由与 serveSettings 注入), 38 ->40/0; `test/packagesmoke.mjs` 关键依赖 18 ->22 项 (新增 mp4-parse/encoder-probe/container-duration/fbc.js) 并新增 /fbc.js 静态请求检查; `tools/dev/package.mjs` 白名单加 4 文件; README src 65 ->68 文件/顶层 21 ->24 并加模块名, public 资产加 fbc.js; `test/q09modules.mjs` modNames 加入 auto-clean/mp4-parse/encoder-probe/container-duration (44 ->48/0); `test/syncaliascheck.mjs` CRLF 基线 21923 ->21752 (删 171 行加 1 行 script), 裸 LF 0.
- 实测 [实测]: `node test/dpcheck.mjs` 110/0; `node test/admcrypto.mjs` 40/0; `node test/q09modules.mjs` 48/0; `node test/autocleanunit.mjs` 12/0; `node test/cachepolicy.mjs` 119/0; `node test/syncaliascheck.mjs` 58/0; `node --check` server.js 与三个新 src 模块及 public/fbc.js 通过; `runall --iso --only=doc,bomlint` 7/7; fwlint 710 文件零全角. 完整门禁与提交/CI 待 A4 长跑结束后补记 (不得先写成通过).
- 仍未做: Q-09 A2 shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 行为化迁移; dpcheck 详情面板 popstate 沙箱 1 处 new Function; Q-09 整体仍 accepted with notes, 不标全部关闭.- 最终门禁 b [实测] (2026-12-21 03:33:24-03:54:47 +08:00, 1282916ms/21m23s, exit 0, node 26.15.0, 日志 `docs/work/T-20261218-08/gate-full-2026-12-21b.log`): quick-static ok 4.7s 9/9, doc ok 4.1s 6/6, package-smoke ok 17.7s (packagesmoke 48/0), iso-full ok 1256.4s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 711 文件零全角; dpcheck 110/0, admcrypto 40/0, q09modules 48/0, syncaliascheck 58/0, q07syncfail 36/0 等全过. 该门禁在 Q-09 A3 改动与未提交 E4 工具/产物工作区同时运行; Q-09 提交仅含源码/测试/README/package/docs, E4 单独提交. 提交/CI 见后续补记.
- 提交与 CI: Q-09 A3 提交 2656f09 (2656f096544a6b647fba072448157e87f03f98d9) 已推送 origin/main; GitHub Actions lanshelf-gate run 50672636669 对该提交 completed/success (2026-12-21 04:01 +08:00). 本行由随后的 docs-only 提交补记.

## 30. Q-09 A2 续做 (2026-12-21 04:25 +08:00): sputilcheck 行为化迁出 shape 档

- 背景: Q-09 A2 shape 档 5 支之一 sputilcheck 仍含文件形态/源码正则/调用点计数/analyze()/parts.json 形状断言. 本轮只做测试现代化, 不改产品代码.
- 变更: test/sputilcheck.mjs 保留第 2-2e 节真实沙箱执行与输出基线 SHA-256 对拍 (60 个顶层名字, 含数值规格), 删除文件形态正则 (BOM/LF/全角/'use strict' 由 bomlint/fwlint 体检覆盖), 删除源码函数/const 定义正则,index.html 不再定义,spEsc 等调用点计数,analyze() 658 与 parts.json 形状断言; 新增第 3 节运行期 API/纯度行为 (vm.runInContext typeof 所有迁出名字, SP_NUM_SPECS 可读, prettyName/spEsc 抽样, 无 DOM/SP 沙箱可执行). 测试数 301 ->104/0 (基线对拍为批量 SHA 断言, 原 301 中大部分为逐项形状).
- 档位: test/runall.mjs 的 sputilcheck 移除 shape:true, 回到默认档 (默认档 65 支, shape 档剩 4 支: setcheck/syncwiringcheck/syncgatecheck/syncaliascheck); test/README.md 同步当前档位与 packagesmoke 48 项/q09modules 48 项.
- 实测 [实测]: node test/sputilcheck.mjs 104/0; runallscore 71/0; runall --iso --only=doc,bomlint 7/7; fwlint 711 文件零全角; 完整门禁 c (gate-full-2026-12-21c.log, 2026-12-21 04:02:50-04:24:13 +08:00, 1283383ms/21m23s, exit 0, node 26.15.0): quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full 1256.7s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 711 文件零全角, sputilcheck 104/0 随全量通过. 提交/CI 见后续补记.
- 仍未做: Q-09 A2 剩 4 支 shape 档 (setcheck/syncwiringcheck/syncgatecheck/syncaliascheck); dpcheck 详情面板 popstate 沙箱 1 处 new Function; Q-09 整体保持 accepted with notes.
- 提交与 CI: Q-09 A2 sputilcheck 提交 5868443 (5868443b79152c5f936846af717dba8393d7e780) 已推送 origin/main; GitHub Actions lanshelf-gate run 50675610242 对该提交 completed/success (2026-12-21 04:26 +08:00). 本行由随后的 docs-only 提交补记.

## 31. Q-09 A2 续做 (2026-12-21 05:57 +08:00): SyncGate / SyncWiring 工厂化迁出 shape 档

- 产品改动: public/sp-shell.js 新增并导出 createSyncGate(getAdmin) 与 createSyncWiring(renderImpl) 工厂. createSyncGate 每次调用动态读取 getAdmin 并布尔化, 缺 getAdmin 抛 TypeError; createSyncWiring 校验 9 个渲染依赖均为函数 (缺失即 TypeError 并点名), 返回固定 8 键 render (cache 依次调 spRenderCache/spRenderThumb) 与 7 键 containers (每实例独立数组), 行为与原内联对象一致. public/index.html 把内联 SyncWiring/SyncGate 对象替换为 createSyncWiring({...函数引用}) 与 createSyncGate(() => SP.admin) 调用; CRLF 21752 -> 21735, 裸 LF 0; 顶层函数仍 658.
- 测试改动: test/syncgatecheck.mjs 重写为真实模块行为测试 (9/0: 动态角色读取/布尔化/每次调用重新询问/实例隔离/缺失依赖 TypeError); test/syncwiringcheck.mjs 重写为真实模块行为测试 (24/0: render 8 键同名同序/containers 7 键值/render 委托序列/依赖校验/实例隔离与容器不串); test/synclive.mjs 的 folders 接线静态断言改为工厂调用形态; test/runall.mjs 移除 syncwiringcheck/syncgatecheck 的 shape:true 并更新说明 (默认档 67 支, shape 档剩 setcheck/syncaliascheck 2 支); test/README.md 同步; test/syncaliascheck.mjs CRLF 基线 21752 -> 21735 (58/0).
- 实测 [实测]: syncgatecheck 9/0; syncwiringcheck 24/0; synclive 120/0; q07behavior 125/0; q07syncfail 36/0; syncaliascheck 58/0; sputilcheck 104/0; fwlint 711 文件零全角; 完整门禁 d (gate-full-2026-12-21d.log, 2026-12-21 04:29:38-04:50:59 +08:00, 1281439ms/21m21s, exit 0, node 26.15.0): quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full 1255.3s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 711 文件零全角. 提交/CI 见后续补记.
- 仍未做: Q-09 A2 剩 2 支 shape 档 (setcheck/syncaliascheck); dpcheck 详情面板 popstate 沙箱 1 处 new Function; Q-09 整体保持 accepted with notes.
- 提交与 CI: Q-09 A2 SyncGate/SyncWiring 提交 15f8057 (15f8057bfc30ec0283cae915ef96fdc38dbb664f) 已推送 origin/main; GitHub Actions lanshelf-gate run 50685331708 对该提交 completed/success (2026-12-21 06:00 +08:00). 更早 docs-only 2d86db6 的 CI run 50675755038 success. 本行由随后的 docs-only 提交补记.

## 32. Q-09 A2 续做 (2026-12-21 06:24 +08:00): SyncBus 工厂化, syncaliascheck 行为化

- 产品改动: public/sp-stores.js 新增并导出 createSyncBus() 工厂, 返回独立普通对象 (14 个字段同名同序与初值同 T-19 基线: specs/gen/timer/tickMs/dedup/testFreeze/conn/connState/stopped/connSeq/retryMs/retryTimer/renderQ/dirtyAt). public/index.html 把内联 SyncBus 字面量替换为 `const SyncBus = createSyncBus();`; CRLF 21735 -> 21720, 裸 LF 0; 行为等价.
- 测试改动: test/syncaliascheck.mjs 重写为真实模块行为测试 (11/0: createSyncBus 导出/14 键同名同序/初值 JSON 逐字基线/普通可扩展对象/嵌套对象初值/SSE 初值/两次调用独立/嵌套不共享/修改隔离); 不再读取 index.html 或扫描源码旧名/CRLF/analyze/658. test/q07behavior.mjs 增加 3 条真实 Chrome 断言 (SyncBus 运行期 14 键同名同序; SP 不再持有 sync 别名且 SP !== SyncBus; SyncBus 为可扩展普通对象), 125 -> 128/0. test/runall.mjs 移除 syncaliascheck 的 shape:true 并更新说明 (默认档 68 支, shape 档仅剩 setcheck 1 支); test/README.md 同步.
- 实测 [实测]: syncaliascheck 11/0; q07behavior 128/0; q07stores 70/0; q07syncfail 36/0; fwlint 711 文件零全角; 完整门禁 e (gate-full-2026-12-21e.log, 2026-12-21 06:01:17-06:22:39 +08:00, 1282679ms/21m23s, exit 0, node 26.15.0): quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full 1256.2s selected=92 passed=91 failed=0 skipped=1 (唯一 skipped p1check 按设计无 LS_PASS), gate done failed=0; fwlint 711 文件零全角. 提交/CI 见后续补记.
- 仍未做: Q-09 A2 仅剩 setcheck 1 支 shape 档 (大文件静态断言拆分/行为化); dpcheck 详情面板 popstate 沙箱 1 处 new Function; Q-09 整体保持 accepted with notes.
- 提交与 CI: Q-09 A2 SyncBus 工厂化提交 aa02a9b (aa02a9b02a6ca316f22bb2b3adb7a062cbd0124d) 已推送 origin/main; GitHub Actions lanshelf-gate run 50688094302 对该提交 completed/success (2026-12-21 06:26 +08:00). 更早 docs-only bdcd5a5 的 CI run 50685465359 success. 本行由随后的 docs-only 提交补记.
