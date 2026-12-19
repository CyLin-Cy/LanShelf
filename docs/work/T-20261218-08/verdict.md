# T-20261218-08 (Q-09) 独立复验结论

任务编号: T-20261218-08

对应计划: Q-09 让发布与测试门禁真实可信

验收者: q09-reverify4 (独立复验子代理)

验收时间: 2026-12-19 21:18 +08:00 (Asia/Shanghai)

基线提交: `a15d1c7a8066651821a838ce5bad87adabedf82b`

前次结论: 2026-12-19 19:10 +08:00, q09-verifier 判定 `rejected` ([RETURN] 退回). 本次为 D1-D5 修补后的重新验收, 覆盖本文件中的旧判记录.

本次验收结论: `accepted with notes` (接受, 附注)

证据口径: `[实测]` 表示本次验收实际执行过命令或读取过运行产物; `[读码]` 表示只读当前源码或文档; `[文档]` 表示转述任务包或日志记载.

## 1. 结论摘要

D1 (默认安全入口与档位命名), D2 (形状钉子迁出默认档与 trimplan/admit/p0fix 真实模块化), D3 (gate --full 覆盖全部 83 支登记套件与 JSON registered/excluded) 已落地, 经本次读码与快速定向实测复核通过. D5 (文档与任务包一致性) 主体完成, 有少量格式与陈旧注释瑕疵. D4 仅部分完成: `.node-version` 已固定到本机实测版本 `26.15.0`, `.gitattributes` 已补齐, 但 GitHub Actions 仍未在 GitHub 实际执行, Node 22 未实测, 且 workflow 头部注释与实际步骤不一致.

本次按 lead 要求只跑快速检查, 未重跑约 20 分钟隔离全量. 全量结论基于 `gate-full-2026-12-19f.log` 与 `%TEMP%\lanshelf-check\check-2026-12-19T12-34-27.json` 的交叉核对; 该日志显示 `[gate] node 26.15.0`, quick-static 9/9, doc 6/6, package-smoke 46/0 (files=71), iso-full ok 1239.7s, `COUNTS selected=83 passed=82 failed=0 skipped=1` (唯一 skipped 为 p1check, 原因无 LS_PASS), `[gate] done failed=0`; JSON 显示 `registered=83 selected=83 passed=82 failed=0 skipped=1 excluded=0`.

快速检查全部退出 0: quick 9/9, runallscore 71/0, q09modules 38/0, packagesmoke 46/0, trimplan 71/0, admit 21/0, p0fix 77/0, fwlint 666 文件零全角.

## 2. 逐项验收表

