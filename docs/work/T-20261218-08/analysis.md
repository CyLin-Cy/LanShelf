# T-20261218-08 (Q-09) 只读分析

状态: analysis

分析者: analyst-q09

基线提交: `a15d1c7a8066651821a838ce5bad87adabedf82b`

分析时间: 2026-12-18 (Asia/Shanghai)

范围: 只读静态核对 Q-09 现状, 审查发布清单, `package.json`, `test/runall.mjs`, 源码形状断言分布, Node 版本声明, 打包与托盘依赖, 并给出六步落地设计. 本阶段未启动服务, 未运行全量测试或任何需要端口的测试, 未修改产品, 测试, 当前契约或其他任务包. 仅写入本文件和更新本任务包 `status.md`.

证据口径: `[实测]` 表示实际执行过命令或测试; 本文件中的 `[实测]` 均指只读静态统计命令 (node -e / Select-String / Get-FileHash) 或 git 查询, 不是产品测试运行结果; `[读码]` 表示只读当前源码; `[推断]` 表示由前两者推导, 未运行验证; `[文档]` 表示转述计划, 任务包或旧文档.

## 1. 计划 Q-09 与当前仓库对照

计划来源: `C:\Users\CyLin\Desktop\12.18\LanShelf-关键问题整改方向与目标计划-2026-12-18.md` 第 229-251 行 (Q-09 现状与整改方向) 和第 314 行 (六步拆分) `[文档]`. 计划把 Q-09 拆成六步, 对应第 229-243 行的九条整改方向; 六步分别是发布清单与白名单打包, 解压 smoke, 三档位与统计/skip/live 隔离, 形状断言迁移, 关键模块真实加载/HTTP, Node 版本与 CI/发版门禁 `[文档]`.

| 计划候选事实 | 当前仓库证据 | 结论 |
| --- | --- | --- |
| README 发布清单漏 `src/` 和 `tray-supervisor.ps1` | `README.md:79` 发布打包清单只列 `server.js` `package.json` `tray.ps1` `启动托盘.vbs` `public/` `tools/` `README.md`; `README.md:37` 程序文件表已有 `tray-supervisor.ps1`; `server.js:35-39` require 5 个 `./src/*` 模块; `tray.ps1:372` dot-source `tray-supervisor.ps1` | [读码] 确认漏项, 按清单打包会导致服务 require 失败和托盘 dot-source 失败 |
| `runall.mjs` 登记 68 个套件, 默认只选 56 个, 12 个 `groupOnly` | 静态解析 `test/runall.mjs` 的 `SUITES`: 68 个 `id`, 12 个 `groupOnly: true`, 默认 56 个; 12 个为 `trayhealthcheck`, `dpcheck`, `sethash`, `setwrite`, `p0fix`, `p0gate`, `p1lock`, `configstore`, `sessionstore`, `cachepolicy`, `taskregistry`, `serverlifecycle` | [实测-静态] 确认; `p0gate` 的 id 与文件名 `p0-gate.mjs` 不同, `--only` 只认 id |
| 92 个测试文件提及按环境跳过, 退出码 0 被算通过 | `test/` 根目录 106 个 `.mjs/.js` (不含 `runall.mjs`) 中 92 个含 `if (process.env.NODE_TEST_CONTEXT)` 后打印 `SKIP` 并 `exit(0)`; 68 个已登记套件中 56 个有该守卫; `runall.mjs:633` `r.pass = r.code === 0`, `runall.mjs:653-655` 只输出通过数/总数, 没有 skipped 计数 | [实测-静态] 确认; 运行期条件跳过同样以 0 退出, 见第 3.4 节 |
| 测试大量固定函数数, CRLF, 注释文本和源码片段 | `setcheck.mjs` 7387 行, 含 249 处 `HTML_SRC`, 42 处 `CSS_SRC`, 12 处 `SRV_SRC`, 8 处 `UTIL_SRC` 引用; `sputilcheck.mjs` 固定 `analyze()` 658 与 `parts.json` 658/72/325/261; `syncaliascheck.mjs` 固定 CRLF 21729 与 658; `syncgatecheck.mjs`/`syncwiringcheck.mjs` 钉源码定义和函数体; `dpcheck.mjs` 7 处 `new Function`, `mkv*` 4 支从 `server.js` 切片 | [读码] + [实测-静态] 确认, 分布见第 4 节 |
| `package.json` 声明 Node `>=18`, 测试实际用 Node 20.11+ 的 `import.meta.dirname` | `package.json:8-10` `"engines": {"node": ">=18"}`; 49 个文件使用 `import.meta.dirname` (47 个 `test/` 根脚本 + 2 个 `tools/dev/*.mjs`); 另有 64 个测试/工具文件使用全局 `new WebSocket`; 本机 `node -v` 为 `v26.15.0`, `npm -v` 为 `11.21.3` | [实测-静态] 声明不实; 实际最低要求至少 Node 22 (`import.meta.dirname` 需 20.11+, 全局 `WebSocket` 需 22+), 见第 5 节 |
| 无 CI 与发版脚本 | 仓库根无 `.github/`, `.node-version`, `.gitattributes`; `tools/dev/` 只有 `gen-anchors.mjs`, `gen-map.mjs`, `mkvmergecheck.mjs`, `mkvprobe.mjs`, `parts.mjs`, `sections.mjs`, `snapshot-diff.ps1`, `snapshot.ps1`, 无 package/release 脚本; `package.json:11-24` 只有 start/test/check/check:iso/check:doc/check:fast/check:ui/check:phone/check:folders/check:overlay/check:settings | [实测-静态] 确认 |
| `check:fast` 名不副实 | `package.json:18` `"check:fast": "node test/runall.mjs --only=ui"`; `GROUPS.ui` 有 19 个套件, 含 `setcheck`, `p1check`, `e2e`, `sbrealtime` 等浏览器/实例套件, 不是最轻检查 | [读码] 确认 |
| `--iso` 下 `p1check` 环境设置问题 | `runall.mjs:568-574` 在 `ISO` 下给 `p1check` 设 `P1_BASE=ISO_BASE` (即 `http://127.0.0.1:8790/`), `P1_LOG_DIR=isoLogs`; `p1check.mjs:38` 默认设备可达的局域网地址, `p1check.mjs:187-197` 缺 `LS_PASS` 或 CDP 不通直接 skip 并 exit 0; 回环地址在设备 Chrome 中指向设备自身且会触发本机免密, 不能验证登录链路 | [读码] 确认 |
| 文档把默认 56/56 当全量 | `runall.mjs:388` 默认只取 `!groupOnly`; `runall.mjs:653` 输出 `SUMMARY n/m 通过`; `docs/current/BACKLOG.md:27-36` 记录 12 个 groupOnly 需显式 `--only` 整组另跑 `[文档]`; `test/README.md:118` 仍说 `runall` 只跑需要真实例的套件, 与当前含大量静态/自起实例套件不符 `[读码]` | [读码] + [文档] 确认 |

## 2. 发布清单与运行时依赖

### 2.1 运行时依赖图

