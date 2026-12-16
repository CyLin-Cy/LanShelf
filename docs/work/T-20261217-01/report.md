# T-20261217-01 员工报告

证据标记: `[实测]` 实际执行; `[读码]` 读当前源码; `[推断]` 未验证; `[文档]` 转述旧报告.

## 1. 授权落盘

- `[实测]` `AGENTS.md` 新增 "用户授权 (2026-12-17): 测试环境与文件处置" 一节, 写入: 模拟器/真机可用 (移动端优先 Via, 桌面 Chrome, p1check 用可调试浏览器); 模拟器内任意增删改查; 项目配置/数据/日志/缓存/快照/桌面副本/任务包可改删; 服务可停可重启可改端口改账号; 仓库源码文档与 git 历史可改可本地提交; 用户资料目录可新建我们创建的文件, 原有文件只读; 主机临时防火墙规则/端口转发可自行执行; 保留约束: 凭据只允许在全局 `~/.dsh/AGENTS.md`, 脚本从环境变量读. 并注明旧约束被取代.
- `[实测]` `docs/current/BACKLOG.md` 第 0 节 HEAD 更新为 `9fc0ae6`, 第 4 节替换为新授权口径.

## 2. B-1 `check:iso`

- `[实测]` `package.json` scripts 新增 `"check:iso": "node test/runall.mjs --iso"`; `JSON.parse` 通过.
- `[实测]` `npm run check:iso -- --only=doc --iso-port=8792` -> fwlint 487 文件零全角, commentlint 0, SUMMARY 6/6, 4.2s.
- 决定: 1b 不做隐式自动切换, 默认 `npm test` 仍指向 8787; 理由: 隐式切换会掩盖真实实例问题, 且 `TEST`/`BASE` 语义不变更简单.

## 3. B-2 12 条 groupOnly

- `[实测]` 第一次试跑用 `--only=...,p0-gate,...` 失败: 输出 `!! 不认识的套件: p0-gate`, 退出 1. 原因: `--only` 要写 SUITES 的 id `p0gate`, 文件名是 `p0-gate.mjs`. 更正后重跑.
- `[实测]` 命令:
  `node test/runall.mjs --iso --only=dpcheck,sethash,setwrite,p0fix,p0gate,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle,trayhealthcheck --timeout=600000`
  -> `SUMMARY 12/12 通过, 总耗时 2m21s`, exit 0, 日志 `%TEMP%\lanshelf-check\check-2026-12-16T17-10-50.log`; 结束时输出 `临时目录已删除 ...lanshelf-iso-8Rr3U8`.
- 各套件: dpcheck 完成 (exit 0), sethash 9/0, setwrite 50/0, p0fix 75/0, p0gate 54/0, p1lock 52/0, configstore 48/0, sessionstore 106/0, cachepolicy 103/0, taskregistry 76/0, serverlifecycle 61/0, trayhealthcheck 69/0.
- `[实测]` sethash 走 BASE 指向隔离 8790 可达 (9/0); setwrite/p0fix/p0gate/p1lock 自起实例在 `--iso` 继承环境下未失败. 结论: runall 不需要改, 套件夹具不需要改.

## 4. B-3 临时目录清理

- `[读码]` `test/runall.mjs`: 新增 `ISO_KEEP = argv.includes('--iso-keep')`; `async function stopIsoAndCleanup(ok)`: 先对两个临时实例 `stopIso()` 并等待 exit (最多 5s), 然后若 `ISO_KEEP || !ok` 输出 `临时目录保留` 并返回; 否则 `fs.rmSync(isoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })`, 成功输出 `临时目录已删除`, 失败输出 `临时目录删除失败, 保留`. 结尾改为 `await stopIsoAndCleanup(failed.length === 0); log.end(); process.exit(failed.length ? 1 : 0)`.
- `[实测]` 三种分支:
  - 成功: `npm run check:iso -- --only=doc --iso-port=8792` -> `临时目录已删除  ...\lanshelf-iso-hguR9O`; 前后目录清单对比仅新增即删.
  - `--iso-keep`: 同一命令加 `--iso-keep` -> `临时目录保留  ...\lanshelf-iso-S2IheJ (--iso-keep)`.
  - 失败: `node test/runall.mjs --iso --only=doc --iso-port=8792 --timeout=1` -> SUMMARY 0/6, exit 1, `临时目录保留  ...\lanshelf-iso-h8FUHF (失败保留, 便于排查)`.
- `[实测]` 旧遗留 6 个 `lanshelf-iso-*` 目录 (30ssbZ, 3TgApu, DmzVmI, GP9zCb, Ndb9y8, SBcNfA) 与实测产生的 3 个 (hguR9O, S2IheJ, h8FUHF) 均已删除; 现存 `lanshelf-iso-*` 目录 0 个.
- `[实测]` `test/README.md` "怎么跑" 补 `check:iso` 与 `--iso-keep` 用法, 以及 `%TEMP%` 行为说明.

## 5. B-4 p1check 完整链路

### 5.1 脚本改造