| 验收项 | 结论 | 证据 |
| --- | --- | --- |
| D1 默认安全入口与档位命名 | PASS | `[读码]` `package.json` 脚本已按声明改指: `test`/`check`/`check:fast` -> `--tier=quick`, `test:all` -> `--iso`, `check:iso` -> `--iso`, `check:full` -> `--iso --tier=full`, `check:device` -> `--iso --tier=device`, `check:live` -> `--tier=live`, `check:shape` -> `--tier=shape`. `test/runall.mjs` 中 p1check 标 `device: true`, 默认档筛选为 `!groupOnly && !device && !shape` (静态计数 64 支), 新增 device/live/shape 三档, JSON 含 `registered` 与 `excluded[{id,reason}]`. `[实测]` 本次 quick 运行 JSON: `registered=83 selected=9 passed=9 failed=0 skipped=0`, excluded 74 条 (shape 5, groupOnly 13, device 1, not-selected 55), p1check 的 reason 为 `device`. |
| D2 形状断言迁移与真实模块 | PASS (附注) | `[读码]` `test/trimplan.mjs` / `test/admit.mjs` / `test/p0fix.mjs` 均以 `createRequire` 加载真实 `src/cache-policy.js` 的 `createCachePolicy`; `test/p0fix.mjs` 另加载真实 `src/auto-clean.js` 的 `createAutoClean`; 三文件中 `sliceFn` / `new Function` 仅出现在说明注释中, 无实际调用. `src/auto-clean.js` 导出 `createAutoClean` 并返回 `{ cleanOldThumbs, runAutoClean }`, `server.js` 语法检查通过. `test/runall.mjs` 中 shape 标记仅 5 支: setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck; p0fix 仅保留 `groupOnly: true`, 已移出 shape. `[实测]` trimplan 71/0, admit 21/0, p0fix 77/0, quick 9/9. 附注见第 4 节: shape 档 5 支仍含源码字面量/658/CRLF 断言; 默认档另有 6 支用 `new Function` 求值抽取源码的套件; 本次未复跑增删顶层函数的变异验证. |
| D3 gate --full 完整覆盖与 JSON | PASS | `[读码]` `tools/dev/gate.mjs` 的 `iso-full` 步骤为 `node test/runall.mjs --iso --tier=full`; 启动输出 `[gate] node <version>` 并有 Node >= 22 预检; 每步使用独立 `stepFailed`, 累计 `failed` 决定退出码. `[实测/读取产物]` `gate-full-2026-12-19f.log`: `[gate] node 26.15.0`, quick-static ok 4.8s, doc ok 4.1s, package-smoke ok 18.0s (46/0, PACKAGE_OK files=71), iso-full ok 1239.7s, `COUNTS selected=83 passed=82 failed=0 skipped=1`, `SUMMARY 82/83 通过, 跳过: 1`, 唯一 skipped 为 p1check (`[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)`), `[gate] done failed=0`. 结果 JSON `check-2026-12-19T12-34-27.json`: `startedAt=2026-12-19T12:34:27.570Z`, `durationMs=1239590`, `mode=iso`, `tier=full`, `base=http://127.0.0.1:8790/`, `registered=83`, `selected=83`, `passed=82`, `failed=0`, `skipped=1`, `excluded=0`. |
| D4 Node 版本与 CI | WARN | `[读码]` `.node-version` 内容为 `26.15.0`; `package.json` `engines.node` 为 `>=22`; `gate.mjs` 输出 `[gate] node 26.15.0` 并预检 Node >= 22; `.gitattributes` 已含 `*.vbs text eol=crlf` 与 `*.dll`/`*.mp4`/`*.zip`/`*.png` binary. `[实测]` `node -v` 为 `v26.15.0`. 未完成项: GitHub Actions 仍未在 GitHub 实际执行, Node 22 未实测; `.github/workflows/gate.yml` 头部注释称 "Runs the same local gate script on windows-latest with Node 22", 实际步骤是三条独立命令 (quick/doc/packagesmoke), 不调用 `gate.mjs`, 且 `setup-node` 读取 `.node-version` 得到 `26.15.0` 而非 Node 22, 注释与配置不一致. |
| D5 文档与任务包一致性 | PASS (附注) | `[读码]` `README.md` 程序文件表 `src/` 写明共 56 个文件, 顶层 12 个模块 (含 `auto-clean.js`) 加 `src/routes/` 44 个声明式路由模块; 实际清点 `src/` 共 56 个文件 (顶层 12 加 routes 44), 一致; README 第 5 行说明 Node 要求与 `.node-version` 固定到 v26.15.0; 第 20/75 行入口说明已改为 quick/iso/full/device/live/gate. `test/README.md` 第 40-64 行已记录 quick/iso/full/device/live/shape 档位, `gate`, `packagesmoke`, `q09modules`, `runallscore`. `report.md` 已补第 11-21 节; `status.md` 已补至 21:10 的续做记录. 附注: `test/README.md` 第 56 与 60 行把两条内容用字面 `\n` 拼在一行 (未真正换行), 第 54 行 default 档说明漏写 shape; `status.md` 第 5 行状态头仍为 `rejected (独立验收见 verdict.md; D1/D3/D5 修补进行中)`, 第 16 行旧未解决清单与后续章节不一致; `report.md` 第 8 行仍称第 9-13 节为当前状态 (实际已到第 21 节). 以上为轻微文档瑕疵, 不阻塞. |

## 3. 本次实际执行的命令与结果

以下命令均在 `E:\LanShelf` 执行, 退出码均为 0, 除特别说明外.