| 路径 | 被谁依赖 | 证据 | 发布处理 |
| --- | --- | --- | --- |
| `server.js` | 服务本体; `tray.ps1` 启动 | `tray.ps1:25`, `tray-supervisor.ps1:128-135` | 必带 |
| `package.json` | `npm start` / 版本元数据; 无 dependencies | `package.json:1-25` | 必带 |
| `tray.ps1` | `启动托盘.vbs` 调用; dot-source 监督器 | `启动托盘.vbs:20-21`, `tray.ps1:24-25,372` | 必带 |
| `tray-supervisor.ps1` | `tray.ps1:372` dot-source, 必须同目录 | `tray.ps1:372`, `tray-supervisor.ps1:15-21` | 必带; README 发布清单当前漏 |
| `启动托盘.vbs` | 托盘无窗口启动入口; 开机自启快捷方式目标 | `启动托盘.vbs:18-24`, `tray.ps1:462` | 必带 |
| `public/index.html` | `serveIndex` / `serveSettings` | `server.js:12783,12836-12844` | 必带 |
| `public/app.css` | `/app.css` 与 `/settings` 内联 | `server.js:11235` | 必带 |
| `public/sp-util.js` | `/sp-util.js` 与 `/settings` 插入 | `server.js:11238`, `public/index.html` | 必带 |
| `public/favicon.svg` | `/favicon.ico` 与 `/favicon.svg` | `server.js:11229` | 必带 |
| `public/cue-preview.mp4` | `/cue-preview.mp4` | `server.js:11243` | 必带 |
| `public/cue-preview.vtt` | `/cue-preview.vtt` | `server.js:11244` | 必带 |
| `public/parts.json` | 仅开发期函数归属清单; `server.js` 无引用 | `test/partlint.mjs`, `test/sputilcheck.mjs`; `server.js` grep 无命中 | 可不进发布包; 白名单建议显式排除 |
| `tools/thumb.ps1` | `THUMB_SCRIPT`, PowerShell 缩略图兜底 | `server.js:54,6627` | 必带 |
| `tools/everything/ev-helper.ps1` | Everything 助手 | `server.js:3880-3882,4466` | 必带 (可选功能, 缺则退索引) |
| `tools/everything/Everything64.dll` | Everything SDK; 启动时校验 SHA-256 | `server.js:3881,4342,4351-4357`; 当前文件 SHA-256 `81b5be18126acd2c2b913f8f4a821e476b18393cdd3debd03387c50afd8db88f` 与 `EV_DLL_SHA_EXPECT` 一致 [实测] | 必带 |
| `README.md` | 使用说明, 发布清单声明带上 | `README.md:79,87` | 建议带 |
| `src/config-store.js` | `server.js:35` require | `server.js:35` | 必带; README 发布清单当前漏 |
| `src/session-store.js` | `server.js:36` require | `server.js:36` | 必带; 当前漏 |
| `src/task-registry.js` | `server.js:37` require | `server.js:37` | 必带; 当前漏 |
| `src/server-lifecycle.js` | `server.js:38` require | `server.js:38` | 必带; 当前漏 |
| `src/cache-policy.js` | `server.js:39` require | `server.js:39` | 必带; 当前漏 |

### 2.2 发布排除项

`README.md:79` 排除 `test/`, `logs/`, `.workbuddy/`, `desktop.ini`, `tools/dev/`, `backup/` 及运行时生成表全部文件; 另需排除 `config/`, `test-manual/`, `docs/`, `AGENTS.md`, `PROJECT-MAP.md`, `CHANGELOG.md`, `.git/`, `node_modules/`, `public/parts.json`. `tools/` 不能整目录递归复制, 否则会把 `tools/dev/` 带进发布包; 同理 `public/` 建议逐文件列入白名单, 避免把 `parts.json` 当运行资产. `README.md:30-40` 的程序文件表只列了 `public/index.html` 和 `tools/`, 没列 `src/` 和其余 `public/*`, 需要与发布清单同步修正 `[读码]`.

## 3. `test/runall.mjs` 现状审查

### 3.1 套件与分组

- `SUITES`: 68 个条目, 无重复 id `[实测-静态]`.
- `groupOnly: true`: 12 个, 即 `trayhealthcheck`, `dpcheck`, `sethash`, `setwrite`, `p0fix`, `p0gate`, `p1lock`, `configstore`, `sessionstore`, `cachepolicy`, `taskregistry`, `serverlifecycle` `[实测-静态]`.
- 默认选择 (`runall.mjs:388`): 只取 `!groupOnly`, 即 56 个; 不包含 P0/P1 与 5 个模块回归中的大部分.
- `GROUPS` (`runall.mjs:75-106`): `doc` 6, `ui` 19, `phone` 4, `folders` 2, `overlay` 2, `settings` 8, `sec` 2, `legacy` 3 `[实测-静态]`. 分组 id 均在 `SUITES` 中, 无悬空 id.
- `--only` (`runall.mjs:64,380-390`): 接受套件 id 或分组名, 多个用逗号; 未知项立即报错退出 1; 结果按 `SUITES` 原顺序过滤去重. `--only` 不能选择未登记文件; 例如 `transcodecheck.mjs`, `vresize.mjs`, `faultinject.mjs` 等不在 `SUITES`.
- 未登记脚本: `test/` 根目录 106 个脚本 (不含 `runall.mjs`) 中 38 个未登记, 包含 `transcodecheck.mjs`, `faultinject.mjs`, `logstreamcheck.mjs`, `tmodel-phone.mjs`, `sbdevice14.mjs`, `vresize.mjs`, 以及一批 `sb*` 取证/实验脚本 `[实测-静态]`. 因此 "68 个套件全量" 不等于 "test/ 全部脚本".
- `base: true` 15 个: `setcheck`, `setovroot`, `dlgback`, `guardback`, `mobilecheck`, `mobmenu`, `widecheck`, `p1check`, `sbdeskfull`, `sbrepaint`, `cssvar`, `themedark`, `e2e`, `sbrealtime`, `sethash` `[实测-静态]`. 其中 `setovroot`/`mobmenu`/`widecheck` 实际自起实例不读 `BASE`, `base:true` 让非 ISO 默认运行也触发 `runall.mjs:408-415` 的现成服务存活预检; `sbprobe2` 标 `base:false` 却读取 `BASE` 且默认 `127.0.0.1:8787` (`test/sbprobe2.mjs:33`), 在非 ISO 下不会被注入隔离地址 `[读码]`.

### 3.2 选择, 执行, 统计与退出语义

- `BASE` 默认非 ISO 为 `http://127.0.0.1:8787/`, ISO 为 `http://127.0.0.1:8790/` (`runall.mjs:55-62`). 非 ISO 且选中任一 `base:true` 套件时, 若 8787 不存活直接退出 1 (`runall.mjs:408-415`). 因此当前 `npm test`/`npm run check` 默认依赖真实 8787 和数据目录 `[读码]`.
- 端口预检 (`runall.mjs:431-479`): 从选中套件源码用正则抠端口, ISO 时删除 8787 要求并强制检查 8790/8791; 被占即退出 1. 正则只覆盖现有三种写法, 新套件若用其他写法会漏检 `[读码]`.
- ISO (`runall.mjs:517-562`): 只要带 `--iso` 就无条件启动主实例 (8790) 和 e2e 实例 (8791), 即使 `--only=doc` 只选 6 个静态 lint 也会启动两个服务并占用端口; 两实例使用 `%TEMP%\lanshelf-iso-*` 临时 data/cache/logs/localappdata, 成功结束默认删除, 失败保留, `--iso-keep` 强制保留 (`runall.mjs:494-516`) `[读码]`.
- 子进程执行 (`runall.mjs:564-612`): 串行, `stdio: 'pipe'`, 默认超时 900000 ms, 超时 `child.kill('SIGKILL')` 记 `timeout`; `exit` 后 100 ms 兜底 finish, `close` 正常 finish. 超时只杀直接子进程, 子套件拉起的 Chrome/临时 server 可能成为孤儿进程, 需在套件清理或 runall 超时分支补进程树回收 `[推断]`.
- 结果判定 (`runall.mjs:614-643`): `score()` 用 4 个中文/英文正则抓通过/失败数, 抓不到且退出 0 则标签为 `完成`; `r.pass = r.code === 0`; `baseline` 套件 (当前仅 `commentlint` baseline 0) 按违规数 `<= baseline` 判 pass. 退出码 0 是唯一通过依据, 没有结构化结果, 没有 skipped 状态, 没有失败原因分类 `[读码]`.
- 汇总 (`runall.mjs:645-660`): 输出 `SUMMARY <passed>/<total> 通过`; 失败列出 id; 退出码 1 当且仅当有失败; 没有 `selected/passed/skipped/failed` 四个独立计数, 没有机器可读 JSON 结果 `[读码]`.

### 3.3 ISO 与 `p1check` 问题