- `[实测]` `test/p1check.mjs`: `const LOG_DIR = process.env.P1_LOG_DIR || 'E:/LanShelf/logs'; const LOG = path.join(LOG_DIR, 'server.out.log'); const DIAG = path.join(LOG_DIR, 'server.diag.log');` 默认值不变, 隔离跑时指向临时实例日志; `runall.mjs` 在 ISO 时 `if (ISO && s.id === 'p1check') env.P1_LOG_DIR = isoLogs;`.
- `[实测]` 8s 稳态阶段改 17s: 原因 -- 首跑 34 通过 / 1 失败, 唯一失败 `8s 内 /api/log 轮询确实发生 (防假绿) got=1`. 读 `public/index.html` spSyncReg 的 log spec: `mode: 'stream', interval: 15000`, 注释写明 2026-12-13 方案 D 后推送 (SSE) 为主, 定时器只作断线兜底. 旧断言 `polls >= 3` 是 1.5s 周期时代的形状. 改为 `await sleep(17000)` + `seconds: 17` + `ok(s1.polls >= 1, '17s 内 /api/log 至少拉取 1 次 (15s 兜底周期必到, 防假绿)', s1.polls)`. 产品代码零改动.
- `[实测]` 更新 `test/README.md` 环境变量表: `P1_CDP`/`P1_BASE` 行补模拟器 adb forward 与非回环地址要求; 新增 `P1_LOG_DIR` 行; p1check 表行补 2026-12-17 改动.

### 5.2 运行环境

- `[实测]` 模拟器: 命令行启动 `emulator.exe -avd OnePlus_Ace5 -no-snapshot-save -WindowStyle Minimized`, 等 `get-state` = device 与 `sys.boot_completed` = 1 后启动 Chrome (`am start -a android.intent.action.VIEW -d about:blank com.android.chrome`), `adb forward tcp:9223 localabstract:chrome_devtools_remote`, 宿主机 `http://127.0.0.1:9223/json/list` 返回 page target. 模拟器内已装 Via (`mark.via`), Chrome (`com.android.chrome` 156.0.8078.81), Tailscale (`com.tailscale.ipn`); 模拟器 Tailscale 本次冷启动后 tun 未建立, 因此改走 LAN IP.
- `[实测]` 隔离实例: `%TEMP%\t32\p1iso\data` 复制真实 `config/` 8 个文件, `PORT=8790`, `HOST=0.0.0.0`, `LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA` 全部临时路径, `SEARCH_ENGINE=index`, `SHARP_DISABLE=1`; PID 18524 (第一次), 5692 (第二次). 模拟器内 Chrome 访问 `http://192.168.0.150:8790/` 返回 `需要登录 - Lan Shelf`, `pw=1` -- 确认不是回环免密, 墙 1 生效.
- `[实测]` 凭据: 从全局 `~/.dsh/AGENTS.md` 读取后仅经进程环境变量 `LS_USER`/`LS_PASS` 传入, 未写入仓库任何文件.

### 5.3 运行结果

- `[实测]` 第一次 (站点账号 Beta/viewer): 34 通过 / 1 失败, 失败点 `管理员 SCRAM 登录成功 got=ERR:用户名或密码不正确,或这个账号不是管理员` -- `Beta` 是 viewer, 不能登管理通道, 属操作失误非产品缺陷; 随后 `SP.auth` 为 null 导致第 9 步前异常退出.
- `[实测]` 第二次 (Beta_Root 管理员, 旧断言): 34 通过 / 1 失败, 唯一失败为上述 `polls >= 1` 旧断言.
- `[实测]` 第三次 (改 17s 后): **35 通过 / 0 失败**, exit 0. 证据 `%TEMP%\lanshelf-check\p1check-output-2026-12-16T17-17-33-977Z.json`.
- 覆盖链路: 远程 host 落到登录页 (3), 未登录 /api/config 401 且连续 8 次无凭据请求仍能直接登录 (200, 无 429), 站点登录后进入主应用 (SP 存在), 管理员 SCRAM 成功, SP.admin=true 且日志面板有文本, 17s 稳态 `/api/log` 全部 200 且 out.log 自引用 0 而 diag.log 有痕迹, 站点退出后管理员 sid 仍 200 (两层独立), 无效 sid 得到真实 401 且 off 归零且停表, 重新 spLogin 恢复, 退出后重进回登录页, 重新登录恢复, 连续错误密码 401 x6 后 429, 退避后正确密码 200, 收尾退出 200. 收尾 `[证据]` 输出 JSON.

## 6. 隔离与收尾

- `[实测]` 本次停止的是我自己在 8790 起的临时实例 PID 5692 (停后 8790 无监听); 已删除 `%TEMP%\t32\p1iso`; 已 `adb forward --remove tcp:9223`; 模拟器仍在运行 (`emulator-5554`), 按全局约定可在结束时 `adb -s emulator-5554 emu kill`.
- `[实测]` 真实服务: 本轮开始时 (01:10) 8787 无监听; 读真实 `logs/server.out.log` 尾部为 `[2026-12-17 00:20:28] 优雅关闭结束 (api/shutdown/drained), 退出码 0`, 说明真实服务 PID 10724 已在 00:20:28 被关闭 (非本轮所为, 本轮未发任何 shutdown). 真实 `logs/admin-audit.log` 仍 18212 字节 SHA 前缀 `C6E297678BD7F626`, 未变. 真实 `config/` 只读复制, 未写.
- `[实测]` 本轮唯一残留 node 进程 PID 17776 (非本任务的 8790 实例).
- `[实测]` 回归: `node --check test/runall.mjs` 0, `node --check test/p1check.mjs` 0, `node test/fwlint.mjs` 零全角 (见结案校验), `node test/runall.mjs --only=doc` 6/6.

## 7. 未解决事项

- B-5 可选项保留; 模拟器 Tailscale 冷启动后未建立 tun, 下次如要走 Tailscale 需先在模拟器内启动 Tailscale.
- `p1check` 默认仍读 `E:/LanShelf/logs`, 只对显式提供 `P1_LOG_DIR` 或 `runall --iso` 生效.