| 命令 | 结果 |
| --- | --- |
| `node -v` | `v26.15.0` |
| `node --check tools/dev/gate.mjs` | exit 0 |
| `node --check test/runall.mjs` | exit 0 |
| `node --check test/trimplan.mjs` / `test/admit.mjs` / `test/p0fix.mjs` / `src/auto-clean.js` / `server.js` | 逐项 exit 0 |
| `node test/runallscore.mjs` | 71 通过 / 0 失败, exit 0 |
| `node test/q09modules.mjs` | 38 通过 / 0 失败, exit 0, `##LS_RESULT## {"status":"passed","assertions":38,"bad":0}` |
| `node test/packagesmoke.mjs` | 检查项 通过 46 / 失败 0 / 跳过 0 / 共 46, exit 0, `##LS_RESULT##` status=passed |
| `node test/trimplan.mjs` | 71 通过 / 0 失败, exit 0 |
| `node test/admit.mjs` | 21 通过 / 0 失败, exit 0 (定向补充) |
| `node test/p0fix.mjs` | 77 通过 / 0 失败, exit 0 (定向补充) |
| `node test/runall.mjs --tier=quick` | 9/9 通过, 0 failed, 0 skipped, exit 0, 4.7s; fwlint 666 文件零全角; 新 JSON `check-2026-12-19T13-17-32.json` |
| `node test/fwlint.mjs` | 666 文件, 零全角, exit 0 |
| `node tools/dev/gate.mjs --only=quick-static` | `[gate] quick-static ok 4.7s`, `[gate] done failed=0`, exit 0; quick 9/9 |
| 读取 `gate-full-2026-12-19f.log` 与 `check-2026-12-19T12-34-27.json` | 核对 gate 标签, COUNTS/SUMMARY, 唯一 skipped 为 p1check 及其原因, JSON registered/selected/excluded 与逐项状态一致; quick 与 doc 的 JSON 分别为 `check-2026-12-19T12-34-00.json` (registered=83 selected=9) 与 `check-2026-12-19T12-34-05.json` (selected=6) |

说明: `gate-full-2026-12-19f.log` 对 read 工具显示为二进制, 实际通过 PowerShell `Select-String` / `Get-Content` 读取核对. 本次未重跑约 20 分钟全量门禁, 未启动真实 8787 服务, 未访问个人目录或凭据; 测试在 `%TEMP%` 生成的日志与临时目录属于工具自身产物, 不属于仓库改动.

## 4. 逐项复核细节

### D1 默认安全入口与档位

- `[读码]` `package.json` 第 13-24 行: `test`/`check`/`check:fast` 为 `node test/runall.mjs --tier=quick`; `test:all`/`check:iso` 为 `node test/runall.mjs --iso`; `check:full` 为 `node test/runall.mjs --iso --tier=full`; `check:device` 为 `node test/runall.mjs --iso --tier=device`; `check:live` 为 `node test/runall.mjs --tier=live`; `check:shape` 为 `node test/runall.mjs --tier=shape`. `check:ui` 等显式分组脚本保留.
- `[读码]` `test/runall.mjs`: p1check 条目为 `{ id: 'p1check', file: 'p1check.mjs', base: true, device: true, ... }`; picks 选择逻辑为 quick -> QUICK_TIERS, full -> 全部 SUITES, device -> `s.device`, live -> `s.base`, shape -> `s.shape`, 默认 -> `!s.groupOnly && !s.device && !s.shape`.
- `[读码+静态计数]` SUITES 共 83 支: groupOnly 13 支 (trayhealthcheck, dpcheck, sethash, setwrite, p0fix, p0gate, p1lock, configstore, sessionstore, cachepolicy, taskregistry, serverlifecycle, packagesmoke), device 1 支 (p1check), shape 5 支 (setcheck, sputilcheck, syncwiringcheck, syncgatecheck, syncaliascheck), 默认档 64 支; base:true 且非 groupOnly/device/shape 的 live 档 12 支 (setovroot, dlgback, guardback, mobilecheck, mobmenu, widecheck, sbdeskfull, sbrepaint, cssvar, themedark, e2e, sbrealtime).
- `[读码]` JSON payload 含 `registered: SUITES.length` 与 `excluded` (id + reason, 优先级 groupOnly > device > shape > not-selected), 以及 `counts` 与 `results`.
- `[实测]` 本次 quick 运行的 JSON `check-2026-12-19T13-17-32.json`: `tier=quick mode=default registered=83 selected=9 passed=9 failed=0 skipped=0`, `excluded` 74 条 (shape 5: setcheck,sputilcheck,syncwiringcheck,syncgatecheck,syncaliascheck; groupOnly 13; device 1: p1check; not-selected 55). 默认入口 `npm test` 指向 quick, 本次无现成服务运行 9/9 通过, 不依赖真实数据或现成 8787 实例.