`runall.mjs:568-574` 在 ISO 下对所有套件设置 `BASE/SB_BASE/P1_BASE = suiteBase`, 对 `p1check` 也把 `P1_BASE` 设为 `http://127.0.0.1:8790/`; 但 `p1check` 走设备 Chrome CDP (默认 9223, `P1_CDP` 可覆盖), 设备上的 `127.0.0.1` 是设备自己, 且本机回环请求免密, 无法验证登录墙和 SCRAM 链路. 同时 `runall --iso` 未设置 `P1_CDP`; 缺 `LS_PASS` 或 CDP 不通时 `p1check.mjs:187-197` 打印 `[skip]` 并 `process.exit(0)`, 当前 runall 会把它算作通过 `[读码]`.

### 3.4 跳过语义现状

- `NODE_TEST_CONTEXT` 守卫: 92/106 个 `test/` 根脚本在 `node --test` 环境下打印 `SKIP` 并 `exit(0)`; 4 个 `test/lib/*.mjs` 也含同类守卫. 68 个已登记套件中 56 个有该守卫; 未含守卫的 12 个是 `admcrypto`, `mkvseek`, `mkvread`, `mkvtime`, `mkvfuzz`, `tmodel`, `commentlint`, `fwlint`, `tierlint`, `versionlint`, `themelint`, `dpcheck` `[实测-静态]`.
- 运行期条件跳过且退出 0 的已登记套件:
  - `p1check.mjs:187-197`: 缺 `LS_PASS` -> `no-password`, CDP 不通 -> `no-cdp`, 都 `process.exit(0)`.
  - `admui.mjs:147-151`: 没有可用局域网 IPv4 且未指定 `ADMUI_LAN_IP`, 打印 `SKIP` 并 `exit(0)`.
  - `synclive.mjs:64-66`: 没有可用局域网 IPv4 且未指定 `SYNCLIVE_LAN_IP`, 打印 `SKIP` 并 `exit(0)`.
  - `channels.mjs:56-58`: 缺 `ffmpeg`/`ffprobe`, 打印 `SKIP` 并 `exit(0)`.
- 部分段跳过但仍 exit 0:
  - `refusecard.mjs:164`: 找不到 Chrome 时打印 `SKIP 找不到 Chrome, 跳过渲染层`, 其余服务端断言继续.
  - `gracetailcheck.mjs:169`: 找不到 Chrome 时打印 `[SKIP] 找不到 Chrome, 浏览器段略过`.
  - `sbprobe2.mjs:170`: 个别夹具项 `expect:'skip'` 打印 `[SKIP]` 并跳过.
  - `mobmenu.mjs:521`: 面包屑根按钮不存在时打印 `[skip]`.
  - `setcheck.mjs:5394-5418`: 无子目录实例时 `dirDeep.skip` 放行.
- `runall` 不识别上述任何 skip 文本; 只要退出码 0 就计入通过 (`runall.mjs:633,653`). `score()` 对 `SKIP` 套件可能返回 `完成`, 使跳过在汇总里表现为通过 `[读码]`.

### 3.5 `test/README.md` 当前漂移点

- `test/README.md:118-119` 仍说 "`runall` 只跑那几支需要真实例的套件", 与当前 68 个套件 (大量静态/自起实例/单元) 不符 `[读码]`.
- `test/README.md:109-111` 列固定顺序 `setcheck / setovroot / dlgback / guardback / mobilecheck / mobmenu / widecheck / selftest / commentlint`, 与 `SUITES` 实际顺序和内容不符 `[读码]`.
- `test/README.md:74-86` 表格仍给固定秒数; `test/README.md:186` 的隔离说明部分仍写 `p1check` 写死本机日志路径, 而当前 `p1check` 已支持 `P1_LOG_DIR` (T-20261217-01) `[读码]`.
- `test/README.md:121-172` 脚本清单仍把 `transcodecheck` 等未登记脚本与已登记套件混排, 且部分条目描述历史数字/固定分区, 后续改档位时需同步改为按 `SUITES` 与档位生成口径 `[读码]`.

## 4. 源码形状断言分布

判定口径: "形状断言" 指对顶层函数数量, 函数归属清单计数, 源码变量名/字面量/定义文本, 精确 CRLF 行数, 源码切片后 `new Function`/`vm` 求值, 以及为保护源码结构而写的正则断言; 纯行为输出基线 (如 `sputilcheck` 的函数输出 SHA-256) 和通用 lint (`fwlint`, `bomlint`, `commentlint`, `versionlint`) 单独标注. 行号为当前文件读到的位置, 后续会漂移, 长期以符号和路径为准.

