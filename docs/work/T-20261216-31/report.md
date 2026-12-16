# T-20261216-31 员工报告

任务编号: T-20261216-31

对应要求: 为 `test/runall.mjs` 增加 `--iso` 隔离全量模式, 自起临时实例跑完默认全部套件, 不触碰真实 8787 服务 / 真实 config / 真实 logs. 同步在 `test/README.md` 写明用法.

## 1 改动 ([实测])

| 文件 | 改前 | 改后 | 说明 |
| --- | --- | --- | --- |
| `test/runall.mjs` | 48213 `F9328AF6...` | 52952 `A213AE5A6AFAEC6038D39D9A565E81FD7B9115F05713584296EA67107EEACA03` | 见下 |
| `test/README.md` | 40331 `F6750443...` | 40639 `F3203DE0C7F630A1E67E9AB2800373E935FDA7B44E97BA9FC49BD85AD7374790` | "怎么跑" 一节新增 `--iso` / `--iso-port=` 用法说明 5 行 |

`test/runall.mjs` 改动要点 (无产品代码改动, 默认非 `--iso` 行为不变):

1. 选项: `--iso` (布尔), `--iso-port=` (默认 8790, 仅 --iso 生效). `BASE` 在 ISO 下默认 `http://127.0.0.1:<iso-port>/`.
2. 服务存活预检: 非 ISO 才要求 BASE 指向的实例在跑; ISO 跳过 (自己起).
3. 隔离实例: ISO 时在 `%TEMP%\lanshelf-iso-XXXXXX\` 建临时 `data/cache/logs/localappdata`, 用 `PORT=ISO_PORT` / `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA` 起一份 `server.js` 子进程 (stdout/stderr 重定向到临时 logs), 轮询 HEAD 直到起来, 起不来就报错退出.
4. e2e 专用第二实例: 主页卡片断言需要至少一个共享根; ISO 时在 `<isoDir>/e2e/` 再起一份临时实例 (PORT = iso-port + 1), `BROWSE_ROOT` 指向 `<isoDir>/browse` (里面有 `示例文件夹/` 与 `示例.txt` 夹具), 只给 `e2e` 套件用; 主隔离实例保持空根 (setcheck 等套件的夹具假设 folders 为空, 见下"过程注记").
5. 端口预检: ISO 时把真实 8787 从 need 里删掉 (没有任何套件会连它), 加入 ISO_PORT 与 ISO_E2E_PORT 要求空闲.
6. 子套件环境变量: `s.base || ISO` 时传 `BASE` / `SB_BASE` / `P1_BASE` (SB_BASE 去掉尾斜杠, 适配 `BASE + '/settings'` 拼法); ISO 时 `LOCALAPPDATA` 指向隔离实例临时目录 (e2e 用第二实例那份); `setcheck` 另传 `LANSHELF_LOG_DIR=isoLogs` (审计时间断言读隔离日志).
7. 结束: 失败/成功与 `process.on('exit')` 都会 kill 两个临时实例; 临时目录保留在 `%TEMP%\lanshelf-iso-*` (未自动删, 供排查).

## 2 过程注记 (实测)

- 首次 `--iso` 全量: **54/55 通过**, 唯一失败 `e2e` "主页有卡片 got=0" -- 主隔离实例 `folders` 为空. 给实例加 `BROWSE_ROOT` 夹具后再跑: **54/55**, 这次 `e2e` 31/0 通过但 `setcheck` 656/2 失败 (角标三款区分断言 plain/sys/named 全 null) -- 有共享根时 setcheck 的夹具假设被破坏. 最终改为两个临时实例: 主实例空根 (setcheck 等照旧 658/0), `e2e` 单独连带夹具的第二实例 (31/0); `--iso --only=setcheck,e2e` 2/2 通过 (3m22s) 后, 最终整组 `--iso` 全量 **55/55 通过, 15m50s, exit 0**.
- 套件总数: SUITES 共 67 条, 其中 12 条 `groupOnly`; 默认全量是未标 groupOnly 的 **55 条**. 之前对话里说的 "默认 67 条" 不准确, 本报告更正为 55 条默认 + 12 条按需.

## 3 最终全量实测 ([实测])

命令: `node test/runall.mjs --iso --timeout=600000` (工作目录 `E:\LanShelf`, 2026-12-16 21:06:17 起, 15m50s).

- 输出头: 实例 `http://127.0.0.1:8790/`, 端口预检全部空闲 (47 个), 隔离实例 `%TEMP%\lanshelf-iso-Ndb9y8`, 隔离 e2e 实例 `http://127.0.0.1:8791/` (带共享根夹具).
- **SUMMARY 55/55 通过**, exit 0. 完整日志 `%TEMP%\lanshelf-check\check-2026-12-16T13-06-17.log` (204162 字节), 副本 `%TEMP%\t31\iso-full3-pass.log`.
- 逐条结果: setcheck 658/0, capcheck 26/0, channels 10/0, trimplan 51/0, admit 21/0, refusecard 88/0, setovroot 123/0, dlgback 完成, guardback 完成, mobilecheck 48/0, mobmenu 134/0, widecheck 52/0, landscapecheck 33/0, logpoll 完成, logboundcheck 19/0, admui 188/0, admcheck 66/0, synclive 120/0, p1check 完成 (无 LS_PASS 跳过), selftest 284/0, admcrypto 38/0, cachecheck 98/0, playcancel 19/0, perfcheck 完成, mkvseek 35/0, mkvread 26/0, mkvtime 31/0, mkvfuzz 12/0, gzipcheck 34/0, docacheck 36/0, statscheck 30/0, exccheck 24/0, shutdowncheck 46/0, gracetailcheck 33/0, tmodel 10/0, sbprobe2 12/0, sbdeskfull 完成, sbrepaint 5/0, cssvar 8/0, themedark 16/0, e2e 31/0, sbrealtime 17/0, bomlint 完成, admsec 212/0, commentlint 违规 0 处 (基线 0), fwlint 483 文件零全角, tierlint 108/0, versionlint 完成, themelint 完成, partlint 完成, changeloglint 完成, sputilcheck 292/0, syncwiringcheck 40/0, syncgatecheck 31/0, syncaliascheck 58/0.
- 结束后: 8790 / 8791 无监听; 仅 10724 (真实服务) 与 16420 (宿主) 两个 node 进程; 真实 `logs/admin-audit.log` 18212 `C6E29767...AA41C`, `server.diag.log` 175501, `server.err.log` 0, `tray.log` 131897 全部未变 (server.out.log 仅既有 16420 的 30 秒 /api/stats 轮询增长); `config/` 8/8; 真实 PID 10724/16420 存活启动时间未变.

## 4 其它验证 ([实测])

- `node --check test/runall.mjs` 0; `fwlint` 483 文件零全角; `runall --only=doc` 6/6; `sputilcheck` 292/0.
- 默认非 ISO 模式: BASE 仍默认 `http://127.0.0.1:8787/`, 存活预检与端口预检原逻辑未变 (仅 ISO 分支另算).

## 5 未做

- `--iso` 下 p1check 因无 `LS_PASS` 自动跳过 (完成, 非全链路); 默认全量不含 `transcodecheck` 等非注册套件; 临时目录 `%TEMP%\lanshelf-iso-*` 未自动删除; 历史 test 文档中的调试凭据字样未清理.