### D2 形状断言迁移与真实模块

- `[读码]` `test/trimplan.mjs`: `createRequire` 加载 `../src/cache-policy.js` 的 `createCachePolicy`, 通过依赖注入构造真实策略实例, 使用 `planTrim`/`applyTrim`/`trimPlayCache`; 旧参考实现 `refTrim` 保留用于逐桶对拍.
- `[读码]` `test/admit.mjs`: `createRequire` 加载真实 `createCachePolicy`, 保留层 1 单元断言与层 2 真实 HTTP 隔离实例断言.
- `[读码]` `test/p0fix.mjs`: `createRequire` 加载真实 `createCachePolicy` 与 `../src/auto-clean.js` 的 `createAutoClean`; P0-1 用真实策略, P0-5 用真实 `createAutoClean(ctx)`, 保留真实 HTTP 层; 候选夹具 mtime 改为 10 分钟前以位于真实 `Date.now()` 的 5 分钟保护期外.
- `[读码]` `src/auto-clean.js` 定义 `createAutoClean(deps)` 并返回 `{ cleanOldThumbs, runAutoClean }`; `tools/dev/package.mjs` 的 `RELEASE_FILES` 含 `src/auto-clean.js`; `README.md` 程序表与发布清单已加入该文件.
- `[读码]` 全 `test/` 目录检索 `sliceFn|new Function`: `trimplan`/`admit`/`p0fix` 仅在注释中出现 "不再切片/new Function"; 无实际调用. 仍有实际 `new Function` 的测试为 `admcrypto.mjs`, `dpcheck.mjs` (groupOnly), `mkvfuzz.mjs`, `mkvread.mjs`, `mkvseek.mjs`, `mkvtime.mjs`, `themelint.mjs`.
- `[读码]` 5 支 shape 套件仍含源码字面量/形状钉子: `sputilcheck.mjs` 断言 `res.fns.length === 658` 与 `parts.json` 658 条; `syncwiringcheck.mjs` 断言 `analyze() 顶层函数仍 658` 并求值 `SyncWiring` 源码字面量; `syncgatecheck.mjs` 断言 658 并逐字匹配 `SyncGate` 定义与调用次数; `syncaliascheck.mjs` 断言 658 与 CRLF 21913 及 `SyncBus` 14 键字面量; `setcheck.mjs` 读取整份 `HTML_SRC`/`CSS_SRC`/`UTIL_SRC` 做大量字面钉子. 这些均已移出默认档, 只在显式 shape 档或 full 档运行.
- `[实测]` `node test/trimplan.mjs` 71/0 exit 0; `node test/admit.mjs` 21/0 exit 0; `node test/p0fix.mjs` 77/0 exit 0; `node test/runall.mjs --tier=quick` 9/9 exit 0.

### D3 gate --full 完整覆盖与结果 JSON