| 套件/文件 | 形状断言内容 | 当前证据 | 建议处置 |
| --- | --- | --- | --- |
| `test/setcheck.mjs` | 大量 HTML/CSS/JS/Server 源码字面钉子与浏览器行为混合 | 7387 行; `HTML_SRC` 249 处, `CSS_SRC` 42 处, `SRV_SRC` 12 处, `UTIL_SRC` 8 处; 读 `server.js` 4 次, 读 `index.html`/`app.css`/`sp-util.js`; 例: `setcheck.mjs:3240-3267,3463,6159-6184` | 保留浏览器行为断言; 源码字面钉子逐组迁入重构专用套件; 服务端引擎切换/默认值类钉子改真实 HTTP + 临时数据测试 |
| `test/sputilcheck.mjs` | 固定 `analyze()` 658 函数, `parts.json` 658 与 counts 72/325/261, 旧名字零残留, 源码纯度/接线, 输出 SHA-256 基线 | `sputilcheck.mjs:549-560`; header 固定 60 顶层名字; 22 处 vm 上下文 | 输出基线与行为检查保留; 函数数/parts 计数/顶层名字清单迁入重构专用套件 |
| `test/syncaliascheck.mjs` | `const SyncBus`/`const SP` 源码位置与键序, 旧名全文零残留, 658 函数, CRLF 21729 | `syncaliascheck.mjs:31,90-144` | 整体属于 Q-07 重构守卫, 迁入重构专用套件; 行为面由 `synclive` 与真实浏览器权限测试接管 |
| `test/syncgatecheck.mjs` | `SyncGate` 定义体逐字匹配 CRLF, 17 gate + 2 guard 文本计数, 658 函数, 68 组合 vm 对拍 | `syncgatecheck.mjs:25-36,132` | 源码文本匹配与计数迁入重构专用套件; 68 组合行为对拍可保留为行为测试或改真实浏览器权限矩阵 |
| `test/syncwiringcheck.mjs` | `SyncWiring` 8+7 键, 渲染委托序列, 源码函数体访问, 658 函数 | `syncwiringcheck.mjs:23,100-125` | 迁入重构专用套件; 行为由 `synclive`/设置页真实渲染测试接管 |
| `test/partlint.mjs` | `public/parts.json` 与 `analyze()` 现算函数归属对账; 规则 1/2 硬失败, counts 漂移仅 WARN, 规则 3 仅报告 | `partlint.mjs:42-95` | 属于重构清单守卫, 迁入重构专用套件或转为重构期显式命令; 不作为默认行为门禁 |
| `test/tierlint.mjs` | 拼 `index.html` + `app.css` + `sp-util.js` 源码做按钮/弹窗档位静态对拍 | `tierlint.mjs:38-51` 及后续源码扫描 | 属源码形状/重构守卫; 迁入重构专用套件, 行为面由真实设置页浏览器测试接管 |
| `test/themelint.mjs` | 正则从 `server.js` 抠 `THEME_MODES`/`themeResolve`, 从 `index.html` 抠 head script, `new Function`/vm 对拍 | `themelint.mjs:14-47` | 改真实 HTTP `/` + 真实 head script vm 对拍, 或等模块提取后 require 真实模块; 不再抠源码 |
| `test/admcrypto.mjs` | 从 `index.html` 切出 `FBC` 加密脚本 `new Function` 求值, 与 Node crypto 对拍 | `admcrypto.mjs:24-32` | 从真实 HTTP 响应提取脚本或浏览器行为验证; 至少不读仓库源码文件 |
| `test/dpcheck.mjs` | 7 处 `new Function` 切片求值; 8 次读文件; 读 `server.js` 切片 EBML/媒体/字幕/缓存等纯函数; 同时大量 HTML/CSS 源码钉子 | `dpcheck.mjs:17,43,47,271,323,443,498,620-623,693,742,750` | 纯解析部分改真实 HTTP `/api/probe` 与 `/api/play/plan` 夹具测试, 或等 Q-06 提取真实模块; 详情面板行为改真实浏览器; 源码钉子迁重构套件 |
| `test/mkvseek.mjs` | 从 `server.js` 切 `ebmlId..mkvReadTracks` 区间, `new Function` | `mkvseek.mjs:12-17` | 观察面改真实 HTTP `/api/probe`/`/api/play/plan`; 读字节数/回退路径依赖内部注入, 待 Q-06 提取模块后 require 真实模块; 过渡期仅放重构套件 |
| `test/mkvread.mjs` | 从 `server.js` 切 `ebmlId..tsToMp4`, 注入 `readChunkSync` 计数 | `mkvread.mjs:12` 起 | 同上 |
| `test/mkvtime.mjs` | 从 `server.js` 切 `ebmlId..probeFile`, 注入 `readChunkSync`/`rawPlayable` 桩 | `mkvtime.mjs:17` 起 | 同上 |
| `test/mkvfuzz.mjs` | 从 `server.js` 切 `ebmlId..probeFile`, 截断/取反/超大元素 fuzz | `mkvfuzz.mjs:11` 起 | 异常面改真实 HTTP 对损坏夹具的响应 (不崩溃, 合法错误); 内部不越界读断言待模块提取 |
| `test/trimplan.mjs` | 从 `src/cache-policy.js` 用 `sliceFn` 切 `planTrim`/`applyTrim`/`trimPlayCache`, `new Function` 沙箱 | `trimplan.mjs:37-63,93` | 立即改为 `require('../src/cache-policy.js')` 的 `createCachePolicy` 真实模块, 注入桩/临时目录; 保留 9 用例对拍与 3 条性质 |
| `test/admit.mjs` | 从 `src/cache-policy.js` 切 `admitPlay`, `new Function`; 层 2 已是真实 HTTP 子进程 | `admit.mjs:39-67,189` | 层 1 改真实 `createCachePolicy`; 层 2 保留真实 HTTP 集成 |
| `test/p0fix.mjs` | 混合真实 HTTP 子进程 + `sliceFn` 从 `server.js`/`src/cache-policy.js` 切 `planTrim`/`applyTrim`/`trimPlayCache`/`cleanOldThumbs` | `p0fix.mjs:206-245`; HTTP 主体 50 行起 | 策略函数单元段改真实 `createCachePolicy`; `cleanOldThumbs` 用 HTTP/故障注入或待提取真实模块; 保留 HTTP 回归 |
| `test/configstore.mjs` | 已 require 真实 `src/config-store.js`; 末尾源码独立性断言: 不引用 server 私有全局, server 只薄转发 <=5 行 | `configstore.mjs:16,231-244` | 行为测试保留; 源码独立性断言迁重构套件; 用"把模块复制到无 server.js 的临时目录单独 require"验证边界 |
| `test/sessionstore.mjs` | 已 require 真实 `src/session-store.js`; 末尾源码独立性断言: 不 require server/fs, server 不再直接持有三个 Map | `sessionstore.mjs:16,371-384` | 同上; 保留注入时钟/用户/审计的行为测试 |
| `test/cachepolicy.mjs` | 已 require 真实 `src/cache-policy.js`; 末尾源码断言: 不 require server, 不定义注入依赖, server 不再定义策略实现 | `cachepolicy.mjs:17,346-356` | 同上; 保留真实模块行为测试 |
| `test/taskregistry.mjs` | 已 require 真实 `src/task-registry.js`; 当前未见源码形状断言 | `taskregistry.mjs:15` | 保留, 作为真实模块测试样板 |
| `test/serverlifecycle.mjs` | 已 require 真实 `src/server-lifecycle.js`; 末尾源码断言: 不 require server, 不定义注入依赖, server 不再定义 `beginShutdown`/`draining` | `serverlifecycle.mjs:15,210-221` | 行为测试保留; 源码断言迁重构套件 |
| `test/trayhealthcheck.mjs` | 真托盘行为 + 对 `tray.ps1`/`tray-supervisor.ps1` 源码文本断言 (SupUi 五键, Alert 实参顺序, dot-source, 13 函数不重复) | `trayhealthcheck.mjs:75-215` | 真托盘段保留; 源码文本钉子迁重构套件或改为 PowerShell 反射/调用行为验证 |
| `test/commentlint.mjs` | 注释八类规则: 全角, 本机路径, 片名, 已删菜单名, 行号锚点, 空头引用, 路径不存在, 标识符不存在; baseline 0 | `commentlint.mjs` 头部; `runall.mjs:320` | 保留为 doc/fast lint; 注意清理注释若删掉被引用函数名会触发"标识符不存在", 需同步改注释; 不属于函数数/CRLF 类重构钉子 |
| `test/fwlint.mjs`, `test/bomlint.mjs` | 全项目全角零容忍; 文本文件 BOM 检查 (ps1 例外) | `fwlint.mjs:1-45`; `bomlint.mjs:1-45` | 保留为 doc/fast lint; 本分析文件同样须过 fwlint |
| `test/versionlint.mjs` | 校 `package.json.version` == `server.js` `APP_VERSION`, README 版本串; 读源码行正则 | `versionlint.mjs:32-80` | 保留为发布/doc 门禁; 它保护版本一致性, 不是函数形状钉子 |

统计汇总 (静态扫描): 读 `server.js` 的测试文件 17 个, 读 `index.html` 9 个, 读 `app.css` 4 个, 读 `sp-util.js` 2 个, 读 `src/` 8 个, 使用 `new Function`/`vm` 上下文 14 个, 使用 `sliceFn` 3 个 (`trimplan`, `admit`, `p0fix`), `dpcheck` 另有 `sliceBetween` 同类切片, 仅 5 个套件直接 `require` 真实 `src/*` 模块 (`configstore`, `sessionstore`, `cachepolicy`, `taskregistry`, `serverlifecycle`) `[实测-静态]`.

## 5. Node 版本声明与实际工具链

| 项目 | 当前证据 | 结论 |
| --- | --- | --- |
| 声明 | `package.json:8-10` `"engines": {"node": ">=18"}`; README 行 35 只说 Node 版本要求; 无 `.node-version` | [读码] 声明 `>=18` 与代码不符 |
| `import.meta.dirname` | 49 个文件使用: 47 个 `test/*.mjs` + 2 个 `tools/dev/*.mjs`; Node 20.11+ / 21.2+ 才提供 | [实测-静态] 仅此一项即要求 Node >=20.11 |
| 全局 `WebSocket` | 64 个测试/工具文件使用 `new WebSocket(...)` 连接 CDP; Node 22 起全局 WebSocket 稳定可用 (Node 20 无默认全局, Node 21 曾为实验/默认开启) | [实测-静态] 实际最低要求至少 Node 22 |
| 其他 API | 测试大量使用 `fetch`/`AbortSignal.timeout` (Node 18+), `fs.cpSync` (Node 16.7+); `import.meta.dirname` 与 `WebSocket` 是更高的硬门槛 | [读码] |
| 本机实际 | `node -v` = `v26.15.0`, `npm -v` = `11.21.3` `[实测]`; README 示例日志出现 `v24.21.0`; `test/README.md` 历史记录出现 `v22.22.2` `[文档]`; `tray.ps1` 注释记录不同启动方式可能拿到不同 Node 版本 `[读码]` | 工具链多版本并存, 需要统一声明和门禁 |
| `.gitattributes` | 当前不存在; `git ls-files --eol` 显示 `public/index.html` i/crlf w/crlf, `tray.ps1`/`tray-supervisor.ps1` i/crlf w/crlf 且带 BOM, `server.js`/`app.css`/`sp-util.js`/`README.md` 为 lf; `core.autocrlf=false` `[实测]` | 加 `.gitattributes` 必须显式保留 `public/index.html` 和 `*.ps1` 的 CRLF 以及 BOM 文件语义, 二进制 DLL/mp4 标 binary; 否则会与当前 CRLF 形状钉子和 PowerShell 5.1 BOM 要求冲突 |

