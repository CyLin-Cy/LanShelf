# T-20261216-31 管理者结案

任务编号: T-20261216-31

结案时间: 2026-12-16 21:25 +08:00

结论: **passed** (管理者依据全量隔离实测与全套结果直接结案)

## 1 交付

`test/runall.mjs` 新增 `--iso` 隔离全量模式 (48213 -> 52952 字节 `A213AE5A6AFAEC6038D39D9A565E81FD7B9115F05713584296EA67107EEACA03`):

- `--iso` (布尔) / `--iso-port=` (默认 8790): 在 `%TEMP%\lanshelf-iso-XXXXXX\` 建临时 `data/cache/logs/localappdata`, 自起一份临时 `server.js` (PORT=iso-port, LANSHELF_DATA/CACHE/LOG_DIR/LOCALAPPDATA 全指向临时目录, stdout/stderr 写临时 logs), 把 `BASE`/`SB_BASE`/`P1_BASE` 指向它 (SB_BASE 去尾斜杠), 子套件 `LOCALAPPDATA` 指向隔离临时目录, `setcheck` 另传 `LANSHELF_LOG_DIR` (审计时间读隔离日志).
- `e2e` 专用第二临时实例 (iso-port+1): 主页卡片断言需要至少一个共享根; 该实例 `BROWSE_ROOT` 指向 `<isoDir>/browse` 夹具 (`示例文件夹/` + `示例.txt`); 主实例保持空根 (setcheck 等夹具假设 folders 为空).
- 端口预检: ISO 时删掉真实 8787 要求, 加入 ISO 两个端口要求空闲; 非 ISO 模式行为不变 (BASE 默认 8787, 存活预检原样).
- 结束 (成功/失败/exit) 都 kill 两个临时实例.
- `test/README.md` "怎么跑" 补 `npm run check -- --iso` / `--iso-port=` 用法 (40331 -> 40639 字节 `F3203DE0C7F630A1E67E9AB2800373E935FDA7B44E97BA9FC49BD85AD7374790`).

## 2 实测 ([实测])

**最终全量**: `node test/runall.mjs --iso --timeout=600000` -> **SUMMARY 55/55 通过, 总耗时 15m50s, exit 0** (日志 `%TEMP%\lanshelf-check\check-2026-12-16T13-06-17.log`, 204162 字节; 副本 `%TEMP%\t31\iso-full3-pass.log`).

- 55 条 = SUITES 67 条中未标 `groupOnly` 的默认集; 12 条 groupOnly (含 dpcheck 等) 不在默认全量, 仍可 `--only=` 单跑.
- 关键套件: setcheck 658/0, commentlint 0 违规 (基线 0), fwlint 483 文件零全角, synclive 120/0, selftest 284/0, admsec 212/0, admui 188/0, mobmenu 134/0, e2e 31/0, sbrealtime 17/0, cachecheck 98/0, p1check 完成 (无 LS_PASS 跳过), 其余全部通过.
- 隔离实例 `%TEMP%\lanshelf-iso-Ndb9y8` (8790) 与 e2e 实例 (8791) 结束后均无监听; 仅 10724 / 16420 两个 node 存活且启动时间未变; 真实 admin-audit 18212 `C6E29767...AA41C`,diag 175501,err 0,tray 131897 未变; config 8/8.
- 冒烟: `--iso --only=setcheck` 1/1 (658/0, 2m34s); `--iso --only=setcheck,e2e` 2/2 (3m22s).

## 3 过程教训 (已写入报告)

- 首轮全量 54/55, 唯一失败 e2e 主页卡片 0 张 (隔离实例 folders 空);
- 给主实例加 BROWSE_ROOT 后 e2e 转绿但 setcheck 656/2 红 (共享根破坏 setcheck 对空 folders 的夹具假设);
- 最终拆成两个临时实例各自带/不带共享根 -> 55/55 全绿. 说明: 默认全量的通过依赖空根实例 + e2e 的共享根夹具, 两者不能共存在同一实例.

## 4 残余

- 临时目录 `%TEMP%\lanshelf-iso-*` 未自动删除 (排查用), 可手工清.
- `--iso` 下 p1check 因无 LS_PASS 自动 skip; 12 条 groupOnly 套件不在默认全量 (dpcheck / p0fix / p0gate / p1lock / configstore / sessionstore / cachepolicy / taskregistry / serverlifecycle / sethash / setwrite / trayhealthcheck 等), 仍可 `--only=` 选跑.
- 历史 test 文档中的调试凭据字样未清理 (若要公开仓库或加 remote 前先处理).