- `[读码]` `tools/dev/gate.mjs`: 启动打印 `[gate] node <version>`, Node 主版本 < 22 时退出 1; 步骤为 quick-static (`--tier=quick`), doc (`--only=doc`), package-smoke (`test/packagesmoke.mjs`), `--full` 追加 iso-full (`--iso --tier=full`); 每步独立 `stepFailed`, 累计 `failed` 决定退出码.
- `[读取产物]` `docs/work/T-20261218-08/gate-full-2026-12-19f.log`: `[gate] node 26.15.0`; `[gate] quick-static ok 4.8s`; `[gate] doc ok 4.1s`; package-smoke `检查项: 通过 46 / 失败 0 / 跳过 0 / 共 46` 与 `[gate] package-smoke ok 18.0s`, 日志内 `PACKAGE_OK name=LanShelf-1.11.0 files=71`; `[gate] iso-full ok 1239.7s`; `COUNTS selected=83 passed=82 failed=0 skipped=1`; `SUMMARY 82/83 通过, 跳过: 1, 总耗时 20m39s`; 唯一 `[skip]` 为 p1check, 原因 `[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)`; `[gate] done failed=0`.
- `[读取产物]` `%TEMP%\lanshelf-check\check-2026-12-19T12-34-27.json`: `startedAt=2026-12-19T12:34:27.570Z`, `durationMs=1239590`, `mode=iso`, `tier=full`, `base=http://127.0.0.1:8790/`, `registered=83`, `selected=83`, `passed=82`, `failed=0`, `skipped=1`, `excluded` 空数组; `results` 中唯一非 passed 为 p1check (`status=skipped`, `exitCode=0`, `reason` 记录无 LS_PASS). 与日志一致.
- `[读码]` 轻微陈旧注释: `tools/dev/gate.mjs` 头部第 8 行仍写 `--full` 追加 `node test/runall.mjs --iso`, 实际已是 `--iso --tier=full`.

### D4 Node 版本与 CI

- `[读码+实测]` `.node-version` 为 `26.15.0`; 本机 `node -v` 为 `v26.15.0`; `gate.mjs` 与全量日志均输出 `[gate] node 26.15.0`; `package.json` `engines.node` 保持 `>=22`.
- `[读码]` `.gitattributes` 已含 `*.vbs text eol=crlf`, `*.dll binary`, `*.mp4 binary`, `*.zip binary`, `*.png binary`, 以及既有 ps1/bat/cmd CRLF, js/mjs/json/md/yml LF, `public/index.html` CRLF 规则.
- `[读码]` `.github/workflows/gate.yml` 使用 `windows-latest`, `actions/checkout@v4`, `actions/setup-node@v4` (`node-version-file: .node-version`), 依次运行 `node test/runall.mjs --tier=quick`, `node test/runall.mjs --only=doc`, `node test/packagesmoke.mjs`; 不调用 `tools/dev/gate.mjs`, 不含隔离 full 全量. 文件头注释仍称 "Runs the same local gate script on windows-latest with Node 22", 与实际步骤和 `.node-version` 的 26.15.0 不一致. 该工作流仍未在 GitHub 实际执行, 本工作区无法证明远端 CI 通过.

### D5 文档与任务包

- `[读码+实测清点]` `README.md` 程序表 `src/` 条目写明 56 个文件, 顶层 12 个模块 (auto-clean.js, cache-policy.js, config-store.js, config-update.js, memory-guard.js, rate-limit.js, route-table.js, server-lifecycle.js, session-store.js, stats-snapshot.js, subtitle-job-waiters.js, task-registry.js) 加 `src/routes/` 44 个声明式路由模块; 实际 `Get-ChildItem src -Recurse -File` 为 56 个文件 (顶层 12 加 routes 44), 一致. 发布清单段落已含 `src/auto-clean.js` 与 `public/` 资产, 白名单共 71 文件.
- `[读码]` `test/README.md` 已改为默认安全入口 quick, 补充各档位与 check:device/check:live/check:shape, gate, packagesmoke, q09modules, runallscore 说明. 瑕疵: 第 56 行与第 60 行含字面 `\n` 而非真实换行 (如 `必须显式运行)\n#       shape ...` 与 `(默认 8787)\nnpm run check:shape`), 第 54 行 default 档说明为 "非 groupOnly 非 device 套件", 漏写 shape.
- `[读码]` `report.md` 已包含第 11-21 节修补与复跑记录; `status.md` 已追加至 2026-12-19 21:10 的续做记录. 瑕疵: `status.md` 第 5 行状态头仍写 `rejected (独立验收见 verdict.md; D1/D3/D5 修补进行中)`, 第 16 行 "未解决事项 (截至 2026-12-19 20:00)" 中关于 `.node-version` 仍为 22 与 D2 仍待迁移的描述已被后续章节覆盖, 易被误读; `report.md` 第 8 行 "第 9-13 节为当前状态" 已过时 (实际最新为第 21 节); `report.md` 第 21 节与 `status.md` 第 28 行仍称 `verdict.md` 为 19:10 rejected 原判, 本次写入后应视为历史记录.