建议: `engines.node` 改为 `>=22` (若需限制未来大版本可写 `>=22 <27` 并在门禁检查); `.node-version` 固定到实际验证过的 LTS 具体版本 (例如 22.22.2 或 24.21.0, 由 lead 选择后以实测为准), CI 用 `actions/setup-node` 的 `node-version-file: .node-version`; 本地发版门禁启动时打印并校验 `node -v` 与声明范围. 当前本机 v26.15.0 只作为运行环境证据, 不直接作为发布声明. [推断]

## 6. 设计方案

### 6.1 白名单打包脚本 (`tools/dev/package.mjs`)

目标: 只按白名单复制, 不靠排除表; 输出目录和 zip 的内容与清单逐项可核对; 缺任何必需文件立即失败.

白名单常量 `RELEASE_FILES` 建议:

- 根: `server.js`, `package.json`, `tray.ps1`, `tray-supervisor.ps1`, `启动托盘.vbs`, `README.md`
- `public/`: `index.html`, `app.css`, `sp-util.js`, `favicon.svg`, `cue-preview.mp4`, `cue-preview.vtt` (不含 `parts.json`)
- `tools/`: `thumb.ps1`, `everything/ev-helper.ps1`, `everything/Everything64.dll`

脚本行为建议:

1. 读取 `package.json.version`, 校验 `server.js` 的 `APP_VERSION` 与之一致 (可复用 `versionlint` 规则), 生成输出名 `lanshelf-<version>`.
2. 逐项检查源文件存在且为普通文件; 计算字节数和 SHA-256; 输出 manifest 到 `dist/lanshelf-<version>.manifest.json` (或指定 `--out` 目录的同级, 不放进运行目录).
3. 检查 `Everything64.dll` SHA-256 与 `server.js` 的 `EV_DLL_SHA_EXPECT` 一致; 检查 `server.js` 中 `require('./src/...')` 的目标均在白名单 (静态解析或由 smoke 真实启动兜底); 检查 `tray.ps1` dot-source 的 `tray-supervisor.ps1` 在清单中.
4. 清空并重建 staging 目录, 只复制白名单文件; 复制后遍历 staging 目录, 断言实际文件集合恰好等于白名单 (无 `tools/dev`, 无 `parts.json`, 无 `config`, `logs`, `test`, `docs`, `backup`, `desktop.ini` 等).
5. 可选 `--zip`: 在 Windows 上用 `Compress-Archive` 或 `tar.exe -a -c -f` 生成 zip; 需验证中文文件名 `启动托盘.vbs` 解压后字节一致. 若 zip 编码在目标环境不可靠, 发布目录模式作为主产物, zip 作为额外验证项.
6. CLI: `node tools/dev/package.mjs --out <DIR> [--zip] [--keep-stage]`; 默认输出到 `dist/`; 退出码 0 成功, 非 0 失败并打印缺失/多余文件. 脚本自身在 `tools/dev/`, 发布包不包含它. 若默认输出 `dist/`, 需在 `.gitignore` 增加 `dist/` (该文件不在任务包允许清单, 需 lead 批准或默认输出到已被忽略的 `test-manual/release/` 或 `%TEMP%`) [推断].

### 6.2 解压后 smoke (`test/packagesmoke.mjs`)

定位: 发布门禁专用套件, 可在 `check:release` 中直接调用, 也可注册为 `tier: 'release'` 套件以复用结构化统计; 只依赖 Node 与 Windows PowerShell 5.1, 不依赖 Chrome/ffmpeg.

建议步骤:

1. 调用 `tools/dev/package.mjs --out <tmp>/release` (或对传入 `--dir` 的已解压目录执行); 若带 `--zip`, 再解压到全新 `<tmp>/unpacked` 并对解压目录执行后续步骤, 验证 zip 可用.
2. 清单核对: 必需文件存在; 禁止文件不存在; `server.js` 可被 Node 解析 (`node --check`); `tray.ps1`/`tray-supervisor.ps1` 可由 Windows PowerShell 5.1 `Parser::ParseFile` 解析; `Everything64.dll` 哈希匹配.
3. 直接启动解压目录的 `server.js`: 用空闲临时端口, `HOST=127.0.0.1`, `PORT=<free>`, `LANSHELF_DATA=<tmp>/data`, `LANSHELF_CACHE=<tmp>/cache`, `LANSHELF_LOG_DIR=<tmp>/logs`, `LOCALAPPDATA=<tmp>/localappdata`, `BROWSE_ROOT=<tmp>/browse`, `SEARCH_ENGINE=index`, `SHARP_DISABLE=1`; 等待端口就绪 (轮询 HEAD/GET, 超时失败); 检查子进程退出码/日志.
4. HTTP 断言: `GET /` 200 且含页面标记 (如 `<!DOCTYPE html>` 和 `#setPage`/设置分区); `GET /settings` 200 且含设置页标记; `GET /app.css`, `/sp-util.js`, `/favicon.svg`, `/cue-preview.vtt`, `/cue-preview.mp4` 返回 200 (可加 Range 检查); `GET /api/config` 200 且 `version` 等于 `package.json.version`; 确认响应未引用缺失静态资源. 可选 `GET /api/thumb` 不强制 (依赖缩略图引擎).
5. 停止直接启动的 server (优先 `/api/shutdown` 或 kill 进程树), 确认端口释放.
6. 托盘 smoke: 在解压目录启动 `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File <unpacked>/tray.ps1`, 环境: `PORT=<另一个空闲端口>`, `LANSHELF_NODE=<process.execPath>`, `TRAY_NO_ERROR_POPUP=1`, `TRAY_EXIT_AFTER_SECONDS=10` (可选 `TRAY_SELFTEST=1`), `LANSHELF_DATA/CACHE/LOCALAPPDATA/BROWSE_ROOT/SEARCH_ENGINE/SHARP_DISABLE` 指向临时目录; 等待端口通; 访问 `/` 与 `/settings` 200; 读 `<unpacked>/logs/tray.log` 确认 `node (LANSHELF_NODE): ...` 与 `已启动 node (PID ...)`; 等待托盘退出 (或到点退出), 确认日志含 `托盘已退出`, 端口释放, 拉起的 node PID 不存在. 托盘会在解压目录写 `logs/`, 这是运行时行为, 允许发生在临时解压目录; 不应写回源仓库.
7. 负向验证 (可放在 `test/packagesmoke.mjs --self-test` 或 `test/packagecheck.mjs`): 临时删除 `src/config-store.js` 或 `tray-supervisor.ps1` 后启动应失败, 证明 smoke 能抓到 README 旧清单的缺文件错误.
8. 输出结构化结果: `##LS_RESULT## {"status":"passed|failed|skipped","reason":"...","checks":...}`; 退出码 0/1/2 按第 6.3 节协议.

注意: 托盘 smoke 需要桌面会话/WinForms 可用; 在无交互会话的 CI runner 上可能失败, 此时应记为 failed/skipped 并明确原因, 不能用直接 `node server.js` 代替托盘验证. 现有 `trayhealthcheck.mjs` 已证明 `TRAY_EXIT_AFTER_SECONDS` 与 `powershell.exe -File tray.ps1` 路径可行 [读码] + [文档].

### 6.3 三档位入口与 selected/passed/skipped/failed 统计

#### 6.3.1 套件元数据

在 `SUITES` 条目增加元数据 (保留 `id`, `file`, `note`, `base`, `groupOnly` 兼容):

- `tier`: `'fast' | 'iso' | 'device' | 'refactor' | 'live'` 或 `tiers: [...]`; `groupOnly` 不再等同于"不属于全量".
- `requires`: 如 `['chrome']`, `['ffmpeg']`, `['lan']`, `['device-chrome','LS_PASS']`, `['live-8787']`.
- `liveCapable`: 需要现成服务的套件 (原 `base:true` 中真正读 `BASE`/`SB_BASE`/`P1_BASE` 的条目), 供 `check:live` 选择.

档位定义:

| 档位 | 入口建议 | 选择范围 | 环境前提 | 用途 |
| --- | --- | --- | --- | --- |
| 快速开发门禁 | `npm test` / `npm run check` / `npm run check:fast` | 静态 lint 与纯单元/无服务无浏览器套件; 初始可用 `doc` 6 支 + `configstore`, `sessionstore`, `cachepolicy`, `taskregistry`, `serverlifecycle`, `admcrypto`, `mkvseek`, `mkvread`, `mkvtime`, `mkvfuzz`, `trimplan` 等; 具体列表由元数据计算 | 仅 Node; 不依赖真实数据, 不占 8787, 不启 Chrome | 改注释/纯逻辑/模块的快速门禁 |
| 隔离全量门禁 | `npm run check:iso` | 所有已登记且不属于 `device` 的套件, 包含原 12 个 `groupOnly`; 输出 `registered/selected/excluded` 与四个计数 | Node, Chrome (浏览器套件), ffmpeg (部分套件), 空闲临时端口; 无真实数据依赖 | 结构迁移前/发版前全量验证, 隔离模式为默认全量入口 |
| 设备/真机扩展门禁 | `npm run check:device` | `p1check` 及后续登记的 adb/模拟器/真机扩展套件; 显式列出, 不混入 fast/iso 默认 | 设备 Chrome CDP (`P1_CDP`, 默认 9223), `LS_USER/LS_PASS`, 设备可达局域网地址; 模拟器/真机 | 真机登录链路和扩展验证 |
| live 显式门禁 | `npm run check:live` | 需要现成 8787 的套件 (原 `base:true` 中真正使用外部服务的, 如 `setcheck`, `dlgback`, `guardback`, `mobilecheck`, `sbdeskfull`, `sbrepaint`, `cssvar`, `themedark`, `e2e`, `sbrealtime`, `sethash`, `p1check` 若显式指定) | 已有 8787 实例与真实数据; 显式确认 | 只读/手工联调, 不进入默认门禁 |
| 重构形状守卫 | `npm run check:refactor-shape` | 迁移后的源码形状/清单/计数/CRLF/注释文本钉子, 设退出期限 | 无 | Q-06/Q-07 重构期专用, 不作为默认行为门禁 |

说明: 原 `check:fast` 当前指向 `ui` 19 支, 必须改为上述 fast 档位; `check:ui` 保留用于 UI 相关改动; `check:phone`/`folders`/`overlay`/`settings` 保留为定向分组. `npm run check:iso` 仍是隔离全量; `npm test`/`check` 默认改为 fast 安全入口, 不再默认访问 8787. 若 lead 要求 `npm test` 直接等价隔离全量, 只需把 `test`/`check` 指向 `check:iso`, 但会显著拉长日常反馈时间; 建议保持 fast 为默认, `check:iso` 为全量验证入口. [推断]

#### 6.3.2 结构化结果协议

新增 `test/lib/result.mjs` (或等价 helper):

- 每个套件在结束时输出一行 `##LS_RESULT## {json}`; 字段: `status` (`passed|skipped|failed`), `reason` (skip/fail 原因码, 如 `no-chrome`, `no-ffmpeg`, `no-lan`, `no-cdp`, `no-password`, `node-test-context`, `partial:no-chrome`, `timeout`, `assertion-failed`), `passed` (断言数), `failed` (断言数), `skipped` (断言数), `notes`.
- 顶层 `SKIP:` 文本只作兼容兜底, 不再作为唯一依据; 运行期 skip 必须调用 helper, 不允许只 `console.log('SKIP')` 后 `exit(0)`.
- 对当前 68 个套件分两阶段迁移: 第一阶段 runall 解析 `##LS_RESULT##`; 无标记的旧套件按退出码分类, 并对顶层 `^SKIP:`/`^\[skip\]`/`^\[SKIP\]` 输出降级为 `skipped` 或 `partial`; 第二阶段把 `p1check`, `admui`, `synclive`, `channels`, `refusecard`, `gracetailcheck`, `sbprobe2`, `mobmenu`, `setcheck` 等 skip 点全部改为 helper.
- `partial` 语义: 套件有必需断言未执行 (如 Chrome 缺失跳过渲染层) 时 `status: 'skipped'`, `reason: 'partial:<原因>'`, 不计 passed; 仅记录为可选提示的跳过必须在结果中 `notes` 显式声明, 不能吞掉.

#### 6.3.3 runall 统计与退出码

- `selected`: 去重后 `picked.length`; 同时输出 `registered`, `excluded` (带原因, 如 `device:p1check`).
- `passed`: `status === 'passed'`; `skipped`: `status === 'skipped'`; `failed`: `status === 'failed' | timeout | spawn error | nonzero exit`.
- 汇总格式: `SUMMARY tier=<tier> registered=<n> selected=<n> passed=<n> skipped=<n> failed=<n> excluded=<n> duration=<...>`; 逐条 `[skip] <id> reason=<code>`; 同次写 JSON 到 `%TEMP%/lanshelf-check/check-<stamp>.json`, 字段包含每个套件的 `id/status/reason/exitCode/ms/label/assertions` 和日志路径.
- 退出码建议: `0` 仅当 `failed === 0 && skipped === 0`; `1` 当 `failed > 0`; `2` 当 `failed === 0 && skipped > 0` (不完整, 非全绿). 发布门禁只接受退出码 0; 若某档位允许环境性 skip, 必须在档位配置中显式列出允许的 suite id/原因, 否则视为门禁失败. [推断]
- `baseline` 机制: 保留 `commentlint` 的基线 0; 若未来设非零基线, 结果必须标 `baseline` 并在汇总中单独显示, 不能算作无违规通过.
- `score()` 保留用于人类标签, 但不再决定 pass; 结构化 `status` 和退出码决定.

#### 6.3.4 live 与设备隔离

- fast/iso 下对所有选中套件注入 `BASE/SB_BASE` 指向临时实例 (或确保该套件自起实例不读外部地址), 禁止默认落到 8787; 对 `sbprobe2` 这类 `base:false` 却读 `BASE` 的条目修正元数据或改为自起实例.
- `check:live` 才允许 `BASE` 默认 `http://127.0.0.1:8787/`; 运行前显式确认或打印警告, 不默认触发.
- `p1check` 在 `device` 档位: 由 runall 或 `packagesmoke` 解析宿主机局域网 IPv4 (或 `P1_LAN_IP`/`ADMUI_LAN_IP`), 设置 `P1_BASE=http://<lanIp>:<isoPort>/`, `P1_LOG_DIR=isoLogs`; 无局域网地址或 `LS_PASS`/`P1_CDP` 不满足时输出 `skipped` + 具体原因, 不再测试回环地址; 设备扩展门禁要求这些条件齐备时 `failed=0, skipped=0`.
- `admui`/`synclive` 依赖局域网地址但不需要设备: 保留在 iso, 缺 LAN 时 `skipped reason=no-lan`, 不算 passed; 在具备局域网网卡的开发机/CI 上应通过.

### 6.4 形状断言迁移策略