## 5. 剩余事项与风险 (不阻塞本次接受, 需后续跟踪)

1. shape 档 5 支 (setcheck/sputilcheck/syncwiringcheck/syncgatecheck/syncaliascheck) 仍含 658 函数, CRLF 21913, `HTML_SRC`/`CSS_SRC` 字面钉子, `SyncWiring`/`SyncGate`/`SyncBus` 源码字面量断言; 它们已不在默认档, 但仍在 full 档运行, 增删顶层函数仍会使 shape 档与 full 档失败, 行为接管测试尚未完成.
2. 默认档仍有 6 支通过 `new Function` 对抽取的源码求值: `admcrypto`, `mkvfuzz`, `mkvread`, `mkvseek`, `mkvtime`, `themelint`; `dpcheck` 为 groupOnly 也使用同类方式. 这些不是 658/CRLF 钉子, 但对源码抽取方式仍有结构敏感性.
3. GitHub Actions 未在 GitHub 实际执行, 远端 `windows-latest` 上的托盘 WinForms, PowerShell 5.1 与 Node 22 兼容性未验证; 工作流注释与 `.node-version` 不一致; 工作流只覆盖 quick/doc/packagesmoke, 不覆盖 `gate.mjs --full`.
4. Node 22 未实际测试; `.node-version` 固定为 26.15.0 与本机一致, 但 `engines.node >=22` 的下界兼容性仍无运行证据.
5. 全量门禁中 p1check 因无 LS_PASS 整支 skip, 设备 Chrome 登录链路未覆盖; skip 未计入 passed, 但仅有 skipped 时 runall 仍退出 0, 自动化只看退出码会忽略跳过.
6. 本次未重跑完整 `gate --full` (按 lead 要求), 对全量的判断来自 `gate-full-2026-12-19f.log` 与对应 JSON 的交叉核对; 未对 trimplan/admit/p0fix 迁移做故障注入或迁移前后变异对照实测, 报告第 14-20 节也未记录新的故障注入证据.
7. 文档轻微瑕疵: `test/README.md` 第 56/60 行字面 `\n`, 第 54 行 default 描述漏 shape; `tools/dev/gate.mjs` 头部第 8 行命令说明陈旧; `.github/workflows/gate.yml` 头部注释陈旧; `status.md` 第 5 行状态头与 `report.md` 第 8 行当前状态指引陈旧.

## 6. 写范围与格式检查

- 本次仅覆盖写入 `docs/work/T-20261218-08/verdict.md` (由 19:10 的 rejected 原判更新为本次复验结论, 并在文中注明前次 rejected 结论). 未修改产品源码, 测试, 配置, 现有文档或其他任务包文件; 未执行 git commit 或 git push; 未访问个人目录或凭据.
- 本文件正文与代码/路径使用 ASCII 标点.
- `node test/fwlint.mjs` 在写入本文件后复跑: 666 文件, 零全角, 退出码 0.

## 7. 最终判定

`accepted with notes` (接受, 附注). D1/D2/D3 通过, D5 主体通过但附轻微文档瑕疵, D4 为 WARN (本地版本固定与 `.gitattributes` 已完成, GitHub Actions 未实际运行, Node 22 未实测). 前次 19:10 rejected 的阻塞项 D1/D2/D3 已在本轮修补并经本次快速实测与产物核对确认; 剩余 shape 档 5 支源码形状断言, GitHub Actions 实跑, Node 22 实测与 CI 注释一致性作为后续跟踪事项, 不阻塞本次 Q-09 修补的接受.