1. 新建重构专用套件 `test/refactor-shape.mjs` (或 `test/refactor/shape.mjs`), 在 `SUITES` 中标记 `tier: 'refactor'`, 不作为 fast 默认; iso 全量可显式排除并在汇总写 `excluded` 原因, 或单独 `check:refactor-shape` 运行. 设退出期限 (建议 2027-01-31 或 Q-06/Q-07 完成后一个迭代, 由 lead 定), 到期后逐项删除, 不续期无理由保留.
2. 迁移映射 (每条钉子必须有行为接管者):
   - 顶层函数数 658 / `parts.json` counts 72/325/261 / 顶层名字清单 / `analyze()` 调用: 由 `partlint`/`sputilcheck`/`syncaliascheck`/`syncgatecheck`/`syncwiringcheck` 中的计数与清单断言迁入重构套件; 行为由 `sputilcheck` 输出基线, `synclive` 双浏览器同步, `setcheck`/`e2e`/`admui` 真实 UI 接管.
   - CRLF 21729 / `SyncGate` 定义逐字 / `SyncWiring` 函数体 / 旧名零残留: 迁入重构套件; Q-07 完成后删除.
   - `setcheck` 中的 `HTML_SRC`/`CSS_SRC`/`SRV_SRC`/`UTIL_SRC` 字面钉子: 逐组拆出迁入重构套件; 能从浏览器或 HTTP 观察的 (默认值, 引擎切换, 状态字段, 设置页交互) 改为真实浏览器/HTTP 断言; 不能观察的临时保留到 Q-07 拆完.
   - `configstore`/`sessionstore`/`cachepolicy`/`serverlifecycle` 末尾"模块独立性"源码断言: 迁入重构套件; 用真实模块隔离加载测试替代 (复制 `src/<module>.js` 到无 `server.js` 的临时目录 require 并实例化, 验证不依赖 server 私有全局).
   - `trimplan`/`admit`/`p0fix` 的 `sliceFn`: 立即改真实 `createCachePolicy`; 不保留切片版本.
   - `mkv*`/`dpcheck` 的 `server.js` 切片: 观察面改真实 HTTP; 读字节数/回退路径等内部注入断言待 Q-06 提取真实模块后 require; 过渡期放重构套件并标注依赖 Q-06.
   - `themelint`/`admcrypto` 的源码抠取: 改为真实 HTTP 响应/真实脚本执行或真实模块.
   - `trayhealthcheck` 源码文本钉子: 迁重构套件; 真托盘启动/关闭/探活行为保留.
3. 原则: 先补行为测试或安全测试, 再移动/删除源码钉子; 不直接删除导致覆盖缺口; 每项记录"原保护不变量 -> 新接管测试名 -> 迁移证据".

### 6.5 关键模块真实加载与 HTTP 集成路径

| 模块/测试 | 真实加载/HTTP 路径 | 迁移要点 |
| --- | --- | --- |
| `config-store` | 已 `createRequire` 加载 `src/config-store.js` (`configstore.mjs:16`) | 保留真实模块行为; 源码独立性断言迁重构套件; 用临时目录缺 `server.js` 复制模块验证独立加载 |
| `session-store` | 已加载 `src/session-store.js` (`sessionstore.mjs:16`) | 保留注入时钟/用户/审计行为; 源码断言迁重构套件 |
| `cache-policy` | 已加载 `src/cache-policy.js` (`cachepolicy.mjs:17`); `createCachePolicy({ getThumbCfg, cacheFreeBytes, eachCacheFile, log, invalidateCacheStat, playCacheMax, fsp, fmtBytes, playRe })` | `trimplan`/`admit`/`p0fix` 改用真实工厂注入; 真实临时目录 + `fsp`; 保留 `admit`/`p0fix` 的真实 HTTP 层 |
| `task-registry` | 已加载 `src/task-registry.js` (`taskregistry.mjs:15`) | 作为真实模块测试样板; 保留 |
| `server-lifecycle` | 已加载 `src/server-lifecycle.js` (`serverlifecycle.mjs:15`) | 保留注入桩行为; 源码断言迁重构套件 |
| 媒体/MKV 解析 | 真实 HTTP: 自起临时 `server.js`, 共享根放生成的 EBML/MP4/字幕夹具, 请求 `/api/probe?rel=...` 与 `/api/play/plan?rel=...` (`server.js:12175,12440`), 断言 tracks/duration/channels/plan | 覆盖用户可见输出和损坏夹具不崩; 内部读取字节数/回退分支待 Q-06 提取模块后 require 真实模块; 与 Q-06 协调 `src/` 所有权 |
| 详情面板/设置页 | 真实浏览器对 `/` 与 `/settings` 的交互断言; 现有 `setcheck`/`e2e`/`admui`/`refusecard` 路径 | 源码字面钉子迁重构套件; 服务端配置副作用改 HTTP POST/GET 断言 |
| 主题判定 | 真实 HTTP `/` 携带不同主题 Cookie/头, 检查 `data-theme-pref`/`data-theme-src`; 从 HTTP 返回的 HTML 取 head script 在 vm 中执行对拍 | 替代 `themelint` 从仓库文件正则抠函数 |
| 前端加密 `FBC` | 真实 HTTP 取 `/` 页面脚本或真实浏览器登录/SCRAM 流程 (现有 `admcheck`/`admsec`/`p1check` 已覆盖协议) | 替代 `admcrypto` 从文件切脚本; 或等前端模块拆分后 require/import 真实模块 |
| 托盘 | 真实 `powershell.exe -File tray.ps1` + `tray-supervisor.ps1` 启动临时实例, `TRAY_EXIT_AFTER_SECONDS`/`TRAY_NO_ERROR_POPUP`/`LANSHELF_NODE`, 读 `logs/tray.log`, 验端口与 PID 回收 | 现有 `trayhealthcheck` 已走真实托盘; 发布 smoke 在解压目录重复最小版本 |

约束: `server.js` 一执行即监听, 不能直接 `require`; 需要真实模块时优先用已提取的 `src/*`; 需要服务内部函数时先与 Q-06 协调提取模块, Q-09 不擅自修改 `src/` 或 `server.js` (brief 仅允许 smoke 发现且经 lead 批准的 `server.js` 缺陷修复). [读码] + [推断]

### 6.6 CI 与本地可重复发版门禁

1. 版本与行尾配置:
   - `package.json` `engines.node` 改 `>=22`; 增加脚本: `check:fast`, `check:iso`, `check:live`, `check:device`, `check:refactor-shape`, `check:release`, `check:package`, `pack:release`; `check:fast` 指向 fast 档位; `check:iso` 指向 `--iso --tier=iso`; `test`/`check` 指向 fast; `test:all` 指向 `check:iso`.
   - `.node-version`: 固定实际验证的 LTS 版本; `.gitattributes`: `* text=auto eol=lf` 基础上显式 `public/index.html text eol=crlf`, `*.ps1 text eol=crlf`, `*.vbs text eol=crlf` (需确认现有 LF 的 vbs 是否允许转换), `*.dll binary`, `*.mp4 binary`, `*.png binary`; 不改变现有文件字节, 只防未来漂移; 若改变 `public/index.html` 行尾会破坏 CRLF 钉子, 必须在重构套件迁移后单独处理.
2. 本地可重复门禁 `npm run check:release` (新增 `tools/dev/release-gate.mjs` 或 `test/release-gate.mjs`):
   - 预检: 校验 `node -v` 满足 `engines`, 记录 `npm -v`, Windows/PowerShell 5.1, Chrome/ffmpeg 可用性, 端口空闲; 不自动启动真实 8787.
   - 运行 `node test/runall.mjs --only=doc` (doc 6 支), 要求 exit 0, skipped=0.
   - 运行 `node test/runall.mjs --iso --tier=iso` (所有非 device 登记套件, 含原 12 个 groupOnly), 要求 exit 0, failed=0, skipped=0; 如环境缺 Chrome/ffmpeg, 明确列出 skipped 原因并判定门禁不通过, 不伪装全绿.
   - 显式运行关键 groupOnly 子集 (即使 iso 已包含, 也可作为可读的单独证据): `--iso --only=p0fix,p0gate,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle,trayhealthcheck`, 要求全过.
   - 运行 `node test/packagesmoke.mjs` (构建白名单包, 解压, 直接启动 + HTTP + 托盘启动关闭), 要求 exit 0.
   - 汇总输出 JSON 和日志路径; 任一步失败/跳过即非 0; 不 commit/push, 不伪造 CI 结果.
3. Windows CI `.github/workflows/release-gate.yml` (若启用):
   - `runs-on: windows-latest`; `actions/checkout`; `actions/setup-node` with `node-version-file: .node-version`; 安装/确认 ffmpeg (如需全量含 ffmpeg 套件); 运行 `npm run check:release`.
   - CI 与本地跑同一脚本, 避免第二套事实源; 若 CI 环境无法运行托盘桌面交互或 Chrome, 在 workflow 中记录 skipped 原因并视为门禁未通过, 或者将 release 门禁定义为本地 Windows 必跑 + CI 仅跑 fast/iso/package 子集, 由 lead 决定. [推断]
4. 证据产物: `check-<stamp>.log`, `check-<stamp>.json`, 打包 manifest, smoke 输出, release gate JSON; 所有结论带 `[实测]` 输出, 不把未执行的 CI 写成已通过.

## 7. 按计划六步的落地顺序与风险

| 步骤 | 批次建议 | 主要文件/产出 | 退出条件 | 主要风险与缓解 |
| --- | --- | --- | --- | --- |
| 1. 修正 README 发布清单 + 白名单打包 | 第一批, 可立即做 | `README.md` 发布清单/程序文件表; `tools/dev/package.mjs`; 可选 `package.json` pack 脚本 | 白名单 manifest 覆盖 server 依赖 5 个 `src/*`, `tray-supervisor.ps1`, `tools/*`, `public/*`; 缺失/多余文件检查通过; 源文件哈希记录 | 风险: 漏 `public/cue-preview.*`/`favicon.svg`/Everything DLL; `tools/dev` 被递归带入; 缓解: 逐文件白名单 + 清单遍历断言 + DLL 哈希; 不修改产品 |
| 2. 解压后 smoke (模块/监听/首页/设置页/托盘) | 第一批到第二批初 | `test/packagesmoke.mjs`; 可选 `test/packagecheck.mjs` 负向用例 | 解压目录真实启动 server, `/` 与 `/settings` 200, 静态资源 200, `/api/config` 版本一致; 真托盘拉起/退出/端口释放/PID 回收; 缺 `src` 或 `tray-supervisor` 负向失败 | 风险: 托盘依赖桌面会话/WinForms, CI 无头环境失败; 中文文件名 zip 编码; 临时端口冲突; 托盘在解压目录写 logs; 缓解: 临时目录/空闲端口/`TRAY_NO_ERROR_POPUP=1`/`TRAY_EXIT_AFTER_SECONDS`; 先目录后 zip; CI 明确环境前提 |
| 3. 三档位 + 统计/skip/live 隔离 | 第二批, 在 Q-06/Q-07 大改前 | `test/runall.mjs`; `test/lib/result.mjs`; `package.json` scripts; `test/README.md`; 条件 skip 套件改造; p1check LAN 修复 | 输出 `registered/selected/passed/skipped/failed/excluded` 与 JSON; 默认 fast/iso 不访问 8787; live 显式; skip 不计 passed; p1check 在 device 档位用设备可达地址或明确 skipped; 退出码语义 | 风险: 68 支输出格式不一, 自动分类误判; 部分 skip 点隐藏在子段; 修改默认入口影响现有开发习惯; 缓解: 两阶段迁移 (先 marker, 后全部 skip 改 helper), 保留旧 SUMMARY 人类行 + 新 JSON, 文档同步, 逐支验证; `--iso` 只在需要时启动实例避免 doc 也起服务 |
| 4. 形状断言迁入重构专用套件 + 行为接管 | 第二批, 在结构迁移前 | `test/refactor-shape.mjs`; `setcheck`/`sputilcheck`/`sync*`/`partlint`/`tierlint`/`trayhealthcheck` 等拆分; 行为测试补充 | 每条形状钉子有接管测试和期限; 默认 fast/iso 不再因增删顶层函数或清理过时注释失败; 安全/行为回归仍抓故障 | 风险: 删钉子导致盲区; Q-07 改 `index.html` 时形状套件频繁红; 缓解: 先补行为测试, 重构套件显式运行并设期限, 与 Q-07 协调每次重构只更新有意变化; 不直接删除 |
| 5. 关键模块测试真实加载/HTTP | 第二批, 与步骤 4 交替 | `trimplan`/`admit`/`p0fix` 改 `createCachePolicy`; `configstore`/`sessionstore`/`cachepolicy`/`serverlifecycle` 去源码断言; `mkv*`/`dpcheck` 改 HTTP 或待 Q-06 模块; `themelint`/`admcrypto` 改 HTTP/真实脚本 | 至少 cache-policy 相关全部真实模块; 已提取 5 模块无源码依赖断言; 媒体/详情/主题等观察面有真实 HTTP/浏览器行为测试; 过渡期源码切片只存重构套件 | 风险: `server.js` 不可直接 require; `mkv*` 内部读取字节数无法从 HTTP 观察; Q-06 同时改 `server.js`/`src` 冲突; 缓解: 先迁移可立即真实加载的模块; 需要新模块边界时由 lead 协调 Q-06; 不并行写 `server.js` |
| 6. Node 版本统一 + CI/本地发版门禁 | 第四批 (配置可在早期先落 `.node-version`/`.gitattributes`, 门禁最终收口) | `package.json` engines/scripts; `.node-version`; `.gitattributes`; `.github/workflows/` 或 `tools/dev/release-gate.mjs`; `test/README.md`/`README.md` | 声明 `>=22` 与 `.node-version` 一致; CI/本地 gate 跑 doc + iso 全量 + 关键 groupOnly + package smoke; 证据落盘; 不伪造 CI | 风险: Node 版本升级影响测试; `.gitattributes` 改行尾破坏 `index.html` CRLF 钉子/PowerShell BOM; Windows CI 缺 Chrome/ffmpeg/托盘会话; 缓解: 先验证 `.node-version` 选定的 LTS 全套; `.gitattributes` 只声明不批量改现有文件; 本地 gate 为主, CI 环境缺失记为 skipped 并不过门禁 |

总顺序建议: 步骤 1 -> 2 先落 (与 P0 安全批次穿插, 不碰产品), 步骤 3 -> 4 -> 5 在 Q-06/Q-07 大规模结构迁移前完成, 步骤 6 的 `.node-version`/`.gitattributes`/脚本声明可提前, 最终门禁在结构稳定后收口. 每步完成后更新任务包 `report.md`/`status.md` 并交独立验收; 不执行 commit/push.

## 8. 待 lead 决定项与证据边界

- `.node-version` 具体版本: 建议至少 22 的 LTS 具体版本; 若以本机 v26.15.0 为实际工具链, 需明确发布支持范围; 不建议继续声明 `>=18`.
- `npm test`/`npm run check` 默认是 fast 还是直接 iso: 本分析建议 fast 为默认安全入口, `check:iso` 为全量验证入口; 若要求 `npm test` 即隔离全量, 修改两行脚本即可.
- 重构专用套件退出期限与是否允许在 iso 全量中排除: 建议显式 `tier: refactor`, 默认不选, 汇总写明 excluded; 期限由 lead 定.
- `public/parts.json` 是否进发布包: 本分析建议不进 (仅开发期清单); 若发布包要求与 README "public/" 字面一致, 可保留但需在发布清单注明.
- 打包脚本默认输出目录 `dist/` 是否允许更新 `.gitignore`; 若不允许, 改默认输出到已忽略目录或 `%TEMP%`.
- 托盘 smoke 在 CI 无桌面会话环境是否作为强制项; 本地 Windows 门禁应强制.

本次未执行: 任何产品测试, `npm test`, `npm run check:iso`, `node test/runall.mjs --iso`, `node test/selftest.js`, 打包脚本或服务启动. 因此除静态统计外, 当前测试通过数, 基线结果和运行时行为均待后台基线结果和后续授权实施后以实际输出为准. 本文件只读证据均为当前工作区 `a15d1c7a8066651821a838ce5bad87adabedf82b` 加未提交任务包目录; `git status --short` 显示只有其他任务包目录未跟踪, 产品/测试/当前契约无未提交修改 `[实测]`.
